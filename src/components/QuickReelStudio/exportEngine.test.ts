import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildH264CodecCandidates,
  buildTimestampedReelFilename,
  buildWebCodecsAudioCandidates,
  DEFAULT_EXPORT_QUALITY_PRESET,
  detectBestRecorderMimeType,
  detectExportCapabilities,
  ensureEvenCanvasDimension,
  estimateExportSizeBytes,
  estimateRemainingExportSeconds,
  EXPORT_QUALITY_PRESETS,
  formatExportErrorMessage,
  formatFileSizeMB,
  getExportQualityPreset,
  reconcilePresetWithResolution,
  resolveActiveExporterPipeline,
} from './exportEngine';

test('detectBestRecorderMimeType enforces exact MP4 -> VP9 -> VP8 -> WebM priority order', () => {
  const onlyAvc1 = detectBestRecorderMimeType(
    (mime) => mime === 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  );
  assert.equal(onlyAvc1.extension, 'mp4');
  assert.equal(onlyAvc1.mimeType, 'video/mp4;codecs=avc1.42E01E,mp4a.40.2');

  const onlyGenericMp4 = detectBestRecorderMimeType((mime) => mime === 'video/mp4');
  assert.equal(onlyGenericMp4.extension, 'mp4');
  assert.equal(onlyGenericMp4.mimeType, 'video/mp4');

  const vp9AndVp8 = detectBestRecorderMimeType(
    (mime) => mime === 'video/webm;codecs=vp9,opus' || mime === 'video/webm;codecs=vp8,opus',
  );
  assert.equal(vp9AndVp8.extension, 'webm');
  assert.equal(vp9AndVp8.mimeType, 'video/webm;codecs=vp9,opus');

  const vp8Only = detectBestRecorderMimeType((mime) => mime === 'video/webm;codecs=vp8,opus');
  assert.equal(vp8Only.mimeType, 'video/webm;codecs=vp8,opus');
});

test('detectExportCapabilities reports mode badge and WebCodecs capability accurately', () => {
  const mp4Cap = detectExportCapabilities({
    hasWebCodecs: true,
    hasMediaRecorder: true,
    hasCanvasCaptureStream: true,
    isTypeSupported: (mime) => mime === 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  });
  assert.equal(mp4Cap.modeBadge, 'Fast MP4 (Native)');
  assert.equal(mp4Cap.isMp4Native, true);
  assert.equal(mp4Cap.hasWebCodecs, true);

  const webmFallback = detectExportCapabilities({
    hasWebCodecs: false,
    hasMediaRecorder: true,
    hasCanvasCaptureStream: true,
    isTypeSupported: (mime) => mime === 'video/webm;codecs=vp9,opus',
  });
  assert.equal(webmFallback.modeBadge, 'Safe WebM Fallback');
  assert.equal(webmFallback.isMp4Native, false);
  assert.equal(webmFallback.hasWebCodecs, false);

  const unsupported = detectExportCapabilities({
    hasWebCodecs: false,
    hasMediaRecorder: false,
    hasCanvasCaptureStream: false,
  });
  assert.equal(unsupported.modeBadge, 'Recorder Unavailable');
});

test('export quality presets default to Ultra Smooth 1080p 60fps and preserve 720p 60fps + 30/24fps fallbacks', () => {
  assert.equal(DEFAULT_EXPORT_QUALITY_PRESET, 'ultra_smooth_1080p60');
  assert.equal(EXPORT_QUALITY_PRESETS.length, 4);

  const ultra60 = getExportQualityPreset('ultra_smooth_1080p60');
  const balanced60 = getExportQualityPreset('balanced_720p60');
  const std30 = getExportQualityPreset('balanced_hd');
  const lowRam24 = getExportQualityPreset('fast_draft');

  assert.equal(ultra60.resolution, '1080p');
  assert.equal(ultra60.fps, 60);
  assert.equal(ultra60.videoBitsPerSecond, 12_000_000);
  assert.equal(ultra60.isFallback, false);

  assert.equal(balanced60.resolution, '720p');
  assert.equal(balanced60.fps, 60);
  assert.equal(balanced60.videoBitsPerSecond, 6_000_000);
  assert.equal(balanced60.isFallback, false);

  assert.equal(std30.resolution, '720p');
  assert.equal(std30.fps, 30);
  assert.equal(std30.videoBitsPerSecond, 5_000_000);
  assert.equal(std30.isFallback, true);

  assert.equal(lowRam24.resolution, '720p');
  assert.equal(lowRam24.fps, 24);
  assert.equal(lowRam24.videoBitsPerSecond, 3_000_000);
  assert.equal(lowRam24.isFallback, true);

  assert.equal(reconcilePresetWithResolution('fast_draft', '1080p'), 'ultra_smooth_1080p60');
  assert.equal(reconcilePresetWithResolution('ultra_smooth_1080p60', '720p'), 'balanced_720p60');
  assert.equal(reconcilePresetWithResolution('fast_draft', '720p'), 'fast_draft');
});

test('estimateExportSizeBytes and formatFileSizeMB scale dynamically with 12 Mbps and 6 Mbps bitrates', () => {
  const ultra60 = getExportQualityPreset('ultra_smooth_1080p60');
  const balanced60 = getExportQualityPreset('balanced_720p60');

  const ultraBytes10s = estimateExportSizeBytes(10, ultra60);
  const balancedBytes10s = estimateExportSizeBytes(10, balanced60);
  assert.ok(ultraBytes10s > 13 * 1024 * 1024 && ultraBytes10s < 16 * 1024 * 1024);
  assert.ok(balancedBytes10s > 6.5 * 1024 * 1024 && balancedBytes10s < 8.5 * 1024 * 1024);
  assert.ok(ultraBytes10s > balancedBytes10s * 1.8);

  assert.equal(estimateExportSizeBytes(0, balanced60), 0);
  assert.equal(formatFileSizeMB(0), '0.0 MB');
  assert.equal(formatFileSizeMB(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatFileSizeMB(512 * 1024), '0.5 MB');
});

test('buildTimestampedReelFilename, remaining time estimator, and Hinglish OOM recovery messages work reliably', () => {
  const date = new Date(2026, 11, 23); // Dec 23, 2026
  assert.equal(buildTimestampedReelFilename('mp4', date), 'omniflow-reel-2026-12-23.mp4');
  assert.equal(buildTimestampedReelFilename('webm', date), 'omniflow-reel-2026-12-23.webm');

  assert.equal(estimateRemainingExportSeconds(50, 10, 20), 10);
  assert.equal(estimateRemainingExportSeconds(99, 19, 20), 0);

  const oomMsg = formatExportErrorMessage(new Error('QuotaExceededError: Out of memory'));
  assert.ok(oomMsg.includes('Balanced 720p (60fps)'));
  const genericMsg = formatExportErrorMessage('Unknown error');
  assert.ok(genericMsg.includes('Low-RAM 24fps (720p)'));
});

test('WebCodecs codec builders & exporter pipeline prioritize offline MP4 and safely fall back to MediaRecorder', () => {
  assert.equal(ensureEvenCanvasDimension(1081), 1080);
  assert.equal(ensureEvenCanvasDimension(720), 720);

  const fhd60Codecs = buildH264CodecCandidates(1080, 1920, 60);
  assert.ok(fhd60Codecs[0].startsWith('avc1.640032'));

  const hd30Codecs = buildH264CodecCandidates(720, 1280, 30);
  assert.ok(hd30Codecs.includes('avc1.42001f'));

  const audioCandidates = buildWebCodecsAudioCandidates(48_000, 2);
  assert.equal(audioCandidates[0].muxerCodec, 'aac');
  assert.equal(audioCandidates[audioCandidates.length - 1].muxerCodec, 'opus');

  const webCodecsCap = detectExportCapabilities({
    hasWebCodecs: true,
    hasMediaRecorder: true,
    hasCanvasCaptureStream: true,
    isTypeSupported: () => false,
  });
  const offlinePipeline = resolveActiveExporterPipeline({
    webCodecsMp4Supported: true,
    capability: webCodecsCap,
  });
  assert.equal(offlinePipeline.pipeline, 'webcodecs_mp4');
  assert.equal(offlinePipeline.extension, 'mp4');
  assert.equal(offlinePipeline.badgeLabel, 'WebCodecs MP4 (Offline)');

  const fallbackPipeline = resolveActiveExporterPipeline({
    webCodecsMp4Supported: false,
    capability: webCodecsCap,
  });
  assert.equal(fallbackPipeline.pipeline, 'mediarecorder');
  assert.equal(fallbackPipeline.extension, 'webm');
  assert.equal(fallbackPipeline.badgeLabel, 'Safe WebM Fallback');
});

