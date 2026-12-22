import { VisualPresetId } from '../data/creatorPresets';
import { BgmMode } from './proceduralAudioEngine';
import { RenderAspectRatio, SceneLayoutMode } from './mp4DirectorService';

// Keep primitive types self-contained here to avoid circular imports with motionThemes / browserNativeMp4Engine
export type StyleMotionThemeId = 'stick-story' | 'inside-out' | 'paper-atlas' | 'anime-dramatic';
export type StyleTransitionFamily = 'zoom_through' | 'glass_swipe' | 'glow_dissolve';

export type VideoPaletteVariantId =
  | 'saffron_gold'
  | 'emerald_jade'
  | 'royal_indigo'
  | 'crimson_ruby'
  | 'antique_bronze'
  | 'violet_amethyst';

export type VideoFramingVariantId = 'classic_center' | 'editorial_cinema' | 'tight_focus';

export interface VideoPaletteMeta {
  id: VideoPaletteVariantId;
  label: string;
  lightAccent: string;
  darkAccent: string;
  secondary: string;
  artStylePrompt: string;
  vedicFriendly: boolean;
}

export const VIDEO_PALETTE_VARIANTS: readonly VideoPaletteMeta[] = [
  {
    id: 'saffron_gold',
    label: 'Saffron Gold',
    lightAccent: '#D97706',
    darkAccent: '#F59E0B',
    secondary: '#FDE68A',
    artStylePrompt:
      'warm saffron-gold rim lighting, sunlit amber brass highlights, rich heritage contrast',
    vedicFriendly: true,
  },
  {
    id: 'antique_bronze',
    label: 'Antique Bronze',
    lightAccent: '#B47B2B',
    darkAccent: '#FBBF24',
    secondary: '#F3D79B',
    artStylePrompt:
      'burnished antique bronze and warm champagne gold illumination, refined archival glow',
    vedicFriendly: true,
  },
  {
    id: 'royal_indigo',
    label: 'Royal Indigo',
    lightAccent: '#2563EB',
    darkAccent: '#38BDF8',
    secondary: '#BAE6FD',
    artStylePrompt:
      'deep royal indigo atmosphere with crisp sapphire-cyan rim highlights and editorial clarity',
    vedicFriendly: true,
  },
  {
    id: 'crimson_ruby',
    label: 'Crimson Vermilion',
    lightAccent: '#C2410C',
    darkAccent: '#FB7185',
    secondary: '#FDBA74',
    artStylePrompt:
      'deep vermilion-crimson dramatic rim light, warm ember accents, bold documentary contrast',
    vedicFriendly: true,
  },
  {
    id: 'emerald_jade',
    label: 'Emerald Jade',
    lightAccent: '#059669',
    darkAccent: '#10B981',
    secondary: '#A7F3D0',
    artStylePrompt:
      'crisp emerald-jade studio lighting, clean botanical teal accents, authoritative modern finish',
    vedicFriendly: false,
  },
  {
    id: 'violet_amethyst',
    label: 'Mystic Amethyst',
    lightAccent: '#7C3AED',
    darkAccent: '#A78BFA',
    secondary: '#DDD6FE',
    artStylePrompt:
      'ethereal twilight amethyst glow, silver-lavender rim highlights, atmospheric depth',
    vedicFriendly: true,
  },
] as const;

export interface VideoFramingMeta {
  id: VideoFramingVariantId;
  label: string;
  shortLabel: string;
  artScaleMultiplier: number;
  headlineShiftRatio: number;
  showEditorialFrameBorder: boolean;
  promptCue: string;
}

export const VIDEO_FRAMING_VARIANTS: readonly VideoFramingMeta[] = [
  {
    id: 'classic_center',
    label: 'Classic Center',
    shortLabel: 'Classic',
    artScaleMultiplier: 1.0,
    headlineShiftRatio: 0,
    showEditorialFrameBorder: false,
    promptCue: 'balanced centered medium shot framing with clean breathing room',
  },
  {
    id: 'editorial_cinema',
    label: 'Editorial Cinema',
    shortLabel: 'Cinema',
    artScaleMultiplier: 0.94,
    headlineShiftRatio: 0.012,
    showEditorialFrameBorder: true,
    promptCue: 'wide architectural editorial framing with refined gallery margins and depth',
  },
  {
    id: 'tight_focus',
    label: 'Tight Hero Focus',
    shortLabel: 'Hero Focus',
    artScaleMultiplier: 1.1,
    headlineShiftRatio: -0.01,
    showEditorialFrameBorder: false,
    promptCue: 'dramatic tight hero close-up framing with shallow depth of field',
  },
] as const;

export const TRANSITION_FAMILY_OPTIONS: ReadonlyArray<{
  id: StyleTransitionFamily;
  label: string;
  shortLabel: string;
}> = [
  { id: 'zoom_through', label: 'Zoom Through', shortLabel: 'Zoom' },
  { id: 'glass_swipe', label: 'Glass Swipe', shortLabel: 'Swipe' },
  { id: 'glow_dissolve', label: 'Glow Dissolve', shortLabel: 'Dissolve' },
];

/**
 * Single-Video Cohesive Style Variant:
 * Locked across ALL shots from start to finish inside one video so palette accent,
 * transition family, framing geometry, and AI art style seed never clash mid-video.
 */
export interface VideoStyleVariant {
  paletteId: VideoPaletteVariantId;
  transitionFamily: StyleTransitionFamily;
  framingVariant: VideoFramingVariantId;
  artStyleSeed: string;
}

export interface VideoStyleLockState {
  /** When false (default), auto-rotates to a fresh variant across different videos. When true, locks exact format until unlocked. */
  locked: boolean;
  activeVariant: VideoStyleVariant;
  lockedTemplateId: string | null;
  lockedTemplateName: string | null;
}

export interface ViralFormatTemplate {
  id: string;
  name: string;
  createdAt: string;
  theme: StyleMotionThemeId;
  paletteId: VideoPaletteVariantId;
  transitionFamily: StyleTransitionFamily;
  framingVariant: VideoFramingVariantId;
  artStyleSeed: string;
  aspectRatio: RenderAspectRatio;
  defaultLayoutMode: SceneLayoutMode;
  bgmMode: BgmMode;
  enableOutro: boolean;
  enableLowerThird: boolean;
  enableAutoSfx: boolean;
}

const STORAGE_STYLE_LOCK_KEY = 'omniflow_video_style_lock_v1';
const STORAGE_VIRAL_TEMPLATES_KEY = 'omniflow_viral_format_templates_v1';
const MAX_VIRAL_TEMPLATES = 24;

export function getPaletteVariantMeta(id: VideoPaletteVariantId): VideoPaletteMeta {
  return (
    VIDEO_PALETTE_VARIANTS.find((p) => p.id === id) || VIDEO_PALETTE_VARIANTS[0]
  );
}

export function getFramingVariantMeta(id: VideoFramingVariantId): VideoFramingMeta {
  return (
    VIDEO_FRAMING_VARIANTS.find((f) => f.id === id) || VIDEO_FRAMING_VARIANTS[0]
  );
}

export function getTransitionFamilyLabel(id: StyleTransitionFamily): string {
  return TRANSITION_FAMILY_OPTIONS.find((t) => t.id === id)?.label || 'Zoom Through';
}

export function createArtStyleSeed(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `VF-${num}`;
}

export function hashArtStyleSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

export function createDefaultStyleVariant(visualPreset?: VisualPresetId): VideoStyleVariant {
  const isVedic = visualPreset === 'vedic_astrology';
  return {
    paletteId: isVedic ? 'saffron_gold' : 'royal_indigo',
    transitionFamily: isVedic ? 'glow_dissolve' : 'zoom_through',
    framingVariant: 'classic_center',
    artStyleSeed: createArtStyleSeed(),
  };
}

/**
 * Across different videos (when NOT locked), rotates to a fresh palette accent,
 * transition family, framing style, and art style seed strictly distinct from the previous video.
 */
export function rotateToNextVideoStyleVariant(
  previous: VideoStyleVariant,
  visualPreset?: VisualPresetId,
): VideoStyleVariant {
  const isVedic = visualPreset === 'vedic_astrology';
  const eligiblePalettes = isVedic
    ? VIDEO_PALETTE_VARIANTS.filter((p) => p.vedicFriendly)
    : VIDEO_PALETTE_VARIANTS;

  const prevPalIdx = eligiblePalettes.findIndex((p) => p.id === previous.paletteId);
  const nextPalette =
    eligiblePalettes[(prevPalIdx + 1 + eligiblePalettes.length) % eligiblePalettes.length] ||
    eligiblePalettes[0];

  const prevTransIdx = TRANSITION_FAMILY_OPTIONS.findIndex(
    (t) => t.id === previous.transitionFamily,
  );
  const nextTransition =
    TRANSITION_FAMILY_OPTIONS[
      (prevTransIdx + 1 + TRANSITION_FAMILY_OPTIONS.length) % TRANSITION_FAMILY_OPTIONS.length
    ].id;

  const prevFrameIdx = VIDEO_FRAMING_VARIANTS.findIndex((f) => f.id === previous.framingVariant);
  const nextFraming =
    VIDEO_FRAMING_VARIANTS[
      (prevFrameIdx + 1 + VIDEO_FRAMING_VARIANTS.length) % VIDEO_FRAMING_VARIANTS.length
    ].id;

  let nextSeed = createArtStyleSeed();
  if (nextSeed === previous.artStyleSeed) {
    nextSeed = `VF-${(hashArtStyleSeed(previous.artStyleSeed) % 8999) + 1000}`;
  }

  return {
    paletteId: nextPalette.id,
    transitionFamily: nextTransition,
    framingVariant: nextFraming,
    artStyleSeed: nextSeed,
  };
}

export function loadVideoStyleLockState(visualPreset?: VisualPresetId): VideoStyleLockState {
  try {
    const raw = window.localStorage.getItem(STORAGE_STYLE_LOCK_KEY);
    if (!raw) {
      return {
        locked: false,
        activeVariant: createDefaultStyleVariant(visualPreset),
        lockedTemplateId: null,
        lockedTemplateName: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<VideoStyleLockState>;
    const v = parsed.activeVariant;
    const validPalette = VIDEO_PALETTE_VARIANTS.some((p) => p.id === v?.paletteId)
      ? (v!.paletteId as VideoPaletteVariantId)
      : createDefaultStyleVariant(visualPreset).paletteId;
    const validTransition = TRANSITION_FAMILY_OPTIONS.some((t) => t.id === v?.transitionFamily)
      ? (v!.transitionFamily as StyleTransitionFamily)
      : 'zoom_through';
    const validFraming = VIDEO_FRAMING_VARIANTS.some((f) => f.id === v?.framingVariant)
      ? (v!.framingVariant as VideoFramingVariantId)
      : 'classic_center';
    const validSeed =
      typeof v?.artStyleSeed === 'string' && v.artStyleSeed.trim().length > 0
        ? v.artStyleSeed.trim()
        : createArtStyleSeed();

    return {
      locked: Boolean(parsed.locked),
      activeVariant: {
        paletteId: validPalette,
        transitionFamily: validTransition,
        framingVariant: validFraming,
        artStyleSeed: validSeed,
      },
      lockedTemplateId: typeof parsed.lockedTemplateId === 'string' ? parsed.lockedTemplateId : null,
      lockedTemplateName:
        typeof parsed.lockedTemplateName === 'string' ? parsed.lockedTemplateName : null,
    };
  } catch {
    return {
      locked: false,
      activeVariant: createDefaultStyleVariant(visualPreset),
      lockedTemplateId: null,
      lockedTemplateName: null,
    };
  }
}

export function saveVideoStyleLockState(state: VideoStyleLockState): void {
  try {
    window.localStorage.setItem(STORAGE_STYLE_LOCK_KEY, JSON.stringify(state));
  } catch {
    // ignore storage failure
  }
}

export function loadViralFormatTemplates(): ViralFormatTemplate[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_VIRAL_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ViralFormatTemplate[]) : [];
  } catch {
    return [];
  }
}

export function saveViralFormatTemplate(
  input: Omit<ViralFormatTemplate, 'id' | 'createdAt'>,
): { templates: ViralFormatTemplate[]; created: ViralFormatTemplate } {
  const existing = loadViralFormatTemplates();
  const created: ViralFormatTemplate = {
    ...input,
    id: `vft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...existing].slice(0, MAX_VIRAL_TEMPLATES);
  try {
    window.localStorage.setItem(STORAGE_VIRAL_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failure
  }
  return { templates: next, created };
}

export function deleteViralFormatTemplate(templateId: string): ViralFormatTemplate[] {
  const next = loadViralFormatTemplates().filter((t) => t.id !== templateId);
  try {
    window.localStorage.setItem(STORAGE_VIRAL_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failure
  }
  return next;
}

/**
 * Builds a single unified AI art direction anchor locked across every shot in a video,
 * combining the video's active theme, locked palette accent, framing geometry, and art style seed.
 */
export function buildCohesiveVideoStyleAnchor(params: {
  visualPreset: VisualPresetId;
  motionTheme: StyleMotionThemeId;
  topicHint: string;
  styleVariant?: VideoStyleVariant;
}): string {
  const { visualPreset, motionTheme, topicHint, styleVariant } = params;
  const pal = styleVariant ? getPaletteVariantMeta(styleVariant.paletteId) : null;
  const frame = styleVariant ? getFramingVariantMeta(styleVariant.framingVariant) : null;

  const baseThemeCue =
    visualPreset === 'vedic_astrology'
      ? 'Unified Vedic heritage art direction: deep atmospheric shadows, sacred sandstone and temple lamp glow, cohesive spiritual cinematography'
      : motionTheme === 'anime-dramatic'
        ? 'Unified high-contrast dramatic 2D illustration art direction: deep storm indigo and midnight crimson atmosphere, vivid electric cyan and crimson rim-light accents, stylized dramatic shadows'
        : motionTheme === 'inside-out'
          ? 'Unified cyber-editorial documentary art direction: deep midnight obsidian base, clean volumetric rim highlights, minimal uncluttered depth'
          : motionTheme === 'paper-atlas'
            ? 'Unified royal maroon and deep indigo gold-manuscript art direction: rich velvet maroon and midnight indigo shadows, radiant antique gold accents, refined heritage cinematography'
            : 'Unified warm editorial paper-craft art direction: cream and tactile studio palette, crisp volumetric lighting, minimal uncluttered stage';

  const parts = [
    baseThemeCue,
    pal ? `Locked Color Palette (${pal.label}): ${pal.artStylePrompt}` : '',
    frame ? `Locked Framing (${frame.label}): ${frame.promptCue}` : '',
    styleVariant?.artStyleSeed
      ? `Consistent Art Style Seed ${styleVariant.artStyleSeed}: keep identical lighting, lens look, color grading, and illustration texture across every shot`
      : '',
    topicHint.trim() ? `Unified world for "${topicHint.trim().slice(0, 60)}"` : '',
  ];
  return parts.filter(Boolean).join('. ');
}
