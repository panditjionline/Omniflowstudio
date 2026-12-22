import { VisualPresetId } from '../data/creatorPresets';
import { BrowserMotionThemeId } from './motionThemes';

export type BgmLibraryMoodTag =
  | 'calm_flute'
  | 'cosmic_mystery'
  | 'editorial_panchang'
  | 'dramatic_2d';

export interface BgmLibraryMoodMeta {
  id: BgmLibraryMoodTag;
  label: string;
  badgeClass: string;
  description: string;
}

export const BGM_LIBRARY_MOODS: readonly BgmLibraryMoodMeta[] = [
  {
    id: 'calm_flute',
    label: 'Calm Flute',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
    description: 'Soothing flute, tanpura & peaceful devotional instrumentals',
  },
  {
    id: 'cosmic_mystery',
    label: 'Cosmic Mystery',
    badgeClass: 'border-violet-500/40 bg-violet-500/15 text-violet-200',
    description: 'Deep planetary pads, ambient space & suspense textures',
  },
  {
    id: 'editorial_panchang',
    label: 'Editorial Panchang',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
    description: 'Clean steady pulse for daily Panchang, facts & educational explainers',
  },
  {
    id: 'dramatic_2d',
    label: 'Dramatic 2D',
    badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-200',
    description: 'High-contrast energy, cinematic percussion & anime/dramatic tension',
  },
] as const;

export function getBgmMoodMeta(mood: BgmLibraryMoodTag): BgmLibraryMoodMeta {
  return BGM_LIBRARY_MOODS.find((m) => m.id === mood) || BGM_LIBRARY_MOODS[0];
}

export interface BgmLibraryTrack {
  id: string;
  name: string;
  originalFileName: string;
  sourceType: 'mp4_video' | 'webm_video' | 'audio';
  extractionMethod: 'decodeAudioData' | 'video_capture_fallback' | 'direct_audio';
  mood: BgmLibraryMoodTag;
  containsVocals: boolean;
  vocalScore: number;
  vocalReason?: string;
  durationSec: number;
  sizeBytes: number;
  mimeType: string;
  blob: Blob;
  createdAt: string;
}

export interface BatchImportProgress {
  currentIndex: number;
  total: number;
  fileName: string;
  stage: 'decoding' | 'fallback_capture' | 'analyzing' | 'saving';
}

export interface BatchImportSummary {
  imported: BgmLibraryTrack[];
  failed: Array<{ fileName: string; reason: string }>;
  vocalFlaggedCount: number;
}

export const BGM_LIBRARY_CHANGED_EVENT = 'omniflow-bgm-library-changed';

const DB_NAME = 'omniflow_bgm_library_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'bgm_tracks';

const SMART_AUTO_SELECT_KEY = 'omniflow_smart_auto_select_bgm_v1';
const SELECTED_LIBRARY_TRACK_KEY = 'omniflow_selected_bgm_library_track_v1';

// Cap extracted WAV length for huge MP4 files so IndexedDB stays fast & mobile-friendly
const MAX_EXTRACTED_BGM_SEC = 75;
const TARGET_WAV_SAMPLE_RATE = 22_050;

function notifyLibraryChanged(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BGM_LIBRARY_CHANGED_EVENT));
    }
  } catch {
    // ignore
  }
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open BGM Library IndexedDB'));
  });
}

export async function loadBgmLibraryTracks(): Promise<BgmLibraryTrack[]> {
  try {
    const db = await openLibraryDb();
    const tracks = await new Promise<BgmLibraryTrack[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result as BgmLibraryTrack[]) || [];
        const valid = list
          .filter((item) => item && item.id && item.blob instanceof Blob && item.blob.size > 0)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        resolve(valid);
      };
      req.onerror = () => reject(req.error || new Error('Failed to read BGM library'));
    });
    db.close();
    return tracks;
  } catch {
    return [];
  }
}

export async function saveBgmLibraryTrack(track: BgmLibraryTrack): Promise<void> {
  const db = await openLibraryDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save BGM track'));
  });
  db.close();
  notifyLibraryChanged();
}

export async function updateBgmLibraryTrackMeta(
  trackId: string,
  patch: Partial<Pick<BgmLibraryTrack, 'mood' | 'containsVocals' | 'name'>>,
): Promise<BgmLibraryTrack | null> {
  try {
    const db = await openLibraryDb();
    const updated = await new Promise<BgmLibraryTrack | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(trackId);
      getReq.onsuccess = () => {
        const existing = getReq.result as BgmLibraryTrack | undefined;
        if (!existing) {
          resolve(null);
          return;
        }
        const next: BgmLibraryTrack = {
          ...existing,
          ...patch,
          vocalReason:
            patch.containsVocals === false
              ? 'Marked instrumental by user'
              : patch.containsVocals === true
                ? existing.vocalReason || 'Flagged as vocal by user'
                : existing.vocalReason,
        };
        store.put(next);
        tx.oncomplete = () => resolve(next);
      };
      getReq.onerror = () => reject(getReq.error || new Error('Failed to read track'));
      tx.onerror = () => reject(tx.error || new Error('Failed to update track'));
    });
    db.close();
    if (updated) notifyLibraryChanged();
    return updated;
  } catch {
    return null;
  }
}

export async function deleteBgmLibraryTrack(trackId: string): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(trackId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete track'));
    });
    db.close();
    if (loadSelectedLibraryTrackId() === trackId) {
      saveSelectedLibraryTrackId(null);
    }
    notifyLibraryChanged();
  } catch {
    // ignore
  }
}

export function loadSmartAutoSelectBgm(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    const raw = window.localStorage.getItem(SMART_AUTO_SELECT_KEY);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export function saveSmartAutoSelectBgm(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SMART_AUTO_SELECT_KEY, enabled ? '1' : '0');
    }
  } catch {
    // ignore
  }
  notifyLibraryChanged();
}

export function loadSelectedLibraryTrackId(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(SELECTED_LIBRARY_TRACK_KEY) || null;
  } catch {
    return null;
  }
}

export function saveSelectedLibraryTrackId(id: string | null): void {
  try {
    if (typeof window !== 'undefined') {
      if (id) {
        window.localStorage.setItem(SELECTED_LIBRARY_TRACK_KEY, id);
      } else {
        window.localStorage.removeItem(SELECTED_LIBRARY_TRACK_KEY);
      }
    }
  } catch {
    // ignore
  }
  notifyLibraryChanged();
}

// ---------- Compact 16-bit WAV Encoder (100% Universal Browser Audio Playback & Decode) ----------

function encodeAudioBufferToCompactWavBlob(
  buffer: AudioBuffer,
  maxDurationSec = MAX_EXTRACTED_BGM_SEC,
  targetSampleRate = TARGET_WAV_SAMPLE_RATE,
): Blob {
  const srcSr = buffer.sampleRate;
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const effDuration = Math.min(buffer.duration, maxDurationSec);
  const outSr = Math.min(srcSr, targetSampleRate);
  const outFrames = Math.max(1, Math.floor(effDuration * outSr));
  const step = srcSr / outSr;

  const srcChannels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    srcChannels.push(buffer.getChannelData(c));
  }

  const dataByteLen = outFrames * numChannels * 2;
  const ab = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(ab);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, outSr, true);
  view.setUint32(28, outSr * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLen, true);

  let pos = 44;
  for (let i = 0; i < outFrames; i++) {
    const srcPos = i * step;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(buffer.length - 1, idx0 + 1);
    const frac = srcPos - idx0;

    for (let c = 0; c < numChannels; c++) {
      const chData = srcChannels[c];
      const s0 = chData[idx0] ?? 0;
      const s1 = chData[idx1] ?? s0;
      const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
      view.setInt16(pos, sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff), true);
      pos += 2;
    }
  }

  return new Blob([ab], { type: 'audio/wav' });
}

// ---------- Hidden Silent <video> Audio Capture Fallback ----------

async function captureAudioViaHiddenVideoFallback(
  file: File,
  audioCtx: AudioContext,
  maxCaptureSec = 32,
): Promise<{ blob: Blob; decoded: AudioBuffer | null; durationSec: number }> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Hidden video capture fallback is unsupported in this browser.');
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.dataset.omniInternalCapture = 'true';
  video.src = objectUrl;
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';
  // Keep video visually hidden off-screen
  video.style.position = 'fixed';
  video.style.left = '-9999px';
  video.style.top = '-9999px';
  video.style.width = '1px';
  video.style.height = '1px';
  video.style.opacity = '0';
  video.style.pointerEvents = 'none';
  document.body.appendChild(video);

  let sourceNode: MediaElementAudioSourceNode | null = null;
  let silentSink: GainNode | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Video metadata timeout')), 10_000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not load video file'));
      };
    });

    const videoDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 18;
    const captureTargetSec = Math.min(videoDuration, maxCaptureSec);

    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => undefined);
    }

    // Route video audio into MediaStreamAudioDestinationNode WITHOUT audible speaker playback
    // (connecting a 0-gain sink keeps Chrome's audio graph pumping while remaining 100% muted to the user!)
    const dest = audioCtx.createMediaStreamDestination();
    sourceNode = audioCtx.createMediaElementSource(video);
    sourceNode.connect(dest);

    silentSink = audioCtx.createGain();
    silentSink.gain.value = 0;
    sourceNode.connect(silentSink);
    silentSink.connect(audioCtx.destination);

    const stream = dest.stream;
    const preferredMimes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    const chosenMime = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const recorder = chosenMime
      ? new MediaRecorder(stream, { mimeType: chosenMime, audioBitsPerSecond: 128_000 })
      : new MediaRecorder(stream);

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const recordedBlob = await new Promise<Blob>((resolve, reject) => {
      let stopped = false;
      const finish = () => {
        if (stopped) return;
        stopped = true;
        try {
          video.pause();
        } catch {
          // ignore
        }
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };

      const hardTimer = window.setTimeout(finish, Math.ceil(captureTargetSec * 1000) + 600);
      video.onended = () => {
        window.clearTimeout(hardTimer);
        finish();
      };
      recorder.onerror = () => {
        window.clearTimeout(hardTimer);
        reject(new Error('MediaRecorder audio capture failed'));
      };
      recorder.onstop = () => {
        window.clearTimeout(hardTimer);
        const outBlob = new Blob(chunks, { type: chosenMime || 'audio/webm' });
        if (outBlob.size <= 0) {
          reject(new Error('Captured audio track was empty (video may have no audio track)'));
        } else {
          resolve(outBlob);
        }
      };

      recorder.start(250);
      video.muted = false;
      video.volume = 1.0;
      void video.play().catch((playErr) => {
        window.clearTimeout(hardTimer);
        reject(playErr instanceof Error ? playErr : new Error('Hidden video playback blocked'));
      });
    });

    // Try decoding the captured audio so we can analyze mood/vocals & store clean WAV if possible
    let decoded: AudioBuffer | null = null;
    try {
      const ab = await recordedBlob.arrayBuffer();
      decoded = await audioCtx.decodeAudioData(ab.slice(0));
    } catch {
      decoded = null;
    }

    const finalBlob = decoded ? encodeAudioBufferToCompactWavBlob(decoded) : recordedBlob;
    return {
      blob: finalBlob,
      decoded,
      durationSec: decoded ? decoded.duration : captureTargetSec,
    };
  } finally {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // ignore
    }
    try {
      sourceNode?.disconnect();
      silentSink?.disconnect();
    } catch {
      // ignore
    }
    video.remove();
    URL.revokeObjectURL(objectUrl);
  }
}

// ---------- Fast Browser DSP Mood Auto-Tagger & Vocal Presence Detector ----------

interface AudioAnalysisResult {
  mood: BgmLibraryMoodTag;
  containsVocals: boolean;
  vocalScore: number;
  vocalReason?: string;
}

/**
 * Lightweight 4-band + syllabic envelope modulation + center-channel dominance analyzer
 * that runs in <15ms per track directly inside the browser.
 */
export function analyzeAudioForMoodAndVocals(
  buffer: AudioBuffer | null,
  fileName: string,
): AudioAnalysisResult {
  const lowerName = fileName.toLowerCase();

  // Filename cues
  const strongVocalNameHint =
    /(vocal|lyrics|lyric|singer|singing|acapella|full[\s_-]?song|mashup|rap|gana|gaana|bhajan[\s_-]?song|cover[\s_-]?song|with[\s_-]?voice|voiceover|dialogue|speech)/.test(
      lowerName,
    );
  const strongInstrumentalNameHint =
    /(instrumental|no[\s_-]?vocal|bgm|background|karaoke|flute|bansuri|tanpura|santoor|sitar|piano|violin|ambient|lofi|lo-fi|beat|loop|theme|ost|score|pad|drone|meditat)/.test(
      lowerName,
    );

  // Mood filename cues
  const fluteNameHint =
    /(flute|bansuri|tanpura|calm|peace|shanti|meditat|vedic|mantra|santoor|sitar|temple|devotional|acoustic|soft|relax|krishna|morning|healing)/.test(
      lowerName,
    );
  const cosmicNameHint =
    /(cosmic|mystery|space|astro|graha|planet|dark|suspense|deep|ethereal|shani|rahu|ketu|universe|night|galaxy|nebula|mystic|occult|shadow|secret)/.test(
      lowerName,
    );
  const panchangNameHint =
    /(panchang|editorial|news|fact|corporate|business|finance|clean|study|lofi|lo-fi|chill|tithi|rashifal|horoscope|daily|minimal|rhodes|keys|podcast)/.test(
      lowerName,
    );
  const dramaticNameHint =
    /(dramatic|anime|epic|action|intense|cinematic|rise|battle|trailer|hero|power|storm|fast|trap|cyber|tech|phonk|bass|hype|motivation|war|fight)/.test(
      lowerName,
    );

  if (!buffer || buffer.length < 2048) {
    const fallbackMood: BgmLibraryMoodTag = dramaticNameHint
      ? 'dramatic_2d'
      : cosmicNameHint
        ? 'cosmic_mystery'
        : panchangNameHint
          ? 'editorial_panchang'
          : 'calm_flute';
    return {
      mood: fallbackMood,
      containsVocals: strongVocalNameHint && !strongInstrumentalNameHint,
      vocalScore: strongVocalNameHint ? 0.85 : 0.15,
      vocalReason: strongVocalNameHint ? 'Filename indicates vocals/lyrics' : undefined,
    };
  }

  const sr = buffer.sampleRate;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const totalSamples = ch0.length;

  // Sample up to 4 evenly spaced 2.5-second slices across the track for fast, accurate coverage
  const sliceLen = Math.min(totalSamples, Math.floor(sr * 2.4));
  const sliceOffsets =
    totalSamples > sliceLen * 3
      ? [
          Math.floor(totalSamples * 0.12),
          Math.floor(totalSamples * 0.36),
          Math.floor(totalSamples * 0.6),
          Math.floor(totalSamples * 0.8),
        ]
      : [0];

  // 1-pole IIR split coefficients for 4 acoustic bands:
  // Low (<260Hz), LowMid (260-1100Hz), VocalFormant (1100-3400Hz), High (>3400Hz)
  const alphaLow = 1 - Math.exp((-2 * Math.PI * 260) / sr);
  const alphaMid = 1 - Math.exp((-2 * Math.PI * 1100) / sr);
  const alphaVoc = 1 - Math.exp((-2 * Math.PI * 3400) / sr);

  let sumSqTotal = 0;
  let sumLowSq = 0;
  let sumLowMidSq = 0;
  let sumVocSq = 0;
  let sumHighSq = 0;
  let sumMidStereoSq = 0;
  let sumSideStereoSq = 0;
  let zcrCount = 0;
  let sampleCount = 0;

  // Track short 40ms frame RMS values to measure transient punch & 3-7Hz syllabic vocal modulation
  const frameStep = Math.max(256, Math.floor(sr * 0.04)); // 25 Hz envelope rate
  const vocalBandEnv: number[] = [];
  const totalEnv: number[] = [];

  for (const rawStart of sliceOffsets) {
    const start = Math.max(0, Math.min(totalSamples - sliceLen, rawStart));
    const end = Math.min(totalSamples, start + sliceLen);

    let lpLow = 0;
    let lpMid = 0;
    let lpVoc = 0;
    let prev = ch0[start] || 0;

    let frameTotSq = 0;
    let frameVocSq = 0;
    let frameN = 0;

    for (let i = start; i < end; i++) {
      const l = ch0[i];
      const r = ch1 ? ch1[i] : l;
      const mono = 0.5 * (l + r);
      const side = 0.5 * (l - r);

      sumSqTotal += mono * mono;
      sumMidStereoSq += mono * mono;
      sumSideStereoSq += side * side;

      if ((mono >= 0 && prev < 0) || (mono < 0 && prev >= 0)) {
        zcrCount += 1;
      }
      prev = mono;

      lpLow += alphaLow * (mono - lpLow);
      lpMid += alphaMid * (mono - lpMid);
      lpVoc += alphaVoc * (mono - lpVoc);

      const bandLow = lpLow;
      const bandLowMid = lpMid - lpLow;
      const bandVoc = lpVoc - lpMid;
      const bandHigh = mono - lpVoc;

      sumLowSq += bandLow * bandLow;
      sumLowMidSq += bandLowMid * bandLowMid;
      sumVocSq += bandVoc * bandVoc;
      sumHighSq += bandHigh * bandHigh;

      frameTotSq += mono * mono;
      frameVocSq += bandVoc * bandVoc;
      frameN += 1;
      sampleCount += 1;

      if (frameN >= frameStep) {
        totalEnv.push(Math.sqrt(frameTotSq / frameN));
        vocalBandEnv.push(Math.sqrt(frameVocSq / frameN));
        frameTotSq = 0;
        frameVocSq = 0;
        frameN = 0;
      }
    }
  }

  const eps = 1e-9;
  const rms = Math.sqrt(sumSqTotal / Math.max(1, sampleCount));
  const totalBandEnergy = sumLowSq + sumLowMidSq + sumVocSq + sumHighSq + eps;

  const lowRatio = sumLowSq / totalBandEnergy;
  const lowMidRatio = sumLowMidSq / totalBandEnergy;
  const vocRatio = sumVocSq / totalBandEnergy;
  const highRatio = sumHighSq / totalBandEnergy;
  const zcrPerSec = (zcrCount / Math.max(1, sampleCount)) * sr;

  // Measure transient onset density (drums/beats) and syllabic modulation depth in the vocal band
  let onsetCount = 0;
  let vocModTurns = 0;
  let vocEnvMean = 0;
  for (let i = 0; i < vocalBandEnv.length; i++) vocEnvMean += vocalBandEnv[i];
  vocEnvMean /= Math.max(1, vocalBandEnv.length);

  let vocEnvVar = 0;
  let prevDelta = 0;
  for (let i = 1; i < totalEnv.length; i++) {
    if (totalEnv[i] > totalEnv[i - 1] * 1.45 && totalEnv[i] > rms * 0.65) {
      onsetCount += 1;
    }
    const vDiff = vocalBandEnv[i] - vocalBandEnv[i - 1];
    vocEnvVar += (vocalBandEnv[i] - vocEnvMean) * (vocalBandEnv[i] - vocEnvMean);
    if (
      i > 1 &&
      Math.abs(vDiff) > vocEnvMean * 0.22 &&
      ((vDiff > 0 && prevDelta < 0) || (vDiff < 0 && prevDelta > 0))
    ) {
      vocModTurns += 1;
    }
    if (Math.abs(vDiff) > vocEnvMean * 0.1) prevDelta = vDiff;
  }

  const analyzedSec = Math.max(0.5, sampleCount / sr);
  const onsetRatePerSec = onsetCount / analyzedSec;
  const vocModRateHz = vocModTurns / (2 * analyzedSec); // syllable peaks per second
  const vocModCv = Math.sqrt(vocEnvVar / Math.max(1, vocalBandEnv.length)) / (vocEnvMean + 1e-6);

  // Center dominance in stereo tracks (lead singing sits strongly in center channel)
  const centerRatio = ch1 ? sumMidStereoSq / (sumMidStereoSq + sumSideStereoSq + eps) : 0.78;

  // ---- 1. Vocal Detection Score (0..1) ----
  let vocalScore = 0;
  const reasons: string[] = [];

  if (vocRatio > 0.22) {
    vocalScore += Math.min(0.32, (vocRatio - 0.18) * 1.15);
    if (vocRatio > 0.30) reasons.push('strong 1.1–3.4kHz vocal formant band');
  }
  if (vocModRateHz >= 2.2 && vocModRateHz <= 7.8 && vocModCv > 0.34) {
    vocalScore += Math.min(0.34, 0.16 + (vocModCv - 0.30) * 0.48);
    reasons.push('syllabic speech/singing cadence');
  }
  if (highRatio > 0.045 && highRatio < 0.35 && vocRatio > 0.19) {
    vocalScore += 0.12; // consonant sibilance presence
  }
  if (ch1 && centerRatio > 0.84 && vocRatio > 0.20) {
    vocalScore += 0.12;
  }

  // Apply filename priors carefully
  if (strongVocalNameHint) {
    vocalScore = Math.max(vocalScore + 0.45, 0.78);
    reasons.unshift('filename cue');
  }
  if (strongInstrumentalNameHint && !strongVocalNameHint) {
    vocalScore = Math.max(0, vocalScore - 0.32);
  }

  vocalScore = Math.max(0, Math.min(1, vocalScore));
  const containsVocals = vocalScore >= 0.56;

  // ---- 2. Mood Classification (4 Target Moods) ----
  let mood: BgmLibraryMoodTag;
  if (dramaticNameHint) {
    mood = 'dramatic_2d';
  } else if (cosmicNameHint) {
    mood = 'cosmic_mystery';
  } else if (panchangNameHint) {
    mood = 'editorial_panchang';
  } else if (fluteNameHint) {
    mood = 'calm_flute';
  } else {
    // Pure DSP acoustic classification across the 4 studio moods
    const scores: Record<BgmLibraryMoodTag, number> = {
      calm_flute: 0,
      cosmic_mystery: 0,
      editorial_panchang: 0,
      dramatic_2d: 0,
    };

    // Dramatic 2D: punchy transients + higher RMS + energetic high-mids
    scores.dramatic_2d +=
      (rms > 0.16 ? 1.4 : rms > 0.11 ? 0.6 : 0) +
      (onsetRatePerSec > 2.6 ? 1.8 : onsetRatePerSec > 1.7 ? 0.8 : 0) +
      (highRatio > 0.14 ? 0.9 : 0);

    // Cosmic Mystery: deep low-end sub-pad + darker timbre + low onset density
    scores.cosmic_mystery +=
      (lowRatio > 0.44 ? 1.9 : lowRatio > 0.32 ? 1.0 : 0) +
      (highRatio < 0.06 ? 1.2 : 0) +
      (onsetRatePerSec < 1.3 ? 0.8 : 0);

    // Calm Flute: warm mid-tonal focus, softer RMS, smooth low-onset melodic flow
    scores.calm_flute +=
      (lowMidRatio + vocRatio > 0.52 ? 1.3 : 0.4) +
      (rms < 0.14 ? 1.2 : 0.2) +
      (onsetRatePerSec < 1.8 ? 1.1 : 0) +
      (zcrPerSec > 450 && zcrPerSec < 2200 ? 0.7 : 0);

    // Editorial Panchang: clean balanced spectrum, steady moderate pulse
    scores.editorial_panchang +=
      (onsetRatePerSec >= 1.2 && onsetRatePerSec <= 2.9 ? 1.4 : 0.3) +
      (lowRatio >= 0.18 && lowRatio <= 0.42 ? 1.0 : 0) +
      (lowMidRatio >= 0.22 && lowMidRatio <= 0.52 ? 1.0 : 0) +
      (rms >= 0.08 && rms <= 0.2 ? 0.6 : 0);

    const ranked = (Object.entries(scores) as Array<[BgmLibraryMoodTag, number]>).sort(
      (a, b) => b[1] - a[1],
    );
    mood = ranked[0][0];
  }

  return {
    mood,
    containsVocals,
    vocalScore: Number(vocalScore.toFixed(2)),
    vocalReason: containsVocals
      ? reasons.slice(0, 2).join(' + ') || 'Detected vocal frequencies & singing cadence'
      : undefined,
  };
}

// ---------- Batch Importer (MP4 / WebM / Audio -> IndexedDB) ----------

function cleanTrackDisplayName(fileName: string): string {
  const noExt = fileName.replace(/\.[^/.]+$/, '');
  return noExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || fileName;
}

function getSourceTypeFromFile(file: File): 'mp4_video' | 'webm_video' | 'audio' {
  const lower = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();
  if (mime.includes('video/mp4') || lower.endsWith('.mp4') || lower.endsWith('.m4v') || lower.endsWith('.mov')) {
    return 'mp4_video';
  }
  if (mime.includes('video/webm') || lower.endsWith('.webm')) {
    return 'webm_video';
  }
  return 'audio';
}

export async function importMediaBatchToBgmLibrary(params: {
  files: File[];
  onProgress?: (info: BatchImportProgress) => void;
  signal?: AbortSignal;
}): Promise<BatchImportSummary> {
  const { files, onProgress, signal } = params;
  const imported: BgmLibraryTrack[] = [];
  const failed: Array<{ fileName: string; reason: string }> = [];

  if (!files.length) {
    return { imported, failed, vocalFlaggedCount: 0 };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    throw new Error('Web Audio API (AudioContext) is unavailable in this browser.');
  }

  const audioCtx = new AudioCtx();

  try {
    for (let i = 0; i < files.length; i++) {
      if (signal?.aborted) break;
      const file = files[i];
      if (!file || file.size <= 0) {
        failed.push({ fileName: file?.name || `File #${i + 1}`, reason: 'Empty file' });
        continue;
      }

      const sourceType = getSourceTypeFromFile(file);
      onProgress?.({
        currentIndex: i + 1,
        total: files.length,
        fileName: file.name,
        stage: 'decoding',
      });

      let decodedBuffer: AudioBuffer | null = null;
      let storedBlob: Blob | null = null;
      let extractionMethod: BgmLibraryTrack['extractionMethod'] =
        sourceType === 'audio' ? 'direct_audio' : 'decodeAudioData';
      let durationSec = 0;

      // Step 1: Primary fast extraction via AudioContext.decodeAudioData()
      try {
        const rawAb = await file.arrayBuffer();
        decodedBuffer = await audioCtx.decodeAudioData(rawAb.slice(0));
        durationSec = decodedBuffer.duration;

        if (sourceType === 'audio' && file.size <= 6 * 1024 * 1024) {
          // Keep compact uploaded MP3/M4A/WAV directly to preserve minimal storage footprint
          storedBlob = file;
          extractionMethod = 'direct_audio';
        } else {
          // Strip video frames completely — store ONLY the compact extracted WAV audio track!
          storedBlob = encodeAudioBufferToCompactWavBlob(decodedBuffer);
          extractionMethod = 'decodeAudioData';
        }
      } catch {
        // Step 2: Hidden muted <video> capture fallback for MP4/WebM containers that fail direct decodeAudioData
        if (sourceType !== 'audio') {
          onProgress?.({
            currentIndex: i + 1,
            total: files.length,
            fileName: file.name,
            stage: 'fallback_capture',
          });
          try {
            const captured = await captureAudioViaHiddenVideoFallback(file, audioCtx);
            storedBlob = captured.blob;
            decodedBuffer = captured.decoded;
            durationSec = captured.durationSec;
            extractionMethod = 'video_capture_fallback';
          } catch (fbErr) {
            failed.push({
              fileName: file.name,
              reason:
                fbErr instanceof Error
                  ? fbErr.message
                  : 'Could not extract audio track from MP4 file',
            });
            continue;
          }
        } else {
          failed.push({
            fileName: file.name,
            reason: 'Unsupported or corrupted audio file',
          });
          continue;
        }
      }

      if (!storedBlob || storedBlob.size <= 0) {
        failed.push({ fileName: file.name, reason: 'Extracted audio buffer was empty' });
        continue;
      }

      onProgress?.({
        currentIndex: i + 1,
        total: files.length,
        fileName: file.name,
        stage: 'analyzing',
      });

      const analysis = analyzeAudioForMoodAndVocals(decodedBuffer, file.name);

      onProgress?.({
        currentIndex: i + 1,
        total: files.length,
        fileName: file.name,
        stage: 'saving',
      });

      const track: BgmLibraryTrack = {
        id: `bgm_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
        name: cleanTrackDisplayName(file.name),
        originalFileName: file.name,
        sourceType,
        extractionMethod,
        mood: analysis.mood,
        containsVocals: analysis.containsVocals,
        vocalScore: analysis.vocalScore,
        vocalReason: analysis.vocalReason,
        durationSec: Math.max(1, Number((durationSec || 15).toFixed(1))),
        sizeBytes: storedBlob.size,
        mimeType: storedBlob.type || 'audio/wav',
        blob: storedBlob,
        createdAt: new Date().toISOString(),
      };

      try {
        await saveBgmLibraryTrack(track);
        imported.push(track);
      } catch (saveErr) {
        failed.push({
          fileName: file.name,
          reason:
            saveErr instanceof Error
              ? saveErr.message
              : 'IndexedDB storage limit reached — delete older tracks to free space',
        });
      }
    }
  } finally {
    await audioCtx.close().catch(() => undefined);
  }

  return {
    imported,
    failed,
    vocalFlaggedCount: imported.filter((t) => t.containsVocals).length,
  };
}

// ---------- Smart Auto-Select Matcher (Skips All Vocal-Flagged Tracks) ----------

export function inferTargetLibraryMood(params: {
  visualPreset: VisualPresetId;
  motionTheme?: BrowserMotionThemeId;
  narrationText?: string;
  topic?: string;
}): BgmLibraryMoodTag {
  const { visualPreset, motionTheme, narrationText = '', topic = '' } = params;
  const combined = `${topic} ${narrationText}`.toLowerCase();

  if (
    motionTheme === 'anime-dramatic' ||
    /(dramatic|anime|epic|action|warning|alert|urgent|storm|battle|powerful|motivation|ताकत|खतरा|तूफान|युद्ध|चौंकाने)/.test(
      combined,
    )
  ) {
    return 'dramatic_2d';
  }

  if (
    visualPreset === 'storytelling' ||
    /(mystery|secret|cosmic|space|universe|shani|rahu|ketu|graha|planet|dark|hidden|ancient|रहस्य|शनि|राहु|केतु|अंतरिक्ष|ग्रह|गुप्त|राज)/.test(
      combined,
    )
  ) {
    return 'cosmic_mystery';
  }

  if (
    visualPreset === 'educational' ||
    visualPreset === 'finance_facts' ||
    /(panchang|tithi|rashifal|horoscope|daily|news|fact|finance|money|business|muhurat|पंचांग|तिथि|राशिफल|मुहूर्त|तथ्य|पैसा|निवेश)/.test(
      combined,
    )
  ) {
    return 'editorial_panchang';
  }

  if (
    visualPreset === 'vedic_astrology' ||
    /(flute|vedic|mantra|upay|diya|lakshmi|shukra|vivah|kundali|temple|peace|calm|उपाय|शुक्र|लक्ष्मी|दीपक|कुंडली|विवाह|मंत्र|शांति|ज्योतिष)/.test(
      combined,
    )
  ) {
    return 'calm_flute';
  }

  return 'editorial_panchang';
}

/**
 * Picks the best matching INSTRUMENTAL track from the saved IndexedDB BGM library.
 * Strictly skips any track flagged with `containsVocals === true`.
 */
export function pickSmartLibraryTrackForContext(
  tracks: BgmLibraryTrack[],
  context: {
    visualPreset: VisualPresetId;
    motionTheme?: BrowserMotionThemeId;
    narrationText?: string;
    topic?: string;
    seedIndex?: number;
  },
): { track: BgmLibraryTrack; targetMood: BgmLibraryMoodTag; exactMoodMatch: boolean } | null {
  const instrumentals = tracks.filter((t) => !t.containsVocals && t.blob && t.blob.size > 0);
  if (instrumentals.length === 0) return null;

  const targetMood = inferTargetLibraryMood(context);
  const exactMatches = instrumentals.filter((t) => t.mood === targetMood);

  // Deterministic lightweight rotation based on topic hash + seedIndex so different videos get varied tracks
  const seedStr = `${context.topic || ''}|${context.narrationText?.slice(0, 60) || ''}`;
  let hash = context.seedIndex || 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }

  if (exactMatches.length > 0) {
    return {
      track: exactMatches[hash % exactMatches.length],
      targetMood,
      exactMoodMatch: true,
    };
  }

  // Graceful fallback to nearest compatible instrumental mood
  const fallbackPriority: Record<BgmLibraryMoodTag, BgmLibraryMoodTag[]> = {
    calm_flute: ['editorial_panchang', 'cosmic_mystery', 'dramatic_2d'],
    cosmic_mystery: ['calm_flute', 'dramatic_2d', 'editorial_panchang'],
    editorial_panchang: ['calm_flute', 'cosmic_mystery', 'dramatic_2d'],
    dramatic_2d: ['cosmic_mystery', 'editorial_panchang', 'calm_flute'],
  };

  for (const fallbackMood of fallbackPriority[targetMood]) {
    const candidates = instrumentals.filter((t) => t.mood === fallbackMood);
    if (candidates.length > 0) {
      return {
        track: candidates[hash % candidates.length],
        targetMood,
        exactMoodMatch: false,
      };
    }
  }

  return {
    track: instrumentals[hash % instrumentals.length],
    targetMood,
    exactMoodMatch: false,
  };
}
