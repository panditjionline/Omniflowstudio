import {
  ExportCapabilityReport,
  ExportQualityPresetConfig,
  ExportQualityPresetId,
  QuickReelResolution,
} from './types';

export const EXPORT_QUALITY_PRESETS: ExportQualityPresetConfig[] = [
  {
    id: 'ultra_smooth_1080p60',
    label: 'Ultra Smooth HD',
    shortTag: '1080p • 60fps • ~12 Mbps',
    description: 'Default primary 60 FPS · Flagship / Reels & Shorts',
    resolution: '1080p',
    fps: 60,
    videoBitsPerSecond: 12_000_000,
    audioBitsPerSecond: 192_000,
    isFallback: false,
  },
  {
    id: 'balanced_720p60',
    label: 'Balanced 720p',
    shortTag: '720p • 60fps • ~6 Mbps',
    description: 'Lighter 60 FPS · Best for mid-range phones & WhatsApp',
    resolution: '720p',
    fps: 60,
    videoBitsPerSecond: 6_000_000,
    audioBitsPerSecond: 128_000,
    isFallback: false,
  },
  {
    id: 'balanced_hd',
    label: 'Standard 30fps',
    shortTag: '720p • 30fps • ~5 Mbps',
    description: 'Optional lower 30 FPS fallback',
    resolution: '720p',
    fps: 30,
    videoBitsPerSecond: 5_000_000,
    audioBitsPerSecond: 128_000,
    isFallback: true,
  },
  {
    id: 'fast_draft',
    label: 'Low-RAM 24fps',
    shortTag: '720p • 24fps • ~3 Mbps',
    description: 'Optional 24 FPS fallback for older phones',
    resolution: '720p',
    fps: 24,
    videoBitsPerSecond: 3_000_000,
    audioBitsPerSecond: 128_000,
    isFallback: true,
  },
];

export const DEFAULT_EXPORT_QUALITY_PRESET: ExportQualityPresetId = 'ultra_smooth_1080p60';

export function getExportQualityPreset(id: ExportQualityPresetId): ExportQualityPresetConfig {
  return (
    EXPORT_QUALITY_PRESETS.find((preset) => preset.id === id) || EXPORT_QUALITY_PRESETS[0]
  );
}

export function reconcilePresetWithResolution(
  currentPresetId: ExportQualityPresetId,
  resolution: QuickReelResolution,
): ExportQualityPresetId {
  if (resolution === '1080p') {
    return 'ultra_smooth_1080p60';
  }
  return currentPresetId === 'ultra_smooth_1080p60' ? 'balanced_720p60' : currentPresetId;
}

export interface RecorderFormatChoice {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
}

const MIME_PRIORITY_CANDIDATES: RecorderFormatChoice[] = [
  {
    mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    extension: 'mp4',
    label: 'MP4 (H.264 + AAC)',
  },
  { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4 (Native)' },
  { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', label: 'WebM (VP9 + Opus)' },
  { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', label: 'WebM (VP8 + Opus)' },
  { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
];

export function detectBestRecorderMimeType(
  isTypeSupportedFn?: (mime: string) => boolean,
): RecorderFormatChoice {
  const checker =
    isTypeSupportedFn ||
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : () => false);

  for (const candidate of MIME_PRIORITY_CANDIDATES) {
    try {
      if (checker(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // ignore browser queries that throw on codec string
    }
  }

  return {
    mimeType: '',
    extension: 'webm',
    label: 'WebM (Browser Default)',
  };
}

export interface CapabilityEnvironment {
  isTypeSupported?: (mime: string) => boolean;
  hasWebCodecs?: boolean;
  hasMediaRecorder?: boolean;
  hasCanvasCaptureStream?: boolean;
}

export function detectExportCapabilities(
  env: CapabilityEnvironment = {},
): ExportCapabilityReport {
  const hasWebCodecs =
    env.hasWebCodecs ??
    (typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined');

  const hasMediaRecorder =
    env.hasMediaRecorder ?? typeof MediaRecorder !== 'undefined';

  const hasCanvasCaptureStream =
    env.hasCanvasCaptureStream ??
    (typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function');

  const best = detectBestRecorderMimeType(
    env.isTypeSupported ??
      (hasMediaRecorder &&
      typeof MediaRecorder !== 'undefined' &&
      typeof MediaRecorder.isTypeSupported === 'function'
        ? (mime: string) => MediaRecorder.isTypeSupported(mime)
        : () => false),
  );

  const isMp4Native = best.extension === 'mp4';

  let modeBadge: ExportCapabilityReport['modeBadge'] = 'Safe WebM Fallback';
  if (!hasMediaRecorder || !hasCanvasCaptureStream) {
    modeBadge = 'Recorder Unavailable';
  } else if (isMp4Native) {
    modeBadge = 'Fast MP4 (Native)';
  }

  return {
    mimeType: best.mimeType,
    extension: best.extension,
    label: best.label,
    modeBadge,
    isMp4Native,
    hasWebCodecs,
    hasMediaRecorder,
    hasCanvasCaptureStream,
  };
}

export function estimateExportSizeBytes(
  durationSec: number,
  preset: ExportQualityPresetConfig,
): number {
  const safeDuration = Math.max(0, Number.isFinite(durationSec) ? durationSec : 0);
  if (safeDuration === 0) return 0;
  const totalBitsPerSec = preset.videoBitsPerSecond + preset.audioBitsPerSecond;
  // ~10% container/overhead margin is typical for MP4/WebM
  return Math.round(((safeDuration * totalBitsPerSec) / 8) * 0.92);
}

export function formatFileSizeMB(bytes: number): string {
  const safeBytes = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  const mb = safeBytes / (1024 * 1024);
  if (mb < 0.1 && safeBytes > 0) {
    return `${Math.max(1, Math.round(safeBytes / 1024))} KB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function estimateRemainingExportSeconds(
  progressPct: number,
  elapsedSec: number,
  totalDurationSec: number,
): number {
  const safeTotal = Math.max(0, totalDurationSec);
  if (progressPct >= 99) return 0;
  if (progressPct >= 8 && elapsedSec > 0.5) {
    const projectedTotal = (elapsedSec * 100) / progressPct;
    return Math.max(0, Math.ceil(projectedTotal - elapsedSec));
  }
  return Math.max(0, Math.ceil(safeTotal - elapsedSec));
}

export function buildTimestampedReelFilename(
  extension: 'mp4' | 'webm',
  date: Date = new Date(),
): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `omniflow-reel-${year}-${month}-${day}.${extension}`;
}

export function formatExportErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
        ? err
        : '';
  const lower = raw.toLowerCase();

  if (
    lower.includes('memory') ||
    lower.includes('oom') ||
    lower.includes('quota') ||
    lower.includes('alloc') ||
    lower.includes('abort')
  ) {
    return "Device ki memory kam pad gayi hai. Kripya 'Balanced 720p (60fps)' ya 'Low-RAM 24fps (720p)' fallback select karke dobara Export karein.";
  }

  if (lower.includes('notsupported') || lower.includes('mime') || lower.includes('codec')) {
    return "Browser ne selected video codec reject kiya — 'Balanced 720p (60fps)' ya 'Low-RAM 24fps (720p)' ke saath retry karein.";
  }

  return "Export beech mein ruk gaya (RAM ya device tab limit ki wajah se). 'Balanced 720p (60fps)' ya 'Low-RAM 24fps (720p)' select karke dobara try karein.";
}
