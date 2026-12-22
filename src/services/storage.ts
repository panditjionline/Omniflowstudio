import {
  DEFAULT_SEO_FORM,
  inferLanguageFromPath,
  PROVIDER_PRESETS,
  STARTER_WORKSPACE_FILES,
} from '../data/starterWorkspace';
import {
  ApiKeyEntry,
  ChatMessage,
  ChatSession,
  ClonedVoiceProfile,
  CloudflareConfig,
  CustomSkill,
  ElevenLabsKeyEntry,
  FreeClonerConfig,
  GeminiVoiceName,
  ImageGenerationEngine,
  KeyQuotaInfo,
  MediaEnginePreferences,
  MemoryItem,
  ProviderId,
  SeoFormState,
  StickyLockCategory,
  StickyModelLock,
  StickyModelLocksState,
  StudioBackupBundle,
  VideoApiKeyEntry,
  VideoProviderId,
  VirtualFile,
  VoiceEngineMode,
} from '../types/studio';

const STORAGE_KEYS = {
  API_KEYS: 'omniflow_api_keys_v1',
  VIDEO_API_KEYS: 'omniflow_video_keys_v1',
  ELEVENLABS_KEYS: 'omniflow_elevenlabs_keys_v1',
  CLOUDFLARE_CONFIG: 'omniflow_cloudflare_config_v1',
  CLONED_VOICES: 'omniflow_cloned_voices_v1',
  FREE_CLONER_CONFIG: 'omniflow_free_cloner_v1',
  MEDIA_ENGINE_PREFS: 'omniflow_media_engine_prefs_v1',
  STICKY_MODEL_LOCKS: 'omniflow_sticky_model_locks_v1',
  WORKSPACE_FILES: 'omniflow_workspace_files_v1',
  WORKSPACE_PROJECT_NAME: 'omniflow_workspace_project_name_v1',
  CHAT_MESSAGES: 'omniflow_chat_messages_v1',
  SEO_FORM: 'omniflow_seo_form_v1',
  MEMORIES: 'omniflow_memories_v1',
  CUSTOM_SKILLS: 'omniflow_custom_skills_v1',
  KEY_POOL_STATE: 'omniflow_key_pool_state_v1',
} as const;

const VALID_PROVIDERS: ProviderId[] = [
  'gemini',
  'openrouter',
  'groq',
  'nvidia',
  'pollinations',
  'huggingface',
  'custom',
];
const VALID_VIDEO_PROVIDERS: VideoProviderId[] = ['veo', 'fal', 'huggingface', 'custom_video'];

export const STARTER_CUSTOM_SKILLS: CustomSkill[] = [
  {
    id: 'skill_ui_auditor',
    name: 'Mobile UX Auditor',
    roleTrigger: 'Audit mobile ergonomics, 44px touch targets, contrast, and layout bugs',
    instructions:
      'Review screenshots or HTML/CSS code strictly for 375px–430px smartphone usability, WCAG AA contrast, thumb-zone reachability, and overflow bugs. Provide concrete CSS/HTML fixes.',
    outputFormat: '1) Critical Issues (max 5 bullets)\n2) Exact Code Patch via write_file',
    pinned: true,
    createdAt: Date.now(),
  },
  {
    id: 'skill_hinglish_reels',
    name: 'Hinglish Reels Hook',
    roleTrigger: 'Write punchy 30-45s Hindi/Hinglish creator scripts with visual cues',
    instructions:
      'Write natural, high-retention Hindi/Hinglish short video scripts starting with a 3-second pattern-interrupt hook, concise pacing, and clear spoken narration ready for Voice Studio.',
    outputFormat: '[0-3s Hook]\n[4-30s Core Value]\n[31-40s CTA]',
    pinned: true,
    createdAt: Date.now(),
  },
];

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadApiKeys(): ApiKeyEntry[] {
  const parsed = safeParseJson<ApiKeyEntry[]>(
    window.localStorage.getItem(STORAGE_KEYS.API_KEYS),
    [],
  );
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.apiKey === 'string' &&
        VALID_PROVIDERS.includes(item.provider),
    )
    .sort((a, b) => a.priority - b.priority);
}

export function saveApiKeys(keys: ApiKeyEntry[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.API_KEYS, JSON.stringify(keys));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadWorkspaceFiles(): VirtualFile[] {
  const parsed = safeParseJson<VirtualFile[]>(
    window.localStorage.getItem(STORAGE_KEYS.WORKSPACE_FILES),
    [],
  );
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return STARTER_WORKSPACE_FILES.map((file) => ({ ...file }));
  }
  return parsed
    .filter((f) => f && typeof f.path === 'string' && typeof f.content === 'string')
    .map((f) => ({
      ...f,
      language: f.language || inferLanguageFromPath(f.path),
      updatedAt: typeof f.updatedAt === 'number' ? f.updatedAt : Date.now(),
    }));
}

export function saveWorkspaceFiles(files: VirtualFile[]): void {
  try {
    const serialized = JSON.stringify(files);
    // Keep localStorage under 2.5 MB; IndexedDB (workspaceDb.ts) holds full large/image-rich projects up to 40 MB+
    if (serialized.length <= 2_500_000) {
      window.localStorage.setItem(STORAGE_KEYS.WORKSPACE_FILES, serialized);
    } else {
      const textOnly = files.filter((f) => !f.content.startsWith('data:image/'));
      const textSerialized = JSON.stringify(textOnly);
      if (textSerialized.length <= 2_500_000) {
        window.localStorage.setItem(STORAGE_KEYS.WORKSPACE_FILES, textSerialized);
      }
    }
  } catch {
    // Ignore quota overflow (IndexedDB stores full snapshot)
  }
}

export function loadWorkspaceProjectName(): string {
  try {
    return (window.localStorage.getItem(STORAGE_KEYS.WORKSPACE_PROJECT_NAME) || '').trim();
  } catch {
    return '';
  }
}

export function saveWorkspaceProjectName(name: string): void {
  try {
    const clean = name.trim();
    if (clean) {
      window.localStorage.setItem(STORAGE_KEYS.WORKSPACE_PROJECT_NAME, clean);
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.WORKSPACE_PROJECT_NAME);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadChatMessages(): ChatMessage[] {
  const parsed = safeParseJson<ChatMessage[]>(
    window.localStorage.getItem(STORAGE_KEYS.CHAT_MESSAGES),
    [],
  );
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((m) => m && typeof m.id === 'string' && typeof m.content === 'string')
    .map((m) => (m.autoRenderMp4InChat ? { ...m, autoRenderMp4InChat: false } : m));
}

export function saveChatMessages(messages: ChatMessage[]): void {
  try {
    // Strip heavy base64, preview data URLs, raw File objects, and one-shot auto-render flags
    const lightweight = messages.slice(-60).map((msg) => {
      const baseMsg: ChatMessage = msg.autoRenderMp4InChat
        ? { ...msg, autoRenderMp4InChat: false }
        : { ...msg };
      if (!baseMsg.attachments || baseMsg.attachments.length === 0) return baseMsg;
      return {
        ...baseMsg,
        attachments: baseMsg.attachments.map((att) => ({
          id: att.id,
          name: att.name,
          mimeType: att.mimeType,
          sizeBytes: att.sizeBytes,
          kind: att.kind,
          truncated: att.truncated,
          compressedFromBytes: att.compressedFromBytes,
          fromZipName: att.fromZipName,
        })),
      };
    });
    window.localStorage.setItem(
      STORAGE_KEYS.CHAT_MESSAGES,
      JSON.stringify(lightweight),
    );
  } catch {
    // Ignore quota overflow
  }
}

export function loadSeoForm(): SeoFormState {
  const parsed = safeParseJson<Partial<SeoFormState>>(
    window.localStorage.getItem(STORAGE_KEYS.SEO_FORM),
    {},
  );
  return { ...DEFAULT_SEO_FORM, ...parsed };
}

export function saveSeoForm(form: SeoFormState): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.SEO_FORM, JSON.stringify(form));
  } catch {
    // Ignore quota overflow
  }
}

export const DEFAULT_MEDIA_ENGINE_PREFS: MediaEnginePreferences = {
  imageEngine: 'auto',
  voiceMode: 'auto',
  geminiVoice: 'Kore',
  videoImageEngine: 'auto',
};

const VALID_IMAGE_ENGINES: ImageGenerationEngine[] = [
  'auto',
  'cloudflare',
  'openrouter',
  'gemini',
  'huggingface',
  'pollinations',
];
const VALID_VOICE_MODES: VoiceEngineMode[] = ['auto', 'elevenlabs', 'gemini', 'free_only'];
const VALID_GEMINI_VOICES: GeminiVoiceName[] = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr', 'Aoede'];

export const DEFAULT_CLOUDFLARE_MODELS: string[] = [
  '@cf/black-forest-labs/flux-1-schnell',
  '@cf/stabilityai/stable-diffusion-xl-base-1.0',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
];

export const DEFAULT_CLOUDFLARE_CONFIG: CloudflareConfig = {
  workerProxyUrl: '',
  accountId: '',
  apiToken: '',
  modelId: '@cf/black-forest-labs/flux-1-schnell',
  supportedModels: [...DEFAULT_CLOUDFLARE_MODELS],
};

function sanitizeStringArray(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string') {
      const cleaned = item.trim();
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        unique.push(cleaned);
      }
    }
  }
  return unique.length > 0 ? unique : undefined;
}

function sanitizeQuotaInfo(raw: unknown): KeyQuotaInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const q = raw as Partial<KeyQuotaInfo>;
  const clean: KeyQuotaInfo = {};
  if (typeof q.remainingUsd === 'number' && Number.isFinite(q.remainingUsd)) {
    clean.remainingUsd = q.remainingUsd;
  }
  if (typeof q.totalUsd === 'number' && Number.isFinite(q.totalUsd)) {
    clean.totalUsd = q.totalUsd;
  }
  if (typeof q.usedUsd === 'number' && Number.isFinite(q.usedUsd)) {
    clean.usedUsd = q.usedUsd;
  }
  if (typeof q.quotaLabel === 'string' && q.quotaLabel.trim()) {
    clean.quotaLabel = q.quotaLabel.trim();
  }
  if (typeof q.tierLabel === 'string' && q.tierLabel.trim()) {
    clean.tierLabel = q.tierLabel.trim();
  }
  const scopes = sanitizeStringArray(q.scopes);
  if (scopes) clean.scopes = scopes;
  if (typeof q.hasInferenceScope === 'boolean') {
    clean.hasInferenceScope = q.hasInferenceScope;
  }
  if (typeof q.lastSyncedAt === 'number' && Number.isFinite(q.lastSyncedAt)) {
    clean.lastSyncedAt = q.lastSyncedAt;
  }
  if (typeof q.lastQuotaError === 'string' && q.lastQuotaError.trim()) {
    clean.lastQuotaError = q.lastQuotaError.trim();
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function sanitizeCloudflareConfig(raw: unknown): CloudflareConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CLOUDFLARE_CONFIG };
  const rec = raw as Partial<CloudflareConfig>;
  const models = sanitizeStringArray(rec.supportedModels) || [...DEFAULT_CLOUDFLARE_MODELS];
  return {
    workerProxyUrl: typeof rec.workerProxyUrl === 'string' ? rec.workerProxyUrl.trim() : '',
    accountId: typeof rec.accountId === 'string' ? rec.accountId.trim() : '',
    apiToken: typeof rec.apiToken === 'string' ? rec.apiToken.trim() : '',
    modelId:
      typeof rec.modelId === 'string' && rec.modelId.trim()
        ? rec.modelId.trim()
        : DEFAULT_CLOUDFLARE_CONFIG.modelId,
    supportedModels: models,
    usageToday:
      typeof rec.usageToday === 'number' && Number.isFinite(rec.usageToday)
        ? rec.usageToday
        : undefined,
    usageDate: typeof rec.usageDate === 'string' ? rec.usageDate : undefined,
    lastSyncedAt:
      typeof rec.lastSyncedAt === 'number' && Number.isFinite(rec.lastSyncedAt)
        ? rec.lastSyncedAt
        : undefined,
  };
}

export function loadCloudflareConfig(): CloudflareConfig {
  const parsed = safeParseJson<Partial<CloudflareConfig>>(
    window.localStorage.getItem(STORAGE_KEYS.CLOUDFLARE_CONFIG),
    {},
  );
  return sanitizeCloudflareConfig(parsed);
}

export function saveCloudflareConfig(config: CloudflareConfig): CloudflareConfig {
  const clean = sanitizeCloudflareConfig(config);
  try {
    window.localStorage.setItem(STORAGE_KEYS.CLOUDFLARE_CONFIG, JSON.stringify(clean));
  } catch {
    // Ignore quota overflow
  }
  return clean;
}

export const STICKY_LOCKS_EVENT = 'omniflow:sticky-model-locks-changed';

const VALID_LOCK_PROVIDERS = new Set<string>([
  'gemini',
  'openrouter',
  'groq',
  'nvidia',
  'pollinations',
  'huggingface',
  'custom',
  'cloudflare',
]);

function sanitizeStickyLock(
  raw: unknown,
  category: StickyLockCategory,
): StickyModelLock | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<StickyModelLock>;
  if (!r.locked) return null;
  if (typeof r.keyId !== 'string' || !r.keyId.trim()) return null;
  if (typeof r.model !== 'string' || !r.model.trim()) return null;
  if (typeof r.provider !== 'string' || !VALID_LOCK_PROVIDERS.has(r.provider)) return null;
  return {
    locked: true,
    category,
    keyId: r.keyId.trim(),
    provider: r.provider as StickyModelLock['provider'],
    providerLabel:
      typeof r.providerLabel === 'string' && r.providerLabel.trim()
        ? r.providerLabel.trim()
        : r.provider,
    model: r.model.trim(),
    lockedAt: typeof r.lockedAt === 'number' && Number.isFinite(r.lockedAt) ? r.lockedAt : Date.now(),
    source: r.source === 'manual' ? 'manual' : 'auto',
  };
}

export function loadStickyModelLocks(): StickyModelLocksState {
  const parsed = safeParseJson<Partial<StickyModelLocksState>>(
    window.localStorage.getItem(STORAGE_KEYS.STICKY_MODEL_LOCKS),
    {},
  );
  return {
    lockedTextModel: sanitizeStickyLock(parsed.lockedTextModel, 'text'),
    lockedImageModel: sanitizeStickyLock(parsed.lockedImageModel, 'image'),
  };
}

export function saveStickyModelLocks(locks: StickyModelLocksState): StickyModelLocksState {
  const clean: StickyModelLocksState = {
    lockedTextModel: sanitizeStickyLock(locks.lockedTextModel, 'text'),
    lockedImageModel: sanitizeStickyLock(locks.lockedImageModel, 'image'),
  };
  try {
    window.localStorage.setItem(STORAGE_KEYS.STICKY_MODEL_LOCKS, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent(STICKY_LOCKS_EVENT, { detail: clean }));
  } catch {
    // Ignore quota overflow
  }
  return clean;
}

export function updateStickyModelLock(
  category: StickyLockCategory,
  lock: StickyModelLock | null,
): StickyModelLocksState {
  const current = loadStickyModelLocks();
  const next: StickyModelLocksState =
    category === 'text'
      ? { ...current, lockedTextModel: lock }
      : { ...current, lockedImageModel: lock };
  return saveStickyModelLocks(next);
}

function sanitizeMediaEnginePrefs(raw: unknown): MediaEnginePreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_MEDIA_ENGINE_PREFS };
  const rec = raw as Partial<MediaEnginePreferences>;
  return {
    imageEngine: VALID_IMAGE_ENGINES.includes(rec.imageEngine as ImageGenerationEngine)
      ? (rec.imageEngine as ImageGenerationEngine)
      : DEFAULT_MEDIA_ENGINE_PREFS.imageEngine,
    voiceMode: VALID_VOICE_MODES.includes(rec.voiceMode as VoiceEngineMode)
      ? (rec.voiceMode as VoiceEngineMode)
      : DEFAULT_MEDIA_ENGINE_PREFS.voiceMode,
    geminiVoice: VALID_GEMINI_VOICES.includes(rec.geminiVoice as GeminiVoiceName)
      ? (rec.geminiVoice as GeminiVoiceName)
      : DEFAULT_MEDIA_ENGINE_PREFS.geminiVoice,
    videoImageEngine: VALID_IMAGE_ENGINES.includes(rec.videoImageEngine as ImageGenerationEngine)
      ? (rec.videoImageEngine as ImageGenerationEngine)
      : DEFAULT_MEDIA_ENGINE_PREFS.videoImageEngine,
  };
}

export function loadMediaEnginePrefs(): MediaEnginePreferences {
  const parsed = safeParseJson<Partial<MediaEnginePreferences>>(
    window.localStorage.getItem(STORAGE_KEYS.MEDIA_ENGINE_PREFS),
    {},
  );
  return sanitizeMediaEnginePrefs(parsed);
}

export function saveMediaEnginePrefs(patch: Partial<MediaEnginePreferences>): MediaEnginePreferences {
  const merged = sanitizeMediaEnginePrefs({ ...loadMediaEnginePrefs(), ...patch });
  try {
    window.localStorage.setItem(STORAGE_KEYS.MEDIA_ENGINE_PREFS, JSON.stringify(merged));
  } catch {
    // Ignore quota overflow
  }
  return merged;
}

export interface ExportedKeyBundle {
  schema: 'omniflow-keys-v2';
  exportedAt: string;
  keys: Array<{
    id: string;
    label: string;
    provider: ProviderId;
    apiKey: string;
    model: string;
    customEndpoint?: string;
    priority: number;
    enabled: boolean;
    supportedModels?: string[];
    quota?: KeyQuotaInfo;
    usageToday?: number;
    usageDate?: string;
  }>;
  videoKeys: VideoApiKeyEntry[];
  elevenLabsKeys: Array<{
    id: string;
    label: string;
    apiKey: string;
    enabled: boolean;
    priority: number;
    characterCount?: number;
    characterLimit?: number;
    tier?: string;
    lastCheckedAt?: number;
  }>;
  cloudflareConfig?: CloudflareConfig;
  enginePrefs?: MediaEnginePreferences;
}

export function buildKeysExportJson(
  keys: ApiKeyEntry[],
  videoKeys: VideoApiKeyEntry[] = [],
  elevenLabsKeys: ElevenLabsKeyEntry[] = [],
  enginePrefs?: MediaEnginePreferences,
  cloudflareConfig?: CloudflareConfig,
): string {
  const payload: ExportedKeyBundle = {
    schema: 'omniflow-keys-v2',
    exportedAt: new Date().toISOString(),
    keys: keys.map((k, index) => ({
      id: k.id,
      label: k.label,
      provider: k.provider,
      apiKey: k.apiKey,
      model: k.model,
      customEndpoint: k.customEndpoint,
      priority: index,
      enabled: k.enabled,
      supportedModels: k.supportedModels,
      quota: k.quota,
      usageToday: k.usageToday,
      usageDate: k.usageDate,
    })),
    videoKeys: videoKeys.map((vk) => ({
      id: vk.id,
      label: vk.label,
      provider: vk.provider,
      apiKey: vk.apiKey,
      model: vk.model,
      customEndpoint: vk.customEndpoint,
    })),
    elevenLabsKeys: elevenLabsKeys.map((ek, idx) => ({
      id: ek.id,
      label: ek.label,
      apiKey: ek.apiKey,
      enabled: ek.enabled,
      priority: idx,
      characterCount: ek.characterCount,
      characterLimit: ek.characterLimit,
      tier: ek.tier,
      lastCheckedAt: ek.lastCheckedAt,
    })),
    cloudflareConfig: sanitizeCloudflareConfig(cloudflareConfig || loadCloudflareConfig()),
    enginePrefs: enginePrefs || loadMediaEnginePrefs(),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedKeysJson(
  rawJson: string,
  existingKeys: ApiKeyEntry[],
  existingVideoKeys: VideoApiKeyEntry[] = [],
  existingElevenLabsKeys: ElevenLabsKeyEntry[] = [],
): {
  imported: ApiKeyEntry[];
  addedCount: number;
  hasKeysSection: boolean;
  importedVideoKeys: VideoApiKeyEntry[];
  addedVideoCount: number;
  hasVideoKeysSection: boolean;
  importedElevenLabsKeys: ElevenLabsKeyEntry[];
  addedElevenLabsCount: number;
  hasElevenLabsKeysSection: boolean;
  importedCloudflareConfig?: CloudflareConfig;
  importedEnginePrefs?: MediaEnginePreferences;
  error?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      imported: existingKeys,
      addedCount: 0,
      hasKeysSection: false,
      importedVideoKeys: existingVideoKeys,
      addedVideoCount: 0,
      hasVideoKeysSection: false,
      importedElevenLabsKeys: existingElevenLabsKeys,
      addedElevenLabsCount: 0,
      hasElevenLabsKeysSection: false,
      error: 'Invalid JSON syntax. Please select a valid OmniFlow keys backup file.',
    };
  }

  const rootObj =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;

  const hasKeysSection = Array.isArray(parsed) || Boolean(rootObj && Array.isArray(rootObj.keys));
  const hasVideoKeysSection = Boolean(rootObj && Array.isArray(rootObj.videoKeys));
  const hasElevenLabsKeysSection = Boolean(rootObj && Array.isArray(rootObj.elevenLabsKeys));
  const hasCloudflareSection = Boolean(
    rootObj && rootObj.cloudflareConfig && typeof rootObj.cloudflareConfig === 'object',
  );

  const candidateList = Array.isArray(parsed)
    ? parsed
    : rootObj && Array.isArray(rootObj.keys)
      ? (rootObj.keys as unknown[])
      : [];

  const candidateVideoList = hasVideoKeysSection ? (rootObj!.videoKeys as unknown[]) : [];
  const candidateElList = hasElevenLabsKeysSection ? (rootObj!.elevenLabsKeys as unknown[]) : [];

  if (
    !hasKeysSection &&
    !hasVideoKeysSection &&
    !hasElevenLabsKeysSection &&
    !hasCloudflareSection
  ) {
    return {
      imported: existingKeys,
      addedCount: 0,
      hasKeysSection: false,
      importedVideoKeys: existingVideoKeys,
      addedVideoCount: 0,
      hasVideoKeysSection: false,
      importedElevenLabsKeys: existingElevenLabsKeys,
      addedElevenLabsCount: 0,
      hasElevenLabsKeysSection: false,
      error:
        'JSON does not contain valid "keys", "videoKeys", "elevenLabsKeys", or "cloudflareConfig" data.',
    };
  }

  const validEntries: ApiKeyEntry[] = [];
  for (const item of candidateList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const provider = rec.provider as ProviderId;
    const apiKey = typeof rec.apiKey === 'string' ? rec.apiKey.trim() : '';
    if (!VALID_PROVIDERS.includes(provider) || !apiKey) continue;

    const preset = PROVIDER_PRESETS[provider];
    validEntries.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `key_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      label:
        typeof rec.label === 'string' && rec.label.trim()
          ? rec.label.trim()
          : `${preset.shortName} Key`,
      provider,
      apiKey,
      model:
        typeof rec.model === 'string' && rec.model.trim()
          ? rec.model.trim()
          : preset.defaultModel,
      customEndpoint:
        typeof rec.customEndpoint === 'string' && rec.customEndpoint.trim()
          ? rec.customEndpoint.trim()
          : undefined,
      priority: typeof rec.priority === 'number' ? rec.priority : validEntries.length,
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
      status: 'untested',
      supportedModels: sanitizeStringArray(rec.supportedModels),
      quota: sanitizeQuotaInfo(rec.quota),
      usageToday:
        typeof rec.usageToday === 'number' && Number.isFinite(rec.usageToday)
          ? rec.usageToday
          : undefined,
      usageDate: typeof rec.usageDate === 'string' ? rec.usageDate : undefined,
    });
  }

  // Merge LLM keys without duplicating identical provider+apiKey+model triples
  const merged = [...existingKeys];
  let addedCount = 0;
  for (const entry of validEntries) {
    const duplicate = merged.some(
      (k) =>
        k.provider === entry.provider &&
        k.apiKey === entry.apiKey &&
        k.model === entry.model &&
        (k.customEndpoint || '') === (entry.customEndpoint || ''),
    );
    if (!duplicate) {
      merged.push({ ...entry, priority: merged.length });
      addedCount += 1;
    }
  }

  // Merge BYOK Video keys (backward-compatible: untouched if absent in v1 backup)
  const mergedVideo = [...existingVideoKeys];
  let validVideoCount = 0;
  let addedVideoCount = 0;
  for (const item of candidateVideoList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const provider = rec.provider as VideoProviderId;
    const apiKey = typeof rec.apiKey === 'string' ? rec.apiKey.trim() : '';
    if (!VALID_VIDEO_PROVIDERS.includes(provider) || !apiKey) continue;
    validVideoCount += 1;
    const model = typeof rec.model === 'string' && rec.model.trim() ? rec.model.trim() : 'default';
    const customEndpoint =
      typeof rec.customEndpoint === 'string' && rec.customEndpoint.trim()
        ? rec.customEndpoint.trim()
        : undefined;
    const dup = mergedVideo.some(
      (vk) =>
        vk.provider === provider &&
        vk.apiKey === apiKey &&
        vk.model === model &&
        (vk.customEndpoint || '') === (customEndpoint || ''),
    );
    if (!dup) {
      mergedVideo.push({
        id:
          typeof rec.id === 'string' && rec.id.trim()
            ? rec.id.trim()
            : `vkey_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label:
          typeof rec.label === 'string' && rec.label.trim()
            ? rec.label.trim()
            : `Video Key #${mergedVideo.length + 1}`,
        provider,
        apiKey,
        model,
        customEndpoint,
      });
      addedVideoCount += 1;
    }
  }

  // Merge ElevenLabs keys (backward-compatible: untouched if absent in v1 backup)
  const mergedEl = [...existingElevenLabsKeys];
  let validElevenLabsCount = 0;
  let addedElevenLabsCount = 0;
  for (const item of candidateElList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const apiKey = typeof rec.apiKey === 'string' ? rec.apiKey.trim() : '';
    if (!apiKey) continue;
    validElevenLabsCount += 1;
    const dup = mergedEl.some((ek) => ek.apiKey === apiKey);
    if (!dup) {
      mergedEl.push({
        id:
          typeof rec.id === 'string' && rec.id.trim()
            ? rec.id.trim()
            : `elkey_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label:
          typeof rec.label === 'string' && rec.label.trim()
            ? rec.label.trim()
            : `ElevenLabs #${mergedEl.length + 1}`,
        apiKey,
        enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
        priority: mergedEl.length,
        characterCount:
          typeof rec.characterCount === 'number' && Number.isFinite(rec.characterCount)
            ? rec.characterCount
            : undefined,
        characterLimit:
          typeof rec.characterLimit === 'number' && Number.isFinite(rec.characterLimit)
            ? rec.characterLimit
            : undefined,
        tier: typeof rec.tier === 'string' ? rec.tier : undefined,
        lastCheckedAt:
          typeof rec.lastCheckedAt === 'number' && Number.isFinite(rec.lastCheckedAt)
            ? rec.lastCheckedAt
            : undefined,
      });
      addedElevenLabsCount += 1;
    }
  }

  const importedCloudflareConfig = hasCloudflareSection
    ? sanitizeCloudflareConfig(rootObj!.cloudflareConfig)
    : undefined;

  const importedEnginePrefs =
    rootObj && rootObj.enginePrefs ? sanitizeMediaEnginePrefs(rootObj.enginePrefs) : undefined;

  if (
    validEntries.length === 0 &&
    validVideoCount === 0 &&
    validElevenLabsCount === 0 &&
    !importedCloudflareConfig &&
    !importedEnginePrefs
  ) {
    return {
      imported: existingKeys,
      addedCount: 0,
      hasKeysSection,
      importedVideoKeys: existingVideoKeys,
      addedVideoCount: 0,
      hasVideoKeysSection,
      importedElevenLabsKeys: existingElevenLabsKeys,
      addedElevenLabsCount: 0,
      hasElevenLabsKeysSection,
      error: 'No valid API key entries were found in the imported file.',
    };
  }

  return {
    imported: merged.map((k, idx) => ({ ...k, priority: idx })),
    addedCount,
    hasKeysSection,
    importedVideoKeys: mergedVideo,
    addedVideoCount,
    hasVideoKeysSection,
    importedElevenLabsKeys: mergedEl.map((k, idx) => ({ ...k, priority: idx })),
    addedElevenLabsCount,
    hasElevenLabsKeysSection,
    importedCloudflareConfig,
    importedEnginePrefs,
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function loadMemories(): MemoryItem[] {
  const parsed = safeParseJson<MemoryItem[]>(
    window.localStorage.getItem(STORAGE_KEYS.MEMORIES),
    [],
  );
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((m) => m && typeof m.id === 'string' && typeof m.content === 'string');
}

export function saveMemories(items: MemoryItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.MEMORIES, JSON.stringify(items));
  } catch {
    // Ignore quota overflow
  }
}

export function loadCustomSkills(): CustomSkill[] {
  const raw = window.localStorage.getItem(STORAGE_KEYS.CUSTOM_SKILLS);
  if (!raw) return STARTER_CUSTOM_SKILLS.map((s) => ({ ...s }));
  const parsed = safeParseJson<CustomSkill[]>(raw, []);
  if (!Array.isArray(parsed)) return STARTER_CUSTOM_SKILLS.map((s) => ({ ...s }));
  return parsed.filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string');
}

export function saveCustomSkills(skills: CustomSkill[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.CUSTOM_SKILLS, JSON.stringify(skills));
  } catch {
    // Ignore quota overflow
  }
}

export function loadVideoApiKeys(): VideoApiKeyEntry[] {
  const parsed = safeParseJson<VideoApiKeyEntry[]>(
    window.localStorage.getItem(STORAGE_KEYS.VIDEO_API_KEYS),
    [],
  );
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (k) =>
      k &&
      typeof k.id === 'string' &&
      typeof k.apiKey === 'string' &&
      VALID_VIDEO_PROVIDERS.includes(k.provider),
  );
}

export function saveVideoApiKeys(keys: VideoApiKeyEntry[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.VIDEO_API_KEYS, JSON.stringify(keys));
  } catch {
    // Ignore quota overflow
  }
}

export function loadElevenLabsKeys(): ElevenLabsKeyEntry[] {
  const parsed = safeParseJson<ElevenLabsKeyEntry[]>(
    window.localStorage.getItem(STORAGE_KEYS.ELEVENLABS_KEYS),
    [],
  );
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((k) => k && typeof k.id === 'string' && typeof k.apiKey === 'string')
    .sort((a, b) => a.priority - b.priority);
}

export function saveElevenLabsKeys(keys: ElevenLabsKeyEntry[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.ELEVENLABS_KEYS, JSON.stringify(keys));
  } catch {
    // Ignore quota overflow
  }
}

export function loadClonedVoices(): ClonedVoiceProfile[] {
  const parsed = safeParseJson<ClonedVoiceProfile[]>(
    window.localStorage.getItem(STORAGE_KEYS.CLONED_VOICES),
    [],
  );
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((v) => v && typeof v.voiceId === 'string' && typeof v.name === 'string');
}

export function saveClonedVoices(voices: ClonedVoiceProfile[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.CLONED_VOICES, JSON.stringify(voices));
  } catch {
    // Ignore quota overflow
  }
}

const DEFAULT_FREE_CLONER_CONFIG: FreeClonerConfig = {
  presetId: 'xtts_v2',
  endpointUrl: 'https://coqui-xtts.hf.space',
  hfToken: '',
  language: 'hi',
};

export function loadFreeClonerConfig(): FreeClonerConfig {
  const parsed = safeParseJson<Partial<FreeClonerConfig>>(
    window.localStorage.getItem(STORAGE_KEYS.FREE_CLONER_CONFIG),
    {},
  );
  const merged = { ...DEFAULT_FREE_CLONER_CONFIG, ...parsed };
  if (/fishaudio-fish-speech-1\.hf\.space/i.test(merged.endpointUrl)) {
    merged.endpointUrl = '';
  }
  return merged;
}

export function saveFreeClonerConfig(config: FreeClonerConfig): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.FREE_CLONER_CONFIG, JSON.stringify(config));
  } catch {
    // Ignore quota overflow
  }
}

export function buildStudioBackupJson(
  sessions: ChatSession[],
  memories: MemoryItem[],
  skills: CustomSkill[],
): string {
  const bundle: StudioBackupBundle = {
    schema: 'omniflow-studio-backup-v1',
    exportedAt: new Date().toISOString(),
    sessions,
    memories,
    skills,
  };
  return JSON.stringify(bundle, null, 2);
}

export function parseStudioBackupJson(rawJson: string): {
  sessions: ChatSession[];
  memories: MemoryItem[];
  skills: CustomSkill[];
  error?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      sessions: [],
      memories: [],
      skills: [],
      error: 'Invalid JSON file. Please pick a valid OmniFlow Studio Backup JSON.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { sessions: [], memories: [], skills: [], error: 'Backup JSON root must be an object.' };
  }

  const rec = parsed as Partial<StudioBackupBundle>;
  const sessions = Array.isArray(rec.sessions)
    ? rec.sessions.filter(
        (s): s is ChatSession =>
          Boolean(s && typeof s.id === 'string' && Array.isArray(s.messages)),
      )
    : [];

  const memories = Array.isArray(rec.memories)
    ? rec.memories.filter(
        (m): m is MemoryItem =>
          Boolean(m && typeof m.id === 'string' && typeof m.content === 'string'),
      )
    : [];

  const skills = Array.isArray(rec.skills)
    ? rec.skills.filter(
        (sk): sk is CustomSkill =>
          Boolean(sk && typeof sk.id === 'string' && typeof sk.name === 'string'),
      )
    : [];

  if (sessions.length === 0 && memories.length === 0 && skills.length === 0) {
    return {
      sessions: [],
      memories: [],
      skills: [],
      error: 'No valid sessions, memories, or skills were found in this backup file.',
    };
  }

  return { sessions, memories, skills };
}

// ---------- Multi-Key Rotation Pool Runtime State (429 Cooldowns, Invalid Flag, Schema Retry Tracking) ----------

export interface ApiKeyPoolEntryState {
  cooldownUntil: number;
  consecutiveFailures: number;
  schemaFailures: number;
  invalidMarkedAt?: number;
  lastUsedAt?: number;
  lastError?: string;
}

export interface ApiKeyPoolState {
  entries: Record<string, ApiKeyPoolEntryState>;
  roundRobinCursor: number;
  totalRotations: number;
  lastRotationNote?: string;
  updatedAt: number;
}

export const KEY_POOL_STATE_EVENT = 'omniflow:key-pool-state-changed';

export function loadKeyPoolState(): ApiKeyPoolState {
  const parsed = safeParseJson<Partial<ApiKeyPoolState>>(
    typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEYS.KEY_POOL_STATE) : null,
    {},
  );
  const rawEntries =
    parsed && parsed.entries && typeof parsed.entries === 'object' ? parsed.entries : {};
  const cleanEntries: Record<string, ApiKeyPoolEntryState> = {};
  const now = Date.now();
  for (const [id, val] of Object.entries(rawEntries)) {
    if (!val || typeof val !== 'object') continue;
    const rec = val as Partial<ApiKeyPoolEntryState>;
    const cooldownUntil =
      typeof rec.cooldownUntil === 'number' && Number.isFinite(rec.cooldownUntil)
        ? rec.cooldownUntil
        : 0;
    cleanEntries[id] = {
      cooldownUntil: cooldownUntil > now ? cooldownUntil : 0,
      consecutiveFailures:
        typeof rec.consecutiveFailures === 'number' && Number.isFinite(rec.consecutiveFailures)
          ? Math.max(0, Math.round(rec.consecutiveFailures))
          : 0,
      schemaFailures:
        typeof rec.schemaFailures === 'number' && Number.isFinite(rec.schemaFailures)
          ? Math.max(0, Math.round(rec.schemaFailures))
          : 0,
      ...(typeof rec.invalidMarkedAt === 'number' ? { invalidMarkedAt: rec.invalidMarkedAt } : {}),
      ...(typeof rec.lastUsedAt === 'number' ? { lastUsedAt: rec.lastUsedAt } : {}),
      ...(typeof rec.lastError === 'string' && rec.lastError ? { lastError: rec.lastError.slice(0, 180) } : {}),
    };
  }
  return {
    entries: cleanEntries,
    roundRobinCursor:
      typeof parsed.roundRobinCursor === 'number' && Number.isFinite(parsed.roundRobinCursor)
        ? Math.max(0, Math.round(parsed.roundRobinCursor))
        : 0,
    totalRotations:
      typeof parsed.totalRotations === 'number' && Number.isFinite(parsed.totalRotations)
        ? Math.max(0, Math.round(parsed.totalRotations))
        : 0,
    lastRotationNote: typeof parsed.lastRotationNote === 'string' ? parsed.lastRotationNote : undefined,
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : now,
  };
}

export function saveKeyPoolState(state: ApiKeyPoolState): ApiKeyPoolState {
  const next: ApiKeyPoolState = {
    ...state,
    updatedAt: Date.now(),
  };
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEYS.KEY_POOL_STATE, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(KEY_POOL_STATE_EVENT, { detail: next }));
    }
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function recordKeyPoolSuccess(keyId: string): ApiKeyPoolState {
  const state = loadKeyPoolState();
  state.entries[keyId] = {
    cooldownUntil: 0,
    consecutiveFailures: 0,
    schemaFailures: 0,
    lastUsedAt: Date.now(),
  };
  return saveKeyPoolState(state);
}

export function recordKeyPoolFailure(
  keyId: string,
  reason: 'rate_limit' | 'invalid' | 'schema_failure' | 'error',
  detail?: string,
  cooldownMs?: number,
): ApiKeyPoolState {
  const state = loadKeyPoolState();
  const prev = state.entries[keyId] || {
    cooldownUntil: 0,
    consecutiveFailures: 0,
    schemaFailures: 0,
  };
  const now = Date.now();
  const nextFailures = prev.consecutiveFailures + 1;
  const nextSchemaFailures =
    reason === 'schema_failure' ? prev.schemaFailures + 1 : prev.schemaFailures;
  const effectiveCooldownMs =
    cooldownMs ??
    (reason === 'rate_limit'
      ? Math.min(180_000, 45_000 * Math.min(4, nextFailures))
      : reason === 'invalid'
        ? 3_600_000
        : reason === 'schema_failure'
          ? 25_000
          : 15_000);

  state.entries[keyId] = {
    ...prev,
    cooldownUntil: now + effectiveCooldownMs,
    consecutiveFailures: nextFailures,
    schemaFailures: nextSchemaFailures,
    invalidMarkedAt: reason === 'invalid' ? now : prev.invalidMarkedAt,
    lastError: detail ? detail.slice(0, 180) : prev.lastError,
  };
  state.totalRotations += 1;
  state.roundRobinCursor = (state.roundRobinCursor + 1) % 10_000;
  if (detail) {
    state.lastRotationNote = detail.slice(0, 160);
  }
  return saveKeyPoolState(state);
}

export function resetAllKeyPoolCooldowns(): ApiKeyPoolState {
  const state = loadKeyPoolState();
  const cleared: Record<string, ApiKeyPoolEntryState> = {};
  for (const [id, entry] of Object.entries(state.entries)) {
    cleared[id] = {
      ...entry,
      cooldownUntil: 0,
      consecutiveFailures: 0,
      schemaFailures: 0,
      invalidMarkedAt: undefined,
      lastError: undefined,
    };
  }
  return saveKeyPoolState({
    ...state,
    entries: cleared,
    lastRotationNote: 'All key cooldowns reset',
  });
}

