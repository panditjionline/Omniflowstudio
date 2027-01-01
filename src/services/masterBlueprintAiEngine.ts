/**
 * OmniFlow Master Video & Scene Blueprint AI Engine
 *
 * Connects OmniFlow's built-in AI (Auto AI Movie, Topic-to-Storyboard, Pro Quick Build,
 * In-Studio AI Editor, and Chat Director) directly to the unified Master Video & Scene
 * Blueprint JSON schema with strict surgical single-shot & timestamp-range patching.
 *
 * Guarantees:
 * - Zero external neural AI video generators; pure 2D/2.5D vector character/scene engine.
 * - Surgical single-shot / timestamp-range edits mutate ONLY the targeted shot(s) inside
 *   `storyboard.scenes` and preserve every untouched shot and existing voiceover audio.
 * - Deterministic local NLP fallback ensures instant, accurate Master JSON generation and
 *   patching even when offline or without API keys.
 */

import { CreatorBrandProfile, VisualPresetId } from '../data/creatorPresets';
import { ApiKeyEntry, KeyHealthStatus } from '../types/studio';
import {
  BgmMode,
  BrowserExportFps,
  BrowserExportResolution,
} from './browserNativeMp4Engine';
import {
  BrandCaptionPillStyle,
  CinemaAtmosphereType,
  CinemaCameraMotionType,
  CinemaVisualStylePreset,
  resolveBlueprintAssetLibraryShots,
  sanitizeBlueprintColorValue,
  sanitizeBlueprintCustomLayers,
  sanitizeBlueprintCustomShapes,
  sanitizeBlueprintShapeGradient,
  storyboardSceneToBlueprintShot,
} from './cinemaStyleStore';
import {
  generateStructuredJsonWithAiFallback,
  StructuredJsonImageAttachment,
} from './llmClient';
import {
  CHARACTER_PRESET_SPECS,
  listGroupedSavedCustomCharacters,
  loadActiveCustomCharacterOverrideId,
  summarizeCustomCharacterLibraryForPrompt,
} from './customCharacterLibrary';
import {
  loadOfflineLocalOnlyMode,
  normalizeAssetRefKey,
  normalizeSpeechBubbleSpec,
  sanitizeAndNormalizeBlueprint,
} from './blueprintContractSanitizer';
import {
  inferCameraPresetFromScriptCue,
  normalizeCameraAngleAlias,
} from './blueprintCinematicFx';
import {
  BLUEPRINT_CONTRACT_BOUNDS,
  BlueprintDiagnosticItem,
  buildCompactContractPromptBlock,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import {
  BLUEPRINT_CHARACTER_PRESETS,
  BlueprintAmbientEffect,
  BlueprintAssetLibrary,
  BlueprintAssetLibraryBackground,
  BlueprintBackgroundId,
  BlueprintBeardStyle,
  BlueprintBodyBuild,
  BlueprintCameraAngle,
  BlueprintCaptionAlign,
  BlueprintCaptionVariant,
  BlueprintCharacterAction,
  BlueprintCharacterExpression,
  BlueprintCharacterPose,
  BlueprintCharacterPosition,
  BlueprintCharacterPreset,
  BlueprintCharacterRole,
  BlueprintCharacterSpec,
  BlueprintCharacterStyle,
  BlueprintCharacterZLayer,
  BlueprintCustomLayerSpec,
  BlueprintCustomShape,
  BlueprintDepthPreset,
  BlueprintEyewearType,
  BlueprintFacialExpression,
  BlueprintFocusTarget,
  BlueprintHairStyle,
  BlueprintHandGesture,
  BlueprintHeadgearType,
  BlueprintHeldPropType,
  BlueprintLightingMood,
  BlueprintMotionEasing,
  BlueprintMouthMode,
  BlueprintOutfitType,
  BlueprintPropLayer,
  BlueprintPropPosition,
  BlueprintPropSpec,
  BlueprintPropType,
  BlueprintSceneType,
  BlueprintShotCustomOverride,
  BlueprintShotSpec,
  BlueprintSkinTonePreset,
  BlueprintTransitionType,
  BlueprintVoiceProfile,
  NormalizedStoryboardDoc,
  normalizeBlueprintCaptionVariant,
  RenderAspectRatio,
  StoryboardSceneItem,
  V3CameraMove,
} from './mp4DirectorService';
import {
  clampNaturalVoicePitch,
  clampNaturalVoiceRate,
  FreeHindiVoiceId,
} from './ttsService';

export interface MasterBlueprintGlobalPatch {
  style?: {
    name?: string;
    primaryBg?: string;
    secondaryBg?: string;
    accentGlow?: string;
    atmosphere?: CinemaAtmosphereType;
    cameraMotion?: CinemaCameraMotionType;
    artDirectionNote?: string;
  };
  lighting?: {
    glowIntensity?: number;
    volumetricLayers?: number;
  };
  captionStyle?: {
    pillStyle?: BrandCaptionPillStyle;
  };
  format?: {
    aspectRatio?: RenderAspectRatio;
    resolution?: BrowserExportResolution;
    fps?: BrowserExportFps;
  };
  audio?: {
    voiceMode?: FreeHindiVoiceId;
    bgmMode?: BgmMode;
    cinemaSfx?: boolean;
  };
}

export interface TargetShotResolution {
  mode: 'surgical_shots' | 'all_shots' | 'global_only';
  shotIndices: number[];
  matchedRangeLabel?: string;
  totalDurationSec: number;
}

export interface MasterBlueprintAiEditResult {
  storyboard: NormalizedStoryboardDoc;
  patchedShotIndices: number[];
  isSurgicalPatch: boolean;
  narrationChanged: boolean;
  globalPatches: MasterBlueprintGlobalPatch;
  hasGlobalPatch: boolean;
  matchedRangeLabel?: string;
  summary: string;
  badges: string[];
  providerLabel: string;
  repairedFromTruncation?: boolean;
  assetLibraryUpdated?: boolean;
}

const VALID_SCENE_TYPES: readonly BlueprintSceneType[] = [
  'cartoon_story',
  'comparison_card',
  'checklist',
  'diagram',
  'vedic_frame',
  'custom_frame',
  'custom',
];

const VALID_BACKGROUNDS: readonly BlueprintBackgroundId[] = [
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

const VALID_CHAR_STYLES: readonly BlueprintCharacterStyle[] = [
  'illustrated',
  'cartoon',
  'stickman',
  'anime',
  'chibi',
  'corporate_flat',
  'sketch_doodle',
  'custom',
];

const VALID_CHARACTER_PRESETS: readonly BlueprintCharacterPreset[] = BLUEPRINT_CHARACTER_PRESETS;

const VALID_CHAR_ROLES: readonly BlueprintCharacterRole[] = [
  'educator',
  'founder',
  'seeker',
  'student',
  'sage',
  'narrator',
];

const VALID_CHAR_POSES: readonly BlueprintCharacterPose[] = [
  'standing',
  'seated',
  'meditating',
  'side_profile',
  'back_view',
  'dynamic',
];

const VALID_CHAR_EXPRESSIONS: readonly BlueprintCharacterExpression[] = [
  'happy',
  'neutral',
  'thinking',
  'surprised',
  'confident',
  'calm',
  'serious',
];

const VALID_CHAR_ACTIONS: readonly BlueprintCharacterAction[] = [
  'speaking',
  'walking',
  'running',
  'pointing',
  'thinking',
  'explaining',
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

const VALID_CHAR_POSITIONS: readonly BlueprintCharacterPosition[] = [
  'left',
  'center',
  'right',
];

const VALID_PROP_TYPES: readonly BlueprintPropType[] = [
  'scroll',
  'book',
  'chart',
  'kundali_wheel',
  'diya',
  'lotus',
  'lightbulb',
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

const VALID_PROP_POSITIONS: readonly BlueprintPropPosition[] = [
  'left',
  'center',
  'right',
  'top_right',
  'top_left',
];

const VALID_PROP_LAYERS: readonly BlueprintPropLayer[] = ['behind_character', 'front_overlay'];
const VALID_Z_LAYERS: readonly BlueprintCharacterZLayer[] = ['back', 'mid', 'front'];
const VALID_AGE_GROUPS: readonly ('child' | 'teen' | 'youth' | 'adult' | 'elder')[] = ['child', 'teen', 'youth', 'adult', 'elder'];
const VALID_BODY_BUILDS: readonly BlueprintBodyBuild[] = ['slim', 'average', 'athletic', 'heavy'];
const VALID_SKIN_PRESETS: readonly BlueprintSkinTonePreset[] = ['fair', 'wheatish', 'medium', 'tan', 'dark'];
const VALID_HAIR_STYLES: readonly BlueprintHairStyle[] = ['short', 'medium', 'spiky', 'long', 'bun', 'ponytail', 'two_braids', 'pigtails', 'curly', 'bald', 'turban', 'traditional_shikha'];
const VALID_BEARD_STYLES: readonly BlueprintBeardStyle[] = ['none', 'stubble', 'full_beard', 'mustache'];
const VALID_OUTFIT_TYPES: readonly BlueprintOutfitType[] = [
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
const VALID_HEADGEAR: readonly BlueprintHeadgearType[] = ['none', 'police_cap', 'helmet', 'turban', 'crown', 'cap', 'headband'];
const VALID_EYEWEAR: readonly BlueprintEyewearType[] = ['none', 'glasses', 'sunglasses'];
const VALID_HELD_PROPS: readonly BlueprintHeldPropType[] = [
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
const VALID_VOICE_PROFILES: readonly BlueprintVoiceProfile[] = [
  'male_deep',
  'male_youth',
  'male_elder',
  'female_warm',
  'female_bright',
  'child_voice',
];

const VALID_CAMERA_MOVES: readonly V3CameraMove[] = [
  'zoom_in',
  'zoom_out',
  'pan_left',
  'pan_right',
  'beat_pulse',
];

const VALID_CAMERA_ANGLES: readonly BlueprintCameraAngle[] = [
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

const VALID_FOCUS_TARGETS: readonly BlueprintFocusTarget[] = [
  'left',
  'center',
  'right',
  'prop',
];

const VALID_LIGHTING_MOODS: readonly BlueprintLightingMood[] = [
  'auto',
  'daylight',
  'golden_hour',
  'dramatic_night',
  'neon',
  'divine_glow',
];

const VALID_FACIAL_EXPRESSIONS: readonly BlueprintFacialExpression[] = [
  'neutral',
  'happy',
  'shocked',
  'angry',
  'sad',
  'focused',
  'confident',
  'laughing',
];

const VALID_MOUTH_MODES: readonly BlueprintMouthMode[] = [
  'auto_lipsync',
  'closed',
  'smile',
  'open',
  'surprised',
  'laugh',
];

const VALID_HAND_GESTURES: readonly BlueprintHandGesture[] = [
  'none',
  'pointing',
  'explaining',
  'namaste',
  'thumbs_up',
  'thinking_chin',
  'holding_prop',
];

const VALID_AMBIENT_EFFECTS: readonly BlueprintAmbientEffect[] = [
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

const VALID_TRANSITIONS: readonly BlueprintTransitionType[] = [
  'cut',
  'smooth_fade',
  'slide_left',
  'zoom_through',
  'flash_impact',
  'iris_circle',
  'wipe_right',
  'wipe_up',
  'blur_dissolve',
  'glitch_cut',
  'whip_pan',
  'light_leak',
  'zoom_blur',
];

const VALID_DEPTH_PRESETS: readonly BlueprintDepthPreset[] = [
  'flat_2d',
  'subtle_parallax',
  'cinema_25d',
  'deep_diorama',
  'isometric_stage',
];

const VALID_EASINGS: readonly BlueprintMotionEasing[] = [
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

const VALID_PILL_STYLES: readonly BrandCaptionPillStyle[] = [
  'glass_cinema',
  'minimal_dark',
  'gold_outline',
];

const VALID_BGM_MODES: readonly BgmMode[] = [
  'auto_match',
  'vedic_tanpura',
  'cinematic_rise',
  'mystery_suspense',
  'tech_cyber',
  'corporate_news',
  'none',
];

function isHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(val.trim());
}

function pickEnum<T extends string>(val: unknown, allowed: readonly T[]): T | undefined {
  if (typeof val !== 'string') return undefined;
  const norm = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return (allowed as readonly string[]).includes(norm) ? (norm as T) : undefined;
}

function toValidV3CameraMove(raw: string | undefined, fallback: V3CameraMove): V3CameraMove {
  const picked = pickEnum(raw, VALID_CAMERA_MOVES);
  return picked || fallback;
}

function getShotDurationSec(scene: StoryboardSceneItem): number {
  const raw =
    typeof scene.durationSec === 'number' && Number.isFinite(scene.durationSec) && scene.durationSec > 0
      ? scene.durationSec
      : typeof scene.duration_sec === 'number' && Number.isFinite(scene.duration_sec) && scene.duration_sec > 0
        ? scene.duration_sec
        : 4.0;
  return Number(Math.max(1.5, Math.min(20, raw)).toFixed(2));
}

export function formatTimeMMSS(sec: number): string {
  const clamped = Math.max(0, Math.round(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function computeShotTimeline(
  scenes: StoryboardSceneItem[],
): Array<{ index: number; startSec: number; endSec: number; durationSec: number }> {
  let cursor = 0;
  return scenes.map((sc, index) => {
    const durationSec = getShotDurationSec(sc);
    const startSec = Number(cursor.toFixed(2));
    cursor += durationSec;
    return {
      index,
      startSec,
      endSec: Number(cursor.toFixed(2)),
      durationSec,
    };
  });
}

/**
 * Extracts up to 2 unique recurring main characters (with full `appearance`, `customShapes`,
 * `spriteUrl`, and color DNA) from an existing storyboard's `blueprintShot` scenes.
 */
export function extractPrimaryBlueprintCharacters(
  scenes?: StoryboardSceneItem[] | null,
): BlueprintCharacterSpec[] {
  if (!Array.isArray(scenes) || scenes.length === 0) return [];
  const result: BlueprintCharacterSpec[] = [];
  const seen = new Set<string>();
  for (const sc of scenes) {
    const chars = sc?.customAnim?.blueprintShot?.characters;
    if (!Array.isArray(chars)) continue;
    for (const ch of chars) {
      if (!ch || !ch.role) continue;
      const key = `${(ch.name || ch.role).trim().toLowerCase()}::${ch.style || 'illustrated'}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({
        ...ch,
        ...(ch.appearance ? { appearance: { ...ch.appearance } } : {}),
        ...(ch.customShapes ? { customShapes: ch.customShapes.map((s) => ({ ...s })) } : {}),
      });
      if (result.length >= 2) return result;
    }
  }
  return result;
}

/**
 * Infers a rich, topic-matched 2D Master Blueprint Shot Spec for a single storyboard scene
 * when the shot does not already carry one.
 * When `preferredCharacters` or `style.lockedCharacters` is provided (Style Lock / saved v4 blueprint),
 * those exact main character(s) and their `appearance` DNA are preserved across every shot.
 */
export function inferBlueprintShotForScene(params: {
  scene: StoryboardSceneItem;
  index: number;
  totalScenes: number;
  visualPreset?: VisualPresetId;
  style?: CinemaVisualStylePreset | null;
  topicHint?: string;
  preferredCharacters?: BlueprintCharacterSpec[];
}): BlueprintShotSpec {
  const {
    scene,
    index,
    totalScenes,
    visualPreset = 'general_shorts',
    style,
    topicHint,
    preferredCharacters,
  } = params;
  const text = `${scene.kicker || ''} ${scene.title || ''} ${scene.caption || ''} ${scene.narration || ''} ${topicHint || ''}`.toLowerCase();

  const base = storyboardSceneToBlueprintShot(scene, index, visualPreset);

  const isVedic =
    visualPreset === 'vedic_astrology' ||
    style?.id === 'vedic_temple_gold' ||
    /(कुंडली|ज्योतिष|शनि|सूर्य|गुरु|राहु|केतु|मंदिर|दीपक|मंत्र|उपाय|पंचांग|ग्रह|भाव|वेद|vedic|kundali|astrology|temple|mantra|diya|shiva|hanuman)/i.test(
      text,
    );
  const isFinance =
    visualPreset === 'finance_facts' ||
    style?.id === 'luxury_finance' ||
    /(पैसा|निवेश|दौलत|कमाई|बजट|बिज़नेस|finance|money|wealth|invest|stock|profit|business|income|chart|growth)/i.test(
      text,
    );
  const isEducation =
    visualPreset === 'educational' ||
    style?.id === 'clean_editorial' ||
    /(सीख|नियम|तरीका|पढ़ाई|दिमाग|विज्ञान|study|learn|student|science|brain|exam|explain|step|guide|book)/i.test(
      text,
    );
  const isTech =
    style?.id === 'modern_doc_3d' ||
    /(ai|tech|code|coding|software|future|robot|app|internet|cyber|digital|laptop|टेक|टेक्नोलॉजी)/i.test(
      text,
    );
  const isMotivation =
    visualPreset === 'motivation' ||
    visualPreset === 'storytelling' ||
    style?.id === 'high_impact_myth' ||
    /(सफल|कहानी|संघर्ष|जीत|मेहनत|लक्ष्य|आदत|motivation|success|habit|focus|goal|journey|dream)/i.test(
      text,
    );

  // 1. Choose sceneType with rich visual rhythm — NEVER force a single sentence into a numbered
  //    checklist or diagram unless the shot explicitly provides >= 2 complete self-contained items.
  const explicitDirectiveItems = (scene.customAnim?.customDirective?.items || [])
    .map((x) => String(x || '').trim())
    .filter((x) => x.length >= 4);
  const explicitMultilineBullets = (scene.narration || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
    .filter((l) => l.length >= 6);

  const rawNarrForSplit = (scene.narration || scene.caption || '')
    .replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=[\s).,!?]|$)/g, '$1$2')
    .replace(/[*`~]/g, '')
    .trim();
  const explicitContrastMatch = rawNarrForSplit.match(
    /^(.*?)[\s,।—–-]+(बल्कि|जबकि|परंतु|लेकिन|मगर|but|whereas|instead)\s+(.*)$/i,
  );
  const hasRealTwoSidedComparison = Boolean(
    explicitContrastMatch &&
      explicitContrastMatch[1].trim().length >= 10 &&
      explicitContrastMatch[3].trim().length >= 10,
  );

  let sceneType: BlueprintSceneType = 'cartoon_story';
  if (explicitDirectiveItems.length >= 2 || explicitMultilineBullets.length >= 2) {
    sceneType = 'checklist';
  } else if (
    isVedic &&
    (scene.scene_type === 'kundali_zoom' ||
      (scene.houses && scene.houses.length > 0) ||
      /(कुंडली|भाव|ग्रह|गोचर|kundali|house|horoscope)/i.test(
        `${scene.caption} ${scene.narration}`,
      ))
  ) {
    sceneType = 'vedic_frame';
  } else if (hasRealTwoSidedComparison && index > 0 && index < totalScenes - 1) {
    sceneType = 'comparison_card';
  }

  // 2. Choose distinct shot-by-shot background (checking custom real/fantasy worlds first!)
  const shotLineText = `${scene.title || ''} ${scene.caption || ''} ${scene.narration || ''} ${scene.visual || ''}`;
  const customPlaceMatch = shotLineText.match(
    /(playground|stadium|sports\s*ground|cricket|football|shopping\s*mall|mall|gym|fitness|workout|game\s*parlor|parlor|arcade|gaming\s*zone|market|bazaar|shop|store|police\s*station|thana|hospital|clinic|railway\s*station|train\s*station|metro\s*station|platform|courtroom|court|village|city\s*street|street|highway|fantasy\s*kingdom|palace|castle|space\s*station|spaceship|cafe|restaurant|kitchen|खेल\s*का\s*मैदान|मैदान|स्टेडियम|मॉल|जिम|गेम\s*पार्लर|पार्लर|बाज़ार|बाजार|दुकान|पुलिस\s*स्टेशन|पुलिस|अस्पताल|रेलवे\s*स्टेशन|स्टेशन|अदालत|कोर्ट|गांव|गाँव|सड़क|शहर|महल|रसोई|कैफे)/i,
  );
  let background: BlueprintBackgroundId = 'minimal_studio';
  let customScenePrompt: string | undefined;
  if (customPlaceMatch) {
    background = 'custom';
    customScenePrompt = customPlaceMatch[0].trim();
  } else if (/(classroom|blackboard|school|lecture|कक्षा|स्कूल)/i.test(shotLineText)) {
    background = 'classroom';
  } else if (/(tech\s*lab|coding|server|robot|cyber|लैब|कोडिंग)/i.test(shotLineText)) {
    background = 'tech_lab';
  } else if (/(living\s*room|home|sofa|घर|कमरा)/i.test(shotLineText)) {
    background = 'home_living';
  } else if (/(garden|park|meadow|बगीचा|पार्क)/i.test(shotLineText)) {
    background = 'nature_garden';
  } else if (/(modern\s*office|startup|cowork)/i.test(shotLineText)) {
    background = 'modern_office';
  } else if (isVedic) {
    if (/(सूर्य|सुबह|ध्यान|प्रभात|morning|dawn|meditat|शांति)/i.test(text)) {
      background = 'sunrise_peak';
    } else if (/(कुंडली|ग्रह|ब्रह्मांड|नक्षत्र|शनि|राहु|cosmos|planet|star)/i.test(text)) {
      background = 'cosmos';
    } else {
      background = index % 3 === 1 ? 'cosmos' : 'temple';
    }
  } else if (isFinance) {
    background = index % 2 === 0 ? 'office' : 'modern_office';
  } else if (isEducation) {
    background = index % 2 === 0 ? 'study_room' : 'classroom';
  } else if (isTech) {
    background = index % 2 === 0 ? 'tech_lab' : 'modern_office';
  } else if (isMotivation) {
    background = index % 3 === 0 ? 'sunrise_peak' : index % 3 === 1 ? 'nature_hills' : 'cosmos';
  } else {
    const cycle: BlueprintBackgroundId[] = ['study_room', 'nature_hills', 'home_living', 'sunrise_peak'];
    background = cycle[index % cycle.length];
  }

  // 3. Choose 2D character role, style, pose, expression, and action
  const role: BlueprintCharacterRole = isVedic
    ? 'sage'
    : isFinance
      ? 'founder'
      : isEducation
        ? 'educator'
        : isMotivation
          ? 'seeker'
          : index % 2 === 0
            ? 'narrator'
            : 'student';

  const charStyle: BlueprintCharacterStyle =
    visualPreset === 'educational' || style?.id === 'clean_editorial'
      ? 'cartoon'
      : 'illustrated';

  const actionsByIndex: BlueprintCharacterAction[] = [
    'waving',
    'speaking',
    'pointing',
    'thinking',
    'explaining',
    'celebrating',
  ];
  const posesByAction: Record<BlueprintCharacterAction, BlueprintCharacterPose> = {
    waving: 'standing',
    speaking: 'standing',
    talking: 'standing',
    pointing: 'dynamic',
    thinking: 'standing',
    explaining: 'standing',
    celebrating: 'dynamic',
    walking: 'side_profile',
    running: 'side_profile',
    meditating: 'meditating',
    idle: 'standing',
    driving: 'seated',
    throwing: 'dynamic',
    reading: 'seated',
    working_laptop: 'seated',
    action_pose: 'dynamic',
    flying: 'dynamic',
    namaste: 'standing',
    turning: 'standing',
    spinning: 'dynamic',
    jumping: 'dynamic',
    swimming: 'dynamic',
  };

  const actionContextText = `${scene.visual || ''} ${scene.imagePrompt || ''} ${scene.narration || ''}`;
  let action: BlueprintCharacterAction = actionsByIndex[index % actionsByIndex.length];
  if (/(drive|driving|car|bike|गाड़ी|कार|ड्राइव)/i.test(actionContextText)) action = 'driving';
  else if (/(swim|swimming|तैरना|तैर रहा|तैर रही|तैरते)/i.test(actionContextText)) action = 'swimming';
  else if (/(jump|leap|hop|कूद|उछल|छलांग)/i.test(actionContextText)) action = 'jumping';
  else if (/(throw|ball|cricket|football|खेल|गेंद|फेंक)/i.test(actionContextText)) action = 'throwing';
  else if (/(laptop|coding|typing|computer|लैपटॉप|कंप्यूटर)/i.test(actionContextText)) action = 'working_laptop';
  else if (/(read|book|study|किताब|पढ़)/i.test(actionContextText)) action = 'reading';
  else if (/(gym|workout|exercise|fight|hero|जिम|व्यायाम|कसरत)/i.test(actionContextText)) action = 'action_pose';
  else if (/(point|pointing|इशारा|दिखा)/i.test(actionContextText)) action = 'pointing';
  else if (/(ध्यान|मेडिटेशन|meditat|शांति)/i.test(actionContextText)) action = 'meditating';
  else if (/(चल|रास्ता|यात्रा|walk|journey|step)/i.test(actionContextText)) action = 'walking';
  else if (/(सोच|क्यों|सवाल|think|why|question)/i.test(actionContextText)) action = 'thinking';
  else if (/(explain|teaching|समझा|बता)/i.test(actionContextText)) action = 'explaining';
  else if (index === 0) action = 'waving';
  else if (index === totalScenes - 1) action = 'celebrating';
  else if (sceneType === 'checklist') action = 'pointing';

  const expression: BlueprintCharacterExpression =
    action === 'thinking'
      ? 'thinking'
      : action === 'celebrating'
        ? 'happy'
        : action === 'meditating'
          ? 'calm'
          : action === 'speaking' || action === 'explaining'
            ? 'confident'
            : 'happy';

  const charPosition: BlueprintCharacterPosition =
    sceneType === 'checklist' || sceneType === 'vedic_frame'
      ? 'left'
      : index % 2 === 0
        ? 'left'
        : 'center';

  const outfitColor = isVedic
    ? '#c2410c'
    : isFinance
      ? '#1e3a5f'
      : isTech
        ? '#0f766e'
        : style?.accentGlow || '#2563eb';
  const accentColor = style?.accentGlow || (isVedic ? '#f59e0b' : '#38bdf8');

  const lockedCast =
    preferredCharacters && preferredCharacters.length > 0
      ? preferredCharacters
      : style?.lockedCharacters && style.lockedCharacters.length > 0
        ? style.lockedCharacters
        : undefined;

  const cloneWithShotContext = (
    template: BlueprintCharacterSpec,
    slotIdx: number,
    slotCount: number,
  ): BlueprintCharacterSpec => {
    const isSecondary = slotIdx > 0;
    const secondaryAction: BlueprintCharacterAction =
      action === 'celebrating' ? 'celebrating' : action === 'meditating' ? 'meditating' : 'thinking';
    const secondaryExpr: BlueprintCharacterExpression =
      action === 'celebrating' ? 'happy' : action === 'meditating' ? 'calm' : 'thinking';
    const assignedPos: BlueprintCharacterPosition =
      slotCount >= 2 ? (slotIdx === 0 ? 'left' : 'right') : sceneType === 'comparison_card' ? 'left' : charPosition;
    const assignedFacing: 'front' | 'left' | 'right' | 'back' =
      slotCount >= 2 ? (slotIdx === 0 ? 'right' : 'left') : template.facing || 'right';

    return {
      ...template,
      id: template.id || `locked_char_${slotIdx + 1}`,
      pose: isSecondary ? 'standing' : posesByAction[action] || template.pose || 'standing',
      expression: isSecondary ? secondaryExpr : expression,
      action: isSecondary ? secondaryAction : action,
      position: assignedPos,
      facing: assignedFacing,
      scale: sceneType === 'comparison_card' ? Math.min(template.scale ?? 1, 0.92) : template.scale ?? 1,
      ...(template.appearance ? { appearance: { ...template.appearance } } : {}),
      ...(template.customShapes ? { customShapes: template.customShapes.map((s) => ({ ...s })) } : {}),
    };
  };

  const defaultCharId =
    role === 'sage'
      ? 'acharya_ji'
      : role === 'founder'
        ? 'advisor_host'
        : role === 'educator'
          ? 'educator_host'
          : role === 'seeker'
            ? 'seeker_lead'
            : 'narrator_host';
  const defaultVoiceProfile: BlueprintVoiceProfile =
    scene.speaker === 'female'
      ? 'female_warm'
      : role === 'sage'
        ? 'male_elder'
        : role === 'student'
          ? 'male_youth'
          : 'male_deep';

  let characters: BlueprintCharacterSpec[];
  if (lockedCast && lockedCast.length > 0) {
    // Reuse locked series character(s) + appearance DNA consistently across every shot.
    // On compact card scenes (comparison_card/checklist/vedic_frame), spotlight the lead character;
    // on dialogue/story scenes with 2 locked characters, show the pair together on alternating shots.
    const usePair =
      lockedCast.length >= 2 &&
      sceneType === 'cartoon_story' &&
      (index === 0 || index === totalScenes - 1 || index % 2 === 0);
    const chosenTemplates = usePair
      ? lockedCast.slice(0, 2)
      : [lockedCast[scene.speaker === 'female' && lockedCast.length > 1 ? 1 : 0]];
    characters = chosenTemplates.map((tpl, slotIdx) => {
      const cloned = cloneWithShotContext(tpl, slotIdx, chosenTemplates.length);
      const stableCharId =
        cloned.characterId ||
        (cloned.name || cloned.id || `${defaultCharId}_${slotIdx + 1}`)
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
          .replace(/^_+|_+$/g, '');
      const inferredVoiceProfile: BlueprintVoiceProfile =
        cloned.voiceProfile ||
        (cloned.appearance?.gender === 'female'
          ? slotIdx === 0
            ? 'female_warm'
            : 'female_bright'
          : cloned.role === 'sage' || cloned.appearance?.ageGroup === 'elder'
            ? 'male_elder'
            : cloned.appearance?.ageGroup === 'teen'
              ? 'male_youth'
              : 'male_deep');
      return {
        ...cloned,
        ...(stableCharId ? { characterId: stableCharId } : {}),
        voiceProfile: inferredVoiceProfile,
      };
    });
  } else {
    // Dynamic Script-Driven Story Cast Inference:
    // Inspect the shot's narration, visual cues, and title so story characters (king, queen, ninja,
    // robot, dragon, lion, elephant, doctor, police, astronaut, child, etc.) are dynamically cast
    // with accurate appearances or articulated `style: "custom"` rigs instead of a generic Presenter!
    const castCueText = `${scene.visual || ''} ${scene.imagePrompt || ''} ${scene.narration || ''} ${scene.title || ''}`;
    const dynamicCast: BlueprintCharacterSpec[] = [];

    const addDynamicChar = (spec: BlueprintCharacterSpec) => {
      if (dynamicCast.length >= 2) return;
      if (dynamicCast.some((c) => c.characterId === spec.characterId)) return;
      dynamicCast.push(spec);
    };

    const pts = (...coords: Array<[number, number]>) => coords.map(([x, y]) => ({ x, y }));

    // 1. Non-humanoid / Creature / Sci-Fi custom vector rigs (autoLimbs: false, clear silhouettes)
    if (/(dragon|ड्रैगन|अजगर)/i.test(castCueText)) {
      addDynamicChar({
        id: `dragon_${index + 1}`,
        characterId: 'story_dragon',
        voiceProfile: 'male_deep',
        name: 'Dragon',
        style: 'custom',
        autoLimbs: false,
        role: 'narrator',
        pose: action === 'flying' ? 'dynamic' : 'standing',
        expression,
        action: /(fly|flying|sky|उड़|आसमान)/i.test(castCueText) ? 'flying' : action,
        position: charPosition,
        scale: 1.05,
        customShapes: [
          { type: 'polygon', partRole: 'tail', points: pts([-36, 46], [-82, 34], [-98, 12], [-72, 48], [-32, 62]), fill: '#15803D', stroke: '#052E16', lineWidth: 2.5 },
          { type: 'polygon', partRole: 'left_wing', points: pts([-24, -14], [-88, -68], [-76, -12], [-46, -24], [-22, 16]), fill: '#166534', stroke: '#052E16', lineWidth: 2.5 },
          { type: 'polygon', partRole: 'right_wing', points: pts([22, -16], [84, -66], [72, -10], [44, -22], [20, 14]), fill: '#166534', stroke: '#052E16', lineWidth: 2.5 },
          { type: 'polygon', partRole: 'torso', points: pts([-32, -16], [30, -18], [38, 48], [16, 72], [-24, 70], [-38, 42]), fill: '#22C55E', stroke: '#052E16', lineWidth: 2.5 },
          { type: 'polygon', partRole: 'torso', points: pts([-18, -4], [18, -4], [22, 54], [-18, 54]), fill: '#FDE047' },
          { type: 'polygon', partRole: 'left_leg', points: pts([-30, 58], [-10, 58], [-14, 96], [-38, 96]), fill: '#15803D', stroke: '#052E16', lineWidth: 2 },
          { type: 'polygon', partRole: 'right_leg', points: pts([10, 58], [30, 58], [36, 96], [12, 96]), fill: '#15803D', stroke: '#052E16', lineWidth: 2 },
          { type: 'polygon', partRole: 'horns', points: pts([-16, -64], [-34, -96], [-6, -70]), fill: '#F59E0B', stroke: '#78350F', lineWidth: 2 },
          { type: 'polygon', partRole: 'horns', points: pts([12, -64], [30, -96], [2, -70]), fill: '#F59E0B', stroke: '#78350F', lineWidth: 2 },
          { type: 'polygon', partRole: 'head', points: pts([-26, -64], [22, -66], [36, -44], [18, -24], [-24, -28]), fill: '#22C55E', stroke: '#052E16', lineWidth: 2.5 },
          { type: 'polygon', partRole: 'snout', points: pts([18, -54], [58, -46], [52, -30], [18, -28]), fill: '#16A34A', stroke: '#052E16', lineWidth: 2.5 },
          { type: 'polygon', partRole: 'jaw', points: pts([18, -30], [50, -28], [42, -18], [16, -20]), fill: '#86EFAC', stroke: '#052E16', lineWidth: 2 },
          { type: 'circle', partRole: 'eyes', x: 8, y: -48, r: 5.5, fill: '#FEF08A', stroke: '#052E16', lineWidth: 1.5 },
          { type: 'circle', partRole: 'eyes', x: 10, y: -48, r: 2.5, fill: '#0F172A' },
        ],
      });
    }
    if (/(robot|cyborg|android|रोबोट)/i.test(castCueText)) {
      addDynamicChar({
        id: `robot_${index + 1}`,
        characterId: 'story_robot',
        voiceProfile: 'male_youth',
        name: 'Robot',
        style: 'custom',
        autoLimbs: false,
        role: 'narrator',
        pose: posesByAction[action] || 'standing',
        expression,
        action,
        position: charPosition,
        scale: 1.0,
        customShapes: [
          { type: 'rect', partRole: 'left_leg', x: -24, y: 42, w: 18, h: 54, borderRadius: 5, fill: '#475569', stroke: '#0F172A', lineWidth: 2 },
          { type: 'rect', partRole: 'right_leg', x: 6, y: 42, w: 18, h: 54, borderRadius: 5, fill: '#475569', stroke: '#0F172A', lineWidth: 2 },
          { type: 'rect', partRole: 'torso', x: -34, y: -22, w: 68, h: 68, borderRadius: 10, fill: '#64748B', stroke: '#0F172A', lineWidth: 2.5 },
          { type: 'rect', partRole: 'torso', x: -18, y: -6, w: 36, h: 24, borderRadius: 5, fill: '#0EA5E9', stroke: '#E0F2FE', lineWidth: 1.5 },
          { type: 'rect', partRole: 'left_arm', x: -50, y: -16, w: 14, h: 50, borderRadius: 6, fill: '#94A3B8', stroke: '#0F172A', lineWidth: 2 },
          { type: 'rect', partRole: 'right_arm', x: 36, y: -16, w: 14, h: 50, borderRadius: 6, fill: '#94A3B8', stroke: '#0F172A', lineWidth: 2 },
          { type: 'line', partRole: 'horns', x: 0, y: -76, x2: 0, y2: -94, stroke: '#94A3B8', lineWidth: 3.5 },
          { type: 'circle', partRole: 'horns', x: 0, y: -96, r: 5, fill: '#38BDF8' },
          { type: 'rect', partRole: 'head', x: -28, y: -76, w: 56, h: 48, borderRadius: 10, fill: '#CBD5E1', stroke: '#0F172A', lineWidth: 2.5 },
          { type: 'rect', partRole: 'eyes', x: -20, y: -64, w: 40, h: 16, borderRadius: 6, fill: '#0F172A' },
          { type: 'circle', partRole: 'eyes', x: -9, y: -56, r: 4.2, fill: '#38BDF8' },
          { type: 'circle', partRole: 'eyes', x: 9, y: -56, r: 4.2, fill: '#38BDF8' },
          { type: 'rect', partRole: 'mouth', x: -12, y: -40, w: 24, h: 6, borderRadius: 3, fill: '#38BDF8' },
        ],
      });
    }
    if (/(lion|tiger|शेर|बाघ|सिंह)/i.test(castCueText)) {
      const isTiger = /(tiger|बाघ)/i.test(castCueText);
      const lionMane = !isTiger
        ? [{ type: 'circle' as const, partRole: 'head' as const, x: 0, y: -44, r: 40, fill: '#92400E', stroke: '#451A03', lineWidth: 2.5 }]
        : [];
      addDynamicChar({
        id: `bigcat_${index + 1}`,
        characterId: isTiger ? 'story_tiger' : 'story_lion',
        voiceProfile: 'male_deep',
        name: isTiger ? 'Tiger' : 'Lion',
        style: 'custom',
        autoLimbs: false,
        role: 'narrator',
        pose: 'standing',
        expression,
        action,
        position: charPosition,
        scale: 1.0,
        customShapes: [
          { type: 'polygon', partRole: 'tail', points: pts([-34, 48], [-74, 34], [-82, 10], [-66, 44], [-30, 58]), fill: isTiger ? '#EA580C' : '#D97706', stroke: '#451A03', lineWidth: 2 },
          { type: 'polygon', partRole: 'torso', points: pts([-34, -8], [32, -8], [38, 56], [-36, 56]), fill: isTiger ? '#F97316' : '#F59E0B', stroke: '#451A03', lineWidth: 2.5 },
          { type: 'rect', partRole: 'left_leg', x: -28, y: 52, w: 18, h: 44, borderRadius: 6, fill: isTiger ? '#EA580C' : '#D97706', stroke: '#451A03', lineWidth: 2 },
          { type: 'rect', partRole: 'right_leg', x: 10, y: 52, w: 18, h: 44, borderRadius: 6, fill: isTiger ? '#EA580C' : '#D97706', stroke: '#451A03', lineWidth: 2 },
          ...lionMane,
          { type: 'circle', partRole: 'head', x: 0, y: -44, r: 28, fill: isTiger ? '#FB923C' : '#FBBF24', stroke: '#451A03', lineWidth: 2.5 },
          { type: 'ellipse', partRole: 'snout', x: 0, y: -34, w: 28, h: 18, fill: '#FEF3C7' },
          { type: 'polygon', partRole: 'snout', points: pts([-5, -40], [5, -40], [0, -34]), fill: '#451A03' },
          { type: 'circle', partRole: 'eyes', x: -10, y: -50, r: 3.5, fill: '#0F172A' },
          { type: 'circle', partRole: 'eyes', x: 10, y: -50, r: 3.5, fill: '#0F172A' },
        ],
      });
    }
    if (/(elephant|हाथी|गज)/i.test(castCueText)) {
      addDynamicChar({
        id: `elephant_${index + 1}`,
        characterId: 'story_elephant',
        voiceProfile: 'male_deep',
        name: 'Elephant',
        style: 'custom',
        autoLimbs: false,
        role: 'narrator',
        pose: 'standing',
        expression,
        action,
        position: charPosition,
        scale: 1.08,
        customShapes: [
          { type: 'ellipse', partRole: 'torso', x: 0, y: 24, w: 92, h: 84, fill: '#94A3B8', stroke: '#334155', lineWidth: 2.5 },
          { type: 'rect', partRole: 'left_leg', x: -34, y: 54, w: 22, h: 44, borderRadius: 8, fill: '#64748B', stroke: '#334155', lineWidth: 2 },
          { type: 'rect', partRole: 'right_leg', x: 12, y: 54, w: 22, h: 44, borderRadius: 8, fill: '#64748B', stroke: '#334155', lineWidth: 2 },
          { type: 'ellipse', partRole: 'head', x: -38, y: -38, w: 44, h: 56, fill: '#94A3B8', stroke: '#334155', lineWidth: 2 },
          { type: 'ellipse', partRole: 'head', x: 38, y: -38, w: 44, h: 56, fill: '#94A3B8', stroke: '#334155', lineWidth: 2 },
          { type: 'circle', partRole: 'head', x: 0, y: -40, r: 32, fill: '#94A3B8', stroke: '#334155', lineWidth: 2.5 },
          { type: 'polygon', partRole: 'snout', points: pts([-8, -32], [8, -32], [14, 14], [24, 24], [8, 28], [-6, 10]), fill: '#94A3B8', stroke: '#334155', lineWidth: 2.5 },
          { type: 'polygon', partRole: 'horns', points: pts([-18, -24], [-26, -6], [-12, -16]), fill: '#FEFCE8', stroke: '#64748B', lineWidth: 1.5 },
          { type: 'polygon', partRole: 'horns', points: pts([18, -24], [26, -6], [12, -16]), fill: '#FEFCE8', stroke: '#64748B', lineWidth: 1.5 },
          { type: 'circle', partRole: 'eyes', x: -12, y: -46, r: 3.5, fill: '#0F172A' },
          { type: 'circle', partRole: 'eyes', x: 12, y: -46, r: 3.5, fill: '#0F172A' },
        ],
      });
    }

    // 2. Story Human Archetypes (King, Queen, Ninja, Police, Doctor, Child, Farmer, Astronaut, etc.)
    const humanArchetypes: Array<{
      re: RegExp;
      id: string;
      name: string;
      gender: 'male' | 'female';
      ageGroup: 'child' | 'teen' | 'youth' | 'adult' | 'elder';
      outfitType: BlueprintCharacterSpec['outfitType'];
      headgear?: NonNullable<BlueprintCharacterSpec['appearance']>['headgear'];
      hairStyle: BlueprintCharacterSpec['hairStyle'];
      beardStyle?: NonNullable<BlueprintCharacterSpec['appearance']>['beardStyle'];
      topColor: string;
      accent: string;
      voiceProfile: BlueprintVoiceProfile;
    }> = [
      { re: /(king|raja|emperor|महाराज|राजा|सम्राट)/i, id: 'story_king', name: 'King', gender: 'male', ageGroup: 'adult', outfitType: 'kurta', headgear: 'crown', hairStyle: 'short', beardStyle: 'mustache', topColor: '#991B1B', accent: '#F59E0B', voiceProfile: 'male_deep' },
      { re: /(queen|rani|princess|रानी|राजकुमारी)/i, id: 'story_queen', name: 'Queen', gender: 'female', ageGroup: 'adult', outfitType: 'saree', headgear: 'crown', hairStyle: 'long', beardStyle: 'none', topColor: '#BE185D', accent: '#FBBF24', voiceProfile: 'female_warm' },
      { re: /(ninja|shinobi|assassin|warrior|योद्धा|निंजा)/i, id: 'story_ninja', name: 'Ninja', gender: 'male', ageGroup: 'youth', outfitType: 'hoodie', headgear: 'headband', hairStyle: 'spiky', beardStyle: 'none', topColor: '#1E293B', accent: '#EF4444', voiceProfile: 'male_youth' },
      { re: /(police|inspector|officer|cop|पुलिस|इंस्पेक्टर)/i, id: 'story_police', name: 'Inspector', gender: 'male', ageGroup: 'adult', outfitType: 'police_uniform', headgear: 'police_cap', hairStyle: 'short', beardStyle: 'mustache', topColor: '#A16207', accent: '#FACC15', voiceProfile: 'male_deep' },
      { re: /(doctor|nurse|scientist|डॉक्टर|वैज्ञानिक)/i, id: 'story_doctor', name: 'Doctor', gender: scene.speaker === 'female' ? 'female' : 'male', ageGroup: 'adult', outfitType: 'doctor_coat', hairStyle: scene.speaker === 'female' ? 'bun' : 'short', beardStyle: 'none', topColor: '#F8FAFC', accent: '#0EA5E9', voiceProfile: scene.speaker === 'female' ? 'female_warm' : 'male_deep' },
      { re: /(farmer|villager|किसान|ग्रामीण)/i, id: 'story_farmer', name: 'Farmer', gender: 'male', ageGroup: 'adult', outfitType: 'kurta', headgear: 'turban', hairStyle: 'short', beardStyle: 'mustache', topColor: '#D97706', accent: '#16A34A', voiceProfile: 'male_deep' },
      { re: /(astronaut|space|अंतरिक्ष\s*यात्री)/i, id: 'story_astronaut', name: 'Astronaut', gender: 'male', ageGroup: 'adult', outfitType: 'formal_suit', headgear: 'helmet', hairStyle: 'short', beardStyle: 'none', topColor: '#E2E8F0', accent: '#38BDF8', voiceProfile: 'male_youth' },
      { re: /(boy|kid|child|son|लड़का|बच्चा|बालक)/i, id: 'story_boy', name: 'Young Boy', gender: 'male', ageGroup: 'child', outfitType: 'casual_tshirt', hairStyle: 'spiky', beardStyle: 'none', topColor: '#2563EB', accent: '#FBBF24', voiceProfile: 'male_youth' },
      { re: /(girl|daughter|लड़की|बालिका)/i, id: 'story_girl', name: 'Young Girl', gender: 'female', ageGroup: 'child', outfitType: 'salwar_suit', hairStyle: 'ponytail', beardStyle: 'none', topColor: '#EC4899', accent: '#FDE047', voiceProfile: 'female_bright' },
      { re: /(mother|mom|maa|woman|lady|माँ|माता|महिला|औरत)/i, id: 'story_woman', name: 'Woman', gender: 'female', ageGroup: 'adult', outfitType: 'saree', hairStyle: 'bun', beardStyle: 'none', topColor: '#DB2777', accent: '#F59E0B', voiceProfile: 'female_warm' },
    ];

    for (const arch of humanArchetypes) {
      if (dynamicCast.length >= 2) break;
      if (arch.re.test(castCueText)) {
        addDynamicChar({
          id: `${arch.id}_${index + 1}`,
          characterId: arch.id,
          voiceProfile: arch.voiceProfile,
          name: arch.name,
          style: charStyle,
          role: 'narrator',
          pose: posesByAction[action] || 'standing',
          expression,
          action,
          position: dynamicCast.length === 0 ? charPosition : 'right',
          outfitType: arch.outfitType,
          hairStyle: arch.hairStyle,
          beardStyle: arch.beardStyle || 'none',
          outfitColor: arch.topColor,
          accentColor: arch.accent,
          scale: 1,
          appearance: {
            gender: arch.gender,
            ageGroup: arch.ageGroup,
            hairStyle: arch.hairStyle,
            outfitType: arch.outfitType,
            beardStyle: arch.beardStyle || 'none',
            ...(arch.headgear ? { headgear: arch.headgear } : {}),
            topColor: arch.topColor,
            accentColor: arch.accent,
          },
        });
      }
    }

    if (dynamicCast.length > 0) {
      if (dynamicCast.length === 2) {
        dynamicCast[0].position = 'left';
        dynamicCast[0].facing = 'right';
        dynamicCast[1].position = 'right';
        dynamicCast[1].facing = 'left';
      }
      characters = dynamicCast;
    } else {
      const inferredOutfitType: BlueprintCharacterSpec['outfitType'] =
        role === 'sage'
          ? 'kurta'
          : role === 'founder'
            ? 'formal_suit'
            : role === 'educator'
              ? 'suit'
              : role === 'student'
                ? 'hoodie'
                : 'casual_tshirt';
      const inferredHairStyle: BlueprintCharacterSpec['hairStyle'] =
        role === 'sage'
          ? 'traditional_shikha'
          : scene.speaker === 'female'
            ? 'long'
            : role === 'student'
              ? 'spiky'
              : 'short';
      const inferredGender: 'male' | 'female' = scene.speaker === 'female' ? 'female' : 'male';
      const inferredHeldProp: BlueprintCharacterSpec['heldProp'] =
        action === 'reading'
          ? 'book'
          : /(तलवार|sword|blade|katana)/i.test(scene.narration || '')
            ? 'sword'
            : /(त्रिशूल|trishul|trident)/i.test(scene.narration || '')
              ? 'trishul'
              : /(धनुष|bow\s+and\s+arrow|archer)/i.test(scene.narration || '')
                ? 'bow'
                : /(दीया|दीपक|आरती|diya|oil\s*lamp)/i.test(scene.narration || '')
                  ? 'diya'
                  : /(कमल|lotus)/i.test(scene.narration || '')
                    ? 'lotus'
                    : /(जादुई\s*छड़ी|magic\s*wand|\bwand\b)/i.test(scene.narration || '')
                      ? 'wand'
                      : /(फोन|मोबाइल|phone|smartphone)/i.test(scene.narration || '')
                        ? 'phone'
                        : /(माइक|mic|podcast)/i.test(scene.narration || '')
                          ? 'mic'
                          : undefined;
      const contextRoleName =
        role === 'sage'
          ? 'Pandit Ji'
          : role === 'founder'
            ? 'Advisor'
            : role === 'educator'
              ? 'Mentor'
              : role === 'student'
                ? 'Learner'
                : 'Storyteller';
      characters =
        sceneType === 'comparison_card'
          ? [
              {
                id: `char_${index + 1}_a`,
                characterId: defaultCharId,
                voiceProfile: defaultVoiceProfile,
                name: role === 'sage' ? 'Guru' : contextRoleName,
                style: charStyle,
                role,
                pose: 'dynamic',
                expression: 'confident',
                action: 'pointing',
                position: 'left',
                outfitType: inferredOutfitType,
                hairStyle: inferredHairStyle,
                beardStyle: 'none',
                ...(inferredHeldProp ? { heldProp: inferredHeldProp } : {}),
                outfitColor,
                accentColor,
                scale: 0.92,
                appearance: {
                  gender: inferredGender,
                  ageGroup: role === 'sage' ? 'elder' : role === 'student' ? 'youth' : 'adult',
                  hairStyle: inferredHairStyle,
                  outfitType: inferredOutfitType,
                  beardStyle: 'none',
                  ...(role === 'sage' ? { accessory: 'tilak' as const } : {}),
                },
              },
            ]
          : [
              {
                id: `char_${index + 1}`,
                characterId: defaultCharId,
                voiceProfile: defaultVoiceProfile,
                name: contextRoleName,
                style: charStyle,
                role,
                pose: posesByAction[action] || 'standing',
                expression,
                action,
                position: charPosition,
                outfitType: inferredOutfitType,
                hairStyle: inferredHairStyle,
                beardStyle: 'none',
                ...(inferredHeldProp ? { heldProp: inferredHeldProp } : {}),
                outfitColor,
                accentColor,
                scale: 1,
                appearance: {
                  gender: inferredGender,
                  ageGroup: role === 'sage' ? 'elder' : role === 'student' ? 'youth' : 'adult',
                  hairStyle: inferredHairStyle,
                  outfitType: inferredOutfitType,
                  beardStyle: 'none',
                  ...(role === 'sage' ? { accessory: 'tilak' as const } : {}),
                },
              },
            ];
    }
  }

  // 4. STRICT ANTI-RANDOM PROP RULE: Only attach props explicitly mentioned or directly justified by this shot's visual/narration/sceneType (NEVER cycle random filler props!)
  const shotTextForInference = `${scene.visual || ''} ${scene.imagePrompt || ''} ${scene.narration || ''} ${scene.title || ''} ${scene.kicker || ''}`;
  let matchedPropType: BlueprintPropType | null = null;
  if (sceneType === 'vedic_frame' || /(कुंडली|kundali|kundli|horoscope|ग्रह|राशि|भाव)/i.test(shotTextForInference)) {
    matchedPropType = 'kundali_wheel';
  } else if (/(तांबे|ताम्र|लोटा|कलश|copper\s*lota|lota|kalash|jal\s*patra)/i.test(shotTextForInference)) {
    matchedPropType = 'copper_lota';
  } else if (/(अर्घ्य|मुद्रा|सूर्य\s*अर्घ्य|hand\s*mudra|mudra|arghya)/i.test(shotTextForInference)) {
    matchedPropType = 'hand_mudra';
  } else if (/(सूर्य\s*यंत्र|सूर्य\s*मंडल|surya\s*yantra|sun\s*mandala|solar\s*yantra)/i.test(shotTextForInference)) {
    matchedPropType = 'surya_yantra';
  } else if (/(संकल्प|पत्र|sankalp|vow\s*scroll|pledge)/i.test(shotTextForInference)) {
    matchedPropType = 'sankalp_patra';
  } else if (/(मस्तिष्क|दिमाग|पीनियल|आज्ञा\s*चक्र|brain|pineal|third\s*eye|neuro)/i.test(shotTextForInference)) {
    matchedPropType = 'brain_diagram';
  } else if (/(चंद्रमा|पूर्णिमा|अमावस्या|चंद्र\s*कला|moon\s*phase|crescent|lunar|purnima)/i.test(shotTextForInference)) {
    matchedPropType = 'moon_phase';
  } else if (/(ब्रह्म\s*मुहूर्त|अलार्म|सुबह\s*[45]|digital\s*clock|alarm|brahma\s*muhurta)/i.test(shotTextForInference)) {
    matchedPropType = 'digital_clock';
  } else if (/(दीप|दीया|दिया|diya|lamp|आरती|aarti|पूजा)/i.test(shotTextForInference)) {
    matchedPropType = 'diya';
  } else if (/(कमल|lotus|लक्ष्मी)/i.test(shotTextForInference)) {
    matchedPropType = 'lotus';
  } else if (/(शास्त्र|ग्रंथ|मंत्र|scroll|पर्चा|नियम)/i.test(shotTextForInference)) {
    matchedPropType = 'scroll';
  } else if (/(किताब|पुस्तक|book|read|study|पढ़|अध्ययन)/i.test(shotTextForInference)) {
    matchedPropType = 'book';
  } else if (/(लैपटॉप|कंप्यूटर|laptop|computer|code|coding|software)/i.test(shotTextForInference)) {
    matchedPropType = 'laptop';
  } else if (/(फोन|मोबाइल|smartphone|phone|app)/i.test(shotTextForInference)) {
    matchedPropType = 'smartphone';
  } else if (/(चार्ट|ग्राफ|chart|graph|stock|invest|profit|growth|निवेश|व्यापार)/i.test(shotTextForInference)) {
    matchedPropType = 'chart';
  } else if (/(पैसा|धन|सिक्के|रुपये|coins?|money|wealth|salary|income)/i.test(shotTextForInference)) {
    matchedPropType = 'coins';
  } else if (/(ट्रॉफी|जीत|इनाम|trophy|award|medal|win|victory)/i.test(shotTextForInference)) {
    matchedPropType = 'trophy';
  } else if (/(घड़ी|समय|वक्त|clock|timer|deadline)/i.test(shotTextForInference)) {
    matchedPropType = 'clock';
  } else if (/(एसयूवी|जीप|suv|jeep|4x4)/i.test(shotTextForInference)) {
    matchedPropType = 'suv';
  } else if (/(कार|गाड़ी|car|drive|driving)/i.test(shotTextForInference)) {
    matchedPropType = 'car';
  } else if (/(बाइक|मोटरसाइकिल|स्कूटर|स्कूटी|bike|motorcycle|scooter)/i.test(shotTextForInference)) {
    matchedPropType = 'bike';
  } else if (/(दरवाज़ा|दरवाजा|गेट|doorway|door|entrance|gate)/i.test(shotTextForInference)) {
    matchedPropType = 'doorway';
  } else if (/(मकान|घर\s*के\s*बाहर|झोपड़ी|बंगला|house|cottage|bungalow)/i.test(shotTextForInference)) {
    matchedPropType = 'house';
  } else if (/(काउंटर|दुकानदार|counter|checkout|shop_counter)/i.test(shotTextForInference)) {
    matchedPropType = 'shop_counter';
  } else if (/(मेज़|मेज|टेबल|डेस्क|table|desk)/i.test(shotTextForInference)) {
    matchedPropType = 'table';
  } else if (/(बिस्तर|बेड|पलंग|bed|cot)/i.test(shotTextForInference)) {
    matchedPropType = 'bed';
  } else if (/(पेड़|वृक्ष|tree|banyan|oak)/i.test(shotTextForInference)) {
    matchedPropType = 'tree';
  } else if (/(रॉकेट|rocket|launch)/i.test(shotTextForInference)) {
    matchedPropType = 'rocket';
  } else if (/(पक्षी|चिड़िया|bird)/i.test(shotTextForInference)) {
    matchedPropType = 'bird';
  } else if (/(महल|किला|castle|palace)/i.test(shotTextForInference)) {
    matchedPropType = 'castle';
  } else if (/(ताज|राजा|crown|king)/i.test(shotTextForInference)) {
    matchedPropType = 'crown';
  } else if (/(उपहार|गिफ्ट|gift)/i.test(shotTextForInference)) {
    matchedPropType = 'gift_box';
  } else if (/(पौधा|तुलसी|गमला|plant|potted|tulsi|bonsai|flower\s*pot)/i.test(shotTextForInference)) {
    matchedPropType = 'plant';
  } else if (/(न्याय|कानून|अदालत|justice|court|law)/i.test(shotTextForInference)) {
    matchedPropType = 'scales_justice';
  } else if (/(दिल|स्वास्थ्य|heart|health|doctor|hospital)/i.test(shotTextForInference)) {
    matchedPropType = 'heart_pulse';
  } else if (/(आइडिया|विचार|idea|lightbulb|bulb|insight)/i.test(shotTextForInference)) {
    matchedPropType = 'lightbulb';
  }

  // Real-world scale & character-inside-prop depth layering for full-size vehicles/doors/furniture/trees
  const isVehicleProp = matchedPropType === 'car' || matchedPropType === 'suv';
  const isEnteringOrInsideVehicle =
    isVehicleProp &&
    (action === 'driving' || /(अंदर|बैठ|ड्राइव|चला|inside|sit|enter|drive|driving)/i.test(shotTextForInference));

  const inferredPropScale =
    matchedPropType === 'car' || matchedPropType === 'suv'
      ? 2.5
      : matchedPropType === 'house'
        ? 2.7
        : matchedPropType === 'tree'
          ? 2.4
          : matchedPropType === 'doorway'
            ? 2.3
            : matchedPropType === 'bed'
              ? 2.1
              : matchedPropType === 'shop_counter'
                ? 2.0
                : matchedPropType === 'bike'
                  ? 2.0
                  : matchedPropType === 'table'
                    ? 1.9
                    : 1.0;

  const inferredPropLayer: BlueprintPropLayer | undefined =
    isEnteringOrInsideVehicle || matchedPropType === 'shop_counter'
      ? 'front_overlay'
      : inferredPropScale >= 1.8
        ? 'behind_character'
        : undefined;

  if (isVehicleProp && background !== 'custom') {
    background = 'custom';
    customScenePrompt = 'city street road';
  }

  if (isEnteringOrInsideVehicle && characters.length > 0) {
    characters[0].pose = 'seated';
    characters[0].insideProp = true;
    characters[0].zLayer = 'mid';
    characters[0].position = 'center';
  }

  const isGroundedFloorProp =
    matchedPropType === 'diya' ||
    matchedPropType === 'plant' ||
    matchedPropType === 'gift_box' ||
    matchedPropType === 'trophy';

  const props: BlueprintPropSpec[] = matchedPropType
    ? [
        {
          type: matchedPropType,
          position:
            inferredPropScale >= 1.8
              ? 'center'
              : isGroundedFloorProp
                ? charPosition === 'left'
                  ? 'right'
                  : 'left'
                : charPosition === 'left'
                  ? 'right'
                  : 'top_right',
          label: (() => {
            if (inferredPropScale >= 1.8 || isGroundedFloorProp) return undefined;
            const kickerNorm = String(scene.kicker || '').trim().toLowerCase();
            const capClean = String(scene.caption || '').trim();
            if (capClean && capClean.length <= 22 && capClean.toLowerCase() !== kickerNorm) {
              return capClean;
            }
            const titleClean = String(scene.title || '').trim();
            if (titleClean && titleClean.length <= 22 && titleClean.toLowerCase() !== kickerNorm) {
              return titleClean;
            }
            return undefined;
          })(),
          accentColor,
          scale: inferredPropScale,
          ...(inferredPropLayer ? { layer: inferredPropLayer } : {}),
          ...(isVehicleProp && /(खोल|दरवाजा|open|enter|step)/i.test(shotTextForInference)
            ? { openDoor: true }
            : {}),
        },
      ]
    : [];

  // Logical framing: center a lone speaking character on open story shots when no prop/card occupies the right side
  if (
    characters.length === 1 &&
    props.length === 0 &&
    sceneType === 'cartoon_story'
  ) {
    characters[0].position = 'center';
  }

  // 4b. Script-driven Character Acting (facialExpression & handGesture)
  const inferredFacialExpression: BlueprintFacialExpression =
    /(हैरान|चौंक|अचानक|shock|surpris|astonish|unbelievable|omg)/i.test(shotTextForInference)
      ? 'shocked'
      : /(गुस्सा|क्रोध|नाराज़|angry|furious|rage|warning|खतरा|गलती)/i.test(shotTextForInference)
        ? 'angry'
        : /(दुख|उदास|रो|दर्द|असफल|sad|sorrow|pain|loss|cry|lonely)/i.test(shotTextForInference)
          ? 'sad'
          : /(ध्यान|गंभीर|रहस्य|सोच|focus|serious|secret|important|truth|सच)/i.test(shotTextForInference)
            ? 'focused'
            : /(खुश|मुस्कान|जीत|बधाई|जश्न|happy|joy|smile|celebrat|success|सफल)/i.test(shotTextForInference)
              ? 'happy'
              : /(आत्मविश्वास|तैयार|शक्ति|confident|power|strong|leader)/i.test(shotTextForInference)
                ? 'confident'
                : 'neutral';

  const inferredHandGesture: BlueprintHandGesture =
    /(नमस्ते|प्रणाम|स्वागत|धन्यवाद|प्रार्थना|आरती|namaste|pranam|welcome|thank|prayer|bless)/i.test(
      shotTextForInference,
    ) || action === 'meditating'
      ? 'namaste'
      : /(लाइक|सब्सक्राइब|बढ़िया|शाबाश|thumbs|great|like|subscribe|best|awesome)/i.test(shotTextForInference) ||
          action === 'celebrating'
        ? 'thumbs_up'
        : /(सोच|क्यों|कैसे|क्या\s*आपने|think|wonder|why|question|\?)/i.test(shotTextForInference) ||
            action === 'thinking'
          ? 'thinking_chin'
          : action === 'pointing'
            ? 'pointing'
            : props.length > 0 && action !== 'walking' && action !== 'driving'
              ? 'holding_prop'
              : action === 'explaining' || action === 'speaking'
                ? 'explaining'
                : 'none';

  const mapFacialToLegacyExpression = (
    fe: BlueprintFacialExpression,
  ): BlueprintCharacterExpression | undefined => {
    switch (fe) {
      case 'shocked':
        return 'surprised';
      case 'focused':
        return 'serious';
      case 'neutral':
        return 'neutral';
      case 'laughing':
      case 'happy':
        return 'happy';
      case 'confident':
        return 'confident';
      case 'angry':
      case 'sad':
        // BlueprintCharacterExpression has no angry/sad; omit legacy field so facialExpression wins cleanly without CHAR_EXPRESSION_CONFLICT.
        return undefined;
      default:
        return 'calm';
    }
  };
  characters.forEach((ch, cIdx) => {
    if (cIdx === 0) {
      ch.facialExpression = inferredFacialExpression;
      const legacyExpr = mapFacialToLegacyExpression(inferredFacialExpression);
      if (legacyExpr) {
        ch.expression = legacyExpr;
      } else {
        delete ch.expression;
      }
      ch.handGesture = inferredHandGesture;
    } else {
      ch.facialExpression = 'neutral';
      ch.expression = 'neutral';
      ch.handGesture = 'none';
    }
  });

  // 4c. Script-driven Cinematography, Lighting Mood, Ambient Effect & Transition
  const cueCameraPreset = inferCameraPresetFromScriptCue(shotTextForInference);
  const explicitExistingAngle = normalizeCameraAngleAlias(scene.customAnim?.blueprintShot?.cameraAngle);
  const inferredCameraAngle: BlueprintCameraAngle =
    explicitExistingAngle ||
    cueCameraPreset?.cameraAngle ||
    (inferredFacialExpression === 'shocked' || inferredFacialExpression === 'angry' || inferredFacialExpression === 'sad'
      ? 'close_up'
      : characters.length >= 2 && sceneType === 'cartoon_story'
        ? index % 2 === 1
          ? 'over_shoulder'
          : 'wide'
        : /(जीत|महान|शक्ति|शिखर|सफलता|hero|victory|triumph|rise|peak|empire)/i.test(shotTextForInference)
          ? 'low_angle'
          : index === 0 || background === 'nature_hills' || background === 'sunrise_peak' || background === 'custom'
            ? 'wide'
            : 'medium');

  const inferredFocusTarget: BlueprintFocusTarget =
    sceneType === 'vedic_frame'
      ? 'prop'
      : characters[0]?.position || 'center';

  const inferredLightingMood: BlueprintLightingMood =
    background === 'temple' || /(मंदिर|आरती|दिव्य|मंत्र|पूजा|भगवान|divine|sacred|spiritual|blessing)/i.test(shotTextForInference)
      ? 'divine_glow'
      : background === 'sunrise_peak' || /(सुबह|सूर्योदय|शाम|सूर्यास्त|सूर्य|sunrise|sunset|morning|evening|golden)/i.test(shotTextForInference)
        ? 'golden_hour'
        : background === 'cosmos' || /(रात|अंधेरा|रहस्य|सपना|night|dark|mystery|midnight|shadow|eclipse)/i.test(shotTextForInference)
          ? 'dramatic_night'
          : background === 'tech_lab' || background === 'abstract_glow' || /(साइबर|गेम|पार्लर|मॉल|neon|cyber|arcade|gaming|futuristic)/i.test(shotTextForInference)
            ? 'neon'
            : background === 'nature_garden' || background === 'nature_hills' || background === 'classroom' || /(दिन|धूप|मैदान|पार्क|स्कूल|daylight|sunny|park|playground|school)/i.test(shotTextForInference)
              ? 'daylight'
              : 'auto';

  const inferredAmbientEffect: BlueprintAmbientEffect =
    /(बिजली|कड़क|lightning|thunderstorm)/i.test(shotTextForInference)
      ? 'lightning'
      : /(बारिश|बरसात|तूफान|बादल|rain|monsoon|storm)/i.test(shotTextForInference)
        ? 'rain'
        : /(बर्फ|सर्दी|हिम|snow|winter|blizzard)/i.test(shotTextForInference)
          ? 'snow'
          : /(जुगनू|firefl|glowworm)/i.test(shotTextForInference)
            ? 'fireflies'
            : /(पुष्प\s*वर्षा|फूलों\s*की\s*बारिश|flower\s*shower|marigold)/i.test(shotTextForInference)
              ? 'flower_shower'
              : /(जश्न|बधाई|पार्टी|confetti|celebrat|victory)/i.test(shotTextForInference)
                ? 'confetti'
                : /(दिव्य|वरदान|प्रकट|आशीर्वाद|divine\s*aura|sacred\s*rays|blessing)/i.test(shotTextForInference)
                  ? 'divine_aura'
                  : /(कोहरा|धुंध|mist|foggy)/i.test(shotTextForInference)
                    ? 'mist'
                    : /(आग|ऊर्जा|चिंगारी|जुनून|जिम|fire|spark|energy|power|gym|electric)/i.test(shotTextForInference)
                      ? 'sparks'
                      : /(फूल|पुष्प|बगीचा|आरती|स्वागत|petal|flower|blossom|garden|temple)/i.test(shotTextForInference)
                        ? 'petals'
                        : /(दौड़|तेज़|रफ्तार|भागा|अचानक|run|fast|race|speed|sprint|rush|action)/i.test(shotTextForInference)
                          ? 'speed_lines'
                          : /(सुबह|सूर्य|धूप|किरण|sunrise|morning|sunlight|dawn|dust)/i.test(shotTextForInference)
                            ? 'sun_dust'
                            : 'none';

  // Default to crisp zero-ghosting hard cuts (`cut`) so characters & props appear cleanly at t=0 without lingering previous-shot fades!
  const inferredTransition: BlueprintTransitionType =
    inferredAmbientEffect === 'speed_lines' || inferredFacialExpression === 'shocked'
      ? 'flash_impact'
      : 'cut';

  // 5. Only attach structured `items` when explicit complete multi-item bullets exist (NEVER slice a single sentence!)
  const items =
    sceneType === 'checklist'
      ? (explicitDirectiveItems.length >= 2 ? explicitDirectiveItems : explicitMultilineBullets).slice(
          0,
          4,
        )
      : undefined;

  const leftText =
    sceneType === 'comparison_card' && explicitContrastMatch
      ? explicitContrastMatch[1].trim()
      : undefined;
  const rightText =
    sceneType === 'comparison_card' && explicitContrastMatch
      ? explicitContrastMatch[3].trim()
      : undefined;

  const cameraCycle: V3CameraMove[] = ['zoom_in', 'pan_right', 'zoom_out', 'pan_left', 'beat_pulse'];
  const cameraMove: V3CameraMove =
    cueCameraPreset?.cameraMove === 'orbit360'
      ? ('orbit360' as V3CameraMove)
      : scene.camera_move && VALID_CAMERA_MOVES.includes(scene.camera_move)
        ? scene.camera_move
        : cameraCycle[index % cameraCycle.length];

  const resolvedSpeaker: 'male' | 'female' | undefined =
    scene.speaker ||
    (characters.every((c) => c.role === 'sage' || c.appearance?.gender === 'male')
      ? 'male'
      : characters.every((c) => c.appearance?.gender === 'female')
        ? 'female'
        : undefined);
  const activeSpeakerChar =
    characters.find((c) => c.action === 'speaking' || c.action === 'explaining') || characters[0];
  const resolvedSpeakerCharacterId =
    scene.speakerCharacterId || activeSpeakerChar?.characterId || undefined;

  const inferredIsNarrator =
    scene.customAnim?.blueprintShot?.isNarrator === true ||
    scene.speakerCharacterId === 'narrator' ||
    (/^(एक\s*दिन|एक\s*सुबह|एक\s*शाम|तभी|अचानक\s+उसने|अगले\s*दिन|one\s+day|meanwhile|suddenly\s+(he|she))/i.test(
      (scene.narration || '').trim(),
    ) &&
      characters.every((c) => c.action !== 'speaking' && c.action !== 'explaining'));

  return {
    ...base,
    sceneType,
    background,
    ...(customScenePrompt ? { customScenePrompt } : {}),
    characters,
    props,
    cameraMove,
    cameraAngle: inferredCameraAngle,
    ...(typeof cueCameraPreset?.pitchDeg === 'number' ? { pitchDeg: cueCameraPreset.pitchDeg } : {}),
    ...(typeof cueCameraPreset?.rollDeg === 'number' ? { rollDeg: cueCameraPreset.rollDeg } : {}),
    ...(typeof cueCameraPreset?.fromOrbitDeg === 'number'
      ? { fromOrbitDeg: cueCameraPreset.fromOrbitDeg }
      : {}),
    ...(typeof cueCameraPreset?.toOrbitDeg === 'number'
      ? { toOrbitDeg: cueCameraPreset.toOrbitDeg }
      : {}),
    focusTarget: inferredFocusTarget,
    lightingMood: inferredLightingMood,
    ambientEffect: inferredAmbientEffect,
    transition: inferredTransition,
    captionText: scene.caption || scene.narration,
    title: scene.title || scene.kicker || `Shot ${index + 1}`,
    ...(scene.customAnim?.blueprintShot?.badge ? { badge: scene.customAnim.blueprintShot.badge } : {}),
    ...(resolvedSpeaker ? { speaker: resolvedSpeaker } : {}),
    ...(inferredIsNarrator
      ? { isNarrator: true, speakerCharacterId: 'narrator' }
      : resolvedSpeakerCharacterId
        ? { speakerCharacterId: resolvedSpeakerCharacterId }
        : {}),
    ...(items && items.length > 0 ? { items } : {}),
    ...(sceneType === 'comparison_card' && leftText ? { leftLabel: 'Myth / Before', leftText } : {}),
    ...(sceneType === 'comparison_card' && rightText ? { rightLabel: 'Truth / After', rightText } : {}),
    houses:
      scene.houses && scene.houses.length > 0
        ? scene.houses
        : undefined,
  };
}

/**
 * Enriches an entire storyboard with unified Master Blueprint 2D `blueprintShot` specs
 * on every shot that doesn't already carry one (and doesn't have custom uploaded photo/video).
 * Safe to call after Auto AI Movie, Topic-to-Storyboard, Pro Quick Build, or Chat generation.
 */
export function enrichStoryboardWithMasterBlueprint(params: {
  storyboard: NormalizedStoryboardDoc;
  visualPreset?: VisualPresetId;
  style?: CinemaVisualStylePreset | null;
  topicHint?: string;
  forceOverwrite?: boolean;
  preferredCharacters?: BlueprintCharacterSpec[];
}): NormalizedStoryboardDoc {
  const {
    storyboard,
    visualPreset,
    style,
    topicHint,
    forceOverwrite = false,
    preferredCharacters,
  } = params;
  const scenes = storyboard.scenes || [];
  if (scenes.length === 0) return storyboard;

  const effectivePreferredChars =
    preferredCharacters && preferredCharacters.length > 0
      ? preferredCharacters
      : style?.lockedCharacters && style.lockedCharacters.length > 0
        ? style.lockedCharacters
        : undefined;

  const nextScenes: StoryboardSceneItem[] = scenes.map((sc, idx) => {
    // Respect existing uploaded photo/video media or already-populated blueprintShot unless forced
    if (!forceOverwrite && (sc.videoUrl || sc.imageUrl || sc.customAnim?.blueprintShot)) {
      return sc;
    }
    const blueprintShot = inferBlueprintShotForScene({
      scene: sc,
      index: idx,
      totalScenes: scenes.length,
      visualPreset,
      style,
      topicHint: topicHint || storyboard.title,
      preferredCharacters: effectivePreferredChars,
    });
    return {
      ...sc,
      camera_move: toValidV3CameraMove(blueprintShot.cameraMove, sc.camera_move),
      customAnim: {
        ...(sc.customAnim || {}),
        blueprintShot,
        summaryLabel: `Blueprint 2D · ${blueprintShot.sceneType || 'cartoon_story'}`,
      },
    };
  });

  return {
    ...storyboard,
    scenes: nextScenes,
  };
}

function parseTimeTokenToSec(raw: string): number | null {
  const clean = raw.trim().toLowerCase();
  const mmss = clean.match(/^(\d{1,2})\s*:\s*(\d{1,2}(?:\.\d+)?)$/);
  if (mmss) {
    return parseInt(mmss[1], 10) * 60 + parseFloat(mmss[2]);
  }
  const secOnly = clean.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds|सेकंड|सेकेंड)?$/);
  if (secOnly) {
    return parseFloat(secOnly[1]);
  }
  return null;
}

/**
 * Resolves which shot index(es) a natural-language Hindi/Hinglish/English instruction targets.
 * Supports:
 * - Explicit shot numbers: "change only Shot 2", "shot #3", "shots 2 and 4", "शॉट 2", "scene 3"
 * - Explicit timestamp ranges: "0:05 to 0:10", "from 0:05-0:10", "5s to 10s", "5 से 10 सेकंड", "at 0:08"
 * - Relative windows: "middle 5 seconds", "first 5 seconds", "last 5 seconds", "first shot", "last shot", "middle shot"
 * - Global-only or all-shots detection.
 */
export function parseTargetShotOrTimestampRange(
  instruction: string,
  scenes: StoryboardSceneItem[],
  activeShotIndex?: number,
): TargetShotResolution {
  const timeline = computeShotTimeline(scenes);
  const totalDurationSec = timeline.length > 0 ? timeline[timeline.length - 1].endSec : 0;
  const count = scenes.length;
  if (count === 0) {
    return { mode: 'global_only', shotIndices: [], totalDurationSec: 0 };
  }

  const lower = instruction.toLowerCase();

  // 0. Explicit "current scene / this shot / yeh scene" targeting using live preview shot index
  if (
    typeof activeShotIndex === 'number' &&
    activeShotIndex >= 0 &&
    activeShotIndex < count &&
    /(?:\b(?:this|current|active|selected)\s*(?:shot|scene|frame)\b|\b(?:yeh|ye|is|iss)\s*(?:shot|scene)\b|इस\s*(?:शॉट|सीन)|अभी\s*का\s*(?:शॉट|सीन)|मौजूदा\s*(?:शॉट|सीन))/i.test(
      instruction,
    )
  ) {
    return {
      mode: 'surgical_shots',
      shotIndices: [activeShotIndex],
      matchedRangeLabel: `Current Scene #${activeShotIndex + 1}`,
      totalDurationSec,
    };
  }

  const matchWindowToShots = (startSec: number, endSec: number): number[] => {
    const s = Math.max(0, Math.min(startSec, totalDurationSec));
    const e = Math.max(s, Math.min(endSec, totalDurationSec));
    if (e - s < 0.05) {
      const hit = timeline.find((t) => s >= t.startSec && s < t.endSec);
      if (hit) return [hit.index];
      return [Math.min(count - 1, Math.max(0, s >= totalDurationSec ? count - 1 : 0))];
    }
    const overlapping = timeline
      .filter((t) => {
        const overlap = Math.min(t.endSec, e) - Math.max(t.startSec, s);
        return overlap >= 0.35 || overlap >= t.durationSec * 0.3;
      })
      .map((t) => t.index);
    if (overlapping.length > 0) return overlapping;
    const mid = (s + e) / 2;
    const midHit = timeline.find((t) => mid >= t.startSec && mid <= t.endSec);
    return [midHit ? midHit.index : Math.floor(count / 2)];
  };

  // 1. Explicit "all shots" override
  if (
    /(?:\ball\s*(?:shots?|scenes?)\b|\bevery\s*(?:shot|scene)\b|\bsabhi\s*shots?\b|\bhar\s*shot\b|सभी\s*शॉट|हर\s*शॉट|पूरे\s*वीडियो\s*के\s*शॉट)/i.test(
      instruction,
    )
  ) {
    return {
      mode: 'all_shots',
      shotIndices: scenes.map((_, i) => i),
      matchedRangeLabel: `All ${count} shots`,
      totalDurationSec,
    };
  }

  // 2. Explicit timestamp RANGE: "0:05 to 0:10", "0:05 - 0:10", "from 5s to 10s", "5 से 10 सेकंड"
  const mmssRange = instruction.match(
    /(\d{1,2}\s*:\s*\d{2}(?:\.\d+)?)\s*(?:to|till|until|and|-|–|—|से)\s*(\d{1,2}\s*:\s*\d{2}(?:\.\d+)?)/i,
  );
  if (mmssRange) {
    const t1 = parseTimeTokenToSec(mmssRange[1]);
    const t2 = parseTimeTokenToSec(mmssRange[2]);
    if (t1 !== null && t2 !== null) {
      const start = Math.min(t1, t2);
      const end = Math.max(t1, t2);
      const matched = matchWindowToShots(start, end);
      return {
        mode: 'surgical_shots',
        shotIndices: matched,
        matchedRangeLabel: `${formatTimeMMSS(start)}–${formatTimeMMSS(end)}`,
        totalDurationSec,
      };
    }
  }

  const secRange = instruction.match(
    /(?:from|between)?\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds|सेकंड|सेकेंड)?\s*(?:to|till|until|and|-|–|—|से)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds|सेकंड|सेकेंड)\b/i,
  );
  if (secRange) {
    const start = Math.min(parseFloat(secRange[1]), parseFloat(secRange[2]));
    const end = Math.max(parseFloat(secRange[1]), parseFloat(secRange[2]));
    const matched = matchWindowToShots(start, end);
    return {
      mode: 'surgical_shots',
      shotIndices: matched,
      matchedRangeLabel: `${formatTimeMMSS(start)}–${formatTimeMMSS(end)}`,
      totalDurationSec,
    };
  }

  // 3. Relative duration window: "middle 5 seconds", "first 5 seconds", "last 5 seconds"
  const relWindow = instruction.match(
    /\b(middle|mid|first|opening|start|last|final|ending|बीच\s*के|शुरुआती|आखिरी)\s+(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds|सेकंड|सेकेंड)\b/i,
  );
  if (relWindow) {
    const anchor = relWindow[1].toLowerCase();
    const span = Math.max(1, parseFloat(relWindow[2]));
    let start = 0;
    let end = span;
    if (/middle|mid|बीच/.test(anchor)) {
      const mid = totalDurationSec / 2;
      start = Math.max(0, mid - span / 2);
      end = Math.min(totalDurationSec, mid + span / 2);
    } else if (/last|final|ending|आखिरी/.test(anchor)) {
      start = Math.max(0, totalDurationSec - span);
      end = totalDurationSec;
    }
    const matched = matchWindowToShots(start, end);
    return {
      mode: 'surgical_shots',
      shotIndices: matched,
      matchedRangeLabel: `${formatTimeMMSS(start)}–${formatTimeMMSS(end)}`,
      totalDurationSec,
    };
  }

  // 4. Single point timestamp: "at 0:08", "around 0:12"
  const singleMmss = instruction.match(/(?:at|around|near|@)?\s*(\d{1,2}\s*:\s*\d{2})\b/);
  if (singleMmss) {
    const t = parseTimeTokenToSec(singleMmss[1]);
    if (t !== null) {
      const matched = matchWindowToShots(t, t);
      return {
        mode: 'surgical_shots',
        shotIndices: matched,
        matchedRangeLabel: `@ ${formatTimeMMSS(t)}`,
        totalDurationSec,
      };
    }
  }

  // 5. Explicit shot number range: "shots 2 to 4", "shots 2-3"
  const multiShotRange = instruction.match(
    /(?:shots?|scenes?|शॉट्स?|शॉट|सीन)\s*#?\s*(\d{1,2})\s*(?:to|-|–|—|से)\s*#?\s*(\d{1,2})\b/i,
  );
  if (multiShotRange) {
    const a = Math.max(1, Math.min(count, parseInt(multiShotRange[1], 10)));
    const b = Math.max(1, Math.min(count, parseInt(multiShotRange[2], 10)));
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const indices: number[] = [];
    for (let i = lo - 1; i <= hi - 1; i++) indices.push(i);
    return {
      mode: 'surgical_shots',
      shotIndices: indices,
      matchedRangeLabel: `Shots #${lo}–#${hi}`,
      totalDurationSec,
    };
  }

  // Multiple listed shots: "shot 2 and shot 4" or "only shot 2"
  const listedShotMatches = Array.from(
    instruction.matchAll(/(?:shot|scene|शॉट|सीन)\s*#?\s*(\d{1,2})\b/gi),
  );
  if (listedShotMatches.length > 0) {
    const indices = Array.from(
      new Set(
        listedShotMatches
          .map((m) => parseInt(m[1], 10) - 1)
          .filter((i) => i >= 0 && i < count),
      ),
    ).sort((a, b) => a - b);
    if (indices.length > 0) {
      return {
        mode: 'surgical_shots',
        shotIndices: indices,
        matchedRangeLabel:
          indices.length === 1
            ? `Shot #${indices[0] + 1}`
            : `Shots ${indices.map((i) => `#${i + 1}`).join(', ')}`,
        totalDurationSec,
      };
    }
  }

  const commaShots = instruction.match(
    /(?:shots|scenes)\s*#?\s*(\d{1,2})(?:\s*(?:,|and|&)\s*#?(\d{1,2}))+/i,
  );
  if (commaShots) {
    const nums = (commaShots[0].match(/\d{1,2}/g) || [])
      .map((n) => parseInt(n, 10) - 1)
      .filter((i) => i >= 0 && i < count);
    const unique = Array.from(new Set(nums)).sort((a, b) => a - b);
    if (unique.length > 0) {
      return {
        mode: 'surgical_shots',
        shotIndices: unique,
        matchedRangeLabel: `Shots ${unique.map((i) => `#${i + 1}`).join(', ')}`,
        totalDurationSec,
      };
    }
  }

  // 6. Ordinal shot references (English + Hindi + Hinglish)
  if (/(?:\bfirst\s*(?:shot|scene)?\b|\b1st\s*(?:shot|scene)\b|\bpehla\s*(?:shot|scene)\b|\bintro\b|\bopening\b|पहला\s*(?:शॉट|सीन)|शुरुआत)/i.test(lower)) {
    return { mode: 'surgical_shots', shotIndices: [0], matchedRangeLabel: 'Shot #1', totalDurationSec };
  }
  if (/(?:\bsecond\s*(?:shot|scene)\b|\b2nd\s*(?:shot|scene)\b|\bdusra\s*(?:shot|scene)\b|\bdoosra\s*(?:shot|scene)\b|दूसरा\s*(?:शॉट|सीन))/i.test(lower) && count >= 2) {
    return { mode: 'surgical_shots', shotIndices: [1], matchedRangeLabel: 'Shot #2', totalDurationSec };
  }
  if (/(?:\bthird\s*(?:shot|scene)\b|\b3rd\s*(?:shot|scene)\b|\bteesra\s*(?:shot|scene)\b|\btisra\s*(?:shot|scene)\b|तीसरा\s*(?:शॉट|सीन))/i.test(lower) && count >= 3) {
    return { mode: 'surgical_shots', shotIndices: [2], matchedRangeLabel: 'Shot #3', totalDurationSec };
  }
  if (/(?:\bfourth\s*(?:shot|scene)\b|\b4th\s*(?:shot|scene)\b|\bchautha\s*(?:shot|scene)\b|चौथा\s*(?:शॉट|सीन))/i.test(lower) && count >= 4) {
    return { mode: 'surgical_shots', shotIndices: [3], matchedRangeLabel: 'Shot #4', totalDurationSec };
  }
  if (/(?:\blast\s*(?:shot|scene)?\b|\bfinal\s*(?:shot|scene)\b|\bakhiri\s*(?:shot|scene)\b|\boutro\b|\bcta\b|आखिरी\s*(?:शॉट|सीन)|अंतिम\s*(?:शॉट|सीन))/i.test(lower)) {
    return {
      mode: 'surgical_shots',
      shotIndices: [count - 1],
      matchedRangeLabel: `Shot #${count}`,
      totalDurationSec,
    };
  }
  if (/(?:\bmiddle\s*(?:shot|scene)?\b|\bmid\s*(?:shot|scene)\b|बीच\s*का\s*शॉट)/i.test(lower)) {
    const midIdx = Math.floor(count / 2);
    return {
      mode: 'surgical_shots',
      shotIndices: [midIdx],
      matchedRangeLabel: `Shot #${midIdx + 1}`,
      totalDurationSec,
    };
  }

  // 7. Pure global style/format/audio/lighting/caption edit
  const mentionsGlobalSetting =
    /(?:\bglobal\b|\boverall\b|\btheme\b|\bpalette\b|\baccent\s*color\b|\baspect\s*ratio\b|\b9:16\b|\b16:9\b|\b4:5\b|\b1:1\b|\b720p\b|\b1080p\b|\b30\s*fps\b|\b60\s*fps\b|\bvoice\b|\bswara\b|\bmadhur\b|\bdialogue\b|\bbgm\b|\bmusic\b|\bcaption\s*style\b|\bpill\s*style\b|\bglow\s*intensity\b)/i.test(
      lower,
    );
  const mentionsShotVisualEntity =
    /(?:stickman|cartoon|illustrated|character|sage|student|founder|educator|seeker|narrator|pose|expression|action|walking|pointing|thinking|speaking|explaining|waving|meditating|celebrating|temple|study\s*room|cosmos|classroom|office|hills|sunrise|prop|scroll|book|chart|kundali|diya|lotus|coin|lightbulb|trophy|clock|compass|laptop|checklist|comparison|diagram|camera\s*move|zoom_in|zoom_out|pan_left|pan_right|beat_pulse|camera\s*angle|close[\s_-]*up|wide\s*shot|low[\s_-]*angle|over[\s_-]*shoulder|golden[\s_-]*hour|dramatic[\s_-]*night|divine[\s_-]*glow|neon|daylight|rain|snow|sparks|petals|speed[\s_-]*lines|sun[\s_-]*dust|namaste|thumbs[\s_-]*up|angry|sad|shocked|transition|flash[\s_-]*impact|slide[\s_-]*left|smooth[\s_-]*fade)/i.test(
      lower,
    );

  if (mentionsGlobalSetting && !mentionsShotVisualEntity) {
    return {
      mode: 'global_only',
      shotIndices: [],
      matchedRangeLabel: 'Global Master Blueprint',
      totalDurationSec,
    };
  }

  return {
    mode: 'all_shots',
    shotIndices: scenes.map((_, i) => i),
    matchedRangeLabel: `All ${count} shots`,
    totalDurationSec,
  };
}

/**
 * Builds an ultra-compact 1-line-per-shot `Shot Summary Map` used for Zero-Waste Semantic
 * and Visual Shot Patching so AI resolves the exact target shot without ever paying tokens
 * to ingest the entire storyboard JSON.
 */
export function buildShotSummaryMap(scenes: StoryboardSceneItem[]): string {
  const timeline = computeShotTimeline(scenes);
  return scenes
    .map((sc, idx) => {
      const tm = timeline[idx];
      const bp = sc.customAnim?.blueprintShot;
      const bg = bp?.background === 'custom' && bp.customScenePrompt
        ? `custom(${bp.customScenePrompt.slice(0, 22)})`
        : bp?.background || sc.scene_type || 'studio';
      const chars = (bp?.characters || [])
        .map((c) => `${c.characterId || c.name || c.role || 'char'}${c.characterPreset ? `:${c.characterPreset}` : ''}`)
        .join(',');
      const props = (bp?.props || [])
        .map((p) => `${p.propId || p.type}${p.highlights && p.highlights.length > 0 ? `[${p.highlights.join(',')}]` : ''}`)
        .join(',');
      const snippet = (sc.caption || sc.narration || sc.title || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 56);
      return `[#${idx + 1} ${formatTimeMMSS(tm.startSec)}-${formatTimeMMSS(tm.endSec)}] bg:${bg} | chars:${chars || 'none'} | props:${props || 'none'} | "${snippet}"`;
    })
    .join('\n');
}

/**
 * Compact reusable `assets` manifest sent alongside a single target shot JSON so AI preserves
 * recurring character DNA, custom library IDs, and brand palette with near-zero token overhead.
 */
export function extractBlueprintAssetsManifest(params: {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  activeStyle?: CinemaVisualStylePreset | null;
}): Record<string, unknown> {
  const primaryChars = extractPrimaryBlueprintCharacters(params.storyboard.scenes);
  const libraryChars = summarizeCustomCharacterLibraryForPrompt();
  const recurringProps = new Set<string>();
  for (const sc of params.storyboard.scenes || []) {
    for (const p of sc.customAnim?.blueprintShot?.props || []) {
      recurringProps.add(p.propId ? `${p.propId}:${p.type}` : p.type);
    }
  }
  return {
    brand: params.brand.brandName,
    visualPreset: params.brand.visualPreset,
    palette: {
      primaryBg: params.activeStyle?.primaryBg || '#0f172a',
      secondaryBg: params.activeStyle?.secondaryBg || '#1e1b4b',
      accentGlow: params.activeStyle?.accentGlow || '#f59e0b',
    },
    recurringCharacters: primaryChars.map((c) => ({
      characterId: c.characterId || c.id,
      characterPreset: c.characterPreset,
      name: c.name,
      style: c.style,
      role: c.role,
      scale: c.scale,
      voiceProfile: c.voiceProfile,
    })),
    recurringProps: Array.from(recurringProps).slice(0, 8),
    customLibraryIds: libraryChars.map((c) => ({
      characterId: c.characterId,
      name: c.name,
      defaultScale: c.defaultScale,
      poses: c.poses,
    })),
  };
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function deepMergePlainObjects<T extends Record<string, unknown>>(
  base: T,
  patch: Record<string, unknown>,
): T {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (isPlainRecord(v) && isPlainRecord(out[k])) {
      out[k] = deepMergePlainObjects(out[k] as Record<string, unknown>, v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

/**
 * Deep-merges a validated single-shot delta patch into an existing `BlueprintShotSpec`
 * without wiping untouched character appearances, props, customOverride keys, or layers.
 */
export function deepMergeShotDelta(
  baseShot: BlueprintShotSpec,
  deltaPatch: Partial<BlueprintShotSpec>,
): BlueprintShotSpec {
  const merged: BlueprintShotSpec = {
    ...baseShot,
    ...deltaPatch,
  };

  const stripUndefinedKeys = <T extends Record<string, unknown>>(obj: T): Partial<T> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) out[k] = v;
    }
    return out as Partial<T>;
  };

  if (Array.isArray(deltaPatch.characters)) {
    if (deltaPatch.characters.length === 0) {
      merged.characters = [];
    } else {
      const baseChars = baseShot.characters || [];
      merged.characters = deltaPatch.characters.map((rawPatchChar, idx) => {
        const patchChar = stripUndefinedKeys(rawPatchChar as unknown as Record<string, unknown>) as Partial<BlueprintCharacterSpec>;
        const patchNameLower = typeof patchChar.name === 'string' ? patchChar.name.trim().toLowerCase() : '';
        const exactMatch = baseChars.find(
          (b) =>
            (patchChar.characterId && b.characterId && b.characterId === patchChar.characterId) ||
            (patchChar.id && b.id && b.id === patchChar.id) ||
            (patchChar.assetRef && b.assetRef && b.assetRef === patchChar.assetRef) ||
            (patchNameLower && b.name && b.name.trim().toLowerCase() === patchNameLower),
        );
        // Strict character isolation: fall back to positional match only when identity did not clearly change
        let match = exactMatch;
        if (!match && !patchChar.characterId && !patchChar.id && baseChars[idx]) {
          const candidate = baseChars[idx];
          const sameName =
            !patchNameLower ||
            !candidate.name ||
            patchNameLower === candidate.name.trim().toLowerCase();
          const samePreset =
            !patchChar.characterPreset ||
            !candidate.characterPreset ||
            patchChar.characterPreset === candidate.characterPreset;
          const isBrandNewCustom = patchChar.style === 'custom' && candidate.style !== 'custom';
          if (sameName && samePreset && !isBrandNewCustom) {
            match = candidate;
          }
        }
        if (!match) return { ...rawPatchChar };
        return {
          ...match,
          ...patchChar,
          // Preserve untouched customShapes when a partial patch only changes action/position/expression/scale
          ...(match.customShapes && !patchChar.customShapes ? { customShapes: match.customShapes } : {}),
          ...(match.appearance || patchChar.appearance
            ? {
                appearance: {
                  ...(match.appearance || {}),
                  ...(patchChar.appearance ? stripUndefinedKeys(patchChar.appearance as unknown as Record<string, unknown>) : {}),
                },
              }
            : {}),
        } as BlueprintCharacterSpec;
      });
    }
  } else {
    merged.characters = baseShot.characters ? baseShot.characters.map((c) => ({ ...c })) : [];
  }

  if (Array.isArray(deltaPatch.props)) {
    if (deltaPatch.props.length === 0) {
      merged.props = [];
    } else {
      const baseProps = baseShot.props || [];
      merged.props = deltaPatch.props.map((rawPatchProp, idx) => {
        const patchProp = stripUndefinedKeys(rawPatchProp as unknown as Record<string, unknown>) as Partial<BlueprintPropSpec>;
        const match =
          baseProps.find(
            (b) =>
              (patchProp.propId && b.propId && b.propId === patchProp.propId) ||
              (patchProp.assetRef && b.assetRef && b.assetRef === patchProp.assetRef) ||
              (b.type === patchProp.type && (!patchProp.assetRef || b.assetRef === patchProp.assetRef)),
          ) || baseProps[idx];
        if (!match || (patchProp.type && match.type !== patchProp.type)) return { ...rawPatchProp };
        return {
          ...match,
          ...patchProp,
          ...(match.customShapes && !patchProp.customShapes ? { customShapes: match.customShapes } : {}),
        } as BlueprintPropSpec;
      });
    }
  } else {
    merged.props = baseShot.props ? baseShot.props.map((p) => ({ ...p })) : [];
  }

  if (Array.isArray(deltaPatch.backgroundShapes) && deltaPatch.backgroundShapes.length === 0) {
    merged.backgroundShapes = [];
  }

  if (deltaPatch.customOverride && isPlainRecord(deltaPatch.customOverride)) {
    merged.customOverride = deepMergePlainObjects(
      (baseShot.customOverride || {}) as Record<string, unknown>,
      deltaPatch.customOverride as Record<string, unknown>,
    ) as BlueprintShotCustomOverride;
  }

  if (Array.isArray(deltaPatch.layers)) {
    if (deltaPatch.layers.length === 0) {
      merged.layers = [];
    } else {
      const baseLayers = baseShot.layers || [];
      const byId = new Map<string, BlueprintCustomLayerSpec>();
      for (const l of baseLayers) {
        if (l.id) byId.set(l.id, l);
      }
      merged.layers = deltaPatch.layers.map((layerPatch) => {
        const prev = layerPatch.id ? byId.get(layerPatch.id) : undefined;
        if (!prev) return layerPatch;
        return deepMergePlainObjects(
          prev as unknown as Record<string, unknown>,
          layerPatch as unknown as Record<string, unknown>,
        ) as unknown as BlueprintCustomLayerSpec;
      });
    }
  }

  return merged;
}

/**
 * Schema validator passed to `generateStructuredJsonWithAiFallback` so malformed AI shot patches
 * trigger up to 2 automatic repair retries before rotating to the next healthy pool key.
 */
export function validateShotDeltaResponse(
  parsed: Record<string, unknown>,
): { ok: boolean; error?: string } {
  const hasShotPatch = isPlainRecord(parsed.shotPatch);
  const hasShotPatches = Array.isArray(parsed.shotPatches) && parsed.shotPatches.length > 0;
  const hasAssetLibraryPatch =
    isPlainRecord(parsed.assetLibraryPatch) || isPlainRecord(parsed.assetLibrary);
  const hasFullBlueprint =
    isPlainRecord(parsed.fullBlueprint) &&
    Array.isArray((parsed.fullBlueprint as Record<string, unknown>).shots);
  const hasTopLevelShots = Array.isArray(parsed.shots) && parsed.shots.length > 0;
  const hasAddShots = Array.isArray(parsed.addShots) && parsed.addShots.length > 0;
  const hasRemoveShotIndices =
    Array.isArray(parsed.removeShotIndices) && parsed.removeShotIndices.length > 0;
  const hasGlobalPatch = isPlainRecord(parsed.globalPatch);

  if (
    !hasShotPatch &&
    !hasShotPatches &&
    !hasAssetLibraryPatch &&
    !hasFullBlueprint &&
    !hasTopLevelShots &&
    !hasAddShots &&
    !hasRemoveShotIndices &&
    !hasGlobalPatch
  ) {
    return {
      ok: false,
      error:
        'Response must contain at least one of: "shotPatch", "shotPatches", "assetLibraryPatch", "fullBlueprint", "shots", "addShots", "removeShotIndices", or "globalPatch".',
    };
  }
  if (hasShotPatch) {
    const sp = parsed.shotPatch as Record<string, unknown>;
    if (sp.characters !== undefined && !Array.isArray(sp.characters)) {
      return { ok: false, error: '"shotPatch.characters" must be an array.' };
    }
    if (sp.props !== undefined && !Array.isArray(sp.props)) {
      return { ok: false, error: '"shotPatch.props" must be an array.' };
    }
    if (sp.layers !== undefined && !Array.isArray(sp.layers)) {
      return { ok: false, error: '"shotPatch.layers" must be an array.' };
    }
    if (sp.customOverride !== undefined && !isPlainRecord(sp.customOverride)) {
      return { ok: false, error: '"shotPatch.customOverride" must be an object.' };
    }
  }
  if (hasShotPatches) {
    const arr = parsed.shotPatches as unknown[];
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      if (!isPlainRecord(item)) {
        return { ok: false, error: `"shotPatches[${i}]" must be an object.` };
      }
      const idx = item.shotIndex ?? item.index;
      if (typeof idx !== 'number' || !Number.isFinite(idx)) {
        return { ok: false, error: `"shotPatches[${i}]" requires a numeric "shotIndex".` };
      }
    }
  }
  return { ok: true };
}

function sanitizeCustomLayers(raw: unknown): BlueprintCustomLayerSpec[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: BlueprintCustomLayerSpec[] = [];
  const validKinds = ['shapes', 'gradient', 'glow_orb', 'text_callout', 'image'] as const;
  const validBlendModes = ['source-over', 'screen', 'lighter', 'multiply', 'overlay'] as const;
  for (let i = 0; i < Math.min(raw.length, 16); i++) {
    const item = raw[i];
    if (!isPlainRecord(item)) continue;
    const kind = pickEnum(item.kind, validKinds);
    if (!kind) continue;
    const zDepth =
      typeof item.zDepth === 'number' && Number.isFinite(item.zDepth)
        ? Math.max(-100, Math.min(1000, Math.round(item.zDepth)))
        : 10;
    const opacity =
      typeof item.opacity === 'number' && Number.isFinite(item.opacity)
        ? Math.max(0, Math.min(1, item.opacity))
        : undefined;
    const parallaxFactor =
      typeof item.parallaxFactor === 'number' && Number.isFinite(item.parallaxFactor)
        ? Math.max(-1.5, Math.min(2.5, item.parallaxFactor))
        : undefined;
    const parallaxSpeed =
      typeof item.parallaxSpeed === 'number' && Number.isFinite(item.parallaxSpeed)
        ? Number(Math.max(-2.0, Math.min(3.0, item.parallaxSpeed)).toFixed(3))
        : undefined;
    const blendMode = pickEnum(item.blendMode, validBlendModes);
    const xVal =
      typeof item.x === 'number' && Number.isFinite(item.x)
        ? item.x
        : typeof item.xNorm === 'number' && Number.isFinite(item.xNorm)
          ? item.xNorm
          : undefined;
    const yVal =
      typeof item.y === 'number' && Number.isFinite(item.y)
        ? item.y
        : typeof item.yNorm === 'number' && Number.isFinite(item.yNorm)
          ? item.yNorm
          : undefined;
    const wVal =
      typeof item.w === 'number' && Number.isFinite(item.w)
        ? item.w
        : typeof item.widthNorm === 'number' && Number.isFinite(item.widthNorm)
          ? item.widthNorm
          : undefined;
    const hVal =
      typeof item.h === 'number' && Number.isFinite(item.h)
        ? item.h
        : typeof item.heightNorm === 'number' && Number.isFinite(item.heightNorm)
          ? item.heightNorm
          : undefined;
    const textColor =
      typeof item.textColor === 'string'
        ? item.textColor
        : typeof item.color === 'string'
          ? item.color
          : undefined;
    out.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : `layer_${i + 1}`,
      zDepth,
      kind,
      ...(opacity !== undefined ? { opacity } : {}),
      ...(parallaxFactor !== undefined ? { parallaxFactor } : {}),
      ...(parallaxSpeed !== undefined ? { parallaxSpeed } : {}),
      ...(blendMode ? { blendMode } : {}),
      ...(xVal !== undefined ? { x: xVal } : {}),
      ...(yVal !== undefined ? { y: yVal } : {}),
      ...(wVal !== undefined ? { w: wVal } : {}),
      ...(hVal !== undefined ? { h: hVal } : {}),
      ...(typeof item.scale === 'number' && Number.isFinite(item.scale) ? { scale: item.scale } : {}),
      ...(typeof item.rotation === 'number' && Number.isFinite(item.rotation) ? { rotation: item.rotation } : {}),
      ...(isPlainRecord(item.motion)
        ? { motion: item.motion as BlueprintCustomLayerSpec['motion'] }
        : typeof item.motion === 'string' && item.motion.trim()
          ? (() => {
              const mk = item.motion.trim().toLowerCase();
              if (mk === 'rotate') return { motion: { rotateSpeed: 0.65 } };
              if (mk === 'bob') return { motion: { bobAmp: 0.015, bobFreq: 2.2 } };
              if (mk === 'breathe' || mk === 'pulse') return { motion: { scaleFrom: 0.96, scaleTo: 1.04 } };
              if (mk === 'sway' || mk === 'wave') return { motion: { driftX: 0.015, bobFreq: 1.8 } };
              return {};
            })()
          : {}),
      ...(Array.isArray(item.shapes) ? { shapes: item.shapes.slice(0, 40) as BlueprintCustomLayerSpec['shapes'] } : {}),
      ...(Array.isArray(item.colors) ? { colors: item.colors.filter((c): c is string => typeof c === 'string').slice(0, 4) } : {}),
      ...(typeof item.text === 'string' && item.text.trim() ? { text: item.text.trim().slice(0, 120) } : {}),
      ...(textColor ? { textColor } : {}),
      ...(typeof item.fontSizeNorm === 'number' && Number.isFinite(item.fontSizeNorm) ? { fontSizeNorm: item.fontSizeNorm } : {}),
      ...(typeof (item.attachTo ?? item.anchorTo) === 'string' && String(item.attachTo ?? item.anchorTo).trim()
        ? { attachTo: String(item.attachTo ?? item.anchorTo).trim().slice(0, 64) }
        : {}),
      ...(typeof item.offsetX === 'number' && Number.isFinite(item.offsetX)
        ? { offsetX: Number(Math.max(-0.5, Math.min(0.5, item.offsetX)).toFixed(4)) }
        : {}),
      ...(typeof item.offsetY === 'number' && Number.isFinite(item.offsetY)
        ? { offsetY: Number(Math.max(-0.5, Math.min(0.5, item.offsetY)).toFixed(4)) }
        : {}),
      ...(typeof item.imageUrl === 'string' && item.imageUrl.trim().length <= 450_000 ? { imageUrl: item.imageUrl.trim() } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Stage 1 of Zero-Waste Semantic & Visual Shot Patching:
 * Uses ONLY the 1-line-per-shot `Shot Summary Map` (plus optional uploaded screenshot auto-routed
 * to a vision-capable key) to locate the exact target shot from a natural description without
 * sending or regenerating untouched shots.
 */
export async function resolveTargetShotViaSummaryMap(params: {
  instruction: string;
  scenes: StoryboardSceneItem[];
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  referenceImage?: StructuredJsonImageAttachment | null;
  signal?: AbortSignal;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<{
  resolution: TargetShotResolution;
  resolvedBy: 'vision_summary_map' | 'semantic_summary_map' | 'local_summary_match';
  providerLabel?: string;
} | null> {
  const { instruction, scenes, keys, preferredKeyId, referenceImage, signal, onKeyHealthUpdate } = params;
  if (scenes.length <= 1) return null;

  const lower = instruction.toLowerCase();
  const explicitlyBulk =
    /\b(all\s*shots?|every\s*shot|entire\s*video|whole\s*video|across\s*all|full\s*video|sabhi\s*shot|pure\s*video|पूरे\s*वीडियो|सभी\s*शॉट)\b/i.test(
      lower,
    );
  if (explicitlyBulk && !referenceImage) {
    return null;
  }

  const timeline = computeShotTimeline(scenes);
  const totalDurationSec = timeline[timeline.length - 1]?.endSec || 0;
  const summaryMap = buildShotSummaryMap(scenes);
  const hasRemoteKeys = keys.some((k) => k.enabled && k.apiKey.trim().length > 0);

  if (hasRemoteKeys) {
    const resolverSystemPrompt = `You are OmniFlow Shot Locator. Given a 1-line-per-shot Shot Summary Map, a user edit request, and optionally a screenshot of a single frame, identify which single shot (or small list of shots) the user wants to edit.
Return ONLY valid JSON:
{
  "scope": "single_shot" | "multi_shot" | "all_shots",
  "shotNumbers": [1],
  "reason": "short 6-word match reason"
}
Rules:
1. If a screenshot is attached, match its visible background, character, prop, or caption text to the exact 1-based shotNumber in the Shot Summary Map.
2. If the user describes a specific moment ("the temple shot", "where he holds the book", "the diya scene", "the shot about money"), pick ONLY that matching 1-based shotNumber(s).
3. Only return "all_shots" if the user clearly intends a video-wide change across every shot.`;

    const resolverUserPrompt = `SHOT_SUMMARY_MAP (${scenes.length} shots total):
${summaryMap}

USER_REQUEST: ${instruction}${referenceImage ? '\n[A screenshot of the target video frame is attached — identify the exact matching shotNumber.]' : ''}`;

    try {
      const res = await generateStructuredJsonWithAiFallback({
        systemPrompt: resolverSystemPrompt,
        userPrompt: resolverUserPrompt,
        keys,
        preferredKeyId,
        requireVision: Boolean(referenceImage),
        imageAttachment: referenceImage,
        maxRetriesPerKey: 2,
        timeoutMs: 20_000,
        validateSchema: (p) => {
          if (typeof p.scope !== 'string') {
            return { ok: false, error: 'Missing "scope" field.' };
          }
          if (p.scope !== 'all_shots' && (!Array.isArray(p.shotNumbers) || p.shotNumbers.length === 0)) {
            return { ok: false, error: 'Missing "shotNumbers" array for targeted scope.' };
          }
          return { ok: true };
        },
        signal,
        onKeyHealthUpdate,
      });

      if (res && res.parsed.scope !== 'all_shots' && Array.isArray(res.parsed.shotNumbers)) {
        const indices = Array.from(
          new Set(
            res.parsed.shotNumbers
              .map((n) => Number(n) - 1)
              .filter((i) => Number.isInteger(i) && i >= 0 && i < scenes.length),
          ),
        ).sort((a, b) => a - b);

        if (indices.length > 0 && indices.length < scenes.length) {
          const reasonTag =
            typeof res.parsed.reason === 'string' && res.parsed.reason.trim()
              ? ` · ${res.parsed.reason.trim().slice(0, 32)}`
              : '';
          return {
            resolution: {
              mode: 'surgical_shots',
              shotIndices: indices,
              matchedRangeLabel:
                indices.length === 1
                  ? `Shot #${indices[0] + 1}${reasonTag}`
                  : `Shots ${indices.map((i) => `#${i + 1}`).join(', ')}${reasonTag}`,
              totalDurationSec,
            },
            resolvedBy: referenceImage ? 'vision_summary_map' : 'semantic_summary_map',
            providerLabel: `${res.providerLabel} (${res.modelUsed})`,
          };
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
  }

  // Deterministic local semantic overlap fallback against Shot Summary Map (zero network needed)
  const queryTokens = lower
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^(the|and|for|with|that|this|shot|scene|make|change|update|only|into|from|please|video)$/i.test(w));

  if (queryTokens.length > 0) {
    let bestIdx = -1;
    let bestScore = 0;
    let secondBestScore = 0;
    const summaryLines = summaryMap.toLowerCase().split('\n');
    for (let i = 0; i < summaryLines.length; i++) {
      let score = 0;
      for (const tok of queryTokens) {
        if (summaryLines[i].includes(tok)) score += 1;
      }
      if (score > bestScore) {
        secondBestScore = bestScore;
        bestScore = score;
        bestIdx = i;
      } else if (score > secondBestScore) {
        secondBestScore = score;
      }
    }
    if (bestIdx >= 0 && bestScore >= 2 && bestScore > secondBestScore) {
      return {
        resolution: {
          mode: 'surgical_shots',
          shotIndices: [bestIdx],
          matchedRangeLabel: `Shot #${bestIdx + 1} (Semantic Match)`,
          totalDurationSec,
        },
        resolvedBy: 'local_summary_match',
      };
    }
  }

  return null;
}

interface ParsedShotPatch {
  sceneType?: BlueprintSceneType;
  background?: BlueprintBackgroundId;
  customScenePrompt?: string;
  cameraMove?: V3CameraMove;
  cameraAngle?: BlueprintCameraAngle;
  cameraZoom?: number;
  pitchDeg?: number;
  rollDeg?: number;
  orbitDeg?: number;
  fromOrbitDeg?: number;
  toOrbitDeg?: number;
  focusTarget?: BlueprintFocusTarget;
  lightingMood?: BlueprintLightingMood;
  ambientEffect?: BlueprintAmbientEffect;
  transition?: BlueprintTransitionType;
  durationSec?: number;
  captionText?: string;
  narration?: string;
  title?: string;
  badge?: string;
  items?: string[];
  leftLabel?: string;
  rightLabel?: string;
  houses?: number[];
  characterPatch?: Partial<BlueprintCharacterSpec>;
  replaceProps?: BlueprintPropSpec[];
  bgTop?: string;
  bgBottom?: string;
  accent?: string;
  glowColor?: string;
}

const NAMED_COLORS: Array<{ pattern: RegExp; accent: string; bgTop: string; bgBottom: string }> = [
  { pattern: /\b(gold|golden|saffron|amber|सुनहरा|केसरिया)\b/i, accent: '#f59e0b', bgTop: '#241406', bgBottom: '#0c0703' },
  { pattern: /\b(emerald|green|mint|हरा)\b/i, accent: '#10b981', bgTop: '#06261c', bgBottom: '#03110d' },
  { pattern: /\b(crimson|red|ruby|लाल)\b/i, accent: '#ef4444', bgTop: '#2e0b0d', bgBottom: '#120405' },
  { pattern: /\b(cyan|teal|aqua|turquoise)\b/i, accent: '#06b6d4', bgTop: '#06202b', bgBottom: '#030d14' },
  { pattern: /\b(royal\s*blue|blue|navy|sapphire|नीला)\b/i, accent: '#3b82f6', bgTop: '#0b1936', bgBottom: '#050b1a' },
  { pattern: /\b(purple|violet|indigo|बैंगनी)\b/i, accent: '#a855f7', bgTop: '#1d0d36', bgBottom: '#0b0517' },
  { pattern: /\b(pink|rose|magenta|गुलाबी)\b/i, accent: '#ec4899', bgTop: '#2d0c20', bgBottom: '#13050e' },
  { pattern: /\b(orange|sunset|नारंगी)\b/i, accent: '#f97316', bgTop: '#2b1306', bgBottom: '#120803' },
  { pattern: /\b(cream|editorial|white|light|सफेद)\b/i, accent: '#d97706', bgTop: '#f5f1e6', bgBottom: '#e7dfd0' },
];

/**
 * Deterministic Hindi/Hinglish/English NLP parser that extracts Master Blueprint shot patches
 * and global style/format/audio/lighting/caption patches with zero external dependency.
 */
function parseDeterministicPatches(instruction: string): {
  shotPatch: ParsedShotPatch;
  globalPatch: MasterBlueprintGlobalPatch;
} {
  const shotPatch: ParsedShotPatch = {};
  const globalPatch: MasterBlueprintGlobalPatch = {};
  const lower = instruction.toLowerCase();

  // --- Scene Type ---
  if (/(comparison|compare|vs\b|myth\s*(?:vs|and)\s*truth|split\s*card|तुलना)/i.test(lower)) {
    shotPatch.sceneType = 'comparison_card';
  } else if (/(checklist|bullet\s*list|3\s*points|steps\s*card|सूची|चेकलिस्ट)/i.test(lower)) {
    shotPatch.sceneType = 'checklist';
  } else if (/(diagram|flowchart|flow\s*chart|nodes|डायग्राम)/i.test(lower)) {
    shotPatch.sceneType = 'diagram';
  } else if (/(vedic\s*frame|kundali\s*frame|horoscope\s*card|कुंडली\s*फ्रेम)/i.test(lower)) {
    shotPatch.sceneType = 'vedic_frame';
  } else if (/(cartoon\s*story|cartoon\s*scene|story\s*scene|2d\s*cartoon|कार्टून)/i.test(lower)) {
    shotPatch.sceneType = 'cartoon_story';
  }

  // --- Background (strictly matching BlueprintBackgroundId + dynamic custom worlds) ---
  const detCustomPlace = instruction.match(
    /(playground|stadium|shopping\s*mall|mall|gym|fitness|game\s*parlor|parlor|arcade|market|bazaar|shop|police\s*station|hospital|railway\s*station|train\s*station|courtroom|village|city\s*street|street|fantasy|palace|castle|space\s*station|cafe|restaurant|kitchen|खेल\s*का\s*मैदान|मैदान|मॉल|जिम|पार्लर|बाज़ार|दुकान|पुलिस|अस्पताल|स्टेशन|अदालत|गांव|सड़क|महल|रसोई|कैफे)/i,
  );
  if (detCustomPlace) {
    shotPatch.background = 'custom';
    shotPatch.customScenePrompt = detCustomPlace[0].trim();
  } else if (/(temple|mandir|मंदिर|sanctuary)/i.test(lower)) shotPatch.background = 'temple';
  else if (/(study\s*room|desk\s*room|library|स्टडी\s*रूम)/i.test(lower)) shotPatch.background = 'study_room';
  else if (/(cosmos|space|galaxy|universe|stars|ब्रह्मांड|अंतरिक्ष)/i.test(lower)) shotPatch.background = 'cosmos';
  else if (/(minimal\s*studio|clean\s*studio|studio\s*background|स्टूडियो)/i.test(lower)) shotPatch.background = 'minimal_studio';
  else if (/(garden|park|meadow|बगीचा|पार्क)/i.test(lower)) shotPatch.background = 'nature_garden';
  else if (/(nature|hills|forest|trees|पहाड़|प्रकृति)/i.test(lower)) shotPatch.background = 'nature_hills';
  else if (/(sunrise|peak|dawn|morning\s*sun|सुबह|ध्यान\s*बैकग्राउंड)/i.test(lower)) shotPatch.background = 'sunrise_peak';
  else if (/(classroom|chalkboard|blackboard|school|कक्षा)/i.test(lower)) shotPatch.background = 'classroom';
  else if (/(tech\s*lab|lab|cyber|coding|लैब)/i.test(lower)) shotPatch.background = 'tech_lab';
  else if (/(living\s*room|home|sofa|घर)/i.test(lower)) shotPatch.background = 'home_living';
  else if (/(modern\s*office|startup)/i.test(lower)) shotPatch.background = 'modern_office';
  else if (/(office|finance\s*desk|trading|desk|ऑफिस)/i.test(lower)) shotPatch.background = 'office';
  else if (/(abstract|glow|neon|city\s*night)/i.test(lower)) shotPatch.background = 'abstract_glow';

  // --- Character Preset / Style / Role / Scale / Pose / Expression / Action / Position ---
  const charPatch: Partial<BlueprintCharacterSpec> = {};
  if (/(vedic[\s_-]*acharya|वैदिक\s*आचार्य)/i.test(lower)) charPatch.characterPreset = 'vedic_acharya';
  else if (/(modern[\s_-]*jyotish|आधुनिक\s*ज्योतिषी)/i.test(lower)) charPatch.characterPreset = 'modern_jyotish';
  else if (/(anime[\s_-]*student|एनीमे\s*छात्र)/i.test(lower)) charPatch.characterPreset = 'anime_student';
  else if (/(anime[\s_-]*hero|anime\s*story|एनीमे\s*हीरो|एनीमे\s*कहानी)/i.test(lower)) charPatch.characterPreset = 'anime_hero';
  else if (/(curious[\s_-]*child|small\s*child|chota\s*bac?cha|छोटा\s*बच्चा|नन्हा\s*बच्चा)/i.test(lower)) charPatch.characterPreset = 'curious_child';
  else if (/(indian[\s_-]*householder|grihastha|गृहस्थ)/i.test(lower)) charPatch.characterPreset = 'indian_householder';
  else if (/(corporate[\s_-]*mentor|कॉर्पोरेट\s*मेंटर)/i.test(lower)) charPatch.characterPreset = 'corporate_mentor';
  else if (/(female[\s_-]*seeker|महिला\s*साधक)/i.test(lower)) charPatch.characterPreset = 'female_seeker';
  else if (/(young[\s_-]*entrepreneur|युवा\s*उद्यमी|startup\s*founder)/i.test(lower)) charPatch.characterPreset = 'young_entrepreneur';
  else if (/(narrator[\s_-]*host|एंकर\s*होस्ट)/i.test(lower)) charPatch.characterPreset = 'narrator_host';

  if (charPatch.characterPreset) {
    const presetMeta = CHARACTER_PRESET_SPECS[charPatch.characterPreset];
    charPatch.style = presetMeta.style;
    charPatch.role = presetMeta.role;
    if (presetMeta.scale !== undefined) charPatch.scale = presetMeta.scale;
    if (presetMeta.voiceProfile) charPatch.voiceProfile = presetMeta.voiceProfile;
  }

  if (/(stickman|stick\s*figure|स्टिकमैन)/i.test(lower)) charPatch.style = 'stickman';
  else if (/(chibi\s*explainer|chibi|kawaii|चिबी)/i.test(lower)) charPatch.style = 'chibi';
  else if (/(anime|manga|एनीमे)/i.test(lower)) charPatch.style = 'anime';
  else if (/(corporate\s*flat|flat\s*vector)/i.test(lower)) charPatch.style = 'corporate_flat';
  else if (/(sketch|doodle|whiteboard)/i.test(lower)) charPatch.style = 'sketch_doodle';
  else if (/(cartoon|कार्टून)/i.test(lower)) charPatch.style = 'cartoon';
  else if (/(illustrated|vector\s*character|illustration)/i.test(lower)) charPatch.style = 'illustrated';

  if (/(sage|pandit|guru|rishi|monk|पंडित|गुरु|ऋषि)/i.test(lower)) charPatch.role = 'sage';
  else if (/(student|learner|boy|girl|छात्र|स्टूडेंट)/i.test(lower)) charPatch.role = 'student';
  else if (/(founder|advisor|expert|ceo|business\s*man|सलाहकार)/i.test(lower)) charPatch.role = 'founder';
  else if (/(educator|teacher|mentor|शिक्षक)/i.test(lower)) charPatch.role = 'educator';
  else if (/(seeker|traveler|hero|साधक)/i.test(lower)) charPatch.role = 'seeker';
  else if (/(narrator|host|presenter|एंकर)/i.test(lower)) charPatch.role = 'narrator';

  const explicitCharScaleMatch = instruction.match(/(?:character\s*scale|scale)\s*(?:to|=|:)?\s*(\d+(?:\.\d+)?)/i);
  if (explicitCharScaleMatch) {
    const parsedScale = parseFloat(explicitCharScaleMatch[1]);
    if (Number.isFinite(parsedScale) && parsedScale >= 0.5 && parsedScale <= 1.6) {
      charPatch.scale = Number(Math.max(0.65, Math.min(1.4, parsedScale)).toFixed(2));
    }
  } else if (/(?:\bchota\b|\bchhota\b|छोटा|नन्हा|small\s*(?:kid|child|character)|little\s*(?:boy|girl|kid))/i.test(lower)) {
    charPatch.scale = 0.72;
  } else if (/(?:\bbada\b|बड़ा|लंबा|tall\s*(?:elder|sage|character|man|woman))/i.test(lower)) {
    charPatch.scale = 1.24;
  }

  if (/(back[\s_-]*view|from\s*behind|facing\s*away|turned\s*around|peeche\s*se|पीछे\s*से|पीठ\s*दिखा)/i.test(lower)) {
    charPatch.pose = 'back_view';
    charPatch.facing = 'back';
  } else if (/(meditating|meditate|ध्यान)/i.test(lower)) {
    charPatch.pose = 'meditating';
    charPatch.action = 'meditating';
    charPatch.expression = 'calm';
  } else if (/(walking|walk|चलते|चल रहा)/i.test(lower)) {
    charPatch.pose = 'side_profile';
    charPatch.action = 'walking';
  } else if (/(seated|sitting|sit|बैठ)/i.test(lower)) {
    charPatch.pose = 'seated';
  } else if (/(dynamic|action\s*pose|presenting)/i.test(lower)) {
    charPatch.pose = 'dynamic';
  } else if (/(standing|stand|खड़)/i.test(lower)) {
    charPatch.pose = 'standing';
  }
  const explicitTurnMatch = instruction.match(/(?:turn(?:Deg)?|rotate|yaw)\s*(?:to|=|:)?\s*(-?\d+(?:\.\d+)?)\s*(?:deg|°)?/i);
  if (explicitTurnMatch) {
    const parsedTurn = parseFloat(explicitTurnMatch[1]);
    if (Number.isFinite(parsedTurn)) {
      charPatch.turnDeg = Number((((parsedTurn % 360) + 360) % 360).toFixed(1));
    }
  }

  if (/(driving|drive|steer|ड्राइव)/i.test(lower)) {
    charPatch.action = 'driving';
    charPatch.pose = 'seated';
  } else if (/(swim|swimming|तैरना|तैर रहा|तैर रही)/i.test(lower)) {
    charPatch.action = 'swimming';
    charPatch.inWater = true;
  } else if (/(walk(?:ing)?\s*on\s*water|पानी\s*पर\s*चल)/i.test(lower)) {
    charPatch.walkOnWater = true;
  } else if (/(in\s*water|inside\s*(?:the\s*)?(?:river|lake|pond|ocean|water)|पानी\s*के\s*अंदर|नदी\s*में\s*खड़)/i.test(lower)) {
    charPatch.inWater = true;
  } else if (/(throwing|throw|pitch|bowl|फेंक)/i.test(lower)) {
    charPatch.action = 'throwing';
  } else if (/(working\s*laptop|typing|laptop|लैपटॉप)/i.test(lower)) {
    charPatch.action = 'working_laptop';
    charPatch.pose = 'seated';
  } else if (/(reading|read\s*book|पढ़)/i.test(lower)) {
    charPatch.action = 'reading';
  } else if (/(action\s*pose|hero\s*pose|workout|exercise)/i.test(lower)) {
    charPatch.action = 'action_pose';
  } else if (/(pointing|point\s*at|इशारा)/i.test(lower)) charPatch.action = 'pointing';
  else if (/(waving|wave|हाथ\s*हिला)/i.test(lower)) charPatch.action = 'waving';
  else if (/(thinking|think|सोच)/i.test(lower)) {
    charPatch.action = 'thinking';
    charPatch.expression = 'thinking';
  } else if (/(celebrating|celebrate|cheer|खुश|जश्न)/i.test(lower)) {
    charPatch.action = 'celebrating';
    charPatch.expression = 'happy';
  } else if (/(explaining|explain|समझा)/i.test(lower)) {
    charPatch.action = 'explaining';
    charPatch.expression = 'confident';
  } else if (/(speaking|talking|बोल)/i.test(lower)) {
    charPatch.action = 'speaking';
    charPatch.expression = 'confident';
  }

  if (/(surprised|shocked|हैरान)/i.test(lower)) {
    charPatch.expression = 'surprised';
    charPatch.facialExpression = 'shocked';
  } else if (/(angry|furious|mad|गुस्सा|क्रोध)/i.test(lower)) {
    charPatch.expression = 'serious';
    charPatch.facialExpression = 'angry';
  } else if (/(sad|crying|upset|दुख|उदास)/i.test(lower)) {
    charPatch.expression = 'neutral';
    charPatch.facialExpression = 'sad';
  } else if (/(focused|serious|intense|गंभीर|ध्यान)/i.test(lower)) {
    charPatch.expression = 'serious';
    charPatch.facialExpression = 'focused';
  } else if (/(confident|आत्मविश्वास)/i.test(lower)) {
    charPatch.expression = 'confident';
    charPatch.facialExpression = 'confident';
  } else if (/(smiling|smile|happy|joy|मुस्कुरा|प्रसन्न)/i.test(lower)) {
    charPatch.expression = 'happy';
    charPatch.facialExpression = 'happy';
  } else if (/(calm|peaceful|शांत)/i.test(lower)) {
    charPatch.expression = 'calm';
  } else if (/(neutral)/i.test(lower)) {
    charPatch.expression = 'neutral';
    charPatch.facialExpression = 'neutral';
  }

  if (/(namaste|pranam|folded\s*hands|नमस्ते|प्रणाम)/i.test(lower)) charPatch.handGesture = 'namaste';
  else if (/(thumbs[\s_-]*up|thumb\s*up|अंगूठा)/i.test(lower)) charPatch.handGesture = 'thumbs_up';
  else if (/(thinking[\s_-]*chin|hand\s*on\s*chin|ठोड़ी)/i.test(lower)) charPatch.handGesture = 'thinking_chin';
  else if (/(holding[\s_-]*prop|hold\s*prop)/i.test(lower)) charPatch.handGesture = 'holding_prop';
  else if (/(pointing|point\s*at|इशारा)/i.test(lower)) charPatch.handGesture = 'pointing';
  else if (/(explaining|open\s*hand|समझा)/i.test(lower)) charPatch.handGesture = 'explaining';

  if (/(?:character|person|sage|student|stickman|cartoon)\s+(?:on|at)\s+(?:the\s+)?left\b/i.test(lower)) {
    charPatch.position = 'left';
  } else if (/(?:character|person|sage|student|stickman|cartoon)\s+(?:on|at)\s+(?:the\s+)?right\b/i.test(lower)) {
    charPatch.position = 'right';
  } else if (/(?:character|person|sage|student|stickman|cartoon)\s+(?:in|at)\s+(?:the\s+)?center\b/i.test(lower)) {
    charPatch.position = 'center';
  }

  if (Object.keys(charPatch).length > 0) {
    shotPatch.characterPatch = charPatch;
  }

  // --- Props (strictly matching BlueprintPropType) ---
  const detectedProps: BlueprintPropSpec[] = [];
  const propRules: Array<{ regex: RegExp; type: BlueprintPropType }> = [
    { regex: /\b(kundali|kundli|horoscope\s*wheel|कुंडली)\b/i, type: 'kundali_wheel' },
    { regex: /\b(diya|lamp|दीप|दिया)\b/i, type: 'diya' },
    { regex: /\b(scroll|पर्चा|पत्र|स्क्रॉल)\b/i, type: 'scroll' },
    { regex: /\b(book|books|किताब|पुस्तक)\b/i, type: 'book' },
    { regex: /\b(chart|graph|चार्ट|ग्राफ)\b/i, type: 'chart' },
    { regex: /\b(lotus|कमल)\b/i, type: 'lotus' },
    { regex: /\b(coins?|coin\s*stack|सिक्के|पैसा)\b/i, type: 'coins' },
    { regex: /\b(lightbulb|bulb|idea\s*icon|बल्ब)\b/i, type: 'lightbulb' },
    { regex: /\b(trophy|award|medal|ट्रॉफी)\b/i, type: 'trophy' },
    { regex: /\b(clock|timer|watch|घड़ी)\b/i, type: 'clock' },
    { regex: /\b(compass|direction|दिशा)\b/i, type: 'compass' },
    { regex: /\b(laptop|computer|लैपटॉप)\b/i, type: 'laptop' },
    { regex: /\b(star|तारा)\b/i, type: 'star_icon' },
    { regex: /\b(sparkles?|magic|चमक)\b/i, type: 'sparkles' },
  ];
  for (const rule of propRules) {
    if (rule.regex.test(lower)) {
      detectedProps.push({
        type: rule.type,
        position: detectedProps.length === 0 ? 'right' : 'top_right',
        scale: 1,
      });
    }
  }
  if (detectedProps.length > 0) {
    shotPatch.replaceProps = detectedProps.slice(0, 3);
  }

  // --- Camera Move, Angle, Zoom & Focus Target ---
  const promptCameraPreset = inferCameraPresetFromScriptCue(instruction);
  if (/(orbit[\s_-]*360|360[\s°]*orbit|चारों\s*ओर\s*घूम)/i.test(lower)) shotPatch.cameraMove = 'orbit360' as V3CameraMove;
  else if (/(zoom[\s_-]*out|pull\s*back|ज़ूम\s*आउट)/i.test(lower)) shotPatch.cameraMove = 'zoom_out';
  else if (/(zoom[\s_-]*in|push\s*in|ज़ूम\s*इन)/i.test(lower)) shotPatch.cameraMove = 'zoom_in';
  else if (/(pan[\s_-]*left|बाएं\s*पैन)/i.test(lower)) shotPatch.cameraMove = 'pan_left';
  else if (/(pan[\s_-]*right|दाएं\s*पैन)/i.test(lower)) shotPatch.cameraMove = 'pan_right';
  else if (/(beat[\s_-]*pulse|pulse|zoom\s*beat|धड़कन)/i.test(lower)) shotPatch.cameraMove = 'beat_pulse';

  if (/(cinematic\s*zoom|सिनेमैटिक\s*ज़ूम)/i.test(lower)) {
    shotPatch.cameraAngle = 'close_up';
    shotPatch.cameraZoom = 1.24;
    shotPatch.cameraMove = 'zoom_in';
    shotPatch.transition = 'zoom_through';
  } else if (promptCameraPreset) {
    shotPatch.cameraAngle = promptCameraPreset.cameraAngle;
    if (promptCameraPreset.cameraMove) {
      shotPatch.cameraMove = promptCameraPreset.cameraMove as V3CameraMove;
    }
    if (typeof promptCameraPreset.pitchDeg === 'number') shotPatch.pitchDeg = promptCameraPreset.pitchDeg;
    if (typeof promptCameraPreset.rollDeg === 'number') shotPatch.rollDeg = promptCameraPreset.rollDeg;
    if (typeof promptCameraPreset.fromOrbitDeg === 'number') {
      shotPatch.fromOrbitDeg = promptCameraPreset.fromOrbitDeg;
    }
    if (typeof promptCameraPreset.toOrbitDeg === 'number') {
      shotPatch.toOrbitDeg = promptCameraPreset.toOrbitDeg;
    }
  } else if (/(close[\s_-]*up|क्लोज़\s*अप)/i.test(lower)) shotPatch.cameraAngle = 'close_up';
  else if (/(wide\s*shot|wide\s*angle|वाइड\s*शॉट)/i.test(lower)) shotPatch.cameraAngle = 'wide';
  else if (/(low[\s_-]*angle|hero\s*angle|लो\s*एंगल)/i.test(lower)) shotPatch.cameraAngle = 'low_angle';
  else if (/(over[\s_-]*the[\s_-]*shoulder|over[\s_-]*shoulder|\bots\b)/i.test(lower)) shotPatch.cameraAngle = 'over_shoulder';
  else if (/(medium\s*shot|medium\s*angle)/i.test(lower)) shotPatch.cameraAngle = 'medium';

  if (/(focus\s*(?:on\s*)?prop)/i.test(lower)) shotPatch.focusTarget = 'prop';
  else if (/(focus\s*(?:on\s*)?left)/i.test(lower)) shotPatch.focusTarget = 'left';
  else if (/(focus\s*(?:on\s*)?right)/i.test(lower)) shotPatch.focusTarget = 'right';
  else if (/(focus\s*(?:on\s*)?center)/i.test(lower)) shotPatch.focusTarget = 'center';

  // --- Lighting Mood ---
  if (/(golden[\s_-]*hour|sunset\s*light|warm\s*sunset|गोल्डन\s*आवर)/i.test(lower)) shotPatch.lightingMood = 'golden_hour';
  else if (/(dramatic[\s_-]*night|night\s*mood|dark\s*night|रात\s*की\s*लाइटिंग)/i.test(lower)) shotPatch.lightingMood = 'dramatic_night';
  else if (/(divine[\s_-]*glow|sacred\s*light|दिव्य\s*रोशनी)/i.test(lower)) shotPatch.lightingMood = 'divine_glow';
  else if (/(neon\s*light|neon\s*mood|cyber\s*light|नियॉन)/i.test(lower)) shotPatch.lightingMood = 'neon';
  else if (/(daylight|bright\s*day|दिन\s*की\s*रोशनी)/i.test(lower)) shotPatch.lightingMood = 'daylight';

  // --- Ambient Effect ---
  if (/(lightning|thunderstorm|बिजली)/i.test(lower)) shotPatch.ambientEffect = 'lightning';
  else if (/(flower[\s_-]*shower|pushpa\s*varsha|फूलों\s*की\s*बारिश|पुष्प\s*वर्षा)/i.test(lower)) shotPatch.ambientEffect = 'flower_shower';
  else if (/(fireflies|jugnu|जुगनू)/i.test(lower)) shotPatch.ambientEffect = 'fireflies';
  else if (/(divine[\s_-]*aura|god\s*rays|दिव्य\s*आभा)/i.test(lower)) shotPatch.ambientEffect = 'divine_aura';
  else if (/(confetti|कन्फेटी|जश्न)/i.test(lower)) shotPatch.ambientEffect = 'confetti';
  else if (/(mist|fog|कोहरा|धुंध)/i.test(lower)) shotPatch.ambientEffect = 'mist';
  else if (/(rain|barish|बारिश|बरसात)/i.test(lower)) shotPatch.ambientEffect = 'rain';
  else if (/(snow|snowfall|बर्फबारी|बर्फ)/i.test(lower)) shotPatch.ambientEffect = 'snow';
  else if (/(sparks|embers|चिंगारी)/i.test(lower)) shotPatch.ambientEffect = 'sparks';
  else if (/(petals|flower\s*petals|पंखुड़ियां)/i.test(lower)) shotPatch.ambientEffect = 'petals';
  else if (/(speed[\s_-]*lines|action\s*lines|स्पीड\s*लाइंस)/i.test(lower)) shotPatch.ambientEffect = 'speed_lines';
  else if (/(sun[\s_-]*dust|sunbeams|धूप\s*के\s*कण)/i.test(lower)) shotPatch.ambientEffect = 'sun_dust';
  else if (/(no\s*ambient|remove\s*particles|no\s*rain|no\s*snow)/i.test(lower)) shotPatch.ambientEffect = 'none';

  // --- Scene Transition ---
  if (/(flash[\s_-]*impact|flash\s*transition|फ्लैश)/i.test(lower)) shotPatch.transition = 'flash_impact';
  else if (/(slide[\s_-]*left|slide\s*transition|स्लाइड)/i.test(lower)) shotPatch.transition = 'slide_left';
  else if (/(zoom[\s_-]*through|zoom\s*transition)/i.test(lower)) shotPatch.transition = 'zoom_through';
  else if (/(hard\s*cut|jump\s*cut|cut\s*transition)/i.test(lower)) shotPatch.transition = 'cut';
  else if (/(smooth[\s_-]*fade|crossfade|fade\s*transition)/i.test(lower)) shotPatch.transition = 'smooth_fade';

  // --- Explicit Shot Duration / Pacing ---
  const explicitDurMatch = instruction.match(
    /(?:duration|pace|pacing|make\s+it|set\s+(?:duration|length)\s*(?:to)?|last\s+for)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds|सेकंड)\b/i,
  );
  if (explicitDurMatch) {
    const dur = parseFloat(explicitDurMatch[1]);
    if (Number.isFinite(dur) && dur >= 1.5 && dur <= 18) {
      shotPatch.durationSec = Number(dur.toFixed(1));
    }
  } else if (/(faster\s*pacing|quicker|speed\s*up|तेज़)/i.test(lower)) {
    shotPatch.durationSec = 3.0;
  } else if (/(slower\s*pacing|slow\s*down|धीमा)/i.test(lower)) {
    shotPatch.durationSec = 6.5;
  }

  // --- Explicit Quoted Caption or Narration ---
  const captionQuote = instruction.match(
    /(?:caption|subtitle|text)\s*(?:to|=|:)?\s*["'“]([^"'”]{2,140})["'”]/i,
  );
  if (captionQuote) {
    shotPatch.captionText = captionQuote[1].trim();
  }
  const narrationQuote = instruction.match(
    /(?:narration|voiceover|script|speak|say)\s*(?:to|=|:)?\s*["'“]([^"'”]{2,260})["'”]/i,
  );
  if (narrationQuote) {
    shotPatch.narration = narrationQuote[1].trim();
  }

  // --- Hex / Named Colors ---
  const hexMatch = instruction.match(/#[0-9a-f]{6}\b/i);
  if (hexMatch) {
    shotPatch.accent = hexMatch[0];
    shotPatch.glowColor = hexMatch[0];
    if (/(global|theme|accent|style|brand)/i.test(lower)) {
      globalPatch.style = { ...(globalPatch.style || {}), accentGlow: hexMatch[0] };
    }
  } else {
    for (const c of NAMED_COLORS) {
      if (c.pattern.test(lower)) {
        shotPatch.accent = c.accent;
        shotPatch.glowColor = c.accent;
        shotPatch.bgTop = c.bgTop;
        shotPatch.bgBottom = c.bgBottom;
        if (/(global|theme|palette|style|accent|overall|color)/i.test(lower)) {
          globalPatch.style = {
            ...(globalPatch.style || {}),
            accentGlow: c.accent,
            primaryBg: c.bgTop,
            secondaryBg: c.bgBottom,
          };
        }
        break;
      }
    }
  }

  // --- Global Format / Lighting / Caption Style / Audio ---
  if (/\b16:9\b|landscape|horizontal|youtube\s*wide/i.test(lower)) {
    globalPatch.format = { ...(globalPatch.format || {}), aspectRatio: '16:9' };
  } else if (/\b9:16\b|vertical|reel|shorts/i.test(lower)) {
    globalPatch.format = { ...(globalPatch.format || {}), aspectRatio: '9:16' };
  } else if (/\b4:5\b/i.test(lower)) {
    globalPatch.format = { ...(globalPatch.format || {}), aspectRatio: '4:5' };
  } else if (/\b1:1\b|square/i.test(lower)) {
    globalPatch.format = { ...(globalPatch.format || {}), aspectRatio: '1:1' };
  }

  if (/\b1080p\b|full\s*hd/i.test(lower)) {
    globalPatch.format = { ...(globalPatch.format || {}), resolution: '1080p' };
  } else if (/\b720p\b/i.test(lower)) {
    globalPatch.format = { ...(globalPatch.format || {}), resolution: '720p' };
  }
  if (/\b60\s*fps\b/i.test(lower)) {
    globalPatch.format = { ...(globalPatch.format || {}), fps: 60 };
  } else if (/\b30\s*fps\b/i.test(lower)) {
    globalPatch.format = { ...(globalPatch.format || {}), fps: 30 };
  }

  if (/gold[\s_-]*outline\s*(?:caption|pill)|gold\s*caption/i.test(lower)) {
    globalPatch.captionStyle = { pillStyle: 'gold_outline' };
  } else if (/minimal[\s_-]*dark\s*(?:caption|pill)|minimal\s*caption/i.test(lower)) {
    globalPatch.captionStyle = { pillStyle: 'minimal_dark' };
  } else if (/glass[\s_-]*cinema\s*(?:caption|pill)/i.test(lower)) {
    globalPatch.captionStyle = { pillStyle: 'glass_cinema' };
  }

  if (/(?:voice|narrator).*swara|female\s*voice|स्वरा/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), voiceMode: 'hi_swara_natural' };
  } else if (/(?:voice|narrator).*madhur|male\s*voice|मधुर/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), voiceMode: 'hi_madhur_male' };
  } else if (/dialogue\s*voice|both\s*voices|संवाद\s*आवाज़/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), voiceMode: 'hi_dialogue_swara_madhur' };
  }

  if (/(?:bgm|music).*(?:tanpura|vedic|bhakti|मंदिर|तनपुरा)/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), bgmMode: 'vedic_tanpura' };
  } else if (/(?:bgm|music).*(?:mystery|suspense|dark|रहस्य)/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), bgmMode: 'mystery_suspense' };
  } else if (/(?:bgm|music).*(?:tech|cyber)/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), bgmMode: 'tech_cyber' };
  } else if (/(?:bgm|music).*(?:corporate|news|finance)/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), bgmMode: 'corporate_news' };
  } else if (/(?:bgm|music).*(?:cinematic|epic|rise)/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), bgmMode: 'cinematic_rise' };
  } else if (/(?:no\s*bgm|mute\s*music|remove\s*bgm|म्यूज़िक\s*बंद)/i.test(lower)) {
    globalPatch.audio = { ...(globalPatch.audio || {}), bgmMode: 'none' };
  }

  return { shotPatch, globalPatch };
}

export function sanitizeAiCharacters(raw: unknown): BlueprintCharacterSpec[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const cleaned: BlueprintCharacterSpec[] = [];
  for (let i = 0; i < Math.min(raw.length, 6); i++) {
    const c = raw[i];
    if (!c || typeof c !== 'object') continue;
    const obj = c as Record<string, unknown>;
    const rawSprite = typeof obj.spriteUrl === 'string' ? obj.spriteUrl.trim() : '';
    const safeSprite =
      rawSprite &&
      rawSprite.length <= 450_000 &&
      (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(rawSprite) ||
        /^https:\/\/[^\s"'<>]+$/i.test(rawSprite))
        ? rawSprite
        : undefined;
    const facialExpression = pickEnum(obj.facialExpression, VALID_FACIAL_EXPRESSIONS);
    const handGesture = pickEnum(obj.handGesture, VALID_HAND_GESTURES);
    const zLayer = pickEnum(obj.zLayer, VALID_Z_LAYERS);
    const insideProp = typeof obj.insideProp === 'boolean' ? obj.insideProp : undefined;
    const ageGroup = pickEnum(obj.ageGroup, VALID_AGE_GROUPS);
    const bodyBuild = pickEnum(obj.bodyBuild, VALID_BODY_BUILDS);
    const rawHairPick = pickEnum(obj.hairStyle, VALID_HAIR_STYLES);
    const hairStyle: BlueprintHairStyle | undefined = rawHairPick === 'pigtails' ? 'two_braids' : rawHairPick;
    const beardStyle = pickEnum(obj.beardStyle, VALID_BEARD_STYLES);
    const outfitType = pickEnum(obj.outfitType, VALID_OUTFIT_TYPES);
    const headgear = pickEnum(obj.headgear, VALID_HEADGEAR);
    const eyewear = pickEnum(obj.eyewear, VALID_EYEWEAR);
    const heldProp = pickEnum(obj.heldProp, VALID_HELD_PROPS);
    const skinToneVal = isHexColor(obj.skinTone)
      ? obj.skinTone.trim()
      : pickEnum(obj.skinTone, VALID_SKIN_PRESETS);
    const rawCharId = typeof obj.characterId === 'string' ? obj.characterId : '';
    const characterId = rawCharId
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || undefined;
    const characterPreset = pickEnum(obj.characterPreset, VALID_CHARACTER_PRESETS);
    const presetDefaults = characterPreset ? CHARACTER_PRESET_SPECS[characterPreset] : undefined;
    const voiceProfile =
      pickEnum(obj.voiceProfile, VALID_VOICE_PROFILES) || presetDefaults?.voiceProfile;
    const voicePitch =
      typeof obj.voicePitch === 'number' && Number.isFinite(obj.voicePitch)
        ? clampNaturalVoicePitch(obj.voicePitch)
        : undefined;
    const voiceRate =
      typeof obj.voiceRate === 'number' && Number.isFinite(obj.voiceRate)
        ? clampNaturalVoiceRate(obj.voiceRate)
        : undefined;

    cleaned.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `char_${i + 1}`,
      ...(characterId ? { characterId } : {}),
      ...(characterPreset ? { characterPreset } : {}),
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 32) : undefined,
      ...(voiceProfile ? { voiceProfile } : {}),
      ...(voicePitch !== undefined ? { voicePitch } : {}),
      ...(voiceRate !== undefined ? { voiceRate } : {}),
      style: pickEnum(obj.style, VALID_CHAR_STYLES) || presetDefaults?.style || 'illustrated',
      role: pickEnum(obj.role, VALID_CHAR_ROLES) || presetDefaults?.role || 'narrator',
      pose: pickEnum(obj.pose, VALID_CHAR_POSES) || 'standing',
      expression: pickEnum(obj.expression, VALID_CHAR_EXPRESSIONS) || 'happy',
      ...(facialExpression ? { facialExpression } : {}),
      ...(handGesture ? { handGesture } : {}),
      action: pickEnum(obj.action, VALID_CHAR_ACTIONS) || 'speaking',
      position: pickEnum(obj.position, VALID_CHAR_POSITIONS) || (i === 0 ? 'left' : 'right'),
      ...(zLayer ? { zLayer } : {}),
      ...(typeof obj.zIndex === 'number' && Number.isFinite(obj.zIndex)
        ? { zIndex: Math.round(Math.max(-100, Math.min(200, obj.zIndex))) }
        : {}),
      ...(insideProp !== undefined ? { insideProp } : {}),
      outfitColor: isHexColor(obj.outfitColor) ? obj.outfitColor.trim() : undefined,
      accentColor: isHexColor(obj.accentColor) ? obj.accentColor.trim() : undefined,
      skinTone: skinToneVal,
      ...(ageGroup ? { ageGroup } : {}),
      ...(bodyBuild ? { bodyBuild } : {}),
      ...(hairStyle ? { hairStyle } : {}),
      ...(isHexColor(obj.hairColor) ? { hairColor: obj.hairColor.trim() } : {}),
      ...(beardStyle ? { beardStyle } : {}),
      ...(outfitType ? { outfitType } : {}),
      ...(isHexColor(obj.topColor) ? { topColor: obj.topColor.trim() } : {}),
      ...(isHexColor(obj.bottomColor) ? { bottomColor: obj.bottomColor.trim() } : {}),
      ...(headgear ? { headgear } : {}),
      ...(eyewear ? { eyewear } : {}),
      ...(heldProp ? { heldProp } : {}),
      scale:
        typeof obj.scale === 'number' && Number.isFinite(obj.scale)
          ? Number(Math.max(0.5, Math.min(2.2, obj.scale)).toFixed(2))
          : (presetDefaults?.scale ?? 1),
      ...(typeof obj.x === 'number' && Number.isFinite(obj.x) && obj.x >= -2000 && obj.x <= 5000
        ? { x: Number(obj.x.toFixed(4)) }
        : {}),
      ...(typeof obj.y === 'number' && Number.isFinite(obj.y) && obj.y >= -2000 && obj.y <= 5000
        ? { y: Number(obj.y.toFixed(4)) }
        : {}),
      ...(typeof obj.width === 'number' && Number.isFinite(obj.width) && obj.width > 0 && obj.width <= 5000
        ? { width: Number(obj.width.toFixed(4)) }
        : {}),
      ...(typeof obj.height === 'number' && Number.isFinite(obj.height) && obj.height > 0 && obj.height <= 5000
        ? { height: Number(obj.height.toFixed(4)) }
        : {}),
      ...(typeof obj.fromX === 'number' && Number.isFinite(obj.fromX) && obj.fromX >= -2000 && obj.fromX <= 5000
        ? { fromX: Number(obj.fromX.toFixed(4)) }
        : {}),
      ...(typeof obj.fromY === 'number' && Number.isFinite(obj.fromY) && obj.fromY >= -2000 && obj.fromY <= 5000
        ? { fromY: Number(obj.fromY.toFixed(4)) }
        : {}),
      ...(typeof obj.toX === 'number' && Number.isFinite(obj.toX) && obj.toX >= -2000 && obj.toX <= 5000
        ? { toX: Number(obj.toX.toFixed(4)) }
        : {}),
      ...(typeof obj.toY === 'number' && Number.isFinite(obj.toY) && obj.toY >= -2000 && obj.toY <= 5000
        ? { toY: Number(obj.toY.toFixed(4)) }
        : {}),
      ...(typeof obj.rotationDeg === 'number' && Number.isFinite(obj.rotationDeg)
        ? { rotationDeg: Number(Math.max(-360, Math.min(360, obj.rotationDeg)).toFixed(2)) }
        : {}),
      ...(obj.facing === 'front' || obj.facing === 'left' || obj.facing === 'right' || obj.facing === 'back'
        ? { facing: obj.facing }
        : {}),
      ...(typeof obj.turnDeg === 'number' && Number.isFinite(obj.turnDeg)
        ? { turnDeg: Number(Math.max(-360, Math.min(360, obj.turnDeg)).toFixed(1)) }
        : {}),
      ...(pickEnum(obj.travelEasing, VALID_EASINGS)
        ? { travelEasing: pickEnum(obj.travelEasing, VALID_EASINGS) }
        : {}),
      ...(typeof obj.eyebrowAngle === 'number' && Number.isFinite(obj.eyebrowAngle)
        ? { eyebrowAngle: Number(Math.max(-25, Math.min(25, obj.eyebrowAngle)).toFixed(1)) }
        : {}),
      ...(typeof obj.eyeOpenness === 'number' && Number.isFinite(obj.eyeOpenness)
        ? { eyeOpenness: Number(Math.max(0, Math.min(1.3, obj.eyeOpenness)).toFixed(2)) }
        : {}),
      ...(typeof obj.eyeLookX === 'number' && Number.isFinite(obj.eyeLookX)
        ? { eyeLookX: Number(Math.max(-1, Math.min(1, obj.eyeLookX)).toFixed(2)) }
        : {}),
      ...(typeof obj.eyeLookY === 'number' && Number.isFinite(obj.eyeLookY)
        ? { eyeLookY: Number(Math.max(-1, Math.min(1, obj.eyeLookY)).toFixed(2)) }
        : {}),
      ...(pickEnum(obj.mouthMode, VALID_MOUTH_MODES)
        ? { mouthMode: pickEnum(obj.mouthMode, VALID_MOUTH_MODES) }
        : {}),
      ...(typeof obj.headTiltDeg === 'number' && Number.isFinite(obj.headTiltDeg)
        ? { headTiltDeg: Number(Math.max(-45, Math.min(45, obj.headTiltDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.torsoLeanDeg === 'number' && Number.isFinite(obj.torsoLeanDeg)
        ? { torsoLeanDeg: Number(Math.max(-35, Math.min(35, obj.torsoLeanDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.waistDeg === 'number' && Number.isFinite(obj.waistDeg)
        ? { waistDeg: Number(Math.max(-35, Math.min(35, obj.waistDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.chestDeg === 'number' && Number.isFinite(obj.chestDeg)
        ? { chestDeg: Number(Math.max(-35, Math.min(35, obj.chestDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.neckDeg === 'number' && Number.isFinite(obj.neckDeg)
        ? { neckDeg: Number(Math.max(-35, Math.min(35, obj.neckDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.leftArmDeg === 'number' && Number.isFinite(obj.leftArmDeg)
        ? { leftArmDeg: Number(Math.max(-180, Math.min(180, obj.leftArmDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.rightArmDeg === 'number' && Number.isFinite(obj.rightArmDeg)
        ? { rightArmDeg: Number(Math.max(-180, Math.min(180, obj.rightArmDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.leftWristDeg === 'number' && Number.isFinite(obj.leftWristDeg)
        ? { leftWristDeg: Number(Math.max(-90, Math.min(90, obj.leftWristDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.rightWristDeg === 'number' && Number.isFinite(obj.rightWristDeg)
        ? { rightWristDeg: Number(Math.max(-90, Math.min(90, obj.rightWristDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.leftKneeDeg === 'number' && Number.isFinite(obj.leftKneeDeg)
        ? { leftKneeDeg: Number(Math.max(-120, Math.min(120, obj.leftKneeDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.rightKneeDeg === 'number' && Number.isFinite(obj.rightKneeDeg)
        ? { rightKneeDeg: Number(Math.max(-120, Math.min(120, obj.rightKneeDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.leftAnkleDeg === 'number' && Number.isFinite(obj.leftAnkleDeg)
        ? { leftAnkleDeg: Number(Math.max(-60, Math.min(60, obj.leftAnkleDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.rightAnkleDeg === 'number' && Number.isFinite(obj.rightAnkleDeg)
        ? { rightAnkleDeg: Number(Math.max(-60, Math.min(60, obj.rightAnkleDeg)).toFixed(1)) }
        : {}),
      ...(typeof obj.handPose === 'string' &&
      ['open_palm', 'pointing_finger', 'relaxed', 'fist', 'namaste', 'thumbs_up', 'pinch_explain'].includes(
        obj.handPose,
      )
        ? { handPose: obj.handPose as BlueprintCharacterSpec['handPose'] }
        : {}),
      ...(typeof obj.rigType === 'string' &&
      ['humanoid', 'quadruped', 'avian', 'serpentine'].includes(obj.rigType)
        ? { rigType: obj.rigType as BlueprintCharacterSpec['rigType'] }
        : {}),
      ...(obj.physics && typeof obj.physics === 'object' && !Array.isArray(obj.physics)
        ? { physics: obj.physics as BlueprintCharacterSpec['physics'] }
        : {}),
      ...(typeof obj.autoLimbs === 'boolean' ? { autoLimbs: obj.autoLimbs } : {}),
      ...(typeof obj.floating === 'boolean' ? { floating: obj.floating } : {}),
      ...(typeof obj.gravity === 'boolean' ? { gravity: obj.gravity } : {}),
      ...(typeof obj.inWater === 'boolean' ? { inWater: obj.inWater } : {}),
      ...(typeof obj.walkOnWater === 'boolean' ? { walkOnWater: obj.walkOnWater } : {}),
      ...(typeof obj.hideNamePill === 'boolean' ? { hideNamePill: obj.hideNamePill } : {}),
      ...(typeof obj.showNamePill === 'boolean' ? { showNamePill: obj.showNamePill } : {}),
      ...(typeof obj.namePillPosition === 'string' &&
      ['top', 'bottom', 'hidden', 'speaking_only'].includes(obj.namePillPosition)
        ? { namePillPosition: obj.namePillPosition as BlueprintCharacterSpec['namePillPosition'] }
        : {}),
      ...(Array.isArray(obj.partKeyframes) && obj.partKeyframes.length > 0
        ? { partKeyframes: obj.partKeyframes as BlueprintCharacterSpec['partKeyframes'] }
        : {}),
      ...(obj.clipRect &&
      typeof obj.clipRect === 'object' &&
      !Array.isArray(obj.clipRect) &&
      typeof (obj.clipRect as Record<string, unknown>).x === 'number' &&
      typeof (obj.clipRect as Record<string, unknown>).y === 'number' &&
      typeof (obj.clipRect as Record<string, unknown>).w === 'number' &&
      typeof (obj.clipRect as Record<string, unknown>).h === 'number' &&
      ((obj.clipRect as Record<string, unknown>).w as number) > 0 &&
      ((obj.clipRect as Record<string, unknown>).h as number) > 0
        ? { clipRect: obj.clipRect as BlueprintCharacterSpec['clipRect'] }
        : {}),
      ...(typeof obj.autoFit === 'boolean' ? { autoFit: obj.autoFit } : {}),
      ...(() => {
        const bubble = normalizeSpeechBubbleSpec(obj.speechBubble ?? obj.bubbleText);
        return bubble ? { speechBubble: bubble } : {};
      })(),
      ...(obj.appearance && typeof obj.appearance === 'object' && !Array.isArray(obj.appearance)
        ? { appearance: obj.appearance as BlueprintCharacterSpec['appearance'] }
        : {}),
      ...(() => {
        const cs = sanitizeBlueprintCustomShapes(obj.customShapes, 'entity');
        const refKey = normalizeAssetRefKey(obj.assetRef) || normalizeAssetRefKey(obj.$ref);
        return {
          ...(cs && cs.length > 0 ? { customShapes: cs } : {}),
          ...(refKey ? { assetRef: refKey } : {}),
          ...((cs && cs.length > 0) || refKey
            ? (!obj.style && !safeSprite ? { style: 'custom' as const } : {})
            : {}),
        };
      })(),
      ...(safeSprite ? { spriteUrl: safeSprite } : {}),
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeAiProps(raw: unknown): BlueprintPropSpec[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const cleaned: BlueprintPropSpec[] = [];
  for (let i = 0; i < Math.min(raw.length, 12); i++) {
    const p = raw[i];
    if (!p || typeof p !== 'object') continue;
    const obj = p as Record<string, unknown>;
    const rawCustomShapes = sanitizeBlueprintCustomShapes(obj.customShapes ?? obj.shapes, 'entity');
    const propAssetRef = normalizeAssetRefKey(obj.assetRef) || normalizeAssetRefKey(obj.$ref);
    const type =
      pickEnum(obj.type, VALID_PROP_TYPES) ||
      ((rawCustomShapes && rawCustomShapes.length > 0) || propAssetRef ? 'custom' : undefined);
    if (!type) continue;
    const layer = pickEnum(obj.layer, VALID_PROP_LAYERS);
    const propId =
      typeof obj.propId === 'string' && obj.propId.trim()
        ? obj.propId
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_\-\u0900-\u097f]+/gi, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 40)
        : undefined;
    const highlights = Array.isArray(obj.highlights)
      ? obj.highlights
          .map((n) => Number(n))
          .filter((n) => Number.isFinite(n) && n >= 0 && n <= 99)
          .slice(0, 12)
      : undefined;
    const markers = Array.isArray(obj.markers)
      ? obj.markers
          .map((m) => String(m ?? '').trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 12)
      : undefined;
    let houseMarkers: Record<string, string[]> | undefined;
    if (obj.houseMarkers && typeof obj.houseMarkers === 'object' && !Array.isArray(obj.houseMarkers)) {
      const hmOut: Record<string, string[]> = {};
      for (const [hk, hv] of Object.entries(obj.houseMarkers as Record<string, unknown>)) {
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
    const values = Array.isArray(obj.values)
      ? obj.values
          .map((v) => Number(v))
          .filter((v) => Number.isFinite(v))
          .slice(0, 8)
      : undefined;
    cleaned.push({
      type,
      ...(propId ? { propId } : {}),
      position: pickEnum(obj.position, VALID_PROP_POSITIONS) || (i === 0 ? 'right' : 'top_right'),
      label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 32) : undefined,
      accentColor: isHexColor(obj.accentColor) ? obj.accentColor.trim() : undefined,
      ...(isHexColor(obj.secondaryColor) ? { secondaryColor: obj.secondaryColor.trim() } : {}),
      ...(layer ? { layer } : {}),
      ...(typeof obj.zIndex === 'number' && Number.isFinite(obj.zIndex)
        ? { zIndex: Math.round(Math.max(-100, Math.min(200, obj.zIndex))) }
        : {}),
      ...(() => {
        const rawAttach = obj.attachTo ?? obj.anchorTo;
        if (typeof rawAttach === 'string' && rawAttach.trim()) {
          return { attachTo: rawAttach.trim().slice(0, 64) };
        }
        if (rawAttach && typeof rawAttach === 'object' && !Array.isArray(rawAttach)) {
          const aRec = rawAttach as Record<string, unknown>;
          const charId = typeof aRec.characterId === 'string' ? aRec.characterId.trim().slice(0, 64) : '';
          const validSockets = ['rightHandSocket', 'leftHandSocket', 'headSocket', 'backSocket', 'chestSocket'] as const;
          const sock = validSockets.includes(aRec.socket as (typeof validSockets)[number])
            ? (aRec.socket as (typeof validSockets)[number])
            : 'rightHandSocket';
          if (charId) {
            return {
              attachTo: {
                characterId: charId,
                socket: sock,
                ...(typeof aRec.offsetX === 'number' && Number.isFinite(aRec.offsetX) ? { offsetX: aRec.offsetX } : {}),
                ...(typeof aRec.offsetY === 'number' && Number.isFinite(aRec.offsetY) ? { offsetY: aRec.offsetY } : {}),
                ...(typeof aRec.rotateWithLimb === 'boolean' ? { rotateWithLimb: aRec.rotateWithLimb } : {}),
              },
            };
          }
        }
        return {};
      })(),
      ...(obj.trajectory && typeof obj.trajectory === 'object' && !Array.isArray(obj.trajectory)
        ? { trajectory: obj.trajectory as BlueprintPropSpec['trajectory'] }
        : {}),
      ...(() => {
        const bubble = normalizeSpeechBubbleSpec(obj.speechBubble ?? obj.bubbleText);
        return bubble ? { speechBubble: bubble } : {};
      })(),
      ...(typeof obj.openDoor === 'boolean' ? { openDoor: obj.openDoor } : {}),
      ...(highlights && highlights.length > 0 ? { highlights } : {}),
      ...(markers && markers.length > 0 ? { markers } : {}),
      ...(houseMarkers ? { houseMarkers } : {}),
      ...(values && values.length > 0 ? { values } : {}),
      ...(typeof obj.carryState === 'boolean' ? { carryState: obj.carryState } : {}),
      ...(typeof obj.floating === 'boolean' ? { floating: obj.floating } : {}),
      ...(typeof obj.gravity === 'boolean' ? { gravity: obj.gravity } : {}),
      scale:
        typeof obj.scale === 'number' && Number.isFinite(obj.scale)
          ? Number(Math.max(0.3, Math.min(3.5, obj.scale)).toFixed(2))
          : 1,
      ...(typeof obj.x === 'number' && Number.isFinite(obj.x) && obj.x >= -2000 && obj.x <= 5000
        ? { x: Number(obj.x.toFixed(4)) }
        : {}),
      ...(typeof obj.y === 'number' && Number.isFinite(obj.y) && obj.y >= -2000 && obj.y <= 5000
        ? { y: Number(obj.y.toFixed(4)) }
        : {}),
      ...(typeof obj.width === 'number' && Number.isFinite(obj.width) && obj.width > 0 && obj.width <= 5000
        ? { width: Number(obj.width.toFixed(4)) }
        : {}),
      ...(typeof obj.height === 'number' && Number.isFinite(obj.height) && obj.height > 0 && obj.height <= 5000
        ? { height: Number(obj.height.toFixed(4)) }
        : {}),
      ...(typeof obj.fromX === 'number' && Number.isFinite(obj.fromX) && obj.fromX >= -2000 && obj.fromX <= 5000
        ? { fromX: Number(obj.fromX.toFixed(4)) }
        : {}),
      ...(typeof obj.fromY === 'number' && Number.isFinite(obj.fromY) && obj.fromY >= -2000 && obj.fromY <= 5000
        ? { fromY: Number(obj.fromY.toFixed(4)) }
        : {}),
      ...(typeof obj.toX === 'number' && Number.isFinite(obj.toX) && obj.toX >= -2000 && obj.toX <= 5000
        ? { toX: Number(obj.toX.toFixed(4)) }
        : {}),
      ...(typeof obj.toY === 'number' && Number.isFinite(obj.toY) && obj.toY >= -2000 && obj.toY <= 5000
        ? { toY: Number(obj.toY.toFixed(4)) }
        : {}),
      ...(typeof obj.rotationDeg === 'number' && Number.isFinite(obj.rotationDeg)
        ? { rotationDeg: Number(Math.max(-360, Math.min(360, obj.rotationDeg)).toFixed(2)) }
        : {}),
      ...(pickEnum(obj.travelEasing, VALID_EASINGS)
        ? { travelEasing: pickEnum(obj.travelEasing, VALID_EASINGS) }
        : {}),
      ...(rawCustomShapes && rawCustomShapes.length > 0 ? { customShapes: rawCustomShapes } : {}),
      ...(propAssetRef ? { assetRef: propAssetRef } : {}),
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeAssetLibraryPatch(raw: unknown): Partial<BlueprintAssetLibrary> | null {
  if (!isPlainRecord(raw)) return null;
  const out: Partial<BlueprintAssetLibrary> = {};
  if (isPlainRecord(raw.backgrounds)) {
    const bgs: Record<string, BlueprintAssetLibraryBackground> = {};
    for (const [k, v] of Object.entries(raw.backgrounds)) {
      const cleanKey = k.trim().slice(0, 64);
      if (!cleanKey || !isPlainRecord(v)) continue;
      const bgId = pickEnum(v.background, VALID_BACKGROUNDS) || 'blank_canvas';
      const baseColor = sanitizeBlueprintColorValue(v.canvasBaseColor ?? v.canvasColor, false);
      const grad = sanitizeBlueprintShapeGradient(v.canvasGradient);
      const shapes = sanitizeBlueprintCustomShapes(
        v.backgroundShapes ?? v.bgShapes ?? v.shapes,
        'background',
      );
      const layers = sanitizeBlueprintCustomLayers(v.layers) ?? sanitizeCustomLayers(v.layers);
      bgs[cleanKey] = {
        background: bgId,
        ...(baseColor ? { canvasBaseColor: baseColor } : {}),
        ...(grad ? { canvasGradient: grad } : {}),
        ...(shapes && shapes.length > 0 ? { backgroundShapes: shapes } : {}),
        ...(layers && layers.length > 0 ? { layers } : {}),
      };
    }
    if (Object.keys(bgs).length > 0) out.backgrounds = bgs;
  }
  if (isPlainRecord(raw.characters)) {
    const chars: Record<string, Partial<BlueprintCharacterSpec>> = {};
    for (const [k, v] of Object.entries(raw.characters)) {
      const cleanKey = k.trim().slice(0, 64);
      if (!cleanKey || !isPlainRecord(v)) continue;
      const cleaned = sanitizeAiCharacters([v])?.[0];
      if (cleaned) chars[cleanKey] = cleaned;
    }
    if (Object.keys(chars).length > 0) out.characters = chars;
  }
  if (isPlainRecord(raw.props)) {
    const props: Record<string, Partial<BlueprintPropSpec>> = {};
    for (const [k, v] of Object.entries(raw.props)) {
      const cleanKey = k.trim().slice(0, 64);
      if (!cleanKey || !isPlainRecord(v)) continue;
      const cleaned = sanitizeAiProps([v])?.[0];
      if (cleaned) props[cleanKey] = cleaned;
    }
    if (Object.keys(props).length > 0) out.props = props;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function mergeSingleShotWithPatch(params: {
  scene: StoryboardSceneItem;
  index: number;
  totalScenes: number;
  brand: CreatorBrandProfile;
  activeStyle?: CinemaVisualStylePreset | null;
  detPatch: ParsedShotPatch;
  aiShotPatch?: Record<string, unknown> | null;
}): { scene: StoryboardSceneItem; narrationChanged: boolean; changeTags: string[] } {
  const { scene, index, totalScenes, brand, activeStyle, detPatch, aiShotPatch } = params;
  const existingBp: BlueprintShotSpec =
    scene.customAnim?.blueprintShot ||
    inferBlueprintShotForScene({
      scene,
      index,
      totalScenes,
      visualPreset: brand.visualPreset,
      style: activeStyle,
    });

  const ai = aiShotPatch || {};
  const nextBp: BlueprintShotSpec = {
    ...existingBp,
    characters: existingBp.characters ? existingBp.characters.map((c) => ({ ...c })) : [],
    props: existingBp.props ? existingBp.props.map((p) => ({ ...p })) : [],
  };
  const changeTags: string[] = [];

  // 1. Scene Type
  const nextSceneType = pickEnum(ai.sceneType, VALID_SCENE_TYPES) || detPatch.sceneType;
  if (nextSceneType) {
    nextBp.sceneType = nextSceneType;
    changeTags.push(`Scene: ${nextSceneType.replace(/_/g, ' ')}`);
  }

  // 2. Background + blank_canvas + customScenePrompt + backgroundShapes (up to 64)
  const nextBg = pickEnum(ai.background, VALID_BACKGROUNDS) || detPatch.background;
  if (nextBg) {
    nextBp.background = nextBg;
    changeTags.push(`BG: ${nextBg.replace(/_/g, ' ')}`);
  }
  const nextCanvasBase = sanitizeBlueprintColorValue(ai.canvasBaseColor ?? ai.canvasColor, false);
  if (nextCanvasBase) {
    nextBp.canvasBaseColor = nextCanvasBase;
  }
  const nextCanvasGrad = sanitizeBlueprintShapeGradient(ai.canvasGradient);
  if (nextCanvasGrad) {
    nextBp.canvasGradient = nextCanvasGrad;
  }
  const rawBgAssetRefInput = ai.backgroundAssetRef ?? ai.backgroundRef ?? ai.$ref;
  if (typeof rawBgAssetRefInput === 'string') {
    const normBgRef = normalizeAssetRefKey(rawBgAssetRefInput);
    if (normBgRef) {
      nextBp.backgroundAssetRef = normBgRef;
    } else {
      delete nextBp.backgroundAssetRef;
    }
  } else if (ai.backgroundAssetRef === null) {
    delete nextBp.backgroundAssetRef;
  }
  const nextScenePrompt =
    (typeof ai.customScenePrompt === 'string' && ai.customScenePrompt.trim()
      ? ai.customScenePrompt.trim().slice(0, 200)
      : undefined) || detPatch.customScenePrompt;
  if (nextScenePrompt) {
    nextBp.customScenePrompt = nextScenePrompt;
  }
  const rawBgShapesField = ai.backgroundShapes ?? ai.bgShapes ?? ai.customBackgroundShapes;
  if (Array.isArray(rawBgShapesField) && rawBgShapesField.length === 0) {
    nextBp.backgroundShapes = [];
    changeTags.push('Cleared BG shapes');
  } else {
    const nextBgShapes = sanitizeBlueprintCustomShapes(rawBgShapesField, 'background');
    if (nextBgShapes && nextBgShapes.length > 0) {
      nextBp.backgroundShapes = nextBgShapes;
      changeTags.push(`BG Shapes: ${nextBgShapes.length}`);
    }
  }
  if (ai.speaker === 'male' || ai.speaker === 'female') {
    nextBp.speaker = ai.speaker;
  }
  if (typeof ai.speakerCharacterId === 'string' && ai.speakerCharacterId.trim()) {
    const cleanSpkId = ai.speakerCharacterId
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    if (cleanSpkId) nextBp.speakerCharacterId = cleanSpkId;
  }
  if (typeof ai.isNarrator === 'boolean') {
    nextBp.isNarrator = ai.isNarrator;
  }

  // 3. Characters (honors explicit empty array `characters: []` + strict character isolation)
  const explicitEmptyChars = Array.isArray(ai.characters) && ai.characters.length === 0;
  const aiChars = explicitEmptyChars ? undefined : sanitizeAiCharacters(ai.characters);
  if (explicitEmptyChars) {
    nextBp.characters = [];
    changeTags.push('Cleared characters');
  } else if (aiChars && aiChars.length > 0) {
    const mergedCharBp = deepMergeShotDelta(nextBp, { characters: aiChars });
    nextBp.characters = mergedCharBp.characters;
    changeTags.push(
      `Char: ${aiChars[0].name || aiChars[0].characterPreset || aiChars[0].style || 'custom'} (${aiChars[0].action || aiChars[0].pose || 'speaking'})`,
    );
  }
  if (detPatch.characterPatch && !explicitEmptyChars) {
    const baseChar: BlueprintCharacterSpec =
      nextBp.characters && nextBp.characters.length > 0
        ? { ...nextBp.characters[0] }
        : {
            id: `char_${index + 1}`,
            style: 'cartoon',
            role: 'narrator',
            pose: 'standing',
            expression: 'happy',
            action: 'speaking',
            position: 'left',
          };
    const mergedChar: BlueprintCharacterSpec = { ...baseChar, ...detPatch.characterPatch };
    nextBp.characters = [mergedChar, ...(nextBp.characters?.slice(1) || [])];
    if (!aiChars) {
      changeTags.push(
        `Char: ${mergedChar.style || 'cartoon'} ${mergedChar.role || 'narrator'} (${mergedChar.action || mergedChar.pose || 'speaking'})`,
      );
    }
  }

  // 4. Props (honors explicit empty array `props: []` + propId/type deep-merge)
  const explicitEmptyProps = Array.isArray(ai.props) && ai.props.length === 0;
  const aiProps = explicitEmptyProps ? undefined : sanitizeAiProps(ai.props);
  if (explicitEmptyProps) {
    nextBp.props = [];
    changeTags.push('Cleared props');
  } else if (aiProps && aiProps.length > 0) {
    const mergedPropBp = deepMergeShotDelta(nextBp, { props: aiProps });
    nextBp.props = mergedPropBp.props;
    changeTags.push(`Props: ${aiProps.map((p) => p.type.replace(/_/g, ' ')).join(', ')}`);
  } else if (detPatch.replaceProps && detPatch.replaceProps.length > 0) {
    nextBp.props = detPatch.replaceProps;
    changeTags.push(`Props: ${detPatch.replaceProps.map((p) => p.type.replace(/_/g, ' ')).join(', ')}`);
  }

  // 4b. Hybrid Uncapped Engine Fields (depthPreset, easing, captionAutoShrink, layers[], customOverride)
  const nextDepthPreset = pickEnum(ai.depthPreset, VALID_DEPTH_PRESETS);
  if (nextDepthPreset) {
    nextBp.depthPreset = nextDepthPreset;
    changeTags.push(`Depth: ${nextDepthPreset.replace(/_/g, ' ')}`);
  }
  const nextEasing = pickEnum(ai.easing, VALID_EASINGS);
  if (nextEasing) {
    nextBp.easing = nextEasing;
  }
  if (typeof ai.captionAutoShrink === 'boolean') {
    nextBp.captionAutoShrink = ai.captionAutoShrink;
  }
  if (typeof ai.holdEndSec === 'number' && Number.isFinite(ai.holdEndSec)) {
    nextBp.holdEndSec = Number(Math.max(0, Math.min(4.0, ai.holdEndSec)).toFixed(3));
  }
  if (typeof ai.hideHud === 'boolean') {
    nextBp.hideHud = ai.hideHud;
  }
  if (typeof ai.hideTitle === 'boolean') {
    nextBp.hideTitle = ai.hideTitle;
  }
  if (typeof ai.captionX === 'number' && Number.isFinite(ai.captionX)) {
    nextBp.captionX = Number(Math.max(0.1, Math.min(0.9, ai.captionX)).toFixed(3));
  }
  if (typeof ai.captionY === 'number' && Number.isFinite(ai.captionY)) {
    nextBp.captionY = Number(Math.max(0.12, Math.min(0.92, ai.captionY)).toFixed(3));
  }
  if (typeof ai.captionWidth === 'number' && Number.isFinite(ai.captionWidth)) {
    nextBp.captionWidth = Number(Math.max(0.3, Math.min(0.96, ai.captionWidth)).toFixed(3));
  }
  const nextCaptionAlign = pickEnum(ai.captionAlign, ['left', 'center', 'right'] as const);
  if (nextCaptionAlign) {
    nextBp.captionAlign = nextCaptionAlign as BlueprintCaptionAlign;
  }
  const nextCaptionVariant = normalizeBlueprintCaptionVariant(ai.captionVariant);
  if (nextCaptionVariant) {
    nextBp.captionVariant = nextCaptionVariant;
  }
  const capBg = sanitizeBlueprintColorValue(ai.captionBgColor, true);
  if (capBg) nextBp.captionBgColor = capBg;
  const capText = sanitizeBlueprintColorValue(ai.captionTextColor, false);
  if (capText) nextBp.captionTextColor = capText;
  const capHi = sanitizeBlueprintColorValue(ai.captionHighlightColor, false);
  if (capHi) nextBp.captionHighlightColor = capHi;
  const capBorder = sanitizeBlueprintColorValue(ai.captionBorderColor, true);
  if (capBorder) nextBp.captionBorderColor = capBorder;
  if (typeof ai.captionBorderRadius === 'number' && Number.isFinite(ai.captionBorderRadius)) {
    nextBp.captionBorderRadius = Number(Math.max(0, Math.min(48, ai.captionBorderRadius)).toFixed(1));
  }
  if (typeof ai.captionFontSize === 'number' && Number.isFinite(ai.captionFontSize)) {
    nextBp.captionFontSize = Number(Math.max(0.65, Math.min(1.6, ai.captionFontSize)).toFixed(2));
  }
  if (typeof ai.hideCaption === 'boolean') {
    nextBp.hideCaption = ai.hideCaption;
  }
  const explicitEmptyLayers = Array.isArray(ai.layers) && ai.layers.length === 0;
  if (explicitEmptyLayers) {
    nextBp.layers = [];
    changeTags.push('Cleared layers');
  } else {
    const aiLayers = sanitizeBlueprintCustomLayers(ai.layers) ?? sanitizeCustomLayers(ai.layers);
    if (aiLayers && aiLayers.length > 0) {
      const mergedLayersBp = deepMergeShotDelta(nextBp, { layers: aiLayers });
      nextBp.layers = mergedLayersBp.layers;
      changeTags.push(`Layers: ${aiLayers.length}`);
    }
  }
  if (isPlainRecord(ai.customOverride) && Object.keys(ai.customOverride).length > 0) {
    const mergedOverrideBp = deepMergeShotDelta(nextBp, {
      customOverride: ai.customOverride as BlueprintShotCustomOverride,
    });
    nextBp.customOverride = mergedOverrideBp.customOverride;
    changeTags.push('Custom 2.5D Override');
  }

  // 5. Camera Move, Angle, Zoom, Focus Target, Lighting Mood, Ambient Effect & Transition
  const nextCam = pickEnum(ai.cameraMove, VALID_CAMERA_MOVES) || detPatch.cameraMove;
  if (nextCam) {
    nextBp.cameraMove = nextCam;
    changeTags.push(`Cam: ${nextCam.replace(/_/g, ' ')}`);
  }
  const nextCamAngle = pickEnum(ai.cameraAngle, VALID_CAMERA_ANGLES) || detPatch.cameraAngle;
  if (nextCamAngle) {
    nextBp.cameraAngle = nextCamAngle;
    changeTags.push(`Angle: ${nextCamAngle.replace(/_/g, ' ')}`);
  }
  const nextCamZoom =
    typeof ai.cameraZoom === 'number' && Number.isFinite(ai.cameraZoom)
      ? Number(Math.max(0.85, Math.min(1.45, ai.cameraZoom)).toFixed(2))
      : detPatch.cameraZoom;
  if (typeof nextCamZoom === 'number') {
    nextBp.cameraZoom = nextCamZoom;
  }
  const nextFocusTarget = pickEnum(ai.focusTarget, VALID_FOCUS_TARGETS) || detPatch.focusTarget;
  if (nextFocusTarget) {
    nextBp.focusTarget = nextFocusTarget;
  }
  const nextLightingMood = pickEnum(ai.lightingMood, VALID_LIGHTING_MOODS) || detPatch.lightingMood;
  if (nextLightingMood) {
    nextBp.lightingMood = nextLightingMood;
    changeTags.push(`Light: ${nextLightingMood.replace(/_/g, ' ')}`);
  }
  const nextAmbientEffect = pickEnum(ai.ambientEffect, VALID_AMBIENT_EFFECTS) || detPatch.ambientEffect;
  if (nextAmbientEffect) {
    nextBp.ambientEffect = nextAmbientEffect;
    changeTags.push(`FX: ${nextAmbientEffect.replace(/_/g, ' ')}`);
  }
  const nextTransition = pickEnum(ai.transition, VALID_TRANSITIONS) || detPatch.transition;
  if (nextTransition) {
    nextBp.transition = nextTransition;
    changeTags.push(`Trans: ${nextTransition.replace(/_/g, ' ')}`);
  }

  // 6. Duration / Pacing
  const aiDur =
    typeof ai.durationSec === 'number' &&
    Number.isFinite(ai.durationSec) &&
    ai.durationSec >= BLUEPRINT_CONTRACT_BOUNDS.durationSec.min &&
    ai.durationSec <= BLUEPRINT_CONTRACT_BOUNDS.durationSec.max
      ? Number(ai.durationSec.toFixed(1))
      : undefined;
  const nextDur = aiDur ?? detPatch.durationSec;
  if (typeof nextDur === 'number') {
    nextBp.durationSec = nextDur;
    changeTags.push(`${nextDur}s`);
  }

  // 7. Checklist items / Comparison labels (NEVER emit empty/placeholder cards)
  if (Array.isArray(ai.items) && ai.items.length > 0) {
    nextBp.items = ai.items
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .slice(0, 5)
      .map((s) => s.trim().slice(0, 64));
  } else if (
    (nextBp.sceneType === 'checklist' || nextBp.sceneType === 'diagram') &&
    (!nextBp.items || nextBp.items.length < 2)
  ) {
    const parts = (scene.narration || scene.caption || '')
      .split(/[।.!?,;\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 3);
    if (parts.length >= 2) {
      nextBp.items = parts.slice(0, 3);
    } else {
      nextBp.sceneType = 'cartoon_story';
    }
  }
  if (typeof ai.leftLabel === 'string' && ai.leftLabel.trim()) {
    nextBp.leftLabel = ai.leftLabel.trim().slice(0, 40);
  }
  if (typeof ai.rightLabel === 'string' && ai.rightLabel.trim()) {
    nextBp.rightLabel = ai.rightLabel.trim().slice(0, 40);
  }
  if (typeof ai.leftText === 'string' && ai.leftText.trim()) {
    nextBp.leftText = ai.leftText.trim().slice(0, 80);
  }
  if (typeof ai.rightText === 'string' && ai.rightText.trim()) {
    nextBp.rightText = ai.rightText.trim().slice(0, 80);
  }
  if (nextBp.sceneType === 'comparison_card' && (!nextBp.leftText || !nextBp.rightText)) {
    nextBp.sceneType = 'cartoon_story';
  }
  if (typeof ai.highlightCallout === 'string' && ai.highlightCallout.trim()) {
    nextBp.highlightCallout = ai.highlightCallout.trim().slice(0, 64);
  }

  // 8. Caption & Narration (strictly preserve narration unless user explicitly requested a script edit)
  const captionExplicitlyCleared =
    (typeof ai.captionText === 'string' && ai.captionText.trim() === '') ||
    (typeof ai.caption === 'string' && ai.caption.trim() === '') ||
    ai.hideCaption === true;
  const nextCaption =
    (typeof ai.captionText === 'string' && ai.captionText.trim() ? ai.captionText.trim() : undefined) ||
    (typeof ai.caption === 'string' && ai.caption.trim() ? ai.caption.trim() : undefined) ||
    detPatch.captionText;
  if (captionExplicitlyCleared && !nextCaption) {
    delete nextBp.captionText;
    nextBp.hideCaption = true;
    changeTags.push('Caption Cleared');
  } else if (nextCaption) {
    nextBp.captionText = nextCaption;
    if (ai.hideCaption !== true) nextBp.hideCaption = false;
    changeTags.push('Caption');
  }

  const nextNarration =
    (typeof ai.narration === 'string' &&
    ai.narration.trim() &&
    ai.narration.trim() !== (scene.narration || '').trim()
      ? ai.narration.trim()
      : undefined) || detPatch.narration;

  const narrationChanged = Boolean(nextNarration && nextNarration !== (scene.narration || '').trim());
  if (narrationChanged && nextNarration) {
    nextBp.narration = nextNarration;
    changeTags.push('Narration');
  }

  const titleExplicitlyCleared =
    (typeof ai.title === 'string' && ai.title.trim() === '') || ai.hideTitle === true;
  const nextTitle =
    (typeof ai.title === 'string' && ai.title.trim() ? ai.title.trim().slice(0, 48) : undefined) ||
    detPatch.title;
  if (titleExplicitlyCleared && !nextTitle) {
    delete nextBp.title;
    nextBp.hideTitle = true;
  } else if (nextTitle) {
    nextBp.title = nextTitle;
    if (ai.hideTitle !== true) nextBp.hideTitle = false;
  }

  const badgeExplicitlyCleared = typeof ai.badge === 'string' && ai.badge.trim() === '';
  const nextBadge =
    (typeof ai.badge === 'string' && ai.badge.trim() ? ai.badge.trim().slice(0, 32) : undefined) ||
    detPatch.badge;
  if (badgeExplicitlyCleared && !nextBadge) {
    delete nextBp.badge;
  } else if (nextBadge) {
    nextBp.badge = nextBadge;
  }

  // 9. Per-shot colors
  const nextCustomAnim = {
    ...(scene.customAnim || {}),
    ...(isHexColor(ai.bgTop) ? { bgTop: ai.bgTop.trim() } : detPatch.bgTop ? { bgTop: detPatch.bgTop } : {}),
    ...(isHexColor(ai.bgBottom)
      ? { bgBottom: ai.bgBottom.trim() }
      : detPatch.bgBottom
        ? { bgBottom: detPatch.bgBottom }
        : {}),
    ...(isHexColor(ai.accent) ? { accent: ai.accent.trim() } : detPatch.accent ? { accent: detPatch.accent } : {}),
    ...(isHexColor(ai.glowColor)
      ? { glowColor: ai.glowColor.trim() }
      : detPatch.glowColor
        ? { glowColor: detPatch.glowColor }
        : {}),
    blueprintShot: nextBp,
    summaryLabel: `AI Patched · ${nextBp.sceneType || 'cartoon_story'}`,
  };

  delete nextCustomAnim.customShotCode;

  const nextScene: StoryboardSceneItem = {
    ...scene,
    camera_move: toValidV3CameraMove(nextBp.cameraMove, scene.camera_move),
    duration_sec: nextBp.durationSec ?? scene.duration_sec,
    durationSec: nextBp.durationSec ?? scene.durationSec,
    caption: captionExplicitlyCleared && !nextCaption ? '' : (nextBp.captionText || scene.caption),
    title: titleExplicitlyCleared && !nextTitle ? '' : (nextBp.title || scene.title),
    kicker: badgeExplicitlyCleared && !nextBadge ? '' : (nextBp.badge || scene.kicker),
    ...(nextBp.speaker ? { speaker: nextBp.speaker } : {}),
    ...(nextBp.speakerCharacterId ? { speakerCharacterId: nextBp.speakerCharacterId } : {}),
    ...(narrationChanged && nextNarration
      ? {
          narration: nextNarration,
          elevenlabs_script: (nextBp.speaker || scene.speaker)
            ? `[${nextBp.speaker || scene.speaker}] ${nextNarration}`
            : nextNarration,
        }
      : {}),
    customAnim: nextCustomAnim,
  };

  return { scene: nextScene, narrationChanged, changeTags };
}

/**
 * Applies an in-app AI Master Blueprint JSON edit (either surgical single-shot / timestamp-range
 * patching or global Master JSON style/format/audio/lighting updates) directly to the active storyboard.
 *
 * Strictly preserves all unaffected shots and keeps voiceover untouched whenever narration did not change.
 */
export async function applyAiMasterBlueprintEdit(params: {
  instruction: string;
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  activeStyle?: CinemaVisualStylePreset | null;
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  forceShotIndex?: number;
  activeShotIndex?: number;
  referenceImage?: StructuredJsonImageAttachment | null;
  signal?: AbortSignal;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<MasterBlueprintAiEditResult> {
  const cleanInstruction = params.instruction.trim();
  const scenes = params.storyboard.scenes || [];
  if (!cleanInstruction) {
    throw new Error(
      'Please describe what you want to change (e.g., "Change only Shot 2 to stickman pointing at a chart in a study room").',
    );
  }

  // 1. Resolve exact target scope (Stage 1 Zero-Waste Semantic & Visual Summary Map Resolution)
  let target: TargetShotResolution =
    typeof params.forceShotIndex === 'number' &&
    params.forceShotIndex >= 0 &&
    params.forceShotIndex < scenes.length
      ? {
          mode: 'surgical_shots',
          shotIndices: [params.forceShotIndex],
          matchedRangeLabel: `Shot #${params.forceShotIndex + 1}`,
          totalDurationSec: computeShotTimeline(scenes).slice(-1)[0]?.endSec || 0,
        }
      : parseTargetShotOrTimestampRange(cleanInstruction, scenes, params.activeShotIndex);

  let semanticLocatorBadge: string | null = null;
  const shouldRunSummaryMapLocator =
    typeof params.forceShotIndex !== 'number' &&
    scenes.length > 1 &&
    (Boolean(params.referenceImage) || target.mode === 'all_shots');

  if (shouldRunSummaryMapLocator) {
    const resolved = await resolveTargetShotViaSummaryMap({
      instruction: cleanInstruction,
      scenes,
      keys: params.keys,
      preferredKeyId: params.preferredKeyId,
      referenceImage: params.referenceImage,
      signal: params.signal,
      onKeyHealthUpdate: params.onKeyHealthUpdate,
    });
    if (resolved) {
      target = resolved.resolution;
      semanticLocatorBadge =
        resolved.resolvedBy === 'vision_summary_map'
          ? '👁️ Vision Shot Match'
          : resolved.resolvedBy === 'semantic_summary_map'
            ? '🧭 Semantic Shot Match'
            : '🎯 Summary Map Match';
    }
  }

  // 2. Deterministic NLP extraction
  const det = parseDeterministicPatches(cleanInstruction);

  // 3. Stage 2: Full-Context Intent-First AI Blueprint Editor (JSON Mode + Anti-Truncation + Multi-Shot Patches + AssetLibrary)
  let aiShotPatch: Record<string, unknown> | null = null;
  const aiShotPatchesByIndex = new Map<number, Record<string, unknown>>();
  let aiAssetLibraryPatch: Partial<BlueprintAssetLibrary> | null = null;
  let aiFullBlueprintShots: Record<string, unknown>[] | null = null;
  let aiAddShots: Array<{ insertAfterIndex?: number; shot: Record<string, unknown> }> = [];
  let aiRemoveShotIndices: number[] = [];
  let aiGlobalPatch: MasterBlueprintGlobalPatch = {};
  let providerLabel = 'OmniFlow Local Blueprint AI';
  let aiSummary: string | null = null;
  let repairedFromTruncation = false;
  let aiErrorMessage: string | null = null;

  const hasRemoteKeys = params.keys.some((k) => k.enabled && k.apiKey.trim().length > 0);
  if (hasRemoteKeys) {
    const timeline = computeShotTimeline(scenes);
    const fullTargetShotsJson = target.shotIndices
      .slice(0, target.mode === 'surgical_shots' ? 4 : 2)
      .map((idx) => {
        const sc = scenes[idx];
        const tm = timeline[idx];
        if (!sc || !tm) return '';
        const bp =
          sc.customAnim?.blueprintShot ||
          storyboardSceneToBlueprintShot(sc, idx, params.brand.visualPreset);
        return `ShotIndex ${idx} (Shot #${idx + 1}, ${formatTimeMMSS(tm.startSec)}-${formatTimeMMSS(tm.endSec)}): ${JSON.stringify(bp)}`;
      })
      .filter(Boolean)
      .join('\n');

    const allShotsManifest = scenes.map((sc, idx) => {
      const tm = timeline[idx];
      const bp = sc.customAnim?.blueprintShot;
      return {
        shotIndex: idx,
        shotNumber: idx + 1,
        time: tm ? `${formatTimeMMSS(tm.startSec)}-${formatTimeMMSS(tm.endSec)}` : undefined,
        background: bp?.background || 'custom',
        backgroundAssetRef: bp?.backgroundAssetRef,
        characters: (bp?.characters || []).map((c) => ({
          id: c.characterId || c.id,
          name: c.name,
          style: c.style,
          pose: c.pose,
          action: c.action,
        })),
        props: (bp?.props || []).map((p) => p.assetRef || p.type),
        caption: (bp?.captionText || sc.caption || sc.narration || '').slice(0, 90),
      };
    });

    const existingLibKeys = {
      backgrounds: Object.keys(params.storyboard.assetLibrary?.backgrounds || {}),
      characters: Object.keys(params.storyboard.assetLibrary?.characters || {}),
      props: Object.keys(params.storyboard.assetLibrary?.props || {}),
    };

    const compactAssets = extractBlueprintAssetsManifest({
      storyboard: params.storyboard,
      brand: params.brand,
      activeStyle: params.activeStyle,
    });

    const savedLibraryChars = summarizeCustomCharacterLibraryForPrompt();
    const savedLibraryNote =
      savedLibraryChars.length > 0
        ? `\n9. SAVED CUSTOM CHARACTER LIBRARY (reference by base characterId; engine auto-selects matching pose & audio-synced speaking frame): ${savedLibraryChars
            .map(
              (c) =>
                `"${c.characterId}" (${c.name}, scale ${c.defaultScale}${c.poses.length > 0 ? `, poses: ${c.poses.join('/')}` : ''})`,
            )
            .join(', ')}`
        : '';

    const compactContractBlock = buildCompactContractPromptBlock();
    const systemPrompt = `You are OmniFlow Master Video & Scene Blueprint (omniflow-master-blueprint-v4) AI JSON Editor.
Understand the user's Hindi, Hinglish, or English creative intent deeply and output a COMPLETE, VALID JSON edit payload that accurately updates the exact shots, reusable assetLibrary, or full blueprint requested.

${compactContractBlock}

CRITICAL INTENT-FIRST, CUSTOM-FIRST & ANTI-PRESET RULES:
1. Return ONLY raw valid JSON (no markdown fences, no prose).
2. ZERO UNSOLICITED PRESET BIAS: NEVER insert "vedic_acharya", "temple", or generic canned presets unless the user's request is explicitly about Vedic astrology/spiritual topics! Default to background: "blank_canvas" + canvasGradient + layered backgroundShapes[], style: "custom" articulated characters (customShapes + autoLimbs: true + partRole), and type: "custom" props in "assetLibraryPatch" referenced via backgroundAssetRef / assetRef.
3. PRESERVE UNCHANGED DATA & _aiBuilderContract: Keep "schemaVersion": "omniflow-master-blueprint-v4" and all untouched shots[], x, y, scale, customShapes, partRole, and durationSec intact! Omit fields the user did NOT ask to change. NEVER rewrite "narration" unless the user explicitly asked to change spoken script text.
4. EXPLICIT CLEARING: If the user asks to remove/clear characters, props, background shapes, layers, or text overlays, explicitly output empty arrays/strings ("characters": [], "props": [], "backgroundShapes": [], "layers": [], "badge": "", "title": "", "captionText": "").
   - SCRIPT-DRIVEN TEXT & PILLS: Derive every badge, title, callout, or custom backgroundShapes pill+text pair directly from that shot's actual narration/dialogueTurns beat — NEVER inject generic/stale preset labels ("KEY INSIGHT", "KEY STEPS", "SCENE FOCUS", "Shot 1"). Omit or leave badge/title empty ("") when a shot is cleaner without overlays, and place any custom pill+text pairs in open canvas space adapted to 9:16 vs 16:9 (inside safe margins, clear of top headers y>=18, above captions y<=78 & bottom HUD y<88, clear of characters/props/cards).
5. MULTI-SHOT & FULL-VIDEO EDITING:
   - Single-shot or uniform edit -> use "shotPatch".
   - Distinct edits across multiple shots -> use "shotPatches": [{ "shotIndex": 0, "patch": { ... } }] (0-based shotIndex matching ALL_SHOTS_MANIFEST).
   - Reusable bespoke assets -> define in "assetLibraryPatch": { "backgrounds": {...}, "characters": {...}, "props": {...}, "media": {...}, "fonts": {...} } and link via backgroundAssetRef / assetRef / "#/assetLibrary/media/<id>".
   - Add/remove shots -> use "addShots": [{ "insertAfterIndex": 1, "shot": { ... } }] and/or "removeShotIndices": [2].
   - Complete redesign -> use "fullBlueprint": { "assetLibrary": {...}, "shots": [...] } preserving narration unless script change was requested.
   - Global style/format/audio/caption -> use "globalPatch".
6. ORIGINALITY, LAYERING & CREATIVE FREEDOM:
   - 100% original non-trademarked designs. Rich casts (up to ${BLUEPRINT_CONTRACT_BOUNDS.maxCharactersPerShot} chars, ${BLUEPRINT_CONTRACT_BOUNDS.maxPropsPerShot} props) encouraged.
   - Multi-speaker scenes: use shot.dialogueTurns[] ([{ "speakerId", "text", "emotion", "voicePitch", "voiceRate", "pauseAfterSec" }]).
   - Custom camera paths: use shot.cameraKeyframes[] ([{ "t": 0, "x": 50, "y": 50, "zoom": 1.0, "rotationDeg": 0 }]).
   - Prop sockets & physics: use prop.attachTo ({ "characterId", "socket": "rightHandSocket"|"leftHandSocket"|"headSocket"|"backSocket"|"chestSocket", "offsetX", "offsetY", "rotateWithLimb" }) and prop.trajectory ({ "kind": "arc"|"linear"|"homing", "to": { "x": 0.8, "y": 0.5 }, "arcHeight": 0.24, "spinDegPerSec": 360 }).
   - Large props ("car"|"suv"|"doorway"|"house"|"tree"|"bed"|"table"|"shop_counter") use scale 1.8–3.0; use layer:"front_overlay" ONLY for enclosure props with character.insideProp:true.
   - Non-humanoid creatures (dragons/animals/mechs): set autoLimbs:false with angular polygon/path anatomy (snout/jaw/horns/left_wing/right_wing/tail).
   - Waterline rule: keep standing/walking characters & land props on dry shore/boat/bridge when water exists; set inWater:true or action:"swimming" when submerged, and walkOnWater:true / floating:true ONLY for explicit divine/superhero scenes.
7. VALID ENUMS:
   - sceneType: "cartoon_story"|"comparison_card"|"checklist"|"diagram"|"vedic_frame"|"custom_frame"|"custom"
   - character.style: "custom"|"illustrated"|"cartoon"|"anime"|"chibi"|"stickman"|"corporate_flat"|"sketch_doodle"
   - character.action: "speaking"|"walking"|"pointing"|"thinking"|"explaining"|"meditating"|"waving"|"celebrating"|"idle"|"driving"|"throwing"|"reading"|"working_laptop"|"action_pose"|"flying"|"namaste"|"turning"|"spinning"|"jumping"|"swimming"
   - character.pose: "standing"|"seated"|"meditating"|"side_profile"|"back_view"|"dynamic" | facing: "front"|"left"|"right"|"back"
   - facialExpression: "neutral"|"happy"|"laughing"|"shocked"|"angry"|"sad"|"focused"|"confident" | handGesture: "none"|"pointing"|"explaining"|"namaste"|"thumbs_up"|"thinking_chin"|"holding_prop"
   - transition: "cut"|"smooth_fade"|"slide_left"|"zoom_through"|"flash_impact"|"wipe_right"|"wipe_up"|"iris_circle"|"whip_pan"|"glitch_cut"|"blur_dissolve"|"light_leak"|"zoom_blur"
   - cameraMove: "zoom_in"|"zoom_out"|"pan_left"|"pan_right"|"beat_pulse"|"orbit360" | cameraAngle: "eye_level"|"top_bird_eye"|"high_angle"|"low_angle_hero"|"dutch_tilt"|"orbit360"|"wide"|"medium"|"close_up"|"low_angle"|"over_shoulder" (plus optional pitchDeg -45..60, rollDeg -25..25, fromOrbitDeg, toOrbitDeg, targetX, targetY)
   - lightingMood: "auto"|"daylight"|"golden_hour"|"dramatic_night"|"neon"|"divine_glow" | depthPreset: "flat_2d"|"subtle_parallax"|"cinema_25d"|"deep_diorama"|"isometric_stage"
   - ambientEffect: "none"|"sun_dust"|"rain"|"snow"|"sparks"|"petals"|"speed_lines"|"flower_shower"|"lightning"|"fireflies"|"divine_aura"|"confetti"|"mist"
   - CINEMATIC DIRECTION (use actively so videos feel alive, NEVER flat): set renderMode: "volumetric_25d", lighting: { glowIntensity: 1.0-1.4, volumetricLayers: 2-4 }, rimLightIntensity (0.65-1.0), depthOfField: { focusZ: 0, blurPx: 3.5-5.5 } (include foreground silhouettes at zIndex >= 50 or parallaxSpeed >= 0.9 for bokeh depth!), varied cameraKeyframes[] with dramatic zoom/angle shifts (1.0 -> 1.32, low_angle/dutch_tilt/close_up), ambient particleEmitters[], synced sfx ("thunder" with lightning, "whoosh" on cuts/jumps, "temple_bell", "impact_boom"), and subtle customOverride.colorGrade.${savedLibraryNote}

Output JSON schema (include ONLY the top-level keys needed for the user's request):
{
  "summary": "Short 1-sentence summary of the exact edit",
  "assetLibraryPatch": { "backgrounds": {}, "characters": {}, "props": {} },
  "shotPatch": { ...single shot delta when editing 1 shot or applying the same delta to target shots... },
  "shotPatches": [{ "shotIndex": 0, "patch": { ...per-shot delta... } }],
  "addShots": [{ "insertAfterIndex": 0, "shot": { ...new shot spec... } }],
  "removeShotIndices": [],
  "fullBlueprint": { "assetLibrary": {}, "shots": [] },
  "globalPatch": {
    "style": { "name": "...", "primaryBg": "#...", "secondaryBg": "#...", "accentGlow": "#..." },
    "lighting": { "glowIntensity": 1.15, "volumetricLayers": 3 },
    "captionStyle": { "pillStyle": "glass_cinema" },
    "format": { "aspectRatio": "9:16", "resolution": "1080p", "fps": 30 },
    "audio": { "voiceMode": "hi_madhur_male", "bgmMode": "cinematic_rise" }
  }
}`;

    const userPrompt = `Target Scope: ${target.mode} (${target.matchedRangeLabel || 'storyboard'}) | Total Shots: ${scenes.length}
EXISTING_ASSET_LIBRARY_KEYS: ${JSON.stringify(existingLibKeys)}
ASSETS_MANIFEST: ${JSON.stringify(compactAssets)}
ALL_SHOTS_MANIFEST: ${JSON.stringify(allShotsManifest)}
${fullTargetShotsJson ? `TARGET_SHOT_DETAILS:\n${fullTargetShotsJson}` : ''}
User Instruction: ${cleanInstruction}${params.referenceImage ? '\n[Reference screenshot attached — match visual fix accurately to the target shot.]' : ''}`;

    try {
      const aiRes = await generateStructuredJsonWithAiFallback({
        systemPrompt,
        userPrompt,
        keys: params.keys,
        preferredKeyId: params.preferredKeyId,
        requireVision: Boolean(params.referenceImage),
        imageAttachment: params.referenceImage,
        maxRetriesPerKey: 2,
        jsonMode: true,
        maxOutputTokens: 16384,
        timeoutMs: 55_000,
        validateSchema: validateShotDeltaResponse,
        signal: params.signal,
        onKeyHealthUpdate: params.onKeyHealthUpdate,
      });
      if (aiRes) {
        providerLabel = `${aiRes.providerLabel} (${aiRes.modelUsed})`;
        repairedFromTruncation = Boolean(aiRes.repairedFromTruncation);
        if (typeof aiRes.parsed.summary === 'string' && aiRes.parsed.summary.trim()) {
          aiSummary = aiRes.parsed.summary.trim().slice(0, 180);
        }
        if (isPlainRecord(aiRes.parsed.shotPatch)) {
          aiShotPatch = aiRes.parsed.shotPatch;
        }
        if (Array.isArray(aiRes.parsed.shotPatches)) {
          for (const rawEntry of aiRes.parsed.shotPatches) {
            if (!isPlainRecord(rawEntry)) continue;
            const rawIdx = rawEntry.shotIndex ?? rawEntry.index;
            if (typeof rawIdx !== 'number' || !Number.isFinite(rawIdx)) continue;
            const idx = Math.round(rawIdx);
            if (idx < 0 || idx >= scenes.length) continue;
            const patchObj = isPlainRecord(rawEntry.patch) ? rawEntry.patch : rawEntry;
            aiShotPatchesByIndex.set(idx, patchObj);
          }
        }
        const rawLibPatch =
          aiRes.parsed.assetLibraryPatch ??
          aiRes.parsed.assetLibrary ??
          (isPlainRecord(aiRes.parsed.fullBlueprint)
            ? (aiRes.parsed.fullBlueprint as Record<string, unknown>).assetLibrary
            : undefined);
        aiAssetLibraryPatch = sanitizeAssetLibraryPatch(rawLibPatch);

        const rawFullShots =
          isPlainRecord(aiRes.parsed.fullBlueprint) &&
          Array.isArray((aiRes.parsed.fullBlueprint as Record<string, unknown>).shots)
            ? ((aiRes.parsed.fullBlueprint as Record<string, unknown>).shots as unknown[])
            : Array.isArray(aiRes.parsed.shots)
              ? (aiRes.parsed.shots as unknown[])
              : null;
        if (rawFullShots && rawFullShots.length > 0) {
          const validFull = rawFullShots.filter((s): s is Record<string, unknown> => isPlainRecord(s));
          if (validFull.length > 0) aiFullBlueprintShots = validFull;
        }

        if (Array.isArray(aiRes.parsed.addShots)) {
          aiAddShots = aiRes.parsed.addShots
            .filter((item): item is Record<string, unknown> => isPlainRecord(item))
            .map((item) => ({
              insertAfterIndex:
                typeof item.insertAfterIndex === 'number' && Number.isFinite(item.insertAfterIndex)
                  ? Math.round(item.insertAfterIndex)
                  : undefined,
              shot: isPlainRecord(item.shot) ? item.shot : item,
            }))
            .slice(0, 12);
        }

        if (Array.isArray(aiRes.parsed.removeShotIndices)) {
          aiRemoveShotIndices = Array.from(
            new Set(
              aiRes.parsed.removeShotIndices
                .map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : -1))
                .filter((n) => n >= 0 && n < scenes.length),
            ),
          );
        }

        if (isPlainRecord(aiRes.parsed.globalPatch)) {
          const gp = aiRes.parsed.globalPatch;
          if (isPlainRecord(gp.style)) {
            const st = gp.style;
            const cleanStyle: NonNullable<MasterBlueprintGlobalPatch['style']> = {};
            if (typeof st.name === 'string' && st.name.trim()) cleanStyle.name = st.name.trim().slice(0, 48);
            if (isHexColor(st.primaryBg)) cleanStyle.primaryBg = st.primaryBg.trim();
            if (isHexColor(st.secondaryBg)) cleanStyle.secondaryBg = st.secondaryBg.trim();
            if (isHexColor(st.accentGlow)) cleanStyle.accentGlow = st.accentGlow.trim();
            if (typeof st.artDirectionNote === 'string' && st.artDirectionNote.trim()) {
              cleanStyle.artDirectionNote = st.artDirectionNote.trim().slice(0, 180);
            }
            if (Object.keys(cleanStyle).length > 0) aiGlobalPatch.style = cleanStyle;
          }
          if (isPlainRecord(gp.lighting)) {
            const cleanLighting: NonNullable<MasterBlueprintGlobalPatch['lighting']> = {};
            const glow = gp.lighting.glowIntensity;
            if (typeof glow === 'number' && Number.isFinite(glow)) {
              cleanLighting.glowIntensity = Math.max(0.2, Math.min(1.8, glow));
            }
            const volLayers = gp.lighting.volumetricLayers;
            if (typeof volLayers === 'number' && Number.isFinite(volLayers)) {
              cleanLighting.volumetricLayers = Math.max(0, Math.min(6, Math.round(volLayers)));
            }
            if (Object.keys(cleanLighting).length > 0) aiGlobalPatch.lighting = cleanLighting;
          }
          if (isPlainRecord(gp.captionStyle)) {
            const ps = pickEnum(gp.captionStyle.pillStyle, VALID_PILL_STYLES);
            if (ps) aiGlobalPatch.captionStyle = { pillStyle: ps };
          }
          if (isPlainRecord(gp.format)) {
            const fm = gp.format;
            const cleanFmt: NonNullable<MasterBlueprintGlobalPatch['format']> = {};
            const ratio = pickEnum(fm.aspectRatio, ['9:16', '4:5', '1:1', '16:9'] as const);
            if (ratio) cleanFmt.aspectRatio = ratio;
            const res = pickEnum(fm.resolution, ['720p', '1080p'] as const);
            if (res) cleanFmt.resolution = res;
            if (fm.fps === 30 || fm.fps === 60) cleanFmt.fps = fm.fps;
            if (Object.keys(cleanFmt).length > 0) aiGlobalPatch.format = cleanFmt;
          }
          if (isPlainRecord(gp.audio)) {
            const au = gp.audio;
            const cleanAudio: NonNullable<MasterBlueprintGlobalPatch['audio']> = {};
            const vm = pickEnum(au.voiceMode, [
              'hi_madhur_male',
              'hi_swara_natural',
              'hi_dialogue_swara_madhur',
            ] as const);
            if (vm) cleanAudio.voiceMode = vm;
            const bm = pickEnum(au.bgmMode, VALID_BGM_MODES);
            if (bm) cleanAudio.bgmMode = bm;
            if (typeof au.cinemaSfx === 'boolean') cleanAudio.cinemaSfx = au.cinemaSfx;
            if (Object.keys(cleanAudio).length > 0) aiGlobalPatch.audio = cleanAudio;
          }
        }
      } else {
        aiErrorMessage = 'AI model did not return a valid Master Blueprint JSON patch.';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      aiErrorMessage = err instanceof Error ? err.message : 'AI Blueprint edit request failed.';
    }
  }

  const hasDetShotChanges = Object.keys(det.shotPatch).length > 0;
  const hasDetGlobalChanges = Object.keys(det.globalPatch).length > 0;
  const hasAnyAiChanges =
    Boolean(aiShotPatch) ||
    aiShotPatchesByIndex.size > 0 ||
    Boolean(aiAssetLibraryPatch) ||
    Boolean(aiFullBlueprintShots && aiFullBlueprintShots.length > 0) ||
    aiAddShots.length > 0 ||
    aiRemoveShotIndices.length > 0 ||
    Object.keys(aiGlobalPatch).length > 0;

  if (hasRemoteKeys && !hasAnyAiChanges && !hasDetShotChanges && !hasDetGlobalChanges) {
    throw new Error(
      aiErrorMessage ||
        'AI could not generate a valid Master Blueprint JSON update. Try rephrasing or check your active API key.',
    );
  }

  // 4. Merge global patches
  const mergedGlobalPatch: MasterBlueprintGlobalPatch = {
    ...(aiGlobalPatch.style || det.globalPatch.style
      ? { style: { ...(aiGlobalPatch.style || {}), ...(det.globalPatch.style || {}) } }
      : {}),
    ...(aiGlobalPatch.lighting || det.globalPatch.lighting
      ? { lighting: { ...(aiGlobalPatch.lighting || {}), ...(det.globalPatch.lighting || {}) } }
      : {}),
    ...(aiGlobalPatch.captionStyle || det.globalPatch.captionStyle
      ? {
          captionStyle: {
            ...(aiGlobalPatch.captionStyle || {}),
            ...(det.globalPatch.captionStyle || {}),
          },
        }
      : {}),
    ...(aiGlobalPatch.format || det.globalPatch.format
      ? { format: { ...(aiGlobalPatch.format || {}), ...(det.globalPatch.format || {}) } }
      : {}),
    ...(aiGlobalPatch.audio || det.globalPatch.audio
      ? { audio: { ...(aiGlobalPatch.audio || {}), ...(det.globalPatch.audio || {}) } }
      : {}),
  };
  const hasGlobalPatch = Object.keys(mergedGlobalPatch).length > 0;

  // 4b. Merge reusable assetLibrary updates cleanly
  let nextAssetLibrary: BlueprintAssetLibrary | undefined = params.storyboard.assetLibrary
    ? {
        ...(params.storyboard.assetLibrary.backgrounds
          ? { backgrounds: { ...params.storyboard.assetLibrary.backgrounds } }
          : {}),
        ...(params.storyboard.assetLibrary.characters
          ? { characters: { ...params.storyboard.assetLibrary.characters } }
          : {}),
        ...(params.storyboard.assetLibrary.props
          ? { props: { ...params.storyboard.assetLibrary.props } }
          : {}),
      }
    : undefined;
  const assetLibraryUpdated = Boolean(aiAssetLibraryPatch);
  if (aiAssetLibraryPatch) {
    nextAssetLibrary = {
      ...(nextAssetLibrary || {}),
      ...(aiAssetLibraryPatch.backgrounds
        ? {
            backgrounds: {
              ...(nextAssetLibrary?.backgrounds || {}),
              ...aiAssetLibraryPatch.backgrounds,
            },
          }
        : {}),
      ...(aiAssetLibraryPatch.characters
        ? {
            characters: {
              ...(nextAssetLibrary?.characters || {}),
              ...aiAssetLibraryPatch.characters,
            },
          }
        : {}),
      ...(aiAssetLibraryPatch.props
        ? {
            props: {
              ...(nextAssetLibrary?.props || {}),
              ...aiAssetLibraryPatch.props,
            },
          }
        : {}),
    };
  }

  // 5. Apply fullBlueprint / heterogeneous shotPatches[] / surgical target.shotIndices / addShots / removeShotIndices
  let narrationChanged = false;
  const collectedTags: string[] = [];
  const patchedIndicesSet = new Set<number>();

  const buildSeedScene = (rawShot: Record<string, unknown>, _shotIdx: number): StoryboardSceneItem => {
    const hasExplicitEmptyCaption =
      (typeof rawShot.captionText === 'string' && rawShot.captionText.trim() === '') ||
      (typeof rawShot.caption === 'string' && rawShot.caption.trim() === '') ||
      rawShot.hideCaption === true;
    const narration =
      typeof rawShot.narration === 'string' && rawShot.narration.trim()
        ? rawShot.narration.trim()
        : typeof rawShot.captionText === 'string' && rawShot.captionText.trim()
          ? rawShot.captionText.trim()
          : '';
    const caption = hasExplicitEmptyCaption
      ? ''
      : typeof rawShot.captionText === 'string' && rawShot.captionText.trim()
        ? rawShot.captionText.trim()
        : narration;
    const dur =
      typeof rawShot.durationSec === 'number' && Number.isFinite(rawShot.durationSec)
        ? Math.max(
            BLUEPRINT_CONTRACT_BOUNDS.durationSec.min,
            Math.min(BLUEPRINT_CONTRACT_BOUNDS.durationSec.max, rawShot.durationSec),
          )
        : 4.5;
    const title =
      typeof rawShot.title === 'string' && rawShot.title.trim()
        ? rawShot.title.trim()
        : '';
    const explicitBadge = typeof rawShot.badge === 'string' && rawShot.badge.trim() ? rawShot.badge.trim() : '';
    return {
      scene_type: scenes[0]?.scene_type || 'cosmic_hook',
      camera_move: 'zoom_in',
      duration_sec: dur,
      durationSec: dur,
      kicker: explicitBadge,
      title,
      caption,
      narration,
      elevenlabs_script: narration,
      houses: [],
      accent_keyword: scenes[0]?.accent_keyword || 'gold',
      visual:
        typeof rawShot.customScenePrompt === 'string' && rawShot.customScenePrompt.trim()
          ? rawShot.customScenePrompt.trim()
          : title || narration.slice(0, 64),
      slices: [],
    };
  };

  let nextScenes: StoryboardSceneItem[];
  if (aiFullBlueprintShots && aiFullBlueprintShots.length > 0) {
    nextScenes = aiFullBlueprintShots.map((rawShot, idx) => {
      const baseScene: StoryboardSceneItem = scenes[idx] || buildSeedScene(rawShot, idx);
      const res = mergeSingleShotWithPatch({
        scene: baseScene,
        index: idx,
        totalScenes: aiFullBlueprintShots!.length,
        brand: params.brand,
        activeStyle: params.activeStyle,
        detPatch: det.shotPatch,
        aiShotPatch: rawShot,
      });
      if (res.narrationChanged || !scenes[idx]) narrationChanged = true;
      patchedIndicesSet.add(idx);
      for (const tag of res.changeTags) {
        if (!collectedTags.includes(tag)) collectedTags.push(tag);
      }
      return res.scene;
    });
  } else {
    const targetSet = new Set(target.shotIndices);
    nextScenes = scenes.map((sc, idx) => {
      const explicitPerShotPatch = aiShotPatchesByIndex.get(idx);
      const shouldPatchViaScope =
        target.mode !== 'global_only' &&
        targetSet.has(idx) &&
        (Boolean(aiShotPatch) || hasDetShotChanges || aiShotPatchesByIndex.size === 0);

      if (!explicitPerShotPatch && !shouldPatchViaScope) {
        return sc; // STRICT SURGICAL INVARIANT: untouched shots are never modified!
      }
      const res = mergeSingleShotWithPatch({
        scene: sc,
        index: idx,
        totalScenes: scenes.length,
        brand: params.brand,
        activeStyle: params.activeStyle,
        detPatch: shouldPatchViaScope ? det.shotPatch : {},
        aiShotPatch: explicitPerShotPatch || aiShotPatch,
      });
      if (res.narrationChanged) narrationChanged = true;
      patchedIndicesSet.add(idx);
      for (const tag of res.changeTags) {
        if (!collectedTags.includes(tag)) collectedTags.push(tag);
      }
      return res.scene;
    });

    // Optional shot removals (keep at least 1 shot)
    if (aiRemoveShotIndices.length > 0 && aiRemoveShotIndices.length < nextScenes.length) {
      const removeSet = new Set(aiRemoveShotIndices);
      nextScenes = nextScenes.filter((_, i) => !removeSet.has(i));
      narrationChanged = true;
      collectedTags.push(`Removed ${aiRemoveShotIndices.length} shot${aiRemoveShotIndices.length > 1 ? 's' : ''}`);
    }

    // Optional shot additions
    if (aiAddShots.length > 0) {
      let insertedOffset = 0;
      for (const entry of aiAddShots) {
        const rawShot = entry.shot;
        const insertIdx =
          typeof entry.insertAfterIndex === 'number'
            ? Math.max(0, Math.min(nextScenes.length, entry.insertAfterIndex + 1 + insertedOffset))
            : nextScenes.length;
        const seedScene = buildSeedScene(rawShot, insertIdx);
        const res = mergeSingleShotWithPatch({
          scene: seedScene,
          index: insertIdx,
          totalScenes: nextScenes.length + 1,
          brand: params.brand,
          activeStyle: params.activeStyle,
          detPatch: {},
          aiShotPatch: rawShot,
        });
        nextScenes.splice(insertIdx, 0, res.scene);
        patchedIndicesSet.add(insertIdx);
        insertedOffset += 1;
        narrationChanged = true;
      }
      collectedTags.push(`Added ${aiAddShots.length} shot${aiAddShots.length > 1 ? 's' : ''}`);
    }
  }

  // If assetLibrary was updated, expand any matching assetRef / backgroundAssetRef onto blueprintShots
  // so live preview renders newly forged custom assets immediately while keeping root assetLibrary intact.
  if (nextAssetLibrary) {
    const bpShots = nextScenes.map(
      (sc, idx) => sc.customAnim?.blueprintShot || storyboardSceneToBlueprintShot(sc, idx, params.brand.visualPreset),
    );
    const resolvedShots = resolveBlueprintAssetLibraryShots(bpShots, nextAssetLibrary);
    nextScenes = nextScenes.map((sc, idx) => ({
      ...sc,
      customAnim: {
        ...(sc.customAnim || {}),
        blueprintShot: resolvedShots[idx],
      },
    }));
  }

  const finalPatchedIndices = Array.from(patchedIndicesSet).sort((a, b) => a - b);

  const rawNextStoryboard: NormalizedStoryboardDoc = {
    ...params.storyboard,
    scenes: nextScenes,
    ...(nextAssetLibrary ? { assetLibrary: nextAssetLibrary } : {}),
    ...(narrationChanged
      ? {
          narration: nextScenes.map((s) => s.narration).join(' '),
          elevenlabs_script: nextScenes
            .map((s) => s.elevenlabs_script || s.narration)
            .join(' [pause] '),
        }
      : {}),
  };
  let nextStoryboard = sanitizeAndNormalizeBlueprint(rawNextStoryboard, {
    aspectRatio: '9:16',
    hasLockedExternalAudio: !narrationChanged,
  }).normalized;

  // Validator-guided auto-fix & single-turn self-repair loop (catches broken $refs, malformed shapes, invalid enums)
  const postSchemaCheck = validateAndAutoFixBlueprint(nextStoryboard, {
    refreshContract: true,
    stripLegacyBloatHeaders: true,
  });
  let validatorSelfRepaired = false;
  if (postSchemaCheck.errors.length > 0 && hasRemoteKeys) {
    const repaired = await repairBlueprintWithValidatorFeedback({
      storyboard: nextStoryboard,
      errors: postSchemaCheck.errors,
      keys: params.keys,
      preferredKeyId: params.preferredKeyId,
      signal: params.signal,
      onKeyHealthUpdate: params.onKeyHealthUpdate,
    });
    if (repaired.repaired) {
      nextStoryboard = sanitizeAndNormalizeBlueprint(repaired.storyboard, {
        aspectRatio: '9:16',
        hasLockedExternalAudio: !narrationChanged,
      }).normalized;
      validatorSelfRepaired = true;
    }
  }

  const isSurgicalPatch =
    !aiFullBlueprintShots &&
    aiAddShots.length === 0 &&
    aiRemoveShotIndices.length === 0 &&
    finalPatchedIndices.length > 0 &&
    finalPatchedIndices.length < nextScenes.length;

  const badges: string[] = [];
  if (validatorSelfRepaired) {
    badges.push('🛡️ Validator Self-Repaired');
  }
  if (semanticLocatorBadge) {
    badges.push(semanticLocatorBadge);
  }
  if (assetLibraryUpdated) {
    badges.push('🧩 Asset Library Updated');
  }
  if (repairedFromTruncation) {
    badges.push('🩹 Repaired Truncated JSON');
  }
  if (aiFullBlueprintShots) {
    badges.push(`🎬 Rebuilt Full Blueprint (${nextScenes.length} Shots)`);
  } else if (isSurgicalPatch) {
    badges.push(
      `🎯 Surgical Patch: ${
        finalPatchedIndices.length === 1
          ? `Shot #${finalPatchedIndices[0] + 1}`
          : target.matchedRangeLabel || `${finalPatchedIndices.length} Shots`
      }`,
    );
  } else if (finalPatchedIndices.length === 0 && hasGlobalPatch) {
    badges.push('🎨 Master Blueprint Global Update');
  } else {
    badges.push(`🎬 Updated ${finalPatchedIndices.length || nextScenes.length} Shots`);
  }
  if (!narrationChanged) {
    badges.push('🎙️ Voiceover Preserved');
  }
  badges.push(...collectedTags.slice(0, 4));
  if (mergedGlobalPatch.style?.accentGlow) badges.push(`Color ${mergedGlobalPatch.style.accentGlow}`);
  if (mergedGlobalPatch.format?.aspectRatio) badges.push(`Format ${mergedGlobalPatch.format.aspectRatio}`);
  if (mergedGlobalPatch.audio?.voiceMode) badges.push('Voice updated');
  if (mergedGlobalPatch.audio?.bgmMode) badges.push(`BGM: ${mergedGlobalPatch.audio.bgmMode}`);

  const shotListLabel =
    finalPatchedIndices.length === 1
      ? `Shot #${finalPatchedIndices[0] + 1}`
      : finalPatchedIndices.length > 1 && isSurgicalPatch
        ? `Shots ${finalPatchedIndices.map((i) => `#${i + 1}`).join(', ')}`
        : target.matchedRangeLabel || 'Master Blueprint';

  const summary =
    aiSummary ||
    (aiFullBlueprintShots
      ? `Rebuilt Master Blueprint across ${nextScenes.length} shots${
          assetLibraryUpdated ? ' with custom assetLibrary' : ''
        } — ready in live preview & Download Master JSON.`
      : isSurgicalPatch
        ? `Surgically patched ${shotListLabel}${
            target.matchedRangeLabel && !target.matchedRangeLabel.startsWith('Shot')
              ? ` (${target.matchedRangeLabel})`
              : ''
          }${collectedTags.length > 0 ? ` [${collectedTags.slice(0, 3).join(' · ')}]` : ''} — all other ${
            Math.max(0, nextScenes.length - finalPatchedIndices.length)
          } shot${nextScenes.length - finalPatchedIndices.length === 1 ? '' : 's'} & existing voiceover preserved untouched.`
        : finalPatchedIndices.length === 0 && hasGlobalPatch
          ? `Updated Master Blueprint global settings (${badges.slice(1).join(' · ') || 'style/format'}) — all ${nextScenes.length} shots & voiceover preserved.`
          : `Updated Master Blueprint across ${finalPatchedIndices.length || nextScenes.length} shots${
              collectedTags.length > 0 ? ` (${collectedTags.slice(0, 3).join(' · ')})` : ''
            } — ready in live preview & Download Master JSON.`);

  return {
    storyboard: nextStoryboard,
    patchedShotIndices: finalPatchedIndices,
    isSurgicalPatch,
    narrationChanged,
    globalPatches: mergedGlobalPatch,
    hasGlobalPatch,
    matchedRangeLabel: target.matchedRangeLabel,
    summary,
    badges: Array.from(new Set(badges)),
    providerLabel,
    ...(repairedFromTruncation ? { repairedFromTruncation: true } : {}),
    ...(assetLibraryUpdated ? { assetLibraryUpdated: true } : {}),
  };
}

/**
 * Validator-Guided Single-Pass AI Self-Repair Loop:
 * Feeds ONLY the exact failing schema diagnostic paths + compact `_aiBuilderContract` back
 * to the LLM so broken `$ref` links, malformed `arc`/`ellipse`/`polygon` shapes, or invalid
 * enums are repaired surgically in one fast turn without rewriting unrelated shots.
 */
export async function repairBlueprintWithValidatorFeedback(params: {
  storyboard: NormalizedStoryboardDoc;
  errors: BlueprintDiagnosticItem[];
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  signal?: AbortSignal;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<{ storyboard: NormalizedStoryboardDoc; repaired: boolean; remainingErrors: number }> {
  const activeKeys = params.keys.filter((k) => k.enabled && k.apiKey.trim().length > 0);
  if (activeKeys.length === 0 || params.errors.length === 0) {
    return { storyboard: params.storyboard, repaired: false, remainingErrors: params.errors.length };
  }

  // Extract affected 0-based shot indices from diagnostic paths like "$.shots[2].characters[0]..."
  const affectedShotSet = new Set<number>();
  for (const err of params.errors) {
    const m = err.path.match(/(?:shots|scenes)\[(\d+)\]/i);
    if (m) {
      const idx = parseInt(m[1], 10);
      if (idx >= 0 && idx < params.storyboard.scenes.length) {
        affectedShotSet.add(idx);
      }
    }
  }
  const affectedIndices =
    affectedShotSet.size > 0
      ? Array.from(affectedShotSet).sort((a, b) => a - b).slice(0, 4)
      : params.storyboard.scenes.length > 0
        ? [0]
        : [];

  const targetShotsPayload = affectedIndices.map((idx) => ({
    shotIndex: idx,
    blueprint: params.storyboard.scenes[idx]?.customAnim?.blueprintShot || {},
  }));
  const errorLines = params.errors
    .slice(0, 12)
    .map((e, i) => `${i + 1}. [${e.code}] ${e.path}: ${e.message}`)
    .join('\n');

  const systemPrompt = `You are OmniFlow Strict Schema Validator Self-Repair Agent.
Fix ONLY the exact schema errors listed below using the unified _aiBuilderContract rules.
${buildCompactContractPromptBlock()}
Return ONLY valid raw JSON (no markdown fences):
{
  "shotPatches": [{ "shotIndex": 0, "patch": { ...repaired blueprint fields only... } }],
  "assetLibraryPatch": { "backgrounds": {}, "characters": {}, "props": {}, "media": {}, "fonts": {} }
}`;

  const userPrompt = `SCHEMA ERRORS TO REPAIR:
${errorLines}

EXISTING ASSET KEYS: ${JSON.stringify({
    backgrounds: Object.keys(params.storyboard.assetLibrary?.backgrounds || {}),
    characters: Object.keys(params.storyboard.assetLibrary?.characters || {}),
    props: Object.keys(params.storyboard.assetLibrary?.props || {}),
    media: Object.keys(params.storyboard.assetLibrary?.media || {}),
  })}

AFFECTED SHOTS:
${JSON.stringify(targetShotsPayload)}`;

  try {
    const repairRes = await generateStructuredJsonWithAiFallback({
      systemPrompt,
      userPrompt,
      keys: activeKeys,
      preferredKeyId: params.preferredKeyId,
      maxRetriesPerKey: 1,
      jsonMode: true,
      maxOutputTokens: 6144,
      timeoutMs: 25_000,
      signal: params.signal,
      onKeyHealthUpdate: params.onKeyHealthUpdate,
    });
    if (!repairRes || !isPlainRecord(repairRes.parsed)) {
      return { storyboard: params.storyboard, repaired: false, remainingErrors: params.errors.length };
    }

    const nextScenes = params.storyboard.scenes.map((s) => ({
      ...s,
      customAnim: s.customAnim
        ? { ...s.customAnim, blueprintShot: s.customAnim.blueprintShot ? { ...s.customAnim.blueprintShot } : undefined }
        : undefined,
    }));
    let changed = false;

    if (Array.isArray(repairRes.parsed.shotPatches)) {
      for (const entry of repairRes.parsed.shotPatches) {
        if (!isPlainRecord(entry)) continue;
        const rawIdx = entry.shotIndex ?? entry.index;
        if (typeof rawIdx !== 'number' || !Number.isFinite(rawIdx)) continue;
        const idx = Math.round(rawIdx);
        if (idx < 0 || idx >= nextScenes.length) continue;
        const patchObj = isPlainRecord(entry.patch) ? entry.patch : entry;
        const curBp = nextScenes[idx].customAnim?.blueprintShot || ({} as BlueprintShotSpec);
        const mergedBp = deepMergeShotDelta(curBp, patchObj);
        nextScenes[idx] = {
          ...nextScenes[idx],
          customAnim: {
            ...(nextScenes[idx].customAnim || {}),
            blueprintShot: mergedBp,
          },
        };
        changed = true;
      }
    }

    const libPatch = sanitizeAssetLibraryPatch(repairRes.parsed.assetLibraryPatch);
    const mergedLib: BlueprintAssetLibrary | undefined = libPatch
      ? {
          backgrounds: { ...(params.storyboard.assetLibrary?.backgrounds || {}), ...(libPatch.backgrounds || {}) },
          characters: { ...(params.storyboard.assetLibrary?.characters || {}), ...(libPatch.characters || {}) },
          props: { ...(params.storyboard.assetLibrary?.props || {}), ...(libPatch.props || {}) },
          ...(params.storyboard.assetLibrary?.media || libPatch.media
            ? { media: { ...(params.storyboard.assetLibrary?.media || {}), ...(libPatch.media || {}) } }
            : {}),
          ...(params.storyboard.assetLibrary?.fonts || libPatch.fonts
            ? { fonts: { ...(params.storyboard.assetLibrary?.fonts || {}), ...(libPatch.fonts || {}) } }
            : {}),
        }
      : params.storyboard.assetLibrary;
    if (libPatch) changed = true;

    if (!changed) {
      return { storyboard: params.storyboard, repaired: false, remainingErrors: params.errors.length };
    }

    const candidateDoc: NormalizedStoryboardDoc = {
      ...params.storyboard,
      ...(mergedLib ? { assetLibrary: mergedLib } : {}),
      scenes: nextScenes,
    };
    const recheck = validateAndAutoFixBlueprint(candidateDoc, {
      refreshContract: true,
      stripLegacyBloatHeaders: true,
    });
    if (recheck.errors.length < params.errors.length) {
      return {
        storyboard: candidateDoc,
        repaired: true,
        remainingErrors: recheck.errors.length,
      };
    }
    return {
      storyboard: params.storyboard,
      repaired: false,
      remainingErrors: params.errors.length,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return { storyboard: params.storyboard, repaired: false, remainingErrors: params.errors.length };
  }
}

// ============================================================================
// 2-PASS BESPOKE ASSET FORGE + ANTI-BYPASS COMPLEXITY GUARDRAIL & ENRICHER
// ============================================================================

interface BespokeWorldPalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  accent: string;
  secondaryAccent: string;
  groundDark: string;
  groundMid: string;
  suitPrimary: string;
  suitSecondary: string;
  skinTone: string;
  hairColor: string;
  propPrimary: string;
  propAccent: string;
}

function inferBespokePaletteFromTopic(context: {
  topic?: string;
  visualPreset?: VisualPresetId;
  primaryBg?: string;
  secondaryBg?: string;
  accentGlow?: string;
  palette?: string[];
}): BespokeWorldPalette {
  const lower = `${context.topic || ''} ${context.visualPreset || ''}`.toLowerCase();
  const isVedic =
    context.visualPreset === 'vedic_astrology' ||
    /vedic|kundali|astro|temple|mantra|shani|guru|rahu|ketu|jyotish|diya|spiritual|dharma|gita|krishna|ram|hanuman|shiva/.test(
      lower,
    );
  const isNatureOrStory =
    /nature|forest|village|garden|mountain|river|sunrise|story|kahani|fable|jungle|morning|farm/.test(
      lower,
    );
  const isFinanceOrPro =
    context.visualPreset === 'finance_facts' ||
    /finance|money|business|startup|stock|salary|invest|corporate|career|tax|market|wealth/.test(
      lower,
    );
  const isTechOrSci =
    /tech|ai|code|space|science|future|cyber|robot|quantum|rocket|planet|galaxy|lab/.test(lower);

  const customPrimary = sanitizeBlueprintColorValue(context.primaryBg, false);
  const customSecondary = sanitizeBlueprintColorValue(context.secondaryBg, false);
  const customAccent = sanitizeBlueprintColorValue(context.accentGlow, false);

  if (isVedic) {
    return {
      skyTop: customPrimary || '#170b2b',
      skyMid: customSecondary || '#31124c',
      skyBottom: '#6d2846',
      accent: customAccent || '#f59e0b',
      secondaryAccent: '#fde68a',
      groundDark: '#1c1028',
      groundMid: '#371b40',
      suitPrimary: '#ea580c',
      suitSecondary: '#fef3c7',
      skinTone: '#F5C7A5',
      hairColor: '#1f1612',
      propPrimary: '#f59e0b',
      propAccent: '#fef08a',
    };
  }
  if (isNatureOrStory) {
    return {
      skyTop: customPrimary || '#102a43',
      skyMid: customSecondary || '#24527a',
      skyBottom: '#f2b880',
      accent: customAccent || '#fbbf24',
      secondaryAccent: '#34d399',
      groundDark: '#153228',
      groundMid: '#245441',
      suitPrimary: '#2563eb',
      suitSecondary: '#f8fafc',
      skinTone: '#F6CBA8',
      hairColor: '#1e1b18',
      propPrimary: '#10b981',
      propAccent: '#fde68a',
    };
  }
  if (isFinanceOrPro) {
    return {
      skyTop: customPrimary || '#0b132b',
      skyMid: customSecondary || '#1c2541',
      skyBottom: '#2d3a59',
      accent: customAccent || '#10b981',
      secondaryAccent: '#f59e0b',
      groundDark: '#0f172a',
      groundMid: '#1e293b',
      suitPrimary: '#1d4ed8',
      suitSecondary: '#e2e8f0',
      skinTone: '#F4C6A3',
      hairColor: '#18181b',
      propPrimary: '#10b981',
      propAccent: '#fbbf24',
    };
  }
  if (isTechOrSci) {
    return {
      skyTop: customPrimary || '#070b1a',
      skyMid: customSecondary || '#111c3a',
      skyBottom: '#1e2952',
      accent: customAccent || '#38bdf8',
      secondaryAccent: '#a855f7',
      groundDark: '#090f24',
      groundMid: '#162040',
      suitPrimary: '#0284c7',
      suitSecondary: '#e0f2fe',
      skinTone: '#F7CEAC',
      hairColor: '#171923',
      propPrimary: '#38bdf8',
      propAccent: '#c084fc',
    };
  }
  return {
    skyTop: customPrimary || '#0f172a',
    skyMid: customSecondary || '#1e1b4b',
    skyBottom: '#312e81',
    accent: customAccent || '#f59e0b',
    secondaryAccent: '#38bdf8',
    groundDark: '#0d1326',
    groundMid: '#1e2645',
    suitPrimary: '#4f46e5',
    suitSecondary: '#f1f5f9',
    skinTone: '#F5C7A5',
    hairColor: '#1c1917',
    propPrimary: '#f59e0b',
    propAccent: '#38bdf8',
  };
}

function buildRichBespokeWorldShapes(
  pal: BespokeWorldPalette,
  variantIdx: number,
): BlueprintCustomShape[] {
  const isWarmVariant = variantIdx % 2 === 1;
  const orbX = isWarmVariant ? 0.74 : 0.28;
  const orbY = isWarmVariant ? 0.21 : 0.24;
  return [
    // Far celestial / atmospheric glow (parallax 0.12–0.18)
    {
      kind: 'circle',
      x: orbX,
      y: orbY,
      r: 0.22,
      zIndex: -40,
      opacity: 0.34,
      parallaxSpeed: 0.12,
      fillGradient: {
        type: 'radial',
        stops: [
          { offset: 0, color: pal.secondaryAccent },
          { offset: 0.5, color: pal.accent },
          { offset: 1, color: 'rgba(0,0,0,0)' },
        ],
      },
      motion: { type: 'pulse', amp: 0.04, speed: 0.7 },
    },
    {
      kind: 'circle',
      x: orbX,
      y: orbY,
      r: 0.085,
      zIndex: -38,
      opacity: 0.9,
      parallaxSpeed: 0.16,
      fillGradient: {
        type: 'radial',
        stops: [
          { offset: 0, color: '#ffffff' },
          { offset: 0.55, color: pal.secondaryAccent },
          { offset: 1, color: pal.accent },
        ],
      },
      shadowColor: pal.accent,
      shadowBlur: 22,
    },
    {
      kind: 'ring',
      x: orbX,
      y: orbY,
      r: 0.145,
      stroke: pal.secondaryAccent,
      lineWidth: 2,
      opacity: 0.32,
      zIndex: -36,
      parallaxSpeed: 0.2,
      motion: { type: 'rotate', amp: 14, speed: 0.35 },
    },
    // Soft drifting cloud / nebula ribbons (parallax 0.24–0.32)
    {
      kind: 'ellipse',
      x: 0.2,
      y: 0.34,
      w: 0.48,
      h: 0.09,
      fill: pal.secondaryAccent,
      opacity: 0.14,
      zIndex: -32,
      parallaxSpeed: 0.26,
      motion: { type: 'sway', amp: 0.015, speed: 0.45 },
    },
    {
      kind: 'ellipse',
      x: 0.8,
      y: 0.38,
      w: 0.52,
      h: 0.1,
      fill: pal.accent,
      opacity: 0.14,
      zIndex: -31,
      parallaxSpeed: 0.3,
      motion: { type: 'sway', amp: 0.014, speed: 0.4, delaySec: 0.6 },
    },
    // Distant layered horizon ridge / architectural skyline (parallax 0.42–0.52)
    {
      kind: 'polygon',
      points: [
        { x: -0.08, y: 0.78 },
        { x: 0.14, y: isWarmVariant ? 0.56 : 0.6 },
        { x: 0.36, y: 0.65 },
        { x: 0.58, y: isWarmVariant ? 0.54 : 0.57 },
        { x: 0.82, y: 0.63 },
        { x: 1.08, y: 0.55 },
        { x: 1.08, y: 0.86 },
        { x: -0.08, y: 0.86 },
      ],
      fillGradient: {
        type: 'linear',
        angleDeg: 180,
        stops: [
          { offset: 0, color: pal.skyMid },
          { offset: 1, color: pal.groundDark },
        ],
      },
      opacity: 0.78,
      zIndex: -24,
      parallaxSpeed: 0.44,
    },
    {
      kind: 'polygon',
      points: [
        { x: -0.08, y: 0.8 },
        { x: 0.2, y: 0.66 },
        { x: 0.48, y: 0.71 },
        { x: 0.74, y: 0.64 },
        { x: 1.08, y: 0.73 },
        { x: 1.08, y: 0.9 },
        { x: -0.08, y: 0.9 },
      ],
      fillGradient: {
        type: 'linear',
        angleDeg: 180,
        stops: [
          { offset: 0, color: pal.groundMid },
          { offset: 1, color: pal.groundDark },
        ],
      },
      opacity: 0.92,
      zIndex: -18,
      parallaxSpeed: 0.62,
    },
    // Architectural accent columns / spires (mid-depth parallax 0.68)
    {
      kind: 'rounded_rect',
      x: 0.08,
      y: 0.56,
      w: 0.055,
      h: 0.26,
      borderRadius: 8,
      fill: pal.groundMid,
      stroke: pal.accent,
      lineWidth: 1.5,
      opacity: 0.5,
      zIndex: -16,
      parallaxSpeed: 0.68,
    },
    {
      kind: 'rounded_rect',
      x: 0.92,
      y: 0.54,
      w: 0.06,
      h: 0.28,
      borderRadius: 8,
      fill: pal.groundMid,
      stroke: pal.secondaryAccent,
      lineWidth: 1.5,
      opacity: 0.5,
      zIndex: -15,
      parallaxSpeed: 0.7,
    },
    // Ground stage floor + horizon glow line (parallax 0.85–0.92)
    {
      kind: 'rect',
      x: 0.5,
      y: 0.88,
      w: 1.24,
      h: 0.28,
      fillGradient: {
        type: 'linear',
        angleDeg: 180,
        stops: [
          { offset: 0, color: pal.groundMid },
          { offset: 1, color: pal.groundDark },
        ],
      },
      zIndex: -10,
      parallaxSpeed: 0.86,
    },
    {
      kind: 'line',
      x: -0.06,
      y: 0.74,
      x2: 1.06,
      y2: 0.74,
      stroke: pal.accent,
      lineWidth: 2,
      opacity: 0.42,
      zIndex: -8,
      parallaxSpeed: 0.88,
    },
    // Floating ambient sparkles / depth foreground motes (parallax 1.15–1.3)
    {
      kind: 'star',
      x: 0.16,
      y: 0.22,
      r: 0.014,
      innerRadius: 0.006,
      fill: pal.secondaryAccent,
      opacity: 0.75,
      zIndex: -5,
      parallaxSpeed: 1.15,
      motion: { type: 'flicker', amp: 0.25, speed: 1.8 },
    },
    {
      kind: 'star',
      x: 0.84,
      y: 0.28,
      r: 0.012,
      innerRadius: 0.005,
      fill: pal.accent,
      opacity: 0.7,
      zIndex: -4,
      parallaxSpeed: 1.22,
      motion: { type: 'flicker', amp: 0.25, speed: 1.4, delaySec: 0.5 },
    },
    {
      kind: 'circle',
      x: 0.5,
      y: 0.14,
      r: 0.008,
      fill: '#ffffff',
      opacity: 0.55,
      zIndex: -3,
      parallaxSpeed: 1.3,
      motion: { type: 'bob', amp: 0.012, speed: 1.1 },
    },
  ];
}

function buildRichArticulatedCustomCharacterShapes(
  pal: BespokeWorldPalette,
  charIndex: number,
): BlueprintCustomShape[] {
  const coatColor = charIndex % 2 === 0 ? pal.suitPrimary : pal.accent;
  const trimColor = charIndex % 2 === 0 ? pal.accent : pal.secondaryAccent;
  return [
    // Flowing cape / scarf silhouette behind torso
    {
      kind: 'polygon',
      partRole: 'cape',
      pivotX: 0,
      pivotY: -0.18,
      points: [
        { x: -0.24, y: -0.2 },
        { x: 0.24, y: -0.2 },
        { x: 0.34, y: 0.42 },
        { x: 0, y: 0.52 },
        { x: -0.34, y: 0.42 },
      ],
      fillGradient: {
        type: 'linear',
        angleDeg: 180,
        stops: [
          { offset: 0, color: coatColor },
          { offset: 1, color: pal.groundDark },
        ],
      },
      opacity: 0.88,
      zIndex: -6,
      motion: { type: 'sway', amp: 0.03, speed: 1.4 },
    },
    // Main tailored jacket / tunic torso
    {
      kind: 'rounded_rect',
      partRole: 'torso',
      pivotX: 0,
      pivotY: 0.24,
      x: 0,
      y: 0.04,
      w: 0.46,
      h: 0.54,
      borderRadius: 16,
      fillGradient: {
        type: 'linear',
        angleDeg: 165,
        stops: [
          { offset: 0, color: coatColor },
          { offset: 1, color: pal.skyMid },
        ],
      },
      stroke: trimColor,
      lineWidth: 2,
      shadowColor: 'rgba(0,0,0,0.28)',
      shadowBlur: 10,
      zIndex: 0,
    },
    // Inner shirt / collar V-placket
    {
      kind: 'polygon',
      partRole: 'torso',
      pivotX: 0,
      pivotY: 0.24,
      points: [
        { x: -0.12, y: -0.22 },
        { x: 0.12, y: -0.22 },
        { x: 0.05, y: 0.06 },
        { x: -0.05, y: 0.06 },
      ],
      fill: pal.suitSecondary,
      zIndex: 2,
    },
    // Sash / waist belt with buckle
    {
      kind: 'rounded_rect',
      partRole: 'torso',
      pivotX: 0,
      pivotY: 0.24,
      x: 0,
      y: 0.22,
      w: 0.47,
      h: 0.08,
      borderRadius: 6,
      fill: pal.groundDark,
      stroke: trimColor,
      lineWidth: 1.5,
      zIndex: 3,
    },
    {
      kind: 'rounded_rect',
      partRole: 'torso',
      pivotX: 0,
      pivotY: 0.24,
      x: 0,
      y: 0.22,
      w: 0.1,
      h: 0.085,
      borderRadius: 4,
      fill: trimColor,
      zIndex: 4,
    },
    // Chest emblem / lapel glow
    {
      kind: 'star',
      partRole: 'torso',
      pivotX: 0,
      pivotY: 0.24,
      x: 0.12,
      y: -0.06,
      r: 0.045,
      innerRadius: 0.02,
      fill: trimColor,
      zIndex: 5,
    },
    // Neck cylinder connecting torso to head
    {
      kind: 'rounded_rect',
      partRole: 'head',
      pivotX: 0,
      pivotY: -0.26,
      x: 0,
      y: -0.28,
      w: 0.15,
      h: 0.14,
      borderRadius: 6,
      fill: pal.skinTone,
      zIndex: 6,
    },
    // Sculpted head base with warm rim lighting
    {
      kind: 'ellipse',
      partRole: 'head',
      pivotX: 0,
      pivotY: -0.26,
      x: 0,
      y: -0.49,
      w: 0.46,
      h: 0.5,
      fillGradient: {
        type: 'radial',
        stops: [
          { offset: 0, color: '#FFF0E2' },
          { offset: 0.68, color: pal.skinTone },
          { offset: 1, color: '#D49A74' },
        ],
      },
      stroke: 'rgba(92,58,40,0.22)',
      lineWidth: 1.4,
      zIndex: 8,
    },
    // Styled hair crown + side sweeps
    {
      kind: 'arc',
      partRole: 'head',
      pivotX: 0,
      pivotY: -0.26,
      x: 0,
      y: -0.53,
      r: 0.245,
      startAngle: Math.PI * 1.04,
      endAngle: Math.PI * 1.96,
      fill: pal.hairColor,
      zIndex: 10,
    },
    {
      kind: 'polygon',
      partRole: 'head',
      pivotX: 0,
      pivotY: -0.26,
      points: [
        { x: -0.22, y: -0.56 },
        { x: -0.08, y: -0.76 },
        { x: 0.1, y: -0.75 },
        { x: 0.23, y: -0.55 },
        { x: 0.12, y: -0.63 },
        { x: -0.05, y: -0.61 },
      ],
      fill: pal.hairColor,
      zIndex: 11,
    },
    // Subtle hair sheen highlight
    {
      kind: 'arc',
      partRole: 'head',
      pivotX: 0,
      pivotY: -0.26,
      x: -0.03,
      y: -0.6,
      r: 0.14,
      startAngle: Math.PI * 1.2,
      endAngle: Math.PI * 1.66,
      stroke: 'rgba(255,255,255,0.25)',
      lineWidth: 3,
      zIndex: 12,
    },
  ];
}

function buildRichBespokePropShapes(
  pal: BespokeWorldPalette,
  propLabel: string,
  variantIdx: number,
): BlueprintCustomShape[] {
  const isOrbVariant = variantIdx % 2 === 1;
  if (isOrbVariant) {
    return [
      {
        kind: 'ellipse',
        x: 0,
        y: 0.44,
        w: 0.72,
        h: 0.16,
        fill: 'rgba(0,0,0,0.32)',
        zIndex: -4,
      },
      {
        kind: 'ring',
        x: 0,
        y: -0.04,
        r: 0.38,
        stroke: pal.propAccent,
        lineWidth: 2.5,
        opacity: 0.55,
        zIndex: -1,
        motion: { type: 'rotate', amp: 18, speed: 0.7 },
      },
      {
        kind: 'circle',
        x: 0,
        y: -0.04,
        r: 0.28,
        fillGradient: {
          type: 'radial',
          stops: [
            { offset: 0, color: '#ffffff' },
            { offset: 0.45, color: pal.propAccent },
            { offset: 1, color: pal.propPrimary },
          ],
        },
        stroke: '#ffffff',
        lineWidth: 2,
        shadowColor: pal.propPrimary,
        shadowBlur: 18,
        zIndex: 1,
        motion: { type: 'pulse', amp: 0.05, speed: 1.1 },
      },
      {
        kind: 'star',
        x: 0,
        y: -0.04,
        r: 0.14,
        innerRadius: 0.06,
        fill: '#ffffff',
        opacity: 0.85,
        zIndex: 3,
      },
      {
        kind: 'rounded_rect',
        x: 0,
        y: 0.34,
        w: 0.46,
        h: 0.14,
        borderRadius: 8,
        fill: pal.groundDark,
        stroke: pal.propAccent,
        lineWidth: 1.5,
        zIndex: 4,
      },
      {
        kind: 'text',
        x: 0,
        y: 0.34,
        text: propLabel.slice(0, 16),
        fill: '#f8fafc',
        fontSize: 13,
        fontWeight: 'bold',
        zIndex: 5,
      },
    ];
  }
  return [
    {
      kind: 'ellipse',
      x: 0,
      y: 0.46,
      w: 0.84,
      h: 0.16,
      fill: 'rgba(0,0,0,0.34)',
      zIndex: -4,
    },
    {
      kind: 'rounded_rect',
      x: 0,
      y: 0,
      w: 0.76,
      h: 0.74,
      borderRadius: 18,
      fillGradient: {
        type: 'linear',
        angleDeg: 145,
        stops: [
          { offset: 0, color: pal.skyMid },
          { offset: 1, color: pal.groundDark },
        ],
      },
      stroke: pal.propAccent,
      lineWidth: 2.5,
      shadowColor: pal.propPrimary,
      shadowBlur: 16,
      zIndex: 0,
    },
    {
      kind: 'rounded_rect',
      x: 0,
      y: -0.22,
      w: 0.62,
      h: 0.14,
      borderRadius: 8,
      fill: pal.propPrimary,
      opacity: 0.9,
      zIndex: 2,
    },
    {
      kind: 'rounded_rect',
      x: -0.18,
      y: 0.1,
      w: 0.12,
      h: 0.24,
      borderRadius: 5,
      fill: pal.propAccent,
      zIndex: 3,
    },
    {
      kind: 'rounded_rect',
      x: 0,
      y: 0.04,
      w: 0.12,
      h: 0.36,
      borderRadius: 5,
      fill: pal.propPrimary,
      zIndex: 3,
    },
    {
      kind: 'rounded_rect',
      x: 0.18,
      y: -0.02,
      w: 0.12,
      h: 0.48,
      borderRadius: 5,
      fill: '#ffffff',
      opacity: 0.92,
      zIndex: 3,
    },
    {
      kind: 'text',
      x: 0,
      y: -0.22,
      text: propLabel.slice(0, 16),
      fill: '#0f172a',
      fontSize: 13,
      fontWeight: 'bold',
      zIndex: 5,
    },
  ];
}

/**
 * Anti-Bypass Complexity Guardrail & Enricher for `assetLibrary`.
 * Guarantees every bespoke background has `blank_canvas` + gradient + >= 10 layered 2.5D parallax shapes,
 * every bespoke character has `style: "custom"` + `autoLimbs !== false` + >= 8 articulated primitives,
 * and every bespoke prop has `type: "custom"` + >= 6 shaded primitives.
 */
export function auditAndEnrichBespokeAssetLibrary(
  assetLibrary: BlueprintAssetLibrary | undefined,
  context: {
    topic?: string;
    visualPreset?: VisualPresetId;
    primaryBg?: string;
    secondaryBg?: string;
    accentGlow?: string;
    palette?: string[];
  } = {},
): BlueprintAssetLibrary {
  const pal = inferBespokePaletteFromTopic(context);
  const nextBackgrounds: Record<string, BlueprintAssetLibraryBackground> = {};
  const nextCharacters: Record<string, Partial<BlueprintCharacterSpec>> = {};
  const nextProps: Record<string, Partial<BlueprintPropSpec>> = {};

  const rawBgs = assetLibrary?.backgrounds || {};
  const bgEntries = Object.entries(rawBgs);
  if (bgEntries.length === 0) {
    nextBackgrounds.world_primary = {
      background: 'blank_canvas',
      canvasBaseColor: pal.skyTop,
      canvasGradient: {
        type: 'linear',
        angleDeg: 180,
        stops: [
          { offset: 0, color: pal.skyTop },
          { offset: 0.55, color: pal.skyMid },
          { offset: 1, color: pal.skyBottom },
        ],
      },
      backgroundShapes: buildRichBespokeWorldShapes(pal, 0),
    };
    nextBackgrounds.world_secondary = {
      background: 'blank_canvas',
      canvasBaseColor: pal.skyMid,
      canvasGradient: {
        type: 'linear',
        angleDeg: 165,
        stops: [
          { offset: 0, color: pal.skyMid },
          { offset: 0.6, color: pal.skyBottom },
          { offset: 1, color: pal.groundDark },
        ],
      },
      backgroundShapes: buildRichBespokeWorldShapes(pal, 1),
    };
  } else {
    bgEntries.forEach(([key, rawDef], idx) => {
      if (!rawDef || typeof rawDef !== 'object') return;
      const sanitizedShapes =
        sanitizeBlueprintCustomShapes(rawDef.backgroundShapes, 'background') || [];
      const sanitizedLayers = sanitizeBlueprintCustomLayers(rawDef.layers);
      const canvasGradient =
        sanitizeBlueprintShapeGradient(rawDef.canvasGradient) || {
          type: 'linear' as const,
          angleDeg: idx % 2 === 0 ? 180 : 165,
          stops: [
            { offset: 0, color: pal.skyTop },
            { offset: 0.58, color: pal.skyMid },
            { offset: 1, color: pal.skyBottom },
          ],
        };
      const canvasBaseColor =
        sanitizeBlueprintColorValue(rawDef.canvasBaseColor, false) || pal.skyTop;

      // Enrich sparse worlds (< 10 primitives) while preserving all AI-authored shapes on top
      let finalShapes: BlueprintCustomShape[] = sanitizedShapes;
      if (finalShapes.length < 10) {
        const foundation = buildRichBespokeWorldShapes(pal, idx);
        finalShapes = [...foundation, ...finalShapes].slice(0, 64);
      } else {
        // Ensure at least varied parallaxSpeed across layers if omitted
        finalShapes = finalShapes.map((sh, sIdx) =>
          typeof sh.parallaxSpeed === 'number'
            ? sh
            : {
                ...sh,
                parallaxSpeed: Number(
                  (0.16 + (sIdx / Math.max(1, finalShapes.length - 1)) * 0.94).toFixed(2),
                ),
              },
        );
      }

      nextBackgrounds[key] = {
        ...rawDef,
        background: 'blank_canvas',
        canvasBaseColor,
        canvasGradient,
        backgroundShapes: finalShapes,
        ...(sanitizedLayers && sanitizedLayers.length > 0 ? { layers: sanitizedLayers } : {}),
      };
    });
  }

  const rawChars = assetLibrary?.characters || {};
  const charEntries = Object.entries(rawChars);
  if (charEntries.length === 0) {
    const leadId =
      context.visualPreset === 'vedic_astrology' ? 'acharya_lead' : 'host_lead';
    nextCharacters[leadId] = {
      characterId: leadId,
      name: context.visualPreset === 'vedic_astrology' ? 'Acharya' : 'Host',
      role: context.visualPreset === 'vedic_astrology' ? 'sage' : 'educator',
      style: 'custom',
      autoLimbs: true,
      skinTone: pal.skinTone,
      hairColor: pal.hairColor,
      outfitColor: pal.suitPrimary,
      accentColor: pal.accent,
      scale: 1.0,
      customShapes: buildRichArticulatedCustomCharacterShapes(pal, 0),
    };
  } else {
    charEntries.forEach(([key, rawChar], idx) => {
      if (!rawChar || typeof rawChar !== 'object') return;
      const sanitizedShapes = sanitizeBlueprintCustomShapes(rawChar.customShapes, 'entity') || [];
      const finalShapes =
        sanitizedShapes.length < 8
          ? [
              ...buildRichArticulatedCustomCharacterShapes(pal, idx),
              ...sanitizedShapes,
            ].slice(0, 40)
          : sanitizedShapes;
      nextCharacters[key] = {
        ...rawChar,
        characterId: rawChar.characterId || key,
        style: 'custom',
        autoLimbs: rawChar.autoLimbs !== false,
        ...(rawChar.skinTone ? {} : { skinTone: pal.skinTone }),
        ...(rawChar.outfitColor ? {} : { outfitColor: pal.suitPrimary }),
        ...(rawChar.accentColor ? {} : { accentColor: pal.accent }),
        customShapes: finalShapes,
      };
    });
  }

  const rawProps = assetLibrary?.props || {};
  const propEntries = Object.entries(rawProps);
  if (propEntries.length === 0) {
    const shortTopic = (context.topic || 'Insight').trim().split(/\s+/).slice(0, 2).join(' ');
    nextProps.key_visual_board = {
      propId: 'key_visual_board',
      type: 'custom',
      accentColor: pal.propPrimary,
      secondaryColor: pal.propAccent,
      label: shortTopic || 'Key Insight',
      customShapes: buildRichBespokePropShapes(pal, shortTopic || 'Key Insight', 0),
    };
    nextProps.focus_emblem = {
      propId: 'focus_emblem',
      type: 'custom',
      accentColor: pal.propAccent,
      secondaryColor: pal.propPrimary,
      label: 'Core Point',
      customShapes: buildRichBespokePropShapes(pal, 'Core Point', 1),
    };
  } else {
    propEntries.forEach(([key, rawProp], idx) => {
      if (!rawProp || typeof rawProp !== 'object') return;
      const sanitizedShapes = sanitizeBlueprintCustomShapes(rawProp.customShapes, 'entity') || [];
      const finalShapes =
        sanitizedShapes.length < 6
          ? [
              ...buildRichBespokePropShapes(
                pal,
                rawProp.label || key.replace(/_/g, ' '),
                idx,
              ),
              ...sanitizedShapes,
            ].slice(0, 40)
          : sanitizedShapes;
      nextProps[key] = {
        ...rawProp,
        propId: rawProp.propId || key,
        type: 'custom',
        customShapes: finalShapes,
      };
    });
  }

  return {
    backgrounds: nextBackgrounds,
    characters: nextCharacters,
    props: nextProps,
  };
}

/**
 * Enforces Anti-Bypass Bespoke Mapping on shots generated in Pass 2:
 * - When `respectStyleLock` is true (user uploaded Style-Only JSON or locked a Cinema Style),
 *   user style lock strictly wins and only explicit refs are resolved.
 * - Otherwise (Option A fresh bespoke default), if the LLM ignored the forged `assetLibrary`
 *   and emitted generic preset backgrounds/characters/props, this automatically binds the forged
 *   `blank_canvas` worlds, articulated `style: "custom"` characters (never overriding saved
 *   Custom Character Library PNG sprites), and bespoke `type: "custom"` props, then resolves refs.
 */
export function enforceAntiBypassBespokeMapping(
  shots: BlueprintShotSpec[],
  assetLibrary: BlueprintAssetLibrary | undefined,
  options?: {
    respectStyleLock?: boolean;
    hasCustomSprites?: boolean;
  },
): BlueprintShotSpec[] {
  if (!Array.isArray(shots) || shots.length === 0) return shots;
  if (!assetLibrary) return shots;
  if (options?.respectStyleLock) {
    return resolveBlueprintAssetLibraryShots(shots, assetLibrary);
  }

  const bgKeys = Object.keys(assetLibrary.backgrounds || {});
  const charKeys = Object.keys(assetLibrary.characters || {});
  const propKeys = Object.keys(assetLibrary.props || {});

  const savedCharPacks = listGroupedSavedCustomCharacters();
  const savedCharIds = new Set(savedCharPacks.map((p) => p.baseId.toLowerCase()));
  const activeCustomCharId = loadActiveCustomCharacterOverrideId()?.toLowerCase() || '';

  const mappedShots = shots.map((shot, shotIdx) => {
    const nextShot: BlueprintShotSpec = { ...shot };

    // 1. Background anti-bypass: bind forged blank_canvas world if shot fell back to generic preset
    const shotBgRef =
      normalizeAssetRefKey(nextShot.backgroundAssetRef) ||
      normalizeAssetRefKey(nextShot.backgroundRef) ||
      normalizeAssetRefKey(nextShot.$ref);
    const alreadyRichBlankCanvas =
      nextShot.background === 'blank_canvas' &&
      ((nextShot.backgroundShapes && nextShot.backgroundShapes.length >= 6) ||
        Boolean(shotBgRef && assetLibrary.backgrounds?.[shotBgRef]));
    if (!alreadyRichBlankCanvas && bgKeys.length > 0) {
      const shotText = `${nextShot.narration || ''} ${nextShot.title || ''} ${nextShot.customScenePrompt || ''}`.toLowerCase();
      const matchedBgKey =
        (shotBgRef && assetLibrary.backgrounds?.[shotBgRef] ? shotBgRef : undefined) ||
        bgKeys.find((k) =>
          k
            .toLowerCase()
            .split(/[_\-\s]+/)
            .some((tok) => tok.length >= 4 && shotText.includes(tok)),
        ) ||
        bgKeys[shotIdx % bgKeys.length];
      nextShot.background = 'blank_canvas';
      nextShot.backgroundAssetRef = matchedBgKey;
    } else if (shotBgRef && assetLibrary.backgrounds?.[shotBgRef]) {
      nextShot.background = 'blank_canvas';
      nextShot.backgroundAssetRef = shotBgRef;
    }

    // 2. Character anti-bypass: bind forged articulated `style: "custom"` character unless using custom sprite / saved library
    if (Array.isArray(nextShot.characters) && nextShot.characters.length > 0 && charKeys.length > 0) {
      nextShot.characters = nextShot.characters.map((ch, cIdx) => {
        const lowerId = (ch.characterId || ch.id || '').toLowerCase();
        const isSavedSpriteChar =
          Boolean(ch.spriteUrl) ||
          Boolean(options?.hasCustomSprites) ||
          (Boolean(lowerId) && (savedCharIds.has(lowerId) || lowerId === activeCustomCharId));
        if (isSavedSpriteChar) return ch;

        const chRef = normalizeAssetRefKey(ch.assetRef) || normalizeAssetRefKey(ch.$ref);
        const alreadyRichCustom =
          (ch.style === 'custom' || !ch.style) &&
          ((ch.customShapes && ch.customShapes.length >= 6) ||
            Boolean(chRef && assetLibrary.characters?.[chRef]));
        if (alreadyRichCustom) {
          return {
            ...ch,
            ...(chRef ? { assetRef: chRef } : {}),
            style: 'custom',
            autoLimbs: ch.autoLimbs !== false,
          };
        }

        const matchedCharKey =
          (chRef && assetLibrary.characters?.[chRef] ? chRef : undefined) ||
          charKeys.find((k) => k.toLowerCase() === lowerId) ||
          charKeys.find(
            (k) =>
              ch.name &&
              k.toLowerCase().includes(ch.name.toLowerCase().replace(/[^a-z0-9]/g, '')),
          ) ||
          charKeys[cIdx % charKeys.length];

        return {
          ...ch,
          assetRef: matchedCharKey,
          style: 'custom',
          autoLimbs: ch.autoLimbs !== false,
        };
      });
    }

    // 3. Prop anti-bypass: under Option A (no preset style lock), strictly bind custom geometry over generic icons
    if (Array.isArray(nextShot.props) && nextShot.props.length > 0 && propKeys.length > 0) {
      nextShot.props = nextShot.props.map((pr, pIdx) => {
        const prRef = normalizeAssetRefKey(pr.assetRef) || normalizeAssetRefKey(pr.$ref);
        const alreadyRichCustomProp =
          pr.type === 'custom' &&
          ((pr.customShapes && pr.customShapes.length >= 4) ||
            Boolean(prRef && assetLibrary.props?.[prRef]));
        if (alreadyRichCustomProp) {
          return {
            ...pr,
            ...(prRef ? { assetRef: prRef } : {}),
            type: 'custom',
          };
        }

        // Preserve specialized domain interactive data props (kundali_wheel with houseMarkers/highlights, or data chart with values)
        if (
          (pr.type === 'kundali_wheel' && (pr.houseMarkers || (pr.highlights && pr.highlights.length > 0))) ||
          (pr.type === 'chart' && Array.isArray(pr.values) && pr.values.length > 0)
        ) {
          return pr;
        }

        const lowerPropId = (pr.propId || '').toLowerCase();
        const lowerLabel = (pr.label || '').toLowerCase();
        const exactMatch =
          (prRef && assetLibrary.props?.[prRef] ? prRef : undefined) ||
          propKeys.find((k) => k.toLowerCase() === lowerPropId) ||
          propKeys.find((k) =>
            k
              .toLowerCase()
              .split(/[_\-\s]+/)
              .some(
                (tok) =>
                  tok.length >= 3 &&
                  (lowerPropId.includes(tok) ||
                    lowerLabel.includes(tok) ||
                    pr.type.toLowerCase().includes(tok)),
              ),
          );

        // Under Option A (zero-preset default), bind matched or rotating forged custom prop so generic preset icons never leak
        const boundKey = exactMatch || propKeys[(shotIdx + pIdx) % propKeys.length];
        return {
          ...pr,
          assetRef: boundKey,
          type: 'custom',
        };
      });
    }

    return nextShot;
  });

  return resolveBlueprintAssetLibraryShots(mappedShots, assetLibrary);
}

/**
 * PASS 1 OF 2-PASS BESPOKE ASSET FORGE:
 * Forges a reusable, high-craft `assetLibrary` (`backgrounds`, articulated `characters`, and `props`)
 * tailored to the user's exact topic/script BEFORE Pass 2 directs the shots.
 * Automatically sanitizes, audits, and enriches the output so it is 100% crash-proof even offline.
 */
export async function forgeBespokeBlueprintAssetLibrary(params: {
  topic: string;
  scriptPreview?: string;
  visualPreset?: VisualPresetId;
  style?: CinemaVisualStylePreset | null;
  aspectRatio?: RenderAspectRatio;
  keys?: ApiKeyEntry[];
  preferredKeyId?: string | null;
  signal?: AbortSignal;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onProgress?: (msg: string) => void;
}): Promise<{
  assetLibrary: BlueprintAssetLibrary;
  providerLabel: string;
  isLocalFallback: boolean;
}> {
  const auditCtx = {
    topic: params.topic,
    visualPreset: params.visualPreset,
    primaryBg: params.style?.primaryBg,
    secondaryBg: params.style?.secondaryBg,
    accentGlow: params.style?.accentGlow,
  };

  const isOfflineOrLocalOnly =
    loadOfflineLocalOnlyMode() || (typeof navigator !== 'undefined' && navigator.onLine === false);
  const hasRemoteKeys =
    !isOfflineOrLocalOnly &&
    Boolean(params.keys && params.keys.some((k) => k.enabled && k.apiKey.trim().length > 0));

  if (!hasRemoteKeys || !params.keys) {
    return {
      assetLibrary: auditAndEnrichBespokeAssetLibrary(undefined, auditCtx),
      providerLabel: isOfflineOrLocalOnly
        ? 'OmniFlow Offline Local Asset Forge'
        : 'OmniFlow Bespoke Asset Forge (Local)',
      isLocalFallback: true,
    };
  }

  params.onProgress?.('Pass 1/2: Forging bespoke 2.5D worlds, articulated characters & custom props...');

  const compactContract = buildCompactContractPromptBlock();
  const systemPrompt = `You are OmniFlow 2D/2.5D Vector Art Director (Pass 1 — Bespoke Asset Forge).
Design a reusable, studio-grade "assetLibrary" JSON tailored strictly to the user's topic so Pass 2 can direct shots by referencing your forged asset keys.

${compactContract}

RULES:
1. Return ONLY valid raw JSON matching:
{
  "assetLibrary": {
    "backgrounds": {
      "world_key_1": {
        "background": "blank_canvas",
        "canvasBaseColor": "#0f172a",
        "canvasGradient": { "type": "linear", "angleDeg": 180, "stops": [{ "offset": 0, "color": "#..." }, { "offset": 1, "color": "#..." }] },
        "backgroundShapes": [ /* 14 to 24 layered shapes in 0..100% coords with true 2.5D parallaxSpeed (0.0 sky -> 0.3 far -> 0.7 mid -> 1.15 foreground bokeh silhouettes at zIndex >= 50), multi-stop linear/radial fillGradient, soft shadowBlur glow accents, opacity (0..1), zIndex, and motion ("wave"|"sway") */ ]
      }
    },
    "characters": {
      "char_slug_1": {
        "characterId": "char_slug_1",
        "name": "Original Name",
        "role": "educator|founder|seeker|student|sage|narrator",
        "style": "custom",
        "autoLimbs": true,
        "skinTone": "#F5C7A5",
        "outfitColor": "#...",
        "accentColor": "#...",
        "scale": 1.0,
        "customShapes": [ /* 10 to 18 layered shapes in [-0.5..0.5, -0.8..0.6] with sculpted non-circular face/head contours, soft balanced fillGradient shading (highlight #FFF0E2 -> base #F5C7A5 -> soft shadow #D49A74 unless user requests another shade), partRole ("cape"|"torso"|"neck"|"head"|"eyebrows"|"eyes"|"mouth"|"left_arm"|"right_arm"|"decor"), pivotX/pivotY, and motion */ ]
      }
    },
    "props": {
      "prop_slug_1": {
        "propId": "prop_slug_1",
        "type": "custom",
        "label": "Short Label",
        "accentColor": "#...",
        "customShapes": [ /* 8 to 14 layered shapes in [-0.5..0.5, -0.5..0.5] with contact shadow, radial/linear fillGradient, shadowBlur glow, and motion */ ]
      }
    }
  }
}
2. Forge 2 distinct "backgrounds" worlds, 1-2 original non-trademarked "characters" (NEVER copy copyrighted characters), and 2-3 topic-specific "props". Keep reusable assetLibrary.backgrounds free of hardcoded script-specific text pills or placeholder labels (beat-specific text/pills belong on individual shots derived directly from each shot's narration/dialogue).
3. FULL PALETTE FREEDOM: Zero region, ethnicity, or forced-brown restrictions — support any skin tone, hair color, outfit palette, or custom hex requested by the user. When unspecified, default human characters to a clean bright fair/warm-peach palette (base #F5C7A5, highlight #FFF0E2, soft shadow #D49A74) so faces stay luminous against dark scenes.
4. Keep JSON clean, compact, and strictly valid (no markdown fences, no commentary).`;

  const userPrompt = `Topic: ${params.topic.slice(0, 180)}
Visual Preset: ${params.visualPreset || 'general_shorts'}
Aspect Ratio: ${params.aspectRatio || '9:16'}
Palette Hint: primary=${params.style?.primaryBg || 'auto'}, secondary=${params.style?.secondaryBg || 'auto'}, accent=${params.style?.accentGlow || 'auto'}
${params.scriptPreview ? `Script Preview:\n${params.scriptPreview.slice(0, 900)}` : ''}`;

  let partialLib: BlueprintAssetLibrary | undefined;
  let lastProviderLabel = '';

  const validateAssetLibPayload = (parsed: Record<string, unknown>) => {
    const lib =
      parsed.assetLibrary && typeof parsed.assetLibrary === 'object' && !Array.isArray(parsed.assetLibrary)
        ? (parsed.assetLibrary as Record<string, unknown>)
        : parsed;
    const hasAny =
      (lib.backgrounds && typeof lib.backgrounds === 'object' && Object.keys(lib.backgrounds as Record<string, unknown>).length > 0) ||
      (lib.characters && typeof lib.characters === 'object' && Object.keys(lib.characters as Record<string, unknown>).length > 0) ||
      (lib.props && typeof lib.props === 'object' && Object.keys(lib.props as Record<string, unknown>).length > 0);
    return hasAny
      ? { ok: true }
      : { ok: false, error: 'Missing assetLibrary backgrounds/characters/props.' };
  };

  try {
    const aiRes = await generateStructuredJsonWithAiFallback({
      systemPrompt,
      userPrompt,
      keys: params.keys,
      preferredKeyId: params.preferredKeyId,
      rotatePoolCursor: true,
      maxRetriesPerKey: 2,
      timeoutMs: 30_000,
      signal: params.signal,
      onKeyHealthUpdate: params.onKeyHealthUpdate,
      validateSchema: validateAssetLibPayload,
    });

    if (aiRes && aiRes.parsed) {
      partialLib = (
        aiRes.parsed.assetLibrary &&
        typeof aiRes.parsed.assetLibrary === 'object' &&
        !Array.isArray(aiRes.parsed.assetLibrary)
          ? aiRes.parsed.assetLibrary
          : aiRes.parsed
      ) as BlueprintAssetLibrary;
      lastProviderLabel = `${aiRes.providerLabel} (${aiRes.modelUsed})`;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Proceed to safe compact multi-step auto-repair below for free API tiers
  }

  // Safe multi-step / auto-repair pass for free API tiers:
  // If Pass 1A failed (e.g. token truncation on large JSON) or missed backgrounds/characters,
  // run a compact, smaller-budget repair call to complete missing custom geometry without preset fallback.
  const hasBgs = Boolean(partialLib?.backgrounds && Object.keys(partialLib.backgrounds).length > 0);
  const hasChars = Boolean(partialLib?.characters && Object.keys(partialLib.characters).length > 0);
  if (!hasBgs || !hasChars) {
    try {
      params.onProgress?.('Pass 1B: Compact auto-repair for bespoke custom worlds & characters...');
      const missingGroups = [
        ...(!hasBgs ? ['"backgrounds" (1 compact blank_canvas world with 8-12 layered shapes)'] : []),
        ...(!hasChars ? ['"characters" (1 original style:"custom" character with distinct non-circular or sculpted head contour & 8-10 shapes)'] : []),
        ...(!partialLib?.props || Object.keys(partialLib.props).length === 0 ? ['"props" (1-2 topic custom props with 6-8 shapes)'] : []),
      ];
      const compactSystemPrompt = `You are OmniFlow Compact Vector Asset Forger (Auto-Repair Pass).
Return ONLY valid, compact raw JSON (no markdown fences) with key "assetLibrary" containing ONLY: ${missingGroups.join(', ')}.
Use short numeric coordinates (max 2 decimals) and crisp customShapes so the response stays under 1800 tokens and never truncates.`;
      const repairRes = await generateStructuredJsonWithAiFallback({
        systemPrompt: compactSystemPrompt,
        userPrompt: `Topic: ${params.topic.slice(0, 140)}\nAspect: ${params.aspectRatio || '9:16'}\nPalette: ${params.style?.primaryBg || 'auto'} / ${params.style?.accentGlow || 'auto'}`,
        keys: params.keys,
        preferredKeyId: params.preferredKeyId,
        rotatePoolCursor: true,
        maxRetriesPerKey: 2,
        timeoutMs: 24_000,
        signal: params.signal,
        onKeyHealthUpdate: params.onKeyHealthUpdate,
        validateSchema: validateAssetLibPayload,
      });
      if (repairRes && repairRes.parsed) {
        const repairedLib = (
          repairRes.parsed.assetLibrary &&
          typeof repairRes.parsed.assetLibrary === 'object' &&
          !Array.isArray(repairRes.parsed.assetLibrary)
            ? repairRes.parsed.assetLibrary
            : repairRes.parsed
        ) as BlueprintAssetLibrary;
        partialLib = {
          backgrounds: { ...(repairedLib.backgrounds || {}), ...(partialLib?.backgrounds || {}) },
          characters: { ...(repairedLib.characters || {}), ...(partialLib?.characters || {}) },
          props: { ...(repairedLib.props || {}), ...(partialLib?.props || {}) },
        };
        if (!lastProviderLabel) {
          lastProviderLabel = `${repairRes.providerLabel} (${repairRes.modelUsed}, compact-repair)`;
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      // Fall through to deterministic bespoke enrichment below
    }
  }

  if (partialLib) {
    const audited = auditAndEnrichBespokeAssetLibrary(partialLib, auditCtx);
    return {
      assetLibrary: audited,
      providerLabel: lastProviderLabel || 'OmniFlow Bespoke Asset Forge (Auto-Repaired)',
      isLocalFallback: false,
    };
  }

  return {
    assetLibrary: auditAndEnrichBespokeAssetLibrary(undefined, auditCtx),
    providerLabel: 'OmniFlow Bespoke Asset Forge (Local Fallback)',
    isLocalFallback: true,
  };
}

