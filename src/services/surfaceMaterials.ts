/**
 * Stage 4 — Batch 4: Optional Surface Material Presets Helper.
 *
 * Strictly opt-in and zero-breaking:
 * - Zero `ctx.filter` blurs (uses pure 6-digit `#RRGGBB` gradient/sheen/rim multipliers).
 * - Returns a shared frozen neutral descriptor when omitted or `enabled !== true`
 *   (zero allocations, zero mutation).
 * - Does NOT emit 8-digit `#RRGGBBAA` hex codes anywhere.
 */

export type SurfaceMaterialPreset =
  | 'matte'
  | 'gloss'
  | 'metallic'
  | 'cosmic_glass'
  | 'velvet';

export interface SurfaceMaterialSpec {
  readonly preset: SurfaceMaterialPreset;
  readonly sheenOpacity: number;
  readonly rimOpacity: number;
  readonly highlightOpacity: number;
  readonly shadowDepth: number;
  readonly highlightStopOffset: number;
  readonly midStopOffset: number;
  readonly specularSharpness: number;
  readonly sheenHex: string;
  readonly rimHex: string;
  readonly shadowHex: string;
  readonly usesFilterBlur: false;
}

export interface SurfaceMaterialConfig {
  /** Opt-in flag; defaults to false so legacy blueprints render identically. */
  enabled?: boolean;
  /** Surface finish preset (default `"matte"`). */
  preset?: SurfaceMaterialPreset;
  /** Optional base 6-digit `#RRGGBB` color used to tint sheen/rim/shadow stops. */
  baseColor?: string;
  /** Optional opacity multiplier (clamped 0..1.5, default 1.0). */
  intensity?: number;
}

export interface SurfaceGradientStop {
  readonly offset: number;
  readonly color: string;
  readonly opacity: number;
}

const HEX6_RE = /^#[0-9A-Fa-f]{6}$/;

export const SURFACE_MATERIAL_PRESETS: Readonly<
  Record<SurfaceMaterialPreset, SurfaceMaterialSpec>
> = Object.freeze({
  matte: Object.freeze({
    preset: 'matte',
    sheenOpacity: 0.08,
    rimOpacity: 0.14,
    highlightOpacity: 0.12,
    shadowDepth: 0.28,
    highlightStopOffset: 0.22,
    midStopOffset: 0.58,
    specularSharpness: 0.2,
    sheenHex: '#F8FAFC',
    rimHex: '#CBD5E1',
    shadowHex: '#0F172A',
    usesFilterBlur: false,
  }),
  gloss: Object.freeze({
    preset: 'gloss',
    sheenOpacity: 0.32,
    rimOpacity: 0.28,
    highlightOpacity: 0.44,
    shadowDepth: 0.34,
    highlightStopOffset: 0.16,
    midStopOffset: 0.5,
    specularSharpness: 0.85,
    sheenHex: '#FFFFFF',
    rimHex: '#E0F2FE',
    shadowHex: '#0F172A',
    usesFilterBlur: false,
  }),
  metallic: Object.freeze({
    preset: 'metallic',
    sheenOpacity: 0.46,
    rimOpacity: 0.42,
    highlightOpacity: 0.58,
    shadowDepth: 0.48,
    highlightStopOffset: 0.18,
    midStopOffset: 0.46,
    specularSharpness: 0.92,
    sheenHex: '#FEF3C7',
    rimHex: '#FDE68A',
    shadowHex: '#1E293B',
    usesFilterBlur: false,
  }),
  cosmic_glass: Object.freeze({
    preset: 'cosmic_glass',
    sheenOpacity: 0.36,
    rimOpacity: 0.48,
    highlightOpacity: 0.42,
    shadowDepth: 0.26,
    highlightStopOffset: 0.14,
    midStopOffset: 0.52,
    specularSharpness: 0.78,
    sheenHex: '#E0E7FF',
    rimHex: '#7DD3FC',
    shadowHex: '#1E1B4B',
    usesFilterBlur: false,
  }),
  velvet: Object.freeze({
    preset: 'velvet',
    sheenOpacity: 0.16,
    rimOpacity: 0.34,
    highlightOpacity: 0.18,
    shadowDepth: 0.42,
    highlightStopOffset: 0.3,
    midStopOffset: 0.62,
    specularSharpness: 0.28,
    sheenHex: '#FDE2E4',
    rimHex: '#C4B5FD',
    shadowHex: '#09090B',
    usesFilterBlur: false,
  }),
});

const NEUTRAL_SURFACE_MATERIAL: SurfaceMaterialSpec = Object.freeze({
  preset: 'matte',
  sheenOpacity: 0,
  rimOpacity: 0,
  highlightOpacity: 0,
  shadowDepth: 0,
  highlightStopOffset: 0.2,
  midStopOffset: 0.55,
  specularSharpness: 0,
  sheenHex: '#FFFFFF',
  rimHex: '#FFFFFF',
  shadowHex: '#000000',
  usesFilterBlur: false,
});

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function toSafeHex6(raw: string | undefined, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (HEX6_RE.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9A-Fa-f]{8}$/.test(trimmed)) {
    return trimmed.slice(0, 7).toUpperCase();
  }
  return fallback;
}

function mixHex6(a: string, b: string, weightB: number): string {
  const safeA = toSafeHex6(a, '#94A3B8');
  const safeB = toSafeHex6(b, '#FFFFFF');
  const w = clamp(weightB, 0, 1);
  const mix = (startIdx: number) => {
    const av = parseInt(safeA.slice(startIdx, startIdx + 2), 16);
    const bv = parseInt(safeB.slice(startIdx, startIdx + 2), 16);
    return Math.round(clamp(av + (bv - av) * w, 0, 255))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${mix(1)}${mix(3)}${mix(5)}`.toUpperCase();
}

export function isSurfaceMaterialEnabled(config?: SurfaceMaterialConfig | null): boolean {
  return Boolean(config && config.enabled === true);
}

/** Returns the shared frozen neutral surface spec (zero allocation). */
export function getNeutralSurfaceMaterial(): SurfaceMaterialSpec {
  return NEUTRAL_SURFACE_MATERIAL;
}

/**
 * Resolves a safe surface material descriptor with strictly 6-digit `#RRGGBB` colors
 * and zero `ctx.filter` blurs. When disabled or omitted, returns the frozen neutral spec.
 */
export function resolveSurfaceMaterial(
  config?: SurfaceMaterialConfig | null,
): SurfaceMaterialSpec {
  if (!isSurfaceMaterialEnabled(config)) {
    return NEUTRAL_SURFACE_MATERIAL;
  }

  const c = config as SurfaceMaterialConfig;
  const presetKey: SurfaceMaterialPreset =
    c.preset && c.preset in SURFACE_MATERIAL_PRESETS ? c.preset : 'matte';
  const preset = SURFACE_MATERIAL_PRESETS[presetKey];
  const intensity = clamp(finiteOr(c.intensity, 1.0), 0, 1.5);
  const hasCustomBase = typeof c.baseColor === 'string' && c.baseColor.trim().length > 0;

  // Zero-allocation fast path when using pure preset defaults
  if (!hasCustomBase && Math.abs(intensity - 1.0) < 1e-6) {
    return preset;
  }

  const baseHex = hasCustomBase ? toSafeHex6(c.baseColor, '#94A3B8') : undefined;
  return {
    preset: preset.preset,
    sheenOpacity: clamp(preset.sheenOpacity * intensity, 0, 0.85),
    rimOpacity: clamp(preset.rimOpacity * intensity, 0, 0.85),
    highlightOpacity: clamp(preset.highlightOpacity * intensity, 0, 0.9),
    shadowDepth: clamp(preset.shadowDepth * intensity, 0, 0.85),
    highlightStopOffset: preset.highlightStopOffset,
    midStopOffset: preset.midStopOffset,
    specularSharpness: preset.specularSharpness,
    sheenHex: baseHex ? mixHex6(baseHex, preset.sheenHex, 0.62) : preset.sheenHex,
    rimHex: baseHex ? mixHex6(baseHex, preset.rimHex, 0.55) : preset.rimHex,
    shadowHex: baseHex ? mixHex6(baseHex, preset.shadowHex, 0.68) : preset.shadowHex,
    usesFilterBlur: false,
  };
}

/**
 * Generates 3 safe 6-digit `#RRGGBB` gradient stops (highlight -> base -> shadow)
 * matching a resolved `SurfaceMaterialSpec`.
 */
export function buildSurfaceGradientStops(
  spec: SurfaceMaterialSpec,
  baseColor: string,
): [SurfaceGradientStop, SurfaceGradientStop, SurfaceGradientStop] {
  const safeBase = toSafeHex6(baseColor, '#94A3B8');
  return [
    {
      offset: 0,
      color: mixHex6(safeBase, spec.sheenHex, 0.35 + spec.specularSharpness * 0.25),
      opacity: clamp(0.85 + spec.highlightOpacity * 0.15, 0, 1),
    },
    {
      offset: clamp(spec.midStopOffset, 0.15, 0.85),
      color: safeBase,
      opacity: 1,
    },
    {
      offset: 1,
      color: mixHex6(safeBase, spec.shadowHex, clamp(spec.shadowDepth + 0.15, 0, 0.85)),
      opacity: 1,
    },
  ];
}
