import { withAlpha, type ResolvedLightDirectionVector, type ThreePointLightingSpec } from './blueprintCinematicFx';
import type { BlueprintBackgroundId, BlueprintShotSpec } from './mp4DirectorService';

export type GenreLightingMoodKey =
  | 'sacred_warm'
  | 'noir_cool'
  | 'neon_cyber'
  | 'daylight_soft'
  | 'dramatic_rim'
  | 'flat_studio';

export interface LightingMoodPresetDef {
  keyColor: string;
  keyOpacity: number;
  midColor: string;
  midOpacity: number;
  hazeColor: string;
  hazeOpacity: number;
  rimColor: string;
  angleOffsetX: number;
  angleOffsetY: number;
  scaleX: number;
  scaleY: number;
  vignetteOpacity: number;
  skipBeam: boolean;
}

export const LIGHTING_MOOD_PRESETS: Record<GenreLightingMoodKey, LightingMoodPresetDef> = {
  sacred_warm: {
    keyColor: '#FDE68A',
    keyOpacity: 0.16,
    midColor: '#F59E0B',
    midOpacity: 0.065,
    hazeColor: '#FCD34D',
    hazeOpacity: 0.15,
    rimColor: '#FBBF24',
    angleOffsetX: 0.5,
    angleOffsetY: 0.16,
    scaleX: 0.72,
    scaleY: 0.34,
    vignetteOpacity: 0.26,
    skipBeam: false,
  },
  noir_cool: {
    keyColor: '#93C5FD',
    keyOpacity: 0.13,
    midColor: '#1E3A8A',
    midOpacity: 0.065,
    hazeColor: '#38BDF8',
    hazeOpacity: 0.11,
    rimColor: '#60A5FA',
    angleOffsetX: 0.18,
    angleOffsetY: 0.32,
    scaleX: 0.58,
    scaleY: 0.24,
    vignetteOpacity: 0.36,
    skipBeam: false,
  },
  neon_cyber: {
    keyColor: '#22D3EE',
    keyOpacity: 0.14,
    midColor: '#E879F9',
    midOpacity: 0.06,
    hazeColor: '#38BDF8',
    hazeOpacity: 0.13,
    rimColor: '#22D3EE',
    angleOffsetX: 0.82,
    angleOffsetY: 0.28,
    scaleX: 0.64,
    scaleY: 0.28,
    vignetteOpacity: 0.30,
    skipBeam: false,
  },
  daylight_soft: {
    keyColor: '#FFFBEB',
    keyOpacity: 0.13,
    midColor: '#FEF3C7',
    midOpacity: 0.05,
    hazeColor: '#FFF7ED',
    hazeOpacity: 0.19,
    rimColor: '#FDE68A',
    angleOffsetX: 0.34,
    angleOffsetY: 0.24,
    scaleX: 0.68,
    scaleY: 0.3,
    vignetteOpacity: 0.14,
    skipBeam: false,
  },
  dramatic_rim: {
    keyColor: '#FFF7ED',
    keyOpacity: 0.15,
    midColor: '#FB923C',
    midOpacity: 0.055,
    hazeColor: '#F97316',
    hazeOpacity: 0.12,
    rimColor: '#FDBA74',
    angleOffsetX: 0.76,
    angleOffsetY: 0.18,
    scaleX: 0.54,
    scaleY: 0.22,
    vignetteOpacity: 0.36,
    skipBeam: false,
  },
  flat_studio: {
    keyColor: '#FFFFFF',
    keyOpacity: 0.05,
    midColor: '#E2E8F0',
    midOpacity: 0.025,
    hazeColor: '#F8FAFC',
    hazeOpacity: 0.06,
    rimColor: '#E2E8F0',
    angleOffsetX: 0.5,
    angleOffsetY: 0.2,
    scaleX: 0.5,
    scaleY: 0.25,
    vignetteOpacity: 0.08,
    skipBeam: true,
  },
};

export const HERO_CEL_PROP_KINDS = new Set<string>([
  'bike',
  'motorcycle',
  'scooter',
  'bicycle',
  'car',
  'suv',
  'truck',
  'van',
  'bus',
  'chariot',
  'rath',
  'cart',
  'wallet',
  'purse',
  'phone',
  'smartphone',
  'laptop',
  'tablet',
  'trophy',
  'cup',
  'crown',
  'sword',
  'shield',
  'trishul',
  'mace',
  'axe',
  'bow',
  'bag',
  'briefcase',
  'gift_box',
  'box',
  'chest',
  'treasure',
  'book',
  'scroll',
  'pot',
  'kalash',
  'bell',
  'drum',
  'camera',
  'mic',
  'helmet',
]);

export function isHeroCelShadedPropKind(kind: unknown): boolean {
  if (typeof kind !== 'string' || !kind) return false;
  return HERO_CEL_PROP_KINDS.has(kind.trim().toLowerCase());
}

const MOOD_SLUG_SEP_RE = /[\s-]+/g;

const lightingMoodGradientCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<string, CanvasGradient>
>();

const MAX_MOOD_GRAD_CACHE_PER_CTX = 48;

export function getCachedMoodRadialBeamGradient(
  ctx: CanvasRenderingContext2D,
  moodKey: GenreLightingMoodKey,
  preset: LightingMoodPresetDef,
): CanvasGradient {
  let ctxCache = lightingMoodGradientCache.get(ctx);
  if (!ctxCache) {
    ctxCache = new Map<string, CanvasGradient>();
    lightingMoodGradientCache.set(ctx, ctxCache);
  }
  const cacheKey = `beam:${moodKey}`;
  const existing = ctxCache.get(cacheKey);
  if (existing) return existing;
  const g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
  g.addColorStop(0, withAlpha(preset.keyColor, preset.keyOpacity));
  g.addColorStop(0.55, withAlpha(preset.midColor, preset.midOpacity));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  if (ctxCache.size >= MAX_MOOD_GRAD_CACHE_PER_CTX) {
    const firstKey = ctxCache.keys().next().value;
    if (firstKey) ctxCache.delete(firstKey);
  }
  ctxCache.set(cacheKey, g);
  return g;
}

export function getCachedMoodLinearGradient(
  ctx: CanvasRenderingContext2D,
  cacheKey: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: ReadonlyArray<[number, string]>,
): CanvasGradient {
  let ctxCache = lightingMoodGradientCache.get(ctx);
  if (!ctxCache) {
    ctxCache = new Map<string, CanvasGradient>();
    lightingMoodGradientCache.set(ctx, ctxCache);
  }
  const existing = ctxCache.get(cacheKey);
  if (existing) return existing;
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i++) {
    g.addColorStop(stops[i][0], stops[i][1]);
  }
  if (ctxCache.size >= MAX_MOOD_GRAD_CACHE_PER_CTX) {
    const firstKey = ctxCache.keys().next().value;
    if (firstKey) ctxCache.delete(firstKey);
  }
  ctxCache.set(cacheKey, g);
  return g;
}

/**
 * Per-context cached unit radial gradient (`(0,0,r0) -> (0,0,1)`) for zero-alloc 60fps
 * subject auras, light pools, and soft radial depth separation on mobile MP4 exports.
 */
export function getCachedUnitRadialGradient(
  ctx: CanvasRenderingContext2D,
  cacheKey: string,
  innerRadiusRatio: number,
  stops: ReadonlyArray<[number, string]>,
): CanvasGradient {
  let ctxCache = lightingMoodGradientCache.get(ctx);
  if (!ctxCache) {
    ctxCache = new Map<string, CanvasGradient>();
    lightingMoodGradientCache.set(ctx, ctxCache);
  }
  const existing = ctxCache.get(cacheKey);
  if (existing) {
    ctxCache.delete(cacheKey);
    ctxCache.set(cacheKey, existing);
    return existing;
  }
  const r0 = Math.max(0, Math.min(0.9, innerRadiusRatio));
  const g = ctx.createRadialGradient(0, 0, r0, 0, 0, 1);
  for (let i = 0; i < stops.length; i++) {
    g.addColorStop(stops[i][0], stops[i][1]);
  }
  if (ctxCache.size >= MAX_MOOD_GRAD_CACHE_PER_CTX) {
    const firstKey = ctxCache.keys().next().value;
    if (firstKey) ctxCache.delete(firstKey);
  }
  ctxCache.set(cacheKey, g);
  return g;
}

/**
 * Subtle subject-centered volumetric radial aura drawn behind a hero character or prop
 * to separate it cleanly from busy or dark backgrounds. Zero `ctx.filter`, zero strokes,
 * reuses cached unit radial gradients across frames.
 */
export function drawSubjectRadialAura(
  ctx: CanvasRenderingContext2D,
  opts: {
    cx: number;
    cy: number;
    radiusX: number;
    radiusY: number;
    color: string;
    intensity?: number;
  },
): void {
  const { cx, cy, radiusX, radiusY, color, intensity = 0.16 } = opts;
  if (radiusX <= 4 || radiusY <= 4) return;
  const safeHex = normalizeToHex6(color, '#FDE68A');
  const peak = Math.max(0, Math.min(0.24, Math.round(intensity * 50) / 50));
  if (peak <= 0.01) return;

  const grad = getCachedUnitRadialGradient(
    ctx,
    `aura:${safeHex}:${peak.toFixed(2)}`,
    0.06,
    [
      [0, withAlpha(safeHex, peak)],
      [0.52, withAlpha(safeHex, peak * 0.36)],
      [1, 'rgba(0,0,0,0)'],
    ],
  );
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.translate(cx, cy);
  ctx.scale(radiusX, radiusY);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function resolveGenreLightingMoodPreset(
  shot: Pick<BlueprintShotSpec, 'lightingMood' | 'sceneType'>,
  bg: BlueprintBackgroundId,
  isDaylight: boolean,
): { moodKey: GenreLightingMoodKey; preset: LightingMoodPresetDef } {
  const raw = String(shot.lightingMood || '')
    .trim()
    .toLowerCase()
    .replace(MOOD_SLUG_SEP_RE, '_');
  const bgKey = String(bg || '').trim().toLowerCase();
  const sceneTypeKey = String(shot.sceneType || '').trim().toLowerCase();
  let moodKey: GenreLightingMoodKey;
  if (raw === 'divine_glow' || raw === 'sacred_warm' || raw === 'golden_hour' || raw === 'warm') {
    moodKey = 'sacred_warm';
  } else if (raw === 'dramatic_night' || raw === 'noir_cool' || raw === 'noir' || raw === 'night') {
    moodKey = 'noir_cool';
  } else if (raw === 'neon' || raw === 'neon_cyber' || raw === 'cyber') {
    moodKey = 'neon_cyber';
  } else if (raw === 'daylight' || raw === 'daylight_soft') {
    moodKey = 'daylight_soft';
  } else if (raw === 'dramatic_rim' || raw === 'cinematic_rim') {
    moodKey = 'dramatic_rim';
  } else if (raw === 'flat_studio' || raw === 'studio' || raw === 'flat') {
    moodKey = 'flat_studio';
  } else if (
    bgKey === 'temple' ||
    bgKey === 'cosmos' ||
    bgKey === 'sunrise_peak' ||
    sceneTypeKey.includes('vedic') ||
    sceneTypeKey.includes('jyotish') ||
    sceneTypeKey.includes('kundali')
  ) {
    moodKey = 'sacred_warm';
  } else if (
    bgKey === 'abstract_glow' ||
    sceneTypeKey.includes('tech') ||
    sceneTypeKey.includes('gaming') ||
    sceneTypeKey.includes('cyber')
  ) {
    moodKey = 'neon_cyber';
  } else if (
    !isDaylight &&
    (bgKey === 'modern_office' || bgKey === 'office' || bgKey === 'study_room')
  ) {
    moodKey = 'noir_cool';
  } else if (bg === 'minimal_studio' || bg === 'blank_canvas') {
    moodKey = 'flat_studio';
  } else if (isDaylight) {
    moodKey = 'daylight_soft';
  } else {
    moodKey = 'dramatic_rim';
  }
  return { moodKey, preset: LIGHTING_MOOD_PRESETS[moodKey] };
}

export interface PracticalSceneLight {
  kind: 'lamp' | 'window';
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
  isWarm: boolean;
}

const META_SEP_RE = /[_-]+/g;
const LAMP_NAME_RE = /\b(lamp|bulb|pendant|chandelier|lantern|diya|torch|candle|sconce|ceiling\s*light|tube\s*light|fixture|light\s*bulb)\b/i;
const WINDOW_NAME_RE = /\b(window|khidki|moon|sky\s*pane|glass\s*pane|balcony)\b/i;
const IGNORE_LIGHT_RE = /\b(beam|shaft|shadow|curtain|drape|mullion|sill|frame)\b/i;
const HEX6_PARSE_RE = /^#([0-9a-f]{6})$/i;

function isWarmLightHex(hex: string): boolean {
  const m = HEX6_PARSE_RE.exec(hex.trim());
  if (!m) return true;
  const r = parseInt(m[1].slice(0, 2), 16);
  const b = parseInt(m[1].slice(4, 6), 16);
  return r >= b + 24;
}

function normalizeToHex6(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase();
  }
  if (/^#[0-9a-f]{8}$/i.test(s)) return s.slice(0, 7).toUpperCase();
  return fallback;
}

/**
 * Lightweight shot-level practical emitter scanner (runs once per shot/cache bake).
 * Detects real ceiling lamps (warm) and windows/moonlight panes (cool/daylight)
 * from `shot.backgroundShapes[]` or built-in room geometry.
 */
export function extractPracticalSceneLights(
  shot: Pick<BlueprintShotSpec, 'backgroundShapes' | 'lightingMood'>,
  bg: BlueprintBackgroundId,
  width: number,
  height: number,
  isDaylight: boolean,
): PracticalSceneLight[] {
  const out: PracticalSceneLight[] = [];
  const shapes = shot.backgroundShapes;
  const minDim = Math.max(100, Math.min(width, height));

  if (Array.isArray(shapes) && shapes.length > 0) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxDim = 0;
    for (let i = 0; i < shapes.length; i++) {
      const sh = shapes[i];
      if (!sh || typeof sh.x !== 'number' || typeof sh.y !== 'number') continue;
      if (sh.x < minX) minX = sh.x;
      if (sh.x > maxX) maxX = sh.x;
      if (sh.y < minY) minY = sh.y;
      if (sh.y > maxY) maxY = sh.y;
      maxDim = Math.max(maxDim, Math.abs(sh.w ?? 0), Math.abs(sh.h ?? 0), Math.abs(sh.r ?? 0));
    }
    const isNorm =
      minX >= -0.05 && minY >= -0.05 && maxX <= 1.25 && maxY <= 1.25 && maxDim <= 2.2;
    const isCentered =
      !isNorm && (minX < -2 || minY < -2 || (maxX <= 25 && maxY <= 25 && minX <= 2 && minY <= 2));
    const div = isCentered && Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY)) <= 54 ? 100 : 200;
    const toPxX = (v: number) =>
      isNorm ? v * width : isCentered ? width * 0.5 + (v * width) / div : (v * width) / 100;
    const toPxY = (v: number) =>
      isNorm ? v * height : isCentered ? height * 0.5 + (v * height) / div : (v * height) / 100;

    let lampCount = 0;
    let winCount = 0;
    for (let i = 0; i < shapes.length && out.length < 4; i++) {
      const sh = shapes[i];
      if (!sh || typeof sh.x !== 'number' || typeof sh.y !== 'number') continue;
      const rawMeta = `${sh.id || ''} ${(sh as { name?: string }).name || ''} ${(sh as { label?: string }).label || ''} ${sh.partRole || ''}`;
      const meta = rawMeta.replace(META_SEP_RE, ' ');
      if (IGNORE_LIGHT_RE.test(meta)) continue;
      const fillHex = normalizeToHex6(sh.fill, '');
      const isLamp =
        lampCount < 2 &&
        (LAMP_NAME_RE.test(meta) ||
          ((sh.kind === 'circle' || sh.type === 'circle' || sh.kind === 'ellipse' || sh.type === 'ellipse') &&
            toPxY(sh.y) <= height * 0.44 &&
            /^#(FDE|FBB|F59|FEF|FFF[0-9A-C])/i.test(fillHex)));
      const isWin = winCount < 2 && !isLamp && WINDOW_NAME_RE.test(meta);
      if (!isLamp && !isWin) continue;

      const lx = toPxX(sh.x);
      const ly = toPxY(sh.y);
      const color = isLamp
        ? fillHex && isWarmLightHex(fillHex)
          ? fillHex
          : '#FBBF24'
        : fillHex && !isWarmLightHex(fillHex)
          ? fillHex
          : isDaylight
            ? '#E0F2FE'
            : '#93C5FD';
      const isWarm = isLamp || isWarmLightHex(color);
      out.push({
        kind: isLamp ? 'lamp' : 'window',
        x: lx,
        y: ly,
        radius: isLamp ? minDim * 0.52 : minDim * 0.62,
        color,
        intensity: isLamp ? (isDaylight ? 0.16 : 0.30) : isDaylight ? 0.17 : 0.27,
        isWarm,
      });
      if (isLamp) lampCount++;
      else winCount++;
    }
  }

  if (out.length === 0) {
    if (bg === 'home_living') {
      out.push({
        kind: 'lamp',
        x: width * 0.2,
        y: height * 0.18,
        radius: minDim * 0.56,
        color: '#FBBF24',
        intensity: isDaylight ? 0.16 : 0.32,
        isWarm: true,
      });
      out.push({
        kind: 'window',
        x: width * 0.75,
        y: height * 0.28,
        radius: minDim * 0.66,
        color: isDaylight ? '#E0F2FE' : '#93C5FD',
        intensity: isDaylight ? 0.17 : 0.28,
        isWarm: false,
      });
    } else if (bg === 'study_room') {
      out.push({
        kind: 'lamp',
        x: width * 0.76,
        y: height * 0.44,
        radius: minDim * 0.48,
        color: '#F59E0B',
        intensity: isDaylight ? 0.16 : 0.30,
        isWarm: true,
      });
      out.push({
        kind: 'window',
        x: width * 0.25,
        y: height * 0.28,
        radius: minDim * 0.56,
        color: isDaylight ? '#E0F2FE' : '#93C5FD',
        intensity: isDaylight ? 0.16 : 0.26,
        isWarm: false,
      });
    } else if (bg === 'classroom') {
      out.push({
        kind: 'window',
        x: width * 0.81,
        y: height * 0.3,
        radius: minDim * 0.58,
        color: '#E0F2FE',
        intensity: 0.16,
        isWarm: false,
      });
    } else if (bg === 'office' || bg === 'modern_office') {
      out.push({
        kind: 'window',
        x: width * 0.5,
        y: height * 0.3,
        radius: minDim * 0.62,
        color: isDaylight ? '#FFFBEB' : '#93C5FD',
        intensity: isDaylight ? 0.13 : 0.18,
        isWarm: isDaylight,
      });
    }
  }
  return out;
}

/**
 * Draws soft feathered wall halos and floor bounce pools under practical lamps & windows.
 * Zero `ctx.filter`, zero `shadowBlur`, zero hard polygons — baked cleanly in static bg pass (0.0ms/frame).
 */
export function drawPracticalRoomLightPools(
  ctx: CanvasRenderingContext2D,
  lights: ReadonlyArray<PracticalSceneLight>,
  width: number,
  height: number,
  horizonY: number,
): void {
  if (!lights || lights.length === 0) return;
  const floorH = Math.max(40, height - horizonY);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    const safeColor = normalizeToHex6(l.color, '#FDE68A');
    const wallAlphaBucket = Math.round(Math.max(0, Math.min(0.6, l.intensity)) * 50) / 50;
    // 1) Soft emitter glow radiating cleanly to 0 on all edges (reuses cached unit gradient)
    const wallGrad = getCachedUnitRadialGradient(
      ctx,
      `poolW:${safeColor}:${wallAlphaBucket.toFixed(2)}`,
      0.04,
      [
        [0, withAlpha(safeColor, wallAlphaBucket)],
        [0.45, withAlpha(safeColor, wallAlphaBucket * 0.42)],
        [1, 'rgba(0,0,0,0)'],
      ],
    );
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.scale(l.radius, l.radius);
    ctx.fillStyle = wallGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 1b) Soft downward ambient wash connecting emitter smoothly to the room air/floor (zero hard polygon edges)
    const washCy = (l.y + horizonY) * 0.56;
    const washRx = l.kind === 'lamp' ? width * 0.30 : width * 0.34;
    const washRy = Math.max(48, Math.abs(horizonY - l.y) * 0.85);
    const washAlpha = Math.round(Math.max(0, Math.min(0.5, l.intensity * (l.kind === 'lamp' ? 0.46 : 0.40))) * 50) / 50;
    const washGrad = getCachedUnitRadialGradient(
      ctx,
      `poolWash:${safeColor}:${washAlpha.toFixed(2)}`,
      0.05,
      [
        [0, withAlpha(safeColor, washAlpha)],
        [0.6, withAlpha(safeColor, washAlpha * 0.28)],
        [1, 'rgba(0,0,0,0)'],
      ],
    );
    ctx.save();
    ctx.translate(l.x, washCy);
    ctx.scale(washRx, washRy);
    ctx.fillStyle = washGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2) Soft feathered floor bounce pool anchoring light onto the stage floor
    const poolRx = l.kind === 'lamp' ? width * 0.36 : width * 0.40;
    const poolRy = Math.max(24, floorH * (l.kind === 'lamp' ? 0.44 : 0.50));
    const poolY = horizonY + floorH * (l.kind === 'lamp' ? 0.34 : 0.4);
    const poolAlpha = Math.round(Math.max(0, Math.min(0.6, l.intensity * (l.kind === 'lamp' ? 0.92 : 0.84))) * 50) / 50;
    const poolGrad = getCachedUnitRadialGradient(
      ctx,
      `poolF:${safeColor}:${poolAlpha.toFixed(2)}`,
      0.06,
      [
        [0, withAlpha(safeColor, poolAlpha)],
        [0.55, withAlpha(safeColor, poolAlpha * 0.35)],
        [1, 'rgba(0,0,0,0)'],
      ],
    );
    ctx.save();
    ctx.translate(l.x, poolY);
    ctx.scale(poolRx, poolRy);
    ctx.fillStyle = poolGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Resolves per-character directional key + opposite warm/cool rim lighting from
 * actual scene practical lights (lamps & windows), with zero mutation of shared objects.
 */
export function resolveCharacterPracticalLighting(
  base: ThreePointLightingSpec,
  charX: number,
  charY: number,
  lights: ReadonlyArray<PracticalSceneLight>,
  width: number,
  height: number,
): ThreePointLightingSpec {
  if (!lights || lights.length === 0) return base;
  const normSpan = Math.max(120, Math.min(width, height));
  let bestPrimary: PracticalSceneLight | null = null;
  let bestPrimaryScore = -1;
  let bestOpposite: PracticalSceneLight | null = null;
  let bestOppositeScore = -1;

  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    const dist = Math.hypot(l.x - charX, l.y - charY);
    const score = l.intensity / (1 + Math.pow(dist / normSpan, 1.45));
    if (score > bestPrimaryScore) {
      bestPrimaryScore = score;
      bestPrimary = l;
    }
  }
  if (!bestPrimary) return base;

  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    if (l === bestPrimary) continue;
    const dist = Math.hypot(l.x - charX, l.y - charY);
    const contrastBoost = l.isWarm !== bestPrimary.isWarm ? 1.45 : 1.0;
    const score = (l.intensity * contrastBoost) / (1 + Math.pow(dist / normSpan, 1.45));
    if (score > bestOppositeScore) {
      bestOppositeScore = score;
      bestOpposite = l;
    }
  }

  const dx = bestPrimary.x - charX;
  const dy = bestPrimary.y - charY;
  const mag = Math.max(1, Math.hypot(dx, dy));
  const rawLx = dx / mag;
  const rawLy = dy / mag;
  // Bias slightly horizontal so side-lit sculpting reads clearly on cartoon faces/torsos
  const lx = Math.max(-0.92, Math.min(0.92, Math.abs(rawLx) < 0.2 ? (rawLx >= 0 ? 0.22 : -0.22) : rawLx));
  const ly = Math.max(-0.85, Math.min(-0.18, rawLy * 0.72 - 0.18));
  const len = Math.max(0.001, Math.hypot(lx, ly));
  const nlx = lx / len;
  const nly = ly / len;
  const lightDir: ResolvedLightDirectionVector = {
    angleDeg: (Math.atan2(nly, nlx) * 180) / Math.PI,
    lx: nlx,
    ly: nly,
    shadowSkewX: Math.max(-0.42, Math.min(0.42, -nlx * 0.34)),
    shadowOffsetXRatio: Math.max(-0.22, Math.min(0.22, -nlx * 0.18)),
    hasExplicit: true,
  };

  return {
    ...base,
    keyColor: normalizeToHex6(bestPrimary.color, base.keyColor),
    keyOpacity: Math.min(0.26, Math.max(base.keyOpacity, bestPrimary.isWarm ? 0.2 : 0.17)),
    rimColor: bestOpposite
      ? normalizeToHex6(bestOpposite.color, base.rimColor)
      : bestPrimary.isWarm
        ? '#93C5FD'
        : '#FDE68A',
    rimOpacity: Math.min(0.34, Math.max(base.rimOpacity, bestOpposite ? 0.28 : 0.22)),
    lightDir: base.lightDir.hasExplicit ? base.lightDir : lightDir,
  };
}
