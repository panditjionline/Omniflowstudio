/**
 * OmniFlow Phase 2 Optional Add-On: Universal Motion & Transform Primitives
 *
 * Provides:
 * - Deterministic, seek-exact parameterized easing solvers:
 *   * `cubicBezier: [x1, y1, x2, y2]` (clamped safely)
 *   * `spring: { stiffness, damping, mass }` (closed-form harmonic oscillator, zero mutable state)
 * - Extended keyframe property sampler for `backgroundShapes[]`, `props[]`, `characters[]`, `customShapes[]`:
 *   * `blur` (0..8)
 *   * `fill` (CSS hex / rgb / rgba color interpolation)
 *   * `strokeWidth` (0..40)
 *   * `clipProgress` (0..1 reveal)
 *   * `shadowBlur` (0..18)
 *
 * Zero-overhead guarantee:
 * When a shot's keyframes omit these keys, helpers return immediately with zero allocation.
 */

import { OPTIONAL_ADDON_BOUNDS, runAddonSafe } from './addonRegistry';

export type CubicBezierTuple = [number, number, number, number];

export interface SpringEasingSpec {
  stiffness?: number;
  damping?: number;
  mass?: number;
}

export interface BlueprintEasingOptions {
  cubicBezier?: CubicBezierTuple;
  spring?: SpringEasingSpec;
}

export interface ExtendedKeyframeProps {
  blur?: number;
  fill?: string;
  strokeWidth?: number;
  clipProgress?: number;
  shadowBlur?: number;
}

export interface ExtendedKeyframeInput extends ExtendedKeyframeProps, BlueprintEasingOptions {
  t: number;
  easing?: string;
}

export interface ExtendedKeyframeBase {
  blur?: number;
  fill?: string;
  strokeWidth?: number;
  clipProgress?: number;
  shadowBlur?: number;
}

const SHORT_HEX_RE = /^#([0-9a-fA-F]{3})$/;
const FULL_HEX_RE = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/;
const RGB_RE = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function isFiniteNum(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

/**
 * Safely normalizes & clamps a cubic-bezier 4-tuple.
 * Returns `null` if invalid.
 */
export function normalizeCubicBezier(raw: unknown): CubicBezierTuple | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const b = OPTIONAL_ADDON_BOUNDS.keyframe;
  const x1 = raw[0];
  const y1 = raw[1];
  const x2 = raw[2];
  const y2 = raw[3];
  if (!isFiniteNum(x1) || !isFiniteNum(y1) || !isFiniteNum(x2) || !isFiniteNum(y2)) {
    return null;
  }
  return [
    clamp(x1, b.cubicBezierX.min, b.cubicBezierX.max),
    clamp(y1, b.cubicBezierY.min, b.cubicBezierY.max),
    clamp(x2, b.cubicBezierX.min, b.cubicBezierX.max),
    clamp(y2, b.cubicBezierY.min, b.cubicBezierY.max),
  ];
}

/**
 * Deterministic cubic-bezier easing solver (Newton-Raphson with bisection fallback).
 * Guaranteed exact at endpoints (`t <= 0 -> 0`, `t >= 1 -> 1`).
 */
export function solveCubicBezier(t: number, tuple: CubicBezierTuple): number {
  const x = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const norm = normalizeCubicBezier(tuple);
  if (!norm) return x;
  const [x1, y1, x2, y2] = norm;
  if (x1 === y1 && x2 === y2) return x;

  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const sampleDerivX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  // Newton-Raphson iterations
  let u = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(u) - x;
    if (Math.abs(err) < 1e-6) return sampleY(u);
    const d = sampleDerivX(u);
    if (Math.abs(d) < 1e-6) break;
    u -= err / d;
    if (u < 0 || u > 1) break;
  }

  // Guaranteed monotonic bisection fallback
  let lo = 0;
  let hi = 1;
  u = x;
  for (let i = 0; i < 14; i++) {
    const cur = sampleX(u);
    if (Math.abs(cur - x) < 1e-6) break;
    if (cur < x) lo = u;
    else hi = u;
    u = 0.5 * (lo + hi);
  }
  return sampleY(u);
}

/**
 * Deterministic, seek-exact analytical spring easing solver (no mutable state).
 * Maps normalized progress `t` (0..1) across a physical spring settling toward `1`.
 */
export function solveSpringEasing(t: number, spec?: SpringEasingSpec): number {
  const c = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  if (c <= 0) return 0;
  if (c >= 1) return 1;

  const b = OPTIONAL_ADDON_BOUNDS.keyframe;
  const k = clamp(isFiniteNum(spec?.stiffness) ? spec!.stiffness! : 180, b.springStiffness.min, b.springStiffness.max);
  const d = clamp(isFiniteNum(spec?.damping) ? spec!.damping! : 18, b.springDamping.min, b.springDamping.max);
  const m = clamp(isFiniteNum(spec?.mass) ? spec!.mass! : 1, b.springMass.min, b.springMass.max);

  const w0 = Math.sqrt(k / m);
  const zeta = d / (2 * Math.sqrt(k * m));
  // Normalize physical settle window onto t ∈ [0, 1] using natural damping time constant.
  const durationSec = clamp(7.5 / Math.max(0.5, w0 * Math.min(1.5, Math.max(0.25, zeta))), 0.35, 3.0);
  const tau = c * durationSec;

  let disp: number;
  if (zeta < 0.999) {
    // Underdamped spring
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const env = Math.exp(-zeta * w0 * tau);
    disp = 1 - env * (Math.cos(wd * tau) + ((zeta * w0) / wd) * Math.sin(wd * tau));
  } else if (zeta <= 1.001) {
    // Critically damped spring
    const env = Math.exp(-w0 * tau);
    disp = 1 - env * (1 + w0 * tau);
  } else {
    // Overdamped spring
    const s = Math.sqrt(zeta * zeta - 1);
    const r1 = -w0 * (zeta - s);
    const r2 = -w0 * (zeta + s);
    const c2 = r1 / (r1 - r2);
    const c1 = 1 - c2;
    disp = 1 - (c1 * Math.exp(r1 * tau) + c2 * Math.exp(r2 * tau));
  }

  // Smooth tiny tail error near t = 1 so endpoint settles seamlessly without a jump.
  const tailBlend = c > 0.9 ? (c - 0.9) / 0.1 : 0;
  return disp * (1 - tailBlend) + 1 * tailBlend;
}

/**
 * Evaluates optional parameterized easing (`cubicBezier` or `spring`).
 * Returns `undefined` when neither option is provided so built-in easing runs directly.
 */
export function evaluateCustomEasing(
  t: number,
  options?: BlueprintEasingOptions | null,
): number | undefined {
  if (!options || typeof options !== 'object') return undefined;
  if (options.cubicBezier !== undefined) {
    const norm = normalizeCubicBezier(options.cubicBezier);
    if (norm) return solveCubicBezier(t, norm);
  }
  if (options.spring && typeof options.spring === 'object') {
    return solveSpringEasing(t, options.spring);
  }
  return undefined;
}

interface ParsedRgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseCssColor(raw: unknown): ParsedRgba | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  const shortHex = SHORT_HEX_RE.exec(s);
  if (shortHex) {
    const h = shortHex[1];
    return {
      r: parseInt(h[0] + h[0], 16),
      g: parseInt(h[1] + h[1], 16),
      b: parseInt(h[2] + h[2], 16),
      a: 1,
    };
  }

  const fullHex = FULL_HEX_RE.exec(s);
  if (fullHex) {
    const h = fullHex[1];
    const aHex = fullHex[2];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: aHex ? parseInt(aHex, 16) / 255 : 1,
    };
  }

  const rgbMatch = RGB_RE.exec(s);
  if (rgbMatch) {
    return {
      r: clamp(Number(rgbMatch[1]), 0, 255),
      g: clamp(Number(rgbMatch[2]), 0, 255),
      b: clamp(Number(rgbMatch[3]), 0, 255),
      a: rgbMatch[4] !== undefined ? clamp(Number(rgbMatch[4]), 0, 1) : 1,
    };
  }

  return null;
}

function toHexByte(v: number): string {
  return clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0').toUpperCase();
}

/**
 * Interpolates two CSS colors (`#RGB`, `#RRGGBB`, `#RRGGBBAA`, `rgb()`, `rgba()`).
 * Falls back to endpoint color when either string cannot be parsed.
 */
export function interpolateCssColor(colorA: string, colorB: string, u: number): string {
  const t = clamp(Number.isFinite(u) ? u : 0, 0, 1);
  if (t <= 0) return colorA;
  if (t >= 1) return colorB;

  const a = parseCssColor(colorA);
  const b = parseCssColor(colorB);
  if (!a || !b) return t < 0.5 ? colorA : colorB;

  const r = a.r + (b.r - a.r) * t;
  const g = a.g + (b.g - a.g) * t;
  const bl = a.b + (b.b - a.b) * t;
  const al = a.a + (b.a - a.a) * t;

  if (al >= 0.999) {
    return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(bl)}`;
  }
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(bl)}, ${Number(al.toFixed(3))})`;
}

/**
 * Fast zero-overhead check: returns `true` iff at least one keyframe defines
 * any Phase 2 extended property (`blur`, `fill`, `strokeWidth`, `clipProgress`, `shadowBlur`).
 */
export function hasExtendedKeyframeProps(
  keyframes: ReadonlyArray<ExtendedKeyframeInput> | undefined,
): boolean {
  if (!Array.isArray(keyframes) || keyframes.length === 0) return false;
  for (let i = 0; i < keyframes.length; i++) {
    const k = keyframes[i];
    if (!k) continue;
    if (
      isFiniteNum(k.blur) ||
      isFiniteNum(k.strokeWidth) ||
      isFiniteNum(k.clipProgress) ||
      isFiniteNum(k.shadowBlur) ||
      (typeof k.fill === 'string' && k.fill.trim().length > 0)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates extended Phase 2 keyframe properties (`blur`, `fill`, `strokeWidth`, `clipProgress`, `shadowBlur`).
 * Returns `null` immediately when no extended properties exist (zero overhead on legacy blueprints).
 */
export function evaluateExtendedKeyframeProps(
  keyframes: ReadonlyArray<ExtendedKeyframeInput> | undefined,
  t: number,
  base: ExtendedKeyframeBase = {},
  evalEasing?: (localU: number, kfB: ExtendedKeyframeInput, kfA: ExtendedKeyframeInput) => number,
): ExtendedKeyframeProps | null {
  if (!hasExtendedKeyframeProps(keyframes)) return null;

  const res = runAddonSafe<ExtendedKeyframeProps | null>(
    'universalKeyframeAddon',
    () => {
      const valid = keyframes!
        .filter((k) => k && isFiniteNum(k.t))
        .map((k) => ({
          ...k,
          t: clamp(k.t > 1 && k.t <= 100 ? k.t / 100 : k.t, 0, 1),
        }))
        .sort((a, b) => a.t - b.t);
      if (valid.length === 0) return null;

      const pNorm = clamp(isFiniteNum(t) ? t : 0, 0, 1);
      let a = valid[0];
      let b = valid[valid.length - 1];
      let u = 0;

      if (pNorm <= a.t) {
        b = a;
        u = 0;
      } else if (pNorm >= b.t) {
        a = b;
        u = 1;
      } else {
        for (let i = 0; i < valid.length - 1; i++) {
          if (pNorm >= valid[i].t && pNorm <= valid[i + 1].t) {
            a = valid[i];
            b = valid[i + 1];
            const span = Math.max(0.0001, b.t - a.t);
            const rawU = (pNorm - a.t) / span;
            const customU = evaluateCustomEasing(rawU, {
              cubicBezier: b.cubicBezier ?? a.cubicBezier,
              spring: b.spring ?? a.spring,
            });
            u = customU !== undefined ? customU : evalEasing ? evalEasing(rawU, b, a) : rawU;
            break;
          }
        }
      }

      const bounds = OPTIONAL_ADDON_BOUNDS.keyframe;
      const out: ExtendedKeyframeProps = {};

      const hasBlur = valid.some((k) => isFiniteNum(k.blur));
      if (hasBlur) {
        const av = isFiniteNum(a.blur) ? a.blur : isFiniteNum(base.blur) ? base.blur : 0;
        const bv = isFiniteNum(b.blur) ? b.blur : isFiniteNum(base.blur) ? base.blur : av;
        out.blur = clamp(av + (bv - av) * u, bounds.blur.min, bounds.blur.max);
      }

      const hasStrokeW = valid.some((k) => isFiniteNum(k.strokeWidth));
      if (hasStrokeW) {
        const av = isFiniteNum(a.strokeWidth) ? a.strokeWidth : isFiniteNum(base.strokeWidth) ? base.strokeWidth : 1.8;
        const bv = isFiniteNum(b.strokeWidth) ? b.strokeWidth : isFiniteNum(base.strokeWidth) ? base.strokeWidth : av;
        out.strokeWidth = clamp(av + (bv - av) * u, bounds.strokeWidth.min, bounds.strokeWidth.max);
      }

      const hasClip = valid.some((k) => isFiniteNum(k.clipProgress));
      if (hasClip) {
        const av = isFiniteNum(a.clipProgress) ? a.clipProgress : isFiniteNum(base.clipProgress) ? base.clipProgress : 1;
        const bv = isFiniteNum(b.clipProgress) ? b.clipProgress : isFiniteNum(base.clipProgress) ? base.clipProgress : av;
        out.clipProgress = clamp(av + (bv - av) * u, bounds.clipProgress.min, bounds.clipProgress.max);
      }

      const hasShadowBlur = valid.some((k) => isFiniteNum(k.shadowBlur));
      if (hasShadowBlur) {
        const av = isFiniteNum(a.shadowBlur) ? a.shadowBlur : isFiniteNum(base.shadowBlur) ? base.shadowBlur : 0;
        const bv = isFiniteNum(b.shadowBlur) ? b.shadowBlur : isFiniteNum(base.shadowBlur) ? base.shadowBlur : av;
        out.shadowBlur = clamp(av + (bv - av) * u, bounds.shadowBlur.min, bounds.shadowBlur.max);
      }

      const hasFill = valid.some((k) => typeof k.fill === 'string' && k.fill.trim().length > 0);
      if (hasFill) {
        const af = typeof a.fill === 'string' && a.fill.trim() ? a.fill.trim() : base.fill;
        const bf = typeof b.fill === 'string' && b.fill.trim() ? b.fill.trim() : af;
        if (af && bf) {
          out.fill = interpolateCssColor(af, bf, u);
        } else if (af || bf) {
          out.fill = af || bf;
        }
      }

      return Object.keys(out).length > 0 ? out : null;
    },
    null,
  );
  return res ?? null;
}

/**
 * Applies optional `blur` (`0..8px`), `shadowBlur` (`0..18px`), and `clipProgress` (`0..1` reveal)
 * onto an active Canvas 2D context inside a `ctx.save()`/`ctx.restore()` block.
 * Complete no-op when none of those properties are present.
 */
export function applyExtendedCanvasEffects(
  ctx: CanvasRenderingContext2D,
  ext: {
    blur?: number;
    shadowBlur?: number;
    clipProgress?: number;
  } | null | undefined,
  clipBounds?: { x: number; y: number; w: number; h: number },
  blurScale = 1,
): void {
  if (!ext) return;
  runAddonSafe('universalKeyframeCanvasEffects', () => {
    const scale = isFiniteNum(blurScale) && blurScale > 0 ? blurScale : 1;
    if (isFiniteNum(ext.blur) && ext.blur > 0.01 && 'filter' in ctx) {
      const b = OPTIONAL_ADDON_BOUNDS.keyframe.blur;
      const px = clamp(clamp(ext.blur, b.min, b.max) * scale, b.min, b.max);
      ctx.filter = `blur(${px.toFixed(2)}px)`;
    }
    if (isFiniteNum(ext.shadowBlur) && ext.shadowBlur > 0.01) {
      const sb = OPTIONAL_ADDON_BOUNDS.keyframe.shadowBlur;
      ctx.shadowBlur = clamp(clamp(ext.shadowBlur, sb.min, sb.max) * scale, sb.min, sb.max);
    }
    if (isFiniteNum(ext.clipProgress) && ext.clipProgress < 0.999 && clipBounds) {
      const p = clamp(ext.clipProgress, 0, 1);
      ctx.beginPath();
      ctx.rect(clipBounds.x, clipBounds.y, Math.max(0, clipBounds.w * p), Math.max(0, clipBounds.h));
      ctx.clip();
    }
  });
}
