/**
 * OmniFlow Phase 2 Pure-TypeScript Presets & Normalizers for `webgl_3d`:
 * - Animated `PointLight` (and Spot/Dir) `pulse` modes (`pulse` | `flicker` | `breathe` | `siren`)
 * - Opt-in `contactShadow` config normalization
 * - Opt-in additive `godRays` config normalization
 * - Opt-in `environment` / `ibl` (`RoomEnvironment` vs `sky`) config normalization
 * - Opt-in hero highlight / `emissiveRim` Fresnel rim-light config normalization
 * - 1-click `mood` presets (`studio`, `golden_hour`, `cyberpunk_neon`, `sunset`, `moonlit`, `overcast`, `noir`, `emerald_forest`)
 * - Smart `cameraPreset` rigs with `targetMeshId` tracking
 *
 * STRICT RULES:
 * - ZERO `three` runtime or type imports (safe for pure validators and 2D bundles).
 * - Strict 6-digit `#RRGGBB` hex colors with separate numeric `opacity`.
 * - 100% opt-in: omitting any field produces zero change to legacy scenes.
 */

import { clampNumeric, isFiniteNumber, pickNumericOverride } from './overrideResolver';

export const WEBGL3D_MAX_GOD_RAYS = 6;
export const WEBGL3D_MAX_EMISSIVE_RIMS = 16;

export const WEBGL3D_MOOD_IDS = [
  'studio',
  'golden_hour',
  'cyberpunk_neon',
  'sunset',
  'moonlit',
  'overcast',
  'noir',
  'emerald_forest',
] as const;

export type Webgl3dMoodId = (typeof WEBGL3D_MOOD_IDS)[number];

export const WEBGL3D_CAMERA_PRESET_IDS = [
  'hero_low',
  'hero_front',
  'close_up',
  'portrait',
  'orbit_slow',
  'orbit_360',
  'dolly_in',
  'dolly_out',
  'dutch_tilt',
  'crane_up',
  'over_shoulder',
  'establishing_wide',
] as const;

export type Webgl3dCameraPresetId = (typeof WEBGL3D_CAMERA_PRESET_IDS)[number];

export const WEBGL3D_LIGHT_PULSE_MODES = ['pulse', 'flicker', 'breathe', 'siren'] as const;
export type Webgl3dLightPulseMode = (typeof WEBGL3D_LIGHT_PULSE_MODES)[number];

export interface Webgl3dVec3Like {
  x?: number;
  y?: number;
  z?: number;
}

export interface Webgl3dLightPulseSpec {
  enabled?: boolean;
  mode?: Webgl3dLightPulseMode;
  speedHz?: number;
  amp?: number;
  phase?: number;
  colorA?: string;
  colorB?: string;
  minIntensity?: number;
}

export interface NormalizedWebgl3dLightPulse {
  enabled: boolean;
  mode: Webgl3dLightPulseMode;
  speedHz: number;
  amp: number;
  phase: number;
  colorA: string | null;
  colorB: string | null;
  minIntensity: number;
}

export interface Webgl3dContactShadowSpec {
  enabled?: boolean;
  x?: number;
  y?: number;
  z?: number;
  radius?: number;
  scaleX?: number;
  scaleZ?: number;
  opacity?: number;
  color?: string;
  softness?: number;
  followMeshId?: string;
}

export interface NormalizedWebgl3dContactShadow {
  enabled: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  scaleX: number;
  scaleZ: number;
  opacity: number;
  color: string;
  softness: number;
  followMeshId: string | null;
}

export interface Webgl3dGodRaysSpec {
  enabled?: boolean;
  count?: number;
  color?: string;
  opacity?: number;
  width?: number;
  length?: number;
  angleDeg?: number;
  spread?: number;
  position?: Webgl3dVec3Like | [number, number, number];
  driftSpeed?: number;
}

export interface NormalizedWebgl3dGodRays {
  enabled: boolean;
  count: number;
  color: string;
  opacity: number;
  width: number;
  length: number;
  angleDeg: number;
  spread: number;
  position: [number, number, number];
  driftSpeed: number;
}

export interface Webgl3dEnvironmentSpec {
  enabled?: boolean;
  preset?: 'room' | 'sky';
  intensity?: number;
  blur?: number;
}

export interface NormalizedWebgl3dEnvironment {
  enabled: boolean;
  preset: 'room' | 'sky';
  intensity: number;
  blur: number;
}

export interface Webgl3dEmissiveRimSpec {
  enabled?: boolean;
  color?: string;
  intensity?: number;
  power?: number;
}

export interface NormalizedWebgl3dEmissiveRim {
  enabled: boolean;
  color: string;
  intensity: number;
  power: number;
}

export interface Webgl3dVolumetricBeamSpec {
  enabled?: boolean;
  color?: string;
  opacity?: number;
  edgeSoftness?: number;
  verticalFade?: number;
}

export interface NormalizedWebgl3dVolumetricBeam {
  enabled: boolean;
  color: string;
  opacity: number;
  edgeSoftness: number;
  verticalFade: number;
}

export interface Webgl3dCameraPresetSpec {
  preset?: Webgl3dCameraPresetId | string;
  targetMeshId?: string;
  targetOffset?: Webgl3dVec3Like | [number, number, number];
  distance?: number;
  elevationDeg?: number;
  azimuthDeg?: number;
  fov?: number;
  orbitSpeedDeg?: number;
  rollDeg?: number;
  dollyRatio?: number;
  craneLiftY?: number;
}

export interface NormalizedWebgl3dCameraPreset {
  enabled: boolean;
  preset: Webgl3dCameraPresetId;
  targetMeshId: string | null;
  targetOffset: [number, number, number];
  distance: number;
  elevationDeg: number;
  azimuthDeg: number;
  fov: number | null;
  orbitSpeedDeg: number;
  rollDeg: number;
  dollyRatio: number;
  craneLiftY: number;
}

export interface Webgl3dMoodPresetLight {
  type: 'ambient' | 'hemisphere' | 'directional' | 'point' | 'spot';
  color: string;
  groundColor?: string;
  intensity: number;
  position?: [number, number, number];
  castShadow?: boolean;
  distance?: number;
  decay?: number;
  pulse?: Webgl3dLightPulseSpec;
}

export interface Webgl3dMoodPresetDefinition {
  id: Webgl3dMoodId;
  label: string;
  backgroundColor: string;
  exposure: number;
  hdriSky: {
    enabled: boolean;
    topColor: string;
    horizonColor: string;
    bottomColor: string;
    exposure: number;
    envIntensity: number;
  };
  environment: Webgl3dEnvironmentSpec;
  volumetricFog: {
    enabled: boolean;
    color: string;
    density: number;
    near: number;
    maxFog: number;
  };
  godRays?: Webgl3dGodRaysSpec;
  contactShadow?: Webgl3dContactShadowSpec;
  lights: Webgl3dMoodPresetLight[];
}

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

function toVec3(raw: unknown, fallback: [number, number, number]): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    return [
      isFiniteNum(raw[0]) ? raw[0] : fallback[0],
      isFiniteNum(raw[1]) ? raw[1] : fallback[1],
      isFiniteNum(raw[2]) ? raw[2] : fallback[2],
    ];
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Webgl3dVec3Like;
    return [
      isFiniteNum(o.x) ? o.x : fallback[0],
      isFiniteNum(o.y) ? o.y : fallback[1],
      isFiniteNum(o.z) ? o.z : fallback[2],
    ];
  }
  return fallback;
}

function parseHexRgbBytes(hex: string): [number, number, number] {
  const c = sanitizeHex6(hex, '#FFFFFF').slice(1);
  return [
    parseInt(c.slice(0, 2), 16),
    parseInt(c.slice(2, 4), 16),
    parseInt(c.slice(4, 6), 16),
  ];
}

function rgbBytesToHex6(r: number, g: number, b: number): string {
  const cr = clamp(Math.round(r), 0, 255);
  const cg = clamp(Math.round(g), 0, 255);
  const cb = clamp(Math.round(b), 0, 255);
  return `#${cr.toString(16).padStart(2, '0')}${cg.toString(16).padStart(2, '0')}${cb.toString(16).padStart(2, '0')}`.toUpperCase();
}

export const WEBGL3D_MOOD_PRESETS: Record<Webgl3dMoodId, Webgl3dMoodPresetDefinition> = {
  studio: {
    id: 'studio',
    label: 'Studio',
    backgroundColor: '#111827',
    exposure: 1.0,
    hdriSky: {
      enabled: true,
      topColor: '#1E293B',
      horizonColor: '#334155',
      bottomColor: '#0F172A',
      exposure: 1.0,
      envIntensity: 0.72,
    },
    environment: { enabled: true, preset: 'room', intensity: 0.78, blur: 0.04 },
    volumetricFog: { enabled: false, color: '#1E293B', density: 0.015, near: 12, maxFog: 0.45 },
    contactShadow: { enabled: true, y: 0.01, radius: 1.8, opacity: 0.38, color: '#020617', softness: 0.68 },
    lights: [
      { type: 'hemisphere', color: '#E2E8F0', groundColor: '#1E293B', intensity: 0.8 },
      { type: 'directional', color: '#FFFBEB', intensity: 2.0, position: [5, 8, 6], castShadow: true },
      { type: 'directional', color: '#BAE6FD', intensity: 0.7, position: [-5, 4, -5], castShadow: false },
    ],
  },
  golden_hour: {
    id: 'golden_hour',
    label: 'Golden Hour',
    backgroundColor: '#2B1F2E',
    exposure: 1.08,
    hdriSky: {
      enabled: true,
      topColor: '#3B4D7A',
      horizonColor: '#F59E6C',
      bottomColor: '#2A1D29',
      exposure: 1.08,
      envIntensity: 0.72,
    },
    environment: { enabled: true, preset: 'room', intensity: 0.55, blur: 0.05 },
    volumetricFog: { enabled: true, color: '#E7A27A', density: 0.02, near: 14, maxFog: 0.42 },
    godRays: { enabled: true, count: 3, color: '#FFD7A0', opacity: 0.14, width: 2.8, length: 18, angleDeg: -28, spread: 2.8, position: [2, 6, -6], driftSpeed: 0.2 },
    contactShadow: { enabled: true, y: 0.01, radius: 1.9, opacity: 0.36, color: '#1F1020', softness: 0.7 },
    lights: [
      { type: 'hemisphere', color: '#FDE68A', groundColor: '#3B2340', intensity: 0.85 },
      { type: 'directional', color: '#FFD19A', intensity: 2.4, position: [8, 5, 4], castShadow: true },
      { type: 'directional', color: '#93C5FD', intensity: 0.65, position: [-6, 4, -6], castShadow: false },
    ],
  },
  cyberpunk_neon: {
    id: 'cyberpunk_neon',
    label: 'Cyberpunk Neon',
    backgroundColor: '#090B1A',
    exposure: 1.12,
    hdriSky: {
      enabled: true,
      topColor: '#0A0D24',
      horizonColor: '#231542',
      bottomColor: '#05060F',
      exposure: 1.12,
      envIntensity: 0.58,
    },
    environment: { enabled: true, preset: 'room', intensity: 0.62, blur: 0.04 },
    volumetricFog: { enabled: true, color: '#191233', density: 0.026, near: 10, maxFog: 0.52 },
    contactShadow: { enabled: true, y: 0.01, radius: 1.8, opacity: 0.5, color: '#02030A', softness: 0.6 },
    lights: [
      { type: 'hemisphere', color: '#38BDF8', groundColor: '#3B0764', intensity: 0.55 },
      { type: 'directional', color: '#67E8F9', intensity: 1.8, position: [4, 7, 5], castShadow: true },
      { type: 'point', color: '#F43F5E', intensity: 3.2, position: [-4.2, 2.8, -2.5], distance: 18, decay: 2, pulse: { enabled: true, mode: 'pulse', speedHz: 0.9, amp: 0.32 } },
      { type: 'point', color: '#22D3EE', intensity: 2.6, position: [4.0, 2.2, -3.2], distance: 18, decay: 2, pulse: { enabled: true, mode: 'breathe', speedHz: 0.6, amp: 0.28, phase: 1.6 } },
    ],
  },
  sunset: {
    id: 'sunset',
    label: 'Sunset',
    backgroundColor: '#24142E',
    exposure: 1.05,
    hdriSky: {
      enabled: true,
      topColor: '#312E81',
      horizonColor: '#FB7185',
      bottomColor: '#1E1B4B',
      exposure: 1.05,
      envIntensity: 0.65,
    },
    environment: { enabled: true, preset: 'room', intensity: 0.48, blur: 0.05 },
    volumetricFog: { enabled: true, color: '#D9777F', density: 0.022, near: 14, maxFog: 0.44 },
    godRays: { enabled: true, count: 3, color: '#FDBA74', opacity: 0.13, width: 3.0, length: 18, angleDeg: -34, spread: 2.6, position: [3, 5.2, -7], driftSpeed: 0.18 },
    contactShadow: { enabled: true, y: 0.01, radius: 1.8, opacity: 0.4, color: '#170B21', softness: 0.72 },
    lights: [
      { type: 'hemisphere', color: '#FDA4AF', groundColor: '#312E81', intensity: 0.75 },
      { type: 'directional', color: '#FDBA74', intensity: 2.2, position: [9, 3.8, 3], castShadow: true },
      { type: 'directional', color: '#C084FC', intensity: 0.75, position: [-5, 5, -6], castShadow: false },
    ],
  },
  moonlit: {
    id: 'moonlit',
    label: 'Moonlit',
    backgroundColor: '#0A1224',
    exposure: 0.96,
    hdriSky: {
      enabled: true,
      topColor: '#0B1730',
      horizonColor: '#1E3A5F',
      bottomColor: '#070D19',
      exposure: 0.96,
      envIntensity: 0.55,
    },
    environment: { enabled: true, preset: 'room', intensity: 0.35, blur: 0.05 },
    volumetricFog: { enabled: true, color: '#162844', density: 0.022, near: 12, maxFog: 0.48 },
    contactShadow: { enabled: true, y: 0.01, radius: 1.75, opacity: 0.46, color: '#020612', softness: 0.7 },
    lights: [
      { type: 'hemisphere', color: '#93C5FD', groundColor: '#0F172A', intensity: 0.55 },
      { type: 'directional', color: '#DBEAFE', intensity: 1.65, position: [-5, 9, 4], castShadow: true },
      { type: 'point', color: '#60A5FA', intensity: 1.2, position: [4, 2.5, -4], distance: 16, decay: 2, pulse: { enabled: true, mode: 'breathe', speedHz: 0.45, amp: 0.2 } },
    ],
  },
  overcast: {
    id: 'overcast',
    label: 'Overcast',
    backgroundColor: '#334155',
    exposure: 0.98,
    hdriSky: {
      enabled: true,
      topColor: '#64748B',
      horizonColor: '#CBD5E1',
      bottomColor: '#475569',
      exposure: 0.98,
      envIntensity: 0.85,
    },
    environment: { enabled: true, preset: 'room', intensity: 0.65, blur: 0.06 },
    volumetricFog: { enabled: true, color: '#94A3B8', density: 0.018, near: 14, maxFog: 0.38 },
    contactShadow: { enabled: true, y: 0.01, radius: 2.0, opacity: 0.3, color: '#1E293B', softness: 0.82 },
    lights: [
      { type: 'hemisphere', color: '#F1F5F9', groundColor: '#475569', intensity: 1.2 },
      { type: 'directional', color: '#E2E8F0', intensity: 1.15, position: [3, 10, 5], castShadow: true },
      { type: 'directional', color: '#CBD5E1', intensity: 0.55, position: [-4, 6, -4], castShadow: false },
    ],
  },
  noir: {
    id: 'noir',
    label: 'Noir',
    backgroundColor: '#090A0F',
    exposure: 1.0,
    hdriSky: {
      enabled: false,
      topColor: '#090A0F',
      horizonColor: '#181A22',
      bottomColor: '#050608',
      exposure: 1.0,
      envIntensity: 0.28,
    },
    environment: { enabled: false, preset: 'room', intensity: 0.2, blur: 0.04 },
    volumetricFog: { enabled: true, color: '#111318', density: 0.03, near: 8, maxFog: 0.55 },
    contactShadow: { enabled: true, y: 0.01, radius: 1.85, opacity: 0.58, color: '#000000', softness: 0.55 },
    lights: [
      { type: 'hemisphere', color: '#94A3B8', groundColor: '#09090B', intensity: 0.22 },
      { type: 'directional', color: '#F8FAFC', intensity: 2.7, position: [6, 9, 3], castShadow: true },
      { type: 'directional', color: '#CBD5E1', intensity: 0.65, position: [-5, 4, -6], castShadow: false },
    ],
  },
  emerald_forest: {
    id: 'emerald_forest',
    label: 'Emerald Forest',
    backgroundColor: '#0E241E',
    exposure: 1.02,
    hdriSky: {
      enabled: true,
      topColor: '#134E4A',
      horizonColor: '#6EE7B7',
      bottomColor: '#062019',
      exposure: 1.02,
      envIntensity: 0.68,
    },
    environment: { enabled: true, preset: 'room', intensity: 0.5, blur: 0.05 },
    volumetricFog: { enabled: true, color: '#2F6F5E', density: 0.024, near: 12, maxFog: 0.46 },
    godRays: { enabled: true, count: 4, color: '#D9F99D', opacity: 0.12, width: 2.2, length: 17, angleDeg: -20, spread: 3.0, position: [0, 6.2, -5.5], driftSpeed: 0.24 },
    contactShadow: { enabled: true, y: 0.01, radius: 1.9, opacity: 0.4, color: '#04120E', softness: 0.72 },
    lights: [
      { type: 'hemisphere', color: '#A7F3D0', groundColor: '#14532D', intensity: 0.85 },
      { type: 'directional', color: '#FEF08A', intensity: 2.1, position: [6, 9, 4], castShadow: true },
      { type: 'directional', color: '#6EE7B7', intensity: 0.55, position: [-5, 3, -5], castShadow: false },
    ],
  },
};

export function resolveWebgl3dMoodPreset(raw: unknown): Webgl3dMoodPresetDefinition | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (Object.prototype.hasOwnProperty.call(WEBGL3D_MOOD_PRESETS, key)) {
    return WEBGL3D_MOOD_PRESETS[key as Webgl3dMoodId];
  }
  return null;
}

export function normalizeWebgl3dLightPulse(
  raw: boolean | Webgl3dLightPulseSpec | undefined,
): NormalizedWebgl3dLightPulse {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const rawMode = typeof obj?.mode === 'string' ? obj.mode.trim().toLowerCase() : 'pulse';
  const mode: Webgl3dLightPulseMode =
    rawMode === 'flicker' || rawMode === 'breathe' || rawMode === 'siren' ? rawMode : 'pulse';
  const colorA =
    typeof obj?.colorA === 'string' && HEX_6_RE.test(obj.colorA.trim())
      ? obj.colorA.trim().toUpperCase()
      : null;
  const colorB =
    typeof obj?.colorB === 'string' && HEX_6_RE.test(obj.colorB.trim())
      ? obj.colorB.trim().toUpperCase()
      : null;
  return {
    enabled,
    mode,
    speedHz: clamp(isFiniteNum(obj?.speedHz) ? obj!.speedHz! : mode === 'flicker' ? 3.2 : 1.1, 0.05, 8),
    amp: clamp(isFiniteNum(obj?.amp) ? obj!.amp! : mode === 'breathe' ? 0.25 : 0.35, 0, 1),
    phase: isFiniteNum(obj?.phase) ? obj!.phase! : 0,
    colorA,
    colorB,
    minIntensity: clamp(isFiniteNum(obj?.minIntensity) ? obj!.minIntensity! : 0.05, 0, 12),
  };
}

/**
 * Deterministic seek-safe intensity modulation for animated lights (60fps offline export safe).
 */
export function evaluateWebgl3dLightPulseIntensity(
  spec: NormalizedWebgl3dLightPulse,
  baseIntensity: number,
  timeSec: number,
): number {
  if (!spec.enabled) return baseIntensity;
  const t = isFiniteNum(timeSec) ? timeSec : 0;
  const theta = t * spec.speedHz * Math.PI * 2 + spec.phase;
  let wave = 0;
  switch (spec.mode) {
    case 'flicker':
      wave =
        0.55 * Math.sin(theta * 1.0) +
        0.3 * Math.sin(theta * 2.37 + 1.1) +
        0.15 * Math.cos(theta * 4.13 + 2.4);
      break;
    case 'breathe': {
      const s = 0.5 + 0.5 * Math.sin(theta);
      wave = s * s * 2 - 1;
      break;
    }
    case 'siren':
      wave = Math.sin(theta) >= 0 ? 1 : -0.45;
      break;
    case 'pulse':
    default:
      wave = Math.sin(theta);
      break;
  }
  const factor = Math.max(0, 1 + wave * spec.amp);
  return Math.max(spec.minIntensity, clamp(baseIntensity * factor, 0, 12));
}

export function evaluateWebgl3dLightPulseColorHex(
  spec: NormalizedWebgl3dLightPulse,
  baseHex: string,
  timeSec: number,
): string {
  if (!spec.enabled || (!spec.colorA && !spec.colorB)) return baseHex;
  const cA = spec.colorA ?? baseHex;
  const cB = spec.colorB ?? baseHex;
  const t = isFiniteNum(timeSec) ? timeSec : 0;
  const theta = t * spec.speedHz * Math.PI * 2 + spec.phase;
  const mix =
    spec.mode === 'siren'
      ? Math.sin(theta) >= 0
        ? 0
        : 1
      : 0.5 + 0.5 * Math.sin(theta);
  const [r1, g1, b1] = parseHexRgbBytes(cA);
  const [r2, g2, b2] = parseHexRgbBytes(cB);
  return rgbBytesToHex6(r1 + (r2 - r1) * mix, g1 + (g2 - g1) * mix, b1 + (b2 - b1) * mix);
}

export function normalizeWebgl3dContactShadow(
  raw: boolean | Webgl3dContactShadowSpec | undefined,
): NormalizedWebgl3dContactShadow {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const follow =
    typeof obj?.followMeshId === 'string' && obj.followMeshId.trim()
      ? obj.followMeshId.trim()
      : null;
  return {
    enabled,
    x: isFiniteNum(obj?.x) ? obj!.x! : 0,
    y: isFiniteNum(obj?.y) ? obj!.y! : 0.01,
    z: isFiniteNum(obj?.z) ? obj!.z! : 0,
    radius: clamp(isFiniteNum(obj?.radius) ? obj!.radius! : 1.6, 0.2, 20),
    scaleX: clamp(isFiniteNum(obj?.scaleX) ? obj!.scaleX! : 1, 0.25, 4),
    scaleZ: clamp(isFiniteNum(obj?.scaleZ) ? obj!.scaleZ! : 1, 0.25, 4),
    opacity: clamp(isFiniteNum(obj?.opacity) ? obj!.opacity! : 0.42, 0, 0.95),
    color: sanitizeHex6(obj?.color, '#020617'),
    softness: clamp(isFiniteNum(obj?.softness) ? obj!.softness! : 0.65, 0.1, 1),
    followMeshId: follow,
  };
}

export function normalizeWebgl3dGodRays(
  raw: boolean | Webgl3dGodRaysSpec | undefined,
): NormalizedWebgl3dGodRays {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  return {
    enabled,
    count: clamp(isFiniteNum(obj?.count) ? Math.round(obj!.count!) : 3, 1, WEBGL3D_MAX_GOD_RAYS),
    color: sanitizeHex6(obj?.color, '#FFE4B5'),
    opacity: clamp(isFiniteNum(obj?.opacity) ? obj!.opacity! : 0.14, 0.02, 0.55),
    width: clamp(isFiniteNum(obj?.width) ? obj!.width! : 2.6, 0.4, 18),
    length: clamp(isFiniteNum(obj?.length) ? obj!.length! : 16, 2, 60),
    angleDeg: clamp(isFiniteNum(obj?.angleDeg) ? obj!.angleDeg! : -24, -75, 75),
    spread: clamp(isFiniteNum(obj?.spread) ? obj!.spread! : 2.4, 0.2, 12),
    position: toVec3(obj?.position, [0, 5.5, -5]),
    driftSpeed: clamp(isFiniteNum(obj?.driftSpeed) ? obj!.driftSpeed! : 0.25, 0, 2),
  };
}

export function normalizeWebgl3dEnvironment(
  raw: boolean | string | Webgl3dEnvironmentSpec | undefined,
): NormalizedWebgl3dEnvironment {
  if (raw === undefined || raw === false) {
    return { enabled: false, preset: 'room', intensity: 0.75, blur: 0.04 };
  }
  if (raw === true) {
    return { enabled: true, preset: 'room', intensity: 0.75, blur: 0.04 };
  }
  if (typeof raw === 'string') {
    const key = raw.trim().toLowerCase();
    if (key === 'none' || key === 'off' || key === 'false') {
      return { enabled: false, preset: 'room', intensity: 0, blur: 0.04 };
    }
    return {
      enabled: true,
      preset: key === 'sky' ? 'sky' : 'room',
      intensity: 0.75,
      blur: 0.04,
    };
  }
  if (typeof raw === 'object') {
    const presetRaw = typeof raw.preset === 'string' ? raw.preset.trim().toLowerCase() : 'room';
    return {
      enabled: raw.enabled !== false,
      preset: presetRaw === 'sky' ? 'sky' : 'room',
      intensity: clamp(isFiniteNum(raw.intensity) ? raw.intensity : 0.75, 0, 2.0),
      blur: clamp(isFiniteNum(raw.blur) ? raw.blur : 0.04, 0, 0.1),
    };
  }
  return { enabled: false, preset: 'room', intensity: 0.75, blur: 0.04 };
}

export function normalizeWebgl3dEmissiveRim(
  raw: boolean | Webgl3dEmissiveRimSpec | undefined,
): NormalizedWebgl3dEmissiveRim {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  return {
    enabled,
    color: sanitizeHex6(obj?.color, '#7DD3FC'),
    intensity: clamp(isFiniteNum(obj?.intensity) ? obj!.intensity! : 0.85, 0, 3),
    power: clamp(isFiniteNum(obj?.power) ? obj!.power! : 2.8, 0.5, 8),
  };
}

export const WEBGL3D_SURFACE_NOISE_PATTERNS = ['fbm', 'voronoi', 'stripes'] as const;
export type Webgl3dSurfaceNoisePattern = (typeof WEBGL3D_SURFACE_NOISE_PATTERNS)[number];

export interface Webgl3dSurfaceNoiseSpec {
  enabled?: boolean;
  pattern?: Webgl3dSurfaceNoisePattern | string;
  scale?: number;
  bumpStrength?: number;
  roughnessRange?: [number, number];
  colorB?: string;
  colorStrength?: number;
}

export interface NormalizedWebgl3dSurfaceNoise {
  enabled: boolean;
  pattern: Webgl3dSurfaceNoisePattern;
  scale: number;
  bumpStrength: number;
  roughnessRange: [number, number] | null;
  colorB: string | null;
  colorStrength: number;
  isTerrainMicroNoise: boolean;
}

export interface Webgl3dTerrainMicroNoiseSpec {
  enabled?: boolean;
  scale?: number;
  strength?: number;
}

export interface NormalizedWebgl3dTerrainMicroNoise {
  enabled: boolean;
  scale: number;
  strength: number;
}

export function normalizeWebgl3dSurfaceNoise(
  raw: boolean | Webgl3dSurfaceNoiseSpec | undefined | null,
): NormalizedWebgl3dSurfaceNoise {
  const disabled: NormalizedWebgl3dSurfaceNoise = {
    enabled: false,
    pattern: 'fbm',
    scale: 6.0,
    bumpStrength: 0.25,
    roughnessRange: null,
    colorB: null,
    colorStrength: 0.55,
    isTerrainMicroNoise: false,
  };
  if (raw === undefined || raw === null || raw === false) return disabled;
  const obj = typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  if (!enabled) return disabled;

  const rawPat = typeof obj?.pattern === 'string' ? obj.pattern.trim().toLowerCase() : 'fbm';
  const pattern: Webgl3dSurfaceNoisePattern =
    rawPat === 'voronoi' || rawPat === 'cells'
      ? 'voronoi'
      : rawPat === 'stripes'
        ? 'stripes'
        : 'fbm';

  let roughnessRange: [number, number] | null = null;
  if (
    Array.isArray(obj?.roughnessRange) &&
    obj!.roughnessRange.length >= 2 &&
    isFiniteNum(obj!.roughnessRange[0]) &&
    isFiniteNum(obj!.roughnessRange[1])
  ) {
    const r0 = clamp(obj!.roughnessRange[0], 0.04, 1.0);
    const r1 = clamp(obj!.roughnessRange[1], 0.04, 1.0);
    roughnessRange = [Math.min(r0, r1), Math.max(r0, r1)];
  }

  const colorB =
    typeof obj?.colorB === 'string' && HEX_6_RE.test(obj.colorB.trim())
      ? obj.colorB.trim().toUpperCase()
      : null;

  return {
    enabled: true,
    pattern,
    scale: clamp(pickNumericOverride(obj?.scale, 6.0, 6.0), 0.1, 80),
    bumpStrength: clamp(pickNumericOverride(obj?.bumpStrength, 0.25, 0.25), 0, 1.5),
    roughnessRange,
    colorB,
    colorStrength: clamp(pickNumericOverride(obj?.colorStrength, 0.55, 0.55), 0, 1),
    isTerrainMicroNoise: false,
  };
}

export function normalizeWebgl3dTerrainMicroNoise(
  raw: boolean | Webgl3dTerrainMicroNoiseSpec | undefined | null,
): NormalizedWebgl3dTerrainMicroNoise {
  if (raw === undefined || raw === null || raw === false) {
    return { enabled: false, scale: 2.4, strength: 0.35 };
  }
  const obj = typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  if (!enabled) {
    return { enabled: false, scale: 2.4, strength: 0.35 };
  }
  return {
    enabled: true,
    scale: clamp(pickNumericOverride(obj?.scale, 2.4, 2.4), 0.1, 80),
    strength: clamp(pickNumericOverride(obj?.strength, 0.35, 0.35), 0, 1.5),
  };
}

export function terrainMicroNoiseToSurfaceNoise(
  micro: NormalizedWebgl3dTerrainMicroNoise,
): NormalizedWebgl3dSurfaceNoise {
  return {
    enabled: micro.enabled,
    pattern: 'fbm',
    scale: micro.scale,
    bumpStrength: clamp(micro.strength * 0.85, 0, 1.5),
    roughnessRange: null,
    colorB: null,
    colorStrength: clamp(micro.strength * 0.38, 0, 0.75),
    isTerrainMicroNoise: true,
  };
}

export function normalizeWebgl3dVolumetricBeam(
  raw: boolean | Webgl3dVolumetricBeamSpec | undefined,
): NormalizedWebgl3dVolumetricBeam {
  if (raw === undefined || raw === false) {
    return {
      enabled: false,
      color: '#FFE4B5',
      opacity: 0.28,
      edgeSoftness: 2.2,
      verticalFade: 1.4,
    };
  }
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  return {
    enabled,
    color: sanitizeHex6(obj?.color, '#FFE4B5'),
    opacity: clamp(pickNumericOverride(obj?.opacity, 0.28, 0.28), 0.02, 1.0),
    edgeSoftness: clamp(pickNumericOverride(obj?.edgeSoftness, 2.2, 2.2), 0.5, 8.0),
    verticalFade: clamp(pickNumericOverride(obj?.verticalFade, 1.4, 1.4), 0.2, 6.0),
  };
}

interface CameraPresetDefaults {
  distance: number;
  elevationDeg: number;
  azimuthDeg: number;
  fov: number | null;
  orbitSpeedDeg: number;
  rollDeg: number;
  dollyRatio: number;
  craneLiftY: number;
}

const CAMERA_PRESET_TABLE: Record<Webgl3dCameraPresetId, CameraPresetDefaults> = {
  hero_low: { distance: 5.8, elevationDeg: -6, azimuthDeg: 14, fov: 42, orbitSpeedDeg: 12, rollDeg: 0, dollyRatio: 0.94, craneLiftY: 0 },
  hero_front: { distance: 6.2, elevationDeg: 10, azimuthDeg: 0, fov: 44, orbitSpeedDeg: 6, rollDeg: 0, dollyRatio: 0.96, craneLiftY: 0 },
  close_up: { distance: 2.8, elevationDeg: 6, azimuthDeg: 8, fov: 36, orbitSpeedDeg: 8, rollDeg: 0, dollyRatio: 0.9, craneLiftY: 0 },
  portrait: { distance: 3.8, elevationDeg: 8, azimuthDeg: 10, fov: 38, orbitSpeedDeg: 10, rollDeg: 0, dollyRatio: 0.95, craneLiftY: 0 },
  orbit_slow: { distance: 6.8, elevationDeg: 14, azimuthDeg: 0, fov: 45, orbitSpeedDeg: 36, rollDeg: 0, dollyRatio: 1.0, craneLiftY: 0 },
  orbit_360: { distance: 7.0, elevationDeg: 16, azimuthDeg: 0, fov: 45, orbitSpeedDeg: 360, rollDeg: 0, dollyRatio: 1.0, craneLiftY: 0 },
  dolly_in: { distance: 8.2, elevationDeg: 10, azimuthDeg: 4, fov: 42, orbitSpeedDeg: 4, rollDeg: 0, dollyRatio: 0.56, craneLiftY: 0 },
  dolly_out: { distance: 4.2, elevationDeg: 12, azimuthDeg: -4, fov: 46, orbitSpeedDeg: -4, rollDeg: 0, dollyRatio: 1.65, craneLiftY: 0 },
  dutch_tilt: { distance: 5.6, elevationDeg: 6, azimuthDeg: 18, fov: 44, orbitSpeedDeg: 8, rollDeg: 9, dollyRatio: 0.95, craneLiftY: 0 },
  crane_up: { distance: 6.6, elevationDeg: 8, azimuthDeg: 6, fov: 45, orbitSpeedDeg: 10, rollDeg: 0, dollyRatio: 1.08, craneLiftY: 3.4 },
  over_shoulder: { distance: 4.2, elevationDeg: 12, azimuthDeg: 142, fov: 40, orbitSpeedDeg: 6, rollDeg: 0, dollyRatio: 0.96, craneLiftY: 0 },
  establishing_wide: { distance: 12.5, elevationDeg: 22, azimuthDeg: -16, fov: 56, orbitSpeedDeg: 14, rollDeg: 0, dollyRatio: 0.92, craneLiftY: 0 },
};

export function isValidWebgl3dCameraPresetId(raw: unknown): raw is Webgl3dCameraPresetId {
  if (typeof raw !== 'string') return false;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return Object.prototype.hasOwnProperty.call(CAMERA_PRESET_TABLE, key);
}

export function normalizeWebgl3dCameraPreset(
  rawPreset: string | Webgl3dCameraPresetSpec | undefined,
  fallbackTargetMeshId?: string,
): NormalizedWebgl3dCameraPreset {
  const disabled: NormalizedWebgl3dCameraPreset = {
    enabled: false,
    preset: 'hero_front',
    targetMeshId: null,
    targetOffset: [0, 0, 0],
    distance: 6.2,
    elevationDeg: 10,
    azimuthDeg: 0,
    fov: null,
    orbitSpeedDeg: 0,
    rollDeg: 0,
    dollyRatio: 1,
    craneLiftY: 0,
  };

  if (rawPreset === undefined && !fallbackTargetMeshId) return disabled;

  const isStr = typeof rawPreset === 'string';
  const obj = !isStr && rawPreset && typeof rawPreset === 'object' ? rawPreset : null;
  const presetKeyRaw = isStr
    ? rawPreset
    : typeof obj?.preset === 'string'
      ? obj.preset
      : fallbackTargetMeshId
        ? 'hero_front'
        : '';
  if (!presetKeyRaw.trim() && !obj?.targetMeshId && !fallbackTargetMeshId) return disabled;

  const normalizedKey = presetKeyRaw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const preset: Webgl3dCameraPresetId = Object.prototype.hasOwnProperty.call(CAMERA_PRESET_TABLE, normalizedKey)
    ? (normalizedKey as Webgl3dCameraPresetId)
    : 'hero_front';
  const base = CAMERA_PRESET_TABLE[preset];

  const targetMeshIdRaw =
    typeof obj?.targetMeshId === 'string' && obj.targetMeshId.trim()
      ? obj.targetMeshId.trim()
      : typeof fallbackTargetMeshId === 'string' && fallbackTargetMeshId.trim()
        ? fallbackTargetMeshId.trim()
        : null;

  return {
    enabled: true,
    preset,
    targetMeshId: targetMeshIdRaw,
    targetOffset: toVec3(obj?.targetOffset, [0, 0, 0]),
    distance: clampNumeric(pickNumericOverride(obj?.distance, base.distance, 6.2), 0.8, 60),
    elevationDeg: clampNumeric(pickNumericOverride(obj?.elevationDeg, base.elevationDeg, 10), -45, 80),
    azimuthDeg: pickNumericOverride(obj?.azimuthDeg, base.azimuthDeg, 0),
    fov: isFiniteNumber(obj?.fov) ? clampNumeric(obj!.fov!, 18, 95) : base.fov,
    orbitSpeedDeg: clampNumeric(pickNumericOverride(obj?.orbitSpeedDeg, base.orbitSpeedDeg, 0), -720, 720),
    rollDeg: clampNumeric(pickNumericOverride(obj?.rollDeg, base.rollDeg, 0), -45, 45),
    dollyRatio: clampNumeric(pickNumericOverride(obj?.dollyRatio, base.dollyRatio, 1), 0.25, 4),
    craneLiftY: clampNumeric(pickNumericOverride(obj?.craneLiftY, base.craneLiftY, 0), -20, 20),
  };
}

export interface Webgl3dCameraPoseOut {
  posX: number;
  posY: number;
  posZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  rollDeg: number;
}

/**
 * Zero-allocation seek-deterministic camera rig evaluator.
 */
export function evaluateWebgl3dCameraPresetPose(
  spec: NormalizedWebgl3dCameraPreset,
  progress: number,
  baseTargetX: number,
  baseTargetY: number,
  baseTargetZ: number,
  extraOrbitDeg: number,
  extraPitchDeg: number,
  extraRollDeg: number,
  out: Webgl3dCameraPoseOut,
): Webgl3dCameraPoseOut {
  const p = clamp(isFiniteNum(progress) ? progress : 0, 0, 1);
  // Subtle smoothstep easing for dolly/crane feel while preserving constant speed on orbit_360
  const moveEase = spec.preset === 'orbit_360' || spec.preset === 'orbit_slow' ? p : p * p * (3 - 2 * p);

  const tx = baseTargetX + spec.targetOffset[0];
  const ty = baseTargetY + spec.targetOffset[1];
  const tz = baseTargetZ + spec.targetOffset[2];

  const dist = spec.distance * (1 + (spec.dollyRatio - 1) * moveEase);
  const yawRad = ((spec.azimuthDeg + spec.orbitSpeedDeg * p + extraOrbitDeg) * Math.PI) / 180;
  const elevRad = (clamp(spec.elevationDeg + extraPitchDeg, -75, 85) * Math.PI) / 180;
  const horiz = dist * Math.cos(elevRad);
  const vert = dist * Math.sin(elevRad) + spec.craneLiftY * moveEase;

  out.targetX = tx;
  out.targetY = ty;
  out.targetZ = tz;
  out.posX = tx + Math.sin(yawRad) * horiz;
  out.posY = ty + vert;
  out.posZ = tz + Math.cos(yawRad) * horiz;
  out.rollDeg = spec.rollDeg + extraRollDeg;
  return out;
}

// ============================================================================
// Batch 7 Pure Helpers: Generic VFX Shader Spec + Scrub-Deterministic Light Flicker
// ============================================================================

export const WEBGL3D_VFX_MODES = ['flame', 'energy', 'plasma', 'shockwave', 'hologram'] as const;
export type Webgl3dVfxMode = (typeof WEBGL3D_VFX_MODES)[number];

export interface Webgl3dVfxShaderSpec {
  enabled?: boolean;
  mode?: Webgl3dVfxMode | string;
  colorA?: string;
  colorB?: string;
  speed?: number;
  scale?: number;
  intensity?: number;
  distortion?: number;
  fresnelEdge?: number;
  verticalFade?: number;
  additive?: boolean;
  doubleSide?: boolean;
}

export interface NormalizedWebgl3dVfxShader {
  enabled: boolean;
  mode: Webgl3dVfxMode;
  colorA: string;
  colorB: string;
  speed: number;
  scale: number;
  intensity: number;
  distortion: number;
  fresnelEdge: number;
  verticalFade: number;
  additive: boolean;
  doubleSide: boolean;
}

export function normalizeWebgl3dVfxShader(
  raw: boolean | string | Webgl3dVfxShaderSpec | undefined,
): NormalizedWebgl3dVfxShader {
  const isStr = typeof raw === 'string';
  const obj = !isStr && raw && typeof raw === 'object' ? raw : null;
  const enabled =
    raw === true ||
    (isStr && (raw as string).trim().length > 0 && (raw as string).trim().toLowerCase() !== 'none') ||
    (Boolean(obj) && obj!.enabled !== false);
  const rawMode = isStr
    ? (raw as string).trim().toLowerCase()
    : typeof obj?.mode === 'string'
      ? obj.mode.trim().toLowerCase()
      : 'energy';
  const mode: Webgl3dVfxMode = (WEBGL3D_VFX_MODES as readonly string[]).includes(rawMode)
    ? (rawMode as Webgl3dVfxMode)
    : 'energy';
  const defaultColors: Record<Webgl3dVfxMode, [string, string]> = {
    flame: ['#FF6B00', '#FFE066'],
    energy: ['#22D3EE', '#A855F7'],
    plasma: ['#EC4899', '#38BDF8'],
    shockwave: ['#E0F2FE', '#38BDF8'],
    hologram: ['#06B6D4', '#67E8F9'],
  };
  const [defA, defB] = defaultColors[mode];
  return {
    enabled,
    mode,
    colorA:
      typeof obj?.colorA === 'string' && HEX_6_RE.test(obj.colorA.trim())
        ? obj.colorA.trim().toUpperCase()
        : defA,
    colorB:
      typeof obj?.colorB === 'string' && HEX_6_RE.test(obj.colorB.trim())
        ? obj.colorB.trim().toUpperCase()
        : defB,
    speed: clamp(isFiniteNum(obj?.speed) ? obj!.speed! : 1.5, 0, 12),
    scale: clamp(isFiniteNum(obj?.scale) ? obj!.scale! : 2.5, 0.2, 20),
    // Allow HDR > 1.0 so Batch 2 selective bloom (default threshold 1.05) triggers naturally.
    intensity: clamp(isFiniteNum(obj?.intensity) ? obj!.intensity! : 1.35, 0, 4),
    distortion: clamp(isFiniteNum(obj?.distortion) ? obj!.distortion! : 0.45, 0, 2.5),
    fresnelEdge: clamp(isFiniteNum(obj?.fresnelEdge) ? obj!.fresnelEdge! : mode === 'hologram' ? 2.2 : 1.2, 0, 6),
    verticalFade: clamp(isFiniteNum(obj?.verticalFade) ? obj!.verticalFade! : mode === 'flame' ? 1.2 : 0.0, 0, 4),
    additive: obj?.additive !== undefined ? obj.additive === true : true,
    doubleSide: obj?.doubleSide !== undefined ? obj.doubleSide === true : mode === 'shockwave' || mode === 'hologram',
  };
}

export interface Webgl3dLightFlickerSpec {
  enabled?: boolean;
  speed?: number;
  amount?: number;
  seed?: number;
}

export interface NormalizedWebgl3dLightFlicker {
  enabled: boolean;
  speed: number;
  amount: number;
  seed: number;
}

export function normalizeWebgl3dLightFlicker(
  raw: boolean | Webgl3dLightFlickerSpec | undefined,
): NormalizedWebgl3dLightFlicker {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  return {
    enabled,
    speed: clamp(isFiniteNum(obj?.speed) ? obj!.speed! : 5.0, 0.1, 24),
    amount: clamp(isFiniteNum(obj?.amount) ? obj!.amount! : 0.25, 0, 1),
    seed: isFiniteNum(obj?.seed) ? obj!.seed! : 1.37,
  };
}

/**
 * Pure closed-form multi-sine flicker multiplier strictly keyed to `timeSec` (zero state/alloc).
 * Distinct from `lights[].pulse`: composes multiplicatively with pulse when both are authored.
 */
export function evaluateWebgl3dLightFlickerMultiplier(
  spec: NormalizedWebgl3dLightFlicker,
  timeSec: number,
): number {
  if (!spec.enabled || spec.amount <= 1e-6) return 1;
  const t = isFiniteNum(timeSec) ? timeSec : 0;
  const p = t * spec.speed + spec.seed * 7.13;
  const noise =
    0.48 * Math.sin(p * 1.0) +
    0.31 * Math.sin(p * 2.71 + 1.13 + spec.seed * 2.9) +
    0.21 * Math.cos(p * 5.19 + 0.47 - spec.seed * 4.3);
  return Math.max(0.05, 1 + noise * spec.amount);
}

