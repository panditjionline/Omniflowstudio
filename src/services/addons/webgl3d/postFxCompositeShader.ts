/**
 * OmniFlow Batch 2 Pure Helper: Single Combined HDR Post-FX Composite Shader
 *
 * Combines in ONE mobile-safe fullscreen `ShaderPass`:
 * 1. Optional quarter-res-scaled 5-tap Circle-of-Confusion (CoC) Depth of Field
 *    (reads optional `tDepth` ONLY when `uDofEnabled > 0.5`).
 * 2. Parametric `postProcess.colorGrade` (`contrast`, `saturation`, `temperature`,
 *    `tint`, `vignette`, `shadowTint`, `highlightTint`).
 * 3. Single `ACESFilmicToneMapping` pass (caller sets `renderer.toneMapping = NoToneMapping`
 *    during composer render so tone mapping never doubles).
 * 4. Linear -> sRGB encoding.
 * 5. `hybridSandwich` (`alpha: true`) luminance-alpha preservation so HDR emissive halos
 *    stay visible over 2D skies without washing out transparent pixels.
 * 6. Reserved Batch 7 uniform slots (`uFilmGrain`, `uChromaticAberration`, `uTime`),
 *    defaulted strictly to `0.0` (zero visual cost/effect in Batch 2).
 *
 * STRICT RULES:
 * - ZERO runtime `three` imports (safe for pure tests & 2D bundles).
 */

import type { NormalizedWebgl3dColorGrade, NormalizedWebgl3dDof } from './phase3QualityAndFx';

export const WEBGL3D_POST_FX_COMPOSITE_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const WEBGL3D_POST_FX_COMPOSITE_FRAG = `
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform float uCameraNear;
uniform float uCameraFar;

uniform float uDofEnabled;
uniform float uFocusDistance;
uniform float uAperture;
uniform float uMaxBlur;

uniform float uColorGradeEnabled;
uniform float uContrast;
uniform float uSaturation;
uniform float uTemperature;
uniform float uTint;
uniform float uVignette;
uniform vec3 uShadowTint;
uniform vec3 uHighlightTint;

uniform float uToneMappingMode;
uniform float uExposure;
uniform float uTransparentCanvas;

// Reserved Batch 7 zero-extra-pass uniform slots (default 0.0 in Batch 2)
uniform float uFilmGrain;
uniform float uChromaticAberration;
uniform float uTime;

varying vec2 vUv;

float readLinearViewDist(vec2 uv) {
  float fragCoordZ = texture2D(tDepth, uv).x;
  float zNdc = fragCoordZ * 2.0 - 1.0;
  float viewZ = (2.0 * uCameraNear * uCameraFar) / max(0.0001, uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear));
  return clamp(viewZ, uCameraNear, uCameraFar);
}

vec3 acesFilmicToneMap(vec3 color) {
  // Narkowicz ACES filmic approximation (matches Three.js linear HDR shoulder/toe)
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((color * (a * color + b)) / (color * (c * color + d) + e), 0.0, 1.0);
}

vec3 encodeLinearToSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec2 uv = vUv;
  vec4 baseSample = texture2D(tDiffuse, uv);

  // Reserved Batch 7 chromatic aberration slot (skipped when uChromaticAberration <= 0.0001)
  vec3 col = baseSample.rgb;
  float alpha = baseSample.a;
  if (uChromaticAberration > 0.0001) {
    vec2 caOffset = (uv - 0.5) * uChromaticAberration;
    col.r = texture2D(tDiffuse, clamp(uv + caOffset, 0.0, 1.0)).r;
    col.b = texture2D(tDiffuse, clamp(uv - caOffset, 0.0, 1.0)).b;
  }

  // Quarter-res-scaled 5-tap CoC Depth of Field (only active when uDofEnabled > 0.5)
  if (uDofEnabled > 0.5 && uMaxBlur > 0.0001) {
    float dist = readLinearViewDist(uv);
    float coc = clamp(abs(dist - uFocusDistance) * uAperture * 0.08, 0.0, 1.0);
    float blurRadius = coc * uMaxBlur;
    if (blurRadius > 0.0004) {
      float aspect = max(0.25, uResolution.x / max(1.0, uResolution.y));
      vec2 stepUv = vec2(blurRadius, blurRadius * aspect);
      vec4 s0 = baseSample;
      vec4 s1 = texture2D(tDiffuse, clamp(uv + vec2( stepUv.x,  stepUv.y), 0.0, 1.0));
      vec4 s2 = texture2D(tDiffuse, clamp(uv + vec2(-stepUv.x,  stepUv.y), 0.0, 1.0));
      vec4 s3 = texture2D(tDiffuse, clamp(uv + vec2( stepUv.x, -stepUv.y), 0.0, 1.0));
      vec4 s4 = texture2D(tDiffuse, clamp(uv + vec2(-stepUv.x, -stepUv.y), 0.0, 1.0));
      vec4 dofAccum = (s0 * 0.36 + (s1 + s2 + s3 + s4) * 0.16);
      col = dofAccum.rgb;
      alpha = mix(alpha, dofAccum.a, step(0.5, uTransparentCanvas));
    }
  }

  // Single HDR exposure + ACESFilmicToneMapping (skipped if mode == "none")
  col = max(col, vec3(0.0)) * max(0.0, uExposure);
  if (uToneMappingMode > 0.5) {
    col = acesFilmicToneMap(col);
  } else {
    col = clamp(col, 0.0, 1.0);
  }

  // Parametric postProcess.colorGrade (neutral defaults are identity)
  if (uColorGradeEnabled > 0.5) {
    // Temperature (warm + / cool -) & tint (magenta + / green -)
    col.r += uTemperature * 0.08 + uTint * 0.04;
    col.g -= uTint * 0.05;
    col.b -= uTemperature * 0.08 - uTint * 0.04;
    col = max(col, vec3(0.0));

    // Contrast around mid-grey pivot
    col = (col - 0.18) * uContrast + 0.18;
    col = clamp(col, 0.0, 1.0);

    // Luminance-preserving saturation
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(luma), col, uSaturation);

    // Split shadow / highlight tinting
    float shadowMask = 1.0 - smoothstep(0.05, 0.55, luma);
    float highlightMask = smoothstep(0.45, 0.95, luma);
    col = mix(col, col + (uShadowTint * 0.22), shadowMask);
    col = mix(col, col * mix(vec3(1.0), uHighlightTint, 0.25), highlightMask);
    col = clamp(col, 0.0, 1.0);

    // Radial vignette
    if (uVignette > 0.001) {
      float d = length((uv - 0.5) * vec2(1.15, 1.0));
      float vig = 1.0 - smoothstep(0.42, 0.98, d) * uVignette;
      col *= vig;
    }
  }

  // Zero-extra-pass Batch 7 film grain (deterministic hash seeded by uTime; skipped when <= 0.0001)
  if (uFilmGrain > 0.0001) {
    vec2 gCoord = floor(uv * uResolution) + vec2(fract(uTime * 13.71) * 127.1, fract(uTime * 7.37) * 311.7);
    vec2 p = fract(gCoord * vec2(0.1031, 0.1030));
    p += dot(p, p.yx + 33.33);
    float g = fract((p.x + p.y) * p.x) - 0.5;
    col = clamp(col + g * uFilmGrain, 0.0, 1.0);
  }

  // Single linear -> sRGB encode
  col = encodeLinearToSRGB(clamp(col, 0.0, 1.0));

  // Hybrid Sandwich (alpha: true) luminance-alpha preservation for HDR emissive bloom
  if (uTransparentCanvas > 0.5) {
    float maxRgb = max(col.r, max(col.g, col.b));
    alpha = clamp(max(alpha, maxRgb * 0.85), 0.0, 1.0);
  } else {
    alpha = 1.0;
  }

  gl_FragColor = vec4(col, alpha);
}
`;

export function parseHex6RgbNormalized(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = typeof hex === 'string' ? hex.trim().replace('#', '') : '';
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

export function hasNonNeutralColorGrade(cg: NormalizedWebgl3dColorGrade): boolean {
  if (!cg.enabled) return false;
  return (
    Math.abs(cg.contrast - 1.0) > 1e-4 ||
    Math.abs(cg.saturation - 1.0) > 1e-4 ||
    Math.abs(cg.temperature) > 1e-4 ||
    Math.abs(cg.tint) > 1e-4 ||
    cg.vignette > 1e-4 ||
    cg.shadowTint.toUpperCase() !== '#000000' ||
    cg.highlightTint.toUpperCase() !== '#FFFFFF'
  );
}

export interface PostFxCompositeUniformsInput {
  width: number;
  height: number;
  near: number;
  far: number;
  dof: NormalizedWebgl3dDof;
  colorGrade: NormalizedWebgl3dColorGrade;
  toneMappingMode: 'default' | 'none' | 'aces';
  exposure: number;
  transparentCanvas: boolean;
  filmGrain?: number;
  chromaticAberration?: number;
  timeSec?: number;
}

export function buildPostFxCompositeUniforms(
  input: PostFxCompositeUniformsInput,
): Record<string, { value: unknown }> {
  const st = parseHex6RgbNormalized(input.colorGrade.shadowTint, [0, 0, 0]);
  const ht = parseHex6RgbNormalized(input.colorGrade.highlightTint, [1, 1, 1]);
  const safeFilmGrain =
    typeof input.filmGrain === 'number' && Number.isFinite(input.filmGrain)
      ? Math.min(0.35, Math.max(0, input.filmGrain))
      : 0.0;
  const safeCa =
    typeof input.chromaticAberration === 'number' && Number.isFinite(input.chromaticAberration)
      ? Math.min(0.05, Math.max(0, input.chromaticAberration))
      : 0.0;
  const safeTime =
    typeof input.timeSec === 'number' && Number.isFinite(input.timeSec) ? input.timeSec : 0.0;
  return {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uResolution: { value: [Math.max(1, input.width), Math.max(1, input.height)] },
    uCameraNear: { value: Math.max(0.01, input.near) },
    uCameraFar: { value: Math.max(1, input.far) },

    uDofEnabled: { value: input.dof.enabled ? 1.0 : 0.0 },
    uFocusDistance: { value: input.dof.focusDistance },
    uAperture: { value: input.dof.aperture },
    uMaxBlur: { value: input.dof.maxBlur },

    uColorGradeEnabled: { value: hasNonNeutralColorGrade(input.colorGrade) ? 1.0 : 0.0 },
    uContrast: { value: input.colorGrade.contrast },
    uSaturation: { value: input.colorGrade.saturation },
    uTemperature: { value: input.colorGrade.temperature },
    uTint: { value: input.colorGrade.tint },
    uVignette: { value: input.colorGrade.vignette },
    uShadowTint: { value: st },
    uHighlightTint: { value: ht },

    uToneMappingMode: { value: input.toneMappingMode === 'none' ? 0.0 : 1.0 },
    uExposure: { value: input.exposure },
    uTransparentCanvas: { value: input.transparentCanvas ? 1.0 : 0.0 },

    // Batch 7 zero-extra-pass composite uniforms (strictly 0.0 / skipped when omitted)
    uFilmGrain: { value: safeFilmGrain },
    uChromaticAberration: { value: safeCa },
    uTime: { value: safeTime },
  };
}
