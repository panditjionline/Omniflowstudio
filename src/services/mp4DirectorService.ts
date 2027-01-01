import {
  BRAND_PLACEMENT_OPTIONS,
  BrandPlacementMode,
  CREATOR_VISUAL_PRESETS,
  CreatorBrandProfile,
  DEFAULT_BRAND_PROFILE,
  DEFAULT_MP4_STUDIO_AUTO_FLOW,
  ensureRemixSafeLocalStorageMigration,
  getVisualPresetById,
  Mp4StudioAutoFlowPrefs,
  SAVED_BRAND_PRESETS,
  SavedBrandPreset,
  SCRIPT_LANGUAGE_OPTIONS,
  ScriptLanguageId,
  STUDIO_REMIX_SAFE_DEFAULTS,
  VIDEO_TONE_OPTIONS,
  VideoToneId,
  VisualPresetId,
} from '../data/creatorPresets';
import { GeminiVoiceName } from '../types/studio';
import type { ShotCastConfig } from './characterDnaStore';
import type { AvatarShotRigSettings } from './digitalHuman3dEngine';
import {
  compileShotDirectorSpec,
  DirectorLayoutVariant,
  ShotDirectorSpec,
} from './scriptAnimationDirector';
import {
  FreeHindiVoiceId,
  sanitizeScriptForTts,
  stripAllMarkupForCaptions,
} from './ttsService';
import {
  type AiStrictContractSpec,
  sanitizeAndNormalizeBlueprint,
} from './blueprintContractSanitizer';
import {
  applyDirectorEmotionToCharacter,
  mapDirectorAudioMood,
  mapDirectorTransition,
  repairAndParseBlueprintJson,
} from './parametricSynthesisEngine';
import { sanitizeBlueprintShotLights } from './shotLightsEngine';
import type {
  BlueprintAddonWebgl3dConfig,
  BlueprintEngineLayer,
} from './addons/addonRegistry';

export type { FreeHindiVoiceId };

export type RenderAudioMode =
  | 'local_mp3'
  | 'elevenlabs'
  | 'gemini_voice'
  | 'free_hindi_voice'
  | 'upload_audio'
  | 'silent';

export interface RenderAudioPrefs {
  mode: RenderAudioMode;
  localMp3File: string;
  elevenLabsApiKey: string;
  elevenLabsVoiceId: string;
  rememberLocalKey: boolean;
  geminiVoice: GeminiVoiceName;
  geminiStylePrompt: string;
  freeHindiVoice?: FreeHindiVoiceId;
}

export interface ResolvedElevenLabsVoice {
  voiceId: string;
  voiceName: string;
  source: 'custom' | 'api_auto' | 'fallback';
  modelId: string;
}

export interface ShotDialogueTurnTiming {
  speakerId: string;
  startSec: number;
  endSec: number;
  voicedStartSec: number;
  voicedEndSec: number;
  text?: string;
  emotion?: string;
}

export interface AttachedRenderAudio {
  source: 'elevenlabs' | 'gemini_voice' | 'free_hindi_voice' | 'upload_audio';
  blob: Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  label: string;
  voiceId?: string;
  voiceName?: string;
  modelId?: string;
  /** Exact per-shot spoken TTS durations (excluding inter-shot 0.15s pause) for 1:1 audio-visual sync */
  shotAudioDurationsSec?: number[];
  /** Exact per-shot turn-by-turn voiced windows (relative to each shot start) for multi-speaker dialogueTurns[] lip-sync */
  shotTurnTimingsSec?: ShotDialogueTurnTiming[][];
}

export interface StoryboardSlice {
  label: string;
  value: number;
  color: string;
}

export const V3_SCENE_TYPES = [
  'cosmic_hook',
  'kundali_zoom',
  'planet_transit',
  'obstacle_lock',
  'wealth_yantra',
  'sacred_flame',
  'growth_chart',
  'eclipse_shadow',
  'divine_lotus',
  'temple_bells',
  'acharya_wisdom',
  'cta_seal',
] as const;

export type V3SceneType = (typeof V3_SCENE_TYPES)[number];

export const V3_CAMERA_MOVES = [
  'zoom_in',
  'zoom_out',
  'pan_left',
  'pan_right',
  'beat_pulse',
] as const;

export type V3CameraMove = (typeof V3_CAMERA_MOVES)[number];

export const V3_ACCENT_KEYWORDS = [
  'shani',
  'guru',
  'mangal',
  'budh',
  'rahu',
  'wealth',
] as const;

export type V3AccentKeyword = (typeof V3_ACCENT_KEYWORDS)[number];

export interface V3SceneStyleMeta {
  id: V3SceneType;
  label: string;
  shortLabel: string;
  universalLabel: string;
  accentHex: string;
  defaultKickerHi: string;
  defaultKickerEn: string;
  defaultUniversalKickerHi: string;
  defaultUniversalKickerEn: string;
  defaultCaptionHi: string;
  defaultCaptionEn: string;
}

export const V3_UNIVERSAL_SCENE_ORDER: readonly V3SceneType[] = [
  'cosmic_hook',
  'growth_chart',
  'planet_transit',
  'obstacle_lock',
  'wealth_yantra',
  'sacred_flame',
  'kundali_zoom',
  'eclipse_shadow',
  'divine_lotus',
  'temple_bells',
  'acharya_wisdom',
  'cta_seal',
] as const;

export const V3_SCENE_STYLE_META: Record<V3SceneType, V3SceneStyleMeta> = {
  cosmic_hook: {
    id: 'cosmic_hook',
    label: 'Cosmic Hook',
    shortLabel: 'Cosmic Hook',
    universalLabel: '3D Spotlight Hook',
    accentHex: '#38bdf8',
    defaultKickerHi: 'गुप्त ज्योतिष सूत्र',
    defaultKickerEn: 'Spotlight Hook',
    defaultUniversalKickerHi: 'मुख्य शुरुआत',
    defaultUniversalKickerEn: 'Spotlight Hook',
    defaultCaptionHi: 'ग्रहों का बड़ा संकेत!',
    defaultCaptionEn: 'Watch This Shift!',
  },
  kundali_zoom: {
    id: 'kundali_zoom',
    label: 'Kundali Zoom',
    shortLabel: 'Kundali Zoom',
    universalLabel: '3D Matrix Grid',
    accentHex: '#f59e0b',
    defaultKickerHi: 'कुंडली विश्लेषण',
    defaultKickerEn: 'Matrix Grid',
    defaultUniversalKickerHi: 'असली संरचना',
    defaultUniversalKickerEn: 'Core Framework',
    defaultCaptionHi: 'मुख्य भावों का रहस्य',
    defaultCaptionEn: 'Core Structure View',
  },
  planet_transit: {
    id: 'planet_transit',
    label: 'Planet Transit',
    shortLabel: 'Planet Transit',
    universalLabel: '3D Orbit & Network',
    accentHex: '#818cf8',
    defaultKickerHi: 'ग्रह गोचर प्रभाव',
    defaultKickerEn: 'Orbit & Network',
    defaultUniversalKickerHi: 'जुड़ा हुआ नेटवर्क',
    defaultUniversalKickerEn: 'Connected Shift',
    defaultCaptionHi: 'गोचर से बदलेगा समय',
    defaultCaptionEn: 'Connected Systems Shift',
  },
  obstacle_lock: {
    id: 'obstacle_lock',
    label: 'Obstacle Lock',
    shortLabel: 'Obstacle Lock',
    universalLabel: '3D Problem & Vault',
    accentHex: '#f43f5e',
    defaultKickerHi: 'छिपी हुई बाधा',
    defaultKickerEn: 'Problem & Vault',
    defaultUniversalKickerHi: 'बड़ी चुनौती',
    defaultUniversalKickerEn: 'The Real Challenge',
    defaultCaptionHi: 'मेहनत फिर भी रुकावट?',
    defaultCaptionEn: 'Why Progress Stalls',
  },
  wealth_yantra: {
    id: 'wealth_yantra',
    label: 'Wealth Yantra',
    shortLabel: 'Wealth Yantra',
    universalLabel: '3D Golden Pyramid',
    accentHex: '#eab308',
    defaultKickerHi: 'धन व व्यापार योग',
    defaultKickerEn: 'Golden Pyramid',
    defaultUniversalKickerHi: 'बड़ा पड़ाव',
    defaultUniversalKickerEn: 'Key Milestone',
    defaultCaptionHi: 'लक्ष्मी वृद्धि का मार्ग',
    defaultCaptionEn: 'Unlock New Growth',
  },
  sacred_flame: {
    id: 'sacred_flame',
    label: 'Sacred Flame',
    shortLabel: 'Sacred Flame',
    universalLabel: '3D Energy Core',
    accentHex: '#f97316',
    defaultKickerHi: 'अचूक वैदिक उपाय',
    defaultKickerEn: 'Energy Core',
    defaultUniversalKickerHi: 'नई चिंगारी',
    defaultUniversalKickerEn: 'Breakthrough Spark',
    defaultCaptionHi: 'सरल व सटीक उपाय',
    defaultCaptionEn: 'High-Impact Action',
  },
  growth_chart: {
    id: 'growth_chart',
    label: 'Growth Chart',
    shortLabel: 'Growth Chart',
    universalLabel: '3D Growth Towers',
    accentHex: '#10b981',
    defaultKickerHi: 'प्रगति का ग्राफ',
    defaultKickerEn: 'Growth Towers',
    defaultUniversalKickerHi: 'तेज़ विकास',
    defaultUniversalKickerEn: 'Rising Impact',
    defaultCaptionHi: 'तेज़ उन्नति के संकेत',
    defaultCaptionEn: 'Momentum Builds Up',
  },
  eclipse_shadow: {
    id: 'eclipse_shadow',
    label: 'Eclipse Shadow',
    shortLabel: 'Eclipse Shadow',
    universalLabel: '3D Contrast Shift',
    accentHex: '#a855f7',
    defaultKickerHi: 'अदृश्य छाया योग',
    defaultKickerEn: 'Contrast Shift',
    defaultUniversalKickerHi: 'असली फर्क',
    defaultUniversalKickerEn: 'Before vs After',
    defaultCaptionHi: 'भ्रम से बाहर निकलें',
    defaultCaptionEn: 'Spot The Blindspot',
  },
  divine_lotus: {
    id: 'divine_lotus',
    label: 'Divine Lotus',
    shortLabel: 'Divine Lotus',
    universalLabel: '3D Bloom Focus',
    accentHex: '#ec4899',
    defaultKickerHi: 'शुभ फल प्राप्ति',
    defaultKickerEn: 'Bloom Focus',
    defaultUniversalKickerHi: 'साफ़ तस्वीर',
    defaultUniversalKickerEn: 'Clear Takeaway',
    defaultCaptionHi: 'सकारात्मक ऊर्जा का उदय',
    defaultCaptionEn: 'Calm Clear Focus',
  },
  temple_bells: {
    id: 'temple_bells',
    label: 'Temple Bells',
    shortLabel: 'Temple Bells',
    universalLabel: '3D Pulse Wave',
    accentHex: '#fbbf24',
    defaultKickerHi: 'प्रातः शुभ संकल्प',
    defaultKickerEn: 'Pulse Wave',
    defaultUniversalKickerHi: 'बड़ा प्रभाव',
    defaultUniversalKickerEn: 'Ripple Effect',
    defaultCaptionHi: 'सुबह का पावन नियम',
    defaultCaptionEn: 'Rhythm & Resonance',
  },
  acharya_wisdom: {
    id: 'acharya_wisdom',
    label: 'Acharya Wisdom',
    shortLabel: 'Acharya Wisdom',
    universalLabel: '3D Key Insight',
    accentHex: '#fb923c',
    defaultKickerHi: 'आचार्य का मार्गदर्शन',
    defaultKickerEn: 'Key Insight',
    defaultUniversalKickerHi: 'अहम सीख',
    defaultUniversalKickerEn: 'Key Insight',
    defaultCaptionHi: 'शास्त्रों का सच्चा सार',
    defaultCaptionEn: 'Timeless Principle',
  },
  cta_seal: {
    id: 'cta_seal',
    label: 'CTA Seal',
    shortLabel: 'CTA Seal',
    universalLabel: '3D Brand Outro',
    accentHex: '#2dd4bf',
    defaultKickerHi: 'पण्डित जी ऑनलाइन',
    defaultKickerEn: 'Brand Outro',
    defaultUniversalKickerHi: 'आगे जुड़ें',
    defaultUniversalKickerEn: 'Follow & Subscribe',
    defaultCaptionHi: 'अभी जुड़ें',
    defaultCaptionEn: 'Explore Now',
  },
};

export function getV3SceneStyleLabel(
  styleId: V3SceneType,
  visualPreset: VisualPresetId,
): string {
  const meta = V3_SCENE_STYLE_META[styleId] || V3_SCENE_STYLE_META.cosmic_hook;
  return visualPreset === 'vedic_astrology' ? meta.label : meta.universalLabel;
}

export const V3_CAMERA_MOVE_META: Record<V3CameraMove, { label: string; shortLabel: string }> = {
  zoom_in: { label: 'Zoom In', shortLabel: 'Zoom In' },
  zoom_out: { label: 'Zoom Out', shortLabel: 'Zoom Out' },
  pan_left: { label: 'Pan Left', shortLabel: 'Pan Left' },
  pan_right: { label: 'Pan Right', shortLabel: 'Pan Right' },
  beat_pulse: { label: 'Beat Pulse', shortLabel: 'Beat Pulse' },
};

export type SceneLayoutMode = 'standard_emblem' | 'split_compare' | 'bullet_list_123';

export type CustomMotionPreset = 'float' | 'pulse' | 'orbit' | 'ken-burns';

export type CustomParticleStyle =
  | 'stars'
  | 'sparks'
  | 'dust'
  | 'petals'
  | 'default'
  | 'gold_sparks'
  | 'cosmic_stars'
  | 'ember_rise'
  | 'minimal'
  | 'none';

export type CustomShotDirectiveLayout =
  | 'myth_warning'
  | 'multi_point'
  | 'comparison'
  | 'rule_takeaway'
  | 'gemstone_callout'
  | 'auto';

export type CustomShotMotionDirection =
  | 'slide_up'
  | 'slide_left'
  | 'zoom_pop'
  | 'stagger_reveal'
  | 'auto';

export interface CustomShotVisualDirective {
  layout?: CustomShotDirectiveLayout;
  cardTitle?: string;
  badge?: string;
  leftLabel?: string;
  leftText?: string;
  rightLabel?: string;
  rightText?: string;
  items?: string[];
  highlightCallout?: string;
  motionDirection?: CustomShotMotionDirection;
  accentColor?: string;
  rawAnimationName?: string;
}

export type BlueprintSceneType =
  | 'cartoon_story'
  | 'comparison_card'
  | 'checklist'
  | 'diagram'
  | 'vedic_frame'
  | 'custom_frame'
  | 'custom';

export type BlueprintBackgroundId =
  | 'temple'
  | 'study_room'
  | 'cosmos'
  | 'minimal_studio'
  | 'office'
  | 'modern_office'
  | 'nature_hills'
  | 'nature_garden'
  | 'sunrise_peak'
  | 'classroom'
  | 'tech_lab'
  | 'home_living'
  | 'abstract_glow'
  | 'blank_canvas'
  | 'custom';

export type BlueprintCharacterStyle =
  | 'illustrated'
  | 'cartoon'
  | 'stickman'
  | 'anime'
  | 'chibi'
  | 'corporate_flat'
  | 'sketch_doodle'
  | 'custom';

export type BlueprintCharacterRole =
  | 'educator'
  | 'founder'
  | 'seeker'
  | 'student'
  | 'sage'
  | 'narrator';

export type BlueprintCharacterPose =
  | 'standing'
  | 'seated'
  | 'meditating'
  | 'side_profile'
  | 'back_view'
  | 'dynamic';

export type BlueprintCharacterExpression =
  | 'happy'
  | 'neutral'
  | 'thinking'
  | 'surprised'
  | 'confident'
  | 'calm'
  | 'serious';

export type BlueprintCharacterAction =
  | 'speaking'
  | 'talking'
  | 'walking'
  | 'running'
  | 'pointing'
  | 'thinking'
  | 'explaining'
  | 'meditating'
  | 'waving'
  | 'celebrating'
  | 'driving'
  | 'throwing'
  | 'reading'
  | 'working_laptop'
  | 'action_pose'
  | 'flying'
  | 'namaste'
  | 'turning'
  | 'spinning'
  | 'jumping'
  | 'swimming'
  | 'idle';

export type BlueprintCharacterPosition = 'left' | 'center' | 'right';

export type BlueprintHairStyle =
  | 'short'
  | 'medium'
  | 'spiky'
  | 'long'
  | 'bun'
  | 'ponytail'
  | 'two_braids'
  | 'pigtails'
  | 'curly'
  | 'bald'
  | 'turban'
  | 'traditional_shikha'
  | 'flowing'
  | 'braided'
  | (string & {});

export type BlueprintOutfitType =
  | 'kurta'
  | 'kurta_pajama'
  | 'hoodie'
  | 'suit'
  | 'formal_suit'
  | 'saree'
  | 'salwar_suit'
  | 'casual_tee'
  | 'casual_tshirt'
  | 'robe'
  | 'lab_coat'
  | 'doctor_coat'
  | 'police_uniform'
  | 'sports_jersey'
  | 'apron_shopkeeper'
  | 'school_uniform'
  | 'armor_fantasy'
  | 'royal_armor'
  | 'draped_silk'
  | 'sage_robe'
  | (string & {});

export type BlueprintAccessoryType =
  | 'none'
  | 'glasses'
  | 'tilak'
  | 'headphones'
  | 'hat'
  | 'scarf'
  | 'tie';

export type BlueprintBeardStyle =
  | 'none'
  | 'stubble'
  | 'full_beard'
  | 'full'
  | 'royal'
  | 'goatee'
  | 'mustache'
  | (string & {});

export type BlueprintBodyBuild =
  | 'slim'
  | 'average'
  | 'athletic'
  | 'heavy'
  | 'muscular'
  | 'slender'
  | 'child';

export type BlueprintSkinTonePreset = 'fair' | 'wheatish' | 'medium' | 'tan' | 'dark';

export type BlueprintHeadgearType =
  | 'none'
  | 'police_cap'
  | 'helmet'
  | 'turban'
  | 'crown'
  | 'cap'
  | 'headband'
  | 'hood'
  | (string & {});

export type BlueprintEyewearType = 'none' | 'glasses' | 'sunglasses';

export type BlueprintHeldPropType =
  | 'none'
  | 'phone'
  | 'book'
  | 'laptop'
  | 'bag'
  | 'mic'
  | 'stick'
  | 'tool'
  | 'sword'
  | 'trishul'
  | 'bow'
  | 'shield'
  | 'diya'
  | 'lotus'
  | 'wand';

export type BlueprintCharacterZLayer = 'back' | 'mid' | 'front';

export type BlueprintPropLayer = 'behind_character' | 'front_overlay';

export interface BlueprintCharacterAppearance {
  gender?: 'male' | 'female' | 'neutral';
  ageGroup?: 'child' | 'teen' | 'youth' | 'adult' | 'elder';
  /** Universal build DNA (`muscular` | `slender` | `heavy` | `child` | `slim` | `average` | `athletic`) */
  build?: BlueprintBodyBuild;
  bodyBuild?: BlueprintBodyBuild;
  skinTone?: string;
  hairStyle?: BlueprintHairStyle;
  hairColor?: string;
  /** Universal outfit style DNA (e.g. `royal_armor`, `draped_silk`, `kurta`, `suit`, `robe`) */
  outfitStyle?: BlueprintOutfitType;
  outfitType?: BlueprintOutfitType;
  /** Primary garment color alias (`topColor`) */
  primaryColor?: string;
  topColor?: string;
  bottomColor?: string;
  accentColor?: string;
  /** Optional subtle parametric aura glow color behind character */
  auraColor?: string;
  shoeColor?: string;
  accessory?: BlueprintAccessoryType;
  beardStyle?: BlueprintBeardStyle;
  headgear?: BlueprintHeadgearType;
  eyewear?: BlueprintEyewearType;
  heldProp?: BlueprintHeldPropType;
  eyeColor?: string;
}

export type BlueprintRigType = 'humanoid' | 'quadruped' | 'avian' | 'serpentine';

export type BlueprintHandPose =
  | 'open_palm'
  | 'pointing_finger'
  | 'relaxed'
  | 'fist'
  | 'namaste'
  | 'thumbs_up'
  | 'pinch_explain';

export type BlueprintSurfaceDeformMode = 'none' | 'liquid' | 'cloth' | 'flame';

export type BlueprintConnectorStyle = 'straight' | 'curved' | 'jagged' | 'energy';

export interface BlueprintPhysicsConfig {
  /** Volume-preserving squash & stretch amplitude (0..0.45) */
  squashStretch?: number;
  /** Spring bounce damping factor (0.5..8.0) */
  bounceDamping?: number;
  /** Spring oscillation frequency in Hz (0.4..6.0) */
  bounceFreq?: number;
}

/** Optional Stage 4 parent-child rig attachment mode. When omitted, legacy independent placement applies. */
export type BlueprintRigAttachMode = 'rigid' | 'hinge' | 'follow';

/** Optional local offset from a parent node's origin/anchor point to a child attachment pivot. */
export interface BlueprintPivotOffset {
  x: number;
  y: number;
}

/** Optional rotational angle bounds (degrees) for articulated/constrained rig nodes. */
export interface BlueprintAngleLimits {
  minDeg?: number;
  maxDeg?: number;
}

/** Optional Stage 4 grouped constraint descriptor for hierarchical props and rigs. */
export interface BlueprintRigConstraint extends BlueprintAngleLimits {
  parentId?: string;
  pivotOffset?: BlueprintPivotOffset;
  attachMode?: BlueprintRigAttachMode;
  /** Optional interpolation weight (0..1) when `attachMode` is `"follow"`. */
  followLag?: number;
}

export interface BlueprintParticleEmitterSpec {
  id?: string;
  /** Normalized emitter origin X (0..1) */
  x: number;
  /** Normalized emitter origin Y (0..1) */
  y: number;
  /** Optional normalized emitter spawn width (0..1) */
  width?: number;
  /** Optional normalized emitter spawn height (0..1) */
  height?: number;
  /** Deterministic particle count (1..80) */
  count?: number;
  /** Alias for count/spawn density (1..80) */
  rate?: number;
  shape?:
    | 'circle'
    | 'star'
    | 'ellipse'
    | 'polygon'
    | 'path'
    | 'leaf'
    | 'spark'
    | 'petal'
    | 'bubble'
    | 'flower'
    | 'confetti'
    | 'ember'
    | 'snowflake'
    | 'heart'
    | 'line'
    | 'glow';
  /** Optional arbitrary custom vector shape emitted per particle */
  customShape?: BlueprintCustomShape;
  vx?: number;
  vy?: number;
  wind?: number;
  gravity?: number;
  turbulence?: number;
  trailLength?: number;
  spinDegPerSec?: number;
  size?: number;
  color?: string;
  secondaryColor?: string;
  opacity?: number;
  lifeSec?: number;
  layer?: 'behind_characters' | 'foreground' | 'in_front';
}

export type BlueprintCustomShapeKind =
  | 'circle'
  | 'ellipse'
  | 'rect'
  | 'rounded_rect'
  | 'line'
  | 'polygon'
  | 'star'
  | 'arc'
  | 'path'
  | 'bezier'
  | 'text'
  | 'badge'
  | 'arrow'
  | 'ring'
  | 'wedge'
  | 'connector'
  | 'image'
  | 'perspective_road'
  | 'group';

export interface BlueprintSpriteSheetConfig {
  /** Optional media source (`#/assetLibrary/media/<key>`, `data:image/*`, `https://`, `blob:`, `idb://`) */
  src?: string;
  /** Number of columns in the sprite atlas grid (1..64) */
  cols: number;
  /** Number of rows in the sprite atlas grid (1..64) */
  rows: number;
  /** Optional total active frames in the atlas (defaults to `cols * rows`) */
  frameCount?: number;
  /** Playback frame rate in frames/second (default 12) */
  fps?: number;
  /** Loop continuously (default true) */
  loop?: boolean;
  /** Reverse direction at ends instead of jumping back to start (default false) */
  pingPong?: boolean;
  /** Optional inclusive start frame index (0-based, default 0) */
  startFrame?: number;
  /** Optional inclusive end frame index (0-based, default `frameCount - 1`) */
  endFrame?: number;
  /** When true, clock uses `globalSec` instead of `localSec` so cycles continue across shot cuts */
  useGlobalTime?: boolean;
  /** Mirror frame horizontally when blitting */
  flipX?: boolean;
}

export interface BlueprintShapeGradient {
  type: 'linear' | 'radial';
  angleDeg?: number;
  /** Optional explicit linear gradient coordinates (0..1 or 0..100% of shape bounds) */
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  /** Optional explicit radial gradient center & radius (0..1 or 0..100% of shape bounds) */
  cx?: number;
  cy?: number;
  r?: number;
  stops: Array<{ offset: number; color: string; opacity?: number }>;
}

export type BlueprintShapeMotionType =
  | 'none'
  | 'breathe'
  | 'bob'
  | 'sway'
  | 'rotate'
  | 'pulse'
  | 'flicker'
  | 'wave'
  | 'fade_in'
  | 'pop_in'
  | 'slide_up'
  | 'slide_left'
  | 'draw_stroke'
  | 'scroll_x';

export interface BlueprintShapeMotion {
  type: BlueprintShapeMotionType;
  amp?: number;
  speed?: number;
  /** Repeat period in shape coordinate units (used by `scroll_x` for seamless constant-speed looping) */
  period?: number;
  delaySec?: number;
  durationSec?: number;
  easing?: BlueprintMotionEasing;
  drawStroke?: boolean;
  /** When true, continuous/entrance motion clocks read total video elapsed time (`globalSec`) instead of resetting per shot cut */
  useGlobalTime?: boolean;
}

export interface BlueprintCustomShape {
  id?: string;
  /** Optional parent shape `id` in `backgroundShapes[]` so labels/sub-shapes inherit layer, parallax & motion lock. */
  parentId?: string;
  /** Optional group identifier for keeping related background shapes & labels in the same coordinate/layer pass. */
  groupId?: string;
  kind?: BlueprintCustomShapeKind;
  /** Alias for `kind` so blueprints using `"type": "path" | "bezier" | "circle"` render seamlessly */
  type?: BlueprintCustomShapeKind;
  layer?: 'background' | 'mid' | 'foreground' | 'hud_overlay' | string;
  x?: number;
  y?: number;
  /** Optional explicit origin anchor (`"center"` default; supports edge/corner scaling & prop grounding anchors) */
  anchor?: 'center' | 'top_left' | 'top_right' | 'left' | 'right' | 'top' | 'bottom' | 'bottom_left' | 'bottom_right';
  /** Optional center X/Y aliases (for circle, ellipse, arc) */
  cx?: number;
  cy?: number;
  w?: number;
  h?: number;
  r?: number;
  /** Optional ellipse horizontal/vertical radii (accepted alongside w/h) */
  rx?: number;
  ry?: number;
  outerRadius?: number;
  innerRadius?: number;
  /** Optional star point count (3..24, default 5) */
  spikes?: number;
  /** Optional explicit closed flag for path/bezier shapes */
  closed?: boolean;
  borderRadius?: number;
  headSize?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  startAngle?: number;
  endAngle?: number;
  /** Unambiguous degree angles (0..360) for arc/wedge primitives */
  startDeg?: number;
  endDeg?: number;
  anticlockwise?: boolean;
  points?: Array<{ x: number; y: number } | [number, number]>;
  /** Optional SVG-style path string (`M`, `L`, `Q`, `C`, `H`, `V`, `Z`) in shape coordinate space */
  d?: string;
  /** Optional media source for `kind: "image"` (`#/assetLibrary/media/<id>`, inline `<svg...>`, `data:image/*`, or `https://`) */
  src?: string;
  /** Optional sprite-sheet atlas playback config for `kind: "image"` */
  spriteSheet?: BlueprintSpriteSheetConfig;
  fit?: 'contain' | 'cover';
  /** Optional `kind: "perspective_road"` configuration fields */
  horizonY?: number;
  roadWidthBottom?: number;
  roadWidthTop?: number;
  lanes?: number;
  speed?: number;
  curve?: number;
  asphaltColor?: string;
  stripeColor?: string;
  shoulderColor?: string;
  useGlobalTime?: boolean;
  segments?: number;
  coordMode?: 'local' | 'percent';
  /** Hex `#RRGGBB`, `rgba(...)`, CSS gradient string, gradient object, or `'none'` for hollow stroked outlines */
  fill?: string | BlueprintShapeGradient;
  fillGradient?: BlueprintShapeGradient | string;
  stroke?: string;
  strokeWidth?: number;
  lineWidth?: number;
  lineDash?: number[];
  lineCap?: 'butt' | 'round' | 'square';
  lineJoin?: 'round' | 'miter' | 'bevel';
  opacity?: number;
  rotation?: number;
  rotationDeg?: number;
  zIndex?: number;
  /** Optional SVG/Canvas fill rule (`'evenodd'` enables clean window/door cutouts inside path shapes). */
  fillRule?: 'nonzero' | 'evenodd';
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  /** Optional typography payload for `text` and `badge` primitives */
  text?: string;
  textColor?: string;
  /** Optional explicit text outline stroke color (drawn with round lineJoin before fillText) */
  strokeColor?: string;
  /** Optional auto-contrast crisp text outline (`true` for auto-contrast or explicit CSS color string) */
  textOutline?: boolean | string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: 'normal' | 'bold' | 'extrabold';
  align?: 'left' | 'center' | 'right';
  /** Optional deterministic 60 FPS per-shape living motion (object config OR string shorthand like `"rotate"`, `"bob"`, `"pulse"`) */
  motion?: BlueprintShapeMotion | BlueprintShapeMotionType;
  /** Optional anatomical part role for articulated `style: "custom"` characters */
  partRole?: BlueprintCustomShapePartRole;
  /** Optional explicit semantic color role for universal skin/outfit/hair/accent/shoe harmonization */
  colorRole?: 'skin' | 'outfit' | 'bottom' | 'hair' | 'accent' | 'shoe' | 'none';
  /** Optional joint pivot X in shape coordinate space for articulated `partRole` rotation */
  pivotX?: number;
  /** Optional joint pivot Y in shape coordinate space for articulated `partRole` rotation */
  pivotY?: number;
  /** Optional 2.5D depth parallax multiplier for backgroundShapes/layers (0 = pinned, 0.3 = distant sky, 1.0 = midground, 1.6 = foreground) */
  parallaxSpeed?: number;
  /** Primitive 1: Clipping & Window Mask — clips `clipChildren` strictly inside this shape's geometry */
  clipMask?: boolean;
  clipChildren?: BlueprintCustomShape[];
  /** Primitive 2: Dynamic Anchor Connector — anchors `kind: "connector"` between two entity/prop IDs or coordinates */
  fromId?: string;
  toId?: string;
  connectorStyle?: BlueprintConnectorStyle;
  jitterAmp?: number;
  /** Primitive 4: Continuous vertex surface deformation (`liquid` | `cloth` | `flame`) on polygons & SVG paths */
  surfaceDeform?: BlueprintSurfaceDeformMode;
  deformAmp?: number;
  deformSpeed?: number;
  /** Primitive 5: Volume-preserving squash-and-stretch & spring bounce physics */
  physics?: BlueprintPhysicsConfig;
  /** Optional per-shape Canvas 2D compositing blend mode (isolated inside ctx.save()/restore()) */
  blendMode?: BlueprintBlendMode;
  /** Optional clipping flag that clips this shape inside the immediately preceding sibling shape's geometry */
  clipToPrevious?: boolean;
  /** Optional pseudo-3D extrusion depth multiplier in volumetric_25d mode (0 to disable, 0.2..2.0 scale) */
  extrudeDepth?: number;
  /** Optional uniform scale multiplier (used by `kind: "group"` containers) */
  scale?: number;
  /** Optional independent horizontal/vertical scale multipliers */
  scaleX?: number;
  scaleY?: number;
  /** Optional nested child shapes rendered in local coordinates inside `kind: "group"` (max depth 4) */
  children?: BlueprintCustomShape[];
  /** Optional universal per-entity keyframes (0..1 shot progress) for deterministic transform & opacity animation */
  keyframes?: BlueprintEntityKeyframe[];
  /** Optional trim-path draw start progress (0..1) for `line`, `arc`, `path`, and `connector` shapes */
  drawStartT?: number;
  /** Optional trim-path draw end progress (0..1) for `line`, `arc`, `path`, and `connector` shapes */
  drawEndT?: number;
  /** Optional narration word/phrase that triggers this element to fade in smoothly over 0.25s */
  atWord?: string;
  /** Optional matching arrowhead drawn at the current tip when `p > 0.05` for `line`, `arc`, `path`, and `connector` shapes */
  arrowHead?: boolean;
  /** Optional Stage 4 local pivot offset relative to `parentId` anchor */
  pivotOffset?: BlueprintPivotOffset;
  /** Optional Stage 4 parent-child constraint mode (`rigid` | `hinge` | `follow`) */
  attachMode?: BlueprintRigAttachMode;
  /** Optional Stage 4 minimum allowed rotation angle in degrees */
  minDeg?: number;
  /** Optional Stage 4 maximum allowed rotation angle in degrees */
  maxDeg?: number;
  /** Optional Stage 4 grouped rig constraint descriptor */
  rigConstraint?: BlueprintRigConstraint;
  /** Optional Stage 4 surface material preset config (`matte` | `gloss` | `metallic` | `cosmic_glass` | `velvet`) */
  material?: {
    enabled?: boolean;
    preset?: 'matte' | 'gloss' | 'metallic' | 'cosmic_glass' | 'velvet';
    baseColor?: string;
    intensity?: number;
  };
}

export type BlueprintBlendMode = 'source-over' | 'screen' | 'lighter' | 'multiply' | 'overlay';
export type BlueprintRenderMode = '2d' | 'volumetric_25d';

export type BlueprintCustomShapePartRole =
  | 'head'
  | 'hair'
  | 'eyebrows'
  | 'eyes'
  | 'mouth'
  | 'snout'
  | 'jaw'
  | 'horns'
  | 'pelvis'
  | 'mid_spine'
  | 'chest'
  | 'neck'
  | 'body_mid'
  | 'torso'
  | 'left_arm'
  | 'left_upper_arm'
  | 'left_forearm'
  | 'left_hand'
  | 'right_arm'
  | 'right_upper_arm'
  | 'right_forearm'
  | 'right_hand'
  | 'left_leg'
  | 'left_thigh'
  | 'left_shin'
  | 'left_foot'
  | 'right_leg'
  | 'right_thigh'
  | 'right_shin'
  | 'right_foot'
  | 'front_left_leg'
  | 'front_right_leg'
  | 'back_left_leg'
  | 'back_right_leg'
  | 'cape'
  | 'wing'
  | 'wings'
  | 'left_wing'
  | 'right_wing'
  | 'left_wing_tip'
  | 'right_wing_tip'
  | 'tail'
  | 'aura'
  | 'tail_tip'
  | 'wheel'
  | 'front_wheel'
  | 'back_wheel'
  | 'spokes'
  | 'spoke'
  | 'chassis'
  | 'backrest'
  | 'side_panel'
  | 'flag'
  | 'string'
  | 'aura'
  | 'beard'
  | 'headgear'
  | 'decor'
  | (string & {});

export type BlueprintFacialExpression =
  | 'neutral'
  | 'happy'
  | 'shocked'
  | 'angry'
  | 'sad'
  | 'suspicious'
  | 'focused'
  | 'confident'
  | 'laughing';

/** Optional modular expression mixing allowing independent eyes, eyebrows, and mouth moods */
export interface BlueprintExpressionMixSpec {
  eyes?: BlueprintFacialExpression;
  eyebrows?: BlueprintFacialExpression;
  mouth?: BlueprintFacialExpression;
  /** Smooth ease_out_back switch duration clamped to 0.15..0.20s (defaults to 0.18s) */
  transitionSec?: number;
  /** Optional starting mood per part for smooth shot-entry / turn-cut bounce transitions */
  fromEyes?: BlueprintFacialExpression;
  fromEyebrows?: BlueprintFacialExpression;
  fromMouth?: BlueprintFacialExpression;
}

export type BlueprintMouthMode =
  | 'auto_lipsync'
  | 'closed'
  | 'smile'
  | 'open'
  | 'surprised'
  | 'laugh';

export type BlueprintHandGesture =
  | 'none'
  | 'pointing'
  | 'explaining'
  | 'namaste'
  | 'thumbs_up'
  | 'thinking_chin'
  | 'holding_prop';

export type BlueprintCameraAngle =
  | 'wide'
  | 'medium'
  | 'close_up'
  | 'low_angle'
  | 'over_shoulder'
  | 'eye_level'
  | 'top_bird_eye'
  | 'high_angle'
  | 'low_angle_hero'
  | 'dutch_tilt'
  | 'orbit360';

export type BlueprintFocusTarget = 'left' | 'center' | 'right' | 'prop';

export type BlueprintLightingMood =
  | 'auto'
  | 'daylight'
  | 'golden_hour'
  | 'dramatic_night'
  | 'neon'
  | 'divine_glow'
  | 'dramatic_rim';

export type BlueprintAmbientEffect =
  | 'none'
  | 'sun_dust'
  | 'rain'
  | 'snow'
  | 'sparks'
  | 'petals'
  | 'speed_lines'
  | 'flower_shower'
  | 'lightning'
  | 'fireflies'
  | 'divine_aura'
  | 'confetti'
  | 'mist';

export type BlueprintTransitionType =
  | 'cut'
  | 'smooth_fade'
  | 'slide_left'
  | 'zoom_through'
  | 'flash_impact'
  | 'iris_circle'
  | 'wipe_right'
  | 'wipe_up'
  | 'blur_dissolve'
  | 'glitch_cut'
  | 'whip_pan'
  | 'light_leak'
  | 'zoom_blur';

export type BlueprintVoiceProfile =
  | 'male_deep'
  | 'male_youth'
  | 'male_elder'
  | 'female_warm'
  | 'female_bright'
  | 'child_voice';

export type BlueprintCharacterPreset =
  | 'vedic_acharya'
  | 'modern_jyotish'
  | 'anime_hero'
  | 'anime_student'
  | 'curious_child'
  | 'indian_householder'
  | 'corporate_mentor'
  | 'female_seeker'
  | 'young_entrepreneur'
  | 'narrator_host';

export const BLUEPRINT_CHARACTER_PRESETS: readonly BlueprintCharacterPreset[] = [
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
] as const;

export interface BlueprintSpeechBubbleSpec {
  text: string;
  style?: 'speech' | 'thought' | 'shout';
  placement?: 'auto' | 'above' | 'left' | 'right';
  bgColor?: string;
  textColor?: string;
  borderColor?: string;
}

export interface BlueprintMultiViewShapes {
  front?: BlueprintCustomShape[];
  side?: BlueprintCustomShape[];
  back?: BlueprintCustomShape[];
}

export interface BlueprintPartKeyframe {
  /** Normalized shot progress (0..1) or percent (0..100) */
  t: number;
  partRole: BlueprintCustomShapePartRole | string;
  rotationDeg?: number;
  x?: number;
  y?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  pivotX?: number;
  pivotY?: number;
  opacity?: number;
  easing?: BlueprintMotionEasing;
}

export interface BlueprintEntityKeyframe {
  /** Normalized shot progress (0..1) or percent (0..100) */
  t: number;
  x?: number;
  y?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  rotationDeg?: number;
  opacity?: number;
  easing?: BlueprintMotionEasing;
  /** Optional Phase 2 extended keyframe & easing properties */
  blur?: number;
  fill?: string;
  strokeWidth?: number;
  clipProgress?: number;
  shadowBlur?: number;
  cubicBezier?: [number, number, number, number];
  spring?: {
    stiffness?: number;
    damping?: number;
    mass?: number;
  };
}

export interface BlueprintCharacterSpec {
  id?: string;
  /** Stable unique character ID across all shots for persistent voice, custom sprite & identity lock (e.g. "rahul", "priya", "acharya_ji") */
  characterId?: string;
  /** Optional built-in studio-grade layered character preset (explicit JSON fields always override preset defaults) */
  characterPreset?: BlueprintCharacterPreset;
  name?: string;
  role?: BlueprintCharacterRole;
  style?: BlueprintCharacterStyle;
  pose?: BlueprintCharacterPose;
  expression?: BlueprintCharacterExpression;
  facialExpression?: BlueprintFacialExpression;
  /** Optional independent modular expression mix for eyes, eyebrows, and mouth */
  expressionMix?: BlueprintExpressionMixSpec;
  action?: BlueprintCharacterAction;
  handGesture?: BlueprintHandGesture;
  position?: BlueprintCharacterPosition;
  facing?: 'front' | 'left' | 'right' | 'back';
  /** Optional horizontal yaw/turn angle in degrees (-180..180, or legacy 0..360; 0=front, ±90=side profile, |yaw|>110=back_view) */
  turnDeg?: number;
  /** Alias for `turnDeg` — Live2D-style horizontal yaw angle in degrees (-180..360) */
  turnYaw?: number;
  /** Optional Live2D-style vertical head/face pitch parallax angle in degrees (-45..45; negative=look up, positive=look down) */
  turnPitch?: number;
  zLayer?: BlueprintCharacterZLayer;
  /** Optional fine-grained numeric Z-order (-100..200) for deterministic interleaving with props & other characters */
  zIndex?: number;
  insideProp?: boolean;
  ageGroup?: 'child' | 'teen' | 'youth' | 'adult' | 'elder';
  build?: BlueprintBodyBuild;
  bodyBuild?: BlueprintBodyBuild;
  hairStyle?: BlueprintHairStyle;
  hairColor?: string;
  beardStyle?: BlueprintBeardStyle;
  outfitStyle?: BlueprintOutfitType;
  outfitType?: BlueprintOutfitType;
  primaryColor?: string;
  outfitColor?: string;
  topColor?: string;
  bottomColor?: string;
  accentColor?: string;
  auraColor?: string;
  shoeColor?: string;
  skinTone?: string;
  headgear?: BlueprintHeadgearType;
  eyewear?: BlueprintEyewearType;
  heldProp?: BlueprintHeldPropType;
  /** Optional prop assetRef / theme name wired to the character's rightHandSocket */
  holding?: string;
  /** Optional high-level v4.4 emotion keyword mapped to expression + facialExpression */
  emotion?: string;
  /** Optional explicit vehicle/chair seat offset override (disables automatic vehicle cabin seat snapping) */
  seatOffset?: number | { x?: number; y?: number };
  /** Distinct natural neural voice profile locked for this character across every shot */
  voiceProfile?: BlueprintVoiceProfile;
  /** Expressive vocal pitch multiplier clamped cleanly to 0.65–1.45 */
  voicePitch?: number;
  /** Expressive speaking cadence multiplier clamped cleanly to 0.80–1.25 */
  voiceRate?: number;
  /** Character height/size scale (0.50–2.20; feet grounded cleanly inside safe zone) */
  scale?: number;
  /** Optional JSON-first X center coordinate (0..1 normalized canvas width, or >1 pixels) */
  x?: number;
  /** Optional JSON-first Y anchor coordinate (0..1 normalized canvas height, or >1 pixels; character foot/base anchor) */
  y?: number;
  /** Optional JSON-first explicit target width (0..1 normalized canvas width, or >1 pixels) */
  width?: number;
  /** Optional JSON-first explicit target height (0..1 normalized canvas height, or >1 pixels) */
  height?: number;
  /** Optional keyframe start X (0..1 normalized width, or >1 px) for smooth travel across the shot */
  fromX?: number;
  /** Optional keyframe start Y (0..1 normalized height, or >1 px) for smooth travel across the shot */
  fromY?: number;
  /** Optional keyframe end X (0..1 normalized width, or >1 px) for smooth travel across the shot */
  toX?: number;
  /** Optional keyframe end Y (0..1 normalized height, or >1 px) for smooth travel across the shot */
  toY?: number;
  /** Optional nested motion path (`{ fromX, toX, fromY, toY, easing?, points? }`) interpolated smoothly across shot progress 0..1 */
  motionPath?: {
    fromX?: number;
    toX?: number;
    fromY?: number;
    toY?: number;
    easing?: BlueprintMotionEasing;
    points?: Array<{ x: number; y: number; t?: number }>;
  };
  /** Optional quadruped/animal species override (e.g. "horse", "bull", "dog", "wolf", "lion", "tiger", "elephant", "deer", "camel") */
  species?: string;
  /** Optional body tilt/rotation in degrees around torso midpoint (e.g. 65 for horizontal superhero flight) */
  rotationDeg?: number;
  /** Optional easing curve for [fromX,fromY] -> [toX,toY] keyframe travel */
  travelEasing?: BlueprintMotionEasing;
  /** Optional universal per-character keyframes (0..1 shot progress) */
  keyframes?: BlueprintEntityKeyframe[];
  /** Optional symmetric eyebrow angle override in degrees (-25..25) */
  eyebrowAngle?: number;
  /** Optional eyelid openness multiplier (0..1.3; blended smoothly with automatic natural blinking) */
  eyeOpenness?: number;
  /** Optional horizontal pupil gaze offset (-1..1) inside clipped sclera */
  eyeLookX?: number;
  /** Optional vertical pupil gaze offset (-1..1) inside clipped sclera */
  eyeLookY?: number;
  /** Optional mouth acting mode (defaults to `"auto_lipsync"` synced to active speaker audio) */
  mouthMode?: BlueprintMouthMode;
  /** Optional head tilt override in degrees (-45..45) */
  headTiltDeg?: number;
  /** Optional torso lean override in degrees (-35..35) */
  torsoLeanDeg?: number;
  /** Optional 16-joint humanoid waist/pelvis angle override in degrees (-35..35) */
  waistDeg?: number;
  /** Optional 16-joint humanoid chest/spine angle override in degrees (-35..35) */
  chestDeg?: number;
  /** Optional 16-joint humanoid neck angle override in degrees (-35..35) */
  neckDeg?: number;
  /** Optional left arm rotation override in degrees (-180..180) */
  leftArmDeg?: number;
  /** Optional right arm rotation override in degrees (-180..180) */
  rightArmDeg?: number;
  /** Optional 16-joint left wrist angle override in degrees (-90..90) */
  leftWristDeg?: number;
  /** Optional 16-joint right wrist angle override in degrees (-90..90) */
  rightWristDeg?: number;
  /** Optional 16-joint left knee bend override in degrees (-120..120) */
  leftKneeDeg?: number;
  /** Optional 16-joint right knee bend override in degrees (-120..120) */
  rightKneeDeg?: number;
  /** Optional 16-joint left ankle angle override in degrees (-60..60) */
  leftAnkleDeg?: number;
  /** Optional 16-joint right ankle angle override in degrees (-60..60) */
  rightAnkleDeg?: number;
  /** Optional articulated hand pose override */
  handPose?: BlueprintHandPose;
  /** Universal skeletal rig type (auto-detected from partRole tags when omitted) */
  rigType?: BlueprintRigType;
  /** Volume-preserving squash-and-stretch & spring bounce physics */
  physics?: BlueprintPhysicsConfig;
  /** For `style: "custom"` characters: auto-attach color-matched articulated limbs & face when omitted (defaults to true) */
  autoLimbs?: boolean;
  /** Set true to allow airborne levitation/floating off the ground plane (overrides default gravity grounding) */
  floating?: boolean;
  /** Default true: locks standing/walking characters cleanly to the ground plane footY unless floating or flying */
  gravity?: boolean;
  /** Default true: keeps planted stance feet locked cleanly to footY during idle, breathing, walk, run, and crouch */
  lockFeetToGround?: boolean;
  /** Opt-in (default false): disables all auto-injected limbs/face/joint caps/shadows/heuristic re-bucketing/force-welds on `style: "custom"` rigs */
  strictCustomRig?: boolean;
  /** Opt-in (default false): suppresses outer studio ground contact shadow under this character */
  suppressShadow?: boolean;
  /** Opt-in: declares which direction authored `views.side` artwork faces (`"left"` avoids double-flipping & inverted knees/shoes) */
  authoredSideFacing?: 'left' | 'right';
  /** Set true when character is wading/submerged in water (clips lower body cleanly below animated waterline with concentric ripples) */
  inWater?: boolean;
  /** Explicit divine/superhero override allowing a character to stand directly on top of an open water surface without shore-snapping or submersion */
  walkOnWater?: boolean;
  /** Optional speech/thought/shout bubble bound directly to this character's head with automatic safe-area & collision avoidance */
  speechBubble?: string | BlueprintSpeechBubbleSpec;
  /** Explicit opt-in toggle for auto-injected `?` thinking bubble (default false unless `expression: "thinking"`) */
  showThinkingBubble?: boolean;
  /** Set true to hide the character's bottom name pill label */
  hideNamePill?: boolean;
  /** Explicit toggle for character name pill visibility (false hides pill) */
  showNamePill?: boolean;
  /** Preferred name pill placement mode */
  namePillPosition?: 'top' | 'bottom' | 'hidden' | 'speaking_only';
  /** Defaults to true: auto-frames character height cleanly within 45%–60% viewport target without head/foot clipping */
  autoFit?: boolean;
  appearance?: BlueprintCharacterAppearance;
  customShapes?: BlueprintCustomShape[];
  /** Optional multi-angle custom shape sets (`front`, `side`, `back`) swapped automatically by facing/turnDeg */
  views?: BlueprintMultiViewShapes;
  /** Optional keyframed per-partRole transforms interpolated cleanly across shot progress (0..1) */
  partKeyframes?: BlueprintPartKeyframe[];
  /** Optional stage-space rectangular/rounded-rect clip mask (supports 0..1 normalized, 0..100 %, or px) */
  clipRect?: { x: number; y: number; w: number; h: number; rx?: number };
  /** Optional 2-segment inverse kinematics (IK) hand/foot reach targets (0..1 normalized viewport coords, or local offsets) */
  ikTargets?: {
    leftHand?: { x: number; y: number };
    rightHand?: { x: number; y: number };
    leftFoot?: { x: number; y: number };
    rightFoot?: { x: number; y: number };
  };
  spriteUrl?: string;
  /** Optional sprite-sheet atlas animation config (reuses unified LRU image cache) */
  spriteSheet?: BlueprintSpriteSheetConfig;
  /** Optional Custom Character Library base sprite pack ID (e.g. "1000453462") resolved to `<id>_<pose>` PNGs first */
  baseSpriteId?: string;
  /** Alias for `baseSpriteId` pointing to a saved 4/8-pose Custom Character Library pack */
  libraryPosePackId?: string;
  /** Optional explicit pose suffix override for library sprite packs (e.g. "idle", "speaking", "pointing", "happy", "thinking", "walking", "namaste", "surprised") */
  spritePose?: string;
  /** Whether active speakers auto-swap between `<id>_<pose>` / `<id>_idle` and `<id>_speaking` during speech (default true) */
  autoTalkSwap?: boolean;
  /** Optional reference key into root `assetLibrary.characters[assetRef]` for token-efficient multi-shot reuse */
  assetRef?: string;
  /** Standard JSON-ref alias for `assetRef` (accepts plain key, `characters/<key>`, or `#/assetLibrary/characters/<key>`) */
  $ref?: string;
  /** Optional explicit lip-sync viseme timeline (`X`|`A`|`E`|`O`|`U`|`M`|`F`); defaults to RMS audio lip-sync when omitted */
  visemes?: BlueprintVisemeKeyframe[];
  /** Optional Stage 4 parent entity/prop ID for hierarchical rig attachment */
  parentId?: string;
  /** Optional Stage 4 local pivot offset relative to `parentId` anchor */
  pivotOffset?: BlueprintPivotOffset;
  /** Optional Stage 4 parent-child constraint mode (`rigid` | `hinge` | `follow`) */
  attachMode?: BlueprintRigAttachMode;
  /** Optional Stage 4 minimum allowed rotation angle in degrees */
  minDeg?: number;
  /** Optional Stage 4 maximum allowed rotation angle in degrees */
  maxDeg?: number;
  /** Optional Stage 4 grouped rig constraint descriptor */
  rigConstraint?: BlueprintRigConstraint;
}

export type BlueprintVisemeShape = 'X' | 'A' | 'E' | 'O' | 'U' | 'M' | 'F';

export interface BlueprintVisemeKeyframe {
  /** Timestamp as normalized shot progress `0..1` (or seconds `> 1` relative to shot start) */
  t: number;
  shape: BlueprintVisemeShape;
}

export type BlueprintPropType =
  | 'scroll'
  | 'book'
  | 'chart'
  | 'kundali_wheel'
  | 'diya'
  | 'lotus'
  | 'lightbulb'
  | 'trophy'
  | 'clock'
  | 'coins'
  | 'wallet'
  | 'compass'
  | 'laptop'
  | 'smartphone'
  | 'scales_justice'
  | 'megaphone'
  | 'money_bag'
  | 'heart_pulse'
  | 'star_icon'
  | 'sparkles'
  | 'car'
  | 'suv'
  | 'bike'
  | 'doorway'
  | 'house'
  | 'table'
  | 'bed'
  | 'shop_counter'
  | 'bird'
  | 'tree'
  | 'castle'
  | 'rocket'
  | 'mountain'
  | 'rock'
  | 'crown'
  | 'gift_box'
  | 'plant'
  | 'brain_diagram'
  | 'copper_lota'
  | 'hand_mudra'
  | 'sankalp_patra'
  | 'moon_phase'
  | 'digital_clock'
  | 'surya_yantra'
  | 'brand_logo'
  | 'vedic_badge'
  | 'vehicle'
  | 'chariot'
  | 'weapon'
  | 'bow'
  | 'furniture'
  | 'throne'
  | 'instrument'
  | 'custom';

export type BlueprintPropPosition =
  | 'left'
  | 'center'
  | 'right'
  | 'top_left'
  | 'top_right'
  | 'bottom_left'
  | 'bottom_right';

export interface BlueprintPropSpec {
  type: BlueprintPropType;
  /** Optional aesthetic/category theme driving parametric synthesis (e.g. "golden_rath", "katana", "sitar", "pine") */
  theme?: string;
  /** Optional primary color driving parametric synthesis & tinted accents */
  color?: string;
  /** Optional stable ID alias (for dynamic connector `fromId`/`toId` anchoring) */
  id?: string;
  /** Optional stable ID across shots (e.g. "main_chart", "birth_chart") for deterministic multi-shot state carry-forward */
  propId?: string;
  /** Optional animal/creature species (e.g. "horse", "bull", "elephant") for procedural quadruped prop rendering */
  species?: string;
  /** Optional v4.4 chariot/vehicle horse count or config (auto-expands harnessed horse quadruped props) */
  horses?: number | boolean | { count?: number; color?: string; facing?: 'left' | 'right' };
  label?: string;
  position?: BlueprintPropPosition;
  scale?: number;
  /** Optional JSON-first X center coordinate (0..1 normalized canvas width, or >1 pixels) */
  x?: number;
  /** Optional JSON-first Y center coordinate (0..1 normalized canvas height, or >1 pixels) */
  y?: number;
  /** Optional JSON-first explicit target width (0..1 normalized canvas width, or >1 pixels) */
  width?: number;
  /** Optional JSON-first explicit target height (0..1 normalized canvas height, or >1 pixels) */
  height?: number;
  /** Optional keyframe start X (0..1 normalized width, or >1 px) for smooth travel across the shot */
  fromX?: number;
  /** Optional keyframe start Y (0..1 normalized height, or >1 px) for smooth travel across the shot */
  fromY?: number;
  /** Optional keyframe end X (0..1 normalized width, or >1 px) for smooth travel across the shot */
  toX?: number;
  /** Optional keyframe end Y (0..1 normalized height, or >1 px) for smooth travel across the shot */
  toY?: number;
  /** Optional prop rotation in degrees around its center */
  rotationDeg?: number;
  /** Optional horizontal facing for multi-view props (`front`, `left`, `right`, `back`) */
  facing?: 'front' | 'left' | 'right' | 'back';
  /** Optional horizontal yaw/turn angle in degrees (-180..360) for multi-view prop switching */
  turnDeg?: number;
  /** Alias for `turnDeg` — horizontal yaw angle in degrees (-180..360) */
  turnYaw?: number;
  /** Optional vertical 2.5D pitch tilt in degrees (-45..45) */
  turnPitch?: number;
  /** Optional nested motion path (`{ fromX, toX, fromY, toY, easing?, points? }`) interpolated smoothly across shot progress 0..1 */
  motionPath?: {
    fromX?: number;
    toX?: number;
    fromY?: number;
    toY?: number;
    easing?: BlueprintMotionEasing;
    points?: Array<{ x: number; y: number; t?: number }>;
  };
  /** Optional easing curve for [fromX,fromY] -> [toX,toY] keyframe travel */
  travelEasing?: BlueprintMotionEasing;
  /** Optional universal per-prop keyframes (0..1 shot progress) */
  keyframes?: BlueprintEntityKeyframe[];
  /** Optional narration word/phrase that triggers this prop to fade in smoothly over 0.25s */
  atWord?: string;
  layer?: BlueprintPropLayer;
  /** Optional fine-grained numeric Z-order (-100..200) for deterministic interleaving with characters & other props */
  zIndex?: number;
  /** Optional character/prop ID string OR structured body/hand socket attachment */
  attachTo?: string | BlueprintPropSocketAttach;
  /** Optional explicit grip/handle anchor point in prop local coordinate space (`{ x, y }` or `[x, y]`) */
  gripAnchor?: { x: number; y: number } | [number, number];
  /** Optional launch/throw/flight trajectory animation */
  trajectory?: BlueprintPropTrajectory;
  /** Optional speech/callout bubble bound directly to this prop with automatic safe-area & collision avoidance */
  speechBubble?: string | BlueprintSpeechBubbleSpec;
  openDoor?: boolean;
  accentColor?: string;
  secondaryColor?: string;
  /** Generic highlighted indices/cells/houses/bars (1-based for kundali_wheel houses, 0-based or 1-based for charts) */
  highlights?: number[];
  /** Language-agnostic markers/annotations rendered on active prop elements (e.g. ["Q4", "+42%"] or ["गुरु"]) */
  markers?: string[];
  /** Optional explicit house-to-planets map for kundali_wheel (e.g. { "10": ["सूर्य", "बुध"] }) so conjunctions never split */
  houseMarkers?: Record<string, string[]>;
  /** Optional numeric values for data props like charts or progress displays */
  values?: number[];
  /** Optional pseudo-3D extrusion depth multiplier (0.2..2.5, default 1.0) in volumetric_25d mode */
  extrudeDepth?: number;
  /** Volume-preserving squash-and-stretch & spring bounce physics */
  physics?: BlueprintPhysicsConfig;
  /** Set true to intentionally levitate/fly this prop in mid-air (e.g., flying mountain, chariot, balloon) */
  floating?: boolean;
  /** Default true for heavy/world props: locks bottom base cleanly onto footY ground plane with flush shadow */
  gravity?: boolean;
  /** When true, aligns prop bottom-most artwork edge onto footY; when false or omitted, leaves authored Y unclamped */
  lockFeetToGround?: boolean;
  /** Vertical anchor mode: `'center'` (default) or `'bottom'` (positions prop bottom edge at `prop.y` when `lockFeetToGround !== true`) */
  anchor?: 'center' | 'bottom';
  /** Optional independent horizontal/vertical scale multipliers */
  scaleX?: number;
  scaleY?: number;
  /** Set true to carry recurring data prop state forward; set false to explicitly reset state on this shot */
  carryState?: boolean;
  customShapes?: BlueprintCustomShape[];
  /** Optional prop sprite image URL (`#/assetLibrary/media/<key>`, `data:image/*`, `https://`, `blob:`, `idb://`) */
  spriteUrl?: string;
  /** Optional prop sprite-sheet atlas animation config */
  spriteSheet?: BlueprintSpriteSheetConfig;
  /** Optional multi-angle custom shapes (`front`, `side`, `back`) switched automatically by `facing` / `turnDeg` */
  views?: BlueprintMultiViewShapes;
  /** Optional per-partRole keyframe overrides (`t`: 0..1) applied to matching customShapes */
  partKeyframes?: BlueprintPartKeyframe[];
  /** Optional reference key into root `assetLibrary.props[assetRef]` for token-efficient multi-shot reuse */
  assetRef?: string;
  /** Standard JSON-ref alias for `assetRef` (accepts plain key, `props/<key>`, or `#/assetLibrary/props/<key>`) */
  $ref?: string;
  /** Optional Stage 4 parent prop/character ID for hierarchical rig attachment */
  parentId?: string;
  /** Optional Stage 4 local pivot offset relative to `parentId` anchor */
  pivotOffset?: BlueprintPivotOffset;
  /** Optional Stage 4 parent-child constraint mode (`rigid` | `hinge` | `follow`) */
  attachMode?: BlueprintRigAttachMode;
  /** Optional Stage 4 minimum allowed rotation angle in degrees */
  minDeg?: number;
  /** Optional Stage 4 maximum allowed rotation angle in degrees */
  maxDeg?: number;
  /** Optional Stage 4 grouped rig constraint descriptor */
  rigConstraint?: BlueprintRigConstraint;
  /** Optional Stage 4 surface material preset config */
  material?: {
    enabled?: boolean;
    preset?: 'matte' | 'gloss' | 'metallic' | 'cosmic_glass' | 'velvet';
    baseColor?: string;
    intensity?: number;
  };
  /** Optional Stage 4 avian/wing locomotion config */
  avianLocomotion?: {
    enabled?: boolean;
    mode?: 'hover' | 'flap' | 'glide' | 'takeoff';
    flapFreqHz?: number;
    flapSpeed?: number;
    flapAmplitudeDeg?: number;
    amplitude?: number;
    sweepDeg?: number;
    bankDeg?: number;
    bobAmpPx?: number;
    featherTipLagRad?: number;
    phaseOffsetRad?: number;
    minWingDeg?: number;
    maxWingDeg?: number;
  };
  /** Optional Stage 4 quadruped locomotion config */
  quadrupedLocomotion?: {
    enabled?: boolean;
    gait?: 'idle' | 'walk' | 'trot' | 'gallop';
    speedHz?: number;
    speed?: number;
    strideDeg?: number;
    maxKneeBendDeg?: number;
    maxAnkleBendDeg?: number;
    groundY?: number;
    liftHeight?: number;
    spinePitchAmpDeg?: number;
    phaseOffsetRad?: number;
    phaseOffset?: number;
  };
  /** Optional Stage 4 plant/tree/leaf wind motion config */
  plantWind?: {
    enabled?: boolean;
    mode?: 'calm' | 'breeze' | 'gust';
    strength?: number;
    swaySpeed?: number;
    phaseOffset?: number;
    growthReveal?: boolean;
    growthProgress?: number;
    heightRatio?: number;
  };
  /** Optional Stage 4 vehicle mechanical rig config */
  vehicleRig?: {
    enabled?: boolean;
    wheelRadius?: number;
    speed?: number;
    wheelSpeed?: number;
    suspensionAmp?: number;
    suspensionFreqHz?: number;
    doorOpenT?: number;
    maxDoorDeg?: number;
    phaseOffset?: number;
  };
}

export type BlueprintShotSfxCue =
  | 'temple_bell'
  | 'thunder'
  | 'whoosh'
  | 'sword'
  | 'wind'
  | 'sparkle'
  | 'footsteps'
  | 'bell'
  | 'chime'
  | 'pop'
  | 'none';

export type BlueprintCaptionAlign = 'left' | 'center' | 'right';

export type BlueprintCaptionVariant =
  | 'glass_cinema'
  | 'neon_pill'
  | 'clean_subtitle'
  | 'comic_bubble'
  | 'minimal_bar'
  | 'none'
  | 'pill'
  | 'box'
  | 'subtitle'
  | 'minimal'
  | 'outline'
  | 'karaoke_bar';

export type CanonicalBlueprintCaptionVariant =
  | 'glass_cinema'
  | 'neon_pill'
  | 'clean_subtitle'
  | 'comic_bubble'
  | 'minimal_bar'
  | 'none';

export function normalizeBlueprintCaptionVariant(
  raw: unknown,
): CanonicalBlueprintCaptionVariant | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  switch (norm) {
    case 'glass_cinema':
    case 'neon_pill':
    case 'clean_subtitle':
    case 'comic_bubble':
    case 'minimal_bar':
    case 'none':
      return norm;
    case 'pill':
    case 'karaoke_bar':
      return 'neon_pill';
    case 'box':
      return 'glass_cinema';
    case 'subtitle':
      return 'clean_subtitle';
    case 'minimal':
      return 'minimal_bar';
    case 'outline':
      return 'none';
    default:
      return undefined;
  }
}

export type BlueprintDepthPreset =
  | 'flat_2d'
  | 'subtle_parallax'
  | 'cinema_25d'
  | 'deep_diorama'
  | 'isometric_stage';

export type BlueprintMotionEasing =
  | 'linear'
  | 'ease_in'
  | 'ease_out'
  | 'ease_in_out'
  | 'bounce'
  | 'ease_out_cubic'
  | 'ease_in_out_cubic'
  | 'ease_out_back'
  | 'spring_soft'
  | 'snappy_expo';

export interface BlueprintCustomLayerMotion {
  driftX?: number;
  driftY?: number;
  bobAmp?: number;
  bobFreq?: number;
  scaleFrom?: number;
  scaleTo?: number;
  rotateSpeed?: number;
  easing?: BlueprintMotionEasing;
}

export interface BlueprintCustomLayerSpec {
  id?: string;
  kind: 'shapes' | 'gradient' | 'glow_orb' | 'text_callout' | 'image';
  /** Arbitrary depth plane: < 0 renders behind stage/characters, 0..49 renders mid-stage, >= 50 renders foreground overlay (strictly beneath HUD captions) */
  zDepth: number;
  /** Depth parallax multiplier relative to camera motion (0 = pinned, 0.3 = distant, 1.0 = stage, 1.6 = near foreground) */
  parallaxFactor?: number;
  /** Alias for `parallaxFactor` matching `backgroundShapes[].parallaxSpeed` for intuitive 2.5D depth parallax */
  parallaxSpeed?: number;
  /** Normalized anchor coordinates (0..1) */
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  blendMode?: BlueprintBlendMode;
  colors?: string[];
  text?: string;
  textColor?: string;
  /** Optional explicit text outline stroke color for `text_callout` layers */
  strokeColor?: string;
  /** Optional text outline stroke width in px for `text_callout` layers */
  strokeWidth?: number;
  /** Optional auto-contrast crisp text outline (`true` or explicit CSS color string) */
  textOutline?: boolean | string;
  bgColor?: string;
  borderColor?: string;
  paddingNorm?: number;
  fontWeight?: 'normal' | 'bold' | 'extrabold';
  /** When true (default for foreground text_callout/shapes), automatically clamps inside Top/Bottom HUD safe zones */
  safeZone?: boolean;
  /** Optional character/prop ID or name to anchor this layer (e.g. text_callout/badge) directly to a moving subject */
  attachTo?: string;
  /** Optional normalized horizontal offset (-0.5..0.5) relative to the `attachTo` anchor */
  offsetX?: number;
  /** Optional normalized vertical offset (-0.5..0.5) relative to the `attachTo` anchor */
  offsetY?: number;
  fontSizeNorm?: number;
  imageUrl?: string;
  shapes?: BlueprintCustomShape[];
  motion?: BlueprintCustomLayerMotion;
}

export interface BlueprintAssetLibraryBackground {
  background?: BlueprintBackgroundId;
  canvasBaseColor?: string;
  canvasGradient?: BlueprintShapeGradient | string;
  skyTop?: string;
  skyBottom?: string;
  horizonColor?: string;
  groundColor?: string;
  sunPosition?: 'left' | 'center' | 'right' | 'top_left' | 'top_right' | { x: number; y: number } | string;
  terrainStyle?: 'mountains' | 'hills' | 'city' | 'forest' | 'desert' | 'ocean' | 'palace' | 'temple' | 'abstract' | string;
  customScenePrompt?: string;
  backgroundShapes?: BlueprintCustomShape[];
  layers?: BlueprintCustomLayerSpec[];
}

export type BlueprintPropSocketName =
  | 'rightHandSocket'
  | 'leftHandSocket'
  | 'headSocket'
  | 'backSocket'
  | 'chestSocket';

export interface BlueprintPropSocketAttach {
  characterId: string;
  socket: BlueprintPropSocketName;
  offsetX?: number;
  offsetY?: number;
  rotateWithLimb?: boolean;
}

export interface BlueprintPropTrajectory {
  kind?: 'arc' | 'linear' | 'homing';
  /** Alias for `kind` */
  type?: 'arc' | 'linear' | 'homing';
  /** Optional launch origin override (0..1 normalized or 0..100%) */
  from?: { x: number; y: number };
  /** Destination point (0..1 normalized or 0..100%) */
  to?: { x: number; y: number };
  /** Optional flat destination X alias (0..1 normalized canvas width, or 0..100%) */
  toX?: number;
  /** Optional flat destination Y alias (0..1 normalized canvas height, or 0..100%) */
  toY?: number;
  /** Optional characterId to home toward dynamically */
  targetCharacterId?: string;
  /** Normalized shot progress (0..1) when launch begins */
  startT?: number;
  /** Normalized shot progress (0..1) when prop reaches destination */
  endT?: number;
  /** Optional parabolic apex height in normalized viewport height (0..0.6) */
  arcHeight?: number;
  /** Optional continuous rotation speed in degrees/sec while airborne */
  spinDegPerSec?: number;
  /** Motion easing curve for the trajectory */
  easing?: BlueprintMotionEasing;
}

export interface BlueprintDialogueTurn {
  speakerId?: string;
  speakerCharacterId?: string;
  text: string;
  speaker?: 'male' | 'female';
  voiceProfile?: BlueprintVoiceProfile;
  voicePitch?: number;
  voiceRate?: number;
  emotion?: BlueprintFacialExpression;
  pauseAfterSec?: number;
  startSec?: number;
  endSec?: number;
  startNorm?: number;
  endNorm?: number;
  durationSec?: number;
}

export interface BlueprintCameraKeyframe {
  /** Normalized shot progress (0..1) */
  t?: number;
  /** Alias for `t` (0..1 normalized, or 0..100% auto-normalized) */
  timePct?: number;
  /** Focus X center in 0..100% (50 = centered) */
  x?: number;
  /** Focus Y center in 0..100% (50 = centered) */
  y?: number;
  /** Camera zoom factor (0.6..3.5) */
  zoom?: number;
  /** Optional Dutch tilt / roll rotation in degrees (-25..25) */
  rotationDeg?: number;
  /** Optional camera roll angle in degrees (-25..25) */
  rollDeg?: number;
  /** Optional 2.5D camera vertical pitch angle in degrees (-45..60) */
  pitchDeg?: number;
  /** Optional 2.5D camera horizontal orbit angle in degrees (-360..360) */
  orbitDeg?: number;
  /** Optional orbital sweep start angle in degrees (-360..360) */
  fromOrbitDeg?: number;
  /** Optional orbital sweep end angle in degrees (-360..360) */
  toOrbitDeg?: number;
  /** Optional orbit/focus target X coordinate (0..100% or 0..1, default 50) */
  targetX?: number;
  /** Alias for `targetX` */
  orbitTargetX?: number;
  /** Optional orbit/focus target Y coordinate (0..100% or 0..1, default 65) */
  targetY?: number;
  /** Alias for `targetY` */
  orbitTargetY?: number;
  /** Optional 2.5D camera vertical tilt angle in degrees (-30..30) */
  tiltDeg?: number;
  /** Optional explicit coordinate mode for x/y/targetX/targetY ('percent': 0..100, 'normalized': 0..1). Omitted keeps legacy auto-heuristic. */
  coordMode?: 'percent' | 'normalized';
  /** Optional animated rack-focus vertical focal plane (0..1, alias for `focalY`) */
  focusY?: number;
  /** Optional animated rack-focus vertical focal plane (0..1) */
  focalY?: number;
  /** Optional animated rack-focus blur strength in px (capped 0..6) */
  blurAmount?: number;
  /** Optional parameterized cubic-bezier easing `[x1, y1, x2, y2]` */
  cubicBezier?: [number, number, number, number];
  /** Optional deterministic spring easing `{ stiffness, damping, mass }` */
  spring?: { stiffness?: number; damping?: number; mass?: number };
  easing?: BlueprintMotionEasing;
}

export interface BlueprintShotCameraConfig {
  cameraAngle?: BlueprintCameraAngle;
  angle?: BlueprintCameraAngle;
  cameraMove?: string;
  move?: string;
  cameraZoom?: number;
  zoom?: number;
  focusTarget?: BlueprintFocusTarget;
  pitchDeg?: number;
  tiltDeg?: number;
  rollDeg?: number;
  rotationDeg?: number;
  orbitDeg?: number;
  fromOrbitDeg?: number;
  toOrbitDeg?: number;
  targetX?: number;
  orbitTargetX?: number;
  targetY?: number;
  orbitTargetY?: number;
  /** Optional deterministic camera smoothing/damping factor (0..1; 0/omitted = exact legacy behavior) */
  smoothing?: number;
  /** Optional deterministic speaker auto-focus damping factor (0..1; 0/omitted = exact legacy behavior) */
  autoFocusDamping?: number;
  /** Optional smooth opening camera carry blend from the previous shot's end frame (default false) */
  carryFromPrevShot?: boolean;
  /** Optional explicit coordinate mode for keyframe/target coordinates ('percent': 0..100, 'normalized': 0..1) */
  coordMode?: 'percent' | 'normalized';
  /** Optional organic handheld breathing sway (`amp: 0..24`, `freq: 0.05..3.0`), separate from impact `shake` */
  handheld?: { amp?: number; freq?: number };
  /** Optional base rack-focus vertical focal plane (0..1) */
  focusY?: number;
  /** Optional base rack-focus vertical focal plane (0..1) */
  focalY?: number;
  /** Optional base rack-focus blur strength in px (capped 0..6) */
  blurAmount?: number;
  /** Optional lens depth-of-field (`focalY`/`blurAmount` or `focusZ`/`blurPx`) */
  depthOfField?: boolean | { focusZ?: number; blurPx?: number; focalY?: number; blurAmount?: number };
  easing?: BlueprintMotionEasing;
  keyframes?: BlueprintCameraKeyframe[];
  cameraKeyframes?: BlueprintCameraKeyframe[];
}

export interface BlueprintAssetLibrary {
  backgrounds?: Record<string, BlueprintAssetLibraryBackground>;
  characters?: Record<string, Partial<BlueprintCharacterSpec>>;
  props?: Record<string, Partial<BlueprintPropSpec>>;
  /** Optional inline SVG strings, small data URIs (<= 256 KB), or HTTPS URLs referenced by `image` shapes */
  media?: Record<string, string | { dataUri?: string; svg?: string; url?: string }>;
  /** Optional Google Font declarations loaded automatically on demand */
  fonts?: Record<string, string | { family: string; url?: string }>;
  /** Optional reusable WebGL3D model/rig templates referenced by `webgl3d.meshes[].assetRef` */
  models3d?: Record<string, { materials?: unknown[]; meshes?: unknown[]; defaultAction?: string; actions?: Record<string, unknown> }>;
}

export interface BlueprintShotCustomOverride {
  cameraMatrix?: {
    scaleFrom?: number;
    scaleTo?: number;
    panXFrom?: number;
    panXTo?: number;
    panYFrom?: number;
    panYTo?: number;
    rotateDegFrom?: number;
    rotateDegTo?: number;
    pivotXNorm?: number;
    pivotYNorm?: number;
  };
  footYNorm?: number;
  colorGrade?: {
    warmth?: number;
    vignetteOpacity?: number;
    tintHex?: string;
    tintOpacity?: number;
  };
  safeZoneOverride?: {
    captionYNorm?: number;
    maxCaptionWidthNorm?: number;
    minFontPx?: number;
    autoShrink?: boolean;
  };
  customPropsData?: Record<string, unknown>;
}

export interface BlueprintWordTimingEntry {
  word?: string;
  text?: string;
  startNorm?: number;
  endNorm?: number;
  startSec?: number;
  endSec?: number;
  t?: number;
}

export interface BlueprintHudBadgePositionConfig {
  show?: boolean;
  x?: number;
  y?: number;
}

export type BlueprintLightType = 'radial' | 'cone' | 'directional';
export type BlueprintLightLayer = 'behind_all' | 'behind_target' | 'overlay';
export type BlueprintLightBlendMode = 'screen' | 'soft-light' | 'lighter';

export interface BlueprintLightKeyframe {
  /** Normalized shot progress 0..1 */
  t: number;
  x?: number;
  y?: number;
  offsetX?: number;
  offsetY?: number;
  angleDeg?: number;
  spreadDeg?: number;
  radius?: number;
  opacity?: number;
  /** Strictly 6-digit #RRGGBB */
  color?: string;
  easing?: BlueprintMotionEasing;
}

export interface BlueprintLightMotionSpec {
  type: 'pulse' | 'flicker' | 'sweep' | 'drift';
  amp?: number;
  speedHz?: number;
  phase?: number;
}

export interface BlueprintShotLightSpec {
  id?: string;
  enabled?: boolean;
  type: BlueprintLightType;
  /** Strictly 6-digit #RRGGBB (default '#FFD88A') */
  color?: string;
  /** Peak opacity 0..1 (clamped <= 0.85) */
  opacity?: number;
  /** Normalized 0..1 or 0..100 stage position when unattached */
  x?: number;
  y?: number;
  /** Optional target characterId, prop id/type, or backgroundShape id */
  attachTo?: string;
  /** Optional offset in % of frame width/height (-100..100) */
  offsetX?: number;
  offsetY?: number;
  /** Radius in % of max(width, height) for radial/cone */
  radius?: number;
  /** Beam/wash angle in degrees (0=right, 90=down, 180=left, 270=up) */
  angleDeg?: number;
  /** Full cone spread angle in degrees (5..140, default 42) */
  spreadDeg?: number;
  layer?: BlueprintLightLayer;
  blendMode?: BlueprintLightBlendMode;
  keyframes?: BlueprintLightKeyframe[];
  motion?: BlueprintLightMotionSpec;
}

export interface BlueprintShotSpec {
  /** Optional explicit shot identifier used for declarative `relativeTiming` anchors (e.g. `shot_1`, `shot_2`). */
  shotId?: string;
  narration: string;
  /** Optional per-word audio timing entries used by `atWord` element triggers (falls back to word-index proportion) */
  wordTimestamps?: BlueprintWordTimingEntry[];
  durationSec?: number;
  /** Optional opt-in flag allowing TTS narration to stretch past authored durationSec (default: false) */
  autoExtendDuration?: boolean;
  sceneType?: BlueprintSceneType;
  background?: BlueprintBackgroundId;
  /** Optional pure canvas backdrop color for `background: "blank_canvas"` (e.g. `#FFFFFF`, `#FAF7F0`, `#0F172A`) */
  canvasBaseColor?: string;
  /** Optional pure canvas backdrop gradient for `background: "blank_canvas"` (object or CSS gradient string) */
  canvasGradient?: BlueprintShapeGradient | string;
  /** Optional atmospheric background synthesis fields (used automatically when custom shapes/layers are omitted) */
  skyTop?: string;
  skyBottom?: string;
  horizonColor?: string;
  groundColor?: string;
  sunPosition?: 'left' | 'center' | 'right' | 'top_left' | 'top_right' | { x: number; y: number } | string;
  terrainStyle?: 'mountains' | 'hills' | 'city' | 'forest' | 'desert' | 'ocean' | 'palace' | 'temple' | 'abstract' | string;
  /** Optional reference key into root `assetLibrary.backgrounds[backgroundAssetRef]` for multi-shot reuse */
  backgroundAssetRef?: string;
  /** Alias for `backgroundAssetRef` */
  backgroundRef?: string;
  /** Standard JSON-ref alias for `backgroundAssetRef` (accepts plain key, `backgrounds/<key>`, or `#/assetLibrary/backgrounds/<key>`) */
  $ref?: string;
  customScenePrompt?: string;
  backgroundShapes?: BlueprintCustomShape[];
  characters?: BlueprintCharacterSpec[];
  props?: BlueprintPropSpec[];
  /** Optional unified 2.5D camera preset string or object config (`cameraAngle`, `pitchDeg`, `rollDeg`, `orbitDeg`, `keyframes`, etc.) */
  camera?: string | BlueprintShotCameraConfig;
  cameraMove?: string;
  cameraAngle?: BlueprintCameraAngle;
  cameraZoom?: number;
  /** Optional multi-point camera choreography keyframes interpolated smoothly across 0..1 shot progress */
  cameraKeyframes?: BlueprintCameraKeyframe[];
  /** Optional 2.5D camera vertical pitch angle in degrees (-45..60; positive = bird's eye/high, negative = low hero) */
  pitchDeg?: number;
  /** Optional 2.5D camera Dutch tilt / roll angle in degrees (-25..25) */
  rollDeg?: number;
  /** Optional 2.5D horizontal camera orbit angle in degrees (-360..360) */
  orbitDeg?: number;
  /** Optional orbital sweep start angle in degrees (-360..360) */
  fromOrbitDeg?: number;
  /** Optional orbital sweep end angle in degrees (-360..360) */
  toOrbitDeg?: number;
  /** Optional camera orbit/focus target X coordinate (0..100% or 0..1, default 50) */
  targetX?: number;
  /** Alias for `targetX` */
  orbitTargetX?: number;
  /** Optional camera orbit/focus target Y coordinate (0..100% or 0..1, default 65) */
  targetY?: number;
  /** Alias for `targetY` */
  orbitTargetY?: number;
  /** Optional 2.5D vertical camera tilt angle in degrees (-30..30) */
  tiltDeg?: number;
  /** Optional depth-of-field optical focus plane (`true` or `{ focusZ?: number; blurPx?: number; focalY?: number; blurAmount?: number }`) */
  depthOfField?: boolean | { focusZ?: number; blurPx?: number; focalY?: number; blurAmount?: number };
  /** Optional organic handheld breathing sway (`amp: 0..24`, `freq: 0.05..3.0`), separate from impact `shake` */
  handheld?: { amp?: number; freq?: number };
  /** Optional directional camera motion blur strength (`0..1` or `boolean`) */
  motionBlur?: boolean | number;
  /** Optional deterministic camera smoothing/damping factor (0..1; 0/omitted = exact legacy behavior) */
  cameraSmoothing?: number;
  /** Optional deterministic speaker auto-focus damping factor (0..1; 0/omitted = exact legacy behavior) */
  autoFocusDamping?: number;
  /** Optional smooth opening camera carry blend from the previous shot's end frame (default false) */
  carryFromPrevShot?: boolean;
  /** Optional explicit coordinate mode for camera keyframe/target coordinates ('percent': 0..100, 'normalized': 0..1) */
  cameraCoordMode?: 'percent' | 'normalized';
  focusTarget?: BlueprintFocusTarget;
  lightingMood?: BlueprintLightingMood;
  /** Optional directional light angle in degrees (0..360; 0=right, 90=bottom, 180=left, 270=top; default ~315 top-left) or cardinal string */
  lightDirection?: number | string;
  /** Explicit numeric directional light angle in degrees (0..360) for rim-light and ground cast-shadow skew */
  lightDirectionDeg?: number;
  /** Optional rendering engine mode: '2d' (default classic flat/illustrated) or 'volumetric_25d' (procedural 3D-look shading, rim light & pseudo-3D extrusion) */
  renderMode?: BlueprintRenderMode;
  /** Optional additive dynamic lights array (when omitted, baseline lightDirectionDeg + canvasGradient behavior is untouched) */
  lights?: BlueprintShotLightSpec[];
  /** Optional split-screen composition layout with panel clipping and dividers */
  splitScreen?: {
    layout: 'vertical' | 'horizontal' | 'grid';
    dividerColor?: string;
    dividerWidth?: number;
    panels?: Array<{
      id?: string;
      title?: string;
      background?: BlueprintBackgroundId;
      backgroundAssetRef?: string;
      backgroundRef?: string;
      $ref?: string;
      canvasBaseColor?: string;
      canvasGradient?: BlueprintShapeGradient | string;
      backgroundShapes?: BlueprintCustomShape[];
      layers?: BlueprintCustomLayerSpec[];
      characters?: BlueprintCharacterSpec[];
      props?: BlueprintPropSpec[];
      cameraZoom?: number;
    }>;
  };
  /** Optional per-shot volumetric lighting override (inherits root blueprint lighting.volumetricLayers when omitted) */
  lighting?: {
    volumetricLayers?: number;
    glowIntensity?: number;
    lightDirection?: number | string;
    lightDirectionDeg?: number;
    /** 6-digit hex key light tint (#RRGGBB) — paired with keyIntensity opacity */
    keyColor?: string;
    keyIntensity?: number;
    /** 6-digit hex hero rim light tint (#RRGGBB) — paired with rimIntensity opacity */
    rimColor?: string;
    rimIntensity?: number;
    /** Clipped 2-tone cel shadow terminator opacity (0..0.35) */
    twoToneOpacity?: number;
    /** Mobile safety cap: apply full rim + 2-tone pass only to hero/speaker characters (max 2) */
    heroOnlyRim?: boolean;
    /** Opt-in: protects deep dark shadows & crisp water/silhouettes against over-brightening atmospheric haze */
    contrastPreserve?: boolean;
    /** Optional hard cap (0..0.45) for studio atmospheric depth haze alpha */
    maxHazeAlpha?: number;
    /** Opt-in: skips the additive screen-blended radial horizon wash inside depth haze */
    disableScreenHaze?: boolean;
    /** Opt-in: preserves red -> orange -> yellow flame core separation by clamping stacked flame halos */
    preserveFlameCores?: boolean;
    /** Optional hard cap (0..1) on per-primitive ambient/spark/flame glow alpha */
    maxGlowAlpha?: number;
    /** Opt-in: keeps wave crests, strokes, and dark shadows crisp without extra DoF/rim blur */
    crispEdges?: boolean;
  };
  ambientEffect?: BlueprintAmbientEffect;
  /** Studio directional rim-light intensity override (0..1.5, defaults ~0.65) */
  rimLightIntensity?: number;
  /** Ground contact shadow opacity multiplier (0..1.5, defaults ~0.72) */
  shadowOpacity?: number;
  /** Atmospheric inter-plane depth haze opacity (0..0.45, defaults from depthPreset) */
  depthHaze?: number;
  /** Primitive 3: Deterministic custom-shape particle emitters */
  particleEmitters?: BlueprintParticleEmitterSpec[];
  transition?: BlueprintTransitionType;
  /** Fast built-in 2.5D depth & parallax preset */
  depthPreset?: BlueprintDepthPreset;
  /** Built-in camera & motion easing formula */
  easing?: BlueprintMotionEasing;
  /** Enforces Devanagari & 1080x1920 safe-zone auto-shrink on captions (defaults true) */
  captionAutoShrink?: boolean;
  /** Optional extra hold beat in seconds (0..4.0) after spoken audio completes before cutting to the next shot */
  holdEndSec?: number;
  /** Set true to hide all chrome HUD overlays (Top Brand Pill, Shot Badge, Title, Lower-Third, Footer CTA, Progress Bar, Ticker) on this shot */
  hideHud?: boolean;
  /** Set true to hide only the top floating shot title / opening cover title on this shot */
  hideTitle?: boolean;
  /** Direct JSON visibility & placement override for top Brand Badge (`show` defaults true, `x: 50` center) */
  brandBadge?: BlueprintHudBadgePositionConfig;
  /** Direct JSON visibility & placement override for footer Handle / CTA pill */
  footerHandleConfig?: BlueprintHudBadgePositionConfig;
  /** Optional normalized horizontal center (0.08..0.92) for the caption bar on this shot */
  captionX?: number;
  /** Optional normalized vertical center (0.10..0.94) for the caption bar on this shot */
  captionY?: number;
  /** Optional normalized maximum width (0.30..0.96) for the caption box on this shot */
  captionWidth?: number;
  /** Optional text alignment inside the caption box */
  captionAlign?: BlueprintCaptionAlign;
  /** Optional visual caption style variant for this shot */
  captionVariant?: BlueprintCaptionVariant;
  /** Optional custom caption background color (`#RRGGBB`, `rgba(...)`, or `'none'`/`'transparent'`) */
  captionBgColor?: string;
  /** Optional custom caption base text color (`#RRGGBB` or `rgba(...)`) */
  captionTextColor?: string;
  /** Optional custom active karaoke word highlight color (`#RRGGBB` or `rgba(...)`) */
  captionHighlightColor?: string;
  /** Optional custom caption border color (`#RRGGBB`, `rgba(...)`, or `'none'`) */
  captionBorderColor?: string;
  /** Optional custom caption corner radius in px (0..48) */
  captionBorderRadius?: number;
  /** Optional custom caption font size (0.6..1.8 scale multiplier, or 14..72 explicit px) */
  captionFontSize?: number;
  /** Optional explicit text stroke outline color for captions */
  captionStrokeColor?: string;
  /** Optional explicit text stroke outline width in px for captions */
  captionStrokeWidth?: number;
  /** Optional crisp text outline toggle for captions & scene overlays (auto-contrast fallback when true) */
  textOutline?: boolean;
  /** Set true to completely hide the bottom karaoke caption on this shot */
  hideCaption?: boolean;
  /** Arbitrary depth-sorted custom layers rendered seamlessly alongside the 2.5D stage */
  layers?: BlueprintCustomLayerSpec[];
  /** Unrestricted per-shot creative override escape hatch (camera matrix, color grade, footY, safe-zone tuning) */
  customOverride?: BlueprintShotCustomOverride;
  /** Optional per-shot typography & card surface overrides for custom / faceless / card scenes */
  cardStyle?: {
    bgColor?: string;
    opacity?: number;
    borderColor?: string;
    borderWidth?: number;
    borderRadius?: number;
    accentColor?: string;
    textColor?: string;
    fontSize?: number;
    fontWeight?: 'normal' | 'bold' | 'extrabold' | number;
    fontFamily?: string;
  };
  /** Optional per-shot accent color override */
  accentColor?: string;
  /** Optional per-shot typography family override */
  fontFamily?: string;
  /** Optional per-shot typography weight override */
  fontWeight?: 'normal' | 'bold' | 'extrabold' | number;
  captionText?: string;
  title?: string;
  badge?: string;
  visual?: string;
  speaker?: 'male' | 'female';
  /** Optional spoken character line kept distinct from narrator `narration` in v4.4 blueprints */
  dialogue?: string;
  /** Optional lip-sync mode for active speaker (`rms_auto` default when `visemes[]` is omitted) */
  lipSync?: 'rms_auto' | 'visemes';
  /** Optional explicit shot-level lip-sync viseme timeline for the active speaker (`X`|`A`|`E`|`O`|`U`|`M`|`F`) */
  visemes?: BlueprintVisemeKeyframe[];
  /** Optional high-level shot emotion keyword (`calm` | `fierce` | `determined` | `sorrow` | `joyful`) */
  emotion?: string;
  /** Optional shot/blueprint BGM mood hint (`epic_war` | `serene_flute` | `tense_mystery` | `triumphant`) */
  audioMood?: string;
  /** Optional chariot/scene horse harness count or config */
  horses?: number | boolean | { count?: number; color?: string; facing?: 'left' | 'right' };
  /** Optional background crowd count or config auto-expanded with depth layering */
  crowd?: number | boolean | { count?: number; style?: string; role?: string; primaryColor?: string; accentColor?: string; facing?: 'left' | 'right' | 'front' };
  /** Optional explicit speaker gender override for TTS voice selection & pitch auto-inference */
  speakerGender?: 'male' | 'female';
  /** Optional per-shot vocal pitch override (0.65..1.45) */
  voicePitch?: number;
  /** Optional per-shot speaking rate override (0.80..1.25) */
  voiceRate?: number;
  /** Optional stable characterId of the exact speaking character in this shot for session-wide voice & lip-sync lock */
  speakerCharacterId?: string;
  /** Optional multi-speaker dialogue turns within this single shot (auto-switches TTS voice, lip-sync & bubble per turn) */
  dialogueTurns?: BlueprintDialogueTurn[];
  /** Smoothly auto-focus & subtly zoom (~1.05x-1.12x) toward active speaker (default true; set false to opt out) */
  autoFocusSpeaker?: boolean;
  /** Explicit shot-level opt-in toggle for auto-injected `?` thinking bubbles (default false unless `expression: "thinking"`) */
  autoThinkingBubble?: boolean;
  isNarrator?: boolean;
  styleOverrideId?: string;
  /** Offline procedural sound effect preset mixed into preview & MP4 export with auto-ducking */
  sfx?: BlueprintShotSfxCue;
  /** Optional SFX volume level (0.0..1.0, default 0.35) */
  sfxVolume?: number;
  /** Backward-compatible alias for `sfx` */
  sfxCue?: BlueprintShotSfxCue;
  items?: string[];
  leftLabel?: string;
  leftText?: string;
  rightLabel?: string;
  rightText?: string;
  highlightCallout?: string;
  houses?: number[];
  engineLayer?: BlueprintEngineLayer;
  webgl3d?: BlueprintAddonWebgl3dConfig;
  scene3d?: BlueprintAddonWebgl3dConfig;
  layerOrder?: string;
  depthMode?: string;
}

export interface ShotCustomAnimationSpec {
  bgTop?: string;
  bgBottom?: string;
  accent?: string;
  glowColor?: string;
  zoomIntensity?: number;
  motionSpeed?: number;
  particles?: CustomParticleStyle;
  layoutMode?: SceneLayoutMode;
  motionPreset?: CustomMotionPreset;
  svgMotionPreset?: CustomMotionPreset;
  svgOverlayDataUrl?: string;
  svgOverlayLabel?: string;
  customGraphicId?: string;
  summaryLabel?: string;
  summaryNote?: string;
  characterRig?: 'educator' | 'founder' | 'seeker' | 'student' | 'sage';
  characterGesture?: 'pointing' | 'explaining' | 'walking' | 'meditating';
  characterOutfitColor?: string;
  sceneTemplateId?:
    | 'explainer_infographic'
    | 'character_storytelling'
    | 'editorial_documentary'
    | 'devotional_vedic'
    | 'motivational_journey'
    | 'anime_dramatic_2d';
  sfx?: BlueprintShotSfxCue;
  sfxVolume?: number;
  sfxCue?: BlueprintShotSfxCue;
  /** Optional ID of a saved AI Self-Coded 60fps HTML5 Canvas/3D procedural animation */
  selfCodedAnimationId?: string;
  /** Per-shot generated 60fps cinema Canvas draw function: renderCustomShot(ctx, progress, width, height) */
  customShotCode?: string;
  /** Semantic visual archetype selected for this shot (diversity-enforced max 2 per video) */
  customShotArchetype?: string;
  /** Human-readable label of the custom cinema visual */
  customShotLabel?: string;
  /** Active Global Cinema Style ID used to render this shot */
  cinemaStyleId?: string;
  /** Optional per-shot style override ID in Pro Mode */
  styleOverrideId?: string;
  /** Deterministic seed for parallax bokeh & particle motion */
  customShotSeed?: number;
  /** Optional Custom Mode / Free API visual directive for deterministic 2D card rendering with safe fallback */
  customDirective?: CustomShotVisualDirective;
  /** Unified Master Video & Scene Blueprint shot definition (2D characters, background, props, sceneType) */
  blueprintShot?: BlueprintShotSpec;
}

export interface StoryboardSceneItem {
  scene_type: V3SceneType;
  camera_move: V3CameraMove;
  duration_sec: number;
  kicker: string;
  caption: string;
  narration: string;
  elevenlabs_script: string;
  houses: number[];
  accent_keyword: V3AccentKeyword;
  durationSec: number;
  title: string;
  visual: string;
  slices: StoryboardSlice[];
  imageUrl?: string;
  videoUrl?: string;
  imagePrompt?: string;
  layoutMode?: SceneLayoutMode;
  visualModeOverride?:
    | 'vedic_vector'
    | 'ai_cinematic'
    | 'hybrid_kundli'
    | 'cinema_3d_space'
    | 'parallax_25d'
    | 'digital_human_3d';
  avatarRig?: Partial<AvatarShotRigSettings>;
  directorSpec?: ShotDirectorSpec;
  customAnim?: ShotCustomAnimationSpec;
  /** Explicit per-shot opt-in for external AI background image (OFF by default in Pure 3D Pipeline v4.0) */
  useAiImage?: boolean;
  /** Per-shot Solo or Dual-Stage 2-character dialogue casting */
  cast?: ShotCastConfig;
  /** Optional dialogue speaker role for Swara + Madhur multi-speaker narration */
  speaker?: 'male' | 'female';
  /** Optional stable characterId of the speaking character for persistent per-character voice lock */
  speakerCharacterId?: string;
  /** True when the scene durationSec was explicitly authored in an imported Master Blueprint JSON */
  authoredDurationLocked?: boolean;
  engineLayer?: BlueprintEngineLayer;
  webgl3d?: BlueprintAddonWebgl3dConfig;
  scene3d?: BlueprintAddonWebgl3dConfig;
  layerOrder?: string;
  depthMode?: string;
}

export interface StoryboardSeoMetadata {
  title: string;
  description: string;
  hashtags: string[];
  relatedKeywords?: string[];
}

export interface NormalizedStoryboardDoc {
  _aiBuilderContract?: Record<string, unknown>;
  _aiStrictContract?: AiStrictContractSpec;
  schemaVersion?: string;
  /** Optional global blueprint rendering mode ('2d' default OFF, or 'volumetric_25d' for procedural 3D-look shading) */
  renderMode?: BlueprintRenderMode;
  title: string;
  caption: string;
  visual: string;
  language: ScriptLanguageId;
  preset: VisualPresetId;
  tone: string;
  narration: string;
  elevenlabs_script: string;
  brand: {
    name: string;
    logoUrl: string;
    logo?: string;
    cta: string;
    footerUrl?: string;
    placementMode?: BrandPlacementMode;
    customBrandShots?: string;
    explicitEmptyBrand?: boolean;
    explicitEmptyFooter?: boolean;
  };
  brandBadge?: BlueprintHudBadgePositionConfig;
  footerHandleConfig?: BlueprintHudBadgePositionConfig;
  blueprintConfig?: {
    depthMode: 'cinematic_parallax' | 'storybook_zoom' | 'minimalist_focus' | 'custom';
    wpm: number;
    segmentationMode: 'sentence_punctuation' | 'short_punchy' | 'paragraph';
    safeZoneLock1080x1920: boolean;
    devanagariAutoShrink: boolean;
    renderMode?: BlueprintRenderMode;
  };
  format?: {
    aspectRatio?: RenderAspectRatio;
    resolution?: string;
    fps?: number;
  };
  audio?: {
    bgmEnabled?: boolean;
    bgmMode?: string;
    bgmStartSec?: number;
    voiceMode?: string;
    voiceId?: string;
    speechCadence?: number;
    masteringCurve?: string;
    extractedSourceMode?: 'full_mix' | 'raw_voiceover';
    /** Opt-in flag allowing TTS narration to auto-extend shot.durationSec beyond authored bounds (default: false) */
    autoExtendDuration?: boolean;
    /** Optional flag controlling procedural transition/accent SFX playback */
    cinemaSfx?: boolean;
    /** Optional Batch 3 parametric SFX events list */
    sfxEvents?: Array<{
      id?: string;
      kind: string;
      atSec?: number;
      atT?: number;
      atWord?: string | Record<string, unknown>;
      shotIndex?: number;
      volume?: number;
      durationSec?: number;
    }>;
    /** Optional Batch 3 looping procedural ambient bed */
    ambientBed?: boolean | string | { enabled?: boolean; kind?: string; volume?: number; filterHz?: number };
    /** Optional Batch 3 ducking gain overrides (defaults strictly to 0.12 / 0.34 / 0.62) */
    ducking?: { bgmSpeechGain?: number; bgmPauseGain?: number; sfxSpeechGain?: number };
  };
  seo?: StoryboardSeoMetadata;
  /** Optional reusable bespoke asset library (`backgrounds`, `characters`, `props`) preserved across saves and Style-Only exports */
  assetLibrary?: BlueprintAssetLibrary;
  houses: number[];
  slices: StoryboardSlice[];
  scenes: StoryboardSceneItem[];
}

export interface JsonRepairReport {
  ok: boolean;
  repaired: boolean;
  syntaxError: string | null;
  repairs: string[];
  warnings: string[];
  normalized: NormalizedStoryboardDoc;
  formattedJson: string;
}

export interface AudioSafetyCheck {
  canRender: boolean;
  warnings: string[];
  blockingError: string | null;
  estimatedPayloadKb: number;
}

export type RenderAspectRatio = '9:16' | '4:5' | '16:9' | '1:1';
export type RenderResolution = '480p' | '720p' | '1080p' | '2k';

export interface RenderOutputSettings {
  aspectRatio: RenderAspectRatio;
  resolution: RenderResolution;
  width: number;
  height: number;
  fps: 24 | 30 | 60;
}

const STORAGE_BRAND_KEY = 'omniflow_creator_brand_v1';
const STORAGE_AUDIO_PREFS_KEY = 'omniflow_render_audio_prefs_v1';
const STORAGE_ELEVENLABS_KEY_PERSIST = 'omniflow_render_elevenlabs_key_v1';
const STORAGE_AUTO_FLOW_KEY = 'omniflow_mp4_studio_auto_flow_v2';
const STORAGE_OUTPUT_FORMAT_KEY = 'omniflow_render_output_format_v1';

const RENDER_DIMENSIONS: Record<
  RenderAspectRatio,
  Record<RenderResolution, { width: number; height: number }>
> = {
  '9:16': {
    '480p': { width: 480, height: 848 },
    '720p': { width: 720, height: 1280 },
    '1080p': { width: 1080, height: 1920 },
    '2k': { width: 1440, height: 2560 },
  },
  '4:5': {
    '480p': { width: 480, height: 600 },
    '720p': { width: 720, height: 900 },
    '1080p': { width: 1080, height: 1350 },
    '2k': { width: 1440, height: 1800 },
  },
  '16:9': {
    '480p': { width: 848, height: 480 },
    '720p': { width: 1280, height: 720 },
    '1080p': { width: 1920, height: 1080 },
    '2k': { width: 2560, height: 1440 },
  },
  '1:1': {
    '480p': { width: 480, height: 480 },
    '720p': { width: 720, height: 720 },
    '1080p': { width: 1080, height: 1080 },
    '2k': { width: 1440, height: 1440 },
  },
};

export function resolveRenderOutputSettings(
  aspectRatio: RenderAspectRatio,
  resolution: RenderResolution,
): RenderOutputSettings {
  const safeRatio: RenderAspectRatio =
    aspectRatio === '16:9'
      ? '16:9'
      : aspectRatio === '1:1'
        ? '1:1'
        : aspectRatio === '4:5'
          ? '4:5'
          : '9:16';
  const safeRes: RenderResolution =
    resolution === '480p' || resolution === '720p' || resolution === '2k' ? resolution : '1080p';
  const dims = RENDER_DIMENSIONS[safeRatio][safeRes];
  return {
    aspectRatio: safeRatio,
    resolution: safeRes,
    width: dims.width,
    height: dims.height,
    fps: 60,
  };
}

const DEVANAGARI_DIGITS_MAP: Record<string, string> = {
  '\u0966': '0',
  '\u0967': '1',
  '\u0968': '2',
  '\u0969': '3',
  '\u096A': '4',
  '\u096B': '5',
  '\u096C': '6',
  '\u096D': '7',
  '\u096E': '8',
  '\u096F': '9',
};

/**
 * Normalizes Devanagari digits (०१२३४५६७८९) to standard international digits (0123456789).
 */
export function normalizeDevanagariDigits(text: string): string {
  if (!text || !/[\u0966-\u096F]/.test(text)) return text;
  return text.replace(/[\u0966-\u096F]/g, (ch) => DEVANAGARI_DIGITS_MAP[ch] ?? ch);
}

/**
 * Returns true when a dialogue turn contains empty whitespace or punctuation-only tokens (such as `"?"`).
 */
export function isEmptyOrPunctuationOnlyDialogue(text: unknown): boolean {
  if (typeof text !== 'string') return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return /^[\s?!.,।॥…—–\-:;'"()[\]{}]+$/u.test(trimmed);
}

export function loadSavedRenderOutputPrefs(): {
  aspectRatio: RenderAspectRatio;
  resolution: RenderResolution;
  fps: 24 | 30 | 60;
  aspectRatioLocked: boolean;
} {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return { aspectRatio: '9:16', resolution: '1080p', fps: 60, aspectRatioLocked: false };
    }
    const raw = window.localStorage.getItem(STORAGE_OUTPUT_FORMAT_KEY);
    if (!raw) {
      return { aspectRatio: '9:16', resolution: '1080p', fps: 60, aspectRatioLocked: false };
    }
    const parsed = JSON.parse(raw) as Partial<{
      aspectRatio: RenderAspectRatio;
      resolution: RenderResolution;
      fps: number;
      aspectRatioLocked: boolean;
    }>;
    const rawFps = Number(parsed.fps);
    const fps: 24 | 30 | 60 = rawFps === 24 || rawFps === 30 || rawFps === 60 ? rawFps : 60;
    return {
      aspectRatio:
        parsed.aspectRatio === '16:9'
          ? '16:9'
          : parsed.aspectRatio === '1:1'
            ? '1:1'
            : parsed.aspectRatio === '4:5'
              ? '4:5'
              : '9:16',
      resolution:
        parsed.resolution === '480p' || parsed.resolution === '720p' || parsed.resolution === '2k'
          ? parsed.resolution
          : '1080p',
      fps,
      aspectRatioLocked: parsed.aspectRatioLocked === true,
    };
  } catch {
    return { aspectRatio: '9:16', resolution: '1080p', fps: 60, aspectRatioLocked: false };
  }
}

export function saveRenderOutputPrefs(prefs: {
  aspectRatio: RenderAspectRatio;
  resolution: RenderResolution;
  fps?: 24 | 30 | 60;
  aspectRatioLocked?: boolean;
}): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
    const prev = loadSavedRenderOutputPrefs();
    const merged = {
      aspectRatio: prefs.aspectRatio,
      resolution: prefs.resolution,
      fps: prefs.fps ?? prev.fps,
      aspectRatioLocked:
        typeof prefs.aspectRatioLocked === 'boolean'
          ? prefs.aspectRatioLocked
          : prev.aspectRatioLocked,
    };
    window.localStorage.setItem(STORAGE_OUTPUT_FORMAT_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage errors
  }
}

export const MP4_STUDIO_SYNC_EVENT = 'omniflow:mp4-studio-sync';

export const ELEVENLABS_FALLBACK_VOICE_ID = '21m00Tcm4TlvDq8ikWAM';
export const ELEVENLABS_FALLBACK_VOICE_NAME = 'Rachel (Multilingual Default)';
export const ELEVENLABS_MODEL_CASCADE = [
  'eleven_v3',
  'eleven_multilingual_v2',
  'eleven_turbo_v2_5',
] as const;
export const MAX_UPLOAD_AUDIO_MB = 18;
export const WARN_UPLOAD_AUDIO_MB = 4;

const DEFAULT_SLICE_COLORS = ['#10b981', '#38bdf8', '#f59e0b', '#f97316', '#a78bfa', '#fb7185'];

function emitStudioSyncEvent() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MP4_STUDIO_SYNC_EVENT));
  }
}

export function resolveEffectiveToneLabel(brand: CreatorBrandProfile): string {
  if (brand.tone === 'custom' && brand.customTone.trim()) {
    return brand.customTone.trim();
  }
  const found = VIDEO_TONE_OPTIONS.find((t) => t.id === brand.tone);
  return found ? found.label : 'Engaging & Punchy';
}

export function stripSsmlBreakTags(text: string): string {
  return stripAllMarkupForCaptions(text);
}

export function detectVoicePersonaFromScript(rawText: string): {
  voicePersona: 'hi_dialogue_swara_madhur' | 'hi_madhur_male' | 'hi_swara_natural';
  voicePersonaLabel: string;
} {
  const text = rawText || '';
  const hasFemale =
    /\[\s*(?:female|swara|woman|lady|girl|narrator_f)\s*\]/i.test(text) ||
    /(?:^|\n)\s*(?:\*\*|__)?(?:female|swara|महिला|स्वरा)\s*(?:\*\*|__)?\s*[:\-–—]/i.test(text);
  const hasMale =
    /\[\s*(?:male|madhur|man|acharya|pandit|narrator_m)\s*\]/i.test(text) ||
    /(?:^|\n)\s*(?:\*\*|__)?(?:male|madhur|acharya|पुरुष|मधुर|आचार्य)\s*(?:\*\*|__)?\s*[:\-–—]/i.test(text);

  if (hasFemale && hasMale) {
    return {
      voicePersona: 'hi_dialogue_swara_madhur',
      voicePersonaLabel: '🎙️ Dialogue: Swara + Madhur',
    };
  }
  if (hasFemale && !hasMale) {
    return {
      voicePersona: 'hi_swara_natural',
      voicePersonaLabel: '🎙️ Female: Swara',
    };
  }
  return {
    voicePersona: 'hi_madhur_male',
    voicePersonaLabel: '🎙️ Male: Madhur',
  };
}

export function buildDirectorStylePrompt(brand: CreatorBrandProfile): string {
  if (brand.visualPreset === 'vedic_astrology' || brand.tone === 'calm_spiritual') {
    return 'Speak like a deeply knowledgeable, calm, and authoritative Indian Vedic Acharya narrating a cinematic spiritual documentary in Hindi. Deliver the opening cosmic hook with serene gravity, maintain a smooth, unhurried documentary cadence (3.5 to 4.5 seconds per visual beat), pause thoughtfully after rhetorical questions, slow down reverently during Sanskrit mantras and yantras, and sound warm and reassuring while revealing remedies and the final blessing.';
  }

  const langLabel =
    brand.language === 'hindi_devanagari'
      ? 'Hindi'
      : brand.language === 'hinglish'
        ? 'Hinglish'
        : brand.language === 'marathi'
          ? 'Marathi'
          : brand.language === 'gujarati'
            ? 'Gujarati'
            : brand.language === 'bengali'
              ? 'Bengali'
              : 'English';

  switch (brand.tone) {
    case 'storytelling':
      return `Speak like a gripping cinematic storyteller in ${langLabel}. Open with intriguing suspense, honor ellipsis pauses for dramatic tension, vary vocal pitch on questions and twists, and close with warm emotional resonance.`;
    case 'educational':
      return `Speak like a clear, trustworthy mentor in ${langLabel}. Keep articulation crisp, pause slightly before key takeaways, emphasize important terms calmly, and end with an encouraging call to action.`;
    case 'motivational':
      return `Speak with bold, confident, inspiring energy in ${langLabel}. Hit the opening hook powerfully, build momentum across practical steps, pause briefly before punchlines, and close with conviction.`;
    case 'facts_crisp':
      return `Speak with sharp, fast-paced journalistic clarity in ${langLabel}. Emphasize numbers and contrasts cleanly, leave a brief dramatic beat after surprising facts, and keep delivery tight and authoritative.`;
    case 'custom': {
      const custom = brand.customTone.trim();
      return custom
        ? `Speak in ${langLabel} with this exact creator style: ${custom}. Respect ellipses and dashes for natural pauses, lift pitch on questions, and deliver the closing CTA warmly.`
        : `Speak clearly and expressively in ${langLabel}, respecting punctuation pauses, questions, and emphasis naturally.`;
    }
    case 'engaging':
    default:
      return `Speak with warm, punchy, scroll-stopping creator energy in ${langLabel}. Deliver the opening hook with intriguing gravity, pause naturally on ellipses and questions, and keep takeaways and steps crisp and memorable.`;
  }
}

const V3_SCENE_TYPE_SET = new Set<string>(V3_SCENE_TYPES);
const V3_CAMERA_MOVE_SET = new Set<string>(V3_CAMERA_MOVES);
const V3_ACCENT_KEYWORD_SET = new Set<string>(V3_ACCENT_KEYWORDS);

const V3_MIDDLE_ROTATION: V3SceneType[] = [
  'kundali_zoom',
  'planet_transit',
  'obstacle_lock',
  'wealth_yantra',
  'sacred_flame',
  'growth_chart',
  'eclipse_shadow',
  'divine_lotus',
  'temple_bells',
  'acharya_wisdom',
];

const V3_UNIVERSAL_MIDDLE_ROTATION: V3SceneType[] = [
  'growth_chart',
  'obstacle_lock',
  'acharya_wisdom',
  'eclipse_shadow',
  'wealth_yantra',
  'sacred_flame',
  'divine_lotus',
  'kundali_zoom',
  'planet_transit',
  'temple_bells',
];

export function inferAccentKeyword(text: string): V3AccentKeyword {
  const lower = (text || '').toLowerCase();
  if (/shani|शनि|saturn|sade\s*sati|साढ़ेसाती|dhaiya|ढैय्या/.test(lower)) return 'shani';
  if (/rahu|राहु|ketu|केतु|eclipse|ग्रहण|kaal\s*sarp|कालसर्प/.test(lower)) return 'rahu';
  if (/mangal|मंगल|mars|manglik|मांगलिक|hanuman|हनुमान/.test(lower)) return 'mangal';
  if (/budh|बुध|mercury|vyapar|व्यापार|business|communication|वाणी/.test(lower)) return 'budh';
  if (/wealth|धन|लक्ष्मी|lakshmi|paisa|पैसा|money|finance|karod|करोड़|samriddhi|समृद्धि|profit|लाभ/.test(lower)) {
    return 'wealth';
  }
  return 'guru';
}

export function mapToV3SceneType(raw: string | undefined, idx: number, total: number): V3SceneType {
  const clean = (raw || '').trim().toLowerCase();
  if (V3_SCENE_TYPE_SET.has(clean)) {
    return clean as V3SceneType;
  }
  if (idx === 0) return 'cosmic_hook';
  if (total >= 2 && idx === total - 1) return 'cta_seal';
  if (/kundali|kundli|chart|house/.test(clean)) return 'kundali_zoom';
  if (/saturn|shani|guru|jupiter|transit|gochar/.test(clean)) return 'planet_transit';
  if (/rahu|ketu|eclipse|shadow/.test(clean)) return 'eclipse_shadow';
  if (/obstacle|lock|block|dosha|problem/.test(clean)) return 'obstacle_lock';
  if (/wealth|yantra|money|lakshmi|finance|business/.test(clean)) return 'wealth_yantra';
  if (/remedy|flame|diya|havan|upay|fire/.test(clean)) return 'sacred_flame';
  if (/growth|chart|data|stat|rise|profit/.test(clean)) return 'growth_chart';
  if (/lotus|peace|calm|bless|divine/.test(clean)) return 'divine_lotus';
  if (/mantra|bell|temple|chant|om/.test(clean)) return 'temple_bells';
  if (/myth|fact|wisdom|acharya|secret|story/.test(clean)) return 'acharya_wisdom';
  if (/stamp|cta|seal|outro|end/.test(clean)) return 'cta_seal';
  return V3_MIDDLE_ROTATION[(idx - 1 + V3_MIDDLE_ROTATION.length) % V3_MIDDLE_ROTATION.length];
}

export function normalizeV3DurationSec(
  raw: unknown,
  fallback = 4.0,
  options?: { allowShortLockedAudio?: boolean },
): number {
  const num = Number(raw);
  const minAccepted = options?.allowShortLockedAudio ? 0.25 : 0.5;
  if (!Number.isFinite(num) || num < minAccepted) return fallback;
  if (options?.allowShortLockedAudio) {
    const clampedLocked = Math.min(180, Math.max(0.25, num));
    return Math.round(clampedLocked * 100) / 100;
  }
  const clamped = Math.min(180, Math.max(0.5, num));
  return Math.round(clamped * 100) / 100;
}

export function ensureSceneSsmlScript(
  cleanNarration: string,
  existingSsml: string | undefined,
  sceneIdx: number,
  totalScenes: number,
  sceneType: string,
): string {
  const rawExisting = (existingSsml || '')
    .replace(/<break\b[^>]*\/?>/gi, ' [pause] ')
    .replace(/<\/?speak\b[^>]*>/gi, ' ')
    .replace(/\[?\s*_{0,2}\s*ssml[\s_-]*break(?:[\s_-]*\d+)?\s*_{0,2}\s*\]?/gi, ' [pause] ')
    .replace(/\s*(?:\.{2,}|…+)\s*/gu, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // If existing prosody script already carries explicit speaker/prosody markers or *emphasis*, preserve them cleanly without XML tags
  if (
    rawExisting &&
    (/\[\s*(?:female|male|pause|thoughtful|hook|serious|warm|emphasis)\s*\]/i.test(rawExisting) ||
      /\*[^*\n]{1,36}\*/.test(rawExisting))
  ) {
    return rawExisting;
  }

  const base = sanitizeNaturalHindiEnding(stripSsmlBreakTags(rawExisting || cleanNarration));
  if (!base) return '';

  if (sceneIdx === 0) {
    return `${base} [pause]`;
  }
  if (sceneIdx === totalScenes - 1) {
    return `[pause] ${base}`;
  }
  const lowerVis = sceneType.toLowerCase();
  if (
    lowerVis === 'sacred_flame' ||
    lowerVis === 'temple_bells' ||
    lowerVis === 'obstacle_lock' ||
    lowerVis === 'wealth_yantra' ||
    lowerVis === 'acharya_wisdom' ||
    /[?!—]|उपाय|मंत्र|ॐ|remedy|mantra/i.test(base)
  ) {
    return `[pause] ${base}`;
  }
  return base;
}

function compactWords(text: string, maxWords: number, fallback: string): string {
  const cleaned = stripSsmlBreakTags(text).replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length <= maxWords) return cleaned;
  return words.slice(0, maxWords).join(' ').replace(/[,;:\-]+$/, '');
}

/**
 * Cleans awkward trailing filler words like "आज" at the end of Hindi questions/sentences
 * (e.g., "क्या आपका धन खर्च हो रहा है आज?" -> "क्या आपका धन खर्च हो रहा है?").
 */
export function sanitizeNaturalHindiEnding(text: string): string {
  if (!text) return text;
  let cleaned = text.trim();
  // Strip ALL trailing and mid-sentence ellipses ("...", "…", "..") cleanly so TTS never stalls or truncates
  cleaned = cleaned.replace(/\s*(?:\.{2,}|…+)\s*$/gu, '');
  cleaned = cleaned.replace(/\s*(?:\.{2,}|…+)\s*/gu, ' ');
  // Remove trailing "आज" immediately following a Hindi verb/auxiliary at the end of a question or sentence
  cleaned = cleaned.replace(
    /((?:है|हैं|था|थी|थे|रहा|रही|रहे|होता|होती|होते|करें|करो|कीजिए|मिलेगा|मिलेगी|बढ़ेगा|बढ़ेगी|रुकता|रुकती|जाता|जाती|सकता|सकती|पड़ता|पड़ती|गया|गई|गए|लगता|लगती|चाहिए))\s+आज(\s*[?？!।.]*)$/u,
    '$1$2',
  );
  // Also catch mid-sentence question marks with trailing "आज?"
  cleaned = cleaned.replace(
    /((?:है|हैं|रहा|रही|रहे|होता|होती|करें|जाता|जाती|सकता|सकती))\s+आज(\s*[?？])/gu,
    '$1$2',
  );
  return cleaned
    .replace(/,\s*,+/g, ',')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([?？!।.,])/g, '$1')
    .trim();
}

/**
 * Guarantees every shot narration is a concise (<= 16 words), grammatically complete sentence
 * with ZERO mid-sentence/trailing ellipses ("...") and proper Hindi Purnaviram ("।") or "?".
 */
export function ensureCompleteShotNarration(text: string): string {
  // Normalize to Unicode NFC so Devanagari conjuncts (इष्ट, दृष्टि, अष्टम, श्रेष्ठ) never split halants
  let cleaned = sanitizeNaturalHindiEnding(stripSsmlBreakTags((text || '').normalize('NFC')))
    .replace(/[,;:\-–—]+$/g, '')
    .trim();
  if (!cleaned) return '';

  // Enforce clean 16-word max per shot without ever cutting mid-sentence/mid-verb:
  // If > 16 words and multiple sentences exist, keep complete sentences up to 16 words.
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length > 16) {
    const completeSentences = cleaned
      .split(/(?<=[।?!.])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (completeSentences.length >= 2) {
      const firstWords = completeSentences[0].split(/\s+/).filter(Boolean);
      if (firstWords.length >= 6 && firstWords.length <= 16) {
        cleaned = completeSentences[0];
      }
    }
  }

  const hasDevanagari = /[\u0900-\u097F]/.test(cleaned);
  if (!hasDevanagari) {
    if (!/[.!?]$/.test(cleaned)) {
      const isEngQ = /^(what|why|how|when|where|who|do|does|did|can|could|have|has|are|is|will)\b/i.test(
        cleaned,
      );
      cleaned = `${cleaned}${isEngQ ? '?' : '.'}`;
    }
    return cleaned;
  }

  // Convert ASCII trailing period on Devanagari text into proper Hindi Purnaviram (।)
  if (cleaned.endsWith('.')) {
    cleaned = `${cleaned.slice(0, -1).trim()}।`;
  }

  const alreadyTerminated = /[।?？!]$/.test(cleaned);
  const body = alreadyTerminated ? cleaned.slice(0, -1).trim() : cleaned;
  const isQuestion = /(^|\s)(क्या|क्यों|कैसे|कब|कौन|कहाँ|कहां|किसलिए|कितना|कितनी|कितने)(\s|$)/u.test(
    body,
  );

  // Repair dangling Hindi participles or truncated verb stems (e.g. "उत्पन्न", "बनते", "होता", "करती")
  if (
    /(?:बनते|होते|करते|मिलते|बढ़ते|रुकते|चलते|रहते|देते|लाते|आते|जाते|दिखते|लगते|पड़ते|सकते|रहे)$/u.test(
      body,
    )
  ) {
    return `${body} हैं${isQuestion ? '?' : '।'}`;
  }
  if (
    /(?:बनता|बनती|होता|होती|करता|करती|मिलता|मिलती|बढ़ता|बढ़ती|रुकता|रुकती|चलता|चलती|रहता|रहती|देता|देती|लाता|लाती|आता|आती|जाता|जाती|दिखता|दिखती|लगता|लगती|पड़ता|पड़ती|सकता|सकती|रहा|रही)$/u.test(
      body,
    )
  ) {
    return `${body} है${isQuestion ? '?' : '।'}`;
  }
  if (
    /(?:उत्पन्न|प्राप्त|प्रारंभ|शुरू|समाप्त|बाधित|प्रभावित|मजबूत|कमजोर|सक्रिय|स्थिर|सफल|नष्ट|दूर|पूर्ण|जागृत|संतुलित|वृद्धि|लाभदायक)$/u.test(
      body,
    )
  ) {
    const femContext = /(?:बाधा|समस्या|स्थिति|ऊर्जा|कृपा|शांति|समृद्धि|वृद्धि|हानि|कमी|परेशानी|दशा|शक्ति|सफलता)/u.test(
      body,
    );
    return `${body} ${femContext ? 'होती है' : 'होता है'}${isQuestion ? '?' : '।'}`;
  }

  if (alreadyTerminated) {
    return cleaned;
  }
  return `${body}${isQuestion ? '?' : '।'}`;
}

function normalizeHeadlineKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[।.,!?;:'"()\-–—\s]+/g, ' ')
    .trim();
}

function looksLikeRawUrlOrHandle(text: string): boolean {
  return /(www\.|https?:\/\/|\.(com|online|in|org|net|co)\b|^@)/i.test(text.trim());
}

/**
 * Extracts a fresh 2-4 word center headline from a shot's own narration when a caption
 * collides with an earlier shot's headline.
 */
function deriveUniqueHeadlineFromNarration(
  narration: string,
  sceneType: V3SceneType,
  idx: number,
  isVedic: boolean,
  isDevanagari: boolean,
  seenKeys: Set<string>,
): string {
  const stopWords = new Set([
    'क्या',
    'आपका',
    'आपकी',
    'आपके',
    'आप',
    'भी',
    'तो',
    'यह',
    'वह',
    'इस',
    'उस',
    'में',
    'पर',
    'से',
    'को',
    'का',
    'की',
    'के',
    'और',
    'है',
    'हैं',
    'हो',
    'रहा',
    'रही',
    'रहे',
    'कर',
    'करें',
    'जरूर',
    'आज',
    'the',
    'and',
    'for',
    'with',
    'that',
    'this',
    'your',
    'are',
    'you',
  ]);
  const cleanWords = stripSsmlBreakTags(narration)
    .replace(/[।.,!?;:'"()\-–—]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !stopWords.has(w.toLowerCase()));

  // Try sliding windows of 2-3 content words from the shot's narration
  for (let start = 0; start < cleanWords.length; start += 2) {
    const candidate = cleanWords.slice(start, start + 3).join(' ').slice(0, 34).trim();
    if (candidate.length >= 4 && !seenKeys.has(normalizeHeadlineKey(candidate))) {
      return candidate;
    }
  }

  // Fallback to scene-type unique Vedic or Universal headlines
  const styleMeta = V3_SCENE_STYLE_META[sceneType] || V3_SCENE_STYLE_META.cosmic_hook;
  const metaCandidate = isDevanagari ? styleMeta.defaultCaptionHi : styleMeta.defaultCaptionEn;
  if (!seenKeys.has(normalizeHeadlineKey(metaCandidate))) {
    return metaCandidate;
  }

  const fallbackPool = isVedic
    ? isDevanagari
      ? [
          'ग्रह ऊर्जा संकेत',
          'धन वृद्धि सूत्र',
          'संध्या दीप उपाय',
          'श्रीयंत्र आराधना',
          'लक्ष्मी कृपा योग',
          'कुंडली रहस्य',
          'शुभ फल प्राप्ति',
        ]
      : [
          'Planetary Energy Sign',
          'Wealth Flow Formula',
          'Sacred Diya Remedy',
          'Sri Yantra Worship',
          'Prosperity Alignment',
          'Kundali Secret',
        ]
    : isDevanagari
      ? ['मुख्य कारण', 'असली समाधान', 'महत्वपूर्ण सूत्र', 'सफलता का नियम', 'खास बदलाव']
      : ['Core Insight', 'Key Turning Point', 'Actionable Step', 'Hidden Pattern', 'Proven Strategy'];

  for (const item of fallbackPool) {
    if (!seenKeys.has(normalizeHeadlineKey(item))) return item;
  }
  return isDevanagari ? `${metaCandidate} ${idx + 1}` : `${metaCandidate} ${idx + 1}`;
}

export function enforceDiverseSceneVisuals(
  scenes: Array<Partial<StoryboardSceneItem>>,
  topicHint?: string,
  visualPreset: VisualPresetId = 'custom_topic',
  options?: { allowShortLockedAudio?: boolean },
): StoryboardSceneItem[] {
  if (scenes.length === 0) return [];
  const isVedic = visualPreset === 'vedic_astrology';
  const defaultAccent: V3AccentKeyword = isVedic ? inferAccentKeyword(topicHint || '') : 'budh';
  const middleRotation = isVedic ? V3_MIDDLE_ROTATION : V3_UNIVERSAL_MIDDLE_ROTATION;

  let prevSceneType = '';
  let prevCameraMove = '';
  let prevDirectorLayout: DirectorLayoutVariant | undefined;
  const seenCaptions = new Set<string>();
  const sceneTypeUsage = new Map<V3SceneType, number>();
  // Explicit Vedic diverse visual rotation:
  // 3D Saturn (planet_transit/cosmic_hook) -> 10th House Kundli (kundali_zoom) ->
  // Time/Obstacle Wheel (obstacle_lock) -> Meditating Sage (acharya_wisdom) ->
  // Glowing Diya (sacred_flame) -> Sacred Kalash (temple_bells) -> Lotus Tilak (divine_lotus)
  const diverseVedicRotation: V3SceneType[] = [
    'planet_transit',
    'kundali_zoom',
    'obstacle_lock',
    'acharya_wisdom',
    'sacred_flame',
    'temple_bells',
    'divine_lotus',
    'wealth_yantra',
    'eclipse_shadow',
    'growth_chart',
    'cosmic_hook',
  ];
  const diverseUniversalRotation: V3SceneType[] = middleRotation;
  let rotationCursor = 0;

  return scenes.map((scene, idx) => {
    const isLast = idx === scenes.length - 1;
    const rawSceneType =
      (typeof scene.scene_type === 'string' && scene.scene_type.trim()) ||
      (typeof scene.visual === 'string' && scene.visual.trim()) ||
      '';

    let sceneType: V3SceneType = mapToV3SceneType(rawSceneType, idx, scenes.length);
    if (idx === 0 && !V3_SCENE_TYPE_SET.has(rawSceneType.toLowerCase())) {
      sceneType = 'cosmic_hook';
    } else if (isLast && scenes.length >= 2) {
      sceneType = 'cta_seal';
    }

    // Never repeat the same procedural visual consecutively AND never use any scene_type > 2 times per video
    const maxRepeatsPerVideo = scenes.length > 20 ? 3 : 2;
    const saturnFamilyCount =
      (sceneTypeUsage.get('planet_transit') || 0) + (sceneTypeUsage.get('cosmic_hook') || 0);
    const exceedsSaturnCap =
      isVedic &&
      (sceneType === 'planet_transit' || sceneType === 'cosmic_hook') &&
      saturnFamilyCount >= 2;
    const exceedsSceneCap =
      !isLast && ((sceneTypeUsage.get(sceneType) || 0) >= maxRepeatsPerVideo || exceedsSaturnCap);

    if (sceneType === prevSceneType || exceedsSceneCap) {
      const pool: V3SceneType[] = isLast
        ? ['cta_seal', 'divine_lotus', 'acharya_wisdom']
        : isVedic
          ? diverseVedicRotation
          : diverseUniversalRotation;
      let picked: V3SceneType | undefined;
      for (let step = 0; step < pool.length; step++) {
        const candidate = pool[(rotationCursor + step) % pool.length];
        if (candidate === prevSceneType) continue;
        const count = sceneTypeUsage.get(candidate) || 0;
        const candidateSaturnCap =
          isVedic &&
          (candidate === 'planet_transit' || candidate === 'cosmic_hook') &&
          saturnFamilyCount >= 2;
        if (count < maxRepeatsPerVideo && !candidateSaturnCap) {
          picked = candidate;
          rotationCursor = (rotationCursor + step + 1) % pool.length;
          break;
        }
      }
      sceneType =
        picked ||
        pool.find((candidate) => candidate !== prevSceneType) ||
        (prevSceneType === middleRotation[0] ? middleRotation[1] : middleRotation[0]);
    }
    sceneTypeUsage.set(sceneType, (sceneTypeUsage.get(sceneType) || 0) + 1);

    const rawCamera =
      typeof scene.camera_move === 'string' ? scene.camera_move.trim().toLowerCase() : '';
    let cameraMove: V3CameraMove = V3_CAMERA_MOVE_SET.has(rawCamera)
      ? (rawCamera as V3CameraMove)
      : V3_CAMERA_MOVES[idx % V3_CAMERA_MOVES.length];

    // Guarantee consecutive shots NEVER repeat the same camera_move
    if (cameraMove === prevCameraMove) {
      cameraMove =
        V3_CAMERA_MOVES.find((candidate) => candidate !== prevCameraMove) ||
        (prevCameraMove === 'zoom_in' ? 'pan_right' : 'zoom_in');
    }

    prevSceneType = sceneType;
    prevCameraMove = cameraMove;

    const rawAccent =
      typeof scene.accent_keyword === 'string' ? scene.accent_keyword.trim().toLowerCase() : '';
    const accentKeyword: V3AccentKeyword = V3_ACCENT_KEYWORD_SET.has(rawAccent)
      ? (rawAccent as V3AccentKeyword)
      : isVedic
        ? inferAccentKeyword(
            `${scene.kicker || ''} ${scene.caption || ''} ${scene.narration || ''} ${topicHint || ''}`,
          ) || defaultAccent
        : defaultAccent;

    const isDevanagari = /[\u0900-\u097F]/.test(
      `${scene.caption || ''} ${scene.narration || ''} ${topicHint || ''}`,
    );
    const defaultShotLabel = isDevanagari ? `भाग ${idx + 1}` : `Part ${idx + 1}`;
    const blueprintShot = scene.customAnim?.blueprintShot;
    const hasExplicitBlueprintCaption = Boolean(
      blueprintShot &&
        typeof blueprintShot.captionText === 'string' &&
        blueprintShot.captionText.trim().length > 0,
    );
    const hasExplicitEmptyBlueprintTitle = Boolean(
      blueprintShot &&
        (blueprintShot.hideTitle === true ||
          (typeof scene.title === 'string' && scene.title.trim() === '') ||
          (typeof blueprintShot.title === 'string' && blueprintShot.title.trim() === '')),
    );
    const hasExplicitEmptyBlueprintBadge = Boolean(
      blueprintShot &&
        ((typeof scene.kicker === 'string' && scene.kicker.trim() === '') ||
          (typeof blueprintShot.badge === 'string' && blueprintShot.badge.trim() === '')),
    );

    const isSilentBlueprintShot = Boolean(
      blueprintShot &&
        !hasExplicitBlueprintCaption &&
        !(typeof scene.narration === 'string' && scene.narration.trim()) &&
        !(typeof scene.caption === 'string' && scene.caption.trim()) &&
        !(typeof blueprintShot.narration === 'string' && blueprintShot.narration.trim()) &&
        !(Array.isArray(blueprintShot.dialogueTurns) && blueprintShot.dialogueTurns.length > 0),
    );

    const rawCaption = isSilentBlueprintShot
      ? ''
      : stripSsmlBreakTags(
          (hasExplicitBlueprintCaption ? blueprintShot!.captionText : undefined) ||
            scene.caption ||
            scene.title ||
            defaultShotLabel,
        );
    let cleanNarration = isSilentBlueprintShot
      ? ''
      : ensureCompleteShotNarration(
          stripSsmlBreakTags(scene.narration || rawCaption || defaultShotLabel),
        );

    let cleanCaption = isSilentBlueprintShot
      ? ''
      : hasExplicitBlueprintCaption
        ? normalizeDevanagariDigits(sanitizeNaturalHindiEnding(rawCaption))
        : compactWords(sanitizeNaturalHindiEnding(rawCaption), 4, defaultShotLabel).slice(0, 36);

    // Clean Final CTA Shot: never duplicate raw website URL in center headline OR bottom caption box
    // (the bottom brand pill already displays www.panditjionline.online)
    if (!isSilentBlueprintShot && ((isLast && scenes.length >= 2) || sceneType === 'cta_seal') && !hasExplicitBlueprintCaption) {
      if (!cleanCaption || looksLikeRawUrlOrHandle(cleanCaption)) {
        cleanCaption = isVedic
          ? isDevanagari
            ? 'संपूर्ण कुंडली विश्लेषण'
            : 'Complete Kundali Analysis'
          : isDevanagari
            ? 'अभी शुरू करें'
            : 'Explore More Today';
      }
      const hasDanglingOutroPunctuation =
        /(?:[—–\-|:,]\s*पर\b|\bपर\s*[!।.?]*$|\bपर\s*जाकर|\bपर\s*जाएं|\bपर\s*जाएँ|[—–\-|:]\s*[!।.?]*$)/i.test(
          cleanNarration,
        );
      if (looksLikeRawUrlOrHandle(cleanNarration) || hasDanglingOutroPunctuation) {
        const cleanOutroFallback = isVedic
          ? isDevanagari
            ? 'सटीक कुंडली विश्लेषण के लिए आज ही जुड़ें!'
            : 'Connect with us today for accurate Kundali guidance!'
          : isDevanagari
            ? 'ऐसे ही सटीक मार्गदर्शन के लिए आज ही जुड़ें!'
            : 'Follow and connect with us today for more insights!';
        const strippedUrl = cleanNarration
          .replace(/(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:online|com|in|org|net|co)(?:\/[^\s।?!,]*)?/gi, '')
          .replace(/(?:[—–\-|:,]\s*)*(?:पर\s*जाकर|पर\s*जाएं|पर\s*जाएँ|पर\s*विजिट\s*करें|विजिट\s*करें|visit|पर)\s*[!।.?]*\s*$/gi, '')
          .replace(/[—–\-|:,]+\s*[!।.?]*\s*$/g, '')
          .replace(/\s{2,}/g, ' ')
          .trim();
        cleanNarration =
          isVedic && isDevanagari
            ? cleanOutroFallback
            : strippedUrl.length >= 16 && !looksLikeRawUrlOrHandle(strippedUrl)
              ? ensureCompleteShotNarration(strippedUrl)
              : cleanOutroFallback;
      }
    }

    // Strict Center-Headline Deduplication: no two shots may ever share the same center headline
    // (explicit blueprint shots with authored captionText or intentional silent shots stay verbatim)
    const captionKey = normalizeHeadlineKey(cleanCaption);
    if (!isSilentBlueprintShot && !hasExplicitBlueprintCaption && (!captionKey || seenCaptions.has(captionKey))) {
      cleanCaption = deriveUniqueHeadlineFromNarration(
        cleanNarration,
        sceneType,
        idx,
        isVedic,
        isDevanagari,
        seenCaptions,
      );
    }
    if (cleanCaption) {
      seenCaptions.add(normalizeHeadlineKey(cleanCaption));
    }

    const styleMeta = V3_SCENE_STYLE_META[sceneType] || V3_SCENE_STYLE_META.cosmic_hook;
    const defaultKicker = isVedic
      ? isDevanagari
        ? styleMeta.defaultKickerHi
        : styleMeta.defaultKickerEn
      : isDevanagari
        ? styleMeta.defaultUniversalKickerHi
        : styleMeta.defaultUniversalKickerEn;

    const rawShotDebugRe = /^(?:shot|शॉट|scene|सीन|slide|स्लाइड)\s*#?\d+$/i;
    const explicitSceneKicker =
      typeof scene.kicker === 'string' && scene.kicker.trim() && !rawShotDebugRe.test(scene.kicker.trim())
        ? scene.kicker.trim()
        : '';
    const explicitSceneTitle =
      typeof scene.title === 'string' && scene.title.trim() && !rawShotDebugRe.test(scene.title.trim())
        ? scene.title.trim()
        : '';
    const rawKickerCandidate = isSilentBlueprintShot
      ? explicitSceneKicker || explicitSceneTitle
      : scene.kicker && !rawShotDebugRe.test(scene.kicker.trim())
        ? scene.kicker
        : scene.title && !rawShotDebugRe.test(scene.title.trim())
          ? scene.title
          : hasExplicitEmptyBlueprintBadge && hasExplicitEmptyBlueprintTitle
            ? ''
            : compactWords(cleanNarration, 3, defaultKicker);

    let cleanKicker = isSilentBlueprintShot
      ? explicitSceneKicker
        ? compactWords(explicitSceneKicker, 3, '').slice(0, 26)
        : ''
      : hasExplicitEmptyBlueprintBadge && !(typeof scene.kicker === 'string' && scene.kicker.trim())
        ? ''
        : compactWords(rawKickerCandidate || defaultKicker, 3, defaultKicker).slice(0, 26);

    if (!isSilentBlueprintShot && cleanKicker && rawShotDebugRe.test(cleanKicker.trim())) {
      cleanKicker = compactWords(cleanNarration, 3, defaultKicker).slice(0, 26);
    }

    // Strictly prevent repeating identical text in kicker and caption
    if (!isSilentBlueprintShot && cleanKicker && cleanKicker.toLowerCase() === cleanCaption.toLowerCase()) {
      cleanKicker = defaultKicker;
      if (cleanKicker.toLowerCase() === cleanCaption.toLowerCase()) {
        cleanKicker = isVedic
          ? isDevanagari
            ? `वैदिक सूत्र ${idx + 1}`
            : `Vedic Insight ${idx + 1}`
          : isDevanagari
            ? `मुख्य बिंदु ${idx + 1}`
            : `Key Point ${idx + 1}`;
      }
    }
    const resolvedTitleForScene = isSilentBlueprintShot
      ? explicitSceneTitle
        ? normalizeDevanagariDigits(stripSsmlBreakTags(explicitSceneTitle))
        : ''
      : hasExplicitEmptyBlueprintTitle && !(typeof scene.title === 'string' && scene.title.trim())
        ? ''
        : typeof blueprintShot?.title === 'string' && blueprintShot.title.trim()
          ? normalizeDevanagariDigits(stripSsmlBreakTags(blueprintShot.title.trim()))
          : typeof scene.title === 'string' && scene.title.trim() && blueprintShot
            ? normalizeDevanagariDigits(stripSsmlBreakTags(scene.title.trim()))
            : cleanKicker;
    const cleanInputSsml =
      typeof scene.elevenlabs_script === 'string' && scene.elevenlabs_script.trim()
        ? sanitizeNaturalHindiEnding(scene.elevenlabs_script)
        : undefined;
    const ssml = isSilentBlueprintShot
      ? cleanInputSsml || ''
      : ensureSceneSsmlScript(
          cleanNarration,
          cleanInputSsml,
          idx,
          scenes.length,
          sceneType,
        );

    // Non-Vedic themes must NEVER carry Kundali house overlays
    const houses =
      isVedic && Array.isArray(scene.houses)
        ? Array.from(
            new Set(
              scene.houses
                .map((n) => Number(n))
                .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12),
            ),
          )
        : [];

    const durationSec = normalizeV3DurationSec(scene.duration_sec ?? scene.durationSec, 5.0, {
      allowShortLockedAudio: options?.allowShortLockedAudio,
    });

    const compiledDirectorSpec = compileShotDirectorSpec(
      {
        narration: cleanNarration,
        caption: cleanCaption,
        kicker: cleanKicker,
        title: resolvedTitleForScene,
        camera_move: cameraMove,
        directorSpec: scene.directorSpec,
      },
      idx,
      prevDirectorLayout,
    );
    prevDirectorLayout = compiledDirectorSpec.layout_variant;

    return {
      scene_type: sceneType,
      camera_move: cameraMove,
      duration_sec: durationSec,
      kicker: cleanKicker,
      caption: cleanCaption,
      narration: cleanNarration,
      elevenlabs_script: ssml,
      houses,
      accent_keyword: accentKeyword,
      durationSec,
      title: resolvedTitleForScene,
      visual: sceneType,
      slices: Array.isArray(scene.slices) ? scene.slices : [],
      directorSpec: compiledDirectorSpec,
      ...(typeof scene.imageUrl === 'string' && scene.imageUrl.trim()
        ? { imageUrl: scene.imageUrl.trim() }
        : {}),
      ...(() => {
        const explicitPrompt =
          typeof scene.imagePrompt === 'string' && scene.imagePrompt.trim()
            ? scene.imagePrompt.trim()
            : '';
        const descriptiveVisual =
          typeof scene.visual === 'string' &&
          scene.visual.trim().length > 3 &&
          !V3_SCENE_TYPE_SET.has(scene.visual.trim().toLowerCase())
            ? scene.visual.trim()
            : '';
        const mergedPrompt = explicitPrompt || descriptiveVisual;
        return mergedPrompt ? { imagePrompt: mergedPrompt } : {};
      })(),
      ...(scene.layoutMode === 'split_compare' ||
      scene.layoutMode === 'bullet_list_123' ||
      scene.layoutMode === 'standard_emblem'
        ? { layoutMode: scene.layoutMode }
        : {}),
      ...(scene.visualModeOverride === 'vedic_vector' ||
      scene.visualModeOverride === 'ai_cinematic' ||
      scene.visualModeOverride === 'hybrid_kundli' ||
      scene.visualModeOverride === 'cinema_3d_space' ||
      scene.visualModeOverride === 'parallax_25d' ||
      scene.visualModeOverride === 'digital_human_3d'
        ? { visualModeOverride: scene.visualModeOverride }
        : {}),
      ...(scene.avatarRig && typeof scene.avatarRig === 'object'
        ? { avatarRig: { ...scene.avatarRig } }
        : {}),
      ...(() => {
        const rawRec = scene as Record<string, unknown>;
        const existingCustomAnim =
          scene.customAnim && typeof scene.customAnim === 'object' ? { ...scene.customAnim } : undefined;
        const rawDirObj =
          (existingCustomAnim?.customDirective && typeof existingCustomAnim.customDirective === 'object'
            ? existingCustomAnim.customDirective
            : rawRec.customDirective && typeof rawRec.customDirective === 'object'
              ? (rawRec.customDirective as Record<string, unknown>)
              : rawRec.card && typeof rawRec.card === 'object'
                ? (rawRec.card as Record<string, unknown>)
                : null) as Record<string, unknown> | null;
        const rawItems = Array.isArray(rawDirObj?.items)
          ? rawDirObj.items
          : Array.isArray(rawRec.items)
            ? rawRec.items
            : Array.isArray(rawRec.bullets)
              ? rawRec.bullets
              : Array.isArray(rawRec.points)
                ? rawRec.points
                : undefined;
        const rawAnimName =
          typeof rawDirObj?.rawAnimationName === 'string'
            ? rawDirObj.rawAnimationName
            : typeof rawDirObj?.layout === 'string'
              ? rawDirObj.layout
              : typeof rawRec.animation === 'string'
                ? rawRec.animation
                : typeof rawRec.layout === 'string'
                  ? rawRec.layout
                  : typeof rawRec.cardType === 'string'
                    ? rawRec.cardType
                    : undefined;
        const hasDirectiveHints = Boolean(
          rawDirObj ||
            (rawItems && rawItems.length > 0) ||
            rawAnimName ||
            typeof rawRec.badge === 'string' ||
            typeof rawRec.cardTitle === 'string' ||
            typeof rawRec.highlight === 'string' ||
            typeof rawRec.motion === 'string' ||
            typeof rawRec.motionDirection === 'string',
        );
        if (!existingCustomAnim && !hasDirectiveHints) return {};
        const mergedDirective: CustomShotVisualDirective | undefined = hasDirectiveHints
          ? {
              ...(rawDirObj ? (rawDirObj as CustomShotVisualDirective) : {}),
              ...(typeof rawRec.cardTitle === 'string' && !rawDirObj?.cardTitle
                ? { cardTitle: rawRec.cardTitle }
                : {}),
              ...(typeof rawRec.badge === 'string' && !rawDirObj?.badge ? { badge: rawRec.badge } : {}),
              ...(typeof rawRec.highlight === 'string' && !rawDirObj?.highlightCallout
                ? { highlightCallout: rawRec.highlight }
                : {}),
              ...(rawItems && rawItems.length > 0
                ? {
                    items: rawItems
                      .map((it) => (typeof it === 'string' ? it.trim() : ''))
                      .filter(Boolean)
                      .slice(0, 4),
                  }
                : {}),
              ...(rawAnimName ? { rawAnimationName: rawAnimName } : {}),
              ...(typeof rawRec.motion === 'string' && !rawDirObj?.motionDirection
                ? { motionDirection: rawRec.motion as CustomShotMotionDirection }
                : typeof rawRec.motionDirection === 'string' && !rawDirObj?.motionDirection
                  ? { motionDirection: rawRec.motionDirection as CustomShotMotionDirection }
                  : {}),
            }
          : existingCustomAnim?.customDirective;
        return {
          customAnim: {
            ...(existingCustomAnim || {}),
            ...(mergedDirective ? { customDirective: mergedDirective } : {}),
          },
        };
      })(),
      ...(scene.useAiImage === true ? { useAiImage: true } : {}),
      ...(scene.cast && typeof scene.cast === 'object'
        ? { cast: { ...scene.cast } }
        : {}),
      ...(scene.speaker === 'male' || scene.speaker === 'female'
        ? { speaker: scene.speaker }
        : {}),
      ...(typeof scene.speakerCharacterId === 'string' && scene.speakerCharacterId.trim()
        ? { speakerCharacterId: scene.speakerCharacterId.trim() }
        : {}),
      ...(scene.authoredDurationLocked === true ? { authoredDurationLocked: true } : {}),
      ...(scene.engineLayer !== undefined ? { engineLayer: scene.engineLayer } : {}),
      ...(scene.webgl3d !== undefined ? { webgl3d: scene.webgl3d } : {}),
      ...(scene.scene3d !== undefined ? { scene3d: scene.scene3d } : {}),
      ...(typeof scene.layerOrder === 'string' && scene.layerOrder.trim()
        ? { layerOrder: scene.layerOrder.trim() }
        : {}),
      ...(typeof scene.depthMode === 'string' && scene.depthMode.trim()
        ? { depthMode: scene.depthMode.trim() }
        : {}),
    };
  });
}

export type StrictBudgetLengthMode = 'short_30s' | 'reel_60s' | 'long_3m';

const STRICT_BUDGET_SPECS: Record<
  StrictBudgetLengthMode,
  { targetSec: number; minShots: number; maxShots: number; maxWords: number }
> = {
  short_30s: { targetSec: 30, minShots: 5, maxShots: 6, maxWords: 96 },
  reel_60s: { targetSec: 60, minShots: 10, maxShots: 12, maxWords: 192 },
  long_3m: { targetSec: 180, minShots: 24, maxShots: 30, maxWords: 480 },
};

function countWords(text: string): number {
  return stripSsmlBreakTags(text)
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Sentence-boundary-safe trimmer: NEVER slices a sentence mid-clause or strips Hindi verbs.
 * Only drops extra trailing whole sentences if a shot contains 2+ complete sentences exceeding maxWords.
 */
function trimTextToMaxWords(text: string, maxWords: number): string {
  const normalized = ensureCompleteShotNarration(text);
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return normalized;

  const sentences = normalized
    .split(/(?<=[।?!.])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    // Single complete sentence: NEVER cut mid-clause or drop the ending verb
    return normalized;
  }

  const kept: string[] = [];
  let usedWords = 0;
  for (const sentence of sentences) {
    const sWords = countWords(sentence);
    if (kept.length === 0 || usedWords + sWords <= maxWords) {
      kept.push(sentence);
      usedWords += sWords;
    } else {
      break;
    }
  }
  return ensureCompleteShotNarration(kept.join(' '));
}

/**
 * Deterministically enforces exact target shot count, complete-sentence word budget (never truncating
 * Hindi sentences mid-clause), and exact total duration sum (30s = 30.0s, 60s = 60.0s, 3-Min = 180.0s).
 */
export function enforceDurationAndWordBudget(
  scenes: StoryboardSceneItem[],
  lengthMode: StrictBudgetLengthMode,
): StoryboardSceneItem[] {
  if (!scenes || scenes.length === 0) return [];
  const spec = STRICT_BUDGET_SPECS[lengthMode] || STRICT_BUDGET_SPECS.reel_60s;

  // Never stretch, pad, or drop authored Master Blueprint JSON shots (preserve exact shot-sum durationSec!)
  const hasAuthoredBlueprintShots =
    scenes.some(
      (s) => Boolean(s.customAnim?.blueprintShot) && typeof (s.durationSec ?? s.duration_sec) === 'number',
    ) || (scenes.length > 0 && scenes.every((s) => s.authoredDurationLocked === true));
  if (hasAuthoredBlueprintShots) {
    return scenes.map((s) => ({
      ...s,
      houses: [...s.houses],
      slices: [...s.slices],
    }));
  }

  const hasDialogueTurns = scenes.some(
    (s) => Boolean(s.speaker) || /\[\s*(?:female|male)\s*\]/i.test(s.elevenlabs_script || ''),
  );
  const existingDurationSec = scenes.reduce(
    (sum, s) => sum + (Number(s.duration_sec || s.durationSec) || 0),
    0,
  );

  // Preserve ALL dialogue turns and structured 55–60s scripts verbatim without dropping shots or trimming lines
  if (hasDialogueTurns || (lengthMode === 'reel_60s' && scenes.length >= 6 && existingDurationSec >= 46)) {
    const preserved = scenes.map((s, idx) => {
      const completeNarration = ensureCompleteShotNarration(s.narration);
      const spkPrefix = s.speaker ? `[${s.speaker}] ` : '';
      const rawProsody = (s.elevenlabs_script || '').trim();
      const prosodyScript = rawProsody
        ? rawProsody
        : `${spkPrefix}${ensureSceneSsmlScript(
            completeNarration,
            undefined,
            idx,
            scenes.length,
            s.scene_type,
          )}`.trim();
      return {
        ...s,
        narration: completeNarration,
        elevenlabs_script: prosodyScript,
        houses: [...s.houses],
        slices: [...s.slices],
      };
    });

    const targetTotal =
      lengthMode === 'reel_60s'
        ? Math.max(55, Math.min(60, existingDurationSec >= 54 && existingDurationSec <= 62 ? existingDurationSec : 58))
        : Math.max(spec.targetSec, existingDurationSec);
    const wordWeights = preserved.map((s) => Math.max(4, countWords(s.narration)));
    const totalWeight = wordWeights.reduce((a, b) => a + b, 0) || 1;
    let assignedSec = 0;

    return preserved.map((s, idx) => {
      const isLast = idx === preserved.length - 1;
      const rawDur = isLast
        ? Math.max(2.2, Number((targetTotal - assignedSec).toFixed(1)))
        : Math.max(2.0, Math.min(9.5, Number(((wordWeights[idx] / totalWeight) * targetTotal).toFixed(1))));
      assignedSec = Number((assignedSec + rawDur).toFixed(1));
      return {
        ...s,
        duration_sec: rawDur,
        durationSec: rawDur,
      };
    });
  }

  // 1. Cap shot count cleanly while always preserving the opening hook and closing CTA shot
  let working = scenes.map((s) => {
    const completeNarration = ensureCompleteShotNarration(s.narration);
    return {
      ...s,
      narration: completeNarration,
      houses: [...s.houses],
      slices: [...s.slices],
    };
  });
  if (working.length > spec.maxShots) {
    const first = working[0];
    const last = working[working.length - 1];
    const middle = working.slice(1, working.length - 1);
    const keepMiddleCount = Math.max(1, spec.maxShots - 2);
    const step = middle.length / keepMiddleCount;
    const sampledMiddle: StoryboardSceneItem[] = [];
    for (let i = 0; i < keepMiddleCount; i++) {
      const idx = Math.min(middle.length - 1, Math.floor(i * step));
      sampledMiddle.push(middle[idx]);
    }
    working = [first, ...sampledMiddle, last];
  }

  // 2. Trim multi-sentence shots only at complete sentence boundaries (NEVER mid-clause)
  const totalWords = working.reduce((sum, s) => sum + countWords(s.narration), 0);
  if (totalWords > spec.maxWords) {
    const perShotBudget = Math.max(14, Math.min(18, Math.ceil(spec.maxWords / working.length)));
    working = working.map((s, idx) => {
      const trimmedNarration = trimTextToMaxWords(s.narration, perShotBudget);
      return {
        ...s,
        narration: trimmedNarration,
        elevenlabs_script: ensureSceneSsmlScript(
          trimmedNarration,
          undefined,
          idx,
          working.length,
          s.scene_type,
        ),
      };
    });
  } else {
    working = working.map((s, idx) => ({
      ...s,
      elevenlabs_script: ensureSceneSsmlScript(
        s.narration,
        s.elevenlabs_script ? sanitizeNaturalHindiEnding(s.elevenlabs_script) : undefined,
        idx,
        working.length,
        s.scene_type,
      ),
    }));
  }

  // 3. Scale shot durations proportionally by word count so exact sum matches targetSec cleanly
  const wordWeights = working.map((s) => Math.max(5, countWords(s.narration)));
  const totalWeight = wordWeights.reduce((a, b) => a + b, 0) || 1;
  let assignedSec = 0;

  return working.map((s, idx) => {
    const isLast = idx === working.length - 1;
    const rawDur = isLast
      ? Math.max(2.5, Number((spec.targetSec - assignedSec).toFixed(1)))
      : Math.max(2.5, Math.min(9.5, Number(((wordWeights[idx] / totalWeight) * spec.targetSec).toFixed(1))));
    assignedSec = Number((assignedSec + rawDur).toFixed(1));
    return {
      ...s,
      duration_sec: rawDur,
      durationSec: rawDur,
    };
  });
}

function inferVedicHousesFromText(text: string): number[] {
  const lower = text.toLowerCase();
  const found: number[] = [];
  const checks: Array<[RegExp, number]> = [
    [/(प्रथम भाव|लग्न भाव|1st house|lagna|first house)/i, 1],
    [/(द्वितीय भाव|धन भाव|2nd house|second house)/i, 2],
    [/(तृतीय भाव|पराक्रम भाव|3rd house|third house)/i, 3],
    [/(चतुर्थ भाव|सुख भाव|4th house|fourth house)/i, 4],
    [/(पंचम भाव|संतान भाव|5th house|fifth house)/i, 5],
    [/(षष्ठ भाव|छठा भाव|6th house|sixth house)/i, 6],
    [/(सप्तम भाव|सातवां भाव|विवाह भाव|7th house|seventh house|विवाह|जीवनसाथी|दांपत्य)/i, 7],
    [/(अष्टम भाव|आठवां भाव|8th house|eighth house)/i, 8],
    [/(नवम भाव|भाग्य भाव|9th house|ninth house|भाग्य)/i, 9],
    [/(दशम भाव|कर्म भाव|10th house|tenth house|करियर|व्यापार)/i, 10],
    [/(एकादश भाव|लाभ भाव|11th house|eleventh house|लाभ|आय)/i, 11],
    [/(द्वादश भाव|व्यय भाव|12th house|twelfth house)/i, 12],
  ];
  for (const [regex, houseNum] of checks) {
    if (regex.test(lower)) found.push(houseNum);
  }
  if (found.length > 0) return Array.from(new Set(found));
  // Do NOT attach Kundali houses to pure remedy, diya, daan, or CTA shots unless Kundali/Dosh is explicitly mentioned
  const isPureRemedyOrCta =
    /(दीप प्रज्वलन|दीपक|पीपल|काले तिल|तिल|दान|उपाय|पूजा|आरती|मंत्र|परामर्श|विजिट|वेबसाइट|remedy|diya|daan|puja|consult|visit)/i.test(
      lower,
    ) && !/(कुंडली|भाव|लग्न|गोचर|दोष|kundali|house|lagna)/i.test(lower);
  if (isPureRemedyOrCta) return [];
  if (/(मंगल|मांगलिक|mangal)/i.test(lower)) return [1, 4, 7, 8];
  if (/(शनि दोष|शनि|साढ़ेसाती|shani)/i.test(lower)) return [7, 10, 12];
  if (/(गुरु|बृहस्पति|guru)/i.test(lower)) return [2, 5, 9, 11];
  if (/(राहु|केतु|rahu|ketu|दोष|अशुभ ग्रह)/i.test(lower)) return [1, 7, 8];
  if (/(कुंडली|गोचर|दशा|ग्रह|kundali|graha|transit)/i.test(lower)) return [1, 7, 10];
  return [];
}

function inferAutoSceneTypeFromChunk(
  text: string,
  idx: number,
  total: number,
  isVedic: boolean,
): V3SceneType {
  const lower = text.toLowerCase();
  if (
    (idx === total - 1 && total >= 2) ||
    /(परामर्श|विजिट करें|वेबसाइट|visit|consult|subscribe|follow)/i.test(lower)
  ) {
    return 'cta_seal';
  }
  if (idx === 0) return 'cosmic_hook';

  if (isVedic) {
    // 1. Diya / Remedy / Daan / Puja first so Saturday/Shani remedies show Diya, not Kundali
    if (
      /(दीप प्रज्वलन|दीपक|पीपल|उपाय|काले तिल|तिल|दान|पूजा|पार्वती|कात्यायनी|मंत्र|यंत्र|कलश|आरती|हवन|सरसों|remedy|upay|puja|mantra|diya|daan|peepal)/i.test(
        lower,
      )
    ) {
      return idx % 2 === 0 ? 'sacred_flame' : 'temple_bells';
    }
    // 2. Obstacle / Struggle / Journey shots -> Editorial Seeker Silhouette stage
    if (
      /(व्यापार में बाधा|बाधा|बाधाएं|बाधाएँ|रुकावट|संघर्ष|रास्ता|आगे बढ़|मेहनत|यात्रा|पथ|सफर|चुनौती|कठिनाई|obstacle|struggle|journey|path|hurdle)/i.test(
        lower,
      )
    ) {
      return idx % 2 === 0 ? 'obstacle_lock' : 'acharya_wisdom';
    }
    // 3. Vivah / Marriage shots
    if (/(विवाह|जीवनसाथी|रिश्ता|मिलान|दांपत्य|शादी|marriage|vivah|milan)/i.test(lower)) {
      return 'divine_lotus';
    }
    // 4. Kundali / Graha / Dosh / Gochar shots
    if (
      /(कुंडली|सप्तम|भाव|ग्रह|दोष|अशुभ ग्रह|मंगल|मांगलिक|शनि|साढ़ेसाती|राहु|केतु|गोचर|दशा|लग्न|kundali|graha|dosh|transit)/i.test(
        lower,
      )
    ) {
      return idx % 2 === 0 ? 'kundali_zoom' : 'planet_transit';
    }
    if (/(धन|लक्ष्मी|व्यापार|लाभ|wealth|prosperity)/i.test(lower)) {
      return 'wealth_yantra';
    }
    return 'acharya_wisdom';
  }

  if (/(खतरा|सावधान|धोखा|स्कैम|फ्रॉड|warning|danger|scam|fraud|risk)/i.test(lower)) {
    return 'eclipse_shadow';
  }
  if (/(सुरक्षा|लॉक|पासवर्ड|प्राइवेसी|security|lock|shield|safe|privacy)/i.test(lower)) {
    return 'obstacle_lock';
  }
  if (/(एन्क्रिप्शन|कोड|डेटा|नेटवर्क|encrypt|code|data|network|cyber)/i.test(lower)) {
    return 'planet_transit';
  }
  if (/(बैंक|कार्ड|यूपीआई|पैसा|पेमेंट|bank|card|money|payment|growth)/i.test(lower)) {
    return 'growth_chart';
  }
  return 'acharya_wisdom';
}

/**
 * Audio-First Auto-Storyboard Sync:
 * Automatically splits any custom/manual narration script into clean visual shots,
 * auto-detects domain keywords/icons & Vedic houses per shot, and scales every shot duration
 * proportionally to match the exact decoded AudioBuffer.duration.
 */
export function buildAutoSyncedStoryboardFromNarration(params: {
  narration: string;
  audioDurationSec: number;
  brand: CreatorBrandProfile;
  topicHint?: string;
  existingDoc?: NormalizedStoryboardDoc;
}): NormalizedStoryboardDoc {
  const { narration, audioDurationSec, brand, topicHint, existingDoc } = params;
  const cleanFull = stripSsmlBreakTags(narration).replace(/\s+/g, ' ').trim();
  const safeAudioSec = Math.max(4, Number(audioDurationSec) || 30);
  const isVedic = brand.visualPreset === 'vedic_astrology';
  const isHindi =
    brand.language === 'hindi_devanagari' || /[\u0900-\u097F]/.test(cleanFull);

  // Split by natural Hindi/English sentence endings first
  const rawSentences = cleanFull
    .split(/(?<=[।.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Target ~4.8–5.5s per shot so pacing stays calm and readable
  const desiredShots = Math.max(3, Math.min(30, Math.round(safeAudioSec / 5.0)));
  let chunks: string[] = [];

  if (rawSentences.length >= desiredShots) {
    // Group sentences into desiredShots balanced buckets
    const perBucket = rawSentences.length / desiredShots;
    for (let i = 0; i < desiredShots; i++) {
      const start = Math.floor(i * perBucket);
      const end = i === desiredShots - 1 ? rawSentences.length : Math.floor((i + 1) * perBucket);
      const merged = rawSentences.slice(start, Math.max(start + 1, end)).join(' ').trim();
      if (merged) chunks.push(merged);
    }
  } else {
    // Split long sentences into natural ~10-14 word phrases so shots never stall
    const allWords = cleanFull.split(/\s+/).filter(Boolean);
    const wordsPerShot = Math.max(6, Math.ceil(allWords.length / desiredShots));
    for (let i = 0; i < allWords.length; i += wordsPerShot) {
      const part = allWords.slice(i, i + wordsPerShot).join(' ').trim();
      if (part) chunks.push(part);
    }
  }

  if (chunks.length === 0) {
    chunks = [cleanFull || (isHindi ? 'संपूर्ण जानकारी के लिए जुड़े रहें।' : 'Stay tuned for key insights.')];
  }

  const weights = chunks.map((c) => Math.max(6, c.length));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let cursorSec = 0;

  const existingScenes = existingDoc?.scenes || [];
  const draftScenes: Array<Partial<StoryboardSceneItem>> = chunks.map((chunk, idx) => {
    const isLast = idx === chunks.length - 1;
    const dur = isLast
      ? Math.max(1.5, Number((safeAudioSec - cursorSec).toFixed(1)))
      : Math.max(1.8, Number(((weights[idx] / totalWeight) * safeAudioSec).toFixed(1)));
    cursorSec = Number((cursorSec + dur).toFixed(1));

    const sceneType = inferAutoSceneTypeFromChunk(chunk, idx, chunks.length, isVedic);
    const styleMeta = V3_SCENE_STYLE_META[sceneType] || V3_SCENE_STYLE_META.cosmic_hook;
    const kicker = isVedic
      ? isHindi
        ? styleMeta.defaultKickerHi
        : styleMeta.defaultKickerEn
      : isHindi
        ? styleMeta.defaultUniversalKickerHi
        : styleMeta.defaultUniversalKickerEn;
    const caption = compactWords(chunk.replace(/[।.!?]/g, ''), 4, styleMeta.defaultCaptionHi).slice(
      0,
      34,
    );

    const preservedImage = existingScenes[idx]?.imageUrl;

    return {
      scene_type: sceneType,
      camera_move: V3_CAMERA_MOVES[idx % V3_CAMERA_MOVES.length],
      duration_sec: dur,
      durationSec: dur,
      kicker,
      title: kicker,
      caption,
      narration: chunk,
      elevenlabs_script: ensureSceneSsmlScript(chunk, undefined, idx, chunks.length, sceneType),
      houses:
        isVedic && (sceneType === 'kundali_zoom' || sceneType === 'planet_transit' || sceneType === 'cosmic_hook')
          ? inferVedicHousesFromText(chunk)
          : [],
      accent_keyword: isVedic ? inferAccentKeyword(`${chunk} ${topicHint || ''}`) : 'wealth',
      visual: sceneType,
      slices: [],
      ...(preservedImage ? { imageUrl: preservedImage } : {}),
    };
  });

  const normalizedScenes = enforceDiverseSceneVisuals(
    draftScenes,
    topicHint || existingDoc?.title || brand.brandName,
    brand.visualPreset,
  );

  // Re-lock exact proportional durations after diversity pass
  let accSec = 0;
  const finalScenes = normalizedScenes.map((sc, idx) => {
    const isLast = idx === normalizedScenes.length - 1;
    const dur = isLast
      ? Math.max(1.2, Number((safeAudioSec - accSec).toFixed(1)))
      : Math.max(1.5, Number(((weights[idx] / totalWeight) * safeAudioSec).toFixed(1)));
    accSec = Number((accSec + dur).toFixed(1));
    return {
      ...sc,
      duration_sec: dur,
      durationSec: dur,
    };
  });

  return {
    title: topicHint || existingDoc?.title || finalScenes[0]?.caption || brand.brandName,
    caption: finalScenes[0]?.caption || brand.brandName,
    visual: finalScenes[0]?.scene_type || 'cosmic_hook',
    language: brand.language,
    preset: brand.visualPreset,
    tone: resolveEffectiveToneLabel(brand),
    narration: cleanFull,
    elevenlabs_script: finalScenes.map((s) => s.elevenlabs_script).join(' ').trim() || cleanFull,
    brand: {
      name: brand.brandName,
      logoUrl: brand.logoUrl,
      cta: brand.websiteCta,
    },
    houses: finalScenes.find((s) => s.houses.length > 0)?.houses || [],
    slices: existingDoc?.slices || [],
    scenes: finalScenes,
  };
}

export function loadMp4StudioAutoFlowPrefs(): Mp4StudioAutoFlowPrefs {
  try {
    const raw = window.localStorage.getItem(STORAGE_AUTO_FLOW_KEY);
    if (!raw) return DEFAULT_MP4_STUDIO_AUTO_FLOW;
    const parsed = JSON.parse(raw) as Partial<Mp4StudioAutoFlowPrefs>;
    return {
      autoPopulateStudio:
        typeof parsed.autoPopulateStudio === 'boolean'
          ? parsed.autoPopulateStudio
          : DEFAULT_MP4_STUDIO_AUTO_FLOW.autoPopulateStudio,
      autoGenerateVoiceAndPreview: Boolean(parsed.autoGenerateVoiceAndPreview),
      autoRenderInChat: Boolean(parsed.autoRenderInChat),
    };
  } catch {
    return DEFAULT_MP4_STUDIO_AUTO_FLOW;
  }
}

export function saveMp4StudioAutoFlowPrefs(prefs: Mp4StudioAutoFlowPrefs): Mp4StudioAutoFlowPrefs {
  const sanitized: Mp4StudioAutoFlowPrefs = {
    autoPopulateStudio: Boolean(prefs.autoPopulateStudio),
    autoGenerateVoiceAndPreview: Boolean(prefs.autoGenerateVoiceAndPreview),
    autoRenderInChat: Boolean(prefs.autoRenderInChat),
  };
  try {
    window.localStorage.setItem(STORAGE_AUTO_FLOW_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage errors
  }
  emitStudioSyncEvent();
  return sanitized;
}

const STORAGE_FOOTER_HANDLE_KEY = 'omniflow_footer_handle_v1';

export function loadSavedBrandProfile(): CreatorBrandProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_BRAND_KEY);
    const savedFooter = window.localStorage.getItem(STORAGE_FOOTER_HANDLE_KEY);
    if (!raw) {
      return savedFooter !== null && savedFooter.trim().toLowerCase() !== '@mycreatorhandle'
        ? { ...DEFAULT_BRAND_PROFILE, websiteCta: savedFooter }
        : DEFAULT_BRAND_PROFILE;
    }
    const parsed = JSON.parse(raw) as Partial<CreatorBrandProfile>;
    const rawBrandName = typeof parsed.brandName === 'string' ? parsed.brandName.trim() : '';
    const isLegacyDefaultBrand =
      !rawBrandName ||
      rawBrandName.toLowerCase() === 'creator gyan studio' ||
      rawBrandName.toLowerCase() === 'my creator studio';
    const rawFooter =
      typeof parsed.websiteCta === 'string'
        ? parsed.websiteCta
        : savedFooter !== null
          ? savedFooter
          : DEFAULT_BRAND_PROFILE.websiteCta;
    return {
      brandName: isLegacyDefaultBrand ? DEFAULT_BRAND_PROFILE.brandName : rawBrandName,
      logoUrl: typeof parsed.logoUrl === 'string' ? parsed.logoUrl : '',
      websiteCta:
        rawFooter.trim().toLowerCase() !== '@mycreatorhandle'
          ? rawFooter
          : DEFAULT_BRAND_PROFILE.websiteCta,
      placementMode: BRAND_PLACEMENT_OPTIONS.some((o) => o.id === parsed.placementMode)
        ? (parsed.placementMode as BrandPlacementMode)
        : 'always_on',
      customBrandShots:
        typeof parsed.customBrandShots === 'string' ? parsed.customBrandShots : '',
      language: (parsed.language as ScriptLanguageId) || DEFAULT_BRAND_PROFILE.language,
      visualPreset:
        (parsed.visualPreset as string | undefined) === 'custom'
          ? 'custom_topic'
          : (parsed.visualPreset as VisualPresetId) || DEFAULT_BRAND_PROFILE.visualPreset,
      tone: (parsed.tone as VideoToneId) || DEFAULT_BRAND_PROFILE.tone,
      customTone: typeof parsed.customTone === 'string' ? parsed.customTone : '',
    };
  } catch {
    return DEFAULT_BRAND_PROFILE;
  }
}

export const BRAND_PROFILE_SYNC_EVENT = 'omniflow:brand-profile-sync';

export function saveBrandProfile(profile: CreatorBrandProfile): void {
  try {
    window.localStorage.setItem(STORAGE_BRAND_KEY, JSON.stringify(profile));
    window.localStorage.setItem(STORAGE_FOOTER_HANDLE_KEY, profile.websiteCta ?? '');
    window.dispatchEvent(new CustomEvent<CreatorBrandProfile>(BRAND_PROFILE_SYNC_EVENT, { detail: profile }));
  } catch {
    // ignore storage errors
  }
}

/**
 * Resolves the effective brand identity for canvas preview, cover thumbnail, and MP4 export.
 * Prefers imported storyboard `brand.name` / `brand.footerUrl` / `brand.cta` whenever the active
 * editor brand is still empty or at the default placeholder, and only falls back to
 * `"OmniFlow Studio"` / `"@omniflowstudio"` if both are completely empty or omitted.
 */
export function resolveEffectiveBlueprintBrand(
  brand: CreatorBrandProfile,
  storyboardBrand?: NormalizedStoryboardDoc['brand'] | null,
): CreatorBrandProfile {
  const isDefaultPlaceholderName = (val: string): boolean => {
    const low = val.trim().toLowerCase();
    return !low || low === 'omniflow studio' || low === 'my creator studio';
  };
  const isDefaultPlaceholderHandle = (val: string): boolean => {
    const low = val.trim().toLowerCase();
    return !low || low === '@omniflowstudio' || low === '@mycreatorhandle';
  };
  const sbName = typeof storyboardBrand?.name === 'string' ? storyboardBrand.name.trim() : '';
  const sbFooter =
    typeof storyboardBrand?.footerUrl === 'string' && storyboardBrand.footerUrl.trim()
      ? storyboardBrand.footerUrl.trim()
      : typeof storyboardBrand?.cta === 'string' && storyboardBrand.cta.trim()
        ? storyboardBrand.cta.trim()
        : '';
  const sbLogo =
    typeof storyboardBrand?.logo === 'string' && storyboardBrand.logo.trim()
      ? storyboardBrand.logo.trim()
      : typeof storyboardBrand?.logoUrl === 'string' && storyboardBrand.logoUrl.trim()
        ? storyboardBrand.logoUrl.trim()
        : '';
  const curName = (brand.brandName || '').trim();
  const curFooter = (brand.websiteCta || '').trim();
  const sbExplicitEmptyBrand = storyboardBrand?.explicitEmptyBrand === true;
  const sbExplicitEmptyFooter = storyboardBrand?.explicitEmptyFooter === true;
  const nextBrandName = sbExplicitEmptyBrand && !sbName
    ? ''
    : sbName && !isDefaultPlaceholderName(sbName) && isDefaultPlaceholderName(curName)
      ? sbName
      : curName || sbName || 'OmniFlow Studio';
  const nextWebsiteCta = sbExplicitEmptyFooter && !sbFooter
    ? ''
    : sbFooter && !isDefaultPlaceholderHandle(sbFooter) && isDefaultPlaceholderHandle(curFooter)
      ? sbFooter
      : curFooter || sbFooter || '@omniflowstudio';
  const nextLogoUrl = (brand.logoUrl || '').trim() || sbLogo;
  if (
    nextBrandName === brand.brandName &&
    nextWebsiteCta === brand.websiteCta &&
    nextLogoUrl === brand.logoUrl
  ) {
    return brand;
  }
  return {
    ...brand,
    brandName: nextBrandName,
    websiteCta: nextWebsiteCta,
    ...(nextLogoUrl ? { logoUrl: nextLogoUrl } : {}),
  };
}

export function loadSavedElevenLabsBridgeKey(): string {
  try {
    const dedicated = window.localStorage.getItem(STORAGE_ELEVENLABS_KEY_PERSIST);
    if (dedicated && dedicated.trim()) return dedicated.trim();
    const rawPrefs = window.localStorage.getItem(STORAGE_AUDIO_PREFS_KEY);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs) as Partial<RenderAudioPrefs>;
      if (typeof parsed.elevenLabsApiKey === 'string' && parsed.elevenLabsApiKey.trim()) {
        return parsed.elevenLabsApiKey.trim();
      }
    }
    return '';
  } catch {
    return '';
  }
}

export function saveElevenLabsBridgeKey(apiKey: string): string {
  const cleaned = apiKey.trim();
  if (!cleaned) return loadSavedElevenLabsBridgeKey();
  try {
    window.localStorage.setItem(STORAGE_ELEVENLABS_KEY_PERSIST, cleaned);
  } catch {
    // ignore storage errors
  }
  return cleaned;
}

export function clearElevenLabsBridgeKey(): void {
  try {
    window.localStorage.removeItem(STORAGE_ELEVENLABS_KEY_PERSIST);
    const rawPrefs = window.localStorage.getItem(STORAGE_AUDIO_PREFS_KEY);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs) as Partial<RenderAudioPrefs>;
      window.localStorage.setItem(
        STORAGE_AUDIO_PREFS_KEY,
        JSON.stringify({ ...parsed, elevenLabsApiKey: '', rememberLocalKey: false }),
      );
    }
  } catch {
    // ignore storage errors
  }
}

export function hasConfiguredGeminiApiKey(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem('omniflow_api_keys_v1');
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return false;
    return parsed.some(
      (entry) =>
        entry &&
        typeof entry === 'object' &&
        (entry as { enabled?: boolean }).enabled !== false &&
        typeof (entry as { apiKey?: unknown }).apiKey === 'string' &&
        (entry as { apiKey: string }).apiKey.trim().length > 10,
    );
  } catch {
    return false;
  }
}

export function resolvePreferredGeminiVoiceForGender(
  gender: 'male' | 'female' = 'male',
): GeminiVoiceName {
  return gender === 'female' ? 'Aoede' : 'Charon';
}

export function loadSavedAudioPrefs(): RenderAudioPrefs {
  ensureRemixSafeLocalStorageMigration();
  const persistedKey = loadSavedElevenLabsBridgeKey();
  const hasGeminiKey = hasConfiguredGeminiApiKey();
  const defaultPriorityMode: RenderAudioMode = persistedKey
    ? 'elevenlabs'
    : hasGeminiKey
      ? 'gemini_voice'
      : STUDIO_REMIX_SAFE_DEFAULTS.defaultAudioMode;

  try {
    const raw =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(STORAGE_AUDIO_PREFS_KEY)
        : null;
    if (!raw) {
      return {
        mode: defaultPriorityMode,
        localMp3File: 'latest',
        elevenLabsApiKey: persistedKey,
        elevenLabsVoiceId: '',
        rememberLocalKey: Boolean(persistedKey) || true,
        geminiVoice: 'Charon',
        geminiStylePrompt: '',
        freeHindiVoice: STUDIO_REMIX_SAFE_DEFAULTS.defaultFreeVoiceId,
      };
    }
    const parsed = JSON.parse(raw) as Partial<RenderAudioPrefs>;
    const validModes: RenderAudioMode[] = [
      'elevenlabs',
      'gemini_voice',
      'free_hindi_voice',
      'upload_audio',
      'silent',
    ];
    const effectiveElevenKey =
      persistedKey || (typeof parsed.elevenLabsApiKey === 'string' ? parsed.elevenLabsApiKey.trim() : '');
    // Automatically migrate any legacy port-8765 'local_mp3' preference and never trap a fresh remixed account on a key-gated mode without keys
    let mode: RenderAudioMode = validModes.includes(parsed.mode as RenderAudioMode)
      ? (parsed.mode as RenderAudioMode)
      : defaultPriorityMode;
    if (mode === 'elevenlabs' && !effectiveElevenKey) {
      mode = hasGeminiKey ? 'gemini_voice' : STUDIO_REMIX_SAFE_DEFAULTS.defaultAudioMode;
    } else if (mode === 'gemini_voice' && !hasGeminiKey) {
      mode = STUDIO_REMIX_SAFE_DEFAULTS.defaultAudioMode;
    }

    const freeVoice: FreeHindiVoiceId =
      (parsed.freeHindiVoice as FreeHindiVoiceId) || STUDIO_REMIX_SAFE_DEFAULTS.defaultFreeVoiceId;
    const defaultGeminiVoiceForPersona: GeminiVoiceName =
      freeVoice === 'hi_swara_natural' ? 'Aoede' : 'Charon';

    return {
      mode,
      localMp3File:
        typeof parsed.localMp3File === 'string' && parsed.localMp3File.trim()
          ? parsed.localMp3File
          : 'latest',
      elevenLabsApiKey: effectiveElevenKey,
      elevenLabsVoiceId: typeof parsed.elevenLabsVoiceId === 'string' ? parsed.elevenLabsVoiceId : '',
      rememberLocalKey: persistedKey ? true : parsed.rememberLocalKey !== false,
      geminiVoice: (parsed.geminiVoice as GeminiVoiceName) || defaultGeminiVoiceForPersona,
      geminiStylePrompt:
        typeof parsed.geminiStylePrompt === 'string' ? parsed.geminiStylePrompt : '',
      freeHindiVoice: freeVoice,
    };
  } catch {
    return {
      mode: defaultPriorityMode,
      localMp3File: 'latest',
      elevenLabsApiKey: persistedKey,
      elevenLabsVoiceId: '',
      rememberLocalKey: true,
      geminiVoice: 'Charon',
      geminiStylePrompt: '',
      freeHindiVoice: STUDIO_REMIX_SAFE_DEFAULTS.defaultFreeVoiceId,
    };
  }
}

export function saveAudioPrefs(prefs: RenderAudioPrefs): void {
  try {
    // Never overwrite or wipe an existing saved ElevenLabs key with an empty string during re-renders.
    const existingPersistedKey = loadSavedElevenLabsBridgeKey();
    const cleanedIncoming = prefs.elevenLabsApiKey.trim();
    let effectiveStoredKey = existingPersistedKey;
    if (cleanedIncoming && prefs.rememberLocalKey) {
      window.localStorage.setItem(STORAGE_ELEVENLABS_KEY_PERSIST, cleanedIncoming);
      effectiveStoredKey = cleanedIncoming;
    }

    const toStore: RenderAudioPrefs = {
      ...prefs,
      elevenLabsApiKey: effectiveStoredKey,
    };
    window.localStorage.setItem(STORAGE_AUDIO_PREFS_KEY, JSON.stringify(toStore));
  } catch {
    // ignore storage errors
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  if (!blob || blob.size === 0) {
    throw new Error('Audio file is empty (0 bytes). Please generate or upload valid audio first.');
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to encode audio payload.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read audio file for upload.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Resolves the best ElevenLabs voice automatically when the user leaves Voice ID blank:
 * fetches GET /v1/voices with the saved API key and chooses a clean multilingual/Hindi-capable
 * or user-cloned voice, falling back safely to Rachel (21m00Tcm4TlvDq8ikWAM) if offline.
 */
export async function resolveElevenLabsVoiceAuto(
  apiKey: string,
  customVoiceId?: string,
): Promise<ResolvedElevenLabsVoice> {
  const cleanCustom = (customVoiceId || '').trim();
  if (cleanCustom) {
    return {
      voiceId: cleanCustom,
      voiceName: `Custom Voice (${cleanCustom.slice(0, 10)})`,
      source: 'custom',
      modelId: 'eleven_multilingual_v2',
    };
  }

  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      voiceId: ELEVENLABS_FALLBACK_VOICE_ID,
      voiceName: ELEVENLABS_FALLBACK_VOICE_NAME,
      source: 'fallback',
      modelId: 'eleven_multilingual_v2',
    };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    const resp = await fetch('https://api.elevenlabs.io/v1/voices', {
      method: 'GET',
      headers: {
        'xi-api-key': cleanKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (resp.ok) {
      const data = (await resp.json()) as {
        voices?: Array<{
          voice_id?: string;
          name?: string;
          category?: string;
          description?: string;
          labels?: Record<string, string>;
        }>;
      };
      const voices = Array.isArray(data.voices) ? data.voices.filter((v) => v.voice_id) : [];
      if (voices.length > 0) {
        const preferredNames = ['rachel', 'george', 'aria', 'sarah', 'adam', 'roger', 'charlie'];
        const scoreVoice = (v: (typeof voices)[number]): number => {
          let score = 0;
          const nameLower = (v.name || '').toLowerCase();
          const descLower = `${v.description || ''} ${Object.values(v.labels || {}).join(' ')}`.toLowerCase();
          if (v.category === 'cloned' || v.category === 'generated') score += 25;
          if (/hindi|indian|multilingual|narrat|clear|warm/.test(descLower)) score += 30;
          const idx = preferredNames.findIndex((p) => nameLower.includes(p));
          if (idx !== -1) score += 20 - idx;
          return score;
        };
        const sorted = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
        const best = sorted[0];
        if (best?.voice_id) {
          return {
            voiceId: best.voice_id,
            voiceName: best.name ? `${best.name} (Auto)` : 'ElevenLabs Auto Voice',
            source: 'api_auto',
            modelId: 'eleven_v3',
          };
        }
      }
    }
  } catch {
    // Offline/CORS fallback below
  }

  return {
    voiceId: ELEVENLABS_FALLBACK_VOICE_ID,
    voiceName: ELEVENLABS_FALLBACK_VOICE_NAME,
    source: 'fallback',
    modelId: 'eleven_multilingual_v2',
  };
}

/**
 * Synthesizes ElevenLabs audio using best available model cascade:
 * eleven_v3 -> eleven_multilingual_v2 -> eleven_turbo_v2_5, ensuring non-empty MP3 output.
 */
export async function synthesizeElevenLabsBridgeAudio(params: {
  apiKey: string;
  text: string;
  customVoiceId?: string;
  signal?: AbortSignal;
}): Promise<AttachedRenderAudio & { resolvedVoice: ResolvedElevenLabsVoice }> {
  const cleanKey = params.apiKey.trim();
  const cleanText = sanitizeScriptForTts(params.text, { preserveSsmlBreaks: false });
  if (!cleanKey) {
    throw new Error('ElevenLabs API key is required. Save your key first or switch audio mode.');
  }
  if (!cleanText) {
    throw new Error('Narration script is empty. Enter narration text before generating voice.');
  }

  const resolvedVoice = await resolveElevenLabsVoiceAuto(cleanKey, params.customVoiceId);
  let lastError = 'ElevenLabs audio synthesis failed.';

  for (const modelId of ELEVENLABS_MODEL_CASCADE) {
    try {
      const resp = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(resolvedVoice.voiceId)}`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': cleanKey,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          body: JSON.stringify({
            text: cleanText,
            model_id: modelId,
            voice_settings: {
              stability: 0.5,
              similarity_boost: 0.75,
            },
          }),
          signal: params.signal,
        },
      );

      if (!resp.ok) {
        let detail = `HTTP ${resp.status}`;
        try {
          const errJson = (await resp.json()) as {
            detail?: string | { message?: string; status?: string };
          };
          if (typeof errJson.detail === 'string') {
            detail = errJson.detail;
          } else if (errJson.detail?.message) {
            detail = errJson.detail.message;
          }
        } catch {
          // ignore body parse failure
        }
        lastError = `ElevenLabs (${modelId}): ${detail}`;
        // Retry next model in cascade if this model is unsupported/unavailable on the account
        if ([400, 404, 422].includes(resp.status)) {
          continue;
        }
        // Auth or quota errors should surface immediately
        throw new Error(lastError);
      }

      const blob = await resp.blob();
      if (!blob || blob.size === 0) {
        lastError = `ElevenLabs (${modelId}) returned empty audio (0 bytes).`;
        continue;
      }

      const finalResolved: ResolvedElevenLabsVoice = {
        ...resolvedVoice,
        modelId,
      };

      return {
        source: 'elevenlabs',
        blob,
        fileName: `elevenlabs_${Date.now()}.mp3`,
        mimeType: blob.type || 'audio/mpeg',
        sizeBytes: blob.size,
        label: `${finalResolved.voiceName} · ${modelId}`,
        voiceId: finalResolved.voiceId,
        voiceName: finalResolved.voiceName,
        modelId,
        resolvedVoice: finalResolved,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof Error) {
        lastError = err.message;
        // Stop cascade on explicit auth/quota failures
        if (/401|402|403|quota|unauthorized|invalid_api_key/i.test(err.message)) {
          throw err;
        }
      }
    }
  }

  throw new Error(lastError);
}

export function createStarterStoryboard(
  brand: CreatorBrandProfile,
  topicOverride?: string,
): NormalizedStoryboardDoc {
  const preset = getVisualPresetById(brand.visualPreset);
  const isVedic = brand.visualPreset === 'vedic_astrology';
  const isHindi = brand.language === 'hindi_devanagari';
  const topic = (topicOverride || preset.sampleTopic).trim();

  const trimAtWordBoundary = (text: string, maxLen: number) => {
    if (text.length <= maxLen) return text;
    const sliced = text.slice(0, maxLen);
    const lastSpace = sliced.lastIndexOf(' ');
    return (lastSpace >= Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced).trim();
  };
  const introTitle = trimAtWordBoundary(topic, isHindi ? 42 : 46);

  const ctaTarget =
    brand.hideBrandBadge === true ? '' : brand.websiteCta.trim();
  const brandTitleShort =
    brand.hideBrandBadge === true ? '' : brand.brandName.trim();
  const accent: V3AccentKeyword = isVedic ? inferAccentKeyword(topic) : 'budh';
  const primaryHouses = isVedic
    ? preset.defaultHouses.length > 0
      ? [...preset.defaultHouses]
      : [1, 5, 9]
    : [];

  let rawScenes: Array<Partial<StoryboardSceneItem>>;

  if (isVedic) {
    rawScenes = isHindi
      ? [
          {
            scene_type: 'cosmic_hook',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'गुप्त ज्योतिष सूत्र',
            caption: 'भाग्य का बड़ा संकेत',
            narration: `क्या आप जानते हैं... ${topic} आपके जीवन की दिशा शांति से कैसे बदलता है?`,
            elevenlabs_script: `क्या आप जानते हैं... <break time="0.5s" /> ${topic} आपके जीवन की दिशा शांति से कैसे बदलता है?`,
            houses: primaryHouses,
            accent_keyword: accent,
            slices: preset.defaultSlices.map((s) => ({ ...s })),
          },
          {
            scene_type: 'kundali_zoom',
            camera_move: 'pan_right',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'कुंडली विश्लेषण',
            caption: 'मुख्य भावों का रहस्य',
            narration: 'आपकी जन्म कुंडली के प्रमुख भाव — द्वितीय, दशम और एकादश — सच्चा कारण दिखाते हैं।',
            elevenlabs_script: 'आपकी जन्म कुंडली के प्रमुख भाव — द्वितीय, दशम और एकादश — सच्चा कारण दिखाते हैं।',
            houses: [2, 10, 11],
            accent_keyword: accent,
          },
          {
            scene_type: 'planet_transit',
            camera_move: 'zoom_out',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'ग्रह गोचर प्रभाव',
            caption: 'समय का सूक्ष्म मोड़',
            narration: 'जब प्रमुख ग्रह राशि बदलते हैं... तब कर्म और धन का संतुलन तुरंत प्रभावित होता है।',
            elevenlabs_script: 'जब प्रमुख ग्रह राशि बदलते हैं... <break time="0.5s" /> तब कर्म और धन का संतुलन तुरंत प्रभावित होता है।',
            houses: [1, 7, 10],
            accent_keyword: accent,
          },
          {
            scene_type: 'obstacle_lock',
            camera_move: 'pan_left',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'छिपी हुई बाधा',
            caption: 'मेहनत फिर भी रुकावट',
            narration: 'इसी कारण सच्चे परिश्रम के बाद भी... बनते अवसर आखिरी क्षण में अटक जाते हैं!',
            elevenlabs_script: 'इसी कारण सच्चे परिश्रम के बाद भी... बनते अवसर आखिरी क्षण में अटक जाते हैं!',
            houses: [6, 8, 12],
            accent_keyword: accent,
          },
          {
            scene_type: 'acharya_wisdom',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'आचार्य मार्गदर्शन',
            caption: 'शास्त्रों का सटीक सार',
            narration: 'वैदिक शास्त्र कहते हैं — ग्रहों की पीड़ा भय से नहीं, बल्कि सही अनुशासन से शांत होती है।',
            elevenlabs_script: 'वैदिक शास्त्र कहते हैं — <break time="0.5s" /> ग्रहों की पीड़ा भय से नहीं, बल्कि सही अनुशासन से शांत होती है।',
            houses: [5, 9],
            accent_keyword: accent,
          },
          {
            scene_type: 'sacred_flame',
            camera_move: 'zoom_out',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'अचूक वैदिक उपाय',
            caption: 'प्रातः शुद्ध घी दीपक',
            narration: 'प्रथम सरल उपाय — प्रतिदिन प्रातः शुद्ध मन से दीपक जलाकर अपने इष्ट का स्मरण करें।',
            elevenlabs_script: '<break time="0.5s" /> प्रथम सरल उपाय — प्रतिदिन प्रातः शुद्ध मन से दीपक जलाकर अपने इष्ट का स्मरण करें।',
            houses: [1, 9],
            accent_keyword: accent,
          },
          {
            scene_type: 'wealth_yantra',
            camera_move: 'pan_right',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'धन वृद्धि योग',
            caption: 'लक्ष्मी प्रवाह का मार्ग',
            narration: 'गुरुवार को पीले फल या चने की दाल दान करने से... स्थिर समृद्धि का द्वार खुलता है।',
            elevenlabs_script: 'गुरुवार को पीले फल या चने की दाल दान करने से... <break time="0.5s" /> स्थिर समृद्धि का द्वार खुलता है।',
            houses: [2, 7, 10, 11],
            accent_keyword: 'wealth',
          },
          {
            scene_type: 'cta_seal',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: brandTitleShort.slice(0, 22),
            caption: 'संपूर्ण कुंडली विश्लेषण',
            narration: 'सटीक कुंडली विश्लेषण के लिए आज ही जुड़ें!',
            elevenlabs_script: '<break time="0.5s" /> सटीक कुंडली विश्लेषण के लिए आज ही जुड़ें!',
            houses: [],
            accent_keyword: accent,
          },
        ]
      : [
          {
            scene_type: 'cosmic_hook',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Vedic Formula',
            caption: 'Watch This Shift',
            narration: `Have you ever noticed... how ${topic} quietly reshapes your momentum when timing aligns?`,
            elevenlabs_script: `Have you ever noticed... <break time="0.5s" /> how ${topic} quietly reshapes your momentum when timing aligns?`,
            houses: [...preset.defaultHouses],
            accent_keyword: accent,
            slices: preset.defaultSlices.map((s) => ({ ...s })),
          },
          {
            scene_type: 'kundali_zoom',
            camera_move: 'pan_right',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Kundali Blueprint',
            caption: 'Hidden Houses Align',
            narration: 'When you examine your core birth chart houses — every hidden signal becomes unmistakably clear.',
            elevenlabs_script: 'When you examine your core birth chart houses — every hidden signal becomes unmistakably clear.',
            houses: [2, 10, 11],
            accent_keyword: accent,
          },
          {
            scene_type: 'planet_transit',
            camera_move: 'zoom_out',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Planetary Timing',
            caption: 'Orbit Shifts Balance',
            narration: 'Subtle shifts in planetary transits alter outcomes deeply — acting with awareness multiplies effort.',
            elevenlabs_script: 'Subtle shifts in planetary transits alter outcomes deeply — <break time="0.5s" /> acting with awareness multiplies effort.',
            houses: [1, 7, 10],
            accent_keyword: accent,
          },
          {
            scene_type: 'obstacle_lock',
            camera_move: 'pan_left',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Hidden Blocker',
            caption: 'Why Progress Stalls',
            narration: 'That is why sincere hard work often stalls right before a meaningful breakthrough arrives!',
            elevenlabs_script: 'That is why sincere hard work often stalls right before a meaningful breakthrough arrives!',
            houses: [6, 8, 12],
            accent_keyword: accent,
          },
          {
            scene_type: 'acharya_wisdom',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Vedic Wisdom',
            caption: 'Clarity Over Rush',
            narration: 'True Vedic mastery is never hurried — calm discipline applied in sequence brings lasting peace.',
            elevenlabs_script: 'True Vedic mastery is never hurried — <break time="0.5s" /> calm discipline applied in sequence brings lasting peace.',
            houses: [5, 9],
            accent_keyword: accent,
          },
          {
            scene_type: 'sacred_flame',
            camera_move: 'zoom_out',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Daily Ritual',
            caption: 'Begin With Stillness',
            narration: 'Start every morning in quiet devotion — light a lamp and align your intention calmly.',
            elevenlabs_script: '<break time="0.5s" /> Start every morning in quiet devotion — light a lamp and align your intention calmly.',
            houses: [1, 9],
            accent_keyword: accent,
          },
          {
            scene_type: 'wealth_yantra',
            camera_move: 'pan_right',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Prosperity Path',
            caption: 'Steady Abundance',
            narration: 'Practice gratitude and mindful charity consistently — sustainable prosperity naturally follows.',
            elevenlabs_script: 'Practice gratitude and mindful charity consistently — <break time="0.5s" /> sustainable prosperity naturally follows.',
            houses: [2, 7, 10, 11],
            accent_keyword: 'wealth',
          },
          {
            scene_type: 'cta_seal',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: brandTitleShort.slice(0, 22),
            caption: ctaTarget || brandTitleShort,
            narration: ctaTarget
              ? `Save this guide and explore deeper personal Kundali insights anytime at ${ctaTarget}!`
              : `Save this guide and follow ${brandTitleShort} for deeper personal Kundali insights!`,
            elevenlabs_script: ctaTarget
              ? `<break time="0.5s" /> Save this guide and explore deeper personal Kundali insights anytime at ${ctaTarget}!`
              : `<break time="0.5s" /> Save this guide and follow ${brandTitleShort} for deeper personal Kundali insights!`,
            houses: [],
            accent_keyword: accent,
          },
        ];
  } else {
    // Clean, strictly non-astrology Universal 3D starter storyboard
    rawScenes = isHindi
      ? [
          {
            scene_type: 'cosmic_hook',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'रोचक शुरुआत',
            caption: 'असली कहानी जानें',
            narration: `क्या आप जानते हैं... ${topic} की असली कहानी और इसके पीछे का बड़ा सच क्या है?`,
            elevenlabs_script: `क्या आप जानते हैं... <break time="0.5s" /> ${topic} की असली कहानी और इसके पीछे का बड़ा सच क्या है?`,
            houses: [],
            accent_keyword: 'budh',
            slices: preset.defaultSlices.map((s) => ({ ...s })),
          },
          {
            scene_type: 'growth_chart',
            camera_move: 'pan_right',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'शुरुआती दौर',
            caption: 'कहाँ से शुरू हुआ',
            narration: 'शुरुआत में किसी ने नहीं सोचा था — एक छोटा सा विचार आगे चलकर इतना बड़ा बदलाव लाएगा।',
            elevenlabs_script: 'शुरुआत में किसी ने नहीं सोचा था — एक छोटा सा विचार आगे चलकर इतना बड़ा बदलाव लाएगा।',
            houses: [],
            accent_keyword: 'budh',
          },
          {
            scene_type: 'eclipse_shadow',
            camera_move: 'zoom_out',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'बड़ा मोड़',
            caption: 'सोच बदल गई',
            narration: 'जब पुरानी सीमाएँ टूटीं, तब पूरे क्षेत्र में काम करने का तरीका हमेशा के लिए बदल गया।',
            elevenlabs_script: 'जब पुरानी सीमाएँ टूटीं, <break time="0.5s" /> तब पूरे क्षेत्र में काम करने का तरीका हमेशा के लिए बदल गया।',
            houses: [],
            accent_keyword: 'budh',
          },
          {
            scene_type: 'obstacle_lock',
            camera_move: 'pan_left',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'बड़ी चुनौती',
            caption: 'रास्ते की रुकावट',
            narration: 'लेकिन यह सफर आसान नहीं था — हर कदम पर बड़ी तकनीकी और व्यावहारिक चुनौतियाँ सामने थीं!',
            elevenlabs_script: 'लेकिन यह सफर आसान नहीं था — हर कदम पर बड़ी तकनीकी और व्यावहारिक चुनौतियाँ सामने थीं!',
            houses: [],
            accent_keyword: 'budh',
          },
          {
            scene_type: 'sacred_flame',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'नया आविष्कार',
            caption: 'क्रांतिकारी कदम',
            narration: 'लगातार प्रयोग और सही रणनीति ने — असंभव दिखने वाले लक्ष्य को हकीकत में बदल दिया।',
            elevenlabs_script: 'लगातार प्रयोग और सही रणनीति ने — <break time="0.5s" /> असंभव दिखने वाले लक्ष्य को हकीकत में बदल दिया।',
            houses: [],
            accent_keyword: 'wealth',
          },
          {
            scene_type: 'acharya_wisdom',
            camera_move: 'zoom_out',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'मुख्य सीख',
            caption: 'सबसे बड़ा सबक',
            narration: 'इस पूरी यात्रा से एक साफ़ बात पता चलती है — सही समय पर उठाया कदम इतिहास रचता है।',
            elevenlabs_script: '<break time="0.5s" /> इस पूरी यात्रा से एक साफ़ बात पता चलती है — सही समय पर उठाया कदम इतिहास रचता है।',
            houses: [],
            accent_keyword: 'budh',
          },
          {
            scene_type: 'divine_lotus',
            camera_move: 'pan_right',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'आज का प्रभाव',
            caption: 'भविष्य की दिशा',
            narration: 'आज हम हर दिन इसके नतीजे देखते हैं, और आने वाला समय इसे और आगे ले जाएगा।',
            elevenlabs_script: 'आज हम हर दिन इसके नतीजे देखते हैं, <break time="0.5s" /> और आने वाला समय इसे और आगे ले जाएगा।',
            houses: [],
            accent_keyword: 'wealth',
          },
          {
            scene_type: 'cta_seal',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: brandTitleShort.slice(0, 22),
            caption: ctaTarget || brandTitleShort,
            narration: ctaTarget
              ? `ऐसी ही रोचक कहानियों और सटीक जानकारी के लिए अभी जुड़ें — ${ctaTarget}!`
              : `ऐसी ही रोचक कहानियों और सटीक जानकारी के लिए ${brandTitleShort} से अभी जुड़ें!`,
            elevenlabs_script: ctaTarget
              ? `<break time="0.5s" /> ऐसी ही रोचक कहानियों और सटीक जानकारी के लिए अभी जुड़ें — ${ctaTarget}!`
              : `<break time="0.5s" /> ऐसी ही रोचक कहानियों और सटीक जानकारी के लिए ${brandTitleShort} से अभी जुड़ें!`,
            houses: [],
            accent_keyword: 'budh',
          },
        ]
      : [
          {
            scene_type: 'cosmic_hook',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Spotlight Hook',
            caption: 'The Real Story',
            narration: `Have you ever wondered... what actually happened behind ${topic} and why it matters today?`,
            elevenlabs_script: `Have you ever wondered... <break time="0.5s" /> what actually happened behind ${topic} and why it matters today?`,
            houses: [],
            accent_keyword: 'budh',
            slices: preset.defaultSlices.map((s) => ({ ...s })),
          },
          {
            scene_type: 'growth_chart',
            camera_move: 'pan_right',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'The Origin',
            caption: 'How It Began',
            narration: 'At the very beginning — almost nobody predicted how quickly this simple idea would scale.',
            elevenlabs_script: 'At the very beginning — almost nobody predicted how quickly this simple idea would scale.',
            houses: [],
            accent_keyword: 'budh',
          },
          {
            scene_type: 'eclipse_shadow',
            camera_move: 'zoom_out',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Turning Point',
            caption: 'Everything Shifted',
            narration: 'One bold breakthrough changed the old rules completely — opening a brand new chapter.',
            elevenlabs_script: 'One bold breakthrough changed the old rules completely — <break time="0.5s" /> opening a brand new chapter.',
            houses: [],
            accent_keyword: 'budh',
          },
          {
            scene_type: 'obstacle_lock',
            camera_move: 'pan_left',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'The Challenge',
            caption: 'Hidden Roadblocks',
            narration: 'Of course, the journey was never effortless — real obstacles nearly stopped progress cold!',
            elevenlabs_script: 'Of course, the journey was never effortless — real obstacles nearly stopped progress cold!',
            houses: [],
            accent_keyword: 'budh',
          },
          {
            scene_type: 'sacred_flame',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Key Innovation',
            caption: 'Smart Execution',
            narration: 'Steady iteration and sharp execution turned a fragile prototype into a lasting standard.',
            elevenlabs_script: 'Steady iteration and sharp execution turned a fragile prototype into a lasting standard.',
            houses: [],
            accent_keyword: 'wealth',
          },
          {
            scene_type: 'acharya_wisdom',
            camera_move: 'zoom_out',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Core Takeaway',
            caption: 'Why It Worked',
            narration: 'The biggest lesson here is clear — solving a real human problem beats hype every single time.',
            elevenlabs_script: '<break time="0.5s" /> The biggest lesson here is clear — solving a real human problem beats hype every single time.',
            houses: [],
            accent_keyword: 'budh',
          },
          {
            scene_type: 'divine_lotus',
            camera_move: 'pan_right',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: 'Modern Impact',
            caption: 'What Comes Next',
            narration: 'We still feel the ripple effects every single day — and the next decade looks even faster.',
            elevenlabs_script: 'We still feel the ripple effects every single day — <break time="0.5s" /> and the next decade looks even faster.',
            houses: [],
            accent_keyword: 'wealth',
          },
          {
            scene_type: 'cta_seal',
            camera_move: 'zoom_in',
            duration_sec: 3.8,
            durationSec: 3.8,
            kicker: brandTitleShort.slice(0, 22),
            caption: ctaTarget || brandTitleShort,
            narration: ctaTarget
              ? `Follow and explore more crisp explainers and real stories anytime at ${ctaTarget}!`
              : `Follow ${brandTitleShort} for more crisp explainers and real stories!`,
            elevenlabs_script: ctaTarget
              ? `<break time="0.5s" /> Follow and explore more crisp explainers and real stories anytime at ${ctaTarget}!`
              : `<break time="0.5s" /> Follow ${brandTitleShort} for more crisp explainers and real stories!`,
            houses: [],
            accent_keyword: 'budh',
          },
        ];
  }

  const scenes = enforceDiverseSceneVisuals(rawScenes, topic, brand.visualPreset);
  const narration = scenes.map((s) => s.narration).join(' ').trim();
  const elevenlabs_script = scenes.map((s) => s.elevenlabs_script).join(' ').trim();

  return {
    schemaVersion: 'omniflow-master-blueprint-v5',
    title: introTitle,
    caption: scenes[0].caption,
    visual: scenes[0].scene_type,
    language: brand.language,
    preset: brand.visualPreset,
    tone: resolveEffectiveToneLabel(brand),
    narration,
    elevenlabs_script,
    brand: {
      name: brand.brandName.trim() || DEFAULT_BRAND_PROFILE.brandName,
      logoUrl: brand.logoUrl.trim(),
      cta: brand.websiteCta.trim(),
    },
    houses: isVedic ? [...preset.defaultHouses] : [],
    slices: preset.defaultSlices.map((s) => ({ ...s })),
    scenes,
  };
}

/**
 * Converts any chat reply (plain script, bullet points, story, or JSON block)
 * into a validated, auto-repaired storyboard JSON document ready for MP4 Studio.
 */
export function buildStoryboardFromChatText(
  rawText: string,
  topicHint: string,
  brand: CreatorBrandProfile,
): NormalizedStoryboardDoc {
  const trimmed = rawText.trim();
  const preset = getVisualPresetById(brand.visualPreset);
  const toneLabel = resolveEffectiveToneLabel(brand);

  // If the chat reply already contains structured JSON (fenced ```json, unclosed ```json, or inline object/array),
  // parse, validate & repair EVERY shot individually and NEVER fall through to plain-text line splitting!
  const looksLikeJsonPayload = looksLikeBlueprintJsonPayload(trimmed);
  if (looksLikeJsonPayload) {
    const attempt = validateAndRepairStoryboardJson(trimmed, brand);
    if (attempt.ok && attempt.normalized.scenes.length > 0) {
      return attempt.normalized;
    }
    // Hard safety fallback: even if JSON was severely broken/truncated, salvage ONLY spoken narration/caption
    // values from the JSON fields and NEVER let raw JSON keys/braces enter narration or subtitles!
    const salvagedScenes = salvageSpokenShotsFromBrokenJson(trimmed, brand);
    if (salvagedScenes && salvagedScenes.scenes.length > 0) {
      return salvagedScenes;
    }
  }

  // Strip code blocks (both closed and unclosed ```json blocks) and emojis while keeping prosody/speaker tags intact
  const EMOJI_CLEAN_RE = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;
  const rawPreserved = trimmed
    .replace(/```[\s\S]*?```/g, '')
    .replace(/```(?:json|js|ts|javascript|typescript)?[\s\S]*$/gi, '')
    .replace(EMOJI_CLEAN_RE, '')
    .replace(/\r\n/g, '\n')
    .trim();

  const STAGE_ONLY_PREFIX =
    /^(?:\*\*|__)?(?:visuals?|b-?roll|camera(?:\s*move)?|lighting|music|bgm|sfx|sound\s*effects?|audio\s*cue|transition|editing\s*note|image\s*prompt|animation|style\s*note|note|tip|hashtags?|tags?|description|pacing|ऑन-?स्क्रीन|विजुअल|दृश्य\s*निर्देश|म्यूजिक|बैकग्राउंड)(?:\*\*|__)?\s*[:\-–—]/i;
  const VISUAL_CUE_PREFIX =
    /^(?:\*\*|__)?(?:visuals?|b-?roll|scene\s*visual|visual\s*description|विजुअल|दृश्य(?:\s*निर्देश)?)(?:\*\*|__)?\s*[:\-–—]\s*/i;
  const CAPTION_PREFIX =
    /^(?:\*\*|__)?(?:on-?screen\s*text|screen[\s_]*text|text\s*on\s*screen|visual\s*text|caption|headline|title|overlay\s*text|hook\s*text)(?:\*\*|__)?\s*[:\-–—]\s*/i;
  const VOICEOVER_PREFIX =
    /^(?:\*\*|__)?(?:voice\s*over|voiceover|vo|narration|narrator|script|spoken|dialogue|audio|host|acharya|वॉइसओवर|नरेशन|स्क्रिप्ट|डायलॉग|ऑडियो)(?:\*\*|__)?\s*[:\-–—]\s*/i;
  const SHOT_HEADER_LINE =
    /^(?:#{1,4}\s*)?(?:\*\*|__)?(?:\[?\s*\d{1,2}:\d{2}\s*(?:[-–—to]+\s*\d{1,2}:\d{2})?\s*\]?|(?:shot|scene|beat|part|act|step|section|शॉट|सीन|दृश्य|भाग)\s*#?\s*\d+|(?:hook|intro|opening|problem|body|solution|remedy|twist|climax|cta|outro|closing|conclusion|हुक|शुरुआत|उपाय|निष्कर्ष)\b[^.!।?\n]{0,36})(?:\*\*|__)?(?:\s*[:\-–—]\s*(.*))?$/i;
  const SPEAKER_TAG_RE =
    /^(?:\*\*|__)?(?:\[\s*(female|male|swara|madhur|acharya|pandit)\s*\]|(female|male|swara|madhur|महिला|पुरुष|स्वरा|मधुर)\s*[:\-–—])(?:\*\*|__)?\s*/i;
  const NON_SPOKEN_PAREN_RE =
    /\(\s*(?:(?:the\s+)?hook|intro(?:duction)?|outro|closing|conclusion(?:\s*(?:&|and)\s*cta)?|cta|call\s*to\s*action|body|remedy|solution|problem|twist|climax|visuals?[^)]*|camera[^)]*|sfx[^)]*|bgm[^)]*|music[^)]*|audio[^)]*|pause|beat|slowly|calm(?:ly)?|dramatic(?:ally)?|softly|voice\s*over|voiceover|narrator|narration|scene\s*\d*[^)]*|shot\s*\d*[^)]*|part\s*\d*[^)]*|\d{1,2}:\d{2}(?:\s*[-–—to]+\s*\d{1,2}:\d{2})?)\s*\)/gi;

  // Strictly reject AI conversational intro/outro chatter & OmniFlow/MP4 technical jargon
  const isAssistantMetaOrJargonLine = (text: string): boolean => {
    const t = text.replace(/[*`>#]/g, '').trim();
    if (!t) return true;
    if (
      /^(?:पंडित\s*जी\b|नमस्ते\s+पंडित\s*जी|आचार्य\s*जी\b|बिल्कुल\b|जरूर\b|हाँ\s*,?\s*यह|यह\s+रही\s+आपकी|यह\s+एक\s+(?:बेहद|शानदार|वायरल|प्रभावशाली|जबरदस्त|संपूर्ण|छोटी|पूरी)?\s*.*(?:स्क्रिप्ट|वीडियो|रील|शॉर्ट)|मैंने\s+इस\s+स्क्रिप्ट|इस\s+स्क्रिप्ट\s+को\s+(?:मैंने|हमने|पूरी\s+तरह|विशेष)|नीचे\s+दी\s+गई\s+स्क्रिप्ट|यहाँ\s+आपकी\s+स्क्रिप्ट|here(?:'s|\s+is)\s+(?:a|your|the)\b|sure[,!]|certainly[,!]|of\s+course[,!]|absolutely[,!]|i(?:'ve|\s+have)\s+(?:prepared|crafted|created|written|structured|formatted)\s+(?:this|the|your)\s+(?:script|storyboard|reel|short))/i.test(
        t,
      )
    ) {
      return true;
    }
    if (
      /(?:omniflow|mp4\s*studio|60\s*fps|auto-?pilot\s*mode|active\s+skill(?:\s+rulebook)?|faceless\s*mode|apply\s+to\s+mp4\s+studio|render\s+mp4\s+here|final\s*render\s*(?:लिखें|करें|बोलें|टाइप)|फाइनल\s*रेंडर|नीचे\s+दिए\s+गए\s+बटन|बटन\s+पर\s+क्लिक\s+करें|क्लिक\s+करें\s+(?:या|और)|click\s+(?:the\s+)?button\s+below|tap\s+["']?apply|type\s+["']?final\s*render|storyboard\s*shots?|browser-?native\s*mp4|elevenlabs|gemini\s*tts|अगर\s+आप\s+(?:चाहें|इसमें\s+कोई\s+बदलाव|इस\s+स्क्रिप्ट\s+में)|क्या\s+आप\s+(?:इसे|इसमें|चाहते\s+हैं\s+कि\s+मैं)|बताइए\s+(?:क्या\s+मैं|अगर\s+आप)|कोई\s+बदलाव\s+करना\s+चाहें|let\s+me\s+know\s+if\s+you(?:'d|\s+would|\s+want)|would\s+you\s+like\s+me\s+to\s+(?:adjust|change|render|tweak|modify))/i.test(
        t,
      )
    ) {
      return true;
    }
    if (/^(?:#[^\s#]+\s*)+$/.test(t)) return true;
    return false;
  };

  const normalizeSpeakerToken = (token: string): 'male' | 'female' => {
    return /^(?:female|swara|महिला|स्वरा)$/i.test(token.trim()) ? 'female' : 'male';
  };

  const cleanSpokenFragment = (raw: string): string => {
    let s = stripAllMarkupForCaptions(
      raw
        .replace(EMOJI_CLEAN_RE, '')
        .replace(NON_SPOKEN_PAREN_RE, ' ')
        .replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}(?::\d{2})?)?\b/g, ' '),
    );
    const openN = (s.match(/\(/g) || []).length;
    const closeN = (s.match(/\)/g) || []).length;
    if (openN !== closeN) {
      s = s.replace(/[()]/g, ' ');
    }
    return s
      .replace(/^\s*(?:\d+[\.\)]\s*|[-•*·]+\s*)/, '')
      .replace(/^["'“”\-–—:]+\s*/, '')
      .replace(/\s*["'“”]+$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  };

  const cleanProsodyFragment = (raw: string, speaker?: 'male' | 'female'): string => {
    let s = raw
      .replace(EMOJI_CLEAN_RE, '')
      .replace(/<break\b[^>]*\/?>/gi, ' [pause] ')
      .replace(/<\/?speak\b[^>]*>/gi, ' ')
      .replace(/\[?\s*_{0,2}\s*ssml[\s_-]*break(?:[\s_-]*\d+)?\s*_{0,2}\s*\]?/gi, ' [pause] ')
      .replace(/(?:\*\*|__)(Visual|SFX|BGM|Music|Audio|Camera|Lighting|Scene|Shot)\s*:?(?:\*\*|__)\s*[^\n]*/gi, ' ')
      .replace(NON_SPOKEN_PAREN_RE, ' ')
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}(?::\d{2})?)?\b/g, ' ')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/[`>#]/g, '')
      .replace(/^\s*(?:\d+[\.\)]\s*|[-•·]+\s*)/, '')
      .replace(/^["'“”\-–—:]+\s*/, '')
      .replace(/\s*["'“”]+$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (speaker && !/^\[\s*(?:female|male)\s*\]/i.test(s)) {
      s = `[${speaker}] ${s}`;
    }
    return s;
  };

  const mapVisualCueToSceneType = (cue: string): V3SceneType | undefined => {
    const lower = cue.toLowerCase();
    if (!lower.trim()) return undefined;
    if (/(saturn|shani|शनि|ring|planet|orbit|space|cosmos|ग्रह)/i.test(lower)) return 'planet_transit';
    if (/(kundli|kundali|कुंडली|10th\s*house|tenth\s*house|house\s*\d|भाव|chart)/i.test(lower)) return 'kundali_zoom';
    if (/(wheel|time|clock|obstacle|lock|delay|struggle|बाधा|रुकावट|समय\s*चक्र)/i.test(lower)) return 'obstacle_lock';
    if (/(meditat|sage|acharya|rishi|yogi|monk|ध्यान|ऋषि|साधु|आचार्य|तपस्या)/i.test(lower)) return 'acharya_wisdom';
    if (/(diya|lamp|flame|fire|deepak|दीपक|दीया|ज्योति|अग्नि|aarti)/i.test(lower)) return 'sacred_flame';
    if (/(kalash|temple|bell|water|मंदिर|कलश|घंटी|जल|पूजा)/i.test(lower)) return 'temple_bells';
    if (/(lotus|tilak|कमल|तिलक|blessing|peace|bloom|शुभ)/i.test(lower)) return 'divine_lotus';
    if (/(wealth|money|gold|yantra|lakshmi|धन|लक्ष्मी|यंत्र|व्यापार)/i.test(lower)) return 'wealth_yantra';
    if (/(shadow|eclipse|dark|rahu|ketu|छाया|ग्रहण)/i.test(lower)) return 'eclipse_shadow';
    if (/(growth|chart|success|rise|प्रगति|सफलता|ग्राफ)/i.test(lower)) return 'growth_chart';
    return undefined;
  };

  // Pre-split inline [female] / [male] turns onto separate lines so every speaker turn becomes its own shot!
  const expandedLines = rawPreserved
    .replace(/([^\n])\s+(\[\s*(?:female|male|swara|madhur)\s*\])/gi, '$1\n$2')
    .split(/\n+/)
    .map((line) => line.replace(/^\s*[-•]+\s*/, '').trim())
    .filter((line) => line.length >= 2);

  interface ParsedBeat {
    kicker?: string;
    caption?: string;
    visualCue?: string;
    speaker?: 'male' | 'female';
    spokenLines: string[];
    prosodyLines: string[];
    explicitDurationSec?: number;
  }

  const beats: ParsedBeat[] = [];
  let currentBeat: ParsedBeat | null = null;
  let pendingVisualCue = '';
  let pendingKicker: string | undefined;
  let pendingDurationSec: number | undefined;

  const startFreshBeat = (opts?: {
    kicker?: string;
    speaker?: 'male' | 'female';
    visualCue?: string;
    explicitDurationSec?: number;
  }): ParsedBeat => {
    const next: ParsedBeat = {
      kicker: opts?.kicker ?? pendingKicker,
      visualCue: opts?.visualCue || pendingVisualCue || undefined,
      speaker: opts?.speaker,
      spokenLines: [],
      prosodyLines: [],
      explicitDurationSec: opts?.explicitDurationSec ?? pendingDurationSec,
    };
    pendingVisualCue = '';
    pendingKicker = undefined;
    pendingDurationSec = undefined;
    currentBeat = next;
    beats.push(next);
    return next;
  };

  const getCurrentBeat = (): ParsedBeat | null => currentBeat;

  const ensureBeat = (): ParsedBeat => {
    const cur = getCurrentBeat();
    if (!cur) {
      return startFreshBeat();
    }
    return cur;
  };

  const parseTimestampRangeDuration = (line: string): number | undefined => {
    const m = line.match(/(\d{1,2}):(\d{2})\s*[-–—to]+\s*(\d{1,2}):(\d{2})/);
    if (!m) return undefined;
    const startSec = Number(m[1]) * 60 + Number(m[2]);
    const endSec = Number(m[3]) * 60 + Number(m[4]);
    const diff = endSec - startSec;
    return diff >= 2 && diff <= 14 ? diff : undefined;
  };

  for (const rawLine of expandedLines) {
    const line = rawLine.replace(/^#{1,6}\s*/, '').trim();
    if (!line || line.length < 2) continue;

    // Capture **Visual:** cue for the current or upcoming shot before skipping it from narration
    if (VISUAL_CUE_PREFIX.test(line)) {
      const cue = line.replace(VISUAL_CUE_PREFIX, '').replace(/[*`]/g, '').trim();
      if (cue) {
        const cur = getCurrentBeat();
        if (cur && !cur.visualCue && cur.spokenLines.length === 0) {
          cur.visualCue = cue;
        } else if (cur && !cur.visualCue) {
          cur.visualCue = cue;
        } else {
          pendingVisualCue = cue;
        }
      }
      continue;
    }

    // Skip other stage-only cues (SFX, BGM, Camera, Lighting) & assistant meta chatter
    if (STAGE_ONLY_PREFIX.test(line)) continue;
    if (isAssistantMetaOrJargonLine(line)) continue;

    if (CAPTION_PREFIX.test(line)) {
      const capText = cleanSpokenFragment(line.replace(CAPTION_PREFIX, ''));
      if (capText && !isAssistantMetaOrJargonLine(capText)) {
        ensureBeat().caption = capText;
      }
      continue;
    }

    // Check for explicit [female] / [male] dialogue turn — EVERY dialogue turn gets its own properly timed shot!
    const speakerMatch = line.match(SPEAKER_TAG_RE);
    if (speakerMatch) {
      const rawSpeakerToken = speakerMatch[1] || speakerMatch[2] || 'male';
      const speaker = normalizeSpeakerToken(rawSpeakerToken);
      const remainder = line.slice(speakerMatch[0].length).trim();
      // If currentBeat has no spoken lines yet and no conflicting speaker, attach to it; otherwise start a fresh shot!
      const cur = getCurrentBeat();
      const beat =
        cur && cur.spokenLines.length === 0 && (!cur.speaker || cur.speaker === speaker)
          ? ((cur.speaker = speaker), cur)
          : startFreshBeat({ speaker });
      if (remainder) {
        const spoken = cleanSpokenFragment(remainder.replace(VOICEOVER_PREFIX, ''));
        if (spoken.length >= 2 && !isAssistantMetaOrJargonLine(spoken)) {
          beat.spokenLines.push(spoken);
          beat.prosodyLines.push(cleanProsodyFragment(remainder.replace(VOICEOVER_PREFIX, ''), speaker));
        }
      }
      continue;
    }

    if (VOICEOVER_PREFIX.test(line)) {
      const bodyRaw = line.replace(VOICEOVER_PREFIX, '').trim();
      const innerSpeaker = bodyRaw.match(SPEAKER_TAG_RE);
      if (innerSpeaker) {
        const speaker = normalizeSpeakerToken(innerSpeaker[1] || innerSpeaker[2] || 'male');
        const rem = bodyRaw.slice(innerSpeaker[0].length).trim();
        const cur = getCurrentBeat();
        const beat =
          cur && cur.spokenLines.length === 0
            ? ((cur.speaker = speaker), cur)
            : startFreshBeat({ speaker });
        const spoken = cleanSpokenFragment(rem);
        if (spoken.length >= 2 && !isAssistantMetaOrJargonLine(spoken)) {
          beat.spokenLines.push(spoken);
          beat.prosodyLines.push(cleanProsodyFragment(rem, speaker));
        }
      } else {
        const spoken = cleanSpokenFragment(bodyRaw);
        if (spoken.length >= 3 && !isAssistantMetaOrJargonLine(spoken)) {
          const beat = ensureBeat();
          beat.spokenLines.push(spoken);
          beat.prosodyLines.push(cleanProsodyFragment(bodyRaw, beat.speaker));
        }
      }
      continue;
    }

    const headerMatch = line.match(SHOT_HEADER_LINE);
    if (headerMatch) {
      const rangeDuration = parseTimestampRangeDuration(line);
      const rawHeading = cleanSpokenFragment(line.replace(/[:\-–—].*$/, ''));
      const inlineBody = (headerMatch[1] || '').trim();
      const cleanKicker =
        rawHeading &&
        !/^(?:सीन|दृश्य|शॉट|scene|shot|part|beat)\s*#?\s*\d*$/i.test(rawHeading)
          ? rawHeading.slice(0, 26)
          : undefined;
      const beat = startFreshBeat({
        kicker: cleanKicker,
        explicitDurationSec: rangeDuration,
      });
      if (inlineBody && !STAGE_ONLY_PREFIX.test(inlineBody) && !isAssistantMetaOrJargonLine(inlineBody)) {
        const inlineSpeaker = inlineBody.match(SPEAKER_TAG_RE);
        if (inlineSpeaker) {
          const speaker = normalizeSpeakerToken(inlineSpeaker[1] || inlineSpeaker[2] || 'male');
          beat.speaker = speaker;
          const rem = inlineBody.slice(inlineSpeaker[0].length).trim();
          const cleanedBody = cleanSpokenFragment(rem.replace(VOICEOVER_PREFIX, ''));
          if (cleanedBody.length >= 2 && !isAssistantMetaOrJargonLine(cleanedBody)) {
            beat.spokenLines.push(cleanedBody);
            beat.prosodyLines.push(cleanProsodyFragment(rem.replace(VOICEOVER_PREFIX, ''), speaker));
          }
        } else {
          const cleanedBody = cleanSpokenFragment(inlineBody.replace(VOICEOVER_PREFIX, ''));
          if (cleanedBody.length >= 3 && !isAssistantMetaOrJargonLine(cleanedBody)) {
            beat.spokenLines.push(cleanedBody);
            beat.prosodyLines.push(cleanProsodyFragment(inlineBody.replace(VOICEOVER_PREFIX, ''), beat.speaker));
          }
        }
      }
      continue;
    }

    // Regular spoken line (strip all markup cleanly from captions/narration while preserving prosody tokens for TTS)
    const strippedLine = cleanSpokenFragment(line);
    if (strippedLine.length >= 3 && !isAssistantMetaOrJargonLine(strippedLine)) {
      const beat = ensureBeat();
      beat.spokenLines.push(strippedLine);
      beat.prosodyLines.push(cleanProsodyFragment(line, beat.speaker));
    }
  }

  // Convert structured beats into shots without dropping dialogue turns!
  let structuredItems: Array<{
    kicker?: string;
    caption?: string;
    visualCue?: string;
    speaker?: 'male' | 'female';
    narration: string;
    prosodyScript: string;
    explicitDurationSec?: number;
  }> = beats
    .map((b) => ({
      kicker: b.kicker,
      caption: b.caption,
      visualCue: b.visualCue,
      speaker: b.speaker,
      narration: b.spokenLines.join(' ').replace(/\s{2,}/g, ' ').trim(),
      prosodyScript: b.prosodyLines.join(' ').replace(/\s{2,}/g, ' ').trim(),
      explicitDurationSec: b.explicitDurationSec,
    }))
    .filter((b) => b.narration.length >= 4 && !isAssistantMetaOrJargonLine(b.narration));

  if (structuredItems.length <= 2) {
    const flatLines =
      structuredItems.length > 0
        ? structuredItems.map((s) => s.prosodyScript || s.narration).join('\n')
        : rawPreserved
            .split('\n')
            .filter((l) => !STAGE_ONLY_PREFIX.test(l.trim()) && !isAssistantMetaOrJargonLine(l.trim()))
            .join('\n');
    const rawUnits = flatLines
      .split(/\n+|(?<=[।?!.])\s+/)
      .map((s) => ({
        raw: s.trim(),
        clean: cleanSpokenFragment(s),
      }))
      .filter(
        (u) =>
          u.clean.length >= 6 &&
          !STAGE_ONLY_PREFIX.test(u.raw) &&
          !isAssistantMetaOrJargonLine(u.clean),
      );

    if (rawUnits.length > 0) {
      // Preserve full 55–60s scripts up to 20 shots instead of truncating at 10 shots!
      const targetMax = Math.min(20, Math.max(4, rawUnits.length));
      const chunkSize = Math.max(1, Math.ceil(rawUnits.length / targetMax));
      structuredItems = [];
      for (let i = 0; i < rawUnits.length && structuredItems.length < targetMax; i += chunkSize) {
        const slice = rawUnits.slice(i, i + chunkSize);
        structuredItems.push({
          narration: slice.map((u) => u.clean).join(' ').trim(),
          prosodyScript: slice.map((u) => cleanProsodyFragment(u.raw)).join(' ').trim(),
        });
      }
    }
  }

  if (structuredItems.length === 0) {
    return createStarterStoryboard(brand, topicHint || undefined);
  }

  const safeTopicHint =
    topicHint && !isAssistantMetaOrJargonLine(topicHint)
      ? cleanSpokenFragment(topicHint).slice(0, 88)
      : structuredItems[0].caption ||
        structuredItems[0].narration.split(/\s+/).slice(0, 6).join(' ').slice(0, 72);
  void safeTopicHint;

  // Keep up to 24 shots intact so full 55–60s dialogue scripts NEVER drop lines or truncate to ~36s
  const finalItems =
    structuredItems.length > 24
      ? [
          ...structuredItems.slice(0, 23),
          structuredItems[structuredItems.length - 1],
        ]
      : structuredItems;

  const combinedTextForLang = finalItems.map((s) => s.narration).join(' ');
  const hasDevanagari = /[\u0900-\u097F]/.test(combinedTextForLang);
  const detectedLang: ScriptLanguageId = hasDevanagari
    ? 'hindi_devanagari'
    : /\b(kya|kaise|aap|aapka|karo|banao|hain|nahi|lekin|kyunki|dosto|samajh|paisa|zindagi)\b/i.test(
          combinedTextForLang,
        )
      ? 'hinglish'
      : brand.language === 'english' || !/[\u0900-\u097F]/.test(trimmed)
        ? 'english'
        : brand.language;

  const rawScenes: Array<Partial<StoryboardSceneItem>> = finalItems.map((item, idx) => {
    const cleanSeg = stripSsmlBreakTags(item.narration);
    const words = cleanSeg.split(/\s+/).filter(Boolean);
    const shortTitle =
      item.kicker ||
      words.slice(0, 3).join(' ').replace(/[:.,;!?-]+$/, '') ||
      `Scene ${idx + 1}`;
    const shortCaption =
      item.caption ||
      words.slice(0, 3).join(' ').replace(/[:.,;!?-]+$/, '') ||
      shortTitle;
    const pauseCount = (item.prosodyScript.match(/\[\s*(?:pause|thoughtful)\s*\]/gi) || []).length;
    // Realistic speaking cadence (~2.25 Hindi words/sec + pause & turn transitions) to preserve full 55-60s runtime
    const estimatedSec = Math.round(
      Math.min(8.5, Math.max(3.2, words.length / 2.25 + pauseCount * 0.45 + 0.35)) * 10,
    ) / 10;
    const durationSec = item.explicitDurationSec
      ? Math.max(item.explicitDurationSec, estimatedSec)
      : estimatedSec;
    const mappedVisual = item.visualCue
      ? mapVisualCueToSceneType(item.visualCue)
      : mapVisualCueToSceneType(cleanSeg);

    const detectedHousesFromText: number[] = [];
    if (brand.visualPreset === 'vedic_astrology') {
      const hCtx = `${item.visualCue || ''} ${cleanSeg}`;
      const hPatterns: Array<[number, RegExp]> = [
        [1, /(प्रथम|पहला|लग्न\s*भाव|1st\s*house|\bhouse\s*1\b)/i],
        [2, /(द्वितीय|दूसरा|दूसरे|धन\s*भाव|2nd\s*house|\bhouse\s*2\b|\b2\s*भाव)/i],
        [3, /(तृतीय|तीसरा|3rd\s*house|\bhouse\s*3\b)/i],
        [4, /(चतुर्थ|चौथा|सुख\s*भाव|4th\s*house|\bhouse\s*4\b)/i],
        [5, /(पंचम|पांचवा|पाँचवाँ|5th\s*house|\bhouse\s*5\b)/i],
        [6, /(षष्ठ|छठा|6th\s*house|\bhouse\s*6\b)/i],
        [7, /(सप्तम|सातवां|सातवाँ|विवाह\s*भाव|7th\s*house|\bhouse\s*7\b)/i],
        [8, /(अष्टम|आठवां|आठवाँ|8th\s*house|\bhouse\s*8\b)/i],
        [9, /(नवम|नौवां|नौवाँ|भाग्य\s*भाव|9th\s*house|\bhouse\s*9\b)/i],
        [10, /(दशम|दसवां|दसवाँ|कर्म\s*भाव|10th\s*house|\bhouse\s*10\b)/i],
        [11, /(ग्यारहवाँ|ग्यारहवां|ग्यारहवे|एकादश|लाभ\s*भाव|11th\s*house|\bhouse\s*11\b|\b11\s*भाव)/i],
        [12, /(द्वादश|बारहवां|बारहवाँ|व्यय\s*भाव|12th\s*house|\bhouse\s*12\b)/i],
      ];
      for (const [hNum, rx] of hPatterns) {
        if (rx.test(hCtx)) detectedHousesFromText.push(hNum);
      }
    }

    return {
      ...(mappedVisual ? { scene_type: mappedVisual, visual: mappedVisual } : {}),
      ...(item.visualCue ? { imagePrompt: item.visualCue } : {}),
      kicker: shortTitle,
      title: shortTitle,
      caption: shortCaption,
      narration: cleanSeg,
      elevenlabs_script: ensureSceneSsmlScript(
        cleanSeg,
        item.prosodyScript || undefined,
        idx,
        finalItems.length,
        mappedVisual || '',
      ),
      duration_sec: durationSec,
      durationSec,
      speaker: item.speaker,
      houses: detectedHousesFromText,
      accent_keyword: inferAccentKeyword(`${topicHint} ${item.visualCue || ''} ${cleanSeg}`),
      slices: idx === 0 ? preset.defaultSlices.map((s) => ({ ...s })) : [],
    };
  });

  const scenes = enforceDiverseSceneVisuals(rawScenes, topicHint, brand.visualPreset);
  const title = (topicHint || scenes[0]?.caption || scenes[0]?.title || 'Creator Video Draft')
    .replace(/[#*`]/g, '')
    .trim()
    .slice(0, 64);
  const narration = scenes.map((s) => s.narration).join(' ').trim();
  const elevenlabs_script = scenes.map((s) => s.elevenlabs_script).join(' ').trim();

  return {
    schemaVersion: 'omniflow-master-blueprint-v5',
    title,
    caption: scenes[0]?.caption || title,
    visual: scenes[0]?.visual || preset.defaultVisualStyle,
    language: detectedLang,
    preset: brand.visualPreset,
    tone: toneLabel,
    narration,
    elevenlabs_script,
    brand: {
      name: brand.brandName.trim() || DEFAULT_BRAND_PROFILE.brandName,
      logoUrl: brand.logoUrl.trim(),
      cta: brand.websiteCta.trim(),
    },
    houses: brand.visualPreset === 'vedic_astrology' ? [...preset.defaultHouses] : [],
    slices: preset.defaultSlices.map((s) => ({ ...s })),
    scenes,
  };
}

function normalizeHouses(raw: unknown, fallback: number[]): number[] {
  if (!Array.isArray(raw)) return [...fallback];
  const valid = raw
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
  return Array.from(new Set(valid));
}

function normalizeSlices(raw: unknown, fallback: StoryboardSlice[]): StoryboardSlice[] {
  if (!Array.isArray(raw)) return fallback.map((s) => ({ ...s }));
  const cleaned: StoryboardSlice[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const label =
      typeof rec.label === 'string' && rec.label.trim()
        ? rec.label.trim()
        : `Part ${idx + 1}`;
    const valueNum = Number(rec.value);
    const value = Number.isFinite(valueNum) && valueNum > 0 ? Math.round(valueNum) : 25;
    const color =
      typeof rec.color === 'string' && rec.color.trim()
        ? rec.color.trim()
        : DEFAULT_SLICE_COLORS[idx % DEFAULT_SLICE_COLORS.length];
    cleaned.push({ label, value, color });
  });
  return cleaned.length > 0 ? cleaned : fallback.map((s) => ({ ...s }));
}

/**
 * Strictly detects whether a raw string (from Chat, Local Script Converter, or MP4 Studio input)
 * contains a structured OmniFlow Blueprint / Storyboard JSON payload—even with leading/trailing
 * chat prose, unclosed ```json fences, trailing commas, or schema keys.
 */
export function looksLikeBlueprintJsonPayload(rawText: string): boolean {
  const trimmed = (rawText || '').trim();
  if (!trimmed || !/[\{\[]/.test(trimmed)) return false;
  if (/```(?:json)?\s*[\{\[]/i.test(trimmed)) return true;
  if (
    (trimmed.startsWith('{') || trimmed.startsWith('[')) &&
    /"[A-Za-z0-9_$-]+"\s*:/.test(trimmed)
  ) {
    return true;
  }
  const schemaHits = (
    trimmed.match(
      /"(?:schemaVersion|shots|scenes|storyboard|canvasGradient|bgmEnabled|customShapes|backgroundShapes|assetLibrary|shotId|narration|speakerCharacterId|depthPreset|characters|props|durationSec|duration_sec)"\s*:/gi,
    ) || []
  ).length;
  return schemaHits >= 2;
}

/**
 * Extracts the largest balanced JSON object/array from mixed text while respecting
 * string literals and escaped quotes so prose containing `{` or `[` never breaks extraction.
 */
function extractBalancedJsonCandidate(source: string): string | null {
  let best: string | null = null;
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch !== '{' && ch !== '[') {
      i++;
      continue;
    }
    const stack: string[] = [ch === '{' ? '}' : ']'];
    let inString = false;
    let escaped = false;
    let endIdx = -1;
    for (let j = i + 1; j < source.length; j++) {
      const c = source[j];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (c === '\\') {
          escaped = true;
        } else if (c === '"') {
          inString = false;
        }
        continue;
      }
      if (c === '"') {
        inString = true;
      } else if (c === '{') {
        stack.push('}');
      } else if (c === '[') {
        stack.push(']');
      } else if (c === '}' || c === ']') {
        if (stack.length > 0 && stack[stack.length - 1] === c) {
          stack.pop();
          if (stack.length === 0) {
            endIdx = j;
            break;
          }
        } else {
          break;
        }
      }
    }
    if (endIdx !== -1) {
      const candidate = source.slice(i, endIdx + 1);
      if (!best || candidate.length > best.length) {
        best = candidate;
      }
      i = endIdx + 1;
    } else {
      i++;
    }
  }
  return best;
}

/**
 * Recovers complete shot objects from a truncated JSON blueprint (`"shots": [...]` or `"scenes": [...]`)
 * so partially cut-off JSON still imports cleanly as structured shots instead of failing into raw text.
 */
function recoverTruncatedBlueprintObject(brokenJson: string): Record<string, unknown> | null {
  const arrMatch = brokenJson.match(/"(shots|scenes)"\s*:\s*\[/i);
  if (!arrMatch || arrMatch.index === undefined) return null;
  const arrKey = arrMatch[1];
  const arrStart = arrMatch.index + arrMatch[0].length;
  const recoveredItems: unknown[] = [];

  let i = arrStart;
  while (i < brokenJson.length) {
    while (i < brokenJson.length && /[\s,]/.test(brokenJson[i])) i++;
    if (i >= brokenJson.length || brokenJson[i] !== '{') break;
    let depth = 0;
    let inStr = false;
    let esc = false;
    let endObj = -1;
    for (let j = i; j < brokenJson.length; j++) {
      const c = brokenJson[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          endObj = j;
          break;
        }
      }
    }
    if (endObj === -1) break;
    const objSlice = brokenJson.slice(i, endObj + 1).replace(/,\s*([}\]])/g, '$1');
    try {
      recoveredItems.push(JSON.parse(objSlice));
    } catch {
      // skip malformed item and keep going
    }
    i = endObj + 1;
  }

  if (recoveredItems.length === 0) return null;

  const titleMatch = brokenJson.match(/"title"\s*:\s*"((?:\\.|[^"\\])*)"/i);
  const schemaMatch = brokenJson.match(/"schemaVersion"\s*:\s*"((?:\\.|[^"\\])*)"/i);
  const bgmMatch = brokenJson.match(/"bgmEnabled"\s*:\s*(true|false)/i);
  let title = '';
  if (titleMatch) {
    try {
      title = JSON.parse(`"${titleMatch[1]}"`) as string;
    } catch {
      title = titleMatch[1];
    }
  }
  return {
    schemaVersion: schemaMatch ? schemaMatch[1] : 'omniflow-master-blueprint-v4',
    ...(title ? { title } : {}),
    ...(bgmMatch ? { audio: { bgmEnabled: bgmMatch[1] === 'true' } } : {}),
    [arrKey]: recoveredItems,
  };
}

/**
 * Last-resort safe extractor when raw JSON is severely corrupted: extracts ONLY spoken narration
 * and caption string fields so JSON syntax/keys can NEVER become voiceover or subtitles.
 */
function salvageSpokenShotsFromBrokenJson(
  rawText: string,
  brand: CreatorBrandProfile,
): NormalizedStoryboardDoc | null {
  const narrations: string[] = [];
  const narrRe = /"(?:narration|dialogue|voiceover|vo)"\s*:\s*"((?:\\.|[^"\\])*)"/gi;
  let m: RegExpExecArray | null;
  while ((m = narrRe.exec(rawText)) !== null) {
    try {
      const val = stripAllMarkupForCaptions(JSON.parse(`"${m[1]}"`) as string);
      if (val && val.length >= 3) narrations.push(val);
    } catch {
      const val = stripAllMarkupForCaptions(m[1].replace(/\\n/g, ' ').replace(/\\"/g, '"'));
      if (val && val.length >= 3) narrations.push(val);
    }
  }
  if (narrations.length === 0) return null;

  const titleMatch = rawText.match(/"title"\s*:\s*"((?:\\.|[^"\\])*)"/i);
  const title = titleMatch
    ? stripAllMarkupForCaptions(titleMatch[1]) || narrations[0].slice(0, 60)
    : narrations[0].slice(0, 60);
  const scenes: StoryboardSceneItem[] = narrations.slice(0, 120).map((line, idx) => ({
    scene_type: idx === 0 ? 'cosmic_hook' : idx === narrations.length - 1 ? 'cta_seal' : 'growth_chart',
    camera_move: idx % 2 === 0 ? 'zoom_in' : 'pan_right',
    duration_sec: 4.0,
    durationSec: 4.0,
    kicker: '',
    title: line.split(/\s+/).slice(0, 5).join(' '),
    caption: line,
    narration: line,
    elevenlabs_script: line,
    visual: 'blank_canvas',
    houses: [],
    accent_keyword: 'budh',
    slices: [],
  }));
  const joined = scenes.map((s) => s.narration).join(' ');
  return {
    schemaVersion: 'omniflow-master-blueprint-v5',
    title,
    caption: scenes[0].caption,
    visual: 'blank_canvas',
    language: brand.language,
    preset: brand.visualPreset,
    tone: resolveEffectiveToneLabel(brand),
    narration: joined,
    elevenlabs_script: joined,
    brand: {
      name: brand.brandName.trim() || DEFAULT_BRAND_PROFILE.brandName,
      logoUrl: brand.logoUrl.trim(),
      cta: brand.websiteCta.trim(),
    },
    houses: [],
    slices: [],
    scenes,
  };
}

function attemptJsonSyntaxRepair(rawText: string): {
  parsed: unknown | null;
  repairs: string[];
  error: string | null;
} {
  const repairs: string[] = [];
  let text = rawText.trim();

  if (!text) {
    return { parsed: null, repairs, error: 'JSON editor is empty.' };
  }

  // 1. Direct parse fast-path
  try {
    return { parsed: JSON.parse(text), repairs, error: null };
  } catch {
    // proceed to structured auto-repair
  }

  // 2. Stack-aware repair & truncation balancing for root `{ ... }` JSON objects before inner-block extraction
  const trimmedAfterFenceHint = text.replace(/^\s*```(?:json)?\s*/i, '').trimStart();
  if (trimmedAfterFenceHint.startsWith('{')) {
    const universalRepaired = repairAndParseBlueprintJson(text);
    if (universalRepaired.ok) {
      return {
        parsed: universalRepaired.parsed,
        repairs: universalRepaired.repairs,
        error: null,
      };
    }
  }

  // 2b. Strip markdown fences (handles both closed ```json ... ``` and truncated unclosed ```json ...)
  const closedFenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (closedFenceMatch && closedFenceMatch[1]) {
    text = closedFenceMatch[1].trim();
    repairs.push('Removed Markdown ```json code fences.');
  } else {
    const openFenceMatch = text.match(/```(?:json)?\s*([\s\S]+)$/i);
    if (openFenceMatch && openFenceMatch[1]) {
      text = openFenceMatch[1].trim();
      repairs.push('Removed unclosed Markdown ```json fence.');
    }
  }

  // 3. Extract balanced JSON object/array (ignoring braces inside prose or string literals)
  const balancedCandidate = extractBalancedJsonCandidate(text);
  if (balancedCandidate && balancedCandidate.length < text.length) {
    text = balancedCandidate;
    repairs.push('Extracted balanced JSON payload from surrounding text.');
  } else {
    const firstObj = text.indexOf('{');
    const firstArr = text.indexOf('[');
    let startIdx = -1;
    let endChar = '}';
    if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
      startIdx = firstObj;
      endChar = '}';
    } else if (firstArr !== -1) {
      startIdx = firstArr;
      endChar = ']';
    }
    if (startIdx > 0) {
      text = text.slice(startIdx);
      repairs.push('Trimmed non-JSON prefix text.');
    }
    const lastEnd = text.lastIndexOf(endChar);
    if (lastEnd !== -1 && lastEnd < text.length - 1) {
      text = text.slice(0, lastEnd + 1);
      repairs.push('Trimmed non-JSON suffix text.');
    }
  }

  // 4. Replace smart/curly quotes
  const beforeQuotes = text;
  text = text.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
  if (text !== beforeQuotes) {
    repairs.push('Normalized smart/curly quotes to standard JSON quotes.');
  }

  // 5. Remove JS comments (only lines starting with // or /* ... */)
  const beforeComments = text;
  text = text.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (text !== beforeComments) {
    repairs.push('Removed JavaScript-style comments.');
  }

  // 6. Remove trailing commas before } or ]
  const beforeCommas = text;
  text = text.replace(/,\s*([}\]])/g, '$1');
  if (text !== beforeCommas) {
    repairs.push('Removed trailing commas before closing brackets.');
  }

  try {
    return { parsed: JSON.parse(text), repairs, error: null };
  } catch {
    // continue with unquoted keys & bracket balancing
  }

  // 7. Quote unquoted object keys: { title: "Hi" } -> { "title": "Hi" }
  const beforeKeys = text;
  text = text.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*:)/g, '$1"$2"$3');
  if (text !== beforeKeys) {
    repairs.push('Added missing double quotes around object keys.');
  }

  // 8. Balance 1-4 missing closing braces/brackets at the end
  const openBraces = (text.match(/\{/g) || []).length;
  const closeBraces = (text.match(/\}/g) || []).length;
  const openBrackets = (text.match(/\[/g) || []).length;
  const closeBrackets = (text.match(/\]/g) || []).length;
  if (openBrackets > closeBrackets && openBrackets - closeBrackets <= 4) {
    text += ']'.repeat(openBrackets - closeBrackets);
    repairs.push('Closed missing trailing "]" bracket.');
  }
  if (openBraces > closeBraces && openBraces - closeBraces <= 4) {
    text += '}'.repeat(openBraces - closeBraces);
    repairs.push('Closed missing trailing "}" brace.');
  }

  try {
    return { parsed: JSON.parse(text), repairs, error: null };
  } catch (err) {
    // 9. Truncated Blueprint Recovery: extract all complete shot objects from a truncated shots[]/scenes[] array
    const recovered = recoverTruncatedBlueprintObject(text);
    if (recovered) {
      repairs.push('Recovered complete shots from a truncated JSON blueprint.');
      return { parsed: recovered, repairs, error: null };
    }
    return {
      parsed: null,
      repairs,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}

/**
 * Validates and safely auto-repairs user-edited or AI-generated storyboard JSON.
 * Never throws; always returns a usable normalized document with helpful warnings.
 */
export function validateAndRepairStoryboardJson(
  rawText: string,
  brand: CreatorBrandProfile,
  options?: {
    aspectRatio?: RenderAspectRatio;
    hasLockedExternalAudio?: boolean;
    autoFixEnabled?: boolean;
  },
): JsonRepairReport {
  const starter = createStarterStoryboard(brand);
  const preset = getVisualPresetById(brand.visualPreset);
  const warnings: string[] = [];
  const { parsed, repairs, error } = attemptJsonSyntaxRepair(rawText);

  if (error || parsed === null || typeof parsed !== 'object') {
    warnings.push('Loaded safe fallback storyboard defaults because JSON could not be parsed.');
    return {
      ok: false,
      repaired: false,
      syntaxError: error || 'Root value must be a JSON object or scene array.',
      repairs,
      warnings,
      normalized: starter,
      formattedJson: JSON.stringify(starter, null, 2),
    };
  }

  let root: Record<string, unknown>;
  if (Array.isArray(parsed)) {
    root = { scenes: parsed };
    repairs.push('Wrapped top-level scene array inside a complete storyboard object.');
  } else {
    root = parsed as Record<string, unknown>;
  }

  const rootMeta =
    root.meta && typeof root.meta === 'object' && !Array.isArray(root.meta)
      ? (root.meta as Record<string, unknown>)
      : null;
  const rootContent =
    root.content && typeof root.content === 'object' && !Array.isArray(root.content)
      ? (root.content as Record<string, unknown>)
      : null;

  const pickFirstNonEmptyString = (...candidates: unknown[]): string => {
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim()) return c.trim();
    }
    return '';
  };

  /**
   * Strips VO:/Voiceover:/Audio:/Narration:/Screen Text: labels and wrapping quotes from custom JSON fields
   * so exact dialogue lines map cleanly into per-shot narration and captions.
   */
  const cleanJsonSpokenOrText = (raw: string, kind: 'spoken' | 'caption'): string => {
    if (!raw) return '';
    let s = stripSsmlBreakTags(raw).trim();
    const prefixRe =
      kind === 'spoken'
        ? /^(?:\*\*|__)?(?:voice\s*over|voiceover|vo|audio|narration|narrator|spoken|dialogue|script|host|acharya|वॉइसओवर|नरेशन|ऑडियो|डायलॉग)(?:\*\*|__)?\s*[:\-–—]\s*/i
        : /^(?:\*\*|__)?(?:screen[\s_]*text|on-?screen\s*text|overlay\s*text|caption|text|headline)(?:\*\*|__)?\s*[:\-–—]\s*/i;
    // Strip prefix up to twice (e.g., `Audio: VO: "..."`)
    s = s.replace(prefixRe, '').trim().replace(prefixRe, '').trim();
    // Strip wrapping straight/curly quotes cleanly
    if (
      (s.startsWith('"') && s.endsWith('"')) ||
      (s.startsWith("'") && s.endsWith("'")) ||
      (s.startsWith('“') && s.endsWith('”')) ||
      (s.startsWith('‘') && s.endsWith('’'))
    ) {
      s = s.slice(1, -1).trim();
    }
    // Strip residual leading/trailing lone quotes
    s = s.replace(/^["'“”‘’]+/, '').replace(/["'“”‘’]+$/, '').trim();
    // Re-strip prefix in case it sat inside quotes (`"VO: ..."`)
    s = s.replace(prefixRe, '').trim();
    return normalizeDevanagariDigits(s);
  };

  const parseDurationRangeOrNumber = (
    rawPrimary: unknown,
    rawTimestamp?: unknown,
  ): number | undefined => {
    const num = Number(rawPrimary);
    const minAccepted = options?.hasLockedExternalAudio ? 0.25 : 0.5;
    const maxAccepted = options?.hasLockedExternalAudio ? 180 : 180;
    if (Number.isFinite(num) && num >= minAccepted && num <= maxAccepted) return num;
    const strCandidate =
      typeof rawPrimary === 'string' && rawPrimary.trim()
        ? rawPrimary.trim()
        : typeof rawTimestamp === 'string' && rawTimestamp.trim()
          ? rawTimestamp.trim()
          : '';
    if (!strCandidate) return undefined;
    const rangeMatch = strCandidate.match(
      /(\d{1,2}):(\d{2})\s*[-–—to]+\s*(\d{1,2}):(\d{2})/i,
    );
    if (rangeMatch) {
      const startSec = Number(rangeMatch[1]) * 60 + Number(rangeMatch[2]);
      const endSec = Number(rangeMatch[3]) * 60 + Number(rangeMatch[4]);
      const diff = endSec - startSec;
      if (diff >= 1 && diff <= 45) return diff;
    }
    const secRange = strCandidate.match(/(\d+(?:\.\d+)?)\s*s?\s*[-–—to]+\s*(\d+(?:\.\d+)?)\s*s/i);
    if (secRange) {
      const diff = Number(secRange[2]) - Number(secRange[1]);
      if (diff >= 1 && diff <= 45) return diff;
    }
    const singleSec = strCandidate.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/i);
    if (singleSec) {
      const val = Number(singleSec[1]);
      if (val >= 1 && val <= 45) return val;
    }
    return undefined;
  };

  const rootTitleCandidate = pickFirstNonEmptyString(
    root.title,
    root.topic,
    root.video_title,
    root.videoTitle,
    root.presetName,
    rootMeta?.title,
    rootContent?.topic,
  );
  const rootTitle = rootTitleCandidate || starter.title;
  if (!rootTitleCandidate) {
    warnings.push('Missing "title" — filled default title.');
  }

  const hasExplicitRootShots = Array.isArray(root.shots) && root.shots.length > 0;
  const hasExplicitContentShots = Array.isArray(rootContent?.shots) && (rootContent.shots as unknown[]).length > 0;
  const isExplicitMasterBlueprintDoc = Boolean(
    Array.isArray(root.shots) ||
      Array.isArray(rootContent?.shots) ||
      String(root.schemaVersion || '').trim() === '4.4' ||
      String(root.schemaVersion || '')
        .toLowerCase()
        .includes('master-blueprint'),
  );
  const rootCaption =
    typeof root.caption === 'string' && root.caption.trim()
      ? root.caption.trim()
      : starter.caption;
  if (!isExplicitMasterBlueprintDoc && !(typeof root.caption === 'string' && root.caption.trim())) {
    warnings.push('Missing "caption" — filled default caption.');
  }

  const rootVisual =
    typeof root.visual === 'string' && root.visual.trim()
      ? root.visual.trim()
      : preset.defaultVisualStyle;
  if (!isExplicitMasterBlueprintDoc && !(typeof root.visual === 'string' && root.visual.trim())) {
    warnings.push('Missing "visual" — applied preset visual style.');
  }

  const hasExplicitRootHouses = Array.isArray(root.houses);
  const rootHouses = normalizeHouses(root.houses, preset.defaultHouses);
  if (!isExplicitMasterBlueprintDoc && root.houses === undefined && preset.defaultHouses.length > 0) {
    warnings.push(`Optional "houses" omitted — using preset defaults [${preset.defaultHouses.join(', ')}].`);
  }

  const rootSlices = normalizeSlices(root.slices, preset.defaultSlices);
  if (!isExplicitMasterBlueprintDoc && root.slices === undefined) {
    warnings.push('Optional "slices" omitted — filled balanced preset breakdown.');
  }

  // Accept shots[], content.shots[], scenes[], content.scenes[], storyboard[], or script[].
  // When an imported Master Blueprint JSON carries explicit `shots[]`, always prefer `shots[]`
  // so prior cached `scenes[]` can never bleed into the freshly imported blueprint!
  const rawScenes: unknown[] = hasExplicitRootShots
    ? (root.shots as unknown[])
    : hasExplicitContentShots
      ? (rootContent!.shots as unknown[])
      : Array.isArray(root.scenes)
        ? root.scenes
        : Array.isArray(rootContent?.scenes)
          ? (rootContent.scenes as unknown[])
          : Array.isArray(root.storyboard)
            ? root.storyboard
            : Array.isArray(root.script)
              ? root.script
              : [];

  if (!Array.isArray(root.scenes) && rawScenes.length > 0) {
    repairs.push(`Mapped ${rawScenes.length} shot(s) from custom JSON array into storyboard scenes.`);
  }

  let rawMappedScenes: Array<Partial<StoryboardSceneItem>>;
  if (rawScenes.length === 0) {
    warnings.push('No "scenes" or "shots" array found — built 1 scene from top-level title/caption/visual.');
    const cleanRootCap = stripSsmlBreakTags(rootCaption);
    const cleanRootNarr =
      typeof root.narration === 'string' && root.narration.trim()
        ? stripSsmlBreakTags(root.narration)
        : cleanRootCap;
    rawMappedScenes = [
      {
        scene_type: mapToV3SceneType(rootVisual, 0, 1),
        camera_move: 'zoom_in',
        kicker: stripSsmlBreakTags(rootTitle),
        title: stripSsmlBreakTags(rootTitle),
        caption: cleanRootCap,
        narration: cleanRootNarr,
        elevenlabs_script:
          typeof root.elevenlabs_script === 'string' && root.elevenlabs_script.trim()
            ? root.elevenlabs_script.trim()
            : ensureSceneSsmlScript(cleanRootNarr, undefined, 0, 1, rootVisual),
        visual: rootVisual,
        duration_sec: 4.0,
        durationSec: 4.0,
        houses: hasExplicitRootHouses ? [...rootHouses] : [],
        accent_keyword: inferAccentKeyword(`${rootTitle} ${cleanRootNarr}`),
        slices: rootSlices.map((s) => ({ ...s })),
      },
    ];
  } else {
    const sliced = rawScenes.slice(0, 120);
    rawMappedScenes = sliced.map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const rawInlineBlueprint =
        rec.blueprint && typeof rec.blueprint === 'object' && !Array.isArray(rec.blueprint)
          ? (rec.blueprint as Record<string, unknown>)
          : null;

      // 1. Parse exact per-shot voiceover `narration` separately from character `dialogue` + `speaker` (`characterId`)
      const rawVoiceoverCandidate = pickFirstNonEmptyString(
        rec.narration,
        rec.audio,
        rec.voiceover,
        rec.vo,
        rec.voice_over,
        rec.spoken,
        rec.audio_script,
        rec.audioScript,
        rec.narration_text,
        rec.narrationText,
        rec.script,
        rec.text,
        rawInlineBlueprint?.narration,
      );
      const rawDialogueCandidate = pickFirstNonEmptyString(
        rec.dialogue,
        rawInlineBlueprint?.dialogue,
      );
      const cleanedVo = cleanJsonSpokenOrText(rawVoiceoverCandidate, 'spoken');
      const cleanedDialogue = cleanJsonSpokenOrText(rawDialogueCandidate, 'spoken');
      const cleanedSpoken = cleanedVo || cleanedDialogue;

      const rawSpeakerToken =
        typeof (rawInlineBlueprint?.speaker ?? rec.speaker) === 'string'
          ? String(rawInlineBlueprint?.speaker ?? rec.speaker).trim()
          : '';
      const rawSpeakerLower = rawSpeakerToken.toLowerCase();
      const inferredSpeakerCharacterId =
        typeof (rawInlineBlueprint?.speakerCharacterId ?? rec.speakerCharacterId) === 'string' &&
        String(rawInlineBlueprint?.speakerCharacterId ?? rec.speakerCharacterId).trim()
          ? String(rawInlineBlueprint?.speakerCharacterId ?? rec.speakerCharacterId).trim().slice(0, 48)
          : rawSpeakerToken && rawSpeakerLower !== 'male' && rawSpeakerLower !== 'female' && rawSpeakerLower !== 'narrator'
            ? rawSpeakerToken.slice(0, 48)
            : undefined;
      const rawShotEmotion =
        typeof (rawInlineBlueprint?.emotion ?? rec.emotion) === 'string' &&
        String(rawInlineBlueprint?.emotion ?? rec.emotion).trim()
          ? String(rawInlineBlueprint?.emotion ?? rec.emotion).trim()
          : undefined;

      // 2. Parse exact per-shot caption / screen_text / on_screen_text
      const rawCaptionCandidate = pickFirstNonEmptyString(
        rec.caption,
        rec.captionText,
        rec.screen_text,
        rec.screenText,
        rec.on_screen_text,
        rec.onScreenText,
        rec.overlay_text,
        rec.overlayText,
        rec.text_overlay,
        rec.textOverlay,
        rec.subtitle,
        rec.headline,
        rawInlineBlueprint?.captionText,
      );
      const cleanedCaption = cleanJsonSpokenOrText(rawCaptionCandidate, 'caption');

      // 3. Parse rich visual description (preserved in imagePrompt & mapped to 2.5D blueprint props/backdrop/action)
      const rawVisualDesc = pickFirstNonEmptyString(
        rec.visual,
        rec.visual_description,
        rec.visualDescription,
        rec.scene_visual,
        rec.sceneVisual,
        rec.visual_prompt,
        rec.visualPrompt,
        rec.scene_description,
        rec.sceneDescription,
        rec.description,
        rec.imagePrompt,
        rawInlineBlueprint?.customScenePrompt,
      );

      // 4. Derive kicker, caption & narration strictly per shot — NEVER repeat rootTitle across all shots,
      // and NEVER overwrite explicit empty title: "" / badge: "" / hideTitle: true on Master Blueprint shots!
      const hasExplicitEmptyTitle =
        rec.hideTitle === true ||
        rawInlineBlueprint?.hideTitle === true ||
        (typeof rec.title === 'string' && rec.title.trim() === '') ||
        (typeof rawInlineBlueprint?.title === 'string' && rawInlineBlueprint.title.trim() === '');
      const hasExplicitEmptyBadge =
        (typeof rec.badge === 'string' && rec.badge.trim() === '') ||
        (typeof rec.kicker === 'string' && rec.kicker.trim() === '') ||
        (typeof rawInlineBlueprint?.badge === 'string' && rawInlineBlueprint.badge.trim() === '');
      const rawKickerCandidate = pickFirstNonEmptyString(
        rec.kicker,
        rec.badge,
        rec.title,
        rec.shot_title,
        rec.scene_title,
        rec.heading,
        rec.section,
        rec.phase,
        rawInlineBlueprint?.badge,
        rawInlineBlueprint?.title,
      );
      const hasBlueprintVisualContent = Boolean(
        (Array.isArray(rec.characters) && rec.characters.length > 0) ||
          (Array.isArray(rec.props) && rec.props.length > 0) ||
          (Array.isArray(rec.backgroundShapes) && rec.backgroundShapes.length > 0) ||
          (Array.isArray(rec.layers) && rec.layers.length > 0) ||
          (Array.isArray(rec.particleEmitters) && rec.particleEmitters.length > 0) ||
          (rawInlineBlueprint &&
            ((Array.isArray(rawInlineBlueprint.characters) && rawInlineBlueprint.characters.length > 0) ||
              (Array.isArray(rawInlineBlueprint.props) && rawInlineBlueprint.props.length > 0) ||
              (Array.isArray(rawInlineBlueprint.backgroundShapes) && rawInlineBlueprint.backgroundShapes.length > 0) ||
              (Array.isArray(rawInlineBlueprint.layers) && rawInlineBlueprint.layers.length > 0) ||
              (Array.isArray(rawInlineBlueprint.particleEmitters) && rawInlineBlueprint.particleEmitters.length > 0))) ||
          typeof rec.background === 'string' ||
          typeof rawInlineBlueprint?.background === 'string' ||
          (rec.background && typeof rec.background === 'object') ||
          typeof rec.sceneType === 'string' ||
          typeof rawInlineBlueprint?.sceneType === 'string',
      );
      const hasExplicitEmptyNarration =
        (typeof rec.narration === 'string' && rec.narration.trim() === '') ||
        (typeof rawInlineBlueprint?.narration === 'string' && rawInlineBlueprint.narration.trim() === '');
      const hasDialogueTurnsArray =
        (Array.isArray(rec.dialogueTurns) && rec.dialogueTurns.length > 0) ||
        (Array.isArray(rawInlineBlueprint?.dialogueTurns) && rawInlineBlueprint.dialogueTurns.length > 0);
      const isIntentionalSilentVisualShot = Boolean(
        (isExplicitMasterBlueprintDoc || rawInlineBlueprint || rec.sceneType === 'custom' || rec.sceneType === 'custom_frame') &&
          hasBlueprintVisualContent &&
          !cleanedSpoken &&
          !cleanedCaption &&
          !hasDialogueTurnsArray &&
          (hasExplicitEmptyNarration || rec.narration === undefined),
      );

      const primaryShotText = cleanedCaption || cleanedSpoken;
      const derivedShotPhrase = isIntentionalSilentVisualShot
        ? ''
        : primaryShotText
          ? primaryShotText.split(/\s+/).filter(Boolean).slice(0, 4).join(' ')
          : rawVisualDesc
            ? rawVisualDesc.split(/\s+/).filter(Boolean).slice(0, 4).join(' ')
            : `Scene ${idx + 1}`;
      const explicitBadgeOnly = pickFirstNonEmptyString(rec.kicker, rec.badge, rawInlineBlueprint?.badge);
      const sKicker =
        (hasExplicitEmptyBadge && !explicitBadgeOnly) || (isIntentionalSilentVisualShot && !explicitBadgeOnly)
          ? ''
          : normalizeDevanagariDigits(
              rawKickerCandidate ? stripSsmlBreakTags(rawKickerCandidate) : derivedShotPhrase,
            );
      const explicitSceneTitleCandidate = pickFirstNonEmptyString(
        rawInlineBlueprint?.title,
        rec.title,
        rec.shot_title,
        rec.scene_title,
        rec.heading,
      );
      const sTitle = explicitSceneTitleCandidate
        ? normalizeDevanagariDigits(stripSsmlBreakTags(explicitSceneTitleCandidate))
        : hasExplicitEmptyTitle || isIntentionalSilentVisualShot
          ? ''
          : sKicker;

      // Exact shot caption: prefer explicit screen_text/caption; keep empty on intentional silent visual shots
      const sCaption = isIntentionalSilentVisualShot
        ? ''
        : normalizeDevanagariDigits(
            cleanedCaption ||
              (cleanedSpoken
                ? cleanedSpoken.split(/\s+/).filter(Boolean).slice(0, 6).join(' ')
                : sKicker),
          );

      // Exact shot narration: prefer explicit voiceover narration; keep empty on intentional silent visual shots
      const sNarration = isIntentionalSilentVisualShot
        ? ''
        : normalizeDevanagariDigits(cleanedSpoken || sCaption);

      const rawSceneType =
        typeof rec.scene_type === 'string' && rec.scene_type.trim()
          ? rec.scene_type.trim()
          : rawVisualDesc || rootVisual;

      const sEleven = normalizeDevanagariDigits(
        typeof rec.elevenlabs_script === 'string' && rec.elevenlabs_script.trim()
          ? rec.elevenlabs_script.trim()
          : sNarration
            ? ensureSceneSsmlScript(sNarration, undefined, idx, sliced.length, rawSceneType)
            : '',
      );

      const spokenForTiming = cleanedVo && cleanedDialogue && cleanedVo !== cleanedDialogue
        ? `${cleanedVo} ${cleanedDialogue}`
        : sNarration;
      const wordCount = spokenForTiming.split(/\s+/).filter(Boolean).length;
      const estimatedDuration =
        Math.round(Math.min(8.5, Math.max(3.2, wordCount / 2.25 + 0.45)) * 10) / 10;
      const explicitParsedDur = parseDurationRangeOrNumber(
        rec.duration_sec ?? rec.durationSec ?? rec.duration ?? rec.seconds ?? rec.time_sec,
        rec.timestamp ?? rec.time,
      );
      const durationSec = normalizeV3DurationSec(explicitParsedDur, estimatedDuration, {
        allowShortLockedAudio: Boolean(options?.hasLockedExternalAudio),
      });

      const rawCamera =
        typeof rec.camera_move === 'string' && rec.camera_move.trim()
          ? rec.camera_move.trim().toLowerCase()
          : typeof rec.cameraMove === 'string' && rec.cameraMove.trim()
            ? rec.cameraMove.trim().toLowerCase()
            : undefined;
      const rawAccent =
        typeof rec.accent_keyword === 'string' && rec.accent_keyword.trim()
          ? rec.accent_keyword.trim().toLowerCase()
          : undefined;

      // Preserve descriptive visual text in imagePrompt so 2.5D blueprint inference maps props/backdrop/action cleanly
      const descriptiveVisualPrompt =
        typeof rec.imagePrompt === 'string' && rec.imagePrompt.trim()
          ? rec.imagePrompt.trim()
          : rawVisualDesc && !V3_SCENE_TYPE_SET.has(rawVisualDesc.toLowerCase())
            ? rawVisualDesc
            : undefined;

      // Preserve inline v5 Master Blueprint fields (`rec.blueprint` or flat v5 `props`/`characters`/`background`/`characterAction`/`propId`/`depthPreset`)
      const existingCa =
        rec.customAnim && typeof rec.customAnim === 'object'
          ? { ...(rec.customAnim as ShotCustomAnimationSpec) }
          : undefined;
      const flatBpSource = rawInlineBlueprint || rec;
      const recBgObj =
        (flatBpSource.background && typeof flatBpSource.background === 'object' && !Array.isArray(flatBpSource.background)
          ? (flatBpSource.background as Record<string, unknown>)
          : null) ||
        (rec.background && typeof rec.background === 'object' && !Array.isArray(rec.background)
          ? (rec.background as Record<string, unknown>)
          : null);
      const hasAtmoBgFields = Boolean(
        flatBpSource.skyTop ??
          flatBpSource.skyBottom ??
          flatBpSource.horizonColor ??
          flatBpSource.groundColor ??
          flatBpSource.sunPosition ??
          flatBpSource.terrainStyle ??
          rec.skyTop ??
          rec.skyBottom ??
          rec.horizonColor ??
          rec.groundColor ??
          rec.sunPosition ??
          rec.terrainStyle ??
          recBgObj?.skyTop ??
          recBgObj?.skyBottom ??
          recBgObj?.horizonColor ??
          recBgObj?.groundColor ??
          recBgObj?.sunPosition ??
          recBgObj?.terrainStyle,
      );
      const hasFlatBlueprintV5Fields = Boolean(
        rawInlineBlueprint ||
          Array.isArray(rec.characters) ||
          Array.isArray(rec.props) ||
          typeof rec.propId === 'string' ||
          typeof rec.characterAction === 'string' ||
          typeof rec.background === 'string' ||
          typeof rec.dialogue === 'string' ||
          typeof rec.emotion === 'string' ||
          typeof rec.audioMood === 'string' ||
          rec.horses !== undefined ||
          rec.crowd !== undefined ||
          recBgObj ||
          hasAtmoBgFields ||
          rec.webgl3d !== undefined ||
          rec.scene3d !== undefined ||
          (typeof rec.engineLayer === 'string' && rec.engineLayer.trim().toLowerCase() === 'webgl_3d') ||
          typeof rec.sceneType === 'string' ||
          typeof rec.depthPreset === 'string',
      );
      let assembledBlueprintShot: BlueprintShotSpec | undefined = existingCa?.blueprintShot;
      if (!assembledBlueprintShot && hasFlatBlueprintV5Fields) {
        const bpPropsRaw = Array.isArray(flatBpSource.props)
          ? (flatBpSource.props as BlueprintPropSpec[])
          : typeof rec.propId === 'string' && rec.propId.trim()
            ? [
                {
                  propId: rec.propId.trim(),
                  type: (/kundali|kundli|chart|wheel|ग्रह|कुंडली/i.test(
                    `${rec.propId} ${rawVisualDesc} ${sNarration}`,
                  )
                    ? 'kundali_wheel'
                    : /diya|lamp|दीया/i.test(`${rec.propId} ${rawVisualDesc}`)
                      ? 'diya'
                      : /book|scroll|किताब|ग्रंथ/i.test(`${rec.propId} ${rawVisualDesc}`)
                        ? 'book'
                        : 'chart') as BlueprintPropType,
                  position: 'right' as const,
                  carryState: true,
                },
              ]
            : undefined;

        const bpCharsRaw = Array.isArray(flatBpSource.characters)
          ? (flatBpSource.characters as BlueprintCharacterSpec[]).map((ch) =>
              applyDirectorEmotionToCharacter(
                {
                  ...ch,
                  ...(typeof rec.characterAction === 'string' && rec.characterAction.trim() && !ch.action
                    ? { action: rec.characterAction.trim() as BlueprintCharacterAction }
                    : {}),
                },
                rawShotEmotion,
              ),
            )
          : undefined;

        const explicitBpHouses = normalizeHouses(flatBpSource.houses ?? rec.houses, []);
        const rawDepth = typeof flatBpSource.depthPreset === 'string' ? flatBpSource.depthPreset.trim().toLowerCase() : '';
        const validDepthPreset: BlueprintDepthPreset | undefined =
          rawDepth === 'flat_2d' ||
          rawDepth === 'subtle_parallax' ||
          rawDepth === 'cinema_25d' ||
          rawDepth === 'deep_diorama' ||
          rawDepth === 'isometric_stage'
            ? rawDepth
            : rawDepth === 'cinematic_parallax'
              ? 'cinema_25d'
              : rawDepth === 'storybook_zoom'
                ? 'deep_diorama'
                : rawDepth === 'minimalist_focus'
                  ? 'subtle_parallax'
                  : undefined;

        const rawBgShapes = Array.isArray(flatBpSource.backgroundShapes)
          ? (flatBpSource.backgroundShapes as BlueprintCustomShape[])
          : Array.isArray(rec.backgroundShapes)
            ? (rec.backgroundShapes as BlueprintCustomShape[])
            : Array.isArray(recBgObj?.backgroundShapes)
              ? (recBgObj.backgroundShapes as BlueprintCustomShape[])
              : Array.isArray(recBgObj?.customShapes)
                ? (recBgObj.customShapes as BlueprintCustomShape[])
                : Array.isArray(recBgObj?.shapes)
                  ? (recBgObj.shapes as BlueprintCustomShape[])
                  : undefined;
        const rawLayers = Array.isArray(flatBpSource.layers)
          ? (flatBpSource.layers as BlueprintCustomLayerSpec[])
          : Array.isArray(rec.layers)
            ? (rec.layers as BlueprintCustomLayerSpec[])
            : Array.isArray(recBgObj?.layers)
              ? (recBgObj.layers as BlueprintCustomLayerSpec[])
              : undefined;
        const rawCustomOverride =
          flatBpSource.customOverride && typeof flatBpSource.customOverride === 'object'
            ? (flatBpSource.customOverride as BlueprintShotCustomOverride)
            : rec.customOverride && typeof rec.customOverride === 'object'
              ? (rec.customOverride as BlueprintShotCustomOverride)
              : undefined;
        const rawCanvasBaseColor =
          typeof flatBpSource.canvasBaseColor === 'string' && flatBpSource.canvasBaseColor.trim()
            ? flatBpSource.canvasBaseColor.trim()
            : typeof rec.canvasBaseColor === 'string' && rec.canvasBaseColor.trim()
              ? rec.canvasBaseColor.trim()
              : typeof recBgObj?.canvasBaseColor === 'string' && recBgObj.canvasBaseColor.trim()
                ? recBgObj.canvasBaseColor.trim()
                : undefined;
        const rawCanvasGradient =
          flatBpSource.canvasGradient && (typeof flatBpSource.canvasGradient === 'object' || typeof flatBpSource.canvasGradient === 'string')
            ? (flatBpSource.canvasGradient as BlueprintShapeGradient | string)
            : rec.canvasGradient && (typeof rec.canvasGradient === 'object' || typeof rec.canvasGradient === 'string')
              ? (rec.canvasGradient as BlueprintShapeGradient | string)
              : recBgObj?.canvasGradient && (typeof recBgObj.canvasGradient === 'object' || typeof recBgObj.canvasGradient === 'string')
                ? (recBgObj.canvasGradient as BlueprintShapeGradient | string)
                : undefined;
        const rawBgAssetRef =
          typeof flatBpSource.backgroundAssetRef === 'string' && flatBpSource.backgroundAssetRef.trim()
            ? flatBpSource.backgroundAssetRef.trim()
            : typeof rec.backgroundAssetRef === 'string' && rec.backgroundAssetRef.trim()
              ? rec.backgroundAssetRef.trim()
              : undefined;
        const rawSkyTop =
          typeof (flatBpSource.skyTop ?? rec.skyTop ?? recBgObj?.skyTop) === 'string'
            ? String(flatBpSource.skyTop ?? rec.skyTop ?? recBgObj?.skyTop).trim()
            : undefined;
        const rawSkyBottom =
          typeof (flatBpSource.skyBottom ?? rec.skyBottom ?? recBgObj?.skyBottom) === 'string'
            ? String(flatBpSource.skyBottom ?? rec.skyBottom ?? recBgObj?.skyBottom).trim()
            : undefined;
        const rawHorizonColor =
          typeof (flatBpSource.horizonColor ?? rec.horizonColor ?? recBgObj?.horizonColor) === 'string'
            ? String(flatBpSource.horizonColor ?? rec.horizonColor ?? recBgObj?.horizonColor).trim()
            : undefined;
        const rawGroundColor =
          typeof (flatBpSource.groundColor ?? rec.groundColor ?? recBgObj?.groundColor) === 'string'
            ? String(flatBpSource.groundColor ?? rec.groundColor ?? recBgObj?.groundColor).trim()
            : undefined;
        const rawTerrainStyle =
          typeof (flatBpSource.terrainStyle ?? rec.terrainStyle ?? recBgObj?.terrainStyle) === 'string'
            ? String(flatBpSource.terrainStyle ?? rec.terrainStyle ?? recBgObj?.terrainStyle).trim()
            : undefined;
        const rawSunPosition = (flatBpSource.sunPosition ?? rec.sunPosition ?? recBgObj?.sunPosition) as BlueprintShotSpec['sunPosition'];

        const parseHudBadgeCfg = (raw: unknown): BlueprintHudBadgePositionConfig | undefined => {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
          const r = raw as Record<string, unknown>;
          const out: BlueprintHudBadgePositionConfig = {};
          if (typeof r.show === 'boolean') out.show = r.show;
          if (typeof r.x === 'number' && Number.isFinite(r.x)) out.x = r.x;
          if (typeof r.y === 'number' && Number.isFinite(r.y)) out.y = r.y;
          return Object.keys(out).length > 0 ? out : undefined;
        };
        const shotBrandBadge =
          parseHudBadgeCfg(flatBpSource.brandBadge ?? rec.brandBadge) ??
          parseHudBadgeCfg(root.brandBadge);
        const shotFooterHandleConfig =
          parseHudBadgeCfg(flatBpSource.footerHandleConfig ?? rec.footerHandleConfig) ??
          parseHudBadgeCfg(root.footerHandleConfig);

        const rawDialogueTurnsSource = Array.isArray(flatBpSource.dialogueTurns)
          ? (flatBpSource.dialogueTurns as BlueprintDialogueTurn[])
          : Array.isArray(rec.dialogueTurns)
            ? (rec.dialogueTurns as BlueprintDialogueTurn[])
            : undefined;
        const synthesizedSepTurns: BlueprintDialogueTurn[] | undefined =
          !rawDialogueTurnsSource && cleanedVo && cleanedDialogue && cleanedVo !== cleanedDialogue
            ? [
                { speakerId: 'narrator', text: normalizeDevanagariDigits(cleanedVo) },
                {
                  speakerId: inferredSpeakerCharacterId || 'speaker_1',
                  ...(inferredSpeakerCharacterId ? { speakerCharacterId: inferredSpeakerCharacterId } : {}),
                  text: normalizeDevanagariDigits(cleanedDialogue),
                },
              ]
            : undefined;
        const rawDialogueTurns = (rawDialogueTurnsSource || synthesizedSepTurns)
          ? (rawDialogueTurnsSource || synthesizedSepTurns)!
              .filter((t) => t && typeof t === 'object' && !isEmptyOrPunctuationOnlyDialogue(t.text))
              .map((t) => ({ ...t, text: normalizeDevanagariDigits(String(t.text)) }))
          : undefined;
        const rawSplitScreen =
          flatBpSource.splitScreen && typeof flatBpSource.splitScreen === 'object'
            ? (flatBpSource.splitScreen as BlueprintShotSpec['splitScreen'])
            : rec.splitScreen && typeof rec.splitScreen === 'object'
              ? (rec.splitScreen as BlueprintShotSpec['splitScreen'])
              : undefined;
        const rawLightDirection =
          typeof flatBpSource.lightDirection === 'number' || typeof flatBpSource.lightDirection === 'string'
            ? flatBpSource.lightDirection
            : typeof rec.lightDirection === 'number' || typeof rec.lightDirection === 'string'
              ? rec.lightDirection
              : undefined;
        const rawLightDirectionDeg =
          typeof flatBpSource.lightDirectionDeg === 'number' && Number.isFinite(flatBpSource.lightDirectionDeg)
            ? flatBpSource.lightDirectionDeg
            : typeof rec.lightDirectionDeg === 'number' && Number.isFinite(rec.lightDirectionDeg)
              ? rec.lightDirectionDeg
              : undefined;
        const rawShotRenderModeToken = flatBpSource.renderMode ?? rec.renderMode;
        const rawShotRenderMode: BlueprintRenderMode | undefined =
          rawShotRenderModeToken === 'volumetric_25d' || rawShotRenderModeToken === '2d'
            ? rawShotRenderModeToken
            : undefined;
        const rawShotLights = sanitizeBlueprintShotLights(flatBpSource.lights ?? rec.lights);
        const rawShotAudioMood =
          typeof (flatBpSource.audioMood ?? rec.audioMood) === 'string' &&
          String(flatBpSource.audioMood ?? rec.audioMood).trim()
            ? String(flatBpSource.audioMood ?? rec.audioMood).trim()
            : undefined;
        const rawShotHorses = (flatBpSource.horses ?? rec.horses) as BlueprintShotSpec['horses'];
        const rawShotCrowd = (flatBpSource.crowd ?? rec.crowd) as BlueprintShotSpec['crowd'];
        const mappedTransition = mapDirectorTransition(flatBpSource.transition ?? rec.transition);

        // Only pre-build blueprintShot when actual characters/props/blueprint/white-screen layers exist;
        // if ONLY a descriptive `visual` string exists, let enrichStoryboardWithMasterBlueprint infer full 2.5D cast/props/backdrop!
        if (
          rawInlineBlueprint ||
          (bpCharsRaw && bpCharsRaw.length > 0) ||
          (bpPropsRaw && bpPropsRaw.length > 0) ||
          (rawBgShapes && rawBgShapes.length > 0) ||
          (rawLayers && rawLayers.length > 0) ||
          (rawShotLights && rawShotLights.length > 0) ||
          rawBgAssetRef ||
          rawSplitScreen ||
          hasAtmoBgFields ||
          Boolean(recBgObj) ||
          Boolean(rawShotHorses) ||
          Boolean(rawShotCrowd) ||
          Boolean(cleanedDialogue) ||
          flatBpSource.webgl3d !== undefined ||
          flatBpSource.scene3d !== undefined ||
          rec.webgl3d !== undefined ||
          rec.scene3d !== undefined ||
          (typeof (flatBpSource.engineLayer ?? rec.engineLayer) === 'string' &&
            String(flatBpSource.engineLayer ?? rec.engineLayer).trim().toLowerCase() === 'webgl_3d') ||
          flatBpSource.background === 'blank_canvas'
        ) {
          const explicitShotBadge = pickFirstNonEmptyString(rawInlineBlueprint?.badge, rec.badge);
          const explicitShotTitle = pickFirstNonEmptyString(
            rawInlineBlueprint?.title,
            rec.title,
            rec.shot_title,
            rec.scene_title,
            rec.heading,
          );
          const resolvedObjBgPreset =
            typeof recBgObj?.background === 'string' && recBgObj.background.trim()
              ? (recBgObj.background.trim() as BlueprintBackgroundId)
              : undefined;
          assembledBlueprintShot = {
            ...(rawInlineBlueprint ? (rawInlineBlueprint as Partial<BlueprintShotSpec>) : {}),
            narration: sNarration,
            durationSec,
            captionText: sCaption,
            ...(explicitShotTitle
              ? { title: normalizeDevanagariDigits(stripSsmlBreakTags(explicitShotTitle)) }
              : hasExplicitEmptyTitle
                ? { title: '', hideTitle: true }
                : {}),
            ...(explicitShotBadge
              ? { badge: normalizeDevanagariDigits(stripSsmlBreakTags(explicitShotBadge)) }
              : hasExplicitEmptyBadge
                ? { badge: '' }
                : {}),
            ...(shotBrandBadge ? { brandBadge: shotBrandBadge } : {}),
            ...(shotFooterHandleConfig ? { footerHandleConfig: shotFooterHandleConfig } : {}),
            ...(typeof flatBpSource.sceneType === 'string'
              ? { sceneType: flatBpSource.sceneType as BlueprintSceneType }
              : {}),
            ...(typeof flatBpSource.background === 'string'
              ? { background: flatBpSource.background as BlueprintBackgroundId }
              : resolvedObjBgPreset
                ? { background: resolvedObjBgPreset }
                : hasAtmoBgFields || rawBgShapes?.length || rawLayers?.length || rawCanvasGradient || rawCanvasBaseColor
                  ? { background: 'blank_canvas' as BlueprintBackgroundId }
                  : {}),
            ...(rawCanvasBaseColor ? { canvasBaseColor: rawCanvasBaseColor } : {}),
            ...(rawCanvasGradient ? { canvasGradient: rawCanvasGradient } : {}),
            ...(rawSkyTop ? { skyTop: rawSkyTop } : {}),
            ...(rawSkyBottom ? { skyBottom: rawSkyBottom } : {}),
            ...(rawHorizonColor ? { horizonColor: rawHorizonColor } : {}),
            ...(rawGroundColor ? { groundColor: rawGroundColor } : {}),
            ...(rawTerrainStyle ? { terrainStyle: rawTerrainStyle } : {}),
            ...(rawSunPosition !== undefined ? { sunPosition: rawSunPosition } : {}),
            ...(rawBgAssetRef ? { backgroundAssetRef: rawBgAssetRef } : {}),
            ...(descriptiveVisualPrompt && !rawInlineBlueprint?.customScenePrompt
              ? { customScenePrompt: descriptiveVisualPrompt }
              : {}),
            ...(rawBgShapes !== undefined ? { backgroundShapes: rawBgShapes } : {}),
            ...(bpCharsRaw !== undefined ? { characters: bpCharsRaw } : {}),
            ...(bpPropsRaw !== undefined ? { props: bpPropsRaw } : {}),
            ...(rawLayers !== undefined ? { layers: rawLayers } : {}),
            ...(rawCustomOverride ? { customOverride: rawCustomOverride } : {}),
            ...(validDepthPreset ? { depthPreset: validDepthPreset } : {}),
            ...(explicitBpHouses.length > 0 ? { houses: explicitBpHouses } : {}),
            ...(rawDialogueTurns && rawDialogueTurns.length > 0
              ? { dialogueTurns: rawDialogueTurns }
              : {}),
            ...(rawSplitScreen ? { splitScreen: rawSplitScreen } : {}),
            ...(rawLightDirection !== undefined ? { lightDirection: rawLightDirection } : {}),
            ...(rawLightDirectionDeg !== undefined ? { lightDirectionDeg: rawLightDirectionDeg } : {}),
            ...(rawShotRenderMode !== undefined ? { renderMode: rawShotRenderMode } : {}),
            ...(rawShotLights && rawShotLights.length > 0 ? { lights: rawShotLights } : {}),
            ...(flatBpSource.camera !== undefined
              ? { camera: flatBpSource.camera as BlueprintShotSpec['camera'] }
              : rec.camera !== undefined
                ? { camera: rec.camera as BlueprintShotSpec['camera'] }
                : {}),
            ...(typeof (flatBpSource.cameraAngle ?? rec.cameraAngle) === 'string'
              ? { cameraAngle: String(flatBpSource.cameraAngle ?? rec.cameraAngle).trim() as BlueprintCameraAngle }
              : {}),
            ...(typeof (flatBpSource.cameraMove ?? rec.cameraMove) === 'string'
              ? { cameraMove: String(flatBpSource.cameraMove ?? rec.cameraMove).trim() }
              : {}),
            ...(typeof (flatBpSource.cameraZoom ?? rec.cameraZoom) === 'number'
              ? { cameraZoom: Number(flatBpSource.cameraZoom ?? rec.cameraZoom) }
              : {}),
            ...(Array.isArray(flatBpSource.cameraKeyframes ?? rec.cameraKeyframes)
              ? { cameraKeyframes: (flatBpSource.cameraKeyframes ?? rec.cameraKeyframes) as BlueprintCameraKeyframe[] }
              : {}),
            ...(typeof (flatBpSource.pitchDeg ?? rec.pitchDeg) === 'number'
              ? { pitchDeg: Number(flatBpSource.pitchDeg ?? rec.pitchDeg) }
              : {}),
            ...(typeof (flatBpSource.rollDeg ?? rec.rollDeg) === 'number'
              ? { rollDeg: Number(flatBpSource.rollDeg ?? rec.rollDeg) }
              : {}),
            ...(typeof (flatBpSource.orbitDeg ?? rec.orbitDeg) === 'number'
              ? { orbitDeg: Number(flatBpSource.orbitDeg ?? rec.orbitDeg) }
              : {}),
            ...(typeof (flatBpSource.fromOrbitDeg ?? rec.fromOrbitDeg) === 'number'
              ? { fromOrbitDeg: Number(flatBpSource.fromOrbitDeg ?? rec.fromOrbitDeg) }
              : {}),
            ...(typeof (flatBpSource.toOrbitDeg ?? rec.toOrbitDeg) === 'number'
              ? { toOrbitDeg: Number(flatBpSource.toOrbitDeg ?? rec.toOrbitDeg) }
              : {}),
            ...(typeof (flatBpSource.targetX ?? flatBpSource.orbitTargetX ?? rec.targetX ?? rec.orbitTargetX) === 'number'
              ? { targetX: Number(flatBpSource.targetX ?? flatBpSource.orbitTargetX ?? rec.targetX ?? rec.orbitTargetX) }
              : {}),
            ...(typeof (flatBpSource.targetY ?? flatBpSource.orbitTargetY ?? rec.targetY ?? rec.orbitTargetY) === 'number'
              ? { targetY: Number(flatBpSource.targetY ?? flatBpSource.orbitTargetY ?? rec.targetY ?? rec.orbitTargetY) }
              : {}),
            ...(inferredSpeakerCharacterId
              ? { speakerCharacterId: inferredSpeakerCharacterId }
              : {}),
            ...(cleanedDialogue ? { dialogue: normalizeDevanagariDigits(cleanedDialogue) } : {}),
            ...(rawShotEmotion ? { emotion: rawShotEmotion } : {}),
            ...(rawShotAudioMood ? { audioMood: rawShotAudioMood } : {}),
            ...(rawShotHorses !== undefined ? { horses: rawShotHorses } : {}),
            ...(rawShotCrowd !== undefined ? { crowd: rawShotCrowd } : {}),
            ...(mappedTransition ? { transition: mappedTransition } : {}),
            ...(typeof (flatBpSource.accentColor ?? rec.accentColor) === 'string' &&
            String(flatBpSource.accentColor ?? rec.accentColor).trim()
              ? { accentColor: String(flatBpSource.accentColor ?? rec.accentColor).trim() }
              : {}),
            ...(typeof (flatBpSource.autoExtendDuration ?? rec.autoExtendDuration) === 'boolean'
              ? {
                  autoExtendDuration: Boolean(
                    flatBpSource.autoExtendDuration ?? rec.autoExtendDuration,
                  ),
                }
              : {}),
            ...(typeof flatBpSource.autoFocusSpeaker === 'boolean'
              ? { autoFocusSpeaker: flatBpSource.autoFocusSpeaker }
              : typeof rec.autoFocusSpeaker === 'boolean'
                ? { autoFocusSpeaker: rec.autoFocusSpeaker }
                : {}),
            ...(typeof flatBpSource.captionStrokeColor === 'string' && flatBpSource.captionStrokeColor.trim()
              ? { captionStrokeColor: flatBpSource.captionStrokeColor.trim() }
              : typeof rec.captionStrokeColor === 'string' && rec.captionStrokeColor.trim()
                ? { captionStrokeColor: rec.captionStrokeColor.trim() }
                : {}),
            ...(typeof flatBpSource.captionStrokeWidth === 'number' && Number.isFinite(flatBpSource.captionStrokeWidth)
              ? { captionStrokeWidth: flatBpSource.captionStrokeWidth }
              : typeof rec.captionStrokeWidth === 'number' && Number.isFinite(rec.captionStrokeWidth)
                ? { captionStrokeWidth: rec.captionStrokeWidth }
                : {}),
            ...(typeof flatBpSource.textOutline === 'boolean'
              ? { textOutline: flatBpSource.textOutline }
              : typeof rec.textOutline === 'boolean'
                ? { textOutline: rec.textOutline }
                : {}),
            ...(() => {
              const pickVal = <T,>(key: string): T | undefined =>
                flatBpSource[key] !== undefined
                  ? (flatBpSource[key] as T)
                  : rec[key] !== undefined
                    ? (rec[key] as T)
                    : undefined;
              const rawAmbient = pickVal<string>('ambientEffect') ?? pickVal<string>('ambient_effect');
              const rawSfx = pickVal<string>('sfx') ?? pickVal<string>('sfxCue') ?? pickVal<string>('sfx_cue');
              const rawSfxVol = pickVal<number>('sfxVolume') ?? pickVal<number>('sfx_volume');
              const rawParticles = pickVal<BlueprintShotSpec['particleEmitters']>('particleEmitters');
              const rawDof = pickVal<BlueprintShotSpec['depthOfField']>('depthOfField');
              const rawMotionBlur = pickVal<BlueprintShotSpec['motionBlur']>('motionBlur');
              const rawTiltDeg = pickVal<number>('tiltDeg');
              const rawHoldEnd = pickVal<number>('holdEndSec');
              const rawHideHud = pickVal<boolean>('hideHud');
              const rawHideCaption = pickVal<boolean>('hideCaption');
              const rawCapX = pickVal<number>('captionX');
              const rawCapY = pickVal<number>('captionY');
              const rawCapW = pickVal<number>('captionWidth');
              const rawCapAlign = pickVal<BlueprintShotSpec['captionAlign']>('captionAlign');
              const rawCapVariant = pickVal<string>('captionVariant') ?? pickVal<string>('caption_variant');
              const normCapVariant = normalizeBlueprintCaptionVariant(rawCapVariant);
              const rawCapBg = pickVal<string>('captionBgColor');
              const rawCapText = pickVal<string>('captionTextColor');
              const rawCapHighlight = pickVal<string>('captionHighlightColor');
              const rawCapBorder = pickVal<string>('captionBorderColor');
              const rawCapRadius = pickVal<number>('captionBorderRadius');
              const rawCapSize = pickVal<number>('captionFontSize');
              const rawCapAutoShrink = pickVal<boolean>('captionAutoShrink');
              const rawCardStyle = pickVal<BlueprintShotSpec['cardStyle']>('cardStyle');
              const rawFontFamily = pickVal<string>('fontFamily');
              const rawFontWeight = pickVal<BlueprintShotSpec['fontWeight']>('fontWeight');
              const rawLightingMood = pickVal<BlueprintShotSpec['lightingMood']>('lightingMood') ?? pickVal<BlueprintShotSpec['lightingMood']>('lighting_mood');
              const rawLighting = pickVal<BlueprintShotSpec['lighting']>('lighting');
              const rawRimLight = pickVal<number>('rimLightIntensity') ?? pickVal<number>('rim_light_intensity');
              const rawShadowOp = pickVal<number>('shadowOpacity') ?? pickVal<number>('shadow_opacity');
              const rawDepthHaze = pickVal<number>('depthHaze') ?? pickVal<number>('depth_haze');
              const rawEasing = pickVal<BlueprintShotSpec['easing']>('easing');
              const rawFocusTarget = pickVal<BlueprintShotSpec['focusTarget']>('focusTarget');
              const rawSpeaker = pickVal<string>('speaker');
              const rawSpeakerGender = pickVal<BlueprintShotSpec['speakerGender']>('speakerGender');
              const rawVoicePitch = pickVal<number>('voicePitch');
              const rawVoiceRate = pickVal<number>('voiceRate');
              const rawIsNarrator = pickVal<boolean>('isNarrator');
              const rawItems = pickVal<unknown[]>('items');
              const cleanItems = Array.isArray(rawItems)
                ? rawItems.map((it) => (typeof it === 'string' ? it.trim() : '')).filter(Boolean)
                : undefined;
              const rawLeftLabel = pickVal<string>('leftLabel');
              const rawLeftText = pickVal<string>('leftText');
              const rawRightLabel = pickVal<string>('rightLabel');
              const rawRightText = pickVal<string>('rightText');
              const rawCallout = pickVal<string>('highlightCallout');
              const rawStyleOverrideId = pickVal<string>('styleOverrideId');
              const rawSpeakerNorm = typeof rawSpeaker === 'string' ? rawSpeaker.trim().toLowerCase() : '';
              const normalizedSpeaker: BlueprintShotSpec['speaker'] =
                rawSpeakerNorm === 'male' ? 'male' : rawSpeakerNorm === 'female' ? 'female' : undefined;
              return {
                ...(typeof rawAmbient === 'string' && rawAmbient.trim()
                  ? { ambientEffect: rawAmbient.trim().toLowerCase() as BlueprintShotSpec['ambientEffect'] }
                  : {}),
                ...(typeof rawSfx === 'string' && rawSfx.trim()
                  ? {
                      sfx: rawSfx.trim().toLowerCase() as BlueprintShotSpec['sfx'],
                      sfxCue: rawSfx.trim().toLowerCase() as BlueprintShotSpec['sfxCue'],
                    }
                  : {}),
                ...(typeof rawSfxVol === 'number' && Number.isFinite(rawSfxVol)
                  ? { sfxVolume: Number(Math.max(0, Math.min(1, rawSfxVol)).toFixed(3)) }
                  : {}),
                ...(Array.isArray(rawParticles) && rawParticles.length > 0
                  ? { particleEmitters: rawParticles }
                  : {}),
                ...(rawDof !== undefined ? { depthOfField: rawDof } : {}),
                ...(typeof rawMotionBlur === 'boolean' || (typeof rawMotionBlur === 'number' && Number.isFinite(rawMotionBlur))
                  ? { motionBlur: rawMotionBlur }
                  : {}),
                ...(typeof rawTiltDeg === 'number' && Number.isFinite(rawTiltDeg) ? { tiltDeg: rawTiltDeg } : {}),
                ...(typeof rawHoldEnd === 'number' && Number.isFinite(rawHoldEnd) ? { holdEndSec: rawHoldEnd } : {}),
                ...(typeof rawHideHud === 'boolean' ? { hideHud: rawHideHud } : {}),
                ...(typeof rawHideCaption === 'boolean' ? { hideCaption: rawHideCaption } : {}),
                ...(typeof rawCapX === 'number' && Number.isFinite(rawCapX) ? { captionX: rawCapX } : {}),
                ...(typeof rawCapY === 'number' && Number.isFinite(rawCapY) ? { captionY: rawCapY } : {}),
                ...(typeof rawCapW === 'number' && Number.isFinite(rawCapW) ? { captionWidth: rawCapW } : {}),
                ...(typeof rawCapAlign === 'string' && rawCapAlign.trim() ? { captionAlign: rawCapAlign } : {}),
                ...(normCapVariant ? { captionVariant: normCapVariant } : {}),
                ...(typeof rawCapBg === 'string' && rawCapBg.trim() ? { captionBgColor: rawCapBg.trim() } : {}),
                ...(typeof rawCapText === 'string' && rawCapText.trim() ? { captionTextColor: rawCapText.trim() } : {}),
                ...(typeof rawCapHighlight === 'string' && rawCapHighlight.trim()
                  ? { captionHighlightColor: rawCapHighlight.trim() }
                  : {}),
                ...(typeof rawCapBorder === 'string' && rawCapBorder.trim()
                  ? { captionBorderColor: rawCapBorder.trim() }
                  : {}),
                ...(typeof rawCapRadius === 'number' && Number.isFinite(rawCapRadius)
                  ? { captionBorderRadius: rawCapRadius }
                  : {}),
                ...(typeof rawCapSize === 'number' && Number.isFinite(rawCapSize)
                  ? { captionFontSize: rawCapSize }
                  : {}),
                ...(typeof rawCapAutoShrink === 'boolean' ? { captionAutoShrink: rawCapAutoShrink } : {}),
                ...(rawCardStyle && typeof rawCardStyle === 'object' && !Array.isArray(rawCardStyle)
                  ? { cardStyle: rawCardStyle }
                  : {}),
                ...(typeof rawFontFamily === 'string' && rawFontFamily.trim() ? { fontFamily: rawFontFamily.trim() } : {}),
                ...(rawFontWeight !== undefined ? { fontWeight: rawFontWeight } : {}),
                ...(typeof rawLightingMood === 'string' && rawLightingMood.trim()
                  ? { lightingMood: rawLightingMood.trim().toLowerCase() as BlueprintShotSpec['lightingMood'] }
                  : {}),
                ...(rawLighting && typeof rawLighting === 'object' && !Array.isArray(rawLighting)
                  ? { lighting: rawLighting }
                  : {}),
                ...(typeof rawRimLight === 'number' && Number.isFinite(rawRimLight)
                  ? { rimLightIntensity: rawRimLight }
                  : {}),
                ...(typeof rawShadowOp === 'number' && Number.isFinite(rawShadowOp)
                  ? { shadowOpacity: rawShadowOp }
                  : {}),
                ...(typeof rawDepthHaze === 'number' && Number.isFinite(rawDepthHaze)
                  ? { depthHaze: rawDepthHaze }
                  : {}),
                ...(typeof rawEasing === 'string' && rawEasing.trim() ? { easing: rawEasing } : {}),
                ...(typeof rawFocusTarget === 'string' && rawFocusTarget.trim()
                  ? { focusTarget: rawFocusTarget }
                  : {}),
                ...(normalizedSpeaker ? { speaker: normalizedSpeaker } : {}),
                ...(typeof rawSpeakerGender === 'string' && rawSpeakerGender.trim()
                  ? { speakerGender: rawSpeakerGender }
                  : {}),
                ...(typeof rawVoicePitch === 'number' && Number.isFinite(rawVoicePitch)
                  ? { voicePitch: rawVoicePitch }
                  : {}),
                ...(typeof rawVoiceRate === 'number' && Number.isFinite(rawVoiceRate)
                  ? { voiceRate: rawVoiceRate }
                  : {}),
                ...(typeof rawIsNarrator === 'boolean' ? { isNarrator: rawIsNarrator } : {}),
                ...(cleanItems && cleanItems.length > 0 ? { items: cleanItems } : {}),
                ...(typeof rawLeftLabel === 'string' && rawLeftLabel.trim() ? { leftLabel: rawLeftLabel.trim() } : {}),
                ...(typeof rawLeftText === 'string' && rawLeftText.trim() ? { leftText: rawLeftText.trim() } : {}),
                ...(typeof rawRightLabel === 'string' && rawRightLabel.trim() ? { rightLabel: rawRightLabel.trim() } : {}),
                ...(typeof rawRightText === 'string' && rawRightText.trim() ? { rightText: rawRightText.trim() } : {}),
                ...(typeof rawCallout === 'string' && rawCallout.trim() ? { highlightCallout: rawCallout.trim() } : {}),
                ...(typeof rawStyleOverrideId === 'string' && rawStyleOverrideId.trim()
                  ? { styleOverrideId: rawStyleOverrideId.trim() }
                  : {}),
                ...(flatBpSource.engineLayer !== undefined
                  ? { engineLayer: flatBpSource.engineLayer as BlueprintEngineLayer }
                  : rec.engineLayer !== undefined
                    ? { engineLayer: rec.engineLayer as BlueprintEngineLayer }
                    : {}),
                ...(flatBpSource.webgl3d !== undefined
                  ? { webgl3d: flatBpSource.webgl3d as BlueprintAddonWebgl3dConfig }
                  : rec.webgl3d !== undefined
                    ? { webgl3d: rec.webgl3d as BlueprintAddonWebgl3dConfig }
                    : {}),
                ...(flatBpSource.scene3d !== undefined
                  ? { scene3d: flatBpSource.scene3d as BlueprintAddonWebgl3dConfig }
                  : rec.scene3d !== undefined
                    ? { scene3d: rec.scene3d as BlueprintAddonWebgl3dConfig }
                    : {}),
                ...(typeof (flatBpSource.layerOrder ?? rec.layerOrder) === 'string'
                  ? { layerOrder: String(flatBpSource.layerOrder ?? rec.layerOrder).trim() }
                  : {}),
                ...(typeof (flatBpSource.depthMode ?? rec.depthMode) === 'string'
                  ? { depthMode: String(flatBpSource.depthMode ?? rec.depthMode).trim() }
                  : {}),
              };
            })(),
          };
        }
      }

      return {
        scene_type: mapToV3SceneType(rawSceneType, idx, sliced.length),
        camera_move: rawCamera as V3CameraMove | undefined,
        duration_sec: durationSec,
        kicker: sKicker,
        title: sTitle,
        caption: sCaption,
        narration: sNarration,
        elevenlabs_script: sEleven,
        visual: rawSceneType,
        durationSec,
        houses: normalizeHouses(rec.houses, hasExplicitRootHouses && idx === 0 ? rootHouses : []),
        accent_keyword: rawAccent as V3AccentKeyword | undefined,
        slices: Array.isArray(rec.slices)
          ? normalizeSlices(rec.slices, [])
          : idx === 0
            ? rootSlices.map((s) => ({ ...s }))
            : [],
        ...(typeof rec.imageUrl === 'string' && rec.imageUrl.trim()
          ? { imageUrl: rec.imageUrl.trim() }
          : {}),
        ...(typeof rec.videoUrl === 'string' && rec.videoUrl.trim()
          ? { videoUrl: rec.videoUrl.trim() }
          : {}),
        ...(descriptiveVisualPrompt ? { imagePrompt: descriptiveVisualPrompt } : {}),
        ...(rec.layoutMode === 'split_compare' ||
        rec.layoutMode === 'bullet_list_123' ||
        rec.layoutMode === 'standard_emblem'
          ? { layoutMode: rec.layoutMode }
          : {}),
        ...(rec.visualModeOverride === 'vedic_vector' ||
        rec.visualModeOverride === 'ai_cinematic' ||
        rec.visualModeOverride === 'hybrid_kundli' ||
        rec.visualModeOverride === 'cinema_3d_space' ||
        rec.visualModeOverride === 'parallax_25d' ||
        rec.visualModeOverride === 'digital_human_3d'
          ? { visualModeOverride: rec.visualModeOverride }
          : {}),
        ...(rec.avatarRig && typeof rec.avatarRig === 'object'
          ? { avatarRig: { ...(rec.avatarRig as Partial<AvatarShotRigSettings>) } }
          : {}),
        ...(rec.directorSpec && typeof rec.directorSpec === 'object'
          ? { directorSpec: { ...(rec.directorSpec as ShotDirectorSpec) } }
          : {}),
        ...(() => {
          const rawDir =
            existingCa?.customDirective && typeof existingCa.customDirective === 'object'
              ? (existingCa.customDirective as Record<string, unknown>)
              : rec.customDirective && typeof rec.customDirective === 'object'
                ? (rec.customDirective as Record<string, unknown>)
                : rec.card && typeof rec.card === 'object'
                  ? (rec.card as Record<string, unknown>)
                  : null;
          const rawItems = Array.isArray(rawDir?.items)
            ? rawDir.items
            : Array.isArray(rec.items)
              ? rec.items
              : Array.isArray(rec.bullets)
                ? rec.bullets
                : Array.isArray(rec.points)
                  ? rec.points
                  : undefined;
          const rawAnimName =
            typeof rawDir?.rawAnimationName === 'string'
              ? rawDir.rawAnimationName
              : typeof rawDir?.layout === 'string'
                ? rawDir.layout
                : typeof rec.animation === 'string'
                  ? rec.animation
                  : typeof rec.layout === 'string'
                    ? rec.layout
                    : typeof rec.cardType === 'string'
                      ? rec.cardType
                      : undefined;
          const hasHints = Boolean(
            rawDir ||
              (rawItems && rawItems.length > 0) ||
              rawAnimName ||
              typeof rec.badge === 'string' ||
              typeof rec.cardTitle === 'string' ||
              typeof rec.highlight === 'string' ||
              typeof rec.left === 'string' ||
              typeof rec.right === 'string' ||
              typeof rec.motion === 'string' ||
              typeof rec.motionDirection === 'string',
          );
          if (!existingCa && !hasHints && !assembledBlueprintShot) return {};
          const mergedDirective: CustomShotVisualDirective | undefined = hasHints
            ? {
                ...(rawDir ? (rawDir as CustomShotVisualDirective) : {}),
                ...(typeof rec.cardTitle === 'string' && !rawDir?.cardTitle ? { cardTitle: rec.cardTitle } : {}),
                ...(typeof rec.badge === 'string' && !rawDir?.badge ? { badge: rec.badge } : {}),
                ...(typeof rec.highlight === 'string' && !rawDir?.highlightCallout
                  ? { highlightCallout: rec.highlight }
                  : {}),
                ...(typeof rec.left === 'string' && !rawDir?.leftText ? { leftText: rec.left } : {}),
                ...(typeof rec.right === 'string' && !rawDir?.rightText ? { rightText: rec.right } : {}),
                ...(rawItems && rawItems.length > 0
                  ? {
                      items: rawItems
                        .map((it) => (typeof it === 'string' ? it.trim() : ''))
                        .filter(Boolean)
                        .slice(0, 4),
                    }
                  : {}),
                ...(rawAnimName ? { rawAnimationName: rawAnimName } : {}),
                ...(typeof rec.motion === 'string' && !rawDir?.motionDirection
                  ? { motionDirection: rec.motion as CustomShotMotionDirection }
                  : typeof rec.motionDirection === 'string' && !rawDir?.motionDirection
                    ? { motionDirection: rec.motionDirection as CustomShotMotionDirection }
                    : {}),
              }
            : existingCa?.customDirective;
          return {
            customAnim: {
              ...(existingCa || {}),
              ...(assembledBlueprintShot ? { blueprintShot: assembledBlueprintShot } : {}),
              ...(mergedDirective ? { customDirective: mergedDirective } : {}),
            },
          };
        })(),
        ...(rec.useAiImage === true ? { useAiImage: true } : {}),
        ...(rec.cast && typeof rec.cast === 'object'
          ? { cast: { ...(rec.cast as ShotCastConfig) } }
          : {}),
        ...(rec.speaker === 'male' || rec.speaker === 'female'
          ? { speaker: rec.speaker }
          : {}),
        ...(typeof rec.speakerCharacterId === 'string' && rec.speakerCharacterId.trim()
          ? { speakerCharacterId: rec.speakerCharacterId.trim().slice(0, 48) }
          : {}),
        ...(rec.engineLayer !== undefined ? { engineLayer: rec.engineLayer as BlueprintEngineLayer } : {}),
        ...(rec.webgl3d !== undefined ? { webgl3d: rec.webgl3d as BlueprintAddonWebgl3dConfig } : {}),
        ...(rec.scene3d !== undefined ? { scene3d: rec.scene3d as BlueprintAddonWebgl3dConfig } : {}),
        ...(typeof rec.layerOrder === 'string' ? { layerOrder: rec.layerOrder.trim() } : {}),
        ...(typeof rec.depthMode === 'string' ? { depthMode: rec.depthMode.trim() } : {}),
        ...(explicitParsedDur !== null && (isExplicitMasterBlueprintDoc || Boolean(assembledBlueprintShot))
          ? { authoredDurationLocked: true }
          : {}),
      };
    });
  }

  const brandObj = (root.brand && typeof root.brand === 'object' ? root.brand : {}) as Record<
    string,
    unknown
  >;
  const rawPresetCandidate =
    typeof root.preset === 'string' && root.preset.trim()
      ? root.preset.trim()
      : typeof root.visualPreset === 'string' && root.visualPreset.trim()
        ? root.visualPreset.trim()
        : '';
  const normalizedPresetCandidate =
    rawPresetCandidate === 'custom' ? 'custom_topic' : rawPresetCandidate;
  const presetFromJson = CREATOR_VISUAL_PRESETS.some((p) => p.id === normalizedPresetCandidate)
    ? (normalizedPresetCandidate as VisualPresetId)
    : brand.visualPreset;

  const languageFromJson: ScriptLanguageId = (() => {
    const rawLangStr = typeof root.language === 'string' ? root.language.trim() : '';
    if (!rawLangStr) return brand.language;
    if (SCRIPT_LANGUAGE_OPTIONS.some((l) => l.id === rawLangStr)) {
      return rawLangStr as ScriptLanguageId;
    }
    const lowerLang = rawLangStr.toLowerCase();
    if (lowerLang === 'en' || lowerLang.startsWith('en-') || lowerLang.startsWith('en_') || lowerLang === 'english') {
      return 'english';
    }
    if (lowerLang === 'hinglish' || lowerLang === 'roman_hindi' || lowerLang === 'roman hindi') {
      return 'hinglish';
    }
    if (lowerLang === 'mr' || lowerLang.startsWith('mr-') || lowerLang.startsWith('mr_') || lowerLang === 'marathi') {
      return 'marathi';
    }
    if (lowerLang === 'gu' || lowerLang.startsWith('gu-') || lowerLang.startsWith('gu_') || lowerLang === 'gujarati') {
      return 'gujarati';
    }
    if (lowerLang === 'bn' || lowerLang.startsWith('bn-') || lowerLang.startsWith('bn_') || lowerLang === 'bengali' || lowerLang === 'bangla') {
      return 'bengali';
    }
    if (lowerLang === 'hi' || lowerLang.startsWith('hi-') || lowerLang.startsWith('hi_') || lowerLang === 'hindi') {
      return 'hindi_devanagari';
    }
    repairs.push(
      `Unknown JSON language "${rawLangStr}" replaced with "${brand.language}".`,
    );
    return brand.language;
  })();

  const rawLogoUrl =
    typeof brandObj.logo === 'string' && brandObj.logo.trim()
      ? brandObj.logo.trim()
      : typeof brandObj.logoUrl === 'string'
        ? brandObj.logoUrl.trim()
        : brand.logoUrl.trim();
  const safeLogoUrl = /^\s*javascript:/i.test(rawLogoUrl) ? '' : rawLogoUrl;
  const pickNonEmptyBrandStr = (val: unknown): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (!trimmed || trimmed.toLowerCase() === '@mycreatorhandle') return undefined;
    return trimmed;
  };
  const hasExplicitEmptyBrand =
    (typeof root.brandName === 'string' && root.brandName.trim() === '') ||
    (typeof brandObj.channelName === 'string' && brandObj.channelName.trim() === '') ||
    (typeof brandObj.name === 'string' && brandObj.name.trim() === '') ||
    (typeof brandObj.brandName === 'string' && brandObj.brandName.trim() === '');
  const resolvedBrandName =
    pickNonEmptyBrandStr(root.brandName) ??
    pickNonEmptyBrandStr(brandObj.channelName) ??
    pickNonEmptyBrandStr(brandObj.name) ??
    pickNonEmptyBrandStr(brandObj.brandName) ??
    (hasExplicitEmptyBrand ? '' : brand.brandName.trim());
  const hasExplicitEmptyFooter =
    (typeof root.footerHandle === 'string' && root.footerHandle.trim() === '') ||
    (typeof root.websiteCta === 'string' && root.websiteCta.trim() === '') ||
    (typeof brandObj.footerHandle === 'string' && brandObj.footerHandle.trim() === '') ||
    (typeof brandObj.footerUrl === 'string' && brandObj.footerUrl.trim() === '') ||
    (typeof brandObj.cta === 'string' && brandObj.cta.trim() === '') ||
    (typeof brandObj.websiteCta === 'string' && brandObj.websiteCta.trim() === '');
  const resolvedFooterUrl =
    pickNonEmptyBrandStr(root.footerHandle) ??
    pickNonEmptyBrandStr(root.websiteCta) ??
    pickNonEmptyBrandStr(brandObj.footerHandle) ??
    pickNonEmptyBrandStr(brandObj.footerUrl) ??
    pickNonEmptyBrandStr(brandObj.cta) ??
    pickNonEmptyBrandStr(brandObj.websiteCta) ??
    (hasExplicitEmptyFooter ? '' : brand.websiteCta.trim());
  const resolvedPlacementMode: BrandPlacementMode = BRAND_PLACEMENT_OPTIONS.some(
    (o) => o.id === brandObj.placementMode,
  )
    ? (brandObj.placementMode as BrandPlacementMode)
    : brand.placementMode || 'always_on';
  const resolvedCustomBrandShots =
    typeof brandObj.customBrandShots === 'string'
      ? brandObj.customBrandShots.trim()
      : (brand.customBrandShots || '').trim();

  const scenes = enforceDiverseSceneVisuals(rawMappedScenes, rootTitle, presetFromJson, {
    allowShortLockedAudio: Boolean(options?.hasLockedExternalAudio),
  });

  const joinedNarration = scenes
    .map((s) => s.narration || s.caption)
    .filter(Boolean)
    .join(' ')
    .trim();
  // Always keep root narration 100% synchronized with the cleaned, ellipse-free scene narrations
  const narration =
    joinedNarration ||
    (typeof root.narration === 'string' && root.narration.trim()
      ? sanitizeNaturalHindiEnding(stripSsmlBreakTags(root.narration))
      : '');

  const joinedEleven = scenes
    .map((s) => s.elevenlabs_script || s.narration)
    .filter(Boolean)
    .join(' ')
    .trim();
  const elevenlabs_script =
    joinedEleven ||
    (typeof root.elevenlabs_script === 'string' && root.elevenlabs_script.trim()
      ? root.elevenlabs_script.replace(/\s*(?:\.{2,}|…+)\s*/gu, ' ').trim()
      : narration);

  const rawBlueprintCfg =
    root.blueprintConfig && typeof root.blueprintConfig === 'object'
      ? (root.blueprintConfig as Record<string, unknown>)
      : null;
  const parsedBlueprintConfig: NormalizedStoryboardDoc['blueprintConfig'] = rawBlueprintCfg
    ? {
        depthMode:
          rawBlueprintCfg.depthMode === 'storybook_zoom' ||
          rawBlueprintCfg.depthMode === 'minimalist_focus' ||
          rawBlueprintCfg.depthMode === 'custom'
            ? rawBlueprintCfg.depthMode
            : 'cinematic_parallax',
        wpm:
          typeof rawBlueprintCfg.wpm === 'number' && Number.isFinite(rawBlueprintCfg.wpm)
            ? Math.max(100, Math.min(200, Math.round(rawBlueprintCfg.wpm)))
            : 145,
        segmentationMode:
          rawBlueprintCfg.segmentationMode === 'short_punchy' ||
          rawBlueprintCfg.segmentationMode === 'paragraph'
            ? rawBlueprintCfg.segmentationMode
            : 'sentence_punctuation',
        safeZoneLock1080x1920: rawBlueprintCfg.safeZoneLock1080x1920 !== false,
        devanagariAutoShrink: rawBlueprintCfg.devanagariAutoShrink !== false,
        ...(rawBlueprintCfg.renderMode === 'volumetric_25d' || rawBlueprintCfg.renderMode === '2d'
          ? { renderMode: rawBlueprintCfg.renderMode as BlueprintRenderMode }
          : {}),
      }
    : undefined;
  const rawDocRenderMode: BlueprintRenderMode | undefined =
    root.renderMode === 'volumetric_25d' || root.renderMode === '2d'
      ? (root.renderMode as BlueprintRenderMode)
      : parsedBlueprintConfig?.renderMode;

  const rawFormatObj =
    root.format && typeof root.format === 'object' && !Array.isArray(root.format)
      ? (root.format as Record<string, unknown>)
      : null;
  const rawFormatRatioCandidate =
    typeof rawFormatObj?.aspectRatio === 'string'
      ? rawFormatObj.aspectRatio.trim()
      : typeof root.aspectRatio === 'string'
        ? root.aspectRatio.trim()
        : '';
  const rawFormatW =
    typeof rawFormatObj?.width === 'number' && Number.isFinite(rawFormatObj.width) ? rawFormatObj.width : 0;
  const rawFormatH =
    typeof rawFormatObj?.height === 'number' && Number.isFinite(rawFormatObj.height) ? rawFormatObj.height : 0;
  const inferredDimRatio: RenderAspectRatio | undefined =
    rawFormatW > 0 && rawFormatH > 0
      ? rawFormatW > rawFormatH * 1.15
        ? '16:9'
        : rawFormatH > rawFormatW * 1.35
          ? '9:16'
          : Math.abs(rawFormatW - rawFormatH) / Math.max(rawFormatW, rawFormatH) < 0.08
            ? '1:1'
            : '4:5'
      : undefined;
  const parsedFormatAspectRatio: RenderAspectRatio | undefined =
    rawFormatRatioCandidate === '16:9' ||
    rawFormatRatioCandidate === '9:16' ||
    rawFormatRatioCandidate === '4:5' ||
    rawFormatRatioCandidate === '1:1'
      ? rawFormatRatioCandidate
      : inferredDimRatio;
  const parsedFormat: NormalizedStoryboardDoc['format'] =
    parsedFormatAspectRatio || rawFormatObj
      ? {
          ...(parsedFormatAspectRatio ? { aspectRatio: parsedFormatAspectRatio } : {}),
          ...(typeof rawFormatObj?.resolution === 'string' && rawFormatObj.resolution.trim()
            ? { resolution: rawFormatObj.resolution.trim() }
            : {}),
          ...(typeof rawFormatObj?.fps === 'number' && Number.isFinite(rawFormatObj.fps)
            ? { fps: rawFormatObj.fps }
            : {}),
        }
      : undefined;

  const rawAudioObj =
    root.audio && typeof root.audio === 'object'
      ? (root.audio as Record<string, unknown>)
      : null;
  const firstShotAudioMood = scenes.find((s) => s.customAnim?.blueprintShot?.audioMood)?.customAnim?.blueprintShot?.audioMood;
  const mappedRootAudioMood = mapDirectorAudioMood(
    rawAudioObj?.audioMood ?? root.audioMood ?? firstShotAudioMood,
  );
  const resolvedBgmModeRaw =
    typeof rawAudioObj?.bgmMode === 'string' && rawAudioObj.bgmMode.trim()
      ? mapDirectorAudioMood(rawAudioObj.bgmMode.trim()) || rawAudioObj.bgmMode.trim()
      : mappedRootAudioMood;
  let resolvedBgmEnabled: boolean | undefined =
    typeof rawAudioObj?.bgmEnabled === 'boolean'
      ? rawAudioObj.bgmEnabled
      : mappedRootAudioMood
        ? true
        : undefined;
  if (resolvedBgmEnabled === true && String(resolvedBgmModeRaw || '').trim().toLowerCase() === 'none') {
    warnings.push('audio.bgmEnabled is true while audio.bgmMode is "none" — disabled BGM to resolve conflict.');
    if (options?.autoFixEnabled !== false) {
      resolvedBgmEnabled = false;
      repairs.push('Auto-disabled audio.bgmEnabled because audio.bgmMode is "none".');
    }
  }
  if (String(resolvedBgmModeRaw || '').trim().toLowerCase() === 'upload_bgm' && resolvedBgmEnabled !== false) {
    warnings.push('audio.bgmMode is "upload_bgm" — upload a custom MP3/WAV track in Studio before exporting, otherwise video exports without BGM.');
  }
  const parsedAudio: NormalizedStoryboardDoc['audio'] =
    rawAudioObj || mappedRootAudioMood
      ? {
          ...(resolvedBgmEnabled !== undefined ? { bgmEnabled: resolvedBgmEnabled } : {}),
          ...(resolvedBgmModeRaw ? { bgmMode: resolvedBgmModeRaw } : {}),
          ...(typeof rawAudioObj?.bgmStartSec === 'number' &&
          Number.isFinite(rawAudioObj.bgmStartSec) &&
          rawAudioObj.bgmStartSec >= 0
            ? { bgmStartSec: Number(Math.max(0, rawAudioObj.bgmStartSec).toFixed(2)) }
            : {}),
          ...(() => {
            const rawVm =
              typeof rawAudioObj?.voiceMode === 'string' && rawAudioObj.voiceMode.trim()
                ? rawAudioObj.voiceMode.trim()
                : '';
            if (!rawVm) return {};
            const langHint = String(root.language ?? rawAudioObj?.language ?? '').trim().toLowerCase();
            const vmLower = rawVm.toLowerCase();
            if (vmLower.startsWith('hi_')) {
              const isMaleHi =
                !vmLower.includes('dialogue') &&
                (vmLower === 'hi_madhur_male' ||
                  vmLower === 'hi_acharya_deep' ||
                  vmLower === 'hi_vikram_impact' ||
                  vmLower.includes('male'));
              if (langHint.startsWith('en')) {
                const mapped = isMaleHi ? 'en_prabhat_male' : 'en_neerja_india';
                repairs.push(`Auto-matched voiceMode "${rawVm}" → "${mapped}" to match language="${langHint}".`);
                return { voiceMode: mapped };
              }
              if (langHint.startsWith('mr')) {
                const mapped = isMaleHi ? 'mr_manohar_male' : 'mr_marathi';
                repairs.push(`Auto-matched voiceMode "${rawVm}" → "${mapped}" to match language="${langHint}".`);
                return { voiceMode: mapped };
              }
              if (langHint.startsWith('gu')) {
                const mapped = isMaleHi ? 'gu_niranjan_male' : 'gu_gujarati';
                repairs.push(`Auto-matched voiceMode "${rawVm}" → "${mapped}" to match language="${langHint}".`);
                return { voiceMode: mapped };
              }
              if (langHint.startsWith('bn')) {
                const mapped = isMaleHi ? 'bn_bashkar_male' : 'bn_bengali';
                repairs.push(`Auto-matched voiceMode "${rawVm}" → "${mapped}" to match language="${langHint}".`);
                return { voiceMode: mapped };
              }
            }
            return { voiceMode: rawVm };
          })(),
          ...(typeof rawAudioObj?.voiceId === 'string' && rawAudioObj.voiceId.trim()
            ? { voiceId: rawAudioObj.voiceId.trim() }
            : {}),
          ...(typeof rawAudioObj?.speechCadence === 'number' && Number.isFinite(rawAudioObj.speechCadence)
            ? { speechCadence: Number(Math.max(0.8, Math.min(1.25, rawAudioObj.speechCadence)).toFixed(2)) }
            : {}),
          ...(typeof rawAudioObj?.masteringCurve === 'string' && rawAudioObj.masteringCurve.trim()
            ? { masteringCurve: rawAudioObj.masteringCurve.trim() }
            : {}),
          ...(rawAudioObj?.extractedSourceMode === 'full_mix' ||
          rawAudioObj?.extractedSourceMode === 'raw_voiceover'
            ? { extractedSourceMode: rawAudioObj.extractedSourceMode }
            : {}),
          ...(typeof rawAudioObj?.autoExtendDuration === 'boolean'
            ? { autoExtendDuration: rawAudioObj.autoExtendDuration }
            : {}),
          ...(typeof rawAudioObj?.cinemaSfx === 'boolean'
            ? { cinemaSfx: rawAudioObj.cinemaSfx }
            : {}),
        }
      : undefined;

  const rawSeoObj =
    root.seo && typeof root.seo === 'object' && !Array.isArray(root.seo)
      ? (root.seo as Record<string, unknown>)
      : null;
  const parsedSeo: StoryboardSeoMetadata | undefined =
    rawSeoObj &&
    typeof rawSeoObj.title === 'string' &&
    rawSeoObj.title.trim() &&
    typeof rawSeoObj.description === 'string' &&
    rawSeoObj.description.trim()
      ? {
          title: stripSsmlBreakTags(rawSeoObj.title).trim(),
          description: stripSsmlBreakTags(rawSeoObj.description).trim(),
          hashtags: Array.isArray(rawSeoObj.hashtags)
            ? rawSeoObj.hashtags
                .map((h) => String(h ?? '').trim())
                .filter(Boolean)
                .map((h) => (h.startsWith('#') ? h : `#${h}`))
                .slice(0, 12)
            : [],
          ...(Array.isArray(rawSeoObj.relatedKeywords)
            ? {
                relatedKeywords: rawSeoObj.relatedKeywords
                  .map((k) => String(k ?? '').trim())
                  .filter(Boolean)
                  .slice(0, 10),
              }
            : {}),
        }
      : undefined;

  // Enforce omniflow-master-blueprint-v4 / v4.4 schema and strip unsolicited repetitive presets
  const rawSchemaVersion =
    typeof root.schemaVersion === 'string' && root.schemaVersion.trim()
      ? root.schemaVersion.trim()
      : '';
  const sanitizedSchemaVersion =
    rawSchemaVersion === '4.4'
      ? '4.4'
      : !rawSchemaVersion || rawSchemaVersion === 'omniflow-master-blueprint-v5'
        ? 'omniflow-master-blueprint-v4'
        : rawSchemaVersion;

  const isVedicPresetDoc = presetFromJson === 'vedic_astrology';
  const sanitizedNormalizedScenes = scenes.map((sc, idx) => {
    const bp = sc.customAnim?.blueprintShot;
    if (!bp) return sc;
    const rawBgStr = String((bp as unknown as Record<string, unknown>).background || '').toLowerCase();
    const isBannedPresetBg =
      rawBgStr === 'cosmic_grid_dark' || rawBgStr === 'sacred_geometry_subtle';
    const nextBg = isBannedPresetBg ? ('blank_canvas' as BlueprintBackgroundId) : bp.background;
    const nextGradient =
      isBannedPresetBg && !bp.canvasGradient
        ? {
            type: 'linear' as const,
            angleDeg: 180,
            stops: [
              { offset: 0, color: '#0F172A' },
              { offset: 0.55, color: '#1E293B' },
              { offset: 1, color: '#0B1120' },
            ],
          }
        : bp.canvasGradient;

    const hasExplicitCharsKey = Object.prototype.hasOwnProperty.call(bp, 'characters');
    let nextChars = bp.characters;
    if (Array.isArray(nextChars)) {
      if (!isVedicPresetDoc) {
        nextChars = nextChars.map((ch) =>
          ch.characterPreset === 'vedic_acharya'
            ? {
                ...ch,
                characterPreset: 'narrator_host' as BlueprintCharacterPreset,
                role: ch.role === 'sage' ? ('narrator' as BlueprintCharacterRole) : ch.role,
              }
            : ch,
        );
      }
    } else if (
      !hasExplicitCharsKey &&
      !bp.isNarrator &&
      nextBg !== 'blank_canvas' &&
      !(bp.backgroundShapes && bp.backgroundShapes.length > 0) &&
      !(bp.layers && bp.layers.length > 0) &&
      !(bp.props && bp.props.length > 0) &&
      Boolean(bp.speakerCharacterId)
    ) {
      // Only synthesize an explicit presenter when a shot names a speakerCharacterId without defining characters[]
      nextChars = [
        {
          id: bp.speakerCharacterId || `host_${(idx % 2) + 1}`,
          characterId: bp.speakerCharacterId || `host_${(idx % 2) + 1}`,
          characterPreset: (sc.speaker === 'female' ? 'female_seeker' : 'narrator_host') as BlueprintCharacterPreset,
          name: sc.speaker === 'female' ? 'Host' : 'Presenter',
          role: 'narrator' as BlueprintCharacterRole,
          style: 'illustrated',
          pose: 'standing',
          action: 'speaking',
          expression: 'confident',
          position: 'center',
          scale: 1.0,
          appearance: {
            gender: sc.speaker === 'female' ? 'female' : 'male',
            ageGroup: 'adult',
            outfitType: 'casual_tee',
            beardStyle: 'none',
          },
        },
      ];
    }

    if (!isBannedPresetBg && nextChars === bp.characters) {
      return sc;
    }
    return {
      ...sc,
      customAnim: {
        ...sc.customAnim,
        blueprintShot: {
          ...bp,
          ...(nextBg ? { background: nextBg } : {}),
          ...(nextGradient ? { canvasGradient: nextGradient } : {}),
          ...(nextChars !== undefined ? { characters: nextChars } : {}),
        },
      },
    };
  });

  const parseRootHudCfg = (raw: unknown): BlueprintHudBadgePositionConfig | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const r = raw as Record<string, unknown>;
    const out: BlueprintHudBadgePositionConfig = {};
    if (typeof r.show === 'boolean') out.show = r.show;
    if (typeof r.x === 'number' && Number.isFinite(r.x)) out.x = r.x;
    if (typeof r.y === 'number' && Number.isFinite(r.y)) out.y = r.y;
    return Object.keys(out).length > 0 ? out : undefined;
  };
  const rootBrandBadgeCfg = parseRootHudCfg(root.brandBadge);
  const rootFooterHandleCfg = parseRootHudCfg(root.footerHandleConfig);

  const normalizedScenesWithRootHud = sanitizedNormalizedScenes.map((sc) => {
    const bp = sc.customAnim?.blueprintShot;
    if (!bp) return sc;
    const nextBrandBadge = bp.brandBadge ?? rootBrandBadgeCfg;
    const nextFooterCfg = bp.footerHandleConfig ?? rootFooterHandleCfg;
    const nextBgShapes = Array.isArray(bp.backgroundShapes)
      ? bp.backgroundShapes.map((sh) =>
          sh && typeof sh.text === 'string'
            ? { ...sh, text: normalizeDevanagariDigits(sh.text) }
            : sh,
        )
      : bp.backgroundShapes;
    const nextProps = Array.isArray(bp.props)
      ? bp.props.map((pr) =>
          pr && typeof pr.label === 'string'
            ? { ...pr, label: normalizeDevanagariDigits(pr.label) }
            : pr,
        )
      : bp.props;
    const nextTurns = Array.isArray(bp.dialogueTurns)
      ? bp.dialogueTurns
          .filter((t) => t && typeof t === 'object' && !isEmptyOrPunctuationOnlyDialogue(t.text))
          .map((t) => ({ ...t, text: normalizeDevanagariDigits(String(t.text)) }))
      : bp.dialogueTurns;
    return {
      ...sc,
      title: normalizeDevanagariDigits(sc.title),
      kicker: normalizeDevanagariDigits(sc.kicker),
      caption: normalizeDevanagariDigits(sc.caption),
      narration: normalizeDevanagariDigits(sc.narration),
      elevenlabs_script: normalizeDevanagariDigits(sc.elevenlabs_script),
      customAnim: {
        ...sc.customAnim,
        blueprintShot: {
          ...bp,
          ...(bp.title ? { title: normalizeDevanagariDigits(bp.title) } : {}),
          ...(bp.badge ? { badge: normalizeDevanagariDigits(bp.badge) } : {}),
          ...(bp.captionText ? { captionText: normalizeDevanagariDigits(bp.captionText) } : {}),
          ...(bp.narration ? { narration: normalizeDevanagariDigits(bp.narration) } : {}),
          ...(nextBrandBadge ? { brandBadge: nextBrandBadge } : {}),
          ...(nextFooterCfg ? { footerHandleConfig: nextFooterCfg } : {}),
          ...(nextBgShapes !== undefined ? { backgroundShapes: nextBgShapes } : {}),
          ...(nextProps !== undefined ? { props: nextProps } : {}),
          ...(nextTurns !== undefined ? { dialogueTurns: nextTurns } : {}),
        },
      },
    };
  });

  const normalized: NormalizedStoryboardDoc = {
    schemaVersion:
      sanitizedSchemaVersion ||
      (typeof root.schemaVersion === 'string' && root.schemaVersion.trim() ? root.schemaVersion.trim() : undefined),
    ...(rawDocRenderMode ? { renderMode: rawDocRenderMode } : {}),
    title: normalizeDevanagariDigits(stripSsmlBreakTags(rootTitle)),
    caption: normalizeDevanagariDigits(stripSsmlBreakTags(rootCaption)),
    visual: rootVisual,
    language: languageFromJson,
    preset: presetFromJson,
    tone:
      typeof root.tone === 'string' && root.tone.trim()
        ? root.tone.trim()
        : resolveEffectiveToneLabel(brand),
    narration: normalizeDevanagariDigits(narration),
    elevenlabs_script: normalizeDevanagariDigits(elevenlabs_script),
    brand: {
      name: normalizeDevanagariDigits(
        hasExplicitEmptyBrand && !resolvedBrandName
          ? ''
          : resolvedBrandName || (brand.brandName.trim() === '' ? '' : DEFAULT_BRAND_PROFILE.brandName),
      ),
      logoUrl: safeLogoUrl,
      ...(safeLogoUrl ? { logo: safeLogoUrl } : {}),
      cta: normalizeDevanagariDigits(resolvedFooterUrl),
      ...(resolvedFooterUrl ? { footerUrl: normalizeDevanagariDigits(resolvedFooterUrl) } : {}),
      placementMode: resolvedPlacementMode,
      ...(resolvedCustomBrandShots ? { customBrandShots: resolvedCustomBrandShots } : {}),
      ...(hasExplicitEmptyBrand && !resolvedBrandName ? { explicitEmptyBrand: true } : {}),
      ...(hasExplicitEmptyFooter && !resolvedFooterUrl ? { explicitEmptyFooter: true } : {}),
    },
    ...(rootBrandBadgeCfg ? { brandBadge: rootBrandBadgeCfg } : {}),
    ...(rootFooterHandleCfg ? { footerHandleConfig: rootFooterHandleCfg } : {}),
    ...(parsedBlueprintConfig ? { blueprintConfig: parsedBlueprintConfig } : {}),
    ...(parsedFormat && Object.keys(parsedFormat).length > 0 ? { format: parsedFormat } : {}),
    ...(parsedAudio && Object.keys(parsedAudio).length > 0 ? { audio: parsedAudio } : {}),
    ...(parsedSeo ? { seo: parsedSeo } : {}),
    ...(() => {
      const lib =
        root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
          ? (root.assetLibrary as BlueprintAssetLibrary)
          : root.assets &&
              typeof root.assets === 'object' &&
              !Array.isArray(root.assets) &&
              (root.assets as Record<string, unknown>).assetLibrary &&
              typeof (root.assets as Record<string, unknown>).assetLibrary === 'object'
            ? ((root.assets as Record<string, unknown>).assetLibrary as BlueprintAssetLibrary)
            : root.assets && typeof root.assets === 'object' && !Array.isArray(root.assets)
              ? (root.assets as BlueprintAssetLibrary)
              : undefined;
      return lib ? { assetLibrary: lib } : {};
    })(),
    houses: rootHouses,
    slices: rootSlices,
    scenes: normalizedScenesWithRootHud,
  };

  const sanitizedPass = sanitizeAndNormalizeBlueprint(normalized, {
    aspectRatio: parsedFormatAspectRatio || options?.aspectRatio || '9:16',
    hasLockedExternalAudio: options?.hasLockedExternalAudio ?? true,
    enabled: options?.autoFixEnabled,
  });
  const combinedRepairs = Array.from(new Set([...repairs, ...sanitizedPass.repairs]));
  const combinedWarnings = Array.from(new Set([...warnings, ...sanitizedPass.warnings]));

  return {
    ok: true,
    repaired: combinedRepairs.length > 0 || combinedWarnings.length > 0,
    syntaxError: null,
    repairs: combinedRepairs,
    warnings: combinedWarnings,
    normalized: sanitizedPass.normalized,
    formattedJson: JSON.stringify(sanitizedPass.normalized, null, 2),
  };
}

export function evaluateAudioSafety(params: {
  audioPrefs: RenderAudioPrefs;
  narrationText: string;
  hasSavedStudioElevenKey: boolean;
  hasActiveGeminiKey: boolean;
  sharedAudioBlob: Blob | null;
  uploadedAudio: AttachedRenderAudio | null;
  generatedAudio: AttachedRenderAudio | null;
}): AudioSafetyCheck {
  const {
    audioPrefs,
    narrationText,
    hasSavedStudioElevenKey,
    hasActiveGeminiKey,
    sharedAudioBlob,
    uploadedAudio,
    generatedAudio,
  } = params;
  const warnings: string[] = [];
  let blockingError: string | null = null;
  let estimatedPayloadKb = 0;

  if (audioPrefs.mode === 'elevenlabs') {
    const cleanNarration = narrationText.trim();
    const hasKey = Boolean(audioPrefs.elevenLabsApiKey.trim() || hasSavedStudioElevenKey);
    if (!cleanNarration) {
      blockingError =
        'Narration text is empty. Enter a script or switch Audio Mode to "Silent Visuals".';
    }
    if (!hasKey) {
      blockingError =
        blockingError ||
        'No ElevenLabs API key saved yet. Paste and save your xi-api-key below (or switch to Gemini Voice / Upload Audio / Silent Visuals).';
    }
    if (cleanNarration.length > 1800) {
      warnings.push(
        'Long narration (>1800 chars) may consume more ElevenLabs credits and take longer to synthesize.',
      );
    }
    if (generatedAudio && generatedAudio.source === 'elevenlabs') {
      estimatedPayloadKb = Math.round(generatedAudio.sizeBytes / 1024);
    }
  } else if (audioPrefs.mode === 'gemini_voice') {
    const cleanNarration = narrationText.trim();
    if (!cleanNarration) {
      blockingError = 'Narration text is empty. Enter a script to generate Gemini Voice audio.';
    }
    if (!hasActiveGeminiKey && !(generatedAudio && generatedAudio.source === 'gemini_voice')) {
      blockingError =
        blockingError ||
        'No enabled Gemini API key found. Add a Gemini key in API Keys, upload an audio file, or choose Silent Visuals.';
    }
    if (generatedAudio && generatedAudio.source === 'gemini_voice') {
      estimatedPayloadKb = Math.round(generatedAudio.sizeBytes / 1024);
    }
  } else if (audioPrefs.mode === 'free_hindi_voice') {
    const cleanNarration = narrationText.trim();
    if (!cleanNarration) {
      blockingError = 'Narration text is empty. Enter a script to generate Free Unlimited Hindi Voice.';
    }
    if (generatedAudio && generatedAudio.source === 'free_hindi_voice') {
      estimatedPayloadKb = Math.round(generatedAudio.sizeBytes / 1024);
    }
  } else if (audioPrefs.mode === 'upload_audio') {
    if (!uploadedAudio || uploadedAudio.sizeBytes <= 0) {
      blockingError =
        'Please select a non-empty audio file (.mp3, .wav, .m4a, .ogg) before exporting MP4.';
    } else {
      const sizeMb = uploadedAudio.sizeBytes / (1024 * 1024);
      estimatedPayloadKb = Math.round(uploadedAudio.sizeBytes / 1024);
      if (sizeMb > MAX_UPLOAD_AUDIO_MB * 2) {
        blockingError = `Uploaded file is ${sizeMb.toFixed(1)} MB (browser memory limit ${(MAX_UPLOAD_AUDIO_MB * 2).toFixed(0)} MB).`;
      }
    }
  } else if (audioPrefs.mode === 'silent') {
    if (sharedAudioBlob) {
      estimatedPayloadKb = Math.round(sharedAudioBlob.size / 1024);
    }
  } else {
    if (sharedAudioBlob) {
      estimatedPayloadKb = Math.round(sharedAudioBlob.size / 1024);
    }
  }

  return {
    canRender: !blockingError,
    warnings,
    blockingError,
    estimatedPayloadKb,
  };
}

// ---------------------------------------------------------------------------
// Multi-Turn Chat Context Memory & Automatic Brand Preset Recognition
// ---------------------------------------------------------------------------

export interface DirectorConversationTurn {
  role: 'user' | 'assistant';
  content: string;
  topic?: string;
  brandName?: string;
}

export interface ActiveDirectorDraftSummary {
  topic?: string;
  brandName?: string;
  language?: string;
  preset?: string;
  sceneCount?: number;
}

export interface MergedMultiTurnDirectorContext {
  mergedIdeaPrompt: string;
  fullConversationText: string;
  historyContextBlock: string;
  isFollowUp: boolean;
  explicitLanguageOverride: ScriptLanguageId | null;
}

/**
 * Returns true if the brand profile is unset or still the factory placeholder ("My Creator Studio").
 * Generic factory defaults should NEVER override a brand or niche mentioned in Chat.
 */
export function isDefaultGenericBrand(brand?: CreatorBrandProfile | null): boolean {
  if (!brand) return true;
  const cleanName = (brand.brandName || '').trim().toLowerCase();
  return !cleanName || cleanName === DEFAULT_BRAND_PROFILE.brandName.trim().toLowerCase();
}

/**
 * Detects an explicit language instruction inside a prompt (e.g. "Hindi me banani hai", "in English", "Hinglish me").
 */
export function detectExplicitLanguageRequest(text: string): ScriptLanguageId | null {
  const clean = (text || '').trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();

  if (/\bhinglish\b|roman\s*hindi|हिंग्लिश/.test(lower)) {
    return 'hinglish';
  }
  if (/\bmarathi\b|मराठी/.test(lower)) {
    return 'marathi';
  }
  if (/\bgujarati\b|गुजराती|ગુજરાતી/.test(lower)) {
    return 'gujarati';
  }
  if (/\bbengali\b|\bbangla\b|बंगाली|বাংলা/.test(lower)) {
    return 'bengali';
  }
  if (
    /\bhindi\b|हिन्दी|हिंदी|devanagari|देवनागरी|shuddh\s*hindi|pure\s*hindi/.test(lower)
  ) {
    return 'hindi_devanagari';
  }
  if (
    /\benglish\b|इंग्लिश|अंग्रेजी|अंग्रेज़ी/.test(lower) &&
    /(in\s*english|english\s*me|english\s*mein|english\s*language|english\s*video|english\s*script|only\s*english|इंग्लिश\s*में|अंग्रेजी\s*में)/.test(
      lower,
    )
  ) {
    return 'english';
  }
  return null;
}

/**
 * Automatically recognizes known Brand Presets (especially "Pandit Ji Online") or any user-saved non-generic brand
 * mentioned in the user's prompt or recent conversation context.
 */
export function detectBrandPresetFromText(
  text: string,
  activeBrand?: CreatorBrandProfile | null,
): SavedBrandPreset | null {
  const clean = (text || '').trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();

  // 1. Explicit recognition for Pandit Ji Online (all Hindi/Hinglish/English spelling variants)
  const panditPreset = SAVED_BRAND_PRESETS.find((p) => p.id === 'pandit_ji_online');
  if (
    panditPreset &&
    /(pandit\s*ji\s*online|panditjionline|pandit\s*ji\b|panditji\b|पण्डित\s*जी|पंडित\s*जी|panditjionline\.online)/i.test(
      clean,
    )
  ) {
    return panditPreset;
  }

  // 2. Match any other non-generic saved preset (by label, id, or brandName)
  for (const preset of SAVED_BRAND_PRESETS) {
    if (preset.id === 'universal_starter') continue;
    const candidates = [
      preset.label.toLowerCase(),
      preset.profile.brandName.toLowerCase(),
      preset.profile.websiteCta.toLowerCase(),
    ].filter((c) => c.length >= 4);
    if (candidates.some((token) => lower.includes(token))) {
      return preset;
    }
  }

  // 3. Match user's own saved custom brand if it's non-generic and mentioned in text
  if (activeBrand && !isDefaultGenericBrand(activeBrand)) {
    const customName = activeBrand.brandName.trim().toLowerCase();
    if (customName.length >= 3 && lower.includes(customName)) {
      return {
        id:
          activeBrand.visualPreset === 'vedic_astrology'
            ? 'pandit_ji_online'
            : activeBrand.language === 'hindi_devanagari'
              ? 'hindi_explainer'
              : 'universal_starter',
        label: activeBrand.brandName,
        subtitle: activeBrand.websiteCta || activeBrand.brandName,
        badge: 'Saved Brand',
        profile: activeBrand,
      };
    }
  }

  return null;
}

/**
 * Checks whether the current user message is a short follow-up refinement
 * (e.g., "Hindi me banani hai", "30 sec ki banao", "16:9 me", "thoda emotional rakho")
 * that should be merged with the preceding topic from recent chat history.
 */
export function isFollowUpRefinementMessage(text: string): boolean {
  const clean = (text || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  const words = clean.split(/\s+/).filter(Boolean);

  // Explicit brand-new topic starters should NOT be treated as mere follow-ups
  if (/(new\s*topic|naya\s*topic|नया\s*टॉपिक|different\s*topic|alag\s*topic|दूसरा\s*विषय)/.test(lower)) {
    return false;
  }

  const hasRefinementKeyword =
    /(hindi\s*me|hindi\s*mein|हिंदी\s*में|हिन्दी\s*में|english\s*me|english\s*mein|hinglish\s*me|marathi\s*me|gujarati\s*me|bengali\s*me|in\s*hindi|in\s*english|in\s*hinglish|bhasha|language|भाषा|30\s*sec|60\s*sec|1\s*min|3\s*min|16:9|9:16|youtube\s*format|short\s*format|reel\s*format|landscape|vertical|thoda|थोड़ा|ise|isko|is\s*video|yahi|same\s*topic|usi\s*par|make\s*it|change\s*to|convert\s*to|banani\s*hai|bana\s*do|banao|kar\s*do|rakho|rakhna|chahiye|ab\s*hindi|ab\s*english|pure\s*hindi)/i.test(
      lower,
    );

  // Short refinement reply (<= 9 words) with language/format/tone/continuation cues
  if (words.length <= 9 && hasRefinementKeyword) {
    // Check if the message itself already contains a rich standalone subject besides the refinement phrase
    const stripped = lower
      .replace(
        /(hindi|hinglish|english|marathi|gujarati|bengali|हिंदी|हिन्दी|devanagari|me|mein|में|in|banani|banana|banao|bana|kar|karo|do|hai|chahiye|video|वीडियो|short|reel|mp4|please|plz|bhai|ji|sir|ek|30|60|sec|second|min|minute|16:9|9:16|youtube|format|pure|shuddh|only|language|bhasha|make|it|this|same|ise|isko|ab|ki|ka|ke|par|pe|for|to|the|a|an)/gi,
        ' ',
      )
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, ' ')
      .trim();

    if (stripped.length < 4) {
      return true;
    }
    // Even if 1–2 modifier words remain (e.g. "emotional tone me hindi me banao"), treat as follow-up if <= 7 words
    if (words.length <= 7 && detectExplicitLanguageRequest(clean) !== null) {
      return true;
    }
  }

  return false;
}

/**
 * Merges the last 6-8 chat turns + current active MP4 Studio draft state into a unified
 * multi-turn director context so follow-up replies like "Hindi me banani hai" retain
 * the original topic and brand ("Pandit ji online") instead of resetting.
 */
export function mergeMultiTurnDirectorContext(params: {
  currentPrompt: string;
  recentMessages?: DirectorConversationTurn[];
  activeDraft?: ActiveDirectorDraftSummary | null;
}): MergedMultiTurnDirectorContext {
  const cleanCurrent = (params.currentPrompt || '').trim();
  const recentTurns = (params.recentMessages || [])
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .slice(-8);

  const explicitLangCurrent = detectExplicitLanguageRequest(cleanCurrent);
  const isFollowUp = isFollowUpRefinementMessage(cleanCurrent);

  // Find most recent substantive user topic/brand turn from history (skipping generic greetings & pure language-only turns)
  let priorSubstantiveTopic = '';
  for (let i = recentTurns.length - 1; i >= 0; i--) {
    const turn = recentTurns[i];
    if (turn.role === 'user') {
      const txt = turn.content.trim();
      if (
        txt.toLowerCase() !== cleanCurrent.toLowerCase() &&
        txt.length >= 6 &&
        !isFollowUpRefinementMessage(txt) &&
        !/^(hi|hello|hey|namaste|नमस्ते|help|ok|okay|yes|haan|हां)[\s!.?]*$/i.test(txt)
      ) {
        priorSubstantiveTopic = txt;
        break;
      }
    } else if (turn.topic && turn.topic.trim().length >= 5) {
      priorSubstantiveTopic = turn.topic.trim();
      break;
    }
  }

  if (!priorSubstantiveTopic && params.activeDraft?.topic && params.activeDraft.topic.trim().length >= 5) {
    priorSubstantiveTopic = params.activeDraft.topic.trim();
  }

  // Merge prior topic + follow-up instruction cleanly
  const mergedIdeaPrompt =
    isFollowUp && priorSubstantiveTopic
      ? `${priorSubstantiveTopic} — Follow-up requirement: ${cleanCurrent}`
      : cleanCurrent;

  // Build compact history block (last 6-8 turns + current draft) for LLM multi-turn grounding
  const historyLines: string[] = [];
  if (recentTurns.length > 0) {
    historyLines.push('RECENT CHAT CONVERSATION (maintain continuity with prior topic, brand & user instructions):');
    recentTurns.slice(-8).forEach((t) => {
      const snippet = t.content.replace(/\s+/g, ' ').trim().slice(0, 220);
      const metaParts: string[] = [];
      if (t.brandName && t.brandName !== DEFAULT_BRAND_PROFILE.brandName) {
        metaParts.push(`brand="${t.brandName}"`);
      }
      if (t.topic) {
        metaParts.push(`topic="${t.topic.slice(0, 80)}"`);
      }
      const metaSuffix = metaParts.length > 0 ? ` [${metaParts.join(', ')}]` : '';
      historyLines.push(`- ${t.role === 'user' ? 'User' : 'Director'}: ${snippet}${metaSuffix}`);
    });
  }

  if (params.activeDraft && (params.activeDraft.topic || params.activeDraft.brandName)) {
    const draftParts: string[] = [];
    if (params.activeDraft.topic) draftParts.push(`topic="${params.activeDraft.topic}"`);
    if (
      params.activeDraft.brandName &&
      params.activeDraft.brandName !== DEFAULT_BRAND_PROFILE.brandName
    ) {
      draftParts.push(`brand="${params.activeDraft.brandName}"`);
    }
    if (params.activeDraft.language) draftParts.push(`language="${params.activeDraft.language}"`);
    if (params.activeDraft.preset) draftParts.push(`preset="${params.activeDraft.preset}"`);
    if (params.activeDraft.sceneCount) draftParts.push(`shots=${params.activeDraft.sceneCount}`);
    if (draftParts.length > 0) {
      historyLines.push(`CURRENT ACTIVE MP4 STUDIO DRAFT: ${draftParts.join(' | ')}`);
    }
  }

  const historyContextBlock = historyLines.join('\n');

  // Combine current prompt + recent user messages + active draft for brand & niche detection
  const recentUserText = recentTurns
    .filter((t) => t.role === 'user')
    .map((t) => t.content)
    .join(' ');
  const recentBrandText = recentTurns
    .map((t) => t.brandName || '')
    .filter((b) => b && b !== DEFAULT_BRAND_PROFILE.brandName)
    .join(' ');
  const activeDraftBrand =
    params.activeDraft?.brandName &&
    params.activeDraft.brandName !== DEFAULT_BRAND_PROFILE.brandName
      ? params.activeDraft.brandName
      : '';

  const fullConversationText = [
    cleanCurrent,
    priorSubstantiveTopic,
    isFollowUp ? recentUserText : '',
    isFollowUp ? recentBrandText : '',
    isFollowUp ? activeDraftBrand : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    mergedIdeaPrompt,
    fullConversationText,
    historyContextBlock,
    isFollowUp: Boolean(isFollowUp && priorSubstantiveTopic),
    explicitLanguageOverride: explicitLangCurrent,
  };
}


