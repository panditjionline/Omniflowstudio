/**
 * Stage 4 — Batch 2: Optional Avian / Wing Locomotion Math Helper.
 *
 * Strictly opt-in and zero-breaking:
 * - When `config` is omitted or `enabled !== true`, returns a shared frozen
 *   neutral state with zero allocations and zero mutation.
 * - Pure deterministic periodic math for smooth 60fps Live Preview & MP4 Export parity.
 */

export type AvianFlightMode = 'hover' | 'flap' | 'glide' | 'takeoff';

export interface AvianLocomotionConfig {
  /** Opt-in flag; defaults to false so legacy blueprints experience zero change. */
  enabled?: boolean;
  /** Flight style preset controlling flap cadence, sweep, and pitch. */
  mode?: AvianFlightMode;
  /** Wingbeats per second (clamped 0.2..12 Hz, default 3.2). */
  flapFreqHz?: number;
  /** Base peak wing flap angle in degrees (clamped 0..75, default 38). */
  flapAmplitudeDeg?: number;
  /** Fore/aft wing sweep amplitude in degrees (clamped -35..35, default 14). */
  sweepDeg?: number;
  /** Optional body roll/banking angle in degrees for gliding turns (clamped -40..40, default 0). */
  bankDeg?: number;
  /** Optional vertical body bob amplitude in pixels (clamped 0..32, default 6). */
  bobAmpPx?: number;
  /** Phase delay for feather-tip secondary follow-through in radians (clamped 0..1.4, default 0.55). */
  featherTipLagRad?: number;
  /** Optional starting phase offset in radians (default 0). */
  phaseOffsetRad?: number;
  /** Optional minimum wing angle clamp in degrees (default -72). */
  minWingDeg?: number;
  /** Optional maximum wing angle clamp in degrees (default 72). */
  maxWingDeg?: number;
}

export interface AvianLocomotionState {
  readonly active: boolean;
  readonly mode: AvianFlightMode;
  readonly phaseRad: number;
  readonly leftWingDeg: number;
  readonly rightWingDeg: number;
  readonly wingSweepDeg: number;
  readonly leftTipLagDeg: number;
  readonly rightTipLagDeg: number;
  readonly bodyBankDeg: number;
  readonly bodyBobY: number;
  readonly bodyPitchDeg: number;
}

const TWO_PI = Math.PI * 2;

const NEUTRAL_AVIAN_STATE: AvianLocomotionState = Object.freeze({
  active: false,
  mode: 'flap',
  phaseRad: 0,
  leftWingDeg: 0,
  rightWingDeg: 0,
  wingSweepDeg: 0,
  leftTipLagDeg: 0,
  rightTipLagDeg: 0,
  bodyBankDeg: 0,
  bodyBobY: 0,
  bodyPitchDeg: 0,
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

function normalizeBounds(minVal: number, maxVal: number): [number, number] {
  return minVal <= maxVal ? [minVal, maxVal] : [maxVal, minVal];
}

export function isAvianLocomotionEnabled(config?: AvianLocomotionConfig | null): boolean {
  return Boolean(config && config.enabled === true);
}

/** Returns the shared frozen neutral avian state (zero allocation). */
export function getNeutralAvianLocomotionState(): AvianLocomotionState {
  return NEUTRAL_AVIAN_STATE;
}

/**
 * Samples smooth periodic wing/body locomotion angles at `timeSec`.
 * Returns `NEUTRAL_AVIAN_STATE` immediately when disabled or omitted.
 */
export function sampleAvianLocomotion(
  timeSec: number,
  config?: AvianLocomotionConfig | null,
): AvianLocomotionState {
  if (!isAvianLocomotionEnabled(config)) {
    return NEUTRAL_AVIAN_STATE;
  }

  const c = config as AvianLocomotionConfig;
  const mode: AvianFlightMode = c.mode ?? 'flap';
  const t = finiteOr(timeSec, 0);

  const baseFreq = clamp(finiteOr(c.flapFreqHz, 3.2), 0.2, 12);
  const baseAmp = clamp(finiteOr(c.flapAmplitudeDeg, 38), 0, 75);
  const baseSweep = clamp(finiteOr(c.sweepDeg, 14), -35, 35);
  const targetBank = clamp(finiteOr(c.bankDeg, 0), -40, 40);
  const bobAmp = clamp(finiteOr(c.bobAmpPx, 6), 0, 32);
  const tipLagRad = clamp(finiteOr(c.featherTipLagRad, 0.55), 0, 1.4);
  const phaseOffset = finiteOr(c.phaseOffsetRad, 0);
  const [minWing, maxWing] = normalizeBounds(
    finiteOr(c.minWingDeg, -72),
    finiteOr(c.maxWingDeg, 72),
  );

  // Mode multipliers keep periodic motion organic without sudden snaps
  let freqMul = 1.0;
  let ampMul = 1.0;
  let sweepMul = 1.0;
  let bobMul = 1.0;
  let bankWave = 0;
  let basePitch = 0;

  if (mode === 'glide') {
    freqMul = 0.45;
    ampMul = 0.14;
    sweepMul = 0.25;
    bobMul = 0.7;
    bankWave = 3.5;
    basePitch = 2.0;
  } else if (mode === 'hover') {
    freqMul = 1.35;
    ampMul = 0.92;
    sweepMul = 1.25;
    bobMul = 0.65;
    basePitch = -6.0;
  } else if (mode === 'takeoff') {
    freqMul = 1.22;
    ampMul = 1.2;
    sweepMul = 1.1;
    bobMul = 1.25;
    basePitch = -12.0;
  }

  const phaseRad = wrapTwoPi(t * baseFreq * freqMul * TWO_PI + phaseOffset);
  // Subtle asymmetric stroke harmonic mimics brisk downstroke / softer upstroke
  const rawStroke = (Math.sin(phaseRad) + 0.14 * Math.sin(phaseRad * 2)) / 1.14;
  const wingBaseAngle = rawStroke * baseAmp * ampMul;

  const bankOffset = targetBank + Math.sin(phaseRad * 0.5) * bankWave;
  const bodyBankDeg = clamp(bankOffset, -40, 40);

  // Left and right wings mirror symmetrically around body roll
  const leftWingDeg = clamp(wingBaseAngle + bodyBankDeg * 0.12, minWing, maxWing);
  const rightWingDeg = clamp(-wingBaseAngle + bodyBankDeg * 0.12, minWing, maxWing);

  const wingSweepDeg = clamp(Math.cos(phaseRad) * baseSweep * sweepMul, -40, 40);

  // Feather-tip lag trails wing root phase for fluid secondary motion
  const laggedWave = Math.sin(phaseRad - tipLagRad);
  const tipAmp = baseAmp * ampMul * 0.48;
  const leftTipLagDeg = clamp(laggedWave * tipAmp, -65, 65);
  const rightTipLagDeg = clamp(-laggedWave * tipAmp, -65, 65);

  // Body bobs slightly opposite the downstroke lift impulse
  const bodyBobY = -Math.sin(phaseRad - 0.35) * bobAmp * bobMul;
  const bodyPitchDeg = clamp(basePitch + Math.cos(phaseRad) * (mode === 'glide' ? 1.5 : 3.2), -30, 30);

  return {
    active: true,
    mode,
    phaseRad,
    leftWingDeg,
    rightWingDeg,
    wingSweepDeg,
    leftTipLagDeg,
    rightTipLagDeg,
    bodyBankDeg,
    bodyBobY,
    bodyPitchDeg,
  };
}
