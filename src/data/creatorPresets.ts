export type VisualPresetId =
  | 'general_shorts'
  | 'educational'
  | 'storytelling'
  | 'finance_facts'
  | 'motivation'
  | 'vedic_astrology'
  | 'custom_topic';

export type VideoToneId =
  | 'engaging'
  | 'storytelling'
  | 'educational'
  | 'motivational'
  | 'facts_crisp'
  | 'calm_spiritual'
  | 'custom';

export type ScriptLanguageId =
  | 'hindi_devanagari'
  | 'english'
  | 'hinglish'
  | 'marathi'
  | 'gujarati'
  | 'bengali';

export type BrandPlacementMode =
  | 'always_on'
  | 'smart_script_aware'
  | 'opening_and_end_card'
  | 'end_card_only'
  | 'subtle_corner_watermark'
  | 'custom_shot_placement';

export const BRAND_PLACEMENT_OPTIONS: Array<{
  id: BrandPlacementMode;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  {
    id: 'always_on',
    label: 'Always On (Every Shot)',
    shortLabel: 'Always On',
    hint: 'Keeps top Brand Badge and bottom Footer Handle persistently visible across every shot unless hidden',
  },
  {
    id: 'smart_script_aware',
    label: 'Smart Script-Aware (Auto)',
    shortLabel: 'Smart Auto',
    hint: 'Shows brand only at natural intro, CTA & closing moments—auto-placed away from characters & captions',
  },
  {
    id: 'opening_and_end_card',
    label: 'Opening & End Card',
    shortLabel: 'Intro + End',
    hint: 'Clean brand reveal on Shot 1 intro and closing CTA/end card; middle story shots stay uncluttered',
  },
  {
    id: 'end_card_only',
    label: 'End Card Only',
    shortLabel: 'End Only',
    hint: 'Zero brand overlays during the main video; full Logo, Name & Link reveal on the closing CTA/end card',
  },
  {
    id: 'subtle_corner_watermark',
    label: 'Subtle Corner Watermark',
    shortLabel: 'Corner Mark',
    hint: 'Discreet corner logo/name badge auto-shifted away from active props/characters + clean closing CTA',
  },
  {
    id: 'custom_shot_placement',
    label: 'Custom Shot Placement',
    shortLabel: 'Custom Shots',
    hint: 'Display brand strictly on the shot numbers you specify (e.g., 1, 5, last)',
  },
];

export interface CreatorBrandProfile {
  brandName: string;
  logoUrl: string;
  websiteCta: string;
  placementMode?: BrandPlacementMode;
  customBrandShots?: string;
  hideBrandBadge?: boolean;
  hideCaptions?: boolean;
  captionPillDesign?: 'glass_cinema' | 'solid_dark' | 'outline_gold' | 'minimal_text';
  captionScale?: number;
  captionPosition?: 'bottom' | 'lower_third' | 'top_safe';
  captionYOffsetPercent?: number;
  language: ScriptLanguageId;
  visualPreset: VisualPresetId;
  tone: VideoToneId;
  customTone: string;
}

export interface Mp4StudioAutoFlowPrefs {
  autoPopulateStudio: boolean;
  autoGenerateVoiceAndPreview: boolean;
  autoRenderInChat: boolean;
}
export type UniversalAutoFlowPrefs = Mp4StudioAutoFlowPrefs;

export interface CreatorVisualPreset {
  id: VisualPresetId;
  name: string;
  shortName: string;
  badge: string;
  accentHex: string;
  bgHex: string;
  description: string;
  defaultVisualStyle: string;
  sampleTopic: string;
  defaultHouses: number[];
  defaultSlices: Array<{ label: string; value: number; color: string }>;
}

export interface SavedBrandPreset {
  id: string;
  label: string;
  subtitle: string;
  badge: string;
  profile: CreatorBrandProfile;
}

export const DEFAULT_MP4_STUDIO_AUTO_FLOW: Mp4StudioAutoFlowPrefs = {
  autoPopulateStudio: true,
  autoGenerateVoiceAndPreview: false,
  autoRenderInChat: false,
};
export const DEFAULT_UNIVERSAL_AUTO_FLOW = DEFAULT_MP4_STUDIO_AUTO_FLOW;

export const VIDEO_TONE_OPTIONS: Array<{
  id: VideoToneId;
  label: string;
  hint: string;
}> = [
  { id: 'engaging', label: 'Engaging & Punchy', hint: 'Fast hook, crisp pacing for Shorts & Reels' },
  { id: 'storytelling', label: 'Narrative Story', hint: 'Emotional arc, suspense, vivid scenes' },
  { id: 'educational', label: 'Clear Explainer', hint: 'Step-by-step clarity and structured takeaways' },
  { id: 'motivational', label: 'Bold Motivational', hint: 'High-energy lines and inspiring momentum' },
  { id: 'facts_crisp', label: 'Crisp Facts & Data', hint: 'Numbers, contrasts, and quick insights' },
  { id: 'calm_spiritual', label: 'Calm & Devotional', hint: 'Peaceful, respectful, traditional cadence' },
  { id: 'custom', label: 'Custom Tone', hint: 'Type any tone or creator voice you want' },
];

export const SCRIPT_LANGUAGE_OPTIONS: Array<{
  id: ScriptLanguageId;
  label: string;
  nativeLabel: string;
}> = [
  { id: 'english', label: 'English', nativeLabel: 'English' },
  { id: 'hindi_devanagari', label: 'Hindi (Devanagari)', nativeLabel: 'हिन्दी (देवनागरी)' },
  { id: 'hinglish', label: 'Hinglish', nativeLabel: 'Hinglish (Roman Hindi)' },
  { id: 'marathi', label: 'Marathi', nativeLabel: 'मराठी' },
  { id: 'gujarati', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
  { id: 'bengali', label: 'Bengali', nativeLabel: 'বাংলা' },
];

export const STUDIO_REMIX_SAFE_DEFAULTS = {
  brandPlacementMode: 'always_on' as BrandPlacementMode,
  rich2dSceneEngineEnabled: true,
  autoFixGuardrailJson: true,
  zeroPresetCustomFirst: true,
  defaultAudioMode: 'free_hindi_voice' as const,
  defaultFreeVoiceId: 'en_neerja_india' as const,
  storageSchemaVersion: 2,
} as const;

const STUDIO_STORAGE_SCHEMA_VERSION_KEY = 'omniflow_studio_storage_schema_version';

/**
 * Safe idempotent localStorage schema migration/fallback so remixing this app into any fresh
 * Google AI Studio account boots with identical production defaults and zero stale/corrupt flags.
 */
export function ensureRemixSafeLocalStorageMigration(
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): { migrated: boolean; schemaVersion: number; defaultsApplied: typeof STUDIO_REMIX_SAFE_DEFAULTS } {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : null;
  if (!store) {
    return {
      migrated: false,
      schemaVersion: STUDIO_REMIX_SAFE_DEFAULTS.storageSchemaVersion,
      defaultsApplied: STUDIO_REMIX_SAFE_DEFAULTS,
    };
  }
  try {
    const rawVer = store.getItem(STUDIO_STORAGE_SCHEMA_VERSION_KEY);
    const parsedVer = rawVer ? Number(rawVer) : 0;
    if (Number.isFinite(parsedVer) && parsedVer >= STUDIO_REMIX_SAFE_DEFAULTS.storageSchemaVersion) {
      return {
        migrated: false,
        schemaVersion: parsedVer,
        defaultsApplied: STUDIO_REMIX_SAFE_DEFAULTS,
      };
    }

    // Sanitize corrupt JSON entries without wiping valid user preferences
    const jsonKeysToValidate = [
      'omniflow_mp4_audio_prefs_v1',
      'omniflow_brand_profile_v2',
      'omniflow_custom_cinema_styles_v1',
    ];
    for (const key of jsonKeysToValidate) {
      const val = store.getItem(key);
      if (val !== null) {
        try {
          JSON.parse(val);
        } catch {
          store.removeItem(key);
        }
      }
    }

    // Ensure fresh/unconfigured storage starts with remix-safe core engine flags enabled
    if (store.getItem('omniflow_rich_2d_scene_engine_v1') === null) {
      store.setItem(
        'omniflow_rich_2d_scene_engine_v1',
        STUDIO_REMIX_SAFE_DEFAULTS.rich2dSceneEngineEnabled ? 'true' : 'false',
      );
    }
    if (store.getItem('omniflow_auto_fix_sanitize_json_v1') === null) {
      store.setItem(
        'omniflow_auto_fix_sanitize_json_v1',
        STUDIO_REMIX_SAFE_DEFAULTS.autoFixGuardrailJson ? 'true' : 'false',
      );
    }
    store.setItem(
      STUDIO_STORAGE_SCHEMA_VERSION_KEY,
      String(STUDIO_REMIX_SAFE_DEFAULTS.storageSchemaVersion),
    );
    return {
      migrated: true,
      schemaVersion: STUDIO_REMIX_SAFE_DEFAULTS.storageSchemaVersion,
      defaultsApplied: STUDIO_REMIX_SAFE_DEFAULTS,
    };
  } catch {
    return {
      migrated: false,
      schemaVersion: STUDIO_REMIX_SAFE_DEFAULTS.storageSchemaVersion,
      defaultsApplied: STUDIO_REMIX_SAFE_DEFAULTS,
    };
  }
}

export const DEFAULT_BRAND_PROFILE: CreatorBrandProfile = {
  brandName: 'OmniFlow Studio',
  logoUrl: '',
  websiteCta: '',
  placementMode: STUDIO_REMIX_SAFE_DEFAULTS.brandPlacementMode,
  customBrandShots: '',
  language: 'english',
  visualPreset: 'custom_topic',
  tone: 'engaging',
  customTone: '',
};

export const CREATOR_VISUAL_PRESETS: CreatorVisualPreset[] = [
  {
    id: 'general_shorts',
    name: 'General Shorts / Reels',
    shortName: 'Shorts / Reels',
    badge: 'Universal',
    accentHex: '#10b981',
    bgHex: '#09090b',
    description: 'High-contrast vertical storytelling for daily tips, hooks, and any creator topic.',
    defaultVisualStyle: 'cinematic dark gradient with bold kinetic typography and subtle light sweep',
    sampleTopic: '3 simple morning habits that double your focus in 7 days',
    defaultHouses: [],
    defaultSlices: [
      { label: 'Hook', value: 20, color: '#10b981' },
      { label: 'Core Value', value: 60, color: '#38bdf8' },
      { label: 'CTA', value: 20, color: '#f59e0b' },
    ],
  },
  {
    id: 'educational',
    name: 'Educational / Explainer',
    shortName: 'Explainer',
    badge: 'Clarity',
    accentHex: '#38bdf8',
    bgHex: '#0b1120',
    description: 'Clean diagram-first visual pacing ideal for science, coding, and step-by-step lessons.',
    defaultVisualStyle: 'clean slate blueprint backdrop with crisp diagrams and highlighted key terms',
    sampleTopic: 'How HTTPS encryption protects your phone in 30 seconds',
    defaultHouses: [],
    defaultSlices: [
      { label: 'Concept', value: 35, color: '#38bdf8' },
      { label: 'Example', value: 45, color: '#818cf8' },
      { label: 'Takeaway', value: 20, color: '#34d399' },
    ],
  },
  {
    id: 'storytelling',
    name: 'Stories & Narratives',
    shortName: 'Storytelling',
    badge: 'Cinematic',
    accentHex: '#a78bfa',
    bgHex: '#100c1c',
    description: 'Atmospheric scene transitions for short stories, history tales, and case studies.',
    defaultVisualStyle: 'moody cinematic film lighting with atmospheric depth and dramatic scene captions',
    sampleTopic: 'The forgotten inventor who changed modern smartphones forever',
    defaultHouses: [],
    defaultSlices: [
      { label: 'Setup', value: 25, color: '#a78bfa' },
      { label: 'Turning Point', value: 50, color: '#38bdf8' },
      { label: 'Lesson', value: 25, color: '#10b981' },
    ],
  },
  {
    id: 'finance_facts',
    name: 'Finance & Facts',
    shortName: 'Facts & Finance',
    badge: 'Data & Charts',
    accentHex: '#f59e0b',
    bgHex: '#0c0a09',
    description: 'Authority-driven gold & charcoal visuals with clear percentage slices and stat cards.',
    defaultVisualStyle: 'charcoal editorial finance deck with warm amber highlights and clean pie breakdown',
    sampleTopic: '50-30-20 salary rule explained with a simple monthly breakdown',
    defaultHouses: [],
    defaultSlices: [
      { label: 'Needs', value: 50, color: '#f59e0b' },
      { label: 'Wants', value: 30, color: '#fb7185' },
      { label: 'Savings', value: 20, color: '#10b981' },
    ],
  },
  {
    id: 'motivation',
    name: 'Motivation & Mindset',
    shortName: 'Motivation',
    badge: 'High Impact',
    accentHex: '#fb7185',
    bgHex: '#14090d',
    description: 'Bold dramatic contrast, strong typographic beats, and punchy mindset quotes.',
    defaultVisualStyle: 'high-contrast obsidian and crimson rim-light backdrop with kinetic motivational captions',
    sampleTopic: 'Why consistency beats talent every single time in 45 seconds',
    defaultHouses: [],
    defaultSlices: [
      { label: 'Mindset', value: 30, color: '#fb7185' },
      { label: 'Action', value: 50, color: '#f59e0b' },
      { label: 'Result', value: 20, color: '#10b981' },
    ],
  },
  {
    id: 'vedic_astrology',
    name: 'Vedic / Astrology',
    shortName: 'Vedic / Jyotish',
    badge: 'Optional Niche',
    accentHex: '#f97316',
    bgHex: '#180d06',
    description: 'Sacred saffron & deep cosmic visuals with optional Vedic Kundli house highlights (1–12).',
    defaultVisualStyle: 'deep cosmic indigo and sacred saffron glow with golden Vedic kundli mandala',
    sampleTopic: 'कुंडली के पंचम और नवम भाव में गुरु का शुभ प्रभाव और सरल उपाय',
    defaultHouses: [1, 5, 9],
    defaultSlices: [
      { label: 'भाग्य (9th)', value: 40, color: '#f97316' },
      { label: 'ज्ञान (5th)', value: 35, color: '#eab308' },
      { label: 'लग्न (1st)', value: 25, color: '#fb7185' },
    ],
  },
  {
    id: 'custom_topic',
    name: 'Custom Video Style',
    shortName: 'Custom Topic',
    badge: 'Any Niche',
    accentHex: '#14b8a6',
    bgHex: '#091112',
    description: 'Blank-slate flexible video layout for tutorials, reviews, news, travel, or any idea.',
    defaultVisualStyle: 'clean modern editorial canvas adaptable to custom topic imagery and overlays',
    sampleTopic: 'How One Simple Idea Changes Everything',
    defaultHouses: [],
    defaultSlices: [
      { label: 'Intro', value: 25, color: '#14b8a6' },
      { label: 'Main Points', value: 55, color: '#38bdf8' },
      { label: 'Outro', value: 20, color: '#f59e0b' },
    ],
  },
];

export const SAVED_BRAND_PRESETS: SavedBrandPreset[] = [
  {
    id: 'universal_starter',
    label: 'Universal Starter',
    subtitle: 'Neutral blank-canvas template for any video topic or niche',
    badge: 'Clean Default',
    profile: {
      brandName: 'OmniFlow Studio',
      logoUrl: '',
      websiteCta: '',
      language: 'english',
      visualPreset: 'custom_topic',
      tone: 'engaging',
      customTone: '',
    },
  },
  {
    id: 'hindi_explainer',
    label: 'Hindi / Hinglish Creator',
    subtitle: 'Facts, stories, motivation & tech explainers',
    badge: 'Multi-Topic',
    profile: {
      brandName: 'Creator Studio',
      logoUrl: '',
      websiteCta: 'Follow for Daily Videos',
      language: 'hinglish',
      visualPreset: 'educational',
      tone: 'educational',
      customTone: '',
    },
  },
  {
    id: 'pandit_ji_online',
    label: 'Pandit Ji Online',
    subtitle: 'Pandit Ji Online · www.panditjionline.online',
    badge: 'Vedic Niche',
    profile: {
      brandName: 'Pandit Ji Online',
      logoUrl: '',
      websiteCta: 'www.panditjionline.online',
      language: 'hindi_devanagari',
      visualPreset: 'vedic_astrology',
      tone: 'calm_spiritual',
      customTone: '',
    },
  },
];

export function getVisualPresetById(id: VisualPresetId | 'custom' | string): CreatorVisualPreset {
  const normalizedId = id === 'custom' ? 'custom_topic' : id;
  return (
    CREATOR_VISUAL_PRESETS.find((p) => p.id === normalizedId) ||
    CREATOR_VISUAL_PRESETS.find((p) => p.id === 'custom_topic') ||
    CREATOR_VISUAL_PRESETS[0]
  );
}
