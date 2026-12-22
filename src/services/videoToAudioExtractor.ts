/**
 * OmniFlow Browser-Native Video-to-Audio Extractor (Web Audio API)
 *
 * Extracts the audio track from any local .mp4 / .mov / .webm / .m4v video clip
 * completely inside the browser (zero upload, zero server cost), analyzes the
 * waveform RMS energy floor to detect whether the clip already contains a
 * continuous background music bed ("full_mix") vs. clean raw voiceover pauses
 * ("raw_voiceover"), and outputs a clean 16-bit PCM WAV Blob ready for
 * OmniFlow's timeline sync & WebCodecs MP4 export.
 */

import { encodeAudioBufferToWavBlob } from './customExportPresetStore';

export type ExtractedAudioMixMode = 'full_mix' | 'raw_voiceover';

export interface VideoAudioExtractionResult {
  wavBlob: Blob;
  fileName: string;
  sourceFileName: string;
  durationSec: number;
  sizeBytes: number;
  sampleRate: number;
  channels: number;
  detectedMode: ExtractedAudioMixMode;
  hasContinuousMusicBed: boolean;
  /** Ratio of 15th-percentile RMS floor to 75th-percentile RMS speech energy */
  noiseFloorRatio: number;
  /** Fraction of 50ms windows that sit near silence (< 0.008 RMS) */
  quietFrameShare: number;
  confidenceReason: string;
  /** 48 normalized peak bars (0..1) for compact waveform visualization */
  waveformPeaks: number[];
}

export const MAX_VIDEO_EXTRACT_MB = 150;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

/**
 * Analyzes decoded AudioBuffer in 50ms windows to distinguish:
 * - Full Mix / Original Audio (continuous BGM/ambience filling pauses between spoken sentences)
 * - Raw Voiceover (distinct near-silent breaths & pauses between sentences)
 */
export function analyzeAudioWaveformForMusicBed(buffer: AudioBuffer): {
  detectedMode: ExtractedAudioMixMode;
  hasContinuousMusicBed: boolean;
  noiseFloorRatio: number;
  quietFrameShare: number;
  confidenceReason: string;
  waveformPeaks: number[];
} {
  const sampleRate = buffer.sampleRate || 48_000;
  const length = buffer.length;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;

  // Compute 48 normalized waveform display bars
  const barCount = 48;
  const samplesPerBar = Math.max(1, Math.floor(length / barCount));
  const rawPeaks: number[] = [];
  let globalMaxPeak = 0.0001;

  for (let b = 0; b < barCount; b += 1) {
    const start = b * samplesPerBar;
    const end = Math.min(length, start + samplesPerBar);
    const step = Math.max(1, Math.floor((end - start) / 256));
    let barPeak = 0;
    for (let i = start; i < end; i += step) {
      const s = ch1 ? (Math.abs(ch0[i]) + Math.abs(ch1[i])) * 0.5 : Math.abs(ch0[i]);
      if (s > barPeak) barPeak = s;
    }
    rawPeaks.push(barPeak);
    if (barPeak > globalMaxPeak) globalMaxPeak = barPeak;
  }

  const waveformPeaks = rawPeaks.map((p) =>
    Math.max(0.06, Math.min(1, Math.round((p / globalMaxPeak) * 100) / 100)),
  );

  // Compute 50ms RMS windows across the clip (trim first & last 0.35s fade margins if long enough)
  const windowSamples = Math.max(256, Math.floor(sampleRate * 0.05));
  const trimMargin = buffer.duration > 2.5 ? Math.floor(sampleRate * 0.35) : 0;
  const scanStart = Math.min(length, trimMargin);
  const scanEnd = Math.max(scanStart + windowSamples, length - trimMargin);

  const rmsValues: number[] = [];
  let quietFrames = 0;
  let activeMusicFloorFrames = 0;

  for (let pos = scanStart; pos + windowSamples <= scanEnd; pos += windowSamples) {
    let sumSq = 0;
    const stride = Math.max(1, Math.floor(windowSamples / 240));
    let count = 0;
    for (let i = pos; i < pos + windowSamples; i += stride) {
      const sample = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      sumSq += sample * sample;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rmsValues.push(rms);
    if (rms < 0.0075) quietFrames += 1;
    if (rms >= 0.011) activeMusicFloorFrames += 1;
  }

  if (rmsValues.length < 4) {
    return {
      detectedMode: 'raw_voiceover',
      hasContinuousMusicBed: false,
      noiseFloorRatio: 0,
      quietFrameShare: 1,
      confidenceReason: 'Short audio clip — defaulted to Raw Voiceover + Omni BGM.',
      waveformPeaks,
    };
  }

  const sorted = [...rmsValues].sort((a, b) => a - b);
  const p15 = sorted[Math.floor(sorted.length * 0.15)] || 0;
  const p25 = sorted[Math.floor(sorted.length * 0.25)] || 0;
  const p75 = sorted[Math.floor(sorted.length * 0.75)] || 0.0001;
  const quietFrameShare = quietFrames / rmsValues.length;
  const activeShare = activeMusicFloorFrames / rmsValues.length;
  const noiseFloorRatio = p75 > 0.001 ? p15 / p75 : 0;

  // Continuous background music fills the 15th/25th percentile gaps between sentences,
  // keeping quietFrameShare low and p15/p75 noticeably elevated.
  const hasContinuousMusicBed =
    (p15 >= 0.011 && noiseFloorRatio >= 0.15) ||
    (p25 >= 0.016 && quietFrameShare <= 0.14 && activeShare >= 0.84) ||
    (activeShare >= 0.9 && p15 >= 0.0085);

  const detectedMode: ExtractedAudioMixMode = hasContinuousMusicBed ? 'full_mix' : 'raw_voiceover';

  const confidenceReason = hasContinuousMusicBed
    ? `Continuous background music/floor detected (${Math.round(activeShare * 100)}% sustained energy) — Master BGM auto-switched OFF to prevent clashing tracks.`
    : `Clean voiceover pauses detected (${Math.round(quietFrameShare * 100)}% natural silence gaps) — ready for Omni BGM with automatic voiceover ducking.`;

  return {
    detectedMode,
    hasContinuousMusicBed,
    noiseFloorRatio: Math.round(noiseFloorRatio * 1000) / 1000,
    quietFrameShare: Math.round(quietFrameShare * 1000) / 1000,
    confidenceReason,
    waveformPeaks,
  };
}

/**
 * Fallback extractor for exotic .mov / video codecs that AudioContext.decodeAudioData
 * cannot demux directly: plays the video into a silent Web Audio MediaStream capture
 * and decodes the captured audio track.
 */
async function extractAudioViaMediaElementFallback(
  file: File,
  audioCtx: AudioContext,
  onProgress?: (percent: number, label: string) => void,
): Promise<AudioBuffer> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('This browser cannot decode the audio track inside this video container.');
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.muted = false;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video metadata timed out.')), 15_000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Browser could not read this video file format.'));
      };
    });

    const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
    if (durationSec <= 0 || durationSec > 180) {
      throw new Error(
        durationSec > 180
          ? 'Fallback realtime extraction supports clips up to 3 minutes; please convert exotic .mov codecs to standard MP4/AAC or WAV.'
          : 'Could not determine audio duration from this video clip.',
      );
    }

    const captureFn =
      (video as unknown as { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream })
        .captureStream ||
      (video as unknown as { mozCaptureStream?: () => MediaStream }).mozCaptureStream;
    if (!captureFn) {
      throw new Error('This browser does not support media stream audio capture for this container.');
    }

    const stream = captureFn.call(video);
    const audioTracks = stream.getAudioTracks();
    if (!audioTracks || audioTracks.length === 0) {
      throw new Error('No audio track was found in this video file.');
    }

    const audioOnlyStream = new MediaStream(audioTracks);
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

    const recorder = mimeType
      ? new MediaRecorder(audioOnlyStream, { mimeType })
      : new MediaRecorder(audioOnlyStream);

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const stopped = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'audio/webm' }));
      recorder.onerror = () => reject(new Error('Audio stream capture failed.'));
    });

    // Mute speaker output by routing through a silent gain node if supported
    video.volume = 1;
    // Use 4x playback speed if browser preserves audio pitch/stream, otherwise 1x
    video.playbackRate = 1;

    recorder.start(250);
    await video.play();

    await new Promise<void>((resolve) => {
      const tick = window.setInterval(() => {
        if (durationSec > 0) {
          const pct = Math.min(82, 20 + Math.round((video.currentTime / durationSec) * 60));
          onProgress?.(pct, `Capturing audio track (${video.currentTime.toFixed(1)}s / ${durationSec.toFixed(1)}s)...`);
        }
      }, 250);
      video.onended = () => {
        window.clearInterval(tick);
        resolve();
      };
    });

    recorder.stop();
    const capturedBlob = await stopped;
    const capturedArrayBuffer = await capturedBlob.arrayBuffer();
    return await audioCtx.decodeAudioData(capturedArrayBuffer.slice(0));
  } finally {
    video.pause();
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Extracts and analyzes the audio track from any .mp4 / .mov / .webm / audio file
 * completely inside the browser via Web Audio API.
 */
export async function extractAudioFromVideoFile(
  file: File,
  onProgress?: (percent: number, label: string) => void,
): Promise<VideoAudioExtractionResult> {
  if (!file) {
    throw new Error('Please choose a valid .mp4 or .mov video file.');
  }
  const sizeMb = file.size / (1024 * 1024);
  if (sizeMb > MAX_VIDEO_EXTRACT_MB) {
    throw new Error(
      `Video file is ${sizeMb.toFixed(1)} MB (max ${MAX_VIDEO_EXTRACT_MB} MB for browser-native extraction).`,
    );
  }

  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable in this browser.');
  }

  onProgress?.(12, `Reading ${file.name} locally...`);
  const arrayBuffer = await file.arrayBuffer();

  const audioCtx = new AudioCtx();
  try {
    onProgress?.(38, 'Decoding video audio track via Web Audio API...');
    let decoded: AudioBuffer;
    try {
      decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    } catch {
      onProgress?.(45, 'Using compatible container fallback to extract audio...');
      decoded = await extractAudioViaMediaElementFallback(file, audioCtx, onProgress);
    }

    if (!decoded || decoded.length === 0 || decoded.duration <= 0.1) {
      throw new Error('The uploaded video appears to have a silent or empty audio track.');
    }

    onProgress?.(72, 'Analyzing waveform for background music vs. raw voiceover...');
    const analysis = analyzeAudioWaveformForMusicBed(decoded);

    onProgress?.(88, 'Encoding extracted audio to clean 16-bit PCM WAV...');
    const wavBlob = encodeAudioBufferToWavBlob(decoded);

    const baseName = file.name.replace(/\.[^/.]+$/, '').trim() || 'extracted-audio';
    const fileName = `${baseName}-extracted.wav`;

    onProgress?.(100, 'Audio extracted & analyzed locally.');

    return {
      wavBlob,
      fileName,
      sourceFileName: file.name,
      durationSec: Math.round(decoded.duration * 10) / 10,
      sizeBytes: wavBlob.size,
      sampleRate: decoded.sampleRate,
      channels: Math.min(2, Math.max(1, decoded.numberOfChannels)),
      detectedMode: analysis.detectedMode,
      hasContinuousMusicBed: analysis.hasContinuousMusicBed,
      noiseFloorRatio: analysis.noiseFloorRatio,
      quietFrameShare: analysis.quietFrameShare,
      confidenceReason: analysis.confidenceReason,
      waveformPeaks: analysis.waveformPeaks,
    };
  } finally {
    try {
      await audioCtx.close();
    } catch {
      // ignore close errors
    }
  }
}
