import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  buildH264CodecCandidates,
  buildWebCodecsAudioCandidates,
  ensureEvenCanvasDimension,
  WebCodecsAudioCandidate,
} from './exportEngine';
import { CanvasDrawableMedia, resolveActiveClipStatesAtTime } from './reelEngine';
import { TimelineSegment } from './types';

export interface SelectedWebCodecsVideoConfig {
  codec: string;
  hardwareAcceleration: HardwareAcceleration;
}

export async function selectSupportedWebCodecsVideoConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<SelectedWebCodecsVideoConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const w = ensureEvenCanvasDimension(width, 720);
  const h = ensureEvenCanvasDimension(height, 1280);
  const candidates = buildH264CodecCandidates(w, h, fps);
  const hwModes: HardwareAcceleration[] = [
    'prefer-hardware',
    'no-preference',
    'prefer-software',
  ];

  for (const hardwareAcceleration of hwModes) {
    for (const codec of candidates) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec,
          width: w,
          height: h,
          bitrate,
          framerate: fps,
          hardwareAcceleration,
        });
        if (res.supported) {
          return { codec, hardwareAcceleration };
        }
      } catch {
        // try next codec candidate
      }
    }
  }
  return null;
}

export async function selectSupportedWebCodecsAudioConfig(
  sampleRate = 48_000,
  channels = 2,
  audioBitrate = 128_000,
): Promise<WebCodecsAudioCandidate | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const candidates = buildWebCodecsAudioCandidates(sampleRate, channels);
  for (const candidate of candidates) {
    try {
      const res = await AudioEncoder.isConfigSupported({
        codec: candidate.codec,
        sampleRate: candidate.sampleRate,
        numberOfChannels: candidate.channels,
        bitrate: audioBitrate,
      });
      if (res.supported) {
        return candidate;
      }
    } catch {
      // try next audio codec candidate
    }
  }
  return null;
}

async function waitForEncoderQueue(
  encoder: VideoEncoder | AudioEncoder,
  maxQueueSize: number,
  signal: AbortSignal,
): Promise<void> {
  while (encoder.state === 'configured' && encoder.encodeQueueSize >= maxQueueSize) {
    if (signal.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }
    await new Promise<void>((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        encoder.removeEventListener('dequeue', done);
        resolve();
      };
      const timer = window.setTimeout(done, 40);
      encoder.addEventListener('dequeue', done, { once: true });
    });
  }
}

async function seekVideoElementSafe(
  video: HTMLVideoElement,
  targetTimeSec: number,
): Promise<void> {
  const safeDuration =
    Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
  const clamped = Math.max(0, Math.min(safeDuration - 0.001, targetTimeSec));
  if (Math.abs(video.currentTime - clamped) < 0.015 && video.readyState >= 2) {
    return;
  }

  await new Promise<void>((resolve) => {
    let resolved = false;
    const finish = () => {
      if (resolved) return;
      resolved = true;
      window.clearTimeout(timeout);
      video.removeEventListener('seeked', finish);
      resolve();
    };
    const timeout = window.setTimeout(finish, 220);
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

export interface OfflineMp4ExportParams {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: 24 | 30 | 60;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
  totalDurationSec: number;
  segments: TimelineSegment[];
  mediaMap: Map<string, CanvasDrawableMedia>;
  renderFrameAtTime: (timeSec: number) => void;
  hasPotentialAudio: boolean;
  scheduleAudioOnContext: (
    ctx: BaseAudioContext,
    destination: AudioNode,
    offsetSec: number,
    durationLimitSec: number,
  ) => Promise<{ sources: AudioBufferSourceNode[] }>;
  onProgress: (pct: number, currentTimeSec: number) => void;
  signal: AbortSignal;
}

export type OfflineMp4ExportResult =
  | {
      ok: true;
      blob: Blob;
      width: number;
      height: number;
    }
  | {
      ok: false;
      cancelled?: boolean;
      fallbackRecommended: boolean;
      error?: unknown;
    };

export async function runOfflineWebCodecsMp4Export(
  params: OfflineMp4ExportParams,
): Promise<OfflineMp4ExportResult> {
  const {
    canvas,
    width,
    height,
    fps,
    videoBitsPerSecond,
    audioBitsPerSecond,
    totalDurationSec,
    segments,
    mediaMap,
    renderFrameAtTime,
    hasPotentialAudio,
    scheduleAudioOnContext,
    onProgress,
    signal,
  } = params;

  const outWidth = ensureEvenCanvasDimension(width, 720);
  const outHeight = ensureEvenCanvasDimension(height, 1280);

  const videoConfig = await selectSupportedWebCodecsVideoConfig(
    outWidth,
    outHeight,
    fps,
    videoBitsPerSecond,
  );
  if (!videoConfig) {
    return { ok: false, fallbackRecommended: true };
  }

  let audioConfig: WebCodecsAudioCandidate | null = null;
  let renderedAudioBuffer: AudioBuffer | null = null;

  if (hasPotentialAudio) {
    if (typeof OfflineAudioContext === 'undefined') {
      return { ok: false, fallbackRecommended: true };
    }
    audioConfig = await selectSupportedWebCodecsAudioConfig(48_000, 2, audioBitsPerSecond);
    if (!audioConfig) {
      return { ok: false, fallbackRecommended: true };
    }

    try {
      const sampleRate = audioConfig.sampleRate;
      const frameCount = Math.max(1, Math.ceil(totalDurationSec * sampleRate));
      const offlineCtx = new OfflineAudioContext(audioConfig.channels, frameCount, sampleRate);
      const { sources } = await scheduleAudioOnContext(
        offlineCtx,
        offlineCtx.destination,
        0,
        totalDurationSec,
      );
      if (sources.length > 0) {
        renderedAudioBuffer = await offlineCtx.startRendering();
      } else {
        audioConfig = null;
      }
    } catch {
      return { ok: false, fallbackRecommended: true };
    }
  }

  if (signal.aborted) {
    return { ok: false, cancelled: true, fallbackRecommended: false };
  }

  // Pause all video elements during deterministic offline frame seeking
  for (const entry of mediaMap.values()) {
    if (entry.element instanceof HTMLVideoElement && !entry.element.paused) {
      entry.element.pause();
    }
  }

  const prevCanvasW = canvas.width;
  const prevCanvasH = canvas.height;
  if (canvas.width !== outWidth || canvas.height !== outHeight) {
    canvas.width = outWidth;
    canvas.height = outHeight;
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: outWidth,
      height: outHeight,
    },
    audio:
      audioConfig && renderedAudioBuffer
        ? {
            codec: audioConfig.muxerCodec,
            numberOfChannels: audioConfig.channels,
            sampleRate: audioConfig.sampleRate,
          }
        : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let videoEncoderError: Error | null = null;
  let hasSentVideoDecoderConfig = false;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (!hasSentVideoDecoderConfig) {
        muxer.addVideoChunk(chunk, meta);
        if (meta?.decoderConfig) {
          hasSentVideoDecoderConfig = true;
        }
      } else {
        muxer.addVideoChunk(chunk, meta ? { ...meta, decoderConfig: undefined } : undefined);
      }
    },
    error: (err) => {
      videoEncoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  try {
    videoEncoder.configure({
      codec: videoConfig.codec,
      width: outWidth,
      height: outHeight,
      bitrate: videoBitsPerSecond,
      framerate: fps,
      hardwareAcceleration: videoConfig.hardwareAcceleration,
    });

    const totalFrames = Math.max(1, Math.round(totalDurationSec * fps));
    const keyFrameInterval = fps * 2;
    const videoPctSpan = renderedAudioBuffer ? 88 : 96;
    let lastProgressAt = performance.now();
    let lastYieldAt = performance.now();

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx += 1) {
      if (signal.aborted) {
        return { ok: false, cancelled: true, fallbackRecommended: false };
      }
      if (videoEncoderError) {
        throw videoEncoderError;
      }

      const timeSec = Math.min(totalDurationSec, frameIdx / fps);
      const activeStates = resolveActiveClipStatesAtTime(segments, timeSec);
      for (const state of activeStates) {
        const entry = mediaMap.get(state.segment.clip.id);
        if (entry && entry.element instanceof HTMLVideoElement) {
          const vidDur =
            Number.isFinite(entry.element.duration) && entry.element.duration > 0
              ? entry.element.duration
              : 1;
          await seekVideoElementSafe(entry.element, state.localTimeSec % vidDur);
        }
      }

      renderFrameAtTime(timeSec);

      const timestampUs = Math.round((frameIdx * 1_000_000) / fps);
      const nextTimestampUs = Math.round(((frameIdx + 1) * 1_000_000) / fps);
      const durationUs = Math.max(1, nextTimestampUs - timestampUs);
      const frame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: durationUs,
      });

      try {
        videoEncoder.encode(frame, {
          keyFrame: frameIdx === 0 || frameIdx % keyFrameInterval === 0,
        });
      } finally {
        frame.close();
      }

      if (videoEncoder.encodeQueueSize >= 8) {
        await waitForEncoderQueue(videoEncoder, 8, signal);
        lastYieldAt = performance.now();
      }

      const now = performance.now();
      if (now - lastProgressAt >= 200 || frameIdx === totalFrames - 1) {
        lastProgressAt = now;
        const pct = Math.min(videoPctSpan, Math.round(((frameIdx + 1) / totalFrames) * videoPctSpan));
        onProgress(pct, timeSec);
        await new Promise<void>((r) => window.setTimeout(r, 0));
        lastYieldAt = performance.now();
      } else if (now - lastYieldAt >= 32) {
        await new Promise<void>((r) => window.setTimeout(r, 0));
        lastYieldAt = performance.now();
      }
    }

    await videoEncoder.flush();
    if (videoEncoderError) throw videoEncoderError;
  } catch (err) {
    if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return { ok: false, cancelled: true, fallbackRecommended: false };
    }
    return { ok: false, fallbackRecommended: false, error: err };
  } finally {
    if (videoEncoder.state !== 'closed') {
      try {
        videoEncoder.close();
      } catch {
        // ignore close errors
      }
    }
    if (canvas.width !== prevCanvasW || canvas.height !== prevCanvasH) {
      canvas.width = prevCanvasW;
      canvas.height = prevCanvasH;
    }
  }

  if (renderedAudioBuffer && audioConfig) {
    let audioErr: Error | null = null;
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        audioErr = err instanceof Error ? err : new Error(String(err));
      },
    });

    try {
      audioEncoder.configure({
        codec: audioConfig.codec,
        sampleRate: audioConfig.sampleRate,
        numberOfChannels: audioConfig.channels,
        bitrate: audioBitsPerSecond,
      });

      const encSampleRate = audioConfig.sampleRate;
      const encChannels = audioConfig.channels;
      const maxSamples = Math.min(
        renderedAudioBuffer.length,
        Math.ceil(totalDurationSec * encSampleRate),
      );
      const chunkSize = audioConfig.muxerCodec === 'opus' ? 960 : 4096;
      let lastYieldAt = performance.now();
      let lastProgressAt = performance.now();

      for (let offset = 0; offset < maxSamples; offset += chunkSize) {
        if (signal.aborted) {
          return { ok: false, cancelled: true, fallbackRecommended: false };
        }
        if (audioErr) throw audioErr;

        const framesInChunk = Math.min(chunkSize, maxSamples - offset);
        const planar = new Float32Array(framesInChunk * encChannels);
        for (let ch = 0; ch < encChannels; ch += 1) {
          const sourceCh = Math.min(ch, renderedAudioBuffer.numberOfChannels - 1);
          planar.set(
            renderedAudioBuffer.getChannelData(sourceCh).subarray(offset, offset + framesInChunk),
            ch * framesInChunk,
          );
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: encSampleRate,
          numberOfFrames: framesInChunk,
          numberOfChannels: encChannels,
          timestamp: Math.round((offset / encSampleRate) * 1_000_000),
          data: planar,
        });
        try {
          audioEncoder.encode(audioData);
        } finally {
          audioData.close();
        }

        if (audioEncoder.encodeQueueSize >= 12) {
          await waitForEncoderQueue(audioEncoder, 12, signal);
          lastYieldAt = performance.now();
        }

        const now = performance.now();
        if (now - lastProgressAt >= 200) {
          lastProgressAt = now;
          const pct = Math.min(98, 88 + Math.round((offset / Math.max(1, maxSamples)) * 10));
          onProgress(pct, totalDurationSec);
          await new Promise<void>((r) => window.setTimeout(r, 0));
          lastYieldAt = performance.now();
        } else if (now - lastYieldAt >= 32) {
          await new Promise<void>((r) => window.setTimeout(r, 0));
          lastYieldAt = performance.now();
        }
      }

      await audioEncoder.flush();
      if (audioErr) throw audioErr;
    } catch (err) {
      if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return { ok: false, cancelled: true, fallbackRecommended: false };
      }
      return { ok: false, fallbackRecommended: false, error: err };
    } finally {
      if (audioEncoder.state !== 'closed') {
        try {
          audioEncoder.close();
        } catch {
          // ignore close errors
        }
      }
    }
  }

  onProgress(99, totalDurationSec);
  muxer.finalize();
  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  if (blob.size === 0) {
    return {
      ok: false,
      fallbackRecommended: false,
      error: new Error('Empty MP4 muxer output'),
    };
  }

  return {
    ok: true,
    blob,
    width: outWidth,
    height: outHeight,
  };
}
