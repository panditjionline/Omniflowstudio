/**
 * Lightweight, zero-dependency Canvas 2D helpers for Phase 3:
 * 1) Sprite-sheet atlas frame resolution & blitting (`ctx.drawImage` 9-arg source rect slicing)
 * 2) 60 FPS perspective road renderer (8–14 depth-bucketed flat quads, zero shadowBlur, zero per-frame gradients)
 *    and `projectRoadPoint(z, laneOffset, ...)` helper for roadside prop sorting/projection.
 */

export interface SpriteSheetRuntimeConfig {
  src?: string;
  cols: number;
  rows: number;
  frameCount?: number;
  fps?: number;
  loop?: boolean;
  pingPong?: boolean;
  startFrame?: number;
  endFrame?: number;
  useGlobalTime?: boolean;
  flipX?: boolean;
}

export interface SpriteSheetFrameRect {
  frameIndex: number;
  col: number;
  row: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  flipX: boolean;
}

export interface PerspectiveRoadConfig {
  /** Horizon vertical position (0..1 normalized OR 0..100 percent, default 0.48) */
  horizonY?: number;
  /** Road width at bottom of viewport (0..2.5 fraction of width OR 0..250 percent, default 1.25) */
  roadWidthBottom?: number;
  /** Road width at horizon (0..1.0 fraction of width OR 0..100 percent, default 0.10) */
  roadWidthTop?: number;
  /** Number of lanes (1..8, default 2) */
  lanes?: number;
  /** Scroll speed multiplier (cycles/sec, default 1.0; negative reverses) */
  speed?: number;
  /** Horizontal road curvature offset (-2..2, default 0) */
  curve?: number;
  /** Base asphalt hex/CSS color (default '#1F2937') */
  asphaltColor?: string;
  /** Lane stripe / edge marking color (default '#F8FAFC') */
  stripeColor?: string;
  /** Shoulder / kerb band color (default '#6B7280') */
  shoulderColor?: string;
  /** Use global video clock instead of shot-local clock so scrolling stays seamless across cuts (default true) */
  useGlobalTime?: boolean;
  /** Depth-bucketed flat quad segment count (clamped strictly to 8..14 for 60 FPS mobile export) */
  segments?: number;
}

export interface ProjectedRoadPoint {
  x: number;
  y: number;
  centerX: number;
  halfWidth: number;
  /** Perspective scale factor (0.05..1.0) suitable for scaling roadside props/trees/lamps */
  scale: number;
  /** Clamped input depth (0 = horizon, 1 = bottom camera edge) */
  z: number;
  /** Non-linear perspective factor mapped into screen Y and road width */
  p: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeFraction(raw: number | undefined, fallback: number, maxFraction: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  if (raw > maxFraction) {
    return clamp(raw / 100, 0, maxFraction);
  }
  return clamp(raw, 0, maxFraction);
}

/**
 * Pure, deterministic sprite-sheet atlas frame calculator.
 * Always clamps source rectangle safely inside `[0..imgWidth] x [0..imgHeight]`.
 */
export function resolveSpriteSheetFrame(
  sheet: SpriteSheetRuntimeConfig,
  imgWidth: number,
  imgHeight: number,
  elapsedSec: number,
): SpriteSheetFrameRect {
  const cols = Math.max(1, Math.min(64, Math.floor(Number.isFinite(sheet.cols) ? sheet.cols : 1)));
  const rows = Math.max(1, Math.min(64, Math.floor(Number.isFinite(sheet.rows) ? sheet.rows : 1)));
  const totalCells = cols * rows;
  const maxFrames =
    typeof sheet.frameCount === 'number' && Number.isFinite(sheet.frameCount) && sheet.frameCount >= 1
      ? clamp(Math.floor(sheet.frameCount), 1, totalCells)
      : totalCells;

  const rawStart =
    typeof sheet.startFrame === 'number' && Number.isFinite(sheet.startFrame)
      ? Math.floor(sheet.startFrame)
      : 0;
  const rawEnd =
    typeof sheet.endFrame === 'number' && Number.isFinite(sheet.endFrame)
      ? Math.floor(sheet.endFrame)
      : maxFrames - 1;

  const startFrame = clamp(Math.min(rawStart, rawEnd), 0, maxFrames - 1);
  const endFrame = clamp(Math.max(rawStart, rawEnd), startFrame, maxFrames - 1);
  const rangeLen = endFrame - startFrame + 1;

  const fps =
    typeof sheet.fps === 'number' && Number.isFinite(sheet.fps) && sheet.fps > 0
      ? clamp(sheet.fps, 0.1, 120)
      : 12;
  const loop = sheet.loop !== false;
  const pingPong = sheet.pingPong === true;
  const safeTime = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
  const step = Math.floor(safeTime * fps);

  let localIdx = 0;
  if (rangeLen <= 1) {
    localIdx = 0;
  } else if (pingPong) {
    const cycle = (rangeLen - 1) * 2;
    if (loop) {
      const m = ((step % cycle) + cycle) % cycle;
      localIdx = m < rangeLen ? m : cycle - m;
    } else if (step >= cycle) {
      localIdx = 0;
    } else {
      localIdx = step < rangeLen ? step : cycle - step;
    }
  } else if (loop) {
    localIdx = ((step % rangeLen) + rangeLen) % rangeLen;
  } else {
    localIdx = clamp(step, 0, rangeLen - 1);
  }

  const frameIndex = clamp(startFrame + localIdx, 0, totalCells - 1);
  const col = frameIndex % cols;
  const row = Math.floor(frameIndex / cols);

  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const cellW = safeW / cols;
  const cellH = safeH / rows;
  const sx = Math.floor(col * cellW);
  const sy = Math.floor(row * cellH);
  const sw = Math.max(1, Math.min(safeW - sx, Math.floor(cellW)));
  const sh = Math.max(1, Math.min(safeH - sy, Math.floor(cellH)));

  return {
    frameIndex,
    col,
    row,
    sx,
    sy,
    sw,
    sh,
    flipX: sheet.flipX === true,
  };
}

/**
 * Slices and blits the active sprite-sheet frame using 9-arg `ctx.drawImage`.
 * Works seamlessly with both `ImageBitmap` and `HTMLImageElement` from the Phase 1 LRU cache.
 */
export function drawSpriteSheetFrame(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  sheet: SpriteSheetRuntimeConfig,
  imgWidth: number,
  imgHeight: number,
  elapsedSec: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): SpriteSheetFrameRect {
  const frame = resolveSpriteSheetFrame(sheet, imgWidth, imgHeight, elapsedSec);
  if (frame.flipX) {
    ctx.save();
    ctx.translate(dx + dw * 0.5, dy + dh * 0.5);
    ctx.scale(-1, 1);
    ctx.drawImage(img, frame.sx, frame.sy, frame.sw, frame.sh, -dw * 0.5, -dh * 0.5, dw, dh);
    ctx.restore();
  } else {
    ctx.drawImage(img, frame.sx, frame.sy, frame.sw, frame.sh, dx, dy, dw, dh);
  }
  return frame;
}

/**
 * Adjusts a 6-digit hex color's brightness for alternating flat road depth bands.
 * Zero allocations beyond a short string; falls back cleanly for non-hex CSS colors.
 */
function shiftHexBrightness(hex: string | undefined, delta: number, fallback: string): string {
  const src = (hex || fallback).trim();
  const m = src.match(/^#([0-9a-f]{6})$/i);
  if (!m) return src || fallback;
  const num = parseInt(m[1], 16);
  const r = clamp(((num >> 16) & 255) + delta, 0, 255);
  const g = clamp(((num >> 8) & 255) + delta, 0, 255);
  const b = clamp((num & 255) + delta, 0, 255);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/**
 * Projects a road coordinate `(z, laneOffset)` into 2D viewport coordinates.
 * - `z`: `0` at horizon (far) -> `1` at bottom of viewport (near camera)
 * - `laneOffset`: `0` center, `-1` left asphalt edge, `+1` right asphalt edge, `<-1`/`>+1` shoulders & roadside props
 */
export function projectRoadPoint(
  z: number,
  laneOffset: number,
  config: PerspectiveRoadConfig,
  width: number,
  height: number,
  cameraOffset?: { horizonShiftPx?: number; orbitDeg?: number },
): ProjectedRoadPoint {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const cz = clamp(Number.isFinite(z) ? z : 0, 0, 1);
  const horizonFrac = normalizeFraction(config.horizonY, 0.48, 0.95);
  const roadBottomFrac = normalizeFraction(config.roadWidthBottom, 1.25, 2.5);
  const roadTopFrac = normalizeFraction(config.roadWidthTop, 0.1, 1.0);
  const curve = clamp(typeof config.curve === 'number' && Number.isFinite(config.curve) ? config.curve : 0, -2, 2);

  // Non-linear perspective curve compresses distant horizon bands naturally while anchoring z=0..1 cleanly
  const p = Math.pow(cz, 1.65);
  const horizonShiftPx =
    cameraOffset && typeof cameraOffset.horizonShiftPx === 'number' && Number.isFinite(cameraOffset.horizonShiftPx)
      ? clamp(cameraOffset.horizonShiftPx, -safeH * 0.25, safeH * 0.25)
      : 0;
  const orbitDeg =
    cameraOffset && typeof cameraOffset.orbitDeg === 'number' && Number.isFinite(cameraOffset.orbitDeg)
      ? cameraOffset.orbitDeg
      : 0;
  const horizonYpx = horizonFrac * safeH + horizonShiftPx;
  const y = horizonYpx + (safeH - horizonYpx) * p;
  const widthBottomPx = roadBottomFrac * safeW;
  const widthTopPx = roadTopFrac * safeW;
  const halfWidth = (widthTopPx + (widthBottomPx - widthTopPx) * p) * 0.5;
  const invP = 1 - p;
  const orbitShiftPx = orbitDeg !== 0 ? Math.sin((orbitDeg * Math.PI) / 180) * invP * safeW * 0.22 : 0;
  const curveOffset = curve * invP * invP * safeW * 0.35;
  const centerX = safeW * 0.5 + curveOffset + orbitShiftPx;
  const x = centerX + laneOffset * halfWidth;

  return {
    x,
    y,
    centerX,
    halfWidth,
    scale: Math.max(0.05, p),
    z: cz,
    p,
  };
}

function fillFlatQuad(
  ctx: CanvasRenderingContext2D,
  x0L: number,
  y0L: number,
  x0R: number,
  y0R: number,
  x1R: number,
  y1R: number,
  x1L: number,
  y1L: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x0L, y0L);
  ctx.lineTo(x0R, y0R);
  ctx.lineTo(x1R, y1R);
  ctx.lineTo(x1L, y1L);
  ctx.closePath();
  ctx.fill();
}

/**
 * Mobile-first 60 FPS perspective road renderer using strictly 8–14 depth-bucketed flat quads.
 * Guarantees ZERO `shadowBlur`, ZERO per-frame gradient allocations, and ZERO `ctx.filter`.
 */
export function drawPerspectiveRoad(
  ctx: CanvasRenderingContext2D,
  config: PerspectiveRoadConfig,
  width: number,
  height: number,
  elapsedSec: number,
  cameraOffset?: { horizonShiftPx?: number; orbitDeg?: number },
): { segments: number } {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const segments = clamp(
    Math.round(typeof config.segments === 'number' && Number.isFinite(config.segments) ? config.segments : 12),
    8,
    14,
  );
  const lanes = clamp(
    Math.round(typeof config.lanes === 'number' && Number.isFinite(config.lanes) ? config.lanes : 2),
    1,
    8,
  );
  const speed = typeof config.speed === 'number' && Number.isFinite(config.speed) ? config.speed : 1.0;
  const baseAsphalt = config.asphaltColor || '#1F2937';
  const altAsphalt = shiftHexBrightness(baseAsphalt, 10, '#293548');
  const stripeColor = config.stripeColor || '#F8FAFC';
  const baseShoulder = config.shoulderColor || '#6B7280';
  const altShoulder = shiftHexBrightness(baseShoulder, -18, '#4B5563');

  const safeTime = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const scrollPhase = ((safeTime * speed) % 1 + 1) % 1;
  const shoulderRatio = 0.14;
  const edgeStripeRatio = 0.045;
  const laneDashRatio = 0.022;

  ctx.save();
  for (let i = 0; i < segments; i++) {
    // Shift depth bands continuously toward camera (`z` increases 0 -> 1)
    const rawZ0 = i / segments;
    const rawZ1 = (i + 1) / segments;
    const z0 = rawZ0;
    const z1 = rawZ1;

    const pFarL = projectRoadPoint(z0, -1, config, safeW, safeH, cameraOffset);
    const pFarR = projectRoadPoint(z0, 1, config, safeW, safeH, cameraOffset);
    const pNearL = projectRoadPoint(z1, -1, config, safeW, safeH, cameraOffset);
    const pNearR = projectRoadPoint(z1, 1, config, safeW, safeH, cameraOffset);

    // Band parity scrolls smoothly through depth buckets so stripes & shoulders move toward viewer
    const depthSlot = (i - Math.floor(scrollPhase * segments) + segments * 4) % 2;
    const isAltBand = depthSlot === 1;

    // 1. Left & right alternating flat shoulder quads
    const shFarW = pFarR.halfWidth * shoulderRatio;
    const shNearW = pNearR.halfWidth * shoulderRatio;
    const shCol = isAltBand ? altShoulder : baseShoulder;
    fillFlatQuad(
      ctx,
      pFarL.x - shFarW,
      pFarL.y,
      pFarL.x + 1,
      pFarL.y,
      pNearL.x + 1,
      pNearL.y + 0.5,
      pNearL.x - shNearW,
      pNearL.y + 0.5,
      shCol,
    );
    fillFlatQuad(
      ctx,
      pFarR.x - 1,
      pFarR.y,
      pFarR.x + shFarW,
      pFarR.y,
      pNearR.x + shNearW,
      pNearR.y + 0.5,
      pNearR.x - 1,
      pNearR.y + 0.5,
      shCol,
    );

    // 2. Main flat asphalt quad (slight 0.5px overlap prevents sub-pixel hairline seams on mobile DPR)
    fillFlatQuad(
      ctx,
      pFarL.x,
      pFarL.y,
      pFarR.x,
      pFarR.y,
      pNearR.x,
      pNearR.y + 0.5,
      pNearL.x,
      pNearL.y + 0.5,
      isAltBand ? altAsphalt : baseAsphalt,
    );

    // 3. Crisp continuous outer edge lines
    const edgeFarW = Math.max(1, pFarR.halfWidth * edgeStripeRatio);
    const edgeNearW = Math.max(1.5, pNearR.halfWidth * edgeStripeRatio);
    fillFlatQuad(
      ctx,
      pFarL.x,
      pFarL.y,
      pFarL.x + edgeFarW,
      pFarL.y,
      pNearL.x + edgeNearW,
      pNearL.y + 0.5,
      pNearL.x,
      pNearL.y + 0.5,
      stripeColor,
    );
    fillFlatQuad(
      ctx,
      pFarR.x - edgeFarW,
      pFarR.y,
      pFarR.x,
      pFarR.y,
      pNearR.x,
      pNearR.y + 0.5,
      pNearR.x - edgeNearW,
      pNearR.y + 0.5,
      stripeColor,
    );

    // 4. Scrolling dashed interior lane dividers (for lanes >= 2)
    if (lanes >= 2 && isAltBand) {
      const dashFarHalf = Math.max(0.75, pFarR.halfWidth * laneDashRatio);
      const dashNearHalf = Math.max(1.25, pNearR.halfWidth * laneDashRatio);
      for (let li = 1; li < lanes; li++) {
        const laneOffset = -1 + (li / lanes) * 2;
        const farCx = pFarL.centerX + laneOffset * pFarL.halfWidth;
        const nearCx = pNearL.centerX + laneOffset * pNearL.halfWidth;
        fillFlatQuad(
          ctx,
          farCx - dashFarHalf,
          pFarL.y,
          farCx + dashFarHalf,
          pFarL.y,
          nearCx + dashNearHalf,
          pNearL.y + 0.5,
          nearCx - dashNearHalf,
          pNearL.y + 0.5,
          stripeColor,
        );
      }
    }
  }
  ctx.restore();
  return { segments };
}
