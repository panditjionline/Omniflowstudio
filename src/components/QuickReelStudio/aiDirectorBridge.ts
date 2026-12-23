import {
  AiCaptionGenerationResult,
  AiDirectorStatus,
  AiHookSuggestionsResult,
  AiReelPlanClipSuggestion,
  AiReelPlanResult,
  ConnectedAiKeySummary,
  ConnectedAiProviderId,
  MotionPreset,
  ReelMediaClip,
} from './types';

export const OMNIFLOW_API_KEYS_STORAGE_KEY = 'omniflow_api_keys_v1';

const VALID_CONNECTED_PROVIDERS: ConnectedAiProviderId[] = [
  'gemini',
  'groq',
  'openrouter',
  'nvidia',
  'huggingface',
  'custom',
];

const PROVIDER_DISPLAY_LABELS: Record<ConnectedAiProviderId, string> = {
  gemini: 'Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  nvidia: 'NVIDIA NIM',
  huggingface: 'HuggingFace',
  pollinations: 'Pollinations',
  custom: 'Custom OpenAI',
};

const DEFAULT_PROVIDER_MODELS: Record<ConnectedAiProviderId, string> = {
  gemini: 'gemini-2.5-flash',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  nvidia: 'meta/llama-3.1-8b-instruct',
  huggingface: 'Qwen/Qwen2.5-7B-Instruct',
  pollinations: 'openai',
  custom: 'gpt-4o-mini',
};

interface RawStoredApiKey {
  id?: unknown;
  label?: unknown;
  provider?: unknown;
  apiKey?: unknown;
  model?: unknown;
  customEndpoint?: unknown;
  priority?: unknown;
  enabled?: unknown;
  status?: unknown;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
}

export function readConnectedAiKeys(
  storage?: StorageLike | null,
): ConnectedAiKeySummary[] {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return [];

  try {
    const raw = store.getItem(OMNIFLOW_API_KEYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RawStoredApiKey[];
    if (!Array.isArray(parsed)) return [];

    const valid: ConnectedAiKeySummary[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      if (item.enabled === false) continue;
      if (item.status === 'invalid') continue;
      const provider = String(item.provider || '') as ConnectedAiProviderId;
      if (!VALID_CONNECTED_PROVIDERS.includes(provider)) continue;
      const apiKey = typeof item.apiKey === 'string' ? item.apiKey.trim() : '';
      if (apiKey.length <= 6) continue;

      valid.push({
        id: typeof item.id === 'string' && item.id ? item.id : `key_${valid.length}`,
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim()
            : PROVIDER_DISPLAY_LABELS[provider],
        provider,
        apiKey,
        model:
          typeof item.model === 'string' && item.model.trim()
            ? item.model.trim()
            : DEFAULT_PROVIDER_MODELS[provider],
        customEndpoint:
          typeof item.customEndpoint === 'string' && item.customEndpoint.trim()
            ? item.customEndpoint.trim()
            : undefined,
        priority: typeof item.priority === 'number' && Number.isFinite(item.priority)
          ? item.priority
          : 99,
      });
    }

    return valid.sort((a, b) => a.priority - b.priority);
  } catch {
    return [];
  }
}

export function getAiDirectorStatus(storage?: StorageLike | null): AiDirectorStatus {
  const connectedKeys = readConnectedAiKeys(storage);
  const primaryKey = connectedKeys[0] ?? null;

  if (!primaryKey) {
    return {
      ready: false,
      primaryKey: null,
      connectedKeys: [],
      badgeLabel: 'Zero-API Mode (Manual / Auto-EDL Active)',
      providerSummary: 'No API key connected · Manual & Auto-EDL ready',
    };
  }

  const providerName = PROVIDER_DISPLAY_LABELS[primaryKey.provider] || primaryKey.provider;
  return {
    ready: true,
    primaryKey,
    connectedKeys,
    badgeLabel: 'AI Ready (Connected Key)',
    providerSummary: `${providerName} · ${primaryKey.label}`,
  };
}

export function supportsAudioTranscriptionProvider(
  provider: ConnectedAiProviderId | undefined,
): boolean {
  return provider === 'gemini' || provider === 'groq';
}

export function classifyAiDirectorHttpError(
  status: number,
  bodyText = '',
): { kind: 'rate_limit' | 'quota' | 'auth' | 'network' | 'other'; hinglishMessage: string } {
  const lower = (bodyText || '').toLowerCase();
  if (
    status === 429 ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests')
  ) {
    return {
      kind: 'rate_limit',
      hinglishMessage:
        'Rate limit (429) hit hui — Zero-API Auto-EDL active hai, thodi der baad retry karein.',
    };
  }

  if (
    status === 402 ||
    lower.includes('insufficient_quota') ||
    lower.includes('quota exceeded') ||
    lower.includes('billing')
  ) {
    return {
      kind: 'quota',
      hinglishMessage:
        'Connected API key ka quota limit poora ho gaya — Zero-API mode se editing continue karein.',
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid api key')
  ) {
    return {
      kind: 'auth',
      hinglishMessage:
        'API key permission ya authentication fail hui (401/403). API Keys tab check karein — aapka timeline safe hai.',
    };
  }

  if (status === 0 || status === 408) {
    return {
      kind: 'network',
      hinglishMessage:
        'AI provider se network timeout/CORS error aaya — Zero-API manual & Auto-EDL mode bina ruke kaam kar raha hai.',
    };
  }

  return {
    kind: 'other',
    hinglishMessage: `AI request fail hui (HTTP ${status}) — aapka timeline safe hai, Zero-API mode use kar sakte hain.`,
  };
}

export function extractJsonObjectFromAiText(rawText: string): unknown {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error('Empty AI response.');
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      return JSON.parse(sliced);
    }
    throw new Error('Valid JSON object nahi mila.');
  }
}

export function normalizeMotionPresetFromAi(
  raw: unknown,
  fallbackIndex = 0,
): MotionPreset {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (s === 'slow_zoom_in' || s === 'zoom_in' || s.includes('zoom_in')) {
    return 'slow_zoom_in';
  }
  if (s === 'slow_zoom_out' || s === 'zoom_out' || s.includes('zoom_out')) {
    return 'slow_zoom_out';
  }
  if (s === 'gentle_pan_left' || s === 'pan_left' || s.includes('pan_left') || s.includes('left')) {
    return 'gentle_pan_left';
  }
  if (
    s === 'gentle_pan_right' ||
    s === 'pan_right' ||
    s.includes('pan_right') ||
    s.includes('right')
  ) {
    return 'gentle_pan_right';
  }
  if (s === 'none' || s === 'static') {
    return 'none';
  }

  const cycle: MotionPreset[] = [
    'slow_zoom_in',
    'gentle_pan_left',
    'slow_zoom_out',
    'gentle_pan_right',
  ];
  return cycle[Math.abs(fallbackIndex) % cycle.length];
}

export function parseAndValidateAiReelPlanJson(
  rawText: string,
  clipCount: number,
): { ok: true; plan: AiReelPlanResult } | { ok: false; errorMessage: string } {
  let parsed: unknown;
  try {
    parsed = extractJsonObjectFromAiText(rawText);
  } catch {
    return {
      ok: false,
      errorMessage:
        'AI ne valid JSON plan return nahi kiya — aapka existing timeline bilkul safe rakha gaya hai.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      errorMessage:
        'AI Reel Plan format galat tha — existing timeline untouched rakha gaya hai.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  const rawHook =
    typeof obj.hookTitle === 'string'
      ? obj.hookTitle
      : typeof obj.introTitle === 'string'
        ? obj.introTitle
        : '';
  const hookTitle = rawHook.replace(/\s+/g, ' ').trim().slice(0, 80);

  const rawOutro =
    typeof obj.outroCtaText === 'string'
      ? obj.outroCtaText
      : typeof obj.outroCta === 'string'
        ? obj.outroCta
        : '';
  const outroCtaText = rawOutro.replace(/\s+/g, ' ').trim().slice(0, 60);

  const rawCaptions = Array.isArray(obj.captionLines)
    ? obj.captionLines
    : Array.isArray(obj.captions)
      ? obj.captions
      : [];
  const captionLines = rawCaptions
    .map((line) => String(line ?? '').replace(/\s+/g, ' ').trim().slice(0, 90))
    .filter((line) => line.length > 0)
    .slice(0, 40);

  const rawClipSuggestions = Array.isArray(obj.clipPlans)
    ? obj.clipPlans
    : Array.isArray(obj.clips)
      ? obj.clips
      : Array.isArray(obj.clipSuggestions)
        ? obj.clipSuggestions
        : [];

  const clipSuggestions: AiReelPlanClipSuggestion[] = [];
  const maxClips = Math.max(0, clipCount);
  rawClipSuggestions.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const rawIdx =
      typeof rec.clipIndex === 'number' && Number.isFinite(rec.clipIndex)
        ? Math.round(rec.clipIndex)
        : idx;
    const boundedIdx =
      maxClips > 0 ? Math.max(0, Math.min(maxClips - 1, rawIdx)) : idx;
    clipSuggestions.push({
      clipIndex: boundedIdx,
      motionPreset: normalizeMotionPresetFromAi(rec.motionPreset ?? rec.motion, idx),
      caption:
        typeof rec.caption === 'string'
          ? rec.caption.replace(/\s+/g, ' ').trim().slice(0, 90)
          : '',
    });
  });

  if (!hookTitle && captionLines.length === 0 && clipSuggestions.length === 0 && !outroCtaText) {
    return {
      ok: false,
      errorMessage:
        'AI response mein usable plan fields nahi mile — timeline badla nahi gaya.',
    };
  }

  return {
    ok: true,
    plan: {
      hookTitle: hookTitle || 'Watch Till The End',
      captionLines,
      clipSuggestions,
      outroCtaText: outroCtaText || 'Follow / Subscribe',
    },
  };
}

/**
 * Deterministic 4-7 word Reels/Shorts line splitter (used for local fallback or prompt pre-check).
 */
export function splitScriptIntoReelCaptionLines(rawScript: string): string[] {
  const cleaned = (rawScript || '')
    .replace(/\r/g, '\n')
    .replace(/\d+\s*\n\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  const sentenceChunks = cleaned
    .split(/(?<=[।.!?\n])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const lines: string[] = [];
  for (const sentence of sentenceChunks) {
    const words = sentence.split(/\s+/).filter(Boolean);
    if (words.length <= 7) {
      lines.push(words.join(' '));
      continue;
    }

    let i = 0;
    while (i < words.length) {
      const remaining = words.length - i;
      const take = remaining <= 7 ? remaining : remaining <= 10 ? Math.ceil(remaining / 2) : 5;
      lines.push(words.slice(i, i + take).join(' '));
      i += take;
    }
  }

  return lines.slice(0, 50);
}

export function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalMs = Math.round(safe * 1000);
  const hours = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function alignCaptionLinesToSrt(
  lines: string[],
  totalAudioSec: number,
  voiceoverStartDelaySec = 0,
): string {
  const cleanLines = lines.map((l) => l.trim()).filter(Boolean);
  if (cleanLines.length === 0) return '';

  const delay = Math.max(0, Number.isFinite(voiceoverStartDelaySec) ? voiceoverStartDelaySec : 0);
  const totalSpan = Math.max(cleanLines.length * 1.4, totalAudioSec > 0.5 ? totalAudioSec : cleanLines.length * 2.2);

  const weights = cleanLines.map((l) => Math.max(2, l.split(/\s+/).filter(Boolean).length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;

  let cursor = delay;
  const blocks: string[] = [];
  for (let i = 0; i < cleanLines.length; i++) {
    const segDur = Math.max(0.8, (weights[i] / totalWeight) * totalSpan);
    const startSec = cursor;
    const endSec = cursor + segDur;
    cursor = endSec;
    blocks.push(
      `${i + 1}\n${formatSrtTimestamp(startSec)} --> ${formatSrtTimestamp(endSec)}\n${cleanLines[i]}`,
    );
  }

  return blocks.join('\n\n');
}

export function mapAudioSegmentsToSrt(
  segments: Array<{ start: number; end: number; text: string }>,
  voiceoverStartDelaySec = 0,
): string {
  const delay = Math.max(0, Number.isFinite(voiceoverStartDelaySec) ? voiceoverStartDelaySec : 0);
  const blocks: string[] = [];
  let index = 1;

  for (const seg of segments) {
    const text = (seg.text || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const startSec = Math.max(0, Number(seg.start || 0)) + delay;
    const endSec = Math.max(startSec + 0.6, Number(seg.end || startSec + 1.5) + delay);
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length <= 7) {
      blocks.push(
        `${index++}\n${formatSrtTimestamp(startSec)} --> ${formatSrtTimestamp(endSec)}\n${text}`,
      );
    } else {
      const subLines = splitScriptIntoReelCaptionLines(text);
      const dur = endSec - startSec;
      const subStep = dur / Math.max(1, subLines.length);
      subLines.forEach((sub, sIdx) => {
        const s0 = startSec + sIdx * subStep;
        const s1 = startSec + (sIdx + 1) * subStep;
        blocks.push(
          `${index++}\n${formatSrtTimestamp(s0)} --> ${formatSrtTimestamp(s1)}\n${sub}`,
        );
      });
    }
  }

  return blocks.join('\n\n');
}

export function parseAndValidateAiHooksJson(
  rawText: string,
): { ok: true; data: AiHookSuggestionsResult } | { ok: false; errorMessage: string } {
  let parsed: unknown;
  try {
    parsed = extractJsonObjectFromAiText(rawText);
  } catch {
    return {
      ok: false,
      errorMessage: 'AI hooks response parse nahi ho paya — kripya dubara try karein.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      errorMessage: 'Invalid AI hooks JSON format mila.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  const rawHooks = Array.isArray(obj.hooks) ? obj.hooks : [];
  const hooks = rawHooks
    .map((h) => String(h ?? '').replace(/\s+/g, ' ').trim().slice(0, 110))
    .filter(Boolean)
    .slice(0, 3);

  const shortsTitle =
    typeof obj.shortsTitle === 'string'
      ? obj.shortsTitle.replace(/\s+/g, ' ').trim().slice(0, 100)
      : typeof obj.title === 'string'
        ? obj.title.replace(/\s+/g, ' ').trim().slice(0, 100)
        : '';

  const rawTags = Array.isArray(obj.hashtags) ? obj.hashtags : [];
  const hashtags = rawTags
    .map((t) => {
      const clean = String(t ?? '')
        .trim()
        .replace(/\s+/g, '')
        .replace(/^#+/, '');
      return clean ? `#${clean}` : '';
    })
    .filter(Boolean)
    .slice(0, 5);

  if (hooks.length === 0 && !shortsTitle && hashtags.length === 0) {
    return {
      ok: false,
      errorMessage: 'AI ne hooks ya title suggestions return nahi kiye.',
    };
  }

  return {
    ok: true,
    data: {
      hooks,
      shortsTitle: shortsTitle || hooks[0] || 'Must Watch Reel #Shorts',
      hashtags: hashtags.length > 0 ? hashtags : ['#Shorts', '#Reels', '#Viral'],
    },
  };
}

function resolveOpenAiCompatibleEndpoint(key: ConnectedAiKeySummary): string {
  if (key.customEndpoint) {
    return key.customEndpoint.endsWith('/chat/completions')
      ? key.customEndpoint
      : `${key.customEndpoint.replace(/\/+$/, '')}/chat/completions`;
  }
  switch (key.provider) {
    case 'groq':
      return 'https://api.groq.com/openai/v1/chat/completions';
    case 'openrouter':
      return 'https://openrouter.ai/api/v1/chat/completions';
    case 'nvidia':
      return 'https://integrate.api.nvidia.com/v1/chat/completions';
    case 'huggingface':
      return 'https://router.huggingface.co/v1/chat/completions';
    default:
      return 'https://api.openai.com/v1/chat/completions';
  }
}

async function callConnectedTextModel(
  keys: ConnectedAiKeySummary[],
  systemPrompt: string,
  userPrompt: string,
  signal?: AbortSignal,
): Promise<
  | { ok: true; text: string; providerLabel: string }
  | { ok: false; errorMessage: string }
> {
  if (keys.length === 0) {
    return {
      ok: false,
      errorMessage:
        'Koi free API key connected nahi hai. API Keys tab (#/keys) mein Gemini/Groq/OpenRouter key add karein — ya Zero-API Auto-EDL use karein.',
    };
  }

  let lastError = 'AI request complete nahi ho payi — Zero-API mode active hai.';

  for (const key of keys) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 18_000);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      if (key.provider === 'gemini') {
        const model = encodeURIComponent(key.model || DEFAULT_PROVIDER_MODELS.gemini);
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key.apiKey)}`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.4,
              maxOutputTokens: 1200,
              responseMimeType: 'application/json',
            },
          }),
          signal: controller.signal,
        });

        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          lastError = classifyAiDirectorHttpError(resp.status, errBody).hinglishMessage;
          continue;
        }

        const json = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const outText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
        if (!outText.trim()) {
          lastError = 'Gemini se empty response aaya.';
          continue;
        }
        return {
          ok: true,
          text: outText,
          providerLabel: `Gemini (${key.label})`,
        };
      }

      const endpoint = resolveOpenAiCompatibleEndpoint(key);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key.apiKey}`,
      };
      if (key.provider === 'openrouter' && typeof window !== 'undefined') {
        headers['HTTP-Referer'] = window.location.origin;
        headers['X-Title'] = 'OmniFlow Quick Reel Studio';
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: key.model || DEFAULT_PROVIDER_MODELS[key.provider],
          temperature: 0.4,
          max_tokens: 1200,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        lastError = classifyAiDirectorHttpError(resp.status, errBody).hinglishMessage;
        continue;
      }

      const json = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const outText = json.choices?.[0]?.message?.content || '';
      if (!outText.trim()) {
        lastError = `${PROVIDER_DISPLAY_LABELS[key.provider]} se empty response aaya.`;
        continue;
      }

      return {
        ok: true,
        text: outText,
        providerLabel: `${PROVIDER_DISPLAY_LABELS[key.provider]} (${key.label})`,
      };
    } catch (err) {
      if (signal?.aborted) {
        return { ok: false, errorMessage: 'AI request cancel ki gayi.' };
      }
      const isAbort = err instanceof Error && err.name === 'AbortError';
      lastError = classifyAiDirectorHttpError(isAbort ? 408 : 0).hinglishMessage;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  return { ok: false, errorMessage: lastError };
}

export async function requestAiReelPlan(params: {
  scriptText: string;
  voiceoverDurationSec: number | null;
  clips: ReelMediaClip[];
  keys?: ConnectedAiKeySummary[];
  signal?: AbortSignal;
}): Promise<
  | { ok: true; plan: AiReelPlanResult; providerLabel: string }
  | { ok: false; errorMessage: string }
> {
  const keys = params.keys ?? readConnectedAiKeys();
  const clipSummary = params.clips
    .map((c, idx) => `#${idx}: "${c.cardTitle || c.name}" (${c.kind}, ${c.durationSec}s)`)
    .join('\n');

  const systemPrompt =
    'You are a vertical Reels/Shorts video director. Return STRICT JSON only (no prose) matching: ' +
    '{"hookTitle":"string (max 6 words)","captionLines":["short 4-7 word punchy line"],"clipPlans":[{"clipIndex":0,"motionPreset":"slow_zoom_in|slow_zoom_out|gentle_pan_left|gentle_pan_right","caption":"optional short line"}],"outroCtaText":"string (max 5 words)"}';

  const userPrompt = [
    `Voiceover duration: ${params.voiceoverDurationSec ? `${params.voiceoverDurationSec.toFixed(1)}s` : 'Auto / No voiceover'}`,
    `Timeline clips (${params.clips.length}):\n${clipSummary || '(No media clips yet)'}`,
    `User script:\n${params.scriptText.trim() || '(Create an engaging generic hook/captions based on clip names)'}`,
    'Keep Hindi/Hinglish/English language consistent with the script. Split captionLines cleanly for high-retention Reels pacing.',
  ].join('\n\n');

  const aiResp = await callConnectedTextModel(keys, systemPrompt, userPrompt, params.signal);
  if (!aiResp.ok) {
    return aiResp;
  }

  const validated = parseAndValidateAiReelPlanJson(aiResp.text, params.clips.length);
  if (!validated.ok) {
    return validated;
  }

  return {
    ok: true,
    plan: validated.plan,
    providerLabel: aiResp.providerLabel,
  };
}

export async function requestAiCaptionsFromScript(params: {
  scriptText: string;
  voiceoverDurationSec: number | null;
  voiceoverStartDelaySec: number;
  totalDurationSec: number;
  keys?: ConnectedAiKeySummary[];
  signal?: AbortSignal;
}): Promise<AiCaptionGenerationResult> {
  const cleanScript = params.scriptText.trim();
  const keys = params.keys ?? readConnectedAiKeys();
  const targetDuration =
    params.voiceoverDurationSec && params.voiceoverDurationSec > 0.5
      ? params.voiceoverDurationSec
      : Math.max(4, params.totalDurationSec || 12);

  if (!cleanScript) {
    return {
      ok: false,
      srtOrLinesText: '',
      lineCount: 0,
      fallbackUsed: false,
      noticeMessage:
        'Pehle script paste karein ya audio upload karke Audio → .SRT button use karein.',
    };
  }

  const fallbackLines = splitScriptIntoReelCaptionLines(cleanScript);
  const fallbackSrt = alignCaptionLinesToSrt(
    fallbackLines,
    targetDuration,
    params.voiceoverStartDelaySec,
  );

  if (keys.length === 0) {
    return {
      ok: true,
      srtOrLinesText: fallbackSrt,
      lineCount: fallbackLines.length,
      fallbackUsed: true,
      noticeMessage:
        'Zero-API smart splitter se 4–7 word Reels captions generate kiye gaye (AI polish ke liye optional free key connect karein).',
    };
  }

  const systemPrompt =
    'Split the user voiceover script into punchy Reels/Shorts subtitle lines (4 to 7 words each, preserving original Hindi/Hinglish/English words accurately). Return STRICT JSON only: {"captionLines":["line 1","line 2"]}';
  const userPrompt = `Target voiceover duration: ${targetDuration.toFixed(1)}s.\nScript:\n${cleanScript}`;

  const aiResp = await callConnectedTextModel(keys, systemPrompt, userPrompt, params.signal);
  if (!aiResp.ok) {
    return {
      ok: true,
      srtOrLinesText: fallbackSrt,
      lineCount: fallbackLines.length,
      fallbackUsed: true,
      noticeMessage: `${aiResp.errorMessage} Zero-API smart caption split apply kar diya gaya hai.`,
    };
  }

  try {
    const parsed = extractJsonObjectFromAiText(aiResp.text) as Record<string, unknown>;
    const rawLines = Array.isArray(parsed?.captionLines)
      ? parsed.captionLines
      : Array.isArray(parsed?.lines)
        ? parsed.lines
        : [];
    const lines = rawLines
      .map((l) => String(l ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 60);

    if (lines.length === 0) {
      throw new Error('Empty captionLines');
    }

    const srtText = alignCaptionLinesToSrt(
      lines,
      targetDuration,
      params.voiceoverStartDelaySec,
    );
    return {
      ok: true,
      srtOrLinesText: srtText,
      lineCount: lines.length,
      providerLabel: aiResp.providerLabel,
      fallbackUsed: false,
      noticeMessage: `${aiResp.providerLabel} se ${lines.length} synced captions ready ho gaye.`,
    };
  } catch {
    return {
      ok: true,
      srtOrLinesText: fallbackSrt,
      lineCount: fallbackLines.length,
      fallbackUsed: true,
      noticeMessage:
        'AI JSON format clear nahi tha — Zero-API smart 4–7 word caption split apply kar diya gaya hai.',
    };
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Audio file read error'));
    reader.readAsDataURL(blob);
  });
}

export async function requestAiAudioToSrt(params: {
  audioObjectUrl: string;
  audioName: string;
  audioMimeType: string;
  voiceoverStartDelaySec: number;
  keys?: ConnectedAiKeySummary[];
  signal?: AbortSignal;
}): Promise<AiCaptionGenerationResult> {
  const keys = params.keys ?? readConnectedAiKeys();
  const audioCapableKeys = keys.filter((k) => supportsAudioTranscriptionProvider(k.provider));

  if (keys.length === 0) {
    return {
      ok: false,
      srtOrLinesText: '',
      lineCount: 0,
      fallbackUsed: false,
      noticeMessage:
        'Audio → .SRT transcription ke liye API Keys tab mein free Gemini ya Groq key connect karein — ya apni script text box mein paste karein.',
    };
  }

  if (audioCapableKeys.length === 0) {
    const firstProvider = PROVIDER_DISPLAY_LABELS[keys[0].provider] || keys[0].provider;
    return {
      ok: false,
      srtOrLinesText: '',
      lineCount: 0,
      fallbackUsed: false,
      noticeMessage: `Connected provider (${firstProvider}) browser se direct audio transcription support nahi karta — Gemini ya Groq key use karein, ya apni script paste karke Generate Captions dabayein.`,
    };
  }

  let audioBlob: Blob;
  try {
    const fetched = await fetch(params.audioObjectUrl, { signal: params.signal });
    audioBlob = await fetched.blob();
  } catch {
    return {
      ok: false,
      srtOrLinesText: '',
      lineCount: 0,
      fallbackUsed: false,
      noticeMessage: 'Uploaded voiceover audio buffer read nahi ho paya — kripya dubara upload karein.',
    };
  }

  if (audioBlob.size > 18 * 1024 * 1024) {
    return {
      ok: false,
      srtOrLinesText: '',
      lineCount: 0,
      fallbackUsed: false,
      noticeMessage:
        'Audio file 18 MB se badi hai — browser transcription ke liye chhoti MP3/WAV file ya pasted script use karein.',
    };
  }

  let lastError = 'Audio transcription fail hui — kripya script paste karke captions generate karein.';

  for (const key of audioCapableKeys) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30_000);
    const onExternalAbort = () => controller.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      if (key.provider === 'groq') {
        const form = new FormData();
        form.append('file', audioBlob, params.audioName || 'voiceover.mp3');
        form.append('model', 'whisper-large-v3-turbo');
        form.append('response_format', 'verbose_json');

        const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key.apiKey}` },
          body: form,
          signal: controller.signal,
        });

        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          lastError = classifyAiDirectorHttpError(resp.status, errText).hinglishMessage;
          continue;
        }

        const data = (await resp.json()) as {
          segments?: Array<{ start?: number; end?: number; text?: string }>;
          text?: string;
        };
        const segs = Array.isArray(data.segments)
          ? data.segments.map((s) => ({
              start: Number(s.start || 0),
              end: Number(s.end || 0),
              text: String(s.text || ''),
            }))
          : [];

        const srt =
          segs.length > 0
            ? mapAudioSegmentsToSrt(segs, params.voiceoverStartDelaySec)
            : alignCaptionLinesToSrt(
                splitScriptIntoReelCaptionLines(data.text || ''),
                Math.max(4, splitScriptIntoReelCaptionLines(data.text || '').length * 2),
                params.voiceoverStartDelaySec,
              );
        if (!srt.trim()) {
          lastError = 'Groq Whisper ko audio mein clear speech nahi mili.';
          continue;
        }
        return {
          ok: true,
          srtOrLinesText: srt,
          lineCount: srt.split(/\n\n/).length,
          providerLabel: `Groq Whisper (${key.label})`,
          fallbackUsed: false,
          noticeMessage: `Groq Whisper se ${srt.split(/\n\n/).length} timed .SRT captions generate ho gaye.`,
        };
      }

      if (key.provider === 'gemini') {
        const b64 = await blobToBase64(audioBlob);
        const model = encodeURIComponent(key.model || DEFAULT_PROVIDER_MODELS.gemini);
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key.apiKey)}`;
        const mime = params.audioMimeType || audioBlob.type || 'audio/mpeg';

        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text:
                      'Transcribe this voiceover audio accurately into timed segments (4-7 words per caption). Return STRICT JSON only: {"segments":[{"start":0.0,"end":2.5,"text":"caption line"}]}',
                  },
                  {
                    inlineData: {
                      mimeType: mime,
                      data: b64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 2048,
              responseMimeType: 'application/json',
            },
          }),
          signal: controller.signal,
        });

        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          lastError = classifyAiDirectorHttpError(resp.status, errText).hinglishMessage;
          continue;
        }

        const json = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = extractJsonObjectFromAiText(rawText) as {
          segments?: Array<{ start?: number; end?: number; text?: string }>;
        };
        const segs = Array.isArray(parsed?.segments)
          ? parsed.segments.map((s) => ({
              start: Number(s.start || 0),
              end: Number(s.end || 0),
              text: String(s.text || ''),
            }))
          : [];
        const srt = mapAudioSegmentsToSrt(segs, params.voiceoverStartDelaySec);
        if (!srt.trim()) {
          lastError = 'Gemini audio transcription empty aayi.';
          continue;
        }
        return {
          ok: true,
          srtOrLinesText: srt,
          lineCount: srt.split(/\n\n/).length,
          providerLabel: `Gemini (${key.label})`,
          fallbackUsed: false,
          noticeMessage: `Gemini audio transcription se ${srt.split(/\n\n/).length} timed .SRT captions ready ho gaye.`,
        };
      }
    } catch (err) {
      if (params.signal?.aborted) {
        return {
          ok: false,
          srtOrLinesText: '',
          lineCount: 0,
          fallbackUsed: false,
          noticeMessage: 'Audio transcription cancel ki gayi.',
        };
      }
      const isAbort = err instanceof Error && err.name === 'AbortError';
      lastError = classifyAiDirectorHttpError(isAbort ? 408 : 0).hinglishMessage;
    } finally {
      clearTimeout(timeoutId);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  return {
    ok: false,
    srtOrLinesText: '',
    lineCount: 0,
    fallbackUsed: false,
    noticeMessage: lastError,
  };
}

export async function requestAiHookSuggestions(params: {
  scriptText: string;
  introTitleText: string;
  clips: ReelMediaClip[];
  keys?: ConnectedAiKeySummary[];
  signal?: AbortSignal;
}): Promise<
  | { ok: true; data: AiHookSuggestionsResult; providerLabel: string }
  | { ok: false; errorMessage: string }
> {
  const keys = params.keys ?? readConnectedAiKeys();
  const topicHint =
    params.scriptText.trim() ||
    params.introTitleText.trim() ||
    params.clips.map((c) => c.cardTitle || c.name).join(', ') ||
    'Short vertical Reel video';

  const systemPrompt =
    'You are a viral Hindi/Hinglish Reels & YouTube Shorts copywriter. Return STRICT JSON only: ' +
    '{"hooks":["hook 1","hook 2","hook 3"],"shortsTitle":"catchy YouTube Shorts title","hashtags":["#tag1","#tag2","#tag3","#tag4","#tag5"]}';

  const userPrompt = `Create 3 short Hindi/Hinglish Reel opening hooks, 1 crisp YouTube Shorts title, and 5 relevant hashtags for this video topic:\n${topicHint}`;

  const aiResp = await callConnectedTextModel(keys, systemPrompt, userPrompt, params.signal);
  if (!aiResp.ok) {
    return aiResp;
  }

  const parsed = parseAndValidateAiHooksJson(aiResp.text);
  if (!parsed.ok) {
    return parsed;
  }

  return {
    ok: true,
    data: {
      ...parsed.data,
      providerLabel: aiResp.providerLabel,
    },
    providerLabel: aiResp.providerLabel,
  };
}
