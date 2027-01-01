/**
 * OmniFlow Batch 5 Helper: Scrub-Deterministic 60 Hz `audioDrive` Envelope & Mappers
 *
 * - ZERO runtime `three` imports (safe for pure validator & Node unit tests).
 * - Reuses `extractVoiceAmplitudeEnvelope()` from `proceduralAudioEngine.ts` to produce
 *   deterministic 60 Hz RMS amplitude envelopes (`Float32Array`) for `voice` and `bgm`.
 * - Zero-allocation `O(1)` sampling & mapping so forward/backward scrubbing and
 *   Live Preview <-> MP4 Export stay bit-identical.
 */

import { extractVoiceAmplitudeEnvelope } from '../../proceduralAudioEngine';

export const AUDIO_DRIVE_SAMPLE_HZ = 60;
export const AUDIO_DRIVE_MAX_TRACKS = 8;

export const AUDIO_DRIVE_SOURCES = ['voice', 'bgm'] as const;
export type AudioDriveSource = (typeof AUDIO_DRIVE_SOURCES)[number];

export const AUDIO_DRIVE_TARGETS = [
  'scaleX',
  'scaleY',
  'scaleZ',
  'opacity',
  'emissiveIntensity',
  'stateIndex',
] as const;
export type AudioDriveTarget = (typeof AUDIO_DRIVE_TARGETS)[number];

export const AUDIO_DRIVE_CURVES = ['linear', 'smooth', 'step'] as const;
export type AudioDriveCurve = (typeof AUDIO_DRIVE_CURVES)[number];

export interface Webgl3dAudioDriveSpec {
  enabled?: boolean;
  source?: AudioDriveSource;
  target?: AudioDriveTarget;
  min?: number;
  max?: number;
  threshold?: number;
  gain?: number;
  curve?: AudioDriveCurve;
  steps?: number;
  invert?: boolean;
}

export interface NormalizedAudioDrive {
  source: AudioDriveSource;
  target: AudioDriveTarget;
  min: number;
  max: number;
  threshold: number;
  gain: number;
  curve: AudioDriveCurve;
  steps: number;
  invert: boolean;
}

export interface AudioDriveEnvelopes {
  voice?: Float32Array | null;
  bgm?: Float32Array | null;
  sampleRateHz?: number;
}

export interface AudioDriveEvalOut {
  scaleMulX: number;
  scaleMulY: number;
  scaleMulZ: number;
  hasOpacity: boolean;
  opacity: number;
  hasEmissive: boolean;
  emissiveIntensity: number;
  hasStateIndex: boolean;
  stateIndex: number;
}

export function createAudioDriveEvalScratch(): AudioDriveEvalOut {
  return {
    scaleMulX: 1,
    scaleMulY: 1,
    scaleMulZ: 1,
    hasOpacity: false,
    opacity: 1,
    hasEmissive: false,
    emissiveIntensity: 0,
    hasStateIndex: false,
    stateIndex: 0,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

const VALID_SOURCES = new Set<string>(AUDIO_DRIVE_SOURCES);
const VALID_TARGETS = new Set<string>(AUDIO_DRIVE_TARGETS);
const VALID_CURVES = new Set<string>(AUDIO_DRIVE_CURVES);

function defaultRangeForTarget(target: AudioDriveTarget): [number, number] {
  switch (target) {
    case 'opacity':
      return [0.35, 1.0];
    case 'emissiveIntensity':
      return [0.0, 1.5];
    case 'stateIndex':
      return [0, 3];
    case 'scaleX':
    case 'scaleY':
    case 'scaleZ':
    default:
      return [1.0, 1.25];
  }
}

export function normalizeWebgl3dAudioDrive(raw: unknown): NormalizedAudioDrive[] {
  if (!raw || raw === false) return [];
  const items = Array.isArray(raw) ? raw : [raw];
  const out: NormalizedAudioDrive[] = [];
  for (let i = 0; i < items.length && out.length < AUDIO_DRIVE_MAX_TRACKS; i++) {
    const it = items[i];
    if (!it || typeof it !== 'object' || Array.isArray(it)) continue;
    const rec = it as Webgl3dAudioDriveSpec;
    if (rec.enabled === false) continue;

    const srcRaw = typeof rec.source === 'string' ? rec.source.trim().toLowerCase() : 'voice';
    const source: AudioDriveSource = VALID_SOURCES.has(srcRaw)
      ? (srcRaw as AudioDriveSource)
      : 'voice';

    const tgtRaw = typeof rec.target === 'string' ? rec.target.trim() : 'scaleY';
    const target: AudioDriveTarget = VALID_TARGETS.has(tgtRaw)
      ? (tgtRaw as AudioDriveTarget)
      : 'scaleY';

    const curveRaw = typeof rec.curve === 'string' ? rec.curve.trim().toLowerCase() : 'linear';
    const curve: AudioDriveCurve = VALID_CURVES.has(curveRaw)
      ? (curveRaw as AudioDriveCurve)
      : 'linear';

    const [defMin, defMax] = defaultRangeForTarget(target);
    let minVal = isFiniteNum(rec.min) ? rec.min : defMin;
    let maxVal = isFiniteNum(rec.max) ? rec.max : defMax;
    if (target === 'opacity') {
      minVal = clamp(minVal, 0, 1);
      maxVal = clamp(maxVal, 0, 1);
    } else if (target === 'emissiveIntensity') {
      minVal = clamp(minVal, 0, 8);
      maxVal = clamp(maxVal, 0, 8);
    } else if (target === 'stateIndex') {
      minVal = clamp(Math.round(minVal), 0, 15);
      maxVal = clamp(Math.round(maxVal), 0, 15);
    } else {
      minVal = clamp(minVal, 0.05, 6);
      maxVal = clamp(maxVal, 0.05, 6);
    }

    const steps = isFiniteNum(rec.steps)
      ? clamp(Math.round(rec.steps), 2, 16)
      : target === 'stateIndex'
        ? Math.max(2, Math.abs(maxVal - minVal) + 1)
        : 4;

    out.push({
      source,
      target,
      min: minVal,
      max: maxVal,
      threshold: clamp(isFiniteNum(rec.threshold) ? rec.threshold : 0, 0, 0.99),
      gain: clamp(isFiniteNum(rec.gain) ? rec.gain : 1, 0, 4),
      curve,
      steps,
      invert: rec.invert === true,
    });
  }
  return out;
}

/**
 * Builds a deterministic 60 Hz normalized `[0..1]` RMS amplitude envelope from an `AudioBuffer`.
 * Delegates directly to `extractVoiceAmplitudeEnvelope()` for exact Preview <-> MP4 parity.
 */
export function buildAudioDriveEnvelope(
  buffer: AudioBuffer | null | undefined,
  totalDurationSec: number,
  leadInSec = 0,
  sampleRateHz = AUDIO_DRIVE_SAMPLE_HZ,
): Float32Array {
  const safeDur = isFiniteNum(totalDurationSec) && totalDurationSec > 0 ? totalDurationSec : 0.1;
  const safeHz = isFiniteNum(sampleRateHz) && sampleRateHz > 0 ? sampleRateHz : AUDIO_DRIVE_SAMPLE_HZ;
  const safeLead = isFiniteNum(leadInSec) ? leadInSec : 0;
  return extractVoiceAmplitudeEnvelope(buffer ?? null, safeDur, safeLead, safeHz);
}

/**
 * Precomputes both `voice` and `bgm` 60 Hz envelopes from memoized mix buffers.
 */
export function buildAudioDriveEnvelopesPair(params: {
  voiceBuffer?: AudioBuffer | null;
  bgmBuffer?: AudioBuffer | null;
  totalDurationSec: number;
  leadInSec?: number;
  bgmLeadInSec?: number;
  sampleRateHz?: number;
}): AudioDriveEnvelopes {
  const sampleRateHz =
    isFiniteNum(params.sampleRateHz) && params.sampleRateHz > 0
      ? params.sampleRateHz
      : AUDIO_DRIVE_SAMPLE_HZ;
  const voice = params.voiceBuffer
    ? buildAudioDriveEnvelope(params.voiceBuffer, params.totalDurationSec, params.leadInSec ?? 0, sampleRateHz)
    : null;
  const bgm = params.bgmBuffer
    ? buildAudioDriveEnvelope(params.bgmBuffer, params.totalDurationSec, params.bgmLeadInSec ?? 0, sampleRateHz)
    : null;
  return { voice, bgm, sampleRateHz };
}

/**
 * Zero-allocation `O(1)` linear sample from a 60 Hz envelope clamped strictly to `[0..1]`.
 */
export function sampleAudioDriveAtSec(
  envelope: Float32Array | null | undefined,
  tSec: number,
  sampleRateHz = AUDIO_DRIVE_SAMPLE_HZ,
): number {
  if (!envelope || envelope.length === 0 || !isFiniteNum(tSec)) return 0;
  const hz = isFiniteNum(sampleRateHz) && sampleRateHz > 0 ? sampleRateHz : AUDIO_DRIVE_SAMPLE_HZ;
  const fIdx = tSec * hz;
  if (fIdx <= 0) {
    const v0 = envelope[0];
    return isFiniteNum(v0) ? clamp(v0, 0, 1) : 0;
  }
  const last = envelope.length - 1;
  if (fIdx >= last) {
    const vLast = envelope[last];
    return isFiniteNum(vLast) ? clamp(vLast, 0, 1) : 0;
  }
  const i0 = fIdx | 0;
  const frac = fIdx - i0;
  const v0 = isFiniteNum(envelope[i0]) ? envelope[i0] : 0;
  const v1 = isFiniteNum(envelope[i0 + 1]) ? envelope[i0 + 1] : v0;
  return clamp(v0 + (v1 - v0) * frac, 0, 1);
}

/**
 * Maps a raw `[0..1]` amplitude value through threshold, gain, curve, invert, and `[min..max]`.
 * For `stateIndex`, returns an integer step strictly inside `[min..max]`.
 */
export function evaluateAudioDriveValue(spec: NormalizedAudioDrive, rawAmp: number): number {
  const amp0 = isFiniteNum(rawAmp) ? clamp(rawAmp, 0, 1) : 0;
  let u = 0;
  if (amp0 > spec.threshold) {
    const denom = Math.max(1e-4, 1 - spec.threshold);
    u = clamp(((amp0 - spec.threshold) / denom) * spec.gain, 0, 1);
  }
  if (spec.invert) {
    u = 1 - u;
  }
  if (spec.curve === 'smooth') {
    u = u * u * (3 - 2 * u);
  } else if (spec.curve === 'step') {
    const stepMax = Math.max(1, spec.steps - 1);
    u = Math.floor(u * spec.steps) / stepMax;
    if (u > 1) u = 1;
  }

  if (spec.target === 'stateIndex') {
    const lo = Math.min(spec.min, spec.max);
    const hi = Math.max(spec.min, spec.max);
    const count = Math.max(1, Math.round(hi - lo) + 1);
    const rawStep = Math.floor(u * count);
    const clampedStep = clamp(rawStep, 0, count - 1);
    return spec.min <= spec.max ? lo + clampedStep : hi - clampedStep;
  }
  return spec.min + (spec.max - spec.min) * u;
}

/**
 * Zero-allocation evaluator applying all `audioDrive` tracks on a mesh or `canvasMap`.
 * Returns `out` mutated in place.
 */
export function evaluateAudioDriveTracksInto(
  tracks: readonly NormalizedAudioDrive[],
  envelopes: AudioDriveEnvelopes | null | undefined,
  tSec: number,
  out: AudioDriveEvalOut,
  fallbackVoiceLevel = 0,
): AudioDriveEvalOut {
  out.scaleMulX = 1;
  out.scaleMulY = 1;
  out.scaleMulZ = 1;
  out.hasOpacity = false;
  out.opacity = 1;
  out.hasEmissive = false;
  out.emissiveIntensity = 0;
  out.hasStateIndex = false;
  out.stateIndex = 0;

  if (tracks.length === 0) return out;
  const hz = envelopes?.sampleRateHz ?? AUDIO_DRIVE_SAMPLE_HZ;
  const voiceAmp = envelopes?.voice
    ? sampleAudioDriveAtSec(envelopes.voice, tSec, hz)
    : clamp(isFiniteNum(fallbackVoiceLevel) ? fallbackVoiceLevel : 0, 0, 1);
  const bgmAmp = envelopes?.bgm
    ? sampleAudioDriveAtSec(envelopes.bgm, tSec, hz)
    : 0;

  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    const amp = tr.source === 'bgm' ? bgmAmp : voiceAmp;
    const val = evaluateAudioDriveValue(tr, amp);
    switch (tr.target) {
      case 'scaleX':
        out.scaleMulX *= val;
        break;
      case 'scaleY':
        out.scaleMulY *= val;
        break;
      case 'scaleZ':
        out.scaleMulZ *= val;
        break;
      case 'opacity':
        out.hasOpacity = true;
        out.opacity = clamp(val, 0, 1);
        break;
      case 'emissiveIntensity':
        out.hasEmissive = true;
        out.emissiveIntensity = Math.max(0, val);
        break;
      case 'stateIndex':
        out.hasStateIndex = true;
        out.stateIndex = Math.round(val);
        break;
    }
  }
  return out;
}
