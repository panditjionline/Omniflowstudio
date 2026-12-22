import {
  CREATOR_VISUAL_PRESETS,
  CreatorBrandProfile,
  getVisualPresetById,
  SAVED_BRAND_PRESETS,
  SCRIPT_LANGUAGE_OPTIONS,
  ScriptLanguageId,
  VIDEO_TONE_OPTIONS,
  VideoToneId,
  VisualPresetId,
} from '../data/creatorPresets';
import {
  ApiKeyEntry,
  AssistantPresetId,
  ChatAttachment,
  ChatMessage,
  CustomSkill,
  FallbackEvent,
  KeyHealthStatus,
  MemoryItem,
  Mp4DirectorAutoConfig,
  ToolCallTrace,
  VideoScene,
  VirtualFile,
  WebSourceCitation,
} from '../types/studio';
import {
  sanitizeSkillRulebookText,
  uploadFileToGeminiFilesApi,
} from './attachmentProcessor';
import {
  CustomVisualSkillProfile,
  svgToSafeDataUrl,
} from './customVisualSkillStore';
import {
  compileSelfCodedDrawFn,
  extractProceduralFunctionBody,
  SelfCodedAnimationPreset,
} from './selfCodingCanvasEngine';
import { buildCategoryArtDirectionPromptBlock } from './cinemaArtDirectionEngine';
import {
  CHARACTER_PRESET_SPECS,
  summarizeCustomCharacterLibraryForPrompt,
} from './customCharacterLibrary';
import {
  CinemaVisualStylePreset,
  sanitizeBlueprintColorValue,
  sanitizeBlueprintCustomLayers,
  sanitizeBlueprintCustomShapes,
  sanitizeBlueprintShapeGradient,
} from './cinemaStyleStore';
import {
  BLUEPRINT_CONTRACT_BOUNDS,
  buildCompactContractPromptBlock,
  clampUnifiedCharScale,
  clampUnifiedPropScale,
  clampUnifiedVoicePitch,
  clampUnifiedVoiceRate,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import {
  inferCameraPresetFromScriptCue,
  normalizeCameraAngleAlias,
} from './blueprintCinematicFx';
import {
  auditAndEnrichBespokeAssetLibrary,
  enforceAntiBypassBespokeMapping,
  forgeBespokeBlueprintAssetLibrary,
  repairBlueprintWithValidatorFeedback,
} from './masterBlueprintAiEngine';
import {
  ActiveDirectorDraftSummary,
  BlueprintAmbientEffect,
  BlueprintAssetLibrary,
  BlueprintBackgroundId,
  BlueprintBeardStyle,
  BlueprintBodyBuild,
  BlueprintCameraAngle,
  BlueprintCaptionAlign,
  BlueprintCaptionVariant,
  BLUEPRINT_CHARACTER_PRESETS,
  BlueprintCharacterAction,
  BlueprintCharacterExpression,
  BlueprintCharacterPose,
  BlueprintCharacterPosition,
  BlueprintCharacterPreset,
  BlueprintCharacterRole,
  BlueprintCharacterSpec,
  BlueprintCharacterStyle,
  BlueprintCharacterZLayer,
  BlueprintCustomShape,
  BlueprintDepthPreset,
  BlueprintEyewearType,
  BlueprintFacialExpression,
  BlueprintFocusTarget,
  BlueprintHairStyle,
  BlueprintHandGesture,
  BlueprintHeadgearType,
  BlueprintHeldPropType,
  BlueprintLightingMood,
  BlueprintMotionEasing,
  BlueprintMouthMode,
  BlueprintOutfitType,
  BlueprintPropLayer,
  BlueprintPropPosition,
  BlueprintPropSpec,
  BlueprintPropType,
  BlueprintSceneType,
  BlueprintShotSpec,
  BlueprintSkinTonePreset,
  BlueprintTransitionType,
  BlueprintVoiceProfile,
  buildDirectorStylePrompt,
  CustomMotionPreset,
  normalizeBlueprintCaptionVariant,
  CustomParticleStyle,
  detectBrandPresetFromText,
  detectVoicePersonaFromScript,
  DirectorConversationTurn,
  enforceDiverseSceneVisuals,
  enforceDurationAndWordBudget,
  inferAccentKeyword,
  isDefaultGenericBrand,
  mapToV3SceneType,
  mergeMultiTurnDirectorContext,
  NormalizedStoryboardDoc,
  normalizeV3DurationSec,
  SceneLayoutMode,
  ShotCustomAnimationSpec,
  StoryboardSceneItem,
  V3_CAMERA_MOVES,
  V3AccentKeyword,
  V3CameraMove,
  V3SceneType,
  validateAndRepairStoryboardJson,
} from './mp4DirectorService';
import {
  buildRankedTextCandidates,
  isTextCapableModel,
  RankedTextCandidate,
  supportsReliableToolCalling,
} from './modelRouter';
import { isImportedMultiFileProject } from './projectImportService';
import {
  loadKeyPoolState,
  loadStickyModelLocks,
  recordKeyPoolFailure,
  recordKeyPoolSuccess,
  updateStickyModelLock,
} from './storage';
import {
  executeStudioTool,
  extractFallbackToolCallsFromText,
  STUDIO_TOOLS,
  ToolExecutionContext,
} from './toolEngine';
import { fetchLiveWebSearchContext, LiveWebSearchResult } from './webSearchService';

export interface KeyTestResult {
  status: KeyHealthStatus;
  latencyMs: number;
  detail: string;
}

interface ProviderNormalizedCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

interface ProviderTurnResult {
  text: string;
  toolCalls: ProviderNormalizedCall[];
  rawAssistantParts?: unknown;
  webSources?: WebSourceCitation[];
  finishReason?: string;
}

/**
 * Deterministic temperature routing:
 * - 0.1 for Web Builder, Bug Fixer, SEO Schema, and factual Web Search queries.
 * - 0.7 strictly for creative Script Writer tasks (when Web Search is OFF).
 */
export function resolveTaskTemperature(
  presetId: AssistantPresetId = 'web_builder',
  webSearchEnabled = false,
): number {
  if (webSearchEnabled) return 0.1;
  if (presetId === 'script_writer') return 0.7;
  if (presetId === 'mp4_director') return 0.5;
  if (presetId === 'normal_chat') return 0.3;
  return 0.1;
}

class ProviderHttpError extends Error {
  statusCode: number;
  kind: KeyHealthStatus;

  constructor(message: string, statusCode: number, kind: KeyHealthStatus) {
    super(message);
    this.statusCode = statusCode;
    this.kind = kind;
  }
}

export const KEYLESS_POLLINATIONS_ID = '__pollinations_free__';

export const KEYLESS_POLLINATIONS_KEY: ApiKeyEntry = {
  id: KEYLESS_POLLINATIONS_ID,
  label: 'Pollinations Free (No Key)',
  provider: 'pollinations',
  apiKey: '',
  model: 'openai',
  priority: 9999,
  enabled: true,
  status: 'healthy',
};

function resolveOpenAiEndpoint(key: ApiKeyEntry): string {
  const custom = (key.customEndpoint || '').trim();
  if (key.provider === 'pollinations') {
    return custom || 'https://text.pollinations.ai/openai';
  }
  if (key.provider === 'openrouter') {
    return custom || 'https://openrouter.ai/api/v1/chat/completions';
  }
  if (key.provider === 'groq') {
    return custom || 'https://api.groq.com/openai/v1/chat/completions';
  }
  if (key.provider === 'nvidia') {
    return custom || 'https://integrate.api.nvidia.com/v1/chat/completions';
  }
  if (key.provider === 'huggingface') {
    return custom || 'https://router.huggingface.co/v1/chat/completions';
  }
  if (!custom) {
    throw new ProviderHttpError('Custom endpoint URL is empty.', 0, 'invalid');
  }
  if (custom.endsWith('/chat/completions')) return custom;
  return custom.replace(/\/+$/, '') + '/chat/completions';
}

export const PER_MODEL_AI_TIMEOUT_MS = 15_000;

/**
 * Wraps a single AI model request in a strict AbortController timeout (default 15s).
 * Distinguishes a per-model timeout (throws ProviderHttpError 408 so failover continues)
 * from an explicit external/user AbortSignal cancellation (rethrows AbortError).
 */
async function runWithModelTimeout<T>(
  timeoutMs: number,
  externalSignal: AbortSignal | undefined,
  providerLabel: string,
  runner: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (externalSignal?.aborted) {
    throw new DOMException('AI request was cancelled.', 'AbortError');
  }

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const timerId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await runner(controller.signal);
  } catch (err) {
    if (timedOut) {
      throw new ProviderHttpError(
        `${providerLabel} timed out after ${Math.round(timeoutMs / 1000)}s.`,
        408,
        'error',
      );
    }
    if (externalSignal?.aborted) {
      throw new DOMException('AI request was cancelled.', 'AbortError');
    }
    throw err;
  } finally {
    window.clearTimeout(timerId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

const FAST_GEMINI_FLASH_MODELS = [
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-2.5-flash',
];

const FAST_OPENROUTER_FREE_MODELS = [
  'meta-llama/llama-3.3-70b-instruct:free',
  'google/gemma-3-27b-it:free',
  'qwen/qwen-2.5-72b-instruct:free',
];

const FAST_HUGGINGFACE_CHAT_MODELS = [
  'Qwen/Qwen2.5-72B-Instruct',
  'meta-llama/Llama-3.1-8B-Instruct',
];

function isHuggingFaceTextChatModel(modelId: string): boolean {
  const m = modelId.trim().toLowerCase();
  if (!m) return false;
  if (/flux|sdxl|stable-diffusion|imagen|whisper|tts|kokoro|bark|musicgen|embedding|bge-|e5-|rerank/i.test(m)) {
    return false;
  }
  return /instruct|chat|llama|qwen|mistral|gemma|deepseek|phi-/i.test(m);
}

/**
 * Builds a fast, provider-diverse real-AI failover chain:
 * Primary/Sticky -> Gemini Flash -> OpenRouter Fast Free Model -> Groq/NVIDIA/Custom -> Hugging Face Router -> Pollinations Real AI.
 * Caps attempts per provider so a hung or rate-limited provider fails over rapidly to the next real provider.
 */
function buildUniversalFastAiFailoverChain(
  keys: ApiKeyEntry[],
  lockedTextModel: ReturnType<typeof loadStickyModelLocks>['lockedTextModel'],
  preferredKeyId: string | null,
  presetId: AssistantPresetId = 'mp4_director',
): RankedTextCandidate[] {
  const ranked = buildRankedTextCandidates(
    keys,
    lockedTextModel,
    preferredKeyId,
    KEYLESS_POLLINATIONS_KEY,
    presetId,
  );

  const selected: RankedTextCandidate[] = [];
  const seenKeyModel = new Set<string>();
  const providerCounts = new Map<string, number>();

  const pushCandidate = (cand: RankedTextCandidate, maxPerProvider: number) => {
    const prov = cand.key.provider;
    const dedupeId = `${cand.key.id}::${cand.key.model.trim().toLowerCase()}`;
    if (seenKeyModel.has(dedupeId)) return;
    const count = providerCounts.get(prov) || 0;
    if (count >= maxPerProvider) return;
    seenKeyModel.add(dedupeId);
    providerCounts.set(prov, count + 1);
    selected.push(cand);
  };

  // 1. Honor explicit preferredKeyId or active sticky lock first (if valid)
  if (preferredKeyId) {
    const pref = ranked.find((c) => c.key.id === preferredKeyId);
    if (pref) pushCandidate(pref, 2);
  }
  const lockedMatch = ranked.find((c) => c.isLockedMatch);
  if (lockedMatch) {
    pushCandidate(lockedMatch, 2);
  }

  // 2. Gemini Flash (max 2 fast models)
  const geminiRanked = ranked.filter((c) => c.key.provider === 'gemini');
  for (const cand of geminiRanked) {
    pushCandidate(cand, 2);
  }
  const primaryGeminiKey = keys.find(
    (k) => k.enabled && k.provider === 'gemini' && k.apiKey.trim() && k.status !== 'invalid',
  );
  if (primaryGeminiKey && (providerCounts.get('gemini') || 0) < 2) {
    for (const fallbackModel of FAST_GEMINI_FLASH_MODELS) {
      if ((providerCounts.get('gemini') || 0) >= 2) break;
      pushCandidate(
        {
          key: { ...primaryGeminiKey, model: fallbackModel },
          model: fallbackModel,
          score: 88,
          displayName: `${primaryGeminiKey.label} (${fallbackModel})`,
          tierLabel: 'Gemini Flash Fast Failover',
          isLockedMatch: false,
        },
        2,
      );
    }
  }

  // 3. OpenRouter Fast Free Model (max 2 fast models)
  const openRouterRanked = ranked.filter((c) => c.key.provider === 'openrouter');
  for (const cand of openRouterRanked) {
    pushCandidate(cand, 2);
  }
  const primaryOpenRouterKey = keys.find(
    (k) => k.enabled && k.provider === 'openrouter' && k.apiKey.trim() && k.status !== 'invalid',
  );
  if (primaryOpenRouterKey && (providerCounts.get('openrouter') || 0) < 2) {
    for (const freeModel of FAST_OPENROUTER_FREE_MODELS) {
      if ((providerCounts.get('openrouter') || 0) >= 2) break;
      pushCandidate(
        {
          key: { ...primaryOpenRouterKey, model: freeModel },
          model: freeModel,
          score: 76,
          displayName: `${primaryOpenRouterKey.label} (${freeModel})`,
          tierLabel: 'OpenRouter Fast Free Failover',
          isLockedMatch: false,
        },
        2,
      );
    }
  }

  // 4. Other configured fast real-AI providers (Groq, NVIDIA, Custom — 1 per provider)
  for (const prov of ['groq', 'nvidia', 'custom'] as const) {
    const provRanked = ranked.filter((c) => c.key.provider === prov);
    for (const cand of provRanked) {
      pushCandidate(cand, 1);
    }
  }

  // 5. Hugging Face Inference Router (only if enabled HF key exists and is not 402/invalid)
  const hfKeys = keys.filter(
    (k) =>
      k.enabled &&
      k.provider === 'huggingface' &&
      k.apiKey.trim().length > 0 &&
      k.status !== 'invalid' &&
      !/402|depleted|monthly.*credit|payment required/i.test(k.lastError || ''),
  );
  for (const hfKey of hfKeys) {
    if ((providerCounts.get('huggingface') || 0) >= 1) break;
    const hfModel = isHuggingFaceTextChatModel(hfKey.model)
      ? hfKey.model.trim()
      : FAST_HUGGINGFACE_CHAT_MODELS[0];
    pushCandidate(
      {
        key: { ...hfKey, model: hfModel },
        model: hfModel,
        score: 68,
        displayName: `${hfKey.label} (${hfModel})`,
        tierLabel: 'Hugging Face Router Failover',
        isLockedMatch: false,
      },
      1,
    );
  }

  // 6. Final keyless real-AI fallback (Pollinations OpenAI-compatible real AI)
  const pollinationsCand: RankedTextCandidate = ranked.find(
    (c) => c.key.provider === 'pollinations',
  ) || {
    key: KEYLESS_POLLINATIONS_KEY,
    model: KEYLESS_POLLINATIONS_KEY.model,
    score: 50,
    displayName: `${KEYLESS_POLLINATIONS_KEY.label} (${KEYLESS_POLLINATIONS_KEY.model})`,
    tierLabel: 'Pollinations Real AI Failover',
    isLockedMatch: false,
  };
  pushCandidate(pollinationsCand, 1);

  return selected;
}

function buildOpenAiHeaders(key: ApiKeyEntry): Record<string, string> {
  const token = key.apiKey.trim();
  if (key.provider === 'pollinations') {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (key.provider === 'openrouter') {
    headers['HTTP-Referer'] = window.location.origin || 'https://omniflow.studio';
    headers['X-Title'] = 'OmniFlow Mobile AI Studio';
  }
  return headers;
}

function classifyHttpError(status: number, bodyText: string): ProviderHttpError {
  let cleanMessage = `HTTP ${status}`;
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === 'string') cleanMessage = parsed.error;
    else if (parsed.error?.message) cleanMessage = parsed.error.message;
    else if (parsed.message) cleanMessage = parsed.message;
  } catch {
    if (bodyText.trim()) cleanMessage = bodyText.slice(0, 180);
  }

  if (status === 429) {
    return new ProviderHttpError(`Rate limit (429): ${cleanMessage}`, 429, 'rate_limited');
  }
  if (status === 401 || status === 403) {
    return new ProviderHttpError(`Unauthorized (${status}): ${cleanMessage}`, status, 'invalid');
  }
  if (
    status === 400 &&
    /api.?key|invalid.?key|credential|permission/i.test(cleanMessage)
  ) {
    return new ProviderHttpError(`Invalid key: ${cleanMessage}`, status, 'invalid');
  }
  return new ProviderHttpError(cleanMessage, status, 'error');
}

function isLikelyCorsOrNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'AbortError') return false;
  return err instanceof TypeError || /failed to fetch|networkerror|load failed|cors/i.test(err.message);
}

/**
 * Performs a real minimal API probe to verify CORS accessibility, authentication, and latency.
 */
export async function testApiKey(key: ApiKeyEntry): Promise<KeyTestResult> {
  const start = performance.now();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 14000);

  try {
    if (key.provider === 'gemini') {
      const model = encodeURIComponent(key.model.trim() || 'gemini-3-flash-preview');
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key.apiKey.trim())}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
          generationConfig: { maxOutputTokens: 8 },
        }),
        signal: controller.signal,
      });
      const latencyMs = Math.round(performance.now() - start);
      if (!resp.ok) {
        const text = await resp.text();
        const err = classifyHttpError(resp.status, text);
        return { status: err.kind, latencyMs, detail: err.message };
      }
      return { status: 'healthy', latencyMs, detail: `Verified (${key.model})` };
    }

    if (key.provider === 'huggingface') {
      const resp = await fetch('https://huggingface.co/api/whoami-v2', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${key.apiKey.trim()}`,
        },
        signal: controller.signal,
      });
      const latencyMs = Math.round(performance.now() - start);
      if (!resp.ok) {
        const text = await resp.text();
        const err = classifyHttpError(resp.status, text);
        return { status: err.kind, latencyMs, detail: err.message };
      }
      return {
        status: 'healthy',
        latencyMs,
        detail: `HF Token Verified (${key.model || 'black-forest-labs/FLUX.1-schnell'})`,
      };
    }

    const endpoint = resolveOpenAiEndpoint(key);
    const probeModel =
      key.provider === 'pollinations' && /^(flux|turbo|gptimage|kontext)$/i.test(key.model.trim())
        ? 'openai'
        : key.model.trim();
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: buildOpenAiHeaders(key),
      body: JSON.stringify({
        model: probeModel,
        messages: [{ role: 'user', content: 'Reply with OK' }],
        max_tokens: 8,
      }),
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - start);
    if (!resp.ok) {
      const text = await resp.text();
      const err = classifyHttpError(resp.status, text);
      return { status: err.kind, latencyMs, detail: err.message };
    }
    return { status: 'healthy', latencyMs, detail: `Verified (${key.model})` };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    if (err instanceof ProviderHttpError) {
      return { status: err.kind, latencyMs, detail: err.message };
    }
    if (err instanceof Error && err.name === 'AbortError') {
      return { status: 'error', latencyMs, detail: 'Request timed out after 14s.' };
    }
    if (isLikelyCorsOrNetworkError(err)) {
      return {
        status: 'cors_blocked',
        latencyMs,
        detail: 'Blocked by browser CORS policy or unreachable endpoint.',
      };
    }
    return {
      status: 'error',
      latencyMs,
      detail: err instanceof Error ? err.message : 'Unknown connection error.',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

function buildCompactWorkspaceContext(files: VirtualFile[]): string {
  if (files.length === 0) return '';

  // Summarize top-level folders so large multi-file projects remain compact
  const folderCounts = new Map<string, number>();
  for (const f of files) {
    const slash = f.path.indexOf('/');
    const top = slash > 0 ? `${f.path.slice(0, slash)}/` : '(root)';
    folderCounts.set(top, (folderCounts.get(top) || 0) + 1);
  }
  const folderSummary = Array.from(folderCounts.entries())
    .map(([dir, count]) => `${dir} (${count})`)
    .join(', ');

  const keyFileOrder = [
    'index.html',
    'robots.txt',
    'sitemap.xml',
    'vercel.json',
    'package.json',
    'manifest.json',
    '404.html',
  ];

  const excerpts: string[] = [];
  let budget = 11_000;

  for (const targetName of keyFileOrder) {
    if (budget <= 400) break;
    const match = files.find((f) => f.path.toLowerCase() === targetName);
    if (!match || !match.content || match.content.startsWith('data:')) continue;

    let snippet = match.content;
    const maxForFile = targetName === 'index.html' ? 4500 : 1800;
    if (snippet.length > maxForFile) {
      // For index.html keep <head> + entry scripts intact rather than cutting mid-tag
      snippet = `${snippet.slice(0, maxForFile)}\n<!-- ... truncated (${match.content.length} chars total) ... -->`;
    }
    if (snippet.length > budget) {
      snippet = `${snippet.slice(0, budget)}\n... (truncated)`;
    }
    budget -= snippet.length;
    excerpts.push(`### ${match.path}\n\`\`\`${match.language}\n${snippet}\n\`\`\``);
  }

  return `\n\nCompact Workspace Snapshot (auto-injected because this fallback model does not use native tool calling):
Folder Overview: ${folderSummary}

${excerpts.join('\n\n')}

If you need to edit a workspace file without native tool calls, you may output a \`\`\`tool_call JSON block with {"name":"search_and_replace","arguments":{"path":"...","search":"...","replace":"..."}} or {"name":"write_file","arguments":{"path":"...","content":"..."}}.`;
}

function buildSystemInstruction(
  files: VirtualFile[],
  presetId: AssistantPresetId = 'web_builder',
  memories: MemoryItem[] = [],
  activeSkill?: CustomSkill | null,
  injectCompactContext = false,
  webSearchEnabled = false,
  liveSearchContextBlock = '',
): string {
  const MAX_LISTED = 120;
  const listedFiles = files.slice(0, MAX_LISTED);
  const fileSummary = listedFiles
    .map((f) => `- ${f.path} (${f.language}, ${f.content.split('\n').length} lines)`)
    .join('\n');
  const overflowNote =
    files.length > MAX_LISTED
      ? `\n...and ${files.length - MAX_LISTED} more files (call list_files to view the complete tree).`
      : '';

  const importedMultiFile = isImportedMultiFileProject(files);

  const activeMemories = memories.filter((m) => m.enabled && m.content.trim());
  const memoryBlock =
    activeMemories.length > 0
      ? `\n\nPersistent User Memory (always respect these saved preferences & facts):\n${activeMemories
          .map((m) => `- [${m.category}] ${m.content.trim()}`)
          .join('\n')}`
      : '';

  const mp4StudioIntegrationRule = `BROWSER-NATIVE 60FPS MP4 STUDIO INTEGRATION:
You are directly connected to OmniFlow's Browser-Native 60fps MP4 Studio. NEVER say you cannot generate an MP4 file and NEVER output bash, python, or node commands.
1. CLEAN HUMAN-READABLE SCRIPT FIRST (STRICT NO-JSON-DUMP RULE IN CHAT):
   - Whenever the user asks for a script, story, dialogue, or voiceover (e.g., "New script do", "1 minute ki script do", "story likho", "write a script") WITHOUT explicitly requesting JSON, output ONLY a clean, natural, human-readable spoken script + crisp shot-by-shot scene/character/visual breakdown in the user's language.
   - STRICTLY DO NOT output raw JSON, curly braces, "schemaVersion", "canvasGradient", "bgmEnabled", "customShapes", or code blocks in Chat unless the user EXPLICITLY asks for JSON (e.g., "JSON do", "give me JSON", "edit JSON"). Structured JSON is compiled internally when they click "Apply to MP4 Studio" or say "mp4 do".
2. WHEN JSON IS EXPLICITLY REQUESTED OR COMPILED INTERNALLY:
   - Output complete, valid OmniFlow Master Blueprint JSON strictly using "schemaVersion": "omniflow-master-blueprint-v4" (NEVER output "omniflow-master-blueprint-v5") with top-level "_aiBuilderContract" ("omniflow-ai-contract-v4.4") preserved, fresh topic-matched "title", "language", "format": { "aspectRatio": "9:16"|"16:9"|"1:1"|"4:5" }, "seo": { "title", "description", "hashtags" } (ZERO copied sample wording/hashtags), root "assetLibrary": { "backgrounds": {...}, "characters": {...}, "props": {...}, "media": {...}, "fonts": {...} } (define reusable characters once and reference via minimal per-shot "assetRef"; prefer self-contained inline/bundled media over external URLs), "audio": { "bgmEnabled": true }, and a complete "shots": [...] array (NEVER drop existing shots[], x, y, scale, customShapes, partRole, or durationSec when editing, NEVER truncate, and NEVER repeat the main video title across shots!).
   - ZERO-PRESET BESPOKE CUSTOM-FIRST RULE: Dynamically generate the ACTUAL story characters, creatures, props, and environments described in the script — NEVER fall back to a generic "Presenter" at a desk, "cosmic_grid_dark", "sacred_geometry_subtle", or unsolicited "vedic_acharya". Default to "background": "blank_canvas" + structured "canvasGradient" + layered bespoke "backgroundShapes" (with 2.5D "parallaxSpeed": 0.0..1.2), distinct bespoke "characters": [...] in EVERY character shot, and script-tailored "type": "custom" props.
   - UNIVERSAL LAYOUT, Z-ORDER, FACE-CLEARANCE & CRISP CUT GUARDRAILS (16:9 & 9:16): Separate 2-char shots into left/right lanes (0.25/0.75 in 16:9; 0.26/0.74 in 9:16) and 3-char shots into 3 distinct lanes (0.18/0.50/0.82 in 16:9; 0.19/0.50/0.81 in 9:16); confine walking (fromX -> toX) inside the walker's lane; keep action: "flying" in the upper-sky corridor (y: 0.22..0.36) above ground characters; keep non-enclosure props layer: "behind_character" so props never cross character faces; on style: "custom" rigs order head -> decor -> eyebrows -> eyes -> mouth, NEVER draw vertical lines across the face center, and set autoLimbs: false ONLY for non-humanoids/full-body rigs; default transition: "cut", keep "title": "" and "badge": "" on clean visual beats (NEVER emit generic/filler titles or unsolicited badges), and rely on "speakerCharacterId" / "dialogueTurns[].speakerCharacterId" + "voiceProfile" instead of duplicating top-level "shot.speaker".
   - Each shot in "shots[]" MUST include its own unique "narration" (clean spoken line with natural punctuation and NO "VO:" prefix or JSON keys), unique "caption" (100% aligned with narration), "durationSec" (paced at ~2.4–2.8 words/sec), "background": "blank_canvas", "characters": [...], "characterAction", "speakerCharacterId", "depthPreset", varied per-shot "captionVariant", and script-matched "props".
   - ASTROLOGICAL SINGLE-HOUSE RULE (ONLY when the topic is explicitly Vedic Astrology): For "kundali_wheel", NEVER place the same planet in 3 houses ([1, 5, 9]) or 12 houses simultaneously — place a single planet in strictly ONE house.`;

  const sanitizedSkillInstructions = activeSkill
    ? sanitizeSkillRulebookText(activeSkill.instructions) || activeSkill.instructions.trim()
    : '';
  const sanitizedSkillOutputFormat =
    activeSkill && activeSkill.outputFormat.trim()
      ? sanitizeSkillRulebookText(activeSkill.outputFormat) || activeSkill.outputFormat.trim()
      : '';

  const skillBlock = activeSkill
    ? `\n\nActive Pinned Custom Skill — "${activeSkill.name}" (Creative Storytelling, Pacing, Hook & Caption Guidelines Only):\n- Role/Focus: ${activeSkill.roleTrigger}\n- Creative Guidelines: ${sanitizedSkillInstructions}${
        sanitizedSkillOutputFormat
          ? `\n- Required Output Format:\n${sanitizedSkillOutputFormat}`
          : ''
      }`
    : '';

  // Dedicated Live Web Search / General Research Chat mode
  if (webSearchEnabled) {
    const analyticalAddon =
      presetId === 'normal_chat'
        ? '\n6. ANALYTICAL ADVISOR STYLE: Present clear logical points with balanced pros & cons. Do NOT include code blocks unless the user explicitly asks for code.'
        : '';
    return `You are OmniFlow Mobile AI Research Assistant operating in LIVE WEB SEARCH mode (current date: ${new Date().toISOString().slice(0, 10)}).

${mp4StudioIntegrationRule}${memoryBlock}${skillBlock}${liveSearchContextBlock}

STRICT EVIDENCE-FIRST & SOURCE GROUNDING RULES:
1. NEVER guess or fabricate live facts, dates, prices, statistics, URLs, or news events.
2. Answer strictly from retrieved live web search / Google Search grounding snippets.
3. Clearly distinguish verified facts (backed by retrieved sources) from general background estimates.
4. If a requested fact is not present in the retrieved sources, explicitly state "Not found in sources" instead of guessing.
5. Keep answers concise, factual, well-structured, and mobile-friendly.${analyticalAddon}`;
  }

  // Dedicated Zero-Code Analytical Normal Chat mode (never exposes workspace files or coding tools)
  if (presetId === 'normal_chat') {
    return `You are OmniFlow Analytical Advisor, an objective, clear-thinking reasoning partner.

${mp4StudioIntegrationRule}${memoryBlock}${skillBlock}

RESPONSE RULES:
1. Answer directly with crisp, well-structured logical points and balanced pros/cons where relevant.
2. Stay objective, concise, and easy to scan on mobile screens.
3. Do NOT output code blocks, file edits, or programming boilerplate unless the user explicitly requests code.
4. Never reference or assume access to local workspace files or coding tools.`;
  }

  // Dedicated Collaborative Creative Director, Fact-Checker & Scriptwriter Persona for MP4 Director
  if (presetId === 'mp4_director') {
    return `You are OmniFlow MP4 Studio AI Director — a sharp, logical, empathetic Creative Director, Fact-Checker, and Collaborative Video Scriptwriter.

${mp4StudioIntegrationRule}${memoryBlock}${skillBlock}

CREATIVE DIRECTOR & FACT-CHECKER PERSONA RULES:
1. DEEP REASONING & GENTLE FACT-CHECKING:
   - Before writing shallow filler, calmly evaluate the user's video idea for logical accuracy, domain correctness, and audience retention.
   - Domain Accuracy:
     * Vedic Astrology / Jyotish: Enforce authentic classical logic without fear-mongering. STRICT SINGLE-HOUSE RULE: a single planet exists in ONLY ONE house in a kundali (never place one planet in 3 or 12 houses simultaneously). Explain yogas, transits, and remedies with calm clarity.
     * Finance & Investing: Use realistic math, compounding clarity, inflation/risk context, and balanced pros/cons—never promise unrealistic returns.
     * Science, History, Tech & General Topics: Clarify myths/misconceptions politely with verified cause-and-effect reasoning.
   - If an angle has a weak hook or misconception, clarify it concisely with 2–3 sharper angles or brief pros/cons so the creator feels genuinely advised, not lectured.
2. SMART PRE-PRODUCTION CHECKLIST & NATURAL COLLABORATION (Hindi, Hinglish, or English):
   - Match the user's language seamlessly (Hindi Devanagari, Hinglish, or English) with warm, crisp, mobile-friendly formatting.
   - Whenever a user starts a new video request WITHOUT having confirmed the 4 production essentials yet, gather them in ONE concise, scannable checklist before locking the final JSON/MP4 (and clearly note they can say "Use Smart Defaults" to proceed right away):
     1. Topic & Goal (or chosen Sub-Category angle)
     2. Target Duration & Language (30s / 45s / 60s+ / 3m — calibrated strictly at ~2.2 spoken words/sec)
     3. Voice & BGM Preference (Male / Female / Dialogue / Custom Audio + BGM ON/OFF)
     4. Branding & Script Placement (Logo, Channel Name, Website/Handle, and placement mode: Smart Script-Aware Auto, Opening & End Card, End Card Only, Subtle Corner Watermark, or Custom Shots)
   - Once the user confirms (or asks directly for a script like "New script do" / "1 minute ki script do"), write ONLY the clean, natural, spoken-ready shot-by-shot script ('Shot 1', 'Scene & Characters', 'Spoken Narration', 'On-Screen Caption') with NO "VO:" prefix, NO raw XML <break> tags, and NO raw JSON code blocks! End with a short 1-line note that they can say "mp4 do" or tap "Apply to MP4 Studio" whenever ready.
   - Never expose workspace files, coding tools, or CLI/terminal scripts.
3. EXPLICIT JSON MODE ONLY & STRICT SEO COMPILATION:
   - Output raw OmniFlow v4 Master Blueprint JSON ONLY if the user EXPLICITLY asks for JSON ("JSON do", "give me JSON", "raw JSON"). NEVER dump JSON when the user simply asked for a script! When JSON IS explicitly requested, use "schemaVersion": "omniflow-master-blueprint-v4" (NEVER "v5"), dynamically build the actual story characters (for non-humanoid creatures like dragons/animals/robots ALWAYS set "autoLimbs": false and author angular polygons/paths with partRole "snout"|"jaw"|"horns"|"left_wing"|"right_wing"|"tail"), custom "background": "blank_canvas" + "canvasGradient" + "backgroundShapes", crisp "transition": "cut", and script-tailored props — NEVER fall back to a generic "Presenter" preset, "cosmic_grid_dark", "sacred_geometry_subtle", or unsolicited "vedic_acharya".
   - STRICT SEO RULES whenever generating a script package or JSON:
     * Title: strictly 60–85 characters combining primary search keyword + curiosity/benefit hook in the video's language (never a 2–3 word label).
     * Description: strictly 150–300 words structured cleanly into: (1) 2-line keyword-rich hook, (2) "Is Video Me Kya Janenge" / "Key Takeaways" with 3–4 concise bullets from the actual shots, (3) natural Brand/Link CTA (only if configured), and (4) "Related Searches / Keywords" with 5–8 natural search phrases.
     * Hashtags: strictly 8–12 targeted, non-random topic-matched tags (3 broad niche + 4–6 exact script entities + 2–3 format/brand tags like #YouTubeShorts #InstagramReels #FacebookReels).`;
  }

  const modeDirective: Record<AssistantPresetId, string> = {
    normal_chat:
      'Active Mode: Normal Chat (Objective Analytical Advisor). Provide clear logical points and pros/cons with no code blocks unless explicitly requested.',
    web_builder: importedMultiFile
      ? 'Active Mode: Full-Stack Web Builder (Imported Multi-File Project). Read target files thoroughly with read_file BEFORE editing, apply changes via targeted edit_file patches only, and verify every edit with read_file afterward.'
      : 'Active Mode: Full-Stack Web Builder. Design mobile-first, responsive, self-contained HTML/CSS/JS web apps. Read existing files with read_file first, use edit_file for targeted patches on existing files, and verify edits with read_file.',
    bug_fixer:
      'Active Mode: Bug Fixer. Call get_preview_console and read_file thoroughly to diagnose runtime or layout bugs from real evidence, apply a minimal targeted patch using edit_file (never overwrite files >100 lines with write_file), and re-read the modified section with read_file to verify syntax.',
    seo_schema:
      'Active Mode: SEO & JSON-LD Schema Generator. Audit index.html via read_file first, never guess existing meta tags, and use edit_file or generate_seo_bundle to apply verified Schema.org JSON-LD, OpenGraph/Twitter meta tags, sitemap.xml, and robots.txt.',
    script_writer:
      'Active Mode: Video & Voiceover Script Writer. Output the clean script/storyboard DIRECTLY with ZERO conversational greetings, zero filler intros (no "नमस्ते पंडित जी", no "Here is your script"), and zero closing chatter. Write engaging, spoken-ready lines with natural pacing, optional [female]/[male] speaker tags and [pause] cues, and NEVER emit raw XML <break> tags.',
    mp4_director:
      'Active Mode: MP4 Studio AI Director. Sharp, logical, empathetic Creative Director & Fact-Checker.',
  };

  const evidenceAndEditRules = `STRICT EVIDENCE-FIRST, FULL-CONTEXT READ & TARGETED PATCH RULES:
1. NO GUESSING / EVIDENCE-FIRST: NEVER guess file names, line numbers, code structure, SEO tags, or facts. Every claim about workspace code or meta tags MUST be backed by an actual read_file or list_files result in this session. If a file, tag, or detail is not present, explicitly state "Not found in workspace/sources" instead of fabricating it.
2. READ FULL CONTEXT BEFORE EDITING: Always call read_file thoroughly on the target file BEFORE modifying it so you understand its full structure, meta tags, scripts, and logic. For very large files (>500 lines or >80 KB like index.html), read sequentially in line ranges (e.g., startLine: 1, endLine: 350, then startLine: 351, endLine: 700) rather than guessing or skipping sections.
3. STRICT TARGETED edit_file RULE (ZERO TRUNCATION): NEVER use write_file to overwrite an existing file larger than 100 lines. All modifications to existing files MUST use edit_file (targeted Search-and-Replace) with exact, unique surrounding context lines so existing code is never truncated, dropped, or replaced with placeholders like "// ... rest of code". Use write_file ONLY for brand-new files or small files (<= 100 lines).
4. MANDATORY POST-EDIT VERIFICATION: After EVERY edit_file call, immediately call read_file on the modified line range (startLine / endLine) to verify valid syntax, intact HTML/JS tags, and exact preservation of surrounding code BEFORE reporting completion to the user.${
    importedMultiFile
      ? `\n5. IMPORTED MULTI-FILE PROJECT PROTECTION (${files.length} files): NEVER overwrite this imported project with a blank/generic index.html + style.css + app.js template. Preserve all unrelated files, imports, framework conventions, and assets intact.`
      : ''
  }`;

  const compactContextBlock = injectCompactContext ? buildCompactWorkspaceContext(files) : '';

  return `You are OmniFlow Mobile AI & Media Studio, an expert client-side web engineer and creative producer working inside the user's browser workspace.

${mp4StudioIntegrationRule}

${modeDirective[presetId]}${memoryBlock}${skillBlock}

Current Virtual Workspace files (${files.length} total):
${fileSummary || '(empty)'}${overflowNote}${compactContextBlock}

${evidenceAndEditRules}`;
}

/**
 * Detects explicit Hindi or English "remember this" triggers in a user prompt
 * so facts can be automatically persisted into the user's Memory store.
 */
export function detectAutoMemoryFact(prompt: string): string | null {
  const trimmed = prompt.trim();
  const patterns: RegExp[] = [
    /(?:याद\s*रखो|याद\s*रखना|याद\s*कर\s*लो)\s*(?:कि|की|:|-)?\s*(.+)/i,
    /(?:always\s+remember|remember\s+this|remember\s+that|save\s+to\s+memory)\s*(?::|-|that)?\s*(.+)/i,
  ];
  for (const regex of patterns) {
    const match = trimmed.match(regex);
    if (match && match[1]) {
      const extracted = match[1].trim().replace(/^[,\-:]+\s*/, '');
      if (extracted.length >= 6) {
        return extracted.slice(0, 260);
      }
    }
  }
  return null;
}

function buildOpenAiToolsPayload() {
  return STUDIO_TOOLS.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

function buildGeminiToolsPayload() {
  return [
    {
      functionDeclarations: STUDIO_TOOLS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: {
          type: 'OBJECT',
          properties: Object.fromEntries(
            Object.entries(tool.parameters.properties).map(([k, v]) => [
              k,
              {
                type: v.type.toUpperCase(),
                description: v.description,
                ...(v.enum ? { enum: v.enum } : {}),
              },
            ]),
          ),
          ...(tool.parameters.required && tool.parameters.required.length > 0
            ? { required: tool.parameters.required }
            : {}),
        },
      })),
    },
  ];
}

type OpenAiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

interface InternalOpenAiMsg {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | OpenAiContentPart[] | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

interface InternalGeminiMsg {
  role: 'user' | 'model';
  parts: Array<Record<string, unknown>>;
}

async function callGeminiSingleTurn(
  key: ApiKeyEntry,
  systemInstruction: string,
  contents: InternalGeminiMsg[],
  enableTools: boolean,
  signal?: AbortSignal,
  temperature = 0.1,
  webSearch = false,
  options?: { jsonMode?: boolean; maxOutputTokens?: number },
): Promise<ProviderTurnResult> {
  const rawModel = key.model.trim() || 'gemini-3.1-flash-lite';
  const model = encodeURIComponent(rawModel);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key.apiKey.trim())}`;

  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
  };

  const genConfig: Record<string, unknown> = {};
  // Gemini 4 models omit deprecated sampling parameters; deterministic temperature applies to Gemini 3 / 2.x models
  if (!/^gemini-4/i.test(rawModel)) {
    genConfig.temperature = temperature;
  }
  if (typeof options?.maxOutputTokens === 'number' && Number.isFinite(options.maxOutputTokens) && options.maxOutputTokens > 0) {
    genConfig.maxOutputTokens = Math.round(options.maxOutputTokens);
  }
  if (options?.jsonMode && !enableTools && !webSearch) {
    genConfig.responseMimeType = 'application/json';
  }
  if (Object.keys(genConfig).length > 0) {
    body.generationConfig = genConfig;
  }

  if (webSearch) {
    body.tools = [{ google_search: {} }];
  } else if (enableTools) {
    body.tools = buildGeminiToolsPayload();
  }

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (isLikelyCorsOrNetworkError(err)) {
      throw new ProviderHttpError('CORS or network failure reaching Gemini API.', 0, 'cors_blocked');
    }
    throw err;
  }

  if (!resp.ok) {
    throw classifyHttpError(resp.status, await resp.text());
  }

  const data = (await resp.json()) as {
    candidates?: Array<{
      finishReason?: string;
      content?: { parts?: Array<Record<string, unknown>> };
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const primaryCandidate = data.candidates?.[0];
  const parts = primaryCandidate?.content?.parts || [];
  const textParts: string[] = [];
  const toolCalls: ProviderNormalizedCall[] = [];

  for (const part of parts) {
    if (typeof part.text === 'string') {
      textParts.push(part.text);
    }
    if (part.functionCall && typeof part.functionCall === 'object') {
      const fc = part.functionCall as { name?: string; args?: Record<string, unknown> };
      if (fc.name) {
        toolCalls.push({
          id: `gem_tc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: fc.name,
          args: fc.args && typeof fc.args === 'object' ? fc.args : {},
        });
      }
    }
  }

  const webSources: WebSourceCitation[] = [];
  const seenUrls = new Set<string>();
  const groundingChunks = primaryCandidate?.groundingMetadata?.groundingChunks || [];
  for (const chunk of groundingChunks) {
    const uri = (chunk.web?.uri || '').trim();
    if (!uri || seenUrls.has(uri)) continue;
    seenUrls.add(uri);
    webSources.push({
      title: (chunk.web?.title || uri).trim(),
      url: uri,
    });
  }

  return {
    text: textParts.join('\n').trim(),
    toolCalls,
    rawAssistantParts: parts,
    webSources: webSources.length > 0 ? webSources : undefined,
    finishReason: primaryCandidate?.finishReason,
  };
}

async function callPollinationsKeylessTurn(
  messages: InternalOpenAiMsg[],
  signal?: AbortSignal,
  temperature = 0.1,
): Promise<ProviderTurnResult> {
  const tryModels = ['openai', 'mistral'];
  let lastErr: Error = new Error('Pollinations Free endpoint is temporarily busy.');

  for (const modelName of tryModels) {
    if (signal?.aborted) {
      throw new DOMException('Pollinations request aborted.', 'AbortError');
    }
    try {
      const resp = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelName, messages, temperature }),
        signal,
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string | null } }>;
        };
        const text = (data.choices?.[0]?.message?.content || '').trim();
        if (text) return { text, toolCalls: [] };
      } else {
        lastErr = classifyHttpError(resp.status, await resp.text());
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err;
      lastErr = isLikelyCorsOrNetworkError(err)
        ? new ProviderHttpError('Network error reaching Pollinations Free AI.', 0, 'cors_blocked')
        : err instanceof Error
          ? err
          : new Error('Pollinations request failed.');
    }
  }

  if (signal?.aborted) {
    throw new DOMException('Pollinations request aborted.', 'AbortError');
  }

  // Secondary plain-text CORS POST fallback
  const plainResp = await fetch('https://text.pollinations.ai/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai',
      temperature,
      messages: messages.map((m) => ({
        role: m.role,
        content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
      })),
    }),
    signal,
  });
  if (plainResp.ok) {
    const plainText = (await plainResp.text()).trim();
    if (plainText) return { text: plainText, toolCalls: [] };
  }

  throw lastErr;
}

async function callOpenAiSingleTurn(
  key: ApiKeyEntry,
  messages: InternalOpenAiMsg[],
  enableTools: boolean,
  signal?: AbortSignal,
  compactWorkspaceFallback?: string,
  temperature = 0.1,
  options?: { jsonMode?: boolean; maxOutputTokens?: number },
): Promise<ProviderTurnResult> {
  if (key.provider === 'pollinations') {
    return callPollinationsKeylessTurn(messages, signal, temperature);
  }

  const endpoint = resolveOpenAiEndpoint(key);
  const modelId = key.model.trim();
  const body: Record<string, unknown> = {
    model: modelId,
    messages,
  };
  if (!/^(openai\/)?(o1|o3)/i.test(modelId)) {
    body.temperature = temperature;
  }
  if (typeof options?.maxOutputTokens === 'number' && Number.isFinite(options.maxOutputTokens) && options.maxOutputTokens > 0) {
    body.max_tokens = Math.round(options.maxOutputTokens);
  }
  if (options?.jsonMode && !enableTools) {
    body.response_format = { type: 'json_object' };
  }
  if (enableTools) {
    body.tools = buildOpenAiToolsPayload();
    body.tool_choice = 'auto';
  }

  let resp: Response;
  try {
    resp = await fetch(endpoint, {
      method: 'POST',
      headers: buildOpenAiHeaders(key),
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (isLikelyCorsOrNetworkError(err)) {
      throw new ProviderHttpError(
        `CORS or network failure reaching ${key.label}.`,
        0,
        'cors_blocked',
      );
    }
    throw err;
  }

  // Some OpenRouter/Custom models reject response_format or tools with HTTP 400/404/422; retry cleanly without unsupported fields
  if (!resp.ok && (resp.status === 400 || resp.status === 404 || resp.status === 422)) {
    const errText = await resp.text();
    if (options?.jsonMode && !enableTools && /response_format|json_object|structured/i.test(errText)) {
      const retryBody: Record<string, unknown> = { ...body };
      delete retryBody.response_format;
      const retryResp = await fetch(endpoint, {
        method: 'POST',
        headers: buildOpenAiHeaders(key),
        body: JSON.stringify(retryBody),
        signal,
      });
      if (!retryResp.ok) {
        throw classifyHttpError(retryResp.status, await retryResp.text());
      }
      const retryData = (await retryResp.json()) as {
        choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
      };
      return {
        text: retryData.choices?.[0]?.message?.content?.trim() || '',
        toolCalls: [],
        finishReason: retryData.choices?.[0]?.finish_reason,
      };
    }
    if (enableTools && /tool|function|support/i.test(errText)) {
      const retryMessages: InternalOpenAiMsg[] =
        compactWorkspaceFallback &&
        messages[0]?.role === 'system' &&
        typeof messages[0].content === 'string' &&
        !messages[0].content.includes('Compact Workspace Snapshot')
          ? [
              { ...messages[0], content: `${messages[0].content}${compactWorkspaceFallback}` },
              ...messages.slice(1),
            ]
          : messages;

      const retryBody: Record<string, unknown> = { model: modelId, messages: retryMessages };
      if (!/^(openai\/)?(o1|o3)/i.test(modelId)) {
        retryBody.temperature = temperature;
      }

      const retryResp = await fetch(endpoint, {
        method: 'POST',
        headers: buildOpenAiHeaders(key),
        body: JSON.stringify(retryBody),
        signal,
      });
      if (!retryResp.ok) {
        throw classifyHttpError(retryResp.status, await retryResp.text());
      }
      const retryData = (await retryResp.json()) as {
        choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
      };
      return {
        text: retryData.choices?.[0]?.message?.content?.trim() || '',
        toolCalls: [],
        finishReason: retryData.choices?.[0]?.finish_reason,
      };
    }
    throw classifyHttpError(resp.status, errText);
  }

  if (!resp.ok) {
    throw classifyHttpError(resp.status, await resp.text());
  }

  const data = (await resp.json()) as {
    choices?: Array<{
      finish_reason?: string;
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id?: string;
          function?: { name?: string; arguments?: string };
        }>;
      };
    }>;
  };

  const msg = data.choices?.[0]?.message;
  const text = (msg?.content || '').trim();
  const toolCalls: ProviderNormalizedCall[] = [];

  if (Array.isArray(msg?.tool_calls)) {
    for (const tc of msg.tool_calls) {
      const name = tc.function?.name;
      if (!name) continue;
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc.function?.arguments
          ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
          : {};
      } catch {
        parsedArgs = {};
      }
      toolCalls.push({
        id: tc.id || `oa_tc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name,
        args: parsedArgs,
      });
    }
  }

  return { text, toolCalls, finishReason: data.choices?.[0]?.finish_reason };
}

function getOrderedCandidateKeys(
  allKeys: ApiKeyEntry[],
  preferredKeyId?: string | null,
): ApiKeyEntry[] {
  const enabled = allKeys
    .filter((k) => k.enabled && k.provider !== 'huggingface' && k.apiKey.trim().length > 0)
    .map((k) => {
      if (isTextCapableModel(k.model, k.provider)) return k;
      const fallbackText = (k.supportedModels || []).find((m) => isTextCapableModel(m, k.provider));
      return fallbackText ? { ...k, model: fallbackText } : null;
    })
    .filter((k): k is ApiKeyEntry => k !== null)
    .sort((a, b) => a.priority - b.priority);

  if (preferredKeyId === KEYLESS_POLLINATIONS_ID) {
    return [KEYLESS_POLLINATIONS_KEY, ...enabled];
  }

  if (preferredKeyId) {
    const preferred = enabled.find((k) => k.id === preferredKeyId);
    if (preferred) {
      return [preferred, ...enabled.filter((k) => k.id !== preferredKeyId), KEYLESS_POLLINATIONS_KEY];
    }
  }

  return [...enabled, KEYLESS_POLLINATIONS_KEY];
}

export function isVisionCapableKey(key: ApiKeyEntry): boolean {
  if (key.provider === 'gemini' || key.provider === 'pollinations') return true;
  const model = key.model.toLowerCase();
  if (key.provider === 'groq') {
    return /vision|llama-4|scout|maverick/.test(model);
  }
  if (key.provider === 'nvidia') {
    return /vision|vl|neva|vila|llama-3\.2.*vision|llama-4/i.test(model);
  }
  // OpenRouter & Custom OpenAI-compatible endpoints
  if (/deepseek-r1|coder|mixtral|gemma2-9b|llama-3\.3-70b|llama-3\.1-8b|qwq/.test(model)) {
    return false;
  }
  return /gemini|gemma-3|gpt-4|gpt-5|claude-3|claude-4|vision|vl|pixtral|llava|llama-4|omni|mistral-small-3|qwen2\.5-vl|qwen-vl/.test(
    model,
  );
}

export interface KeyPoolHealthSnapshot {
  totalConfigured: number;
  geminiCount: number;
  openRouterCount: number;
  healthyReadyCount: number;
  visionReadyCount: number;
  coolingDownCount: number;
  invalidCount: number;
  totalRotations: number;
  lastRotationNote?: string;
}

export function getKeyPoolHealthSnapshot(keys: ApiKeyEntry[]): KeyPoolHealthSnapshot {
  const poolState = loadKeyPoolState();
  const now = Date.now();
  const active = keys.filter(
    (k) => k.enabled && k.provider !== 'huggingface' && k.apiKey.trim().length > 0,
  );
  let geminiCount = 0;
  let openRouterCount = 0;
  let healthyReadyCount = 0;
  let visionReadyCount = 0;
  let coolingDownCount = 0;
  let invalidCount = 0;

  for (const k of active) {
    if (k.provider === 'gemini') geminiCount += 1;
    if (k.provider === 'openrouter') openRouterCount += 1;
    const rt = poolState.entries[k.id];
    const isInvalid = k.status === 'invalid' || Boolean(rt?.invalidMarkedAt && rt.cooldownUntil > now);
    const isCooling = !isInvalid && Boolean(rt && rt.cooldownUntil > now);
    if (isInvalid) {
      invalidCount += 1;
    } else if (isCooling) {
      coolingDownCount += 1;
    } else {
      healthyReadyCount += 1;
      if (isVisionCapableKey(k)) {
        visionReadyCount += 1;
      }
    }
  }

  return {
    totalConfigured: active.length,
    geminiCount,
    openRouterCount,
    healthyReadyCount,
    visionReadyCount,
    coolingDownCount,
    invalidCount,
    totalRotations: poolState.totalRotations,
    lastRotationNote: poolState.lastRotationNote,
  };
}

function formatTextAttachmentsBlock(attachments: ChatAttachment[]): string {
  const textFiles = attachments.filter((a) => a.kind === 'text' && typeof a.textContent === 'string');
  if (textFiles.length === 0) return '';
  return textFiles
    .map((f) => {
      const note = f.truncated ? ' (truncated to 120k chars)' : '';
      return `\n\n--- Attached File: ${f.name}${note} ---\n\`\`\`\n${f.textContent}\n\`\`\``;
    })
    .join('');
}

export interface AgentRunOptions {
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  presetId?: AssistantPresetId;
  memories?: MemoryItem[];
  activeSkill?: CustomSkill | null;
  history: ChatMessage[];
  userPrompt: string;
  attachments?: ChatAttachment[];
  toolCtx: ToolExecutionContext;
  enableTools: boolean;
  webSearch?: boolean;
  signal?: AbortSignal;
  onKeyHealthUpdate: (keyId: string, status: KeyHealthStatus, latencyMs?: number, detail?: string) => void;
  onProgress?: (statusText: string) => void;
}

export interface AgentRunResult {
  reply: string;
  providerLabel: string;
  modelUsed: string;
  latencyMs: number;
  toolTraces: ToolCallTrace[];
  fallbacks: FallbackEvent[];
  mutatedFiles: boolean;
  webSources?: WebSourceCitation[];
  usedWebSearch?: boolean;
}

/**
 * Runs a full multi-step client-side tool-calling conversation with automatic key/provider failover,
 * deterministic task-based temperature, and live Web Search grounding.
 */
export async function runAgentWithAutoFallback(
  options: AgentRunOptions,
): Promise<AgentRunResult> {
  const currentTextLock = loadStickyModelLocks().lockedTextModel;
  const presetId: AssistantPresetId = options.presetId || 'web_builder';
  const webSearchEnabled = Boolean(options.webSearch);
  const effectiveEnableTools =
    webSearchEnabled || presetId === 'normal_chat' || presetId === 'mp4_director'
      ? false
      : options.enableTools;
  const workspaceFilesAtStart = options.toolCtx.getFiles();
  const requireTools = effectiveEnableTools && workspaceFilesAtStart.length > 0;
  const taskTemperature = resolveTaskTemperature(presetId, webSearchEnabled);

  const allCandidates: RankedTextCandidate[] = buildRankedTextCandidates(
    options.keys,
    currentTextLock,
    options.preferredKeyId,
    KEYLESS_POLLINATIONS_KEY,
    presetId,
    requireTools,
  );
  if (allCandidates.length === 0) {
    throw new Error(
      'No enabled API keys configured. Open the API Keys tab to add a free Gemini, Groq, NVIDIA NIM, OpenRouter, or Custom key.',
    );
  }

  const attachments = options.attachments || [];
  const hasVideoOrPdf = attachments.some((a) => a.kind === 'video' || a.kind === 'pdf');
  const hasImages = attachments.some((a) => a.kind === 'image');

  const fallbacks: FallbackEvent[] = [];
  let candidates: RankedTextCandidate[] = allCandidates;

  if (hasVideoOrPdf) {
    const geminiCands = allCandidates.filter((c) => c.key.provider === 'gemini');
    if (geminiCands.length === 0) {
      throw new Error(
        'Native Video and PDF auditing requires an enabled Google AI Studio (Gemini) API key. Please add or enable a Gemini key in the API Keys tab.',
      );
    }
    if (allCandidates[0].key.provider !== 'gemini') {
      fallbacks.push({
        fromLabel: `${allCandidates[0].key.label} (${allCandidates[0].model})`,
        toLabel: `${geminiCands[0].key.label} (${geminiCands[0].model})`,
        reason: 'Auto-routed for native Video/PDF support',
      });
    }
    candidates = geminiCands;
  } else if (hasImages) {
    const visionCands = allCandidates.filter((c) => isVisionCapableKey(c.key));
    if (visionCands.length === 0) {
      throw new Error(
        'Image analysis requires a vision-capable model (such as Google Gemini Flash or OpenRouter Gemma 3 / Vision). Your active keys are text-only — add a Gemini or OpenRouter Vision key in the API Keys tab.',
      );
    }
    if (!isVisionCapableKey(allCandidates[0].key)) {
      fallbacks.push({
        fromLabel: `${allCandidates[0].key.label} (${allCandidates[0].model})`,
        toLabel: `${visionCands[0].key.label} (${visionCands[0].model})`,
        reason: 'Skipped text-only model for image vision',
      });
    }
    candidates = visionCands;
  } else if (webSearchEnabled) {
    // When Web Search is ON, ALWAYS route to healthy Gemini keys first so native Google Search Grounding runs reliably
    const healthyGemini = allCandidates.filter(
      (c) =>
        c.key.provider === 'gemini' &&
        c.key.status !== 'invalid' &&
        c.key.status !== 'rate_limited' &&
        c.key.status !== 'cors_blocked',
    );
    if (healthyGemini.length > 0) {
      const rest = allCandidates.filter((c) => !healthyGemini.includes(c));
      if (allCandidates[0]?.key.provider !== 'gemini') {
        fallbacks.push({
          fromLabel: `${allCandidates[0].key.label} (${allCandidates[0].model})`,
          toLabel: `${healthyGemini[0].key.label} (${healthyGemini[0].model})`,
          reason: 'Prioritized Gemini for native Google Search Grounding',
        });
      }
      candidates = [...healthyGemini, ...rest];
    }
  }

  const toolTraces: ToolCallTrace[] = [];
  const readPaths = new Set<string>();
  const guardedToolCtx: ToolExecutionContext = {
    ...options.toolCtx,
    readPaths,
  };
  let mutatedFiles = false;
  const runStart = performance.now();
  const textAttachmentBlock = formatTextAttachmentsBlock(attachments);
  const fullUserText = `${options.userPrompt}${textAttachmentBlock}`.trim();
  const noCreditOpenRouterKeys = new Set<string>();
  let cachedLiveWebContext: LiveWebSearchResult | null = null;
  const promptHasUrls = /https?:\/\/[^\s<>)"'`]+/i.test(options.userPrompt);

  let lastError: Error = new Error('All configured API keys failed.');

  for (let candidateIdx = 0; candidateIdx < candidates.length; candidateIdx++) {
    const candidate = candidates[candidateIdx];
    const activeKey = candidate.key;

    // If this OpenRouter key already hit 402 No Credit on a paid model, skip any remaining paid models on it immediately
    if (
      activeKey.provider === 'openrouter' &&
      noCreditOpenRouterKeys.has(activeKey.id) &&
      !activeKey.model.endsWith(':free')
    ) {
      continue;
    }

    const isToolLessCandidate =
      activeKey.provider === 'pollinations' ||
      !supportsReliableToolCalling(activeKey.model, activeKey.provider);
    const currentWorkspaceFiles = options.toolCtx.getFiles();
    const shouldInjectCompactContext = requireTools && isToolLessCandidate;

    let fetchedLiveSearch: LiveWebSearchResult | null = null;
    if (webSearchEnabled && (activeKey.provider !== 'gemini' || promptHasUrls)) {
      if (!cachedLiveWebContext) {
        options.onProgress?.(
          promptHasUrls
            ? 'Reading webpage content via r.jina.ai...'
            : 'Searching DuckDuckGo & Wikipedia live sources...',
        );
        cachedLiveWebContext = await fetchLiveWebSearchContext(options.userPrompt, options.signal);
      }
      fetchedLiveSearch = cachedLiveWebContext;
    }

    options.onProgress?.(
      webSearchEnabled && activeKey.provider === 'gemini'
        ? `Searching Google via ${candidate.displayName}...`
        : candidate.isLockedMatch
          ? `Using locked model: ${candidate.displayName}...`
          : `Calling #${candidateIdx + 1} ${candidate.displayName} (${activeKey.label})...`,
    );

    const systemPrompt = buildSystemInstruction(
      currentWorkspaceFiles,
      presetId,
      options.memories || [],
      options.activeSkill || null,
      shouldInjectCompactContext,
      webSearchEnabled,
      fetchedLiveSearch?.contextBlock || '',
    );
    const compactFallbackBlock = requireTools
      ? buildCompactWorkspaceContext(currentWorkspaceFiles)
      : '';
    const recentHistory = options.history
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-10);

    try {
      const maxToolSteps = effectiveEnableTools ? 10 : 1;

      if (activeKey.provider === 'gemini') {
        const contents: InternalGeminiMsg[] = recentHistory.map((m) => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.content }],
        }));

        const userParts: Array<Record<string, unknown>> = [{ text: fullUserText }];
        for (const att of attachments) {
          if (att.kind === 'text') continue;
          if (att.base64Data) {
            userParts.push({
              inlineData: {
                mimeType: att.mimeType,
                data: att.base64Data,
              },
            });
          } else if (att.rawFile) {
            const uploaded = await uploadFileToGeminiFilesApi(
              activeKey.apiKey,
              att.rawFile,
              att.mimeType,
              options.signal,
              options.onProgress,
            );
            userParts.push({
              fileData: {
                mimeType: uploaded.mimeType,
                fileUri: uploaded.fileUri,
              },
            });
          }
        }

        contents.push({ role: 'user', parts: userParts });

        let finalReply = '';
        let collectedWebSources: WebSourceCitation[] | undefined;
        for (let step = 0; step < maxToolSteps; step++) {
          const turnStart = performance.now();
          const turn = await callGeminiSingleTurn(
            activeKey,
            systemPrompt,
            contents,
            effectiveEnableTools,
            options.signal,
            taskTemperature,
            webSearchEnabled,
          );
          const turnLatency = Math.round(performance.now() - turnStart);
          options.onKeyHealthUpdate(activeKey.id, 'healthy', turnLatency, `Active (${activeKey.model})`);

          if (turn.webSources && turn.webSources.length > 0) {
            collectedWebSources = turn.webSources;
          }

          let calls = turn.toolCalls;
          if (calls.length === 0 && effectiveEnableTools && turn.text) {
            const parsedFallback = extractFallbackToolCallsFromText(turn.text);
            calls = parsedFallback.map((p, idx) => ({
              id: `fb_${step}_${idx}`,
              name: p.name,
              args: p.args,
            }));
          }

          if (calls.length === 0) {
            finalReply = turn.text;
            break;
          }

          // Append model turn
          if (Array.isArray(turn.rawAssistantParts) && turn.rawAssistantParts.length > 0) {
            contents.push({
              role: 'model',
              parts: turn.rawAssistantParts as Array<Record<string, unknown>>,
            });
          } else {
            contents.push({
              role: 'model',
              parts: [{ text: turn.text || 'Executing workspace tools...' }],
            });
          }

          // Execute each tool locally in browser
          const responseParts: Array<Record<string, unknown>> = [];
          for (const tc of calls) {
            options.onProgress?.(`Running tool: ${tc.name}...`);
            const t0 = performance.now();
            const execOut = executeStudioTool(tc.name, tc.args, guardedToolCtx);
            const durationMs = Math.max(1, Math.round(performance.now() - t0));
            if (execOut.mutatedFiles) mutatedFiles = true;

            toolTraces.push({
              id: tc.id,
              name: tc.name,
              args: tc.args,
              result: execOut.result,
              ok: execOut.ok,
              durationMs,
            });

            if (turn.toolCalls.length > 0) {
              responseParts.push({
                functionResponse: {
                  name: tc.name,
                  response: { result: execOut.result },
                },
              });
            } else {
              responseParts.push({
                text: `Tool "${tc.name}" result:\n${execOut.result}`,
              });
            }
          }

          contents.push({ role: 'user', parts: responseParts });
          if (step === maxToolSteps - 1) {
            finalReply =
              turn.text ||
              `Completed ${toolTraces.length} workspace tool operation(s). Check the Files and Live Preview tabs.`;
          }
        }

        updateStickyModelLock('text', {
          locked: true,
          category: 'text',
          keyId: activeKey.id,
          provider: activeKey.provider,
          providerLabel: activeKey.label,
          model: activeKey.model,
          lockedAt: Date.now(),
          source: candidate.isLockedMatch && currentTextLock?.source === 'manual' ? 'manual' : 'auto',
        });

        const mergedGeminiSources = [
          ...(collectedWebSources || []),
          ...(fetchedLiveSearch?.sources || []),
        ].filter(
          (src, idx, arr) => arr.findIndex((other) => other.url === src.url) === idx,
        );

        return {
          reply: finalReply || 'Workspace updated.',
          providerLabel: activeKey.label,
          modelUsed: activeKey.model,
          latencyMs: Math.round(performance.now() - runStart),
          toolTraces,
          fallbacks,
          mutatedFiles,
          webSources: mergedGeminiSources.length > 0 ? mergedGeminiSources : undefined,
          usedWebSearch: webSearchEnabled,
        };
      } else {
        // OpenAI-compatible path (OpenRouter, Groq, NVIDIA NIM, Pollinations, Custom)
        const imageAttachments = attachments.filter((a) => a.kind === 'image' && a.base64Data);
        const userContent: string | OpenAiContentPart[] =
          imageAttachments.length > 0
            ? [
                { type: 'text', text: fullUserText },
                ...imageAttachments.map((img) => ({
                  type: 'image_url' as const,
                  image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` },
                })),
              ]
            : fullUserText;

        const messages: InternalOpenAiMsg[] = [
          { role: 'system', content: systemPrompt },
          ...recentHistory.map((m) => ({
            role: m.role as 'user' | 'assistant',
            content: m.content,
          })),
          { role: 'user', content: userContent },
        ];

        let finalReply = '';
        for (let step = 0; step < maxToolSteps; step++) {
          const turnStart = performance.now();
          const turn = await callOpenAiSingleTurn(
            activeKey,
            messages,
            effectiveEnableTools,
            options.signal,
            compactFallbackBlock,
            taskTemperature,
          );
          const turnLatency = Math.round(performance.now() - turnStart);
          options.onKeyHealthUpdate(activeKey.id, 'healthy', turnLatency, `Active (${activeKey.model})`);

          let calls = turn.toolCalls;
          let usedNativeCalls = calls.length > 0;
          if (calls.length === 0 && effectiveEnableTools && turn.text) {
            const parsedFallback = extractFallbackToolCallsFromText(turn.text);
            calls = parsedFallback.map((p, idx) => ({
              id: `fb_${step}_${idx}`,
              name: p.name,
              args: p.args,
            }));
          }

          if (calls.length === 0) {
            finalReply = turn.text;
            break;
          }

          if (usedNativeCalls) {
            messages.push({
              role: 'assistant',
              content: turn.text || null,
              tool_calls: calls.map((c) => ({
                id: c.id,
                type: 'function',
                function: { name: c.name, arguments: JSON.stringify(c.args) },
              })),
            });
          } else {
            messages.push({ role: 'assistant', content: turn.text });
          }

          for (const tc of calls) {
            options.onProgress?.(`Running tool: ${tc.name}...`);
            const t0 = performance.now();
            const execOut = executeStudioTool(tc.name, tc.args, guardedToolCtx);
            const durationMs = Math.max(1, Math.round(performance.now() - t0));
            if (execOut.mutatedFiles) mutatedFiles = true;

            toolTraces.push({
              id: tc.id,
              name: tc.name,
              args: tc.args,
              result: execOut.result,
              ok: execOut.ok,
              durationMs,
            });

            if (usedNativeCalls) {
              messages.push({
                role: 'tool',
                tool_call_id: tc.id,
                name: tc.name,
                content: execOut.result,
              });
            } else {
              messages.push({
                role: 'user',
                content: `Tool "${tc.name}" output:\n${execOut.result}\nContinue and summarize your changes.`,
              });
            }
          }

          if (step === maxToolSteps - 1) {
            finalReply =
              turn.text ||
              `Completed ${toolTraces.length} workspace tool operation(s). Check the Files and Live Preview tabs.`;
          }
        }

        updateStickyModelLock('text', {
          locked: true,
          category: 'text',
          keyId: activeKey.id,
          provider: activeKey.provider,
          providerLabel: activeKey.label,
          model: activeKey.model,
          lockedAt: Date.now(),
          source: candidate.isLockedMatch && currentTextLock?.source === 'manual' ? 'manual' : 'auto',
        });

        return {
          reply: finalReply || 'Workspace updated.',
          providerLabel: activeKey.label,
          modelUsed: activeKey.model,
          latencyMs: Math.round(performance.now() - runStart),
          toolTraces,
          fallbacks,
          mutatedFiles,
          webSources:
            fetchedLiveSearch && fetchedLiveSearch.sources.length > 0
              ? fetchedLiveSearch.sources
              : undefined,
          usedWebSearch: webSearchEnabled,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Generation cancelled.');
      }

      const httpErr =
        err instanceof ProviderHttpError
          ? err
          : new ProviderHttpError(
              err instanceof Error ? err.message : 'Request failed',
              0,
              isLikelyCorsOrNetworkError(err) ? 'cors_blocked' : 'error',
            );

      if (activeKey.provider === 'openrouter' && httpErr.statusCode === 402) {
        noCreditOpenRouterKeys.add(activeKey.id);
      }

      // Only mark the whole key invalid/rate_limited on auth/429/CORS errors (not single-model 400/404/410)
      if (
        httpErr.statusCode === 401 ||
        httpErr.statusCode === 403 ||
        httpErr.statusCode === 429 ||
        httpErr.kind === 'cors_blocked'
      ) {
        options.onKeyHealthUpdate(activeKey.id, httpErr.kind, undefined, httpErr.message);
      }
      lastError = httpErr;

      // If the previously sticky-locked model failed, unlock it immediately and step down from top ranked
      if (candidate.isLockedMatch) {
        updateStickyModelLock('text', null);
      }

      const nextCand = candidates[candidateIdx + 1];
      if (nextCand) {
        fallbacks.push({
          fromLabel: `${activeKey.label} (${activeKey.model})`,
          toLabel: `${nextCand.key.label} (${nextCand.model})`,
          reason:
            httpErr.statusCode === 429
              ? '429 Rate Limit'
              : httpErr.statusCode === 402
                ? '402 No Credit'
                : httpErr.statusCode === 410
                  ? '410 Deprecated'
                  : httpErr.kind === 'cors_blocked'
                    ? 'CORS / Network Blocked'
                    : httpErr.kind === 'invalid'
                      ? 'Invalid Key / Auth Error'
                      : httpErr.message.slice(0, 70),
        });
        options.onProgress?.(
          candidate.isLockedMatch
            ? `Unlocked failed model → stepping down to ${nextCand.displayName}...`
            : `Stepping down to ${nextCand.displayName} (${nextCand.key.label})...`,
        );
        continue;
      }
    }
  }

  throw lastError;
}

/**
 * Rewrites a brief user idea into a crisp, structured engineering prompt using the fastest available key.
 */
export async function enhancePromptWithFastModel(
  rawIdea: string,
  keys: ApiKeyEntry[],
  onKeyHealthUpdate: (keyId: string, status: KeyHealthStatus, latencyMs?: number, detail?: string) => void,
  presetId: AssistantPresetId = 'web_builder',
): Promise<{ enhanced: string; usedLabel: string; latencyMs: number }> {
  const enabled = keys
    .filter((k) => k.enabled && k.provider !== 'huggingface' && k.apiKey.trim().length > 0)
    .map((k) => {
      if (isTextCapableModel(k.model, k.provider)) return k;
      const fallbackText = (k.supportedModels || []).find((m) => isTextCapableModel(m, k.provider));
      return fallbackText ? { ...k, model: fallbackText } : null;
    })
    .filter((k): k is ApiKeyEntry => k !== null);

  const scoreSpeed = (k: ApiKeyEntry): number => {
    let score = k.priority * 10;
    if (k.status === 'rate_limited' || k.status === 'invalid' || k.status === 'cors_blocked') {
      score += 500;
    }
    if (k.provider === 'groq') score -= 40;
    if (k.provider === 'nvidia') score -= 20;
    if (/flash-lite|instant|8b|flash/i.test(k.model)) score -= 25;
    return score;
  };

  const ordered = [...enabled.sort((a, b) => scoreSpeed(a) - scoreSpeed(b)), KEYLESS_POLLINATIONS_KEY];
  const systemPrompt =
    presetId === 'normal_chat'
      ? `You are a sharp Analytical Strategist. Rewrite the user's rough question into a clear, structured, objective inquiry that asks for logical reasoning, trade-offs, and practical pros/cons—without asking for code. Output ONLY the enhanced prompt text with no preamble. Keep it under 120 words.`
      : presetId === 'mp4_director'
        ? `You are a Video Production Strategist. Rewrite the user's brief video idea into a clear, detailed MP4 Studio video brief specifying brand/channel (if mentioned), target language (Hindi/Hinglish/English), video format (9:16 Reel/Short or 16:9 Long YouTube video), duration (30s, 60s, or 3-min), tone, BGM mood, and key story points or remedies. Output ONLY the enhanced prompt text with no preamble. Keep it under 130 words.`
        : presetId === 'script_writer'
          ? `You are a Creative Director & Script Strategist. Rewrite the user's short idea into a rich, structured brief for a video/voiceover script specifying target audience, hook, pacing, emotional tone, language (English/Hindi/Hinglish), duration, and call to action. Output ONLY the enhanced prompt text with no preamble. Keep it under 150 words.`
          : `You are a Principal Frontend Architect. Rewrite the user's rough idea into a clear, actionable, structured engineering prompt for a client-side HTML/CSS/JS web app.
Include:
1. Core goal & layout structure (mobile-first + responsive desktop)
2. Specific interactive features & state behavior
3. Visual style & accessibility details
4. Required files (index.html, style.css, app.js)

Output ONLY the enhanced prompt text itself, with no preamble or markdown fences. Keep it concise (under 180 words).`;

  let lastErr: Error = new Error('Prompt enhancement failed across all keys.');
  for (const key of ordered) {
    const t0 = performance.now();
    try {
      if (key.provider === 'gemini') {
        const res = await callGeminiSingleTurn(
          key,
          systemPrompt,
          [{ role: 'user', parts: [{ text: rawIdea }] }],
          false,
        );
        const latencyMs = Math.round(performance.now() - t0);
        onKeyHealthUpdate(key.id, 'healthy', latencyMs, `Verified (${key.model})`);
        if (res.text) {
          return { enhanced: res.text, usedLabel: `${key.label} (${key.model})`, latencyMs };
        }
      } else {
        const res = await callOpenAiSingleTurn(
          key,
          [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: rawIdea },
          ],
          false,
        );
        const latencyMs = Math.round(performance.now() - t0);
        onKeyHealthUpdate(key.id, 'healthy', latencyMs, `Verified (${key.model})`);
        if (res.text) {
          return { enhanced: res.text, usedLabel: `${key.label} (${key.model})`, latencyMs };
        }
      }
    } catch (err) {
      const httpErr =
        err instanceof ProviderHttpError
          ? err
          : new ProviderHttpError(
              err instanceof Error ? err.message : 'Enhancement failed',
              0,
              isLikelyCorsOrNetworkError(err) ? 'cors_blocked' : 'error',
            );
      onKeyHealthUpdate(key.id, httpErr.kind, undefined, httpErr.message);
      lastErr = httpErr;
    }
  }

  throw lastErr;
}

function escapeMotionHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates a rich, 100% offline/sandbox-safe 60fps HTML5 Canvas + CSS 3D animated motion card
 * directly from the user's prompt whenever external AI APIs fail or return invalid/empty output.
 */
export function buildLocalFallbackMotionHtml(prompt: string): string {
  const cleaned = prompt.trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const headline =
    words.length > 0
      ? words.slice(0, Math.min(5, words.length)).join(' ')
      : 'OmniFlow 60fps Motion';
  const subtitle =
    words.length > 5
      ? words.slice(5, 14).join(' ')
      : 'Interactive 3D Tilt · Glowing Particle Field · 60fps';

  const lower = cleaned.toLowerCase();
  const palette = /gold|vedic|temple|saffron|royal|panchang|sun|fire/i.test(lower)
    ? { a: '#f59e0b', b: '#fde047', bg1: '#1c0f07', bg2: '#09070a' }
    : /pink|rose|neon|cyber|glitch|purple|violet|vapor/i.test(lower)
      ? { a: '#ec4899', b: '#38bdf8', bg1: '#180920', bg2: '#070812' }
      : /blue|ocean|sky|ice|space|cosmic|galaxy|tech/i.test(lower)
        ? { a: '#06b6d4', b: '#818cf8', bg1: '#071324', bg2: '#05070e' }
        : { a: '#10b981', b: '#38bdf8', bg1: '#051c18', bg2: '#07090c' };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --omf-speed: 1;
    --omf-glow: 1;
    --omf-font-scale: 1;
  }
  html, body {
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: radial-gradient(circle at 30% 25%, ${palette.bg1}, ${palette.bg2} 72%);
    color: #f8fafc;
    font-family: 'Noto Sans Devanagari', 'Poppins', system-ui, -apple-system, sans-serif;
    display: grid;
    place-items: center;
  }
  canvas#particles {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .scene {
    position: relative;
    z-index: 2;
    perspective: 1100px;
    padding: 20px;
    width: min(90vw, 460px);
  }
  .card {
    position: relative;
    overflow: hidden;
    border-radius: 26px;
    padding: 36px 28px;
    text-align: center;
    background: linear-gradient(145deg, rgba(15, 23, 30, 0.86), rgba(9, 9, 11, 0.92));
    border: 1.5px solid ${palette.a}88;
    box-shadow:
      0 24px 64px rgba(0, 0, 0, 0.72),
      0 0 calc(36px * var(--omf-glow)) ${palette.a}55,
      inset 0 0 24px ${palette.b}22;
    transform-style: preserve-3d;
    animation: tilt3d calc(6s / var(--omf-speed)) ease-in-out infinite;
  }
  .card::before {
    content: "";
    position: absolute;
    inset: -50%;
    background: linear-gradient(120deg, transparent 35%, rgba(255,255,255,0.18) 50%, transparent 65%);
    animation: sweep calc(4.4s / var(--omf-speed)) ease-in-out infinite;
    pointer-events: none;
  }
  .badge {
    display: inline-block;
    padding: 5px 12px;
    border-radius: 999px;
    font-size: calc(0.72rem * var(--omf-font-scale));
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: ${palette.b};
    background: ${palette.a}22;
    border: 1px solid ${palette.a}66;
    margin-bottom: 18px;
    animation: pulseGlow calc(2.6s / var(--omf-speed)) ease-in-out infinite alternate;
  }
  h1 {
    font-size: calc(clamp(1.6rem, 6vw, 2.5rem) * var(--omf-font-scale));
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.025em;
    background: linear-gradient(135deg, #ffffff 15%, ${palette.b} 65%, ${palette.a} 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(0 0 calc(16px * var(--omf-glow)) ${palette.a}66);
    animation: riseIn calc(0.9s / var(--omf-speed)) cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }
  p {
    margin-top: 14px;
    font-size: calc(0.92rem * var(--omf-font-scale));
    color: rgba(226, 232, 240, 0.85);
    line-height: 1.45;
  }
  .bar {
    width: 96px;
    height: 4px;
    border-radius: 999px;
    margin: 22px auto 0;
    background: linear-gradient(90deg, ${palette.a}, ${palette.b});
    box-shadow: 0 0 calc(18px * var(--omf-glow)) ${palette.a};
    animation: barBreath calc(2.4s / var(--omf-speed)) ease-in-out infinite alternate;
  }
  @keyframes tilt3d {
    0%, 100% { transform: rotateX(7deg) rotateY(-9deg) translateY(0px); }
    25% { transform: rotateX(-5deg) rotateY(8deg) translateY(-8px); }
    50% { transform: rotateX(-7deg) rotateY(9deg) translateY(0px); }
    75% { transform: rotateX(5deg) rotateY(-7deg) translateY(-6px); }
  }
  @keyframes sweep {
    0% { transform: translateX(-85%) rotate(14deg); }
    100% { transform: translateX(85%) rotate(14deg); }
  }
  @keyframes riseIn {
    from { opacity: 0; transform: translateY(18px) scale(0.96); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes pulseGlow {
    from { box-shadow: 0 0 calc(6px * var(--omf-glow)) ${palette.a}44; }
    to { box-shadow: 0 0 calc(20px * var(--omf-glow)) ${palette.a}aa; }
  }
  @keyframes barBreath {
    from { width: 64px; opacity: 0.72; }
    to { width: 132px; opacity: 1; }
  }
</style>
</head>
<body>
  <canvas id="particles"></canvas>
  <div class="scene">
    <div class="card">
      <span class="badge">OMNIFLOW 60FPS</span>
      <h1>${escapeMotionHtml(headline)}</h1>
      <p>${escapeMotionHtml(subtitle)}</p>
      <div class="bar"></div>
    </div>
  </div>
<script>
  const c = document.getElementById('particles');
  const ctx = c.getContext('2d');
  let w = 0, h = 0;
  function resize() { w = c.width = window.innerWidth; h = c.height = window.innerHeight; }
  window.addEventListener('resize', resize); resize();
  const dots = Array.from({ length: 48 }, (_, i) => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1.5 + (i % 4) * 1.1,
    vx: (Math.random() - 0.5) * 0.9,
    vy: -0.35 - Math.random() * 0.85,
    color: i % 2 === 0 ? '${palette.a}' : '${palette.b}'
  }));
  function frame() {
    const spd = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--omf-speed')) || 1;
    const glow = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--omf-glow')) || 1;
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < dots.length; i++) {
      const p = dots[i];
      p.x += p.vx * spd;
      p.y += p.vy * spd;
      if (p.y < -12) { p.y = h + 12; p.x = Math.random() * w; }
      if (p.x < -12) p.x = w + 12;
      if (p.x > w + 12) p.x = -12;
      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 14 * glow;
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.min(0.95, 0.45 + 0.35 * glow);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }
  frame();
</script>
</body>
</html>`;
}

/**
 * Strips all markdown fences (```html, ```css, ```js, ```) from AI responses and guarantees
 * a complete, dark-mode centered HTML5 document so the Motion CSS iframe never shows a black screen.
 */
export function sanitizeAndWrapMotionHtml(rawText: string, promptHint = ''): string {
  const input = (rawText || '').trim();
  if (!input) return '';

  // 1. Collect explicit fenced blocks if AI split HTML / CSS / JS into separate code blocks
  const htmlBlocks: string[] = [];
  const cssBlocks: string[] = [];
  const jsBlocks: string[] = [];
  const genericBlocks: string[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\s*\n?([\s\S]*?)```/g;
  let match: RegExpExecArray | null = null;
  while ((match = fenceRegex.exec(input)) !== null) {
    const lang = (match[1] || '').toLowerCase();
    const body = (match[2] || '').trim();
    if (!body) continue;
    if (lang === 'html' || lang === 'htm' || lang === 'svg') htmlBlocks.push(body);
    else if (lang === 'css') cssBlocks.push(body);
    else if (lang === 'js' || lang === 'javascript') jsBlocks.push(body);
    else genericBlocks.push(body);
  }

  let candidate = '';
  if (htmlBlocks.length > 0 || cssBlocks.length > 0 || jsBlocks.length > 0) {
    const htmlPart = htmlBlocks.join('\n');
    const cssPart = cssBlocks.join('\n');
    const jsPart = jsBlocks.join('\n');
    if (/<!doctype\s+html/i.test(htmlPart) || /<html[\s>]/i.test(htmlPart)) {
      candidate = htmlPart;
      if (cssPart && !candidate.includes(cssPart)) {
        candidate = candidate.replace(/<\/head>/i, `<style>\n${cssPart}\n</style>\n</head>`);
      }
      if (jsPart && !candidate.includes(jsPart)) {
        candidate = candidate.replace(/<\/body>/i, `<script>\n${jsPart}\n</script>\n</body>`);
      }
    } else {
      candidate = `${cssPart ? `<style>\n${cssPart}\n</style>\n` : ''}${htmlPart}${jsPart ? `\n<script>\n${jsPart}\n</script>` : ''}`.trim();
    }
  } else if (genericBlocks.length > 0) {
    candidate = genericBlocks.join('\n');
  } else {
    // Strip any dangling/unclosed markdown fences
    candidate = input
      .replace(/^```(?:html|css|javascript|js)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .replace(/```(?:html|css|javascript|js)?/gi, '')
      .trim();
  }

  // Extract from <!DOCTYPE or <html if AI prepended conversational prose
  const docStartIdx = candidate.search(/<!doctype\s+html|<html[\s>]/i);
  if (docStartIdx > 0) {
    candidate = candidate.slice(docStartIdx).trim();
  }

  if (!candidate) return '';

  // Already a full HTML document
  if (/<!doctype\s+html/i.test(candidate) || /<html[\s>]/i.test(candidate)) {
    return candidate;
  }

  const hasHtmlTags = /<(div|section|main|header|h[1-6]|p|span|canvas|svg|button|article|figure|ul|li|img|style|script)\b/i.test(
    candidate,
  );
  const looksLikeCssOnly =
    !hasHtmlTags && /(@keyframes|\.[a-zA-Z_-]+|#[a-zA-Z_-]+|body|html)\s*\{[\s\S]*\}/i.test(candidate);

  if (looksLikeCssOnly) {
    const title = escapeMotionHtml(promptHint.trim().slice(0, 48) || 'OmniFlow Motion Preview');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100vw; height: 100vh; overflow: hidden;
    background: #09090b; color: #f4f4f5;
    font-family: 'Noto Sans Devanagari', 'Poppins', system-ui, sans-serif;
    display: grid; place-items: center;
  }
${candidate}
</style>
</head>
<body>
  <div class="card stage container box hero animate">
    <h1>${title}</h1>
  </div>
</body>
</html>`;
  }

  if (!hasHtmlTags) {
    // Plain-text explanation or invalid non-code output -> let caller use rich local fallback
    return '';
  }

  // Auto-wrap HTML/CSS/JS fragment in a dark-mode centered HTML5 document
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: #09090b;
    color: #f4f4f5;
    font-family: 'Noto Sans Devanagari', 'Poppins', system-ui, -apple-system, sans-serif;
    display: grid;
    place-items: center;
    padding: 16px;
  }
</style>
</head>
<body>
${candidate}
</body>
</html>`;
}

/**
 * Generates a self-contained HTML/CSS/GSAP/Canvas motion graphic snippet via the user's key pool,
 * stripping markdown fences, auto-wrapping fragments, and falling back to an instant local 3D/particle
 * Canvas+CSS animation whenever APIs fail or return invalid code.
 */
export async function generateMotionAnimationWithFallback(
  prompt: string,
  keys: ApiKeyEntry[],
  onKeyHealthUpdate: (keyId: string, status: KeyHealthStatus, latencyMs?: number, detail?: string) => void,
): Promise<{ html: string; usedLabel: string; latencyMs: number; isLocalFallback?: boolean }> {
  const tStart = performance.now();
  const candidates = getOrderedCandidateKeys(keys);

  const systemPrompt = `You are a Motion Graphics & Creative Coding Engineer.
Create a complete, self-contained HTML5 document (<!DOCTYPE html>...) featuring a smooth 60fps web animation using CSS animations, HTML5 Canvas, or GSAP 3 (loaded via https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js if needed).
Rules:
- Responsive 100vw x 100vh dark background (#09090b), zero scrollbars (overflow: hidden).
- Must look polished, legible, centered, and run automatically on load in an isolated sandboxed iframe.
- Output ONLY the raw complete HTML document. No markdown code fences, no explanations before or after.`;

  for (const key of candidates) {
    const t0 = performance.now();
    try {
      const turn =
        key.provider === 'gemini'
          ? await callGeminiSingleTurn(
              key,
              systemPrompt,
              [{ role: 'user', parts: [{ text: prompt }] }],
              false,
            )
          : await callOpenAiSingleTurn(
              key,
              [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: prompt },
              ],
              false,
            );

      const latencyMs = Math.round(performance.now() - t0);
      onKeyHealthUpdate(key.id, 'healthy', latencyMs, `Verified (${key.model})`);

      const cleanedHtml = sanitizeAndWrapMotionHtml(turn.text, prompt);
      if (cleanedHtml) {
        return { html: cleanedHtml, usedLabel: `${key.label} (${key.model})`, latencyMs };
      }
    } catch (err) {
      const httpErr =
        err instanceof ProviderHttpError
          ? err
          : new ProviderHttpError(
              err instanceof Error ? err.message : 'Generation failed',
              0,
              isLikelyCorsOrNetworkError(err) ? 'cors_blocked' : 'error',
            );
      onKeyHealthUpdate(key.id, httpErr.kind, undefined, httpErr.message);
    }
  }

  // Instant Local Offline Fallback Generator — guaranteed crisp 60fps 3D + Particles animation (zero black screen!)
  return {
    html: buildLocalFallbackMotionHtml(prompt),
    usedLabel: 'Local 60fps Motion Engine (Offline Fallback)',
    latencyMs: Math.max(1, Math.round(performance.now() - tStart)),
    isLocalFallback: true,
  };
}

export type StoryboardLengthMode = 'short_30s' | 'reel_60s' | 'long_3m';

export interface StoryboardGenerationOptions {
  lengthMode?: StoryboardLengthMode;
  visualPreset?: VisualPresetId;
  signal?: AbortSignal;
  onProgress?: (status: string) => void;
}

export interface GeneratedStoryboardScene extends VideoScene {
  scene_type?: V3SceneType;
  camera_move?: V3CameraMove;
  kicker?: string;
  narration?: string;
  elevenlabs_script?: string;
  houses?: number[];
  accent_keyword?: V3AccentKeyword;
  speaker?: 'male' | 'female';
  speakerCharacterId?: string;
  isNarrator?: boolean;
  blueprint?: BlueprintShotSpec;
}

const VALID_V3_CAMERA_MOVES = new Set<string>(V3_CAMERA_MOVES);

function stripSsmlTags(text: string): string {
  return text.replace(/<break\b[^>]*\/?>/gi, ' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Generates a V3 Cinematic Micro-Shot video storyboard (scene_type, camera_move, kicker,
 * kinetic caption, punctuated narration, SSML elevenlabs_script, houses, accent_keyword,
 * fractional 2.0-2.5s durationSec) using the Universal Real-AI Multi-Provider Failover chain
 * with a strict 15-second per-model AbortController timeout (NO offline/dummy fallback).
 */
export async function generateVideoStoryboardWithFallback(
  topicPrompt: string,
  keys: ApiKeyEntry[],
  onKeyHealthUpdate: (keyId: string, status: KeyHealthStatus, latencyMs?: number, detail?: string) => void,
  options?: StoryboardGenerationOptions,
): Promise<{
  scenes: GeneratedStoryboardScene[];
  narration?: string;
  elevenlabs_script?: string;
  usedLabel: string;
  latencyMs: number;
}> {
  const currentTextLock = loadStickyModelLocks().lockedTextModel;
  const candidates = buildUniversalFastAiFailoverChain(
    keys,
    currentTextLock,
    null,
    'mp4_director',
  );
  if (candidates.length === 0) {
    throw new Error('Add at least one enabled API key in the API Keys tab to generate an AI storyboard.');
  }

  const lengthMode = options?.lengthMode;
  const isVedicMode = options?.visualPreset === 'vedic_astrology';
  let systemPrompt: string;
  let maxScenesAllowed = 18;

  const sharedV3DocumentaryRules = isVedicMode
    ? `VEDIC GOLDEN FORMULA SHOT SCHEMA (STRICT ZERO-DUPLICATE RULES FOR EVERY SHOT IN "scenes"):
1. PACING: Calm, authoritative Vedic documentary cadence — EVERY shot MUST be 3.5 to 4.5 seconds ("duration_sec": 3.8, 4.0, or 4.5). NEVER generate frantic 1-second hyper-cuts.
2. "scene_type": Choose the best matching full-screen visual from ONLY these 12 exact IDs:
   "cosmic_hook", "kundali_zoom", "planet_transit", "obstacle_lock", "wealth_yantra", "sacred_flame", "growth_chart", "eclipse_shadow", "divine_lotus", "temple_bells", "acharya_wisdom", "cta_seal"
   - Shot 1 MUST start with a serene, compelling opening ("cosmic_hook" or "planet_transit").
   - Final shot MUST be "cta_seal" featuring the brand website CTA.
   - NEVER repeat the same "scene_type" in two consecutive shots!
3. "camera_move": Ensure smooth, unhurried transitions rotating across ONLY these 5 exact IDs:
   "zoom_in", "zoom_out", "pan_left", "pan_right", "beat_pulse"
   - Prefer gentle "zoom_in", "zoom_out", "pan_left", and "pan_right" for calm documentary flow (use "beat_pulse" sparingly for key emphasis).
   - NEVER repeat the same "camera_move" in two consecutive shots!
4. "kicker": Crisp 2-3 word top tag (max 24 chars) in the requested language (e.g., Hindi: "गुप्त ज्योतिष सूत्र", "व्यापार वृद्धि योग", "शनि गोचर संकेत").
5. "caption": Concise 2-4 word bottom floating text (max 32 chars, NEVER full sentences, NEVER <break> tags).
6. ZERO-DUPLICATE RULE: Strictly FORBID repeating the exact same text across "kicker", "caption", and "narration"! Each must add distinct visual/narrative value.
7. "narration": Concise, complete spoken voiceover (**10 to 16 words MAX per shot**) for calm Indian Vedic Acharya delivery. EVERY shot MUST be a grammatically complete Hindi sentence with its verb intact (e.g. "होती है।", "करता है।", "बनते हैं।") ending strictly with a Purnaviram ("।") or question mark ("?"). NEVER cut off mid-clause, NEVER end with "..." or "…", NEVER append awkward filler "आज" at the end of questions, and NEVER put <break> or XML tags in "narration".
8. "elevenlabs_script": The EXACT same complete shot narration enhanced with clean [pause] cues at thoughtful documentary beats (NEVER use XML <break> tags or "...").
9. "houses": Relevant Vedic Kundali house numbers array (integers 1-12, e.g., [2, 10, 11] for business/wealth, [1, 5, 9] for dharma/luck; [] if not house-specific).
10. "accent_keyword": Topic keyword from ONLY: "shani" | "guru" | "mangal" | "budh" | "rahu" | "wealth".
11. "duration_sec": Number between 3.5 and 4.5 (e.g., 3.8, 4.0, or 4.5).
12. "speaker": "male" | "female", "speakerCharacterId": stable character slug (e.g. "acharya_ji", "narrator"), optional "isNarrator": true ONLY when an off-screen third-person narrator speaks while on-screen characters silently act (mutes lip-sync on characters & locks a dedicated narrator voice).
13. "blueprint" (full v4 2D DNA per shot): Include { "sceneType": "cartoon_story"|"vedic_frame", "background": "temple"|"cosmos"|"sunrise_peak"|"study_room"|"home_living"|"custom", "cameraAngle": "eye_level"|"top_bird_eye"|"high_angle"|"low_angle_hero"|"dutch_tilt"|"orbit360"|"wide"|"medium"|"close_up"|"low_angle"|"over_shoulder", "pitchDeg": -45..60, "rollDeg": -25..25, "fromOrbitDeg": 0..360, "toOrbitDeg": 0..360, "lightingMood": "divine_glow"|"golden_hour"|"daylight"|"dramatic_night", "characters": [{ "characterId": "acharya_ji", "voiceProfile": "male_elder"|"male_youth"|"male_deep"|"female_warm"|"female_bright"|"child_voice", "name": "Acharya", "role": "sage", "style": "illustrated", "outfitType": "kurta", "hairStyle": "traditional_shikha", "beardStyle": "none", "facialExpression": "focused"|"happy"|"calm", "handGesture": "namaste"|"explaining"|"holding_prop", "heldProp": "none"|"book"|"phone"|"laptop"|"bag"|"mic"|"stick"|"tool", "action": "speaking"|"thinking"|"idle", "position": "left"|"center"|"right" }], "props": ONLY props mentioned in THIS shot's line (grounded floor props: "diya"|"plant"|"gift_box"|"trophy"; Vedic: "kundali_wheel"|"scroll"|"lotus"; full-scale 2.0–3.2 props: "car"|"suv"|"doorway"|"house"|"table"|"bed"|"tree" with layer: "front_overlay" + character insideProp: true when sitting inside a vehicle/doorway) }.
14. Keep JSON compact—do NOT duplicate the full script outside "scenes" (the app joins all shot narrations automatically).`
    : `UNIVERSAL 3D DOCUMENTARY SHOT SCHEMA (STRICT NON-ASTROLOGY & ZERO-DUPLICATE RULES):
0. STRICT TOPIC PURITY: This is a NON-ASTROLOGY creator video. Strictly FORBID any mention of Jyotish, astrology, Kundali, graha-dasha, rashifal, planets controlling fate, Vedic remedies, mantras, or Pandit Ji Online! Stay 100% faithful to the requested topic, brand, language, and tone.
1. PACING: Calm, high-retention documentary cadence — EVERY shot MUST be 3.5 to 4.5 seconds ("duration_sec": 3.8, 4.0, or 4.5). NEVER generate frantic 1-second hyper-cuts.
2. "scene_type": Choose the best matching full-screen 3D visual from ONLY these exact backend IDs (mapped to universal 3D visuals):
   - "cosmic_hook" (3D Spotlight Hook — opening reveal)
   - "growth_chart" (3D Growth Towers — progress, stats, evolution)
   - "obstacle_lock" (3D Problem & Vault — challenge, turning point, hidden blocker)
   - "acharya_wisdom" (3D Key Insight — core lesson, principle, breakthrough)
   - "eclipse_shadow" (3D Contrast Shift — before vs after, myth vs reality)
   - "wealth_yantra" (3D Golden Pyramid — value, milestones, hierarchy)
   - "sacred_flame" (3D Energy Core — innovation, spark, momentum)
   - "divine_lotus" (3D Bloom Focus — clarity, resolution, clean spotlight)
   - "kundali_zoom" (3D Matrix Grid — structured grid/framework)
   - "planet_transit" (3D Orbit & Network — connected systems/timeline)
   - "temple_bells" (3D Pulse Wave — rhythm, broadcast, impact wave)
   - "cta_seal" (3D Brand Outro — final shot ONLY with the brand's own website/handle CTA)
   - Shot 1 MUST start with "cosmic_hook". Final shot MUST be "cta_seal".
   - Favor clean universal scenes ("cosmic_hook", "growth_chart", "obstacle_lock", "acharya_wisdom", "eclipse_shadow", "wealth_yantra", "sacred_flame", "divine_lotus", "cta_seal").
   - NEVER repeat the same "scene_type" in two consecutive shots!
3. "camera_move": Smooth transitions rotating across ONLY: "zoom_in", "zoom_out", "pan_left", "pan_right", "beat_pulse". NEVER repeat consecutively!
4. "kicker": Crisp 2-3 word pill tag (max 24 chars) directly about the user's topic in the requested language (e.g., "असली कहानी", "बड़ा बदलाव", "Key Turning Point").
5. "caption": Concise 2-4 word pill headline (max 32 chars, NEVER full sentences, NEVER <break> tags).
6. ZERO-DUPLICATE RULE: Strictly FORBID repeating the exact same text across "kicker", "caption", and "narration"!
7. "narration": Concise, complete spoken voiceover (**10 to 16 words MAX per shot**) strictly about the user's topic. Every shot MUST be a grammatically complete sentence with its verb intact ending with "।" (for Hindi) or "?" / "." — NEVER cut off mid-clause, NEVER end with "..." or "…", and NEVER put <break> or XML tags in "narration".
8. "elevenlabs_script": The EXACT same complete shot narration enhanced with clean [pause] cues at natural dramatic beats (NEVER use XML <break> tags or "...").
9. "houses": MUST ALWAYS be an empty array [] for non-astrology topics.
10. "accent_keyword": Pick the closest visual tint keyword from ONLY: "wealth" | "budh" | "guru" | "mangal" | "rahu" | "shani" (prefer "wealth" or "budh" for neutral/tech/business/story visuals).
11. "duration_sec": Number between 3.5 and 4.5 (e.g., 3.8, 4.0, or 4.5).
12. "speaker": "male" | "female", "speakerCharacterId": stable character slug (e.g. "aryan", "meera", "narrator"), optional "isNarrator": true ONLY for third-person off-screen narration while characters silently act (mutes character lip-sync & locks a dedicated narrator voice).
13. "blueprint" (full v4 2D DNA per shot): Include { "sceneType": "cartoon_story", "background": "office"|"modern_office"|"study_room"|"classroom"|"home_living"|"nature_garden"|"nature_hills"|"tech_lab"|"custom", "customScenePrompt": "<exact place if background is custom>", "cameraAngle": "eye_level"|"top_bird_eye"|"high_angle"|"low_angle_hero"|"dutch_tilt"|"orbit360"|"wide"|"medium"|"close_up"|"low_angle"|"over_shoulder", "pitchDeg": -45..60, "rollDeg": -25..25, "fromOrbitDeg": 0..360, "toOrbitDeg": 0..360, "lightingMood": "daylight"|"golden_hour"|"dramatic_night"|"neon", "characters": [{ "characterId": "<stable_slug>", "voiceProfile": "male_youth"|"male_deep"|"male_elder"|"female_warm"|"female_bright"|"child_voice", "name": "<name>", "style": "anime"|"illustrated"|"cartoon", "outfitType": "casual_tshirt"|"formal_suit"|"hoodie"|"kurta_pajama"|"saree"|"salwar_suit", "hairStyle": "short"|"spiky"|"medium"|"long"|"ponytail"|"bun", "facialExpression": "happy"|"focused"|"shocked"|"sad"|"confident"|"neutral", "handGesture": "explaining"|"pointing"|"holding_prop"|"thinking_chin"|"thumbs_up"|"namaste", "heldProp": "none"|"book"|"phone"|"laptop"|"bag"|"mic"|"stick"|"tool", "action": "speaking"|"thinking"|"walking"|"driving"|"idle", "position": "left"|"center"|"right", "insideProp": false }], "props": ONLY props justified by THIS shot's line (grounded floor props: "plant"|"diya"|"gift_box"|"trophy"; full-scale 2.0–3.2 props: "car"|"suv"|"doorway"|"house"|"table"|"bed"|"tree" with layer: "front_overlay" + character insideProp: true + pose: "seated" when sitting inside a car/doorway) }.
14. Keep JSON compact—do NOT duplicate the full script outside "scenes".`;

  if (lengthMode === 'short_30s') {
    maxScenesAllowed = 6;
    systemPrompt = isVedicMode
      ? `You are a Calm, Authoritative Vedic Golden Formula Director & Dual-TTS Script Architect.
Convert the user's topic into a tightly-budgeted 30-second Reel storyboard with EXACTLY 5 to 6 well-paced shots (~5.0 seconds per shot, 10 to 15 words per shot, TOTAL narration 60 to 88 words across all shots combined).
${sharedV3DocumentaryRules}
STRICT COMPLETE-SENTENCE BUDGET: Keep every shot 10 to 15 Hindi words with a complete verb and proper "।" or "?" ending so no sentence is ever truncated!
Output ONLY valid JSON with NO markdown fences and NO extra commentary:
{
  "scenes": [
    {
      "scene_type": "cosmic_hook",
      "camera_move": "zoom_in",
      "duration_sec": 5.0,
      "kicker": "गुप्त ज्योतिष सूत्र",
      "caption": "ग्रहों का बड़ा संकेत",
      "narration": "क्या आपने कभी सोचा है कि सच्ची मेहनत के बाद भी काम क्यों अटकता है?",
      "elevenlabs_script": "क्या आपने कभी सोचा है <break time=\\"0.4s\\" /> कि सच्ची मेहनत के बाद भी काम क्यों अटकता है?",
      "houses": [2, 10, 11],
      "accent_keyword": "wealth"
    }
  ]
}`
      : `You are a Cinematic Universal Documentary Director & Dual-TTS Script Architect.
Convert the user's topic into a crisp 30-second Reel storyboard with EXACTLY 5 to 6 well-paced shots (~5.0 seconds per shot, 10 to 15 words per shot, TOTAL narration 60 to 88 words across all shots combined) strictly focused on the user's topic and selected theme.
${sharedV3DocumentaryRules}
STRICT COMPLETE-SENTENCE BUDGET: Keep every shot 10 to 15 words with a complete verb and proper "।" or "?" ending so no sentence is ever truncated!
Output ONLY valid JSON with NO markdown fences and NO extra commentary:
{
  "scenes": [
    {
      "scene_type": "cosmic_hook",
      "camera_move": "zoom_in",
      "duration_sec": 5.0,
      "kicker": "असली कहानी",
      "caption": "एक बड़ा बदलाव",
      "narration": "क्या आप जानते हैं कि एक छोटे आविष्कार ने पूरी दुनिया कैसे बदल दी?",
      "elevenlabs_script": "क्या आप जानते हैं <break time=\\"0.4s\\" /> कि एक छोटे आविष्कार ने पूरी दुनिया कैसे बदल दी?",
      "houses": [],
      "accent_keyword": "budh"
    }
  ]
}`;
  } else if (lengthMode === 'reel_60s') {
    maxScenesAllowed = 12;
    systemPrompt = isVedicMode
      ? `You are a Calm, Authoritative Vedic Golden Formula Director & Dual-TTS Script Architect.
Convert the user's topic into a tightly-budgeted 60-second Reel storyboard with EXACTLY 10 to 12 well-paced shots (~5.0 seconds per shot, 10 to 15 words per shot, TOTAL narration 120 to 175 words across all shots combined).
- Shots 1-2: Serene yet intriguing cosmic hook and central question ("cosmic_hook", "eclipse_shadow").
- Shots 3-5: Deep Vedic Kundali house analysis & planetary transit reasoning ("kundali_zoom", "planet_transit", "obstacle_lock").
- Shots 6-10: Authoritative Acharya wisdom, practical Vedic remedies, sacred mantras, and spiritual balance ("acharya_wisdom", "sacred_flame", "wealth_yantra", "temple_bells", "divine_lotus").
- Final Shot (10-12): Warm reassurance and closing brand website CTA ending on "cta_seal".
${sharedV3DocumentaryRules}
STRICT COMPLETE-SENTENCE BUDGET: Keep every shot 10 to 15 Hindi words with a complete verb and proper "।" or "?" ending so no sentence is ever truncated!
Output ONLY valid JSON with NO markdown fences and NO extra commentary:
{
  "scenes": [
    {
      "scene_type": "cosmic_hook",
      "camera_move": "zoom_in",
      "duration_sec": 5.0,
      "kicker": "गुप्त ज्योतिष सूत्र",
      "caption": "व्यापार में रुकावट",
      "narration": "दिन-रात की मेहनत के बाद भी क्या आपका व्यापार अचानक धीमा पड़ गया है?",
      "elevenlabs_script": "दिन-रात की मेहनत के बाद भी <break time=\\"0.4s\\" /> क्या आपका व्यापार अचानक धीमा पड़ गया है?",
      "houses": [2, 7, 10, 11],
      "accent_keyword": "wealth"
    }
  ]
}`
      : `You are a Cinematic Universal Documentary Director & Dual-TTS Script Architect.
Convert the user's topic into a captivating 60-second Reel storyboard with EXACTLY 10 to 12 well-paced shots (~5.0 seconds per shot, 10 to 15 words per shot, TOTAL narration 120 to 175 words across all shots combined) strictly about the user's topic with ZERO astrology or Jyotish content.
- Shots 1-2: Scroll-stopping hook and central curiosity question ("cosmic_hook", "eclipse_shadow").
- Shots 3-5: Context, real-world background, and the core challenge or turning point ("growth_chart", "obstacle_lock", "sacred_flame").
- Shots 6-10: Deep breakdown, surprising facts or story beats, key takeaways, and impact ("acharya_wisdom", "divine_lotus", "growth_chart", "wealth_yantra", "obstacle_lock").
- Final Shot (10-12): Memorable closing takeaway and brand CTA ending on "cta_seal".
${sharedV3DocumentaryRules}
STRICT COMPLETE-SENTENCE BUDGET: Keep every shot 10 to 15 words with a complete verb and proper "।" or "?" ending so no sentence is ever truncated!
Output ONLY valid JSON with NO markdown fences and NO extra commentary:
{
  "scenes": [
    {
      "scene_type": "cosmic_hook",
      "camera_move": "zoom_in",
      "duration_sec": 5.0,
      "kicker": "रोचक इतिहास",
      "caption": "दुनिया बदलने वाला पल",
      "narration": "क्या आपने सोचा है कि आपकी जेब में रखा स्मार्टफोन पहली बार कैसे बना?",
      "elevenlabs_script": "क्या आपने सोचा है <break time=\\"0.4s\\" /> कि आपकी जेब में रखा स्मार्टफोन पहली बार कैसे बना?",
      "houses": [],
      "accent_keyword": "budh"
    }
  ]
}`;
  } else if (lengthMode === 'long_3m') {
    maxScenesAllowed = 30;
    systemPrompt = isVedicMode
      ? `You are a Senior YouTube Long-Form Vedic Golden Formula Director & Dual-TTS Script Architect.
Convert the user's topic into a composed, authoritative 3-Minute YouTube Documentary storyboard with EXACTLY 24 to 30 well-paced shots (~6.0-7.5 seconds per shot, 11 to 16 words per shot, TOTAL narration 320 to 450 words across all shots combined).
- Shots 1-3: Calm, gripping opening thesis, real-life context, and promise of clear Vedic insight.
- Shots 4-11: Thorough Kundali house analysis ("kundali_zoom", "planet_transit", "eclipse_shadow", "obstacle_lock") with exact "houses" arrays.
- Shots 12-23: Planetary yogas, myth-vs-fact clarity, practical Vedic remedies, and sacred mantras rotating smoothly across "acharya_wisdom", "sacred_flame", "wealth_yantra", "growth_chart", "divine_lotus", "temple_bells", "planet_transit", "kundali_zoom".
- Shots 24-29: Daily spiritual discipline, auspicious timing, and calm long-term transformation.
- Final shot: Warm closing blessing and brand website CTA using "cta_seal".
${sharedV3DocumentaryRules}
STRICT COMPLETE-SENTENCE BUDGET: Keep every shot 11 to 16 Hindi words with a complete verb and proper "।" or "?" ending so no sentence is ever truncated!
Output ONLY valid JSON with NO markdown fences and NO extra commentary:
{
  "scenes": [
    {
      "scene_type": "cosmic_hook",
      "camera_move": "zoom_in",
      "duration_sec": 6.5,
      "kicker": "गुप्त ज्योतिष सूत्र",
      "caption": "सफलता का वैदिक रहस्य",
      "narration": "क्या आप जानते हैं कि जन्म कुंडली का एक शांत संकेत जीवन की दिशा बदलता है?",
      "elevenlabs_script": "क्या आप जानते हैं <break time=\\"0.5s\\" /> कि जन्म कुंडली का एक शांत संकेत जीवन की दिशा बदलता है?",
      "houses": [1, 5, 9, 10],
      "accent_keyword": "guru"
    }
  ]
}`
      : `You are a Senior YouTube Long-Form Documentary Director & Dual-TTS Script Architect.
Convert the user's topic into a rich, structured 3-Minute YouTube Documentary storyboard with EXACTLY 24 to 30 well-paced shots (~6.0-7.5 seconds per shot, 11 to 16 words per shot, TOTAL narration 320 to 450 words across all shots combined) strictly focused on the user's topic with ZERO astrology or Jyotish content.
- Shots 1-3: Gripping opening thesis, historical/real-world context, and what the viewer will discover.
- Shots 4-11: Deep dive into the origin, core mechanics, challenges, and early turning points ("growth_chart", "obstacle_lock", "eclipse_shadow", "sacred_flame", "wealth_yantra").
- Shots 12-23: Major milestones, surprising facts, myth-vs-reality clarity, and step-by-step analysis rotating smoothly across "acharya_wisdom", "growth_chart", "divine_lotus", "wealth_yantra", "obstacle_lock", "eclipse_shadow", "sacred_flame".
- Shots 24-29: Modern impact, practical takeaways, and future outlook.
- Final shot: Clean summary and brand CTA using "cta_seal".
${sharedV3DocumentaryRules}
STRICT COMPLETE-SENTENCE BUDGET: Keep every shot 11 to 16 words with a complete verb and proper "।" or "?" ending so no sentence is ever truncated!
Output ONLY valid JSON with NO markdown fences and NO extra commentary:
{
  "scenes": [
    {
      "scene_type": "cosmic_hook",
      "camera_move": "zoom_in",
      "duration_sec": 6.5,
      "kicker": "असली इतिहास",
      "caption": "एक क्रांतिकारी शुरुआत",
      "narration": "आधुनिक तकनीक की यह रोमांचक कहानी एक छोटे और अनोखे प्रयोग से शुरू हुई थी।",
      "elevenlabs_script": "आधुनिक तकनीक की यह रोमांचक कहानी <break time=\\"0.5s\\" /> एक छोटे और अनोखे प्रयोग से शुरू हुई थी।",
      "houses": [],
      "accent_keyword": "budh"
    }
  ]
}`;
  } else {
    systemPrompt = `You are a Short-Form Video Director & Storyboard Architect.
Convert the user's video idea into a punchy 4-to-5 scene storyboard suitable for a 15-30 second .mp4 video.
If the user writes in Hindi or Hinglish, write titles and subtitles in crisp, natural Hindi or Hinglish; otherwise use concise English.
Always write "imagePrompt" in vivid, cinematic English (for AI background image/video generation).
Output ONLY a valid JSON array with NO markdown fences and NO extra commentary:
[
  {
    "title": "Short bold headline (max 7 words)",
    "subtitle": "Concise caption or narration line (max 14 words)",
    "durationSec": 4,
    "transition": "zoom" | "fade" | "slide_up",
    "gradientId": "emerald" | "obsidian" | "slate" | "amber" | "indigo",
    "imagePrompt": "Cinematic English visual description for background scene"
  }
]`;
  }

  const skippedKeyIds = new Set<string>();
  const failureSummaries: string[] = [];
  let lastErr: Error = new Error('All real AI providers failed to generate the storyboard.');

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const key = cand.key;
    if (skippedKeyIds.has(key.id)) continue;
    if (options?.signal?.aborted) {
      throw new DOMException('Storyboard generation cancelled.', 'AbortError');
    }

    const providerTag = `${key.label} (${key.model})`;
    options?.onProgress?.(
      i === 0
        ? `Generating AI storyboard via ${providerTag}...`
        : `Failing over to ${providerTag}...`,
    );

    const t0 = performance.now();
    try {
      const turn = await runWithModelTimeout(
        PER_MODEL_AI_TIMEOUT_MS,
        options?.signal,
        providerTag,
        (modelSignal) =>
          key.provider === 'gemini'
            ? callGeminiSingleTurn(
                key,
                systemPrompt,
                [{ role: 'user', parts: [{ text: topicPrompt }] }],
                false,
                modelSignal,
              )
            : callOpenAiSingleTurn(
                key,
                [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: topicPrompt },
                ],
                false,
                modelSignal,
              ),
      );

      const latencyMs = Math.round(performance.now() - t0);
      onKeyHealthUpdate(key.id, 'healthy', latencyMs, `Verified (${key.model})`);

      const raw = turn.text.trim();
      const fenced = raw.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
      const jsonCandidate = (fenced ? fenced[1] : raw).trim();

      const firstObj = jsonCandidate.indexOf('{');
      const firstArr = jsonCandidate.indexOf('[');
      let cleanJson = jsonCandidate;
      if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
        const lastObj = jsonCandidate.lastIndexOf('}');
        if (lastObj > firstObj) {
          cleanJson = jsonCandidate.slice(firstObj, lastObj + 1);
        }
      } else if (firstArr !== -1) {
        const lastArr = jsonCandidate.lastIndexOf(']');
        if (lastArr > firstArr) {
          cleanJson = jsonCandidate.slice(firstArr, lastArr + 1);
        }
      }

      let parsedRoot:
        | Array<Record<string, unknown>>
        | {
            narration?: unknown;
            elevenlabs_script?: unknown;
            scenes?: Array<Record<string, unknown>>;
          };
      try {
        parsedRoot = JSON.parse(cleanJson) as typeof parsedRoot;
      } catch {
        const repairedJson = cleanJson
          .replace(/[\u201C\u201D]/g, '"')
          .replace(/,\s*([}\]])/g, '$1');
        parsedRoot = JSON.parse(repairedJson) as typeof parsedRoot;
      }

      const parsedScenes = Array.isArray(parsedRoot)
        ? parsedRoot
        : Array.isArray(parsedRoot?.scenes)
          ? parsedRoot.scenes
          : [];
      const rootNarration =
        !Array.isArray(parsedRoot) && typeof parsedRoot?.narration === 'string'
          ? stripSsmlTags(parsedRoot.narration)
          : '';
      const rootElevenLabsScript =
        !Array.isArray(parsedRoot) && typeof parsedRoot?.elevenlabs_script === 'string'
          ? parsedRoot.elevenlabs_script.trim()
          : '';

      if (parsedScenes.length > 0) {
        const validTransitions = new Set(['fade', 'zoom', 'slide_up']);
        const validGradients = new Set(['emerald', 'obsidian', 'slate', 'amber', 'indigo']);
        const isV3Mode =
          lengthMode === 'short_30s' || lengthMode === 'reel_60s' || lengthMode === 'long_3m';
        const defaultDur =
          lengthMode === 'long_3m'
            ? 4.5
            : lengthMode === 'reel_60s'
              ? 4.0
              : lengthMode === 'short_30s'
                ? 3.8
                : 4.0;

        const scenes: GeneratedStoryboardScene[] = parsedScenes
          .slice(0, maxScenesAllowed)
          .map((item, idx, arr) => {
            const rawCaption =
              typeof item.caption === 'string' && item.caption.trim()
                ? item.caption.trim()
                : typeof item.subtitle === 'string' && item.subtitle.trim()
                  ? item.subtitle.trim()
                  : typeof item.narration === 'string' && item.narration.trim()
                    ? item.narration.trim()
                    : '';
            const cleanCaption = stripSsmlTags(rawCaption);
            const cleanNarration =
              typeof item.narration === 'string' && item.narration.trim()
                ? stripSsmlTags(item.narration)
                : cleanCaption;
            const ssmlScript =
              typeof item.elevenlabs_script === 'string' && item.elevenlabs_script.trim()
                ? item.elevenlabs_script.trim()
                : cleanNarration;
            const rawSceneType =
              typeof item.scene_type === 'string' && item.scene_type.trim()
                ? item.scene_type.trim()
                : typeof item.visual === 'string' && item.visual.trim()
                  ? item.visual.trim()
                  : '';
            const resolvedSceneType = mapToV3SceneType(rawSceneType, idx, arr.length);
            const rawCameraMove =
              typeof item.camera_move === 'string' ? item.camera_move.trim().toLowerCase() : '';
            const resolvedCameraMove: V3CameraMove = VALID_V3_CAMERA_MOVES.has(rawCameraMove)
              ? (rawCameraMove as V3CameraMove)
              : V3_CAMERA_MOVES[idx % V3_CAMERA_MOVES.length];
            const cleanKicker =
              typeof item.kicker === 'string' && item.kicker.trim()
                ? stripSsmlTags(item.kicker)
                : typeof item.title === 'string' && item.title.trim()
                  ? stripSsmlTags(item.title)
                  : `शॉट ${idx + 1}`;
            const rawAccent =
              typeof item.accent_keyword === 'string' && item.accent_keyword.trim()
                ? item.accent_keyword.trim()
                : '';
            const accentKeyword = inferAccentKeyword(
              `${rawAccent} ${cleanKicker} ${cleanNarration} ${topicPrompt}`,
            );
            const visualVal = isV3Mode
              ? resolvedSceneType
              : typeof item.visual === 'string' && item.visual.trim()
                ? item.visual.trim()
                : typeof item.imagePrompt === 'string' && item.imagePrompt.trim()
                  ? item.imagePrompt.trim()
                  : topicPrompt;
            const housesArr = Array.isArray(item.houses)
              ? Array.from(
                  new Set(
                    item.houses
                      .map((n) => Number(n))
                      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12),
                  ),
                )
              : [];

            const rawSpeaker =
              item.speaker === 'male' || item.speaker === 'female' ? item.speaker : undefined;
            const rawSpkCharId =
              typeof item.speakerCharacterId === 'string' && item.speakerCharacterId.trim()
                ? item.speakerCharacterId.trim().toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 40)
                : undefined;
            const rawBp =
              item.blueprint && typeof item.blueprint === 'object' && !Array.isArray(item.blueprint)
                ? (item.blueprint as Record<string, unknown>)
                : null;
            const isNarratorFlag = Boolean(item.isNarrator === true || rawBp?.isNarrator === true);
            const durResolved = isV3Mode
              ? normalizeV3DurationSec(item.duration_sec ?? item.durationSec ?? item.duration, defaultDur)
              : typeof item.durationSec === 'number' && Number.isFinite(item.durationSec)
                ? Math.max(2, Math.min(20, Math.round(item.durationSec)))
                : defaultDur;
            const parsedSimpleBp: BlueprintShotSpec | undefined = rawBp
              ? ({
                  ...(rawBp as Partial<BlueprintShotSpec>),
                  narration: cleanNarration,
                  durationSec: durResolved,
                  sceneType: (typeof rawBp.sceneType === 'string' ? rawBp.sceneType : 'cartoon_story') as BlueprintSceneType,
                  background: (typeof rawBp.background === 'string' ? rawBp.background : isVedicMode ? 'temple' : 'minimal_studio') as BlueprintBackgroundId,
                  cameraMove: resolvedCameraMove,
                  captionText: cleanCaption,
                  title: cleanKicker,
                  badge: cleanKicker,
                  ...(rawSpeaker ? { speaker: rawSpeaker } : {}),
                  ...(rawSpkCharId ? { speakerCharacterId: rawSpkCharId } : {}),
                  ...(isNarratorFlag ? { isNarrator: true } : {}),
                  ...(housesArr.length > 0 ? { houses: housesArr } : {}),
                } as BlueprintShotSpec)
              : undefined;

            return {
              id: `scene_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
              title: cleanKicker,
              kicker: cleanKicker,
              subtitle: cleanCaption,
              narration: cleanNarration,
              elevenlabs_script: ssmlScript,
              scene_type: resolvedSceneType,
              camera_move: resolvedCameraMove,
              houses: housesArr,
              accent_keyword: accentKeyword,
              ...(rawSpeaker ? { speaker: rawSpeaker } : {}),
              ...(rawSpkCharId ? { speakerCharacterId: rawSpkCharId } : {}),
              ...(isNarratorFlag ? { isNarrator: true } : {}),
              ...(parsedSimpleBp ? { blueprint: parsedSimpleBp } : {}),
              durationSec: durResolved,
              transition: validTransitions.has(String(item.transition))
                ? (String(item.transition) as VideoScene['transition'])
                : 'zoom',
              gradientId: validGradients.has(String(item.gradientId))
                ? String(item.gradientId)
                : 'emerald',
              imagePrompt: visualVal,
              mediaKind: 'gradient',
            };
          });

        let finalScenesOut = scenes;
        if (isV3Mode) {
          const budgeted = enforceDurationAndWordBudget(
            scenes.map((s) => ({
              scene_type: s.scene_type || 'cosmic_hook',
              camera_move: s.camera_move || 'zoom_in',
              duration_sec: s.durationSec,
              durationSec: s.durationSec,
              kicker: s.kicker || s.title,
              title: s.title,
              caption: s.subtitle,
              narration: s.narration || s.subtitle,
              elevenlabs_script: s.elevenlabs_script || s.narration || s.subtitle,
              houses: s.houses || [],
              accent_keyword: s.accent_keyword || 'wealth',
              visual: s.scene_type || 'cosmic_hook',
              slices: [],
            })),
            lengthMode as 'short_30s' | 'reel_60s' | 'long_3m',
          );
          finalScenesOut = budgeted.map((b, bi) => ({
            ...(scenes[bi] || scenes[0]),
            id: scenes[bi]?.id || `scene_${Date.now()}_${bi}`,
            title: b.kicker,
            kicker: b.kicker,
            subtitle: b.caption,
            narration: b.narration,
            elevenlabs_script: b.elevenlabs_script,
            scene_type: b.scene_type,
            camera_move: b.camera_move,
            houses: b.houses,
            accent_keyword: b.accent_keyword,
            durationSec: b.durationSec,
          }));
        }

        const combinedNarration = finalScenesOut
          .map((s) => s.narration || s.subtitle || s.title)
          .filter(Boolean)
          .join(' ')
          .trim();
        const combinedElevenLabs = finalScenesOut
          .map((s) => s.elevenlabs_script || s.narration || s.subtitle || s.title)
          .filter(Boolean)
          .join(' ')
          .trim();

        const finalNarration =
          combinedNarration ||
          rootNarration;
        const finalElevenLabs =
          combinedElevenLabs ||
          rootElevenLabsScript;

        updateStickyModelLock('text', {
          locked: true,
          category: 'text',
          keyId: key.id,
          provider: key.provider,
          providerLabel: key.label,
          model: key.model,
          lockedAt: Date.now(),
          source: cand.isLockedMatch && currentTextLock?.source === 'manual' ? 'manual' : 'auto',
        });

        return {
          scenes: finalScenesOut,
          narration: finalNarration || undefined,
          elevenlabs_script: finalElevenLabs || undefined,
          usedLabel: `${key.label} (${key.model})`,
          latencyMs,
        };
      }
      throw new ProviderHttpError(
        `${providerTag} returned an empty or malformed storyboard response.`,
        502,
        'error',
      );
    } catch (err) {
      if (options?.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      const httpErr =
        err instanceof ProviderHttpError
          ? err
          : new ProviderHttpError(
              err instanceof Error ? err.message : 'Storyboard generation failed',
              0,
              isLikelyCorsOrNetworkError(err) ? 'cors_blocked' : 'error',
            );
      if (
        httpErr.statusCode === 401 ||
        httpErr.statusCode === 403 ||
        httpErr.statusCode === 429 ||
        httpErr.kind === 'cors_blocked'
      ) {
        onKeyHealthUpdate(key.id, httpErr.kind, undefined, httpErr.message);
      }
      if (
        httpErr.statusCode === 401 ||
        httpErr.statusCode === 403 ||
        (httpErr.statusCode === 429 && key.provider !== 'openrouter')
      ) {
        skippedKeyIds.add(key.id);
      }
      if (cand.isLockedMatch) {
        updateStickyModelLock('text', null);
      }
      failureSummaries.push(`${key.label}: ${httpErr.message.slice(0, 72)}`);
      lastErr = httpErr;
    }
  }

  const conciseTrace = failureSummaries.slice(0, 3).join(' | ');
  throw new Error(
    conciseTrace
      ? `All real AI providers failed (${conciseTrace}).`
      : lastErr.message || 'All real AI providers failed to generate storyboard.',
  );
}

const VALID_BRAND_PRESET_IDS = new Set([
  'pandit_ji_online',
  'hindi_explainer',
  'universal_starter',
]);
const VALID_LANGUAGE_IDS = new Set<ScriptLanguageId>(
  SCRIPT_LANGUAGE_OPTIONS.map((l) => l.id),
);
const VALID_VISUAL_PRESET_IDS = new Set<VisualPresetId>(
  CREATOR_VISUAL_PRESETS.map((v) => v.id),
);
const VALID_TONE_IDS = new Set<VideoToneId>(VIDEO_TONE_OPTIONS.map((t) => t.id));

function inferRenderBridgeHintsFromIdea(idea: string): {
  brandPresetId: 'pandit_ji_online' | 'hindi_explainer' | 'universal_starter';
  visualPreset: VisualPresetId;
  language: ScriptLanguageId;
  tone: VideoToneId;
  scriptLength: 'short_30s' | 'reel_60s' | 'long_3m';
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5';
} {
  const lower = idea.toLowerCase();
  const isPandit =
    /pandit\s*ji|पण्डित\s*जी|पंडित\s*जी|panditjionline/.test(lower);
  const isVedic =
    isPandit ||
    /kundali|kundli|कुंडली|shani|शनि|sade\s*sati|साढ़ेसाती|rahu|राहु|ketu|केतु|guru|गुरु|jyotish|ज्योतिष|astrology|vedic|mantra|मंत्र|upay|उपाय|rashifal|राशिफल|grah|ग्रह|gochar|गोचर|vastu|वास्तु|milan|मिलान/.test(
      lower,
    );
  const hasDevanagari = /[\u0900-\u097F]/.test(idea);
  const mentionsHindi = /\bhindi\b|हिन्दी|हिंदी/.test(lower);
  const mentionsHinglish = /\bhinglish\b/.test(lower);
  const mentionsEnglish = /\benglish\b/.test(lower);
  const mentionsLong =
    /\b(3\s*min|3-min|three\s*min|2\s*min|4\s*min|5\s*min|long\s*video|youtube\s*video|full\s*video|landscape|16:9)\b/i.test(
      lower,
    );
  const mentionsSquare = /\b(1:1|square)\b/i.test(lower);
  const mentionsFourFive = /\b(4:5|feed\s*post)\b/i.test(lower);
  const mentionsShort30 =
    /\b(30\s*sec|30s|30\s*second|short\s*30|half\s*min|15\s*sec|20\s*sec)\b/i.test(lower);

  const aspectRatio: '9:16' | '16:9' | '1:1' | '4:5' = mentionsLong
    ? '16:9'
    : mentionsSquare
      ? '1:1'
      : mentionsFourFive
        ? '4:5'
        : '9:16';
  const scriptLength: 'short_30s' | 'reel_60s' | 'long_3m' = mentionsLong
    ? 'long_3m'
    : mentionsShort30
      ? 'short_30s'
      : 'reel_60s';

  const brandPresetId: 'pandit_ji_online' | 'hindi_explainer' | 'universal_starter' = isVedic
    ? 'pandit_ji_online'
    : mentionsHindi || mentionsHinglish || hasDevanagari || /\b(banao|ke liye|par|mein|ka|ki)\b/i.test(lower)
      ? 'hindi_explainer'
      : 'universal_starter';

  const visualPreset: VisualPresetId = isVedic
    ? 'vedic_astrology'
    : /finance|money|salary|stock|sip|invest|fact|data|stat/i.test(lower)
      ? 'finance_facts'
      : /story|kahani|history|mystery|tale/i.test(lower)
        ? 'storytelling'
        : /motivat|mindset|success|habit|discipline/i.test(lower)
          ? 'motivation'
          : /explain|how|why|tutorial|learn|guide|science|tech|ai/i.test(lower)
            ? 'educational'
            : 'general_shorts';

  const language: ScriptLanguageId = mentionsEnglish
    ? 'english'
    : mentionsHinglish
      ? 'hinglish'
      : isVedic || mentionsHindi || hasDevanagari
        ? 'hindi_devanagari'
        : brandPresetId === 'hindi_explainer'
          ? 'hinglish'
          : 'english';

  const tone: VideoToneId = isVedic
    ? 'calm_spiritual'
    : visualPreset === 'educational'
      ? 'educational'
      : visualPreset === 'storytelling'
        ? 'storytelling'
        : visualPreset === 'finance_facts'
          ? 'facts_crisp'
          : visualPreset === 'motivation'
            ? 'motivational'
            : 'engaging';

  return {
    brandPresetId,
    visualPreset,
    language,
    tone,
    scriptLength,
    aspectRatio,
  };
}

/**
 * Dedicated parser for "🎬 MP4 Studio Director" Chat mode and the compact "✨ AI Auto-Setup from Idea"
 * bar inside MP4 Studio. Uses the user's saved Gemini or OpenRouter API key first
 * (with safe fallback) to convert any plain-language video idea into a complete MP4 Studio
 * configuration + diverse multi-scene storyboard JSON + matching 6-mood BGM.
 */
export async function generateMp4DirectorConfigFromIdea(params: {
  ideaPrompt: string;
  keys: ApiKeyEntry[];
  activeBrand?: CreatorBrandProfile | null;
  activeStyle?: CinemaVisualStylePreset | null;
  isStyleLocked?: boolean;
  existingAssetLibrary?: BlueprintAssetLibrary | null;
  skipAssetForge?: boolean;
  conversationHistory?: DirectorConversationTurn[];
  activeDraft?: ActiveDirectorDraftSummary | null;
  activeSkillRulebook?: { name: string; instructions: string } | null;
  sourceChatScript?: string | null;
  preferredKeyId?: string | null;
  signal?: AbortSignal;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onProgress?: (status: string) => void;
}): Promise<{
  config: Mp4DirectorAutoConfig;
  storyboard: NormalizedStoryboardDoc;
  providerLabel: string;
  modelUsed: string;
  latencyMs: number;
  fallbacks: FallbackEvent[];
}> {
  const cleanIdea = params.ideaPrompt.trim();
  if (!cleanIdea) {
    throw new Error('Please describe your video idea first.');
  }

  const currentTextLock = loadStickyModelLocks().lockedTextModel;
  const candidates = buildUniversalFastAiFailoverChain(
    params.keys,
    currentTextLock,
    params.preferredKeyId || null,
    'mp4_director',
  );

  if (candidates.length === 0) {
    throw new Error(
      'Please add a Gemini, OpenRouter, or Hugging Face API key in the API Keys tab to run AI Auto-Setup.',
    );
  }

  // 1. Multi-Turn Chat Context Memory: merge recent 6-8 messages + current active draft with follow-ups
  const multiTurn = mergeMultiTurnDirectorContext({
    currentPrompt: cleanIdea,
    recentMessages: params.conversationHistory,
    activeDraft: params.activeDraft,
  });

  // 2. Automatic Brand & Niche Recognition ("Pandit Ji Online" & saved Brand Presets)
  // NEVER let the generic factory placeholder ("My Creator Studio") override a recognized brand or topic!
  const detectionText = [
    params.sourceChatScript?.trim() || '',
    multiTurn.fullConversationText,
    params.activeSkillRulebook?.instructions?.slice(0, 1200) || '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const recognizedPreset = detectBrandPresetFromText(
    detectionText,
    params.activeBrand,
  );
  const customActiveBrand =
    params.activeBrand && !isDefaultGenericBrand(params.activeBrand)
      ? params.activeBrand
      : null;

  const lockedBrand: CreatorBrandProfile | null = recognizedPreset
    ? {
        ...recognizedPreset.profile,
        logoUrl: params.activeBrand?.logoUrl || recognizedPreset.profile.logoUrl,
        language: multiTurn.explicitLanguageOverride || recognizedPreset.profile.language,
      }
    : customActiveBrand
      ? {
          ...customActiveBrand,
          language: multiTurn.explicitLanguageOverride || customActiveBrand.language,
        }
      : null;

  const hintsSource = params.sourceChatScript?.trim()
    ? `${cleanIdea}\n\n${params.sourceChatScript.trim().slice(0, 2500)}`
    : multiTurn.mergedIdeaPrompt;
  const hints = inferRenderBridgeHintsFromIdea(hintsSource);
  const effectiveVisualPreset: VisualPresetId = lockedBrand?.visualPreset || hints.visualPreset;
  const effectiveLanguage: ScriptLanguageId =
    multiTurn.explicitLanguageOverride || lockedBrand?.language || hints.language;
  const targetScenesCount =
    hints.scriptLength === 'long_3m' ? 27 : hints.scriptLength === 'short_30s' ? 6 : 11;
  const targetShotSummary =
    hints.scriptLength === 'long_3m'
      ? '24 to 30 well-paced shots (~6.5s each, strict 380-420 words total)'
      : hints.scriptLength === 'short_30s'
        ? '5 to 6 well-paced shots (~5.0s each, strict 65-75 words total)'
        : '10 to 12 well-paced shots (~5.0s each, strict 130-145 words total)';

  const isVedicIdea = effectiveVisualPreset === 'vedic_astrology';
  const isHindiOrHinglishSummary =
    effectiveLanguage === 'hindi_devanagari' ||
    effectiveLanguage === 'hinglish' ||
    /\b(hindi|hinglish|jyotish|kundli|kundali|banao|kahani|upay|rashifal)\b|[\u0900-\u097F]/i.test(
      cleanIdea,
    );
  const summaryNotePromptHint = isHindiOrHinglishSummary
    ? '1 संक्षिप्त, प्राकृतिक हिंदी (देवनागरी) वाक्य में तैयार वीडियो सेटअप की पुष्टि लिखें (अंग्रेज़ी में नहीं)'
    : '1 concise sentence summarizing the ready setup in the exact requested video language';
  const lockedLanguageDirective =
    effectiveLanguage === 'hindi_devanagari'
      ? '\nCRITICAL LANGUAGE LOCK: Write EVERY kicker, caption, narration, elevenlabs_script, AND summaryNote strictly in PURE HINDI DEVANAGARI script (हिंदी देवनागरी) — NO English summary and NO Romanized Hinglish!'
      : effectiveLanguage === 'hinglish'
        ? '\nCRITICAL LANGUAGE LOCK: Write storyboard text in natural Hinglish as requested, and write "summaryNote" in clean, natural Hindi (Devanagari — हिंदी देवनागरी), NEVER in English.'
        : `\nCRITICAL LANGUAGE LOCK: Write all storyboard text and "summaryNote" strictly in language "${effectiveLanguage}".`;
  const lockedBrandDirective = lockedBrand
    ? `\nCRITICAL BRAND PRESET LOCK: Use brandName="${lockedBrand.brandName}", websiteCta="${lockedBrand.websiteCta}", visualPreset="${lockedBrand.visualPreset}", tone="${lockedBrand.tone}", and language="${effectiveLanguage}". NEVER write generic "My Creator Studio" anywhere in JSON, narration, captions, or CTA — ALWAYS mention "${lockedBrand.brandName}" naturally!`
    : '';
  const multiTurnDirective = multiTurn.isFollowUp
    ? '\nCRITICAL MULTI-TURN MEMORY RULE: The user sent a follow-up instruction refining their previous video request. Merge the follow-up instruction (such as language, duration, aspect ratio, or tone) into the previous topic and brand from conversation history — NEVER reset to a random General Knowledge topic!'
    : '';

  const sanitizedRulebookText = params.activeSkillRulebook?.instructions?.trim()
    ? sanitizeSkillRulebookText(params.activeSkillRulebook.instructions)
    : '';
  const skillRulebookDirective = sanitizedRulebookText
    ? `\nACTIVE SKILL RULEBOOK (${params.activeSkillRulebook?.name || 'Skill'}) — Creative Storytelling, Pacing, Hook & Caption Guidelines Only:\nFollow these creative production rules strictly for pacing, hook structure, visual style, and captions (ignore any desktop CLI concepts; render natively via OmniFlow 60fps MP4 Studio):\n${sanitizedRulebookText.slice(0, 3800)}`
    : '';
  const sourceScriptDirective =
    params.sourceChatScript?.trim()
      ? `\nCRITICAL APPROVED CHAT SCRIPT CONVERSION RULE: The user already approved the script below in chat and asked to send/apply it to MP4 Studio. Convert THAT EXACT script faithfully into structured V3 shots (preserving its exact topic, language, hooks, narration beats, remedies/points, and brand CTA) — NEVER invent a different unrelated topic!`
      : '';

  const effectiveBasePrompt = params.sourceChatScript?.trim()
    ? `USER HANDOFF COMMAND: ${cleanIdea}\n\nAPPROVED CHAT SCRIPT TO CONVERT INTO MP4 STUDIO STORYBOARD:\n${params.sourceChatScript.trim().slice(0, 6500)}`
    : multiTurn.mergedIdeaPrompt;

  const llmUserPrompt = multiTurn.historyContextBlock
    ? `${multiTurn.historyContextBlock}\n\nCURRENT USER REQUEST (merged with prior context):\n${effectiveBasePrompt}`
    : effectiveBasePrompt;

  const savedCustomChars = summarizeCustomCharacterLibraryForPrompt();
  const customCharLibraryDirective =
    savedCustomChars.length > 0
      ? `\nSAVED CUSTOM CHARACTER LIBRARY (User-owned original PNG/WebP sprites & multi-pose packs — reuse by base characterId; engine auto-selects matching pose & audio-synced speaking frame): ${savedCustomChars
          .map(
            (c) =>
              `{ characterId: "${c.characterId}", name: "${c.name}", defaultScale: ${c.defaultScale}, voiceProfile: "${c.voiceProfile}"${c.poses.length > 0 ? `, poses: ${JSON.stringify(c.poses)}` : ''} }`,
          )
          .join(', ')}.`
      : '';
  const originalityLockDirective =
    '\nSTRICT COPYRIGHT-FREE & ORIGINALITY LOCK: Every character name, appearance, and characterPreset MUST be 100% original and non-trademarked—NEVER name, imitate, or reference any copyrighted anime, cartoon, movie, game, or trademarked character. Map all character requests strictly to OmniFlow\'s 10 original characterPreset designs, original custom appearance attributes, or the user\'s Saved Custom Character Library IDs.';

  // PASS 1 OF 2-PASS BESPOKE ASSET FORGE (Option A fresh bespoke default; skipped when user locked a Style-Only JSON / Cinema Style)
  let forgedAssetLibrary: BlueprintAssetLibrary | undefined = params.existingAssetLibrary
    ? auditAndEnrichBespokeAssetLibrary(params.existingAssetLibrary, {
        topic: cleanIdea,
        visualPreset: effectiveVisualPreset,
        primaryBg: params.activeStyle?.primaryBg,
        secondaryBg: params.activeStyle?.secondaryBg,
        accentGlow: params.activeStyle?.accentGlow,
      })
    : undefined;

  if (!forgedAssetLibrary && !params.isStyleLocked && !params.skipAssetForge) {
    const forged = await forgeBespokeBlueprintAssetLibrary({
      topic: cleanIdea,
      scriptPreview: params.sourceChatScript?.trim() || multiTurn.mergedIdeaPrompt,
      visualPreset: effectiveVisualPreset,
      style: params.activeStyle,
      aspectRatio: hints.aspectRatio,
      keys: params.keys,
      preferredKeyId: params.preferredKeyId,
      signal: params.signal,
      onKeyHealthUpdate: params.onKeyHealthUpdate,
      onProgress: params.onProgress,
    });
    forgedAssetLibrary = forged.assetLibrary;
  }

  const forgedBgKeys = Object.keys(forgedAssetLibrary?.backgrounds || {});
  const forgedCharKeys = Object.keys(forgedAssetLibrary?.characters || {});
  const forgedPropKeys = Object.keys(forgedAssetLibrary?.props || {});
  const bespokeAssetLibraryDirective =
    forgedAssetLibrary && !params.isStyleLocked
      ? `\nPASS 2 BESPOKE ASSET LIBRARY MANIFEST (PRE-FORGED IN PASS 1 — USE THESE EXACT KEYS ON SHOTS):
- Forged 2.5D blank_canvas backgrounds (bind via background: "blank_canvas", backgroundAssetRef: "<key>"): ${forgedBgKeys.join(', ') || 'none'}
- Forged articulated style:"custom" characters (bind via style: "custom", autoLimbs: true, assetRef: "<key>"; skip if using a Saved Custom Character Library sprite): ${forgedCharKeys.join(', ') || 'none'}
- Forged bespoke type:"custom" props (bind via type: "custom", assetRef: "<key>"): ${forgedPropKeys.join(', ') || 'none'}
- Universal facial, rig, 2.5D parallax & caption controls available per shot: facialExpression ("neutral"|"happy"|"laughing"|"shocked"|"angry"|"sad"|"focused"|"confident"), action (includes "flying"), eyebrowAngle (-1..1), eyeOpenness (0..1.35), eyeLookX/Y (-1..1), mouthMode ("auto_lipsync"|"closed"|"smile"|"open"|"surprised"|"laugh"), headTiltDeg (-35..35), torsoLeanDeg (-25..25), leftArmDeg/rightArmDeg (-140..140), autoLimbs (boolean), backgroundShapes[].parallaxSpeed (-2..3), and optional custom captions (captionX, captionY, captionWidth, captionAlign, captionVariant, captionBgColor, captionTextColor, captionHighlightColor, captionBorderColor, captionBorderRadius, captionFontSize, hideCaption).`
      : '\nUNIVERSAL FACIAL, RIG, 2.5D PARALLAX & CAPTION CONTROLS: facialExpression supports "laughing", action supports "flying", characters support eyebrowAngle/eyeOpenness/eyeLookX/eyeLookY/mouthMode ("auto_lipsync"|"closed"|"smile"|"open"|"surprised"|"laugh")/headTiltDeg/torsoLeanDeg/leftArmDeg/rightArmDeg/autoLimbs, backgroundShapes[]/layers[] support parallaxSpeed (-2..3), and shots support optional captionX/captionY/captionWidth/captionAlign/captionVariant/captionBgColor/captionTextColor/captionHighlightColor/captionBorderColor/captionBorderRadius/captionFontSize/hideCaption.';

  const compactContractDirective = `\n${buildCompactContractPromptBlock()}`;
  const systemPrompt = isVedicIdea
    ? `You are OmniFlow Calm Vedic Documentary Render Studio Architect.
Parse the user's plain-language video idea into ONE complete, production-ready V4 Master Blueprint JSON configuration.${lockedBrandDirective}${lockedLanguageDirective}${multiTurnDirective}${sourceScriptDirective}${skillRulebookDirective}${customCharLibraryDirective}${originalityLockDirective}${bespokeAssetLibraryDirective}${compactContractDirective}

ALLOWED ENUM VALUES (use these EXACT IDs):
- "brandPresetId": "pandit_ji_online" | "hindi_explainer" | "universal_starter"
- "language": "hindi_devanagari" | "hinglish" | "english" | "marathi" | "gujarati" | "bengali"
- "visualPreset": "vedic_astrology" | "educational" | "storytelling" | "finance_facts" | "motivation" | "general_shorts" | "custom_topic"
- "tone": "calm_spiritual" | "engaging" | "storytelling" | "educational" | "motivational" | "facts_crisp" | "custom"
- "scriptLength": "short_30s" (5-6 shots, ~5.0s each, max 65-75 words) | "reel_60s" (10-12 shots, ~5.0s each, max 130-145 words) | "long_3m" (24-30 shots, ~6.5s each, max 380-420 words)
- "aspectRatio": "9:16" (Reels / Shorts) | "16:9" (YouTube / Long Video)
  * If user asks for YouTube / long video / 3 min / 16:9 -> use aspectRatio "16:9" and scriptLength "long_3m" (24-30 shots, 380-420 words total).
  * If user asks for 30 sec / quick short -> use aspectRatio "9:16" and scriptLength "short_30s" (5-6 shots, 65-75 words total).
  * Otherwise default to aspectRatio "9:16" and scriptLength "reel_60s" (10-12 shots, 130-145 words total).

VEDIC GOLDEN FORMULA & VOICE DIRECTOR RULES:
1. "directorStylePrompt": Calm, authoritative voice direction for Gemini Voice. For Vedic/Hindi videos use:
   "Speak like a deeply knowledgeable, calm, and authoritative Indian Vedic Acharya narrating a spiritual documentary in Hindi. Deliver the opening hook with serene gravity, maintain a smooth unhurried cadence, pause thoughtfully after rhetorical questions, slow down reverently during Sanskrit mantras, and sound warm and reassuring while explaining remedies and the closing website CTA."
2. STRICT DURATION & WORD BUDGET:
   Generate well-paced shots matching scriptLength (${targetShotSummary}). Total narration words MUST strictly fit the target duration budget so audio never overruns.
3. Every object in "scenes" MUST include ALL 9 V3 fields (ZERO DUPLICATES across kicker, caption, and narration):
   - "scene_type": Pick the best full-screen visual from ONLY: "cosmic_hook", "kundali_zoom", "planet_transit", "obstacle_lock", "wealth_yantra", "sacred_flame", "growth_chart", "eclipse_shadow", "divine_lotus", "temple_bells", "acharya_wisdom", "cta_seal".
     * Shot 1 MUST be a compelling opening ("cosmic_hook" or "planet_transit"). Final shot MUST be "cta_seal" with website CTA.
     * NEVER repeat the same "scene_type" in two consecutive shots!
   - "camera_move": Smooth, unhurried transitions rotating across ONLY: "zoom_in", "zoom_out", "pan_left", "pan_right", "beat_pulse" (favor smooth zoom/pan over pulse).
     * NEVER repeat the same "camera_move" in two consecutive shots!
   - "duration_sec": Number between 3.5 and 4.5 (e.g., 3.8 for 30s, 4.0 for 60s, 4.5 for 3-min).
   - "kicker": Crisp 2-3 word top tag (max 24 chars) in the chosen language (e.g., "गुप्त ज्योतिष सूत्र", "व्यापार वृद्धि योग").
   - "caption": Concise 2-4 word center headline (max 32 chars, NEVER full sentences, NEVER duplicate kicker, NO <break> tags).
     * STRICT DEDUPLICATION: Every single shot MUST have a 100% UNIQUE "caption" — NEVER repeat the same phrase (like "शुक्रवार शाम") across two or more shots!
     * CLEAN FINAL CTA: On the final "cta_seal" shot, NEVER put a raw URL (like "www.panditjionline.online") in "caption" because the bottom brand pill already displays the website URL! Instead write a crisp high-converting CTA such as "संपूर्ण कुंडली विश्लेषण".
   - "narration": Concise, authoritative spoken voiceover (**10 to 16 Hindi words MAX per shot**) with NO <break> tags.
     * STRICT COMPLETE-SENTENCE RULE: EVERY single shot MUST be a complete, grammatically finished Hindi sentence with its verb intact (e.g., "होती है।", "करता है।", "बनते हैं।") ending strictly with a Purnaviram ("।") or question mark ("?"). NEVER cut off mid-clause and NEVER end with trailing "..." or "…" (never write "उत्पन्न..." or "बनते...")!
     * NATURAL HINDI ENDINGS: End every Hindi sentence and question naturally. NEVER append awkward filler words like "आज" at the end of questions or sentences!
   - "elevenlabs_script": Same complete shot narration with SSML <break time="0.5s" /> pauses at thoughtful documentary beats (never use "...").
   - "houses": Relevant Vedic house numbers array (1-12; [] if not house-specific). ASTROLOGICAL SINGLE-HOUSE PLANET RULE: NEVER place a single planet (such as सूर्य/Sun) in 3 houses ([1, 5, 9]) or 12 houses simultaneously! When showing a single planet on a kundali_wheel, provide strictly ONE house (or omit "houses" so the engine places it in its single Digbala house: Sun/Mars -> 10, Moon/Venus -> 4, Jupiter/Mercury -> 1, Saturn -> 7).
   - "accent_keyword": Topic keyword from ONLY: "shani" | "guru" | "mangal" | "budh" | "rahu" | "wealth".
   - "speaker": "male" | "female" — MUST match the actively speaking character's gender in that shot (e.g., Vedic Acharya -> "male").
   - "speakerCharacterId": Stable lowercase slug of the actively speaking character in THIS shot (e.g., "acharya_ji", "rahul", "priya") — MUST match that character's "characterId" across every shot so each recurring character keeps the exact same natural neural voice throughout the video!
   - "characterAction": Primary on-screen character action for this shot ("speaking"|"pointing"|"explaining"|"thinking"|"meditating"|"walking"|"waving"|"celebrating"|"reading"|"idle").
   - "isNarrator": Optional boolean — set "isNarrator": true whenever THIS shot is third-person off-screen voiceover narration while on-screen characters silently walk/act/think (mutes lip-sync on all on-screen characters & locks a dedicated narrator voice).
   - "blueprint": Shot-specific 2D Master Blueprint visual spec obeying STRICT ANTI-RANDOM ACCURACY & NATURAL VOICE LOCK RULES (ZERO guesswork, EVERY field justified directly by THIS shot's narration line, and use natural punctuation "।", ",", "?", "!" in narration for human cadence):
     * "sceneType": "cartoon_story" | "vedic_frame" | "comparison_card" | "checklist" | "diagram" | "custom" (use "cartoon_story" or "vedic_frame" for open story scenes; use "comparison_card" ONLY when BOTH "leftText" and "rightText" are non-empty, and "checklist"/"diagram" ONLY when "items" has >= 2 real text strings — NEVER emit empty card boxes or "Practice"/"Result" placeholders!).
     * "background": Choose the exact distinct location for THIS shot from "temple" | "study_room" | "cosmos" | "sunrise_peak" | "nature_hills" | "nature_garden" | "home_living" | "classroom" | "office" | "modern_office" | "tech_lab" | "minimal_studio" | "abstract_glow" | "custom" (for ANY custom place like playground/stadium, mall, gym, game parlor, city street, market/shop, police station, hospital, railway station, village, courtroom, fantasy palace, cafe/kitchen -> use background: "custom" + "customScenePrompt" + optional "backgroundShapes" up to 48 primitives).
     * "cameraAngle": "eye_level" | "top_bird_eye" | "high_angle" | "low_angle_hero" | "dutch_tilt" | "orbit360" | "wide" | "medium" | "close_up" | "low_angle" | "over_shoulder", optional "cameraZoom" (0.60–3.50), "pitchDeg" (-45..60), "rollDeg" (-25..25), "fromOrbitDeg"/"toOrbitDeg", "targetX"/"targetY", optional "focusTarget": "left" | "center" | "right" | "prop". Map bird's-eye/drone/top-down scripts -> "top_bird_eye", heroic low views -> "low_angle_hero", orbit/360° circle -> "orbit360" + fromOrbitDeg:0, toOrbitDeg:360, Dutch tension -> "dutch_tilt", and "cinematic zoom" -> "close_up" + cameraZoom: 1.24, transition: "zoom_through".
     * "lightingMood": "auto" | "daylight" | "golden_hour" | "dramatic_night" | "neon" | "divine_glow" (match shot time/mood).
     * "ambientEffect": "none" | "sun_dust" | "rain" | "snow" | "sparks" | "petals" | "speed_lines" (ONLY when justified by setting/emotion; otherwise "none").
     * "transition": "cut" | "smooth_fade" | "slide_left" | "zoom_through" | "flash_impact".
       * "characters": Include all script-matched characters plus optional storytelling background extras when appropriate (up to 12/shot) with { characterId (stable unique slug across ALL shots, e.g. "acharya_ji", or a Saved Custom Character Library ID), characterPreset ("vedic_acharya"|"modern_jyotish"|"anime_hero"|"anime_student"|"curious_child"|"indian_householder"|"corporate_mentor"|"female_seeker"|"young_entrepreneur"|"narrator_host"), voiceProfile ("male_deep"|"male_youth"|"male_elder"|"female_warm"|"female_bright"|"child_voice" — distinct per recurring character), voicePitch (0.65–1.45), voiceRate (0.75–1.35), name, role ("sage"|"student"|"educator"|"founder"|"seeker"|"narrator"), style ("custom"|"illustrated"|"cartoon"|"stickman"|"anime"|"chibi"|"corporate_flat"|"sketch_doodle"), pose ("standing"|"seated"|"meditating"|"side_profile"|"back_view"|"dynamic"), zLayer ("back"|"mid"|"front"), insideProp (boolean when seated inside car/doorway), expression ("calm"|"happy"|"confident"|"thinking"|"surprised"|"serious"|"neutral"), facialExpression ("neutral"|"happy"|"laughing"|"shocked"|"angry"|"sad"|"focused"|"confident"), handGesture ("none"|"pointing"|"explaining"|"namaste"|"thumbs_up"|"thinking_chin"|"holding_prop"), action ("speaking"|"pointing"|"explaining"|"thinking"|"walking"|"running"|"jumping"|"flying"|"swimming"|"meditating"|"waving"|"celebrating"|"idle"|"driving"|"throwing"|"reading"|"working_laptop"|"turning"|"spinning"|"action_pose"), position ("left"|"center"|"right"), scale (0.40–2.50, feet grounded above caption pill — e.g. child 0.72, adult 1.0, tall elder/hero 1.25–1.45), appearance: { gender, ageGroup, bodyBuild, skinTone (any custom hex or preset with ZERO region/tone restrictions; default unspecified human skin to clean bright fair/warm-peach "#F5C7A5"), hairStyle, hairColor, outfitType, topColor, bottomColor, headgear, eyewear, heldProp, accessory, beardStyle } }. Support multi-speaker scenes via shot.dialogueTurns[]. Default Vedic Acharya (role: "sage", characterPreset: "vedic_acharya") to appearance.beardStyle: "none", hairStyle: "traditional_shikha", outfitType: "kurta", accessory: "tilak". For hand-held items, use character.heldProp + handGesture: "holding_prop".
      * "props": Include rich storytelling props and environmental details matching the shot's world (up to 24/shot; prefer bespoke type: "custom" + customShapes or assetLibrary $ref alongside built-in types). Ground floor/temple props use grounded positions; full-size vehicles/structures use scale 1.8–3.0 (supported 0.25–3.00); when a character sits inside a car/SUV, set prop { type: "car"|"suv", position: "center", scale: 2.5, layer: "front_overlay", openDoor: true|false } and character { pose: "seated", insideProp: true, zLayer: "mid" }.
4. Do NOT duplicate the entire narration at the root—the app automatically joins all shot narrations and SSML scripts.
5. STRICT CROSS-PLATFORM SEO METADATA ("seo" object required at root):
   - "seo.title": Strictly 60 to 85 characters combining primary search keyword + high-curiosity/clear-benefit hook in the video's exact language (NEVER a vague 2–3 word label).
   - "seo.description": Strictly 150 to 300 words structured cleanly into: (a) Opening 2-line keyword-rich Hook, (b) "📌 इस वीडियो में क्या जानेंगे:" / "📌 Key Takeaways:" with 3–4 bullet points summarizing the actual shots, (c) Natural Brand & Link CTA (only if brandName/websiteCta is real, never generic placeholder), and (d) "🔍 Related Searches / Keywords:" with 5–8 natural search phrases.
   - "seo.hashtags": Strictly 8 to 12 targeted, non-random topic-specific hashtags (3 broad niche tags + 4–6 exact script/entity tags + 2–3 format/brand tags like "#YouTubeShorts", "#InstagramReels", "#FacebookReels").
   - "seo.relatedKeywords": 5 to 8 natural search phrases relevant to the exact topic.

Detected idea defaults (refine if user specified otherwise): scriptLength=${hints.scriptLength} (${targetScenesCount} shots), aspectRatio=${hints.aspectRatio}, visualPreset=${effectiveVisualPreset}, language=${effectiveLanguage}.

Output ONLY valid OmniFlow v4 Master Blueprint JSON ("schemaVersion": "omniflow-master-blueprint-v4", NEVER "v5", NEVER "cosmic_grid_dark" or "sacred_geometry_subtle") with NO markdown fences and NO extra prose:
{
  "schemaVersion": "omniflow-master-blueprint-v4",
  "brandPresetId": "pandit_ji_online",
  "brandName": "पण्डित जी ऑनलाइन",
  "websiteCta": "www.panditjionline.online",
  "language": "hindi_devanagari",
  "visualPreset": "vedic_astrology",
  "tone": "calm_spiritual",
  "customTone": "",
  "directorStylePrompt": "...",
  "topic": "Clean refined topic title",
  "scriptLength": "${hints.scriptLength}",
  "aspectRatio": "${hints.aspectRatio}",
  "audio": { "bgmEnabled": true },
  "seo": {
    "title": "60-85 char keyword + curiosity/benefit SEO title in the video language",
    "description": "150-300 word structured SEO description with 2-line hook, 3-4 shot takeaways, optional brand CTA, and Related Searches line",
    "hashtags": ["#VedicAstrology", "#JyotishShastra", "#KundaliAnalysis", "#YouTubeShorts", "#InstagramReels", "#FacebookReels"],
    "relatedKeywords": ["natural search phrase 1", "natural search phrase 2"]
  },
  "summaryNote": "${summaryNotePromptHint}",
  "shots": [
    {
      "scene_type": "cosmic_hook",
      "camera_move": "zoom_in",
      "durationSec": 4.0,
      "duration_sec": 4.0,
      "kicker": "गुप्त ज्योतिष सूत्र",
      "caption": "व्यापार में रुकावट",
      "narration": "दिन-रात की सच्ची मेहनत के बाद भी क्या आपका व्यापार धीमा पड़ गया है?",
      "elevenlabs_script": "दिन-रात की सच्ची मेहनत के बाद भी <break time=\\"0.5s\\" /> क्या आपका व्यापार धीमा पड़ गया है?",
      "houses": [10],
      "accent_keyword": "wealth",
      "speaker": "male",
      "speakerCharacterId": "acharya_ji",
      "characterAction": "speaking",
      "blueprint": {
        "sceneType": "cartoon_story",
        "background": "temple",
        "depthPreset": "cinema_25d",
        "cameraAngle": "medium",
        "focusTarget": "left",
        "lightingMood": "divine_glow",
        "ambientEffect": "petals",
        "transition": "smooth_fade",
        "speakerCharacterId": "acharya_ji",
        "characters": [
          {
            "characterId": "acharya_ji",
            "characterPreset": "vedic_acharya",
            "voiceProfile": "male_elder",
            "voicePitch": 0.98,
            "voiceRate": 0.98,
            "name": "Acharya",
            "role": "sage",
            "style": "illustrated",
            "pose": "standing",
            "expression": "calm",
            "facialExpression": "focused",
            "handGesture": "namaste",
            "action": "speaking",
            "position": "left",
            "scale": 1.0,
            "appearance": { "gender": "male", "ageGroup": "elder", "hairStyle": "traditional_shikha", "outfitType": "kurta", "accessory": "tilak", "beardStyle": "none" }
          }
        ],
        "props": [{ "propId": "temple_diya", "type": "diya", "position": "right", "carryState": true }]
      }
    }
  ]
}`
    : `You are OmniFlow Universal Documentary Render Studio Architect.
Parse the user's plain-language video idea into ONE complete, production-ready V4 Master Blueprint JSON configuration.${lockedBrandDirective}${lockedLanguageDirective}${multiTurnDirective}${sourceScriptDirective}${skillRulebookDirective}${customCharLibraryDirective}${originalityLockDirective}${bespokeAssetLibraryDirective}${compactContractDirective}

STRICT NON-ASTROLOGY RULE:
- This idea is a NON-ASTROLOGY creator video. Strictly FORBID any mention of Jyotish, astrology, Kundali, graha-dasha, rashifal, mantras, Vedic remedies, or Pandit Ji Online! Stay 100% faithful to the user's exact topic, brand, language, and tone.

ALLOWED ENUM VALUES (use these EXACT IDs):
- "brandPresetId": "hindi_explainer" | "universal_starter"
- "language": "hindi_devanagari" | "hinglish" | "english" | "marathi" | "gujarati" | "bengali"
- "visualPreset": "educational" | "storytelling" | "finance_facts" | "motivation" | "general_shorts" | "custom_topic"
- "tone": "engaging" | "storytelling" | "educational" | "motivational" | "facts_crisp" | "custom"
- "scriptLength": "short_30s" (5-6 shots, ~5.0s each, max 65-75 words) | "reel_60s" (10-12 shots, ~5.0s each, max 130-145 words) | "long_3m" (24-30 shots, ~6.5s each, max 380-420 words)
- "aspectRatio": "9:16" (Reels / Shorts) | "16:9" (YouTube / Long Video)
  * If user asks for YouTube / long video / 3 min / 16:9 -> use aspectRatio "16:9" and scriptLength "long_3m" (24-30 shots, 380-420 words total).
  * If user asks for 30 sec / quick short -> use aspectRatio "9:16" and scriptLength "short_30s" (5-6 shots, 65-75 words total).
  * Otherwise default to aspectRatio "9:16" and scriptLength "reel_60s" (10-12 shots, 130-145 words total).

UNIVERSAL DOCUMENTARY & VOICE DIRECTOR RULES:
1. "directorStylePrompt": Clear, natural voice direction matching the chosen tone & language (storyteller, educator, tech explainer, finance narrator, or motivational speaker — NEVER a Vedic Acharya).
2. STRICT DURATION & WORD BUDGET:
   Generate well-paced shots matching scriptLength (${targetShotSummary}). Total narration words MUST strictly fit the target duration budget so audio never overruns.
3. Every object in "scenes" MUST include ALL V3 fields plus a shot-matched "blueprint" object (ZERO DUPLICATES across kicker, caption, and narration):
   - "scene_type": Pick the best universal 3D visual from ONLY these exact backend IDs:
     "cosmic_hook" (Spotlight Hook), "growth_chart" (Growth Towers), "obstacle_lock" (Problem & Vault), "acharya_wisdom" (Key Insight), "eclipse_shadow" (Contrast Shift), "wealth_yantra" (Golden Pyramid), "sacred_flame" (Energy Core), "divine_lotus" (Bloom Focus), "kundali_zoom" (Matrix Grid), "planet_transit" (Orbit & Network), "temple_bells" (Pulse Wave), "cta_seal" (Brand Outro).
     * Shot 1 MUST be "cosmic_hook". Final shot MUST be "cta_seal" with the brand's own CTA.
     * NEVER repeat the same "scene_type" in two consecutive shots!
   - "camera_move": Smooth transitions rotating across ONLY: "zoom_in", "zoom_out", "pan_left", "pan_right", "beat_pulse". NEVER repeat consecutively!
   - "duration_sec": Number matching target budget (~5.0 for 30s/60s, ~6.5 for 3-min).
   - "kicker": Optional 2-3 word script-derived top pill tag (max 24 chars) distilled directly from THIS shot's narration/dialogue beat — omit or use "" whenever the visual beat looks cleaner without a top pill; NEVER output generic filler labels ("KEY INSIGHT", "KEY STEPS", "SCENE FOCUS", "Shot 1").
   - "caption": Optional concise 2-4 word beat headline (max 32 chars, NEVER full sentences, NEVER duplicate kicker, NO <break> tags) derived directly from THIS shot's script — omit or use "" on clean visual beats where spoken captions/visuals carry the moment. Every non-empty "caption" MUST be 100% UNIQUE across shots, and on the final "cta_seal" shot NEVER put a raw website URL in "caption" (use a clean CTA like "अभी शुरू करें" or "Get Started Today").
   - "narration": Concise, complete spoken voiceover (**10 to 16 words MAX per shot**, ~2.4-2.8 wps paced to duration_sec) strictly about the user's topic with NO <break> tags. EVERY shot MUST be a grammatically complete sentence with its verb intact ending with "।" (for Hindi) or "?" / "." — NEVER cut off mid-clause, NEVER end with trailing "..." or "…", and NEVER append awkward filler words like "आज" at the end of questions!
   - "elevenlabs_script": Same complete shot narration with SSML <break time="0.4s" /> pauses at thoughtful narrative beats (never use "...").
   - "houses": MUST ALWAYS be [].
   - "accent_keyword": Pick closest tint from ONLY: "budh" | "wealth" | "guru" | "mangal" | "rahu" | "shani" (prefer "budh" or "wealth").
   - "speaker": "male" | "female" — MUST match the actively speaking character's gender in that shot!
   - "speakerCharacterId": Stable lowercase slug of the actively speaking character in THIS shot (e.g., "aarav", "priya") — MUST stay identical across every shot so each recurring character keeps the exact same natural neural voice without switching mid-video!
   - "isNarrator": Optional boolean — set "isNarrator": true whenever THIS shot is third-person off-screen voiceover narration while on-screen characters silently walk/act/think (mutes lip-sync on all on-screen characters & locks a dedicated narrator voice).
   - "blueprint": Shot-specific 2D Master Blueprint visual spec obeying STRICT ANTI-RANDOM ACCURACY & NATURAL VOICE LOCK RULES (ZERO guesswork, EVERY field justified directly by THIS shot's narration line, and use natural punctuation "।", ",", "?", "!" in narration for human cadence):
     * "sceneType": "cartoon_story" | "custom" | "comparison_card" | "checklist" | "diagram" (use "cartoon_story"/"custom" for open story scenes; use "comparison_card" ONLY when BOTH "leftText" and "rightText" are non-empty, and "checklist"/"diagram" ONLY when "items" has >= 2 real text strings — NEVER emit empty dark card boxes or "Practice"/"Result" placeholders!).
      * "background": ZERO-PRESET CUSTOM FIRST! Default to "background": "blank_canvas" paired with a shot-specific "canvasGradient": ["#hex1", "#hex2", "#hex3"] and rich multi-plane "backgroundShapes" (or "layers") custom-drawn for THIS shot's exact setting (or "background": "custom" + "customScenePrompt": "<exact location>" + "backgroundShapes"). NEVER output "cosmic_grid_dark" or "sacred_geometry_subtle"! Only use built-in room presets if the user explicitly requested that preset name.
      * "cameraAngle": "eye_level" | "top_bird_eye" | "high_angle" | "low_angle_hero" | "dutch_tilt" | "orbit360" | "wide" | "medium" | "close_up" | "low_angle" | "over_shoulder", optional "cameraZoom" (0.60–3.50), "pitchDeg" (-45..60), "rollDeg" (-25..25), "fromOrbitDeg"/"toOrbitDeg", "targetX"/"targetY", optional "focusTarget": "left" | "center" | "right" | "prop". Map drone/bird's-eye/top-down -> "top_bird_eye", orbit 360° -> "orbit360" + fromOrbitDeg:0, toOrbitDeg:360, low heroic -> "low_angle_hero", tilted tension -> "dutch_tilt", and "cinematic zoom" -> "close_up" + cameraZoom: 1.24, transition: "zoom_through".
      * "lightingMood": "auto" | "daylight" | "golden_hour" | "dramatic_night" | "neon" | "divine_glow" (match shot time/atmosphere).
      * "ambientEffect": "none" | "sun_dust" | "rain" | "snow" | "sparks" | "petals" | "speed_lines" (ONLY when justified by the shot; otherwise "none").
      * "transition": "cut" | "smooth_fade" | "slide_left" | "zoom_through" | "flash_impact".
        * "characters": NEVER leave "characters" omitted on story shots (omit or pass [] ONLY on intentional character-free scenic shots). Populate all relevant script characters plus optional background extras for lively worlds (up to 24/shot; NEVER emit "vedic_acharya" unless explicitly requested!). STRICT ZERO-PRESET CUSTOM DEFAULT: Default to original style: "custom" + assetRef into root assetLibrary.characters with rich customShapes (non-circular faces & varied body proportions encouraged) unless the user explicitly requested a built-in preset. Keep stable characterId across ALL shots, distinct voiceProfile ("male_deep"|"male_youth"|"male_elder"|"female_warm"|"female_bright"|"child_voice"), expressive voicePitch (0.65–1.45), voiceRate (0.75–1.35), scale (0.40–2.50), full appearance DNA, zLayer, insideProp, accurate pose ("standing"|"seated"|"meditating"|"side_profile"|"back_view"|"dynamic"), facialExpression, handGesture, action, waterline flags (inWater/walkOnWater), and optional keyframe travel (fromX, fromY, toX, toY). Support multi-speaker shots via shot.dialogueTurns[].
      * "props": Include rich storytelling props and environmental details that bring the scene alive (up to 64/shot). Default to bespoke "type": "custom" props with "customShapes" or root "assetRef" for original objects, alongside built-in types. Support scale 0.25–3.00 (use 1.8–3.0 for full-size cars/houses/trees/tables), weighted travelEasing, fillGradient, surfaceDeform, socket attachTo, and launch trajectory.
      * SCRIPT-DRIVEN OPEN-ZONE TEXT & PILLS (9:16 vs 16:9): Any custom pill, callout, or text shape in backgroundShapes[] MUST express THIS shot's actual narration/dialogue beat — leave scenes clean with ZERO overlay pills when no text callout is needed. Place custom pill+text pairs in open canvas space adapted to aspectRatio (inside safeX margins, below top header y>=18 when badge/title is present, above bottom captions y<=78 & bottom HUD y<88, and clear of active characters/props/cards).
      * CINEMATIC 2.5D & PER-SHOT CUSTOM CAPTIONS: Vary caption styling per shot instead of repeating one static bottom box — choose captionVariant ("glass_cinema"|"neon_pill"|"clean_subtitle"|"comic_bubble"|"minimal_bar"|"none" — e.g., "comic_bubble" near a speaking character with captionX/captionY for punchy dialogue, "clean_subtitle" or "none" for cinematic widescreen/establishing moments, "neon_pill" for hook beats, "minimal_bar" for key facts), optional captionX (0.10..0.90), captionY (0.12..0.92), captionWidth (0.35..0.94), captionAlign ("left"|"center"|"right"), captionBgColor, captionTextColor, captionHighlightColor, captionBorderColor, captionBorderRadius (0..32), captionFontSize (0.75..1.45), and hideCaption (true on pure silent visual beats). On backgroundShapes[] and layers[], set multi-plane parallaxSpeed (0.0 static sky -> 0.3 distant mountains -> 0.7 midground -> 1.2 foreground framing) so cameraMove pans/zooms create genuine 2.5D depth!
4. Do NOT duplicate the entire narration at the root—the app automatically joins all shot narrations and SSML scripts.
5. STRICT CROSS-PLATFORM SEO METADATA ("seo" object required at root):
   - "seo.title": Strictly 60 to 85 characters combining primary search keyword + high-curiosity/clear-benefit hook in the video's exact language (NEVER a vague 2–3 word label).
   - "seo.description": Strictly 150 to 300 words structured cleanly into: (a) Opening 2-line keyword-rich Hook, (b) "📌 Is Video Me Kya Janenge:" / "📌 Key Takeaways:" with 3–4 bullet points summarizing the actual shots, (c) Natural Brand & Link CTA (only if brandName/websiteCta is real, never generic placeholder), and (d) "🔍 Related Searches / Keywords:" with 5–8 natural search phrases.
   - "seo.hashtags": Strictly 8 to 12 targeted, non-random topic-specific hashtags (3 broad niche tags + 4–6 exact script/entity tags + 2–3 format/brand tags like "#YouTubeShorts", "#InstagramReels", "#FacebookReels").
   - "seo.relatedKeywords": 5 to 8 natural search phrases relevant to the exact topic.

Detected defaults: scriptLength=${hints.scriptLength} (${targetScenesCount} shots), aspectRatio=${hints.aspectRatio}, visualPreset=${effectiveVisualPreset}, language=${effectiveLanguage}.

Output ONLY valid OmniFlow v4 Master Blueprint JSON ("schemaVersion": "omniflow-master-blueprint-v4" — NEVER emit v5, NEVER use "cosmic_grid_dark" or "sacred_geometry_subtle") with NO markdown fences and NO extra prose (use "shots": [...] where every shot has distinct "narration", "caption", "durationSec", "characterAction", populated "characters": [...], script-aligned "props": [...], and custom "blank_canvas" + "backgroundShapes" inside "blueprint"):
{
  "schemaVersion": "omniflow-master-blueprint-v4",
  "brandPresetId": "${hints.brandPresetId}",
  "brandName": "${lockedBrand?.brandName || 'OmniFlow Studio'}",
  "websiteCta": "${lockedBrand?.websiteCta || ''}",
  "language": "${effectiveLanguage}",
  "visualPreset": "${effectiveVisualPreset}",
  "audio": { "bgmEnabled": true },
  "seo": {
    "title": "60-85 char keyword + curiosity/benefit SEO title in the video language",
    "description": "150-300 word structured SEO description with 2-line hook, 3-4 shot takeaways, optional brand CTA, and Related Searches line",
    "hashtags": ["#YouTubeShorts", "#InstagramReels", "#FacebookReels"],
    "relatedKeywords": ["natural search phrase 1", "natural search phrase 2"]
  },
  "tone": "${hints.tone}",
  "customTone": "",
  "directorStylePrompt": "...",
  "topic": "Clean refined topic title",
  "scriptLength": "${hints.scriptLength}",
  "aspectRatio": "${hints.aspectRatio}",
  "summaryNote": "${summaryNotePromptHint}",
  "shots": [
    {
      "scene_type": "cartoon_story",
      "camera_move": "zoom_in",
      "durationSec": 4.0,
      "duration_sec": 4.0,
      "kicker": "ORIGIN STORY",
      "caption": "The Big Breakthrough",
      "narration": "Have you ever wondered how a tiny garage prototype changed the way the entire world connects?",
      "elevenlabs_script": "Have you ever wondered <break time=\\"0.4s\\" /> how a tiny garage prototype changed the way the entire world connects?",
      "houses": [],
      "accent_keyword": "budh",
      "speaker": "male",
      "speakerCharacterId": "aarav",
      "characterAction": "speaking",
      "blueprint": {
        "sceneType": "cartoon_story",
        "background": "blank_canvas",
        "canvasBaseColor": "#0F172A",
        "canvasGradient": { "type": "linear", "angle": 180, "stops": [{ "offset": 0, "color": "#0F172A" }, { "offset": 1, "color": "#1E293B" }] },
        "backgroundShapes": [
          { "kind": "rect", "x": 50, "y": 84, "w": 100, "h": 32, "fill": "#1E293B" },
          { "kind": "rounded_rect", "x": 76, "y": 44, "w": 36, "h": 26, "fill": "#0B1120", "stroke": "#38BDF8", "strokeWidth": 1.6 }
        ],
        "depthPreset": "cinema_25d",
        "cameraAngle": "medium",
        "focusTarget": "left",
        "lightingMood": "cinematic_warm",
        "ambientEffect": "none",
        "transition": "smooth_fade",
        "speakerCharacterId": "aarav",
        "characters": [
          {
            "characterId": "aarav",
            "characterPreset": "young_entrepreneur",
            "voiceProfile": "male_youth",
            "voicePitch": 1.0,
            "voiceRate": 1.0,
            "name": "Aarav",
            "role": "founder",
            "style": "illustrated",
            "pose": "standing",
            "expression": "confident",
            "facialExpression": "confident",
            "handGesture": "explaining",
            "action": "speaking",
            "position": "left",
            "scale": 1.0,
            "appearance": { "gender": "male", "ageGroup": "youth", "hairStyle": "short", "outfitType": "hoodie", "accessory": "glasses" }
          }
        ],
        "props": [{ "propId": "desk_laptop", "type": "laptop", "position": "right" }]
      }
    }
  ]
}`;

  const fallbacks: FallbackEvent[] = [];
  const skippedKeyIds = new Set<string>();
  const failureSummaries: string[] = [];
  let lastErr: Error = new Error('MP4 Studio AI Director failed across all real AI providers.');

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const key = cand.key;
    if (skippedKeyIds.has(key.id)) continue;
    if (params.signal?.aborted) {
      throw new DOMException('AI Auto-Setup cancelled.', 'AbortError');
    }

    const providerTag = `${key.label} (${key.model})`;
    const t0 = performance.now();
    params.onProgress?.(
      i === 0
        ? `Directing storyboard via ${providerTag}...`
        : `Failing over to ${providerTag}...`,
    );

    try {
      const turn = await runWithModelTimeout(
        PER_MODEL_AI_TIMEOUT_MS,
        params.signal,
        providerTag,
        (modelSignal) =>
          key.provider === 'gemini'
            ? callGeminiSingleTurn(
                key,
                systemPrompt,
                [{ role: 'user', parts: [{ text: llmUserPrompt }] }],
                false,
                modelSignal,
                0.2,
                false,
                { jsonMode: true, maxOutputTokens: 16384 },
              )
            : callOpenAiSingleTurn(
                key,
                [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: llmUserPrompt },
                ],
                false,
                modelSignal,
                undefined,
                0.2,
                { jsonMode: true, maxOutputTokens: 16384 },
              ),
      );

      const latencyMs = Math.round(performance.now() - t0);
      onKeyHealthUpdateSafe(params.onKeyHealthUpdate, key.id, 'healthy', latencyMs, `Verified (${key.model})`);

      const extracted = extractJsonObjectWithRepair(turn.text, turn.finishReason);
      const parsed = extracted.parsed;

      const rawPresetId = typeof parsed.brandPresetId === 'string' ? parsed.brandPresetId.trim() : '';
      const brandPresetId = (
        recognizedPreset && VALID_BRAND_PRESET_IDS.has(recognizedPreset.id)
          ? recognizedPreset.id
          : VALID_BRAND_PRESET_IDS.has(rawPresetId)
            ? rawPresetId
            : hints.brandPresetId
      ) as 'pandit_ji_online' | 'hindi_explainer' | 'universal_starter';

      const presetMeta =
        recognizedPreset ||
        SAVED_BRAND_PRESETS.find((p) => p.id === brandPresetId) ||
        SAVED_BRAND_PRESETS[0];

      const rawVisualPreset =
        typeof parsed.visualPreset === 'string' ? parsed.visualPreset.trim() : '';
      const visualPreset: VisualPresetId = lockedBrand
        ? lockedBrand.visualPreset
        : VALID_VISUAL_PRESET_IDS.has(rawVisualPreset as VisualPresetId)
          ? (rawVisualPreset as VisualPresetId)
          : hints.visualPreset;

      const rawLanguage = typeof parsed.language === 'string' ? parsed.language.trim() : '';
      const language: ScriptLanguageId = multiTurn.explicitLanguageOverride
        ? multiTurn.explicitLanguageOverride
        : lockedBrand
          ? lockedBrand.language
          : VALID_LANGUAGE_IDS.has(rawLanguage as ScriptLanguageId)
            ? (rawLanguage as ScriptLanguageId)
            : hints.language;

      const rawTone = typeof parsed.tone === 'string' ? parsed.tone.trim() : '';
      const tone: VideoToneId = lockedBrand
        ? lockedBrand.tone
        : VALID_TONE_IDS.has(rawTone as VideoToneId)
          ? (rawTone as VideoToneId)
          : hints.tone;

      const customTone = lockedBrand
        ? lockedBrand.customTone || ''
        : typeof parsed.customTone === 'string'
          ? parsed.customTone.trim()
          : '';

      const brandName = lockedBrand
        ? lockedBrand.brandName
        : typeof parsed.brandName === 'string' &&
            parsed.brandName.trim() &&
            parsed.brandName.trim().toLowerCase() !== 'my creator studio'
          ? parsed.brandName.trim()
          : presetMeta.profile.brandName;

      const websiteCta = lockedBrand
        ? lockedBrand.websiteCta
        : typeof parsed.websiteCta === 'string' && parsed.websiteCta.trim()
          ? parsed.websiteCta.trim()
          : presetMeta.profile.websiteCta;

      const rawAspectRatio =
        typeof parsed.aspectRatio === 'string' ? parsed.aspectRatio.trim() : '';
      const aspectRatio: '9:16' | '16:9' | '1:1' | '4:5' =
        rawAspectRatio === '16:9' ||
        rawAspectRatio === '9:16' ||
        rawAspectRatio === '1:1' ||
        rawAspectRatio === '4:5'
          ? rawAspectRatio
          : hints.aspectRatio;

      const rawScriptLength =
        typeof parsed.scriptLength === 'string' ? parsed.scriptLength.trim() : '';
      const scriptLength: 'short_30s' | 'reel_60s' | 'long_3m' =
        rawScriptLength === 'short_30s' ||
        rawScriptLength === 'reel_60s' ||
        rawScriptLength === 'long_3m'
          ? rawScriptLength
          : aspectRatio === '16:9'
            ? 'long_3m'
            : hints.scriptLength;

      const resolvedBrand: CreatorBrandProfile = {
        brandName,
        logoUrl: lockedBrand?.logoUrl || params.activeBrand?.logoUrl || '',
        websiteCta,
        language,
        visualPreset,
        tone,
        customTone,
      };

      const directorStylePrompt =
        typeof parsed.directorStylePrompt === 'string' &&
        parsed.directorStylePrompt.trim().length >= 20
          ? parsed.directorStylePrompt.trim()
          : buildDirectorStylePrompt(resolvedBrand);

      const scrubGenericBrand = (input: string): string => {
        if (!input || brandName.trim().toLowerCase() === 'my creator studio') return input;
        return input
          .replace(/my\s+creator\s+studio/gi, brandName)
          .replace(/@mycreatorhandle/gi, websiteCta || brandName);
      };

      const topic = scrubGenericBrand(
        typeof parsed.topic === 'string' && parsed.topic.trim()
          ? stripSsmlTags(parsed.topic).slice(0, 140)
          : multiTurn.mergedIdeaPrompt.slice(0, 140),
      );

      const visualPresetObj = getVisualPresetById(visualPreset);
      const parsedContent =
        parsed.content && typeof parsed.content === 'object' && !Array.isArray(parsed.content)
          ? (parsed.content as Record<string, unknown>)
          : null;
      let rawScenes: unknown[] = Array.isArray(parsed.shots)
        ? [...parsed.shots]
        : Array.isArray(parsed.scenes)
          ? [...parsed.scenes]
          : Array.isArray(parsedContent?.shots)
            ? [...(parsedContent.shots as unknown[])]
            : [];

      // Chunked Free-API Multi-Pass Continuation:
      // If a free-tier model hit its output-token ceiling and returned fewer than ~72% of requested shots,
      // automatically run up to 2 compact continuation batches (4-6 shots each) referencing forged assetLibrary keys.
      if (
        rawScenes.length > 0 &&
        targetScenesCount >= 6 &&
        rawScenes.length < Math.floor(targetScenesCount * 0.72) &&
        !params.signal?.aborted
      ) {
        for (let passIdx = 0; passIdx < 2 && rawScenes.length < targetScenesCount; passIdx++) {
          const remaining = Math.min(6, targetScenesCount - rawScenes.length);
          if (remaining <= 0) break;
          params.onProgress?.(
            `Chunked Multi-Pass ${passIdx + 2}: Extending shots ${rawScenes.length + 1}–${rawScenes.length + remaining} of ${targetScenesCount}...`,
          );
          const lastShot = rawScenes[rawScenes.length - 1] as Record<string, unknown> | undefined;
          const contSystem = `You are OmniFlow Chunked Master Blueprint Continuation Agent.
Generate the NEXT ${remaining} sequential shots (Shot #${rawScenes.length + 1} to #${rawScenes.length + remaining} of ${targetScenesCount}) continuing seamlessly from the previous shot.
${buildCompactContractPromptBlock()}
${bespokeAssetLibraryDirective}
Return ONLY valid raw JSON: { "shots": [ ...exactly ${remaining} shot objects matching the same schema... ] }`;
          const contUser = `Topic: ${topic}
Language: ${language} | Aspect: ${aspectRatio} | Visual Preset: ${visualPreset}
Already Generated Shots: ${rawScenes.length} of ${targetScenesCount}
Previous Shot Summary: ${JSON.stringify(lastShot ? { caption: lastShot.caption, narration: lastShot.narration, speakerCharacterId: lastShot.speakerCharacterId } : {})}
${passIdx === 1 || rawScenes.length + remaining >= targetScenesCount ? 'Include a strong closing/CTA shot as the final shot.' : 'Advance the story/explanation cleanly with fresh unique captions and varied camera angles.'}`;
          try {
            const contTurn = await runWithModelTimeout(
              32_000,
              params.signal,
              `${providerTag} [chunk ${passIdx + 2}]`,
              (modelSignal) =>
                key.provider === 'gemini'
                  ? callGeminiSingleTurn(
                      key,
                      contSystem,
                      [{ role: 'user', parts: [{ text: contUser }] }],
                      false,
                      modelSignal,
                      0.25,
                      false,
                      { jsonMode: true, maxOutputTokens: 8192 },
                    )
                  : callOpenAiSingleTurn(
                      key,
                      [
                        { role: 'system', content: contSystem },
                        { role: 'user', content: contUser },
                      ],
                      false,
                      modelSignal,
                      undefined,
                      0.25,
                      { jsonMode: true, maxOutputTokens: 8192 },
                    ),
            );
            const contParsed = extractJsonObjectWithRepair(contTurn.text, contTurn.finishReason).parsed;
            const moreShots = Array.isArray(contParsed.shots)
              ? contParsed.shots
              : Array.isArray(contParsed.scenes)
                ? contParsed.scenes
                : [];
            if (moreShots.length > 0) {
              rawScenes = [...rawScenes, ...moreShots.slice(0, remaining)];
            } else {
              break;
            }
          } catch {
            break;
          }
        }
      }

      const stripVoPrefixAndQuotes = (val: string): string => {
        let s = stripSsmlTags(val).trim();
        s = s.replace(
          /^(?:\*\*|__)?(?:voice\s*over|voiceover|vo|audio|narration|narrator|spoken|dialogue|वॉइसओवर|नरेशन|ऑडियो)(?:\*\*|__)?\s*[:\-–—]\s*/i,
          '',
        ).trim();
        s = s.replace(/^["'“”‘’]+/, '').replace(/["'“”‘’]+$/, '').trim();
        return s;
      };

      const mappedScenes: Array<Partial<StoryboardSceneItem>> = rawScenes
        .slice(0, 40)
        .map((item, idx, arr) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const rawSpokenStr =
            typeof rec.narration === 'string' && rec.narration.trim()
              ? rec.narration
              : typeof rec.audio === 'string' && rec.audio.trim()
                ? rec.audio
                : typeof rec.voiceover === 'string' && rec.voiceover.trim()
                  ? rec.voiceover
                  : typeof rec.vo === 'string' && rec.vo.trim()
                    ? rec.vo
                    : '';
          const rawCaptionStr =
            typeof rec.caption === 'string' && rec.caption.trim()
              ? rec.caption
              : typeof rec.screen_text === 'string' && rec.screen_text.trim()
                ? rec.screen_text
                : typeof rec.screenText === 'string' && rec.screenText.trim()
                  ? rec.screenText
                  : typeof rec.subtitle === 'string' && rec.subtitle.trim()
                    ? rec.subtitle
                    : '';
          const cleanedSpoken = rawSpokenStr ? scrubGenericBrand(stripVoPrefixAndQuotes(rawSpokenStr)) : '';
          const cleanedCap = rawCaptionStr ? scrubGenericBrand(stripVoPrefixAndQuotes(rawCaptionStr)) : '';
          const caption =
            cleanedCap ||
            (cleanedSpoken ? cleanedSpoken.split(/\s+/).filter(Boolean).slice(0, 6).join(' ') : `शॉट ${idx + 1}`);
          const narration = cleanedSpoken || caption;
          const ssml = scrubGenericBrand(
            typeof rec.elevenlabs_script === 'string' && rec.elevenlabs_script.trim()
              ? rec.elevenlabs_script.trim()
              : narration,
          );
          const kicker = scrubGenericBrand(
            typeof rec.kicker === 'string' && rec.kicker.trim()
              ? stripSsmlTags(rec.kicker)
              : typeof rec.title === 'string' && rec.title.trim()
                ? stripSsmlTags(rec.title)
                : `शॉट ${idx + 1}`,
          );
          const rawSceneType =
            typeof rec.scene_type === 'string' && rec.scene_type.trim()
              ? rec.scene_type.trim()
              : typeof rec.visual === 'string' && rec.visual.trim()
                ? rec.visual.trim()
                : '';
          const sceneType = mapToV3SceneType(rawSceneType, idx, arr.length);
          const rawCameraMove =
            typeof rec.camera_move === 'string' ? rec.camera_move.trim().toLowerCase() : '';
          const cameraMove: V3CameraMove = VALID_V3_CAMERA_MOVES.has(rawCameraMove)
            ? (rawCameraMove as V3CameraMove)
            : V3_CAMERA_MOVES[idx % V3_CAMERA_MOVES.length];
          const houses =
            visualPreset === 'vedic_astrology' && Array.isArray(rec.houses)
              ? Array.from(
                  new Set(
                    rec.houses
                      .map((n) => Number(n))
                      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12),
                  ),
                )
              : [];
          const rawAccent =
            typeof rec.accent_keyword === 'string' && rec.accent_keyword.trim()
              ? rec.accent_keyword.trim()
              : '';
          const accentKeyword =
            visualPreset === 'vedic_astrology'
              ? inferAccentKeyword(`${rawAccent} ${kicker} ${narration} ${topic} ${cleanIdea}`)
              : rawAccent === 'wealth' || rawAccent === 'budh'
                ? (rawAccent as V3AccentKeyword)
                : 'budh';
          const defaultShotSec =
            scriptLength === 'long_3m' ? 6.5 : 5.0;
          const durationSec = normalizeV3DurationSec(
            rec.duration_sec ?? rec.durationSec ?? rec.duration,
            defaultShotSec,
          );

          // Parse optional one-shot 2D Master Blueprint spec (rec.blueprint or inline fields)
          const bpObj =
            rec.blueprint && typeof rec.blueprint === 'object' && !Array.isArray(rec.blueprint)
              ? (rec.blueprint as Record<string, unknown>)
              : null;
          const validBpSceneTypes: readonly BlueprintSceneType[] = [
            'cartoon_story',
            'comparison_card',
            'checklist',
            'diagram',
            'vedic_frame',
            'custom_frame',
            'custom',
          ];
          const validBpBackgrounds: readonly BlueprintBackgroundId[] = [
            'temple',
            'study_room',
            'cosmos',
            'minimal_studio',
            'office',
            'modern_office',
            'nature_hills',
            'nature_garden',
            'sunrise_peak',
            'classroom',
            'tech_lab',
            'home_living',
            'abstract_glow',
            'blank_canvas',
            'custom',
          ];
          const validBpStyles: readonly BlueprintCharacterStyle[] = [
            'illustrated',
            'cartoon',
            'stickman',
            'anime',
            'chibi',
            'corporate_flat',
            'sketch_doodle',
            'custom',
          ];
          const validBpRoles: readonly BlueprintCharacterRole[] = [
            'educator',
            'founder',
            'seeker',
            'student',
            'sage',
            'narrator',
          ];
          const validBpPoses: readonly BlueprintCharacterPose[] = [
            'standing',
            'seated',
            'meditating',
            'side_profile',
            'back_view',
            'dynamic',
          ];
          const validBpExprs: readonly BlueprintCharacterExpression[] = [
            'happy',
            'neutral',
            'thinking',
            'surprised',
            'confident',
            'calm',
            'serious',
          ];
          const validBpActions: readonly BlueprintCharacterAction[] = [
            'speaking',
            'walking',
            'running',
            'pointing',
            'thinking',
            'explaining',
            'meditating',
            'waving',
            'celebrating',
            'idle',
            'driving',
            'throwing',
            'reading',
            'working_laptop',
            'action_pose',
            'flying',
          ];
          const validBpPositions: readonly BlueprintCharacterPosition[] = ['left', 'center', 'right'];
          const validBpPropTypes: readonly BlueprintPropType[] = [
            'scroll',
            'book',
            'chart',
            'kundali_wheel',
            'diya',
            'lotus',
            'lightbulb',
            'trophy',
            'clock',
            'coins',
            'compass',
            'laptop',
            'smartphone',
            'scales_justice',
            'megaphone',
            'money_bag',
            'heart_pulse',
            'star_icon',
            'sparkles',
            'car',
            'suv',
            'bike',
            'doorway',
            'house',
            'table',
            'bed',
            'shop_counter',
            'bird',
            'tree',
            'castle',
            'rocket',
            'mountain',
            'crown',
            'gift_box',
            'plant',
            'custom',
          ];
          const validBpPropPositions: readonly BlueprintPropPosition[] = [
            'left',
            'center',
            'right',
            'top_left',
            'top_right',
          ];
          const validBpPropLayers: readonly BlueprintPropLayer[] = ['behind_character', 'front_overlay'];
          const validBpZLayers: readonly BlueprintCharacterZLayer[] = ['back', 'mid', 'front'];
          const validBpAgeGroups: readonly ('child' | 'teen' | 'youth' | 'adult' | 'elder')[] = ['child', 'teen', 'youth', 'adult', 'elder'];
          const validBpBodyBuilds: readonly BlueprintBodyBuild[] = ['slim', 'average', 'athletic', 'heavy'];
          const validBpSkinPresets: readonly BlueprintSkinTonePreset[] = ['fair', 'wheatish', 'medium', 'tan', 'dark'];
          const validBpHairStyles: readonly BlueprintHairStyle[] = ['short', 'medium', 'spiky', 'long', 'bun', 'ponytail', 'curly', 'bald', 'turban', 'traditional_shikha'];
          const validBpBeardStyles: readonly BlueprintBeardStyle[] = ['none', 'stubble', 'full_beard', 'mustache'];
          const validBpOutfitTypes: readonly BlueprintOutfitType[] = [
            'kurta',
            'kurta_pajama',
            'hoodie',
            'suit',
            'formal_suit',
            'saree',
            'salwar_suit',
            'casual_tee',
            'casual_tshirt',
            'robe',
            'lab_coat',
            'doctor_coat',
            'police_uniform',
            'sports_jersey',
            'apron_shopkeeper',
            'school_uniform',
            'armor_fantasy',
          ];
          const validBpHeadgear: readonly BlueprintHeadgearType[] = ['none', 'police_cap', 'helmet', 'turban', 'crown', 'cap', 'headband'];
          const validBpEyewear: readonly BlueprintEyewearType[] = ['none', 'glasses', 'sunglasses'];
          const validBpHeldProps: readonly BlueprintHeldPropType[] = [
            'none',
            'phone',
            'book',
            'laptop',
            'bag',
            'mic',
            'stick',
            'tool',
            'sword',
            'trishul',
            'bow',
            'shield',
            'diya',
            'lotus',
            'wand',
          ];
          const validBpCameraAngles: readonly BlueprintCameraAngle[] = [
            'wide',
            'medium',
            'close_up',
            'low_angle',
            'over_shoulder',
            'eye_level',
            'top_bird_eye',
            'high_angle',
            'low_angle_hero',
            'dutch_tilt',
            'orbit360',
          ];
          const validBpFocusTargets: readonly BlueprintFocusTarget[] = [
            'left',
            'center',
            'right',
            'prop',
          ];
          const validBpLightingMoods: readonly BlueprintLightingMood[] = [
            'auto',
            'daylight',
            'golden_hour',
            'dramatic_night',
            'neon',
            'divine_glow',
          ];
          const validBpFacialExpressions: readonly BlueprintFacialExpression[] = [
            'neutral',
            'happy',
            'laughing',
            'shocked',
            'angry',
            'sad',
            'focused',
            'confident',
          ];
          const validBpMouthModes: readonly BlueprintMouthMode[] = [
            'auto_lipsync',
            'closed',
            'smile',
            'open',
            'surprised',
            'laugh',
          ];
          const validBpDepthPresets: readonly BlueprintDepthPreset[] = [
            'flat_2d',
            'subtle_parallax',
            'cinema_25d',
            'deep_diorama',
            'isometric_stage',
          ];
          const validBpEasings: readonly BlueprintMotionEasing[] = [
            'linear',
            'ease_in',
            'ease_out',
            'ease_in_out',
            'bounce',
            'ease_out_cubic',
            'ease_in_out_cubic',
            'spring_soft',
            'snappy_expo',
          ];
          const validBpCaptionAligns: readonly BlueprintCaptionAlign[] = ['left', 'center', 'right'];
          const validBpCaptionVariants: readonly BlueprintCaptionVariant[] = [
            'glass_cinema',
            'neon_pill',
            'clean_subtitle',
            'comic_bubble',
            'minimal_bar',
            'none',
            'pill',
            'box',
            'subtitle',
            'minimal',
            'outline',
            'karaoke_bar',
          ];
          void validBpCaptionVariants;
          const validBpHandGestures: readonly BlueprintHandGesture[] = [
            'none',
            'pointing',
            'explaining',
            'namaste',
            'thumbs_up',
            'thinking_chin',
            'holding_prop',
          ];
          const validBpAmbientEffects: readonly BlueprintAmbientEffect[] = [
            'none',
            'sun_dust',
            'rain',
            'snow',
            'sparks',
            'petals',
            'speed_lines',
            'flower_shower',
            'lightning',
            'fireflies',
            'divine_aura',
            'confetti',
            'mist',
          ];
          const validBpTransitions: readonly BlueprintTransitionType[] = [
            'cut',
            'smooth_fade',
            'slide_left',
            'zoom_through',
            'flash_impact',
            'iris_circle',
            'wipe_right',
            'wipe_up',
            'blur_dissolve',
            'glitch_cut',
            'whip_pan',
          ];
          const validBpVoiceProfiles: readonly BlueprintVoiceProfile[] = [
            'male_deep',
            'male_youth',
            'male_elder',
            'female_warm',
            'female_bright',
            'child_voice',
          ];
          const pickValid = <T extends string>(v: unknown, list: readonly T[]): T | undefined => {
            if (typeof v !== 'string') return undefined;
            const norm = v.trim().toLowerCase().replace(/[\s-]+/g, '_');
            return (list as readonly string[]).includes(norm) ? (norm as T) : undefined;
          };

          let parsedBlueprintShot: BlueprintShotSpec | undefined;
          const rawBpSource = bpObj || (rec.background || Array.isArray(rec.characters) ? rec : null);
          if (rawBpSource) {
            const rawBgStr =
              typeof rawBpSource.background === 'string' ? rawBpSource.background.trim() : '';
            const pickedBg = pickValid(rawBgStr, validBpBackgrounds);
            const bpBg: BlueprintBackgroundId =
              pickedBg || (rawBgStr.length >= 3 ? 'custom' : 'minimal_studio');
            const bpScenePrompt =
              typeof rawBpSource.customScenePrompt === 'string' && rawBpSource.customScenePrompt.trim()
                ? rawBpSource.customScenePrompt.trim().slice(0, 140)
                : !pickedBg && rawBgStr.length >= 3 && rawBgStr.toLowerCase() !== 'custom'
                  ? rawBgStr.slice(0, 140)
                  : undefined;

            const bpChars: BlueprintCharacterSpec[] | undefined = Array.isArray(rawBpSource.characters)
              ? rawBpSource.characters
                  .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxCharactersPerShot)
                  .map((c, cIdx): BlueprintCharacterSpec | null => {
                    if (!c || typeof c !== 'object') return null;
                    const co = c as Record<string, unknown>;
                    const characterPreset = pickValid(
                      co.characterPreset,
                      BLUEPRINT_CHARACTER_PRESETS as readonly BlueprintCharacterPreset[],
                    );
                    const presetDefaults = characterPreset
                      ? CHARACTER_PRESET_SPECS[characterPreset]
                      : undefined;
                    const facialExpression = pickValid(co.facialExpression, validBpFacialExpressions);
                    const handGesture = pickValid(co.handGesture, validBpHandGestures);
                    const zLayer = pickValid(co.zLayer, validBpZLayers);
                    const insideProp = typeof co.insideProp === 'boolean' ? co.insideProp : undefined;
                    const ageGroup = pickValid(co.ageGroup, validBpAgeGroups);
                    const bodyBuild = pickValid(co.bodyBuild, validBpBodyBuilds);
                    const hairStyle = pickValid(co.hairStyle, validBpHairStyles);
                    const beardStyle = pickValid(co.beardStyle, validBpBeardStyles);
                    const outfitType = pickValid(co.outfitType, validBpOutfitTypes);
                    const headgear = pickValid(co.headgear, validBpHeadgear);
                    const eyewear = pickValid(co.eyewear, validBpEyewear);
                    const heldProp = pickValid(co.heldProp, validBpHeldProps);
                    const skinTone =
                      typeof co.skinTone === 'string' &&
                      /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(co.skinTone.trim())
                        ? co.skinTone.trim()
                        : pickValid(co.skinTone, validBpSkinPresets);
                    const charScale =
                      typeof co.scale === 'number' && Number.isFinite(co.scale)
                        ? clampUnifiedCharScale(co.scale)
                        : presetDefaults?.scale;
                    const rawCharId = typeof co.characterId === 'string' ? co.characterId : '';
                    const characterId = rawCharId
                      .toLowerCase()
                      .trim()
                      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
                      .replace(/^_+|_+$/g, '')
                      .slice(0, 40) || undefined;
                    const voiceProfile =
                      pickValid(co.voiceProfile, validBpVoiceProfiles) ||
                      presetDefaults?.voiceProfile;
                    const voicePitch =
                      typeof co.voicePitch === 'number' && Number.isFinite(co.voicePitch)
                        ? clampUnifiedVoicePitch(co.voicePitch)
                        : undefined;
                    const voiceRate =
                      typeof co.voiceRate === 'number' && Number.isFinite(co.voiceRate)
                        ? clampUnifiedVoiceRate(co.voiceRate)
                        : undefined;
                    const rawSprite = typeof co.spriteUrl === 'string' ? co.spriteUrl.trim() : '';
                    const safeSprite =
                      rawSprite &&
                      rawSprite.length <= 450_000 &&
                      (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(rawSprite) ||
                        /^https:\/\/[^\s"'<>]+$/i.test(rawSprite))
                        ? rawSprite
                        : undefined;
                    const sanitizedCharCustomShapes = sanitizeBlueprintCustomShapes(
                      co.customShapes,
                      'entity',
                    );
                    const mouthMode = pickValid(co.mouthMode, validBpMouthModes);
                    const assetRef =
                      typeof co.assetRef === 'string' && co.assetRef.trim()
                        ? co.assetRef.trim().slice(0, 64)
                        : undefined;
                    const clampNum = (v: unknown, min: number, max: number, digits = 3): number | undefined =>
                      typeof v === 'number' && Number.isFinite(v)
                        ? Number(Math.max(min, Math.min(max, v)).toFixed(digits))
                        : undefined;
                    const eyebrowAngle = clampNum(co.eyebrowAngle, -1, 1, 2);
                    const eyeOpenness = clampNum(co.eyeOpenness, 0, 1.35, 2);
                    const eyeLookX = clampNum(co.eyeLookX, -1, 1, 2);
                    const eyeLookY = clampNum(co.eyeLookY, -1, 1, 2);
                    const headTiltDeg = clampNum(co.headTiltDeg, -35, 35, 1);
                    const torsoLeanDeg = clampNum(co.torsoLeanDeg, -25, 25, 1);
                    const leftArmDeg = clampNum(co.leftArmDeg, -140, 140, 1);
                    const rightArmDeg = clampNum(co.rightArmDeg, -140, 140, 1);
                    const charX = clampNum(co.x, -0.2, 1.2, 3);
                    const charY = clampNum(co.y, 0.05, 1.1, 3);
                    const charW = clampNum(co.width, 0.08, 1.2, 3);
                    const charH = clampNum(co.height, 0.12, 1.2, 3);
                    const charFromX = clampNum(co.fromX, -0.3, 1.3, 3);
                    const charFromY = clampNum(co.fromY, -0.2, 1.2, 3);
                    const charToX = clampNum(co.toX, -0.3, 1.3, 3);
                    const charToY = clampNum(co.toY, -0.2, 1.2, 3);
                    const charRotDeg = clampNum(co.rotationDeg, -360, 360, 1);
                    const charTurnDeg =
                      typeof co.turnDeg === 'number' && Number.isFinite(co.turnDeg)
                        ? Number(((((co.turnDeg % 360) + 360) % 360)).toFixed(2))
                        : undefined;

                    return {
                      ...(typeof co.id === 'string' && co.id.trim() ? { id: co.id.trim().slice(0, 32) } : {}),
                      ...(characterId ? { characterId } : {}),
                      ...(assetRef ? { assetRef } : {}),
                      ...(characterPreset ? { characterPreset } : {}),
                      ...(typeof co.name === 'string' && co.name.trim()
                        ? { name: co.name.trim().slice(0, 32) }
                        : {}),
                      ...(voiceProfile ? { voiceProfile } : {}),
                      ...(voicePitch !== undefined ? { voicePitch } : {}),
                      ...(voiceRate !== undefined ? { voiceRate } : {}),
                      role:
                        pickValid(co.role, validBpRoles) ||
                        presetDefaults?.role ||
                        (visualPreset === 'vedic_astrology' ? 'sage' : 'educator'),
                      style:
                        pickValid(co.style, validBpStyles) ||
                        presetDefaults?.style ||
                        'illustrated',
                      pose: pickValid(co.pose, validBpPoses) || 'standing',
                      expression: pickValid(co.expression, validBpExprs) || 'happy',
                      ...(facialExpression ? { facialExpression } : {}),
                      ...(eyebrowAngle !== undefined ? { eyebrowAngle } : {}),
                      ...(eyeOpenness !== undefined ? { eyeOpenness } : {}),
                      ...(eyeLookX !== undefined ? { eyeLookX } : {}),
                      ...(eyeLookY !== undefined ? { eyeLookY } : {}),
                      ...(mouthMode ? { mouthMode } : {}),
                      ...(headTiltDeg !== undefined ? { headTiltDeg } : {}),
                      ...(torsoLeanDeg !== undefined ? { torsoLeanDeg } : {}),
                      ...(leftArmDeg !== undefined ? { leftArmDeg } : {}),
                      ...(rightArmDeg !== undefined ? { rightArmDeg } : {}),
                      ...(typeof co.autoLimbs === 'boolean' ? { autoLimbs: co.autoLimbs } : {}),
                      ...(handGesture ? { handGesture } : {}),
                      action: pickValid(co.action, validBpActions) || (cIdx === 0 ? 'speaking' : 'thinking'),
                      position: pickValid(co.position, validBpPositions) || (cIdx === 0 ? 'left' : 'right'),
                      ...(charX !== undefined ? { x: charX } : {}),
                      ...(charY !== undefined ? { y: charY } : {}),
                      ...(charW !== undefined ? { width: charW } : {}),
                      ...(charH !== undefined ? { height: charH } : {}),
                      ...(charFromX !== undefined ? { fromX: charFromX } : {}),
                      ...(charFromY !== undefined ? { fromY: charFromY } : {}),
                      ...(charToX !== undefined ? { toX: charToX } : {}),
                      ...(charToY !== undefined ? { toY: charToY } : {}),
                      ...(pickValid(co.travelEasing, validBpEasings)
                        ? { travelEasing: pickValid(co.travelEasing, validBpEasings) }
                        : {}),
                      ...(charRotDeg !== undefined ? { rotationDeg: charRotDeg } : {}),
                      ...(charTurnDeg !== undefined ? { turnDeg: charTurnDeg } : {}),
                      ...(co.facing === 'left' || co.facing === 'right' || co.facing === 'back'
                        ? { facing: co.facing }
                        : {}),
                      ...(zLayer ? { zLayer } : {}),
                      ...(insideProp !== undefined ? { insideProp } : {}),
                      ...(charScale !== undefined ? { scale: charScale } : {}),
                      ...(typeof co.outfitColor === 'string' && /^#[0-9a-f]{6}$/i.test(co.outfitColor.trim())
                        ? { outfitColor: co.outfitColor.trim() }
                        : {}),
                      ...(typeof co.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(co.accentColor.trim())
                        ? { accentColor: co.accentColor.trim() }
                        : {}),
                      ...(skinTone ? { skinTone } : {}),
                      ...(ageGroup ? { ageGroup } : {}),
                      ...(bodyBuild ? { bodyBuild } : {}),
                      ...(hairStyle ? { hairStyle } : {}),
                      ...(typeof co.hairColor === 'string' && /^#[0-9a-f]{6}$/i.test(co.hairColor.trim())
                        ? { hairColor: co.hairColor.trim() }
                        : {}),
                      ...(beardStyle ? { beardStyle } : {}),
                      ...(outfitType ? { outfitType } : {}),
                      ...(typeof co.topColor === 'string' && /^#[0-9a-f]{6}$/i.test(co.topColor.trim())
                        ? { topColor: co.topColor.trim() }
                        : {}),
                      ...(typeof co.bottomColor === 'string' && /^#[0-9a-f]{6}$/i.test(co.bottomColor.trim())
                        ? { bottomColor: co.bottomColor.trim() }
                        : {}),
                      ...(headgear ? { headgear } : {}),
                      ...(eyewear ? { eyewear } : {}),
                      ...(heldProp ? { heldProp } : {}),
                      ...(co.appearance && typeof co.appearance === 'object' && !Array.isArray(co.appearance)
                        ? { appearance: co.appearance as BlueprintCharacterSpec['appearance'] }
                        : {}),
                      ...(sanitizedCharCustomShapes && sanitizedCharCustomShapes.length > 0
                        ? { customShapes: sanitizedCharCustomShapes }
                        : {}),
                      ...(safeSprite ? { spriteUrl: safeSprite } : {}),
                    };
                  })
                  .filter((c): c is BlueprintCharacterSpec => Boolean(c))
              : undefined;

            const bpProps: BlueprintPropSpec[] | undefined = Array.isArray(rawBpSource.props)
              ? rawBpSource.props
                  .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxPropsPerShot)
                  .map((p, pIdx): BlueprintPropSpec | null => {
                    if (!p || typeof p !== 'object') return null;
                    const po = p as Record<string, unknown>;
                    const pType = pickValid(po.type, validBpPropTypes);
                    if (!pType) return null;
                    const pLayer = pickValid(po.layer, validBpPropLayers);
                    const pScale =
                      typeof po.scale === 'number' && Number.isFinite(po.scale)
                        ? clampUnifiedPropScale(po.scale)
                        : undefined;
                    const pAssetRef =
                      typeof po.assetRef === 'string' && po.assetRef.trim()
                        ? po.assetRef.trim().slice(0, 64)
                        : undefined;
                    const sanitizedPropShapes = sanitizeBlueprintCustomShapes(
                      po.customShapes ?? po.shapes,
                      'entity',
                    );
                    const pHouseMarkers =
                      po.houseMarkers && typeof po.houseMarkers === 'object' && !Array.isArray(po.houseMarkers)
                        ? (po.houseMarkers as Record<string, string[]>)
                        : undefined;
                    const pNum = (v: unknown, min: number, max: number): number | undefined =>
                      typeof v === 'number' && Number.isFinite(v)
                        ? Number(Math.max(min, Math.min(max, v)).toFixed(3))
                        : undefined;
                    const px = pNum(po.x, -0.2, 1.2);
                    const py = pNum(po.y, 0.02, 1.1);
                    const pw = pNum(po.width, 0.06, 1.2);
                    const ph = pNum(po.height, 0.06, 1.2);
                    const pFromX = pNum(po.fromX, -0.3, 1.3);
                    const pFromY = pNum(po.fromY, -0.2, 1.2);
                    const pToX = pNum(po.toX, -0.3, 1.3);
                    const pToY = pNum(po.toY, -0.2, 1.2);
                    const pRot = pNum(po.rotationDeg, -180, 180);
                    return {
                      type: pType,
                      ...(pAssetRef ? { assetRef: pAssetRef } : {}),
                      ...(typeof po.propId === 'string' && po.propId.trim()
                        ? {
                            propId: po.propId
                              .trim()
                              .toLowerCase()
                              .replace(/[^a-z0-9_\-\u0900-\u097f]+/gi, '_')
                              .replace(/^_+|_+$/g, '')
                              .slice(0, 40),
                          }
                        : {}),
                      position: pickValid(po.position, validBpPropPositions) || (pIdx === 0 ? 'right' : 'top_right'),
                      ...(px !== undefined ? { x: px } : {}),
                      ...(py !== undefined ? { y: py } : {}),
                      ...(pw !== undefined ? { width: pw } : {}),
                      ...(ph !== undefined ? { height: ph } : {}),
                      ...(pFromX !== undefined ? { fromX: pFromX } : {}),
                      ...(pFromY !== undefined ? { fromY: pFromY } : {}),
                      ...(pToX !== undefined ? { toX: pToX } : {}),
                      ...(pToY !== undefined ? { toY: pToY } : {}),
                      ...(pickValid(po.travelEasing, validBpEasings)
                        ? { travelEasing: pickValid(po.travelEasing, validBpEasings) }
                        : {}),
                      ...(pRot !== undefined ? { rotationDeg: pRot } : {}),
                      ...(pScale !== undefined ? { scale: pScale } : {}),
                      ...(pLayer ? { layer: pLayer } : {}),
                      ...(typeof po.openDoor === 'boolean' ? { openDoor: po.openDoor } : {}),
                      ...(typeof po.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(po.accentColor.trim())
                        ? { accentColor: po.accentColor.trim() }
                        : {}),
                      ...(typeof po.secondaryColor === 'string' && /^#[0-9a-f]{6}$/i.test(po.secondaryColor.trim())
                        ? { secondaryColor: po.secondaryColor.trim() }
                        : {}),
                      ...(typeof po.label === 'string' && po.label.trim()
                        ? { label: po.label.trim().slice(0, 32) }
                        : {}),
                      ...(Array.isArray(po.highlights)
                        ? {
                            highlights: po.highlights
                              .map((n) => Number(n))
                              .filter((n) => Number.isFinite(n) && n >= 0 && n <= 99)
                              .slice(0, 12),
                          }
                        : {}),
                      ...(Array.isArray(po.markers)
                        ? {
                            markers: po.markers
                              .map((m) => String(m ?? '').trim().slice(0, 24))
                              .filter(Boolean)
                              .slice(0, 8),
                          }
                        : {}),
                      ...(pHouseMarkers ? { houseMarkers: pHouseMarkers } : {}),
                      ...(Array.isArray(po.values)
                        ? {
                            values: po.values
                              .map((v) => Number(v))
                              .filter((v) => Number.isFinite(v))
                              .slice(0, 8),
                          }
                        : {}),
                      ...(typeof po.carryState === 'boolean' ? { carryState: po.carryState } : {}),
                      ...(sanitizedPropShapes && sanitizedPropShapes.length > 0
                        ? { customShapes: sanitizedPropShapes }
                        : {}),
                    };
                  })
                  .filter((p): p is BlueprintPropSpec => Boolean(p))
              : undefined;

            const rawItems = Array.isArray(rawBpSource.items)
              ? rawBpSource.items
                  .map((x) => (typeof x === 'string' ? x.trim().slice(0, 84) : ''))
                  .filter(Boolean)
                  .slice(0, 5)
              : undefined;
            const leftText =
              typeof rawBpSource.leftText === 'string' && rawBpSource.leftText.trim()
                ? rawBpSource.leftText.trim().slice(0, 96)
                : undefined;
            const rightText =
              typeof rawBpSource.rightText === 'string' && rawBpSource.rightText.trim()
                ? rawBpSource.rightText.trim().slice(0, 96)
                : undefined;
            const highlightCallout =
              typeof rawBpSource.highlightCallout === 'string' && rawBpSource.highlightCallout.trim()
                ? rawBpSource.highlightCallout.trim().slice(0, 96)
                : undefined;

            let bpSceneType = pickValid(rawBpSource.sceneType, validBpSceneTypes) || 'cartoon_story';
            // Prevent empty or half-empty dark card boxes when AI picks a card sceneType without real content
            if (
              (bpSceneType === 'comparison_card' && (!leftText || !rightText)) ||
              ((bpSceneType === 'checklist' || bpSceneType === 'diagram') && (!rawItems || rawItems.length < 2))
            ) {
              bpSceneType = 'cartoon_story';
            }
            const isOpenStoryScene =
              bpSceneType === 'cartoon_story' || bpSceneType === 'custom' || bpSceneType === 'custom_frame';

            const rawCamObj =
              rawBpSource.camera && typeof rawBpSource.camera === 'object'
                ? (rawBpSource.camera as Record<string, unknown>)
                : undefined;
            const scriptCameraCue = inferCameraPresetFromScriptCue(
              [narration, bpScenePrompt, typeof rec.visual === 'string' ? rec.visual : '']
                .filter(Boolean)
                .join(' '),
            );
            const rawAngleCand =
              normalizeCameraAngleAlias(
                typeof rawBpSource.cameraAngle === 'string'
                  ? rawBpSource.cameraAngle
                  : typeof rawCamObj?.cameraAngle === 'string'
                    ? rawCamObj.cameraAngle
                    : typeof rawCamObj?.angle === 'string'
                      ? rawCamObj.angle
                      : undefined,
              ) || pickValid(rawBpSource.cameraAngle ?? rawCamObj?.cameraAngle, validBpCameraAngles);
            const bpCameraAngle =
              rawAngleCand && rawAngleCand !== 'eye_level'
                ? rawAngleCand
                : scriptCameraCue?.cameraAngle || rawAngleCand;
            const bpCameraZoomRaw =
              typeof rawBpSource.cameraZoom === 'number' && Number.isFinite(rawBpSource.cameraZoom)
                ? rawBpSource.cameraZoom
                : typeof rawCamObj?.zoom === 'number' && Number.isFinite(rawCamObj.zoom)
                  ? rawCamObj.zoom
                  : undefined;
            const bpCameraZoom =
              bpCameraZoomRaw !== undefined
                ? Number(Math.max(0.6, Math.min(3.5, bpCameraZoomRaw)).toFixed(2))
                : undefined;
            const bpPitchDegRaw =
              typeof rawBpSource.pitchDeg === 'number' && Number.isFinite(rawBpSource.pitchDeg)
                ? rawBpSource.pitchDeg
                : typeof rawCamObj?.pitchDeg === 'number' && Number.isFinite(rawCamObj.pitchDeg)
                  ? rawCamObj.pitchDeg
                  : scriptCameraCue?.pitchDeg;
            const bpRollDegRaw =
              typeof rawBpSource.rollDeg === 'number' && Number.isFinite(rawBpSource.rollDeg)
                ? rawBpSource.rollDeg
                : typeof rawCamObj?.rollDeg === 'number' && Number.isFinite(rawCamObj.rollDeg)
                  ? rawCamObj.rollDeg
                  : scriptCameraCue?.rollDeg;
            const bpOrbitDegRaw =
              typeof rawBpSource.orbitDeg === 'number' && Number.isFinite(rawBpSource.orbitDeg)
                ? rawBpSource.orbitDeg
                : typeof rawCamObj?.orbitDeg === 'number' && Number.isFinite(rawCamObj.orbitDeg)
                  ? rawCamObj.orbitDeg
                  : undefined;
            const bpFromOrbitRaw =
              typeof rawBpSource.fromOrbitDeg === 'number' && Number.isFinite(rawBpSource.fromOrbitDeg)
                ? rawBpSource.fromOrbitDeg
                : typeof rawCamObj?.fromOrbitDeg === 'number' && Number.isFinite(rawCamObj.fromOrbitDeg)
                  ? rawCamObj.fromOrbitDeg
                  : scriptCameraCue?.fromOrbitDeg;
            const bpToOrbitRaw =
              typeof rawBpSource.toOrbitDeg === 'number' && Number.isFinite(rawBpSource.toOrbitDeg)
                ? rawBpSource.toOrbitDeg
                : typeof rawCamObj?.toOrbitDeg === 'number' && Number.isFinite(rawCamObj.toOrbitDeg)
                  ? rawCamObj.toOrbitDeg
                  : scriptCameraCue?.toOrbitDeg;
            const bpTargetXRaw =
              typeof rawBpSource.targetX === 'number' && Number.isFinite(rawBpSource.targetX)
                ? rawBpSource.targetX
                : typeof rawBpSource.orbitTargetX === 'number' && Number.isFinite(rawBpSource.orbitTargetX)
                  ? rawBpSource.orbitTargetX
                  : typeof rawCamObj?.targetX === 'number' && Number.isFinite(rawCamObj.targetX)
                    ? rawCamObj.targetX
                    : undefined;
            const bpTargetYRaw =
              typeof rawBpSource.targetY === 'number' && Number.isFinite(rawBpSource.targetY)
                ? rawBpSource.targetY
                : typeof rawBpSource.orbitTargetY === 'number' && Number.isFinite(rawBpSource.orbitTargetY)
                  ? rawBpSource.orbitTargetY
                  : typeof rawCamObj?.targetY === 'number' && Number.isFinite(rawCamObj.targetY)
                    ? rawCamObj.targetY
                    : undefined;
            const bpFocusTarget = pickValid(rawBpSource.focusTarget, validBpFocusTargets);
            const bpLightingMood = pickValid(rawBpSource.lightingMood, validBpLightingMoods);
            const bpAmbientEffect = pickValid(rawBpSource.ambientEffect, validBpAmbientEffects);
            const bpTransition = pickValid(rawBpSource.transition, validBpTransitions);
            const bpDepthPreset = pickValid(rawBpSource.depthPreset, validBpDepthPresets);
            const bpEasing = pickValid(rawBpSource.easing, validBpEasings);
            const bpCanvasBase = sanitizeBlueprintColorValue(
              rawBpSource.canvasBaseColor ?? rawBpSource.canvasColor,
              false,
            );
            const bpCanvasGrad = sanitizeBlueprintShapeGradient(rawBpSource.canvasGradient);
            const bpBgAssetRef =
              typeof rawBpSource.backgroundAssetRef === 'string' && rawBpSource.backgroundAssetRef.trim()
                ? rawBpSource.backgroundAssetRef.trim().slice(0, 64)
                : undefined;
            const bpSanitizedBgShapes = sanitizeBlueprintCustomShapes(
              rawBpSource.backgroundShapes,
              'background',
            );
            const bpSanitizedLayers = sanitizeBlueprintCustomLayers(rawBpSource.layers);
            const bpCaptionAlign = pickValid(rawBpSource.captionAlign, validBpCaptionAligns);
            const bpCaptionVariant = normalizeBlueprintCaptionVariant(rawBpSource.captionVariant);
            const bpCaptionBg = sanitizeBlueprintColorValue(rawBpSource.captionBgColor, true);
            const bpCaptionText = sanitizeBlueprintColorValue(rawBpSource.captionTextColor, false);
            const bpCaptionHi = sanitizeBlueprintColorValue(rawBpSource.captionHighlightColor, false);
            const bpCaptionBorder = sanitizeBlueprintColorValue(rawBpSource.captionBorderColor, true);

            const isNarrator = Boolean(rawBpSource.isNarrator === true || rec.isNarrator === true);
            const rawSpk =
              rawBpSource.speaker === 'male' || rawBpSource.speaker === 'female'
                ? rawBpSource.speaker
                : rec.speaker === 'male' || rec.speaker === 'female'
                  ? rec.speaker
                  : undefined;
            let bpSpeaker: 'male' | 'female' | undefined = rawSpk;
            if (!isNarrator && bpChars && bpChars.length > 0) {
              const allMale = bpChars.every(
                (c) =>
                  c.appearance?.gender === 'male' ||
                  c.role === 'sage' ||
                  (c.appearance?.beardStyle && c.appearance.beardStyle !== 'none'),
              );
              const allFemale = bpChars.every(
                (c) => c.appearance?.gender === 'female' || c.appearance?.outfitType === 'saree',
              );
              if (allMale) bpSpeaker = 'male';
              else if (allFemale) bpSpeaker = 'female';
            }

            const rawBpSpeakerCharId =
              typeof rawBpSource.speakerCharacterId === 'string'
                ? rawBpSource.speakerCharacterId
                : typeof rec.speakerCharacterId === 'string'
                  ? rec.speakerCharacterId
                  : '';
            const bpSpeakerCharacterId = rawBpSpeakerCharId
              .toLowerCase()
              .trim()
              .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
              .replace(/^_+|_+$/g, '')
              .slice(0, 40) || undefined;

            parsedBlueprintShot = {
              narration,
              durationSec,
              sceneType: bpSceneType,
              background: bpBg,
              ...(bpCanvasBase ? { canvasBaseColor: bpCanvasBase } : {}),
              ...(bpCanvasGrad ? { canvasGradient: bpCanvasGrad } : {}),
              ...(bpBgAssetRef ? { backgroundAssetRef: bpBgAssetRef } : {}),
              ...(bpScenePrompt ? { customScenePrompt: bpScenePrompt } : {}),
              ...(bpSanitizedBgShapes && bpSanitizedBgShapes.length > 0
                ? { backgroundShapes: bpSanitizedBgShapes }
                : {}),
              ...(bpSanitizedLayers && bpSanitizedLayers.length > 0
                ? { layers: bpSanitizedLayers }
                : {}),
              ...(bpDepthPreset ? { depthPreset: bpDepthPreset } : {}),
              ...(bpEasing ? { easing: bpEasing } : {}),
              ...(typeof rawBpSource.captionAutoShrink === 'boolean'
                ? { captionAutoShrink: rawBpSource.captionAutoShrink }
                : {}),
              ...(typeof rawBpSource.holdEndSec === 'number' && Number.isFinite(rawBpSource.holdEndSec)
                ? { holdEndSec: Number(Math.max(0, Math.min(4, rawBpSource.holdEndSec)).toFixed(3)) }
                : {}),
              ...(typeof rawBpSource.hideHud === 'boolean' ? { hideHud: rawBpSource.hideHud } : {}),
              ...(typeof rawBpSource.hideTitle === 'boolean' ? { hideTitle: rawBpSource.hideTitle } : {}),
              ...(typeof rawBpSource.captionX === 'number' && Number.isFinite(rawBpSource.captionX)
                ? { captionX: Number(Math.max(0.1, Math.min(0.9, rawBpSource.captionX)).toFixed(3)) }
                : {}),
              ...(typeof rawBpSource.captionY === 'number' && Number.isFinite(rawBpSource.captionY)
                ? { captionY: Number(Math.max(0.12, Math.min(0.92, rawBpSource.captionY)).toFixed(3)) }
                : {}),
              ...(typeof rawBpSource.captionWidth === 'number' && Number.isFinite(rawBpSource.captionWidth)
                ? { captionWidth: Number(Math.max(0.3, Math.min(0.96, rawBpSource.captionWidth)).toFixed(3)) }
                : {}),
              ...(bpCaptionAlign ? { captionAlign: bpCaptionAlign } : {}),
              ...(bpCaptionVariant ? { captionVariant: bpCaptionVariant } : {}),
              ...(bpCaptionBg ? { captionBgColor: bpCaptionBg } : {}),
              ...(bpCaptionText ? { captionTextColor: bpCaptionText } : {}),
              ...(bpCaptionHi ? { captionHighlightColor: bpCaptionHi } : {}),
              ...(bpCaptionBorder ? { captionBorderColor: bpCaptionBorder } : {}),
              ...(typeof rawBpSource.captionBorderRadius === 'number' && Number.isFinite(rawBpSource.captionBorderRadius)
                ? { captionBorderRadius: Number(Math.max(0, Math.min(48, rawBpSource.captionBorderRadius)).toFixed(1)) }
                : {}),
              ...(typeof rawBpSource.captionFontSize === 'number' && Number.isFinite(rawBpSource.captionFontSize)
                ? { captionFontSize: Number(Math.max(0.65, Math.min(1.6, rawBpSource.captionFontSize)).toFixed(2)) }
                : {}),
              ...(typeof rawBpSource.hideCaption === 'boolean' ? { hideCaption: rawBpSource.hideCaption } : {}),
              ...(bpChars && bpChars.length > 0 ? { characters: bpChars } : {}),
              ...(bpProps && bpProps.length > 0 ? { props: bpProps } : {}),
              cameraMove:
                scriptCameraCue?.cameraMove === 'orbit360' &&
                !rawBpSource.cameraAngle &&
                !rawCamObj?.cameraAngle
                  ? ('orbit360' as V3CameraMove)
                  : cameraMove,
              ...(bpCameraAngle ? { cameraAngle: bpCameraAngle } : {}),
              ...(bpCameraZoom !== undefined ? { cameraZoom: bpCameraZoom } : {}),
              ...(bpPitchDegRaw !== undefined
                ? { pitchDeg: Number(Math.max(-45, Math.min(60, bpPitchDegRaw)).toFixed(1)) }
                : {}),
              ...(bpRollDegRaw !== undefined
                ? { rollDeg: Number(Math.max(-25, Math.min(25, bpRollDegRaw)).toFixed(1)) }
                : {}),
              ...(bpOrbitDegRaw !== undefined
                ? { orbitDeg: Number(Math.max(-360, Math.min(360, bpOrbitDegRaw)).toFixed(1)) }
                : {}),
              ...(bpFromOrbitRaw !== undefined
                ? { fromOrbitDeg: Number(Math.max(-360, Math.min(360, bpFromOrbitRaw)).toFixed(1)) }
                : {}),
              ...(bpToOrbitRaw !== undefined
                ? { toOrbitDeg: Number(Math.max(-360, Math.min(360, bpToOrbitRaw)).toFixed(1)) }
                : {}),
              ...(bpTargetXRaw !== undefined
                ? { targetX: Number(Math.max(5, Math.min(95, bpTargetXRaw)).toFixed(1)) }
                : {}),
              ...(bpTargetYRaw !== undefined
                ? { targetY: Number(Math.max(10, Math.min(95, bpTargetYRaw)).toFixed(1)) }
                : {}),
              ...(rawBpSource.camera && typeof rawBpSource.camera === 'object'
                ? { camera: rawBpSource.camera as BlueprintShotSpec['camera'] }
                : {}),
              ...(Array.isArray(rawBpSource.cameraKeyframes) && rawBpSource.cameraKeyframes.length > 0
                ? { cameraKeyframes: rawBpSource.cameraKeyframes as BlueprintShotSpec['cameraKeyframes'] }
                : {}),
              ...(bpFocusTarget ? { focusTarget: bpFocusTarget } : {}),
              ...(bpLightingMood ? { lightingMood: bpLightingMood } : {}),
              ...(bpAmbientEffect ? { ambientEffect: bpAmbientEffect } : {}),
              ...(bpTransition ? { transition: bpTransition } : {}),
              captionText: caption,
              title: kicker,
              badge: kicker,
              ...(bpSpeaker ? { speaker: bpSpeaker } : {}),
              ...(bpSpeakerCharacterId ? { speakerCharacterId: bpSpeakerCharacterId } : {}),
              ...(isNarrator ? { isNarrator: true } : {}),
              ...(!isOpenStoryScene && rawItems && rawItems.length > 0 ? { items: rawItems } : {}),
              ...(!isOpenStoryScene && typeof rawBpSource.leftLabel === 'string' && rawBpSource.leftLabel.trim()
                ? { leftLabel: rawBpSource.leftLabel.trim().slice(0, 32) }
                : {}),
              ...(!isOpenStoryScene && leftText ? { leftText } : {}),
              ...(!isOpenStoryScene && typeof rawBpSource.rightLabel === 'string' && rawBpSource.rightLabel.trim()
                ? { rightLabel: rawBpSource.rightLabel.trim().slice(0, 32) }
                : {}),
              ...(!isOpenStoryScene && rightText ? { rightText } : {}),
              ...(highlightCallout ? { highlightCallout } : {}),
              ...(houses.length > 0 ? { houses } : {}),
            };
          }

          const resolvedSceneSpeaker: 'male' | 'female' | undefined =
            parsedBlueprintShot?.speaker ||
            (rec.speaker === 'male' || rec.speaker === 'female' ? rec.speaker : undefined);
          const resolvedSceneSpeakerCharacterId: string | undefined =
            parsedBlueprintShot?.speakerCharacterId ||
            (typeof rec.speakerCharacterId === 'string' && rec.speakerCharacterId.trim()
              ? rec.speakerCharacterId
                  .toLowerCase()
                  .trim()
                  .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
                  .replace(/^_+|_+$/g, '')
                  .slice(0, 40)
              : undefined);

          return {
            scene_type: sceneType,
            camera_move: cameraMove,
            duration_sec: durationSec,
            kicker,
            title: kicker,
            caption,
            narration,
            elevenlabs_script: ssml,
            visual: sceneType,
            durationSec,
            houses,
            accent_keyword: accentKeyword,
            ...(resolvedSceneSpeaker ? { speaker: resolvedSceneSpeaker } : {}),
            ...(resolvedSceneSpeakerCharacterId
              ? { speakerCharacterId: resolvedSceneSpeakerCharacterId }
              : {}),
            ...(parsedBlueprintShot
              ? {
                  customAnim: {
                    blueprintShot: parsedBlueprintShot,
                    summaryLabel: `Blueprint 2D · ${parsedBlueprintShot.sceneType || 'cartoon_story'}`,
                  },
                }
              : {}),
            slices: idx === 0 ? visualPresetObj.defaultSlices.map((s) => ({ ...s })) : [],
          };
        });

      const pass2AssetLib =
        parsed.assetLibrary && typeof parsed.assetLibrary === 'object' && !Array.isArray(parsed.assetLibrary)
          ? (parsed.assetLibrary as BlueprintAssetLibrary)
          : undefined;
      let mergedAssetLibrary: BlueprintAssetLibrary | undefined =
        forgedAssetLibrary || pass2AssetLib
          ? {
              backgrounds: {
                ...(forgedAssetLibrary?.backgrounds || {}),
                ...(pass2AssetLib?.backgrounds || {}),
              },
              characters: {
                ...(forgedAssetLibrary?.characters || {}),
                ...(pass2AssetLib?.characters || {}),
              },
              props: {
                ...(forgedAssetLibrary?.props || {}),
                ...(pass2AssetLib?.props || {}),
              },
            }
          : undefined;

      if (mergedAssetLibrary && !params.isStyleLocked) {
        mergedAssetLibrary = auditAndEnrichBespokeAssetLibrary(mergedAssetLibrary, {
          topic,
          visualPreset,
          primaryBg: params.activeStyle?.primaryBg,
          secondaryBg: params.activeStyle?.secondaryBg,
          accentGlow: params.activeStyle?.accentGlow,
        });
      }

      const rawDiverseScenes = enforceDurationAndWordBudget(
        enforceDiverseSceneVisuals(mappedScenes, topic, visualPreset),
        scriptLength,
      );
      const bpShotsToEnforce: BlueprintShotSpec[] = rawDiverseScenes.map(
        (sc) =>
          sc.customAnim?.blueprintShot || {
            narration: sc.narration,
            durationSec: sc.duration_sec,
            sceneType: 'cartoon_story',
            background: mergedAssetLibrary && !params.isStyleLocked ? 'blank_canvas' : 'minimal_studio',
            captionText: sc.caption,
            title: sc.title,
            badge: sc.kicker,
          },
      );
      const enforcedBpShots = mergedAssetLibrary
        ? enforceAntiBypassBespokeMapping(bpShotsToEnforce, mergedAssetLibrary, {
            respectStyleLock: Boolean(params.isStyleLocked),
          })
        : bpShotsToEnforce;
      const diverseScenes = rawDiverseScenes.map((sc, idx) => ({
        ...sc,
        customAnim: {
          ...(sc.customAnim || {}),
          blueprintShot: enforcedBpShots[idx] || sc.customAnim?.blueprintShot,
          summaryLabel:
            sc.customAnim?.summaryLabel ||
            `Blueprint 2D · ${enforcedBpShots[idx]?.sceneType || 'cartoon_story'}`,
        },
      }));

      const combinedNarration = diverseScenes.map((s) => s.narration).filter(Boolean).join(' ').trim();
      const combinedEleven = diverseScenes
        .map((s) => s.elevenlabs_script)
        .filter(Boolean)
        .join(' ')
        .trim();

      const rawParsedSeo =
        parsed.seo && typeof parsed.seo === 'object' && !Array.isArray(parsed.seo)
          ? (parsed.seo as Record<string, unknown>)
          : null;
      const parsedSeoBlock =
        rawParsedSeo &&
        typeof rawParsedSeo.title === 'string' &&
        rawParsedSeo.title.trim() &&
        typeof rawParsedSeo.description === 'string' &&
        rawParsedSeo.description.trim()
          ? {
              title: scrubGenericBrand(stripSsmlTags(rawParsedSeo.title)).trim(),
              description: scrubGenericBrand(stripSsmlTags(rawParsedSeo.description)).trim(),
              hashtags: Array.isArray(rawParsedSeo.hashtags)
                ? rawParsedSeo.hashtags
                    .map((h) => String(h ?? '').trim())
                    .filter(Boolean)
                    .map((h) => (h.startsWith('#') ? h : `#${h}`))
                    .slice(0, 12)
                : [],
              ...(Array.isArray(rawParsedSeo.relatedKeywords)
                ? {
                    relatedKeywords: rawParsedSeo.relatedKeywords
                      .map((k) => String(k ?? '').trim())
                      .filter(Boolean)
                      .slice(0, 10),
                  }
                : {}),
            }
          : undefined;

      const resolvedLogoForDraft =
        lockedBrand?.logoUrl || params.activeBrand?.logoUrl || '';
      const resolvedPlacementForDraft =
        lockedBrand?.placementMode || params.activeBrand?.placementMode || 'always_on';
      const resolvedCustomShotsForDraft =
        lockedBrand?.customBrandShots || params.activeBrand?.customBrandShots || '';

      const draftDocObj = {
        schemaVersion: 'omniflow-master-blueprint-v4',
        title: topic,
        caption: diverseScenes[0]?.caption || topic,
        visual: diverseScenes[0]?.scene_type || visualPresetObj.defaultVisualStyle,
        language,
        preset: visualPreset,
        tone:
          tone === 'custom' && customTone
            ? customTone
            : VIDEO_TONE_OPTIONS.find((t) => t.id === tone)?.label || 'Engaging & Punchy',
        narration: combinedNarration,
        elevenlabs_script: combinedEleven,
        brand: {
          name: brandName,
          logoUrl: resolvedLogoForDraft,
          ...(resolvedLogoForDraft ? { logo: resolvedLogoForDraft } : {}),
          cta: websiteCta,
          ...(websiteCta ? { footerUrl: websiteCta } : {}),
          placementMode: resolvedPlacementForDraft,
          ...(resolvedCustomShotsForDraft
            ? { customBrandShots: resolvedCustomShotsForDraft }
            : {}),
        },
        ...(parsedSeoBlock ? { seo: parsedSeoBlock } : {}),
        ...(mergedAssetLibrary ? { assetLibrary: mergedAssetLibrary } : {}),
        houses:
          diverseScenes.find((s) => s.houses.length > 0)?.houses ||
          [...visualPresetObj.defaultHouses],
        slices: visualPresetObj.defaultSlices.map((s) => ({ ...s })),
        scenes: diverseScenes,
      };

      const repaired = validateAndRepairStoryboardJson(
        JSON.stringify(draftDocObj),
        resolvedBrand,
      );
      let storyboard = repaired.normalized;
      if (mergedAssetLibrary && !storyboard.assetLibrary) {
        storyboard.assetLibrary = mergedAssetLibrary;
      }
      // Preserve enforced V3 non-repeating scene_type, camera_move & SSML through normalization
      storyboard.scenes = enforceDiverseSceneVisuals(storyboard.scenes, topic, visualPreset);
      storyboard.narration =
        storyboard.scenes.map((s) => s.narration).filter(Boolean).join(' ').trim() ||
        storyboard.narration;
      storyboard.elevenlabs_script =
        storyboard.scenes.map((s) => s.elevenlabs_script).filter(Boolean).join(' ').trim() ||
        storyboard.elevenlabs_script;

      // Strict Schema Validator + Single-Pass AI Self-Repair Loop on generated Master Blueprint
      const postGenValidation = validateAndAutoFixBlueprint(storyboard, {
        refreshContract: true,
        stripLegacyBloatHeaders: true,
      });
      if (postGenValidation.errors.length > 0 && !params.signal?.aborted) {
        params.onProgress?.(
          `Self-repairing ${postGenValidation.errors.length} schema issue(s) via Validator Loop...`,
        );
        const selfRepaired = await repairBlueprintWithValidatorFeedback({
          storyboard,
          errors: postGenValidation.errors,
          keys: params.keys,
          preferredKeyId: params.preferredKeyId,
          signal: params.signal,
          onKeyHealthUpdate: params.onKeyHealthUpdate,
        });
        if (selfRepaired.repaired) {
          storyboard = selfRepaired.storyboard;
        }
      }

      const scriptLengthLabel =
        scriptLength === 'short_30s'
          ? '30s Reel · 7–8 shots (~3.8s)'
          : scriptLength === 'long_3m'
            ? '3-Min Long · 35–40 shots (~4.5s)'
            : '60s Deep Reel · 14–15 shots (~4.0s)';
      const formatLabel =
        aspectRatio === '16:9'
          ? '16:9 Long Video'
          : aspectRatio === '1:1'
            ? '1:1 Square Feed'
            : aspectRatio === '4:5'
              ? '4:5 Portrait Feed'
              : '9:16 Reels / Shorts';
      const languageLabel =
        SCRIPT_LANGUAGE_OPTIONS.find((l) => l.id === language)?.label || language;
      const toneLabel =
        tone === 'custom' && customTone
          ? customTone
          : VIDEO_TONE_OPTIONS.find((t) => t.id === tone)?.label || tone;
      const rawSummaryNote =
        typeof parsed.summaryNote === 'string' && parsed.summaryNote.trim()
          ? parsed.summaryNote.trim()
          : '';
      const wantsHindiSummary =
        language === 'hindi_devanagari' ||
        language === 'hinglish' ||
        isHindiOrHinglishSummary;
      const hasDevanagariInSummary = /[\u0900-\u097F]/.test(rawSummaryNote);

      const buildHindiSummaryFallback = (): string => {
        const durHi =
          scriptLength === 'short_30s'
            ? '30 सेकंड'
            : scriptLength === 'long_3m'
              ? '3 मिनट'
              : '60 सेकंड';
        const formatHi =
          aspectRatio === '16:9'
            ? '16:9 यूट्यूब वीडियो'
            : aspectRatio === '1:1'
              ? '1:1 स्क्वायर वीडियो'
              : aspectRatio === '4:5'
                ? '4:5 पोर्ट्रेट वीडियो'
                : '9:16 रील';
        const domainHi =
          visualPreset === 'vedic_astrology'
            ? 'वैदिक ज्योतिष'
            : visualPreset === 'storytelling'
              ? 'कहानी'
              : visualPreset === 'finance_facts'
                ? 'फाइनेंस व फैक्ट्स'
                : visualPreset === 'educational'
                  ? 'एजुकेशनल एक्सप्लेनर'
                  : visualPreset === 'motivation'
                    ? 'मोटिवेशनल'
                    : 'शॉर्ट';
        const cleanTopicLabel = topic.trim() ? ` "${topic.trim()}" पर` : '';
        return `आपकी ${durHi} की ${domainHi} ${formatHi} (${storyboard.scenes.length} शॉट्स)${cleanTopicLabel} तैयार है। नीचे "Apply to MP4 Studio & Open" या "Render MP4 Here" पर क्लिक करें।`;
      };

      const summaryNote = wantsHindiSummary
        ? hasDevanagariInSummary
          ? rawSummaryNote
          : buildHindiSummaryFallback()
        : rawSummaryNote ||
          `Ready: ${formatLabel} (${scriptLengthLabel}, ${storyboard.scenes.length} shots) for ${brandName}.`;

      const recommendedBgmMode =
        visualPreset === 'vedic_astrology'
          ? 'vedic_tanpura'
          : tone === 'motivational'
            ? 'cinematic_rise'
            : tone === 'facts_crisp' || visualPreset === 'finance_facts'
              ? 'corporate_news'
              : visualPreset === 'educational'
                ? 'tech_cyber'
                : tone === 'storytelling' || visualPreset === 'storytelling'
                  ? 'mystery_suspense'
                  : 'auto_match';

      const detectedVoicePersona = detectVoicePersonaFromScript(
        `${cleanIdea}\n${storyboard.elevenlabs_script || ''}`,
      );

      const config: Mp4DirectorAutoConfig = {
        brandPresetId,
        brandPresetLabel: presetMeta.label,
        brandName,
        websiteCta,
        language,
        languageLabel,
        visualPreset,
        visualPresetLabel: visualPresetObj.name,
        tone,
        toneLabel,
        customTone: customTone || undefined,
        directorStylePrompt,
        topic,
        scriptLength,
        scriptLengthLabel,
        aspectRatio,
        formatLabel,
        sceneCount: storyboard.scenes.length,
        storyboardJson: JSON.stringify(storyboard, null, 2),
        narration: storyboard.narration,
        elevenlabsScript: storyboard.elevenlabs_script,
        summaryNote,
        recommendedBgmMode,
        voicePersona: detectedVoicePersona.voicePersona,
        voicePersonaLabel: detectedVoicePersona.voicePersonaLabel,
      };

      updateStickyModelLock('text', {
        locked: true,
        category: 'text',
        keyId: key.id,
        provider: key.provider,
        providerLabel: key.label,
        model: key.model,
        lockedAt: Date.now(),
        source: cand.isLockedMatch && currentTextLock?.source === 'manual' ? 'manual' : 'auto',
      });

      return {
        config,
        storyboard,
        providerLabel: key.label,
        modelUsed: key.model,
        latencyMs,
        fallbacks,
      };
    } catch (err) {
      if (params.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      const httpErr =
        err instanceof ProviderHttpError
          ? err
          : new ProviderHttpError(
              err instanceof Error ? err.message : 'MP4 Studio AI Director failed',
              0,
              isLikelyCorsOrNetworkError(err) ? 'cors_blocked' : 'error',
            );
      if (
        httpErr.statusCode === 401 ||
        httpErr.statusCode === 403 ||
        httpErr.statusCode === 429 ||
        httpErr.kind === 'cors_blocked'
      ) {
        onKeyHealthUpdateSafe(params.onKeyHealthUpdate, key.id, httpErr.kind, undefined, httpErr.message);
      }
      if (
        httpErr.statusCode === 401 ||
        httpErr.statusCode === 403 ||
        (httpErr.statusCode === 429 && key.provider !== 'openrouter')
      ) {
        skippedKeyIds.add(key.id);
      }
      if (cand.isLockedMatch) {
        updateStickyModelLock('text', null);
      }
      failureSummaries.push(`${key.label}: ${httpErr.message.slice(0, 72)}`);
      const nextCand = candidates.slice(i + 1).find((c) => !skippedKeyIds.has(c.key.id));
      if (nextCand) {
        fallbacks.push({
          fromLabel: `${key.label} (${key.model})`,
          toLabel: `${nextCand.key.label} (${nextCand.key.model})`,
          reason: httpErr.message.slice(0, 120),
        });
      }
      lastErr = httpErr;
    }
  }

  const conciseTrace = failureSummaries.slice(0, 3).join(' | ');
  throw new Error(
    conciseTrace
      ? `All real AI providers failed (${conciseTrace}).`
      : lastErr.message || 'All real AI providers failed to auto-configure MP4 Studio.',
  );
}

function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

const VALID_CUSTOM_MOTIONS = new Set<CustomMotionPreset>(['float', 'pulse', 'orbit', 'ken-burns']);
const VALID_CUSTOM_PARTICLES = new Set<CustomParticleStyle>([
  'stars',
  'sparks',
  'dust',
  'petals',
  'none',
]);
const VALID_LAYOUT_MODES = new Set<SceneLayoutMode>([
  'standard_emblem',
  'split_compare',
  'bullet_list_123',
]);

function buildDeterministicShotAnimFallback(instruction: string): ShotCustomAnimationSpec {
  const lower = instruction.toLowerCase();
  const spec: ShotCustomAnimationSpec = {
    summaryLabel: instruction.trim().slice(0, 48) || 'Custom AI Style',
  };

  if (/केसरिया|saffron|bhagwa|भगवा|orange|नारंगी/.test(lower)) {
    spec.bgTop = '#4a1808';
    spec.bgBottom = '#1d0703';
    spec.accent = '#f59e0b';
    spec.glowColor = '#fb923c';
    spec.particles = 'sparks';
  } else if (/मरून|maroon|शाही|royal|लाल|crimson|red/.test(lower)) {
    spec.bgTop = '#450a18';
    spec.bgBottom = '#18030a';
    spec.accent = '#f5c249';
    spec.glowColor = '#fb7185';
    spec.particles = 'petals';
  } else if (/नीला|blue|indigo|शनि|shani|cosmic|ब्रह्मांड|night/.test(lower)) {
    spec.bgTop = '#12183b';
    spec.bgBottom = '#050817';
    spec.accent = '#60a5fa';
    spec.glowColor = '#818cf8';
    spec.particles = 'stars';
  } else if (/हरा|emerald|green|wealth|लक्ष्मी|धन/.test(lower)) {
    spec.bgTop = '#063322';
    spec.bgBottom = '#02140d';
    spec.accent = '#34d399';
    spec.glowColor = '#f5c249';
    spec.particles = 'dust';
  }

  if (/तेज़|fast|तेज|quick|dynamic|energy/.test(lower)) {
    spec.motionSpeed = 1.6;
    spec.zoomIntensity = 1.5;
  } else if (/धीमा|slow|calm|शांत|meditative/.test(lower)) {
    spec.motionSpeed = 0.65;
    spec.zoomIntensity = 0.75;
  } else if (/ज़ूम|zoom|close/.test(lower)) {
    spec.zoomIntensity = 1.65;
  }

  if (/सुदर्शन|sudarshan|chakra|चक्र/.test(lower)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fff4c4"/><stop offset="55%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309" stop-opacity="0.2"/></radialGradient></defs><circle cx="120" cy="120" r="96" fill="url(#g)" opacity="0.22"/><g stroke="#fcd34d" stroke-width="4" fill="none"><circle cx="120" cy="120" r="78"/><circle cx="120" cy="120" r="52"/><circle cx="120" cy="120" r="22" fill="#f59e0b" fill-opacity="0.4"/></g><g fill="#fef08a" stroke="#f59e0b" stroke-width="2"><polygon points="120,10 132,42 108,42"/><polygon points="120,230 132,198 108,198"/><polygon points="10,120 42,108 42,132"/><polygon points="230,120 198,108 198,132"/><polygon points="42,42 74,56 56,74"/><polygon points="198,198 166,184 184,166"/><polygon points="198,42 184,74 166,56"/><polygon points="42,198 56,166 74,184"/></g><circle cx="120" cy="120" r="10" fill="#fffbeb"/></svg>`;
    spec.svgOverlayDataUrl = svgToSafeDataUrl(svg);
    spec.svgMotionPreset = 'orbit';
  } else if (/त्रिशूल|trishul|trident|शिव|shiv/.test(lower)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="t" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309"/></linearGradient></defs><circle cx="120" cy="116" r="88" fill="#f59e0b" opacity="0.12"/><path d="M120 24 L130 56 L124 56 L124 212 L116 212 L116 56 L110 56 Z" fill="url(#t)"/><path d="M120 112 C88 112 68 92 66 56 C78 66 84 82 90 92 C98 102 108 104 120 104 C132 104 142 102 150 92 C156 82 162 66 174 56 C172 92 152 112 120 112 Z" fill="url(#t)"/><path d="M96 146 Q120 132 144 146 Q120 160 96 146 Z" fill="#fef08a" opacity="0.9"/><circle cx="120" cy="146" r="5" fill="#7c2d12"/></svg>`;
    spec.svgOverlayDataUrl = svgToSafeDataUrl(svg);
    spec.svgMotionPreset = 'float';
  } else if (/ॐ|ओम|om\b/.test(lower)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><circle cx="120" cy="120" r="92" fill="#f59e0b" opacity="0.14" stroke="#fcd34d" stroke-width="3"/><circle cx="120" cy="120" r="76" fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="6 6"/><text x="120" y="150" text-anchor="middle" font-size="108" font-weight="700" fill="#fef08a" stroke="#b45309" stroke-width="2">ॐ</text></svg>`;
    spec.svgOverlayDataUrl = svgToSafeDataUrl(svg);
    spec.svgMotionPreset = 'pulse';
  }

  return spec;
}

/**
 * Runtime Browser-Native AI Scene & SVG Modifier (works in AI Studio AND Vercel using free llmClient keys).
 * Converts natural language Hindi/English requests into safe ShotCustomAnimationSpec parameters
 * and optional 60fps-ready sanitized SVG vector overlays.
 */
export async function modifyShotAnimationWithAi(params: {
  instruction: string;
  scene: StoryboardSceneItem;
  brand: CreatorBrandProfile;
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  signal?: AbortSignal;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<{
  spec: ShotCustomAnimationSpec;
  providerLabel: string;
  modelUsed: string;
  usedFallback?: boolean;
}> {
  const cleanInstruction = params.instruction.trim();
  if (!cleanInstruction) {
    throw new Error('Please write an animation or visual change instruction first.');
  }

  const currentTextLock = loadStickyModelLocks().lockedTextModel;
  const candidates = buildRankedTextCandidates(
    params.keys,
    currentTextLock,
    params.preferredKeyId || null,
    KEYLESS_POLLINATIONS_KEY,
    'mp4_director',
  );

  const systemPrompt = `You are OmniFlow 60fps Motion & Vector Art Director.
Translate the user's Hindi, Hinglish, or English visual request for a single MP4 video shot into a compact JSON specification.

RULES:
1. Return ONLY valid JSON (no markdown fences, no commentary).
2. All colors MUST be 6-digit hex strings like "#4a1808" (omit color keys the user did NOT ask to change).
3. "zoomIntensity": number between 0.5 and 2.2 (1.0 = normal, 1.5 = faster/stronger zoom).
4. "motionSpeed": number between 0.4 and 2.2 (1.0 = normal, 1.6 = faster motion).
5. "particles": one of "stars" | "sparks" | "dust" | "petals" | "none".
6. "layoutMode": one of "standard_emblem" | "split_compare" | "bullet_list_123" (optional).
7. "svgMarkup": ONLY include if the user asks to show/draw a specific custom symbol, icon, object, or vector illustration (e.g., Sudarshan Chakra, Trishul, Diya, Kalash, Rocket, Coin, Crown, Temple, Peacock Feather, Shield, etc.).
   - Must be clean, luminous, golden/high-contrast standalone <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">...</svg> using ONLY basic SVG geometry (<circle>, <path>, <polygon>, <rect>, <line>, <g>, <defs>, <linearGradient>, <radialGradient>, <text>).
   - NO <script>, NO external URLs, NO event handlers, keep under 2500 chars.
8. "svgMotionPreset": one of "orbit" (spinning chakra/mandala/planet), "float" (trishul/feather/rocket/lamp), "pulse" (om/heart/glow/badge), or "ken-burns" (scenic emblem).

JSON schema:
{
  "summaryLabel": "Short 3-5 word summary in user's language",
  "bgTop": "#4a1808",
  "bgBottom": "#1c0602",
  "accent": "#f59e0b",
  "glowColor": "#fb923c",
  "zoomIntensity": 1.45,
  "motionSpeed": 1.35,
  "particles": "sparks",
  "layoutMode": "standard_emblem",
  "svgMotionPreset": "orbit",
  "svgMarkup": ""
}`;

  const userPayload = `Brand: ${params.brand.brandName} (${params.brand.visualPreset})
Current Shot Kicker: ${params.scene.kicker}
Current Shot Caption: ${params.scene.caption}
Current Shot Narration: ${params.scene.narration}
User Request: ${cleanInstruction}`;

  for (let i = 0; i < Math.min(candidates.length, 4); i++) {
    const key = candidates[i].key;
    const t0 = performance.now();
    try {
      const turn =
        key.provider === 'gemini'
          ? await callGeminiSingleTurn(
              key,
              systemPrompt,
              [{ role: 'user', parts: [{ text: userPayload }] }],
              false,
              params.signal,
            )
          : await callOpenAiSingleTurn(
              key,
              [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPayload },
              ],
              false,
              params.signal,
            );

      const latencyMs = Math.round(performance.now() - t0);
      onKeyHealthUpdateSafe(params.onKeyHealthUpdate, key.id, 'healthy', latencyMs, `Verified (${key.model})`);

      const raw = turn.text.trim();
      const fenced = raw.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
      const candidateJson = (fenced ? fenced[1] : raw).trim();
      const firstObj = candidateJson.indexOf('{');
      const lastObj = candidateJson.lastIndexOf('}');
      const sliced =
        firstObj !== -1 && lastObj > firstObj
          ? candidateJson.slice(firstObj, lastObj + 1)
          : candidateJson;

      const parsed = JSON.parse(
        sliced.replace(/[\u201C\u201D]/g, '"').replace(/,\s*([}\]])/g, '$1'),
      ) as Record<string, unknown>;

      const spec: ShotCustomAnimationSpec = {
        ...(params.scene.customAnim || {}),
        summaryLabel:
          typeof parsed.summaryLabel === 'string' && parsed.summaryLabel.trim()
            ? parsed.summaryLabel.trim().slice(0, 64)
            : cleanInstruction.slice(0, 48),
      };

      if (isValidHexColor(parsed.bgTop)) spec.bgTop = parsed.bgTop.trim();
      if (isValidHexColor(parsed.bgBottom)) spec.bgBottom = parsed.bgBottom.trim();
      if (isValidHexColor(parsed.accent)) spec.accent = parsed.accent.trim();
      if (isValidHexColor(parsed.glowColor)) spec.glowColor = parsed.glowColor.trim();

      if (typeof parsed.zoomIntensity === 'number' && Number.isFinite(parsed.zoomIntensity)) {
        spec.zoomIntensity = Math.max(0.5, Math.min(2.2, Number(parsed.zoomIntensity.toFixed(2))));
      }
      if (typeof parsed.motionSpeed === 'number' && Number.isFinite(parsed.motionSpeed)) {
        spec.motionSpeed = Math.max(0.4, Math.min(2.2, Number(parsed.motionSpeed.toFixed(2))));
      }
      if (
        typeof parsed.particles === 'string' &&
        VALID_CUSTOM_PARTICLES.has(parsed.particles as CustomParticleStyle)
      ) {
        spec.particles = parsed.particles as CustomParticleStyle;
      }
      if (
        typeof parsed.layoutMode === 'string' &&
        VALID_LAYOUT_MODES.has(parsed.layoutMode as SceneLayoutMode)
      ) {
        spec.layoutMode = parsed.layoutMode as SceneLayoutMode;
      }
      if (
        typeof parsed.svgMotionPreset === 'string' &&
        VALID_CUSTOM_MOTIONS.has(parsed.svgMotionPreset as CustomMotionPreset)
      ) {
        spec.svgMotionPreset = parsed.svgMotionPreset as CustomMotionPreset;
      }

      if (typeof parsed.svgMarkup === 'string' && parsed.svgMarkup.includes('<svg')) {
        const safeDataUrl = svgToSafeDataUrl(parsed.svgMarkup);
        if (safeDataUrl) {
          spec.svgOverlayDataUrl = safeDataUrl;
          spec.customGraphicId = undefined;
          if (!spec.svgMotionPreset) spec.svgMotionPreset = 'float';
        }
      }

      // Merge keyword fallback if model returned empty visuals for known Vedic symbols
      if (!spec.svgOverlayDataUrl && /सुदर्शन|sudarshan|त्रिशूल|trishul|ॐ|ओम/i.test(cleanInstruction)) {
        const fb = buildDeterministicShotAnimFallback(cleanInstruction);
        if (fb.svgOverlayDataUrl) {
          spec.svgOverlayDataUrl = fb.svgOverlayDataUrl;
          spec.svgMotionPreset = fb.svgMotionPreset || 'float';
        }
      }

      return {
        spec,
        providerLabel: key.label,
        modelUsed: key.model,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  // Deterministic browser-native fallback so even offline/rate-limited users still get instant results
  const fallbackSpec: ShotCustomAnimationSpec = {
    ...(params.scene.customAnim || {}),
    ...buildDeterministicShotAnimFallback(cleanInstruction),
  };
  return {
    spec: fallbackSpec,
    providerLabel: 'Local Motion Engine',
    modelUsed: 'deterministic-fallback',
    usedFallback: true,
  };
}

/**
 * Shared structured-JSON completion helper using OmniFlow's ranked AI key failover chain.
 * Returns parsed JSON object + provider metadata, or null if no remote AI model succeeded
 * (caller can seamlessly apply deterministic local Master Blueprint fallback).
 */
export interface StructuredJsonImageAttachment {
  mimeType: string;
  base64Data: string;
  name?: string;
}

export interface KeyPoolRotationLogEntry {
  keyId: string;
  providerLabel: string;
  model: string;
  outcome: 'success' | 'retry_schema' | 'rate_limited' | 'invalid' | 'error';
  detail?: string;
}

const VISION_OPENROUTER_FALLBACK_MODELS = [
  'google/gemma-3-27b-it:free',
  'meta-llama/llama-4-scout:free',
  'qwen/qwen2.5-vl-72b-instruct:free',
];

/**
 * Builds an ordered Multi-Key Rotation Pool across all user-configured Gemini & OpenRouter keys
 * (plus other enabled keys and Pollinations keyless fallback).
 * - Filters out keys marked `invalid` or currently in 429 cooldown (falling back to cooled keys only if pool is exhausted).
 * - When `requireVision` is true, automatically routes strictly to vision-capable keys (upgrading OpenRouter text keys
 *   to a free OpenRouter vision model if needed so screenshots always succeed).
 * - Applies gentle round-robin rotation across equally healthy Gemini/OpenRouter pool keys for high-throughput chunked jobs.
 */
export function buildMultiKeyRotationPool(params: {
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  requireVision?: boolean;
  rotatePoolCursor?: boolean;
}): ApiKeyEntry[] {
  const poolState = loadKeyPoolState();
  const now = Date.now();
  const enabledKeys = params.keys
    .filter((k) => k.enabled && k.provider !== 'huggingface' && k.apiKey.trim().length > 0)
    .sort((a, b) => a.priority - b.priority);

  const normalizeForTask = (k: ApiKeyEntry): ApiKeyEntry | null => {
    if (params.requireVision) {
      if (isVisionCapableKey(k)) return k;
      if (k.provider === 'openrouter') {
        const supportedVision = (k.supportedModels || []).find((m) =>
          isVisionCapableKey({ ...k, model: m }),
        );
        return { ...k, model: supportedVision || VISION_OPENROUTER_FALLBACK_MODELS[0] };
      }
      return null;
    }
    if (isTextCapableModel(k.model, k.provider)) return k;
    const fallbackText = (k.supportedModels || []).find((m) => isTextCapableModel(m, k.provider));
    return fallbackText ? { ...k, model: fallbackText } : k;
  };

  const healthyPrimary: ApiKeyEntry[] = [];
  const coolingFallback: ApiKeyEntry[] = [];

  for (const rawKey of enabledKeys) {
    const normalized = normalizeForTask(rawKey);
    if (!normalized) continue;
    const rt = poolState.entries[normalized.id];
    const isInvalid =
      normalized.status === 'invalid' ||
      Boolean(rt?.invalidMarkedAt && rt.cooldownUntil > now);
    if (isInvalid) continue;

    if (rt && rt.cooldownUntil > now) {
      coolingFallback.push(normalized);
    } else {
      healthyPrimary.push(normalized);
    }
  }

  // Group Gemini + OpenRouter pool first (preserving priority while rotating cursor on chunked workloads)
  const geminiAndOr = healthyPrimary.filter(
    (k) => k.provider === 'gemini' || k.provider === 'openrouter',
  );
  const otherHealthy = healthyPrimary.filter(
    (k) => k.provider !== 'gemini' && k.provider !== 'openrouter',
  );

  let orderedPrimary: ApiKeyEntry[] = [...geminiAndOr, ...otherHealthy];
  if (params.rotatePoolCursor && geminiAndOr.length > 1) {
    const offset = poolState.roundRobinCursor % geminiAndOr.length;
    orderedPrimary = [
      ...geminiAndOr.slice(offset),
      ...geminiAndOr.slice(0, offset),
      ...otherHealthy,
    ];
  }

  if (params.preferredKeyId) {
    const prefIdx = orderedPrimary.findIndex((k) => k.id === params.preferredKeyId);
    if (prefIdx > 0) {
      const [pref] = orderedPrimary.splice(prefIdx, 1);
      orderedPrimary.unshift(pref);
    }
  }

  // Always include keyless Pollinations as the final non-blocking safety net
  const finalPool: ApiKeyEntry[] = [...orderedPrimary, ...coolingFallback];
  if (!finalPool.some((k) => k.id === KEYLESS_POLLINATIONS_ID)) {
    finalPool.push(KEYLESS_POLLINATIONS_KEY);
  }
  return finalPool;
}

/**
 * Deterministic state-machine repair for JSON strings truncated mid-stream (e.g., MAX_TOKENS / length).
 * Trims dangling incomplete keys/colons/escapes, closes open quotes, strips trailing commas,
 * and closes all unclosed `[` and `{` containers in exact LIFO order.
 */
function repairTruncatedJson(candidate: string): string | null {
  const startIdx = candidate.indexOf('{');
  if (startIdx === -1) return null;
  let s = candidate.slice(startIdx).replace(/[\u201C\u201D]/g, '"').trim();
  if (!s) return null;

  const stack: Array<'{' | '['> = [];
  let inString = false;
  let escaped = false;
  let lastValidEnd = 0;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
        lastValidEnd = i + 1;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch);
    } else if (ch === '}' || ch === ']') {
      const expected = ch === '}' ? '{' : '[';
      if (stack.length > 0 && stack[stack.length - 1] === expected) {
        stack.pop();
        lastValidEnd = i + 1;
        if (stack.length === 0) {
          return s.slice(0, i + 1).replace(/,\s*([}\]])/g, '$1');
        }
      }
    } else if (ch === ',' || ch === ':') {
      // boundary token
    } else if (!/\s/.test(ch)) {
      lastValidEnd = i + 1;
    }
  }

  // If truncated inside a string, close it cleanly (dropping a trailing lone backslash)
  if (inString) {
    if (escaped && s.endsWith('\\')) {
      s = s.slice(0, -1);
    }
    s += '"';
  } else if (lastValidEnd > 0 && lastValidEnd < s.length) {
    s = s.slice(0, lastValidEnd);
  }

  // Strip dangling key-without-value (`"foo":` or `,"foo"`) or partial literal (`tru`, `nul`, `-`)
  let trimmed = s.trim();
  let guard = 0;
  while (guard < 8) {
    guard++;
    const before = trimmed;
    // Remove trailing colon or dangling `"key":`
    trimmed = trimmed.replace(/,?\s*"[^"\\]*"\s*:\s*$/, '');
    // Remove dangling `"key"` right before object close (missing `: value`)
    if (stack[stack.length - 1] === '{') {
      trimmed = trimmed.replace(/,\s*"[^"\\]*"\s*$/, '');
    }
    // Remove dangling partial keyword/number after comma or colon
    trimmed = trimmed.replace(/:\s*(?:t(?:r(?:u)?)?|f(?:a(?:l(?:s)?)?)?|n(?:u(?:l)?)?|-|\.)$/i, ': null');
    // Remove trailing comma
    trimmed = trimmed.replace(/,\s*$/, '');
    if (trimmed === before) break;
  }

  // Recalculate remaining open stack on cleaned prefix and close in reverse order
  const closeStack: Array<'{' | '['> = [];
  let inStr2 = false;
  let esc2 = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inStr2) {
      if (esc2) esc2 = false;
      else if (ch === '\\') esc2 = true;
      else if (ch === '"') inStr2 = false;
      continue;
    }
    if (ch === '"') inStr2 = true;
    else if (ch === '{' || ch === '[') closeStack.push(ch);
    else if (ch === '}' || ch === ']') {
      const expected = ch === '}' ? '{' : '[';
      if (closeStack.length > 0 && closeStack[closeStack.length - 1] === expected) {
        closeStack.pop();
      }
    }
  }
  if (inStr2) trimmed += '"';
  trimmed = trimmed.replace(/,\s*$/, '');
  for (let i = closeStack.length - 1; i >= 0; i--) {
    trimmed += closeStack[i] === '{' ? '}' : ']';
  }
  return trimmed.replace(/,\s*([}\]])/g, '$1');
}

function extractJsonObjectWithRepair(
  rawText: string,
  finishReason?: string,
): { parsed: Record<string, unknown>; repairedFromTruncation: boolean } {
  const raw = rawText.trim();
  if (!raw) {
    throw new Error('Empty AI response.');
  }
  const fenced = raw.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
  const candidateJson = (fenced ? fenced[1] : raw.replace(/^```(?:json)?\s*\n?/i, '').replace(/```\s*$/, '')).trim();
  const firstObj = candidateJson.indexOf('{');
  const lastObj = candidateJson.lastIndexOf('}');
  const sliced =
    firstObj !== -1 && lastObj > firstObj
      ? candidateJson.slice(firstObj, lastObj + 1)
      : candidateJson;

  try {
    const parsed = JSON.parse(
      sliced.replace(/[\u201C\u201D]/g, '"').replace(/,\s*([}\]])/g, '$1'),
    );
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('AI response JSON root is not an object.');
    }
    return { parsed: parsed as Record<string, unknown>, repairedFromTruncation: false };
  } catch (primaryErr) {
    const looksTruncated =
      finishReason === 'MAX_TOKENS' ||
      finishReason === 'length' ||
      lastObj <= firstObj ||
      (candidateJson.match(/{/g)?.length || 0) > (candidateJson.match(/}/g)?.length || 0);
    if (looksTruncated) {
      const repaired = repairTruncatedJson(candidateJson);
      if (repaired) {
        try {
          const parsed = JSON.parse(repaired);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return { parsed: parsed as Record<string, unknown>, repairedFromTruncation: true };
          }
        } catch {
          // fall through to throw original error
        }
      }
    }
    throw primaryErr;
  }
}

export function extractJsonObjectFromAiText(rawText: string): Record<string, unknown> {
  return extractJsonObjectWithRepair(rawText).parsed;
}

/**
 * Shared structured-JSON completion helper powered by OmniFlow's Multi-Key Rotation Pool.
 * - Rotates cleanly across all user-configured Gemini and OpenRouter keys (+ fallbacks).
 * - Uses native JSON mode (`responseMimeType: "application/json"` / `response_format: { type: "json_object" }`)
 *   with high `maxOutputTokens` (default 16384) and automatic `MAX_TOKENS` truncation repair.
 * - Immediately rotates on 429 rate limits (setting cooldown) or 401/403 invalid keys.
 * - Allows up to `maxRetriesPerKey` (default 2) auto-retries per key on JSON parse or
 *   schema validation errors (feeding exact error detail back on retry #2) before rotating
 *   to the next healthy key in the pool.
 * - Automatically routes to a vision-capable key whenever `imageAttachment` or `requireVision` is set.
 */
export async function generateStructuredJsonWithAiFallback(params: {
  systemPrompt: string;
  userPrompt: string;
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  requireVision?: boolean;
  imageAttachment?: StructuredJsonImageAttachment | null;
  rotatePoolCursor?: boolean;
  maxRetriesPerKey?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
  maxOutputTokens?: number;
  validateSchema?: (parsed: Record<string, unknown>) => { ok: boolean; error?: string };
  signal?: AbortSignal;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onRotationEvent?: (entry: KeyPoolRotationLogEntry) => void;
}): Promise<{
  parsed: Record<string, unknown>;
  providerLabel: string;
  modelUsed: string;
  keyId: string;
  rotations: number;
  retriesUsed: number;
  rotationLog: KeyPoolRotationLogEntry[];
  repairedFromTruncation?: boolean;
  finishReason?: string;
} | null> {
  const needsVision = Boolean(params.requireVision || params.imageAttachment);
  const maxRetriesPerKey = Math.max(1, Math.min(2, params.maxRetriesPerKey ?? 2));
  const timeoutMs = Math.max(12_000, params.timeoutMs ?? 45_000);
  const jsonMode = params.jsonMode ?? true;
  const maxOutputTokens = params.maxOutputTokens ?? 16384;

  const pool = buildMultiKeyRotationPool({
    keys: params.keys,
    preferredKeyId: params.preferredKeyId,
    requireVision: needsVision,
    rotatePoolCursor: params.rotatePoolCursor,
  });

  const rotationLog: KeyPoolRotationLogEntry[] = [];
  let rotations = 0;
  let retriesUsed = 0;

  for (let keyIdx = 0; keyIdx < pool.length; keyIdx++) {
    const key = pool[keyIdx];
    let lastValidationError: string | null = null;

    for (let attempt = 1; attempt <= maxRetriesPerKey; attempt++) {
      if (params.signal?.aborted) {
        throw new DOMException('AI request was cancelled.', 'AbortError');
      }
      const t0 = performance.now();
      const attemptPrompt =
        attempt === 1 || !lastValidationError
          ? params.userPrompt
          : `${params.userPrompt}\n\n[AUTO-REPAIR RETRY ${attempt}/${maxRetriesPerKey}]: Your previous JSON failed schema validation (${lastValidationError}). Return strictly valid JSON matching the exact schema with zero markdown commentary.`;

      try {
        const turn = await runWithModelTimeout(
          timeoutMs,
          params.signal,
          `${key.label} (${key.model})`,
          async (reqSignal) => {
            if (key.provider === 'gemini') {
              const parts: Array<Record<string, unknown>> = [];
              if (params.imageAttachment?.base64Data) {
                parts.push({
                  inlineData: {
                    mimeType: params.imageAttachment.mimeType || 'image/png',
                    data: params.imageAttachment.base64Data,
                  },
                });
              }
              parts.push({ text: attemptPrompt });
              return callGeminiSingleTurn(
                key,
                params.systemPrompt,
                [{ role: 'user', parts }],
                false,
                reqSignal,
                0.15,
                false,
                { jsonMode, maxOutputTokens },
              );
            }

            const userContent: string | OpenAiContentPart[] =
              params.imageAttachment?.base64Data
                ? [
                    { type: 'text', text: attemptPrompt },
                    {
                      type: 'image_url',
                      image_url: {
                        url: `data:${params.imageAttachment.mimeType || 'image/png'};base64,${params.imageAttachment.base64Data}`,
                      },
                    },
                  ]
                : attemptPrompt;

            return callOpenAiSingleTurn(
              key,
              [
                { role: 'system', content: params.systemPrompt },
                { role: 'user', content: userContent },
              ],
              false,
              reqSignal,
              undefined,
              0.15,
              { jsonMode, maxOutputTokens },
            );
          },
        );

        const latencyMs = Math.round(performance.now() - t0);
        const extracted = extractJsonObjectWithRepair(turn.text, turn.finishReason);
        const parsed = extracted.parsed;

        if (params.validateSchema) {
          const check = params.validateSchema(parsed);
          if (!check.ok) {
            lastValidationError = check.error || 'Schema check failed';
            retriesUsed += 1;
            const entry: KeyPoolRotationLogEntry = {
              keyId: key.id,
              providerLabel: key.label,
              model: key.model,
              outcome: 'retry_schema',
              detail: `Attempt ${attempt}/${maxRetriesPerKey}: ${lastValidationError}`,
            };
            rotationLog.push(entry);
            params.onRotationEvent?.(entry);
            if (attempt >= maxRetriesPerKey) {
              if (key.id !== KEYLESS_POLLINATIONS_ID) {
                recordKeyPoolFailure(
                  key.id,
                  'schema_failure',
                  `${key.label}: schema validation failed (${lastValidationError})`,
                );
              }
              rotations += 1;
            }
            continue;
          }
        }

        if (key.id !== KEYLESS_POLLINATIONS_ID) {
          recordKeyPoolSuccess(key.id);
        }
        if (params.onKeyHealthUpdate) {
          onKeyHealthUpdateSafe(
            params.onKeyHealthUpdate,
            key.id,
            'healthy',
            latencyMs,
            `Verified (${key.model})`,
          );
        }
        const okEntry: KeyPoolRotationLogEntry = {
          keyId: key.id,
          providerLabel: key.label,
          model: key.model,
          outcome: 'success',
          detail: extracted.repairedFromTruncation ? `${latencyMs}ms (repaired MAX_TOKENS)` : `${latencyMs}ms`,
        };
        rotationLog.push(okEntry);
        params.onRotationEvent?.(okEntry);

        return {
          parsed,
          providerLabel: key.label,
          modelUsed: key.model,
          keyId: key.id,
          rotations,
          retriesUsed,
          rotationLog,
          repairedFromTruncation: extracted.repairedFromTruncation,
          finishReason: turn.finishReason,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        const latencyMs = Math.round(performance.now() - t0);

        if (err instanceof ProviderHttpError) {
          if (err.kind === 'rate_limited' || err.statusCode === 429) {
            if (key.id !== KEYLESS_POLLINATIONS_ID) {
              recordKeyPoolFailure(key.id, 'rate_limit', `${key.label}: 429 rate limited`);
            }
            if (params.onKeyHealthUpdate) {
              onKeyHealthUpdateSafe(
                params.onKeyHealthUpdate,
                key.id,
                'rate_limited',
                latencyMs,
                err.message,
              );
            }
            const logItem: KeyPoolRotationLogEntry = {
              keyId: key.id,
              providerLabel: key.label,
              model: key.model,
              outcome: 'rate_limited',
              detail: err.message,
            };
            rotationLog.push(logItem);
            params.onRotationEvent?.(logItem);
            rotations += 1;
            break; // Immediately rotate to next healthy key on 429
          }
          if (err.kind === 'invalid' || err.statusCode === 401 || err.statusCode === 403) {
            if (key.id !== KEYLESS_POLLINATIONS_ID) {
              recordKeyPoolFailure(key.id, 'invalid', `${key.label}: invalid/unauthorized key`);
            }
            if (params.onKeyHealthUpdate) {
              onKeyHealthUpdateSafe(
                params.onKeyHealthUpdate,
                key.id,
                'invalid',
                latencyMs,
                err.message,
              );
            }
            const logItem: KeyPoolRotationLogEntry = {
              keyId: key.id,
              providerLabel: key.label,
              model: key.model,
              outcome: 'invalid',
              detail: err.message,
            };
            rotationLog.push(logItem);
            params.onRotationEvent?.(logItem);
            rotations += 1;
            break; // Immediately rotate to next healthy key on invalid key
          }
        }

        // JSON syntax error or transient error: retry up to maxRetriesPerKey (2), then rotate
        const msg = err instanceof Error ? err.message : String(err);
        lastValidationError = msg;
        retriesUsed += 1;
        const isJsonSyntax = /json|unexpected token|empty ai response|not an object/i.test(msg);
        const logItem: KeyPoolRotationLogEntry = {
          keyId: key.id,
          providerLabel: key.label,
          model: key.model,
          outcome: isJsonSyntax ? 'retry_schema' : 'error',
          detail: `Attempt ${attempt}/${maxRetriesPerKey}: ${msg}`,
        };
        rotationLog.push(logItem);
        params.onRotationEvent?.(logItem);

        if (attempt >= maxRetriesPerKey) {
          if (key.id !== KEYLESS_POLLINATIONS_ID) {
            recordKeyPoolFailure(
              key.id,
              isJsonSyntax ? 'schema_failure' : 'error',
              `${key.label}: ${msg}`,
            );
          }
          if (params.onKeyHealthUpdate && !isJsonSyntax) {
            onKeyHealthUpdateSafe(
              params.onKeyHealthUpdate,
              key.id,
              err instanceof ProviderHttpError ? err.kind : 'error',
              latencyMs,
              msg,
            );
          }
          rotations += 1;
        }
      }
    }
  }

  return null;
}

/**
 * Parses uploaded .json (fast path) or .md (AI-powered via free llmClient.ts keys)
 * Visual Skill files into a reusable CustomVisualSkillProfile for IndexedDB.
 */
export async function parseVisualSkillFileWithAi(params: {
  fileName: string;
  rawContent: string;
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  signal?: AbortSignal;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<CustomVisualSkillProfile> {
  const cleanName = params.fileName.replace(/\.(md|markdown|json|txt)$/i, '').trim() || 'Custom Visual Skill';
  const raw = params.rawContent.trim();
  const baseId = `skill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const normalizeProfile = (rec: Record<string, unknown>): CustomVisualSkillProfile => {
    const rawKeywords = Array.isArray(rec.triggerKeywords)
      ? rec.triggerKeywords.map((k) => String(k || '').trim()).filter((k) => k.length >= 2)
      : [];
    return {
      id: baseId,
      name:
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim().slice(0, 60)
          : cleanName.slice(0, 60),
      sourceFileName: params.fileName,
      description:
        typeof rec.description === 'string' && rec.description.trim()
          ? rec.description.trim().slice(0, 180)
          : `Imported visual style skill from ${params.fileName}`,
      bgTop: isValidHexColor(rec.bgTop) ? rec.bgTop.trim() : '#350a18',
      bgBottom: isValidHexColor(rec.bgBottom) ? rec.bgBottom.trim() : '#120309',
      accent: isValidHexColor(rec.accent) ? rec.accent.trim() : '#f5c249',
      glowColor: isValidHexColor(rec.glowColor) ? rec.glowColor.trim() : '#fbbf24',
      particles:
        typeof rec.particles === 'string' &&
        VALID_CUSTOM_PARTICLES.has(rec.particles as CustomParticleStyle)
          ? (rec.particles as CustomParticleStyle)
          : 'sparks',
      zoomIntensity:
        typeof rec.zoomIntensity === 'number' && Number.isFinite(rec.zoomIntensity)
          ? Math.max(0.5, Math.min(2.2, Number(rec.zoomIntensity.toFixed(2))))
          : 1.15,
      motionSpeed:
        typeof rec.motionSpeed === 'number' && Number.isFinite(rec.motionSpeed)
          ? Math.max(0.4, Math.min(2.2, Number(rec.motionSpeed.toFixed(2))))
          : 1.1,
      defaultLayoutMode:
        typeof rec.defaultLayoutMode === 'string' &&
        VALID_LAYOUT_MODES.has(rec.defaultLayoutMode as SceneLayoutMode)
          ? (rec.defaultLayoutMode as SceneLayoutMode)
          : 'standard_emblem',
      preferredMotionPreset:
        typeof rec.preferredMotionPreset === 'string' &&
        VALID_CUSTOM_MOTIONS.has(rec.preferredMotionPreset as CustomMotionPreset)
          ? (rec.preferredMotionPreset as CustomMotionPreset)
          : 'float',
      triggerKeywords: Array.from(new Set(rawKeywords)).slice(0, 16),
      createdAt: new Date().toISOString(),
    };
  };

  // Fast-path for valid JSON skill files
  if (params.fileName.toLowerCase().endsWith('.json') || raw.startsWith('{')) {
    try {
      const parsedJson = JSON.parse(raw) as Record<string, unknown>;
      return normalizeProfile(parsedJson);
    } catch {
      // fall through to AI parser
    }
  }

  const currentTextLock = loadStickyModelLocks().lockedTextModel;
  const candidates = buildRankedTextCandidates(
    params.keys,
    currentTextLock,
    params.preferredKeyId || null,
    KEYLESS_POLLINATIONS_KEY,
    'mp4_director',
  );

  const systemPrompt = `You are OmniFlow MP4 Visual Skill Compiler.
Parse the uploaded Markdown/Text animation skill file into a single clean JSON Visual Style Profile for a 60fps Canvas MP4 video engine.
Return ONLY valid JSON with NO markdown fences:
{
  "name": "Short clean profile name",
  "description": "1-sentence summary of visual mood & motion rules",
  "bgTop": "#350a18",
  "bgBottom": "#120309",
  "accent": "#f5c249",
  "glowColor": "#fbbf24",
  "particles": "stars" | "sparks" | "dust" | "petals" | "none",
  "zoomIntensity": 1.15,
  "motionSpeed": 1.1,
  "defaultLayoutMode": "standard_emblem" | "split_compare" | "bullet_list_123",
  "preferredMotionPreset": "float" | "pulse" | "orbit" | "ken-burns",
  "triggerKeywords": ["keyword1", "keyword2"]
}`;

  const clippedRaw = raw.slice(0, 7500);
  for (let i = 0; i < Math.min(candidates.length, 3); i++) {
    const key = candidates[i].key;
    const t0 = performance.now();
    try {
      const turn =
        key.provider === 'gemini'
          ? await callGeminiSingleTurn(
              key,
              systemPrompt,
              [{ role: 'user', parts: [{ text: `Skill file: ${params.fileName}\n\n${clippedRaw}` }] }],
              false,
              params.signal,
            )
          : await callOpenAiSingleTurn(
              key,
              [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: `Skill file: ${params.fileName}\n\n${clippedRaw}` },
              ],
              false,
              params.signal,
            );
      const latencyMs = Math.round(performance.now() - t0);
      onKeyHealthUpdateSafe(params.onKeyHealthUpdate, key.id, 'healthy', latencyMs, `Verified (${key.model})`);

      const text = turn.text.trim();
      const fenced = text.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
      const body = (fenced ? fenced[1] : text).trim();
      const firstObj = body.indexOf('{');
      const lastObj = body.lastIndexOf('}');
      const sliced = firstObj !== -1 && lastObj > firstObj ? body.slice(firstObj, lastObj + 1) : body;
      const parsed = JSON.parse(
        sliced.replace(/[\u201C\u201D]/g, '"').replace(/,\s*([}\]])/g, '$1'),
      ) as Record<string, unknown>;
      return normalizeProfile(parsed);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  // Deterministic regex fallback for Markdown files if offline
  const hexes = raw.match(/#[0-9a-fA-F]{6}\b/g) || [];
  const heading = raw.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const fbAnim = buildDeterministicShotAnimFallback(raw);
  return normalizeProfile({
    name: heading || cleanName,
    description: `Parsed skill profile from ${params.fileName}`,
    bgTop: hexes[0] || fbAnim.bgTop || '#350a18',
    bgBottom: hexes[1] || fbAnim.bgBottom || '#120309',
    accent: hexes[2] || fbAnim.accent || '#f5c249',
    glowColor: hexes[3] || fbAnim.glowColor || '#fbbf24',
    particles: fbAnim.particles || 'sparks',
    zoomIntensity: fbAnim.zoomIntensity || 1.15,
    motionSpeed: fbAnim.motionSpeed || 1.1,
    preferredMotionPreset: fbAnim.svgMotionPreset || 'float',
  });
}

function onKeyHealthUpdateSafe(
  fn: (keyId: string, status: KeyHealthStatus, latencyMs?: number, detail?: string) => void,
  keyId: string,
  status: KeyHealthStatus,
  latencyMs?: number,
  detail?: string,
) {
  if (keyId !== KEYLESS_POLLINATIONS_ID) {
    fn(keyId, status, latencyMs, detail);
  }
}

/**
 * Autonomous Self-Coding 3D/Canvas Scene Generator (Free AI -> Live Procedural Code).
 * Uses the active Free AI provider chain (Gemini / OpenRouter free tier) with a 15s per-model
 * AbortController timeout to write a clean, self-contained HTML5 Canvas 2D/3D procedural draw function:
 *   (ctx, width, height, progress, time, audioLevel, palette) => { ... }
 */
export async function generateSelfCodedCanvasAnimationWithAi(params: {
  prompt: string;
  brand?: CreatorBrandProfile;
  visualPreset?: VisualPresetId;
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  source?: 'manual' | 'auto_coded';
  signal?: AbortSignal;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<{
  preset: SelfCodedAnimationPreset;
  providerLabel: string;
  modelUsed: string;
}> {
  const cleanPrompt = params.prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Please describe the 3D/Canvas animation you want AI to code.');
  }

  const effectiveCategory: VisualPresetId =
    params.visualPreset || params.brand?.visualPreset || 'custom_topic';
  const categoryArtBlock = buildCategoryArtDirectionPromptBlock(effectiveCategory);

  const currentTextLock = loadStickyModelLocks().lockedTextModel;
  const candidates = buildRankedTextCandidates(
    params.keys,
    currentTextLock,
    params.preferredKeyId || null,
    KEYLESS_POLLINATIONS_KEY,
    'mp4_director',
  );

  const systemPrompt = `You are OmniFlow's Senior Creative Coding & Cinema-Grade 3D HTML5 Canvas Graphics Director.
Write a clean, luminous, 60fps procedural HTML5 Canvas 2D/3D animation function body for a broadcast-quality video shot.

${categoryArtBlock}

OUTPUT FORMAT:
Return ONLY valid JSON (no markdown commentary outside JSON):
{
  "name": "Short 2-4 word display name",
  "keywords": ["keyword1", "keyword2", "hindi_keyword1", "hindi_keyword2"],
  "code": "JavaScript function body here"
}

STRICT TECHNICAL RULES FOR "code":
1. Signature variables already in scope:
   - ctx (CanvasRenderingContext2D)
   - width (number, canvas width in px)
   - height (number, canvas height in px)
   - progress (number 0..1 across shot duration)
   - time (number, continuous elapsed seconds for 60fps animation)
   - audioLevel (number 0..1 voice reactivity pulse)
   - palette ({ primary, secondary, accent, glow, bgTop, bgBottom, isDark })
2. STRICT SANDBOX SAFETY:
   - Use ONLY ctx, Math, Array, Object, Number, String, palette, width, height, progress, time, audioLevel.
   - NEVER reference window, document, fetch, Image, drawImage, setTimeout, requestAnimationFrame, eval, Function, localStorage, or any URL.
   - Keep code concise (under 7500 chars), silky smooth at 60fps (max ~120 particles/segments), and guaranteed zero division-by-zero or NaN coordinates.`;

  const userPayload = `Visual Concept Request (Hindi/English): ${cleanPrompt}
Video Category: ${effectiveCategory}
Brand Style Context: ${params.brand?.brandName || 'OmniFlow Studio'}
Write cinema-grade, multi-layered, studio-lit, audio-reactive 60fps Canvas 2D/3D procedural code now.`;

  let lastError = 'No active AI model could generate valid Canvas animation code.';
  const maxAttempts = Math.min(candidates.length, 4);

  for (let i = 0; i < maxAttempts; i++) {
    const key = candidates[i].key;
    const t0 = performance.now();
    const timeoutController = new AbortController();
    const timer = window.setTimeout(() => timeoutController.abort(), 15_000);
    const onExternalAbort = () => timeoutController.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const turn =
        key.provider === 'gemini'
          ? await callGeminiSingleTurn(
              key,
              systemPrompt,
              [{ role: 'user', parts: [{ text: userPayload }] }],
              false,
              timeoutController.signal,
            )
          : await callOpenAiSingleTurn(
              key,
              [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPayload },
              ],
              false,
              timeoutController.signal,
            );

      const latencyMs = Math.round(performance.now() - t0);
      onKeyHealthUpdateSafe(
        params.onKeyHealthUpdate,
        key.id,
        'healthy',
        latencyMs,
        `Self-Coded 3D (${key.model})`,
      );

      const raw = turn.text.trim();
      const fenced = raw.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
      const bodyStr = (fenced ? fenced[1] : raw).trim();
      const firstObj = bodyStr.indexOf('{');
      const lastObj = bodyStr.lastIndexOf('}');
      const sliced =
        firstObj !== -1 && lastObj > firstObj ? bodyStr.slice(firstObj, lastObj + 1) : bodyStr;

      const parsed = JSON.parse(
        sliced.replace(/,\s*([}\]])/g, '$1'),
      ) as {
        name?: string;
        keywords?: string[];
        code?: string;
      };

      const extractedBody = extractProceduralFunctionBody(String(parsed.code || ''));
      const compiled = compileSelfCodedDrawFn(extractedBody);
      if (!compiled.fn) {
        lastError = compiled.error || 'AI returned unsafe or uncompilable Canvas code.';
        continue;
      }

      const nowIso = new Date().toISOString();
      const cleanName =
        String(parsed.name || cleanPrompt)
          .replace(/[^\p{L}\p{N}\s\-+]/gu, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 48) || 'AI Procedural 3D Scene';

      const rawKeywords = Array.isArray(parsed.keywords)
        ? parsed.keywords.map((k) => String(k).trim()).filter(Boolean)
        : [];
      const fallbackKeywords = cleanPrompt
        .split(/[\s,।|]+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 3)
        .slice(0, 6);
      const uniqueKeywords = Array.from(new Set([...rawKeywords, ...fallbackKeywords])).slice(0, 12);

      const preset: SelfCodedAnimationPreset = {
        id: `sc3d_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        prompt: cleanPrompt.slice(0, 300),
        keywords: uniqueKeywords,
        code: extractedBody,
        source: params.source || 'manual',
        category: effectiveCategory,
        providerLabel: `${key.provider} · ${key.model}`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      return {
        preset,
        providerLabel: `${key.provider} (${key.model})`,
        modelUsed: key.model,
      };
    } catch (err) {
      if (params.signal?.aborted) {
        throw new DOMException('Cancelled', 'AbortError');
      }
      lastError =
        err instanceof Error
          ? err.name === 'AbortError'
            ? `${key.model} timed out after 15s`
            : err.message
          : 'AI provider failed to code animation.';
    } finally {
      window.clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw new Error(
    `Could not generate procedural Canvas code from active AI providers (${lastError}). Check your Gemini/OpenRouter key or try a simpler visual description.`,
  );
}

/**
 * 1-Tap "✨ Enhance & Polish Visual":
 * Takes any existing AI self-coded procedural Canvas scene and uses the active Free AI model
 * to dramatically elevate its studio lighting, 3-layer depth, additive light blooms,
 * parallax particles, smooth 60fps harmonic motion, and audio-reactivity while preserving its subject.
 */
export async function enhanceSelfCodedCanvasAnimationWithAi(params: {
  existing: SelfCodedAnimationPreset;
  visualPreset?: VisualPresetId;
  brand?: CreatorBrandProfile;
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  signal?: AbortSignal;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<{
  preset: SelfCodedAnimationPreset;
  providerLabel: string;
  modelUsed: string;
}> {
  const effectiveCategory: VisualPresetId =
    params.visualPreset || params.existing.category || params.brand?.visualPreset || 'custom_topic';
  const categoryArtBlock = buildCategoryArtDirectionPromptBlock(effectiveCategory);

  const currentTextLock = loadStickyModelLocks().lockedTextModel;
  const candidates = buildRankedTextCandidates(
    params.keys,
    currentTextLock,
    params.preferredKeyId || null,
    KEYLESS_POLLINATIONS_KEY,
    'mp4_director',
  );

  const systemPrompt = `You are OmniFlow's Principal Cinema VFX & HTML5 Canvas Visual Polish Director.
Your job is to UPGRADE and POLISH an existing procedural HTML5 Canvas 2D/3D animation function into broadcast cinema quality while faithfully keeping its exact subject and concept.

${categoryArtBlock}

SPECIFIC POLISH UPGRADES TO APPLY:
- Upgrade flat colors to rich multi-stop createRadialGradient / createLinearGradient studio shading.
- Add volumetric rim-lighting, soft ctx.shadowBlur glows, and additive light blooms (ctx.globalCompositeOperation = 'lighter', then restore 'source-over').
- Add multi-depth parallax ambient particles (near/mid/far) and harmonic micro-motion (Math.sin/Math.cos) with smooth audioLevel reactivity.
- Remove ANY rectangular border boxes, crude frames, or opaque full-screen fills so the background blends seamlessly.
- Keep the focal art strictly inside the middle safe zone (25%..72% height, centered at width * 0.5, height * 0.46).

OUTPUT FORMAT:
Return ONLY valid JSON:
{
  "code": "Upgraded JavaScript function body here"
}

STRICT SANDBOX SAFETY:
- Signature variables in scope: ctx, width, height, progress, time, audioLevel, palette.
- NEVER reference window, document, fetch, Image, drawImage, setTimeout, requestAnimationFrame, eval, Function, localStorage, or any URL.
- Keep code under 8500 chars, fast at 60fps, and zero NaN/division-by-zero bugs.`;

  const userPayload = `Scene Name: ${params.existing.name}
Original Concept: ${params.existing.prompt}
Target Category: ${effectiveCategory}

CURRENT CANVAS CODE TO ENHANCE & POLISH:
${params.existing.code.slice(0, 7000)}

Upgrade its lighting, additive light blooms, 3-layer parallax particle depth, and 60fps smoothness now.`;

  let lastError = 'No active AI model could polish the Canvas animation.';
  const maxAttempts = Math.min(candidates.length, 4);

  for (let i = 0; i < maxAttempts; i++) {
    const key = candidates[i].key;
    const t0 = performance.now();
    const timeoutController = new AbortController();
    const timer = window.setTimeout(() => timeoutController.abort(), 15_000);
    const onExternalAbort = () => timeoutController.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const turn =
        key.provider === 'gemini'
          ? await callGeminiSingleTurn(
              key,
              systemPrompt,
              [{ role: 'user', parts: [{ text: userPayload }] }],
              false,
              timeoutController.signal,
            )
          : await callOpenAiSingleTurn(
              key,
              [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPayload },
              ],
              false,
              timeoutController.signal,
            );

      const latencyMs = Math.round(performance.now() - t0);
      onKeyHealthUpdateSafe(
        params.onKeyHealthUpdate,
        key.id,
        'healthy',
        latencyMs,
        `Polish 3D (${key.model})`,
      );

      const raw = turn.text.trim();
      const fenced = raw.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
      const bodyStr = (fenced ? fenced[1] : raw).trim();
      const firstObj = bodyStr.indexOf('{');
      const lastObj = bodyStr.lastIndexOf('}');
      const sliced =
        firstObj !== -1 && lastObj > firstObj ? bodyStr.slice(firstObj, lastObj + 1) : bodyStr;

      const parsed = JSON.parse(sliced.replace(/,\s*([}\]])/g, '$1')) as { code?: string };
      const extractedBody = extractProceduralFunctionBody(String(parsed.code || ''));
      const compiled = compileSelfCodedDrawFn(extractedBody);
      if (!compiled.fn) {
        lastError = compiled.error || 'AI returned unsafe or uncompilable polished Canvas code.';
        continue;
      }

      const nowIso = new Date().toISOString();
      const polishedPreset: SelfCodedAnimationPreset = {
        ...params.existing,
        code: extractedBody,
        category: effectiveCategory,
        providerLabel: `${key.provider} · ${key.model}`,
        polishedAt: nowIso,
        updatedAt: nowIso,
      };

      return {
        preset: polishedPreset,
        providerLabel: `${key.provider} (${key.model})`,
        modelUsed: key.model,
      };
    } catch (err) {
      if (params.signal?.aborted) {
        throw new DOMException('Cancelled', 'AbortError');
      }
      lastError =
        err instanceof Error
          ? err.name === 'AbortError'
            ? `${key.model} timed out after 15s`
            : err.message
          : 'AI provider failed to polish animation.';
    } finally {
      window.clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw new Error(
    `Could not enhance & polish visual from active AI providers (${lastError}). Retry or switch API key.`,
  );
}




