import {
  BgmMode,
  BrowserExportFps,
  BrowserExportResolution,
} from './browserNativeMp4Engine';
import {
  BlueprintAddonColorGrading,
  BlueprintAddonFlags,
  BlueprintAddonWebgl3dConfig,
  BlueprintEngineLayer,
  OPTIONAL_ADDON_BOUNDS,
  extractOptionalRootAddonKeys,
  normalizeBlueprintAddons,
} from './addons/addonRegistry';
import {
  normalizeBlueprintBlendMode,
  normalizeSixDigitHexAndOpacity,
  normalizeUniversalBlueprintGradient,
  sanitizeUniversalBlueprintColor,
} from './blueprintCinematicFx';
import { sanitizeExpressionMixSpec } from './blueprintFaceExpressionRig';
import { sanitizeBlueprintShotLights } from './shotLightsEngine';
import {
  capEntityShapesPreservingCoreRoles,
  normalizeVoiceProfileAlias,
} from './blueprintSchemaValidator';
import { FreeHindiVoiceId } from './ttsService';
import {
  ensureRemixSafeLocalStorageMigration,
  STUDIO_REMIX_SAFE_DEFAULTS,
} from '../data/creatorPresets';
import {
  CHARACTER_PRESET_SPECS,
  CustomCharacterSpriteEntry,
  isValidCharacterPreset,
  loadCustomCharacterLibrary,
  mergeImportedCustomCharacters,
} from './customCharacterLibrary';
import {
  BlueprintAccessoryType,
  BlueprintAmbientEffect,
  BlueprintAssetLibrary,
  BlueprintAssetLibraryBackground,
  BlueprintBackgroundId,
  BlueprintBeardStyle,
  BlueprintBodyBuild,
  BlueprintCameraAngle,
  BlueprintCameraKeyframe,
  BlueprintCaptionAlign,
  BlueprintCaptionVariant,
  BlueprintCharacterAction,
  BlueprintCharacterAppearance,
  BlueprintCharacterExpression,
  BlueprintCharacterPose,
  BlueprintCharacterPosition,
  BlueprintCharacterPreset,
  BlueprintCharacterRole,
  BlueprintCharacterSpec,
  BlueprintCharacterStyle,
  BlueprintCharacterZLayer,
  BlueprintConnectorStyle,
  BlueprintCustomLayerSpec,
  BlueprintCustomShape,
  BlueprintCustomShapeKind,
  BlueprintSpriteSheetConfig,
  BlueprintCustomShapePartRole,
  BlueprintDepthPreset,
  BlueprintDialogueTurn,
  BlueprintEntityKeyframe,
  BlueprintEyewearType,
  BlueprintFacialExpression,
  BlueprintFocusTarget,
  BlueprintHairStyle,
  BlueprintHandGesture,
  BlueprintHeadgearType,
  BlueprintHeldPropType,
  BlueprintHudBadgePositionConfig,
  BlueprintLightingMood,
  BlueprintMotionEasing,
  BlueprintMouthMode,
  BlueprintMultiViewShapes,
  BlueprintOutfitType,
  BlueprintPartKeyframe,
  BlueprintParticleEmitterSpec,
  BlueprintPhysicsConfig,
  BlueprintPropLayer,
  BlueprintPropPosition,
  BlueprintPropSocketAttach,
  BlueprintPropSocketName,
  BlueprintPropTrajectory,
  BlueprintPropSpec,
  BlueprintPropType,
  BlueprintRenderMode,
  BlueprintSceneType,
  BlueprintSurfaceDeformMode,
  BlueprintShapeGradient,
  BlueprintShapeMotion,
  BlueprintShapeMotionType,
  BlueprintShotCustomOverride,
  BlueprintShotSfxCue,
  BlueprintShotSpec,
  BlueprintSkinTonePreset,
  BlueprintTransitionType,
  BlueprintVoiceProfile,
  CustomShotDirectiveLayout,
  CustomShotMotionDirection,
  CustomShotVisualDirective,
  NormalizedStoryboardDoc,
  normalizeBlueprintCaptionVariant,
  RenderAspectRatio,
  StoryboardSeoMetadata,
} from './mp4DirectorService';
import {
  generateViralSocialSeoPack,
  toStoryboardSeoMetadata,
} from './socialSeoGenerator';
import {
  BRAND_PLACEMENT_OPTIONS,
  BrandPlacementMode,
  CreatorBrandProfile,
  DEFAULT_BRAND_PROFILE,
  VisualPresetId,
} from '../data/creatorPresets';
import {
  type AiStrictContractSpec,
  createAiStrictContract,
  normalizeAssetRefKey,
  normalizeSpeechBubbleSpec,
  resolveBlueprintAssetLibraryShots,
  sanitizeBlueprintShotSpec,
} from './blueprintContractSanitizer';
import {
  type AiBuilderContractSpec,
  BLUEPRINT_CONTRACT_BOUNDS,
  clampUnifiedVoicePitch,
  clampUnifiedVoiceRate,
  createCompactAiBuilderContract,
  deriveNarrationFromDialogueTurns,
  normalizeBlueprint,
} from './blueprintSchemaValidator';
import {
  applyDirectorEmotionToCharacter,
  hasExplicitCustomBackgroundVectors,
  mapDirectorAudioMood,
  mapDirectorEmotion,
  mapDirectorTransition,
  repairAndParseBlueprintJson,
  synthesizeParametricBackground,
} from './parametricSynthesisEngine';

export {
  createAiStrictContract,
  createCompactAiBuilderContract,
  normalizeBlueprint,
  resolveBlueprintAssetLibraryShots,
  type AiBuilderContractSpec,
  type AiStrictContractSpec,
};

export type CinemaAtmosphereType =
  | 'golden_stardust'
  | 'volumetric_rays'
  | 'sacred_mandala'
  | 'clean_3d_rim'
  | 'neon_sparks'
  | 'minimal_clean'
  | 'custom';

export type CinemaCameraMotionType =
  | 'slow_dolly'
  | 'parallax_glide'
  | 'kinetic_push'
  | 'executive_pan'
  | 'zoom_out_reveal'
  | 'static_crisp'
  | 'custom';

export type CinemaCardThemeStyleId =
  | 'kinetic_reels'
  | 'blueprint_edu'
  | 'cinema_story'
  | 'editorial_finance'
  | 'crimson_impact'
  | 'vedic_sacred'
  | 'custom_studio';

export interface CinemaVisualStylePreset {
  id: string;
  name: string;
  shortLabel: string;
  emoji: string;
  isBuiltIn?: boolean;
  isAutoMatch?: boolean;
  visualPresetId?: VisualPresetId;
  cardThemeStyle?: CinemaCardThemeStyleId;
  primaryBg: string;
  secondaryBg: string;
  accentGlow: string;
  metallicAccent: string;
  atmosphere: CinemaAtmosphereType;
  cameraMotion: CinemaCameraMotionType;
  artDirectionNote: string;
  jsonSourceTag?: 'uploaded_json' | 'manual_custom';
  captionPillStyle?: BrandCaptionPillStyle;
  glowIntensity?: number;
  volumetricLayers?: number;
  defaultLayout?: CustomShotDirectiveLayout;
  defaultMotionDirection?: CustomShotMotionDirection;
  sceneDirectives?: StyleAnimationSceneDirectiveEntry[];
  lockedCharacters?: BlueprintCharacterSpec[];
  createdAt?: string;
}

export interface ActiveUploadedStyleConfigSnapshot {
  customStyleId: string;
  uploadedAt: string;
  presetName: string;
  rich2dSceneEngineEnabled: boolean;
  visualPreset?: VisualPresetId;
  brandName?: string;
  footerHandle?: string;
  captionPillStyle: BrandCaptionPillStyle;
  glowIntensity: number;
  animation: StyleAnimationConfigBlock;
}

export interface CinemaStyleSelectionState {
  activeStyleId: string;
  isLocked: boolean;
}

export type StudioUiMode = 'simple' | 'pro' | 'ultra';

export type BrandCaptionPillStyle = 'glass_cinema' | 'minimal_dark' | 'gold_outline';
export type AudioMasteringCurveId = 'transparent_broadcast_14lufs';

/**
 * Reusable Brand Format ("Visual Style DNA"):
 * Strictly separated from dynamic per-video script text & shot drawings.
 * Auto-persisted in localStorage and exported cleanly via `.json` Preset Files.
 */
export interface ReusableBrandFormatDna {
  schemaVersion: 'omniflow-brand-format-v2';
  updatedAt: string;
  brand: {
    channelName: string;
    footerHandle: string;
  };
  format: {
    aspectRatio: RenderAspectRatio;
  };
  visualStyle: {
    id?: string;
    name: string;
    primaryBg: string;
    secondaryBg: string;
    accentGlow: string;
    metallicAccent: string;
    atmosphere: CinemaAtmosphereType;
    cameraMotion: CinemaCameraMotionType;
    artDirectionNote: string;
    lockStyle: boolean;
  };
  lighting: {
    volumetricLayers: number;
    glowIntensity: number;
  };
  captionStyle: {
    pillStyle: BrandCaptionPillStyle;
    fontWeight: 'bold' | 'extrabold';
    highlightAccent: string;
  };
  audio: {
    voiceMode: FreeHindiVoiceId;
    speechCadence: number;
    bgmEnabled?: boolean;
    bgmMode: BgmMode;
    cinemaSfx: boolean;
    masteringCurve: AudioMasteringCurveId;
  };
}

export interface StyleAnimationSceneDirectiveEntry {
  sceneIndex: number;
  directive: CustomShotVisualDirective;
}

export interface StyleAnimationConfigBlock {
  defaultLayout?: CustomShotDirectiveLayout;
  defaultMotionDirection?: CustomShotMotionDirection;
  captionMode?: 'rich_phrases' | 'standard_short' | 'off';
  sceneDirectives?: StyleAnimationSceneDirectiveEntry[];
}

export interface MasterBlueprintAiBuilderInstructions {
  purpose: string;
  requiredSchema: {
    schemaVersion: 'omniflow-master-blueprint-v4';
    presetKind: 'master_video_blueprint';
  };
  strictlyBanned: string[];
  bannedRule: string;
  copyrightFreeOriginalityRule: string;
  strictScriptAccuracyRule: string;
  strictAntiRandomAccuracyRules: string[];
  workflowRule: {
    turn1AskOnceNoEcho: string;
    turn1Questions: string[];
    turn2OneShotDelivery: string;
  };
  userStyleControlRule: string;
  customSelectionRule: string;
  customEngineLimits: {
    maxCharactersPerShot: number;
    maxPropsPerShot: number;
    maxCustomShapesPerEntity: number;
    maxBackgroundShapesPerShot?: number;
    propScaleRange: string;
    customShapeBounds: string;
    customSpriteSupport: string;
    parametricAppearanceCombinations: string;
    voiceBounds: string;
    shotDurationRangeSec: string;
    safeZoneGuarantee: string;
  };
  allowedValues: {
    sceneType: ['cartoon_story', 'comparison_card', 'checklist', 'diagram', 'vedic_frame', 'custom_frame', 'custom'];
    background: [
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
    characterStyle: [
      'illustrated',
      'cartoon',
      'stickman',
      'anime',
      'chibi',
      'corporate_flat',
      'sketch_doodle',
      'custom',
    ];
    characterPreset: [
      'vedic_acharya',
      'modern_jyotish',
      'anime_hero',
      'anime_student',
      'curious_child',
      'indian_householder',
      'corporate_mentor',
      'female_seeker',
      'young_entrepreneur',
      'narrator_host',
    ];
    characterRole: ['sage', 'student', 'educator', 'founder', 'seeker', 'narrator'];
    characterPose: ['standing', 'seated', 'meditating', 'side_profile', 'back_view', 'dynamic'];
    characterZLayer: ['back', 'mid', 'front'];
    characterExpression: ['calm', 'happy', 'confident', 'thinking', 'surprised', 'serious', 'neutral'];
    facialExpression: ['neutral', 'happy', 'shocked', 'angry', 'sad', 'focused', 'confident', 'laughing'];
    mouthMode?: ['auto_lipsync', 'closed', 'smile', 'open', 'surprised', 'laugh'];
    customShapePartRole?: [
      'head',
      'eyebrows',
      'eyes',
      'mouth',
      'torso',
      'left_arm',
      'right_arm',
      'left_leg',
      'right_leg',
      'cape',
    ];
    handGesture: ['none', 'pointing', 'explaining', 'namaste', 'thumbs_up', 'thinking_chin', 'holding_prop'];
    characterAction: [
      'speaking',
      'pointing',
      'explaining',
      'thinking',
      'walking',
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
      'namaste',
      'turning',
      'spinning',
      'jumping',
      'swimming',
    ];
    characterFacing?: ['front', 'left', 'right', 'back'];
    characterPosition: ['left', 'center', 'right'];
    characterAppearance: {
      gender: ['male', 'female', 'neutral'];
      ageGroup: ['child', 'teen', 'youth', 'adult', 'elder'];
      bodyBuild: ['slim', 'average', 'athletic', 'heavy'];
      skinTonePresets: ['fair', 'wheatish', 'medium', 'tan', 'dark'];
      hairStyle: ['short', 'medium', 'spiky', 'long', 'bun', 'ponytail', 'two_braids', 'curly', 'bald', 'turban', 'traditional_shikha'];
      outfitType: [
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
      headgear: ['none', 'police_cap', 'helmet', 'turban', 'crown', 'cap', 'headband'];
      eyewear: ['none', 'glasses', 'sunglasses'];
      heldProp: ['none', 'phone', 'book', 'laptop', 'bag', 'mic', 'stick', 'tool'];
      accessory: ['none', 'glasses', 'tilak', 'headphones', 'hat', 'scarf', 'tie'];
      beardStyle: ['none', 'stubble', 'full_beard', 'mustache'];
    };
    propType: [
      'diya',
      'scroll',
      'book',
      'lightbulb',
      'chart',
      'lotus',
      'kundali_wheel',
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
      'rock',
      'crown',
      'gift_box',
      'plant',
      'custom',
    ];
    propPosition: ['left', 'center', 'right', 'top_left', 'top_right', 'bottom_left', 'bottom_right'];
    propLayer: ['behind_character', 'front_overlay'];
    cameraMove: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'slow_dolly', 'beat_pulse'];
    cameraAngle: ['wide', 'medium', 'close_up', 'low_angle', 'over_shoulder'];
    focusTarget: ['left', 'center', 'right', 'prop'];
    lightingMood: ['auto', 'daylight', 'golden_hour', 'dramatic_night', 'neon', 'divine_glow'];
    ambientEffect: ['none', 'sun_dust', 'rain', 'snow', 'sparks', 'petals', 'speed_lines'];
    transition: ['cut', 'smooth_fade', 'slide_left', 'zoom_through', 'flash_impact'];
    sfx?: ['temple_bell', 'thunder', 'whoosh', 'sword', 'wind', 'sparkle', 'footsteps', 'none'];
    sfxCue: ['temple_bell', 'thunder', 'whoosh', 'sword', 'wind', 'sparkle', 'footsteps', 'bell', 'chime', 'pop', 'none'];
    speaker: ['male', 'female'];
    voiceProfile: ['male_deep', 'male_youth', 'male_elder', 'female_warm', 'female_bright', 'child_voice'];
    captionAlign?: ['left', 'center', 'right'];
    captionVariant?: ['glass_cinema', 'neon_pill', 'clean_subtitle', 'comic_bubble', 'minimal_bar', 'none'];
    travelEasing?: ['linear', 'ease_in', 'ease_out', 'ease_in_out', 'bounce', 'ease_out_cubic', 'ease_in_out_cubic', 'spring_soft', 'snappy_expo'];
  };
  optionalAdvancedCharacterFields: string;
  zeroPresetCustomEverythingRule?: string;
  zeroMistakeRules?: string[];
  universalCharacterExpressionFormula?: Record<string, unknown>;
  cinematic25dAndCustomCaptionRules?: Record<string, unknown>;
  exampleBlankCanvasCustomSnippet?: Record<string, unknown>;
  editingRule: string;
}

export interface OmniFlowBlueprintAssets {
  characters?: BlueprintCharacterSpec[];
  customCharacters?: CustomCharacterSpriteEntry[];
  defaultDepthPreset?: BlueprintDepthPreset;
  defaultEasing?: BlueprintMotionEasing;
  safeZoneLock1080x1920?: boolean;
  devanagariAutoShrink?: boolean;
}

export interface OmniFlowSmartPresetFile {
  _aiBuilderContract?: AiBuilderContractSpec;
  _aiStrictContract?: AiStrictContractSpec;
  _aiBuilderInstructions?: MasterBlueprintAiBuilderInstructions;
  schemaVersion:
    | 'omniflow-preset-v1'
    | 'omniflow-brand-format-v2'
    | 'omniflow-style-animation-v3'
    | 'omniflow-master-blueprint-v4'
    | 'omniflow-master-blueprint-v5'
    | '4.4';
  presetKind?: 'reusable_brand_format' | 'style_animation_config' | 'master_video_blueprint';
  presetName: string;
  language?: string;
  topic?: string;
  brandName?: string;
  footerHandle?: string;
  brand?: {
    name?: string;
    logo?: string;
    footerUrl?: string;
    placementMode?: BrandPlacementMode;
    customBrandShots?: string;
  };
  brandBadge?: BlueprintHudBadgePositionConfig;
  footerHandleConfig?: BlueprintHudBadgePositionConfig;
  description?: string;
  exportedAt?: string;
  rich2dSceneEngineEnabled?: boolean;
  /** Optional Volumetric 3D-Look rendering mode ('2d' default OFF, or 'volumetric_25d') */
  renderMode?: BlueprintRenderMode;
  visualPreset?: VisualPresetId;
  format?: {
    aspectRatio: RenderAspectRatio;
    resolution?: BrowserExportResolution;
    fps?: BrowserExportFps;
  };
  lighting?: {
    volumetricLayers?: number;
    glowIntensity: number;
  };
  captionStyle?: {
    pillStyle: BrandCaptionPillStyle;
    pillDesign?: 'glass_cinema' | 'solid_dark' | 'outline_gold' | 'minimal_text';
    scale?: number;
    position?: 'bottom' | 'lower_third' | 'top_safe';
    yPercent?: number;
    yOffsetPercent?: number;
    fontWeight: 'bold' | 'extrabold';
    highlightAccent: string;
    hideCaption?: boolean;
    captionY?: number;
    captionVariant?: BlueprintCaptionVariant;
  };
  animation?: StyleAnimationConfigBlock;
  blueprintConfig?: NormalizedStoryboardDoc['blueprintConfig'];
  assets?: OmniFlowBlueprintAssets;
  audio: {
    voiceMode: FreeHindiVoiceId;
    voiceId?: string;
    extractedSourceMode?: 'full_mix' | 'raw_voiceover';
    speechCadence?: number;
    bgmEnabled?: boolean;
    bgmMode?: BgmMode;
    bgmStartSec?: number;
    cinemaSfx?: boolean;
    autoExtendDuration?: boolean;
    masteringCurve?: AudioMasteringCurveId;
    sfxEvents?: NormalizedStoryboardDoc['audio'] extends infer A
      ? A extends { sfxEvents?: infer S }
        ? S
        : undefined
      : undefined;
    ambientBed?: boolean | string | { enabled?: boolean; kind?: string; volume?: number; filterHz?: number };
    ducking?: { bgmSpeechGain?: number; bgmPauseGain?: number; sfxSpeechGain?: number };
  };
  style: {
    id?: string;
    name: string;
    cardThemeStyle?: CinemaCardThemeStyleId;
    primaryBg: string;
    secondaryBg?: string;
    accentGlow: string;
    metallicAccent?: string;
    atmosphere: CinemaAtmosphereType;
    cameraMotion?: CinemaCameraMotionType;
    artDirectionNote: string;
    lockStyle?: boolean;
  };
  /** Optional synced cross-platform YouTube/Instagram/Facebook SEO metadata */
  seo?: StoryboardSeoMetadata;
  /** Optional reusable white-screen / blank-canvas vector asset library referenced via `assetRef` / `backgroundAssetRef` */
  assetLibrary?: BlueprintAssetLibrary;
  /** Unified Master Blueprint shots array — when present, populates storyboard, 2D vector scenes, preview & MP4 export directly */
  shots?: BlueprintShotSpec[];
  /** Optional portable Custom Character Library PNG/WebP sprites (<400KB each) auto-synced with localStorage */
  customCharacters?: CustomCharacterSpriteEntry[];
  /** Non-blocking import warnings (e.g., oversized inline media or repaired contract fields) */
  importWarnings?: string[];
  /** Optional Phase 1+ opt-in add-on pass-through keys (omitted for legacy v4/v5 exports) */
  engineLayer?: BlueprintEngineLayer;
  addons?: BlueprintAddonFlags;
  colorGrading?: BlueprintAddonColorGrading;
  webgl3d?: BlueprintAddonWebgl3dConfig;
  scene3d?: BlueprintAddonWebgl3dConfig;
  /** Legacy optional field (accepted if importing older JSONs) */
  content?: {
    topic?: string;
    script?: string;
    aspectRatio?: RenderAspectRatio;
    shots?: BlueprintShotSpec[];
  };
}

export const CUSTOM_CINEMA_STYLES_KEY = 'omniflow_custom_cinema_styles_v1';
export const CINEMA_STYLE_SELECTION_KEY = 'omniflow_cinema_style_selection_v1';
export const REUSABLE_BRAND_FORMAT_KEY = 'omniflow_reusable_brand_format_v1';
export const STUDIO_UI_MODE_KEY = 'omniflow_studio_ui_mode_v1';
export const RICH_2D_SCENE_ENGINE_KEY = 'omniflow_rich_2d_scene_engine_v1';
export const VOLUMETRIC_RENDER_MODE_KEY = 'omniflow_volumetric_render_mode_v1';
export const ACTIVE_JSON_STYLE_CONFIG_KEY = 'omniflow_active_json_style_config_v1';
export const CINEMA_STYLES_CHANGED_EVENT = 'omniflow:cinema-styles-changed';
export const VOLUMETRIC_RENDER_MODE_CHANGED_EVENT = 'omniflow:volumetric-render-mode-changed';
export const STYLE_JSON_UPLOADED_EVENT = 'omniflow:style-json-uploaded';

export const ATMOSPHERE_OPTIONS: Array<{
  id: CinemaAtmosphereType;
  label: string;
  hint: string;
}> = [
  {
    id: 'golden_stardust',
    label: 'Golden Stardust',
    hint: 'Floating warm metallic bokeh & slow parallax dust',
  },
  {
    id: 'volumetric_rays',
    label: 'Volumetric Sun Rays',
    hint: 'Additive god-rays, light shafts & rising embers',
  },
  {
    id: 'sacred_mandala',
    label: 'Sacred Mandala Grid',
    hint: 'Rotating celestial geometry, fine linework & aura',
  },
  {
    id: 'clean_3d_rim',
    label: 'Clean 3D Rim Light',
    hint: 'Studio depth haze, crisp rim ellipses & edge glow',
  },
  {
    id: 'neon_sparks',
    label: 'Kinetic Sparks & Streaks',
    hint: 'Diagonal energy light sweeps & crisp rising sparks',
  },
  {
    id: 'minimal_clean',
    label: 'Minimal Studio Clean',
    hint: 'Smooth ambient glow & clean dark backdrop, zero particles',
  },
];

export const CAMERA_MOTION_OPTIONS: Array<{
  id: CinemaCameraMotionType;
  label: string;
  hint: string;
}> = [
  { id: 'slow_dolly', label: 'Slow Cinematic Zoom', hint: 'Gentle steady push-in' },
  { id: 'parallax_glide', label: 'Parallax Vertical Glide', hint: 'Smooth floating upward drift' },
  { id: 'kinetic_push', label: 'Bold Kinetic Push', hint: 'Energetic punch-in zoom' },
  { id: 'executive_pan', label: 'Sleek Horizontal Pan', hint: 'Clean side-to-side slide' },
  { id: 'zoom_out_reveal', label: 'Wide Zoom-Out Reveal', hint: 'Smooth pull-back reveal' },
  { id: 'static_crisp', label: 'Steady Locked Frame', hint: 'Zero camera drift, ultra-crisp' },
];

export const BUILTIN_CINEMA_STYLES: CinemaVisualStylePreset[] = [
  {
    id: 'auto_match',
    name: 'Auto-Match Script',
    shortLabel: 'Auto-Match',
    emoji: '✨',
    isBuiltIn: true,
    isAutoMatch: true,
    cardThemeStyle: 'kinetic_reels',
    primaryBg: '#0B0A1A',
    secondaryBg: '#16112E',
    accentGlow: '#F59E0B',
    metallicAccent: '#FDE68A',
    atmosphere: 'golden_stardust',
    cameraMotion: 'slow_dolly',
    artDirectionNote:
      'Automatically detects the best of the 7 visual theme styles & 2D card animations from your script.',
  },
  {
    id: 'general_shorts_kinetic',
    name: 'General Shorts / Reels',
    shortLabel: 'General Shorts',
    emoji: '📱',
    isBuiltIn: true,
    visualPresetId: 'general_shorts',
    cardThemeStyle: 'kinetic_reels',
    primaryBg: '#090D16',
    secondaryBg: '#102430',
    accentGlow: '#10B981',
    metallicAccent: '#6EE7B7',
    atmosphere: 'volumetric_rays',
    cameraMotion: 'kinetic_push',
    artDirectionNote:
      'High-contrast obsidian emerald reels aesthetic with snappy kinetic card pops, crisp diagonal light sweeps, and energetic transitions.',
  },
  {
    id: 'modern_doc_3d',
    name: 'Educational / Explainer',
    shortLabel: 'Educational',
    emoji: '📘',
    isBuiltIn: true,
    visualPresetId: 'educational',
    cardThemeStyle: 'blueprint_edu',
    primaryBg: '#08101C',
    secondaryBg: '#11233D',
    accentGlow: '#38BDF8',
    metallicAccent: '#BAE6FD',
    atmosphere: 'clean_3d_rim',
    cameraMotion: 'parallax_glide',
    artDirectionNote:
      'Clean slate-sapphire explainer blueprint grid, cyan-indigo structured callout cards, diagram arrows, and crisp step-by-step pacing.',
  },
  {
    id: 'stories_cinema_violet',
    name: 'Stories & Narratives',
    shortLabel: 'Stories',
    emoji: '🎭',
    isBuiltIn: true,
    visualPresetId: 'storytelling',
    cardThemeStyle: 'cinema_story',
    primaryBg: '#110B1F',
    secondaryBg: '#251742',
    accentGlow: '#A78BFA',
    metallicAccent: '#FDE68A',
    atmosphere: 'golden_stardust',
    cameraMotion: 'slow_dolly',
    artDirectionNote:
      'Moody cinema violet twilight, floating warm stardust, atmospheric letterbox chapter cards, and gentle dramatic dolly motion.',
  },
  {
    id: 'luxury_finance',
    name: 'Finance & Facts',
    shortLabel: 'Finance & Facts',
    emoji: '💎',
    isBuiltIn: true,
    visualPresetId: 'finance_facts',
    cardThemeStyle: 'editorial_finance',
    primaryBg: '#050C0A',
    secondaryBg: '#0B201A',
    accentGlow: '#10B981',
    metallicAccent: '#FBBF24',
    atmosphere: 'golden_stardust',
    cameraMotion: 'executive_pan',
    artDirectionNote:
      'Charcoal-emerald wealth editorial deck, brushed gold stat bars, authority comparison cards, and precision executive motion.',
  },
  {
    id: 'high_impact_myth',
    name: 'Motivation & Mindset',
    shortLabel: 'Motivation',
    emoji: '🔥',
    isBuiltIn: true,
    visualPresetId: 'motivation',
    cardThemeStyle: 'crimson_impact',
    primaryBg: '#14070B',
    secondaryBg: '#2C0E18',
    accentGlow: '#FB7185',
    metallicAccent: '#FDE047',
    atmosphere: 'volumetric_rays',
    cameraMotion: 'kinetic_push',
    artDirectionNote:
      'High-impact obsidian crimson contrast, piercing amber spotlights, bold myth-vs-truth slams, and energetic kinetic push.',
  },
  {
    id: 'vedic_temple_gold',
    name: 'Vedic / Astrology',
    shortLabel: 'Vedic / Jyotish',
    emoji: '🕉️',
    isBuiltIn: true,
    visualPresetId: 'vedic_astrology',
    cardThemeStyle: 'vedic_sacred',
    primaryBg: '#0C071B',
    secondaryBg: '#201138',
    accentGlow: '#F59E0B',
    metallicAccent: '#FDE68A',
    atmosphere: 'sacred_mandala',
    cameraMotion: 'slow_dolly',
    artDirectionNote:
      'Deep cosmic indigo sky, metallic temple copper-gold ornamental brackets, sacred mandala shimmer, and reverent slow zoom.',
  },
  {
    id: 'custom_topic_editorial',
    name: 'Custom Video Style',
    shortLabel: 'Custom Style',
    emoji: '🎨',
    isBuiltIn: true,
    visualPresetId: 'custom_topic',
    cardThemeStyle: 'custom_studio',
    primaryBg: '#081316',
    secondaryBg: '#0F272D',
    accentGlow: '#14B8A6',
    metallicAccent: '#99F6E4',
    atmosphere: 'clean_3d_rim',
    cameraMotion: 'parallax_glide',
    artDirectionNote:
      'Flexible script- & directive-driven studio canvas that renders custom per-shot badges, lists, comparisons, and motion directions with safe 2D fallbacks.',
  },
];

export const VISUAL_PRESET_TO_CINEMA_STYLE_ID: Record<VisualPresetId, string> = {
  general_shorts: 'general_shorts_kinetic',
  educational: 'modern_doc_3d',
  storytelling: 'stories_cinema_violet',
  finance_facts: 'luxury_finance',
  motivation: 'high_impact_myth',
  vedic_astrology: 'vedic_temple_gold',
  custom_topic: 'custom_topic_editorial',
};

export function mapVisualPresetToCinemaStyleId(presetId: VisualPresetId): string {
  return VISUAL_PRESET_TO_CINEMA_STYLE_ID[presetId] || 'general_shorts_kinetic';
}

export function mapCinemaStyleIdToVisualPreset(styleId: string): VisualPresetId | null {
  const found = BUILTIN_CINEMA_STYLES.find((s) => s.id === styleId);
  if (found?.visualPresetId) return found.visualPresetId;
  if (styleId.startsWith('custom_')) return 'custom_topic';
  return null;
}

export function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/^#+/, '');
  if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  if (/^[0-9a-f]{3}$/i.test(trimmed)) {
    const r = trimmed[0];
    const g = trimmed[1];
    const b = trimmed[2];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function deriveHarmonicSecondaryBg(primaryHex: string): string {
  const clean = sanitizeHexColor(primaryHex, '#0E0B1E').slice(1);
  const r = Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * 1.45 + 12));
  const g = Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * 1.45 + 10));
  const b = Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * 1.45 + 16));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`.toUpperCase();
}

export function deriveMetallicHighlight(accentHex: string): string {
  const clean = sanitizeHexColor(accentHex, '#F59E0B').slice(1);
  const r = Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * 0.55 + 115));
  const g = Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * 0.55 + 110));
  const b = Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * 0.5 + 95));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`.toUpperCase();
}

export function loadStudioUiMode(): StudioUiMode {
  try {
    const raw = window.localStorage.getItem(STUDIO_UI_MODE_KEY);
    if (raw === 'ultra' || raw === 'pro' || raw === 'simple') return raw;
  } catch {
    // ignore
  }
  // Default to Simple Mode for new users
  return 'simple';
}

export function saveStudioUiMode(mode: StudioUiMode): void {
  try {
    window.localStorage.setItem(STUDIO_UI_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function loadRich2dSceneEngineEnabled(): boolean {
  try {
    if (typeof window === 'undefined') return STUDIO_REMIX_SAFE_DEFAULTS.rich2dSceneEngineEnabled;
    ensureRemixSafeLocalStorageMigration();
    const raw = window.localStorage.getItem(RICH_2D_SCENE_ENGINE_KEY);
    if (raw === 'false' || raw === '0') return false;
    if (raw === 'true' || raw === '1') return true;
  } catch {
    // ignore
  }
  return STUDIO_REMIX_SAFE_DEFAULTS.rich2dSceneEngineEnabled;
}

export function saveRich2dSceneEngineEnabled(enabled: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(RICH_2D_SCENE_ENGINE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function loadSavedVolumetricRenderMode(): BlueprintRenderMode {
  try {
    if (typeof window === 'undefined') return 'volumetric_25d';
    const raw = window.localStorage.getItem(VOLUMETRIC_RENDER_MODE_KEY);
    if (raw === '2d' || raw === 'false' || raw === '0') {
      return '2d';
    }
    if (raw === 'volumetric_25d' || raw === 'true' || raw === '1') {
      return 'volumetric_25d';
    }
  } catch {
    // ignore
  }
  return 'volumetric_25d';
}

export function saveVolumetricRenderMode(mode: BlueprintRenderMode): void {
  const safeMode: BlueprintRenderMode = mode === 'volumetric_25d' ? 'volumetric_25d' : '2d';
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(VOLUMETRIC_RENDER_MODE_KEY, safeMode);
      window.dispatchEvent(
        new CustomEvent(VOLUMETRIC_RENDER_MODE_CHANGED_EVENT, { detail: { renderMode: safeMode } }),
      );
    }
  } catch {
    // ignore
  }
}

export function loadCustomCinemaStyles(): CinemaVisualStylePreset[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_CINEMA_STYLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && typeof item.name === 'string')
      .map((item) => {
        const primaryBg = sanitizeHexColor(item.primaryBg, '#120A1E');
        const accentGlow = sanitizeHexColor(item.accentGlow, '#F59E0B');
        const atmosphere: CinemaAtmosphereType =
          item.atmosphere === 'volumetric_rays' ||
          item.atmosphere === 'sacred_mandala' ||
          item.atmosphere === 'clean_3d_rim' ||
          item.atmosphere === 'neon_sparks' ||
          item.atmosphere === 'minimal_clean' ||
          item.atmosphere === 'custom'
            ? item.atmosphere
            : 'golden_stardust';
        const cameraMotion: CinemaCameraMotionType =
          item.cameraMotion === 'parallax_glide' ||
          item.cameraMotion === 'kinetic_push' ||
          item.cameraMotion === 'executive_pan' ||
          item.cameraMotion === 'zoom_out_reveal' ||
          item.cameraMotion === 'static_crisp' ||
          item.cameraMotion === 'custom'
            ? item.cameraMotion
            : 'slow_dolly';
        const validCardThemes: CinemaCardThemeStyleId[] = [
          'kinetic_reels',
          'blueprint_edu',
          'cinema_story',
          'editorial_finance',
          'crimson_impact',
          'vedic_sacred',
          'custom_studio',
        ];
        const cardThemeStyle: CinemaCardThemeStyleId = validCardThemes.includes(
          item.cardThemeStyle as CinemaCardThemeStyleId,
        )
          ? (item.cardThemeStyle as CinemaCardThemeStyleId)
          : 'custom_studio';
        const captionPillStyle: BrandCaptionPillStyle | undefined =
          item.captionPillStyle === 'glass_cinema' ||
          item.captionPillStyle === 'minimal_dark' ||
          item.captionPillStyle === 'gold_outline'
            ? item.captionPillStyle
            : undefined;
        const glowIntensity =
          typeof item.glowIntensity === 'number' &&
          Number.isFinite(item.glowIntensity) &&
          item.glowIntensity >= 0.3 &&
          item.glowIntensity <= 1.5
            ? Number(item.glowIntensity.toFixed(2))
            : undefined;
        const defaultLayout = sanitizeDirectiveLayout(item.defaultLayout);
        const defaultMotionDirection = sanitizeMotionDirection(item.defaultMotionDirection);
        const rawSceneDirs = Array.isArray(item.sceneDirectives) ? item.sceneDirectives : [];
        const sceneDirectives: StyleAnimationSceneDirectiveEntry[] = [];
        for (const entry of rawSceneDirs) {
          if (!entry || typeof entry !== 'object') continue;
          const rec = entry as Record<string, unknown>;
          const idx =
            typeof rec.sceneIndex === 'number' && Number.isInteger(rec.sceneIndex) && rec.sceneIndex >= 0
              ? rec.sceneIndex
              : -1;
          const dir = sanitizeCustomDirectiveObject(rec.directive ?? rec);
          if (idx >= 0 && dir) {
            sceneDirectives.push({ sceneIndex: idx, directive: dir });
          }
        }
        return {
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim()
              : `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: item.name.trim(),
          shortLabel: item.name.trim().slice(0, 24),
          emoji: typeof item.emoji === 'string' && item.emoji.trim() ? item.emoji.trim() : '🎨',
          isBuiltIn: false,
          cardThemeStyle,
          primaryBg,
          secondaryBg: sanitizeHexColor(item.secondaryBg, deriveHarmonicSecondaryBg(primaryBg)),
          accentGlow,
          metallicAccent: sanitizeHexColor(
            item.metallicAccent,
            deriveMetallicHighlight(accentGlow),
          ),
          atmosphere,
          cameraMotion,
          artDirectionNote:
            typeof item.artDirectionNote === 'string' ? item.artDirectionNote.trim() : '',
          ...(item.jsonSourceTag === 'uploaded_json' || item.jsonSourceTag === 'manual_custom'
            ? { jsonSourceTag: item.jsonSourceTag }
            : {}),
          ...(captionPillStyle ? { captionPillStyle } : {}),
          ...(glowIntensity !== undefined ? { glowIntensity } : {}),
          ...(defaultLayout ? { defaultLayout } : {}),
          ...(defaultMotionDirection ? { defaultMotionDirection } : {}),
          ...(sceneDirectives.length > 0 ? { sceneDirectives } : {}),
          ...(Array.isArray(item.lockedCharacters) && item.lockedCharacters.length > 0
            ? { lockedCharacters: (item.lockedCharacters as BlueprintCharacterSpec[]).slice(0, 3) }
            : {}),
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        };
      });
  } catch {
    return [];
  }
}

export type CustomStylePreferredArchetype =
  | 'myth_vs_reality_card'
  | 'gemstone_callout_card'
  | 'rule_checklist_card'
  | 'comparison_verdict_card'
  | 'key_takeaway_callout'
  | 'golden_diamond_kundli'
  | 'peepal_diya_shrine'
  | 'copper_pot_sun_offering'
  | 'lotus_tilak_awakening'
  | 'luxury_growth_curve'
  | 'celestial_saturn_rings'
  | 'mountain_breakthrough_peak'
  | 'flowing_sacred_river'
  | 'ascending_light_staircase'
  | 'sacred_kalash_prosperity';

export interface ParsedCustomArtDirection {
  preferredArchetypes: CustomStylePreferredArchetype[];
  cardThemeStyle: CinemaCardThemeStyleId;
  motionDirection: CustomShotMotionDirection;
  captionPillStyle?: BrandCaptionPillStyle;
  badge?: string;
  cardTitle?: string;
  leftLabel?: string;
  rightLabel?: string;
  items?: string[];
  highlightCallout?: string;
  hasExplicitCues: boolean;
  summary: {
    layoutLabel: string;
    themeLabel: string;
    motionLabel: string;
    captionLabel: string;
  };
}

const CARD_THEME_LABELS: Record<CinemaCardThemeStyleId, string> = {
  vedic_sacred: 'Vedic Sacred Frame',
  blueprint_edu: 'Blueprint Grid Frame',
  editorial_finance: 'Editorial Gold Bar',
  crimson_impact: 'High-Impact Crimson',
  cinema_story: 'Cinema Letterbox',
  kinetic_reels: 'Kinetic Reels Accent',
  custom_studio: 'Studio Dashed Frame',
};

const ARCHETYPE_SHORT_LABELS: Record<CustomStylePreferredArchetype, string> = {
  myth_vs_reality_card: 'Myth vs Reality Card',
  rule_checklist_card: '3-Point Checklist Card',
  comparison_verdict_card: 'Comparison Split Card',
  gemstone_callout_card: 'Pointer Callout Card',
  key_takeaway_callout: 'Spotlight Takeaway Card',
  golden_diamond_kundli: 'Vedic Kundli Chart',
  peepal_diya_shrine: 'Sacred Diya Shrine',
  copper_pot_sun_offering: 'Surya Arghya Motion',
  lotus_tilak_awakening: 'Golden Lotus Bloom',
  luxury_growth_curve: 'Growth Curve Chart',
  celestial_saturn_rings: 'Planetary Rings Scene',
  mountain_breakthrough_peak: 'Summit Sunrise Scene',
  flowing_sacred_river: 'Flowing River Scene',
  ascending_light_staircase: 'Ascending Steps Scene',
  sacred_kalash_prosperity: 'Sacred Kalash Scene',
};

const MOTION_SHORT_LABELS: Record<CustomShotMotionDirection, string> = {
  slide_left: 'Slide Left Entrance',
  slide_up: 'Slide Up Entrance',
  zoom_pop: 'Zoom Pop Slam',
  stagger_reveal: 'Staggered Reveal',
  auto: 'Script-Matched Auto',
};

const CAPTION_PILL_LABELS: Record<BrandCaptionPillStyle, string> = {
  glass_cinema: 'Glass Cinema Pill',
  minimal_dark: 'Minimal Dark Pill',
  gold_outline: 'Gold Outline Pill',
};

/**
 * Deterministic parser for "Custom Art-Direction Note" inside Custom Visual Styles.
 * Interprets natural-language cues (English & Hindi/Hinglish) AND optional embedded JSON directives
 * to drive real 2D/2.5D card layouts, frame ornaments, props/motifs, entrance motion, and caption style.
 * Gracefully falls back to active script-matched 2D compositions whenever the note is empty or vague.
 */
export function parseCustomArtDirectionNote(
  rawNote: string | undefined,
  atmosphere: CinemaAtmosphereType = 'golden_stardust',
  cameraMotion: CinemaCameraMotionType = 'slow_dolly',
): ParsedCustomArtDirection {
  const note = String(rawNote || '').trim();
  const preferredArchetypes: CustomStylePreferredArchetype[] = [];
  const pushArch = (arch: CustomStylePreferredArchetype) => {
    if (!preferredArchetypes.includes(arch)) preferredArchetypes.push(arch);
  };

  let explicitCardTheme: CinemaCardThemeStyleId | undefined;
  let explicitMotion: CustomShotMotionDirection | undefined;
  let captionPillStyle: BrandCaptionPillStyle | undefined;
  let badge: string | undefined;
  let cardTitle: string | undefined;
  let leftLabel: string | undefined;
  let rightLabel: string | undefined;
  let items: string[] | undefined;
  let highlightCallout: string | undefined;
  let hasExplicitCues = false;

  // 1. Optional embedded JSON block inside Custom Art-Direction Note (e.g. {"layout":"comparison","motion":"slide_left"})
  const jsonStart = note.indexOf('{');
  const jsonEnd = note.lastIndexOf('}');
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(note.slice(jsonStart, jsonEnd + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rec = parsed as Record<string, unknown>;
        const rawLayout = String(rec.layout ?? rec.cardLayout ?? rec.cardType ?? rec.card ?? '').toLowerCase();
        if (rawLayout) {
          hasExplicitCues = true;
          if (/(myth|warn|question|alert|wrong)/.test(rawLayout)) pushArch('myth_vs_reality_card');
          else if (/(multi|point|bullet|list|step|checklist|rule)/.test(rawLayout)) pushArch('rule_checklist_card');
          else if (/(compar|cause|effect|before|after|split|verdict|vs)/.test(rawLayout)) pushArch('comparison_verdict_card');
          else if (/(gem|ratna|callout|diagram|pointer|product)/.test(rawLayout)) pushArch('gemstone_callout_card');
          else if (/(takeaway|summary|quote|spotlight|key)/.test(rawLayout)) pushArch('key_takeaway_callout');
        }
        const rawLayouts = Array.isArray(rec.layouts) ? rec.layouts : Array.isArray(rec.cards) ? rec.cards : null;
        if (rawLayouts) {
          for (const entry of rawLayouts) {
            const norm = String(entry || '').toLowerCase();
            if (/(myth|warn|question)/.test(norm)) {
              pushArch('myth_vs_reality_card');
              hasExplicitCues = true;
            } else if (/(multi|point|list|step|checklist|rule)/.test(norm)) {
              pushArch('rule_checklist_card');
              hasExplicitCues = true;
            } else if (/(compar|split|before|after|cause|effect|verdict)/.test(norm)) {
              pushArch('comparison_verdict_card');
              hasExplicitCues = true;
            } else if (/(gem|callout|diagram|pointer)/.test(norm)) {
              pushArch('gemstone_callout_card');
              hasExplicitCues = true;
            } else if (/(takeaway|quote|spotlight|summary)/.test(norm)) {
              pushArch('key_takeaway_callout');
              hasExplicitCues = true;
            }
          }
        }
        const rawTheme = String(rec.cardTheme ?? rec.cardThemeStyle ?? rec.frame ?? rec.theme ?? '').toLowerCase();
        if (rawTheme) {
          if (rawTheme.includes('vedic') || rawTheme.includes('sacred') || rawTheme.includes('temple')) {
            explicitCardTheme = 'vedic_sacred';
          } else if (rawTheme.includes('blue') || rawTheme.includes('edu') || rawTheme.includes('grid')) {
            explicitCardTheme = 'blueprint_edu';
          } else if (rawTheme.includes('finan') || rawTheme.includes('editor') || rawTheme.includes('exec')) {
            explicitCardTheme = 'editorial_finance';
          } else if (rawTheme.includes('crims') || rawTheme.includes('impact') || rawTheme.includes('motiv')) {
            explicitCardTheme = 'crimson_impact';
          } else if (rawTheme.includes('story') || rawTheme.includes('cinema') || rawTheme.includes('letter')) {
            explicitCardTheme = 'cinema_story';
          } else if (rawTheme.includes('reel') || rawTheme.includes('kinet')) {
            explicitCardTheme = 'kinetic_reels';
          } else if (rawTheme.includes('custom') || rawTheme.includes('studio')) {
            explicitCardTheme = 'custom_studio';
          }
          if (explicitCardTheme) hasExplicitCues = true;
        }
        const rawMotion = String(rec.motion ?? rec.motionDirection ?? rec.entrance ?? '').toLowerCase();
        if (rawMotion) {
          if (rawMotion.includes('left') || rawMotion.includes('right') || rawMotion.includes('horiz')) {
            explicitMotion = 'slide_left';
          } else if (rawMotion.includes('up') || rawMotion.includes('rise') || rawMotion.includes('vert')) {
            explicitMotion = 'slide_up';
          } else if (rawMotion.includes('zoom') || rawMotion.includes('pop') || rawMotion.includes('slam')) {
            explicitMotion = 'zoom_pop';
          } else if (rawMotion.includes('stagger') || rawMotion.includes('step') || rawMotion.includes('list')) {
            explicitMotion = 'stagger_reveal';
          }
          if (explicitMotion) hasExplicitCues = true;
        }
        const rawCap = String(rec.captionStyle ?? rec.captionPill ?? rec.pillStyle ?? '').toLowerCase();
        if (rawCap) {
          if (rawCap.includes('gold') || rawCap.includes('outline') || rawCap.includes('border')) {
            captionPillStyle = 'gold_outline';
            hasExplicitCues = true;
          } else if (rawCap.includes('minimal') || rawCap.includes('dark') || rawCap.includes('clean')) {
            captionPillStyle = 'minimal_dark';
            hasExplicitCues = true;
          } else if (rawCap.includes('glass') || rawCap.includes('cinema')) {
            captionPillStyle = 'glass_cinema';
            hasExplicitCues = true;
          }
        }
        if (typeof rec.badge === 'string' && rec.badge.trim()) {
          badge = rec.badge.trim().slice(0, 32);
          hasExplicitCues = true;
        }
        if (typeof rec.cardTitle === 'string' && rec.cardTitle.trim()) {
          cardTitle = rec.cardTitle.trim().slice(0, 48);
          hasExplicitCues = true;
        } else if (typeof rec.title === 'string' && rec.title.trim()) {
          cardTitle = rec.title.trim().slice(0, 48);
          hasExplicitCues = true;
        }
        if (typeof rec.leftLabel === 'string' && rec.leftLabel.trim()) {
          leftLabel = rec.leftLabel.trim().slice(0, 24);
          hasExplicitCues = true;
        }
        if (typeof rec.rightLabel === 'string' && rec.rightLabel.trim()) {
          rightLabel = rec.rightLabel.trim().slice(0, 24);
          hasExplicitCues = true;
        }
        if (typeof rec.highlightCallout === 'string' && rec.highlightCallout.trim()) {
          highlightCallout = rec.highlightCallout.trim().slice(0, 64);
          hasExplicitCues = true;
        }
        const rawList = Array.isArray(rec.items) ? rec.items : Array.isArray(rec.points) ? rec.points : null;
        if (rawList) {
          const cleanItems = rawList
            .map((x) => (typeof x === 'string' ? x.trim().slice(0, 56) : ''))
            .filter(Boolean)
            .slice(0, 3);
          if (cleanItems.length > 0) {
            items = cleanItems;
            hasExplicitCues = true;
          }
        }
      }
    } catch {
      // Malformed JSON fragment inside free-text note -> continue parsing natural-language cues safely
    }
  }

  // 2. Natural-language cues (English + Hindi/Hinglish)
  const textWithoutJson =
    jsonStart >= 0 && jsonEnd > jsonStart
      ? `${note.slice(0, jsonStart)} ${note.slice(jsonEnd + 1)}`
      : note;
  const lower = textWithoutJson.toLowerCase();

  // Optional bracket hints inside plain note, e.g. [badge: सत्य]
  const badgeTag = textWithoutJson.match(/\[\s*(?:badge|tag)\s*:\s*([^\]]+)\]/i);
  if (badgeTag && badgeTag[1]?.trim() && !badge) {
    badge = badgeTag[1].trim().slice(0, 32);
    hasExplicitCues = true;
  }

  // 2A. 2D Card Layout Cues
  if (/(myth|warning|alert|question\s*card|fact[\s-]*check|bust|मिथक|भ्रम|सावधान|चेतावनी)/i.test(lower)) {
    pushArch('myth_vs_reality_card');
    hasExplicitCues = true;
  }
  if (/(checklist|3[\s-]*point|three[\s-]*point|bullet|numbered|step[\s-]*by[\s-]*step|rule\s*card|नियम|उपाय|सूची|चेकलिस्ट)/i.test(lower)) {
    pushArch('rule_checklist_card');
    hasExplicitCues = true;
  }
  if (/(comparison|compare|before[\s/&]+after|cause[\s/&]+effect|split[\s-]*screen|versus|\bvs\b|verdict|तुलना|पहले|परिणाम)/i.test(lower)) {
    pushArch('comparison_verdict_card');
    hasExplicitCues = true;
  }
  if (/(callout|pointer|diagram|anatomy|gemstone|ratna|product\s*card|रत्न|नीलम|पुखराज)/i.test(lower)) {
    pushArch('gemstone_callout_card');
    hasExplicitCues = true;
  }
  if (/(takeaway|spotlight|quote\s*card|summary\s*card|headline\s*card|editorial\s*card|संदेश|सार|निष्कर्ष)/i.test(lower)) {
    pushArch('key_takeaway_callout');
    hasExplicitCues = true;
  }

  // 2B. Specific 2D/2.5D Prop / Motif Cues
  if (/(kundli|kundali|horoscope|diamond\s*chart|कुंडली)/i.test(lower)) {
    pushArch('golden_diamond_kundli');
    hasExplicitCues = true;
  }
  if (/(diya|brass\s*lamp|peepal|shrine|दीया|दीपक|पीपल)/i.test(lower)) {
    pushArch('peepal_diya_shrine');
    hasExplicitCues = true;
  }
  if (/(surya|arghya|copper\s*pot|sun\s*offering|सूर्य|अर्घ्य)/i.test(lower)) {
    pushArch('copper_pot_sun_offering');
    hasExplicitCues = true;
  }
  if (/(lotus|tilak|kamal|कमल|तिलक)/i.test(lower)) {
    pushArch('lotus_tilak_awakening');
    hasExplicitCues = true;
  }
  if (/(growth\s*curve|stock\s*chart|bar\s*chart|wealth\s*graph|profit\s*chart|ग्रोथ|चार्ट)/i.test(lower)) {
    pushArch('luxury_growth_curve');
    hasExplicitCues = true;
  }
  if (/(saturn|shani|planet\s*ring|orbit|शनि|ग्रह)/i.test(lower)) {
    pushArch('celestial_saturn_rings');
    hasExplicitCues = true;
  }
  if (/(mountain|summit|sunrise|peak|पर्वत|शिखर)/i.test(lower)) {
    pushArch('mountain_breakthrough_peak');
    hasExplicitCues = true;
  }
  if (/(river|ganga|flowing\s*water|नदी|जलधारा)/i.test(lower)) {
    pushArch('flowing_sacred_river');
    hasExplicitCues = true;
  }
  if (/(staircase|stairs|ascending\s*steps|सीढ़ी)/i.test(lower)) {
    pushArch('ascending_light_staircase');
    hasExplicitCues = true;
  }
  if (/(kalash|कलश)/i.test(lower)) {
    pushArch('sacred_kalash_prosperity');
    hasExplicitCues = true;
  }

  // 2C. Card Frame Theme Cues
  if (!explicitCardTheme) {
    if (/(vedic|temple|sacred|mandala|jyotish|copper[\s-]*gold|spiritual|मंदिर|वैदिक|ज्योतिष)/i.test(lower)) {
      explicitCardTheme = 'vedic_sacred';
      hasExplicitCues = true;
    } else if (/(blueprint|explainer|grid|science|tech|education|diagram|clean\s*slate|विज्ञान)/i.test(lower)) {
      explicitCardTheme = 'blueprint_edu';
      hasExplicitCues = true;
    } else if (/(finance|wealth|editorial|executive|luxury|business|money|stats|व्यापार|निवेश)/i.test(lower)) {
      explicitCardTheme = 'editorial_finance';
      hasExplicitCues = true;
    } else if (/(crimson|bold\s*impact|motivation|high[\s-]*contrast|urgent|fire|warrior|मोटिवेशन|साहस)/i.test(lower)) {
      explicitCardTheme = 'crimson_impact';
      hasExplicitCues = true;
    } else if (/(letterbox|story|narrative|moody|cinema|twilight|violet|film|कहानी|सिनेमा)/i.test(lower)) {
      explicitCardTheme = 'cinema_story';
      hasExplicitCues = true;
    } else if (/(kinetic|reels|shorts|snappy|viral|neon|energetic|punchy)/i.test(lower)) {
      explicitCardTheme = 'kinetic_reels';
      hasExplicitCues = true;
    }
  }

  // 2D. Entrance / Motion Direction Cues
  if (!explicitMotion) {
    if (/(slide[\s-]*left|slide[\s-]*right|horizontal|wipe|side[\s-]*slide|pan\s*in)/i.test(lower)) {
      explicitMotion = 'slide_left';
      hasExplicitCues = true;
    } else if (/(slide[\s-]*up|rise[\s-]*up|float[\s-]*up|vertical\s*reveal)/i.test(lower)) {
      explicitMotion = 'slide_up';
      hasExplicitCues = true;
    } else if (/(zoom[\s-]*pop|slam|punch|pop[\s-]*in|fast\s*zoom|kinetic\s*pop)/i.test(lower)) {
      explicitMotion = 'zoom_pop';
      hasExplicitCues = true;
    } else if (/(stagger|one[\s-]*by[\s-]*one|sequential|step[\s-]*reveal)/i.test(lower)) {
      explicitMotion = 'stagger_reveal';
      hasExplicitCues = true;
    }
  }

  // 2E. Caption Pill Style Cues
  if (!captionPillStyle) {
    if (/(gold\s*(?:outline|border|caption)|royal\s*caption|temple\s*caption)/i.test(lower)) {
      captionPillStyle = 'gold_outline';
      hasExplicitCues = true;
    } else if (/(minimal\s*(?:dark|caption)|clean\s*(?:dark|caption)|flat\s*caption)/i.test(lower)) {
      captionPillStyle = 'minimal_dark';
      hasExplicitCues = true;
    } else if (/(glass\s*caption|frosted\s*caption|cinema\s*pill)/i.test(lower)) {
      captionPillStyle = 'glass_cinema';
      hasExplicitCues = true;
    }
  }

  // Derive safe fallback theme & motion from atmosphere + cameraMotion when note is empty or vague
  const resolvedCardTheme: CinemaCardThemeStyleId =
    explicitCardTheme ||
    (atmosphere === 'sacred_mandala'
      ? 'vedic_sacred'
      : atmosphere === 'clean_3d_rim'
        ? 'blueprint_edu'
        : atmosphere === 'volumetric_rays'
          ? 'crimson_impact'
          : atmosphere === 'neon_sparks'
            ? 'kinetic_reels'
            : 'custom_studio');

  const resolvedMotion: CustomShotMotionDirection =
    explicitMotion ||
    (cameraMotion === 'executive_pan'
      ? 'slide_left'
      : cameraMotion === 'parallax_glide'
        ? 'slide_up'
        : cameraMotion === 'kinetic_push' || cameraMotion === 'zoom_out_reveal'
          ? 'zoom_pop'
          : 'auto');

  const layoutLabel =
    preferredArchetypes.length > 0
      ? preferredArchetypes
          .slice(0, 2)
          .map((a) => ARCHETYPE_SHORT_LABELS[a])
          .join(' + ')
      : 'Script-Matched 2D Cards';

  return {
    preferredArchetypes,
    cardThemeStyle: resolvedCardTheme,
    motionDirection: resolvedMotion,
    ...(captionPillStyle ? { captionPillStyle } : {}),
    ...(badge ? { badge } : {}),
    ...(cardTitle ? { cardTitle } : {}),
    ...(leftLabel ? { leftLabel } : {}),
    ...(rightLabel ? { rightLabel } : {}),
    ...(items ? { items } : {}),
    ...(highlightCallout ? { highlightCallout } : {}),
    hasExplicitCues,
    summary: {
      layoutLabel,
      themeLabel: CARD_THEME_LABELS[resolvedCardTheme],
      motionLabel: MOTION_SHORT_LABELS[resolvedMotion],
      captionLabel: CAPTION_PILL_LABELS[captionPillStyle || 'glass_cinema'],
    },
  };
}

export function getAllCinemaStyles(): CinemaVisualStylePreset[] {
  return [...BUILTIN_CINEMA_STYLES, ...loadCustomCinemaStyles()];
}

export function saveCustomCinemaStyle(
  draft: Omit<CinemaVisualStylePreset, 'id' | 'shortLabel' | 'secondaryBg' | 'metallicAccent' | 'emoji'> & {
    id?: string;
    emoji?: string;
    secondaryBg?: string;
    metallicAccent?: string;
  },
): CinemaVisualStylePreset {
  const existing = loadCustomCinemaStyles();
  const primaryBg = sanitizeHexColor(draft.primaryBg, '#120A1E');
  const accentGlow = sanitizeHexColor(draft.accentGlow, '#F59E0B');
  const cleanName = draft.name.trim() || 'My Custom Cinema Style';
  const id =
    draft.id && draft.id.startsWith('custom_')
      ? draft.id
      : `custom_${cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 26)}_${Date.now().toString(36).slice(-4)}`;

  const atmosphere = draft.atmosphere || 'golden_stardust';
  const cameraMotion = draft.cameraMotion || 'slow_dolly';
  const cleanNote = (draft.artDirectionNote || '').trim();
  const parsedNote = parseCustomArtDirectionNote(cleanNote, atmosphere, cameraMotion);

  const saved: CinemaVisualStylePreset = {
    id,
    name: cleanName,
    shortLabel: cleanName.slice(0, 24),
    emoji: draft.emoji || '🎨',
    isBuiltIn: false,
    cardThemeStyle: draft.cardThemeStyle || parsedNote.cardThemeStyle || 'custom_studio',
    primaryBg,
    secondaryBg: sanitizeHexColor(draft.secondaryBg, deriveHarmonicSecondaryBg(primaryBg)),
    accentGlow,
    metallicAccent: sanitizeHexColor(draft.metallicAccent, deriveMetallicHighlight(accentGlow)),
    atmosphere,
    cameraMotion,
    artDirectionNote: cleanNote,
    ...(draft.jsonSourceTag ? { jsonSourceTag: draft.jsonSourceTag } : {}),
    ...(draft.captionPillStyle ? { captionPillStyle: draft.captionPillStyle } : {}),
    ...(typeof draft.glowIntensity === 'number' && Number.isFinite(draft.glowIntensity)
      ? { glowIntensity: Number(draft.glowIntensity.toFixed(2)) }
      : {}),
    ...(draft.defaultLayout ? { defaultLayout: draft.defaultLayout } : {}),
    ...(draft.defaultMotionDirection ? { defaultMotionDirection: draft.defaultMotionDirection } : {}),
    ...(draft.sceneDirectives && draft.sceneDirectives.length > 0
      ? { sceneDirectives: draft.sceneDirectives }
      : {}),
    ...(draft.lockedCharacters && draft.lockedCharacters.length > 0
      ? { lockedCharacters: draft.lockedCharacters.slice(0, 3) }
      : {}),
    createdAt: draft.createdAt || new Date().toISOString(),
  };

  const next = existing.some((s) => s.id === saved.id)
    ? existing.map((s) => (s.id === saved.id ? saved : s))
    : [...existing, saved];

  try {
    window.localStorage.setItem(CUSTOM_CINEMA_STYLES_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(CINEMA_STYLES_CHANGED_EVENT));
  } catch {
    // ignore storage limits
  }
  return saved;
}

export function loadActiveUploadedStyleConfig(): ActiveUploadedStyleConfigSnapshot | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(ACTIVE_JSON_STYLE_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveUploadedStyleConfigSnapshot>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.customStyleId !== 'string') {
      return null;
    }
    const rawAnim =
      parsed.animation && typeof parsed.animation === 'object'
        ? (parsed.animation as StyleAnimationConfigBlock)
        : {};
    return {
      customStyleId: parsed.customStyleId,
      uploadedAt: typeof parsed.uploadedAt === 'string' ? parsed.uploadedAt : new Date().toISOString(),
      presetName:
        typeof parsed.presetName === 'string' && parsed.presetName.trim()
          ? parsed.presetName.trim()
          : 'Imported Style JSON',
      rich2dSceneEngineEnabled:
        typeof parsed.rich2dSceneEngineEnabled === 'boolean'
          ? parsed.rich2dSceneEngineEnabled
          : true,
      ...(parsed.visualPreset && VALID_VISUAL_PRESET_IDS.has(parsed.visualPreset)
        ? { visualPreset: parsed.visualPreset }
        : {}),
      ...(typeof parsed.brandName === 'string' && parsed.brandName.trim()
        ? { brandName: parsed.brandName.trim() }
        : {}),
      ...(typeof parsed.footerHandle === 'string' ? { footerHandle: parsed.footerHandle.trim() } : {}),
      captionPillStyle:
        parsed.captionPillStyle === 'minimal_dark' || parsed.captionPillStyle === 'gold_outline'
          ? parsed.captionPillStyle
          : 'glass_cinema',
      glowIntensity:
        typeof parsed.glowIntensity === 'number' &&
        Number.isFinite(parsed.glowIntensity) &&
        parsed.glowIntensity >= 0.3 &&
        parsed.glowIntensity <= 1.5
          ? Number(parsed.glowIntensity.toFixed(2))
          : 0.88,
      animation: {
        defaultLayout: sanitizeDirectiveLayout(rawAnim.defaultLayout) || 'auto',
        defaultMotionDirection: sanitizeMotionDirection(rawAnim.defaultMotionDirection) || 'auto',
        captionMode:
          rawAnim.captionMode === 'standard_short' ||
          rawAnim.captionMode === 'rich_phrases' ||
          rawAnim.captionMode === 'off'
            ? rawAnim.captionMode
            : 'rich_phrases',
        sceneDirectives: Array.isArray(rawAnim.sceneDirectives)
          ? rawAnim.sceneDirectives
              .filter(
                (entry) =>
                  entry &&
                  typeof entry === 'object' &&
                  typeof entry.sceneIndex === 'number' &&
                  entry.sceneIndex >= 0 &&
                  entry.directive &&
                  typeof entry.directive === 'object',
              )
              .map((entry) => ({
                sceneIndex: entry.sceneIndex,
                directive: { ...entry.directive },
              }))
          : [],
      },
    };
  } catch {
    return null;
  }
}

export function saveActiveUploadedStyleConfig(
  snapshot: ActiveUploadedStyleConfigSnapshot | null,
): void {
  try {
    if (typeof window === 'undefined') return;
    if (!snapshot) {
      window.localStorage.removeItem(ACTIVE_JSON_STYLE_CONFIG_KEY);
      return;
    }
    window.localStorage.setItem(ACTIVE_JSON_STYLE_CONFIG_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage limits
  }
}

/**
 * Single source of truth for Style/Animation JSON uploads and re-uploads:
 * Upserts a single editable Custom Visual Style in place (never creating duplicates or keeping
 * stale previous fields when the user edits and re-uploads the same JSON file), persists the
 * active JSON animation/caption/lighting snapshot, and notifies the modal to hydrate immediately.
 */
export function upsertCustomStyleFromPresetFile(
  preset: OmniFlowSmartPresetFile,
  options?: { preferredExistingCustomId?: string },
): CinemaVisualStylePreset {
  const existingCustom = loadCustomCinemaStyles();
  const lastSnapshot = loadActiveUploadedStyleConfig();
  const normalizedTargetName = (preset.style.name || preset.presetName || 'Custom Visual Style')
    .trim()
    .toLowerCase();

  let targetCustomId: string | undefined;
  if (preset.style.id && preset.style.id.startsWith('custom_')) {
    targetCustomId = preset.style.id;
  } else if (
    options?.preferredExistingCustomId &&
    existingCustom.some(
      (s) =>
        s.id === options.preferredExistingCustomId &&
        (s.jsonSourceTag === 'uploaded_json' ||
          s.name.trim().toLowerCase() === normalizedTargetName),
    )
  ) {
    targetCustomId = options.preferredExistingCustomId;
  } else if (
    lastSnapshot?.customStyleId &&
    existingCustom.some((s) => s.id === lastSnapshot.customStyleId && s.jsonSourceTag === 'uploaded_json')
  ) {
    targetCustomId = lastSnapshot.customStyleId;
  } else {
    const byName = existingCustom.find(
      (s) => s.name.trim().toLowerCase() === normalizedTargetName,
    );
    if (byName) {
      targetCustomId = byName.id;
    }
  }

  const parsedNote = parseCustomArtDirectionNote(
    preset.style.artDirectionNote,
    preset.style.atmosphere,
    preset.style.cameraMotion || 'slow_dolly',
  );
  const cleanAnim: StyleAnimationConfigBlock = {
    defaultLayout: preset.animation?.defaultLayout || 'auto',
    defaultMotionDirection: preset.animation?.defaultMotionDirection || 'auto',
    captionMode:
      preset.animation?.captionMode ||
      (preset.rich2dSceneEngineEnabled === false ? 'standard_short' : 'rich_phrases'),
    sceneDirectives: preset.animation?.sceneDirectives
      ? preset.animation.sceneDirectives.map((entry) => ({
          sceneIndex: entry.sceneIndex,
          directive: { ...entry.directive },
        }))
      : [],
  };

  // Extract primary recurring character(s) + appearance DNA from uploaded v4 shots so Style Lock
  // keeps series characters consistent when generating new scripts directly inside OmniFlow.
  const extractedLockedCharacters: BlueprintCharacterSpec[] = [];
  if (Array.isArray(preset.shots) && preset.shots.length > 0) {
    const seenKeys = new Set<string>();
    for (const sh of preset.shots) {
      if (!Array.isArray(sh.characters)) continue;
      for (const ch of sh.characters) {
        if (!ch || !ch.role) continue;
        const key = `${(ch.name || ch.role).trim().toLowerCase()}::${ch.style || 'illustrated'}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        extractedLockedCharacters.push({
          ...ch,
          ...(ch.appearance ? { appearance: { ...ch.appearance } } : {}),
          ...(ch.customShapes ? { customShapes: ch.customShapes.map((s) => ({ ...s })) } : {}),
        });
        if (extractedLockedCharacters.length >= 2) break;
      }
      if (extractedLockedCharacters.length >= 2) break;
    }
  }

  const saved = saveCustomCinemaStyle({
    id: targetCustomId,
    name: (preset.style.name || preset.presetName || 'Custom Visual Style').trim(),
    cardThemeStyle: preset.style.cardThemeStyle || parsedNote.cardThemeStyle || 'custom_studio',
    primaryBg: preset.style.primaryBg,
    secondaryBg: preset.style.secondaryBg,
    accentGlow: preset.style.accentGlow,
    metallicAccent: preset.style.metallicAccent,
    atmosphere: preset.style.atmosphere,
    cameraMotion: preset.style.cameraMotion || 'slow_dolly',
    artDirectionNote: preset.style.artDirectionNote,
    jsonSourceTag: 'uploaded_json',
    captionPillStyle: preset.captionStyle?.pillStyle || parsedNote.captionPillStyle || 'glass_cinema',
    glowIntensity: preset.lighting?.glowIntensity ?? 0.88,
    ...(typeof preset.lighting?.volumetricLayers === 'number' && Number.isFinite(preset.lighting.volumetricLayers)
      ? { volumetricLayers: Math.max(0, Math.min(6, Math.round(preset.lighting.volumetricLayers))) }
      : {}),
    defaultLayout: cleanAnim.defaultLayout,
    defaultMotionDirection: cleanAnim.defaultMotionDirection,
    sceneDirectives: cleanAnim.sceneDirectives,
    ...(extractedLockedCharacters.length > 0 ? { lockedCharacters: extractedLockedCharacters } : {}),
  });

  const snapshot: ActiveUploadedStyleConfigSnapshot = {
    customStyleId: saved.id,
    uploadedAt: new Date().toISOString(),
    presetName: preset.presetName || saved.name,
    rich2dSceneEngineEnabled: preset.rich2dSceneEngineEnabled !== false,
    visualPreset: preset.visualPreset,
    brandName: preset.brandName,
    footerHandle: preset.footerHandle,
    captionPillStyle: saved.captionPillStyle || 'glass_cinema',
    glowIntensity: saved.glowIntensity ?? 0.88,
    animation: cleanAnim,
  };
  saveActiveUploadedStyleConfig(snapshot);

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(STYLE_JSON_UPLOADED_EVENT, {
          detail: { style: saved, snapshot, preset },
        }),
      );
    }
  } catch {
    // ignore event dispatch errors in headless tests
  }

  return saved;
}

export function deleteCustomCinemaStyle(styleId: string): void {
  const existing = loadCustomCinemaStyles();
  const next = existing.filter((s) => s.id !== styleId);
  try {
    window.localStorage.setItem(CUSTOM_CINEMA_STYLES_KEY, JSON.stringify(next));
    const sel = loadCinemaStyleSelection();
    if (sel.activeStyleId === styleId) {
      saveCinemaStyleSelection({ activeStyleId: 'auto_match', isLocked: false });
    }
    const activeSnap = loadActiveUploadedStyleConfig();
    if (activeSnap?.customStyleId === styleId) {
      saveActiveUploadedStyleConfig(null);
    }
    window.dispatchEvent(new CustomEvent(CINEMA_STYLES_CHANGED_EVENT));
  } catch {
    // ignore
  }
}

export function loadCinemaStyleSelection(): CinemaStyleSelectionState {
  try {
    const raw = window.localStorage.getItem(CINEMA_STYLE_SELECTION_KEY);
    if (!raw) return { activeStyleId: 'auto_match', isLocked: false };
    const parsed = JSON.parse(raw);
    const activeStyleId =
      typeof parsed?.activeStyleId === 'string' && parsed.activeStyleId.trim()
        ? parsed.activeStyleId.trim()
        : 'auto_match';
    const isLocked = Boolean(parsed?.isLocked);
    return { activeStyleId, isLocked };
  } catch {
    return { activeStyleId: 'auto_match', isLocked: false };
  }
}

export function saveCinemaStyleSelection(state: CinemaStyleSelectionState): void {
  try {
    window.localStorage.setItem(CINEMA_STYLE_SELECTION_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(CINEMA_STYLES_CHANGED_EVENT));
  } catch {
    // ignore
  }
}

export function getCinemaStyleById(styleId?: string | null): CinemaVisualStylePreset | null {
  if (!styleId) return null;
  return getAllCinemaStyles().find((s) => s.id === styleId) || null;
}

/**
 * Resolves the concrete cinema palette & atmosphere for a given styleId + topic/script.
 * When `auto_match` is selected, inspects topic/script meaning to choose the highest-craft preset.
 */
export function resolveEffectiveCinemaStyle(
  styleId: string | undefined,
  topicOrScriptText = '',
  visualPresetHint?: string,
): CinemaVisualStylePreset {
  const all = getAllCinemaStyles();
  const findById = (id: string) => all.find((s) => s.id === id);
  const found = styleId ? findById(styleId) : undefined;
  if (found && !found.isAutoMatch) {
    return found;
  }

  // In Auto-Match mode, first respect explicit script keywords across all 7 categories
  const combined = `${topicOrScriptText}`.toLowerCase();
  if (
    /(vedic|astrolog|jyotish|kundli|kundali|shani|mangal|rahu|ketu|brihaspati|guru|surya|diya|peepal|kalash|tilak|mantra|temple|karma|dharma|ratna|neelam|pukhraj|शनि|कुंडली|ज्योतिष|उपाय|सूर्य|पीपल|दीया|कलश|ग्रह|मंत्र|ध्यान|वास्तु|रत्न|नीलम|पुखराज)/i.test(
      combined,
    )
  ) {
    return findById('vedic_temple_gold') || BUILTIN_CINEMA_STYLES[6];
  }
  if (
    /(finance|money|invest|sip|stock|wealth|paisa|rupee|crore|tax|business|profit|compound|salary|income|पैसा|निवेश|बिज़नेस|धन|करोड़|शेयर|कमाई|बजट)/i.test(
      combined,
    )
  ) {
    return findById('luxury_finance') || BUILTIN_CINEMA_STYLES[4];
  }
  if (
    /(motivat|mindset|never give up|success|discipline|habit|goal|hustle|warrior|सफलता|मोटिवेशन|हिम्मत|लक्ष्य|आदत|अनुशासन|संघर्ष)/i.test(
      combined,
    )
  ) {
    return findById('high_impact_myth') || BUILTIN_CINEMA_STYLES[5];
  }
  if (
    /(story|narrative|tale|history|legend|journey|once upon|invented|कहानी|किस्सा|इतिहास|गाथा|सफर|रहस्यमय)/i.test(
      combined,
    )
  ) {
    return findById('stories_cinema_violet') || BUILTIN_CINEMA_STYLES[3];
  }
  if (
    /(explain|science|how does|brain|fact|coding|tech|physics|biology|tutorial|learn|विज्ञान|दिमाग|तथ्य|सीख|समझें|कैसे काम)/i.test(
      combined,
    )
  ) {
    return findById('modern_doc_3d') || BUILTIN_CINEMA_STYLES[2];
  }

  // Fallback to visualPresetHint if provided (covers all 7 presets cleanly!)
  if (visualPresetHint && visualPresetHint in VISUAL_PRESET_TO_CINEMA_STYLE_ID) {
    const mappedId = VISUAL_PRESET_TO_CINEMA_STYLE_ID[visualPresetHint as VisualPresetId];
    return findById(mappedId) || BUILTIN_CINEMA_STYLES[1];
  }

  return findById('general_shorts_kinetic') || BUILTIN_CINEMA_STYLES[1];
}

const VALID_VISUAL_PRESET_IDS: ReadonlySet<VisualPresetId> = new Set<VisualPresetId>([
  'general_shorts',
  'educational',
  'storytelling',
  'finance_facts',
  'motivation',
  'vedic_astrology',
  'custom_topic',
]);

const VALID_CARD_THEME_STYLE_IDS: ReadonlySet<CinemaCardThemeStyleId> = new Set<CinemaCardThemeStyleId>([
  'kinetic_reels',
  'blueprint_edu',
  'cinema_story',
  'editorial_finance',
  'crimson_impact',
  'vedic_sacred',
  'custom_studio',
]);

const VALID_ASPECT_RATIOS: ReadonlySet<RenderAspectRatio> = new Set<RenderAspectRatio>([
  '9:16',
  '4:5',
  '1:1',
  '16:9',
]);

const VALID_DIRECTIVE_LAYOUTS: ReadonlySet<CustomShotDirectiveLayout> = new Set<CustomShotDirectiveLayout>([
  'myth_warning',
  'multi_point',
  'comparison',
  'rule_takeaway',
  'gemstone_callout',
  'auto',
]);

const VALID_MOTION_DIRECTIONS: ReadonlySet<CustomShotMotionDirection> = new Set<CustomShotMotionDirection>([
  'slide_up',
  'slide_left',
  'zoom_pop',
  'stagger_reveal',
  'auto',
]);

function sanitizeDirectiveLayout(raw: unknown): CustomShotDirectiveLayout | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_DIRECTIVE_LAYOUTS.has(norm as CustomShotDirectiveLayout)) {
    return norm as CustomShotDirectiveLayout;
  }
  if (/(myth|warn|question|alert|wrong)/.test(norm)) return 'myth_warning';
  if (/(multi|point|bullet|list|step|checklist|items)/.test(norm)) return 'multi_point';
  if (/(compar|cause|effect|before|after|split|verdict|vs)/.test(norm)) return 'comparison';
  if (/(gem|ratna|callout|diagram|product)/.test(norm)) return 'gemstone_callout';
  if (/(rule|takeaway|summary|quote|statement|key|spotlight)/.test(norm)) return 'rule_takeaway';
  return undefined;
}

function sanitizeMotionDirection(raw: unknown): CustomShotMotionDirection | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_MOTION_DIRECTIONS.has(norm as CustomShotMotionDirection)) {
    return norm as CustomShotMotionDirection;
  }
  if (norm.includes('left') || norm.includes('right') || norm.includes('horiz')) return 'slide_left';
  if (norm.includes('up') || norm.includes('rise') || norm.includes('vert')) return 'slide_up';
  if (norm.includes('zoom') || norm.includes('pop') || norm.includes('slam')) return 'zoom_pop';
  if (norm.includes('stagger') || norm.includes('step') || norm.includes('list')) return 'stagger_reveal';
  return undefined;
}

function sanitizeCustomDirectiveObject(raw: unknown): CustomShotVisualDirective | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const out: CustomShotVisualDirective = {};
  const layout = sanitizeDirectiveLayout(rec.layout ?? rec.cardType ?? rec.card);
  if (layout) out.layout = layout;
  if (typeof rec.cardTitle === 'string' && rec.cardTitle.trim()) out.cardTitle = rec.cardTitle.trim().slice(0, 90);
  else if (typeof rec.title === 'string' && rec.title.trim()) out.cardTitle = rec.title.trim().slice(0, 90);
  if (typeof rec.badge === 'string' && rec.badge.trim()) out.badge = rec.badge.trim().slice(0, 40);
  if (typeof rec.leftLabel === 'string' && rec.leftLabel.trim()) out.leftLabel = rec.leftLabel.trim().slice(0, 32);
  if (typeof rec.leftText === 'string' && rec.leftText.trim()) out.leftText = rec.leftText.trim().slice(0, 90);
  else if (typeof rec.left === 'string' && rec.left.trim()) out.leftText = rec.left.trim().slice(0, 90);
  if (typeof rec.rightLabel === 'string' && rec.rightLabel.trim()) out.rightLabel = rec.rightLabel.trim().slice(0, 32);
  if (typeof rec.rightText === 'string' && rec.rightText.trim()) out.rightText = rec.rightText.trim().slice(0, 90);
  else if (typeof rec.right === 'string' && rec.right.trim()) out.rightText = rec.right.trim().slice(0, 90);
  const rawList = Array.isArray(rec.items)
    ? rec.items
    : Array.isArray(rec.bullets)
      ? rec.bullets
      : Array.isArray(rec.points)
        ? rec.points
        : null;
  if (rawList) {
    const cleanItems = rawList
      .map((x) => (typeof x === 'string' ? x.trim().slice(0, 80) : ''))
      .filter(Boolean)
      .slice(0, 4);
    if (cleanItems.length > 0) out.items = cleanItems;
  }
  if (typeof rec.highlightCallout === 'string' && rec.highlightCallout.trim()) {
    out.highlightCallout = rec.highlightCallout.trim().slice(0, 90);
  } else if (typeof rec.highlight === 'string' && rec.highlight.trim()) {
    out.highlightCallout = rec.highlight.trim().slice(0, 90);
  }
  const motion = sanitizeMotionDirection(rec.motionDirection ?? rec.motion);
  if (motion) out.motionDirection = motion;
  if (typeof rec.accentColor === 'string') {
    const cleanAccent = sanitizeHexColor(rec.accentColor, '');
    if (cleanAccent) out.accentColor = cleanAccent;
  }
  if (typeof rec.rawAnimationName === 'string' && rec.rawAnimationName.trim()) {
    out.rawAnimationName = rec.rawAnimationName.trim().slice(0, 64);
  } else if (typeof rec.animation === 'string' && rec.animation.trim()) {
    out.rawAnimationName = rec.animation.trim().slice(0, 64);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Gracefully validates and normalizes an uploaded `.json` Style & Animation Config / Smart Preset file.
 * Any missing or malformed field safely falls back to clean defaults with non-blocking warnings.
 */
export function parseAndValidatePresetJson(rawJsonText: string): {
  ok: true;
  preset: OmniFlowSmartPresetFile;
  summaryToast: string;
  warnings: string[];
} | {
  ok: false;
  error: string;
} {
  const repairedJson = repairAndParseBlueprintJson(rawJsonText);
  if (!repairedJson.ok) {
    return {
      ok: false,
      error: `Invalid JSON file (${repairedJson.error}). Please upload a valid OmniFlow .json style/animation config file.`,
    };
  }
  const parsed: unknown = repairedJson.parsed;

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Style config file must be a JSON object.',
    };
  }

  const warnings: string[] = [...repairedJson.repairs];
  // Pre-process blueprint JSON variations (`id`->`shotId`, `caption`->`captionText`, `dialogueTurns`->`narration`,
  // `polygon.points` `[{x,y}]`->`[[x,y]]`, object `shot.background`->`blank_canvas`+`canvasGradient`+`backgroundShapes`)
  const rawObj = normalizeBlueprint(parsed) as Record<string, unknown>;
  // Safely strip/ignore top-level `_aiStrictContract` & `_aiBuilderInstructions` blocks on import without warnings
  const {
    _aiStrictContract: _ignoredStrictContract,
    _aiBuilderInstructions: _ignoredAiInstructions,
    ...obj
  } = rawObj;
  void _ignoredStrictContract;
  void _ignoredAiInstructions;
  const presetName =
    typeof obj.presetName === 'string' && obj.presetName.trim()
      ? obj.presetName.trim()
      : typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim()
        : typeof obj.title === 'string' && obj.title.trim()
          ? obj.title.trim()
          : typeof obj.projectTitle === 'string' && obj.projectTitle.trim()
            ? obj.projectTitle.trim()
            : 'Imported Studio Style';

  // Rich 2D Scene Engine ON/OFF flag (defaults cleanly to true if omitted or invalid)
  let rich2dSceneEngineEnabled = true;
  if (typeof obj.rich2dSceneEngineEnabled === 'boolean') {
    rich2dSceneEngineEnabled = obj.rich2dSceneEngineEnabled;
  } else if (typeof obj.rich2dEngine === 'boolean') {
    rich2dSceneEngineEnabled = obj.rich2dEngine;
  } else if (obj.rich2dSceneEngineEnabled !== undefined) {
    warnings.push('Invalid rich2dSceneEngineEnabled value — defaulted to ON.');
  }

  // Visual Theme Preset (all 7 presets validated safely)
  let visualPreset: VisualPresetId | undefined;
  const rawVisualPreset =
    typeof obj.visualPreset === 'string'
      ? obj.visualPreset.trim()
      : typeof obj.preset === 'string'
        ? obj.preset.trim()
        : undefined;
  if (rawVisualPreset) {
    if (VALID_VISUAL_PRESET_IDS.has(rawVisualPreset as VisualPresetId)) {
      visualPreset = rawVisualPreset as VisualPresetId;
    } else {
      warnings.push(`Unknown visualPreset "${rawVisualPreset}" — fell back to matched style.`);
    }
  }

  // Normalize audio config (preserve all 9 contract voiceModes + language fallbacks)
  const rawAudio = (obj.audio && typeof obj.audio === 'object'
    ? obj.audio
    : obj) as Record<string, unknown>;
  const rawVoiceExplicit = String(
    rawAudio.voiceMode || rawAudio.voice || rawAudio.voicePersona || '',
  )
    .trim()
    .toLowerCase();
  const rawLangHint = String(obj.language || rawAudio.language || '').trim().toLowerCase();
  const validVoiceModeSet = new Set<FreeHindiVoiceId>([
    'hi_madhur_male',
    'hi_swara_natural',
    'hi_dialogue_swara_madhur',
    'hi_acharya_deep',
    'hi_vikram_impact',
    'en_neerja_india',
    'en_prabhat_male',
    'mr_marathi',
    'mr_manohar_male',
    'gu_gujarati',
    'gu_niranjan_male',
    'bn_bengali',
    'bn_bashkar_male',
  ]);
  let voiceMode: FreeHindiVoiceId = 'hi_dialogue_swara_madhur';
  if (validVoiceModeSet.has(rawVoiceExplicit as FreeHindiVoiceId)) {
    voiceMode = rawVoiceExplicit as FreeHindiVoiceId;
  } else if (
    rawVoiceExplicit.includes('dialogue') ||
    rawVoiceExplicit.includes('both') ||
    (rawVoiceExplicit.includes('swara') && rawVoiceExplicit.includes('madhur'))
  ) {
    voiceMode = 'hi_dialogue_swara_madhur';
  } else if (rawVoiceExplicit.includes('acharya') || rawVoiceExplicit.includes('elder')) {
    voiceMode = 'hi_acharya_deep';
  } else if (rawVoiceExplicit.includes('vikram') || rawVoiceExplicit.includes('impact')) {
    voiceMode = 'hi_vikram_impact';
  } else if (rawVoiceExplicit.includes('prabhat')) {
    voiceMode = 'en_prabhat_male';
  } else if (rawVoiceExplicit.includes('manohar')) {
    voiceMode = 'mr_manohar_male';
  } else if (rawVoiceExplicit.includes('niranjan')) {
    voiceMode = 'gu_niranjan_male';
  } else if (rawVoiceExplicit.includes('bashkar')) {
    voiceMode = 'bn_bashkar_male';
  } else if (rawVoiceExplicit.includes('neerja') || rawVoiceExplicit.startsWith('en_')) {
    voiceMode = 'en_neerja_india';
  } else if (rawVoiceExplicit.includes('marathi') || rawVoiceExplicit.startsWith('mr_')) {
    voiceMode = 'mr_marathi';
  } else if (rawVoiceExplicit.includes('gujarati') || rawVoiceExplicit.startsWith('gu_')) {
    voiceMode = 'gu_gujarati';
  } else if (rawVoiceExplicit.includes('bengali') || rawVoiceExplicit.startsWith('bn_')) {
    voiceMode = 'bn_bengali';
  } else if (rawVoiceExplicit.includes('swara') || rawVoiceExplicit.includes('female')) {
    voiceMode = 'hi_swara_natural';
  } else if (rawVoiceExplicit.includes('madhur') || rawVoiceExplicit.includes('male')) {
    voiceMode = 'hi_madhur_male';
  } else if (rawLangHint.startsWith('en')) {
    voiceMode = 'en_neerja_india';
  } else if (rawLangHint.startsWith('mr')) {
    voiceMode = 'mr_marathi';
  } else if (rawLangHint.startsWith('gu')) {
    voiceMode = 'gu_gujarati';
  } else if (rawLangHint.startsWith('bn')) {
    voiceMode = 'bn_bengali';
  } else {
    voiceMode = 'hi_dialogue_swara_madhur';
  }

  // Smart language-to-voice mismatch protection:
  // If an AI rewrites a blueprint in English/Marathi/Gujarati/Bengali (explicit `language` or clear English narration)
  // and forgets to update a stale Hindi `voiceMode` (e.g., from the Sample Master Blueprint), auto-align it cleanly.
  const isHindiVoiceMode = voiceMode.startsWith('hi_');
  if (isHindiVoiceMode) {
    if (rawLangHint.startsWith('en')) {
      warnings.push(`Auto-matched voiceMode "${voiceMode}" → "en_neerja_india" to match language="${rawLangHint}".`);
      voiceMode = 'en_neerja_india';
    } else if (rawLangHint.startsWith('mr')) {
      warnings.push(`Auto-matched voiceMode "${voiceMode}" → "mr_marathi" to match language="${rawLangHint}".`);
      voiceMode = 'mr_marathi';
    } else if (rawLangHint.startsWith('gu')) {
      warnings.push(`Auto-matched voiceMode "${voiceMode}" → "gu_gujarati" to match language="${rawLangHint}".`);
      voiceMode = 'gu_gujarati';
    } else if (rawLangHint.startsWith('bn')) {
      warnings.push(`Auto-matched voiceMode "${voiceMode}" → "bn_bengali" to match language="${rawLangHint}".`);
      voiceMode = 'bn_bengali';
    } else if (rawLangHint !== 'hi' && rawLangHint !== 'hinglish' && !rawLangHint.startsWith('hi-')) {
      const sampleTextChunks: string[] = [];
      if (typeof obj.narration === 'string') sampleTextChunks.push(obj.narration);
      if (Array.isArray(obj.shots)) {
        for (const s of obj.shots.slice(0, 4)) {
          if (s && typeof s === 'object') {
            const sr = s as Record<string, unknown>;
            if (typeof sr.narration === 'string' && sr.narration.trim()) sampleTextChunks.push(sr.narration);
          }
        }
      }
      const combinedSampleText = sampleTextChunks.join(' ').trim();
      const hasDevanagariChars = /[\u0900-\u097F]/.test(combinedSampleText);
      const latinWords = combinedSampleText.match(/[A-Za-z]{2,}/g) || [];
      if (!hasDevanagariChars && latinWords.length >= 6) {
        const lowerLatin = latinWords.map((w) => w.toLowerCase());
        const hinglishMarkers = new Set([
          'hai', 'hain', 'nahi', 'nahin', 'kya', 'kaise', 'aur', 'mein', 'aap', 'hum', 'tum', 'yeh', 'woh', 'karo', 'karta', 'karti', 'ke', 'ki', 'ka', 'se', 'ko', 'par', 'bhi', 'jab', 'tab', 'bahut', 'sab', 'ek', 'do', 'teen', 'dosto', 'doston', 'namaste',
        ]);
        const hasHinglishWords = lowerLatin.some((w) => hinglishMarkers.has(w));
        if (!hasHinglishWords) {
          warnings.push(`Auto-matched voiceMode "${voiceMode}" → "en_neerja_india" to match English narration.`);
          voiceMode = 'en_neerja_india';
        }
      }
    }
  }

  const firstRawShotAudioMood = Array.isArray(obj.shots)
    ? (obj.shots as Array<Record<string, unknown>>).find((s) => typeof s?.audioMood === 'string')?.audioMood
    : undefined;
  const fallbackMoodBgm = mapDirectorAudioMood(rawAudio.audioMood ?? obj.audioMood ?? firstRawShotAudioMood);
  const rawBgmCandidate = String(rawAudio.bgmMode || rawAudio.bgm || fallbackMoodBgm || 'auto_match').toLowerCase();
  const rawBgm = mapDirectorAudioMood(rawBgmCandidate) || rawBgmCandidate;
  const validBgmModes: BgmMode[] = [
    'none',
    'auto_match',
    'vedic_tanpura',
    'tech_cyber',
    'cinematic_rise',
    'corporate_news',
    'mystery_suspense',
    'upload_bgm',
  ];
  const parsedBgmEnabled =
    typeof rawAudio.bgmEnabled === 'boolean' ? rawAudio.bgmEnabled : rawBgm !== 'none';
  const bgmMode: BgmMode = !parsedBgmEnabled
    ? 'none'
    : validBgmModes.includes(rawBgm as BgmMode)
      ? (rawBgm as BgmMode)
      : 'auto_match';
  const rawBgmStartSec = rawAudio.bgmStartSec ?? rawAudio.bgm_start_sec;
  const parsedBgmStartSec =
    typeof rawBgmStartSec === 'number' && Number.isFinite(rawBgmStartSec) && rawBgmStartSec >= 0
      ? Number(Math.max(0, rawBgmStartSec).toFixed(2))
      : undefined;

  const cinemaSfx =
    typeof rawAudio.cinemaSfx === 'boolean'
      ? rawAudio.cinemaSfx
      : typeof rawAudio.enableAutoSfx === 'boolean'
        ? rawAudio.enableAutoSfx
        : true;
  const parsedAutoExtendDuration =
    typeof rawAudio.autoExtendDuration === 'boolean' ? rawAudio.autoExtendDuration : undefined;
  const parsedVoiceId =
    typeof rawAudio.voiceId === 'string' && rawAudio.voiceId.trim()
      ? rawAudio.voiceId.trim()
      : undefined;
  const parsedExtractedSourceMode =
    rawAudio.extractedSourceMode === 'full_mix' || rawAudio.extractedSourceMode === 'raw_voiceover'
      ? rawAudio.extractedSourceMode
      : undefined;

  const speechCadence =
    typeof rawAudio.speechCadence === 'number' &&
    rawAudio.speechCadence >= 0.8 &&
    rawAudio.speechCadence <= 1.25
      ? rawAudio.speechCadence
      : 1.0;

  // Support both `style` and `visualStyle` blocks (v3, Brand Format v2 & Preset v1)
  const rawStyle = (obj.visualStyle && typeof obj.visualStyle === 'object'
    ? obj.visualStyle
    : obj.style && typeof obj.style === 'object'
      ? obj.style
      : obj.theme && typeof obj.theme === 'object'
        ? obj.theme
        : obj) as Record<string, unknown>;

  const styleName =
    typeof rawStyle.name === 'string' && rawStyle.name.trim()
      ? rawStyle.name.trim()
      : presetName;
  const rawPrimaryBg =
    rawStyle.primaryBg ??
    rawStyle.primaryBackgroundColor ??
    rawStyle.backgroundColor ??
    rawStyle.bgColor ??
    obj.primaryBg ??
    obj.primaryBackgroundColor;
  const primaryBg = sanitizeHexColor(rawPrimaryBg, '#0F172A');
  if (rawPrimaryBg !== undefined && sanitizeHexColor(rawPrimaryBg, '') === '') {
    warnings.push('Invalid primaryBg hex color — applied safe dark slate fallback.');
  }
  const rawAccentGlow =
    rawStyle.accentGlow ??
    rawStyle.accentGlowColor ??
    rawStyle.accentColor ??
    rawStyle.glowColor ??
    obj.accentGlow ??
    obj.accentGlowColor;
  const accentGlow = sanitizeHexColor(rawAccentGlow, '#38BDF8');
  if (rawAccentGlow !== undefined && sanitizeHexColor(rawAccentGlow, '') === '') {
    warnings.push('Invalid accentGlow hex color — applied safe cyan accent fallback.');
  }

  const rawCardThemeCandidate =
    rawStyle.cardThemeStyle ?? rawStyle.cardTheme ?? rawStyle.frameStyle ?? obj.cardThemeStyle;
  const rawCardTheme =
    typeof rawCardThemeCandidate === 'string' ? rawCardThemeCandidate.trim() : undefined;
  let cardThemeStyle: CinemaCardThemeStyleId | undefined;
  if (rawCardTheme) {
    if (VALID_CARD_THEME_STYLE_IDS.has(rawCardTheme as CinemaCardThemeStyleId)) {
      cardThemeStyle = rawCardTheme as CinemaCardThemeStyleId;
    } else {
      warnings.push(`Unknown cardThemeStyle "${rawCardTheme}" — used safe default.`);
    }
  }

  const rawAtmoInput =
    rawStyle.atmosphere ?? rawStyle.particleType ?? rawStyle.particles ?? obj.atmosphere ?? obj.particleType;
  let atmosphere: CinemaAtmosphereType = 'clean_3d_rim';
  if (rawAtmoInput !== undefined && rawAtmoInput !== null && String(rawAtmoInput).trim() !== '') {
    const rawAtmo = String(rawAtmoInput)
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    if (rawAtmo === 'custom' || rawAtmo.includes('custom')) {
      atmosphere = 'custom';
    } else if (rawAtmo === 'golden_stardust' || rawAtmo.includes('stardust') || rawAtmo.includes('golden')) {
      atmosphere = 'golden_stardust';
    } else if (rawAtmo === 'volumetric_rays' || rawAtmo.includes('ray') || rawAtmo.includes('sun') || rawAtmo.includes('volumetric')) {
      atmosphere = 'volumetric_rays';
    } else if (rawAtmo === 'sacred_mandala' || rawAtmo.includes('mandala') || rawAtmo.includes('sacred') || rawAtmo.includes('vedic')) {
      atmosphere = 'sacred_mandala';
    } else if (rawAtmo === 'neon_sparks' || rawAtmo.includes('neon') || rawAtmo.includes('spark') || rawAtmo.includes('streak')) {
      atmosphere = 'neon_sparks';
    } else if (rawAtmo === 'minimal_clean' || rawAtmo.includes('minimal') || rawAtmo === 'none' || rawAtmo.includes('no_particle')) {
      atmosphere = 'minimal_clean';
    } else if (rawAtmo === 'clean_3d_rim' || rawAtmo.includes('rim') || rawAtmo.includes('3d') || rawAtmo.includes('clean')) {
      atmosphere = 'clean_3d_rim';
    } else {
      warnings.push(`Unknown atmosphere "${String(rawAtmoInput)}" — applied Clean 3D Rim fallback.`);
    }
  }

  const rawCamInput =
    rawStyle.cameraMotion ?? rawStyle.camera ?? rawStyle.cameraMove ?? obj.cameraMotion;
  let cameraMotion: CinemaCameraMotionType = 'slow_dolly';
  if (rawCamInput !== undefined && rawCamInput !== null && String(rawCamInput).trim() !== '') {
    const rawCam = String(rawCamInput)
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    if (rawCam === 'custom' || rawCam.includes('custom')) {
      cameraMotion = 'custom';
    } else if (rawCam === 'slow_dolly' || rawCam.includes('dolly') || rawCam.includes('slow_cinematic') || rawCam.includes('zoom_in')) {
      cameraMotion = 'slow_dolly';
    } else if (rawCam === 'parallax_glide' || rawCam.includes('parallax') || rawCam.includes('glide')) {
      cameraMotion = 'parallax_glide';
    } else if (rawCam === 'kinetic_push' || rawCam.includes('kinetic') || rawCam.includes('push')) {
      cameraMotion = 'kinetic_push';
    } else if (rawCam === 'zoom_out_reveal' || rawCam.includes('zoom_out') || rawCam.includes('reveal') || rawCam.includes('pull')) {
      cameraMotion = 'zoom_out_reveal';
    } else if (rawCam === 'static_crisp' || rawCam.includes('static') || rawCam.includes('locked') || rawCam.includes('steady')) {
      cameraMotion = 'static_crisp';
    } else if (rawCam === 'executive_pan' || rawCam.includes('pan') || rawCam.includes('horizontal') || rawCam.includes('exec')) {
      cameraMotion = 'executive_pan';
    } else {
      warnings.push(`Unknown cameraMotion "${String(rawCamInput)}" — applied Slow Cinematic Zoom fallback.`);
    }
  }

  const rawNoteInput =
    rawStyle.artDirectionNote ??
    rawStyle.artDirectionPrompt ??
    rawStyle.artDirection ??
    rawStyle.note ??
    obj.artDirectionNote;
  const artDirectionNote = typeof rawNoteInput === 'string' ? rawNoteInput.trim() : '';

  // Format metadata (aspect ratio 9:16/4:5/1:1/16:9, resolution 720p/1080p, fps 30/60)
  const rawFormat =
    obj.format && typeof obj.format === 'object' ? (obj.format as Record<string, unknown>) : null;
  const rawLighting =
    obj.lighting && typeof obj.lighting === 'object'
      ? (obj.lighting as Record<string, unknown>)
      : null;
  const rawCaptionStyle =
    obj.captionStyle && typeof obj.captionStyle === 'object'
      ? (obj.captionStyle as Record<string, unknown>)
      : null;
  const rawAnimation =
    obj.animation && typeof obj.animation === 'object'
      ? (obj.animation as Record<string, unknown>)
      : null;

  // Optional legacy content / script / shots
  const rawContent = (obj.content && typeof obj.content === 'object'
    ? obj.content
    : obj) as Record<string, unknown>;
  const topic =
    typeof rawContent.topic === 'string' && rawContent.topic.trim()
      ? rawContent.topic.trim()
      : undefined;
  const script =
    typeof rawContent.script === 'string' && rawContent.script.trim()
      ? rawContent.script.trim()
      : undefined;

  const rawRatioCandidate = rawFormat?.aspectRatio ?? rawContent.aspectRatio;
  let formatAspectRatio: RenderAspectRatio | undefined;
  if (typeof rawRatioCandidate === 'string') {
    if (VALID_ASPECT_RATIOS.has(rawRatioCandidate as RenderAspectRatio)) {
      formatAspectRatio = rawRatioCandidate as RenderAspectRatio;
    } else {
      warnings.push(`Unsupported aspectRatio "${rawRatioCandidate}" — kept safe 9:16 fallback.`);
    }
  } else if (
    rawFormat &&
    typeof rawFormat.width === 'number' &&
    typeof rawFormat.height === 'number' &&
    rawFormat.width > 0 &&
    rawFormat.height > 0
  ) {
    if (rawFormat.width > rawFormat.height * 1.15) {
      formatAspectRatio = '16:9';
    } else if (rawFormat.height > rawFormat.width * 1.15) {
      formatAspectRatio = '9:16';
    } else {
      formatAspectRatio = '1:1';
    }
  }

  let formatResolution: BrowserExportResolution | undefined;
  if (rawFormat?.resolution !== undefined) {
    if (
      rawFormat.resolution === '480p' ||
      rawFormat.resolution === '720p' ||
      rawFormat.resolution === '1080p'
    ) {
      formatResolution = rawFormat.resolution;
    } else {
      warnings.push(`Invalid resolution "${String(rawFormat.resolution)}" — kept current setting.`);
    }
  }

  let formatFps: BrowserExportFps | undefined;
  if (rawFormat?.fps !== undefined) {
    const numFps = Number(rawFormat.fps);
    if (numFps === 24 || numFps === 30 || numFps === 60) {
      formatFps = numFps;
    } else {
      warnings.push(`Invalid fps "${String(rawFormat.fps)}" — kept current setting.`);
    }
  }

  const parsedGlowIntensity =
    typeof rawLighting?.glowIntensity === 'number' &&
    Number.isFinite(rawLighting.glowIntensity) &&
    rawLighting.glowIntensity >= 0.3 &&
    rawLighting.glowIntensity <= 1.5
      ? Number(rawLighting.glowIntensity.toFixed(2))
      : 0.88;
  const parsedVolumetricLayers =
    typeof rawLighting?.volumetricLayers === 'number' &&
    Number.isFinite(rawLighting.volumetricLayers)
      ? Math.max(0, Math.min(6, Math.round(rawLighting.volumetricLayers)))
      : 4;

  const rawPillStyle = String(
    rawCaptionStyle?.pillStyle ?? rawStyle.captionPillStyle ?? obj.captionPillStyle ?? 'glass_cinema',
  );
  const parsedPillStyle: BrandCaptionPillStyle =
    rawPillStyle === 'minimal_dark' || rawPillStyle === 'gold_outline'
      ? rawPillStyle
      : 'glass_cinema';

  const parsedFontWeight: 'bold' | 'extrabold' =
    rawCaptionStyle?.fontWeight === 'extrabold' ? 'extrabold' : 'bold';

  const parsedHighlightAccent = sanitizeHexColor(rawCaptionStyle?.highlightAccent, accentGlow);

  const parsedRootHideCaption: boolean | undefined =
    typeof rawCaptionStyle?.hideCaption === 'boolean'
      ? rawCaptionStyle.hideCaption
      : typeof rawCaptionStyle?.hide_caption === 'boolean'
        ? rawCaptionStyle.hide_caption
        : typeof rawCaptionStyle?.hideCaptions === 'boolean'
          ? rawCaptionStyle.hideCaptions
          : typeof rawCaptionStyle?.hide_captions === 'boolean'
            ? rawCaptionStyle.hide_captions
            : rawCaptionStyle?.captionMode === 'off' ||
                rawAnimation?.captionMode === 'off' ||
                obj.captionMode === 'off' ||
                rawAnimation?.hideCaptions === true ||
                rawAnimation?.hide_captions === true
              ? true
              : typeof obj.hideCaption === 'boolean'
                ? obj.hideCaption
                : typeof obj.hide_caption === 'boolean'
                  ? obj.hide_caption
                  : typeof obj.hideCaptions === 'boolean'
                    ? obj.hideCaptions
                    : typeof obj.hide_captions === 'boolean'
                      ? obj.hide_captions
                      : undefined;
  const rawPillDesignCandidate = String(
    rawCaptionStyle?.pillDesign ??
      rawCaptionStyle?.variant ??
      rawCaptionStyle?.pillStyle ??
      rawStyle.captionPillStyle ??
      obj.captionPillStyle ??
      '',
  )
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const parsedRootPillDesign: 'glass_cinema' | 'solid_dark' | 'outline_gold' | 'minimal_text' | undefined =
    rawPillDesignCandidate === 'glass_cinema'
      ? 'glass_cinema'
      : rawPillDesignCandidate === 'solid_dark' || rawPillDesignCandidate === 'minimal_dark'
        ? 'solid_dark'
        : rawPillDesignCandidate === 'outline_gold' || rawPillDesignCandidate === 'gold_outline'
          ? 'outline_gold'
          : rawPillDesignCandidate === 'minimal_text' ||
              rawPillDesignCandidate === 'no_box' ||
              rawPillDesignCandidate === 'text_only'
            ? 'minimal_text'
            : undefined;
  const rawRootScale = rawCaptionStyle?.scale ?? rawCaptionStyle?.sizeScale ?? rawCaptionStyle?.fontScale;
  const parsedRootCaptionScale: number | undefined =
    typeof rawRootScale === 'number' && Number.isFinite(rawRootScale)
      ? Number(Math.max(0.75, Math.min(1.35, rawRootScale)).toFixed(2))
      : undefined;
  const rawRootPos = String(rawCaptionStyle?.position ?? rawCaptionStyle?.placement ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const parsedRootCaptionPosition: 'bottom' | 'lower_third' | 'top_safe' | undefined =
    rawRootPos === 'bottom' || rawRootPos === 'lower_third' || rawRootPos === 'top_safe'
      ? rawRootPos
      : undefined;
  const rawRootYPercent = rawCaptionStyle?.yPercent ?? rawCaptionStyle?.y_percent;
  const parsedRootYPercent: number | undefined =
    typeof rawRootYPercent === 'number' && Number.isFinite(rawRootYPercent)
      ? Number(Math.max(10, Math.min(92, rawRootYPercent)).toFixed(1))
      : undefined;
  const rawRootYOffsetPct = rawCaptionStyle?.yOffsetPercent ?? rawCaptionStyle?.y_offset_percent;
  const parsedRootYOffsetPercent: number | undefined =
    typeof rawRootYOffsetPct === 'number' && Number.isFinite(rawRootYOffsetPct)
      ? Number(Math.max(-12, Math.min(12, rawRootYOffsetPct)).toFixed(1))
      : undefined;
  const rawRootCaptionY = rawCaptionStyle?.captionY ?? rawCaptionStyle?.caption_y;
  const parsedRootCaptionY: number | undefined =
    typeof rawRootCaptionY === 'number' && Number.isFinite(rawRootCaptionY)
      ? Number(Math.max(0.10, Math.min(0.94, rawRootCaptionY)).toFixed(3))
      : parsedRootYPercent !== undefined
        ? Number((parsedRootYPercent / 100).toFixed(3))
        : undefined;
  const parsedRootCaptionVariant: BlueprintCaptionVariant | undefined = normalizeBlueprintCaptionVariant(
    rawCaptionStyle?.captionVariant ?? rawCaptionStyle?.caption_variant,
  );

  // Sanitize optional animation / card / motion directives block (preserving explicit 'auto' / empty arrays for clean replacement on re-upload!)
  let parsedAnimation: StyleAnimationConfigBlock | undefined;
  if (rawAnimation) {
    const defaultLayout = sanitizeDirectiveLayout(rawAnimation.defaultLayout) || 'auto';
    const defaultMotionDirection = sanitizeMotionDirection(rawAnimation.defaultMotionDirection) || 'auto';
    const captionMode =
      rawAnimation.captionMode === 'standard_short' ||
      rawAnimation.captionMode === 'rich_phrases' ||
      rawAnimation.captionMode === 'off'
        ? rawAnimation.captionMode
        : undefined;
    const rawSceneDirs = Array.isArray(rawAnimation.sceneDirectives)
      ? rawAnimation.sceneDirectives
      : Array.isArray(rawAnimation.sceneOverrides)
        ? rawAnimation.sceneOverrides
        : null;
    const cleanSceneDirectives: StyleAnimationSceneDirectiveEntry[] = [];
    if (rawSceneDirs) {
      for (const entry of rawSceneDirs) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const idx =
          typeof rec.sceneIndex === 'number' && Number.isInteger(rec.sceneIndex) && rec.sceneIndex >= 0
            ? rec.sceneIndex
            : -1;
        const dir = sanitizeCustomDirectiveObject(rec.directive ?? rec);
        if (idx >= 0 && dir) {
          cleanSceneDirectives.push({ sceneIndex: idx, directive: dir });
        }
      }
    }
    parsedAnimation = {
      defaultLayout,
      defaultMotionDirection,
      ...(captionMode ? { captionMode } : {}),
      sceneDirectives: cleanSceneDirectives,
    };
  }

  const sanitizeBlueprintSceneType = (raw: unknown): BlueprintSceneType => {
    if (typeof raw !== 'string') return 'cartoon_story';
    const norm = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (
      norm === 'cartoon_story' ||
      norm.includes('cartoon') ||
      norm.includes('story') ||
      norm.includes('character') ||
      norm.includes('dialog') ||
      norm.includes('narrat') ||
      norm.includes('intro') ||
      norm.includes('hook') ||
      norm.includes('outro') ||
      norm === '2d_scene'
    ) {
      return 'cartoon_story';
    }
    if (
      norm === 'comparison_card' ||
      norm.includes('compar') ||
      norm.includes('split') ||
      norm.includes('vs') ||
      norm.includes('myth') ||
      norm.includes('pros_cons') ||
      norm.includes('before_after')
    ) {
      return 'comparison_card';
    }
    if (
      norm === 'checklist' ||
      norm.includes('check') ||
      norm.includes('bullet') ||
      norm.includes('list') ||
      norm.includes('step') ||
      norm.includes('point') ||
      norm.includes('tip') ||
      norm.includes('rule') ||
      norm.includes('summary') ||
      norm.includes('takeaway')
    ) {
      return 'checklist';
    }
    if (
      norm === 'diagram' ||
      norm.includes('diag') ||
      norm.includes('flow') ||
      norm.includes('chart') ||
      norm.includes('explainer') ||
      norm.includes('timeline') ||
      norm.includes('process') ||
      norm.includes('funnel')
    ) {
      return 'diagram';
    }
    if (
      norm === 'vedic_frame' ||
      norm.includes('vedic') ||
      norm.includes('kundali') ||
      norm.includes('kundli') ||
      norm.includes('temple') ||
      norm.includes('astro') ||
      norm.includes('jyotish') ||
      norm.includes('spiritual')
    ) {
      return 'vedic_frame';
    }
    if (norm === 'custom') {
      return 'custom';
    }
    if (norm === 'custom_frame' || norm.includes('custom') || norm.includes('card') || norm.includes('frame')) {
      return 'custom_frame';
    }
    return 'cartoon_story';
  };

  const CUSTOM_PLACE_BG_PATTERN =
    /(playground|stadium|sports_ground|cricket|football|soccer|basketball|pitch|field|mall|shopping|plaza|supermarket|gym|fitness|workout|game_parlor|parlor|arcade|gaming|esports|bowling|market|bazaar|shop|store|grocery|police|thana|jail|hospital|clinic|doctor|emergency|icu|pharmacy|railway|train_station|station|metro|platform|airport|bus_stand|court|courtroom|judge|village|gram|street|road|highway|traffic|city_street|downtown|fantasy|kingdom|castle|palace|dragon|magical|enchanted|space_station|spaceship|mars|moon_base|cafe|coffee_shop|restaurant|kitchen|bakery|hotel|dhaba|मैदान|स्टेडियम|मॉल|जिम|पार्लर|गेम|बाज़ार|बाजार|दुकान|पुलिस|थाना|अस्पताल|स्टेशन|रेलवे|अदालत|कोर्ट|गांव|गाँव|सड़क|शहर|महल|रसोई|कैफे|होटल)/i;

  const sanitizeBlueprintBackground = (raw: unknown): BlueprintBackgroundId => {
    if (typeof raw !== 'string') return 'minimal_studio';
    const trimmed = raw.trim();
    const norm = trimmed.toLowerCase().replace(/[\s-]+/g, '_');
    if (
      norm === 'blank_canvas' ||
      norm === 'white_screen' ||
      norm === 'whitescreen' ||
      norm === 'blank' ||
      norm === 'whiteboard' ||
      norm === 'solid_canvas' ||
      norm === 'clean_canvas'
    ) {
      return 'blank_canvas';
    }
    if (
      norm === 'custom' ||
      norm === 'custom_bg' ||
      norm === 'custom_background' ||
      norm === 'custom_scene'
    ) {
      return 'custom';
    }
    if (
      norm === 'temple' ||
      norm.includes('shrine') ||
      norm.includes('mandir') ||
      norm.includes('sanctum') ||
      norm.includes('ashram') ||
      norm.includes('gurukul') ||
      norm.includes('vedic') ||
      norm.includes('altar') ||
      norm.includes('pooja') ||
      norm.includes('meditation_hall')
    ) {
      return 'temple';
    }
    if (
      norm === 'study_room' ||
      norm.includes('study') ||
      norm.includes('library') ||
      norm.includes('desk') ||
      norm.includes('bookshelf') ||
      norm.includes('reading') ||
      norm.includes('workspace')
    ) {
      return 'study_room';
    }
    if (
      norm === 'modern_office' ||
      norm.includes('modern_off') ||
      norm.includes('glass_office') ||
      norm.includes('startup') ||
      norm.includes('cowork') ||
      norm.includes('agency')
    ) {
      return 'modern_office';
    }
    if (
      norm === 'office' ||
      norm.includes('boardroom') ||
      norm.includes('corporate') ||
      norm.includes('conference') ||
      norm.includes('meeting') ||
      norm.includes('finance') ||
      norm.includes('skyline')
    ) {
      return 'office';
    }
    if (
      norm === 'classroom' ||
      norm.includes('class') ||
      norm.includes('school') ||
      norm.includes('board') ||
      norm.includes('lecture') ||
      norm.includes('university') ||
      norm.includes('college') ||
      norm.includes('academy')
    ) {
      return 'classroom';
    }
    if (
      norm === 'tech_lab' ||
      norm.includes('lab') ||
      norm.includes('cyber') ||
      norm.includes('server') ||
      norm.includes('futurist') ||
      norm.includes('matrix') ||
      norm.includes('coding') ||
      norm.includes('neon') ||
      norm.includes('digital') ||
      norm.includes('circuit')
    ) {
      return 'tech_lab';
    }
    if (CUSTOM_PLACE_BG_PATTERN.test(trimmed) || CUSTOM_PLACE_BG_PATTERN.test(norm)) {
      return 'custom';
    }
    if (
      norm === 'cosmos' ||
      norm.includes('space') ||
      norm.includes('star') ||
      norm.includes('galaxy') ||
      norm.includes('night') ||
      norm.includes('universe') ||
      norm.includes('nebula') ||
      norm.includes('celestial') ||
      norm.includes('zodiac') ||
      norm.includes('constellation')
    ) {
      return 'cosmos';
    }
    if (
      norm === 'minimal_studio' ||
      norm.includes('studio') ||
      norm.includes('minimal') ||
      norm.includes('clean') ||
      norm.includes('stage') ||
      norm.includes('podcast') ||
      norm.includes('backdrop') ||
      norm.includes('plain')
    ) {
      return 'minimal_studio';
    }
    if (
      norm === 'nature_garden' ||
      norm.includes('garden') ||
      norm.includes('park') ||
      norm.includes('botanical') ||
      norm.includes('meadow') ||
      norm.includes('courtyard') ||
      norm.includes('orchard') ||
      norm.includes('terrace')
    ) {
      return 'nature_garden';
    }
    if (
      norm === 'nature_hills' ||
      norm.includes('hill') ||
      norm.includes('nature') ||
      norm.includes('forest') ||
      norm.includes('valley') ||
      norm.includes('river') ||
      norm.includes('outdoor') ||
      norm.includes('trail')
    ) {
      return 'nature_hills';
    }
    if (
      norm === 'sunrise_peak' ||
      norm.includes('peak') ||
      norm.includes('summit') ||
      norm.includes('mountain') ||
      norm.includes('sunrise') ||
      norm.includes('sunset') ||
      norm.includes('dawn') ||
      norm.includes('horizon') ||
      norm.includes('himalaya')
    ) {
      return 'sunrise_peak';
    }
    if (
      norm === 'home_living' ||
      norm.includes('living') ||
      norm.includes('home') ||
      norm.includes('cozy') ||
      norm.includes('room') ||
      norm.includes('lounge') ||
      norm.includes('indoor')
    ) {
      return 'home_living';
    }
    if (
      norm === 'abstract_glow' ||
      norm.includes('abstract') ||
      norm.includes('glow') ||
      norm.includes('gradient') ||
      norm.includes('aura') ||
      norm.includes('bokeh') ||
      norm.includes('spotlight')
    ) {
      return 'abstract_glow';
    }
    // Any descriptive non-preset place name routes to dynamic custom environment
    if (norm.length >= 3 && !norm.includes('default') && !norm.includes('auto')) {
      return 'custom';
    }
    return 'minimal_studio';
  };

  const sanitizeSkinTone = (raw: unknown): string | undefined => {
    if (typeof raw !== 'string') return undefined;
    const rawTrimmed = raw.trim();
    if (!rawTrimmed) return undefined;
    const trimmed = rawTrimmed.toLowerCase();
    const validPresets: BlueprintSkinTonePreset[] = ['fair', 'wheatish', 'medium', 'tan', 'dark'];
    if (validPresets.includes(trimmed as BlueprintSkinTonePreset)) {
      return trimmed;
    }
    const universal = sanitizeBlueprintColorValue(rawTrimmed, false);
    if (universal) return universal;
    const hex = sanitizeHexColor(raw, '');
    return hex || undefined;
  };

  const sanitizeCharacterAppearance = (raw: unknown): BlueprintCharacterAppearance | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const rec = raw as Record<string, unknown>;
    const out: BlueprintCharacterAppearance = {};

    const gender = String(rec.gender ?? '').trim().toLowerCase();
    if (gender === 'male' || gender === 'female' || gender === 'neutral') out.gender = gender;

    const ageGroup = String(rec.ageGroup ?? '').trim().toLowerCase();
    if (ageGroup === 'child' || ageGroup === 'teen' || ageGroup === 'youth' || ageGroup === 'adult' || ageGroup === 'elder') {
      out.ageGroup = ageGroup;
    }

    const validBuilds: BlueprintBodyBuild[] = ['slim', 'average', 'athletic', 'heavy', 'muscular', 'slender', 'child'];
    const rawBuild = String(rec.build ?? rec.bodyBuild ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (validBuilds.includes(rawBuild as BlueprintBodyBuild)) {
      out.build = rawBuild as BlueprintBodyBuild;
      if (rawBuild === 'muscular') {
        out.bodyBuild = 'athletic';
      } else if (rawBuild === 'slender') {
        out.bodyBuild = 'slim';
      } else if (rawBuild === 'child') {
        out.bodyBuild = 'slim';
        if (!out.ageGroup) out.ageGroup = 'child';
      } else {
        out.bodyBuild = rawBuild as BlueprintBodyBuild;
      }
    }

    const skinTone = sanitizeSkinTone(rec.skinTone);
    if (skinTone) out.skinTone = skinTone;

    const validHair: BlueprintHairStyle[] = [
      'short',
      'medium',
      'spiky',
      'long',
      'bun',
      'ponytail',
      'two_braids',
      'pigtails',
      'curly',
      'bald',
      'turban',
      'traditional_shikha',
      'flowing',
      'braided',
    ];
    const rawHair = String(rec.hairStyle ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (rawHair === 'pigtails' || rawHair === 'two_braids' || rawHair.includes('pigtail') || rawHair.includes('twin_tail')) {
      out.hairStyle = 'two_braids';
    } else if (validHair.includes(rawHair as BlueprintHairStyle)) {
      out.hairStyle = rawHair as BlueprintHairStyle;
    } else if (rawHair.includes('shikha') || rawHair.includes('topknot') || rawHair.includes('choti') || rawHair.includes('tuft')) {
      out.hairStyle = 'traditional_shikha';
    } else if (rawHair.includes('turban') || rawHair.includes('pagdi')) {
      out.hairStyle = 'turban';
    } else if (rawHair.includes('pony')) {
      out.hairStyle = 'ponytail';
    } else if (rawHair.includes('braid')) {
      out.hairStyle = 'two_braids';
    } else if (rawHair.includes('curl') || rawHair.includes('wavy')) {
      out.hairStyle = 'curly';
    } else if (rawHair.includes('spik') || rawHair.includes('messy')) {
      out.hairStyle = 'spiky';
    } else if (rawHair.includes('bald') || rawHair.includes('shaved')) {
      out.hairStyle = 'bald';
    } else if (rawHair.includes('bun') || rawHair.includes('knot')) {
      out.hairStyle = 'bun';
    } else if (rawHair.includes('medium') || rawHair.includes('shoulder')) {
      out.hairStyle = 'medium';
    } else if (rawHair.includes('long') || rawHair.includes('flowing')) {
      out.hairStyle = rawHair === 'flowing' ? 'flowing' : 'long';
    } else if (rawHair.includes('short') || rawHair.includes('neat') || rawHair.includes('combed')) {
      out.hairStyle = 'short';
    } else if (rawHair) {
      out.hairStyle = rawHair.slice(0, 32);
    }

    const sanitizedHairColor = sanitizeBlueprintColorValue(rec.hairColor, false);
    if (sanitizedHairColor) {
      out.hairColor = sanitizedHairColor;
    }

    const validOutfits: BlueprintOutfitType[] = [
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
      'royal_armor',
      'draped_silk',
      'sage_robe',
    ];
    const rawOutfit = String(rec.outfitStyle ?? rec.outfitType ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (rawOutfit) {
      out.outfitStyle = rawOutfit.slice(0, 40);
    }
    if (validOutfits.includes(rawOutfit as BlueprintOutfitType)) {
      if (rawOutfit === 'royal_armor') {
        out.outfitType = 'armor_fantasy';
      } else if (rawOutfit === 'draped_silk') {
        out.outfitType = 'saree';
      } else if (rawOutfit === 'sage_robe') {
        out.outfitType = 'robe';
      } else {
        out.outfitType = rawOutfit as BlueprintOutfitType;
      }
    } else if (rawOutfit.includes('police') || rawOutfit.includes('cop') || rawOutfit.includes('inspector')) {
      out.outfitType = 'police_uniform';
    } else if (rawOutfit.includes('doctor')) {
      out.outfitType = 'doctor_coat';
    } else if (rawOutfit.includes('jersey') || rawOutfit.includes('sport') || rawOutfit.includes('athletic')) {
      out.outfitType = 'sports_jersey';
    } else if (rawOutfit.includes('apron') || rawOutfit.includes('shopkeeper') || rawOutfit.includes('chef')) {
      out.outfitType = 'apron_shopkeeper';
    } else if (rawOutfit.includes('school')) {
      out.outfitType = 'school_uniform';
    } else if (rawOutfit.includes('armor') || rawOutfit.includes('knight') || rawOutfit.includes('warrior') || rawOutfit.includes('royal')) {
      out.outfitType = 'armor_fantasy';
    } else if (rawOutfit.includes('salwar') || rawOutfit.includes('kameez')) {
      out.outfitType = 'salwar_suit';
    } else if (rawOutfit.includes('kurta_pajama') || rawOutfit.includes('pajama')) {
      out.outfitType = 'kurta_pajama';
    } else if (rawOutfit.includes('kurta') || rawOutfit.includes('dhoti') || rawOutfit.includes('traditional') || rawOutfit.includes('ethnic')) {
      out.outfitType = 'kurta';
    } else if (rawOutfit.includes('formal_suit') || rawOutfit.includes('suit') || rawOutfit.includes('blazer') || rawOutfit.includes('formal') || rawOutfit.includes('tux')) {
      out.outfitType = 'formal_suit';
    } else if (rawOutfit.includes('hood') || rawOutfit.includes('sweatshirt')) {
      out.outfitType = 'hoodie';
    } else if (rawOutfit.includes('saree') || rawOutfit.includes('sari') || rawOutfit.includes('lehenga') || rawOutfit.includes('silk') || rawOutfit.includes('draped')) {
      out.outfitType = 'saree';
    } else if (rawOutfit.includes('lab') || rawOutfit.includes('coat')) {
      out.outfitType = 'lab_coat';
    } else if (rawOutfit.includes('robe') || rawOutfit.includes('cloak') || rawOutfit.includes('monk') || rawOutfit.includes('sage')) {
      out.outfitType = 'robe';
    } else if (rawOutfit.includes('tshirt') || rawOutfit.includes('tee') || rawOutfit.includes('shirt') || rawOutfit.includes('casual') || rawOutfit.includes('polo')) {
      out.outfitType = 'casual_tshirt';
    }

    const sanitizedPrimaryColor = sanitizeBlueprintColorValue(rec.primaryColor, false);
    const sanitizedTopColor = sanitizeBlueprintColorValue(rec.topColor, false) ?? sanitizedPrimaryColor;
    if (sanitizedPrimaryColor) out.primaryColor = sanitizedPrimaryColor;
    if (sanitizedTopColor) out.topColor = sanitizedTopColor;
    const sanitizedBottomColor = sanitizeBlueprintColorValue(rec.bottomColor, false);
    if (sanitizedBottomColor) out.bottomColor = sanitizedBottomColor;
    const sanitizedAccentColor = sanitizeBlueprintColorValue(rec.accentColor, false);
    if (sanitizedAccentColor) out.accentColor = sanitizedAccentColor;
    const sanitizedAuraColor = sanitizeBlueprintColorValue(rec.auraColor ?? rec.aura_color, false);
    if (sanitizedAuraColor) out.auraColor = sanitizedAuraColor;
    const sanitizedShoeColor = sanitizeBlueprintColorValue(rec.shoeColor ?? rec.shoe_color, false);
    if (sanitizedShoeColor) out.shoeColor = sanitizedShoeColor;

    const validHeadgear: BlueprintHeadgearType[] = ['none', 'police_cap', 'helmet', 'turban', 'crown', 'cap', 'headband', 'hood'];
    const rawHeadgear = String(rec.headgear ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (validHeadgear.includes(rawHeadgear as BlueprintHeadgearType)) {
      out.headgear = rawHeadgear as BlueprintHeadgearType;
    } else if (rawHeadgear.includes('mukut') || rawHeadgear.includes('tiara') || rawHeadgear.includes('diadem')) {
      out.headgear = 'crown';
    } else if (rawHeadgear.includes('pagdi') || rawHeadgear.includes('safa')) {
      out.headgear = 'turban';
    } else if (rawHeadgear.includes('hood') || rawHeadgear.includes('cowl')) {
      out.headgear = 'hood';
    } else if (rawHeadgear) {
      out.headgear = rawHeadgear.slice(0, 32);
    }

    const validEyewear: BlueprintEyewearType[] = ['none', 'glasses', 'sunglasses'];
    const rawEyewear = String(rec.eyewear ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (validEyewear.includes(rawEyewear as BlueprintEyewearType)) {
      out.eyewear = rawEyewear as BlueprintEyewearType;
    }

    const validHeldProps: BlueprintHeldPropType[] = [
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
    const rawHeldProp = String(rec.heldProp ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (validHeldProps.includes(rawHeldProp as BlueprintHeldPropType)) {
      out.heldProp = rawHeldProp as BlueprintHeldPropType;
    } else if (rawHeldProp === 'talwar' || rawHeldProp === 'blade' || rawHeldProp === 'katana') {
      out.heldProp = 'sword';
    } else if (rawHeldProp === 'trident' || rawHeldProp === 'trishula') {
      out.heldProp = 'trishul';
    } else if (rawHeldProp === 'dhanush' || rawHeldProp === 'bow_and_arrow') {
      out.heldProp = 'bow';
    } else if (rawHeldProp === 'dhal' || rawHeldProp === 'buckler') {
      out.heldProp = 'shield';
    } else if (rawHeldProp === 'lamp' || rawHeldProp === 'deepak' || rawHeldProp === 'oil_lamp') {
      out.heldProp = 'diya';
    } else if (rawHeldProp === 'kamal' || rawHeldProp === 'flower') {
      out.heldProp = 'lotus';
    } else if (rawHeldProp === 'magic_wand' || rawHeldProp === 'scepter') {
      out.heldProp = 'wand';
    }

    const validAccessories: BlueprintAccessoryType[] = [
      'none',
      'glasses',
      'tilak',
      'headphones',
      'hat',
      'scarf',
      'tie',
    ];
    const rawAcc = String(rec.accessory ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (validAccessories.includes(rawAcc as BlueprintAccessoryType)) {
      out.accessory = rawAcc as BlueprintAccessoryType;
    } else if (rawAcc.includes('tilak') || rawAcc.includes('chandan') || rawAcc.includes('tika') || rawAcc.includes('bindi') || rawAcc.includes('tripundra')) {
      out.accessory = 'tilak';
    } else if (rawAcc.includes('glass') || rawAcc.includes('spec') || rawAcc.includes('eyewear') || rawAcc.includes('shade')) {
      out.accessory = 'glasses';
    } else if (rawAcc.includes('headphone') || rawAcc.includes('earphone') || rawAcc.includes('headset')) {
      out.accessory = 'headphones';
    } else if (rawAcc.includes('hat') || rawAcc.includes('cap') || rawAcc.includes('beanie')) {
      out.accessory = 'hat';
    } else if (rawAcc.includes('scarf') || rawAcc.includes('shawl') || rawAcc.includes('stole') || rawAcc.includes('uttariya')) {
      out.accessory = 'scarf';
    } else if (rawAcc.includes('tie') || rawAcc.includes('bowtie')) {
      out.accessory = 'tie';
    }

    const validBeards: BlueprintBeardStyle[] = ['none', 'stubble', 'full_beard', 'full', 'royal', 'goatee', 'mustache'];
    const rawBeard = String(rec.beardStyle ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (validBeards.includes(rawBeard as BlueprintBeardStyle)) {
      out.beardStyle = rawBeard as BlueprintBeardStyle;
    } else if (rawBeard === 'clean' || rawBeard.includes('clean_shav') || rawBeard.includes('shaved') || rawBeard.includes('no_beard')) {
      out.beardStyle = 'none';
    } else if (rawBeard.includes('stubble') || rawBeard.includes('trimmed') || rawBeard.includes('light')) {
      out.beardStyle = 'stubble';
    } else if (rawBeard.includes('goatee')) {
      out.beardStyle = 'goatee';
    } else if (rawBeard.includes('royal')) {
      out.beardStyle = 'royal';
    } else if (rawBeard.includes('mustache') || rawBeard.includes('moustache')) {
      out.beardStyle = 'mustache';
    } else if (rawBeard.includes('beard')) {
      out.beardStyle = 'full_beard';
    } else if (rawBeard) {
      out.beardStyle = rawBeard.slice(0, 32);
    }

    const sanitizedEyeColor = sanitizeBlueprintColorValue(rec.eyeColor, false);
    if (sanitizedEyeColor) {
      out.eyeColor = sanitizedEyeColor;
    }

    return Object.keys(out).length > 0 ? out : undefined;
  };

  const formatInlineSizeMb = (chars: number): string =>
    `${(chars / (1024 * 1024)).toFixed(2)} MB`;

  const sanitizeCustomShapes = (
    raw: unknown,
    mode: 'entity' | 'background' | 'layer' = 'entity',
    contextLabel?: string,
  ): BlueprintCustomShape[] | undefined =>
    sanitizeBlueprintCustomShapes(raw, mode, 0, warnings, contextLabel);

  const sanitizeSpriteUrl = (
    raw: unknown,
    assetLabel = 'spriteUrl',
  ): string | undefined => {
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (trimmed.length > BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes) {
      const limitMb = Math.round(BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes / (1024 * 1024));
      warnings.push(
        `Inline media "${assetLabel}" (${formatInlineSizeMb(trimmed.length)}) exceeds ${limitMb} MB inline limit and was skipped — compress image under ${limitMb} MB or use an HTTPS URL.`,
      );
      return undefined;
    }
    if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml)(;base64)?,/i.test(trimmed)) return trimmed;
    if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
    if (/^blob:[^\s"'<>]+$/i.test(trimmed)) return trimmed;
    if (/^idb:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
    return undefined;
  };

  const sanitizeMultiViewShapes = (rawViews: unknown): BlueprintMultiViewShapes | undefined => {
    if (!rawViews || typeof rawViews !== 'object' || Array.isArray(rawViews)) return undefined;
    const vRec = rawViews as Record<string, unknown>;
    const front = sanitizeCustomShapes(vRec.front, 'entity', 'views.front');
    const side = sanitizeCustomShapes(vRec.side, 'entity', 'views.side');
    const back = sanitizeCustomShapes(vRec.back, 'entity', 'views.back');
    if (!front?.length && !side?.length && !back?.length) return undefined;
    return {
      ...(front?.length ? { front } : {}),
      ...(side?.length ? { side } : {}),
      ...(back?.length ? { back } : {}),
    };
  };

  const sanitizePartKeyframes = (rawKfs: unknown): BlueprintPartKeyframe[] | undefined => {
    if (!Array.isArray(rawKfs) || rawKfs.length === 0) return undefined;
    const validKfEasings: BlueprintMotionEasing[] = [
      'linear', 'ease_in', 'ease_out', 'ease_in_out', 'bounce', 'ease_out_cubic', 'ease_in_out_cubic', 'ease_out_back', 'spring_soft', 'snappy_expo',
    ];
    const out: BlueprintPartKeyframe[] = [];
    for (const item of rawKfs.slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxPartKeyframes)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const kRec = item as Record<string, unknown>;
      const rawRole = String(kRec.partRole ?? kRec.part_role ?? '')
        .trim()
        .replace(/([a-z])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      if (!rawRole) continue;
      const rawT = typeof kRec.t === 'number' && Number.isFinite(kRec.t) ? kRec.t : 0;
      const normT = Number(Math.max(0, Math.min(1, rawT > 1 && rawT <= 100 ? rawT / 100 : rawT)).toFixed(4));
      const easeRaw = String(kRec.easing ?? '')
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const easeNorm =
        easeRaw === 'spring'
          ? 'spring_soft'
          : easeRaw === 'bounce_out'
            ? 'bounce'
            : easeRaw === 'snappy_overshoot'
              ? 'snappy_expo'
              : easeRaw;
      const easing = validKfEasings.includes(easeNorm as BlueprintMotionEasing)
        ? (easeNorm as BlueprintMotionEasing)
        : undefined;
      out.push({
        t: normT,
        partRole: rawRole,
        ...(typeof kRec.rotationDeg === 'number' && Number.isFinite(kRec.rotationDeg)
          ? { rotationDeg: Number(Math.max(-360, Math.min(360, kRec.rotationDeg)).toFixed(2)) }
          : {}),
        ...(typeof kRec.x === 'number' && Number.isFinite(kRec.x)
          ? { x: Number(Math.max(-240, Math.min(240, kRec.x)).toFixed(2)) }
          : {}),
        ...(typeof kRec.y === 'number' && Number.isFinite(kRec.y)
          ? { y: Number(Math.max(-240, Math.min(240, kRec.y)).toFixed(2)) }
          : {}),
        ...(typeof kRec.scale === 'number' && Number.isFinite(kRec.scale)
          ? { scale: Number(Math.max(0.05, Math.min(4.0, kRec.scale)).toFixed(3)) }
          : {}),
        ...(typeof kRec.scaleX === 'number' && Number.isFinite(kRec.scaleX)
          ? { scaleX: Number(Math.max(-4.0, Math.min(4.0, kRec.scaleX)).toFixed(3)) }
          : {}),
        ...(typeof kRec.scaleY === 'number' && Number.isFinite(kRec.scaleY)
          ? { scaleY: Number(Math.max(-4.0, Math.min(4.0, kRec.scaleY)).toFixed(3)) }
          : {}),
        ...(typeof kRec.pivotX === 'number' && Number.isFinite(kRec.pivotX)
          ? { pivotX: Number(Math.max(-240, Math.min(240, kRec.pivotX)).toFixed(2)) }
          : {}),
        ...(typeof kRec.pivotY === 'number' && Number.isFinite(kRec.pivotY)
          ? { pivotY: Number(Math.max(-240, Math.min(240, kRec.pivotY)).toFixed(2)) }
          : {}),
        ...(typeof kRec.opacity === 'number' && Number.isFinite(kRec.opacity)
          ? { opacity: Number(Math.max(0, Math.min(1, kRec.opacity)).toFixed(3)) }
          : {}),
        ...(easing ? { easing } : {}),
      });
    }
    return out.length > 0 ? out : undefined;
  };

  const sanitizeBlueprintCharacterStyle = (raw: string): BlueprintCharacterStyle => {
    const norm = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
    // Preserve "custom" so characters with customShapes/spriteUrl draw cleanly without a generic body underneath
    if (norm === 'custom' || norm === 'custom_character' || norm === 'custom_style') {
      return 'custom';
    }
    if (norm.includes('stick')) return 'stickman';
    if (norm.includes('chibi') || norm.includes('cute') || norm.includes('kawaii')) return 'chibi';
    if (norm.includes('anime') || norm.includes('manga')) return 'anime';
    if (norm.includes('corporate') || norm.includes('flat') || norm.includes('minimal_vector')) {
      return 'corporate_flat';
    }
    if (norm.includes('sketch') || norm.includes('doodle') || norm.includes('whiteboard') || norm.includes('chalk')) {
      return 'sketch_doodle';
    }
    if (norm.includes('cartoon') || norm.includes('comic')) return 'cartoon';
    return 'illustrated';
  };

  const sanitizeBlueprintCharacter = (rawChar: unknown, charIdx: number): BlueprintCharacterSpec | null => {
    if (!rawChar) return null;
    if (typeof rawChar === 'string' && rawChar.trim()) {
      const lowered = rawChar.trim().toLowerCase();
      const role: BlueprintCharacterRole =
        lowered.includes('sage') || lowered.includes('guru') || lowered.includes('pandit')
          ? 'sage'
          : lowered.includes('founder') || lowered.includes('business')
            ? 'founder'
            : lowered.includes('seeker') || lowered.includes('travel')
              ? 'seeker'
              : lowered.includes('student') || lowered.includes('boy') || lowered.includes('girl')
                ? 'student'
                : lowered.includes('narrator')
                  ? 'narrator'
                  : 'educator';
      return {
        role,
        style: sanitizeBlueprintCharacterStyle(lowered),
        pose: 'standing',
        expression: 'happy',
        action: 'speaking',
        position: charIdx === 0 ? 'center' : charIdx === 1 ? 'right' : 'left',
      };
    }
    if (typeof rawChar !== 'object' || Array.isArray(rawChar)) return null;
    const rec = rawChar as Record<string, unknown>;

    const rawPresetNorm = String(rec.characterPreset ?? rec.character_preset ?? rec.preset ?? '')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const sanitizedCharacterPreset: BlueprintCharacterPreset | undefined = isValidCharacterPreset(rawPresetNorm)
      ? rawPresetNorm
      : undefined;
    const presetDefaults = sanitizedCharacterPreset
      ? CHARACTER_PRESET_SPECS[sanitizedCharacterPreset]
      : undefined;

    const hasAssetRef = Boolean(normalizeAssetRefKey(rec.assetRef) || normalizeAssetRefKey(rec.$ref));
    const hasExplicitRole = Boolean(rec.role ?? rec.type ?? rec.archetype ?? rec.rig);
    const hasExplicitStyle = Boolean(rec.style ?? rec.artStyle ?? rec.renderStyle ?? presetDefaults?.style);
    const hasExplicitPose = Boolean(rec.pose);
    const hasExplicitExpr = Boolean(rec.expression ?? rec.mood);
    const hasExplicitAction = Boolean(rec.action ?? rec.gesture);
    const hasExplicitPos = Boolean(rec.position);
    const hasExplicitScale = typeof rec.scale === 'number' && Number.isFinite(rec.scale);
    const rawRole = String(
      rec.role ?? rec.type ?? rec.archetype ?? rec.rig ?? presetDefaults?.role ?? 'educator',
    )
      .trim()
      .toLowerCase();
    let role: BlueprintCharacterRole = presetDefaults?.role || 'educator';
    if (sanitizedCharacterPreset === 'vedic_acharya') {
      role = 'sage';
    } else if (rawRole.includes('sage') || rawRole.includes('guru') || rawRole.includes('pandit') || rawRole.includes('acharya')) {
      role = 'sage';
    } else if (rawRole.includes('founder') || rawRole.includes('business') || rawRole.includes('exec')) {
      role = 'founder';
    } else if (rawRole.includes('seeker') || rawRole.includes('travel') || rawRole.includes('hero')) {
      role = 'seeker';
    } else if (rawRole.includes('student') || rawRole.includes('learner') || rawRole.includes('kid') || rawRole.includes('youth')) {
      role = 'student';
    } else if (rawRole.includes('narrator') || rawRole.includes('host')) {
      role = 'narrator';
    } else if (hasExplicitRole) {
      role = 'educator';
    }

    const rawStyle = String(
      rec.style ?? rec.artStyle ?? rec.renderStyle ?? presetDefaults?.style ?? 'illustrated',
    );
    const style: BlueprintCharacterStyle = sanitizeBlueprintCharacterStyle(rawStyle);

    const rawPose = String(rec.pose ?? 'standing').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const pose: BlueprintCharacterPose =
      rawPose.includes('medit') ||
      rawPose.includes('lotus') ||
      rawPose.includes('padmasana') ||
      rawPose.includes('yoga') ||
      rawPose.includes('zen') ||
      rawPose.includes('cross_leg') ||
      rawPose.includes('crossleg') ||
      rawPose.includes('dhyan')
        ? 'meditating'
        : rawPose.includes('seat') ||
            rawPose.includes('sit') ||
            rawPose.includes('chair') ||
            rawPose.includes('desk') ||
            rawPose.includes('stool') ||
            rawPose.includes('bench')
          ? 'seated'
          : rawPose.includes('back') || rawPose.includes('rear') || rawPose.includes('behind') || rawPose.includes('away')
            ? 'back_view'
            : rawPose.includes('side') || rawPose.includes('profile') || rawPose.includes('turned')
              ? 'side_profile'
              : rawPose.includes('dynam') ||
                  rawPose.includes('action') ||
                  rawPose.includes('lean') ||
                  rawPose.includes('energetic') ||
                  rawPose.includes('hero') ||
                  rawPose.includes('power')
                ? 'dynamic'
                : 'standing';

    const rawExpr = String(rec.expression ?? rec.mood ?? 'happy').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const expression: BlueprintCharacterExpression =
      rawExpr.includes('think') ||
      rawExpr.includes('curious') ||
      rawExpr.includes('wonder') ||
      rawExpr.includes('ponder') ||
      rawExpr.includes('question') ||
      rawExpr.includes('puzzl') ||
      rawExpr.includes('inquisit')
        ? 'thinking'
        : rawExpr.includes('surpris') ||
            rawExpr.includes('shock') ||
            rawExpr.includes('wow') ||
            rawExpr.includes('amaze') ||
            rawExpr.includes('astonish') ||
            rawExpr.includes('excit')
          ? 'surprised'
          : rawExpr.includes('confid') ||
              rawExpr.includes('smirk') ||
              rawExpr.includes('bold') ||
              rawExpr.includes('proud') ||
              rawExpr.includes('determin') ||
              rawExpr.includes('assured') ||
              rawExpr.includes('motivat') ||
              rawExpr.includes('inspir')
            ? 'confident'
            : rawExpr.includes('calm') ||
                rawExpr.includes('peace') ||
                rawExpr.includes('serene') ||
                rawExpr.includes('gentle') ||
                rawExpr.includes('wise') ||
                rawExpr.includes('dignif') ||
                rawExpr.includes('relax') ||
                rawExpr.includes('compassion') ||
                rawExpr.includes('composed') ||
                rawExpr.includes('mindful') ||
                rawExpr.includes('bliss')
              ? 'calm'
              : rawExpr.includes('serio') ||
                  rawExpr.includes('focus') ||
                  rawExpr.includes('warn') ||
                  rawExpr.includes('stern') ||
                  rawExpr.includes('intense') ||
                  rawExpr.includes('urgent') ||
                  rawExpr.includes('concern') ||
                  rawExpr.includes('worried') ||
                  rawExpr.includes('grave')
                ? 'serious'
                : rawExpr.includes('neutr') || rawExpr.includes('listen') || rawExpr.includes('attentive')
                  ? 'neutral'
                  : 'happy';

    const rawAction = String(rec.action ?? rec.gesture ?? 'speaking').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const action: BlueprintCharacterAction =
      rawAction === 'driving' ||
      rawAction.includes('driv') ||
      rawAction.includes('steer') ||
      rawAction.includes('riding') ||
      rawAction.includes('cycl')
        ? 'driving'
        : rawAction === 'throwing' ||
            rawAction.includes('throw') ||
            rawAction.includes('toss') ||
            rawAction.includes('pitch') ||
            rawAction.includes('bowl') ||
            rawAction.includes('shoot') ||
            rawAction.includes('kick')
          ? 'throwing'
          : rawAction === 'working_laptop' ||
              rawAction.includes('laptop') ||
              rawAction.includes('typing') ||
              rawAction.includes('coding') ||
              rawAction.includes('comput')
            ? 'working_laptop'
            : rawAction === 'reading' ||
                rawAction.includes('read') ||
                rawAction.includes('study_book') ||
                rawAction.includes('holding_book')
              ? 'reading'
              : rawAction === 'flying' ||
                  rawAction.includes('fly') ||
                  rawAction.includes('soar') ||
                  rawAction.includes('hover') ||
                  rawAction.includes('levitat')
                ? 'flying'
                : rawAction === 'action_pose' ||
                    rawAction.includes('action_pose') ||
                    rawAction.includes('hero_pose') ||
                    rawAction.includes('martial') ||
                    rawAction.includes('punch') ||
                    rawAction.includes('exercis') ||
                    rawAction.includes('workout') ||
                    rawAction.includes('lift')
                  ? 'action_pose'
                : rawAction.includes('walk') ||
                    rawAction.includes('run') ||
                    rawAction.includes('stroll') ||
                    rawAction.includes('march') ||
                    rawAction.includes('stride')
                  ? 'walking'
                  : rawAction.includes('point') ||
                      rawAction.includes('show') ||
                      rawAction.includes('indicat') ||
                      rawAction.includes('highlight') ||
                      rawAction.includes('direct') ||
                      rawAction.includes('refer')
                    ? 'pointing'
                    : rawAction.includes('think') ||
                        rawAction.includes('wonder') ||
                        rawAction.includes('ponder') ||
                        rawAction.includes('chin') ||
                        rawAction.includes('analy')
                      ? 'thinking'
                      : rawAction.includes('explain') ||
                          rawAction.includes('teach') ||
                          rawAction.includes('gestur') ||
                          rawAction.includes('present') ||
                          rawAction.includes('guid') ||
                          rawAction.includes('lectur') ||
                          rawAction.includes('demonstrat') ||
                          rawAction.includes('instruct') ||
                          rawAction.includes('coach') ||
                          rawAction.includes('mentor')
                        ? 'explaining'
                        : rawAction === 'namaste' ||
                            rawAction.includes('namaste') ||
                            rawAction.includes('anjali')
                          ? 'namaste'
                          : rawAction === 'spinning' ||
                              rawAction.includes('spin') ||
                              rawAction.includes('twirl') ||
                              rawAction.includes('pirouette')
                            ? 'spinning'
                            : rawAction === 'turning' ||
                                rawAction.includes('turn') ||
                                rawAction.includes('pivot')
                              ? 'turning'
                              : rawAction === 'jumping' ||
                                  rawAction.includes('jump') ||
                                  rawAction.includes('leap') ||
                                  rawAction.includes('hop')
                                ? 'jumping'
                              : rawAction.includes('medit') ||
                                  rawAction.includes('pray') ||
                                  rawAction.includes('bless') ||
                                  rawAction.includes('chant') ||
                                  rawAction.includes('mudra') ||
                                  rawAction.includes('bow')
                                ? 'meditating'
                              : rawAction.includes('wave') ||
                                  rawAction.includes('greet') ||
                                  rawAction.includes('hello') ||
                                  rawAction.includes('welcome') ||
                                  rawAction.includes('salut')
                                ? 'waving'
                                : rawAction.includes('celebr') ||
                                    rawAction.includes('cheer') ||
                                    rawAction.includes('win') ||
                                    rawAction.includes('applau') ||
                                    rawAction.includes('clap') ||
                                    rawAction.includes('victory') ||
                                    rawAction.includes('triumph') ||
                                    rawAction.includes('fist')
                                  ? 'celebrating'
                                  : rawAction === 'talking'
                                    ? 'talking'
                                    : rawAction.includes('idle') ||
                                        rawAction.includes('stand') ||
                                        rawAction.includes('wait') ||
                                        rawAction.includes('listen') ||
                                        rawAction.includes('still') ||
                                        rawAction.includes('rest')
                                      ? 'idle'
                                      : 'speaking';

    const rawPos = String(rec.position ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const position: BlueprintCharacterPosition =
      rawPos === 'left' || rawPos.includes('left')
        ? 'left'
        : rawPos === 'right' || rawPos.includes('right')
          ? 'right'
          : rawPos === 'center' || rawPos.includes('center') || rawPos.includes('middle')
            ? 'center'
            : charIdx === 0
              ? 'left'
              : charIdx === 1
                ? 'right'
                : 'center';

    const rawFacing = String(rec.facing ?? '').trim().toLowerCase();
    const facing: 'front' | 'left' | 'right' | 'back' | undefined =
      rawFacing === 'front' || rawFacing === 'left' || rawFacing === 'right' || rawFacing === 'back'
        ? rawFacing
        : undefined;
    const rawTurnDeg = rec.turnDeg ?? rec.turn_deg ?? rec.turnYaw ?? rec.turn_yaw ?? rec.yawDeg;
    const turnDeg =
      typeof rawTurnDeg === 'number' && Number.isFinite(rawTurnDeg)
        ? Number(Math.max(-360, Math.min(360, rawTurnDeg)).toFixed(2))
        : undefined;
    const rawTurnYaw = rec.turnYaw ?? rec.turn_yaw;
    const turnYaw =
      typeof rawTurnYaw === 'number' && Number.isFinite(rawTurnYaw)
        ? Number(Math.max(-360, Math.min(360, rawTurnYaw)).toFixed(2))
        : undefined;
    const rawTurnPitch = rec.turnPitch ?? rec.turn_pitch ?? rec.pitchDeg;
    const turnPitch =
      typeof rawTurnPitch === 'number' && Number.isFinite(rawTurnPitch)
        ? Number(Math.max(-45, Math.min(45, rawTurnPitch)).toFixed(2))
        : undefined;
    const scale =
      typeof rec.scale === 'number' && Number.isFinite(rec.scale)
        ? Number(Math.max(0.5, Math.min(2.2, rec.scale)).toFixed(2))
        : presetDefaults?.scale ?? 1.0;
    const sanitizeLayoutCoord = (val: unknown): number | undefined => {
      if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
      if (val < -2000 || val > 5000) return undefined;
      return Number(val.toFixed(4));
    };
    const sanitizeLayoutDim = (val: unknown): number | undefined => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0 || val > 5000) return undefined;
      return Number(val.toFixed(4));
    };
    const charX = sanitizeLayoutCoord(rec.x);
    const charY = sanitizeLayoutCoord(rec.y);
    const charWidth = sanitizeLayoutDim(rec.width);
    const charHeight = sanitizeLayoutDim(rec.height);
    const charFromX = sanitizeLayoutCoord(rec.fromX);
    const charFromY = sanitizeLayoutCoord(rec.fromY);
    const charToX = sanitizeLayoutCoord(rec.toX);
    const charToY = sanitizeLayoutCoord(rec.toY);
    const charRotationDeg =
      typeof rec.rotationDeg === 'number' && Number.isFinite(rec.rotationDeg)
        ? Number(Math.max(-360, Math.min(360, rec.rotationDeg)).toFixed(2))
        : undefined;
    const rawCharTravelEasing = String(rec.travelEasing ?? '')
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const validCharEasings: BlueprintMotionEasing[] = [
      'linear',
      'ease_in',
      'ease_out',
      'ease_in_out',
      'bounce',
      'ease_out_cubic',
      'ease_in_out_cubic',
      'ease_out_back',
      'spring_soft',
      'snappy_expo',
    ];
    const charTravelEasing: BlueprintMotionEasing | undefined = validCharEasings.includes(
      rawCharTravelEasing as BlueprintMotionEasing,
    )
      ? (rawCharTravelEasing as BlueprintMotionEasing)
      : undefined;
    const rawCharSpecies =
      typeof rec.species === 'string' && rec.species.trim()
        ? rec.species.trim().toLowerCase().slice(0, 32)
        : undefined;
    let charMotionPath: BlueprintCharacterSpec['motionPath'];
    if (rec.motionPath && typeof rec.motionPath === 'object' && !Array.isArray(rec.motionPath)) {
      const mpRec = rec.motionPath as Record<string, unknown>;
      const mpFromX = sanitizeLayoutCoord(mpRec.fromX);
      const mpToX = sanitizeLayoutCoord(mpRec.toX);
      const mpFromY = sanitizeLayoutCoord(mpRec.fromY);
      const mpToY = sanitizeLayoutCoord(mpRec.toY);
      const rawMpEasing = String(mpRec.easing ?? '')
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const mpEasing: BlueprintMotionEasing | undefined = validCharEasings.includes(
        rawMpEasing as BlueprintMotionEasing,
      )
        ? (rawMpEasing as BlueprintMotionEasing)
        : undefined;
      const mpPoints = Array.isArray(mpRec.points)
        ? mpRec.points
            .map((pt) => {
              if (!pt || typeof pt !== 'object' || Array.isArray(pt)) return null;
              const pObj = pt as Record<string, unknown>;
              const px = sanitizeLayoutCoord(pObj.x);
              const py = sanitizeLayoutCoord(pObj.y);
              return px !== undefined && py !== undefined ? { x: px, y: py } : null;
            })
            .filter((p): p is { x: number; y: number } => Boolean(p))
            .slice(0, 32)
        : undefined;
      if (
        mpFromX !== undefined ||
        mpToX !== undefined ||
        mpFromY !== undefined ||
        mpToY !== undefined ||
        (mpPoints && mpPoints.length >= 2)
      ) {
        charMotionPath = {
          ...(mpFromX !== undefined ? { fromX: mpFromX } : {}),
          ...(mpToX !== undefined ? { toX: mpToX } : {}),
          ...(mpFromY !== undefined ? { fromY: mpFromY } : {}),
          ...(mpToY !== undefined ? { toY: mpToY } : {}),
          ...(mpEasing ? { easing: mpEasing } : {}),
          ...(mpPoints && mpPoints.length >= 2 ? { points: mpPoints } : {}),
        };
      }
    }

    const topLevelAp = sanitizeCharacterAppearance(rec);
    const nestedAp = sanitizeCharacterAppearance(rec.appearance);
    const mergedAppearance: BlueprintCharacterAppearance | undefined =
      topLevelAp || nestedAp ? { ...(topLevelAp || {}), ...(nestedAp || {}) } : undefined;
    const charAssetLabel =
      (typeof rec.name === 'string' && rec.name.trim()) ||
      (typeof rec.label === 'string' && rec.label.trim()) ||
      (typeof rec.characterId === 'string' && rec.characterId.trim()) ||
      (typeof rec.id === 'string' && rec.id.trim()) ||
      `character #${charIdx + 1}`;
    const customShapes = sanitizeCustomShapes(rec.customShapes, 'entity', charAssetLabel);
    const spriteUrl = sanitizeSpriteUrl(rec.spriteUrl, `${charAssetLabel}.spriteUrl`);
    const spriteSheet = sanitizeBlueprintSpriteSheet(rec.spriteSheet, `${charAssetLabel}.spriteSheet`, warnings);
    const baseSpriteId =
      typeof rec.baseSpriteId === 'string' && rec.baseSpriteId.trim()
        ? rec.baseSpriteId.trim().slice(0, 80)
        : undefined;
    const libraryPosePackId =
      typeof rec.libraryPosePackId === 'string' && rec.libraryPosePackId.trim()
        ? rec.libraryPosePackId.trim().slice(0, 80)
        : undefined;
    const spritePose =
      typeof rec.spritePose === 'string' && rec.spritePose.trim()
        ? rec.spritePose.trim().slice(0, 40)
        : undefined;
    const autoTalkSwap = typeof rec.autoTalkSwap === 'boolean' ? rec.autoTalkSwap : undefined;

    const rawZLayer = String(rec.zLayer ?? rec.z_layer ?? '').trim().toLowerCase();
    const zLayer: BlueprintCharacterZLayer | undefined =
      rawZLayer === 'back' || rawZLayer === 'mid' || rawZLayer === 'front' ? rawZLayer : undefined;
    const rawCharZIndex = rec.zIndex ?? rec.z_index;
    const zIndex =
      typeof rawCharZIndex === 'number' && Number.isFinite(rawCharZIndex)
        ? Math.round(Math.max(-100, Math.min(200, rawCharZIndex)))
        : undefined;
    const insideProp = typeof rec.insideProp === 'boolean' ? rec.insideProp : undefined;
    const floating = typeof rec.floating === 'boolean' ? rec.floating : undefined;
    const gravity = typeof rec.gravity === 'boolean' ? rec.gravity : undefined;
    const inWater = typeof rec.inWater === 'boolean' ? rec.inWater : undefined;
    const walkOnWater = typeof rec.walkOnWater === 'boolean' ? rec.walkOnWater : undefined;
    const hideNamePill = typeof rec.hideNamePill === 'boolean' ? rec.hideNamePill : undefined;
    const showNamePill =
      typeof rec.showNamePill === 'boolean'
        ? rec.showNamePill
        : typeof rec.show_name_pill === 'boolean'
          ? rec.show_name_pill
          : undefined;
    const rawNamePillPos = String(rec.namePillPosition ?? rec.name_pill_position ?? '')
      .trim()
      .toLowerCase();
    const namePillPosition =
      rawNamePillPos === 'top' ||
      rawNamePillPos === 'bottom' ||
      rawNamePillPos === 'hidden' ||
      rawNamePillPos === 'speaking_only'
        ? (rawNamePillPos as 'top' | 'bottom' | 'hidden' | 'speaking_only')
        : undefined;
    const autoFit = typeof rec.autoFit === 'boolean' ? rec.autoFit : undefined;
    const speechBubble = normalizeSpeechBubbleSpec(rec.speechBubble ?? rec.speech_bubble ?? rec.bubbleText);

    const rawEmotionField = typeof rec.emotion === 'string' && rec.emotion.trim() ? rec.emotion.trim() : undefined;
    const mappedEmotionPreset = rawEmotionField ? mapDirectorEmotion(rawEmotionField) : {};
    const rawFacial = String(rec.facialExpression ?? rec.facial_expression ?? rawEmotionField ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const facialExpression: BlueprintFacialExpression | undefined = !rawFacial
      ? mappedEmotionPreset.facialExpression
      : rawFacial === 'laughing' || rawFacial.includes('laugh') || rawFacial.includes('giggle') || rawFacial.includes('chuckl')
        ? 'laughing'
        : rawFacial === 'shocked' || rawFacial.includes('surpris') || rawFacial.includes('astonish') || rawFacial.includes('gasp')
          ? 'shocked'
          : rawFacial === 'angry' || rawFacial.includes('furious') || rawFacial.includes('mad') || rawFacial.includes('annoy') || rawFacial.includes('rage') || rawFacial === 'fierce'
            ? 'angry'
            : rawFacial === 'sad' || rawFacial.includes('upset') || rawFacial.includes('cry') || rawFacial.includes('sorrow') || rawFacial.includes('grief')
              ? 'sad'
              : rawFacial === 'suspicious' || rawFacial.includes('suspici') || rawFacial.includes('skeptic') || rawFacial.includes('doubt') || rawFacial.includes('side_eye') || rawFacial === 'wary'
                ? 'suspicious'
                : rawFacial === 'focused' || rawFacial.includes('focus') || rawFacial.includes('serious') || rawFacial.includes('determin') || rawFacial.includes('intense')
                  ? 'focused'
                  : rawFacial === 'confident' || rawFacial.includes('proud') || rawFacial.includes('assured')
                    ? 'confident'
                    : rawFacial === 'happy' || rawFacial.includes('smile') || rawFacial.includes('joy') || rawFacial.includes('cheer')
                      ? 'happy'
                      : rawFacial === 'neutral' || rawFacial.includes('calm')
                        ? 'neutral'
                        : mappedEmotionPreset.facialExpression;
    const expressionMix = sanitizeExpressionMixSpec(rec.expressionMix ?? rec.expression_mix);

    const clampNumField = (val: unknown, min: number, max: number, digits = 2): number | undefined => {
      if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
      return Number(Math.max(min, Math.min(max, val)).toFixed(digits));
    };
    const eyebrowAngle = clampNumField(rec.eyebrowAngle ?? rec.eyebrow_angle, -25, 25, 1);
    const eyeOpenness = clampNumField(rec.eyeOpenness ?? rec.eye_openness, 0, 1.3, 2);
    const eyeLookX = clampNumField(rec.eyeLookX ?? rec.eye_look_x, -1, 1, 2);
    const eyeLookY = clampNumField(rec.eyeLookY ?? rec.eye_look_y, -1, 1, 2);
    const rawMouthMode = String(rec.mouthMode ?? rec.mouth_mode ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const validMouthModes: BlueprintMouthMode[] = ['auto_lipsync', 'closed', 'smile', 'open', 'surprised', 'laugh'];
    const mouthMode: BlueprintMouthMode | undefined = validMouthModes.includes(rawMouthMode as BlueprintMouthMode)
      ? (rawMouthMode as BlueprintMouthMode)
      : rawMouthMode === 'lipsync' || rawMouthMode === 'auto'
        ? 'auto_lipsync'
        : rawMouthMode === 'laughing'
          ? 'laugh'
          : undefined;
    const headTiltDeg = clampNumField(rec.headTiltDeg ?? rec.head_tilt_deg, -45, 45, 1);
    const torsoLeanDeg = clampNumField(rec.torsoLeanDeg ?? rec.torso_lean_deg, -35, 35, 1);
    const waistDeg = clampNumField(rec.waistDeg ?? rec.waist_deg, -35, 35, 1);
    const chestDeg = clampNumField(rec.chestDeg ?? rec.chest_deg, -35, 35, 1);
    const neckDeg = clampNumField(rec.neckDeg ?? rec.neck_deg, -35, 35, 1);
    const leftArmDeg = clampNumField(rec.leftArmDeg ?? rec.left_arm_deg, -180, 180, 1);
    const rightArmDeg = clampNumField(rec.rightArmDeg ?? rec.right_arm_deg, -180, 180, 1);
    const leftWristDeg = clampNumField(rec.leftWristDeg ?? rec.left_wrist_deg, -90, 90, 1);
    const rightWristDeg = clampNumField(rec.rightWristDeg ?? rec.right_wrist_deg, -90, 90, 1);
    const leftKneeDeg = clampNumField(rec.leftKneeDeg ?? rec.left_knee_deg, -120, 120, 1);
    const rightKneeDeg = clampNumField(rec.rightKneeDeg ?? rec.right_knee_deg, -120, 120, 1);
    const leftAnkleDeg = clampNumField(rec.leftAnkleDeg ?? rec.left_ankle_deg, -60, 60, 1);
    const rightAnkleDeg = clampNumField(rec.rightAnkleDeg ?? rec.right_ankle_deg, -60, 60, 1);
    const rawRigType = String(rec.rigType ?? rec.rig_type ?? '').trim().toLowerCase();
    const rigType =
      rawRigType === 'humanoid' ||
      rawRigType === 'quadruped' ||
      rawRigType === 'avian' ||
      rawRigType === 'serpentine'
        ? rawRigType
        : undefined;
    const rawHandPose = String(rec.handPose ?? rec.hand_pose ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const handPose =
      rawHandPose === 'open_palm' ||
      rawHandPose === 'pointing_finger' ||
      rawHandPose === 'relaxed' ||
      rawHandPose === 'fist' ||
      rawHandPose === 'namaste' ||
      rawHandPose === 'thumbs_up' ||
      rawHandPose === 'pinch_explain'
        ? rawHandPose
        : undefined;
    const rawPhysics =
      rec.physics && typeof rec.physics === 'object' && !Array.isArray(rec.physics)
        ? (rec.physics as Record<string, unknown>)
        : undefined;
    const physics = rawPhysics
      ? {
          ...(clampNumField(rawPhysics.squashStretch, 0, 0.45, 3) !== undefined
            ? { squashStretch: clampNumField(rawPhysics.squashStretch, 0, 0.45, 3) }
            : {}),
          ...(clampNumField(rawPhysics.bounceDamping, 0.5, 8, 2) !== undefined
            ? { bounceDamping: clampNumField(rawPhysics.bounceDamping, 0.5, 8, 2) }
            : {}),
          ...(clampNumField(rawPhysics.bounceFreq, 0.4, 6, 2) !== undefined
            ? { bounceFreq: clampNumField(rawPhysics.bounceFreq, 0.4, 6, 2) }
            : {}),
        }
      : undefined;
    const autoLimbs =
      typeof rec.autoLimbs === 'boolean'
        ? rec.autoLimbs
        : typeof rec.auto_limbs === 'boolean'
          ? rec.auto_limbs
          : undefined;

    const rawGesture = String(rec.handGesture ?? rec.hand_gesture ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const handGesture: BlueprintHandGesture | undefined = !rawGesture
      ? undefined
      : rawGesture === 'namaste' || rawGesture.includes('pray') || rawGesture.includes('anjali') || rawGesture.includes('folded')
        ? 'namaste'
        : rawGesture === 'thumbs_up' || rawGesture.includes('thumbsup') || rawGesture.includes('thumb') || rawGesture.includes('approve')
          ? 'thumbs_up'
          : rawGesture === 'thinking_chin' || rawGesture.includes('chin') || rawGesture.includes('ponder')
            ? 'thinking_chin'
            : rawGesture === 'holding_prop' || rawGesture.includes('hold') || rawGesture.includes('carry')
              ? 'holding_prop'
              : rawGesture === 'pointing' || rawGesture.includes('point')
                ? 'pointing'
                : rawGesture === 'explaining' || rawGesture.includes('explain') || rawGesture.includes('open_hand')
                  ? 'explaining'
                  : rawGesture === 'none'
                    ? 'none'
                    : undefined;

    const sanitizedSkinTone = sanitizeSkinTone(rec.skinTone);

    const rawCharacterId = typeof rec.characterId === 'string'
      ? rec.characterId
      : typeof rec.character_id === 'string'
        ? rec.character_id
        : '';
    const sanitizedCharacterId = rawCharacterId
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);

    const sanitizedVoiceProfile: BlueprintVoiceProfile | undefined = normalizeVoiceProfileAlias(
      rec.voiceProfile ?? rec.voice_profile,
    );

    const rawVoicePitch = rec.voicePitch ?? rec.voice_pitch;
    const sanitizedVoicePitch =
      typeof rawVoicePitch === 'number' && Number.isFinite(rawVoicePitch)
        ? clampUnifiedVoicePitch(rawVoicePitch)
        : undefined;

    const rawVoiceRate = rec.voiceRate ?? rec.voice_rate;
    const sanitizedVoiceRate =
      typeof rawVoiceRate === 'number' && Number.isFinite(rawVoiceRate)
        ? clampUnifiedVoiceRate(rawVoiceRate)
        : undefined;

    return {
      ...(typeof rec.id === 'string' && rec.id.trim() ? { id: rec.id.trim().slice(0, 32) } : {}),
      ...(sanitizedCharacterId ? { characterId: sanitizedCharacterId } : {}),
      ...(sanitizedCharacterPreset ? { characterPreset: sanitizedCharacterPreset } : {}),
      ...(typeof rec.name === 'string' && rec.name.trim() ? { name: rec.name.trim().slice(0, 32) } : {}),
      ...(sanitizedVoiceProfile ? { voiceProfile: sanitizedVoiceProfile } : {}),
      ...(sanitizedVoicePitch !== undefined ? { voicePitch: sanitizedVoicePitch } : {}),
      ...(sanitizedVoiceRate !== undefined ? { voiceRate: sanitizedVoiceRate } : {}),
      ...(!hasAssetRef || hasExplicitRole || Boolean(presetDefaults?.role) ? { role } : {}),
      ...(!hasAssetRef || hasExplicitStyle ? { style } : {}),
      ...(!hasAssetRef || hasExplicitPose ? { pose } : {}),
      ...(!hasAssetRef || hasExplicitExpr ? { expression } : {}),
      ...(facialExpression ? { facialExpression } : {}),
      ...(expressionMix ? { expressionMix } : {}),
      ...(handGesture ? { handGesture } : {}),
      ...(!hasAssetRef || hasExplicitAction ? { action } : {}),
      ...(!hasAssetRef || hasExplicitPos ? { position } : {}),
      ...(facing ? { facing } : {}),
      ...(turnDeg !== undefined ? { turnDeg } : {}),
      ...(turnYaw !== undefined ? { turnYaw } : {}),
      ...(turnPitch !== undefined ? { turnPitch } : {}),
      ...(zLayer ? { zLayer } : {}),
      ...(zIndex !== undefined ? { zIndex } : {}),
      ...(insideProp !== undefined ? { insideProp } : {}),
      ...(floating !== undefined ? { floating } : {}),
      ...(gravity !== undefined ? { gravity } : {}),
      ...(inWater !== undefined ? { inWater } : {}),
      ...(walkOnWater !== undefined ? { walkOnWater } : {}),
      ...(hideNamePill !== undefined ? { hideNamePill } : {}),
      ...(showNamePill !== undefined ? { showNamePill } : {}),
      ...(namePillPosition ? { namePillPosition } : {}),
      ...(autoFit !== undefined ? { autoFit } : {}),
      ...(speechBubble ? { speechBubble } : {}),
      ...(() => {
        const c = sanitizeBlueprintColorValue(rec.outfitColor, false);
        return c ? { outfitColor: c } : {};
      })(),
      ...(() => {
        const c = sanitizeBlueprintColorValue(rec.accentColor, false);
        return c ? { accentColor: c } : {};
      })(),
      ...(sanitizedSkinTone ? { skinTone: sanitizedSkinTone } : {}),
      ...(topLevelAp?.ageGroup ? { ageGroup: topLevelAp.ageGroup } : {}),
      ...(topLevelAp?.build ? { build: topLevelAp.build } : {}),
      ...(topLevelAp?.bodyBuild ? { bodyBuild: topLevelAp.bodyBuild } : {}),
      ...(topLevelAp?.hairStyle ? { hairStyle: topLevelAp.hairStyle } : {}),
      ...(topLevelAp?.hairColor ? { hairColor: topLevelAp.hairColor } : {}),
      ...(topLevelAp?.beardStyle ? { beardStyle: topLevelAp.beardStyle } : {}),
      ...(topLevelAp?.outfitStyle ? { outfitStyle: topLevelAp.outfitStyle } : {}),
      ...(sanitizedCharacterPreset === 'vedic_acharya'
        ? {
            outfitType:
              topLevelAp?.outfitType &&
              topLevelAp.outfitType !== 'suit' &&
              topLevelAp.outfitType !== 'formal_suit' &&
              topLevelAp.outfitType !== 'blazer'
                ? topLevelAp.outfitType
                : 'kurta',
          }
        : topLevelAp?.outfitType
          ? { outfitType: topLevelAp.outfitType }
          : {}),
      ...(topLevelAp?.primaryColor ? { primaryColor: topLevelAp.primaryColor } : {}),
      ...(topLevelAp?.topColor ? { topColor: topLevelAp.topColor } : {}),
      ...(topLevelAp?.bottomColor
        ? { bottomColor: topLevelAp.bottomColor }
        : sanitizedCharacterPreset === 'vedic_acharya'
          ? { bottomColor: '#F6F1E3' }
          : {}),
      ...(topLevelAp?.auraColor ? { auraColor: topLevelAp.auraColor } : {}),
      ...(topLevelAp?.shoeColor ? { shoeColor: topLevelAp.shoeColor } : {}),
      ...(topLevelAp?.headgear ? { headgear: topLevelAp.headgear } : {}),
      ...(topLevelAp?.eyewear ? { eyewear: topLevelAp.eyewear } : {}),
      ...(topLevelAp?.heldProp ? { heldProp: topLevelAp.heldProp } : {}),
      ...(() => {
        const rawSeatOffset = rec.seatOffset ?? rec.seat_offset;
        if (typeof rawSeatOffset === 'number' && Number.isFinite(rawSeatOffset)) {
          return { seatOffset: Number(Math.max(-0.5, Math.min(0.5, rawSeatOffset)).toFixed(4)) };
        }
        if (rawSeatOffset && typeof rawSeatOffset === 'object' && !Array.isArray(rawSeatOffset)) {
          const sRec = rawSeatOffset as Record<string, unknown>;
          const sx = typeof sRec.x === 'number' && Number.isFinite(sRec.x) ? Number(sRec.x.toFixed(4)) : undefined;
          const sy = typeof sRec.y === 'number' && Number.isFinite(sRec.y) ? Number(sRec.y.toFixed(4)) : undefined;
          if (sx !== undefined || sy !== undefined) {
            return { seatOffset: { ...(sx !== undefined ? { x: sx } : {}), ...(sy !== undefined ? { y: sy } : {}) } };
          }
        }
        return {};
      })(),
      ...(!hasAssetRef || hasExplicitScale || Boolean(presetDefaults?.scale) ? { scale } : {}),
      ...(charX !== undefined ? { x: charX } : {}),
      ...(charY !== undefined ? { y: charY } : {}),
      ...(charWidth !== undefined ? { width: charWidth } : {}),
      ...(charHeight !== undefined ? { height: charHeight } : {}),
      ...(rawCharSpecies ? { species: rawCharSpecies } : {}),
      ...(charFromX !== undefined ? { fromX: charFromX } : {}),
      ...(charFromY !== undefined ? { fromY: charFromY } : {}),
      ...(charToX !== undefined ? { toX: charToX } : {}),
      ...(charToY !== undefined ? { toY: charToY } : {}),
      ...(charMotionPath ? { motionPath: charMotionPath } : {}),
      ...(charRotationDeg !== undefined ? { rotationDeg: charRotationDeg } : {}),
      ...(charTravelEasing ? { travelEasing: charTravelEasing } : {}),
      ...(eyebrowAngle !== undefined ? { eyebrowAngle } : {}),
      ...(eyeOpenness !== undefined ? { eyeOpenness } : {}),
      ...(eyeLookX !== undefined ? { eyeLookX } : {}),
      ...(eyeLookY !== undefined ? { eyeLookY } : {}),
      ...(mouthMode ? { mouthMode } : {}),
      ...(() => {
        const vis = sanitizeBlueprintVisemes(rec.visemes);
        return vis ? { visemes: vis } : {};
      })(),
      ...(headTiltDeg !== undefined ? { headTiltDeg } : {}),
      ...(torsoLeanDeg !== undefined ? { torsoLeanDeg } : {}),
      ...(waistDeg !== undefined ? { waistDeg } : {}),
      ...(chestDeg !== undefined ? { chestDeg } : {}),
      ...(neckDeg !== undefined ? { neckDeg } : {}),
      ...(leftArmDeg !== undefined ? { leftArmDeg } : {}),
      ...(rightArmDeg !== undefined ? { rightArmDeg } : {}),
      ...(leftWristDeg !== undefined ? { leftWristDeg } : {}),
      ...(rightWristDeg !== undefined ? { rightWristDeg } : {}),
      ...(leftKneeDeg !== undefined ? { leftKneeDeg } : {}),
      ...(rightKneeDeg !== undefined ? { rightKneeDeg } : {}),
      ...(leftAnkleDeg !== undefined ? { leftAnkleDeg } : {}),
      ...(rightAnkleDeg !== undefined ? { rightAnkleDeg } : {}),
      ...(handPose ? { handPose } : {}),
      ...(rigType ? { rigType } : {}),
      ...(physics && Object.keys(physics).length > 0 ? { physics } : {}),
      ...(autoLimbs !== undefined ? { autoLimbs } : {}),
      ...(mergedAppearance ? { appearance: mergedAppearance } : {}),
      ...(customShapes ? { customShapes } : {}),
      ...(() => {
        const views = sanitizeMultiViewShapes(rec.views);
        return views ? { views } : {};
      })(),
      ...(() => {
        const partKeyframes = sanitizePartKeyframes(rec.partKeyframes ?? rec.part_keyframes);
        return partKeyframes ? { partKeyframes } : {};
      })(),
      ...(() => {
        const keyframes = sanitizeEntityKeyframes(rec.keyframes);
        return keyframes ? { keyframes } : {};
      })(),
      ...(() => {
        const rawIk = rec.ikTargets ?? rec.ik_targets;
        if (!rawIk || typeof rawIk !== 'object' || Array.isArray(rawIk)) return {};
        const ikRec = rawIk as Record<string, unknown>;
        const parseIkPt = (v: unknown): { x: number; y: number } | undefined => {
          if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
          const p = v as Record<string, unknown>;
          if (typeof p.x === 'number' && Number.isFinite(p.x) && typeof p.y === 'number' && Number.isFinite(p.y)) {
            return { x: Number(p.x.toFixed(4)), y: Number(p.y.toFixed(4)) };
          }
          return undefined;
        };
        const leftHand = parseIkPt(ikRec.leftHand ?? ikRec.left_hand);
        const rightHand = parseIkPt(ikRec.rightHand ?? ikRec.right_hand);
        const leftFoot = parseIkPt(ikRec.leftFoot ?? ikRec.left_foot);
        const rightFoot = parseIkPt(ikRec.rightFoot ?? ikRec.right_foot);
        if (!leftHand && !rightHand && !leftFoot && !rightFoot) return {};
        return {
          ikTargets: {
            ...(leftHand ? { leftHand } : {}),
            ...(rightHand ? { rightHand } : {}),
            ...(leftFoot ? { leftFoot } : {}),
            ...(rightFoot ? { rightFoot } : {}),
          },
        };
      })(),
      ...(() => {
        const rawClip = (rec.clipRect ?? rec.clip_rect) as Record<string, unknown> | undefined;
        if (!rawClip || typeof rawClip !== 'object' || Array.isArray(rawClip)) return {};
        const { x, y, w, h, rx } = rawClip;
        if (
          typeof x === 'number' && Number.isFinite(x) &&
          typeof y === 'number' && Number.isFinite(y) &&
          typeof w === 'number' && Number.isFinite(w) && w > 0 &&
          typeof h === 'number' && Number.isFinite(h) && h > 0
        ) {
          return {
            clipRect: {
              x: Number(x.toFixed(4)),
              y: Number(y.toFixed(4)),
              w: Number(w.toFixed(4)),
              h: Number(h.toFixed(4)),
              ...(typeof rx === 'number' && Number.isFinite(rx) && rx > 0 ? { rx: Number(rx.toFixed(3)) } : {}),
            },
          };
        }
        return {};
      })(),
      ...(spriteUrl ? { spriteUrl } : {}),
      ...(spriteSheet ? { spriteSheet } : {}),
      ...(baseSpriteId ? { baseSpriteId } : {}),
      ...(libraryPosePackId ? { libraryPosePackId } : {}),
      ...(spritePose ? { spritePose } : {}),
      ...(autoTalkSwap !== undefined ? { autoTalkSwap } : {}),
      ...(typeof rec.holding === 'string' && rec.holding.trim()
        ? { holding: rec.holding.trim().slice(0, 64) }
        : {}),
      ...(rawEmotionField ? { emotion: rawEmotionField.slice(0, 40) } : {}),
      ...(() => {
        const refKey = normalizeAssetRefKey(rec.assetRef) || normalizeAssetRefKey(rec.$ref);
        return refKey ? { assetRef: refKey } : {};
      })(),
      ...(typeof rec.strictCustomRig === 'boolean' ? { strictCustomRig: rec.strictCustomRig } : {}),
      ...(typeof rec.suppressShadow === 'boolean' ? { suppressShadow: rec.suppressShadow } : {}),
      ...(rec.authoredSideFacing === 'left' || rec.authoredSideFacing === 'right'
        ? { authoredSideFacing: rec.authoredSideFacing }
        : {}),
    };
  };

  const sanitizeBlueprintProp = (rawProp: unknown, propIdx: number): BlueprintPropSpec | null => {
    if (!rawProp) return null;
    const rawPropObj =
      typeof rawProp === 'object' && !Array.isArray(rawProp)
        ? (rawProp as Record<string, unknown>)
        : null;
    const propRefHint =
      normalizeAssetRefKey(rawPropObj?.assetRef) ||
      normalizeAssetRefKey(rawPropObj?.$ref) ||
      normalizeAssetRefKey(rawPropObj?.propId) ||
      normalizeAssetRefKey(rawPropObj?.id) ||
      '';
    const rawTypeInput =
      typeof rawProp === 'string'
        ? rawProp
        : rawPropObj
          ? rawPropObj.type ?? rawPropObj.kind ?? rawPropObj.name ?? propRefHint
          : '';
    const norm = String(rawTypeInput || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!norm) return null;

    const hasExplicitCustomShapes = Boolean(
      rawPropObj &&
        ((Array.isArray(rawPropObj.customShapes) && rawPropObj.customShapes.length > 0) ||
          (Array.isArray(rawPropObj.shapes) && rawPropObj.shapes.length > 0) ||
          (typeof rawPropObj.svgPath === 'string' && rawPropObj.svgPath.trim().length > 0)),
    );

    let type: BlueprintPropType = 'sparkles';
    const hasExplicitPropViews = Boolean(
      rawPropObj &&
        rawPropObj.views &&
        typeof rawPropObj.views === 'object' &&
        !Array.isArray(rawPropObj.views) &&
        Object.keys(rawPropObj.views as Record<string, unknown>).length > 0,
    );
    if (
      hasExplicitCustomShapes ||
      hasExplicitPropViews ||
      (!rawPropObj?.type && !rawPropObj?.name && propRefHint) ||
      norm === 'custom' ||
      norm === 'custom_vector' ||
      norm === 'custom_prop' ||
      norm === 'vector'
    ) {
      type = 'custom';
    } else if (norm === 'chariot' || norm === 'carriage' || norm === 'baggi' || norm === 'rath') {
      type = 'chariot';
    } else if (norm === 'vehicle') {
      type = 'vehicle';
    } else if (
      norm === 'bow' ||
      norm === 'dhanush' ||
      norm === 'bow_and_arrow' ||
      norm === 'archery'
    ) {
      type = 'bow';
    } else if (
      norm === 'weapon' ||
      norm === 'sword' ||
      norm === 'spear' ||
      norm === 'mace' ||
      norm === 'gada' ||
      norm === 'trident' ||
      norm === 'trishul' ||
      norm === 'axe' ||
      norm === 'katana'
    ) {
      type = 'weapon';
    } else if (norm === 'throne' || norm === 'sinhasan' || norm === 'royal_chair') {
      type = 'throne';
    } else if (
      norm === 'furniture' ||
      norm === 'chair' ||
      norm === 'armchair' ||
      norm === 'sofa' ||
      norm === 'couch' ||
      norm === 'bench' ||
      norm === 'bookshelf'
    ) {
      type = 'furniture';
    } else if (
      norm === 'instrument' ||
      norm === 'sitar' ||
      norm === 'veena' ||
      norm === 'flute' ||
      norm === 'bansuri' ||
      norm === 'guitar' ||
      norm === 'violin' ||
      norm === 'tabla' ||
      norm === 'drum'
    ) {
      type = 'instrument';
    } else if (norm === 'suv' || norm.includes('jeep') || norm.includes('4x4') || norm.includes('crossover')) {
      type = 'suv';
    } else if (
      norm === 'car' ||
      norm.includes('sports_car') ||
      norm.includes('race_car') ||
      norm.includes('vehicle') ||
      norm.includes('automobile') ||
      norm.includes('sedan') ||
      norm.includes('taxi') ||
      norm.endsWith('_car')
    ) {
      type = 'car';
    } else if (
      norm === 'bike' ||
      norm.includes('motorcycle') ||
      norm.includes('motorbike') ||
      norm.includes('scooter') ||
      norm.includes('bicycle') ||
      norm.includes('scooty')
    ) {
      type = 'bike';
    } else if (
      norm === 'doorway' ||
      norm === 'door' ||
      norm.includes('front_door') ||
      norm.includes('entrance') ||
      norm.includes('gate')
    ) {
      type = 'doorway';
    } else if (
      norm === 'house' ||
      norm.includes('home_building') ||
      norm.includes('cottage') ||
      norm.includes('bungalow') ||
      norm.includes('villa') ||
      norm.includes('hut')
    ) {
      type = 'house';
    } else if (norm === 'shop_counter' || norm.includes('counter') || norm.includes('checkout') || norm.includes('reception')) {
      type = 'shop_counter';
    } else if (norm === 'table' || norm.includes('desk') || norm.includes('dining_table')) {
      type = 'table';
    } else if (norm === 'bed' || norm.includes('cot') || norm.includes('hospital_bed') || norm.includes('mattress')) {
      type = 'bed';
    } else if (
      norm === 'bird' ||
      norm.includes('songbird') ||
      norm.includes('sparrow') ||
      norm.includes('parrot') ||
      norm.includes('eagle') ||
      norm.includes('pigeon') ||
      norm.includes('dove') ||
      norm.includes('owl') ||
      norm.includes('peacock') ||
      norm.includes('robin') ||
      norm.includes('bird_')
    ) {
      type = 'bird';
    } else if (
      norm === 'tree' ||
      norm.includes('oak') ||
      norm.includes('pine') ||
      norm.includes('banyan') ||
      norm.includes('forest_tree') ||
      norm.includes('palm_tree') ||
      norm.includes('sapling') ||
      norm.endsWith('_tree')
    ) {
      type = 'tree';
    } else if (
      norm === 'castle' ||
      norm.includes('palace') ||
      norm.includes('fort') ||
      norm.includes('kingdom') ||
      norm.includes('mansion') ||
      norm.includes('tower')
    ) {
      type = 'castle';
    } else if (
      norm === 'rocket' ||
      norm.includes('spaceship') ||
      norm.includes('spacecraft') ||
      norm.includes('shuttle') ||
      norm.includes('launch') ||
      norm.includes('missile')
    ) {
      type = 'rocket';
    } else if (
      norm === 'mountain' ||
      norm.includes('peak') ||
      norm.includes('summit') ||
      norm.includes('volcano') ||
      norm.includes('hill') ||
      norm.includes('everest') ||
      norm.includes('himalaya')
    ) {
      type = 'mountain';
    } else if (
      norm === 'rock' ||
      norm === 'boulder' ||
      norm === 'stone' ||
      norm === 'cliff' ||
      norm.includes('rock') ||
      norm.includes('boulder') ||
      norm.includes('patthar') ||
      norm.includes('shila') ||
      norm.includes('cliff')
    ) {
      type = 'rock';
    } else if (
      norm === 'crown' ||
      norm.includes('tiara') ||
      norm.includes('royal') ||
      norm.includes('king_crown') ||
      norm.includes('queen_crown') ||
      norm.includes('mukut')
    ) {
      type = 'crown';
    } else if (
      norm === 'gift_box' ||
      norm.includes('gift') ||
      norm.includes('present') ||
      norm.includes('parcel') ||
      norm.includes('surprise_box') ||
      norm.includes('treasure_box')
    ) {
      type = 'gift_box';
    } else if (
      norm === 'plant' ||
      norm.includes('potted_plant') ||
      norm.includes('flower_pot') ||
      norm.includes('tulsi') ||
      norm.includes('gamla') ||
      norm.includes('indoor_plant') ||
      norm.includes('bonsai')
    ) {
      type = 'plant';
    } else if (
      norm === 'brand_logo' ||
      norm.includes('brand_logo') ||
      norm.includes('channel_logo') ||
      norm.includes('logo_card') ||
      norm.includes('brand_badge') ||
      norm.includes('end_logo') ||
      norm === 'logo'
    ) {
      type = 'brand_logo';
    } else if (
      norm === 'brain_diagram' ||
      norm.includes('brain') ||
      norm.includes('pineal') ||
      norm.includes('neuro') ||
      norm.includes('third_eye') ||
      norm.includes('ajna') ||
      norm.includes('mind_map')
    ) {
      type = 'brain_diagram';
    } else if (
      norm === 'copper_lota' ||
      norm.includes('copper_lota') ||
      norm.includes('lota') ||
      norm.includes('kalash') ||
      norm.includes('tamra') ||
      norm.includes('water_pot') ||
      norm.includes('jal_patra') ||
      norm.includes('arghya_pot') ||
      norm.includes('copper_pot')
    ) {
      type = 'copper_lota';
    } else if (
      norm === 'hand_mudra' ||
      norm.includes('mudra') ||
      norm.includes('surya_arghya') ||
      norm.includes('arghya') ||
      norm.includes('namaste_hand') ||
      norm.includes('offering_hand') ||
      norm.includes('palm_offering')
    ) {
      type = 'hand_mudra';
    } else if (
      norm === 'sankalp_patra' ||
      norm.includes('sankalp') ||
      norm.includes('vow_scroll') ||
      norm.includes('pledge') ||
      norm.includes('resolution_scroll') ||
      norm.includes('patra')
    ) {
      type = 'sankalp_patra';
    } else if (
      norm === 'moon_phase' ||
      norm.includes('moon_phase') ||
      norm.includes('chandra') ||
      norm.includes('lunar') ||
      norm.includes('crescent') ||
      norm.includes('purnima') ||
      norm.includes('amavasya') ||
      norm === 'moon'
    ) {
      type = 'moon_phase';
    } else if (
      norm === 'digital_clock' ||
      norm.includes('digital_clock') ||
      norm.includes('alarm_clock') ||
      norm.includes('alarm') ||
      norm.includes('brahma_muhurta') ||
      norm.includes('morning_clock') ||
      norm.includes('wakeup_clock')
    ) {
      type = 'digital_clock';
    } else if (
      norm === 'surya_yantra' ||
      norm.includes('surya_yantra') ||
      norm.includes('sun_mandala') ||
      norm.includes('surya_mandala') ||
      norm.includes('solar_yantra') ||
      norm.includes('sun_disc') ||
      norm.includes('aditya_yantra') ||
      norm.includes('surya_chakra') ||
      norm.includes('rising_sun')
    ) {
      type = 'surya_yantra';
    } else if (
      norm.includes('scroll') ||
      norm.includes('parchment') ||
      norm.includes('scripture') ||
      norm.includes('manuscript') ||
      norm.includes('veda') ||
      norm.includes('palm_leaf') ||
      norm.includes('letter') ||
      norm.includes('document') ||
      norm.includes('contract') ||
      norm.includes('blueprint')
    ) {
      type = 'scroll';
    } else if (
      norm.includes('book') ||
      norm.includes('notebook') ||
      norm.includes('granth') ||
      norm.includes('diary') ||
      norm.includes('journal') ||
      norm.includes('gita') ||
      norm.includes('manual') ||
      norm.includes('guide')
    ) {
      type = 'book';
    } else if (
      norm.includes('chart') ||
      norm.includes('graph') ||
      norm.includes('bar') ||
      norm.includes('growth') ||
      norm.includes('trend') ||
      norm.includes('analytic') ||
      norm.includes('stat') ||
      norm.includes('metric') ||
      norm.includes('dashboard') ||
      norm.includes('stock') ||
      norm.includes('funnel') ||
      norm.includes('kpi')
    ) {
      type = 'chart';
    } else if (
      norm.includes('kundali') ||
      norm.includes('kundli') ||
      norm.includes('horoscope') ||
      norm.includes('wheel') ||
      norm.includes('chakra') ||
      norm.includes('yantra') ||
      norm.includes('zodiac') ||
      norm.includes('rashi') ||
      norm.includes('graha') ||
      norm.includes('planet') ||
      norm.includes('astro') ||
      norm.includes('lagna') ||
      norm.includes('nakshatra')
    ) {
      type = 'kundali_wheel';
    } else if (
      norm.includes('diya') ||
      norm.includes('lamp') ||
      norm.includes('flame') ||
      norm.includes('candle') ||
      norm.includes('fire') ||
      norm.includes('aarti') ||
      norm.includes('torch') ||
      norm.includes('lantern')
    ) {
      type = 'diya';
    } else if (
      norm.includes('lotus') ||
      norm.includes('flower') ||
      norm.includes('kamal') ||
      norm.includes('petal') ||
      norm.includes('bloom') ||
      norm.includes('plant') ||
      norm.includes('leaf')
    ) {
      type = 'lotus';
    } else if (
      norm.includes('bulb') ||
      norm.includes('idea') ||
      norm.includes('insight') ||
      norm.includes('innovat') ||
      norm.includes('eureka') ||
      norm.includes('mind')
    ) {
      type = 'lightbulb';
    } else if (
      norm.includes('trophy') ||
      norm.includes('cup') ||
      norm.includes('award') ||
      norm.includes('medal') ||
      norm.includes('prize') ||
      norm.includes('certif') ||
      norm.includes('winner')
    ) {
      type = 'trophy';
    } else if (
      norm.includes('clock') ||
      norm.includes('time') ||
      norm.includes('watch') ||
      norm.includes('timer') ||
      norm.includes('hourglass') ||
      norm.includes('calendar') ||
      norm.includes('schedule')
    ) {
      type = 'clock';
    } else if (
      norm.includes('money_bag') ||
      norm.includes('sack') ||
      norm.includes('wealth_bag') ||
      norm.includes('treasury') ||
      norm.includes('vault') ||
      norm.includes('fund')
    ) {
      type = 'money_bag';
    } else if (norm.includes('wallet') || norm.includes('purse')) {
      type = 'wallet';
    } else if (
      norm.includes('coin') ||
      norm.includes('money') ||
      norm.includes('gold') ||
      norm.includes('cash') ||
      norm.includes('rupee') ||
      norm.includes('dollar') ||
      norm.includes('profit') ||
      norm.includes('wealth') ||
      norm.includes('income') ||
      norm.includes('revenue') ||
      norm.includes('invest')
    ) {
      type = 'coins';
    } else if (
      norm.includes('compass') ||
      norm.includes('target') ||
      norm.includes('map') ||
      norm.includes('goal') ||
      norm.includes('direction') ||
      norm.includes('bullseye') ||
      norm.includes('roadmap') ||
      norm.includes('milestone') ||
      norm.includes('strategy')
    ) {
      type = 'compass';
    } else if (
      norm.includes('megaphone') ||
      norm.includes('bullhorn')
    ) {
      type = 'megaphone';
    } else if (
      norm.includes('smartphone') ||
      (norm.includes('phone') && !norm.includes('megaphone') && !norm.includes('microphone')) ||
      norm.includes('mobile') ||
      norm.includes('tablet') ||
      norm.includes('app') ||
      norm.includes('device') ||
      norm.includes('notification')
    ) {
      type = 'smartphone';
    } else if (
      norm.includes('laptop') ||
      norm.includes('computer') ||
      norm.includes('screen') ||
      norm.includes('desktop') ||
      norm.includes('monitor') ||
      norm.includes('code') ||
      norm.includes('terminal') ||
      norm.includes('software') ||
      norm.includes('robot')
    ) {
      type = 'laptop';
    } else if (
      norm.includes('scale') ||
      norm.includes('justice') ||
      norm.includes('balance') ||
      norm.includes('law') ||
      norm.includes('gavel') ||
      norm.includes('truth') ||
      norm.includes('karma') ||
      norm.includes('dharma') ||
      norm.includes('compar')
    ) {
      type = 'scales_justice';
    } else if (
      norm.includes('megaphone') ||
      norm.includes('speaker') ||
      norm.includes('announce') ||
      norm.includes('mic') ||
      norm.includes('broadcast') ||
      norm.includes('podcast') ||
      norm.includes('bell') ||
      norm.includes('subscribe') ||
      norm.includes('cta')
    ) {
      type = 'megaphone';
    } else if (
      norm.includes('heart') ||
      norm.includes('pulse') ||
      norm.includes('health') ||
      norm.includes('love') ||
      norm.includes('fitness') ||
      norm.includes('wellness') ||
      norm.includes('breath')
    ) {
      type = 'heart_pulse';
    } else if (
      norm.includes('sparkle') ||
      norm.includes('twinkle') ||
      norm.includes('glint') ||
      norm.includes('shimmer') ||
      norm.includes('glitter')
    ) {
      type = 'sparkles';
    } else if (
      norm.includes('star') ||
      norm.includes('icon') ||
      norm.includes('badge') ||
      norm.includes('shield') ||
      norm.includes('check') ||
      norm.includes('key') ||
      norm.includes('gem') ||
      norm.includes('diamond')
    ) {
      type = 'star_icon';
    } else {
      // Map unrecognized prop strings to thematic glowing Vedic mandala/scroll badge instead of plain floating stars
      type = 'vedic_badge';
    }

    const rec =
      typeof rawProp === 'object' && !Array.isArray(rawProp)
        ? (rawProp as Record<string, unknown>)
        : {};
    const rawPos = String(rec.position ?? '').trim().toLowerCase();
    const validPositions: BlueprintPropPosition[] = ['left', 'center', 'right', 'top_left', 'top_right', 'bottom_left', 'bottom_right'];
    const position: BlueprintPropPosition = validPositions.includes(rawPos as BlueprintPropPosition)
      ? (rawPos as BlueprintPropPosition)
      : propIdx === 0
        ? 'right'
        : 'top_right';
    const scale =
      typeof rec.scale === 'number' && Number.isFinite(rec.scale) && rec.scale >= 0.3 && rec.scale <= 3.5
        ? Number(rec.scale.toFixed(2))
        : 1.0;
    const sanitizePropCoord = (val: unknown): number | undefined => {
      if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
      if (val < -2000 || val > 5000) return undefined;
      return Number(val.toFixed(4));
    };
    const sanitizePropDim = (val: unknown): number | undefined => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0 || val > 5000) return undefined;
      return Number(val.toFixed(4));
    };
    const propX = sanitizePropCoord(rec.x);
    const propY = sanitizePropCoord(rec.y);
    const propWidth = sanitizePropDim(rec.width);
    const propHeight = sanitizePropDim(rec.height);
    const propFromX = sanitizePropCoord(rec.fromX);
    const propFromY = sanitizePropCoord(rec.fromY);
    const propToX = sanitizePropCoord(rec.toX);
    const propToY = sanitizePropCoord(rec.toY);
    const propRotationDeg =
      typeof rec.rotationDeg === 'number' && Number.isFinite(rec.rotationDeg)
        ? Number(Math.max(-360, Math.min(360, rec.rotationDeg)).toFixed(2))
        : undefined;
    const rawPropTravelEasing = String(rec.travelEasing ?? '')
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const validPropEasings: BlueprintMotionEasing[] = [
      'linear',
      'ease_in',
      'ease_out',
      'ease_in_out',
      'bounce',
      'ease_out_cubic',
      'ease_in_out_cubic',
      'ease_out_back',
      'spring_soft',
      'snappy_expo',
    ];
    const propTravelEasing: BlueprintMotionEasing | undefined = validPropEasings.includes(
      rawPropTravelEasing as BlueprintMotionEasing,
    )
      ? (rawPropTravelEasing as BlueprintMotionEasing)
      : undefined;
    let propMotionPath: BlueprintPropSpec['motionPath'];
    if (rec.motionPath && typeof rec.motionPath === 'object' && !Array.isArray(rec.motionPath)) {
      const mpRec = rec.motionPath as Record<string, unknown>;
      const mpFromX = sanitizePropCoord(mpRec.fromX);
      const mpToX = sanitizePropCoord(mpRec.toX);
      const mpFromY = sanitizePropCoord(mpRec.fromY);
      const mpToY = sanitizePropCoord(mpRec.toY);
      const rawMpEasing = String(mpRec.easing ?? '')
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const mpEasing: BlueprintMotionEasing | undefined = validPropEasings.includes(
        rawMpEasing as BlueprintMotionEasing,
      )
        ? (rawMpEasing as BlueprintMotionEasing)
        : undefined;
      const mpPoints = Array.isArray(mpRec.points)
        ? mpRec.points
            .map((pt) => {
              if (!pt || typeof pt !== 'object' || Array.isArray(pt)) return null;
              const pObj = pt as Record<string, unknown>;
              const px = sanitizePropCoord(pObj.x);
              const py = sanitizePropCoord(pObj.y);
              return px !== undefined && py !== undefined ? { x: px, y: py } : null;
            })
            .filter((p): p is { x: number; y: number } => Boolean(p))
            .slice(0, 32)
        : undefined;
      if (
        mpFromX !== undefined ||
        mpToX !== undefined ||
        mpFromY !== undefined ||
        mpToY !== undefined ||
        (mpPoints && mpPoints.length >= 2)
      ) {
        propMotionPath = {
          ...(mpFromX !== undefined ? { fromX: mpFromX } : {}),
          ...(mpToX !== undefined ? { toX: mpToX } : {}),
          ...(mpFromY !== undefined ? { fromY: mpFromY } : {}),
          ...(mpToY !== undefined ? { toY: mpToY } : {}),
          ...(mpEasing ? { easing: mpEasing } : {}),
          ...(mpPoints && mpPoints.length >= 2 ? { points: mpPoints } : {}),
        };
      }
    }
    const rawLayer = String(rec.layer ?? '').trim().toLowerCase();
    const layer: BlueprintPropLayer | undefined =
      rawLayer === 'behind_character' || rawLayer === 'front_overlay' ? rawLayer : undefined;
    const rawPropZIndex = rec.zIndex ?? rec.z_index;
    const propZIndex =
      typeof rawPropZIndex === 'number' && Number.isFinite(rawPropZIndex)
        ? Math.round(Math.max(-100, Math.min(200, rawPropZIndex)))
        : undefined;
    const rawPropAttach = rec.attachTo ?? rec.attach_to ?? rec.anchorTo;
    let propAttachTo: string | BlueprintPropSocketAttach | undefined;
    if (typeof rawPropAttach === 'string' && rawPropAttach.trim()) {
      propAttachTo = rawPropAttach.trim().slice(0, 64);
    } else if (rawPropAttach && typeof rawPropAttach === 'object' && !Array.isArray(rawPropAttach)) {
      const aRec = rawPropAttach as Record<string, unknown>;
      const charId = typeof aRec.characterId === 'string' ? aRec.characterId.trim().slice(0, 64) : '';
      const validSockets: readonly BlueprintPropSocketName[] = [
        'rightHandSocket',
        'leftHandSocket',
        'headSocket',
        'backSocket',
        'chestSocket',
      ];
      const sock: BlueprintPropSocketName = validSockets.includes(aRec.socket as BlueprintPropSocketName)
        ? (aRec.socket as BlueprintPropSocketName)
        : 'rightHandSocket';
      if (charId) {
        propAttachTo = {
          characterId: charId,
          socket: sock,
          ...(typeof aRec.offsetX === 'number' && Number.isFinite(aRec.offsetX)
            ? { offsetX: Number(Math.max(-200, Math.min(200, aRec.offsetX)).toFixed(2)) }
            : {}),
          ...(typeof aRec.offsetY === 'number' && Number.isFinite(aRec.offsetY)
            ? { offsetY: Number(Math.max(-200, Math.min(200, aRec.offsetY)).toFixed(2)) }
            : {}),
          ...(typeof aRec.rotateWithLimb === 'boolean' ? { rotateWithLimb: aRec.rotateWithLimb } : {}),
        };
      }
    }
    let propTrajectory: BlueprintPropTrajectory | undefined;
    if (rec.trajectory && typeof rec.trajectory === 'object' && !Array.isArray(rec.trajectory)) {
      const tRec = rec.trajectory as Record<string, unknown>;
      const rawTKind = String(tRec.kind ?? tRec.type ?? 'arc').trim().toLowerCase();
      const tKind: NonNullable<BlueprintPropTrajectory['kind']> =
        rawTKind === 'linear' || rawTKind === 'homing' ? rawTKind : 'arc';
      const parsePt = (rawPt: unknown): { x: number; y: number } | undefined => {
        if (!rawPt || typeof rawPt !== 'object' || Array.isArray(rawPt)) return undefined;
        const p = rawPt as Record<string, unknown>;
        const px = sanitizePropCoord(p.x);
        const py = sanitizePropCoord(p.y);
        return px !== undefined && py !== undefined ? { x: px, y: py } : undefined;
      };
      const tFrom = parsePt(tRec.from);
      const flatToX = sanitizePropCoord(tRec.toX);
      const flatToY = sanitizePropCoord(tRec.toY);
      const tTo = parsePt(tRec.to) ?? (flatToX !== undefined && flatToY !== undefined ? { x: flatToX, y: flatToY } : undefined);
      const tEaseRaw = String(tRec.easing ?? '')
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const tEasing = validPropEasings.includes(tEaseRaw as BlueprintMotionEasing)
        ? (tEaseRaw as BlueprintMotionEasing)
        : undefined;
      propTrajectory = {
        kind: tKind,
        ...(tFrom ? { from: tFrom } : {}),
        ...(tTo ? { to: tTo } : {}),
        ...(typeof tRec.targetCharacterId === 'string' && tRec.targetCharacterId.trim()
          ? { targetCharacterId: tRec.targetCharacterId.trim().slice(0, 64) }
          : {}),
        ...(typeof tRec.arcHeight === 'number' && Number.isFinite(tRec.arcHeight)
          ? { arcHeight: Number(Math.max(0, Math.min(0.6, tRec.arcHeight)).toFixed(3)) }
          : {}),
        ...(typeof tRec.startT === 'number' && Number.isFinite(tRec.startT)
          ? { startT: Number(Math.max(0, Math.min(0.95, tRec.startT)).toFixed(3)) }
          : {}),
        ...(typeof tRec.endT === 'number' && Number.isFinite(tRec.endT)
          ? { endT: Number(Math.max(0.05, Math.min(1, tRec.endT)).toFixed(3)) }
          : {}),
        ...(typeof tRec.spinDegPerSec === 'number' && Number.isFinite(tRec.spinDegPerSec)
          ? { spinDegPerSec: Number(Math.max(-1440, Math.min(1440, tRec.spinDegPerSec)).toFixed(1)) }
          : {}),
        ...(tEasing ? { easing: tEasing } : {}),
      };
    }
    const propSpeechBubble = normalizeSpeechBubbleSpec(rec.speechBubble ?? rec.speech_bubble ?? rec.bubbleText);
    const openDoor = typeof rec.openDoor === 'boolean' ? rec.openDoor : undefined;
    const propFloating = typeof rec.floating === 'boolean' ? rec.floating : undefined;
    const propGravity = typeof rec.gravity === 'boolean' ? rec.gravity : undefined;
    const rawPropLockFeet = rec.lockFeetToGround ?? rec.lock_feet_to_ground;
    const propLockFeetToGround =
      typeof rawPropLockFeet === 'boolean' ? rawPropLockFeet : undefined;
    const rawPropAnchor = String(rec.anchor ?? rec.verticalAnchor ?? rec.vertical_anchor ?? '').trim().toLowerCase();
    const propAnchor: BlueprintPropSpec['anchor'] =
      rawPropAnchor === 'bottom' || rawPropAnchor === 'center' ? rawPropAnchor : undefined;
    const rawPropFacing = String(rec.facing ?? '').trim().toLowerCase();
    const propFacing: BlueprintPropSpec['facing'] =
      rawPropFacing === 'front' || rawPropFacing === 'left' || rawPropFacing === 'right' || rawPropFacing === 'back'
        ? rawPropFacing
        : undefined;
    const rawPropTurnDeg = rec.turnDeg ?? rec.turnYaw ?? rec.turn_yaw ?? rec.yawDeg;
    const propTurnDeg =
      typeof rawPropTurnDeg === 'number' && Number.isFinite(rawPropTurnDeg)
        ? Number(Math.max(-180, Math.min(360, rawPropTurnDeg)).toFixed(1))
        : undefined;
    const rawPropTurnPitch = rec.turnPitch ?? rec.turn_pitch ?? rec.pitchDeg;
    const propTurnPitch =
      typeof rawPropTurnPitch === 'number' && Number.isFinite(rawPropTurnPitch)
        ? Number(Math.max(-45, Math.min(45, rawPropTurnPitch)).toFixed(1))
        : undefined;
    const propAssetLabel =
      (typeof rec.label === 'string' && rec.label.trim()) ||
      (typeof rec.propId === 'string' && rec.propId.trim()) ||
      `prop #${propIdx + 1}`;
    const customShapes = sanitizeCustomShapes(rec.customShapes ?? rec.shapes, 'entity', propAssetLabel);
    const propSpriteUrl = sanitizeSpriteUrl(rec.spriteUrl, `${propAssetLabel}.spriteUrl`);
    const propSpriteSheet = sanitizeBlueprintSpriteSheet(rec.spriteSheet, `${propAssetLabel}.spriteSheet`, warnings);
    const propViews = sanitizeMultiViewShapes(rec.views);
    const propPartKeyframes = sanitizePartKeyframes(rec.partKeyframes ?? rec.part_keyframes);
    const propKeyframes = sanitizeEntityKeyframes(rec.keyframes);
    const propId =
      typeof rec.propId === 'string' && rec.propId.trim()
        ? rec.propId
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_\-\u0900-\u097f]+/gi, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 40)
        : undefined;
    const highlights = Array.isArray(rec.highlights)
      ? rec.highlights
          .map((n) => Number(n))
          .filter((n) => Number.isFinite(n) && n >= 0 && n <= 99)
          .slice(0, 12)
      : undefined;
    const markers = Array.isArray(rec.markers)
      ? rec.markers
          .map((m) => String(m ?? '').trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 12)
      : undefined;
    let houseMarkers: Record<string, string[]> | undefined;
    if (rec.houseMarkers && typeof rec.houseMarkers === 'object' && !Array.isArray(rec.houseMarkers)) {
      const hmOut: Record<string, string[]> = {};
      for (const [hk, hv] of Object.entries(rec.houseMarkers as Record<string, unknown>)) {
        const hNum = Number(hk);
        if (!Number.isInteger(hNum) || hNum < 1 || hNum > 12) continue;
        const arr = Array.isArray(hv)
          ? hv.map((item) => String(item ?? '').trim().slice(0, 24)).filter(Boolean).slice(0, 6)
          : typeof hv === 'string' && hv.trim()
            ? [hv.trim().slice(0, 24)]
            : [];
        if (arr.length > 0) hmOut[String(hNum)] = arr;
      }
      if (Object.keys(hmOut).length > 0) houseMarkers = hmOut;
    }
    const values = Array.isArray(rec.values)
      ? rec.values
          .map((v) => Number(v))
          .filter((v) => Number.isFinite(v))
          .slice(0, 8)
      : undefined;
    const propSpecies =
      typeof rec.species === 'string' && rec.species.trim()
        ? rec.species.trim().toLowerCase().slice(0, 32)
        : undefined;
    const carryState = typeof rec.carryState === 'boolean' ? rec.carryState : undefined;

    return {
      type,
      ...(typeof rec.theme === 'string' && rec.theme.trim() ? { theme: rec.theme.trim().slice(0, 48) } : {}),
      ...(() => {
        const c = sanitizeBlueprintColorValue(rec.color, false);
        return c ? { color: c } : {};
      })(),
      ...(propId ? { propId } : {}),
      ...(propSpriteUrl ? { spriteUrl: propSpriteUrl } : {}),
      ...(propSpriteSheet ? { spriteSheet: propSpriteSheet } : {}),
      ...(propSpecies ? { species: propSpecies } : {}),
      ...(rec.horses !== undefined ? { horses: rec.horses as BlueprintPropSpec['horses'] } : {}),
      ...(typeof rec.label === 'string' && rec.label.trim() ? { label: rec.label.trim().slice(0, 40) } : {}),
      position,
      scale,
      ...(typeof rec.scaleX === 'number' && Number.isFinite(rec.scaleX)
        ? { scaleX: Number(Math.max(0, Math.min(10, rec.scaleX)).toFixed(4)) }
        : {}),
      ...(typeof rec.scaleY === 'number' && Number.isFinite(rec.scaleY)
        ? { scaleY: Number(Math.max(0, Math.min(10, rec.scaleY)).toFixed(4)) }
        : {}),
      ...(propX !== undefined ? { x: propX } : {}),
      ...(propY !== undefined ? { y: propY } : {}),
      ...(propWidth !== undefined ? { width: propWidth } : {}),
      ...(propHeight !== undefined ? { height: propHeight } : {}),
      ...(propFromX !== undefined ? { fromX: propFromX } : {}),
      ...(propFromY !== undefined ? { fromY: propFromY } : {}),
      ...(propToX !== undefined ? { toX: propToX } : {}),
      ...(propToY !== undefined ? { toY: propToY } : {}),
      ...(propMotionPath ? { motionPath: propMotionPath } : {}),
      ...(propRotationDeg !== undefined ? { rotationDeg: propRotationDeg } : {}),
      ...(propFacing ? { facing: propFacing } : {}),
      ...(propTurnDeg !== undefined ? { turnDeg: propTurnDeg } : {}),
      ...(propTurnPitch !== undefined ? { turnPitch: propTurnPitch } : {}),
      ...(propTravelEasing ? { travelEasing: propTravelEasing } : {}),
      ...(layer ? { layer } : {}),
      ...(propZIndex !== undefined ? { zIndex: propZIndex } : {}),
      ...(propAttachTo ? { attachTo: propAttachTo } : {}),
      ...(() => {
        const rawGrip = rec.gripAnchor ?? rec.grip_anchor;
        if (Array.isArray(rawGrip) && rawGrip.length >= 2) {
          const gx = Number(rawGrip[0]);
          const gy = Number(rawGrip[1]);
          if (Number.isFinite(gx) && Number.isFinite(gy)) {
            return { gripAnchor: { x: Number(gx.toFixed(2)), y: Number(gy.toFixed(2)) } };
          }
        } else if (rawGrip && typeof rawGrip === 'object' && !Array.isArray(rawGrip)) {
          const gRec = rawGrip as Record<string, unknown>;
          const gx = Number(gRec.x);
          const gy = Number(gRec.y);
          if (Number.isFinite(gx) && Number.isFinite(gy)) {
            return { gripAnchor: { x: Number(gx.toFixed(2)), y: Number(gy.toFixed(2)) } };
          }
        }
        return {};
      })(),
      ...(propTrajectory ? { trajectory: propTrajectory } : {}),
      ...(propSpeechBubble ? { speechBubble: propSpeechBubble } : {}),
      ...(openDoor !== undefined ? { openDoor } : {}),
      ...(() => {
        const c = sanitizeBlueprintColorValue(rec.accentColor, false);
        return c ? { accentColor: c } : {};
      })(),
      ...(() => {
        const c = sanitizeBlueprintColorValue(rec.secondaryColor, false);
        return c ? { secondaryColor: c } : {};
      })(),
      ...(highlights && highlights.length > 0 ? { highlights } : {}),
      ...(markers && markers.length > 0 ? { markers } : {}),
      ...(houseMarkers ? { houseMarkers } : {}),
      ...(values && values.length > 0 ? { values } : {}),
      ...(carryState !== undefined ? { carryState } : {}),
      ...(propFloating !== undefined ? { floating: propFloating } : {}),
      ...(propGravity !== undefined ? { gravity: propGravity } : {}),
      ...(propLockFeetToGround !== undefined ? { lockFeetToGround: propLockFeetToGround } : {}),
      ...(propAnchor ? { anchor: propAnchor } : {}),
      ...(typeof rec.extrudeDepth === 'number' && Number.isFinite(rec.extrudeDepth)
        ? { extrudeDepth: Number(Math.max(0.2, Math.min(2.5, rec.extrudeDepth)).toFixed(3)) }
        : {}),
      ...(customShapes && customShapes.length > 0 ? { customShapes } : {}),
      ...(propViews ? { views: propViews } : {}),
      ...(propPartKeyframes ? { partKeyframes: propPartKeyframes } : {}),
      ...(propKeyframes ? { keyframes: propKeyframes } : {}),
      ...(typeof (rec.atWord ?? rec.at_word) === 'string' && String(rec.atWord ?? rec.at_word).trim()
        ? { atWord: String(rec.atWord ?? rec.at_word).trim().slice(0, 80) }
        : {}),
      ...(() => {
        const refKey = normalizeAssetRefKey(rec.assetRef) || normalizeAssetRefKey(rec.$ref);
        return refKey ? { assetRef: refKey } : {};
      })(),
      ...(typeof rec.id === 'string' && rec.id.trim() ? { id: rec.id.trim().slice(0, 64) } : {}),
      ...(rec.physics && typeof rec.physics === 'object' && !Array.isArray(rec.physics)
        ? (() => {
            const pr = rec.physics as Record<string, unknown>;
            const phys: BlueprintPhysicsConfig = {};
            if (typeof pr.squashStretch === 'number' && Number.isFinite(pr.squashStretch)) {
              phys.squashStretch = Number(Math.max(0, Math.min(0.45, pr.squashStretch)).toFixed(3));
            }
            if (typeof pr.bounceDamping === 'number' && Number.isFinite(pr.bounceDamping)) {
              phys.bounceDamping = Number(Math.max(0.5, Math.min(8.0, pr.bounceDamping)).toFixed(2));
            }
            if (typeof pr.bounceFreq === 'number' && Number.isFinite(pr.bounceFreq)) {
              phys.bounceFreq = Number(Math.max(0.4, Math.min(6.0, pr.bounceFreq)).toFixed(2));
            }
            return Object.keys(phys).length > 0 ? { physics: phys } : {};
          })()
        : {}),
      ...(() => {
        const mat = sanitizeSurfaceMaterialConfig(rec.material);
        return mat ? { material: mat } : {};
      })(),
      ...(() => {
        const av = sanitizeAvianLocomotionConfig(rec.avianLocomotion);
        return av ? { avianLocomotion: av } : {};
      })(),
      ...(() => {
        const qd = sanitizeQuadrupedLocomotionConfig(rec.quadrupedLocomotion);
        return qd ? { quadrupedLocomotion: qd } : {};
      })(),
      ...(() => {
        const pw = sanitizePlantWindConfig(rec.plantWind);
        return pw ? { plantWind: pw } : {};
      })(),
      ...(() => {
        const vr = sanitizeVehicleRigConfig(rec.vehicleRig);
        return vr ? { vehicleRig: vr } : {};
      })(),
    };
  };

  // Support unified top-level `shots` (Master Blueprint v4/v5), backward-compatible `content.shots`,
  // and direct v5 storyboard JSON `scenes[]` (unwrapping `customAnim.blueprintShot` when present)
  const rawShots = Array.isArray(obj.shots)
    ? obj.shots
    : Array.isArray(rawContent.shots)
      ? rawContent.shots
      : Array.isArray(obj.scenes)
        ? obj.scenes.map((sc) => {
            if (sc && typeof sc === 'object' && !Array.isArray(sc)) {
              const scRec = sc as Record<string, unknown>;
              const customAnim =
                scRec.customAnim && typeof scRec.customAnim === 'object'
                  ? (scRec.customAnim as Record<string, unknown>)
                  : null;
              const bp =
                customAnim?.blueprintShot && typeof customAnim.blueprintShot === 'object'
                  ? (customAnim.blueprintShot as Record<string, unknown>)
                  : null;
              if (bp) {
                const derivedBpNarr =
                  (typeof scRec.narration === 'string' && scRec.narration.trim()) ||
                  (typeof bp.narration === 'string' && bp.narration.trim()) ||
                  deriveNarrationFromDialogueTurns(bp.dialogueTurns ?? scRec.dialogueTurns) ||
                  (typeof scRec.caption === 'string' && scRec.caption.trim()) ||
                  '';
                return {
                  ...bp,
                  narration: derivedBpNarr,
                  captionText: scRec.caption || bp.captionText,
                  durationSec: scRec.durationSec ?? scRec.duration_sec ?? bp.durationSec,
                  ...(scRec.title && !bp.title ? { title: scRec.title } : {}),
                };
              }
            }
            return sc;
          })
        : undefined;

  const normalizedShots: BlueprintShotSpec[] | undefined = rawShots
    ?.filter((s) => s && typeof s === 'object' && !Array.isArray(s))
    .map((s, idx) => {
      const rec = s as Record<string, unknown>;
      const derivedTurnNarration = deriveNarrationFromDialogueTurns(rec.dialogueTurns);
      const dialogueText =
        typeof rec.dialogue === 'string' && rec.dialogue.trim() ? rec.dialogue.trim() : undefined;
      const narration =
        typeof rec.narration === 'string' && rec.narration.trim()
          ? rec.narration.trim()
          : derivedTurnNarration
            ? derivedTurnNarration
            : dialogueText
              ? dialogueText
              : typeof rec.captionText === 'string' && rec.captionText.trim()
                ? rec.captionText.trim()
                : typeof rec.caption === 'string' && rec.caption.trim()
                  ? rec.caption.trim()
                  : typeof rec.text === 'string' && rec.text.trim()
                    ? rec.text.trim()
                    : '';

      const captionText =
        typeof rec.captionText === 'string' && rec.captionText.trim()
          ? rec.captionText.trim()
          : typeof rec.caption === 'string' && rec.caption.trim()
            ? rec.caption.trim()
            : undefined;

      // Universal word-count duration auto-clamp (~2.3 words/sec, bounded 2.8s–15.0s)
      // Prevents rushed/clipped voiceovers when an external AI outputs too-short durations
      const spokenForDuration =
        narration && dialogueText && narration !== dialogueText
          ? `${narration} ${dialogueText}`
          : narration;
      const spokenWordCount = spokenForDuration
        .replace(/\[[^\]]*\]|<[^>]+>/g, ' ')
        .trim()
        .split(/\s+/)
        .filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
      const wordFitDurationSec =
        spokenWordCount > 0
          ? Number(
              Math.max(
                BLUEPRINT_CONTRACT_BOUNDS.durationSec.min,
                Math.min(BLUEPRINT_CONTRACT_BOUNDS.durationSec.max, spokenWordCount / 2.3),
              ).toFixed(2),
            )
          : undefined;

      let durationSec: number | undefined;
      const rawDur = rec.durationSec ?? rec.duration_sec ?? rec.duration;
      if (typeof rawDur === 'number' && Number.isFinite(rawDur)) {
        // Strictly preserve explicit authored durationSec (including fast cuts down to 0.25s; never stretch via word-count pacing)
        const clampedDur = Math.max(
          0.25,
          Math.min(BLUEPRINT_CONTRACT_BOUNDS.durationSec.max, Number(rawDur.toFixed(2))),
        );
        durationSec = clampedDur;
        if (clampedDur < 1.0) {
          warnings.push(
            `Shot #${idx + 1} uses short explicit durationSec=${clampedDur}s (preserved for fast-cut / synced audio timing).`,
          );
        }
      } else if (wordFitDurationSec !== undefined) {
        durationSec = wordFitDurationSec;
      }

      const rawSpeakerStr = typeof rec.speaker === 'string' ? rec.speaker.trim() : '';
      const rawSpeakerLower = rawSpeakerStr.toLowerCase();
      const rawSpeaker: 'male' | 'female' | undefined =
        rawSpeakerLower === 'male' ? 'male' : rawSpeakerLower === 'female' ? 'female' : undefined;
      const speakerIdFromSpeakerField =
        rawSpeakerStr &&
        rawSpeakerLower !== 'male' &&
        rawSpeakerLower !== 'female' &&
        rawSpeakerLower !== 'narrator'
          ? rawSpeakerStr
          : '';
      const isNarrator = Boolean(
        rec.isNarrator === true || rec.narratorVoiceOverride === true || rec.narratorOverride === true,
      );

      const hasBlueprintVisualFields = Boolean(
        rec.sceneType !== undefined ||
          rec.background !== undefined ||
          rec.customScenePrompt !== undefined ||
          Array.isArray(rec.backgroundShapes) ||
          Array.isArray(rec.characters) ||
          Array.isArray(rec.props) ||
          rec.dialogue !== undefined ||
          rec.emotion !== undefined ||
          rec.audioMood !== undefined ||
          rec.horses !== undefined ||
          rec.crowd !== undefined ||
          rec.cameraMove !== undefined ||
          rec.cameraAngle !== undefined ||
          rec.lightingMood !== undefined ||
          rec.ambientEffect !== undefined ||
          rec.transition !== undefined ||
          rec.leftText !== undefined ||
          rec.rightText !== undefined ||
          Array.isArray(rec.items),
      );

      const sceneType =
        rec.sceneType !== undefined
          ? sanitizeBlueprintSceneType(rec.sceneType)
          : hasBlueprintVisualFields
            ? 'cartoon_story'
            : undefined;
      const recBgObj =
        rec.background && typeof rec.background === 'object' && !Array.isArray(rec.background)
          ? (rec.background as Record<string, unknown>)
          : null;
      const hasShotAtmoBg = Boolean(
        rec.skyTop ??
          rec.sky_top ??
          rec.skyBottom ??
          rec.sky_bottom ??
          rec.horizonColor ??
          rec.horizon_color ??
          rec.groundColor ??
          rec.ground_color ??
          rec.terrainStyle ??
          rec.terrain_style ??
          rec.sunPosition ??
          rec.sun_position ??
          recBgObj?.skyTop ??
          recBgObj?.sky_top ??
          recBgObj?.skyBottom ??
          recBgObj?.sky_bottom ??
          recBgObj?.horizonColor ??
          recBgObj?.horizon_color ??
          recBgObj?.groundColor ??
          recBgObj?.ground_color ??
          recBgObj?.terrainStyle ??
          recBgObj?.terrain_style ??
          recBgObj?.sunPosition ??
          recBgObj?.sun_position,
      );
      const hasShotObjBgVisuals = Boolean(
        recBgObj &&
          (hasShotAtmoBg ||
            recBgObj.canvasBaseColor ||
            recBgObj.canvasGradient ||
            Array.isArray(recBgObj.customShapes) ||
            Array.isArray(recBgObj.backgroundShapes) ||
            Array.isArray(recBgObj.shapes) ||
            Array.isArray(recBgObj.layers)),
      );
      const background = recBgObj
        ? typeof recBgObj.background === 'string' && recBgObj.background.trim()
          ? sanitizeBlueprintBackground(recBgObj.background)
          : hasShotObjBgVisuals
            ? ('blank_canvas' as const)
            : sanitizeBlueprintBackground(rec.background)
        : rec.background !== undefined
          ? sanitizeBlueprintBackground(rec.background)
          : hasShotAtmoBg
            ? ('blank_canvas' as const)
            : rec.customScenePrompt !== undefined
              ? 'custom'
              : hasBlueprintVisualFields
                ? 'minimal_studio'
                : undefined;

      const rawExplicitScenePrompt =
        typeof rec.customScenePrompt === 'string' && rec.customScenePrompt.trim()
          ? rec.customScenePrompt.trim().slice(0, 140)
          : typeof rec.scenePrompt === 'string' && rec.scenePrompt.trim()
            ? rec.scenePrompt.trim().slice(0, 140)
            : typeof rec.locationPrompt === 'string' && rec.locationPrompt.trim()
              ? rec.locationPrompt.trim().slice(0, 140)
              : undefined;
      const rawBgText = typeof rec.background === 'string' ? rec.background.trim() : '';
      const rawBgNorm = rawBgText.toLowerCase().replace(/[\s-]+/g, '_');
      const customScenePrompt =
        rawExplicitScenePrompt ||
        (background === 'custom' &&
        rawBgText &&
        rawBgNorm !== 'custom' &&
        rawBgNorm !== 'custom_bg' &&
        rawBgNorm !== 'custom_background' &&
        rawBgNorm !== 'custom_scene'
          ? rawBgText.slice(0, 140)
          : undefined);

      let rawTurnSpeakerId = '';
      if (Array.isArray(rec.dialogueTurns)) {
        for (const rt of rec.dialogueTurns) {
          if (!rt || typeof rt !== 'object' || Array.isArray(rt)) continue;
          const tr = rt as Record<string, unknown>;
          const cand =
            (typeof tr.speakerCharacterId === 'string' && tr.speakerCharacterId.trim()) ||
            (typeof tr.speakerId === 'string' && tr.speakerId.trim()) ||
            '';
          if (cand && cand.toLowerCase() !== 'narrator') {
            rawTurnSpeakerId = cand;
            break;
          }
        }
      }
      const rawSpeakerCharId =
        typeof rec.speakerCharacterId === 'string' && rec.speakerCharacterId.trim()
          ? rec.speakerCharacterId
          : typeof rec.speaker_character_id === 'string' && rec.speaker_character_id.trim()
            ? rec.speaker_character_id
            : speakerIdFromSpeakerField || rawTurnSpeakerId;
      const speakerCharacterId = rawSpeakerCharId
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || undefined;

      const shotEmotion =
        typeof rec.emotion === 'string' && rec.emotion.trim() ? rec.emotion.trim().slice(0, 40) : undefined;

      const rawChars = Array.isArray(rec.characters)
        ? rec.characters
        : rec.character
          ? [rec.character]
          : undefined;
      let characters = rawChars
        ?.map((c, cIdx) => sanitizeBlueprintCharacter(c, cIdx))
        .filter((c): c is BlueprintCharacterSpec => Boolean(c))
        .map((c) => applyDirectorEmotionToCharacter(c, shotEmotion))
        .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxCharactersPerShot);

      // Hydrate default character ONLY when `characters` was omitted (NOT explicitly set to `[]`)
      // and NEVER inject unsolicited Acharya Ji onto blank_canvas / custom-shape / non-Vedic shots!
      const explicitlyProvidedCharsArray = Array.isArray(rawChars);
      const hasCustomBackdropVisuals =
        background === 'blank_canvas' ||
        (Array.isArray(rec.backgroundShapes) && rec.backgroundShapes.length > 0) ||
        (Array.isArray(rec.layers) && rec.layers.length > 0) ||
        typeof rec.backgroundAssetRef === 'string';
      if (!explicitlyProvidedCharsArray && (!characters || characters.length === 0)) {
        const assetsRec =
          obj.assets && typeof obj.assets === 'object' && !Array.isArray(obj.assets)
            ? (obj.assets as Record<string, unknown>)
            : null;
        const assetCharsRaw = assetsRec && Array.isArray(assetsRec.characters)
          ? assetsRec.characters
          : [];
        const assetChars = assetCharsRaw
          .map((c, cIdx) => sanitizeBlueprintCharacter(c, cIdx))
          .filter((c): c is BlueprintCharacterSpec => Boolean(c));

        const matchedAssetChar = speakerCharacterId
          ? assetChars.find((ac) => {
              const key = (ac.characterId || ac.id || ac.name || '')
                .toLowerCase()
                .trim()
                .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
                .replace(/^_+|_+$/g, '');
              return key === speakerCharacterId || key.includes(speakerCharacterId) || speakerCharacterId.includes(key);
            })
          : undefined;

        const isExplicitVedicShot =
          !hasCustomBackdropVisuals &&
          (sceneType === 'vedic_frame' || background === 'temple');
        const isAcharyaSpeaker = Boolean(
          speakerCharacterId &&
            /(acharya|pandit|guru|sage|swami|rishi|shastri)/i.test(speakerCharacterId),
        );
        const isFemaleSeekerSpeaker = Boolean(
          speakerCharacterId &&
            /(seeker|shishya|priya|ananya|meera|female|woman|girl|lady)/i.test(speakerCharacterId),
        );

        if (matchedAssetChar) {
          characters = [
            {
              ...matchedAssetChar,
              action: matchedAssetChar.action || 'speaking',
              position: Array.isArray(rec.props) && rec.props.length > 0 ? 'left' : 'center',
            },
          ];
        } else if (!hasCustomBackdropVisuals && (isAcharyaSpeaker || isFemaleSeekerSpeaker || (isExplicitVedicShot && !isNarrator))) {
          const isHindiText = /[\u0900-\u097F]/.test(`${narration} ${captionText || ''}`);
          const hasRightProp =
            sceneType === 'comparison_card' ||
            sceneType === 'checklist' ||
            sceneType === 'diagram' ||
            (Array.isArray(rec.props) && rec.props.length > 0);
          if (isFemaleSeekerSpeaker) {
            characters = [
              {
                id: speakerCharacterId || 'seeker_1',
                characterId: speakerCharacterId || 'seeker_1',
                characterPreset: 'female_seeker',
                name: isHindiText ? 'जिज्ञासु' : 'Seeker',
                role: 'seeker',
                style: 'illustrated',
                position: hasRightProp ? 'left' : 'center',
                pose: 'standing',
                action: 'speaking',
                expression: 'thinking',
                scale: 1.0,
                voiceProfile: 'female_warm',
                appearance: {
                  gender: 'female',
                  ageGroup: 'adult',
                  outfitType: 'saree',
                  beardStyle: 'none',
                },
              },
            ];
          } else if (isAcharyaSpeaker || isExplicitVedicShot) {
            characters = [
              {
                id: speakerCharacterId || 'acharya_ji',
                characterId: speakerCharacterId || 'acharya_ji',
                characterPreset: 'vedic_acharya',
                name: isHindiText ? 'आचार्य जी' : 'Acharya Ji',
                role: 'sage',
                style: 'illustrated',
                position: hasRightProp ? 'left' : 'center',
                pose: 'standing',
                action: 'speaking',
                expression: 'calm',
                handGesture: 'explaining',
                scale: 1.08,
                voiceProfile: 'male_elder',
                appearance: {
                  gender: 'male',
                  ageGroup: 'elder',
                  outfitType: 'kurta',
                  beardStyle: 'none',
                  accessory: 'tilak',
                },
              },
            ];
          }
        }
      }

      if (characters && characters.length === 1 && !rawChars?.[0]?.['position']) {
        // Default single character to center unless a card/prop sits on the right
        const hasRightElement =
          sceneType === 'comparison_card' ||
          sceneType === 'checklist' ||
          sceneType === 'diagram' ||
          (Array.isArray(rec.props) && rec.props.length > 0);
        characters[0].position = hasRightElement ? 'left' : 'center';
      }

      // Character-Gender Voice Lock: auto-align shot.speaker to character gender unless isNarrator override is set
      const inferCharGender = (c: BlueprintCharacterSpec): 'male' | 'female' | 'neutral' => {
        if (c.appearance?.gender === 'male' || c.appearance?.gender === 'female') {
          return c.appearance.gender;
        }
        if (c.appearance?.outfitType === 'saree') return 'female';
        if (c.appearance?.beardStyle && c.appearance.beardStyle !== 'none') return 'male';
        if (c.role === 'sage') return 'male';
        const nm = (c.name || '').toLowerCase();
        if (
          /\b(priya|ananya|meera|kavya|sita|radha|pooja|neha|riya|sunita|anita|nisha|divya|shreya|aarti|lakshmi|rani|devi|girl|woman|mother|mom|maa|didi|aunt|madam|ms|mrs)\b/.test(
            nm,
          )
        ) {
          return 'female';
        }
        if (
          /\b(acharya|pandit|guru|swami|rishi|aarav|rahul|rohan|vikram|arjun|kabir|raj|dev|mohan|krishna|ram|shiva|amit|rohit|aditya|suresh|ramesh|boy|man|father|dad|papa|dada|uncle|sir|mr)\b/.test(
            nm,
          )
        ) {
          return 'male';
        }
        return 'neutral';
      };

      let speaker: 'male' | 'female' | undefined = rawSpeaker;
      let resolvedSpeakerCharacterId = speakerCharacterId;
      if (!isNarrator && characters && characters.length > 0) {
        const genders = characters.map((c) => inferCharGender(c));
        const hasMale = genders.includes('male');
        const hasFemale = genders.includes('female');
        if (!resolvedSpeakerCharacterId) {
          const activeSpk =
            characters.find((c) => c.action === 'speaking' || c.action === 'explaining') ||
            (characters.length === 1 ? characters[0] : undefined);
          const rawInferred = activeSpk ? activeSpk.characterId || activeSpk.id || '' : '';
          const normInferred = rawInferred
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 40);
          if (normInferred) resolvedSpeakerCharacterId = normInferred;
        }
        if (resolvedSpeakerCharacterId) {
          const matchedSpkIdx = characters.findIndex((c) => {
            const cKey = (c.characterId || c.id || c.name || '')
              .toLowerCase()
              .trim()
              .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
              .replace(/^_+|_+$/g, '');
            return cKey === resolvedSpeakerCharacterId;
          });
          if (matchedSpkIdx >= 0) {
            const matchedGender = genders[matchedSpkIdx];
            if (matchedGender === 'male' || matchedGender === 'female') {
              speaker = matchedGender;
            }
          }
        }
        if (!speaker || (!resolvedSpeakerCharacterId && hasMale !== hasFemale)) {
          if (hasMale && !hasFemale) {
            speaker = 'male';
          } else if (hasFemale && !hasMale) {
            speaker = 'female';
          } else if (hasMale && hasFemale && !speaker) {
            const activeIdx = characters.findIndex(
              (c) => c.action === 'speaking' || c.action === 'explaining',
            );
            const activeGender = activeIdx >= 0 ? genders[activeIdx] : genders[0];
            if (activeGender === 'male' || activeGender === 'female') {
              speaker = activeGender;
            }
          }
        }
      }

      const rawProps = Array.isArray(rec.props)
        ? rec.props
        : rec.prop
          ? [rec.prop]
          : undefined;
      const props = rawProps
        ?.map((p, pIdx) => sanitizeBlueprintProp(p, pIdx))
        .filter((p): p is BlueprintPropSpec => Boolean(p))
        .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxPropsPerShot);

      const cameraObj =
        rec.camera && typeof rec.camera === 'object' && !Array.isArray(rec.camera)
          ? (rec.camera as Record<string, unknown>)
          : null;
      const rawCameraMove =
        rec.cameraMove ??
        rec.camera_move ??
        cameraObj?.cameraMove ??
        cameraObj?.move ??
        (typeof rec.camera === 'string' ? rec.camera : undefined);
      const cameraMove =
        typeof rawCameraMove === 'string' && rawCameraMove.trim()
          ? rawCameraMove.trim().toLowerCase().replace(/[\s-]+/g, '_')
          : undefined;

      const rawCameraAngle = String(
        rec.cameraAngle ??
          rec.camera_angle ??
          cameraObj?.cameraAngle ??
          cameraObj?.angle ??
          '',
      )
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const validCameraAngles: BlueprintCameraAngle[] = [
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
      const cameraAngle: BlueprintCameraAngle | undefined = validCameraAngles.includes(rawCameraAngle as BlueprintCameraAngle)
        ? (rawCameraAngle as BlueprintCameraAngle)
        : rawCameraAngle === 'closeup' || rawCameraAngle === 'close'
          ? 'close_up'
          : rawCameraAngle === 'ots' || rawCameraAngle.includes('shoulder')
            ? 'over_shoulder'
            : rawCameraAngle === 'low'
              ? 'low_angle'
              : rawCameraAngle === 'low_hero' || rawCameraAngle === 'hero_angle' || rawCameraAngle === 'low_angle_hero'
                ? 'low_angle_hero'
                : rawCameraAngle === 'bird_eye' ||
                    rawCameraAngle === 'birds_eye' ||
                    rawCameraAngle === 'top_down' ||
                    rawCameraAngle === 'drone' ||
                    rawCameraAngle === 'drone_shot'
                  ? 'top_bird_eye'
                  : rawCameraAngle === 'high' || rawCameraAngle === 'high_angle'
                    ? 'high_angle'
                    : rawCameraAngle === 'dutch' || rawCameraAngle === 'canted' || rawCameraAngle === 'dutch_tilt'
                      ? 'dutch_tilt'
                      : rawCameraAngle === 'orbit_360' || rawCameraAngle === '360_orbit' || rawCameraAngle === 'orbit'
                        ? 'orbit360'
                        : rawCameraAngle === 'eye' || rawCameraAngle === 'eye_level'
                          ? 'eye_level'
                          : undefined;

      const rawCameraZoom = rec.cameraZoom ?? rec.camera_zoom ?? cameraObj?.cameraZoom ?? cameraObj?.zoom;
      const cameraZoom =
        typeof rawCameraZoom === 'number' && Number.isFinite(rawCameraZoom)
          ? Number(Math.max(0.6, Math.min(3.5, rawCameraZoom)).toFixed(2))
          : undefined;

      const rawFocusTarget = String(rec.focusTarget ?? rec.focus_target ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      const validFocusTargets: BlueprintFocusTarget[] = ['left', 'center', 'right', 'prop'];
      const focusTarget: BlueprintFocusTarget | undefined = validFocusTargets.includes(rawFocusTarget as BlueprintFocusTarget)
        ? (rawFocusTarget as BlueprintFocusTarget)
        : undefined;

      const rawLightingMood = String(rec.lightingMood ?? rec.lighting_mood ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      const validLightingMoods: BlueprintLightingMood[] = ['auto', 'daylight', 'golden_hour', 'dramatic_night', 'neon', 'divine_glow'];
      const lightingMood: BlueprintLightingMood | undefined = validLightingMoods.includes(rawLightingMood as BlueprintLightingMood)
        ? (rawLightingMood as BlueprintLightingMood)
        : rawLightingMood === 'night' || rawLightingMood === 'dramatic'
          ? 'dramatic_night'
          : rawLightingMood === 'golden' || rawLightingMood === 'sunset' || rawLightingMood === 'sunrise'
            ? 'golden_hour'
            : rawLightingMood === 'divine' || rawLightingMood === 'sacred'
              ? 'divine_glow'
              : rawLightingMood === 'day' || rawLightingMood === 'bright'
                ? 'daylight'
                : undefined;

      const rawShotLighting =
        rec.lighting && typeof rec.lighting === 'object'
          ? (rec.lighting as Record<string, unknown>)
          : null;
      const shotVolumetricLayers =
        typeof rawShotLighting?.volumetricLayers === 'number' &&
        Number.isFinite(rawShotLighting.volumetricLayers)
          ? Math.max(0, Math.min(6, Math.round(rawShotLighting.volumetricLayers)))
          : undefined;
      const shotGlowIntensity =
        typeof rawShotLighting?.glowIntensity === 'number' &&
        Number.isFinite(rawShotLighting.glowIntensity)
          ? Math.max(0.2, Math.min(1.5, Number(rawShotLighting.glowIntensity.toFixed(2))))
          : undefined;
      const shotKeyColorNorm =
        typeof rawShotLighting?.keyColor === 'string' && rawShotLighting.keyColor.trim()
          ? normalizeSixDigitHexAndOpacity(rawShotLighting.keyColor, '#FFF8E1', 1)
          : undefined;
      const shotKeyIntensity =
        typeof rawShotLighting?.keyIntensity === 'number' && Number.isFinite(rawShotLighting.keyIntensity)
          ? Number(Math.max(0, Math.min(1, rawShotLighting.keyIntensity)).toFixed(2))
          : shotKeyColorNorm && shotKeyColorNorm.opacity < 0.999
            ? Number(shotKeyColorNorm.opacity.toFixed(2))
            : undefined;
      const shotRimColorNorm =
        typeof rawShotLighting?.rimColor === 'string' && rawShotLighting.rimColor.trim()
          ? normalizeSixDigitHexAndOpacity(rawShotLighting.rimColor, '#FFFBEB', 1)
          : undefined;
      const shotRimIntensity =
        typeof rawShotLighting?.rimIntensity === 'number' && Number.isFinite(rawShotLighting.rimIntensity)
          ? Number(Math.max(0, Math.min(1, rawShotLighting.rimIntensity)).toFixed(2))
          : shotRimColorNorm && shotRimColorNorm.opacity < 0.999
            ? Number(shotRimColorNorm.opacity.toFixed(2))
            : undefined;
      const shotTwoToneOpacity =
        typeof rawShotLighting?.twoToneOpacity === 'number' && Number.isFinite(rawShotLighting.twoToneOpacity)
          ? Number(Math.max(0, Math.min(0.35, rawShotLighting.twoToneOpacity)).toFixed(2))
          : undefined;
      const shotHeroOnlyRim =
        typeof rawShotLighting?.heroOnlyRim === 'boolean' ? rawShotLighting.heroOnlyRim : undefined;
      const shotLighting =
        shotVolumetricLayers !== undefined ||
        shotGlowIntensity !== undefined ||
        shotKeyColorNorm !== undefined ||
        shotKeyIntensity !== undefined ||
        shotRimColorNorm !== undefined ||
        shotRimIntensity !== undefined ||
        shotTwoToneOpacity !== undefined ||
        shotHeroOnlyRim !== undefined
          ? {
              ...(shotVolumetricLayers !== undefined ? { volumetricLayers: shotVolumetricLayers } : {}),
              ...(shotGlowIntensity !== undefined ? { glowIntensity: shotGlowIntensity } : {}),
              ...(shotKeyColorNorm ? { keyColor: shotKeyColorNorm.hex } : {}),
              ...(shotKeyIntensity !== undefined ? { keyIntensity: shotKeyIntensity } : {}),
              ...(shotRimColorNorm ? { rimColor: shotRimColorNorm.hex } : {}),
              ...(shotRimIntensity !== undefined ? { rimIntensity: shotRimIntensity } : {}),
              ...(shotTwoToneOpacity !== undefined ? { twoToneOpacity: shotTwoToneOpacity } : {}),
              ...(shotHeroOnlyRim !== undefined ? { heroOnlyRim: shotHeroOnlyRim } : {}),
            }
          : undefined;

      const rawAmbientEffect = String(rec.ambientEffect ?? rec.ambient_effect ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      const validAmbientEffects: BlueprintAmbientEffect[] = [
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
      const ambientEffect: BlueprintAmbientEffect | undefined = validAmbientEffects.includes(rawAmbientEffect as BlueprintAmbientEffect)
        ? (rawAmbientEffect as BlueprintAmbientEffect)
        : rawAmbientEffect === 'dust' || rawAmbientEffect === 'sunbeams'
          ? 'sun_dust'
          : rawAmbientEffect === 'flower_petals'
            ? 'petals'
            : rawAmbientEffect === 'flowers' || rawAmbientEffect === 'flower_rain' || rawAmbientEffect === 'pushpa_varsha'
              ? 'flower_shower'
              : rawAmbientEffect === 'thunder' || rawAmbientEffect === 'storm' || rawAmbientEffect === 'thunderstorm'
                ? 'lightning'
                : rawAmbientEffect === 'firefly' || rawAmbientEffect === 'glowworms' || rawAmbientEffect === 'jugnu'
                  ? 'fireflies'
                  : rawAmbientEffect === 'aura' || rawAmbientEffect === 'divine_rays' || rawAmbientEffect === 'god_rays'
                    ? 'divine_aura'
                    : rawAmbientEffect === 'celebration' || rawAmbientEffect === 'party'
                      ? 'confetti'
                      : rawAmbientEffect === 'fog' || rawAmbientEffect === 'haze'
                        ? 'mist'
                        : rawAmbientEffect === 'action_lines' || rawAmbientEffect === 'speedlines'
                          ? 'speed_lines'
                          : undefined;

      const transition: BlueprintTransitionType | undefined = mapDirectorTransition(
        rec.transition ?? rec.shotTransition,
      );

      const rawItems = Array.isArray(rec.items)
        ? rec.items
        : Array.isArray(rec.points)
          ? rec.points
          : Array.isArray(rec.bullets)
            ? rec.bullets
            : undefined;
      const cleanedItems = rawItems
        ?.map((it) => (typeof it === 'string' ? it.trim().slice(0, 84) : ''))
        .filter(Boolean)
        .slice(0, 5);
      // Anti-empty-card guard: never attach empty arrays/strings, while preserving authored non-empty card/comparison data on custom scenes
      const items = cleanedItems && cleanedItems.length > 0 ? cleanedItems : undefined;

      const leftLabel =
        typeof rec.leftLabel === 'string' && rec.leftLabel.trim()
          ? rec.leftLabel.trim().slice(0, 32)
          : undefined;
      const leftText =
        typeof rec.leftText === 'string' && rec.leftText.trim()
          ? rec.leftText.trim().slice(0, 96)
          : undefined;
      const rightLabel =
        typeof rec.rightLabel === 'string' && rec.rightLabel.trim()
          ? rec.rightLabel.trim().slice(0, 32)
          : undefined;
      const rightText =
        typeof rec.rightText === 'string' && rec.rightText.trim()
          ? rec.rightText.trim().slice(0, 96)
          : undefined;

      const rawHouses = Array.isArray(rec.houses)
        ? rec.houses
            .map((h) => Number(h))
            .filter((h) => Number.isInteger(h) && h >= 1 && h <= 12)
            .slice(0, 6)
        : undefined;

      const rawSfxCue = String(rec.sfx ?? rec.sfxCue ?? rec.sfx_cue ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      const validSfxCues: BlueprintShotSfxCue[] = [
        'temple_bell',
        'thunder',
        'whoosh',
        'sword',
        'wind',
        'sparkle',
        'footsteps',
        'bell',
        'chime',
        'pop',
        'none',
      ];
      const sfxCue: BlueprintShotSfxCue | undefined = validSfxCues.includes(rawSfxCue as BlueprintShotSfxCue)
        ? (rawSfxCue as BlueprintShotSfxCue)
        : undefined;
      const rawSfxVolume = rec.sfxVolume ?? rec.sfx_volume;
      const sfxVolume =
        typeof rawSfxVolume === 'number' && Number.isFinite(rawSfxVolume)
          ? Number(Math.max(0, Math.min(1, rawSfxVolume)).toFixed(3))
          : undefined;
      const rawShotSpeakerGender = String(rec.speakerGender ?? rec.speaker_gender ?? '').trim().toLowerCase();
      const speakerGender: 'male' | 'female' | undefined =
        rawShotSpeakerGender === 'male' || rawShotSpeakerGender === 'female'
          ? rawShotSpeakerGender
          : undefined;
      const rawShotVoicePitch = rec.voicePitch ?? rec.voice_pitch;
      const shotVoicePitch =
        typeof rawShotVoicePitch === 'number' && Number.isFinite(rawShotVoicePitch)
          ? Number(Math.max(0.65, Math.min(1.45, rawShotVoicePitch)).toFixed(3))
          : undefined;
      const rawShotVoiceRate = rec.voiceRate ?? rec.voice_rate;
      const shotVoiceRate =
        typeof rawShotVoiceRate === 'number' && Number.isFinite(rawShotVoiceRate)
          ? Number(Math.max(0.8, Math.min(1.25, rawShotVoiceRate)).toFixed(3))
          : undefined;

      const backgroundShapes = sanitizeCustomShapes(
        rec.backgroundShapes ??
          rec.bgShapes ??
          rec.customBackgroundShapes ??
          recBgObj?.backgroundShapes ??
          recBgObj?.customShapes ??
          recBgObj?.shapes,
        'background',
        `shot #${idx + 1} backgroundShapes`,
      );

      // Strict empty-card prevention: never allow empty diagram/checklist/comparison_card to render placeholder boxes
      const effectiveSceneType: BlueprintSceneType | undefined =
        sceneType === 'diagram' && (!items || items.length < 2)
          ? 'cartoon_story'
          : sceneType === 'checklist' && (!items || items.length < 2)
            ? 'cartoon_story'
            : sceneType === 'comparison_card' && (!leftText || !rightText)
              ? 'cartoon_story'
              : sceneType;

      const rawDepthPreset = String(rec.depthPreset ?? rec.depth_preset ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
      const validDepthPresets: BlueprintDepthPreset[] = [
        'flat_2d',
        'subtle_parallax',
        'cinema_25d',
        'deep_diorama',
        'isometric_stage',
      ];
      const depthPreset: BlueprintDepthPreset | undefined = validDepthPresets.includes(
        rawDepthPreset as BlueprintDepthPreset,
      )
        ? (rawDepthPreset as BlueprintDepthPreset)
        : undefined;

      const rawEasing = String(rec.easing ?? rec.motionEasing ?? '')
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const validEasings: BlueprintMotionEasing[] = [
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
      const easing: BlueprintMotionEasing | undefined = validEasings.includes(
        rawEasing as BlueprintMotionEasing,
      )
        ? (rawEasing as BlueprintMotionEasing)
        : undefined;

      const captionAutoShrink =
        typeof rec.captionAutoShrink === 'boolean'
          ? rec.captionAutoShrink
          : typeof rec.auto_shrink === 'boolean'
            ? rec.auto_shrink
            : undefined;

      const rawHoldEndSec = rec.holdEndSec ?? rec.hold_end_sec;
      const holdEndSec =
        typeof rawHoldEndSec === 'number' && Number.isFinite(rawHoldEndSec)
          ? Number(Math.max(0, Math.min(4.0, rawHoldEndSec)).toFixed(3))
          : undefined;
      const hideHud =
        typeof rec.hideHud === 'boolean'
          ? rec.hideHud
          : typeof rec.hide_hud === 'boolean'
            ? rec.hide_hud
            : undefined;
      const hasExplicitEmptyTitle =
        (typeof rec.title === 'string' && rec.title.trim() === '') ||
        rec.title === null;
      const hideTitle =
        typeof rec.hideTitle === 'boolean'
          ? rec.hideTitle
          : typeof rec.hide_title === 'boolean'
            ? rec.hide_title
            : hasExplicitEmptyTitle
              ? true
              : undefined;
      const rawCaptionX = rec.captionX ?? rec.caption_x;
      const captionX =
        typeof rawCaptionX === 'number' && Number.isFinite(rawCaptionX)
          ? Number(Math.max(0.08, Math.min(0.92, rawCaptionX)).toFixed(3))
          : undefined;
      const rawCaptionY = rec.captionY ?? rec.caption_y;
      const captionY =
        typeof rawCaptionY === 'number' && Number.isFinite(rawCaptionY)
          ? Number(Math.max(0.10, Math.min(0.94, rawCaptionY)).toFixed(3))
          : undefined;
      const rawCaptionWidth = rec.captionWidth ?? rec.caption_width;
      const captionWidth =
        typeof rawCaptionWidth === 'number' && Number.isFinite(rawCaptionWidth)
          ? Number(Math.max(0.30, Math.min(0.96, rawCaptionWidth)).toFixed(3))
          : undefined;
      const rawCaptionAlign = String(rec.captionAlign ?? rec.caption_align ?? '').trim().toLowerCase();
      const captionAlign: BlueprintCaptionAlign | undefined =
        rawCaptionAlign === 'left' || rawCaptionAlign === 'center' || rawCaptionAlign === 'right'
          ? rawCaptionAlign
          : undefined;
      const captionVariant: BlueprintCaptionVariant | undefined = normalizeBlueprintCaptionVariant(
        rec.captionVariant ?? rec.caption_variant,
      );
      const captionBgColor = sanitizeBlueprintColorValue(
        rec.captionBgColor ?? rec.caption_bg_color,
        true,
      );
      const captionTextColor = sanitizeBlueprintColorValue(
        rec.captionTextColor ?? rec.caption_text_color,
        false,
      );
      const captionHighlightColor = sanitizeBlueprintColorValue(
        rec.captionHighlightColor ?? rec.caption_highlight_color,
        false,
      );
      const captionBorderColor = sanitizeBlueprintColorValue(
        rec.captionBorderColor ?? rec.caption_border_color,
        true,
      );
      const rawCaptionBorderRadius = rec.captionBorderRadius ?? rec.caption_border_radius;
      const captionBorderRadius =
        typeof rawCaptionBorderRadius === 'number' && Number.isFinite(rawCaptionBorderRadius)
          ? Number(Math.max(0, Math.min(48, rawCaptionBorderRadius)).toFixed(1))
          : undefined;
      const rawCaptionFontSize = rec.captionFontSize ?? rec.caption_font_size;
      const captionFontSize =
        typeof rawCaptionFontSize === 'number' && Number.isFinite(rawCaptionFontSize)
          ? Number(
              (rawCaptionFontSize <= 3
                ? Math.max(0.6, Math.min(1.8, rawCaptionFontSize))
                : Math.max(14, Math.min(72, rawCaptionFontSize))
              ).toFixed(2),
            )
          : undefined;
      const captionStrokeColor = sanitizeBlueprintColorValue(
        rec.captionStrokeColor ?? rec.caption_stroke_color,
        false,
      );
      const rawCaptionStrokeWidth = rec.captionStrokeWidth ?? rec.caption_stroke_width;
      const captionStrokeWidth =
        typeof rawCaptionStrokeWidth === 'number' && Number.isFinite(rawCaptionStrokeWidth)
          ? Number(Math.max(0.5, Math.min(14, rawCaptionStrokeWidth)).toFixed(2))
          : undefined;
      const textOutline =
        typeof rec.textOutline === 'boolean'
          ? rec.textOutline
          : typeof rec.text_outline === 'boolean'
            ? rec.text_outline
            : undefined;
      const autoFocusSpeaker =
        typeof rec.autoFocusSpeaker === 'boolean'
          ? rec.autoFocusSpeaker
          : typeof rec.auto_focus_speaker === 'boolean'
            ? rec.auto_focus_speaker
            : undefined;
      const rawLightDir = rec.lightDirection ?? rec.light_direction;
      const lightDirection: BlueprintShotSpec['lightDirection'] =
        typeof rawLightDir === 'number' && Number.isFinite(rawLightDir)
          ? Number((((rawLightDir % 360) + 360) % 360).toFixed(1))
          : typeof rawLightDir === 'string' && rawLightDir.trim()
            ? rawLightDir.trim().slice(0, 32)
            : undefined;
      const rawLightDirDeg = rec.lightDirectionDeg ?? rec.light_direction_deg;
      const lightDirectionDeg =
        typeof rawLightDirDeg === 'number' && Number.isFinite(rawLightDirDeg)
          ? Number((((rawLightDirDeg % 360) + 360) % 360).toFixed(1))
          : undefined;
      const splitScreen: BlueprintShotSpec['splitScreen'] = (() => {
        const rawSplit = rec.splitScreen ?? rec.split_screen;
        if (!rawSplit || typeof rawSplit !== 'object' || Array.isArray(rawSplit)) return undefined;
        const sp = rawSplit as Record<string, unknown>;
        const layoutRaw = String(sp.layout || 'vertical').trim().toLowerCase();
        const layout: 'vertical' | 'horizontal' | 'grid' =
          layoutRaw === 'horizontal' || layoutRaw === 'grid' ? layoutRaw : 'vertical';
        const dividerColor = sanitizeBlueprintColorValue(sp.dividerColor ?? sp.divider_color, false);
        const rawDivW = sp.dividerWidth ?? sp.divider_width;
        const dividerWidth =
          typeof rawDivW === 'number' && Number.isFinite(rawDivW)
            ? Number(Math.max(0, Math.min(24, rawDivW)).toFixed(1))
            : undefined;
        const panels = Array.isArray(sp.panels)
          ? sp.panels
              .slice(0, 4)
              .map((rawPanel, pIdx) => {
                if (!rawPanel || typeof rawPanel !== 'object' || Array.isArray(rawPanel)) return null;
                const pRec = rawPanel as Record<string, unknown>;
                const pBaseColor = sanitizeBlueprintColorValue(pRec.canvasBaseColor ?? pRec.canvasColor, false);
                const pGrad = sanitizeBlueprintShapeGradient(pRec.canvasGradient ?? pRec.backdropGradient);
                const pBgShapes = Array.isArray(pRec.backgroundShapes)
                  ? sanitizeBlueprintCustomShapes(pRec.backgroundShapes, 'background')
                  : undefined;
                const pChars = Array.isArray(pRec.characters)
                  ? pRec.characters
                      .map((c, cIdx) => sanitizeBlueprintCharacter(c, cIdx))
                      .filter((c): c is BlueprintCharacterSpec => Boolean(c))
                  : undefined;
                const pProps = Array.isArray(pRec.props)
                  ? pRec.props
                      .map((pr, prIdx) => sanitizeBlueprintProp(pr, prIdx))
                      .filter((pr): pr is BlueprintPropSpec => Boolean(pr))
                  : undefined;
                const pLayers = sanitizeBlueprintCustomLayers(
                  pRec.layers,
                  warnings,
                  `shot #${idx + 1} panel #${pIdx + 1}`,
                );
                const pBgAssetRef =
                  normalizeAssetRefKey(pRec.backgroundAssetRef) ||
                  normalizeAssetRefKey(pRec.backgroundRef) ||
                  normalizeAssetRefKey(pRec.$ref);
                return {
                  ...(typeof pRec.id === 'string' && pRec.id.trim() ? { id: pRec.id.trim().slice(0, 48) } : { id: `panel_${pIdx + 1}` }),
                  ...(typeof pRec.title === 'string' && pRec.title.trim() ? { title: pRec.title.trim().slice(0, 64) } : {}),
                  ...(typeof pRec.background === 'string' && pRec.background.trim()
                    ? { background: pRec.background.trim() as BlueprintBackgroundId }
                    : {}),
                  ...(pBgAssetRef ? { backgroundAssetRef: pBgAssetRef } : {}),
                  ...(pBaseColor ? { canvasBaseColor: pBaseColor } : {}),
                  ...(pGrad ? { canvasGradient: pGrad } : {}),
                  ...(pBgShapes && pBgShapes.length > 0 ? { backgroundShapes: pBgShapes } : {}),
                  ...(pChars && pChars.length > 0 ? { characters: pChars } : {}),
                  ...(pProps && pProps.length > 0 ? { props: pProps } : {}),
                  ...(pLayers && pLayers.length > 0 ? { layers: pLayers } : {}),
                  ...(typeof pRec.cameraZoom === 'number' && Number.isFinite(pRec.cameraZoom)
                    ? { cameraZoom: Number(Math.max(0.6, Math.min(2.5, pRec.cameraZoom)).toFixed(3)) }
                    : {}),
                };
              })
              .filter((p): p is NonNullable<typeof p> => Boolean(p))
          : undefined;
        return {
          layout,
          ...(dividerColor ? { dividerColor } : {}),
          ...(dividerWidth !== undefined ? { dividerWidth } : {}),
          ...(panels && panels.length > 0 ? { panels } : {}),
        };
      })();
      const hasExplicitEmptyCaption =
        (typeof rec.captionText === 'string' && rec.captionText.trim() === '') ||
        (typeof rec.caption === 'string' && rec.caption.trim() === '') ||
        rec.captionText === null;
      const hideCaption =
        typeof rec.hideCaption === 'boolean'
          ? rec.hideCaption
          : typeof rec.hide_caption === 'boolean'
            ? rec.hide_caption
            : typeof rec.hideCaptions === 'boolean'
              ? rec.hideCaptions
              : typeof rec.hide_captions === 'boolean'
                ? rec.hide_captions
                : rec.captionMode === 'off'
                  ? true
                  : hasExplicitEmptyCaption
                    ? true
                    : undefined;

      const layers: BlueprintCustomLayerSpec[] | undefined = sanitizeBlueprintCustomLayers(
        rec.layers ?? recBgObj?.layers,
        warnings,
        `shot #${idx + 1}`,
      );

      const canvasBaseColor = sanitizeBlueprintColorValue(
        rec.canvasBaseColor ?? rec.canvasColor ?? rec.baseColor ?? recBgObj?.canvasBaseColor ?? recBgObj?.canvasColor,
        false,
      );
      const canvasGradient = sanitizeBlueprintShapeGradient(
        rec.canvasGradient ?? rec.backdropGradient ?? recBgObj?.canvasGradient ?? recBgObj?.backdropGradient,
      );
      const backgroundAssetRef =
        normalizeAssetRefKey(rec.backgroundAssetRef) ||
        normalizeAssetRefKey(rec.backgroundRef) ||
        normalizeAssetRefKey(rec.bgAssetRef) ||
        normalizeAssetRefKey(rec.$ref);

      const customOverride: BlueprintShotCustomOverride | undefined =
        rec.customOverride && typeof rec.customOverride === 'object' && !Array.isArray(rec.customOverride)
          ? (rec.customOverride as BlueprintShotCustomOverride)
          : undefined;

      // Guard against empty card boxes: auto-downgrade checklist/diagram/comparison_card to cartoon_story when card data is absent
      const guardedSceneType =
        effectiveSceneType === 'comparison_card' && !leftText && !rightText
          ? 'cartoon_story'
          : (effectiveSceneType === 'checklist' || effectiveSceneType === 'diagram') &&
              (!items || items.length === 0)
            ? 'cartoon_story'
            : effectiveSceneType;
      const hasExplicitCharsArray = Array.isArray(rec.characters);
      const hasExplicitPropsArray = Array.isArray(rec.props);

      const rawRimLight = rec.rimLightIntensity ?? rec.rim_light_intensity;
      const rimLightIntensity =
        typeof rawRimLight === 'number' && Number.isFinite(rawRimLight)
          ? Number(Math.max(0, Math.min(1.5, rawRimLight)).toFixed(2))
          : undefined;
      const rawShadowOp = rec.shadowOpacity ?? rec.shadow_opacity;
      const shadowOpacity =
        typeof rawShadowOp === 'number' && Number.isFinite(rawShadowOp)
          ? Number(Math.max(0, Math.min(1.5, rawShadowOp)).toFixed(2))
          : undefined;
      const rawDepthHaze = rec.depthHaze ?? rec.depth_haze;
      const depthHaze =
        typeof rawDepthHaze === 'number' && Number.isFinite(rawDepthHaze)
          ? Number(Math.max(0, Math.min(0.45, rawDepthHaze)).toFixed(3))
          : undefined;
      const rawEmitters = Array.isArray(rec.particleEmitters)
        ? rec.particleEmitters
        : Array.isArray(rec.particle_emitters)
          ? rec.particle_emitters
          : undefined;
      const particleEmitters: BlueprintParticleEmitterSpec[] | undefined = rawEmitters
        ? rawEmitters
            .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxParticleEmitters)
            .map((em): BlueprintParticleEmitterSpec | null => {
              if (!em || typeof em !== 'object' || Array.isArray(em)) return null;
              const e = em as Record<string, unknown>;
              const x = typeof e.x === 'number' && Number.isFinite(e.x) ? Number(e.x.toFixed(3)) : 0.5;
              const y = typeof e.y === 'number' && Number.isFinite(e.y) ? Number(e.y.toFixed(3)) : 0.25;
              const shapeRaw = String(e.shape ?? 'circle').trim().toLowerCase();
              const validEmitterShapes = [
                'circle',
                'ellipse',
                'star',
                'leaf',
                'petal',
                'spark',
                'bubble',
                'polygon',
                'flower',
                'confetti',
                'ember',
                'snowflake',
                'heart',
                'line',
                'glow',
              ] as const;
              const shape = (validEmitterShapes as readonly string[]).includes(shapeRaw)
                ? (shapeRaw as BlueprintParticleEmitterSpec['shape'])
                : 'circle';
              const customShapeArr = e.customShape ? sanitizeBlueprintCustomShapes([e.customShape], 'entity') : undefined;
              const rawLayer = String(e.layer ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
              const normalizedLayer: BlueprintParticleEmitterSpec['layer'] | undefined =
                rawLayer === 'foreground' || rawLayer === 'in_front' || rawLayer === 'front' || rawLayer === 'above_characters'
                  ? 'foreground'
                  : rawLayer === 'behind_characters' || rawLayer === 'behind' || rawLayer === 'background' || rawLayer === 'back'
                    ? 'behind_characters'
                    : undefined;
              return {
                ...(typeof e.id === 'string' && e.id.trim() ? { id: e.id.trim().slice(0, 48) } : {}),
                x,
                y,
                ...(typeof e.width === 'number' && Number.isFinite(e.width) ? { width: Math.max(0.01, Math.min(2000, e.width)) } : {}),
                ...(typeof e.height === 'number' && Number.isFinite(e.height) ? { height: Math.max(0.01, Math.min(2000, e.height)) } : {}),
                shape,
                ...(customShapeArr?.[0] ? { customShape: customShapeArr[0] } : {}),
                ...(typeof e.color === 'string' && e.color.trim() ? { color: e.color.trim().slice(0, 48) } : {}),
                ...(typeof e.secondaryColor === 'string' && e.secondaryColor.trim() ? { secondaryColor: e.secondaryColor.trim().slice(0, 48) } : {}),
                ...(typeof e.count === 'number' && Number.isFinite(e.count) ? { count: Math.max(1, Math.min(BLUEPRINT_CONTRACT_BOUNDS.maxParticlesPerEmitter, Math.round(e.count))) } : {}),
                ...(typeof e.rate === 'number' && Number.isFinite(e.rate) ? { rate: Math.max(1, Math.min(BLUEPRINT_CONTRACT_BOUNDS.maxParticlesPerEmitter, Math.round(e.rate))) } : {}),
                ...(typeof e.size === 'number' && Number.isFinite(e.size) ? { size: Math.max(1, Math.min(48, e.size)) } : {}),
                ...(typeof e.vx === 'number' && Number.isFinite(e.vx) ? { vx: Math.max(-5, Math.min(5, e.vx)) } : {}),
                ...(typeof e.vy === 'number' && Number.isFinite(e.vy) ? { vy: Math.max(-5, Math.min(5, e.vy)) } : {}),
                ...(typeof e.wind === 'number' && Number.isFinite(e.wind) ? { wind: Math.max(-5, Math.min(5, e.wind)) } : {}),
                ...(typeof e.gravity === 'number' && Number.isFinite(e.gravity) ? { gravity: Math.max(-5, Math.min(5, e.gravity)) } : {}),
                ...(typeof e.turbulence === 'number' && Number.isFinite(e.turbulence)
                  ? {
                      turbulence: Number(
                        Math.max(
                          OPTIONAL_ADDON_BOUNDS.particles.turbulence.min,
                          Math.min(OPTIONAL_ADDON_BOUNDS.particles.turbulence.max, e.turbulence),
                        ).toFixed(3),
                      ),
                    }
                  : {}),
                ...(typeof e.trailLength === 'number' && Number.isFinite(e.trailLength)
                  ? {
                      trailLength: Number(
                        Math.max(
                          OPTIONAL_ADDON_BOUNDS.particles.trailLength.min,
                          Math.min(OPTIONAL_ADDON_BOUNDS.particles.trailLength.max, e.trailLength),
                        ).toFixed(2),
                      ),
                    }
                  : {}),
                ...(typeof e.spinDegPerSec === 'number' && Number.isFinite(e.spinDegPerSec) ? { spinDegPerSec: Math.max(-720, Math.min(720, e.spinDegPerSec)) } : {}),
                ...(typeof e.lifeSec === 'number' && Number.isFinite(e.lifeSec) ? { lifeSec: Math.max(0.5, Math.min(12, e.lifeSec)) } : {}),
                ...(typeof e.opacity === 'number' && Number.isFinite(e.opacity) ? { opacity: Math.max(0.05, Math.min(1, e.opacity)) } : {}),
                ...(normalizedLayer ? { layer: normalizedLayer } : {}),
              };
            })
            .filter((em): em is BlueprintParticleEmitterSpec => Boolean(em))
        : undefined;

      const rawShotCoordMode = String(rec.cameraCoordMode ?? rec.coordMode ?? cameraObj?.coordMode ?? '')
        .trim()
        .toLowerCase();
      const shotCoordMode: 'percent' | 'normalized' | undefined =
        rawShotCoordMode === 'percent' || rawShotCoordMode === 'normalized'
          ? rawShotCoordMode
          : undefined;

      const rawShotSmoothing = rec.cameraSmoothing ?? rec.smoothing ?? cameraObj?.smoothing;
      const shotCameraSmoothing =
        typeof rawShotSmoothing === 'number' && Number.isFinite(rawShotSmoothing)
          ? Number(Math.max(0, Math.min(1, rawShotSmoothing)).toFixed(3))
          : undefined;

      const rawAutoFocusDamping = rec.autoFocusDamping ?? cameraObj?.autoFocusDamping;
      const shotAutoFocusDamping =
        typeof rawAutoFocusDamping === 'number' && Number.isFinite(rawAutoFocusDamping)
          ? Number(Math.max(0, Math.min(1, rawAutoFocusDamping)).toFixed(3))
          : undefined;

      const rawCarryFromPrevShot = rec.carryFromPrevShot ?? cameraObj?.carryFromPrevShot;
      const shotCarryFromPrevShot =
        typeof rawCarryFromPrevShot === 'boolean' ? rawCarryFromPrevShot : undefined;

      const normalizeSanitizedCamCoord = (
        val: number,
        mode?: 'percent' | 'normalized',
      ): number => {
        if (mode === 'percent') return Number(Math.max(0, Math.min(100, val)).toFixed(2));
        if (mode === 'normalized') return Number(Math.max(0, Math.min(100, val * 100)).toFixed(2));
        return Number(Math.max(0, Math.min(100, val > 0 && val <= 1 ? val * 100 : val)).toFixed(2));
      };

      const cameraKeyframes: BlueprintCameraKeyframe[] | undefined = Array.isArray(rec.cameraKeyframes)
        ? rec.cameraKeyframes
            .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxCameraKeyframes)
            .map((kf): BlueprintCameraKeyframe | null => {
              if (!kf || typeof kf !== 'object' || Array.isArray(kf)) return null;
              const kRec = kf as Record<string, unknown>;
              const rawKfT =
                typeof kRec.t === 'number' && Number.isFinite(kRec.t)
                  ? kRec.t
                  : typeof kRec.timePct === 'number' && Number.isFinite(kRec.timePct)
                    ? kRec.timePct
                    : undefined;
              if (rawKfT === undefined) return null;
              const normKfT = Number(Math.max(0, Math.min(1, rawKfT > 1 ? rawKfT / 100 : rawKfT)).toFixed(3));
              const kfEaseRaw = String(kRec.easing ?? '')
                .trim()
                .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
                .toLowerCase()
                .replace(/[\s-]+/g, '_');
              const kfEasing = validEasings.includes(kfEaseRaw as BlueprintMotionEasing)
                ? (kfEaseRaw as BlueprintMotionEasing)
                : undefined;
              const rawKfCoordMode = String(kRec.coordMode ?? '').trim().toLowerCase();
              const kfCoordMode: 'percent' | 'normalized' | undefined =
                rawKfCoordMode === 'percent' || rawKfCoordMode === 'normalized'
                  ? rawKfCoordMode
                  : undefined;
              const effectiveKfCoordMode = kfCoordMode ?? shotCoordMode;
              return {
                t: normKfT,
                timePct: normKfT,
                ...(typeof kRec.x === 'number' && Number.isFinite(kRec.x)
                  ? {
                      x:
                        effectiveKfCoordMode === 'normalized'
                          ? Number(Math.max(0, Math.min(1, kRec.x)).toFixed(4))
                          : Number(Math.max(0, Math.min(100, kRec.x)).toFixed(2)),
                    }
                  : {}),
                ...(typeof kRec.y === 'number' && Number.isFinite(kRec.y)
                  ? {
                      y:
                        effectiveKfCoordMode === 'normalized'
                          ? Number(Math.max(0, Math.min(1, kRec.y)).toFixed(4))
                          : Number(Math.max(0, Math.min(100, kRec.y)).toFixed(2)),
                    }
                  : {}),
                ...(typeof kRec.zoom === 'number' && Number.isFinite(kRec.zoom)
                  ? { zoom: Number(Math.max(0.6, Math.min(3.5, kRec.zoom)).toFixed(3)) }
                  : {}),
                ...(typeof kRec.rotationDeg === 'number' && Number.isFinite(kRec.rotationDeg)
                  ? { rotationDeg: Number(Math.max(-25, Math.min(25, kRec.rotationDeg)).toFixed(2)) }
                  : {}),
                ...(typeof kRec.rollDeg === 'number' && Number.isFinite(kRec.rollDeg)
                  ? { rollDeg: Number(Math.max(-25, Math.min(25, kRec.rollDeg)).toFixed(2)) }
                  : {}),
                ...(typeof kRec.pitchDeg === 'number' && Number.isFinite(kRec.pitchDeg)
                  ? { pitchDeg: Number(Math.max(-45, Math.min(60, kRec.pitchDeg)).toFixed(2)) }
                  : {}),
                ...(typeof kRec.orbitDeg === 'number' && Number.isFinite(kRec.orbitDeg)
                  ? { orbitDeg: Number(Math.max(-360, Math.min(360, kRec.orbitDeg)).toFixed(2)) }
                  : {}),
                ...(typeof kRec.fromOrbitDeg === 'number' && Number.isFinite(kRec.fromOrbitDeg)
                  ? { fromOrbitDeg: Number(Math.max(-360, Math.min(360, kRec.fromOrbitDeg)).toFixed(2)) }
                  : {}),
                ...(typeof kRec.toOrbitDeg === 'number' && Number.isFinite(kRec.toOrbitDeg)
                  ? { toOrbitDeg: Number(Math.max(-360, Math.min(360, kRec.toOrbitDeg)).toFixed(2)) }
                  : {}),
                ...(typeof kRec.targetX === 'number' && Number.isFinite(kRec.targetX)
                  ? { targetX: normalizeSanitizedCamCoord(kRec.targetX, effectiveKfCoordMode) }
                  : {}),
                ...(typeof kRec.orbitTargetX === 'number' && Number.isFinite(kRec.orbitTargetX)
                  ? { orbitTargetX: normalizeSanitizedCamCoord(kRec.orbitTargetX, effectiveKfCoordMode) }
                  : {}),
                ...(typeof kRec.targetY === 'number' && Number.isFinite(kRec.targetY)
                  ? { targetY: normalizeSanitizedCamCoord(kRec.targetY, effectiveKfCoordMode) }
                  : {}),
                ...(typeof kRec.orbitTargetY === 'number' && Number.isFinite(kRec.orbitTargetY)
                  ? { orbitTargetY: normalizeSanitizedCamCoord(kRec.orbitTargetY, effectiveKfCoordMode) }
                  : {}),
                ...(typeof kRec.tiltDeg === 'number' && Number.isFinite(kRec.tiltDeg)
                  ? { tiltDeg: Number(Math.max(-30, Math.min(30, kRec.tiltDeg)).toFixed(2)) }
                  : {}),
                ...(typeof kRec.focusY === 'number' && Number.isFinite(kRec.focusY)
                  ? {
                      focusY: Number(
                        Math.max(
                          OPTIONAL_ADDON_BOUNDS.depthOfField.focalY.min,
                          Math.min(OPTIONAL_ADDON_BOUNDS.depthOfField.focalY.max, kRec.focusY),
                        ).toFixed(4),
                      ),
                    }
                  : {}),
                ...(typeof kRec.focalY === 'number' && Number.isFinite(kRec.focalY)
                  ? {
                      focalY: Number(
                        Math.max(
                          OPTIONAL_ADDON_BOUNDS.depthOfField.focalY.min,
                          Math.min(OPTIONAL_ADDON_BOUNDS.depthOfField.focalY.max, kRec.focalY),
                        ).toFixed(4),
                      ),
                    }
                  : {}),
                ...(typeof kRec.blurAmount === 'number' && Number.isFinite(kRec.blurAmount)
                  ? {
                      blurAmount: Number(
                        Math.max(
                          OPTIONAL_ADDON_BOUNDS.depthOfField.blurAmount.min,
                          Math.min(OPTIONAL_ADDON_BOUNDS.depthOfField.blurAmount.max, kRec.blurAmount),
                        ).toFixed(3),
                      ),
                    }
                  : {}),
                ...(() => {
                  const kb = OPTIONAL_ADDON_BOUNDS.keyframe;
                  if (
                    Array.isArray(kRec.cubicBezier) &&
                    kRec.cubicBezier.length === 4 &&
                    kRec.cubicBezier.every((v) => typeof v === 'number' && Number.isFinite(v))
                  ) {
                    const cb = kRec.cubicBezier as number[];
                    return {
                      cubicBezier: [
                        Number(Math.max(kb.cubicBezierX.min, Math.min(kb.cubicBezierX.max, cb[0])).toFixed(4)),
                        Number(Math.max(kb.cubicBezierY.min, Math.min(kb.cubicBezierY.max, cb[1])).toFixed(4)),
                        Number(Math.max(kb.cubicBezierX.min, Math.min(kb.cubicBezierX.max, cb[2])).toFixed(4)),
                        Number(Math.max(kb.cubicBezierY.min, Math.min(kb.cubicBezierY.max, cb[3])).toFixed(4)),
                      ] as [number, number, number, number],
                    };
                  }
                  return {};
                })(),
                ...(() => {
                  const kb = OPTIONAL_ADDON_BOUNDS.keyframe;
                  if (kRec.spring && typeof kRec.spring === 'object' && !Array.isArray(kRec.spring)) {
                    const sp = kRec.spring as Record<string, unknown>;
                    const outSp: { stiffness?: number; damping?: number; mass?: number } = {};
                    if (typeof sp.stiffness === 'number' && Number.isFinite(sp.stiffness)) {
                      outSp.stiffness = Number(Math.max(kb.springStiffness.min, Math.min(kb.springStiffness.max, sp.stiffness)).toFixed(3));
                    }
                    if (typeof sp.damping === 'number' && Number.isFinite(sp.damping)) {
                      outSp.damping = Number(Math.max(kb.springDamping.min, Math.min(kb.springDamping.max, sp.damping)).toFixed(3));
                    }
                    if (typeof sp.mass === 'number' && Number.isFinite(sp.mass)) {
                      outSp.mass = Number(Math.max(kb.springMass.min, Math.min(kb.springMass.max, sp.mass)).toFixed(3));
                    }
                    if (Object.keys(outSp).length > 0) return { spring: outSp };
                  }
                  return {};
                })(),
                ...(kfCoordMode ? { coordMode: kfCoordMode } : {}),
                ...(kfEasing ? { easing: kfEasing } : {}),
              };
            })
            .filter((k): k is BlueprintCameraKeyframe => Boolean(k))
        : undefined;

      const rawShotPitchDeg = rec.pitchDeg ?? cameraObj?.pitchDeg;
      const shotPitchDeg =
        typeof rawShotPitchDeg === 'number' && Number.isFinite(rawShotPitchDeg)
          ? Number(Math.max(-45, Math.min(60, rawShotPitchDeg)).toFixed(2))
          : undefined;
      const rawShotRollDeg = rec.rollDeg ?? cameraObj?.rollDeg ?? cameraObj?.rotationDeg;
      const shotRollDeg =
        typeof rawShotRollDeg === 'number' && Number.isFinite(rawShotRollDeg)
          ? Number(Math.max(-25, Math.min(25, rawShotRollDeg)).toFixed(2))
          : undefined;
      const rawShotOrbitDeg = rec.orbitDeg ?? cameraObj?.orbitDeg;
      const shotOrbitDeg =
        typeof rawShotOrbitDeg === 'number' && Number.isFinite(rawShotOrbitDeg)
          ? Number(Math.max(-360, Math.min(360, rawShotOrbitDeg)).toFixed(2))
          : undefined;
      const rawFromOrbitDeg = rec.fromOrbitDeg ?? cameraObj?.fromOrbitDeg;
      const shotFromOrbitDeg =
        typeof rawFromOrbitDeg === 'number' && Number.isFinite(rawFromOrbitDeg)
          ? Number(Math.max(-360, Math.min(360, rawFromOrbitDeg)).toFixed(2))
          : undefined;
      const rawToOrbitDeg = rec.toOrbitDeg ?? cameraObj?.toOrbitDeg;
      const shotToOrbitDeg =
        typeof rawToOrbitDeg === 'number' && Number.isFinite(rawToOrbitDeg)
          ? Number(Math.max(-360, Math.min(360, rawToOrbitDeg)).toFixed(2))
          : undefined;
      const rawTargetX = rec.targetX ?? rec.orbitTargetX ?? cameraObj?.targetX ?? cameraObj?.orbitTargetX;
      const shotTargetX =
        typeof rawTargetX === 'number' && Number.isFinite(rawTargetX)
          ? normalizeSanitizedCamCoord(rawTargetX, shotCoordMode)
          : undefined;
      const rawTargetY = rec.targetY ?? rec.orbitTargetY ?? cameraObj?.targetY ?? cameraObj?.orbitTargetY;
      const shotTargetY =
        typeof rawTargetY === 'number' && Number.isFinite(rawTargetY)
          ? normalizeSanitizedCamCoord(rawTargetY, shotCoordMode)
          : undefined;
      const rawShotTiltDeg = rec.tiltDeg ?? cameraObj?.tiltDeg;
      const shotTiltDeg =
        typeof rawShotTiltDeg === 'number' && Number.isFinite(rawShotTiltDeg)
          ? Number(Math.max(-30, Math.min(30, rawShotTiltDeg)).toFixed(2))
          : undefined;
      const shotDepthOfField: BlueprintShotSpec['depthOfField'] = (() => {
        const rawDof = rec.depthOfField;
        if (typeof rawDof === 'boolean') return rawDof;
        if (rawDof && typeof rawDof === 'object' && !Array.isArray(rawDof)) {
          const dRec = rawDof as Record<string, unknown>;
          const focusZ =
            typeof dRec.focusZ === 'number' && Number.isFinite(dRec.focusZ)
              ? Number(Math.max(-100, Math.min(200, dRec.focusZ)).toFixed(2))
              : undefined;
          const blurPx =
            typeof dRec.blurPx === 'number' && Number.isFinite(dRec.blurPx)
              ? Number(Math.max(0, Math.min(12, dRec.blurPx)).toFixed(2))
              : undefined;
          if (focusZ !== undefined || blurPx !== undefined) {
            return {
              ...(focusZ !== undefined ? { focusZ } : {}),
              ...(blurPx !== undefined ? { blurPx } : {}),
            };
          }
        }
        return undefined;
      })();
      const shotMotionBlur: BlueprintShotSpec['motionBlur'] =
        typeof rec.motionBlur === 'boolean'
          ? rec.motionBlur
          : typeof rec.motionBlur === 'number' && Number.isFinite(rec.motionBlur)
            ? Number(Math.max(0, Math.min(1, rec.motionBlur)).toFixed(3))
            : undefined;

      const dialogueTurns: BlueprintDialogueTurn[] | undefined = Array.isArray(rec.dialogueTurns)
        ? rec.dialogueTurns
            .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxDialogueTurns)
            .map((t): BlueprintDialogueTurn | null => {
              if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
              const tRec = t as Record<string, unknown>;
              const rawSpeakerId =
                (typeof tRec.speakerId === 'string' && tRec.speakerId.trim()) ||
                (typeof tRec.speakerCharacterId === 'string' && tRec.speakerCharacterId.trim()) ||
                '';
              const speakerId = rawSpeakerId.slice(0, 64);
              const speakerCharacterIdTurn =
                typeof tRec.speakerCharacterId === 'string' && tRec.speakerCharacterId.trim()
                  ? tRec.speakerCharacterId.trim().slice(0, 64)
                  : undefined;
              const text = typeof tRec.text === 'string' ? tRec.text.trim().slice(0, 320) : '';
              if (!speakerId || !text) return null;
              const turnVoiceProfile = normalizeVoiceProfileAlias(
                tRec.voiceProfile ?? tRec.voice_profile,
              );
              const rawTurnSpeaker = String(tRec.speaker ?? '').trim().toLowerCase();
              const turnSpeaker: 'male' | 'female' | undefined =
                rawTurnSpeaker === 'male' || rawTurnSpeaker === 'female' ? rawTurnSpeaker : undefined;
              const emoRaw = String(tRec.emotion ?? '').trim().toLowerCase();
              const emoAlias =
                emoRaw === 'surprised'
                  ? 'shocked'
                  : emoRaw === 'worried'
                    ? 'sad'
                    : emoRaw === 'thinking'
                      ? 'focused'
                      : emoRaw === 'serene'
                        ? 'confident'
                        : emoRaw === 'skeptical' || emoRaw === 'doubtful' || emoRaw === 'side_eye'
                          ? 'suspicious'
                          : emoRaw;
              const validEmos: readonly BlueprintFacialExpression[] = [
                'neutral',
                'happy',
                'shocked',
                'angry',
                'sad',
                'suspicious',
                'focused',
                'confident',
                'laughing',
              ];
              const emotion = validEmos.includes(emoAlias as BlueprintFacialExpression)
                ? (emoAlias as BlueprintFacialExpression)
                : undefined;
              return {
                speakerId,
                ...(speakerCharacterIdTurn ? { speakerCharacterId: speakerCharacterIdTurn } : {}),
                text,
                ...(turnSpeaker ? { speaker: turnSpeaker } : {}),
                ...(turnVoiceProfile ? { voiceProfile: turnVoiceProfile } : {}),
                ...(emotion ? { emotion } : {}),
                ...(typeof tRec.voicePitch === 'number' && Number.isFinite(tRec.voicePitch)
                  ? { voicePitch: Number(Math.max(BLUEPRINT_CONTRACT_BOUNDS.voicePitch.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.voicePitch.max, tRec.voicePitch)).toFixed(3)) }
                  : {}),
                ...(typeof tRec.voiceRate === 'number' && Number.isFinite(tRec.voiceRate)
                  ? { voiceRate: Number(Math.max(BLUEPRINT_CONTRACT_BOUNDS.voiceRate.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.voiceRate.max, tRec.voiceRate)).toFixed(3)) }
                  : {}),
                ...(typeof tRec.pauseAfterSec === 'number' && Number.isFinite(tRec.pauseAfterSec)
                  ? { pauseAfterSec: Number(Math.max(0, Math.min(2.0, tRec.pauseAfterSec)).toFixed(2)) }
                  : {}),
                ...(typeof tRec.startSec === 'number' && Number.isFinite(tRec.startSec)
                  ? { startSec: Number(Math.max(0, Math.min(180, tRec.startSec)).toFixed(3)) }
                  : {}),
                ...(typeof tRec.endSec === 'number' && Number.isFinite(tRec.endSec)
                  ? { endSec: Number(Math.max(0, Math.min(180, tRec.endSec)).toFixed(3)) }
                  : {}),
                ...(typeof tRec.startNorm === 'number' && Number.isFinite(tRec.startNorm)
                  ? { startNorm: Number(Math.max(0, Math.min(1, tRec.startNorm)).toFixed(4)) }
                  : {}),
                ...(typeof tRec.endNorm === 'number' && Number.isFinite(tRec.endNorm)
                  ? { endNorm: Number(Math.max(0, Math.min(1, tRec.endNorm)).toFixed(4)) }
                  : {}),
                ...(typeof tRec.durationSec === 'number' && Number.isFinite(tRec.durationSec) && tRec.durationSec > 0
                  ? { durationSec: Number(Math.min(180, tRec.durationSec).toFixed(3)) }
                  : {}),
              };
            })
            .filter((t): t is BlueprintDialogueTurn => Boolean(t))
        : (dialogueText && narration && dialogueText !== narration
            ? [
                { speakerId: 'narrator', text: narration },
                {
                  speakerId: speakerCharacterId || 'speaker_1',
                  ...(speakerCharacterId ? { speakerCharacterId } : {}),
                  text: dialogueText,
                  ...(rawSpeaker ? { speaker: rawSpeaker } : {}),
                  ...(shotEmotion && mapDirectorEmotion(shotEmotion).facialExpression
                    ? { emotion: mapDirectorEmotion(shotEmotion).facialExpression }
                    : {}),
                },
              ]
            : undefined);

      return {
        narration,
        ...(durationSec !== undefined ? { durationSec } : {}),
        ...(guardedSceneType ? { sceneType: guardedSceneType } : {}),
        ...(background ? { background } : {}),
        ...(canvasBaseColor ? { canvasBaseColor } : {}),
        ...(canvasGradient ? { canvasGradient } : {}),
        ...(backgroundAssetRef ? { backgroundAssetRef } : {}),
        ...(customScenePrompt ? { customScenePrompt } : {}),
        ...(backgroundShapes && backgroundShapes.length > 0 ? { backgroundShapes } : {}),
        ...(hasExplicitCharsArray ? { characters: characters || [] } : characters && characters.length > 0 ? { characters } : {}),
        ...(hasExplicitPropsArray ? { props: props || [] } : props && props.length > 0 ? { props } : {}),
        ...(cameraMove ? { cameraMove } : {}),
        ...(cameraAngle ? { cameraAngle } : {}),
        ...(cameraZoom !== undefined ? { cameraZoom } : {}),
        ...(cameraKeyframes && cameraKeyframes.length > 0 ? { cameraKeyframes } : {}),
        ...(shotPitchDeg !== undefined ? { pitchDeg: shotPitchDeg } : {}),
        ...(shotRollDeg !== undefined ? { rollDeg: shotRollDeg } : {}),
        ...(shotOrbitDeg !== undefined ? { orbitDeg: shotOrbitDeg } : {}),
        ...(shotFromOrbitDeg !== undefined ? { fromOrbitDeg: shotFromOrbitDeg } : {}),
        ...(shotToOrbitDeg !== undefined ? { toOrbitDeg: shotToOrbitDeg } : {}),
        ...(shotTargetX !== undefined ? { targetX: shotTargetX } : {}),
        ...(shotTargetY !== undefined ? { targetY: shotTargetY } : {}),
        ...(shotTiltDeg !== undefined ? { tiltDeg: shotTiltDeg } : {}),
        ...(shotDepthOfField !== undefined ? { depthOfField: shotDepthOfField } : {}),
        ...(shotMotionBlur !== undefined ? { motionBlur: shotMotionBlur } : {}),
        ...(shotCameraSmoothing !== undefined ? { cameraSmoothing: shotCameraSmoothing } : {}),
        ...(shotAutoFocusDamping !== undefined ? { autoFocusDamping: shotAutoFocusDamping } : {}),
        ...(shotCarryFromPrevShot !== undefined ? { carryFromPrevShot: shotCarryFromPrevShot } : {}),
        ...(shotCoordMode ? { cameraCoordMode: shotCoordMode } : {}),
        ...(dialogueTurns && dialogueTurns.length > 0 ? { dialogueTurns } : {}),
        ...(() => {
          const vis = sanitizeBlueprintVisemes(rec.visemes);
          return vis ? { visemes: vis } : {};
        })(),
        ...(autoFocusSpeaker !== undefined ? { autoFocusSpeaker } : {}),
        ...(focusTarget ? { focusTarget } : {}),
        ...(lightingMood ? { lightingMood } : {}),
        ...(lightDirection !== undefined ? { lightDirection } : {}),
        ...(lightDirectionDeg !== undefined ? { lightDirectionDeg } : {}),
        ...(rec.renderMode === 'volumetric_25d' || rec.renderMode === '2d'
          ? { renderMode: rec.renderMode as BlueprintRenderMode }
          : {}),
        ...(() => {
          const sanitizedLights = sanitizeBlueprintShotLights(rec.lights);
          return sanitizedLights ? { lights: sanitizedLights } : {};
        })(),
        ...(splitScreen ? { splitScreen } : {}),
        ...(shotLighting ? { lighting: shotLighting } : {}),
        ...(ambientEffect ? { ambientEffect } : {}),
        ...(transition ? { transition } : {}),
        ...(depthPreset ? { depthPreset } : {}),
        ...(easing ? { easing } : {}),
        ...(rimLightIntensity !== undefined ? { rimLightIntensity } : {}),
        ...(shadowOpacity !== undefined ? { shadowOpacity } : {}),
        ...(depthHaze !== undefined ? { depthHaze } : {}),
        ...(particleEmitters && particleEmitters.length > 0 ? { particleEmitters } : {}),
        ...(captionAutoShrink !== undefined ? { captionAutoShrink } : {}),
        ...(holdEndSec !== undefined ? { holdEndSec } : {}),
        ...(hideHud !== undefined ? { hideHud } : {}),
        ...(hideTitle !== undefined ? { hideTitle } : {}),
        ...(captionX !== undefined ? { captionX } : {}),
        ...(captionY !== undefined ? { captionY } : {}),
        ...(captionWidth !== undefined ? { captionWidth } : {}),
        ...(captionAlign ? { captionAlign } : {}),
        ...(captionVariant ? { captionVariant } : {}),
        ...(captionBgColor ? { captionBgColor } : {}),
        ...(captionTextColor ? { captionTextColor } : {}),
        ...(captionHighlightColor ? { captionHighlightColor } : {}),
        ...(captionBorderColor ? { captionBorderColor } : {}),
        ...(captionBorderRadius !== undefined ? { captionBorderRadius } : {}),
        ...(captionFontSize !== undefined ? { captionFontSize } : {}),
        ...(captionStrokeColor ? { captionStrokeColor } : {}),
        ...(captionStrokeWidth !== undefined ? { captionStrokeWidth } : {}),
        ...(textOutline !== undefined ? { textOutline } : {}),
        ...(hideCaption !== undefined ? { hideCaption } : {}),
        ...(layers && layers.length > 0 ? { layers } : {}),
        ...(customOverride ? { customOverride } : {}),
        ...(() => {
          const skyTop = sanitizeBlueprintColorValue(rec.skyTop ?? rec.sky_top ?? recBgObj?.skyTop ?? recBgObj?.sky_top, false);
          const skyBottom = sanitizeBlueprintColorValue(rec.skyBottom ?? rec.sky_bottom ?? recBgObj?.skyBottom ?? recBgObj?.sky_bottom, false);
          const horizonColor = sanitizeBlueprintColorValue(rec.horizonColor ?? rec.horizon_color ?? recBgObj?.horizonColor ?? recBgObj?.horizon_color, false);
          const groundColor = sanitizeBlueprintColorValue(rec.groundColor ?? rec.ground_color ?? recBgObj?.groundColor ?? recBgObj?.ground_color, false);
          const terrainRaw = rec.terrainStyle ?? rec.terrain_style ?? recBgObj?.terrainStyle ?? recBgObj?.terrain_style;
          const terrainStyle =
            typeof terrainRaw === 'string' && terrainRaw.trim()
              ? terrainRaw.trim().slice(0, 40)
              : undefined;
          const sunPositionRaw = rec.sunPosition ?? rec.sun_position ?? recBgObj?.sunPosition ?? recBgObj?.sun_position;
          const sunPosition =
            typeof sunPositionRaw === 'string' && sunPositionRaw.trim()
              ? sunPositionRaw.trim().slice(0, 40)
              : sunPositionRaw &&
                  typeof sunPositionRaw === 'object' &&
                  !Array.isArray(sunPositionRaw) &&
                  typeof (sunPositionRaw as Record<string, unknown>).x === 'number' &&
                  typeof (sunPositionRaw as Record<string, unknown>).y === 'number'
                ? {
                    x: Number((sunPositionRaw as Record<string, unknown>).x),
                    y: Number((sunPositionRaw as Record<string, unknown>).y),
                    ...(typeof (sunPositionRaw as Record<string, unknown>).radius === 'number' &&
                    Number.isFinite((sunPositionRaw as Record<string, unknown>).radius)
                      ? { radius: Number((sunPositionRaw as Record<string, unknown>).radius) }
                      : {}),
                  }
                : undefined;
          return {
            ...(skyTop ? { skyTop } : {}),
            ...(skyBottom ? { skyBottom } : {}),
            ...(horizonColor ? { horizonColor } : {}),
            ...(groundColor ? { groundColor } : {}),
            ...(terrainStyle ? { terrainStyle } : {}),
            ...(sunPosition !== undefined ? { sunPosition } : {}),
          };
        })(),
        ...(typeof rec.accentColor === 'string' && rec.accentColor.trim() ? { accentColor: rec.accentColor.trim().slice(0, 48) } : {}),
        ...(typeof rec.fontFamily === 'string' && rec.fontFamily.trim() ? { fontFamily: rec.fontFamily.trim().slice(0, 80) } : {}),
        ...(rec.fontWeight === 'normal' || rec.fontWeight === 'bold' || rec.fontWeight === 'extrabold' || (typeof rec.fontWeight === 'number' && Number.isFinite(rec.fontWeight))
          ? { fontWeight: rec.fontWeight as BlueprintShotSpec['fontWeight'] }
          : {}),
        ...(() => {
          const rawCs =
            rec.cardStyle && typeof rec.cardStyle === 'object' && !Array.isArray(rec.cardStyle)
              ? (rec.cardStyle as Record<string, unknown>)
              : rec.typography && typeof rec.typography === 'object' && !Array.isArray(rec.typography)
                ? (rec.typography as Record<string, unknown>)
                : null;
          if (!rawCs) return {};
          const cs: NonNullable<BlueprintShotSpec['cardStyle']> = {
            ...(typeof rawCs.bgColor === 'string' && rawCs.bgColor.trim() ? { bgColor: rawCs.bgColor.trim().slice(0, 48) } : {}),
            ...(typeof rawCs.opacity === 'number' && Number.isFinite(rawCs.opacity) ? { opacity: Math.max(0, Math.min(1, rawCs.opacity)) } : {}),
            ...(typeof rawCs.borderColor === 'string' && rawCs.borderColor.trim() ? { borderColor: rawCs.borderColor.trim().slice(0, 48) } : {}),
            ...(typeof rawCs.borderWidth === 'number' && Number.isFinite(rawCs.borderWidth) ? { borderWidth: Math.max(0, Math.min(12, rawCs.borderWidth)) } : {}),
            ...(typeof rawCs.borderRadius === 'number' && Number.isFinite(rawCs.borderRadius) ? { borderRadius: Math.max(0, Math.min(64, rawCs.borderRadius)) } : {}),
            ...(typeof rawCs.accentColor === 'string' && rawCs.accentColor.trim() ? { accentColor: rawCs.accentColor.trim().slice(0, 48) } : {}),
            ...(typeof rawCs.textColor === 'string' && rawCs.textColor.trim() ? { textColor: rawCs.textColor.trim().slice(0, 48) } : {}),
            ...(typeof rawCs.fontSize === 'number' && Number.isFinite(rawCs.fontSize) ? { fontSize: Math.max(10, Math.min(120, rawCs.fontSize)) } : {}),
            ...(rawCs.fontWeight === 'normal' || rawCs.fontWeight === 'bold' || rawCs.fontWeight === 'extrabold' || (typeof rawCs.fontWeight === 'number' && Number.isFinite(rawCs.fontWeight))
              ? { fontWeight: rawCs.fontWeight as NonNullable<BlueprintShotSpec['cardStyle']>['fontWeight'] }
              : {}),
            ...(typeof rawCs.fontFamily === 'string' && rawCs.fontFamily.trim() ? { fontFamily: rawCs.fontFamily.trim().slice(0, 80) } : {}),
          };
          return Object.keys(cs).length > 0 ? { cardStyle: cs } : {};
        })(),
        ...(captionText ? { captionText } : {}),
        ...(typeof rec.title === 'string' && rec.title.trim() ? { title: rec.title.trim().slice(0, 80) } : {}),
        ...(typeof rec.badge === 'string' && rec.badge.trim() ? { badge: rec.badge.trim().slice(0, 36) } : {}),
        ...(typeof rec.visual === 'string' && rec.visual.trim() ? { visual: rec.visual.trim() } : {}),
        ...(speaker ? { speaker } : {}),
        ...(dialogueText ? { dialogue: dialogueText } : {}),
        ...(shotEmotion ? { emotion: shotEmotion } : {}),
        ...(typeof rec.audioMood === 'string' && rec.audioMood.trim()
          ? { audioMood: rec.audioMood.trim().slice(0, 48) }
          : {}),
        ...(rec.horses !== undefined ? { horses: rec.horses as BlueprintShotSpec['horses'] } : {}),
        ...(rec.crowd !== undefined ? { crowd: rec.crowd as BlueprintShotSpec['crowd'] } : {}),
        ...(speakerGender ? { speakerGender } : {}),
        ...(shotVoicePitch !== undefined ? { voicePitch: shotVoicePitch } : {}),
        ...(shotVoiceRate !== undefined ? { voiceRate: shotVoiceRate } : {}),
        ...(resolvedSpeakerCharacterId ? { speakerCharacterId: resolvedSpeakerCharacterId } : {}),
        ...(isNarrator ? { isNarrator: true } : {}),
        ...(typeof rec.styleOverrideId === 'string' && rec.styleOverrideId.trim()
          ? { styleOverrideId: rec.styleOverrideId.trim() }
          : {}),
        ...(sfxCue ? { sfx: sfxCue, sfxCue } : {}),
        ...(sfxVolume !== undefined ? { sfxVolume } : {}),
        ...(items && items.length > 0 ? { items } : {}),
        ...(leftLabel ? { leftLabel } : {}),
        ...(leftText ? { leftText } : {}),
        ...(rightLabel ? { rightLabel } : {}),
        ...(rightText ? { rightText } : {}),
        ...(typeof rec.highlightCallout === 'string' && rec.highlightCallout.trim()
          ? { highlightCallout: rec.highlightCallout.trim().slice(0, 96) }
          : {}),
        ...(rawHouses && rawHouses.length > 0 ? { houses: rawHouses } : {}),
        ...(() => {
          const parseBadge = (raw: unknown): BlueprintHudBadgePositionConfig | undefined => {
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
            const b = raw as Record<string, unknown>;
            const out: BlueprintHudBadgePositionConfig = {};
            if (typeof b.show === 'boolean') out.show = b.show;
            if (typeof b.x === 'number' && Number.isFinite(b.x)) out.x = b.x;
            if (typeof b.y === 'number' && Number.isFinite(b.y)) out.y = b.y;
            return Object.keys(out).length > 0 ? out : undefined;
          };
          const sBadge = parseBadge(rec.brandBadge);
          const sFooter = parseBadge(rec.footerHandleConfig);
          return {
            ...(sBadge ? { brandBadge: sBadge } : {}),
            ...(sFooter ? { footerHandleConfig: sFooter } : {}),
            ...(typeof rec.autoExtendDuration === 'boolean'
              ? { autoExtendDuration: rec.autoExtendDuration }
              : {}),
          };
        })(),
        ...(() => {
          const addonPassthrough: Record<string, unknown> = {};
          if (rec.engineLayer !== undefined) addonPassthrough.engineLayer = rec.engineLayer;
          if (rec.webgl3d !== undefined) addonPassthrough.webgl3d = rec.webgl3d;
          if (rec.scene3d !== undefined) addonPassthrough.scene3d = rec.scene3d;
          if (rec.layerOrder !== undefined) addonPassthrough.layerOrder = rec.layerOrder;
          if (rec.depthMode !== undefined) addonPassthrough.depthMode = rec.depthMode;
          if (rec.colorGrading !== undefined) addonPassthrough.colorGrading = rec.colorGrading;
          if (rec.addons !== undefined) addonPassthrough.addons = rec.addons;
          const rawShake = rec.shake ?? cameraObj?.shake;
          if (rawShake !== undefined) addonPassthrough.shake = rawShake;
          const rawHandheld = rec.handheld ?? cameraObj?.handheld;
          if (rawHandheld && typeof rawHandheld === 'object' && !Array.isArray(rawHandheld)) {
            const hh = rawHandheld as Record<string, unknown>;
            const clampedHh: { amp?: number; freq?: number } = {};
            if (typeof hh.amp === 'number' && Number.isFinite(hh.amp)) {
              clampedHh.amp = Number(Math.max(0, Math.min(24, hh.amp)).toFixed(3));
            }
            if (typeof hh.freq === 'number' && Number.isFinite(hh.freq)) {
              clampedHh.freq = Number(Math.max(0.05, Math.min(3.0, hh.freq)).toFixed(3));
            }
            if (Object.keys(clampedHh).length > 0) addonPassthrough.handheld = clampedHh;
          }
          if (Object.keys(addonPassthrough).length === 0) return {};
          const normalizedWrapper = normalizeBlueprintAddons({ shots: [addonPassthrough] });
          const normShot = normalizedWrapper.shots?.[0];
          return (normShot && typeof normShot === 'object' ? normShot : {}) as Partial<BlueprintShotSpec>;
        })(),
      };
    })
    .filter((s, sIdx) => {
      if (s.narration.length > 0) return true;
      const hasVisualContent = Boolean(
        (s.characters && s.characters.length > 0) ||
          (s.props && s.props.length > 0) ||
          (s.backgroundShapes && s.backgroundShapes.length > 0) ||
          (s.layers && s.layers.length > 0) ||
          (s as { engineLayer?: string; webgl3d?: unknown; scene3d?: unknown }).engineLayer === 'webgl_3d' ||
          Boolean((s as { webgl3d?: unknown }).webgl3d) ||
          Boolean((s as { scene3d?: unknown }).scene3d) ||
          s.splitScreen ||
          s.customScenePrompt ||
          s.backgroundAssetRef ||
          s.horses !== undefined ||
          s.crowd !== undefined ||
          (s.houses && s.houses.length > 0) ||
          s.sceneType ||
          s.background,
      );
      if (hasVisualContent) {
        return true;
      }
      warnings.push(
        `Shot #${sIdx + 1} was skipped because it has neither spoken text nor visual content.`,
      );
      return false;
    });

  // Parse optional root-level `assetLibrary` or `assets` alias (`$ref` reuse for backgrounds, characters & props)
  const rawAssetLib =
    (obj.assetLibrary && typeof obj.assetLibrary === 'object' && !Array.isArray(obj.assetLibrary)
      ? (obj.assetLibrary as Record<string, unknown>)
      : null) ||
    (obj.assets &&
    typeof obj.assets === 'object' &&
    !Array.isArray(obj.assets) &&
    (obj.assets as Record<string, unknown>).assetLibrary &&
    typeof (obj.assets as Record<string, unknown>).assetLibrary === 'object'
      ? ((obj.assets as Record<string, unknown>).assetLibrary as Record<string, unknown>)
      : null) ||
    (obj.assets && typeof obj.assets === 'object' && !Array.isArray(obj.assets)
      ? (obj.assets as Record<string, unknown>)
      : null);

  let parsedAssetLibrary: BlueprintAssetLibrary | undefined;
  if (rawAssetLib) {
    const libBackgrounds: Record<string, BlueprintAssetLibraryBackground> = {};
    if (rawAssetLib.backgrounds && typeof rawAssetLib.backgrounds === 'object' && !Array.isArray(rawAssetLib.backgrounds)) {
      for (const [key, val] of Object.entries(rawAssetLib.backgrounds as Record<string, unknown>).slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryBackgrounds)) {
        const cleanKey = key.trim().slice(0, 64);
        if (!cleanKey || !val || typeof val !== 'object' || Array.isArray(val)) continue;
        const bRec = val as Record<string, unknown>;
        const bgShapes = sanitizeCustomShapes(
          bRec.backgroundShapes ?? bRec.customShapes ?? bRec.shapes,
          'background',
          `assetLibrary.backgrounds["${cleanKey}"]`,
        );
        const bgLayers = sanitizeBlueprintCustomLayers(
          bRec.layers,
          warnings,
          `assetLibrary.backgrounds["${cleanKey}"]`,
        );
        const bgBase = sanitizeBlueprintColorValue(bRec.canvasBaseColor ?? bRec.canvasColor, false);
        const bgGrad = sanitizeBlueprintShapeGradient(bRec.canvasGradient);
        const skyTop = sanitizeBlueprintColorValue(bRec.skyTop ?? bRec.sky_top, false);
        const skyBottom = sanitizeBlueprintColorValue(bRec.skyBottom ?? bRec.sky_bottom, false);
        const horizonColor = sanitizeBlueprintColorValue(bRec.horizonColor ?? bRec.horizon_color, false);
        const groundColor = sanitizeBlueprintColorValue(bRec.groundColor ?? bRec.ground_color, false);
        const terrainStyle =
          typeof (bRec.terrainStyle ?? bRec.terrain_style) === 'string' &&
          String(bRec.terrainStyle ?? bRec.terrain_style).trim()
            ? String(bRec.terrainStyle ?? bRec.terrain_style).trim().slice(0, 40)
            : undefined;
        const sunPosRaw = bRec.sunPosition ?? bRec.sun_position;
        const sunPosition =
          typeof sunPosRaw === 'string' && sunPosRaw.trim()
            ? sunPosRaw.trim().slice(0, 40)
            : sunPosRaw &&
                typeof sunPosRaw === 'object' &&
                !Array.isArray(sunPosRaw) &&
                typeof (sunPosRaw as Record<string, unknown>).x === 'number' &&
                typeof (sunPosRaw as Record<string, unknown>).y === 'number'
              ? {
                  x: Number((sunPosRaw as Record<string, unknown>).x),
                  y: Number((sunPosRaw as Record<string, unknown>).y),
                }
              : undefined;
        const hasAtmospheric = Boolean(skyTop || skyBottom || horizonColor || groundColor || terrainStyle || sunPosition);
        const synthBg =
          hasAtmospheric && !hasExplicitCustomBackgroundVectors(bRec)
            ? synthesizeParametricBackground({
                ...(skyTop ? { skyTop } : {}),
                ...(skyBottom ? { skyBottom } : {}),
                ...(horizonColor ? { horizonColor } : {}),
                ...(groundColor ? { groundColor } : {}),
                ...(terrainStyle ? { terrainStyle } : {}),
                ...(sunPosition !== undefined ? { sunPosition } : {}),
              })
            : undefined;
        libBackgrounds[cleanKey] = {
          ...(typeof bRec.background === 'string'
            ? { background: sanitizeBlueprintBackground(bRec.background) }
            : synthBg
              ? { background: 'blank_canvas' as const }
              : {}),
          ...(bgBase ? { canvasBaseColor: bgBase } : {}),
          ...(bgGrad ? { canvasGradient: bgGrad } : synthBg?.canvasGradient ? { canvasGradient: synthBg.canvasGradient } : {}),
          ...(skyTop ? { skyTop } : {}),
          ...(skyBottom ? { skyBottom } : {}),
          ...(horizonColor ? { horizonColor } : {}),
          ...(groundColor ? { groundColor } : {}),
          ...(terrainStyle ? { terrainStyle } : {}),
          ...(sunPosition !== undefined ? { sunPosition } : {}),
          ...(typeof bRec.customScenePrompt === 'string' && bRec.customScenePrompt.trim()
            ? { customScenePrompt: bRec.customScenePrompt.trim().slice(0, 240) }
            : {}),
          ...(bgShapes && bgShapes.length > 0 ? { backgroundShapes: bgShapes } : {}),
          ...(bgLayers && bgLayers.length > 0
            ? { layers: bgLayers }
            : synthBg?.layers?.length
              ? { layers: synthBg.layers }
              : {}),
        };
      }
    }
    const libCharacters: Record<string, Partial<BlueprintCharacterSpec>> = {};
    if (rawAssetLib.characters && typeof rawAssetLib.characters === 'object' && !Array.isArray(rawAssetLib.characters)) {
      let cIdx = 0;
      for (const [key, val] of Object.entries(rawAssetLib.characters as Record<string, unknown>).slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryCharacters)) {
        const cleanKey = key.trim().slice(0, 64);
        if (!cleanKey || !val || typeof val !== 'object' || Array.isArray(val)) continue;
        const san = sanitizeBlueprintCharacter(val, cIdx++);
        if (san) libCharacters[cleanKey] = san;
      }
    }
    const libProps: Record<string, Partial<BlueprintPropSpec>> = {};
    if (rawAssetLib.props && typeof rawAssetLib.props === 'object' && !Array.isArray(rawAssetLib.props)) {
      let pIdx = 0;
      for (const [key, val] of Object.entries(rawAssetLib.props as Record<string, unknown>).slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryProps)) {
        const cleanKey = key.trim().slice(0, 64);
        if (!cleanKey || !val || typeof val !== 'object' || Array.isArray(val)) continue;
        const san = sanitizeBlueprintProp(val, pIdx++);
        if (san) libProps[cleanKey] = san;
      }
    }
    const libMedia: NonNullable<BlueprintAssetLibrary['media']> = {};
    if (rawAssetLib.media && typeof rawAssetLib.media === 'object' && !Array.isArray(rawAssetLib.media)) {
      const maxInlineBytes = BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes;
      const maxInlineMb = Math.round(maxInlineBytes / (1024 * 1024));
      const allMediaEntries = Object.entries(rawAssetLib.media as Record<string, unknown>);
      if (allMediaEntries.length > BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryMedia) {
        warnings.push(
          `assetLibrary.media has ${allMediaEntries.length} entries (recommended ≤ ${BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryMedia} for smooth mobile RAM; all entries preserved via rolling preload).`,
        );
      }
      for (const [key, val] of allMediaEntries) {
        const cleanKey = key.trim().slice(0, 64);
        if (!cleanKey || !val) continue;
        if (typeof val === 'string') {
          const trimmed = val.trim();
          if (!trimmed) continue;
          if (trimmed.length > maxInlineBytes) {
            warnings.push(
              `assetLibrary.media["${cleanKey}"] (${formatInlineSizeMb(trimmed.length)}) exceeds ${maxInlineMb} MB inline limit and was dropped — compress media under ${maxInlineMb} MB or use an HTTPS URL.`,
            );
            continue;
          }
          if (/^(https?:\/\/|blob:|idb:\/\/)/i.test(trimmed)) {
            libMedia[cleanKey] = { url: trimmed.slice(0, 2048) };
          } else if (trimmed.startsWith('<svg')) {
            libMedia[cleanKey] = { svg: trimmed.slice(0, maxInlineBytes) };
          } else {
            libMedia[cleanKey] = { dataUri: trimmed };
          }
          continue;
        }
        if (typeof val !== 'object' || Array.isArray(val)) continue;
        const mRec = val as Record<string, unknown>;
        const rawDataUri = typeof mRec.dataUri === 'string' ? mRec.dataUri.trim() : '';
        if (rawDataUri && rawDataUri.length > maxInlineBytes) {
          warnings.push(
            `assetLibrary.media["${cleanKey}"].dataUri (${formatInlineSizeMb(rawDataUri.length)}) exceeds ${maxInlineMb} MB inline limit and was dropped — compress image under ${maxInlineMb} MB or use an HTTPS URL.`,
          );
        }
        const dataUri =
          rawDataUri && rawDataUri.length <= maxInlineBytes
            ? rawDataUri
            : undefined;
        const rawSvg = typeof mRec.svg === 'string' ? mRec.svg.trim() : '';
        if (rawSvg && rawSvg.length > maxInlineBytes) {
          warnings.push(
            `assetLibrary.media["${cleanKey}"].svg (${formatInlineSizeMb(rawSvg.length)}) exceeds ${maxInlineMb} MB inline limit and was dropped.`,
          );
        }
        const svg =
          rawSvg && rawSvg.length <= maxInlineBytes
            ? rawSvg
            : undefined;
        const url =
          typeof mRec.url === 'string' && /^(https?:\/\/|blob:|idb:\/\/)/i.test(mRec.url.trim())
            ? mRec.url.trim().slice(0, 2048)
            : undefined;
        if (dataUri || svg || url) {
          libMedia[cleanKey] = {
            ...(dataUri ? { dataUri } : {}),
            ...(svg ? { svg } : {}),
            ...(url ? { url } : {}),
            ...(typeof mRec.mimeType === 'string' && mRec.mimeType.trim()
              ? { mimeType: mRec.mimeType.trim().slice(0, 64) }
              : {}),
            ...(typeof mRec.width === 'number' && Number.isFinite(mRec.width) ? { width: Math.round(mRec.width) } : {}),
            ...(typeof mRec.height === 'number' && Number.isFinite(mRec.height) ? { height: Math.round(mRec.height) } : {}),
          };
        }
      }
    }
    const libFonts: NonNullable<BlueprintAssetLibrary['fonts']> = {};
    if (rawAssetLib.fonts && typeof rawAssetLib.fonts === 'object' && !Array.isArray(rawAssetLib.fonts)) {
      for (const [key, val] of Object.entries(rawAssetLib.fonts as Record<string, unknown>).slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryFonts)) {
        const cleanKey = key.trim().slice(0, 48);
        if (!cleanKey || !val || typeof val !== 'object' || Array.isArray(val)) continue;
        const fRec = val as Record<string, unknown>;
        const family = typeof fRec.family === 'string' && fRec.family.trim() ? fRec.family.trim().slice(0, 48) : '';
        if (family) {
          libFonts[cleanKey] = {
            family,
            ...(typeof fRec.url === 'string' && /^https:\/\//i.test(fRec.url.trim())
              ? { url: fRec.url.trim().slice(0, 512) }
              : {}),
            ...(typeof fRec.weight === 'string' ? { weight: fRec.weight.trim().slice(0, 32) } : {}),
          };
        }
      }
    }
    const libModels3d: NonNullable<BlueprintAssetLibrary['models3d']> = {};
    if (rawAssetLib.models3d && typeof rawAssetLib.models3d === 'object' && !Array.isArray(rawAssetLib.models3d)) {
      for (const [key, val] of Object.entries(rawAssetLib.models3d as Record<string, unknown>)) {
        const cleanKey = key.trim().slice(0, 64);
        if (!cleanKey || !val || typeof val !== 'object' || Array.isArray(val)) continue;
        libModels3d[cleanKey] = { ...(val as Record<string, unknown>) };
      }
    }
    if (
      Object.keys(libBackgrounds).length > 0 ||
      Object.keys(libCharacters).length > 0 ||
      Object.keys(libProps).length > 0 ||
      Object.keys(libMedia).length > 0 ||
      Object.keys(libFonts).length > 0 ||
      Object.keys(libModels3d).length > 0
    ) {
      parsedAssetLibrary = {
        ...(Object.keys(libBackgrounds).length > 0 ? { backgrounds: libBackgrounds } : {}),
        ...(Object.keys(libCharacters).length > 0 ? { characters: libCharacters } : {}),
        ...(Object.keys(libProps).length > 0 ? { props: libProps } : {}),
        ...(Object.keys(libMedia).length > 0 ? { media: libMedia } : {}),
        ...(Object.keys(libFonts).length > 0 ? { fonts: libFonts } : {}),
        ...(Object.keys(libModels3d).length > 0 ? { models3d: libModels3d } : {}),
      };
    }
  }

  const resolvedShotsBase =
    normalizedShots && parsedAssetLibrary
      ? resolveBlueprintAssetLibraryShots(normalizedShots, parsedAssetLibrary)
      : normalizedShots;

  // After expanding assetLibrary.characters onto minimal assetRef shot entries, infer missing
  // shot.speaker from the resolved speakerCharacterId's voiceProfile / appearance.gender
  // (while preserving any explicit v4/v4.3 shot.speaker untouched).
  const resolvedShots = resolvedShotsBase?.map((sh) => {
    if (sh.speaker || sh.isNarrator || !sh.speakerCharacterId || !sh.characters?.length) {
      return sh;
    }
    const targetKey = sh.speakerCharacterId
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
      .replace(/^_+|_+$/g, '');
    const matchedChar = sh.characters.find((c) => {
      const cKey = (c.characterId || c.id || c.assetRef || c.name || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
        .replace(/^_+|_+$/g, '');
      return cKey === targetKey;
    });
    if (!matchedChar) return sh;
    const inferredSpeaker: 'male' | 'female' | undefined =
      matchedChar.appearance?.gender === 'female' ||
      matchedChar.voiceProfile === 'female_warm' ||
      matchedChar.voiceProfile === 'female_bright'
        ? 'female'
        : matchedChar.appearance?.gender === 'male' ||
            matchedChar.voiceProfile === 'male_deep' ||
            matchedChar.voiceProfile === 'male_youth' ||
            matchedChar.voiceProfile === 'male_elder'
          ? 'male'
          : undefined;
    return inferredSpeaker ? { ...sh, speaker: inferredSpeaker } : sh;
  });

  const hasMasterShots = Boolean(normalizedShots && normalizedShots.length > 0);
  const topLevelTopic =
    typeof obj.topic === 'string' && obj.topic.trim() ? obj.topic.trim() : topic;
  const hasContent = Boolean(topLevelTopic || script || hasMasterShots);

  const rawBrandObj =
    obj.brand && typeof obj.brand === 'object' ? (obj.brand as Record<string, unknown>) : null;
  const parsedBrandName =
    typeof obj.brandName === 'string'
      ? obj.brandName.trim()
      : typeof rawBrandObj?.channelName === 'string'
        ? rawBrandObj.channelName.trim()
        : typeof rawBrandObj?.name === 'string'
          ? rawBrandObj.name.trim()
          : typeof rawBrandObj?.brandName === 'string'
            ? rawBrandObj.brandName.trim()
            : undefined;

  const sanitizeFooterHandle = (val: unknown): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (trimmed.toLowerCase() === '@mycreatorhandle') return undefined;
    return trimmed;
  };
  const parsedFooterHandle =
    sanitizeFooterHandle(obj.footerHandle) ??
    sanitizeFooterHandle(obj.websiteCta) ??
    sanitizeFooterHandle(rawBrandObj?.footerHandle) ??
    sanitizeFooterHandle(rawBrandObj?.footerUrl) ??
    sanitizeFooterHandle(rawBrandObj?.cta) ??
    sanitizeFooterHandle(rawBrandObj?.websiteCta);

  const inferredVisualPreset: VisualPresetId | undefined =
    visualPreset ||
    (typeof rawStyle.id === 'string' ? mapCinemaStyleIdToVisualPreset(rawStyle.id) || undefined : undefined);

  const rawAssetsObj =
    obj.assets && typeof obj.assets === 'object' && !Array.isArray(obj.assets)
      ? (obj.assets as Record<string, unknown>)
      : null;

  const rawCustomCharsList = [
    ...(Array.isArray(obj.customCharacters) ? obj.customCharacters : []),
    ...(Array.isArray(rawAssetsObj?.customCharacters) ? rawAssetsObj.customCharacters : []),
  ];
  const importedCustomCharCount =
    rawCustomCharsList.length > 0 ? mergeImportedCustomCharacters(rawCustomCharsList) : 0;
  if (importedCustomCharCount > 0) {
    warnings.push(`Synced ${importedCustomCharCount} custom character sprite(s) to Character Studio Library`);
  }

  const parsedAssetCharacters: BlueprintCharacterSpec[] = Array.isArray(rawAssetsObj?.characters)
    ? rawAssetsObj.characters
        .map((c, cIdx) => sanitizeBlueprintCharacter(c, cIdx))
        .filter((c): c is BlueprintCharacterSpec => Boolean(c))
        .slice(0, 12)
    : [];

  const rawBpCfgObj =
    obj.blueprintConfig && typeof obj.blueprintConfig === 'object' && !Array.isArray(obj.blueprintConfig)
      ? (obj.blueprintConfig as Record<string, unknown>)
      : null;
  const parsedBlueprintConfig: NormalizedStoryboardDoc['blueprintConfig'] = rawBpCfgObj
    ? {
        depthMode:
          rawBpCfgObj.depthMode === 'storybook_zoom' ||
          rawBpCfgObj.depthMode === 'minimalist_focus' ||
          rawBpCfgObj.depthMode === 'custom'
            ? rawBpCfgObj.depthMode
            : 'cinematic_parallax',
        wpm:
          typeof rawBpCfgObj.wpm === 'number' && Number.isFinite(rawBpCfgObj.wpm)
            ? Math.max(100, Math.min(200, Math.round(rawBpCfgObj.wpm)))
            : 145,
        segmentationMode:
          rawBpCfgObj.segmentationMode === 'short_punchy' ||
          rawBpCfgObj.segmentationMode === 'paragraph'
            ? rawBpCfgObj.segmentationMode
            : 'sentence_punctuation',
        safeZoneLock1080x1920: rawBpCfgObj.safeZoneLock1080x1920 !== false,
        devanagariAutoShrink: rawBpCfgObj.devanagariAutoShrink !== false,
        ...(rawBpCfgObj.renderMode === 'volumetric_25d' || rawBpCfgObj.renderMode === '2d'
          ? { renderMode: rawBpCfgObj.renderMode as BlueprintRenderMode }
          : {}),
      }
    : undefined;
  const parsedDocRenderMode: BlueprintRenderMode | undefined =
    obj.renderMode === 'volumetric_25d' || obj.renderMode === '2d'
      ? (obj.renderMode as BlueprintRenderMode)
      : parsedBlueprintConfig?.renderMode;

  const validDepthPresetsGlobal: BlueprintDepthPreset[] = [
    'flat_2d',
    'subtle_parallax',
    'cinema_25d',
    'deep_diorama',
    'isometric_stage',
  ];
  const validEasingsGlobal: BlueprintMotionEasing[] = [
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
  const parsedDefaultDepthPreset =
    typeof rawAssetsObj?.defaultDepthPreset === 'string' &&
    validDepthPresetsGlobal.includes(rawAssetsObj.defaultDepthPreset as BlueprintDepthPreset)
      ? (rawAssetsObj.defaultDepthPreset as BlueprintDepthPreset)
      : normalizedShots?.find((sh) => sh.depthPreset)?.depthPreset;
  const parsedDefaultEasing =
    typeof rawAssetsObj?.defaultEasing === 'string' &&
    validEasingsGlobal.includes(rawAssetsObj.defaultEasing as BlueprintMotionEasing)
      ? (rawAssetsObj.defaultEasing as BlueprintMotionEasing)
      : normalizedShots?.find((sh) => sh.easing)?.easing;

  const parsedAssets: OmniFlowBlueprintAssets | undefined =
    parsedAssetCharacters.length > 0 ||
    parsedDefaultDepthPreset ||
    parsedDefaultEasing ||
    typeof rawAssetsObj?.safeZoneLock1080x1920 === 'boolean' ||
    typeof rawAssetsObj?.devanagariAutoShrink === 'boolean'
      ? {
          ...(parsedAssetCharacters.length > 0 ? { characters: parsedAssetCharacters } : {}),
          ...(parsedDefaultDepthPreset ? { defaultDepthPreset: parsedDefaultDepthPreset } : {}),
          ...(parsedDefaultEasing ? { defaultEasing: parsedDefaultEasing } : {}),
          ...(typeof rawAssetsObj?.safeZoneLock1080x1920 === 'boolean'
            ? { safeZoneLock1080x1920: rawAssetsObj.safeZoneLock1080x1920 }
            : {}),
          ...(typeof rawAssetsObj?.devanagariAutoShrink === 'boolean'
            ? { devanagariAutoShrink: rawAssetsObj.devanagariAutoShrink }
            : {}),
        }
      : undefined;

  const parsedLanguage =
    typeof obj.language === 'string' && obj.language.trim()
      ? obj.language.trim()
      : undefined;
  const rawSeoObj =
    obj.seo && typeof obj.seo === 'object' && !Array.isArray(obj.seo)
      ? (obj.seo as Record<string, unknown>)
      : null;
  const parsedSeo: StoryboardSeoMetadata | undefined =
    rawSeoObj &&
    (typeof rawSeoObj.title === 'string' ||
      typeof rawSeoObj.description === 'string' ||
      Array.isArray(rawSeoObj.hashtags))
      ? {
          title: typeof rawSeoObj.title === 'string' ? rawSeoObj.title.trim() : presetName,
          description: typeof rawSeoObj.description === 'string' ? rawSeoObj.description.trim() : '',
          hashtags: Array.isArray(rawSeoObj.hashtags)
            ? rawSeoObj.hashtags
                .map((h) => String(h || '').trim())
                .filter(Boolean)
                .slice(0, 20)
            : [],
          ...(Array.isArray(rawSeoObj.relatedKeywords)
            ? {
                relatedKeywords: rawSeoObj.relatedKeywords
                  .map((k) => String(k || '').trim())
                  .filter(Boolean)
                  .slice(0, 20),
              }
            : {}),
        }
      : undefined;

  const rawSchemaVersion =
    typeof obj.schemaVersion === 'string' && obj.schemaVersion.trim() ? obj.schemaVersion.trim() : '';
  const uniqueWarnings = Array.from(new Set(warnings));
  const resolvedBrandBlock: OmniFlowSmartPresetFile['brand'] =
    rawBrandObj || parsedBrandName !== undefined || parsedFooterHandle !== undefined
      ? {
          ...(parsedBrandName !== undefined ? { name: parsedBrandName } : {}),
          ...(typeof rawBrandObj?.logo === 'string' && rawBrandObj.logo.trim()
            ? { logo: rawBrandObj.logo.trim() }
            : typeof rawBrandObj?.logoUrl === 'string' && rawBrandObj.logoUrl.trim()
              ? { logo: rawBrandObj.logoUrl.trim() }
              : {}),
          ...(parsedFooterHandle !== undefined ? { footerUrl: parsedFooterHandle } : {}),
          ...(BRAND_PLACEMENT_OPTIONS.some((o) => o.id === rawBrandObj?.placementMode)
            ? { placementMode: rawBrandObj!.placementMode as BrandPlacementMode }
            : {}),
          ...(typeof rawBrandObj?.customBrandShots === 'string'
            ? { customBrandShots: rawBrandObj.customBrandShots.trim() }
            : {}),
        }
      : undefined;
  const parseRootHudBadgeCfg = (raw: unknown): BlueprintHudBadgePositionConfig | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const b = raw as Record<string, unknown>;
    const out: BlueprintHudBadgePositionConfig = {};
    if (typeof b.show === 'boolean') out.show = b.show;
    if (typeof b.x === 'number' && Number.isFinite(b.x)) out.x = b.x;
    if (typeof b.y === 'number' && Number.isFinite(b.y)) out.y = b.y;
    return Object.keys(out).length > 0 ? out : undefined;
  };
  const rootBrandBadgeCfg = parseRootHudBadgeCfg(obj.brandBadge);
  const rootFooterHandleCfg = parseRootHudBadgeCfg(obj.footerHandleConfig);
  const resolvedShotsWithRootHud = resolvedShots?.map((sh) => ({
    ...sh,
    ...(sh.brandBadge || rootBrandBadgeCfg ? { brandBadge: sh.brandBadge ?? rootBrandBadgeCfg } : {}),
    ...(sh.footerHandleConfig || rootFooterHandleCfg
      ? { footerHandleConfig: sh.footerHandleConfig ?? rootFooterHandleCfg }
      : {}),
    ...(sh.hideCaption !== undefined
      ? {}
      : parsedRootHideCaption !== undefined
        ? { hideCaption: parsedRootHideCaption }
        : {}),
    ...(sh.captionY !== undefined
      ? {}
      : parsedRootCaptionY !== undefined
        ? { captionY: parsedRootCaptionY }
        : {}),
    ...(sh.captionFontSize !== undefined
      ? {}
      : parsedRootCaptionScale !== undefined
        ? { captionFontSize: parsedRootCaptionScale }
        : {}),
    ...(sh.captionVariant !== undefined
      ? {}
      : parsedRootCaptionVariant !== undefined
        ? { captionVariant: parsedRootCaptionVariant }
        : {}),
  }));

  const preset: OmniFlowSmartPresetFile = {
    schemaVersion: hasMasterShots
      ? rawSchemaVersion === '4.4'
        ? '4.4'
        : 'omniflow-master-blueprint-v5'
      : 'omniflow-style-animation-v3',
    presetKind: hasMasterShots ? 'master_video_blueprint' : 'style_animation_config',
    presetName,
    ...(parsedLanguage ? { language: parsedLanguage } : {}),
    ...(topLevelTopic ? { topic: topLevelTopic } : {}),
    ...(parsedBrandName !== undefined ? { brandName: parsedBrandName } : {}),
    ...(parsedFooterHandle !== undefined ? { footerHandle: parsedFooterHandle } : {}),
    ...(resolvedBrandBlock ? { brand: resolvedBrandBlock } : {}),
    ...(rootBrandBadgeCfg ? { brandBadge: rootBrandBadgeCfg } : {}),
    ...(rootFooterHandleCfg ? { footerHandleConfig: rootFooterHandleCfg } : {}),
    description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
    rich2dSceneEngineEnabled,
    ...(parsedDocRenderMode ? { renderMode: parsedDocRenderMode } : {}),
    ...(inferredVisualPreset ? { visualPreset: inferredVisualPreset } : {}),
    format: {
      aspectRatio: formatAspectRatio || '9:16',
      ...(formatResolution ? { resolution: formatResolution } : {}),
      ...(formatFps ? { fps: formatFps } : {}),
    },
    lighting: {
      volumetricLayers: parsedVolumetricLayers,
      glowIntensity: parsedGlowIntensity,
    },
    captionStyle: {
      pillStyle: parsedPillStyle,
      ...(parsedRootPillDesign ? { pillDesign: parsedRootPillDesign } : {}),
      ...(parsedRootCaptionScale !== undefined ? { scale: parsedRootCaptionScale } : {}),
      ...(parsedRootCaptionPosition ? { position: parsedRootCaptionPosition } : {}),
      ...(parsedRootYPercent !== undefined ? { yPercent: parsedRootYPercent } : {}),
      ...(parsedRootYOffsetPercent !== undefined ? { yOffsetPercent: parsedRootYOffsetPercent } : {}),
      fontWeight: parsedFontWeight,
      highlightAccent: parsedHighlightAccent,
      ...(parsedRootHideCaption !== undefined ? { hideCaption: parsedRootHideCaption } : {}),
      ...(parsedRootCaptionY !== undefined ? { captionY: parsedRootCaptionY } : {}),
      ...(parsedRootCaptionVariant !== undefined ? { captionVariant: parsedRootCaptionVariant } : {}),
    },
    ...(parsedAnimation ? { animation: parsedAnimation } : {}),
    ...(parsedBlueprintConfig ? { blueprintConfig: parsedBlueprintConfig } : {}),
    ...(parsedAssets ? { assets: parsedAssets } : {}),
    audio: {
      voiceMode,
      ...(parsedVoiceId ? { voiceId: parsedVoiceId } : {}),
      ...(parsedExtractedSourceMode ? { extractedSourceMode: parsedExtractedSourceMode } : {}),
      speechCadence,
      bgmEnabled: parsedBgmEnabled,
      bgmMode,
      ...(parsedBgmStartSec !== undefined ? { bgmStartSec: parsedBgmStartSec } : {}),
      cinemaSfx,
      ...(parsedAutoExtendDuration !== undefined
        ? { autoExtendDuration: parsedAutoExtendDuration }
        : {}),
      masteringCurve: 'transparent_broadcast_14lufs',
    },
    style: {
      id: typeof rawStyle.id === 'string' ? rawStyle.id : undefined,
      name: styleName,
      ...(cardThemeStyle ? { cardThemeStyle } : {}),
      primaryBg,
      secondaryBg: sanitizeHexColor(rawStyle.secondaryBg, deriveHarmonicSecondaryBg(primaryBg)),
      accentGlow,
      metallicAccent: sanitizeHexColor(
        rawStyle.metallicAccent,
        deriveMetallicHighlight(accentGlow),
      ),
      atmosphere,
      cameraMotion,
      artDirectionNote,
      lockStyle: rawStyle.lockStyle === true,
    },
    ...(parsedSeo ? { seo: parsedSeo } : {}),
    ...(parsedAssetLibrary ? { assetLibrary: parsedAssetLibrary } : {}),
    ...(uniqueWarnings.length > 0 ? { importWarnings: uniqueWarnings } : {}),
    ...(hasMasterShots
      ? {
          shots: (resolvedShotsWithRootHud || []).map((sh, idx) =>
            sanitizeBlueprintShotSpec(sh, {
              aspectRatio: formatAspectRatio || '9:16',
              shotIndex: idx,
              warnings,
              hasLockedExternalAudio: typeof sh.durationSec === 'number' && sh.durationSec >= 0.25,
            }),
          ),
        }
      : {}),
    ...(hasContent
      ? {
          content: {
            ...(topLevelTopic ? { topic: topLevelTopic } : {}),
            ...(script ? { script } : {}),
            ...(formatAspectRatio ? { aspectRatio: formatAspectRatio } : {}),
            ...(resolvedShotsWithRootHud && resolvedShotsWithRootHud.length > 0
              ? {
                  shots: resolvedShotsWithRootHud.map((sh, idx) =>
                    sanitizeBlueprintShotSpec(sh, {
                      aspectRatio: formatAspectRatio || '9:16',
                      shotIndex: idx,
                      hasLockedExternalAudio:
                        typeof sh.durationSec === 'number' && sh.durationSec >= 0.25,
                    }),
                  ),
                }
              : {}),
          },
        }
      : {}),
  };

  const finalWarnings = Array.from(new Set(warnings));
  if (finalWarnings.length > 0) {
    preset.importWarnings = finalWarnings;
  }

  const warningSuffix =
    finalWarnings.length > 0 ? ` (${finalWarnings.length} diagnostic warning${finalWarnings.length > 1 ? 's' : ''})` : '';
  const summaryToast = hasMasterShots
    ? `✅ Loaded Master Blueprint JSON "${presetName}" — ${normalizedShots!.length} shot${normalizedShots!.length > 1 ? 's' : ''}, 2D scenes, style, audio & captions populated${warningSuffix}.`
    : `✅ Applied Style & Animation JSON "${presetName}" — 2D Engine ${rich2dSceneEngineEnabled ? 'ON' : 'OFF'}, style, motion & format synced${warningSuffix}.`;

  return { ok: true, preset, summaryToast, warnings: finalWarnings };
}

/**
 * Loads the persisted Reusable Brand Format DNA from localStorage (never contains old script/shots).
 */
export function loadReusableBrandFormat(): ReusableBrandFormatDna | null {
  try {
    const raw = localStorage.getItem(REUSABLE_BRAND_FORMAT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReusableBrandFormatDna>;
    if (!parsed || typeof parsed !== 'object' || !parsed.visualStyle || !parsed.brand) {
      return null;
    }
    return {
      schemaVersion: 'omniflow-brand-format-v2',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      brand: {
        channelName:
          typeof parsed.brand.channelName === 'string' && parsed.brand.channelName.trim()
            ? parsed.brand.channelName.trim()
            : 'Pandit Ji Online',
        footerHandle:
          typeof parsed.brand.footerHandle === 'string' ? parsed.brand.footerHandle.trim() : '',
      },
      format: {
        aspectRatio:
          parsed.format?.aspectRatio && VALID_ASPECT_RATIOS.has(parsed.format.aspectRatio as RenderAspectRatio)
            ? (parsed.format.aspectRatio as RenderAspectRatio)
            : '9:16',
      },
      visualStyle: {
        id: typeof parsed.visualStyle.id === 'string' ? parsed.visualStyle.id : undefined,
        name:
          typeof parsed.visualStyle.name === 'string' && parsed.visualStyle.name.trim()
            ? parsed.visualStyle.name.trim()
            : 'Vedic Temple Gold & Cosmic',
        primaryBg: sanitizeHexColor(parsed.visualStyle.primaryBg, '#0C071B'),
        secondaryBg: sanitizeHexColor(parsed.visualStyle.secondaryBg, '#1E1136'),
        accentGlow: sanitizeHexColor(parsed.visualStyle.accentGlow, '#F59E0B'),
        metallicAccent: sanitizeHexColor(parsed.visualStyle.metallicAccent, '#FDE68A'),
        atmosphere: parsed.visualStyle.atmosphere || 'sacred_mandala',
        cameraMotion: parsed.visualStyle.cameraMotion || 'slow_dolly',
        artDirectionNote:
          typeof parsed.visualStyle.artDirectionNote === 'string'
            ? parsed.visualStyle.artDirectionNote
            : '4-layer volumetric cinema lighting, smooth 60fps parallax motion, zero clip-art.',
        lockStyle: parsed.visualStyle.lockStyle !== false,
      },
      lighting: {
        volumetricLayers:
          typeof parsed.lighting?.volumetricLayers === 'number' &&
          Number.isFinite(parsed.lighting.volumetricLayers)
            ? Math.max(0, Math.min(6, Math.round(parsed.lighting.volumetricLayers)))
            : 4,
        glowIntensity:
          typeof parsed.lighting?.glowIntensity === 'number' &&
          Number.isFinite(parsed.lighting.glowIntensity)
            ? parsed.lighting.glowIntensity
            : 0.88,
      },
      captionStyle: {
        pillStyle: parsed.captionStyle?.pillStyle || 'glass_cinema',
        fontWeight: parsed.captionStyle?.fontWeight || 'bold',
        highlightAccent: sanitizeHexColor(
          parsed.captionStyle?.highlightAccent,
          sanitizeHexColor(parsed.visualStyle.accentGlow, '#F59E0B'),
        ),
      },
      audio: {
        voiceMode: parsed.audio?.voiceMode || 'hi_madhur_male',
        speechCadence: 1.0,
        bgmMode: parsed.audio?.bgmMode || 'auto_match',
        cinemaSfx: typeof parsed.audio?.cinemaSfx === 'boolean' ? parsed.audio.cinemaSfx : true,
        masteringCurve: 'transparent_broadcast_14lufs',
      },
    };
  } catch {
    return null;
  }
}

/**
 * Persists ONLY the Reusable Brand Format DNA (Visual Style, Lighting, Captions, Brand Handle,
 * Aspect Ratio, and Audio Mastering Curve) to localStorage — strictly WITHOUT old script text or shot drawings.
 */
export function saveReusableBrandFormat(dna: ReusableBrandFormatDna): void {
  try {
    localStorage.setItem(
      REUSABLE_BRAND_FORMAT_KEY,
      JSON.stringify({
        ...dna,
        schemaVersion: 'omniflow-brand-format-v2',
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function buildBrandFormatDnaFromStudioState(params: {
  brandName?: string;
  footerHandle?: string;
  aspectRatio?: RenderAspectRatio;
  style: CinemaVisualStylePreset;
  isStyleLocked: boolean;
  voiceMode: FreeHindiVoiceId;
  bgmMode: BgmMode;
  cinemaSfx: boolean;
  glowIntensity?: number;
  captionPillStyle?: BrandCaptionPillStyle;
}): ReusableBrandFormatDna {
  const {
    brandName,
    footerHandle,
    aspectRatio,
    style,
    isStyleLocked,
    voiceMode,
    bgmMode,
    cinemaSfx,
    glowIntensity = 0.88,
    captionPillStyle = 'glass_cinema',
  } = params;

  return {
    schemaVersion: 'omniflow-brand-format-v2',
    updatedAt: new Date().toISOString(),
    brand: {
      channelName: (brandName || 'Pandit Ji Online').trim(),
      footerHandle: typeof footerHandle === 'string' ? footerHandle.trim() : '',
    },
    format: {
      aspectRatio: aspectRatio && VALID_ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : '9:16',
    },
    visualStyle: {
      id: style.isBuiltIn ? style.id : undefined,
      name: style.name,
      primaryBg: style.primaryBg,
      secondaryBg: style.secondaryBg,
      accentGlow: style.accentGlow,
      metallicAccent: style.metallicAccent,
      atmosphere: style.atmosphere,
      cameraMotion: style.cameraMotion,
      artDirectionNote: style.artDirectionNote,
      lockStyle: isStyleLocked,
    },
    lighting: {
      volumetricLayers: 4,
      glowIntensity,
    },
    captionStyle: {
      pillStyle: captionPillStyle,
      fontWeight: 'bold',
      highlightAccent: style.accentGlow,
    },
    audio: {
      voiceMode,
      speechCadence: 1.0,
      bgmMode,
      cinemaSfx,
      masteringCurve: 'transparent_broadcast_14lufs',
    },
  };
}

/**
 * Converts a normalized storyboard scene into a clean, human-editable Master Blueprint shot entry.
 */
export function storyboardSceneToBlueprintShot(
  sc: NormalizedStoryboardDoc['scenes'][number],
  idx: number,
  visualPreset: VisualPresetId,
): BlueprintShotSpec {
  if (sc.customAnim?.blueprintShot) {
    return {
      ...sc.customAnim.blueprintShot,
      ...(sc.engineLayer !== undefined && !sc.customAnim.blueprintShot.engineLayer
        ? { engineLayer: sc.engineLayer }
        : {}),
      ...(sc.layerOrder && !sc.customAnim.blueprintShot.layerOrder ? { layerOrder: sc.layerOrder } : {}),
      ...(sc.depthMode && !sc.customAnim.blueprintShot.depthMode ? { depthMode: sc.depthMode } : {}),
      ...(sc.webgl3d !== undefined && !sc.customAnim.blueprintShot.webgl3d ? { webgl3d: sc.webgl3d } : {}),
      ...(sc.scene3d !== undefined && !sc.customAnim.blueprintShot.scene3d ? { scene3d: sc.scene3d } : {}),
      narration: sc.narration || sc.customAnim.blueprintShot.narration,
      durationSec: sc.durationSec || sc.duration_sec || sc.customAnim.blueprintShot.durationSec || 6,
      captionText: sc.caption || sc.customAnim.blueprintShot.captionText,
    };
  }
  const dir = sc.customAnim?.customDirective;
  const inferredSceneType: BlueprintSceneType =
    dir?.layout === 'comparison' || sc.layoutMode === 'split_compare'
      ? 'comparison_card'
      : dir?.layout === 'multi_point' || sc.layoutMode === 'bullet_list_123'
        ? 'checklist'
        : visualPreset === 'vedic_astrology'
          ? 'vedic_frame'
          : visualPreset === 'educational' || visualPreset === 'finance_facts'
            ? 'diagram'
            : 'cartoon_story';
  const inferredBg: BlueprintBackgroundId =
    visualPreset === 'vedic_astrology'
      ? idx % 2 === 0
        ? 'temple'
        : 'cosmos'
      : visualPreset === 'educational'
        ? 'study_room'
        : visualPreset === 'finance_facts'
          ? 'office'
          : visualPreset === 'motivation'
            ? 'sunrise_peak'
            : visualPreset === 'storytelling'
              ? 'nature_hills'
              : 'minimal_studio';
  const defaultRole: BlueprintCharacterRole =
    sc.customAnim?.characterRig ||
    (visualPreset === 'vedic_astrology'
      ? 'sage'
      : visualPreset === 'finance_facts'
        ? 'founder'
        : visualPreset === 'storytelling'
          ? 'student'
          : visualPreset === 'motivation'
            ? 'seeker'
            : 'educator');
  const defaultAction: BlueprintCharacterAction =
    sc.customAnim?.characterGesture === 'walking'
      ? 'walking'
      : sc.customAnim?.characterGesture === 'meditating'
        ? 'meditating'
        : sc.customAnim?.characterGesture === 'pointing'
          ? 'pointing'
          : idx % 2 === 0
            ? 'speaking'
            : 'pointing';
  const defaultProp: BlueprintPropType =
    visualPreset === 'vedic_astrology'
      ? idx % 2 === 0
        ? 'kundali_wheel'
        : 'diya'
      : visualPreset === 'finance_facts'
        ? 'chart'
        : visualPreset === 'educational'
          ? 'book'
          : 'lightbulb';

  return {
    narration: sc.narration,
    durationSec: Number((sc.durationSec || sc.duration_sec || 6).toFixed(1)),
    sceneType: inferredSceneType,
    background: inferredBg,
    characters: [
      {
        role: defaultRole,
        style: 'illustrated',
        pose: defaultAction === 'meditating' ? 'meditating' : 'standing',
        expression: idx === 0 ? 'confident' : 'happy',
        action: defaultAction,
        position: 'left',
        ...(defaultRole === 'sage'
          ? {
              appearance: {
                gender: 'male',
                ageGroup: 'elder',
                hairStyle: 'traditional_shikha',
                outfitType: 'kurta',
                accessory: 'tilak',
                beardStyle: 'none',
              },
            }
          : {}),
      },
    ],
    props: [{ type: defaultProp, position: 'right' }],
    cameraMove: sc.camera_move || 'zoom_in',
    captionText: sc.caption || sc.narration,
    ...(sc.title ? { title: sc.title } : {}),
    ...(dir?.badge ? { badge: dir.badge } : {}),
    ...(sc.speaker ? { speaker: sc.speaker } : {}),
    ...(sc.speakerCharacterId ? { speakerCharacterId: sc.speakerCharacterId } : {}),
    ...(sc.customAnim?.styleOverrideId ? { styleOverrideId: sc.customAnim.styleOverrideId } : {}),
    ...(dir?.items && dir.items.length > 0 ? { items: dir.items } : {}),
    ...(dir?.leftLabel ? { leftLabel: dir.leftLabel } : {}),
    ...(dir?.leftText ? { leftText: dir.leftText } : {}),
    ...(dir?.rightLabel ? { rightLabel: dir.rightLabel } : {}),
    ...(dir?.rightText ? { rightText: dir.rightText } : {}),
    ...(dir?.highlightCallout ? { highlightCallout: dir.highlightCallout } : {}),
    ...(sc.houses && sc.houses.length > 0 ? { houses: sc.houses } : {}),
    ...(sc.engineLayer !== undefined ? { engineLayer: sc.engineLayer } : {}),
    ...(sc.layerOrder ? { layerOrder: sc.layerOrder } : {}),
    ...(sc.depthMode ? { depthMode: sc.depthMode } : {}),
    ...(sc.webgl3d !== undefined ? { webgl3d: sc.webgl3d } : {}),
    ...(sc.scene3d !== undefined ? { scene3d: sc.scene3d } : {}),
  };
}

/**
 * Extracts deduplicated character assets from a list of BlueprintShotSpec shots
 * (used for both full v5 Blueprint JSON export and Style-Only DNA extraction).
 */
export function extractAssetCharactersFromShots(
  shots: BlueprintShotSpec[] | undefined,
): BlueprintCharacterSpec[] {
  if (!shots || shots.length === 0) return [];
  const seen = new Map<string, BlueprintCharacterSpec>();
  for (const shot of shots) {
    for (const ch of shot.characters || []) {
      const key = (ch.characterId || ch.id || ch.name || ch.role || 'character')
        .toLowerCase()
        .trim();
      if (!seen.has(key)) {
        seen.set(key, {
          ...ch,
          ...(ch.appearance ? { appearance: { ...ch.appearance } } : {}),
        });
      }
    }
  }
  return Array.from(seen.values()).slice(0, 10);
}

/**
 * Strips all old video-specific topic, script dialogue, and shot narration/captions
 * from any saved Blueprint or Style JSON while preserving 100% of its visual & audio DNA
 * (assets/characters, color palette, typography/safe-zone settings, 2.5D depthPreset/easing,
 * blueprintConfig, and audio.bgmEnabled / BGM preferences).
 */
export function stripBlueprintToStyleOnlyPreset(
  preset: OmniFlowSmartPresetFile,
): OmniFlowSmartPresetFile {
  const sourceShots =
    preset.shots && preset.shots.length > 0
      ? preset.shots
      : preset.content?.shots && preset.content.shots.length > 0
        ? preset.content.shots
        : [];

  const extractedCharacters =
    preset.assets?.characters && preset.assets.characters.length > 0
      ? preset.assets.characters
      : extractAssetCharactersFromShots(sourceShots);

  const firstDepthPreset =
    preset.assets?.defaultDepthPreset ||
    sourceShots.find((s) => s.depthPreset)?.depthPreset ||
    (preset.blueprintConfig?.depthMode === 'storybook_zoom'
      ? 'deep_diorama'
      : preset.blueprintConfig?.depthMode === 'minimalist_focus'
        ? 'subtle_parallax'
        : 'cinema_25d');

  const firstEasing =
    preset.assets?.defaultEasing ||
    sourceShots.find((s) => s.easing)?.easing ||
    (preset.blueprintConfig?.depthMode === 'storybook_zoom'
      ? 'spring_soft'
      : preset.blueprintConfig?.depthMode === 'minimalist_focus'
        ? 'ease_out_cubic'
        : 'ease_in_out_cubic');

  const firstSafeZoneOverride = sourceShots.find((s) => s.customOverride?.safeZoneOverride)
    ?.customOverride?.safeZoneOverride;
  const safeZoneLock1080x1920 =
    preset.assets?.safeZoneLock1080x1920 ??
    preset.blueprintConfig?.safeZoneLock1080x1920 ??
    (firstSafeZoneOverride?.maxCaptionWidthNorm !== undefined ? true : true);
  const devanagariAutoShrink =
    preset.assets?.devanagariAutoShrink ??
    preset.blueprintConfig?.devanagariAutoShrink ??
    sourceShots.find((s) => typeof s.captionAutoShrink === 'boolean')?.captionAutoShrink ??
    true;

  const inferredDepthMode: NonNullable<NormalizedStoryboardDoc['blueprintConfig']>['depthMode'] =
    preset.blueprintConfig?.depthMode ||
    (firstDepthPreset === 'deep_diorama'
      ? 'storybook_zoom'
      : firstDepthPreset === 'subtle_parallax' || firstDepthPreset === 'flat_2d'
        ? 'minimalist_focus'
        : 'cinematic_parallax');

  const nextBlueprintConfig: NonNullable<NormalizedStoryboardDoc['blueprintConfig']> = {
    depthMode: inferredDepthMode,
    wpm: preset.blueprintConfig?.wpm ?? 145,
    segmentationMode: preset.blueprintConfig?.segmentationMode ?? 'sentence_punctuation',
    safeZoneLock1080x1920,
    devanagariAutoShrink,
  };

  return {
    _aiBuilderContract: createCompactAiBuilderContract(),
    schemaVersion: 'omniflow-master-blueprint-v5',
    presetKind: 'style_animation_config',
    presetName: preset.presetName,
    ...(preset.brandName ? { brandName: preset.brandName } : {}),
    ...(preset.footerHandle !== undefined ? { footerHandle: preset.footerHandle } : {}),
    ...(preset.brand ? { brand: { ...preset.brand } } : {}),
    description: `Style-Only DNA extracted from "${preset.presetName}" (old topic, script & shot dialogue stripped; characters, palette, typography/safe-zone, 2.5D depth & audio preferences preserved).`,
    exportedAt: preset.exportedAt || new Date().toISOString(),
    rich2dSceneEngineEnabled: preset.rich2dSceneEngineEnabled !== false,
    ...(preset.renderMode ? { renderMode: preset.renderMode } : {}),
    ...(preset.visualPreset ? { visualPreset: preset.visualPreset } : {}),
    ...(preset.format ? { format: { ...preset.format } } : {}),
    ...(preset.lighting ? { lighting: { ...preset.lighting } } : {}),
    ...(preset.captionStyle ? { captionStyle: { ...preset.captionStyle } } : {}),
    ...(preset.animation ? { animation: { ...preset.animation, sceneDirectives: [] } } : {}),
    blueprintConfig: nextBlueprintConfig,
    assets: {
      ...(extractedCharacters.length > 0 ? { characters: extractedCharacters } : {}),
      ...(preset.customCharacters && preset.customCharacters.length > 0
        ? { customCharacters: preset.customCharacters }
        : preset.assets?.customCharacters && preset.assets.customCharacters.length > 0
          ? { customCharacters: preset.assets.customCharacters }
          : {}),
      defaultDepthPreset: firstDepthPreset,
      defaultEasing: firstEasing,
      safeZoneLock1080x1920,
      devanagariAutoShrink,
    },
    ...(preset.assetLibrary ? { assetLibrary: preset.assetLibrary } : {}),
    ...(preset.importWarnings && preset.importWarnings.length > 0
      ? { importWarnings: [...preset.importWarnings] }
      : {}),
    audio: {
      ...preset.audio,
      bgmEnabled:
        typeof preset.audio.bgmEnabled === 'boolean'
          ? preset.audio.bgmEnabled
          : preset.audio.bgmMode !== 'none',
    },
    style: {
      ...preset.style,
      lockStyle: true,
    },
    ...(preset.customCharacters && preset.customCharacters.length > 0
      ? { customCharacters: preset.customCharacters }
      : {}),
  };
}

/**
 * Resolves the updated `CreatorBrandProfile` when importing a Blueprint JSON preset.
 * On full blueprint imports (`!isStyleOnlyImport`), omitted `brandName` or `footerHandle`
 * cleanly resets previous stale brand text to `''` instead of carrying over the prior blueprint's channel/CTA.
 */
export function resolveBrandProfileOnBlueprintImport(
  prevBrand: CreatorBrandProfile,
  preset: Pick<OmniFlowSmartPresetFile, 'brand' | 'brandName' | 'footerHandle' | 'captionStyle'>,
  inferredPresetId: VisualPresetId,
  isStyleOnlyImport = false,
  opts?: { preserveBrandWhenOmitted?: boolean },
): CreatorBrandProfile {
  const presetBrandBlock = preset.brand;
  const hasExplicitBrandName =
    presetBrandBlock?.name !== undefined || preset.brandName !== undefined;
  const resolvedPresetBrandName =
    presetBrandBlock?.name !== undefined
      ? presetBrandBlock.name.trim()
      : preset.brandName !== undefined
        ? preset.brandName.trim()
        : '';
  const resolvedPresetLogo =
    typeof presetBrandBlock?.logo === 'string' && presetBrandBlock.logo.trim()
      ? presetBrandBlock.logo.trim()
      : '';
  const hasPresetFooterHandle =
    presetBrandBlock?.footerUrl !== undefined || preset.footerHandle !== undefined;
  const resolvedPresetFooter =
    presetBrandBlock?.footerUrl !== undefined
      ? presetBrandBlock.footerUrl.trim()
      : preset.footerHandle !== undefined
        ? preset.footerHandle.trim()
        : '';
  const resolvedPresetPlacement = presetBrandBlock?.placementMode;
  const resolvedPresetCustomShots = presetBrandBlock?.customBrandShots;
  const shouldResetOmittedBrandText = !isStyleOnlyImport && !opts?.preserveBrandWhenOmitted;
  const userHidBrandBadge = prevBrand.hideBrandBadge === true;
  const userHidCaptions = prevBrand.hideCaptions === true;
  const nextBrandName = userHidBrandBadge
    ? ''
    : hasExplicitBrandName
      ? resolvedPresetBrandName
      : shouldResetOmittedBrandText
        ? ''
        : prevBrand.brandName;
  const nextFooterHandle = userHidBrandBadge
    ? ''
    : hasPresetFooterHandle
      ? resolvedPresetFooter
      : shouldResetOmittedBrandText
        ? ''
        : prevBrand.websiteCta;

  return {
    ...prevBrand,
    brandName: nextBrandName,
    ...(resolvedPresetLogo && !userHidBrandBadge ? { logoUrl: resolvedPresetLogo } : {}),
    websiteCta: nextFooterHandle,
    ...(resolvedPresetPlacement ? { placementMode: resolvedPresetPlacement } : {}),
    ...(resolvedPresetCustomShots !== undefined
      ? { customBrandShots: resolvedPresetCustomShots }
      : {}),
    ...(userHidBrandBadge ? { hideBrandBadge: true } : {}),
    ...(userHidCaptions ? { hideCaptions: true } : {}),
    ...(preset.captionStyle?.pillDesign
      ? { captionPillDesign: preset.captionStyle.pillDesign }
      : {}),
    ...(preset.captionStyle?.scale !== undefined
      ? { captionScale: Math.max(0.75, Math.min(1.35, preset.captionStyle.scale)) }
      : {}),
    ...(preset.captionStyle?.position
      ? { captionPosition: preset.captionStyle.position }
      : {}),
    ...(preset.captionStyle?.yOffsetPercent !== undefined
      ? { captionYOffsetPercent: Math.max(-12, Math.min(12, preset.captionStyle.yOffsetPercent)) }
      : {}),
    visualPreset: inferredPresetId,
  };
}

/**
 * Builds a Unified Master Video & Scene Blueprint `.json` (`omniflow-master-blueprint-v5`)
 * preserving the complete v5 schema: `assets` (characters, customCharacters, default depthPreset/easing,
 * typography/safe-zone flags), `blueprintConfig`, exact shot timings (`durationSec`), `depthPreset`,
 * prop `carryState`, and `audio.bgmEnabled`.
 */
export function buildCurrentStudioPresetFile(params: {
  presetName?: string;
  brandName?: string;
  brandLogo?: string;
  footerHandle?: string;
  brandPlacementMode?: BrandPlacementMode;
  customBrandShots?: string;
  voiceMode: FreeHindiVoiceId;
  bgmMode: BgmMode;
  bgmEnabled?: boolean;
  cinemaSfx: boolean;
  style: CinemaVisualStylePreset;
  isStyleLocked: boolean;
  visualPreset?: VisualPresetId;
  rich2dSceneEngineEnabled?: boolean;
  renderMode?: BlueprintRenderMode;
  aspectRatio?: RenderAspectRatio;
  resolution?: BrowserExportResolution;
  fps?: BrowserExportFps;
  glowIntensity?: number;
  captionPillStyle?: BrandCaptionPillStyle;
  defaultLayout?: CustomShotDirectiveLayout;
  defaultMotionDirection?: CustomShotMotionDirection;
  sceneDirectives?: StyleAnimationSceneDirectiveEntry[];
  blueprintConfig?: NormalizedStoryboardDoc['blueprintConfig'];
  storyboard?: NormalizedStoryboardDoc;
  includeStoryboard?: boolean;
  includeShots?: boolean;
  topic?: string;
}): OmniFlowSmartPresetFile {
  const {
    presetName,
    brandName,
    brandLogo,
    footerHandle,
    brandPlacementMode,
    customBrandShots,
    voiceMode,
    bgmMode,
    bgmEnabled: explicitBgmEnabled,
    cinemaSfx,
    style,
    isStyleLocked,
    visualPreset,
    rich2dSceneEngineEnabled = true,
    renderMode: explicitRenderMode,
    aspectRatio = '9:16',
    resolution = '1080p',
    fps = 60,
    glowIntensity = style.glowIntensity ?? 0.88,
    captionPillStyle = style.captionPillStyle ?? 'glass_cinema',
    defaultLayout = style.defaultLayout || 'auto',
    defaultMotionDirection = style.defaultMotionDirection || 'auto',
    sceneDirectives: explicitSceneDirectives,
    blueprintConfig: explicitBlueprintConfig,
    storyboard,
    includeShots = true,
    topic,
  } = params;

  const cleanName = (presetName || style.name || 'OmniFlow Master Blueprint').trim();
  const cleanBrandName = (brandName || 'OmniFlow Studio').trim();
  const cleanBrandLogo = (brandLogo || storyboard?.brand?.logo || storyboard?.brand?.logoUrl || '').trim();
  const cleanFooterHandle = typeof footerHandle === 'string' ? footerHandle.trim() : '';
  const effectiveBrandPlacement: BrandPlacementMode =
    brandPlacementMode || storyboard?.brand?.placementMode || 'always_on';
  const cleanCustomBrandShots = (
    customBrandShots ??
    storyboard?.brand?.customBrandShots ??
    ''
  ).trim();
  const effectiveVisualPreset = visualPreset || style.visualPresetId || 'custom_topic';
  const effectiveBgmEnabled =
    typeof explicitBgmEnabled === 'boolean'
      ? explicitBgmEnabled
      : typeof storyboard?.audio?.bgmEnabled === 'boolean'
        ? storyboard.audio.bgmEnabled
        : bgmMode !== 'none';

  const storyboardDirectives: StyleAnimationSceneDirectiveEntry[] = storyboard
    ? storyboard.scenes
        .map((sc, idx) =>
          sc.customAnim?.customDirective
            ? { sceneIndex: idx, directive: { ...sc.customAnim.customDirective } }
            : null,
        )
        .filter((item): item is StyleAnimationSceneDirectiveEntry => Boolean(item))
    : [];
  const sceneDirectives: StyleAnimationSceneDirectiveEntry[] = !includeShots
    ? []
    : explicitSceneDirectives !== undefined
      ? explicitSceneDirectives
      : style.sceneDirectives && style.sceneDirectives.length > 0
        ? style.sceneDirectives
        : storyboardDirectives;

  const mappedStoryboardShots: BlueprintShotSpec[] =
    storyboard && storyboard.scenes.length > 0
      ? storyboard.scenes.map((sc, idx) =>
          storyboardSceneToBlueprintShot(sc, idx, effectiveVisualPreset),
        )
      : [];
  const exportedShots: BlueprintShotSpec[] = includeShots ? mappedStoryboardShots : [];

  const resolvedBlueprintConfig =
    explicitBlueprintConfig ||
    storyboard?.blueprintConfig || {
      depthMode: 'cinematic_parallax' as const,
      wpm: 145,
      segmentationMode: 'sentence_punctuation' as const,
      safeZoneLock1080x1920: true,
      devanagariAutoShrink: true,
    };

  const defaultDepthPreset: BlueprintDepthPreset =
    exportedShots.find((s) => s.depthPreset)?.depthPreset ||
    (resolvedBlueprintConfig.depthMode === 'storybook_zoom'
      ? 'deep_diorama'
      : resolvedBlueprintConfig.depthMode === 'minimalist_focus'
        ? 'subtle_parallax'
        : 'cinema_25d');
  const defaultEasing: BlueprintMotionEasing =
    exportedShots.find((s) => s.easing)?.easing ||
    (resolvedBlueprintConfig.depthMode === 'storybook_zoom'
      ? 'spring_soft'
      : resolvedBlueprintConfig.depthMode === 'minimalist_focus'
        ? 'ease_out_cubic'
        : 'ease_in_out_cubic');

  // Ensure every exported shot carries explicit durationSec, depthPreset, and prop carryState
  const enrichedV5Shots: BlueprintShotSpec[] = exportedShots.map((sh) => ({
    ...sh,
    durationSec: Number((sh.durationSec || 5).toFixed(2)),
    depthPreset: sh.depthPreset || defaultDepthPreset,
    easing: sh.easing || defaultEasing,
    captionAutoShrink:
      typeof sh.captionAutoShrink === 'boolean'
        ? sh.captionAutoShrink
        : resolvedBlueprintConfig.devanagariAutoShrink,
    ...(sh.props && sh.props.length > 0
      ? {
          props: sh.props.map((p) => ({
            ...p,
            ...(p.propId || p.highlights?.length || p.markers?.length || p.values?.length
              ? { carryState: p.carryState !== false }
              : {}),
          })),
        }
      : {}),
  }));

  const customChars = loadCustomCharacterLibrary();
  const assetCharacters = extractAssetCharactersFromShots(enrichedV5Shots);
  const assets: OmniFlowBlueprintAssets = {
    ...(assetCharacters.length > 0 ? { characters: assetCharacters } : {}),
    ...(customChars.length > 0 ? { customCharacters: customChars } : {}),
    defaultDepthPreset,
    defaultEasing,
    safeZoneLock1080x1920: resolvedBlueprintConfig.safeZoneLock1080x1920,
    devanagariAutoShrink: resolvedBlueprintConfig.devanagariAutoShrink,
  };

  const resolvedTopic = (topic || storyboard?.title || cleanName).trim();
  const resolvedSeo: StoryboardSeoMetadata | undefined =
    includeShots && storyboard
      ? toStoryboardSeoMetadata(
          generateViralSocialSeoPack({
            storyboard,
            brand: {
              ...DEFAULT_BRAND_PROFILE,
              brandName: cleanBrandName,
              websiteCta: cleanFooterHandle,
              visualPreset: effectiveVisualPreset,
              language: storyboard.language || DEFAULT_BRAND_PROFILE.language,
            },
            topicHint: resolvedTopic,
          }),
        )
      : undefined;

  const fullV5File: OmniFlowSmartPresetFile = {
    _aiBuilderContract: createCompactAiBuilderContract(),
    schemaVersion: 'omniflow-master-blueprint-v5',
    presetKind: includeShots ? 'master_video_blueprint' : 'style_animation_config',
    presetName: cleanName,
    ...(storyboard?.language ? { language: storyboard.language } : {}),
    ...(includeShots ? { topic: resolvedTopic } : {}),
    brandName: cleanBrandName,
    footerHandle: cleanFooterHandle,
    brand: {
      name: cleanBrandName,
      ...(cleanBrandLogo ? { logo: cleanBrandLogo } : {}),
      ...(cleanFooterHandle ? { footerUrl: cleanFooterHandle } : {}),
      placementMode: effectiveBrandPlacement,
      ...(cleanCustomBrandShots ? { customBrandShots: cleanCustomBrandShots } : {}),
    },
    ...(storyboard?.brandBadge ? { brandBadge: storyboard.brandBadge } : {}),
    ...(storyboard?.footerHandleConfig
      ? { footerHandleConfig: storyboard.footerHandleConfig }
      : {}),
    description: `Unified OmniFlow v5 Master Video & Scene Blueprint (${style.name}) — preserves assets, shot timings, 2.5D depthPreset, prop carryState, typography/safe-zone lock, audio.bgmEnabled, brand kit & placementMode, and cross-platform SEO metadata.`,
    exportedAt: new Date().toISOString(),
    rich2dSceneEngineEnabled,
    ...(explicitRenderMode || storyboard?.renderMode || resolvedBlueprintConfig.renderMode
      ? {
          renderMode:
            explicitRenderMode || storyboard?.renderMode || resolvedBlueprintConfig.renderMode,
        }
      : {}),
    visualPreset: effectiveVisualPreset,
    format: {
      aspectRatio,
      resolution,
      fps,
    },
    lighting: {
      volumetricLayers: 4,
      glowIntensity,
    },
    captionStyle: {
      pillStyle: captionPillStyle,
      fontWeight: 'bold',
      highlightAccent: style.accentGlow,
    },
    animation: {
      defaultLayout,
      defaultMotionDirection,
      captionMode: rich2dSceneEngineEnabled ? 'rich_phrases' : 'standard_short',
      sceneDirectives,
    },
    blueprintConfig: resolvedBlueprintConfig,
    assets,
    audio: {
      voiceMode,
      ...(storyboard?.audio?.voiceId ? { voiceId: storyboard.audio.voiceId } : {}),
      ...(storyboard?.audio?.extractedSourceMode
        ? { extractedSourceMode: storyboard.audio.extractedSourceMode }
        : {}),
      speechCadence: 1.0,
      bgmEnabled: effectiveBgmEnabled,
      bgmMode: effectiveBgmEnabled ? bgmMode : 'none',
      ...(typeof storyboard?.audio?.bgmStartSec === 'number' &&
      Number.isFinite(storyboard.audio.bgmStartSec) &&
      storyboard.audio.bgmStartSec >= 0
        ? { bgmStartSec: storyboard.audio.bgmStartSec }
        : {}),
      cinemaSfx,
      ...(typeof storyboard?.audio?.autoExtendDuration === 'boolean'
        ? { autoExtendDuration: storyboard.audio.autoExtendDuration }
        : {}),
      masteringCurve: 'transparent_broadcast_14lufs',
    },
    style: {
      id: style.id,
      name: style.name,
      cardThemeStyle: style.cardThemeStyle || 'custom_studio',
      primaryBg: style.primaryBg,
      secondaryBg: style.secondaryBg,
      accentGlow: style.accentGlow,
      metallicAccent: style.metallicAccent,
      atmosphere: style.atmosphere,
      cameraMotion: style.cameraMotion,
      artDirectionNote: style.artDirectionNote,
      lockStyle: isStyleLocked,
    },
    ...(resolvedSeo ? { seo: resolvedSeo } : {}),
    ...(storyboard?.assetLibrary ? { assetLibrary: storyboard.assetLibrary } : {}),
    ...(includeShots ? { shots: enrichedV5Shots } : {}),
    ...(customChars.length > 0 ? { customCharacters: customChars } : {}),
    ...extractOptionalRootAddonKeys(storyboard),
  };

  return includeShots ? fullV5File : stripBlueprintToStyleOnlyPreset(fullV5File);
}

/**
 * Sample Unified Master Video & Scene Blueprint JSON (aligned 100% with `omniflow-ai-contract-v5.1`)
 * demonstrating 100% custom `blank_canvas` worlds, `kind: "group"` + `children[]`, universal `keyframes[]`,
 * trim-path `drawStartT`/`drawEndT` + `arrowHead`, `motion.useGlobalTime: true`, `lipSync: "rms_auto"`,
 * `atWord` narration-synced reveals, animated `clipMask`, full `assetLibrary`, `dialogueTurns[]`, `seo`,
 * and `language` with zero artificial size cap and zero preset traps.
 */
export function createSampleMasterBlueprintFile(): OmniFlowSmartPresetFile {
  const sampleEmblemSvg =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#F8FAFC" stroke="#0F766E" stroke-width="4"/><polygon points="32,14 48,32 32,50 16,32" fill="#0F766E"/></svg>',
    );

  return {
    _aiBuilderContract: createCompactAiBuilderContract(),
    schemaVersion: 'omniflow-master-blueprint-v5',
    presetKind: 'master_video_blueprint',
    presetName: '[Sample Blueprint — Replace With Your Topic Name]',
    language: 'hi',
    topic: '[Sample Topic — Replace with your actual video topic]',
    brandName: 'YourBrand',
    footerHandle: '@YourHandle',
    description:
      'Zero-preset neutral structural Sample Master Blueprint JSON (omniflow-ai-contract-v5.1) showing 100% custom blank_canvas scenes, universal keyframes[], kind:"group" nested containers, drawStartT/drawEndT + arrowHead trim paths, motion.useGlobalTime:true, lipSync:"rms_auto", atWord reveals, animated clipMask, reusable assetLibrary definitions ([stage_id] -> main_stage_01, speaker_a, speaker_b, topic_prop_01, topic_prop_02), minimal assetRef shot cast, offline inline media, dialogueTurns, transitions, SFX, ambientEffect, and 0..1 particleEmitters. Optional opt-in webgl3d also supports mergeStatic batching (64/112/160 mesh caps), raised mobile-safe caps (36 materials, 12 instanced / 4 animated, 16 worldAnchors, 8 GPU / 32 logical canvasMaps), procedural hdriSky sky dome/sun/stars/clouds, and waterShader fresnelPower/foam. Treat this strictly as structure only — replace all text, narration, IDs, brandName, footerHandle, palette, and SEO fields freshly from your script.',
    exportedAt: new Date().toISOString(),
    rich2dSceneEngineEnabled: true,
    visualPreset: 'storytelling',
    format: {
      aspectRatio: '9:16',
      resolution: '1080p',
      fps: 60,
    },
    lighting: {
      volumetricLayers: 3,
      glowIntensity: 0.42,
    },
    captionStyle: {
      pillStyle: 'glass_cinema',
      fontWeight: 'bold',
      highlightAccent: '#0F766E',
    },
    animation: {
      defaultLayout: 'auto',
      defaultMotionDirection: 'slide_up',
      captionMode: 'rich_phrases',
      sceneDirectives: [],
    },
    audio: {
      voiceMode: 'hi_dialogue_swara_madhur',
      speechCadence: 1.0,
      bgmEnabled: true,
      bgmMode: 'cinematic_rise',
      cinemaSfx: true,
      masteringCurve: 'transparent_broadcast_14lufs',
    },
    style: {
      id: 'neutral_editorial_stage',
      name: 'Neutral Structural Stage (Replace Palette)',
      cardThemeStyle: 'cinema_story',
      primaryBg: '#F1F5F9',
      secondaryBg: '#E2E8F0',
      accentGlow: '#0F766E',
      metallicAccent: '#0284C7',
      atmosphere: 'volumetric_rays',
      cameraMotion: 'slow_dolly',
      artDirectionNote:
        'Neutral daylight-editorial structure only. Replace background ID (main_stage_01), character IDs (speaker_a/speaker_b), prop IDs (topic_prop_01/topic_prop_02), and every #RRGGBB hex color freshly from your script unless a Saved Style is locked.',
      lockStyle: false,
    },
    seo: {
      title: '[Sample Video Title — Replace With Topic-Specific SEO Title]',
      description:
        '[Sample Video Description — Replace with a fresh summary matching your actual script and audience before publishing.]',
      hashtags: ['#SampleTopic', '#ReplaceWithYourHashtags'],
      relatedKeywords: ['replace with topic keyword 1', 'replace with topic keyword 2'],
    },
    assetLibrary: {
      backgrounds: {
        main_stage_01: {
          canvasBaseColor: '#F1F5F9',
          canvasGradient: {
            type: 'linear',
            angleDeg: 180,
            stops: [
              { offset: 0, color: '#F8FAFC' },
              { offset: 0.55, color: '#E2E8F0' },
              { offset: 1, color: '#CBD5E1' },
            ],
          },
          backgroundShapes: [
            { kind: 'circle', cx: 50, cy: 32, r: 26, fill: '#0284C7', opacity: 0.08, motion: { type: 'pulse', speed: 0.8, amp: 0.08 } },
            { kind: 'ring', cx: 50, cy: 32, r: 20, stroke: '#0F766E', strokeWidth: 2, opacity: 0.22, motion: { type: 'rotate', speed: 0.12, useGlobalTime: true } },
            { kind: 'path', x: 50, y: 78, d: 'M -52 0 Q 0 -14 52 0 L 52 24 L -52 24 Z', fill: '#94A3B8', opacity: 0.45 },
            { kind: 'star', cx: 18, cy: 22, r: 2.6, fill: '#0F766E', opacity: 0.25, motion: { type: 'flicker', speed: 2.0 } },
            { kind: 'star', cx: 82, cy: 24, r: 2.8, fill: '#0284C7', opacity: 0.25, motion: { type: 'flicker', speed: 1.7 } },
          ],
        },
      },
      characters: {
        speaker_a: {
          characterId: 'speaker_a',
          name: 'Speaker A',
          role: 'educator',
          style: 'custom',
          skinTone: '#F5C7A5',
          voiceProfile: 'male_deep',
          customShapes: [
            { kind: 'rounded_rect', partRole: 'left_leg', x: -12, y: 44, w: 13, h: 48, borderRadius: 6, fill: '#334155', stroke: '#1E293B', strokeWidth: 1.6 },
            { kind: 'rounded_rect', partRole: 'right_leg', x: 12, y: 44, w: 13, h: 48, borderRadius: 6, fill: '#334155', stroke: '#1E293B', strokeWidth: 1.6 },
            { kind: 'rounded_rect', partRole: 'left_arm', x: -29, y: 6, w: 12, h: 40, borderRadius: 6, fill: '#F5C7A5', stroke: '#1E293B', strokeWidth: 1.5 },
            { kind: 'rounded_rect', partRole: 'right_arm', x: 29, y: 6, w: 12, h: 40, borderRadius: 6, fill: '#F5C7A5', stroke: '#1E293B', strokeWidth: 1.5 },
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 8, w: 44, h: 66, borderRadius: 14, fill: '#0F766E', stroke: '#1E293B', strokeWidth: 1.8 },
            { kind: 'star', partRole: 'decor', cx: 0, cy: 2, r: 7, fill: '#FFFFFF', opacity: 0.9, motion: { type: 'pulse', speed: 1.4, amp: 0.1 } },
            { kind: 'rounded_rect', partRole: 'neck', x: 0, y: -32, w: 13, h: 14, borderRadius: 5, fill: '#F5C7A5', stroke: '#1E293B', strokeWidth: 1.4 },
            {
              kind: 'circle',
              partRole: 'head',
              cx: 0,
              cy: -54,
              r: 22,
              fill: '#F5C7A5',
              fillGradient: {
                type: 'radial',
                stops: [
                  { offset: 0, color: '#FFF0E2' },
                  { offset: 0.68, color: '#F5C7A5' },
                  { offset: 1, color: '#D49A74' },
                ],
              },
              stroke: '#1E293B',
              strokeWidth: 1.8,
            },
            { kind: 'arc', partRole: 'hair', cx: 0, cy: -58, r: 22, startDeg: 195, endDeg: 345, fill: '#334155', stroke: '#1E293B', strokeWidth: 1.4 },
            { kind: 'circle', partRole: 'eyes', cx: -7, cy: -56, r: 2.6, fill: '#1E293B' },
            { kind: 'circle', partRole: 'eyes', cx: 7, cy: -56, r: 2.6, fill: '#1E293B' },
            { kind: 'arc', partRole: 'mouth', cx: 0, cy: -47, r: 6, startDeg: 20, endDeg: 160, stroke: '#7C2D12', strokeWidth: 2 },
          ],
        },
        speaker_b: {
          characterId: 'speaker_b',
          name: 'Speaker B',
          role: 'educator',
          style: 'custom',
          skinTone: '#F5C7A5',
          voiceProfile: 'female_warm',
          appearance: {
            gender: 'female',
            hairStyle: 'ponytail',
            topColor: '#0284C7',
          },
          customShapes: [
            { kind: 'rounded_rect', partRole: 'left_leg', x: -11, y: 45, w: 12, h: 46, borderRadius: 6, fill: '#475569', stroke: '#1E293B', strokeWidth: 1.5 },
            { kind: 'rounded_rect', partRole: 'right_leg', x: 11, y: 45, w: 12, h: 46, borderRadius: 6, fill: '#475569', stroke: '#1E293B', strokeWidth: 1.5 },
            { kind: 'rounded_rect', partRole: 'left_arm', x: -26, y: 6, w: 11, h: 38, borderRadius: 5, fill: '#F5C7A5', stroke: '#1E293B', strokeWidth: 1.4 },
            { kind: 'rounded_rect', partRole: 'right_arm', x: 26, y: 6, w: 11, h: 38, borderRadius: 5, fill: '#F5C7A5', stroke: '#1E293B', strokeWidth: 1.4 },
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 8, w: 40, h: 64, borderRadius: 14, fill: '#0284C7', stroke: '#1E293B', strokeWidth: 1.7 },
            { kind: 'rounded_rect', partRole: 'neck', x: 0, y: -31, w: 11, h: 13, borderRadius: 5, fill: '#F5C7A5', stroke: '#1E293B', strokeWidth: 1.3 },
            { kind: 'ellipse', partRole: 'hair', zIndex: -1, cx: 18, cy: -48, w: 16, h: 30, fill: '#334155', stroke: '#1E293B', strokeWidth: 1.4 },
            {
              kind: 'circle',
              partRole: 'head',
              cx: 0,
              cy: -53,
              r: 21,
              fill: '#F5C7A5',
              fillGradient: {
                type: 'radial',
                stops: [
                  { offset: 0, color: '#FFF0E2' },
                  { offset: 0.68, color: '#F5C7A5' },
                  { offset: 1, color: '#D49A74' },
                ],
              },
              stroke: '#1E293B',
              strokeWidth: 1.7,
            },
            { kind: 'arc', partRole: 'hair', cx: 0, cy: -56, r: 21, startDeg: 185, endDeg: 355, fill: '#334155', stroke: '#1E293B', strokeWidth: 1.4 },
            { kind: 'circle', partRole: 'eyes', cx: -7, cy: -55, r: 2.5, fill: '#1E293B' },
            { kind: 'circle', partRole: 'eyes', cx: 7, cy: -55, r: 2.5, fill: '#1E293B' },
            { kind: 'arc', partRole: 'mouth', cx: 0, cy: -46, r: 5.5, startDeg: 18, endDeg: 162, stroke: '#9A3412', strokeWidth: 1.9 },
          ],
        },
      },
      props: {
        topic_prop_01: {
          type: 'custom',
          customShapes: [
            { kind: 'circle', cx: 0, cy: 0, r: 30, fill: '#0F766E', opacity: 0.14, motion: { type: 'pulse', speed: 1.4, amp: 0.1 } },
            { kind: 'ring', cx: 0, cy: 0, r: 22, stroke: '#0F766E', strokeWidth: 2.5 },
            { kind: 'rounded_rect', x: 0, y: 0, w: 18, h: 18, borderRadius: 5, fill: '#FFFFFF', stroke: '#0284C7', strokeWidth: 1.6 },
            { kind: 'star', cx: 0, cy: 0, r: 10, fill: '#0F766E', motion: { type: 'rotate', speed: 0.45 } },
          ],
        },
        topic_prop_02: {
          type: 'custom',
          customShapes: [
            { kind: 'circle', cx: 0, cy: 0, r: 28, fill: '#0284C7', opacity: 0.14, motion: { type: 'pulse', speed: 1.2, amp: 0.1 } },
            { kind: 'polygon', points: [[0, -24], [20, 0], [0, 24], [-20, 0]], fill: '#0284C7', stroke: '#FFFFFF', strokeWidth: 2 },
            { kind: 'circle', cx: 0, cy: 0, r: 7, fill: '#FFFFFF', opacity: 0.9 },
          ],
        },
      },
      media: {
        studio_emblem: {
          dataUri: sampleEmblemSvg,
        },
      },
      fonts: {
        display: { family: 'Noto Sans Devanagari' },
        body: { family: 'Plus Jakarta Sans' },
      },
    },
    shots: [
      {
        shotId: 'shot_1',
        title: '',
        badge: '',
        narration: 'क्या सिर्फ मेहनत काफी है, या सही दिशा असली फर्क बनाती है? जब लक्ष्य स्पष्ट हो, तो हर छोटा कदम बड़ा परिणाम देता है।',
        captionText: 'सिर्फ मेहनत नहीं — सही दिशा और एकाग्रता असली फर्क बनाती है।',
        durationSec: 9.0,
        sceneType: 'custom',
        background: 'blank_canvas',
        backgroundAssetRef: 'main_stage_01',
        backgroundShapes: [
          {
            kind: 'image',
            src: '#/assetLibrary/media/studio_emblem',
            anchor: 'center',
            x: 16,
            y: 20,
            w: 8,
            h: 5,
            fit: 'contain',
            keyframes: [
              { t: 0, y: 17, scale: 0.78, opacity: 0, easing: 'ease_out_back' },
              { t: 0.22, y: 20, scale: 1.0, opacity: 1, easing: 'ease_out_back' },
              { t: 1.0, y: 19, scale: 1.04, opacity: 1, easing: 'ease_in_out' },
            ],
          },
          {
            kind: 'badge',
            text: 'सही दिशा',
            x: 50,
            y: 18,
            fill: '#FFFFFF',
            stroke: '#0F766E',
            textColor: '#1E293B',
            fontSize: 14,
            atWord: 'दिशा',
            keyframes: [
              { t: 0, scale: 0.9, easing: 'ease_out_back' },
              { t: 0.45, scale: 1.0, easing: 'ease_out_back' },
            ],
          },
        ],
        speakerCharacterId: 'speaker_a',
        lipSync: 'rms_auto',
        dialogueTurns: [
          {
            speakerCharacterId: 'speaker_a',
            emotion: 'confident',
            text: 'क्या सिर्फ मेहनत काफी है, या सही दिशा असली फर्क बनाती है?',
          },
          {
            speakerCharacterId: 'speaker_b',
            emotion: 'focused',
            text: 'जब लक्ष्य स्पष्ट हो, तो हर छोटा कदम बड़ा परिणाम देता है।',
          },
        ],
        characters: [
          {
            characterId: 'speaker_a',
            assetRef: 'speaker_a',
            position: 'left',
            x: 0.28,
            y: 0.84,
            pose: 'standing',
            expression: 'calm',
            facialExpression: 'confident',
            action: 'speaking',
          },
          {
            characterId: 'speaker_b',
            assetRef: 'speaker_b',
            position: 'right',
            x: 0.74,
            y: 0.84,
            facing: 'left',
            pose: 'standing',
            expression: 'confident',
            facialExpression: 'focused',
            action: 'explaining',
          },
        ],
        props: [
          {
            type: 'custom',
            assetRef: 'topic_prop_01',
            x: 0.5,
            y: 0.3,
            scale: 0.9,
            keyframes: [
              { t: 0, y: 0.27, scale: 0.82, opacity: 0.4, easing: 'ease_out' },
              { t: 0.25, y: 0.3, scale: 0.94, opacity: 1, easing: 'ease_out_back' },
              { t: 1.0, y: 0.29, scale: 0.9, opacity: 1, easing: 'ease_in_out' },
            ],
          },
        ],
        ambientEffect: 'sun_dust',
        sfx: 'chime',
        sfxVolume: 0.28,
        transition: 'cut',
        cameraMove: 'zoom_in',
      },
      {
        shotId: 'shot_2',
        title: '',
        badge: '',
        narration: 'बिना लक्ष्य के भागदौड़ थकाती है, जबकि स्पष्ट योजना हर दिन को सार्थक बनाती है।',
        captionText: 'अंधी भागदौड़ नहीं — स्पष्ट योजना हर दिन को सार्थक बनाती है।',
        durationSec: 5.5,
        sceneType: 'custom',
        background: 'blank_canvas',
        canvasGradient: {
          type: 'linear',
          angleDeg: 180,
          stops: [
            { offset: 0, color: '#F8FAFC' },
            { offset: 1, color: '#E2E8F0' },
          ],
        },
        backgroundShapes: [
          {
            kind: 'group',
            x: 28,
            y: 23,
            scale: 1,
            keyframes: [
              { t: 0, y: 27, scale: 0.92, opacity: 0, easing: 'ease_out' },
              { t: 0.22, y: 23, scale: 1.0, opacity: 1, easing: 'ease_out_back' },
            ],
            children: [
              { kind: 'rounded_rect', anchor: 'center', x: 0, y: 0, w: 40, h: 16, borderRadius: 10, fill: '#FFFFFF', stroke: '#DC2626', strokeWidth: 2, opacity: 0.95 },
              { kind: 'badge', text: 'बिना दिशा', x: 0, y: -5.5, fill: '#FEE2E2', textColor: '#991B1B', fontSize: 15 },
              { kind: 'text', text: 'बिखरा हुआ ध्यान', x: 0, y: 2.5, fontSize: 15, fill: '#1E293B', align: 'center' },
            ],
          },
          {
            kind: 'group',
            x: 72,
            y: 23,
            scale: 1,
            atWord: 'स्पष्ट',
            keyframes: [
              { t: 0, y: 27, scale: 0.92, easing: 'ease_out' },
              { t: 0.6, y: 23, scale: 1.0, easing: 'ease_out_back' },
            ],
            children: [
              { kind: 'rounded_rect', anchor: 'center', x: 0, y: 0, w: 40, h: 16, borderRadius: 10, fill: '#FFFFFF', stroke: '#0F766E', strokeWidth: 2, opacity: 0.95 },
              { kind: 'badge', text: 'स्पष्ट योजना', x: 0, y: -5.5, fill: '#CCFBF1', textColor: '#115E59', fontSize: 15 },
              { kind: 'text', text: 'नियमित अभ्यास', x: 0, y: 2.5, fontSize: 15, fill: '#1E293B', align: 'center' },
            ],
          },
          {
            kind: 'rounded_rect',
            anchor: 'top_left',
            x: 18,
            y: 35,
            w: 64,
            h: 2.6,
            borderRadius: 4,
            fill: '#CBD5E1',
            opacity: 0.9,
          },
          {
            kind: 'rect',
            anchor: 'top_left',
            x: 18,
            y: 35,
            w: 64,
            h: 2.6,
            fill: '#CBD5E1',
            clipMask: true,
            keyframes: [
              { t: 0, scale: 0.08, easing: 'ease_out' },
              { t: 0.78, scale: 1.0, easing: 'ease_in_out' },
            ],
            clipChildren: [
              { kind: 'rounded_rect', anchor: 'top_left', x: 18, y: 35, w: 64, h: 2.6, borderRadius: 4, fill: '#0F766E' },
            ],
          },
          { kind: 'rounded_rect', anchor: 'center', x: 50, y: 74, w: 92, h: 20, borderRadius: 12, fill: '#CBD5E1', opacity: 0.55 },
        ],
        speakerCharacterId: 'speaker_b',
        lipSync: 'rms_auto',
        characters: [
          {
            characterId: 'speaker_b',
            assetRef: 'speaker_b',
            position: 'left',
            x: 0.3,
            y: 0.86,
            scale: 0.86,
            pose: 'standing',
            expression: 'confident',
            facialExpression: 'confident',
            action: 'pointing',
          },
        ],
        props: [
          { type: 'custom', assetRef: 'topic_prop_02', x: 0.74, y: 0.58, scale: 1.45 },
        ],
        sfx: 'whoosh',
        sfxVolume: 0.25,
        transition: 'smooth_fade',
        cameraMove: 'pan_right',
      },
      {
        shotId: 'shot_3',
        title: '',
        badge: '',
        narration: 'पहला शांत चिंतन, दूसरा स्पष्ट लक्ष्य, तीसरा अनुशासित कर्म, और चौथा निश्चित परिणाम।',
        captionText: 'चिंतन → लक्ष्य → कर्म → निश्चित परिणाम',
        durationSec: 6.0,
        sceneType: 'custom',
        background: 'blank_canvas',
        backgroundAssetRef: 'main_stage_01',
        backgroundShapes: [
          { kind: 'ring', cx: 50, cy: 60, r: 22, stroke: '#0284C7', strokeWidth: 2, opacity: 0.22, motion: { type: 'rotate', speed: 0.16, useGlobalTime: true } },
          { kind: 'line', x1: 30, y1: 21, x2: 70, y2: 21, stroke: '#0F766E', strokeWidth: 2.5, opacity: 0.82, drawStartT: 0.12, drawEndT: 0.34, arrowHead: true },
          { kind: 'line', x1: 70, y1: 21, x2: 30, y2: 31, stroke: '#0284C7', strokeWidth: 2.2, opacity: 0.75, drawStartT: 0.36, drawEndT: 0.58, arrowHead: true },
          { kind: 'line', x1: 30, y1: 31, x2: 70, y2: 31, stroke: '#334155', strokeWidth: 2.5, opacity: 0.85, drawStartT: 0.6, drawEndT: 0.82, arrowHead: true },
          { kind: 'badge', text: '1. चिंतन', x: 30, y: 21, fill: '#FFFFFF', stroke: '#0284C7', textColor: '#1E293B', fontSize: 13, atWord: 'चिंतन' },
          { kind: 'badge', text: '2. लक्ष्य', x: 70, y: 21, fill: '#FFFFFF', stroke: '#0F766E', textColor: '#1E293B', fontSize: 13, atWord: 'लक्ष्य' },
          { kind: 'badge', text: '3. कर्म', x: 30, y: 31, fill: '#FFFFFF', stroke: '#475569', textColor: '#1E293B', fontSize: 13, atWord: 'कर्म' },
          { kind: 'badge', text: '4. परिणाम', x: 70, y: 31, fill: '#0F766E', stroke: '#0F766E', textColor: '#FFFFFF', fontSize: 13, atWord: 'परिणाम' },
        ],
        speakerCharacterId: 'speaker_a',
        lipSync: 'rms_auto',
        characters: [
          {
            characterId: 'speaker_a',
            assetRef: 'speaker_a',
            position: 'center',
            fromX: 0.42,
            toX: 0.56,
            y: 0.86,
            scale: 0.86,
            pose: 'standing',
            expression: 'happy',
            facialExpression: 'happy',
            action: 'explaining',
          },
        ],
        props: [
          {
            type: 'custom',
            assetRef: 'topic_prop_01',
            x: 0.18,
            y: 0.48,
            scale: 0.88,
            keyframes: [
              { t: 0, y: 0.52, rotationDeg: -10, easing: 'ease_out' },
              { t: 0.5, y: 0.46, rotationDeg: 10, easing: 'ease_in_out' },
              { t: 1.0, y: 0.48, rotationDeg: 0, easing: 'ease_in_out' },
            ],
          },
        ],
        ambientEffect: 'sparks',
        particleEmitters: [
          {
            id: 'goal_sparks',
            x: 0.5,
            y: 0.32,
            width: 0.45,
            height: 0.14,
            shape: 'spark',
            count: 14,
            vy: -0.18,
            gravity: -0.05,
            size: 4,
            color: '#0F766E',
            secondaryColor: '#0284C7',
            opacity: 0.65,
            lifeSec: 2.6,
            layer: 'behind_characters',
          },
        ],
        sfx: 'sparkle',
        sfxVolume: 0.35,
        transition: 'zoom_through',
        cameraKeyframes: [
          { t: 0, x: 50, y: 50, zoom: 1.0, easing: 'ease_in_out' },
          { t: 1, x: 50, y: 48, zoom: 1.08, easing: 'ease_in_out' },
        ],
        cameraMove: 'zoom_in',
      },
    ],
  };
}

export function triggerJsonFileDownload(filename: string, data: unknown): void {
  const safeName = filename.endsWith('.json') ? filename : `${filename}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Accepts `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, comma/space `rgb()`/`rgba()`,
 * `hsl()`/`hsla()`, standard CSS named colors, and optionally `'none'`/`'transparent'`.
 */
export function sanitizeBlueprintColorValue(raw: unknown, allowNone = false): string | undefined {
  return sanitizeUniversalBlueprintColor(raw, allowNone);
}

function sanitizeSurfaceMaterialConfig(raw: unknown): BlueprintCustomShape['material'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: NonNullable<BlueprintCustomShape['material']> = {};
  if (typeof r.enabled === 'boolean') out.enabled = r.enabled;
  const preset = typeof r.preset === 'string' ? r.preset.trim().toLowerCase() : '';
  if (
    preset === 'matte' ||
    preset === 'gloss' ||
    preset === 'metallic' ||
    preset === 'cosmic_glass' ||
    preset === 'velvet'
  ) {
    out.preset = preset;
  }
  const baseColor = sanitizeBlueprintColorValue(r.baseColor, false);
  if (baseColor) out.baseColor = baseColor;
  if (typeof r.intensity === 'number' && Number.isFinite(r.intensity)) {
    out.intensity = Number(Math.max(0, Math.min(1.5, r.intensity)).toFixed(3));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeAvianLocomotionConfig(raw: unknown): BlueprintPropSpec['avianLocomotion'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: NonNullable<BlueprintPropSpec['avianLocomotion']> = {};
  if (typeof r.enabled === 'boolean') out.enabled = r.enabled;
  const mode = typeof r.mode === 'string' ? r.mode.trim().toLowerCase() : '';
  if (mode === 'hover' || mode === 'flap' || mode === 'glide' || mode === 'takeoff') {
    out.mode = mode;
  }
  if (typeof r.flapFreqHz === 'number' && Number.isFinite(r.flapFreqHz)) {
    out.flapFreqHz = Number(Math.max(0.2, Math.min(12, r.flapFreqHz)).toFixed(3));
  }
  if (typeof r.flapSpeed === 'number' && Number.isFinite(r.flapSpeed)) {
    out.flapSpeed = Number(Math.max(0.2, Math.min(12, r.flapSpeed)).toFixed(3));
  }
  if (typeof r.flapAmplitudeDeg === 'number' && Number.isFinite(r.flapAmplitudeDeg)) {
    out.flapAmplitudeDeg = Number(Math.max(0, Math.min(75, r.flapAmplitudeDeg)).toFixed(2));
  }
  if (typeof r.amplitude === 'number' && Number.isFinite(r.amplitude)) {
    out.amplitude = Number(Math.max(0, Math.min(75, r.amplitude)).toFixed(2));
  }
  if (typeof r.sweepDeg === 'number' && Number.isFinite(r.sweepDeg)) {
    out.sweepDeg = Number(Math.max(-35, Math.min(35, r.sweepDeg)).toFixed(2));
  }
  if (typeof r.bankDeg === 'number' && Number.isFinite(r.bankDeg)) {
    out.bankDeg = Number(Math.max(-40, Math.min(40, r.bankDeg)).toFixed(2));
  }
  if (typeof r.bobAmpPx === 'number' && Number.isFinite(r.bobAmpPx)) {
    out.bobAmpPx = Number(Math.max(0, Math.min(32, r.bobAmpPx)).toFixed(2));
  }
  if (typeof r.featherTipLagRad === 'number' && Number.isFinite(r.featherTipLagRad)) {
    out.featherTipLagRad = Number(Math.max(0, Math.min(1.4, r.featherTipLagRad)).toFixed(3));
  }
  if (typeof r.phaseOffsetRad === 'number' && Number.isFinite(r.phaseOffsetRad)) {
    out.phaseOffsetRad = Number(Math.max(-Math.PI * 4, Math.min(Math.PI * 4, r.phaseOffsetRad)).toFixed(4));
  }
  if (typeof r.minWingDeg === 'number' && Number.isFinite(r.minWingDeg)) {
    out.minWingDeg = Number(Math.max(-90, Math.min(0, r.minWingDeg)).toFixed(2));
  }
  if (typeof r.maxWingDeg === 'number' && Number.isFinite(r.maxWingDeg)) {
    out.maxWingDeg = Number(Math.max(0, Math.min(90, r.maxWingDeg)).toFixed(2));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeQuadrupedLocomotionConfig(raw: unknown): BlueprintPropSpec['quadrupedLocomotion'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: NonNullable<BlueprintPropSpec['quadrupedLocomotion']> = {};
  if (typeof r.enabled === 'boolean') out.enabled = r.enabled;
  const gait = typeof r.gait === 'string' ? r.gait.trim().toLowerCase() : '';
  if (gait === 'idle' || gait === 'walk' || gait === 'trot' || gait === 'gallop') {
    out.gait = gait;
  }
  if (typeof r.speedHz === 'number' && Number.isFinite(r.speedHz)) {
    out.speedHz = Number(Math.max(0, Math.min(6, r.speedHz)).toFixed(3));
  }
  if (typeof r.speed === 'number' && Number.isFinite(r.speed)) {
    out.speed = Number(Math.max(0, Math.min(6, r.speed)).toFixed(3));
  }
  if (typeof r.strideDeg === 'number' && Number.isFinite(r.strideDeg)) {
    out.strideDeg = Number(Math.max(0, Math.min(55, r.strideDeg)).toFixed(2));
  }
  if (typeof r.maxKneeBendDeg === 'number' && Number.isFinite(r.maxKneeBendDeg)) {
    out.maxKneeBendDeg = Number(Math.max(0, Math.min(95, r.maxKneeBendDeg)).toFixed(2));
  }
  if (typeof r.maxAnkleBendDeg === 'number' && Number.isFinite(r.maxAnkleBendDeg)) {
    out.maxAnkleBendDeg = Number(Math.max(0, Math.min(55, r.maxAnkleBendDeg)).toFixed(2));
  }
  if (typeof r.groundY === 'number' && Number.isFinite(r.groundY)) {
    out.groundY = Number(Math.max(-2000, Math.min(2000, r.groundY)).toFixed(2));
  }
  if (typeof r.liftHeight === 'number' && Number.isFinite(r.liftHeight)) {
    out.liftHeight = Number(Math.max(0, Math.min(120, r.liftHeight)).toFixed(2));
  }
  if (typeof r.spinePitchAmpDeg === 'number' && Number.isFinite(r.spinePitchAmpDeg)) {
    out.spinePitchAmpDeg = Number(Math.max(0, Math.min(18, r.spinePitchAmpDeg)).toFixed(2));
  }
  if (typeof r.phaseOffsetRad === 'number' && Number.isFinite(r.phaseOffsetRad)) {
    out.phaseOffsetRad = Number(Math.max(-Math.PI * 4, Math.min(Math.PI * 4, r.phaseOffsetRad)).toFixed(4));
  }
  if (typeof r.phaseOffset === 'number' && Number.isFinite(r.phaseOffset)) {
    out.phaseOffset = Number(Math.max(-Math.PI * 4, Math.min(Math.PI * 4, r.phaseOffset)).toFixed(4));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizePlantWindConfig(raw: unknown): BlueprintPropSpec['plantWind'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: NonNullable<BlueprintPropSpec['plantWind']> = {};
  if (typeof r.enabled === 'boolean') out.enabled = r.enabled;
  const mode = typeof r.mode === 'string' ? r.mode.trim().toLowerCase() : '';
  if (mode === 'calm' || mode === 'breeze' || mode === 'gust') {
    out.mode = mode;
  }
  if (typeof r.strength === 'number' && Number.isFinite(r.strength)) {
    out.strength = Number(Math.max(0, Math.min(3, r.strength)).toFixed(3));
  }
  if (typeof r.swaySpeed === 'number' && Number.isFinite(r.swaySpeed)) {
    out.swaySpeed = Number(Math.max(0, Math.min(5, r.swaySpeed)).toFixed(3));
  }
  if (typeof r.phaseOffset === 'number' && Number.isFinite(r.phaseOffset)) {
    out.phaseOffset = Number(Math.max(-Math.PI * 4, Math.min(Math.PI * 4, r.phaseOffset)).toFixed(4));
  }
  if (typeof r.growthReveal === 'boolean') out.growthReveal = r.growthReveal;
  if (typeof r.growthProgress === 'number' && Number.isFinite(r.growthProgress)) {
    out.growthProgress = Number(Math.max(0, Math.min(1, r.growthProgress)).toFixed(4));
  }
  if (typeof r.heightRatio === 'number' && Number.isFinite(r.heightRatio)) {
    out.heightRatio = Number(Math.max(0, Math.min(1, r.heightRatio)).toFixed(4));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeVehicleRigConfig(raw: unknown): BlueprintPropSpec['vehicleRig'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: NonNullable<BlueprintPropSpec['vehicleRig']> = {};
  if (typeof r.enabled === 'boolean') out.enabled = r.enabled;
  if (typeof r.wheelRadius === 'number' && Number.isFinite(r.wheelRadius)) {
    out.wheelRadius = Number(Math.max(1, Math.min(200, r.wheelRadius)).toFixed(2));
  }
  if (typeof r.speed === 'number' && Number.isFinite(r.speed)) {
    out.speed = Number(Math.max(-600, Math.min(600, r.speed)).toFixed(2));
  }
  if (typeof r.wheelSpeed === 'number' && Number.isFinite(r.wheelSpeed)) {
    out.wheelSpeed = Number(Math.max(-600, Math.min(600, r.wheelSpeed)).toFixed(2));
  }
  if (typeof r.suspensionAmp === 'number' && Number.isFinite(r.suspensionAmp)) {
    out.suspensionAmp = Number(Math.max(0, Math.min(16, r.suspensionAmp)).toFixed(2));
  }
  if (typeof r.suspensionFreqHz === 'number' && Number.isFinite(r.suspensionFreqHz)) {
    out.suspensionFreqHz = Number(Math.max(0, Math.min(12, r.suspensionFreqHz)).toFixed(3));
  }
  if (typeof r.doorOpenT === 'number' && Number.isFinite(r.doorOpenT)) {
    out.doorOpenT = Number(Math.max(0, Math.min(1, r.doorOpenT)).toFixed(4));
  }
  if (typeof r.maxDoorDeg === 'number' && Number.isFinite(r.maxDoorDeg)) {
    out.maxDoorDeg = Number(Math.max(0, Math.min(110, r.maxDoorDeg)).toFixed(2));
  }
  if (typeof r.phaseOffset === 'number' && Number.isFinite(r.phaseOffset)) {
    out.phaseOffset = Number(Math.max(-Math.PI * 4, Math.min(Math.PI * 4, r.phaseOffset)).toFixed(4));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeBlueprintShapeGradient(raw: unknown): BlueprintShapeGradient | undefined {
  return normalizeUniversalBlueprintGradient(raw);
}

export function sanitizeBlueprintShapeMotion(raw: unknown): BlueprintShapeMotion | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const rawType = String(rec.type ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const validTypes: BlueprintShapeMotionType[] = [
    'none',
    'breathe',
    'bob',
    'sway',
    'rotate',
    'pulse',
    'flicker',
    'wave',
    'fade_in',
    'pop_in',
    'slide_up',
    'slide_left',
    'draw_stroke',
    'scroll_x',
  ];
  if (!validTypes.includes(rawType as BlueprintShapeMotionType)) return undefined;
  const isScrollX = rawType === 'scroll_x';
  const validEasings: BlueprintMotionEasing[] = [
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
  const rawEasing = String(rec.easing ?? '')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  const easing = validEasings.includes(rawEasing as BlueprintMotionEasing)
    ? (rawEasing as BlueprintMotionEasing)
    : undefined;
  return {
    type: rawType as BlueprintShapeMotionType,
    ...(typeof rec.amp === 'number' && Number.isFinite(rec.amp)
      ? { amp: Number(Math.max(0.05, Math.min(20, rec.amp)).toFixed(2)) }
      : {}),
    ...(typeof rec.speed === 'number' && Number.isFinite(rec.speed)
      ? {
          speed: isScrollX
            ? Number(Math.max(-500, Math.min(500, rec.speed)).toFixed(2))
            : Number(Math.max(0.1, Math.min(12, rec.speed)).toFixed(2)),
        }
      : {}),
    ...(typeof rec.period === 'number' && Number.isFinite(rec.period) && rec.period > 0
      ? { period: Number(Math.max(0.1, Math.min(2000, rec.period)).toFixed(2)) }
      : {}),
    ...(typeof rec.delaySec === 'number' && Number.isFinite(rec.delaySec)
      ? { delaySec: Number(Math.max(0, Math.min(15, rec.delaySec)).toFixed(2)) }
      : {}),
    ...(typeof rec.durationSec === 'number' && Number.isFinite(rec.durationSec)
      ? { durationSec: Number(Math.max(0.1, Math.min(15, rec.durationSec)).toFixed(2)) }
      : {}),
    ...(easing ? { easing } : {}),
    ...(typeof rec.drawStroke === 'boolean' ? { drawStroke: rec.drawStroke } : {}),
    ...(typeof rec.useGlobalTime === 'boolean' ? { useGlobalTime: rec.useGlobalTime } : {}),
  };
}

export function sanitizeBlueprintVisemes(
  rawVisemes: unknown,
): Array<{ t: number; shape: 'X' | 'A' | 'E' | 'O' | 'U' | 'M' | 'F' }> | undefined {
  if (!Array.isArray(rawVisemes) || rawVisemes.length === 0) return undefined;
  const validShapes = new Set(['X', 'A', 'E', 'O', 'U', 'M', 'F']);
  const out: Array<{ t: number; shape: 'X' | 'A' | 'E' | 'O' | 'U' | 'M' | 'F' }> = [];
  for (const item of rawVisemes.slice(0, 512)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const t = typeof rec.t === 'number' && Number.isFinite(rec.t) && rec.t >= 0 ? Number(rec.t.toFixed(4)) : NaN;
    const shape = String(rec.shape ?? '').trim().toUpperCase();
    if (!Number.isFinite(t) || !validShapes.has(shape)) continue;
    out.push({ t, shape: shape as 'X' | 'A' | 'E' | 'O' | 'U' | 'M' | 'F' });
  }
  if (out.length === 0) return undefined;
  out.sort((a, b) => a.t - b.t);
  return out;
}

export function sanitizeEntityKeyframes(rawKfs: unknown): BlueprintEntityKeyframe[] | undefined {
  if (!Array.isArray(rawKfs) || rawKfs.length === 0) return undefined;
  const validEasings: BlueprintMotionEasing[] = [
    'linear',
    'ease_in',
    'ease_out',
    'ease_in_out',
    'ease_out_back',
    'bounce',
    'ease_out_cubic',
    'ease_in_out_cubic',
    'spring_soft',
    'snappy_expo',
  ];
  const out: BlueprintEntityKeyframe[] = [];
  for (const item of rawKfs.slice(0, 128)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const kRec = item as Record<string, unknown>;
    const rawT = typeof kRec.t === 'number' && Number.isFinite(kRec.t) ? kRec.t : NaN;
    if (!Number.isFinite(rawT)) continue;
    const normT = Number(Math.max(0, Math.min(1, rawT > 1 && rawT <= 100 ? rawT / 100 : rawT)).toFixed(4));
    const easeRaw = String(kRec.easing ?? '')
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const easeNorm =
      easeRaw === 'spring'
        ? 'spring_soft'
        : easeRaw === 'bounce_out'
          ? 'bounce'
          : easeRaw === 'snappy_overshoot'
            ? 'snappy_expo'
            : easeRaw;
    const easing = validEasings.includes(easeNorm as BlueprintMotionEasing)
      ? (easeNorm as BlueprintMotionEasing)
      : undefined;
    out.push({
      t: normT,
      ...(typeof kRec.x === 'number' && Number.isFinite(kRec.x)
        ? { x: Number(Math.max(-10000, Math.min(10000, kRec.x)).toFixed(4)) }
        : {}),
      ...(typeof kRec.y === 'number' && Number.isFinite(kRec.y)
        ? { y: Number(Math.max(-10000, Math.min(10000, kRec.y)).toFixed(4)) }
        : {}),
      ...(typeof kRec.scale === 'number' && Number.isFinite(kRec.scale)
        ? { scale: Number(Math.max(0, Math.min(10, kRec.scale)).toFixed(4)) }
        : {}),
      ...(typeof kRec.scaleX === 'number' && Number.isFinite(kRec.scaleX)
        ? { scaleX: Number(Math.max(0, Math.min(10, kRec.scaleX)).toFixed(4)) }
        : {}),
      ...(typeof kRec.scaleY === 'number' && Number.isFinite(kRec.scaleY)
        ? { scaleY: Number(Math.max(0, Math.min(10, kRec.scaleY)).toFixed(4)) }
        : {}),
      ...(typeof kRec.rotationDeg === 'number' && Number.isFinite(kRec.rotationDeg)
        ? { rotationDeg: Number(Math.max(-3600, Math.min(3600, kRec.rotationDeg)).toFixed(2)) }
        : {}),
      ...(typeof kRec.opacity === 'number' && Number.isFinite(kRec.opacity)
        ? { opacity: Number(Math.max(0, Math.min(1, kRec.opacity)).toFixed(4)) }
        : {}),
      ...(typeof kRec.blur === 'number' && Number.isFinite(kRec.blur)
        ? {
            blur: Number(
              Math.max(OPTIONAL_ADDON_BOUNDS.keyframe.blur.min, Math.min(OPTIONAL_ADDON_BOUNDS.keyframe.blur.max, kRec.blur)).toFixed(3),
            ),
          }
        : {}),
      ...(typeof kRec.fill === 'string' && kRec.fill.trim().length > 0
        ? { fill: kRec.fill.trim() }
        : {}),
      ...(typeof kRec.strokeWidth === 'number' && Number.isFinite(kRec.strokeWidth)
        ? {
            strokeWidth: Number(
              Math.max(
                OPTIONAL_ADDON_BOUNDS.keyframe.strokeWidth.min,
                Math.min(OPTIONAL_ADDON_BOUNDS.keyframe.strokeWidth.max, kRec.strokeWidth),
              ).toFixed(3),
            ),
          }
        : {}),
      ...(typeof kRec.clipProgress === 'number' && Number.isFinite(kRec.clipProgress)
        ? {
            clipProgress: Number(
              Math.max(
                OPTIONAL_ADDON_BOUNDS.keyframe.clipProgress.min,
                Math.min(OPTIONAL_ADDON_BOUNDS.keyframe.clipProgress.max, kRec.clipProgress),
              ).toFixed(4),
            ),
          }
        : {}),
      ...(typeof kRec.shadowBlur === 'number' && Number.isFinite(kRec.shadowBlur)
        ? {
            shadowBlur: Number(
              Math.max(
                OPTIONAL_ADDON_BOUNDS.keyframe.shadowBlur.min,
                Math.min(OPTIONAL_ADDON_BOUNDS.keyframe.shadowBlur.max, kRec.shadowBlur),
              ).toFixed(3),
            ),
          }
        : {}),
      ...(() => {
        const kb = OPTIONAL_ADDON_BOUNDS.keyframe;
        if (
          Array.isArray(kRec.cubicBezier) &&
          kRec.cubicBezier.length === 4 &&
          kRec.cubicBezier.every((v) => typeof v === 'number' && Number.isFinite(v))
        ) {
          const cb = kRec.cubicBezier as number[];
          return {
            cubicBezier: [
              Number(Math.max(kb.cubicBezierX.min, Math.min(kb.cubicBezierX.max, cb[0])).toFixed(4)),
              Number(Math.max(kb.cubicBezierY.min, Math.min(kb.cubicBezierY.max, cb[1])).toFixed(4)),
              Number(Math.max(kb.cubicBezierX.min, Math.min(kb.cubicBezierX.max, cb[2])).toFixed(4)),
              Number(Math.max(kb.cubicBezierY.min, Math.min(kb.cubicBezierY.max, cb[3])).toFixed(4)),
            ] as [number, number, number, number],
          };
        }
        return {};
      })(),
      ...(() => {
        const kb = OPTIONAL_ADDON_BOUNDS.keyframe;
        if (kRec.spring && typeof kRec.spring === 'object' && !Array.isArray(kRec.spring)) {
          const sp = kRec.spring as Record<string, unknown>;
          const outSp: { stiffness?: number; damping?: number; mass?: number } = {};
          if (typeof sp.stiffness === 'number' && Number.isFinite(sp.stiffness)) {
            outSp.stiffness = Number(Math.max(kb.springStiffness.min, Math.min(kb.springStiffness.max, sp.stiffness)).toFixed(3));
          }
          if (typeof sp.damping === 'number' && Number.isFinite(sp.damping)) {
            outSp.damping = Number(Math.max(kb.springDamping.min, Math.min(kb.springDamping.max, sp.damping)).toFixed(3));
          }
          if (typeof sp.mass === 'number' && Number.isFinite(sp.mass)) {
            outSp.mass = Number(Math.max(kb.springMass.min, Math.min(kb.springMass.max, sp.mass)).toFixed(3));
          }
          if (Object.keys(outSp).length > 0) return { spring: outSp };
        }
        return {};
      })(),
      ...(easing ? { easing } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Canonical sanitizer for optional sprite-sheet atlas playback config (`spriteSheet`).
 * Keeps full backward compatibility and enforces the Phase 1 inline media limit.
 */
function sanitizeBlueprintSpriteSheet(
  raw: unknown,
  contextLabel?: string,
  warningsOut?: string[],
): BlueprintSpriteSheetConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const rawCols = Number(r.cols);
  const rawRows = Number(r.rows);
  if (!Number.isFinite(rawCols) || !Number.isFinite(rawRows) || rawCols < 1 || rawRows < 1) {
    return undefined;
  }
  const cols = Math.max(1, Math.min(64, Math.floor(rawCols)));
  const rows = Math.max(1, Math.min(64, Math.floor(rawRows)));
  const totalCells = cols * rows;
  const out: BlueprintSpriteSheetConfig = { cols, rows };
  if (typeof r.src === 'string' && r.src.trim()) {
    const trimmedSrc = r.src.trim();
    if (trimmedSrc.length <= BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes) {
      out.src = trimmedSrc;
    } else if (warningsOut) {
      const limitMb = Math.round(BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes / (1024 * 1024));
      warningsOut.push(
        `Sprite sheet "${contextLabel || 'spriteSheet'}" (${(trimmedSrc.length / (1024 * 1024)).toFixed(2)} MB) exceeds ${limitMb} MB inline limit and was dropped.`,
      );
    }
  }
  if (typeof r.frameCount === 'number' && Number.isFinite(r.frameCount) && r.frameCount >= 1) {
    out.frameCount = Math.max(1, Math.min(totalCells, Math.floor(r.frameCount)));
  }
  if (typeof r.fps === 'number' && Number.isFinite(r.fps) && r.fps > 0) {
    out.fps = Number(Math.max(0.1, Math.min(120, r.fps)).toFixed(2));
  }
  if (typeof r.loop === 'boolean') out.loop = r.loop;
  if (typeof r.pingPong === 'boolean') out.pingPong = r.pingPong;
  if (typeof r.startFrame === 'number' && Number.isFinite(r.startFrame)) {
    out.startFrame = Math.max(0, Math.min(totalCells - 1, Math.floor(r.startFrame)));
  }
  if (typeof r.endFrame === 'number' && Number.isFinite(r.endFrame)) {
    out.endFrame = Math.max(0, Math.min(totalCells - 1, Math.floor(r.endFrame)));
  }
  if (typeof r.useGlobalTime === 'boolean') out.useGlobalTime = r.useGlobalTime;
  if (typeof r.flipX === 'boolean') out.flipX = r.flipX;
  return out;
}

/**
 * Canonical sanitizer for all v4/v5 white-screen vector primitives (`backgroundShapes`, `customShapes`, `layers[].shapes`).
 * Preserves all 15 kinds, multi-stop gradients, soft drop shadows, SVG paths, typography, `zIndex`, and per-shape motion.
 */
export function sanitizeBlueprintCustomShapes(
  raw: unknown,
  mode: 'entity' | 'background' | 'layer' = 'entity',
  depth = 0,
  warningsOut?: string[],
  contextLabel?: string,
): BlueprintCustomShape[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || depth > BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth) return undefined;
  const validKinds: BlueprintCustomShapeKind[] = [
    'circle',
    'ellipse',
    'rect',
    'rounded_rect',
    'line',
    'polygon',
    'star',
    'arc',
    'path',
    'bezier',
    'text',
    'badge',
    'arrow',
    'ring',
    'wedge',
    'connector',
    'image',
    'perspective_road',
    'group',
  ];
  const isBgOrLayer = mode === 'background' || mode === 'layer';
  // Generous coordinate range (-220..+220 bg/layer, -260..+260 entities) so wide quadrupeds,
  // off-screen entries, panoramic curves, and 0..100 rigs keep intact geometry and pivots.
  const clampX = (n: unknown, fallback = 0): number => {
    const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
    return Number(Math.max(isBgOrLayer ? -220 : -260, Math.min(isBgOrLayer ? 220 : 260, v)).toFixed(2));
  };
  const clampY = (n: unknown, fallback = 0): number => {
    const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
    return Number(Math.max(isBgOrLayer ? -220 : -260, Math.min(isBgOrLayer ? 220 : 260, v)).toFixed(2));
  };
  const maxDim = isBgOrLayer ? 320 : 360;
  const maxRadius = isBgOrLayer ? 180 : 200;
  const maxShapes =
    mode === 'background'
      ? BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes
      : mode === 'layer'
        ? BLUEPRINT_CONTRACT_BOUNDS.maxLayerShapes
        : BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes;
  const cleaned: BlueprintCustomShape[] = [];
  const cappedRaw =
    !isBgOrLayer && raw.length > maxShapes
      ? capEntityShapesPreservingCoreRoles(raw, maxShapes)
      : raw.slice(0, maxShapes);

  for (let i = 0; i < cappedRaw.length; i++) {
    const item = cappedRaw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const rawKind = String(rec.kind ?? rec.type ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const normalizedKind: BlueprintCustomShapeKind | '' =
      rawKind === 'triangle'
        ? 'polygon'
        : rawKind === 'rounded_rectangle' || rawKind === 'round_rect'
          ? 'rounded_rect'
          : rawKind === 'rectangle' || rawKind === 'box' || rawKind === 'square'
            ? 'rect'
            : rawKind === 'oval'
              ? 'ellipse'
              : rawKind === 'svg_path' || rawKind === 'svg'
                ? 'path'
                : rawKind === 'curve' || rawKind === 'spline' || rawKind === 'quadratic'
                  ? 'bezier'
                  : rawKind === 'label' || rawKind === 'caption'
                    ? 'text'
                    : rawKind === 'pill' || rawKind === 'chip' || rawKind === 'tag'
                      ? 'badge'
                      : rawKind === 'pointer'
                        ? 'arrow'
                        : rawKind === 'connector' || rawKind === 'beam' || rawKind === 'tether'
                          ? 'connector'
                          : rawKind === 'donut' || rawKind === 'halo'
                            ? 'ring'
                            : rawKind === 'pie' || rawKind === 'sector' || rawKind === 'slice'
                              ? 'wedge'
                              : rawKind === 'img' || rawKind === 'sprite' || rawKind === 'bitmap'
                                ? 'image'
                                : rawKind === 'road_perspective' || rawKind === 'pseudo3d_road'
                                  ? 'perspective_road'
                                  : (rawKind as BlueprintCustomShapeKind);
    if (!validKinds.includes(normalizedKind as BlueprintCustomShapeKind)) continue;
    const kind = normalizedKind as BlueprintCustomShapeKind;
    const shape: BlueprintCustomShape = {
      kind,
      x: clampX(rec.x ?? rec.x1 ?? rec.cx, 0),
      y: clampY(rec.y ?? rec.y1 ?? rec.cy, 0),
    };
    if (typeof rec.id === 'string' && rec.id.trim()) {
      shape.id = rec.id.trim().slice(0, 64);
    }
    const rawAnchor = String(rec.anchor ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (
      rawAnchor === 'center' ||
      rawAnchor === 'top_left' ||
      rawAnchor === 'top_right' ||
      rawAnchor === 'left' ||
      rawAnchor === 'right' ||
      rawAnchor === 'top' ||
      rawAnchor === 'bottom' ||
      rawAnchor === 'bottom_left' ||
      rawAnchor === 'bottom_right'
    ) {
      shape.anchor = rawAnchor;
    }
    const validBlendMode = normalizeBlueprintBlendMode(rec.blendMode);
    if (validBlendMode) {
      shape.blendMode = validBlendMode;
    }
    if (typeof rec.clipToPrevious === 'boolean') {
      shape.clipToPrevious = rec.clipToPrevious;
    }
    if (typeof rec.x1 === 'number' && Number.isFinite(rec.x1)) shape.x1 = clampX(rec.x1, shape.x);
    if (typeof rec.y1 === 'number' && Number.isFinite(rec.y1)) shape.y1 = clampY(rec.y1, shape.y);

    const rawW = rec.w ?? rec.width;
    if (typeof rawW === 'number' && Number.isFinite(rawW) && rawW > 0) {
      shape.w = Number(Math.max(0.01, Math.min(maxDim, rawW)).toFixed(2));
    }
    const rawH = rec.h ?? rec.height;
    if (typeof rawH === 'number' && Number.isFinite(rawH) && rawH > 0) {
      shape.h = Number(Math.max(0.01, Math.min(maxDim, rawH)).toFixed(2));
    }
    if (typeof rec.rx === 'number' && Number.isFinite(rec.rx) && rec.rx > 0) {
      shape.rx = Number(Math.max(0.005, Math.min(maxRadius, rec.rx)).toFixed(3));
    }
    if (typeof rec.ry === 'number' && Number.isFinite(rec.ry) && rec.ry > 0) {
      shape.ry = Number(Math.max(0.005, Math.min(maxRadius, rec.ry)).toFixed(3));
    }
    const rawR = rec.r ?? rec.radius ?? rec.outerRadius;
    if (typeof rawR === 'number' && Number.isFinite(rawR) && rawR > 0) {
      shape.r = Number(Math.max(0.005, Math.min(maxRadius, rawR)).toFixed(3));
    }
    if (typeof rec.outerRadius === 'number' && Number.isFinite(rec.outerRadius) && rec.outerRadius > 0) {
      shape.outerRadius = Number(Math.max(0.005, Math.min(maxRadius, rec.outerRadius)).toFixed(3));
    }
    if (typeof rec.innerRadius === 'number' && Number.isFinite(rec.innerRadius) && rec.innerRadius > 0) {
      shape.innerRadius = Number(Math.max(0.005, Math.min(maxRadius, rec.innerRadius)).toFixed(3));
    }
    const rawSpikes = rec.spikes ?? rec.starPoints ?? (kind === 'star' && typeof rec.points === 'number' ? rec.points : undefined);
    if (typeof rawSpikes === 'number' && Number.isFinite(rawSpikes) && rawSpikes >= 3) {
      shape.spikes = Math.max(3, Math.min(24, Math.round(rawSpikes)));
    }
    if (typeof rec.closed === 'boolean') {
      shape.closed = rec.closed;
    }
    if (typeof rec.borderRadius === 'number' && Number.isFinite(rec.borderRadius) && rec.borderRadius >= 0) {
      shape.borderRadius = Number(Math.max(0, Math.min(64, rec.borderRadius)).toFixed(1));
    }
    if (typeof rec.headSize === 'number' && Number.isFinite(rec.headSize) && rec.headSize > 0) {
      shape.headSize = Number(Math.max(2, Math.min(48, rec.headSize)).toFixed(1));
    }
    if (typeof rec.x2 === 'number' && Number.isFinite(rec.x2)) shape.x2 = clampX(rec.x2, shape.x);
    if (typeof rec.y2 === 'number' && Number.isFinite(rec.y2)) shape.y2 = clampY(rec.y2, shape.y);
    if (typeof rec.startDeg === 'number' && Number.isFinite(rec.startDeg)) {
      shape.startDeg = Number(Math.max(-360, Math.min(360, rec.startDeg)).toFixed(2));
    }
    if (typeof rec.endDeg === 'number' && Number.isFinite(rec.endDeg)) {
      shape.endDeg = Number(Math.max(-360, Math.min(360, rec.endDeg)).toFixed(2));
    }
    if (typeof rec.anticlockwise === 'boolean') {
      shape.anticlockwise = rec.anticlockwise;
    }
    if (typeof rec.startAngle === 'number' && Number.isFinite(rec.startAngle)) {
      shape.startAngle = Number(Math.max(-360, Math.min(360, rec.startAngle)).toFixed(3));
    }
    if (typeof rec.endAngle === 'number' && Number.isFinite(rec.endAngle)) {
      shape.endAngle = Number(Math.max(-360, Math.min(360, rec.endAngle)).toFixed(3));
    }
    if (typeof rec.src === 'string' && rec.src.trim()) {
      const trimmedSrc = rec.src.trim();
      if (trimmedSrc.length <= BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes) {
        shape.src = trimmedSrc;
      } else if (warningsOut) {
        const limitMb = Math.round(BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes / (1024 * 1024));
        const shapeId =
          (typeof rec.id === 'string' && rec.id.trim()) ||
          (typeof rec.label === 'string' && rec.label.trim()) ||
          `${kind} #${i + 1}`;
        const label = contextLabel ? `${contextLabel} (${shapeId})` : shapeId;
        warningsOut.push(
          `Inline image "${label}" (${(trimmedSrc.length / (1024 * 1024)).toFixed(2)} MB) exceeds ${limitMb} MB inline limit and was dropped — compress image under ${limitMb} MB or use an HTTPS URL.`,
        );
      }
    }
    const shapeSpriteSheet = sanitizeBlueprintSpriteSheet(rec.spriteSheet, contextLabel, warningsOut);
    if (shapeSpriteSheet) {
      shape.spriteSheet = shapeSpriteSheet;
    }
    if (rec.fit === 'contain' || rec.fit === 'cover') {
      shape.fit = rec.fit;
    }
    if (typeof rec.horizonY === 'number' && Number.isFinite(rec.horizonY)) {
      shape.horizonY = Number(Math.max(0, Math.min(100, rec.horizonY)).toFixed(4));
    }
    if (typeof rec.roadWidthBottom === 'number' && Number.isFinite(rec.roadWidthBottom)) {
      shape.roadWidthBottom = Number(Math.max(0.05, Math.min(250, rec.roadWidthBottom)).toFixed(4));
    }
    if (typeof rec.roadWidthTop === 'number' && Number.isFinite(rec.roadWidthTop)) {
      shape.roadWidthTop = Number(Math.max(0.01, Math.min(100, rec.roadWidthTop)).toFixed(4));
    }
    if (typeof rec.lanes === 'number' && Number.isFinite(rec.lanes)) {
      shape.lanes = Math.max(1, Math.min(8, Math.round(rec.lanes)));
    }
    if (typeof rec.speed === 'number' && Number.isFinite(rec.speed)) {
      shape.speed = Number(Math.max(-20, Math.min(20, rec.speed)).toFixed(3));
    }
    if (typeof rec.curve === 'number' && Number.isFinite(rec.curve)) {
      shape.curve = Number(Math.max(-2, Math.min(2, rec.curve)).toFixed(3));
    }
    const asphaltCol = sanitizeBlueprintColorValue(rec.asphaltColor, false);
    if (asphaltCol) shape.asphaltColor = asphaltCol;
    const stripeCol = sanitizeBlueprintColorValue(rec.stripeColor, false);
    if (stripeCol) shape.stripeColor = stripeCol;
    const shoulderCol = sanitizeBlueprintColorValue(rec.shoulderColor, false);
    if (shoulderCol) shape.shoulderColor = shoulderCol;
    if (typeof rec.useGlobalTime === 'boolean') {
      shape.useGlobalTime = rec.useGlobalTime;
    }
    if (typeof rec.segments === 'number' && Number.isFinite(rec.segments)) {
      shape.segments = Math.max(8, Math.min(14, Math.round(rec.segments)));
    }
    if (rec.coordMode === 'percent' || rec.coordMode === 'local') {
      shape.coordMode = rec.coordMode;
    }
    if (typeof rec.d === 'string' && rec.d.trim()) {
      const safePath = rec.d.trim().replace(/[^MmLlHhVvQqCcTtSsAaZz0-9.,\s+-]/g, '').slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxSvgPathChars);
      if (safePath.length >= 4) shape.d = safePath;
    }
    const rawFillRule = String(rec.fillRule ?? rec.fill_rule ?? '').trim().toLowerCase();
    if (rawFillRule === 'evenodd' || rawFillRule === 'nonzero') {
      shape.fillRule = rawFillRule;
    }
    if (Array.isArray(rec.points) && rec.points.length >= (kind === 'bezier' ? 2 : 3)) {
      const parsedPts = rec.points
        .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxPolygonPoints)
        .map((pt) => {
          if (Array.isArray(pt) && pt.length >= 2) {
            return { x: clampX(pt[0], 0), y: clampY(pt[1], 0) };
          }
          if (pt && typeof pt === 'object') {
            const pObj = pt as Record<string, unknown>;
            return { x: clampX(pObj.x, 0), y: clampY(pObj.y, 0) };
          }
          return null;
        })
        .filter((pt): pt is { x: number; y: number } => Boolean(pt));
      if (parsedPts.length >= (kind === 'bezier' ? 2 : 3)) {
        shape.points = parsedPts;
      }
    }

    const fillGradFromFill =
      (rec.fill && typeof rec.fill === 'object' && !Array.isArray(rec.fill)) ||
      (typeof rec.fill === 'string' && /^(linear|radial)-gradient\(/i.test(rec.fill.trim()))
        ? sanitizeBlueprintShapeGradient(rec.fill)
        : undefined;
    const fillVal = typeof rec.fill === 'string' ? sanitizeBlueprintColorValue(rec.fill, true) : undefined;
    if (fillVal) shape.fill = fillVal;
    const fillGrad = sanitizeBlueprintShapeGradient(rec.fillGradient ?? rec.gradient) ?? fillGradFromFill;
    if (fillGrad) shape.fillGradient = fillGrad;
    const strokeVal = sanitizeBlueprintColorValue(rec.stroke, false);
    if (strokeVal) shape.stroke = strokeVal;

    const rawLineW = rec.lineWidth ?? rec.strokeWidth;
    if (typeof rawLineW === 'number' && Number.isFinite(rawLineW)) {
      const clampedLw = Number(Math.max(0.4, Math.min(18, rawLineW)).toFixed(1));
      shape.strokeWidth = clampedLw;
      shape.lineWidth = clampedLw;
    }
    if (Array.isArray(rec.lineDash)) {
      const dash = rec.lineDash
        .map((v) => Number(v))
        .filter((v) => Number.isFinite(v) && v >= 0.5 && v <= 64)
        .slice(0, 6);
      if (dash.length > 0) shape.lineDash = dash;
    }
    if (rec.lineCap === 'butt' || rec.lineCap === 'round' || rec.lineCap === 'square') {
      shape.lineCap = rec.lineCap;
    }
    if (typeof rec.opacity === 'number' && Number.isFinite(rec.opacity)) {
      shape.opacity = Number(Math.max(0, Math.min(1, rec.opacity)).toFixed(3));
    }
    if (typeof rec.scaleX === 'number' && Number.isFinite(rec.scaleX)) {
      shape.scaleX = Number(Math.max(0, Math.min(10, rec.scaleX)).toFixed(4));
    }
    if (typeof rec.scaleY === 'number' && Number.isFinite(rec.scaleY)) {
      shape.scaleY = Number(Math.max(0, Math.min(10, rec.scaleY)).toFixed(4));
    }
    const rawShapeRot = rec.rotation ?? rec.rotationDeg;
    if (typeof rawShapeRot === 'number' && Number.isFinite(rawShapeRot)) {
      shape.rotation = Number(Math.max(-360, Math.min(360, rawShapeRot)).toFixed(1));
    }
    if (typeof rec.zIndex === 'number' && Number.isFinite(rec.zIndex)) {
      shape.zIndex = Math.round(
        Math.max(BLUEPRINT_CONTRACT_BOUNDS.zIndex.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.zIndex.max, rec.zIndex)),
      );
    }
    const shadowCol = sanitizeBlueprintColorValue(rec.shadowColor, false);
    if (shadowCol) shape.shadowColor = shadowCol;
    if (typeof rec.shadowBlur === 'number' && Number.isFinite(rec.shadowBlur) && rec.shadowBlur >= 0) {
      shape.shadowBlur = Number(Math.max(0, Math.min(48, rec.shadowBlur)).toFixed(1));
    }
    if (typeof rec.shadowOffsetX === 'number' && Number.isFinite(rec.shadowOffsetX)) {
      shape.shadowOffsetX = Number(Math.max(-32, Math.min(32, rec.shadowOffsetX)).toFixed(1));
    }
    if (typeof rec.shadowOffsetY === 'number' && Number.isFinite(rec.shadowOffsetY)) {
      shape.shadowOffsetY = Number(Math.max(-32, Math.min(32, rec.shadowOffsetY)).toFixed(1));
    }
    if (typeof rec.text === 'string' && rec.text.trim()) {
      shape.text = rec.text.trim().slice(0, 96);
    }
    const txtCol = sanitizeBlueprintColorValue(rec.textColor, false);
    if (txtCol) shape.textColor = txtCol;
    const strokeColVal = sanitizeBlueprintColorValue(rec.strokeColor ?? rec.stroke_color, false);
    if (strokeColVal) shape.strokeColor = strokeColVal;
    const rawShapeOutline = rec.textOutline ?? rec.text_outline;
    if (typeof rawShapeOutline === 'boolean') {
      shape.textOutline = rawShapeOutline;
    } else if (typeof rawShapeOutline === 'string') {
      const outlineCol = sanitizeBlueprintColorValue(rawShapeOutline, false);
      if (outlineCol) shape.textOutline = outlineCol;
    }
    if (typeof rec.fontSize === 'number' && Number.isFinite(rec.fontSize) && rec.fontSize > 0) {
      shape.fontSize = Number(Math.max(0.02, Math.min(64, rec.fontSize)).toFixed(2));
    }
    if (typeof rec.fontFamily === 'string' && rec.fontFamily.trim()) {
      shape.fontFamily = rec.fontFamily.trim().slice(0, 48);
    }
    if (rec.fontWeight === 'normal' || rec.fontWeight === 'bold' || rec.fontWeight === 'extrabold') {
      shape.fontWeight = rec.fontWeight;
    }
    if (rec.align === 'left' || rec.align === 'center' || rec.align === 'right') {
      shape.align = rec.align;
    }
    const motion = sanitizeBlueprintShapeMotion(rec.motion);
    if (motion) shape.motion = motion;
    const entityKeyframes = sanitizeEntityKeyframes(rec.keyframes);
    if (entityKeyframes) shape.keyframes = entityKeyframes;
    if (typeof rec.drawStartT === 'number' && Number.isFinite(rec.drawStartT)) {
      shape.drawStartT = Number(Math.max(0, Math.min(1, rec.drawStartT)).toFixed(4));
    }
    if (typeof rec.drawEndT === 'number' && Number.isFinite(rec.drawEndT)) {
      shape.drawEndT = Number(Math.max(0, Math.min(1, rec.drawEndT)).toFixed(4));
    }
    if (typeof rec.arrowHead === 'boolean') {
      shape.arrowHead = rec.arrowHead;
    }
    const rawAtWord = rec.atWord ?? rec.at_word;
    if (typeof rawAtWord === 'string' && rawAtWord.trim()) {
      shape.atWord = rawAtWord.trim().slice(0, 80);
    }
    const shapeMaterial = sanitizeSurfaceMaterialConfig(rec.material);
    if (shapeMaterial) shape.material = shapeMaterial;

    const rawPartRole = String(rec.partRole ?? rec.part_role ?? '')
      .trim()
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const validPartRoles: BlueprintCustomShapePartRole[] = [
      'head',
      'hair',
      'eyebrows',
      'eyes',
      'mouth',
      'snout',
      'jaw',
      'horns',
      'neck',
      'chest',
      'mid_spine',
      'pelvis',
      'body_mid',
      'torso',
      'left_arm',
      'right_arm',
      'left_upper_arm',
      'right_upper_arm',
      'left_forearm',
      'right_forearm',
      'left_hand',
      'right_hand',
      'left_leg',
      'right_leg',
      'left_thigh',
      'right_thigh',
      'left_shin',
      'right_shin',
      'left_foot',
      'right_foot',
      'front_left_leg',
      'front_right_leg',
      'back_left_leg',
      'back_right_leg',
      'cape',
      'wing',
      'wings',
      'left_wing',
      'right_wing',
      'left_wing_tip',
      'right_wing_tip',
      'tail',
      'tail_tip',
      'wheel',
      'front_wheel',
      'back_wheel',
      'spokes',
      'decor',
    ];
    if (validPartRoles.includes(rawPartRole as BlueprintCustomShapePartRole)) {
      shape.partRole = rawPartRole as BlueprintCustomShapePartRole;
    } else if (rawPartRole === 'body') {
      shape.partRole = 'torso';
    } else if (rawPartRole === 'brows' || rawPartRole === 'eyebrow') {
      shape.partRole = 'eyebrows';
    } else if (rawPartRole === 'eye') {
      shape.partRole = 'eyes';
    } else if (rawPartRole === 'arm_left') {
      shape.partRole = 'left_arm';
    } else if (rawPartRole === 'arm_right') {
      shape.partRole = 'right_arm';
    } else if (rawPartRole === 'upper_left_arm') {
      shape.partRole = 'left_upper_arm';
    } else if (rawPartRole === 'upper_right_arm') {
      shape.partRole = 'right_upper_arm';
    } else if (rawPartRole === 'left_lower_arm' || rawPartRole === 'lower_left_arm' || rawPartRole === 'forearm_left') {
      shape.partRole = 'left_forearm';
    } else if (rawPartRole === 'right_lower_arm' || rawPartRole === 'lower_right_arm' || rawPartRole === 'forearm_right') {
      shape.partRole = 'right_forearm';
    } else if (rawPartRole === 'hand_left') {
      shape.partRole = 'left_hand';
    } else if (rawPartRole === 'hand_right') {
      shape.partRole = 'right_hand';
    } else if (rawPartRole === 'leg_left') {
      shape.partRole = 'left_leg';
    } else if (rawPartRole === 'leg_right') {
      shape.partRole = 'right_leg';
    } else if (rawPartRole === 'left_upper_leg' || rawPartRole === 'upper_left_leg') {
      shape.partRole = 'left_thigh';
    } else if (rawPartRole === 'right_upper_leg' || rawPartRole === 'upper_right_leg') {
      shape.partRole = 'right_thigh';
    } else if (rawPartRole === 'left_lower_leg' || rawPartRole === 'lower_left_leg' || rawPartRole === 'left_calf') {
      shape.partRole = 'left_shin';
    } else if (rawPartRole === 'right_lower_leg' || rawPartRole === 'lower_right_leg' || rawPartRole === 'right_calf') {
      shape.partRole = 'right_shin';
    } else if (rawPartRole === 'foot_left') {
      shape.partRole = 'left_foot';
    } else if (rawPartRole === 'foot_right') {
      shape.partRole = 'right_foot';
    } else if (rawPartRole === 'ornament' || rawPartRole === 'crown' || rawPartRole === 'tilak' || rawPartRole === 'accessory') {
      shape.partRole = 'decor';
    } else if (rawPartRole === 'horn' || rawPartRole === 'crest' || rawPartRole === 'spikes') {
      shape.partRole = 'horns';
    } else if (rawPartRole === 'muzzle' || rawPartRole === 'beak') {
      shape.partRole = 'snout';
    } else if (
      /^(?:(?:lower|bottom|waist|pleated|drape|robe|saree|sari|skirt|lehenga|dhoti|ghagh?ra|petticoat|lungi|gown|dress)_)?(?:skirt|saree|sari|lehenga|dhoti|ghagh?ra|petticoat|lungi|gown|dress|pleats?|waist_cloth|lower_garment|bottom_garment|lower_body)(?:_(?:skirt|saree|sari|lower|bottom|base|panel|drape|pleats?|folds?|wrap|hem|cloth|layer|front|body))*$/.test(
        rawPartRole,
      )
    ) {
      shape.partRole = 'pelvis';
    }
    const rawPivotX = rec.pivotX ?? rec.pivot_x;
    if (typeof rawPivotX === 'number' && Number.isFinite(rawPivotX)) {
      shape.pivotX = clampX(rawPivotX, 0);
    }
    const rawPivotY = rec.pivotY ?? rec.pivot_y;
    if (typeof rawPivotY === 'number' && Number.isFinite(rawPivotY)) {
      shape.pivotY = clampY(rawPivotY, 0);
    }
    const rawParallaxSpeed = rec.parallaxSpeed ?? rec.parallax_speed;
    if (typeof rawParallaxSpeed === 'number' && Number.isFinite(rawParallaxSpeed)) {
      shape.parallaxSpeed = Number(Math.max(-2.0, Math.min(3.0, rawParallaxSpeed)).toFixed(3));
    }

    // 5 Universal Procedural Drawing Primitives pass-through
    if (rec.clipMask === true) {
      shape.clipMask = true;
    }
    if (kind === 'group') {
      if (typeof rec.scale === 'number' && Number.isFinite(rec.scale)) {
        shape.scale = Number(Math.max(0, Math.min(10, rec.scale)).toFixed(4));
      }
      if (depth < BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth && Array.isArray(rec.children) && rec.children.length > 0) {
        const sanitizedGroupChildren = sanitizeBlueprintCustomShapes(
          rec.children.slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxClipChildren),
          mode,
          depth + 1,
          warningsOut,
          contextLabel,
        );
        if (sanitizedGroupChildren && sanitizedGroupChildren.length > 0) {
          shape.children = sanitizedGroupChildren;
        }
      }
    }
    if (depth < BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth && Array.isArray(rec.clipChildren) && rec.clipChildren.length > 0) {
      const sanitizedChildren = sanitizeBlueprintCustomShapes(
        rec.clipChildren.slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxClipChildren),
        mode,
        depth + 1,
      );
      if (sanitizedChildren && sanitizedChildren.length > 0) {
        shape.clipChildren = sanitizedChildren;
      }
    }
    if (typeof rec.fromId === 'string' && rec.fromId.trim()) {
      shape.fromId = rec.fromId.trim().slice(0, 64);
    }
    if (typeof rec.toId === 'string' && rec.toId.trim()) {
      shape.toId = rec.toId.trim().slice(0, 64);
    }
    const rawConnStyle = String(rec.connectorStyle ?? rec.connector_style ?? '').trim().toLowerCase();
    if (rawConnStyle === 'straight' || rawConnStyle === 'curved' || rawConnStyle === 'jagged' || rawConnStyle === 'energy') {
      shape.connectorStyle = rawConnStyle as BlueprintConnectorStyle;
    }
    if (typeof rec.jitterAmp === 'number' && Number.isFinite(rec.jitterAmp)) {
      shape.jitterAmp = Number(Math.max(1, Math.min(42, rec.jitterAmp)).toFixed(1));
    }
    const rawSurfDeform = String(rec.surfaceDeform ?? rec.surface_deform ?? '').trim().toLowerCase();
    if (rawSurfDeform === 'liquid' || rawSurfDeform === 'cloth' || rawSurfDeform === 'flame') {
      shape.surfaceDeform = rawSurfDeform as BlueprintSurfaceDeformMode;
    }
    if (typeof rec.deformAmp === 'number' && Number.isFinite(rec.deformAmp)) {
      shape.deformAmp = Number(Math.max(0.1, Math.min(4.0, rec.deformAmp)).toFixed(2));
    }
    if (typeof rec.deformSpeed === 'number' && Number.isFinite(rec.deformSpeed)) {
      shape.deformSpeed = Number(Math.max(0.2, Math.min(8.0, rec.deformSpeed)).toFixed(2));
    }
    if (rec.physics && typeof rec.physics === 'object' && !Array.isArray(rec.physics)) {
      const pRec = rec.physics as Record<string, unknown>;
      const phys: BlueprintPhysicsConfig = {};
      if (typeof pRec.squashStretch === 'number' && Number.isFinite(pRec.squashStretch)) {
        phys.squashStretch = Number(Math.max(0, Math.min(0.45, pRec.squashStretch)).toFixed(3));
      }
      if (typeof pRec.bounceDamping === 'number' && Number.isFinite(pRec.bounceDamping)) {
        phys.bounceDamping = Number(Math.max(0.5, Math.min(8.0, pRec.bounceDamping)).toFixed(2));
      }
      if (typeof pRec.bounceFreq === 'number' && Number.isFinite(pRec.bounceFreq)) {
        phys.bounceFreq = Number(Math.max(0.4, Math.min(6.0, pRec.bounceFreq)).toFixed(2));
      }
      if (Object.keys(phys).length > 0) shape.physics = phys;
    }

    const rawColorRole = String(rec.colorRole ?? rec.color_role ?? '').trim().toLowerCase();
    if (
      rawColorRole === 'skin' ||
      rawColorRole === 'outfit' ||
      rawColorRole === 'bottom' ||
      rawColorRole === 'hair' ||
      rawColorRole === 'accent' ||
      rawColorRole === 'shoe' ||
      rawColorRole === 'none'
    ) {
      shape.colorRole = rawColorRole;
    }

    if (typeof rec.extrudeDepth === 'number' && Number.isFinite(rec.extrudeDepth)) {
      shape.extrudeDepth = Number(Math.max(0.2, Math.min(2.5, rec.extrudeDepth)).toFixed(3));
    }

    if (typeof rec.layer === 'string' && rec.layer.trim()) {
      const normLayer = rec.layer.trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (normLayer === 'mid' || normLayer === 'mid_stage' || normLayer === 'midground') {
        shape.layer = 'mid';
      } else if (normLayer === 'foreground' || normLayer === 'in_front' || normLayer === 'front' || normLayer === 'above_characters') {
        shape.layer = 'foreground';
      } else if (normLayer === 'hud_overlay' || normLayer === 'hud' || normLayer === 'overlay') {
        shape.layer = 'hud_overlay';
      } else if (normLayer === 'background' || normLayer === 'behind' || normLayer === 'back') {
        shape.layer = 'background';
      } else {
        shape.layer = normLayer.slice(0, 32);
      }
    }

    cleaned.push(shape);
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Canonical sanitizer for arbitrary depth-sorted `shot.layers[]` (up to Max Stress Ceiling layers).
 */
export function sanitizeBlueprintCustomLayers(
  raw: unknown,
  warningsOut?: string[],
  contextLabel?: string,
): BlueprintCustomLayerSpec[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const validKinds = ['shapes', 'gradient', 'glow_orb', 'text_callout', 'image'] as const;
  const validBlends = ['source-over', 'screen', 'lighter', 'multiply', 'overlay'] as const;
  const out: BlueprintCustomLayerSpec[] = [];

  for (let layerIdx = 0; layerIdx < Math.min(raw.length, BLUEPRINT_CONTRACT_BOUNDS.maxLayersPerShot); layerIdx++) {
    const item = raw[layerIdx];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const layerRec = item as Record<string, unknown>;
    const layerIdStr =
      typeof layerRec.id === 'string' && layerRec.id.trim()
        ? layerRec.id.trim().slice(0, 48)
        : `layer #${layerIdx + 1}`;
    const layerContext = contextLabel ? `${contextLabel} · ${layerIdStr}` : layerIdStr;
    const kindRaw = String(layerRec.kind || 'shapes').trim().toLowerCase();
    const kind = (validKinds as readonly string[]).includes(kindRaw)
      ? (kindRaw as BlueprintCustomLayerSpec['kind'])
      : 'shapes';
    const zDepth =
      typeof layerRec.zDepth === 'number' && Number.isFinite(layerRec.zDepth)
        ? Math.max(BLUEPRINT_CONTRACT_BOUNDS.zIndex.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.zIndex.max, layerRec.zDepth))
        : 10;
    const shapes = Array.isArray(layerRec.shapes)
      ? sanitizeBlueprintCustomShapes(layerRec.shapes, 'layer', 0, warningsOut, layerContext)
      : undefined;
    const bgColor = sanitizeBlueprintColorValue(layerRec.bgColor, false);
    const borderColor = sanitizeBlueprintColorValue(layerRec.borderColor, false);
    const textColor = sanitizeBlueprintColorValue(layerRec.textColor, false);
    const strokeColor = sanitizeBlueprintColorValue(layerRec.strokeColor ?? layerRec.stroke_color, false);
    const rawLayerStrokeW = layerRec.strokeWidth ?? layerRec.stroke_width;
    const strokeWidth =
      typeof rawLayerStrokeW === 'number' && Number.isFinite(rawLayerStrokeW)
        ? Number(Math.max(0.5, Math.min(14, rawLayerStrokeW)).toFixed(2))
        : undefined;
    const rawLayerOutline = layerRec.textOutline ?? layerRec.text_outline;
    const textOutline: boolean | string | undefined =
      typeof rawLayerOutline === 'boolean'
        ? rawLayerOutline
        : typeof rawLayerOutline === 'string'
          ? sanitizeBlueprintColorValue(rawLayerOutline, false)
          : undefined;

    out.push({
      ...(typeof layerRec.id === 'string' && layerRec.id.trim() ? { id: layerRec.id.trim().slice(0, 48) } : {}),
      kind,
      zDepth,
      ...(typeof layerRec.parallaxFactor === 'number' && Number.isFinite(layerRec.parallaxFactor)
        ? { parallaxFactor: Math.max(-2.0, Math.min(3.0, layerRec.parallaxFactor)) }
        : {}),
      ...(typeof (layerRec.parallaxSpeed ?? layerRec.parallax_speed) === 'number' &&
      Number.isFinite(layerRec.parallaxSpeed ?? layerRec.parallax_speed)
        ? {
            parallaxSpeed: Number(
              Math.max(-2.0, Math.min(3.0, Number(layerRec.parallaxSpeed ?? layerRec.parallax_speed))).toFixed(3),
            ),
          }
        : {}),
      ...(typeof layerRec.x === 'number' && Number.isFinite(layerRec.x) ? { x: layerRec.x } : {}),
      ...(typeof layerRec.y === 'number' && Number.isFinite(layerRec.y) ? { y: layerRec.y } : {}),
      ...(typeof layerRec.w === 'number' && Number.isFinite(layerRec.w) ? { w: layerRec.w } : {}),
      ...(typeof layerRec.h === 'number' && Number.isFinite(layerRec.h) ? { h: layerRec.h } : {}),
      ...(typeof layerRec.scale === 'number' && Number.isFinite(layerRec.scale) ? { scale: layerRec.scale } : {}),
      ...(typeof layerRec.rotation === 'number' && Number.isFinite(layerRec.rotation)
        ? { rotation: layerRec.rotation }
        : {}),
      ...(typeof layerRec.opacity === 'number' && Number.isFinite(layerRec.opacity)
        ? { opacity: Math.max(0, Math.min(1, layerRec.opacity)) }
        : {}),
      ...(typeof layerRec.blendMode === 'string' && (validBlends as readonly string[]).includes(layerRec.blendMode)
        ? { blendMode: layerRec.blendMode as BlueprintCustomLayerSpec['blendMode'] }
        : {}),
      ...(Array.isArray(layerRec.colors)
        ? {
            colors: layerRec.colors
              .map((c) => sanitizeBlueprintColorValue(c, false))
              .filter((c): c is string => Boolean(c))
              .slice(0, 6),
          }
        : {}),
      ...(typeof layerRec.text === 'string' && layerRec.text.trim()
        ? { text: layerRec.text.trim().slice(0, 160) }
        : {}),
      ...(textColor ? { textColor } : {}),
      ...(strokeColor ? { strokeColor } : {}),
      ...(strokeWidth !== undefined ? { strokeWidth } : {}),
      ...(textOutline !== undefined ? { textOutline } : {}),
      ...(bgColor ? { bgColor } : {}),
      ...(borderColor ? { borderColor } : {}),
      ...(typeof layerRec.paddingNorm === 'number' && Number.isFinite(layerRec.paddingNorm)
        ? { paddingNorm: Math.max(0.005, Math.min(0.08, layerRec.paddingNorm)) }
        : {}),
      ...(layerRec.fontWeight === 'normal' || layerRec.fontWeight === 'bold' || layerRec.fontWeight === 'extrabold'
        ? { fontWeight: layerRec.fontWeight }
        : {}),
      ...(typeof layerRec.safeZone === 'boolean' ? { safeZone: layerRec.safeZone } : {}),
      ...(typeof (layerRec.attachTo ?? layerRec.attach_to ?? layerRec.anchorTo) === 'string' &&
      String(layerRec.attachTo ?? layerRec.attach_to ?? layerRec.anchorTo).trim()
        ? { attachTo: String(layerRec.attachTo ?? layerRec.attach_to ?? layerRec.anchorTo).trim().slice(0, 64) }
        : {}),
      ...(typeof layerRec.offsetX === 'number' && Number.isFinite(layerRec.offsetX)
        ? { offsetX: Number(Math.max(-0.5, Math.min(0.5, layerRec.offsetX)).toFixed(4)) }
        : {}),
      ...(typeof layerRec.offsetY === 'number' && Number.isFinite(layerRec.offsetY)
        ? { offsetY: Number(Math.max(-0.5, Math.min(0.5, layerRec.offsetY)).toFixed(4)) }
        : {}),
      ...(typeof layerRec.fontSizeNorm === 'number' && Number.isFinite(layerRec.fontSizeNorm)
        ? { fontSizeNorm: layerRec.fontSizeNorm }
        : {}),
      ...(() => {
        if (typeof layerRec.imageUrl !== 'string' || !layerRec.imageUrl.trim()) return {};
        const trimmedImgUrl = layerRec.imageUrl.trim();
        if (trimmedImgUrl.length > BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes) {
          const limitMb = Math.round(BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes / (1024 * 1024));
          warningsOut?.push(
            `Layer imageUrl "${layerContext}" (${(trimmedImgUrl.length / (1024 * 1024)).toFixed(2)} MB) exceeds ${limitMb} MB inline limit and was dropped — compress image under ${limitMb} MB or use an HTTPS URL.`,
          );
          return {};
        }
        return { imageUrl: trimmedImgUrl };
      })(),
      ...(shapes && shapes.length > 0 ? { shapes } : {}),
      ...(layerRec.motion && typeof layerRec.motion === 'object' && !Array.isArray(layerRec.motion)
        ? { motion: layerRec.motion as BlueprintCustomLayerSpec['motion'] }
        : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}
