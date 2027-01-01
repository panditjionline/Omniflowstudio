import { ArrayBufferTarget, Muxer, StreamTarget } from 'mp4-muxer';
import {
  disposeWebgl3dAddon,
  ensureWebgl3dPreloadedForShots,
  syncWebgl3dShotWindow,
} from './addons/webgl3dLayerAddon';
import { CreatorBrandProfile, VisualPresetId } from '../data/creatorPresets';
import { ChunkedStreamMp4Buffer, computeExportSegments } from './segmentedMp4Concat';
import {
  advanceMediaRecorderFrameDeadline,
  analyzeBackgroundShapesComplexity,
  computeSmoothMediaRecorderClockSec,
  sampleEnvelopeLinear,
  selectPreferredMediaRecorderMime,
} from './exportPipelineHelpers';
import {
  BROWSER_MOTION_THEMES,
  BrowserMotionThemeId,
  BrowserMotionThemeMeta,
  CinematicTransitionKind,
  CompiledDialogueTurnWindow,
  CompiledTimelineScene,
  detectSceneContext,
  drawBrowserMotionFrame,
  drawHighContrastCoverThumbnail,
  DrawBrowserFrameParams,
  OUTRO_DURATION_SEC,
  pickSceneTransitionKind,
  SCENE_TRANSITION_DURATION_SEC,
  SceneContextKind,
  STUDIO_FONT_FAMILY,
  TimedWordToken,
} from './motionThemes';
import {
  BGM_MOOD_OPTIONS,
  BgmMode,
  BgmMoodOptionMeta,
  buildMasterStudioAudioMix,
  extractVoiceAmplitudeEnvelope,
  ProceduralBgmMood,
  resolveEffectiveBgmMood,
  type SfxEventSpec,
  StudioSfxCue,
  trimLongSilenceGapsInVoiceBuffer,
} from './proceduralAudioEngine';
import {
  resolveStructuredAtWordNormalizedT,
  type AtWordSpec,
} from './addons/relativeTimingAndTriggers';
import {
  collectBlueprintFontFamilies,
  ensureBlueprintFontLoaded,
  registerBlueprintAssetFonts,
} from './blueprintCinematicFx';
import {
  CustomUploadedGraphic,
  CustomVisualSkillProfile,
} from './customVisualSkillStore';
import {
  BlueprintCharacterSpec,
  BlueprintPropSpec,
  BlueprintRenderMode,
  BlueprintShotSpec,
  BlueprintVoiceProfile,
  isEmptyOrPunctuationOnlyDialogue,
  normalizeDevanagariDigits,
  NormalizedStoryboardDoc,
  RenderAspectRatio,
  resolveEffectiveBlueprintBrand,
  SceneLayoutMode,
  ShotDialogueTurnTiming,
  stripSsmlBreakTags,
} from './mp4DirectorService';
import {
  autoSynthesizeBlueprintFreeVoice,
  clampNaturalVoicePitch,
  clampNaturalVoiceRate,
  FreeHindiVoiceResult,
  generateFreeUnlimitedHindiVoice,
  isExplicitMaleFreeVoiceId,
  ShotCharacterVoiceInput,
  synthesizeOfflineCadenceVocalWavBlob,
} from './ttsService';
import { VideoStyleVariant } from './videoStyleVariantService';
import { CinemaVisualStyleMode } from './cinemaMixEngine';
import {
  buildLipSyncVisemeTrack,
  detectVoicedWindowInAudioSlice,
  estimatePhoneticWordWeight,
} from './lipSyncVisemeAnalyzer';
import { disposeDigitalHuman3dRenderer } from './digitalHuman3dEngine';
import { clampEvenDimension, encodeAudioBufferToWavBlob } from './customExportPresetStore';
import {
  clearStaticBackgroundCache,
  preloadBlueprintShotWindow,
  preloadBlueprintSprites,
} from './blueprint2dSceneEngine';
import {
  deriveNarrationFromDialogueTurns,
  normalizeVoiceProfileAlias,
} from './blueprintSchemaValidator';
import { loadSavedVolumetricRenderMode } from './cinemaStyleStore';
import { resolveEffectiveRenderModeParity } from './exportPipelineHelpers';
import {
  alignTimelineAudioWithWhisperWasm,
  snapWordsToEnergyValleys,
  WhisperWasmAdapter,
} from './whisperAlignerService';

// Zero-delay macrotask yield (avoids mobile browsers clamping setTimeout(0) to >=4ms during 1800-3600 frame exports).
// Lazily allocated so Node.js imports (unit tests/SSR) never keep an open MessagePort handle alive.
let yieldChannel: MessageChannel | null = null;
const yieldWaiters: Array<() => void> = [];
function yieldMainThreadFast(): Promise<void> {
  if (typeof window !== 'undefined' && typeof MessageChannel !== 'undefined') {
    if (!yieldChannel) {
      yieldChannel = new MessageChannel();
      yieldChannel.port1.onmessage = () => {
        const fn = yieldWaiters.shift();
        if (fn) fn();
      };
    }
    return new Promise<void>((resolve) => {
      yieldWaiters.push(resolve);
      yieldChannel!.port2.postMessage(null);
    });
  }
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export {
  BGM_MOOD_OPTIONS,
  BROWSER_MOTION_THEMES,
  detectSceneContext,
  drawBrowserMotionFrame,
  drawHighContrastCoverThumbnail,
  OUTRO_DURATION_SEC,
  pickSceneTransitionKind,
  resolveEffectiveBgmMood,
  SCENE_TRANSITION_DURATION_SEC,
  STUDIO_FONT_FAMILY,
};

export type {
  BgmMode,
  BgmMoodOptionMeta,
  BrowserMotionThemeId,
  BrowserMotionThemeMeta,
  CinematicTransitionKind,
  CompiledTimelineScene,
  DrawBrowserFrameParams,
  ProceduralBgmMood,
  SceneContextKind,
  SceneLayoutMode,
  StudioSfxCue,
  TimedWordToken,
  VideoStyleVariant,
  CinemaVisualStyleMode,
};

export type BrowserExportResolution = '480p' | '720p' | '1080p';
export type BrowserExportFps = 24 | 30 | 60;

/**
 * Clean 0.25s audio lead-in silence buffer before TTS/narration begins
 * so mobile/browser AAC players never clip the very first spoken syllable at 0.0s.
 */
export const AUDIO_LEAD_IN_SEC = 0.25;

/**
 * Clean 0.8s audio & visual trail-out buffer at the end of the master timeline
 * so the final CTA stays clearly visible after the last TTS word finishes while BGM fades cleanly.
 */
export const AUDIO_TRAIL_OUT_SEC = 0.8;

/**
 * Exact breath pause inserted between stitched per-shot TTS segments so each visual stays
 * locked strictly to its own spoken sentence (`shotAudioDuration + 0.15s pause`).
 */
export const SHOT_PAUSE_SEC = 0.15;

export interface BrowserCapabilitySummary {
  webCodecsVideo: boolean;
  webCodecsAudio: boolean;
  mediaRecorderFallback: boolean;
  engineLabel: string;
}

export function detectBrowserExportCapabilities(): BrowserCapabilitySummary {
  const hasWindow = typeof window !== 'undefined';
  const webCodecsVideo = hasWindow && 'VideoEncoder' in window && 'VideoFrame' in window;
  const webCodecsAudio = hasWindow && 'AudioEncoder' in window && 'AudioData' in window;
  const mediaRecorderFallback =
    hasWindow &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';

  const engineLabel = webCodecsVideo
    ? webCodecsAudio
      ? 'WebCodecs H.264 + AAC · Direct MP4'
      : 'WebCodecs H.264 · Direct MP4'
    : mediaRecorderFallback
      ? 'Canvas MediaRecorder Fallback'
      : 'Unsupported Browser';

  return {
    webCodecsVideo,
    webCodecsAudio,
    mediaRecorderFallback,
    engineLabel,
  };
}

export interface BrowserExportDimensions {
  width: number;
  height: number;
  fps: BrowserExportFps;
  aspectRatio: RenderAspectRatio;
  resolution: BrowserExportResolution;
}

export function resolveBrowserExportDimensions(
  aspectRatio: RenderAspectRatio,
  resolution: BrowserExportResolution,
  fps: BrowserExportFps,
  customOverride?: { width?: number; height?: number },
): BrowserExportDimensions {
  const safeRatio: RenderAspectRatio =
    aspectRatio === '16:9'
      ? '16:9'
      : aspectRatio === '1:1'
        ? '1:1'
        : aspectRatio === '4:5'
          ? '4:5'
          : '9:16';
  const safeRes: BrowserExportResolution =
    resolution === '480p' ? '480p' : resolution === '720p' ? '720p' : '1080p';
  const safeFps: BrowserExportFps = fps === 24 ? 24 : fps === 30 ? 30 : 60;

  if (
    customOverride &&
    typeof customOverride.width === 'number' &&
    typeof customOverride.height === 'number' &&
    customOverride.width >= 320 &&
    customOverride.height >= 320
  ) {
    return {
      width: clampEvenDimension(customOverride.width, 1080),
      height: clampEvenDimension(customOverride.height, 1350),
      fps: safeFps,
      aspectRatio: safeRatio,
      resolution: safeRes,
    };
  }

  if (safeRatio === '16:9') {
    return {
      width: safeRes === '480p' ? 848 : safeRes === '720p' ? 1280 : 1920,
      height: safeRes === '480p' ? 480 : safeRes === '720p' ? 720 : 1080,
      fps: safeFps,
      aspectRatio: safeRatio,
      resolution: safeRes,
    };
  }
  if (safeRatio === '4:5') {
    return {
      width: safeRes === '480p' ? 480 : safeRes === '720p' ? 720 : 1080,
      height: safeRes === '480p' ? 600 : safeRes === '720p' ? 900 : 1350,
      fps: safeFps,
      aspectRatio: safeRatio,
      resolution: safeRes,
    };
  }
  if (safeRatio === '1:1') {
    return {
      width: safeRes === '480p' ? 480 : safeRes === '720p' ? 720 : 1080,
      height: safeRes === '480p' ? 480 : safeRes === '720p' ? 720 : 1080,
      fps: safeFps,
      aspectRatio: safeRatio,
      resolution: safeRes,
    };
  }
  return {
    width: safeRes === '480p' ? 480 : safeRes === '720p' ? 720 : 1080,
    height: safeRes === '480p' ? 848 : safeRes === '720p' ? 1280 : 1920,
    fps: safeFps,
    aspectRatio: safeRatio,
    resolution: safeRes,
  };
}

export interface BrowserMemoryGuardInfo {
  targetVideoBitrateBps: number;
  audioBitrateBps: number;
  estimatedSizeMb: number;
  memoryGuardActive: boolean;
  effectiveFps: BrowserExportFps;
  fpsFallbackApplied: boolean;
  effectiveWidth?: number;
  effectiveHeight?: number;
  effectiveResolution?: BrowserExportResolution;
  resolutionFallbackApplied?: boolean;
  advisory: string;
}

export interface SafariIosMemoryEnv {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  devicePixelRatio?: number;
  screenWidth?: number;
  screenHeight?: number;
}

/**
 * Safari & iOS WebKit leave `navigator.deviceMemory` as `undefined`, bypassing standard
 * Chromium RAM checks. Detects iOS/iPadOS/WebKit Safari devices cleanly using UA, touch
 * capability, DPR, viewport/screen dimensions, and `hardwareConcurrency` so high-res
 * exports step down cleanly instead of triggering WebKit Jetsam tab crashes.
 */
export function detectSafariOrIosLowMemoryHeuristic(env?: SafariIosMemoryEnv): {
  isSafariOrIos: boolean;
  isIosDevice: boolean;
  isLowMemoryHeuristic: boolean;
  reason?: string;
} {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : null;
  const win = typeof window !== 'undefined' ? window : null;

  const ua = env?.userAgent ?? nav?.userAgent ?? '';
  const platform = env?.platform ?? nav?.platform ?? '';
  const maxTouchPoints = env?.maxTouchPoints ?? nav?.maxTouchPoints ?? 0;
  const deviceMemory =
    env && 'deviceMemory' in env ? env.deviceMemory : nav?.deviceMemory;
  const hardwareConcurrency =
    env?.hardwareConcurrency ?? nav?.hardwareConcurrency;
  const devicePixelRatio = env?.devicePixelRatio ?? win?.devicePixelRatio;
  const screenWidth =
    env?.screenWidth ??
    (win?.screen ? win.screen.width : undefined) ??
    win?.innerWidth;
  const screenHeight =
    env?.screenHeight ??
    (win?.screen ? win.screen.height : undefined) ??
    win?.innerHeight;

  const hasDeviceMemoryApi =
    typeof deviceMemory === 'number' && Number.isFinite(deviceMemory);
  const isIosUa = /iPhone|iPad|iPod/i.test(ua) || /iPhone|iPad|iPod/i.test(platform);
  const isIpadOsDesktopUa = /Macintosh/i.test(ua) && maxTouchPoints > 1;
  const isIosDevice = isIosUa || isIpadOsDesktopUa;
  const isWebKitSafari =
    /AppleWebKit/i.test(ua) &&
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|Android/i.test(ua);
  const isSafariOrIos = isIosDevice || isWebKitSafari;

  if (!isSafariOrIos || hasDeviceMemoryApi) {
    return {
      isSafariOrIos,
      isIosDevice,
      isLowMemoryHeuristic: false,
    };
  }

  const minScreenEdge =
    typeof screenWidth === 'number' && typeof screenHeight === 'number'
      ? Math.min(screenWidth, screenHeight)
      : undefined;
  const isHighDprMobileBackingStore =
    typeof devicePixelRatio === 'number' &&
    Number.isFinite(devicePixelRatio) &&
    devicePixelRatio >= 2 &&
    (minScreenEdge === undefined || minScreenEdge <= 1024);
  const isLowCoreConcurrency =
    typeof hardwareConcurrency === 'number' &&
    Number.isFinite(hardwareConcurrency) &&
    hardwareConcurrency <= 6;

  if (isIosDevice) {
    const details = [
      typeof hardwareConcurrency === 'number' ? `${hardwareConcurrency} cores` : null,
      typeof devicePixelRatio === 'number' ? `${devicePixelRatio}x DPR` : null,
      minScreenEdge !== undefined ? `${minScreenEdge}px edge` : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      isSafariOrIos: true,
      isIosDevice: true,
      isLowMemoryHeuristic: true,
      reason: `iOS/WebKit low-memory guard (${details || 'deviceMemory unavailable'})`,
    };
  }

  if (isWebKitSafari && (isLowCoreConcurrency || isHighDprMobileBackingStore)) {
    const details = [
      typeof hardwareConcurrency === 'number' ? `${hardwareConcurrency} cores` : null,
      typeof devicePixelRatio === 'number' ? `${devicePixelRatio}x DPR` : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      isSafariOrIos: true,
      isIosDevice: false,
      isLowMemoryHeuristic: true,
      reason: `Safari WebKit low-memory guard (${details || 'deviceMemory unavailable'})`,
    };
  }

  return {
    isSafariOrIos: true,
    isIosDevice: false,
    isLowMemoryHeuristic: false,
  };
}

/**
 * Detects genuine critical browser memory pressure so 60fps stays the crisp default
 * and only falls back to 30fps on critically constrained RAM devices, iOS/Safari WebKit,
 * or saturated JS heap.
 */
export function isStoryboardHeavyForMobile(storyboard?: NormalizedStoryboardDoc | null): boolean {
  const scenes = storyboard?.scenes;
  if (!Array.isArray(scenes) || scenes.length === 0) return false;
  for (const sc of scenes) {
    const bgShapes = sc?.customAnim?.blueprintShot?.backgroundShapes;
    if (analyzeBackgroundShapesComplexity(bgShapes).isHeavyScene) {
      return true;
    }
  }
  return false;
}

export function detectCriticalMemoryPressure(
  durationSec: number,
  width: number,
  height: number,
  envOverride?: SafariIosMemoryEnv,
  heavySceneComplexity = false,
): { isCritical: boolean; reason?: string } {
  const is1080p = Math.max(width, height) >= 1800;
  const isAbove720p = Math.min(width, height) > 720 || Math.max(width, height) >= 1350;

  // 1. Check Navigator deviceMemory (available on Chrome/Android/Edge)
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : null;
  const deviceMemoryRaw =
    envOverride && 'deviceMemory' in envOverride ? envOverride.deviceMemory : nav?.deviceMemory;
  const deviceMemoryGb =
    typeof deviceMemoryRaw === 'number' && Number.isFinite(deviceMemoryRaw)
      ? deviceMemoryRaw
      : null;

  if (deviceMemoryGb !== null && deviceMemoryGb <= 2 && (is1080p || durationSec > 90 || heavySceneComplexity)) {
    return { isCritical: true, reason: `low device RAM (${deviceMemoryGb} GB)` };
  }
  if (deviceMemoryGb !== null && deviceMemoryGb <= 4 && ((is1080p && durationSec > 210) || (heavySceneComplexity && (is1080p || durationSec > 45)))) {
    return {
      isCritical: true,
      reason: heavySceneComplexity
        ? `heavy vector scene on ${deviceMemoryGb} GB RAM`
        : `long 1080p export on ${deviceMemoryGb} GB RAM`,
    };
  }

  // 2. Safari / iOS fallback heuristic when navigator.deviceMemory is undefined
  const safariGuard = detectSafariOrIosLowMemoryHeuristic(envOverride);
  if (safariGuard.isLowMemoryHeuristic && (isAbove720p || durationSec > 45 || heavySceneComplexity)) {
    return {
      isCritical: true,
      reason: safariGuard.reason || 'iOS/Safari WebKit low-memory guard',
    };
  }

  // 3. Check live JS heap pressure (Chrome/Chromium performance.memory)
  const perf =
    typeof performance !== 'undefined'
      ? (performance as Performance & {
          memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
        })
      : null;
  if (perf?.memory && perf.memory.jsHeapSizeLimit > 0) {
    const ratio = perf.memory.usedJSHeapSize / perf.memory.jsHeapSizeLimit;
    if (ratio >= 0.82) {
      return {
        isCritical: true,
        reason: `high heap pressure (${Math.round(ratio * 100)}%)`,
      };
    }
  }

  return { isCritical: false };
}

/**
 * Auto-Memory Guard: keeps 60fps crisp by default, dynamically caps H.264 bitrate for longer videos,
 * and drops 1080p -> 720p / 60fps -> 30fps on constrained RAM, Safari/iOS WebKit, or heavy scenes on <=4GB RAM.
 */
export function estimateBrowserExportMemory(
  durationSec: number,
  width: number,
  height: number,
  fps: BrowserExportFps,
  hasAudio: boolean,
  customBitrateBps?: number,
  envOverride?: SafariIosMemoryEnv,
  heavySceneComplexity = false,
): BrowserMemoryGuardInfo {
  const safeDuration = Math.max(4, durationSec || 15);
  const safariGuard = detectSafariOrIosLowMemoryHeuristic(envOverride);
  const ramPressure = detectCriticalMemoryPressure(
    safeDuration,
    width,
    height,
    envOverride,
    heavySceneComplexity,
  );

  // Gracefully step down >720p exports to 720p on Safari/iOS or heavy scenes on constrained <=4 GB RAM
  const minEdge = Math.min(width, height);
  const navMemForRes =
    envOverride && 'deviceMemory' in envOverride
      ? envOverride.deviceMemory
      : typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
        : undefined;
  const shouldStepDownForHeavyMobile =
    heavySceneComplexity &&
    typeof navMemForRes === 'number' &&
    Number.isFinite(navMemForRes) &&
    navMemForRes <= 4 &&
    minEdge > 720;
  const shouldStepDownResolution =
    (safariGuard.isLowMemoryHeuristic || shouldStepDownForHeavyMobile || ramPressure.isCritical) &&
    minEdge > 720;
  const resScale = shouldStepDownResolution ? 720 / minEdge : 1;
  const effectiveWidth = shouldStepDownResolution
    ? clampEvenDimension(width * resScale, width)
    : width;
  const effectiveHeight = shouldStepDownResolution
    ? clampEvenDimension(height * resScale, height)
    : height;
  const effectiveResolution: BrowserExportResolution =
    Math.min(effectiveWidth, effectiveHeight) <= 500
      ? '480p'
      : Math.min(effectiveWidth, effectiveHeight) <= 720
        ? '720p'
        : '1080p';

  const is1080p = Math.max(effectiveWidth, effectiveHeight) >= 1350;
  const is480p = Math.min(effectiveWidth, effectiveHeight) <= 500;
  const audioBitrateBps = hasAudio ? 128_000 : 0;

  // Keep 60 FPS locked even under RAM pressure; absorb pressure via resolution/bitrate scaling instead.
  const fpsFallbackApplied = false;
  const effectiveFps: BrowserExportFps = fps;

  const defaultBaseBitrate = is1080p
    ? effectiveFps === 60
      ? 7_200_000
      : effectiveFps === 30
        ? 5_000_000
        : 4_200_000
    : is480p
      ? effectiveFps === 60
        ? 2_200_000
        : 1_600_000
      : effectiveFps === 60
        ? 4_200_000
        : 3_000_000;

  const baseBitrate =
    typeof customBitrateBps === 'number' && Number.isFinite(customBitrateBps) && customBitrateBps >= 1_500_000
      ? Math.min(24_000_000, Math.round(customBitrateBps))
      : defaultBaseBitrate;

  // Soft memory cap (~72 MB desktop, ~38 MB on <=4 GB mobile RAM or Safari/iOS WebKit so mp4-muxer fastStart stays crash-free)
  const navMem =
    envOverride && 'deviceMemory' in envOverride
      ? envOverride.deviceMemory
      : typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
        : undefined;
  const isConstrainedMobileRam =
    (typeof navMem === 'number' && Number.isFinite(navMem) && navMem <= 4) ||
    ramPressure.isCritical ||
    safariGuard.isLowMemoryHeuristic;
  const MAX_SAFE_BYTES = (isConstrainedMobileRam ? 38 : 72) * 1024 * 1024;
  const maxTotalBps = Math.floor((MAX_SAFE_BYTES * 8) / safeDuration);
  const maxVideoBps = Math.max(1_600_000, maxTotalBps - audioBitrateBps);

  let steppedBitrate = baseBitrate;
  if (!customBitrateBps) {
    if (safeDuration > 150) {
      steppedBitrate = Math.min(steppedBitrate, is1080p ? 2_800_000 : 2_000_000);
    } else if (safeDuration > 85) {
      steppedBitrate = Math.min(steppedBitrate, is1080p ? 4_200_000 : 2_900_000);
    } else if (safeDuration > 45) {
      steppedBitrate = Math.min(steppedBitrate, is1080p ? 5_600_000 : 3_600_000);
    }
  }

  const targetVideoBitrateBps = Math.max(1_500_000, Math.min(steppedBitrate, maxVideoBps));
  const memoryGuardActive =
    targetVideoBitrateBps < baseBitrate || fpsFallbackApplied || shouldStepDownResolution;
  const estimatedBytes = ((targetVideoBitrateBps + audioBitrateBps) / 8) * safeDuration * 1.06;
  const estimatedSizeMb = Math.max(0.4, Math.round((estimatedBytes / (1024 * 1024)) * 10) / 10);

  const mbpsLabel = (targetVideoBitrateBps / 1_000_000).toFixed(1);
  const guardDetails = [
    shouldStepDownResolution ? `${effectiveResolution} safe cap` : null,
    `${effectiveFps}fps`,
    ramPressure.reason && (fpsFallbackApplied || shouldStepDownResolution)
      ? ramPressure.reason
      : null,
    `${mbpsLabel} Mbps`,
    `~${estimatedSizeMb} MB est. for ${Math.round(safeDuration)}s`,
  ]
    .filter(Boolean)
    .join(' · ');
  const advisory = memoryGuardActive
    ? `Auto-Memory Guard active (${guardDetails})`
    : customBitrateBps
      ? `Custom Preset (${effectiveWidth}×${effectiveHeight} · ${effectiveFps}fps · ${mbpsLabel} Mbps · ~${estimatedSizeMb} MB est.)`
      : is480p
        ? `Fast Draft 480p (${effectiveFps}fps constant · ${mbpsLabel} Mbps · ~${estimatedSizeMb} MB est.)`
        : `Full Quality (${effectiveFps}fps constant · ${mbpsLabel} Mbps · ~${estimatedSizeMb} MB est.)`;

  return {
    targetVideoBitrateBps,
    audioBitrateBps,
    estimatedSizeMb,
    memoryGuardActive,
    effectiveFps,
    fpsFallbackApplied,
    effectiveWidth,
    effectiveHeight,
    effectiveResolution,
    resolutionFallbackApplied: shouldStepDownResolution,
    advisory,
  };
}

let fontsPrimedPromise: Promise<void> | null = null;

/**
 * Pure HarfBuzz Devanagari & Mixed-Script font primer.
 * Explicitly awaits Google Fonts Noto Sans Devanagari (600, 700, 800) & Plus Jakarta Sans
 * with complex Hindi conjunct samples so Canvas renders Frame 0 with zero broken ligatures.
 */
export async function ensureStudioFontsReady(
  storyboard?: NormalizedStoryboardDoc | null,
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  if (!fontsPrimedPromise) {
    fontsPrimedPromise = (async () => {
      const sampleText =
        'इष्ट दृष्टि अष्टम श्रेष्ठ श्रीयंत्र कुण्डली बृहस्पति सुरक्षा ब्राउज़ कार्ड इस्तेमाल कुंडली विवाह 2026';
      const loaders = [
        document.fonts.load('600 48px "Noto Sans Devanagari"', sampleText),
        document.fonts.load('700 54px "Noto Sans Devanagari"', sampleText),
        document.fonts.load('800 62px "Noto Sans Devanagari"', sampleText),
        document.fonts.load('600 48px "Plus Jakarta Sans"', 'Security Browse Card Studio'),
        document.fonts.load('700 54px "Plus Jakarta Sans"', 'Security Browse Card Studio'),
        document.fonts.load('800 62px "Plus Jakarta Sans"', 'Security Browse Card Studio'),
      ];
      await Promise.allSettled(loaders);
      await document.fonts.ready;
    })();
  }
  await fontsPrimedPromise;

  // Register any custom `assetLibrary.fonts` and await all referenced `fontFamily` names before Frame 0
  if (storyboard) {
    if (storyboard.assetLibrary?.fonts) {
      await registerBlueprintAssetFonts(storyboard.assetLibrary.fonts);
    }
    const customFamilies = collectBlueprintFontFamilies(storyboard);
    if (customFamilies.length > 0) {
      const famLoaders = customFamilies.flatMap((fam) => {
        ensureBlueprintFontLoaded(fam);
        return [
          document.fonts.load(`700 42px "${fam}"`).catch(() => null),
          document.fonts.load(`800 52px "${fam}"`).catch(() => null),
        ];
      });
      await Promise.allSettled(famLoaders);
      await document.fonts.ready;
    }
  }
}

/**
 * For single pre-recorded/uploaded audio files where per-shot TTS segment durations are unavailable,
 * scans the audio waveform RMS envelope within ±0.65s of each estimated boundary to snap shot cuts
 * cleanly onto natural inter-sentence speech pauses instead of cutting mid-word.
 */
/**
 * Language-aware spoken weight estimator (Devanagari/Latin syllables + sentence punctuation pause weight)
 * used by global DP silence alignment and word-level subtitle timing.
 */
/**
 * Returns true when a caption/narration token contains ONLY non-spoken punctuation or symbols
 * (e.g. `—`, `–`, `[]`, `→`, `←`, `|`, `•`, `...`, `-`) so it never steals spoken highlight duration
 * from real words during audio-synced caption playback.
 */
export function isNonSpokenSymbolToken(word: string): boolean {
  const trimmed = (word || '').trim();
  if (!trimmed) return true;
  if (/^\[\s*\]$/.test(trimmed) || /^\(\s*\)$/.test(trimmed) || /^\{\s*\}$/.test(trimmed)) {
    return true;
  }
  const stripped = trimmed.replace(/[^\p{L}\p{N}]+/gu, '');
  return stripped.length === 0;
}

function estimateSpokenDurationWeight(text: string): number {
  const clean = stripSsmlBreakTags(text || '').trim();
  if (!clean) return 10;
  const words = clean.split(/\s+/).filter((w) => w.length > 0 && !isNonSpokenSymbolToken(w));
  let total = 0;
  for (const w of words) {
    total += estimatePhoneticWordWeight(w);
  }
  return Math.max(10, total);
}

/**
 * Global Dynamic-Programming (Viterbi) Pause-Valley Aligner for long-form (3–5+ min / 25–60+ shots)
 * uploaded or unified continuous audio tracks.
 * Detects genuine inter-sentence silence valleys across the full RMS waveform (using an adaptive
 * noise floor) and finds the globally optimal monotonic sequence of N-1 cut points so visual cuts
 * stay locked to natural speaker pauses with ZERO cumulative drift!
 */
export function detectSilenceSnappedShotDurations(
  voiceBuffer: AudioBuffer | null,
  storyboard: NormalizedStoryboardDoc,
): number[] | undefined {
  const rawScenes = storyboard.scenes || [];
  if (!voiceBuffer || rawScenes.length <= 1 || voiceBuffer.duration <= 1.2) {
    return undefined;
  }

  const n = rawScenes.length;
  const totalDur = voiceBuffer.duration;

  const weights = rawScenes.map((s) => {
    const derivedTurnsText = deriveNarrationFromDialogueTurns(
      s.customAnim?.blueprintShot?.dialogueTurns,
    );
    const cleanText = stripSsmlBreakTags(s.narration || derivedTurnsText || s.caption || s.title || '');
    const holdExtra = Math.max(0, Math.min(4, Number(s.customAnim?.blueprintShot?.holdEndSec ?? 0) || 0));
    return {
      spokenWeight: estimateSpokenDurationWeight(cleanText),
      explicitDur: Math.max(1.2, Number(s.duration_sec || s.durationSec || 3.6)) + holdExtra,
    };
  });
  const sumSpoken = weights.reduce((acc, w) => acc + w.spokenWeight, 0) || 1;
  const sumExplicit = weights.reduce((acc, w) => acc + w.explicitDur, 0) || 1;

  // Expected cumulative boundary times [0, t1, t2, ..., totalDur]
  const expectedCut: number[] = [0];
  const expectedDur: number[] = [];
  let accExp = 0;
  for (let i = 0; i < n; i++) {
    const share = (weights[i].spokenWeight / sumSpoken) * 0.82 + (weights[i].explicitDur / sumExplicit) * 0.18;
    const seg = totalDur * share;
    expectedDur.push(seg);
    accExp += seg;
    expectedCut.push(i === n - 1 ? totalDur : accExp);
  }

  // Extract 20ms RMS energy envelope
  const ch0 = voiceBuffer.getChannelData(0);
  const sr = voiceBuffer.sampleRate;
  const frameStep = Math.max(64, Math.round(sr * 0.02));
  const frameDurSec = frameStep / sr;
  const frameCount = Math.floor(ch0.length / frameStep);
  const rmsFrames = new Float32Array(frameCount);
  let maxRms = 0.001;
  for (let f = 0; f < frameCount; f++) {
    let sumSq = 0;
    const base = f * frameStep;
    for (let i = 0; i < frameStep; i++) {
      const v = ch0[base + i] || 0;
      sumSq += v * v;
    }
    const r = Math.sqrt(sumSq / frameStep);
    rmsFrames[f] = r;
    if (r > maxRms) maxRms = r;
  }

  // Estimate adaptive silence threshold from 20th-percentile RMS noise floor
  const sampleSorted: number[] = [];
  const sampleStride = Math.max(1, Math.floor(frameCount / 600));
  for (let f = 0; f < frameCount; f += sampleStride) {
    sampleSorted.push(rmsFrames[f]);
  }
  sampleSorted.sort((a, b) => a - b);
  const noiseFloor = sampleSorted[Math.floor(sampleSorted.length * 0.20)] ?? 0.005;
  const speechMed = sampleSorted[Math.floor(sampleSorted.length * 0.65)] ?? maxRms * 0.35;
  const silenceThresh = Math.max(noiseFloor * 1.8, Math.min(speechMed * 0.36, maxRms * 0.14));

  // Extract genuine silence valleys (contiguous low-energy runs >= 60ms) as high-confidence cut candidates
  interface CutCandidate {
    tSec: number;
    energyNorm: number;
    pauseDurSec: number;
  }
  const valleys: CutCandidate[] = [];
  let runStart = -1;
  for (let f = 0; f < frameCount; f++) {
    const isQuiet = rmsFrames[f] <= silenceThresh;
    if (isQuiet) {
      if (runStart < 0) runStart = f;
    } else if (runStart >= 0) {
      const runLen = f - runStart;
      if (runLen >= 3) {
        // Place cut near the clean midpoint-to-late side of the pause so outgoing words never clip
        const midF = runStart + Math.floor(runLen * 0.58);
        const tSec = midF * frameDurSec;
        if (tSec > 0.25 && tSec < totalDur - 0.25) {
          let minE = rmsFrames[runStart];
          for (let k = runStart + 1; k < f; k++) {
            if (rmsFrames[k] < minE) minE = rmsFrames[k];
          }
          valleys.push({
            tSec,
            energyNorm: minE / Math.max(0.001, speechMed),
            pauseDurSec: runLen * frameDurSec,
          });
        }
      }
      runStart = -1;
    }
  }

  // Adaptive search radius grows with long-form track length so 3–5+ min tracks NEVER lose lock!
  const minGap = Math.max(0.22, Math.min(0.95, (totalDur / n) * 0.38));
  const baseDriftAllowance = Math.min(8.5, Math.max(1.2, totalDur * 0.055));

  // For each cut boundary i (1..n-1), collect top candidate pause valleys within its adaptive window
  const boundaryCandidates: CutCandidate[][] = [];
  for (let i = 1; i < n; i++) {
    const expT = expectedCut[i];
    const minT = i * minGap;
    const maxT = Math.max(minT, totalDur - (n - i) * minGap);
    const localWindow = Math.max(
      expectedDur[i - 1] * 0.75,
      expectedDur[i] * 0.75,
      baseDriftAllowance,
    );
    const winStart = Math.max(minT, expT - localWindow);
    const winEnd = Math.min(maxT, expT + localWindow);

    const inWin = valleys
      .filter((v) => v.tSec >= winStart && v.tSec <= winEnd)
      .sort((a, b) => {
        const scoreA = Math.abs(a.tSec - expT) / Math.max(1, localWindow) - Math.min(0.45, a.pauseDurSec * 0.9);
        const scoreB = Math.abs(b.tSec - expT) / Math.max(1, localWindow) - Math.min(0.45, b.pauseDurSec * 0.9);
        return scoreA - scoreB;
      })
      .slice(0, 14);

    // Always include a local-minimum energy fallback near expectedCut[i] so DP is always feasible
    const fallbackStart = Math.max(0, Math.floor((Math.max(minT, expT - 0.65)) / frameDurSec));
    const fallbackEnd = Math.min(frameCount - 1, Math.ceil((Math.min(maxT, expT + 0.65)) / frameDurSec));
    let bestF = Math.max(0, Math.min(frameCount - 1, Math.round(expT / frameDurSec)));
    let bestE = Number.POSITIVE_INFINITY;
    for (let f = fallbackStart; f <= fallbackEnd; f++) {
      const e = rmsFrames[f];
      if (e < bestE) {
        bestE = e;
        bestF = f;
      }
    }
    const fallbackCand: CutCandidate = {
      tSec: Math.max(minT, Math.min(maxT, bestF * frameDurSec)),
      energyNorm: bestE / Math.max(0.001, speechMed),
      pauseDurSec: 0.04,
    };
    inWin.push(fallbackCand);
    inWin.sort((a, b) => a.tSec - b.tSec);
    boundaryCandidates.push(inWin);
  }

  // Viterbi Dynamic Programming: minimize sum of (segment duration ratio error + silence valley energy cost + global drift tiebreaker)
  const dpCost: number[][] = boundaryCandidates.map((cands) => new Array(cands.length).fill(Number.POSITIVE_INFINITY));
  const dpPrev: number[][] = boundaryCandidates.map((cands) => new Array(cands.length).fill(-1));

  const segCost = (segDur: number, expSeg: number, cand: CutCandidate, expCumT: number): number => {
    const ratio = segDur / Math.max(0.35, expSeg);
    const ratioPenalty = Math.pow(Math.log(Math.max(0.18, Math.min(5.5, ratio))), 2) * 3.2;
    const pauseBonus = -Math.min(0.65, cand.pauseDurSec * 1.15);
    const energyPenalty = Math.min(2.5, cand.energyNorm * 2.2);
    const driftPenalty = (Math.abs(cand.tSec - expCumT) / Math.max(4, totalDur * 0.14)) * 0.45;
    return ratioPenalty + energyPenalty + pauseBonus + driftPenalty;
  };

  // Initialize boundary 0 (end of shot 0)
  for (let c = 0; c < boundaryCandidates[0].length; c++) {
    const cand = boundaryCandidates[0][c];
    if (cand.tSec >= minGap) {
      dpCost[0][c] = segCost(cand.tSec, expectedDur[0], cand, expectedCut[1]);
    }
  }

  // DP transitions for boundaries 1 .. n-2
  for (let b = 1; b < boundaryCandidates.length; b++) {
    const prevList = boundaryCandidates[b - 1];
    const currList = boundaryCandidates[b];
    const expSeg = expectedDur[b];
    const expCum = expectedCut[b + 1];
    for (let c = 0; c < currList.length; c++) {
      const cand = currList[c];
      let bestVal = Number.POSITIVE_INFINITY;
      let bestP = -1;
      for (let p = 0; p < prevList.length; p++) {
        const pCost = dpCost[b - 1][p];
        if (!Number.isFinite(pCost)) continue;
        const segDur = cand.tSec - prevList[p].tSec;
        if (segDur < minGap) continue;
        const totalC = pCost + segCost(segDur, expSeg, cand, expCum);
        if (totalC < bestVal) {
          bestVal = totalC;
          bestP = p;
        }
      }
      dpCost[b][c] = bestVal;
      dpPrev[b][c] = bestP;
    }
  }

  // Pick best final boundary (factoring in final shot duration error to totalDur)
  const lastB = boundaryCandidates.length - 1;
  let bestLastIdx = 0;
  let bestFinalCost = Number.POSITIVE_INFINITY;
  for (let c = 0; c < boundaryCandidates[lastB].length; c++) {
    const baseC = dpCost[lastB][c];
    if (!Number.isFinite(baseC)) continue;
    const finalSeg = totalDur - boundaryCandidates[lastB][c].tSec;
    if (finalSeg < minGap) continue;
    const ratio = finalSeg / Math.max(0.35, expectedDur[n - 1]);
    const finalCost = baseC + Math.pow(Math.log(Math.max(0.18, Math.min(5.5, ratio))), 2) * 3.2;
    if (finalCost < bestFinalCost) {
      bestFinalCost = finalCost;
      bestLastIdx = c;
    }
  }

  // Backtrack optimal cut times
  const cutTimes: number[] = new Array(n + 1);
  cutTimes[0] = 0;
  cutTimes[n] = totalDur;
  if (Number.isFinite(bestFinalCost)) {
    let curIdx = bestLastIdx;
    for (let b = lastB; b >= 0; b--) {
      cutTimes[b + 1] = boundaryCandidates[b][curIdx].tSec;
      curIdx = dpPrev[b][curIdx];
      if (b > 0 && curIdx < 0) curIdx = 0;
    }
  } else {
    for (let i = 1; i < n; i++) {
      cutTimes[i] = expectedCut[i];
    }
  }

  const durations: number[] = [];
  let accumulated = 0;
  for (let i = 0; i < n; i++) {
    const isLast = i === n - 1;
    const rawSeg = isLast ? Math.max(0.15, totalDur - accumulated) : Math.max(0.15, cutTimes[i + 1] - cutTimes[i]);
    const rounded = Number(rawSeg.toFixed(4));
    durations.push(rounded);
    accumulated += rounded;
  }
  return durations;
}

function normalizeVoiceCharSlug(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
    .replace(/^_+|_+$/g, '');
}

function inferCharacterGenderForVoice(c?: BlueprintCharacterSpec): 'male' | 'female' | undefined {
  if (!c) return undefined;
  const normVp = normalizeVoiceProfileAlias(c.voiceProfile);
  if (normVp === 'female_warm' || normVp === 'female_bright' || normVp === 'child_voice') {
    return 'female';
  }
  if (normVp === 'male_deep' || normVp === 'male_youth' || normVp === 'male_elder') {
    return 'male';
  }
  if (c.appearance?.gender === 'female') return 'female';
  if (c.appearance?.gender === 'male') return 'male';
  const hint = `${c.name || ''} ${c.role || ''} ${c.characterId || ''}`.toLowerCase();
  if (/\b(female|woman|girl|lady|mother|mom|maa|sister|didi|wife|bhabhi|devi|priya|ananya|meera|radha|sita|kanya|neha|pooja)\b/i.test(hint)) {
    return 'female';
  }
  if (/\b(male|man|boy|father|dad|brother|bhai|husband|sage|acharya|guru|pandit|rahul|arjun|rohan|doctor|boss|ram|shyam|amit)\b/i.test(hint)) {
    return 'male';
  }
  return undefined;
}

function inferDefaultVoiceProfile(
  c?: BlueprintCharacterSpec,
  gender?: 'male' | 'female',
): BlueprintVoiceProfile | undefined {
  const normVp = normalizeVoiceProfileAlias(c?.voiceProfile);
  if (normVp) return normVp;
  const ageGroup = c?.ageGroup || c?.appearance?.ageGroup;
  if (ageGroup === 'child') return 'child_voice';
  const effectiveGender = gender || inferCharacterGenderForVoice(c);
  if (effectiveGender === 'female') {
    return ageGroup === 'teen' ? 'female_bright' : 'female_warm';
  }
  if (effectiveGender === 'male') {
    if (ageGroup === 'elder' || c?.role === 'sage') return 'male_elder';
    if (ageGroup === 'teen') return 'male_youth';
    return 'male_deep';
  }
  return undefined;
}

/**
 * Extracts deterministic per-shot character voice-lock specifications from a storyboard
 * so every recurring character keeps the exact same natural neural voice across all shots.
 */
export function buildStoryboardVoiceSpecs(
  storyboard: NormalizedStoryboardDoc,
): ShotCharacterVoiceInput[] {
  const scenes = storyboard?.scenes || [];
  const knownByKey = new Map<string, BlueprintCharacterSpec>();

  // Pass 1: Index all character specs across all shots so off-screen / B-roll shots can inherit their locked voice
  for (const scene of scenes) {
    const chars = scene.customAnim?.blueprintShot?.characters || [];
    for (const c of chars) {
      const keys = [
        normalizeVoiceCharSlug(c.characterId),
        normalizeVoiceCharSlug(c.id),
        normalizeVoiceCharSlug(c.name),
      ].filter(Boolean);
      for (const key of keys) {
        const existing = knownByKey.get(key);
        if (!existing) {
          knownByKey.set(key, c);
        } else {
          // Merge missing voice attributes if a later shot provides them
          knownByKey.set(key, {
            ...existing,
            voiceProfile: existing.voiceProfile || c.voiceProfile,
            voicePitch: existing.voicePitch ?? c.voicePitch,
            voiceRate: existing.voiceRate ?? c.voiceRate,
            ageGroup: existing.ageGroup || c.ageGroup,
            characterId: existing.characterId || c.characterId,
            ...(existing.appearance || c.appearance
              ? {
                  appearance: {
                    ...(c.appearance || {}),
                    ...(existing.appearance || {}),
                  },
                }
              : {}),
          });
        }
      }
    }
  }

  // Pass 2: Resolve active speaking character for each shot
  return scenes.map((scene, shotIndex) => {
    const bpShot = scene.customAnim?.blueprintShot;
    const chars = bpShot?.characters || [];
    const explicitSpeakerCharId = (
      scene.speakerCharacterId ||
      bpShot?.speakerCharacterId ||
      ''
    ).trim();
    const explicitKey = normalizeVoiceCharSlug(explicitSpeakerCharId);
    const shotSpeakerGender = bpShot?.speakerGender || scene.speaker || bpShot?.speaker;
    const shotVoicePitch =
      typeof bpShot?.voicePitch === 'number' && Number.isFinite(bpShot.voicePitch)
        ? clampNaturalVoicePitch(bpShot.voicePitch)
        : undefined;
    const shotVoiceRate =
      typeof bpShot?.voiceRate === 'number' && Number.isFinite(bpShot.voiceRate)
        ? clampNaturalVoiceRate(bpShot.voiceRate)
        : undefined;

    // Off-screen narrator shots stay locked to their own dedicated narrator voice slot
    // (unless explicit per-turn dialogueTurns[] are authored for this shot!)
    const hasExplicitDialogueTurns =
      Array.isArray(bpShot?.dialogueTurns) &&
      bpShot.dialogueTurns.some((t) => t && typeof t.text === 'string' && t.text.trim().length > 0);
    if (bpShot?.isNarrator === true && !hasExplicitDialogueTurns) {
      const narratorGender: 'male' | 'female' = shotSpeakerGender === 'female' ? 'female' : 'male';
      return {
        shotIndex,
        speaker: narratorGender,
        speakerCharacterId: explicitSpeakerCharId || 'narrator',
        characterId: explicitSpeakerCharId || 'narrator',
        characterName: 'Narrator',
        voiceProfile: narratorGender === 'female' ? 'female_warm' : 'male_deep',
        ...(shotVoicePitch !== undefined ? { voicePitch: shotVoicePitch } : {}),
        ...(shotVoiceRate !== undefined ? { voiceRate: shotVoiceRate } : {}),
      };
    }

    let matchedChar: BlueprintCharacterSpec | undefined;

    if (explicitKey) {
      matchedChar =
        chars.find(
          (c) =>
            normalizeVoiceCharSlug(c.characterId) === explicitKey ||
            normalizeVoiceCharSlug(c.id) === explicitKey ||
            normalizeVoiceCharSlug(c.name) === explicitKey,
        ) || knownByKey.get(explicitKey);
    }

    if (!matchedChar && chars.length === 1) {
      matchedChar = chars[0];
    } else if (!matchedChar && chars.length > 1) {
      const speakingChars = chars.filter(
        (c) => c.action === 'speaking' || c.action === 'explaining',
      );
      if (speakingChars.length === 1) {
        matchedChar = speakingChars[0];
      } else if (speakingChars.length > 1 && shotSpeakerGender) {
        matchedChar =
          speakingChars.find(
            (c) => inferCharacterGenderForVoice(c) === shotSpeakerGender,
          ) || speakingChars[0];
      } else if (speakingChars.length > 1) {
        matchedChar = speakingChars[0];
      } else if (shotSpeakerGender) {
        matchedChar =
          chars.find((c) => inferCharacterGenderForVoice(c) === shotSpeakerGender) ||
          chars[0];
      } else {
        matchedChar = chars[0];
      }
    }

    const hydratedChar =
      matchedChar
        ? knownByKey.get(
            normalizeVoiceCharSlug(
              matchedChar.characterId || matchedChar.id || matchedChar.name,
            ),
          ) || matchedChar
        : undefined;

    const resolvedCharId =
      explicitSpeakerCharId ||
      hydratedChar?.characterId ||
      (hydratedChar?.name ? normalizeVoiceCharSlug(hydratedChar.name) : '') ||
      undefined;
    const resolvedGender =
      shotSpeakerGender || inferCharacterGenderForVoice(hydratedChar);
    const resolvedVoiceProfile =
      normalizeVoiceProfileAlias(hydratedChar?.voiceProfile) ||
      (resolvedCharId ? inferDefaultVoiceProfile(hydratedChar, resolvedGender) : undefined);

    const resolvedDialogueTurns =
      Array.isArray(bpShot?.dialogueTurns) && bpShot.dialogueTurns.length > 0
        ? bpShot.dialogueTurns
            .filter((t) => t && typeof t.text === 'string' && t.text.trim())
            .map((t) => {
              const rawTurnSpeaker = t.speakerId?.trim() || t.speakerCharacterId?.trim() || '';
              const turnKey = normalizeVoiceCharSlug(rawTurnSpeaker);
              const turnChar =
                (turnKey
                  ? chars.find(
                      (c) =>
                        normalizeVoiceCharSlug(c.characterId) === turnKey ||
                        normalizeVoiceCharSlug(c.id) === turnKey ||
                        normalizeVoiceCharSlug(c.name) === turnKey,
                    ) || knownByKey.get(turnKey)
                  : undefined) || hydratedChar;
              const turnGender =
                t.speaker || inferCharacterGenderForVoice(turnChar) || resolvedGender;
              const turnCharId =
                rawTurnSpeaker ||
                turnChar?.characterId ||
                resolvedCharId ||
                `turn_${turnGender}`;
              const turnVoiceProfile =
                normalizeVoiceProfileAlias(t.voiceProfile) ||
                normalizeVoiceProfileAlias(turnChar?.voiceProfile) ||
                inferDefaultVoiceProfile(turnChar, turnGender);
              const turnPitch =
                typeof t.voicePitch === 'number' && Number.isFinite(t.voicePitch)
                  ? clampNaturalVoicePitch(t.voicePitch)
                  : typeof turnChar?.voicePitch === 'number'
                    ? clampNaturalVoicePitch(turnChar.voicePitch)
                    : undefined;
              const turnRate =
                typeof t.voiceRate === 'number' && Number.isFinite(t.voiceRate)
                  ? clampNaturalVoiceRate(t.voiceRate)
                  : typeof turnChar?.voiceRate === 'number'
                    ? clampNaturalVoiceRate(turnChar.voiceRate)
                    : undefined;
              return {
                speakerId: turnCharId,
                ...(t.speakerCharacterId?.trim()
                  ? { speakerCharacterId: t.speakerCharacterId.trim() }
                  : {}),
                text: t.text.trim(),
                speaker: turnGender,
                gender: turnGender,
                ...(turnChar?.ageGroup || turnChar?.appearance?.ageGroup
                  ? { ageGroup: turnChar.ageGroup || turnChar.appearance?.ageGroup }
                  : {}),
                characterName: turnChar?.name,
                voiceProfile: turnVoiceProfile,
                ...(turnPitch !== undefined ? { voicePitch: turnPitch } : {}),
                ...(turnRate !== undefined ? { voiceRate: turnRate } : {}),
                ...(typeof t.pauseAfterSec === 'number' && Number.isFinite(t.pauseAfterSec)
                  ? { pauseAfterSec: Math.max(0, Math.min(2.0, t.pauseAfterSec)) }
                  : {}),
              };
            })
        : undefined;

    return {
      shotIndex,
      speaker: resolvedGender,
      gender: resolvedGender,
      ...(hydratedChar?.ageGroup || hydratedChar?.appearance?.ageGroup
        ? { ageGroup: hydratedChar.ageGroup || hydratedChar.appearance?.ageGroup }
        : {}),
      speakerCharacterId: explicitSpeakerCharId || undefined,
      characterId: resolvedCharId,
      characterName: hydratedChar?.name,
      voiceProfile: resolvedVoiceProfile,
      voicePitch:
        shotVoicePitch ??
        (typeof hydratedChar?.voicePitch === 'number'
          ? clampNaturalVoicePitch(hydratedChar.voicePitch)
          : undefined),
      voiceRate:
        shotVoiceRate ??
        (typeof hydratedChar?.voiceRate === 'number'
          ? clampNaturalVoiceRate(hydratedChar.voiceRate)
          : undefined),
      ...(typeof bpShot?.autoExtendDuration === 'boolean'
        ? { autoExtendDuration: bpShot.autoExtendDuration }
        : {}),
      ...(resolvedDialogueTurns && resolvedDialogueTurns.length > 0
        ? { dialogueTurns: resolvedDialogueTurns }
        : {}),
    };
  });
}

/**
 * Compact cache signature for character voice-lock specs and dialogueTurns[] text so editing
 * character voice settings OR dialogueTurns[] text always invalidates stale cached narration tracks cleanly.
 */
export function buildVoiceSpecsSignature(specs?: ShotCharacterVoiceInput[]): string {
  if (!specs || specs.length === 0) return '';
  return specs
    .map((s) => {
      const base = `${s.speakerCharacterId || s.characterId || ''}:${s.voiceProfile || ''}:${s.voicePitch ?? ''}:${s.voiceRate ?? ''}:${s.speaker || ''}:${s.autoExtendDuration ? 'ext' : 'fit'}`;
      if (s.dialogueTurns && s.dialogueTurns.length > 0) {
        const turnsSig = s.dialogueTurns
          .map((t) => `${t.speakerId}:${t.voiceProfile || ''}:${t.voicePitch ?? ''}:${t.voiceRate ?? ''}:${t.pauseAfterSec ?? ''}:${String(t.text || '').trim()}`)
          .join(',');
        return `${base}[${turnsSig}]`;
      }
      return base;
    })
    .join('|');
}

/**
 * Single canonical timeline lead-in / trail-out / duration-preservation resolver shared between
 * Live Preview (`BrowserMp4ExportPanel`) and Final MP4 Export (`exportBrowserNativeMp4`)
 * so exact frame positions, cut points, and audio alignment match 1:1.
 */
export function resolveStoryboardTimelineLeadTrail(params: {
  storyboard: NormalizedStoryboardDoc;
  hasAudioSelected: boolean;
  hasActualAudioBufferOrDuration: boolean;
  isExternalUploadedAudio?: boolean;
  hasExplicitPerShotAudio?: boolean;
}): {
  exactShotDurationsLocked: boolean;
  shouldPreserveAuthoredDurations: boolean;
  /** True when authored shot durationSec values must act as a minimum floor (prevents 31.6s -> 28.5s shrink). */
  minAuthoredDurationFloor: boolean;
  leadInSec: number;
  trailOutSec: number;
} {
  const rawScenes = params.storyboard?.scenes || [];
  const storyboardAutoExtend = params.storyboard?.audio?.autoExtendDuration === true;
  const anyShotAutoExtend =
    storyboardAutoExtend ||
    rawScenes.some((sc) => Boolean(sc.customAnim?.blueprintShot?.autoExtendDuration));
  const allScenesHaveExplicitDur =
    rawScenes.length > 0 &&
    rawScenes.every((sc) => {
      const d = sc.duration_sec ?? sc.durationSec;
      return typeof d === 'number' && Number.isFinite(d) && d >= 0.8;
    });
  const isExternal = Boolean(params.isExternalUploadedAudio);
  const hasPerShot = Boolean(params.hasExplicitPerShotAudio);
  const shouldPreserveAuthoredDurations = !hasPerShot && !isExternal;
  const exactShotDurationsLocked =
    !anyShotAutoExtend && !isExternal && allScenesHaveExplicitDur;
  const minAuthoredDurationFloor = exactShotDurationsLocked;
  const activeAudio = params.hasAudioSelected && params.hasActualAudioBufferOrDuration;
  const leadInSec = !activeAudio || exactShotDurationsLocked ? 0 : AUDIO_LEAD_IN_SEC;
  const trailOutSec = !activeAudio || exactShotDurationsLocked ? 0 : AUDIO_TRAIL_OUT_SEC;
  return {
    exactShotDurationsLocked,
    shouldPreserveAuthoredDurations,
    minAuthoredDurationFloor,
    leadInSec,
    trailOutSec,
  };
}

/**
 * Compiles storyboard scenes into a millisecond-synced visual & karaoke word timeline.
 * When `shotAudioDurationsSec` is provided, locks each shot's visual duration strictly to its
 * own TTS audio segment (`shotAudioDuration + 0.15s pause`) so icons never drift early or late.
 */
export function compileTimedStoryboard(
  storyboard: NormalizedStoryboardDoc,
  audioDurationSec?: number | null,
  visualPreset?: VisualPresetId,
  leadInSec = AUDIO_LEAD_IN_SEC,
  trailOutSec = AUDIO_TRAIL_OUT_SEC,
  shotAudioDurationsSec?: number[] | null,
  interShotPauseSec = SHOT_PAUSE_SEC,
  voiceBuffer?: AudioBuffer | null,
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][] | null,
  preserveAuthoredDurations = false,
  whisperShotWordsMap?: Map<number, TimedWordToken[]> | null,
  isExternalUploadedAudio = false,
  lockMinAuthoredDuration = false,
): {
  scenes: CompiledTimelineScene[];
  totalDurationSec: number;
  effectiveLeadInSec: number;
  effectiveTrailOutSec: number;
} {
  const rawScenes =
    storyboard.scenes && storyboard.scenes.length > 0
      ? storyboard.scenes
      : [
          {
            scene_type: 'cosmic_hook' as const,
            camera_move: 'zoom_in' as const,
            duration_sec: 5,
            durationSec: 5,
            kicker: storyboard.title || 'Studio Preview',
            caption: storyboard.caption || storyboard.title || 'OmniFlow Studio',
            title: storyboard.title || 'Studio Preview',
            narration: storyboard.narration || storyboard.caption || storyboard.title || '',
            elevenlabs_script: storyboard.elevenlabs_script || storyboard.narration || '',
            houses: [],
            accent_keyword: 'wealth' as const,
            visual: 'cosmic_hook',
            slices: [],
          },
        ];

  const resolvedPreset: VisualPresetId | undefined =
    visualPreset ?? (storyboard.preset as VisualPresetId | undefined);

  const hasLockedPerShotDurations =
    Array.isArray(shotAudioDurationsSec) &&
    shotAudioDurationsSec.length === rawScenes.length &&
    shotAudioDurationsSec.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0.15);

  const weights = rawScenes.map((s) => {
    const derivedTurnsText = deriveNarrationFromDialogueTurns(s.customAnim?.blueprintShot?.dialogueTurns);
    const rawSpokenText = stripSsmlBreakTags(s.narration || derivedTurnsText || '');
    const cleanText = rawSpokenText || stripSsmlBreakTags(s.caption || '');
    const holdExtra = Math.max(0, Math.min(4, Number(s.customAnim?.blueprintShot?.holdEndSec ?? 0) || 0));
    const explicitDur = Math.max(0.5, Number(s.duration_sec || s.durationSec || 4)) + holdExtra;
    const spokenWeight = rawSpokenText
      ? estimateSpokenDurationWeight(rawSpokenText)
      : cleanText
        ? estimateSpokenDurationWeight(cleanText)
        : 0;
    const charWeight = Math.max(12, cleanText.length);
    return { explicitDur, charWeight, spokenWeight, hasSpokenText: spokenWeight > 0, holdExtra };
  });

  const sumExplicit = Math.max(0.5, weights.reduce((acc, w) => acc + w.explicitDur, 0));
  const hasRealAudio =
    hasLockedPerShotDurations ||
    (typeof audioDurationSec === 'number' &&
      Number.isFinite(audioDurationSec) &&
      audioDurationSec > 0.25);

  // Exact Voice-to-Caption Duration Lock (zero early cutoff, zero cross-shot spillover, zero 40s inflation):
  // - Without voiceover, lock strictly to sum(shots[].durationSec) with 0s trail-out padding.
  // - With per-shot TTS durations (`shotAudioDurationsSec`), lock EVERY shot 1:1 to its real spoken audio slot
  //   (`shotAudioDurationsSec[i] + leadIn/interShotPause`) so Shot N+1's voice NEVER spills into Shot N's caption.
  // - With continuous real voiceover (`audioDurationSec`), lock spoken timeline strictly to actual `rawSpokenDurationSec`
  //   with at most a tiny crisp trailing breath (`<= 0.25s`) so captions finish cleanly when the voice ends.
  const effectiveLeadInSec = hasRealAudio ? Math.max(0, leadInSec) : 0;
  const pauseBetweenShots = Math.max(0, interShotPauseSec);

  const lockedPerShotSlotTotals: number[] = hasLockedPerShotDurations
    ? rawScenes.map((sc, idx) => {
        const isLast = idx === rawScenes.length - 1;
        const audioSlot =
          shotAudioDurationsSec![idx] +
          (idx === 0 ? effectiveLeadInSec : 0) +
          (isLast ? 0 : pauseBetweenShots);
        const turnCount = sc.customAnim?.blueprintShot?.dialogueTurns?.length ?? 0;
        if (
          !isExternalUploadedAudio &&
          (preserveAuthoredDurations || lockMinAuthoredDuration || turnCount >= 8)
        ) {
          return Math.max(weights[idx].explicitDur, audioSlot);
        }
        return audioSlot;
      })
    : [];

  const lockedSpokenTotal = hasLockedPerShotDurations
    ? shotAudioDurationsSec!.reduce((a, b) => a + b, 0) +
      Math.max(0, rawScenes.length - 1) * pauseBetweenShots
    : 0;
  const hasHighTurnShot =
    !isExternalUploadedAudio &&
    rawScenes.some((sc) => (sc.customAnim?.blueprintShot?.dialogueTurns?.length ?? 0) >= 8);
  const rawSpokenDurationSec = hasLockedPerShotDurations
    ? lockedSpokenTotal
    : hasRealAudio
      ? (audioDurationSec as number)
      : sumExplicit;

  let spokenDurationSec = rawSpokenDurationSec;
  let effectiveTrailOutSec = 0;

  if (!hasRealAudio) {
    spokenDurationSec = sumExplicit;
    effectiveTrailOutSec = 0;
  } else if (hasLockedPerShotDurations) {
    const lockedSlotSum = lockedPerShotSlotTotals.reduce((a, b) => a + b, 0);
    spokenDurationSec = Math.max(0.1, lockedSlotSum - effectiveLeadInSec);
    effectiveTrailOutSec = Math.min(0.25, Math.max(0, trailOutSec));
  } else if (preserveAuthoredDurations || (lockMinAuthoredDuration && !isExternalUploadedAudio)) {
    // Honor authored JSON per-shot durationSec cleanly as minimum floor when exact shot durations are locked
    spokenDurationSec = Math.max(sumExplicit - effectiveLeadInSec, rawSpokenDurationSec);
    effectiveTrailOutSec = Math.min(0.25, Math.max(0, trailOutSec));
  } else if (hasHighTurnShot) {
    // High-dialogue shots (e.g., 40 turns / 16.0s) must never truncate below authored total durationSec (e.g. 60.0s)
    spokenDurationSec = Math.max(sumExplicit - effectiveLeadInSec, rawSpokenDurationSec);
    effectiveTrailOutSec = Math.min(0.25, Math.max(0, trailOutSec));
  } else {
    // Continuous real voiceover: align directly to actual spoken audio duration so captions never drift past voice end
    spokenDurationSec = Math.max(0.1, rawSpokenDurationSec);
    effectiveTrailOutSec = Math.min(0.25, Math.max(0, trailOutSec));
  }

  const spokenEndSec = effectiveLeadInSec + spokenDurationSec;
  const totalDurationSec = Number(
    Math.max(
      0.5,
      (preserveAuthoredDurations || (lockMinAuthoredDuration && !isExternalUploadedAudio) || hasHighTurnShot) && !hasLockedPerShotDurations ? sumExplicit : 0,
      spokenEndSec + effectiveTrailOutSec,
    ).toFixed(3),
  );

  // Precompute strictly monotonic, exact-sum spoken durations for proportional real-audio mode
  // by spoken word/syllable count of each shot's narration (when external audio has no per-shot timestamps).
  const proportionalSpokenDurations: number[] = (() => {
    if (hasLockedPerShotDurations || !hasRealAudio) return [];
    const sumSpoken = weights.reduce((acc, w) => acc + (w.hasSpokenText ? w.spokenWeight : 0), 0);
    let baseShares: number[];
    if (sumSpoken > 0) {
      const silentShareUnit = Math.max(4, (sumSpoken / Math.max(1, rawScenes.length)) * 0.25);
      const rawShares = weights.map((w) =>
        w.hasSpokenText ? w.spokenWeight : Math.max(silentShareUnit, w.explicitDur * 2),
      );
      const shareSum = rawShares.reduce((a, b) => a + b, 0) || 1;
      baseShares = rawShares.map((s) => Math.max(0.1, spokenDurationSec * (s / shareSum)));
    } else {
      const scaleFactor = spokenDurationSec / Math.max(0.5, sumExplicit);
      baseShares = weights.map((w) => Math.max(0.1, w.explicitDur * scaleFactor));
    }
    if (hasHighTurnShot) {
      const lockedIndices = new Set<number>();
      let lockedSum = 0;
      let flexSum = 0;
      for (let i = 0; i < rawScenes.length; i++) {
        const turnCount = rawScenes[i].customAnim?.blueprintShot?.dialogueTurns?.length ?? 0;
        if (turnCount >= 8) {
          const minSlot = Math.max(weights[i].explicitDur, baseShares[i]);
          baseShares[i] = minSlot;
          lockedIndices.add(i);
          lockedSum += minSlot;
        } else {
          flexSum += baseShares[i];
        }
      }
      const remainingBudget = Math.max(0.1, spokenDurationSec - lockedSum);
      if (flexSum > 0 && lockedIndices.size < rawScenes.length) {
        for (let i = 0; i < rawScenes.length; i++) {
          if (!lockedIndices.has(i)) {
            baseShares[i] = Math.max(0.1, remainingBudget * (baseShares[i] / flexSum));
          }
        }
      }
    }
    return baseShares;
  })();

  let cursor = 0;
  let prevContext: SceneContextKind | undefined;
  let saturnVisualCount = 0;
  const actionUsage = new Map<string, number>();
  const contextUsage = new Map<SceneContextKind, number>();
  // Explicit diverse visual rotation cycle when a procedural visual (especially 3D Saturn) would exceed 2 appearances:
  // 10th House Kundli -> Time/Obstacle Wheel -> Meditating Sage -> Glowing Diya -> Sacred Kalash -> Lotus Tilak
  const vedicDiversityCycle: Array<{
    context: SceneContextKind;
    action: 'kundli_house_lights_up' | 'walker_stops_at_wall' | 'ai_slow_motion' | 'diya_flame_ignites' | 'kalash_fills';
    visualModeOverride: 'hybrid_kundli' | 'vedic_vector' | 'parallax_25d';
  }> = [
    { context: 'vedic_kundali', action: 'kundli_house_lights_up', visualModeOverride: 'hybrid_kundli' },
    { context: 'editorial_silhouette', action: 'walker_stops_at_wall', visualModeOverride: 'parallax_25d' },
    { context: 'general', action: 'ai_slow_motion', visualModeOverride: 'vedic_vector' }, // Borderless Meditating Sage on starfield
    { context: 'vedic_upay', action: 'diya_flame_ignites', visualModeOverride: 'parallax_25d' },
    { context: 'vedic_wealth', action: 'kalash_fills', visualModeOverride: 'vedic_vector' },
    { context: 'vedic_vivah', action: 'ai_slow_motion', visualModeOverride: 'vedic_vector' }, // Lotus Tilak / Sacred Blossom
  ];
  let diversityCursor = 0;
  const storyboardVoiceSpecs = buildStoryboardVoiceSpecs(storyboard);

  const compiled: CompiledTimelineScene[] = rawScenes.map((scene, idx) => {
    const isLast = idx === rawScenes.length - 1;
    const startSec = cursor;
    const shotExtraLead = idx === 0 ? effectiveLeadInSec : 0;
    const shotExtraTrail = isLast
      ? effectiveTrailOutSec
      : hasLockedPerShotDurations
        ? pauseBetweenShots
        : 0;

    let endSec: number;
    if (hasLockedPerShotDurations) {
      // Strict 1:1 audio-visual lock to measured per-shot audio duration (zero spillover into next shot)
      const slotDur = lockedPerShotSlotTotals[idx];
      endSec = isLast
        ? totalDurationSec
        : Math.min(spokenEndSec, startSec + slotDur);
    } else if (preserveAuthoredDurations) {
      const authoredDur = weights[idx].explicitDur;
      endSec = isLast ? totalDurationSec : startSec + authoredDur;
    } else if (hasRealAudio) {
      const spokenDur = proportionalSpokenDurations[idx] ?? spokenDurationSec / Math.max(1, rawScenes.length);
      endSec = isLast
        ? totalDurationSec
        : Math.min(spokenEndSec, startSec + shotExtraLead + spokenDur);
    } else {
      const spokenDur = weights[idx].explicitDur;
      endSec = isLast ? totalDurationSec : startSec + spokenDur;
    }
    // Guarantee strict monotonicity even under floating-point edge rounding
    if (!isLast && endSec <= startSec) {
      endSec = Math.min(totalDurationSec, startSec + 0.1);
    }
    cursor = endSec;

    const durationSec = Math.max(0.1, endSec - startSec);
    const derivedTurnsNarration = deriveNarrationFromDialogueTurns(
      scene.customAnim?.blueprintShot?.dialogueTurns,
    );
    let cleanNarration = stripSsmlBreakTags(
      scene.narration || derivedTurnsNarration || scene.caption || scene.title || '',
    )
      .normalize('NFC')
      .trim();
    let cleanCaption = stripSsmlBreakTags(
      scene.caption || scene.customAnim?.blueprintShot?.captionText || derivedTurnsNarration || scene.title || '',
    )
      .normalize('NFC')
      .trim();
    const cleanKicker = stripSsmlBreakTags(scene.kicker || '')
      .normalize('NFC')
      .trim();

    // Strip duplicate bare website URLs on closing CTA ONLY when a matching brand footer URL is already displayed,
    // NEVER overwriting user scripts/captions with hardcoded Vedic Kundali copy!
    const isOutroCtaShot = (isLast && rawScenes.length >= 2) || scene.scene_type === 'cta_seal';
    let effectiveScene = scene;
    if (isOutroCtaShot) {
      const brandUrlRaw = String(storyboard.brand?.footerUrl || storyboard.brand?.cta || '').trim();
      const brandUrlHost = brandUrlRaw
        .toLowerCase()
        .replace(/^https?:\/\//i, '')
        .replace(/^www\./i, '')
        .replace(/\/+$/g, '')
        .trim();
      const hasDuplicateBrandUrl = (txt: string): boolean => {
        if (!txt || brandUrlHost.length < 4) return false;
        return txt.toLowerCase().replace(/^https?:\/\//i, '').replace(/^www\./i, '').includes(brandUrlHost);
      };
      const origBp = scene.customAnim?.blueprintShot;
      if (origBp && brandUrlHost.length >= 4) {
        let bpMutated = false;
        const nextBp: BlueprintShotSpec = { ...origBp };
        if (nextBp.highlightCallout && hasDuplicateBrandUrl(nextBp.highlightCallout)) {
          delete nextBp.highlightCallout;
          bpMutated = true;
        }
        if (nextBp.badge && hasDuplicateBrandUrl(nextBp.badge)) {
          delete nextBp.badge;
          bpMutated = true;
        }
        if (Array.isArray(nextBp.props) && nextBp.props.length > 0) {
          const cleanedProps = nextBp.props.map((p) => {
            if (p.label && hasDuplicateBrandUrl(p.label)) {
              bpMutated = true;
              const copy = { ...p };
              delete copy.label;
              return copy;
            }
            return p;
          });
          if (bpMutated) nextBp.props = cleanedProps;
        }
        if (bpMutated) {
          effectiveScene = {
            ...scene,
            customAnim: {
              ...scene.customAnim,
              blueprintShot: nextBp,
            },
          };
        }
      }
    }

    // Build word-level karaoke timestamps locked strictly to the voiced window,
    // dialogueTurns[] voiced windows, speech cadence pauses, and narration-to-caption anchor alignment!
    const sbExtra = storyboard as unknown as {
      animation?: { captionMode?: string };
      cinemaStyle?: { animation?: { captionMode?: string } };
      blueprintConfig?: { segmentationMode?: string };
    };
    const resolvedCaptionMode =
      (effectiveScene.customAnim?.blueprintShot as { captionMode?: string } | undefined)?.captionMode ??
      (effectiveScene.customAnim as { captionMode?: string } | undefined)?.captionMode ??
      sbExtra.cinemaStyle?.animation?.captionMode ??
      sbExtra.animation?.captionMode ??
      (sbExtra.blueprintConfig?.segmentationMode === 'short_punchy' ? 'standard_short' : 'rich_phrases');
    const explicitCaptionOverride = effectiveScene.customAnim?.blueprintShot?.captionText?.trim();
    const cleanedExplicitCaption =
      explicitCaptionOverride && explicitCaptionOverride.length > 0
        ? stripSsmlBreakTags(explicitCaptionOverride).normalize('NFC').trim()
        : '';
    const tokenSourceText = (() => {
      if (!cleanedExplicitCaption) return cleanNarration;
      if (!cleanNarration || resolvedCaptionMode === 'standard_short') {
        return cleanedExplicitCaption;
      }
      const narToks = cleanNarration.split(/\s+/).filter(Boolean).map(normalizeAnchorToken).filter(Boolean);
      const capToks = cleanedExplicitCaption.split(/\s+/).filter(Boolean).map(normalizeAnchorToken).filter(Boolean);
      if (narToks.length === 0) return cleanedExplicitCaption;
      if (capToks.join(' ') === narToks.join(' ')) return cleanedExplicitCaption;
      // In rich_phrases karaoke mode, word highlighting MUST track the full spoken narration/dialogue
      // so audio-to-word highlight sync never drifts on trimmed/summarized captionText overrides.
      if (resolvedCaptionMode === 'rich_phrases') {
        return cleanNarration;
      }
      const narSet = new Set(narToks);
      let sharedCount = 0;
      for (const ct of capToks) {
        if (narSet.has(ct)) sharedCount++;
      }
      const overlapVsNar = sharedCount / Math.max(1, narToks.length);
      if (capToks.length < narToks.length * 0.6 || overlapVsNar < 0.5) {
        return cleanNarration;
      }
      return cleanedExplicitCaption;
    })();
    const rawWords = tokenSourceText.split(/\s+/).filter(Boolean);

    const actualShotAudioDurationSec = hasLockedPerShotDurations
      ? shotAudioDurationsSec![idx]
      : undefined;
    const holdExtraSec = hasLockedPerShotDurations ? 0 : weights[idx].holdExtra;
    let leadNorm = shotExtraLead > 0 ? Math.min(0.25, shotExtraLead / durationSec) : 0;
    const totalSilentTailSec =
      actualShotAudioDurationSec !== undefined
        ? Math.max(0, durationSec - shotExtraLead - actualShotAudioDurationSec)
        : shotExtraTrail + holdExtraSec;
    let trailNorm = totalSilentTailSec > 0 ? Math.min(0.62, totalSilentTailSec / durationSec) : 0;

    // When real decoded voice audio is present, snap the shot's word start/end directly to its actual voiced RMS boundaries!
    if (voiceBuffer && voiceBuffer.duration > 0.2) {
      const sliceVoiceStart = Math.max(0, startSec - effectiveLeadInSec);
      const sliceVoiceEnd = Math.min(
        voiceBuffer.duration,
        Math.max(sliceVoiceStart, endSec - effectiveLeadInSec - shotExtraTrail),
      );
      const detected = detectVoicedWindowInAudioSlice(voiceBuffer, sliceVoiceStart, sliceVoiceEnd);
      if (detected) {
        const absVoicedStart = effectiveLeadInSec + detected.startSec;
        const absVoicedEnd = effectiveLeadInSec + detected.endSec;
        const snappedLead = Math.max(0, Math.min(0.45, (absVoicedStart - startSec) / durationSec));
        const snappedTrail = Math.max(0, Math.min(0.68, (endSec - absVoicedEnd) / durationSec));
        if (1 - snappedLead - snappedTrail >= 0.14) {
          leadNorm = snappedLead;
          trailNorm = snappedTrail;
        }
      }
    }

    const usableSpan =
      actualShotAudioDurationSec !== undefined && !(voiceBuffer && voiceBuffer.duration > 0.2)
        ? Math.max(0.12, Math.min(1 - leadNorm, actualShotAudioDurationSec / Math.max(0.1, durationSec)))
        : Math.max(0.12, 1 - leadNorm - trailNorm);
    const voicedEndNorm = Math.min(1, leadNorm + usableSpan);

    // Build exact per-turn voiced windows for multi-speaker `dialogueTurns[]` strictly inside this shot's [leadNorm, voicedEndNorm]
    const rawBpTurns = Array.isArray(effectiveScene.customAnim?.blueprintShot?.dialogueTurns)
      ? effectiveScene.customAnim!.blueprintShot!.dialogueTurns!
          .filter((t) => t && !isEmptyOrPunctuationOnlyDialogue(t.text))
          .map((t) => ({ ...t, text: normalizeDevanagariDigits(t.text) }))
      : [];
    const exactTurnTimings =
      Array.isArray(shotTurnTimingsSec?.[idx]) && shotTurnTimingsSec![idx]!.length > 0
        ? shotTurnTimingsSec![idx]!
        : null;
    const dialogueTurnWindows: CompiledDialogueTurnWindow[] | undefined =
      rawBpTurns.length > 0
        ? (() => {
            const clampShotNorm = (v: number) =>
              Math.max(leadNorm, Math.min(voicedEndNorm, Number.isFinite(v) ? v : leadNorm));
            if (exactTurnTimings && exactTurnTimings.length === rawBpTurns.length) {
              const lastEndSec = exactTurnTimings[exactTurnTimings.length - 1]?.endSec || 0;
              const availableVoicedSec = Math.max(0.05, (voicedEndNorm - leadNorm) * durationSec);
              const scale =
                lastEndSec > availableVoicedSec + 0.02 ? availableVoicedSec / lastEndSec : 1;
              return rawBpTurns.map((bpTurn, ti) => {
                const timing = exactTurnTimings[ti];
                const startNorm = clampShotNorm((shotExtraLead + timing.startSec * scale) / durationSec);
                const voicedStartNorm = clampShotNorm(
                  (shotExtraLead + timing.voicedStartSec * scale) / durationSec,
                );
                const turnVoicedEndNorm = Math.max(
                  voicedStartNorm,
                  clampShotNorm((shotExtraLead + timing.voicedEndSec * scale) / durationSec),
                );
                const endNorm = Math.max(
                  turnVoicedEndNorm,
                  clampShotNorm((shotExtraLead + timing.endSec * scale) / durationSec),
                );
                return {
                  speakerId: bpTurn.speakerId || bpTurn.speakerCharacterId || timing.speakerId,
                  text: normalizeDevanagariDigits(bpTurn.text.trim()),
                  emotion: bpTurn.emotion,
                  startNorm,
                  endNorm,
                  voicedStartNorm,
                  voicedEndNorm: turnVoicedEndNorm,
                };
              });
            }
            // Phonetic-weighted fallback: carve out each turn's `pauseAfterSec` strictly as silent gap
            const turnMeta = rawBpTurns.map((bpTurn, ti) => {
              const tWords = stripSsmlBreakTags(bpTurn.text).split(/\s+/).filter(Boolean);
              const spokenW = Math.max(
                0.8,
                tWords.reduce((acc, w) => acc + estimatePhoneticWordWeight(w), 0),
              );
              const pauseW =
                ti < rawBpTurns.length - 1
                  ? Math.max(0, Math.min(2.0, bpTurn.pauseAfterSec ?? 0.18)) * 3.2
                  : 0;
              return { bpTurn, spokenW, pauseW };
            });
            const totalTurnW =
              turnMeta.reduce((acc, m) => acc + m.spokenW + m.pauseW, 0) || 1;
            let tCursor = leadNorm;
            return turnMeta.map(({ bpTurn, spokenW, pauseW }, ti) => {
              const startNorm = tCursor;
              const spokenSpan = (spokenW / totalTurnW) * usableSpan;
              const pauseSpan = (pauseW / totalTurnW) * usableSpan;
              const turnVoicedEndNorm = Math.min(voicedEndNorm, startNorm + spokenSpan);
              const endNorm =
                ti === turnMeta.length - 1
                  ? voicedEndNorm
                  : Math.min(voicedEndNorm, turnVoicedEndNorm + pauseSpan);
              tCursor = endNorm;
              return {
                speakerId: bpTurn.speakerId || bpTurn.speakerCharacterId || '',
                text: bpTurn.text.trim(),
                emotion: bpTurn.emotion,
                startNorm,
                endNorm,
                voicedStartNorm: startNorm,
                voicedEndNorm: turnVoicedEndNorm,
              };
            });
          })()
        : undefined;

    const whisperWordsForShot = whisperShotWordsMap?.get(idx);
    const words: TimedWordToken[] =
      whisperWordsForShot && whisperWordsForShot.length > 0
        ? whisperWordsForShot
        : alignCaptionWordTimingsToSpeech({
            captionText: tokenSourceText,
            narrationText: cleanNarration,
            leadNorm,
            voicedEndNorm,
            dialogueTurnWindows,
            actualShotAudioDurationSec,
            shotSlotDurationSec: durationSec,
          });

    let context = detectSceneContext(effectiveScene, idx, rawScenes.length, resolvedPreset, prevContext);

    // Enforce strict visual diversity: NEVER repeat 3D Saturn (or any single procedural scene) more than TWICE in a video
    const isVedicTimeline = resolvedPreset === 'vedic_astrology';
    const currentAction = scene.directorSpec?.action;
    const looksLikeSaturnShot =
      currentAction === 'saturn_rings_rotate' ||
      context === 'vedic_graha' ||
      scene.scene_type === 'planet_transit' ||
      (isVedicTimeline &&
        /(शनि|saturn|shani|साढ़ेसाती)/i.test(`${cleanKicker} ${cleanCaption} ${cleanNarration}`) &&
        context !== 'vedic_kundali' &&
        context !== 'vedic_upay' &&
        context !== 'vedic_wealth' &&
        context !== 'vedic_vivah' &&
        context !== 'cta');

    const actionRepeatsTooMuch =
      Boolean(currentAction && currentAction !== 'ai_slow_motion' && (actionUsage.get(currentAction) || 0) >= 2);
    const contextRepeatsTooMuch = !isOutroCtaShot && (contextUsage.get(context) || 0) >= 2;

    if (
      isVedicTimeline &&
      !isOutroCtaShot &&
      ((looksLikeSaturnShot && saturnVisualCount >= 2) || actionRepeatsTooMuch || contextRepeatsTooMuch)
    ) {
      let picked = vedicDiversityCycle[diversityCursor % vedicDiversityCycle.length];
      for (let step = 0; step < vedicDiversityCycle.length; step++) {
        const cand = vedicDiversityCycle[(diversityCursor + step) % vedicDiversityCycle.length];
        if (cand.context !== prevContext && (contextUsage.get(cand.context) || 0) < 2) {
          picked = cand;
          diversityCursor = (diversityCursor + step + 1) % vedicDiversityCycle.length;
          break;
        }
      }
      context = picked.context;
      effectiveScene = {
        ...scene,
        visualModeOverride: scene.visualModeOverride || picked.visualModeOverride,
        directorSpec: scene.directorSpec
          ? {
              ...scene.directorSpec,
              action: picked.action,
            }
          : {
              subject: cleanCaption || 'Vedic Visual',
              action: picked.action,
              trigger_word: rawWords[0] || '',
              camera_move: scene.camera_move || 'zoom_in',
              mood: 'sacred_gold',
              transition: 'glow_dissolve',
              layout_variant: 'full_bleed_center',
            },
      };
    } else if (looksLikeSaturnShot) {
      saturnVisualCount += 1;
    }

    const finalAction = effectiveScene.directorSpec?.action;
    if (finalAction && finalAction !== 'ai_slow_motion') {
      actionUsage.set(finalAction, (actionUsage.get(finalAction) || 0) + 1);
    }
    contextUsage.set(context, (contextUsage.get(context) || 0) + 1);
    prevContext = context;

    const shotVoiceSpec = storyboardVoiceSpecs[idx];

    return {
      index: idx,
      scene: effectiveScene,
      startSec,
      endSec,
      durationSec,
      context,
      transitionKind: (() => {
        const bpTrans = effectiveScene.customAnim?.blueprintShot?.transition;
        if (bpTrans === 'zoom_through' || bpTrans === 'zoom_blur') return 'zoom_through';
        if (bpTrans === 'slide_left' || bpTrans === 'wipe_right' || bpTrans === 'wipe_up' || bpTrans === 'whip_pan') {
          return 'glass_swipe';
        }
        if (
          bpTrans === 'smooth_fade' ||
          bpTrans === 'blur_dissolve' ||
          bpTrans === 'flash_impact' ||
          bpTrans === 'iris_circle' ||
          bpTrans === 'light_leak'
        ) {
          return 'glow_dissolve';
        }
        return pickSceneTransitionKind(idx);
      })(),
      words,
      cleanNarration,
      cleanKicker,
      cleanCaption,
      speakerCharacterId:
        shotVoiceSpec?.speakerCharacterId || shotVoiceSpec?.characterId,
      lockedVoiceProfile: shotVoiceSpec?.voiceProfile,
      voicedStartNorm: leadNorm,
      voicedEndNorm,
      ...(dialogueTurnWindows && dialogueTurnWindows.length > 0 ? { dialogueTurnWindows } : {}),
    };
  });

  const continuityCompiled = applyMultiShotPropContinuity(compiled);
  return { scenes: continuityCompiled, totalDurationSec, effectiveLeadInSec, effectiveTrailOutSec };
}

function normalizeAnchorToken(word: string): string {
  return word
    .normalize('NFC')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

function computeCadenceWordWeight(word: string): { spoken: number; pause: number; isSymbolOnly: boolean } {
  const trimmed = word.trim();
  if (isNonSpokenSymbolToken(trimmed)) {
    const isClauseSeparator = /^[—–→←↔|•]+$/.test(trimmed);
    return { spoken: 0, pause: isClauseSeparator ? 0.35 : 0, isSymbolOnly: true };
  }
  const spoken = Math.max(0.25, estimatePhoneticWordWeight(trimmed));
  if (/[.!?।॥]$/.test(trimmed)) return { spoken, pause: 1.45, isSymbolOnly: false };
  if (/[,;:—–→]$/.test(trimmed)) {
    return { spoken, pause: 0.75, isSymbolOnly: false };
  }
  return { spoken, pause: 0, isSymbolOnly: false };
}

function distributeWordsOverSpan(
  words: string[],
  startNorm: number,
  endNorm: number,
): TimedWordToken[] {
  if (words.length === 0) return [];
  const safeStart = Math.max(0, Math.min(1, startNorm));
  const safeEnd = Math.max(safeStart, Math.min(1, endNorm));
  const span = Math.max(0.0001, safeEnd - safeStart);
  const parts = words.map((w, idx) => {
    const c = computeCadenceWordWeight(w);
    return {
      text: w,
      spoken: c.spoken,
      pause: idx < words.length - 1 ? c.pause : 0,
      isSymbolOnly: c.isSymbolOnly,
    };
  });
  // Fold any pause weight on non-spoken symbol-only tokens (`—`, `[]`, `→`) into the preceding spoken word
  // so spoken words remain 100% contiguous with zero dead gaps where karaoke highlight could snap back to word 0.
  let prevSpokenPartIdx = -1;
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].isSymbolOnly) {
      prevSpokenPartIdx = i;
    } else {
      if (prevSpokenPartIdx >= 0 && parts[i].pause > 0) {
        parts[prevSpokenPartIdx].pause += parts[i].pause;
      }
      parts[i].pause = 0;
    }
  }
  const totalWeight = parts.reduce((acc, p) => acc + p.spoken + p.pause, 0) || 1;
  let lastSpokenIdx = -1;
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!parts[i].isSymbolOnly) {
      lastSpokenIdx = i;
      break;
    }
  }
  let cursor = safeStart;
  return parts.map((p, idx) => {
    const wStart = cursor;
    const spokenDur = (p.spoken / totalWeight) * span;
    const pauseDur = (p.pause / totalWeight) * span;
    if (p.isSymbolOnly) {
      // Non-spoken punctuation/symbol-only tokens (`—`, `[]`, `→`) take zero spoken highlight duration
      return {
        text: p.text,
        startNorm: Number(wStart.toFixed(5)),
        endNorm: Number(wStart.toFixed(5)),
      };
    }
    const isFinalSpoken = idx === lastSpokenIdx || idx === parts.length - 1;
    // Extend each spoken word cleanly across its natural trailing pause up to the next spoken word
    const wEnd = isFinalSpoken
      ? safeEnd
      : Math.min(safeEnd, wStart + spokenDur + pauseDur);
    cursor = wEnd;
    return {
      text: p.text,
      startNorm: Number(wStart.toFixed(5)),
      endNorm: Number(Math.max(wStart, wEnd).toFixed(5)),
    };
  });
}

/**
 * Resolves the active caption word index directly against a shot's actual synthesized audio playback progress
 * (`shotElapsedSec / actualShotAudioDurationSec`) while skipping non-spoken symbol-only tokens (`—`, `[]`, `→`)
 * and never snapping back to index 0 during pauses or after the final word.
 */
export function resolveActiveCaptionWordIndex(params: {
  words: TimedWordToken[];
  shotElapsedSec: number;
  actualShotAudioDurationSec: number;
  shotSlotDurationSec?: number;
  leadInSec?: number;
}): number {
  const { words, shotElapsedSec, actualShotAudioDurationSec, shotSlotDurationSec, leadInSec = 0 } = params;
  if (!Array.isArray(words) || words.length === 0) return -1;

  const safeAudioDur = Math.max(0.05, Number.isFinite(actualShotAudioDurationSec) ? actualShotAudioDurationSec : 1);
  const safeSlotDur =
    typeof shotSlotDurationSec === 'number' && Number.isFinite(shotSlotDurationSec) && shotSlotDurationSec >= safeAudioDur
      ? shotSlotDurationSec
      : safeAudioDur + Math.max(0, leadInSec);
  const audioPlaybackProgress = Math.max(0, Math.min(1, (shotElapsedSec - Math.max(0, leadInSec)) / safeAudioDur));
  const leadNorm = Math.max(0, Math.min(0.45, Math.max(0, leadInSec) / Math.max(0.05, safeSlotDur)));
  const audioSpanNorm = Math.max(0.05, Math.min(1 - leadNorm, safeAudioDur / Math.max(0.05, safeSlotDur)));
  const normProgress = leadNorm + audioPlaybackProgress * audioSpanNorm;

  let lastSpokenIdx = -1;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (isNonSpokenSymbolToken(w.text)) continue;
    if (normProgress >= w.startNorm - 0.0001 && normProgress <= w.endNorm + 0.0001) {
      return i;
    }
    if (normProgress >= w.startNorm - 0.0001) {
      lastSpokenIdx = i;
    }
  }
  if (lastSpokenIdx >= 0) return lastSpokenIdx;
  const firstSpokenIdx = words.findIndex((w) => !isNonSpokenSymbolToken(w.text));
  return firstSpokenIdx >= 0 ? firstSpokenIdx : 0;
}

/**
 * Aligns caption word-highlight timestamps to actual spoken segment boundaries (`dialogueTurnWindows`),
 * actual synthesized shot audio duration (`actualShotAudioDurationSec`), natural clause/punctuation cadence
 * (stripping non-spoken symbol-only tokens `—`, `[]`, `→` from highlight weights), and shared narration-to-caption anchors.
 */
export function alignCaptionWordTimingsToSpeech(params: {
  captionText: string;
  narrationText: string;
  leadNorm: number;
  voicedEndNorm: number;
  dialogueTurnWindows?: CompiledDialogueTurnWindow[];
  actualShotAudioDurationSec?: number;
  shotSlotDurationSec?: number;
}): TimedWordToken[] {
  const {
    captionText,
    narrationText,
    dialogueTurnWindows,
    actualShotAudioDurationSec,
    shotSlotDurationSec,
  } = params;
  const leadNorm = Math.max(0, Math.min(1, params.leadNorm));
  let voicedEndNorm = Math.max(leadNorm, Math.min(1, params.voicedEndNorm));
  if (
    typeof actualShotAudioDurationSec === 'number' &&
    Number.isFinite(actualShotAudioDurationSec) &&
    actualShotAudioDurationSec > 0.05 &&
    typeof shotSlotDurationSec === 'number' &&
    Number.isFinite(shotSlotDurationSec) &&
    shotSlotDurationSec > actualShotAudioDurationSec + 0.02
  ) {
    const audioBackedEndNorm = Math.min(1, leadNorm + actualShotAudioDurationSec / shotSlotDurationSec);
    voicedEndNorm = Math.max(leadNorm, Math.min(voicedEndNorm, audioBackedEndNorm));
  }
  const captionWords = (captionText || '')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^\[\s*\]$/.test(w));
  if (captionWords.length === 0) return [];

  // 1. Multi-speaker dialogueTurns[]: lock word highlights strictly inside voiced turn spans,
  //    pausing cleanly across silent inter-turn gaps!
  if (Array.isArray(dialogueTurnWindows) && dialogueTurnWindows.length > 0) {
    const turnWordCounts = dialogueTurnWindows.map((tw) =>
      Math.max(
        1,
        stripSsmlBreakTags(tw.text || '')
          .trim()
          .split(/\s+/)
          .filter((w) => w.length > 0 && !isNonSpokenSymbolToken(w)).length,
      ),
    );
    const totalTurnWords = turnWordCounts.reduce((a, b) => a + b, 0) || 1;
    const spokenCaptionCount = captionWords.filter((w) => !isNonSpokenSymbolToken(w)).length;
    const activeDurs = dialogueTurnWindows.map((tw) =>
      Math.max(0.01, (tw.voicedEndNorm ?? tw.endNorm) - (tw.voicedStartNorm ?? tw.startNorm)),
    );
    const totalActiveDur = activeDurs.reduce((a, b) => a + b, 0) || 1;

    // Partition captionWords cleanly across turn windows (exact spoken word counts when matching,
    // or anchor to turn-timed spoken words when captionText is a shorter extract)
    const exactMatch = totalTurnWords === spokenCaptionCount;
    const useAnchorFallbackForTurns =
      !exactMatch && spokenCaptionCount > 0 && Math.abs(spokenCaptionCount - totalTurnWords) > Math.max(2, totalTurnWords * 0.25);
    if (!useAnchorFallbackForTurns) {
      const buckets: string[][] = dialogueTurnWindows.map(() => []);
      let wordIdx = 0;
      for (let ti = 0; ti < dialogueTurnWindows.length; ti++) {
        const remainingTurns = dialogueTurnWindows.length - ti;
        const remainingWords = captionWords.length - wordIdx;
        if (remainingWords <= 0) break;
        if (ti === dialogueTurnWindows.length - 1) {
          buckets[ti] = captionWords.slice(wordIdx);
          wordIdx = captionWords.length;
        } else if (exactMatch) {
          let takenSpoken = 0;
          const targetSpoken = turnWordCounts[ti];
          const startIdx = wordIdx;
          while (wordIdx < captionWords.length && takenSpoken < targetSpoken) {
            if (!isNonSpokenSymbolToken(captionWords[wordIdx])) takenSpoken++;
            wordIdx++;
          }
          buckets[ti] = captionWords.slice(startIdx, wordIdx);
        } else {
          const share = activeDurs[ti] / totalActiveDur;
          const ideal = Math.round(share * captionWords.length);
          const minReserve = remainingWords >= remainingTurns ? 1 : 0;
          const take = Math.max(minReserve, Math.min(remainingWords - (remainingTurns - 1) * minReserve, ideal));
          buckets[ti] = captionWords.slice(wordIdx, wordIdx + take);
          wordIdx += take;
        }
      }

      const out: TimedWordToken[] = [];
      for (let ti = 0; ti < dialogueTurnWindows.length; ti++) {
        const tw = dialogueTurnWindows[ti];
        const bWords = buckets[ti];
        if (!bWords || bWords.length === 0) continue;
        const tStart = Math.max(leadNorm, tw.voicedStartNorm ?? tw.startNorm);
        const tEnd = Math.min(voicedEndNorm, tw.voicedEndNorm ?? tw.endNorm);
        out.push(...distributeWordsOverSpan(bWords, tStart, Math.max(tStart, tEnd)));
      }
      if (out.length === captionWords.length) return out;
    }
  }

  // 2. When captionText differs from narrationText, anchor matching shared words to their spoken position in narrationText
  const narrationWords = (narrationText || '')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !isNonSpokenSymbolToken(w));
  const captionNormStr = captionWords
    .filter((w) => !isNonSpokenSymbolToken(w))
    .map(normalizeAnchorToken)
    .join(' ');
  const narrationNormStr = narrationWords.map(normalizeAnchorToken).join(' ');
  if (
    narrationWords.length >= 2 &&
    captionWords.length >= 2 &&
    captionNormStr !== narrationNormStr
  ) {
    const narrationTimeline: TimedWordToken[] = (() => {
      if (Array.isArray(dialogueTurnWindows) && dialogueTurnWindows.length > 0) {
        const turnTimed: TimedWordToken[] = [];
        for (const tw of dialogueTurnWindows) {
          const twWords = stripSsmlBreakTags(tw.text || '')
            .trim()
            .split(/\s+/)
            .filter((w) => w.length > 0 && !isNonSpokenSymbolToken(w));
          if (twWords.length === 0) continue;
          const tStart = Math.max(leadNorm, tw.voicedStartNorm ?? tw.startNorm);
          const tEnd = Math.min(voicedEndNorm, tw.voicedEndNorm ?? tw.endNorm);
          turnTimed.push(...distributeWordsOverSpan(twWords, tStart, Math.max(tStart, tEnd)));
        }
        if (turnTimed.length > 0) return turnTimed;
      }
      return distributeWordsOverSpan(narrationWords, leadNorm, voicedEndNorm);
    })();
    const narNormTokens = narrationTimeline.map((nt) => normalizeAnchorToken(nt.text));
    const capNormTokens = captionWords.map(normalizeAnchorToken);

    // Monotonic forward anchor matching
    const anchors: Array<{ capIdx: number; startNorm: number; endNorm: number }> = [];
    let narCursor = 0;
    for (let ci = 0; ci < capNormTokens.length; ci++) {
      const cTok = capNormTokens[ci];
      if (cTok.length < 1) continue;
      for (let ni = narCursor; ni < narNormTokens.length; ni++) {
        if (narNormTokens[ni] === cTok) {
          anchors.push({
            capIdx: ci,
            startNorm: narrationTimeline[ni].startNorm,
            endNorm: narrationTimeline[ni].endNorm,
          });
          narCursor = ni + 1;
          break;
        }
      }
    }

    if (anchors.length >= 1) {
      const out: TimedWordToken[] = new Array(captionWords.length);
      let prevCapEndIdx = -1;
      let prevTimeNorm = leadNorm;

      for (const anchor of anchors) {
        const gapWords = captionWords.slice(prevCapEndIdx + 1, anchor.capIdx);
        const gapStart = prevTimeNorm;
        const gapEnd = Math.max(gapStart, anchor.startNorm);
        if (gapWords.length > 0) {
          const distributed = distributeWordsOverSpan(gapWords, gapStart, gapEnd);
          for (let g = 0; g < distributed.length; g++) {
            out[prevCapEndIdx + 1 + g] = distributed[g];
          }
        }
        const aStart = Math.max(gapEnd, anchor.startNorm);
        const aEnd = Math.max(aStart, Math.min(voicedEndNorm, anchor.endNorm));
        out[anchor.capIdx] = {
          text: captionWords[anchor.capIdx],
          startNorm: Number(aStart.toFixed(5)),
          endNorm: Number(aEnd.toFixed(5)),
        };
        prevCapEndIdx = anchor.capIdx;
        prevTimeNorm = aEnd;
      }

      if (prevCapEndIdx < captionWords.length - 1) {
        const tailWords = captionWords.slice(prevCapEndIdx + 1);
        const tailDistributed = distributeWordsOverSpan(
          tailWords,
          prevTimeNorm,
          Math.max(prevTimeNorm, voicedEndNorm),
        );
        for (let t = 0; t < tailDistributed.length; t++) {
          out[prevCapEndIdx + 1 + t] = tailDistributed[t];
        }
      }
      if (out.every(Boolean)) return out;
    }
  }

  // 3. Default cadence-weighted distribution over [leadNorm, voicedEndNorm]
  return distributeWordsOverSpan(captionWords, leadNorm, voicedEndNorm);
}

const DATA_CONTINUITY_PROP_TYPES = new Set<string>([
  'kundali_wheel',
  'chart',
  'laptop',
  'smartphone',
  'scroll',
  'book',
  'scales_justice',
]);

function extractKundaliHighlightsFromText(text: string): number[] {
  const detected: number[] = [];
  const patterns: Array<[number, RegExp]> = [
    [1, /(प्रथम|पहला|लग्न\s*भाव|1st\s*house|\bhouse\s*1\b)/i],
    [2, /(द्वितीय|दूसरा|दूसरे|धन\s*भाव|2nd\s*house|\bhouse\s*2\b|\b2\s*भाव)/i],
    [3, /(तृतीय|तीसरा|3rd\s*house|\bhouse\s*3\b)/i],
    [4, /(चतुर्थ|चौथा|सुख\s*भाव|4th\s*house|\bhouse\s*4\b)/i],
    [5, /(पंचम|पांचवा|पाँचवाँ|5th\s*house|\bhouse\s*5\b)/i],
    [6, /(षष्ठ|छठा|6th\s*house|\bhouse\s*6\b)/i],
    [7, /(सप्तम|सातवां|सातवाँ|विवाह\s*भाव|7th\s*house|\bhouse\s*7\b)/i],
    [8, /(अष्टम|आठवां|आठवाँ|8th\s*house|\bhouse\s*8\b)/i],
    [9, /(नवम|नौवां|नौवाँ|भाग्य\s*भाव|9th\s*house|\bhouse\s*9\b)/i],
    [10, /(दशम|दसवां|दसवाँ|कर्म\s*भाव|10th\s*house|\bhouse\s*10\b)/i],
    [11, /(ग्यारहवाँ|ग्यारहवां|ग्यारहवे|एकादश|लाभ\s*भाव|11th\s*house|\bhouse\s*11\b|\b11\s*भाव)/i],
    [12, /(द्वादश|बारहवां|बारहवाँ|व्यय\s*भाव|12th\s*house|\bhouse\s*12\b)/i],
  ];
  for (const [h, rx] of patterns) {
    if (rx.test(text)) detected.push(h);
  }
  return detected;
}

function extractKundaliMarkersFromText(text: string, highlightCallout?: string): string[] {
  const patterns: Array<[RegExp, string]> = [
    [/सूर्य|surya|\bsun\b|रवि|\bravi\b|आदित्य|aditya/i, 'सूर्य'],
    [/चंद्र|चन्द्र|chandra|\bmoon\b|सोम|\bsom\b/i, 'चंद्र'],
    [/मंगल|mangal|\bmars\b|भौम|bhauma/i, 'मंगल'],
    [/बुध|budh|mercury/i, 'बुध'],
    [/गुरु|बृहस्पति|brihaspati|jupiter|\bguru\b/i, 'गुरु'],
    [/शुक्र|shukra|venus/i, 'शुक्र'],
    [/शनि|shani|saturn/i, 'शनि'],
    [/राहु|rahu/i, 'राहु'],
    [/केतु|ketu/i, 'केतु'],
  ];
  const matches = patterns
    .map(([rx, dev]) => {
      const m = text.match(rx);
      return m ? { index: m.index ?? 0, dev } : null;
    })
    .filter((x): x is { index: number; dev: string } => Boolean(x))
    .sort((a, b) => a.index - b.index);
  if (matches.length > 0) {
    return Array.from(new Set(matches.map((m) => m.dev))).slice(0, 4);
  }
  if (highlightCallout && highlightCallout.trim().length > 0 && highlightCallout.trim().length <= 12) {
    return [highlightCallout.trim()];
  }
  return [];
}

interface CarriedPropState {
  latestHighlights: number[];
  accumulatedHighlights: number[];
  latestMarkers: string[];
  accumulatedMarkers: string[];
  latestHouseMarkers: Record<string, string[]>;
  accumulatedHouseMarkers: Record<string, string[]>;
  latestValues: number[];
  latestLabel?: string;
  latestAccentColor?: string;
  latestSecondaryColor?: string;
}

/**
 * Deterministic universal multi-shot prop continuity pass (niche- and language-agnostic).
 * Preserves exact per-house conjunctions (`houseMarkers`) so single-house conjunctions
 * (e.g. Sun + Mercury in House 10) NEVER split into separate Digbala houses across cuts.
 */
function applyMultiShotPropContinuity(
  scenes: CompiledTimelineScene[],
): CompiledTimelineScene[] {
  if (scenes.length <= 1) return scenes;
  const registry = new Map<string, CarriedPropState>();

  return scenes.map((item, idx) => {
    const bpShot = item.scene.customAnim?.blueprintShot;
    if (!bpShot || !Array.isArray(bpShot.props) || bpShot.props.length === 0) {
      return item;
    }

    const isClosingOrSummaryShot =
      idx === scenes.length - 1 ||
      item.context === 'cta' ||
      /summary|recap|conclusion|final|cta|takeaway|सारांश|निष्कर्ष/i.test(
        `${bpShot.badge || ''} ${bpShot.title || ''} ${item.cleanKicker}`,
      );

    const shotContextText = `${bpShot.highlightCallout || ''} ${bpShot.title || ''} ${item.cleanCaption} ${item.cleanNarration}`;
    let mutated = false;
    let inheritedKundaliHouses: number[] | undefined;

    const nextProps: BlueprintPropSpec[] = bpShot.props.map((prop) => {
      const explicitId = typeof prop.propId === 'string' && prop.propId.trim()
        ? prop.propId.trim().toLowerCase()
        : '';
      // Strictly isolate by explicit propId when present; only carry by type when carryState === true
      const continuityKey = explicitId
        ? `id:${explicitId}`
        : DATA_CONTINUITY_PROP_TYPES.has(prop.type) && prop.carryState === true
          ? `type:${prop.type}`
          : '';
      if (!continuityKey) return prop;

      if (prop.carryState === false) {
        // Explicit reset: clear registry so prior shot props never linger or bleed forward
        registry.delete(continuityKey);
        return prop;
      }

      const existingState = registry.get(continuityKey);
      const isKundali = prop.type === 'kundali_wheel';
      const propContextText = `${prop.label || ''} ${shotContextText}`;

      const rawPropHighlights = Array.isArray(prop.highlights)
        ? prop.highlights.filter((n) => typeof n === 'number' && Number.isFinite(n))
        : [];
      const explicitShotHouses =
        isKundali && Array.isArray(bpShot.houses) && bpShot.houses.length > 0
          ? bpShot.houses.filter((n) => n >= 1 && n <= 12)
          : isKundali && Array.isArray(item.scene.houses) && item.scene.houses.length > 0
            ? item.scene.houses.filter((n) => n >= 1 && n <= 12)
            : [];
      const detectedKundaliHouses =
        isKundali && rawPropHighlights.length === 0 && explicitShotHouses.length === 0
          ? extractKundaliHighlightsFromText(propContextText)
          : [];

      const explicitHighlights =
        rawPropHighlights.length > 0
          ? rawPropHighlights
          : explicitShotHouses.length > 0
            ? explicitShotHouses
            : detectedKundaliHouses;

      const rawPropMarkers = Array.isArray(prop.markers)
        ? prop.markers.map((m) => String(m || '').trim()).filter(Boolean)
        : [];
      const detectedKundaliMarkers =
        isKundali && rawPropMarkers.length === 0 && !prop.houseMarkers
          ? extractKundaliMarkersFromText(propContextText, bpShot.highlightCallout)
          : [];
      const explicitMarkers =
        rawPropMarkers.length > 0 ? rawPropMarkers : detectedKundaliMarkers;

      const explicitValues = Array.isArray(prop.values)
        ? prop.values.filter((v) => typeof v === 'number' && Number.isFinite(v))
        : [];
      const explicitLabel = typeof prop.label === 'string' && prop.label.trim() ? prop.label.trim() : undefined;

      const detectDigbalaHouseForMarker = (marker: string): number | null => {
        const m = marker.toLowerCase().replace(/[_\-]+/g, ' ');
        if (/सूर्य|surya|\bsun\b|रवि|\bravi\b/.test(m)) return 10;
        if (/चंद्र|चन्द्र|chandra|\bmoon\b/.test(m)) return 4;
        if (/मंगल|mangal|\bmars\b/.test(m)) return 10;
        if (/बुध|budh|mercury/.test(m)) return 1;
        if (/गुरु|बृहस्पति|brihaspati|jupiter|\bguru\b/.test(m)) return 1;
        if (/शुक्र|shukra|venus/.test(m)) return 4;
        if (/शनि|shani|saturn/.test(m)) return 7;
        if (/राहु|rahu/.test(m)) return 10;
        if (/केतु|ketu/.test(m)) return 12;
        return null;
      };

      // Resolve effective carried fields while preserving exact per-house conjunctions (`houseMarkers`)
      let resolvedHouseMarkers: Record<string, string[]> | undefined =
        prop.houseMarkers && Object.keys(prop.houseMarkers).length > 0
          ? Object.fromEntries(
              Object.entries(prop.houseMarkers).map(([k, v]) => [k, [...v]]),
            )
          : undefined;

      let resolvedMarkers = explicitMarkers;
      let resolvedHighlights = explicitHighlights;

      const hasExplicitKundaliData =
        Boolean(resolvedHouseMarkers) || rawPropHighlights.length > 0 || rawPropMarkers.length > 0;

      if (isKundali && !resolvedHouseMarkers) {
        if (resolvedHighlights.length === 1 && resolvedMarkers.length >= 1) {
          // Single-House Conjunction Lock: bind ALL markers to the single target house!
          resolvedHouseMarkers = { [String(resolvedHighlights[0])]: [...resolvedMarkers] };
        } else if (!hasExplicitKundaliData && existingState) {
          // Carry structured houseMarkers from prior shots cleanly (zero flat-array scrambling!)
          const carriedMap =
            isClosingOrSummaryShot && Object.keys(existingState.accumulatedHouseMarkers).length > 0
              ? existingState.accumulatedHouseMarkers
              : existingState.latestHouseMarkers;
          if (Object.keys(carriedMap).length > 0) {
            resolvedHouseMarkers = Object.fromEntries(
              Object.entries(carriedMap).map(([k, v]) => [k, [...v]]),
            );
            resolvedHighlights = Object.keys(resolvedHouseMarkers)
              .map((k) => Number(k))
              .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
            resolvedMarkers = Array.from(
              new Set(Object.values(resolvedHouseMarkers).flat()),
            ).slice(0, 6);
          }
        }
      }

      if (resolvedMarkers.length === 0 && existingState) {
        resolvedMarkers =
          isClosingOrSummaryShot && existingState.accumulatedMarkers.length > 0
            ? Array.from(new Set(existingState.accumulatedMarkers)).slice(0, 4)
            : [...existingState.latestMarkers];
      }

      if (resolvedHighlights.length === 0) {
        if (isKundali && explicitMarkers.length >= 1) {
          const digbala = detectDigbalaHouseForMarker(explicitMarkers[0]);
          if (digbala) {
            resolvedHighlights = [digbala];
          }
        }
        if (resolvedHighlights.length === 0 && existingState) {
          resolvedHighlights =
            isClosingOrSummaryShot && existingState.accumulatedHighlights.length > 0
              ? [...existingState.accumulatedHighlights]
              : [...existingState.latestHighlights];
        }
      }

      const resolvedValues =
        explicitValues.length > 0
          ? explicitValues
          : existingState && existingState.latestValues.length > 0
            ? [...existingState.latestValues]
            : [];

      const resolvedLabel = explicitLabel ?? existingState?.latestLabel;
      const resolvedAccent = prop.accentColor ?? existingState?.latestAccentColor;
      const resolvedSecondary = prop.secondaryColor ?? existingState?.latestSecondaryColor;

      // Update registry with latest + accumulated per-house structured state
      const prevAccumH = existingState ? existingState.accumulatedHighlights : [];
      const nextAccumH = Array.from(new Set([...prevAccumH, ...resolvedHighlights])).slice(0, 12);
      const prevAccumM = existingState ? existingState.accumulatedMarkers : [];
      const nextAccumM = Array.from(new Set([...prevAccumM, ...resolvedMarkers])).slice(0, 6);
      const nextAccumHouseMarkers: Record<string, string[]> = existingState
        ? Object.fromEntries(
            Object.entries(existingState.accumulatedHouseMarkers).map(([k, v]) => [k, [...v]]),
          )
        : {};
      if (resolvedHouseMarkers) {
        for (const [hk, hv] of Object.entries(resolvedHouseMarkers)) {
          const existingArr = nextAccumHouseMarkers[hk] || [];
          nextAccumHouseMarkers[hk] = Array.from(new Set([...existingArr, ...hv])).slice(0, 4);
        }
      }

      registry.set(continuityKey, {
        latestHighlights: resolvedHighlights,
        accumulatedHighlights: nextAccumH,
        latestMarkers: resolvedMarkers,
        accumulatedMarkers: nextAccumM,
        latestHouseMarkers: resolvedHouseMarkers || {},
        accumulatedHouseMarkers: nextAccumHouseMarkers,
        latestValues: resolvedValues,
        latestLabel: resolvedLabel,
        latestAccentColor: resolvedAccent,
        latestSecondaryColor: resolvedSecondary,
      });

      if (isKundali && resolvedHighlights.length > 0 && rawPropHighlights.length === 0 && explicitShotHouses.length === 0) {
        inheritedKundaliHouses = resolvedHighlights.filter((n) => n >= 1 && n <= 12);
      }

      const nextProp: BlueprintPropSpec = {
        ...prop,
        ...(resolvedHighlights.length > 0 ? { highlights: resolvedHighlights } : {}),
        ...(resolvedMarkers.length > 0 ? { markers: resolvedMarkers } : {}),
        ...(resolvedHouseMarkers && Object.keys(resolvedHouseMarkers).length > 0
          ? { houseMarkers: resolvedHouseMarkers }
          : {}),
        ...(resolvedValues.length > 0 ? { values: resolvedValues } : {}),
        ...(resolvedLabel ? { label: resolvedLabel } : {}),
        ...(resolvedAccent ? { accentColor: resolvedAccent } : {}),
        ...(resolvedSecondary ? { secondaryColor: resolvedSecondary } : {}),
      };

      if (
        nextProp.highlights !== prop.highlights ||
        nextProp.markers !== prop.markers ||
        nextProp.houseMarkers !== prop.houseMarkers ||
        nextProp.values !== prop.values ||
        nextProp.label !== prop.label ||
        nextProp.accentColor !== prop.accentColor ||
        nextProp.secondaryColor !== prop.secondaryColor
      ) {
        mutated = true;
      }

      return nextProp;
    });

    if (!mutated && !inheritedKundaliHouses) return item;

    const nextBpShot: BlueprintShotSpec = {
      ...bpShot,
      props: nextProps,
      ...(inheritedKundaliHouses && inheritedKundaliHouses.length > 0
        ? { houses: inheritedKundaliHouses }
        : {}),
    };

    return {
      ...item,
      scene: {
        ...item.scene,
        ...(inheritedKundaliHouses && inheritedKundaliHouses.length > 0
          ? { houses: inheritedKundaliHouses }
          : {}),
        customAnim: {
          ...item.scene.customAnim,
          blueprintShot: nextBpShot,
        },
      },
    };
  });
}

// ---------- Asset & Audio Decoders ----------

export async function loadImageSafe(
  src?: string | null,
  timeoutMs = 8000,
): Promise<HTMLImageElement | null> {
  const clean = (src || '').trim();
  if (!clean) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    const timer = window.setTimeout(() => {
      try {
        img.src = '';
      } catch {
        // ignore
      }
      finish(null);
    }, timeoutMs);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = clean;
  });
}

/**
 * Pure-JS RIFF PCM WAV parser used as a deterministic fallback if browser
 * `AudioContext.decodeAudioData` rejects on a valid 16-bit/32-bit PCM WAV blob
 * (e.g. sandboxed/headless or suspended-gesture environments).
 */
export function parsePcmWavArrayBuffer(arr: ArrayBuffer): {
  sampleRate: number;
  numChannels: number;
  channels: Float32Array<ArrayBuffer>[];
} | null {
  if (!arr || arr.byteLength < 44) return null;
  const view = new DataView(arr);
  const tag = (off: number) =>
    String.fromCharCode(
      view.getUint8(off),
      view.getUint8(off + 1),
      view.getUint8(off + 2),
      view.getUint8(off + 3),
    );
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= arr.byteLength) {
    const chunkId = tag(offset);
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyStart = offset + 8;
    if (chunkId === 'fmt ' && bodyStart + 16 <= arr.byteLength) {
      audioFormat = view.getUint16(bodyStart, true);
      numChannels = Math.max(1, Math.min(8, view.getUint16(bodyStart + 2, true)));
      sampleRate = Math.max(8000, Math.min(192000, view.getUint32(bodyStart + 4, true)));
      bitsPerSample = view.getUint16(bodyStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, arr.byteLength - bodyStart);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize <= 0) return null;
  const bytesPerSample = bitsPerSample / 8;
  if (bytesPerSample !== 2 && bytesPerSample !== 4) return null;
  const frameStride = bytesPerSample * numChannels;
  const frameCount = Math.floor(dataSize / frameStride);
  if (frameCount <= 0) return null;

  const channels = Array.from({ length: numChannels }, () => new Float32Array(frameCount));
  for (let i = 0; i < frameCount; i++) {
    const frameBase = dataOffset + i * frameStride;
    for (let ch = 0; ch < numChannels; ch++) {
      const samplePos = frameBase + ch * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        channels[ch][i] = Math.max(-1, Math.min(1, view.getFloat32(samplePos, true)));
      } else if (bitsPerSample === 16) {
        channels[ch][i] = view.getInt16(samplePos, true) / 32768;
      } else {
        channels[ch][i] = view.getInt32(samplePos, true) / 2147483648;
      }
    }
  }
  return { sampleRate, numChannels, channels };
}

export async function decodeAudioBlobSafe(blob?: Blob | null): Promise<AudioBuffer | null> {
  if (!blob || blob.size === 0) return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  const ctx = new AudioCtx();
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const arr = await blob.arrayBuffer();
    try {
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      return decoded;
    } catch (decodeErr) {
      const parsedWav = parsePcmWavArrayBuffer(arr);
      if (parsedWav && parsedWav.channels[0].length > 0) {
        const audioBuf = ctx.createBuffer(
          parsedWav.numChannels,
          parsedWav.channels[0].length,
          parsedWav.sampleRate,
        );
        for (let ch = 0; ch < parsedWav.numChannels; ch++) {
          audioBuf.copyToChannel(parsedWav.channels[ch], ch);
        }
        return audioBuf;
      }
      throw decodeErr;
    }
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Decodes an uploaded or generated audio blob and returns its exact duration in seconds.
 * Used by Audio-First Auto-Storyboard Sync to align every shot proportionally to real speech.
 */
export async function decodeAudioDurationSec(blob?: Blob | null): Promise<number | null> {
  try {
    const buf = await decodeAudioBlobSafe(blob);
    if (!buf || !Number.isFinite(buf.duration) || buf.duration <= 0.2) return null;
    return Number(buf.duration.toFixed(2));
  } catch {
    return null;
  }
}

// ---------- Upgrade 8 & 12: Auto-SFX Cue Generator (delegates synthesis to proceduralAudioEngine.ts) ----------

export function buildAutoSfxCuesForTimeline(
  scenes: CompiledTimelineScene[],
  isVedicBrand: boolean,
): StudioSfxCue[] {
  const cues: StudioSfxCue[] = [];
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    if (i > 0) {
      // Audible cinematic Whoosh on scene cuts
      cues.push({ timeSec: Math.max(0.05, sc.startSec - 0.06), kind: 'whoosh', volume: 0.30 });
    }
    const isVedicBellShot =
      sc.context === 'vedic_upay' ||
      sc.context === 'vedic_yantra' ||
      sc.context === 'vedic_mala' ||
      sc.context === 'vedic_brihaspati' ||
      (isVedicBrand && (sc.scene.scene_type === 'temple_bells' || sc.context === 'cta'));
    const isRisingRevealShot =
      sc.scene.scene_type === 'cosmic_hook' ||
      sc.scene.scene_type === 'obstacle_lock' ||
      sc.scene.scene_type === 'growth_chart';
    const isCosmicChimeShot =
      sc.scene.scene_type === 'planet_transit' ||
      sc.scene.scene_type === 'kundali_zoom' ||
      sc.scene.scene_type === 'divine_lotus' ||
      sc.context === 'vedic_kundali' ||
      sc.context === 'vedic_graha' ||
      sc.context === 'vedic_vivah' ||
      sc.context === 'vedic_wealth';

    if (isVedicBellShot) {
      cues.push({ timeSec: sc.startSec + 0.14, kind: 'vedic_bell', volume: 0.36 });
    } else if (isCosmicChimeShot) {
      cues.push({ timeSec: sc.startSec + 0.12, kind: 'cosmic_chime', volume: 0.32 });
    } else if (isRisingRevealShot) {
      cues.push({ timeSec: sc.startSec + 0.08, kind: 'rising_tone', volume: 0.32 });
    } else if (
      sc.scene.layoutMode === 'split_compare' ||
      sc.scene.layoutMode === 'bullet_list_123' ||
      sc.context === 'cta'
    ) {
      cues.push({ timeSec: sc.startSec + 0.14, kind: 'pop', volume: 0.28 });
    }

    // Action & weather-synced auto-SFX unless shot authored explicit sfx
    const bpShot = sc.scene.customAnim?.blueprintShot;
    const hasExplicitShotSfx = Boolean(
      (bpShot?.sfx && bpShot.sfx !== 'none') ||
        (bpShot?.sfxCue && bpShot.sfxCue !== 'none') ||
        (sc.scene.customAnim?.sfx && sc.scene.customAnim.sfx !== 'none') ||
        (sc.scene.customAnim?.sfxCue && sc.scene.customAnim.sfxCue !== 'none'),
    );
    if (!hasExplicitShotSfx && bpShot?.ambientEffect === 'lightning') {
      // Sync thunder rumbles with the deterministic 3.2s lightning strike cycle (strike peaks ~phase 0.15)
      const cycleLen = 3.2;
      const shotEndSec = sc.startSec + sc.durationSec;
      const firstCycle = Math.floor(sc.startSec / cycleLen);
      for (let cyc = firstCycle; cyc * cycleLen < shotEndSec; cyc++) {
        const strikeSec = cyc * cycleLen + cycleLen * 0.14;
        if (strikeSec >= sc.startSec - 0.1 && strikeSec <= shotEndSec - 0.2) {
          cues.push({
            timeSec: Math.max(0.05, strikeSec),
            kind: 'thunder',
            volume: 0.52,
          });
        }
      }
    }
    if (!hasExplicitShotSfx && bpShot?.characters && bpShot.characters.length > 0) {
      const hasJumpOrFly = bpShot.characters.some(
        (c) => c.action === 'jumping' || c.action === 'flying',
      );
      const hasWalking = bpShot.characters.some((c) => c.action === 'walking');
      if (hasJumpOrFly) {
        cues.push({ timeSec: Math.max(0.06, sc.startSec + 0.22), kind: 'whoosh', volume: 0.36 });
      } else if (hasWalking) {
        cues.push({
          timeSec: Math.max(0.06, sc.startSec + 0.14),
          kind: 'footsteps',
          durationSec: sc.durationSec,
          volume: 0.30,
        });
      }
    }
  }
  return cues;
}

export function collectExplicitShotSfxCues(scenes: CompiledTimelineScene[]): StudioSfxCue[] {
  const cues: StudioSfxCue[] = [];
  for (const sc of scenes) {
    const bpShot = sc.scene.customAnim?.blueprintShot;
    const rawCue =
      bpShot?.sfx ??
      bpShot?.sfxCue ??
      sc.scene.customAnim?.sfx ??
      sc.scene.customAnim?.sfxCue;
    if (!rawCue || rawCue === 'none') continue;
    const rawVol = bpShot?.sfxVolume ?? sc.scene.customAnim?.sfxVolume;
    const volume =
      typeof rawVol === 'number' && Number.isFinite(rawVol)
        ? Math.max(0, Math.min(1, rawVol))
        : 0.35;
    let kind: StudioSfxCue['kind'] | null = null;
    if (rawCue === 'temple_bell' || rawCue === 'bell') kind = 'temple_bell';
    else if (rawCue === 'thunder') kind = 'thunder';
    else if (rawCue === 'whoosh') kind = 'whoosh';
    else if (rawCue === 'sword') kind = 'sword';
    else if (rawCue === 'wind') kind = 'wind';
    else if (rawCue === 'sparkle' || rawCue === 'chime') kind = 'sparkle';
    else if (rawCue === 'footsteps') kind = 'footsteps';
    else if (rawCue === 'pop') kind = 'pop';
    if (!kind) continue;

    cues.push({
      timeSec: Math.max(0.04, sc.startSec + 0.06),
      kind,
      durationSec: sc.durationSec,
      volume,
    });
  }
  return cues;
}

/**
 * Collects Batch 3 parametric `sfxEvents` from `storyboard.audio.sfxEvents` and per-shot `sfxEvents`,
 * resolving `atWord` against compiled caption word timings (`sc.words`) into absolute `atSec`.
 */
export function collectResolvedBlueprintSfxEvents(
  storyboard: NormalizedStoryboardDoc,
  scenes: ReadonlyArray<CompiledTimelineScene>,
  totalDurationSec: number,
): SfxEventSpec[] {
  const out: SfxEventSpec[] = [];
  const resolveAtWordForScene = (
    sc: CompiledTimelineScene,
    atWord: string | Record<string, unknown>,
  ): number | null => {
    const dur = Math.max(0.1, sc.durationSec);
    const wordTimestamps = Array.isArray(sc.words)
      ? sc.words.map((w) => ({
          word: w.text,
          startSec: Math.max(0, w.startNorm * dur),
          endSec: Math.max(0, w.endNorm * dur),
        }))
      : undefined;
    const normT = resolveStructuredAtWordNormalizedT(atWord as AtWordSpec, {
      narration: sc.cleanNarration,
      durationSec: dur,
      wordTimestamps,
    });
    return sc.startSec + normT * dur;
  };

  const pushNormalized = (rawList: unknown, scopedScene?: CompiledTimelineScene) => {
    if (!Array.isArray(rawList)) return;
    for (let i = 0; i < rawList.length && out.length < 64; i++) {
      const entry = rawList[i];
      if (!entry || typeof entry !== 'object') continue;
      const evt = entry as SfxEventSpec;
      if (typeof evt.kind !== 'string' || !evt.kind.trim()) continue;
      if (typeof evt.atSec === 'number' && Number.isFinite(evt.atSec) && evt.atSec >= 0) {
        out.push({
          ...evt,
          atSec: scopedScene ? scopedScene.startSec + evt.atSec : evt.atSec,
        });
        continue;
      }
      if (evt.atWord !== undefined && evt.atWord !== null) {
        const candidateScenes =
          scopedScene
            ? [scopedScene]
            : typeof evt.shotIndex === 'number' && scenes[evt.shotIndex]
              ? [scenes[evt.shotIndex]]
              : scenes;
        const wordTextHint =
          typeof evt.atWord === 'string'
            ? evt.atWord.trim().toLowerCase()
            : typeof (evt.atWord as { matchText?: unknown }).matchText === 'string'
              ? String((evt.atWord as { matchText: string }).matchText).trim().toLowerCase()
              : '';
        let matchedSec: number | null = null;
        for (const sc of candidateScenes) {
          if (!scopedScene && evt.shotIndex === undefined && wordTextHint) {
            const haystack = `${sc.cleanNarration} ${(sc.words ?? []).map((w) => w.text).join(' ')}`.toLowerCase();
            if (!haystack.includes(wordTextHint)) continue;
          }
          const wt = resolveAtWordForScene(sc, evt.atWord);
          if (wt !== null && Number.isFinite(wt)) {
            matchedSec = wt;
            break;
          }
        }
        if (matchedSec !== null) {
          out.push({ ...evt, atSec: matchedSec });
          continue;
        }
      }
      if (typeof evt.atT === 'number' && Number.isFinite(evt.atT)) {
        const clampedT = Math.max(0, Math.min(1, evt.atT));
        const absSec = scopedScene
          ? scopedScene.startSec + clampedT * scopedScene.durationSec
          : clampedT * Math.max(0.1, totalDurationSec);
        out.push({ ...evt, atSec: absSec });
      }
    }
  };

  pushNormalized(storyboard.audio?.sfxEvents);
  for (let si = 0; si < scenes.length && out.length < 64; si++) {
    const sc = scenes[si];
    const bpShot = sc.scene?.customAnim?.blueprintShot as { sfxEvents?: unknown } | undefined;
    if (bpShot?.sfxEvents) {
      pushNormalized(bpShot.sfxEvents, sc);
    }
  }
  return out;
}

/**
 * Resolves whether SFX cues (both procedural auto-SFX and explicit JSON `shot.sfx` / `shot.sfxCue`)
 * should play during preview/export. Explicit caller toggle wins; otherwise respects
 * `storyboard.audio.cinemaSfx`, defaulting to `true` when omitted for legacy parity.
 */
export function resolveEffectiveSfxEnabled(
  enableAutoSfx: boolean | undefined,
  storyboardAudio?: { cinemaSfx?: boolean } | null,
): boolean {
  if (typeof enableAutoSfx === 'boolean') return enableAutoSfx;
  if (typeof storyboardAudio?.cinemaSfx === 'boolean') return storyboardAudio.cinemaSfx;
  return true;
}

// ---------- WebCodecs Codec Picker ----------

interface SelectedVideoCodecConfig {
  codec: string;
  hardwareAcceleration: HardwareAcceleration;
  latencyMode?: LatencyMode;
}

async function selectSupportedH264Config(
  width: number,
  height: number,
  fps: BrowserExportFps,
  bitrate: number,
  preferredHwModes?: HardwareAcceleration[],
): Promise<SelectedVideoCodecConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  const isHighThroughput = width * height * fps > 921_600 * 30;
  // Prefer Main / Constrained Baseline ahead of High Profile to avoid Android/mobile B-frame DTS reordering stalls
  // Level 5.0 (0x32) & Level 4.2 (0x2a) support 1080x1920 @ 60fps H.264 compliance
  const codecCandidates = isHighThroughput
    ? [
        'avc1.4d0032', // Main Profile Level 5.0
        'avc1.42e032', // Constrained Baseline Level 5.0
        'avc1.640032', // High Profile Level 5.0
        'avc1.4d002a', // Main Profile Level 4.2
        'avc1.64002a', // High Profile Level 4.2
        'avc1.42002a', // Baseline Level 4.2
        'avc1.640028', // High Profile Level 4.0
      ]
    : [
        'avc1.4d002a',
        'avc1.42002a',
        'avc1.64002a',
        'avc1.640028',
        'avc1.42001f',
      ];
  const hwModes: HardwareAcceleration[] =
    preferredHwModes && preferredHwModes.length > 0
      ? preferredHwModes
      : ['prefer-hardware', 'no-preference', 'prefer-software'];

  // Prefer `latencyMode: 'realtime'` so hardware H.264 encoders emit strict IPPP frames without B-frame reordering judder
  for (const hardwareAcceleration of hwModes) {
    for (const codec of codecCandidates) {
      for (const latencyMode of ['realtime', undefined] as Array<LatencyMode | undefined>) {
        try {
          const res = await VideoEncoder.isConfigSupported({
            codec,
            width,
            height,
            bitrate,
            framerate: fps,
            hardwareAcceleration,
            ...(latencyMode ? { latencyMode } : {}),
          });
          if (res.supported) {
            return {
              codec,
              hardwareAcceleration,
              ...(latencyMode ? { latencyMode } : {}),
            };
          }
        } catch {
          // try next candidate
        }
      }
    }
  }
  return null;
}

/**
 * Non-stalling WebCodecs encoder backpressure helper: waits for the encoder's `dequeue` event
 * (with a short fallback timer) rather than calling `.flush()` mid-stream, preserving smooth 60fps pipelining.
 */
async function waitForEncoderQueueSpace(
  encoder: VideoEncoder | AudioEncoder,
  maxQueueSize: number,
  signal?: AbortSignal,
): Promise<void> {
  while (encoder.state === 'configured' && encoder.encodeQueueSize >= maxQueueSize) {
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        encoder.removeEventListener('dequeue', finish);
        resolve();
      };
      const timer = window.setTimeout(finish, 40);
      encoder.addEventListener('dequeue', finish, { once: true });
    });
  }
}

interface SelectedAudioCodecConfig {
  codec: 'mp4a.40.2' | 'mp4a.40.02' | 'opus';
  muxerCodec: 'aac' | 'opus';
  sampleRate: number;
  channels: number;
}

export async function selectSupportedWebCodecsAudioConfig(
  sampleRate: number,
  channels: number,
): Promise<SelectedAudioCodecConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;

  // Primary: AAC-LC (universally playable across Android/iOS/Desktop/WhatsApp/Instagram MP4 players).
  // Probe input sampleRate first, then standard 48 kHz and 44.1 kHz (auto-resampled before encode)
  // so 24 kHz / 22.05 kHz voiceovers never get unnecessarily downgraded to Opus.
  const aacSampleRates = Array.from(new Set([sampleRate, 48_000, 44_100])).filter(
    (r) => Number.isFinite(r) && r >= 8000 && r <= 96_000,
  );
  const aacCodecs: Array<'mp4a.40.2' | 'mp4a.40.02'> = ['mp4a.40.2', 'mp4a.40.02'];

  for (const rate of aacSampleRates) {
    for (const aacCodec of aacCodecs) {
      try {
        const aacRes = await AudioEncoder.isConfigSupported({
          codec: aacCodec,
          sampleRate: rate,
          numberOfChannels: channels,
          bitrate: 128_000,
        });
        if (aacRes.supported) {
          return {
            codec: aacCodec,
            muxerCodec: 'aac',
            sampleRate: rate,
            channels,
          };
        }
      } catch {
        // try next AAC candidate
      }
    }
  }

  // Fallback: Opus in MP4 (supported on Chrome/Android where AAC AudioEncoder may be absent)
  try {
    const opusRate = 48_000;
    const opusRes = await AudioEncoder.isConfigSupported({
      codec: 'opus',
      sampleRate: opusRate,
      numberOfChannels: channels,
      bitrate: 128_000,
    });
    if (opusRes.supported) {
      return {
        codec: 'opus',
        muxerCodec: 'opus',
        sampleRate: opusRate,
        channels,
      };
    }
  } catch {
    // neither AAC nor Opus WebCodecs AudioEncoder supported
  }

  return null;
}

async function resampleAudioBufferToRate(
  buffer: AudioBuffer,
  targetSampleRate: number,
): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetSampleRate) return buffer;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return buffer;
  const targetLength = Math.max(1, Math.ceil(buffer.duration * targetSampleRate));
  const offline = new OfflineCtx(
    Math.min(2, buffer.numberOfChannels),
    targetLength,
    targetSampleRate,
  );
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

function hasAudibleAudioEnergy(buffer: AudioBuffer | null): boolean {
  if (!buffer || !Number.isFinite(buffer.duration) || buffer.duration < 0.2) return false;
  const ch0 = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(ch0.length / 4000));
  let peak = 0;
  for (let i = 0; i < ch0.length; i += step) {
    const v = Math.abs(ch0[i] || 0);
    if (v > peak) {
      peak = v;
      if (peak > 0.0005) return true;
    }
  }
  return peak > 0.0005;
}

/**
 * Detects whether `shotAudioDurationsSec` was stitched with explicit `defaultPauseSec` gaps (0.15s)
 * or came from a continuous/cached/fallback audio file whose sum already equals `decodedVoiceDurationSec` (0s gap).
 * Prevents double-counting pauses and dumping surplus silence onto final/longer shots.
 */
export function detectEffectiveInterShotPauseSec(
  shotAudioDurationsSec: number[] | null | undefined,
  decodedVoiceDurationSec: number | null | undefined,
  defaultPauseSec = SHOT_PAUSE_SEC,
): number {
  if (!Array.isArray(shotAudioDurationsSec) || shotAudioDurationsSec.length <= 1) {
    return 0;
  }
  if (
    typeof decodedVoiceDurationSec !== 'number' ||
    !Number.isFinite(decodedVoiceDurationSec) ||
    decodedVoiceDurationSec <= 0.25
  ) {
    return defaultPauseSec;
  }
  const sumShots = shotAudioDurationsSec.reduce((a, b) => a + b, 0);
  const pauseTotal = (shotAudioDurationsSec.length - 1) * defaultPauseSec;
  const diffZero = Math.abs(decodedVoiceDurationSec - sumShots);
  const diffPaused = Math.abs(decodedVoiceDurationSec - (sumShots + pauseTotal));
  return diffZero <= diffPaused ? 0 : defaultPauseSec;
}

/**
 * Shared per-shot duration drift reconciliation used identically by both MP4 and WAV master exports.
 * Proportionally scales explicit per-shot durations when decoded audio length drifts >0.12s from sum + pauses.
 */
export function reconcileShotAudioDurations(
  shotAudioDurationsSec: number[] | null | undefined,
  sceneCount: number,
  decodedVoiceDurationSec: number | null | undefined,
  shotPauseSec = SHOT_PAUSE_SEC,
): number[] | null {
  if (
    !Array.isArray(shotAudioDurationsSec) ||
    shotAudioDurationsSec.length !== sceneCount ||
    !shotAudioDurationsSec.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0.15)
  ) {
    return null;
  }
  const normalized = [...shotAudioDurationsSec];
  if (typeof decodedVoiceDurationSec === 'number' && Number.isFinite(decodedVoiceDurationSec) && decodedVoiceDurationSec > 0.25) {
    const pauseTotal = Math.max(0, sceneCount - 1) * shotPauseSec;
    const sumShots = normalized.reduce((a, b) => a + b, 0);
    const expectedTotal = sumShots + pauseTotal;
    if (sumShots > 0.2 && Math.abs(decodedVoiceDurationSec - expectedTotal) > 0.12) {
      const targetSpoken = Math.max(0.25 * sceneCount, decodedVoiceDurationSec - pauseTotal);
      const scale = targetSpoken / sumShots;
      return normalized.map((d) => Math.max(0.16, Number((d * scale).toFixed(3))));
    }
  }
  return normalized;
}

// ---------- Upgrade 9: 1-Click High-Contrast Cover Thumbnail (PNG) Export ----------

export interface CoverThumbnailExportResult {
  blob: Blob;
  width: number;
  height: number;
}

export async function exportHighContrastCoverPng(params: {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  theme: BrowserMotionThemeId;
  aspectRatio: RenderAspectRatio;
  topicHint?: string;
  globalBgUrl?: string | null;
  styleVariant?: VideoStyleVariant;
  renderMode?: BlueprintRenderMode;
}): Promise<CoverThumbnailExportResult> {
  const { storyboard, brand: inputBrand, theme, aspectRatio, topicHint, globalBgUrl, styleVariant, renderMode } = params;
  const brand = resolveEffectiveBlueprintBrand(inputBrand, storyboard.brand);
  await ensureStudioFontsReady(storyboard);

  const width = aspectRatio === '16:9' ? 1920 : 1080;
  const height =
    aspectRatio === '16:9'
      ? 1080
      : aspectRatio === '1:1'
        ? 1080
        : aspectRatio === '4:5'
          ? 1350
          : 1920;

  const compiled = compileTimedStoryboard(storyboard, null, brand.visualPreset, 0);
  const firstScene = compiled.scenes[0];
  const shot1ImageUrl = firstScene?.scene.imageUrl || globalBgUrl || null;

  const [logoImage, coverBgImage] = await Promise.all([
    loadImageSafe(brand.logoUrl || storyboard.brand?.logo || storyboard.brand?.logoUrl),
    loadImageSafe(shot1ImageUrl),
    preloadBlueprintSprites(storyboard),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable for cover thumbnail export.');
    }

    const hasBlueprintShot1 = Boolean(firstScene?.scene.customAnim?.blueprintShot);
    if (hasBlueprintShot1 && compiled.scenes.length > 0) {
      // Render Shot 1's live v4 2D Master Blueprint scene (characters, parallax bg, props, badge & title)
      const sceneImages = new Map<number, HTMLImageElement>();
      if (coverBgImage && firstScene?.scene.imageUrl) {
        sceneImages.set(0, coverBgImage);
      }
      drawBrowserMotionFrame({
        ctx,
        width,
        height,
        timeSec: Math.min(0.45, Math.max(0.15, (firstScene?.durationSec || 3) * 0.14)),
        totalDurationSec: Math.max(1, compiled.totalDurationSec),
        scenes: compiled.scenes,
        theme,
        brand,
        logoImage,
        globalBgImage: !firstScene?.scene.imageUrl ? coverBgImage : null,
        sceneImages,
        sceneVideos: new Map(),
        audioPulse: 0.32,
        hasVoiceAudio: false,
        enableOutro: false,
        enableLowerThird: false,
        styleVariant,
        rich2dSceneEngineEnabled: true,
        renderMode: resolveEffectiveRenderModeParity({
          explicitRenderMode: renderMode,
          docRenderMode: storyboard.renderMode,
          blueprintConfigRenderMode: storyboard.blueprintConfig?.renderMode,
          savedRenderMode: loadSavedVolumetricRenderMode(),
        }),
        assetLibraryMedia:
          (storyboard as { assetLibrary?: { media?: Record<string, unknown> } }).assetLibrary?.media ?? null,
      });
    } else {
      const hookTitle =
        (firstScene?.cleanCaption || storyboard.title || topicHint || brand.brandName || '').trim();
      const subtitleKicker =
        (firstScene?.cleanKicker || (brand.visualPreset === 'vedic_astrology' ? 'वैदिक ज्योतिष मार्गदर्शन' : 'CREATOR GUIDE')).trim();

      drawHighContrastCoverThumbnail({
        ctx,
        width,
        height,
        hookTitle,
        subtitleKicker,
        firstScene,
        theme,
        brand,
        logoImage,
        coverBgImage,
        styleVariant,
      });
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b && b.size > 0) resolve(b);
          else reject(new Error('Could not encode Cover PNG blob.'));
        },
        'image/png',
        1.0,
      );
    });

    return { blob, width, height };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    if (logoImage) {
      try {
        logoImage.src = '';
      } catch {
        // ignore
      }
    }
    if (coverBgImage) {
      try {
        coverBgImage.src = '';
      } catch {
        // ignore
      }
    }
  }
}

// ---------- Main Export Pipeline (WebCodecs + mp4-muxer + MediaRecorder Fallback) ----------

export interface BrowserMp4ExportParams {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  theme: BrowserMotionThemeId;
  aspectRatio?: RenderAspectRatio;
  resolution: BrowserExportResolution;
  fps: BrowserExportFps;
  customWidth?: number;
  customHeight?: number;
  customBitrateBps?: number;
  audioBlob?: Blob | null;
  /**
   * When true (default for spoken blueprints when `audioBlob` is omitted), automatically invokes
   * built-in zero-API-key Free Voice synthesis per shot (supporting `dialogueTurns[]` & `shot.narration`).
   */
  autoSynthesizeVoice?: boolean;
  /** Optional explicit blueprint/UI voice mode hint (e.g. 'hi_dialogue_swara_madhur', 'hi_madhur_male') */
  voiceMode?: string | null;
  /** Allow real playable PCM WAV vocal cadence fallback when offline/network blocks free TTS (default: true) */
  allowOfflineVocalFallback?: boolean;
  /** Optional synthesizer hook for deterministic unit tests */
  voiceSynthesizer?: (
    synthParams: Parameters<typeof generateFreeUnlimitedHindiVoice>[0],
  ) => Promise<FreeHindiVoiceResult>;
  /** Explicit callback surfaced to UI badges ("Free Voice Track Ready" vs "Voice Synthesis Failed: <reason>") */
  onVoiceStatus?: (status: {
    state: 'ready' | 'fallback' | 'failed' | 'skipped_silent';
    badge: string;
    reason?: string;
  }) => void;
  /** When true (non-silent modes), blocks export with a clear error if voice audio fails to decode or is empty */
  requireVoiceAudio?: boolean;
  /** Diagnostic label shown on exported player pill (e.g. 'Gemini TTS', 'ElevenLabs', 'Uploaded Audio', 'Silent Mode') */
  audioSourceLabel?: string;
  /** Exact per-shot TTS audio durations (in seconds, excluding 0.15s inter-shot pause) for 1:1 visual sync */
  shotAudioDurationsSec?: number[] | null;
  /** Exact per-shot turn-by-turn voiced windows (relative to each shot start) for multi-speaker dialogueTurns[] */
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][] | null;
  bgmMode?: BgmMode;
  bgmBlob?: Blob | null;
  enableAutoSfx?: boolean;
  enableOutro?: boolean;
  tickerText?: string;
  enableLowerThird?: boolean;
  styleVariant?: VideoStyleVariant;
  visualStyleMode?: CinemaVisualStyleMode;
  enable3dCharacter?: boolean;
  rich2dSceneEngineEnabled?: boolean;
  renderMode?: BlueprintRenderMode;
  activeVisualSkill?: CustomVisualSkillProfile | null;
  customGraphics?: CustomUploadedGraphic[];
  backgroundImageUrl?: string | null;
  previewCanvas?: HTMLCanvasElement | null;
  /** Batch 9: opt-in crisp 1.0x 3D backing resolution during offline MP4 export (default false) */
  exportFullRes3d?: boolean;
  /** Optional client-side Whisper WASM adapter/toggle (automatically falls back to phonetic timing if unavailable/mobile) */
  enableWhisperCaptions?: boolean;
  whisperAdapter?: WhisperWasmAdapter;
  signal?: AbortSignal;
  onProgress?: (info: {
    percent: number;
    frameIndex: number;
    totalFrames: number;
    message: string;
  }) => void;
}

export interface BrowserMp4ExportResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  engineUsed: 'webcodecs_mp4' | 'mediarecorder_fallback';
  videoCodecUsed?: string;
  audioCodecUsed?: 'aac' | 'opus' | 'none';
  audioSourceLabel?: string;
  audioDiagnostic?: string;
  voiceStatusState?: 'ready' | 'fallback' | 'failed' | 'skipped_silent';
  voiceStatusBadge?: string;
  voiceAutoSynthesized?: boolean;
  voiceFailureReason?: string;
  captionAlignmentEngine?: 'whisper_wasm' | 'phonetic_fallback';
  durationSec: number;
  width: number;
  height: number;
  fps: BrowserExportFps;
  sizeBytes: number;
  memoryGuard: BrowserMemoryGuardInfo;
  segmentedExportUsed?: boolean;
  segmentCount?: number;
}

export interface ResolvedMp4ExportVoiceTrack {
  audioBlob: Blob | null;
  shotAudioDurationsSec: number[] | null;
  shotTurnTimingsSec: ShotDialogueTurnTiming[][] | null;
  audioSourceLabel?: string;
  voiceStatusState: 'ready' | 'fallback' | 'failed' | 'skipped_silent';
  voiceStatusBadge: string;
  voiceAutoSynthesized: boolean;
  voiceFailureReason?: string;
}

/**
 * Resolves the voiceover track for MP4 export:
 * - Uses pre-generated or user-uploaded `audioBlob` when already present
 * - Otherwise automatically runs built-in Free Voice synthesis per shot for spoken blueprints
 *   (supporting `dialogueTurns[]` & `shot.narration`, normalizing `voiceMode` & `voiceProfile` aliases,
 *    with playable PCM WAV cadence fallback and explicit status badge).
 */
export async function resolveMp4ExportVoiceTrack(params: {
  storyboard: NormalizedStoryboardDoc;
  audioBlob?: Blob | null;
  shotAudioDurationsSec?: number[] | null;
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][] | null;
  audioSourceLabel?: string;
  autoSynthesizeVoice?: boolean;
  voiceMode?: string | null;
  allowOfflineVocalFallback?: boolean;
  voiceSynthesizer?: (
    synthParams: Parameters<typeof generateFreeUnlimitedHindiVoice>[0],
  ) => Promise<FreeHindiVoiceResult>;
  onStatus?: (msg: string) => void;
  signal?: AbortSignal;
}): Promise<ResolvedMp4ExportVoiceTrack> {
  const {
    storyboard,
    audioBlob = null,
    shotAudioDurationsSec = null,
    shotTurnTimingsSec = null,
    audioSourceLabel,
    autoSynthesizeVoice = true,
    voiceMode,
    allowOfflineVocalFallback = true,
    voiceSynthesizer,
    onStatus,
    signal,
  } = params;

  if (audioBlob && audioBlob.size > 44) {
    return {
      audioBlob,
      shotAudioDurationsSec,
      shotTurnTimingsSec,
      audioSourceLabel: audioSourceLabel || 'Voiceover',
      voiceStatusState: 'ready',
      voiceStatusBadge:
        audioSourceLabel && /free/i.test(audioSourceLabel)
          ? 'Free Voice Track Ready'
          : `${audioSourceLabel || 'Voice'} Track Ready`,
      voiceAutoSynthesized: false,
    };
  }

  const rawScenes = storyboard.scenes || [];
  const hasSpokenContent =
    Boolean(storyboard.narration && storyboard.narration.trim().length > 0) ||
    rawScenes.some((sc) => {
      if (sc.narration && sc.narration.trim().length > 0) return true;
      const turns = sc.customAnim?.blueprintShot?.dialogueTurns;
      return Array.isArray(turns) && turns.some((t) => t && typeof t.text === 'string' && t.text.trim().length > 0);
    });

  if (!autoSynthesizeVoice || !hasSpokenContent) {
    return {
      audioBlob: null,
      shotAudioDurationsSec,
      shotTurnTimingsSec,
      audioSourceLabel,
      voiceStatusState: 'skipped_silent',
      voiceStatusBadge: hasSpokenContent ? 'Silent Mode (Voice Disabled)' : 'Silent Visuals',
      voiceAutoSynthesized: false,
    };
  }

  const voiceSpecs = buildStoryboardVoiceSpecs(storyboard);
  const storyboardVoiceMode =
    voiceMode ||
    (storyboard.audio as { voiceMode?: string; voiceId?: string } | undefined)?.voiceMode ||
    (storyboard.audio as { voiceMode?: string; voiceId?: string } | undefined)?.voiceId ||
    undefined;

  const storyboardAutoExtend = storyboard.audio?.autoExtendDuration === true;

  const autoRes = await autoSynthesizeBlueprintFreeVoice({
    shots: rawScenes.map((sc, idx) => {
      const sp = voiceSpecs[idx];
      const bp = sc.customAnim?.blueprintShot;
      return {
        narration: sc.narration,
        caption: sc.caption,
        durationSec: sc.duration_sec || sc.durationSec || 4,
        holdEndSec: bp?.holdEndSec,
        autoExtendDuration: bp?.autoExtendDuration ?? storyboardAutoExtend,
        speaker: sp?.speaker,
        speakerId: sp?.speakerCharacterId || sp?.characterId,
        characterId: sp?.characterId,
        characterName: sp?.characterName,
        voiceProfile: sp?.voiceProfile,
        voicePitch: sp?.voicePitch,
        voiceRate: sp?.voiceRate,
        dialogueTurns: sp?.dialogueTurns || bp?.dialogueTurns,
      };
    }),
    narrationText: storyboard.narration || '',
    language: storyboard.language,
    voiceMode: storyboardVoiceMode,
    autoExtendDuration: storyboardAutoExtend,
    allowOfflineVocalFallback,
    onStatus,
    signal,
    customSynthesizer: voiceSynthesizer,
  });

  return {
    audioBlob: autoRes.audioBlob,
    shotAudioDurationsSec:
      autoRes.shotAudioDurationsSec.length === rawScenes.length
        ? autoRes.shotAudioDurationsSec
        : shotAudioDurationsSec,
    shotTurnTimingsSec:
      autoRes.shotTurnTimingsSec && autoRes.shotTurnTimingsSec.length === rawScenes.length
        ? autoRes.shotTurnTimingsSec
        : shotTurnTimingsSec,
    audioSourceLabel:
      autoRes.audioBlob
        ? autoRes.usedOfflineFallback
          ? 'Free Voice (Offline Vocal Fallback)'
          : 'Free Unlimited Hindi Voice'
        : audioSourceLabel,
    voiceStatusState: autoRes.statusState,
    voiceStatusBadge: autoRes.statusBadge,
    voiceAutoSynthesized: Boolean(autoRes.audioBlob),
    voiceFailureReason: autoRes.failureReason,
  };
}

export async function exportBrowserNativeMp4(
  params: BrowserMp4ExportParams,
): Promise<BrowserMp4ExportResult> {
  const {
    storyboard,
    brand: inputBrand,
    theme,
    aspectRatio: explicitAspectRatio,
    resolution,
    fps,
    customWidth,
    customHeight,
    customBitrateBps,
    audioBlob,
    autoSynthesizeVoice = true,
    voiceMode = null,
    allowOfflineVocalFallback = true,
    voiceSynthesizer,
    onVoiceStatus,
    requireVoiceAudio = false,
    audioSourceLabel,
    shotAudioDurationsSec = null,
    shotTurnTimingsSec = null,
    bgmMode = 'auto_match',
    bgmBlob = null,
    enableAutoSfx,
    enableOutro = false,
    tickerText = '',
    enableLowerThird = false,
    styleVariant,
    visualStyleMode = 'auto_cinema_mix',
    enable3dCharacter,
    rich2dSceneEngineEnabled = true,
    renderMode: explicitRenderMode,
    activeVisualSkill = null,
    customGraphics = [],
    backgroundImageUrl,
    previewCanvas,
    exportFullRes3d = false,
    enableWhisperCaptions = true,
    whisperAdapter,
    signal,
    onProgress,
  } = params;

  const assetLibraryMedia =
    (storyboard as { assetLibrary?: { media?: Record<string, unknown> } }).assetLibrary?.media ?? null;

  const brand = resolveEffectiveBlueprintBrand(inputBrand, storyboard.brand);

  const aspectRatio: RenderAspectRatio =
    explicitAspectRatio || storyboard.format?.aspectRatio || '9:16';

  const effectiveRenderMode: BlueprintRenderMode = resolveEffectiveRenderModeParity({
    explicitRenderMode,
    docRenderMode: storyboard.renderMode,
    blueprintConfigRenderMode: storyboard.blueprintConfig?.renderMode,
    savedRenderMode: loadSavedVolumetricRenderMode(),
  });

  const dims = resolveBrowserExportDimensions(aspectRatio, resolution, fps, {
    width: customWidth,
    height: customHeight,
  });
  let wakeLock: { release?: () => Promise<void> } | null = null;
  // Mobile-safe 3-shot sliding-window scene bitmap cache ([prev, active, next])
  const sceneImages = new Map<number, HTMLImageElement>();
  const sceneVideos = new Map<number, HTMLVideoElement>();
  const customOverlayImages = new Map<string, HTMLImageElement>();
  let exportCanvas: HTMLCanvasElement | null = null;

  try {
    if (
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      typeof (
        navigator as Navigator & {
          wakeLock?: { request: (t: string) => Promise<{ release?: () => Promise<void> }> };
        }
      ).wakeLock?.request === 'function'
    ) {
      wakeLock = await (
        navigator as Navigator & {
          wakeLock: { request: (t: string) => Promise<{ release?: () => Promise<void> }> };
        }
      ).wakeLock
        .request('screen')
        .catch(() => null);
    }

    onProgress?.({
      percent: 2,
      frameIndex: 0,
      totalFrames: 1,
      message: 'Loading Noto Sans Devanagari & Plus Jakarta Sans fonts...',
    });
    await ensureStudioFontsReady(storyboard);
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');

    onProgress?.({
      percent: 5,
      frameIndex: 0,
      totalFrames: 1,
      message: audioBlob
        ? 'Decoding narration audio, 6-mood BGM & per-shot visuals...'
        : 'Loading per-shot visuals & preparing scene timeline...',
    });

    // Load brand logo, global backdrop, voice audio, optional custom BGM, per-shot visuals, and custom graphics/SVGs
    const rawScenes = storyboard.scenes || [];
    const customOverlayKeys: Array<[string, string]> = [];
    for (const g of customGraphics) {
      if (g?.id && g?.dataUrl) {
        customOverlayKeys.push([g.id, g.dataUrl]);
      }
    }
    for (const sc of rawScenes) {
      const svgUrl = sc.customAnim?.svgOverlayDataUrl;
      if (svgUrl) {
        customOverlayKeys.push([svgUrl, svgUrl]);
      }
    }

    const loadVideoSafe = (url?: string | null): Promise<HTMLVideoElement | null> => {
      if (!url || !url.trim()) return Promise.resolve(null);
      return new Promise((resolve) => {
        const vid = document.createElement('video');
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.crossOrigin = 'anonymous';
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
              // ignore cleanup errors
            }
          }
          resolve(result);
        };
        const timer = window.setTimeout(() => finish(null), 5000);
        vid.onloadeddata = () => finish(vid.videoWidth > 0 ? vid : null);
        vid.onerror = () => finish(null);
        vid.src = url;
        vid.load();
      });
    };

    const seekVideoElementSafe = async (
      vid: HTMLVideoElement,
      targetSec: number,
    ): Promise<void> => {
      const dur = Number.isFinite(vid.duration) && vid.duration > 0.05 ? vid.duration : 0;
      if (!dur) return;
      const looped = targetSec % dur;
      if (Math.abs(vid.currentTime - looped) < 0.015) return;
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => {
          vid.onseeked = null;
          resolve();
        }, 120);
        vid.onseeked = () => {
          window.clearTimeout(timeout);
          vid.onseeked = null;
          resolve();
        };
        try {
          vid.currentTime = looped;
        } catch {
          window.clearTimeout(timeout);
          resolve();
        }
      });
    };

    const initialSceneIndices = rawScenes
      .map((_, idx) => idx)
      .filter((idx) => idx <= 1);

    const isLegacyReferenceImageUrl = (url?: string | null): boolean => {
      if (!url || typeof url !== 'string') return false;
      const trimmed = url.trim();
      return /style[-_]?sheet|reference[-_]?sheet|brand[-_]?sheet|pollinations\.ai|oaidalle|replicate\.delivery|fal\.media/i.test(
        trimmed,
      );
    };

    // Auto-run built-in zero-API-key Free Voice synthesis whenever a spoken blueprint exports without an audioBlob
    const resolvedVoice = await resolveMp4ExportVoiceTrack({
      storyboard,
      audioBlob,
      shotAudioDurationsSec,
      shotTurnTimingsSec,
      audioSourceLabel,
      autoSynthesizeVoice,
      voiceMode,
      allowOfflineVocalFallback,
      voiceSynthesizer,
      signal,
      onStatus: (msg) => {
        onProgress?.({
          percent: 4,
          frameIndex: 0,
          totalFrames: 1,
          message: msg,
        });
      },
    });
    let effectiveAudioBlob = resolvedVoice.audioBlob;
    let effectiveShotAudioDurationsSec = resolvedVoice.shotAudioDurationsSec;
    let effectiveShotTurnTimingsSec = resolvedVoice.shotTurnTimingsSec;
    onVoiceStatus?.({
      state: resolvedVoice.voiceStatusState,
      badge: resolvedVoice.voiceStatusBadge,
      reason: resolvedVoice.voiceFailureReason,
    });

    let voiceDecodeErrorMsg: string | null = null;
    const [
      logoImage,
      globalBgImage,
      decodedVoiceInit,
      decodedBgmInit,
      shotLoadedEntries,
      shotVideoEntries,
      overlayLoadedEntries,
    ] = await Promise.all([
      loadImageSafe(brand.logoUrl || storyboard.brand?.logo || storyboard.brand?.logoUrl),
      isLegacyReferenceImageUrl(backgroundImageUrl)
        ? Promise.resolve(null)
        : loadImageSafe(backgroundImageUrl),
      decodeAudioBlobSafe(effectiveAudioBlob).catch((err) => {
        voiceDecodeErrorMsg = err instanceof Error ? err.message : String(err);
        console.warn('[OmniFlow Export] Failed to decode voiceover audioBlob:', err);
        return null;
      }),
      !(storyboard.audio?.bgmEnabled === false || storyboard.audio?.bgmMode === 'none') &&
      bgmMode === 'upload_bgm' &&
      bgmBlob
        ? decodeAudioBlobSafe(bgmBlob).catch((err) => {
            console.warn('[OmniFlow Export] Failed to decode uploaded BGM blob:', err);
            return null;
          })
        : Promise.resolve(null),
      Promise.all(
        initialSceneIndices.map(async (idx) => {
          const sc = rawScenes[idx];
          if (!sc?.imageUrl || isLegacyReferenceImageUrl(sc.imageUrl)) return [idx, null] as const;
          const img = await loadImageSafe(sc.imageUrl);
          return [idx, img] as const;
        }),
      ),
      Promise.all(
        rawScenes.map(async (sc, idx) => {
          if (!sc.videoUrl) return [idx, null] as const;
          const vid = await loadVideoSafe(sc.videoUrl);
          return [idx, vid] as const;
        }),
      ),
      Promise.all(
        customOverlayKeys.map(async ([key, url]) => {
          if (/style[-_]?sheet|reference[-_]?sheet/i.test(url)) {
            return [key, null] as const;
          }
          const img = await loadImageSafe(url);
          return [key, img] as const;
        }),
      ),
    ]);

    let voiceBuffer: AudioBuffer | null = decodedVoiceInit;
    let decodedBgmBuffer: AudioBuffer | null = decodedBgmInit;
    let recoveredViaOfflineFallback = false;

    // Guaranteed spoken voice recovery: if cloud TTS or an audio blob failed to decode or had zero energy,
    // synthesize a real playable 16-bit PCM WAV cadence vocal track and decode it so exports never drop voice.
    if (
      (!voiceBuffer || !hasAudibleAudioEnergy(voiceBuffer)) &&
      allowOfflineVocalFallback &&
      autoSynthesizeVoice !== false &&
      resolvedVoice.voiceStatusState !== 'skipped_silent'
    ) {
      const voiceSpecsForFallback = buildStoryboardVoiceSpecs(storyboard);
      const effectiveMaleLock = isExplicitMaleFreeVoiceId(
        voiceMode || (storyboard.audio as { voiceMode?: string } | undefined)?.voiceMode,
      );
      const fallbackShots = rawScenes.map((sc, idx) => {
        const sp = voiceSpecsForFallback[idx];
        const bp = sc.customAnim?.blueprintShot;
        const turns = sp?.dialogueTurns || bp?.dialogueTurns;
        const turnJoined = Array.isArray(turns)
          ? turns
              .filter((t) => t && typeof t.text === 'string' && t.text.trim().length > 0)
              .map((t) => t.text.trim())
              .join(' ')
          : '';
        const fallbackAutoExtend = storyboard.audio?.autoExtendDuration === true;
        return {
          text: (sc.narration || turnJoined || sc.caption || '').trim(),
          durationSec: sc.duration_sec || sc.durationSec || 4,
          autoExtendDuration: bp?.autoExtendDuration ?? fallbackAutoExtend,
          speaker: effectiveMaleLock ? ('male' as const) : sp?.speaker,
          voiceProfile: effectiveMaleLock && sp?.speaker === 'female' ? 'male_deep' : sp?.voiceProfile,
          dialogueTurns: Array.isArray(turns)
            ? turns
                .filter((t) => t && typeof t.text === 'string' && t.text.trim().length > 0)
                .map((t) => ({
                  text: t.text.trim(),
                  speaker: effectiveMaleLock
                    ? t.speaker === 'female' ||
                      t.voiceProfile === 'female_warm' ||
                      t.voiceProfile === 'female_bright'
                      ? ('female' as const)
                      : ('male' as const)
                    : t.speaker,
                  speakerId: t.speakerId || t.speakerCharacterId,
                  voiceProfile: t.voiceProfile,
                  pauseAfterSec: t.pauseAfterSec,
                }))
            : undefined,
        };
      });
      const hasAnySpokenText = fallbackShots.some((s) => s.text.length > 0);
      if (hasAnySpokenText) {
        const offline = synthesizeOfflineCadenceVocalWavBlob({
          shots: fallbackShots,
          autoExtendDuration: storyboard.audio?.autoExtendDuration === true,
        });
        const decodedOffline = await decodeAudioBlobSafe(offline.blob).catch(() => null);
        if (decodedOffline && hasAudibleAudioEnergy(decodedOffline)) {
          effectiveAudioBlob = offline.blob;
          voiceBuffer = decodedOffline;
          effectiveShotAudioDurationsSec = offline.shotAudioDurationsSec;
          if (fallbackShots.some((s) => s.dialogueTurns && s.dialogueTurns.length > 0)) {
            effectiveShotTurnTimingsSec = offline.shotTurnTimingsSec;
          }
          recoveredViaOfflineFallback = true;
          const fallbackReason =
            voiceDecodeErrorMsg || resolvedVoice.voiceFailureReason || 'Cloud voice unavailable';
          onVoiceStatus?.({
            state: 'fallback',
            badge: `Free Voice Track Ready — Offline Vocal Fallback Active (${fallbackReason})`,
            reason: fallbackReason,
          });
        }
      }
    }

    const hasDecodedVoice = Boolean(voiceBuffer);

    const resolvedAudioSourceLabel =
      recoveredViaOfflineFallback
        ? 'Free Voice (Offline Vocal Fallback)'
        : resolvedVoice.audioSourceLabel ||
          audioSourceLabel ||
          (hasDecodedVoice
            ? 'Voiceover'
            : bgmMode !== 'none' &&
                storyboard.audio?.bgmEnabled !== false &&
                storyboard.audio?.bgmMode !== 'none'
              ? 'BGM Only'
              : 'Silent Mode');
    const finalVoiceStatusState =
      hasDecodedVoice && hasAudibleAudioEnergy(voiceBuffer)
        ? recoveredViaOfflineFallback || resolvedVoice.voiceStatusState === 'fallback'
          ? 'fallback'
          : 'ready'
        : resolvedVoice.voiceStatusState === 'skipped_silent'
          ? 'skipped_silent'
          : 'failed';
    const finalVoiceStatusBadge =
      recoveredViaOfflineFallback
        ? 'Free Voice Track Ready — Offline Vocal Fallback Active'
        : finalVoiceStatusState === 'ready' || finalVoiceStatusState === 'fallback'
          ? resolvedVoice.voiceStatusBadge
          : finalVoiceStatusState === 'skipped_silent'
            ? resolvedVoice.voiceStatusBadge
            : `Voice Synthesis Failed: ${voiceDecodeErrorMsg || resolvedVoice.voiceFailureReason || 'Voice track unavailable'}`;

    if (finalVoiceStatusState === 'failed' && resolvedVoice.voiceStatusState !== 'failed') {
      onVoiceStatus?.({
        state: 'failed',
        badge: finalVoiceStatusBadge,
        reason: voiceDecodeErrorMsg || resolvedVoice.voiceFailureReason,
      });
    }

    // Smart Error Blocking: never silently export a muted video when a non-silent voice mode was selected
    if (requireVoiceAudio && !hasAudibleAudioEnergy(voiceBuffer)) {
      const detail = voiceDecodeErrorMsg
        ? ` Decode detail: ${voiceDecodeErrorMsg}.`
        : !effectiveAudioBlob || effectiveAudioBlob.size === 0
          ? ' TTS synthesis produced no audio blob.'
          : ' Decoded audio buffer had zero audible energy.';
      console.warn('[OmniFlow Export] Voiceover validation failed:', {
        resolvedAudioSourceLabel,
        blobBytes: effectiveAudioBlob?.size ?? 0,
        decodedDurationSec: voiceBuffer?.duration ?? 0,
        voiceDecodeErrorMsg,
      });
      throw new Error(
        `Voiceover audio (${resolvedAudioSourceLabel}) failed to decode or is silent.${detail} Please re-generate voiceover, upload a valid MP3/WAV file, or switch to Silent Mode.`,
      );
    }

    const pendingSceneImageLoads = new Map<number, Promise<void>>();
    const failedSceneImageIndices = new Set<number>();
    for (const [idx, img] of shotLoadedEntries) {
      if (img) sceneImages.set(idx, img);
    }

    const loadSceneImageIfNeeded = (idx: number): Promise<void> => {
      if (idx < 0 || idx >= rawScenes.length) return Promise.resolve();
      if (sceneImages.has(idx) || failedSceneImageIndices.has(idx)) return Promise.resolve();
      const url = rawScenes[idx]?.imageUrl;
      if (!url || isLegacyReferenceImageUrl(url)) return Promise.resolve();
      const existing = pendingSceneImageLoads.get(idx);
      if (existing) return existing;

      const p = loadImageSafe(url)
        .then((img) => {
          if (img) {
            sceneImages.set(idx, img);
          } else {
            failedSceneImageIndices.add(idx);
          }
        })
        .catch(() => {
          failedSceneImageIndices.add(idx);
        })
        .finally(() => {
          pendingSceneImageLoads.delete(idx);
        });
      pendingSceneImageLoads.set(idx, p);
      return p;
    };

    const hasExternalSceneImage = (idx: number): boolean => {
      const url = rawScenes[idx]?.imageUrl;
      return Boolean(url && !isLegacyReferenceImageUrl(url));
    };
    let lastWindowShotIdx = -1;
    const ensureSlidingWindowSceneImages = async (
      activeShotIdx: number,
      awaitActive: boolean,
    ): Promise<void> => {
      if (
        activeShotIdx === lastWindowShotIdx &&
        (!awaitActive ||
          sceneImages.has(activeShotIdx) ||
          failedSceneImageIndices.has(activeShotIdx) ||
          !hasExternalSceneImage(activeShotIdx))
      ) {
        return;
      }
      if (lastWindowShotIdx >= 0 && activeShotIdx !== lastWindowShotIdx) {
        clearStaticBackgroundCache();
      }
      lastWindowShotIdx = activeShotIdx;

      // Evict shots older than [activeShotIdx - 1] to release decoded GPU/RAM bitmaps immediately
      for (const [idx, img] of Array.from(sceneImages.entries())) {
        if (idx < activeShotIdx - 1) {
          try {
            img.src = '';
          } catch {
            // ignore
          }
          sceneImages.delete(idx);
        }
      }

      // Ensure active shot is decoded and kick off background preload for next shot
      const activeLoad = loadSceneImageIfNeeded(activeShotIdx);
      const bpWindowLoad = preloadBlueprintShotWindow(storyboard, activeShotIdx, { awaitActive });
      syncWebgl3dShotWindow(
        storyboard.scenes?.map((sc) => sc?.customAnim?.blueprintShot),
        activeShotIdx,
      );
      if (activeShotIdx + 1 < rawScenes.length) {
        void loadSceneImageIfNeeded(activeShotIdx + 1);
      }
      if (awaitActive) {
        await Promise.all([activeLoad, bpWindowLoad]);
      }
    };
    for (const [idx, vid] of shotVideoEntries) {
      if (vid) sceneVideos.set(idx, vid);
    }
    for (const [key, img] of overlayLoadedEntries) {
      if (img) customOverlayImages.set(key, img);
    }

    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');

    const hasExplicitPerShot =
      Array.isArray(effectiveShotAudioDurationsSec) &&
      effectiveShotAudioDurationsSec.length === rawScenes.length &&
      effectiveShotAudioDurationsSec.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0.15);

    // Auto-Silence Trimmer:
    // - For continuous/uploaded voiceovers, tighten dead silence valleys >0.25s down to 0.18s.
    // - For already-stitched per-shot TTS whose total already matches sum(shotAudioDurationsSec) + pauses
    //   within 0.45s, DO NOT run uneven global silence trimming (each shot was already edge-trimmed before
    //   stitching; shrinking internal pauses unevenly shifts cut boundaries by 1–3s!).
    const preTrimPauseSec = hasExplicitPerShot
      ? detectEffectiveInterShotPauseSec(
          effectiveShotAudioDurationsSec,
          voiceBuffer?.duration,
          SHOT_PAUSE_SEC,
        )
      : 0;
    const expectedStitchedTotal = hasExplicitPerShot
      ? effectiveShotAudioDurationsSec!.reduce((a, b) => a + b, 0) +
        Math.max(0, rawScenes.length - 1) * preTrimPauseSec
      : 0;
    const stitchedToleranceSec = Math.max(0.45, rawScenes.length * 0.035);
    const isExactStitchedPerShotAudio =
      hasExplicitPerShot &&
      Boolean(voiceBuffer) &&
      Math.abs((voiceBuffer?.duration ?? 0) - expectedStitchedTotal) <= stitchedToleranceSec;

    const isExternalUploadedAudio =
      Boolean(audioBlob) &&
      !resolvedVoice.voiceAutoSynthesized &&
      !recoveredViaOfflineFallback &&
      (!audioSourceLabel ||
        /upload|file|\.mp3|\.wav|\.m4a|\.ogg|\.aac/i.test(audioSourceLabel) ||
        !/tts|gemini|hindi|neural|silent|bgm/i.test(audioSourceLabel));
    const shouldPreserveAuthoredDurations = !hasExplicitPerShot && !isExternalUploadedAudio;

    // Keep uploaded external voiceovers & stitched per-shot TTS untrimmed so timestamps stay 100% locked
    let polishedVoiceBuffer: AudioBuffer | null = voiceBuffer;
    if (voiceBuffer && !hasExplicitPerShot && !isExactStitchedPerShotAudio && !isExternalUploadedAudio) {
      const trimmed = trimLongSilenceGapsInVoiceBuffer(voiceBuffer, 0.35, 0.20);
      if (trimmed.gapsTrimmed > 0 && trimmed.trimmedSec > 0.08) {
        polishedVoiceBuffer = trimmed.buffer;
      }
    }

    // Apply authored `audio.speechCadence` cleanly BEFORE timeline compilation & lip-sync extraction
    // so voice, mouth visemes, dialogue turn windows, and captions stay 100% locked with zero drift.
    let cadenceShotDurationsSec = effectiveShotAudioDurationsSec;
    let cadenceShotTurnTimingsSec = effectiveShotTurnTimingsSec;
    const rawSpeechCadence = storyboard.audio?.speechCadence;
    const safeSpeechCadence =
      typeof rawSpeechCadence === 'number' &&
      Number.isFinite(rawSpeechCadence) &&
      Math.abs(rawSpeechCadence - 1.0) > 0.015
        ? Math.max(0.85, Math.min(1.20, rawSpeechCadence))
        : 1.0;
    if (polishedVoiceBuffer && safeSpeechCadence !== 1.0 && typeof window !== 'undefined') {
      const OfflineCtx =
        window.OfflineAudioContext ||
        (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext;
      if (OfflineCtx) {
        try {
          const targetLen = Math.max(
            1,
            Math.round((polishedVoiceBuffer.duration / safeSpeechCadence) * polishedVoiceBuffer.sampleRate),
          );
          const off = new OfflineCtx(
            polishedVoiceBuffer.numberOfChannels,
            targetLen,
            polishedVoiceBuffer.sampleRate,
          );
          const src = off.createBufferSource();
          src.buffer = polishedVoiceBuffer;
          src.playbackRate.value = safeSpeechCadence;
          if (src.detune) src.detune.value = 0;
          src.connect(off.destination);
          src.start(0);
          polishedVoiceBuffer = await off.startRendering();
          const invCadence = 1 / safeSpeechCadence;
          if (Array.isArray(cadenceShotDurationsSec)) {
            cadenceShotDurationsSec = cadenceShotDurationsSec.map((d) =>
              Number.isFinite(d) ? d * invCadence : d,
            );
          }
          if (Array.isArray(cadenceShotTurnTimingsSec)) {
            cadenceShotTurnTimingsSec = cadenceShotTurnTimingsSec.map((turns) =>
              turns.map((t) => ({
                ...t,
                startSec: t.startSec * invCadence,
                endSec: t.endSec * invCadence,
              })),
            );
          }
        } catch (cadenceErr) {
          console.warn('[OmniFlow Export] speechCadence resampling skipped:', cadenceErr);
        }
      }
    }

    // Auto-detect whether `shotAudioDurationsSec` actually has 0.15s stitched gaps vs 0s (cached/unified TTS),
    // then reconcile against the real audio duration so cut boundaries lock 1:1 with speech.
    const effectiveInterShotPauseSec = hasExplicitPerShot
      ? detectEffectiveInterShotPauseSec(
          cadenceShotDurationsSec,
          polishedVoiceBuffer?.duration,
          SHOT_PAUSE_SEC,
        )
      : 0;

    // When external uploaded audio lacks per-shot timestamps, `compileTimedStoryboard` distributes
    // `shotDurationSec` proportionally by spoken word/syllable count of each shot's narration.
    const resolvedShotDurations: number[] | null = hasExplicitPerShot
      ? reconcileShotAudioDurations(
          cadenceShotDurationsSec,
          rawScenes.length,
          polishedVoiceBuffer?.duration,
          effectiveInterShotPauseSec,
        )
      : null;

    const timelineLeadTrail = resolveStoryboardTimelineLeadTrail({
      storyboard,
      hasAudioSelected: Boolean(polishedVoiceBuffer),
      hasActualAudioBufferOrDuration: Boolean(polishedVoiceBuffer),
      isExternalUploadedAudio,
      hasExplicitPerShotAudio: hasExplicitPerShot,
    });

    const { scenes, totalDurationSec: mainDurationSec, effectiveLeadInSec } =
      compileTimedStoryboard(
        storyboard,
        polishedVoiceBuffer?.duration,
        brand.visualPreset,
        timelineLeadTrail.leadInSec,
        timelineLeadTrail.trailOutSec,
        resolvedShotDurations,
        effectiveInterShotPauseSec,
        polishedVoiceBuffer,
        cadenceShotTurnTimingsSec,
        timelineLeadTrail.shouldPreserveAuthoredDurations,
        null,
        isExternalUploadedAudio,
        timelineLeadTrail.minAuthoredDurationFloor,
      );

    // Optional client-side Whisper WASM word-level alignment (automatically falls back cleanly on mobile/unavailable WASM)
    let captionAlignmentEngine: 'whisper_wasm' | 'phonetic_fallback' = 'phonetic_fallback';
    if (polishedVoiceBuffer && enableWhisperCaptions !== false) {
      const whisperRes = await alignTimelineAudioWithWhisperWasm({
        audioBuffer: polishedVoiceBuffer,
        shots: scenes.map((sc) => ({
          index: sc.index,
          startSec: sc.startSec,
          endSec: sc.endSec,
          captionText: sc.cleanCaption || sc.cleanNarration,
          narrationText: sc.cleanNarration,
        })),
        language: storyboard.language,
        leadInSec: effectiveLeadInSec,
        adapter: whisperAdapter,
        signal,
      });
      captionAlignmentEngine = whisperRes.engineUsed;
      if (whisperRes.engineUsed === 'whisper_wasm' && whisperRes.shotWords.size > 0) {
        for (const sc of scenes) {
          const aligned = whisperRes.shotWords.get(sc.index);
          if (aligned && aligned.length > 0) {
            sc.words = aligned;
          }
        }
      }
    }

    // Preload lazy WebGL3D addon once before Frame 0 (instant false no-op on 2D/2.5D shots)
    await ensureWebgl3dPreloadedForShots(
      storyboard.scenes?.map((sc) => sc?.customAnim?.blueprintShot).filter(Boolean),
    );
    // Preload only the rolling window (Shot 0 + Shot 1) before Frame 0 to keep mobile RAM low
    await preloadBlueprintShotWindow(storyboard, 0, { awaitActive: true });

    const totalDurationSec = enableOutro ? mainDurationSec + OUTRO_DURATION_SEC : mainDurationSec;
    const effectiveSfxEnabled = resolveEffectiveSfxEnabled(enableAutoSfx, storyboard.audio);
    const baseSfxCues = effectiveSfxEnabled
      ? buildAutoSfxCuesForTimeline(scenes, brand.visualPreset === 'vedic_astrology')
      : [];
    // Include explicit per-shot SFX cues from Master Blueprint JSON (`shot.sfx` / `shot.sfxCue`) ONLY when SFX is ON
    const explicitShotSfx = effectiveSfxEnabled ? collectExplicitShotSfxCues(scenes) : [];
    const sfxCues = effectiveSfxEnabled ? [...baseSfxCues, ...explicitShotSfx] : [];

    // 60Hz Voice Amplitude Envelope + 4-Channel Lip-Sync Viseme Track for Mode E 3D Digital Human
    const voiceEnvelope = extractVoiceAmplitudeEnvelope(
      polishedVoiceBuffer,
      totalDurationSec,
      effectiveLeadInSec,
      60,
    );
    const lipSyncTrack = buildLipSyncVisemeTrack(polishedVoiceBuffer, effectiveLeadInSec, 60);
    // Energy-Valley Caption-Audio Snapper (0.0ms/frame during render — runs once at audio decode time)
    if (
      captionAlignmentEngine === 'phonetic_fallback' &&
      lipSyncTrack &&
      lipSyncTrack.energy &&
      lipSyncTrack.energy.length >= 4
    ) {
      for (const sc of scenes) {
        if (sc.words && sc.words.length > 1) {
          sc.words = snapWordsToEnergyValleys({
            words: sc.words,
            energy: lipSyncTrack.energy,
            sampleHz: lipSyncTrack.sampleHz,
            leadInSec: effectiveLeadInSec,
            shotStartSec: sc.startSec,
            shotEndSec: sc.endSec,
          });
        }
      }
    }
    const getAudioPulseAt = (tSec: number): number =>
      sampleEnvelopeLinear(voiceEnvelope, tSec, 60);

    const hasPerShotAudioMood = scenes.some((sc) =>
      Boolean(sc.scene?.customAnim?.blueprintShot?.audioMood),
    );
    const shotBgmSegments = hasPerShotAudioMood
      ? scenes.map((sc) => ({
          startSec: sc.startSec,
          endSec: sc.endSec,
          audioMood: sc.scene?.customAnim?.blueprintShot?.audioMood,
        }))
      : undefined;

    const isBgmExplicitlyOff =
      storyboard.audio?.bgmEnabled === false ||
      storyboard.audio?.bgmMode === 'none' ||
      bgmMode === 'none';
    const effectiveBgmMode: BgmMode = isBgmExplicitlyOff ? 'none' : bgmMode;

    const resolvedSfxEvents = collectResolvedBlueprintSfxEvents(
      storyboard,
      scenes,
      totalDurationSec,
    );
    // Master Audio Mix (0.25s lead-in + Broadcast Voice Polish + Per-Shot Crossfaded/6-Mood BGM + Auto-Ducked SFX + Batch 3 sfxEvents/ambientBed/ducking)
    let masteredAudioBuffer: AudioBuffer | null = await buildMasterStudioAudioMix({
      voiceBuffer: polishedVoiceBuffer,
      bgmMode: effectiveBgmMode,
      bgmEnabled: !isBgmExplicitlyOff,
      bgmBlob: isBgmExplicitlyOff ? null : bgmBlob,
      decodedBgmBuffer: isBgmExplicitlyOff ? null : decodedBgmBuffer,
      bgmStartSec: storyboard.audio?.bgmStartSec,
      masteringCurve: storyboard.audio?.masteringCurve,
      speechCadence: 1.0,
      enableAutoSfx: effectiveSfxEnabled,
      sfxCues,
      sfxEvents: resolvedSfxEvents,
      ambientBed: storyboard.audio?.ambientBed,
      ducking: storyboard.audio?.ducking,
      totalDurationSec,
      leadInSec: effectiveLeadInSec,
      visualPreset: brand.visualPreset,
      narrationText: storyboard.narration || scenes.map((s) => s.cleanNarration).join(' '),
      shotBgmSegments: isBgmExplicitlyOff ? undefined : shotBgmSegments,
    });

    // Batch 5: Extract 60Hz BGM RMS envelope before releasing raw decodedBgmBuffer for scrub-deterministic audioDrive
    const bgmEnvelope =
      !isBgmExplicitlyOff && decodedBgmBuffer
        ? extractVoiceAmplitudeEnvelope(
            decodedBgmBuffer,
            totalDurationSec,
            0,
            60,
          )
        : null;

    // Release raw intermediate AudioBuffers immediately before the frame-encode loop to cut mobile peak RAM
    voiceBuffer = null;
    polishedVoiceBuffer = null;
    decodedBgmBuffer = null;

    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');

    const heavySceneComplexity = isStoryboardHeavyForMobile(storyboard);
    const memoryGuard = estimateBrowserExportMemory(
      totalDurationSec,
      dims.width,
      dims.height,
      dims.fps,
      Boolean(masteredAudioBuffer),
      customBitrateBps,
      undefined,
      heavySceneComplexity,
    );
    const activeFps: BrowserExportFps = memoryGuard.effectiveFps;
    const activeWidth =
      memoryGuard.resolutionFallbackApplied && memoryGuard.effectiveWidth
        ? memoryGuard.effectiveWidth
        : dims.width;
    const activeHeight =
      memoryGuard.resolutionFallbackApplied && memoryGuard.effectiveHeight
        ? memoryGuard.effectiveHeight
        : dims.height;
    const totalFrames = Math.max(1, Math.round(totalDurationSec * activeFps));

    if (memoryGuard.resolutionFallbackApplied || memoryGuard.fpsFallbackApplied) {
      onProgress?.({
        percent: 7,
        frameIndex: 0,
        totalFrames,
        message: memoryGuard.advisory,
      });
    }

    const canvas = document.createElement('canvas');
    exportCanvas = canvas;
    canvas.width = activeWidth;
    canvas.height = activeHeight;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D canvas context.');

    const syncLivePreview = () => {
      if (!previewCanvas) return;
      const pCtx = previewCanvas.getContext('2d');
      if (!pCtx) return;
      pCtx.drawImage(canvas, 0, 0, previewCanvas.width, previewCanvas.height);
    };

    // Draw Frame 0 immediately
    drawBrowserMotionFrame({
      ctx,
      width: activeWidth,
      height: activeHeight,
      timeSec: 0,
      totalDurationSec,
      scenes,
      theme,
      brand,
      logoImage,
      globalBgImage,
      sceneImages,
      sceneVideos,
      audioPulse: getAudioPulseAt(0),
      voiceEnvelope,
      bgmEnvelope,
      hasVoiceAudio: hasDecodedVoice,
      lipSyncTrack,
      enableOutro,
      tickerText,
      enableLowerThird,
      styleVariant,
      visualStyleMode,
      enable3dCharacter,
      rich2dSceneEngineEnabled,
      renderMode: effectiveRenderMode,
      activeVisualSkill,
      customGraphics,
      customOverlayImages,
      isFinalExport: true,
      exportFullRes3d,
      assetLibraryMedia,
    });
    syncLivePreview();

    const caps = detectBrowserExportCapabilities();

    // ----- PRIMARY PATH: 60fps-First WebCodecs (VideoEncoder H.264 + AudioEncoder AAC/Opus) + mp4-muxer -----
    // Keeps 1080p @ 60fps H.264 MP4 as primary (or stepped-down 720p@30fps on Safari/iOS low-memory devices).
    if (caps.webCodecsVideo) {
      const sampleRate = masteredAudioBuffer ? masteredAudioBuffer.sampleRate : 48_000;
      const channels = masteredAudioBuffer
        ? Math.min(2, masteredAudioBuffer.numberOfChannels)
        : 2;
      const selectedAudioConfig = masteredAudioBuffer
        ? await selectSupportedWebCodecsAudioConfig(sampleRate, channels)
        : null;

      // Whenever mastered audio (voiceover, BGM, or SFX) exists but WebCodecs AudioEncoder supports
      // neither AAC nor Opus on this browser, route cleanly to MediaRecorder + Web Audio rather than exporting a muted MP4.
      const canUseWebCodecsAudio = !masteredAudioBuffer || Boolean(selectedAudioConfig);

      if (canUseWebCodecsAudio) {
        const webCodecsTierPlan: Array<{
          attemptWidth: number;
          attemptHeight: number;
          attemptFps: BrowserExportFps;
          attemptBitrate: number;
          is720pStepDown: boolean;
        }> = [
          {
            attemptWidth: activeWidth,
            attemptHeight: activeHeight,
            attemptFps: activeFps,
            attemptBitrate: memoryGuard.targetVideoBitrateBps,
            is720pStepDown: Boolean(memoryGuard.resolutionFallbackApplied),
          },
        ];

        // If target still exceeds 720p (e.g. 1080p @ 60fps), add a deterministic 720p @ activeFps WebCodecs H.264 tier
        // so mobile hardware encoders keep buttery 60fps MP4 instead of dropping to MediaRecorder or 30fps.
        if (Math.min(activeWidth, activeHeight) > 720) {
          const fallback720 = resolveBrowserExportDimensions(aspectRatio, '720p', activeFps);
          if (fallback720.width !== activeWidth || fallback720.height !== activeHeight) {
            webCodecsTierPlan.push({
              attemptWidth: fallback720.width,
              attemptHeight: fallback720.height,
              attemptFps: activeFps,
              attemptBitrate: Math.max(
                2_800_000,
                Math.min(memoryGuard.targetVideoBitrateBps, activeFps === 60 ? 5_200_000 : 3_800_000),
              ),
              is720pStepDown: true,
            });
          }
        }

        const codecAttemptList: Array<
          SelectedVideoCodecConfig & {
            attemptWidth: number;
            attemptHeight: number;
            attemptFps: BrowserExportFps;
            attemptBitrate: number;
            is720pStepDown: boolean;
          }
        > = [];

        for (const tier of webCodecsTierPlan) {
          const primaryCfg = await selectSupportedH264Config(
            tier.attemptWidth,
            tier.attemptHeight,
            tier.attemptFps,
            tier.attemptBitrate,
          );
          if (primaryCfg) {
            codecAttemptList.push({ ...primaryCfg, ...tier });
            if (primaryCfg.hardwareAcceleration !== 'prefer-software') {
              const swFallback = await selectSupportedH264Config(
                tier.attemptWidth,
                tier.attemptHeight,
                tier.attemptFps,
                tier.attemptBitrate,
                ['prefer-software'],
              );
              if (swFallback) {
                codecAttemptList.push({ ...swFallback, ...tier });
              }
            }
          }
        }

        const canEncodeAudio = Boolean(masteredAudioBuffer && selectedAudioConfig);
        const resampledAudioBufferForWebCodecs: AudioBuffer | null =
          canEncodeAudio &&
          masteredAudioBuffer &&
          selectedAudioConfig &&
          masteredAudioBuffer.sampleRate !== selectedAudioConfig.sampleRate
            ? await resampleAudioBufferToRate(
                masteredAudioBuffer,
                selectedAudioConfig.sampleRate,
              )
            : masteredAudioBuffer;

        for (let attemptIdx = 0; attemptIdx < codecAttemptList.length; attemptIdx++) {
          const activeCodec = codecAttemptList[attemptIdx];
          const attemptWidth = activeCodec.attemptWidth;
          const attemptHeight = activeCodec.attemptHeight;
          const attemptFps = activeCodec.attemptFps;
          const attemptTotalFrames = Math.max(1, Math.round(totalDurationSec * attemptFps));
          const isLastWebCodecsAttempt = attemptIdx === codecAttemptList.length - 1;
          if (canvas.width !== attemptWidth || canvas.height !== attemptHeight) {
            canvas.width = attemptWidth;
            canvas.height = attemptHeight;
          }
          const segPlan = computeExportSegments({
            totalFrames: attemptTotalFrames,
            fps: attemptFps,
            sceneCount: scenes.length,
            segmentDurationSec: 36,
          });
          const useStreamBufferTarget =
            segPlan.useSegmentedMode && memoryGuard.estimatedSizeMb > 42;
          const chunkedBuffer = useStreamBufferTarget
            ? new ChunkedStreamMp4Buffer(4 * 1024 * 1024)
            : null;
          const arrayTarget = useStreamBufferTarget ? null : new ArrayBufferTarget();
          const muxerTarget = chunkedBuffer
            ? new StreamTarget({
                onData: (data, position) => chunkedBuffer.writeAt(data, position),
                chunked: true,
                chunkSize: 4 * 1024 * 1024,
              })
            : arrayTarget!;

          try {
            const muxer = new Muxer({
              target: muxerTarget,
              video: {
                codec: 'avc',
                width: attemptWidth,
                height: attemptHeight,
              },
              audio:
                canEncodeAudio && selectedAudioConfig
                  ? {
                      codec: selectedAudioConfig.muxerCodec,
                      numberOfChannels: selectedAudioConfig.channels,
                      sampleRate: selectedAudioConfig.sampleRate,
                    }
                  : undefined,
              fastStart: useStreamBufferTarget ? false : 'in-memory',
              firstTimestampBehavior: 'offset',
            });

            const keyFrameInterval = attemptFps * 2;
            const previewStride = Math.max(4, Math.round(attemptFps / 5));
            let hasSentVideoDecoderConfig = false;

            for (const seg of segPlan.segments) {
              if (signal?.aborted) {
                throw new DOMException('Export cancelled', 'AbortError');
              }

              let encoderError: Error | null = null;
              const videoEncoder = new VideoEncoder({
                output: (chunk, meta) => {
                  if (!hasSentVideoDecoderConfig) {
                    muxer.addVideoChunk(chunk, meta);
                    if (meta?.decoderConfig) {
                      hasSentVideoDecoderConfig = true;
                    }
                  } else {
                    const strippedMeta = meta ? { ...meta, decoderConfig: undefined } : undefined;
                    muxer.addVideoChunk(chunk, strippedMeta);
                  }
                },
                error: (err) => {
                  encoderError = err instanceof Error ? err : new Error(String(err));
                },
              });

              try {
                videoEncoder.configure({
                  codec: activeCodec.codec,
                  width: attemptWidth,
                  height: attemptHeight,
                  bitrate: activeCodec.attemptBitrate,
                  framerate: attemptFps,
                  hardwareAcceleration: activeCodec.hardwareAcceleration,
                  ...(activeCodec.latencyMode ? { latencyMode: activeCodec.latencyMode } : {}),
                });

                let lastYieldWall = performance.now();
                let lastLoopShotIdx = -1;
                for (let frameIdx = seg.startFrame; frameIdx < seg.endFrame; frameIdx++) {
                  if (signal?.aborted) {
                    throw new DOMException('Export cancelled', 'AbortError');
                  }
                  if (encoderError) {
                    throw encoderError;
                  }

                  const timeSec = frameIdx / attemptFps;
                  const curSc =
                    scenes.find((s) => timeSec >= s.startSec && timeSec < s.endSec) ||
                    scenes[scenes.length - 1];
                  if (curSc) {
                    if (
                      curSc.index !== lastLoopShotIdx ||
                      (hasExternalSceneImage(curSc.index) &&
                        !sceneImages.has(curSc.index) &&
                        !failedSceneImageIndices.has(curSc.index))
                    ) {
                      lastLoopShotIdx = curSc.index;
                      await ensureSlidingWindowSceneImages(curSc.index, true);
                    }
                    if (sceneVideos.size > 0) {
                      const activeVid = sceneVideos.get(curSc.index);
                      if (activeVid) {
                        await seekVideoElementSafe(activeVid, Math.max(0, timeSec - curSc.startSec));
                      }
                    }
                  }
                  drawBrowserMotionFrame({
                    ctx,
                    width: attemptWidth,
                    height: attemptHeight,
                    timeSec,
                    totalDurationSec,
                    scenes,
                    theme,
                    brand,
                    logoImage,
                    globalBgImage,
                    sceneImages,
                    sceneVideos,
                    audioPulse: getAudioPulseAt(timeSec),
                    voiceEnvelope,
                    bgmEnvelope,
                    hasVoiceAudio: hasDecodedVoice,
                    lipSyncTrack,
                    enableOutro,
                    tickerText,
                    enableLowerThird,
                    styleVariant,
                    visualStyleMode,
                    enable3dCharacter,
                    rich2dSceneEngineEnabled,
                    renderMode: effectiveRenderMode,
                    activeVisualSkill,
                    customGraphics,
                    customOverlayImages,
                    isFinalExport: true,
                    exportFullRes3d,
                    assetLibraryMedia,
                  });

                  // Exact non-overlapping integer microsecond timestamps/durations for crisp CFR MP4 compliance
                  const timestampUs = Math.round((frameIdx * 1_000_000) / attemptFps);
                  const nextTimestampUs = Math.round(((frameIdx + 1) * 1_000_000) / attemptFps);
                  const exactDurationUs = Math.max(1, nextTimestampUs - timestampUs);
                  const videoFrame = new VideoFrame(canvas, {
                    timestamp: timestampUs,
                    duration: exactDurationUs,
                  });

                  try {
                    videoEncoder.encode(videoFrame, {
                      keyFrame: frameIdx === seg.startFrame || frameIdx % keyFrameInterval === 0,
                    });
                  } finally {
                    videoFrame.close();
                  }

                  // Non-stalling WebCodecs dequeue backpressure guard
                  if (videoEncoder.encodeQueueSize >= 8) {
                    await waitForEncoderQueueSpace(videoEncoder, 8, signal);
                    lastYieldWall = performance.now();
                  }

                  const shouldEmitProgress =
                    frameIdx % previewStride === 0 || frameIdx === attemptTotalFrames - 1;
                  if (shouldEmitProgress) {
                    syncLivePreview();
                    const videoPct = Math.round(
                      8 + (frameIdx / attemptTotalFrames) * (canEncodeAudio ? 80 : 88),
                    );
                    const segLabel = segPlan.useSegmentedMode
                      ? ` · Seg ${seg.segmentIndex + 1}/${seg.totalSegments}`
                      : '';
                    onProgress?.({
                      percent: Math.min(96, videoPct),
                      frameIndex: frameIdx + 1,
                      totalFrames: attemptTotalFrames,
                      message: `Encoding ${attemptWidth}×${attemptHeight} @ ${attemptFps}fps${segLabel} · Frame ${frameIdx + 1}/${attemptTotalFrames}`,
                    });
                    await yieldMainThreadFast();
                    lastYieldWall = performance.now();
                  } else if (performance.now() - lastYieldWall >= 48) {
                    // Cooperative main-thread yield so heavy custom vector frames never freeze Cancel or UI
                    await yieldMainThreadFast();
                    lastYieldWall = performance.now();
                  }
                }

                await videoEncoder.flush();
                if (encoderError) throw encoderError;
              } finally {
                if (videoEncoder.state !== 'closed') {
                  try {
                    videoEncoder.close();
                  } catch {
                    // ignore
                  }
                }
              }

              // Yield between segments so WebCodecs GPU buffers reclaim cleanly on 3+ min exports
              if (segPlan.useSegmentedMode) {
                await yieldMainThreadFast();
              }
            }

            // Mux Audio Track via WebCodecs AudioEncoder (AAC primary, automatic Opus fallback)
            if (canEncodeAudio && resampledAudioBufferForWebCodecs && selectedAudioConfig) {
              const codecLabel = selectedAudioConfig.muxerCodec.toUpperCase();
              onProgress?.({
                percent: 91,
                frameIndex: attemptTotalFrames,
                totalFrames: attemptTotalFrames,
                message:
                  bgmMode !== 'none' &&
                  storyboard.audio?.bgmEnabled !== false &&
                  storyboard.audio?.bgmMode !== 'none'
                    ? `Encoding ${codecLabel} audio (0.25s lead-in + auto-ducked BGM)...`
                    : `Encoding & muxing ${codecLabel} audio track (0.25s lead-in)...`,
              });

              let audioErr: Error | null = null;
              const audioEncoder = new AudioEncoder({
                output: (chunk, meta) => {
                  muxer.addAudioChunk(chunk, meta);
                },
                error: (err) => {
                  audioErr = err instanceof Error ? err : new Error(String(err));
                },
              });

              try {
                audioEncoder.configure({
                  codec: selectedAudioConfig.codec,
                  sampleRate: selectedAudioConfig.sampleRate,
                  numberOfChannels: selectedAudioConfig.channels,
                  bitrate: memoryGuard.audioBitrateBps || 128_000,
                });

                const encSampleRate = selectedAudioConfig.sampleRate;
                const encChannels = selectedAudioConfig.channels;
                const maxSamples = Math.min(
                  resampledAudioBufferForWebCodecs.length,
                  Math.ceil(totalDurationSec * encSampleRate),
                );
                const chunkSize = selectedAudioConfig.muxerCodec === 'opus' ? 960 : 4096;

                let lastAudioYieldWall = performance.now();
                for (let offset = 0; offset < maxSamples; offset += chunkSize) {
                  if (signal?.aborted) {
                    throw new DOMException('Export cancelled', 'AbortError');
                  }
                  if (audioErr) {
                    throw audioErr;
                  }
                  const framesInChunk = Math.min(chunkSize, maxSamples - offset);
                  const planar = new Float32Array(framesInChunk * encChannels);
                  for (let ch = 0; ch < encChannels; ch++) {
                    const sourceCh = Math.min(ch, resampledAudioBufferForWebCodecs.numberOfChannels - 1);
                    planar.set(
                      resampledAudioBufferForWebCodecs
                        .getChannelData(sourceCh)
                        .subarray(offset, offset + framesInChunk),
                      ch * framesInChunk,
                    );
                  }
                  const audioData = new AudioData({
                    format: 'f32-planar',
                    sampleRate: encSampleRate,
                    numberOfFrames: framesInChunk,
                    numberOfChannels: encChannels,
                    timestamp: Math.round((offset / encSampleRate) * 1_000_000),
                    data: planar,
                  });
                  try {
                    audioEncoder.encode(audioData);
                  } finally {
                    audioData.close();
                  }

                  if (audioEncoder.encodeQueueSize >= 12) {
                    await waitForEncoderQueueSpace(audioEncoder, 12, signal);
                    lastAudioYieldWall = performance.now();
                  } else if (performance.now() - lastAudioYieldWall >= 48) {
                    await yieldMainThreadFast();
                    lastAudioYieldWall = performance.now();
                  }
                }

                await audioEncoder.flush();
                if (audioErr) throw audioErr;
              } finally {
                if (audioEncoder.state !== 'closed') {
                  try {
                    audioEncoder.close();
                  } catch {
                    // ignore
                  }
                }
              }
            }

            onProgress?.({
              percent: 98,
              frameIndex: attemptTotalFrames,
              totalFrames: attemptTotalFrames,
              message: segPlan.useSegmentedMode
                ? `Concatenating ${segPlan.segments.length} MP4 segments safely...`
                : 'Finalizing MP4 container...',
            });

            muxer.finalize();
            let mp4Blob: Blob;
            if (chunkedBuffer) {
              if (chunkedBuffer.byteLength === 0) {
                throw new Error('Segmented MP4 muxer finalized with an empty stream.');
              }
              mp4Blob = chunkedBuffer.toBlob('video/mp4');
            } else {
              if (!arrayTarget?.buffer || arrayTarget.buffer.byteLength === 0) {
                throw new Error('MP4 muxer finalized with an empty output buffer.');
              }
              mp4Blob = new Blob([arrayTarget.buffer], { type: 'video/mp4' });
            }
            // Only release masteredAudioBuffer AFTER WebCodecs succeeds so fallback never loses audio
            masteredAudioBuffer = null;
            const audioCodecUsed: 'aac' | 'opus' | 'none' =
              canEncodeAudio && selectedAudioConfig ? selectedAudioConfig.muxerCodec : 'none';
            onProgress?.({
              percent: 100,
              frameIndex: attemptTotalFrames,
              totalFrames: attemptTotalFrames,
              message: `MP4 ready (${(mp4Blob.size / (1024 * 1024)).toFixed(1)} MB · ${attemptWidth}×${attemptHeight} @ ${attemptFps}fps${segPlan.useSegmentedMode ? ` · ${segPlan.segments.length} segments` : ''})`,
            });

            return {
              blob: mp4Blob,
              mimeType: 'video/mp4',
              extension: 'mp4',
              engineUsed: 'webcodecs_mp4',
              videoCodecUsed: 'H.264',
              audioCodecUsed,
              audioSourceLabel: resolvedAudioSourceLabel,
              voiceStatusState: finalVoiceStatusState,
              voiceStatusBadge: finalVoiceStatusBadge,
              voiceAutoSynthesized: resolvedVoice.voiceAutoSynthesized,
              captionAlignmentEngine,
              ...(resolvedVoice.voiceFailureReason
                ? { voiceFailureReason: resolvedVoice.voiceFailureReason }
                : {}),
              durationSec: totalDurationSec,
              width: attemptWidth,
              height: attemptHeight,
              fps: attemptFps,
              sizeBytes: mp4Blob.size,
              memoryGuard,
              segmentedExportUsed: segPlan.useSegmentedMode,
              segmentCount: segPlan.segments.length,
            };
          } catch (webCodecsErr) {
            chunkedBuffer?.clear();
            if (webCodecsErr instanceof DOMException && webCodecsErr.name === 'AbortError') {
              throw webCodecsErr;
            }
            if (!isLastWebCodecsAttempt) {
              const nextAttempt = codecAttemptList[attemptIdx + 1];
              onProgress?.({
                percent: 8,
                frameIndex: 0,
                totalFrames,
                message:
                  nextAttempt && nextAttempt.is720pStepDown && !activeCodec.is720pStepDown
                    ? `1080p@${attemptFps}fps H.264 unavailable — probing 720p @ ${nextAttempt.attemptFps}fps WebCodecs MP4...`
                    : 'Hardware H.264 unavailable — switching to WebCodecs software H.264...',
              });
              continue;
            }
            if (!caps.mediaRecorderFallback) throw webCodecsErr;
          }
        }
      }
    }

    // ----- FALLBACK PATH: Audio-Clock-Synced Paced Canvas MediaRecorder + Web Audio -----
    if (!caps.mediaRecorderFallback) {
      throw new Error(
        'This browser does not support WebCodecs or Canvas MediaRecorder export. Please use Chrome, Edge, or Safari 16.4+.',
      );
    }

    // Restore stepped-down/target canvas dimensions if a prior WebCodecs tier resized it
    if (canvas.width !== activeWidth || canvas.height !== activeHeight) {
      canvas.width = activeWidth;
      canvas.height = activeHeight;
    }

    // Preserve target 60fps fluidity while using audio-clock-synced paced capture + throttled UI updates
    const recorderFps: BrowserExportFps = activeFps;
    const recorderTotalFrames = Math.max(1, Math.round(totalDurationSec * recorderFps));

    onProgress?.({
      percent: 8,
      frameIndex: 0,
      totalFrames: recorderTotalFrames,
      message: `WebCodecs unavailable — recording audio-locked ${recorderFps}fps stream via browser MediaRecorder...`,
    });

    // Prefer manual requestFrame() pacing via captureStream(0) when supported so every encoded frame is clean & audio-locked
    const testManualStream = canvas.captureStream(0);
    const manualTrack = testManualStream.getVideoTracks()[0] as
      | (MediaStreamTrack & { requestFrame?: () => void })
      | undefined;
    const supportsManualRequestFrame = Boolean(manualTrack && typeof manualTrack.requestFrame === 'function');
    let canvasStream: MediaStream;
    let pacedVideoTrack: (MediaStreamTrack & { requestFrame?: () => void }) | null = null;
    if (supportsManualRequestFrame && manualTrack) {
      canvasStream = testManualStream;
      pacedVideoTrack = manualTrack;
    } else {
      testManualStream.getTracks().forEach((t) => t.stop());
      canvasStream = canvas.captureStream(recorderFps);
    }

    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    let liveAudioCtx: AudioContext | null = null;
    let sourceNode: AudioBufferSourceNode | null = null;
    let recorder: MediaRecorder | null = null;

    let attachedMediaRecorderAudio = false;
    let mediaRecorderAudioDiagnostic: string | undefined;

    try {
      if (masteredAudioBuffer) {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          liveAudioCtx = new AudioCtx();
          if (liveAudioCtx.state === 'suspended') await liveAudioCtx.resume();
          const dest = liveAudioCtx.createMediaStreamDestination();
          sourceNode = liveAudioCtx.createBufferSource();
          sourceNode.buffer = masteredAudioBuffer;
          sourceNode.connect(dest);
          const audioTracks = dest.stream.getAudioTracks();
          audioTracks.forEach((t) => tracks.push(t));
          attachedMediaRecorderAudio = audioTracks.length > 0;
          if (!attachedMediaRecorderAudio) {
            mediaRecorderAudioDiagnostic = 'Web Audio MediaStreamDestination produced 0 audio tracks.';
          }
        } catch (audioAttachErr) {
          const reason =
            audioAttachErr instanceof Error ? audioAttachErr.message : String(audioAttachErr);
          mediaRecorderAudioDiagnostic = `AudioContext/MediaStream attach failed: ${reason}`;
          console.warn('[OmniFlow Export] MediaRecorder audio attach failed:', audioAttachErr);
          if (requireVoiceAudio) {
            throw new Error(
              `Voiceover audio could not be muxed into the exported video (${reason}). Tap/click the page to unlock audio playback and retry export.`,
            );
          }
        }
      }

      const combinedStream = new MediaStream(tracks);
      // Prioritize battle-tested VP8/VP9 WebM before Chromium's flaky MediaRecorder MP4
      const mimeType = selectPreferredMediaRecorderMime((m) => MediaRecorder.isTypeSupported(m));
      const recorderBitrate =
        recorderFps < activeFps
          ? Math.max(1_600_000, Math.round(memoryGuard.targetVideoBitrateBps * 0.8))
          : memoryGuard.targetVideoBitrateBps;
      recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: recorderBitrate,
      });

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const stoppedPromise = new Promise<Blob>((resolve, reject) => {
        if (!recorder) {
          reject(new Error('MediaRecorder unavailable.'));
          return;
        }
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
        recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
      });

      recorder.start(500);
      let audioStartCtxTime: number | null = null;
      if (sourceNode && liveAudioCtx) {
        try {
          audioStartCtxTime = liveAudioCtx.currentTime;
          sourceNode.start(0);
          sourceNode.stop(audioStartCtxTime + totalDurationSec);
        } catch {
          audioStartCtxTime = null;
        }
      }

      sceneVideos.forEach((vid) => {
        vid.loop = true;
        void vid.play().catch(() => {});
      });

      const startWall = performance.now();
      const frameIntervalMs = 1000 / recorderFps;
      let nextDrawWallMs = startWall + frameIntervalMs;
      let lastPreviewWall = 0;
      let lastProgressWall = 0;
      let prevRecorderElapsedSec = 0;

      // Capture Frame 0 immediately for paced manual stream
      pacedVideoTrack?.requestFrame?.();

      await new Promise<void>((resolve, reject) => {
        const step = () => {
          try {
            if (signal?.aborted) {
              reject(new DOMException('Export cancelled', 'AbortError'));
              return;
            }
            const nowWall = performance.now();
            const wallElapsedSec = (nowWall - startWall) / 1000;
            // Smooth monotonic audio-clock lock (eliminates abrupt 2s jump on drift)
            const audioClockSec =
              liveAudioCtx && audioStartCtxTime !== null && liveAudioCtx.state === 'running'
                ? Math.max(0, liveAudioCtx.currentTime - audioStartCtxTime)
                : null;
            const elapsedSec = computeSmoothMediaRecorderClockSec({
              audioClockSec,
              wallElapsedSec,
              prevElapsedSec: prevRecorderElapsedSec,
            });
            prevRecorderElapsedSec = elapsedSec;
            const clamped = Math.min(totalDurationSec, elapsedSec);

            const isFinalFrame = elapsedSec >= totalDurationSec;
            const deadlineStep = advanceMediaRecorderFrameDeadline({
              nowWallMs: nowWall,
              nextTargetWallMs: nextDrawWallMs,
              frameIntervalMs,
              isFinalFrame,
            });
            nextDrawWallMs = deadlineStep.nextTargetWallMs;
            if (!deadlineStep.shouldDraw) {
              window.requestAnimationFrame(step);
              return;
            }

            const curScFallback =
              scenes.find((s) => clamped >= s.startSec && clamped < s.endSec) ||
              scenes[scenes.length - 1];
            if (curScFallback) {
              void ensureSlidingWindowSceneImages(curScFallback.index, false);
            }
            drawBrowserMotionFrame({
              ctx,
              width: activeWidth,
              height: activeHeight,
              timeSec: clamped,
              totalDurationSec,
              scenes,
              theme,
              brand,
              logoImage,
              globalBgImage,
              sceneImages,
              sceneVideos,
              audioPulse: getAudioPulseAt(clamped),
              voiceEnvelope,
              bgmEnvelope,
              hasVoiceAudio: hasDecodedVoice,
              lipSyncTrack,
              enableOutro,
              tickerText,
              enableLowerThird,
              styleVariant,
              visualStyleMode,
              enable3dCharacter,
              rich2dSceneEngineEnabled,
              renderMode: effectiveRenderMode,
              activeVisualSkill,
              customGraphics,
              customOverlayImages,
              isFinalExport: true,
              exportFullRes3d,
              assetLibraryMedia,
            });
            pacedVideoTrack?.requestFrame?.();

            // Throttle live preview canvas blit (~6Hz) & React progress state (~4Hz) to eliminate main-thread stutter!
            if (isFinalFrame || nowWall - lastPreviewWall >= 165) {
              lastPreviewWall = nowWall;
              syncLivePreview();
            }
            if (isFinalFrame || nowWall - lastProgressWall >= 250) {
              lastProgressWall = nowWall;
              const pct = Math.min(
                97,
                Math.round(10 + (clamped / Math.max(0.1, totalDurationSec)) * 86),
              );
              const fIdx = Math.min(recorderTotalFrames, Math.round(clamped * recorderFps));
              onProgress?.({
                percent: pct,
                frameIndex: fIdx,
                totalFrames: recorderTotalFrames,
                message: `Recording smooth ${recorderFps}fps stream (${clamped.toFixed(1)}s / ${totalDurationSec.toFixed(1)}s)...`,
              });
            }

            if (isFinalFrame) {
              resolve();
            } else {
              window.requestAnimationFrame(step);
            }
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        };
        window.requestAnimationFrame(step);
      });

      try {
        sourceNode?.stop();
      } catch {
        // ignore
      }
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      const outBlob = await stoppedPromise;
      if (outBlob.size === 0) {
        throw new Error('MediaRecorder produced an empty video file.');
      }

      const extension: 'mp4' | 'webm' = mimeType.includes('mp4') ? 'mp4' : 'webm';
      onProgress?.({
        percent: 100,
        frameIndex: recorderTotalFrames,
        totalFrames: recorderTotalFrames,
        message: `Export ready (${(outBlob.size / (1024 * 1024)).toFixed(1)} MB · ${recorderFps}fps · ${extension.toUpperCase()})`,
      });

      return {
        blob: outBlob,
        mimeType,
        extension,
        engineUsed: 'mediarecorder_fallback',
        videoCodecUsed: mimeType.includes('vp9')
          ? 'VP9'
          : mimeType.includes('vp8')
            ? 'VP8'
            : 'H.264',
        audioCodecUsed: attachedMediaRecorderAudio ? (mimeType.includes('mp4') ? 'aac' : 'opus') : 'none',
        audioSourceLabel: resolvedAudioSourceLabel,
        voiceStatusState: finalVoiceStatusState,
        voiceStatusBadge: finalVoiceStatusBadge,
        voiceAutoSynthesized: resolvedVoice.voiceAutoSynthesized,
        captionAlignmentEngine,
        ...(resolvedVoice.voiceFailureReason
          ? { voiceFailureReason: resolvedVoice.voiceFailureReason }
          : {}),
        ...(mediaRecorderAudioDiagnostic ? { audioDiagnostic: mediaRecorderAudioDiagnostic } : {}),
        durationSec: totalDurationSec,
        width: activeWidth,
        height: activeHeight,
        fps: recorderFps,
        sizeBytes: outBlob.size,
        memoryGuard:
          recorderFps !== activeFps
            ? { ...memoryGuard, effectiveFps: recorderFps, fpsFallbackApplied: true }
            : memoryGuard,
      };
    } finally {
      try {
        if (recorder && recorder.state !== 'inactive') {
          recorder.stop();
        }
      } catch {
        // ignore
      }
      try {
        sourceNode?.stop();
      } catch {
        // ignore
      }
      for (const track of tracks) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      await liveAudioCtx?.close().catch(() => {});
    }
  } finally {
    // Release any remaining decoded scene bitmaps, static background caches, video decoders, canvas backing store, and WebGL 3D resources
    disposeDigitalHuman3dRenderer();
    disposeWebgl3dAddon();
    clearStaticBackgroundCache();
    for (const img of sceneImages.values()) {
      try {
        img.src = '';
      } catch {
        // ignore
      }
    }
    sceneImages.clear();
    for (const img of customOverlayImages.values()) {
      try {
        img.src = '';
      } catch {
        // ignore
      }
    }
    customOverlayImages.clear();
    for (const vid of sceneVideos.values()) {
      try {
        vid.pause();
        vid.onseeked = null;
        vid.removeAttribute('src');
        vid.load();
      } catch {
        // ignore
      }
    }
    sceneVideos.clear();
    if (exportCanvas) {
      try {
        exportCanvas.width = 0;
        exportCanvas.height = 0;
      } catch {
        // ignore
      }
      exportCanvas = null;
    }
    if (wakeLock?.release) {
      await wakeLock.release().catch(() => {});
    }
  }
}

export interface MasterAudioWavExportResult {
  blob: Blob;
  durationSec: number;
  sizeBytes: number;
}

/**
 * 1-Click Master Audio (.wav) Export:
 * Mixes voiceover + BGM + auto-SFX with ducking & broadcast polish into an uncompressed
 * 16-bit PCM WAV file ready for podcasts, DaVinci/Premiere, or standalone Reels audio.
 */
export async function exportMasterAudioWav(params: {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  audioBlob?: Blob | null;
  shotAudioDurationsSec?: number[] | null;
  bgmMode?: BgmMode;
  bgmBlob?: Blob | null;
  enableAutoSfx?: boolean;
  enableOutro?: boolean;
}): Promise<MasterAudioWavExportResult> {
  const {
    storyboard,
    brand,
    audioBlob = null,
    shotAudioDurationsSec = null,
    bgmMode = 'auto_match',
    bgmBlob = null,
    enableAutoSfx,
    enableOutro = false,
  } = params;

  const [voiceBuffer, decodedBgmBuffer] = await Promise.all([
    decodeAudioBlobSafe(audioBlob).catch(() => null),
    !(storyboard.audio?.bgmEnabled === false || storyboard.audio?.bgmMode === 'none') &&
    bgmMode === 'upload_bgm' &&
    bgmBlob
      ? decodeAudioBlobSafe(bgmBlob).catch(() => null)
      : Promise.resolve(null),
  ]);

  const rawScenes = storyboard.scenes || [];
  const hasExplicitPerShot =
    Array.isArray(shotAudioDurationsSec) &&
    shotAudioDurationsSec.length === rawScenes.length &&
    shotAudioDurationsSec.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0.15);

  const preTrimPauseSec = hasExplicitPerShot
    ? detectEffectiveInterShotPauseSec(
        shotAudioDurationsSec,
        voiceBuffer?.duration,
        SHOT_PAUSE_SEC,
      )
    : 0;
  const expectedStitchedTotal = hasExplicitPerShot
    ? shotAudioDurationsSec!.reduce((a, b) => a + b, 0) +
      Math.max(0, rawScenes.length - 1) * preTrimPauseSec
    : 0;
  const isExactStitchedPerShotAudio =
    hasExplicitPerShot &&
    Boolean(voiceBuffer) &&
    Math.abs((voiceBuffer?.duration ?? 0) - expectedStitchedTotal) <= 0.45;

  let polishedVoiceBuffer = voiceBuffer;
  if (voiceBuffer && hasExplicitPerShot && !isExactStitchedPerShotAudio) {
    const trimmed = trimLongSilenceGapsInVoiceBuffer(voiceBuffer, 0.55, 0.22);
    if (trimmed.gapsTrimmed > 0 && trimmed.trimmedSec > 0.08) {
      polishedVoiceBuffer = trimmed.buffer;
    }
  }

  const effectiveInterShotPauseSec = hasExplicitPerShot
    ? detectEffectiveInterShotPauseSec(
        shotAudioDurationsSec,
        polishedVoiceBuffer?.duration,
        SHOT_PAUSE_SEC,
      )
    : 0;

  const resolvedShotDurations = hasExplicitPerShot
    ? reconcileShotAudioDurations(
        shotAudioDurationsSec,
        rawScenes.length,
        polishedVoiceBuffer?.duration,
        effectiveInterShotPauseSec,
      )
    : null;

  const { scenes, totalDurationSec: mainDurationSec, effectiveLeadInSec } =
    compileTimedStoryboard(
      storyboard,
      polishedVoiceBuffer?.duration,
      brand.visualPreset,
      AUDIO_LEAD_IN_SEC,
      AUDIO_TRAIL_OUT_SEC,
      resolvedShotDurations,
      effectiveInterShotPauseSec,
    );

  const totalDurationSec = enableOutro ? mainDurationSec + OUTRO_DURATION_SEC : mainDurationSec;
  const effectiveSfxEnabled = resolveEffectiveSfxEnabled(enableAutoSfx, storyboard.audio);
  const baseSfxCues = effectiveSfxEnabled
    ? buildAutoSfxCuesForTimeline(scenes, brand.visualPreset === 'vedic_astrology')
    : [];
  const explicitShotSfx = effectiveSfxEnabled ? collectExplicitShotSfxCues(scenes) : [];
  const sfxCues = effectiveSfxEnabled ? [...baseSfxCues, ...explicitShotSfx] : [];

  const isBgmExplicitlyOff =
    storyboard.audio?.bgmEnabled === false ||
    storyboard.audio?.bgmMode === 'none' ||
    bgmMode === 'none';
  const effectiveBgmMode: BgmMode = isBgmExplicitlyOff ? 'none' : bgmMode;

  const hasPerShotAudioMood =
    !isBgmExplicitlyOff &&
    scenes.some((sc) => Boolean(sc.scene?.customAnim?.blueprintShot?.audioMood));
  const shotBgmSegments = hasPerShotAudioMood
    ? scenes.map((sc) => ({
        startSec: sc.startSec,
        endSec: sc.endSec,
        audioMood: sc.scene?.customAnim?.blueprintShot?.audioMood,
      }))
    : undefined;

  const resolvedSfxEvents = collectResolvedBlueprintSfxEvents(
    storyboard,
    scenes,
    totalDurationSec,
  );
  const masteredBuffer = await buildMasterStudioAudioMix({
    voiceBuffer: polishedVoiceBuffer,
    bgmMode: effectiveBgmMode,
    bgmEnabled: !isBgmExplicitlyOff,
    bgmBlob: isBgmExplicitlyOff ? null : bgmBlob,
    decodedBgmBuffer: isBgmExplicitlyOff ? null : decodedBgmBuffer,
    bgmStartSec: storyboard.audio?.bgmStartSec,
    enableAutoSfx: effectiveSfxEnabled,
    sfxCues,
    sfxEvents: resolvedSfxEvents,
    ambientBed: storyboard.audio?.ambientBed,
    ducking: storyboard.audio?.ducking,
    totalDurationSec,
    leadInSec: effectiveLeadInSec,
    visualPreset: brand.visualPreset,
    narrationText: storyboard.narration || scenes.map((s) => s.cleanNarration).join(' '),
    shotBgmSegments,
  });

  if (!masteredBuffer) {
    throw new Error('Could not synthesize studio audio mix. Generate a voiceover or enable BGM first.');
  }

  const wavBlob = encodeAudioBufferToWavBlob(masteredBuffer);
  return {
    blob: wavBlob,
    durationSec: masteredBuffer.duration,
    sizeBytes: wavBlob.size,
  };
}

