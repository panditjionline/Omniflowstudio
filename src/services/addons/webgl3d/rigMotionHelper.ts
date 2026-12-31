/**
 * OmniFlow Phase 4 Opt-In Helper: Articulated Rig Gaze Tracking & Organic Damped-Noise Motion
 *
 * - Pure deterministic CPU math (zero `three` imports, zero per-frame heap allocations).
 * - Used by `webgl3dLayerAddon.ts` when a mesh opts into `gazeTarget` or `proceduralMotion` wave `"dampedNoise"`.
 */

export interface Webgl3dGazeTargetSpec {
  target?: string | [number, number, number] | { x?: number; y?: number; z?: number };
  maxYawDeg?: number;
  maxPitchDeg?: number;
  weight?: number;
}

export interface NormalizedWebgl3dGaze {
  enabled: boolean;
  targetMode: 'camera' | 'mesh' | 'point';
  targetMeshId: string;
  targetPoint: [number, number, number];
  maxYawRad: number;
  maxPitchRad: number;
  weight: number;
}

export interface Webgl3dGazeRotOut {
  pitchAdd: number;
  yawAdd: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Deterministic multi-octave irrational-frequency damped noise in `[-1, 1]`.
 * Gives organic non-periodic head drift / camera breathing while staying 100% seek-exact.
 */
export function evaluateDampedNoise1D(
  timeSec: number,
  freqHz: number,
  phaseRad: number,
): number {
  const t = isFiniteNum(timeSec) ? timeSec : 0;
  const w = t * clamp(freqHz, 0, 12) * Math.PI * 2 + (isFiniteNum(phaseRad) ? phaseRad : 0);
  const raw =
    0.58 * Math.sin(w) +
    0.29 * Math.sin(w * 1.6180339 + 1.13) +
    0.13 * Math.sin(w * 2.7182818 + 2.47);
  // Smooth soft-saturation curve keeps extrema silky without clipping corners
  return Math.tanh(raw * 1.15) / Math.tanh(1.15);
}

export function normalizeWebgl3dGaze(
  rawTarget: unknown,
  rawMaxYawDeg?: unknown,
  rawMaxPitchDeg?: unknown,
): NormalizedWebgl3dGaze {
  const disabled: NormalizedWebgl3dGaze = {
    enabled: false,
    targetMode: 'camera',
    targetMeshId: '',
    targetPoint: [0, 0, 0],
    maxYawRad: (35 * Math.PI) / 180,
    maxPitchRad: (22 * Math.PI) / 180,
    weight: 1,
  };
  if (rawTarget === undefined || rawTarget === null || rawTarget === false) {
    return disabled;
  }

  let targetVal: unknown = rawTarget;
  let objMaxYaw = rawMaxYawDeg;
  let objMaxPitch = rawMaxPitchDeg;
  let weight = 1;

  if (typeof rawTarget === 'object' && !Array.isArray(rawTarget)) {
    const obj = rawTarget as Webgl3dGazeTargetSpec & { x?: number; y?: number; z?: number };
    if (obj.target !== undefined) {
      targetVal = obj.target;
      if (obj.maxYawDeg !== undefined) objMaxYaw = obj.maxYawDeg;
      if (obj.maxPitchDeg !== undefined) objMaxPitch = obj.maxPitchDeg;
      if (isFiniteNum(obj.weight)) weight = clamp(obj.weight, 0, 1);
    } else if (isFiniteNum(obj.x) || isFiniteNum(obj.y) || isFiniteNum(obj.z)) {
      targetVal = [
        isFiniteNum(obj.x) ? obj.x : 0,
        isFiniteNum(obj.y) ? obj.y : 0,
        isFiniteNum(obj.z) ? obj.z : 0,
      ];
    }
  }

  const maxYawRad = (clamp(isFiniteNum(objMaxYaw) ? objMaxYaw : 35, 0, 85) * Math.PI) / 180;
  const maxPitchRad = (clamp(isFiniteNum(objMaxPitch) ? objMaxPitch : 22, 0, 75) * Math.PI) / 180;

  if (targetVal === true || (typeof targetVal === 'string' && targetVal.trim().toLowerCase() === 'camera')) {
    return {
      enabled: true,
      targetMode: 'camera',
      targetMeshId: '',
      targetPoint: [0, 0, 0],
      maxYawRad,
      maxPitchRad,
      weight,
    };
  }
  if (typeof targetVal === 'string' && targetVal.trim().length > 0) {
    return {
      enabled: true,
      targetMode: 'mesh',
      targetMeshId: targetVal.trim(),
      targetPoint: [0, 0, 0],
      maxYawRad,
      maxPitchRad,
      weight,
    };
  }
  if (Array.isArray(targetVal) && targetVal.length >= 3) {
    const px = isFiniteNum(targetVal[0]) ? targetVal[0] : 0;
    const py = isFiniteNum(targetVal[1]) ? targetVal[1] : 0;
    const pz = isFiniteNum(targetVal[2]) ? targetVal[2] : 0;
    return {
      enabled: true,
      targetMode: 'point',
      targetMeshId: '',
      targetPoint: [px, py, pz],
      maxYawRad,
      maxPitchRad,
      weight,
    };
  }
  return disabled;
}

function wrapAngleRad(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

/**
 * Computes clamped relative pitch (X) and yaw (Y) offsets for a node at `(nodeX, nodeY, nodeZ)`
 * looking toward `(tgtX, tgtY, tgtZ)` relative to forward +Z and `baseRotX/Y`.
 */
export function evaluateGazeRotationOffset(
  spec: NormalizedWebgl3dGaze,
  nodeX: number,
  nodeY: number,
  nodeZ: number,
  tgtX: number,
  tgtY: number,
  tgtZ: number,
  baseRotX: number,
  baseRotY: number,
  target?: Webgl3dGazeRotOut,
): Webgl3dGazeRotOut {
  const out: Webgl3dGazeRotOut = target ?? { pitchAdd: 0, yawAdd: 0 };
  out.pitchAdd = 0;
  out.yawAdd = 0;
  if (!spec.enabled) return out;

  const dx = tgtX - nodeX;
  const dy = tgtY - nodeY;
  const dz = tgtZ - nodeZ;
  const horiz = Math.hypot(dx, dz);
  if (horiz < 1e-4 && Math.abs(dy) < 1e-4) return out;

  const desiredYaw = Math.atan2(dx, dz);
  const desiredPitch = -Math.atan2(dy, Math.max(1e-4, horiz));
  const relYaw = wrapAngleRad(desiredYaw - baseRotY);
  const relPitch = wrapAngleRad(desiredPitch - baseRotX);

  out.yawAdd = clamp(relYaw, -spec.maxYawRad, spec.maxYawRad) * spec.weight;
  out.pitchAdd = clamp(relPitch, -spec.maxPitchRad, spec.maxPitchRad) * spec.weight;
  return out;
}
