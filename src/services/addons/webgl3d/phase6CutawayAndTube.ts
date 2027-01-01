/**
 * OmniFlow Phase 6 Pure-TypeScript Helpers (Zero presets, zero `.glb`, zero runtime `three`):
 * 1. `tubeVariableRadius`: explicit numeric `radiusStart`, `radiusEnd`, and `radiusProfile[]`
 *    (max 16 control stops, radius clamped `0.005..5`) for organic curved silhouettes.
 * 2. `clipPlane`: live cross-section / X-ray cutaway planes (`normal: [x,y,z]`, `constant: -50..50`,
 *    optional `doubleSide`, optional translucent `#RRGGBB` helper plane, seek-deterministic keyframes).
 * 3. `lazyDispose`: shot-level GPU window & disposal policy for long 50–165 shot timelines.
 *
 * STRICT RULES:
 * - ZERO runtime `three` imports (`import type` only).
 * - Strict 6-digit `#RRGGBB` hex colors with separate numeric `opacity` (`0..1`).
 * - Explicit Numeric Override precedence via `overrideResolver.ts`.
 * - 100% opt-in: zero behavior change when omitted.
 */

import {
  clampNumeric,
  isFiniteNumber,
  sanitizeStrictHex6,
} from './overrideResolver';

export const WEBGL3D_MAX_TUBE_RADIUS_PROFILE = 16;
export const WEBGL3D_MIN_TUBE_RADIUS = 0.005;
export const WEBGL3D_MAX_TUBE_RADIUS = 5;

export const WEBGL3D_MAX_SCENE_CLIP_PLANES = 2;
export const WEBGL3D_MAX_SHOT_CLIP_PLANES = 4;
export const WEBGL3D_MIN_CLIP_CONSTANT = -50;
export const WEBGL3D_MAX_CLIP_CONSTANT = 50;

export const WEBGL3D_MAX_LAZY_KEEP_AHEAD = 1;

export type Webgl3dTubeRadiusStopInput = number | { u?: number; r?: number };

export interface NormalizedTubeRadiusStop {
  u: number;
  r: number;
}

export interface NormalizedTubeRadiusSpec {
  hasExplicitProfile: boolean;
  stops: NormalizedTubeRadiusStop[];
}

export function normalizeWebgl3dTubeRadiusSpec(raw: {
  radius?: number;
  radiusStart?: number;
  radiusEnd?: number;
  radiusProfile?: Webgl3dTubeRadiusStopInput[];
}): NormalizedTubeRadiusSpec {
  const baseR = clampNumeric(
    isFiniteNumber(raw.radius) ? raw.radius : 0.08,
    WEBGL3D_MIN_TUBE_RADIUS,
    WEBGL3D_MAX_TUBE_RADIUS,
  );

  // Explicit multi-point radiusProfile[] takes precedence over radiusStart/radiusEnd
  if (Array.isArray(raw.radiusProfile) && raw.radiusProfile.length > 0) {
    const rawSlice = raw.radiusProfile.slice(0, WEBGL3D_MAX_TUBE_RADIUS_PROFILE);
    const hasObjects = rawSlice.some((item) => item !== null && typeof item === 'object');
    const stops: NormalizedTubeRadiusStop[] = [];
    if (hasObjects) {
      for (let i = 0; i < rawSlice.length; i++) {
        const entry = rawSlice[i];
        const fallbackU = rawSlice.length > 1 ? i / (rawSlice.length - 1) : 0;
        if (isFiniteNumber(entry)) {
          stops.push({
            u: fallbackU,
            r: clampNumeric(entry, WEBGL3D_MIN_TUBE_RADIUS, WEBGL3D_MAX_TUBE_RADIUS),
          });
        } else if (entry && typeof entry === 'object') {
          const obj = entry as { u?: unknown; r?: unknown };
          if (!isFiniteNumber(obj.r)) continue;
          const u = isFiniteNumber(obj.u) ? clampNumeric(obj.u, 0, 1) : fallbackU;
          stops.push({
            u,
            r: clampNumeric(obj.r, WEBGL3D_MIN_TUBE_RADIUS, WEBGL3D_MAX_TUBE_RADIUS),
          });
        }
      }
      stops.sort((a, b) => a.u - b.u);
    } else {
      const nums = rawSlice.filter(isFiniteNumber);
      for (let i = 0; i < nums.length; i++) {
        stops.push({
          u: nums.length > 1 ? i / (nums.length - 1) : 0,
          r: clampNumeric(nums[i], WEBGL3D_MIN_TUBE_RADIUS, WEBGL3D_MAX_TUBE_RADIUS),
        });
      }
    }
    if (stops.length === 1) {
      return {
        hasExplicitProfile: true,
        stops: [
          { u: 0, r: stops[0].r },
          { u: 1, r: stops[0].r },
        ],
      };
    }
    if (stops.length >= 2) {
      return { hasExplicitProfile: true, stops };
    }
  }

  // Explicit numeric radiusStart / radiusEnd pair
  const hasStart = isFiniteNumber(raw.radiusStart);
  const hasEnd = isFiniteNumber(raw.radiusEnd);
  if (hasStart || hasEnd) {
    const rStart = clampNumeric(
      hasStart ? raw.radiusStart! : baseR,
      WEBGL3D_MIN_TUBE_RADIUS,
      WEBGL3D_MAX_TUBE_RADIUS,
    );
    const rEnd = clampNumeric(
      hasEnd ? raw.radiusEnd! : baseR,
      WEBGL3D_MIN_TUBE_RADIUS,
      WEBGL3D_MAX_TUBE_RADIUS,
    );
    return {
      hasExplicitProfile: true,
      stops: [
        { u: 0, r: rStart },
        { u: 1, r: rEnd },
      ],
    };
  }

  return { hasExplicitProfile: false, stops: [] };
}

/**
 * Linearly samples a normalized tube radius profile at `u ∈ [0..1]`.
 */
export function sampleTubeRadiusAtU(
  stops: ReadonlyArray<NormalizedTubeRadiusStop>,
  u: number,
  fallbackRadius = 0.08,
): number {
  if (!stops || stops.length === 0) return fallbackRadius;
  if (stops.length === 1) return stops[0].r;
  const cu = clampNumeric(u, 0, 1);
  if (cu <= stops[0].u) return stops[0].r;
  const last = stops[stops.length - 1];
  if (cu >= last.u) return last.r;

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (cu >= a.u && cu <= b.u) {
      const span = b.u - a.u;
      if (span <= 1e-6) return b.r;
      const frac = (cu - a.u) / span;
      return a.r + (b.r - a.r) * frac;
    }
  }
  return last.r;
}

export interface Webgl3dClipPlaneKeyframeSpec {
  t: number;
  constant?: number;
  normal?: [number, number, number] | { x?: number; y?: number; z?: number };
}

export interface Webgl3dClipPlaneHelperSpec {
  visible?: boolean;
  color?: string;
  opacity?: number;
  size?: number;
}

export interface Webgl3dClipPlaneSpec {
  enabled?: boolean;
  normal?: [number, number, number] | { x?: number; y?: number; z?: number };
  constant?: number;
  doubleSide?: boolean;
  helper?: boolean | Webgl3dClipPlaneHelperSpec;
  keyframes?: Webgl3dClipPlaneKeyframeSpec[];
}

export interface NormalizedWebgl3dClipPlaneKeyframe {
  t: number;
  constant: number | null;
  normal: [number, number, number] | null;
}

export interface NormalizedWebgl3dClipPlane {
  enabled: boolean;
  normal: [number, number, number];
  constant: number;
  doubleSide: boolean;
  helper: {
    visible: boolean;
    color: string;
    opacity: number;
    size: number;
  };
  keyframes: NormalizedWebgl3dClipPlaneKeyframe[];
}

export interface Webgl3dClipPlaneEvalOut {
  nx: number;
  ny: number;
  nz: number;
  constant: number;
}

export function normalizeUnitNormal(
  raw: unknown,
  fallback: [number, number, number] = [0, 1, 0],
): [number, number, number] {
  let x = NaN;
  let y = NaN;
  let z = NaN;
  if (Array.isArray(raw) && raw.length >= 3) {
    x = isFiniteNumber(raw[0]) ? raw[0] : NaN;
    y = isFiniteNumber(raw[1]) ? raw[1] : NaN;
    z = isFiniteNumber(raw[2]) ? raw[2] : NaN;
  } else if (raw && typeof raw === 'object') {
    const o = raw as { x?: unknown; y?: unknown; z?: unknown };
    x = isFiniteNumber(o.x) ? o.x : NaN;
    y = isFiniteNumber(o.y) ? o.y : NaN;
    z = isFiniteNumber(o.z) ? o.z : NaN;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return [fallback[0], fallback[1], fallback[2]];
  }
  const len = Math.hypot(x, y, z);
  if (len <= 1e-6) {
    return [fallback[0], fallback[1], fallback[2]];
  }
  return [x / len, y / len, z / len];
}

export function normalizeWebgl3dClipPlanes(
  rawSingle: Webgl3dClipPlaneSpec | boolean | undefined,
  rawList: Array<Webgl3dClipPlaneSpec | boolean> | Webgl3dClipPlaneSpec | boolean | undefined,
  maxPlanes = WEBGL3D_MAX_SCENE_CLIP_PLANES,
): NormalizedWebgl3dClipPlane[] {
  const source: Array<unknown> = [];
  if (Array.isArray(rawList)) {
    for (const item of rawList) source.push(item);
  } else if (rawList !== undefined) {
    source.push(rawList);
  }
  if (rawSingle !== undefined) {
    source.push(rawSingle);
  }

  const out: NormalizedWebgl3dClipPlane[] = [];
  const cap = Math.max(1, Math.min(WEBGL3D_MAX_SHOT_CLIP_PLANES, Math.floor(maxPlanes)));
  for (let i = 0; i < source.length && out.length < cap; i++) {
    const entry = source[i];
    if (!entry || entry === false) continue;
    const obj = entry === true ? {} : (entry as Webgl3dClipPlaneSpec);
    if (typeof obj !== 'object' || obj.enabled === false) continue;

    const normal = normalizeUnitNormal(obj.normal, [0, -1, 0]);
    const constant = clampNumeric(
      isFiniteNumber(obj.constant) ? obj.constant : 0,
      WEBGL3D_MIN_CLIP_CONSTANT,
      WEBGL3D_MAX_CLIP_CONSTANT,
    );
    const doubleSide = obj.doubleSide !== false;

    const hObj = obj.helper && typeof obj.helper === 'object' ? obj.helper : null;
    const helperVisible = obj.helper === true || (Boolean(hObj) && hObj!.visible !== false);
    const helperColor = sanitizeStrictHex6(hObj?.color, '#38BDF8');
    const helperOpacity = clampNumeric(
      isFiniteNumber(hObj?.opacity) ? hObj!.opacity! : 0.18,
      0,
      1,
    );
    const helperSize = clampNumeric(
      isFiniteNumber(hObj?.size) ? hObj!.size! : 8,
      0.5,
      30,
    );

    const keyframes: NormalizedWebgl3dClipPlaneKeyframe[] = [];
    if (Array.isArray(obj.keyframes)) {
      const kLim = Math.min(obj.keyframes.length, 32);
      for (let ki = 0; ki < kLim; ki++) {
        const k = obj.keyframes[ki];
        if (!k || typeof k !== 'object' || !isFiniteNumber(k.t)) continue;
        keyframes.push({
          t: clampNumeric(k.t, 0, 1),
          constant: isFiniteNumber(k.constant)
            ? clampNumeric(k.constant, WEBGL3D_MIN_CLIP_CONSTANT, WEBGL3D_MAX_CLIP_CONSTANT)
            : null,
          normal: k.normal !== undefined ? normalizeUnitNormal(k.normal, normal) : null,
        });
      }
      keyframes.sort((a, b) => a.t - b.t);
    }

    out.push({
      enabled: true,
      normal,
      constant,
      doubleSide,
      helper: {
        visible: helperVisible,
        color: helperColor,
        opacity: helperOpacity,
        size: helperSize,
      },
      keyframes,
    });
  }
  return out;
}

/**
 * Evaluates a clip plane deterministically at normalized time `t ∈ [0..1]` into `out` (zero-alloc).
 */
export function evaluateWebgl3dClipPlaneInto(
  spec: NormalizedWebgl3dClipPlane,
  t: number,
  out: Webgl3dClipPlaneEvalOut,
): Webgl3dClipPlaneEvalOut {
  out.nx = spec.normal[0];
  out.ny = spec.normal[1];
  out.nz = spec.normal[2];
  out.constant = spec.constant;

  const kfs = spec.keyframes;
  if (!kfs || kfs.length === 0) return out;
  const ct = clampNumeric(isFiniteNumber(t) ? t : 0, 0, 1);

  if (kfs.length === 1 || ct <= kfs[0].t) {
    const k = kfs[0];
    if (k.constant !== null) out.constant = k.constant;
    if (k.normal) {
      out.nx = k.normal[0];
      out.ny = k.normal[1];
      out.nz = k.normal[2];
    }
    return out;
  }

  const last = kfs[kfs.length - 1];
  if (ct >= last.t) {
    if (last.constant !== null) out.constant = last.constant;
    if (last.normal) {
      out.nx = last.normal[0];
      out.ny = last.normal[1];
      out.nz = last.normal[2];
    }
    return out;
  }

  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (ct >= a.t && ct <= b.t) {
      const span = b.t - a.t;
      const f = span > 1e-6 ? (ct - a.t) / span : 1;
      const cA = a.constant !== null ? a.constant : spec.constant;
      const cB = b.constant !== null ? b.constant : cA;
      out.constant = cA + (cB - cA) * f;

      const nA = a.normal ?? spec.normal;
      const nB = b.normal ?? nA;
      const rx = nA[0] + (nB[0] - nA[0]) * f;
      const ry = nA[1] + (nB[1] - nA[1]) * f;
      const rz = nA[2] + (nB[2] - nA[2]) * f;
      const len = Math.hypot(rx, ry, rz);
      if (len > 1e-6) {
        out.nx = rx / len;
        out.ny = ry / len;
        out.nz = rz / len;
      }
      return out;
    }
  }
  return out;
}

export interface Webgl3dLazyDisposeSpec {
  enabled?: boolean;
  keepAhead?: number;
  releaseOn2d?: boolean;
  gcAfterExport?: boolean;
}

export interface NormalizedWebgl3dLazyDispose {
  enabled: boolean;
  keepAhead: 0 | 1;
  releaseOn2d: boolean;
  gcAfterExport: boolean;
}

export function normalizeWebgl3dLazyDispose(
  raw: boolean | Webgl3dLazyDisposeSpec | undefined,
): NormalizedWebgl3dLazyDispose {
  if (raw === false) {
    return { enabled: false, keepAhead: 0, releaseOn2d: false, gcAfterExport: false };
  }
  if (!raw || raw === true) {
    return { enabled: true, keepAhead: 1, releaseOn2d: true, gcAfterExport: true };
  }
  const obj = raw as Webgl3dLazyDisposeSpec;
  const keepAheadRaw = isFiniteNumber(obj.keepAhead) ? Math.round(obj.keepAhead) : 1;
  return {
    enabled: obj.enabled !== false,
    keepAhead: clampNumeric(keepAheadRaw, 0, WEBGL3D_MAX_LAZY_KEEP_AHEAD) as 0 | 1,
    releaseOn2d: obj.releaseOn2d !== false,
    gcAfterExport: obj.gcAfterExport !== false,
  };
}

/**
 * Pure decision helper: should the active WebGL3D scene graph be disposed right now?
 */
export function shouldReleaseWebgl3dOnShotTransition(params: {
  hasMountedScene: boolean;
  activeShotIs3d: boolean;
  lazyDispose: NormalizedWebgl3dLazyDispose;
  activeWorldId?: string;
  nextWorldId?: string;
  nextWorldReuse?: boolean;
  sameShotAsMounted?: boolean;
}): boolean {
  if (!params.hasMountedScene) return false;
  if (!params.lazyDispose.enabled) return false;
  if (!params.activeShotIs3d) {
    return params.lazyDispose.releaseOn2d;
  }
  const activeWorld = typeof params.activeWorldId === 'string' ? params.activeWorldId.trim() : '';
  const nextWorld = typeof params.nextWorldId === 'string' ? params.nextWorldId.trim() : '';
  if (activeWorld) {
    if (nextWorld !== activeWorld) return true;
    if (params.nextWorldReuse === false && !params.sameShotAsMounted) return true;
  }
  return false;
}
