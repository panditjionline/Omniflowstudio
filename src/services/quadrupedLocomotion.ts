/**
 * Stage 4 — Batch 2: Optional Quadruped (4-Legged) Locomotion Math Helper.
 *
 * Strictly opt-in and zero-breaking:
 * - When `config` is omitted or `enabled !== true`, returns a shared frozen
 *   neutral state with zero allocations and zero mutation.
 * - Supports `idle`, `walk`, `trot`, and `gallop` gait phase offsets,
 *   bounded knee/ankle bends, spine pitch, and ground-contact clamping.
 */

export type QuadrupedGaitMode = 'idle' | 'walk' | 'trot' | 'gallop';

export interface QuadrupedLegPose {
  readonly hipDeg: number;
  readonly kneeDeg: number;
  readonly ankleDeg: number;
  /** Upward paw/hoof clearance above `groundY` (`>= 0`; `0` = planted on floor). */
  readonly liftY: number;
  readonly grounded: boolean;
}

export interface QuadrupedLocomotionConfig {
  /** Opt-in flag; defaults to false so legacy blueprints experience zero change. */
  enabled?: boolean;
  /** Gait preset controlling inter-limb phase offsets and spine pitch. */
  gait?: QuadrupedGaitMode;
  /** Gait cycles per second (clamped 0..6 Hz, default 1.6). */
  speedHz?: number;
  /** Peak hip swing angle in degrees (clamped 0..55, default 28). */
  strideDeg?: number;
  /** Maximum knee flexion in degrees (clamped 0..95, default 62). */
  maxKneeBendDeg?: number;
  /** Maximum ankle flexion in degrees (clamped 0..55, default 32). */
  maxAnkleBendDeg?: number;
  /** Baseline ground-contact Y coordinate (default 0). */
  groundY?: number;
  /** Maximum paw/hoof lift height during swing phase (clamped >= 0, default 12). */
  liftHeight?: number;
  /** Peak spine pitch oscillation in degrees (clamped 0..18, default 4). */
  spinePitchAmpDeg?: number;
  /** Optional starting phase offset in radians (default 0). */
  phaseOffsetRad?: number;
}

export interface QuadrupedLocomotionState {
  readonly active: boolean;
  readonly gait: QuadrupedGaitMode;
  readonly phaseRad: number;
  readonly spinePitchDeg: number;
  readonly bodyBobY: number;
  readonly groundY: number;
  readonly frontLeft: QuadrupedLegPose;
  readonly frontRight: QuadrupedLegPose;
  readonly backLeft: QuadrupedLegPose;
  readonly backRight: QuadrupedLegPose;
}

const TWO_PI = Math.PI * 2;

const NEUTRAL_LEG_POSE: QuadrupedLegPose = Object.freeze({
  hipDeg: 0,
  kneeDeg: 0,
  ankleDeg: 0,
  liftY: 0,
  grounded: true,
});

const NEUTRAL_QUADRUPED_STATE: QuadrupedLocomotionState = Object.freeze({
  active: false,
  gait: 'idle',
  phaseRad: 0,
  spinePitchDeg: 0,
  bodyBobY: 0,
  groundY: 0,
  frontLeft: NEUTRAL_LEG_POSE,
  frontRight: NEUTRAL_LEG_POSE,
  backLeft: NEUTRAL_LEG_POSE,
  backRight: NEUTRAL_LEG_POSE,
});

/** Bio-inspired inter-limb phase offsets (radians). */
export const QUADRUPED_GAIT_PHASE_OFFSETS: Readonly<
  Record<QuadrupedGaitMode, Readonly<{ fl: number; fr: number; bl: number; br: number }>>
> = Object.freeze({
  idle: Object.freeze({ fl: 0, fr: 0, bl: 0, br: 0 }),
  // 4-beat lateral walk sequence
  walk: Object.freeze({
    fl: 0,
    br: TWO_PI * 0.25,
    fr: TWO_PI * 0.5,
    bl: TWO_PI * 0.75,
  }),
  // Diagonal pairs move together
  trot: Object.freeze({
    fl: 0,
    br: 0,
    fr: Math.PI,
    bl: Math.PI,
  }),
  // Bounding rotary gallop sequence
  gallop: Object.freeze({
    bl: 0,
    br: TWO_PI * 0.14,
    fl: TWO_PI * 0.48,
    fr: TWO_PI * 0.62,
  }),
});

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function wrapTwoPi(rad: number): number {
  const m = rad % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
}

export function isQuadrupedLocomotionEnabled(config?: QuadrupedLocomotionConfig | null): boolean {
  return Boolean(config && config.enabled === true);
}

/** Returns the shared frozen neutral quadruped state (zero allocation). */
export function getNeutralQuadrupedLocomotionState(): QuadrupedLocomotionState {
  return NEUTRAL_QUADRUPED_STATE;
}

/**
 * Clamps a foot/paw Y position so it never penetrates beneath `groundY`
 * in standard Y-down canvas coordinates (`footY <= groundY`).
 */
export function clampFootToGroundBaseline(footY: number, groundY: number): number {
  const f = finiteOr(footY, 0);
  const g = finiteOr(groundY, 0);
  return f > g ? g : f;
}

function computeLegPose(
  legPhaseRad: number,
  strideDeg: number,
  maxKneeBendDeg: number,
  maxAnkleBendDeg: number,
  liftHeight: number,
  isHindLeg: boolean,
): QuadrupedLegPose {
  const hipRaw = Math.sin(legPhaseRad) * strideDeg;
  const hipDeg = clamp(hipRaw, -55, 55);

  // Swing phase lifts the paw when cos(phase) > 0 (forward recovery sweep)
  const swing = Math.max(0, Math.cos(legPhaseRad));
  const liftCurve = swing * swing;

  // Knees bend primarily during swing; hind legs bend slightly opposite direction
  const kneeDir = isHindLeg ? -1 : 1;
  const kneeMag = clamp(liftCurve * maxKneeBendDeg, 0, maxKneeBendDeg);
  const kneeDeg = kneeDir * kneeMag;

  const ankleRaw = (liftCurve * 0.85 - Math.max(0, -Math.cos(legPhaseRad)) * 0.25) * maxAnkleBendDeg;
  const ankleDeg = clamp(ankleRaw, -maxAnkleBendDeg, maxAnkleBendDeg);

  const liftY = Math.max(0, liftCurve * liftHeight);
  const grounded = liftY <= 0.001;

  return {
    hipDeg,
    kneeDeg,
    ankleDeg,
    liftY,
    grounded,
  };
}

/**
 * Samples smooth periodic 4-legged animal gait poses at `timeSec`.
 * Returns `NEUTRAL_QUADRUPED_STATE` immediately when disabled or omitted.
 */
export function sampleQuadrupedLocomotion(
  timeSec: number,
  config?: QuadrupedLocomotionConfig | null,
): QuadrupedLocomotionState {
  if (!isQuadrupedLocomotionEnabled(config)) {
    return NEUTRAL_QUADRUPED_STATE;
  }

  const c = config as QuadrupedLocomotionConfig;
  const gait: QuadrupedGaitMode = c.gait ?? 'walk';
  const groundY = finiteOr(c.groundY, 0);
  const phaseOffset = finiteOr(c.phaseOffsetRad, 0);

  if (gait === 'idle') {
    return {
      active: true,
      gait: 'idle',
      phaseRad: wrapTwoPi(phaseOffset),
      spinePitchDeg: 0,
      bodyBobY: 0,
      groundY,
      frontLeft: NEUTRAL_LEG_POSE,
      frontRight: NEUTRAL_LEG_POSE,
      backLeft: NEUTRAL_LEG_POSE,
      backRight: NEUTRAL_LEG_POSE,
    };
  }

  const t = finiteOr(timeSec, 0);
  const speedHz = clamp(finiteOr(c.speedHz, gait === 'gallop' ? 2.6 : gait === 'trot' ? 2.0 : 1.4), 0, 6);
  const strideBase = clamp(finiteOr(c.strideDeg, 32), 0, 55);
  const maxKneeBend = clamp(finiteOr(c.maxKneeBendDeg, 62), 0, 95);
  const maxAnkleBend = clamp(finiteOr(c.maxAnkleBendDeg, 32), 0, 55);
  const liftBase = Math.max(0, finiteOr(c.liftHeight, 15));
  const spineAmp = clamp(finiteOr(c.spinePitchAmpDeg, 4.5), 0, 18);

  const strideMul = gait === 'gallop' ? 1.42 : gait === 'trot' ? 1.18 : 0.98;
  const liftMul = gait === 'gallop' ? 1.45 : gait === 'trot' ? 1.18 : 0.85;
  const spineMul = gait === 'gallop' ? 1.8 : gait === 'trot' ? 0.75 : 0.5;
  const bobAmp = liftBase * (gait === 'gallop' ? 0.45 : gait === 'trot' ? 0.28 : 0.16);

  const phaseRad = wrapTwoPi(t * speedHz * TWO_PI + phaseOffset);
  const offsets = QUADRUPED_GAIT_PHASE_OFFSETS[gait];

  const effStride = Math.min(55, strideBase * strideMul);
  const effLift = liftBase * liftMul;

  const frontLeft = computeLegPose(phaseRad + offsets.fl, effStride, maxKneeBend, maxAnkleBend, effLift, false);
  const frontRight = computeLegPose(phaseRad + offsets.fr, effStride, maxKneeBend, maxAnkleBend, effLift, false);
  const backLeft = computeLegPose(phaseRad + offsets.bl, effStride, maxKneeBend, maxAnkleBend, effLift, true);
  const backRight = computeLegPose(phaseRad + offsets.br, effStride, maxKneeBend, maxAnkleBend, effLift, true);

  const spineFreq = gait === 'gallop' ? 1 : 2;
  const spinePitchDeg = clamp(Math.sin(phaseRad * spineFreq) * spineAmp * spineMul, -18, 18);
  const bodyBobY = -Math.abs(Math.sin(phaseRad * (gait === 'gallop' ? 1 : 2))) * bobAmp;

  return {
    active: true,
    gait,
    phaseRad,
    spinePitchDeg,
    bodyBobY,
    groundY,
    frontLeft,
    frontRight,
    backLeft,
    backRight,
  };
}
