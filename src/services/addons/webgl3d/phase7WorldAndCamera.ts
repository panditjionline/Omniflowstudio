/**
 * OmniFlow Phase 7A Pure-TypeScript Helpers (Zero runtime `three` imports):
 * 1. `camera.path` & `camera.lookAtPath`: continuous `CatmullRomCurve3` spline flythrough
 *    normalizers, easing, banking roll computation (clamped `-35..35°`), and strict camera
 *    precedence (`cameraKeyframes[] > camera.path > cameraPreset > static`).
 * 2. `worldAnchors[]`: 3D-to-2D projected callout pins (max 12/shot) with `meshId + offset`,
 *    behind-camera `ndc.z` fade, frustum safe-zone clamping, `atWord` opacity sync, and a
 *    lightweight Canvas 2D pin/leader/badge painter.
 *
 * STRICT RULES:
 * - ZERO runtime `three` imports (`import type` only, actually zero imports from `three`).
 * - Strict 6-digit `#RRGGBB` hex colors + separate numeric `opacity` (`0..1`).
 * - Explicit Numeric Override precedence via `overrideResolver.ts`.
 * - 100% opt-in: zero behavior change or allocation when Phase 7A keys are omitted.
 */

import {
  normalizeWebgl3dTerrainMicroNoise,
  type NormalizedWebgl3dTerrainMicroNoise,
  type Webgl3dTerrainMicroNoiseSpec,
} from './cinematicPresets';
import {
  clampNumeric,
  isFiniteNumber,
  pickNumericOverride,
  sanitizeStrictHex6,
} from './overrideResolver';

export const WEBGL3D_MAX_CAMERA_WAYPOINTS = 32;
export const WEBGL3D_MAX_CAMERA_KEYFRAMES = 32;
export const WEBGL3D_CAMERA_COORD_LIMIT = 200;
export const WEBGL3D_CAMERA_ROLL_MIN = -35;
export const WEBGL3D_CAMERA_ROLL_MAX = 35;
export const WEBGL3D_MAX_WORLD_ANCHORS = 16;
export const WEBGL3D_MIN_PATH_CURVE_LENGTH = 1e-4;

export const WEBGL3D_SAFE_ZONE_X_MIN = 0.15;
export const WEBGL3D_SAFE_ZONE_X_MAX = 0.85;
export const WEBGL3D_SAFE_ZONE_Y_MIN = 0.18;
export const WEBGL3D_SAFE_ZONE_Y_MAX = 0.76;

export type Webgl3dCameraPathEasing = 'linear' | 'smoothstep' | 'easeInOut' | 'cubicBezier';
export type Webgl3dActiveCameraMode = 'keyframes' | 'path' | 'preset' | 'static';

export type Webgl3dPathPointInput =
  | [number, number, number]
  | { x?: number; y?: number; z?: number };

export interface Webgl3dCameraDriftSpec {
  enabled?: boolean;
  amp?: number;
  freq?: number;
  seed?: number;
}

export interface NormalizedWebgl3dCameraDrift {
  enabled: boolean;
  amp: number;
  freq: number;
  seed: number;
}

export interface Webgl3dCameraDriftOut {
  posX: number;
  posY: number;
  posZ: number;
}

export type Webgl3dToneMappingMode = 'default' | 'none' | 'aces';

export interface NormalizedWebgl3dToneMapping {
  mode: Webgl3dToneMappingMode;
  exposure: number | null;
}

export interface Webgl3dCameraPathSpec {
  enabled?: boolean;
  waypoints?: Webgl3dPathPointInput[];
  points?: Webgl3dPathPointInput[];
  lookAtPath?: Webgl3dPathPointInput[];
  tension?: number;
  closed?: boolean;
  easing?: Webgl3dCameraPathEasing | string;
  cubicBezier?: [number, number, number, number];
  bankStrength?: number;
  maxRollDeg?: number;
  rollDeg?: number;
  lookAhead?: number;
  fov?: number;
  drift?: boolean | Webgl3dCameraDriftSpec;
}

export interface NormalizedWebgl3dCameraPath {
  enabled: boolean;
  waypoints: Array<[number, number, number]>;
  lookAtPath: Array<[number, number, number]>;
  tension: number;
  closed: boolean;
  easing: Webgl3dCameraPathEasing;
  cubicBezier: [number, number, number, number] | null;
  bankStrength: number;
  maxRollDeg: number;
  rollDeg: number;
  lookAhead: number;
  fov: number | null;
  drift: NormalizedWebgl3dCameraDrift;
}

export interface Webgl3dCameraKeyframeSpec {
  t: number;
  position?: Webgl3dPathPointInput;
  target?: Webgl3dPathPointInput;
  fov?: number;
  rollDeg?: number;
  easing?: Webgl3dCameraPathEasing | string;
  cubicBezier?: [number, number, number, number];
}

export interface NormalizedWebgl3dCameraKeyframe {
  t: number;
  position: [number, number, number] | null;
  target: [number, number, number] | null;
  fov: number | null;
  rollDeg: number | null;
  easing: Webgl3dCameraPathEasing;
  cubicBezier: [number, number, number, number] | null;
}

export interface Webgl3dCameraPathEvalOut {
  posX: number;
  posY: number;
  posZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  rollDeg: number;
  fov: number;
  hasFov: boolean;
}

export interface Webgl3dWorldAnchorSpec {
  id?: string;
  position?: Webgl3dPathPointInput;
  meshId?: string;
  offset?: Webgl3dPathPointInput;
  label?: string;
  sublabel?: string;
  atWord?: string | Record<string, unknown>;
  pinColor?: string;
  bgColor?: string;
  textColor?: string;
  opacity?: number;
  leaderLenPx?: number;
  clampToSafeZone?: boolean;
  fadeBehind?: boolean;
  hideWhenOffScreen?: boolean;
}

export interface NormalizedWebgl3dWorldAnchor {
  id: string;
  position: [number, number, number];
  meshId: string | null;
  offset: [number, number, number];
  label: string;
  sublabel: string;
  atWord: string | Record<string, unknown> | null;
  pinColor: string;
  bgColor: string;
  textColor: string;
  opacity: number;
  leaderLenPx: number;
  clampToSafeZone: boolean;
  fadeBehind: boolean;
  hideWhenOffScreen: boolean;
}

export interface ProjectedWorldAnchor {
  id: string;
  label: string;
  sublabel: string;
  x: number;
  y: number;
  ndcZ: number;
  visible: boolean;
  opacity: number;
  clamped: boolean;
  pinColor: string;
  bgColor: string;
  textColor: string;
  leaderLenPx: number;
}

function parsePointTuple(
  raw: unknown,
  limit = WEBGL3D_CAMERA_COORD_LIMIT,
): [number, number, number] | null {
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
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return [
    clampNumeric(x, -limit, limit),
    clampNumeric(y, -limit, limit),
    clampNumeric(z, -limit, limit),
  ];
}

function normalizePathPointArray(
  raw: unknown,
  maxPoints = WEBGL3D_MAX_CAMERA_WAYPOINTS,
): Array<[number, number, number]> {
  if (!Array.isArray(raw)) return [];
  const cap = Math.max(2, Math.min(WEBGL3D_MAX_CAMERA_WAYPOINTS, Math.floor(maxPoints)));
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < raw.length && out.length < cap; i++) {
    const pt = parsePointTuple(raw[i], WEBGL3D_CAMERA_COORD_LIMIT);
    if (!pt) continue;
    if (out.length > 0) {
      const prev = out[out.length - 1];
      if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1], pt[2] - prev[2]) < 1e-4) {
        continue;
      }
    }
    out.push(pt);
  }
  return out;
}

/**
 * Computes cumulative 3D polyline length across consecutive path control points.
 */
export function computePathPolylineLength(
  pts: ReadonlyArray<readonly [number, number, number]>,
): number {
  if (!pts || pts.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    total += Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
  }
  return total;
}

/**
 * Returns true when a path is stationary or degenerate (fewer than 2 points or
 * cumulative polyline length < 1e-4), so CatmullRomCurve3.getPointAt() must not be called.
 */
export function isDegeneratePathPolyline(
  pts: ReadonlyArray<readonly [number, number, number]>,
): boolean {
  return !pts || pts.length < 2 || computePathPolylineLength(pts) < WEBGL3D_MIN_PATH_CURVE_LENGTH;
}

function normalizeEasingName(raw: unknown): Webgl3dCameraPathEasing {
  if (typeof raw !== 'string') return 'smoothstep';
  const k = raw.trim().toLowerCase();
  if (k === 'linear') return 'linear';
  if (k === 'easeinout' || k === 'ease_in_out' || k === 'ease-in-out') return 'easeInOut';
  if (k === 'cubicbezier' || k === 'cubic_bezier' || k === 'cubic-bezier') return 'cubicBezier';
  return 'smoothstep';
}

function normalizeCubicBezier(raw: unknown): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length < 4) return null;
  if (
    !isFiniteNumber(raw[0]) ||
    !isFiniteNumber(raw[1]) ||
    !isFiniteNumber(raw[2]) ||
    !isFiniteNumber(raw[3])
  ) {
    return null;
  }
  return [
    clampNumeric(raw[0], 0, 1),
    clampNumeric(raw[1], -0.5, 1.5),
    clampNumeric(raw[2], 0, 1),
    clampNumeric(raw[3], -0.5, 1.5),
  ];
}

function sampleCubicBezier1D(p1: number, p2: number, t: number): number {
  const u = 1 - t;
  return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t;
}

/**
 * Deterministic easing evaluator for spline cameras and camera keyframes.
 */
export function evaluateCameraPathEasing(
  rawT: number,
  easing: Webgl3dCameraPathEasing,
  cubicBezier: [number, number, number, number] | null = null,
): number {
  const t = clampNumeric(isFiniteNumber(rawT) ? rawT : 0, 0, 1);
  if (t <= 0 || t >= 1 || easing === 'linear') return t;
  if (easing === 'easeInOut') {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  if (easing === 'cubicBezier' && cubicBezier) {
    const [x1, y1, x2, y2] = cubicBezier;
    let lo = 0;
    let hi = 1;
    let mid = t;
    for (let i = 0; i < 8; i++) {
      mid = (lo + hi) * 0.5;
      const sx = sampleCubicBezier1D(x1, x2, mid);
      if (sx < t) lo = mid;
      else hi = mid;
    }
    return clampNumeric(sampleCubicBezier1D(y1, y2, mid), 0, 1);
  }
  return t * t * (3 - 2 * t);
}

/**
 * Strict camera precedence rule:
 * `cameraKeyframes[] > camera.path > cameraPreset > static`.
 */
export function resolveActiveCameraMode(params: {
  hasCameraKeyframes: boolean;
  hasCameraPath: boolean;
  hasCameraPreset: boolean;
}): Webgl3dActiveCameraMode {
  if (params.hasCameraKeyframes) return 'keyframes';
  if (params.hasCameraPath) return 'path';
  if (params.hasCameraPreset) return 'preset';
  return 'static';
}

export function normalizeWebgl3dCameraDrift(
  raw: unknown,
): NormalizedWebgl3dCameraDrift {
  if (raw === false || raw === null || raw === undefined) {
    return { enabled: false, amp: 0, freq: 0.45, seed: 17 };
  }
  if (raw === true) {
    return { enabled: true, amp: 0.08, freq: 0.45, seed: 17 };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: false, amp: 0, freq: 0.45, seed: 17 };
  }
  const obj = raw as Webgl3dCameraDriftSpec;
  const amp = clampNumeric(pickNumericOverride(obj.amp, 0, 0), 0, 1.5);
  const freq = clampNumeric(pickNumericOverride(obj.freq, 0.45, 0.45), 0.05, 6);
  const seed = isFiniteNumber(obj.seed) ? obj.seed : 17;
  const enabled = obj.enabled !== false && amp > 1e-6;
  return { enabled, amp, freq, seed };
}

/**
 * Pure seek-deterministic zero-alloc drone handheld micro-drift evaluator.
 * `amp: 0` or `enabled: false` always evaluates to exact `(0, 0, 0)`.
 */
export function evaluateCameraDriftInto(
  drift: NormalizedWebgl3dCameraDrift,
  timeSec: number,
  out: Webgl3dCameraDriftOut,
): Webgl3dCameraDriftOut {
  if (!drift.enabled || drift.amp <= 1e-6) {
    out.posX = 0;
    out.posY = 0;
    out.posZ = 0;
    return out;
  }
  const t = isFiniteNumber(timeSec) ? timeSec : 0;
  const w = Math.PI * 2 * drift.freq;
  const ph = drift.seed * 1.37;
  const amp = drift.amp;
  out.posX = clampNumeric(
    amp * (Math.sin(t * w + ph) * 0.72 + Math.sin(t * w * 1.618 + ph * 2.1) * 0.28),
    -amp,
    amp,
  );
  out.posY = clampNumeric(
    amp * 0.65 * (Math.cos(t * w * 0.87 + ph * 1.3) * 0.7 + Math.sin(t * w * 1.93 + ph * 0.5) * 0.3),
    -amp,
    amp,
  );
  out.posZ = clampNumeric(
    amp * 0.5 * Math.cos(t * w * 1.13 + ph * 0.9),
    -amp,
    amp,
  );
  return out;
}

export function normalizeWebgl3dToneMapping(
  rawToneMapping: unknown,
  rawExposure: unknown,
): NormalizedWebgl3dToneMapping {
  const tmKey = typeof rawToneMapping === 'string' ? rawToneMapping.trim().toLowerCase() : '';
  const hasExplicitExp = isFiniteNumber(rawExposure);
  const clampedExp = hasExplicitExp ? clampNumeric(rawExposure as number, 0.5, 2.0) : null;
  if (tmKey === 'none') {
    return { mode: 'none', exposure: clampedExp ?? 1.0 };
  }
  if (tmKey === 'aces' || tmKey === 'aces_filmic' || tmKey === 'acesfilmic') {
    return { mode: 'aces', exposure: clampedExp ?? 1.0 };
  }
  return { mode: 'default', exposure: clampedExp };
}

export function normalizeWebgl3dCameraPath(
  raw: Webgl3dCameraPathSpec | undefined,
  rawLookAtPath?: Webgl3dPathPointInput[],
  rawDrift?: boolean | Webgl3dCameraDriftSpec,
): NormalizedWebgl3dCameraPath {
  const drift = normalizeWebgl3dCameraDrift(
    rawDrift !== undefined
      ? rawDrift
      : raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Webgl3dCameraPathSpec).drift
        : undefined,
  );
  const empty: NormalizedWebgl3dCameraPath = {
    enabled: false,
    waypoints: [],
    lookAtPath: [],
    tension: 0.5,
    closed: false,
    easing: 'smoothstep',
    cubicBezier: null,
    bankStrength: 0,
    maxRollDeg: 18,
    rollDeg: 0,
    lookAhead: 0.04,
    fov: null,
    drift,
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty;
  if (raw.enabled === false) return empty;

  const waypoints = normalizePathPointArray(raw.waypoints ?? raw.points, WEBGL3D_MAX_CAMERA_WAYPOINTS);
  if (isDegeneratePathPolyline(waypoints)) return empty;

  const lookAtPath = normalizePathPointArray(
    raw.lookAtPath ?? rawLookAtPath,
    WEBGL3D_MAX_CAMERA_WAYPOINTS,
  );
  const tension = clampNumeric(isFiniteNumber(raw.tension) ? raw.tension : 0.5, 0, 1);
  const closed = raw.closed === true;
  const cubicBezier = normalizeCubicBezier(raw.cubicBezier);
  const easing = cubicBezier && raw.easing === undefined ? 'cubicBezier' : normalizeEasingName(raw.easing);
  const bankStrength = clampNumeric(isFiniteNumber(raw.bankStrength) ? raw.bankStrength : 0, 0, 2);
  const maxRollDeg = clampNumeric(
    isFiniteNumber(raw.maxRollDeg) ? Math.abs(raw.maxRollDeg) : 18,
    0,
    WEBGL3D_CAMERA_ROLL_MAX,
  );
  const rollDeg = clampNumeric(
    isFiniteNumber(raw.rollDeg) ? raw.rollDeg : 0,
    WEBGL3D_CAMERA_ROLL_MIN,
    WEBGL3D_CAMERA_ROLL_MAX,
  );
  const lookAhead = clampNumeric(isFiniteNumber(raw.lookAhead) ? raw.lookAhead : 0.04, 0.005, 0.25);
  const fov = isFiniteNumber(raw.fov) ? clampNumeric(raw.fov, 18, 95) : null;

  return {
    enabled: true,
    waypoints,
    lookAtPath,
    tension,
    closed,
    easing,
    cubicBezier,
    bankStrength,
    maxRollDeg,
    rollDeg,
    lookAhead,
    fov,
    drift,
  };
}

export function normalizeWebgl3dCameraKeyframes(
  raw: Webgl3dCameraKeyframeSpec[] | undefined,
): NormalizedWebgl3dCameraKeyframe[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const out: NormalizedWebgl3dCameraKeyframe[] = [];
  const limit = Math.min(raw.length, WEBGL3D_MAX_CAMERA_KEYFRAMES);
  for (let i = 0; i < limit; i++) {
    const k = raw[i];
    if (!k || typeof k !== 'object' || !isFiniteNumber(k.t)) continue;
    const cubicBezier = normalizeCubicBezier(k.cubicBezier);
    out.push({
      t: clampNumeric(k.t, 0, 1),
      position: k.position !== undefined ? parsePointTuple(k.position) : null,
      target: k.target !== undefined ? parsePointTuple(k.target) : null,
      fov: isFiniteNumber(k.fov) ? clampNumeric(k.fov, 18, 95) : null,
      rollDeg: isFiniteNumber(k.rollDeg)
        ? clampNumeric(k.rollDeg, WEBGL3D_CAMERA_ROLL_MIN, WEBGL3D_CAMERA_ROLL_MAX)
        : null,
      easing: cubicBezier && k.easing === undefined ? 'cubicBezier' : normalizeEasingName(k.easing),
      cubicBezier,
    });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

/**
 * Zero-allocation seek-deterministic evaluator for `cameraKeyframes[]`.
 */
export function evaluateWebgl3dCameraKeyframesInto(
  kfs: ReadonlyArray<NormalizedWebgl3dCameraKeyframe>,
  rawT: number,
  basePos: readonly [number, number, number],
  baseTarget: readonly [number, number, number],
  baseFov: number,
  out: Webgl3dCameraPathEvalOut,
): Webgl3dCameraPathEvalOut {
  out.posX = basePos[0];
  out.posY = basePos[1];
  out.posZ = basePos[2];
  out.targetX = baseTarget[0];
  out.targetY = baseTarget[1];
  out.targetZ = baseTarget[2];
  out.rollDeg = 0;
  out.fov = baseFov;
  out.hasFov = false;

  if (!kfs || kfs.length === 0) return out;
  const ct = clampNumeric(isFiniteNumber(rawT) ? rawT : 0, 0, 1);

  if (kfs.length === 1 || ct <= kfs[0].t) {
    const k = kfs[0];
    if (k.position) {
      out.posX = k.position[0];
      out.posY = k.position[1];
      out.posZ = k.position[2];
    }
    if (k.target) {
      out.targetX = k.target[0];
      out.targetY = k.target[1];
      out.targetZ = k.target[2];
    }
    if (k.rollDeg !== null) out.rollDeg = clampNumeric(k.rollDeg, WEBGL3D_CAMERA_ROLL_MIN, WEBGL3D_CAMERA_ROLL_MAX);
    if (k.fov !== null) {
      out.fov = k.fov;
      out.hasFov = true;
    }
    return out;
  }

  const last = kfs[kfs.length - 1];
  if (ct >= last.t) {
    if (last.position) {
      out.posX = last.position[0];
      out.posY = last.position[1];
      out.posZ = last.position[2];
    }
    if (last.target) {
      out.targetX = last.target[0];
      out.targetY = last.target[1];
      out.targetZ = last.target[2];
    }
    if (last.rollDeg !== null) out.rollDeg = clampNumeric(last.rollDeg, WEBGL3D_CAMERA_ROLL_MIN, WEBGL3D_CAMERA_ROLL_MAX);
    if (last.fov !== null) {
      out.fov = last.fov;
      out.hasFov = true;
    }
    return out;
  }

  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (ct >= a.t && ct <= b.t) {
      const span = b.t - a.t;
      const frac = span > 1e-6 ? evaluateCameraPathEasing((ct - a.t) / span, b.easing, b.cubicBezier) : 1;

      const ax = a.position ? a.position[0] : basePos[0];
      const ay = a.position ? a.position[1] : basePos[1];
      const az = a.position ? a.position[2] : basePos[2];
      const bx = b.position ? b.position[0] : ax;
      const by = b.position ? b.position[1] : ay;
      const bz = b.position ? b.position[2] : az;
      out.posX = ax + (bx - ax) * frac;
      out.posY = ay + (by - ay) * frac;
      out.posZ = az + (bz - az) * frac;

      const tax = a.target ? a.target[0] : baseTarget[0];
      const tay = a.target ? a.target[1] : baseTarget[1];
      const taz = a.target ? a.target[2] : baseTarget[2];
      const tbx = b.target ? b.target[0] : tax;
      const tby = b.target ? b.target[1] : tay;
      const tbz = b.target ? b.target[2] : taz;
      out.targetX = tax + (tbx - tax) * frac;
      out.targetY = tay + (tby - tay) * frac;
      out.targetZ = taz + (tbz - taz) * frac;

      const rA = a.rollDeg !== null ? a.rollDeg : 0;
      const rB = b.rollDeg !== null ? b.rollDeg : rA;
      out.rollDeg = clampNumeric(rA + (rB - rA) * frac, WEBGL3D_CAMERA_ROLL_MIN, WEBGL3D_CAMERA_ROLL_MAX);

      if (a.fov !== null || b.fov !== null) {
        const fA = a.fov !== null ? a.fov : baseFov;
        const fB = b.fov !== null ? b.fov : fA;
        out.fov = clampNumeric(fA + (fB - fA) * frac, 18, 95);
        out.hasFov = true;
      }
      return out;
    }
  }
  return out;
}

/**
 * Computes deterministic banking roll angle from horizontal curve curvature,
 * clamped strictly to `[-maxRollDeg..maxRollDeg]` within global `[-35..35°]`.
 */
export function evaluateCameraBankRollDeg(
  tanX: number,
  tanZ: number,
  nextTanX: number,
  nextTanZ: number,
  bankStrength: number,
  maxRollDeg: number,
  baseRollDeg = 0,
): number {
  const safeMax = clampNumeric(Math.abs(maxRollDeg), 0, WEBGL3D_CAMERA_ROLL_MAX);
  let bank = 0;
  if (bankStrength > 0.001) {
    const l1 = Math.hypot(tanX, tanZ);
    const l2 = Math.hypot(nextTanX, nextTanZ);
    if (l1 > 1e-4 && l2 > 1e-4) {
      const ux = tanX / l1;
      const uz = tanZ / l1;
      const vx = nextTanX / l2;
      const vz = nextTanZ / l2;
      const crossY = ux * vz - uz * vx;
      bank = clampNumeric(crossY * bankStrength * 90, -safeMax, safeMax);
    }
  }
  return clampNumeric(baseRollDeg + bank, WEBGL3D_CAMERA_ROLL_MIN, WEBGL3D_CAMERA_ROLL_MAX);
}

export function normalizeWebgl3dWorldAnchors(
  raw: Webgl3dWorldAnchorSpec[] | undefined,
  maxAnchors = WEBGL3D_MAX_WORLD_ANCHORS,
): NormalizedWebgl3dWorldAnchor[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const out: NormalizedWebgl3dWorldAnchor[] = [];
  const cap =
    typeof maxAnchors === 'number' && Number.isFinite(maxAnchors) && maxAnchors >= 1
      ? Math.round(maxAnchors)
      : WEBGL3D_MAX_WORLD_ANCHORS;
  const limit = Math.min(raw.length, cap);
  for (let i = 0; i < limit; i++) {
    const a = raw[i];
    if (!a || typeof a !== 'object') continue;
    const label = typeof a.label === 'string' ? a.label.trim().slice(0, 64) : '';
    const sublabel = typeof a.sublabel === 'string' ? a.sublabel.trim().slice(0, 48) : '';
    const meshId = typeof a.meshId === 'string' && a.meshId.trim() ? a.meshId.trim() : null;
    const position = parsePointTuple(a.position, WEBGL3D_CAMERA_COORD_LIMIT) ?? [0, 0, 0];
    const offset = parsePointTuple(a.offset, WEBGL3D_CAMERA_COORD_LIMIT) ?? [0, 0, 0];
    const atWord =
      typeof a.atWord === 'string' && a.atWord.trim()
        ? a.atWord.trim()
        : a.atWord && typeof a.atWord === 'object' && !Array.isArray(a.atWord)
          ? a.atWord
          : null;
    out.push({
      id: typeof a.id === 'string' && a.id.trim() ? a.id.trim() : `anchor_${i}`,
      position,
      meshId,
      offset,
      label,
      sublabel,
      atWord,
      pinColor: sanitizeStrictHex6(a.pinColor, '#F59E0B'),
      bgColor: sanitizeStrictHex6(a.bgColor, '#0F172A'),
      textColor: sanitizeStrictHex6(a.textColor, '#F8FAFC'),
      opacity: clampNumeric(isFiniteNumber(a.opacity) ? a.opacity : 0.94, 0, 1),
      leaderLenPx: clampNumeric(isFiniteNumber(a.leaderLenPx) ? a.leaderLenPx : 44, 0, 180),
      clampToSafeZone: a.clampToSafeZone !== false,
      fadeBehind: a.fadeBehind !== false,
      hideWhenOffScreen: a.hideWhenOffScreen === true,
    });
  }
  return out;
}

/**
 * Projects NDC coordinates (`-1..1`) into normalized 2D screen coordinates (`0..1`) with
 * behind-camera `ndcZ` fade, optional safe-zone clamping, and `atWord` opacity sync.
 */
export function projectWorldAnchorNdcToScreenInto(
  ndcX: number,
  ndcY: number,
  ndcZ: number,
  spec: NormalizedWebgl3dWorldAnchor,
  wordOpacity: number,
  out: ProjectedWorldAnchor,
): ProjectedWorldAnchor {
  out.id = spec.id;
  out.label = spec.label;
  out.sublabel = spec.sublabel;
  out.ndcZ = ndcZ;
  out.pinColor = spec.pinColor;
  out.bgColor = spec.bgColor;
  out.textColor = spec.textColor;
  out.leaderLenPx = spec.leaderLenPx;
  out.clamped = false;

  const finiteNdc = Number.isFinite(ndcX) && Number.isFinite(ndcY) && Number.isFinite(ndcZ);
  if (!finiteNdc) {
    out.x = 0.5;
    out.y = 0.5;
    out.visible = false;
    out.opacity = 0;
    return out;
  }

  let sx = ndcX * 0.5 + 0.5;
  let sy = 0.5 - ndcY * 0.5;

  const behind = ndcZ > 1 || ndcZ < -1;
  if (behind && spec.fadeBehind) {
    out.x = sx;
    out.y = sy;
    out.visible = false;
    out.opacity = 0;
    return out;
  }

  if (spec.hideWhenOffScreen && (ndcX < -1 || ndcX > 1 || ndcY < -1 || ndcY > 1)) {
    out.x = sx;
    out.y = sy;
    out.visible = false;
    out.opacity = 0;
    return out;
  }

  let frustumFade = 1;
  if (ndcZ > 0.998 && spec.fadeBehind) {
    frustumFade = clampNumeric((1 - ndcZ) / 0.002, 0, 1);
  }

  if (spec.clampToSafeZone) {
    const cx = clampNumeric(sx, WEBGL3D_SAFE_ZONE_X_MIN, WEBGL3D_SAFE_ZONE_X_MAX);
    const cy = clampNumeric(sy, WEBGL3D_SAFE_ZONE_Y_MIN, WEBGL3D_SAFE_ZONE_Y_MAX);
    if (Math.abs(cx - sx) > 1e-4 || Math.abs(cy - sy) > 1e-4) {
      out.clamped = true;
    }
    sx = cx;
    sy = cy;
  } else {
    const margin = 0.08;
    const dx = sx < 0 ? -sx : sx > 1 ? sx - 1 : 0;
    const dy = sy < 0 ? -sy : sy > 1 ? sy - 1 : 0;
    const over = Math.max(dx, dy);
    if (over >= margin) {
      frustumFade = 0;
    } else if (over > 0) {
      frustumFade *= 1 - over / margin;
    }
  }

  const finalOpacity = clampNumeric(spec.opacity * frustumFade * clampNumeric(wordOpacity, 0, 1), 0, 1);
  out.x = sx;
  out.y = sy;
  out.opacity = finalOpacity;
  out.visible = finalOpacity > 0.01;
  return out;
}

/**
 * Lightweight Canvas 2D renderer for projected 3D-to-2D callout pins, leader lines, and badges.
 */
export function drawProjectedWorldAnchors(
  ctx: CanvasRenderingContext2D,
  anchors: ReadonlyArray<ProjectedWorldAnchor>,
  width: number,
  height: number,
): void {
  if (!anchors || anchors.length === 0) return;
  const scale = Math.max(0.65, Math.min(1.6, Math.min(width, height) / 720));

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (!a.visible || a.opacity <= 0.01) continue;

    const px = a.x * width;
    const py = a.y * height;
    const leaderPx = a.leaderLenPx * scale;
    const dotR = 5.5 * scale;

    ctx.save();
    ctx.globalAlpha = clampNumeric(a.opacity, 0, 1);

    // Pin dot with subtle outer ring
    ctx.beginPath();
    ctx.arc(px, py, dotR * 1.8, 0, Math.PI * 2);
    ctx.fillStyle = a.bgColor;
    ctx.fill();
    ctx.lineWidth = 2 * scale;
    ctx.strokeStyle = a.pinColor;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(px, py, dotR, 0, Math.PI * 2);
    ctx.fillStyle = a.pinColor;
    ctx.fill();

    if (a.label || a.sublabel) {
      const hasSub = a.sublabel.length > 0;
      const titleFontPx = Math.round(16 * scale);
      const subFontPx = Math.round(12 * scale);
      ctx.font = `700 ${titleFontPx}px sans-serif`;
      const titleW = a.label ? ctx.measureText(a.label).width : 0;
      ctx.font = `500 ${subFontPx}px sans-serif`;
      const subW = hasSub ? ctx.measureText(a.sublabel).width : 0;
      const padX = 12 * scale;
      const padY = 8 * scale;
      const boxW = Math.max(titleW, subW) + padX * 2;
      const boxH =
        (a.label ? titleFontPx * 1.15 : 0) +
        (hasSub ? subFontPx * 1.2 + (a.label ? 2 * scale : 0) : 0) +
        padY * 2;

      const badgeBottomY = Math.max(boxH + 8, py - leaderPx);
      const bx = clampNumeric(px - boxW * 0.5, 8, Math.max(8, width - boxW - 8));
      const by = badgeBottomY - boxH;

      // Leader line
      if (leaderPx > 2) {
        ctx.beginPath();
        ctx.moveTo(px, py - dotR * 1.8);
        ctx.lineTo(px, badgeBottomY);
        ctx.lineWidth = 2 * scale;
        ctx.strokeStyle = a.pinColor;
        ctx.stroke();
      }

      // Badge container
      const rad = 8 * scale;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(bx, by, boxW, boxH, rad);
      } else {
        ctx.rect(bx, by, boxW, boxH);
      }
      ctx.fillStyle = a.bgColor;
      ctx.fill();
      ctx.lineWidth = 1.5 * scale;
      ctx.strokeStyle = a.pinColor;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = a.textColor;
      let cursorY = by + padY;
      if (a.label) {
        ctx.font = `700 ${titleFontPx}px sans-serif`;
        ctx.fillText(a.label, bx + boxW * 0.5, cursorY);
        cursorY += titleFontPx * 1.15 + 2 * scale;
      }
      if (hasSub) {
        ctx.font = `500 ${subFontPx}px sans-serif`;
        ctx.fillStyle = a.pinColor;
        ctx.fillText(a.sublabel, bx + boxW * 0.5, cursorY);
      }
    }

    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Phase 7B: Single-draw-call procedural `terrain` & `ribbonPath` (Zero `three` imports)
// ---------------------------------------------------------------------------

export const WEBGL3D_TERRAIN_SEG_DRAFT = 32;
export const WEBGL3D_TERRAIN_SEG_BALANCED = 48;
export const WEBGL3D_TERRAIN_SEG_MASTER = 64;
export const WEBGL3D_RIBBON_SEG_DRAFT = 32;
export const WEBGL3D_RIBBON_SEG_BALANCED = 48;
export const WEBGL3D_RIBBON_SEG_MASTER = 64;
export const WEBGL3D_MAX_TERRAIN_SIZE = 240;
export const WEBGL3D_MAX_TERRAIN_CARVE_POINTS = 32;
export const WEBGL3D_MAX_TERRAIN_CARVE_PATHS = 4;
export const WEBGL3D_MAX_TERRAIN_COLOR_STOPS = 8;
export const WEBGL3D_MAX_TERRAIN_OCTAVES = 5;

export interface Webgl3dTerrainCarveSpec {
  path?: Array<[number, number] | [number, number, number] | { x?: number; y?: number; z?: number }>;
  points?: Array<[number, number] | [number, number, number] | { x?: number; y?: number; z?: number }>;
  width?: number;
  depth?: number;
  bankFalloff?: number;
}

export interface Webgl3dElevationColorStopSpec {
  t?: number;
  height?: number;
  color: string;
}

export interface Webgl3dTerrainSpec {
  width?: number;
  depth?: number;
  height?: number;
  size?: number | [number, number, number];
  segments?: number;
  heightScale?: number;
  baseHeight?: number;
  seed?: number;
  octaves?: number;
  frequency?: number;
  lacunarity?: number;
  persistence?: number;
  flatShading?: boolean;
  carvePath?:
    | Webgl3dTerrainCarveSpec
    | Webgl3dTerrainCarveSpec[]
    | Array<[number, number] | [number, number, number] | { x?: number; y?: number; z?: number }>;
  carveWidth?: number;
  carveDepth?: number;
  bankFalloff?: number;
  elevationColors?: Webgl3dElevationColorStopSpec[];
  microNoise?: boolean | Webgl3dTerrainMicroNoiseSpec;
}

export interface NormalizedWebgl3dTerrainCarve {
  pointsXZ: Array<[number, number]>;
  width: number;
  depth: number;
  bankFalloff: number;
}

export interface NormalizedWebgl3dTerrainColorStop {
  t: number;
  height: number | null;
  color: string;
  r: number;
  g: number;
  b: number;
}

export interface NormalizedWebgl3dTerrainSpec {
  width: number;
  depth: number;
  segments: number;
  heightScale: number;
  baseHeight: number;
  seed: number;
  octaves: number;
  frequency: number;
  lacunarity: number;
  persistence: number;
  flatShading: boolean;
  carvePaths: NormalizedWebgl3dTerrainCarve[];
  elevationColors: NormalizedWebgl3dTerrainColorStop[];
  microNoise: NormalizedWebgl3dTerrainMicroNoise;
}

export interface TerrainHeightmapBuffers {
  positions: Float32Array;
  uvs: Float32Array;
  colors: Float32Array | null;
  indices: Uint16Array | Uint32Array;
  segmentsX: number;
  segmentsZ: number;
  minY: number;
  maxY: number;
}

export interface Webgl3dRibbonPathSpec {
  path?: Webgl3dPathPointInput[];
  width?: number;
  segments?: number;
  tubularSegments?: number;
  bankOffset?: number;
  yOffset?: number;
  uvFlowScale?: number;
  closed?: boolean;
  tension?: number;
}

export interface NormalizedWebgl3dRibbonPathSpec {
  width: number;
  segments: number;
  bankOffset: number;
  yOffset: number;
  uvFlowScale: number;
  closed: boolean;
  tension: number;
}

export interface RibbonStripBuffers {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array | Uint32Array;
}

/**
 * Deterministic `mulberry32` PRNG (matching `phase5CapEfficiency.ts` & `phase4FxAndRig.ts`).
 */
export function mulberry32(seed: number): () => number {
  let a = Math.floor(seed * 10000) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function resolveTerrainSegmentCap(qualityMode?: string | null): number {
  const m = typeof qualityMode === 'string' ? qualityMode.trim().toLowerCase() : '';
  if (m === 'draft') return WEBGL3D_TERRAIN_SEG_DRAFT;
  if (m === 'balanced') return WEBGL3D_TERRAIN_SEG_BALANCED;
  return WEBGL3D_TERRAIN_SEG_MASTER;
}

export function resolveRibbonSegmentCap(qualityMode?: string | null): number {
  const m = typeof qualityMode === 'string' ? qualityMode.trim().toLowerCase() : '';
  if (m === 'draft') return WEBGL3D_RIBBON_SEG_DRAFT;
  if (m === 'balanced') return WEBGL3D_RIBBON_SEG_BALANCED;
  return WEBGL3D_RIBBON_SEG_MASTER;
}

function hex6ToLinearRgb01(hex: string): [number, number, number] {
  const clean = sanitizeStrictHex6(hex, '#808080');
  const n = parseInt(clean.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return [r, g, b];
}

function parseCarvePointXZ(raw: unknown): [number, number] | null {
  if (Array.isArray(raw)) {
    if (raw.length >= 3 && isFiniteNumber(raw[0]) && isFiniteNumber(raw[2])) {
      return [
        clampNumeric(raw[0], -WEBGL3D_MAX_TERRAIN_SIZE, WEBGL3D_MAX_TERRAIN_SIZE),
        clampNumeric(raw[2], -WEBGL3D_MAX_TERRAIN_SIZE, WEBGL3D_MAX_TERRAIN_SIZE),
      ];
    }
    if (raw.length === 2 && isFiniteNumber(raw[0]) && isFiniteNumber(raw[1])) {
      return [
        clampNumeric(raw[0], -WEBGL3D_MAX_TERRAIN_SIZE, WEBGL3D_MAX_TERRAIN_SIZE),
        clampNumeric(raw[1], -WEBGL3D_MAX_TERRAIN_SIZE, WEBGL3D_MAX_TERRAIN_SIZE),
      ];
    }
    return null;
  }
  if (raw && typeof raw === 'object') {
    const o = raw as { x?: unknown; z?: unknown; y?: unknown };
    if (isFiniteNumber(o.x) && isFiniteNumber(o.z)) {
      return [
        clampNumeric(o.x, -WEBGL3D_MAX_TERRAIN_SIZE, WEBGL3D_MAX_TERRAIN_SIZE),
        clampNumeric(o.z, -WEBGL3D_MAX_TERRAIN_SIZE, WEBGL3D_MAX_TERRAIN_SIZE),
      ];
    }
    if (isFiniteNumber(o.x) && isFiniteNumber(o.y)) {
      return [
        clampNumeric(o.x, -WEBGL3D_MAX_TERRAIN_SIZE, WEBGL3D_MAX_TERRAIN_SIZE),
        clampNumeric(o.y, -WEBGL3D_MAX_TERRAIN_SIZE, WEBGL3D_MAX_TERRAIN_SIZE),
      ];
    }
  }
  return null;
}

function parseCarveEntry(
  raw: unknown,
  defaultWidth: number,
  defaultDepth: number,
  defaultFalloff: number,
): NormalizedWebgl3dTerrainCarve | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Webgl3dTerrainCarveSpec;
  const rawPts = Array.isArray(o.path) ? o.path : Array.isArray(o.points) ? o.points : null;
  if (!rawPts || rawPts.length < 2) return null;
  const pointsXZ: Array<[number, number]> = [];
  for (let i = 0; i < rawPts.length && pointsXZ.length < WEBGL3D_MAX_TERRAIN_CARVE_POINTS; i++) {
    const p = parseCarvePointXZ(rawPts[i]);
    if (!p) continue;
    if (pointsXZ.length > 0) {
      const prev = pointsXZ[pointsXZ.length - 1];
      if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 1e-4) continue;
    }
    pointsXZ.push(p);
  }
  if (pointsXZ.length < 2) return null;
  return {
    pointsXZ,
    width: clampNumeric(isFiniteNumber(o.width) ? o.width : defaultWidth, 0.2, 80),
    depth: clampNumeric(isFiniteNumber(o.depth) ? o.depth : defaultDepth, 0, 40),
    bankFalloff: clampNumeric(isFiniteNumber(o.bankFalloff) ? o.bankFalloff : defaultFalloff, 0.1, 60),
  };
}

function isPointLike(v: unknown): boolean {
  if (Array.isArray(v)) return true;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return !('path' in o) && !('points' in o) && ('x' in o || 'z' in o);
  }
  return false;
}

export function normalizeWebgl3dTerrainSpec(
  raw: Webgl3dTerrainSpec | undefined,
  qualityMode?: string | null,
): NormalizedWebgl3dTerrainSpec {
  const s = raw && typeof raw === 'object' ? raw : {};
  const arr = Array.isArray(s.size) ? s.size : null;
  const scalar = isFiniteNumber(s.size) ? s.size : 24;
  const segCap = resolveTerrainSegmentCap(qualityMode);
  const rawSegs = isFiniteNumber(s.segments) ? Math.round(s.segments) : Math.min(48, segCap);
  const segments = Math.round(clampNumeric(rawSegs, 4, segCap));

  const width = clampNumeric(
    isFiniteNumber(s.width) ? s.width : arr && isFiniteNumber(arr[0]) ? arr[0] : scalar,
    1,
    WEBGL3D_MAX_TERRAIN_SIZE,
  );
  const depth = clampNumeric(
    isFiniteNumber(s.depth) ? s.depth : arr && isFiniteNumber(arr[2]) ? arr[2] : scalar,
    1,
    WEBGL3D_MAX_TERRAIN_SIZE,
  );
  const heightScale = clampNumeric(
    isFiniteNumber(s.heightScale)
      ? s.heightScale
      : isFiniteNumber(s.height)
        ? s.height
        : 4.5,
    0,
    60,
  );
  const baseHeight = clampNumeric(isFiniteNumber(s.baseHeight) ? s.baseHeight : 0, -40, 40);
  const seed = isFiniteNumber(s.seed) ? s.seed : 42;
  const octaves = Math.round(clampNumeric(isFiniteNumber(s.octaves) ? s.octaves : 4, 1, WEBGL3D_MAX_TERRAIN_OCTAVES));
  const frequency = clampNumeric(isFiniteNumber(s.frequency) ? s.frequency : 0.08, 0.005, 1.5);
  const lacunarity = clampNumeric(isFiniteNumber(s.lacunarity) ? s.lacunarity : 2.0, 1.2, 4.0);
  const persistence = clampNumeric(isFiniteNumber(s.persistence) ? s.persistence : 0.5, 0.1, 0.9);
  const flatShading = s.flatShading === true;

  const defaultCarveWidth = clampNumeric(isFiniteNumber(s.carveWidth) ? s.carveWidth : 3.2, 0.2, 80);
  const defaultCarveDepth = clampNumeric(isFiniteNumber(s.carveDepth) ? s.carveDepth : 2.0, 0, 40);
  const defaultBankFalloff = clampNumeric(isFiniteNumber(s.bankFalloff) ? s.bankFalloff : 3.5, 0.1, 60);

  const carvePaths: NormalizedWebgl3dTerrainCarve[] = [];
  if (Array.isArray(s.carvePath) && s.carvePath.length > 0) {
    if (isPointLike(s.carvePath[0])) {
      const single = parseCarveEntry(
        { path: s.carvePath, width: defaultCarveWidth, depth: defaultCarveDepth, bankFalloff: defaultBankFalloff },
        defaultCarveWidth,
        defaultCarveDepth,
        defaultBankFalloff,
      );
      if (single) carvePaths.push(single);
    } else {
      for (let i = 0; i < s.carvePath.length && carvePaths.length < WEBGL3D_MAX_TERRAIN_CARVE_PATHS; i++) {
        const entry = parseCarveEntry(s.carvePath[i], defaultCarveWidth, defaultCarveDepth, defaultBankFalloff);
        if (entry) carvePaths.push(entry);
      }
    }
  } else if (s.carvePath && typeof s.carvePath === 'object') {
    const entry = parseCarveEntry(s.carvePath, defaultCarveWidth, defaultCarveDepth, defaultBankFalloff);
    if (entry) carvePaths.push(entry);
  }

  const elevationColors: NormalizedWebgl3dTerrainColorStop[] = [];
  if (Array.isArray(s.elevationColors) && s.elevationColors.length > 0) {
    const rawStops = s.elevationColors.slice(0, WEBGL3D_MAX_TERRAIN_COLOR_STOPS);
    for (let i = 0; i < rawStops.length; i++) {
      const st = rawStops[i];
      if (!st || typeof st !== 'object') continue;
      if (typeof st.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(st.color.trim())) continue;
      const color = st.color.trim().toUpperCase();
      const [r, g, b] = hex6ToLinearRgb01(color);
      const hasT = isFiniteNumber(st.t);
      const hasH = isFiniteNumber(st.height);
      const tVal = hasT ? clampNumeric(st.t!, 0, 1) : i / Math.max(1, rawStops.length - 1);
      elevationColors.push({
        t: tVal,
        height: hasH ? st.height! : null,
        color,
        r,
        g,
        b,
      });
    }
    elevationColors.sort((a, b) => {
      if (a.height !== null && b.height !== null) return a.height - b.height;
      return a.t - b.t;
    });
  }

  return {
    width,
    depth,
    segments,
    heightScale,
    baseHeight,
    seed,
    octaves,
    frequency,
    lacunarity,
    persistence,
    flatShading,
    carvePaths,
    elevationColors,
    microNoise: normalizeWebgl3dTerrainMicroNoise(s.microNoise),
  };
}

function buildValueNoiseGrid(seed: number, gridSize = 64): Float32Array {
  const rng = mulberry32(seed);
  const grid = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rng();
  }
  return grid;
}

function samplePeriodicValueNoise2D(grid: Float32Array, gridSize: number, x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const mask = gridSize - 1;
  const x0 = xi & mask;
  const x1 = (xi + 1) & mask;
  const z0 = zi & mask;
  const z1 = (zi + 1) & mask;
  const a = grid[z0 * gridSize + x0];
  const b = grid[z0 * gridSize + x1];
  const c = grid[z1 * gridSize + x0];
  const d = grid[z1 * gridSize + x1];
  const ab = a + (b - a) * u;
  const cd = c + (d - c) * u;
  return ab + (cd - ab) * v;
}

function distToSegmentXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-8) return Math.hypot(px - ax, pz - az);
  const t = clampNumeric(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function evaluateElevationColorRgb(
  stops: ReadonlyArray<NormalizedWebgl3dTerrainColorStop>,
  y: number,
  minY: number,
  maxY: number,
): [number, number, number] {
  const useHeight = stops.every((s) => s.height !== null);
  const span = Math.max(1e-5, maxY - minY);
  const val = useHeight ? y : clampNumeric((y - minY) / span, 0, 1);
  const getKey = (s: NormalizedWebgl3dTerrainColorStop) => (useHeight ? s.height! : s.t);
  if (stops.length === 1 || val <= getKey(stops[0])) {
    return [stops[0].r, stops[0].g, stops[0].b];
  }
  const last = stops[stops.length - 1];
  if (val >= getKey(last)) {
    return [last.r, last.g, last.b];
  }
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    const ka = getKey(a);
    const kb = getKey(b);
    if (val >= ka && val <= kb) {
      const f = kb - ka > 1e-6 ? clampNumeric((val - ka) / (kb - ka), 0, 1) : 1;
      return [a.r + (b.r - a.r) * f, a.g + (b.g - a.g) * f, a.b + (b.b - a.b) * f];
    }
  }
  return [last.r, last.g, last.b];
}

const TERRAIN_NOISE_GRID_CACHE = new Map<number, Float32Array>();

function getCachedTerrainNoiseGrid(seed: number): Float32Array {
  const cached = TERRAIN_NOISE_GRID_CACHE.get(seed);
  if (cached) return cached;
  const grid = buildValueNoiseGrid(seed, 64);
  if (TERRAIN_NOISE_GRID_CACHE.size >= 16) {
    const firstKey = TERRAIN_NOISE_GRID_CACHE.keys().next().value;
    if (firstKey !== undefined) {
      TERRAIN_NOISE_GRID_CACHE.delete(firstKey);
    }
  }
  TERRAIN_NOISE_GRID_CACHE.set(seed, grid);
  return grid;
}

export interface MountedTerrainSampler {
  spec: NormalizedWebgl3dTerrainSpec;
  grid: Float32Array;
  posX: number;
  posY: number;
  posZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

export function evaluateTerrainHeightAtXZ(
  spec: NormalizedWebgl3dTerrainSpec,
  grid: Float32Array,
  x: number,
  z: number,
): number {
  let amp = 1;
  let freq = spec.frequency;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < spec.octaves; o++) {
    sum += samplePeriodicValueNoise2D(grid, 64, x * freq + o * 17.3, z * freq + o * 31.7) * amp;
    norm += amp;
    amp *= spec.persistence;
    freq *= spec.lacunarity;
  }
  let y = spec.baseHeight + (norm > 0 ? sum / norm : 0) * spec.heightScale;

  if (spec.carvePaths.length > 0) {
    let totalCarve = 0;
    for (let ci = 0; ci < spec.carvePaths.length; ci++) {
      const cp = spec.carvePaths[ci];
      if (cp.depth <= 0) continue;
      const pts = cp.pointsXZ;
      let minDist = Infinity;
      for (let pi = 0; pi < pts.length - 1; pi++) {
        const d = distToSegmentXZ(x, z, pts[pi][0], pts[pi][1], pts[pi + 1][0], pts[pi + 1][1]);
        if (d < minDist) minDist = d;
      }
      const innerR = cp.width * 0.5;
      const outerR = innerR + cp.bankFalloff;
      if (minDist <= innerR) {
        totalCarve = Math.max(totalCarve, cp.depth);
      } else if (minDist < outerR) {
        const t = (minDist - innerR) / Math.max(1e-4, cp.bankFalloff);
        const smooth = 1 - t * t * (3 - 2 * t);
        totalCarve = Math.max(totalCarve, cp.depth * smooth);
      }
    }
    y -= totalCarve;
  }
  return y;
}

/**
 * Zero-alloc terrain height query for a mounted scene terrain sampler (world XZ -> world Y).
 */
export function sampleMountedTerrainHeight(
  sampler: MountedTerrainSampler,
  worldX: number,
  worldZ: number,
): number {
  const localX = (worldX - sampler.posX) / sampler.scaleX;
  const localZ = (worldZ - sampler.posZ) / sampler.scaleZ;
  const localY = evaluateTerrainHeightAtXZ(sampler.spec, sampler.grid, localX, localZ);
  return sampler.posY + sampler.scaleY * localY;
}

function isNormalizedTerrainSpec(raw: unknown): raw is NormalizedWebgl3dTerrainSpec {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Partial<NormalizedWebgl3dTerrainSpec>;
  return (
    Array.isArray(o.carvePaths) &&
    Array.isArray(o.elevationColors) &&
    isFiniteNumber(o.width) &&
    isFiniteNumber(o.depth) &&
    isFiniteNumber(o.heightScale)
  );
}

/**
 * Pure-TS deterministic terrain height sampler reusing the exact `mulberry32` + `carvePath[]`
 * math from Phase 7B. Accepts a raw `terrain` spec, normalized terrain spec, or terrain mesh spec.
 */
export function sampleTerrainHeight(
  terrainCfg:
    | Webgl3dTerrainSpec
    | NormalizedWebgl3dTerrainSpec
    | (Webgl3dTerrainSpec & {
        terrain?: Webgl3dTerrainSpec;
        position?: Webgl3dPathPointInput;
        scale?: number | Webgl3dPathPointInput;
      })
    | null
    | undefined,
  x: number,
  z: number,
  qualityMode?: string | null,
): number {
  if (!terrainCfg || typeof terrainCfg !== 'object') return 0;
  const qx = isFiniteNumber(x) ? x : 0;
  const qz = isFiniteNumber(z) ? z : 0;

  let normSpec: NormalizedWebgl3dTerrainSpec;
  let posX = 0;
  let posY = 0;
  let posZ = 0;
  let scaleX = 1;
  let scaleY = 1;
  let scaleZ = 1;

  if (isNormalizedTerrainSpec(terrainCfg)) {
    normSpec = terrainCfg;
  } else {
    const rec = terrainCfg as Webgl3dTerrainSpec & {
      terrain?: Webgl3dTerrainSpec;
      position?: unknown;
      scale?: unknown;
    };
    const merged: Webgl3dTerrainSpec = rec.terrain ? { ...rec, ...rec.terrain } : rec;
    normSpec = normalizeWebgl3dTerrainSpec(merged, qualityMode);
    if (rec.position !== undefined) {
      const p = parsePointTuple(rec.position, 500);
      if (p) {
        posX = p[0];
        posY = p[1];
        posZ = p[2];
      }
    }
    if (isFiniteNumber(rec.scale)) {
      const s = Math.abs(rec.scale) > 1e-4 ? rec.scale : 1;
      scaleX = s;
      scaleY = s;
      scaleZ = s;
    } else if (rec.scale !== undefined) {
      const s = parsePointTuple(rec.scale, 100);
      if (s) {
        scaleX = Math.abs(s[0]) > 1e-4 ? s[0] : 1;
        scaleY = Math.abs(s[1]) > 1e-4 ? s[1] : 1;
        scaleZ = Math.abs(s[2]) > 1e-4 ? s[2] : 1;
      }
    }
  }

  const grid = getCachedTerrainNoiseGrid(normSpec.seed);
  const localX = (qx - posX) / scaleX;
  const localZ = (qz - posZ) / scaleZ;
  return posY + scaleY * evaluateTerrainHeightAtXZ(normSpec, grid, localX, localZ);
}

/**
 * Extracts a reusable terrain sampler from the first `geometry: "terrain"` mesh in `meshes[]`.
 */
export function extractMountedTerrainSampler(
  meshes: ReadonlyArray<Record<string, unknown>>,
  qualityMode?: string | null,
): MountedTerrainSampler | null {
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    if (!m || typeof m !== 'object' || m.geometry !== 'terrain') continue;
    const rawSub = m.terrain && typeof m.terrain === 'object' ? (m.terrain as Webgl3dTerrainSpec) : undefined;
    const merged: Webgl3dTerrainSpec = {
      width: m.width as number | undefined,
      depth: m.depth as number | undefined,
      height: m.height as number | undefined,
      size: m.size as Webgl3dTerrainSpec['size'],
      segments: m.segments as number | undefined,
      heightScale: m.heightScale as number | undefined,
      baseHeight: m.baseHeight as number | undefined,
      seed: m.seed as number | undefined,
      octaves: m.octaves as number | undefined,
      frequency: m.frequency as number | undefined,
      lacunarity: m.lacunarity as number | undefined,
      persistence: m.persistence as number | undefined,
      flatShading: m.flatShading as boolean | undefined,
      carvePath: m.carvePath as Webgl3dTerrainSpec['carvePath'],
      carveWidth: m.carveWidth as number | undefined,
      carveDepth: m.carveDepth as number | undefined,
      bankFalloff: m.bankFalloff as number | undefined,
      elevationColors: m.elevationColors as Webgl3dTerrainSpec['elevationColors'],
      ...(rawSub || {}),
    };
    const spec = normalizeWebgl3dTerrainSpec(merged, qualityMode);
    const grid = getCachedTerrainNoiseGrid(spec.seed);
    let posX = 0;
    let posY = 0;
    let posZ = 0;
    if (m.position !== undefined) {
      const p = parsePointTuple(m.position, 500);
      if (p) {
        posX = p[0];
        posY = p[1];
        posZ = p[2];
      }
    }
    let scaleX = 1;
    let scaleY = 1;
    let scaleZ = 1;
    if (isFiniteNumber(m.scale)) {
      const s = Math.abs(m.scale) > 1e-4 ? m.scale : 1;
      scaleX = s;
      scaleY = s;
      scaleZ = s;
    } else if (m.scale !== undefined) {
      const s = parsePointTuple(m.scale, 100);
      if (s) {
        scaleX = Math.abs(s[0]) > 1e-4 ? s[0] : 1;
        scaleY = Math.abs(s[1]) > 1e-4 ? s[1] : 1;
        scaleZ = Math.abs(s[2]) > 1e-4 ? s[2] : 1;
      }
    }
    return { spec, grid, posX, posY, posZ, scaleX, scaleY, scaleZ };
  }
  return null;
}

/**
 * Generates deterministic multi-octave value-noise terrain buffers with optional
 * valley/river `carvePath[]` lowering and `#RRGGBB` elevation vertex colors.
 */
export function buildTerrainHeightmapBuffers(
  spec: NormalizedWebgl3dTerrainSpec,
): TerrainHeightmapBuffers {
  const segX = Math.max(4, Math.round(spec.segments));
  const segZ = segX;
  const cols = segX + 1;
  const rows = segZ + 1;
  const vertCount = cols * rows;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const grid = getCachedTerrainNoiseGrid(spec.seed);

  const halfW = spec.width * 0.5;
  const halfD = spec.depth * 0.5;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let iz = 0; iz < rows; iz++) {
    const vz = iz / segZ;
    const z = -halfD + vz * spec.depth;
    for (let ix = 0; ix < cols; ix++) {
      const ux = ix / segX;
      const x = -halfW + ux * spec.width;
      const y = evaluateTerrainHeightAtXZ(spec, grid, x, z);

      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const vi = iz * cols + ix;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = ux;
      uvs[vi * 2 + 1] = 1 - vz;
    }
  }

  let colors: Float32Array | null = null;
  if (spec.elevationColors.length > 0) {
    colors = new Float32Array(vertCount * 3);
    for (let vi = 0; vi < vertCount; vi++) {
      const [r, g, b] = evaluateElevationColorRgb(spec.elevationColors, positions[vi * 3 + 1], minY, maxY);
      colors[vi * 3] = r;
      colors[vi * 3 + 1] = g;
      colors[vi * 3 + 2] = b;
    }
  }

  const triIndicesCount = segX * segZ * 6;
  const indices = vertCount > 65535 ? new Uint32Array(triIndicesCount) : new Uint16Array(triIndicesCount);
  let ptr = 0;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // Counter-clockwise winding when viewed from +Y so face normals point upward (+Y)
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  return {
    positions,
    uvs,
    colors,
    indices,
    segmentsX: segX,
    segmentsZ: segZ,
    minY: Number.isFinite(minY) ? minY : 0,
    maxY: Number.isFinite(maxY) ? maxY : 0,
  };
}

export function normalizeWebgl3dRibbonPathSpec(
  raw: Webgl3dRibbonPathSpec | undefined,
  qualityMode?: string | null,
): NormalizedWebgl3dRibbonPathSpec {
  const s = raw && typeof raw === 'object' ? raw : {};
  const segCap = resolveRibbonSegmentCap(qualityMode);
  const rawSegs = isFiniteNumber(s.tubularSegments)
    ? Math.round(s.tubularSegments)
    : isFiniteNumber(s.segments)
      ? Math.round(s.segments)
      : Math.min(48, segCap);
  return {
    width: clampNumeric(isFiniteNumber(s.width) ? s.width : 1.5, 0.05, 60),
    segments: Math.round(clampNumeric(rawSegs, 4, segCap)),
    bankOffset: clampNumeric(isFiniteNumber(s.bankOffset) ? s.bankOffset : 0, -40, 40),
    yOffset: clampNumeric(isFiniteNumber(s.yOffset) ? s.yOffset : 0, -20, 20),
    uvFlowScale: clampNumeric(isFiniteNumber(s.uvFlowScale) ? s.uvFlowScale : 1, 0.05, 40),
    closed: s.closed === true,
    tension: clampNumeric(isFiniteNumber(s.tension) ? s.tension : 0.5, 0, 1),
  };
}

/**
 * Pure-TS bank-aligned flat ribbon strip builder with guaranteed unit non-NaN normals and clean `(u, v)` UVs.
 */
export function buildRibbonPathStripBuffers(
  sampledPoints: ReadonlyArray<[number, number, number]>,
  tangents: ReadonlyArray<[number, number, number]>,
  spec: NormalizedWebgl3dRibbonPathSpec,
): RibbonStripBuffers {
  const count = Math.min(sampledPoints.length, tangents.length);
  if (count < 2) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      uvs: new Float32Array(0),
      indices: new Uint16Array(0),
    };
  }
  const vertCount = count * 2;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  // Accumulate arc length for uniform UV scaling along the ribbon
  const arcLen = new Float32Array(count);
  let totalLen = 0;
  for (let i = 1; i < count; i++) {
    const dx = sampledPoints[i][0] - sampledPoints[i - 1][0];
    const dy = sampledPoints[i][1] - sampledPoints[i - 1][1];
    const dz = sampledPoints[i][2] - sampledPoints[i - 1][2];
    totalLen += Math.hypot(dx, dy, dz);
    arcLen[i] = totalLen;
  }
  const denom = totalLen > 1e-5 ? totalLen : count - 1;
  const halfW = spec.width * 0.5;
  const leftOff = spec.bankOffset - halfW;
  const rightOff = spec.bankOffset + halfW;

  for (let i = 0; i < count; i++) {
    const [px, py, pz] = sampledPoints[i];
    let tx = tangents[i][0];
    let ty = tangents[i][1];
    let tz = tangents[i][2];
    const tLen = Math.hypot(tx, ty, tz);
    if (!Number.isFinite(tLen) || tLen < 1e-6) {
      tx = 0;
      ty = 0;
      tz = -1;
    } else {
      tx /= tLen;
      ty /= tLen;
      tz /= tLen;
    }

    // right = normalize(tangent × worldUp(0,1,0)) = (-tz, 0, tx)
    let rx = -tz;
    let ry = 0;
    let rz = tx;
    const rLen = Math.hypot(rx, rz);
    if (!Number.isFinite(rLen) || rLen < 1e-5) {
      rx = 1;
      ry = 0;
      rz = 0;
    } else {
      rx /= rLen;
      rz /= rLen;
    }

    // normal = normalize(right × tangent) so flat river/road faces upward (+Y)
    let nx = ry * tz - rz * ty;
    let ny = rz * tx - rx * tz;
    let nz = rx * ty - ry * tx;
    const nLen = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(nLen) || nLen < 1e-5) {
      nx = 0;
      ny = 1;
      nz = 0;
    } else {
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
    }

    const li = i * 2;
    const ri = li + 1;
    positions[li * 3] = px + rx * leftOff;
    positions[li * 3 + 1] = py + spec.yOffset;
    positions[li * 3 + 2] = pz + rz * leftOff;
    positions[ri * 3] = px + rx * rightOff;
    positions[ri * 3 + 1] = py + spec.yOffset;
    positions[ri * 3 + 2] = pz + rz * rightOff;

    normals[li * 3] = nx;
    normals[li * 3 + 1] = ny;
    normals[li * 3 + 2] = nz;
    normals[ri * 3] = nx;
    normals[ri * 3 + 1] = ny;
    normals[ri * 3 + 2] = nz;

    const u = ((totalLen > 1e-5 ? arcLen[i] : i) / denom) * spec.uvFlowScale;
    uvs[li * 2] = u;
    uvs[li * 2 + 1] = 0;
    uvs[ri * 2] = u;
    uvs[ri * 2 + 1] = 1;
  }

  const segCount = count - 1;
  const indices = vertCount > 65535 ? new Uint32Array(segCount * 6) : new Uint16Array(segCount * 6);
  let ptr = 0;
  for (let i = 0; i < segCount; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices[ptr++] = a;
    indices[ptr++] = b;
    indices[ptr++] = c;
    indices[ptr++] = c;
    indices[ptr++] = b;
    indices[ptr++] = d;
  }

  return { positions, normals, uvs, indices };
}

// ---------------------------------------------------------------------------
// Phase 7C Pure-TS Helpers: instances.motion, sharedWorld, camera.far & cullDistance
// ---------------------------------------------------------------------------

export const WEBGL3D_CAMERA_FAR_MIN = 20;
export const WEBGL3D_CAMERA_FAR_MAX = 400;
export const WEBGL3D_CAMERA_FAR_DEFAULT = 250;
export const WEBGL3D_CULL_DIST_MIN = 1;
export const WEBGL3D_CULL_DIST_MAX = 500;
export const WEBGL3D_MAX_DELTA_MESHES = 16;
export const WEBGL3D_MAX_LIGHT_OVERRIDES = 6;

export type Webgl3dInstanceMotionMode = 'pathFollow' | 'bob' | 'sway' | 'glide' | 'spin';

export interface Webgl3dInstanceMotionSpec {
  enabled?: boolean;
  mode?: Webgl3dInstanceMotionMode | string;
  bobAmp?: number;
  bobFreq?: number;
  swayDeg?: number;
  swayFreq?: number;
  swayAxis?: 'x' | 'z';
  glideSpeed?: number;
  glideAxis?: 'x' | 'y' | 'z';
  glideRange?: number;
  spinDegPerSec?: number | [number, number, number] | { x?: number; y?: number; z?: number };
  pathFollow?: boolean;
  path?: Webgl3dPathPointInput[];
  pathSpeed?: number;
  closed?: boolean;
  alignToTangent?: boolean;
  tension?: number;
  stagger?: number;
  seed?: number;
  phaseSpread?: number;
  snapToTerrain?: boolean;
  yOffset?: number;
}

export interface NormalizedWebgl3dInstanceMotion {
  enabled: boolean;
  mode: Webgl3dInstanceMotionMode | null;
  bobAmp: number;
  bobFreq: number;
  swayRad: number;
  swayFreq: number;
  swayAxis: 'x' | 'z';
  glideSpeed: number;
  glideAxis: 'x' | 'y' | 'z';
  glideRange: number;
  spinRadPerSec: [number, number, number];
  hasSpin: boolean;
  pathFollow: boolean;
  pathPoints: Array<[number, number, number]>;
  pathSpeed: number;
  closed: boolean;
  alignToTangent: boolean;
  tension: number;
  stagger: number;
  seed: number;
  phaseSpread: number;
  snapToTerrain?: boolean;
  yOffset?: number;
}

export interface InstanceMotionEvalOut {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  pathU: number;
}

function toMotionVec3(raw: unknown, fallback: [number, number, number]): [number, number, number] {
  if (isFiniteNumber(raw)) {
    const v = clampNumeric(raw, -720, 720);
    return [0, v, 0];
  }
  if (Array.isArray(raw) && raw.length >= 3) {
    return [
      clampNumeric(isFiniteNumber(raw[0]) ? raw[0] : fallback[0], -720, 720),
      clampNumeric(isFiniteNumber(raw[1]) ? raw[1] : fallback[1], -720, 720),
      clampNumeric(isFiniteNumber(raw[2]) ? raw[2] : fallback[2], -720, 720),
    ];
  }
  if (raw && typeof raw === 'object') {
    const o = raw as { x?: unknown; y?: unknown; z?: unknown };
    return [
      clampNumeric(isFiniteNumber(o.x) ? o.x : fallback[0], -720, 720),
      clampNumeric(isFiniteNumber(o.y) ? o.y : fallback[1], -720, 720),
      clampNumeric(isFiniteNumber(o.z) ? o.z : fallback[2], -720, 720),
    ];
  }
  return fallback;
}

export function normalizeWebgl3dInstanceMotion(
  raw: unknown,
  fallbackRaw?: unknown,
): NormalizedWebgl3dInstanceMotion {
  const src = raw !== undefined ? raw : fallbackRaw;
  const empty: NormalizedWebgl3dInstanceMotion = {
    enabled: false,
    mode: null,
    bobAmp: 0,
    bobFreq: 1.2,
    swayRad: 0,
    swayFreq: 1.0,
    swayAxis: 'z',
    glideSpeed: 0,
    glideAxis: 'z',
    glideRange: 20,
    spinRadPerSec: [0, 0, 0],
    hasSpin: false,
    pathFollow: false,
    pathPoints: [],
    pathSpeed: 0.15,
    closed: false,
    alignToTangent: true,
    tension: 0.5,
    stagger: 1,
    seed: 17,
    phaseSpread: 1,
  };
  if (!src || typeof src !== 'object' || Array.isArray(src)) {
    return empty;
  }
  const obj = src as Webgl3dInstanceMotionSpec;
  if (obj.enabled === false) return empty;

  const rawMode = typeof obj.mode === 'string' ? obj.mode.trim() : '';
  const mode: Webgl3dInstanceMotionMode | null =
    rawMode === 'pathFollow' ||
    rawMode === 'bob' ||
    rawMode === 'sway' ||
    rawMode === 'glide' ||
    rawMode === 'spin'
      ? rawMode
      : null;

  const pathPoints: Array<[number, number, number]> = [];
  if (Array.isArray(obj.path)) {
    const lim = Math.min(obj.path.length, WEBGL3D_MAX_CAMERA_WAYPOINTS);
    for (let i = 0; i < lim; i++) {
      const pt = parsePointTuple(obj.path[i]);
      if (pt) pathPoints.push(pt);
    }
  }

  const pathFollow =
    (obj.pathFollow === true || mode === 'pathFollow' || pathPoints.length >= 2) &&
    obj.pathFollow !== false &&
    pathPoints.length >= 2;
  const bobAmp = clampNumeric(
    isFiniteNumber(obj.bobAmp) ? obj.bobAmp : mode === 'bob' ? 0.25 : 0,
    0,
    4,
  );
  const bobFreq = clampNumeric(isFiniteNumber(obj.bobFreq) ? obj.bobFreq : 1.2, 0.05, 10);
  const swayDeg = clampNumeric(
    isFiniteNumber(obj.swayDeg) ? obj.swayDeg : mode === 'sway' ? 8 : 0,
    0,
    45,
  );
  const swayFreq = clampNumeric(isFiniteNumber(obj.swayFreq) ? obj.swayFreq : 1.0, 0.05, 10);
  const swayAxis: 'x' | 'z' = obj.swayAxis === 'x' ? 'x' : 'z';

  const glideSpeed = clampNumeric(
    isFiniteNumber(obj.glideSpeed) ? obj.glideSpeed : mode === 'glide' ? 1.5 : 0,
    -30,
    30,
  );
  const glideAxis: 'x' | 'y' | 'z' =
    obj.glideAxis === 'x' || obj.glideAxis === 'y' ? obj.glideAxis : 'z';
  const glideRange = clampNumeric(isFiniteNumber(obj.glideRange) ? obj.glideRange : 20, 0.5, 200);

  const spinDeg =
    obj.spinDegPerSec !== undefined
      ? toMotionVec3(obj.spinDegPerSec, [0, 0, 0])
      : mode === 'spin'
        ? ([0, 60, 0] as [number, number, number])
        : ([0, 0, 0] as [number, number, number]);
  const spinRadPerSec: [number, number, number] = [
    (spinDeg[0] * Math.PI) / 180,
    (spinDeg[1] * Math.PI) / 180,
    (spinDeg[2] * Math.PI) / 180,
  ];
  const hasSpin =
    Math.abs(spinRadPerSec[0]) > 1e-6 ||
    Math.abs(spinRadPerSec[1]) > 1e-6 ||
    Math.abs(spinRadPerSec[2]) > 1e-6;

  const hasAnyMotion =
    pathFollow || bobAmp > 1e-5 || swayDeg > 1e-5 || Math.abs(glideSpeed) > 1e-5 || hasSpin;
  if (!hasAnyMotion) return empty;

  return {
    enabled: true,
    mode,
    bobAmp,
    bobFreq,
    swayRad: (swayDeg * Math.PI) / 180,
    swayFreq,
    swayAxis,
    glideSpeed,
    glideAxis,
    glideRange,
    spinRadPerSec,
    hasSpin,
    pathFollow,
    pathPoints,
    pathSpeed: clampNumeric(isFiniteNumber(obj.pathSpeed) ? obj.pathSpeed : 0.15, 0.005, 4),
    closed: obj.closed === true,
    alignToTangent: obj.alignToTangent !== false,
    tension: clampNumeric(isFiniteNumber(obj.tension) ? obj.tension : 0.5, 0, 1),
    stagger: clampNumeric(isFiniteNumber(obj.stagger) ? obj.stagger : 1, 0, 1),
    seed: isFiniteNumber(obj.seed) ? obj.seed : 17,
    phaseSpread: clampNumeric(isFiniteNumber(obj.phaseSpread) ? obj.phaseSpread : 1, 0, 1),
    ...(typeof obj.snapToTerrain === 'boolean' ? { snapToTerrain: obj.snapToTerrain } : {}),
    ...(isFiniteNumber(obj.yOffset) ? { yOffset: clampNumeric(obj.yOffset, -50, 50) } : {}),
  };
}

/**
 * Generates deterministic per-instance `(phase01, speedJitter, lateralJitter)` triplets
 * packed in a flat `Float32Array(count * 3)` using `mulberry32` (zero runtime allocations).
 */
export function buildInstancePhaseSeeds(count: number, seed: number): Float32Array {
  const safeCount = Math.max(0, Math.round(count));
  const seeds = new Float32Array(safeCount * 3);
  const rand = mulberry32(isFiniteNumber(seed) ? seed : 17);
  for (let i = 0; i < safeCount; i++) {
    const o = i * 3;
    seeds[o] = rand(); // phase [0..1)
    seeds[o + 1] = 0.8 + rand() * 0.4; // speed multiplier [0.8..1.2]
    seeds[o + 2] = (rand() - 0.5) * 2; // signed [-1..1]
  }
  return seeds;
}

/**
 * Evaluates seek-deterministic per-instance offsets/rotations and curve parameter `pathU`
 * strictly from `globalSec` / `sceneProgress` into pre-allocated `out` (zero allocations).
 */
export function evaluateInstanceMotionAtInto(
  motion: NormalizedWebgl3dInstanceMotion,
  basePosX: number,
  basePosY: number,
  basePosZ: number,
  baseRotX: number,
  baseRotY: number,
  baseRotZ: number,
  phase01: number,
  speedJitter: number,
  globalSec: number,
  sceneProgress: number,
  out: InstanceMotionEvalOut,
): InstanceMotionEvalOut {
  const t = isFiniteNumber(globalSec) ? globalSec : 0;
  const p = clampNumeric(isFiniteNumber(sceneProgress) ? sceneProgress : 0, 0, 1);
  const phase = phase01 * motion.phaseSpread;

  let posX = basePosX;
  let posY = basePosY;
  let posZ = basePosZ;
  let rotX = baseRotX;
  let rotY = baseRotY;
  let rotZ = baseRotZ;

  if (motion.bobAmp > 1e-5) {
    posY += Math.sin((t * motion.bobFreq + phase) * Math.PI * 2) * motion.bobAmp;
  }

  if (motion.swayRad > 1e-5) {
    const sw = Math.sin((t * motion.swayFreq + phase) * Math.PI * 2) * motion.swayRad;
    if (motion.swayAxis === 'x') rotX += sw;
    else rotZ += sw;
  }

  if (Math.abs(motion.glideSpeed) > 1e-5) {
    const half = motion.glideRange * 0.5;
    const span = motion.glideRange;
    const baseCoord =
      motion.glideAxis === 'x' ? basePosX : motion.glideAxis === 'y' ? basePosY : basePosZ;
    const rawCoord = baseCoord + t * motion.glideSpeed * speedJitter;
    const wrapped = (((rawCoord + half) % span) + span) % span - half;
    if (motion.glideAxis === 'x') posX = wrapped;
    else if (motion.glideAxis === 'y') posY = wrapped;
    else posZ = wrapped;
  }

  if (motion.hasSpin) {
    rotX += motion.spinRadPerSec[0] * t * speedJitter;
    rotY += motion.spinRadPerSec[1] * t * speedJitter;
    rotZ += motion.spinRadPerSec[2] * t * speedJitter;
  }

  const rawPathU =
    phase01 * motion.stagger +
    (t > 0 || motion.pathSpeed > 0 ? t * motion.pathSpeed * speedJitter : p);
  const pathU = ((rawPathU % 1) + 1) % 1;

  out.posX = posX;
  out.posY = posY;
  out.posZ = posZ;
  out.rotX = rotX;
  out.rotY = rotY;
  out.rotZ = rotZ;
  out.pathU = pathU;
  return out;
}

export const WEBGL3D_MAX_MESH_OVERRIDES = 32;

export interface Webgl3dMeshOverrideRawSpec {
  position?: Webgl3dPathPointInput;
  rotationDeg?: Webgl3dPathPointInput;
  scale?: number | Webgl3dPathPointInput;
  visible?: boolean;
  keyframes?: unknown[];
}

export interface NormalizedWebgl3dMeshOverrideBase {
  meshId: string;
  position: [number, number, number] | null;
  rotationRad: [number, number, number] | null;
  scale: [number, number, number] | null;
  visible: boolean | null;
  hasKeyframes: boolean;
  rawKeyframes: unknown[] | null;
}

function parseMeshOverrideRotationRad(raw: unknown): [number, number, number] | null {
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
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  const degToRad = Math.PI / 180;
  return [
    clampNumeric(x, -36000, 36000) * degToRad,
    clampNumeric(y, -36000, 36000) * degToRad,
    clampNumeric(z, -36000, 36000) * degToRad,
  ];
}

function parseMeshOverrideScale(raw: unknown): [number, number, number] | null {
  if (isFiniteNumber(raw)) {
    const s = clampNumeric(raw, 0.001, 100);
    return [s, s, s];
  }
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
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return [
    clampNumeric(Math.abs(x) > 1e-4 ? x : 1, -100, 100),
    clampNumeric(Math.abs(y) > 1e-4 ? y : 1, -100, 100),
    clampNumeric(Math.abs(z) > 1e-4 ? z : 1, -100, 100),
  ];
}

export function normalizeWebgl3dMeshOverridesBase(
  rawShotMeshOverrides: unknown,
  rawSharedWorldMeshOverrides?: unknown,
): NormalizedWebgl3dMeshOverrideBase[] {
  const swObj =
    rawSharedWorldMeshOverrides &&
    typeof rawSharedWorldMeshOverrides === 'object' &&
    !Array.isArray(rawSharedWorldMeshOverrides)
      ? (rawSharedWorldMeshOverrides as Record<string, unknown>)
      : null;
  const shotObj =
    rawShotMeshOverrides &&
    typeof rawShotMeshOverrides === 'object' &&
    !Array.isArray(rawShotMeshOverrides)
      ? (rawShotMeshOverrides as Record<string, unknown>)
      : null;
  if (!swObj && !shotObj) return [];

  const merged = new Map<string, NormalizedWebgl3dMeshOverrideBase>();
  const applySource = (src: Record<string, unknown> | null) => {
    if (!src) return;
    const keys = Object.keys(src);
    for (let i = 0; i < keys.length; i++) {
      const rawKey = keys[i];
      const meshId = rawKey.trim();
      if (!meshId) continue;
      if (!merged.has(meshId) && merged.size >= WEBGL3D_MAX_MESH_OVERRIDES) continue;
      const val = src[rawKey];
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const spec = val as Webgl3dMeshOverrideRawSpec;
      const position = spec.position !== undefined ? parsePointTuple(spec.position) : null;
      const rotationRad = spec.rotationDeg !== undefined ? parseMeshOverrideRotationRad(spec.rotationDeg) : null;
      const scale = spec.scale !== undefined ? parseMeshOverrideScale(spec.scale) : null;
      const visible = typeof spec.visible === 'boolean' ? spec.visible : null;
      const hasKeyframes = Array.isArray(spec.keyframes);
      const rawKeyframes = hasKeyframes ? (spec.keyframes as unknown[]) : null;
      merged.set(meshId, {
        meshId,
        position,
        rotationRad,
        scale,
        visible,
        hasKeyframes,
        rawKeyframes,
      });
    }
  };
  applySource(swObj);
  applySource(shotObj);
  return Array.from(merged.values());
}

export interface Webgl3dLightOverrideSpec {
  index?: number;
  type?: string;
  color?: string;
  groundColor?: string;
  intensity?: number;
  position?: Webgl3dPathPointInput;
}

export interface NormalizedWebgl3dLightOverride {
  index: number;
  color: string | null;
  groundColor: string | null;
  intensity: number | null;
  position: [number, number, number] | null;
}

export interface Webgl3dEnvironmentOverridesSpec {
  hdriSky?: unknown;
  fog?: unknown;
  lights?: Webgl3dLightOverrideSpec[];
  background?: string;
  postProcess?: unknown;
}

export interface NormalizedWebgl3dEnvironmentOverrides {
  enabled: boolean;
  hdriSky: boolean | Record<string, unknown> | string | null;
  fog: boolean | Record<string, unknown> | null;
  lights: NormalizedWebgl3dLightOverride[];
  background: string | null;
  postProcess: boolean | Record<string, unknown> | null;
}

export interface Webgl3dSharedWorldSpec {
  id?: string;
  reuse?: boolean;
  lightOverrides?: Webgl3dLightOverrideSpec[];
  deltaMeshes?: unknown[];
  hideMeshes?: string[];
  addMeshes?: unknown[];
  meshOverrides?: Record<string, Webgl3dMeshOverrideRawSpec>;
  environmentOverrides?: Webgl3dEnvironmentOverridesSpec;
}

export interface NormalizedWebgl3dSharedWorld {
  enabled: boolean;
  id: string;
  reuse: boolean;
  lightOverrides: NormalizedWebgl3dLightOverride[];
  hideMeshes: string[];
  addMeshes: unknown[];
  environmentOverrides: NormalizedWebgl3dEnvironmentOverrides;
}

export function normalizeWebgl3dHideMeshes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < raw.length && out.length < WEBGL3D_MAX_MESH_OVERRIDES; i++) {
    const v = raw[i];
    if (typeof v !== 'string') continue;
    const trimmed = v.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function normalizeWebgl3dEnvironmentOverrides(
  raw: unknown,
): NormalizedWebgl3dEnvironmentOverrides {
  const empty: NormalizedWebgl3dEnvironmentOverrides = {
    enabled: false,
    hdriSky: null,
    fog: null,
    lights: [],
    background: null,
    postProcess: null,
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty;
  const obj = raw as Webgl3dEnvironmentOverridesSpec;
  const hdriSky =
    typeof obj.hdriSky === 'boolean' || typeof obj.hdriSky === 'string'
      ? obj.hdriSky
      : obj.hdriSky && typeof obj.hdriSky === 'object' && !Array.isArray(obj.hdriSky)
        ? (obj.hdriSky as Record<string, unknown>)
        : null;
  const fog =
    typeof obj.fog === 'boolean'
      ? obj.fog
      : obj.fog && typeof obj.fog === 'object' && !Array.isArray(obj.fog)
        ? (obj.fog as Record<string, unknown>)
        : null;
  const lights = normalizeWebgl3dLightOverrides(obj.lights);
  const background =
    typeof obj.background === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.background.trim())
      ? obj.background.trim().toUpperCase()
      : null;
  const postProcess =
    typeof obj.postProcess === 'boolean'
      ? obj.postProcess
      : obj.postProcess && typeof obj.postProcess === 'object' && !Array.isArray(obj.postProcess)
        ? (obj.postProcess as Record<string, unknown>)
        : null;
  const enabled =
    hdriSky !== null || fog !== null || lights.length > 0 || background !== null || postProcess !== null;
  return { enabled, hdriSky, fog, lights, background, postProcess };
}

export function normalizeWebgl3dLightOverrides(
  rawList: unknown,
): NormalizedWebgl3dLightOverride[] {
  if (!Array.isArray(rawList)) return [];
  const out: NormalizedWebgl3dLightOverride[] = [];
  const lim = Math.min(rawList.length, WEBGL3D_MAX_LIGHT_OVERRIDES);
  for (let i = 0; i < lim; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const o = item as Webgl3dLightOverrideSpec;
    const idx = Math.round(clampNumeric(isFiniteNumber(o.index) ? o.index : i, 0, WEBGL3D_MAX_LIGHT_OVERRIDES - 1));
    const color =
      typeof o.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.color.trim())
        ? o.color.trim().toUpperCase()
        : null;
    const groundColor =
      typeof o.groundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.groundColor.trim())
        ? o.groundColor.trim().toUpperCase()
        : null;
    const intensity = isFiniteNumber(o.intensity) ? clampNumeric(o.intensity, 0, 12) : null;
    const position = o.position !== undefined ? parsePointTuple(o.position) : null;
    out.push({ index: idx, color, groundColor, intensity, position });
  }
  return out;
}

export function normalizeWebgl3dSharedWorld(
  raw: unknown,
  shotLightOverrides?: unknown,
): NormalizedWebgl3dSharedWorld {
  const emptyEnv = normalizeWebgl3dEnvironmentOverrides(undefined);
  const empty: NormalizedWebgl3dSharedWorld = {
    enabled: false,
    id: '',
    reuse: false,
    lightOverrides: normalizeWebgl3dLightOverrides(shotLightOverrides),
    hideMeshes: [],
    addMeshes: [],
    environmentOverrides: emptyEnv,
  };
  if (typeof raw === 'string') {
    const id = raw.trim();
    if (!id) return empty;
    return {
      enabled: true,
      id,
      reuse: true,
      lightOverrides: empty.lightOverrides,
      hideMeshes: [],
      addMeshes: [],
      environmentOverrides: emptyEnv,
    };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return empty;
  }
  const obj = raw as Webgl3dSharedWorldSpec;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const reuse = obj.reuse !== false;
  const hideMeshes = normalizeWebgl3dHideMeshes(obj.hideMeshes);
  const addMeshes = Array.isArray(obj.addMeshes) ? obj.addMeshes.slice(0, WEBGL3D_MAX_DELTA_MESHES) : [];
  const environmentOverrides = normalizeWebgl3dEnvironmentOverrides(obj.environmentOverrides);
  const lightOverrides = normalizeWebgl3dLightOverrides(
    shotLightOverrides !== undefined ? shotLightOverrides : obj.lightOverrides,
  );
  if (!id) {
    return {
      enabled: false,
      id: '',
      reuse: false,
      lightOverrides,
      hideMeshes,
      addMeshes,
      environmentOverrides,
    };
  }
  return {
    enabled: true,
    id,
    reuse,
    lightOverrides,
    hideMeshes,
    addMeshes,
    environmentOverrides,
  };
}

/**
 * Produces a stable `worldKey` across consecutive shots sharing a persistent `sharedWorld.id`.
 * Excludes shot-local overrides (`camera`, `cameraPath`, `cameraKeyframes`, `cameraPreset`,
 * `cameraShake`, `worldAnchors`, `clipPlane`, `clipPlanes`, `deltaMeshes`, `lightOverrides`, `meshOverrides`, `lazyDispose`)
 * so consecutive shots in a long flythrough match the exact same mounted GPU world.
 */
export function computeSharedWorldKey(
  rawCfg: unknown,
  sharedWorld: NormalizedWebgl3dSharedWorld,
  backW: number,
  backH: number,
  transparent: boolean,
): string {
  if (!sharedWorld.enabled || !sharedWorld.id) return '';
  const cfg = rawCfg && typeof rawCfg === 'object' && !Array.isArray(rawCfg)
    ? (rawCfg as Record<string, unknown>)
    : {};
  const worldSubset: Record<string, unknown> = {
    worldId: sharedWorld.id,
    mood: cfg.mood ?? null,
    quality: cfg.quality ?? null,
    mergeStatic: cfg.mergeStatic ?? null,
    backgroundColor: cfg.backgroundColor ?? null,
    transparent: Boolean(transparent),
    bloom: cfg.bloom ?? null,
    postProcess: cfg.postProcess ?? null,
    cameraDof:
      cfg.camera && typeof cfg.camera === 'object' && !Array.isArray(cfg.camera)
        ? ((cfg.camera as Record<string, unknown>).dof ?? null)
        : null,
    volumetricFog: cfg.volumetricFog ?? null,
    hdriSky: cfg.hdriSky ?? null,
    environment: cfg.environment ?? cfg.ibl ?? null,
    contactShadow: cfg.contactShadow ?? null,
    godRays: cfg.godRays ?? null,
    planarReflection: cfg.planarReflection ?? null,
    particles: cfg.particles ?? cfg.particles3d ?? null,
    expressionTrack: cfg.expressionTrack ?? null,
    materials: Array.isArray(cfg.materials) ? cfg.materials : null,
    lights: Array.isArray(cfg.lights) ? cfg.lights : null,
    meshes: Array.isArray(cfg.meshes) ? cfg.meshes : null,
  };
  return `sw:${sharedWorld.id}:${backW}x${backH}:${transparent ? 't' : 'o'}:${JSON.stringify(worldSubset)}`;
}

export function canReuseMountedSharedWorld(params: {
  hasMountedScene: boolean;
  activeWorldId: string;
  activeWorldKey: string;
  nextSharedWorld: NormalizedWebgl3dSharedWorld;
  nextWorldKey: string;
  nextHasBaseGeometry: boolean;
}): boolean {
  if (!params.hasMountedScene) return false;
  if (!params.nextSharedWorld.enabled || !params.nextSharedWorld.reuse || !params.nextSharedWorld.id) {
    return false;
  }
  if (!params.activeWorldId || params.activeWorldId !== params.nextSharedWorld.id) {
    return false;
  }
  // Follow-up shots declaring matching `sharedWorld: { id, reuse: true }` with omitted or empty `meshes[]`
  // MUST keep the currently mounted 3D world GPU scene graph intact.
  if (!params.nextHasBaseGeometry) {
    return true;
  }
  return Boolean(params.activeWorldKey && params.activeWorldKey === params.nextWorldKey);
}

export function normalizeWebgl3dCameraFar(rawCamera: unknown): number {
  const cam = rawCamera && typeof rawCamera === 'object' ? (rawCamera as { far?: unknown }) : null;
  if (cam && isFiniteNumber(cam.far)) {
    return clampNumeric(cam.far, WEBGL3D_CAMERA_FAR_MIN, WEBGL3D_CAMERA_FAR_MAX);
  }
  return WEBGL3D_CAMERA_FAR_DEFAULT;
}

export function normalizeWebgl3dCullDistance(rawVal: unknown): number | null {
  if (!isFiniteNumber(rawVal) || rawVal <= 0) return null;
  return clampNumeric(rawVal, WEBGL3D_CULL_DIST_MIN, WEBGL3D_CULL_DIST_MAX);
}

export const WEBGL3D_MAX_CAMERA_IMPULSES = 16;

export interface Webgl3dCameraImpulseSpec {
  enabled?: boolean;
  atSec?: number;
  atT?: number;
  atWord?: string | Record<string, unknown>;
  ampPos?: number;
  ampRotDeg?: number;
  freq?: number;
  damping?: number;
  seed?: number;
}

export interface NormalizedWebgl3dCameraImpulse {
  enabled: boolean;
  atSec: number | null;
  atT: number | null;
  atWord: string | Record<string, unknown> | null;
  ampPos: number;
  ampRotDeg: number;
  freq: number;
  damping: number;
  seed: number;
}

export interface Webgl3dCameraImpulseOut {
  posX: number;
  posY: number;
  posZ: number;
  pitchDeg: number;
  yawDeg: number;
  rollDeg: number;
}

/**
 * Pure opt-in normalizer for `camera.impulse` (single spec or array, max 16/shot).
 * Returns `[]` when omitted or disabled so existing scenes incur zero cost.
 */
export function normalizeWebgl3dCameraImpulses(
  raw: unknown,
): NormalizedWebgl3dCameraImpulse[] {
  if (raw === undefined || raw === null || raw === false) return [];
  const items = Array.isArray(raw) ? raw : [raw];
  const out: NormalizedWebgl3dCameraImpulse[] = [];
  for (let i = 0; i < items.length && out.length < WEBGL3D_MAX_CAMERA_IMPULSES; i++) {
    const entry = items[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Webgl3dCameraImpulseSpec;
    if (rec.enabled === false) continue;
    const atSec = isFiniteNumber(rec.atSec) && rec.atSec >= 0 ? rec.atSec : null;
    const atT = isFiniteNumber(rec.atT) ? clampNumeric(rec.atT, 0, 1) : null;
    const atWord =
      typeof rec.atWord === 'string' && rec.atWord.trim()
        ? rec.atWord.trim()
        : rec.atWord && typeof rec.atWord === 'object' && !Array.isArray(rec.atWord)
          ? rec.atWord
          : null;
    out.push({
      enabled: true,
      atSec,
      atT,
      atWord,
      ampPos: clampNumeric(isFiniteNumber(rec.ampPos) ? rec.ampPos : 0.22, 0, 2.0),
      ampRotDeg: clampNumeric(isFiniteNumber(rec.ampRotDeg) ? rec.ampRotDeg : 2.4, 0, 15),
      freq: clampNumeric(isFiniteNumber(rec.freq) ? rec.freq : 12.0, 0.5, 30),
      damping: clampNumeric(isFiniteNumber(rec.damping) ? rec.damping : 5.5, 0.2, 20),
      seed: isFiniteNumber(rec.seed) ? rec.seed : 1.3 + i * 2.17,
    });
  }
  return out;
}

/**
 * Seek-deterministic, zero-allocation closed-form damped-sine camera impulse evaluator.
 * Trigger time precedence: `atSec` -> resolved `atWord` -> `atT * shotDurationSec` -> `0`.
 */
export function evaluateWebgl3dCameraImpulsesInto(
  impulses: ReadonlyArray<NormalizedWebgl3dCameraImpulse>,
  timeSec: number,
  shotDurationSec: number,
  resolveAtWordSec: ((atWord: string | Record<string, unknown>) => number | null) | undefined,
  out: Webgl3dCameraImpulseOut,
): Webgl3dCameraImpulseOut {
  out.posX = 0;
  out.posY = 0;
  out.posZ = 0;
  out.pitchDeg = 0;
  out.yawDeg = 0;
  out.rollDeg = 0;
  if (!impulses || impulses.length === 0) return out;

  const t = isFiniteNumber(timeSec) ? timeSec : 0;
  const dur = isFiniteNumber(shotDurationSec) && shotDurationSec > 0 ? shotDurationSec : 1;

  for (let i = 0; i < impulses.length; i++) {
    const imp = impulses[i];
    if (!imp.enabled) continue;
    let triggerSec = 0;
    if (imp.atSec !== null) {
      triggerSec = imp.atSec;
    } else if (imp.atWord !== null && resolveAtWordSec) {
      const wt = resolveAtWordSec(imp.atWord);
      if (wt === null || !isFiniteNumber(wt)) continue;
      triggerSec = Math.max(0, wt);
    } else if (imp.atT !== null) {
      triggerSec = imp.atT * dur;
    }

    const elapsed = t - triggerSec;
    if (elapsed < 0) continue;
    const env = Math.exp(-imp.damping * elapsed);
    if (env <= 0.0005) continue;

    const w = elapsed * imp.freq * Math.PI * 2;
    const s = imp.seed;
    const sx = Math.sin(w + s * 1.13);
    const sy = Math.cos(w * 0.91 + s * 2.41);
    const sz = Math.sin(w * 0.67 + s * 3.17);
    const sr = Math.sin(w * 1.07 + s * 0.79);

    out.posX += sx * imp.ampPos * env;
    out.posY += sy * imp.ampPos * env;
    out.posZ += sz * imp.ampPos * 0.5 * env;
    out.pitchDeg += sy * imp.ampRotDeg * 0.65 * env;
    out.yawDeg += sx * imp.ampRotDeg * 0.65 * env;
    out.rollDeg += sr * imp.ampRotDeg * env;
  }
  return out;
}

export function normalizeWebgl3dLookAtMeshId(rawCamera: unknown): string | null {
  if (!rawCamera || typeof rawCamera !== 'object' || Array.isArray(rawCamera)) return null;
  const raw = (rawCamera as { lookAtMeshId?: unknown }).lookAtMeshId;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}


