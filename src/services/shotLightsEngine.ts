import type {
  BlueprintLightBlendMode,
  BlueprintLightKeyframe,
  BlueprintLightLayer,
  BlueprintLightType,
  BlueprintShotLightSpec,
  BlueprintCustomShape,
} from './mp4DirectorService';

export interface ShotLightAnchor {
  x: number;
  y: number;
  scale?: number;
  /** Exact canvas-px per local entity unit (e.g., propScale * prop.scale for customShapes props). */
  unitScalePx?: number;
}

export interface ResolvedShotLightState {
  id: string;
  type: BlueprintLightType;
  layer: BlueprintLightLayer;
  blendMode: BlueprintLightBlendMode;
  x: number;
  y: number;
  radiusPx: number;
  angleDeg: number;
  spreadDeg: number;
  opacity: number;
  color: string; // Strictly 6-digit #RRGGBB
}

const HEX6_RE = /^#([0-9a-f]{6})$/i;
const HEX3_RE = /^#([0-9a-f]{3})$/i;
const HEX8_RE = /^#([0-9a-f]{8})$/i;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function normalizeLightHex6(raw: unknown, fallback = '#FFD88A'): string {
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim();
  if (HEX6_RE.test(s)) return s.toUpperCase();
  const m3 = HEX3_RE.exec(s);
  if (m3) {
    const h = m3[1];
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toUpperCase();
  }
  const m8 = HEX8_RE.exec(s);
  if (m8) return `#${m8[1].slice(0, 6)}`.toUpperCase();
  return fallback;
}

function hex6ToRgb(hex: string): [number, number, number] {
  const clean = normalizeLightHex6(hex, '#FFD88A');
  return [
    parseInt(clean.slice(1, 3), 16),
    parseInt(clean.slice(3, 5), 16),
    parseInt(clean.slice(5, 7), 16),
  ];
}

function hex6ToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hex6ToRgb(hex);
  const a = clamp(alpha, 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

export function interpolateLightColorHex(fromHex: string, toHex: string, u: number): string {
  const t = clamp(u, 0, 1);
  if (t <= 0.0001) return normalizeLightHex6(fromHex);
  if (t >= 0.9999) return normalizeLightHex6(toHex);
  const [r1, g1, b1] = hex6ToRgb(fromHex);
  const [r2, g2, b2] = hex6ToRgb(toHex);
  const toH = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0').toUpperCase();
  return `#${toH(r1 + (r2 - r1) * t)}${toH(g1 + (g2 - g1) * t)}${toH(b1 + (b2 - b1) * t)}`;
}

function applyLightEasing(rawU: number, easing?: string): number {
  const u = clamp(rawU, 0, 1);
  const key = String(easing || 'ease_in_out').trim().toLowerCase().replace(/[\s-]+/g, '_');
  switch (key) {
    case 'linear':
      return u;
    case 'ease_in':
    case 'easein':
      return u * u;
    case 'ease_out':
    case 'easeout':
      return 1 - (1 - u) * (1 - u);
    case 'smoothstep':
      return u * u * (3 - 2 * u);
    case 'ease_in_out':
    case 'easeinout':
    default:
      return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  }
}

function inferLightCoordMode(light: BlueprintShotLightSpec): 'unit' | 'percent' {
  const vals: number[] = [];
  if (typeof light.x === 'number' && Number.isFinite(light.x)) vals.push(light.x);
  if (typeof light.y === 'number' && Number.isFinite(light.y)) vals.push(light.y);
  if (Array.isArray(light.keyframes)) {
    for (let i = 0; i < light.keyframes.length; i++) {
      const kf = light.keyframes[i];
      if (!kf) continue;
      if (typeof kf.x === 'number' && Number.isFinite(kf.x)) vals.push(kf.x);
      if (typeof kf.y === 'number' && Number.isFinite(kf.y)) vals.push(kf.y);
    }
  }
  if (vals.length === 0) return 'percent';
  for (let i = 0; i < vals.length; i++) {
    if (Math.abs(vals[i]) > 1.001 || vals[i] < 0) return 'percent';
  }
  // Treat exact integer 1 with no fractional coordinates (e.g. x: 1, y: 50) as percent;
  // only treat [0, 1] as unit fraction when authored cleanly as normalized coords.
  const hasAnyFraction = vals.some((v) => v > 0 && v < 1);
  if (!hasAnyFraction && vals.some((v) => v === 1)) return 'percent';
  return 'unit';
}

function resolveCoordUnit(val: number, spanPx: number, mode: 'unit' | 'percent'): number {
  if (!Number.isFinite(val)) return spanPx * 0.5;
  if (mode === 'unit') return val * spanPx;
  if (val >= -100 && val <= 100) return (val / 100) * spanPx;
  return val;
}

function resolveOffsetUnit(val: number, spanPx: number): number {
  if (!Number.isFinite(val)) return 0;
  // Unattached offsets and drift motion are authored as percentage of frame dimension (-100..100)
  return (val / 100) * spanPx;
}

function resolveEntityOffsetPx(
  val: number,
  width: number,
  height: number,
  entityScale = 1,
  unitScalePx?: number,
): number {
  if (!Number.isFinite(val)) return 0;
  if (typeof unitScalePx === 'number' && Number.isFinite(unitScalePx) && unitScalePx > 0) {
    return val * unitScalePx;
  }
  // Fallback: attached offsets are authored in entity-relative pixels normalized to a 1080px short edge and scaled with the entity
  const refScale = Math.min(width, height) / 1080;
  const safeEntityScale = Number.isFinite(entityScale) && entityScale > 0 ? entityScale : 1;
  return val * refScale * safeEntityScale;
}

function normalizeBlendMode(raw?: string): BlueprintLightBlendMode {
  if (raw === 'soft-light' || raw === 'lighter' || raw === 'screen') return raw;
  return 'screen';
}

function normalizeLayer(raw?: string): BlueprintLightLayer {
  if (raw === 'behind_all' || raw === 'behind_target' || raw === 'overlay') return raw;
  return 'behind_target';
}

function normalizeType(raw?: string): BlueprintLightType {
  if (raw === 'cone' || raw === 'directional' || raw === 'radial') return raw;
  return 'radial';
}

export function hasEnabledShotLights(lights?: readonly BlueprintShotLightSpec[]): boolean {
  if (!Array.isArray(lights) || lights.length === 0) return false;
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    if (l && l.enabled !== false) return true;
  }
  return false;
}

function sampleLightKeyframes(
  base: {
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    angleDeg: number;
    spreadDeg: number;
    radius: number;
    opacity: number;
    color: string;
  },
  keyframes: readonly BlueprintLightKeyframe[] | undefined,
  sceneProgress: number,
) {
  if (!Array.isArray(keyframes) || keyframes.length === 0) return base;
  const sorted = keyframes
    .filter((k) => k && typeof k.t === 'number' && Number.isFinite(k.t))
    .slice()
    .sort((a, b) => a.t - b.t);
  if (sorted.length === 0) return base;

  const t = clamp(sceneProgress, 0, 1);
  const lerpNum = (a: number, b: number, u: number) => a + (b - a) * u;
  const resolveKf = (kf: BlueprintLightKeyframe) => ({
    x: typeof kf.x === 'number' && Number.isFinite(kf.x) ? kf.x : base.x,
    y: typeof kf.y === 'number' && Number.isFinite(kf.y) ? kf.y : base.y,
    offsetX: typeof kf.offsetX === 'number' && Number.isFinite(kf.offsetX) ? kf.offsetX : base.offsetX,
    offsetY: typeof kf.offsetY === 'number' && Number.isFinite(kf.offsetY) ? kf.offsetY : base.offsetY,
    angleDeg: typeof kf.angleDeg === 'number' && Number.isFinite(kf.angleDeg) ? kf.angleDeg : base.angleDeg,
    spreadDeg: typeof kf.spreadDeg === 'number' && Number.isFinite(kf.spreadDeg) ? kf.spreadDeg : base.spreadDeg,
    radius: typeof kf.radius === 'number' && Number.isFinite(kf.radius) ? kf.radius : base.radius,
    opacity: typeof kf.opacity === 'number' && Number.isFinite(kf.opacity) ? kf.opacity : base.opacity,
    color: kf.color ? normalizeLightHex6(kf.color, base.color) : base.color,
  });

  if (sorted.length === 1 || t <= sorted[0].t) return resolveKf(sorted[0]);
  if (t >= sorted[sorted.length - 1].t) return resolveKf(sorted[sorted.length - 1]);

  let prev = sorted[0];
  let next = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (t >= sorted[i].t && t <= sorted[i + 1].t) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }
  const span = next.t - prev.t;
  const p = resolveKf(prev);
  const n = resolveKf(next);
  if (span <= 1e-6) return n;

  const u = applyLightEasing((t - prev.t) / span, next.easing ?? prev.easing);
  return {
    x: lerpNum(p.x, n.x, u),
    y: lerpNum(p.y, n.y, u),
    offsetX: lerpNum(p.offsetX, n.offsetX, u),
    offsetY: lerpNum(p.offsetY, n.offsetY, u),
    angleDeg: lerpNum(p.angleDeg, n.angleDeg, u),
    spreadDeg: lerpNum(p.spreadDeg, n.spreadDeg, u),
    radius: lerpNum(p.radius, n.radius, u),
    opacity: lerpNum(p.opacity, n.opacity, u),
    color: interpolateLightColorHex(p.color, n.color, u),
  };
}

/**
 * Resolves a single optional `BlueprintShotLightSpec` into pixel-space draw parameters.
 * Returns `null` when disabled (`enabled: false`) or effectively invisible (`opacity <= 0.005`).
 */
export function resolveShotLightState(
  light: BlueprintShotLightSpec | null | undefined,
  sceneProgress: number,
  globalSec: number,
  width: number,
  height: number,
  anchors?: ReadonlyMap<string, ShotLightAnchor> | null,
  fallbackId = 'light',
): ResolvedShotLightState | null {
  if (!light || light.enabled === false) return null;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;

  const type = normalizeType(light.type);
  const layer = normalizeLayer(light.layer);
  const blendMode = normalizeBlendMode(light.blendMode);

  const sampled = sampleLightKeyframes(
    {
      x: typeof light.x === 'number' && Number.isFinite(light.x) ? light.x : 50,
      y: typeof light.y === 'number' && Number.isFinite(light.y) ? light.y : 50,
      offsetX: typeof light.offsetX === 'number' && Number.isFinite(light.offsetX) ? light.offsetX : 0,
      offsetY: typeof light.offsetY === 'number' && Number.isFinite(light.offsetY) ? light.offsetY : 0,
      angleDeg: typeof light.angleDeg === 'number' && Number.isFinite(light.angleDeg) ? light.angleDeg : 90,
      spreadDeg: typeof light.spreadDeg === 'number' && Number.isFinite(light.spreadDeg) ? light.spreadDeg : 42,
      radius: typeof light.radius === 'number' && Number.isFinite(light.radius) ? light.radius : type === 'cone' ? 58 : 34,
      opacity: typeof light.opacity === 'number' && Number.isFinite(light.opacity) ? light.opacity : 0.35,
      color: normalizeLightHex6(light.color, '#FFD88A'),
    },
    light.keyframes,
    sceneProgress,
  );

  let effOpacity = sampled.opacity;
  let effRadius = sampled.radius;
  let effAngleDeg = sampled.angleDeg;
  const effOffsetX = sampled.offsetX;
  const effOffsetY = sampled.offsetY;
  let driftOffsetPctX = 0;
  let driftOffsetPctY = 0;

  if (light.motion && light.motion.type) {
    const tSec = Number.isFinite(globalSec) ? globalSec : 0;
    const speedHz =
      typeof light.motion.speedHz === 'number' && Number.isFinite(light.motion.speedHz)
        ? clamp(light.motion.speedHz, 0.05, 12)
        : light.motion.type === 'flicker'
          ? 6.5
          : 0.65;
    const phase =
      typeof light.motion.phase === 'number' && Number.isFinite(light.motion.phase) ? light.motion.phase : 0;
    const amp =
      typeof light.motion.amp === 'number' && Number.isFinite(light.motion.amp) ? light.motion.amp : 0.22;
    const wave = Math.sin(tSec * speedHz * Math.PI * 2 + phase);

    switch (light.motion.type) {
      case 'pulse': {
        const pulseAmp = clamp(amp, 0, 0.85);
        const opacityMul = 1 + wave * clamp(pulseAmp, 0, 0.65);
        const opacityAdd = wave * Math.min(0.24, pulseAmp * 0.42);
        effOpacity = effOpacity * opacityMul + opacityAdd;
        effRadius *= 1 + wave * clamp(pulseAmp * 0.48, 0, 0.38);
        break;
      }
      case 'flicker': {
        const flicker =
          0.65 * Math.sin(tSec * speedHz * Math.PI * 2 + phase) +
          0.35 * Math.cos(tSec * speedHz * 2.71 * Math.PI + phase * 1.7);
        effOpacity *= 1 + flicker * clamp(amp, 0, 0.5);
        effRadius *= 1 + flicker * clamp(amp * 0.22, 0, 0.2);
        break;
      }
      case 'sweep':
        effAngleDeg += wave * (Math.abs(amp) > 1 ? clamp(amp, 1, 90) : clamp(amp * 80, 1, 60));
        break;
      case 'drift': {
        const driftPct = Math.abs(amp) > 1 ? clamp(amp, 1, 25) : clamp(amp * 18, 1, 18);
        driftOffsetPctX += wave * driftPct;
        driftOffsetPctY += Math.cos(tSec * speedHz * Math.PI * 1.4 + phase) * driftPct * 0.55;
        break;
      }
    }
  }

  effOpacity = clamp(effOpacity, 0, 0.85);
  if (effOpacity <= 0.01) return null;
  if (type !== 'directional' && (!Number.isFinite(effRadius) || effRadius <= 0.01)) return null;
  const spreadDeg = clamp(sampled.spreadDeg, 0, 140);
  if (type === 'cone' && spreadDeg <= 0.01) return null;

  const attachKey = typeof light.attachTo === 'string' ? light.attachTo.trim() : '';
  const rawAnchor = attachKey && anchors ? anchors.get(attachKey) : undefined;
  const targetAnchor =
    rawAnchor && Number.isFinite(rawAnchor.x) && Number.isFinite(rawAnchor.y) ? rawAnchor : undefined;

  const coordMode = inferLightCoordMode(light);
  const baseX = targetAnchor ? targetAnchor.x : resolveCoordUnit(sampled.x, width, coordMode);
  const baseY = targetAnchor ? targetAnchor.y : resolveCoordUnit(sampled.y, height, coordMode);
  const x =
    baseX +
    (targetAnchor
      ? resolveEntityOffsetPx(effOffsetX, width, height, targetAnchor.scale, targetAnchor.unitScalePx)
      : resolveOffsetUnit(effOffsetX, width)) +
    resolveOffsetUnit(driftOffsetPctX, width);
  const y =
    baseY +
    (targetAnchor
      ? resolveEntityOffsetPx(effOffsetY, width, height, targetAnchor.scale, targetAnchor.unitScalePx)
      : resolveOffsetUnit(effOffsetY, height)) +
    resolveOffsetUnit(driftOffsetPctY, height);

  const maxDim = Math.max(width, height);
  const radiusPct = clamp(effRadius, 0, 200);
  const radiusPx = type === 'directional' ? Math.max(8, (radiusPct / 100) * maxDim) : (radiusPct / 100) * maxDim;
  if (type !== 'directional' && radiusPx <= 0.5) return null;

  return {
    id: (typeof light.id === 'string' && light.id.trim()) || fallbackId,
    type,
    layer,
    blendMode,
    x,
    y,
    radiusPx,
    angleDeg: effAngleDeg,
    spreadDeg,
    opacity: effOpacity,
    color: sampled.color,
  };
}

/**
 * Draws a single resolved shot light using mobile-safe gradients (zero `ctx.filter`, zero offscreen allocations).
 */
export function drawShotLight(
  ctx: CanvasRenderingContext2D,
  light: ResolvedShotLightState,
  width: number,
  height: number,
): void {
  if (
    !light ||
    light.opacity <= 0.01 ||
    (light.type !== 'directional' && light.radiusPx <= 0.5) ||
    (light.type === 'cone' && light.spreadDeg <= 0.01)
  ) {
    return;
  }

  ctx.save();
  try {
    ctx.globalCompositeOperation = light.blendMode;
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    if (light.type === 'radial') {
      const grad = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, light.radiusPx);
      grad.addColorStop(0, hex6ToRgba(light.color, light.opacity));
      grad.addColorStop(0.36, hex6ToRgba(light.color, light.opacity * 0.56));
      grad.addColorStop(0.68, hex6ToRgba(light.color, light.opacity * 0.2));
      grad.addColorStop(1, hex6ToRgba(light.color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(light.x, light.y, light.radiusPx, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (light.type === 'cone') {
      const dirRad = (light.angleDeg * Math.PI) / 180;
      const halfSpread = ((light.spreadDeg * 0.5) * Math.PI) / 180;
      const r = light.radiusPx;

      // Single seamless cone path (zero harsh double-cone wedge)
      ctx.beginPath();
      ctx.moveTo(light.x, light.y);
      ctx.arc(light.x, light.y, r, dirRad - halfSpread, dirRad + halfSpread);
      ctx.closePath();

      // Primary feathered beam gradient
      const outerGrad = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, r);
      outerGrad.addColorStop(0, hex6ToRgba(light.color, light.opacity));
      outerGrad.addColorStop(0.38, hex6ToRgba(light.color, light.opacity * 0.5));
      outerGrad.addColorStop(0.74, hex6ToRgba(light.color, light.opacity * 0.14));
      outerGrad.addColorStop(1, hex6ToRgba(light.color, 0));
      ctx.fillStyle = outerGrad;
      ctx.fill();

      // Subtle clipped source-bloom glow inside the SAME cone boundary (smooth cinematic hotspot, no inner triangle edge)
      ctx.clip();
      const coreR = r * 0.52;
      const coreX = light.x + Math.cos(dirRad) * (r * 0.08);
      const coreY = light.y + Math.sin(dirRad) * (r * 0.08);
      const coreGrad = ctx.createRadialGradient(coreX, coreY, 0, coreX, coreY, coreR);
      coreGrad.addColorStop(0, hex6ToRgba(light.color, Math.min(0.24, light.opacity * 0.22)));
      coreGrad.addColorStop(0.45, hex6ToRgba(light.color, light.opacity * 0.08));
      coreGrad.addColorStop(1, hex6ToRgba(light.color, 0));
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Screen-wide directional ambient/rim wash aligned along angleDeg
    const rad = (light.angleDeg * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const halfW = width * 0.5;
    const halfH = height * 0.5;
    const span = Math.abs(dx) * halfW + Math.abs(dy) * halfH;
    const x1 = halfW + dx * span;
    const y1 = halfH + dy * span;
    const x2 = halfW - dx * span;
    const y2 = halfH - dy * span;
    const dirAlpha =
      light.blendMode === 'soft-light' && light.layer !== 'overlay'
        ? Math.min(0.85, light.opacity * 1.35)
        : light.opacity;
    const dirGrad = ctx.createLinearGradient(x1, y1, x2, y2);
    dirGrad.addColorStop(0, hex6ToRgba(light.color, dirAlpha));
    dirGrad.addColorStop(0.35, hex6ToRgba(light.color, dirAlpha * 0.62));
    dirGrad.addColorStop(0.68, hex6ToRgba(light.color, dirAlpha * 0.24));
    dirGrad.addColorStop(1, hex6ToRgba(light.color, 0));
    ctx.fillStyle = dirGrad;
    ctx.fillRect(-width * 0.5, -height * 0.5, width * 2, height * 2);
  } finally {
    ctx.restore();
  }
}

/**
 * Convenience pass renderer filtering by `layer` (and optional `onlyAttachTo` for per-target ordering).
 */
export function drawShotLightsPass(
  ctx: CanvasRenderingContext2D,
  lights: readonly BlueprintShotLightSpec[] | undefined,
  opts: {
    layer: BlueprintLightLayer;
    sceneProgress: number;
    globalSec: number;
    width: number;
    height: number;
    anchors?: ReadonlyMap<string, ShotLightAnchor> | null;
    onlyTargetKeys?: readonly string[];
    excludeTargetKeys?: ReadonlySet<string>;
  },
): number {
  if (!hasEnabledShotLights(lights)) return 0;
  let drawn = 0;
  for (let i = 0; i < lights!.length; i++) {
    const spec = lights![i];
    if (!spec || spec.enabled === false) continue;
    if (normalizeLayer(spec.layer) !== opts.layer) continue;

    const attachKey = typeof spec.attachTo === 'string' ? spec.attachTo.trim() : '';
    if (opts.onlyTargetKeys) {
      if (!attachKey || !opts.onlyTargetKeys.includes(attachKey)) continue;
    } else if (opts.excludeTargetKeys && attachKey && opts.excludeTargetKeys.has(attachKey)) {
      continue;
    }

    const resolved = resolveShotLightState(
      spec,
      opts.sceneProgress,
      opts.globalSec,
      opts.width,
      opts.height,
      opts.anchors,
      `shot_light_${i}`,
    );
    if (!resolved) continue;
    drawShotLight(ctx, resolved, opts.width, opts.height);
    drawn++;
  }
  return drawn;
}

/**
 * Extracts live pixel anchors for `backgroundShapes[]` that carry an `id` so `attachTo`
 * can target props/shapes drawn inside `backgroundShapes` as well as stage characters & props.
 */
export function collectBackgroundShapeLightAnchors(
  shapes: readonly BlueprintCustomShape[] | undefined,
  width: number,
  height: number,
  out: Map<string, ShotLightAnchor>,
): void {
  if (!Array.isArray(shapes) || shapes.length === 0) return;
  let maxAbs = 0;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (!s) continue;
    const rx = typeof s.cx === 'number' ? s.cx : typeof s.x === 'number' ? s.x : 0;
    const ry = typeof s.cy === 'number' ? s.cy : typeof s.y === 'number' ? s.y : 0;
    maxAbs = Math.max(maxAbs, Math.abs(rx), Math.abs(ry));
  }
  const isUnit = maxAbs > 0 && maxAbs <= 1.05;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (!s || typeof s.id !== 'string' || !s.id.trim()) continue;
    const rx = typeof s.cx === 'number' && Number.isFinite(s.cx) ? s.cx : typeof s.x === 'number' && Number.isFinite(s.x) ? s.x : 50;
    const ry = typeof s.cy === 'number' && Number.isFinite(s.cy) ? s.cy : typeof s.y === 'number' && Number.isFinite(s.y) ? s.y : 50;
    out.set(s.id.trim(), {
      x: isUnit ? rx * width : (rx / 100) * width,
      y: isUnit ? ry * height : (ry / 100) * height,
    });
  }
}

/**
 * Sanitizes and preserves optional `shot.lights[]` across JSON import (`cinemaStyleStore.ts`)
 * and storyboard assembly (`mp4DirectorService.ts`) so lights survive end-to-end into live
 * preview and MP4 export. Returns `undefined` when omitted or empty.
 */
export function sanitizeBlueprintShotLights(raw: unknown): BlueprintShotLightSpec[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: BlueprintShotLightSpec[] = [];
  const cap = Math.min(raw.length, 16);
  for (let i = 0; i < cap; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const light: BlueprintShotLightSpec = {
      type: normalizeType(typeof rec.type === 'string' ? rec.type : undefined),
    };
    if (typeof rec.id === 'string' && rec.id.trim()) light.id = rec.id.trim().slice(0, 64);
    if (typeof rec.enabled === 'boolean') light.enabled = rec.enabled;
    if (typeof rec.color === 'string' && rec.color.trim()) light.color = normalizeLightHex6(rec.color);
    if (typeof rec.opacity === 'number' && Number.isFinite(rec.opacity)) {
      light.opacity = Number(clamp(rec.opacity, 0, 0.85).toFixed(3));
    }
    if (typeof rec.x === 'number' && Number.isFinite(rec.x)) light.x = Number(rec.x.toFixed(3));
    if (typeof rec.y === 'number' && Number.isFinite(rec.y)) light.y = Number(rec.y.toFixed(3));
    if (typeof rec.attachTo === 'string' && rec.attachTo.trim()) light.attachTo = rec.attachTo.trim().slice(0, 64);
    if (typeof rec.offsetX === 'number' && Number.isFinite(rec.offsetX)) light.offsetX = Number(rec.offsetX.toFixed(3));
    if (typeof rec.offsetY === 'number' && Number.isFinite(rec.offsetY)) light.offsetY = Number(rec.offsetY.toFixed(3));
    if (typeof rec.radius === 'number' && Number.isFinite(rec.radius)) {
      light.radius = Number(clamp(rec.radius, 0, 200).toFixed(2));
    }
    if (typeof rec.angleDeg === 'number' && Number.isFinite(rec.angleDeg)) {
      light.angleDeg = Number(rec.angleDeg.toFixed(2));
    }
    if (typeof rec.spreadDeg === 'number' && Number.isFinite(rec.spreadDeg)) {
      light.spreadDeg = Number(clamp(rec.spreadDeg, 0, 140).toFixed(2));
    }
    if (rec.layer === 'behind_all' || rec.layer === 'behind_target' || rec.layer === 'overlay') {
      light.layer = rec.layer;
    }
    if (rec.blendMode === 'screen' || rec.blendMode === 'soft-light' || rec.blendMode === 'lighter') {
      light.blendMode = rec.blendMode;
    }
    if (Array.isArray(rec.keyframes) && rec.keyframes.length > 0) {
      const kfs: BlueprintLightKeyframe[] = [];
      for (let ki = 0; ki < Math.min(rec.keyframes.length, 24); ki++) {
        const kEntry = rec.keyframes[ki];
        if (!kEntry || typeof kEntry !== 'object' || Array.isArray(kEntry)) continue;
        const kr = kEntry as Record<string, unknown>;
        if (typeof kr.t !== 'number' || !Number.isFinite(kr.t)) continue;
        const kf: BlueprintLightKeyframe = { t: Number(clamp(kr.t, 0, 1).toFixed(4)) };
        if (typeof kr.x === 'number' && Number.isFinite(kr.x)) kf.x = Number(kr.x.toFixed(3));
        if (typeof kr.y === 'number' && Number.isFinite(kr.y)) kf.y = Number(kr.y.toFixed(3));
        if (typeof kr.offsetX === 'number' && Number.isFinite(kr.offsetX)) kf.offsetX = Number(kr.offsetX.toFixed(3));
        if (typeof kr.offsetY === 'number' && Number.isFinite(kr.offsetY)) kf.offsetY = Number(kr.offsetY.toFixed(3));
        if (typeof kr.angleDeg === 'number' && Number.isFinite(kr.angleDeg)) kf.angleDeg = Number(kr.angleDeg.toFixed(2));
        if (typeof kr.spreadDeg === 'number' && Number.isFinite(kr.spreadDeg)) kf.spreadDeg = Number(clamp(kr.spreadDeg, 0, 140).toFixed(2));
        if (typeof kr.radius === 'number' && Number.isFinite(kr.radius)) kf.radius = Number(clamp(kr.radius, 0, 200).toFixed(2));
        if (typeof kr.opacity === 'number' && Number.isFinite(kr.opacity)) kf.opacity = Number(clamp(kr.opacity, 0, 0.85).toFixed(3));
        if (typeof kr.color === 'string' && kr.color.trim()) kf.color = normalizeLightHex6(kr.color);
        if (typeof kr.easing === 'string' && kr.easing.trim()) {
          const normE = kr.easing.trim().toLowerCase().replace(/[\s-]+/g, '_');
          if (normE === 'linear' || normE === 'ease_in' || normE === 'ease_out' || normE === 'ease_in_out') {
            kf.easing = normE;
          } else if (normE === 'easein') {
            kf.easing = 'ease_in';
          } else if (normE === 'easeout') {
            kf.easing = 'ease_out';
          } else if (normE === 'easeinout' || normE === 'smoothstep') {
            kf.easing = 'ease_in_out';
          }
        }
        kfs.push(kf);
      }
      if (kfs.length > 0) light.keyframes = kfs;
    }
    if (rec.motion && typeof rec.motion === 'object' && !Array.isArray(rec.motion)) {
      const mr = rec.motion as Record<string, unknown>;
      const mType = mr.type;
      if (mType === 'pulse' || mType === 'flicker' || mType === 'sweep' || mType === 'drift') {
        const motion: NonNullable<BlueprintShotLightSpec['motion']> = { type: mType };
        if (typeof mr.amp === 'number' && Number.isFinite(mr.amp)) motion.amp = Number(mr.amp.toFixed(3));
        if (typeof mr.speedHz === 'number' && Number.isFinite(mr.speedHz)) {
          motion.speedHz = Number(clamp(mr.speedHz, 0.05, 12).toFixed(3));
        }
        if (typeof mr.phase === 'number' && Number.isFinite(mr.phase)) motion.phase = Number(mr.phase.toFixed(3));
        light.motion = motion;
      }
    }
    out.push(light);
  }
  return out.length > 0 ? out : undefined;
}

