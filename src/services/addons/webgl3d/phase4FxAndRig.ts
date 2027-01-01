/**
 * OmniFlow Phase 4 Pure-TypeScript Helpers:
 * - Lightweight 3D Particle System (`"sparks" | "dust" | "embers" | "magic"`)
 * - Optional Mesh Trail Ribbon spec
 * - Seek-Deterministic Ground Foot-Locking / IK Clamping (`footLock`)
 * - Modular 3D `expressionTrack` blending (presets + custom channel deltas)
 *
 * STRICT RULES:
 * - ZERO `three` runtime or type imports (safe for pure validators and 2D bundles).
 * - Strict 6-digit `#RRGGBB` hex colors with separate numeric `opacity`.
 * - 100% opt-in: omitting any field produces zero change to legacy scenes.
 * - Zero per-frame allocations inside evaluators.
 */

import { clampNumeric, mergeNumericOverrides, pickNumericOverride } from './overrideResolver';

export const WEBGL3D_PARTICLE_PRESETS = ['sparks', 'dust', 'embers', 'magic'] as const;
export type Webgl3dParticlePreset = (typeof WEBGL3D_PARTICLE_PRESETS)[number];

export const WEBGL3D_PARTICLE_BLEND_MODES = ['normal', 'additive'] as const;
export type Webgl3dParticleBlendMode = (typeof WEBGL3D_PARTICLE_BLEND_MODES)[number];

export const WEBGL3D_MAX_PARTICLE_SYSTEMS = 4;
export const WEBGL3D_MAX_PARTICLES_PER_SYSTEM = 160;
export const WEBGL3D_MAX_TRAIL_RIBBONS = 4;
export const WEBGL3D_MAX_TRAIL_SEGMENTS = 24;
export const WEBGL3D_MAX_EXPRESSION_KEYS = 32;

export const WEBGL3D_FOOTLOCK_MODES = ['clamp', 'pin'] as const;
export type Webgl3dFootLockMode = (typeof WEBGL3D_FOOTLOCK_MODES)[number];

export const WEBGL3D_EXPRESSION_PRESETS = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'surprised',
  'blink',
  'focus',
  'smirk',
  'worried',
] as const;
export type Webgl3dExpressionPreset = (typeof WEBGL3D_EXPRESSION_PRESETS)[number];

export const WEBGL3D_EXPRESSION_ROLES = [
  'eyeLeft',
  'eyeRight',
  'eyebrowLeft',
  'eyebrowRight',
  'mouth',
  'head',
  'blush',
] as const;
export type Webgl3dExpressionRole = (typeof WEBGL3D_EXPRESSION_ROLES)[number];

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeHex6(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && HEX_6_RE.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return fallback;
}

function toVec3(
  raw: unknown,
  fallback: [number, number, number],
  uniformFallback = false,
): [number, number, number] {
  if (uniformFallback && isFiniteNum(raw)) {
    const v = clamp(Math.abs(raw), 0.05, 40);
    return [v, v, v];
  }
  if (Array.isArray(raw) && raw.length >= 3) {
    return [
      isFiniteNum(raw[0]) ? raw[0] : fallback[0],
      isFiniteNum(raw[1]) ? raw[1] : fallback[1],
      isFiniteNum(raw[2]) ? raw[2] : fallback[2],
    ];
  }
  if (raw && typeof raw === 'object') {
    const o = raw as { x?: unknown; y?: unknown; z?: unknown };
    return [
      isFiniteNum(o.x) ? o.x : fallback[0],
      isFiniteNum(o.y) ? o.y : fallback[1],
      isFiniteNum(o.z) ? o.z : fallback[2],
    ];
  }
  return fallback;
}

// ============================================================================
// 1. Lightweight 3D Particle System (single draw-call THREE.Points)
// ============================================================================

export interface Webgl3dParticleSystemSpec {
  enabled?: boolean;
  id?: string;
  preset?: Webgl3dParticlePreset | string;
  count?: number;
  origin?: [number, number, number] | { x?: number; y?: number; z?: number };
  spread?: number | [number, number, number] | { x?: number; y?: number; z?: number };
  color?: string;
  secondaryColor?: string;
  opacity?: number;
  size?: number;
  speed?: number;
  gravity?: number;
  turbulence?: number;
  floorY?: number;
  bounce?: number;
  lifeSec?: number;
  seed?: number;
  followMeshId?: string;
  softPuff?: boolean;
  scaleOverLife?: [number, number];
  alphaOverLife?: [number, number, number];
  blendMode?: Webgl3dParticleBlendMode | string;
}

export interface NormalizedWebgl3dParticleSystem {
  enabled: boolean;
  id: string;
  preset: Webgl3dParticlePreset;
  count: number;
  origin: [number, number, number];
  spread: [number, number, number];
  color: string;
  secondaryColor: string | null;
  opacity: number;
  size: number;
  speed: number;
  gravity: number;
  turbulence: number;
  floorY: number | null;
  bounce: number;
  lifeSec: number;
  seed: number;
  followMeshId: string | null;
  softPuff: boolean;
  scaleOverLife: [number, number] | null;
  alphaOverLife: [number, number, number] | null;
  blendMode: Webgl3dParticleBlendMode;
}

const PARTICLE_PRESET_DEFAULTS: Record<
  Webgl3dParticlePreset,
  {
    count: number;
    spread: [number, number, number];
    color: string;
    secondaryColor: string;
    opacity: number;
    size: number;
    speed: number;
    gravity: number;
    turbulence: number;
    lifeSec: number;
  }
> = {
  sparks: {
    count: 64,
    spread: [1.6, 0.8, 1.6],
    color: '#FDE047',
    secondaryColor: '#FB923C',
    opacity: 0.9,
    size: 0.14,
    speed: 1.6,
    gravity: -1.8,
    turbulence: 0.45,
    lifeSec: 1.6,
  },
  dust: {
    count: 72,
    spread: [6.0, 3.6, 5.0],
    color: '#E2E8F0',
    secondaryColor: '#CBD5E1',
    opacity: 0.42,
    size: 0.1,
    speed: 0.35,
    gravity: 0.04,
    turbulence: 0.55,
    lifeSec: 6.0,
  },
  embers: {
    count: 64,
    spread: [3.6, 1.2, 3.2],
    color: '#F97316',
    secondaryColor: '#EF4444',
    opacity: 0.86,
    size: 0.15,
    speed: 0.95,
    gravity: 0.65,
    turbulence: 0.85,
    lifeSec: 3.2,
  },
  magic: {
    count: 80,
    spread: [2.4, 2.8, 2.4],
    color: '#7DD3FC',
    secondaryColor: '#C084FC',
    opacity: 0.88,
    size: 0.16,
    speed: 0.85,
    gravity: 0.18,
    turbulence: 0.65,
    lifeSec: 3.6,
  },
};

export function isValidWebgl3dParticlePreset(raw: unknown): raw is Webgl3dParticlePreset {
  if (typeof raw !== 'string') return false;
  const k = raw.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PARTICLE_PRESET_DEFAULTS, k);
}

export function normalizeWebgl3dParticleSystems(
  raw: boolean | string | Webgl3dParticleSystemSpec | Array<boolean | string | Webgl3dParticleSystemSpec> | undefined,
  opts?: { maxSystems?: number; maxParticlesPerSystem?: number },
): NormalizedWebgl3dParticleSystem[] {
  if (raw === undefined || raw === false || raw === null) return [];
  const maxSystems =
    typeof opts?.maxSystems === 'number' && Number.isFinite(opts.maxSystems) && opts.maxSystems >= 1
      ? Math.round(opts.maxSystems)
      : WEBGL3D_MAX_PARTICLE_SYSTEMS;
  const maxParticles =
    typeof opts?.maxParticlesPerSystem === 'number' &&
    Number.isFinite(opts.maxParticlesPerSystem) &&
    opts.maxParticlesPerSystem >= 8
      ? Math.round(opts.maxParticlesPerSystem)
      : WEBGL3D_MAX_PARTICLES_PER_SYSTEM;
  const items: unknown[] = Array.isArray(raw) ? raw : [raw];
  const out: NormalizedWebgl3dParticleSystem[] = [];

  for (let i = 0; i < items.length && out.length < maxSystems; i++) {
    const item = items[i];
    if (item === false || item === null || item === undefined) continue;
    const isStr = typeof item === 'string';
    const obj = !isStr && typeof item === 'object' ? (item as Webgl3dParticleSystemSpec) : null;
    if (obj && obj.enabled === false) continue;

    const rawPreset = isStr
      ? item
      : typeof obj?.preset === 'string'
        ? obj.preset
        : 'dust';
    const presetKey = rawPreset.trim().toLowerCase();
    const preset: Webgl3dParticlePreset = Object.prototype.hasOwnProperty.call(
      PARTICLE_PRESET_DEFAULTS,
      presetKey,
    )
      ? (presetKey as Webgl3dParticlePreset)
      : 'dust';
    const defs = PARTICLE_PRESET_DEFAULTS[preset];

    const count = Math.round(
      clamp(isFiniteNum(obj?.count) ? obj!.count! : defs.count, 8, maxParticles),
    );
    const origin = toVec3(obj?.origin, [0, 0, 0]);
    const spread = toVec3(obj?.spread, defs.spread, true);
    const color = sanitizeHex6(obj?.color, defs.color);
    const secondaryColor =
      obj?.secondaryColor !== undefined
        ? HEX_6_RE.test(String(obj.secondaryColor).trim())
          ? String(obj.secondaryColor).trim().toUpperCase()
          : null
        : defs.secondaryColor;
    const followMeshId =
      typeof obj?.followMeshId === 'string' && obj.followMeshId.trim()
        ? obj.followMeshId.trim()
        : null;

    let scaleOverLife: [number, number] | null = null;
    if (Array.isArray(obj?.scaleOverLife) && obj!.scaleOverLife.length >= 1 && isFiniteNum(obj!.scaleOverLife[0])) {
      const s0 = clampNumeric(obj!.scaleOverLife[0], 0.05, 6);
      const s1 = clampNumeric(
        isFiniteNum(obj!.scaleOverLife[1]) ? obj!.scaleOverLife[1] : s0,
        0.05,
        6,
      );
      scaleOverLife = [s0, s1];
    }

    let alphaOverLife: [number, number, number] | null = null;
    if (Array.isArray(obj?.alphaOverLife) && obj!.alphaOverLife.length >= 2 && isFiniteNum(obj!.alphaOverLife[0])) {
      const a0 = clampNumeric(obj!.alphaOverLife[0], 0, 1);
      if (obj!.alphaOverLife.length >= 3 && isFiniteNum(obj!.alphaOverLife[1]) && isFiniteNum(obj!.alphaOverLife[2])) {
        alphaOverLife = [a0, clampNumeric(obj!.alphaOverLife[1], 0, 1), clampNumeric(obj!.alphaOverLife[2], 0, 1)];
      } else if (isFiniteNum(obj!.alphaOverLife[1])) {
        const a2 = clampNumeric(obj!.alphaOverLife[1], 0, 1);
        alphaOverLife = [a0, (a0 + a2) * 0.5, a2];
      }
    }

    const rawBlend = typeof obj?.blendMode === 'string' ? obj.blendMode.trim().toLowerCase() : '';
    const blendMode: Webgl3dParticleBlendMode =
      rawBlend === 'normal' || rawBlend === 'additive'
        ? (rawBlend as Webgl3dParticleBlendMode)
        : preset === 'dust'
          ? 'normal'
          : 'additive';

    out.push({
      enabled: true,
      id: typeof obj?.id === 'string' && obj.id.trim() ? obj.id.trim() : `particles_${i}`,
      preset,
      count,
      origin,
      spread,
      color,
      secondaryColor,
      opacity: clampNumeric(pickNumericOverride(obj?.opacity, defs.opacity, 0.5), 0.05, 1),
      size: clampNumeric(pickNumericOverride(obj?.size, defs.size, 0.12), 0.02, 0.8),
      speed: clampNumeric(pickNumericOverride(obj?.speed, defs.speed, 0.5), 0.05, 5),
      gravity: clampNumeric(pickNumericOverride(obj?.gravity, defs.gravity, 0), -4, 4),
      turbulence: clampNumeric(pickNumericOverride(obj?.turbulence, defs.turbulence, 0.5), 0, 2),
      floorY: isFiniteNum(obj?.floorY) ? clampNumeric(obj!.floorY!, -100, 100) : null,
      bounce: clampNumeric(pickNumericOverride(obj?.bounce, 0, 0), 0, 0.95),
      lifeSec: clampNumeric(pickNumericOverride(obj?.lifeSec, defs.lifeSec, 3), 0.4, 12),
      seed: pickNumericOverride(obj?.seed, 13.7 + i * 7.1, 13.7 + i * 7.1),
      followMeshId,
      softPuff: obj?.softPuff === true,
      scaleOverLife,
      alphaOverLife,
      blendMode,
    });
  }
  return out;
}

/** Deterministic PRNG helper (Mulberry32) used once at scene rebuild. */
function mulberry32(seed: number): () => number {
  let a = Math.floor(seed * 10000) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates packed per-particle deterministic seeds once at scene rebuild:
 * stride 6 per particle: `[phase, randX, randY, randZ, speedJitter, colorMix]`.
 */
export function buildDeterministicParticleSeeds(
  count: number,
  seed: number,
  maxParticlesPerSystem = WEBGL3D_MAX_PARTICLES_PER_SYSTEM,
): Float32Array {
  const cap =
    typeof maxParticlesPerSystem === 'number' && Number.isFinite(maxParticlesPerSystem) && maxParticlesPerSystem >= 1
      ? Math.round(maxParticlesPerSystem)
      : WEBGL3D_MAX_PARTICLES_PER_SYSTEM;
  const safeCount = Math.max(1, Math.min(cap, Math.round(count)));
  const data = new Float32Array(safeCount * 6);
  const rand = mulberry32(seed);
  for (let i = 0; i < safeCount; i++) {
    const o = i * 6;
    data[o] = rand(); // phase [0..1)
    data[o + 1] = rand() * 2 - 1; // randX [-1..1]
    data[o + 2] = rand(); // randY [0..1]
    data[o + 3] = rand() * 2 - 1; // randZ [-1..1]
    data[o + 4] = 0.65 + rand() * 0.7; // speedJitter [0.65..1.35]
    data[o + 5] = rand(); // colorMix [0..1]
  }
  return data;
}

/**
 * Zero-allocation, seek-deterministic particle position evaluator.
 * Writes XYZ positions directly into pre-allocated `outPositions` (`Float32Array`).
 */
export function evaluateParticlePositionsInPlace(
  spec: NormalizedWebgl3dParticleSystem,
  seeds: Float32Array,
  timeSec: number,
  outPositions: Float32Array,
  outAges?: Float32Array,
): void {
  const t = isFiniteNum(timeSec) ? timeSec : 0;
  const count = Math.min(spec.count, Math.floor(seeds.length / 6), Math.floor(outPositions.length / 3));
  const sx = spec.spread[0];
  const sy = spec.spread[1];
  const sz = spec.spread[2];
  const ox = spec.origin[0];
  const oy = spec.origin[1];
  const oz = spec.origin[2];
  const life = spec.lifeSec;
  const spd = spec.speed;
  const grav = spec.gravity;
  const turb = spec.turbulence;
  const floorY = spec.floorY;
  const bounce = spec.bounce;

  for (let i = 0; i < count; i++) {
    const s = i * 6;
    const phase = seeds[s];
    const rx = seeds[s + 1];
    const ry = seeds[s + 2];
    const rz = seeds[s + 3];
    const sj = seeds[s + 4];
    const ageNorm = (((t * spd * sj) / life + phase) % 1 + 1) % 1;
    const age = ageNorm * life;

    let x = ox;
    let y = oy;
    let z = oz;

    if (spec.preset === 'sparks') {
      const radialSpeed = 0.65 + sj * 0.75;
      x += rx * sx * ageNorm * radialSpeed;
      z += rz * sz * ageNorm * radialSpeed;
      if (floorY !== null && grav < -1e-4) {
        // Closed-form multi-bounce ballistic height (zero mutable state, exact forward/backward seek parity).
        const gEff = Math.abs(grav) * 0.45;
        const v0 = (ry * sy * 2.2) / Math.max(0.05, life);
        const y0 = oy + 0.15;
        let h = y0 + v0 * age - 0.5 * gEff * age * age;
        if (h < floorY) {
          if (bounce > 0.001) {
            const disc = v0 * v0 + 2 * gEff * Math.max(0, y0 - floorY);
            const tHit = (v0 + Math.sqrt(Math.max(0, disc))) / gEff;
            let vImpact = Math.sqrt(Math.max(0, disc)) * bounce;
            let rem = age - tHit;
            let bouncedY = floorY;
            for (let b = 0; b < 6 && rem >= 0 && vImpact > 0.02; b++) {
              const tArc = (2 * vImpact) / gEff;
              if (rem <= tArc) {
                bouncedY = floorY + vImpact * rem - 0.5 * gEff * rem * rem;
                break;
              }
              rem -= tArc;
              vImpact *= bounce;
            }
            h = Math.max(floorY, bouncedY);
          } else {
            h = floorY;
          }
        }
        y = h;
      } else {
        y += ry * sy * ageNorm * 2.2 + 0.5 * grav * age * age * 0.45 + 0.15;
      }
      if (turb > 0) {
        x += Math.sin(age * 7.5 + phase * 18.0) * 0.08 * turb;
        z += Math.cos(age * 6.8 + phase * 14.0) * 0.08 * turb;
      }
    } else if (spec.preset === 'embers') {
      const curl = Math.sin(t * 1.9 + phase * 22.0) * turb * 0.42;
      const curlZ = Math.cos(t * 1.6 + phase * 19.0) * turb * 0.42;
      x += rx * sx * 0.5 + curl * (0.4 + ageNorm * 0.8);
      z += rz * sz * 0.5 + curlZ * (0.4 + ageNorm * 0.8);
      y += (ry * 0.25 + ageNorm) * (sy * 2.4 + Math.max(0, grav) * 1.6);
    } else if (spec.preset === 'magic') {
      const angle = phase * Math.PI * 2 + t * spd * (0.8 + sj * 0.6) + ageNorm * 3.8;
      const radius = (0.35 + 0.65 * Math.sqrt(Math.abs(rx))) * (0.55 + 0.45 * Math.sin(ageNorm * Math.PI));
      x += Math.cos(angle) * sx * 0.5 * radius + Math.sin(t * 1.4 + phase * 12.0) * 0.12 * turb;
      z += Math.sin(angle) * sz * 0.5 * radius + Math.cos(t * 1.2 + phase * 15.0) * 0.12 * turb;
      y += (ageNorm - 0.15) * sy + ry * 0.45 + Math.sin(angle * 2.0) * 0.14;
    } else {
      // dust: gentle ambient motes
      x += rx * sx * 0.5 + Math.sin(t * 0.55 * spd + phase * 25.0) * 0.38 * turb;
      z += rz * sz * 0.5 + Math.cos(t * 0.48 * spd + phase * 17.0) * 0.38 * turb;
      y += (ry - 0.5) * sy + Math.sin(t * 0.38 * spd + phase * 31.0) * 0.26 * turb + grav * (ageNorm - 0.5) * 0.6;
    }

    // Closed-form floor clamp + elastic bounce restitution for non-sparks presets when floorY is set
    if (floorY !== null && spec.preset !== 'sparks' && y < floorY) {
      if (bounce > 0.001) {
        y = floorY + (floorY - y) * bounce;
      } else {
        y = floorY;
      }
    }

    const p = i * 3;
    outPositions[p] = x;
    outPositions[p + 1] = y;
    outPositions[p + 2] = z;
    if (outAges && i < outAges.length) {
      outAges[i] = ageNorm;
    }
  }
}

// ============================================================================
// 2. Optional Mesh Trail Ribbon
// ============================================================================

export interface Webgl3dTrailRibbonSpec {
  enabled?: boolean;
  color?: string;
  opacity?: number;
  width?: number;
  segments?: number;
  lengthSec?: number;
  taper?: boolean;
  axis?: 'x' | 'y' | 'z';
}

export interface NormalizedWebgl3dTrailRibbon {
  enabled: boolean;
  color: string;
  opacity: number;
  width: number;
  segments: number;
  lengthSec: number;
  taper: boolean;
  axis: 'x' | 'y' | 'z';
}

export function normalizeWebgl3dTrailRibbon(
  raw: boolean | Webgl3dTrailRibbonSpec | undefined,
): NormalizedWebgl3dTrailRibbon {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const axisRaw = typeof obj?.axis === 'string' ? obj.axis.trim().toLowerCase() : 'y';
  const axis: 'x' | 'y' | 'z' = axisRaw === 'x' || axisRaw === 'z' ? axisRaw : 'y';
  return {
    enabled,
    color: sanitizeHex6(obj?.color, '#7DD3FC'),
    opacity: clamp(isFiniteNum(obj?.opacity) ? obj!.opacity! : 0.55, 0.05, 0.95),
    width: clamp(isFiniteNum(obj?.width) ? obj!.width! : 0.18, 0.02, 2.0),
    segments: Math.round(
      clamp(isFiniteNum(obj?.segments) ? obj!.segments! : 14, 4, WEBGL3D_MAX_TRAIL_SEGMENTS),
    ),
    lengthSec: clamp(isFiniteNum(obj?.lengthSec) ? obj!.lengthSec! : 0.45, 0.08, 2.0),
    taper: obj?.taper !== false,
    axis,
  };
}

// ============================================================================
// 3. Seek-Deterministic Ground Foot-Locking / IK Clamping (`footLock`)
// ============================================================================

export interface Webgl3dFootLockSpec {
  enabled?: boolean;
  groundY?: number;
  soleOffset?: number;
  mode?: Webgl3dFootLockMode | string;
  lockThreshold?: number;
  pelvisFollow?: boolean;
  ankleLevel?: boolean;
}

export interface NormalizedWebgl3dFootLock {
  enabled: boolean;
  groundY: number;
  soleOffset: number;
  mode: Webgl3dFootLockMode;
  lockThreshold: number;
  pelvisFollow: boolean;
  ankleLevel: boolean;
}

export interface Webgl3dFootLockOut {
  deltaY: number;
  locked: boolean;
  flattenTilt: boolean;
}

export function isValidWebgl3dFootLockMode(raw: unknown): raw is Webgl3dFootLockMode {
  if (typeof raw !== 'string') return false;
  const k = raw.trim().toLowerCase();
  return k === 'clamp' || k === 'pin';
}

export function normalizeWebgl3dFootLock(
  raw: boolean | Webgl3dFootLockSpec | undefined,
): NormalizedWebgl3dFootLock {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const modeRaw = typeof obj?.mode === 'string' ? obj.mode.trim().toLowerCase() : 'clamp';
  const mode: Webgl3dFootLockMode = modeRaw === 'pin' ? 'pin' : 'clamp';
  return {
    enabled,
    groundY: isFiniteNum(obj?.groundY) ? clamp(obj!.groundY!, -100, 100) : 0,
    soleOffset: isFiniteNum(obj?.soleOffset) ? clamp(obj!.soleOffset!, -2, 5) : 0,
    mode,
    lockThreshold: clamp(isFiniteNum(obj?.lockThreshold) ? obj!.lockThreshold! : 0.25, 0.01, 2.0),
    pelvisFollow: obj?.pelvisFollow === true,
    ankleLevel: obj?.ankleLevel !== false,
  };
}

/**
 * Pure, seek-deterministic foot-lock solver.
 * Zero allocations; writes vertical world correction `deltaY` into `out`.
 */
export function evaluateWebgl3dFootLock(
  spec: NormalizedWebgl3dFootLock,
  worldY: number,
  out: Webgl3dFootLockOut,
): Webgl3dFootLockOut {
  out.deltaY = 0;
  out.locked = false;
  out.flattenTilt = false;
  if (!spec.enabled || !isFiniteNum(worldY)) return out;

  const targetY = spec.groundY + spec.soleOffset;
  const diff = targetY - worldY;
  if (spec.mode === 'pin') {
    if (diff >= -spec.lockThreshold) {
      out.deltaY = diff;
      out.locked = true;
      out.flattenTilt = spec.ankleLevel;
    }
  } else if (diff > 0) {
    // clamp mode: never allow foot below ground plane
    out.deltaY = diff;
    out.locked = true;
    out.flattenTilt = spec.ankleLevel;
  }
  return out;
}

// ============================================================================
// 4. Modular 3D `expressionTrack` Blending
// ============================================================================

export interface Webgl3dExpressionChannelDelta {
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  posX?: number;
  posY?: number;
  rotXDeg?: number;
  rotYDeg?: number;
  rotZDeg?: number;
  emissiveIntensity?: number;
  opacity?: number;
}

export interface Webgl3dExpressionKey {
  t: number;
  expression?: Webgl3dExpressionPreset | string;
  weight?: number;
  blendFrac?: number;
  channels?: Record<string, Webgl3dExpressionChannelDelta>;
}

export interface Webgl3dExpressionTrackSpec {
  enabled?: boolean;
  role?: Webgl3dExpressionRole | string;
  defaultExpression?: Webgl3dExpressionPreset | string;
  strength?: number;
  keys?: Webgl3dExpressionKey[];
  targets?: Partial<Record<Webgl3dExpressionRole, string>>;
}

export interface NormalizedWebgl3dExpressionKey {
  t: number;
  expression: Webgl3dExpressionPreset;
  weight: number;
  blendFrac: number;
  channels: Record<string, Webgl3dExpressionChannelDelta> | null;
}

export interface NormalizedWebgl3dExpressionTrack {
  enabled: boolean;
  role: Webgl3dExpressionRole | null;
  defaultExpression: Webgl3dExpressionPreset;
  strength: number;
  keys: NormalizedWebgl3dExpressionKey[];
  targets: Partial<Record<Webgl3dExpressionRole, string>>;
}

export interface Webgl3dExpressionDeltaOut {
  scaleXMul: number;
  scaleYMul: number;
  scaleZMul: number;
  posXAdd: number;
  posYAdd: number;
  rotXRadAdd: number;
  rotYRadAdd: number;
  rotZRadAdd: number;
  emissiveAdd: number;
  opacityOverride: number | null;
}

const DEG2RAD = Math.PI / 180;

const EXPRESSION_PRESET_TABLE: Record<
  Webgl3dExpressionPreset,
  Partial<Record<Webgl3dExpressionRole, Webgl3dExpressionChannelDelta>>
> = {
  neutral: {},
  happy: {
    eyeLeft: { scaleY: 0.72, posY: 0.015 },
    eyeRight: { scaleY: 0.72, posY: 0.015 },
    eyebrowLeft: { posY: 0.03, rotZDeg: 6 },
    eyebrowRight: { posY: 0.03, rotZDeg: -6 },
    mouth: { scaleX: 1.24, scaleY: 1.15, posY: 0.02 },
    blush: { opacity: 0.55, scaleX: 1.12 },
  },
  sad: {
    eyeLeft: { scaleY: 0.84, posY: -0.015 },
    eyeRight: { scaleY: 0.84, posY: -0.015 },
    eyebrowLeft: { posY: -0.02, rotZDeg: -14 },
    eyebrowRight: { posY: -0.02, rotZDeg: 14 },
    mouth: { scaleX: 0.82, scaleY: 0.65, posY: -0.025 },
    head: { rotXDeg: 7 },
  },
  angry: {
    eyeLeft: { scaleY: 0.66 },
    eyeRight: { scaleY: 0.66 },
    eyebrowLeft: { posY: -0.035, rotZDeg: 18 },
    eyebrowRight: { posY: -0.035, rotZDeg: -18 },
    mouth: { scaleX: 1.05, scaleY: 0.72, posY: -0.015 },
    head: { rotXDeg: 5 },
  },
  surprised: {
    eyeLeft: { scaleX: 1.16, scaleY: 1.28 },
    eyeRight: { scaleX: 1.16, scaleY: 1.28 },
    eyebrowLeft: { posY: 0.065 },
    eyebrowRight: { posY: 0.065 },
    mouth: { scaleX: 0.78, scaleY: 1.55, posY: -0.01 },
    head: { rotXDeg: -4 },
  },
  blink: {
    eyeLeft: { scaleY: 0.08 },
    eyeRight: { scaleY: 0.08 },
  },
  focus: {
    eyeLeft: { scaleY: 0.78 },
    eyeRight: { scaleY: 0.78 },
    eyebrowLeft: { posY: -0.018, rotZDeg: 8 },
    eyebrowRight: { posY: -0.018, rotZDeg: -8 },
    mouth: { scaleX: 0.9, scaleY: 0.8 },
  },
  smirk: {
    eyeLeft: { scaleY: 0.85 },
    eyeRight: { scaleY: 0.72 },
    eyebrowLeft: { posY: 0.025, rotZDeg: 6 },
    eyebrowRight: { posY: -0.01, rotZDeg: -8 },
    mouth: { scaleX: 1.12, posX: 0.025, rotZDeg: 10 },
    head: { rotZDeg: -4 },
  },
  worried: {
    eyebrowLeft: { posY: 0.02, rotZDeg: -16 },
    eyebrowRight: { posY: 0.02, rotZDeg: 16 },
    mouth: { scaleX: 0.88, scaleY: 0.78, posY: -0.018 },
    head: { rotXDeg: 4, rotZDeg: 3 },
  },
};

export function isValidWebgl3dExpressionPreset(raw: unknown): raw is Webgl3dExpressionPreset {
  if (typeof raw !== 'string') return false;
  const k = raw.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(EXPRESSION_PRESET_TABLE, k);
}

export function isValidWebgl3dExpressionRole(raw: unknown): raw is Webgl3dExpressionRole {
  if (typeof raw !== 'string') return false;
  return (WEBGL3D_EXPRESSION_ROLES as readonly string[]).includes(raw.trim());
}

function normalizeExpressionName(raw: unknown, fallback: Webgl3dExpressionPreset = 'neutral'): Webgl3dExpressionPreset {
  if (typeof raw !== 'string') return fallback;
  const k = raw.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(EXPRESSION_PRESET_TABLE, k)
    ? (k as Webgl3dExpressionPreset)
    : fallback;
}

export function normalizeWebgl3dExpressionTrack(
  raw: Webgl3dExpressionTrackSpec | Webgl3dExpressionKey[] | undefined,
): NormalizedWebgl3dExpressionTrack {
  const empty: NormalizedWebgl3dExpressionTrack = {
    enabled: false,
    role: null,
    defaultExpression: 'neutral',
    strength: 1,
    keys: [],
    targets: {},
  };
  if (!raw || typeof raw !== 'object') return empty;
  const isArr = Array.isArray(raw);
  const obj = !isArr ? raw : null;
  if (obj && obj.enabled === false) return empty;

  const rawKeys = isArr ? raw : Array.isArray(obj?.keys) ? obj!.keys! : [];
  const defaultExpression = normalizeExpressionName(obj?.defaultExpression, 'neutral');
  const keys: NormalizedWebgl3dExpressionKey[] = [];
  for (let i = 0; i < rawKeys.length && keys.length < WEBGL3D_MAX_EXPRESSION_KEYS; i++) {
    const k = rawKeys[i];
    if (!k || typeof k !== 'object') continue;
    const tVal = isFiniteNum(k.t) ? clamp(k.t, 0, 1) : 0;
    keys.push({
      t: tVal,
      expression: normalizeExpressionName(k.expression, defaultExpression),
      weight: isFiniteNum(k.weight) ? clamp(k.weight, 0, 1) : 1,
      blendFrac: isFiniteNum(k.blendFrac) ? clamp(k.blendFrac, 0.01, 0.5) : 0.1,
      channels: k.channels && typeof k.channels === 'object' ? k.channels : null,
    });
  }
  keys.sort((a, b) => a.t - b.t);

  const targets: Partial<Record<Webgl3dExpressionRole, string>> = {};
  if (obj?.targets && typeof obj.targets === 'object') {
    for (const role of WEBGL3D_EXPRESSION_ROLES) {
      const id = obj.targets[role];
      if (typeof id === 'string' && id.trim()) {
        targets[role] = id.trim();
      }
    }
  }

  const role =
    typeof obj?.role === 'string' && isValidWebgl3dExpressionRole(obj.role)
      ? (obj.role.trim() as Webgl3dExpressionRole)
      : null;

  const hasContent = keys.length > 0 || defaultExpression !== 'neutral';
  if (!hasContent) return empty;

  return {
    enabled: true,
    role,
    defaultExpression,
    strength: clamp(isFiniteNum(obj?.strength) ? obj!.strength! : 1, 0, 2),
    keys,
    targets,
  };
}

function getChannelDelta(
  key: NormalizedWebgl3dExpressionKey | null,
  fallbackExpr: Webgl3dExpressionPreset,
  role: Webgl3dExpressionRole,
  meshId?: string,
): Webgl3dExpressionChannelDelta | null {
  if (!key) return EXPRESSION_PRESET_TABLE[fallbackExpr]?.[role] ?? null;
  const presetDelta = EXPRESSION_PRESET_TABLE[key.expression]?.[role] ?? null;
  const explicitDelta =
    key.channels
      ? (meshId && key.channels[meshId]) || key.channels[role] || null
      : null;
  // Explicit numeric fields always override preset defaults while keeping unmentioned role keys.
  return mergeNumericOverrides(
    presetDelta as Record<string, number | undefined> | null,
    explicitDelta as Record<string, number | undefined> | null,
  ) as Webgl3dExpressionChannelDelta | null;
}

function smoothstep01(x: number): number {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Evaluates smooth crossfaded expression deltas for a given role/meshId at normalized shot progress `tNorm` (`0..1`).
 * Zero allocations; writes directly into `out`.
 */
export function evaluateWebgl3dExpressionDelta(
  track: NormalizedWebgl3dExpressionTrack,
  role: Webgl3dExpressionRole,
  tNorm: number,
  out: Webgl3dExpressionDeltaOut,
  meshId?: string,
): Webgl3dExpressionDeltaOut {
  out.scaleXMul = 1;
  out.scaleYMul = 1;
  out.scaleZMul = 1;
  out.posXAdd = 0;
  out.posYAdd = 0;
  out.rotXRadAdd = 0;
  out.rotYRadAdd = 0;
  out.rotZRadAdd = 0;
  out.emissiveAdd = 0;
  out.opacityOverride = null;
  if (!track.enabled) return out;

  const t = clamp(isFiniteNum(tNorm) ? tNorm : 0, 0, 1);
  let prevKey: NormalizedWebgl3dExpressionKey | null = null;
  let nextKey: NormalizedWebgl3dExpressionKey | null = null;
  let blend = 1;

  if (track.keys.length === 0) {
    prevKey = null;
    nextKey = null;
  } else if (t <= track.keys[0].t) {
    prevKey = null;
    nextKey = track.keys[0];
    const span = Math.max(0.001, track.keys[0].blendFrac);
    blend = smoothstep01(t / span);
    if (track.keys[0].t <= 0.001) blend = 1;
  } else {
    let idx = 0;
    for (let i = 0; i < track.keys.length; i++) {
      if (track.keys[i].t <= t) idx = i;
    }
    prevKey = track.keys[idx];
    const following = idx + 1 < track.keys.length ? track.keys[idx + 1] : null;
    if (!following) {
      nextKey = prevKey;
      blend = 1;
    } else {
      const span = Math.min(following.t - prevKey.t, Math.max(0.01, following.blendFrac));
      const startBlend = following.t - span;
      if (t >= startBlend) {
        nextKey = following;
        blend = smoothstep01((t - startBlend) / Math.max(0.001, span));
      } else {
        nextKey = prevKey;
        blend = 1;
      }
    }
  }

  const dA = getChannelDelta(prevKey, track.defaultExpression, role, meshId);
  const dB = getChannelDelta(nextKey, track.defaultExpression, role, meshId);
  const wA = (prevKey ? prevKey.weight : 1) * track.strength;
  const wB = (nextKey ? nextKey.weight : 1) * track.strength;

  const lerpDelta = (a: number, b: number, base: number) => {
    const valA = base + (a - base) * wA;
    const valB = base + (b - base) * wB;
    return valA + (valB - valA) * blend;
  };

  out.scaleXMul = Math.max(0.04, lerpDelta(dA?.scaleX ?? 1, dB?.scaleX ?? 1, 1));
  out.scaleYMul = Math.max(0.04, lerpDelta(dA?.scaleY ?? 1, dB?.scaleY ?? 1, 1));
  out.scaleZMul = Math.max(0.04, lerpDelta(dA?.scaleZ ?? 1, dB?.scaleZ ?? 1, 1));
  out.posXAdd = lerpDelta(dA?.posX ?? 0, dB?.posX ?? 0, 0);
  out.posYAdd = lerpDelta(dA?.posY ?? 0, dB?.posY ?? 0, 0);
  out.rotXRadAdd = lerpDelta(dA?.rotXDeg ?? 0, dB?.rotXDeg ?? 0, 0) * DEG2RAD;
  out.rotYRadAdd = lerpDelta(dA?.rotYDeg ?? 0, dB?.rotYDeg ?? 0, 0) * DEG2RAD;
  out.rotZRadAdd = lerpDelta(dA?.rotZDeg ?? 0, dB?.rotZDeg ?? 0, 0) * DEG2RAD;
  out.emissiveAdd = lerpDelta(dA?.emissiveIntensity ?? 0, dB?.emissiveIntensity ?? 0, 0);

  const hasOpA = dA?.opacity !== undefined;
  const hasOpB = dB?.opacity !== undefined;
  if (hasOpA || hasOpB) {
    const opA = hasOpA ? clamp(dA!.opacity! * wA, 0, 1) : 0;
    const opB = hasOpB ? clamp(dB!.opacity! * wB, 0, 1) : 0;
    out.opacityOverride = opA + (opB - opA) * blend;
  }
  return out;
}
