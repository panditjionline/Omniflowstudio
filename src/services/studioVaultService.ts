import { CreatorBrandProfile, ScriptLanguageId, VisualPresetId } from '../data/creatorPresets';
import { BgmMode, BrowserMotionThemeId } from './browserNativeMp4Engine';
import { NormalizedStoryboardDoc, RenderAspectRatio } from './mp4DirectorService';
import {
  CustomUploadedGraphic,
  CustomVisualSkillProfile,
  loadCustomGraphics,
  loadVisualSkillProfiles,
  replaceAllCustomVisualsAndSkills,
} from './customVisualSkillStore';

import { generateViralSocialSeoPack } from './socialSeoGenerator';

// ---------- Upgrade #15A: Auto Social SEO Pack (Title, Description, Hashtags, Pinned Comment) ----------

export interface SocialSeoPack {
  title: string;
  description: string;
  hashtags: string[];
  pinnedComment: string;
  generatedAt: string;
}

export function generateDeterministicSocialSeoPack(params: {
  topic: string;
  narration: string;
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  language: ScriptLanguageId;
}): SocialSeoPack {
  const { topic, storyboard, brand, language } = params;
  const isVedic = brand.visualPreset === 'vedic_astrology';
  const isHindi = language === 'hindi_devanagari' || language === 'hinglish';
  const cleanTopic = (topic || storyboard.title || brand.brandName || 'Creator Video').trim();
  const cta = (brand.websiteCta || '').trim();

  const strictPack = generateViralSocialSeoPack({
    storyboard: {
      ...storyboard,
      language,
    },
    brand: {
      ...brand,
      language,
    },
    topicHint: cleanTopic,
  });

  const pinnedComment = isHindi
    ? isVedic
      ? `🙏 क्या आपके मन में "${cleanTopic}" या अपनी कुंडली से जुड़ा कोई प्रश्न है? कमेंट में अपना सवाल लिखें! ${cta ? `✨ ${cta}` : ''}`.trim()
      : `💬 "${cleanTopic}" पर आपकी क्या राय है? नीचे कमेंट में बताएं और अगला टॉपिक सजेस्ट करें! ${cta ? `🔗 ${cta}` : ''}`.trim()
    : `💬 What stood out most about "${cleanTopic}"? Drop your thoughts or next topic request below! ${cta ? `🔗 ${cta}` : ''}`.trim();

  return {
    title: strictPack.title,
    description: strictPack.description,
    hashtags: strictPack.hashtags,
    pinnedComment,
    generatedAt: new Date().toISOString(),
  };
}

// ---------- Upgrade #15B: Local Project Drafts Library (Quota-Safe localStorage) ----------

const STORAGE_PROJECT_DRAFTS_KEY = 'omniflow_studio_project_drafts_v1';
const MAX_LOCAL_DRAFTS = 20;

export interface StudioProjectDraft {
  id: string;
  name: string;
  updatedAt: string;
  topic: string;
  narration: string;
  storyboardJson: string;
  visualPreset: VisualPresetId;
  language: ScriptLanguageId;
  aspectRatio: RenderAspectRatio;
  motionTheme: BrowserMotionThemeId;
  bgmMode: BgmMode;
  enableOutro: boolean;
  enableAutoSfx: boolean;
  tickerText: string;
  enableLowerThird: boolean;
}

/**
 * Strips heavy `data:image/...` base64 payloads from storyboard JSON before saving
 * into localStorage so mobile browsers NEVER hit the 5MB quota limit.
 */
function stripHeavyBase64ImagesFromStoryboardJson(rawJson: string): string {
  try {
    const parsed = JSON.parse(rawJson) as { scenes?: Array<Record<string, unknown>> };
    if (Array.isArray(parsed.scenes)) {
      parsed.scenes = parsed.scenes.map((sc) => {
        if (typeof sc.imageUrl === 'string' && sc.imageUrl.startsWith('data:image/')) {
          const copy = { ...sc };
          delete copy.imageUrl;
          return copy;
        }
        return sc;
      });
    }
    return JSON.stringify(parsed, null, 2);
  } catch {
    return rawJson;
  }
}

export function loadProjectDrafts(): StudioProjectDraft[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_PROJECT_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudioProjectDraft[]) : [];
  } catch {
    return [];
  }
}

function persistProjectDrafts(drafts: StudioProjectDraft[]): void {
  try {
    window.localStorage.setItem(
      STORAGE_PROJECT_DRAFTS_KEY,
      JSON.stringify(drafts.slice(0, MAX_LOCAL_DRAFTS)),
    );
  } catch {
    // If quota is tight, trim oldest drafts and retry once
    try {
      window.localStorage.setItem(STORAGE_PROJECT_DRAFTS_KEY, JSON.stringify(drafts.slice(0, 8)));
    } catch {
      // ignore storage failure
    }
  }
}

export function saveProjectDraft(
  draftInput: Omit<StudioProjectDraft, 'id' | 'updatedAt'> & { id?: string },
): StudioProjectDraft[] {
  const existing = loadProjectDrafts();
  const id = draftInput.id || `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const entry: StudioProjectDraft = {
    ...draftInput,
    id,
    updatedAt: new Date().toISOString(),
    storyboardJson: stripHeavyBase64ImagesFromStoryboardJson(draftInput.storyboardJson),
  };
  const next = [entry, ...existing.filter((d) => d.id !== id)].slice(0, MAX_LOCAL_DRAFTS);
  persistProjectDrafts(next);
  return next;
}

export function duplicateProjectDraft(draftId: string): StudioProjectDraft[] {
  const existing = loadProjectDrafts();
  const found = existing.find((d) => d.id === draftId);
  if (!found) return existing;
  const copy: StudioProjectDraft = {
    ...found,
    id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${found.name} (Copy)`,
    updatedAt: new Date().toISOString(),
  };
  const next = [copy, ...existing].slice(0, MAX_LOCAL_DRAFTS);
  persistProjectDrafts(next);
  return next;
}

export function deleteProjectDraft(draftId: string): StudioProjectDraft[] {
  const next = loadProjectDrafts().filter((d) => d.id !== draftId);
  persistProjectDrafts(next);
  return next;
}

// ---------- Upgrade #15C: 1-Click Full Studio Backup Vault (.json Export / Import) ----------

export interface StudioBackupVaultPayload {
  schema: 'omniflow-studio-vault-v1' | 'omniflow-studio-vault-v2';
  exportedAt: string;
  includesApiKeys: boolean;
  entries: Record<string, string>;
  customGraphics?: CustomUploadedGraphic[];
  visualSkills?: CustomVisualSkillProfile[];
}

const SENSITIVE_KEY_PATTERNS = /api_key|apikey|elevenlabs_key|token|secret/i;

export function buildStudioBackupVaultJson(includeApiKeys = false): {
  json: string;
  keyCount: number;
} {
  const entries: Record<string, string> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith('omniflow_')) continue;
      if (!includeApiKeys && SENSITIVE_KEY_PATTERNS.test(k)) continue;
      const val = window.localStorage.getItem(k);
      if (typeof val === 'string') {
        entries[k] = val;
      }
    }
  } catch {
    // ignore
  }

  const payload: StudioBackupVaultPayload = {
    schema: 'omniflow-studio-vault-v1',
    exportedAt: new Date().toISOString(),
    includesApiKeys: includeApiKeys,
    entries,
  };
  return {
    json: JSON.stringify(payload, null, 2),
    keyCount: Object.keys(entries).length,
  };
}

export async function buildFullStudioBackupVaultJson(includeApiKeys = false): Promise<{
  json: string;
  keyCount: number;
  graphicCount: number;
  skillCount: number;
}> {
  const base = buildStudioBackupVaultJson(includeApiKeys);
  const parsed = JSON.parse(base.json) as StudioBackupVaultPayload;
  const [customGraphics, visualSkills] = await Promise.all([
    loadCustomGraphics(),
    loadVisualSkillProfiles(),
  ]);
  const fullPayload: StudioBackupVaultPayload = {
    ...parsed,
    schema: 'omniflow-studio-vault-v2',
    customGraphics,
    visualSkills,
  };
  return {
    json: JSON.stringify(fullPayload, null, 2),
    keyCount: base.keyCount,
    graphicCount: customGraphics.length,
    skillCount: visualSkills.length,
  };
}

export function restoreStudioBackupVaultJson(rawText: string): {
  restoredKeys: number;
  exportedAt?: string;
} {
  const parsed = JSON.parse(rawText) as Partial<StudioBackupVaultPayload>;
  if (
    (parsed.schema !== 'omniflow-studio-vault-v1' && parsed.schema !== 'omniflow-studio-vault-v2') ||
    !parsed.entries ||
    typeof parsed.entries !== 'object'
  ) {
    throw new Error('Invalid OmniFlow Studio Backup Vault JSON file.');
  }
  let restoredKeys = 0;
  for (const [k, v] of Object.entries(parsed.entries)) {
    if (!k.startsWith('omniflow_') || typeof v !== 'string') continue;
    try {
      window.localStorage.setItem(k, v);
      restoredKeys += 1;
    } catch {
      // skip oversized key
    }
  }
  return {
    restoredKeys,
    exportedAt: parsed.exportedAt,
  };
}

export async function restoreFullStudioBackupVaultJson(rawText: string): Promise<{
  restoredKeys: number;
  restoredGraphics: number;
  restoredSkills: number;
  exportedAt?: string;
}> {
  const base = restoreStudioBackupVaultJson(rawText);
  const parsed = JSON.parse(rawText) as Partial<StudioBackupVaultPayload>;
  const { restoredGraphics, restoredSkills } = await replaceAllCustomVisualsAndSkills({
    customGraphics: Array.isArray(parsed.customGraphics) ? parsed.customGraphics : [],
    visualSkills: Array.isArray(parsed.visualSkills) ? parsed.visualSkills : [],
  });
  return {
    ...base,
    restoredGraphics,
    restoredSkills,
  };
}
