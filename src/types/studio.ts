export type StudioTab = 'chat' | 'files' | 'preview' | 'media' | 'pc' | 'keys';

export type AssistantPresetId =
  | 'normal_chat'
  | 'web_builder'
  | 'bug_fixer'
  | 'seo_schema'
  | 'script_writer'
  | 'mp4_director';

export type ProviderId =
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'nvidia'
  | 'pollinations'
  | 'huggingface'
  | 'custom';

export type KeyHealthStatus =
  | 'untested'
  | 'testing'
  | 'healthy'
  | 'cors_blocked'
  | 'invalid'
  | 'rate_limited'
  | 'error';

export interface KeyQuotaInfo {
  remainingUsd?: number;
  totalUsd?: number;
  usedUsd?: number;
  quotaLabel?: string;
  tierLabel?: string;
  scopes?: string[];
  hasInferenceScope?: boolean;
  lastSyncedAt?: number;
  lastQuotaError?: string;
}

export interface ApiKeyEntry {
  id: string;
  label: string;
  provider: ProviderId;
  apiKey: string;
  model: string;
  customEndpoint?: string;
  priority: number;
  enabled: boolean;
  status: KeyHealthStatus;
  latencyMs?: number;
  lastError?: string;
  lastTestedAt?: number;
  supportedModels?: string[];
  quota?: KeyQuotaInfo;
  usageToday?: number;
  usageDate?: string;
}

export interface VirtualFile {
  path: string;
  content: string;
  language: string;
  updatedAt: number;
}

export interface ToolCallTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: string;
  ok: boolean;
  durationMs: number;
}

export interface FallbackEvent {
  fromLabel: string;
  toLabel: string;
  reason: string;
}

export type AttachmentKind = 'image' | 'audio' | 'video' | 'pdf' | 'text';

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  previewUrl?: string;
  /** Runtime ObjectURL for local audio/video playback & direct MP4 Studio routing (never serialized) */
  objectUrl?: string;
  base64Data?: string;
  textContent?: string;
  truncated?: boolean;
  compressedFromBytes?: number;
  /** Kept strictly in memory for binary streaming & direct MP4 Studio media routing */
  rawFile?: File;
  /** Source archive name when this attachment was automatically extracted from an uploaded .zip file */
  fromZipName?: string;
  /** List of .md/.txt/.json rulebook files extracted from an uploaded .zip archive */
  zipRuleFiles?: string[];
  /** List of archive image files (.png/.jpg/.webp/.svg) strictly ignored during .zip extraction */
  zipSkippedImages?: string[];
}

export interface WebSourceCitation {
  title: string;
  url: string;
  snippet?: string;
}

export interface Mp4DirectorAutoConfig {
  brandPresetId: 'pandit_ji_online' | 'hindi_explainer' | 'universal_starter';
  brandPresetLabel: string;
  brandName: string;
  websiteCta: string;
  language: 'hindi_devanagari' | 'english' | 'hinglish' | 'marathi' | 'gujarati' | 'bengali';
  languageLabel: string;
  visualPreset:
    | 'general_shorts'
    | 'educational'
    | 'storytelling'
    | 'finance_facts'
    | 'motivation'
    | 'vedic_astrology'
    | 'custom_topic';
  visualPresetLabel: string;
  tone:
    | 'engaging'
    | 'storytelling'
    | 'educational'
    | 'motivational'
    | 'facts_crisp'
    | 'calm_spiritual'
    | 'custom';
  toneLabel: string;
  customTone?: string;
  directorStylePrompt: string;
  topic: string;
  scriptLength: 'short_30s' | 'reel_60s' | 'long_3m';
  scriptLengthLabel: string;
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5';
  formatLabel: string;
  sceneCount: number;
  storyboardJson: string;
  narration: string;
  elevenlabsScript: string;
  recommendedBgmMode?: string;
  /** Detected or selected voice persona passed automatically from MP4 Director into MP4 Studio */
  voicePersona?: 'hi_dialogue_swara_madhur' | 'hi_madhur_male' | 'hi_swara_natural';
  /** Human-friendly active voice pill badge label (e.g. "🎙️ Dialogue: Swara + Madhur") */
  voicePersonaLabel?: string;
  summaryNote?: string;
}

/** @deprecated Kept as type alias for backwards compatibility with saved chat sessions */
export type RenderBridgeAutoConfig = Mp4DirectorAutoConfig;

export interface QuickTopicChip {
  label: string;
  prompt: string;
  badge?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: number;
  attachments?: ChatAttachment[];
  providerLabel?: string;
  modelUsed?: string;
  latencyMs?: number;
  toolTraces?: ToolCallTrace[];
  fallbacks?: FallbackEvent[];
  webSources?: WebSourceCitation[];
  usedWebSearch?: boolean;
  isError?: boolean;
  mp4DirectorConfig?: Mp4DirectorAutoConfig;
  /** Legacy read-only fallback for older persisted chat history items */
  renderBridgeConfig?: Mp4DirectorAutoConfig;
  /** When true, automatically starts browser-native MP4 rendering directly inside this chat card */
  autoRenderMp4InChat?: boolean;
  /** Optional beginner-friendly 1-tap topic chips shown when a user hasn't picked a topic yet */
  quickTopicChips?: QuickTopicChip[];
  /** Optional summary badge of routed media attachments (BGM, Voice, Shot Image, Video Clip) */
  mediaRouteBadges?: string[];
}

export interface ConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  message: string;
  source?: string;
  line?: number;
  timestamp: number;
}

export type SchemaEntityType =
  | 'WebApplication'
  | 'SoftwareApplication'
  | 'Article'
  | 'Product'
  | 'Organization'
  | 'FAQPage';

export interface SeoFormState {
  siteName: string;
  pageTitle: string;
  description: string;
  canonicalUrl: string;
  authorName: string;
  ogImageUrl: string;
  schemaType: SchemaEntityType;
  applicationCategory: string;
  price: string;
  currency: string;
  sitemapPaths: string;
  allowAllRobots: boolean;
  disallowPaths: string;
}

export interface SeoValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  jsonLd: string;
  metaTags: string;
  sitemapXml: string;
  robotsTxt: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface MemoryItem {
  id: string;
  content: string;
  category: 'preference' | 'project' | 'fact' | 'rule';
  enabled: boolean;
  createdAt: number;
}

export interface CustomSkill {
  id: string;
  name: string;
  roleTrigger: string;
  instructions: string;
  outputFormat: string;
  pinned: boolean;
  createdAt: number;
}

export interface StudioBackupBundle {
  schema: 'omniflow-studio-backup-v1';
  exportedAt: string;
  sessions: ChatSession[];
  memories: MemoryItem[];
  skills: CustomSkill[];
}

export type VideoProviderId = 'veo' | 'fal' | 'huggingface' | 'custom_video';

export interface VideoApiKeyEntry {
  id: string;
  label: string;
  provider: VideoProviderId;
  apiKey: string;
  model: string;
  customEndpoint?: string;
}

export type VideoAspectRatio = '9:16' | '16:9' | '1:1';
export type VideoTransition =
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_left'
  | 'pan_right'
  | 'pulse'
  | 'fade'
  | 'zoom'
  | 'slide_up';

export type CaptionAnimationStyle = 'none' | 'typewriter' | 'word_pop' | 'fade_slide';
export type SceneTransitionEffect = 'crossfade' | 'zoom_blur' | 'slide_up';

export interface ReelVfxOptions {
  goldenParticles: boolean;
  filmGrain: boolean;
  vignette: boolean;
  warmLightLeak: boolean;
}

export interface VideoScene {
  id: string;
  title: string;
  subtitle: string;
  durationSec: number;
  transition: VideoTransition;
  captionStyle?: CaptionAnimationStyle;
  sceneTransition?: SceneTransitionEffect;
  gradientId: string;
  imagePrompt: string;
  mediaKind: 'gradient' | 'image' | 'video';
  mediaUrl?: string;
}

export type ElevenLabsModelId = 'eleven_flash_v2_5' | 'eleven_multilingual_v2';

export interface ElevenLabsKeyEntry {
  id: string;
  label: string;
  apiKey: string;
  enabled: boolean;
  priority: number;
  characterCount?: number;
  characterLimit?: number;
  tier?: string;
  lastCheckedAt?: number;
  lastError?: string;
}

export interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category: string;
  preview_url?: string;
  labels?: Record<string, string>;
}

export type TtsTierUsed = 'elevenlabs' | 'gemini_tts' | 'free_hindi_neural' | 'pollinations_free';

export type ImageGenerationEngine =
  | 'auto'
  | 'cloudflare'
  | 'openrouter'
  | 'gemini'
  | 'huggingface'
  | 'pollinations';
export type VoiceEngineMode = 'auto' | 'elevenlabs' | 'gemini' | 'free_only';
export type GeminiVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Orus' | 'Fenrir' | 'Zephyr' | 'Aoede';

export interface CloudflareConfig {
  workerProxyUrl: string;
  accountId: string;
  apiToken: string;
  modelId: string;
  supportedModels?: string[];
  usageToday?: number;
  usageDate?: string;
  lastSyncedAt?: number;
}

export interface MediaEnginePreferences {
  imageEngine: ImageGenerationEngine;
  voiceMode: VoiceEngineMode;
  geminiVoice: GeminiVoiceName;
  videoImageEngine: ImageGenerationEngine;
}

export interface TtsGenerationResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp3' | 'wav';
  tierUsed: TtsTierUsed;
  providerLabel: string;
  voiceLabel: string;
  fromCache: boolean;
  fallbackNote?: string;
  audioBuffer?: AudioBuffer;
  durationSec?: number;
}

export interface SavedVoiceSample {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  blob: Blob;
  createdAt: number;
}

export interface ClonedVoiceProfile {
  id: string;
  voiceId: string;
  name: string;
  engine: 'elevenlabs';
  sampleName: string;
  createdAt: number;
}

export type FreeClonerPresetId = 'xtts_v2' | 'f5_tts' | 'fish_speech' | 'custom_multipart';

export interface FreeClonerConfig {
  presetId: FreeClonerPresetId;
  endpointUrl: string;
  hfToken: string;
  language: 'hi' | 'en';
}

export type StickyLockCategory = 'text' | 'image';

export interface StickyModelLock {
  locked: boolean;
  category: StickyLockCategory;
  keyId: string;
  provider: ProviderId | 'cloudflare';
  providerLabel: string;
  model: string;
  lockedAt: number;
  source: 'auto' | 'manual';
}

export interface StickyModelLocksState {
  lockedTextModel: StickyModelLock | null;
  lockedImageModel: StickyModelLock | null;
}


