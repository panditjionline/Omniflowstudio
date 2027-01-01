import { VisualPresetId } from '../data/creatorPresets';
import { computeScaledSpeechEndSec } from './exportPipelineHelpers';

export type ProceduralBgmMood =
  | 'vedic_tanpura'
  | 'tech_cyber'
  | 'cinematic_rise'
  | 'corporate_news'
  | 'mystery_suspense';

export type BgmMode = 'none' | 'auto_match' | ProceduralBgmMood | 'upload_bgm';

export interface BgmMoodOptionMeta {
  id: BgmMode;
  label: string;
  shortLabel: string;
  hint: string;
}

export const BGM_MOOD_OPTIONS: readonly BgmMoodOptionMeta[] = [
  {
    id: 'none',
    label: 'No BGM (Voice Only)',
    shortLabel: 'No BGM (Voice Only)',
    hint: 'Pure crisp narration only — zero background music',
  },
  {
    id: 'auto_match',
    label: 'Auto-Match Video Mood',
    shortLabel: 'Auto-Match',
    hint: 'Automatically selects the best instrumental mood from your preset & script',
  },
  {
    id: 'vedic_tanpura',
    label: 'Vedic Tanpura & Sacred Flute',
    shortLabel: 'Vedic Tanpura',
    hint: 'Warm Tanpura drone + soft meditative chimes for Jyotish & spiritual reels',
  },
  {
    id: 'tech_cyber',
    label: 'Tech Cyber & Digital Pulse',
    shortLabel: 'Tech Cyber',
    hint: 'Clean modern low-pass synth pulse for tech, cybersecurity & AI explainers',
  },
  {
    id: 'cinematic_rise',
    label: 'Cinematic Motivation & Rise',
    shortLabel: 'Cinematic Rise',
    hint: 'Deep warm string pads with gentle uplifting harmonic progression',
  },
  {
    id: 'corporate_news',
    label: 'Corporate News & Finance',
    shortLabel: 'Corporate News',
    hint: 'Clean minimal soft electric keys for facts, business & finance breakdowns',
  },
  {
    id: 'mystery_suspense',
    label: 'Mystery & Suspense Ambient',
    shortLabel: 'Mystery Pad',
    hint: 'Deep atmospheric sub-pad with subtle harmonic tension for history & stories',
  },
  {
    id: 'upload_bgm',
    label: 'Upload Custom MP3 / WAV',
    shortLabel: 'Upload BGM',
    hint: 'Looped & auto-ducked cleanly behind your narration',
  },
] as const;

export function resolveEffectiveBgmMood(
  requested: BgmMode,
  visualPreset: VisualPresetId,
  narrationText = '',
): ProceduralBgmMood | null {
  if (requested === 'none' || requested === 'upload_bgm') return null;
  if (requested !== 'auto_match') return requested;

  const lower = narrationText.toLowerCase();
  if (
    visualPreset === 'vedic_astrology' ||
    /(कुंडली|ग्रह|शनि|मंगल|विवाह|ज्योतिष|मंत्र|उपाय|पंचांग|राशि|kundali|vedic|jyotish|mantra|temple)/.test(
      lower,
    )
  ) {
    return 'vedic_tanpura';
  }
  if (
    /(cyber|hack|ai|tech|smartphone|browser|encrypt|code|app|software|सुरक्षा|साइबर|स्मार्टफोन|टेक)/.test(
      lower,
    )
  ) {
    return 'tech_cyber';
  }
  if (
    visualPreset === 'finance_facts' ||
    visualPreset === 'educational' ||
    /(bank|money|stock|invest|tax|business|fact|finance|बैंक|पैसा|निवेश|बिजनेस|फैक्ट)/.test(lower)
  ) {
    return 'corporate_news';
  }
  if (
    visualPreset === 'storytelling' ||
    /(mystery|secret|history|hidden|ancient|dark|रहस्य|इतिहास|कहानी|राज|असली सच)/.test(lower)
  ) {
    return 'mystery_suspense';
  }
  return 'cinematic_rise';
}

export interface ShotBgmMoodTimingSpan {
  startSec: number;
  endSec: number;
  audioMood?: string;
}

export interface ResolvedProceduralMoodSpan {
  startSec: number;
  endSec: number;
  mood: ProceduralBgmMood | null;
}

/**
 * Maps a v4.4 shot `audioMood` token (e.g. `epic_war`, `serene_flute`, `tense_mystery`, `triumphant`)
 * or direct `ProceduralBgmMood` name into a concrete procedural BGM mood, falling back cleanly.
 */
export function resolveShotProceduralBgmMood(
  rawAudioMood: string | undefined,
  fallbackMood: ProceduralBgmMood | null,
): ProceduralBgmMood | null {
  const norm = String(rawAudioMood || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!norm || norm === 'auto' || norm === 'auto_match') {
    return fallbackMood;
  }
  if (norm === 'none' || norm === 'silent' || norm === 'off') {
    return null;
  }
  if (
    norm === 'vedic_tanpura' ||
    norm === 'serene_flute' ||
    norm === 'flute' ||
    norm === 'meditative' ||
    norm === 'devotional' ||
    norm === 'peaceful' ||
    norm === 'calm'
  ) {
    return 'vedic_tanpura';
  }
  if (norm === 'tech_cyber' || norm === 'cyber' || norm === 'digital' || norm === 'modern') {
    return 'tech_cyber';
  }
  if (
    norm === 'cinematic_rise' ||
    norm === 'epic_war' ||
    norm === 'triumphant' ||
    norm === 'heroic' ||
    norm === 'dramatic' ||
    norm === 'epic' ||
    norm === 'victory'
  ) {
    return 'cinematic_rise';
  }
  if (
    norm === 'corporate_news' ||
    norm === 'corporate' ||
    norm === 'news' ||
    norm === 'finance' ||
    norm === 'educational'
  ) {
    return 'corporate_news';
  }
  if (
    norm === 'mystery_suspense' ||
    norm === 'tense_mystery' ||
    norm === 'mystery' ||
    norm === 'suspense' ||
    norm === 'tense'
  ) {
    return 'mystery_suspense';
  }
  return fallbackMood;
}

/**
 * Normalizes timed shot BGM spans across `[0, totalDurationSec]` and merges adjacent shots
 * sharing the same resolved procedural mood so audio plays seamlessly across matching shots.
 */
export function coalesceShotBgmMoodSegments(
  spans: ShotBgmMoodTimingSpan[],
  totalDurationSec: number,
  fallbackMood: ProceduralBgmMood | null,
): ResolvedProceduralMoodSpan[] {
  const safeTotal = Math.max(0.05, Number.isFinite(totalDurationSec) ? totalDurationSec : 0.05);
  if (!Array.isArray(spans) || spans.length === 0) {
    return fallbackMood ? [{ startSec: 0, endSec: safeTotal, mood: fallbackMood }] : [];
  }

  const ordered = [...spans]
    .filter((s) => Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && s.endSec > s.startSec)
    .sort((a, b) => a.startSec - b.startSec);

  if (ordered.length === 0) {
    return fallbackMood ? [{ startSec: 0, endSec: safeTotal, mood: fallbackMood }] : [];
  }

  const merged: ResolvedProceduralMoodSpan[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const raw = ordered[i];
    const startSec = i === 0 ? 0 : Math.max(0, Math.min(safeTotal, raw.startSec));
    const endSec =
      i === ordered.length - 1
        ? safeTotal
        : Math.max(startSec, Math.min(safeTotal, raw.endSec));
    if (endSec <= startSec + 0.04) continue;
    const mood = resolveShotProceduralBgmMood(raw.audioMood, fallbackMood);
    const prev = merged[merged.length - 1];
    if (prev && prev.mood === mood && startSec <= prev.endSec + 0.08) {
      prev.endSec = Math.max(prev.endSec, endSec);
    } else {
      merged.push({ startSec, endSec, mood });
    }
  }
  return merged;
}

export type StudioSfxKind =
  | 'temple_bell'
  | 'thunder'
  | 'whoosh'
  | 'sword'
  | 'wind'
  | 'sparkle'
  | 'footsteps'
  | 'pop'
  | 'vedic_bell'
  | 'cosmic_chime'
  | 'rising_tone';

export interface StudioSfxCue {
  timeSec: number;
  kind: StudioSfxKind;
  /** Optional cue span in seconds (used by continuous cues like wind & footsteps). */
  durationSec?: number;
  /** Optional relative cue volume (0.0..1.0). Explicit shot SFX defaults to 0.35; subtle auto SFX defaults to 0.14. */
  volume?: number;
}

/**
 * Extracts a compact, smoothed 60Hz normalized amplitude envelope `[0..1]` from voice audio
 * so Canvas glow rings, particles, and rim-lighting subtly breathe in sync with speech peaks.
 */
export function extractVoiceAmplitudeEnvelope(
  voiceBuffer: AudioBuffer | null,
  totalDurationSec: number,
  leadInSec: number,
  sampleRateHz = 60,
): Float32Array {
  const frameCount = Math.max(1, Math.ceil(totalDurationSec * sampleRateHz));
  const envelope = new Float32Array(frameCount);
  if (!voiceBuffer || voiceBuffer.length === 0) return envelope;

  const ch0 = voiceBuffer.getChannelData(0);
  const sr = voiceBuffer.sampleRate;
  const windowSamples = Math.max(128, Math.floor(sr / sampleRateHz));

  let maxRms = 0.001;
  const raw = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    const tSec = i / sampleRateHz - leadInSec;
    if (tSec < 0 || tSec >= voiceBuffer.duration) {
      raw[i] = 0;
      continue;
    }
    const startSample = Math.floor(tSec * sr);
    const endSample = Math.min(ch0.length, startSample + windowSamples);
    let sumSq = 0;
    for (let s = startSample; s < endSample; s++) {
      const v = ch0[s];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, endSample - startSample));
    raw[i] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  // Smooth attack/release EMA so visual pulse feels cinematic rather than jittery
  let smoothed = 0;
  for (let i = 0; i < frameCount; i++) {
    const norm = Math.min(1, raw[i] / Math.max(0.06, maxRms * 0.85));
    const alpha = norm > smoothed ? 0.35 : 0.14;
    smoothed = smoothed + (norm - smoothed) * alpha;
    envelope[i] = smoothed;
  }
  return envelope;
}

// ---------- Warm Acoustic Procedural Mood Synthesizers inside OfflineAudioContext ----------

/**
 * Generates a velvety, low-pass-warmed stereo room impulse response (~1.9s decay)
 * so procedural Santoor, Bansuri Flute, and acoustic pads bloom naturally on mobile speakers.
 */
function createWarmRoomReverbImpulse(
  offline: OfflineAudioContext,
  durationSec = 1.85,
  decayRate = 2.6,
): AudioBuffer {
  const sr = offline.sampleRate;
  const len = Math.max(1, Math.floor(sr * durationSec));
  const impulse = offline.createBuffer(2, len, sr);

  // Deterministic pseudo-random generator for smooth, reproducible room reflections
  let seed = 0x5f3759df;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lpState = 0;
    const lpAlpha = 0.11; // Gentle 1-pole low-pass (~900Hz warmth on reverb tail)
    for (let i = 0; i < len; i++) {
      const tNorm = i / len;
      const env = Math.pow(1 - tNorm, decayRate);
      // Slight pre-delay (~18ms) keeps plucked transients crisp
      const preDelayFactor = i < Math.floor(sr * 0.018) ? 0.15 : 1.0;
      const white = nextRand();
      lpState = lpState + lpAlpha * (white - lpState);
      data[i] = lpState * env * preDelayFactor * 0.65;
    }
  }
  return impulse;
}

/**
 * Schedules a warm stereo-chorused harmonic pair (fundamental + gentle octave/fifth warmth)
 * using sine/triangle voices (zero harsh sawtooth buzz) with slight left/right detune.
 */
function scheduleWarmStereoHarmonicPad(params: {
  offline: OfflineAudioContext;
  dest: AudioNode;
  hz: number;
  startSec: number;
  endSec: number;
  gain: number;
  detuneCents?: number;
  attackSec?: number;
  releaseSec?: number;
  panSpread?: number;
}): void {
  const {
    offline,
    dest,
    hz,
    startSec,
    endSec,
    gain,
    detuneCents = 5,
    attackSec = 0.55,
    releaseSec = 0.6,
    panSpread = 0.28,
  } = params;
  if (endSec <= startSec + 0.05) return;

  const voices: Array<{ type: OscillatorType; mult: number; detune: number; amp: number; pan: number }> = [
    { type: 'sine', mult: 1, detune: -detuneCents, amp: 0.62, pan: -panSpread },
    { type: 'triangle', mult: 1, detune: detuneCents, amp: 0.3, pan: panSpread },
    { type: 'sine', mult: 2, detune: detuneCents * 0.6, amp: 0.12, pan: 0 },
  ];

  const hasStereoPanner = typeof offline.createStereoPanner === 'function';
  const peakTime = Math.min(endSec - 0.02, startSec + attackSec);
  const releaseStart = Math.max(peakTime, endSec - releaseSec);

  for (const v of voices) {
    const osc = offline.createOscillator();
    const env = offline.createGain();
    osc.type = v.type;
    osc.frequency.setValueAtTime(hz * v.mult, startSec);
    osc.detune.setValueAtTime(v.detune, startSec);

    const peakGain = Math.max(0.0005, gain * v.amp);
    env.gain.setValueAtTime(0.0001, startSec);
    env.gain.linearRampToValueAtTime(peakGain, peakTime);
    env.gain.setValueAtTime(peakGain, releaseStart);
    env.gain.exponentialRampToValueAtTime(0.0001, endSec);

    osc.connect(env);
    if (hasStereoPanner) {
      const panner = offline.createStereoPanner();
      panner.pan.setValueAtTime(v.pan, startSec);
      env.connect(panner);
      panner.connect(dest);
    } else {
      env.connect(dest);
    }
    osc.start(startSec);
    osc.stop(endSec + 0.03);
  }
}

/**
 * Schedules a soft acoustic Santoor / Harp plucked string note with warm 2nd partial & stereo placement.
 */
function scheduleAcousticPluckNote(params: {
  offline: OfflineAudioContext;
  dest: AudioNode;
  hz: number;
  startSec: number;
  decaySec: number;
  gain: number;
  pan?: number;
  totalDurationSec: number;
}): void {
  const { offline, dest, hz, startSec, decaySec, gain, pan = 0, totalDurationSec } = params;
  const endSec = Math.min(totalDurationSec, startSec + decaySec);
  if (endSec <= startSec + 0.08) return;

  const hasStereoPanner = typeof offline.createStereoPanner === 'function';
  const outNode: AudioNode = hasStereoPanner
    ? (() => {
        const p = offline.createStereoPanner();
        p.pan.setValueAtTime(pan, startSec);
        p.connect(dest);
        return p;
      })()
    : dest;

  // Main string body (warm sine + detuned shimmer pair like double-coursed Santoor strings)
  const partials = [
    { mult: 1.0, detune: -3, type: 'sine' as OscillatorType, amp: 0.72, decayScale: 1.0 },
    { mult: 1.0, detune: 3.5, type: 'triangle' as OscillatorType, amp: 0.24, decayScale: 0.65 },
    { mult: 2.0, detune: 2, type: 'sine' as OscillatorType, amp: 0.16, decayScale: 0.42 },
  ];

  for (const p of partials) {
    const osc = offline.createOscillator();
    const env = offline.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(hz * p.mult, startSec);
    osc.detune.setValueAtTime(p.detune, startSec);

    const partialEnd = Math.min(totalDurationSec, startSec + decaySec * p.decayScale);
    const peak = Math.max(0.0005, gain * p.amp);
    env.gain.setValueAtTime(0.0001, startSec);
    env.gain.linearRampToValueAtTime(peak, startSec + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(startSec + 0.06, partialEnd));

    osc.connect(env);
    env.connect(outNode);
    osc.start(startSec);
    osc.stop(Math.min(totalDurationSec, partialEnd + 0.04));
  }
}

/**
 * Schedules a gentle Bansuri Flute-style breathy melodic phrase with subtle natural vibrato.
 */
function scheduleWarmFlutePhrase(params: {
  offline: OfflineAudioContext;
  dest: AudioNode;
  hz: number;
  startSec: number;
  durationSec: number;
  gain: number;
  pan?: number;
  totalDurationSec: number;
}): void {
  const { offline, dest, hz, startSec, durationSec, gain, pan = 0, totalDurationSec } = params;
  const endSec = Math.min(totalDurationSec, startSec + durationSec);
  if (endSec <= startSec + 0.25) return;

  const osc = offline.createOscillator();
  const harmonic = offline.createOscillator();
  const vibLfo = offline.createOscillator();
  const vibGain = offline.createGain();
  const env = offline.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(hz * 0.992, startSec);
  // Subtle meend (classical upward glide into target pitch)
  osc.frequency.exponentialRampToValueAtTime(hz, Math.min(endSec, startSec + 0.18));

  harmonic.type = 'sine';
  harmonic.frequency.setValueAtTime(hz * 2, startSec);

  vibLfo.type = 'sine';
  vibLfo.frequency.value = 4.6;
  vibGain.gain.value = 5.5; // Gentle +-5.5 cents natural breath vibrato
  vibLfo.connect(vibGain);
  vibGain.connect(osc.detune);

  const harmGain = offline.createGain();
  harmGain.gain.value = 0.09;

  const attackEnd = Math.min(endSec - 0.1, startSec + 0.42);
  env.gain.setValueAtTime(0.0001, startSec);
  env.gain.linearRampToValueAtTime(gain, attackEnd);
  env.gain.exponentialRampToValueAtTime(0.0001, endSec);

  osc.connect(env);
  harmonic.connect(harmGain);
  harmGain.connect(env);

  if (typeof offline.createStereoPanner === 'function') {
    const panner = offline.createStereoPanner();
    panner.pan.setValueAtTime(pan, startSec);
    env.connect(panner);
    panner.connect(dest);
  } else {
    env.connect(dest);
  }

  osc.start(startSec);
  harmonic.start(startSec);
  vibLfo.start(startSec);
  osc.stop(endSec + 0.04);
  harmonic.stop(endSec + 0.04);
  vibLfo.stop(endSec + 0.04);
}

function renderProceduralMoodIntoBus(
  offline: OfflineAudioContext,
  targetBus: GainNode,
  mood: ProceduralBgmMood,
  totalDurationSec: number,
  spanStartSec = 0,
  spanEndSec = totalDurationSec,
): void {
  const safeSpanStart = Math.max(0, Math.min(totalDurationSec, spanStartSec));
  const safeSpanEnd = Math.max(safeSpanStart, Math.min(totalDurationSec, spanEndSec));
  const spanDur = safeSpanEnd - safeSpanStart;
  if (spanDur <= 0.08) return;

  // Acoustic warmth mastering chain:
  // 1) High-pass at 80Hz to clear muddy phone-speaker sub-rumble
  // 2) Gentle low-pass at ~1150-1200Hz to eliminate ALL harsh digital/synth upper harmonics
  // 3) Parallel warm stereo room reverb (~24% wet) + dry signal (~84%)
  const highpass = offline.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 80;
  highpass.Q.value = 0.5;

  const lowpass = offline.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 1150;
  lowpass.Q.value = 0.55;

  const dryGain = offline.createGain();
  dryGain.gain.value = 0.84;

  const wetGain = offline.createGain();
  wetGain.gain.value = 0.26;

  const convolver = offline.createConvolver();
  convolver.buffer = createWarmRoomReverbImpulse(offline, 1.9, 2.7);

  highpass.connect(lowpass);
  lowpass.connect(dryGain);
  dryGain.connect(targetBus);

  lowpass.connect(convolver);
  convolver.connect(wetGain);
  wetGain.connect(targetBus);

  if (mood === 'vedic_tanpura') {
    lowpass.frequency.value = 1080;

    // 1. Organic Breathing Tanpura Cycle (plucked Pa-Sa-Sa-Sa resonance every ~2.6s — NO flat static buzz!)
    const tanpuraStrings = [
      { hz: 196.0, pan: -0.22, gain: 0.14 }, // Mandra Pa (G3)
      { hz: 261.63, pan: 0.18, gain: 0.16 }, // Madhya Sa (C4)
      { hz: 261.63, pan: -0.14, gain: 0.15 }, // Madhya Sa detuned twin
      { hz: 130.81, pan: 0.0, gain: 0.18 }, // Kharaj Sa (C3 warm anchor)
    ];

    // Ultra-soft continuous warm silk foundation pad (pure sine, very low level)
    scheduleWarmStereoHarmonicPad({
      offline,
      dest: highpass,
      hz: 130.81,
      startSec: safeSpanStart,
      endSec: safeSpanEnd,
      gain: 0.13,
      detuneCents: 4,
      attackSec: Math.min(0.8, spanDur * 0.25),
      releaseSec: Math.min(0.8, spanDur * 0.25),
      panSpread: 0.25,
    });

    // Gentle staggered Tanpura string plucks
    let strIdx = 0;
    for (let t = safeSpanStart; t < safeSpanEnd - 0.3; t += 0.68) {
      const st = tanpuraStrings[strIdx % tanpuraStrings.length];
      strIdx += 1;
      scheduleAcousticPluckNote({
        offline,
        dest: highpass,
        hz: st.hz,
        startSec: t,
        decaySec: 2.8,
        gain: st.gain,
        pan: st.pan,
        totalDurationSec: safeSpanEnd,
      });
    }

    // 2. Soft Plucked Santoor melodic arpeggios in Raga Bhupali (C-D-E-G-A)
    const santoorNotes = [392.0, 440.0, 523.25, 587.33, 659.25, 523.25, 440.0, 392.0];
    let sStep = 0;
    for (let t = safeSpanStart + 0.45; t < safeSpanEnd - 0.5; t += 1.35) {
      const hz = santoorNotes[(sStep + (sStep % 3)) % santoorNotes.length];
      const pan = sStep % 2 === 0 ? -0.32 : 0.32;
      sStep += 1;
      scheduleAcousticPluckNote({
        offline,
        dest: highpass,
        hz,
        startSec: t,
        decaySec: 1.9,
        gain: 0.13,
        pan,
        totalDurationSec: safeSpanEnd,
      });
    }

    // 3. Soothing Bansuri Flute phrases spaced peacefully every ~4.2s
    const fluteNotes = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33];
    let fStep = 0;
    for (let t = safeSpanStart + 1.1; t < safeSpanEnd - 1.0; t += 4.2) {
      const hz = fluteNotes[fStep % fluteNotes.length];
      const pan = fStep % 2 === 0 ? 0.2 : -0.2;
      fStep += 1;
      scheduleWarmFlutePhrase({
        offline,
        dest: highpass,
        hz,
        startSec: t,
        durationSec: Math.min(2.7, safeSpanEnd - t),
        gain: 0.135,
        pan,
        totalDurationSec: safeSpanEnd,
      });
    }
    return;
  }

  if (mood === 'tech_cyber') {
    lowpass.frequency.value = 1120;

    // Warm detuned ambient A-minor pad (pure sine/triangle, no raw buzz)
    scheduleWarmStereoHarmonicPad({
      offline,
      dest: highpass,
      hz: 110.0,
      startSec: safeSpanStart,
      endSec: safeSpanEnd,
      gain: 0.18,
      detuneCents: 6,
      attackSec: Math.min(0.55, spanDur * 0.25),
      releaseSec: Math.min(0.6, spanDur * 0.25),
      panSpread: 0.32,
    });
    scheduleWarmStereoHarmonicPad({
      offline,
      dest: highpass,
      hz: 164.81,
      startSec: safeSpanStart,
      endSec: safeSpanEnd,
      gain: 0.12,
      detuneCents: 5,
      attackSec: Math.min(0.55, spanDur * 0.25),
      releaseSec: Math.min(0.6, spanDur * 0.25),
      panSpread: 0.35,
    });

    // Soft muted marimba/kalimba-style digital pulse (120 BPM)
    const arpFreqs = [220.0, 261.63, 329.63, 392.0, 329.63, 261.63];
    let idx = 0;
    for (let t = safeSpanStart + 0.25; t < safeSpanEnd - 0.5; t += 0.5) {
      const freq = arpFreqs[idx % arpFreqs.length];
      const pan = idx % 2 === 0 ? -0.24 : 0.24;
      idx += 1;
      scheduleAcousticPluckNote({
        offline,
        dest: highpass,
        hz: freq,
        startSec: t,
        decaySec: 0.55,
        gain: 0.1,
        pan,
        totalDurationSec: safeSpanEnd,
      });
    }
    return;
  }

  if (mood === 'cinematic_rise') {
    lowpass.frequency.setValueAtTime(760, safeSpanStart);
    lowpass.frequency.linearRampToValueAtTime(
      1180,
      Math.min(safeSpanEnd, safeSpanStart + Math.max(0.4, spanDur * 0.85)),
    );

    // Uplifting 4-chord warm acoustic string & piano progression (C -> G -> Am -> F, 4s each)
    const chords = [
      [130.81, 196.0, 261.63, 329.63],
      [146.83, 196.0, 246.94, 293.66],
      [110.0, 164.81, 220.0, 261.63],
      [130.81, 174.61, 220.0, 261.63],
    ];
    const chordDur = 4.0;
    let cIdx = 0;
    for (let t = safeSpanStart; t < safeSpanEnd - 0.1; t += chordDur) {
      const notes = chords[cIdx % chords.length];
      cIdx += 1;
      const segEnd = Math.min(safeSpanEnd, t + chordDur + 0.35);
      for (let nIdx = 0; nIdx < notes.length; nIdx++) {
        scheduleWarmStereoHarmonicPad({
          offline,
          dest: highpass,
          hz: notes[nIdx],
          startSec: t,
          endSec: segEnd,
          gain: nIdx === 0 ? 0.13 : 0.085,
          detuneCents: 6,
          attackSec: Math.min(0.75, (segEnd - t) * 0.25),
          releaseSec: Math.min(0.65, (segEnd - t) * 0.25),
          panSpread: 0.32,
        });
      }
      // Gentle uplifting harp/piano arpeggio note on each chord change
      scheduleAcousticPluckNote({
        offline,
        dest: highpass,
        hz: notes[notes.length - 1] * 2,
        startSec: t + 0.25,
        decaySec: 2.1,
        gain: 0.11,
        pan: cIdx % 2 === 0 ? -0.25 : 0.25,
        totalDurationSec: safeSpanEnd,
      });
    }
    return;
  }

  if (mood === 'corporate_news') {
    lowpass.frequency.value = 1160;

    // Clean warm Rhodes-style chord bed + soft acoustic pluck
    const keysProgression = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ];
    let step = 0;
    for (let t = safeSpanStart; t < safeSpanEnd - 0.4; t += 1.8) {
      const chord = keysProgression[Math.floor(step / 2) % keysProgression.length];
      const noteHz = chord[step % chord.length];
      const pan = step % 2 === 0 ? -0.2 : 0.2;
      step += 1;
      scheduleAcousticPluckNote({
        offline,
        dest: highpass,
        hz: noteHz,
        startSec: t,
        decaySec: 1.75,
        gain: 0.13,
        pan,
        totalDurationSec: safeSpanEnd,
      });
    }

    scheduleWarmStereoHarmonicPad({
      offline,
      dest: highpass,
      hz: 130.81,
      startSec: safeSpanStart,
      endSec: safeSpanEnd,
      gain: 0.16,
      detuneCents: 4,
      attackSec: Math.min(0.55, spanDur * 0.25),
      releaseSec: Math.min(0.6, spanDur * 0.25),
      panSpread: 0.2,
    });
    return;
  }

  // 'mystery_suspense': Deep minor warm velvet pad with sparse harp echoes
  lowpass.frequency.value = 820;
  const darkChords = [146.83, 174.61, 220.0];
  darkChords.forEach((hz, idx) => {
    scheduleWarmStereoHarmonicPad({
      offline,
      dest: highpass,
      hz,
      startSec: safeSpanStart,
      endSec: safeSpanEnd,
      gain: idx === 0 ? 0.17 : 0.11,
      detuneCents: 7,
      attackSec: Math.min(0.55, spanDur * 0.25),
      releaseSec: Math.min(0.6, spanDur * 0.25),
      panSpread: 0.36,
    });
  });
  const mysteryPlucks = [293.66, 349.23, 329.63, 220.0];
  let mIdx = 0;
  for (let t = safeSpanStart + 0.65; t < safeSpanEnd - 0.9; t += 2.9) {
    scheduleAcousticPluckNote({
      offline,
      dest: highpass,
      hz: mysteryPlucks[mIdx % mysteryPlucks.length],
      startSec: t,
      decaySec: 2.3,
      gain: 0.1,
      pan: mIdx % 2 === 0 ? -0.3 : 0.3,
      totalDurationSec: safeSpanEnd,
    });
    mIdx += 1;
  }
}

function schedulePerShotCrossfadedProceduralBgm(
  offline: OfflineAudioContext,
  bgmBus: GainNode,
  spans: ResolvedProceduralMoodSpan[],
  totalDurationSec: number,
): void {
  if (spans.length === 0) return;

  const curveSamples = 64;
  const fadeInCurve = new Float32Array(curveSamples);
  const fadeOutCurve = new Float32Array(curveSamples);
  for (let i = 0; i < curveSamples; i++) {
    const p = i / (curveSamples - 1);
    fadeInCurve[i] = Math.sin(p * Math.PI * 0.5);
    fadeOutCurve[i] = Math.cos(p * Math.PI * 0.5);
  }

  for (let idx = 0; idx < spans.length; idx++) {
    const seg = spans[idx];
    if (!seg.mood) continue;
    const prev = idx > 0 ? spans[idx - 1] : null;
    const next = idx < spans.length - 1 ? spans[idx + 1] : null;
    const baseDur = Math.max(0.1, seg.endSec - seg.startSec);
    const prevDur = prev ? Math.max(0.1, prev.endSec - prev.startSec) : baseDur;
    const nextDur = next ? Math.max(0.1, next.endSec - next.startSec) : baseDur;

    const xfIn =
      prev && prev.mood !== null ? Math.min(0.65, baseDur * 0.28, prevDur * 0.28) : 0;
    const xfOut =
      next && next.mood !== null ? Math.min(0.65, baseDur * 0.28, nextDur * 0.28) : 0;

    const renderStart = Math.max(0, seg.startSec - xfIn * 0.5);
    const renderEnd = Math.min(totalDurationSec, seg.endSec + xfOut * 0.5);
    if (renderEnd <= renderStart + 0.08) continue;

    const segGain = offline.createGain();
    segGain.gain.setValueAtTime(xfIn > 0.05 ? 0.0001 : 1.0, renderStart);
    if (xfIn > 0.05) {
      const fadeInDur = Math.min(xfIn, Math.max(0.05, (renderEnd - renderStart) * 0.45));
      segGain.gain.setValueCurveAtTime(fadeInCurve, renderStart, fadeInDur);
    }
    if (xfOut > 0.05) {
      const fadeOutDur = Math.min(xfOut, Math.max(0.05, (renderEnd - renderStart) * 0.45));
      const fadeOutStart = Math.max(renderStart + 0.05, renderEnd - fadeOutDur);
      segGain.gain.setValueCurveAtTime(fadeOutCurve, fadeOutStart, fadeOutDur);
    }
    segGain.connect(bgmBus);
    renderProceduralMoodIntoBus(offline, segGain, seg.mood, totalDurationSec, renderStart, renderEnd);
  }
}

// ---------- Upgrade 12 & 20: Offline Deterministic Procedural SFX Engine (8 Studio Presets + Auto-Ducking) ----------

function createDeterministicNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  seed = 1337,
  pinkTilt = false,
): AudioBuffer {
  const len = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Mulberry32 deterministic PRNG so offline renders are 100% reproducible
  let a = seed >>> 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const white = (((t ^ (t >>> 14)) >>> 0) / 2147483648) - 1;
    if (pinkTilt) {
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.24));
    } else {
      data[i] = white * 0.78;
    }
  }
  return buf;
}

function scheduleSingleSfxIntoContext(
  ctx: BaseAudioContext,
  targetBus: AudioNode,
  cue: StudioSfxCue,
  totalDurationSec: number,
  whiteNoiseBuf: AudioBuffer,
  pinkNoiseBuf: AudioBuffer,
): void {
  const t = cue.timeSec;
  if (t < 0 || t > totalDurationSec - 0.08) return;
  const rawVol = typeof cue.volume === 'number' && Number.isFinite(cue.volume) ? cue.volume : 0.35;
  const cueVol = Math.max(0, Math.min(1, rawVol));
  if (cueVol <= 0.001) return;

  const cueOut = ctx.createGain();
  cueOut.gain.value = cueVol;
  cueOut.connect(targetBus);

  const remaining = Math.max(0.1, totalDurationSec - t);

  if (cue.kind === 'whoosh') {
    const dur = Math.min(remaining, 0.38);
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(260, t);
    bp.frequency.exponentialRampToValueAtTime(1380, t + dur * 0.44);
    bp.frequency.exponentialRampToValueAtTime(280, t + dur);
    bp.Q.value = 1.25;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.85, t + dur * 0.34);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(cueOut);
    src.start(t);
    src.stop(t + dur + 0.02);
  } else if (cue.kind === 'temple_bell' || cue.kind === 'vedic_bell') {
    // Rich authentic bronze temple bell (inharmonic overtones + warm brass mallet transient)
    const partials = [
      { hz: 528, amp: 0.62, decay: 2.25 },
      { hz: 1058, amp: 0.36, decay: 1.55 },
      { hz: 1486, amp: 0.24, decay: 1.08 },
      { hz: 2118, amp: 0.13, decay: 0.64 },
      { hz: 3172, amp: 0.06, decay: 0.35 },
    ];
    for (const p of partials) {
      const decay = Math.min(remaining, p.decay);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.hz, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(p.amp, t + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      osc.connect(g);
      g.connect(cueOut);
      osc.start(t);
      osc.stop(t + decay + 0.04);
    }
  } else if (cue.kind === 'thunder') {
    // Deep cinematic thunderclap + rolling sub-bass cloud rumble
    const dur = Math.min(remaining, Math.max(1.5, Math.min(2.6, cue.durationSec ?? 2.1)));
    // 1) Initial lightning crack transient (bandpassed noise burst)
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = whiteNoiseBuf;
    const crackBp = ctx.createBiquadFilter();
    crackBp.type = 'bandpass';
    crackBp.frequency.setValueAtTime(620, t);
    crackBp.frequency.exponentialRampToValueAtTime(140, t + 0.26);
    crackBp.Q.value = 0.85;
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.0001, t);
    crackGain.gain.linearRampToValueAtTime(0.88, t + 0.015);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.36));
    crackSrc.connect(crackBp);
    crackBp.connect(crackGain);
    crackGain.connect(cueOut);
    crackSrc.start(t);
    crackSrc.stop(t + Math.min(dur, 0.38));

    // 2) Rolling lowpass pink-noise rumble with secondary swell
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = pinkNoiseBuf;
    rumbleSrc.loop = true;
    const rumbleLp = ctx.createBiquadFilter();
    rumbleLp.type = 'lowpass';
    rumbleLp.frequency.setValueAtTime(195, t);
    rumbleLp.frequency.exponentialRampToValueAtTime(92, t + dur * 0.45);
    rumbleLp.frequency.exponentialRampToValueAtTime(145, t + dur * 0.62);
    rumbleLp.frequency.exponentialRampToValueAtTime(52, t + dur);
    rumbleLp.Q.value = 1.4;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.0001, t);
    rumbleGain.gain.linearRampToValueAtTime(0.95, t + 0.08);
    rumbleGain.gain.linearRampToValueAtTime(0.52, t + dur * 0.42);
    rumbleGain.gain.linearRampToValueAtTime(0.68, t + dur * 0.58);
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    rumbleSrc.connect(rumbleLp);
    rumbleLp.connect(rumbleGain);
    rumbleGain.connect(cueOut);
    rumbleSrc.start(t);
    rumbleSrc.stop(t + dur + 0.04);

    // 3) Sub-bass boom drop
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(92, t);
    subOsc.frequency.exponentialRampToValueAtTime(34, t + Math.min(dur, 0.72));
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(0.58, t + 0.03);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.75));
    subOsc.connect(subGain);
    subGain.connect(cueOut);
    subOsc.start(t);
    subOsc.stop(t + Math.min(dur, 0.78));
  } else if (cue.kind === 'sword') {
    // Crisp metallic blade unsheathe / clash: high-pass steel scrape + inharmonic metallic ring
    const scrapeDur = Math.min(remaining, 0.22);
    const scrapeSrc = ctx.createBufferSource();
    scrapeSrc.buffer = whiteNoiseBuf;
    const scrapeHp = ctx.createBiquadFilter();
    scrapeHp.type = 'bandpass';
    scrapeHp.frequency.setValueAtTime(2200, t);
    scrapeHp.frequency.exponentialRampToValueAtTime(4800, t + scrapeDur);
    scrapeHp.Q.value = 2.6;
    const scrapeGain = ctx.createGain();
    scrapeGain.gain.setValueAtTime(0.0001, t);
    scrapeGain.gain.linearRampToValueAtTime(0.72, t + 0.008);
    scrapeGain.gain.exponentialRampToValueAtTime(0.0001, t + scrapeDur);
    scrapeSrc.connect(scrapeHp);
    scrapeHp.connect(scrapeGain);
    scrapeGain.connect(cueOut);
    scrapeSrc.start(t);
    scrapeSrc.stop(t + scrapeDur + 0.02);

    const metalPartials = [
      { hz: 1680, amp: 0.34, decay: 0.68 },
      { hz: 2590, amp: 0.28, decay: 0.56 },
      { hz: 3940, amp: 0.20, decay: 0.42 },
      { hz: 5410, amp: 0.12, decay: 0.26 },
    ];
    for (const p of metalPartials) {
      const decay = Math.min(remaining, p.decay);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(p.hz, t);
      osc.frequency.exponentialRampToValueAtTime(p.hz * 0.988, t + decay);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(p.amp, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      osc.connect(g);
      g.connect(cueOut);
      osc.start(t);
      osc.stop(t + decay + 0.02);
    }
  } else if (cue.kind === 'wind') {
    // Organic continuous breeze spanning the shot with gentle resonant air sweep
    const dur = Math.min(remaining, Math.max(0.8, cue.durationSec ?? 2.8));
    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuf;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.9;
    bp.frequency.setValueAtTime(320, t);
    bp.frequency.exponentialRampToValueAtTime(710, t + dur * 0.38);
    bp.frequency.exponentialRampToValueAtTime(390, t + dur * 0.72);
    bp.frequency.exponentialRampToValueAtTime(560, t + dur);

    const fadeIn = Math.min(0.35, dur * 0.25);
    const fadeOut = Math.min(0.45, dur * 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.75, t + fadeIn);
    g.gain.setValueAtTime(0.75, Math.max(t + fadeIn, t + dur - fadeOut));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(cueOut);
    src.start(t);
    src.stop(t + dur + 0.03);
  } else if (cue.kind === 'sparkle' || cue.kind === 'cosmic_chime') {
    // Shimmering crystalline sparkle chime arpeggio
    const notes =
      cue.kind === 'sparkle'
        ? [
            { hz: 1046.5, delay: 0.0, amp: 0.36, decay: 0.85 },
            { hz: 1318.5, delay: 0.045, amp: 0.32, decay: 0.8 },
            { hz: 1567.98, delay: 0.095, amp: 0.3, decay: 0.75 },
            { hz: 2093.0, delay: 0.145, amp: 0.25, decay: 0.9 },
            { hz: 2637.02, delay: 0.20, amp: 0.18, decay: 0.7 },
          ]
        : [
            { hz: 659.25, delay: 0.0, amp: 0.44, decay: 1.4 },
            { hz: 987.77, delay: 0.0, amp: 0.3, decay: 1.15 },
            { hz: 1318.5, delay: 0.0, amp: 0.22, decay: 0.9 },
            { hz: 1975.5, delay: 0.0, amp: 0.12, decay: 0.6 },
          ];
    for (const n of notes) {
      const startAt = t + n.delay;
      if (startAt >= totalDurationSec - 0.06) continue;
      const decay = Math.min(totalDurationSec - startAt, n.decay);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.hz, startAt);
      osc.frequency.exponentialRampToValueAtTime(n.hz * 1.005, startAt + decay);
      g.gain.setValueAtTime(0.0001, startAt);
      g.gain.linearRampToValueAtTime(n.amp, startAt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + decay);
      osc.connect(g);
      g.connect(cueOut);
      osc.start(startAt);
      osc.stop(startAt + decay + 0.03);
    }
  } else if (cue.kind === 'footsteps') {
    // Rhythmic natural walking footsteps across the shot duration (alternating heel/sole pitch)
    const span = Math.min(remaining, Math.max(0.6, cue.durationSec ?? 2.4));
    const stepInterval = 0.46;
    const maxSteps = Math.max(1, Math.min(14, Math.floor(span / stepInterval)));
    for (let sIdx = 0; sIdx < maxSteps; sIdx++) {
      const st = t + sIdx * stepInterval;
      if (st > totalDurationSec - 0.12) break;
      const alt = sIdx % 2 === 0 ? 1.0 : 0.91;

      // Soft ground thud
      const thudOsc = ctx.createOscillator();
      const thudG = ctx.createGain();
      thudOsc.type = 'sine';
      thudOsc.frequency.setValueAtTime(98 * alt, st);
      thudOsc.frequency.exponentialRampToValueAtTime(46 * alt, st + 0.09);
      thudG.gain.setValueAtTime(0.0001, st);
      thudG.gain.linearRampToValueAtTime(0.58, st + 0.008);
      thudG.gain.exponentialRampToValueAtTime(0.0001, st + 0.11);
      thudOsc.connect(thudG);
      thudG.connect(cueOut);
      thudOsc.start(st);
      thudOsc.stop(st + 0.12);

      // Subtle gravel/shoe scuff tap
      const tapSrc = ctx.createBufferSource();
      tapSrc.buffer = whiteNoiseBuf;
      const tapLp = ctx.createBiquadFilter();
      tapLp.type = 'bandpass';
      tapLp.frequency.setValueAtTime(420 * alt, st);
      tapLp.Q.value = 1.1;
      const tapG = ctx.createGain();
      tapG.gain.setValueAtTime(0.0001, st);
      tapG.gain.linearRampToValueAtTime(0.42, st + 0.006);
      tapG.gain.exponentialRampToValueAtTime(0.0001, st + 0.075);
      tapSrc.connect(tapLp);
      tapLp.connect(tapG);
      tapG.connect(cueOut);
      tapSrc.start(st);
      tapSrc.stop(st + 0.085);
    }
  } else if (cue.kind === 'pop') {
    // Crisp 2-tone card chime (warm fundamental + glassy shimmer overtone)
    const tones = [
      { startHz: 540, endHz: 920, amp: 0.52, dur: 0.18 },
      { startHz: 1080, endHz: 1480, amp: 0.26, dur: 0.14 },
    ];
    for (const tone of tones) {
      const dur = Math.min(remaining, tone.dur);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(tone.startHz, t);
      osc.frequency.exponentialRampToValueAtTime(tone.endHz, t + Math.min(0.085, dur));
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(tone.amp, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(cueOut);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  } else if (cue.kind === 'rising_tone') {
    // Subtle cinematic tension/revelation rising tonal swell (0.75s)
    const dur = Math.min(remaining, 0.75);
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    oscA.type = 'sine';
    oscB.type = 'triangle';
    oscA.frequency.setValueAtTime(220, t);
    oscA.frequency.exponentialRampToValueAtTime(440, t + dur);
    oscB.frequency.setValueAtTime(330, t);
    oscB.frequency.exponentialRampToValueAtTime(659.25, t + dur);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.exponentialRampToValueAtTime(1600, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.42, t + dur * 0.78);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(g);
    g.connect(cueOut);
    oscA.start(t);
    oscB.start(t);
    oscA.stop(t + dur + 0.03);
    oscB.stop(t + dur + 0.03);
  }
}

function scheduleAutoSfxCues(
  offline: OfflineAudioContext,
  sfxBus: AudioNode,
  cues: StudioSfxCue[],
  totalDurationSec: number,
): void {
  if (!cues || cues.length === 0) return;

  const whiteNoiseBuf = createDeterministicNoiseBuffer(offline, 0.6, 4099, false);
  const pinkNoiseBuf = createDeterministicNoiseBuffer(offline, 2.5, 7919, true);

  for (const cue of cues) {
    scheduleSingleSfxIntoContext(
      offline,
      sfxBus,
      cue,
      totalDurationSec,
      whiteNoiseBuf,
      pinkNoiseBuf,
    );
  }
}

/**
 * 100% offline live Web Audio API audition helper for any procedural SFX preset.
 */
export function playProceduralSfxCue(
  kind: StudioSfxKind,
  volume = 0.35,
  durationSec = 1.8,
): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const whiteNoiseBuf = createDeterministicNoiseBuffer(ctx, 0.6, 4099, false);
    const pinkNoiseBuf = createDeterministicNoiseBuffer(ctx, 2.5, 7919, true);
    const now = ctx.currentTime + 0.02;
    const totalDur = now + Math.max(1.2, durationSec + 0.5);
    scheduleSingleSfxIntoContext(
      ctx,
      ctx.destination,
      { timeSec: now, kind, volume, durationSec },
      totalDur,
      whiteNoiseBuf,
      pinkNoiseBuf,
    );
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, Math.ceil((Math.max(1.2, durationSec) + 0.9) * 1000));
  } catch {
    // Ignore autoplay restriction errors silently
  }
}

// ---------- Master Studio Audio Mixer (Voice + Lead-In/Trail-Out + Auto-Ducked BGM + Auto-SFX) ----------

export interface AudioDuckingConfig {
  bgmSpeechGain?: number;
  bgmPauseGain?: number;
  sfxSpeechGain?: number;
}

export interface NormalizedAudioDucking {
  bgmSpeechGain: number;
  bgmPauseGain: number;
  sfxSpeechGain: number;
  hasExplicitBgmPauseGain: boolean;
}

export const DEFAULT_AUDIO_DUCKING = {
  bgmSpeechGain: 0.12,
  bgmPauseGain: 0.34,
  sfxSpeechGain: 0.62,
} as const;

export function normalizeAudioDucking(
  raw: AudioDuckingConfig | null | undefined,
): NormalizedAudioDucking {
  const clampGain = (v: unknown, fb: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fb;
  const hasExplicitBgmPauseGain =
    Boolean(raw) && typeof raw!.bgmPauseGain === 'number' && Number.isFinite(raw!.bgmPauseGain);
  return {
    bgmSpeechGain: clampGain(raw?.bgmSpeechGain, DEFAULT_AUDIO_DUCKING.bgmSpeechGain),
    bgmPauseGain: clampGain(raw?.bgmPauseGain, DEFAULT_AUDIO_DUCKING.bgmPauseGain),
    sfxSpeechGain: clampGain(raw?.sfxSpeechGain, DEFAULT_AUDIO_DUCKING.sfxSpeechGain),
    hasExplicitBgmPauseGain,
  };
}

export type AmbientBedKind = 'wind' | 'rain' | 'crowd' | 'room_tone' | 'ocean' | 'fire';

export interface AmbientBedSpec {
  enabled?: boolean;
  kind?: AmbientBedKind | string;
  volume?: number;
  filterHz?: number;
}

export interface NormalizedAmbientBed {
  enabled: boolean;
  kind: AmbientBedKind;
  volume: number;
  filterHz: number;
}

const AMBIENT_BED_DEFAULTS: Record<AmbientBedKind, { filterHz: number; defaultVol: number }> = {
  wind: { filterHz: 420, defaultVol: 0.11 },
  rain: { filterHz: 1850, defaultVol: 0.10 },
  crowd: { filterHz: 950, defaultVol: 0.08 },
  room_tone: { filterHz: 260, defaultVol: 0.06 },
  ocean: { filterHz: 520, defaultVol: 0.11 },
  fire: { filterHz: 780, defaultVol: 0.09 },
};

export function normalizeAmbientBed(
  raw: AmbientBedSpec | boolean | string | null | undefined,
): NormalizedAmbientBed | null {
  if (raw === undefined || raw === null || raw === false) return null;
  if (raw === true) {
    return { enabled: true, kind: 'room_tone', volume: 0.06, filterHz: 260 };
  }
  if (typeof raw === 'string') {
    const k = raw.trim().toLowerCase();
    if (!k || k === 'none') return null;
    const kind: AmbientBedKind = Object.prototype.hasOwnProperty.call(AMBIENT_BED_DEFAULTS, k)
      ? (k as AmbientBedKind)
      : 'room_tone';
    const def = AMBIENT_BED_DEFAULTS[kind];
    return { enabled: true, kind, volume: def.defaultVol, filterHz: def.filterHz };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.enabled === false) return null;
  const k = typeof raw.kind === 'string' ? raw.kind.trim().toLowerCase() : 'room_tone';
  if (k === 'none') return null;
  const kind: AmbientBedKind = Object.prototype.hasOwnProperty.call(AMBIENT_BED_DEFAULTS, k)
    ? (k as AmbientBedKind)
    : 'room_tone';
  const def = AMBIENT_BED_DEFAULTS[kind];
  const volume =
    typeof raw.volume === 'number' && Number.isFinite(raw.volume)
      ? Math.max(0, Math.min(0.6, raw.volume))
      : def.defaultVol;
  const filterHz =
    typeof raw.filterHz === 'number' && Number.isFinite(raw.filterHz)
      ? Math.max(80, Math.min(8000, raw.filterHz))
      : def.filterHz;
  return { enabled: true, kind, volume, filterHz };
}

export interface SfxEventSpec {
  id?: string;
  kind: StudioSfxKind | string;
  atSec?: number;
  atT?: number;
  atWord?: string | Record<string, unknown>;
  shotIndex?: number;
  volume?: number;
  durationSec?: number;
}

const VALID_SFX_KIND_SET = new Set<string>([
  'temple_bell',
  'thunder',
  'whoosh',
  'sword',
  'wind',
  'sparkle',
  'footsteps',
  'pop',
  'vedic_bell',
  'cosmic_chime',
  'rising_tone',
]);

export function resolveStudioSfxKindAlias(raw: unknown): StudioSfxKind | null {
  if (typeof raw !== 'string') return null;
  const k = raw.trim().toLowerCase();
  if (!k || k === 'none') return null;
  if (k === 'bell') return 'temple_bell';
  if (k === 'chime') return 'sparkle';
  if (k === 'impact') return 'thunder';
  return VALID_SFX_KIND_SET.has(k) ? (k as StudioSfxKind) : null;
}

export function normalizeSfxEventsToCues(
  rawEvents: ReadonlyArray<SfxEventSpec> | undefined | null,
  totalDurationSec: number,
  resolveWordSec?: (evt: SfxEventSpec) => number | null,
): StudioSfxCue[] {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) return [];
  const safeTotal = Number.isFinite(totalDurationSec) && totalDurationSec > 0 ? totalDurationSec : 1;
  const out: StudioSfxCue[] = [];
  const cap = Math.min(64, rawEvents.length);
  for (let i = 0; i < cap; i++) {
    const evt = rawEvents[i];
    if (!evt || typeof evt !== 'object') continue;
    const kind = resolveStudioSfxKindAlias(evt.kind);
    if (!kind) continue;
    let timeSec = -1;
    if (typeof evt.atSec === 'number' && Number.isFinite(evt.atSec) && evt.atSec >= 0) {
      timeSec = evt.atSec;
    } else if (evt.atWord !== undefined && evt.atWord !== null && resolveWordSec) {
      const wt = resolveWordSec(evt);
      if (wt !== null && Number.isFinite(wt) && wt >= 0) {
        timeSec = wt;
      }
    }
    if (timeSec < 0 && typeof evt.atT === 'number' && Number.isFinite(evt.atT)) {
      timeSec = Math.max(0, Math.min(1, evt.atT)) * safeTotal;
    }
    if (timeSec < 0 || timeSec > safeTotal - 0.04) continue;
    const volume =
      typeof evt.volume === 'number' && Number.isFinite(evt.volume)
        ? Math.max(0, Math.min(1, evt.volume))
        : 0.35;
    const durationSec =
      typeof evt.durationSec === 'number' && Number.isFinite(evt.durationSec) && evt.durationSec > 0
        ? Math.min(15, evt.durationSec)
        : undefined;
    out.push({ timeSec, kind, volume, durationSec });
  }
  return out;
}

function scheduleAmbientBedIntoBus(
  offline: OfflineAudioContext,
  targetBus: AudioNode,
  bed: NormalizedAmbientBed,
  totalDurationSec: number,
  voiceBuffer: AudioBuffer | null,
  leadInSec: number,
  speechCadence: number,
): void {
  const safeDur = Math.max(0.1, totalDurationSec);
  const seedMap: Record<AmbientBedKind, number> = {
    wind: 1301,
    rain: 2909,
    crowd: 4409,
    room_tone: 5501,
    ocean: 6823,
    fire: 8111,
  };
  const usePink = bed.kind !== 'rain';
  const noiseBuf = createDeterministicNoiseBuffer(offline, 3.0, seedMap[bed.kind], usePink);

  const src = offline.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;

  const filter = offline.createBiquadFilter();
  filter.type = bed.kind === 'rain' ? 'bandpass' : 'lowpass';
  filter.frequency.value = bed.filterHz;
  filter.Q.value = bed.kind === 'wind' || bed.kind === 'ocean' ? 1.8 : bed.kind === 'rain' ? 0.65 : 0.707;

  const bedGain = offline.createGain();
  const fadeIn = Math.min(0.45, safeDur * 0.2);
  const fadeOut = Math.min(0.6, safeDur * 0.25);
  const fadeOutStart = Math.max(fadeIn + 0.05, safeDur - fadeOut);
  const duckVol = voiceBuffer ? bed.volume * 0.72 : bed.volume;

  bedGain.gain.setValueAtTime(0.0001, 0);
  bedGain.gain.linearRampToValueAtTime(bed.volume, Math.max(0.02, fadeIn));
  if (voiceBuffer && fadeOutStart > fadeIn + 0.15) {
    bedGain.gain.setTargetAtTime(duckVol, Math.max(fadeIn, leadInSec), 0.18);
    const speechEnd = computeScaledSpeechEndSec(leadInSec, voiceBuffer.duration, speechCadence);
    if (speechEnd < fadeOutStart - 0.1) {
      bedGain.gain.setTargetAtTime(bed.volume, speechEnd, 0.25);
    }
  }
  bedGain.gain.setValueAtTime(duckVol, fadeOutStart);
  bedGain.gain.linearRampToValueAtTime(0.0001, Math.max(fadeOutStart + 0.02, safeDur - 0.01));

  src.connect(filter);
  filter.connect(bedGain);
  bedGain.connect(targetBus);
  src.start(0);
  src.stop(safeDur);
}

export interface MasterStudioAudioMixParams {
  voiceBuffer: AudioBuffer | null;
  voiceGender?: 'male' | 'female' | 'dialogue';
  bgmMode: BgmMode;
  /** When false, strictly disables all BGM synthesis and uploaded BGM mixing regardless of bgmMode */
  bgmEnabled?: boolean;
  bgmBlob?: Blob | null;
  decodedBgmBuffer?: AudioBuffer | null;
  /** Optional start offset in seconds for uploaded BGM tracks (default 0, clamped safely to 0..max(0, trackDur - 2)) */
  bgmStartSec?: number;
  enableAutoSfx?: boolean;
  sfxCues?: StudioSfxCue[];
  /** Optional Batch 3 parametric SFX event list (always honored when provided) */
  sfxEvents?: SfxEventSpec[];
  /** Optional Batch 3 looping procedural ambient bed (`wind` | `rain` | `crowd` | `room_tone` | `ocean` | `fire`) */
  ambientBed?: AmbientBedSpec | boolean | string | null;
  /** Optional Batch 3 ducking gain overrides (defaults bit-identically to 0.12 / 0.34 / 0.62) */
  ducking?: AudioDuckingConfig | null;
  totalDurationSec: number;
  leadInSec: number;
  visualPreset: VisualPresetId;
  narrationText?: string;
  /** Optional per-shot audioMood timing spans so blueprints switching mood mid-video crossfade cleanly */
  shotBgmSegments?: ShotBgmMoodTimingSpan[];
  /** Optional mastering curve preset (`transparent_broadcast_14lufs` | `warm_podcast` | `crisp_voice` | `loud_social`) */
  masteringCurve?: string;
  /** Optional global speech cadence multiplier (`0.8..1.25`, default 1.0) */
  speechCadence?: number;
}

/**
 * Safely clamps an optional BGM start offset in seconds inside `[0, max(0, trackDurationSec - 2)]`.
 */
export function clampBgmStartOffsetSec(
  rawStartSec: number | undefined,
  trackDurationSec: number,
): number {
  if (typeof rawStartSec !== 'number' || !Number.isFinite(rawStartSec) || rawStartSec <= 0) {
    return 0;
  }
  if (!Number.isFinite(trackDurationSec) || trackDurationSec <= 2) {
    return 0;
  }
  return Number(Math.max(0, Math.min(trackDurationSec - 2, rawStartSec)).toFixed(3));
}

export interface SilenceTrimResult {
  buffer: AudioBuffer;
  trimmedSec: number;
  gapsTrimmed: number;
}

/**
 * Auto-Silence Trimmer:
 * Detects dead silence valleys longer than `maxGapSec` (default 0.25s) between sentences
 * inside a decoded voiceover AudioBuffer and compresses them down to a crisp natural breath
 * (`keepGapSec = 0.18s`) with smooth 10ms crossfades so there are zero clicks or dead air.
 */
export function trimLongSilenceGapsInVoiceBuffer(
  voiceBuffer: AudioBuffer,
  maxGapSec = 0.25,
  keepGapSec = 0.18,
): SilenceTrimResult {
  const sampleRate = voiceBuffer.sampleRate;
  const totalSamples = voiceBuffer.length;
  const numChannels = voiceBuffer.numberOfChannels;
  if (totalSamples < sampleRate * 0.6 || numChannels < 1) {
    return { buffer: voiceBuffer, trimmedSec: 0, gapsTrimmed: 0 };
  }

  const ch0 = voiceBuffer.getChannelData(0);
  const frameLen = Math.max(128, Math.round(sampleRate * 0.01)); // 10ms analysis frame
  const totalFrames = Math.ceil(totalSamples / frameLen);
  const silenceThresholdRms = 0.01; // ~ -40 dBFS

  // Identify silent runs
  const isSilentFrame = new Uint8Array(totalFrames);
  for (let f = 0; f < totalFrames; f++) {
    const start = f * frameLen;
    const end = Math.min(totalSamples, start + frameLen);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const v = ch0[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    isSilentFrame[f] = rms < silenceThresholdRms ? 1 : 0;
  }

  // Build list of sample ranges [startSample, endSample) to keep
  const minGapFrames = Math.max(1, Math.round(maxGapSec / (frameLen / sampleRate)));
  const keepFramesTotal = Math.max(2, Math.round(keepGapSec / (frameLen / sampleRate)));
  const keepHalfA = Math.floor(keepFramesTotal / 2);
  const keepHalfB = keepFramesTotal - keepHalfA;

  const segments: Array<{ start: number; end: number }> = [];
  let cursorFrame = 0;
  let gapsTrimmed = 0;

  let f = 0;
  while (f < totalFrames) {
    if (isSilentFrame[f] === 1) {
      const runStart = f;
      while (f < totalFrames && isSilentFrame[f] === 1) f++;
      const runLen = f - runStart;

      // Trim leading silence > 0.12s, trailing silence > 0.20s, and internal gaps > maxGapSec
      const isLeading = runStart === 0;
      const isTrailing = f >= totalFrames;

      if (!isLeading && !isTrailing && runLen > minGapFrames) {
        const cutStartFrame = runStart + keepHalfA;
        const cutEndFrame = f - keepHalfB;
        if (cutEndFrame > cutStartFrame) {
          const segStart = cursorFrame * frameLen;
          const segEnd = Math.min(totalSamples, cutStartFrame * frameLen);
          if (segEnd > segStart) {
            segments.push({ start: segStart, end: segEnd });
          }
          cursorFrame = cutEndFrame;
          gapsTrimmed += 1;
        }
      } else if (isLeading && runLen > Math.round(0.14 / (frameLen / sampleRate))) {
        cursorFrame = Math.max(0, f - 4);
        gapsTrimmed += 1;
      } else if (isTrailing && runLen > minGapFrames) {
        const segStart = cursorFrame * frameLen;
        const segEnd = Math.min(totalSamples, (runStart + Math.min(runLen, 16)) * frameLen);
        if (segEnd > segStart) {
          segments.push({ start: segStart, end: segEnd });
        }
        cursorFrame = totalFrames;
        gapsTrimmed += 1;
      }
    } else {
      f++;
    }
  }

  if (cursorFrame < totalFrames) {
    const segStart = cursorFrame * frameLen;
    if (totalSamples > segStart) {
      segments.push({ start: segStart, end: totalSamples });
    }
  }

  if (gapsTrimmed === 0 || segments.length === 0) {
    return { buffer: voiceBuffer, trimmedSec: 0, gapsTrimmed: 0 };
  }

  const outLen = segments.reduce((sum, seg) => sum + (seg.end - seg.start), 0);
  if (outLen <= Math.round(sampleRate * 0.25) || outLen >= totalSamples - Math.round(sampleRate * 0.05)) {
    return { buffer: voiceBuffer, trimmedSec: 0, gapsTrimmed: 0 };
  }

  let outBuf: AudioBuffer | null = null;
  if (typeof AudioBuffer === 'function') {
    try {
      outBuf = new AudioBuffer({
        numberOfChannels: numChannels,
        length: outLen,
        sampleRate,
      });
    } catch {
      outBuf = null;
    }
  }
  if (!outBuf) {
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.OfflineAudioContext ||
          (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
            .webkitOfflineAudioContext
        : undefined;
    if (!AudioCtx) {
      return { buffer: voiceBuffer, trimmedSec: 0, gapsTrimmed: 0 };
    }
    const tempCtx = new AudioCtx(numChannels, outLen, sampleRate);
    outBuf = tempCtx.createBuffer(numChannels, outLen, sampleRate);
  }
  const fadeSamples = Math.min(Math.round(sampleRate * 0.01), 512);

  for (let ch = 0; ch < numChannels; ch++) {
    const src = voiceBuffer.getChannelData(ch);
    const dst = outBuf.getChannelData(ch);
    let writePos = 0;

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      const len = seg.end - seg.start;
      dst.set(src.subarray(seg.start, seg.end), writePos);

      // Gentle 10ms fade-in/out at splice boundaries so cuts are 100% click-free
      const localFade = Math.min(fadeSamples, Math.floor(len / 3));
      if (sIdx > 0 && localFade > 4) {
        for (let i = 0; i < localFade; i++) {
          dst[writePos + i] *= i / localFade;
        }
      }
      if (sIdx < segments.length - 1 && localFade > 4) {
        for (let i = 0; i < localFade; i++) {
          dst[writePos + len - 1 - i] *= i / localFade;
        }
      }
      writePos += len;
    }
  }

  return {
    buffer: outBuf,
    trimmedSec: Math.max(0, (totalSamples - outLen) / sampleRate),
    gapsTrimmed,
  };
}

export const TARGET_RMS_MINUS_14_LUFS = 0.1995; // -14 dBFS / LUFS broadcast RMS target
export const MASTER_PEAK_CEILING = 0.96; // Soft brickwall true-peak ceiling (-0.35 dBFS)

export function measureActiveAudioRms(samples: Float32Array, gateThreshold = 0.004): number {
  if (!samples || samples.length === 0) return 0;
  let sumSq = 0;
  let activeCount = 0;
  const step = Math.max(1, Math.floor(samples.length / 48_000));
  for (let i = 0; i < samples.length; i += step) {
    const v = samples[i];
    if (Math.abs(v) > gateThreshold) {
      sumSq += v * v;
      activeCount += 1;
    }
  }
  if (activeCount >= 8) {
    return Math.sqrt(sumSq / activeCount);
  }
  // Fallback to unweighted RMS for short buffers
  let allSq = 0;
  for (let i = 0; i < samples.length; i++) {
    allSq += samples[i] * samples[i];
  }
  return Math.sqrt(allSq / Math.max(1, samples.length));
}

export function measureAudioDbfsLufs(samples: Float32Array, gateThreshold = 0.004): number {
  const rms = measureActiveAudioRms(samples, gateThreshold);
  if (rms <= 1e-6) return -120;
  return Number((20 * Math.log10(rms)).toFixed(2));
}

/**
 * Deterministic multi-channel -14 LUFS loudness normalizer & soft tanh limiter.
 * Balances stereo/mono tracks cleanly around ~-14 LUFS (~0.1995 active RMS) without digital clipping.
 */
export function applySoftLimiterAndNormalizeMinus14Lufs(
  channels: Float32Array[],
  targetRms = TARGET_RMS_MINUS_14_LUFS,
  peakCeiling = MASTER_PEAK_CEILING,
): { appliedGain: number; peakBefore: number; peakAfter: number; lufsAfter: number } {
  if (!channels || channels.length === 0 || channels[0].length === 0) {
    return { appliedGain: 1, peakBefore: 0, peakAfter: 0, lufsAfter: -120 };
  }
  let peakBefore = 0;
  let sumRmsSq = 0;
  for (const ch of channels) {
    const r = measureActiveAudioRms(ch, 0.004);
    sumRmsSq += r * r;
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > peakBefore) peakBefore = a;
    }
  }
  const avgRms = Math.sqrt(sumRmsSq / channels.length);
  const rawGain = avgRms > 0.002 ? targetRms / avgRms : 1.0;
  const appliedGain = Math.max(0.55, Math.min(2.8, rawGain));
  const softKnee = Math.max(0.75, peakCeiling - 0.12);
  const headRoom = Math.max(0.04, peakCeiling - softKnee);

  let peakAfter = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const scaled = ch[i] * appliedGain;
      const absS = Math.abs(scaled);
      let limited = scaled;
      if (absS > softKnee) {
        const sign = scaled < 0 ? -1 : 1;
        const excess = absS - softKnee;
        limited = sign * (softKnee + Math.tanh(excess / headRoom) * headRoom);
      }
      if (limited > peakCeiling) limited = peakCeiling;
      else if (limited < -peakCeiling) limited = -peakCeiling;
      ch[i] = limited;
      const absOut = Math.abs(limited);
      if (absOut > peakAfter) peakAfter = absOut;
    }
  }
  return {
    appliedGain: Number(appliedGain.toFixed(4)),
    peakBefore: Number(peakBefore.toFixed(4)),
    peakAfter: Number(peakAfter.toFixed(4)),
    lufsAfter: measureAudioDbfsLufs(channels[0], 0.004),
  };
}

export async function buildMasterStudioAudioMix(
  params: MasterStudioAudioMixParams,
): Promise<AudioBuffer | null> {
  const {
    voiceBuffer,
    voiceGender = 'dialogue',
    bgmMode,
    bgmEnabled = true,
    decodedBgmBuffer = null,
    bgmStartSec = 0,
    enableAutoSfx = true,
    sfxCues = [],
    sfxEvents = [],
    ambientBed = null,
    ducking: rawDucking = null,
    totalDurationSec,
    leadInSec,
    visualPreset,
    narrationText = '',
    shotBgmSegments = [],
    masteringCurve = 'transparent_broadcast_14lufs',
    speechCadence = 1.0,
  } = params;

  const ducking = normalizeAudioDucking(rawDucking);
  const normalizedAmbientBed = normalizeAmbientBed(ambientBed);
  const normalizedSfxEventCues = normalizeSfxEventsToCues(sfxEvents, totalDurationSec);
  const combinedSfxCues =
    normalizedSfxEventCues.length > 0
      ? [...(enableAutoSfx ? sfxCues : []), ...normalizedSfxEventCues]
      : enableAutoSfx
        ? sfxCues
        : [];

  const isBgmExplicitlyOff = bgmEnabled === false || bgmMode === 'none';
  const effectiveBgmMode: BgmMode = isBgmExplicitlyOff ? 'none' : bgmMode;
  const effectiveMood = isBgmExplicitlyOff
    ? null
    : resolveEffectiveBgmMood(effectiveBgmMode, visualPreset, narrationText);
  const resolvedShotMoodSpans =
    !isBgmExplicitlyOff &&
    !(effectiveBgmMode === 'upload_bgm' && decodedBgmBuffer) &&
    shotBgmSegments.length > 0
      ? coalesceShotBgmMoodSegments(shotBgmSegments, totalDurationSec, effectiveMood)
      : [];
  const hasPerShotProceduralBgm =
    !isBgmExplicitlyOff && resolvedShotMoodSpans.some((s) => s.mood !== null);
  const hasBgm =
    !isBgmExplicitlyOff &&
    (Boolean(effectiveMood) ||
      hasPerShotProceduralBgm ||
      (effectiveBgmMode === 'upload_bgm' && Boolean(decodedBgmBuffer)));
  const hasSfx = combinedSfxCues.length > 0;
  const hasAmbientBed = Boolean(normalizedAmbientBed);

  if (!voiceBuffer && !hasBgm && !hasSfx && !hasAmbientBed) return null;

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  if (!OfflineCtx) return voiceBuffer;

  const sampleRate = voiceBuffer?.sampleRate || 48_000;
  const channels = 2;
  const totalSamples = Math.max(1, Math.ceil(totalDurationSec * sampleRate));
  const offline = new OfflineCtx(channels, totalSamples, sampleRate);

  // Two-stage -14 LUFS broadcast mastering bus: gentle RMS glue compressor -> soft peak limiter
  const masterLeveler = offline.createDynamicsCompressor();
  masterLeveler.threshold.value = -14;
  masterLeveler.knee.value = 10;
  masterLeveler.ratio.value = 2.4;
  masterLeveler.attack.value = 0.008;
  masterLeveler.release.value = 0.14;

  const masterLimiter = offline.createDynamicsCompressor();
  masterLimiter.threshold.value = -1.2;
  masterLimiter.knee.value = 6;
  masterLimiter.ratio.value = 8;
  masterLimiter.attack.value = 0.002;
  masterLimiter.release.value = 0.08;

  const safeTotalDur = Math.max(0.05, totalDurationSec);
  const safeLeadInSec = Math.max(0, Math.min(leadInSec, Math.max(0, safeTotalDur - 0.02)));

  // Smooth 0.15s master fade-in at t = 0 prevents any initial click/pop, plus gentle 40ms tail de-click
  const masterOutGain = offline.createGain();
  const fadeInEnd = Math.min(0.15, safeTotalDur * 0.25);
  masterOutGain.gain.setValueAtTime(0.0001, 0);
  masterOutGain.gain.linearRampToValueAtTime(1.0, Math.min(safeTotalDur, Math.max(0.015, fadeInEnd)));
  if (safeTotalDur > 0.3) {
    const tailFadeStart = Math.min(safeTotalDur - 0.02, Math.max(fadeInEnd + 0.05, safeTotalDur - 0.045));
    const tailFadeEnd = Math.min(safeTotalDur, Math.max(tailFadeStart + 0.01, safeTotalDur - 0.004));
    masterOutGain.gain.setValueAtTime(1.0, tailFadeStart);
    masterOutGain.gain.linearRampToValueAtTime(0.0001, tailFadeEnd);
  }
  masterLeveler.connect(masterLimiter);
  masterLimiter.connect(masterOutGain);
  masterOutGain.connect(offline.destination);

  const safeCadence =
    typeof speechCadence === 'number' && Number.isFinite(speechCadence) && Math.abs(speechCadence - 1.0) > 0.015
      ? Math.max(0.85, Math.min(1.20, speechCadence))
      : 1.0;

  // 1. Voice track: Clean, natural 1.0x pitch pass-through with transparent -14 LUFS broadcast leveling
  //    (ZERO pitch-shifting, ZERO detune, ZERO metallic comb/flanger EQ, ZERO formant warping)
  if (voiceBuffer) {
    void voiceGender;
    const voiceSrc = offline.createBufferSource();
    voiceSrc.buffer = voiceBuffer;
    voiceSrc.playbackRate.value = safeCadence;
    if (voiceSrc.detune) {
      voiceSrc.detune.value = 0;
    }

    // Measure active-speech RMS (> -42 dBFS) targeting curve-adjusted broadcast level
    const ch0 = voiceBuffer.getChannelData(0);
    let activeSumSq = 0;
    let activeCount = 0;
    const step = Math.max(1, Math.floor(ch0.length / 24_000));
    for (let i = 0; i < ch0.length; i += step) {
      const s = ch0[i];
      if (Math.abs(s) > 0.008) {
        activeSumSq += s * s;
        activeCount += 1;
      }
    }
    const activeRms = activeCount > 16 ? Math.sqrt(activeSumSq / activeCount) : 0;
    const curveKey = String(masteringCurve || 'transparent_broadcast_14lufs').trim().toLowerCase();
    const targetRms =
      curveKey === 'loud_social'
        ? TARGET_RMS_MINUS_14_LUFS * 1.14
        : curveKey === 'warm_podcast'
          ? TARGET_RMS_MINUS_14_LUFS * 0.96
          : TARGET_RMS_MINUS_14_LUFS;
    const targetVoiceGain =
      activeRms > 0.01 ? Math.max(0.82, Math.min(1.65, targetRms / activeRms)) : 1.0;

    // Gentle 80Hz sub-rumble guard + optional subtle masteringCurve voicing (±1.5dB max)
    const voiceHighPass = offline.createBiquadFilter();
    voiceHighPass.type = 'highpass';
    voiceHighPass.frequency.value = 80;
    voiceHighPass.Q.value = 0.707;
    const voiceShelf = offline.createBiquadFilter();
    if (curveKey === 'warm_podcast') {
      voiceShelf.type = 'lowshelf';
      voiceShelf.frequency.value = 240;
      voiceShelf.gain.value = 1.5;
    } else if (curveKey === 'crisp_voice' || curveKey === 'loud_social') {
      voiceShelf.type = 'highshelf';
      voiceShelf.frequency.value = 3200;
      voiceShelf.gain.value = 1.4;
    } else {
      voiceShelf.type = 'peaking';
      voiceShelf.frequency.value = 1000;
      voiceShelf.gain.value = 0;
    }
    const voiceGain = offline.createGain();
    const onsetStart = Math.max(0, safeLeadInSec - 0.004);
    const onsetEnd = Math.min(safeTotalDur, safeLeadInSec + 0.018);
    voiceGain.gain.setValueAtTime(0.0001, onsetStart);
    voiceGain.gain.linearRampToValueAtTime(targetVoiceGain, Math.max(onsetStart + 0.004, onsetEnd));

    voiceSrc.connect(voiceHighPass);
    voiceHighPass.connect(voiceShelf);
    voiceShelf.connect(voiceGain);
    voiceGain.connect(masterLeveler);
    voiceSrc.start(safeLeadInSec);
    if (safeLeadInSec + voiceBuffer.duration / safeCadence > safeTotalDur + 0.01) {
      voiceSrc.stop(safeTotalDur);
    }
  }

  // 2. Warm Acoustic BGM (auto-ducked smoothly to strict 12% during active speech, ~32% swell on pauses)
  if (hasBgm) {
    const bgmBus = offline.createGain();
    const isUploadedTrack = bgmMode === 'upload_bgm' && Boolean(decodedBgmBuffer);
    // Strict 12% BGM level during speech by default (overridable via opt-in `ducking`)
    const duckedLevel = voiceBuffer ? ducking.bgmSpeechGain : 0.42;
    const swellLevel = ducking.hasExplicitBgmPauseGain
      ? ducking.bgmPauseGain
      : isUploadedTrack
        ? 0.30
        : DEFAULT_AUDIO_DUCKING.bgmPauseGain;
    const fadeOutDur = Math.min(1.0, Math.max(0.25, safeTotalDur * 0.2));
    const fadeOutStart = Math.max(0.15, safeTotalDur - fadeOutDur);
    const fadeOutEnd = Math.max(fadeOutStart + 0.04, safeTotalDur - 0.015);

    bgmBus.gain.setValueAtTime(0.0001, 0);
    bgmBus.gain.linearRampToValueAtTime(
      swellLevel,
      Math.min(0.15, safeTotalDur * 0.12),
    );

    const speechEnd = voiceBuffer
      ? computeScaledSpeechEndSec(safeLeadInSec, voiceBuffer.duration, safeCadence)
      : 0;
    let lastBgmGainTarget = swellLevel;

    if (voiceBuffer) {
      const ch0 = voiceBuffer.getChannelData(0);
      const windowSamples = Math.max(256, Math.round(voiceBuffer.sampleRate * 0.05));
      let prevSpeaking = false;

      for (let s = 0; s < ch0.length; s += windowSamples) {
        const end = Math.min(ch0.length, s + windowSamples);
        let sumSq = 0;
        for (let i = s; i < end; i++) {
          sumSq += ch0[i] * ch0[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, end - s));
        const isSpeaking = rms > 0.018;
        const t = safeLeadInSec + s / (voiceBuffer.sampleRate * safeCadence);

        if (
          t > 0.16 &&
          t < Math.min(speechEnd - 0.12, fadeOutStart - 0.05) &&
          isSpeaking !== prevSpeaking
        ) {
          lastBgmGainTarget = isSpeaking ? duckedLevel : swellLevel;
          bgmBus.gain.setTargetAtTime(
            lastBgmGainTarget,
            t,
            isSpeaking ? 0.07 : 0.2,
          );
          prevSpeaking = isSpeaking;
        }
      }

      const trailingGap = safeTotalDur - speechEnd;
      if (trailingGap > 1.35 && speechEnd < fadeOutStart - 0.1) {
        // Long outro card enabled: swell gracefully before final fade-out
        lastBgmGainTarget = swellLevel;
        bgmBus.gain.setTargetAtTime(swellLevel, speechEnd, 0.18);
      }
    }

    // Smooth linear BGM fade-out to exact silence right at the end of the final shot (zero click / overhang)
    const gainParam = bgmBus.gain as AudioParam & {
      cancelAndHoldAtTime?: (cancelTime: number) => AudioParam;
    };
    if (typeof gainParam.cancelAndHoldAtTime === 'function') {
      gainParam.cancelAndHoldAtTime(fadeOutStart);
    } else {
      bgmBus.gain.cancelScheduledValues(fadeOutStart);
      bgmBus.gain.setValueAtTime(lastBgmGainTarget, fadeOutStart);
    }
    bgmBus.gain.linearRampToValueAtTime(0.0001, fadeOutEnd);
    bgmBus.connect(masterLeveler);

    if (isUploadedTrack && decodedBgmBuffer) {
      scheduleCrossfadedLoopingBgm(offline, bgmBus, decodedBgmBuffer, safeTotalDur, 1.5, bgmStartSec);
    } else if (hasPerShotProceduralBgm) {
      schedulePerShotCrossfadedProceduralBgm(offline, bgmBus, resolvedShotMoodSpans, safeTotalDur);
    } else if (effectiveMood) {
      renderProceduralMoodIntoBus(offline, bgmBus, effectiveMood, safeTotalDur);
    }
  }

  // 3. Procedural SFX Layer with Automatic Voice-Over Ducking (~30% attenuation during active speech)
  if (hasSfx) {
    const sfxBus = offline.createGain();
    sfxBus.gain.setValueAtTime(1.0, 0);

    if (voiceBuffer) {
      const ch0 = voiceBuffer.getChannelData(0);
      const windowSamples = Math.max(256, Math.round(voiceBuffer.sampleRate * 0.05));
      const speechEnd = computeScaledSpeechEndSec(safeLeadInSec, voiceBuffer.duration, safeCadence);
      let prevSpeaking = false;

      for (let s = 0; s < ch0.length; s += windowSamples) {
        const end = Math.min(ch0.length, s + windowSamples);
        let sumSq = 0;
        for (let i = s; i < end; i++) {
          sumSq += ch0[i] * ch0[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, end - s));
        const isSpeaking = rms > 0.018;
        const t = safeLeadInSec + s / (voiceBuffer.sampleRate * safeCadence);

        if (t < Math.min(speechEnd, safeTotalDur - 0.05) && isSpeaking !== prevSpeaking) {
          sfxBus.gain.setTargetAtTime(
            isSpeaking ? ducking.sfxSpeechGain : 1.0,
            t,
            isSpeaking ? 0.055 : 0.16,
          );
          prevSpeaking = isSpeaking;
        }
      }
      if (speechEnd < safeTotalDur - 0.1) {
        sfxBus.gain.setTargetAtTime(1.0, speechEnd, 0.14);
      }
    }

    sfxBus.connect(masterLeveler);
    scheduleAutoSfxCues(offline, sfxBus, combinedSfxCues, totalDurationSec);
  }

  // 4. Optional Batch 3 looping procedural ambient bed (zero external files)
  if (normalizedAmbientBed) {
    scheduleAmbientBedIntoBus(
      offline,
      masterLeveler,
      normalizedAmbientBed,
      safeTotalDur,
      voiceBuffer,
      safeLeadInSec,
      safeCadence,
    );
  }

  const renderedMix = await offline.startRendering();
  // Post-mix -14 LUFS verification + transparent soft limiter normalization without clipping
  if (voiceBuffer || hasBgm || hasAmbientBed) {
    const chArrays: Float32Array[] = [];
    for (let c = 0; c < renderedMix.numberOfChannels; c++) {
      chArrays.push(renderedMix.getChannelData(c));
    }
    applySoftLimiterAndNormalizeMinus14Lufs(
      chArrays,
      voiceBuffer ? TARGET_RMS_MINUS_14_LUFS : 0.145,
      MASTER_PEAK_CEILING,
    );
  }
  return renderedMix;
}

/**
 * Loops an imported MP4/audio BGM track across the full video timeline using smooth
 * 1.5-second equal-power crossfades between repeats so there is never an abrupt cut or click.
 */
function scheduleCrossfadedLoopingBgm(
  offline: OfflineAudioContext,
  bgmBus: AudioNode,
  bgmBuffer: AudioBuffer,
  totalDurationSec: number,
  targetCrossfadeSec = 1.5,
  bgmStartSec = 0,
): void {
  const trackDur = bgmBuffer.duration;
  if (!Number.isFinite(trackDur) || trackDur <= 0.1) return;

  const startOffsetSec = clampBgmStartOffsetSec(bgmStartSec, trackDur);
  const firstSegmentAvailDur = Math.max(0.2, trackDur - startOffsetSec);

  // Gentle mobile-friendly polish: remove muddy sub-rumble below 65Hz so voiceover stays crisp
  const hp = offline.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 65;
  hp.Q.value = 0.5;
  hp.connect(bgmBus);

  // If the remaining BGM segment from startOffsetSec already covers the full video, play one clean trimmed segment
  if (firstSegmentAvailDur >= totalDurationSec || trackDur <= 1.2) {
    const src = offline.createBufferSource();
    src.buffer = bgmBuffer;
    src.loop = firstSegmentAvailDur < totalDurationSec;
    if (startOffsetSec > 0.01) {
      const entryGain = offline.createGain();
      const fadeInDur = Math.min(0.35, Math.max(0.05, totalDurationSec * 0.25));
      entryGain.gain.setValueAtTime(0.0001, 0);
      entryGain.gain.linearRampToValueAtTime(1.0, fadeInDur);
      src.connect(entryGain);
      entryGain.connect(hp);
    } else {
      src.connect(hp);
    }
    src.start(0, startOffsetSec);
    src.stop(totalDurationSec);
    return;
  }

  const crossfadeSec = Math.min(targetCrossfadeSec, Math.max(0.35, trackDur * 0.25));

  // Build smooth equal-power fade-in & fade-out curves (sin / cos) for seamless seam energy
  const curveSamples = 64;
  const fadeInCurve = new Float32Array(curveSamples);
  const fadeOutCurve = new Float32Array(curveSamples);
  for (let i = 0; i < curveSamples; i++) {
    const p = i / (curveSamples - 1);
    fadeInCurve[i] = Math.sin(p * Math.PI * 0.5);
    fadeOutCurve[i] = Math.cos(p * Math.PI * 0.5);
  }

  let cursor = 0;
  let segIdx = 0;
  while (cursor < totalDurationSec && segIdx < 120) {
    const src = offline.createBufferSource();
    src.buffer = bgmBuffer;
    const segOffset = segIdx === 0 ? startOffsetSec : 0;
    const segPlayableDur = Math.max(0.4, trackDur - segOffset);
    const localCrossfade = Math.min(crossfadeSec, Math.max(0.25, segPlayableDur * 0.28));
    const stepSec = Math.max(0.5, segPlayableDur - localCrossfade);

    const segGain = offline.createGain();
    const segEnd = Math.min(totalDurationSec, cursor + segPlayableDur);
    const needsNextLoop = cursor + segPlayableDur < totalDurationSec - 0.05;

    if (segIdx === 0) {
      if (startOffsetSec > 0.01) {
        const entryFade = Math.min(0.35, Math.max(0.05, segEnd - cursor));
        segGain.gain.setValueAtTime(0.0001, 0);
        segGain.gain.linearRampToValueAtTime(1.0, entryFade);
      } else {
        segGain.gain.setValueAtTime(1.0, 0);
      }
    } else {
      const fadeInDur = Math.min(localCrossfade, Math.max(0.1, segEnd - cursor));
      segGain.gain.setValueAtTime(0.0001, cursor);
      segGain.gain.setValueCurveAtTime(fadeInCurve, cursor, fadeInDur);
    }

    if (needsNextLoop) {
      const fadeOutStart = Math.max(cursor + 0.1, cursor + segPlayableDur - localCrossfade);
      const fadeOutDur = Math.min(localCrossfade, Math.max(0.1, segEnd - fadeOutStart));
      segGain.gain.setValueCurveAtTime(fadeOutCurve, fadeOutStart, fadeOutDur);
    }

    src.connect(segGain);
    segGain.connect(hp);
    src.start(cursor, segOffset);
    src.stop(segEnd);

    cursor += stepSec;
    segIdx += 1;
  }
}
