/**
 * Audio-Driven Phoneme/Viseme Lip-Sync Analyzer (60Hz Multi-Band Formant Tracker)
 *
 * Pre-computes a compact, GC-free 4-channel viseme track from any decoded AudioBuffer
 * (Gemini TTS, ElevenLabs, or uploaded MP3/WAV voiceover) for natural Hindi, Sanskrit,
 * Hinglish, and English speech synchronization:
 *  - jawOpen  [0..1]: overall vocal RMS loudness with fast attack & natural release
 *  - lipRound [0..1]: low-band (150-450Hz) prominence for rounded vowels (ओ, ऊ, उ, o, u)
 *  - lipWide  [0..1]: mid-band (600-1800Hz) prominence for spread vowels (ई, ए, ऐ, e, i)
 *  - lipClose [0..1]: bilabial dip / sibilant closure (प/ब/म/स/श) for crisp mouth closure
 */

export interface LipSyncVisemeSample {
  jawOpen: number;
  lipRound: number;
  lipWide: number;
  lipClose: number;
  energy: number;
}

export interface LipSyncVisemeTrack {
  sampleHz: number;
  durationSec: number;
  leadInSec: number;
  jawOpen: Float32Array;
  lipRound: Float32Array;
  lipWide: Float32Array;
  lipClose: Float32Array;
  energy: Float32Array;
}

const ZERO_SAMPLE: LipSyncVisemeSample = {
  jawOpen: 0,
  lipRound: 0,
  lipWide: 0,
  lipClose: 0,
  energy: 0,
};

export type RmsMouthState = 'closed' | 'slight' | 'medium' | 'wide';

/**
 * Computes a lightweight, offline-safe normalized RMS amplitude envelope (`Float32Array`, `0..1`)
 * at `sampleHz` (default 60fps) from any decoded `AudioBuffer` or compatible PCM buffer object.
 */
export function computeRmsAmplitudeEnvelope(
  audioBuffer: Pick<AudioBuffer, 'sampleRate' | 'length' | 'duration' | 'getChannelData'> | null | undefined,
  sampleHz = 60,
): Float32Array {
  if (!audioBuffer || audioBuffer.length === 0 || audioBuffer.duration <= 0) {
    return new Float32Array(0);
  }
  const sr = Math.max(1, audioBuffer.sampleRate);
  const hz = Math.max(1, sampleHz);
  const ch0 = audioBuffer.getChannelData(0);
  const totalSamples = ch0.length;
  const samplesPerBin = Math.max(1, Math.floor(sr / hz));
  const totalBins = Math.max(1, Math.ceil(totalSamples / samplesPerBin));
  const rawRms = new Float32Array(totalBins);
  const stride = sr >= 40000 ? 2 : 1;
  let peakRms = 1e-4;

  for (let b = 0; b < totalBins; b++) {
    const start = b * samplesPerBin;
    const end = Math.min(totalSamples, start + samplesPerBin);
    let sumSq = 0;
    let used = 0;
    for (let i = start; i < end; i += stride) {
      const x = ch0[i] || 0;
      sumSq += x * x;
      used++;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, used));
    rawRms[b] = rms;
    if (rms > peakRms) peakRms = rms;
  }

  const out = new Float32Array(totalBins);
  const normPeak = Math.max(1e-4, peakRms);
  let prev = 0;
  for (let b = 0; b < totalBins; b++) {
    const norm = Math.min(1, rawRms[b] / normPeak);
    const smoothed = norm < 0.06 ? norm * 0.45 : norm;
    prev += (smoothed - prev) * (smoothed > prev ? 0.52 : 0.28);
    out[b] = prev < 0.005 ? 0 : Math.min(1, prev);
  }
  return out;
}

/**
 * Classifies a normalized `0..1` RMS loudness sample into discrete mouth openness states:
 * closed (`< 0.06`), slight (`0.06..0.28`), medium (`0.28..0.62`), and wide (`>= 0.62`).
 */
export function classifyRmsMouthOpenness(rms: number): { state: RmsMouthState; openness: number } {
  const v = Number.isFinite(rms) ? Math.max(0, Math.min(1, rms)) : 0;
  if (v < 0.06) return { state: 'closed', openness: 0 };
  if (v < 0.28) {
    const frac = (v - 0.06) / 0.22;
    return { state: 'slight', openness: Number((0.16 + frac * 0.2).toFixed(4)) };
  }
  if (v < 0.62) {
    const frac = (v - 0.28) / 0.34;
    return { state: 'medium', openness: Number((0.36 + frac * 0.32).toFixed(4)) };
  }
  const frac = (v - 0.62) / 0.38;
  return { state: 'wide', openness: Number((0.68 + frac * 0.32).toFixed(4)) };
}

/**
 * Lightweight 1-pole IIR filter bank over mono PCM samples to separate low, mid,
 * and high vocal bands cleanly in < 12ms on mobile Chrome (zero FFT allocation overhead).
 */
export function buildLipSyncVisemeTrack(
  voiceBuffer: AudioBuffer | null,
  leadInSec = 0.25,
  sampleHz = 60,
): LipSyncVisemeTrack | null {
  if (!voiceBuffer || voiceBuffer.length === 0 || voiceBuffer.duration <= 0.1) {
    return null;
  }

  const sr = voiceBuffer.sampleRate;
  const ch0 = voiceBuffer.getChannelData(0);
  const totalSamples = ch0.length;
  const samplesPerBin = Math.max(1, Math.floor(sr / sampleHz));
  const totalBins = Math.max(1, Math.ceil(totalSamples / samplesPerBin));

  const rawRms = new Float32Array(totalBins);
  const rawLow = new Float32Array(totalBins);
  const rawMid = new Float32Array(totalBins);
  const rawHigh = new Float32Array(totalBins);

  // 1-pole low-pass coefficients for ~420Hz and ~1850Hz cutoffs
  const lpLowAlpha = 1 - Math.exp((-2 * Math.PI * 420) / Math.max(8000, sr));
  const lpMidAlpha = 1 - Math.exp((-2 * Math.PI * 1850) / Math.max(8000, sr));

  let lpLow = 0;
  let lpMid = 0;
  let peakRms = 0.002;

  for (let b = 0; b < totalBins; b++) {
    const start = b * samplesPerBin;
    const end = Math.min(totalSamples, start + samplesPerBin);
    const count = Math.max(1, end - start);

    let sumSq = 0;
    let sumLowSq = 0;
    let sumMidSq = 0;
    let sumHighSq = 0;

    // Stride 2 on high sample rates (>= 44.1kHz) to keep mobile analysis instantaneous
    const stride = sr >= 40000 ? 2 : 1;
    let used = 0;

    for (let i = start; i < end; i += stride) {
      const x = ch0[i] || 0;
      lpLow += lpLowAlpha * (x - lpLow);
      lpMid += lpMidAlpha * (x - lpMid);

      const lowBand = lpLow;
      const midBand = lpMid - lpLow;
      const highBand = x - lpMid;

      sumSq += x * x;
      sumLowSq += lowBand * lowBand;
      sumMidSq += midBand * midBand;
      sumHighSq += highBand * highBand;
      used += 1;
    }

    const inv = 1 / Math.max(1, used || count);
    const rms = Math.sqrt(sumSq * inv);
    rawRms[b] = rms;
    rawLow[b] = Math.sqrt(sumLowSq * inv);
    rawMid[b] = Math.sqrt(sumMidSq * inv);
    rawHigh[b] = Math.sqrt(sumHighSq * inv);

    if (rms > peakRms) peakRms = rms;
  }

  const jawOpen = new Float32Array(totalBins);
  const lipRound = new Float32Array(totalBins);
  const lipWide = new Float32Array(totalBins);
  const lipClose = new Float32Array(totalBins);
  const energy = new Float32Array(totalBins);

  const normPeak = Math.max(0.05, peakRms * 0.82);
  let prevJaw = 0;
  let prevRound = 0;
  let prevWide = 0;
  let prevClose = 0;
  let prevEnergy = 0;

  for (let b = 0; b < totalBins; b++) {
    const eRaw = Math.min(1, rawRms[b] / normPeak);
    // Speech noise gate so breaths/silence (RMS < 0.06) keep lips closed
    const speechActive = eRaw >= 0.06 ? (eRaw - 0.06) / 0.94 : 0;

    const bandSum = rawLow[b] + rawMid[b] + rawHigh[b] + 1e-6;
    const lowShare = rawLow[b] / bandSum;
    const midShare = rawMid[b] / bandSum;
    const highShare = rawHigh[b] / bandSum;

    // Bilabial / consonant valley detector: sharp drop while surrounded by speech
    const prevR = b > 0 ? rawRms[b - 1] / normPeak : 0;
    const nextR = b + 1 < totalBins ? rawRms[b + 1] / normPeak : 0;
    const dipValley = prevR > 0.16 && nextR > 0.16 && eRaw < 0.14 ? 0.85 : 0;

    const targetJaw = Math.min(1, Math.pow(speechActive, 0.78) * (1 - highShare * 0.45));
    const targetRound = Math.min(1, speechActive * Math.max(0, (lowShare - 0.34) * 2.4));
    const targetWide = Math.min(1, speechActive * Math.max(0, (midShare - 0.24) * 2.2));
    const targetClose = Math.min(
      1,
      Math.max(dipValley, speechActive * Math.max(0, (highShare - 0.32) * 2.1)),
    );

    // Asymmetric envelope smoothing (fast mouth open, natural damped close)
    prevJaw += (targetJaw - prevJaw) * (targetJaw > prevJaw ? 0.48 : 0.24);
    prevRound += (targetRound - prevRound) * (targetRound > prevRound ? 0.38 : 0.2);
    prevWide += (targetWide - prevWide) * (targetWide > prevWide ? 0.4 : 0.22);
    prevClose += (targetClose - prevClose) * (targetClose > prevClose ? 0.55 : 0.26);
    prevEnergy += (eRaw - prevEnergy) * (eRaw > prevEnergy ? 0.4 : 0.18);

    jawOpen[b] = prevJaw;
    lipRound[b] = prevRound;
    lipWide[b] = prevWide;
    lipClose[b] = prevClose;
    energy[b] = prevEnergy;
  }

  return {
    sampleHz,
    durationSec: voiceBuffer.duration,
    leadInSec: Math.max(0, leadInSec),
    jawOpen,
    lipRound,
    lipWide,
    lipClose,
    energy,
  };
}

/**
 * Samples the 4-channel viseme track at an exact video timeline timestamp (seconds).
 * Writes into an optional pre-allocated output object to keep the 60fps loop GC-free.
 */
export function sampleLipSyncVisemeAtTime(
  track: LipSyncVisemeTrack | null | undefined,
  timeSec: number,
  out?: LipSyncVisemeSample,
): LipSyncVisemeSample {
  const target = out || { ...ZERO_SAMPLE };
  if (!track || track.jawOpen.length === 0) {
    target.jawOpen = 0;
    target.lipRound = 0;
    target.lipWide = 0;
    target.lipClose = 0;
    target.energy = 0;
    return target;
  }

  const voiceT = timeSec - track.leadInSec;
  if (voiceT < 0 || voiceT > track.durationSec + 0.05) {
    target.jawOpen = 0;
    target.lipRound = 0;
    target.lipWide = 0;
    target.lipClose = 0;
    target.energy = 0;
    return target;
  }

  const pos = voiceT * track.sampleHz;
  const idx0 = Math.max(0, Math.min(track.jawOpen.length - 1, Math.floor(pos)));
  const idx1 = Math.min(track.jawOpen.length - 1, idx0 + 1);
  const frac = Math.max(0, Math.min(1, pos - idx0));

  target.jawOpen = track.jawOpen[idx0] * (1 - frac) + track.jawOpen[idx1] * frac;
  target.lipRound = track.lipRound[idx0] * (1 - frac) + track.lipRound[idx1] * frac;
  target.lipWide = track.lipWide[idx0] * (1 - frac) + track.lipWide[idx1] * frac;
  target.lipClose = track.lipClose[idx0] * (1 - frac) + track.lipClose[idx1] * frac;
  target.energy = track.energy[idx0] * (1 - frac) + track.energy[idx1] * frac;
  return target;
}

/**
 * Fallback procedural speech viseme synthesizer used ONLY in interactive idle preview
 * (when user hasn't generated voice audio yet) so the 3D narrator preview still looks alive.
 * During Silent Mode export (`hasVoiceAudio === false`), lip-sync stays gently closed/serene.
 */
export function synthesizePreviewViseme(
  timeSec: number,
  hasVoiceAudio: boolean,
  audioPulse: number,
  out?: LipSyncVisemeSample,
): LipSyncVisemeSample {
  const target = out || { ...ZERO_SAMPLE };
  if (!hasVoiceAudio && audioPulse <= 0.02) {
    target.jawOpen = 0.03;
    target.lipRound = 0;
    target.lipWide = 0.06;
    target.lipClose = 0.2;
    target.energy = 0;
    return target;
  }
  const syl = Math.max(0, Math.sin(timeSec * 12.5) * 0.6 + Math.sin(timeSec * 7.3) * 0.4);
  const env = Math.max(audioPulse, syl * 0.48);
  target.jawOpen = Math.min(0.85, env * 0.85);
  target.lipRound = Math.max(0, Math.sin(timeSec * 4.1)) * env * 0.55;
  target.lipWide = Math.max(0, Math.cos(timeSec * 5.2)) * env * 0.5;
  target.lipClose = env < 0.14 ? 0.65 : 0;
  target.energy = env;
  return target;
}

export type PhoneticVisemeCode = 'rest' | 'aa' | 'ee' | 'oo' | 'fv' | 'mbp';

/**
 * Universal Devanagari + Latin phonetic spoken-duration weight for a single word token.
 * Prevents multi-matra / conjunct Hindi words from over-counting raw codepoints and properly
 * weights long vowels, syllable clusters, and punctuation pauses.
 */
export function estimatePhoneticWordWeight(word: string): number {
  const trimmed = String(word || '').trim();
  if (!trimmed) return 2.2;
  const normalized = trimmed.normalize('NFC');
  const core = normalized.replace(/[।.,!?;:'"()[\]{}\-–—]/g, '');

  let weight = 0;
  let latinBuf = '';

  const flushLatin = () => {
    if (!latinBuf) return;
    const lower = latinBuf.toLowerCase();
    const vowelClusters = (lower.match(/[aeiouy]+/g) || []).length;
    const syllables = Math.max(1, vowelClusters);
    // Blend syllable count with letter count so acronyms & consonant clusters stay well-paced
    weight += syllables * 1.45 + lower.length * 0.48;
    latinBuf = '';
  };

  for (let i = 0; i < core.length; i++) {
    const ch = core[i];
    const code = ch.charCodeAt(0);
    if (code >= 0x0900 && code <= 0x097f) {
      flushLatin();
      if (ch === '\u094d') {
        // Halant / virama joins consonant cluster -> slight reduction instead of extra syllable
        weight -= 0.36;
      } else if (/[\u093e\u0940\u0942\u0947\u0948\u094b\u094c]/.test(ch)) {
        // Long Devanagari vowel matras (ा ी ू े ै ो ौ)
        weight += 0.58;
      } else if (/[\u093f\u0941\u0943\u0901-\u0903\u093c]/.test(ch)) {
        // Short matras, anusvara, chandrabindu, nukta
        weight += 0.28;
      } else if (/[\u0905-\u0914]/.test(ch)) {
        // Independent vowels (अ..औ)
        weight += 1.24;
      } else if (/[\u0966-\u096f]/.test(ch)) {
        // Devanagari numerals
        weight += 1.35;
      } else {
        // Consonants carry an inherent 'a' syllable
        weight += 1.08;
      }
    } else if (/[0-9]/.test(ch)) {
      flushLatin();
      weight += 1.35;
    } else if (/[A-Za-z]/.test(ch)) {
      latinBuf += ch;
    } else {
      flushLatin();
      weight += 0.85;
    }
  }
  flushLatin();

  const pauseWeight =
    /[।.!?؟]$/.test(normalized)
      ? 4.4
      : /[,;:،、]$/.test(normalized)
        ? 2.2
        : /[—–-]$/.test(normalized)
          ? 1.4
          : 0;

  return Math.max(2.2, weight + pauseWeight);
}

/**
 * Maps a Devanagari / Hinglish / English word at normalized word progress (0..1)
 * to its phonetic mouth viseme (`aa`, `ee`, `oo`, `fv`, `mbp`, `rest`) and smooth jaw openness.
 */
export function inferPhoneticVisemeForWord(
  word: string,
  wordProgress01: number,
): { viseme: PhoneticVisemeCode; openness: number } {
  const cleaned = String(word || '')
    .normalize('NFC')
    .replace(/[।.,!?;:'"()[\]{}\-–—\s]/g, '');
  if (!cleaned || wordProgress01 <= 0.02 || wordProgress01 >= 0.98) {
    return { viseme: 'rest', openness: 0 };
  }

  // Extract a compact phonetic viseme sequence across the word
  const seq: PhoneticVisemeCode[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const lower = ch.toLowerCase();
    // Skip silent combining virama/nukta
    if (ch === '\u094d' || ch === '\u093c') continue;
    // Rounded vowels: उ ऊ ओ औ ु ू ो ौ / o u w
    if (/[उऊओऔ\u0941\u0942\u094b\u094c]/.test(ch) || lower === 'o' || lower === 'u' || lower === 'w') {
      seq.push('oo');
    // Spread vowels: इ ई ए ऐ ि ी े ै / e i y
    } else if (/[इईएऐ\u093f\u0940\u0947\u0948]/.test(ch) || lower === 'e' || lower === 'i' || lower === 'y') {
      seq.push('ee');
    // Open vowels: अ आ ा / a
    } else if (/[अआ\u093e]/.test(ch) || lower === 'a') {
      seq.push('aa');
    // Bilabials: प फ ब भ म / p b m
    } else if (/[पबभम]/.test(ch) || lower === 'p' || lower === 'b' || lower === 'm') {
      seq.push('mbp');
    // Labiodental / sibilant fricatives: फ व स श ष / f v s z
    } else if (/[फवसशष]/.test(ch) || lower === 'f' || lower === 'v' || lower === 's' || lower === 'z') {
      seq.push('fv');
    } else if (/[\u0915-\u0939]/.test(ch)) {
      // Devanagari consonant with inherent schwa unless followed by explicit vowel matra or halant
      const next = cleaned[i + 1] || '';
      if (!/[\u093e-\u094d]/.test(next)) {
        seq.push('aa');
      }
    }
  }

  if (seq.length === 0) {
    const env = Math.sin(wordProgress01 * Math.PI);
    return { viseme: env > 0.35 ? 'aa' : 'rest', openness: Math.max(0, Math.min(0.75, env * 0.72)) };
  }

  const pos = Math.max(0, Math.min(seq.length - 0.001, wordProgress01 * seq.length));
  const idx = Math.floor(pos);
  const localFrac = pos - idx;
  const viseme = seq[idx];
  const wordEnv = Math.sin(wordProgress01 * Math.PI);
  const sylEnv = 0.55 + 0.45 * Math.sin(localFrac * Math.PI);

  if (viseme === 'mbp') {
    // Crisp bilabial lip closure dip in the middle of the phoneme
    const dip = localFrac > 0.22 && localFrac < 0.78 ? 0.04 : 0.26;
    return { viseme: 'mbp', openness: dip * wordEnv };
  }
  if (viseme === 'fv') {
    return { viseme: 'fv', openness: Math.min(0.42, 0.34 * sylEnv * wordEnv) };
  }
  if (viseme === 'oo') {
    return { viseme: 'oo', openness: Math.min(0.72, 0.62 * sylEnv * wordEnv) };
  }
  if (viseme === 'ee') {
    return { viseme: 'ee', openness: Math.min(0.68, 0.56 * sylEnv * wordEnv) };
  }
  return { viseme: 'aa', openness: Math.min(0.92, 0.84 * sylEnv * wordEnv) };
}

/**
 * Detects the exact first and last voiced timestamps inside a shot's slice of a decoded AudioBuffer
 * using an adaptive peak-relative RMS gate so karaoke words lock to actual speech start/end.
 */
export function detectVoicedWindowInAudioSlice(
  voiceBuffer: AudioBuffer | null | undefined,
  sliceStartSec: number,
  sliceEndSec: number,
): { startSec: number; endSec: number } | null {
  if (!voiceBuffer || voiceBuffer.length === 0 || sliceEndSec <= sliceStartSec + 0.15) {
    return null;
  }
  const sr = voiceBuffer.sampleRate;
  const ch0 = voiceBuffer.getChannelData(0);
  const sIdx = Math.max(0, Math.floor(sliceStartSec * sr));
  const eIdx = Math.min(ch0.length, Math.ceil(sliceEndSec * sr));
  if (eIdx - sIdx < Math.round(sr * 0.12)) return null;

  const winSamples = Math.max(64, Math.round(sr * 0.015)); // 15ms frames
  const totalWins = Math.floor((eIdx - sIdx) / winSamples);
  if (totalWins < 4) return null;

  const rmsArr = new Float32Array(totalWins);
  let peakRms = 0;
  for (let w = 0; w < totalWins; w++) {
    const start = sIdx + w * winSamples;
    const end = Math.min(eIdx, start + winSamples);
    let sumSq = 0;
    const stride = sr >= 40000 ? 2 : 1;
    let cnt = 0;
    for (let i = start; i < end; i += stride) {
      const v = ch0[i] || 0;
      sumSq += v * v;
      cnt += 1;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, cnt));
    rmsArr[w] = rms;
    if (rms > peakRms) peakRms = rms;
  }
  if (peakRms < 0.008) return null;

  const thresh = Math.max(0.005, Math.min(0.018, peakRms * 0.065));
  let firstW = 0;
  while (firstW < totalWins && rmsArr[firstW] < thresh) firstW++;
  let lastW = totalWins - 1;
  while (lastW > firstW && rmsArr[lastW] < thresh) lastW--;
  if (lastW - firstW < 2) return null;

  const winDur = winSamples / sr;
  const voicedStart = Math.max(sliceStartSec, sliceStartSec + firstW * winDur - 0.025);
  const voicedEnd = Math.min(sliceEndSec, sliceStartSec + (lastW + 1) * winDur + 0.04);
  if (voicedEnd - voicedStart < 0.15) return null;
  return { startSec: voicedStart, endSec: voicedEnd };
}
