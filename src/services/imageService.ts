import {
  ApiKeyEntry,
  CloudflareConfig,
  ImageGenerationEngine,
  KeyHealthStatus,
  VideoApiKeyEntry,
} from '../types/studio';
import {
  loadApiKeys,
  loadCloudflareConfig,
  loadFreeClonerConfig,
  loadStickyModelLocks,
  loadVideoApiKeys,
  updateStickyModelLock,
} from './storage';
import {
  buildRankedImageCandidates,
  clearHfKeyPaymentRequired,
  markHfKeyPaymentRequired,
  RankedImageCandidate,
} from './modelRouter';

export const GEMINI_IMAGE_MODEL = 'gemini-2.5-flash-image';
export const DEFAULT_CLOUDFLARE_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
export const HUGGINGFACE_IMAGE_MODEL = 'black-forest-labs/FLUX.1-schnell';
export const HUGGINGFACE_IMAGE_ENDPOINT =
  'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell';
export const HUGGINGFACE_FAL_FALLBACK_ENDPOINT =
  'https://router.huggingface.co/fal-ai/fal-ai/flux/schnell';
export const OPENROUTER_IMAGE_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_IMAGE_MODELS = [
  'google/gemini-2.5-flash-image-preview',
  'black-forest-labs/flux.2-klein-4b',
  'google/gemini-2.5-flash-image',
] as const;

export const HD_PROMPT_SUFFIX =
  'ultra-detailed 8k editorial photography, dramatic rim lighting, sharp focus, rich contrast, depth of field, clean composition, no text, no watermark, no distortion';

/**
 * Enriches raw user prompts with high-end editorial visual descriptors when HD Prompt Enhance is enabled.
 */
export function enhanceImagePrompt(rawPrompt: string, enabled = true): string {
  const trimmed = rawPrompt.trim();
  if (!trimmed || !enabled) return trimmed;
  if (/ultra-detailed 8k editorial photography/i.test(trimmed)) return trimmed;
  const cleaned = trimmed.replace(/[.,;:\s]+$/, '');
  return `${cleaned}, ${HD_PROMPT_SUFFIX}`;
}

export const IMAGE_ENGINE_OPTIONS: Array<{
  id: ImageGenerationEngine;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    id: 'auto',
    label: 'Auto (Cloudflare → Hugging Face → Pollinations FLUX)',
    shortLabel: 'Auto (CF → HF → Pollinations)',
    hint: 'Routes strictly across true image providers: Cloudflare Workers AI, Hugging Face FLUX.1-schnell, and Zero-Key CORS-Safe Pollinations FLUX',
  },
  {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI (FLUX.1-schnell / SDXL)',
    shortLabel: 'Cloudflare Workers AI',
    hint: 'Fast image generation via saved Cloudflare Account ID + API Token or Worker Proxy URL',
  },
  {
    id: 'huggingface',
    label: 'Hugging Face Inference (FLUX.1-schnell)',
    shortLabel: 'Hugging Face FLUX.1',
    hint: 'Direct router.huggingface.co FLUX.1-schnell binary Blob generation using your saved HF token',
  },
  {
    id: 'pollinations',
    label: 'Pollinations FLUX (Zero-Key CORS-Safe Blob)',
    shortLabel: 'Pollinations FLUX',
    hint: 'Zero-key CORS-safe Blob image generator — never taints HTML5 Canvas during PNG/Video export',
  },
];

function mergeApiKeys(apiKeys?: ApiKeyEntry[]): ApiKeyEntry[] {
  const combined: ApiKeyEntry[] = [];
  const seenIds = new Set<string>();
  for (const list of [apiKeys || [], loadApiKeys()]) {
    for (const k of list) {
      if (!seenIds.has(k.id)) {
        seenIds.add(k.id);
        combined.push(k);
      }
    }
  }
  return combined
    .filter((k) => k.enabled && k.apiKey.trim().length > 0)
    .sort((a, b) => a.priority - b.priority);
}

/**
 * Unified Gemini Key Retrieval:
 * Reads active (enabled) Gemini API keys from the user's Priority Failover Order in the Keys tab.
 */
export function getActiveGeminiKeys(apiKeys?: ApiKeyEntry[]): ApiKeyEntry[] {
  return mergeApiKeys(apiKeys).filter((k) => k.provider === 'gemini');
}

/**
 * Unified OpenRouter Key Retrieval:
 * Reads active (enabled) OpenRouter API keys from the user's Priority Failover Order in the Keys tab.
 */
export function getActiveOpenRouterKeys(apiKeys?: ApiKeyEntry[]): ApiKeyEntry[] {
  return mergeApiKeys(apiKeys).filter(
    (k) => k.provider === 'openrouter' || k.apiKey.trim().startsWith('sk-or-'),
  );
}

/**
 * Reads the highest-priority enabled Pollinations API key (`sk_...` or `pk_...`) from
 * the Keys tab and `localStorage` (supports both the dedicated Pollinations tab and
 * Custom entries configured with a Pollinations key or label).
 */
export function getActivePollinationsKey(apiKeys?: ApiKeyEntry[]): ApiKeyEntry | null {
  const enabled = mergeApiKeys(apiKeys);

  const direct = enabled.find((k) => k.provider === 'pollinations');
  if (direct) return direct;

  const customMatch = enabled.find((k) => {
    const key = k.apiKey.trim();
    if (/pollinations/i.test(k.label || '') || /pollinations/i.test(k.customEndpoint || '')) {
      return true;
    }
    if (key.startsWith('pk_')) return true;
    // Catch Pollinations `sk_...` keys saved under Custom without colliding with OpenRouter/OpenAI/Anthropic
    if (
      k.provider === 'custom' &&
      key.startsWith('sk_') &&
      !key.startsWith('sk-or-') &&
      !key.startsWith('sk-ant-') &&
      !key.startsWith('sk-proj-')
    ) {
      return true;
    }
    return false;
  });
  return customMatch || null;
}

/**
 * Accepts both full `https://` Worker Proxy URLs and same-origin relative paths like `/api/cf`.
 */
export function isRelativeProxyPath(url: string): boolean {
  return url.trim().startsWith('/');
}

/**
 * Returns true whenever Worker Proxy URL is configured (and API Token is present for external URLs;
 * relative same-origin proxy paths like `/api/cf` work both with and without a client-side token).
 */
export function isCloudflareConfigured(config?: CloudflareConfig | null): boolean {
  if (!config) return false;
  const proxy = config.workerProxyUrl.trim();
  const hasAccountAndToken = Boolean(config.accountId.trim() && config.apiToken.trim());
  if (proxy) {
    if (isRelativeProxyPath(proxy)) return true;
    return Boolean(config.apiToken.trim());
  }
  return hasAccountAndToken;
}

export interface GeneratedImageResult {
  blob: Blob;
  objectUrl: string;
  dataUrl: string;
  directUrl?: string;
  isDirectImgFallback?: boolean;
  mimeType: string;
  engineUsed: 'cloudflare' | 'openrouter' | 'huggingface' | 'gemini' | 'pollinations';
  providerLabel: string;
  modelUsed: string;
  fallbackNote?: string;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const withoutPrefix = base64.replace(/^data:[^;]+;base64,/i, '');
  const cleaned = withoutPrefix.replace(/\s+/g, '');
  const binary = window.atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        resolve(reader.result);
      } else {
        reject(new Error('Could not convert image blob to DataURL.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image blob.'));
    reader.readAsDataURL(blob);
  });
}

function detectImageMimeFromBytes(bytes: Uint8Array, fallback = 'image/png'): string {
  if (bytes.length >= 4) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes.length >= 12 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
  }
  return fallback;
}

function extractGeminiErrorMessage(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText) as { error?: { message?: string; status?: string } };
    if (parsed.error?.message) {
      return `HTTP ${status}: ${parsed.error.message.slice(0, 160)}`;
    }
  } catch {
    // plain text fallback
  }
  return `HTTP ${status}: ${rawText.slice(0, 140)}`;
}

const CLOUDFLARE_IMAGE_TIMEOUT_MS = 35_000;
const OPENROUTER_IMAGE_TIMEOUT_MS = 35_000;
const HUGGINGFACE_IMAGE_TIMEOUT_MS = 32_000;
const GEMINI_IMAGE_TIMEOUT_MS = 28_000;
const POLLINATIONS_TIMEOUT_MS = 32_000;
const TRANSIENT_RETRY_DELAY_MS = 1_500;
const MAX_TRANSIENT_RETRIES = 2;

function generateSafeSeed(): number {
  return Math.floor(Math.random() * 999_999) + 1;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Request aborted', 'AbortError'));
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Request aborted', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isTransientRetryableError(err: unknown): boolean {
  const typed = err as Error & { httpStatus?: number };
  if (typed?.name === 'AbortError') return false;
  if (typed?.httpStatus === 502 || typed?.httpStatus === 503 || typed?.httpStatus === 504) {
    return true;
  }
  const msg = typed?.message || String(err);
  return /timed out|timeout|http\s*(502|503|504)|gateway|bad gateway|failed to fetch|networkerror|load failed|low-resolution/i.test(
    msg,
  );
}

async function runWithTransientRetry<T>(
  task: (attemptIndex: number) => Promise<T>,
  signal?: AbortSignal,
  maxRetries = MAX_TRANSIENT_RETRIES,
  delayMs = TRANSIENT_RETRY_DELAY_MS,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    try {
      return await task(attempt);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      lastError = err;
      if (attempt < maxRetries && isTransientRetryableError(err)) {
        await sleepWithAbort(delayMs, signal);
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

/**
 * Rejects tiny/blurry low-resolution thumbnails so Media > Image & Video (.mp4)
 * never render stretched low-res placeholders.
 */
async function validateHighResImageBlob(blob: Blob, minEdge = 400): Promise<void> {
  if (blob.size < 2048) {
    throw new Error('Generated image payload was too small (low-resolution or empty).');
  }
  if (typeof window !== 'undefined' && typeof window.createImageBitmap === 'function') {
    try {
      const bitmap = await window.createImageBitmap(blob);
      const { width, height } = bitmap;
      bitmap.close();
      if (width < minEdge || height < minEdge) {
        throw new Error(
          `Image rejected as low-resolution thumbnail (${width}x${height}px).`,
        );
      }
    } catch (err) {
      if (err instanceof Error && /low-resolution thumbnail/i.test(err.message)) {
        throw err;
      }
      // If createImageBitmap cannot decode a specific browser format, allow non-empty image blob
    }
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function callCloudflareWorkersImage(
  config: CloudflareConfig,
  prompt: string,
  signal?: AbortSignal,
): Promise<{ blob: Blob; mimeType: string; latencyMs: number; modelUsed: string }> {
  const started = performance.now();
  const proxyUrl = config.workerProxyUrl.trim();
  const accountId = config.accountId.trim();
  const token = config.apiToken.trim();
  const modelId = config.modelId.trim() || DEFAULT_CLOUDFLARE_IMAGE_MODEL;

  const targetUrl = proxyUrl
    ? proxyUrl
    : accountId
      ? `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${modelId}`
      : '';

  if (!targetUrl) {
    throw new Error('Cloudflare Worker Proxy URL or Account ID + API Token is required.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetchWithTimeout(
    targetUrl,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: prompt.trim(),
        ...(proxyUrl ? { model: modelId, accountId: accountId || undefined } : {}),
      }),
    },
    CLOUDFLARE_IMAGE_TIMEOUT_MS,
    signal,
  );

  const latencyMs = Math.round(performance.now() - started);
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const errText = await resp.text();
      if (errText) {
        try {
          const parsed = JSON.parse(errText) as {
            errors?: Array<{ message?: string }>;
            error?: string | { message?: string };
            message?: string;
          };
          const cfMsg =
            parsed.errors?.[0]?.message ||
            (typeof parsed.error === 'string' ? parsed.error : parsed.error?.message) ||
            parsed.message;
          detail = cfMsg
            ? `HTTP ${resp.status}: ${cfMsg.slice(0, 150)}`
            : `HTTP ${resp.status}: ${errText.slice(0, 140)}`;
        } catch {
          detail = `HTTP ${resp.status}: ${errText.slice(0, 140)}`;
        }
      }
    } catch {
      // keep status code
    }
    throw new Error(detail);
  }

  // Case 1: Direct binary image response (image/png, image/jpeg, image/webp, etc.)
  if (contentType.startsWith('image/')) {
    const rawBlob = await resp.blob();
    if (rawBlob.size < 256) {
      throw new Error('Cloudflare Worker returned an empty image payload.');
    }
    const cleanMime = contentType.split(';')[0].trim() || 'image/png';
    const blob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: cleanMime });
    return { blob, mimeType: cleanMime, latencyMs, modelUsed: modelId };
  }

  // Case 2: JSON payload `{ result: { image: "<base64>" } }` or raw binary without image header
  const buffer = await resp.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Check PNG/JPEG/WebP magic bytes even if proxy omitted Content-Type
  const sniffedMime = detectImageMimeFromBytes(bytes, '');
  if (sniffedMime) {
    const blob = new Blob([bytes], { type: sniffedMime });
    return { blob, mimeType: sniffedMime, latencyMs, modelUsed: modelId };
  }

  const text = new TextDecoder('utf-8').decode(bytes).trim();
  if (!text) {
    throw new Error('Cloudflare Worker returned an empty response.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    throw new Error(`Cloudflare Worker returned non-image text: ${text.slice(0, 120)}`);
  }

  const obj = parsedJson as {
    success?: boolean;
    result?: { image?: string } | string;
    image?: string;
    errors?: Array<{ message?: string }>;
    error?: string;
  };

  if (obj.success === false) {
    const msg =
      obj.errors?.[0]?.message || obj.error || 'Cloudflare Workers AI returned success=false';
    throw new Error(msg);
  }

  const rawImageB64 =
    (obj.result && typeof obj.result === 'object' ? obj.result.image : undefined) ||
    (typeof obj.result === 'string' ? obj.result : undefined) ||
    obj.image;

  if (!rawImageB64 || typeof rawImageB64 !== 'string') {
    throw new Error('Cloudflare Worker JSON response did not include result.image base64 data.');
  }

  const dataPrefixMatch = rawImageB64.match(/^data:(image\/[a-z0-9.+-]+);base64,/i);
  let mimeType = dataPrefixMatch ? dataPrefixMatch[1].toLowerCase() : 'image/jpeg';
  const blob = base64ToBlob(rawImageB64, mimeType);
  if (blob.size < 256) {
    throw new Error('Decoded Cloudflare base64 image was empty.');
  }

  if (!dataPrefixMatch) {
    const headerBytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    mimeType = detectImageMimeFromBytes(headerBytes, 'image/jpeg');
  }

  return {
    blob: blob.type === mimeType ? blob : new Blob([blob], { type: mimeType }),
    mimeType,
    latencyMs,
    modelUsed: modelId,
  };
}

/**
 * Tests the user's Cloudflare Worker Proxy URL (supports both https:// URLs and relative paths like /api/cf)
 * with a simple GET request (no custom headers) and marks it connected if HTTP 200 is returned.
 */
export async function testCloudflareWorkersConnection(
  config: CloudflareConfig,
): Promise<{ ok: boolean; latencyMs?: number; detail: string }> {
  const proxyUrl = config.workerProxyUrl.trim();
  if (!proxyUrl) {
    return {
      ok: false,
      detail: 'Worker Proxy URL is required.',
    };
  }
  const started = performance.now();
  try {
    const resp = await fetchWithTimeout(proxyUrl, { method: 'GET' }, CLOUDFLARE_IMAGE_TIMEOUT_MS);
    const latencyMs = Math.round(performance.now() - started);
    if (resp.status === 200) {
      let bodySnippet = '';
      try {
        const text = (await resp.text()).trim();
        if (text) bodySnippet = ` · ${text.slice(0, 100)}`;
      } catch {
        // ignore body read error
      }
      return {
        ok: true,
        latencyMs,
        detail: `Connected (HTTP 200 · ${latencyMs}ms)${bodySnippet}`,
      };
    }

    let errBody = '';
    try {
      errBody = (await resp.text()).trim();
    } catch {
      // ignore
    }
    return {
      ok: false,
      latencyMs,
      detail: `HTTP ${resp.status}${resp.statusText ? ` ${resp.statusText}` : ''}${errBody ? `: ${errBody.slice(0, 160)}` : ''}`,
    };
  } catch (err) {
    const exactMessage = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      detail: exactMessage,
    };
  }
}

/**
 * Collects all saved Hugging Face tokens (`hf_...`) from BYOK Video keys, localStorage,
 * Custom API keys, and Free Voice Cloner config so FLUX.1-schnell works seamlessly.
 */
export function collectHuggingFaceTokens(
  videoApiKeys?: VideoApiKeyEntry[],
  apiKeys?: ApiKeyEntry[],
): string[] {
  const seen = new Set<string>();
  const tokens: string[] = [];
  const pushToken = (raw: string | undefined) => {
    const t = (raw || '').trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      tokens.push(t);
    }
  };

  const videoPool = videoApiKeys && videoApiKeys.length > 0 ? videoApiKeys : loadVideoApiKeys();
  for (const vk of videoPool) {
    if (vk.provider === 'huggingface' || vk.apiKey.trim().startsWith('hf_')) {
      pushToken(vk.apiKey);
    }
  }

  const chatPool = apiKeys && apiKeys.length > 0 ? apiKeys : loadApiKeys();
  for (const k of chatPool) {
    if (k.enabled && (k.provider === 'huggingface' || k.apiKey.trim().startsWith('hf_'))) {
      pushToken(k.apiKey);
    }
  }

  try {
    pushToken(loadFreeClonerConfig().hfToken);
  } catch {
    // ignore storage read issues
  }

  return tokens;
}

async function parseRemoteImageResponse(
  resp: Response,
  providerName: string,
  signal?: AbortSignal,
): Promise<{ blob: Blob; mimeType: string }> {
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  // Direct binary image response
  if (contentType.startsWith('image/')) {
    const blob = await resp.blob();
    if (blob.size < 512) {
      throw new Error(`${providerName} returned an empty image payload.`);
    }
    const mimeType = contentType.split(';')[0].trim() || blob.type || 'image/jpeg';
    return { blob, mimeType };
  }

  const buffer = await resp.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const sniffed = detectImageMimeFromBytes(bytes, '');
  if (sniffed && bytes.byteLength >= 512) {
    return { blob: new Blob([bytes], { type: sniffed }), mimeType: sniffed };
  }

  // JSON payload (e.g. fal-ai router returning `{ images: [{ url }] }` or base64)
  const text = new TextDecoder('utf-8').decode(bytes).trim();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`${providerName} returned a non-image payload.`);
  }

  const imagesArr = Array.isArray(parsed.images) ? parsed.images : [];
  const firstImg = imagesArr[0] as { url?: string; b64_json?: string; content_type?: string } | string | undefined;
  const singleImgObj =
    parsed.image && typeof parsed.image === 'object'
      ? (parsed.image as { url?: string; content_type?: string })
      : null;

  const remoteUrl =
    (typeof firstImg === 'string' && /^https?:\/\//i.test(firstImg) ? firstImg : undefined) ||
    (firstImg && typeof firstImg === 'object' ? firstImg.url : undefined) ||
    singleImgObj?.url ||
    (typeof parsed.url === 'string' ? parsed.url : undefined);

  if (remoteUrl) {
    try {
      const imgResp = await fetchWithTimeout(remoteUrl, { method: 'GET' }, HUGGINGFACE_IMAGE_TIMEOUT_MS, signal);
      if (imgResp.ok) {
        const imgBlob = await imgResp.blob();
        if (imgBlob.size >= 512) {
          return {
            blob: imgBlob,
            mimeType: imgBlob.type || 'image/jpeg',
          };
        }
      }
    } catch {
      // Fallback to crossOrigin HTMLImageElement decode
    }
    const decoded = await loadCrossOriginImageToBlob(remoteUrl, HUGGINGFACE_IMAGE_TIMEOUT_MS, signal);
    return { blob: decoded, mimeType: decoded.type || 'image/jpeg' };
  }

  const b64 =
    (firstImg && typeof firstImg === 'object' ? firstImg.b64_json : undefined) ||
    (typeof parsed.image === 'string' ? parsed.image : undefined);
  if (b64) {
    const mime =
      (firstImg && typeof firstImg === 'object' && firstImg.content_type) || 'image/jpeg';
    const blob = base64ToBlob(b64, mime);
    if (blob.size >= 512) return { blob, mimeType: mime };
  }

  throw new Error(`${providerName} JSON response did not include an image.`);
}

async function callHuggingFaceImage(
  hfToken: string,
  prompt: string,
  signal?: AbortSignal,
  modelOverride?: string,
  width?: number,
  height?: number,
): Promise<{ blob: Blob; mimeType: string; latencyMs: number; modelUsed: string }> {
  const started = performance.now();
  const targetModel = (modelOverride || HUGGINGFACE_IMAGE_MODEL).trim() || HUGGINGFACE_IMAGE_MODEL;
  const endpoint =
    targetModel === HUGGINGFACE_IMAGE_MODEL
      ? HUGGINGFACE_IMAGE_ENDPOINT
      : `https://router.huggingface.co/hf-inference/models/${targetModel}`;

  const payloadWithDims: Record<string, unknown> =
    width && height
      ? { inputs: prompt.trim(), parameters: { width, height } }
      : { inputs: prompt.trim() };

  let resp = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hfToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payloadWithDims),
    },
    HUGGINGFACE_IMAGE_TIMEOUT_MS,
    signal,
  );

  // If the model rejects optional width/height parameters with 400/422, retry immediately with plain inputs
  if ((resp.status === 400 || resp.status === 422) && width && height) {
    resp = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ inputs: prompt.trim() }),
      },
      HUGGINGFACE_IMAGE_TIMEOUT_MS,
      signal,
    );
  }

  // If hf-inference returns HTTP 410 or 404, automatically retry via HF fal-ai FLUX.1-schnell router
  if (resp.status === 410 || resp.status === 404) {
    const falResp = await fetchWithTimeout(
      HUGGINGFACE_FAL_FALLBACK_ENDPOINT,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: prompt.trim(),
        }),
      },
      HUGGINGFACE_IMAGE_TIMEOUT_MS,
      signal,
    );

    const latencyMs = Math.round(performance.now() - started);
    if (!falResp.ok) {
      const errText = await falResp.text().catch(() => '');
      const err = new Error(`HF fal-ai HTTP ${falResp.status}: ${errText.slice(0, 140)}`) as Error & {
        httpStatus?: number;
      };
      err.httpStatus = falResp.status;
      throw err;
    }

    const { blob, mimeType } = await parseRemoteImageResponse(falResp, 'Hugging Face fal-ai', signal);
    return { blob, mimeType, latencyMs, modelUsed: HUGGINGFACE_IMAGE_MODEL };
  }

  const latencyMs = Math.round(performance.now() - started);
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(`HF HTTP ${resp.status}: ${errText.slice(0, 140)}`) as Error & {
      httpStatus?: number;
    };
    err.httpStatus = resp.status;
    throw err;
  }

  const { blob, mimeType } = await parseRemoteImageResponse(resp, 'Hugging Face', signal);
  return { blob, mimeType, latencyMs, modelUsed: targetModel };
}

function isLikelyOpenRouterImageModel(model: string): boolean {
  return /(image|flux|dall-e|riverflow|imagen|seedream|ideogram|recraft)/i.test(model);
}

function extractImageRefFromOpenRouterMessage(message: unknown): string | null {
  if (!message || typeof message !== 'object') return null;
  const msg = message as {
    images?: Array<string | { url?: string; image_url?: { url?: string } | string }>;
    content?:
      | string
      | Array<{
          type?: string;
          url?: string;
          image_url?: { url?: string } | string;
          text?: string;
        }>;
  };

  if (Array.isArray(msg.images)) {
    for (const item of msg.images) {
      if (typeof item === 'string' && (item.startsWith('data:image/') || /^https?:\/\//i.test(item))) {
        return item;
      }
      if (item && typeof item === 'object') {
        const nested =
          typeof item.image_url === 'string'
            ? item.image_url
            : item.image_url?.url || item.url;
        if (nested && (nested.startsWith('data:image/') || /^https?:\/\//i.test(nested))) {
          return nested;
        }
      }
    }
  }

  if (Array.isArray(msg.content)) {
    for (const part of msg.content) {
      if (!part || typeof part !== 'object') continue;
      const nested =
        typeof part.image_url === 'string'
          ? part.image_url
          : part.image_url?.url || part.url;
      if (nested && (nested.startsWith('data:image/') || /^https?:\/\//i.test(nested))) {
        return nested;
      }
      if (typeof part.text === 'string') {
        const dataMatch = part.text.match(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/i);
        if (dataMatch) return dataMatch[0].replace(/\s+/g, '');
      }
    }
  }

  if (typeof msg.content === 'string') {
    const dataMatch = msg.content.match(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/i);
    if (dataMatch) return dataMatch[0].replace(/\s+/g, '');
    const mdImgMatch = msg.content.match(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/i);
    if (mdImgMatch?.[1]) return mdImgMatch[1];
  }

  return null;
}

async function callOpenRouterImage(
  keyEntry: ApiKeyEntry,
  prompt: string,
  aspectHint: '16:9' | '9:16' | '1:1',
  signal?: AbortSignal,
  modelOverride?: string,
): Promise<{ blob: Blob; mimeType: string; latencyMs: number; modelUsed: string }> {
  const started = performance.now();
  const candidateModels: string[] = [];
  if (modelOverride && modelOverride.trim()) {
    candidateModels.push(modelOverride.trim());
  } else {
    const savedModel = (keyEntry.model || '').trim();
    if (savedModel && isLikelyOpenRouterImageModel(savedModel)) {
      candidateModels.push(savedModel);
    }
    for (const m of OPENROUTER_IMAGE_MODELS) {
      if (!candidateModels.includes(m)) {
        candidateModels.push(m);
      }
    }
  }

  const orientationNote =
    aspectHint === '9:16'
      ? 'vertical 9:16 portrait composition'
      : aspectHint === '1:1'
        ? 'square 1:1 composition'
        : 'widescreen 16:9 landscape composition';

  let lastErr: (Error & { httpStatus?: number }) | null = null;

  for (const modelId of candidateModels) {
    if (signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }

    const imageOnly = /flux|riverflow|imagen|seedream/i.test(modelId);
    const resp = await fetchWithTimeout(
      OPENROUTER_IMAGE_ENDPOINT,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${keyEntry.apiKey.trim()}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': window.location.origin,
          'X-Title': 'OmniFlow Studio',
        },
        body: JSON.stringify({
          model: modelId,
          messages: [
            {
              role: 'user',
              content: `${prompt.trim()}. High-quality visual, ${orientationNote}, no watermark.`,
            },
          ],
          modalities: imageOnly ? ['image'] : ['image', 'text'],
          image_config: {
            aspect_ratio: aspectHint,
          },
        }),
      },
      OPENROUTER_IMAGE_TIMEOUT_MS,
      signal,
    );

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      let msg = `HTTP ${resp.status}`;
      try {
        const parsed = JSON.parse(errText) as { error?: { message?: string } | string };
        const detail =
          typeof parsed.error === 'string' ? parsed.error : parsed.error?.message;
        if (detail) msg = `HTTP ${resp.status}: ${detail.slice(0, 150)}`;
      } catch {
        if (errText) msg = `HTTP ${resp.status}: ${errText.slice(0, 140)}`;
      }
      const err = new Error(msg) as Error & { httpStatus?: number };
      err.httpStatus = resp.status;
      lastErr = err;

      // Auth or zero-credit errors won't be fixed by trying another OpenRouter model
      if (resp.status === 401 || resp.status === 402 || resp.status === 403) {
        throw err;
      }
      continue;
    }

    const payload = (await resp.json()) as {
      choices?: Array<{ message?: unknown }>;
      error?: { message?: string };
    };
    if (payload.error?.message) {
      lastErr = new Error(payload.error.message.slice(0, 150));
      continue;
    }

    const imageRef = extractImageRefFromOpenRouterMessage(payload.choices?.[0]?.message);
    if (!imageRef) {
      lastErr = new Error(`OpenRouter (${modelId}) returned no image data.`);
      continue;
    }

    const latencyMs = Math.round(performance.now() - started);

    if (imageRef.startsWith('data:image/')) {
      const mimeMatch = imageRef.match(/^data:(image\/[a-z0-9.+-]+);base64,/i);
      const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/png';
      const blob = base64ToBlob(imageRef, mimeType);
      if (blob.size < 256) {
        lastErr = new Error(`OpenRouter (${modelId}) returned an empty base64 image.`);
        continue;
      }
      return { blob, mimeType, latencyMs, modelUsed: modelId };
    }

    try {
      const imgResp = await fetchWithTimeout(imageRef, { method: 'GET' }, OPENROUTER_IMAGE_TIMEOUT_MS, signal);
      if (imgResp.ok) {
        const blob = await imgResp.blob();
        if (blob.size >= 256) {
          return { blob, mimeType: blob.type || 'image/png', latencyMs, modelUsed: modelId };
        }
      }
    } catch {
      // Fallback to crossOrigin image decode
    }
    const decoded = await loadCrossOriginImageToBlob(imageRef, OPENROUTER_IMAGE_TIMEOUT_MS, signal);
    return { blob: decoded, mimeType: decoded.type || 'image/jpeg', latencyMs, modelUsed: modelId };
  }

  throw lastErr || new Error('OpenRouter image generation failed.');
}

async function callGeminiNativeImage(
  keyEntry: ApiKeyEntry,
  prompt: string,
  aspectHint: '16:9' | '9:16' | '1:1',
  signal?: AbortSignal,
  modelOverride?: string,
): Promise<{ blob: Blob; mimeType: string; latencyMs: number; modelUsed: string }> {
  const started = performance.now();
  const targetModel = (modelOverride || GEMINI_IMAGE_MODEL).trim() || GEMINI_IMAGE_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(keyEntry.apiKey.trim())}`;

  const orientationNote =
    aspectHint === '9:16'
      ? 'vertical 9:16 portrait composition'
      : aspectHint === '1:1'
        ? 'square 1:1 balanced composition'
        : 'widescreen 16:9 landscape composition';

  const fullPrompt = `${prompt.trim()}. High-quality visual, ${orientationNote}, no watermark.`;

  const resp = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: fullPrompt }],
          },
        ],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
        },
      }),
    },
    GEMINI_IMAGE_TIMEOUT_MS,
    signal,
  );

  const latencyMs = Math.round(performance.now() - started);

  if (!resp.ok) {
    const errText = await resp.text();
    const detail = extractGeminiErrorMessage(errText, resp.status);
    const err = new Error(detail) as Error & { httpStatus?: number; rawBody?: string };
    err.httpStatus = resp.status;
    err.rawBody = errText;
    throw err;
  }

  const data = (await resp.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          inlineData?: { mimeType?: string; data?: string };
          inline_data?: { mime_type?: string; data?: string };
        }>;
      };
    }>;
  };

  const parts = data.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    const inline = part.inlineData;
    const inlineSnake = part.inline_data;
    const b64 = inline?.data || inlineSnake?.data;
    const mime = inline?.mimeType || inlineSnake?.mime_type || 'image/png';
    if (b64 && mime.startsWith('image/')) {
      return {
        blob: base64ToBlob(b64, mime),
        mimeType: mime,
        latencyMs,
        modelUsed: targetModel,
      };
    }
  }

  const textReason = parts.find((p) => p.text)?.text;
  throw new Error(
    textReason
      ? `Gemini returned text instead of an image: ${textReason.slice(0, 120)}`
      : 'Gemini did not return image inlineData in the response.',
  );
}

function loadCrossOriginImageToBlob(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Request aborted', 'AbortError'));
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      img.src = '';
      reject(new DOMException('Request aborted', 'AbortError'));
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      img.src = '';
      reject(new Error(`Image load timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    signal?.addEventListener('abort', onAbort, { once: true });

    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        reject(new Error('Loaded image has zero dimensions.'));
        return;
      }
      try {
        const offscreen = document.createElement('canvas');
        offscreen.width = img.naturalWidth;
        offscreen.height = img.naturalHeight;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
          reject(new Error('Offscreen canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        offscreen.toBlob(
          (blob) => {
            if (blob && blob.size > 256) resolve(blob);
            else reject(new Error('Could not encode loaded image blob.'));
          },
          'image/jpeg',
          0.92,
        );
      } catch {
        reject(new Error('Cross-origin image could not be exported to canvas.'));
      }
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Pollinations image failed to load.'));
    };

    img.src = url;
  });
}

export function resolvePollinationsDimensions(aspect: '16:9' | '9:16' | '1:1'): {
  width: number;
  height: number;
} {
  if (aspect === '9:16') return { width: 720, height: 1280 };
  if (aspect === '1:1') return { width: 1024, height: 1024 };
  return { width: 1280, height: 720 };
}

export type ProceduralBackdropTheme = 'mandala' | 'nebula' | 'spotlight' | 'mesh';

function pickProceduralThemeFromPrompt(prompt: string, variantIndex = 0): ProceduralBackdropTheme {
  const lower = prompt.toLowerCase();
  if (/temple|vedic|panchang|mantra|devotional|saffron|diwali|mandir|aarti|spiritual|puja|sunrise|gold|royal|shiva|krishna|ram|hanuman/i.test(lower)) {
    return 'mandala';
  }
  if (/space|cosmic|nebula|galaxy|star|cyber|neon|hologram|futuristic|night|sci-fi|abstract|streak|wave|audio/i.test(lower)) {
    return 'nebula';
  }
  if (/studio|desk|portrait|product|developer|youtube|podcast|tech|camera|spotlight|editorial|minimal|office|setup/i.test(lower)) {
    return 'spotlight';
  }
  const cycle: ProceduralBackdropTheme[] = ['nebula', 'spotlight', 'mesh', 'mandala'];
  return cycle[Math.abs(variantIndex) % cycle.length];
}

function hashPromptSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates an instant, crisp, high-resolution, 100% untainted Procedural Studio Backdrop
 * (Vedic Mandala Geometry, Cosmic Nebula, Studio Spotlight, or Editorial Mesh Gradient)
 * directly on an offscreen HTML5 Canvas so users NEVER see a broken image or Failed to fetch error.
 */
export async function renderProceduralStudioBackdropBlob(
  prompt: string,
  width: number,
  height: number,
  variantIndex = 0,
): Promise<{ blob: Blob; themeLabel: string; theme: ProceduralBackdropTheme }> {
  const safeW = Math.max(512, Math.min(1600, Math.round(width || 720)));
  const safeH = Math.max(512, Math.min(1600, Math.round(height || 1280)));
  const theme = pickProceduralThemeFromPrompt(prompt, variantIndex);
  const seed = hashPromptSeed(`${prompt}::${variantIndex}`);
  const rand = seededRand(seed);

  const canvas = document.createElement('canvas');
  canvas.width = safeW;
  canvas.height = safeH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable for procedural studio backdrop.');
  }

  const minDim = Math.min(safeW, safeH);
  const maxDim = Math.max(safeW, safeH);
  let themeLabel = 'Editorial Mesh Gradient';

  if (theme === 'mandala') {
    themeLabel = 'Vedic Mandala Geometry';
    // Rich saffron-amber to deep temple obsidian gradient
    const bg = ctx.createRadialGradient(
      safeW * 0.5,
      safeH * 0.42,
      minDim * 0.04,
      safeW * 0.5,
      safeH * 0.5,
      maxDim * 0.85,
    );
    bg.addColorStop(0, '#7c2d12');
    bg.addColorStop(0.35, '#451a03');
    bg.addColorStop(0.72, '#1c0f0a');
    bg.addColorStop(1, '#09070a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, safeW, safeH);

    // Warm sunrise golden aura
    const aura = ctx.createRadialGradient(
      safeW * 0.5,
      safeH * 0.44,
      0,
      safeW * 0.5,
      safeH * 0.44,
      minDim * 0.62,
    );
    aura.addColorStop(0, 'rgba(251, 191, 36, 0.44)');
    aura.addColorStop(0.45, 'rgba(245, 158, 11, 0.16)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, safeW, safeH);

    // Sacred geometric mandala rings & lotus petals
    ctx.save();
    ctx.translate(safeW * 0.5, safeH * 0.44);
    const rings = [0.16, 0.25, 0.34, 0.44, 0.54];
    rings.forEach((factor, idx) => {
      const r = minDim * factor;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = idx % 2 === 0 ? 'rgba(253, 224, 71, 0.32)' : 'rgba(251, 146, 60, 0.24)';
      ctx.lineWidth = idx === 2 ? 2.5 : 1.4;
      ctx.stroke();

      const petals = 12 + idx * 4;
      for (let p = 0; p < petals; p++) {
        const angle = (p / petals) * Math.PI * 2 + idx * 0.12;
        ctx.save();
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.ellipse(r * 0.86, 0, r * 0.16, r * 0.055, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.22)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    });

    // Radiating fine sun rays
    for (let ray = 0; ray < 36; ray++) {
      const ang = (ray / 36) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * minDim * 0.1, Math.sin(ang) * minDim * 0.1);
      ctx.lineTo(Math.cos(ang) * maxDim * 0.65, Math.sin(ang) * maxDim * 0.65);
      ctx.strokeStyle = ray % 3 === 0 ? 'rgba(251, 191, 36, 0.14)' : 'rgba(251, 146, 60, 0.06)';
      ctx.lineWidth = ray % 3 === 0 ? 1.8 : 1;
      ctx.stroke();
    }
    ctx.restore();

    // Floating golden diyas / stardust bokeh
    for (let i = 0; i < 64; i++) {
      const px = rand() * safeW;
      const py = rand() * safeH;
      const pr = 1.5 + rand() * 5.5;
      ctx.fillStyle = `rgba(254, 240, 138, ${(0.14 + rand() * 0.42).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === 'nebula') {
    themeLabel = 'Cosmic Nebula';
    const base = ctx.createLinearGradient(0, 0, safeW, safeH);
    base.addColorStop(0, '#040814');
    base.addColorStop(0.5, '#0b1026');
    base.addColorStop(1, '#04060c');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, safeW, safeH);

    // Volumetric cosmic nebula clouds
    const nebulaColors = [
      ['rgba(16, 185, 129, 0.36)', 'rgba(6, 78, 59, 0)'],
      ['rgba(56, 189, 248, 0.34)', 'rgba(12, 74, 110, 0)'],
      ['rgba(139, 92, 246, 0.32)', 'rgba(46, 16, 101, 0)'],
      ['rgba(244, 63, 94, 0.22)', 'rgba(76, 5, 25, 0)'],
    ];
    for (let n = 0; n < 7; n++) {
      const cx = safeW * (0.15 + rand() * 0.7);
      const cy = safeH * (0.15 + rand() * 0.7);
      const rad = minDim * (0.35 + rand() * 0.45);
      const pair = nebulaColors[(n + variantIndex) % nebulaColors.length];
      const g = ctx.createRadialGradient(cx, cy, rad * 0.06, cx, cy, rad);
      g.addColorStop(0, pair[0]);
      g.addColorStop(1, pair[1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, safeW, safeH);
    }

    // Crisp cosmic energy wave ribbons
    ctx.save();
    for (let w = 0; w < 3; w++) {
      ctx.beginPath();
      const baseY = safeH * (0.3 + w * 0.2);
      for (let x = 0; x <= safeW; x += 18) {
        const y =
          baseY +
          Math.sin(x * 0.008 + w * 1.7 + variantIndex) * minDim * 0.09 +
          Math.cos(x * 0.004 - w) * minDim * 0.05;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = w === 0 ? 'rgba(52, 211, 153, 0.28)' : w === 1 ? 'rgba(56, 189, 248, 0.24)' : 'rgba(167, 139, 250, 0.22)';
      ctx.lineWidth = 3 + w * 1.5;
      ctx.stroke();
    }
    ctx.restore();

    // Crisp multi-scale starfield
    for (let s = 0; s < 140; s++) {
      const sx = rand() * safeW;
      const sy = rand() * safeH;
      const sr = s % 11 === 0 ? 2.6 + rand() * 2.2 : 0.7 + rand() * 1.5;
      ctx.fillStyle = `rgba(241, 245, 249, ${(0.25 + rand() * 0.72).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === 'spotlight') {
    themeLabel = 'Studio Spotlight';
    const bg = ctx.createLinearGradient(0, 0, 0, safeH);
    bg.addColorStop(0, '#090d12');
    bg.addColorStop(0.62, '#111827');
    bg.addColorStop(1, '#050608');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, safeW, safeH);

    // Volumetric dual studio softbox beams
    ctx.save();
    const beam1 = ctx.createRadialGradient(
      safeW * 0.24,
      safeH * 0.06,
      minDim * 0.02,
      safeW * 0.36,
      safeH * 0.44,
      maxDim * 0.72,
    );
    beam1.addColorStop(0, 'rgba(16, 185, 129, 0.36)');
    beam1.addColorStop(0.45, 'rgba(16, 185, 129, 0.1)');
    beam1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = beam1;
    ctx.fillRect(0, 0, safeW, safeH);

    const beam2 = ctx.createRadialGradient(
      safeW * 0.82,
      safeH * 0.14,
      minDim * 0.02,
      safeW * 0.68,
      safeH * 0.48,
      maxDim * 0.65,
    );
    beam2.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
    beam2.addColorStop(0.5, 'rgba(56, 189, 248, 0.08)');
    beam2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = beam2;
    ctx.fillRect(0, 0, safeW, safeH);

    // Architectural cyclorama perspective floor grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1.2;
    const horizonY = safeH * 0.66;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(safeW * 0.5 + i * minDim * 0.055, horizonY);
      ctx.lineTo(safeW * 0.5 + i * minDim * 0.22, safeH);
      ctx.stroke();
    }
    for (let r = 0; r < 8; r++) {
      const y = horizonY + Math.pow(r / 7, 1.7) * (safeH - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(safeW, y);
      ctx.stroke();
    }

    // Soft studio lens bokeh orbs
    for (let b = 0; b < 22; b++) {
      const bx = rand() * safeW;
      const by = rand() * safeH * 0.78;
      const br = minDim * (0.018 + rand() * 0.055);
      const bokeh = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      bokeh.addColorStop(0, b % 2 === 0 ? 'rgba(52, 211, 153, 0.16)' : 'rgba(186, 230, 253, 0.13)');
      bokeh.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bokeh;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    themeLabel = 'Editorial Mesh Gradient';
    const palettes: Array<[string, string, string, string]> = [
      ['#062c2b', '#10b981', '#0ea5e9', '#09090b'],
      ['#1e1b4b', '#6366f1', '#ec4899', '#09090b'],
      ['#3b0764', '#a855f7', '#f59e0b', '#09090b'],
      ['#0f172a', '#14b8a6', '#f97316', '#09090b'],
    ];
    const pal = palettes[(seed + variantIndex) % palettes.length];
    const base = ctx.createLinearGradient(0, 0, safeW, safeH);
    base.addColorStop(0, pal[0]);
    base.addColorStop(1, pal[3]);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, safeW, safeH);

    // Smooth silk multi-point mesh orbs
    const meshPoints = [
      { x: 0.22 + rand() * 0.18, y: 0.2 + rand() * 0.18, r: 0.68, color: pal[1] + '66' },
      { x: 0.72 + rand() * 0.18, y: 0.35 + rand() * 0.22, r: 0.62, color: pal[2] + '58' },
      { x: 0.38 + rand() * 0.24, y: 0.78 + rand() * 0.12, r: 0.58, color: pal[1] + '44' },
    ];
    for (const pt of meshPoints) {
      const g = ctx.createRadialGradient(
        safeW * pt.x,
        safeH * pt.y,
        minDim * 0.03,
        safeW * pt.x,
        safeH * pt.y,
        minDim * pt.r,
      );
      g.addColorStop(0, pt.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, safeW, safeH);
    }

    // Subtle crisp diagonal specular silk highlights
    for (let s = 0; s < 4; s++) {
      ctx.save();
      ctx.translate(safeW * (0.15 + s * 0.25), safeH * 0.5);
      ctx.rotate(-0.42);
      const streak = ctx.createLinearGradient(-minDim * 0.4, 0, minDim * 0.4, 0);
      streak.addColorStop(0, 'rgba(255,255,255,0)');
      streak.addColorStop(0.5, 'rgba(255,255,255,0.065)');
      streak.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = streak;
      ctx.fillRect(-minDim * 0.4, -maxDim, minDim * 0.8, maxDim * 2);
      ctx.restore();
    }
  }

  // Subtle editorial vignette on all procedural studio backdrops
  const vig = ctx.createRadialGradient(
    safeW * 0.5,
    safeH * 0.5,
    minDim * 0.28,
    safeW * 0.5,
    safeH * 0.5,
    maxDim * 0.78,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, safeW, safeH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b && b.size > 0) resolve(b);
        else reject(new Error('Failed to encode procedural studio backdrop PNG.'));
      },
      'image/png',
      0.95,
    );
  });

  return { blob, themeLabel, theme };
}

export function buildPollinationsDirectImgUrl(
  prompt: string,
  width: number,
  height: number,
  seed = Date.now(),
): string {
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.trim())}?width=${width}&height=${height}&nologo=true&seed=${seed}&model=flux`;
}

/**
 * Zero-CORS Dual-Pipeline Pollinations FLUX Loader + High-Res Procedural Studio Backdrop Fallback:
 * 1. Direct `new Image()` with `crossOrigin="anonymous"` -> offscreen canvas PNG Blob (bypasses iframe fetch CORS issues)
 * 2. CORS-safe proxy (`images.weserv.nl` / `corsproxy.io`) -> `res.blob()` -> untainted ObjectURL
 * 3. Direct CORS `fetch(url) -> res.blob()`
 * 4. Instant High-Res AI Procedural Studio Backdrop (Vedic Mandala / Cosmic Nebula / Studio Spotlight / Mesh Gradient)
 * Guarantees HTML5 <canvas> ALWAYS gets a crisp, untainted high-res image and NEVER throws Failed to fetch or SecurityError.
 */
async function loadPollinationsDirectImgFallback(
  prompt: string,
  width: number,
  height: number,
  fallbackNote?: string,
  signal?: AbortSignal,
  onStatus?: (status: ImageGenStatusEvent) => void,
  variantIndex = 0,
): Promise<GeneratedImageResult> {
  const seed = generateSafeSeed();
  const directUrl = buildPollinationsDirectImgUrl(prompt, width, height, seed);

  onStatus?.({
    engine: 'Pollinations FLUX',
    message: `Loading Pollinations FLUX via zero-CORS Image loader (${width}×${height})...`,
    level: 'info',
  });

  // 1. Primary: Direct `new Image()` with crossOrigin="anonymous" -> untainted offscreen canvas PNG Blob
  try {
    const blob = await loadCrossOriginImageToBlob(directUrl, POLLINATIONS_TIMEOUT_MS, signal);
    const dataUrl = await blobToDataUrl(blob);
    onStatus?.({
      engine: 'Pollinations FLUX',
      message: `Ready via Pollinations FLUX (${width}×${height}px · CORS-clean)`,
      level: 'ok',
    });
    return {
      blob,
      objectUrl: URL.createObjectURL(blob),
      dataUrl,
      directUrl,
      isDirectImgFallback: false,
      mimeType: blob.type || 'image/png',
      engineUsed: 'pollinations',
      providerLabel: 'Pollinations FLUX (Direct Image)',
      modelUsed: 'flux',
      fallbackNote,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
  }

  // 2. CORS-safe image proxy -> Blob (still 100% untainted Canvas!)
  onStatus?.({
    engine: 'Pollinations FLUX',
    message: 'Direct image blocked by iframe CORS — trying CORS-safe Blob proxy...',
    level: 'warn',
  });
  const stripped = directUrl.replace(/^https?:\/\//i, '');
  const proxyCandidates = [
    `https://images.weserv.nl/?url=${encodeURIComponent(stripped)}&output=png`,
    `https://corsproxy.io/?${encodeURIComponent(directUrl)}`,
  ];
  for (const proxyUrl of proxyCandidates) {
    try {
      const resp = await fetchWithTimeout(
        proxyUrl,
        { method: 'GET', mode: 'cors', credentials: 'omit' },
        18_000,
        signal,
      );
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob.size >= 1024) {
          const dataUrl = await blobToDataUrl(blob);
          onStatus?.({
            engine: 'Pollinations FLUX',
            message: `Ready via Pollinations FLUX Proxy Blob (${width}×${height}px · untainted)`,
            level: 'ok',
          });
          return {
            blob,
            objectUrl: URL.createObjectURL(blob),
            dataUrl,
            directUrl,
            isDirectImgFallback: false,
            mimeType: blob.type || 'image/png',
            engineUsed: 'pollinations',
            providerLabel: 'Pollinations FLUX (Proxy Blob)',
            modelUsed: 'flux',
            fallbackNote,
          };
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
    }
  }

  // 3. Direct CORS fetch attempt as tertiary check
  try {
    const resp = await fetchWithTimeout(
      directUrl,
      { method: 'GET', mode: 'cors', credentials: 'omit' },
      14_000,
      signal,
    );
    if (resp.ok) {
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      const blob = await resp.blob();
      if (blob.size >= 1024 && (!contentType || contentType.startsWith('image/'))) {
        const mimeType = contentType.split(';')[0].trim() || blob.type || 'image/jpeg';
        const dataUrl = await blobToDataUrl(blob);
        onStatus?.({
          engine: 'Pollinations FLUX',
          message: `Ready via Pollinations FLUX Blob (${width}×${height}px · CORS-clean)`,
          level: 'ok',
        });
        return {
          blob,
          objectUrl: URL.createObjectURL(blob),
          dataUrl,
          directUrl,
          isDirectImgFallback: false,
          mimeType,
          engineUsed: 'pollinations',
          providerLabel: 'Pollinations FLUX (Zero-Key Blob)',
          modelUsed: 'flux',
          fallbackNote,
        };
      }
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
  }

  // 4. Instant High-Res AI Procedural Studio Backdrop (100% untainted, works offline/in sandboxed iframes!)
  const procedural = await renderProceduralStudioBackdropBlob(prompt, width, height, variantIndex);
  const dataUrl = await blobToDataUrl(procedural.blob);
  const exactNotice = `Pollinations blocked by sandbox CORS — rendered instant high-res Procedural Studio Backdrop (${procedural.themeLabel} · ${width}×${height}px).`;
  onStatus?.({
    engine: 'Studio Backdrop',
    message: exactNotice,
    level: 'warn',
  });
  return {
    blob: procedural.blob,
    objectUrl: URL.createObjectURL(procedural.blob),
    dataUrl,
    isDirectImgFallback: false,
    mimeType: 'image/png',
    engineUsed: 'pollinations',
    providerLabel: `Procedural Studio (${procedural.themeLabel})`,
    modelUsed: `procedural-${procedural.theme}`,
    fallbackNote: fallbackNote ? `${fallbackNote} · ${exactNotice}` : exactNotice,
  };
}

async function fetchPollinationsImageBlob(
  prompt: string,
  aspect: '16:9' | '9:16' | '1:1',
  pollinationsKey?: ApiKeyEntry | null,
  signal?: AbortSignal,
  modelOverride?: string,
): Promise<{ blob: Blob; authenticated: boolean; modelUsed: string; latencyMs: number }> {
  const started = performance.now();
  const token = pollinationsKey?.apiKey.trim() || '';
  const requestedModel = (modelOverride || pollinationsKey?.model || '').trim();
  const preferredModel =
    requestedModel && /^(flux|gptimage|flux-realism|kontext|zimage|turbo|seedream|nanobanana)$/i.test(requestedModel)
      ? requestedModel
      : 'flux';

  const { width, height } = resolvePollinationsDimensions(aspect);
  const encodedPrompt = encodeURIComponent(prompt.trim());
  const authHeaders: Record<string, string> | undefined = token
    ? { Authorization: `Bearer ${token}` }
    : undefined;
  const authenticated = Boolean(token);

  const buildQuery = (modelId: string, seed: number, includeEnhance: boolean) =>
    `model=${encodeURIComponent(modelId)}&width=${width}&height=${height}${
      includeEnhance ? '&enhance=true' : ''
    }&nologo=true&seed=${seed}`;

  const tryEndpoint = async (url: string): Promise<Blob> => {
    const resp = await fetchWithTimeout(
      url,
      { method: 'GET', headers: authHeaders },
      POLLINATIONS_TIMEOUT_MS,
      signal,
    );
    if (!resp.ok) {
      let detail = `Pollinations HTTP ${resp.status}`;
      try {
        const errText = (await resp.text()).trim();
        if (errText) detail = `Pollinations HTTP ${resp.status}: ${errText.slice(0, 140)}`;
      } catch {
        // keep status
      }
      const err = new Error(detail) as Error & { httpStatus?: number };
      err.httpStatus = resp.status;
      throw err;
    }
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const blob = await resp.blob();
    if (blob.size < 512 || (contentType && !contentType.startsWith('image/'))) {
      throw new Error('Pollinations returned a non-image payload.');
    }
    await validateHighResImageBlob(blob);
    return blob;
  };

  // Automatic 2-attempt retry (3 total tries) with a fresh random seed and 1.5s delay
  // whenever a request times out, returns transient 502/503/504, or yields a low-res thumbnail.
  return await runWithTransientRetry(async () => {
    const seed = generateSafeSeed();
    const candidateModels =
      preferredModel === 'flux' ? ['flux'] : [preferredModel, 'flux'];
    let lastError: (Error & { httpStatus?: number }) | null = null;

    for (const modelId of candidateModels) {
      const enhancedQuery = buildQuery(modelId, seed, true);
      const plainQuery = buildQuery(modelId, seed, false);

      const primaryUrl = token
        ? `https://gen.pollinations.ai/image/${encodedPrompt}?${enhancedQuery}`
        : `https://image.pollinations.ai/prompt/${encodedPrompt}?${enhancedQuery}`;
      const primaryNoEnhanceUrl = token
        ? `https://gen.pollinations.ai/image/${encodedPrompt}?${plainQuery}`
        : `https://image.pollinations.ai/prompt/${encodedPrompt}?${plainQuery}`;
      const legacyUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?${enhancedQuery}`;

      try {
        const blob = await tryEndpoint(primaryUrl);
        return {
          blob,
          authenticated,
          modelUsed: modelId,
          latencyMs: Math.round(performance.now() - started),
        };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        const typedErr = err as Error & { httpStatus?: number };
        lastError = typedErr instanceof Error ? typedErr : new Error(String(err));

        // If a strict validator rejects `enhance=true` with HTTP 400, immediately retry Full HD without `enhance=true`
        if (typedErr.httpStatus === 400) {
          try {
            const blob = await tryEndpoint(primaryNoEnhanceUrl);
            return {
              blob,
              authenticated,
              modelUsed: modelId,
              latencyMs: Math.round(performance.now() - started),
            };
          } catch (noEnhErr) {
            if (noEnhErr instanceof Error && noEnhErr.name === 'AbortError') throw noEnhErr;
            lastError = noEnhErr as Error & { httpStatus?: number };
          }
        }

        // If an optional model (gptimage / flux-realism) is rejected with 400/404, try locked `flux` next
        if (
          modelId !== 'flux' &&
          (lastError.httpStatus === 400 || lastError.httpStatus === 404 || lastError.httpStatus === 422)
        ) {
          continue;
        }

        // If gen.pollinations.ai returned 400/401, fallback cleanly to image.pollinations.ai with Bearer header
        if (token && (lastError.httpStatus === 400 || lastError.httpStatus === 401)) {
          try {
            const blob = await tryEndpoint(legacyUrl);
            return {
              blob,
              authenticated,
              modelUsed: modelId,
              latencyMs: Math.round(performance.now() - started),
            };
          } catch (fbErr) {
            if (fbErr instanceof Error && fbErr.name === 'AbortError') throw fbErr;
            lastError = fbErr as Error & { httpStatus?: number };
          }
        }

        throw lastError;
      }
    }

    throw lastError || new Error('Pollinations image request failed.');
  }, signal);
}

async function buildResult(
  blob: Blob,
  mimeType: string,
  engineUsed: GeneratedImageResult['engineUsed'],
  providerLabel: string,
  modelUsed: string,
  fallbackNote?: string,
): Promise<GeneratedImageResult> {
  const dataUrl = await blobToDataUrl(blob);
  return {
    blob,
    objectUrl: URL.createObjectURL(blob),
    dataUrl,
    mimeType,
    engineUsed,
    providerLabel,
    modelUsed,
    fallbackNote,
  };
}

export interface ImageGenStatusEvent {
  engine: string;
  message: string;
  level: 'info' | 'warn' | 'error' | 'ok';
}

export interface GenerateImageOptions {
  prompt: string;
  width: number;
  height: number;
  aspect: '16:9' | '9:16' | '1:1';
  engine: ImageGenerationEngine;
  apiKeys: ApiKeyEntry[];
  cloudflareConfig?: CloudflareConfig | null;
  videoApiKeys?: VideoApiKeyEntry[];
  /** Built-in cinematic HD prompt enhancer (ON by default) */
  enhancePrompt?: boolean;
  /** Optional scene index to ensure distinct procedural fallback themes per scene */
  variantIndex?: number;
  onStatus?: (event: ImageGenStatusEvent) => void;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  signal?: AbortSignal;
}

/**
 * Strict Image-Only Router with Live Telemetry & Zero-Taint Blob Fallback:
 * Routes ONLY across true image-generation providers:
 *   1. Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell, @cf/stabilityai/stable-diffusion-xl-base-1.0)
 *   2. Hugging Face Inference API (black-forest-labs/FLUX.1-schnell -> res.blob())
 *   3. Zero-Key CORS-Safe Pollinations FLUX (Blob fetch + CORS proxy fallback)
 */
export async function generateImageWithFallback(
  options: GenerateImageOptions,
): Promise<GeneratedImageResult> {
  const rawPrompt = options.prompt.trim();
  if (!rawPrompt) {
    throw new Error('Please enter an image prompt first.');
  }
  const cleanedPrompt = enhanceImagePrompt(rawPrompt, options.enhancePrompt !== false);

  const cfConfig = options.cloudflareConfig ?? loadCloudflareConfig();
  const cfReady = isCloudflareConfigured(cfConfig);
  const currentImageLock = loadStickyModelLocks().lockedImageModel;

  // Normalize any legacy saved engine ('openrouter' | 'gemini') to 'auto'
  const normalizedEngine: ImageGenerationEngine =
    options.engine === 'cloudflare' ||
    options.engine === 'huggingface' ||
    options.engine === 'pollinations'
      ? options.engine
      : 'auto';

  const candidates: RankedImageCandidate[] = buildRankedImageCandidates({
    apiKeys: options.apiKeys,
    cloudflareConfig: cfConfig,
    cloudflareReady: cfReady,
    videoApiKeys: options.videoApiKeys,
    lockedImageModel: currentImageLock,
    engineFilter: normalizedEngine,
  });

  if (candidates.length === 0) {
    if (normalizedEngine === 'cloudflare') {
      throw new Error(
        'Cloudflare Workers AI is not configured. Save your Cloudflare Account ID + API Token (or Worker Proxy URL) in the Keys tab, or switch to Auto.',
      );
    }
    if (normalizedEngine === 'huggingface') {
      throw new Error(
        'No Hugging Face token (hf_...) found in the Keys tab. Add a Hugging Face key or switch to Auto.',
      );
    }
  }

  const fallbackReasons: string[] = [];

  for (const cand of candidates) {
    if (options.signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }

    try {
      let blob: Blob;
      let mimeType = 'image/jpeg';
      let modelUsed = cand.model;
      let providerLabel = cand.providerLabel;

      if (cand.provider === 'cloudflare') {
        options.onStatus?.({
          engine: 'Cloudflare Workers AI',
          message: `Generating via Cloudflare (${cand.model})...`,
          level: 'info',
        });
        const res = await runWithTransientRetry(async () => {
          const out = await callCloudflareWorkersImage(
            { ...cfConfig, modelId: cand.model },
            cleanedPrompt,
            options.signal,
          );
          await validateHighResImageBlob(out.blob);
          return out;
        }, options.signal);
        blob = res.blob;
        mimeType = res.mimeType;
        modelUsed = res.modelUsed;
      } else if (cand.provider === 'huggingface' && cand.hfToken) {
        options.onStatus?.({
          engine: 'Hugging Face FLUX',
          message: `Generating via Hugging Face (${cand.model})...`,
          level: 'info',
        });
        const res = await callHuggingFaceImage(
          cand.hfToken,
          cleanedPrompt,
          options.signal,
          cand.model,
          options.width,
          options.height,
        );
        await validateHighResImageBlob(res.blob);
        clearHfKeyPaymentRequired(cand.keyId);
        if (cand.keyEntry) {
          options.onKeyHealthUpdate?.(cand.keyEntry.id, 'healthy', res.latencyMs);
        }
        blob = res.blob;
        mimeType = res.mimeType;
        modelUsed = res.modelUsed;
      } else if (cand.provider === 'pollinations') {
        if (!cand.keyEntry) {
          const dims = resolvePollinationsDimensions(options.aspect);
          const fallbackNote =
            fallbackReasons.length > 0
              ? `Fallback (${fallbackReasons.slice(0, 2).join(' → ')}) → Pollinations FLUX Blob`
              : undefined;
          return await loadPollinationsDirectImgFallback(
            cleanedPrompt,
            options.width || dims.width,
            options.height || dims.height,
            fallbackNote,
            options.signal,
            options.onStatus,
            options.variantIndex ?? 0,
          );
        }
        options.onStatus?.({
          engine: 'Pollinations FLUX',
          message: `Generating via Pollinations FLUX (${cand.keyEntry.label})...`,
          level: 'info',
        });
        const res = await fetchPollinationsImageBlob(
          cleanedPrompt,
          options.aspect,
          cand.keyEntry,
          options.signal,
          cand.model,
        );
        if (res.authenticated && cand.keyEntry) {
          options.onKeyHealthUpdate?.(cand.keyEntry.id, 'healthy', res.latencyMs);
        }
        blob = res.blob;
        mimeType = res.blob.type || 'image/jpeg';
        modelUsed = res.modelUsed;
        providerLabel = `Pollinations FLUX (${cand.keyEntry.label})`;
      } else {
        continue;
      }

      // Sticky Lock onto the working true image provider + model
      updateStickyModelLock('image', {
        locked: true,
        category: 'image',
        keyId: cand.keyId,
        provider: cand.provider,
        providerLabel,
        model: modelUsed,
        lockedAt: Date.now(),
        source: cand.isLockedMatch && currentImageLock?.source === 'manual' ? 'manual' : 'auto',
      });

      const fallbackNote =
        fallbackReasons.length > 0
          ? `Fallback (${fallbackReasons.slice(0, 2).join(' → ')}) → ${providerLabel}`
          : undefined;

      options.onStatus?.({
        engine: providerLabel,
        message: fallbackNote || `Generated via ${providerLabel} (${modelUsed})`,
        level: 'ok',
      });

      return await buildResult(blob, mimeType, cand.provider, providerLabel, modelUsed, fallbackNote);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      const typedErr = err as Error & { httpStatus?: number };
      const status = typedErr.httpStatus;
      const msg = typedErr.message || `${cand.displayName} failed`;

      const isHf402 =
        cand.provider === 'huggingface' &&
        (status === 402 || /\b402\b|payment required|monthly included credits|no credit/i.test(msg));
      if (isHf402) {
        markHfKeyPaymentRequired(cand.keyId);
        if (cand.keyEntry) {
          options.onKeyHealthUpdate?.(
            cand.keyEntry.id,
            'error',
            undefined,
            'HTTP 402 (Paid Credits Required) — Auto-skipped → Pollinations FLUX',
          );
        }
      } else if (cand.keyEntry) {
        if (status === 429 || /HTTP 429|quota|rate/i.test(msg)) {
          options.onKeyHealthUpdate?.(cand.keyEntry.id, 'rate_limited', undefined, msg);
        } else if (status === 401 || status === 403 || /HTTP (401|403)/.test(msg)) {
          options.onKeyHealthUpdate?.(cand.keyEntry.id, 'invalid', undefined, msg);
        }
      }

      if (cand.isLockedMatch) {
        updateStickyModelLock('image', null);
      }

      const shortReason = `${cand.displayName}: ${msg.slice(0, 90)}`;
      fallbackReasons.push(shortReason);
      options.onStatus?.({
        engine: cand.displayName,
        message: `${shortReason} → Switching to next image engine...`,
        level: 'warn',
      });
    }
  }

  // Ultimate zero-key CORS-safe Pollinations FLUX Blob fallback
  const dims = resolvePollinationsDimensions(options.aspect);
  const w = options.width || dims.width;
  const h = options.height || dims.height;
  const fallbackSummary =
    fallbackReasons.length > 0
      ? `Fallback (${fallbackReasons[0]}) → Pollinations FLUX Blob`
      : 'Generated via Pollinations FLUX (Zero-Key Blob)';

  return await loadPollinationsDirectImgFallback(
    cleanedPrompt,
    w,
    h,
    fallbackSummary,
    options.signal,
    options.onStatus,
    options.variantIndex ?? 0,
  );
}

// ---------- Upgrade 5: Reliable Per-Shot Multi-Provider AI Image Waterfall ----------

async function callGeminiImagenPredict(
  keyEntry: ApiKeyEntry,
  prompt: string,
  aspectHint: '16:9' | '9:16' | '1:1',
  signal?: AbortSignal,
): Promise<{ blob: Blob; mimeType: string; latencyMs: number; modelUsed: string }> {
  const started = performance.now();
  const modelId = 'imagen-3.0-generate-002';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:predict?key=${encodeURIComponent(keyEntry.apiKey.trim())}`;

  const resp = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt: prompt.trim() }],
        parameters: {
          sampleCount: 1,
          aspectRatio: aspectHint,
        },
      }),
    },
    GEMINI_IMAGE_TIMEOUT_MS,
    signal,
  );

  const latencyMs = Math.round(performance.now() - started);
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(extractGeminiErrorMessage(errText, resp.status)) as Error & {
      httpStatus?: number;
    };
    err.httpStatus = resp.status;
    throw err;
  }

  const data = (await resp.json()) as {
    predictions?: Array<{ bytesBase64Encoded?: string; mimeType?: string }>;
  };
  const pred = data.predictions?.[0];
  if (!pred?.bytesBase64Encoded) {
    throw new Error('Imagen returned no image prediction bytes.');
  }
  const mime = pred.mimeType || 'image/png';
  const blob = base64ToBlob(pred.bytesBase64Encoded, mime);
  await validateHighResImageBlob(blob);
  return { blob, mimeType: mime, latencyMs, modelUsed: modelId };
}

export interface ShotImageWaterfallOptions {
  prompt: string;
  styleAnchor?: string;
  aspect: '16:9' | '9:16' | '1:1';
  apiKeys?: ApiKeyEntry[];
  videoApiKeys?: VideoApiKeyEntry[];
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onStatus?: (message: string) => void;
  signal?: AbortSignal;
}

export interface ShotImageWaterfallResult {
  dataUrl: string;
  providerLabel: string;
  modelUsed: string;
}

/**
 * Per-Shot Multi-Provider AI Image Waterfall (Upgrade 5 + Style Anchor Consistency):
 *   1. Hugging Face Inference (`black-forest-labs/FLUX.1-schnell`) if HF token is saved
 *   2. Google Gemini / Imagen API (`gemini-2.5-flash-image` -> `imagen-3.0-generate-002`) if Gemini key is saved
 *   3. Pollinations AI CORS-safe Blob fallback ONLY if no configured keys succeed/exist
 * Prepends any locked `styleAnchor` cue so every shot in the same video shares consistent
 * color grading, lighting, and artistic language.
 */
export async function generateShotImageWaterfall(
  options: ShotImageWaterfallOptions,
): Promise<ShotImageWaterfallResult> {
  const anchoredPrompt = options.styleAnchor?.trim()
    ? `${options.styleAnchor.trim()}. Scene subject: ${options.prompt.trim()}`
    : options.prompt;
  const cleanedPrompt = enhanceImagePrompt(anchoredPrompt, true);
  const dims =
    options.aspect === '9:16'
      ? { width: 768, height: 1344 }
      : options.aspect === '1:1'
        ? { width: 1024, height: 1024 }
        : { width: 1344, height: 768 };

  const errors: string[] = [];

  // Priority 1: Hugging Face Inference (black-forest-labs/FLUX.1-schnell)
  const hfTokens = collectHuggingFaceTokens(options.videoApiKeys, options.apiKeys);
  for (const hfToken of hfTokens) {
    if (options.signal?.aborted) throw new DOMException('Request aborted', 'AbortError');
    try {
      options.onStatus?.('Hugging Face FLUX.1-schnell');
      const res = await runWithTransientRetry(
        async () => {
          const out = await callHuggingFaceImage(
            hfToken,
            cleanedPrompt,
            options.signal,
            HUGGINGFACE_IMAGE_MODEL,
            dims.width,
            dims.height,
          );
          await validateHighResImageBlob(out.blob);
          return out;
        },
        options.signal,
        1,
        1200,
      );
      const dataUrl = await blobToDataUrl(res.blob);
      return {
        dataUrl,
        providerLabel: 'Hugging Face FLUX.1-schnell',
        modelUsed: res.modelUsed,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      errors.push(`HF: ${err instanceof Error ? err.message.slice(0, 70) : 'failed'}`);
    }
  }

  // Priority 2: Google Gemini / Imagen API (gemini-2.5-flash-image -> imagen-3.0-generate-002)
  const geminiKeys = getActiveGeminiKeys(options.apiKeys);
  for (const gKey of geminiKeys) {
    if (options.signal?.aborted) throw new DOMException('Request aborted', 'AbortError');
    try {
      options.onStatus?.(`Gemini Image (${gKey.label})`);
      const res = await runWithTransientRetry(
        async () => {
          try {
            const out = await callGeminiNativeImage(
              gKey,
              cleanedPrompt,
              options.aspect,
              options.signal,
              GEMINI_IMAGE_MODEL,
            );
            await validateHighResImageBlob(out.blob);
            return out;
          } catch (nativeErr) {
            if (nativeErr instanceof Error && nativeErr.name === 'AbortError') throw nativeErr;
            return await callGeminiImagenPredict(gKey, cleanedPrompt, options.aspect, options.signal);
          }
        },
        options.signal,
        1,
        1200,
      );
      options.onKeyHealthUpdate?.(gKey.id, 'healthy', res.latencyMs);
      const dataUrl = await blobToDataUrl(res.blob);
      return {
        dataUrl,
        providerLabel: `Google ${res.modelUsed}`,
        modelUsed: res.modelUsed,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      const typed = err as Error & { httpStatus?: number };
      if (typed.httpStatus === 429) {
        options.onKeyHealthUpdate?.(gKey.id, 'rate_limited', undefined, typed.message);
      } else if (typed.httpStatus === 401 || typed.httpStatus === 403) {
        options.onKeyHealthUpdate?.(gKey.id, 'invalid', undefined, typed.message);
      }
      errors.push(`Gemini: ${typed.message?.slice(0, 70) || 'failed'}`);
    }
  }

  // Priority 3: Pollinations AI CORS-safe Blob Fallback (only when HF & Gemini aren't configured or failed)
  if (options.signal?.aborted) throw new DOMException('Request aborted', 'AbortError');
  try {
    options.onStatus?.('Pollinations FLUX Fallback');
    const polKey = getActivePollinationsKey(options.apiKeys);
    const res = await fetchPollinationsImageBlob(
      cleanedPrompt,
      options.aspect,
      polKey,
      options.signal,
      'flux',
    );
    const dataUrl = await blobToDataUrl(res.blob);
    return {
      dataUrl,
      providerLabel: 'Pollinations FLUX',
      modelUsed: res.modelUsed,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    errors.push(`Pollinations: ${err instanceof Error ? err.message.slice(0, 70) : 'failed'}`);
  }

  throw new Error(
    `AI visual unavailable (${errors.slice(0, 2).join(' · ') || 'network error'}) — using 60fps procedural vectors.`,
  );
}

