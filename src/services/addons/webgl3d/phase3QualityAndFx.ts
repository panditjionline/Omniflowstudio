/**
 * OmniFlow Phase 3 Pure-TypeScript Configs, LOD Scaler, Camera Shake & Hybrid Sandwich:
 * - Auto-LOD & quality scaler (`"draft" | "balanced" | "master"`)
 * - Opt-in Selective Bloom / Glow config (`0.5x` res pass or additive sprite fallback)
 * - Deterministic, damped 3D `cameraShake` evaluator (zero per-frame alloc)
 * - Opt-in True Hybrid 2D+3D Layer Sandwich (`layerOrder: "2d_sky_3d_mid_2d_front"`, `depthMode: "locked_front"`)
 *
 * STRICT RULES:
 * - ZERO `three` runtime or type imports (safe for pure validators and 2D bundles).
 * - Strict 6-digit `#RRGGBB` hex colors with separate numeric `opacity`.
 * - 100% opt-in: omitting any field produces zero change to legacy scenes.
 */

import {
  clampNumeric,
  isFiniteNumber,
  pickNumericOverride,
  sanitizeStrictHex6,
} from './overrideResolver';

export const WEBGL3D_QUALITY_MODES = ['draft', 'balanced', 'master', 'ultra'] as const;
export type Webgl3dQualityMode = (typeof WEBGL3D_QUALITY_MODES)[number];

export const WEBGL3D_SHAKE_PRESETS = [
  'handheld',
  'impact',
  'rumble',
  'earthquake',
  'pulse',
] as const;
export type Webgl3dShakePreset = (typeof WEBGL3D_SHAKE_PRESETS)[number];

export const WEBGL3D_LAYER_ORDERS = ['default', '2d_sky_3d_mid_2d_front'] as const;
export type Webgl3dLayerOrder = (typeof WEBGL3D_LAYER_ORDERS)[number];

export const WEBGL3D_DEPTH_MODES = ['default', 'locked_front'] as const;
export type Webgl3dDepthMode = (typeof WEBGL3D_DEPTH_MODES)[number];

export const WEBGL3D_MAX_BLOOM_GLOW_SPRITES = 12;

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

export interface Webgl3dQualitySpec {
  mode?: Webgl3dQualityMode | string;
  preset?: Webgl3dQualityMode | string;
  resolutionScaleCap?: number;
  segmentFactor?: number;
  allowShadows?: boolean;
  shadowMapSize?: number;
  allowSelectiveBloomPostPass?: boolean;
  allowTransmission?: boolean;
  allowPlanarReflection?: boolean;
}

export interface NormalizedWebgl3dQualityProfile {
  enabled: boolean;
  mode: Webgl3dQualityMode;
  resolutionScaleCap: number;
  segmentFactor: number;
  allowShadows: boolean;
  shadowMapSize: number;
  maxShadowLights?: number;
  allowSelectiveBloomPostPass: boolean;
  allowTransmission: boolean;
  allowPlanarReflection: boolean;
}

const QUALITY_TABLE: Record<Webgl3dQualityMode, Omit<NormalizedWebgl3dQualityProfile, 'enabled' | 'mode'>> = {
  draft: {
    resolutionScaleCap: 0.45,
    segmentFactor: 0.5,
    allowShadows: false,
    shadowMapSize: 0,
    allowSelectiveBloomPostPass: false,
    allowTransmission: false,
    allowPlanarReflection: false,
  },
  balanced: {
    resolutionScaleCap: 0.65,
    segmentFactor: 0.8,
    allowShadows: true,
    shadowMapSize: 512,
    allowSelectiveBloomPostPass: true,
    allowTransmission: true,
    allowPlanarReflection: true,
  },
  master: {
    resolutionScaleCap: 0.75,
    segmentFactor: 1.0,
    allowShadows: true,
    shadowMapSize: 1024,
    maxShadowLights: 1,
    allowSelectiveBloomPostPass: true,
    allowTransmission: true,
    allowPlanarReflection: true,
  },
  ultra: {
    resolutionScaleCap: 1.0,
    segmentFactor: 1.0,
    allowShadows: true,
    shadowMapSize: 2048,
    maxShadowLights: 2,
    allowSelectiveBloomPostPass: true,
    allowTransmission: true,
    allowPlanarReflection: true,
  },
};

export function isValidWebgl3dQualityMode(raw: unknown): raw is Webgl3dQualityMode {
  if (typeof raw !== 'string') return false;
  const k = raw.trim().toLowerCase();
  return k === 'draft' || k === 'balanced' || k === 'master' || k === 'ultra';
}

const ALLOWED_SHADOW_MAP_SIZES = [0, 256, 512, 1024, 2048] as const;

export function clampShadowMapSize(raw: number, maxAllowed = 1024): number {
  const clamped = clampNumeric(raw, 0, maxAllowed);
  let best: number = ALLOWED_SHADOW_MAP_SIZES[0];
  let bestDist = Math.abs(clamped - best);
  for (let i = 1; i < ALLOWED_SHADOW_MAP_SIZES.length; i++) {
    const candidate = ALLOWED_SHADOW_MAP_SIZES[i];
    if (candidate > maxAllowed) break;
    const dist = Math.abs(clamped - candidate);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Resolves opt-in Auto-LOD & quality profile.
 * Accepts either a preset string (`"draft" | "balanced" | "master"`) or an object
 * combining an optional preset with explicit numeric/boolean overrides clamped to mobile caps.
 * When `raw` is omitted/undefined, `enabled: false` and legacy defaults stay 100% untouched.
 */
export function normalizeWebgl3dQuality(raw: unknown): NormalizedWebgl3dQualityProfile {
  const legacyDefault: NormalizedWebgl3dQualityProfile = {
    enabled: false,
    mode: 'balanced',
    resolutionScaleCap: 0.75,
    segmentFactor: 1.0,
    allowShadows: true,
    shadowMapSize: 512,
    allowSelectiveBloomPostPass: true,
    allowTransmission: true,
    allowPlanarReflection: true,
  };
  if (raw === undefined || raw === null || raw === false) {
    return legacyDefault;
  }
  if (isValidWebgl3dQualityMode(raw)) {
    const mode = raw.trim().toLowerCase() as Webgl3dQualityMode;
    return {
      enabled: true,
      mode,
      ...QUALITY_TABLE[mode],
    };
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Webgl3dQualitySpec;
    const rawMode = obj.mode ?? obj.preset;
    const hasValidMode = isValidWebgl3dQualityMode(rawMode);
    const hasExplicitOverride =
      isFiniteNumber(obj.resolutionScaleCap) ||
      isFiniteNumber(obj.segmentFactor) ||
      isFiniteNumber(obj.shadowMapSize) ||
      typeof obj.allowShadows === 'boolean' ||
      typeof obj.allowSelectiveBloomPostPass === 'boolean' ||
      typeof obj.allowTransmission === 'boolean' ||
      typeof obj.allowPlanarReflection === 'boolean';
    if (!hasValidMode && !hasExplicitOverride) {
      return legacyDefault;
    }
    const mode: Webgl3dQualityMode = hasValidMode
      ? ((rawMode as string).trim().toLowerCase() as Webgl3dQualityMode)
      : 'balanced';
    const base = QUALITY_TABLE[mode];
    const maxShadowSize = mode === 'ultra' ? 2048 : 1024;
    const maxResCap = mode === 'ultra' ? 1.0 : 0.75;
    const shadowMapSize = clampShadowMapSize(
      pickNumericOverride(obj.shadowMapSize, base.shadowMapSize, 512),
      maxShadowSize,
    );
    return {
      enabled: true,
      mode,
      resolutionScaleCap: clampNumeric(
        pickNumericOverride(obj.resolutionScaleCap, base.resolutionScaleCap, 0.75),
        0.4,
        maxResCap,
      ),
      maxShadowLights: mode === 'ultra' ? 2 : 1,
      segmentFactor: clampNumeric(
        pickNumericOverride(obj.segmentFactor, base.segmentFactor, 1.0),
        0.25,
        1.0,
      ),
      allowShadows: typeof obj.allowShadows === 'boolean' ? obj.allowShadows : base.allowShadows,
      shadowMapSize,
      allowSelectiveBloomPostPass:
        typeof obj.allowSelectiveBloomPostPass === 'boolean'
          ? obj.allowSelectiveBloomPostPass
          : base.allowSelectiveBloomPostPass,
      allowTransmission:
        typeof obj.allowTransmission === 'boolean' ? obj.allowTransmission : base.allowTransmission,
      allowPlanarReflection:
        typeof obj.allowPlanarReflection === 'boolean'
          ? obj.allowPlanarReflection
          : base.allowPlanarReflection,
    };
  }
  return legacyDefault;
}

/**
 * Scales geometry tessellation ONLY when an explicit quality preset is enabled.
 */
export function applyWebgl3dLodSegmentScale(
  baseSegments: number,
  quality: NormalizedWebgl3dQualityProfile,
  minSegments = 4,
): number {
  if (!quality.enabled || quality.segmentFactor >= 0.999) return baseSegments;
  return Math.max(minSegments, Math.round(baseSegments * quality.segmentFactor));
}

export interface Webgl3dBloomSpec {
  enabled?: boolean;
  strength?: number;
  radius?: number;
  threshold?: number;
  color?: string;
  opacity?: number;
  scale?: number;
  forceFallback?: boolean;
}

export interface NormalizedWebgl3dBloom {
  enabled: boolean;
  strength: number;
  radius: number;
  threshold: number;
  color: string;
  opacity: number;
  scale: number;
  forceFallback: boolean;
}

export function normalizeWebgl3dBloom(
  raw: boolean | Webgl3dBloomSpec | undefined,
  opts?: { hdrDefaultThreshold?: boolean },
): NormalizedWebgl3dBloom {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const defaultThreshold = opts?.hdrDefaultThreshold ? 1.05 : 0.75;
  return {
    enabled,
    strength: clampNumeric(pickNumericOverride(obj?.strength, 0.55, 0.55), 0, 2.5),
    radius: clampNumeric(pickNumericOverride(obj?.radius, 0.4, 0.4), 0, 1.5),
    threshold: clampNumeric(pickNumericOverride(obj?.threshold, defaultThreshold, defaultThreshold), 0, 2.5),
    color: sanitizeStrictHex6(obj?.color, '#7DD3FC'),
    opacity: clampNumeric(pickNumericOverride(obj?.opacity, 0.52, 0.52), 0.05, 0.95),
    scale: clampNumeric(pickNumericOverride(obj?.scale, 2.2, 2.2), 1.1, 4.5),
    forceFallback: obj?.forceFallback === true,
  };
}

export interface Webgl3dDofSpec {
  enabled?: boolean;
  focusDistance?: number;
  focusMeshId?: string;
  aperture?: number;
  maxBlur?: number;
}

export interface NormalizedWebgl3dDof {
  enabled: boolean;
  focusDistance: number;
  focusMeshId: string | null;
  aperture: number;
  maxBlur: number;
}

export function normalizeWebgl3dDof(
  raw: boolean | Webgl3dDofSpec | undefined,
): NormalizedWebgl3dDof {
  if (raw === undefined || raw === null || raw === false) {
    return {
      enabled: false,
      focusDistance: 7.5,
      focusMeshId: null,
      aperture: 0.35,
      maxBlur: 0.012,
    };
  }
  const obj = typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const rawMeshId = typeof obj?.focusMeshId === 'string' ? obj.focusMeshId.trim() : '';
  return {
    enabled,
    focusDistance: clampNumeric(pickNumericOverride(obj?.focusDistance, 7.5, 7.5), 0.2, 250),
    focusMeshId: rawMeshId.length > 0 ? rawMeshId : null,
    aperture: clampNumeric(pickNumericOverride(obj?.aperture, 0.35, 0.35), 0, 2.0),
    maxBlur: clampNumeric(pickNumericOverride(obj?.maxBlur, 0.012, 0.012), 0, 0.05),
  };
}

export interface Webgl3dColorGradeSpec {
  enabled?: boolean;
  contrast?: number;
  saturation?: number;
  temperature?: number;
  tint?: number;
  vignette?: number;
  shadowTint?: string;
  highlightTint?: string;
}

export interface NormalizedWebgl3dColorGrade {
  enabled: boolean;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  vignette: number;
  shadowTint: string;
  highlightTint: string;
}

export function normalizeWebgl3dColorGrade(
  raw: boolean | Webgl3dColorGradeSpec | undefined,
): NormalizedWebgl3dColorGrade {
  if (raw === undefined || raw === null || raw === false) {
    return {
      enabled: false,
      contrast: 1.0,
      saturation: 1.0,
      temperature: 0.0,
      tint: 0.0,
      vignette: 0.0,
      shadowTint: '#000000',
      highlightTint: '#FFFFFF',
    };
  }
  const obj = typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  return {
    enabled,
    contrast: clampNumeric(pickNumericOverride(obj?.contrast, 1.0, 1.0), 0.4, 2.0),
    saturation: clampNumeric(pickNumericOverride(obj?.saturation, 1.0, 1.0), 0.0, 2.2),
    temperature: clampNumeric(pickNumericOverride(obj?.temperature, 0.0, 0.0), -1.0, 1.0),
    tint: clampNumeric(pickNumericOverride(obj?.tint, 0.0, 0.0), -1.0, 1.0),
    vignette: clampNumeric(pickNumericOverride(obj?.vignette, 0.0, 0.0), 0.0, 1.0),
    shadowTint: sanitizeStrictHex6(obj?.shadowTint, '#000000'),
    highlightTint: sanitizeStrictHex6(obj?.highlightTint, '#FFFFFF'),
  };
}

export interface Webgl3dPostProcessSpec {
  enabled?: boolean;
  bloom?: boolean | Webgl3dBloomSpec;
  dof?: boolean | Webgl3dDofSpec;
  colorGrade?: boolean | Webgl3dColorGradeSpec;
  filmGrain?: number;
  chromaticAberration?: number;
}

export interface NormalizedWebgl3dPostProcess {
  enabled: boolean;
  useUnifiedHdrPipeline: boolean;
  bloom: NormalizedWebgl3dBloom;
  dof: NormalizedWebgl3dDof;
  colorGrade: NormalizedWebgl3dColorGrade;
  filmGrain: number;
  chromaticAberration: number;
}

/**
 * Normalizes opt-in `webgl3d.postProcess` (plus legacy top-level `bloom` & `camera.dof`).
 * - When `postProcess` and `camera.dof` are omitted, `useUnifiedHdrPipeline` stays `false`
 *   so legacy `bloom`-only blueprints render identically via their original path.
 * - When `postProcess` or `camera.dof` is authored, HDR bloom defaults threshold to `1.05`
 *   so SDR `canvasMap` text/eyes stay crisp while HDR emissives (`> 1.05`) bloom.
 */
export function normalizeWebgl3dPostProcess(
  rawPostProcess: boolean | Webgl3dPostProcessSpec | undefined,
  rawLegacyBloom: boolean | Webgl3dBloomSpec | undefined,
  rawCameraDof: boolean | Webgl3dDofSpec | undefined,
): NormalizedWebgl3dPostProcess {
  const ppObj =
    rawPostProcess && typeof rawPostProcess === 'object' && !Array.isArray(rawPostProcess)
      ? rawPostProcess
      : null;
  const explicitlyDisabled =
    rawPostProcess === false || (Boolean(ppObj) && ppObj!.enabled === false);
  const hasPostProcessOptIn =
    !explicitlyDisabled &&
    (rawPostProcess === true ||
      Boolean(ppObj) ||
      rawCameraDof === true ||
      (Boolean(rawCameraDof) &&
        typeof rawCameraDof === 'object' &&
        (rawCameraDof as Webgl3dDofSpec).enabled !== false));

  const bloomInput =
    ppObj && ppObj.bloom !== undefined ? ppObj.bloom : rawLegacyBloom;
  const dofInput =
    ppObj && ppObj.dof !== undefined ? ppObj.dof : rawCameraDof;
  const cgInput = ppObj ? ppObj.colorGrade : undefined;

  const bloom = normalizeWebgl3dBloom(
    explicitlyDisabled ? false : bloomInput,
    { hdrDefaultThreshold: hasPostProcessOptIn },
  );
  const dof = normalizeWebgl3dDof(explicitlyDisabled ? false : dofInput);
  const colorGrade = normalizeWebgl3dColorGrade(explicitlyDisabled ? false : cgInput);
  const filmGrain = explicitlyDisabled
    ? 0
    : clampNumeric(pickNumericOverride(ppObj?.filmGrain, 0, 0), 0, 0.35);
  const chromaticAberration = explicitlyDisabled
    ? 0
    : clampNumeric(pickNumericOverride(ppObj?.chromaticAberration, 0, 0), 0, 0.05);

  const anyActive =
    bloom.enabled ||
    dof.enabled ||
    colorGrade.enabled ||
    filmGrain > 0.0001 ||
    chromaticAberration > 0.0001;
  return {
    enabled: !explicitlyDisabled && anyActive,
    useUnifiedHdrPipeline: hasPostProcessOptIn && anyActive,
    bloom,
    dof,
    colorGrade,
    filmGrain,
    chromaticAberration,
  };
}

export interface Webgl3dCameraShakeSpec {
  enabled?: boolean;
  preset?: Webgl3dShakePreset | string;
  ampPos?: number;
  ampRotDeg?: number;
  freq?: number;
  damping?: number;
  startSec?: number;
  durationSec?: number;
  seed?: number;
}

export interface NormalizedWebgl3dCameraShake {
  enabled: boolean;
  preset: Webgl3dShakePreset;
  ampPos: number;
  ampRotDeg: number;
  freq: number;
  damping: number;
  startSec: number;
  durationSec: number | null;
  seed: number;
}

const SHAKE_PRESET_DEFAULTS: Record<
  Webgl3dShakePreset,
  { ampPos: number; ampRotDeg: number; freq: number; damping: number }
> = {
  handheld: { ampPos: 0.07, ampRotDeg: 1.0, freq: 1.6, damping: 0 },
  impact: { ampPos: 0.28, ampRotDeg: 3.4, freq: 14.0, damping: 2.8 },
  rumble: { ampPos: 0.14, ampRotDeg: 1.8, freq: 9.5, damping: 0.35 },
  earthquake: { ampPos: 0.36, ampRotDeg: 4.2, freq: 11.5, damping: 0.65 },
  pulse: { ampPos: 0.12, ampRotDeg: 1.4, freq: 3.2, damping: 0.9 },
};

export function isValidWebgl3dShakePreset(raw: unknown): raw is Webgl3dShakePreset {
  if (typeof raw !== 'string') return false;
  const k = raw.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(SHAKE_PRESET_DEFAULTS, k);
}

export function normalizeWebgl3dCameraShake(
  raw: boolean | string | Webgl3dCameraShakeSpec | undefined,
): NormalizedWebgl3dCameraShake {
  if (raw === undefined || raw === false) {
    return {
      enabled: false,
      preset: 'handheld',
      ampPos: 0,
      ampRotDeg: 0,
      freq: 0,
      damping: 0,
      startSec: 0,
      durationSec: null,
      seed: 1.7,
    };
  }
  const isStr = typeof raw === 'string';
  const obj = !isStr && typeof raw === 'object' && raw !== null ? raw : null;
  const enabled = raw === true || isStr || (Boolean(obj) && obj!.enabled !== false);
  const rawPreset = isStr
    ? raw
    : typeof obj?.preset === 'string'
      ? obj.preset
      : 'handheld';
  const key = rawPreset.trim().toLowerCase();
  const preset: Webgl3dShakePreset = Object.prototype.hasOwnProperty.call(SHAKE_PRESET_DEFAULTS, key)
    ? (key as Webgl3dShakePreset)
    : 'handheld';
  const defs = SHAKE_PRESET_DEFAULTS[preset];

  return {
    enabled,
    preset,
    ampPos: clampNumeric(pickNumericOverride(obj?.ampPos, defs.ampPos, 0.07), 0, 1.5),
    ampRotDeg: clampNumeric(pickNumericOverride(obj?.ampRotDeg, defs.ampRotDeg, 1.0), 0, 12),
    freq: clampNumeric(pickNumericOverride(obj?.freq, defs.freq, 1.6), 0.2, 24),
    damping: clampNumeric(pickNumericOverride(obj?.damping, defs.damping, 0), 0, 8),
    startSec: Math.max(0, pickNumericOverride(obj?.startSec, 0, 0)),
    durationSec:
      isFiniteNumber(obj?.durationSec) && obj!.durationSec! > 0 ? obj!.durationSec! : null,
    seed: pickNumericOverride(obj?.seed, 1.7, 1.7),
  };
}

export interface Webgl3dCameraShakeOut {
  posX: number;
  posY: number;
  posZ: number;
  pitchDeg: number;
  yawDeg: number;
  rollDeg: number;
}

/**
 * Seek-deterministic, zero-allocation 3D camera shake with exponential damping.
 */
export function evaluateWebgl3dCameraShake(
  spec: NormalizedWebgl3dCameraShake,
  timeSec: number,
  out: Webgl3dCameraShakeOut,
): Webgl3dCameraShakeOut {
  out.posX = 0;
  out.posY = 0;
  out.posZ = 0;
  out.pitchDeg = 0;
  out.yawDeg = 0;
  out.rollDeg = 0;
  if (!spec.enabled) return out;

  const t = isFiniteNum(timeSec) ? timeSec : 0;
  const elapsed = t - spec.startSec;
  if (elapsed < 0) return out;
  if (spec.durationSec !== null && elapsed > spec.durationSec) return out;

  const decayEnv = spec.damping > 0 ? Math.exp(-spec.damping * elapsed) : 1;
  const windowFade =
    spec.durationSec !== null
      ? Math.min(1, Math.max(0, (spec.durationSec - elapsed) / Math.min(0.25, spec.durationSec)))
      : 1;
  const env = decayEnv * windowFade;
  if (env <= 0.001) return out;

  const w = elapsed * spec.freq * Math.PI * 2;
  const s = spec.seed;
  const nx =
    0.58 * Math.sin(w * 1.0 + s * 1.3) +
    0.29 * Math.sin(w * 1.73 + s * 2.9) +
    0.13 * Math.cos(w * 2.91 + s * 0.7);
  const ny =
    0.56 * Math.cos(w * 0.91 + s * 2.1) +
    0.3 * Math.sin(w * 1.97 + s * 1.1) +
    0.14 * Math.sin(w * 3.11 + s * 3.7);
  const nz =
    0.55 * Math.sin(w * 0.67 + s * 3.3) +
    0.45 * Math.cos(w * 1.43 + s * 0.9);
  const nr =
    0.6 * Math.sin(w * 1.12 + s * 4.1) +
    0.4 * Math.cos(w * 2.29 + s * 1.9);

  out.posX = nx * spec.ampPos * env;
  out.posY = ny * spec.ampPos * env;
  out.posZ = nz * spec.ampPos * 0.55 * env;
  out.pitchDeg = ny * spec.ampRotDeg * 0.6 * env;
  out.yawDeg = nx * spec.ampRotDeg * 0.6 * env;
  out.rollDeg = nr * spec.ampRotDeg * env;
  return out;
}

export interface NormalizedWebgl3dHybridSandwich {
  enabled: boolean;
  layerOrder: Webgl3dLayerOrder;
  depthMode: Webgl3dDepthMode;
  forceTransparent3d: boolean;
}

/**
 * Pure opt-in gate for True Hybrid 2D+3D Layer Sandwich:
 * - Returns `{ enabled: false, ... }` when omitted (100% legacy behavior).
 * - Only activates when `layerOrder === "2d_sky_3d_mid_2d_front"` (on shot root or inside `webgl3d` / `scene3d`).
 */
export function resolveWebgl3dHybridSandwich(shotOrCfg: unknown): NormalizedWebgl3dHybridSandwich {
  const disabled: NormalizedWebgl3dHybridSandwich = {
    enabled: false,
    layerOrder: 'default',
    depthMode: 'default',
    forceTransparent3d: false,
  };
  if (!shotOrCfg || typeof shotOrCfg !== 'object') return disabled;
  const rec = shotOrCfg as {
    layerOrder?: unknown;
    depthMode?: unknown;
    webgl3d?: { layerOrder?: unknown; depthMode?: unknown };
    scene3d?: { layerOrder?: unknown; depthMode?: unknown };
  };
  const cfg = rec.webgl3d ?? rec.scene3d;
  const rawOrder = rec.layerOrder ?? cfg?.layerOrder;
  const rawDepth = rec.depthMode ?? cfg?.depthMode;
  const orderNorm =
    typeof rawOrder === 'string' ? rawOrder.trim().toLowerCase() : 'default';
  const depthNorm: Webgl3dDepthMode =
    typeof rawDepth === 'string' && rawDepth.trim().toLowerCase() === 'locked_front'
      ? 'locked_front'
      : 'default';

  if (orderNorm !== '2d_sky_3d_mid_2d_front') {
    return {
      enabled: false,
      layerOrder: 'default',
      depthMode: depthNorm,
      forceTransparent3d: false,
    };
  }
  return {
    enabled: true,
    layerOrder: '2d_sky_3d_mid_2d_front',
    depthMode: depthNorm,
    forceTransparent3d: true,
  };
}
