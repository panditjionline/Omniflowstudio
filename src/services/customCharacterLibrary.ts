/**
 * OmniFlow Studio Character Presets & Custom 2D Sprite Library
 *
 * 1. Provides 10 built-in studio-grade layered character presets (`characterPreset`)
 *    that cleanly merge underneath explicit JSON character overrides.
 * 2. Provides localStorage-persisted Custom Character Library for uploaded PNG/WebP
 *    sprites (auto-resized & compressed safely under 400KB with alpha transparency),
 *    reusable across all shots via `characterId` or `spriteUrl`, and portable inside
 *    preset JSON exports/imports.
 */

import {
  BLUEPRINT_CHARACTER_PRESETS,
  BlueprintCharacterPreset,
  BlueprintCharacterSpec,
  BlueprintVoiceProfile,
} from './mp4DirectorService';

export const CUSTOM_CHARACTER_LIBRARY_STORAGE_KEY = 'omniflow_custom_character_library_v1';
export const ACTIVE_CUSTOM_CHARACTER_OVERRIDE_KEY = 'omniflow_active_custom_char_override_v1';
export const ACTIVE_CUSTOM_CHARACTER_ENABLED_KEY = 'omniflow_active_custom_char_enabled_v1';
export const ALL_CUSTOM_LIBRARY_AUTO_ID = '__all_library__';
export const CUSTOM_CHARACTER_OVERRIDE_EVENT = 'omniflow:custom-character-override-changed';
export const MAX_CUSTOM_SPRITE_BYTES = 400 * 1024; // 400KB safety cap
export const MAX_CUSTOM_CHARACTERS = 40;

export interface GroupedSavedCustomCharacter {
  baseId: string;
  name: string;
  previewUrl: string;
  poseCount: number;
  poseLabels: string[];
  defaultScale: number;
  voiceProfile?: BlueprintVoiceProfile;
  allUrls: string[];
}

export interface CharacterPresetCatalogItem {
  id: BlueprintCharacterPreset;
  label: string;
  tagline: string;
  accent: string;
  spec: Partial<BlueprintCharacterSpec>;
}

export const CHARACTER_PRESET_SPECS: Record<
  BlueprintCharacterPreset,
  Partial<BlueprintCharacterSpec>
> = {
  vedic_acharya: {
    role: 'sage',
    style: 'illustrated',
    outfitType: 'kurta',
    topColor: '#F59E0B',
    bottomColor: '#FFF3CD',
    accentColor: '#F59E0B',
    hairStyle: 'traditional_shikha',
    hairColor: '#1C1917',
    beardStyle: 'none',
    ageGroup: 'elder',
    bodyBuild: 'average',
    skinTone: 'wheatish',
    voiceProfile: 'male_elder',
    scale: 1.08,
    appearance: {
      gender: 'male',
      ageGroup: 'elder',
      outfitType: 'kurta',
      hairStyle: 'traditional_shikha',
      hairColor: '#1C1917',
      beardStyle: 'none',
      accessory: 'tilak',
    },
  },
  modern_jyotish: {
    role: 'educator',
    style: 'illustrated',
    outfitType: 'kurta_pajama',
    topColor: '#B45309',
    bottomColor: '#F8FAFC',
    accentColor: '#F59E0B',
    hairStyle: 'short',
    hairColor: '#1E293B',
    beardStyle: 'stubble',
    eyewear: 'glasses',
    ageGroup: 'adult',
    bodyBuild: 'average',
    skinTone: 'wheatish',
    voiceProfile: 'male_deep',
    scale: 1.04,
    appearance: {
      gender: 'male',
      ageGroup: 'adult',
      outfitType: 'kurta_pajama',
      hairStyle: 'short',
      beardStyle: 'stubble',
      accessory: 'tilak',
    },
  },
  anime_hero: {
    role: 'seeker',
    style: 'anime',
    outfitType: 'hoodie',
    topColor: '#1D4ED8',
    bottomColor: '#1E293B',
    accentColor: '#38BDF8',
    hairStyle: 'spiky',
    hairColor: '#0F172A',
    beardStyle: 'none',
    ageGroup: 'youth',
    bodyBuild: 'athletic',
    skinTone: 'fair',
    voiceProfile: 'male_youth',
    scale: 1.02,
    appearance: {
      gender: 'male',
      ageGroup: 'youth',
      outfitType: 'hoodie',
      hairStyle: 'spiky',
      hairColor: '#0F172A',
      beardStyle: 'none',
      eyeColor: '#2563EB',
    },
  },
  anime_student: {
    role: 'student',
    style: 'anime',
    outfitType: 'school_uniform',
    topColor: '#1E3A8A',
    bottomColor: '#334155',
    accentColor: '#F59E0B',
    hairStyle: 'medium',
    hairColor: '#1E1B4B',
    beardStyle: 'none',
    eyewear: 'glasses',
    ageGroup: 'teen',
    bodyBuild: 'slim',
    skinTone: 'fair',
    voiceProfile: 'male_youth',
    scale: 0.92,
    appearance: {
      gender: 'male',
      ageGroup: 'teen',
      outfitType: 'school_uniform',
      hairStyle: 'medium',
      hairColor: '#1E1B4B',
      beardStyle: 'none',
      eyeColor: '#3B82F6',
    },
  },
  curious_child: {
    role: 'student',
    style: 'chibi',
    outfitType: 'casual_tshirt',
    topColor: '#F97316',
    bottomColor: '#1D4ED8',
    accentColor: '#FACC15',
    hairStyle: 'short',
    hairColor: '#1C1917',
    beardStyle: 'none',
    ageGroup: 'child',
    bodyBuild: 'slim',
    skinTone: 'wheatish',
    voiceProfile: 'child_voice',
    scale: 0.72,
    appearance: {
      gender: 'male',
      ageGroup: 'child',
      outfitType: 'casual_tshirt',
      hairStyle: 'short',
      hairColor: '#1C1917',
      beardStyle: 'none',
    },
  },
  indian_householder: {
    role: 'seeker',
    style: 'illustrated',
    outfitType: 'kurta_pajama',
    topColor: '#0F766E',
    bottomColor: '#F1F5F9',
    accentColor: '#F59E0B',
    hairStyle: 'short',
    hairColor: '#292524',
    beardStyle: 'mustache',
    ageGroup: 'adult',
    bodyBuild: 'average',
    skinTone: 'wheatish',
    voiceProfile: 'male_deep',
    scale: 1.02,
    appearance: {
      gender: 'male',
      ageGroup: 'adult',
      outfitType: 'kurta_pajama',
      hairStyle: 'short',
      beardStyle: 'mustache',
    },
  },
  corporate_mentor: {
    role: 'founder',
    style: 'illustrated',
    outfitType: 'formal_suit',
    topColor: '#1E293B',
    bottomColor: '#0F172A',
    accentColor: '#38BDF8',
    hairStyle: 'short',
    hairColor: '#334155',
    beardStyle: 'stubble',
    eyewear: 'glasses',
    ageGroup: 'elder',
    bodyBuild: 'average',
    skinTone: 'wheatish',
    voiceProfile: 'male_deep',
    scale: 1.08,
    appearance: {
      gender: 'male',
      ageGroup: 'elder',
      outfitType: 'formal_suit',
      hairStyle: 'short',
      hairColor: '#334155',
      beardStyle: 'stubble',
    },
  },
  female_seeker: {
    role: 'seeker',
    style: 'illustrated',
    outfitType: 'saree',
    topColor: '#9D174D',
    bottomColor: '#831843',
    accentColor: '#F59E0B',
    hairStyle: 'long',
    hairColor: '#1C1917',
    beardStyle: 'none',
    ageGroup: 'adult',
    bodyBuild: 'slim',
    skinTone: 'wheatish',
    voiceProfile: 'female_warm',
    scale: 0.96,
    appearance: {
      gender: 'female',
      ageGroup: 'adult',
      outfitType: 'saree',
      hairStyle: 'long',
      hairColor: '#1C1917',
      beardStyle: 'none',
    },
  },
  young_entrepreneur: {
    role: 'founder',
    style: 'anime',
    outfitType: 'suit',
    topColor: '#0F172A',
    bottomColor: '#1E293B',
    accentColor: '#10B981',
    hairStyle: 'medium',
    hairColor: '#18181B',
    beardStyle: 'none',
    ageGroup: 'youth',
    bodyBuild: 'athletic',
    skinTone: 'wheatish',
    voiceProfile: 'male_youth',
    scale: 1.02,
    appearance: {
      gender: 'male',
      ageGroup: 'youth',
      outfitType: 'suit',
      hairStyle: 'medium',
      hairColor: '#18181B',
      beardStyle: 'none',
    },
  },
  narrator_host: {
    role: 'narrator',
    style: 'illustrated',
    outfitType: 'suit',
    topColor: '#1E3A5F',
    bottomColor: '#0F172A',
    accentColor: '#F59E0B',
    hairStyle: 'short',
    hairColor: '#1E293B',
    beardStyle: 'none',
    ageGroup: 'adult',
    bodyBuild: 'average',
    skinTone: 'wheatish',
    voiceProfile: 'male_deep',
    scale: 1.04,
    appearance: {
      gender: 'male',
      ageGroup: 'adult',
      outfitType: 'suit',
      hairStyle: 'short',
      beardStyle: 'none',
    },
  },
};

export const CHARACTER_PRESET_CATALOG: readonly CharacterPresetCatalogItem[] = [
  {
    id: 'vedic_acharya',
    label: 'Vedic Acharya',
    tagline: 'Saffron kurta, golden uttariya, dhoti, tilak & shikha',
    accent: '#F59E0B',
    spec: CHARACTER_PRESET_SPECS.vedic_acharya,
  },
  {
    id: 'modern_jyotish',
    label: 'Modern Jyotish',
    tagline: 'Amber kurta-pajama, glasses, tilak & warm scholar look',
    accent: '#D97706',
    spec: CHARACTER_PRESET_SPECS.modern_jyotish,
  },
  {
    id: 'anime_hero',
    label: 'Anime Hero',
    tagline: 'Layered anime hair, athletic hoodie & bright iris glow',
    accent: '#38BDF8',
    spec: CHARACTER_PRESET_SPECS.anime_hero,
  },
  {
    id: 'anime_student',
    label: 'Anime Student',
    tagline: 'School blazer uniform, glasses & expressive anime eyes',
    accent: '#60A5FA',
    spec: CHARACTER_PRESET_SPECS.anime_student,
  },
  {
    id: 'curious_child',
    label: 'Curious Child',
    tagline: 'Chibi kid proportions (scale 0.72), bright tee & child voice',
    accent: '#F97316',
    spec: CHARACTER_PRESET_SPECS.curious_child,
  },
  {
    id: 'indian_householder',
    label: 'Indian Householder',
    tagline: 'Teal kurta-pajama, neat mustache & relatable family vibe',
    accent: '#14B8A6',
    spec: CHARACTER_PRESET_SPECS.indian_householder,
  },
  {
    id: 'corporate_mentor',
    label: 'Corporate Mentor',
    tagline: 'Executive slate suit, silver-dark hair & tall elder stance',
    accent: '#38BDF8',
    spec: CHARACTER_PRESET_SPECS.corporate_mentor,
  },
  {
    id: 'female_seeker',
    label: 'Female Seeker',
    tagline: 'Deep magenta silk saree, flowing dark hair & warm voice',
    accent: '#EC4899',
    spec: CHARACTER_PRESET_SPECS.female_seeker,
  },
  {
    id: 'young_entrepreneur',
    label: 'Young Entrepreneur',
    tagline: 'Sharp anime founder blazer, emerald tie & modern hair',
    accent: '#10B981',
    spec: CHARACTER_PRESET_SPECS.young_entrepreneur,
  },
  {
    id: 'narrator_host',
    label: 'Narrator Host',
    tagline: 'Studio navy blazer, crisp tie & commanding presenter posture',
    accent: '#F59E0B',
    spec: CHARACTER_PRESET_SPECS.narrator_host,
  },
] as const;

export function isValidCharacterPreset(value: unknown): value is BlueprintCharacterPreset {
  return (
    typeof value === 'string' &&
    (BLUEPRINT_CHARACTER_PRESETS as readonly string[]).includes(value)
  );
}

/**
 * Resolves a character specification by merging built-in `characterPreset` defaults
 * cleanly underneath any explicit JSON properties.
 * Legacy JSON without `characterPreset` is returned untouched.
 */
export function resolvePresetCharacterSpec(spec: BlueprintCharacterSpec): BlueprintCharacterSpec {
  const rawRecord = spec as unknown as Record<string, unknown>;
  const rawPresetCandidate = String(
    spec.characterPreset ?? rawRecord.preset ?? rawRecord.character_preset ?? '',
  )
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const resolvedPresetKey: BlueprintCharacterPreset | undefined = isValidCharacterPreset(rawPresetCandidate)
    ? rawPresetCandidate
    : undefined;
  if (!resolvedPresetKey) {
    return spec;
  }
  const preset = CHARACTER_PRESET_SPECS[resolvedPresetKey];
  if (!preset) return spec;

  const isLockedVedicAcharya = resolvedPresetKey === 'vedic_acharya';
  const ap = spec.appearance;
  const presetAp = preset.appearance;
  const explicitGender = ap?.gender;
  const presetGender = presetAp?.gender;
  const genderMismatch = Boolean(explicitGender && presetGender && explicitGender !== presetGender);

  const explicitOutfitType = spec.outfitType || ap?.outfitType;
  const isConflictingFormalForAcharya =
    isLockedVedicAcharya &&
    (!explicitOutfitType ||
      explicitOutfitType === 'suit' ||
      explicitOutfitType === 'formal_suit' ||
      explicitOutfitType === 'blazer');
  const outfitOverridden = Boolean(
    !isConflictingFormalForAcharya && explicitOutfitType && explicitOutfitType !== preset.outfitType,
  );
  const resolvedOutfitType = isLockedVedicAcharya
    ? isConflictingFormalForAcharya
      ? 'kurta'
      : explicitOutfitType
    : explicitOutfitType || (genderMismatch ? undefined : preset.outfitType);

  const resolvedHairStyle =
    spec.hairStyle ||
    ap?.hairStyle ||
    (genderMismatch ? (explicitGender === 'female' ? 'long' : 'short') : preset.hairStyle);

  const resolvedBeardStyle =
    spec.beardStyle ||
    ap?.beardStyle ||
    (explicitGender === 'female' || genderMismatch ? 'none' : preset.beardStyle);

  const resolvedTopColor =
    spec.topColor ||
    spec.outfitColor ||
    ap?.topColor ||
    (outfitOverridden || genderMismatch ? undefined : preset.topColor);

  const resolvedBottomColor =
    spec.bottomColor ||
    ap?.bottomColor ||
    (outfitOverridden || genderMismatch ? undefined : preset.bottomColor);

  const resolvedVoiceProfile =
    spec.voiceProfile ||
    (genderMismatch
      ? explicitGender === 'female'
        ? 'female_warm'
        : 'male_deep'
      : preset.voiceProfile);

  const resolvedRole = isLockedVedicAcharya
    ? 'sage'
    : spec.role || preset.role || 'educator';

  const resolvedAccessory = isLockedVedicAcharya
    ? ap?.accessory && ap.accessory !== 'none' && ap.accessory !== 'tie'
      ? ap.accessory
      : 'tilak'
    : ap?.accessory ?? presetAp?.accessory;

  const mergedAppearance =
    presetAp || ap
      ? {
          ...(presetAp || {}),
          ...(genderMismatch
            ? {
                hairStyle: resolvedHairStyle,
                beardStyle: resolvedBeardStyle,
                outfitType: resolvedOutfitType,
                topColor: resolvedTopColor,
              }
            : {}),
          ...(ap || {}),
          ...(resolvedHairStyle ? { hairStyle: resolvedHairStyle } : {}),
          ...(resolvedOutfitType ? { outfitType: resolvedOutfitType } : {}),
          ...(resolvedBeardStyle ? { beardStyle: resolvedBeardStyle } : {}),
          ...(resolvedAccessory ? { accessory: resolvedAccessory } : {}),
        }
      : undefined;

  return {
    ...preset,
    ...spec,
    characterPreset: resolvedPresetKey,
    role: resolvedRole,
    style: spec.style || preset.style,
    outfitType: resolvedOutfitType,
    topColor: resolvedTopColor,
    bottomColor: resolvedBottomColor,
    accentColor: spec.accentColor || preset.accentColor,
    hairStyle: resolvedHairStyle,
    hairColor: spec.hairColor || ap?.hairColor || preset.hairColor,
    beardStyle: resolvedBeardStyle,
    ageGroup: spec.ageGroup || ap?.ageGroup || preset.ageGroup,
    bodyBuild: spec.bodyBuild || preset.bodyBuild,
    skinTone: spec.skinTone || ap?.skinTone || preset.skinTone,
    eyewear: spec.eyewear || (ap?.accessory === 'glasses' ? 'glasses' : undefined) || preset.eyewear,
    headgear: spec.headgear || preset.headgear,
    voiceProfile: resolvedVoiceProfile,
    scale:
      typeof spec.scale === 'number' && Number.isFinite(spec.scale)
        ? Math.max(0.5, Math.min(2.2, spec.scale))
        : preset.scale,
    appearance: mergedAppearance,
  };
}

export interface CustomCharacterSpriteEntry {
  characterId: string;
  name: string;
  spriteUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  defaultScale: number;
  voiceProfile?: BlueprintVoiceProfile;
  createdAt: string;
  updatedAt: string;
}

const libraryListeners = new Set<() => void>();
let cachedLibrary: CustomCharacterSpriteEntry[] | null = null;

function notifyLibraryListeners(): void {
  cachedLibrary = null;
  libraryListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeCustomCharacterLibrary(listener: () => void): () => void {
  libraryListeners.add(listener);
  return () => {
    libraryListeners.delete(listener);
  };
}

export function slugifyCharacterId(raw: string): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_\-\s]+/g, '')
    .replace(/[\s\-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return cleaned || `custom_char_${Date.now().toString(36).slice(-4)}`;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.ceil((base64.length * 3) / 4);
}

function isSafeSpriteDataOrHttpsUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return estimateDataUrlBytes(trimmed) <= MAX_CUSTOM_SPRITE_BYTES + 16 * 1024;
  }
  return /^https?:\/\/.+/i.test(trimmed);
}

function sanitizeSpriteEntry(raw: unknown): CustomCharacterSpriteEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!isSafeSpriteDataOrHttpsUrl(obj.spriteUrl)) return null;
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().slice(0, 48)
      : 'Custom Character';
  const characterId = slugifyCharacterId(
    typeof obj.characterId === 'string' && obj.characterId.trim() ? obj.characterId : name,
  );
  const validVoices: readonly BlueprintVoiceProfile[] = [
    'male_deep',
    'male_youth',
    'male_elder',
    'female_warm',
    'female_bright',
    'child_voice',
  ];
  const voiceProfile =
    typeof obj.voiceProfile === 'string' &&
    (validVoices as readonly string[]).includes(obj.voiceProfile)
      ? (obj.voiceProfile as BlueprintVoiceProfile)
      : undefined;
  const defaultScale =
    typeof obj.defaultScale === 'number' && Number.isFinite(obj.defaultScale)
      ? Math.max(0.65, Math.min(1.4, Number(obj.defaultScale.toFixed(2))))
      : 1.0;
  const now = new Date().toISOString();
  return {
    characterId,
    name,
    spriteUrl: obj.spriteUrl.trim(),
    sizeBytes:
      typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) && obj.sizeBytes > 0
        ? Math.round(obj.sizeBytes)
        : estimateDataUrlBytes(obj.spriteUrl.trim()),
    width:
      typeof obj.width === 'number' && Number.isFinite(obj.width) && obj.width > 0
        ? Math.round(obj.width)
        : 512,
    height:
      typeof obj.height === 'number' && Number.isFinite(obj.height) && obj.height > 0
        ? Math.round(obj.height)
        : 512,
    defaultScale,
    voiceProfile,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
  };
}

export function loadCustomCharacterLibrary(): CustomCharacterSpriteEntry[] {
  if (cachedLibrary) return cachedLibrary;
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_CHARACTER_LIBRARY_STORAGE_KEY);
    if (!raw) {
      cachedLibrary = [];
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedLibrary = [];
      return [];
    }
    cachedLibrary = parsed
      .map(sanitizeSpriteEntry)
      .filter((e): e is CustomCharacterSpriteEntry => Boolean(e))
      .slice(0, MAX_CUSTOM_CHARACTERS);
    return cachedLibrary;
  } catch {
    cachedLibrary = [];
    return [];
  }
}

function persistCustomCharacterLibrary(entries: CustomCharacterSpriteEntry[]): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  const trimmed = entries.slice(0, MAX_CUSTOM_CHARACTERS);
  try {
    window.localStorage.setItem(CUSTOM_CHARACTER_LIBRARY_STORAGE_KEY, JSON.stringify(trimmed));
    cachedLibrary = trimmed;
    notifyLibraryListeners();
    return true;
  } catch {
    return false;
  }
}

export function saveCustomCharacterSprite(
  entry: Omit<CustomCharacterSpriteEntry, 'createdAt' | 'updatedAt'>,
): { ok: boolean; error?: string; saved?: CustomCharacterSpriteEntry } {
  if (!isSafeSpriteDataOrHttpsUrl(entry.spriteUrl)) {
    return { ok: false, error: 'Sprite must be a valid PNG/WebP image under 400KB.' };
  }
  const existing = loadCustomCharacterLibrary();
  const normalizedId = slugifyCharacterId(entry.characterId || entry.name);
  const now = new Date().toISOString();
  const prev = existing.find((item) => item.characterId === normalizedId);
  const saved: CustomCharacterSpriteEntry = {
    ...entry,
    characterId: normalizedId,
    name: entry.name.trim().slice(0, 48) || normalizedId,
    defaultScale: Math.max(0.65, Math.min(1.4, Number((entry.defaultScale || 1).toFixed(2)))),
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };
  const next = [saved, ...existing.filter((item) => item.characterId !== normalizedId)];
  const ok = persistCustomCharacterLibrary(next);
  if (!ok) {
    return {
      ok: false,
      error: 'Browser storage is full. Delete an older custom character sprite and try again.',
    };
  }
  return { ok: true, saved };
}

export function deleteCustomCharacterSprite(characterId: string): void {
  const existing = loadCustomCharacterLibrary();
  const next = existing.filter((item) => item.characterId !== characterId);
  persistCustomCharacterLibrary(next);
}

export function saveMultipleCustomCharacterSprites(
  entries: Array<Omit<CustomCharacterSpriteEntry, 'createdAt' | 'updatedAt'>>,
): { ok: boolean; savedCount: number; error?: string } {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { ok: false, savedCount: 0, error: 'No sprites selected to save.' };
  }
  const existing = loadCustomCharacterLibrary();
  const byId = new Map<string, CustomCharacterSpriteEntry>();
  existing.forEach((item) => byId.set(item.characterId, item));

  const now = new Date().toISOString();
  let savedCount = 0;
  for (const entry of entries) {
    if (!isSafeSpriteDataOrHttpsUrl(entry.spriteUrl)) continue;
    const normalizedId = slugifyCharacterId(entry.characterId || entry.name);
    const prev = byId.get(normalizedId);
    byId.set(normalizedId, {
      ...entry,
      characterId: normalizedId,
      name: entry.name.trim().slice(0, 48) || normalizedId,
      defaultScale: Math.max(0.65, Math.min(1.4, Number((entry.defaultScale || 1).toFixed(2)))),
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    });
    savedCount += 1;
  }

  if (savedCount === 0) {
    return { ok: false, savedCount: 0, error: 'Selected sprites failed PNG/WebP or 400KB validation.' };
  }

  const next = Array.from(byId.values()).sort((a, b) =>
    (b.updatedAt || '').localeCompare(a.updatedAt || ''),
  );
  const ok = persistCustomCharacterLibrary(next);
  if (!ok) {
    return {
      ok: false,
      savedCount: 0,
      error: 'Browser storage is full. Delete older sprites or save fewer poses at once.',
    };
  }
  return { ok: true, savedCount };
}

export function findSavedCustomCharacter(
  spec: Pick<BlueprintCharacterSpec, 'characterId' | 'id' | 'name' | 'baseSpriteId' | 'libraryPosePackId'>,
): CustomCharacterSpriteEntry | null {
  const list = loadCustomCharacterLibrary();
  if (list.length === 0) return null;
  const candidates = [spec.baseSpriteId, spec.libraryPosePackId, spec.characterId, spec.id, spec.name]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => slugifyCharacterId(v));
  if (candidates.length === 0) return null;
  for (const cand of candidates) {
    const found = list.find(
      (item) => item.characterId === cand || slugifyCharacterId(item.name) === cand,
    );
    if (found) return found;
  }
  // Fallback: match a pose-pack entry (e.g. "hero_arjun_idle" or "hero_arjun_speaking") when base ID is referenced
  for (const cand of candidates) {
    const idleMatch = list.find((item) => item.characterId === `${cand}_idle`);
    if (idleMatch) return idleMatch;
    const prefixMatch = list.find((item) => item.characterId.startsWith(`${cand}_`));
    if (prefixMatch) return prefixMatch;
  }
  return null;
}

export interface ResolvedCustomSpriteVariants {
  baseUrl?: string;
  idleUrl?: string;
  speakingUrl?: string;
  blinkUrl?: string;
  allUrls: string[];
}

const KNOWN_POSE_SUFFIXES = new Set<string>([
  'idle',
  'speaking',
  'talk',
  'happy',
  'pointing',
  'thinking',
  'walking',
  'surprised',
  'namaste',
  'seated',
  'meditating',
  'blink',
  'serious',
  'waving',
  'celebrating',
]);

function stripKnownPoseSuffix(id: string): string {
  for (const suffix of KNOWN_POSE_SUFFIXES) {
    if (id.endsWith(`_${suffix}`) && id.length > suffix.length + 1) {
      return id.slice(0, -(suffix.length + 1));
    }
  }
  return id;
}

/**
 * Returns the user's saved Base ID selection (either a specific baseId or `__all_library__`),
 * preserved even when the Custom Character Library override switch is temporarily OFF.
 */
export function loadSelectedCustomCharacterBaseId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_CUSTOM_CHARACTER_OVERRIDE_KEY);
    const clean = (raw || '').trim();
    if (!clean) return null;
    if (clean === ALL_CUSTOM_LIBRARY_AUTO_ID) return ALL_CUSTOM_LIBRARY_AUTO_ID;
    return slugifyCharacterId(clean);
  } catch {
    return null;
  }
}

/**
 * Checks whether a shot character matches a saved Custom Character Library pack explicitly
 * by `characterId`, `id`, or `name` (exact slug or pose-suffix-stripped baseId / displayName).
 */
export function findExplicitMatchingLibraryGroup(
  spec: Partial<Pick<BlueprintCharacterSpec, 'characterId' | 'id' | 'name' | 'baseSpriteId' | 'libraryPosePackId'>>,
  grouped: GroupedSavedCustomCharacter[],
): GroupedSavedCustomCharacter | null {
  if (!grouped || grouped.length === 0) return null;
  const specSlugs = [spec.baseSpriteId, spec.libraryPosePackId, spec.characterId, spec.id, spec.name]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .flatMap((v) => {
      const s = slugifyCharacterId(v);
      return [s, stripKnownPoseSuffix(s)];
    })
    .filter(Boolean);
  if (specSlugs.length === 0) return null;
  const slugSet = new Set(specSlugs);
  for (const g of grouped) {
    const baseSlug = slugifyCharacterId(g.baseId);
    const nameSlug = slugifyCharacterId(g.name);
    if (slugSet.has(baseSlug) || (nameSlug && slugSet.has(nameSlug))) {
      return g;
    }
  }
  return null;
}

const GENERIC_HOST_SLOT_RE =
  /^(?:narrator|narrator_host|host|presenter|speaker|anchor|storyteller|guide|advisor|advisor_host|educator|educator_host|mentor|seeker|seeker_lead|char_\d+(?:_[a-z])?|host_\d+|locked_char_\d+|main_host|default_host)$/i;

/**
 * Returns true ONLY for generic presenter/narrator/host slots that may safely adopt
 * the user's "Use My Saved Character as Host/Cast" toggle.
 * NEVER returns true for custom vector rigs (`style: "custom"` + `customShapes`) or distinct
 * story characters/animals/creatures/robots (e.g. king, queen, ninja, robot, lion, elephant, dragon).
 */
export function isEligibleForGlobalHostOverride(
  spec: Partial<Pick<BlueprintCharacterSpec, 'characterId' | 'id' | 'name' | 'style' | 'customShapes' | 'role' | 'characterPreset'>>,
): boolean {
  if (spec.style === 'custom' && Array.isArray(spec.customShapes) && spec.customShapes.length > 0) {
    return false;
  }
  if (spec.characterPreset === 'vedic_acharya' || spec.role === 'sage') {
    return false;
  }
  const idSlug = slugifyCharacterId(spec.characterId || spec.id || '');
  const nameSlug = slugifyCharacterId(spec.name || '');
  // If character has an explicit non-generic story ID or name (king, queen, ninja, robot, lion, dragon, etc.), NEVER overwrite it!
  if (idSlug && !GENERIC_HOST_SLOT_RE.test(idSlug)) {
    return false;
  }
  if (nameSlug && !GENERIC_HOST_SLOT_RE.test(nameSlug)) {
    return false;
  }
  return true;
}

/**
 * Explicit ON / OFF switch for "Use My Saved Character as Host/Cast".
 * - OFF (default): Strictly maps a shot character to a Custom Character Library sprite pack ONLY
 *   when its `characterId`, `id`, or `name` explicitly matches a saved `baseId` / displayName.
 * - ON: Also applies the selected saved Host/Cast pack to generic host/presenter/narrator slots,
 *   while NEVER overwriting distinct named story characters, animals, creatures, robots, or custom rigs.
 */
export function loadCustomCharacterLibraryOverrideEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const rawFlag = window.localStorage.getItem(ACTIVE_CUSTOM_CHARACTER_ENABLED_KEY);
    if (rawFlag === '1' || rawFlag === 'true') return true;
    if (rawFlag === '0' || rawFlag === 'false') return false;
    // Default OFF so saving packs in the library NEVER silently hijacks unrelated multi-character stories!
    return false;
  } catch {
    return false;
  }
}

export function saveCustomCharacterLibraryOverrideEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_CUSTOM_CHARACTER_ENABLED_KEY, enabled ? '1' : '0');
    let selected = loadSelectedCustomCharacterBaseId();
    if (enabled && !selected) {
      const grouped = listGroupedSavedCustomCharacters();
      if (grouped.length > 1) {
        selected = ALL_CUSTOM_LIBRARY_AUTO_ID;
      } else if (grouped.length === 1) {
        selected = grouped[0].baseId;
      } else {
        selected = ALL_CUSTOM_LIBRARY_AUTO_ID;
      }
      window.localStorage.setItem(ACTIVE_CUSTOM_CHARACTER_OVERRIDE_KEY, selected);
    }
    window.dispatchEvent(
      new CustomEvent(CUSTOM_CHARACTER_OVERRIDE_EVENT, {
        detail: { enabled, characterId: enabled ? selected : null },
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function loadActiveCustomCharacterOverrideId(): string | null {
  if (typeof window === 'undefined') return null;
  if (!loadCustomCharacterLibraryOverrideEnabled()) return null;
  const selected = loadSelectedCustomCharacterBaseId();
  if (selected) return selected;
  const grouped = listGroupedSavedCustomCharacters();
  return grouped.length > 0 ? ALL_CUSTOM_LIBRARY_AUTO_ID : null;
}

export function saveActiveCustomCharacterOverrideId(characterId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = (characterId || '').trim();
    const clean =
      raw === ALL_CUSTOM_LIBRARY_AUTO_ID
        ? ALL_CUSTOM_LIBRARY_AUTO_ID
        : raw
          ? slugifyCharacterId(raw)
          : '';
    if (clean) {
      window.localStorage.setItem(ACTIVE_CUSTOM_CHARACTER_OVERRIDE_KEY, clean);
      window.localStorage.setItem(ACTIVE_CUSTOM_CHARACTER_ENABLED_KEY, '1');
    } else {
      window.localStorage.setItem(ACTIVE_CUSTOM_CHARACTER_ENABLED_KEY, '0');
    }
    window.dispatchEvent(
      new CustomEvent(CUSTOM_CHARACTER_OVERRIDE_EVENT, {
        detail: { enabled: Boolean(clean), characterId: clean || null },
      }),
    );
  } catch {
    // ignore storage errors
  }
}

/**
 * Groups all saved custom character sprites (single transparent PNGs and multi-pose 8-tile packs)
 * into clean selectable character cards for MP4 Director, Simple Mode, and Pro Mode dropdowns.
 */
export function listGroupedSavedCustomCharacters(): GroupedSavedCustomCharacter[] {
  const list = loadCustomCharacterLibrary();
  if (list.length === 0) return [];
  const groups = new Map<
    string,
    {
      baseId: string;
      name: string;
      previewUrl: string;
      poseLabels: Set<string>;
      defaultScale: number;
      voiceProfile?: BlueprintVoiceProfile;
      allUrls: Set<string>;
      hasIdlePreview: boolean;
    }
  >();

  for (const item of list) {
    const rootId = stripKnownPoseSuffix(item.characterId);
    const poseLabel =
      item.characterId !== rootId && item.characterId.startsWith(`${rootId}_`)
        ? item.characterId.slice(rootId.length + 1)
        : 'base';
    const cleanBaseName = item.name
      .replace(/\s*\((?:idle|speaking|talk|happy|pointing|thinking|walking|surprised|namaste|seated|meditating|blink|serious|waving|celebrating)\)\s*$/i, '')
      .replace(/[\s_-]+(?:idle|speaking|talk|happy|pointing|thinking|walking|surprised|namaste|seated|meditating|blink|serious|waving|celebrating)$/i, '')
      .trim();

    const existing = groups.get(rootId);
    if (!existing) {
      groups.set(rootId, {
        baseId: rootId,
        name: cleanBaseName || item.name || rootId,
        previewUrl: item.spriteUrl,
        poseLabels: new Set([poseLabel]),
        defaultScale: item.defaultScale || 1.0,
        voiceProfile: item.voiceProfile,
        allUrls: new Set([item.spriteUrl]),
        hasIdlePreview: poseLabel === 'idle' || poseLabel === 'base',
      });
    } else {
      existing.poseLabels.add(poseLabel);
      existing.allUrls.add(item.spriteUrl);
      if (!existing.voiceProfile && item.voiceProfile) {
        existing.voiceProfile = item.voiceProfile;
      }
      if (!existing.hasIdlePreview && (poseLabel === 'idle' || poseLabel === 'base')) {
        existing.previewUrl = item.spriteUrl;
        existing.hasIdlePreview = true;
      }
    }
  }

  return Array.from(groups.values()).map((g) => ({
    baseId: g.baseId,
    name: g.name,
    previewUrl: g.previewUrl,
    poseCount: g.allUrls.size,
    poseLabels: Array.from(g.poseLabels),
    defaultScale: g.defaultScale,
    ...(g.voiceProfile ? { voiceProfile: g.voiceProfile } : {}),
    allUrls: Array.from(g.allUrls),
  }));
}

/**
 * Returns all sprite URLs belonging to the currently selected Saved Custom Character override
 * so `preloadBlueprintSprites` can warm every pose tile before frame 0 of MP4 export.
 */
export function getActiveCustomCharacterSpriteUrls(): string[] {
  const overrideId = loadActiveCustomCharacterOverrideId();
  if (!overrideId) return [];
  const grouped = listGroupedSavedCustomCharacters();
  if (grouped.length === 0) return [];
  if (overrideId === ALL_CUSTOM_LIBRARY_AUTO_ID) {
    return Array.from(new Set(grouped.flatMap((g) => g.allUrls)));
  }
  const hit = grouped.find((g) => g.baseId === overrideId);
  return hit ? hit.allUrls : grouped[0].allUrls;
}

/**
 * Resolves a saved custom character's primary pose URL plus optional audio-synced
 * `_idle`, `_speaking`, and `_blink` variants from localStorage so custom sprites
 * animate naturally during speech and preload cleanly before MP4 export.
 *
 * STRICT MATCHING RULE:
 * - Always resolves when `characterId`, `id`, `name`, or `spriteUrl` explicitly matches a saved pack.
 * - Global Host/Cast override ONLY applies when `allowGlobalOverride === true` AND the slot is an
 *   eligible generic Host/Presenter/Narrator slot (NEVER overwriting distinct story characters/animals/robots).
 */
export function resolveSavedCustomSpriteVariants(
  spec: Partial<
    Pick<
      BlueprintCharacterSpec,
      | 'characterId'
      | 'id'
      | 'name'
      | 'spriteUrl'
      | 'baseSpriteId'
      | 'libraryPosePackId'
      | 'spritePose'
      | 'autoTalkSwap'
      | 'action'
      | 'expression'
      | 'facialExpression'
      | 'handGesture'
      | 'pose'
      | 'mouthMode'
      | 'style'
      | 'customShapes'
      | 'role'
    >
  >,
  options?: { allowGlobalOverride?: boolean; charIndex?: number; libraryEntries?: CustomCharacterSpriteEntry[] },
): ResolvedCustomSpriteVariants {
  const staticSpriteUrl = spec.spriteUrl && spec.spriteUrl.trim() ? spec.spriteUrl.trim() : undefined;
  const list = options?.libraryEntries ?? loadCustomCharacterLibrary();
  if (list.length === 0) {
    return staticSpriteUrl ? { baseUrl: staticSpriteUrl, allUrls: [staticSpriteUrl] } : { allUrls: [] };
  }

  // 1. Check if staticSpriteUrl or explicit baseSpriteId/libraryPosePackId/characterId/id/name matches a saved pack FIRST
  const matchedByUrlEntry = staticSpriteUrl
    ? list.find((item) => item.spriteUrl === staticSpriteUrl)
    : undefined;

  const grouped = options?.libraryEntries ? [] : listGroupedSavedCustomCharacters();
  const explicitGroupMatch = findExplicitMatchingLibraryGroup(spec, grouped);

  // 2. Only fall back to global Host/Cast override when explicitly toggled ON AND the character slot
  //    is an eligible generic Host/Presenter/Narrator (NEVER overwrite unrelated story roles/creatures!)
  let activeOverrideId: string | null = null;
  const hasExplicitPackRef = Boolean(
    (spec.baseSpriteId && spec.baseSpriteId.trim()) ||
      (spec.libraryPosePackId && spec.libraryPosePackId.trim()),
  );
  if (!matchedByUrlEntry && !explicitGroupMatch && !hasExplicitPackRef && options?.allowGlobalOverride === true) {
    const rawOverrideId = loadActiveCustomCharacterOverrideId();
    if (rawOverrideId && isEligibleForGlobalHostOverride(spec)) {
      if (rawOverrideId === ALL_CUSTOM_LIBRARY_AUTO_ID) {
        if (grouped.length > 0) {
          const idx = Math.max(0, options?.charIndex ?? 0);
          activeOverrideId = grouped[idx % grouped.length].baseId;
        }
      } else {
        activeOverrideId = rawOverrideId;
      }
    }
  }

  const rawCandidates = [
    spec.baseSpriteId,
    spec.libraryPosePackId,
    matchedByUrlEntry?.characterId,
    explicitGroupMatch?.baseId,
    ...(activeOverrideId ? [activeOverrideId] : []),
    spec.characterId,
    spec.id,
    spec.name,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => slugifyCharacterId(v));
  if (rawCandidates.length === 0) {
    return staticSpriteUrl ? { baseUrl: staticSpriteUrl, allUrls: [staticSpriteUrl] } : { allUrls: [] };
  }

  const baseCandidates = Array.from(
    new Set(rawCandidates.flatMap((c) => [c, stripKnownPoseSuffix(c)])),
  );

  // Build prioritized pose suffixes from explicit `spritePose` FIRST, then acting & posture cues:
  const exactSuffixes: string[] = [];
  const fallbackSuffixes: string[] = [];
  const explicitSpritePose =
    typeof spec.spritePose === 'string' && spec.spritePose.trim()
      ? slugifyCharacterId(spec.spritePose.trim())
      : '';
  if (explicitSpritePose) {
    exactSuffixes.push(explicitSpritePose);
  }
  const isClosedMouthLocked = spec.mouthMode === 'closed';
  if (spec.pose === 'meditating' || spec.action === 'meditating') {
    exactSuffixes.push('meditating');
    fallbackSuffixes.push('seated', 'idle');
  }
  if (spec.pose === 'seated') {
    exactSuffixes.push('seated');
    fallbackSuffixes.push('meditating', 'idle');
  }
  if (spec.handGesture === 'namaste') {
    exactSuffixes.push('namaste');
    fallbackSuffixes.push(...(isClosedMouthLocked ? ['happy', 'idle'] : ['speaking', 'talk', 'happy', 'idle']));
  }
  if (spec.handGesture === 'pointing' || spec.action === 'pointing') {
    exactSuffixes.push('pointing');
    fallbackSuffixes.push(...(isClosedMouthLocked ? ['idle'] : ['explaining', 'speaking', 'talk']));
  }
  if (spec.handGesture === 'thinking_chin' || spec.action === 'thinking' || spec.expression === 'thinking') {
    exactSuffixes.push('thinking');
    fallbackSuffixes.push(...(isClosedMouthLocked ? ['idle'] : ['pointing', 'speaking', 'idle']));
  }
  if (spec.action === 'walking') {
    exactSuffixes.push('walking');
    fallbackSuffixes.push(...(isClosedMouthLocked ? ['idle'] : ['pointing', 'speaking', 'idle']));
  }
  if (spec.action === 'waving') {
    exactSuffixes.push('waving');
    fallbackSuffixes.push(...(isClosedMouthLocked ? ['happy', 'idle'] : ['speaking', 'happy', 'idle']));
  }
  if (spec.expression === 'surprised' || spec.facialExpression === 'shocked') {
    exactSuffixes.push('surprised');
    fallbackSuffixes.push(...(isClosedMouthLocked ? ['happy', 'idle'] : ['happy', 'speaking', 'pointing']));
  }
  if (spec.expression === 'happy' || spec.facialExpression === 'happy' || spec.action === 'celebrating') {
    exactSuffixes.push('happy');
    fallbackSuffixes.push(...(isClosedMouthLocked ? ['idle', 'waving'] : ['speaking', 'waving']));
  }
  if (!isClosedMouthLocked) {
    if (spec.action === 'explaining') {
      exactSuffixes.push('explaining', 'speaking', 'talk');
      fallbackSuffixes.push('pointing');
    } else if (spec.action === 'speaking') {
      exactSuffixes.push('speaking', 'talk');
      fallbackSuffixes.push('explaining', 'pointing');
    }
  }
  const poseSuffixes = Array.from(new Set([...exactSuffixes, ...fallbackSuffixes, 'idle']));

  for (const cand of baseCandidates) {
    const exact = list.find(
      (item) => item.characterId === cand || slugifyCharacterId(item.name) === cand,
    );
    const rootId = stripKnownPoseSuffix(cand);
    const packEntries = list.filter(
      (item) => item.characterId === rootId || item.characterId.startsWith(`${rootId}_`),
    );

    if (!exact && packEntries.length === 0) continue;

    const findBySuffix = (suffix: string) =>
      packEntries.find((item) => item.characterId === `${rootId}_${suffix}`)?.spriteUrl;

    const idleUrl =
      findBySuffix('idle') ||
      findBySuffix('closed') ||
      findBySuffix('rest') ||
      (exact && !exact.characterId.endsWith('_speaking') && !exact.characterId.endsWith('_talk')
        ? exact.spriteUrl
        : undefined) ||
      packEntries.find(
        (item) => !item.characterId.endsWith('_speaking') && !item.characterId.endsWith('_talk'),
      )?.spriteUrl ||
      exact?.spriteUrl;
    const speakingUrl =
      findBySuffix('speaking') ||
      findBySuffix('talk') ||
      findBySuffix('open') ||
      findBySuffix('explaining');
    const blinkUrl = findBySuffix('blink') || findBySuffix('eyes_closed');

    let baseUrl: string | undefined;
    // If user explicitly passed a specific suffixed pose ID (e.g. "acharya_ji_namaste"), honor it directly
    if (exact && cand !== rootId) {
      baseUrl = exact.spriteUrl;
    } else {
      for (const suffix of poseSuffixes) {
        const hit = findBySuffix(suffix);
        if (hit) {
          baseUrl = hit;
          break;
        }
      }
      if (!baseUrl) {
        baseUrl = idleUrl || exact?.spriteUrl || packEntries[0]?.spriteUrl;
      }
    }

    const allUrls = Array.from(
      new Set(
        [
          baseUrl,
          idleUrl,
          speakingUrl,
          blinkUrl,
          ...packEntries.map((p) => p.spriteUrl),
        ].filter((u): u is string => Boolean(u)),
      ),
    );
    return { baseUrl, idleUrl, speakingUrl, blinkUrl, allUrls };
  }

  return staticSpriteUrl ? { baseUrl: staticSpriteUrl, allUrls: [staticSpriteUrl] } : { allUrls: [] };
}

/**
 * Resolves a saved custom character's PNG/WebP spriteUrl directly from localStorage
 * when referenced via `characterId`, `id`, or `name` in Master Blueprint JSON.
 * Automatically picks matching pose-pack tiles (`<baseId>_<pose>`) if present.
 */
export function resolveSavedCustomSpriteUrl(
  spec: Partial<
    Pick<
      BlueprintCharacterSpec,
      'characterId' | 'id' | 'name' | 'spriteUrl' | 'action' | 'expression' | 'facialExpression' | 'handGesture' | 'pose' | 'mouthMode' | 'style' | 'customShapes' | 'role'
    >
  >,
): string | undefined {
  return resolveSavedCustomSpriteVariants(spec).baseUrl;
}

/**
 * Groups saved custom sprites into compact base character + pose-pack summaries
 * for Free AI system prompts without bloating prompt tokens.
 */
export function summarizeCustomCharacterLibraryForPrompt(): Array<{
  characterId: string;
  name: string;
  defaultScale: number;
  voiceProfile: BlueprintVoiceProfile;
  poses: string[];
}> {
  const list = loadCustomCharacterLibrary();
  if (list.length === 0) return [];
  const grouped = new Map<
    string,
    {
      characterId: string;
      name: string;
      defaultScale: number;
      voiceProfile: BlueprintVoiceProfile;
      poses: Set<string>;
    }
  >();

  for (const item of list) {
    const rootId = stripKnownPoseSuffix(item.characterId);
    const suffix =
      item.characterId !== rootId && item.characterId.startsWith(`${rootId}_`)
        ? item.characterId.slice(rootId.length + 1)
        : '';
    const existing = grouped.get(rootId);
    const cleanName = item.name.replace(/\s*\([^)]+\)\s*$/, '').trim() || item.name;
    if (existing) {
      if (suffix) existing.poses.add(suffix);
    } else {
      const poses = new Set<string>();
      if (suffix) poses.add(suffix);
      grouped.set(rootId, {
        characterId: rootId,
        name: cleanName,
        defaultScale: item.defaultScale ?? 1,
        voiceProfile: item.voiceProfile || 'male_youth',
        poses,
      });
    }
  }

  return Array.from(grouped.values())
    .slice(0, 12)
    .map((g) => ({
      characterId: g.characterId,
      name: g.name,
      defaultScale: g.defaultScale,
      voiceProfile: g.voiceProfile,
      poses: Array.from(g.poses),
    }));
}

export function mergeImportedCustomCharacters(rawEntries: unknown[]): number {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) return 0;
  const existing = loadCustomCharacterLibrary();
  const byId = new Map<string, CustomCharacterSpriteEntry>();
  existing.forEach((item) => byId.set(item.characterId, item));

  let importedCount = 0;
  for (const raw of rawEntries) {
    const clean = sanitizeSpriteEntry(raw);
    if (clean) {
      byId.set(clean.characterId, clean);
      importedCount += 1;
    }
  }
  if (importedCount > 0) {
    persistCustomCharacterLibrary(Array.from(byId.values()));
  }
  return importedCount;
}

export function exportCustomCharacterLibraryJson(): string {
  const entries = loadCustomCharacterLibrary();
  return JSON.stringify(
    {
      schema: 'omniflow-custom-characters-v1',
      exportedAt: new Date().toISOString(),
      customCharacters: entries,
    },
    null,
    2,
  );
}

export function importCustomCharacterLibraryJson(rawText: string): {
  ok: boolean;
  importedCount: number;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.customCharacters)
        ? parsed.customCharacters
        : [];
    if (list.length === 0) {
      return { ok: false, importedCount: 0, error: 'No valid customCharacters found in JSON.' };
    }
    const importedCount = mergeImportedCustomCharacters(list);
    if (importedCount === 0) {
      return {
        ok: false,
        importedCount: 0,
        error: 'Entries failed PNG/WebP format or 400KB size validation.',
      };
    }
    return { ok: true, importedCount };
  } catch (err) {
    return {
      ok: false,
      importedCount: 0,
      error: err instanceof Error ? err.message : 'Invalid JSON file.',
    };
  }
}

export const POSE_SLOT_TEMPLATES = {
  universal_creator: {
    id: 'universal_creator',
    label: 'Universal Creator / Presenter (8 Poses)',
    slots: ['idle', 'speaking', 'happy', 'pointing', 'seated', 'thinking', 'walking', 'surprised'] as const,
  },
  story_anime: {
    id: 'story_anime',
    label: 'Story / Anime Cast (8 Poses)',
    slots: ['idle', 'speaking', 'happy', 'pointing', 'thinking', 'walking', 'surprised', 'waving'] as const,
  },
  spiritual_presenter: {
    id: 'spiritual_presenter',
    label: 'Spiritual / Wellness Presenter (8 Poses)',
    slots: ['idle', 'speaking', 'namaste', 'pointing', 'meditating', 'seated', 'happy', 'thinking'] as const,
  },
} as const;

export type PoseSlotTemplateId = keyof typeof POSE_SLOT_TEMPLATES;

export const DEFAULT_EIGHT_POSE_SLOTS = POSE_SLOT_TEMPLATES.universal_creator.slots;

export interface SplitSpriteTileResult {
  index: number;
  poseSuffix: string;
  spriteUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  backgroundCleaned: boolean;
}

/**
 * Fast border flood-fill background cleaner for sprite tiles that have a solid backdrop
 * (e.g. white, off-white, studio gray, or chroma green) instead of alpha transparency.
 * Preserves interior white details (eyes, teeth, kurta, dhoti) because it only removes
 * pixels connected to the outer border of the tile.
 */
function cleanSolidTileBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tolerance: number,
): boolean {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample 4 corner pixels to check whether the tile actually has an opaque solid backdrop
  const cornerCoords: Array<[number, number]> = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
  ];
  const opaqueCorners: Array<[number, number, number]> = [];
  for (const [cx, cy] of cornerCoords) {
    const off = (cy * w + cx) * 4;
    if (data[off + 3] >= 200) {
      opaqueCorners.push([data[off], data[off + 1], data[off + 2]]);
    }
  }
  // Already has transparent corners -> leave alpha untouched
  if (opaqueCorners.length < 3) return false;

  const refR = Math.round(opaqueCorners.reduce((s, c) => s + c[0], 0) / opaqueCorners.length);
  const refG = Math.round(opaqueCorners.reduce((s, c) => s + c[1], 0) / opaqueCorners.length);
  const refB = Math.round(opaqueCorners.reduce((s, c) => s + c[2], 0) / opaqueCorners.length);

  // Confirm corners are reasonably consistent with one another
  const maxCornerSpread = opaqueCorners.reduce(
    (mx, c) =>
      Math.max(
        mx,
        Math.abs(c[0] - refR) + Math.abs(c[1] - refG) + Math.abs(c[2] - refB),
      ),
    0,
  );
  if (maxCornerSpread > Math.max(96, tolerance * 3.2)) return false;

  const tolSq = tolerance * tolerance * 3;
  const featherTolSq = (tolerance * 1.48) * (tolerance * 1.48) * 3;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const enqueueIfBg = (x: number, y: number) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const off = idx * 4;
    if (data[off + 3] === 0) {
      visited[idx] = 1;
      queue[tail++] = idx;
      return;
    }
    const dr = data[off] - refR;
    const dg = data[off + 1] - refG;
    const db = data[off + 2] - refB;
    const distSq = dr * dr + dg * dg + db * db;
    if (distSq <= tolSq) {
      visited[idx] = 1;
      data[off + 3] = 0;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(w - 1, y);
  }

  let clearedCount = 0;
  while (head < tail) {
    const idx = queue[head++];
    clearedCount += 1;
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) enqueueIfBg(x - 1, y);
    if (x < w - 1) enqueueIfBg(x + 1, y);
    if (y > 0) enqueueIfBg(x, y - 1);
    if (y < h - 1) enqueueIfBg(x, y + 1);
  }

  if (clearedCount === 0) return false;

  // Soft 1px silhouette anti-alias feather on pixels bordering cleared background
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      if (
        !visited[idx - 1] &&
        !visited[idx + 1] &&
        !visited[idx - w] &&
        !visited[idx + w]
      ) {
        continue;
      }
      const off = idx * 4;
      const dr = data[off] - refR;
      const dg = data[off + 1] - refG;
      const db = data[off + 2] - refB;
      const distSq = dr * dr + dg * dg + db * db;
      if (distSq <= featherTolSq) {
        const ratio = Math.max(0, Math.min(1, (Math.sqrt(distSq) - Math.sqrt(tolSq)) / Math.max(1, Math.sqrt(featherTolSq) - Math.sqrt(tolSq))));
        data[off + 3] = Math.round(data[off + 3] * ratio * 0.72);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return true;
}

/**
 * Tightly crops empty transparent margins around a character sprite while keeping
 * feet flush with the bottom edge so footY grounding stays exact.
 */
function cropCanvasToOpaqueBounds(srcCanvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d');
  if (!ctx) return null;
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let solidMaxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const alpha = data[(y * w + x) * 4 + 3];
      if (alpha > 14) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (alpha > 42 && y > solidMaxY) solidMaxY = y;
      }
    }
  }

  // Empty tile
  const effectiveMaxY = solidMaxY >= minY ? solidMaxY : maxY;
  if (maxX < minX || effectiveMaxY < minY) return null;
  const cropW = maxX - minX + 1;
  const cropH = effectiveMaxY - minY + 1;
  if (cropW < 8 || cropH < 8) return null;

  const padX = 2;
  const padTop = 2;
  const out = document.createElement('canvas');
  out.width = cropW + padX * 2;
  out.height = cropH + padTop; // Bottom flush so feet ground cleanly at footY
  const outCtx = out.getContext('2d');
  if (!outCtx) return null;
  outCtx.clearRect(0, 0, out.width, out.height);
  outCtx.drawImage(srcCanvas, minX, minY, cropW, cropH, padX, padTop, cropW, cropH);
  return out;
}

function compressCanvasUnderLimit(sourceCanvas: HTMLCanvasElement): {
  spriteUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
} {
  const srcW = Math.max(1, sourceCanvas.width);
  const srcH = Math.max(1, sourceCanvas.height);

  // Iteratively fit within <= 512px (dropping down if needed) and compress as alpha-preserving WebP (< 385KB target)
  const maxDimensions = [512, 420, 340, 260];
  const webpQualities = [0.88, 0.78, 0.68, 0.56];
  const targetMaxBytes = 385 * 1024;

  let bestUrl = '';
  let bestBytes = Number.POSITIVE_INFINITY;
  let bestW = srcW;
  let bestH = srcH;

  for (const maxDim of maxDimensions) {
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const w = Math.max(32, Math.round(srcW * scale));
    const h = Math.max(32, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable for sprite compression.');
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, w, h);

    // Prefer WebP with alpha transparency; fallback to PNG if browser lacks WebP encode
    for (const q of webpQualities) {
      const webpUrl = canvas.toDataURL('image/webp', q);
      if (webpUrl.startsWith('data:image/webp')) {
        const bytes = estimateDataUrlBytes(webpUrl);
        if (bytes < bestBytes) {
          bestUrl = webpUrl;
          bestBytes = bytes;
          bestW = w;
          bestH = h;
        }
        if (bytes <= targetMaxBytes) {
          return { spriteUrl: webpUrl, sizeBytes: bytes, width: w, height: h };
        }
      }
    }

    const pngUrl = canvas.toDataURL('image/png');
    const pngBytes = estimateDataUrlBytes(pngUrl);
    if (pngBytes < bestBytes) {
      bestUrl = pngUrl;
      bestBytes = pngBytes;
      bestW = w;
      bestH = h;
    }
    if (pngBytes <= targetMaxBytes) {
      return { spriteUrl: pngUrl, sizeBytes: pngBytes, width: w, height: h };
    }
  }

  if (bestUrl && bestBytes <= MAX_CUSTOM_SPRITE_BYTES) {
    return { spriteUrl: bestUrl, sizeBytes: bestBytes, width: bestW, height: bestH };
  }
  throw new Error('Could not compress image under 400KB. Please try a simpler PNG/WebP sprite.');
}

async function decodeUploadedPngOrWebp(file: File): Promise<HTMLImageElement> {
  const allowedMime =
    file.type === 'image/png' ||
    file.type === 'image/webp' ||
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg';
  const allowedExt = /\.(png|webp|jpe?g)$/i.test(file.name || '');
  if (!allowedMime && !allowedExt) {
    throw new Error('Please upload an original PNG, WebP, or JPG/JPEG character image.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image file is too large (max 15MB source file).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode uploaded PNG/WebP/JPG image.'));
      el.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Auto-resizes and compresses an uploaded single PNG/WebP character sprite on an offscreen Canvas
 * preserving alpha transparency (with optional solid background cleanup & tight foot-flush crop)
 * and guaranteeing output safely under 400KB.
 */
export async function compressCharacterSpriteFile(
  file: File,
  options?: { removeSolidBackground?: boolean; bgTolerance?: number },
): Promise<{
  spriteUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  backgroundCleaned?: boolean;
}> {
  const img = await decodeUploadedPngOrWebp(file);
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);

  const workCanvas = document.createElement('canvas');
  workCanvas.width = srcW;
  workCanvas.height = srcH;
  const workCtx = workCanvas.getContext('2d');
  if (!workCtx) throw new Error('Canvas 2D context unavailable for sprite compression.');
  workCtx.clearRect(0, 0, srcW, srcH);
  workCtx.drawImage(img, 0, 0, srcW, srcH);

  let backgroundCleaned = false;
  if (options?.removeSolidBackground) {
    backgroundCleaned = cleanSolidTileBackground(
      workCtx,
      srcW,
      srcH,
      Math.max(10, Math.min(80, options.bgTolerance ?? 34)),
    );
  }

  const cropped = cropCanvasToOpaqueBounds(workCanvas) || workCanvas;
  const compressed = compressCanvasUnderLimit(cropped);
  return { ...compressed, backgroundCleaned };
}

/**
 * Splits a multi-pose PNG/WebP sprite sheet (e.g. 4x2 = 8 poses, 2x4, 3x2, 2x2) into individual
 * auto-cropped, optionally background-cleaned transparent sprites compressed safely under 400KB each.
 */
export async function splitCharacterSpriteSheetFile(
  file: File,
  options?: {
    cols?: number;
    rows?: number;
    removeSolidBackground?: boolean;
    bgTolerance?: number;
    poseSlots?: readonly string[];
  },
): Promise<SplitSpriteTileResult[]> {
  const cols = Math.max(1, Math.min(6, Math.round(options?.cols ?? 4)));
  const rows = Math.max(1, Math.min(6, Math.round(options?.rows ?? 2)));
  const removeSolidBg = options?.removeSolidBackground ?? true;
  const bgTolerance = Math.max(10, Math.min(80, options?.bgTolerance ?? 34));
  const activePoseSlots =
    options?.poseSlots && options.poseSlots.length > 0
      ? options.poseSlots
      : DEFAULT_EIGHT_POSE_SLOTS;

  const img = await decodeUploadedPngOrWebp(file);
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const cellW = Math.floor(srcW / cols);
  const cellH = Math.floor(srcH / rows);

  if (cellW < 24 || cellH < 24) {
    throw new Error('Sprite sheet resolution is too small for the selected grid size.');
  }

  const results: SplitSpriteTileResult[] = [];
  let slotIdx = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tileCanvas = document.createElement('canvas');
      tileCanvas.width = cellW;
      tileCanvas.height = cellH;
      const tileCtx = tileCanvas.getContext('2d');
      if (!tileCtx) continue;
      tileCtx.clearRect(0, 0, cellW, cellH);
      tileCtx.drawImage(img, c * cellW, r * cellH, cellW, cellH, 0, 0, cellW, cellH);

      let backgroundCleaned = false;
      if (removeSolidBg) {
        backgroundCleaned = cleanSolidTileBackground(tileCtx, cellW, cellH, bgTolerance);
      }

      const cropped = cropCanvasToOpaqueBounds(tileCanvas);
      if (!cropped) {
        slotIdx += 1;
        continue;
      }

      const compressed = compressCanvasUnderLimit(cropped);
      const defaultPose =
        activePoseSlots[slotIdx] || `pose_${slotIdx + 1}`;
      results.push({
        index: slotIdx,
        poseSuffix: defaultPose,
        spriteUrl: compressed.spriteUrl,
        sizeBytes: compressed.sizeBytes,
        width: compressed.width,
        height: compressed.height,
        backgroundCleaned,
      });
      slotIdx += 1;
    }
  }

  if (results.length === 0) {
    throw new Error('No visible character poses were detected in this sprite sheet.');
  }
  return results;
}
