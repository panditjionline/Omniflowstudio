/**
 * OmniFlow Full Smooth Cinema Camera Control Add-On (`cameraRigAddon.ts`)
 *
 * Pure, deterministic, seek-exact (zero mutable state) helpers for:
 * - Full 6-axis + lens clamping:
 *   `x`, `y`, `zoom`, `pitchDeg`, `rollDeg`, `orbitDeg`, `targetX`, `targetY`, `focusY`, `blurAmount`
 * - Parameterized segment easing (`cubicBezier` & deterministic `spring`) on `cameraKeyframes[]`
 * - Organic `handheld: { amp, freq }` breathing sway (separate from impact `shake`)
 * - Smooth rack-focus interpolation (`focusY` / `focalY` + `blurAmount`, capped `0..6px`)
 *
 * Zero-overhead guarantee: legacy v4/v5 shots skip all helpers cleanly.
 */

import { runAddonSafe } from './addonRegistry';
import {
  CubicBezierTuple,
  SpringEasingSpec,
  evaluateCustomEasing,
} from './universalKeyframeAddon';

export const CAMERA_RIG_BOUNDS = {
  x: { min: 0, max: 100 },
  y: { min: 0, max: 100 },
  zoom: { min: 0.6, max: 3.5 },
  pitchDeg: { min: -45, max: 60 },
  rollDeg: { min: -18, max: 18 },
  orbitDeg: { min: -360, max: 360 },
  targetX: { min: 0, max: 100 },
  targetY: { min: 0, max: 100 },
  focusY: { min: 0, max: 1 },
  blurAmount: { min: 0, max: 6 },
  handheldAmp: { min: 0, max: 24 },
  handheldFreq: { min: 0.05, max: 3.0 },
} as const;

export interface CameraHandheldSpec {
  amp?: number;
  freq?: number;
}

export interface CameraHandheldOffset {
  x: number;
  y: number;
  rotRad: number;
}

export interface CameraKeyframeLensInput {
  t?: number;
  timePct?: number;
  focusY?: number;
  focalY?: number;
  blurAmount?: number;
  easing?: string;
  cubicBezier?: CubicBezierTuple;
  spring?: SpringEasingSpec;
}

export interface CameraRackFocusState {
  focalY: number;
  blurAmount: number;
}

export interface FullCameraPose {
  x: number;
  y: number;
  zoom: number;
  pitchDeg: number;
  rollDeg: number;
  orbitDeg: number;
  targetX: number;
  targetY: number;
  focusY?: number;
  blurAmount?: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Fast zero-overhead check for any camera rig add-on features.
 */
export function hasCameraRigAddon(
  handheld: unknown,
  rawKeyframes: ReadonlyArray<CameraKeyframeLensInput> | undefined,
): boolean {
  if (handheld && typeof handheld === 'object') {
    const amp = (handheld as CameraHandheldSpec).amp;
    if (isFiniteNum(amp) && amp > 0) return true;
  }
  if (Array.isArray(rawKeyframes)) {
    for (let i = 0; i < rawKeyframes.length; i++) {
      const kf = rawKeyframes[i];
      if (!kf) continue;
      if (
        kf.cubicBezier !== undefined ||
        kf.spring !== undefined ||
        isFiniteNum(kf.focusY) ||
        isFiniteNum(kf.focalY) ||
        isFiniteNum(kf.blurAmount)
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Safely clamps a full 6-axis + lens camera pose.
 */
export function clampFullCameraPose(raw: Partial<FullCameraPose>): FullCameraPose {
  const b = CAMERA_RIG_BOUNDS;
  const out: FullCameraPose = {
    x: clamp(isFiniteNum(raw.x) ? raw.x : 50, b.x.min, b.x.max),
    y: clamp(isFiniteNum(raw.y) ? raw.y : 50, b.y.min, b.y.max),
    zoom: clamp(isFiniteNum(raw.zoom) ? raw.zoom : 1, b.zoom.min, b.zoom.max),
    pitchDeg: clamp(isFiniteNum(raw.pitchDeg) ? raw.pitchDeg : 0, b.pitchDeg.min, b.pitchDeg.max),
    rollDeg: clamp(isFiniteNum(raw.rollDeg) ? raw.rollDeg : 0, b.rollDeg.min, b.rollDeg.max),
    orbitDeg: clamp(isFiniteNum(raw.orbitDeg) ? raw.orbitDeg : 0, b.orbitDeg.min, b.orbitDeg.max),
    targetX: clamp(isFiniteNum(raw.targetX) ? raw.targetX : 50, b.targetX.min, b.targetX.max),
    targetY: clamp(isFiniteNum(raw.targetY) ? raw.targetY : 65, b.targetY.min, b.targetY.max),
  };
  if (isFiniteNum(raw.focusY)) {
    out.focusY = clamp(raw.focusY, b.focusY.min, b.focusY.max);
  }
  if (isFiniteNum(raw.blurAmount)) {
    out.blurAmount = clamp(raw.blurAmount, b.blurAmount.min, b.blurAmount.max);
  }
  return out;
}

/**
 * Smooth organic handheld breathing sway — deterministic, seek-exact, separate from impact `shake`.
 */
export function computeHandheldSwayOffset(
  handheld: CameraHandheldSpec | undefined | null,
  globalSec: number,
): CameraHandheldOffset {
  if (!handheld || typeof handheld !== 'object') {
    return { x: 0, y: 0, rotRad: 0 };
  }
  const out = runAddonSafe<CameraHandheldOffset>(
    'cameraHandheldSway',
    () => {
      const b = CAMERA_RIG_BOUNDS;
      const amp = clamp(isFiniteNum(handheld.amp) ? handheld.amp : 0, b.handheldAmp.min, b.handheldAmp.max);
      if (amp <= 0.01) return { x: 0, y: 0, rotRad: 0 };

      const freq = clamp(
        isFiniteNum(handheld.freq) ? handheld.freq : 0.45,
        b.handheldFreq.min,
        b.handheldFreq.max,
      );
      const t = isFiniteNum(globalSec) ? globalSec : 0;
      const w = freq * Math.PI * 2;

      // Multi-harmonic non-repeating organic drift (zero RNG, seek-exact)
      const dx = Math.sin(t * w * 0.73 + 0.4) * 0.62 + Math.sin(t * w * 1.19 + 1.9) * 0.38;
      const dy = Math.cos(t * w * 0.59 + 1.1) * 0.65 + Math.sin(t * w * 1.07 + 0.3) * 0.35;
      const dr = Math.sin(t * w * 0.47 + 2.3);

      return {
        x: clamp(dx * amp, -b.handheldAmp.max, b.handheldAmp.max),
        y: clamp(dy * amp * 0.75, -b.handheldAmp.max, b.handheldAmp.max),
        rotRad: clamp(dr * amp * 0.00055, -0.015, 0.015),
      };
    },
    { x: 0, y: 0, rotRad: 0 },
  );
  return out ?? { x: 0, y: 0, rotRad: 0 };
}

/**
 * Evaluates camera keyframe segment easing with optional `cubicBezier` or deterministic `spring`.
 * Falls back cleanly to the caller's built-in easing function when neither is supplied.
 */
export function evaluateCameraSegmentEasing(
  localU: number,
  kfB: Pick<CameraKeyframeLensInput, 'easing' | 'cubicBezier' | 'spring'> | undefined,
  kfA: Pick<CameraKeyframeLensInput, 'easing' | 'cubicBezier' | 'spring'> | undefined,
  fallbackEval: (u: number, easingName?: string) => number,
): number {
  const c = clamp(isFiniteNum(localU) ? localU : 0, 0, 1);
  const cubic = kfB?.cubicBezier ?? kfA?.cubicBezier;
  const spring = kfB?.spring ?? kfA?.spring;
  if (cubic !== undefined || spring !== undefined) {
    const custom = runAddonSafe<number | undefined>(
      'cameraSegmentEasing',
      () => evaluateCustomEasing(c, { cubicBezier: cubic, spring }),
      undefined,
    );
    if (custom !== undefined && Number.isFinite(custom)) {
      return clamp(custom, -0.35, 1.35);
    }
  }
  return clamp(fallbackEval(c, kfB?.easing || kfA?.easing), 0, 1);
}

/**
 * Evaluates smooth rack-focus (`focusY`/`focalY` + `blurAmount`) across `cameraKeyframes[]`.
 * Returns `null` immediately when no keyframe defines lens focus fields.
 */
export function evaluateCameraRackFocus(
  rawKeyframes: ReadonlyArray<CameraKeyframeLensInput> | undefined,
  sceneProgress: number,
  fallbackEval: (u: number, easingName?: string) => number,
  baseFocus?: { focalY?: number; blurAmount?: number },
): CameraRackFocusState | null {
  if (!Array.isArray(rawKeyframes) || rawKeyframes.length === 0) return null;
  let hasAnyLensKey = false;
  for (let i = 0; i < rawKeyframes.length; i++) {
    const k = rawKeyframes[i];
    if (k && (isFiniteNum(k.focusY) || isFiniteNum(k.focalY) || isFiniteNum(k.blurAmount))) {
      hasAnyLensKey = true;
      break;
    }
  }
  if (!hasAnyLensKey) return null;

  const res = runAddonSafe<CameraRackFocusState | null>(
    'cameraRackFocus',
    () => {
      const valid = rawKeyframes
        .map((k) => {
          if (!k) return null;
          const rawT = isFiniteNum(k.t) ? k.t : isFiniteNum(k.timePct) ? k.timePct : null;
          if (rawT === null) return null;
          const normT = rawT > 1 ? clamp(rawT / 100, 0, 1) : clamp(rawT, 0, 1);
          const fRaw = isFiniteNum(k.focusY) ? k.focusY : isFiniteNum(k.focalY) ? k.focalY : undefined;
          return {
            t: normT,
            focalY: fRaw,
            blurAmount: isFiniteNum(k.blurAmount) ? k.blurAmount : undefined,
            easing: k.easing,
            cubicBezier: k.cubicBezier,
            spring: k.spring,
          };
        })
        .filter((k): k is NonNullable<typeof k> => Boolean(k))
        .sort((a, b) => a.t - b.t);

      if (valid.length === 0) return null;

      const pNorm = clamp(isFiniteNum(sceneProgress) ? sceneProgress : 0, 0, 1);
      let kfA = valid[0];
      let kfB = valid[valid.length - 1];
      let u = 0;

      if (pNorm <= kfA.t) {
        kfB = kfA;
        u = 0;
      } else if (pNorm >= kfB.t) {
        kfA = kfB;
        u = 1;
      } else {
        for (let i = 0; i < valid.length - 1; i++) {
          if (pNorm >= valid[i].t && pNorm <= valid[i + 1].t) {
            kfA = valid[i];
            kfB = valid[i + 1];
            const span = Math.max(0.0001, kfB.t - kfA.t);
            const localU = clamp((pNorm - kfA.t) / span, 0, 1);
            u = clamp(evaluateCameraSegmentEasing(localU, kfB, kfA, fallbackEval), 0, 1);
            break;
          }
        }
      }

      const b = CAMERA_RIG_BOUNDS;
      const defaultFocal = isFiniteNum(baseFocus?.focalY) ? baseFocus!.focalY! : 0.55;
      const defaultBlur = isFiniteNum(baseFocus?.blurAmount) ? baseFocus!.blurAmount! : 0;

      const fa = clamp(isFiniteNum(kfA.focalY) ? kfA.focalY! : defaultFocal, b.focusY.min, b.focusY.max);
      const fb = clamp(isFiniteNum(kfB.focalY) ? kfB.focalY! : fa, b.focusY.min, b.focusY.max);
      const ba = clamp(isFiniteNum(kfA.blurAmount) ? kfA.blurAmount! : defaultBlur, b.blurAmount.min, b.blurAmount.max);
      const bb = clamp(isFiniteNum(kfB.blurAmount) ? kfB.blurAmount! : ba, b.blurAmount.min, b.blurAmount.max);

      return {
        focalY: clamp(fa + (fb - fa) * u, b.focusY.min, b.focusY.max),
        blurAmount: clamp(ba + (bb - ba) * u, b.blurAmount.min, b.blurAmount.max),
      };
    },
    null,
  );
  return res ?? null;
}
