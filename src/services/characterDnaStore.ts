/**
 * OmniFlow 4.0 — Character DNA Store & Custom .glb Binary Cache (IndexedDB + Sync Memory Cache)
 *
 * Stores unlimited user-created 3D Digital Human characters and optional custom .glb model blobs
 * in IndexedDB while maintaining an always-ready synchronous memory cache so 60fps Canvas/WebGL
 * rendering never awaits async storage during playback or 1080p MP4 export.
 */

import type { AvatarEmotionId, AvatarGestureId } from './digitalHuman3dEngine';

export type CharacterStylePresetId =
  | 'sacred_vedic_3d'
  | 'stylized_toon_3d'
  | 'royal_mythological'
  | 'modern_presenter'
  | 'divine_golden_aura';

export type CharacterArchetypeId =
  | 'guru_acharya'
  | 'devi_narrator'
  | 'young_seeker'
  | 'sage_king'
  | 'modern_host';

export type CharacterHairStyle =
  | 'short_groomed'
  | 'long_flowing'
  | 'ascetic_jata'
  | 'side_part_modern'
  | 'bald_shikha';

export type CharacterBeardStyle =
  | 'none'
  | 'short_trimmed'
  | 'royal_full'
  | 'mustache_only'
  | 'sage_long';

export type CharacterHeadwear =
  | 'none'
  | 'saffron_pagdi'
  | 'royal_mukut'
  | 'gold_circlet';

export type CharacterTilakStyle =
  | 'tripundra'
  | 'chandan_tilak'
  | 'kumkum_bindi'
  | 'none';

export type CharacterOutfitStyle =
  | 'vedic_kurta'
  | 'royal_silk'
  | 'modern_blazer'
  | 'saree_drape';

export type CharacterAccessory =
  | 'rudraksha_mala'
  | 'gold_haar'
  | 'none';

export interface CharacterDnaProfile {
  id: string;
  name: string;
  tagline: string;
  isBuiltIn?: boolean;
  updatedAt: number;
  stylePreset: CharacterStylePresetId;
  archetype: CharacterArchetypeId;
  skinToneHex: string;
  hairColorHex: string;
  eyeColorHex: string;
  /** 0.85 (slender) .. 1.15 (broad) */
  faceWidth: number;
  /** 0.85 (soft) .. 1.15 (strong) */
  jawStrength: number;
  /** 0 (youthful) .. 1 (distinguished elder lines) */
  ageLines: number;
  hairStyle: CharacterHairStyle;
  beardStyle: CharacterBeardStyle;
  headwear: CharacterHeadwear;
  tilakStyle: CharacterTilakStyle;
  outfitStyle: CharacterOutfitStyle;
  primaryOutfitHex: string;
  secondaryOutfitHex: string;
  angavastramEnabled: boolean;
  accessory: CharacterAccessory;
  defaultVoiceName: string;
  voicePitchHint: 'deep' | 'warm' | 'bright';
  defaultEmotion: AvatarEmotionId;
  defaultGesture: AvatarGestureId;
  /** Optional custom imported .glb avatar reference stored in IndexedDB */
  customGlbId?: string;
  customGlbName?: string;
  customGlbTriangleCount?: number;
  customGlbMobileSafety?: 'safe' | 'warning' | 'heavy';
}

export interface ShotCastConfig {
  mode: 'solo' | 'dual_dialogue';
  primaryCharacterId: string;
  secondaryCharacterId?: string;
  activeSpeaker?: 'left' | 'right';
}

export interface StoredGlbRecord {
  id: string;
  name: string;
  blob: Blob;
  triangleCount: number;
  hasMorphMouth: boolean;
  hasJawBone: boolean;
  updatedAt: number;
}

export interface CharacterStylePresetMeta {
  id: CharacterStylePresetId;
  label: string;
  badge: string;
  description: string;
  accentHex: string;
  patch: Partial<CharacterDnaProfile>;
}

export const CHARACTER_STYLE_PRESETS: CharacterStylePresetMeta[] = [
  {
    id: 'sacred_vedic_3d',
    label: 'Sacred Vedic 3D',
    badge: 'PBR Silk',
    description: 'Warm temple rim lighting, rich zari silk & serene Acharya aura.',
    accentHex: '#F59E0B',
    patch: {
      stylePreset: 'sacred_vedic_3d',
      outfitStyle: 'vedic_kurta',
      primaryOutfitHex: '#D97706',
      secondaryOutfitHex: '#881337',
      angavastramEnabled: true,
      accessory: 'rudraksha_mala',
      tilakStyle: 'tripundra',
    },
  },
  {
    id: 'stylized_toon_3d',
    label: 'Stylized Pixar/Toon 3D',
    badge: 'Toon 3D',
    description: 'Expressive cel-shaded 3D look with vibrant colors & crisp silhouette.',
    accentHex: '#38BDF8',
    patch: {
      stylePreset: 'stylized_toon_3d',
      outfitStyle: 'vedic_kurta',
      primaryOutfitHex: '#2563EB',
      secondaryOutfitHex: '#F59E0B',
      angavastramEnabled: false,
      accessory: 'rudraksha_mala',
    },
  },
  {
    id: 'royal_mythological',
    label: 'Royal Mythological',
    badge: 'Mukut Gold',
    description: 'Ornate golden Mukut crown, royal crimson silk & heavy gold Haar.',
    accentHex: '#EAB308',
    patch: {
      stylePreset: 'royal_mythological',
      headwear: 'royal_mukut',
      outfitStyle: 'royal_silk',
      primaryOutfitHex: '#991B1B',
      secondaryOutfitHex: '#FBBF24',
      angavastramEnabled: true,
      accessory: 'gold_haar',
      tilakStyle: 'chandan_tilak',
    },
  },
  {
    id: 'modern_presenter',
    label: 'Modern Presenter',
    badge: 'Studio Host',
    description: 'Clean broadcast studio blazer & natural host styling for explainers.',
    accentHex: '#10B981',
    patch: {
      stylePreset: 'modern_presenter',
      headwear: 'none',
      outfitStyle: 'modern_blazer',
      primaryOutfitHex: '#1E293B',
      secondaryOutfitHex: '#F59E0B',
      angavastramEnabled: false,
      accessory: 'none',
      tilakStyle: 'none',
    },
  },
  {
    id: 'divine_golden_aura',
    label: 'Divine Golden Aura',
    badge: 'Luminous',
    description: 'Radiant golden halo backlight, luminous silk sheen & ceremonial glow.',
    accentHex: '#FDE047',
    patch: {
      stylePreset: 'divine_golden_aura',
      headwear: 'gold_circlet',
      outfitStyle: 'saree_drape',
      primaryOutfitHex: '#B45309',
      secondaryOutfitHex: '#FDE047',
      angavastramEnabled: true,
      accessory: 'gold_haar',
    },
  },
];

export const CHARACTER_ARCHETYPE_OPTIONS: Array<{
  id: CharacterArchetypeId;
  label: string;
  patch: Partial<CharacterDnaProfile>;
}> = [
  {
    id: 'guru_acharya',
    label: 'Guru / Acharya',
    patch: {
      archetype: 'guru_acharya',
      skinToneHex: '#F5C7A5',
      hairStyle: 'short_groomed',
      beardStyle: 'none',
      tilakStyle: 'tripundra',
      headwear: 'none',
      outfitStyle: 'vedic_kurta',
      angavastramEnabled: true,
      accessory: 'rudraksha_mala',
      ageLines: 0.35,
      defaultGesture: 'namaste',
      defaultEmotion: 'calm_devotional',
    },
  },
  {
    id: 'devi_narrator',
    label: 'Devi / Narrator',
    patch: {
      archetype: 'devi_narrator',
      hairStyle: 'long_flowing',
      beardStyle: 'none',
      tilakStyle: 'kumkum_bindi',
      headwear: 'gold_circlet',
      outfitStyle: 'saree_drape',
      angavastramEnabled: true,
      accessory: 'gold_haar',
      faceWidth: 0.92,
      jawStrength: 0.88,
      ageLines: 0.05,
      defaultGesture: 'abhaya_mudra',
      defaultEmotion: 'warm_smile',
    },
  },
  {
    id: 'young_seeker',
    label: 'Young Seeker / Shishya',
    patch: {
      archetype: 'young_seeker',
      hairStyle: 'side_part_modern',
      beardStyle: 'none',
      tilakStyle: 'chandan_tilak',
      headwear: 'none',
      outfitStyle: 'vedic_kurta',
      angavastramEnabled: false,
      accessory: 'rudraksha_mala',
      faceWidth: 0.94,
      jawStrength: 0.95,
      ageLines: 0.0,
      defaultGesture: 'explaining',
      defaultEmotion: 'inspiring',
    },
  },
  {
    id: 'sage_king',
    label: 'Rishi / Royal Sage',
    patch: {
      archetype: 'sage_king',
      hairStyle: 'ascetic_jata',
      beardStyle: 'sage_long',
      tilakStyle: 'tripundra',
      headwear: 'royal_mukut',
      outfitStyle: 'royal_silk',
      angavastramEnabled: true,
      accessory: 'gold_haar',
      faceWidth: 1.04,
      jawStrength: 1.08,
      ageLines: 0.72,
      defaultGesture: 'abhaya_mudra',
      defaultEmotion: 'calm_devotional',
    },
  },
  {
    id: 'modern_host',
    label: 'Modern Broadcast Host',
    patch: {
      archetype: 'modern_host',
      hairStyle: 'side_part_modern',
      beardStyle: 'short_trimmed',
      tilakStyle: 'none',
      headwear: 'none',
      outfitStyle: 'modern_blazer',
      angavastramEnabled: false,
      accessory: 'none',
      ageLines: 0.1,
      defaultGesture: 'explaining',
      defaultEmotion: 'warm_smile',
    },
  },
];

export const DEFAULT_STARTER_CHARACTERS: CharacterDnaProfile[] = [
  {
    id: 'char_acharya_vedvyas',
    name: 'Acharya Vedvyas',
    tagline: 'Calm Vedic Astrologer & Documentary Narrator',
    isBuiltIn: true,
    updatedAt: 1,
    stylePreset: 'sacred_vedic_3d',
    archetype: 'guru_acharya',
    skinToneHex: '#F5C7A5',
    hairColorHex: '#1A1514',
    eyeColorHex: '#271811',
    faceWidth: 1.0,
    jawStrength: 1.02,
    ageLines: 0.35,
    hairStyle: 'short_groomed',
    beardStyle: 'none',
    headwear: 'none',
    tilakStyle: 'tripundra',
    outfitStyle: 'vedic_kurta',
    primaryOutfitHex: '#D97706',
    secondaryOutfitHex: '#881337',
    angavastramEnabled: true,
    accessory: 'rudraksha_mala',
    defaultVoiceName: 'Charon',
    voicePitchHint: 'deep',
    defaultEmotion: 'calm_devotional',
    defaultGesture: 'namaste',
  },
  {
    id: 'char_devi_arundhati',
    name: 'Devi Arundhati',
    tagline: 'Graceful Spiritual Guide & Bhakti Storyteller',
    isBuiltIn: true,
    updatedAt: 2,
    stylePreset: 'divine_golden_aura',
    archetype: 'devi_narrator',
    skinToneHex: '#F7CEAC',
    hairColorHex: '#181316',
    eyeColorHex: '#2C1B14',
    faceWidth: 0.92,
    jawStrength: 0.88,
    ageLines: 0.05,
    hairStyle: 'long_flowing',
    beardStyle: 'none',
    headwear: 'gold_circlet',
    tilakStyle: 'kumkum_bindi',
    outfitStyle: 'saree_drape',
    primaryOutfitHex: '#9D174D',
    secondaryOutfitHex: '#F59E0B',
    angavastramEnabled: true,
    accessory: 'gold_haar',
    defaultVoiceName: 'Kore',
    voicePitchHint: 'warm',
    defaultEmotion: 'warm_smile',
    defaultGesture: 'abhaya_mudra',
  },
  {
    id: 'char_aarav_seeker',
    name: 'Aarav (Young Seeker)',
    tagline: 'Curious Shishya for Guru–Shishya Dialogues',
    isBuiltIn: true,
    updatedAt: 3,
    stylePreset: 'stylized_toon_3d',
    archetype: 'young_seeker',
    skinToneHex: '#F4C6A3',
    hairColorHex: '#1F1A18',
    eyeColorHex: '#251711',
    faceWidth: 0.94,
    jawStrength: 0.95,
    ageLines: 0.0,
    hairStyle: 'side_part_modern',
    beardStyle: 'none',
    headwear: 'none',
    tilakStyle: 'chandan_tilak',
    outfitStyle: 'vedic_kurta',
    primaryOutfitHex: '#1D4ED8',
    secondaryOutfitHex: '#FDE68A',
    angavastramEnabled: false,
    accessory: 'rudraksha_mala',
    defaultVoiceName: 'Puck',
    voicePitchHint: 'bright',
    defaultEmotion: 'inspiring',
    defaultGesture: 'explaining',
  },
  {
    id: 'char_modern_host',
    name: 'Rohan (Modern Host)',
    tagline: 'Crisp Studio Presenter for Universal Explainers',
    isBuiltIn: true,
    updatedAt: 4,
    stylePreset: 'modern_presenter',
    archetype: 'modern_host',
    skinToneHex: '#F6CBA8',
    hairColorHex: '#1B1918',
    eyeColorHex: '#261912',
    faceWidth: 0.98,
    jawStrength: 1.02,
    ageLines: 0.1,
    hairStyle: 'side_part_modern',
    beardStyle: 'short_trimmed',
    headwear: 'none',
    tilakStyle: 'none',
    outfitStyle: 'modern_blazer',
    primaryOutfitHex: '#1E293B',
    secondaryOutfitHex: '#F59E0B',
    angavastramEnabled: false,
    accessory: 'none',
    defaultVoiceName: 'Fenrir',
    voicePitchHint: 'warm',
    defaultEmotion: 'warm_smile',
    defaultGesture: 'explaining',
  },
];

export const DEFAULT_PRIMARY_CHARACTER_ID = 'char_acharya_vedvyas';
export const DEFAULT_SECONDARY_CHARACTER_ID = 'char_aarav_seeker';

const DB_NAME = 'omniflow_character_dna_db_v1';
const DB_VERSION = 1;
const STORE_CHARACTERS = 'characters';
const STORE_GLBS = 'glb_models';

let cachedProfiles: CharacterDnaProfile[] = DEFAULT_STARTER_CHARACTERS.map((c) => ({ ...c }));
const cachedGlbBuffers = new Map<string, ArrayBuffer>();
const listeners = new Set<() => void>();
let initPromise: Promise<CharacterDnaProfile[]> | null = null;

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeCharacterDnaChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function openCharacterDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CHARACTERS)) {
          db.createObjectStore(STORE_CHARACTERS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_GLBS)) {
          db.createObjectStore(STORE_GLBS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function mergeWithStarters(stored: CharacterDnaProfile[]): CharacterDnaProfile[] {
  const map = new Map<string, CharacterDnaProfile>();
  for (const starter of DEFAULT_STARTER_CHARACTERS) {
    map.set(starter.id, { ...starter });
  }
  for (const item of stored) {
    if (item && typeof item.id === 'string') {
      // Auto-upgrade legacy built-in Acharya default profile that had the old heavy beard/dark skin default
      if (
        item.id === 'char_acharya_vedvyas' &&
        item.isBuiltIn &&
        (item.updatedAt <= 2 ||
          (item.skinToneHex === '#D99B6C' && item.beardStyle === 'short_trimmed'))
      ) {
        map.set(item.id, {
          ...item,
          skinToneHex: '#F5C7A5',
          beardStyle: 'none',
        });
      } else {
        map.set(item.id, { ...item });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.isBuiltIn && !b.isBuiltIn) return -1;
    if (!a.isBuiltIn && b.isBuiltIn) return 1;
    return (a.updatedAt || 0) - (b.updatedAt || 0);
  });
}

/**
 * Hydrates saved characters and any custom .glb ArrayBuffers from IndexedDB into the synchronous cache.
 */
export function initCharacterDnaStore(): Promise<CharacterDnaProfile[]> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const db = await openCharacterDb();
    if (!db) return cachedProfiles;

    try {
      const storedChars = await new Promise<CharacterDnaProfile[]>((resolve) => {
        const tx = db.transaction(STORE_CHARACTERS, 'readonly');
        const req = tx.objectStore(STORE_CHARACTERS).getAll();
        req.onsuccess = () => resolve((req.result as CharacterDnaProfile[]) || []);
        req.onerror = () => resolve([]);
      });
      cachedProfiles = mergeWithStarters(storedChars);

      const storedGlbs = await new Promise<StoredGlbRecord[]>((resolve) => {
        const tx = db.transaction(STORE_GLBS, 'readonly');
        const req = tx.objectStore(STORE_GLBS).getAll();
        req.onsuccess = () => resolve((req.result as StoredGlbRecord[]) || []);
        req.onerror = () => resolve([]);
      });
      for (const rec of storedGlbs) {
        if (rec?.id && rec.blob) {
          try {
            const buf = await rec.blob.arrayBuffer();
            cachedGlbBuffers.set(rec.id, buf);
          } catch {
            // ignore corrupted blob
          }
        }
      }
      notifyListeners();
    } catch {
      // keep starter defaults
    }
    return cachedProfiles;
  })();
  return initPromise;
}

/** Synchronous read for 60fps Canvas/WebGL render loop and React UI. */
export function getCachedCharacterProfiles(): CharacterDnaProfile[] {
  return cachedProfiles;
}

export function getCharacterProfileById(id?: string | null): CharacterDnaProfile {
  if (id) {
    const found = cachedProfiles.find((c) => c.id === id);
    if (found) return found;
  }
  return cachedProfiles[0] || DEFAULT_STARTER_CHARACTERS[0];
}

export function getCachedGlbBuffer(glbId?: string | null): ArrayBuffer | null {
  if (!glbId) return null;
  return cachedGlbBuffers.get(glbId) || null;
}

export function computeCharacterDnaHash(profile: CharacterDnaProfile): string {
  return [
    profile.id,
    profile.stylePreset,
    profile.archetype,
    profile.skinToneHex,
    profile.hairColorHex,
    profile.eyeColorHex,
    profile.faceWidth.toFixed(2),
    profile.jawStrength.toFixed(2),
    profile.ageLines.toFixed(2),
    profile.hairStyle,
    profile.beardStyle,
    profile.headwear,
    profile.tilakStyle,
    profile.outfitStyle,
    profile.primaryOutfitHex,
    profile.secondaryOutfitHex,
    profile.angavastramEnabled ? '1' : '0',
    profile.accessory,
    profile.customGlbId || '',
  ].join('|');
}

export async function saveCharacterProfile(
  profile: CharacterDnaProfile,
): Promise<CharacterDnaProfile> {
  const next: CharacterDnaProfile = {
    ...profile,
    updatedAt: Date.now(),
  };

  const idx = cachedProfiles.findIndex((c) => c.id === next.id);
  if (idx >= 0) {
    cachedProfiles = cachedProfiles.map((c) => (c.id === next.id ? next : c));
  } else {
    cachedProfiles = [...cachedProfiles, next];
  }
  notifyListeners();

  const db = await openCharacterDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_CHARACTERS, 'readwrite');
        tx.objectStore(STORE_CHARACTERS).put(next);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return next;
}

export async function deleteCharacterProfile(id: string): Promise<void> {
  const target = cachedProfiles.find((c) => c.id === id);
  if (!target || target.isBuiltIn) return;

  cachedProfiles = cachedProfiles.filter((c) => c.id !== id);
  notifyListeners();

  const db = await openCharacterDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_CHARACTERS, 'readwrite');
        tx.objectStore(STORE_CHARACTERS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export async function saveCustomGlbRecord(record: StoredGlbRecord): Promise<void> {
  try {
    const buf = await record.blob.arrayBuffer();
    cachedGlbBuffers.set(record.id, buf);
  } catch {
    // ignore
  }
  notifyListeners();

  const db = await openCharacterDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_GLBS, 'readwrite');
        tx.objectStore(STORE_GLBS).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export function createBlankCustomCharacter(
  base?: CharacterDnaProfile,
  customName?: string,
): CharacterDnaProfile {
  const template = base || DEFAULT_STARTER_CHARACTERS[0];
  const uid = `char_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...template,
    id: uid,
    name: customName || `${template.name} Copy`,
    tagline: 'Custom 3D Digital Human',
    isBuiltIn: false,
    updatedAt: Date.now(),
  };
}
