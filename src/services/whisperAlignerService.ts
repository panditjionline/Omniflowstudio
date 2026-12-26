import type { TimedWordToken } from './motionThemes';

export interface WhisperAlignedWord {
  word: string;
  startSec: number;
  endSec: number;
  confidence?: number;
}

export interface WhisperWasmAdapterInput {
  pcmMono16k: Float32Array;
  sampleRate: 16000;
  durationSec: number;
  language?: string;
  textHint: string;
  signal?: AbortSignal;
}

export type WhisperWasmAdapter = (
  input: WhisperWasmAdapterInput,
) => Promise<WhisperAlignedWord[] | null>;

export interface WhisperAlignShotInput {
  index: number;
  startSec: number;
  endSec: number;
  captionText: string;
  narrationText?: string;
}

export interface WhisperAlignmentResult {
  engineUsed: 'whisper_wasm' | 'phonetic_fallback';
  fallbackReason?: string;
  shotWords: Map<number, TimedWordToken[]>;
  detectedWordsCount: number;
}

export interface WhisperMemoryCheckEnv {
  userAgent?: string;
  deviceMemory?: number;
  isLowMemory?: boolean;
}

declare global {
  interface Window {
    __OMNIFLOW_WHISPER_ALIGN__?: WhisperWasmAdapter;
  }
}

function isNonSpokenToken(token: string): boolean {
  const trimmed = (token || '').trim();
  if (!trimmed || /^\[\s*\]$/.test(trimmed) || /^\(\s*\)$/.test(trimmed)) return true;
  return trimmed.replace(/[^\p{L}\p{N}]+/gu, '').length === 0;
}

function normalizeMatchToken(token: string): string {
  return (token || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/**
 * Linear mono downsampler/resampler into standard Whisper 16 kHz Float32 PCM.
 */
export function resampleAudioToMono16k(
  samples: Float32Array,
  sourceRate: number,
): Float32Array {
  if (!samples || samples.length === 0) return new Float32Array(0);
  const safeSrcRate = Number.isFinite(sourceRate) && sourceRate > 0 ? sourceRate : 16_000;
  if (Math.abs(safeSrcRate - 16_000) < 10) {
    return new Float32Array(samples);
  }
  const targetRate = 16_000;
  const targetLength = Math.max(1, Math.round((samples.length * targetRate) / safeSrcRate));
  const out = new Float32Array(targetLength);
  const ratio = (samples.length - 1) / Math.max(1, targetLength - 1);
  for (let i = 0; i < targetLength; i++) {
    const pos = i * ratio;
    const lo = Math.floor(pos);
    const hi = Math.min(samples.length - 1, lo + 1);
    const frac = pos - lo;
    out[i] = samples[lo] * (1 - frac) + samples[hi] * frac;
  }
  return out;
}

/**
 * Maps Whisper word-level timestamps `[startSec, endSec]` cleanly onto a single shot's
 * normalized `TimedWordToken[]` (`0..1`), interpolating any unmatched punctuation or words
 * monotonically between adjacent Whisper anchors.
 */
export function mapWhisperWordsToShotTokens(params: {
  whisperWords: WhisperAlignedWord[];
  captionText: string;
  shotStartSec: number;
  shotEndSec: number;
}): TimedWordToken[] | null {
  const { whisperWords, captionText, shotStartSec, shotEndSec } = params;
  const captionWords = (captionText || '')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^\[\s*\]$/.test(w));
  if (captionWords.length === 0) return null;

  const shotDur = Math.max(0.1, shotEndSec - shotStartSec);
  const windowWords = (whisperWords || []).filter(
    (w) =>
      w &&
      typeof w.word === 'string' &&
      Number.isFinite(w.startSec) &&
      Number.isFinite(w.endSec) &&
      w.endSec >= shotStartSec - 0.25 &&
      w.startSec <= shotEndSec + 0.25,
  );
  if (windowWords.length === 0) return null;

  const clampNorm = (sec: number): number =>
    Math.max(0, Math.min(1, Number(((sec - shotStartSec) / shotDur).toFixed(5))));

  const winNorm = windowWords.map((w) => normalizeMatchToken(w.word));
  const anchors: Array<{ capIdx: number; startNorm: number; endNorm: number }> = [];
  let winCursor = 0;

  for (let ci = 0; ci < captionWords.length; ci++) {
    const rawW = captionWords[ci];
    if (isNonSpokenToken(rawW)) continue;
    const capNorm = normalizeMatchToken(rawW);
    if (!capNorm) continue;

    for (let wi = winCursor; wi < windowWords.length; wi++) {
      const wn = winNorm[wi];
      if (
        wn === capNorm ||
        (capNorm.length >= 4 && wn.length >= 4 && (wn.startsWith(capNorm) || capNorm.startsWith(wn)))
      ) {
        const sN = clampNorm(windowWords[wi].startSec);
        const eN = Math.max(sN + 0.01, clampNorm(windowWords[wi].endSec));
        anchors.push({ capIdx: ci, startNorm: sN, endNorm: Math.min(1, eN) });
        winCursor = wi + 1;
        break;
      }
    }
  }

  // Require enough matched Whisper anchors (or positional mapping when count matches closely)
  const spokenCount = captionWords.filter((w) => !isNonSpokenToken(w)).length;
  if (anchors.length === 0) {
    if (windowWords.length >= Math.max(2, Math.floor(spokenCount * 0.6))) {
      // Proportional Whisper timestamp projection fallback when script uses transliterated spelling
      let wi = 0;
      return captionWords.map((w, ci) => {
        if (isNonSpokenToken(w)) {
          const prevEnd = clampNorm(windowWords[Math.min(windowWords.length - 1, wi)].startSec);
          return { text: w, startNorm: prevEnd, endNorm: prevEnd };
        }
        const mappedIdx = Math.min(
          windowWords.length - 1,
          Math.floor((ci / Math.max(1, captionWords.length)) * windowWords.length),
        );
        wi = mappedIdx;
        const ww = windowWords[mappedIdx];
        const sN = clampNorm(ww.startSec);
        const eN = Math.min(1, Math.max(sN + 0.01, clampNorm(ww.endSec)));
        return { text: w, startNorm: sN, endNorm: eN };
      });
    }
    return null;
  }

  const out: TimedWordToken[] = new Array(captionWords.length);
  for (const a of anchors) {
    out[a.capIdx] = {
      text: captionWords[a.capIdx],
      startNorm: a.startNorm,
      endNorm: a.endNorm,
    };
  }

  // Interpolate unmatched words linearly between adjacent Whisper anchors
  let lastNorm = 0;
  for (let i = 0; i < captionWords.length; i++) {
    if (out[i]) {
      if (out[i].startNorm < lastNorm) {
        out[i].startNorm = lastNorm;
        out[i].endNorm = Math.max(out[i].startNorm, out[i].endNorm);
      }
      lastNorm = out[i].endNorm;
      continue;
    }

    if (isNonSpokenToken(captionWords[i])) {
      out[i] = { text: captionWords[i], startNorm: lastNorm, endNorm: lastNorm };
      continue;
    }

    // Find next anchored index
    let nextAnchorIdx = -1;
    for (let j = i + 1; j < captionWords.length; j++) {
      if (out[j]) {
        nextAnchorIdx = j;
        break;
      }
    }
    const targetEnd = nextAnchorIdx >= 0 ? out[nextAnchorIdx].startNorm : 1.0;
    const spanEndIdx = nextAnchorIdx >= 0 ? nextAnchorIdx : captionWords.length;
    const remainingSlots = Math.max(1, spanEndIdx - i);
    const slice = Math.max(0.005, (Math.max(lastNorm, targetEnd) - lastNorm) / remainingSlots);
    const sN = Number(lastNorm.toFixed(5));
    const eN = Number(Math.min(1, sN + slice).toFixed(5));
    out[i] = { text: captionWords[i], startNorm: sN, endNorm: eN };
    lastNorm = eN;
  }

  return out;
}

export function shouldSkipWhisperWasmOnLowMemory(env?: WhisperMemoryCheckEnv): {
  skip: boolean;
  reason?: string;
} {
  if (env?.isLowMemory) {
    return { skip: true, reason: 'mobile_low_memory_guard' };
  }
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : null;
  const ua = env?.userAgent ?? nav?.userAgent ?? '';
  const mem = env && 'deviceMemory' in env ? env.deviceMemory : nav?.deviceMemory;
  if (typeof mem === 'number' && Number.isFinite(mem) && mem <= 2) {
    return { skip: true, reason: 'mobile_low_memory_guard' };
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return { skip: true, reason: 'mobile_low_memory_guard' };
  }
  return { skip: false };
}

/**
 * Optional client-side Whisper WASM word-level caption alignment with automatic
 * graceful fallback to OmniFlow's phonetic word aligner whenever WASM, model weights,
 * timeouts, or mobile low-memory devices prevent real-time WASM inference.
 */
export async function alignTimelineAudioWithWhisperWasm(params: {
  audioBuffer: AudioBuffer | null;
  shots: WhisperAlignShotInput[];
  language?: string;
  leadInSec?: number;
  adapter?: WhisperWasmAdapter;
  forceEnableOnLowMemory?: boolean;
  timeoutMs?: number;
  memoryEnv?: WhisperMemoryCheckEnv;
  signal?: AbortSignal;
}): Promise<WhisperAlignmentResult> {
  const emptyFallback = (reason: string): WhisperAlignmentResult => ({
    engineUsed: 'phonetic_fallback',
    fallbackReason: reason,
    shotWords: new Map(),
    detectedWordsCount: 0,
  });

  const { audioBuffer, shots, language, leadInSec = 0, forceEnableOnLowMemory = false, timeoutMs = 6000, memoryEnv, signal } = params;

  if (!audioBuffer || audioBuffer.length === 0 || !Number.isFinite(audioBuffer.duration) || audioBuffer.duration < 0.2) {
    return emptyFallback('no_audio_buffer');
  }
  if (!Array.isArray(shots) || shots.length === 0) {
    return emptyFallback('no_shots');
  }
  if (!forceEnableOnLowMemory) {
    const memCheck = shouldSkipWhisperWasmOnLowMemory(memoryEnv);
    if (memCheck.skip) {
      return emptyFallback(memCheck.reason || 'mobile_low_memory_guard');
    }
  }
  if (typeof WebAssembly !== 'object') {
    return emptyFallback('wasm_unavailable');
  }

  const globalHook =
    typeof window !== 'undefined' ? window.__OMNIFLOW_WHISPER_ALIGN__ : undefined;
  const activeAdapter = params.adapter ?? globalHook;
  if (typeof activeAdapter !== 'function') {
    return emptyFallback('whisper_wasm_model_unloaded');
  }

  try {
    const monoSrc = audioBuffer.getChannelData(0);
    const pcmMono16k = resampleAudioToMono16k(monoSrc, audioBuffer.sampleRate);
    const textHint = shots
      .map((s) => (s.captionText || s.narrationText || '').trim())
      .filter(Boolean)
      .join(' ');

    const alignedPromise = activeAdapter({
      pcmMono16k,
      sampleRate: 16000,
      durationSec: audioBuffer.duration,
      language,
      textHint,
      signal,
    });

    const timeoutPromise = new Promise<null>((resolve) => {
      const id = setTimeout(() => resolve(null), Math.max(250, timeoutMs));
      if (typeof (id as unknown as { unref?: () => void }).unref === 'function') {
        (id as unknown as { unref: () => void }).unref();
      }
    });

    const alignedWords = await Promise.race([alignedPromise, timeoutPromise]);
    if (!Array.isArray(alignedWords) || alignedWords.length === 0) {
      return emptyFallback('whisper_empty_or_timeout');
    }

    // Shift Whisper audio-relative word timestamps into timeline seconds via leadInSec
    const shiftedWords: WhisperAlignedWord[] = alignedWords.map((w) => ({
      ...w,
      startSec: w.startSec + leadInSec,
      endSec: Math.max(w.startSec + leadInSec + 0.02, w.endSec + leadInSec),
    }));

    const shotWords = new Map<number, TimedWordToken[]>();
    for (const sc of shots) {
      const mapped = mapWhisperWordsToShotTokens({
        whisperWords: shiftedWords,
        captionText: sc.captionText,
        shotStartSec: sc.startSec,
        shotEndSec: sc.endSec,
      });
      if (mapped && mapped.length > 0) {
        shotWords.set(sc.index, mapped);
      }
    }

    if (shotWords.size === 0) {
      return emptyFallback('whisper_shot_mapping_empty');
    }

    return {
      engineUsed: 'whisper_wasm',
      shotWords,
      detectedWordsCount: alignedWords.length,
    };
  } catch {
    return emptyFallback('whisper_runtime_error');
  }
}

/**
 * Energy-Valley Caption-Audio Snapper (0.0ms/frame during render — runs once at audio decode time).
 * Anchors phonetic_fallback inter-word transitions to real spoken silence/dip valleys
 * extracted from `lipSyncVisemeTrack.energy` (`Float32Array`) without loading Whisper WASM.
 */
export function snapWordsToEnergyValleys(params: {
  words: TimedWordToken[];
  energy: Float32Array;
  sampleHz: number;
  leadInSec?: number;
  shotStartSec: number;
  shotEndSec: number;
  maxShiftNorm?: number;
}): TimedWordToken[] {
  const {
    words,
    energy,
    sampleHz,
    leadInSec = 0,
    shotStartSec,
    shotEndSec,
    maxShiftNorm = 0.09,
  } = params;
  if (!Array.isArray(words) || words.length <= 1 || !energy || energy.length < 4 || sampleHz <= 0) {
    return words;
  }
  const shotDur = shotEndSec - shotStartSec;
  if (!Number.isFinite(shotDur) || shotDur < 0.25) {
    return words;
  }

  const binStart = Math.max(0, Math.floor((shotStartSec - leadInSec) * sampleHz));
  const binEnd = Math.min(energy.length - 1, Math.ceil((shotEndSec - leadInSec) * sampleHz));
  const spanBins = binEnd - binStart;
  if (spanBins < 6) {
    return words;
  }

  // Compute adaptive silence/dip threshold for this shot window
  let sum = 0;
  let peak = 0;
  for (let b = binStart; b <= binEnd; b++) {
    const v = energy[b] || 0;
    sum += v;
    if (v > peak) peak = v;
  }
  if (peak < 0.04) {
    return words;
  }
  const mean = sum / (spanBins + 1);
  const valleyCap = Math.min(peak * 0.62, Math.max(0.05, mean * 0.78));

  // Collect local energy minima (real spoken word/clause dips) in normalized shot coords [0..1]
  const valleysNorm: number[] = [];
  for (let b = binStart + 1; b < binEnd; b++) {
    const cur = energy[b] || 0;
    if (cur <= valleyCap && cur <= (energy[b - 1] || 0) && cur <= (energy[b + 1] || 0)) {
      const tSec = leadInSec + b / sampleHz;
      const norm = (tSec - shotStartSec) / shotDur;
      if (norm > 0.03 && norm < 0.97) {
        if (valleysNorm.length === 0 || norm - valleysNorm[valleysNorm.length - 1] >= 0.025) {
          valleysNorm.push(norm);
        } else {
          // Keep the deeper valley if two dips sit right next to each other
          const prevNorm = valleysNorm[valleysNorm.length - 1];
          const prevBin = Math.max(
            binStart,
            Math.min(binEnd, Math.round((shotStartSec + prevNorm * shotDur - leadInSec) * sampleHz)),
          );
          if (cur < (energy[prevBin] || 0)) {
            valleysNorm[valleysNorm.length - 1] = norm;
          }
        }
      }
    }
  }
  if (valleysNorm.length === 0) {
    return words;
  }

  const out: TimedWordToken[] = words.map((w) => ({ ...w }));
  let minAllowed = 0;
  for (let i = 0; i < out.length - 1; i++) {
    const target = out[i].endNorm;
    let bestNorm = target;
    let bestDist = maxShiftNorm;
    for (let vi = 0; vi < valleysNorm.length; vi++) {
      const vn = valleysNorm[vi];
      if (vn <= minAllowed + 0.012 || vn >= 0.985) continue;
      const d = Math.abs(vn - target);
      if (d < bestDist) {
        bestDist = d;
        bestNorm = vn;
      }
    }
    const clampedEnd = Number(
      Math.max(minAllowed + 0.012, Math.min(0.985, bestNorm)).toFixed(5),
    );
    out[i].endNorm = clampedEnd;
    out[i + 1].startNorm = clampedEnd;
    if (out[i + 1].endNorm < clampedEnd + 0.01) {
      out[i + 1].endNorm = Number(Math.min(1, clampedEnd + 0.01).toFixed(5));
    }
    minAllowed = clampedEnd;
  }
  out[out.length - 1].endNorm = Math.max(out[out.length - 1].startNorm, Math.min(1, out[out.length - 1].endNorm));
  return out;
}
