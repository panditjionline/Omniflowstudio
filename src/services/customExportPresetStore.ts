/**
 * OmniFlow MP4 Studio — Custom Export Presets & PCM WAV Master Encoder
 *
 * Persists user-created export profiles in localStorage (width × height, FPS 24/30/60,
 * custom bitrate Mbps, or Audio-Only WAV master export) and supports round-trip
 * Export Backup / Restore Backup JSON sync.
 */

export type CustomExportFps = 24 | 30 | 60;
export type CustomExportMode = 'mp4' | 'audio_wav';

export interface CustomExportPreset {
  id: string;
  name: string;
  mode: CustomExportMode;
  width: number;
  height: number;
  fps: CustomExportFps;
  bitrateMbps: number;
  createdAt: number;
}

const STORAGE_CUSTOM_EXPORT_PRESETS_KEY = 'omniflow_custom_export_presets_v1';
export const CUSTOM_EXPORT_PRESETS_CHANGED_EVENT = 'omniflow:custom-export-presets-changed';

export function clampEvenDimension(val: number, fallback: number): number {
  const num = Number.isFinite(val) ? Math.round(val) : fallback;
  const clamped = Math.max(320, Math.min(3840, num));
  // H.264 / WebCodecs requires even pixel dimensions
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

export function clampBitrateMbps(val: number, fallback = 6): number {
  const num = Number.isFinite(val) ? val : fallback;
  return Math.round(Math.max(1.5, Math.min(24, num)) * 10) / 10;
}

export function sanitizeFps(val: number): CustomExportFps {
  if (val === 24) return 24;
  if (val === 30) return 30;
  return 60;
}

function sanitizePreset(raw: unknown): CustomExportPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<CustomExportPreset>;
  if (typeof p.id !== 'string' || !p.id.trim()) return null;
  if (typeof p.name !== 'string' || !p.name.trim()) return null;
  const mode: CustomExportMode = p.mode === 'audio_wav' ? 'audio_wav' : 'mp4';
  return {
    id: p.id.trim().slice(0, 64),
    name: p.name.trim().slice(0, 64),
    mode,
    width: clampEvenDimension(Number(p.width), 1080),
    height: clampEvenDimension(Number(p.height), 1350),
    fps: sanitizeFps(Number(p.fps)),
    bitrateMbps: clampBitrateMbps(Number(p.bitrateMbps), 6),
    createdAt: typeof p.createdAt === 'number' && Number.isFinite(p.createdAt) ? p.createdAt : Date.now(),
  };
}

function notifyChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(CUSTOM_EXPORT_PRESETS_CHANGED_EVENT));
  } catch {
    // ignore
  }
}

export function listCustomExportPresets(): CustomExportPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_CUSTOM_EXPORT_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizePreset)
      .filter((x): x is CustomExportPreset => Boolean(x))
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export function saveCustomExportPreset(
  draft: Omit<CustomExportPreset, 'id' | 'createdAt'> & { id?: string; createdAt?: number },
): CustomExportPreset {
  const clean: CustomExportPreset = {
    id:
      draft.id && draft.id.trim()
        ? draft.id.trim().slice(0, 64)
        : `preset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: draft.name.trim().slice(0, 64) || 'Custom Preset',
    mode: draft.mode === 'audio_wav' ? 'audio_wav' : 'mp4',
    width: clampEvenDimension(draft.width, 1080),
    height: clampEvenDimension(draft.height, 1350),
    fps: sanitizeFps(draft.fps),
    bitrateMbps: clampBitrateMbps(draft.bitrateMbps, 6),
    createdAt: draft.createdAt ?? Date.now(),
  };

  const existing = listCustomExportPresets().filter((p) => p.id !== clean.id);
  const next = [clean, ...existing].slice(0, 32);
  try {
    window.localStorage.setItem(STORAGE_CUSTOM_EXPORT_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  notifyChanged();
  return clean;
}

export function deleteCustomExportPreset(id: string): void {
  const next = listCustomExportPresets().filter((p) => p.id !== id);
  try {
    window.localStorage.setItem(STORAGE_CUSTOM_EXPORT_PRESETS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  notifyChanged();
}

export function mergeRestoredCustomExportPresets(incoming: unknown[]): number {
  if (!Array.isArray(incoming) || incoming.length === 0) return 0;
  const current = listCustomExportPresets();
  const byId = new Map<string, CustomExportPreset>();
  for (const item of current) {
    byId.set(item.id, item);
  }
  let addedOrUpdated = 0;
  for (const raw of incoming) {
    const clean = sanitizePreset(raw);
    if (!clean) continue;
    byId.set(clean.id, clean);
    addedOrUpdated += 1;
  }
  if (addedOrUpdated > 0) {
    const merged = Array.from(byId.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 32);
    try {
      window.localStorage.setItem(STORAGE_CUSTOM_EXPORT_PRESETS_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
    notifyChanged();
  }
  return addedOrUpdated;
}

/**
 * Encodes any Web Audio AudioBuffer into an uncompressed 16-bit PCM RIFF/WAVE (.wav) Blob.
 */
export function encodeAudioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate || 48_000;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteLength = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(arrayBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff), true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}
