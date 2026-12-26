import {
  ApiKeyEntry,
  ElevenLabsKeyEntry,
  ElevenLabsModelId,
  ElevenLabsVoice,
  GeminiVoiceName,
  KeyHealthStatus,
  TtsGenerationResult,
  TtsTierUsed,
  VoiceEngineMode,
} from '../types/studio';
import { normalizeHindiForTts } from './cinemaMixEngine';
import { globalMediaManager } from './globalMediaManager';
import { getActiveGeminiKeys } from './imageService';
import type { BlueprintVoiceProfile, ShotDialogueTurnTiming } from './mp4DirectorService';
import {
  BLUEPRINT_CONTRACT_BOUNDS,
  normalizeVoiceProfileAlias,
} from './blueprintSchemaValidator';
import { loadOfflineLocalOnlyMode } from './blueprintContractSanitizer';

export type { ShotDialogueTurnTiming };

const TTS_CACHE_DB_NAME = 'omniflow_tts_cache_v1';
const TTS_CACHE_STORE = 'audio_blobs';
const MAX_CACHED_CLIPS = 25;

export const GEMINI_TTS_VOICES: Array<{ id: GeminiVoiceName; label: string }> = [
  { id: 'Kore', label: 'Kore (Clear Balanced · Hindi & English)' },
  { id: 'Puck', label: 'Puck (Upbeat Conversational)' },
  { id: 'Charon', label: 'Charon (Deep Informative Male)' },
  { id: 'Orus', label: 'Orus (Warm Natural Male · Hindi Storytelling)' },
  { id: 'Fenrir', label: 'Fenrir (Energetic Studio Narrator)' },
  { id: 'Zephyr', label: 'Zephyr (Bright Friendly)' },
  { id: 'Aoede', label: 'Aoede (Warm Expressive Female)' },
];

const GEMINI_TTS_MODEL_CANDIDATES = [
  'gemini-3.8-flash-lite-tts',
  'gemini-2.5-flash-preview-tts',
  'gemini-2.5-pro-preview-tts',
] as const;

const MALE_MADHUR_SYSTEM_INSTRUCTION =
  'Speak in warm, natural, expressive Indian Hindi storytelling delivery';

const FEMALE_SWARA_SYSTEM_INSTRUCTION =
  'Speak in warm, expressive, natural Indian Hindi storytelling delivery';

const GEMINI_TTS_TIMEOUT_MS = 25_000;
let geminiTtsKeyCursor = 0;

export const POLLINATIONS_FREE_VOICES = [
  { id: 'nova', label: 'Nova (Warm Female · Multilingual)' },
  { id: 'alloy', label: 'Alloy (Balanced Neutral)' },
  { id: 'onyx', label: 'Onyx (Deep Narrator Male)' },
  { id: 'shimmer', label: 'Shimmer (Crisp Expressive)' },
  { id: 'echo', label: 'Echo (Clear Studio Male)' },
] as const;

export type PollinationsVoiceId = (typeof POLLINATIONS_FREE_VOICES)[number]['id'];

export const ELEVENLABS_MODELS: Array<{
  id: ElevenLabsModelId;
  label: string;
  hint: string;
}> = [
  {
    id: 'eleven_multilingual_v2',
    label: 'Multilingual v2 (Studio Rich · Cloned Voices)',
    hint: 'Expressive narration · 1 credit/char · Best for Hindi/Hinglish & Cloned Voices',
  },
  {
    id: 'eleven_flash_v2_5',
    label: 'Flash v2.5 (50% Credit Saver)',
    hint: 'Fastest · 0.5 credits/char · Hindi & English',
  },
];

export type FreeHindiVoiceId =
  | 'hi_madhur_male'
  | 'hi_swara_natural'
  | 'hi_dialogue_swara_madhur'
  | 'hi_acharya_deep'
  | 'hi_vikram_impact'
  | 'en_neerja_india'
  | 'en_prabhat_male'
  | 'mr_marathi'
  | 'mr_manohar_male'
  | 'gu_gujarati'
  | 'gu_niranjan_male'
  | 'bn_bengali'
  | 'bn_bashkar_male';

export const EXPLICIT_MALE_FREE_VOICE_IDS: ReadonlySet<FreeHindiVoiceId> = new Set([
  'hi_madhur_male',
  'hi_acharya_deep',
  'hi_vikram_impact',
  'en_prabhat_male',
  'mr_manohar_male',
  'gu_niranjan_male',
  'bn_bashkar_male',
]);

export function isExplicitMaleFreeVoiceId(voiceId?: string | null): boolean {
  const slug = String(voiceId || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (
    slug === 'hi_madhur_male' ||
    slug === 'hi_acharya_deep' ||
    slug === 'hi_vikram_impact' ||
    slug === 'en_prabhat_male' ||
    slug === 'mr_manohar_male' ||
    slug === 'gu_niranjan_male' ||
    slug === 'bn_bashkar_male'
  ) {
    return true;
  }
  if (!slug || slug.includes('dialogue') || slug.includes('dual') || slug.includes('swara') || slug.includes('female')) {
    return false;
  }
  return (
    slug === 'male' ||
    slug.startsWith('male_') ||
    slug.includes('madhur') ||
    slug.includes('acharya') ||
    slug.includes('vikram') ||
    slug.includes('prabhat') ||
    slug.includes('manohar') ||
    slug.includes('niranjan') ||
    slug.includes('bashkar')
  );
}

export interface FreeHindiVoiceOption {
  id: FreeHindiVoiceId;
  label: string;
  lang: 'hi' | 'en' | 'mr' | 'gu' | 'bn';
  gender: 'male' | 'female' | 'dialogue';
  edgeVoice: string;
  geminiVoice: GeminiVoiceName;
  geminiBackupVoice: GeminiVoiceName;
  hint: string;
  playbackRate: number;
  warmthDb: number;
  presenceDb: number;
}

export const FREE_HINDI_VOICES: FreeHindiVoiceOption[] = [
  {
    id: 'hi_madhur_male',
    label: 'Male — Madhur (True Neural Male · Hindi)',
    lang: 'hi',
    gender: 'male',
    edgeVoice: 'hi-IN-MadhurNeural',
    geminiVoice: 'Charon',
    geminiBackupVoice: 'Orus',
    hint: 'Natural Indian male storyteller (Gemini Charon/Orus → MadhurNeural 0%/0Hz → Clean 1.0x Hindi TTS)',
    playbackRate: 1.0,
    warmthDb: 1.5,
    presenceDb: 0,
  },
  {
    id: 'hi_swara_natural',
    label: 'Female — Swara (Warm Broadcast Female · Hindi)',
    lang: 'hi',
    gender: 'female',
    edgeVoice: 'hi-IN-SwaraNeural',
    geminiVoice: 'Aoede',
    geminiBackupVoice: 'Kore',
    hint: 'Warm human female narrator (Gemini Aoede/Kore → SwaraNeural 0%/0Hz → Clean 1.0x Hindi TTS)',
    playbackRate: 1.0,
    warmthDb: 1.5,
    presenceDb: 0,
  },
  {
    id: 'hi_dialogue_swara_madhur',
    label: 'Dialogue (Swara + Madhur · Dual Speaker)',
    lang: 'hi',
    gender: 'dialogue',
    edgeVoice: 'hi-IN-SwaraNeural',
    geminiVoice: 'Aoede',
    geminiBackupVoice: 'Charon',
    hint: 'Auto-switches cleanly on [female] & [male] tags with 25ms crossfade, 180ms pause & -14 LUFS leveling',
    playbackRate: 1.0,
    warmthDb: 1.5,
    presenceDb: 0,
  },
  {
    id: 'hi_acharya_deep',
    label: 'Acharya Madhur (Calm Devotional Male · Jyotish)',
    lang: 'hi',
    gender: 'male',
    edgeVoice: 'hi-IN-MadhurNeural',
    geminiVoice: 'Charon',
    geminiBackupVoice: 'Orus',
    hint: 'Genuine MadhurNeural male voice with natural 1.0x Vedic storytelling delivery',
    playbackRate: 1.0,
    warmthDb: 1.5,
    presenceDb: 0,
  },
  {
    id: 'hi_vikram_impact',
    label: 'Vikram Madhur (Crisp Fast Male · Shorts Hook)',
    lang: 'hi',
    gender: 'male',
    edgeVoice: 'hi-IN-MadhurNeural',
    geminiVoice: 'Orus',
    geminiBackupVoice: 'Charon',
    hint: 'Genuine MadhurNeural male voice with natural 1.0x high-retention narration',
    playbackRate: 1.0,
    warmthDb: 1.5,
    presenceDb: 0,
  },
  {
    id: 'en_neerja_india',
    label: 'Neerja English (Clear Global Female)',
    lang: 'en',
    gender: 'female',
    edgeVoice: 'en-IN-NeerjaNeural',
    geminiVoice: 'Aoede',
    geminiBackupVoice: 'Kore',
    hint: 'Natural Indian English neural voice — zero API key, unlimited MP4 mux',
    playbackRate: 1.0,
    warmthDb: 2.0,
    presenceDb: 2.0,
  },
  {
    id: 'mr_marathi',
    label: 'Marathi Neural (मराठी · Aarohi)',
    lang: 'mr',
    gender: 'female',
    edgeVoice: 'mr-IN-AarohiNeural',
    geminiVoice: 'Aoede',
    geminiBackupVoice: 'Kore',
    hint: 'Clear Marathi neural narration with MP4 audio muxing',
    playbackRate: 1.0,
    warmthDb: 2.5,
    presenceDb: 2.0,
  },
  {
    id: 'gu_gujarati',
    label: 'Gujarati Neural (ગુજરાતી · Dhwani)',
    lang: 'gu',
    gender: 'female',
    edgeVoice: 'gu-IN-DhwaniNeural',
    geminiVoice: 'Aoede',
    geminiBackupVoice: 'Kore',
    hint: 'Clear Gujarati neural narration with MP4 audio muxing',
    playbackRate: 1.0,
    warmthDb: 2.5,
    presenceDb: 2.0,
  },
  {
    id: 'bn_bengali',
    label: 'Bengali Neural (বাংলা · Tanishaa)',
    lang: 'bn',
    gender: 'female',
    edgeVoice: 'bn-IN-TanishaaNeural',
    geminiVoice: 'Aoede',
    geminiBackupVoice: 'Kore',
    hint: 'Clear Bengali neural narration with MP4 audio muxing',
    playbackRate: 1.0,
    warmthDb: 2.5,
    presenceDb: 2.0,
  },
  {
    id: 'en_prabhat_male',
    label: 'Prabhat English (Clear Male)',
    lang: 'en',
    gender: 'male',
    edgeVoice: 'en-IN-PrabhatNeural',
    geminiVoice: 'Charon',
    geminiBackupVoice: 'Orus',
    hint: 'Natural Indian English male neural voice — zero API key, unlimited MP4 mux',
    playbackRate: 1.0,
    warmthDb: 1.5,
    presenceDb: 1.5,
  },
  {
    id: 'mr_manohar_male',
    label: 'Marathi Male (मराठी · Manohar)',
    lang: 'mr',
    gender: 'male',
    edgeVoice: 'mr-IN-ManoharNeural',
    geminiVoice: 'Charon',
    geminiBackupVoice: 'Orus',
    hint: 'Clear Marathi male neural narration with MP4 audio muxing',
    playbackRate: 1.0,
    warmthDb: 1.8,
    presenceDb: 1.5,
  },
  {
    id: 'gu_niranjan_male',
    label: 'Gujarati Male (ગુજરાતી · Niranjan)',
    lang: 'gu',
    gender: 'male',
    edgeVoice: 'gu-IN-NiranjanNeural',
    geminiVoice: 'Charon',
    geminiBackupVoice: 'Orus',
    hint: 'Clear Gujarati male neural narration with MP4 audio muxing',
    playbackRate: 1.0,
    warmthDb: 1.8,
    presenceDb: 1.5,
  },
  {
    id: 'bn_bashkar_male',
    label: 'Bengali Male (বাংলা · Bashkar)',
    lang: 'bn',
    gender: 'male',
    edgeVoice: 'bn-IN-BashkarNeural',
    geminiVoice: 'Charon',
    geminiBackupVoice: 'Orus',
    hint: 'Clear Bengali male neural narration with MP4 audio muxing',
    playbackRate: 1.0,
    warmthDb: 1.8,
    presenceDb: 1.5,
  },
];

// ---------- Natural Human Bounds & Session-Wide Persistent Per-Character Voice Registry ----------

export const NATURAL_VOICE_PITCH_MIN = BLUEPRINT_CONTRACT_BOUNDS.voicePitch.min;
export const NATURAL_VOICE_PITCH_MAX = BLUEPRINT_CONTRACT_BOUNDS.voicePitch.max;
export const NATURAL_VOICE_RATE_MIN = BLUEPRINT_CONTRACT_BOUNDS.voiceRate.min;
export const NATURAL_VOICE_RATE_MAX = BLUEPRINT_CONTRACT_BOUNDS.voiceRate.max;

export function clampNaturalVoicePitch(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1.0;
  return Number(Math.max(NATURAL_VOICE_PITCH_MIN, Math.min(NATURAL_VOICE_PITCH_MAX, raw)).toFixed(3));
}

export function clampNaturalVoiceRate(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1.0;
  return Number(Math.max(NATURAL_VOICE_RATE_MIN, Math.min(NATURAL_VOICE_RATE_MAX, raw)).toFixed(3));
}

export interface ShotDialogueTurnVoiceInput {
  speakerId?: string;
  speakerCharacterId?: string;
  text: string;
  speaker?: 'male' | 'female';
  gender?: 'male' | 'female';
  ageGroup?: string;
  characterName?: string;
  voiceProfile?: BlueprintVoiceProfile;
  voicePitch?: number;
  voiceRate?: number;
  pauseAfterSec?: number;
}

export interface ShotCharacterVoiceInput {
  shotIndex: number;
  speaker?: 'male' | 'female';
  gender?: 'male' | 'female';
  ageGroup?: string;
  speakerCharacterId?: string;
  characterId?: string;
  characterName?: string;
  voiceProfile?: BlueprintVoiceProfile;
  voicePitch?: number;
  voiceRate?: number;
  autoExtendDuration?: boolean;
  dialogueTurns?: ShotDialogueTurnVoiceInput[];
}

export interface LockedVoiceSpec {
  characterId: string;
  gender: 'male' | 'female';
  voiceProfile: BlueprintVoiceProfile;
  voicePitch: number;
  voiceRate: number;
  /** Neural pitch offset in Hz (bounded -28..+28 Hz for clear multi-character separation) */
  pitchHz: number;
  /** Neural cadence offset in % (bounded -20..+25 % for responsive dialogue pacing) */
  ratePercent: number;
  geminiVoice: GeminiVoiceName;
  geminiBackupVoice: GeminiVoiceName;
  edgeVoiceHi: string;
  edgeVoiceEn: string;
  stylePrompt: string;
}

const sessionCharacterVoiceRegistry = new Map<string, LockedVoiceSpec>();

export function resetCharacterVoiceRegistry(): void {
  sessionCharacterVoiceRegistry.clear();
}

function normalizeCharacterVoiceKey(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

function inferDefaultVoiceProfile(spec: ShotCharacterVoiceInput): BlueprintVoiceProfile {
  const normalizedExplicit = normalizeVoiceProfileAlias(spec.voiceProfile);
  if (normalizedExplicit) return normalizedExplicit;
  const resolvedGender = spec.gender || spec.speaker;
  const ageGroup = typeof spec.ageGroup === 'string' ? spec.ageGroup.trim().toLowerCase() : '';
  if (ageGroup) {
    if (ageGroup === 'child' || ageGroup === 'kid') return 'child_voice';
    if (resolvedGender === 'female') {
      return ageGroup === 'teen' || ageGroup === 'young' || ageGroup === 'young_adult' || ageGroup === 'youth'
        ? 'female_bright'
        : 'female_warm';
    }
    if (ageGroup === 'elder' || ageGroup === 'senior' || ageGroup === 'old') return 'male_elder';
    if (ageGroup === 'teen' || ageGroup === 'young' || ageGroup === 'young_adult' || ageGroup === 'youth') {
      return 'male_youth';
    }
    return 'male_deep';
  }
  // Last-resort character-name fallback when explicit voiceProfile and ageGroup are both absent
  const key = normalizeCharacterVoiceKey(spec.speakerCharacterId || spec.characterId || spec.characterName);
  if (/child|kid|boy|girl|bacha|baccha|beti|beta/.test(key)) return 'child_voice';
  if (resolvedGender === 'female') {
    return /priya|meera|ananya|kavya|student|girl|young/.test(key) ? 'female_bright' : 'female_warm';
  }
  if (/acharya|pandit|guru|sage|dada|elder|old|baba/.test(key)) return 'male_elder';
  if (/rahul|aarav|rohan|boy|student|youth|young/.test(key)) return 'male_youth';
  return 'male_deep';
}

interface VoiceProfileDefaults {
  gender: 'male' | 'female';
  geminiPool: GeminiVoiceName[];
  edgeHi: string;
  edgeEn: string;
  defaultPitch: number;
  defaultRate: number;
  stylePrompt: string;
}

const VOICE_PROFILE_DEFAULTS: Record<BlueprintVoiceProfile, VoiceProfileDefaults> = {
  male_deep: {
    gender: 'male',
    geminiPool: ['Charon', 'Fenrir', 'Orus'],
    edgeHi: 'hi-IN-RehaanNeural',
    edgeEn: 'en-IN-PrabhatNeural',
    defaultPitch: 0.90,
    defaultRate: 1.0,
    stylePrompt:
      'Speak in a grounded, warm, deep natural Indian male storytelling voice with clear pauses at punctuation.',
  },
  male_youth: {
    gender: 'male',
    geminiPool: ['Puck', 'Fenrir', 'Orus'],
    edgeHi: 'hi-IN-AaravNeural',
    edgeEn: 'en-IN-AaravNeural',
    defaultPitch: 1.0,
    defaultRate: 1.03,
    stylePrompt:
      'Speak in a friendly, energetic, natural young Indian male conversational voice with lively human rhythm and clear pauses.',
  },
  male_elder: {
    gender: 'male',
    geminiPool: ['Orus', 'Charon', 'Fenrir'],
    edgeHi: 'hi-IN-MadhurNeural',
    edgeEn: 'en-IN-PrabhatNeural',
    defaultPitch: 0.82,
    defaultRate: 0.93,
    stylePrompt:
      'Speak in a calm, dignified, wise Indian elder male voice with unhurried phrasing and warm natural pauses.',
  },
  female_warm: {
    gender: 'female',
    geminiPool: ['Aoede', 'Kore', 'Zephyr'],
    edgeHi: 'hi-IN-SwaraNeural',
    edgeEn: 'en-IN-NeerjaNeural',
    defaultPitch: 1.18,
    defaultRate: 1.0,
    stylePrompt:
      'Speak in a warm, expressive, natural Indian female storytelling voice with graceful pauses at commas and periods.',
  },
  female_bright: {
    gender: 'female',
    geminiPool: ['Zephyr', 'Kore', 'Aoede'],
    edgeHi: 'hi-IN-AnanyaNeural',
    edgeEn: 'en-IN-AnanyaNeural',
    defaultPitch: 1.20,
    defaultRate: 1.03,
    stylePrompt:
      'Speak in a clear, upbeat, natural young Indian female conversational voice with crisp human cadence.',
  },
  child_voice: {
    gender: 'female',
    geminiPool: ['Kore', 'Zephyr', 'Puck'],
    edgeHi: 'hi-IN-KavyaNeural',
    edgeEn: 'en-IN-AnanyaNeural',
    defaultPitch: 1.32,
    defaultRate: 1.05,
    stylePrompt:
      'Speak in a lively, curious, natural Indian child storytelling voice with clear innocent phrasing (never cartoonish).',
  },
};

function pitchMultiplierToNeuralHz(pitch: number): number {
  const clamped = clampNaturalVoicePitch(pitch);
  return Math.max(-28, Math.min(28, Math.round((clamped - 1.0) * 65)));
}

function rateMultiplierToNeuralPercent(rate: number): number {
  const clamped = clampNaturalVoiceRate(rate);
  return Math.max(-20, Math.min(25, Math.round((clamped - 1.0) * 100)));
}

/**
 * Builds a deterministic session-wide Map<characterId, LockedVoiceSpec> across all shots.
 * Differentiates recurring characters primarily via distinct neural voice selections (never extreme
 * pitch distortion) and guarantees zero mid-video voice drift or collision.
 */
export function buildCharacterVoiceRegistry(
  shotVoiceSpecs?: ShotCharacterVoiceInput[],
): Map<string, LockedVoiceSpec> {
  const registry = new Map<string, LockedVoiceSpec>();
  if (!shotVoiceSpecs || shotVoiceSpecs.length === 0) return registry;

  const claimedGeminiByGender: Record<'male' | 'female', Set<GeminiVoiceName>> = {
    male: new Set(),
    female: new Set(),
  };
  const sameGenderSlotIndex: Record<'male' | 'female', number> = { male: 0, female: 0 };

  for (const spec of shotVoiceSpecs) {
    const charKey = normalizeCharacterVoiceKey(
      spec.speakerCharacterId || spec.characterId || spec.characterName,
    );
    if (!charKey || registry.has(charKey)) continue;

    const profile = inferDefaultVoiceProfile(spec);
    const defaults = VOICE_PROFILE_DEFAULTS[profile] || VOICE_PROFILE_DEFAULTS.male_deep;
    const gender: 'male' | 'female' =
      spec.speaker === 'male' || spec.speaker === 'female' ? spec.speaker : defaults.gender;

    const fullGenderPool: GeminiVoiceName[] =
      gender === 'female'
        ? Array.from(new Set([...defaults.geminiPool, 'Aoede', 'Kore', 'Zephyr']))
        : Array.from(new Set([...defaults.geminiPool, 'Charon', 'Orus', 'Puck', 'Fenrir']));

    const slotIdx = sameGenderSlotIndex[gender];
    sameGenderSlotIndex[gender] += 1;

    // Pick first unclaimed natural neural voice in this gender's pool to avoid collisions
    const primaryGemini =
      fullGenderPool.find((v) => !claimedGeminiByGender[gender].has(v)) ||
      fullGenderPool[slotIdx % fullGenderPool.length];
    claimedGeminiByGender[gender].add(primaryGemini);
    const backupGemini =
      fullGenderPool.find((v) => v !== primaryGemini) || fullGenderPool[0];

    // Subtle natural cadence differentiation ONLY if multiple same-gender characters share an Edge neural base
    const subtleCollisionPitchDelta = slotIdx === 0 ? 0 : slotIdx % 2 === 1 ? 0.025 : -0.025;
    const subtleCollisionRateDelta = slotIdx === 0 ? 0 : slotIdx % 2 === 1 ? 0.015 : -0.015;

    const voicePitch = clampNaturalVoicePitch(
      spec.voicePitch ?? defaults.defaultPitch + subtleCollisionPitchDelta,
    );
    const voiceRate = clampNaturalVoiceRate(
      spec.voiceRate ?? defaults.defaultRate + subtleCollisionRateDelta,
    );

    const locked: LockedVoiceSpec = {
      characterId: charKey,
      gender,
      voiceProfile: profile,
      voicePitch,
      voiceRate,
      pitchHz: pitchMultiplierToNeuralHz(voicePitch),
      ratePercent: rateMultiplierToNeuralPercent(voiceRate),
      geminiVoice: primaryGemini,
      geminiBackupVoice: backupGemini,
      edgeVoiceHi: defaults.edgeHi,
      edgeVoiceEn: defaults.edgeEn,
      stylePrompt: defaults.stylePrompt,
    };

    registry.set(charKey, locked);
    sessionCharacterVoiceRegistry.set(charKey, locked);
  }

  return registry;
}

export function resolveLockedVoiceForShot(
  registry: Map<string, LockedVoiceSpec>,
  spec?: ShotCharacterVoiceInput | null,
): LockedVoiceSpec | undefined {
  if (!spec) return undefined;
  const charKey = normalizeCharacterVoiceKey(
    spec.speakerCharacterId || spec.characterId || spec.characterName,
  );
  if (!charKey) return undefined;
  return registry.get(charKey) || sessionCharacterVoiceRegistry.get(charKey);
}

const NON_SPOKEN_PAREN_TAG_RE =
  /\(\s*(?:(?:the\s+)?hook|intro(?:duction)?|outro|closing|conclusion(?:\s*(?:&|and)\s*cta)?|cta|call\s*to\s*action|body|remedy|solution|problem|twist|climax|visuals?[^)]*|camera[^)]*|sfx[^)]*|bgm[^)]*|music[^)]*|audio[^)]*|pause|beat|slowly|calm(?:ly)?|dramatic(?:ally)?|softly|whisper|smile|excited|serious|voice\s*over|voiceover|narrator|narration|scene\s*\d*[^)]*|shot\s*\d*[^)]*|part\s*\d*[^)]*|\d{1,2}:\d{2}(?:\s*[-–—to]+\s*\d{1,2}:\d{2})?)\s*\)/gi;

const SCENE_HEADER_LINE_RE =
  /^\s*(?:#{1,6}\s*)?(?:\[?\(?\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}(?::\d{2})?)?\)?\]?\s*[:\-–—]?\s*)?(?:(?:सीन|दृश्य|शॉट|भाग|अध्याय|हुक|निष्कर्ष|उपाय|scene|shot|part|act|beat|section|hook|intro|outro|conclusion|cta)\s*#?\s*\d*\s*(?:\([^)]*\))?\s*[:\-–—]\s*)/iu;

const PURE_STAGE_LINE_RE =
  /^\s*(?:visuals?|b-?roll|camera(?:\s*move)?|lighting|music|bgm|sfx|sound\s*effects?|audio\s*cue|transition|editing\s*note|image\s*prompt|animation|style\s*note|note|tip|hashtags?|tags?|description|pacing|ऑन-?स्क्रीन|विजुअल|दृश्य\s*निर्देश|म्यूजिक|बैकग्राउंड)\s*[:\-–—]/i;

const ASSISTANT_META_LINE_RE =
  /(?:पंडित\s*जी\s*,?\s*यह\s+एक|नमस्ते\s+पंडित\s*जी|मैंने\s+इस\s+स्क्रिप्ट\s+को|इस\s+स्क्रिप्ट\s+को\s+(?:मैंने|हमने|omniflow|mp4)|नीचे\s+दिए\s+गए\s+बटन|बटन\s+पर\s+क्लिक\s+करें|final\s*render\s*लिखें|फाइनल\s*रेंडर\s*लिखें|apply\s+to\s+mp4\s+studio|render\s+mp4\s+here|omniflow(?:\s+के|\s+studio)?|60\s*fps\s*mp4|auto-?pilot\s*mode|active\s+skill\s+rulebook|faceless\s+mode|click\s+the\s+button\s+below|type\s+["']?final\s*render["']?|here(?:'s|\s+is)\s+(?:a|your|the)\s+(?:refined|complete|viral|final|updated)?\s*(?:script|storyboard)|नीचे\s+दी\s+गई\s+स्क्रिप्ट|यहाँ\s+आपकी\s+स्क्रिप्ट|अगर\s+आप\s+इसमें\s+कोई\s+बदलाव|बताइए\s+क्या\s+मैं)/i;

const EMOJI_STRIP_RE = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

/**
 * Counts how many non-spoken tags (timestamps, scene headers, [Visual: ...], (The Hook), etc.)
 * exist in a raw script so the UI can show a helpful Auto-Clean indicator.
 */
export function countNonSpokenTags(rawText: string): number {
  if (!rawText) return 0;
  let count = 0;
  const bracketMatches = rawText.match(/\[[^\]]+\]/g);
  if (bracketMatches) count += bracketMatches.length;
  const parenMatches = rawText.match(NON_SPOKEN_PAREN_TAG_RE);
  if (parenMatches) count += parenMatches.length;
  const tsMatches = rawText.match(/\b\d{1,2}:\d{2}(?:\s*[-–—to]+\s*\d{1,2}:\d{2})?\b/g);
  if (tsMatches) count += tsMatches.length;
  const headerMatches = rawText.match(
    /(?:^|\n)\s*(?:सीन|दृश्य|शॉट|scene|shot|visual|bgm|sfx)\s*#?\s*\d*\s*[:\-–—]/gim,
  );
  if (headerMatches) count += headerMatches.length;
  return count;
}

const SSML_BREAK_LITERAL_GLOBAL_RE =
  /\[?\s*_{0,2}\s*ssml[\s_-]*break(?:[\s_-]*\d+)?\s*_{0,2}\s*\]?|\bssml[\s_-]*break[\s_-]*\d*\b/gi;

const PROSODY_SPEAKER_BRACKET_RE =
  /\[\s*(?:pause|hook|thoughtful|serious|warm|emphasis|male|female|slow|fast|calm|dramatic|whisper|beat|visual[^\]]*|sfx[^\]]*|bgm[^\]]*|music[^\]]*)\s*\]/gi;

const STAGE_OR_TIMESTAMP_BRACKET_RE =
  /\[\s*(?:\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}(?::\d{2})?)?|(?:scene|shot|cut|beat|act|clip|slide|panel|intro|outro|hook|cta|title|heading|voice|vo|narrator|speaker|host|acharya|swara|madhur|audio|sound|sfx|bgm|music|visual|visuals|camera|zoom|pan|fade|transition|emotion|mood|tone|stage|note|action|pause|silence|breath|laugh|laughs|sigh|sighs|whisper|whispers|chuckle|applause|cheer)\b[^\]]*)\s*\]/gi;

const TECHNICAL_JSON_KEY_RE =
  /"(?:schemaVersion|presetKind|shotId|canvasGradient|bgmEnabled|bgmMode|customShapes|backgroundShapes|assetLibrary|depthPreset|cameraMove|cameraZoom|cameraAngle|camera_move|scene_type|parallaxSpeed|speakerCharacterId|captionVariant|captionStyle|lightingMood|characterPreset|characterId|voiceProfile|voicePitch|voiceRate|partRole|autoLimbs|placementMode|fromX|toX|fromY|toY|zLayer|aspectRatio|transition|durationSec|duration_sec|holdEndSec|backgroundAssetRef|assetRef|rotationDeg|turnDeg|mouthMode|handGesture|facialExpression|outfitType|hairStyle|beardStyle|skinTone|headgear|eyewear|_aiBuilderInstructions|customOverride|safeZoneOverride|elevenlabs_script|accent_keyword|shots|scenes|props|characters|layers|points|stops|gradient|audio|brand|format|style|seo)"\s*:/i;

const RAW_JSON_LINE_RE =
  /^\s*(?:[\{\}\[\],]+\s*$|"(?:[A-Za-z0-9_$-]+)"\s*:\s*(?:[\{\[\]"0-9\-]|true\b|false\b|null\b)|"(?:[A-Za-z0-9_$-]+)"\s*:\s*$)/;

/**
 * Hard safety sanitizer for TTS narration and on-screen subtitles/captions.
 * Guarantees raw JSON payloads, unclosed ```json fences, braces/brackets, or technical
 * OmniFlow schema keys (`"shotId"`, `"canvasGradient"`, `"bgmEnabled"`, `"customShapes"`, etc.)
 * can NEVER be spoken aloud or displayed as subtitles under any circumstance.
 */
export function stripJsonAndSchemaArtifacts(rawText: string): string {
  if (!rawText) return '';
  let text = String(rawText).replace(/\r\n/g, '\n');

  // Remove closed and unclosed fenced JSON/code blocks
  text = text
    .replace(/```(?:json|javascript|js|ts|typescript)?[\s\S]*?```/gi, ' ')
    .replace(/```(?:json|javascript|js|ts|typescript)?[\s\S]*$/gi, ' ');

  // If the text itself looks like a raw JSON object/array or schema dump, salvage ONLY human spoken strings
  const trimmed = text.trim();
  const hasJsonDelims = /[\{\}]/.test(trimmed) || TECHNICAL_JSON_KEY_RE.test(trimmed);
  const keyColonMatches = trimmed.match(/"[A-Za-z0-9_$-]+"\s*:/g) || [];
  if (
    hasJsonDelims &&
    (trimmed.startsWith('{') ||
      trimmed.startsWith('[') ||
      keyColonMatches.length >= 2 ||
      TECHNICAL_JSON_KEY_RE.test(trimmed))
  ) {
    // Extract only safe spoken values if any exist, discarding all schema keys/braces/numbers
    const spokenMatches: string[] = [];
    const spokenFieldRe =
      /"(?:narration|dialogue|voiceover|vo|spoken|caption|captionText|screen_text)"\s*:\s*"((?:\\.|[^"\\])*)"/gi;
    let m: RegExpExecArray | null;
    while ((m = spokenFieldRe.exec(trimmed)) !== null) {
      try {
        const decoded = JSON.parse(`"${m[1]}"`) as string;
        const cleanVal = decoded.trim();
        if (cleanVal && !TECHNICAL_JSON_KEY_RE.test(cleanVal) && !RAW_JSON_LINE_RE.test(cleanVal)) {
          spokenMatches.push(cleanVal);
        }
      } catch {
        const cleanVal = m[1].replace(/\\n/g, ' ').replace(/\\"/g, '"').trim();
        if (cleanVal && !TECHNICAL_JSON_KEY_RE.test(cleanVal)) {
          spokenMatches.push(cleanVal);
        }
      }
    }
    if (spokenMatches.length > 0) {
      return Array.from(new Set(spokenMatches)).join(' ').replace(/\s{2,}/g, ' ').trim();
    }
    // Otherwise drop every JSON/schema line while preserving any genuine surrounding natural-language lines
    const safeLines = trimmed
      .split('\n')
      .map((line) => line.trim())
      .filter(
        (line) =>
          Boolean(line) &&
          !RAW_JSON_LINE_RE.test(line) &&
          !TECHNICAL_JSON_KEY_RE.test(line) &&
          !/^["']?#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})["']?,?$/i.test(line) &&
          !/^[\{\}\[\],:0-9.\-\s]+$/.test(line),
      );
    return safeLines.join(' ').replace(/[\{\}]/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  // Strip stray inline JSON key-value fragments or braces that leaked into an otherwise normal line
  const filteredLines = text
    .split('\n')
    .filter((line) => !RAW_JSON_LINE_RE.test(line) && !TECHNICAL_JSON_KEY_RE.test(line));
  return filteredLines
    .join('\n')
    .replace(/"[A-Za-z_][A-Za-z0-9_]*"\s*:\s*(?:true|false|null|-?\d+(?:\.\d+)?|"[^"]*")\s*,?/g, ' ')
    .replace(/[\{\}]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Strictly strips ALL SSML, XML, speaker, prosody, stage, JSON/code, and markdown tags for on-screen captions
 * (keeps Devanagari & English words 100% pure with zero tags, JSON keys, or asterisks).
 */
export function stripAllMarkupForCaptions(rawText: string): string {
  if (!rawText) return '';
  const noJson = stripJsonAndSchemaArtifacts(rawText);
  if (!noJson) return '';
  return noJson
    .replace(/\r\n/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<break\b[^>]*\/?>/gi, ' ')
    .replace(/<\/?(?:speak|prosody|emphasis|say-as|sub|phoneme|audio|voice|p|s)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(SSML_BREAK_LITERAL_GLOBAL_RE, ' ')
    .replace(PROSODY_SPEAKER_BRACKET_RE, ' ')
    .replace(STAGE_OR_TIMESTAMP_BRACKET_RE, ' ')
    .replace(/\*{0,2}(?:visuals?|sfx|bgm|music|camera|sound\s*effects?)\s*:\*{0,2}[^|\n]*/gi, ' ')
    .replace(/^(?:male|female|swara|madhur|narrator|voiceover|vo|host|acharya)\s*:\s*/i, '')
    .replace(NON_SPOKEN_PAREN_TAG_RE, ' ')
    .replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')
    .replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=[\s).,!?]|$)/g, '$1$2')
    .replace(/[*`~#>]/g, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}(?::\d{2})?)?\b/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Strictly strips all non-spoken tags and JSON/schema syntax before sending text to ANY TTS engine
 * (MadhurNeural, SwaraNeural, Gemini TTS, ElevenLabs, or Browser speechSynthesis):
 * - ALL JSON objects/keys/braces (`"shotId"`, `"canvasGradient"`, `"bgmEnabled"`, `"customShapes"`, `{`, `}`)
 * - ALL `<break .../>`, `<speak>`, `SSML_BREAK_\d+`, `SSML BREAK \d+`
 * - ALL `[pause]`, `[hook]`, `[thoughtful]`, `[serious]`, `[warm]`, `[emphasis]`, `[male]`, `[female]`
 * - ALL `**Visual:**`, `**SFX:**`, XML/bracket/markdown markup, timestamps, scene headers, and AI chatter
 */
export function sanitizeScriptForTts(
  rawText: string,
  _options?: { preserveSsmlBreaks?: boolean },
): string {
  if (!rawText) return '';

  let working = stripJsonAndSchemaArtifacts(rawText).replace(/\r\n/g, '\n');
  if (!working) return '';

  // Strip ALL XML/SSML tags and literal SSML_BREAK / SSML BREAK tokens (never speak tag names/numbers!)
  working = working
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<break\b[^>]*\/?>/gi, ' ')
    .replace(/<\/?(?:speak|prosody|emphasis|say-as|sub|phoneme|audio|voice|p|s)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(SSML_BREAK_LITERAL_GLOBAL_RE, ' ')
    .replace(PROSODY_SPEAKER_BRACKET_RE, ' ')
    .replace(EMOJI_STRIP_RE, '');

  const cleanedLines: string[] = [];
  for (const rawLine of working.split('\n')) {
    let line = rawLine
      .replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')
      .replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=[\s).,!?]|$)/g, '$1$2')
      .replace(/[*`~>#]/g, '')
      .trim();
    if (!line) continue;
    if (RAW_JSON_LINE_RE.test(line) || TECHNICAL_JSON_KEY_RE.test(line)) continue;
    if (PURE_STAGE_LINE_RE.test(line)) continue;
    if (ASSISTANT_META_LINE_RE.test(line)) continue;

    // Strip leading scene/shot/timestamp headers (e.g. "सीन 1: हुक (The Hook):" or "Scene 2 (Body):")
    line = line.replace(SCENE_HEADER_LINE_RE, '').trim();
    if (
      /^(?:सीन|दृश्य|शॉट|भाग|हुक|निष्कर्ष|scene|shot|part|hook|intro|outro|conclusion|cta)\s*#?\s*\d*(?:\s*[:\-–—]\s*[\p{L}\s&/()]{0,34})?$/iu.test(
        line,
      )
    ) {
      continue;
    }

    // Strip Voiceover / Narrator / Male / Female speaker prefixes
    line = line
      .replace(
        /^(?:voice\s*over|voiceover|vo|narration|narrator|script|spoken|dialogue|audio|host|acharya|male|female|swara|madhur|वॉइसओवर|नरेशन|स्क्रिप्ट|डायलॉग)\s*[:\-–—]\s*/i,
        '',
      )
      .trim();

    // Strip all remaining bracketed directions [Visual: ...], [0:08], [Pause], [male], [female]
    line = line.replace(/\[[^\]]*\]/g, ' ');
    line = line.replace(SSML_BREAK_LITERAL_GLOBAL_RE, ' ');
    line = line.replace(NON_SPOKEN_PAREN_TAG_RE, ' ');
    line = line.replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}(?::\d{2})?)?\b/g, ' ');
    line = line
      .replace(/\(\s*\)/g, ' ')
      .replace(/\){2,}/g, ' ')
      .replace(/\({2,}/g, ' ');
    const openCount = (line.match(/\(/g) || []).length;
    const closeCount = (line.match(/\)/g) || []).length;
    if (openCount !== closeCount) {
      line = line.replace(/[()]/g, ' ');
    }

    line = line
      .replace(/^["'“”\-–—:•·,]+\s*/, '')
      .replace(/\s*["'“”]+$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (line.length >= 2) {
      cleanedLines.push(line);
    }
  }

  let joined = cleanedLines.join(' ').replace(/\s{2,}/g, ' ').trim();
  joined = normalizeHindiForTts(joined);

  // Final safety pass: ensure ZERO XML/SSML/bracket/markdown tokens can ever leak
  joined = joined
    .replace(/<[^>]+>/g, ' ')
    .replace(SSML_BREAK_LITERAL_GLOBAL_RE, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[*`~#<>]/g, '')
    .replace(/([।.!?—–-])\s*,+/g, '$1 ')
    .replace(/,\s*,+/g, ', ')
    .replace(/\s+([,।.!?])/g, '$1')
    .replace(/^\s*[,;:]+\s*/, '')
    .replace(/,\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return joined;
}

interface CachedAudioRecord {
  cacheKey: string;
  blob: Blob;
  mimeType: string;
  extension: 'mp3' | 'wav';
  provider?: TtsTierUsed;
  voiceId?: string;
  tierUsed: TtsTierUsed;
  providerLabel: string;
  voiceLabel: string;
  shotAudioDurationsSec?: number[];
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][];
  pauseSec?: number;
  createdAt: number;
}

function openTtsCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(TTS_CACHE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TTS_CACHE_STORE)) {
        const store = db.createObjectStore(TTS_CACHE_STORE, { keyPath: 'cacheKey' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open TTS cache DB'));
  });
}

function hashCacheString(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `tts_${(h >>> 0).toString(36)}_${input.length}`;
}

export async function getCachedTtsAudio(cacheKey: string): Promise<CachedAudioRecord | null> {
  try {
    const db = await openTtsCacheDb();
    const record = await new Promise<CachedAudioRecord | null>((resolve, reject) => {
      const tx = db.transaction(TTS_CACHE_STORE, 'readonly');
      const req = tx.objectStore(TTS_CACHE_STORE).get(cacheKey);
      req.onsuccess = () => resolve((req.result as CachedAudioRecord) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function putCachedTtsAudio(record: CachedAudioRecord): Promise<void> {
  try {
    const db = await openTtsCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TTS_CACHE_STORE, 'readwrite');
      const store = tx.objectStore(TTS_CACHE_STORE);
      store.put(record);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const all = (getAllReq.result as CachedAudioRecord[]) || [];
        if (all.length > MAX_CACHED_CLIPS) {
          all
            .sort((a, b) => a.createdAt - b.createdAt)
            .slice(0, all.length - MAX_CACHED_CLIPS)
            .forEach((old) => store.delete(old.cacheKey));
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op in restricted/private mode
  }
}

export async function clearTtsAudioCache(): Promise<void> {
  try {
    const db = await openTtsCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TTS_CACHE_STORE, 'readwrite');
      tx.objectStore(TTS_CACHE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export interface ElevenLabsQuotaResult {
  ok: boolean;
  characterCount?: number;
  characterLimit?: number;
  remaining?: number;
  tier?: string;
  error?: string;
}

/**
 * Checks live remaining ElevenLabs character credits via CORS-enabled GET /v1/user/subscription.
 */
export async function checkElevenLabsQuota(apiKey: string): Promise<ElevenLabsQuotaResult> {
  const cleaned = apiKey.trim();
  if (!cleaned) return { ok: false, error: 'API key is empty.' };

  try {
    const resp = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      method: 'GET',
      headers: {
        'xi-api-key': cleaned,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      const text = await resp.text();
      return {
        ok: false,
        error: `HTTP ${resp.status}: ${text.slice(0, 140)}`,
      };
    }
    const data = (await resp.json()) as {
      character_count?: number;
      character_limit?: number;
      tier?: string;
    };
    const count = typeof data.character_count === 'number' ? data.character_count : 0;
    const limit = typeof data.character_limit === 'number' ? data.character_limit : 0;
    return {
      ok: true,
      characterCount: count,
      characterLimit: limit,
      remaining: Math.max(0, limit - count),
      tier: data.tier || 'free',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof TypeError
          ? 'Network or CORS error reaching ElevenLabs.'
          : err instanceof Error
            ? err.message
            : 'Quota check failed.',
    };
  }
}

/**
 * Fetches available and cloned voices from ElevenLabs, sorting user's cloned voices to the top.
 */
export async function fetchElevenLabsVoices(apiKey: string): Promise<ElevenLabsVoice[]> {
  const cleaned = apiKey.trim();
  if (!cleaned) return [];

  const resp = await fetch('https://api.elevenlabs.io/v1/voices', {
    method: 'GET',
    headers: {
      'xi-api-key': cleaned,
      Accept: 'application/json',
    },
  });
  if (!resp.ok) {
    throw new Error(`Could not fetch ElevenLabs voices (HTTP ${resp.status}).`);
  }
  const data = (await resp.json()) as { voices?: ElevenLabsVoice[] };
  const list = Array.isArray(data.voices) ? data.voices : [];
  return list.sort((a, b) => {
    const aCloned = a.category === 'cloned' || a.category === 'generated' ? 0 : 1;
    const bCloned = b.category === 'cloned' || b.category === 'generated' ? 0 : 1;
    if (aCloned !== bCloned) return aCloned - bCloned;
    return a.name.localeCompare(b.name);
  });
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  let cleaned = base64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const rem = cleaned.length % 4;
  if (rem === 2) cleaned += '==';
  else if (rem === 3) cleaned += '=';
  const binary = window.atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function hasRiffWaveHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

function wrapRawPcmAsWav(pcmBytes: Uint8Array, sampleRate = 24000, channels = 1): Blob {
  const bitsPerSample = 16;
  const blockAlign = (channels * bitsPerSample) / 8;
  // Ensure 16-bit frame alignment so trailing odd bytes never corrupt WAV playback
  const alignedSize = pcmBytes.byteLength - (pcmBytes.byteLength % blockAlign);
  const alignedBytes = alignedSize === pcmBytes.byteLength ? pcmBytes : pcmBytes.subarray(0, alignedSize);
  const byteRate = sampleRate * blockAlign;
  const dataSize = alignedBytes.byteLength;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  new Uint8Array(buffer, 44).set(alignedBytes);
  return new Blob([buffer], { type: 'audio/wav' });
}

function buildAudioBufferFromPcm16(
  ctx: BaseAudioContext,
  pcmBytes: Uint8Array,
  sampleRate = 24000,
  channels = 1,
): AudioBuffer {
  const bytesPerFrame = channels * 2;
  const frameCount = Math.max(1, Math.floor(pcmBytes.byteLength / bytesPerFrame));
  const audioBuffer = ctx.createBuffer(channels, frameCount, sampleRate);
  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, frameCount * bytesPerFrame);

  for (let ch = 0; ch < channels; ch++) {
    const channelData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < frameCount; i++) {
      const byteOffset = (i * channels + ch) * 2;
      const sample = view.getInt16(byteOffset, true);
      channelData[i] = sample < 0 ? sample / 32768 : sample / 32767;
    }
  }
  return audioBuffer;
}

/**
 * Decodes a WAV or raw 24kHz 16-bit mono PCM Blob into a playable Web Audio `AudioBuffer`
 * and verifies non-zero audio duration for immediate preview & 60fps MP4 muxing.
 */
export async function decodeAudioBlobToPlayableBuffer(
  blob: Blob,
  fallbackRawPcm?: { pcmBytes: Uint8Array; sampleRate: number; channels: number },
): Promise<{ audioBuffer?: AudioBuffer; durationSec?: number }> {
  if (typeof window === 'undefined') return {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return {};

  const ctx = new AudioCtx();
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const arrayBuf = await blob.arrayBuffer();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      if (decoded && decoded.duration > 0) {
        return { audioBuffer: decoded, durationSec: decoded.duration };
      }
    } catch {
      // Fallback to direct 16-bit PCM decoding if browser WAV decoder rejects header metadata
      if (fallbackRawPcm && fallbackRawPcm.pcmBytes.byteLength >= 2) {
        const manualBuf = buildAudioBufferFromPcm16(
          ctx,
          fallbackRawPcm.pcmBytes,
          fallbackRawPcm.sampleRate,
          fallbackRawPcm.channels,
        );
        return { audioBuffer: manualBuf, durationSec: manualBuf.duration };
      }
    }
    return {};
  } finally {
    await ctx.close().catch(() => {});
  }
}

async function parseGeminiAudioInlineData(
  base64Parts: Array<{ data: string; mimeType?: string }>,
): Promise<{
  blob: Blob;
  mimeType: string;
  extension: 'mp3' | 'wav';
  audioBuffer?: AudioBuffer;
  durationSec?: number;
}> {
  const primaryMime = (base64Parts[0]?.mimeType || '').toLowerCase();
  const decodedChunks = base64Parts.map((p) => decodeBase64ToBytes(p.data));

  // Single complete WAV or MP3 payload
  if (decodedChunks.length === 1) {
    const bytes = decodedChunks[0];
    if (hasRiffWaveHeader(bytes) || primaryMime === 'audio/wav' || primaryMime === 'audio/x-wav') {
      const wavBlob = hasRiffWaveHeader(bytes)
        ? new Blob([bytes.slice().buffer], { type: 'audio/wav' })
        : wrapRawPcmAsWav(bytes, 24000, 1);
      const { audioBuffer, durationSec } = await decodeAudioBlobToPlayableBuffer(
        wavBlob,
        hasRiffWaveHeader(bytes) ? undefined : { pcmBytes: bytes, sampleRate: 24000, channels: 1 },
      );
      return {
        blob: wavBlob,
        mimeType: 'audio/wav',
        extension: 'wav',
        audioBuffer,
        durationSec,
      };
    }

    if (primaryMime.includes('mpeg') || primaryMime.includes('mp3')) {
      const mp3Blob = new Blob([bytes.slice().buffer], { type: 'audio/mpeg' });
      const { audioBuffer, durationSec } = await decodeAudioBlobToPlayableBuffer(mp3Blob);
      return {
        blob: mp3Blob,
        mimeType: 'audio/mpeg',
        extension: 'mp3',
        audioBuffer,
        durationSec,
      };
    }
  }

  // Raw 24kHz 16-bit LE mono PCM (`audio/L16;codec=pcm;rate=24000` or multi-part PCM chunks)
  const rateMatch = primaryMime.match(/rate=(\d+)/);
  const chanMatch = primaryMime.match(/channels=(\d+)/);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  const channels = chanMatch ? Math.max(1, Math.min(2, Number(chanMatch[1]) || 1)) : 1;

  // Strip 44-byte WAV headers if multiple WAV chunks were returned
  const pcmParts = decodedChunks.map((chunk) =>
    hasRiffWaveHeader(chunk) && chunk.byteLength > 44 ? chunk.subarray(44) : chunk,
  );
  const totalLen = pcmParts.reduce((sum, c) => sum + c.byteLength, 0);
  const mergedPcm = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of pcmParts) {
    mergedPcm.set(part, cursor);
    cursor += part.byteLength;
  }

  const wavBlob = wrapRawPcmAsWav(mergedPcm, sampleRate, channels);
  const { audioBuffer, durationSec } = await decodeAudioBlobToPlayableBuffer(wavBlob, {
    pcmBytes: mergedPcm,
    sampleRate,
    channels,
  });

  return {
    blob: wavBlob,
    mimeType: 'audio/wav',
    extension: 'wav',
    audioBuffer,
    durationSec: durationSec ?? Number((mergedPcm.byteLength / (sampleRate * channels * 2)).toFixed(3)),
  };
}

async function callSingleGeminiTtsEndpoint(
  keyEntry: ApiKeyEntry,
  modelName: (typeof GEMINI_TTS_MODEL_CANDIDATES)[number],
  scriptText: string,
  voiceName: GeminiVoiceName,
  stylePrompt?: string,
  externalSignal?: AbortSignal,
): Promise<{
  blob: Blob;
  mimeType: string;
  extension: 'mp3' | 'wav';
  audioBuffer?: AudioBuffer;
  durationSec?: number;
  modelUsed: string;
  latencyMs: number;
}> {
  if (externalSignal?.aborted) {
    throw new DOMException('Gemini Voice generation cancelled.', 'AbortError');
  }

  const resolvedVoice: GeminiVoiceName = voiceName || 'Charon';
  const cleanStyle = stylePrompt?.trim() || '';
  const cleanScriptText = scriptText.trim();

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(keyEntry.apiKey.trim())}`;
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timerId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, GEMINI_TTS_TIMEOUT_MS);

  const started = performance.now();
  const buildBody = (includeSystemInstruction: boolean) =>
    JSON.stringify({
      ...(includeSystemInstruction && cleanStyle
        ? {
            systemInstruction: {
              parts: [{ text: cleanStyle }],
            },
          }
        : {}),
      contents: [
        {
          role: 'user',
          parts: [{ text: cleanScriptText }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: resolvedVoice,
            },
          },
        },
      },
    });

  try {
    let resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: buildBody(Boolean(cleanStyle)),
      signal: controller.signal,
    });
    if (!resp.ok && resp.status === 400 && cleanStyle) {
      // Retry strictly with verbatim cleanScriptText only (never prepend instructions to contents)
      resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: buildBody(false),
        signal: controller.signal,
      });
    }

    const latencyMs = Math.round(performance.now() - started);

    if (!resp.ok) {
      const errBody = await resp.text();
      let detail = `HTTP ${resp.status}`;
      try {
        const parsed = JSON.parse(errBody) as { error?: { message?: string } };
        if (parsed.error?.message) {
          detail = `HTTP ${resp.status}: ${parsed.error.message.slice(0, 150)}`;
        }
      } catch {
        if (errBody.trim()) detail = `HTTP ${resp.status}: ${errBody.slice(0, 120)}`;
      }
      const err = new Error(detail) as Error & { httpStatus?: number };
      err.httpStatus = resp.status;
      throw err;
    }

    const data = (await resp.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
            inline_data?: { mime_type?: string; data?: string };
          }>;
        };
      }>;
    };

    const parts = data.candidates?.[0]?.content?.parts || [];
    const audioParts: Array<{ data: string; mimeType?: string }> = [];
    for (const part of parts) {
      const b64 = part.inlineData?.data || part.inline_data?.data;
      const mime = part.inlineData?.mimeType || part.inline_data?.mime_type;
      if (b64) {
        audioParts.push({ data: b64, mimeType: mime });
      }
    }

    if (audioParts.length === 0) {
      const err = new Error(`${modelName} returned no audio inlineData.`) as Error & {
        httpStatus?: number;
      };
      err.httpStatus = 502;
      throw err;
    }

    const decoded = await parseGeminiAudioInlineData(audioParts);
    if (!decoded.blob || decoded.blob.size < 44) {
      throw new Error(`${modelName} returned empty audio bytes.`);
    }

    return {
      ...decoded,
      modelUsed: modelName,
      latencyMs,
    };
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(
        `${modelName} timed out after ${Math.round(GEMINI_TTS_TIMEOUT_MS / 1000)}s.`,
      ) as Error & { httpStatus?: number };
      timeoutErr.httpStatus = 408;
      throw timeoutErr;
    }
    if (externalSignal?.aborted) {
      throw new DOMException('Gemini Voice generation cancelled.', 'AbortError');
    }
    throw err;
  } finally {
    window.clearTimeout(timerId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export interface GenerateTtsOptions {
  text: string;
  preferMode: VoiceEngineMode;
  hasCustomVoiceId?: boolean;
  apiKeys?: ApiKeyEntry[];
  geminiVoice?: GeminiVoiceName;
  geminiStylePrompt?: string;
  elevenLabsKeys: ElevenLabsKeyEntry[];
  preferredElevenKeyId?: string;
  elevenVoiceId: string;
  elevenVoiceName: string;
  elevenModelId: ElevenLabsModelId;
  elevenStability?: number;
  elevenSimilarityBoost?: number;
  freeVoiceId: PollinationsVoiceId;
  onQuotaUpdate?: (keyId: string, quota: ElevenLabsQuotaResult) => void;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onStatus?: (msg: string) => void;
  signal?: AbortSignal;
}

function buildTtsCacheKey(params: {
  provider: TtsTierUsed;
  voiceId: string;
  modelId: string;
  settings?: string;
  text: string;
}): string {
  const normalizedVoice = params.voiceId.trim();
  return hashCacheString(
    `v2::provider=${params.provider}::voiceId=${normalizedVoice}::model=${params.modelId}::cfg=${params.settings || ''}::text=${params.text}`,
  );
}

/**
 * Smart Multi-Tier Voice Generation Engine with IndexedDB Caching:
 * - Cache key strictly includes provider + voiceId + model + settings + text so changing Voice ID never plays stale Gemini audio.
 * - Whenever `preferMode === 'elevenlabs'` OR a Custom Voice ID is provided, bypasses Gemini TTS completely
 *   and calls `https://api.elevenlabs.io/v1/text-to-speech/${voiceId.trim()}` directly using `eleven_multilingual_v2`.
 * - Otherwise supports Auto 3-Tier (ElevenLabs -> Gemini Voice -> Pollinations Free), Gemini Voice, or Free Only.
 */
export async function generateVoiceoverWithFallback(
  options: GenerateTtsOptions,
): Promise<TtsGenerationResult> {
  const cleanText = sanitizeScriptForTts(options.text, {
    preserveSsmlBreaks: false,
  });
  if (!cleanText) {
    throw new Error('Please enter a script before generating voiceover.');
  }

  const sortedElevenKeys = options.elevenLabsKeys
    .filter((k) => k.enabled && k.apiKey.trim().length > 0)
    .sort((a, b) => a.priority - b.priority);
  const preferredEl = options.preferredElevenKeyId
    ? sortedElevenKeys.find((k) => k.id === options.preferredElevenKeyId)
    : undefined;
  const activeElevenKeys = preferredEl
    ? [preferredEl, ...sortedElevenKeys.filter((k) => k.id !== preferredEl.id)]
    : sortedElevenKeys;
  const activeGeminiKeys = getActiveGeminiKeys(options.apiKeys || []);
  const geminiVoice: GeminiVoiceName = options.geminiVoice || 'Charon';
  const stability =
    typeof options.elevenStability === 'number'
      ? Math.max(0, Math.min(1, options.elevenStability))
      : 0.5;
  const similarityBoost =
    typeof options.elevenSimilarityBoost === 'number'
      ? Math.max(0, Math.min(1, options.elevenSimilarityBoost))
      : 0.78;

  const cleanElevenVoiceId = options.elevenVoiceId.trim();
  const isDirectElevenLabs =
    options.preferMode === 'elevenlabs' ||
    Boolean(options.hasCustomVoiceId && cleanElevenVoiceId.length > 0);
  // Direct ElevenLabs / Custom Voice ID always uses eleven_multilingual_v2 unless Flash was explicitly chosen outside direct override
  const effectiveElevenModelId: ElevenLabsModelId = isDirectElevenLabs
    ? 'eleven_multilingual_v2'
    : options.elevenModelId || 'eleven_multilingual_v2';

  const tryElevenLabsTier = async (
    priorFallbackReason?: string,
    strictDirect?: boolean,
  ): Promise<{ result?: TtsGenerationResult; reason?: string }> => {
    const cleanVoiceId = cleanElevenVoiceId;
    if (activeElevenKeys.length === 0) {
      if (strictDirect) {
        throw new Error(
          'No active ElevenLabs API key found. Add and enable your ElevenLabs xi-api-key in the Keys tab.',
        );
      }
      return { reason: priorFallbackReason };
    }
    if (!cleanVoiceId) {
      if (strictDirect) {
        throw new Error(
          'Please select an ElevenLabs voice or paste a Custom Voice ID first.',
        );
      }
      return { reason: priorFallbackReason };
    }

    const cacheKey = buildTtsCacheKey({
      provider: 'elevenlabs',
      voiceId: cleanVoiceId,
      modelId: effectiveElevenModelId,
      settings: `${stability.toFixed(2)}:${similarityBoost.toFixed(2)}`,
      text: cleanText,
    });
    const cached = await getCachedTtsAudio(cacheKey);
    if (
      cached &&
      cached.tierUsed === 'elevenlabs' &&
      cached.provider === 'elevenlabs' &&
      cached.voiceId === cleanVoiceId
    ) {
      return {
        result: {
          blob: cached.blob,
          mimeType: cached.mimeType,
          extension: cached.extension,
          tierUsed: cached.tierUsed,
          providerLabel: cached.providerLabel,
          voiceLabel: cached.voiceLabel,
          fromCache: true,
          fallbackNote: priorFallbackReason
            ? `Auto-fallback (${priorFallbackReason}) → Cached ElevenLabs Voice`
            : undefined,
        },
      };
    }

    let reason = priorFallbackReason;
    let lastDetailedError = '';
    for (const keyEntry of activeElevenKeys) {
      const neededChars =
        effectiveElevenModelId === 'eleven_flash_v2_5'
          ? Math.ceil(cleanText.length * 0.5)
          : cleanText.length;
      if (
        !strictDirect &&
        typeof keyEntry.characterLimit === 'number' &&
        typeof keyEntry.characterCount === 'number' &&
        keyEntry.characterLimit > 0 &&
        keyEntry.characterLimit - keyEntry.characterCount < Math.min(neededChars, 15)
      ) {
        reason = `${keyEntry.label} out of credits`;
        continue;
      }

      options.onStatus?.(
        `Generating ElevenLabs (${effectiveElevenModelId}) · Voice ${cleanVoiceId.slice(0, 10)} via ${keyEntry.label}...`,
      );
      try {
        const resp = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cleanVoiceId)}`,
          {
            method: 'POST',
            headers: {
              'xi-api-key': keyEntry.apiKey.trim(),
              'Content-Type': 'application/json',
              Accept: 'audio/mpeg',
            },
            body: JSON.stringify({
              text: cleanText,
              model_id: effectiveElevenModelId,
              voice_settings: {
                stability,
                similarity_boost: similarityBoost,
              },
            }),
            signal: options.signal,
          },
        );

        if (!resp.ok) {
          const errBody = await resp.text();
          let errDetail = errBody.slice(0, 160);
          try {
            const parsed = JSON.parse(errBody) as {
              detail?: string | { message?: string; status?: string };
            };
            if (typeof parsed.detail === 'string') errDetail = parsed.detail;
            else if (parsed.detail?.message) errDetail = parsed.detail.message;
          } catch {
            // Keep raw text snippet
          }
          reason = `${keyEntry.label} HTTP ${resp.status}`;
          lastDetailedError = `ElevenLabs HTTP ${resp.status} (${keyEntry.label}): ${errDetail}`;
          if (
            resp.status === 401 ||
            resp.status === 402 ||
            resp.status === 429 ||
            /quota|credit/i.test(errBody)
          ) {
            void checkElevenLabsQuota(keyEntry.apiKey).then((q) =>
              options.onQuotaUpdate?.(keyEntry.id, q),
            );
          }
          continue;
        }

        const mp3Blob = await resp.blob();
        void checkElevenLabsQuota(keyEntry.apiKey).then((q) =>
          options.onQuotaUpdate?.(keyEntry.id, q),
        );

        const result: TtsGenerationResult = {
          blob: mp3Blob,
          mimeType: 'audio/mpeg',
          extension: 'mp3',
          tierUsed: 'elevenlabs',
          providerLabel: `ElevenLabs · ${keyEntry.label}`,
          voiceLabel: options.elevenVoiceName || `Voice ${cleanVoiceId.slice(0, 8)}`,
          fromCache: false,
          fallbackNote: priorFallbackReason
            ? `Auto-fallback (${priorFallbackReason}) → ElevenLabs`
            : undefined,
        };

        await putCachedTtsAudio({
          cacheKey,
          blob: mp3Blob,
          mimeType: 'audio/mpeg',
          extension: 'mp3',
          provider: 'elevenlabs',
          voiceId: cleanVoiceId,
          tierUsed: 'elevenlabs',
          providerLabel: result.providerLabel,
          voiceLabel: result.voiceLabel,
          createdAt: Date.now(),
        });

        return { result };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        const msg = err instanceof Error ? err.message : 'network error';
        reason = `${keyEntry.label} unreachable`;
        lastDetailedError = `ElevenLabs (${keyEntry.label}) unreachable: ${msg}`;
      }
    }

    if (strictDirect) {
      throw new Error(
        lastDetailedError ||
          reason ||
          'ElevenLabs TTS failed. Verify your ElevenLabs API key, Voice ID, and remaining character credits.',
      );
    }
    return { reason };
  };

  const tryGeminiVoiceTier = async (
    priorFallbackReason?: string,
  ): Promise<{ result?: TtsGenerationResult; reason?: string }> => {
    if (activeGeminiKeys.length === 0) {
      return {
        reason:
          priorFallbackReason ||
          'No active Gemini API key found. Add and enable a Gemini API key in the API Keys tab.',
      };
    }

    const cleanGeminiStyle = options.geminiStylePrompt?.trim() || '';
    const cacheKey = buildTtsCacheKey({
      provider: 'gemini_tts',
      voiceId: geminiVoice,
      modelId: 'gemini_2_5_native_tts_v2',
      settings: cleanGeminiStyle,
      text: cleanText,
    });
    const cached = await getCachedTtsAudio(cacheKey);
    if (
      cached &&
      cached.tierUsed === 'gemini_tts' &&
      cached.provider === 'gemini_tts' &&
      cached.voiceId === geminiVoice &&
      cached.blob &&
      cached.blob.size >= 44
    ) {
      const { audioBuffer, durationSec } = await decodeAudioBlobToPlayableBuffer(cached.blob);
      return {
        result: {
          blob: cached.blob,
          mimeType: cached.mimeType,
          extension: cached.extension,
          tierUsed: cached.tierUsed,
          providerLabel: cached.providerLabel,
          voiceLabel: cached.voiceLabel,
          fromCache: true,
          audioBuffer,
          durationSec,
          fallbackNote: priorFallbackReason
            ? `Auto-fallback (${priorFallbackReason}) → Cached Gemini Voice`
            : undefined,
        },
      };
    }

    let reason = priorFallbackReason;
    const invalidKeyIds = new Set<string>();
    const attemptErrors: string[] = [];
    const totalKeys = activeGeminiKeys.length;
    const startOffset = geminiTtsKeyCursor % totalKeys;

    // Try gemini-2.5-flash-preview-tts across ALL active Gemini keys first,
    // then fall back to gemini-2.5-pro-preview-tts across ALL active Gemini keys.
    for (const modelName of GEMINI_TTS_MODEL_CANDIDATES) {
      for (let kIdx = 0; kIdx < totalKeys; kIdx++) {
        const rotatedIdx = (startOffset + kIdx) % totalKeys;
        const keyEntry = activeGeminiKeys[rotatedIdx];
        if (invalidKeyIds.has(keyEntry.id)) continue;

        options.onStatus?.(
          `Generating Gemini Native Audio (${geminiVoice} · ${modelName}) via ${keyEntry.label}...`,
        );
        try {
          const audio = await callSingleGeminiTtsEndpoint(
            keyEntry,
            modelName,
            cleanText,
            geminiVoice,
            cleanGeminiStyle,
            options.signal,
          );
          geminiTtsKeyCursor = (rotatedIdx + 1) % totalKeys;
          options.onKeyHealthUpdate?.(keyEntry.id, 'healthy', audio.latencyMs, `Verified (${modelName})`);

          const voiceLabel =
            GEMINI_TTS_VOICES.find((v) => v.id === geminiVoice)?.label || geminiVoice;

          const result: TtsGenerationResult = {
            blob: audio.blob,
            mimeType: audio.mimeType,
            extension: audio.extension,
            tierUsed: 'gemini_tts',
            providerLabel: `Gemini Native Audio · ${keyEntry.label} (${audio.modelUsed})`,
            voiceLabel,
            fromCache: false,
            audioBuffer: audio.audioBuffer,
            durationSec: audio.durationSec,
            fallbackNote: priorFallbackReason
              ? `Auto-fallback (${priorFallbackReason}) → Gemini Native Audio`
              : undefined,
          };

          await putCachedTtsAudio({
            cacheKey,
            blob: audio.blob,
            mimeType: audio.mimeType,
            extension: audio.extension,
            provider: 'gemini_tts',
            voiceId: geminiVoice,
            tierUsed: 'gemini_tts',
            providerLabel: result.providerLabel,
            voiceLabel: result.voiceLabel,
            createdAt: Date.now(),
          });

          return { result };
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') throw err;
          const typedErr = err as Error & { httpStatus?: number };
          const msg = typedErr.message || 'Gemini Native Audio unavailable';
          if (typedErr.httpStatus === 429) {
            geminiTtsKeyCursor = (rotatedIdx + 1) % totalKeys;
            options.onKeyHealthUpdate?.(keyEntry.id, 'rate_limited', undefined, msg);
          } else if (typedErr.httpStatus === 401 || typedErr.httpStatus === 403) {
            invalidKeyIds.add(keyEntry.id);
            options.onKeyHealthUpdate?.(keyEntry.id, 'invalid', undefined, msg);
          }
          attemptErrors.push(`${keyEntry.label}/${modelName}: ${msg.slice(0, 80)}`);
          reason = `Gemini Voice (${keyEntry.label} · ${modelName}): ${msg.slice(0, 95)}`;
        }
      }
    }

    const summary = attemptErrors.slice(0, 3).join(' | ');
    return {
      reason: summary
        ? `Gemini Native Audio failed across all active keys (${summary}).`
        : reason || 'Gemini Native Audio failed across all saved Gemini keys.',
    };
  };

  // Strict Direct ElevenLabs Bypass: whenever ElevenLabs mode is selected OR Custom Voice ID is filled in,
  // bypass Gemini TTS completely and hit ElevenLabs directly.
  if (isDirectElevenLabs) {
    const directEl = await tryElevenLabsTier(undefined, true);
    if (directEl.result) return directEl.result;
    throw new Error(directEl.reason || 'ElevenLabs synthesis failed.');
  }

  let fallbackReason: string | undefined;

  if (options.preferMode === 'gemini') {
    // Official Gemini Native Audio TTS directly across all active Gemini keys (no broken HTTP 402 keyless TTS!)
    const gemTry = await tryGeminiVoiceTier();
    if (gemTry.result) return gemTry.result;
    throw new Error(
      gemTry.reason ||
        'Gemini Native Audio TTS failed. Check your active Gemini API keys or wait a moment if rate-limited (429).',
    );
  }

  if (options.preferMode === 'auto') {
    // ElevenLabs (if configured) -> Gemini Native Audio TTS (rotating active Gemini keys)
    const elTry = await tryElevenLabsTier(undefined, false);
    if (elTry.result) return elTry.result;
    fallbackReason = elTry.reason;

    const gemTry = await tryGeminiVoiceTier(fallbackReason);
    if (gemTry.result) return gemTry.result;
    fallbackReason = gemTry.reason;
  } else {
    // If legacy 'free_only' mode is invoked, use active Gemini Native Audio keys directly instead of broken HTTP 402 endpoint
    const gemTry = await tryGeminiVoiceTier();
    if (gemTry.result) return gemTry.result;
    fallbackReason = gemTry.reason;
  }

  throw new Error(
    fallbackReason ||
      'No active Gemini or ElevenLabs API key succeeded for voice generation. Add or enable an active Gemini API key in the API Keys tab.',
  );
}

export const SHOT_INTER_PAUSE_SEC = 0.15;

export interface PerShotVoiceoverOptions extends Omit<GenerateTtsOptions, 'text'> {
  shotTexts: string[];
  shotVoiceSpecs?: ShotCharacterVoiceInput[];
  /** Optional per-shot trailing silent hold in seconds (0..4.0) from blueprintShot.holdEndSec */
  shotHoldEndSecs?: number[];
  /** Optional authored fallback duration per shot (used when a shot is intentionally silent) */
  shotFallbackDurationsSec?: number[];
  pauseSec?: number;
  onShotProgress?: (shotIndex: number, totalShots: number) => void;
}

export interface PerShotVoiceoverResult extends TtsGenerationResult {
  shotAudioDurationsSec: number[];
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][];
  shotAudioBlobs?: Array<{ shotIndex: number; text: string; blob: Blob }>;
  pauseSec: number;
}

function encodeFloat32MonoToWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    pcm16[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  const pcmBytes = new Uint8Array(pcm16.buffer);
  return wrapRawPcmAsWav(pcmBytes, sampleRate, 1);
}

/**
 * Trims excessive leading/trailing dead air from an individual TTS clip while preserving
 * a clean ~25ms breath edge so stitched shots stay crisp and locked to visuals.
 */
function trimSilenceEdgesMono(
  channelData: Float32Array,
  sampleRate: number,
): Float32Array {
  const len = channelData.length;
  if (len < Math.round(sampleRate * 0.15)) return channelData;
  const winSamples = Math.max(64, Math.round(sampleRate * 0.01)); // 10ms RMS analysis window
  const padSamples = Math.round(sampleRate * 0.068);
  const totalWindows = Math.ceil(len / winSamples);
  const rmsBuf = new Float32Array(totalWindows);
  let peakRms = 0;

  for (let wIdx = 0; wIdx < totalWindows; wIdx++) {
    const s = wIdx * winSamples;
    const e = Math.min(len, s + winSamples);
    let sumSq = 0;
    for (let i = s; i < e; i++) {
      const v = channelData[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, e - s));
    rmsBuf[wIdx] = rms;
    if (rms > peakRms) peakRms = rms;
  }

  // Adaptive peak-relative threshold preserves quiet Hindi consonant attacks/tails while stripping dead air
  const rmsThreshold = Math.max(0.0022, Math.min(0.0075, peakRms * 0.015));

  let firstWin = 0;
  while (firstWin < totalWindows && rmsBuf[firstWin] < rmsThreshold) {
    firstWin += 1;
  }
  let lastWin = totalWindows - 1;
  while (lastWin > firstWin && rmsBuf[lastWin] < rmsThreshold) {
    lastWin -= 1;
  }

  if (firstWin >= lastWin) return channelData;
  const start = Math.max(0, firstWin * winSamples - padSamples);
  const end = Math.min(len, (lastWin + 1) * winSamples + padSamples);
  return channelData.subarray(start, end);
}

/**
 * Guarantees a leading quiet pre-roll pad (default 25ms) before applying short fade-ins
 * so soft initial consonants (e.g. hi-IN / gu-IN / bn-IN) are never attenuated or clipped.
 */
export function ensureLeadingPreRollMono(
  channelData: Float32Array,
  sampleRate: number,
  preRollMs = 25,
): Float32Array {
  const preRollSamples = Math.max(0, Math.round(sampleRate * (preRollMs / 1000)));
  if (preRollSamples <= 0 || channelData.length === 0) return channelData;
  const probeSamples = Math.min(channelData.length, preRollSamples);
  let sumSq = 0;
  for (let i = 0; i < probeSamples; i++) {
    const v = channelData[i];
    sumSq += v * v;
  }
  const leadingRms = Math.sqrt(sumSq / Math.max(1, probeSamples));
  if (leadingRms < 0.0022 && probeSamples === preRollSamples) {
    return channelData;
  }
  const padded = new Float32Array(preRollSamples + channelData.length);
  padded.set(channelData, preRollSamples);
  return padded;
}

/**
 * Generates individual TTS segments per shot, decodes each segment's exact duration,
 * and stitches them into a single master WAV with exact `0.15s` inter-shot pauses so
 * every shot visual stays strictly locked to its own spoken sentence (`shotAudioDuration + 0.15s`).
 */
export async function generatePerShotVoiceoverWithFallback(
  options: PerShotVoiceoverOptions,
): Promise<PerShotVoiceoverResult> {
  const pauseSec =
    typeof options.pauseSec === 'number' && Number.isFinite(options.pauseSec)
      ? Math.max(0, options.pauseSec)
      : SHOT_INTER_PAUSE_SEC;

  const cleanedShots = options.shotTexts.map((t) =>
    sanitizeScriptForTts(t || '', { preserveSsmlBreaks: false })
      .replace(/\s*(?:\.{2,}|…+)\s*/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );

  const expandedVoiceSpecsForRegistry: ShotCharacterVoiceInput[] = [
    ...(options.shotVoiceSpecs || []),
    ...(options.shotVoiceSpecs || []).flatMap((s) =>
      (s.dialogueTurns || []).map((t) => {
        const turnSpeakerId = t.speakerId || t.speakerCharacterId || '';
        return {
          shotIndex: s.shotIndex,
          speaker: t.speaker,
          speakerCharacterId: turnSpeakerId,
          characterId: turnSpeakerId,
          characterName: t.characterName,
          voiceProfile: t.voiceProfile,
          voicePitch: t.voicePitch,
          voiceRate: t.voiceRate,
        };
      }),
    ),
  ];
  const voiceRegistry = buildCharacterVoiceRegistry(expandedVoiceSpecsForRegistry);
  const hasAnyMultiSpeakerTurns = Boolean(
    options.shotVoiceSpecs?.some(
      (s) =>
        Array.isArray(s.dialogueTurns) &&
        s.dialogueTurns.some((t) => t && typeof t.text === 'string' && t.text.trim().length > 0),
    ),
  );
  const hasMultiCharacterVoiceLock =
    hasAnyMultiSpeakerTurns ||
    voiceRegistry.size > 1 ||
    Boolean(
      options.shotVoiceSpecs?.some(
        (s) => Boolean(s.speakerCharacterId || s.voiceProfile),
      ),
    );

  // For single-shot or empty scripts WITHOUT multi-speaker dialogueTurns[], delegate to single-call TTS and honor adaptive silence trim + holdEndSec
  if (cleanedShots.length <= 1 && !hasAnyMultiSpeakerTurns) {
    const singleText = cleanedShots[0] || '';
    const singleLocked = resolveLockedVoiceForShot(voiceRegistry, options.shotVoiceSpecs?.[0]);
    const single = await generateVoiceoverWithFallback({
      ...options,
      geminiVoice: singleLocked?.geminiVoice || options.geminiVoice,
      geminiStylePrompt: singleLocked?.stylePrompt || options.geminiStylePrompt,
      text: singleText,
    });
    const singleHoldEndSec = Math.max(0, Math.min(4.0, Number(options.shotHoldEndSecs?.[0] ?? 0) || 0));
    const SingleAudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        : null;
    if (SingleAudioCtx && single.blob && single.blob.size > 0 && singleHoldEndSec > 0.01) {
      const sCtx = new SingleAudioCtx();
      try {
        const arrBuf = await single.blob.arrayBuffer();
        const audioBuf = await sCtx.decodeAudioData(arrBuf.slice(0));
        const sr = audioBuf.sampleRate;
        const mono = new Float32Array(audioBuf.length);
        for (let ch = 0; ch < audioBuf.numberOfChannels; ch++) {
          const data = audioBuf.getChannelData(ch);
          for (let s = 0; s < audioBuf.length; s++) {
            mono[s] += data[s] / audioBuf.numberOfChannels;
          }
        }
        const trimmed = trimSilenceEdgesMono(mono, sr);
        const holdSamples = Math.round(sr * singleHoldEndSec);
        const padded = new Float32Array(trimmed.length + holdSamples);
        padded.set(trimmed, 0);
        const finalDur = Number((padded.length / sr).toFixed(3));
        const wavBlob = encodeFloat32MonoToWavBlob(padded, sr);
        return {
          ...single,
          blob: wavBlob,
          mimeType: 'audio/wav',
          extension: 'wav',
          durationSec: finalDur,
          shotAudioDurationsSec: [finalDur],
          pauseSec,
        };
      } catch {
        // Fall through cleanly to raw single clip if decode fails
      } finally {
        await sCtx.close().catch(() => {});
      }
    }
    return {
      ...single,
      shotAudioDurationsSec: single.durationSec ? [Number(single.durationSec.toFixed(3))] : [],
      pauseSec,
    };
  }

  // For short single-voice Gemini Native Audio scripts (<= 6 shots & <= 520 chars), synthesize in ONE unified request
  // to minimize RPM bursts — EXCEPT when per-shot `holdEndSec` pauses, `dialogueTurns[]`, or multi-character voice locks
  // are present, which require exact sample-locked per-shot/per-turn synthesis so cuts & lip-sync never drift!
  const totalScriptChars = cleanedShots.reduce((acc, s) => acc + s.length, 0);
  const hasExplicitShotHoldEnd = Boolean(
    options.shotHoldEndSecs?.some((h) => typeof h === 'number' && Number.isFinite(h) && h > 0.05),
  );
  if (
    options.preferMode === 'gemini' &&
    !hasMultiCharacterVoiceLock &&
    !hasAnyMultiSpeakerTurns &&
    !hasExplicitShotHoldEnd &&
    cleanedShots.length <= 6 &&
    totalScriptChars <= 520
  ) {
    const joinedScript = cleanedShots.filter(Boolean).join(' ');
    const singleLocked = resolveLockedVoiceForShot(voiceRegistry, options.shotVoiceSpecs?.[0]);
    const unified = await generateVoiceoverWithFallback({
      ...options,
      geminiVoice: singleLocked?.geminiVoice || options.geminiVoice,
      geminiStylePrompt: singleLocked?.stylePrompt || options.geminiStylePrompt,
      text: joinedScript,
    });
    const decoded =
      typeof unified.durationSec === 'number' && unified.durationSec > 0
        ? { audioBuffer: unified.audioBuffer, durationSec: unified.durationSec }
        : await decodeAudioBlobToPlayableBuffer(unified.blob);
    const totalDurSec = decoded.durationSec || 0;
    // Return empty shotAudioDurationsSec for single-call unified audio so browserNativeMp4Engine
    // uses actual silence-valley snapping (`detectSilenceSnappedShotDurations`) instead of word-count guesses!
    return {
      ...unified,
      audioBuffer: decoded.audioBuffer ?? unified.audioBuffer,
      durationSec: totalDurSec || unified.durationSec,
      shotAudioDurationsSec: [],
      pauseSec: 0,
    };
  }

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      : null;

  if (!AudioCtx) {
    const joined = await generateVoiceoverWithFallback({
      ...options,
      text: cleanedShots.filter(Boolean).join(' '),
    });
    return { ...joined, shotAudioDurationsSec: [], pauseSec };
  }

  const decodeCtx = new AudioCtx();
  if (decodeCtx.state === 'suspended') {
    await decodeCtx.resume().catch(() => {});
  }
  const targetRate = 24_000;
  const decodedSegments: Float32Array[] = [];
  const shotDurations: number[] = [];
  const shotTurnTimingsSec: ShotDialogueTurnTiming[][] = [];
  const shotAudioBlobs: Array<{ shotIndex: number; text: string; blob: Blob }> = [];
  let firstResult: TtsGenerationResult | null = null;
  let allCached = true;

  const decodeResampleTrimFade = async (blob: Blob): Promise<Float32Array> => {
    if (!blob || blob.size < 44) {
      throw new Error('TTS provider returned empty audio clip (< 44 bytes).');
    }
    const arrBuf = await blob.arrayBuffer();
    const audioBuf = await decodeCtx.decodeAudioData(arrBuf.slice(0));

    // Mix down to mono and resample cleanly to 24kHz
    const monoSrc = new Float32Array(audioBuf.length);
    for (let ch = 0; ch < audioBuf.numberOfChannels; ch++) {
      const data = audioBuf.getChannelData(ch);
      for (let s = 0; s < audioBuf.length; s++) {
        monoSrc[s] += data[s] / audioBuf.numberOfChannels;
      }
    }

    let resampled: Float32Array;
    if (audioBuf.sampleRate === targetRate) {
      resampled = monoSrc;
    } else {
      const ratio = audioBuf.sampleRate / targetRate;
      const outLen = Math.max(1, Math.round(monoSrc.length / ratio));
      resampled = new Float32Array(outLen);
      for (let s = 0; s < outLen; s++) {
        const srcPos = s * ratio;
        const idx0 = Math.floor(srcPos);
        const idx1 = Math.min(monoSrc.length - 1, idx0 + 1);
        const frac = srcPos - idx0;
        resampled[s] = monoSrc[idx0] * (1 - frac) + monoSrc[idx1] * frac;
      }
    }

    const trimmed = trimSilenceEdgesMono(resampled, targetRate);
    // Apply tiny 8ms click-free fade-in & fade-out on each segment edge so cuts never click or bleed
    const fadeSamples = Math.min(Math.round(targetRate * 0.008), Math.floor(trimmed.length / 4));
    const cleanSeg = new Float32Array(trimmed.length);
    cleanSeg.set(trimmed);
    for (let f = 0; f < fadeSamples; f++) {
      const gain = f / Math.max(1, fadeSamples);
      cleanSeg[f] *= gain;
      cleanSeg[cleanSeg.length - 1 - f] *= gain;
    }
    return cleanSeg;
  };

  try {
    for (let i = 0; i < cleanedShots.length; i++) {
      if (options.signal?.aborted) {
        throw new DOMException('TTS generation cancelled', 'AbortError');
      }
      options.onShotProgress?.(i, cleanedShots.length);
      const shotSpec = options.shotVoiceSpecs?.[i];
      const multiTurns =
        Array.isArray(shotSpec?.dialogueTurns) && shotSpec.dialogueTurns.length > 0
          ? shotSpec.dialogueTurns.filter((t) => t && typeof t.text === 'string' && t.text.trim())
          : [];
      const holdEndSec = Math.max(0, Math.min(4.0, Number(options.shotHoldEndSecs?.[i] ?? 0) || 0));
      const holdSamples = holdEndSec > 0.01 ? Math.round(targetRate * holdEndSec) : 0;

      if (multiTurns.length > 0) {
        const turnChunks: Float32Array[] = [];
        const thisShotTimings: ShotDialogueTurnTiming[] = [];
        let cursorSamples = 0;

        // Preserve distinct top-level shot narration before dialogueTurns[]
        const distinctNarration = extractDistinctShotNarration(cleanedShots[i] || '', multiTurns);
        if (distinctNarration) {
          const narrLocked = resolveLockedVoiceForShot(voiceRegistry, shotSpec);
          const narrRes = await generateVoiceoverWithFallback({
            ...options,
            geminiVoice: narrLocked?.geminiVoice || options.geminiVoice,
            geminiStylePrompt: narrLocked?.stylePrompt || options.geminiStylePrompt,
            text: distinctNarration,
          });
          if (!firstResult) firstResult = narrRes;
          if (!narrRes.fromCache) allCached = false;
          const cleanNarr = await decodeResampleTrimFade(narrRes.blob);
          turnChunks.push(cleanNarr);
          cursorSamples += cleanNarr.length;
          const narrPauseSamples = Math.round(targetRate * 0.18);
          if (narrPauseSamples > 0) {
            turnChunks.push(new Float32Array(narrPauseSamples));
            cursorSamples += narrPauseSamples;
          }
        }

        for (let tIdx = 0; tIdx < multiTurns.length; tIdx++) {
          if (options.signal?.aborted) {
            throw new DOMException('TTS generation cancelled', 'AbortError');
          }
          const turn = multiTurns[tIdx];
          const cleanedTurnText = sanitizeScriptForTts(turn.text, { preserveSsmlBreaks: false })
            .replace(/\s*(?:\.{2,}|…+)\s*/gu, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (!cleanedTurnText) {
            thisShotTimings.push({
              speakerId: turn.speakerId || turn.speakerCharacterId || '',
              startSec: Number((cursorSamples / targetRate).toFixed(4)),
              endSec: Number((cursorSamples / targetRate).toFixed(4)),
              voicedStartSec: Number((cursorSamples / targetRate).toFixed(4)),
              voicedEndSec: Number((cursorSamples / targetRate).toFixed(4)),
              text: turn.text.trim(),
            });
            continue;
          }

          const turnSpeakerId = turn.speakerId || turn.speakerCharacterId || '';
          const turnVoiceSpec: ShotCharacterVoiceInput = {
            shotIndex: i,
            speaker: turn.speaker || shotSpec?.speaker,
            ...(turn.gender || shotSpec?.gender ? { gender: turn.gender || shotSpec?.gender } : {}),
            ...(turn.ageGroup || shotSpec?.ageGroup ? { ageGroup: turn.ageGroup || shotSpec?.ageGroup } : {}),
            speakerCharacterId: turnSpeakerId,
            characterId: turnSpeakerId,
            characterName: turn.characterName,
            voiceProfile: turn.voiceProfile,
            voicePitch: turn.voicePitch,
            voiceRate: turn.voiceRate,
          };
          const turnLocked = resolveLockedVoiceForShot(voiceRegistry, turnVoiceSpec);
          const segRes = await generateVoiceoverWithFallback({
            ...options,
            geminiVoice: turnLocked?.geminiVoice || options.geminiVoice,
            geminiStylePrompt: turnLocked?.stylePrompt || options.geminiStylePrompt,
            text: cleanedTurnText,
          });
          if (!firstResult) firstResult = segRes;
          if (!segRes.fromCache) allCached = false;

          const cleanTurn = await decodeResampleTrimFade(segRes.blob);
          const turnStartSamples = cursorSamples;
          const turnVoicedEndSamples = turnStartSamples + cleanTurn.length;
          turnChunks.push(cleanTurn);

          const isLastTurn = tIdx === multiTurns.length - 1;
          const turnPauseSec = isLastTurn
            ? 0
            : Math.max(0.06, Math.min(2.0, turn.pauseAfterSec ?? 0.18));
          const turnPauseSamples = turnPauseSec > 0 ? Math.round(targetRate * turnPauseSec) : 0;
          if (turnPauseSamples > 0) {
            turnChunks.push(new Float32Array(turnPauseSamples));
          }
          const turnEndSamples = turnVoicedEndSamples + turnPauseSamples;
          cursorSamples = turnEndSamples;

          thisShotTimings.push({
            speakerId: turn.speakerId || turn.speakerCharacterId || '',
            startSec: Number((turnStartSamples / targetRate).toFixed(4)),
            endSec: Number((turnEndSamples / targetRate).toFixed(4)),
            voicedStartSec: Number((turnStartSamples / targetRate).toFixed(4)),
            voicedEndSec: Number((turnVoicedEndSamples / targetRate).toFixed(4)),
            text: turn.text.trim(),
          });
        }

        if (cursorSamples <= 0) {
          const silentDurSec = Math.max(
            0.8,
            Math.min(15, Number(options.shotFallbackDurationsSec?.[i]) || 1.2),
          );
          const emptySamples = new Float32Array(Math.round(targetRate * silentDurSec));
          decodedSegments.push(emptySamples);
          shotDurations.push(Number(silentDurSec.toFixed(4)));
          shotTurnTimingsSec.push([]);
          continue;
        }

        const segWithHold = new Float32Array(cursorSamples + holdSamples);
        let writeOff = 0;
        for (const chunk of turnChunks) {
          segWithHold.set(chunk, writeOff);
          writeOff += chunk.length;
        }
        const shotBlob = encodeFloat32MonoToWavBlob(segWithHold, targetRate);
        shotAudioBlobs.push({
          shotIndex: i,
          text: multiTurns.map((t) => t.text.trim()).join(' '),
          blob: shotBlob,
        });
        decodedSegments.push(segWithHold);
        shotDurations.push(Number((segWithHold.length / targetRate).toFixed(4)));
        shotTurnTimingsSec.push(thisShotTimings);
        continue;
      }

      const shotText = cleanedShots[i];
      if (!shotText) {
        // Honor authored shot duration when a shot is intentionally silent (fallback 1.2s)
        const silentDurSec = Math.max(
          0.8,
          Math.min(15, Number(options.shotFallbackDurationsSec?.[i]) || 1.2),
        );
        const emptySamples = new Float32Array(Math.round(targetRate * silentDurSec));
        decodedSegments.push(emptySamples);
        shotDurations.push(Number(silentDurSec.toFixed(4)));
        shotTurnTimingsSec.push([]);
        continue;
      }

      const shotLocked = resolveLockedVoiceForShot(voiceRegistry, shotSpec);
      const segRes = await generateVoiceoverWithFallback({
        ...options,
        geminiVoice: shotLocked?.geminiVoice || options.geminiVoice,
        geminiStylePrompt: shotLocked?.stylePrompt || options.geminiStylePrompt,
        text: shotText,
      });
      if (!firstResult) firstResult = segRes;
      if (!segRes.fromCache) allCached = false;
      if (segRes.blob && segRes.blob.size > 0) {
        shotAudioBlobs.push({ shotIndex: i, text: shotText, blob: segRes.blob });
      }

      const cleanSeg = await decodeResampleTrimFade(segRes.blob);
      const segWithHold =
        holdSamples > 0 ? new Float32Array(cleanSeg.length + holdSamples) : cleanSeg;
      if (holdSamples > 0) {
        segWithHold.set(cleanSeg, 0);
      }

      decodedSegments.push(segWithHold);
      shotDurations.push(Number((segWithHold.length / targetRate).toFixed(4)));
      shotTurnTimingsSec.push([]);
    }
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const pauseSamples = Math.round(targetRate * pauseSec);
  const totalSamples = decodedSegments.reduce(
    (acc, seg, idx) => acc + seg.length + (idx < decodedSegments.length - 1 ? pauseSamples : 0),
    0,
  );

  const stitched = new Float32Array(Math.max(1, totalSamples));
  let offset = 0;
  for (let i = 0; i < decodedSegments.length; i++) {
    stitched.set(decodedSegments[i], offset);
    offset += decodedSegments[i].length;
    if (i < decodedSegments.length - 1) {
      offset += pauseSamples; // zero-filled exact 0.15s pause (strict 0ms crossfade, zero bleed across cuts)
    }
  }

  const wavBlob = encodeFloat32MonoToWavBlob(stitched, targetRate);
  const hasTurnTimings = shotTurnTimingsSec.some((arr) => arr.length > 0);
  return {
    blob: wavBlob,
    mimeType: 'audio/wav',
    extension: 'wav',
    tierUsed: firstResult?.tierUsed || 'gemini_tts',
    providerLabel: firstResult?.providerLabel || 'Gemini Voice',
    voiceLabel: firstResult?.voiceLabel || options.geminiVoice || 'Kore',
    fromCache: allCached,
    fallbackNote: firstResult?.fallbackNote,
    durationSec: Number((stitched.length / targetRate).toFixed(3)),
    shotAudioDurationsSec: shotDurations,
    ...(hasTurnTimings ? { shotTurnTimingsSec } : {}),
    shotAudioBlobs,
    pauseSec,
  };
}

// ---------- Zero-Tag Prosody Parser, -14 LUFS Loudness Leveling, Micro-Breath & Dialogue Engine ----------

export interface ProsodyAudioToken {
  kind: 'speech' | 'pause' | 'breath';
  text?: string;
  speaker?: 'male' | 'female';
  emphasized?: boolean;
  pauseMs?: number;
}

const TARGET_RMS_MINUS_14_LUFS = 0.1995; // -14 dBFS / LUFS RMS target for broadcast loudness matching

/**
 * Normalizes a mono Float32Array to -14 LUFS RMS loudness with soft peak limiting
 * so Swara (female) and Madhur (male) match seamlessly in perceived loudness.
 */
function normalizeRmsToMinus14Lufs(samples: Float32Array, gainMultiplier = 1.0): Float32Array {
  if (samples.length === 0) return samples;
  let sumSq = 0;
  let activeCount = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (Math.abs(v) > 0.004) {
      sumSq += v * v;
      activeCount += 1;
    }
  }
  const rms = activeCount > 16 ? Math.sqrt(sumSq / activeCount) : 0;
  const rawGain = rms > 0.002 ? (TARGET_RMS_MINUS_14_LUFS / rms) * gainMultiplier : gainMultiplier;
  const clampedGain = Math.max(0.25, Math.min(3.4, rawGain));
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const scaled = samples[i] * clampedGain;
    // Soft tanh limiter prevents any clipping above 0.96
    out[i] = Math.abs(scaled) > 0.86 ? Math.tanh(scaled * 1.08) * 0.96 : scaled;
  }
  return out;
}

/**
 * Generates a subtle, organic ~220ms filtered micro-breath PCM snippet
 * placed gently before `[pause]` / `[thoughtful]` moments so delivery feels human.
 */
function generateOrganicMicroBreathMono(sampleRate: number, durationMs = 220): Float32Array {
  const len = Math.max(64, Math.round((sampleRate * durationMs) / 1000));
  const out = new Float32Array(len);
  let seed = 0x1337beef;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  // Simple 2-stage band-pass smoothing (~900Hz–2.4kHz airy inhale texture)
  let lp = 0;
  let hp = 0;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const p = i / Math.max(1, len - 1);
    // Smooth inhale bell curve (gentle attack, soft tail)
    const env = Math.sin(p * Math.PI) * Math.pow(Math.sin(p * Math.PI), 0.45);
    const white = nextRand();
    lp = lp + 0.22 * (white - lp);
    hp = 0.86 * (hp + lp - prev);
    prev = lp;
    out[i] = hp * env * 0.042;
  }
  return out;
}

/**
 * Generates a 3% ultra-subtle studio room ambience bed so 450ms pauses never sound like dead digital cuts.
 */
function applySubtleStudioRoomAmbience(samples: Float32Array, level = 0.03): Float32Array {
  const out = new Float32Array(samples.length);
  let seed = 0x7a5c19e3;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  let lp = 0;
  for (let i = 0; i < samples.length; i++) {
    lp = lp + 0.06 * (nextRand() - lp);
    out[i] = Math.max(-0.98, Math.min(0.98, samples[i] + lp * level * 0.12));
  }
  return out;
}

/**
 * Stitches mono Float32 segments together with smooth equal-power crossfades (25ms)
 * and exact silent AudioBuffer gaps (450ms pause / 180ms speaker turn pause).
 */
function stitchMonoSegmentsWithCrossfade(
  items: Array<{ samples: Float32Array; crossfadeMs?: number }>,
  sampleRate: number,
): Float32Array {
  if (items.length === 0) return new Float32Array(Math.round(sampleRate * 0.2));
  if (items.length === 1) return items[0].samples;

  let totalLen = items[0].samples.length;
  for (let i = 1; i < items.length; i++) {
    const cfSamples = Math.min(
      Math.round((sampleRate * (items[i].crossfadeMs ?? 0)) / 1000),
      Math.floor(items[i - 1].samples.length / 3),
      Math.floor(items[i].samples.length / 3),
    );
    totalLen += items[i].samples.length - cfSamples;
  }

  const out = new Float32Array(Math.max(1, totalLen));
  out.set(items[0].samples, 0);
  let cursor = items[0].samples.length;

  for (let i = 1; i < items.length; i++) {
    const seg = items[i].samples;
    const cfSamples = Math.min(
      Math.round((sampleRate * (items[i].crossfadeMs ?? 0)) / 1000),
      Math.floor(cursor / 2),
      Math.floor(seg.length / 3),
    );
    if (cfSamples > 4) {
      const overlapStart = cursor - cfSamples;
      for (let k = 0; k < cfSamples; k++) {
        const p = k / (cfSamples - 1);
        const fadeOut = Math.cos(p * Math.PI * 0.5);
        const fadeIn = Math.sin(p * Math.PI * 0.5);
        out[overlapStart + k] = out[overlapStart + k] * fadeOut + seg[k] * fadeIn;
      }
      out.set(seg.subarray(cfSamples), cursor);
      cursor += seg.length - cfSamples;
    } else {
      out.set(seg, cursor);
      cursor += seg.length;
    }
  }
  return out.subarray(0, cursor);
}

/**
 * Parses raw script into clean speech tokens + real 450ms silence pauses + 220ms breaths +
 * speaker switches (`[female]`/`[male]`) + `*word*` dynamic emphasis spans (all tags stripped!).
 */
export function parseDialogueAndProsodyTokens(
  rawText: string,
  defaultSpeaker: 'male' | 'female',
  enableDialogueSplitting: boolean,
): ProsodyAudioToken[] {
  if (!rawText || !rawText.trim()) return [];
  const tokens: ProsodyAudioToken[] = [];
  let activeSpeaker: 'male' | 'female' = defaultSpeaker;

  // Strip pure stage-only lines (`**Visual:** ...`, `**SFX:** ...`) before prosody tokenization
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const filteredLines: string[] = [];
  for (const rawLine of lines) {
    const plainCheck = rawLine
      .replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=[\s).,!?]|$)/g, '$1$2')
      .replace(/[*`>#]/g, '')
      .trim();
    if (!plainCheck) continue;
    if (PURE_STAGE_LINE_RE.test(plainCheck)) continue;
    if (ASSISTANT_META_LINE_RE.test(plainCheck)) continue;
    filteredLines.push(rawLine.trim());
  }
  const sourceText = filteredLines.join('\n');

  // Tokenize speaker switches, pause/thoughtful/break tags, and *emphasis* spans
  const CONTROL_TOKEN_RE =
    /(\[\s*(?:female|male)\s*\]|\b(?:female|male|swara|madhur)\s*:|\[\s*(?:pause|thoughtful)\s*\]|<break\b[^>]*\/?>|\[?\s*_{0,2}\s*ssml[\s_-]*break(?:[\s_-]*\d+)?\s*_{0,2}\s*\]?|\*[^*\n]{1,48}\*)/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushCleanSpeech = (fragment: string, emphasized: boolean) => {
    const clean = sanitizeScriptForTts(fragment, { preserveSsmlBreaks: false });
    if (!clean) return;
    // Let neural TTS handle natural punctuation cadence (`।`, `,`, `?`, `!`, `—`) inside a single
    // continuous request per shot (up to ~380 chars) so prosody stays unbroken and HTTP calls stay 1:1 with shots.
    if (!emphasized && clean.length > 380) {
      const sentenceParts = clean
        .split(/(?<=[।?!.])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const emitClauses = (sentence: string) => {
        if (sentence.length > 380 && /[,;—–]/.test(sentence)) {
          const clauses = sentence
            .split(/(?<=[,;—–])\s+/)
            .map((c) => c.trim())
            .filter(Boolean);
          if (clauses.length > 1) {
            clauses.forEach((clause, cIdx) => {
              if (cIdx > 0) {
                tokens.push({ kind: 'pause', pauseMs: 165 });
              }
              tokens.push({
                kind: 'speech',
                text: clause,
                speaker: activeSpeaker,
                emphasized: false,
              });
            });
            return;
          }
        }
        tokens.push({
          kind: 'speech',
          text: sentence,
          speaker: activeSpeaker,
          emphasized: false,
        });
      };

      if (sentenceParts.length > 1) {
        sentenceParts.forEach((part, idx) => {
          if (idx > 0) {
            const prevEndsDramatic = /[?!]$/.test(sentenceParts[idx - 1]);
            tokens.push({ kind: 'breath', pauseMs: activeSpeaker === 'female' ? 200 : 170 });
            tokens.push({ kind: 'pause', pauseMs: prevEndsDramatic ? 310 : 250 });
          }
          emitClauses(part);
        });
        return;
      }
      if (sentenceParts.length === 1) {
        emitClauses(sentenceParts[0]);
        return;
      }
    }
    tokens.push({
      kind: 'speech',
      text: clean,
      speaker: activeSpeaker,
      emphasized,
    });
  };

  while ((match = CONTROL_TOKEN_RE.exec(sourceText)) !== null) {
    if (match.index > lastIndex) {
      pushCleanSpeech(sourceText.slice(lastIndex, match.index), false);
    }
    const rawTok = match[0];
    const lowerTok = rawTok.toLowerCase();

    if (/^\[\s*female\s*\]$|^(?:female|swara)\s*:$/.test(lowerTok)) {
      if (enableDialogueSplitting) {
        if (tokens.length > 0 && activeSpeaker !== 'female') {
          tokens.push({ kind: 'breath', pauseMs: 220 });
          tokens.push({ kind: 'pause', pauseMs: 180 });
        }
        activeSpeaker = 'female';
      }
    } else if (/^\[\s*male\s*\]$|^(?:male|madhur)\s*:$/.test(lowerTok)) {
      if (enableDialogueSplitting) {
        if (tokens.length > 0 && activeSpeaker !== 'male') {
          tokens.push({ kind: 'pause', pauseMs: 180 });
        }
        activeSpeaker = 'male';
      }
    } else if (/^\[\s*(?:pause|thoughtful)\s*\]$|^<break\b|ssml[\s_-]*break/i.test(lowerTok)) {
      if (tokens.length > 0) {
        // Subtle organic ~220ms micro-breath before pauses + exact 450ms silence gap
        if (/pause|thoughtful|break/i.test(lowerTok)) {
          tokens.push({ kind: 'breath', pauseMs: 220 });
        }
        tokens.push({ kind: 'pause', pauseMs: 450 });
      }
    } else if (rawTok.startsWith('*') && rawTok.endsWith('*') && rawTok.length > 2) {
      // Dynamic emphasis (*word*) -> +10% gain, -5% deliberate cadence, asterisks stripped
      pushCleanSpeech(rawTok.slice(1, -1), true);
    }

    lastIndex = CONTROL_TOKEN_RE.lastIndex;
  }

  if (lastIndex < sourceText.length) {
    pushCleanSpeech(sourceText.slice(lastIndex), false);
  }

  return tokens;
}

const MIN_VALID_TTS_BLOB_BYTES = 1024;
const MIN_VALID_TTS_DURATION_SEC = 0.3;
const MIN_VALID_TTS_RMS = 0.0005;

function computeAudioBufferRms(buf: AudioBuffer): number {
  const ch = buf.getChannelData(0);
  if (!ch || ch.length === 0) return 0;
  let sumSq = 0;
  const step = Math.max(1, Math.floor(ch.length / 8000));
  let count = 0;
  for (let i = 0; i < ch.length; i += step) {
    const s = ch[i];
    sumSq += s * s;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

function computeFloat32Rms(samples: Float32Array): number {
  if (!samples || samples.length === 0) return 0;
  let sumSq = 0;
  const step = Math.max(1, Math.floor(samples.length / 8000));
  let count = 0;
  for (let i = 0; i < samples.length; i += step) {
    const s = samples[i];
    sumSq += s * s;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

/**
 * Verifies that a returned audio blob is genuinely non-empty (> 1 KB), decodable,
 * longer than 0.3s, and contains non-silent speech energy before accepting or caching it.
 */
async function validateAndDecodeTtsBlob(
  blob: Blob | null | undefined,
  opts?: { minBytes?: number; minDurationSec?: number },
): Promise<{ audioBuffer: AudioBuffer; durationSec: number; rms: number } | null> {
  const minBytes = opts?.minBytes ?? MIN_VALID_TTS_BLOB_BYTES;
  const minDur = opts?.minDurationSec ?? MIN_VALID_TTS_DURATION_SEC;
  if (!blob || blob.size <= minBytes) return null;
  try {
    const decoded = await decodeAudioBlobToPlayableBuffer(blob);
    const buf = decoded.audioBuffer;
    const dur = buf?.duration ?? decoded.durationSec ?? 0;
    if (!buf || dur <= minDur) return null;
    const rms = computeAudioBufferRms(buf);
    if (!Number.isFinite(rms) || rms < MIN_VALID_TTS_RMS) return null;
    return { audioBuffer: buf, durationSec: dur, rms };
  } catch {
    return null;
  }
}

/**
 * Helper for bounded fetch timeouts combined with an optional caller AbortSignal,
 * ensuring hung Tier 1/2 TTS endpoints automatically fall through instead of stalling video render.
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  callerSignal?: AbortSignal,
): Promise<Response> {
  if (callerSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onCallerAbort = () => ctrl.abort();
  callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}

/**
 * Applies light, transparent studio mastering EQ & clean `-16 LUFS` loudness normalization inside OfflineAudioContext:
 * - Strictly natural `1.0x` playback speed (ZERO artificial pitch-shifting, ZERO slowdown/speedup!)
 * - `80Hz` High-Pass Filter (removes low-end rumble cleanly)
 * - Gentle `+1.5dB @ 220Hz` natural warmth
 * - Soft `-2.0dB @ 4.8kHz` de-essing (smooths harsh sibilance without dulling clarity)
 * - Clean `-16 LUFS` loudness normalization (NO heavy bass booming or over-compressed metallic filters)
 * NEVER returns silent zeros on decode failure — throws so the fallback chain advances!
 */
/**
 * Clean, deterministic offline Overlap-Add (Hann-windowed WSOLA-lite) mono time-scaler.
 * Adjusts tempo (`tempoRatio > 1` faster, `< 1` slower) without changing pitch.
 */
function timeScaleMonoOla(samples: Float32Array, tempoRatio: number): Float32Array {
  if (!Number.isFinite(tempoRatio) || Math.abs(tempoRatio - 1.0) < 0.015 || samples.length < 2048) {
    return samples;
  }
  const safeTempo = Math.max(0.65, Math.min(1.55, tempoRatio));
  const winSize = 1024;
  const synHop = 256;
  const anaHop = Math.max(64, Math.round(synHop * safeTempo));
  const outLen = Math.max(winSize, Math.round(samples.length / safeTempo));
  const out = new Float32Array(outLen);
  const weight = new Float32Array(outLen);

  // Precompute Hann window
  const hann = new Float32Array(winSize);
  for (let i = 0; i < winSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSize - 1)));
  }

  let anaPos = 0;
  let synPos = 0;
  while (anaPos + winSize < samples.length && synPos + winSize < outLen) {
    // High-resolution phase-coherent search (±48 samples) prevents glottal/syllable stutters on Hindi stops
    let bestOffset = 0;
    if (synPos > 0) {
      let bestScore = -Infinity;
      const searchMax = Math.min(48, samples.length - winSize - anaPos);
      const searchMin = Math.max(-48, -anaPos);
      for (let off = searchMin; off <= searchMax; off += 2) {
        let corr = 0;
        for (let k = 0; k < synHop; k += 2) {
          corr += out[synPos + k] * samples[anaPos + off + k];
        }
        if (corr > bestScore) {
          bestScore = corr;
          bestOffset = off;
        }
      }
    }
    const readStart = Math.max(0, Math.min(samples.length - winSize, anaPos + bestOffset));
    for (let i = 0; i < winSize; i++) {
      const w = hann[i];
      out[synPos + i] += samples[readStart + i] * w;
      weight[synPos + i] += w;
    }
    anaPos += anaHop;
    synPos += synHop;
  }

  for (let i = 0; i < outLen; i++) {
    if (weight[i] > 0.001) {
      out[i] /= weight[i];
    } else if (i > 0) {
      // Blend trailing samples gracefully instead of hard-dropping final syllable consonants
      const srcIdx = Math.min(samples.length - 1, Math.round((i / outLen) * (samples.length - 1)));
      const tailFade = Math.max(0, 1 - (i - Math.max(0, synPos)) / Math.max(1, outLen - synPos));
      out[i] = samples[srcIdx] * tailFade;
    }
  }
  return out;
}

async function masterVoiceAudioWithWarmthEq(
  inputBlob: Blob,
  opts: {
    gender?: 'male' | 'female';
    voiceProfile?: BlueprintVoiceProfile;
    voicePitch?: number;
    voiceRate?: number;
    nativeProsodyApplied?: boolean;
    gainBoost?: number;
    preDecodedBuffer?: AudioBuffer;
  } = {},
): Promise<{ samples: Float32Array; sampleRate: number }> {
  const targetRate = 24_000;
  let srcBuffer = opts.preDecodedBuffer;
  if (!srcBuffer) {
    const decoded = await decodeAudioBlobToPlayableBuffer(inputBlob);
    srcBuffer = decoded.audioBuffer ?? undefined;
  }
  if (!srcBuffer || srcBuffer.duration <= MIN_VALID_TTS_DURATION_SEC) {
    throw new Error('Decoded audio buffer is empty or shorter than 0.3s.');
  }

  const OfflineCtx =
    typeof window !== 'undefined'
      ? window.OfflineAudioContext ||
        (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext
      : undefined;

  const gainBoost = opts.gainBoost ?? 1.0;

  // Compute clean offline relative pitch & rate ratios when the upstream TTS tier
  // (e.g. Gemini Native Audio or fallback) did not natively apply SSML pitch/rate.
  // Baseline accounts for the neural voice already being inherently male (~0.92) or female (~1.16)
  // so standard characters sound 100% natural while elder/child/custom voicePitch clearly shifts timbre.
  const requestedPitch =
    typeof opts.voicePitch === 'number' && Number.isFinite(opts.voicePitch)
      ? clampNaturalVoicePitch(opts.voicePitch)
      : undefined;
  const requestedRate =
    typeof opts.voiceRate === 'number' && Number.isFinite(opts.voiceRate)
      ? clampNaturalVoiceRate(opts.voiceRate)
      : 1.0;
  const nativeGenderPitchBase = opts.gender === 'female' ? 1.16 : 0.92;
  const offlinePitchRatio =
    !opts.nativeProsodyApplied && requestedPitch !== undefined
      ? Math.max(0.76, Math.min(1.32, requestedPitch / nativeGenderPitchBase))
      : 1.0;
  const effectivePitchShift = Math.abs(offlinePitchRatio - 1.0) > 0.03 ? offlinePitchRatio : 1.0;
  const offlineRateRatio = !opts.nativeProsodyApplied ? requestedRate : 1.0;

  if (!OfflineCtx) {
    const mono = srcBuffer.getChannelData(0);
    const paced =
      Math.abs(offlineRateRatio - 1.0) > 0.02 ? timeScaleMonoOla(mono, offlineRateRatio) : mono;
    const leveled = normalizeRmsToMinus14Lufs(
      trimSilenceEdgesMono(paced, srcBuffer.sampleRate),
      gainBoost,
    );
    if (computeFloat32Rms(leveled) < MIN_VALID_TTS_RMS) {
      throw new Error('Mastered audio output is silent.');
    }
    return {
      samples: leveled,
      sampleRate: srcBuffer.sampleRate,
    };
  }

  try {
    const resampledDur = Math.max(0.15, srcBuffer.duration / effectivePitchShift);
    const outFrames = Math.max(1, Math.ceil(resampledDur * targetRate));
    const offline = new OfflineCtx(1, outFrames, targetRate);

    const src = offline.createBufferSource();
    src.buffer = srcBuffer;
    src.playbackRate.value = effectivePitchShift;
    if (src.detune) {
      src.detune.value = 0;
    }

    // Studio vocal mastering chain: clean 80Hz HPF + subtle profile-tailored vocal timbre EQ
    // + crisp clarity presence + gentle sibilance smoothing + soft transparent compression
    const hpf = offline.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = opts.voiceProfile === 'child_voice' ? 110 : 80;
    hpf.Q.value = 0.707;

    const prof = opts.voiceProfile;
    const warmthFreq =
      prof === 'male_elder'
        ? 175
        : prof === 'male_deep'
          ? 155
          : prof === 'male_youth'
            ? 200
            : prof === 'female_warm'
              ? 240
              : opts.gender === 'female'
                ? 230
                : 190;
    const warmthGain =
      prof === 'male_elder'
        ? 2.2
        : prof === 'male_deep'
          ? 1.9
          : prof === 'male_youth'
            ? -0.9
            : prof === 'female_warm'
              ? 1.8
              : prof === 'female_bright'
                ? -0.6
                : prof === 'child_voice'
                  ? -1.2
                  : 1.4;

    const warmthEq = offline.createBiquadFilter();
    warmthEq.type = 'peaking';
    warmthEq.frequency.value = warmthFreq;
    warmthEq.Q.value = 0.9;
    warmthEq.gain.value = warmthGain;

    const clarityFreq =
      prof === 'male_elder'
        ? 2450
        : prof === 'male_youth'
          ? 3100
          : prof === 'female_bright'
            ? 3300
            : prof === 'child_voice'
              ? 3500
              : 2850;
    const clarityGain =
      prof === 'male_elder'
        ? 0.4
        : prof === 'male_youth'
          ? 2.2
          : prof === 'female_bright'
            ? 2.2
            : prof === 'child_voice'
              ? 2.4
              : 1.0;

    const clarityEq = offline.createBiquadFilter();
    clarityEq.type = 'peaking';
    clarityEq.frequency.value = clarityFreq;
    clarityEq.Q.value = 1.1;
    clarityEq.gain.value = clarityGain;

    const deEssEq = offline.createBiquadFilter();
    deEssEq.type = 'peaking';
    deEssEq.frequency.value = 5200;
    deEssEq.Q.value = 2.0;
    deEssEq.gain.value = -1.6;

    const compressor = offline.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 18;
    compressor.ratio.value = 2.2;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.16;

    src.connect(hpf);
    hpf.connect(warmthEq);
    warmthEq.connect(clarityEq);
    clarityEq.connect(deEssEq);
    deEssEq.connect(compressor);
    compressor.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    const rawRendered = rendered.getChannelData(0);
    // Decouple tempo from pitch shift via clean OLA time-scaling so voiceRate & voicePitch are independent
    const compensatedTempo = offlineRateRatio / effectivePitchShift;
    const tempoAdjusted =
      Math.abs(compensatedTempo - 1.0) > 0.02
        ? timeScaleMonoOla(rawRendered, compensatedTempo)
        : rawRendered;
    const trimmed = trimSilenceEdgesMono(tempoAdjusted, targetRate);
    const leveled = normalizeRmsToMinus14Lufs(trimmed, gainBoost);
    if (computeFloat32Rms(leveled) < MIN_VALID_TTS_RMS) {
      throw new Error('OfflineAudioContext studio EQ output was silent.');
    }
    return { samples: leveled, sampleRate: targetRate };
  } catch {
    const mono = srcBuffer.getChannelData(0);
    const leveled = normalizeRmsToMinus14Lufs(
      trimSilenceEdgesMono(mono, srcBuffer.sampleRate),
      gainBoost,
    );
    if (computeFloat32Rms(leveled) < MIN_VALID_TTS_RMS) {
      throw new Error('Fallback audio mastering output was silent.');
    }
    return {
      samples: leveled,
      sampleRate: srcBuffer.sampleRate,
    };
  }
}

const FEMALE_VOICE_EXCLUDE_RE = /\b(female|swara|neerja|kalpana|lekha|heera|aditi|raveena|priya|ananya|kavya)\b/i;
const MALE_VOICE_STRICT_RE = /\b(madhur|rehaan|aarav|hemant|ravi|prabhat|rishi|male)\b/i;

export interface BrowserHindiVoiceSelectionResult {
  voice: SpeechSynthesisVoice | null;
  usedMaleToFemaleFallback: boolean;
  warning?: string;
}

/**
 * Pure helper that strictly prefers genuine male Hindi/Indian voices when `preferredGender === 'male'`
 * before falling back to a female/neutral Hindi voice, returning structured fallback diagnostics.
 */
export function selectBrowserHindiVoiceWithFallback(
  voices: readonly SpeechSynthesisVoice[],
  preferredGender?: 'male' | 'female',
): BrowserHindiVoiceSelectionResult {
  if (!voices || voices.length === 0) {
    return { voice: null, usedMaleToFemaleFallback: false };
  }

  const hindiVoices = voices.filter(
    (v) => /^hi(-|_|$)/i.test(v.lang) || /hindi|हिन्दी|madhur|swara|hemant|kalpana|lekha/i.test(v.name),
  );
  const pickFemaleVoice = (): SpeechSynthesisVoice | null =>
    voices.find((v) => /google\s*(हिन्दी|hindi)/i.test(v.name)) ||
    voices.find((v) => /microsoft\s*swara|swara.*natural|swara.*neural/i.test(v.name)) ||
    voices.find((v) => /\bswara\b/i.test(v.name)) ||
    voices.find((v) => /\bneerja\b/i.test(v.name)) ||
    hindiVoices.find((v) => FEMALE_VOICE_EXCLUDE_RE.test(v.name)) ||
    voices.find((v) => /^(hi|en-in)/i.test(v.lang) && FEMALE_VOICE_EXCLUDE_RE.test(v.name)) ||
    hindiVoices[0] ||
    null;

  if (preferredGender === 'female') {
    return {
      voice: pickFemaleVoice(),
      usedMaleToFemaleFallback: false,
    };
  }

  if (preferredGender === 'male') {
    const isGenuineMaleVoice = (v: SpeechSynthesisVoice): boolean =>
      MALE_VOICE_STRICT_RE.test(v.name) && !FEMALE_VOICE_EXCLUDE_RE.test(v.name);

    const strictMaleVoice =
      hindiVoices.find(
        (v) =>
          /microsoft\s*(madhur|hemant|prabhat|ravi)|madhur.*neural|madhur.*natural/i.test(v.name) &&
          !FEMALE_VOICE_EXCLUDE_RE.test(v.name),
      ) ||
      hindiVoices.find(isGenuineMaleVoice) ||
      voices.find(
        (v) =>
          /\b(madhur|rehaan|aarav|hemant|ravi|prabhat|rishi)\b/i.test(v.name) &&
          !FEMALE_VOICE_EXCLUDE_RE.test(v.name),
      ) ||
      voices.find((v) => /^(hi|en-in)/i.test(v.lang) && isGenuineMaleVoice(v)) ||
      null;

    if (strictMaleVoice) {
      return {
        voice: strictMaleVoice,
        usedMaleToFemaleFallback: false,
      };
    }

    const femaleFallback = pickFemaleVoice();
    if (femaleFallback) {
      return {
        voice: femaleFallback,
        usedMaleToFemaleFallback: true,
        warning: `[OmniFlow TTS] Male→Female fallback: No genuine male Hindi/Indian voice available; falling back to "${femaleFallback.name}".`,
      };
    }
    return {
      voice: null,
      usedMaleToFemaleFallback: false,
    };
  }

  return {
    voice:
      hindiVoices.find((v) => /microsoft\s*(swara|madhur)|google\s*(हिन्दी|hindi)/i.test(v.name)) ||
      hindiVoices[0] ||
      null,
    usedMaleToFemaleFallback: false,
  };
}

/**
 * Finds the highest-quality Indian Female Neural voice available in the browser
 * (`Google हिन्दी` -> `Microsoft Swara` -> `Neerja` -> other Indian female voices).
 */
export function findBestBrowserIndianFemaleVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  return (
    voices.find((v) => /google\s*(हिन्दी|hindi)/i.test(v.name)) ||
    voices.find((v) => /microsoft\s*swara|swara.*natural|swara.*neural/i.test(v.name)) ||
    voices.find((v) => /\bswara\b/i.test(v.name)) ||
    voices.find((v) => /\bneerja\b/i.test(v.name)) ||
    voices.find(
      (v) =>
        /^(hi|en-in)/i.test(v.lang) &&
        /\b(female|kalpana|lekha|heera|aditi|raveena|priya|kavya)\b/i.test(v.name),
    ) ||
    voices.find((v) => /^hi(-|_|$)/i.test(v.lang) && !/\b(male|madhur|hemant|ravi)\b/i.test(v.name)) ||
    null
  );
}

/**
 * Finds the best available browser `speechSynthesis` Hindi voice (`hi-IN` / Google हिन्दी /
 * Microsoft Madhur / Microsoft Swara / Hemant / Lekha) for the requested gender.
 * Strictly checks all male voices before falling back to female and logs a clear fallback warning.
 */
export function findBestBrowserHindiVoice(
  preferredGender?: 'male' | 'female',
  voicesOverride?: readonly SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  const voices =
    voicesOverride ??
    (typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis.getVoices()
      : []);
  if (!voices || voices.length === 0) return null;

  const selection = selectBrowserHindiVoiceWithFallback(voices, preferredGender);
  if (selection.usedMaleToFemaleFallback && selection.warning) {
    console.warn(selection.warning);
  }
  return selection.voice;
}

/**
 * Resolves the prioritized Hindi voice tier order based on `Offline / Local-Only Mode`:
 * - When Offline / Local-Only Mode is OFF: prefers real neural Hindi voices (`hi-IN-MadhurNeural` /
 *   `hi-IN-SwaraNeural`), then Gemini / free neural Hindi TTS and browser `speechSynthesis` Hindi voices,
 *   before falling back to softened local synthesis.
 * - When Offline / Local-Only Mode is ON: skips cloud neural endpoints and uses browser/local synthesis directly.
 */
export function resolvePreferredHindiVoiceOrder(params: {
  gender: 'male' | 'female';
  offlineLocalOnly?: boolean;
  hasUserGeminiKey?: boolean;
  hasBrowserHindiVoice?: boolean;
}): {
  neuralEdgeVoice: 'hi-IN-MadhurNeural' | 'hi-IN-SwaraNeural';
  tiers: Array<'edge_neural_hindi' | 'gemini_native' | 'free_neural_hindi' | 'browser_hindi' | 'offline_soft_local'>;
} {
  const neuralEdgeVoice = params.gender === 'female' ? 'hi-IN-SwaraNeural' : 'hi-IN-MadhurNeural';
  const offline = params.offlineLocalOnly ?? loadOfflineLocalOnlyMode();
  if (offline) {
    return {
      neuralEdgeVoice,
      tiers: params.hasBrowserHindiVoice
        ? ['browser_hindi', 'offline_soft_local']
        : ['offline_soft_local'],
    };
  }
  const tiers: Array<
    'edge_neural_hindi' | 'gemini_native' | 'free_neural_hindi' | 'browser_hindi' | 'offline_soft_local'
  > = params.hasUserGeminiKey
    ? ['gemini_native', 'edge_neural_hindi', 'free_neural_hindi']
    : ['edge_neural_hindi', 'gemini_native', 'free_neural_hindi'];
  if (params.hasBrowserHindiVoice) {
    tiers.push('browser_hindi');
  }
  tiers.push('offline_soft_local');
  return { neuralEdgeVoice, tiers };
}

export const TTS_ENDPOINT_404_CODE = 'TTS_ENDPOINT_404';

export function isTtsEndpoint404Error(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object' && 'code' in err && (err as { code?: unknown }).code === TTS_ENDPOINT_404_CODE) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes(TTS_ENDPOINT_404_CODE) || /\bTTS\b.*\b404\b|\b404\b.*(?:endpoint|TTS|not found)/i.test(msg);
}

interface TtsTierCircuitBreaker {
  geminiUserFailed?: boolean;
  geminiServerFailed?: boolean;
  edgeNeuralFailed?: boolean;
  freeNeural404?: boolean;
}

/**
 * Synthesizes a single clean speech fragment for an explicit gender ('male' or 'female')
 * with strict non-empty verification (> 1 KB, > 0.3s duration, non-zero RMS) on EVERY tier:
 * - Prefers genuine neural Hindi voices (`hi-IN-SwaraNeural` / `hi-IN-MadhurNeural`) immediately
 *   when Offline / Local-Only Mode is OFF and no custom user Gemini key is configured, avoiding
 *   unnecessary timeouts before reaching neural Hindi audio.
 */
export function resolveRegionalEdgeVoice(
  lang: 'hi' | 'en' | 'mr' | 'gu' | 'bn',
  gender: 'male' | 'female',
  fallbackMaleHi = 'hi-IN-MadhurNeural',
): string {
  if (lang === 'en') {
    return gender === 'female' ? 'en-IN-NeerjaNeural' : 'en-IN-PrabhatNeural';
  }
  if (lang === 'gu') {
    return gender === 'female' ? 'gu-IN-DhwaniNeural' : 'gu-IN-NiranjanNeural';
  }
  if (lang === 'bn') {
    return gender === 'female' ? 'bn-IN-TanishaaNeural' : 'bn-IN-BashkarNeural';
  }
  if (lang === 'mr') {
    return gender === 'female' ? 'mr-IN-AarohiNeural' : 'mr-IN-ManoharNeural';
  }
  return gender === 'female' ? 'hi-IN-SwaraNeural' : fallbackMaleHi;
}

export function extractDistinctShotNarration(
  rawNarration: string,
  turns: Array<{ text: string }>,
): string | null {
  const cleanNarr = sanitizeScriptForTts(rawNarration || '', { preserveSsmlBreaks: false })
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanNarr || turns.length === 0) return null;
  const normCmp = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const nCmp = normCmp(cleanNarr);
  if (!nCmp) return null;
  const joinedTurns = turns
    .map((t) => sanitizeScriptForTts(t.text || '', { preserveSsmlBreaks: false }))
    .filter(Boolean)
    .join(' ');
  const tCmp = normCmp(joinedTurns);
  if (!tCmp || nCmp === tCmp) return null;
  if (turns.length === 1 && nCmp === normCmp(turns[0].text || '')) return null;
  if (tCmp.startsWith(nCmp) && nCmp.length >= Math.min(20, tCmp.length * 0.6)) return null;
  return cleanNarr;
}

export function detectLanguageFromScriptAndHint(
  text: string,
  languageHint?: string,
  defaultLang: 'hi' | 'en' | 'mr' | 'gu' | 'bn' = 'hi',
): 'hi' | 'en' | 'mr' | 'gu' | 'bn' {
  const rawLangNorm = String(languageHint || '').trim().toLowerCase();
  const explicitLang: 'hi' | 'en' | 'mr' | 'gu' | 'bn' | undefined = rawLangNorm.startsWith('en')
    ? 'en'
    : rawLangNorm.startsWith('mr')
      ? 'mr'
      : rawLangNorm.startsWith('gu')
        ? 'gu'
        : rawLangNorm.startsWith('bn')
          ? 'bn'
          : rawLangNorm.startsWith('hi')
            ? 'hi'
            : undefined;
  const hasGujarati = /[\u0A80-\u0AFF]/.test(text);
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (explicitLang) {
    if (explicitLang === 'hi') {
      if (hasGujarati) return 'gu';
      if (hasBengali) return 'bn';
      if (
        !hasDevanagari &&
        !/\b(kya|aap|aapka|hai|hain|nahi|karo|paisa|kundli|shani|mangal|guru|kaise|kyun)\b/i.test(text)
      ) {
        return 'en';
      }
    }
    return explicitLang;
  }
  if (hasGujarati) return 'gu';
  if (hasBengali) return 'bn';
  if (
    defaultLang === 'hi' &&
    !hasDevanagari &&
    !/\b(kya|aap|aapka|hai|hain|nahi|karo|paisa|kundli|shani|mangal|guru|kaise|kyun)\b/i.test(text)
  ) {
    return 'en';
  }
  return defaultLang;
}

let lastMaleFallbackWarnAt = 0;
let lastMaleFallbackWarnMsg = '';
function warnMaleFallbackOnce(message: string): void {
  const now = Date.now();
  if (message === lastMaleFallbackWarnMsg && now - lastMaleFallbackWarnAt < 60_000) {
    return;
  }
  lastMaleFallbackWarnMsg = message;
  lastMaleFallbackWarnAt = now;
  console.warn(message);
}

const MAX_EDGE_NEURAL_CACHE_ENTRIES = 48;
const edgeNeuralBlobCache = new Map<string, { blob: Blob; voiceUsed: string }>();
const edgeNeuralInFlight = new Map<string, Promise<{ blob: Blob; voiceUsed: string } | null>>();

function getCachedEdgeNeuralBlob(key: string): { blob: Blob; voiceUsed: string } | null {
  const hit = edgeNeuralBlobCache.get(key);
  if (!hit) return null;
  edgeNeuralBlobCache.delete(key);
  edgeNeuralBlobCache.set(key, hit);
  return hit;
}

function setCachedEdgeNeuralBlob(key: string, val: { blob: Blob; voiceUsed: string }): void {
  if (edgeNeuralBlobCache.has(key)) edgeNeuralBlobCache.delete(key);
  edgeNeuralBlobCache.set(key, val);
  if (edgeNeuralBlobCache.size > MAX_EDGE_NEURAL_CACHE_ENTRIES) {
    const oldest = edgeNeuralBlobCache.keys().next().value;
    if (oldest !== undefined) edgeNeuralBlobCache.delete(oldest);
  }
}

async function synthesizeGenuineGenderSpeechBlob(params: {
  cleanText: string;
  gender: 'male' | 'female';
  lang: 'hi' | 'en' | 'mr' | 'gu' | 'bn';
  edgeVoice?: string;
  preferredGeminiVoices?: GeminiVoiceName[];
  pitchHz?: number;
  ratePercent?: number;
  stylePromptOverride?: string;
  apiKeys?: ApiKeyEntry[];
  signal?: AbortSignal;
  breaker?: TtsTierCircuitBreaker;
}): Promise<{
  blob: Blob;
  audioBuffer: AudioBuffer;
  providerTag: string;
}> {
  const {
    cleanText,
    gender,
    lang,
    edgeVoice,
    preferredGeminiVoices,
    pitchHz = 0,
    ratePercent = 0,
    stylePromptOverride,
    apiKeys = [],
    signal,
    breaker,
  } = params;
  // Clamp neural pitch & rate to wide expressive multi-character bounds (-28..+28 Hz, -20..+25 %)
  const safePitchHz = Math.max(-28, Math.min(28, Math.round(Number.isFinite(pitchHz) ? pitchHz : 0)));
  const safeRatePercent = Math.max(-20, Math.min(25, Math.round(Number.isFinite(ratePercent) ? ratePercent : 0)));
  const resolvedEdgeVoice =
    edgeVoice || resolveRegionalEdgeVoice(lang, gender);

  const activeGeminiKeys = getActiveGeminiKeys(apiKeys);

  const tryEdgeNeuralHindi = async (): Promise<{
    blob: Blob;
    audioBuffer: AudioBuffer;
    providerTag: string;
  } | null> => {
    if (breaker?.edgeNeuralFailed) return null;
    const clippedText = cleanText.slice(0, 4400);
    const cacheKey = `${resolvedEdgeVoice}|${lang}|${gender}|${safeRatePercent}|${safePitchHz}|${clippedText}`;
    const makeResult = (entry: { blob: Blob; voiceUsed: string }, audioBuffer: AudioBuffer) => ({
      blob: entry.blob,
      audioBuffer,
      providerTag:
        gender === 'female'
          ? `Microsoft SwaraNeural (${entry.voiceUsed})`
          : `Microsoft MadhurNeural (${entry.voiceUsed})`,
    });

    const cached = getCachedEdgeNeuralBlob(cacheKey);
    if (cached) {
      const valid = await validateAndDecodeTtsBlob(cached.blob);
      if (valid) return makeResult(cached, valid.audioBuffer);
      edgeNeuralBlobCache.delete(cacheKey);
    }

    let edgeOk = false;
    try {
      let pending = edgeNeuralInFlight.get(cacheKey);
      if (!pending) {
        pending = (async () => {
          const resp = await fetchWithTimeout(
            '/api/tts/edge-neural',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: clippedText,
                lang,
                voice: resolvedEdgeVoice,
                gender,
                ratePercent: safeRatePercent,
                pitchHz: safePitchHz,
              }),
            },
            7500,
            signal,
          );
          if (resp.status === 404 && breaker) {
            breaker.edgeNeuralFailed = true;
            breaker.geminiServerFailed = true;
            breaker.freeNeural404 = true;
            return null;
          }
          if (resp.ok) {
            const audioBlob = await resp.blob();
            const voiceUsed = resp.headers.get('X-TTS-Voice') || resolvedEdgeVoice;
            const entry = { blob: audioBlob, voiceUsed };
            setCachedEdgeNeuralBlob(cacheKey, entry);
            return entry;
          }
          return null;
        })().finally(() => {
          edgeNeuralInFlight.delete(cacheKey);
        });
        edgeNeuralInFlight.set(cacheKey, pending);
      }

      const fetched = await pending;
      if (fetched) {
        const valid = await validateAndDecodeTtsBlob(fetched.blob);
        if (valid) {
          edgeOk = true;
          return makeResult(fetched, valid.audioBuffer);
        }
        edgeNeuralBlobCache.delete(cacheKey);
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
    if (!edgeOk && breaker) {
      breaker.edgeNeuralFailed = true;
    }
    return null;
  };

  // ==================== FEMALE (SWARA) GENUINE NEURAL PRIORITY CHAIN ====================
  if (gender === 'female') {
    const femVoiceCandidates: GeminiVoiceName[] =
      preferredGeminiVoices && preferredGeminiVoices.length > 0
        ? preferredGeminiVoices
        : ['Aoede', 'Kore'];
    const femStylePrompt = stylePromptOverride || FEMALE_SWARA_SYSTEM_INSTRUCTION;

    // Priority 1a: User's Active Gemini API Key -> Gemini Native Audio
    if (activeGeminiKeys.length > 0 && !breaker?.geminiUserFailed) {
      let userGeminiSucceeded = false;
      for (const gVoice of femVoiceCandidates) {
        for (const modelCandidate of GEMINI_TTS_MODEL_CANDIDATES) {
          for (const keyEntry of activeGeminiKeys) {
            try {
              const gemRes = await callSingleGeminiTtsEndpoint(
                keyEntry,
                modelCandidate,
                cleanText,
                gVoice,
                femStylePrompt,
                signal,
              );
              const valid = await validateAndDecodeTtsBlob(gemRes.blob);
              if (valid) {
                userGeminiSucceeded = true;
                return {
                  blob: gemRes.blob,
                  audioBuffer: valid.audioBuffer,
                  providerTag: `Gemini Native Audio (${gVoice})`,
                };
              }
            } catch (err) {
              if (signal?.aborted) throw err;
            }
          }
        }
      }
      if (!userGeminiSucceeded && breaker) {
        breaker.geminiUserFailed = true;
      }
    }

    // Priority 1b (Free Neural First): Real Microsoft Edge Neural `hi-IN-SwaraNeural` at natural human cadence
    const edgeFemResult = await tryEdgeNeuralHindi();
    if (edgeFemResult) return edgeFemResult;

    // Priority 2: Server-side Gemini Native Audio
    if (!breaker?.geminiServerFailed) {
      let serverGeminiSucceeded = false;
      for (const femVoice of femVoiceCandidates) {
        try {
          const resp = await fetchWithTimeout(
            '/api/tts/gemini',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: cleanText.slice(0, 4400),
                voiceName: femVoice,
                stylePrompt: femStylePrompt,
              }),
            },
            15000,
            signal,
          );
          if (resp.ok) {
            const audioBlob = await resp.blob();
            const valid = await validateAndDecodeTtsBlob(audioBlob);
            if (valid) {
              serverGeminiSucceeded = true;
              return {
                blob: audioBlob,
                audioBuffer: valid.audioBuffer,
                providerTag: `Gemini Native Audio (${femVoice})`,
              };
            }
          }
        } catch (err) {
          if (signal?.aborted) throw err;
        }
      }
      if (!serverGeminiSucceeded && breaker) {
        breaker.geminiServerFailed = true;
      }
    }

    // Priority 3: Natural Indian Hindi TTS (tl=hi) with clean studio EQ
    if (!breaker?.freeNeural404) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetchWithTimeout(
            '/api/tts/free-neural',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: cleanText.slice(0, 4400),
                lang,
                voice: resolvedEdgeVoice,
                gender: 'female',
                ratePercent: safeRatePercent,
                pitchHz: safePitchHz,
                directGoogleFallback: true,
              }),
            },
            18000,
            signal,
          );
          if (resp.status === 404) {
            if (breaker) breaker.freeNeural404 = true;
            break;
          }
          if (resp.ok) {
            const audioBlob = await resp.blob();
            const valid = await validateAndDecodeTtsBlob(audioBlob);
            if (valid) {
              return {
                blob: audioBlob,
                audioBuffer: valid.audioBuffer,
                providerTag: 'Natural Hindi TTS (1.0x · Clean Studio EQ)',
              };
            }
          }
        } catch (err) {
          if (signal?.aborted) throw err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    }

    const browserIndianFemale = findBestBrowserHindiVoice('female') || findBestBrowserIndianFemaleVoice();
    if (breaker?.freeNeural404) {
      const err404 = new Error(
        `[${TTS_ENDPOINT_404_CODE}] Server TTS endpoint returned HTTP 404 (not deployed on this host). Upload an audio file or continue in Offline / Silent Mode.`,
      ) as Error & { code?: string };
      err404.code = TTS_ENDPOINT_404_CODE;
      throw err404;
    }
    throw new Error(
      browserIndianFemale
        ? `Server Female TTS unreachable; browser Hindi voice "${browserIndianFemale.name}" available for live playback.`
        : 'Female voice (Swara / Aoede / Hindi TTS) failed to synthesize valid non-empty audio. Please retry.',
    );
  }

  // ==================== MALE (MADHUR) GENUINE NEURAL PRIORITY CHAIN ====================
  const maleVoiceCandidates: GeminiVoiceName[] =
    preferredGeminiVoices && preferredGeminiVoices.length > 0
      ? preferredGeminiVoices
      : ['Charon', 'Orus'];
  const maleStylePrompt = stylePromptOverride || MALE_MADHUR_SYSTEM_INSTRUCTION;

  // Priority 1a: User's Active Gemini API Keys -> Gemini Native Audio
  if (activeGeminiKeys.length > 0 && !breaker?.geminiUserFailed) {
    let maleUserOk = false;
    for (const gVoice of maleVoiceCandidates) {
      for (const modelCandidate of GEMINI_TTS_MODEL_CANDIDATES) {
        for (const keyEntry of activeGeminiKeys) {
          try {
            const gemRes = await callSingleGeminiTtsEndpoint(
              keyEntry,
              modelCandidate,
              cleanText,
              gVoice,
              maleStylePrompt,
              signal,
            );
            const valid = await validateAndDecodeTtsBlob(gemRes.blob);
            if (valid) {
              maleUserOk = true;
              return {
                blob: gemRes.blob,
                audioBuffer: valid.audioBuffer,
                providerTag: `Gemini Native Audio (${gVoice})`,
              };
            }
          } catch (err) {
            if (signal?.aborted) throw err;
          }
        }
      }
    }
    if (!maleUserOk && breaker) breaker.geminiUserFailed = true;
  }

  // Priority 1b (Free Neural First): Real Microsoft Edge Neural `hi-IN-MadhurNeural` at natural human cadence
  const edgeMaleResult = await tryEdgeNeuralHindi();
  if (edgeMaleResult) return edgeMaleResult;

  // Priority 2: Server-side Gemini Native Audio
  if (!breaker?.geminiServerFailed) {
    let serverMaleOk = false;
    for (const maleVoice of maleVoiceCandidates) {
      try {
        const resp = await fetchWithTimeout(
          '/api/tts/gemini',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: cleanText.slice(0, 4400),
              voiceName: maleVoice,
              stylePrompt: maleStylePrompt,
            }),
          },
          15000,
          signal,
        );
        if (resp.ok) {
          const audioBlob = await resp.blob();
          const valid = await validateAndDecodeTtsBlob(audioBlob);
          if (valid) {
            serverMaleOk = true;
            return {
              blob: audioBlob,
              audioBuffer: valid.audioBuffer,
              providerTag: `Gemini Native Audio (${maleVoice})`,
            };
          }
        }
      } catch (err) {
        if (signal?.aborted) throw err;
      }
    }
    if (!serverMaleOk && breaker) breaker.geminiServerFailed = true;
  }

  // Priority 3: Natural Indian Hindi TTS (tl=hi) with clean studio EQ
  if (!breaker?.freeNeural404) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await fetchWithTimeout(
          '/api/tts/free-neural',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: cleanText.slice(0, 4400),
              lang,
              voice: resolvedEdgeVoice,
              gender: 'male',
              ratePercent: safeRatePercent,
              pitchHz: safePitchHz,
              directGoogleFallback: true,
            }),
          },
          18000,
          signal,
        );
        if (resp.status === 404) {
          if (breaker) breaker.freeNeural404 = true;
          break;
        }
        if (resp.ok) {
          const audioBlob = await resp.blob();
          const valid = await validateAndDecodeTtsBlob(audioBlob);
          if (valid) {
            const providerHdr = resp.headers?.get('X-TTS-Provider') || '';
            if (providerHdr !== 'edge-neural-hindi') {
              warnMaleFallbackOnce(
                `[OmniFlow TTS] Male→Female fallback: Male neural voices (${maleVoiceCandidates.join(', ')} & ${resolvedEdgeVoice}) unavailable; using natural Hindi TTS (${providerHdr || 'Google hi-IN'}).`,
              );
            }
            return {
              blob: audioBlob,
              audioBuffer: valid.audioBuffer,
              providerTag: 'Natural Hindi TTS (1.0x · Clean Studio EQ)',
            };
          }
        }
      } catch (err) {
        if (signal?.aborted) throw err;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }

  const browserHindiMale = findBestBrowserHindiVoice('male');
  if (breaker?.freeNeural404) {
    const err404 = new Error(
      `[${TTS_ENDPOINT_404_CODE}] Server TTS endpoint returned HTTP 404 (not deployed on this host). Upload an audio file or continue in Offline / Silent Mode.`,
    ) as Error & { code?: string };
    err404.code = TTS_ENDPOINT_404_CODE;
    throw err404;
  }
  throw new Error(
    browserHindiMale
      ? `Server Male TTS unreachable; browser Hindi voice "${browserHindiMale.name}" available for live playback.`
      : 'Male voice (MadhurNeural / Charon / Orus / Hindi TTS) failed to synthesize valid non-empty audio. Please retry.',
  );
}

/**
 * Direct full-text Priority-3 natural fallback for Female (`Swara`) at strictly 1.0x speed + clean studio EQ.
 */
export async function synthesizeDirectFemaleFallbackWithWarmthEq(params: {
  text: string;
  shotTexts?: string[];
  signal?: AbortSignal;
  preferredLang?: 'hi' | 'en' | 'mr' | 'gu' | 'bn';
}): Promise<FreeHindiVoiceResult> {
  const cleanFull = sanitizeScriptForTts(params.text, { preserveSsmlBreaks: false });
  if (!cleanFull) {
    throw new Error('Narration text is empty after cleanup.');
  }
  const hasDevanagari = /[\u0900-\u097F]/.test(cleanFull);
  const lang: 'hi' | 'en' | 'mr' | 'gu' | 'bn' =
    params.preferredLang || (hasDevanagari ? 'hi' : 'en');
  const voiceByLang: Record<'hi' | 'en' | 'mr' | 'gu' | 'bn', string> = {
    hi: 'hi-IN-SwaraNeural',
    en: 'en-IN-NeerjaNeural',
    mr: 'mr-IN-AarohiNeural',
    gu: 'gu-IN-DhwaniNeural',
    bn: 'bn-IN-TanishaaNeural',
  };

  const resp = await fetchWithTimeout(
    '/api/tts/free-neural',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleanFull.slice(0, 4400),
        lang,
        voice: voiceByLang[lang],
        gender: 'female',
        ratePercent: 0,
        pitchHz: 0,
        directGoogleFallback: true,
      }),
    },
    25000,
    params.signal,
  );
  if (!resp.ok) {
    if (resp.status === 404) {
      const err404 = new Error(
        `[${TTS_ENDPOINT_404_CODE}] Direct female fallback returned HTTP 404. Upload audio or continue in Offline / Silent Mode.`,
      ) as Error & { code?: string };
      err404.code = TTS_ENDPOINT_404_CODE;
      throw err404;
    }
    throw new Error(`Direct female fallback failed (${resp.status}).`);
  }
  const rawBlob = await resp.blob();
  const valid = await validateAndDecodeTtsBlob(rawBlob);
  if (!valid) {
    throw new Error('Direct female fallback returned empty or silent audio.');
  }

  const targetRate = 24_000;
  const mastered = await masterVoiceAudioWithWarmthEq(rawBlob, {
    gender: 'female',
    gainBoost: 1.0,
    preDecodedBuffer: valid.audioBuffer,
  });
  const withRoomTone = applySubtleStudioRoomAmbience(mastered.samples, 0.02);
  const finalWavBlob = encodeFloat32MonoToWavBlob(withRoomTone, mastered.sampleRate || targetRate);
  const finalValid = await validateAndDecodeTtsBlob(finalWavBlob);
  if (!finalValid) {
    throw new Error('Mastered direct female fallback audio was empty.');
  }

  const weights = (params.shotTexts || []).map((s) => {
    const cleaned = sanitizeScriptForTts(s, { preserveSsmlBreaks: false });
    return Math.max(1, cleaned.split(/\s+/).filter(Boolean).length);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const shotAudioDurationsSec =
    weights.length > 0
      ? weights.map((w) => Number(((w / totalWeight) * finalValid.durationSec).toFixed(3)))
      : [];

  return {
    blob: finalWavBlob,
    mimeType: 'audio/wav',
    extension: 'wav',
    tierUsed: 'free_hindi_neural',
    providerLabel: 'Natural Hindi TTS (Swara · 1.0x Studio EQ)',
    voiceLabel: 'Female (Swara)',
    fromCache: false,
    audioBuffer: finalValid.audioBuffer,
    durationSec: Number(finalValid.durationSec.toFixed(3)),
    shotAudioDurationsSec,
  };
}

/**
 * Direct full-text Priority-3 natural fallback for Male (`Madhur`) at strictly 1.0x speed + clean studio EQ
 * (ZERO artificial pitch-shifting or heavy bass booming).
 */
export async function synthesizeDirectMaleFallbackWithPitchAndWarmthEq(params: {
  text: string;
  shotTexts?: string[];
  signal?: AbortSignal;
  preferredLang?: 'hi' | 'en' | 'mr' | 'gu' | 'bn';
}): Promise<FreeHindiVoiceResult> {
  const cleanFull = sanitizeScriptForTts(params.text, { preserveSsmlBreaks: false });
  if (!cleanFull) {
    throw new Error('Narration text is empty after cleanup.');
  }
  const hasDevanagari = /[\u0900-\u097F]/.test(cleanFull);
  const lang: 'hi' | 'en' | 'mr' | 'gu' | 'bn' =
    params.preferredLang || (hasDevanagari ? 'hi' : 'en');
  const voiceByLang: Record<'hi' | 'en' | 'mr' | 'gu' | 'bn', string> = {
    hi: 'hi-IN-MadhurNeural',
    en: 'en-IN-PrabhatNeural',
    mr: 'mr-IN-ManoharNeural',
    gu: 'gu-IN-NiranjanNeural',
    bn: 'bn-IN-BashkarNeural',
  };

  const resp = await fetchWithTimeout(
    '/api/tts/free-neural',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleanFull.slice(0, 4400),
        lang,
        voice: voiceByLang[lang],
        gender: 'male',
        ratePercent: 0,
        pitchHz: 0,
        directGoogleFallback: true,
      }),
    },
    25000,
    params.signal,
  );
  if (!resp.ok) {
    if (resp.status === 404) {
      const err404 = new Error(
        `[${TTS_ENDPOINT_404_CODE}] Direct male fallback returned HTTP 404. Upload audio or continue in Offline / Silent Mode.`,
      ) as Error & { code?: string };
      err404.code = TTS_ENDPOINT_404_CODE;
      throw err404;
    }
    throw new Error(`Direct male fallback failed (${resp.status}).`);
  }
  const rawBlob = await resp.blob();
  const valid = await validateAndDecodeTtsBlob(rawBlob);
  if (!valid) {
    throw new Error('Direct male fallback returned empty or silent audio.');
  }
  const directProviderHdr = resp.headers?.get('X-TTS-Provider') || '';
  if (directProviderHdr !== 'microsoft-edge-neural' && directProviderHdr !== 'edge-neural-hindi') {
    warnMaleFallbackOnce(
      `[OmniFlow TTS] Male→Female fallback: using natural Hindi TTS fallback (${directProviderHdr || 'Google hi-IN'}) for male dialogue.`,
    );
  }

  const targetRate = 24_000;
  const mastered = await masterVoiceAudioWithWarmthEq(rawBlob, {
    gender: 'male',
    gainBoost: 1.0,
    preDecodedBuffer: valid.audioBuffer,
  });
  const withRoomTone = applySubtleStudioRoomAmbience(mastered.samples, 0.02);
  const finalWavBlob = encodeFloat32MonoToWavBlob(withRoomTone, mastered.sampleRate || targetRate);
  const finalValid = await validateAndDecodeTtsBlob(finalWavBlob);
  if (!finalValid) {
    throw new Error('Mastered direct male fallback audio was empty.');
  }

  const weights = (params.shotTexts || []).map((s) => {
    const cleaned = sanitizeScriptForTts(s, { preserveSsmlBreaks: false });
    return Math.max(1, cleaned.split(/\s+/).filter(Boolean).length);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const shotAudioDurationsSec =
    weights.length > 0
      ? weights.map((w) => Number(((w / totalWeight) * finalValid.durationSec).toFixed(3)))
      : [];

  return {
    blob: finalWavBlob,
    mimeType: 'audio/wav',
    extension: 'wav',
    tierUsed: 'free_hindi_neural',
    providerLabel: 'Natural Hindi TTS (Madhur · 1.0x Studio EQ)',
    voiceLabel: 'Male (Madhur)',
    fromCache: false,
    audioBuffer: finalValid.audioBuffer,
    durationSec: Number(finalValid.durationSec.toFixed(3)),
    shotAudioDurationsSec,
  };
}

export interface FreeHindiVoiceResult extends TtsGenerationResult {
  shotAudioDurationsSec: number[];
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][];
}

/**
 * Generates genuine Male (MadhurNeural / Gemini Charon), Female (SwaraNeural / Gemini Aoede),
 * or Dual-Speaker Dialogue (Swara + Madhur) Hindi/multilingual voiceover with:
 * - Zero-tag prosody sanitization (never speaks SSML/break/speaker/stage tags!)
 * - Exact 450ms silent AudioBuffer pauses + 220ms organic micro-breath before [pause]/[thoughtful]
 * - *word* emphasis (+10% gain, -5% deliberate cadence, asterisks stripped)
 * - Dialogue mode: 25ms crossfade, 180ms conversational pause, -16 LUFS RMS loudness leveling
 * - Web Audio Broadcast Warmth EQ (+3dB @ 210Hz Female / +2.5dB @ 180Hz Male) + 3% room ambience
 * - Strict non-empty audio verification (> 1 KB, > 0.3s, non-zero RMS) on every tier & final WAV
 */
export async function generateFreeUnlimitedHindiVoice(params: {
  text: string;
  shotTexts?: string[];
  shotVoiceSpecs?: ShotCharacterVoiceInput[];
  /** Optional per-shot trailing silent hold in seconds (0..4.0) from blueprintShot.holdEndSec */
  shotHoldEndSecs?: number[];
  /** Optional authored fallback duration per shot (used as target duration budget unless autoExtendDuration is true) */
  shotFallbackDurationsSec?: number[];
  /** Opt-in flag allowing TTS audio to extend beyond authored shot.durationSec (default: false) */
  autoExtendDuration?: boolean;
  /** Optional per-shot override for autoExtendDuration */
  shotAutoExtendFlags?: boolean[];
  /** Optional blueprint language hint (e.g. 'hi', 'en', 'mr', 'gu', 'bn') */
  language?: string;
  voiceId?: FreeHindiVoiceId;
  apiKeys?: ApiKeyEntry[];
  onStatus?: (msg: string) => void;
  signal?: AbortSignal;
}): Promise<FreeHindiVoiceResult> {
  const expandedVoiceSpecsForRegistry: ShotCharacterVoiceInput[] = [
    ...(params.shotVoiceSpecs || []).map((s) => ({
      ...s,
      voiceProfile: normalizeVoiceProfileAlias(s.voiceProfile) ?? s.voiceProfile,
    })),
    ...(params.shotVoiceSpecs || []).flatMap((s) =>
      (s.dialogueTurns || []).map((t) => {
        const turnSpeakerId = t.speakerId || t.speakerCharacterId || '';
        return {
          shotIndex: s.shotIndex,
          speaker: t.speaker,
          speakerCharacterId: turnSpeakerId,
          characterId: turnSpeakerId,
          characterName: t.characterName,
          voiceProfile: normalizeVoiceProfileAlias(t.voiceProfile) ?? t.voiceProfile,
          voicePitch: t.voicePitch,
          voiceRate: t.voiceRate,
        };
      }),
    ),
  ];
  const voiceRegistry = buildCharacterVoiceRegistry(expandedVoiceSpecsForRegistry);
  const hasAnyMultiSpeakerTurns = Boolean(
    params.shotVoiceSpecs?.some(
      (s) =>
        Array.isArray(s.dialogueTurns) &&
        s.dialogueTurns.some((t) => t && typeof t.text === 'string' && t.text.trim().length > 0),
    ),
  );
  const hasExplicitHoldEnd = Boolean(
    params.shotHoldEndSecs?.some((h) => typeof h === 'number' && Number.isFinite(h) && h > 0.01),
  );
  const hasPerShotTargets =
    Boolean(params.shotTexts && params.shotTexts.length > 1) ||
    hasAnyMultiSpeakerTurns ||
    (Boolean(params.shotTexts && params.shotTexts.length > 0) && hasExplicitHoldEnd) ||
    (Boolean(params.shotTexts && params.shotTexts.length > 0) &&
      Boolean(params.shotVoiceSpecs && params.shotVoiceSpecs.length === params.shotTexts!.length) &&
      voiceRegistry.size > 0);
  const hasLockedPerShotVoices = hasPerShotTargets;

  const rawDialogueExtracted = (params.shotVoiceSpecs || [])
    .flatMap((s) => (s.dialogueTurns || []).map((t) => String(t?.text || '').trim()))
    .filter(Boolean)
    .join(' ');
  const rawShotTextsJoined = (params.shotTexts || [])
    .map((t) => String(t || '').trim())
    .filter(Boolean)
    .join(' ');
  const effectiveRawText =
    String(params.text || '').trim() || rawDialogueExtracted || rawShotTextsJoined;

  const hasDialogueTags = /\[\s*(?:female|male)\s*\]/i.test(effectiveRawText);
  const resolvedVoiceId: FreeHindiVoiceId = normalizeFreeVoiceModeId(
    params.voiceId,
    {
      hasDialogue: hasDialogueTags || hasAnyMultiSpeakerTurns || voiceRegistry.size > 1,
      language: params.language,
    },
  );
  const persona =
    FREE_HINDI_VOICES.find((v) => v.id === resolvedVoiceId) || FREE_HINDI_VOICES[0];
  // Strictly lock user-selected Male voices (hi_madhur_male, hi_acharya_deep, hi_vikram_impact) as male
  // so female fallbacks / [female] script heuristics NEVER override unless dialogueTurns[] explicitly assigns female.
  const isExplicitMaleLock = EXPLICIT_MALE_FREE_VOICE_IDS.has(resolvedVoiceId);

  const cleanFullText = sanitizeScriptForTts(effectiveRawText, { preserveSsmlBreaks: false });
  if (!cleanFullText) {
    throw new Error('Narration script is empty after stripping stage tags. Add spoken text first.');
  }

  const effectiveLang: 'hi' | 'en' | 'mr' | 'gu' | 'bn' = detectLanguageFromScriptAndHint(
    cleanFullText,
    params.language,
    persona.lang,
  );

  const isDialogueMode =
    !isExplicitMaleLock &&
    (persona.gender === 'dialogue' || hasDialogueTags || hasAnyMultiSpeakerTurns || voiceRegistry.size > 1);
  const defaultSpeaker: 'male' | 'female' =
    persona.gender === 'male' ? 'male' : 'female';

  const voiceLockSignature = hasLockedPerShotVoices
    ? (params.shotVoiceSpecs || [])
        .map((s) => {
          const lv = resolveLockedVoiceForShot(voiceRegistry, s);
          const effPitch =
            typeof s.voicePitch === 'number'
              ? clampNaturalVoicePitch(s.voicePitch)
              : lv?.voicePitch ?? 1.0;
          const effRate =
            typeof s.voiceRate === 'number'
              ? clampNaturalVoiceRate(s.voiceRate)
              : lv?.voiceRate ?? 1.0;
          const baseSig = lv
            ? `${lv.characterId}:${lv.geminiVoice}:${effPitch}:${effRate}`
            : `${s.speaker || defaultSpeaker}:${effPitch}:${effRate}`;
          if (s.dialogueTurns && s.dialogueTurns.length > 0) {
            const turnsSig = s.dialogueTurns
              .map((t) => {
                const turnSpeakerId = t.speakerId || t.speakerCharacterId || '';
                const tLv = resolveLockedVoiceForShot(voiceRegistry, {
                  shotIndex: s.shotIndex,
                  speaker: t.speaker,
                  speakerCharacterId: turnSpeakerId,
                  characterId: turnSpeakerId,
                  voiceProfile: t.voiceProfile,
                });
                const tp = typeof t.voicePitch === 'number' ? clampNaturalVoicePitch(t.voicePitch) : tLv?.voicePitch ?? 1.0;
                const tr = typeof t.voiceRate === 'number' ? clampNaturalVoiceRate(t.voiceRate) : tLv?.voiceRate ?? 1.0;
                return `${tLv?.characterId || turnSpeakerId}:${tp}:${tr}:${t.pauseAfterSec ?? 0.18}:${String(t.text || '').trim()}`;
              })
              .join(',');
            return `${baseSig}[${turnsSig}]`;
          }
          return baseSig;
        })
        .join('|')
    : '';

  const holdSignature =
    Array.isArray(params.shotHoldEndSecs) && params.shotHoldEndSecs.some((h) => h > 0.01)
      ? `|holds:${params.shotHoldEndSecs.map((h) => Math.max(0, Math.min(4, Number(h) || 0)).toFixed(2)).join(',')}`
      : '';
  const silentDurSignature =
    Array.isArray(params.shotFallbackDurationsSec) &&
    params.shotFallbackDurationsSec.some((d) => typeof d === 'number' && Number.isFinite(d) && d > 0.1)
      ? `|durBudget:${params.shotFallbackDurationsSec
          .map((d, idx) => {
            const flag = Boolean(params.shotAutoExtendFlags?.[idx] ?? params.autoExtendDuration);
            const val = typeof d === 'number' && Number.isFinite(d) && d > 0.1 ? Math.max(0.5, Math.min(180, d)).toFixed(2) : '0';
            return `${val}${flag ? 'e' : 'f'}`;
          })
          .join(',')}`
      : '';
  const cacheTextCanonical =
    rawShotTextsJoined && rawShotTextsJoined !== effectiveRawText.trim()
      ? `${effectiveRawText.trim()}\n[[SHOTS]]\n${rawShotTextsJoined}`
      : effectiveRawText.trim();
  const cacheKey = buildTtsCacheKey({
    provider: 'free_hindi_neural',
    voiceId: `${persona.id}_${effectiveLang}_${isDialogueMode ? 'dlg' : isExplicitMaleLock ? 'maleLock' : defaultSpeaker}`,
    modelId: 'natural_broadcast_14lufs_v16_durationfit',
    settings:
      (voiceLockSignature ? `1.0:studio_warm_comp:${voiceLockSignature}` : '1.0:studio_warm_comp') +
      holdSignature +
      silentDurSignature,
    text: cacheTextCanonical,
  });

  // Validate cached audio strictly (> 1 KB, > 0.3s, non-zero RMS) so silent audio is NEVER replayed from cache
  const cached = await getCachedTtsAudio(cacheKey);
  if (cached && cached.blob) {
    const validCached = await validateAndDecodeTtsBlob(cached.blob);
    if (validCached) {
      const exactCachedShots =
        Array.isArray(cached.shotAudioDurationsSec) &&
        cached.shotAudioDurationsSec.length > 0 &&
        (!params.shotTexts || cached.shotAudioDurationsSec.length === params.shotTexts.length)
          ? cached.shotAudioDurationsSec
          : [];
      const exactCachedTurnTimings =
        Array.isArray(cached.shotTurnTimingsSec) &&
        cached.shotTurnTimingsSec.length > 0 &&
        (!params.shotTexts || cached.shotTurnTimingsSec.length === params.shotTexts.length)
          ? cached.shotTurnTimingsSec
          : undefined;
      return {
        blob: cached.blob,
        mimeType: cached.mimeType,
        extension: cached.extension,
        tierUsed: 'free_hindi_neural',
        providerLabel: cached.providerLabel,
        voiceLabel: cached.voiceLabel,
        fromCache: true,
        audioBuffer: validCached.audioBuffer,
        durationSec: validCached.durationSec,
        shotAudioDurationsSec: exactCachedShots,
        ...(exactCachedTurnTimings ? { shotTurnTimingsSec: exactCachedTurnTimings } : {}),
      };
    }
  }

  const targetRate = 24_000;
  const stitchedItems: Array<{ samples: Float32Array; crossfadeMs?: number }> = [];
  const usedProviders = new Set<string>();
  const breaker: TtsTierCircuitBreaker = {};
  const exactPerShotDurationsSec: number[] = [];
  const exactPerShotTurnTimingsSec: ShotDialogueTurnTiming[][] = [];

  const resampleMonoLinear = (samples: Float32Array, targetLen: number): Float32Array => {
    const safeLen = Math.max(1, Math.round(targetLen));
    if (samples.length <= 1 || safeLen === samples.length) {
      return samples.length === safeLen ? samples : new Float32Array(safeLen);
    }
    const out = new Float32Array(safeLen);
    const maxSrc = samples.length - 1;
    const ratio = maxSrc / Math.max(1, safeLen - 1);
    for (let i = 0; i < safeLen; i++) {
      const pos = i * ratio;
      const i0 = Math.floor(pos);
      const i1 = Math.min(maxSrc, i0 + 1);
      const frac = pos - i0;
      out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
    }
    const fade = Math.min(Math.round(targetRate * 0.008), Math.floor(safeLen / 6));
    for (let f = 0; f < fade; f++) {
      const g = f / Math.max(1, fade);
      out[f] *= g;
      out[safeLen - 1 - f] *= g;
    }
    return out;
  };

  if (hasLockedPerShotVoices && params.shotTexts) {
    // Persistent Per-Character Voice Lock & Exact Per-Shot Cut Lock path: synthesize each shot cleanly
    // while fitting inside authored `shot.durationSec` unless `autoExtendDuration` is explicitly enabled.
    const totalShots = params.shotTexts.length;
    for (let sIdx = 0; sIdx < totalShots; sIdx++) {
      if (params.signal?.aborted) {
        throw new DOMException('Voice generation cancelled.', 'AbortError');
      }
      const rawShotText = params.shotTexts[sIdx] || '';
      const shotSpec = params.shotVoiceSpecs?.[sIdx];
      const lockedVoice = resolveLockedVoiceForShot(voiceRegistry, shotSpec);
      const rawShotGender: 'male' | 'female' =
        lockedVoice?.gender || shotSpec?.speaker || defaultSpeaker;
      const shotGender: 'male' | 'female' = isExplicitMaleLock ? 'male' : rawShotGender;

      const shotInterPauseSec = sIdx < totalShots - 1 ? SHOT_INTER_PAUSE_SEC : 0;
      const authoredTotalSec =
        typeof params.shotFallbackDurationsSec?.[sIdx] === 'number' &&
        Number.isFinite(params.shotFallbackDurationsSec[sIdx]) &&
        params.shotFallbackDurationsSec[sIdx] > 0.1
          ? Math.max(0.5, Math.min(180, params.shotFallbackDurationsSec[sIdx]))
          : 0;
      const shotAutoExtend = Boolean(
        params.shotAutoExtendFlags?.[sIdx] ??
          shotSpec?.autoExtendDuration ??
          params.autoExtendDuration,
      );
      const slotSpeechBudgetSec =
        authoredTotalSec > 0 ? Math.max(0.45, authoredTotalSec - shotInterPauseSec) : 0;

      const shotParts: Array<{ samples: Float32Array; crossfadeMs?: number }> = [];
      const multiTurns =
        Array.isArray(shotSpec?.dialogueTurns) && shotSpec.dialogueTurns.length > 0
          ? shotSpec.dialogueTurns.filter((t) => t && typeof t.text === 'string' && t.text.trim())
          : [];

      const isMultiTurnShot = multiTurns.length > 0;
      const thisShotTurnTimings: ShotDialogueTurnTiming[] = [];

      // Estimate natural spoken duration for this shot to proactively speed up rate slightly before calling TTS
      // whenever spoken content would otherwise stretch past `slotSpeechBudgetSec`.
      const distinctLeadNarration = isMultiTurnShot
        ? extractDistinctShotNarration(rawShotText, multiTurns)
        : null;
      const totalShotWords = isMultiTurnShot
        ? (distinctLeadNarration ? distinctLeadNarration.split(/\s+/).filter(Boolean).length : 0) +
          multiTurns.reduce((sum, t) => sum + sanitizeScriptForTts(t.text, { preserveSsmlBreaks: false }).split(/\s+/).filter(Boolean).length, 0)
        : sanitizeScriptForTts(rawShotText, { preserveSsmlBreaks: false }).split(/\s+/).filter(Boolean).length;
      const totalTurnPauses = isMultiTurnShot
        ? (distinctLeadNarration ? 0.18 : 0) +
          multiTurns.slice(0, -1).reduce((sum, t) => sum + Math.max(0.06, Math.min(2.0, t.pauseAfterSec ?? 0.18)), 0)
        : 0;
      const estimatedShotNaturalSec = Math.max(0.4, totalShotWords / 2.35 + totalTurnPauses + 0.2);
      const speechFitRateBoost =
        slotSpeechBudgetSec > 0 && !shotAutoExtend && estimatedShotNaturalSec > slotSpeechBudgetSec * 0.94
          ? Math.max(1.0, Math.min(1.28, estimatedShotNaturalSec / (slotSpeechBudgetSec * 0.92)))
          : 1.0;

      if (isMultiTurnShot) {
        let turnCursorSamples = 0;

        // Speak distinct top-level shot narration before dialogueTurns[]
        if (distinctLeadNarration) {
          const narrUseLocked = Boolean(lockedVoice) && !(isExplicitMaleLock && lockedVoice?.gender !== 'male');
          const narrEdgeVoice = resolveRegionalEdgeVoice(
            effectiveLang,
            shotGender,
            narrUseLocked && lockedVoice
              ? lockedVoice.edgeVoiceHi
              : persona.gender === 'male'
                ? persona.edgeVoice
                : 'hi-IN-MadhurNeural',
          );
          const narrBaseRate =
            typeof shotSpec?.voiceRate === 'number'
              ? clampNaturalVoiceRate(shotSpec.voiceRate)
              : narrUseLocked
                ? lockedVoice?.voiceRate
                : undefined;
          const narrEffRate =
            speechFitRateBoost > 1.02
              ? clampNaturalVoiceRate((narrBaseRate ?? 1.0) * speechFitRateBoost)
              : narrBaseRate;
          const narrSynth = await synthesizeGenuineGenderSpeechBlob({
            cleanText: distinctLeadNarration,
            gender: shotGender,
            lang: effectiveLang,
            edgeVoice: narrEdgeVoice,
            preferredGeminiVoices:
              narrUseLocked && lockedVoice
                ? [lockedVoice.geminiVoice, lockedVoice.geminiBackupVoice]
                : undefined,
            pitchHz: narrUseLocked ? lockedVoice?.pitchHz ?? 0 : 0,
            ratePercent:
              typeof narrEffRate === 'number'
                ? rateMultiplierToNeuralPercent(narrEffRate)
                : narrUseLocked
                  ? lockedVoice?.ratePercent ?? 0
                  : 0,
            stylePromptOverride: narrUseLocked ? lockedVoice?.stylePrompt : undefined,
            apiKeys: params.apiKeys,
            signal: params.signal,
            breaker,
          });
          usedProviders.add(narrSynth.providerTag);
          const narrMastered = await masterVoiceAudioWithWarmthEq(narrSynth.blob, {
            gender: shotGender,
            voiceProfile: lockedVoice?.voiceProfile || shotSpec?.voiceProfile,
            voicePitch: narrUseLocked ? lockedVoice?.voicePitch : undefined,
            voiceRate: narrEffRate,
            nativeProsodyApplied: /Microsoft\s+/i.test(narrSynth.providerTag),
            preDecodedBuffer: narrSynth.audioBuffer,
          });
          const narrTrimmed = ensureLeadingPreRollMono(
            trimSilenceEdgesMono(narrMastered.samples, targetRate),
            targetRate,
            25,
          );
          const narrFade = Math.min(Math.round(targetRate * 0.008), Math.floor(narrTrimmed.length / 4));
          const narrClean = new Float32Array(narrTrimmed.length);
          narrClean.set(narrTrimmed);
          for (let f = 0; f < narrFade; f++) {
            const g = f / Math.max(1, narrFade);
            narrClean[f] *= g;
            narrClean[narrClean.length - 1 - f] *= g;
          }
          shotParts.push({ samples: narrClean, crossfadeMs: 0 });
          const narrPauseSamples = Math.round(targetRate * 0.18);
          shotParts.push({ samples: new Float32Array(narrPauseSamples), crossfadeMs: 0 });
          turnCursorSamples = narrClean.length + narrPauseSamples;
        }

        for (let tIdx = 0; tIdx < multiTurns.length; tIdx++) {
          if (params.signal?.aborted) {
            throw new DOMException('Voice generation cancelled.', 'AbortError');
          }
          const turn = multiTurns[tIdx];
          const turnSpeakerId = turn.speakerId || turn.speakerCharacterId || '';
          const turnNormProfile = normalizeVoiceProfileAlias(turn.voiceProfile);
          const turnExplicitlyFemale =
            turn.speaker === 'female' ||
            turnNormProfile === 'female_warm' ||
            turnNormProfile === 'female_bright' ||
            turnNormProfile === 'child_voice';
          const turnVoiceSpec: ShotCharacterVoiceInput = {
            shotIndex: sIdx,
            speaker:
              isExplicitMaleLock && !turnExplicitlyFemale
                ? 'male'
                : turn.speaker || shotGender,
            ...(turn.gender || shotSpec?.gender ? { gender: turn.gender || shotSpec?.gender } : {}),
            ...(turn.ageGroup || shotSpec?.ageGroup ? { ageGroup: turn.ageGroup || shotSpec?.ageGroup } : {}),
            speakerCharacterId: turnSpeakerId,
            characterId: turnSpeakerId,
            characterName: turn.characterName,
            voiceProfile: turn.voiceProfile,
            voicePitch: turn.voicePitch,
            voiceRate: turn.voiceRate,
          };
          const turnLocked = resolveLockedVoiceForShot(voiceRegistry, turnVoiceSpec);
          const turnGender: 'male' | 'female' =
            isExplicitMaleLock && !turnExplicitlyFemale
              ? 'male'
              : turnLocked?.gender || turn.speaker || shotGender;
          const useTurnLocked =
            Boolean(turnLocked) && !(isExplicitMaleLock && turnLocked?.gender !== 'male');
          const turnTokens = parseDialogueAndProsodyTokens(turn.text, turnGender, false);
          params.onStatus?.(
            `Synthesizing turn ${tIdx + 1}/${multiTurns.length} (${useTurnLocked ? turnLocked!.characterId : turnSpeakerId || persona.id}) · Shot ${sIdx + 1}/${totalShots}...`,
          );
          const turnParts: Array<{ samples: Float32Array; crossfadeMs?: number }> = [];
          for (const tok of turnTokens) {
            if (tok.kind === 'pause') {
              turnParts.push({
                samples: new Float32Array(Math.max(1, Math.round((targetRate * (tok.pauseMs ?? 200)) / 1000))),
                crossfadeMs: 0,
              });
              continue;
            }
            if (tok.kind === 'breath') {
              turnParts.push({
                samples: generateOrganicMicroBreathMono(targetRate, tok.pauseMs ?? 150),
                crossfadeMs: 10,
              });
              continue;
            }
            if (tok.kind === 'speech' && tok.text) {
              const segEdgeVoice =
                effectiveLang === 'gu' || effectiveLang === 'bn' || effectiveLang === 'mr' || effectiveLang === 'en'
                  ? resolveRegionalEdgeVoice(effectiveLang, turnGender)
                  : useTurnLocked && turnLocked
                    ? turnLocked.edgeVoiceHi
                    : turnGender === 'male'
                      ? persona.gender === 'male' && persona.lang === 'hi'
                        ? persona.edgeVoice
                        : 'hi-IN-MadhurNeural'
                      : 'hi-IN-SwaraNeural';
              const effPitch =
                typeof turn.voicePitch === 'number'
                  ? clampNaturalVoicePitch(turn.voicePitch)
                  : useTurnLocked
                    ? turnLocked?.voicePitch
                    : undefined;
              const baseTurnRate =
                typeof turn.voiceRate === 'number'
                  ? clampNaturalVoiceRate(turn.voiceRate)
                  : useTurnLocked
                    ? turnLocked?.voiceRate
                    : undefined;
              const effRate =
                speechFitRateBoost > 1.02
                  ? clampNaturalVoiceRate((baseTurnRate ?? 1.0) * speechFitRateBoost)
                  : baseTurnRate;
              const segPitchHz =
                typeof effPitch === 'number'
                  ? pitchMultiplierToNeuralHz(effPitch)
                  : useTurnLocked
                    ? turnLocked?.pitchHz ?? 0
                    : 0;
              const segRatePercent =
                typeof effRate === 'number'
                  ? rateMultiplierToNeuralPercent(effRate)
                  : useTurnLocked
                    ? turnLocked?.ratePercent ?? 0
                    : 0;

              const synth = await synthesizeGenuineGenderSpeechBlob({
                cleanText: tok.text,
                gender: turnGender,
                lang: effectiveLang,
                edgeVoice: segEdgeVoice,
                preferredGeminiVoices:
                  useTurnLocked && turnLocked
                    ? [turnLocked.geminiVoice, turnLocked.geminiBackupVoice]
                    : turnGender === 'male' && persona.gender === 'male'
                      ? [persona.geminiVoice, persona.geminiBackupVoice]
                      : undefined,
                pitchHz: segPitchHz,
                ratePercent: segRatePercent,
                stylePromptOverride: useTurnLocked ? turnLocked?.stylePrompt : undefined,
                apiKeys: params.apiKeys,
                signal: params.signal,
                breaker,
              });
              usedProviders.add(synth.providerTag);
              const nativeProsodyApplied = /Microsoft\s+/i.test(synth.providerTag);
              const mastered = await masterVoiceAudioWithWarmthEq(synth.blob, {
                gender: turnGender,
                voiceProfile: turnLocked?.voiceProfile || turn.voiceProfile,
                voicePitch: effPitch,
                voiceRate: effRate,
                nativeProsodyApplied,
                gainBoost: tok.emphasized ? 1.06 : 1.0,
                preDecodedBuffer: synth.audioBuffer,
              });
              turnParts.push({ samples: mastered.samples, crossfadeMs: 12 });
            }
          }

          if (turnParts.length > 0) {
            const turnRaw = stitchMonoSegmentsWithCrossfade(turnParts, targetRate);
            const turnTrimmed = ensureLeadingPreRollMono(
              turnParts.length > 1 ? trimSilenceEdgesMono(turnRaw, targetRate) : turnRaw,
              targetRate,
              25,
            );
            const fadeSamples = Math.min(Math.round(targetRate * 0.008), Math.floor(turnTrimmed.length / 4));
            const turnClean = new Float32Array(turnTrimmed.length);
            turnClean.set(turnTrimmed);
            for (let f = 0; f < fadeSamples; f++) {
              const g = f / Math.max(1, fadeSamples);
              turnClean[f] *= g;
              turnClean[turnClean.length - 1 - f] *= g;
            }
            const turnStartSamples = turnCursorSamples;
            const turnVoicedEndSamples = turnStartSamples + turnClean.length;
            shotParts.push({ samples: turnClean, crossfadeMs: 0 });

            const turnPauseSec =
              tIdx < multiTurns.length - 1
                ? Math.max(0.06, Math.min(2.0, turn.pauseAfterSec ?? 0.18))
                : 0;
            const turnPauseSamples = turnPauseSec > 0 ? Math.round(targetRate * turnPauseSec) : 0;
            if (turnPauseSamples > 0) {
              shotParts.push({
                samples: new Float32Array(turnPauseSamples),
                crossfadeMs: 0,
              });
            }
            const turnEndSamples = turnVoicedEndSamples + turnPauseSamples;
            turnCursorSamples = turnEndSamples;

            thisShotTurnTimings.push({
              speakerId: turn.speakerId || turn.speakerCharacterId || '',
              startSec: Number((turnStartSamples / targetRate).toFixed(4)),
              endSec: Number((turnEndSamples / targetRate).toFixed(4)),
              voicedStartSec: Number((turnStartSamples / targetRate).toFixed(4)),
              voicedEndSec: Number((turnVoicedEndSamples / targetRate).toFixed(4)),
              text: turn.text.trim(),
            });
          } else {
            // Keep turn timing slot aligned so dialogueTurns[0] is never silently dropped
            thisShotTurnTimings.push({
              speakerId: turn.speakerId || turn.speakerCharacterId || '',
              startSec: Number((turnCursorSamples / targetRate).toFixed(4)),
              endSec: Number((turnCursorSamples / targetRate).toFixed(4)),
              voicedStartSec: Number((turnCursorSamples / targetRate).toFixed(4)),
              voicedEndSec: Number((turnCursorSamples / targetRate).toFixed(4)),
              text: turn.text.trim(),
            });
          }
        }
      } else {
        const shotTokens = parseDialogueAndProsodyTokens(rawShotText, shotGender, false);
        if (shotTokens.length === 0) {
          const silentDurSec =
            slotSpeechBudgetSec > 0 && !shotAutoExtend
              ? slotSpeechBudgetSec
              : Math.max(0.8, Math.min(180, Number(params.shotFallbackDurationsSec?.[sIdx]) || 1.1));
          const silentSamples = new Float32Array(Math.round(targetRate * silentDurSec));
          stitchedItems.push({ samples: silentSamples, crossfadeMs: 0 });
          exactPerShotDurationsSec.push(Number((silentSamples.length / targetRate).toFixed(4)));
          exactPerShotTurnTimingsSec.push([]);
          if (sIdx < totalShots - 1) {
            stitchedItems.push({
              samples: new Float32Array(Math.round(targetRate * SHOT_INTER_PAUSE_SEC)),
              crossfadeMs: 0,
            });
          }
          continue;
        }

        params.onStatus?.(
          `Synthesizing locked voice (${lockedVoice?.characterId || shotGender}) · Shot ${sIdx + 1}/${totalShots}...`,
        );

        for (const tok of shotTokens) {
          if (tok.kind === 'pause') {
            shotParts.push({
              samples: new Float32Array(Math.max(1, Math.round((targetRate * (tok.pauseMs ?? 240)) / 1000))),
              crossfadeMs: 0,
            });
            continue;
          }
          if (tok.kind === 'breath') {
            shotParts.push({
              samples: generateOrganicMicroBreathMono(targetRate, tok.pauseMs ?? 170),
              crossfadeMs: 12,
            });
            continue;
          }
          if (tok.kind === 'speech' && tok.text) {
            const useShotLocked =
              Boolean(lockedVoice) && !(isExplicitMaleLock && lockedVoice?.gender !== 'male');
            const segEdgeVoice =
              effectiveLang === 'gu' || effectiveLang === 'bn' || effectiveLang === 'mr' || effectiveLang === 'en'
                ? resolveRegionalEdgeVoice(effectiveLang, shotGender)
                : useShotLocked && lockedVoice
                  ? lockedVoice.edgeVoiceHi
                  : shotGender === 'male'
                    ? persona.gender === 'male' && persona.lang === 'hi'
                      ? persona.edgeVoice
                      : 'hi-IN-MadhurNeural'
                    : 'hi-IN-SwaraNeural';

            const effectiveVoicePitch =
              typeof shotSpec?.voicePitch === 'number'
                ? clampNaturalVoicePitch(shotSpec.voicePitch)
                : useShotLocked
                  ? lockedVoice?.voicePitch
                  : undefined;
            const baseShotVoiceRate =
              typeof shotSpec?.voiceRate === 'number'
                ? clampNaturalVoiceRate(shotSpec.voiceRate)
                : useShotLocked
                  ? lockedVoice?.voiceRate
                  : undefined;
            const effectiveVoiceRate =
              speechFitRateBoost > 1.02
                ? clampNaturalVoiceRate((baseShotVoiceRate ?? 1.0) * speechFitRateBoost)
                : baseShotVoiceRate;
            const segPitchHz =
              typeof effectiveVoicePitch === 'number'
                ? pitchMultiplierToNeuralHz(effectiveVoicePitch)
                : useShotLocked
                  ? lockedVoice?.pitchHz ?? 0
                  : 0;
            const segRatePercent =
              typeof effectiveVoiceRate === 'number'
                ? rateMultiplierToNeuralPercent(effectiveVoiceRate)
                : useShotLocked
                  ? lockedVoice?.ratePercent ?? 0
                  : 0;

            const synth = await synthesizeGenuineGenderSpeechBlob({
              cleanText: tok.text,
              gender: shotGender,
              lang: effectiveLang,
              edgeVoice: segEdgeVoice,
              preferredGeminiVoices:
                useShotLocked && lockedVoice
                  ? [lockedVoice.geminiVoice, lockedVoice.geminiBackupVoice]
                  : shotGender === 'male' && persona.gender === 'male'
                    ? [persona.geminiVoice, persona.geminiBackupVoice]
                    : undefined,
              pitchHz: segPitchHz,
              ratePercent: segRatePercent,
              stylePromptOverride: useShotLocked ? lockedVoice?.stylePrompt : undefined,
              apiKeys: params.apiKeys,
              signal: params.signal,
              breaker,
            });
            usedProviders.add(synth.providerTag);

            const nativeProsodyApplied = /Microsoft\s+/i.test(synth.providerTag);
            const segGainBoost = tok.emphasized ? 1.06 : 1.0;
            const mastered = await masterVoiceAudioWithWarmthEq(synth.blob, {
              gender: shotGender,
              voiceProfile: lockedVoice?.voiceProfile || shotSpec?.voiceProfile,
              voicePitch: effectiveVoicePitch,
              voiceRate: effectiveVoiceRate,
              nativeProsodyApplied,
              gainBoost: segGainBoost,
              preDecodedBuffer: synth.audioBuffer,
            });
            shotParts.push({ samples: mastered.samples, crossfadeMs: 14 });
          }
        }
      }

      if (shotParts.length === 0) {
        const silentDurSec =
          slotSpeechBudgetSec > 0 && !shotAutoExtend
            ? slotSpeechBudgetSec
            : Math.max(0.8, Math.min(180, Number(params.shotFallbackDurationsSec?.[sIdx]) || 1.1));
        const silentSamples = new Float32Array(Math.round(targetRate * silentDurSec));
        stitchedItems.push({ samples: silentSamples, crossfadeMs: 0 });
        exactPerShotDurationsSec.push(Number((silentSamples.length / targetRate).toFixed(4)));
        exactPerShotTurnTimingsSec.push([]);
        if (sIdx < totalShots - 1) {
          stitchedItems.push({
            samples: new Float32Array(Math.round(targetRate * SHOT_INTER_PAUSE_SEC)),
            crossfadeMs: 0,
          });
        }
        continue;
      }

      const shotMergedRaw = stitchMonoSegmentsWithCrossfade(shotParts, targetRate);
      // Multi-turn shots were already trimmed + faded per-turn with 0ms crossfade so sample offsets remain exact!
      let shotMergedTrimmed = isMultiTurnShot
        ? shotMergedRaw
        : (() => {
            const trimmed = trimSilenceEdgesMono(shotMergedRaw, targetRate);
            const fadeSamples = Math.min(Math.round(targetRate * 0.008), Math.floor(trimmed.length / 4));
            const clean = new Float32Array(trimmed.length);
            clean.set(trimmed);
            for (let f = 0; f < fadeSamples; f++) {
              const g = f / Math.max(1, fadeSamples);
              clean[f] *= g;
              clean[clean.length - 1 - f] *= g;
            }
            return clean;
          })();
      const holdEndSec = Math.max(0, Math.min(4.0, Number(params.shotHoldEndSecs?.[sIdx] ?? 0) || 0));
      const speechSec = shotMergedTrimmed.length / targetRate;
      let totalShotSamples: number;
      if (slotSpeechBudgetSec > 0 && !shotAutoExtend) {
        const budgetSamples = Math.max(1, Math.round(targetRate * slotSpeechBudgetSec));
        if (shotMergedTrimmed.length > budgetSamples) {
          const fitRatio = budgetSamples / shotMergedTrimmed.length;
          if (fitRatio >= 0.72 && shotMergedTrimmed.length >= 2048) {
            shotMergedTrimmed = timeScaleMonoOla(shotMergedTrimmed, 1 / fitRatio);
          }
          if (shotMergedTrimmed.length > budgetSamples) {
            shotMergedTrimmed = resampleMonoLinear(shotMergedTrimmed, budgetSamples);
          }
          for (const tt of thisShotTurnTimings) {
            tt.startSec = Number((tt.startSec * fitRatio).toFixed(4));
            tt.endSec = Number((tt.endSec * fitRatio).toFixed(4));
            tt.voicedStartSec = Number((tt.voicedStartSec * fitRatio).toFixed(4));
            tt.voicedEndSec = Number((tt.voicedEndSec * fitRatio).toFixed(4));
          }
        }
        totalShotSamples = budgetSamples;
      } else {
        const authoredMinSec = authoredTotalSec;
        const speechPlusHoldSec = speechSec + holdEndSec;
        const targetShotSec = Math.max(speechPlusHoldSec, authoredMinSec);
        totalShotSamples = Math.max(shotMergedTrimmed.length, Math.round(targetRate * targetShotSec));
      }
      const shotMerged = new Float32Array(totalShotSamples);
      shotMerged.set(shotMergedTrimmed, 0);
      stitchedItems.push({ samples: shotMerged, crossfadeMs: 0 });
      exactPerShotDurationsSec.push(Number((shotMerged.length / targetRate).toFixed(4)));
      exactPerShotTurnTimingsSec.push(isMultiTurnShot ? thisShotTurnTimings : []);

      if (sIdx < totalShots - 1) {
        stitchedItems.push({
          samples: new Float32Array(Math.round(targetRate * SHOT_INTER_PAUSE_SEC)),
          crossfadeMs: 0,
        });
      }
    }
  } else {
    const tokens = parseDialogueAndProsodyTokens(params.text, defaultSpeaker, isDialogueMode);
    if (tokens.length === 0) {
      throw new Error('No speakable text found after stripping tags.');
    }

    params.onStatus?.(`Synthesizing genuine ${persona.label}...`);
    const speechTokenCount = tokens.filter((t) => t.kind === 'speech').length;
    let completedSpeech = 0;

    for (const tok of tokens) {
      if (params.signal?.aborted) {
        throw new DOMException('Voice generation cancelled.', 'AbortError');
      }

      if (tok.kind === 'pause') {
        const pauseMs = tok.pauseMs ?? 450;
        stitchedItems.push({
          samples: new Float32Array(Math.max(1, Math.round((targetRate * pauseMs) / 1000))),
          crossfadeMs: 0,
        });
        continue;
      }

      if (tok.kind === 'breath') {
        stitchedItems.push({
          samples: generateOrganicMicroBreathMono(targetRate, tok.pauseMs ?? 220),
          crossfadeMs: 12,
        });
        continue;
      }

      if (tok.kind === 'speech' && tok.text) {
        completedSpeech += 1;
        const spk: 'male' | 'female' = isExplicitMaleLock ? 'male' : tok.speaker || defaultSpeaker;
        if (speechTokenCount > 1) {
          params.onStatus?.(
            `Synthesizing ${spk === 'male' ? 'Madhur (Male)' : 'Swara (Female)'} segment ${completedSpeech}/${speechTokenCount}...`,
          );
        }
        const segEdgeVoice =
          effectiveLang === 'gu' || effectiveLang === 'bn' || effectiveLang === 'mr' || effectiveLang === 'en'
            ? resolveRegionalEdgeVoice(effectiveLang, spk)
            : isDialogueMode
              ? spk === 'male'
                ? 'hi-IN-MadhurNeural'
                : 'hi-IN-SwaraNeural'
              : persona.edgeVoice;

        const synth = await synthesizeGenuineGenderSpeechBlob({
          cleanText: tok.text,
          gender: spk,
          lang: effectiveLang,
          edgeVoice: segEdgeVoice,
          preferredGeminiVoices:
            spk === 'male' && persona.gender === 'male'
              ? [persona.geminiVoice, persona.geminiBackupVoice]
              : undefined,
          apiKeys: params.apiKeys,
          signal: params.signal,
          breaker,
        });
        usedProviders.add(synth.providerTag);

        // Strictly natural 1.0x speed (subtle gain lift only on *emphasized* words, never robotic pitch shifts)
        const segGainBoost = tok.emphasized ? 1.06 : 1.0;
        const mastered = await masterVoiceAudioWithWarmthEq(synth.blob, {
          gender: spk,
          gainBoost: segGainBoost,
          preDecodedBuffer: synth.audioBuffer,
        });

        stitchedItems.push({
          samples: mastered.samples,
          crossfadeMs: isDialogueMode ? 25 : 15,
        });
      }
    }
  }

  params.onStatus?.(`Mastering ${persona.label} (Studio Warmth EQ · Soft Comp · -14 LUFS)...`);
  let mergedMono = stitchMonoSegmentsWithCrossfade(stitchedItems, targetRate);
  if (
    !hasLockedPerShotVoices &&
    !params.autoExtendDuration &&
    !params.shotAutoExtendFlags?.[0] &&
    params.shotFallbackDurationsSec?.length === 1 &&
    Number.isFinite(params.shotFallbackDurationsSec[0]) &&
    params.shotFallbackDurationsSec[0] >= 0.8
  ) {
    const budgetSamples = Math.max(1, Math.round(targetRate * params.shotFallbackDurationsSec[0]));
    if (mergedMono.length > budgetSamples) {
      mergedMono = resampleMonoLinear(mergedMono, budgetSamples);
    } else if (mergedMono.length < budgetSamples) {
      const padded = new Float32Array(budgetSamples);
      padded.set(mergedMono, 0);
      mergedMono = padded;
    }
    exactPerShotDurationsSec.push(Number((mergedMono.length / targetRate).toFixed(4)));
  }
  if (computeFloat32Rms(mergedMono) < MIN_VALID_TTS_RMS) {
    throw new Error('Synthesized audio stream was silent after stitching.');
  }
  const finalWavBlob = encodeFloat32MonoToWavBlob(mergedMono, targetRate);
  const finalValid = await validateAndDecodeTtsBlob(finalWavBlob);
  if (!finalValid) {
    throw new Error('Final mastered WAV audio failed non-empty verification (>1KB, >0.3s).');
  }
  const finalDurSec = Number(finalValid.durationSec.toFixed(3));

  const providerLabel =
    usedProviders.size > 0
      ? Array.from(usedProviders).slice(0, 2).join(' + ')
      : `Genuine Neural TTS (${persona.label})`;

  const lockedShotDurations =
    exactPerShotDurationsSec.length > 0 && exactPerShotDurationsSec.length === (params.shotTexts?.length || 0)
      ? exactPerShotDurationsSec
      : [];
  const lockedShotTurnTimings =
    exactPerShotTurnTimingsSec.length > 0 &&
    exactPerShotTurnTimingsSec.length === (params.shotTexts?.length || 0) &&
    exactPerShotTurnTimingsSec.some((arr) => arr.length > 0)
      ? exactPerShotTurnTimingsSec
      : undefined;

  await putCachedTtsAudio({
    cacheKey,
    blob: finalWavBlob,
    mimeType: 'audio/wav',
    extension: 'wav',
    provider: 'free_hindi_neural',
    voiceId: `${persona.id}_${effectiveLang}`,
    tierUsed: 'free_hindi_neural',
    providerLabel,
    voiceLabel: persona.label,
    ...(lockedShotDurations.length > 0
      ? { shotAudioDurationsSec: lockedShotDurations, pauseSec: SHOT_INTER_PAUSE_SEC }
      : {}),
    ...(lockedShotTurnTimings ? { shotTurnTimingsSec: lockedShotTurnTimings } : {}),
    createdAt: Date.now(),
  });

  return {
    blob: finalWavBlob,
    mimeType: 'audio/wav',
    extension: 'wav',
    tierUsed: 'free_hindi_neural',
    providerLabel,
    voiceLabel: persona.label,
    fromCache: false,
    audioBuffer: finalValid.audioBuffer,
    durationSec: finalDurSec,
    shotAudioDurationsSec: lockedShotDurations,
    ...(lockedShotTurnTimings ? { shotTurnTimingsSec: lockedShotTurnTimings } : {}),
  };
}

/**
 * 1-click sample preview generator for Male (Madhur), Female (Swara), and Dialogue (Swara + Madhur).
 */
export async function synthesizeVoicePersonaSample(
  voiceId: FreeHindiVoiceId,
  apiKeys?: ApiKeyEntry[],
  signal?: AbortSignal,
): Promise<FreeHindiVoiceResult> {
  const sampleScripts: Record<string, string> = {
    hi_madhur_male:
      'नमस्कार! मैं मधुर हूँ। आपकी कहानी और ज्योतिष वीडियो के लिए गहरी, स्पष्ट और प्राकृतिक पुरुष आवाज़।',
    hi_acharya_deep:
      'ॐ नमः शिवाय। मैं आचार्य मधुर हूँ। शांत, गंभीर और प्रामाणिक वैदिक कथा वाचन के लिए गहरी पुरुष आवाज़।',
    hi_vikram_impact:
      'नमस्ते! मैं विक्रम हूँ। तेज़, दमदार और हाई-रिटेंशन शॉर्ट्स वीडियो के लिए स्पष्ट पुरुष आवाज़।',
    hi_swara_natural:
      'नमस्ते! मैं स्वरा हूँ। आपकी हिंदी वीडियो और रील्स के लिए मधुर और स्पष्ट महिला आवाज़।',
    hi_dialogue_swara_madhur:
      '[female] क्या आप जानते हैं शनि देव सिर्फ परीक्षा नहीं लेते, बल्कि सही कर्म का बड़ा फल भी देते हैं? [pause] [male] बिल्कुल सही कहा स्वरा! धैर्य और *अनुशासन* ही असली सफलता की कुंजी है।',
  };
  const text =
    sampleScripts[voiceId] ||
    'नमस्ते! यह ओमनीफ्लो स्टूडियो की प्राकृतिक न्यूरल हिंदी आवाज़ का सैंपल है।';
  return generateFreeUnlimitedHindiVoice({
    text,
    voiceId,
    apiKeys,
    signal,
  });
}

/**
 * Normalizes any blueprint `voiceMode` / `freeHindiVoice` / alias string (e.g.
 * `"hi_dialogue_swara_madhur"`, `"dialogue"`, `"female_soft"`, `"swara"`, `"madhur"`, `"en"`)
 * into a guaranteed valid `FreeHindiVoiceId` so built-in Free Voice synthesis never silently returns null.
 */
export function normalizeFreeVoiceModeId(
  rawMode?: string | null,
  opts?: { hasDialogue?: boolean; language?: string; voiceProfile?: string },
): FreeHindiVoiceId {
  const slug = String(rawMode || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  const exact = FREE_HINDI_VOICES.find((v) => v.id === slug);
  if (exact) return exact.id;

  const isExplicitDialogueSlug =
    slug.includes('dialogue') ||
    slug.includes('dual') ||
    slug.includes('swara_madhur') ||
    slug.includes('multi');

  // Preserve explicit male voice aliases strictly BEFORE auto-dialogue / language female fallbacks
  if (!isExplicitDialogueSlug) {
    if (slug.includes('prabhat')) return 'en_prabhat_male';
    if (slug.includes('manohar')) return 'mr_manohar_male';
    if (slug.includes('niranjan')) return 'gu_niranjan_male';
    if (slug.includes('bashkar')) return 'bn_bashkar_male';
    if (slug.includes('acharya') || slug.includes('devotional')) {
      return 'hi_acharya_deep';
    }
    if (slug.includes('vikram') || slug.includes('impact')) {
      return 'hi_vikram_impact';
    }
    if (
      (slug === 'male' || slug.startsWith('male_') || slug.includes('madhur')) &&
      !slug.includes('female') &&
      !slug.includes('swara')
    ) {
      return 'hi_madhur_male';
    }
  }

  if (isExplicitDialogueSlug || opts?.hasDialogue) {
    return 'hi_dialogue_swara_madhur';
  }

  const normalizedProfile =
    normalizeVoiceProfileAlias(opts?.voiceProfile) || normalizeVoiceProfileAlias(rawMode);

  const langNorm = String(opts?.language || '').trim().toLowerCase();
  const isExplicitHindiOrEnglishSlug =
    slug.startsWith('hi_') || slug.startsWith('en_') || slug.includes('hindi') || slug.includes('english');

  if (!isExplicitHindiOrEnglishSlug) {
    if (langNorm.startsWith('gu') || slug.includes('gujarati')) return 'gu_gujarati';
    if (langNorm.startsWith('bn') || slug.includes('bengali')) return 'bn_bengali';
    if (langNorm.startsWith('mr') || slug.includes('marathi')) return 'mr_marathi';
  }

  if (normalizedProfile === 'male_elder') {
    return 'hi_acharya_deep';
  }
  if (normalizedProfile === 'male_youth') {
    return 'hi_vikram_impact';
  }
  if (
    slug.includes('swara') ||
    slug.includes('female') ||
    slug.includes('woman') ||
    normalizedProfile === 'female_warm' ||
    normalizedProfile === 'female_bright' ||
    normalizedProfile === 'child_voice'
  ) {
    if (langNorm.startsWith('en') || slug.includes('neerja') || slug.includes('english')) {
      return 'en_neerja_india';
    }
    if (langNorm.startsWith('mr') || slug.includes('marathi')) return 'mr_marathi';
    if (langNorm.startsWith('gu') || slug.includes('gujarati')) return 'gu_gujarati';
    if (langNorm.startsWith('bn') || slug.includes('bengali')) return 'bn_bengali';
    return 'hi_swara_natural';
  }
  if (slug.includes('madhur') || slug.includes('male') || normalizedProfile === 'male_deep') {
    return 'hi_madhur_male';
  }

  if (langNorm.startsWith('mr')) return 'mr_marathi';
  if (langNorm.startsWith('gu')) return 'gu_gujarati';
  if (langNorm.startsWith('bn')) return 'bn_bengali';
  if (langNorm.startsWith('en')) return 'en_neerja_india';
  return 'hi_madhur_male';
}

export interface OfflineVocalCadenceShotInput {
  text: string;
  durationSec?: number;
  autoExtendDuration?: boolean;
  speaker?: 'male' | 'female';
  voiceProfile?: BlueprintVoiceProfile;
  dialogueTurns?: Array<{
    text: string;
    speaker?: 'male' | 'female';
    speakerId?: string;
    voiceProfile?: BlueprintVoiceProfile;
    pauseAfterSec?: number;
  }>;
}

/**
 * Generates a genuine playable 16-bit PCM RIFF WAV blob with formant-shaped speech-cadence vocal
 * synthesis (zero `window.speechSynthesis` dependency — 100% capturable & muxable into WebCodecs MP4).
 * Used as a remix-safe offline/network fallback when free cloud TTS endpoints are unreachable.
 */
export function synthesizeOfflineCadenceVocalWavBlob(params: {
  shots: OfflineVocalCadenceShotInput[];
  sampleRate?: number;
  interShotPauseSec?: number;
  autoExtendDuration?: boolean;
}): {
  blob: Blob;
  durationSec: number;
  shotAudioDurationsSec: number[];
  shotTurnTimingsSec: ShotDialogueTurnTiming[][];
  sampleRate: number;
} {
  const sampleRate = Math.max(16000, Math.min(48000, Math.round(params.sampleRate || 24000)));
  const pauseSec = Math.max(0, Math.min(0.4, params.interShotPauseSec ?? 0.15));
  const shots = params.shots.length > 0 ? params.shots : [{ text: 'Studio narration', durationSec: 2.0 }];

  const shotBuffers: Float32Array[] = [];
  const shotAudioDurationsSec: number[] = [];
  const shotTurnTimingsSec: ShotDialogueTurnTiming[][] = [];

  const renderSpokenSegment = (
    rawText: string,
    durSec: number,
    speaker: 'male' | 'female',
    profile?: BlueprintVoiceProfile,
    minDurationSec = 0.45,
  ): Float32Array => {
    const clean = sanitizeScriptForTts(rawText, { preserveSsmlBreaks: false });
    const words = clean.split(/\s+/).filter(Boolean);
    const numSamples = Math.max(Math.round(sampleRate * minDurationSec), Math.round(sampleRate * durSec));
    const buf = new Float32Array(numSamples);
    if (!clean) return buf;

    const normProfile = normalizeVoiceProfileAlias(profile);
    const baseF0 =
      normProfile === 'child_voice'
        ? 248
        : normProfile === 'female_bright'
          ? 214
          : normProfile === 'female_warm' || speaker === 'female'
            ? 194
            : normProfile === 'male_elder'
              ? 106
              : normProfile === 'male_youth'
                ? 138
                : 118;

    // Gentle low-pass filter cutoff strictly within 800Hz–1300Hz so offline fallback audio sounds
    // warm, smooth, and natural rather than harsh/buzzy/robotic.
    const lpfCutoffHz = Math.max(
      800,
      Math.min(
        1300,
        normProfile === 'child_voice'
          ? 1240
          : normProfile === 'female_bright'
            ? 1220
            : normProfile === 'female_warm' || speaker === 'female'
              ? 1140
              : normProfile === 'male_elder'
                ? 920
                : 1020,
      ),
    );
    // 2-pole Butterworth biquad low-pass filter coefficients
    const omega = (2 * Math.PI * lpfCutoffHz) / sampleRate;
    const sinW = Math.sin(omega);
    const cosW = Math.cos(omega);
    const alpha = sinW / (2 * Math.SQRT1_2);
    const b0 = (1 - cosW) * 0.5;
    const b1 = 1 - cosW;
    const b2 = (1 - cosW) * 0.5;
    const a0 = 1 + alpha;
    const a1 = -2 * cosW;
    const a2 = 1 - alpha;
    const nb0 = b0 / a0;
    const nb1 = b1 / a0;
    const nb2 = b2 / a0;
    const na1 = a1 / a0;
    const na2 = a2 / a0;

    const syllableCount = Math.max(3, Math.min(48, words.length * 2));
    const syllableSamples = Math.max(1200, Math.floor(numSamples / syllableCount));
    const sylPitchTargets: number[] = [];
    const sylFormant1Targets: number[] = [];
    const sylFormant2Targets: number[] = [];
    for (let s = 0; s <= syllableCount; s++) {
      const code = clean.charCodeAt((s * 3) % clean.length) || 65;
      // Gentle Hindi vowel pitch micro-variation (±3.5%) smoothed between syllables
      const pitchOff = ((code % 5) - 2) * 0.016;
      sylPitchTargets.push(pitchOff);
      // Warm Hindi vowel F1 (420–640Hz) and soft F2 (880–1160Hz) targets
      sylFormant1Targets.push(430 + (code % 5) * 50);
      sylFormant2Targets.push(900 + ((code >> 2) % 4) * 80);
    }

    let phase0 = 0;
    let phaseF1 = 0;
    let phaseF2 = 0;
    // Biquad filter delay states (cascaded soft 2-stage low-pass for silky roll-off above 1.1kHz)
    let x1a = 0;
    let x2a = 0;
    let y1a = 0;
    let y2a = 0;
    let x1b = 0;
    let x2b = 0;
    let y1b = 0;
    let y2b = 0;

    for (let i = 0; i < numSamples; i++) {
      const phrasePos = i / Math.max(1, numSamples - 1);
      const sylIdx = Math.min(syllableCount - 1, Math.floor(i / syllableSamples));
      const localPos = (i % syllableSamples) / syllableSamples;

      // Smooth cubic ease-in-out glide between consecutive syllable pitch & vowel formant targets
      const glide = localPos * localPos * (3 - 2 * localPos);
      const sylPitchOff =
        sylPitchTargets[sylIdx] + (sylPitchTargets[sylIdx + 1] - sylPitchTargets[sylIdx]) * glide;
      const vowelF1 =
        sylFormant1Targets[sylIdx] + (sylFormant1Targets[sylIdx + 1] - sylFormant1Targets[sylIdx]) * glide;
      const vowelF2 =
        sylFormant2Targets[sylIdx] + (sylFormant2Targets[sylIdx + 1] - sylFormant2Targets[sylIdx]) * glide;

      // Smooth raised-cosine syllable envelope (eliminates abrupt clicks & harsh word-gap edges)
      const attack = localPos < 0.22 ? 0.5 - 0.5 * Math.cos((localPos / 0.22) * Math.PI) : 1;
      const release = localPos > 0.72 ? 0.5 + 0.5 * Math.cos(((localPos - 0.72) / 0.28) * Math.PI) : 1;
      const phraseFadeIn = phrasePos < 0.04 ? phrasePos / 0.04 : 1;
      const phraseFadeOut = phrasePos > 0.94 ? Math.max(0, (1 - phrasePos) / 0.06) : 1;
      const env = attack * release * phraseFadeIn * phraseFadeOut;

      // Natural Hindi declarative phrase intonation: soft opening rise, warm arch, gentle ending fall + subtle vibrato
      const phraseArch =
        phrasePos < 0.28
          ? -0.02 + 0.06 * Math.sin((phrasePos / 0.28) * (Math.PI * 0.5))
          : 0.04 - 0.09 * ((phrasePos - 0.28) / 0.72);
      const vibrato = 0.0055 * Math.sin((2 * Math.PI * 4.6 * i) / sampleRate);
      const f0 = baseF0 * (1 + phraseArch + sylPitchOff + vibrato);

      phase0 += (2 * Math.PI * f0) / sampleRate;
      phaseF1 += (2 * Math.PI * vowelF1) / sampleRate;
      phaseF2 += (2 * Math.PI * vowelF2) / sampleRate;

      // Warm glottal + soft vowel-formant voice mix (zero harsh upper overtones)
      const rawSample =
        (Math.sin(phase0) * 0.58 +
          Math.sin(phase0 * 2) * 0.22 +
          Math.sin(phaseF1) * 0.14 +
          Math.sin(phaseF2) * 0.06) *
        env *
        0.30;

      // Apply gentle 2-pole Butterworth low-pass filter (800Hz–1300Hz)
      const stageA = nb0 * rawSample + nb1 * x1a + nb2 * x2a - na1 * y1a - na2 * y2a;
      x2a = x1a;
      x1a = rawSample;
      y2a = y1a;
      y1a = stageA;

      const stageB = nb0 * stageA + nb1 * x1b + nb2 * x2b - na1 * y1b - na2 * y2b;
      x2b = x1b;
      x1b = stageA;
      y2b = y1b;
      y1b = stageB;

      buf[i] = Math.max(-0.88, Math.min(0.88, stageB));
    }
    return buf;
  };

  for (let sIdx = 0; sIdx < shots.length; sIdx++) {
    const shot = shots[sIdx];
    const interPauseAfter = sIdx < shots.length - 1 ? pauseSec : 0;
    const hasExplicitDur =
      typeof shot.durationSec === 'number' && Number.isFinite(shot.durationSec) && shot.durationSec >= 0.8;
    const shotAutoExtend = shot.autoExtendDuration ?? params.autoExtendDuration ?? false;
    const slotBudget = hasExplicitDur ? Math.max(0.45, shot.durationSec! - interPauseAfter) : 0;

    const validTurns = (shot.dialogueTurns || []).filter(
      (t) => t && typeof t.text === 'string' && sanitizeScriptForTts(t.text, { preserveSsmlBreaks: false }).length > 0,
    );

    if (validTurns.length > 0) {
      const distinctLeadNarr = extractDistinctShotNarration(shot.text || '', validTurns);
      const isHighTurnShot = validTurns.length >= 10;
      const minSegSec = isHighTurnShot ? 0.1 : 0.45;
      const leadNarrNaturalDur = distinctLeadNarr
        ? Math.max(0.45, Math.min(6.0, distinctLeadNarr.split(/\s+/).filter(Boolean).length / 2.6 + 0.25))
        : 0;
      const leadNarrPauseDur = distinctLeadNarr ? 0.18 : 0;

      const naturalTurnDurs: number[] = [];
      const naturalGapDurs: number[] = [];
      for (let ti = 0; ti < validTurns.length; ti++) {
        const turn = validTurns[ti];
        const cleanTurn = sanitizeScriptForTts(turn.text, { preserveSsmlBreaks: false });
        const wordCount = Math.max(1, cleanTurn.split(/\s+/).filter(Boolean).length);
        naturalTurnDurs.push(
          isHighTurnShot
            ? Math.max(0.22, Math.min(4.0, wordCount / 3.0 + 0.12))
            : Math.max(0.55, Math.min(7.0, wordCount / 2.6 + 0.25)),
        );
        naturalGapDurs.push(
          ti < validTurns.length - 1
            ? Math.max(isHighTurnShot ? 0.02 : 0.06, Math.min(0.6, turn.pauseAfterSec ?? 0.18))
            : 0,
        );
      }
      const naturalTotalSec =
        leadNarrNaturalDur +
        leadNarrPauseDur +
        naturalTurnDurs.reduce((a, b) => a + b, 0) +
        naturalGapDurs.reduce((a, b) => a + b, 0);
      const fitScale =
        hasExplicitDur && !shotAutoExtend && naturalTotalSec > slotBudget
          ? Math.max(isHighTurnShot ? 0.08 : 0.2, slotBudget / Math.max(0.1, naturalTotalSec))
          : 1;

      const turnBuffers: Float32Array[] = [];
      const timings: ShotDialogueTurnTiming[] = [];
      let cursorSec = 0;

      if (distinctLeadNarr) {
        const narrSpeaker: 'male' | 'female' =
          shot.speaker === 'female' ||
          normalizeVoiceProfileAlias(shot.voiceProfile) === 'female_warm' ||
          normalizeVoiceProfileAlias(shot.voiceProfile) === 'female_bright'
            ? 'female'
            : 'male';
        const narrDur = Math.max(minSegSec, leadNarrNaturalDur * fitScale);
        const narrSeg = renderSpokenSegment(distinctLeadNarr, narrDur, narrSpeaker, shot.voiceProfile, minSegSec);
        turnBuffers.push(narrSeg);
        cursorSec += narrSeg.length / sampleRate;
        const narrGapSamples = Math.round(Math.max(0.03, leadNarrPauseDur * fitScale) * sampleRate);
        turnBuffers.push(new Float32Array(narrGapSamples));
        cursorSec += narrGapSamples / sampleRate;
      }

      for (let ti = 0; ti < validTurns.length; ti++) {
        const turn = validTurns[ti];
        const cleanTurn = sanitizeScriptForTts(turn.text, { preserveSsmlBreaks: false });
        const turnDur = Math.max(minSegSec, naturalTurnDurs[ti] * fitScale);
        const turnSpeaker: 'male' | 'female' =
          turn.speaker === 'female' ||
          normalizeVoiceProfileAlias(turn.voiceProfile) === 'female_warm' ||
          normalizeVoiceProfileAlias(turn.voiceProfile) === 'female_bright'
            ? 'female'
            : 'male';
        const seg = renderSpokenSegment(cleanTurn, turnDur, turnSpeaker, turn.voiceProfile, minSegSec);
        turnBuffers.push(seg);
        const segDurSec = seg.length / sampleRate;
        const startSec = Number(cursorSec.toFixed(3));
        const endSec = Number((cursorSec + segDurSec).toFixed(3));
        timings.push({
          speakerId: turn.speakerId || `speaker_${ti + 1}`,
          startSec,
          endSec,
          voicedStartSec: startSec,
          voicedEndSec: endSec,
          text: cleanTurn,
        });
        cursorSec += segDurSec;
        if (ti < validTurns.length - 1) {
          const gapSec = Math.max(isHighTurnShot ? 0.015 : 0.03, naturalGapDurs[ti] * fitScale);
          const gapSamples = Math.round(gapSec * sampleRate);
          turnBuffers.push(new Float32Array(gapSamples));
          cursorSec += gapSamples / sampleRate;
        }
      }
      const rawLen = turnBuffers.reduce((acc, b) => acc + b.length, 0);
      const targetLen =
        hasExplicitDur && !shotAutoExtend ? Math.max(1, Math.round(slotBudget * sampleRate)) : rawLen;
      const mergedShot = new Float32Array(targetLen);
      if (rawLen > targetLen && targetLen > 0) {
        const scale = targetLen / rawLen;
        let off = 0;
        for (const tb of turnBuffers) {
          const scaledLen = Math.max(0, Math.min(targetLen - off, Math.round(tb.length * scale)));
          if (scaledLen <= 0) continue;
          const step = tb.length / scaledLen;
          for (let j = 0; j < scaledLen; j++) {
            mergedShot[off + j] = tb[Math.min(tb.length - 1, Math.floor(j * step))];
          }
          off += scaledLen;
        }
        for (const tt of timings) {
          tt.startSec = Number((tt.startSec * scale).toFixed(3));
          tt.endSec = Number((tt.endSec * scale).toFixed(3));
          tt.voicedStartSec = Number((tt.voicedStartSec * scale).toFixed(3));
          tt.voicedEndSec = Number((tt.voicedEndSec * scale).toFixed(3));
        }
      } else {
        let off = 0;
        for (const tb of turnBuffers) {
          if (off >= targetLen) break;
          const copyLen = Math.min(tb.length, targetLen - off);
          mergedShot.set(copyLen === tb.length ? tb : tb.subarray(0, copyLen), off);
          off += copyLen;
        }
      }
      shotBuffers.push(mergedShot);
      shotAudioDurationsSec.push(Number((mergedShot.length / sampleRate).toFixed(4)));
      shotTurnTimingsSec.push(timings);
    } else {
      const cleanShot = sanitizeScriptForTts(shot.text || '', { preserveSsmlBreaks: false });
      const wordCount = cleanShot ? cleanShot.split(/\s+/).filter(Boolean).length : 0;
      const estimatedDur = hasExplicitDur
        ? !shotAutoExtend
          ? slotBudget
          : Math.max(slotBudget, wordCount / 2.6 + 0.35)
        : Math.max(1.2, wordCount / 2.6 + 0.35);
      const speaker: 'male' | 'female' =
        shot.speaker === 'female' ||
        normalizeVoiceProfileAlias(shot.voiceProfile) === 'female_warm' ||
        normalizeVoiceProfileAlias(shot.voiceProfile) === 'female_bright'
          ? 'female'
          : 'male';
      const seg = renderSpokenSegment(cleanShot, estimatedDur, speaker, shot.voiceProfile);
      shotBuffers.push(seg);
      shotAudioDurationsSec.push(Number((seg.length / sampleRate).toFixed(4)));
      shotTurnTimingsSec.push([]);
    }
  }

  const pauseSamples = Math.round(pauseSec * sampleRate);
  const totalSamples =
    shotBuffers.reduce((acc, b) => acc + b.length, 0) +
    Math.max(0, shotBuffers.length - 1) * pauseSamples;
  const master = new Float32Array(Math.max(1, totalSamples));
  let offset = 0;
  for (let i = 0; i < shotBuffers.length; i++) {
    master.set(shotBuffers[i], offset);
    offset += shotBuffers[i].length;
    if (i < shotBuffers.length - 1 && pauseSamples > 0) {
      offset += pauseSamples;
    }
  }

  const blob = encodeFloat32MonoToWavBlob(master, sampleRate);
  const durationSec = Number((master.length / sampleRate).toFixed(3));
  return {
    blob,
    durationSec,
    shotAudioDurationsSec,
    shotTurnTimingsSec,
    sampleRate,
  };
}

export interface AutoBlueprintFreeVoiceResult {
  audioBlob: Blob | null;
  durationSec: number;
  shotAudioDurationsSec: number[];
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][];
  voiceIdUsed: FreeHindiVoiceId;
  providerLabel: string;
  voiceLabel: string;
  usedOfflineFallback: boolean;
  statusState: 'ready' | 'fallback' | 'failed' | 'skipped_silent';
  statusBadge: string;
  failureReason?: string;
}

/**
 * Automatically synthesizes per-shot Free Voice narration/dialogue for a Blueprint storyboard
 * whenever MP4 Studio exports without a pre-generated or uploaded voice AudioBuffer.
 * - Supports both `dialogueTurns[]` and `shot.narration`
 * - Normalizes `voiceMode` (e.g. `hi_dialogue_swara_madhur`) and `voiceProfile` aliases (`female_soft` -> `female_warm`)
 * - Zero API key required; falls back to real playable PCM/WAV vocal cadence if offline/network blocks free TTS
 * - Always emits an explicit `statusBadge` (`"Free Voice Track Ready"` vs `"Voice Synthesis Failed: <reason>"`)
 */
export async function autoSynthesizeBlueprintFreeVoice(params: {
  shots: Array<{
    narration?: string;
    caption?: string;
    durationSec?: number;
    holdEndSec?: number;
    autoExtendDuration?: boolean;
    speaker?: 'male' | 'female';
    speakerId?: string;
    characterId?: string;
    characterName?: string;
    voiceProfile?: string;
    voicePitch?: number;
    voiceRate?: number;
    dialogueTurns?: Array<{
      text: string;
      speaker?: 'male' | 'female';
      speakerId?: string;
      speakerCharacterId?: string;
      characterName?: string;
      voiceProfile?: string;
      voicePitch?: number;
      voiceRate?: number;
      pauseAfterSec?: number;
    }>;
  }>;
  narrationText?: string;
  language?: string;
  voiceMode?: string | null;
  autoExtendDuration?: boolean;
  apiKeys?: ApiKeyEntry[];
  allowOfflineVocalFallback?: boolean;
  onStatus?: (msg: string) => void;
  signal?: AbortSignal;
  /** Optional dependency injection hook for deterministic unit tests */
  customSynthesizer?: (
    synthParams: Parameters<typeof generateFreeUnlimitedHindiVoice>[0],
  ) => Promise<FreeHindiVoiceResult>;
}): Promise<AutoBlueprintFreeVoiceResult> {
  const {
    shots,
    narrationText = '',
    language,
    voiceMode,
    autoExtendDuration = false,
    apiKeys,
    allowOfflineVocalFallback = true,
    onStatus,
    signal,
    customSynthesizer,
  } = params;

  const shotTexts: string[] = [];
  const shotVoiceSpecs: ShotCharacterVoiceInput[] = [];
  const shotHoldEndSecs: number[] = [];
  const shotFallbackDurationsSec: number[] = [];
  const shotAutoExtendFlags: boolean[] = [];
  let hasDialogueTurns = false;

  for (let i = 0; i < shots.length; i++) {
    const s = shots[i] || {};
    const normalizedProfile = normalizeVoiceProfileAlias(s.voiceProfile);
    const normalizedTurns = Array.isArray(s.dialogueTurns)
      ? s.dialogueTurns
          .filter((t) => t && typeof t.text === 'string' && t.text.trim().length > 0)
          .map((t) => {
            const turnNormProfile = normalizeVoiceProfileAlias(t.voiceProfile);
            return {
              text: t.text.trim(),
              speaker:
                t.speaker ||
                (turnNormProfile === 'female_warm' || turnNormProfile === 'female_bright'
                  ? ('female' as const)
                  : undefined),
              speakerId: t.speakerId || t.speakerCharacterId,
              speakerCharacterId: t.speakerCharacterId || t.speakerId,
              characterName: t.characterName,
              voiceProfile: turnNormProfile,
              voicePitch: t.voicePitch,
              voiceRate: t.voiceRate,
              pauseAfterSec: t.pauseAfterSec,
            };
          })
      : undefined;

    if (normalizedTurns && normalizedTurns.length > 0) {
      hasDialogueTurns = true;
    }

    const turnJoined = normalizedTurns ? normalizedTurns.map((t) => t.text).join(' ') : '';
    const spoken = sanitizeScriptForTts(s.narration || turnJoined || s.caption || '', {
      preserveSsmlBreaks: false,
    });
    shotTexts.push(spoken);
    shotHoldEndSecs.push(Math.max(0, Math.min(4, Number(s.holdEndSec ?? 0) || 0)));
    shotFallbackDurationsSec.push(Math.max(0.8, Math.min(180, Number(s.durationSec ?? 2.5) || 2.5)));
    shotAutoExtendFlags.push(Boolean(s.autoExtendDuration ?? autoExtendDuration));

    shotVoiceSpecs.push({
      shotIndex: i,
      speaker:
        s.speaker ||
        (normalizedProfile === 'female_warm' || normalizedProfile === 'female_bright'
          ? 'female'
          : undefined),
      speakerCharacterId: s.speakerId || s.characterId,
      characterId: s.characterId || s.speakerId,
      characterName: s.characterName,
      voiceProfile: normalizedProfile,
      voicePitch: s.voicePitch,
      voiceRate: s.voiceRate,
      autoExtendDuration: Boolean(s.autoExtendDuration ?? autoExtendDuration),
      ...(normalizedTurns && normalizedTurns.length > 0 ? { dialogueTurns: normalizedTurns } : {}),
    });
  }

  const combinedText =
    sanitizeScriptForTts(narrationText, { preserveSsmlBreaks: false }) ||
    shotTexts.filter(Boolean).join(' ').trim();

  const resolvedVoiceId = normalizeFreeVoiceModeId(voiceMode, {
    hasDialogue: hasDialogueTurns || /\[\s*(?:female|male)\s*\]/i.test(narrationText),
    language,
    voiceProfile: shotVoiceSpecs.find((sp) => sp.voiceProfile)?.voiceProfile,
  });

  if (!combinedText) {
    return {
      audioBlob: null,
      durationSec: 0,
      shotAudioDurationsSec: [],
      voiceIdUsed: resolvedVoiceId,
      providerLabel: 'Silent Blueprint',
      voiceLabel: 'No Spoken Text',
      usedOfflineFallback: false,
      statusState: 'skipped_silent',
      statusBadge: 'Silent Visuals (No Spoken Narration)',
    };
  }

  const synthFn = customSynthesizer || generateFreeUnlimitedHindiVoice;
  const offlineLocalOnlyMode = !customSynthesizer && loadOfflineLocalOnlyMode();
  const isOfflineEnv =
    offlineLocalOnlyMode ||
    (!customSynthesizer && typeof navigator !== 'undefined' && navigator.onLine === false);

  if (!isOfflineEnv) {
    try {
      const res = await synthFn({
        text: narrationText.trim() || combinedText,
        shotTexts,
        shotVoiceSpecs,
        shotHoldEndSecs,
        shotFallbackDurationsSec,
        autoExtendDuration,
        shotAutoExtendFlags,
        language,
        voiceId: resolvedVoiceId,
        apiKeys,
        onStatus,
        signal,
      });
      if (res && res.blob && res.blob.size > 44) {
        return {
          audioBlob: res.blob,
          durationSec: res.durationSec || shotFallbackDurationsSec.reduce((a, b) => a + b, 0),
          shotAudioDurationsSec: res.shotAudioDurationsSec || [],
          shotTurnTimingsSec: res.shotTurnTimingsSec,
          voiceIdUsed: resolvedVoiceId,
          providerLabel: res.providerLabel,
          voiceLabel: res.voiceLabel,
          usedOfflineFallback: false,
          statusState: 'ready',
          statusBadge: 'Free Voice Track Ready',
        };
      }
      throw new Error('Free Voice TTS returned empty audio blob.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      const reason = err instanceof Error ? err.message : 'Free TTS endpoint unreachable';
      if (!allowOfflineVocalFallback) {
        return {
          audioBlob: null,
          durationSec: 0,
          shotAudioDurationsSec: [],
          voiceIdUsed: resolvedVoiceId,
          providerLabel: 'Free Voice Failed',
          voiceLabel: resolvedVoiceId,
          usedOfflineFallback: false,
          statusState: 'failed',
          statusBadge: `Voice Synthesis Failed: ${reason}`,
          failureReason: reason,
        };
      }

      // Offline/Network blocked free TTS -> synthesize real playable PCM WAV cadence vocal track
      onStatus?.(
        `Free cloud TTS unavailable (${reason}) — synthesizing playable offline PCM vocal track...`,
      );
      const lockMaleOffline = EXPLICIT_MALE_FREE_VOICE_IDS.has(resolvedVoiceId);
      const offline = synthesizeOfflineCadenceVocalWavBlob({
        autoExtendDuration,
        shots: shotTexts.map((txt, idx) => ({
          text: txt,
          durationSec: shotFallbackDurationsSec[idx],
          autoExtendDuration: shotAutoExtendFlags[idx],
          speaker: lockMaleOffline ? 'male' : shotVoiceSpecs[idx]?.speaker,
          voiceProfile:
            lockMaleOffline && shotVoiceSpecs[idx]?.speaker === 'female'
              ? 'male_deep'
              : shotVoiceSpecs[idx]?.voiceProfile,
          dialogueTurns: shotVoiceSpecs[idx]?.dialogueTurns?.map((t) => ({
            text: t.text,
            speaker: lockMaleOffline
              ? t.speaker === 'female' ||
                t.voiceProfile === 'female_warm' ||
                t.voiceProfile === 'female_bright'
                ? ('female' as const)
                : ('male' as const)
              : t.speaker,
            speakerId: t.speakerId,
            voiceProfile: t.voiceProfile,
            pauseAfterSec: t.pauseAfterSec,
          })),
        })),
      });
      return {
        audioBlob: offline.blob,
        durationSec: offline.durationSec,
        shotAudioDurationsSec: offline.shotAudioDurationsSec,
        shotTurnTimingsSec: hasDialogueTurns ? offline.shotTurnTimingsSec : undefined,
        voiceIdUsed: resolvedVoiceId,
        providerLabel: 'Offline PCM Cadence Vocal Fallback (16-bit WAV)',
        voiceLabel: 'Offline Vocal Track',
        usedOfflineFallback: true,
        statusState: 'fallback',
        statusBadge: `Free Voice Track Ready — Offline Vocal Fallback Active (${reason})`,
        failureReason: reason,
      };
    }
  }

  // Browser explicitly offline
  if (allowOfflineVocalFallback) {
    const lockMaleOffline = EXPLICIT_MALE_FREE_VOICE_IDS.has(resolvedVoiceId);
    const offline = synthesizeOfflineCadenceVocalWavBlob({
      autoExtendDuration,
      shots: shotTexts.map((txt, idx) => ({
        text: txt,
        durationSec: shotFallbackDurationsSec[idx],
        autoExtendDuration: shotAutoExtendFlags[idx],
        speaker: lockMaleOffline ? 'male' : shotVoiceSpecs[idx]?.speaker,
        voiceProfile:
          lockMaleOffline && shotVoiceSpecs[idx]?.speaker === 'female'
            ? 'male_deep'
            : shotVoiceSpecs[idx]?.voiceProfile,
        dialogueTurns: shotVoiceSpecs[idx]?.dialogueTurns?.map((t) => ({
          text: t.text,
          speaker: lockMaleOffline
            ? t.speaker === 'female' ||
              t.voiceProfile === 'female_warm' ||
              t.voiceProfile === 'female_bright'
              ? ('female' as const)
              : ('male' as const)
            : t.speaker,
          speakerId: t.speakerId,
          voiceProfile: t.voiceProfile,
          pauseAfterSec: t.pauseAfterSec,
        })),
      })),
    });
    return {
      audioBlob: offline.blob,
      durationSec: offline.durationSec,
      shotAudioDurationsSec: offline.shotAudioDurationsSec,
      shotTurnTimingsSec: hasDialogueTurns ? offline.shotTurnTimingsSec : undefined,
      voiceIdUsed: resolvedVoiceId,
      providerLabel: 'Offline PCM Cadence Vocal Fallback (16-bit WAV)',
      voiceLabel: 'Offline Vocal Track',
      usedOfflineFallback: true,
      statusState: 'fallback',
      statusBadge: 'Free Voice Track Ready — Offline Vocal Fallback Active',
      failureReason: 'Network offline',
    };
  }

  return {
    audioBlob: null,
    durationSec: 0,
    shotAudioDurationsSec: [],
    voiceIdUsed: resolvedVoiceId,
    providerLabel: 'Free Voice Failed',
    voiceLabel: resolvedVoiceId,
    usedOfflineFallback: false,
    statusState: 'failed',
    statusBadge: 'Voice Synthesis Failed: Network offline',
    failureReason: 'Network offline',
  };
}

/**
 * Optional 100% offline browser SpeechSynthesis quick audition helper.
 * Strictly strips all tags first and NEVER lowers pitch of a female hi-IN voice to fake a male voice.
 */
export function speakBrowserPreviewFallback(
  rawText: string,
  lang: 'hi-IN' | 'en-IN' = 'hi-IN',
  preferredGender?: 'male' | 'female',
  opts?: {
    voicePitch?: number;
    voiceRate?: number;
    voiceProfile?: BlueprintVoiceProfile;
  },
): { ok: boolean; error?: string } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { ok: false, error: 'Browser SpeechSynthesis is not supported in this browser.' };
  }
  const clean = sanitizeScriptForTts(rawText, { preserveSsmlBreaks: false });
  if (!clean) {
    return { ok: false, error: 'Script is empty after removing non-spoken tags.' };
  }
  try {
    globalMediaManager.notifyPlay('speech');
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = /[\u0900-\u097F]/.test(clean) ? 'hi-IN' : lang;

    const profileDefaults = opts?.voiceProfile
      ? VOICE_PROFILE_DEFAULTS[opts.voiceProfile]
      : undefined;
    const defaultPitchByGender =
      preferredGender === 'female' ? 1.12 : preferredGender === 'male' ? 0.92 : 1.0;
    utter.rate =
      typeof opts?.voiceRate === 'number' && Number.isFinite(opts.voiceRate)
        ? clampNaturalVoiceRate(opts.voiceRate)
        : profileDefaults?.defaultRate ?? (preferredGender === 'female' ? 0.96 : 0.98);
    utter.pitch =
      typeof opts?.voicePitch === 'number' && Number.isFinite(opts.voicePitch)
        ? clampNaturalVoicePitch(opts.voicePitch)
        : profileDefaults?.defaultPitch ?? defaultPitchByGender;

    const voices = window.speechSynthesis.getVoices();
    const langPrefix = utter.lang.slice(0, 2).toLowerCase();
    const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));

    let chosen: SpeechSynthesisVoice | undefined;
    if (preferredGender === 'male') {
      // Strictly prefer genuine Hindi/Indian male voices before any female voice fallback
      const maleSel = selectBrowserHindiVoiceWithFallback(voices, 'male');
      if (maleSel.usedMaleToFemaleFallback && maleSel.warning) {
        console.warn(maleSel.warning);
        // Never pitch-shift a female fallback down artificially
        utter.pitch = Math.max(1.0, utter.pitch);
      }
      chosen =
        maleSel.voice ||
        langVoices.find((v) => /\b(male|madhur|hemant|ravi|prabhat)\b/i.test(v.name) && !FEMALE_VOICE_EXCLUDE_RE.test(v.name)) ||
        voices.find((v) => /\b(male|madhur|hemant|ravi|prabhat)\b/i.test(v.name) && !FEMALE_VOICE_EXCLUDE_RE.test(v.name));
      if (!chosen) {
        return {
          ok: false,
          error:
            'No genuine male voice installed on this device. Use Neural Male — Madhur (hi-IN-MadhurNeural / Gemini Charon) instead.',
        };
      }
    } else if (preferredGender === 'female') {
      // Prioritize high-quality Indian Female Neural Hindi voices (Google हिन्दी -> Microsoft Swara -> Neerja)
      chosen =
        findBestBrowserHindiVoice('female') ||
        findBestBrowserIndianFemaleVoice() ||
        langVoices.find((v) => /\b(female|swara|kalpana|neerja|lekha)\b/i.test(v.name)) ||
        langVoices[0] ||
        voices[0];
    } else {
      chosen = findBestBrowserHindiVoice() || langVoices[0] || voices[0];
    }

    if (chosen) utter.voice = chosen;
    window.speechSynthesis.speak(utter);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Browser speech playback failed.',
    };
  }
}


