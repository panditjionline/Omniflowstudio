/**
 * Stage 4 — Batch 3: Optional Plant, Tree, Grass & Leaf Wind Motion Helper.
 *
 * Strictly opt-in and zero-breaking:
 * - When `config` is omitted or `enabled !== true`, returns a shared frozen
 *   neutral state with zero allocations and zero mutation.
 * - Pure deterministic sine-wave math with phase offsets so multiple plants
 *   sway organically instead of moving in robotic sync.
 * - Tip-weighted bend keeps the rooted base anchored (`heightRatio = 0`)
 *   while upper branches and leaves bend progressively more (`heightRatio = 1`).
 */

export type PlantWindMode = 'calm' | 'breeze' | 'gust';

export interface PlantWindConfig {
  /** Opt-in flag; defaults to false so legacy blueprints experience zero change. */
  enabled?: boolean;
  /** Wind mood controlling sway frequency, lateral displacement, and gust pulses. */
  mode?: PlantWindMode;
  /** Amplitude multiplier (clamped 0..3, default 1.0). */
  strength?: number;
  /** Oscillation speed multiplier / base cycles per second (clamped 0..5, default 1.0). */
  swaySpeed?: number;
  /** Starting phase offset in radians so neighboring plants desync naturally (default 0). */
  phaseOffset?: number;
  /** Enable smooth growth-reveal scaling when `growthProgress` is supplied. */
  growthReveal?: boolean;
  /** Normalized growth reveal progress (`0..1`, default `1`). */
  growthProgress?: number;
  /** Optional sample height ratio along the plant (`0` = base/root, `1` = tip, default `1`). */
  heightRatio?: number;
}

export interface PlantWindState {
  readonly active: boolean;
  readonly mode: PlantWindMode;
  readonly phaseRad: number;
  /** Tip-weighted horizontal sway offset in local pixels (0 at base). */
  readonly swayX: number;
  /** Tip-weighted lean angle in degrees (0 at base). */
  readonly bendDeg: number;
  /** Subtle horizontal leaf-flutter scale multiplier (~0.97..1.03). */
  readonly rustleScaleX: number;
  /** Smooth eased growth reveal multiplier (`0..1`, `1` when disabled). */
  readonly growthScale: number;
}

const TWO_PI = Math.PI * 2;

const NEUTRAL_PLANT_WIND_STATE: PlantWindState = Object.freeze({
  active: false,
  mode: 'breeze',
  phaseRad: 0,
  swayX: 0,
  bendDeg: 0,
  rustleScaleX: 1,
  growthScale: 1,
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

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

export function isPlantWindEnabled(config?: PlantWindConfig | null): boolean {
  return Boolean(config && config.enabled === true);
}

/** Returns the shared frozen neutral plant wind state (zero allocation). */
export function getNeutralPlantWindState(): PlantWindState {
  return NEUTRAL_PLANT_WIND_STATE;
}

/**
 * Evaluates smooth tip-weighted wind sway & optional growth reveal at `timeSec`.
 * Returns `NEUTRAL_PLANT_WIND_STATE` immediately when disabled or omitted.
 */
export function evaluatePlantWindOffset(
  timeSec: number,
  config?: PlantWindConfig | null,
  heightRatioOverride?: number,
): PlantWindState {
  if (!isPlantWindEnabled(config)) {
    return NEUTRAL_PLANT_WIND_STATE;
  }

  const c = config as PlantWindConfig;
  const mode: PlantWindMode =
    c.mode === 'calm' || c.mode === 'gust' || c.mode === 'breeze' ? c.mode : 'breeze';
  const t = finiteOr(timeSec, 0);
  const strength = clamp(finiteOr(c.strength, 1.0), 0, 3);
  const swaySpeed = clamp(finiteOr(c.swaySpeed, 1.0), 0, 5);
  const phaseOffset = finiteOr(c.phaseOffset, 0);
  const hRatio = clamp(finiteOr(heightRatioOverride ?? c.heightRatio, 1.0), 0, 1);
  // Quadratic tip weighting keeps the root/base firmly planted while tips sway gracefully
  const tipWeight = hRatio * hRatio;

  let baseFreqHz = 0.58;
  let baseAmpPx = 12.5;
  let baseBendDeg = 6.8;
  let gustBias = 0;

  if (mode === 'calm') {
    baseFreqHz = 0.34;
    baseAmpPx = 4.2;
    baseBendDeg = 2.1;
  } else if (mode === 'gust') {
    baseFreqHz = 0.96;
    baseAmpPx = 22.0;
    baseBendDeg = 12.2;
    // Rolling directional surge mimics intermittent wind gusts
    gustBias = 0.42 + 0.58 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.48 + phaseOffset * 0.7), 2);
  }

  const phaseRad = wrapTwoPi(t * baseFreqHz * swaySpeed * TWO_PI + phaseOffset);
  const primaryWave = Math.sin(phaseRad);
  const harmonicWave = 0.24 * Math.sin(phaseRad * 1.93 + 0.85);
  const combinedWave = (primaryWave + harmonicWave) / 1.24;

  const gustEnvelope = mode === 'gust' ? 0.55 + gustBias * 0.75 : 1.0;
  const swayX = combinedWave * baseAmpPx * strength * gustEnvelope * tipWeight;
  const bendDeg = clamp(combinedWave * baseBendDeg * strength * gustEnvelope * tipWeight, -22, 22);
  const rustleScaleX = 1 + Math.sin(phaseRad * 2.6 + 0.4) * 0.018 * strength * tipWeight;

  const growthScale = c.growthReveal
    ? easeOutCubic(finiteOr(c.growthProgress, 1.0))
    : 1;

  return {
    active: true,
    mode,
    phaseRad,
    swayX,
    bendDeg,
    rustleScaleX,
    growthScale,
  };
}
