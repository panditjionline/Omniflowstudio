/**
 * OmniFlow Batch 9 Pure-TypeScript Scrub-Deterministic 3D Physics Motion Helper:
 * - Closed-form O(1) per-frame kinematic simulation for `ballistic` (bounce/gravity/drag)
 *   and `pendulum` (damped harmonic swing + optional pivot arm offset).
 * - 100% forward & backward scrub-deterministic (zero persistent integrator state).
 * - Zero per-frame heap allocations (`evaluatePhysicsMotionInto` writes into caller scratch).
 * - 100% opt-in / default OFF when `meshes[].physicsMotion` is omitted or `enabled: false`.
 */

import type * as ThreeNS from 'three';
import { clampNumeric, isFiniteNumber, pickNumericOverride } from './overrideResolver';

export type Webgl3dPhysicsMotionMode = 'ballistic' | 'pendulum';
export type Webgl3dPendulumAxis = 'x' | 'y' | 'z';

export interface Webgl3dPhysicsMotionSpec {
  enabled?: boolean;
  mode?: Webgl3dPhysicsMotionMode | string;
  startSec?: number;
  startT?: number;
  /** Ballistic initial velocity [vx, vy, vz] in m/s */
  velocity?: [number, number, number] | { x?: number; y?: number; z?: number };
  /** Gravitational acceleration in m/s^2 (default -9.81, clamped -40..0) */
  gravity?: number;
  /** Optional floor Y plane in local/parent space for bounce restitution (null disables floor bounce) */
  floorY?: number | null;
  /** Bounce restitution [0..0.95] (default 0.55) */
  restitution?: number;
  /** Maximum analytical bounce arcs [0..12] (default 6) */
  maxBounces?: number;
  /** Linear velocity damping / decay [0..5] (default 0.15) */
  damping?: number;
  /** Pendulum swing axis: 'x' | 'y' | 'z' (default 'z') */
  axis?: Webgl3dPendulumAxis | string;
  /** Optional pendulum arm radius in meters [0..20] (default 0) */
  length?: number;
  /** Pendulum peak angle in degrees [-180..180] (default 28) */
  maxAngleDeg?: number;
  /** Pendulum frequency in Hz [0.05..12] (default 1.2) */
  freq?: number;
  /** Pendulum initial phase offset in degrees [-360..360] (default 0) */
  phaseDeg?: number;
}

export interface NormalizedWebgl3dPhysicsMotion {
  enabled: boolean;
  mode: Webgl3dPhysicsMotionMode;
  startSec: number | null;
  startT: number | null;
  velocity: [number, number, number];
  gravity: number;
  floorY: number | null;
  restitution: number;
  maxBounces: number;
  damping: number;
  axis: Webgl3dPendulumAxis;
  length: number;
  maxAngleRad: number;
  freq: number;
  phaseRad: number;
}

export interface Webgl3dPhysicsMotionOut {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

export function createPhysicsMotionScratch(): Webgl3dPhysicsMotionOut {
  return { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 };
}

function parseVelocityTuple(raw: unknown): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    return [
      clampNumeric(isFiniteNumber(raw[0]) ? raw[0] : 0, -50, 50),
      clampNumeric(isFiniteNumber(raw[1]) ? raw[1] : 0, -50, 50),
      clampNumeric(isFiniteNumber(raw[2]) ? raw[2] : 0, -50, 50),
    ];
  }
  if (raw && typeof raw === 'object') {
    const o = raw as { x?: unknown; y?: unknown; z?: unknown };
    return [
      clampNumeric(isFiniteNumber(o.x) ? o.x : 0, -50, 50),
      clampNumeric(isFiniteNumber(o.y) ? o.y : 0, -50, 50),
      clampNumeric(isFiniteNumber(o.z) ? o.z : 0, -50, 50),
    ];
  }
  return [0, 0, 0];
}

export function normalizeWebgl3dPhysicsMotion(raw: unknown): NormalizedWebgl3dPhysicsMotion {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (raw as { enabled?: unknown }).enabled === false) {
    return {
      enabled: false,
      mode: 'ballistic',
      startSec: null,
      startT: null,
      velocity: [0, 0, 0],
      gravity: -9.81,
      floorY: null,
      restitution: 0.55,
      maxBounces: 6,
      damping: 0.15,
      axis: 'z',
      length: 0,
      maxAngleRad: (28 * Math.PI) / 180,
      freq: 1.2,
      phaseRad: 0,
    };
  }
  const obj = raw as Webgl3dPhysicsMotionSpec;
  const rawMode = typeof obj.mode === 'string' ? obj.mode.trim().toLowerCase() : '';
  const mode: Webgl3dPhysicsMotionMode = rawMode === 'pendulum' ? 'pendulum' : 'ballistic';
  const rawAxis = typeof obj.axis === 'string' ? obj.axis.trim().toLowerCase() : '';
  const axis: Webgl3dPendulumAxis =
    rawAxis === 'x' ? 'x' : rawAxis === 'y' ? 'y' : 'z';

  const startSec = isFiniteNumber(obj.startSec) ? clampNumeric(obj.startSec, 0, 600) : null;
  const startT = isFiniteNumber(obj.startT) ? clampNumeric(obj.startT, 0, 1) : null;
  const velocity = parseVelocityTuple(obj.velocity);
  const gravity = clampNumeric(pickNumericOverride(obj.gravity, -9.81, -9.81), -40, 0);
  const floorY =
    obj.floorY === null || obj.floorY === undefined
      ? null
      : isFiniteNumber(obj.floorY)
        ? clampNumeric(obj.floorY, -200, 200)
        : null;
  const restitution = clampNumeric(pickNumericOverride(obj.restitution, 0.55, 0.55), 0, 0.95);
  const maxBounces = Math.round(clampNumeric(pickNumericOverride(obj.maxBounces, 6, 6), 0, 12));
  const defaultDamping = mode === 'pendulum' ? 0.25 : 0.15;
  const damping = clampNumeric(pickNumericOverride(obj.damping, defaultDamping, defaultDamping), 0, 5);
  const length = clampNumeric(pickNumericOverride(obj.length, 0, 0), 0, 20);
  const maxAngleDeg = clampNumeric(pickNumericOverride(obj.maxAngleDeg, 28, 28), -180, 180);
  const freq = clampNumeric(pickNumericOverride(obj.freq, 1.2, 1.2), 0.05, 12);
  const phaseDeg = clampNumeric(pickNumericOverride(obj.phaseDeg, 0, 0), -360, 360);

  return {
    enabled: true,
    mode,
    startSec,
    startT,
    velocity,
    gravity,
    floorY,
    restitution,
    maxBounces,
    damping,
    axis,
    length,
    maxAngleRad: (maxAngleDeg * Math.PI) / 180,
    freq,
    phaseRad: (phaseDeg * Math.PI) / 180,
  };
}

/**
 * Pure closed-form evaluator writing relative position/rotation deltas into `out`.
 * `basePosY` is used only when `mode === 'ballistic'` and `floorY !== null` to compute bounce contact height.
 */
export function evaluatePhysicsMotionInto(
  spec: NormalizedWebgl3dPhysicsMotion,
  shotTimeSec: number,
  shotDurationSec: number,
  basePosY = 0,
  out: Webgl3dPhysicsMotionOut = createPhysicsMotionScratch(),
  _threeTypes?: typeof ThreeNS,
): Webgl3dPhysicsMotionOut {
  out.posX = 0;
  out.posY = 0;
  out.posZ = 0;
  out.rotX = 0;
  out.rotY = 0;
  out.rotZ = 0;
  if (!spec.enabled) return out;

  const safeDur = isFiniteNumber(shotDurationSec) && shotDurationSec > 0 ? shotDurationSec : 4;
  const t0 =
    spec.startSec !== null
      ? spec.startSec
      : spec.startT !== null
        ? spec.startT * safeDur
        : 0;
  const rawDt = (isFiniteNumber(shotTimeSec) ? shotTimeSec : 0) - t0;

  if (spec.mode === 'pendulum') {
    const dt = rawDt > 0 ? rawDt : 0;
    const omega = Math.PI * 2 * spec.freq;
    const env = dt > 0 && spec.damping > 0 ? Math.exp(-spec.damping * dt) : 1;
    const theta = spec.maxAngleRad * env * Math.cos(omega * dt + spec.phaseRad);
    if (spec.axis === 'x') {
      out.rotX = theta;
      if (spec.length > 0) {
        out.posZ = Math.sin(theta) * spec.length;
        out.posY = (1 - Math.cos(theta)) * spec.length;
      }
    } else if (spec.axis === 'y') {
      out.rotY = theta;
    } else {
      out.rotZ = theta;
      if (spec.length > 0) {
        out.posX = -Math.sin(theta) * spec.length;
        out.posY = (1 - Math.cos(theta)) * spec.length;
      }
    }
    return out;
  }

  // Ballistic closed-form trajectory with optional floor bounce
  if (rawDt <= 0) return out;
  const dt = rawDt;
  const horizFactor =
    spec.damping > 1e-4 ? (1 - Math.exp(-spec.damping * dt)) / spec.damping : dt;
  out.posX = spec.velocity[0] * horizFactor;
  out.posZ = spec.velocity[2] * horizFactor;

  const g = spec.gravity;
  const vy0 = spec.velocity[1];
  if (spec.floorY === null || g >= -1e-4) {
    out.posY = vy0 * dt + 0.5 * g * dt * dt;
    return out;
  }

  const relFloor = spec.floorY - basePosY;
  // Already strictly below floor at launch: clamp to floor immediately
  if (relFloor > 0) {
    out.posY = relFloor;
    return out;
  }

  let rem = dt;
  let curRelY = 0;
  let curVy = vy0;
  let bouncesLeft = spec.maxBounces;

  for (let b = 0; b <= spec.maxBounces; b++) {
    // Solve 0.5*g*tau^2 + curVy*tau + (curRelY - relFloor) = 0 for tau > 0
    const a = 0.5 * g; // < 0
    const bCoef = curVy;
    const c = curRelY - relFloor;
    const disc = bCoef * bCoef - 4 * a * c;
    if (disc < 0) {
      out.posY = curRelY + curVy * rem + 0.5 * g * rem * rem;
      return out;
    }
    const sqrtDisc = Math.sqrt(disc);
    const tHit = (-bCoef - sqrtDisc) / (2 * a); // positive descending root since a < 0
    if (!(tHit > 1e-6) || rem <= tHit) {
      out.posY = curRelY + curVy * rem + 0.5 * g * rem * rem;
      if (out.posY < relFloor) out.posY = relFloor;
      return out;
    }
    // Reaches floor at tHit
    rem -= tHit;
    const impactVy = -(curVy + g * tHit); // upward speed after impact before restitution
    const nextVy = impactVy * spec.restitution;
    curRelY = relFloor;
    if (bouncesLeft <= 0 || nextVy < 0.03) {
      out.posY = relFloor;
      return out;
    }
    bouncesLeft -= 1;
    curVy = nextVy;
  }

  out.posY = relFloor;
  return out;
}
