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
