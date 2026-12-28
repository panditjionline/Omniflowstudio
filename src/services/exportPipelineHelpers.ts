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
  maxCapScale = 1,
): number {
  const safeCapScale =
    typeof maxCapScale === 'number' && Number.isFinite(maxCapScale) && maxCapScale > 0
      ? Math.max(0.45, Math.min(2.5, maxCapScale))
      : 1;
  const scaleFactor =
    maxCapScale !== 1
      ? Math.max(0.45, Math.min(2.5, dimScale))
      : Math.max(0.6, Math.min(1.6, dimScale));
  const scaled = (baseShadowBlur || 8) * scaleFactor;
  const baseMaxAllowed = layerShapeCount >= 24 ? 6 : layerShapeCount >= 14 ? 10 : 18;
  const maxAllowed = Math.min(32, baseMaxAllowed * safeCapScale);
  return Math.max(1, Math.min(maxAllowed, scaled));
}

/**
 * Resolution-independent stroke, dash, and shadow scale factor for backgroundShapes[]
 * normalized against a 480px reference short edge so tiny 270x480 modal previews,
 * 720x1280 live previews, and 1080x1920 MP4 exports render with 1:1 visual proportions.
 */
export function computeProportionalBgStrokeScale(width: number, height: number): number {
  const shortEdge = Math.min(Math.max(1, Number(width) || 1), Math.max(1, Number(height) || 1));
  return Math.max(0.4, Math.min(2.5, shortEdge / 480));
}

/**
 * Detects whether splitting `backgroundShapes[]` into far/mid/fg parallax buckets
 * would break the author's intended Z-order (interleaved bands or a shared groupId/parentId
 * spanning multiple parallax bands).
 */
export function shouldPreserveBgArrayOrderForBands(
  shapes: Array<BackgroundShapeLike & { id?: string; parentId?: string; groupId?: string }>,
  defaultParallaxSpeed = 0,
): boolean {
  if (!Array.isArray(shapes) || shapes.length < 2) return false;
  const getBand = (sh: BackgroundShapeLike): number => {
    const p =
      typeof sh.parallaxSpeed === 'number' && Number.isFinite(sh.parallaxSpeed)
        ? sh.parallaxSpeed
        : defaultParallaxSpeed;
    return p <= 0.3 ? 0 : p < 0.8 ? 1 : 2;
  };
  let maxBandSeen = -1;
  const groupBand = new Map<string, number>();
  const idBand = new Map<string, number>();
  for (let i = 0; i < shapes.length; i++) {
    const sh = shapes[i];
    const band = getBand(sh);
    if (band < maxBandSeen) return true;
    maxBandSeen = band;
    const id = typeof sh.id === 'string' ? sh.id.trim() : '';
    if (id) idBand.set(id, band);
    const gid = typeof sh.groupId === 'string' ? sh.groupId.trim() : '';
    if (gid) {
      const prev = groupBand.get(gid);
      if (prev !== undefined && prev !== band) return true;
      groupBand.set(gid, band);
    }
  }
  for (let i = 0; i < shapes.length; i++) {
    const sh = shapes[i];
    const pid = typeof sh.parentId === 'string' ? sh.parentId.trim() : '';
    if (pid && idBand.has(pid) && idBand.get(pid) !== getBand(sh)) {
      return true;
    }
  }
  return false;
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
      const sh = list[i] as BackgroundShapeLike & {
        keyframes?: unknown[];
        atWord?: string;
        drawStartT?: number;
        drawEndT?: number;
        children?: BackgroundShapeLike[];
      };
      if (!sh) continue;
      const kind = sh.kind || sh.type;
      if (kind === 'connector' || kind === 'image') return false;
      const shapeBlend = typeof sh.blendMode === 'string' ? sh.blendMode.trim().toLowerCase() : '';
      if (shapeBlend && shapeBlend !== 'source-over' && shapeBlend !== 'normal') return false;
      if (sh.surfaceDeform && sh.surfaceDeform !== 'none') return false;
      if (Array.isArray(sh.keyframes) && sh.keyframes.length > 0) return false;
      if (typeof sh.atWord === 'string' && sh.atWord.trim()) return false;
      if (typeof sh.drawStartT === 'number' || typeof sh.drawEndT === 'number') return false;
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
      if (Array.isArray(sh.children) && sh.children.length > 0) {
        if (!scan(sh.children, depth + 1)) return false;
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
 * keeping pure white `blank_canvas` stages clean, respecting explicit `0`,
 * and honoring `style.atmosphere: "volumetric_rays"` when omitted.
 */
export function resolveCinemaDefaultVolumetricLayers(
  explicitLayers: number | undefined,
  isPureWhiteBlankCanvas: boolean,
  atmosphere?: string,
): number {
  if (typeof explicitLayers === 'number' && Number.isFinite(explicitLayers)) {
    return Math.max(0, Math.min(6, Math.round(explicitLayers)));
  }
  if (isPureWhiteBlankCanvas) return 0;
  if (typeof atmosphere === 'string' && atmosphere.trim().toLowerCase() === 'volumetric_rays') {
    return 3;
  }
  return 2;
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

/**
 * Checks whether a shape carries explicit authored stage coordinates across all
 * supported coordinate representations (`x`/`y`, `cx`/`cy`, `x1`/`y1`, or `points[]`).
 * Prevents layout collision avoidance from pushing circles, rings, stars, lines,
 * or polygons away from their authored diagram positions.
 */
export function hasExplicitAuthoredShapeCoords(sh: {
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  x1?: number;
  y1?: number;
  points?: unknown[];
} | null | undefined): boolean {
  if (!sh) return false;
  const hasNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (hasNum(sh.x) && hasNum(sh.y)) return true;
  if (hasNum(sh.cx) && hasNum(sh.cy)) return true;
  if (hasNum(sh.x1) && hasNum(sh.y1)) return true;
  if (Array.isArray(sh.points) && sh.points.length >= 2) return true;
  return false;
}

/**
 * Identifies soft ambient glow/nebula/corona/halo shapes (transparent radial gradients
 * or glow-named IDs) so heuristic text-to-backdrop pairing and card-interior grouping
 * never accidentally kidnap standalone headings or neighboring planets.
 */
export function isAmbientGlowBackdropShape(sh: {
  id?: string;
  name?: string;
  opacity?: number;
  fill?: unknown;
  fillGradient?: unknown;
} | null | undefined): boolean {
  if (!sh) return false;
  const tag = `${sh.id || ''} ${sh.name || ''}`.toLowerCase().trim();
  if (/(?:^|[\s_-])(glow|halo|corona|atmo|atmosphere|aura|neb|nebula|mist|fog)(?:$|[\s_-])/i.test(tag)) {
    return true;
  }
  if (typeof sh.opacity === 'number' && Number.isFinite(sh.opacity) && sh.opacity <= 0.12) {
    return true;
  }
  const grad = sh.fillGradient;
  if (grad && typeof grad === 'object' && !Array.isArray(grad)) {
    const g = grad as { type?: string; stops?: Array<{ color?: string; opacity?: number }> };
    if (String(g.type || '').toLowerCase() === 'radial' && Array.isArray(g.stops) && g.stops.length >= 2) {
      const lastStop = g.stops[g.stops.length - 1];
      const lastColor = String(lastStop?.color || '').trim().toLowerCase();
      const lastStopOp =
        typeof lastStop?.opacity === 'number' && Number.isFinite(lastStop.opacity)
          ? lastStop.opacity
          : undefined;
      if (
        (lastStopOp !== undefined && lastStopOp <= 0.01) ||
        lastColor === 'transparent' ||
        /^#[0-9a-f]{3}[0]$/.test(lastColor) ||
        /^#[0-9a-f]{6}00$/.test(lastColor) ||
        /rgba\([^,]+,[^,]+,[^,]+,\s*0(?:\.0+)?\s*\)/.test(lastColor)
      ) {
        return true;
      }
      if (
        typeof sh.opacity === 'number' &&
        Number.isFinite(sh.opacity) &&
        sh.opacity <= 0.25 &&
        lastStopOp !== undefined &&
        lastStopOp <= 0.25
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Decides whether a `kind: "text"` or `kind: "badge"` shape should be promoted to
 * screen-space `hud_overlay` (frozen against camera pan/zoom).
 *
 * Only explicit HUD text, `kind: "badge"` pills, and text paired with a HUD/top-header
 * pill backdrop belong in `hud_overlay`. Bare unpaired `kind: "text"` diagram labels
 * (e.g. zodiac signs, house numbers, chart annotations, flowchart nodes/arrows) must stay
 * in world-space `back_mid` so they scale and pan 1:1 with the camera and shapes even
 * when the JSON omits `parentId`/`groupId`.
 */
export function shouldPromoteTextShapeToHudOverlay(params: {
  kind?: string;
  layer?: string;
  hasHudName: boolean;
  pairedBackdropIsHud: boolean;
  pairedBackdropIsCompactTopPill: boolean;
}): boolean {
  const k = (params.kind || '').trim().toLowerCase();
  if (params.layer === 'hud_overlay' || params.hasHudName) return true;
  if (k === 'badge') return true;
  if (k !== 'text') return false;
  if (params.pairedBackdropIsHud) return true;
  if (params.pairedBackdropIsCompactTopPill) return true;
  return false;
}

export interface CanvasTransformLike {
  a: number;
  b: number;
  c: number;
  d: number;
}

/**
 * Computes the post-multiply correction (`scale(flipX, 1)` FIRST, then `rotate(counterRotateRad)`)
 * to keep embedded `kind: "text"` / `kind: "badge"` labels strictly upright and unmirrored inside
 * rotated, orbiting, or horizontally flipped parent containers.
 *
 * Uses matrix determinant (`a * d - b * c < 0`) to detect true horizontal reflection instead of
 * checking `a < 0`, which falsely flips text whenever a prop is rotated between 90° and 270°.
 */
export function resolveUprightTextTransformCorrection(
  tf: CanvasTransformLike | null | undefined,
  desiredWorldRotRad = 0,
): { flipX: 1 | -1; counterRotateRad: number } {
  if (
    !tf ||
    !Number.isFinite(tf.a) ||
    !Number.isFinite(tf.b) ||
    !Number.isFinite(tf.c) ||
    !Number.isFinite(tf.d)
  ) {
    return { flipX: 1, counterRotateRad: 0 };
  }
  const det = tf.a * tf.d - tf.b * tf.c;
  const flipX: 1 | -1 = det < 0 ? -1 : 1;
  // Apply horizontal un-flip FIRST so (a', b') represents the true unmirrored X-axis vector
  const aPrime = tf.a * flipX;
  const bPrime = tf.b * flipX;
  const currentAngleRad = Math.atan2(bPrime, aPrime);
  const targetRad = Number.isFinite(desiredWorldRotRad) ? desiredWorldRotRad : 0;
  let delta = targetRad - currentAngleRad;
  // Normalize delta to [-PI, PI]
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return {
    flipX,
    counterRotateRad: Math.abs(delta) > 0.0005 ? delta : 0,
  };
}

/**
 * Computes a prop's runtime rotation angle (deg) along a `trajectory`.
 * Explicitly respects `spinDegPerSec: 0` (keeps `prop.rotationDeg ?? 0` upright instead of
 * falling through to `atan2(dy, dx)` heading rotation which tilts/inverts props moving left).
 */
export function resolvePropTrajectoryRotationDeg(params: {
  trajKind: string;
  spinDegPerSec?: number;
  baseRotationDeg?: number;
  localSec: number;
  dx: number;
  dy: number;
  spanDx: number;
  spanDy: number;
  fallbackRotationDeg?: number;
}): number | undefined {
  const { trajKind, spinDegPerSec, baseRotationDeg, localSec, dx, dy, spanDx, spanDy, fallbackRotationDeg } = params;
  const hasExplicitBase = typeof baseRotationDeg === 'number' && Number.isFinite(baseRotationDeg);
  const baseDeg = hasExplicitBase ? baseRotationDeg : 0;

  if (typeof spinDegPerSec === 'number' && Number.isFinite(spinDegPerSec)) {
    if (Math.abs(spinDegPerSec) > 0.1) {
      return baseDeg + localSec * spinDegPerSec;
    }
    // Explicit spinDegPerSec: 0 locks the prop upright — never fall through to atan2 heading rotation!
    return baseDeg;
  }

  if (trajKind === 'arc' || trajKind === 'homing') {
    if (Math.hypot(dx, dy) > 8) {
      return (Math.atan2(dy, dx) * 180) / Math.PI;
    }
    return fallbackRotationDeg;
  }
  if (trajKind === 'linear' && Math.hypot(spanDx, spanDy) > 8) {
    return hasExplicitBase ? baseRotationDeg : (Math.atan2(spanDy, spanDx) * 180) / Math.PI;
  }
  return fallbackRotationDeg;
}

/**
 * Extracts a finite numeric `zIndex` from a shape record (default `0`).
 */
export function getBackgroundShapeNumericZIndex(
  sh?: { zIndex?: unknown } | null,
): number {
  if (!sh) return 0;
  const raw = sh.zIndex;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Number(raw.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/**
 * Returns true when a custom/background shape renders text or a badge (`kind: "text" | "badge"`
 * or shape carrying non-empty `text` without another primary geometric kind).
 */
export function isBackgroundTextOrBadgeShape(
  sh?: { kind?: unknown; type?: unknown; d?: unknown; text?: unknown } | null,
): boolean {
  if (!sh) return false;
  const k = String(sh.kind ?? sh.type ?? (sh.d ? 'path' : sh.text ? 'text' : ''))
    .trim()
    .toLowerCase();
  return k === 'text' || k === 'badge';
}

/**
 * Stably sorts background/custom shapes by numeric `zIndex` (default `0`), always ordering
 * `text` and `badge` shapes above non-text shapes (`rect`, `rounded_rect`, etc.) when they share
 * the exact same numeric `zIndex` so signboard labels never render behind their backdrop boxes.
 */
function isBackgroundImageShape(
  sh?: { kind?: unknown; type?: unknown } | null,
): boolean {
  if (!sh) return false;
  return String(sh.kind ?? sh.type ?? '').trim().toLowerCase() === 'image';
}

export function sortBackgroundShapesForDraw<
  T extends { zIndex?: unknown; kind?: unknown; type?: unknown; d?: unknown; text?: unknown },
>(shapes: readonly T[], prioritizeTextOverRectAtSameZ = true): T[] {
  if (!Array.isArray(shapes) || shapes.length <= 1) {
    return Array.isArray(shapes) ? [...shapes] : [];
  }
  const sorted = shapes
    .map((sh, idx) => ({ sh, idx }))
    .sort((a, b) => {
      const zDiff = getBackgroundShapeNumericZIndex(a.sh) - getBackgroundShapeNumericZIndex(b.sh);
      if (zDiff !== 0) return zDiff;
      if (prioritizeTextOverRectAtSameZ) {
        const rankA = isBackgroundTextOrBadgeShape(a.sh) ? 1 : 0;
        const rankB = isBackgroundTextOrBadgeShape(b.sh) ? 1 : 0;
        if (rankA !== rankB) return rankA - rankB;
      }
      return a.idx - b.idx;
    })
    .map((entry) => entry.sh);

  // Within each same-zIndex run, ensure ambient radial glow circles never paint on top of kind:"image"
  // while leaving sky rects below glows and border/frame rects above images untouched.
  const out: T[] = [];
  let i = 0;
  while (i < sorted.length) {
    const curZ = getBackgroundShapeNumericZIndex(sorted[i]);
    let j = i + 1;
    while (j < sorted.length && getBackgroundShapeNumericZIndex(sorted[j]) === curZ) {
      j++;
    }
    const run = sorted.slice(i, j);
    const firstImageIdx = run.findIndex((sh) => isBackgroundImageShape(sh));
    if (firstImageIdx >= 0) {
      const trailingGlows: T[] = [];
      const remaining: T[] = [];
      for (let k = 0; k < run.length; k++) {
        const item = run[k];
        if (
          k > firstImageIdx &&
          !isBackgroundTextOrBadgeShape(item) &&
          !isBackgroundImageShape(item) &&
          isAmbientGlowBackdropShape(item as Parameters<typeof isAmbientGlowBackdropShape>[0])
        ) {
          trailingGlows.push(item);
        } else {
          remaining.push(item);
        }
      }
      if (trailingGlows.length > 0) {
        const targetPos = remaining.findIndex((sh) => isBackgroundImageShape(sh));
        out.push(
          ...remaining.slice(0, targetPos),
          ...trailingGlows,
          ...remaining.slice(targetPos),
        );
      } else {
        out.push(...run);
      }
    } else {
      out.push(...run);
    }
    i = j;
  }
  return out;
}

/**
 * Aligns a prop's center `py` so its bottom-most artwork edge sits flush on `footY`
 * when `lockFeetToGround: true` is active.
 */
export function resolveGroundedPropTargetY(params: {
  footY: number;
  bottomArtworkExtentPx: number;
  isLargeGround?: boolean;
}): number {
  const { footY, bottomArtworkExtentPx, isLargeGround = false } = params;
  if (isLargeGround) return footY;
  const safeExtent = Number.isFinite(bottomArtworkExtentPx) ? Math.max(0, bottomArtworkExtentPx) : 0;
  return footY - safeExtent;
}

/**
 * Determines whether the 2D renderer should clamp a prop's Y coordinate vertically.
 * When `lockFeetToGround` is `false` or `undefined` and the prop was authored with explicit `y`
 * or keyframe travel, leave it strictly where authored (never lift or clamp airborne/close-up props).
 */
export function shouldClampPropVerticalSafeZone(params: {
  lockFeetToGround?: boolean;
  hasExplicitY: boolean;
  hasPropTravel: boolean;
}): boolean {
  const { lockFeetToGround, hasExplicitY, hasPropTravel } = params;
  if (lockFeetToGround === true) return false;
  if (hasExplicitY || hasPropTravel) return false;
  return true;
}

/**
 * Normalizes camelCase, hyphenated, and space-separated easing strings (e.g. `"easeInOut"` -> `"ease_in_out"`)
 * into canonical snake_case identifiers.
 */
export function normalizeBlueprintEasingAlias(easing?: unknown): string {
  const raw = typeof easing === 'string' && easing.trim() ? easing.trim() : 'ease_in_out';
  return raw
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

const ANIMATED_BG_PRESETS_FOR_BAKE = new Set([
  'cosmos',
  'abstract_glow',
  'sunrise_peak',
  'nature_hills',
  'temple',
  'village',
  'forest',
  'river_bank',
  'ocean',
  'water',
]);

/**
 * Determines when the static background offscreen bake cache can be safely reused
 * without causing 3-FPS foreground/background desync or staircase snapping.
 * Only truly static-camera shots with non-animated backgrounds should freeze & reuse
 * the baked background stage; moving cameras (`slow_dolly`, `pan_left`, `zoom_in`, `orbit360`,
 * camera keyframes, speaker auto-focus, or lightning shake) must transform smoothly at 60 FPS.
 */
export function shouldUseStaticBackgroundBake(params: {
  hasExplicitBgParallax: boolean;
  bg: string;
  areBgShapesStatic: boolean;
  cameraMove?: string;
  cameraAngle?: string;
  hasCameraKeyframes?: boolean;
  hasOrbitSweep?: boolean;
  hasSpeakerAutoFocus?: boolean;
  ambientEffect?: string;
}): boolean {
  const {
    hasExplicitBgParallax,
    bg,
    areBgShapesStatic,
    cameraMove,
    cameraAngle,
    hasCameraKeyframes = false,
    hasOrbitSweep = false,
    hasSpeakerAutoFocus = false,
    ambientEffect,
  } = params;

  if (hasExplicitBgParallax || !areBgShapesStatic) return false;
  if (ANIMATED_BG_PRESETS_FOR_BAKE.has((bg || '').toLowerCase())) return false;
  if (hasCameraKeyframes || hasOrbitSweep || hasSpeakerAutoFocus) return false;
  if (ambientEffect === 'lightning') return false;

  const normalizedMove = (cameraMove || 'slow_dolly').toLowerCase().replace(/[\s-]+/g, '_');
  if (normalizedMove !== 'static' && normalizedMove !== 'static_crisp') {
    return false;
  }
  const normalizedAngle = (cameraAngle || '').toLowerCase().replace(/[\s-]+/g, '_');
  if (normalizedAngle === 'orbit360' || normalizedAngle === 'orbit_360') {
    return false;
  }
  return true;
}

/**
 * Checks whether non-parallax `back_mid` static `backgroundShapes[]` can be cached onto a
 * camera-invariant transparent offscreen canvas ONCE per shot even during moving cameras
 * (`slow_dolly`, `pan_left`, `zoom_in`, `cameraKeyframes`), then blitted via `ctx.drawImage`
 * inside `applyCinematicCameraTransform` at 60 FPS for Android thermal/perf headroom.
 */
export function shouldUseCameraInvariantStaticShapesBake(params: {
  shapes?: BackgroundShapeLike[] | null;
  hasExplicitBgParallax: boolean;
  areBgShapesStatic: boolean;
  dofBlurBgPx: number;
  ambientEffect?: string;
}): boolean {
  const {
    shapes,
    hasExplicitBgParallax,
    areBgShapesStatic,
    dofBlurBgPx,
    ambientEffect,
  } = params;
  if (hasExplicitBgParallax || !areBgShapesStatic) return false;
  if (dofBlurBgPx > 0.45 || ambientEffect === 'lightning') return false;
  if (!Array.isArray(shapes) || shapes.length < 4) return false;

  const hasNonNormalBlend = (list: BackgroundShapeLike[], depth: number): boolean => {
    if (depth > 4) return false;
    for (let i = 0; i < list.length; i++) {
      const sh = list[i];
      if (!sh) continue;
      const b = typeof sh.blendMode === 'string' ? sh.blendMode.trim().toLowerCase() : '';
      if (b && b !== 'source-over' && b !== 'normal') return true;
      if (Array.isArray(sh.clipChildren) && sh.clipChildren.length > 0 && hasNonNormalBlend(sh.clipChildren, depth + 1)) {
        return true;
      }
    }
    return false;
  };
  return !hasNonNormalBlend(shapes, 0);
}

/**
 * Smoothly samples a fixed-rate audio envelope (default 60Hz) using linear interpolation
 * so voice glow, mouth modulation, and `beat_pulse` camera scale never step/quantize.
 */
export function sampleEnvelopeLinear(
  envelope: Float32Array | readonly number[] | undefined | null,
  tSec: number,
  sampleHz = 60,
): number {
  if (!envelope || envelope.length === 0 || !Number.isFinite(tSec) || !Number.isFinite(sampleHz) || sampleHz <= 0) {
    return 0;
  }
  const pos = Math.max(0, tSec * sampleHz);
  const i0 = Math.min(envelope.length - 1, Math.floor(pos));
  const i1 = Math.min(envelope.length - 1, i0 + 1);
  const frac = pos - i0;
  const v0 = Number(envelope[i0]) || 0;
  const v1 = Number(envelope[i1]) || 0;
  return v0 + (v1 - v0) * frac;
}

/**
 * Monotonic deadline accumulator for MediaRecorder requestAnimationFrame capture on
 * 60Hz / 90Hz / 120Hz LTPO displays, avoiding variable-refresh pacing drift.
 */
export function advanceMediaRecorderFrameDeadline(params: {
  nowWallMs: number;
  nextTargetWallMs: number;
  frameIntervalMs: number;
  isFinalFrame: boolean;
}): { shouldDraw: boolean; nextTargetWallMs: number } {
  const { nowWallMs, nextTargetWallMs, frameIntervalMs, isFinalFrame } = params;
  const safeInterval = Math.max(4, Number.isFinite(frameIntervalMs) ? frameIntervalMs : 1000 / 30);
  if (isFinalFrame) {
    return { shouldDraw: true, nextTargetWallMs: nowWallMs + safeInterval };
  }
  // Allow 18% early rAF phase tolerance so 60Hz/90Hz/120Hz ticks hit their nearest frame slot cleanly
  const toleranceMs = safeInterval * 0.18;
  if (nowWallMs + toleranceMs < nextTargetWallMs) {
    return { shouldDraw: false, nextTargetWallMs };
  }
  let advanced = nextTargetWallMs + safeInterval;
  if (advanced <= nowWallMs - safeInterval * 0.5) {
    advanced = nowWallMs + safeInterval;
  }
  return { shouldDraw: true, nextTargetWallMs: advanced };
}

/**
 * Shared render-mode resolution helper guaranteeing 1:1 parity across live canvas preview,
 * thumbnail/cover PNG export, and offline WebCodecs/MediaRecorder MP4 export.
 */
export function resolveEffectiveRenderModeParity(opts: {
  explicitRenderMode?: '2d' | 'volumetric_25d';
  shotRenderMode?: '2d' | 'volumetric_25d';
  docRenderMode?: '2d' | 'volumetric_25d';
  blueprintConfigRenderMode?: '2d' | 'volumetric_25d';
  savedRenderMode?: '2d' | 'volumetric_25d';
}): '2d' | 'volumetric_25d' {
  const pick =
    opts.explicitRenderMode ??
    opts.shotRenderMode ??
    opts.docRenderMode ??
    opts.blueprintConfigRenderMode ??
    opts.savedRenderMode;
  return pick === 'volumetric_25d' ? 'volumetric_25d' : '2d';
}

/**
 * Shared glow-intensity resolution helper guaranteeing 1:1 glow clamping across preview & export.
 */
export function resolveEffectiveGlowIntensityParity(opts: {
  shotLightingGlowIntensity?: number;
  overrideGlowIntensity?: number;
  cinemaStyleGlowIntensity?: number;
  fallbackGlowIntensity?: number;
}): number {
  const raw =
    (typeof opts.shotLightingGlowIntensity === 'number' && Number.isFinite(opts.shotLightingGlowIntensity)
      ? opts.shotLightingGlowIntensity
      : undefined) ??
    (typeof opts.overrideGlowIntensity === 'number' && Number.isFinite(opts.overrideGlowIntensity)
      ? opts.overrideGlowIntensity
      : undefined) ??
    (typeof opts.cinemaStyleGlowIntensity === 'number' && Number.isFinite(opts.cinemaStyleGlowIntensity)
      ? opts.cinemaStyleGlowIntensity
      : undefined) ??
    opts.fallbackGlowIntensity ??
    0.88;
  return Math.max(0.2, Math.min(2.0, Number.isFinite(raw) ? raw : 0.88));
}

function parseColorStringToHex6(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  if (!s || /^(none|transparent)$/i.test(s)) return undefined;
  const h6 = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(s);
  if (h6) {
    if (s.length === 9 && s.slice(7, 9).toLowerCase() === '00') return undefined;
    return `#${h6[1].toUpperCase()}`;
  }
  const h3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])([0-9a-f])?$/i.exec(s);
  if (h3) {
    if (h3[4] && h3[4].toLowerCase() === '0') return undefined;
    return `#${h3[1]}${h3[1]}${h3[2]}${h3[2]}${h3[3]}${h3[3]}`.toUpperCase();
  }
  const rgbMatch = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s);
  if (rgbMatch) {
    if (rgbMatch[4] !== undefined && Number(rgbMatch[4]) <= 0.01) return undefined;
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, Math.round(Number(n) || 0)))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return undefined;
}

/**
 * Extracts a representative 6-digit `#RRGGBB` color from a shape's solid `fill` or `fillGradient`/`gradient` stops
 * so `volumetric_25d` rim highlights can accentuate gradient-filled props and architecture without replacing
 * their authored `fillGradient`.
 */
export function extractShapeGradientBaseHex(shape: {
  fill?: unknown;
  fillGradient?: unknown;
  gradient?: unknown;
}): string | undefined {
  const direct = parseColorStringToHex6(shape.fill);
  if (direct) return direct;
  const gradCandidates = [
    shape.fillGradient,
    shape.gradient,
    shape.fill && typeof shape.fill === 'object' ? shape.fill : undefined,
  ];
  for (const g of gradCandidates) {
    if (!g || typeof g !== 'object') continue;
    const stops = (g as { stops?: Array<{ color?: unknown }> }).stops;
    if (!Array.isArray(stops)) continue;
    for (let i = 0; i < stops.length; i++) {
      const hex = parseColorStringToHex6(stops[i]?.color);
      if (hex) return hex;
    }
  }
  return undefined;
}

/**
 * Returns `true` when `partRole` identifies an articulated character body/face limb part
 * (so additive faceless prop/architecture rim highlights never alter character rig shading).
 */
export function isCharacterBodyOrFacePartRole(partRole?: string): boolean {
  if (!partRole) return false;
  const role = partRole.trim().toLowerCase();
  if (!role) return false;
  return /^(?:head|torso|body|neck|chest|waist|hips|pelvis|face|eyes|eyebrows|nose|mouth|jaw|chin|ear|cheek|snout|hair|front_hair|back_hair|left_.*|right_.*|upper_arm|forearm|hand|thigh|shin|foot|shoulder|elbow|wrist|knee|ankle|wing|tail|horn|beak)$/i.test(
    role,
  );
}

/**
 * Detects polygon light-ray / sun-beam / volumetric-shaft shapes in `backgroundShapes[]` / `props[]`
 * so the renderer feathers their edges smoothly instead of drawing hard-edged triangles/quads.
 */
export function shouldFeatherRayPolygonShape(params: {
  shapeKind?: string;
  id?: string;
  name?: string;
  partRole?: string;
  hasStroke?: boolean;
  blendMode?: string;
  opacity?: number;
  hasTranslucentGradient?: boolean;
}): boolean {
  if (params.shapeKind !== 'polygon' || params.hasStroke) return false;
  const ident = `${params.id || ''} ${params.name || ''} ${params.partRole || ''}`.trim();
  if (!ident) return false;
  if (!/(?:light_?ray|sun_?ray|god_?ray|moon_?ray|light_?beam|sun_?beam|light_?shaft|sun_?light|moon_?light|\bray\b|\bbeam\b|\bshaft\b)/i.test(ident)) {
    return false;
  }
  if (/(?:shadow|shade|umbra|silhouette|pillar|building|wall|roof|floor|stairs|mountain|hill|rock|tree|body|torso|head|arm|leg|hand|foot)/i.test(ident)) {
    return false;
  }
  const blend = (params.blendMode || '').trim().toLowerCase();
  const op = typeof params.opacity === 'number' && Number.isFinite(params.opacity) ? params.opacity : 1;
  return blend === 'screen' || blend === 'lighter' || op < 0.72 || Boolean(params.hasTranslucentGradient);
}

