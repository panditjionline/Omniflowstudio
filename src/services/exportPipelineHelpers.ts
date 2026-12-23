/**
 * Pure, DOM-free helper utilities for MP4 export stability, scene complexity
 * guarding, MediaRecorder fallback MIME ordering, A/V clock smoothing, and
 * speech-cadence audio envelope timing.
 */

export interface BackgroundShapeLike {
  kind?: string;
  type?: string;
  blendMode?: string;
  surfaceDeform?: string;
  motion?: string | { type?: string };
  parallaxSpeed?: number;
  shadowBlur?: number;
  clipChildren?: BackgroundShapeLike[];
}

export interface BackgroundComplexityMetrics {
  totalShapes: number;
  blurCount: number;
  blendCount: number;
  motionCount: number;
  isHeavyScene: boolean;
}

export function analyzeBackgroundShapesComplexity(
  shapes?: BackgroundShapeLike[] | null,
): BackgroundComplexityMetrics {
  if (!Array.isArray(shapes) || shapes.length === 0) {
    return {
      totalShapes: 0,
      blurCount: 0,
      blendCount: 0,
      motionCount: 0,
      isHeavyScene: false,
    };
  }
  let totalShapes = 0;
  let blurCount = 0;
  let blendCount = 0;
  let motionCount = 0;

  const visit = (list: BackgroundShapeLike[], depth: number) => {
    if (depth > 4) return;
    for (let i = 0; i < list.length; i++) {
      const sh = list[i];
      if (!sh) continue;
      totalShapes++;
      if ((sh.shadowBlur ?? 0) > 0) blurCount++;
      const b = typeof sh.blendMode === 'string' ? sh.blendMode.trim().toLowerCase() : '';
      if (b && b !== 'source-over' && b !== 'normal') blendCount++;
      if (sh.motion) {
        const mType = typeof sh.motion === 'string' ? sh.motion : sh.motion.type;
        if (mType && mType !== 'none') motionCount++;
      }
      if (Array.isArray(sh.clipChildren) && sh.clipChildren.length > 0) {
        visit(sh.clipChildren, depth + 1);
      }
    }
  };

  visit(shapes, 0);
  const isHeavyScene =
    totalShapes >= 28 ||
    blurCount + blendCount >= 8 ||
    (totalShapes >= 18 && motionCount >= 6);

  return {
    totalShapes,
    blurCount,
    blendCount,
    motionCount,
    isHeavyScene,
  };
}

export function resolveMobileShadowBlurCap(
  baseShadowBlur: number,
  dimScale: number,
  layerShapeCount: number,
): number {
  const scaled = (baseShadowBlur || 8) * Math.max(0.6, Math.min(1.6, dimScale));
  const maxAllowed = layerShapeCount >= 24 ? 6 : layerShapeCount >= 14 ? 10 : 18;
  return Math.max(1, Math.min(maxAllowed, scaled));
}

export function canCacheBackgroundBandShapes(
  shapes: BackgroundShapeLike[],
  parallaxBaseX: number,
  parallaxBaseY: number,
  parallaxZoomDelta: number,
  minShapes = 8,
): boolean {
  if (!Array.isArray(shapes) || shapes.length < minShapes) return false;
  const hasParallaxMotion =
    Math.abs(parallaxBaseX) > 0.25 ||
    Math.abs(parallaxBaseY) > 0.25 ||
    Math.abs(parallaxZoomDelta) > 0.002;

  const scan = (list: BackgroundShapeLike[], depth: number): boolean => {
    if (depth > 4) return true;
    for (let i = 0; i < list.length; i++) {
      const sh = list[i];
      if (!sh) continue;
      const kind = sh.kind || sh.type;
      if (kind === 'connector' || kind === 'image') return false;
      const shapeBlend = typeof sh.blendMode === 'string' ? sh.blendMode.trim().toLowerCase() : '';
      if (shapeBlend && shapeBlend !== 'source-over' && shapeBlend !== 'normal') return false;
      if (sh.surfaceDeform && sh.surfaceDeform !== 'none') return false;
      if (sh.motion) {
        const mType = typeof sh.motion === 'string' ? sh.motion : sh.motion.type;
        if (mType && mType !== 'none') return false;
      }
      if (
        hasParallaxMotion &&
        typeof sh.parallaxSpeed === 'number' &&
        Number.isFinite(sh.parallaxSpeed) &&
        Math.abs(sh.parallaxSpeed) > 0.001
      ) {
        return false;
      }
      if (Array.isArray(sh.clipChildren) && sh.clipChildren.length > 0) {
        if (!scan(sh.clipChildren, depth + 1)) return false;
      }
    }
    return true;
  };

  return scan(shapes, 0);
}

/**
 * Prioritize battle-tested VP8/VP9 WebM over MediaRecorder's experimental `video/mp4`
 * (which often produces fragmented/unseekable or silent MP4s in Chromium fallback mode).
 */
export function selectPreferredMediaRecorderMime(
  isTypeSupported: (mime: string) => boolean,
): string {
  const preferredMimes = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
  ];
  return preferredMimes.find((m) => isTypeSupported(m)) || 'video/webm';
}

/**
 * Smooth monotonic A/V clock reconciliation for MediaRecorder fallback:
 * avoids abrupt 2-second visual jumps when Web Audio clock and wall clock drift.
 */
export function computeSmoothMediaRecorderClockSec(params: {
  audioClockSec: number | null;
  wallElapsedSec: number;
  prevElapsedSec: number;
}): number {
  const safeWall = Math.max(0, Number.isFinite(params.wallElapsedSec) ? params.wallElapsedSec : 0);
  const prev = Math.max(0, Number.isFinite(params.prevElapsedSec) ? params.prevElapsedSec : 0);

  let target = safeWall;
  if (params.audioClockSec !== null && Number.isFinite(params.audioClockSec)) {
    const safeAudio = Math.max(0, params.audioClockSec);
    const delta = safeAudio - safeWall;
    if (Math.abs(delta) <= 0.35) {
      target = safeAudio;
    } else {
      // Gently pull toward audio clock without ever snapping 1–2s in a single frame
      const clampedOffset = Math.max(-0.35, Math.min(0.35, delta * 0.25));
      target = safeWall + clampedOffset;
    }
  }
  return Math.max(prev, target);
}

export function computeScaledSpeechEndSec(
  leadInSec: number,
  voiceDurationSec: number,
  cadence: number,
): number {
  const safeLead = Math.max(0, Number.isFinite(leadInSec) ? leadInSec : 0);
  const safeDur = Math.max(0, Number.isFinite(voiceDurationSec) ? voiceDurationSec : 0);
  const safeCadence =
    Number.isFinite(cadence) && cadence > 0.2 ? cadence : 1.0;
  return safeLead + safeDur / safeCadence;
}

/**
 * Default volumetric light layers for shots that omit `volumetricLayers`,
 * keeping pure white `blank_canvas` stages clean and respecting explicit `0`.
 */
export function resolveCinemaDefaultVolumetricLayers(
  explicitLayers: number | undefined,
  isPureWhiteBlankCanvas: boolean,
): number {
  if (typeof explicitLayers === 'number' && Number.isFinite(explicitLayers)) {
    return Math.max(0, Math.min(6, Math.round(explicitLayers)));
  }
  return isPureWhiteBlankCanvas ? 0 : 2;
}

/**
 * Default lighting mood when a shot omits `lightingMood` or leaves it `'auto'`,
 * preserving explicit moods untouched and skipping pure white blank canvases.
 */
export function resolveCinemaDefaultLightingMood<T extends string>(
  explicitMood: T | undefined,
  isDaylight: boolean,
  isPureWhiteBlankCanvas: boolean,
): T | 'daylight' | 'dramatic_night' | undefined {
  if (explicitMood && explicitMood !== 'auto') {
    return explicitMood;
  }
  if (isPureWhiteBlankCanvas) {
    return explicitMood;
  }
  return isDaylight ? 'daylight' : 'dramatic_night';
}

/**
 * Calm high-frequency `pulse` and `flicker` decorative motion so background
 * stars/glows breathe softly instead of buzzing and stealing focus from faces.
 */
export function computeCalmedAmbientMotionDelta(
  motionType: 'pulse' | 'flicker',
  shapeKind: string | undefined,
  globalSec: number,
  speed: number,
  amp: number,
): { scale: number; alphaMul: number } {
  const isReadableUiLabel = shapeKind === 'badge' || shapeKind === 'text';
  if (motionType === 'pulse') {
    const scaleAmp = isReadableUiLabel ? 0.016 : 0.036;
    const minAlpha = isReadableUiLabel ? 0.82 : 0.56;
    const wave = Math.sin(globalSec * speed * 0.72);
    const sc = 1 + wave * scaleAmp * amp;
    const al = Math.max(minAlpha, Math.min(1, 0.86 + wave * 0.14));
    return { scale: sc, alphaMul: al };
  }
  if (isReadableUiLabel) {
    const f =
      0.91 +
      Math.sin(globalSec * (speed * 2.4)) * 0.05 +
      Math.cos(globalSec * (speed * 3.8)) * 0.03;
    return {
      scale: 0.995 + f * 0.008,
      alphaMul: Math.max(0.84, Math.min(1, f)),
    };
  }
  const f =
    0.84 +
    Math.sin(globalSec * (speed * 2.1)) * 0.09 +
    Math.cos(globalSec * (speed * 3.4)) * 0.05;
  return {
    scale: 0.985 + f * 0.035,
    alphaMul: Math.max(0.62, Math.min(1, f)),
  };
}

/**
 * Preserve any explicit shot transition (including explicit `'cut'`); otherwise
 * alternate smooth cinematic transitions across non-opening shots instead of
 * defaulting every shot boundary to flat hard cuts.
 */
export function resolveDefaultShotTransition<T extends string>(
  explicitTransition: T | undefined,
  shotIndex: number,
): T | 'smooth_fade' | 'zoom_through' | 'cut' {
  if (explicitTransition) return explicitTransition;
  if (shotIndex <= 0) return 'cut';
  return shotIndex % 2 === 1 ? 'smooth_fade' : 'zoom_through';
}

const PAIRABLE_LABEL_BACKDROP_KINDS = new Set([
  'rect',
  'rounded_rect',
  'path',
  'circle',
  'ellipse',
  'ring',
  'star',
  'polygon',
]);

/**
 * Returns true for background primitives that can validly own a `kind: "text"` label
 * (cards/pills as well as planets, circles, rings, stars, and polygon emblems).
 */
export function isPairableLabelBackdropKind(kind: string | undefined): boolean {
  if (!kind) return false;
  return PAIRABLE_LABEL_BACKDROP_KINDS.has(kind.trim().toLowerCase());
}

/**
 * Decides whether a `kind: "text"` shape paired with a backdrop/parent shape must stay
 * in world-space (`back_mid`) instead of being promoted to screen-space `hud_overlay`.
 */
export function shouldLockTextLabelToWorldParent(params: {
  textLayer?: string;
  textHasHudName: boolean;
  parentLayer?: string;
  parentIsInHudOverlay: boolean;
  hasExplicitParentId: boolean;
  parentKind?: string;
  parentIsStageBoardOrBackdrop: boolean;
  parentZIndex?: number;
  parentParallaxSpeed?: number;
}): boolean {
  if (params.textLayer === 'hud_overlay' || params.textHasHudName) return false;
  if (params.parentLayer === 'hud_overlay' || params.parentIsInHudOverlay) return false;
  if (params.hasExplicitParentId) return true;
  if (params.parentIsStageBoardOrBackdrop) return true;
  if (
    typeof params.parentZIndex === 'number' &&
    Number.isFinite(params.parentZIndex) &&
    params.parentZIndex < 0
  ) {
    return true;
  }
  const pKind = (params.parentKind || '').trim().toLowerCase();
  if (
    pKind === 'circle' ||
    pKind === 'ellipse' ||
    pKind === 'ring' ||
    pKind === 'star' ||
    pKind === 'polygon'
  ) {
    return true;
  }
  if (
    typeof params.parentParallaxSpeed === 'number' &&
    Number.isFinite(params.parentParallaxSpeed) &&
    Math.abs(params.parentParallaxSpeed) > 0.001
  ) {
    return true;
  }
  return false;
}

/**
 * Child labels inherit their parent shape's `parallaxSpeed` when unset so camera pan/zoom
 * keeps label and shape locked 1:1.
 */
export function resolvePairedChildParallaxSpeed(
  childParallaxSpeed: number | undefined,
  parentParallaxSpeed: number | undefined,
): number | undefined {
  if (
    typeof parentParallaxSpeed === 'number' &&
    Number.isFinite(parentParallaxSpeed)
  ) {
    return parentParallaxSpeed;
  }
  return childParallaxSpeed;
}


