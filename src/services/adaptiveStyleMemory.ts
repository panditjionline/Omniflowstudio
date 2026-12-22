/**
 * Local Adaptive Style Memory & Shareable Skill/Preset Pack Engine
 *
 * Privacy & Transparency Architecture:
 *  - 100% browser-local preferences (tiny JSON < 4 KB in localStorage) — NO cloud upload,
 *    NO personal/sensitive data, and NO claim of LLM model weight training/fine-tuning.
 *  - Tracks ONLY lightweight creative preferences & anonymized usage counters:
 *      • preferred 2D motion theme, 2D scene template, BGM mood, aspect ratio, zoom/speed pacing
 *      • non-sensitive usage counts for templates, edit intents, custom graphics, and visual skills
 *  - Shareable Skill & Preset Packs (`omniflow-skill-pack-v1`):
 *      • Exports ONLY reusable Visual Skill Profiles, Custom Graphics (SVG/PNG/WebP), and
 *        optional creative preset defaults (theme/template/BGM/pacing).
 *      • Strictly EXCLUDES brand names, logos, CTAs, API keys, chat history, scripts, and raw clips.
 *      • Safe Import enforces a 12 MB cap, strict SVG sanitization, and non-destructive IndexedDB merge.
 */

import type { Scene2dTemplateId } from './characterRig2dEngine';
import {
  CustomUploadedGraphic,
  CustomVisualSkillProfile,
  loadCustomGraphics,
  loadVisualSkillProfiles,
  sanitizeSvgMarkup,
  saveCustomGraphic,
  saveVisualSkillProfile,
  svgToSafeDataUrl,
} from './customVisualSkillStore';
import type { BrowserMotionThemeId } from './motionThemes';
import type { CustomMotionPreset, CustomParticleStyle, SceneLayoutMode } from './mp4DirectorService';
import type { BgmMode } from './proceduralAudioEngine';

export type EditIntentBucket =
  | 'color_shift'
  | 'speed_zoom'
  | 'character_rig'
  | 'sfx_cue'
  | 'svg_overlay'
  | 'media_route'
  | 'template_switch';

export interface AdaptiveStyleMemoryState {
  version: 1;
  preferredTheme?: BrowserMotionThemeId;
  preferredTemplateId?: Scene2dTemplateId;
  preferredBgmMode?: BgmMode;
  preferredAspectRatio?: '9:16' | '16:9' | '1:1';
  preferredZoom?: number;
  preferredSpeed?: number;
  themeCounts: Record<string, number>;
  templateCounts: Record<string, number>;
  bgmCounts: Record<string, number>;
  editIntentCounts: Record<EditIntentBucket, number>;
  graphicUsageCounts: Record<string, number>;
  skillUsageCounts: Record<string, number>;
  totalInteractions: number;
  updatedAt: string;
}

export interface AdaptiveStyleSuggestion {
  hasSuggestion: boolean;
  theme?: BrowserMotionThemeId;
  templateId?: Scene2dTemplateId;
  bgmMode?: BgmMode;
  topEditIntent?: EditIntentBucket;
  summaryText: string;
  interactionCount: number;
}

export interface ShareablePackPresetDefaults {
  motionTheme?: BrowserMotionThemeId;
  sceneTemplateId?: Scene2dTemplateId;
  bgmMode?: BgmMode;
  zoomIntensity?: number;
  motionSpeed?: number;
}

export interface ShareableSkillPresetPackV1 {
  schema: 'omniflow-skill-pack-v1';
  version: 1;
  packName: string;
  exportedAt: string;
  privacyNote: string;
  presetDefaults?: ShareablePackPresetDefaults;
  visualSkills: CustomVisualSkillProfile[];
  customGraphics: CustomUploadedGraphic[];
}

export interface ImportedSkillPackResult {
  packName: string;
  importedSkills: number;
  importedGraphics: number;
  skippedItems: number;
  presetDefaults?: ShareablePackPresetDefaults;
}

const STORAGE_STYLE_MEMORY_KEY = 'omniflow_adaptive_style_memory_v1';
export const ADAPTIVE_STYLE_MEMORY_CHANGED_EVENT = 'omniflow:adaptive-style-memory-changed';
const MAX_IMPORT_PACK_BYTES = 12 * 1024 * 1024; // 12 MB strict guard

const VALID_THEMES: readonly BrowserMotionThemeId[] = [
  'stick-story',
  'inside-out',
  'paper-atlas',
  'anime-dramatic',
];

const VALID_TEMPLATES: readonly Scene2dTemplateId[] = [
  'explainer_infographic',
  'character_storytelling',
  'editorial_documentary',
  'devotional_vedic',
  'motivational_journey',
  'anime_dramatic_2d',
];

const VALID_BGM_MODES: readonly BgmMode[] = [
  'none',
  'auto_match',
  'vedic_tanpura',
  'tech_cyber',
  'cinematic_rise',
  'corporate_news',
  'mystery_suspense',
];

const VALID_PARTICLES: readonly CustomParticleStyle[] = [
  'dust',
  'sparks',
  'petals',
  'stars',
  'default',
  'gold_sparks',
  'cosmic_stars',
  'ember_rise',
  'minimal',
  'none',
];

const VALID_MOTIONS: readonly CustomMotionPreset[] = ['float', 'pulse', 'orbit', 'ken-burns'];

const VALID_LAYOUTS: readonly SceneLayoutMode[] = [
  'standard_emblem',
  'split_compare',
  'bullet_list_123',
];

export const EDIT_INTENT_LABELS: Record<EditIntentBucket, string> = {
  color_shift: 'Color / Palette Shifts',
  speed_zoom: 'Camera Zoom & Pacing',
  character_rig: '2D Character & Gesture Tweaks',
  sfx_cue: 'SFX & Audio Cues',
  svg_overlay: 'AI SVG & Graphic Overlays',
  media_route: 'Uploaded Media Layering',
  template_switch: '2D Style & Template Switches',
};

function createEmptyMemoryState(): AdaptiveStyleMemoryState {
  return {
    version: 1,
    themeCounts: {},
    templateCounts: {},
    bgmCounts: {},
    editIntentCounts: {
      color_shift: 0,
      speed_zoom: 0,
      character_rig: 0,
      sfx_cue: 0,
      svg_overlay: 0,
      media_route: 0,
      template_switch: 0,
    },
    graphicUsageCounts: {},
    skillUsageCounts: {},
    totalInteractions: 0,
    updatedAt: new Date().toISOString(),
  };
}

function notifyMemoryChanged(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ADAPTIVE_STYLE_MEMORY_CHANGED_EVENT));
    }
  } catch {
    // ignore
  }
}

function bumpCounter(map: Record<string, number>, key: string, maxKeys = 24): Record<string, number> {
  const next = { ...map, [key]: (map[key] || 0) + 1 };
  const entries = Object.entries(next);
  if (entries.length <= maxKeys) return next;
  // Keep top N keys so localStorage JSON stays tiny (< 4 KB)
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, maxKeys));
}

function getTopKey(map: Record<string, number>): string | undefined {
  let bestKey: string | undefined;
  let bestVal = 0;
  for (const [k, v] of Object.entries(map)) {
    if (typeof v === 'number' && v > bestVal) {
      bestVal = v;
      bestKey = k;
    }
  }
  return bestKey;
}

export function loadAdaptiveStyleMemory(): AdaptiveStyleMemoryState {
  try {
    if (typeof window === 'undefined') return createEmptyMemoryState();
    const raw = window.localStorage.getItem(STORAGE_STYLE_MEMORY_KEY);
    if (!raw) return createEmptyMemoryState();
    const parsed = JSON.parse(raw) as Partial<AdaptiveStyleMemoryState>;
    const empty = createEmptyMemoryState();
    return {
      ...empty,
      ...parsed,
      version: 1,
      themeCounts: parsed.themeCounts && typeof parsed.themeCounts === 'object' ? parsed.themeCounts : {},
      templateCounts:
        parsed.templateCounts && typeof parsed.templateCounts === 'object' ? parsed.templateCounts : {},
      bgmCounts: parsed.bgmCounts && typeof parsed.bgmCounts === 'object' ? parsed.bgmCounts : {},
      editIntentCounts: {
        ...empty.editIntentCounts,
        ...(parsed.editIntentCounts || {}),
      },
      graphicUsageCounts:
        parsed.graphicUsageCounts && typeof parsed.graphicUsageCounts === 'object'
          ? parsed.graphicUsageCounts
          : {},
      skillUsageCounts:
        parsed.skillUsageCounts && typeof parsed.skillUsageCounts === 'object'
          ? parsed.skillUsageCounts
          : {},
      totalInteractions: typeof parsed.totalInteractions === 'number' ? parsed.totalInteractions : 0,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : empty.updatedAt,
    };
  } catch {
    return createEmptyMemoryState();
  }
}

function saveAdaptiveStyleMemory(state: AdaptiveStyleMemoryState): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_STYLE_MEMORY_KEY, JSON.stringify(state));
    notifyMemoryChanged();
  } catch {
    // ignore storage quota errors
  }
}

export function recordStylePreferenceSignal(signal: {
  theme?: BrowserMotionThemeId;
  templateId?: Scene2dTemplateId;
  bgmMode?: BgmMode;
  aspectRatio?: '9:16' | '16:9' | '1:1';
  zoomIntensity?: number;
  motionSpeed?: number;
  graphicId?: string;
  skillId?: string;
}): AdaptiveStyleMemoryState {
  const cur = loadAdaptiveStyleMemory();
  let changed = false;

  if (signal.theme && VALID_THEMES.includes(signal.theme)) {
    cur.themeCounts = bumpCounter(cur.themeCounts, signal.theme, 8);
    cur.preferredTheme = (getTopKey(cur.themeCounts) as BrowserMotionThemeId) || signal.theme;
    changed = true;
  }
  if (signal.templateId && VALID_TEMPLATES.includes(signal.templateId)) {
    cur.templateCounts = bumpCounter(cur.templateCounts, signal.templateId, 12);
    cur.preferredTemplateId =
      (getTopKey(cur.templateCounts) as Scene2dTemplateId) || signal.templateId;
    changed = true;
  }
  if (signal.bgmMode && signal.bgmMode !== 'upload_bgm' && VALID_BGM_MODES.includes(signal.bgmMode)) {
    cur.bgmCounts = bumpCounter(cur.bgmCounts, signal.bgmMode, 10);
    cur.preferredBgmMode = (getTopKey(cur.bgmCounts) as BgmMode) || signal.bgmMode;
    changed = true;
  }
  if (signal.aspectRatio) {
    cur.preferredAspectRatio = signal.aspectRatio;
    changed = true;
  }
  if (typeof signal.zoomIntensity === 'number' && Number.isFinite(signal.zoomIntensity)) {
    cur.preferredZoom = Math.max(0.7, Math.min(1.6, Number(signal.zoomIntensity.toFixed(2))));
    changed = true;
  }
  if (typeof signal.motionSpeed === 'number' && Number.isFinite(signal.motionSpeed)) {
    cur.preferredSpeed = Math.max(0.6, Math.min(1.6, Number(signal.motionSpeed.toFixed(2))));
    changed = true;
  }
  if (signal.graphicId) {
    cur.graphicUsageCounts = bumpCounter(cur.graphicUsageCounts, signal.graphicId, 20);
    changed = true;
  }
  if (signal.skillId) {
    cur.skillUsageCounts = bumpCounter(cur.skillUsageCounts, signal.skillId, 20);
    changed = true;
  }

  if (changed) {
    cur.totalInteractions += 1;
    cur.updatedAt = new Date().toISOString();
    saveAdaptiveStyleMemory(cur);
  }
  return cur;
}

/**
 * Classifies a natural-language edit instruction into a non-sensitive pattern bucket.
 * Never stores the raw instruction text!
 */
export function classifyEditIntentBucket(instruction: string): EditIntentBucket {
  const lower = String(instruction || '').toLowerCase();
  if (/(template|टेम्पलेट|anime|एनीमे|dramatic|ड्रामैटिक|explainer|documentary|storytelling|vedic\s*look)/.test(lower)) {
    return 'template_switch';
  }
  if (/(bell|घंटी|whoosh|chime|sfx|bgm|music|संगीत|sound)/.test(lower)) {
    return 'sfx_cue';
  }
  if (/(character|किरदार|rig|educator|founder|seeker|student|sage|pointing|walking|meditating|explaining)/.test(lower)) {
    return 'character_rig';
  }
  if (/(zoom|ज़ूम|fast|तेज़|slow|धीमा|speed|motion|pan|camera)/.test(lower)) {
    return 'speed_zoom';
  }
  if (/(svg|चक्र|त्रिशूल|ॐ|om|lotus|icon|symbol|graphic|sticker|logo)/.test(lower)) {
    return 'svg_overlay';
  }
  if (/(photo|फोटो|video|clip|upload|image|backdrop|background\s*me)/.test(lower)) {
    return 'media_route';
  }
  return 'color_shift';
}

export function recordEditIntentSignal(bucket: EditIntentBucket): AdaptiveStyleMemoryState {
  const cur = loadAdaptiveStyleMemory();
  cur.editIntentCounts[bucket] = (cur.editIntentCounts[bucket] || 0) + 1;
  cur.totalInteractions += 1;
  cur.updatedAt = new Date().toISOString();
  saveAdaptiveStyleMemory(cur);
  return cur;
}

export function resetAdaptiveStyleMemory(): AdaptiveStyleMemoryState {
  const fresh = createEmptyMemoryState();
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_STYLE_MEMORY_KEY);
      notifyMemoryChanged();
    }
  } catch {
    // ignore
  }
  return fresh;
}

const THEME_SHORT_LABEL: Record<BrowserMotionThemeId, string> = {
  'stick-story': 'Editorial Story',
  'inside-out': 'Inside Out',
  'paper-atlas': 'Paper Atlas',
  'anime-dramatic': 'Anime / Dramatic 2D',
};

const TEMPLATE_SHORT_LABEL: Record<Scene2dTemplateId, string> = {
  explainer_infographic: 'Explainer / Infographic',
  character_storytelling: '2D Storytelling',
  editorial_documentary: 'Editorial Documentary',
  devotional_vedic: 'Devotional / Vedic',
  motivational_journey: 'Motivational Journey',
  anime_dramatic_2d: 'Anime / Dramatic 2D',
};

const BGM_SHORT_LABEL: Record<string, string> = {
  none: 'No BGM',
  auto_match: 'Auto-Match BGM',
  vedic_tanpura: 'Vedic Tanpura',
  tech_cyber: 'Tech / Cyber',
  cinematic_rise: 'Cinematic Rise',
  corporate_news: 'Corporate News',
  mystery_suspense: 'Mystery Suspense',
};

export function getAdaptiveStyleSuggestion(
  memory?: AdaptiveStyleMemoryState,
): AdaptiveStyleSuggestion {
  const state = memory || loadAdaptiveStyleMemory();
  if (state.totalInteractions < 2 || (!state.preferredTheme && !state.preferredTemplateId)) {
    return {
      hasSuggestion: false,
      summaryText: '',
      interactionCount: state.totalInteractions,
    };
  }

  const topIntent = getTopKey(state.editIntentCounts) as EditIntentBucket | undefined;
  const parts: string[] = [];
  if (state.preferredTemplateId) {
    parts.push(TEMPLATE_SHORT_LABEL[state.preferredTemplateId] || state.preferredTemplateId);
  }
  if (state.preferredTheme) {
    parts.push(THEME_SHORT_LABEL[state.preferredTheme] || state.preferredTheme);
  }
  if (state.preferredBgmMode && BGM_SHORT_LABEL[state.preferredBgmMode]) {
    parts.push(BGM_SHORT_LABEL[state.preferredBgmMode]);
  }

  return {
    hasSuggestion: parts.length > 0,
    theme: state.preferredTheme,
    templateId: state.preferredTemplateId,
    bgmMode: state.preferredBgmMode,
    topEditIntent: topIntent,
    summaryText: parts.join(' · '),
    interactionCount: state.totalInteractions,
  };
}

export interface SmartStudioMemoryHints {
  topGraphicIds: string[];
  topSkillIds: string[];
  suggestedKeywords: string[];
  suggestedPrompts: Array<{ label: string; prompt: string }>;
}

const EDIT_BUCKET_SUGGESTED_PROMPTS: Record<EditIntentBucket, { label: string; prompt: string }> = {
  color_shift: {
    label: 'Storm Indigo + Crimson Rim',
    prompt: 'बैकग्राउंड गहरा स्टॉर्म इंडिगो और क्रिमसन रिम-लाइट ग्लो रखो, हाई कॉन्ट्रास्ट 2D लुक दो',
  },
  speed_zoom: {
    label: 'Punchy Dramatic Zoom + Sparks',
    prompt: 'ज़ूम थोड़ा तेज़ और पंच वाला करो, सुनहरे और सियान स्पार्क्स चलाओ',
  },
  character_rig: {
    label: 'Expressive 2D Character Pointing',
    prompt: '2D कैरेक्टर रिग को पॉइंटिंग जेस्चर और चमकते रिम-लाइट के साथ दिखाओ',
  },
  sfx_cue: {
    label: 'Temple Bell / Impact Accent',
    prompt: 'इस शॉट पर क्रिस्प घंटी और सैक्रेड ग्लो के साथ शांत फोकस बनाओ',
  },
  svg_overlay: {
    label: 'Animated Golden Emblem SVG',
    prompt: 'केंद्र में चमकता हुआ सुनहरा सिंबल SVG दिखाओ जो स्मूदली फ्लोट करे',
  },
  media_route: {
    label: 'Clean Scrim for Uploaded Media',
    prompt: 'अपलोडेड फोटो या क्लिप के ऊपर गहरा रीडेबल स्क्रिम और शार्प गोल्डन एक्सेंट रखो',
  },
  template_switch: {
    label: 'Anime / Dramatic 2D Look',
    prompt: 'Anime Dramatic 2D स्टाइल में हाई-कॉन्ट्रास्ट नाइट ग्लो और स्पार्क्स लगाओ',
  },
};

const TEMPLATE_KEYWORD_HINTS: Record<string, string[]> = {
  devotional_vedic: ['दीपक', 'कुंडली', 'मंत्र', 'शनि', 'उपाय', 'कलश'],
  anime_dramatic_2d: ['action', 'impact', 'शक्ति', 'चुनौती', 'जीत', 'breakthrough'],
  character_storytelling: ['कहानी', 'मेहनत', 'सफर', 'सीख', 'दोस्त'],
  explainer_infographic: ['step', 'chart', 'data', 'नियम', 'सीखें'],
  editorial_documentary: ['business', 'growth', 'पैसा', 'निवेश', 'बाज़ार'],
  motivational_journey: ['लक्ष्य', 'सफलता', 'हिम्मत', 'focus', 'rise'],
};

/**
 * Derives non-sensitive keyword chips, top used asset IDs, and quick edit suggestions
 * purely from local browser pattern counters.
 */
export function getSmartStudioHintsFromMemory(
  memory?: AdaptiveStyleMemoryState,
): SmartStudioMemoryHints {
  const state = memory || loadAdaptiveStyleMemory();

  const topGraphicIds = Object.entries(state.graphicUsageCounts)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => id);

  const topSkillIds = Object.entries(state.skillUsageCounts)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => id);

  const topTemplates = Object.entries(state.templateCounts)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([id]) => id);

  const keywordPool = new Set<string>();
  for (const tplId of topTemplates) {
    for (const kw of TEMPLATE_KEYWORD_HINTS[tplId] || []) {
      keywordPool.add(kw);
    }
  }

  const topBuckets = (Object.entries(state.editIntentCounts) as Array<[EditIntentBucket, number]>)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([bucket]) => bucket);

  const suggestedPrompts = topBuckets.map((b) => EDIT_BUCKET_SUGGESTED_PROMPTS[b]);

  return {
    topGraphicIds,
    topSkillIds,
    suggestedKeywords: Array.from(keywordPool).slice(0, 8),
    suggestedPrompts,
  };
}

// ---------- Shareable Skill & Preset Pack (Export / Safe Import) ----------

function sanitizeHexColor(raw: unknown, fallback: string): string {
  const str = String(raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(str) ? str : fallback;
}

function sanitizeImportedGraphicDataUrl(
  rawDataUrl: unknown,
  rawMimeType: unknown,
): { dataUrl: string; mimeType: CustomUploadedGraphic['mimeType'] } | null {
  const str = String(rawDataUrl || '').trim();
  if (!str || str.length > 2_500_000) return null;

  // Handle SVG data URLs: decode and strictly re-run sanitizeSvgMarkup!
  if (rawMimeType === 'image/svg+xml' || str.startsWith('data:image/svg+xml')) {
    let rawSvg = '';
    try {
      const commaIdx = str.indexOf(',');
      if (commaIdx === -1) return null;
      const meta = str.slice(0, commaIdx).toLowerCase();
      const body = str.slice(commaIdx + 1);
      rawSvg = meta.includes(';base64') ? atob(body) : decodeURIComponent(body);
    } catch {
      return null;
    }
    const safeSvg = sanitizeSvgMarkup(rawSvg);
    if (!safeSvg) return null;
    const safeUrl = svgToSafeDataUrl(safeSvg);
    return safeUrl ? { dataUrl: safeUrl, mimeType: 'image/svg+xml' } : null;
  }

  // Allow ONLY raster image data URLs (PNG/WebP/JPEG) — never HTML/JS/external URLs
  if (/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=\s]+$/.test(str)) {
    const mimeType: CustomUploadedGraphic['mimeType'] = str.startsWith('data:image/webp')
      ? 'image/webp'
      : str.startsWith('data:image/jpeg')
        ? 'image/jpeg'
        : 'image/png';
    return { dataUrl: str, mimeType };
  }

  return null;
}

/**
 * Builds a clean, privacy-safe Shareable Skill & Preset Pack JSON.
 * Strictly includes ONLY reusable visual skills, custom graphics, and optional creative defaults.
 * Strictly EXCLUDES brand names, logos, CTAs, API keys, chat history, scripts, and raw clips.
 */
export async function buildShareableSkillPackJson(options?: {
  packName?: string;
  includePresetDefaults?: boolean;
  currentMotionTheme?: BrowserMotionThemeId;
  currentTemplateId?: Scene2dTemplateId;
  currentBgmMode?: BgmMode;
}): Promise<{ json: string; pack: ShareableSkillPresetPackV1 }> {
  const [skills, graphics] = await Promise.all([
    loadVisualSkillProfiles(),
    loadCustomGraphics(),
  ]);
  const memory = loadAdaptiveStyleMemory();

  // Strip to explicit allowlisted fields so zero stray or personal metadata ever leaks
  const cleanSkills: CustomVisualSkillProfile[] = skills.map((s) => ({
    id: String(s.id),
    name: String(s.name || 'Visual Skill').slice(0, 64),
    sourceFileName: String(s.sourceFileName || 'skill-pack.json').slice(0, 64),
    description: String(s.description || '').slice(0, 240),
    bgTop: sanitizeHexColor(s.bgTop, '#090D1F'),
    bgBottom: sanitizeHexColor(s.bgBottom, '#1C0B2B'),
    accent: sanitizeHexColor(s.accent, '#F59E0B'),
    glowColor: sanitizeHexColor(s.glowColor, '#FACC15'),
    particles: VALID_PARTICLES.includes(s.particles) ? s.particles : 'dust',
    zoomIntensity: Math.max(0.6, Math.min(1.8, Number(s.zoomIntensity) || 1.08)),
    motionSpeed: Math.max(0.5, Math.min(1.8, Number(s.motionSpeed) || 1.0)),
    defaultLayoutMode:
      s.defaultLayoutMode && VALID_LAYOUTS.includes(s.defaultLayoutMode)
        ? s.defaultLayoutMode
        : undefined,
    preferredMotionPreset: VALID_MOTIONS.includes(s.preferredMotionPreset)
      ? s.preferredMotionPreset
      : 'float',
    triggerKeywords: Array.isArray(s.triggerKeywords)
      ? s.triggerKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 16)
      : [],
    createdAt: s.createdAt || new Date().toISOString(),
  }));

  const cleanGraphics: CustomUploadedGraphic[] = graphics.map((g) => ({
    id: String(g.id),
    name: String(g.name || 'Custom Graphic').slice(0, 48),
    dataUrl: g.dataUrl,
    mimeType: g.mimeType,
    motionPreset: VALID_MOTIONS.includes(g.motionPreset) ? g.motionPreset : 'float',
    triggerKeywords: Array.isArray(g.triggerKeywords)
      ? g.triggerKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 16)
      : [],
    scale: Math.max(0.3, Math.min(2.0, Number(g.scale) || 1)),
    opacity: Math.max(0.1, Math.min(1.0, Number(g.opacity) || 1)),
    createdAt: g.createdAt || new Date().toISOString(),
  }));

  const safeBgm =
    options?.currentBgmMode &&
    options.currentBgmMode !== 'upload_bgm' &&
    VALID_BGM_MODES.includes(options.currentBgmMode)
      ? options.currentBgmMode
      : memory.preferredBgmMode && memory.preferredBgmMode !== 'upload_bgm'
        ? memory.preferredBgmMode
        : undefined;

  const presetDefaults: ShareablePackPresetDefaults | undefined =
    options?.includePresetDefaults === false
      ? undefined
      : {
          motionTheme: options?.currentMotionTheme || memory.preferredTheme,
          sceneTemplateId: options?.currentTemplateId || memory.preferredTemplateId,
          bgmMode: safeBgm,
          zoomIntensity: memory.preferredZoom,
          motionSpeed: memory.preferredSpeed,
        };

  const pack: ShareableSkillPresetPackV1 = {
    schema: 'omniflow-skill-pack-v1',
    version: 1,
    packName: (options?.packName || 'OmniFlow Creator Style Pack').trim().slice(0, 64),
    exportedAt: new Date().toISOString(),
    privacyNote:
      'Contains only reusable 2D visual skills, custom graphics, and creative style presets. Brand identity, logos, API keys, chats, and personal scripts are strictly excluded.',
    presetDefaults,
    visualSkills: cleanSkills,
    customGraphics: cleanGraphics,
  };

  return {
    json: JSON.stringify(pack, null, 2),
    pack,
  };
}

/**
 * Safely validates, sanitizes, and non-destructively merges a Shareable Skill & Preset Pack `.json`
 * into the user's local IndexedDB stores without deleting existing graphics or skills.
 */
export async function importShareableSkillPackJson(
  rawJson: string,
): Promise<ImportedSkillPackResult> {
  if (!rawJson || !rawJson.trim()) {
    throw new Error('Selected pack file is empty.');
  }
  if (rawJson.length > MAX_IMPORT_PACK_BYTES) {
    throw new Error('Pack file exceeds the 12 MB browser-safe import limit.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please choose a valid OmniFlow Skill Pack (.json).');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid pack structure.');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.schema !== 'omniflow-skill-pack-v1') {
    throw new Error(
      'Unsupported pack schema. Expected "omniflow-skill-pack-v1" exported from Packs & Memory.',
    );
  }

  const packName = String(obj.packName || 'Imported Style Pack').trim().slice(0, 64);
  const rawSkills = Array.isArray(obj.visualSkills) ? obj.visualSkills : [];
  const rawGraphics = Array.isArray(obj.customGraphics) ? obj.customGraphics : [];

  let importedSkills = 0;
  let importedGraphics = 0;
  let skippedItems = 0;

  // 1. Validate & non-destructively merge Visual Skills (capped at 40 per pack)
  for (const item of rawSkills.slice(0, 40)) {
    if (!item || typeof item !== 'object') {
      skippedItems += 1;
      continue;
    }
    const r = item as Record<string, unknown>;
    const name = String(r.name || '').trim().slice(0, 64);
    if (!name) {
      skippedItems += 1;
      continue;
    }
    const profile: CustomVisualSkillProfile = {
      id:
        typeof r.id === 'string' && r.id.trim().length >= 3
          ? r.id.trim().slice(0, 64)
          : `skill_imp_${Date.now()}_${importedSkills}`,
      name,
      sourceFileName: String(r.sourceFileName || `${packName}.json`).slice(0, 64),
      description: String(r.description || 'Imported visual style skill').slice(0, 240),
      bgTop: sanitizeHexColor(r.bgTop, '#090D1F'),
      bgBottom: sanitizeHexColor(r.bgBottom, '#1C0B2B'),
      accent: sanitizeHexColor(r.accent, '#F59E0B'),
      glowColor: sanitizeHexColor(r.glowColor, '#FACC15'),
      particles: VALID_PARTICLES.includes(r.particles as CustomParticleStyle)
        ? (r.particles as CustomParticleStyle)
        : 'dust',
      zoomIntensity: Math.max(0.6, Math.min(1.8, Number(r.zoomIntensity) || 1.08)),
      motionSpeed: Math.max(0.5, Math.min(1.8, Number(r.motionSpeed) || 1.0)),
      defaultLayoutMode: VALID_LAYOUTS.includes(r.defaultLayoutMode as SceneLayoutMode)
        ? (r.defaultLayoutMode as SceneLayoutMode)
        : undefined,
      preferredMotionPreset: VALID_MOTIONS.includes(r.preferredMotionPreset as CustomMotionPreset)
        ? (r.preferredMotionPreset as CustomMotionPreset)
        : 'float',
      triggerKeywords: Array.isArray(r.triggerKeywords)
        ? r.triggerKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 16)
        : [],
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    };
    await saveVisualSkillProfile(profile);
    importedSkills += 1;
  }

  // 2. Validate, sanitize SVGs & non-destructively merge Custom Graphics (capped at 40 per pack)
  for (const item of rawGraphics.slice(0, 40)) {
    if (!item || typeof item !== 'object') {
      skippedItems += 1;
      continue;
    }
    const r = item as Record<string, unknown>;
    const sanitizedMedia = sanitizeImportedGraphicDataUrl(r.dataUrl, r.mimeType);
    if (!sanitizedMedia) {
      skippedItems += 1;
      continue;
    }
    const graphic: CustomUploadedGraphic = {
      id:
        typeof r.id === 'string' && r.id.trim().length >= 3
          ? r.id.trim().slice(0, 64)
          : `gfx_imp_${Date.now()}_${importedGraphics}`,
      name: String(r.name || 'Imported Graphic').trim().slice(0, 48) || 'Imported Graphic',
      dataUrl: sanitizedMedia.dataUrl,
      mimeType: sanitizedMedia.mimeType,
      motionPreset: VALID_MOTIONS.includes(r.motionPreset as CustomMotionPreset)
        ? (r.motionPreset as CustomMotionPreset)
        : 'float',
      triggerKeywords: Array.isArray(r.triggerKeywords)
        ? r.triggerKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 16)
        : [],
      scale: Math.max(0.3, Math.min(2.0, Number(r.scale) || 1)),
      opacity: Math.max(0.1, Math.min(1.0, Number(r.opacity) || 1)),
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    };
    await saveCustomGraphic(graphic);
    importedGraphics += 1;
  }

  // 3. Extract optional creative preset defaults (validated against allowlists)
  let presetDefaults: ShareablePackPresetDefaults | undefined;
  if (obj.presetDefaults && typeof obj.presetDefaults === 'object') {
    const pd = obj.presetDefaults as Record<string, unknown>;
    const cleanPd: ShareablePackPresetDefaults = {};
    if (VALID_THEMES.includes(pd.motionTheme as BrowserMotionThemeId)) {
      cleanPd.motionTheme = pd.motionTheme as BrowserMotionThemeId;
    }
    if (VALID_TEMPLATES.includes(pd.sceneTemplateId as Scene2dTemplateId)) {
      cleanPd.sceneTemplateId = pd.sceneTemplateId as Scene2dTemplateId;
    }
    if (VALID_BGM_MODES.includes(pd.bgmMode as BgmMode)) {
      cleanPd.bgmMode = pd.bgmMode as BgmMode;
    }
    if (typeof pd.zoomIntensity === 'number' && Number.isFinite(pd.zoomIntensity)) {
      cleanPd.zoomIntensity = Math.max(0.7, Math.min(1.6, pd.zoomIntensity));
    }
    if (typeof pd.motionSpeed === 'number' && Number.isFinite(pd.motionSpeed)) {
      cleanPd.motionSpeed = Math.max(0.6, Math.min(1.6, pd.motionSpeed));
    }
    if (Object.keys(cleanPd).length > 0) {
      presetDefaults = cleanPd;
    }
  }

  return {
    packName,
    importedSkills,
    importedGraphics,
    skippedItems,
    presetDefaults,
  };
}
