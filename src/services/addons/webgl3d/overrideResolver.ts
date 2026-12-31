/**
 * OmniFlow Pure-TypeScript Preset Override & Color/Numeric Sanitizer.
 *
 * Enforces the Explicit Numeric Override Rule across presets:
 * - Named presets (`mood`, `cameraPreset`, `particles.preset`, `cameraShake.preset`,
 *   `quality`, `expressionTrack`) act ONLY as optional defaults.
 * - Explicit `false` / `enabled: false` always wins and disables that preset block.
 * - Explicit finite numbers (including `0`) always override preset defaults.
 * - Partial objects shallow-merge one level over `presetDefaults` so omitted sibling
 *   keys preserve preset values instead of resetting to global fallbacks.
 * - Strict 6-digit `#RRGGBB` hex enforcement with separate numeric `opacity` (`0..1`).
 *
 * STRICT RULES:
 * - ZERO `three` runtime or type imports.
 * - Zero breaking changes when `explicitFields` or `presetDefaults` are omitted.
 */

export const STRICT_HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function clampNumeric(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isStrictHex6(value: unknown): value is string {
  return typeof value === 'string' && STRICT_HEX_6_RE.test(value.trim());
}

/**
 * Enforces strict 6-digit `#RRGGBB` hex color strings.
 * Rejects `#RGB`, `#RRGGBBAA`, `rgb(...)`, and named colors, falling back to `fallback`.
 */
export function sanitizeStrictHex6(raw: unknown, fallback: string): string {
  if (isStrictHex6(raw)) {
    return raw.trim().toUpperCase();
  }
  return isStrictHex6(fallback) ? fallback.trim().toUpperCase() : '#FFFFFF';
}

/**
 * Resolves a numeric value with explicit override priority:
 * `explicitVal` (when finite, including `0`) -> `presetDefault` (when finite) -> `hardFallback`.
 */
export function pickNumericOverride(
  explicitVal: unknown,
  presetDefault: number | undefined,
  hardFallback: number,
  min?: number,
  max?: number,
): number {
  const chosen = isFiniteNumber(explicitVal)
    ? explicitVal
    : isFiniteNumber(presetDefault)
      ? presetDefault
      : hardFallback;
  if (min !== undefined && max !== undefined) {
    return clampNumeric(chosen, min, max);
  }
  return chosen;
}

/**
 * Resolves a plain object preset merged with explicit overrides.
 *
 * Precedence rules:
 * 1. Explicit `false` returns `false` (disables preset block cleanly).
 * 2. Explicit `true` keeps `presetDefaults` (or returns `true` when no preset exists).
 * 3. Explicit object with `enabled: false` preserves `{ ...presetDefaults, ...explicitFields, enabled: false }`.
 * 4. Explicit partial object overlays only keys whose value is NOT `undefined`
 *    (and skips `NaN`/`Infinity` for numeric fields or invalid non-6-digit hex strings
 *    for known color keys if provided via `colorKeys`).
 * 5. When `explicitFields === undefined`, returns `presetDefaults` unchanged (or `undefined`).
 */
export function resolveWithOverrides<T extends Record<string, any>>(
  presetDefaults: T | null | undefined,
  explicitFields: boolean | Partial<T> | null | undefined,
  options?: {
    colorKeys?: readonly string[];
    numericKeys?: readonly string[];
  },
): boolean | T | undefined {
  if (explicitFields === false) return false;
  if (explicitFields === null || explicitFields === undefined) {
    return presetDefaults ? ({ ...presetDefaults } as T) : undefined;
  }
  if (explicitFields === true) {
    return presetDefaults ? ({ ...presetDefaults, enabled: true } as T) : true;
  }
  if (typeof explicitFields !== 'object' || Array.isArray(explicitFields)) {
    return presetDefaults ? ({ ...presetDefaults } as T) : undefined;
  }

  const explicitRec = explicitFields as Record<string, unknown>;
  const colorKeySet = options?.colorKeys ? new Set(options.colorKeys) : null;
  const numericKeySet = options?.numericKeys ? new Set(options.numericKeys) : null;

  const base: Record<string, unknown> = presetDefaults ? { ...presetDefaults } : {};

  for (const key of Object.keys(explicitRec)) {
    const val = explicitRec[key];
    if (val === undefined) continue;

    if (colorKeySet?.has(key)) {
      if (isStrictHex6(val)) {
        base[key] = val.trim().toUpperCase();
      }
      // Malformed hex falls back to presetDefault (if present) or stays unset.
      continue;
    }

    if (numericKeySet?.has(key)) {
      if (isFiniteNumber(val)) {
        base[key] = val;
      }
      // Non-finite numeric values fall back to presetDefault.
      continue;
    }

    if (typeof val === 'number' && !Number.isFinite(val)) {
      continue;
    }

    base[key] = val;
  }

  return base as T;
}

/**
 * Resolves a preset delta object (e.g., an expression role channel delta)
 * by merging explicit finite numeric overrides on top of preset defaults.
 */
export function mergeNumericOverrides<T extends Record<string, number | undefined>>(
  presetDelta: T | null | undefined,
  explicitDelta: Partial<T> | null | undefined,
): T | null {
  if (!presetDelta && !explicitDelta) return null;
  const out: Record<string, number | undefined> = presetDelta ? { ...presetDelta } : {};
  if (explicitDelta && typeof explicitDelta === 'object') {
    for (const key of Object.keys(explicitDelta)) {
      const val = explicitDelta[key];
      if (isFiniteNumber(val)) {
        out[key] = val;
      }
    }
  }
  return Object.keys(out).length > 0 ? (out as T) : null;
}
