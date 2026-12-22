import { PROVIDER_PRESETS } from '../data/starterWorkspace';
import {
  ApiKeyEntry,
  CloudflareConfig,
  ElevenLabsKeyEntry,
  KeyHealthStatus,
  KeyQuotaInfo,
} from '../types/studio';
import { isCloudflareConfigured } from './imageService';
import { DEFAULT_CLOUDFLARE_MODELS } from './storage';

const DISCOVERY_TIMEOUT_MS = 14_000;

export const HF_SUPPORTED_MEDIA_MODELS = [
  'black-forest-labs/FLUX.1-schnell',
  'Wan-AI/Wan2.1-T2V-14B',
  'Qwen/Qwen-Image',
  'black-forest-labs/FLUX.1-dev',
];

export interface KeySyncResult {
  status: KeyHealthStatus;
  latencyMs: number;
  supportedModels: string[];
  quota: KeyQuotaInfo;
  detail?: string;
}

export interface GrandTotalQuotaSummary {
  totalActiveKeys: number;
  totalSavedKeys: number;
  totalDiscoveredModels: number;
  combinedUsdRemaining: number;
  usdProviderCount: number;
  combinedVoiceCharsRemaining: number;
  combinedVoiceCharsLimit: number;
  elevenLabsKeyCount: number;
  geminiFreeKeyCount: number;
  groqFreeKeyCount: number;
  nvidiaKeyCount: number;
  hfKeyCount: number;
  pollinationsKeyCount: number;
  cloudflareActive: boolean;
  cloudflareNeuronsDaily: number;
  totalRequestsToday: number;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getKeyUsageToday(item: { usageToday?: number; usageDate?: string }): number {
  if (!item.usageDate || item.usageDate !== getTodayDateKey()) return 0;
  return typeof item.usageToday === 'number' && Number.isFinite(item.usageToday)
    ? item.usageToday
    : 0;
}

export function incrementDailyUsage<T extends { usageToday?: number; usageDate?: string }>(
  item: T,
): T {
  const today = getTodayDateKey();
  const prevCount = item.usageDate === today ? item.usageToday || 0 : 0;
  return {
    ...item,
    usageDate: today,
    usageToday: prevCount + 1,
  };
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return '$0.00';
  const clamped = Math.max(0, amount);
  return `$${clamped.toFixed(2)}`;
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DISCOVERY_TIMEOUT_MS,
): Promise<{ ok: boolean; status: number; data: unknown; rawText: string }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    const rawText = await resp.text();
    let data: unknown = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }
    return { ok: resp.ok, status: resp.status, data, rawText };
  } finally {
    window.clearTimeout(timer);
  }
}

function dedupeModels(models: string[], fallbackCurrent?: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (m: string) => {
    const cleaned = m.trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  };
  for (const m of models) push(m);
  if (fallbackCurrent) push(fallbackCurrent);
  return out;
}

async function syncGeminiKey(entry: ApiKeyEntry): Promise<KeySyncResult> {
  const started = performance.now();
  const key = entry.apiKey.trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=100`;

  const res = await fetchJsonWithTimeout(url, { method: 'GET' });
  const latencyMs = Math.round(performance.now() - started);

  if (!res.ok) {
    const status: KeyHealthStatus =
      res.status === 400 || res.status === 401 || res.status === 403
        ? 'invalid'
        : res.status === 429
          ? 'rate_limited'
          : 'error';
    const errObj = res.data as { error?: { message?: string } } | null;
    const msg = errObj?.error?.message || `Gemini HTTP ${res.status}`;
    return {
      status,
      latencyMs,
      supportedModels: entry.supportedModels || [...PROVIDER_PRESETS.gemini.models],
      quota: {
        ...entry.quota,
        tierLabel: 'Gemini AI Studio',
        lastSyncedAt: Date.now(),
        lastQuotaError: msg.slice(0, 150),
      },
      detail: msg.slice(0, 160),
    };
  }

  const body = res.data as {
    models?: Array<{
      name?: string;
      supportedGenerationMethods?: string[];
    }>;
  } | null;

  const rawList = Array.isArray(body?.models) ? body.models : [];
  const discovered: string[] = [];
  for (const m of rawList) {
    const methods = Array.isArray(m.supportedGenerationMethods)
      ? m.supportedGenerationMethods
      : [];
    const cleanName = (m.name || '').replace(/^models\//i, '').trim();
    if (!cleanName) continue;
    const isImageModel = /imagen|flash-image|image-generation/i.test(cleanName);
    const supportsGen =
      methods.includes('generateContent') ||
      methods.includes('predict') ||
      isImageModel ||
      /gemini/i.test(cleanName);
    if (!supportsGen) continue;
    if (/(:|-)batch($|[-_/:])|-live($|[-_/:])|native[-_]?audio|tts|veo|embedding|aqa|bison|gecko|text-embedding/i.test(cleanName)) continue;
    // Exclude deprecated Gemini 2.5 Pro/Flash text endpoints (keep image-specific models for Media Studio)
    if (!isImageModel && /gemini-2\.5-(pro|flash)/i.test(cleanName)) continue;
    discovered.push(cleanName);
  }

  // Prioritize active Gemini 4 / 3 / 2.0 / Imagen models at the top
  const ranked = discovered.sort((a, b) => {
    const score = (id: string) => {
      if (id.startsWith('gemini-4')) return 0;
      if (id.startsWith('gemini-3') && !id.includes('lite')) return 1;
      if (id.startsWith('gemini-3')) return 2;
      if (id.includes('flash-image')) return 3;
      if (id.startsWith('gemini-2.0')) return 4;
      if (id.startsWith('imagen')) return 5;
      if (id.startsWith('gemini-')) return 6;
      return 10;
    };
    const diff = score(a) - score(b);
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  const safeFallbackModel =
    entry.model &&
    !/(:|-)batch($|[-_/:])|-live($|[-_/:])|native[-_]?audio|tts|veo|embedding|aqa|gemini-2\.5-(pro|flash)/i.test(
      entry.model,
    )
      ? entry.model
      : undefined;
  const supportedModels = dedupeModels(
    ranked.length > 0 ? ranked : PROVIDER_PRESETS.gemini.models,
    safeFallbackModel,
  );

  return {
    status: 'healthy',
    latencyMs,
    supportedModels,
    quota: {
      tierLabel: 'Gemini Free Tier',
      quotaLabel: `Free Tier Active — ${supportedModels.length} Models`,
      lastSyncedAt: Date.now(),
    },
  };
}

async function syncOpenRouterKey(entry: ApiKeyEntry): Promise<KeySyncResult> {
  const started = performance.now();
  const key = entry.apiKey.trim();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
  };

  const [modelsRes, creditsRes, keyInfoRes] = await Promise.all([
    fetchJsonWithTimeout('https://openrouter.ai/api/v1/models', { method: 'GET', headers }).catch(
      () => null,
    ),
    fetchJsonWithTimeout('https://openrouter.ai/api/v1/credits', { method: 'GET', headers }).catch(
      () => null,
    ),
    fetchJsonWithTimeout('https://openrouter.ai/api/v1/key', { method: 'GET', headers }).catch(
      () => null,
    ),
  ]);

  const latencyMs = Math.round(performance.now() - started);

  // Check if key itself is explicitly invalid (401/403 from credits or key endpoint)
  if (
    (keyInfoRes && (keyInfoRes.status === 401 || keyInfoRes.status === 403)) ||
    (creditsRes && creditsRes.status === 401)
  ) {
    return {
      status: 'invalid',
      latencyMs,
      supportedModels: entry.supportedModels || [...PROVIDER_PRESETS.openrouter.models],
      quota: {
        ...entry.quota,
        lastSyncedAt: Date.now(),
        lastQuotaError: 'Invalid or unauthorized OpenRouter API key (HTTP 401).',
      },
      detail: 'Invalid or unauthorized OpenRouter API key.',
    };
  }

  let totalUsd: number | undefined;
  let usedUsd: number | undefined;
  let remainingUsd: number | undefined;
  let isFreeTierAccount = false;
  let tierLabel = 'OpenRouter';

  if (creditsRes?.ok) {
    const cData = (
      creditsRes.data as { data?: { total_credits?: number; total_usage?: number } } | null
    )?.data;
    if (
      cData &&
      typeof cData.total_credits === 'number' &&
      typeof cData.total_usage === 'number'
    ) {
      totalUsd = cData.total_credits;
      usedUsd = cData.total_usage;
      remainingUsd = Math.max(0, cData.total_credits - cData.total_usage);
      isFreeTierAccount = remainingUsd <= 0.001;
      tierLabel = remainingUsd > 0.001 ? 'Paid Credits' : 'Free Tier (:free)';
    }
  }

  if (remainingUsd === undefined && keyInfoRes?.ok) {
    const kData = (
      keyInfoRes.data as {
        data?: {
          limit?: number | null;
          limit_remaining?: number | null;
          usage?: number;
          is_free_tier?: boolean;
        };
      } | null
    )?.data;
    if (kData) {
      if (typeof kData.limit_remaining === 'number') {
        remainingUsd = Math.max(0, kData.limit_remaining);
        if (typeof kData.limit === 'number') totalUsd = kData.limit;
        if (typeof kData.usage === 'number') usedUsd = kData.usage;
        isFreeTierAccount = remainingUsd <= 0.001;
      } else if (kData.is_free_tier) {
        isFreeTierAccount = true;
        tierLabel = 'Free Tier (:free)';
      }
    }
  }

  let discovered: string[] = [];
  if (modelsRes?.ok) {
    const payload = modelsRes.data as {
      data?: Array<{ id?: string; pricing?: { prompt?: string; completion?: string } }>;
    } | null;
    const list = Array.isArray(payload?.data) ? payload.data : [];

    const freeModels: string[] = [];
    const imageModels: string[] = [];
    const paidModels: string[] = [];

    for (const item of list) {
      const id = (item.id || '').trim();
      if (!id) continue;
      if (
        /(:|-)batch($|[-_/:])|-live($|[-_/:])|native[-_]?audio|tts|veo|embedding|aqa|whisper|moderation|guard/i.test(
          id,
        )
      ) {
        continue;
      }
      const isImage = /(image|flux|dall-e|imagen|riverflow|seedream)/i.test(id);
      if (!isImage && /gemini-2\.5-(pro|flash)/i.test(id)) continue;
      const isFree = id.endsWith(':free');
      if (isImage) {
        if (!isFreeTierAccount || isFree) imageModels.push(id);
      } else if (isFree) {
        freeModels.push(id);
      } else if (!isFreeTierAccount) {
        paidModels.push(id);
      }
    }

    const rankOpenRouterFree = (id: string): number => {
      const lower = id.toLowerCase();
      if (/scaledown|tool[-_]?call|free[-_]?router|openrouter\/(auto|free)/.test(lower)) return 99;
      if (/qwen.*coder/.test(lower)) return 0;
      if (/deepseek[-_/]chat[-_]?v3|deepseek[-_/]v3/.test(lower)) return 1;
      if (/llama-3\.3-70b/.test(lower)) return 2;
      if (/nemotron[-_]?3[-_]?ultra|nemotron[-_]?ultra/.test(lower)) return 3;
      if (/deepseek[-_/]r1/.test(lower)) return 4;
      if (/qwen(?!.*(0\.5b|1\.5b|3b|4b))/.test(lower)) return 5;
      if (/deepseek/.test(lower)) return 6;
      if (/gemma-3-27b/.test(lower)) return 7;
      if (/(0\.5b|1b|1\.5b|2b|3b|4b|nano|tiny)/.test(lower)) return 50;
      return 20;
    };

    freeModels.sort((a, b) => {
      const diff = rankOpenRouterFree(a) - rankOpenRouterFree(b);
      return diff !== 0 ? diff : a.localeCompare(b);
    });

    // For $0 / Free Tier OpenRouter keys, strictly store ONLY :free models (never paid 402 models)
    discovered = isFreeTierAccount
      ? [...freeModels, ...imageModels]
      : [...freeModels, ...imageModels, ...paidModels.slice(0, 60)];
  }

  const safeOrFallback =
    entry.model &&
    !/(:|-)batch($|[-_/:])|-live($|[-_/:])|native[-_]?audio|tts|veo|embedding|aqa|gemini-2\.5-(pro|flash)/i.test(
      entry.model,
    ) &&
    (!isFreeTierAccount || entry.model.trim().endsWith(':free'))
      ? entry.model
      : undefined;
  const supportedModels = dedupeModels(
    discovered.length > 0 ? discovered : PROVIDER_PRESETS.openrouter.models,
    safeOrFallback,
  );

  const quotaLabel =
    typeof remainingUsd === 'number'
      ? remainingUsd > 0.001
        ? `${formatUsd(remainingUsd)} left`
        : `Free Tier (:free) — ${supportedModels.length} Models`
      : isFreeTierAccount
        ? `Free Tier (:free) — ${supportedModels.length} Models`
        : `Active — ${supportedModels.length} Models`;

  return {
    status: 'healthy',
    latencyMs,
    supportedModels,
    quota: {
      remainingUsd,
      totalUsd,
      usedUsd,
      tierLabel,
      quotaLabel,
      lastSyncedAt: Date.now(),
    },
  };
}

async function syncGroqKey(entry: ApiKeyEntry): Promise<KeySyncResult> {
  const started = performance.now();
  const res = await fetchJsonWithTimeout('https://api.groq.com/openai/v1/models', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${entry.apiKey.trim()}`,
    },
  });
  const latencyMs = Math.round(performance.now() - started);

  if (!res.ok) {
    const status: KeyHealthStatus =
      res.status === 401 || res.status === 403
        ? 'invalid'
        : res.status === 429
          ? 'rate_limited'
          : 'error';
    return {
      status,
      latencyMs,
      supportedModels: entry.supportedModels || [...PROVIDER_PRESETS.groq.models],
      quota: {
        ...entry.quota,
        tierLabel: 'Groq Free Tier',
        lastSyncedAt: Date.now(),
        lastQuotaError: `Groq HTTP ${res.status}`,
      },
      detail: `Groq returned HTTP ${res.status}`,
    };
  }

  const payload = res.data as { data?: Array<{ id?: string; active?: boolean }> } | null;
  const list = Array.isArray(payload?.data) ? payload.data : [];
  const discovered = list
    .filter((m) => m.id && m.active !== false)
    .map((m) => m.id!.trim())
    .filter(
      (id) =>
        !/(:|-)batch($|[-_/:])|-live($|[-_/:])|native[-_]?audio|whisper|tts|veo|imagen|embed|aqa|guard|moderation/i.test(
          id,
        ),
    )
    .sort((a, b) => {
      const rank = (id: string) => {
        const lower = id.toLowerCase();
        if (lower.includes('qwen') && lower.includes('coder')) return 0;
        if (lower.includes('deepseek-r1') || lower.includes('deepseek-v3')) return 1;
        if (lower.includes('llama-3.3-70b')) return 2;
        if (lower.includes('qwen') || lower.includes('deepseek')) return 3;
        if (lower.includes('llama-4') || lower.includes('llama-3.1')) return 4;
        return 6;
      };
      const diff = rank(a) - rank(b);
      return diff !== 0 ? diff : a.localeCompare(b);
    });

  const supportedModels = dedupeModels(
    discovered.length > 0 ? discovered : PROVIDER_PRESETS.groq.models,
    entry.model,
  );

  return {
    status: 'healthy',
    latencyMs,
    supportedModels,
    quota: {
      tierLabel: 'Groq Free Tier',
      quotaLabel: `Free Tier Active — ${supportedModels.length} Models`,
      lastSyncedAt: Date.now(),
    },
  };
}

async function syncNvidiaKey(entry: ApiKeyEntry): Promise<KeySyncResult> {
  const started = performance.now();
  const res = await fetchJsonWithTimeout('https://integrate.api.nvidia.com/v1/models', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${entry.apiKey.trim()}`,
    },
  });
  const latencyMs = Math.round(performance.now() - started);

  if (!res.ok) {
    const status: KeyHealthStatus =
      res.status === 401 || res.status === 403
        ? 'invalid'
        : res.status === 429
          ? 'rate_limited'
          : 'error';
    return {
      status,
      latencyMs,
      supportedModels: dedupeModels(
        entry.supportedModels || PROVIDER_PRESETS.nvidia.models,
        entry.model,
      ),
      quota: {
        ...entry.quota,
        tierLabel: 'NVIDIA NIM',
        lastSyncedAt: Date.now(),
        lastQuotaError: `NVIDIA NIM HTTP ${res.status}`,
      },
      detail: `NVIDIA NIM returned HTTP ${res.status}`,
    };
  }

  const payload = res.data as { data?: Array<{ id?: string }> } | null;
  const list = Array.isArray(payload?.data) ? payload.data : [];
  const discovered = list
    .map((m) => (m.id || '').trim())
    .filter(
      (id) =>
        id &&
        !/(:|-)batch($|[-_/:])|-live($|[-_/:])|native[-_]?audio|tts|whisper|veo|imagen|embed|aqa|rerank|bge|clip|guard|reward/i.test(
          id,
        ),
    )
    .sort((a, b) => {
      const rank = (id: string) => {
        const lower = id.toLowerCase();
        if (lower.includes('nemotron-3-ultra') || lower.includes('nemotron-ultra')) return 0;
        if (lower.includes('qwen2.5-coder') || lower.includes('qwen-2.5-coder')) return 1;
        if (lower.includes('deepseek-r1')) return 2;
        if (lower.includes('deepseek-v3')) return 3;
        if (lower.includes('llama-3.3-70b')) return 4;
        if (lower.includes('qwen3') || lower.includes('nemotron')) return 5;
        if (lower.includes('coder') || lower.includes('codestral')) return 6;
        return 8;
      };
      const diff = rank(a) - rank(b);
      return diff !== 0 ? diff : a.localeCompare(b);
    })
    .slice(0, 80);

  const supportedModels = dedupeModels(
    discovered.length > 0 ? [...PROVIDER_PRESETS.nvidia.models, ...discovered] : PROVIDER_PRESETS.nvidia.models,
    entry.model,
  );

  return {
    status: 'healthy',
    latencyMs,
    supportedModels,
    quota: {
      tierLabel: 'NVIDIA NIM Credits',
      quotaLabel: `NVIDIA NIM Active — ${supportedModels.length} Models`,
      lastSyncedAt: Date.now(),
    },
  };
}

async function syncHuggingFaceKey(entry: ApiKeyEntry): Promise<KeySyncResult> {
  const started = performance.now();
  const res = await fetchJsonWithTimeout('https://huggingface.co/api/whoami-v2', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${entry.apiKey.trim()}`,
    },
  });
  const latencyMs = Math.round(performance.now() - started);

  const supportedModels = dedupeModels(HF_SUPPORTED_MEDIA_MODELS, entry.model);

  if (!res.ok) {
    const status: KeyHealthStatus = res.status === 401 || res.status === 403 ? 'invalid' : 'error';
    return {
      status,
      latencyMs,
      supportedModels,
      quota: {
        ...entry.quota,
        tierLabel: 'Hugging Face',
        lastSyncedAt: Date.now(),
        lastQuotaError: `Hugging Face whoami HTTP ${res.status}`,
      },
      detail: `Hugging Face returned HTTP ${res.status}`,
    };
  }

  const data = res.data as {
    name?: string;
    isPro?: boolean;
    auth?: {
      type?: string;
      accessToken?: {
        role?: string;
        fineGrained?: {
          global?: string[];
          scoped?: Array<{ permissions?: string[] }>;
        };
      };
    };
  } | null;

  const scopes: string[] = [];
  const role = data?.auth?.accessToken?.role;
  if (role) scopes.push(`role:${role}`);
  const globalPerms = data?.auth?.accessToken?.fineGrained?.global || [];
  for (const p of globalPerms) scopes.push(p);
  const scopedList = data?.auth?.accessToken?.fineGrained?.scoped || [];
  for (const s of scopedList) {
    for (const p of s.permissions || []) {
      if (!scopes.includes(p)) scopes.push(p);
    }
  }

  const hasInferenceScope =
    role === 'write' ||
    role === 'read' ||
    scopes.some((s) => /inference\.serverless\.write|inference/i.test(s));

  const tierLabel = data?.isPro ? 'HF PRO' : 'HF Monthly Quota';
  const quotaLabel = hasInferenceScope
    ? `${tierLabel} · inference ready`
    : `${tierLabel} · add inference.serverless.write`;

  return {
    status: 'healthy',
    latencyMs,
    supportedModels,
    quota: {
      tierLabel,
      quotaLabel,
      scopes,
      hasInferenceScope,
      lastSyncedAt: Date.now(),
    },
  };
}

function extractPollinationsModelNames(payload: unknown): string[] {
  if (!Array.isArray(payload)) return [];
  const names: string[] = [];
  for (const item of payload) {
    if (typeof item === 'string' && item.trim()) {
      names.push(item.trim());
    } else if (item && typeof item === 'object') {
      const rec = item as { name?: string; id?: string };
      const id = (rec.name || rec.id || '').trim();
      if (id) names.push(id);
    }
  }
  return names;
}

async function syncPollinationsKey(entry: ApiKeyEntry): Promise<KeySyncResult> {
  const started = performance.now();
  const key = entry.apiKey.trim();
  const authHeaders: Record<string, string> = {
    Authorization: `Bearer ${key}`,
  };

  // Try authenticated GET first, falling back to query-key / keyless GET if CORS rejects Authorization header
  const fetchPolList = async (url: string): Promise<string[]> => {
    try {
      const res = await fetchJsonWithTimeout(url, { method: 'GET', headers: authHeaders });
      if (res.ok) return extractPollinationsModelNames(res.data);
    } catch {
      // retry without Authorization header to avoid CORS preflight block
    }
    try {
      const sep = url.includes('?') ? '&' : '?';
      const res = await fetchJsonWithTimeout(`${url}${sep}key=${encodeURIComponent(key)}`, {
        method: 'GET',
      });
      if (res.ok) return extractPollinationsModelNames(res.data);
    } catch {
      // ignore
    }
    return [];
  };

  const fetchPolBalance = async (): Promise<number | undefined> => {
    const balanceUrls = [
      `https://gen.pollinations.ai/account/balance?key=${encodeURIComponent(key)}`,
      'https://gen.pollinations.ai/account/balance',
    ];
    for (const u of balanceUrls) {
      try {
        const useHeaders = !u.includes('?key=');
        const res = await fetchJsonWithTimeout(
          u,
          useHeaders ? { method: 'GET', headers: authHeaders } : { method: 'GET' },
          8_000,
        );
        if (!res.ok || !res.data || typeof res.data !== 'object') continue;
        const obj = res.data as Record<string, unknown>;
        const rawBal = obj.balance ?? obj.pollen ?? obj.credits ?? obj.remaining;
        if (typeof rawBal === 'number' && Number.isFinite(rawBal)) {
          return rawBal;
        }
      } catch {
        // ignore optional balance endpoint errors
      }
    }
    return undefined;
  };

  const [imgModels, txtModels, balance] = await Promise.all([
    fetchPolList('https://gen.pollinations.ai/image/models'),
    fetchPolList('https://text.pollinations.ai/models'),
    fetchPolBalance(),
  ]);

  const latencyMs = Math.round(performance.now() - started);
  const combined = [...imgModels, ...txtModels];
  const supportedModels = dedupeModels(
    combined.length > 0 ? combined : PROVIDER_PRESETS.pollinations.models,
    entry.model,
  );

  const hasBalance = typeof balance === 'number' && Number.isFinite(balance);
  return {
    status: 'healthy',
    latencyMs,
    supportedModels,
    quota: {
      remainingUsd: hasBalance ? balance : undefined,
      tierLabel: hasBalance ? 'Pollinations Pollen' : 'Pollinations Key',
      quotaLabel: hasBalance
        ? `${formatUsd(balance!)} balance · ${supportedModels.length} Models`
        : `Active — ${supportedModels.length} Models`,
      lastSyncedAt: Date.now(),
    },
  };
}

async function syncCustomKey(entry: ApiKeyEntry): Promise<KeySyncResult> {
  const started = performance.now();
  const baseEndpoint = (entry.customEndpoint || '').trim();
  const modelsUrl = baseEndpoint
    ? baseEndpoint.replace(/\/chat\/completions\/?$/i, '/models')
    : '';

  if (modelsUrl && /^https?:\/\//i.test(modelsUrl)) {
    try {
      const res = await fetchJsonWithTimeout(modelsUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${entry.apiKey.trim()}` },
      });
      const latencyMs = Math.round(performance.now() - started);
      if (res.ok) {
        const body = res.data as { data?: Array<{ id?: string }> } | null;
        const ids = Array.isArray(body?.data)
          ? body.data.map((m) => (m.id || '').trim()).filter(Boolean)
          : [];
        const supportedModels = dedupeModels(ids, entry.model);
        return {
          status: 'healthy',
          latencyMs,
          supportedModels,
          quota: {
            tierLabel: 'Custom Endpoint',
            quotaLabel: `Custom Active — ${supportedModels.length} Models`,
            lastSyncedAt: Date.now(),
          },
        };
      }
    } catch {
      // fall through
    }
  }

  return {
    status: entry.status === 'untested' ? 'untested' : entry.status,
    latencyMs: Math.round(performance.now() - started),
    supportedModels: dedupeModels(entry.supportedModels || [], entry.model),
    quota: {
      ...entry.quota,
      tierLabel: 'Custom Endpoint',
      quotaLabel: 'Custom Key Saved',
      lastSyncedAt: Date.now(),
    },
  };
}

/**
 * Auto-discovers supported models and fetches live quota/credits for any ApiKeyEntry.
 */
export async function syncKeyModelsAndQuota(entry: ApiKeyEntry): Promise<KeySyncResult> {
  try {
    switch (entry.provider) {
      case 'gemini':
        return await syncGeminiKey(entry);
      case 'openrouter':
        return await syncOpenRouterKey(entry);
      case 'groq':
        return await syncGroqKey(entry);
      case 'nvidia':
        return await syncNvidiaKey(entry);
      case 'huggingface':
        return await syncHuggingFaceKey(entry);
      case 'pollinations':
        return await syncPollinationsKey(entry);
      default:
        return await syncCustomKey(entry);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isCors = /failed to fetch|networkerror|load failed/i.test(msg);
    return {
      status: isCors ? 'cors_blocked' : 'error',
      latencyMs: 0,
      supportedModels: dedupeModels(
        entry.supportedModels || PROVIDER_PRESETS[entry.provider].models,
        entry.model,
      ),
      quota: {
        ...entry.quota,
        lastSyncedAt: Date.now(),
        lastQuotaError: msg.slice(0, 150),
      },
      detail: msg.slice(0, 160),
    };
  }
}

/**
 * Computes the combined Grand Total Quota & Credits dashboard metrics across all keys.
 */
export function computeGrandTotalQuotaSummary(
  keys: ApiKeyEntry[],
  elevenLabsKeys: ElevenLabsKeyEntry[],
  cloudflareConfig: CloudflareConfig,
): GrandTotalQuotaSummary {
  const activePool = keys.filter((k) => k.enabled && k.apiKey.trim().length > 0);
  const activeEl = elevenLabsKeys.filter((k) => k.enabled && k.apiKey.trim().length > 0);
  const cfActive = isCloudflareConfigured(cloudflareConfig);

  // Deduplicate discovered models across all saved keys + Cloudflare
  const allModelSet = new Set<string>();
  for (const k of keys) {
    const models =
      k.supportedModels && k.supportedModels.length > 0 ? k.supportedModels : [k.model];
    for (const m of models) {
      if (m.trim()) allModelSet.add(`${k.provider}:${m.trim()}`);
    }
  }
  const cfModels =
    cloudflareConfig.supportedModels && cloudflareConfig.supportedModels.length > 0
      ? cloudflareConfig.supportedModels
      : DEFAULT_CLOUDFLARE_MODELS;
  if (cfActive) {
    for (const m of cfModels) allModelSet.add(`cloudflare:${m}`);
  }

  let combinedUsdRemaining = 0;
  let usdProviderCount = 0;
  let totalRequestsToday = getKeyUsageToday(cloudflareConfig);

  for (const k of keys) {
    totalRequestsToday += getKeyUsageToday(k);
    if (k.enabled && typeof k.quota?.remainingUsd === 'number' && Number.isFinite(k.quota.remainingUsd)) {
      combinedUsdRemaining += Math.max(0, k.quota.remainingUsd);
      usdProviderCount += 1;
    }
  }

  let combinedVoiceCharsRemaining = 0;
  let combinedVoiceCharsLimit = 0;
  for (const ek of activeEl) {
    if (typeof ek.characterLimit === 'number' && ek.characterLimit > 0) {
      const used = typeof ek.characterCount === 'number' ? ek.characterCount : 0;
      combinedVoiceCharsRemaining += Math.max(0, ek.characterLimit - used);
      combinedVoiceCharsLimit += ek.characterLimit;
    }
  }

  return {
    totalActiveKeys: activePool.length + activeEl.length + (cfActive ? 1 : 0),
    totalSavedKeys: keys.length + elevenLabsKeys.length + (cfActive ? 1 : 0),
    totalDiscoveredModels: allModelSet.size,
    combinedUsdRemaining,
    usdProviderCount,
    combinedVoiceCharsRemaining,
    combinedVoiceCharsLimit,
    elevenLabsKeyCount: activeEl.length,
    geminiFreeKeyCount: activePool.filter((k) => k.provider === 'gemini').length,
    groqFreeKeyCount: activePool.filter((k) => k.provider === 'groq').length,
    nvidiaKeyCount: activePool.filter((k) => k.provider === 'nvidia').length,
    hfKeyCount: activePool.filter((k) => k.provider === 'huggingface').length,
    pollinationsKeyCount: activePool.filter((k) => k.provider === 'pollinations').length,
    cloudflareActive: cfActive,
    cloudflareNeuronsDaily: cfActive ? 10_000 : 0,
    totalRequestsToday,
  };
}
