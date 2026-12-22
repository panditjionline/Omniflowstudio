import {
  ApiKeyEntry,
  AssistantPresetId,
  CloudflareConfig,
  ProviderId,
  StickyLockCategory,
  StickyModelLock,
  VideoApiKeyEntry,
} from '../types/studio';
import { DEFAULT_CLOUDFLARE_MODELS } from './storage';

export const CLOUDFLARE_VIRTUAL_KEY_ID = '__cloudflare_workers_ai__';
export const POLLINATIONS_FREE_VIRTUAL_KEY_ID = '__pollinations_free__';

export interface RankedTextCandidate {
  key: ApiKeyEntry;
  model: string;
  score: number;
  displayName: string;
  tierLabel: string;
  isLockedMatch?: boolean;
}

export interface RankedImageCandidate {
  keyId: string;
  provider: 'cloudflare' | 'pollinations' | 'gemini' | 'openrouter' | 'huggingface';
  providerLabel: string;
  model: string;
  score: number;
  displayName: string;
  tierLabel: string;
  keyEntry?: ApiKeyEntry;
  hfToken?: string;
  isLockedMatch?: boolean;
}

export interface SelectableModelOption {
  value: string; // `${keyId}::${model}`
  keyId: string;
  provider: ProviderId | 'cloudflare';
  providerLabel: string;
  model: string;
  score: number;
  displayName: string;
  tierLabel: string;
}

const PROVIDER_SHORT_LABELS: Record<ProviderId | 'cloudflare', string> = {
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
  groq: 'Groq',
  nvidia: 'NVIDIA NIM',
  pollinations: 'Pollinations',
  huggingface: 'Hugging Face',
  custom: 'Custom',
  cloudflare: 'Cloudflare',
};

const NON_TEXT_MODEL_PATTERNS = [
  /(:|-)batch($|[-_/:])/i,
  /-live($|[-_/:])/i,
  /native[-_]?audio/i,
  /imagen/i,
  /(^|[-_/:])veo($|[-_/:\d])/i,
  /^wan[-_]?ai\//i,
  /flux/i,
  /stable-diffusion|sdxl|sd-?3/i,
  /dall-?e/i,
  /midjourney/i,
  /gptimage|gpt-image/i,
  /^kontext$/i,
  /^zimage$/i,
  /^seedream$/i,
  /^turbo$/i,
  /qwen-image/i,
  /riverflow/i,
  /-image($|-|\/|:)/i,
  /image-generation/i,
  /whisper|tts|audio-only|embedding|text-embedding|aqa|moderation|guard|rerank/i,
  /gemini-4([-_]|$)/i,
  /gemini-2\.5-pro/i,
  /gemini-2\.5-flash/i,
];

const HF_402_STORAGE_KEY = 'omniflow_hf_402_keys_v1';

export function getFlaggedHf402KeyIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(HF_402_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markHfKeyPaymentRequired(keyId: string): void {
  try {
    const set = getFlaggedHf402KeyIds();
    set.add(keyId);
    window.localStorage.setItem(HF_402_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

export function clearHfKeyPaymentRequired(keyId?: string): void {
  try {
    if (!keyId) {
      window.localStorage.removeItem(HF_402_STORAGE_KEY);
      return;
    }
    const set = getFlaggedHf402KeyIds();
    set.delete(keyId);
    window.localStorage.setItem(HF_402_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

export function isHuggingFacePaymentRequired(key?: ApiKeyEntry | null, keyId?: string): boolean {
  const flaggedIds = getFlaggedHf402KeyIds();
  if (keyId && flaggedIds.has(keyId)) return true;
  if (!key) return false;
  if (flaggedIds.has(key.id)) return true;
  const errBlob = `${key.lastError || ''} ${key.quota?.lastQuotaError || ''}`;
  return /\b402\b|payment required|exceeded your monthly included credits|subscribe to pro|no credit/i.test(
    errBlob,
  );
}

export function isDeadOrDeprecatedModelId(model: string): boolean {
  const m = model.trim();
  if (!m) return true;
  return /gemini-4([-_]|$)|gemini-2\.5-(pro|flash)|(:|-)batch($|[-_/:])|-live($|[-_/:])|native[-_]?audio|whisper|tts|embedding|aqa/i.test(
    m,
  );
}

const TINY_TOOL_ROUTER_PATTERNS = [
  /scaledown/i,
  /tool[-_]?call/i,
  /^openrouter\/(auto|free)$/i,
  /free[-_]?router/i,
  /model[-_]?router/i,
  /tiny[-_]?router/i,
];

export function isTinyToolRouterModel(model: string): boolean {
  const m = model.trim();
  if (!m) return false;
  return TINY_TOOL_ROUTER_PATTERNS.some((rx) => rx.test(m));
}

/**
 * Returns true when an OpenRouter key is on the Free Tier / $0 balance so we strictly
 * limit routing to `:free` models and never hit `402 No Credit` paid endpoints.
 */
export function isFreeTierOpenRouterKey(key: ApiKeyEntry): boolean {
  if (key.provider !== 'openrouter') return false;
  if (typeof key.quota?.remainingUsd === 'number') {
    return key.quota.remainingUsd <= 0.001;
  }
  const tierText = `${key.quota?.tierLabel || ''} ${key.quota?.quotaLabel || ''}`;
  if (/free/i.test(tierText)) return true;
  if (/paid/i.test(tierText)) return false;
  // Unsynced OpenRouter keys default safely to :free-only when configured with a :free model
  return key.model.trim().endsWith(':free');
}

/**
 * Identifies models/providers that reliably support OpenAI/Gemini native function & tool calling.
 */
export function supportsReliableToolCalling(model: string, provider: ProviderId): boolean {
  if (provider === 'pollinations' || provider === 'huggingface') return false;
  const m = model.trim().toLowerCase();
  if (!m || isTinyToolRouterModel(m)) return false;
  if (provider === 'gemini') return true;
  if (provider === 'groq' || provider === 'nvidia' || provider === 'custom') {
    return !/gemma-?2|gemma-?3/i.test(m);
  }
  // OpenRouter models with verified OpenAI function/tool-calling support
  if (
    /qwen[-_]?2\.5[-_]coder|qwen3|deepseek[-_/]chat[-_]?v3|deepseek[-_/]v3|deepseek[-_/]r1|llama-3\.3-70b|llama-4|mistral-small-3|mistral-large|nemotron|gpt-4|gpt-5|claude-3|claude-4|gemini-3|gemini-4|gemini-2\.0/.test(
      m,
    )
  ) {
    return true;
  }
  return false;
}

const IMAGE_MODEL_PATTERNS = [
  /flux/i,
  /gptimage|gpt-image/i,
  /imagen/i,
  /stable-diffusion|sdxl|sd-?3/i,
  /dall-?e/i,
  /qwen[-_/]image/i,
  /kontext/i,
  /seedream/i,
  /zimage/i,
  /riverflow/i,
  /flash-image/i,
  /image-generation/i,
  /image-preview/i,
  /^turbo$/i,
  /nanobanana/i,
  /ideogram|recraft|playground-v/i,
];

export function isTextCapableModel(model: string, provider: ProviderId): boolean {
  const m = model.trim();
  if (!m) return false;
  if (provider === 'huggingface') return false;
  for (const rx of NON_TEXT_MODEL_PATTERNS) {
    if (rx.test(m)) return false;
  }
  return true;
}

const STRICT_TEXT_LLM_BLOCKLIST =
  /(^|[-_/:])(qwen|llama|deepseek|gemini-flash|gemini-1\.5|gemini-2\.0|gemini-2\.5-(pro|flash)(?!-image)|gemini-3|gemini-4|gpt-3|gpt-4|gpt-5|chatgpt|claude|mistral|mixtral|gemma|nemotron|o1|o3|codestral|command-r|phi-3|phi-4|sonar|searchgpt)($|[-_/:])/i;

export function isImageCapableModel(
  model: string,
  provider: ProviderId | 'cloudflare',
): boolean {
  const m = model.trim();
  if (!m) return false;
  // Strictly block all text/coding LLMs and non-image media models
  if (
    STRICT_TEXT_LLM_BLOCKLIST.test(m) ||
    /wan-ai|t2v|i2v|veo|video|whisper|tts|native[-_]?audio|embedding|aqa|instruct|coder|chat/i.test(m)
  ) {
    return false;
  }
  if (provider === 'cloudflare') {
    return /flux-1-schnell|stable-diffusion-xl|sdxl|dreamshaper|lightning/i.test(m);
  }
  if (provider === 'huggingface') {
    return /flux\.?1-schnell|flux\.?1-dev|stable-diffusion|sdxl|sd3/i.test(m);
  }
  if (provider === 'pollinations') {
    if (/^(openai|mistral|deepseek|llama|qwen|claude|gemini|searchgpt|evil|unity)/i.test(m)) {
      return false;
    }
    return /^(flux|flux-realism|kontext|turbo)$/i.test(m);
  }
  return false;
}

/**
 * Scores a text/chat model from 1 to 100 in descending order of reasoning & coding quality.
 */
export function scoreTextModel(
  model: string,
  provider: ProviderId,
  taskPreset?: AssistantPresetId,
): { score: number; tierLabel: string } {
  const m = model.trim().toLowerCase();
  const isFreeVariant = m.endsWith(':free');
  const base = m.replace(/:free$/, '');
  const isCodingTask = !taskPreset || taskPreset === 'web_builder' || taskPreset === 'bug_fixer';

  // Always demote tiny routing / tool-call-only models (e.g. scaledown/toolcall:free) to absolute last resort
  if (isTinyToolRouterModel(m)) {
    return {
      score: 18,
      tierLabel: isFreeVariant ? 'Tool-Router (Last Resort)' : 'Tool-Router',
    };
  }

  let score = 55;
  let tierLabel = 'Standard';

  // Tier S: Flagship Pro / Frontier Coding & Reasoning models (90–100)
  if (/gemini-4|gemini-3(\.\d+)?-pro/.test(base)) {
    score = 99;
    tierLabel = 'Flagship Pro';
  } else if (/claude-3\.7-sonnet|claude-sonnet-4|claude-4|claude-opus-4/.test(base)) {
    score = 98;
    tierLabel = 'Flagship Pro';
  } else if (/nemotron[-_]?3[-_]?ultra|nemotron[-_]?ultra/.test(base)) {
    score = isCodingTask ? 98 : 96;
    tierLabel = 'Flagship Ultra';
  } else if (/(^|\/)(gpt-5|o3(?!-mini)|o1(?!-mini))/.test(base)) {
    score = 97;
    tierLabel = 'Flagship Reasoning';
  } else if (/qwen[-_]?2\.5[-_]coder|qwen3[-_]coder|qwen.*coder/.test(base)) {
    score = isCodingTask ? 97 : 92;
    tierLabel = isCodingTask ? 'Top Coding Model' : 'Coding Specialist';
  } else if (/deepseek[-_/]r1(?!.*distill.*(1\.5b|7b|8b))/.test(base)) {
    score = isCodingTask ? 96 : 95;
    tierLabel = 'Flagship Reasoning';
  } else if (/(^|\/)gpt-4\.1(?!-mini|-nano)|(^|\/)gpt-4o(?!-mini)/.test(base)) {
    score = 96;
    tierLabel = 'Flagship Pro';
  } else if (/deepseek[-_/]v3|deepseek-chat|deepseek[-_/]coder/.test(base)) {
    score = isCodingTask ? 96 : 93;
    tierLabel = isCodingTask ? 'Top Coding Flagship' : 'Flagship';
  } else if (/claude-3\.5-sonnet/.test(base)) {
    score = 95;
    tierLabel = 'Flagship Pro';
  } else if (
    /llama-3\.3-70b|llama-4-maverick|qwen3-235b|qwen-2\.5-72b|qwen2\.5-72b|nemotron[-_]?3[-_]?super|nemotron[-_]?super/.test(
      base,
    )
  ) {
    score = isCodingTask ? 94 : 92;
    tierLabel = 'Flagship 70B+';
  } else if (/gemini-3(\.\d+)?-flash(?!-lite)/.test(base)) {
    score = isCodingTask ? 93 : 90;
    tierLabel = 'Fast Pro-Tier';
  } else if (/qwen(?!.*(0\.5b|1\.5b|2b|3b|4b))/.test(base)) {
    score = isCodingTask ? 92 : 89;
    tierLabel = 'Top Free Coder';
  } else if (/deepseek(?!.*(1\.5b|7b|8b))/.test(base)) {
    score = isCodingTask ? 91 : 89;
    tierLabel = 'DeepSeek Reasoning';
  } else if (/mistral-large|gemini-1\.5-pro|nemotron-70b/.test(base)) {
    score = 90;
    tierLabel = 'Flagship 70B';
  } else if (/o3-mini|o1-mini|qwq-32b|codestral/.test(base)) {
    score = isCodingTask ? 90 : 88;
    tierLabel = 'Reasoning & Code';
  } else if (/gemma-3-27b/.test(base)) {
    score = isCodingTask ? 89 : 87;
    tierLabel = 'Strong 27B';
  }
  // Tier A: Fast High-Capability Mid-Tier (72–87)
  else if (/gemini-3(\.\d+)?-flash-lite/.test(base)) {
    score = 86;
    tierLabel = 'Fast Flash Lite';
  } else if (/gemini-2\.0-flash(?!-lite)/.test(base)) {
    score = 84;
    tierLabel = 'Fast Mid-Tier';
  } else if (/gpt-4o-mini|gpt-4\.1-mini|claude-3\.5-haiku|claude-3-haiku/.test(base)) {
    score = 81;
    tierLabel = 'Fast Mid-Tier';
  } else if (/llama-3\.1-70b|llama-4-scout|mixtral-8x22b|deepseek.*(7b|8b)/.test(base)) {
    score = 79;
    tierLabel = 'Mid-Tier';
  } else if (/gemini-2\.0-flash-lite|gemini-1\.5-flash/.test(base)) {
    score = 76;
    tierLabel = 'Fast Lite';
  } else if (/llama-3\.1-8b|llama-3-8b|mixtral-8x7b|gemma-3-12b|mistral-small/.test(base)) {
    score = 73;
    tierLabel = 'Fast 8B';
  } else if (provider === 'pollinations' && /^(openai-large|openai|mistral|deepseek)/.test(base)) {
    score = base === 'openai-large' ? 75 : 64;
    tierLabel = 'Free Tier';
  }
  // Tier B: Lightweight Fallbacks
  else if (/(0\.5b|1b|1\.5b|2b|3b|4b|nano|tiny|mini)/.test(base)) {
    score = 48;
    tierLabel = 'Lightweight';
  } else {
    score = 66;
    tierLabel = 'General';
  }

  // Slight tie-breaker only for non-coding paid vs :free variants; keep free coding champions strong!
  if (isFreeVariant) {
    score = Math.max(25, score - 1);
    tierLabel = `${tierLabel} (Free)`;
  }

  return { score, tierLabel };
}

/**
 * Scores an image generation model from 1 to 100 in descending order of HD photorealistic quality.
 */
export function scoreImageModel(
  model: string,
  provider: ProviderId | 'cloudflare',
): { score: number; tierLabel: string } {
  const m = model.trim().toLowerCase();
  let score = 65;
  let tierLabel = 'Standard HD';

  if (m.includes('flux-1-schnell') || m.includes('flux.1-schnell')) {
    score = provider === 'cloudflare' ? 99 : 95;
    tierLabel = 'Top HD FLUX';
  } else if (/flux-?pro|flux-?1\.1|flux\.2-pro|flux\.2-max/.test(m)) {
    score = 98;
    tierLabel = 'Flagship HD';
  } else if (m === 'flux' || m === 'pollinations-flux') {
    score = 97;
    tierLabel = 'Top HD FLUX';
  } else if (/gptimage|gpt-image/.test(m)) {
    score = 96;
    tierLabel = 'Flagship HD';
  } else if (/imagen-4|imagen-3\.0|imagen-3/.test(m)) {
    score = 95;
    tierLabel = 'Flagship HD';
  } else if (/flux-realism|flux\.2-klein|flux\.2-flex|flux-dev|flux\.1-dev/.test(m)) {
    score = 94;
    tierLabel = 'Photorealistic HD';
  } else if (/gemini-2\.5-flash-image|gemini-2\.0-flash.*image/.test(m)) {
    score = 91;
    tierLabel = 'Native Gemini HD';
  } else if (/kontext|qwen-image|qwen\/qwen-image/.test(m)) {
    score = 88;
    tierLabel = 'High-Detail HD';
  } else if (/stable-diffusion-xl|sdxl|sd3/.test(m)) {
    score = 84;
    tierLabel = 'SDXL HD';
  } else if (/seedream|riverflow|zimage/.test(m)) {
    score = 82;
    tierLabel = 'HD Visual';
  } else if (m === 'turbo') {
    score = 74;
    tierLabel = 'Fast Fallback';
  }

  return { score, tierLabel };
}

/**
 * Turns provider + raw model id into a crisp human-readable badge label
 * (e.g., "Gemini 2.5 Pro", "Pollinations FLUX", "Cloudflare FLUX.1 Schnell").
 */
export function formatModelDisplayName(
  provider: ProviderId | 'cloudflare',
  model: string,
): string {
  const m = model.trim();
  const lower = m.toLowerCase();

  if (provider === 'gemini') {
    if (lower === 'gemini-2.5-pro') return 'Gemini 2.5 Pro';
    if (lower === 'gemini-2.5-flash') return 'Gemini 2.5 Flash';
    if (lower === 'gemini-2.5-flash-lite') return 'Gemini 2.5 Flash Lite';
    if (lower === 'gemini-2.5-flash-image') return 'Gemini 2.5 Flash Image';
    if (lower === 'gemini-2.0-flash') return 'Gemini 2.0 Flash';
    if (lower.startsWith('imagen-3')) return 'Gemini Imagen 3.0';
    return `Gemini ${m.replace(/^gemini[-_]/i, '')}`;
  }

  if (provider === 'pollinations') {
    if (lower === 'flux') return 'Pollinations FLUX';
    if (lower === 'gptimage') return 'Pollinations GPTImage';
    if (lower === 'flux-realism') return 'Pollinations FLUX Realism';
    if (lower === 'kontext') return 'Pollinations Kontext';
    if (lower === 'openai') return 'Pollinations OpenAI';
    return `Pollinations ${m.toUpperCase()}`;
  }

  if (provider === 'cloudflare') {
    if (lower.includes('flux-1-schnell')) return 'Cloudflare FLUX.1 Schnell';
    if (lower.includes('stable-diffusion-xl')) return 'Cloudflare SDXL';
    const tail = m.split('/').pop() || m;
    return `Cloudflare ${tail}`;
  }

  if (provider === 'huggingface') {
    if (lower.includes('flux.1-schnell')) return 'HF FLUX.1 Schnell';
    const tail = m.split('/').pop() || m;
    return `HF ${tail}`;
  }

  const shortProvider = PROVIDER_SHORT_LABELS[provider] || provider;
  const cleanedTail = m.includes('/') ? m.split('/').pop() || m : m;
  return `${shortProvider} ${cleanedTail}`;
}

function getKeyAvailabilityAdjustment(key: ApiKeyEntry): number {
  let adj = 0;
  if (key.status === 'invalid' || key.status === 'cors_blocked') adj -= 40;
  else if (key.status === 'rate_limited') adj -= 20;
  else if (key.status === 'healthy') adj += 2;
  if (typeof key.quota?.remainingUsd === 'number' && key.quota.remainingUsd <= 0.001) {
    adj -= 25;
  }
  return adj;
}

/**
 * Builds the full quality-ranked list of text/chat candidates across all enabled keys
 * and their discovered `supportedModels[]`, placing any active Sticky Lock at index 0.
 */
export function buildRankedTextCandidates(
  keys: ApiKeyEntry[],
  lockedTextModel: StickyModelLock | null,
  preferredKeyId?: string | null,
  keylessFallback?: ApiKeyEntry,
  taskPreset?: AssistantPresetId,
  requireTools = false,
): RankedTextCandidate[] {
  const enabledKeys = keys
    .filter(
      (k) =>
        k.enabled &&
        k.provider !== 'huggingface' &&
        (k.apiKey.trim().length > 0 || k.provider === 'pollinations'),
    )
    .sort((a, b) => a.priority - b.priority);

  const candidates: RankedTextCandidate[] = [];
  const seen = new Set<string>();

  for (const key of enabledKeys) {
    const freeOnlyOpenRouter = isFreeTierOpenRouterKey(key);

    // Collect the key's active model + its top discovered text-capable models
    const rawModels = Array.from(
      new Set([key.model.trim(), ...(key.supportedModels || [])].filter(Boolean)),
    ).filter((m) => {
      if (!isTextCapableModel(m, key.provider)) return false;
      // Strict $0 / Free Tier OpenRouter guard: NEVER attempt paid models that return 402 No Credit
      if (freeOnlyOpenRouter && !m.endsWith(':free')) return false;
      return true;
    });

    // If a key has many discovered models (e.g. OpenRouter 100+ models), keep its selected model + top 8 highest-ranked models
    const rankedForKey = rawModels
      .map((model) => {
        const { score, tierLabel } = scoreTextModel(model, key.provider, taskPreset);
        let effectiveScore = score + getKeyAvailabilityAdjustment(key);

        if (freeOnlyOpenRouter && model.endsWith(':free')) {
          // Restore the -25 zero-credit key penalty for valid :free models (except tiny tool-routers)
          effectiveScore += isTinyToolRouterModel(model) ? 0 : 28;
        }

        // When Tools On is active for workspace tasks, prioritize reliable native tool-calling models
        if (requireTools) {
          if (supportsReliableToolCalling(model, key.provider)) {
            effectiveScore += 10;
            // Extra reliability boost for proven free coding tool-call champions & healthy Gemini
            if (
              /qwen[-_]?2\.5[-_]coder|deepseek[-_/]chat[-_]?v3|deepseek[-_/]v3|llama-3\.3-70b/i.test(
                model,
              ) ||
              (key.provider === 'gemini' && key.status !== 'invalid' && key.status !== 'rate_limited')
            ) {
              effectiveScore += 5;
            }
          } else if (key.provider === 'pollinations') {
            effectiveScore -= 35;
          } else {
            effectiveScore -= 14;
          }
        }

        return { model, score: effectiveScore, rawScore: score, tierLabel };
      })
      .sort((a, b) => b.score - a.score);

    const capped = rankedForKey.slice(0, 8);
    // Ensure key.model is always included if text-capable and allowed by free-tier filter
    const trimmedKeyModel = key.model.trim();
    if (
      trimmedKeyModel &&
      isTextCapableModel(trimmedKeyModel, key.provider) &&
      (!freeOnlyOpenRouter || trimmedKeyModel.endsWith(':free')) &&
      !capped.some((c) => c.model === trimmedKeyModel)
    ) {
      const { score, tierLabel } = scoreTextModel(trimmedKeyModel, key.provider, taskPreset);
      capped.push({
        model: trimmedKeyModel,
        score: score + getKeyAvailabilityAdjustment(key),
        rawScore: score,
        tierLabel,
      });
    }

    for (const item of capped) {
      const dedupeKey = `${key.id}::${item.model}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      candidates.push({
        key: { ...key, model: item.model },
        model: item.model,
        score: item.score,
        displayName: formatModelDisplayName(key.provider, item.model),
        tierLabel: item.tierLabel,
      });
    }
  }

  // Sort globally by descending quality score (with slight preference for user's key priority on ties)
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.key.priority - b.key.priority;
  });

  // Keep Keyless Pollinations Free as emergency last-resort fallback (demoted strictly below all tool-capable models when Tools On)
  if (keylessFallback) {
    const dedupeKey = `${keylessFallback.id}::${keylessFallback.model}`;
    if (!seen.has(dedupeKey)) {
      candidates.push({
        key: keylessFallback,
        model: keylessFallback.model,
        score: requireTools ? 5 : 35,
        displayName: 'Pollinations Free (No Key)',
        tierLabel: requireTools ? 'Tool-less Fallback' : 'Keyless Fallback',
      });
    }
  }

  // If user manually selected a specific key in the dropdown, promote that key's best models first
  if (preferredKeyId && preferredKeyId !== 'auto') {
    const preferred = candidates.filter((c) => c.key.id === preferredKeyId);
    const others = candidates.filter((c) => c.key.id !== preferredKeyId);
    if (preferred.length > 0) {
      return [...preferred, ...others];
    }
  }

  // Sticky Lock priority: if lockedTextModel is active & matches an enabled key (or keyless fallback), put it at index 0!
  if (lockedTextModel && lockedTextModel.locked) {
    const exactIdx = candidates.findIndex(
      (c) => c.key.id === lockedTextModel.keyId && c.model === lockedTextModel.model,
    );
    if (exactIdx >= 0) {
      const [lockedCand] = candidates.splice(exactIdx, 1);
      lockedCand.isLockedMatch = true;
      candidates.unshift(lockedCand);
    } else {
      // Even if the locked model wasn't in the top-8 cap for that key, reconstruct it only if still text-capable & allowed
      const matchingKey =
        enabledKeys.find((k) => k.id === lockedTextModel.keyId) ||
        (keylessFallback && lockedTextModel.keyId === keylessFallback.id ? keylessFallback : null);
      const allowedByFreeFilter =
        matchingKey &&
        (!isFreeTierOpenRouterKey(matchingKey) || lockedTextModel.model.endsWith(':free'));
      if (
        matchingKey &&
        allowedByFreeFilter &&
        isTextCapableModel(lockedTextModel.model, matchingKey.provider)
      ) {
        const { score, tierLabel } = scoreTextModel(
          lockedTextModel.model,
          matchingKey.provider,
          taskPreset,
        );
        candidates.unshift({
          key: { ...matchingKey, model: lockedTextModel.model },
          model: lockedTextModel.model,
          score,
          displayName: formatModelDisplayName(matchingKey.provider, lockedTextModel.model),
          tierLabel,
          isLockedMatch: true,
        });
      }
    }
  }

  return candidates;
}

/**
 * Builds the full quality-ranked list of image generation candidates across Cloudflare,
 * Pollinations, Gemini, OpenRouter, and Hugging Face — placing any active Sticky Lock at index 0.
 */
export function buildRankedImageCandidates(options: {
  apiKeys: ApiKeyEntry[];
  cloudflareConfig?: CloudflareConfig | null;
  cloudflareReady: boolean;
  videoApiKeys?: VideoApiKeyEntry[];
  lockedImageModel: StickyModelLock | null;
  engineFilter?: 'auto' | 'cloudflare' | 'openrouter' | 'gemini' | 'huggingface' | 'pollinations';
}): RankedImageCandidate[] {
  const {
    apiKeys,
    cloudflareConfig,
    cloudflareReady,
    videoApiKeys = [],
    lockedImageModel,
  } = options;

  // Normalize any legacy text-provider filters ('openrouter'/'gemini') cleanly to 'auto'
  const rawFilter = options.engineFilter || 'auto';
  const engineFilter: 'auto' | 'cloudflare' | 'huggingface' | 'pollinations' =
    rawFilter === 'cloudflare' || rawFilter === 'huggingface' || rawFilter === 'pollinations'
      ? rawFilter
      : 'auto';

  const candidates: RankedImageCandidate[] = [];
  const seen = new Set<string>();

  const pushUnique = (cand: RankedImageCandidate) => {
    const dedupe = `${cand.keyId}::${cand.model.toLowerCase()}`;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);
    candidates.push(cand);
  };

  // 1. Cloudflare Workers AI (FLUX.1-schnell & SDXL Base 1.0)
  if (cloudflareReady && cloudflareConfig && (engineFilter === 'auto' || engineFilter === 'cloudflare')) {
    const cfModels = Array.from(
      new Set([
        cloudflareConfig.modelId,
        '@cf/black-forest-labs/flux-1-schnell',
        '@cf/stabilityai/stable-diffusion-xl-base-1.0',
        ...(cloudflareConfig.supportedModels || DEFAULT_CLOUDFLARE_MODELS),
      ]),
    ).filter((m) => isImageCapableModel(m, 'cloudflare'));

    for (const model of cfModels) {
      const { score, tierLabel } = scoreImageModel(model, 'cloudflare');
      pushUnique({
        keyId: CLOUDFLARE_VIRTUAL_KEY_ID,
        provider: 'cloudflare',
        providerLabel: 'Cloudflare Workers AI',
        model,
        score: score + 4, // Priority #1 when Cloudflare credentials are configured
        displayName: formatModelDisplayName('cloudflare', model),
        tierLabel,
      });
    }
  }

  const enabledKeys = apiKeys
    .filter((k) => k.enabled && k.apiKey.trim().length > 0)
    .sort((a, b) => a.priority - b.priority);

  // 2. Hugging Face Inference API (black-forest-labs/FLUX.1-schnell) — skips 402-flagged keys in Auto mode
  if (engineFilter === 'auto' || engineFilter === 'huggingface') {
    const hfKeys = enabledKeys.filter(
      (k) => k.provider === 'huggingface' || k.apiKey.trim().startsWith('hf_'),
    );
    for (const key of hfKeys) {
      if (engineFilter === 'auto' && isHuggingFacePaymentRequired(key, key.id)) {
        continue;
      }
      const discovered = (key.supportedModels || []).filter((m) =>
        isImageCapableModel(m, 'huggingface'),
      );
      const selectedModel = (key.model || '').trim();
      const models = Array.from(
        new Set([
          ...(selectedModel && isImageCapableModel(selectedModel, 'huggingface')
            ? [selectedModel]
            : []),
          'black-forest-labs/FLUX.1-schnell',
          ...discovered,
        ]),
      ).slice(0, 3);
      for (const model of models) {
        const { score, tierLabel } = scoreImageModel(model, 'huggingface');
        pushUnique({
          keyId: key.id,
          provider: 'huggingface',
          providerLabel: `Hugging Face (${key.label})`,
          model,
          score: score + getKeyAvailabilityAdjustment(key) + 1,
          displayName: formatModelDisplayName('huggingface', model),
          tierLabel,
          keyEntry: key,
          hfToken: key.apiKey.trim(),
        });
      }
    }

    for (const vk of videoApiKeys) {
      if ((vk.provider === 'huggingface' || vk.apiKey.trim().startsWith('hf_')) && vk.apiKey.trim()) {
        if (engineFilter === 'auto' && isHuggingFacePaymentRequired(null, vk.id)) {
          continue;
        }
        const { score, tierLabel } = scoreImageModel('black-forest-labs/FLUX.1-schnell', 'huggingface');
        pushUnique({
          keyId: vk.id,
          provider: 'huggingface',
          providerLabel: `Hugging Face (${vk.label})`,
          model: 'black-forest-labs/FLUX.1-schnell',
          score: score,
          displayName: formatModelDisplayName('huggingface', 'black-forest-labs/FLUX.1-schnell'),
          tierLabel,
          hfToken: vk.apiKey.trim(),
        });
      }
    }
  }

  // 3. Zero-Key CORS-Safe Pollinations FLUX (plus optional saved Pollinations key)
  if (engineFilter === 'auto' || engineFilter === 'pollinations') {
    const polKeys = enabledKeys.filter((k) => k.provider === 'pollinations');
    for (const key of polKeys) {
      const { score, tierLabel } = scoreImageModel('flux', 'pollinations');
      pushUnique({
        keyId: key.id,
        provider: 'pollinations',
        providerLabel: `Pollinations FLUX (${key.label})`,
        model: 'flux',
        score: score - 5 + getKeyAvailabilityAdjustment(key),
        displayName: 'Pollinations FLUX (Keyed)',
        tierLabel,
        keyEntry: key,
      });
    }

    pushUnique({
      keyId: POLLINATIONS_FREE_VIRTUAL_KEY_ID,
      provider: 'pollinations',
      providerLabel: 'Pollinations FLUX (Zero-Key CORS-Safe)',
      model: 'flux',
      score: 82,
      displayName: 'Pollinations FLUX (Zero-Key)',
      tierLabel: 'CORS-Safe Blob',
    });
  }

  // Sort by descending priority/quality score
  candidates.sort((a, b) => b.score - a.score);

  // Sticky Lock priority when valid and strictly an image provider
  if (
    lockedImageModel &&
    lockedImageModel.locked &&
    (lockedImageModel.provider === 'cloudflare' ||
      lockedImageModel.provider === 'huggingface' ||
      lockedImageModel.provider === 'pollinations') &&
    isImageCapableModel(lockedImageModel.model, lockedImageModel.provider) &&
    (engineFilter === 'auto' || engineFilter === lockedImageModel.provider)
  ) {
    const exactIdx = candidates.findIndex(
      (c) =>
        c.keyId === lockedImageModel.keyId &&
        c.model.toLowerCase() === lockedImageModel.model.toLowerCase(),
    );
    if (exactIdx >= 0) {
      const [lockedCand] = candidates.splice(exactIdx, 1);
      lockedCand.isLockedMatch = true;
      candidates.unshift(lockedCand);
    }
  }

  return candidates;
}

/**
 * Returns all selectable quality-ranked models across enabled keys for the
 * "Switch / Choose Model" manual lock picker in Chat, Media > Image, Media > Video, and Keys.
 */
export function getSelectableModelsForCategory(
  category: StickyLockCategory,
  apiKeys: ApiKeyEntry[],
  cloudflareConfig?: CloudflareConfig | null,
  cloudflareReady = false,
  videoApiKeys: VideoApiKeyEntry[] = [],
  keylessFallback?: ApiKeyEntry,
): SelectableModelOption[] {
  if (category === 'text') {
    const ranked = buildRankedTextCandidates(apiKeys, null, null, keylessFallback);
    return ranked.map((c) => ({
      value: `${c.key.id}::${c.model}`,
      keyId: c.key.id,
      provider: c.key.provider,
      providerLabel: c.key.label,
      model: c.model,
      score: c.score,
      displayName: c.displayName,
      tierLabel: c.tierLabel,
    }));
  }

  const rankedImg = buildRankedImageCandidates({
    apiKeys,
    cloudflareConfig,
    cloudflareReady,
    videoApiKeys,
    lockedImageModel: null,
    engineFilter: 'auto',
  });
  return rankedImg.map((c) => ({
    value: `${c.keyId}::${c.model}`,
    keyId: c.keyId,
    provider: c.provider,
    providerLabel: c.providerLabel,
    model: c.model,
    score: c.score,
    displayName: c.displayName,
    tierLabel: c.tierLabel,
  }));
}

const OPTIMAL_PROVIDER_PRIORITY_RANK: Record<ProviderId, number> = {
  gemini: 0,
  groq: 1,
  nvidia: 2,
  openrouter: 3,
  custom: 4,
  pollinations: 5,
  huggingface: 6,
};

const RECOMMENDED_GEMINI_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.1-pro-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-2.0-flash',
];

const RECOMMENDED_OPENROUTER_FREE_CODING_MODELS = [
  'qwen/qwen-2.5-coder-32b-instruct:free',
  'deepseek/deepseek-chat-v3:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'nvidia/nemotron-3-ultra:free',
  'deepseek/deepseek-r1:free',
  'google/gemma-3-27b-it:free',
];

export interface AutoOptimizeRoutingResult {
  optimizedKeys: ApiKeyEntry[];
  removedDeadModels: number;
  skippedHf402Count: number;
  summary: string;
}

/**
 * One-Tap "Reset & Auto-Optimize Routing":
 * Keeps every saved API key intact while resetting failed health counters, removing dead/paid
 * model IDs (gemini-4-*, gemini-2.5-*, :batch, -live, native-audio), preserving HF 402 skip flags,
 * and assigning best working priority across Chat/Coding, Web Search/News, and Image Generation.
 */
export function optimizeApiKeysRouting(keys: ApiKeyEntry[]): AutoOptimizeRoutingResult {
  let removedDeadModels = 0;
  let skippedHf402Count = 0;

  const cleaned = keys.map((key) => {
    const existingModels = Array.isArray(key.supportedModels) ? key.supportedModels : [];
    const freeOnlyOpenRouter = key.provider === 'openrouter' && isFreeTierOpenRouterKey(key);
    const hfFlagged402 = key.provider === 'huggingface' && isHuggingFacePaymentRequired(key, key.id);

    const filteredModels = existingModels.filter((m) => {
      if (isDeadOrDeprecatedModelId(m)) {
        removedDeadModels += 1;
        return false;
      }
      if (freeOnlyOpenRouter && !m.trim().endsWith(':free')) {
        removedDeadModels += 1;
        return false;
      }
      if (key.provider !== 'huggingface' && key.provider !== 'pollinations' && !isTextCapableModel(m, key.provider)) {
        removedDeadModels += 1;
        return false;
      }
      return true;
    });

    let nextModel = (key.model || '').trim();
    let nextSupported = filteredModels;

    if (key.provider === 'gemini') {
      if (!nextModel || isDeadOrDeprecatedModelId(nextModel) || !isTextCapableModel(nextModel, 'gemini')) {
        if (nextModel && isDeadOrDeprecatedModelId(nextModel)) removedDeadModels += 1;
        nextModel = 'gemini-3-flash-preview';
      }
      nextSupported = Array.from(
        new Set([nextModel, ...RECOMMENDED_GEMINI_MODELS, ...filteredModels]),
      );
    } else if (key.provider === 'openrouter') {
      if (
        !nextModel ||
        isDeadOrDeprecatedModelId(nextModel) ||
        isTinyToolRouterModel(nextModel) ||
        (freeOnlyOpenRouter && !nextModel.endsWith(':free'))
      ) {
        if (nextModel && isDeadOrDeprecatedModelId(nextModel)) removedDeadModels += 1;
        nextModel = freeOnlyOpenRouter
          ? 'qwen/qwen-2.5-coder-32b-instruct:free'
          : filteredModels[0] || 'qwen/qwen-2.5-coder-32b-instruct:free';
      }
      nextSupported = Array.from(
        new Set([
          nextModel,
          ...(freeOnlyOpenRouter ? RECOMMENDED_OPENROUTER_FREE_CODING_MODELS : []),
          ...filteredModels,
        ]),
      );
    } else if (key.provider === 'huggingface') {
      if (hfFlagged402) {
        skippedHf402Count += 1;
        markHfKeyPaymentRequired(key.id);
      }
      nextModel = nextModel || 'black-forest-labs/FLUX.1-schnell';
      nextSupported = Array.from(new Set([nextModel, 'black-forest-labs/FLUX.1-schnell', ...filteredModels]));
    } else if (key.provider === 'pollinations') {
      nextModel = nextModel || 'flux';
      nextSupported = Array.from(new Set([nextModel, 'flux', 'openai', ...filteredModels]));
    } else {
      if (isDeadOrDeprecatedModelId(nextModel)) {
        removedDeadModels += 1;
        nextModel = filteredModels[0] || nextModel;
      }
    }

    return {
      ...key,
      model: nextModel,
      supportedModels: nextSupported,
      status: hfFlagged402 ? ('error' as const) : ('untested' as const),
      latencyMs: undefined,
      lastError: hfFlagged402
        ? 'HTTP 402 (Paid Credits Required) — Auto-skipped in Image Routing → Pollinations CORS-Safe'
        : undefined,
      usageToday: 0,
    };
  });

  // Sort by optimal provider priority while preserving relative order within the same provider
  const sorted = cleaned
    .map((entry, originalIdx) => ({ entry, originalIdx }))
    .sort((a, b) => {
      const rankDiff =
        (OPTIMAL_PROVIDER_PRIORITY_RANK[a.entry.provider] ?? 9) -
        (OPTIMAL_PROVIDER_PRIORITY_RANK[b.entry.provider] ?? 9);
      if (rankDiff !== 0) return rankDiff;
      return a.originalIdx - b.originalIdx;
    })
    .map((item, idx) => ({ ...item.entry, priority: idx }));

  const hfNote =
    skippedHf402Count > 0
      ? ` · Skipped ${skippedHf402Count} HF 402 key(s) → Pollinations Image`
      : '';
  const summary = `Reset locks & failed health counters across ${sorted.length} key(s), cleaned ${removedDeadModels} dead/paid model ID(s), and optimized routing: Gemini 3 → OpenRouter :free → Pollinations${hfNote}.`;

  return {
    optimizedKeys: sorted,
    removedDeadModels,
    skippedHf402Count,
    summary,
  };
}
