/**
 * Stage 4 — Batch 4: Lightweight Rolling Device Frame-Time / FPS Quality Monitor.
 *
 * Tailored for mobile browsers (e.g. OnePlus 11 1080p 60fps MP4 export):
 * - Advisory-only: NEVER mutates external render state automatically.
 * - Uses a pre-allocated Float64Array ring buffer (zero per-frame allocations).
 * - Applies hysteresis frames so tier suggestions (`high` | `balanced` | `cool`)
 *   never oscillate rapidly on single frame spikes.
 * - When disabled/omitted, returns a shared frozen snapshot immediately (zero overhead).
 */

export type DeviceQualityTier = 'high' | 'balanced' | 'cool';

export interface DeviceQualityTierBudget {
  readonly tier: DeviceQualityTier;
  readonly particleMultiplier: number;
  readonly maxShadowBlurPx: number;
  readonly allowDofPass: boolean;
  readonly maxActiveParticles: number;
  readonly targetFps: 60 | 30;
}

export interface DeviceQualityMonitorConfig {
  /** Opt-in flag; defaults to false for zero runtime overhead when unused. */
  enabled?: boolean;
  /** Number of rolling frame samples (clamped 6..120, default 30). */
  windowSize?: number;
  /** Minimum frames recorded before suggesting any tier transition (clamped 3..60, default 10). */
  minSamplesBeforeAdjust?: number;
  /** Consecutive frames required outside a threshold before changing tier (default 12). */
  hysteresisFrames?: number;
  /** Target export/preview framerate (default 60). */
  targetFps?: number;
  /** Starting quality tier (default `"high"`). */
  initialTier?: DeviceQualityTier;
}

export interface DeviceQualitySnapshot {
  readonly active: boolean;
  readonly tier: DeviceQualityTier;
  readonly suggestedTier: DeviceQualityTier;
  readonly avgFrameMs: number;
  readonly estimatedFps: number;
  readonly sampleCount: number;
  readonly budget: DeviceQualityTierBudget;
  readonly recommendationChanged: boolean;
}

export interface DeviceQualityMonitor {
  readonly isEnabled: boolean;
  recordFrame(frameDurationMs: number): DeviceQualitySnapshot;
  getSnapshot(): DeviceQualitySnapshot;
  reset(): void;
}

export const DEVICE_QUALITY_TIER_BUDGETS: Readonly<
  Record<DeviceQualityTier, DeviceQualityTierBudget>
> = Object.freeze({
  high: Object.freeze({
    tier: 'high',
    particleMultiplier: 1.0,
    maxShadowBlurPx: 14,
    allowDofPass: true,
    maxActiveParticles: 160,
    targetFps: 60,
  }),
  balanced: Object.freeze({
    tier: 'balanced',
    particleMultiplier: 0.68,
    maxShadowBlurPx: 8,
    allowDofPass: false,
    maxActiveParticles: 96,
    targetFps: 60,
  }),
  cool: Object.freeze({
    tier: 'cool',
    particleMultiplier: 0.4,
    maxShadowBlurPx: 0,
    allowDofPass: false,
    maxActiveParticles: 48,
    targetFps: 30,
  }),
});

const DISABLED_QUALITY_SNAPSHOT: DeviceQualitySnapshot = Object.freeze({
  active: false,
  tier: 'high',
  suggestedTier: 'high',
  avgFrameMs: 0,
  estimatedFps: 0,
  sampleCount: 0,
  budget: DEVICE_QUALITY_TIER_BUDGETS.high,
  recommendationChanged: false,
});

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Returns the shared frozen disabled snapshot (zero allocation). */
export function getDisabledQualitySnapshot(): DeviceQualitySnapshot {
  return DISABLED_QUALITY_SNAPSHOT;
}

/**
 * Computes the next advisory tier given current tier and rolling estimated FPS,
 * using asymmetric hysteresis thresholds to prevent rapid ping-ponging.
 */
export function computeNextQualityTier(
  currentTier: DeviceQualityTier,
  estimatedFps: number,
  targetFps = 60,
): DeviceQualityTier {
  const scale = clamp(finiteOr(targetFps, 60), 24, 120) / 60;
  const highToBalanced = 48 * scale;
  const balancedToCool = 34 * scale;
  const coolToBalanced = 42 * scale;
  const balancedToHigh = 55 * scale;

  if (currentTier === 'high') {
    if (estimatedFps < balancedToCool) return 'cool';
    if (estimatedFps < highToBalanced) return 'balanced';
    return 'high';
  }
  if (currentTier === 'balanced') {
    if (estimatedFps < balancedToCool) return 'cool';
    if (estimatedFps >= balancedToHigh) return 'high';
    return 'balanced';
  }
  // 'cool'
  if (estimatedFps >= balancedToHigh) return 'high';
  if (estimatedFps >= coolToBalanced) return 'balanced';
  return 'cool';
}

/**
 * Creates a lightweight rolling frame-time/FPS monitor.
 * When `enabled !== true`, `recordFrame()` and `getSnapshot()` return a shared
 * frozen snapshot with zero allocations and zero ring-buffer writes.
 */
export function createDeviceQualityMonitor(
  config?: DeviceQualityMonitorConfig | null,
): DeviceQualityMonitor {
  const enabled = Boolean(config && config.enabled === true);
  if (!enabled) {
    return {
      isEnabled: false,
      recordFrame: () => DISABLED_QUALITY_SNAPSHOT,
      getSnapshot: () => DISABLED_QUALITY_SNAPSHOT,
      reset: () => {},
    };
  }

  const c = config as DeviceQualityMonitorConfig;
  const windowSize = Math.round(clamp(finiteOr(c.windowSize, 30), 6, 120));
  const minSamples = Math.round(clamp(finiteOr(c.minSamplesBeforeAdjust, 10), 3, windowSize));
  const hysteresisFrames = Math.round(clamp(finiteOr(c.hysteresisFrames, 12), 1, 120));
  const targetFps = clamp(finiteOr(c.targetFps, 60), 24, 120);
  const initialTier: DeviceQualityTier =
    c.initialTier && c.initialTier in DEVICE_QUALITY_TIER_BUDGETS ? c.initialTier : 'high';

  const buffer = new Float64Array(windowSize);
  let head = 0;
  let sampleCount = 0;
  let runningSum = 0;

  let currentTier: DeviceQualityTier = initialTier;
  let pendingTier: DeviceQualityTier | null = null;
  let pendingCount = 0;

  const buildSnapshot = (recommendationChanged: boolean): DeviceQualitySnapshot => {
    const avgFrameMs = sampleCount > 0 ? runningSum / sampleCount : 0;
    const estimatedFps = avgFrameMs > 0 ? Math.min(120, 1000 / avgFrameMs) : 0;
    return {
      active: true,
      tier: currentTier,
      suggestedTier: currentTier,
      avgFrameMs,
      estimatedFps,
      sampleCount,
      budget: DEVICE_QUALITY_TIER_BUDGETS[currentTier],
      recommendationChanged,
    };
  };

  return {
    isEnabled: true,
    recordFrame(frameDurationMs: number): DeviceQualitySnapshot {
      // Ignore invalid or absurdly huge paused-tab spikes (> 250ms)
      const ms = clamp(finiteOr(frameDurationMs, 0), 0.5, 250);

      if (sampleCount < windowSize) {
        buffer[head] = ms;
        runningSum += ms;
        sampleCount += 1;
      } else {
        runningSum -= buffer[head];
        buffer[head] = ms;
        runningSum += ms;
      }
      head = (head + 1) % windowSize;

      let changed = false;
      if (sampleCount >= minSamples) {
        const avgFrameMs = runningSum / sampleCount;
        const estimatedFps = avgFrameMs > 0 ? Math.min(120, 1000 / avgFrameMs) : 0;
        const candidate = computeNextQualityTier(currentTier, estimatedFps, targetFps);

        if (candidate !== currentTier) {
          if (pendingTier === candidate) {
            pendingCount += 1;
          } else {
            pendingTier = candidate;
            pendingCount = 1;
          }
          if (pendingCount >= hysteresisFrames) {
            currentTier = candidate;
            pendingTier = null;
            pendingCount = 0;
            changed = true;
          }
        } else {
          pendingTier = null;
          pendingCount = 0;
        }
      }

      return buildSnapshot(changed);
    },
    getSnapshot(): DeviceQualitySnapshot {
      return buildSnapshot(false);
    },
    reset(): void {
      buffer.fill(0);
      head = 0;
      sampleCount = 0;
      runningSum = 0;
      currentTier = initialTier;
      pendingTier = null;
      pendingCount = 0;
    },
  };
}
