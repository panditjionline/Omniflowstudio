/**
 * Stage 4 — Batch 3: Optional Vehicle Mechanical Rig Math Helper.
 *
 * Strictly opt-in and zero-breaking:
 * - When `config` is omitted or `enabled !== true`, returns a shared frozen
 *   neutral state with zero allocations and zero mutation.
 * - Computes deterministic rolling wheel rotation from `wheelRadius` + `speed`,
 *   gentle chassis suspension bounce, and smooth door/flap hinge angles (`doorOpenT`).
 */

export interface VehicleMechanicalConfig {
  /** Opt-in flag; defaults to false so legacy blueprints experience zero change. */
  enabled?: boolean;
  /** Wheel radius in local pixels (clamped >= 1, default 18). */
  wheelRadius?: number;
  /** Forward/reverse linear speed in px/sec (clamped -600..600, default 0). */
  speed?: number;
  /** Optional contract alias for wheel linear speed (px/sec). */
  wheelSpeed?: number;
  /** Vertical chassis suspension bounce amplitude in pixels (clamped 0..16, default 2.5). */
  suspensionAmp?: number;
  /** Suspension oscillation frequency in Hz (clamped 0..12, default 2.4). */
  suspensionFreqHz?: number;
  /** Normalized door/flap open progress (`0` = closed, `1` = fully open, default `0`). */
  doorOpenT?: number;
  /** Maximum door/flap hinge swing in degrees (clamped 0..110, default 65). */
  maxDoorDeg?: number;
  /** Optional starting phase offset in radians (default 0). */
  phaseOffset?: number;
}

export interface VehicleMechanicalState {
  readonly active: boolean;
  /** Cumulative wheel rotation in degrees (`speed * timeSec / wheelRadius`). */
  readonly wheelRotationDeg: number;
  /** Gentle vertical chassis suspension bounce offset in pixels. */
  readonly suspensionBounceY: number;
  /** Subtle paired chassis pitch angle in degrees. */
  readonly chassisPitchDeg: number;
  /** Smooth eased door/flap hinge angle in degrees (`0..maxDoorDeg`). */
  readonly doorAngleDeg: number;
}

const TWO_PI = Math.PI * 2;
const RAD_TO_DEG = 180 / Math.PI;

const NEUTRAL_VEHICLE_RIG_STATE: VehicleMechanicalState = Object.freeze({
  active: false,
  wheelRotationDeg: 0,
  suspensionBounceY: 0,
  chassisPitchDeg: 0,
  doorAngleDeg: 0,
});

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

export function isVehicleRigEnabled(config?: VehicleMechanicalConfig | null): boolean {
  return Boolean(config && config.enabled === true);
}

/** Returns the shared frozen neutral vehicle rig state (zero allocation). */
export function getNeutralVehicleRigState(): VehicleMechanicalState {
  return NEUTRAL_VEHICLE_RIG_STATE;
}

/**
 * Evaluates deterministic wheel spin, chassis suspension bounce, and door hinge angle at `timeSec`.
 * Returns `NEUTRAL_VEHICLE_RIG_STATE` immediately when disabled or omitted.
 */
export function evaluateVehicleRig(
  timeSec: number,
  config?: VehicleMechanicalConfig | null,
): VehicleMechanicalState {
  if (!isVehicleRigEnabled(config)) {
    return NEUTRAL_VEHICLE_RIG_STATE;
  }

  const c = config as VehicleMechanicalConfig;
  const t = finiteOr(timeSec, 0);
  const wheelRadius = Math.max(1, finiteOr(c.wheelRadius, 18));
  const rawSpeed = c.speed ?? c.wheelSpeed ?? 0;
  const speed = clamp(finiteOr(rawSpeed, 0), -600, 600);
  const suspensionAmp = clamp(finiteOr(c.suspensionAmp, 2.5), 0, 16);
  const suspensionFreqHz = clamp(finiteOr(c.suspensionFreqHz, 2.4), 0, 12);
  const phaseOffset = finiteOr(c.phaseOffset, 0);
  const doorOpenT = clamp(finiteOr(c.doorOpenT, 0), 0, 1);
  const maxDoorDeg = clamp(finiteOr(c.maxDoorDeg, 65), 0, 110);

  // Rolling without slipping: arc length = speed * t => radians = (speed * t) / wheelRadius
  const wheelRotationDeg = ((speed * t) / wheelRadius) * RAD_TO_DEG;

  // Suspension bounce runs subtly even at idle engine rumble, stronger while moving
  const speedFactor = speed === 0 ? 0.25 : clamp(0.45 + Math.abs(speed) / 220, 0.45, 1.35);
  const suspPhase = t * suspensionFreqHz * TWO_PI + phaseOffset;
  const suspensionBounceY =
    (Math.sin(suspPhase) + 0.3 * Math.sin(suspPhase * 2.1 + 0.5)) *
    0.77 *
    suspensionAmp *
    speedFactor;
  const chassisPitchDeg = clamp(
    Math.cos(suspPhase * 0.5) * 0.42 * suspensionAmp * speedFactor,
    -6,
    6,
  );

  const doorAngleDeg = easeOutCubic(doorOpenT) * maxDoorDeg;

  return {
    active: true,
    wheelRotationDeg,
    suspensionBounceY,
    chassisPitchDeg,
    doorAngleDeg,
  };
}
