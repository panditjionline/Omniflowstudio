import {
  FreeClonerConfig,
  FreeClonerPresetId,
  SavedVoiceSample,
} from '../types/studio';

const SAMPLES_DB_NAME = 'omniflow_voice_samples_v1';
const SAMPLES_STORE = 'samples';
export const MAX_VOICE_SAMPLE_BYTES = 15 * 1024 * 1024; // 15 MB mobile-safe cap

export interface FreeClonerPresetMeta {
  id: FreeClonerPresetId;
  label: string;
  defaultUrl: string;
  gradioApiName?: string;
  note: string;
}

export const FREE_CLONER_PRESETS: Record<FreeClonerPresetId, FreeClonerPresetMeta> = {
  xtts_v2: {
    id: 'xtts_v2',
    label: 'Coqui XTTS-v2 (Hindi & English)',
    defaultUrl: 'https://coqui-xtts.hf.space',
    gradioApiName: 'predict',
    note: 'Open-source multilingual voice cloner supporting Hindi (hi) & English (en) via Gradio CORS API.',
  },
  f5_tts: {
    id: 'f5_tts',
    label: 'F5-TTS (Natural English / Multi)',
    defaultUrl: 'https://mrfakename-e2-f5-tts.hf.space',
    gradioApiName: 'basic_tts',
    note: 'Fast zero-shot voice cloning on Hugging Face Gradio Space. Paste your own Space URL if public queue is busy.',
  },
  fish_speech: {
    id: 'fish_speech',
    label: 'Fish-Speech (Custom Space URL)',
    defaultUrl: '',
    gradioApiName: 'partial',
    note: 'Paste your own running Fish-Speech Gradio Space URL below (the old public Space is offline).',
  },
  custom_multipart: {
    id: 'custom_multipart',
    label: 'Custom CORS Cloner URL',
    defaultUrl: '',
    note: 'POST multipart/form-data (fields: audio, text, language) to any CORS-enabled voice cloning endpoint returning audio/* or { audioUrl }.',
  },
};

function openSamplesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = window.indexedDB.open(SAMPLES_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SAMPLES_STORE)) {
        const store = db.createObjectStore(SAMPLES_STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open voice samples DB.'));
  });
}

export async function loadVoiceSamplesFromDb(): Promise<SavedVoiceSample[]> {
  try {
    const db = await openSamplesDb();
    const list = await new Promise<SavedVoiceSample[]>((resolve, reject) => {
      const tx = db.transaction(SAMPLES_STORE, 'readonly');
      const req = tx.objectStore(SAMPLES_STORE).getAll();
      req.onsuccess = () => resolve((req.result as SavedVoiceSample[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function saveVoiceSampleToDb(sample: SavedVoiceSample): Promise<void> {
  const db = await openSamplesDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SAMPLES_STORE, 'readwrite');
    tx.objectStore(SAMPLES_STORE).put(sample);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deleteVoiceSampleFromDb(id: string): Promise<void> {
  try {
    const db = await openSamplesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SAMPLES_STORE, 'readwrite');
      tx.objectStore(SAMPLES_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

/**
 * Encodes a Web Audio AudioBuffer into a clean 16-bit PCM WAV Blob for maximum voice cloning clarity.
 */
export function encodeAudioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

export async function measureAudioDurationSec(blob: Blob): Promise<number> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
      return Math.max(1, Math.round(decoded.duration));
    } finally {
      void ctx.close();
    }
  } catch {
    return 0;
  }
}

export interface ElevenLabsCloneResult {
  voiceId: string;
  name: string;
  requiresUpgrade?: boolean;
}

/**
 * Engine A — ElevenLabs Instant Voice Cloning API (POST /v1/voices/add via direct browser CORS multipart/form-data).
 */
export async function createElevenLabsVoiceClone(
  apiKey: string,
  voiceName: string,
  sample: SavedVoiceSample,
  signal?: AbortSignal,
): Promise<ElevenLabsCloneResult> {
  const cleanedKey = apiKey.trim();
  const cleanedName = voiceName.trim();
  if (!cleanedKey) throw new Error('Add an active ElevenLabs API key first.');
  if (!cleanedName) throw new Error('Enter a custom name for your cloned voice.');

  const ext = sample.mimeType.includes('wav')
    ? 'wav'
    : sample.mimeType.includes('mp4') || sample.mimeType.includes('m4a')
      ? 'm4a'
      : 'mp3';
  const safeFilename = `${cleanedName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'voice_sample'}.${ext}`;

  const form = new FormData();
  form.append('name', cleanedName);
  form.append('description', 'Cloned directly in OmniFlow Mobile AI Studio');
  form.append('remove_background_noise', 'true');
  form.append('files', sample.blob, safeFilename);

  let resp: Response;
  try {
    resp = await fetch('https://api.elevenlabs.io/v1/voices/add', {
      method: 'POST',
      headers: {
        'xi-api-key': cleanedKey,
        Accept: 'application/json',
      },
      body: form,
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    throw new Error(
      'Network or CORS error contacting ElevenLabs /v1/voices/add. Check internet connection or switch to Engine B.',
    );
  }

  if (!resp.ok) {
    const raw = await resp.text();
    let msg = `ElevenLabs HTTP ${resp.status}`;
    let planRestricted = false;
    try {
      const parsed = JSON.parse(raw) as {
        detail?: { status?: string; message?: string } | string;
      };
      if (typeof parsed.detail === 'string') {
        msg = parsed.detail;
      } else if (parsed.detail?.message) {
        msg = parsed.detail.message;
        if (
          /can_not_use_instant_voice_cloning|subscription|upgrade|starter/i.test(
            `${parsed.detail.status || ''} ${parsed.detail.message}`,
          )
        ) {
          planRestricted = true;
        }
      }
    } catch {
      if (raw) msg = raw.slice(0, 180);
    }

    if (planRestricted) {
      throw new Error(
        `PLAN_LIMIT: ElevenLabs Instant Voice Cloning requires a Starter+ plan on this key (${msg}). Switch to Engine B (Free Open-Source Cloner) below!`,
      );
    }
    throw new Error(msg);
  }

  const data = (await resp.json()) as { voice_id?: string };
  if (!data.voice_id) {
    throw new Error('ElevenLabs did not return a cloned voice_id.');
  }

  return { voiceId: data.voice_id, name: cleanedName };
}

export interface FreeClonedAudioResult {
  blob: Blob;
  mimeType: string;
  extension: 'wav' | 'mp3';
  engineLabel: string;
}

function extractGradioAudioUrl(baseUrl: string, payload: unknown): string | null {
  const scan = (node: unknown): string | null => {
    if (!node) return null;
    if (typeof node === 'string') {
      if (node.startsWith('http://') || node.startsWith('https://')) return node;
      if (/\.(wav|mp3|ogg|flac|m4a)(\?|$)/i.test(node)) {
        return `${baseUrl}/gradio_api/file=${encodeURIComponent(node)}`;
      }
      return null;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = scan(item);
        if (found) return found;
      }
      return null;
    }
    if (typeof node === 'object') {
      const rec = node as Record<string, unknown>;
      if (typeof rec.url === 'string' && rec.url) return rec.url;
      if (typeof rec.path === 'string' && rec.path) {
        return `${baseUrl}/gradio_api/file=${encodeURIComponent(rec.path)}`;
      }
      for (const val of Object.values(rec)) {
        const found = scan(val);
        if (found) return found;
      }
    }
    return null;
  };
  return scan(payload);
}

const SPACE_OFFLINE_HTML_MESSAGE =
  'Selected free Space is offline or does not expose a direct API endpoint';

function isHtmlResponse(resp: Response, bodyText?: string): boolean {
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) {
    return true;
  }
  if (bodyText) {
    const trimmed = bodyText.trimStart().toLowerCase();
    if (trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html') || trimmed.startsWith('<head')) {
      return true;
    }
  }
  return false;
}

async function formatCleanHttpError(resp: Response, fallbackPrefix: string): Promise<string> {
  if (isHtmlResponse(resp)) {
    return SPACE_OFFLINE_HTML_MESSAGE;
  }
  const raw = await resp.text().catch(() => '');
  if (isHtmlResponse(resp, raw)) {
    return SPACE_OFFLINE_HTML_MESSAGE;
  }
  const cleaned = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned
    ? `${fallbackPrefix} (HTTP ${resp.status}): ${cleaned.slice(0, 150)}`
    : `${fallbackPrefix} (HTTP ${resp.status}).`;
}

/**
 * Engine B — Free Open-Source Voice Cloning Fallback (Hugging Face Gradio 4/5 Space API or Custom CORS Endpoint).
 */
export async function generateFreeOpenSourceClonedSpeech(
  config: FreeClonerConfig,
  sample: SavedVoiceSample,
  text: string,
  onStatus?: (msg: string) => void,
  signal?: AbortSignal,
): Promise<FreeClonedAudioResult> {
  const cleanText = text.replace(/\[[^\]]*\]/g, '').trim();
  if (!cleanText) throw new Error('Enter text to synthesize with your cloned voice.');

  const baseUrl = config.endpointUrl.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('Enter a running Hugging Face Space URL or Custom CORS Cloner endpoint URL.');
  }

  const authHeaders: Record<string, string> = {};
  if (config.hfToken.trim()) {
    authHeaders.Authorization = `Bearer ${config.hfToken.trim()}`;
  }

  // Mode 1: Direct Custom CORS Multipart Endpoint
  if (config.presetId === 'custom_multipart') {
    onStatus?.('Uploading sample & text to custom voice cloner...');
    const form = new FormData();
    form.append('audio', sample.blob, `${sample.name}.wav`);
    form.append('text', cleanText);
    form.append('language', config.language);

    const resp = await fetch(baseUrl, {
      method: 'POST',
      headers: authHeaders,
      body: form,
      signal,
    });
    if (!resp.ok) {
      throw new Error(await formatCleanHttpError(resp, 'Custom Cloner error'));
    }
    if (isHtmlResponse(resp)) {
      throw new Error(SPACE_OFFLINE_HTML_MESSAGE);
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('audio/')) {
      const blob = await resp.blob();
      const isMp3 = ct.includes('mpeg') || ct.includes('mp3');
      return {
        blob,
        mimeType: ct,
        extension: isMp3 ? 'mp3' : 'wav',
        engineLabel: 'Custom CORS Cloner',
      };
    }
    const json = (await resp.json()) as { audioUrl?: string; url?: string };
    const foundUrl = json.audioUrl || json.url;
    if (!foundUrl) throw new Error('Custom cloner response missing audio blob or audioUrl.');
    const dl = await fetch(foundUrl, { signal });
    if (!dl.ok || isHtmlResponse(dl)) {
      throw new Error(await formatCleanHttpError(dl, 'Failed to download cloned audio'));
    }
    const blob = await dl.blob();
    return {
      blob,
      mimeType: blob.type || 'audio/wav',
      extension: blob.type.includes('mpeg') ? 'mp3' : 'wav',
      engineLabel: 'Custom CORS Cloner',
    };
  }

  // Mode 2: Hugging Face Gradio 4/5 Space API (XTTS-v2 / F5-TTS / Fish-Speech)
  const preset = FREE_CLONER_PRESETS[config.presetId];
  const apiName = preset.gradioApiName || 'predict';

  try {
    onStatus?.(`Step 1/3 · Uploading voice sample to ${preset.label}...`);
    const uploadForm = new FormData();
    uploadForm.append('files', sample.blob, 'reference_sample.wav');

    const uploadResp = await fetch(`${baseUrl}/gradio_api/upload`, {
      method: 'POST',
      headers: authHeaders,
      body: uploadForm,
      signal,
    });

    if (!uploadResp.ok) {
      if (isHtmlResponse(uploadResp)) {
        throw new Error(SPACE_OFFLINE_HTML_MESSAGE);
      }
      throw new Error(
        `Space upload failed (HTTP ${uploadResp.status}). The public Hugging Face Space may be sleeping or rate-limited — try duplicating it to your own free Space or adding an HF token.`,
      );
    }
    if (isHtmlResponse(uploadResp)) {
      throw new Error(SPACE_OFFLINE_HTML_MESSAGE);
    }

    const uploadedPaths = (await uploadResp.json()) as string[];
    const serverPath = Array.isArray(uploadedPaths) ? uploadedPaths[0] : '';
    if (!serverPath) throw new Error('Gradio Space did not return an uploaded file path.');

    const fileDataPayload = {
      path: serverPath,
      meta: { _type: 'gradio.FileData' },
    };

    // Build Space-specific Gradio input tuple
    let gradioData: unknown[];
    if (config.presetId === 'xtts_v2') {
      // Coqui XTTS-v2 signature: [prompt_text, language, reference_audio, mic_audio, use_mic, cleanup_voice, no_auto_detect, agree_terms]
      gradioData = [
        cleanText,
        config.language,
        fileDataPayload,
        null,
        false,
        false,
        false,
        true,
      ];
    } else if (config.presetId === 'f5_tts') {
      // F5-TTS basic_tts signature: [ref_audio, ref_text, gen_text, remove_silence, cross_fade, nfe_step, speed]
      gradioData = [fileDataPayload, '', cleanText, false, 0.15, 32, 1.0];
    } else {
      // Fish-Speech generic signature: [text, ref_id, ref_audio, ref_text]
      gradioData = [cleanText, '', fileDataPayload, ''];
    }

    onStatus?.(`Step 2/3 · Queueing voice cloning job on ${preset.label}...`);
    const callResp = await fetch(`${baseUrl}/gradio_api/call/${apiName}`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ data: gradioData }),
      signal,
    });

    if (!callResp.ok) {
      throw new Error(await formatCleanHttpError(callResp, 'Space job rejected'));
    }
    if (isHtmlResponse(callResp)) {
      throw new Error(SPACE_OFFLINE_HTML_MESSAGE);
    }

    const { event_id: eventId } = (await callResp.json()) as { event_id?: string };
    if (!eventId) throw new Error('Gradio Space did not return an event_id.');

    onStatus?.('Step 3/3 · Synthesizing cloned voice (public Spaces take ~15-40s)...');
    const sseResp = await fetch(`${baseUrl}/gradio_api/call/${apiName}/${eventId}`, {
      method: 'GET',
      headers: authHeaders,
      signal,
    });

    if (!sseResp.ok) {
      throw new Error(await formatCleanHttpError(sseResp, 'Gradio result stream failed'));
    }
    if (isHtmlResponse(sseResp)) {
      throw new Error(SPACE_OFFLINE_HTML_MESSAGE);
    }

    const sseText = await sseResp.text();
    if (isHtmlResponse(sseResp, sseText)) {
      throw new Error(SPACE_OFFLINE_HTML_MESSAGE);
    }
    const lines = sseText.split('\n');
    let lastEvent = '';
    let resultPayload: unknown = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.startsWith('event:')) {
        lastEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const dataStr = line.slice(5).trim();
        if (lastEvent === 'error') {
          throw new Error(
            `Space returned an error (${dataStr.slice(0, 140)}). Public ZeroGPU quota may be full — try adding a free Hugging Face Token or another Space URL.`,
          );
        }
        if (lastEvent === 'complete') {
          try {
            resultPayload = JSON.parse(dataStr);
          } catch {
            resultPayload = dataStr;
          }
        }
      }
    }

    const audioUrl = extractGradioAudioUrl(baseUrl, resultPayload);
    if (!audioUrl) {
      throw new Error(
        'Gradio Space completed without returning a downloadable audio URL. Verify the Space is awake and accepts this preset.',
      );
    }

    onStatus?.('Downloading cloned audio...');
    const dlResp = await fetch(audioUrl, { headers: authHeaders, signal });
    if (!dlResp.ok || isHtmlResponse(dlResp)) {
      throw new Error(await formatCleanHttpError(dlResp, 'Failed to download cloned audio'));
    }
    const blob = await dlResp.blob();
    const isMp3 = blob.type.includes('mpeg') || audioUrl.toLowerCase().includes('.mp3');

    return {
      blob,
      mimeType: blob.type || (isMp3 ? 'audio/mpeg' : 'audio/wav'),
      extension: isMp3 ? 'mp3' : 'wav',
      engineLabel: preset.label,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    if (err instanceof TypeError) {
      throw new Error(
        `CORS or network error reaching ${baseUrl}. Make sure the Hugging Face Space is public & awake, or use a CORS-enabled Custom Cloner URL.`,
      );
    }
    throw err;
  }
}
