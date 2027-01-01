/**
 * OmniFlow Unified Single-File Blueprint Contract, Single Source of Truth Bounds,
 * and Strict Schema Validator + One-Click Auto-Fix Engine.
 *
 * Replaces ~50 KB of duplicated/conflicting `_aiBuilderInstructions` + `_aiStrictContract`
 * headers with ONE razor-sharp ~4.8–5.2 KB `_aiBuilderContract`, unifies all numeric
 * ranges across every AI & rendering service, and provides transparent schema diagnostics
 * (errors, warnings, auto-fixes) with zero silent field drops.
 */

import { STUDIO_REMIX_SAFE_DEFAULTS } from '../data/creatorPresets';
import {
  normalizeBlueprintAddons,
  runAddonSafe,
} from './addons/addonRegistry';
import {
  CLIP_TO_PREVIOUS_SUPPORTED_KINDS,
  isClipToPreviousSupportedKind,
  normalizeBlueprintBlendMode,
  VALID_BLUEPRINT_BLEND_MODES,
} from './blueprintCinematicFx';
import {
  isCustomAssetVaultEnabled,
  mergeVaultIntoAssetLibrary,
} from './customAssetVaultService';
import { estimateCssColorLuminance } from './indicTextMetrics';
import {
  buildJsonSourceMap,
  lookupJsonSourceLocation,
  type JsonSourceMap,
} from './addons/webgl3d/jsonSourceMap';
import {
  createEmptyWebgl3dHealthStats,
  validateWebgl3dShotConfig,
  type Webgl3dHealthStats,
  type Webgl3dValidationDiagnostic,
} from './addons/webgl3d/webgl3dValidator';
import {
  OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT,
  resolveRelativeTimeline,
} from './addons/relativeTimingAndTriggers';
import { isStrictHex6 } from './addons/webgl3d/overrideResolver';
import type { BlueprintAssetLibrary } from './mp4DirectorService';
import {
  applyDirectorEmotionToCharacter,
  getAiBuilderEngineModeSelector,
  getAiBuilderGoldenExamples,
  hasExplicitCustomBackgroundVectors,
  mapDirectorAudioMood,
  mapDirectorTransition,
  repairAndParseBlueprintJson,
  synthesizeParametricBackground,
  type AiBuilderEngineModeSelector,
  type AiBuilderPromptMode,
} from './parametricSynthesisEngine';

export type { AiBuilderEngineModeSelector, AiBuilderPromptMode };

export const BLUEPRINT_CONTRACT_BOUNDS = {
  zeroPresetCustomFirst: STUDIO_REMIX_SAFE_DEFAULTS.zeroPresetCustomFirst,
  charScale: { min: 0.4, max: 2.5, default: 1.0 },
  propScale: { min: 0.25, max: 3.0, default: 1.0 },
  voicePitch: { min: 0.65, max: 1.45, default: 1.0 },
  voiceRate: { min: 0.75, max: 1.35, default: 1.0 },
  durationSec: { min: 0.5, max: 180.0, default: 4.5 },
  cameraZoom: { min: 0.6, max: 3.5, default: 1.0 },
  zIndex: { min: -100, max: 200 },
  sfxVolume: { min: 0, max: 1, default: 0.65 },
  maxCharactersPerShot: 24,
  maxPropsPerShot: 64,
  maxEntityShapes: 1200,
  maxBackgroundShapes: 600,
  maxClipChildren: 96,
  maxClipDepth: 4,
  maxPolygonPoints: 256,
  maxSvgPathChars: 16_000,
  maxLayersPerShot: 48,
  maxLayerShapes: 200,
  maxCameraKeyframes: 48,
  maxParticleEmitters: 16,
  maxParticlesPerEmitter: 200,
  maxDialogueTurns: 40,
  maxPartKeyframes: 64,
  maxAssetLibraryBackgrounds: 128,
  maxAssetLibraryCharacters: 128,
  maxAssetLibraryProps: 200,
  maxAssetLibraryMedia: 250,
  maxAssetLibraryFonts: 32,
  maxInlineMediaBytes: 10_485_760, // 10 MB per inline SVG/data-URI asset (kept inline for portable JSON)
  softWarnActiveFrameShapes: 2000,
  softWarnShadowBlurShapes: 25,
} as const;

export type BlueprintContractTier = 'simple' | 'pro' | 'ultra';

export const ULTRA_BLUEPRINT_CONTRACT_BOUNDS = {
  ...BLUEPRINT_CONTRACT_BOUNDS,
  maxCharactersPerShot: 48,
  maxPropsPerShot: 128,
  maxEntityShapes: 2400,
  maxBackgroundShapes: 1200,
  maxCameraKeyframes: 96,
  maxParticleEmitters: 32,
  maxParticlesPerEmitter: 400,
  maxInlineMediaBytes: 26_214_400, // 25 MB in Ultra Mode
  softWarnActiveFrameShapes: 4000,
} as const;

export function resolveBlueprintContractBounds(
  tier?: BlueprintContractTier | string | null,
): typeof BLUEPRINT_CONTRACT_BOUNDS | typeof ULTRA_BLUEPRINT_CONTRACT_BOUNDS {
  return typeof tier === 'string' && tier.trim().toLowerCase() === 'ultra'
    ? ULTRA_BLUEPRINT_CONTRACT_BOUNDS
    : BLUEPRINT_CONTRACT_BOUNDS;
}

export function clampUnifiedCharScale(raw?: number, fallback = BLUEPRINT_CONTRACT_BOUNDS.charScale.default): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Number(
    Math.max(BLUEPRINT_CONTRACT_BOUNDS.charScale.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.charScale.max, raw)).toFixed(3),
  );
}

export function clampUnifiedPropScale(raw?: number, fallback = BLUEPRINT_CONTRACT_BOUNDS.propScale.default): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Number(
    Math.max(BLUEPRINT_CONTRACT_BOUNDS.propScale.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.propScale.max, raw)).toFixed(3),
  );
}

export function clampUnifiedVoicePitch(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return BLUEPRINT_CONTRACT_BOUNDS.voicePitch.default;
  return Number(
    Math.max(BLUEPRINT_CONTRACT_BOUNDS.voicePitch.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.voicePitch.max, raw)).toFixed(3),
  );
}

export function clampUnifiedVoiceRate(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return BLUEPRINT_CONTRACT_BOUNDS.voiceRate.default;
  return Number(
    Math.max(BLUEPRINT_CONTRACT_BOUNDS.voiceRate.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.voiceRate.max, raw)).toFixed(3),
  );
}

export const CANONICAL_VOICE_PROFILES = [
  'male_deep',
  'male_youth',
  'male_elder',
  'female_warm',
  'female_bright',
  'child_voice',
] as const;

export type CanonicalVoiceProfile = (typeof CANONICAL_VOICE_PROFILES)[number];

const VOICE_PROFILE_ALIAS_MAP: Record<string, CanonicalVoiceProfile> = {
  male_deep: 'male_deep',
  male_calm: 'male_deep',
  male_warm: 'male_deep',
  male_baritone: 'male_deep',
  male_bass: 'male_deep',
  male_narrator: 'male_deep',
  male_narrative: 'male_deep',
  male_authority: 'male_deep',
  male_bold: 'male_deep',
  male_hero: 'male_deep',
  male_serious: 'male_deep',
  male_strong: 'male_deep',
  madhur: 'male_deep',
  male: 'male_deep',
  male_youth: 'male_youth',
  male_young: 'male_youth',
  male_energetic: 'male_youth',
  male_bright: 'male_youth',
  male_teen: 'male_youth',
  male_casual: 'male_youth',
  male_friendly: 'male_youth',
  teen_male: 'male_youth',
  male_elder: 'male_elder',
  male_wise: 'male_elder',
  male_old: 'male_elder',
  male_sage: 'male_elder',
  male_guru: 'male_elder',
  male_grandfather: 'male_elder',
  elder_male: 'male_elder',
  sage: 'male_elder',
  female_warm: 'female_warm',
  female_soft: 'female_warm',
  female_gentle: 'female_warm',
  female_calm: 'female_warm',
  female_soothing: 'female_warm',
  female_narrator: 'female_warm',
  female_narrative: 'female_warm',
  female_mature: 'female_warm',
  female_deep: 'female_warm',
  female_motherly: 'female_warm',
  female_sweet: 'female_warm',
  woman_warm: 'female_warm',
  woman_soft: 'female_warm',
  swara: 'female_warm',
  female: 'female_warm',
  female_bright: 'female_bright',
  female_energetic: 'female_bright',
  female_young: 'female_bright',
  female_youth: 'female_bright',
  female_cheerful: 'female_bright',
  female_upbeat: 'female_bright',
  female_clear: 'female_bright',
  female_crisp: 'female_bright',
  teen_female: 'female_bright',
  girl: 'female_bright',
  child_voice: 'child_voice',
  child: 'child_voice',
  kid: 'child_voice',
  kid_voice: 'child_voice',
  child_male: 'child_voice',
  child_female: 'child_voice',
  boy: 'child_voice',
  little_boy: 'child_voice',
  little_girl: 'child_voice',
};

/**
 * Maps canonical and legacy/alias `voiceProfile` strings (e.g. `"female_soft"` -> `"female_warm"`)
 * into one of the 6 canonical `BlueprintVoiceProfile` values so voice synthesis never skips a speaker.
 */
export function normalizeVoiceProfileAlias(raw: unknown): CanonicalVoiceProfile | undefined {
  if (typeof raw !== 'string') return undefined;
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!slug) return undefined;
  if (VOICE_PROFILE_ALIAS_MAP[slug]) return VOICE_PROFILE_ALIAS_MAP[slug];
  if (slug.includes('child') || slug.includes('kid')) return 'child_voice';
  if (slug.includes('female') || slug.includes('woman') || slug.includes('girl') || slug.includes('swara')) {
    return /bright|energetic|young|youth|cheerful|upbeat|crisp/.test(slug) ? 'female_bright' : 'female_warm';
  }
  if (slug.includes('male') || slug.includes('man') || slug.includes('madhur')) {
    if (/elder|old|wise|sage|guru|grand/.test(slug)) return 'male_elder';
    if (/youth|young|teen|energetic|bright|casual/.test(slug)) return 'male_youth';
    return 'male_deep';
  }
  return undefined;
}

const GROUND_ANCHORED_PROP_TYPES = new Set<string>([
  'car',
  'suv',
  'bike',
  'chariot',
  'horse',
  'house',
  'tree',
  'table',
  'bed',
  'shop_counter',
  'doorway',
  'brand_logo',
]);

const GROUND_ANCHORED_PROP_HINT_RE =
  /\b(ground|floor|road|path|grass|earth|stage|platform|podium|pedestal|bench|chair|desk|table|bed|car|suv|bike|vehicle|chariot|rath|horse|cart|wagon|boat|ship|bridge|house|building|tree|rock|mountain|cliff|river|lake|water|pond|shore|bank|door|gate|wall|fence|counter|throne|altar|brand_logo)\b/i;

function isGroundAnchoredPropRecord(pr: Record<string, unknown>): boolean {
  if (pr.attachTo && typeof pr.attachTo === 'object') return true;
  if (pr.lockFeetToGround === true) return true;
  if (pr.gravity === true) return true;
  const typeStr = String(pr.type ?? '').trim().toLowerCase();
  if (GROUND_ANCHORED_PROP_TYPES.has(typeStr)) return true;
  const speciesStr = String(pr.species ?? '').trim().toLowerCase();
  if (speciesStr === 'horse' || speciesStr === 'quadruped') return true;
  const hint = `${pr.id ?? ''} ${pr.propId ?? ''} ${pr.assetRef ?? ''} ${pr.label ?? ''}`;
  if (GROUND_ANCHORED_PROP_HINT_RE.test(hint)) return true;
  return false;
}

export interface AiBuilderContractSpec {
  version: 'omniflow-ai-contract-v5.1';
  schemaVersion: 'omniflow-master-blueprint-v4' | 'omniflow-master-blueprint-v5';
  presetKind: 'master_video_blueprint';
  strictAiGuardrails: string[];
  coreRules: string[];
  workflow: {
    turn1: string;
    turn2: string;
  };
  coords: {
    backgroundShapes: string;
    entityCustomShapes: string;
    stagePosition: string;
  };
  shapes: {
    rect: string;
    rounded_rect: string;
    circle: string;
    ellipse: string;
    ring: string;
    star: string;
    polygon: string;
    path: string;
    arc: string;
    line: string;
    text: string;
    badge: string;
    image: string;
    connector: string;
    group: string;
    perspective_road?: string;
    fillGradient: string;
    compositing: string;
    partRoles: string[];
    surfaceDeform: string[];
  };
  enginePrimitives: {
    universalKeyframes: {
      appliesTo: string;
      schema: string;
      easings: string[];
      fallback: string;
      example: Record<string, unknown>;
    };
    parentChildGroup: {
      appliesTo: string;
      schema: string;
      maxDepth: number;
      behavior: string;
      example: Record<string, unknown>;
    };
    trimPathLineDraw: {
      appliesTo: string;
      schema: string;
      behavior: string;
      example: Record<string, unknown>;
    };
    globalTimeMotion: {
      appliesTo: string;
      schema: string;
      behavior: string;
      example: Record<string, unknown>;
    };
    lipSyncAndVisemes: {
      appliesTo: string;
      schema: string;
      visemeShapes: string[];
      behavior: string;
      example: Record<string, unknown>;
    };
    atWordAndAnimatedClipMask: {
      appliesTo: string;
      atWordSchema: string;
      atWordFallback: string;
      clipMaskSchema: string;
      examples: {
        atWord: Record<string, unknown>;
        animatedClipMask: Record<string, unknown>;
      };
    };
  };
  ranges: {
    charScale: [number, number];
    propScale: [number, number];
    voicePitch: [number, number];
    voiceRate: [number, number];
    durationSec: [number, number];
    cameraZoom: [number, number];
    zIndex: [number, number];
    maxCharactersPerShot: number;
    maxPropsPerShot: number;
    maxEntityShapes: number;
    maxBackgroundShapes: number;
    maxClipChildren: number;
    maxClipDepth: number;
    maxPolygonPoints: number;
    maxSvgPathChars: number;
    maxCameraKeyframes: number;
    maxParticleEmitters: number;
    maxParticlesPerEmitter: number;
    maxDialogueTurns: number;
    maxInlineMediaKB: number;
  };
  enums: {
    aspectRatios: string[];
    sceneTypes: string[];
    cameraMoves: string[];
    cameraAngles: string[];
    visualPresets: string[];
    bgmModes: string[];
    voiceModes: string[];
    characterPresets: string[];
    propTypes: string[];
    positions: string[];
    actions: string[];
    poses: string[];
    facing: string[];
    expressions: string[];
    facialExpressions: string[];
    emotions: string[];
    handGestures: string[];
    heldProps: string[];
    ambientEffects: string[];
    transitions: string[];
    sockets: string[];
    voiceProfiles: string[];
    sfx: string[];
  };
  sceneFields: {
    facialExpression: string;
    travelMotion: string;
    cardAndDiagramFields: string;
    fxAndTransitions: string;
  };
  extremeFeatures: {
    dialogueTurns: string;
    cameraKeyframes: string;
    cameraAndLightingFx: string;
    socketAttachment: string;
    propTrajectory: string;
    multiViewAndRigging: string;
    splitScreen: string;
    particleEmitters: string;
    waterlineGrounding: string;
  };
  engineModeSelector?: AiBuilderEngineModeSelector;
  goldenExamples?: Record<string, Record<string, unknown>>;
  optionalAddons?: Record<string, unknown>;
  minimalExample: Record<string, unknown>;
}

/**
 * Generates the comprehensive `_aiBuilderContract` (omniflow-ai-contract-v5.1)
 * embedded at the top of every exported, compiled, or generated OmniFlow Master
 * Blueprint JSON (zero artificial KB cap — prioritize clarity & complete examples).
 */
export function createCompactAiBuilderContract(): AiBuilderContractSpec {
  return {
    version: 'omniflow-ai-contract-v5.1',
    schemaVersion: 'omniflow-master-blueprint-v5',
    presetKind: 'master_video_blueprint',
    strictAiGuardrails: [
      '1. ZERO 8-DIGIT HEX COLORS: Always use 6-digit hex (#RRGGBB) plus a separate numeric "opacity" (0..1). Never emit #RRGGBBAA.',
      '2. ZERO UNDEFINED assetRef POINTERS: Every assetRef / backgroundAssetRef / #/assetLibrary/media/<id> MUST exist inside root assetLibrary.{backgrounds,characters,props,media}.',
      '3. ZERO NEGATIVE Y IN backgroundShapes: Keep all y, cy, y1, y2, and polygon/path points strictly >= 0 inside backgroundShapes[] (no off-canvas negative-Y rays).',
      '4. SAFE ZONES (x: 0.15..0.85, y: 0.18..0.76): Keep all titles, badges, callouts, and non-ground props within x: 0.15..0.85 (15..85%) and y: 0.18..0.76 (18..76%) so they never overlap top headers or bottom captions.',
      '5. ALWAYS INCLUDE TOP-LEVEL narration ALONGSIDE dialogueTurns[]: Every shot MUST carry clean spoken top-level "narration" even when dialogueTurns[] is present.',
      '6. DEFINE ONCE & REUSE VIA assetRef: Define reusable characters, props, and backgrounds ONCE inside root assetLibrary and keep per-shot entries minimal using assetRef.',
      '7. SINGLE-HIERARCHY LIMBS ONLY: Use EITHER parent roles (left_arm/right_arm/left_leg/right_leg) OR granular sub-roles (upper_arm/forearm/hand & thigh/shin/foot) per character — never mix overlapping limb sets.',
      '8. ZERO SAMPLE LEAK: Always regenerate topic, presetName, description, language, SEO (title/description/hashtags), brandName, footerHandle, and color palette freshly from the user topic.',
    ],
    coreRules: [
      'ONE FILE, OPTIONAL CONTRACT & TRUE ASSET REUSE: Keep language, format (9:16|16:9|1:1|4:5), audio, style, assetLibrary (backgrounds/characters/props/media/fonts), seo ({title,description,hashtags}) & shots[] in ONE JSON (_aiBuilderContract is optional on Lite imports and always accepted when present). Define reusable characters ONCE in assetLibrary.characters and keep per-shot character entries minimal ({characterId,assetRef,x/y/position,action,pose,expression,facialExpression,facing,turnYaw,fromX/toX}) instead of repeating full character objects across shots.',
      'ZERO-PRESET CUSTOM FIRST & SPRITE PACKS: Always default to sceneType:"custom", background:"blank_canvas"+canvasGradient+backgroundShapes[], style:"custom" chars+customShapes[] (or saved sprite packs resolved via baseSpriteId/libraryPosePackId), type:"custom" props, and custom text/badge shapes instead of preset comparison_card/diagram/checklist/characterPresets (legacy presets remain 100% accepted for backward compatibility). Prefer native vector shapes and self-contained offline media (#/assetLibrary/media/<key> or compact data:image/... within maxInlineMediaKB) over external network URLs.',
      'FACELESS / CHARACTER-FREE VIDEOS: characters:[] is 100% valid for faceless motion-graphics, explainer, diagram & facts videos — drive visual life via animated custom props[], backgroundShapes[], custom text/badge shapes, cameraKeyframes (zoom/orbitDeg), ambientEffect, particleEmitters & narration (speakerCharacterId is optional when characters:[]).',
      'GENRE RESET & ZERO SAMPLE LEAK: Always regenerate presetName, description, language, format.aspectRatio (9:16|16:9|1:1|4:5), visualPreset, style, seo ({title,description,hashtags}) & audio.bgmMode freshly from the user\'s actual topic — NEVER copy sample titles, sample SEO wording/hashtags, sample character names, or stale defaults (like vedic_astrology or vedic_tanpura) from a reference JSON.',
      'VISUAL SPEC & COLOR SHADE ADHERENCE: Whenever the user specifies a silhouette, outfit, proportions, or color palette/shade, strictly preserve and follow those user-defined visual specs & color shades instead of overriding them with unrelated defaults.',
      'FULL PALETTE FREEDOM & SKIN TONE DEFAULT: ZERO region, ethnicity, or forced-brown restrictions — support any skin tone, hair color, outfit palette, or custom hex shade the user requests. When skin tone is not explicitly specified, default human characters (head/neck/arms/hands) to a clean bright fair/warm-peach palette (base #F5C7A5, highlight #FFF0E2, soft shadow #D49A74) with soft gradients; always honor user-requested deeper, tanned, warm, or stylized shades.',
      'SINGLE-HIERARCHY LIMBS, MULTI-VIEW TURNS & HIGH-SHAPE RIGS: Support up to 24 chars/shot (10-24 crowds auto-space across 0.06..0.94), 64 props/shot, 1200 shapes/entity, 600 bgShapes/shot, 96 clipChildren@depth4, 256 polygon pts, 16000-char path.d. Use a clean single-hierarchy limb rig per character (EITHER parent left_arm/right_arm/left_leg/right_leg OR granular upper_arm/forearm/hand & thigh/shin/foot sub-roles — never duplicate overlapping limb sets). Use turnYaw (-180..360) + views:{front,side,back} for turns and back-views.',
      'GROUNDING, SEATED RIDERS, 3/4 FACING & FACE Z: Ground chars/props lock to footY via lockFeetToGround:true (floating:true|action:"flying" airborne). Keep left_leg x/cx negative and right_leg x/cx positive. Seated/driving riders (pose:"seated"|action:"driving") and meditating chars (pose:"meditating") should use clean left_leg/right_leg (or granular *_thigh/*_shin/*_foot) partRoles so knee-bend & lotus-tuck rigging activate automatically; seated riders preserve elevated y (0.45..0.88), NEVER include hardcoded ground shadows inside their customShapes, lock seat travel cleanly to moving vehicles/chariots without locking limb/pose/partKeyframes animation, and anchor name pills above head (headTopY-12px). 3/4 facing ("left"|"right") keeps both eyes, mouth & hair visible unless pose:"side_profile" is set. Draw head before blush/decor, eyes/mouth last.',
      'AUDIO, BRAND & VOICE LOCK: Always include top-level narration on every shot even when using dialogueTurns[] (clean spoken text, no JSON keys, ~2.4-2.8 wps). Always update audio.voiceMode to match language (en->en_neerja_india, mr->mr_marathi, gu->gu_gujarati, bn->bn_bengali, hi->hi_*). Rely on speakerCharacterId / dialogueTurns[].speakerCharacterId + canonical voiceProfile (male_deep|male_youth|male_elder|female_warm|female_bright|child_voice) in assetLibrary.characters instead of duplicating top-level shot.speaker or per-turn voiceProfile (legacy shot.speaker and aliases like female_soft->female_warm are auto-normalized). Set explicit brandName and footerHandle (or "" to hide them cleanly).',
      'PARTICLES, CLEAN BEAT TITLES & SAFE ZONES: Author particleEmitters x,y,width,height in 0..1 viewport fractions with layer:"behind_characters"|"foreground". Keep title:"" and badge:"" empty on clean visual/story/narration beats unless a script-derived headline is needed — NEVER emit generic filler labels. Keep all backgroundShapes y and polygon points >= 0 (no negative-Y off-canvas rays), keep safe zones x: 0.15..0.85 / y: 0.18..0.76 (non-ground props at y<=0.76), arrange >2 badges in a spacious 2x2 grid (not a cramped 4-badge row), and keep custom pill+text pairs clear of top headers (bubbles y>=headerBottom+14px), bottom captions (y<=76), and active subjects.',
      'EDIT PRESERVATION: Preserve shots[], x, y, scale, customShapes, partRole & durationSec on edits.',
      'NO 8-DIGIT HEX COLORS: Never use 8-digit hex strings like #00000030 or #E5737355. Always use 6-digit hex (#FFFFFF, #F59E0B) plus a separate numeric "opacity" key.',
      'ACCURACY & ANTI-TEMPLATE ORIGINALITY: Every visual, symbol, colour, and fact must logically match the script (verify facts or mark unverified; never present beliefs as guaranteed claims). Rotate narrative arc, hook style, visual mood, and colour palette every video so two videos never feel like copies of the same template.',
      'HIGH-CTR THUMBNAIL (shot_1): Rotate between Layout A (Classic Poster), Layout B (Split Contrast), Layout C (Action Close-up), and Layout D (Minimal Editorial). Keep 6–8% clearance between text and hero head (zero overlap), include soft rim halo (opacity 0.18–0.25) + 2–3 relevant props, and hold camera zoom: 1.0 for 0–0.15s before a gentle push-in (1.05–1.07).',
      'RETENTION PACING & SFX: Meaningful visual change every 1.5–2.2s, re-hook at 40–60%, no frame frozen >1s, natural ending (seamless loop only if story fits). Use SFX only on big hits with sfxVolume 0.20–0.30. Keep safe zones x 0.15–0.85, y 0.18–0.76 and bottom captions clear of faces/props.',
      'DETAILED CHARACTERS & PROPS: Avoid flat 1–2 shape props or stick-like limbs. Build 6–12 layered hero props (contact shadow, silhouette base, mid-tone fill, directional bevel/highlight, specular dot, soft outer halo opacity 0.14–0.24, strictly 6-digit #RRGGBB + numeric opacity). Prefer root renderMode:"volumetric_25d", lighting.lightDirectionDeg (0..360), parallaxSpeed (0.0 sky -> 1.2 fg) on backgroundShapes[], and 2–3 ascending cameraKeyframes[] with gentle zoom (1.0 -> 1.07) and subtle orbitDeg/pitchDeg (zero duplicate/unsorted t). Follow our verified single-hierarchy limb rig and exact coordinate origin cleanly with expressive eyes (white sclera + pupil + catchlight), layered hair, clothing details (collar/zipper/belt/dupatta), and consistent skin/shadow shades.',
      'WINDOW & FOREGROUND Z-ORDER: Setting y/lockFeetToGround:false/floating:true only stops ground snapping; to place a character behind a wall/window frame, set character.zIndex (e.g. 5) lower than the wall/frame zIndex (e.g. 15) and mark the wall/frame with layer:"mid" or fillRule:"evenodd" (outer wall + inner window cutout path).',
    ],
    workflow: {
      turn1: 'Before outputting JSON, return a short Step 1 plan: Dynamic Visual Brief (fresh #RRGGBB palette + numeric opacity derived from the script, lighting direction, mood, camera pacing — overridden only if user locks a Saved Style), Engine-Mode Choice (2d|25d|3d|hybrid), Fact & Logic Check, Idea Score (out of 10), Template-Risk Check, 3 Hooks (question / scene / myth-bust), 3 Thumbnail Concepts (Layout A/B/C/D), Shot Table (Time | Narration | Visual | Camera | SFX | Retention Hook), and Limitations. Wait for user "OK".',
      turn2: 'After user "OK", return ONE complete, valid downloadable omniflow-master-blueprint-v5 JSON (no placeholders, no truncation, zero broken $refs, 100% custom blank_canvas scenes, reusable assetLibrary.characters via assetRef) plus a short Audit (syntax, no 8-digit hex, explicit numeric overrides, SFX, duration, narration match, text-vs-hero clearance, anti-template variety) and SEO title/description/hashtags.',
    },
    coords: {
      backgroundShapes: '0..100% canvas (keep all polygon/path points & y strictly >= 0 — no negative-Y off-canvas rays); rect/rounded_rect/text/badge use center-origin (anchor:"center"); parallaxSpeed 0.0 sky->1.2 fg; use layer:"mid" or fillRule:"evenodd" with zIndex > char.zIndex to interleave foreground walls/windows over characters.',
      entityCustomShapes: 'Torso-relative character-local units around (0,0) (NEVER per-joint (0,0)! head negative Y, torso ~0, legs positive Y, left_* negative X, right_* positive X; 0..100 auto-normalized); pivotX/Y, partRole (including 16-joint limb sub-roles), motion.',
      stagePosition: 'Numeric 0..1 viewport (safeX 0.15..0.85, safeY 0.18..0.76, crowd 10-24 0.06..0.94, footY 0.78..0.88, seated rider y 0.45..0.88, skyY 0.20..0.40) OR named position ("left"|"center"|"right"|"top_left"|"top_right"|"bottom_left"|"bottom_right").',
    },
    shapes: {
      rect: '{kind:"rect",x,y,w,h,anchor?:"center"|"top_left",rx?,borderRadius?,fill,stroke?,strokeWidth?|lineWidth?,opacity?,surfaceDeform?} (default center x,y; always pass explicit anchor:"center" or "top_left")',
      rounded_rect: '{kind:"rounded_rect",x,y,w,h,anchor?:"center"|"top_left",borderRadius?|rx?,fill,stroke?,strokeWidth?|lineWidth?,opacity?} (default center x,y; always pass explicit anchor:"center" or "top_left")',
      circle: '{kind:"circle",cx|x,cy|y,r,fill,stroke?,strokeWidth?|lineWidth?,opacity?}',
      ellipse: '{kind:"ellipse",cx|x,cy|y,rx,ry,fill,stroke?,strokeWidth?|lineWidth?} (x,y,w,h ok)',
      ring: '{kind:"ring",cx|x,cy|y,r|outerRadius,innerRadius?,stroke,strokeWidth?|lineWidth?,opacity?}',
      star: '{kind:"star",cx|x,cy|y,r|outerRadius,innerRadius?,spikes?,fill,stroke?,strokeWidth?|lineWidth?,opacity?}',
      polygon: '{kind:"polygon",points:[[x,y],...],fill,stroke?,strokeWidth?|lineWidth?,closed?}',
      path: '{kind:"path",d:"M...Z",x?,y?,fill,stroke?,strokeWidth?|lineWidth?}',
      arc: '{kind:"arc",cx|x,cy|y,r,startDeg,endDeg,anticlockwise?,stroke,strokeWidth?|lineWidth?,fill?} (deg 0..360)',
      line: '{kind:"line",x1,y1,x2,y2,stroke,strokeWidth?|lineWidth?,lineCap?,lineDash?}',
      text: '{kind:"text",text,x,y,fontSize,fontFamily?,fill|textColor,strokeColor?,strokeWidth?,textOutline?,align?} (center x,y)',
      badge: '{kind:"badge",text,x,y,w?,h?,borderRadius?,fill,textColor?,stroke?,fontSize?} (center x,y)',
      image: '{kind:"image",src:"#/assetLibrary/media/id|data:image/... (preferred offline-safe) | https://...png/.webp",x,y,w,h,fit?,partRole?,pivotX?,pivotY?,spriteSheet?}',
      connector: '{kind:"connector",fromId,toId,connectorStyle,stroke,strokeWidth?|lineWidth?,drawStartT?,drawEndT?,arrowHead?}',
      group: '{kind:"group",x?,y?,cx?,cy?,pivotX?,pivotY?,scale?,rotationDeg?,opacity?,motion?,keyframes?,atWord?,children:Shape[]} (local coordinate container, recursive nesting up to depth 4)',
      perspective_road: '{kind:"perspective_road",horizonY?,roadWidthBottom?,roadWidthTop?,lanes?,speed?,curve?,asphaltColor?,stripeColor?,shoulderColor?,useGlobalTime?,segments?} (8..14 flat quads, 60fps mobile-safe)',
      fillGradient: '{type:"linear"|"radial",angleDeg?,x1?,y1?,x2?,y2?,cx?,cy?,r?,stops:[{offset,color}]}',
      compositing: `per-shape & layer blendMode ("source-over"|"screen"|"multiply"|"overlay"|"lighter"), shadowBlur (0..18), shadowColor, shadowOffsetX, shadowOffsetY, clipToPrevious:true (clips to immediately preceding zIndex-sorted shape; supported kinds: ${CLIP_TO_PREVIOUS_SUPPORTED_KINDS.join('|')}; open/text/image kinds line|arrow|bezier|arc|text|badge|image|connector fall back unclipped) | clipMask:true+clipChildren[] (keyframes[] on clipMask shape evaluate BEFORE ctx.clip() for smooth reveal animations)`,
      partRoles: [
        'head', 'hair', 'eyebrows', 'eyes', 'mouth',
        'neck', 'chest', 'mid_spine', 'pelvis', 'torso',
        'left_arm', 'right_arm', 'left_upper_arm', 'left_forearm', 'left_hand',
        'right_upper_arm', 'right_forearm', 'right_hand',
        'left_leg', 'right_leg', 'left_thigh', 'left_shin', 'left_foot',
        'right_thigh', 'right_shin', 'right_foot',
        'front_left_leg', 'front_right_leg', 'back_left_leg', 'back_right_leg',
        'cape', 'wing', 'left_wing', 'right_wing', 'left_wing_tip', 'right_wing_tip',
        'tail', 'tail_tip', 'snout', 'jaw', 'horns', 'wheel', 'front_wheel', 'back_wheel', 'spokes', 'decor',
      ],
      surfaceDeform: ['liquid', 'cloth', 'flame'],
    },
    enginePrimitives: {
      universalKeyframes: {
        appliesTo: 'ALL renderable entities: backgroundShapes[], props[], customShapes[], text, badge, image, group, and characters[]',
        schema: 'keyframes?: Array<{ t: number (0..1 normalized shot progress); x?: number; y?: number; scale?: number; rotationDeg?: number; opacity?: number; easing?: "linear"|"ease_in"|"ease_out"|"ease_in_out"|"ease_out_back" }>',
        easings: ['linear', 'ease_in', 'ease_out', 'ease_in_out', 'ease_out_back'],
        fallback: 'When keyframes is omitted or empty, renderer falls back 100% to static/motion/fromX..toX/trajectory behavior.',
        example: {
          kind: 'badge',
          text: 'Key Insight',
          x: 50,
          y: 22,
          fill: '#0F172A',
          stroke: '#38BDF8',
          textColor: '#F8FAFC',
          fontSize: 15,
          keyframes: [
            { t: 0, y: 18, scale: 0.86, opacity: 0, easing: 'ease_out_back' },
            { t: 0.2, y: 22, scale: 1.0, opacity: 1, easing: 'ease_out_back' },
            { t: 1.0, y: 21, scale: 1.02, opacity: 1, easing: 'ease_in_out' },
          ],
        },
      },
      parentChildGroup: {
        appliesTo: 'backgroundShapes[] and customShapes[]',
        schema: '{ kind: "group", x?: number, y?: number, cx?: number, cy?: number, pivotX?: number, pivotY?: number, scale?: number, rotationDeg?: number, opacity?: number, motion?: {...}, keyframes?: [...], atWord?: string, children: Shape[] }',
        maxDepth: 4,
        behavior: 'Applies ctx.save(), group evaluated position/opacity/rotation/scale around pivot, renders children[] in local coordinates (up to depth 4), then ctx.restore(). Works cleanly with clipMask and zIndex.',
        example: {
          kind: 'group',
          x: 50,
          y: 26,
          scale: 1,
          keyframes: [
            { t: 0, y: 30, scale: 0.9, opacity: 0, easing: 'ease_out' },
            { t: 0.25, y: 26, scale: 1.0, opacity: 1, easing: 'ease_out_back' },
          ],
          children: [
            { kind: 'rounded_rect', anchor: 'center', x: 0, y: 0, w: 72, h: 16, borderRadius: 10, fill: '#1E293B', stroke: '#34D399', strokeWidth: 2, opacity: 0.94 },
            { kind: 'text', x: 0, y: 0, text: 'Grouped Card Title', fontSize: 15, fill: '#ECFDF5', align: 'center' },
          ],
        },
      },
      trimPathLineDraw: {
        appliesTo: 'line, arc, path, and connector shapes',
        schema: 'drawStartT?: number (0..1), drawEndT?: number (0..1), arrowHead?: boolean',
        behavior: 'Computes p = clamp((t - drawStartT) / (drawEndT - drawStartT), 0, 1). Smoothly draws stroke using setLineDash/partial angle and resets setLineDash([]). When arrowHead:true and p > 0.05, draws a matching arrowhead at the live tip.',
        example: {
          kind: 'line',
          x1: 26,
          y1: 28,
          x2: 74,
          y2: 28,
          stroke: '#F59E0B',
          strokeWidth: 2.6,
          drawStartT: 0.15,
          drawEndT: 0.55,
          arrowHead: true,
        },
      },
      globalTimeMotion: {
        appliesTo: 'motion objects on backgroundShapes[], props[], customShapes[], and groups',
        schema: 'motion: { type: "rotate"|"pulse"|"float"|"flicker"|"sway", speed: number, amp?: number, useGlobalTime?: boolean }',
        behavior: 'When useGlobalTime:true, phase is computed from total video elapsed time (globalTimeSec) instead of resetting to 0 on every shot cut.',
        example: {
          kind: 'ring',
          cx: 50,
          cy: 34,
          r: 20,
          stroke: '#FDE68A',
          strokeWidth: 2,
          opacity: 0.34,
          motion: { type: 'rotate', speed: 0.12, useGlobalTime: true },
        },
      },
      lipSyncAndVisemes: {
        appliesTo: 'shot-level or character-level lip-sync metadata (active speaker)',
        schema: 'lipSync?: "rms_auto" (default automatic 60fps RMS amplitude envelope from AudioBuffer) | visemes?: Array<{ t: number (0..1); shape: "X"|"A"|"E"|"O"|"U"|"M"|"F" }>',
        visemeShapes: ['X', 'A', 'E', 'O', 'U', 'M', 'F'],
        behavior: 'Drives active speaker mouth openness deterministically in both Live Preview and 60fps Offline MP4 Export. When visemes[] is omitted, defaults automatically to rms_auto. Automatic micro-life adds subtle 3.5s/1.2% torso breathing, speech-peak head nod/tilt, and listener auto-facing.',
        example: {
          lipSync: 'rms_auto',
          visemes: [
            { t: 0.0, shape: 'X' },
            { t: 0.15, shape: 'A' },
            { t: 0.35, shape: 'O' },
            { t: 0.55, shape: 'E' },
            { t: 0.85, shape: 'M' },
            { t: 1.0, shape: 'X' },
          ],
        },
      },
      atWordAndAnimatedClipMask: {
        appliesTo: 'backgroundShapes[], props[], text, badge, group, and clipMask:true shapes with clipChildren[]',
        atWordSchema: 'atWord?: string (word from shot.narration; hidden at opacity 0 until resolved wordT, then smoothly eases in over 0.25s)',
        atWordFallback: 'If atWord is not found in narration, gracefully defaults to t = 0 (visible from frame 0 so nothing ever disappears silently).',
        clipMaskSchema: 'clipMask: true + keyframes[] + clipChildren: Shape[] — mask keyframes[] evaluate BEFORE ctx.clip() for smooth reveals (curtains, rising fills, progress bars).',
        examples: {
          atWord: {
            kind: 'badge',
            text: 'लक्ष्य',
            x: 70,
            y: 24,
            fill: '#1E293B',
            stroke: '#F59E0B',
            textColor: '#FEF08A',
            fontSize: 13,
            atWord: 'लक्ष्य',
          },
          animatedClipMask: {
            kind: 'rect',
            anchor: 'top_left',
            x: 16,
            y: 36,
            w: 68,
            h: 6,
            fill: '#0F172A',
            clipMask: true,
            keyframes: [
              { t: 0, scale: 0.05, easing: 'ease_out' },
              { t: 0.75, scale: 1.0, easing: 'ease_in_out' },
            ],
            clipChildren: [
              { kind: 'rounded_rect', anchor: 'top_left', x: 16, y: 36, w: 68, h: 6, borderRadius: 3, fill: '#34D399' },
            ],
          },
        },
      },
    },
    ranges: {
      charScale: [BLUEPRINT_CONTRACT_BOUNDS.charScale.min, BLUEPRINT_CONTRACT_BOUNDS.charScale.max],
      propScale: [BLUEPRINT_CONTRACT_BOUNDS.propScale.min, BLUEPRINT_CONTRACT_BOUNDS.propScale.max],
      voicePitch: [BLUEPRINT_CONTRACT_BOUNDS.voicePitch.min, BLUEPRINT_CONTRACT_BOUNDS.voicePitch.max],
      voiceRate: [BLUEPRINT_CONTRACT_BOUNDS.voiceRate.min, BLUEPRINT_CONTRACT_BOUNDS.voiceRate.max],
      durationSec: [BLUEPRINT_CONTRACT_BOUNDS.durationSec.min, BLUEPRINT_CONTRACT_BOUNDS.durationSec.max],
      cameraZoom: [BLUEPRINT_CONTRACT_BOUNDS.cameraZoom.min, BLUEPRINT_CONTRACT_BOUNDS.cameraZoom.max],
      zIndex: [BLUEPRINT_CONTRACT_BOUNDS.zIndex.min, BLUEPRINT_CONTRACT_BOUNDS.zIndex.max],
      maxCharactersPerShot: BLUEPRINT_CONTRACT_BOUNDS.maxCharactersPerShot,
      maxPropsPerShot: BLUEPRINT_CONTRACT_BOUNDS.maxPropsPerShot,
      maxEntityShapes: BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes,
      maxBackgroundShapes: BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes,
      maxClipChildren: BLUEPRINT_CONTRACT_BOUNDS.maxClipChildren,
      maxClipDepth: BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth,
      maxPolygonPoints: BLUEPRINT_CONTRACT_BOUNDS.maxPolygonPoints,
      maxSvgPathChars: BLUEPRINT_CONTRACT_BOUNDS.maxSvgPathChars,
      maxCameraKeyframes: BLUEPRINT_CONTRACT_BOUNDS.maxCameraKeyframes,
      maxParticleEmitters: BLUEPRINT_CONTRACT_BOUNDS.maxParticleEmitters,
      maxParticlesPerEmitter: BLUEPRINT_CONTRACT_BOUNDS.maxParticlesPerEmitter,
      maxDialogueTurns: BLUEPRINT_CONTRACT_BOUNDS.maxDialogueTurns,
      maxInlineMediaKB: Math.round(BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes / 1024),
    },
    enums: {
      aspectRatios: ['9:16', '16:9', '1:1', '4:5'],
      sceneTypes: ['cartoon_story', 'comparison_card', 'checklist', 'diagram', 'vedic_frame', 'custom_frame', 'custom'],
      cameraMoves: [
        'zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'beat_pulse',
        'slow_dolly', 'parallax_glide', 'kinetic_push', 'executive_pan', 'zoom_out_reveal', 'static_crisp', 'orbit360',
      ],
      cameraAngles: [
        'wide', 'medium', 'close_up', 'low_angle', 'over_shoulder',
        'eye_level', 'top_bird_eye', 'high_angle', 'low_angle_hero', 'dutch_tilt', 'orbit360',
      ],
      visualPresets: ['general_shorts', 'educational', 'storytelling', 'finance_facts', 'motivation', 'vedic_astrology', 'custom_topic'],
      bgmModes: ['none', 'auto_match', 'vedic_tanpura', 'tech_cyber', 'cinematic_rise', 'corporate_news', 'mystery_suspense', 'upload_bgm'],
      voiceModes: [
        'hi_madhur_male', 'hi_swara_natural', 'hi_dialogue_swara_madhur', 'hi_acharya_deep', 'hi_vikram_impact',
        'en_neerja_india', 'en_prabhat_male', 'mr_marathi', 'mr_manohar_male', 'gu_gujarati', 'gu_niranjan_male', 'bn_bengali', 'bn_bashkar_male',
      ],
      characterPresets: [
        'vedic_acharya', 'modern_jyotish', 'anime_hero', 'anime_student', 'curious_child',
        'indian_householder', 'corporate_mentor', 'female_seeker', 'young_entrepreneur', 'narrator_host',
      ],
      propTypes: [
        'custom', 'lightbulb', 'diya', 'lotus', 'kundali_wheel', 'scroll', 'book', 'chart', 'trophy', 'clock',
        'coins', 'compass', 'laptop', 'smartphone', 'scales_justice', 'megaphone', 'money_bag', 'heart_pulse',
        'star_icon', 'sparkles', 'car', 'bike', 'house', 'table', 'tree', 'rocket', 'crown', 'brain_diagram', 'moon_phase', 'brand_logo',
      ],
      positions: ['left', 'center', 'right', 'top_left', 'top_right', 'bottom_left', 'bottom_right'],
      actions: [
        'speaking', 'pointing', 'explaining', 'thinking', 'walking', 'running', 'jumping',
        'flying', 'swimming', 'meditating', 'namaste', 'waving', 'celebrating', 'idle', 'driving',
        'throwing', 'reading', 'working_laptop', 'turning', 'spinning', 'action_pose',
      ],
      poses: ['standing', 'seated', 'meditating', 'side_profile', 'back_view', 'dynamic'],
      facing: ['front', 'left', 'right', 'back'],
      expressions: ['calm', 'happy', 'confident', 'thinking', 'surprised', 'serious', 'neutral'],
      facialExpressions: ['neutral', 'happy', 'laughing', 'shocked', 'angry', 'sad', 'suspicious', 'focused', 'confident'],
      emotions: ['neutral', 'happy', 'laughing', 'shocked', 'angry', 'sad', 'suspicious', 'focused', 'confident'],
      handGestures: ['none', 'pointing', 'explaining', 'namaste', 'thumbs_up', 'thinking_chin', 'holding_prop'],
      heldProps: ['none', 'phone', 'book', 'laptop', 'bag', 'mic', 'stick', 'tool', 'sword', 'trishul', 'bow', 'shield', 'diya', 'lotus', 'wand'],
      ambientEffects: ['none', 'sun_dust', 'rain', 'snow', 'sparks', 'petals', 'speed_lines', 'flower_shower', 'lightning', 'fireflies', 'divine_aura', 'confetti', 'mist'],
      transitions: ['cut', 'smooth_fade', 'slide_left', 'zoom_through', 'flash_impact', 'iris_circle', 'wipe_right', 'wipe_up', 'blur_dissolve', 'glitch_cut', 'whip_pan', 'light_leak', 'zoom_blur'],
      sockets: ['rightHandSocket', 'leftHandSocket', 'headSocket', 'backSocket', 'chestSocket'],
      voiceProfiles: ['male_deep', 'male_youth', 'male_elder', 'female_warm', 'female_bright', 'child_voice'],
      sfx: ['none', 'temple_bell', 'thunder', 'whoosh', 'sword', 'wind', 'sparkle', 'footsteps', 'bell', 'chime', 'pop'],
    },
    sceneFields: {
      facialExpression: 'char.facialExpression (neutral|happy|laughing|shocked|angry|sad|suspicious|focused|confident) + optional char.expressionMix:{eyes?,eyebrows?,mouth?,transitionSec?:0.15..0.20} drives independent brow/eye/mouth rigging with ease_out_back transitions and ~3.5s staggered auto-blink.',
      travelMotion: 'char/prop fromX, toX, fromY?, toY? (0..1 stage coords) or motionPath:{fromX,toX,fromY?,toY?,easing?}.',
      cardAndDiagramFields: 'shot.items[] (checklist/diagram steps), shot.leftLabel/leftText/rightLabel/rightText (comparison_card), shot.highlightCallout (callout banner), shot.houses[] (1..12) & kundali_wheel prop.houseMarkers:{"10":["PlanetA","PlanetB"]}.',
      fxAndTransitions: 'shot.transition (BlueprintTransitionType including light_leak, zoom_blur, whip_pan, glitch_cut + "glitch" alias), shot.ambientEffect (BlueprintAmbientEffect), shot.sfx (BlueprintShotSfxCue) + shot.sfxVolume (0..1).',
    },
    extremeFeatures: {
      dialogueTurns: '[{speakerCharacterId|speakerId,text,voiceProfile?,voicePitch?,voiceRate?,emotion?,pauseAfterSec?}] (auto-focuses active speaker up to 1.12x; inherits voiceProfile from assetLibrary.characters—only set voiceProfile on a turn to override voice; omit redundant top-level shot.speaker)',
      cameraKeyframes: '[{t:0..1,x:0..100,y:0..100,zoom,pitchDeg?,rollDeg?,rotationDeg?,orbitDeg?,fromOrbitDeg?,toOrbitDeg?,targetX?,targetY?,tiltDeg?,easing?}]',
      cameraAndLightingFx: 'shot.camera|shot.cameraAngle (eye_level|top_bird_eye|high_angle|low_angle_hero|dutch_tilt|orbit360), shot.pitchDeg (-45..60), shot.rollDeg (-18..18; cameraRig clamps -18..18, 3D cameraPreset clamps -45..45), shot.orbitDeg|fromOrbitDeg|toOrbitDeg (-360..360), targetX (50), targetY (65), shot.tiltDeg (-30..30), shot.depthOfField, shot.motionBlur, shot.lightDirectionDeg (0..360), renderMode ("2d" default | "volumetric_25d" procedural 3D-look shading, rim light & extrusion). Precedence: cameraKeyframes[] overrides cameraMove / cameraAngle when present.',
      socketAttachment: 'prop.attachTo:{characterId,socket,offsetX?,offsetY?,rotateWithLimb?}',
      propTrajectory: 'prop.trajectory:{type:"arc"|"linear"|"homing",startT,endT,toX,toY,arcHeight?,spinDegPerSec?}',
      multiViewAndRigging: 'char/prop views:{front:[],side:[],back:[]}, turnDeg|turnYaw (-180..360), turnPitch (-45..45), ikTargets:{leftHand?,rightHand?,leftFoot?,rightFoot?}, lockFeetToGround:true, partKeyframes:[{t,partRole,rotationDeg?,x?,y?,scale?}] (supports granular 16-joint partRoles)',
      splitScreen: 'shot.splitScreen:{layout:"vertical"|"horizontal"|"grid",dividerColor?,dividerWidth?,panels:[...]} (vertical auto-maps left x<0.5 & right x>=0.5 stage halves)',
      particleEmitters: '[{id?,x,y,width?,height?,shape:"circle"|"ellipse"|"star"|"leaf"|"petal"|"spark"|"bubble"|"polygon"|"flower"|"confetti"|"ember"|"snowflake"|"heart",count|rate,vx?,vy?,wind?,gravity?,spinDegPerSec?,size?,color?,secondaryColor?,opacity?,lifeSec?,layer?:"behind_characters"|"foreground"}]',
      waterlineGrounding: 'inWater:true|action:"swimming" clips under water; walkOnWater:true|floating:true overrides shore-snap; lockFeetToGround:true (default) anchors planted feet to footY',
      optionalRigConstraints: 'Optional on props/characters/shapes: parentId?, pivotOffset?:{x,y}, attachMode?:"rigid"|"hinge"|"follow", minDeg?, maxDeg?, followLag?:0..1, rigConstraint?:{parentId?,pivotOffset?,attachMode?,minDeg?,maxDeg?,followLag?}',
      optionalSurfaceMaterial: 'Optional on shapes/props: material?:{enabled:true,preset:"matte"|"gloss"|"metallic"|"cosmic_glass"|"velvet",baseColor?:"#RRGGBB",intensity?:0..1.5}',
      optionalAvianLocomotion: 'Optional on bird props/entities: avianLocomotion?: { enabled: true, mode: "hover"|"flap"|"glide"|"takeoff", flapSpeed?: number, amplitude?: number }',
      optionalQuadrupedLocomotion: 'Optional on animal props/entities: quadrupedLocomotion?: { enabled: true, gait: "idle"|"walk"|"trot"|"gallop", speed?: number, phaseOffset?: number }',
      optionalPlantWind: 'Optional on tree/plant/grass/leaf props: plantWind?: { enabled: true, mode: "calm"|"breeze"|"gust", strength?: number, swaySpeed?: number, phaseOffset?: number, growthReveal?: boolean }',
      optionalVehicleRig: 'Optional on car/bike/chariot/vehicle props: vehicleRig?: { enabled: true, wheelSpeed?: number, suspensionAmp?: number, doorOpenT?: number }',
      optionalLights: 'Optional per-shot lights[]: [{ id?, enabled?:true, type:"radial"|"cone"|"directional", color:"#RRGGBB", opacity?:0..0.85, x?, y?, attachTo?, offsetX?, offsetY? (entity-relative px scaled with entity scale @1080px short edge when attachTo is set; % of frame when unattached), radius?, angleDeg?, spreadDeg?, layer?:"behind_all"|"behind_target"|"overlay", blendMode?:"screen"|"soft-light"|"lighter", keyframes?:[{t,x?,y?,offsetX?,offsetY?,angleDeg?,radius?,opacity?,color?,easing?}], motion?:{type:"pulse"|"flicker"|"sweep"|"drift",amp?,speedHz?,phase?} }] — 3-layer rule: global mood (type:"directional", layer:"overlay", opacity:0.18..0.35, blendMode:"screen" on dark canvases for visible glow/pulse or "soft-light" for subtle tint on light canvases); hero focus sun/moon/spotlight (type:"radial", layer:"behind_target"|"behind_all", radius:45..75, opacity:0.45..0.75, or type:"cone" with y:0 for top-edge spotlights or attachTo with prop-local offsetX/offsetY); keep 1–3 lights/shot and max opacity<=0.85 (zero change when omitted)',
      optionalCameraControls: 'Optional Phase 2 camera smoothing & coordinate controls (on shot.camera / shot or cameraKeyframes[]): smoothing? | cameraSmoothing? (0..1 critically damped easing), autoFocusDamping? (0..1 active-speaker zoom/pan damping), carryFromPrevShot? (boolean seamless camera carry across cuts), coordMode? | cameraCoordMode? ("percent" | "normalized"). Legacy defaults apply when omitted.',
      optionalSpriteSheet: 'Optional sprite-sheet atlas animation on kind:"image", characters[], and props[] (reuses unified LRU image cache & rolling preload window): spriteSheet?: { src: string, cols: number, rows: number, frameCount?: number, fps?: number, loop?: boolean, pingPong?: boolean, startFrame?: number, endFrame?: number, useGlobalTime?: boolean, flipX?: boolean }.',
      optionalPerspectiveRoad: 'Optional 60fps flat-quad perspective road inside backgroundShapes[]: { kind: "perspective_road", horizonY?: number, roadWidthBottom?: number, roadWidthTop?: number, lanes?: number (1..8), speed?: number, curve?: number, asphaltColor?: "#RRGGBB", stripeColor?: "#RRGGBB", shoulderColor?: "#RRGGBB", useGlobalTime?: boolean, segments?: number (clamped 8..14 flat quads, zero shadowBlur/gradients) }.',
    } as AiBuilderContractSpec['extremeFeatures'] & {
      optionalRigConstraints: string;
      optionalSurfaceMaterial: string;
      optionalAvianLocomotion: string;
      optionalQuadrupedLocomotion: string;
      optionalPlantWind: string;
      optionalVehicleRig: string;
      optionalLights: string;
      optionalCameraControls: string;
      optionalSpriteSheet: string;
      optionalPerspectiveRoad: string;
    },
    optionalAddons: {
      status: 'optional_opt_in_addon_layer',
      safetyNote:
        '100% backward compatible with v4/v5 blueprints. Legacy shots that omit these keys skip all add-on modules automatically, and runtime errors are isolated per add-on.',
      featureFlags: 'addons?: { universalKeyframes?: boolean, weatherParticles?: boolean, cameraLensRig?: boolean, colorGrading?: boolean, webgl3d?: boolean }',
      engineLayer: 'engineLayer?: "2d" | "webgl_3d" (default "2d"; "webgl_3d" enables opt-in lazy-loaded Three.js background layer)',
      universalKeyframesPlus: {
        status: 'active',
        appliesTo: 'backgroundShapes[], props[], characters[], customShapes[] keyframes[]',
        properties: {
          blur: 'number (0..8)',
          fill: 'string (CSS hex/color)',
          strokeWidth: 'number (0..40)',
          clipProgress: 'number (0..1 reveal)',
          shadowBlur: 'number (0..18)',
          cubicBezier: '[x1, y1, x2, y2] (x in 0..1, y in -2..2)',
          spring: '{ stiffness: 1..1000, damping: 0.1..200, mass: 0.1..50 }',
        },
      },
      particleEmittersPlus: {
        status: 'active',
        schema: 'shape?: "line" | "circle" | "polygon" | "glow", vx?, vy?, gravity?, turbulence? (0..2), trailLength? (0..80)',
      },
      cameraLensRig: {
        status: 'active',
        handheld: 'handheld?: { amp: 0..24, freq: 0.05..3.0 } (organic breathing sway, separate from impact shake)',
        shake: 'shake?: { amp: 0..40, freq: 0..30, startT: 0..1, endT: 0..1 } (shot or shot.camera)',
        depthOfField: 'depthOfField?: { focalY?: 0..1, blurAmount?: 0..6 } (preserves existing { focusZ, blurPx })',
        cameraKeyframes: 'x (0..100), y (0..100), zoom (0.6..3.5), pitchDeg (-45..60), rollDeg (-18..18), orbitDeg (-360..360), targetX (0..100), targetY (0..100), focusY/focalY (0..1), blurAmount (0..6), cubicBezier, spring',
      },
      colorGrading: {
        status: 'active',
        schema: '{ contrast?: 0.2..2.5, saturation?: 0..2.5, brightness?: 0.2..2.5, vignette?: 0..1, tintHex?: "#RRGGBB", tintOpacity?: 0..0.6 }',
      },
      webgl3d: {
        status: 'active',
        schema: 'webgl3d?: { resolutionScale?: 0.4..0.75, backgroundColor?: "#RRGGBB", transparent?: boolean, mergeStatic?: boolean, camera?: { fov?: 18..95, position?: [x,y,z]|{x?,y?,z?}, target?: [x,y,z]|{x?,y?,z?} }, meshes?: [{ id?, parentId?, pivotOffset?: [x,y,z]|{x?,y?,z?}, kind?: "mesh"|"group", geometry?: "box"|"sphere"|"plane"|"cylinder"|"cone"|"torus"|"icosahedron"|"capsule"|"lathe"|"extrude"|"tube", size?: number|[x,y,z], width?, height?, depth?, segments?: 2..64, radius?, radiusTop?, radiusBottom?, length?, tube?, points?: [[r,y]|{r?,x?,y}], outline?: [[x,y]]|{ enabled?, color?, thickness? }, outlinePoints?: [[x,y]], outlineStyle?: { enabled?, color?, thickness? }, curveSegments?: 2..12, bevel?: boolean, path?: [[x,y,z]], radiusTaper?: [start,end], tubularSegments?: 4..24, radialSegments?: 3..8, phiStartDeg?: number, phiLengthDeg?: 10..360, position?: [x,y,z]|{x?,y?,z?}, rotationDeg?: [x,y,z]|{x?,y?,z?}, scale?: number|[x,y,z]|{x?,y?,z?}, materialId?, material?, fog?: boolean, mergeStatic?: boolean, mergeGroup?: string, spinDegPerSec?: [x,y,z]|{x?,y?,z?}, proceduralMotion?, springFollow?, audioReactive?, blink?, gazeTarget?, clothWave?, waterShader?, keyframes?: [{ t, position?: [x,y,z]|{x?,y?,z?}, rotationDeg?: [x,y,z]|{x?,y?,z?}, scale?: number|[x,y,z]|{x?,y?,z?}, opacity?, color?, easing?, cubicBezier?, spring? }] }], lights?: [{ type?: "ambient"|"hemisphere"|"directional"|"point"|"spot", color?: "#RRGGBB", groundColor?: "#RRGGBB", intensity?: 0..12, position?: [x,y,z]|{x?,y?,z?}, castShadow?: boolean }], materials?: [{ id?, shaderMode?: "pbr"|"toon", toonSteps?: 2..5, toonBands?: number[], color?, roughness?, metalness?, clearCoat?, clearcoatRoughness?, sheen?, sheenColor?, sheenRoughness?, transmission?, thickness?, ior?, emissive?, emissiveIntensity?, fog?: boolean, proceduralNoise?, canvasMap?, displacementMap?, opacity? }], volumetricFog?: boolean|{ enabled?: boolean, color?: "#RRGGBB", density?: 0.002..0.25, near?: 0..80, maxFog?: 0.02..1 }, hdriSky?: boolean|"#RRGGBB"|{ enabled?: boolean, topColor?: "#RRGGBB", horizonColor?: "#RRGGBB", bottomColor?: "#RRGGBB", exposure?: 0.3..2.0, envIntensity?: 0..1.5, sunDir?: [x,y,z], sunSize?: 0..0.35, sunHalo?: 0..1, sunColor?: "#RRGGBB", starDensity?: 0..1, clouds?: boolean|{ enabled?, coverage?: 0..1, speed?: -1..1, scale?: 0.3..12, color?: "#RRGGBB", opacity?: 0..1 } }, planarReflection?: boolean|{ enabled?: boolean, y?: number, width?: 2..120, depth?: 2..120, opacity?: 0.05..0.85, tintColor?: "#RRGGBB" } }',
        primitives: 'box | sphere | plane | cylinder | cone | torus | icosahedron | capsule | lathe | extrude | tube | terrain | ribbonPath (lathe uses points: [[radius,y]] 2..32 pts; extrude uses outline/outlinePoints [[x,y]] 3..32 pts + optional depth/bevel/curveSegments<=12; tube uses path [[x,y,z]] 2..32 pts + tubularSegments<=24/radialSegments<=8/radiusTaper; terrain uses procedural noise + carvePath[] + elevationColors[]; ribbonPath uses path[] flat bank-aligned strip; named dimension args override size; size accepts number or [number, number, number])',
        hierarchy: 'parentId links child pivot group to parent id (max depth 16; orphans, self-parents, and cycles fall back safely to root scene); pivotOffset rotates around joint anchor; kind: "group" creates empty transform node',
        keyframes: 'Max 32 deterministic keyframes per mesh (position, rotationDeg, scale, opacity, color, easing, cubicBezier, spring) driven by sceneProgress',
        materials: 'shaderMode?: "pbr"|"toon" (toon uses toonSteps 2..5 or toonBands[] stepped gradientMap + single-pass BackSide smooth-normal mesh.outline/outlineStyle, max 24 outlined meshes), color ("#RRGGBB"), roughness (0..1; defaults to 0.06 when transmission > 0.01), metalness (0..1; defaults to 0 when transmission > 0.01), clearCoat/clearcoat (0..1; defaults to 0.9 when transmission > 0.01), clearcoatRoughness (0..1), sheen (0..1), sheenColor ("#RRGGBB"), sheenRoughness (0..1), transmission (0..1; crystal attenuation + translucent DoubleSide fallback on software GL), thickness (0..5), ior (1.0..2.333), emissive ("#RRGGBB"), emissiveIntensity (0..3), fog?: boolean (high-emissive >= 0.8 auto-opts out when omitted), opacity (0.05..1), transparent, wireframe, proceduralNoise, canvasMap, displacementMap',
        proceduralNoise: 'boolean | { enabled?, type?: "fbm"|"grid"|"stripes"|"cells", seed?, size?: 64..256 (default 128), freq?: 0.5..24, octaves?: 1..4, repeat?: number|[x,y]|{x?,y?} (0.25..16), albedoMap? (default true), color?, secondaryColor?, contrast?: 0..1, bumpMap? (default true), bumpScale?: 0..0.15, roughnessMap? (default true), roughnessRange?: [min, max] }',
        canvasMap: '{ size?: 128..512, coordSpace?: "normalized"|"pixel", backgroundColor?: "#RRGGBB", transparent?: boolean, layers: [{ kind: "rect"|"roundedRect"|"circle"|"ellipse"|"arc"|"polygon"|"polyline"|"bezier"|"text", ... }] } — static vector 2D-to-3D face/decal texture (max 8/shot, auto polygonOffset on transparent decals)',
        proceduralMotion: 'Track or array (max 6 tracks/mesh): { wave?: "sin"|"cos"|"bounce"|"triangle"|"dampedNoise", property?: "position"|"rotationDeg"|"scale", axis?: "x"|"y"|"z", amp?: number|[x,y,z]|{x?,y?,z?} (position -20..20, rotationDeg -180..180, scale -2..2), freq?: 0..12 (Hz), phase?: rad, phaseDeg?: deg, offset?: number|[x,y,z]|{x?,y?,z?} } driven deterministically by globalSec',
        springFollow: 'boolean | { enabled?, lagSec?: 0.02..0.45 (default 0.12), stiffness?: 1..40 (default 12), damping?: 0.1..2.0 (default 0.72), maxAngleDeg?: 0..65 (default 28), maxOffset?: 0..2 (default 0.35), gravity?: -2..2, axes?: [x,y,z]|{x?,y?,z?} (-2..2) } — seek-deterministic velocity lag (max 24 spring nodes)',
        audioReactive: 'Track or array (max 4 tracks/mesh): { source?: "energy"|"openness"|"width" (default "energy"), target?: "scaleY"|"scaleX"|"scaleZ"|"scale"|"positionY"|"rotationX"|"emissiveIntensity", amp?: number (-90..90), min?: number, max?: number, offset?: number } driven by shot audio RMS / 2-channel viseme openness & width',
        blink: 'boolean | { enabled?, intervalSec?: 1.2..10 (default 3.5), durationSec?: 0.08..0.45 (default 0.16), phaseSec?: -10..10, minScaleY?: 0.04..0.6 (default 0.08) } — smooth deterministic eyelid blink cadence',
        gazeTarget: 'boolean | "camera" | meshId | [x,y,z] | { target?, maxYawDeg?: 0..60, maxPitchDeg?: 0..45, weight?: 0..1, invertZ?: boolean } — clamped head/eye aim without full lookAt flips',
        clothWave: 'boolean | { enabled?, amp?: 0..0.6 (default 0.12), freq?: 0.5..12 (default 3.2), speed?: 0..8 (default 2.4), pinEdge?: "top"|"bottom"|"left"|"right"|"center"|"none" (default "top"), axis?: "x"|"y"|"z" (default "z"), segments?: 4..24 (default 12) } — GPU vertex wave + DoubleSide shading on plane/box cloth meshes (max 8 cloth shaders/shot)',
        waterShader: 'boolean | { enabled?, waveFreq?: 0.2..16 (default 3.5), waveAmp?: 0..1.5 (default 0.08), speed?: 0..6 (default 1.4), baseColor? ("#RRGGBB"), deepColor? ("#RRGGBB"), highlightColor? ("#RRGGBB"), reflectivity?: 0..1 (default 0.65), opacity?: 0.1..1 (default 0.92), segments?: 4..64 (default 48), fresnelPower?: 0.5..8, foamWidth?: 0..1 (default 0), foamColor?: "#RRGGBB" (default "#FFFFFF"), flowSpeed?: -8..8 (default 0), flowDir?: [x,z], waveHeight?: 0..2.5 } — single-pass GLSL plane & ribbonFlow shader with rotated swells, directional flow, shoreline/crest foam blended before fog, & per-fragment ripple normals (max 2 water meshes/shot; 4 ultra)',
        lights: 'Max 6 items. Valid type: "ambient"|"hemisphere"|"directional"|"point"|"spot" (unknown/omitted defaults to "directional"). Optional keys: color ("#RRGGBB", fallback "#FFFFFF"), groundColor (hemisphere only, "#RRGGBB", fallback "#1E293B"), intensity (0..12, default 1), position ([x,y,z]|{x?,y?,z?}, directional/point/spot only, default [4,6,4]), castShadow?: boolean. At most 1 primary shadow-casting light is enabled per shot (explicit castShadow: true wins, else strongest directional light > 0); rim/fill/point lights never cast double shadows. point uses fixed distance 60 & quadratic decay 2; spot uses fixed distance 80, angle pi/5, penumbra 0.5, & decay 2 (values ~2..12 drive physically scaled falloff; 0 = off). Omitted lights injects 3 neutral defaults (hemisphere #E2E8F0/#1E293B 0.7, directional #FFFBEB 1.8 [5,8,6], point #38BDF8 0.9 [-5,3,-3]); explicit lights: [] adds zero lights.',
        volumetricFog: 'boolean | { enabled?: boolean, color?: "#RRGGBB", density?: 0.002..0.25, near?: 0..80, maxFog?: 0.02..1, heightFalloff?: 0..2, baseY?: -100..100 }. Enabled when true or object with enabled !== false ({} enables). color falls back to backgroundColor (default "#0B1120"); density default 0.045; near skips foreground attenuation, maxFog preserves crisp far silhouettes, and heightFalloff adds height-exponential valley/mist attenuation anchored at baseY. Materials with emissiveIntensity >= 0.8 auto-skip fog unless fog: true.',
        hdriSky: 'boolean | "#RRGGBB" | { enabled?: boolean, topColor?: "#RRGGBB", horizonColor?: "#RRGGBB", bottomColor?: "#RRGGBB", exposure?: 0.3..2.0, envIntensity?: 0..1.5, sunDir?: [x,y,z], sunSize?: 0..0.35, sunHalo?: 0..1, sunColor?: "#RRGGBB", starDensity?: 0..1, clouds?: boolean|{ enabled?, coverage?: 0..1, speed?: -1..1, scale?: 0.3..12, color?: "#RRGGBB", opacity?: 0..1 }, generateEnvMap?: boolean }. Enabled when true, any string (even "" or "none" enables fallback sky), or object with enabled !== false. Setting sun/starDensity/clouds mounts a camera-centered procedural BackSide sky dome (opaque scenes only; skipped in transparent/hybridSandwich). generateEnvMap: true bakes one-time sky-synced PMREMGenerator IBL into scene.environment per worldKey (skipped on draft/software GL, disposed on rebuild/teardown). Only false/omitted/{ enabled: false } disables.',
        planarReflection: 'boolean | { enabled?: boolean, y?: number, width?: 2..120, depth?: 2..120, opacity?: 0.05..0.85, tintColor?: "#RRGGBB" }. Enabled when true or object with enabled !== false ({} enables). Defaults: y 0 (unclamped), width 24, depth 24, opacity 0.35, tintColor "#CBD5E1". Non-boolean/non-object silently disables. Max 1 plane.',
        defaultsAndHybrid: 'Zero-default awareness: omitting lights injects 3 neutral studio lights — pass explicit lights: [] for dark/emissive-only scenes; omitting backgroundColor defaults to "#0B1120" (set backgroundColor or transparent: true); enable hdriSky when using metallic or transmissive crystal materials so IBL reflections appear; for 2D characters over 3D backdrops, pair top-level characters[] (lipSync: "rms_auto", facialExpression, autoBlink) with engineLayer: "webgl_3d" (rim light auto-tints from lights[0].color); NEVER copy sample character names, hex palettes, or prompt motifs.',
        transforms: 'position, rotationDeg, pivotOffset, spinDegPerSec accept [x,y,z] (length >= 3) or {x?,y?,z?} ONLY (default [0,0,0], unclamped; scalar or length < 3 silently reverts to default). scale accepts number (clamped 0.001..100) | [x,y,z] | {x?,y?,z?} (clamped -100..100 per axis; |v| <= 1e-4 including 0 reverts to fallback 1). camera.position (default [0,2.4,7.5]) and camera.target (default [0,0.4,0]) follow the same [x,y,z]|{x?,y?,z?} rule.',
        colorRule: 'Strict 6-digit "#RRGGBB" required for lights, volumetricFog, hdriSky, and planarReflection colors; #RGB, #RRGGBBAA, rgb(...), and named colors silently revert to field fallbacks.',
        assetLibraryModels3d: 'Optional root assetLibrary.models3d?: Record<string, { materials?: [], meshes: [], defaultAction?: string, actions?: Record<string, { keyframes?, proceduralMotion?, spinDegPerSec? }> }>. Instantiate in webgl3d.meshes[] via { assetRef|refModel: "modelId", id?, idPrefix?, position?, rotationDeg?, scale?, parentId?, action?, materialOverrides?, meshOverrides? }. Expands into transform group + namespaced child meshes/materials (auto-remapping parentId, gazeTarget, expressionTrack.targets, and meshOverrides) and enforces tier-aware mesh/material caps (64/112/160/320 with mergeStatic), 24-outline, 8 GPU / 32 logical canvasMap (16/64 ultra).',
        moodPresets: 'Optional webgl3d.mood?: "studio"|"golden_hour"|"cyberpunk_neon"|"sunset"|"moonlit"|"overcast"|"noir"|"emerald_forest" — 1-click cinematic defaults for sky, RoomEnvironment IBL, fog, godRays, contactShadow, and lights. Explicitly authored fields (incl. false or lights: []) ALWAYS override the mood preset.',
        cameraPresetRig: 'Optional webgl3d.cameraPreset?: presetId | { preset?: "hero_low"|"hero_front"|"close_up"|"portrait"|"orbit_slow"|"orbit_360"|"dolly_in"|"dolly_out"|"dutch_tilt"|"crane_up"|"over_shoulder"|"establishing_wide", targetMeshId?, targetOffset?: [x,y,z], distance?, elevationDeg?, azimuthDeg?, fov?, orbitSpeedDeg?, rollDeg?, dollyRatio? } (also camera.preset & camera.targetMeshId). Tracks animated mesh world position deterministically.',
        environmentIbl: 'Optional webgl3d.environment (or ibl): boolean | "room" | "sky" | { enabled?, preset?: "room"|"sky", intensity?: 0..2.0, blur?: 0..0.1 } — procedural RoomEnvironment PMREM reflections for metallic/crystal PBR with zero external HDR files.',
        contactShadow: 'Optional webgl3d.contactShadow?: boolean | { enabled?, x?, y?, z?, radius?: 0.2..20, scaleX?, scaleZ?, opacity?: 0..0.95, color?: "#RRGGBB", softness?: 0.1..1, followMeshId? } — fast single-quad radial grounding shadow (zero extra shadow-map pass).',
        godRays: 'Optional webgl3d.godRays?: boolean | { enabled?, count?: 1..6, color?: "#RRGGBB", opacity?: 0.02..0.55, width?, length?, angleDeg?, spread?, position?: [x,y,z], driftSpeed?: 0..2 } — lightweight additive sunbeam planes (max 6 beams/shot).',
        lightPulse: 'Optional lights[].pulse?: boolean | { enabled?, mode?: "pulse"|"flicker"|"breathe"|"siren", speedHz?: 0.05..8, amp?: 0..1, phase?, colorA?: "#RRGGBB", colorB?: "#RRGGBB", minIntensity? } and independent lights[].flicker?: boolean | { enabled?, speed?: 0.1..24, amount?: 0..1, seed? } (closed-form multi-sine noise, multiplicative with pulse) plus optional point/spot distance (0..200) & decay (0..4).',
        emissiveRim: 'Optional materials[].emissiveRim / rimLight (or meshes[])?: boolean | { enabled?, color?: "#RRGGBB", intensity?: 0..3, power?: 0.5..8 } — single-pass Fresnel silhouette rim highlight (max 16/shot).',
        surfaceNoise: 'Optional materials[].surfaceNoise / meshes[].surfaceNoise?: boolean | { enabled?, pattern?: "fbm"|"voronoi"|"stripes", scale?: 0.1..80, bumpStrength?: 0..1.5, roughnessRange?: [0.04..1, 0.04..1] (PBR only), colorB?: "#RRGGBB", colorStrength?: 0..1 } — zero-texture mobile-safe mod(289.0) procedural GLSL surface grain/bump.',
        volumetricBeam: 'Optional materials[].volumetricBeam?: boolean | { enabled?, color?: "#RRGGBB", opacity?: 0.02..1, edgeSoftness?: 0.5..8, verticalFade?: 0.2..6 } — lightweight zero-extra-pass Fresnel + vertical fade additive light beam on cone/cylinder/custom meshes (hybridSandwich luminance-alpha safe).',
        vfxShader: 'Optional materials[].vfxShader?: boolean | mode | { enabled?, mode?: "flame"|"energy"|"plasma"|"shockwave"|"hologram", colorA?: "#RRGGBB", colorB?: "#RRGGBB", speed?: 0..12, scale?: 0.2..20, intensity?: 0..4 (HDR > 1.0 triggers selective bloom), distortion?: 0..2.5, fresnelEdge?: 0..6, verticalFade?: 0..4, additive?: boolean, doubleSide?: boolean } — generic GPU GLSL VFX shader reusing mod289 noise, strictly scrub-driven by shotTimeSec (hybridSandwich luminance-alpha safe).',
        qualityLod: 'Optional webgl3d.quality?: "draft" | "balanced" | "master" — auto-LOD & performance scaler. draft caps resolutionScale at 0.45, halves geometry segments, disables shadows/bloom pass/transmission/planar reflection; balanced caps at 0.65 with 512px shadows; master allows 0.75 with 1024px shadows. Omitted keeps legacy defaults untouched.',
        selectiveBloom: 'Optional webgl3d.bloom?: boolean | { enabled?, strength?: 0..2.5, radius?: 0..1.5, threshold?: 0..2.5, color?: "#RRGGBB", opacity?: 0.05..0.95, scale?: 1.1..4.5, forceFallback?: boolean } (plus per-material/per-mesh bloom). Uses 0.5x res EffectComposer + UnrealBloomPass on opaque GPU scenes and auto-falls back to additive radial Sprite halos (max 12) on draft, software GL, or transparent hybrid sandwich shots. Use bloom.forceFallback: true (or threshold: 1.05..1.2, strength: 0.25..0.4) whenever sharp foreground decals/text sit over bright emissives.',
        postProcess: 'Optional webgl3d.postProcess?: boolean | { enabled?, bloom?, dof?: { enabled?, focusDistance?: 0.2..250, focusMeshId?, aperture?: 0..2, maxBlur?: 0..0.05 }, colorGrade?: { enabled?, contrast?: 0.4..2, saturation?: 0..2.2, temperature?: -1..1, tint?: -1..1, vignette?: 0..1, shadowTint?: "#RRGGBB", highlightTint?: "#RRGGBB" }, filmGrain?: 0..0.35, chromaticAberration?: 0..0.05 } (also camera.dof). Uses a single HalfFloatType HDR pipeline (optional DepthTexture ONLY when dof.enabled, default bloom threshold 1.05, quarter-res 5-tap CoC DOF + colorGrade + zero-extra-pass filmGrain/chromaticAberration + single ACESFilmicToneMapping + linear->sRGB + hybridSandwich alpha preservation). Auto-falls back safely on draft, software GL, or missing HalfFloat/ShaderPass.',
        cameraShake: 'Optional webgl3d.cameraShake or camera.shake?: boolean | presetId | { enabled?, preset?: "handheld"|"impact"|"rumble"|"earthquake"|"pulse", ampPos?: 0..1.5, ampRotDeg?: 0..12, freq?: 0.2..24, damping?: 0..8, startSec?, durationSec?, seed? } — seek-deterministic damped 3D camera shake applied to both default and cameraPreset rigs.',
        cameraImpulse: 'Optional webgl3d.camera.impulse?: impulseSpec | impulseSpec[] (max 16/shot): { enabled?, atSec?, atT?: 0..1, atWord?, ampPos?: 0..2, ampRotDeg?: 0..15, freq?: 0.5..30, damping?: 0.2..20, seed? } — zero-alloc closed-form damped-sine impulse layered onto all 4 camera modes (precedence: atSec > atWord > atT > 0).',
        cameraLookAt: 'Optional webgl3d.camera.lookAtMeshId?: string — re-aims camera strictly after Pass 2 springFollow and scene.updateMatrixWorld(true) for zero 1-frame lag (also excluded from mergeStatic; updates dof.focusMeshId distance in the same pass).',
        hybridSandwich: 'Optional webgl3d.layerOrder?: "default" | "2d_sky_3d_mid_2d_front" + depthMode?: "default" | "locked_front" — renders 2D sky/background FIRST, transparent 3D mid-layer SECOND, and 2D characters/props/captions strictly in front THIRD.',
        particles3d: 'Optional webgl3d.particles (or particles3d)?: presetId | { preset?: "sparks"|"dust"|"embers"|"magic", count?: 8..160, origin?, spread?, color?: "#RRGGBB", secondaryColor?: "#RRGGBB", opacity?: 0.05..1, size?, speed?, gravity?, turbulence?, floorY?: -100..100, bounce?: 0..0.95, lifeSec?, seed?, followMeshId?, softPuff?: boolean, scaleOverLife?: [startScale, endScale], alphaOverLife?: [startAlpha, peakAlpha, endAlpha] (0..1; keep <=0.65 for normal smoke), blendMode?: "normal"|"additive" } | [] — single-draw-call seek-deterministic THREE.Points with closed-form ballistic floor bounce restitution (max 4 systems/shot; 8 ultra, auto-scaled by quality LOD).',
        trailRibbon: 'Optional meshes[].trail?: boolean | { enabled?, color?: "#RRGGBB", opacity?: 0.05..0.95, width?: 0.02..2, segments?: 4..24, lengthSec?: 0.08..2, taper?: boolean, axis?: "x"|"y"|"z" } — seek-deterministic single-draw-call tapered motion ribbon (max 4/shot).',
        footLock: 'Optional meshes[].footLock?: boolean | { enabled?, groundY?: number, soleOffset?: number, mode?: "clamp"|"pin", lockThreshold?: 0.01..2, pelvisFollow?: boolean, ankleLevel?: boolean } — deterministic floor clamping / IK grounding.',
        expressionTrack: 'Optional webgl3d.expressionTrack or meshes[].expressionTrack (+ meshes[].expressionRole)?: { defaultExpression?, strength?: 0..2, targets?: { eyeLeft?, eyeRight?, eyebrowLeft?, eyebrowRight?, mouth?, head?, blush? }, keys: [{ t: 0..1, expression?: "neutral"|"happy"|"sad"|"angry"|"surprised"|"blink"|"focus"|"smirk"|"worried", weight?: 0..1, blendFrac?: 0.01..0.5, channels?: Record<string, { scaleX?, scaleY?, scaleZ?, posX?, posY?, rotXDeg?, rotYDeg?, rotZDeg?, emissiveIntensity?, opacity? }> }] } — smooth crossfaded 3D facial expression blending.',
        mobileNote: 'Lazy-loaded dual-canvas WebGL background (runtime resolutionScale clamped 0.4..0.75 on 1080p); input meshes cap 64 draft / 112 balanced (mergeStatic) / 160 master (mergeStatic), post-merge active draw-call guard 48 draft / 64 balanced / 72 master; max 6 lights, 36 materials, 24 outlines, 8 canvasMaps (GPU; 32 logical via canvasAtlas2x2, 512px), 12 instancedMesh (max 4 animated), 16 worldAnchors, 16 emissiveRims, 6 godRays, 12 bloom glow sprites, 4 particle systems (160 pts each), 4 trail ribbons, 24 spring nodes, 8 cloth shaders, 2 water shaders, 256px procedural textures; zero bundle impact on 2D blueprints.',
        explicitOverridesRule: 'All named presets (mood, cameraPreset, quality, particles.preset, cameraShake.preset, expressionTrack) act ONLY as optional defaults. Explicit finite numbers (incl. 0), explicit false, lights: [], and partial objects ALWAYS override matching preset fields while keeping omitted sibling preset defaults (strict 6-digit "#RRGGBB" + separate numeric opacity 0..1). quality also accepts { mode?, resolutionScaleCap?: 0.4..0.75, segmentFactor?: 0.25..1, shadowMapSize?: 0|256|512|1024, allowShadows?, allowSelectiveBloomPostPass?, allowTransmission?, allowPlanarReflection? }; cameraPreset also accepts craneLiftY?: -20..20.',
        lathePlus: 'Optional on geometry:"lathe": smooth?: boolean (Catmull-Rom resample, <=32 pts), weldNormals?: boolean (seamless 360-deg seam normals). Existing points[] behavior untouched when omitted.',
        extrudePath2d: 'Optional on geometry:"extrude": path2d?: string (SVG subset M/L/Q/C/Z + relative m/l/q/c, <=64 pts), holes?: Array<string | [[x,y]]> (max 4 cutouts, curveSegments <=12). Existing outline/outlinePoints behavior untouched when omitted.',
        canvasMapRelief: 'Optional on canvasMap: maps?: { bump?: boolean | { scale?: 0..0.15, invert?: boolean }, roughness?: boolean | { range?: [0,1], invert?: boolean } }, bumpLayers?: [], roughnessLayers?: [] (offscreen once at build, <=512px / 256px on draft; zero extra canvases when omitted).',
        instancedMesh: 'Optional on webgl3d.meshes[]: instances?: [{ p: [x,y,z], r?: [x,y,z], s?: number|[x,y,z], color?: "#RRGGBB", yOffset? }] OR { count: 1..128, area: [w,h,d], seed?, minScale?, maxScale?, alignY?, palette?: ["#RRGGBB"], snapToTerrain?, yOffset?, contactShadow?: boolean | { enabled?, radius?, opacity?, color?: "#RRGGBB" }, motion? } OR { items: [], palette?, minScale?, maxScale?, snapToTerrain?, yOffset?, contactShadow?, motion? } (max 12 instanced meshes/shot, max 4 animated; counts as 1 mesh slot; cap 64 on draft, 96 balanced, 128 master; skips inverted-hull outlines by default).',
        instanceMotion: 'Optional on instances.motion (or meshes[].instanceMotion): { mode?: "pathFollow"|"bob"|"sway"|"glide"|"spin", path?: [[x,y,z]], pathSpeed?, closed?, alignToTangent?, bobAmp?, bobFreq?, swayDeg?, swayFreq?, glideSpeed?, glideAxis?, glideRange?, spinDegPerSec?, stagger?, seed?, snapToTerrain?, yOffset? } — seek-deterministic zero-alloc per-frame animated InstancedMesh updates.',
        staticMerge: 'Optional webgl3d.mergeStatic?: boolean and meshes[].mergeGroup?: string — auto-batches eligible static same-material meshes into chunks of <=24 meshes and <=48,000 vertices (Uint16-safe) via BufferGeometryUtils.mergeGeometries into 1 draw call; excludes parents/children via parentId, meshOverrides, worldAnchors, camera/dof targets, contactShadow/particles3d followMeshId, gazeTarget, expressionTrack, cullDistance, clipPlane/clipExempt, inline material, terrain/ribbonPath, visible:false, and animated/special-shader meshes.',
        canvasAtlas2x2: 'Optional on canvasMap: atlasId?: string, atlasSlot?: 0|1|2|3 — packs up to 4x256px procedural decals into one 512x512 CanvasTexture with automatic (0.5,0.5) UV transform, counting as 1 of 8 GPU canvasMaps (up to 32 logical refs/shot).',
        animatedCanvasMap: 'Optional on canvasMap: animated?: boolean (default false -> 100% static, zero per-frame redraws), fpsCap?: 1..60 (default 24), states?: Record<string, Layer[]> (max 16), stateKeyframes?: [{ state, t? | atSec? }], layers[].keyframes?: [{ t? | atSec?, easing?, ... }], audioDrive?. Dirty-checked (needsUpdate only on visual change). Active animated caps: draft 0 / balanced 2 / master 4 / ultra 8 (excess fall back to frame-0 static texture).',
        audioDrive: 'Optional on meshes[], canvasMap, or canvasMap.layers[]: { source: "voice"|"bgm", target: "scaleX"|"scaleY"|"scaleZ"|"opacity"|"emissiveIntensity"|"stateIndex", min?, max?, threshold?: 0..1, gain?: 0..8, curve?: "linear"|"easeIn"|"easeOut"|"step", invert?: boolean } (array max 8 tracks). Scrub-deterministic 60Hz RMS envelopes shared identically between Live Preview and MP4 Export.',
        tubeVariableRadius: 'Optional on geometry:"tube": radiusStart?: 0.005..5, radiusEnd?: 0.005..5, radiusProfile?: number[] | [{ u: 0..1, r: 0.005..5 }] (max 16 stops; overrides linear radiusTaper when present; path <=32 pts, tubularSegments <=24, radialSegments <=8).',
        clipPlane: 'Optional on webgl3d or meshes[]: clipPlane / clipPlanes?: { enabled?: boolean, normal: [x,y,z], constant: -50..50, doubleSide?: boolean, helper?: { visible?: boolean, color?: "#RRGGBB", opacity?: 0..1, size?: 0.5..30 }, keyframes?: [{ t: 0..1, constant?: number, normal?: [x,y,z] }] } (max 2/scene, 4/shot; renderer.localClippingEnabled stays false when omitted). Use clipExempt?: true on meshes that ignore global clipping.',
        lazyDispose: 'Optional on webgl3d: lazyDispose?: boolean | { keepAhead?: 0|1, releaseOn2d?: boolean, gcAfterExport?: boolean } — disposes completed GPU scenes + renderLists between shots and guarantees WebGLRenderer teardown after export for 50–165 shot mobile safety.',
        sharedWorld: 'Optional on webgl3d: sharedWorld?: string | { id: string, reuse?: boolean, lightOverrides?: [{ index, color?, groundColor?, intensity?, position? }], meshOverrides?: { [meshId]: { position?, rotationDeg?, scale?, visible?, keyframes? } }, hideMeshes?: string[], addMeshes?: [...], deltaMeshes?: [...], environmentOverrides?: { hdriSky?, fog?, lights?, background?: "#RRGGBB", postProcess? } } (+ shot-level lightOverrides / meshOverrides / deltaMeshes) — reuses mounted base GPU scene across consecutive shots sharing id (worldKey invariant across overrides), restores exact Shot 1 baseline when scrubbing back; lazyDispose releases cleanly on new worldId or 2D transitions.',
        meshOverrides: 'Optional on webgl3d or sharedWorld (max 32/shot): { [meshId]: { position?: [x,y,z], rotationDeg?: [rx,ry,rz], scale?: number|[x,y,z], visible?: boolean, keyframes?: []|[...] } } — scrub-safe per-shot overrides on mounted sharedWorld meshes; omitting on follow-up shots restores Shot 1 baseline, and keyframes: [] freezes base keyframe loops.',
        cameraFarCull: 'Optional camera.far?: 20..400 (default 250), webgl3d.shadowDistance?: 1..500 (toggles castShadow only while keeping visible: true), and meshes[].cullDistance?: 1..500 — tunes clip far plane, toggles distant mesh/shadow culling deterministically at zero per-frame allocation, and runs THREE.Frustum culling to pause off-screen particles3d, clothWave, and animated canvasMap uploads.',
        cameraPath: 'Optional on webgl3d (or camera.path): { waypoints: [[x,y,z]] (2..32 pts), lookAtPath?: [[x,y,z]], tension?: 0..1, closed?: boolean, easing?: "linear"|"smoothstep"|"easeInOut"|"cubicBezier", bankStrength?: 0..2, maxRollDeg?: 0..35, rollDeg?: -35..35, fov?: 18..95, drift?: boolean | { enabled?, amp?: 0..1.5, freq?: 0.05..6, seed? } } — continuous CatmullRomCurve3 flythrough. Strict precedence: cameraKeyframes[] > camera.path > cameraPreset > static.',
        worldAnchors: 'Optional on webgl3d: worldAnchors?: [{ id?, position?: [x,y,z], meshId?, offset?: [x,y,z], label?, sublabel?, atWord?, pinColor?: "#RRGGBB", bgColor?: "#RRGGBB", textColor?: "#RRGGBB", opacity?: 0..1, leaderLenPx?: 0..180, clampToSafeZone?: boolean (default true), hideWhenOffScreen?: boolean (default false), fadeBehind?: boolean }] (max 16/shot) — 3D-to-2D projected callout pins synced with atWord.',
        terrain: 'Optional geometry:"terrain": { width?, depth?, segments? (cap draft 32, balanced 48, master 64), heightScale?: 0..60, baseHeight?, seed?, octaves?: 1..5, frequency?, lacunarity?, persistence?, flatShading?: boolean, carvePath?: [{ path: [[x,y,z]|[x,z]], width?, depth?, bankFalloff? }], elevationColors?: [{ t?: 0..1, height?, color: "#RRGGBB" }], microNoise?: boolean | { enabled?, scale?: 0.1..80, strength?: 0..1.5 } } — single-draw-call deterministic heightmap (auto vertexColors:true only when elevationColors present). Opt-in snapToTerrain?: true + yOffset? on meshes[], deltaMeshes[], instances, or instances.motion grounds objects onto the terrain heightmap.',
        ribbonPath: 'Optional geometry:"ribbonPath": { path: [[x,y,z]] (2..32 pts), width?: 0.05..60, segments? (cap draft 32, balanced 48, master 64), bankOffset?, yOffset?, uvFlowScale?: 0.05..40, closed?: boolean, tension?: 0..1 } — bank-aligned flat strip for rivers/trails; pair with waterShader for UV-scrolling river flow.',
        toneMapping: 'Optional webgl3d.toneMapping?: "none" | "aces" and toneMappingExposure?: 0.5..2.0 — explicit renderer tone mapping & exposure override per shot (omitted preserves default ACESFilmic + 1.05 / skyExposure).',
        exportFullRes3d: 'Optional webgl3d.exportFullRes3d?: boolean (default false) — renders WebGL3D at crisp 1.0x internal resolution during offline MP4 export on balanced/master/ultra GPU modes (Live Preview, draft mode, and Software GL remain capped <= 0.75x).',
        textureMaps: 'Optional on materials[]: textureMaps?: { albedo?, normal?, roughness?, repeat?: number|[x,y], offset?: [x,y], normalScale?: 0..4 } — offline-only GPU textures resolved from assetLibrary.media, compact data:image/ URIs, or Vault IDs (skipped silently with zero IndexedDB reads when Use Vault Assets is OFF); capped by tier (256px draft, 512px balanced/master, 1024px ultra).',
        physicsMotion: 'Optional on meshes[]: physicsMotion?: boolean | { enabled?, mode?: "ballistic"|"pendulum", startSec?, startT?: 0..1, velocity?: [vx,vy,vz], gravity?: -40..0, floorY?: number|null, restitution?: 0..0.95, maxBounces?: 0..12, damping?: 0..5, axis?: "x"|"y"|"z", length?: 0..20, maxAngleDeg?: -180..180, freq?: 0.05..12, phaseDeg?: -360..360 } — closed-form O(1) scrub-deterministic bounce & damped pendulum solver (excluded from mergeStatic).',
      },
      relativeTiming: {
        status: 'active',
        schema: 'Optional on shots[] / cues[]: start?: string | number, end?: string | number. Anchor syntax: "after:<id>" | "after:<id> + <sec>s" | "after:<id> - <sec>s" | "with:<id>" | "end:<id>". Missing refs, invalid syntax, or cycles safely fall back to sequential timing with non-blocking warnings.',
      },
      wordTriggers: {
        status: 'active',
        schema: 'Existing string atWord?: string remains 100% unchanged (2D opacity reveal). Optional structured atWord?: string | { turnId?: string, wordIndex?: number, matchText?: string, offsetSec?: number } (Hindi/Devanagari matras & Hinglish normalized). Optional shot.wordTriggers?: [{ id?, atWord, target: "character"|"camera"|"particles"|"sfx"|"mesh", targetId?, action: { expression?, gesture?, cameraPunch?: 0..0.4, particleBurst?: boolean, pulseScale?: 0.5..2, durationSec?: 0.1..2, opacity?: 0..1, color?: "#RRGGBB", sfx? } }] (max 16/shot). Works cleanly with socket attachTo props.',
      },
      ultraMode: {
        status: 'active',
        schema: 'Optional quality: "ultra" (WebGL3D GPU only; auto-demotes to "balanced" on software GL SwiftShader/llvmpipe): 320 meshes (mergeStatic), 128 draw calls, 64 materials, 24 instancedMesh x 256, 16 GPU canvasMap / 64 atlas refs (1024px), 10 lights / 2 shadow lights (2048px), 8 particles3d x 320, 16 clothWave, 4 waterShader, 32 worldAnchors, resolutionScaleCap 1.0. Ultra 2D/2.5D bounds via resolveBlueprintContractBounds("ultra"): 48 chars, 128 props, 2400 entity shapes, 1200 bg shapes, 32 emitters x 400, 96 camera keyframes, 25 MB inline media.',
      },
      audioMix: {
        status: 'active',
        schema: 'Optional audio.sfxEvents?: [{ id?, kind: "temple_bell"|"thunder"|"whoosh"|"sword"|"wind"|"sparkle"|"footsteps"|"pop"|"vedic_bell"|"cosmic_chime"|"rising_tone"|"bell"|"chime"|"impact", atSec?, atT?: 0..1, atWord?, shotIndex?, volume?: 0..1, durationSec? }] (max 64/mix), audio.ambientBed?: boolean | "wind"|"rain"|"crowd"|"room_tone"|"ocean"|"fire" | { enabled?, kind?, volume?: 0..0.6, filterHz?: 80..8000 }, audio.ducking?: { bgmSpeechGain?: 0..1 (default 0.12), bgmPauseGain?: 0..1 (default 0.34), sfxSpeechGain?: 0..1 (default 0.62) }. Normalized to -14 LUFS with brickwall limiter.',
      },
    },
    engineModeSelector: getAiBuilderEngineModeSelector(),
    goldenExamples: getAiBuilderGoldenExamples('full'),
    minimalExample: {
      shotId: 'shot_1',
      title: '',
      badge: '',
      durationSec: 4.5,
      sceneType: 'custom',
      background: 'blank_canvas',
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
        { kind: 'rect', anchor: 'center', x: 50, y: 89, w: 100, h: 22, fill: '#94A3B8', opacity: 1 },
        { kind: 'badge', text: 'Section 01', x: 50, y: 18, fill: '#0F766E', textColor: '#FFFFFF', fontSize: 16, opacity: 1 },
      ],
      speakerCharacterId: 'speaker_a',
      narration: 'Replace with a concise spoken line written freshly for your script.',
      characters: [{ characterId: 'speaker_a', assetRef: 'speaker_a', x: 0.5, y: 0.84, pose: 'standing', expression: 'calm', facialExpression: 'confident', action: 'speaking' }],
      props: [{ type: 'custom', assetRef: 'topic_prop_01', x: 0.8, y: 0.34, scale: 0.8 }],
      particleEmitters: [{ id: 'ambient_dust', x: 0.5, y: 0.3, width: 0.6, height: 0.2, shape: 'circle', count: 10, color: '#64748B', opacity: 0.45, layer: 'behind_characters' }],
      transition: 'cut',
    },
  };
}

/**
 * Returns a lean mode-scoped `_aiBuilderContract` (`'full' | '2d' | '25d' | '3d' | 'hybrid'`)
 * so external AIs receive only the rules & golden examples relevant to the selected engine mode.
 * Every non-`'full'` mode is guaranteed strictly smaller in serialized JSON size than `'full'`.
 */
export function createScopedAiBuilderContract(
  mode: AiBuilderPromptMode = 'full',
): AiBuilderContractSpec {
  const full = createCompactAiBuilderContract();
  if (mode === 'full') return full;

  const baseSelector = full.engineModeSelector;
  const scopedSelector: AiBuilderEngineModeSelector | undefined = baseSelector
    ? {
        rule: baseSelector.rule,
        defaultMode: mode === '2d' ? '2d' : '25d',
        modes: { [mode]: baseSelector.modes[mode] } as AiBuilderEngineModeSelector['modes'],
      }
    : undefined;

  const goldenExamples = getAiBuilderGoldenExamples(mode);

  if (mode === '2d' || mode === '25d') {
    const { webgl3d: _omit3d, ...non3dAddons } = (full.optionalAddons || {}) as Record<string, unknown>;
    return {
      ...full,
      engineModeSelector: scopedSelector,
      goldenExamples,
      optionalAddons: non3dAddons,
    };
  }

  // '3d' or 'hybrid': keep full 3D addon contract, trim 2D-only legacy widget enums & prose
  const minimalExample =
    mode === '3d'
      ? {
          shotId: 'shot_1',
          durationSec: 4.5,
          sceneType: 'custom',
          background: 'blank_canvas',
          engineLayer: 'webgl_3d',
          addons: { webgl3d: true },
          narration: 'Replace with a concise spoken line for this 3D shot.',
          webgl3d: {
            backgroundColor: '#F1F5F9',
            lazyDispose: { enabled: true, keepAhead: 1, releaseOn2d: true, gcAfterExport: true },
            camera: { fov: 42, position: [0, 2.2, 6.8], target: [0, 0.5, 0] },
            meshes: [
              { id: 'topic_prop_3d_01', geometry: 'box', size: [1, 1, 1], position: [0, 0.5, 0], material: { color: '#0F766E', roughness: 0.45, opacity: 1 } },
            ],
          },
        }
      : {
          ...full.minimalExample,
          renderMode: 'volumetric_25d',
          engineLayer: 'webgl_3d',
          addons: { webgl3d: true },
          webgl3d: {
            transparent: true,
            layerOrder: '2d_sky_3d_mid_2d_front',
            depthMode: 'locked_front',
            lazyDispose: { enabled: true, keepAhead: 1, releaseOn2d: true, gcAfterExport: true },
          },
        };

  return {
    ...full,
    engineModeSelector: scopedSelector,
    goldenExamples,
    shapes: {
      rect: full.shapes.rect,
      rounded_rect: full.shapes.rounded_rect,
      circle: full.shapes.circle,
      ellipse: full.shapes.ellipse,
      ring: full.shapes.ring,
      star: full.shapes.star,
      polygon: full.shapes.polygon,
      path: full.shapes.path,
      arc: full.shapes.arc,
      line: full.shapes.line,
      text: full.shapes.text,
      badge: full.shapes.badge,
      image: full.shapes.image,
      connector: full.shapes.connector,
      group: full.shapes.group,
      fillGradient: full.shapes.fillGradient,
      compositing: full.shapes.compositing,
      partRoles: mode === '3d' ? [] : full.shapes.partRoles,
      surfaceDeform: mode === '3d' ? [] : full.shapes.surfaceDeform,
    },
    minimalExample,
    optionalAddons:
      mode === '3d'
        ? {
            webgl3d: (full.optionalAddons as Record<string, unknown> | undefined)?.webgl3d,
            relativeTiming: (full.optionalAddons as Record<string, unknown> | undefined)?.relativeTiming,
            wordTriggers: (full.optionalAddons as Record<string, unknown> | undefined)?.wordTriggers,
          }
        : full.optionalAddons,
  };
}

/**
 * Safely derives a spoken narration string from `dialogueTurns[]` when top-level `narration` is omitted.
 */
export function deriveNarrationFromDialogueTurns(rawTurns: unknown): string {
  if (!Array.isArray(rawTurns) || rawTurns.length === 0) return '';
  return rawTurns
    .map((turn) => {
      if (!turn || typeof turn !== 'object') return '';
      const rec = turn as Record<string, unknown>;
      return typeof rec.text === 'string' ? rec.text.trim() : '';
    })
    .filter((txt) => txt.length > 0)
    .join(' ')
    .trim();
}

function normalizeBlueprintShapeListPoints(rawList: unknown, depth = 0): unknown {
  if (!Array.isArray(rawList) || depth > 4) return rawList;
  return rawList.map((rawShape) => {
    if (!rawShape || typeof rawShape !== 'object' || Array.isArray(rawShape)) return rawShape;
    const sh = { ...(rawShape as Record<string, unknown>) };
    if (Array.isArray(sh.points) && sh.points.length > 0) {
      sh.points = sh.points.map((pt) => {
        if (Array.isArray(pt)) return pt;
        if (pt && typeof pt === 'object') {
          const pRec = pt as Record<string, unknown>;
          const px = typeof pRec.x === 'number' && Number.isFinite(pRec.x) ? pRec.x : Number(pRec.x ?? 0);
          const py = typeof pRec.y === 'number' && Number.isFinite(pRec.y) ? pRec.y : Number(pRec.y ?? 0);
          return [Number.isFinite(px) ? px : 0, Number.isFinite(py) ? py : 0];
        }
        return pt;
      });
    }
    if (Array.isArray(sh.clipChildren) && depth < 4) {
      sh.clipChildren = normalizeBlueprintShapeListPoints(sh.clipChildren, depth + 1);
    }
    if (Array.isArray(sh.children) && depth < 4) {
      sh.children = normalizeBlueprintShapeListPoints(sh.children, depth + 1);
    }
    return sh;
  });
}

function normalizeObjectBackgroundOntoTarget(
  target: Record<string, unknown>,
  rawBg: Record<string, unknown>,
): boolean {
  const skyTop = typeof rawBg.skyTop === 'string' && rawBg.skyTop.trim() ? rawBg.skyTop.trim() : undefined;
  const skyMid = typeof rawBg.skyMid === 'string' && rawBg.skyMid.trim() ? rawBg.skyMid.trim() : undefined;
  const skyBottom = typeof rawBg.skyBottom === 'string' && rawBg.skyBottom.trim() ? rawBg.skyBottom.trim() : undefined;
  const horizonColor =
    typeof rawBg.horizonColor === 'string' && rawBg.horizonColor.trim() ? rawBg.horizonColor.trim() : undefined;
  const groundColor =
    typeof rawBg.groundColor === 'string' && rawBg.groundColor.trim() ? rawBg.groundColor.trim() : undefined;
  const sunPosition = rawBg.sunPosition;
  const terrainStyle =
    typeof rawBg.terrainStyle === 'string' && rawBg.terrainStyle.trim() ? rawBg.terrainStyle.trim() : undefined;

  const bgCustomShapes = Array.isArray(rawBg.customShapes)
    ? rawBg.customShapes
    : Array.isArray(rawBg.backgroundShapes)
      ? rawBg.backgroundShapes
      : Array.isArray(rawBg.shapes)
        ? rawBg.shapes
        : undefined;
  const hasAtmoParams = Boolean(
    skyTop || skyBottom || horizonColor || groundColor || sunPosition || terrainStyle,
  );
  const hasUpgradableBgFields = Boolean(
    hasAtmoParams ||
      bgCustomShapes ||
      rawBg.canvasGradient ||
      rawBg.canvasBaseColor ||
      Array.isArray(rawBg.layers) ||
      typeof rawBg.background === 'string',
  );
  if (!hasUpgradableBgFields) return false;

  const targetOrRawHasCustom =
    Boolean(bgCustomShapes && bgCustomShapes.length > 0) ||
    (Array.isArray(rawBg.layers) && rawBg.layers.length > 0) ||
    hasExplicitCustomBackgroundVectors(target);

  if (hasAtmoParams && !targetOrRawHasCustom) {
    // Parametric atmospheric synthesis -> multi-layer depth parallax sky + horizon + terrain
    const synth = synthesizeParametricBackground({
      skyTop,
      skyBottom: skyBottom || skyMid,
      horizonColor,
      groundColor,
      sunPosition: sunPosition as string | { x: number; y: number } | undefined,
      terrainStyle,
    });
    target.background = 'blank_canvas';
    if (!target.canvasGradient) {
      target.canvasGradient = rawBg.canvasGradient || synth.canvasGradient;
    }
    if (!target.canvasBaseColor) {
      target.canvasBaseColor =
        (typeof rawBg.canvasBaseColor === 'string' && rawBg.canvasBaseColor.trim()) || synth.canvasBaseColor;
    }
    if (!Array.isArray(target.layers) || target.layers.length === 0) {
      target.layers = synth.layers;
    }
    return true;
  }

  target.background =
    typeof rawBg.background === 'string' && rawBg.background.trim() && !hasAtmoParams && !bgCustomShapes
      ? rawBg.background.trim()
      : 'blank_canvas';

  if (!target.canvasGradient) {
    if (rawBg.canvasGradient) {
      target.canvasGradient = rawBg.canvasGradient;
    } else if (skyTop || skyBottom) {
      const stops: string[] = [];
      if (skyTop) stops.push(skyTop);
      if (skyMid) stops.push(skyMid);
      if (skyBottom) stops.push(skyBottom);
      if (stops.length === 1) stops.push(stops[0]);
      target.canvasGradient = stops;
    }
  }
  if (!target.canvasBaseColor && typeof rawBg.canvasBaseColor === 'string' && rawBg.canvasBaseColor.trim()) {
    target.canvasBaseColor = rawBg.canvasBaseColor.trim();
  }
  if (bgCustomShapes && bgCustomShapes.length > 0) {
    const existingShapes = Array.isArray(target.backgroundShapes) ? target.backgroundShapes : [];
    target.backgroundShapes = [
      ...(normalizeBlueprintShapeListPoints(bgCustomShapes) as unknown[]),
      ...existingShapes,
    ];
  }
  if (Array.isArray(rawBg.layers) && rawBg.layers.length > 0) {
    const existingLayers = Array.isArray(target.layers) ? target.layers : [];
    target.layers = [...rawBg.layers, ...existingLayers];
  }
  return true;
}

/**
 * Strips stray out-of-bounds negative-Y `polygon` / `polyline` shapes from stage-space
 * (`0..100` or normalized `0..1`) background/layer shape arrays while leaving centered
 * (`-50..+50`) sprite geometry untouched.
 */
export function stripOutOfBoundsNegativeYPolygons<T = unknown>(
  rawShapes: T[],
): { shapes: T[]; strippedCount: number; strippedIndices: number[] } {
  if (!Array.isArray(rawShapes) || rawShapes.length === 0) {
    return { shapes: rawShapes, strippedCount: 0, strippedIndices: [] };
  }

  let maxPosCoord = 0;
  let maxBgDim = 0;
  let negNonPolyAnchorCount = 0;
  let minNonPolyX = Infinity;
  let minNonPolyY = Infinity;
  let hasStageExtent = false;
  let hasTopLeftEdgeBand = false;

  for (const item of rawShapes) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const bs = item as Record<string, unknown>;
    const k = String(bs.kind ?? bs.type ?? (bs.d ? 'path' : bs.text ? 'text' : '')).toLowerCase();
    const isPoly = k === 'polygon' || k === 'polyline';
    const bx = typeof bs.x === 'number' && Number.isFinite(bs.x) ? bs.x : typeof bs.cx === 'number' && Number.isFinite(bs.cx) ? bs.cx : 0;
    const by = typeof bs.y === 'number' && Number.isFinite(bs.y) ? bs.y : typeof bs.cy === 'number' && Number.isFinite(bs.cy) ? bs.cy : 0;
    const bw = typeof bs.w === 'number' && Number.isFinite(bs.w) ? Math.abs(bs.w) : 0;
    const bh = typeof bs.h === 'number' && Number.isFinite(bs.h) ? Math.abs(bs.h) : 0;
    const br = typeof bs.outerRadius === 'number' && Number.isFinite(bs.outerRadius)
      ? Math.abs(bs.outerRadius)
      : typeof bs.r === 'number' && Number.isFinite(bs.r)
        ? Math.abs(bs.r)
        : Math.max(
            typeof bs.rx === 'number' && Number.isFinite(bs.rx) ? Math.abs(bs.rx) : 0,
            typeof bs.ry === 'number' && Number.isFinite(bs.ry) ? Math.abs(bs.ry) : 0,
          );
    const dimR = k === 'badge' || k === 'text' ? 0 : br;
    maxBgDim = Math.max(maxBgDim, bw, bh, dimR);

    if (!isPoly) {
      if (bx < -2 || by < -2) negNonPolyAnchorCount++;
      if (bx < minNonPolyX) minNonPolyX = bx;
      if (by < minNonPolyY) minNonPolyY = by;
      maxPosCoord = Math.max(maxPosCoord, bx, by, bx + bw, by + bh, bx + br, by + br);
      if (bx > 54 || by > 54 || bx + bw > 54 || by + bh > 54 || bx + br > 54 || by + br > 54) {
        hasStageExtent = true;
      }
      if ((k === 'rect' || k === 'rounded_rect') && bw > 0 && bh > 0 && bx >= -2 && by >= -2 && (bx + bw > 54 || by + bh > 54)) {
        hasTopLeftEdgeBand = true;
      }
    } else {
      maxPosCoord = Math.max(maxPosCoord, bx, by);
      if (bx > 54 || by > 54) hasStageExtent = true;
    }

    if (Array.isArray(bs.points)) {
      for (const pt of bs.points) {
        let px = NaN;
        let py = NaN;
        if (Array.isArray(pt) && pt.length >= 2) {
          px = Number(pt[0]);
          py = Number(pt[1]);
        } else if (pt && typeof pt === 'object') {
          const pr = pt as Record<string, unknown>;
          if (typeof pr.x === 'number') px = pr.x;
          if (typeof pr.y === 'number') py = pr.y;
        }
        if (Number.isFinite(px)) {
          maxPosCoord = Math.max(maxPosCoord, px);
          if (px > 54) hasStageExtent = true;
        }
        if (Number.isFinite(py)) {
          maxPosCoord = Math.max(maxPosCoord, py);
          if (py > 54) hasStageExtent = true;
        }
      }
    }
  }

  const isNormalizedUnitStage =
    maxPosCoord > 0.25 &&
    maxPosCoord <= 1.25 &&
    maxBgDim <= 2.2 &&
    negNonPolyAnchorCount === 0 &&
    (minNonPolyX === Infinity || minNonPolyX >= -0.05) &&
    (minNonPolyY === Infinity || minNonPolyY >= -0.05);
  const isPctStage =
    !isNormalizedUnitStage &&
    (hasStageExtent || hasTopLeftEdgeBand || (maxPosCoord > 26 && negNonPolyAnchorCount < 2));

  if (!isNormalizedUnitStage && !isPctStage) {
    return { shapes: rawShapes, strippedCount: 0, strippedIndices: [] };
  }

  const negThreshold = -0.001;
  const strippedIndices: number[] = [];
  const filtered: T[] = [];

  for (let idx = 0; idx < rawShapes.length; idx++) {
    const item = rawShapes[idx];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      filtered.push(item);
      continue;
    }
    const bs = item as Record<string, unknown>;
    const k = String(bs.kind ?? bs.type ?? '').toLowerCase();
    if (k !== 'polygon' && k !== 'polyline') {
      filtered.push(item);
      continue;
    }
    const anchorY =
      typeof bs.y === 'number' && Number.isFinite(bs.y)
        ? bs.y
        : typeof bs.cy === 'number' && Number.isFinite(bs.cy)
          ? bs.cy
          : 0;
    let hasNegativeY = anchorY < negThreshold;
    if (!hasNegativeY && Array.isArray(bs.points)) {
      for (const pt of bs.points) {
        const py = Array.isArray(pt) && pt.length >= 2
          ? Number(pt[1])
          : pt && typeof pt === 'object'
            ? Number((pt as Record<string, unknown>).y)
            : NaN;
        if (Number.isFinite(py) && py < negThreshold) {
          hasNegativeY = true;
          break;
        }
      }
    }
    if (hasNegativeY) {
      strippedIndices.push(idx);
      continue;
    }
    filtered.push(item);
  }

  if (strippedIndices.length === 0) {
    return { shapes: rawShapes, strippedCount: 0, strippedIndices: [] };
  }
  return {
    shapes: filtered,
    strippedCount: strippedIndices.length,
    strippedIndices,
  };
}

/**
 * Non-destructive healing counterpart to `stripOutOfBoundsNegativeYPolygons`:
 * keeps EVERY polygon/polyline shape in `rawShapes` while clamping negative `y`/`cy`/point Y values
 * to `0` on normalized (`0..1`) or percent (`0..100`) stages. Centered (`-50..+50`) sprites stay untouched.
 */
export function clampOutOfBoundsNegativeYPolygons<T = unknown>(
  rawShapes: T[],
): { shapes: T[]; clampedCount: number; clampedIndices: number[] } {
  if (!Array.isArray(rawShapes) || rawShapes.length === 0) {
    return { shapes: rawShapes, clampedCount: 0, clampedIndices: [] };
  }

  let maxPosCoord = 0;
  let maxBgDim = 0;
  let negNonPolyAnchorCount = 0;
  let minNonPolyX = Infinity;
  let minNonPolyY = Infinity;
  let hasStageExtent = false;
  let hasTopLeftEdgeBand = false;

  for (const item of rawShapes) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const bs = item as Record<string, unknown>;
    const k = String(bs.kind ?? bs.type ?? (bs.d ? 'path' : bs.text ? 'text' : '')).toLowerCase();
    const isPoly = k === 'polygon' || k === 'polyline';
    const bx = typeof bs.x === 'number' && Number.isFinite(bs.x) ? bs.x : typeof bs.cx === 'number' && Number.isFinite(bs.cx) ? bs.cx : 0;
    const by = typeof bs.y === 'number' && Number.isFinite(bs.y) ? bs.y : typeof bs.cy === 'number' && Number.isFinite(bs.cy) ? bs.cy : 0;
    const bw = typeof bs.w === 'number' && Number.isFinite(bs.w) ? Math.abs(bs.w) : 0;
    const bh = typeof bs.h === 'number' && Number.isFinite(bs.h) ? Math.abs(bs.h) : 0;
    const br = typeof bs.outerRadius === 'number' && Number.isFinite(bs.outerRadius)
      ? Math.abs(bs.outerRadius)
      : typeof bs.r === 'number' && Number.isFinite(bs.r)
        ? Math.abs(bs.r)
        : Math.max(
            typeof bs.rx === 'number' && Number.isFinite(bs.rx) ? Math.abs(bs.rx) : 0,
            typeof bs.ry === 'number' && Number.isFinite(bs.ry) ? Math.abs(bs.ry) : 0,
          );
    const dimR = k === 'badge' || k === 'text' ? 0 : br;
    maxBgDim = Math.max(maxBgDim, bw, bh, dimR);

    if (!isPoly) {
      if (bx < -2 || by < -2) negNonPolyAnchorCount++;
      if (bx < minNonPolyX) minNonPolyX = bx;
      if (by < minNonPolyY) minNonPolyY = by;
      maxPosCoord = Math.max(maxPosCoord, bx, by, bx + bw, by + bh, bx + br, by + br);
      if (bx > 54 || by > 54 || bx + bw > 54 || by + bh > 54 || bx + br > 54 || by + br > 54) {
        hasStageExtent = true;
      }
      if ((k === 'rect' || k === 'rounded_rect') && bw > 0 && bh > 0 && bx >= -2 && by >= -2 && (bx + bw > 54 || by + bh > 54)) {
        hasTopLeftEdgeBand = true;
      }
    } else {
      maxPosCoord = Math.max(maxPosCoord, bx, by);
      if (bx > 54 || by > 54) hasStageExtent = true;
    }

    if (Array.isArray(bs.points)) {
      for (const pt of bs.points) {
        let px = NaN;
        let py = NaN;
        if (Array.isArray(pt) && pt.length >= 2) {
          px = Number(pt[0]);
          py = Number(pt[1]);
        } else if (pt && typeof pt === 'object') {
          const pr = pt as Record<string, unknown>;
          if (typeof pr.x === 'number') px = pr.x;
          if (typeof pr.y === 'number') py = pr.y;
        }
        if (Number.isFinite(px)) {
          maxPosCoord = Math.max(maxPosCoord, px);
          if (px > 54) hasStageExtent = true;
        }
        if (Number.isFinite(py)) {
          maxPosCoord = Math.max(maxPosCoord, py);
          if (py > 54) hasStageExtent = true;
        }
      }
    }
  }

  const isNormalizedUnitStage =
    maxPosCoord > 0.25 &&
    maxPosCoord <= 1.25 &&
    maxBgDim <= 2.2 &&
    negNonPolyAnchorCount === 0 &&
    (minNonPolyX === Infinity || minNonPolyX >= -0.05) &&
    (minNonPolyY === Infinity || minNonPolyY >= -0.05);
  const isPctStage =
    !isNormalizedUnitStage &&
    (hasStageExtent || hasTopLeftEdgeBand || (maxPosCoord > 26 && negNonPolyAnchorCount < 2));

  if (!isNormalizedUnitStage && !isPctStage) {
    return { shapes: rawShapes, clampedCount: 0, clampedIndices: [] };
  }

  const clampedIndices: number[] = [];
  const nextShapes = rawShapes.map((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const bs = item as Record<string, unknown>;
    const k = String(bs.kind ?? bs.type ?? '').toLowerCase();
    if (k !== 'polygon' && k !== 'polyline') return item;

    let touched = false;
    const copy: Record<string, unknown> = { ...bs };
    if (typeof copy.y === 'number' && Number.isFinite(copy.y) && copy.y < 0) {
      copy.y = 0;
      touched = true;
    }
    if (typeof copy.cy === 'number' && Number.isFinite(copy.cy) && copy.cy < 0) {
      copy.cy = 0;
      touched = true;
    }
    if (Array.isArray(copy.points)) {
      copy.points = copy.points.map((pt) => {
        if (Array.isArray(pt) && pt.length >= 2) {
          const py = Number(pt[1]);
          if (Number.isFinite(py) && py < 0) {
            touched = true;
            return [pt[0], 0, ...pt.slice(2)];
          }
          return pt;
        }
        if (pt && typeof pt === 'object') {
          const pr = pt as Record<string, unknown>;
          if (typeof pr.y === 'number' && Number.isFinite(pr.y) && pr.y < 0) {
            touched = true;
            return { ...pr, y: 0 };
          }
        }
        return pt;
      });
    }
    if (touched) {
      clampedIndices.push(idx);
      return copy as unknown as T;
    }
    return item;
  });

  if (clampedIndices.length === 0) {
    return { shapes: rawShapes, clampedCount: 0, clampedIndices: [] };
  }
  return {
    shapes: nextShapes,
    clampedCount: clampedIndices.length,
    clampedIndices,
  };
}

function normalizeBlueprintShotObject(
  rawShot: unknown,
  opts?: { skipNegativeYPolygonStrip?: boolean },
): { shot: unknown; upgradedBg: boolean } {
  if (!rawShot || typeof rawShot !== 'object' || Array.isArray(rawShot)) {
    return { shot: rawShot, upgradedBg: false };
  }
  const shot: Record<string, unknown> = { ...(rawShot as Record<string, unknown>) };
  let upgradedBg = false;

  // Map `shot.id` -> `shot.shotId` and `shot.caption` -> `shot.captionText`
  if (
    (typeof shot.shotId !== 'string' || !shot.shotId.trim()) &&
    (typeof shot.id === 'string' || typeof shot.id === 'number') &&
    String(shot.id).trim()
  ) {
    shot.shotId = String(shot.id).trim();
  }
  if (
    (typeof shot.captionText !== 'string' || !shot.captionText.trim()) &&
    typeof shot.caption === 'string' &&
    shot.caption.trim()
  ) {
    shot.captionText = shot.caption.trim();
  }

  // Separate voiceover `narration` from character `dialogue` + `speaker` (`characterId`) cleanly
  const rawSpeakerToken = typeof shot.speaker === 'string' ? shot.speaker.trim() : '';
  const rawSpeakerLower = rawSpeakerToken.toLowerCase();
  if (
    rawSpeakerToken &&
    rawSpeakerLower !== 'male' &&
    rawSpeakerLower !== 'female' &&
    rawSpeakerLower !== 'narrator' &&
    (typeof shot.speakerCharacterId !== 'string' || !shot.speakerCharacterId.trim())
  ) {
    shot.speakerCharacterId = rawSpeakerToken;
  }
  const existingNarr = typeof shot.narration === 'string' ? shot.narration.trim() : '';
  const existingDialogue = typeof shot.dialogue === 'string' ? shot.dialogue.trim() : '';
  if (!existingNarr && existingDialogue) {
    shot.narration = existingDialogue;
  } else if (existingNarr && existingDialogue && existingNarr !== existingDialogue && !Array.isArray(shot.dialogueTurns)) {
    const spkId =
      typeof shot.speakerCharacterId === 'string' && shot.speakerCharacterId.trim()
        ? shot.speakerCharacterId.trim()
        : 'speaker_1';
    shot.dialogueTurns = [
      { speakerId: 'narrator', text: existingNarr },
      { speakerId: spkId, speakerCharacterId: spkId, text: existingDialogue },
    ];
  }
  if (shot.transition !== undefined) {
    const mappedTrans = mapDirectorTransition(shot.transition);
    if (mappedTrans) {
      shot.transition = mappedTrans;
    }
  }

  // Derive top-level `narration` from `dialogueTurns[]` when omitted/empty so shot is never skipped
  const currNarr = typeof shot.narration === 'string' ? shot.narration.trim() : '';
  if (!currNarr && Array.isArray(shot.dialogueTurns) && shot.dialogueTurns.length > 0) {
    const derived = deriveNarrationFromDialogueTurns(shot.dialogueTurns);
    if (derived) {
      shot.narration = derived;
    }
  }
  // Derive missing top-level `speakerCharacterId` from the first non-narrator turn when present
  if (
    (typeof shot.speakerCharacterId !== 'string' || !shot.speakerCharacterId.trim()) &&
    shot.isNarrator !== true &&
    Array.isArray(shot.dialogueTurns)
  ) {
    for (const rawTurn of shot.dialogueTurns) {
      if (!rawTurn || typeof rawTurn !== 'object' || Array.isArray(rawTurn)) continue;
      const tr = rawTurn as Record<string, unknown>;
      const cand =
        (typeof tr.speakerCharacterId === 'string' && tr.speakerCharacterId.trim()) ||
        (typeof tr.speakerId === 'string' && tr.speakerId.trim()) ||
        '';
      if (cand && cand.toLowerCase() !== 'narrator') {
        shot.speakerCharacterId = cand;
        break;
      }
    }
  }

  // Alias normalization: `shot.camera` (string) <-> `shot.cameraMove`
  if (
    (typeof shot.cameraMove !== 'string' || !shot.cameraMove.trim()) &&
    typeof shot.camera === 'string' &&
    shot.camera.trim()
  ) {
    shot.cameraMove = shot.camera.trim();
  } else if (
    (typeof shot.cameraMove !== 'string' || !shot.cameraMove.trim()) &&
    shot.camera &&
    typeof shot.camera === 'object' &&
    !Array.isArray(shot.camera)
  ) {
    const camRec = shot.camera as Record<string, unknown>;
    if (typeof camRec.move === 'string' && camRec.move.trim()) {
      shot.cameraMove = camRec.move.trim();
    } else if (typeof camRec.cameraMove === 'string' && camRec.cameraMove.trim()) {
      shot.cameraMove = camRec.cameraMove.trim();
    }
  }

  // Alias normalization: `shot.shapes` -> `shot.backgroundShapes` when top-level shapes array is provided
  if (!Array.isArray(shot.backgroundShapes) && Array.isArray(shot.shapes)) {
    shot.backgroundShapes = shot.shapes;
  }

  // Upgrade object `shot.background` ({ skyTop, skyBottom, horizonColor, groundColor, sunPosition, terrainStyle, customShapes })
  // OR flat shot atmospheric params -> blank_canvas + canvasGradient + parallax layers / backgroundShapes
  if (shot.background && typeof shot.background === 'object' && !Array.isArray(shot.background)) {
    upgradedBg = normalizeObjectBackgroundOntoTarget(shot, shot.background as Record<string, unknown>) || upgradedBg;
  } else if (
    (shot.skyTop || shot.skyBottom || shot.horizonColor || shot.groundColor || shot.sunPosition || shot.terrainStyle) &&
    !hasExplicitCustomBackgroundVectors(shot)
  ) {
    upgradedBg = normalizeObjectBackgroundOntoTarget(shot, shot) || upgradedBg;
  }

  // Recursively normalize `polygon.points` [{x, y}] -> [[x, y]] across all shape lists and strip out-of-bounds negative-Y background polygons
  const maybeStripNegY = (list: unknown): unknown[] => {
    const arr = Array.isArray(list) ? list : [];
    return opts?.skipNegativeYPolygonStrip ? arr : stripOutOfBoundsNegativeYPolygons(arr).shapes;
  };
  if (Array.isArray(shot.backgroundShapes)) {
    shot.backgroundShapes = maybeStripNegY(
      normalizeBlueprintShapeListPoints(shot.backgroundShapes),
    );
  }
  if (Array.isArray(shot.characters)) {
    const shotEmotion = typeof shot.emotion === 'string' && shot.emotion.trim() ? shot.emotion.trim() : undefined;
    shot.characters = shot.characters.map((ch) => {
      if (!ch || typeof ch !== 'object' || Array.isArray(ch)) return ch;
      let cRec = { ...(ch as Record<string, unknown>) };
      if (!Array.isArray(cRec.customShapes) && Array.isArray(cRec.shapes)) {
        cRec.customShapes = cRec.shapes;
      }
      if (Array.isArray(cRec.customShapes)) {
        cRec.customShapes = normalizeBlueprintShapeListPoints(cRec.customShapes);
      }
      cRec = applyDirectorEmotionToCharacter(
        cRec as unknown as import('./mp4DirectorService').BlueprintCharacterSpec,
        shotEmotion,
      ) as unknown as Record<string, unknown>;
      return cRec;
    });
  }
  if (Array.isArray(shot.props)) {
    shot.props = shot.props.map((pr) => {
      if (!pr || typeof pr !== 'object' || Array.isArray(pr)) return pr;
      const pRec = { ...(pr as Record<string, unknown>) };
      if (!Array.isArray(pRec.customShapes) && Array.isArray(pRec.shapes)) {
        pRec.customShapes = pRec.shapes;
      }
      if (Array.isArray(pRec.customShapes)) {
        pRec.customShapes = normalizeBlueprintShapeListPoints(pRec.customShapes);
      }
      return pRec;
    });
  }
  if (Array.isArray(shot.layers)) {
    shot.layers = shot.layers.map((ly) => {
      if (!ly || typeof ly !== 'object' || Array.isArray(ly)) return ly;
      const lRec = { ...(ly as Record<string, unknown>) };
      if (!Array.isArray(lRec.shapes) && Array.isArray(lRec.layers)) {
        lRec.shapes = lRec.layers;
      }
      if (Array.isArray(lRec.shapes)) {
        lRec.shapes = maybeStripNegY(
          normalizeBlueprintShapeListPoints(lRec.shapes),
        );
      }
      return lRec;
    });
  }

  // Also normalize nested `customAnim.blueprintShot` or `blueprint` container if present
  if (shot.blueprint && typeof shot.blueprint === 'object' && !Array.isArray(shot.blueprint)) {
    const nested = normalizeBlueprintShotObject(shot.blueprint, opts);
    shot.blueprint = nested.shot;
    upgradedBg = upgradedBg || nested.upgradedBg;
  }
  if (shot.customAnim && typeof shot.customAnim === 'object' && !Array.isArray(shot.customAnim)) {
    const ca = { ...(shot.customAnim as Record<string, unknown>) };
    if (ca.blueprintShot && typeof ca.blueprintShot === 'object' && !Array.isArray(ca.blueprintShot)) {
      const nested = normalizeBlueprintShotObject(ca.blueprintShot, opts);
      ca.blueprintShot = nested.shot;
      upgradedBg = upgradedBg || nested.upgradedBg;
      // Propagate derived narration up to parent scene when missing
      const nestedRec = nested.shot as Record<string, unknown>;
      if ((!shot.narration || !String(shot.narration).trim()) && typeof nestedRec.narration === 'string' && nestedRec.narration.trim()) {
        shot.narration = nestedRec.narration.trim();
      }
    }
    shot.customAnim = ca;
  }

  return { shot, upgradedBg };
}

/**
 * Universal pre-processor that safely upgrades common OmniFlow blueprint JSON variations before
 * validation, parsing, or rendering without mutating the input object or breaking v4/v4.2 blueprints:
 * - Maps `shot.id` -> `shot.shotId` and `shot.caption` -> `shot.captionText`
 * - Derives missing top-level `shot.narration` from `shot.dialogueTurns[].text`
 * - Converts `polygon.points` from `[{x, y}]` objects to `[[x, y]]` arrays across all shape collections
 * - Converts object `shot.background` (`{ skyTop, skyBottom, customShapes }`) into
 *   `background: "blank_canvas"`, `canvasGradient`, and `backgroundShapes`, defaulting `rich2dSceneEngineEnabled: true`
 * - Normalizes raw string `assetLibrary.media[id]` values into `{ dataUri }` entries
 */
export function normalizeBlueprint<T = unknown>(
  json: T,
  opts?: { skipNegativeYPolygonStrip?: boolean },
): T {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return json;
  let root: Record<string, unknown>;
  try {
    root = JSON.parse(JSON.stringify(json)) as Record<string, unknown>;
  } catch {
    root = { ...(json as Record<string, unknown>) };
  }

  let upgradedAnyBg = false;

  // Normalize root `shots[]` and `scenes[]`
  if (Array.isArray(root.shots)) {
    root.shots = root.shots.map((s) => {
      const res = normalizeBlueprintShotObject(s, opts);
      if (res.upgradedBg) upgradedAnyBg = true;
      return res.shot;
    });
  }
  if (Array.isArray(root.scenes)) {
    root.scenes = root.scenes.map((s) => {
      const res = normalizeBlueprintShotObject(s, opts);
      if (res.upgradedBg) upgradedAnyBg = true;
      return res.shot;
    });
  }
  if (root.content && typeof root.content === 'object' && !Array.isArray(root.content)) {
    const contentRec = { ...(root.content as Record<string, unknown>) };
    if (Array.isArray(contentRec.shots)) {
      contentRec.shots = contentRec.shots.map((s) => {
        const res = normalizeBlueprintShotObject(s, opts);
        if (res.upgradedBg) upgradedAnyBg = true;
        return res.shot;
      });
    }
    if (Array.isArray(contentRec.scenes)) {
      contentRec.scenes = contentRec.scenes.map((s) => {
        const res = normalizeBlueprintShotObject(s, opts);
        if (res.upgradedBg) upgradedAnyBg = true;
        return res.shot;
      });
    }
    root.content = contentRec;
  }

  // Schema alias: merge `root.assets` <-> `root.assetLibrary` seamlessly (preserving object maps AND array-style character/prop lists)
  const rawAssetsObj =
    root.assets && typeof root.assets === 'object' && !Array.isArray(root.assets)
      ? (root.assets as Record<string, unknown>)
      : null;
  const rawLibObj =
    root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
      ? (root.assetLibrary as Record<string, unknown>)
      : null;
  const arrayToAssetMap = (rawVal: unknown, idKeys: string[]): Record<string, unknown> | undefined => {
    if (!Array.isArray(rawVal)) {
      return rawVal && typeof rawVal === 'object' ? (rawVal as Record<string, unknown>) : undefined;
    }
    const map: Record<string, unknown> = {};
    rawVal.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
      const rec = entry as Record<string, unknown>;
      let key = '';
      for (const ik of idKeys) {
        if (typeof rec[ik] === 'string' && rec[ik]!.toString().trim()) {
          key = String(rec[ik]).trim();
          break;
        }
      }
      map[key || `item_${idx + 1}`] = rec;
    });
    return map;
  };
  const libTarget: Record<string, unknown> | null =
    rawLibObj || (rawAssetsObj && (rawAssetsObj.characters || rawAssetsObj.props || rawAssetsObj.backgrounds || rawAssetsObj.media || rawAssetsObj.fonts || rawAssetsObj.models3d))
      ? {
          ...(rawAssetsObj && !Array.isArray(rawAssetsObj.characters) ? rawAssetsObj : {}),
          ...(rawLibObj || {}),
          ...(arrayToAssetMap(rawLibObj?.characters ?? rawAssetsObj?.characters, ['characterId', 'id', 'name'])
            ? { characters: arrayToAssetMap(rawLibObj?.characters ?? rawAssetsObj?.characters, ['characterId', 'id', 'name']) }
            : {}),
          ...(arrayToAssetMap(rawLibObj?.props ?? rawAssetsObj?.props, ['propId', 'id', 'label', 'type'])
            ? { props: arrayToAssetMap(rawLibObj?.props ?? rawAssetsObj?.props, ['propId', 'id', 'label', 'type']) }
            : {}),
          ...(rawLibObj?.backgrounds ?? rawAssetsObj?.backgrounds
            ? { backgrounds: rawLibObj?.backgrounds ?? rawAssetsObj?.backgrounds }
            : {}),
          ...(rawLibObj?.media ?? rawAssetsObj?.media
            ? { media: rawLibObj?.media ?? rawAssetsObj?.media }
            : {}),
          ...(rawLibObj?.fonts ?? rawAssetsObj?.fonts
            ? { fonts: rawLibObj?.fonts ?? rawAssetsObj?.fonts }
            : {}),
          ...(rawLibObj?.models3d ?? rawAssetsObj?.models3d
            ? { models3d: rawLibObj?.models3d ?? rawAssetsObj?.models3d }
            : {}),
        }
      : null;
  if (libTarget) {
    if (libTarget.backgrounds && typeof libTarget.backgrounds === 'object' && !Array.isArray(libTarget.backgrounds)) {
      const bgs = { ...(libTarget.backgrounds as Record<string, unknown>) };
      for (const [k, v] of Object.entries(bgs)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const bRec = { ...(v as Record<string, unknown>) };
        if (
          bRec.skyTop ||
          bRec.skyBottom ||
          bRec.horizonColor ||
          bRec.groundColor ||
          bRec.sunPosition ||
          bRec.terrainStyle ||
          Array.isArray(bRec.customShapes)
        ) {
          if (normalizeObjectBackgroundOntoTarget(bRec, bRec)) {
            upgradedAnyBg = true;
          }
          delete bRec.skyTop;
          delete bRec.skyMid;
          delete bRec.skyBottom;
          delete bRec.horizonColor;
          delete bRec.groundColor;
          delete bRec.sunPosition;
          delete bRec.terrainStyle;
          delete bRec.customShapes;
        }
        const maybeStripBgNegY = (list: unknown): unknown[] => {
          const arr = Array.isArray(list) ? list : [];
          return opts?.skipNegativeYPolygonStrip ? arr : stripOutOfBoundsNegativeYPolygons(arr).shapes;
        };
        if (Array.isArray(bRec.backgroundShapes)) {
          bRec.backgroundShapes = maybeStripBgNegY(
            normalizeBlueprintShapeListPoints(bRec.backgroundShapes),
          );
        }
        if (Array.isArray(bRec.shapes)) {
          bRec.shapes = maybeStripBgNegY(
            normalizeBlueprintShapeListPoints(bRec.shapes),
          );
        }
        if (Array.isArray(bRec.layers)) {
          bRec.layers = bRec.layers.map((ly) => {
            if (!ly || typeof ly !== 'object' || Array.isArray(ly)) return ly;
            const lRec = { ...(ly as Record<string, unknown>) };
            if (!Array.isArray(lRec.shapes) && Array.isArray(lRec.layers)) {
              lRec.shapes = lRec.layers;
            }
            if (Array.isArray(lRec.shapes)) {
              lRec.shapes = maybeStripBgNegY(
                normalizeBlueprintShapeListPoints(lRec.shapes),
              );
            }
            return lRec;
          });
        }
        bgs[k] = bRec;
      }
      libTarget.backgrounds = bgs;
    }
    if (libTarget.characters && typeof libTarget.characters === 'object' && !Array.isArray(libTarget.characters)) {
      const chars = { ...(libTarget.characters as Record<string, unknown>) };
      for (const [k, v] of Object.entries(chars)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const cRec = { ...(v as Record<string, unknown>) };
        if (!Array.isArray(cRec.customShapes) && Array.isArray(cRec.shapes)) {
          cRec.customShapes = cRec.shapes;
        }
        if (Array.isArray(cRec.customShapes)) {
          cRec.customShapes = normalizeBlueprintShapeListPoints(cRec.customShapes);
        }
        chars[k] = cRec;
      }
      libTarget.characters = chars;
    }
    if (libTarget.props && typeof libTarget.props === 'object' && !Array.isArray(libTarget.props)) {
      const props = { ...(libTarget.props as Record<string, unknown>) };
      for (const [k, v] of Object.entries(props)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const pRec = { ...(v as Record<string, unknown>) };
        if (!Array.isArray(pRec.customShapes) && Array.isArray(pRec.shapes)) {
          pRec.customShapes = pRec.shapes;
        }
        if (Array.isArray(pRec.customShapes)) {
          pRec.customShapes = normalizeBlueprintShapeListPoints(pRec.customShapes);
        }
        props[k] = pRec;
      }
      libTarget.props = props;
    }
    if (libTarget.media && typeof libTarget.media === 'object' && !Array.isArray(libTarget.media)) {
      const media = { ...(libTarget.media as Record<string, unknown>) };
      for (const [k, v] of Object.entries(media)) {
        if (typeof v === 'string' && v.trim()) {
          const trimmed = v.trim();
          media[k] = /^(https?:\/\/|blob:|idb:\/\/)/i.test(trimmed)
            ? { url: trimmed }
            : trimmed.startsWith('<svg')
              ? { svg: trimmed }
              : { dataUri: trimmed };
        }
      }
      libTarget.media = media;
    }
    root.assetLibrary = libTarget;
  }

  // Map v4.4 `audioMood` onto `audio.bgmMode` when explicit `bgmMode` is absent AND BGM is not explicitly disabled
  const firstShotAudioMood = Array.isArray(root.shots)
    ? (root.shots as Array<Record<string, unknown>>).find((s) => typeof s?.audioMood === 'string')?.audioMood
    : undefined;
  const mappedRootAudioMood = mapDirectorAudioMood(root.audioMood ?? firstShotAudioMood);
  const existingAudioObj =
    root.audio && typeof root.audio === 'object' && !Array.isArray(root.audio)
      ? { ...(root.audio as Record<string, unknown>) }
      : {};
  const audioExplicitlyDisabled =
    existingAudioObj.bgmEnabled === false ||
    (typeof existingAudioObj.bgmMode === 'string' && existingAudioObj.bgmMode.trim().toLowerCase() === 'none');
  if (audioExplicitlyDisabled) {
    if (existingAudioObj.bgmEnabled === false) {
      existingAudioObj.bgmMode = 'none';
      root.audio = existingAudioObj;
    }
  } else if (mappedRootAudioMood) {
    if (typeof existingAudioObj.bgmMode !== 'string' || !existingAudioObj.bgmMode.trim()) {
      existingAudioObj.bgmMode = mappedRootAudioMood;
      if (typeof existingAudioObj.bgmEnabled !== 'boolean') {
        existingAudioObj.bgmEnabled = true;
      }
      root.audio = existingAudioObj;
    }
  }

  // Default `rich2dSceneEngineEnabled: true` whenever omitted (or when upgrading object backgrounds)
  if (typeof root.rich2dSceneEngineEnabled !== 'boolean') {
    if (upgradedAnyBg || Array.isArray(root.shots) || Array.isArray(root.scenes) || Boolean(root.assetLibrary)) {
      root.rich2dSceneEngineEnabled = true;
    }
  }

  return runAddonSafe(
    'normalizeBlueprintAddons',
    () => normalizeBlueprintAddons(root),
    root,
  ) as T;
}

export type BlueprintDiagnosticSeverity = 'error' | 'warning' | 'autofix';

export interface BlueprintDiagnosticItem {
  severity: BlueprintDiagnosticSeverity;
  path: string;
  code: string;
  message: string;
  line?: number;
  column?: number;
}

export interface BlueprintValidationStats {
  shotCount: number;
  totalDurationSec: number;
  detectedAspectRatio: '9:16' | '16:9' | '1:1' | '4:5' | 'auto';
  characterCount: number;
  propCount: number;
  customShapeCount: number;
  backgroundShapeCount: number;
  maxShotActiveShapes: number;
  maxShotShadowBlurShapes: number;
  assetLibraryEntries: number;
  inlineMediaBytes: number;
  estimatedJsonKB: number;
}

export interface StaleTemplateMismatchInfo {
  detectedGenre: string;
  staleVisualPreset?: string;
  staleBgmMode?: string;
  suggestedVisualPreset:
    | 'storytelling'
    | 'educational'
    | 'finance_facts'
    | 'motivation'
    | 'general_shorts'
    | 'custom_topic';
  suggestedBgmMode:
    | 'tech_cyber'
    | 'cinematic_rise'
    | 'corporate_news'
    | 'mystery_suspense'
    | 'auto_match';
  message: string;
}

export type BlueprintPreflightSeverity = 'error' | 'warning' | 'quality_score';

export interface BlueprintPreflightFinding {
  severity: BlueprintPreflightSeverity;
  code: string;
  path: string;
  message: string;
  penalty?: number;
  line?: number;
  column?: number;
}

export interface BlueprintPreflightReport {
  blocking: false;
  qualityScore: number;
  errorCount: number;
  warningCount: number;
  qualityHintCount: number;
  findings: BlueprintPreflightFinding[];
}

export interface BlueprintValidationReport {
  ok: boolean;
  syntaxError?: string;
  errors: BlueprintDiagnosticItem[];
  warnings: BlueprintDiagnosticItem[];
  autoFixes: BlueprintDiagnosticItem[];
  stats: BlueprintValidationStats;
  webgl3dStats?: Webgl3dHealthStats;
  staleTemplateMismatch?: StaleTemplateMismatchInfo;
  preflight?: BlueprintPreflightReport;
  qualityScore?: number;
  fixedObject: Record<string, unknown> | null;
  fixedJsonText: string;
}

const PREFLIGHT_CONTRACT_KEYS = new Set([
  '_aiBuilderContract',
  '_aiStrictContract',
  '_aiBuilderInstructions',
]);
const PREFLIGHT_HEX8_EXACT_RE = /^#[0-9a-fA-F]{8}$/;
const PREFLIGHT_HEX8_EMBED_RE = /#[0-9a-fA-F]{8}\b/;
const PREFLIGHT_MEDIA_REF_RE = /^#\/assetLibrary\/media\/([^/\s#]+)/;
const PREFLIGHT_MAX_FINDINGS_PER_CODE = 12;

function preflightCountShapeTree(shapes: unknown, depth = 0): number {
  if (!Array.isArray(shapes) || depth > 4) return 0;
  let total = 0;
  for (const item of shapes) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    total += 1;
    const rec = item as Record<string, unknown>;
    if (Array.isArray(rec.children)) {
      total += preflightCountShapeTree(rec.children, depth + 1);
    }
    if (Array.isArray(rec.clipChildren)) {
      total += preflightCountShapeTree(rec.clipChildren, depth + 1);
    }
  }
  return total;
}

function preflightExtractColorCandidates(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 240) return null;
  if (trimmed.startsWith('data:')) return null;
  if (PREFLIGHT_HEX8_EXACT_RE.test(trimmed) || PREFLIGHT_HEX8_EMBED_RE.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function preflightScanHex8Colors(
  node: unknown,
  path: string,
  pushFinding: (f: BlueprintPreflightFinding) => void,
  depth = 0,
): void {
  if (!node || depth > 12) return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      preflightScanHex8Colors(node[i], `${path}[${i}]`, pushFinding, depth + 1);
    }
    return;
  }
  if (typeof node !== 'object') return;
  const rec = node as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if (depth === 0 && PREFLIGHT_CONTRACT_KEYS.has(key)) continue;
    if (key === 'src' || key === 'imageUrl' || key === 'd' || key === 'narration' || key === 'captionText') {
      continue;
    }
    const val = rec[key];
    const nextPath = `${path}.${key}`;
    if (typeof val === 'string') {
      const hit = preflightExtractColorCandidates(val);
      if (hit) {
        pushFinding({
          severity: 'warning',
          code: 'HEX8_ALPHA_COLOR',
          path: nextPath,
          message: `8-digit hex color "${hit}" detected. Prefer 6-digit #RRGGBB plus numeric "opacity" (0..1).`,
        });
      }
    } else if (val && typeof val === 'object') {
      preflightScanHex8Colors(val, nextPath, pushFinding, depth + 1);
    }
  }
}

function preflightCheckKeyframeOrder(
  keyframes: unknown,
  path: string,
  pushFinding: (f: BlueprintPreflightFinding) => void,
  groupByPartRole = false,
): void {
  if (!Array.isArray(keyframes) || keyframes.length < 2) return;

  const buckets = new Map<string, Array<{ t: number; idx: number }>>();
  for (let i = 0; i < keyframes.length; i++) {
    const kf = keyframes[i];
    if (!kf || typeof kf !== 'object' || Array.isArray(kf)) continue;
    const rec = kf as Record<string, unknown>;
    const tRaw = rec.t;
    if (typeof tRaw !== 'number' || !Number.isFinite(tRaw)) continue;
    const bucketKey = groupByPartRole ? String(rec.partRole ?? '__default__') : '__all__';
    const arr = buckets.get(bucketKey) || [];
    arr.push({ t: tRaw, idx: i });
    buckets.set(bucketKey, arr);
  }

  for (const [bucketKey, entries] of buckets.entries()) {
    if (entries.length < 2) continue;
    const labelSuffix = groupByPartRole && bucketKey !== '__default__' ? ` (partRole "${bucketKey}")` : '';
    const seen = new Set<string>();
    let reportedDup = false;
    let reportedUnsorted = false;
    for (let i = 0; i < entries.length; i++) {
      const curr = entries[i];
      const quantized = curr.t.toFixed(6);
      if (!reportedDup && seen.has(quantized)) {
        reportedDup = true;
        pushFinding({
          severity: 'warning',
          code: 'KEYFRAMES_DUPLICATE_T',
          path: `${path}[${curr.idx}].t`,
          message: `Duplicate keyframe timestamp t=${curr.t}${labelSuffix}. Keep each keyframe t unique for deterministic easing.`,
        });
      }
      seen.add(quantized);
      if (!reportedUnsorted && i > 0 && curr.t < entries[i - 1].t - 1e-6) {
        reportedUnsorted = true;
        pushFinding({
          severity: 'warning',
          code: 'KEYFRAMES_UNSORTED_T',
          path: `${path}[${curr.idx}].t`,
          message: `Unsorted keyframes.t (${entries[i - 1].t} → ${curr.t})${labelSuffix}. Sort keyframes ascending from 0 to 1.`,
        });
      }
    }
  }
}

function preflightCheckAtWordKeyframeClash(
  el: Record<string, unknown>,
  path: string,
  pushFinding: (f: BlueprintPreflightFinding) => void,
): void {
  const hasStrAtWord = typeof el.atWord === 'string' && el.atWord.trim().length > 0;
  const hasObjAtWord =
    Boolean(el.atWord) && typeof el.atWord === 'object' && !Array.isArray(el.atWord);
  const hasKeyframes = Array.isArray(el.keyframes) && el.keyframes.length > 0;
  if ((hasStrAtWord || hasObjAtWord) && hasKeyframes) {
    const label = hasStrAtWord ? `"${String(el.atWord).trim()}"` : '{structured}';
    pushFinding({
      severity: 'warning',
      code: 'ATWORD_KEYFRAMES_CLASH',
      path,
      message: `Element combines atWord (${label}) with keyframes[]. Both control opacity/timing and may conflict.`,
    });
  }
}

function preflightCheckBackgroundNegativeY(
  shape: Record<string, unknown>,
  path: string,
  pushFinding: (f: BlueprintPreflightFinding) => void,
): void {
  for (const coordKey of ['y', 'cy', 'y1', 'y2'] as const) {
    const val = shape[coordKey];
    if (typeof val === 'number' && Number.isFinite(val) && val < 0) {
      pushFinding({
        severity: 'warning',
        code: 'BACKGROUND_NEGATIVE_Y',
        path: `${path}.${coordKey}`,
        message: `backgroundShapes coordinate ${coordKey}=${val} is negative (< 0). Keep background geometry strictly inside y >= 0.`,
      });
      return;
    }
  }
  if (Array.isArray(shape.points)) {
    for (let i = 0; i < shape.points.length; i++) {
      const pt = shape.points[i];
      let py: unknown;
      if (Array.isArray(pt) && pt.length >= 2) {
        py = pt[1];
      } else if (pt && typeof pt === 'object') {
        py = (pt as Record<string, unknown>).y;
      }
      if (typeof py === 'number' && Number.isFinite(py) && py < 0) {
        pushFinding({
          severity: 'warning',
          code: 'BACKGROUND_NEGATIVE_Y',
          path: `${path}.points[${i}]`,
          message: `backgroundShapes polygon point has negative y=${py} (< 0). Keep polygon points strictly inside y >= 0.`,
        });
        return;
      }
    }
  }
}

function preflightCheckMediaRef(
  rawUrl: unknown,
  path: string,
  mediaSet: Set<string>,
  pushFinding: (f: BlueprintPreflightFinding) => void,
): void {
  if (typeof rawUrl !== 'string') return;
  const match = PREFLIGHT_MEDIA_REF_RE.exec(rawUrl.trim());
  if (!match) return;
  const key = match[1];
  if (!mediaSet.has(key)) {
    pushFinding({
      severity: 'error',
      code: 'MISSING_ASSET_REF',
      path,
      message: `Media pointer "${rawUrl}" references missing assetLibrary.media["${key}"].`,
    });
  }
}

/**
 * Stage 3 non-blocking, warning-only import preflight checker.
 * Never hard-rejects valid, minimal, or legacy v4/v5 JSON blueprints — always returns
 * `blocking: false` with structured findings (`error` | `warning` | `quality_score`)
 * and a 0–100 `qualityScore`.
 */
export function runBlueprintImportPreflight(rawInput: string | object): BlueprintPreflightReport {
  let root: Record<string, unknown> | null = null;
  let sourceMap: JsonSourceMap | null = null;
  if (typeof rawInput === 'string') {
    const parsed = tryParseJsonLenient(rawInput);
    if (!parsed.parsed || typeof parsed.parsed !== 'object' || Array.isArray(parsed.parsed)) {
      return {
        blocking: false,
        qualityScore: 0,
        errorCount: 1,
        warningCount: 0,
        qualityHintCount: 0,
        findings: [
          {
            severity: 'error',
            code: 'PREFLIGHT_JSON_SYNTAX',
            path: '$',
            message: parsed.syntaxError || 'JSON could not be parsed as an object blueprint.',
          },
        ],
      };
    }
    root = parsed.parsed as Record<string, unknown>;
    sourceMap = buildJsonSourceMap(rawInput);
  } else if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    root = rawInput as Record<string, unknown>;
  } else {
    return {
      blocking: false,
      qualityScore: 0,
      errorCount: 1,
      warningCount: 0,
      qualityHintCount: 0,
      findings: [
        {
          severity: 'error',
          code: 'PREFLIGHT_INVALID_ROOT',
          path: '$',
          message: 'Blueprint root must be a JSON object.',
        },
      ],
    };
  }

  const findings: BlueprintPreflightFinding[] = [];
  const countByCode = new Map<string, number>();
  let errorCount = 0;
  let warningCount = 0;
  let qualityHintCount = 0;

  const pushFinding = (finding: BlueprintPreflightFinding) => {
    if (finding.severity === 'error') errorCount += 1;
    else if (finding.severity === 'warning') warningCount += 1;
    else qualityHintCount += 1;

    const current = countByCode.get(finding.code) ?? 0;
    if (current < PREFLIGHT_MAX_FINDINGS_PER_CODE) {
      if (sourceMap && finding.line === undefined) {
        const loc = lookupJsonSourceLocation(sourceMap, finding.path);
        if (loc) {
          finding.line = loc.line;
          finding.column = loc.column;
        }
      }
      findings.push(finding);
      countByCode.set(finding.code, current + 1);
    }
  };

  // Build lookup sets from assetLibrary
  const assetLib =
    root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
      ? (root.assetLibrary as Record<string, unknown>)
      : {};
  const asRecord = (val: unknown): Record<string, unknown> =>
    val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
  const libChars = asRecord(assetLib.characters);
  const libProps = asRecord(assetLib.props);
  const libBgs = asRecord(assetLib.backgrounds);
  const libMedia = asRecord(assetLib.media);
  const charRefSet = new Set(Object.keys(libChars));
  const propRefSet = new Set(Object.keys(libProps));
  const bgRefSet = new Set(Object.keys(libBgs));
  const mediaRefSet = new Set(Object.keys(libMedia));

  // 1. Scan 8-digit hex codes (#RRGGBBAA)
  preflightScanHex8Colors(root, '$', pushFinding, 0);

  // Quality tracking flags
  const rootStyle = asRecord(root.style);
  const rootLighting = asRecord(root.lighting);
  let hasVolumetric25d =
    root.renderMode === 'volumetric_25d' || rootStyle.renderMode === 'volumetric_25d';
  let hasLightDirectionDeg =
    (typeof root.lightDirectionDeg === 'number' && Number.isFinite(root.lightDirectionDeg)) ||
    (typeof rootLighting.lightDirectionDeg === 'number' && Number.isFinite(rootLighting.lightDirectionDeg));
  let hasParallaxSpeed = false;
  let totalBgShapesWithScene = 0;
  let flatPropCount = 0;

  const inspectShapeArray = (
    shapes: unknown,
    basePath: string,
    isBackgroundLayer: boolean,
    depth = 0,
  ) => {
    if (!Array.isArray(shapes) || depth > 4) return;
    for (let i = 0; i < shapes.length; i++) {
      const raw = shapes[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const sh = raw as Record<string, unknown>;
      const sPath = `${basePath}[${i}]`;

      if (typeof sh.parallaxSpeed === 'number' && Number.isFinite(sh.parallaxSpeed)) {
        hasParallaxSpeed = true;
      }

      preflightCheckKeyframeOrder(sh.keyframes, `${sPath}.keyframes`, pushFinding, false);
      preflightCheckAtWordKeyframeClash(sh, sPath, pushFinding);
      preflightCheckMediaRef(sh.src, `${sPath}.src`, mediaRefSet, pushFinding);
      preflightCheckMediaRef(sh.imageUrl, `${sPath}.imageUrl`, mediaRefSet, pushFinding);
      if (sh.spriteSheet && typeof sh.spriteSheet === 'object' && !Array.isArray(sh.spriteSheet)) {
        const ss = sh.spriteSheet as Record<string, unknown>;
        preflightCheckMediaRef(ss.src, `${sPath}.spriteSheet.src`, mediaRefSet, pushFinding);
        const cols = Number(ss.cols);
        const rows = Number(ss.rows);
        if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols < 1 || rows < 1 || cols > 64 || rows > 64) {
          pushFinding({
            severity: 'warning',
            code: 'SPRITE_SHEET_INVALID_GRID',
            path: `${sPath}.spriteSheet`,
            message: `spriteSheet requires integer cols/rows in 1..64 (got cols=${ss.cols}, rows=${ss.rows}).`,
          });
        } else if (typeof ss.frameCount === 'number' && Number.isFinite(ss.frameCount) && ss.frameCount > cols * rows) {
          pushFinding({
            severity: 'warning',
            code: 'SPRITE_SHEET_INVALID_GRID',
            path: `${sPath}.spriteSheet.frameCount`,
            message: `spriteSheet.frameCount (${ss.frameCount}) exceeds cols*rows (${cols * rows}); clamped safely at runtime.`,
          });
        }
      }
      if (typeof sh.kind === 'string' && sh.kind.toLowerCase() === 'perspective_road') {
        if (typeof sh.segments === 'number' && Number.isFinite(sh.segments) && sh.segments > 14) {
          pushFinding({
            severity: 'warning',
            code: 'PERSPECTIVE_ROAD_SEGMENTS_HIGH',
            path: `${sPath}.segments`,
            message: `perspective_road.segments (${sh.segments}) exceeds the mobile 60 FPS cap of 14 flat quads and will be clamped.`,
          });
        }
        if (typeof sh.lanes === 'number' && Number.isFinite(sh.lanes) && (sh.lanes < 1 || sh.lanes > 8)) {
          pushFinding({
            severity: 'warning',
            code: 'PERSPECTIVE_ROAD_LANES_RANGE',
            path: `${sPath}.lanes`,
            message: `perspective_road.lanes (${sh.lanes}) is outside recommended range 1..8 and will be clamped.`,
          });
        }
      }

      if (isBackgroundLayer && depth === 0) {
        preflightCheckBackgroundNegativeY(sh, sPath, pushFinding);
        const kind = typeof sh.kind === 'string' ? sh.kind.toLowerCase() : '';
        const isHudOverlay = sh.layer === 'hud_overlay';
        if (!isHudOverlay && (kind === 'text' || kind === 'badge')) {
          const yVal = sh.y;
          if (typeof yVal === 'number' && Number.isFinite(yVal) && (yVal < 15 || yVal > 76)) {
            pushFinding({
              severity: 'warning',
              code: 'SAFE_ZONE_VIOLATION',
              path: `${sPath}.y`,
              message: `Background ${kind} sits at y=${yVal} (outside recommended safe zone 15..76).`,
            });
          }
        }
      }

      if (Array.isArray(sh.children)) {
        inspectShapeArray(sh.children, `${sPath}.children`, isBackgroundLayer, depth + 1);
      }
      if (Array.isArray(sh.clipChildren)) {
        inspectShapeArray(sh.clipChildren, `${sPath}.clipChildren`, isBackgroundLayer, depth + 1);
      }
    }
  };

  // Inspect reusable assetLibrary.props shapes for flat props (< 6 layered shapes) & keyframes/clashes
  const checkedFlatPropRefs = new Set<string>();
  for (const [pKey, rawDef] of Object.entries(libProps)) {
    const def = asRecord(rawDef);
    if (Array.isArray(def.customShapes)) {
      const shapeCount = preflightCountShapeTree(def.customShapes);
      if (shapeCount > 0 && shapeCount < 6) {
        flatPropCount += 1;
        checkedFlatPropRefs.add(pKey);
        pushFinding({
          severity: 'quality_score',
          code: 'QUALITY_FLAT_PROP',
          path: `$.assetLibrary.props.${pKey}`,
          penalty: 6,
          message: `Prop "${pKey}" uses only ${shapeCount} layered shape(s) (< 6). Add bevel/highlight/shadow/detail layers for richer depth.`,
        });
      }
      inspectShapeArray(def.customShapes, `$.assetLibrary.props.${pKey}.customShapes`, false, 0);
    }
  }

  for (const [cKey, rawDef] of Object.entries(libChars)) {
    const def = asRecord(rawDef);
    if (Array.isArray(def.customShapes)) {
      inspectShapeArray(def.customShapes, `$.assetLibrary.characters.${cKey}.customShapes`, false, 0);
    }
  }

  for (const [bKey, rawDef] of Object.entries(libBgs)) {
    const def = asRecord(rawDef);
    const bgShapes = Array.isArray(def.customShapes)
      ? def.customShapes
      : Array.isArray(def.backgroundShapes)
        ? def.backgroundShapes
        : Array.isArray(def.shapes)
          ? def.shapes
          : null;
    if (bgShapes) {
      totalBgShapesWithScene += bgShapes.length;
      inspectShapeArray(bgShapes, `$.assetLibrary.backgrounds.${bKey}`, true, 0);
    }
  }

  // Inspect shots[]
  const shots = Array.isArray(root.shots) ? root.shots : [];
  const hasAnyRelativeTiming = shots.some(
    (s) =>
      s &&
      typeof s === 'object' &&
      !Array.isArray(s) &&
      ((s as Record<string, unknown>).start !== undefined ||
        (s as Record<string, unknown>).end !== undefined),
  );
  if (hasAnyRelativeTiming) {
    const timingRes = resolveRelativeTimeline(
      shots.map((s, idx) => {
        const sr = asRecord(s);
        return {
          id:
            typeof sr.shotId === 'string' && sr.shotId.trim()
              ? sr.shotId.trim()
              : typeof sr.id === 'string' && sr.id.trim()
                ? sr.id.trim()
                : `shot_${idx + 1}`,
          durationSec:
            typeof sr.durationSec === 'number' && Number.isFinite(sr.durationSec)
              ? sr.durationSec
              : undefined,
          start: sr.start as string | number | undefined,
          end: sr.end as string | number | undefined,
        };
      }),
    );
    for (const w of timingRes.warnings) {
      pushFinding({
        severity: 'warning',
        code:
          w.reason === 'cycle'
            ? 'RELATIVE_TIMING_CYCLE'
            : w.reason === 'missing_ref'
              ? 'RELATIVE_TIMING_MISSING_REF'
              : 'RELATIVE_TIMING_INVALID',
        path: `$.shots[${w.index}].${w.field}`,
        message: w.message,
      });
    }
  }
  for (let sIdx = 0; sIdx < shots.length; sIdx++) {
    const rawShot = shots[sIdx];
    if (!rawShot || typeof rawShot !== 'object' || Array.isArray(rawShot)) continue;
    const shot = rawShot as Record<string, unknown>;
    const sPath = `$.shots[${sIdx}]`;

    if (Array.isArray(shot.wordTriggers)) {
      if (shot.wordTriggers.length > OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT) {
        pushFinding({
          severity: 'warning',
          code: 'WORD_TRIGGERS_CAP',
          path: `${sPath}.wordTriggers`,
          message: `Shot has ${shot.wordTriggers.length} wordTriggers (max ${OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT}/shot); extra triggers will be ignored.`,
        });
      }
      for (let tIdx = 0; tIdx < Math.min(shot.wordTriggers.length, OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT); tIdx++) {
        const wt = asRecord(shot.wordTriggers[tIdx]);
        const wtAction = asRecord(wt.action);
        if (wtAction.color !== undefined && !isStrictHex6(wtAction.color)) {
          pushFinding({
            severity: 'warning',
            code: 'WORD_TRIGGER_INVALID_HEX',
            path: `${sPath}.wordTriggers[${tIdx}].action.color`,
            message: `wordTriggers color "${String(wtAction.color)}" must be strict 6-digit "#RRGGBB".`,
          });
        }
        if (
          typeof wtAction.opacity === 'number' &&
          (wtAction.opacity < 0 || wtAction.opacity > 1 || !Number.isFinite(wtAction.opacity))
        ) {
          pushFinding({
            severity: 'warning',
            code: 'WORD_TRIGGER_OPACITY_RANGE',
            path: `${sPath}.wordTriggers[${tIdx}].action.opacity`,
            message: `wordTriggers opacity (${wtAction.opacity}) should be within 0..1.`,
          });
        }
      }
    }

    if (shot.renderMode === 'volumetric_25d') {
      hasVolumetric25d = true;
    }
    if (typeof shot.lightDirectionDeg === 'number' && Number.isFinite(shot.lightDirectionDeg)) {
      hasLightDirectionDeg = true;
    }

    if (typeof shot.backgroundAssetRef === 'string' && shot.backgroundAssetRef.trim()) {
      const ref = shot.backgroundAssetRef.trim();
      if (!bgRefSet.has(ref)) {
        pushFinding({
          severity: 'error',
          code: 'MISSING_ASSET_REF',
          path: `${sPath}.backgroundAssetRef`,
          message: `Shot #${sIdx + 1} backgroundAssetRef "${ref}" not found in assetLibrary.backgrounds.`,
        });
      }
    }

    preflightCheckKeyframeOrder(shot.cameraKeyframes, `${sPath}.cameraKeyframes`, pushFinding, false);

    if (Array.isArray(shot.backgroundShapes)) {
      totalBgShapesWithScene += shot.backgroundShapes.length;
      inspectShapeArray(shot.backgroundShapes, `${sPath}.backgroundShapes`, true, 0);
    }

    if (Array.isArray(shot.layers)) {
      for (let lIdx = 0; lIdx < shot.layers.length; lIdx++) {
        const layer = asRecord(shot.layers[lIdx]);
        const lPath = `${sPath}.layers[${lIdx}]`;
        if (typeof layer.parallaxSpeed === 'number' && Number.isFinite(layer.parallaxSpeed)) {
          hasParallaxSpeed = true;
        }
        preflightCheckMediaRef(layer.imageUrl, `${lPath}.imageUrl`, mediaRefSet, pushFinding);
        if (Array.isArray(layer.shapes)) {
          totalBgShapesWithScene += layer.shapes.length;
          inspectShapeArray(layer.shapes, `${lPath}.shapes`, layer.layer !== 'hud_overlay', 0);
        }
      }
    }

    if (Array.isArray(shot.characters)) {
      for (let cIdx = 0; cIdx < shot.characters.length; cIdx++) {
        const ch = asRecord(shot.characters[cIdx]);
        const cPath = `${sPath}.characters[${cIdx}]`;
        const rawRef = ch.assetRef ?? ch.$ref;
        if (typeof rawRef === 'string' && rawRef.trim()) {
          const refKey = rawRef.trim().replace(/^#\/assetLibrary\/characters\//, '');
          if (!charRefSet.has(refKey)) {
            pushFinding({
              severity: 'error',
              code: 'MISSING_ASSET_REF',
              path: `${cPath}.assetRef`,
              message: `Shot #${sIdx + 1} character assetRef "${rawRef}" not found in assetLibrary.characters.`,
            });
          }
        }
        preflightCheckKeyframeOrder(ch.keyframes, `${cPath}.keyframes`, pushFinding, false);
        preflightCheckKeyframeOrder(ch.partKeyframes, `${cPath}.partKeyframes`, pushFinding, true);
        preflightCheckAtWordKeyframeClash(ch, cPath, pushFinding);
        if (ch.spriteSheet && typeof ch.spriteSheet === 'object' && !Array.isArray(ch.spriteSheet)) {
          const ss = ch.spriteSheet as Record<string, unknown>;
          preflightCheckMediaRef(ss.src, `${cPath}.spriteSheet.src`, mediaRefSet, pushFinding);
        }
        if (Array.isArray(ch.customShapes)) {
          inspectShapeArray(ch.customShapes, `${cPath}.customShapes`, false, 0);
        }
      }
    }

    if (Array.isArray(shot.props)) {
      for (let pIdx = 0; pIdx < shot.props.length; pIdx++) {
        const pr = asRecord(shot.props[pIdx]);
        const pPath = `${sPath}.props[${pIdx}]`;
        const rawRef = pr.assetRef ?? pr.$ref;
        let resolvedRefKey = '';
        if (typeof rawRef === 'string' && rawRef.trim()) {
          resolvedRefKey = rawRef.trim().replace(/^#\/assetLibrary\/props\//, '');
          if (!propRefSet.has(resolvedRefKey)) {
            pushFinding({
              severity: 'error',
              code: 'MISSING_ASSET_REF',
              path: `${pPath}.assetRef`,
              message: `Shot #${sIdx + 1} prop assetRef "${rawRef}" not found in assetLibrary.props.`,
            });
          }
        }
        preflightCheckKeyframeOrder(pr.keyframes, `${pPath}.keyframes`, pushFinding, false);
        preflightCheckKeyframeOrder(pr.partKeyframes, `${pPath}.partKeyframes`, pushFinding, true);
        preflightCheckAtWordKeyframeClash(pr, pPath, pushFinding);
        if (pr.spriteSheet && typeof pr.spriteSheet === 'object' && !Array.isArray(pr.spriteSheet)) {
          const ss = pr.spriteSheet as Record<string, unknown>;
          preflightCheckMediaRef(ss.src, `${pPath}.spriteSheet.src`, mediaRefSet, pushFinding);
        }

        if (!isGroundAnchoredPropRecord(pr) && typeof pr.y === 'number' && Number.isFinite(pr.y)) {
          const yPct = pr.y >= 0 && pr.y <= 1.2 ? pr.y * 100 : pr.y;
          if (yPct < 15 || yPct > 76) {
            pushFinding({
              severity: 'warning',
              code: 'SAFE_ZONE_VIOLATION',
              path: `${pPath}.y`,
              message: `Non-ground prop sits at y=${Number(yPct.toFixed(1))}% (outside safe zone 15..76).`,
            });
          }
        }

        if (Array.isArray(pr.customShapes)) {
          const count = preflightCountShapeTree(pr.customShapes);
          if (count > 0 && count < 6 && (!resolvedRefKey || !checkedFlatPropRefs.has(resolvedRefKey))) {
            flatPropCount += 1;
            pushFinding({
              severity: 'quality_score',
              code: 'QUALITY_FLAT_PROP',
              path: pPath,
              penalty: 6,
              message: `Shot #${sIdx + 1} prop #${pIdx + 1} uses only ${count} layered shape(s) (< 6). Add highlight/shadow/bevel layers for richer depth.`,
            });
          }
          inspectShapeArray(pr.customShapes, `${pPath}.customShapes`, false, 0);
        }
      }
    }

    const rawWebgl3d = shot.webgl3d !== undefined ? shot.webgl3d : shot.scene3d;
    if (rawWebgl3d !== undefined) {
      const cfgField = shot.webgl3d !== undefined ? 'webgl3d' : 'scene3d';
      const wDiags: Webgl3dValidationDiagnostic[] = [];
      const models3dMap =
        assetLib.models3d && typeof assetLib.models3d === 'object' && !Array.isArray(assetLib.models3d)
          ? (assetLib.models3d as Record<string, unknown>)
          : undefined;
      validateWebgl3dShotConfig(rawWebgl3d, `${sPath}.${cfgField}`, wDiags, { models3dMap });
      for (const d of wDiags) {
        pushFinding({
          severity: d.severity,
          code: d.code,
          path: d.path,
          message: d.message,
        });
      }
    }
  }

  // Quality Score calculation (0..100)
  let score = 100;
  score -= Math.min(24, flatPropCount * 6);
  if (!hasVolumetric25d) {
    score -= 15;
    pushFinding({
      severity: 'quality_score',
      code: 'QUALITY_MISSING_VOLUMETRIC_25D',
      path: '$.renderMode',
      penalty: 15,
      message: 'Missing renderMode: "volumetric_25d" — enabling it adds procedural 2.5D shading, rim lighting, and depth.',
    });
  }
  if (!hasLightDirectionDeg) {
    score -= 10;
    pushFinding({
      severity: 'quality_score',
      code: 'QUALITY_MISSING_LIGHT_DIRECTION',
      path: '$.lighting.lightDirectionDeg',
      penalty: 10,
      message: 'Missing lightDirectionDeg (0..360) — set a scene light angle for consistent shadows and rim highlights.',
    });
  }
  if (totalBgShapesWithScene >= 3 && !hasParallaxSpeed) {
    score -= 10;
    pushFinding({
      severity: 'quality_score',
      code: 'QUALITY_MISSING_PARALLAX_SPEED',
      path: '$.shots',
      penalty: 10,
      message: 'Missing parallaxSpeed on backgroundShapes — adding depth speeds (0.0 sky → 1.2 fg) improves camera depth.',
    });
  }

  return {
    blocking: false,
    qualityScore: Math.max(0, Math.min(100, Math.round(score))),
    errorCount,
    warningCount,
    qualityHintCount,
    findings,
  };
}

function toAsciiDigits(text: string): string {
  return text.replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));
}

function isPunctOrEmptyDialogueText(raw: unknown): boolean {
  if (typeof raw !== 'string') return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return /^[\s?!.,।॥…—–\-:;'"()[\]{}/\\|~`@#$%^&*_+=<>]+$/u.test(trimmed);
}

function normalizeDevanagariField(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  autoFixes: BlueprintDiagnosticItem[],
): void {
  const val = obj[key];
  if (typeof val !== 'string' || !/[\u0966-\u096F]/.test(val)) return;
  const next = toAsciiDigits(val);
  if (next !== val) {
    obj[key] = next;
    autoFixes.push({
      severity: 'autofix',
      path,
      code: 'DEVANAGARI_DIGITS_NORMALIZED',
      message: `Normalized Devanagari digits (०–९ → 0–9) in "${key}".`,
    });
  }
}

const KNOWN_ROOT_KEYS = new Set([
  '_aiBuilderContract',
  '_aiStrictContract',
  '_aiBuilderInstructions',
  'schemaVersion',
  'presetKind',
  'presetName',
  'title',
  'caption',
  'visual',
  'topic',
  'language',
  'preset',
  'visualPreset',
  'tone',
  'customTone',
  'directorStylePrompt',
  'scriptLength',
  'aspectRatio',
  'narration',
  'elevenlabs_script',
  'brandName',
  'brandPresetId',
  'footerHandle',
  'websiteCta',
  'brand',
  'brandBadge',
  'footerHandleConfig',
  'description',
  'exportedAt',
  'rich2dSceneEngineEnabled',
  'renderMode',
  'format',
  'lighting',
  'captionStyle',
  'animation',
  'blueprintConfig',
  'assets',
  'assetLibrary',
  'audio',
  'audioMood',
  'style',
  'seo',
  'shots',
  'scenes',
  'customCharacters',
  'content',
  'houses',
  'slices',
  'summaryNote',
  'metadata',
  'studioSettings',
  'subtitle',
  'tags',
]);

const KNOWN_SHOT_KEYS = new Set([
  'id', 'shotId', 'index', 'title', 'badge', 'kicker', 'caption', 'captionText', 'narration', 'dialogue',
  'elevenlabs_script', 'durationSec', 'duration_sec', 'holdEndSec', 'sceneType', 'scene_type',
  'background', 'backgroundAssetRef', 'backgroundRef', '$ref', 'customScenePrompt',
  'canvasBaseColor', 'canvasGradient', 'backgroundShapes', 'layers', 'characters', 'props',
  'skyTop', 'skyBottom', 'horizonColor', 'groundColor', 'sunPosition', 'terrainStyle',
  'speaker', 'speakerCharacterId', 'isNarrator', 'characterAction', 'dialogueTurns', 'autoFocusSpeaker', 'lipSync', 'visemes', 'wordTimestamps',
  'emotion', 'audioMood', 'horses', 'crowd',
  'camera', 'cameraMove', 'camera_move', 'cameraAngle', 'cameraZoom', 'cameraKeyframes', 'focusTarget',
  'pitchDeg', 'rollDeg', 'orbitDeg', 'fromOrbitDeg', 'toOrbitDeg', 'targetX', 'orbitTargetX', 'targetY', 'orbitTargetY',
  'tiltDeg', 'depthOfField', 'motionBlur', 'lightDirection', 'lightDirectionDeg', 'renderMode', 'lights', 'splitScreen',
  'depthPreset', 'easing', 'parallaxSpeed', 'lighting', 'lightingMood', 'rimLightIntensity', 'shadowOpacity',
  'depthHaze', 'ambientEffect', 'particleEmitters', 'transition', 'sfx', 'sfxCue', 'sfxVolume',
  'hideHud', 'hideTitle', 'hideCaption', 'brandBadge', 'footerHandleConfig',
  'captionVariant', 'captionX', 'captionY', 'captionWidth',
  'captionAlign', 'captionBgColor', 'captionTextColor', 'captionHighlightColor',
  'captionBorderColor', 'captionBorderRadius', 'captionFontSize', 'captionStrokeColor',
  'captionStrokeWidth', 'textOutline', 'safeZoneOverride',
  'leftLabel', 'rightLabel', 'leftText', 'rightText', 'items', 'highlightCallout', 'houses', 'slices', 'accent_keyword',
  'cardStyle', 'accentColor', 'fontFamily', 'fontWeight', 'typography',
  'blueprint', 'customAnim', 'cast', 'useAiImage', 'visual', 'audio', 'notes',
  'directorSpec', 'imagePrompt', 'authoredDurationLocked', 'engineLayer', 'webgl3d', 'scene3d', 'layerOrder', 'depthMode',
  'start', 'end', 'wordTriggers',
]);

const KNOWN_SHAPE_KEYS = new Set([
  'id', 'parentId', 'groupId', 'kind', 'type', 'anchor', 'x', 'y', 'w', 'h', 'cx', 'cy', 'r', 'rx', 'ry', 'borderRadius', 'outerRadius', 'innerRadius',
  'spikes', 'starPoints', 'x1', 'y1', 'x2', 'y2',
  'd', 'points', 'closed', 'startAngle', 'endAngle', 'startDeg', 'endDeg', 'anticlockwise',
  'text', 'textColor', 'fontSize', 'fontFamily', 'fontWeight', 'align', 'maxWidth', 'src', 'fit', 'assetRef',
  'fill', 'fillGradient', 'gradient', 'stroke', 'strokeColor', 'strokeWidth', 'lineWidth', 'textOutline',
  'lineCap', 'lineJoin', 'dash', 'lineDash', 'opacity',
  'rotation', 'rotationDeg', 'scale', 'scaleX', 'scaleY', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY',
  'partRole', 'colorRole', 'color_role', 'pivotX', 'pivotY', 'motion', 'motionSpeed', 'motionAmp', 'parallaxSpeed',
  'surfaceDeform', 'deformAmp', 'deformSpeed', 'jitterAmp', 'clipMask', 'clipChildren', 'children', 'keyframes', 'clipToPrevious', 'fromId', 'toId', 'connectorStyle', 'zIndex',
  'coordMode', 'vectorAnim', 'label', 'blendMode', 'extrudeDepth',
  'drawStartT', 'drawEndT', 'arrowHead', 'atWord',
  'spriteSheet', 'horizonY', 'roadWidthBottom', 'roadWidthTop', 'lanes', 'speed', 'curve',
  'asphaltColor', 'stripeColor', 'shoulderColor', 'useGlobalTime', 'segments',
]);

function normalizeRefSlug(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^#\//, '')
    .replace(/^assetLibrary\//i, '')
    .replace(/^(backgrounds|characters|props|media|fonts)\//i, '')
    .trim();
}

function findFuzzyRefMatch(refKey: string, mapObj: Record<string, unknown> | undefined): string | null {
  if (!refKey || !mapObj) return null;
  if (Object.prototype.hasOwnProperty.call(mapObj, refKey)) return refKey;
  const lower = refKey.toLowerCase().replace(/[^a-z0-9]/g, '');
  const keys = Object.keys(mapObj);
  for (const k of keys) {
    if (k.toLowerCase().replace(/[^a-z0-9]/g, '') === lower) return k;
  }
  // Safe unambiguous turnaround suffix fallback (e.g. missing "hero_360" -> sole "*_360" character entry)
  if (/_360$/i.test(refKey)) {
    const turnCandidates = keys.filter((k) => /_360$/i.test(k));
    if (turnCandidates.length === 1) return turnCandidates[0];
  }
  return null;
}

function tryParseJsonLenient(raw: string): {
  parsed: Record<string, unknown> | null;
  syntaxError?: string;
  repairedSyntax: boolean;
  wasTruncated: boolean;
  repairs: string[];
} {
  const repaired = repairAndParseBlueprintJson(raw);
  if (repaired.ok) {
    return {
      parsed: repaired.parsed,
      repairedSyntax: repaired.repairedSyntax,
      wasTruncated: repaired.wasTruncated,
      repairs: repaired.repairs,
    };
  }
  return {
    parsed: null,
    syntaxError: repaired.error,
    repairedSyntax: false,
    wasTruncated: false,
    repairs: [],
  };
}

function sanitizeAndValidateShape(
  rawShape: unknown,
  pathPrefix: string,
  errors: BlueprintDiagnosticItem[],
  warnings: BlueprintDiagnosticItem[],
  autoFixes: BlueprintDiagnosticItem[],
  mediaMap?: Record<string, unknown>,
  depth = 0,
): Record<string, unknown> | null {
  if (!rawShape || typeof rawShape !== 'object' || Array.isArray(rawShape)) {
    errors.push({
      severity: 'error',
      path: pathPrefix,
      code: 'INVALID_SHAPE_OBJECT',
      message: 'Shape entry must be a JSON object.',
    });
    return null;
  }

  const shape: Record<string, unknown> = { ...(rawShape as Record<string, unknown>) };

  // Common AI alias repairs (transparent — always logged in autoFixes)
  if (!shape.kind && typeof shape.type === 'string') {
    shape.kind = shape.type;
    delete shape.type;
    autoFixes.push({
      severity: 'autofix',
      path: `${pathPrefix}.kind`,
      code: 'ALIAS_TYPE_TO_KIND',
      message: `Converted shape.type "${String(shape.kind)}" → shape.kind.`,
    });
  }
  if (!shape.fill && typeof shape.color === 'string') {
    shape.fill = shape.color;
    delete shape.color;
    autoFixes.push({
      severity: 'autofix',
      path: `${pathPrefix}.fill`,
      code: 'ALIAS_COLOR_TO_FILL',
      message: 'Converted shape.color → shape.fill.',
    });
  }
  const rawKindHint =
    typeof shape.kind === 'string'
      ? shape.kind.trim().toLowerCase()
      : typeof shape.type === 'string'
        ? shape.type.trim().toLowerCase()
        : '';
  // Preserve explicit `strokeColor` on `text` and `badge` shapes (used for crisp text outline over busy backgrounds)
  if (!shape.stroke && typeof shape.strokeColor === 'string' && rawKindHint !== 'text' && rawKindHint !== 'badge') {
    shape.stroke = shape.strokeColor;
    delete shape.strokeColor;
    autoFixes.push({
      severity: 'autofix',
      path: `${pathPrefix}.stroke`,
      code: 'ALIAS_STROKECOLOR_TO_STROKE',
      message: 'Converted shape.strokeColor → shape.stroke.',
    });
  }
  if (shape.strokeWidth === undefined && typeof shape.lineWidth === 'number') {
    shape.strokeWidth = shape.lineWidth;
    delete shape.lineWidth;
    autoFixes.push({
      severity: 'autofix',
      path: `${pathPrefix}.strokeWidth`,
      code: 'ALIAS_LINEWIDTH',
      message: 'Converted shape.lineWidth → shape.strokeWidth.',
    });
  }

  if (shape.fill && typeof shape.fill === 'object' && !Array.isArray(shape.fill)) {
    const fillObj = shape.fill as Record<string, unknown>;
    const looksLikeGradientObj =
      Array.isArray(fillObj.stops) ||
      Array.isArray(fillObj.colors) ||
      (typeof fillObj.from === 'string' && typeof fillObj.to === 'string') ||
      (typeof fillObj.startColor === 'string' && typeof fillObj.endColor === 'string');
    if (looksLikeGradientObj && !shape.fillGradient) {
      shape.fillGradient = fillObj;
      delete shape.fill;
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.fill`,
        code: 'FILL_GRADIENT_OBJECT_PROMOTED',
        message: 'Promoted object-valued shape.fill gradient → shape.fillGradient.',
      });
    } else if (!looksLikeGradientObj) {
      shape.fill = '#94A3B8';
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.fill`,
        code: 'FILL_INVALID_COERCED',
        message: 'Replaced invalid non-gradient object shape.fill with safe fallback "#94A3B8" to keep shape visible.',
      });
    }
  } else if (typeof shape.fill === 'number' && Number.isFinite(shape.fill)) {
    const intVal = Math.trunc(shape.fill);
    const coercedHex =
      intVal >= 0 && intVal <= 0xffffff
        ? `#${intVal.toString(16).padStart(6, '0').toUpperCase()}`
        : '#94A3B8';
    shape.fill = coercedHex;
    autoFixes.push({
      severity: 'autofix',
      path: `${pathPrefix}.fill`,
      code: 'FILL_NUMERIC_COERCED',
      message: `Converted numeric shape.fill (${intVal}) → "${coercedHex}" without dropping shape.`,
    });
  } else if (typeof shape.fill === 'boolean') {
    shape.fill = shape.fill ? '#94A3B8' : 'none';
    autoFixes.push({
      severity: 'autofix',
      path: `${pathPrefix}.fill`,
      code: 'FILL_INVALID_COERCED',
      message: `Converted boolean shape.fill → "${shape.fill}".`,
    });
  } else if (
    typeof shape.fill === 'string' &&
    /^(linear|radial)-gradient\(/i.test(shape.fill.trim()) &&
    !shape.fillGradient
  ) {
    shape.fillGradient = shape.fill.trim();
    delete shape.fill;
    autoFixes.push({
      severity: 'autofix',
      path: `${pathPrefix}.fill`,
      code: 'FILL_CSS_GRADIENT_PROMOTED',
      message: 'Promoted CSS gradient string on shape.fill → shape.fillGradient.',
    });
  }

  const kind = typeof shape.kind === 'string' ? shape.kind.trim().toLowerCase() : '';
  if (!kind) {
    errors.push({
      severity: 'error',
      path: `${pathPrefix}.kind`,
      code: 'MISSING_SHAPE_KIND',
      message: 'Shape is missing required "kind" (rect|circle|ellipse|polygon|path|arc|line|text|image|connector).',
    });
    return shape;
  }
  shape.kind = kind;

  if ((kind === 'line' || kind === 'arrow' || kind === 'connector') && shape.x === undefined && typeof shape.x1 === 'number') {
    shape.x = shape.x1;
  }
  if ((kind === 'line' || kind === 'arrow' || kind === 'connector') && shape.y === undefined && typeof shape.y1 === 'number') {
    shape.y = shape.y1;
  }

  // Star geometry normalization (preserve outerRadius/innerRadius and numeric points -> spikes)
  if (kind === 'star') {
    if (typeof shape.cx === 'number' && shape.x === undefined) shape.x = shape.cx;
    if (typeof shape.cy === 'number' && shape.y === undefined) shape.y = shape.cy;
    if (typeof shape.outerRadius === 'number' && Number.isFinite(shape.outerRadius) && shape.outerRadius > 0 && shape.r === undefined) {
      shape.r = shape.outerRadius;
    }
    if (typeof shape.points === 'number' && Number.isFinite(shape.points) && shape.spikes === undefined) {
      shape.spikes = Math.max(3, Math.min(24, Math.round(shape.points)));
      delete shape.points;
    }
  }

  // Ellipse rx/ry ↔ w/h normalization (keep both synced for full engine compatibility)
  if (kind === 'ellipse') {
    const hasRx = typeof shape.rx === 'number' && Number.isFinite(shape.rx);
    const hasRy = typeof shape.ry === 'number' && Number.isFinite(shape.ry);
    if (hasRx && shape.w === undefined) {
      shape.w = Number(((shape.rx as number) * 2).toFixed(3));
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.rx`,
        code: 'ELLIPSE_RX_SYNCED',
        message: `Synced ellipse rx=${shape.rx} → w=${shape.w}.`,
      });
    }
    if (hasRy && shape.h === undefined) {
      shape.h = Number(((shape.ry as number) * 2).toFixed(3));
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.ry`,
        code: 'ELLIPSE_RY_SYNCED',
        message: `Synced ellipse ry=${shape.ry} → h=${shape.h}.`,
      });
    }
    if (typeof shape.cx === 'number' && shape.x === undefined) {
      shape.x = shape.cx;
    }
    if (typeof shape.cy === 'number' && shape.y === undefined) {
      shape.y = shape.cy;
    }
  }

  // Circle cx/cy ↔ x/y alignment
  if (kind === 'circle') {
    if (typeof shape.cx === 'number' && shape.x === undefined) shape.x = shape.cx;
    if (typeof shape.cy === 'number' && shape.y === undefined) shape.y = shape.cy;
    if (typeof shape.r === 'number' && shape.r <= 0) {
      shape.r = Math.abs(shape.r) || 4;
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.r`,
        code: 'CIRCLE_RADIUS_FIXED',
        message: 'Corrected non-positive circle radius to positive value.',
      });
    }
  }

  // Arc / wedge center cx/cy ↔ x/y alignment + degree normalization
  if (kind === 'arc' || kind === 'wedge') {
    if (typeof shape.cx === 'number' && Number.isFinite(shape.cx) && shape.x === undefined) shape.x = shape.cx;
    if (typeof shape.cy === 'number' && Number.isFinite(shape.cy) && shape.y === undefined) shape.y = shape.cy;
    if (typeof shape.x === 'number' && Number.isFinite(shape.x) && shape.cx === undefined) shape.cx = shape.x;
    if (typeof shape.y === 'number' && Number.isFinite(shape.y) && shape.cy === undefined) shape.cy = shape.y;
    if (shape.startDeg === undefined && typeof shape.startAngle === 'number' && Number.isFinite(shape.startAngle)) {
      const raw = shape.startAngle;
      const deg = Math.abs(raw) > Math.PI * 2.05 ? raw : Number(((raw * 180) / Math.PI).toFixed(2));
      shape.startDeg = deg;
      if (Math.abs(raw) > 0 && Math.abs(raw) <= 6.29) {
        warnings.push({
          severity: 'warning',
          path: `${pathPrefix}.startAngle`,
          code: 'ARC_RADIANS_CONVERTED',
          message: `Converted legacy startAngle (${raw}) to startDeg (${deg}°). Prefer explicit startDeg/endDeg.`,
        });
      }
    }
    if (shape.endDeg === undefined && typeof shape.endAngle === 'number' && Number.isFinite(shape.endAngle)) {
      const raw = shape.endAngle;
      const deg = Math.abs(raw) > Math.PI * 2.05 ? raw : Number(((raw * 180) / Math.PI).toFixed(2));
      shape.endDeg = deg;
    }
  }

  // Polygon / polyline point format normalization ({x,y} -> [x,y]) + Max Stress Ceiling vertex check
  if ((kind === 'polygon' || kind === 'polyline') && Array.isArray(shape.points)) {
    let convertedObjPts = false;
    const rawPts = shape.points as unknown[];
    if (rawPts.length > BLUEPRINT_CONTRACT_BOUNDS.maxPolygonPoints) {
      warnings.push({
        severity: 'warning',
        path: `${pathPrefix}.points`,
        code: 'POLYGON_POINTS_CAPPED',
        message: `Polygon/polyline vertex count (${rawPts.length}) capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxPolygonPoints}.`,
      });
    }
    shape.points = rawPts
      .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxPolygonPoints)
      .map((pt) => {
        if (Array.isArray(pt) && pt.length >= 2 && typeof pt[0] === 'number' && typeof pt[1] === 'number') {
          return [pt[0], pt[1]];
        }
        if (pt && typeof pt === 'object' && !Array.isArray(pt)) {
          const rec = pt as Record<string, unknown>;
          if (typeof rec.x === 'number' && typeof rec.y === 'number') {
            convertedObjPts = true;
            return [rec.x, rec.y];
          }
        }
        return null;
      })
      .filter((pt): pt is [number, number] => pt !== null);
    if (convertedObjPts) {
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.points`,
        code: 'POLYGON_POINTS_NORMALIZED',
        message: 'Converted {x,y} point objects to [[x,y], ...] tuple arrays.',
      });
    }
  }

  // SVG path.d length check against Max Stress Ceiling
  if (kind === 'path' && typeof shape.d === 'string' && shape.d.length > BLUEPRINT_CONTRACT_BOUNDS.maxSvgPathChars) {
    warnings.push({
      severity: 'warning',
      path: `${pathPrefix}.d`,
      code: 'SVG_PATH_LENGTH_CAPPED',
      message: `SVG path.d length (${shape.d.length} chars) exceeded ${BLUEPRINT_CONTRACT_BOUNDS.maxSvgPathChars} chars and was capped.`,
    });
    shape.d = shape.d.slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxSvgPathChars);
  }

  // Image shape src / media $ref check
  if (kind === 'image') {
    const src = typeof shape.src === 'string' ? shape.src.trim() : '';
    if (!src) {
      errors.push({
        severity: 'error',
        path: `${pathPrefix}.src`,
        code: 'IMAGE_MISSING_SRC',
        message: 'Image shape requires a non-empty "src" (assetLibrary.media ref, inline SVG, or data URI).',
      });
    } else if (
      !src.startsWith('data:') &&
      !src.startsWith('https://') &&
      !src.startsWith('http://') &&
      !src.startsWith('blob:') &&
      !src.startsWith('/') &&
      !src.startsWith('./') &&
      !src.startsWith('../') &&
      !src.startsWith('<svg') &&
      mediaMap
    ) {
      const key = normalizeRefSlug(src);
      const matched = findFuzzyRefMatch(key, mediaMap);
      if (!matched) {
        errors.push({
          severity: 'error',
          path: `${pathPrefix}.src`,
          code: 'BROKEN_MEDIA_REF',
          message: `Media reference "${src}" was not found in assetLibrary.media.`,
        });
      } else if (matched !== key) {
        shape.src = `#/assetLibrary/media/${matched}`;
        autoFixes.push({
          severity: 'autofix',
          path: `${pathPrefix}.src`,
          code: 'MEDIA_REF_REPAIRED',
          message: `Repaired media reference "${src}" → "#/assetLibrary/media/${matched}".`,
        });
      }
    }
  }

  // Text shape Devanagari digit normalization
  if (typeof shape.text === 'string' && /[\u0966-\u096F]/.test(shape.text)) {
    const asciiText = toAsciiDigits(shape.text);
    if (asciiText !== shape.text) {
      shape.text = asciiText;
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.text`,
        code: 'DEVANAGARI_DIGITS_NORMALIZED',
        message: 'Normalized Devanagari digits (०–९ → 0–9) in shape text.',
      });
    }
  }

  // Opacity clamp
  if (typeof shape.opacity === 'number' && Number.isFinite(shape.opacity)) {
    const clamped = Math.max(0, Math.min(1, shape.opacity));
    if (Math.abs(clamped - shape.opacity) > 0.001) {
      shape.opacity = Number(clamped.toFixed(3));
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.opacity`,
        code: 'OPACITY_CLAMPED',
        message: `Clamped opacity into 0..1 (${shape.opacity}).`,
      });
    }
  }

  // Extrude depth clamp (0.2..2.5)
  if (typeof shape.extrudeDepth === 'number' && Number.isFinite(shape.extrudeDepth)) {
    const clampedDepth = Number(Math.max(0.2, Math.min(2.5, shape.extrudeDepth)).toFixed(3));
    if (Math.abs(clampedDepth - shape.extrudeDepth) > 0.001) {
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.extrudeDepth`,
        code: 'EXTRUDE_DEPTH_CLAMPED',
        message: `Clamped extrudeDepth ${shape.extrudeDepth} → ${clampedDepth} (0.2..2.5).`,
      });
      shape.extrudeDepth = clampedDepth;
    }
  }

  // Canonical partRole check (preserves wing, hair, decor, quadruped legs, and full anatomical roles)
  if (typeof shape.partRole === 'string') {
    const normalizedRole = shape.partRole.trim().toLowerCase();
    const VALID_VALIDATOR_PART_ROLES = new Set([
      'head', 'hair', 'eyebrows', 'eyes', 'mouth', 'snout', 'jaw', 'horns',
      'pelvis', 'mid_spine', 'chest', 'neck', 'body_mid', 'torso',
      'left_arm', 'right_arm', 'left_upper_arm', 'left_forearm', 'left_hand',
      'right_upper_arm', 'right_forearm', 'right_hand',
      'left_leg', 'right_leg', 'left_thigh', 'left_shin', 'left_foot',
      'right_thigh', 'right_shin', 'right_foot',
      'front_left_leg', 'front_right_leg', 'back_left_leg', 'back_right_leg',
      'cape', 'wing', 'wings', 'left_wing', 'right_wing', 'left_wing_tip', 'right_wing_tip',
      'tail', 'tail_tip', 'wheel', 'front_wheel', 'back_wheel', 'spokes', 'decor',
    ]);
    if (normalizedRole && normalizedRole !== shape.partRole && VALID_VALIDATOR_PART_ROLES.has(normalizedRole)) {
      shape.partRole = normalizedRole;
      autoFixes.push({
        severity: 'autofix',
        path: `${pathPrefix}.partRole`,
        code: 'PART_ROLE_NORMALIZED',
        message: `Normalized partRole to "${normalizedRole}".`,
      });
    } else if (normalizedRole && !VALID_VALIDATOR_PART_ROLES.has(normalizedRole)) {
      warnings.push({
        severity: 'warning',
        path: `${pathPrefix}.partRole`,
        code: 'UNKNOWN_PART_ROLE',
        message: `Unrecognized partRole "${shape.partRole}". Supported roles include head, hair, neck, torso, wing, decor, left_arm, right_arm, left_leg, right_leg, tail.`,
      });
    }
  }

  // Canonical per-shape blendMode normalization & validation
  if (shape.blendMode !== undefined) {
    const normalizedBlend = normalizeBlueprintBlendMode(shape.blendMode);
    if (normalizedBlend) {
      if (shape.blendMode !== normalizedBlend) {
        autoFixes.push({
          severity: 'autofix',
          path: `${pathPrefix}.blendMode`,
          code: 'SHAPE_BLEND_MODE_NORMALIZED',
          message: `Normalized blendMode "${String(shape.blendMode)}" → "${normalizedBlend}".`,
        });
        shape.blendMode = normalizedBlend;
      }
    } else if (typeof shape.blendMode !== 'string' || shape.blendMode.trim() !== '') {
      warnings.push({
        severity: 'warning',
        path: `${pathPrefix}.blendMode`,
        code: 'UNKNOWN_SHAPE_BLEND_MODE',
        message: `Unrecognized blendMode "${String(shape.blendMode)}" (falling back to source-over). Supported: ${VALID_BLUEPRINT_BLEND_MODES.join(', ')}.`,
      });
    }
  }

  // Normalize & validate clipToPrevious flag
  if (shape.clipToPrevious !== undefined) {
    if (typeof shape.clipToPrevious === 'string') {
      const normFlag = shape.clipToPrevious.trim().toLowerCase();
      if (normFlag === 'true' || normFlag === 'false') {
        shape.clipToPrevious = normFlag === 'true';
        autoFixes.push({
          severity: 'autofix',
          path: `${pathPrefix}.clipToPrevious`,
          code: 'CLIP_TO_PREVIOUS_NORMALIZED',
          message: `Normalized clipToPrevious to boolean ${String(shape.clipToPrevious)}.`,
        });
      } else if (normFlag !== '') {
        warnings.push({
          severity: 'warning',
          path: `${pathPrefix}.clipToPrevious`,
          code: 'INVALID_CLIP_TO_PREVIOUS_VALUE',
          message: `clipToPrevious must be a boolean; got "${shape.clipToPrevious}".`,
        });
      }
    } else if (typeof shape.clipToPrevious !== 'boolean') {
      warnings.push({
        severity: 'warning',
        path: `${pathPrefix}.clipToPrevious`,
        code: 'INVALID_CLIP_TO_PREVIOUS_VALUE',
        message: 'clipToPrevious must be a boolean; ignoring non-boolean value.',
      });
    }
  }

  // Validate nested clipChildren up to maxClipDepth & maxClipChildren
  if (Array.isArray(shape.clipChildren)) {
    if (depth >= BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth) {
      warnings.push({
        severity: 'warning',
        path: `${pathPrefix}.clipChildren`,
        code: 'CLIP_DEPTH_CAPPED',
        message: `Nested clipChildren exceeded max depth (${BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth}) and was flattened/omitted.`,
      });
      delete shape.clipChildren;
    } else {
      const rawChildren = shape.clipChildren as unknown[];
      if (rawChildren.length > BLUEPRINT_CONTRACT_BOUNDS.maxClipChildren) {
        warnings.push({
          severity: 'warning',
          path: `${pathPrefix}.clipChildren`,
          code: 'CLIP_CHILDREN_CAPPED',
          message: `clipChildren (${rawChildren.length}) capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxClipChildren}.`,
        });
      }
      const nextChildren = rawChildren
        .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxClipChildren)
        .map((c, ci) =>
          sanitizeAndValidateShape(c, `${pathPrefix}.clipChildren[${ci}]`, errors, warnings, autoFixes, mediaMap, depth + 1),
        )
        .filter(Boolean) as Array<Record<string, unknown>>;
      validateClipToPreviousSequence(nextChildren, `${pathPrefix}.clipChildren`, warnings);
      shape.clipChildren = nextChildren;
    }
  }

  // Validate nested group children up to maxClipDepth (4) & maxClipChildren
  if (Array.isArray(shape.children)) {
    if (depth >= BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth) {
      warnings.push({
        severity: 'warning',
        path: `${pathPrefix}.children`,
        code: 'GROUP_DEPTH_CAPPED',
        message: `Nested group children exceeded max depth (${BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth}) and was flattened/omitted.`,
      });
      delete shape.children;
    } else {
      const rawChildren = shape.children as unknown[];
      const nextChildren = rawChildren
        .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxClipChildren)
        .map((c, ci) =>
          sanitizeAndValidateShape(c, `${pathPrefix}.children[${ci}]`, errors, warnings, autoFixes, mediaMap, depth + 1),
        )
        .filter(Boolean) as Array<Record<string, unknown>>;
      shape.children = nextChildren;
    }
  }

  // Unknown key visibility (never silent)
  for (const key of Object.keys(shape)) {
    if (!KNOWN_SHAPE_KEYS.has(key)) {
      warnings.push({
        severity: 'warning',
        path: `${pathPrefix}.${key}`,
        code: 'UNKNOWN_SHAPE_KEY',
        message: `Unrecognized shape property "${key}" (kept untouched; check spelling).`,
      });
    }
  }

  return shape;
}

function validateClipToPreviousSequence(
  shapes: unknown[],
  pathPrefix: string,
  warnings: BlueprintDiagnosticItem[],
): void {
  if (!Array.isArray(shapes) || shapes.length === 0) return;
  const hasClipFlag = shapes.some(
    (s) => Boolean(s && typeof s === 'object' && (s as Record<string, unknown>).clipToPrevious === true),
  );
  if (!hasClipFlag) return;

  const ordered = shapes
    .map((item, idx) => ({
      item: item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : null,
      idx,
      zIndex:
        item &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        typeof (item as Record<string, unknown>).zIndex === 'number' &&
        Number.isFinite((item as Record<string, unknown>).zIndex)
          ? ((item as Record<string, unknown>).zIndex as number)
          : 0,
    }))
    .sort((a, b) => a.zIndex - b.zIndex || a.idx - b.idx);

  for (let i = 0; i < ordered.length; i++) {
    const cur = ordered[i];
    if (!cur.item || cur.item.clipToPrevious !== true) continue;
    const itemPath = `${pathPrefix}[${cur.idx}].clipToPrevious`;
    if (i === 0) {
      warnings.push({
        severity: 'warning',
        path: itemPath,
        code: 'CLIP_TO_PREVIOUS_NO_PREDECESSOR',
        message: 'clipToPrevious:true on the first shape in draw order has no preceding shape to clip to (rendering unclipped).',
      });
      continue;
    }
    const prev = ordered[i - 1].item;
    const prevKind = prev
      ? typeof prev.kind === 'string' && prev.kind.trim()
        ? prev.kind.trim().toLowerCase()
        : typeof prev.type === 'string' && prev.type.trim()
          ? prev.type.trim().toLowerCase()
          : typeof prev.d === 'string'
            ? 'path'
            : typeof prev.text === 'string'
              ? 'text'
              : ''
      : '';
    const hasValidPoly = prevKind !== 'polygon' || (Array.isArray(prev?.points) && prev.points.length >= 3);
    const hasValidPath = prevKind !== 'path' || (typeof prev?.d === 'string' && prev.d.trim().length > 0);
    if (!isClipToPreviousSupportedKind(prevKind) || !hasValidPoly || !hasValidPath) {
      warnings.push({
        severity: 'warning',
        path: itemPath,
        code: 'CLIP_TO_PREVIOUS_UNSUPPORTED_SOURCE',
        message: `Preceding shape kind "${prevKind || 'unknown'}" cannot act as a clipToPrevious mask (supported kinds: ${CLIP_TO_PREVIOUS_SUPPORTED_KINDS.join(', ')}); falling back unclipped.`,
      });
    }
  }
}

const CORE_STRUCTURAL_PART_ROLES = new Set<string>([
  'head',
  'hair',
  'eyebrows',
  'eyes',
  'mouth',
  'snout',
  'jaw',
  'horns',
  'neck',
  'torso',
  'chest',
  'mid_spine',
  'pelvis',
  'body_mid',
  'left_arm',
  'right_arm',
  'left_upper_arm',
  'left_forearm',
  'left_hand',
  'right_upper_arm',
  'right_forearm',
  'right_hand',
  'left_leg',
  'right_leg',
  'left_thigh',
  'left_shin',
  'left_foot',
  'right_thigh',
  'right_shin',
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
]);

/**
 * Caps an entity's customShapes array to `maxShapes` while guaranteeing that core structural
 * body/face `partRole` shapes (and modular image shapes) are never dropped ahead of decorative
 * or untagged detail shapes. Original author draw order is strictly preserved.
 */
export function capEntityShapesPreservingCoreRoles<T>(shapes: T[], maxShapes: number): T[] {
  if (!Array.isArray(shapes) || shapes.length <= maxShapes) return shapes;
  if (maxShapes <= 0) return [];

  const coreEntries: Array<{ idx: number; item: T }> = [];
  const detailEntries: Array<{ idx: number; item: T }> = [];

  for (let i = 0; i < shapes.length; i++) {
    const item = shapes[i];
    const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
    const rawRole = typeof rec?.partRole === 'string' ? rec.partRole.trim().toLowerCase() : '';
    const kind = typeof rec?.kind === 'string' ? rec.kind.trim().toLowerCase() : typeof rec?.type === 'string' ? rec.type.trim().toLowerCase() : '';
    if (CORE_STRUCTURAL_PART_ROLES.has(rawRole) || kind === 'image') {
      coreEntries.push({ idx: i, item });
    } else {
      detailEntries.push({ idx: i, item });
    }
  }

  let kept: Array<{ idx: number; item: T }>;
  if (coreEntries.length >= maxShapes) {
    // Even if core shapes alone exceed maxShapes, preserve every distinct core role first via round-robin sampling
    const byRole = new Map<string, Array<{ idx: number; item: T }>>();
    for (const entry of coreEntries) {
      const rec = entry.item as Record<string, unknown>;
      const roleKey = (typeof rec.partRole === 'string' ? rec.partRole.trim().toLowerCase() : '') || '__image__';
      const list = byRole.get(roleKey) || [];
      list.push(entry);
      byRole.set(roleKey, list);
    }
    const roleLists = Array.from(byRole.values());
    const selected: Array<{ idx: number; item: T }> = [];
    let cursor = 0;
    while (selected.length < maxShapes) {
      let addedAny = false;
      for (const list of roleLists) {
        if (cursor < list.length) {
          selected.push(list[cursor]);
          addedAny = true;
          if (selected.length >= maxShapes) break;
        }
      }
      if (!addedAny) break;
      cursor += 1;
    }
    kept = selected;
  } else {
    const remaining = maxShapes - coreEntries.length;
    if (detailEntries.length <= remaining) {
      kept = [...coreEntries, ...detailEntries];
    } else {
      // Uniformly stride detail shapes so silhouette + accents across the full body remain balanced
      const stride = detailEntries.length / remaining;
      const sampledDetails: Array<{ idx: number; item: T }> = [];
      for (let k = 0; k < remaining; k++) {
        const pick = Math.min(detailEntries.length - 1, Math.floor(k * stride));
        sampledDetails.push(detailEntries[pick]);
      }
      kept = [...coreEntries, ...sampledDetails];
    }
  }

  kept.sort((a, b) => a.idx - b.idx);
  return kept.map((e) => e.item);
}

function sanitizeAndValidateMultiViews(
  rawViews: unknown,
  pathPrefix: string,
  errors: BlueprintDiagnosticItem[],
  warnings: BlueprintDiagnosticItem[],
  autoFixes: BlueprintDiagnosticItem[],
  stats: BlueprintValidationStats,
  mediaMap?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!rawViews || typeof rawViews !== 'object' || Array.isArray(rawViews)) return undefined;
  const viewsRec = rawViews as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  const viewKeys: Array<'front' | 'side' | 'back'> = ['front', 'side', 'back'];
  for (const vk of viewKeys) {
    if (Array.isArray(viewsRec[vk])) {
      const rawList = viewsRec[vk] as unknown[];
      if (rawList.length > BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes) {
        warnings.push({
          severity: 'warning',
          path: `${pathPrefix}.${vk}`,
          code: 'ENTITY_SHAPE_BUDGET_CAPPED',
          message: `Multi-view "${vk}" shapes (${rawList.length}) capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes}.`,
        });
      }
      const nextList = capEntityShapesPreservingCoreRoles(rawList, BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes)
        .map((s, si) =>
          sanitizeAndValidateShape(s, `${pathPrefix}.${vk}[${si}]`, errors, warnings, autoFixes, mediaMap),
        )
        .filter(Boolean);
      validateClipToPreviousSequence(nextList, `${pathPrefix}.${vk}`, warnings);
      if (nextList.length > 0) {
        cleaned[vk] = nextList;
        stats.customShapeCount += nextList.length;
      }
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function sanitizeAndValidatePartKeyframes(
  rawKeyframes: unknown,
  pathPrefix: string,
  warnings: BlueprintDiagnosticItem[],
): unknown[] | undefined {
  if (!Array.isArray(rawKeyframes) || rawKeyframes.length === 0) return undefined;
  if (rawKeyframes.length > BLUEPRINT_CONTRACT_BOUNDS.maxPartKeyframes) {
    warnings.push({
      severity: 'warning',
      path: pathPrefix,
      code: 'PART_KEYFRAMES_CAPPED',
      message: `partKeyframes (${rawKeyframes.length}) capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxPartKeyframes}.`,
    });
  }
  const out = rawKeyframes
    .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxPartKeyframes)
    .map((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
      const rec = { ...(entry as Record<string, unknown>) };
      const rawT = typeof rec.t === 'number' && Number.isFinite(rec.t) ? rec.t : 0;
      rec.t = Math.max(0, Math.min(1, rawT > 1 && rawT <= 100 ? rawT / 100 : rawT));
      if (typeof rec.partRole === 'string') {
        rec.partRole = rec.partRole.trim().toLowerCase();
      }
      return typeof rec.partRole === 'string' && rec.partRole.length > 0 ? rec : null;
    })
    .filter(Boolean);
  return out.length > 0 ? out : undefined;
}

function countShapeListBudget(shapes: unknown, depth = 0): { totalShapes: number; shadowBlurShapes: number } {
  if (!Array.isArray(shapes) || depth > BLUEPRINT_CONTRACT_BOUNDS.maxClipDepth) {
    return { totalShapes: 0, shadowBlurShapes: 0 };
  }
  let totalShapes = 0;
  let shadowBlurShapes = 0;
  for (const item of shapes) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    totalShapes += 1;
    if (typeof rec.shadowBlur === 'number' && Number.isFinite(rec.shadowBlur) && rec.shadowBlur > 0) {
      shadowBlurShapes += 1;
    }
    if (Array.isArray(rec.clipChildren)) {
      const childCounts = countShapeListBudget(rec.clipChildren, depth + 1);
      totalShapes += childCounts.totalShapes;
      shadowBlurShapes += childCounts.shadowBlurShapes;
    }
  }
  return { totalShapes, shadowBlurShapes };
}

/**
 * Validates and deterministically auto-fixes an OmniFlow Master Blueprint JSON
 * (string or parsed object) with transparent Errors, Warnings, and Auto-Fixes.
 */
export interface BlueprintLinterContext {
  voiceMode?: string;
  brandLanguage?: string;
}

export function validateAndAutoFixBlueprint(
  rawInput: string | object,
  options?: {
    refreshContract?: boolean;
    stripLegacyBloatHeaders?: boolean;
    linterContext?: BlueprintLinterContext;
    nonDestructiveClamp?: boolean;
    hasLockedExternalAudio?: boolean;
  },
): BlueprintValidationReport {
  const errors: BlueprintDiagnosticItem[] = [];
  const warnings: BlueprintDiagnosticItem[] = [];
  const autoFixes: BlueprintDiagnosticItem[] = [];

  const stats: BlueprintValidationStats = {
    shotCount: 0,
    totalDurationSec: 0,
    detectedAspectRatio: 'auto',
    characterCount: 0,
    propCount: 0,
    customShapeCount: 0,
    backgroundShapeCount: 0,
    maxShotActiveShapes: 0,
    maxShotShadowBlurShapes: 0,
    assetLibraryEntries: 0,
    inlineMediaBytes: 0,
    estimatedJsonKB: 0,
  };
  const webgl3dStats = createEmptyWebgl3dHealthStats();

  let root: Record<string, unknown> | null = null;
  let preflight: BlueprintPreflightReport | undefined;
  let sourceMap: JsonSourceMap | null = null;
  if (typeof rawInput === 'string') {
    sourceMap = buildJsonSourceMap(rawInput);
    const res = tryParseJsonLenient(rawInput);
    if (!res.parsed) {
      preflight = runBlueprintImportPreflight(rawInput);
      return {
        ok: false,
        syntaxError: res.syntaxError || 'Invalid JSON syntax.',
        errors: [
          {
            severity: 'error',
            path: '$',
            code: 'JSON_SYNTAX_ERROR',
            message: res.syntaxError || 'Invalid JSON syntax.',
          },
        ],
        warnings,
        autoFixes,
        stats,
        preflight,
        qualityScore: preflight.qualityScore,
        fixedObject: null,
        fixedJsonText: rawInput,
      };
    }
    preflight = runBlueprintImportPreflight(res.parsed as object);
    root = normalizeBlueprint(res.parsed, { skipNegativeYPolygonStrip: true }) as Record<string, unknown>;
    if (res.repairedSyntax) {
      autoFixes.push({
        severity: 'autofix',
        path: '$',
        code: res.wasTruncated ? 'JSON_TRUNCATION_REPAIRED' : 'JSON_SYNTAX_CLEANED',
        message:
          res.repairs.length > 0
            ? res.repairs.join(' ')
            : 'Cleaned markdown fences, smart quotes, or trailing commas to recover valid JSON.',
      });
    }
  } else if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    preflight = runBlueprintImportPreflight(rawInput);
    root = normalizeBlueprint(rawInput, { skipNegativeYPolygonStrip: true }) as Record<string, unknown>;
  } else {
    return {
      ok: false,
      syntaxError: 'Blueprint input must be a JSON string or object.',
      errors: [
        {
          severity: 'error',
          path: '$',
          code: 'INVALID_ROOT',
          message: 'Blueprint root must be an object.',
        },
      ],
      warnings,
      autoFixes,
      stats,
      fixedObject: null,
      fixedJsonText: '',
    };
  }

  // 1. Check unknown root keys
  for (const key of Object.keys(root)) {
    if (!KNOWN_ROOT_KEYS.has(key)) {
      warnings.push({
        severity: 'warning',
        path: `$.${key}`,
        code: 'UNKNOWN_ROOT_KEY',
        message: `Unrecognized top-level key "${key}" (preserved; verify spelling).`,
      });
    }
  }

  // 2. Refresh compact `_aiBuilderContract` and optionally prune legacy ~50 KB bloat headers
  const hadLegacyInstructions = Boolean(root._aiBuilderInstructions);
  const hadLegacyStrictContract = Boolean(root._aiStrictContract);
  if (options?.stripLegacyBloatHeaders && (hadLegacyInstructions || hadLegacyStrictContract)) {
    delete root._aiBuilderInstructions;
    delete root._aiStrictContract;
    autoFixes.push({
      severity: 'autofix',
      path: '$._aiBuilderContract',
      code: 'REPLACED_LEGACY_HEADER_BLOAT',
      message: 'Replaced legacy bloated header blocks with compact ~5 KB _aiBuilderContract.',
    });
  }
  if (options?.refreshContract) {
    root = {
      _aiBuilderContract: createCompactAiBuilderContract(),
      ...root,
    };
  }

  // 3. Schema version normalization & mismatch warning (supports v4, v5, and 4.4 seamlessly)
  if (
    root.schemaVersion !== 'omniflow-master-blueprint-v5' &&
    root.schemaVersion !== 'omniflow-master-blueprint-v4' &&
    root.schemaVersion !== '4.4'
  ) {
    const prevVer = String(root.schemaVersion ?? 'missing');
    if (prevVer !== 'omniflow-style-animation-v3') {
      if (root.schemaVersion !== undefined) {
        warnings.push({
          severity: 'warning',
          path: '$.schemaVersion',
          code: 'SCHEMA_VERSION_MISMATCH',
          message: `Schema version "${prevVer}" does not match "omniflow-master-blueprint-v5" — auto-upgraded for compatibility; verify authored fields.`,
        });
      }
      root.schemaVersion = 'omniflow-master-blueprint-v5';
      autoFixes.push({
        severity: 'autofix',
        path: '$.schemaVersion',
        code: 'SCHEMA_VERSION_NORMALIZED',
        message: `Normalized schemaVersion "${prevVer}" → "omniflow-master-blueprint-v5".`,
      });
    }
  }

  // 3a. Root renderMode validation ('2d' | 'volumetric_25d')
  if (root.renderMode !== undefined && root.renderMode !== '2d' && root.renderMode !== 'volumetric_25d') {
    warnings.push({
      severity: 'warning',
      path: '$.renderMode',
      code: 'INVALID_RENDER_MODE',
      message: `Unrecognized renderMode "${String(root.renderMode)}" — defaulting to "2d".`,
    });
    root.renderMode = '2d';
  }

  // Normalize Devanagari digits (०–९ -> 0–9) on top-level visible strings & badges
  for (const rKey of ['title', 'caption', 'narration', 'elevenlabs_script', 'brandName', 'footerHandle', 'websiteCta'] as const) {
    normalizeDevanagariField(root, rKey, `$.${rKey}`, autoFixes);
  }
  if (root.brand && typeof root.brand === 'object' && !Array.isArray(root.brand)) {
    const brandObj = root.brand as Record<string, unknown>;
    for (const bKey of ['name', 'cta', 'footerHandle', 'footerUrl'] as const) {
      normalizeDevanagariField(brandObj, bKey, `$.brand.${bKey}`, autoFixes);
    }
  }

  // 3b. Detect declared aspect ratio (`9:16` | `16:9` | `1:1` | `4:5` | `auto`)
  {
    const rawFormat =
      root.format && typeof root.format === 'object' && !Array.isArray(root.format)
        ? (root.format as Record<string, unknown>)
        : undefined;
    const rawContent =
      root.content && typeof root.content === 'object' && !Array.isArray(root.content)
        ? (root.content as Record<string, unknown>)
        : undefined;
    const rawRatioStr = String(
      rawFormat?.aspectRatio ?? rawContent?.aspectRatio ?? root.aspectRatio ?? '',
    ).trim();
    if (rawRatioStr === '9:16' || rawRatioStr === '16:9' || rawRatioStr === '1:1' || rawRatioStr === '4:5') {
      stats.detectedAspectRatio = rawRatioStr;
    } else if (
      rawFormat &&
      typeof rawFormat.width === 'number' &&
      typeof rawFormat.height === 'number' &&
      rawFormat.width > 0 &&
      rawFormat.height > 0
    ) {
      const ratioVal = rawFormat.width / rawFormat.height;
      if (ratioVal > 1.15) {
        stats.detectedAspectRatio = '16:9';
      } else if (ratioVal < 0.72) {
        stats.detectedAspectRatio = '9:16';
      } else if (ratioVal < 0.9) {
        stats.detectedAspectRatio = '4:5';
      } else {
        stats.detectedAspectRatio = '1:1';
      }
    }
  }

  // 4. Inspect `assetLibrary` (backgrounds, characters, props, media, fonts)
  const assetLib =
    root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
      ? (root.assetLibrary as Record<string, unknown>)
      : undefined;
  const vaultMergedLib = isCustomAssetVaultEnabled()
    ? mergeVaultIntoAssetLibrary(assetLib as BlueprintAssetLibrary | undefined)
    : undefined;
  const bgMap =
    (vaultMergedLib?.backgrounds as Record<string, unknown> | undefined) ??
    (assetLib?.backgrounds && typeof assetLib.backgrounds === 'object' && !Array.isArray(assetLib.backgrounds)
      ? (assetLib.backgrounds as Record<string, unknown>)
      : undefined);
  const charMap =
    (vaultMergedLib?.characters as Record<string, unknown> | undefined) ??
    (assetLib?.characters && typeof assetLib.characters === 'object' && !Array.isArray(assetLib.characters)
      ? (assetLib.characters as Record<string, unknown>)
      : undefined);
  const propMap =
    (vaultMergedLib?.props as Record<string, unknown> | undefined) ??
    (assetLib?.props && typeof assetLib.props === 'object' && !Array.isArray(assetLib.props)
      ? (assetLib.props as Record<string, unknown>)
      : undefined);
  const mediaMap =
    (vaultMergedLib?.media as Record<string, unknown> | undefined) ??
    (assetLib?.media && typeof assetLib.media === 'object' && !Array.isArray(assetLib.media)
      ? (assetLib.media as Record<string, unknown>)
      : undefined);
  const fontsMap =
    assetLib?.fonts && typeof assetLib.fonts === 'object' && !Array.isArray(assetLib.fonts)
      ? (assetLib.fonts as Record<string, unknown>)
      : undefined;

  if (bgMap) stats.assetLibraryEntries += Object.keys(bgMap).length;
  if (charMap) stats.assetLibraryEntries += Object.keys(charMap).length;
  if (propMap) stats.assetLibraryEntries += Object.keys(propMap).length;
  if (fontsMap) stats.assetLibraryEntries += Object.keys(fontsMap).length;
  if (mediaMap) {
    const mediaEntries = Object.entries(mediaMap);
    stats.assetLibraryEntries += mediaEntries.length;
    if (mediaEntries.length > BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryMedia) {
      warnings.push({
        severity: 'warning',
        path: '$.assetLibrary.media',
        code: 'ASSET_LIBRARY_MEDIA_COUNT_HIGH',
        message: `assetLibrary.media has ${mediaEntries.length} entries (recommended ≤ ${BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryMedia} for smooth mobile RAM; rolling preload keeps export safe, no entries were removed).`,
      });
    }
    for (const [mKey, mVal] of mediaEntries) {
      const strVal =
        typeof mVal === 'string'
          ? mVal
          : mVal && typeof mVal === 'object' && typeof (mVal as Record<string, unknown>).dataUri === 'string'
            ? String((mVal as Record<string, unknown>).dataUri)
            : mVal && typeof mVal === 'object' && typeof (mVal as Record<string, unknown>).svg === 'string'
              ? String((mVal as Record<string, unknown>).svg)
              : '';
      const bytes = strVal.length;
      stats.inlineMediaBytes += bytes;
      if (bytes > BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes) {
        warnings.push({
          severity: 'warning',
          path: `$.assetLibrary.media.${mKey}`,
          code: 'INLINE_MEDIA_TOO_LARGE',
          message: `Inline media "${mKey}" is ${Math.round(bytes / 1024)} KB (recommended ≤ ${Math.round(BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes / 1024)} KB for smooth mobile browser RAM).`,
        });
      }
    }
  }

  // Validate assetLibrary shapes
  if (charMap) {
    for (const [ck, cv] of Object.entries(charMap)) {
      if (cv && typeof cv === 'object') {
        const rec = cv as Record<string, unknown>;
        if (typeof rec.voiceProfile === 'string' && rec.voiceProfile.trim()) {
          const normVp = normalizeVoiceProfileAlias(rec.voiceProfile);
          if (normVp && normVp !== rec.voiceProfile) {
            autoFixes.push({
              severity: 'autofix',
              path: `$.assetLibrary.characters.${ck}.voiceProfile`,
              code: 'VOICE_PROFILE_NORMALIZED',
              message: `Asset character "${ck}": normalized voiceProfile "${rec.voiceProfile}" → "${normVp}".`,
            });
            rec.voiceProfile = normVp;
          }
        }
        if (Array.isArray(rec.customShapes)) {
          rec.customShapes = capEntityShapesPreservingCoreRoles(
            rec.customShapes as unknown[],
            BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes,
          )
            .map((s, si) =>
              sanitizeAndValidateShape(s, `$.assetLibrary.characters.${ck}.customShapes[${si}]`, errors, warnings, autoFixes, mediaMap),
            )
            .filter(Boolean);
          validateClipToPreviousSequence(rec.customShapes as unknown[], `$.assetLibrary.characters.${ck}.customShapes`, warnings);
          stats.customShapeCount += (rec.customShapes as unknown[]).length;
        }
        // Guard against accidentally copied foreign `views` (e.g. a vehicle/chariot view block pasted onto a detailed humanoid character)
        if (rec.views && typeof rec.views === 'object' && !Array.isArray(rec.views) && Array.isArray(rec.customShapes)) {
          const baseShapes = rec.customShapes as Array<Record<string, unknown>>;
          const baseHasHumanoidRoles = baseShapes.some(
            (s) => s && (s.partRole === 'head' || s.partRole === 'left_arm' || s.partRole === 'right_arm'),
          );
          const viewsObj = rec.views as Record<string, unknown>;
          const viewLists = Object.values(viewsObj).filter((v): v is Array<Record<string, unknown>> => Array.isArray(v));
          const viewHasAnyHeadOrLimb = viewLists.some((vl) =>
            vl.some((s) => s && (s.partRole === 'head' || s.partRole === 'left_arm' || s.partRole === 'right_arm')),
          );
          if (baseHasHumanoidRoles && baseShapes.length >= 10 && viewLists.length > 0 && !viewHasAnyHeadOrLimb) {
            delete rec.views;
            autoFixes.push({
              severity: 'autofix',
              path: `$.assetLibrary.characters.${ck}.views`,
              code: 'MISMATCHED_CHARACTER_VIEWS_REMOVED',
              message: `Removed mismatched views block on "${ck}" (missing head/limb roles present in its ${baseShapes.length}-shape customShapes rig).`,
            });
          }
        }
        if (rec.views && typeof rec.views === 'object' && !Array.isArray(rec.views)) {
          const validViews = sanitizeAndValidateMultiViews(
            rec.views,
            `$.assetLibrary.characters.${ck}.views`,
            errors,
            warnings,
            autoFixes,
            stats,
            mediaMap,
          );
          if (validViews) rec.views = validViews;
        }
        if (Array.isArray(rec.partKeyframes)) {
          const validKfs = sanitizeAndValidatePartKeyframes(
            rec.partKeyframes,
            `$.assetLibrary.characters.${ck}.partKeyframes`,
            warnings,
          );
          if (validKfs) rec.partKeyframes = validKfs;
        }
      }
    }
  }
  if (propMap) {
    for (const [pk, pv] of Object.entries(propMap)) {
      if (pv && typeof pv === 'object') {
        const rec = pv as Record<string, unknown>;
        if (Array.isArray(rec.customShapes)) {
          rec.customShapes = capEntityShapesPreservingCoreRoles(
            rec.customShapes as unknown[],
            BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes,
          )
            .map((s, si) =>
              sanitizeAndValidateShape(s, `$.assetLibrary.props.${pk}.customShapes[${si}]`, errors, warnings, autoFixes, mediaMap),
            )
            .filter(Boolean);
          validateClipToPreviousSequence(rec.customShapes as unknown[], `$.assetLibrary.props.${pk}.customShapes`, warnings);
          stats.customShapeCount += (rec.customShapes as unknown[]).length;
        }
        if (rec.views && typeof rec.views === 'object' && !Array.isArray(rec.views)) {
          const validViews = sanitizeAndValidateMultiViews(
            rec.views,
            `$.assetLibrary.props.${pk}.views`,
            errors,
            warnings,
            autoFixes,
            stats,
            mediaMap,
          );
          if (validViews) rec.views = validViews;
        }
        if (Array.isArray(rec.partKeyframes)) {
          const validKfs = sanitizeAndValidatePartKeyframes(
            rec.partKeyframes,
            `$.assetLibrary.props.${pk}.partKeyframes`,
            warnings,
          );
          if (validKfs) rec.partKeyframes = validKfs;
        }
      }
    }
  }
  if (bgMap) {
    for (const [bk, bv] of Object.entries(bgMap)) {
      if (!bv || typeof bv !== 'object' || Array.isArray(bv)) continue;
      const rec = bv as Record<string, unknown>;
      if (Array.isArray(rec.backgroundShapes)) {
        rec.backgroundShapes = (rec.backgroundShapes as unknown[])
          .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes)
          .map((s, si) =>
            sanitizeAndValidateShape(s, `$.assetLibrary.backgrounds.${bk}.backgroundShapes[${si}]`, errors, warnings, autoFixes, mediaMap),
          )
          .filter(Boolean);
        validateClipToPreviousSequence(rec.backgroundShapes as unknown[], `$.assetLibrary.backgrounds.${bk}.backgroundShapes`, warnings);
        // Non-destructively clamp (when opted in) or strip out-of-bounds negative-Y polygon/polyline shapes from stage backgrounds
        if (options?.nonDestructiveClamp) {
          const clampRes = clampOutOfBoundsNegativeYPolygons(rec.backgroundShapes as unknown[]);
          if (clampRes.clampedCount > 0) {
            rec.backgroundShapes = clampRes.shapes;
            autoFixes.push({
              severity: 'autofix',
              path: `$.assetLibrary.backgrounds.${bk}.backgroundShapes`,
              code: 'BG_POLYGON_NEGATIVE_Y_CLAMPED',
              message: `Background "${bk}": clamped ${clampRes.clampedCount} negative-Y polygon(s) to y>=0 without deleting shapes.`,
            });
          }
        } else {
          const stripRes = stripOutOfBoundsNegativeYPolygons(rec.backgroundShapes as unknown[]);
          if (stripRes.strippedCount > 0) {
            rec.backgroundShapes = stripRes.shapes;
            autoFixes.push({
              severity: 'autofix',
              path: `$.assetLibrary.backgrounds.${bk}.backgroundShapes`,
              code: 'BG_POLYGON_NEGATIVE_Y_STRIPPED',
              message: `Background "${bk}": stripped ${stripRes.strippedCount} out-of-bounds negative-Y polygon(s).`,
            });
          }
        }
        stats.backgroundShapeCount += (rec.backgroundShapes as unknown[]).length;
      }
      if (Array.isArray(rec.layers)) {
        rec.layers = (rec.layers as unknown[]).slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxLayersPerShot).map((rawLy, lIdx) => {
          if (!rawLy || typeof rawLy !== 'object' || Array.isArray(rawLy)) return rawLy;
          const layer = rawLy as Record<string, unknown>;
          if (Array.isArray(layer.shapes)) {
            layer.shapes = (layer.shapes as unknown[])
              .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxLayerShapes)
              .map((s, si) =>
                sanitizeAndValidateShape(
                  s,
                  `$.assetLibrary.backgrounds.${bk}.layers[${lIdx}].shapes[${si}]`,
                  errors,
                  warnings,
                  autoFixes,
                  mediaMap,
                ),
              )
              .filter(Boolean);
            validateClipToPreviousSequence(
              layer.shapes as unknown[],
              `$.assetLibrary.backgrounds.${bk}.layers[${lIdx}].shapes`,
              warnings,
            );
            if (options?.nonDestructiveClamp) {
              const clampRes = clampOutOfBoundsNegativeYPolygons(layer.shapes as unknown[]);
              if (clampRes.clampedCount > 0) {
                layer.shapes = clampRes.shapes;
                autoFixes.push({
                  severity: 'autofix',
                  path: `$.assetLibrary.backgrounds.${bk}.layers[${lIdx}].shapes`,
                  code: 'BG_POLYGON_NEGATIVE_Y_CLAMPED',
                  message: `Background "${bk}" layer #${lIdx + 1}: clamped ${clampRes.clampedCount} negative-Y polygon(s) to y>=0 without deleting shapes.`,
                });
              }
            } else {
              const stripRes = stripOutOfBoundsNegativeYPolygons(layer.shapes as unknown[]);
              if (stripRes.strippedCount > 0) {
                layer.shapes = stripRes.shapes;
                autoFixes.push({
                  severity: 'autofix',
                  path: `$.assetLibrary.backgrounds.${bk}.layers[${lIdx}].shapes`,
                  code: 'BG_POLYGON_NEGATIVE_Y_STRIPPED',
                  message: `Background "${bk}" layer #${lIdx + 1}: stripped ${stripRes.strippedCount} out-of-bounds negative-Y polygon(s).`,
                });
              }
            }
            stats.backgroundShapeCount += (layer.shapes as unknown[]).length;
          }
          return layer;
        });
      }
    }
  }

  // 5. Inspect shots[] / scenes[]
  const shotsArrayKey = Array.isArray(root.shots) ? 'shots' : Array.isArray(root.scenes) ? 'scenes' : null;
  if (!shotsArrayKey) {
    if (root.presetKind !== 'style_animation_config' && root.schemaVersion !== 'omniflow-style-animation-v3') {
      errors.push({
        severity: 'error',
        path: '$.shots',
        code: 'MISSING_SHOTS_ARRAY',
        message: 'Master Blueprint requires a populated "shots" (or "scenes") array.',
      });
    }
  } else {
    const rawShots = root[shotsArrayKey] as unknown[];
    stats.shotCount = rawShots.length;
    if (rawShots.length === 0) {
      errors.push({
        severity: 'error',
        path: `$.${shotsArrayKey}`,
        code: 'EMPTY_SHOTS_ARRAY',
        message: `"${shotsArrayKey}" array is empty — add at least 1 shot.`,
      });
    }

    // Cross-shot characterId palette registry (non-destructive continuity across shots unless overridden)
    type CharPaletteBaseline = {
      skinTone?: string;
      topColor?: string;
      outfitColor?: string;
      bottomColor?: string;
      hairColor?: string;
      accentColor?: string;
      shoeColor?: string;
    };
    const charPaletteRegistry = new Map<string, CharPaletteBaseline>();
    const readCharColorFields = (obj: Record<string, unknown>): CharPaletteBaseline => {
      const ap =
        obj.appearance && typeof obj.appearance === 'object' && !Array.isArray(obj.appearance)
          ? (obj.appearance as Record<string, unknown>)
          : undefined;
      const pick = (a: unknown, b?: unknown): string | undefined => {
        if (typeof a === 'string' && a.trim()) return a.trim();
        if (typeof b === 'string' && b.trim()) return b.trim();
        return undefined;
      };
      return {
        skinTone: pick(obj.skinTone, ap?.skinTone),
        topColor: pick(obj.topColor, ap?.topColor),
        outfitColor: pick(obj.outfitColor),
        bottomColor: pick(obj.bottomColor, ap?.bottomColor),
        hairColor: pick(obj.hairColor, ap?.hairColor),
        accentColor: pick(obj.accentColor, ap?.accentColor),
        shoeColor: pick(obj.shoeColor, ap?.shoeColor),
      };
    };
    const mergePaletteBaseline = (key: string, next: CharPaletteBaseline) => {
      if (!key) return;
      const prev = charPaletteRegistry.get(key) || {};
      const merged: CharPaletteBaseline = {
        skinTone: prev.skinTone || next.skinTone,
        topColor: prev.topColor || next.topColor,
        outfitColor: prev.outfitColor || next.outfitColor,
        bottomColor: prev.bottomColor || next.bottomColor,
        hairColor: prev.hairColor || next.hairColor,
        accentColor: prev.accentColor || next.accentColor,
        shoeColor: prev.shoeColor || next.shoeColor,
      };
      if (Object.values(merged).some(Boolean)) {
        charPaletteRegistry.set(key, merged);
      }
    };
    if (charMap) {
      for (const [libKey, libVal] of Object.entries(charMap)) {
        if (!libVal || typeof libVal !== 'object' || Array.isArray(libVal)) continue;
        const libRec = libVal as Record<string, unknown>;
        const pal = readCharColorFields(libRec);
        const normLibKey = normalizeRefSlug(libKey).toLowerCase();
        const normCid = normalizeRefSlug(libRec.characterId ?? libRec.id ?? '').toLowerCase();
        mergePaletteBaseline(normLibKey, pal);
        if (normCid) mergePaletteBaseline(normCid, pal);
      }
    }

    root[shotsArrayKey] = rawShots.map((rawShot, sIdx) => {
      if (!rawShot || typeof rawShot !== 'object' || Array.isArray(rawShot)) {
        errors.push({
          severity: 'error',
          path: `$.${shotsArrayKey}[${sIdx}]`,
          code: 'INVALID_SHOT_OBJECT',
          message: `Shot #${sIdx + 1} must be an object.`,
        });
        return rawShot;
      }
      const shot = rawShot as Record<string, unknown>;
      const shotPath = `$.${shotsArrayKey}[${sIdx}]`;

      // Check unknown keys on shot (surface transparently as warnings)
      for (const k of Object.keys(shot)) {
        if (!KNOWN_SHOT_KEYS.has(k)) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.${k}`,
            code: 'UNKNOWN_SHOT_KEY',
            message: `Shot #${sIdx + 1}: unrecognized key "${k}" (preserved; verify spelling).`,
          });
        }
      }

      // Target visual container (supports both direct flat shots[] and nested scenes[].customAnim.blueprintShot / blueprint)
      const bpContainer =
        shot.blueprint && typeof shot.blueprint === 'object' && !Array.isArray(shot.blueprint)
          ? (shot.blueprint as Record<string, unknown>)
          : shot.customAnim &&
              typeof shot.customAnim === 'object' &&
              (shot.customAnim as Record<string, unknown>).blueprintShot &&
              typeof (shot.customAnim as Record<string, unknown>).blueprintShot === 'object'
            ? ((shot.customAnim as Record<string, unknown>).blueprintShot as Record<string, unknown>)
            : shot;

      // Validate shot renderMode ('2d' | 'volumetric_25d')
      const rawShotRenderMode = bpContainer.renderMode ?? shot.renderMode;
      if (
        rawShotRenderMode !== undefined &&
        rawShotRenderMode !== '2d' &&
        rawShotRenderMode !== 'volumetric_25d'
      ) {
        warnings.push({
          severity: 'warning',
          path: `${shotPath}.renderMode`,
          code: 'INVALID_RENDER_MODE',
          message: `Shot #${sIdx + 1}: unrecognized renderMode "${String(rawShotRenderMode)}" — defaulting to "2d".`,
        });
        bpContainer.renderMode = '2d';
        if (shot !== bpContainer && shot.renderMode !== undefined) {
          shot.renderMode = '2d';
        }
      }

      // Validate & clamp durationSec (warn on missing duration, < 1.0s, or > 30s)
      const rawDur =
        typeof shot.durationSec === 'number'
          ? shot.durationSec
          : typeof shot.duration_sec === 'number'
            ? shot.duration_sec
            : typeof shot.duration === 'number'
              ? shot.duration
              : undefined;
      if (rawDur !== undefined && Number.isFinite(rawDur) && rawDur > 0) {
        const minAllowedDur = options?.hasLockedExternalAudio ? 0.25 : 0.5;
        if (!options?.hasLockedExternalAudio && rawDur < 1.0) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.durationSec`,
            code: 'SHOT_DURATION_SHORT',
            message: `Shot #${sIdx + 1}: durationSec (${rawDur}s) is unusually short (< 1.0s) — narration & captions may rush or clip.`,
          });
        } else if (rawDur > 30) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.durationSec`,
            code: 'SHOT_DURATION_LONG',
            message: `Shot #${sIdx + 1}: durationSec (${rawDur}s) is unusually long (> 30s) — consider splitting into shorter beats for pacing & mobile memory.`,
          });
        }
        const clampedDur = Number(
          Math.max(minAllowedDur, Math.min(BLUEPRINT_CONTRACT_BOUNDS.durationSec.max, rawDur)).toFixed(2),
        );
        if (Math.abs(clampedDur - rawDur) > 0.01) {
          shot.durationSec = clampedDur;
          if (shot.duration_sec !== undefined) shot.duration_sec = clampedDur;
          autoFixes.push({
            severity: 'autofix',
            path: `${shotPath}.durationSec`,
            code: 'DURATION_CLAMPED',
            message: `Shot #${sIdx + 1}: clamped durationSec ${rawDur}s → ${clampedDur}s.`,
          });
        }
        stats.totalDurationSec += clampedDur;
      } else {
        if (root.presetKind !== 'style_animation_config' && root.schemaVersion !== 'omniflow-style-animation-v3') {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.durationSec`,
            code: 'MISSING_SHOT_DURATION',
            message: `Shot #${sIdx + 1}: missing required durationSec — defaulting to ${BLUEPRINT_CONTRACT_BOUNDS.durationSec.default}s.`,
          });
        }
        stats.totalDurationSec += BLUEPRINT_CONTRACT_BOUNDS.durationSec.default;
      }

      // Normalize Devanagari digits across visible shot text fields
      for (const sKey of ['title', 'badge', 'kicker', 'caption', 'captionText', 'narration', 'elevenlabs_script', 'leftLabel', 'rightLabel', 'leftText', 'rightText', 'highlightCallout', 'accent_keyword'] as const) {
        normalizeDevanagariField(shot, sKey, `${shotPath}.${sKey}`, autoFixes);
        if (bpContainer !== shot) {
          normalizeDevanagariField(bpContainer, sKey, `${shotPath}.${sKey}`, autoFixes);
        }
      }
      if (Array.isArray(bpContainer.items)) {
        bpContainer.items = (bpContainer.items as unknown[]).map((it, iIdx) => {
          if (typeof it === 'string' && /[\u0966-\u096F]/.test(it)) {
            autoFixes.push({
              severity: 'autofix',
              path: `${shotPath}.items[${iIdx}]`,
              code: 'DEVANAGARI_DIGITS_NORMALIZED',
              message: `Shot #${sIdx + 1}: normalized Devanagari digits in items[${iIdx}].`,
            });
            return toAsciiDigits(it);
          }
          return it;
        });
      }

      // Validate backgroundAssetRef / backgroundRef against assetLibrary.backgrounds
      const rawBgRef = bpContainer.backgroundAssetRef ?? bpContainer.backgroundRef ?? bpContainer.$ref;
      if (typeof rawBgRef === 'string' && rawBgRef.trim()) {
        const slug = normalizeRefSlug(rawBgRef);
        const match = findFuzzyRefMatch(slug, bgMap);
        if (!bgMap || !match) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.backgroundAssetRef`,
            code: 'BROKEN_BG_REF',
            message: `Shot #${sIdx + 1}: background ref "${rawBgRef}" not found in assetLibrary.backgrounds.`,
          });
        } else if (match !== slug) {
          bpContainer.backgroundAssetRef = match;
          autoFixes.push({
            severity: 'autofix',
            path: `${shotPath}.backgroundAssetRef`,
            code: 'BG_REF_REPAIRED',
            message: `Shot #${sIdx + 1}: repaired background ref "${rawBgRef}" → "${match}".`,
          });
        }
      }

      // Validate backgroundShapes[]
      if (Array.isArray(bpContainer.backgroundShapes)) {
        const rawBgShapes = bpContainer.backgroundShapes as unknown[];
        if (rawBgShapes.length > BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.backgroundShapes`,
            code: 'BG_SHAPE_BUDGET_CAPPED',
            message: `Shot #${sIdx + 1}: ${rawBgShapes.length} backgroundShapes capped to mobile-safe limit (${BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes}).`,
          });
        }
        bpContainer.backgroundShapes = rawBgShapes
          .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes)
          .map((s, si) =>
            sanitizeAndValidateShape(s, `${shotPath}.backgroundShapes[${si}]`, errors, warnings, autoFixes, mediaMap),
          )
          .filter(Boolean);
        validateClipToPreviousSequence(bpContainer.backgroundShapes as unknown[], `${shotPath}.backgroundShapes`, warnings);
        // Non-destructively clamp (when opted in) or strip out-of-bounds negative-Y polygon/polyline shapes from stage backgrounds
        if (options?.nonDestructiveClamp) {
          const clampShotBgRes = clampOutOfBoundsNegativeYPolygons(bpContainer.backgroundShapes as unknown[]);
          if (clampShotBgRes.clampedCount > 0) {
            bpContainer.backgroundShapes = clampShotBgRes.shapes;
            autoFixes.push({
              severity: 'autofix',
              path: `${shotPath}.backgroundShapes`,
              code: 'BG_POLYGON_NEGATIVE_Y_CLAMPED',
              message: `Shot #${sIdx + 1}: clamped ${clampShotBgRes.clampedCount} negative-Y polygon(s) to y>=0 without deleting shapes.`,
            });
          }
        } else {
          const stripShotBgRes = stripOutOfBoundsNegativeYPolygons(bpContainer.backgroundShapes as unknown[]);
          if (stripShotBgRes.strippedCount > 0) {
            bpContainer.backgroundShapes = stripShotBgRes.shapes;
            autoFixes.push({
              severity: 'autofix',
              path: `${shotPath}.backgroundShapes`,
              code: 'BG_POLYGON_NEGATIVE_Y_STRIPPED',
              message: `Shot #${sIdx + 1}: stripped ${stripShotBgRes.strippedCount} out-of-bounds negative-Y polygon(s).`,
            });
          }
        }
        stats.backgroundShapeCount += (bpContainer.backgroundShapes as unknown[]).length;
      }

      // Validate cameraZoom
      if (typeof bpContainer.cameraZoom === 'number' && Number.isFinite(bpContainer.cameraZoom)) {
        const clampedZoom = Number(
          Math.max(BLUEPRINT_CONTRACT_BOUNDS.cameraZoom.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.cameraZoom.max, bpContainer.cameraZoom)).toFixed(2),
        );
        if (Math.abs(clampedZoom - bpContainer.cameraZoom) > 0.01) {
          bpContainer.cameraZoom = clampedZoom;
          autoFixes.push({
            severity: 'autofix',
            path: `${shotPath}.cameraZoom`,
            code: 'CAMERA_ZOOM_CLAMPED',
            message: `Shot #${sIdx + 1}: clamped cameraZoom → ${clampedZoom}.`,
          });
        }
      }

      // Validate characters[]
      if (Array.isArray(bpContainer.characters)) {
        const rawChars = bpContainer.characters as unknown[];
        if (rawChars.length > BLUEPRINT_CONTRACT_BOUNDS.maxCharactersPerShot) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.characters`,
            code: 'CHARACTER_BUDGET_CAPPED',
            message: `Shot #${sIdx + 1}: ${rawChars.length} characters capped to mobile-safe limit (${BLUEPRINT_CONTRACT_BOUNDS.maxCharactersPerShot}).`,
          });
        }
        const seenShotCharIds = new Set<string>();
        const seenShotEntityIds = new Set<string>();
        bpContainer.characters = rawChars
          .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxCharactersPerShot)
          .map((rawChar, cIdx) => {
            if (!rawChar || typeof rawChar !== 'object' || Array.isArray(rawChar)) return rawChar;
            const ch = rawChar as Record<string, unknown>;
            const cPath = `${shotPath}.characters[${cIdx}]`;
            stats.characterCount += 1;

            // Detect duplicate characterId / entityId collisions within the same shot
            const charIdTok =
              typeof ch.characterId === 'string' && ch.characterId.trim()
                ? ch.characterId.trim().toLowerCase()
                : typeof ch.id === 'string' && ch.id.trim()
                  ? ch.id.trim().toLowerCase()
                  : '';
            const entityIdTok =
              typeof ch.entityId === 'string' && ch.entityId.trim()
                ? ch.entityId.trim().toLowerCase()
                : '';
            if (charIdTok) {
              if (seenShotCharIds.has(charIdTok)) {
                warnings.push({
                  severity: 'warning',
                  path: `${cPath}.characterId`,
                  code: 'DUPLICATE_ENTITY_ID',
                  message: `Shot #${sIdx + 1} Char #${cIdx + 1}: duplicate characterId "${ch.characterId ?? ch.id}" collides with an earlier character in this shot.`,
                });
              } else {
                seenShotCharIds.add(charIdTok);
              }
            }
            if (entityIdTok) {
              if (seenShotEntityIds.has(entityIdTok)) {
                warnings.push({
                  severity: 'warning',
                  path: `${cPath}.entityId`,
                  code: 'DUPLICATE_ENTITY_ID',
                  message: `Shot #${sIdx + 1} Char #${cIdx + 1}: duplicate entityId "${ch.entityId}" collides with another entity in this shot.`,
                });
              } else {
                seenShotEntityIds.add(entityIdTok);
              }
            }

            // Normalize Devanagari digits in character name & speechBubble
            normalizeDevanagariField(ch, 'name', `${cPath}.name`, autoFixes);
            if (typeof ch.speechBubble === 'string' && /[\u0966-\u096F]/.test(ch.speechBubble)) {
              ch.speechBubble = toAsciiDigits(ch.speechBubble);
              autoFixes.push({
                severity: 'autofix',
                path: `${cPath}.speechBubble`,
                code: 'DEVANAGARI_DIGITS_NORMALIZED',
                message: `Shot #${sIdx + 1} Char #${cIdx + 1}: normalized Devanagari digits in speechBubble.`,
              });
            } else if (ch.speechBubble && typeof ch.speechBubble === 'object' && !Array.isArray(ch.speechBubble)) {
              const sbObj = ch.speechBubble as Record<string, unknown>;
              normalizeDevanagariField(sbObj, 'text', `${cPath}.speechBubble.text`, autoFixes);
              normalizeDevanagariField(sbObj, 'label', `${cPath}.speechBubble.label`, autoFixes);
            }

            // Validate character assetRef / $ref (non-blocking warning so blueprint stays playable)
            const rawCharRef = ch.assetRef ?? ch.$ref;
            if (typeof rawCharRef === 'string' && rawCharRef.trim()) {
              const slug = normalizeRefSlug(rawCharRef);
              const match = findFuzzyRefMatch(slug, charMap);
              if (!charMap || !match) {
                warnings.push({
                  severity: 'warning',
                  path: `${cPath}.assetRef`,
                  code: 'BROKEN_CHAR_REF',
                  message: `Shot #${sIdx + 1} Char #${cIdx + 1}: assetRef "${rawCharRef}" not found in assetLibrary.characters.`,
                });
              } else if (match !== slug) {
                ch.assetRef = match;
                autoFixes.push({
                  severity: 'autofix',
                  path: `${cPath}.assetRef`,
                  code: 'CHAR_REF_REPAIRED',
                  message: `Shot #${sIdx + 1}: repaired character ref "${rawCharRef}" → "${match}".`,
                });
              }
            }

            // Non-destructive cross-shot characterId palette continuity:
            // Later shots inherit baseline skin/outfit/bottom/hair/accent/shoe colors when omitted,
            // while preserving any explicit per-shot color override untouched.
            const charContKey = normalizeRefSlug(ch.characterId ?? ch.id ?? '').toLowerCase();
            const refContKey = normalizeRefSlug(ch.assetRef ?? ch.$ref ?? '').toLowerCase();
            const curColors = readCharColorFields(ch);
            const baseline =
              (charContKey ? charPaletteRegistry.get(charContKey) : undefined) ||
              (refContKey ? charPaletteRegistry.get(refContKey) : undefined);
            if (baseline) {
              const apObj =
                ch.appearance && typeof ch.appearance === 'object' && !Array.isArray(ch.appearance)
                  ? (ch.appearance as Record<string, unknown>)
                  : undefined;
              if (!curColors.skinTone && baseline.skinTone) ch.skinTone = baseline.skinTone;
              if (!curColors.topColor && !curColors.outfitColor) {
                if (baseline.topColor) ch.topColor = baseline.topColor;
                else if (baseline.outfitColor) ch.outfitColor = baseline.outfitColor;
              }
              if (!curColors.bottomColor && baseline.bottomColor) ch.bottomColor = baseline.bottomColor;
              if (!curColors.hairColor && baseline.hairColor) ch.hairColor = baseline.hairColor;
              if (!curColors.accentColor && baseline.accentColor) ch.accentColor = baseline.accentColor;
              if (!curColors.shoeColor && baseline.shoeColor) {
                if (apObj) apObj.shoeColor = baseline.shoeColor;
                else ch.shoeColor = baseline.shoeColor;
              }
            }
            if (charContKey) mergePaletteBaseline(charContKey, curColors);
            if (refContKey) mergePaletteBaseline(refContKey, curColors);

            // Normalize legacy/alias voiceProfile strings (e.g. "female_soft" -> "female_warm")
            if (typeof ch.voiceProfile === 'string' && ch.voiceProfile.trim()) {
              const normVp = normalizeVoiceProfileAlias(ch.voiceProfile);
              if (normVp && normVp !== ch.voiceProfile) {
                autoFixes.push({
                  severity: 'autofix',
                  path: `${cPath}.voiceProfile`,
                  code: 'VOICE_PROFILE_NORMALIZED',
                  message: `Shot #${sIdx + 1}: normalized character voiceProfile "${ch.voiceProfile}" → "${normVp}".`,
                });
                ch.voiceProfile = normVp;
              }
            }

            // Clamp scale, voicePitch, voiceRate, zIndex to unified bounds
            if (typeof ch.scale === 'number' && Number.isFinite(ch.scale)) {
              const nextScale = clampUnifiedCharScale(ch.scale);
              if (Math.abs(nextScale - ch.scale) > 0.005) {
                autoFixes.push({
                  severity: 'autofix',
                  path: `${cPath}.scale`,
                  code: 'CHAR_SCALE_CLAMPED',
                  message: `Shot #${sIdx + 1}: clamped character scale ${ch.scale} → ${nextScale} (${BLUEPRINT_CONTRACT_BOUNDS.charScale.min}..${BLUEPRINT_CONTRACT_BOUNDS.charScale.max}).`,
                });
                ch.scale = nextScale;
              }
            }
            if (typeof ch.voicePitch === 'number' && Number.isFinite(ch.voicePitch)) {
              const nextPitch = clampUnifiedVoicePitch(ch.voicePitch);
              if (Math.abs(nextPitch - ch.voicePitch) > 0.005) {
                autoFixes.push({
                  severity: 'autofix',
                  path: `${cPath}.voicePitch`,
                  code: 'VOICE_PITCH_CLAMPED',
                  message: `Shot #${sIdx + 1}: clamped voicePitch ${ch.voicePitch} → ${nextPitch} (${BLUEPRINT_CONTRACT_BOUNDS.voicePitch.min}..${BLUEPRINT_CONTRACT_BOUNDS.voicePitch.max}).`,
                });
                ch.voicePitch = nextPitch;
              }
            }
            if (typeof ch.voiceRate === 'number' && Number.isFinite(ch.voiceRate)) {
              const nextRate = clampUnifiedVoiceRate(ch.voiceRate);
              if (Math.abs(nextRate - ch.voiceRate) > 0.005) {
                autoFixes.push({
                  severity: 'autofix',
                  path: `${cPath}.voiceRate`,
                  code: 'VOICE_RATE_CLAMPED',
                  message: `Shot #${sIdx + 1}: clamped voiceRate ${ch.voiceRate} → ${nextRate} (${BLUEPRINT_CONTRACT_BOUNDS.voiceRate.min}..${BLUEPRINT_CONTRACT_BOUNDS.voiceRate.max}).`,
                });
                ch.voiceRate = nextRate;
              }
            }
            if (typeof ch.zIndex === 'number' && Number.isFinite(ch.zIndex)) {
              const nextZ = Math.round(
                Math.max(BLUEPRINT_CONTRACT_BOUNDS.zIndex.min, Math.min(BLUEPRINT_CONTRACT_BOUNDS.zIndex.max, ch.zIndex)),
              );
              if (nextZ !== ch.zIndex) {
                ch.zIndex = nextZ;
                autoFixes.push({
                  severity: 'autofix',
                  path: `${cPath}.zIndex`,
                  code: 'ZINDEX_CLAMPED',
                  message: `Shot #${sIdx + 1}: clamped character zIndex → ${nextZ}.`,
                });
              }
            }

            // Validate character customShapes[]
            if (Array.isArray(ch.customShapes)) {
              const rawShapes = ch.customShapes as unknown[];
              if (rawShapes.length > BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes) {
                warnings.push({
                  severity: 'warning',
                  path: `${cPath}.customShapes`,
                  code: 'ENTITY_SHAPE_BUDGET_CAPPED',
                  message: `Shot #${sIdx + 1}: character customShapes (${rawShapes.length}) capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes}.`,
                });
              }
              ch.customShapes = capEntityShapesPreservingCoreRoles(
                rawShapes,
                BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes,
              )
                .map((s, si) =>
                  sanitizeAndValidateShape(s, `${cPath}.customShapes[${si}]`, errors, warnings, autoFixes, mediaMap),
                )
                .filter(Boolean);
              validateClipToPreviousSequence(ch.customShapes as unknown[], `${cPath}.customShapes`, warnings);
              stats.customShapeCount += (ch.customShapes as unknown[]).length;
            }
            if (ch.views && typeof ch.views === 'object' && !Array.isArray(ch.views)) {
              const validViews = sanitizeAndValidateMultiViews(
                ch.views,
                `${cPath}.views`,
                errors,
                warnings,
                autoFixes,
                stats,
                mediaMap,
              );
              if (validViews) ch.views = validViews;
            }
            if (Array.isArray(ch.partKeyframes)) {
              const validKfs = sanitizeAndValidatePartKeyframes(ch.partKeyframes, `${cPath}.partKeyframes`, warnings);
              if (validKfs) ch.partKeyframes = validKfs;
            }
            return ch;
          });
      }

      // Validate props[]
      if (Array.isArray(bpContainer.props)) {
        const rawProps = bpContainer.props as unknown[];
        if (rawProps.length > BLUEPRINT_CONTRACT_BOUNDS.maxPropsPerShot) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.props`,
            code: 'PROP_BUDGET_CAPPED',
            message: `Shot #${sIdx + 1}: ${rawProps.length} props capped to mobile-safe limit (${BLUEPRINT_CONTRACT_BOUNDS.maxPropsPerShot}).`,
          });
        }
        const seenShotPropIds = new Set<string>();
        bpContainer.props = rawProps
          .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxPropsPerShot)
          .map((rawProp, pIdx) => {
            if (!rawProp || typeof rawProp !== 'object' || Array.isArray(rawProp)) return rawProp;
            const pr = rawProp as Record<string, unknown>;
            const pPath = `${shotPath}.props[${pIdx}]`;
            stats.propCount += 1;

            const propEntityTok =
              typeof pr.entityId === 'string' && pr.entityId.trim()
                ? pr.entityId.trim().toLowerCase()
                : typeof pr.propId === 'string' && pr.propId.trim()
                  ? pr.propId.trim().toLowerCase()
                  : typeof pr.id === 'string' && pr.id.trim()
                    ? pr.id.trim().toLowerCase()
                    : '';
            if (propEntityTok) {
              if (seenShotPropIds.has(propEntityTok)) {
                warnings.push({
                  severity: 'warning',
                  path: `${pPath}.${pr.entityId ? 'entityId' : pr.propId ? 'propId' : 'id'}`,
                  code: 'DUPLICATE_ENTITY_ID',
                  message: `Shot #${sIdx + 1} Prop #${pIdx + 1}: duplicate entity/prop ID "${pr.entityId ?? pr.propId ?? pr.id}" collides with another prop in this shot.`,
                });
              } else {
                seenShotPropIds.add(propEntityTok);
              }
            }

            // Normalize Devanagari digits in prop label & speechBubble
            normalizeDevanagariField(pr, 'label', `${pPath}.label`, autoFixes);
            if (typeof pr.speechBubble === 'string' && /[\u0966-\u096F]/.test(pr.speechBubble)) {
              pr.speechBubble = toAsciiDigits(pr.speechBubble);
              autoFixes.push({
                severity: 'autofix',
                path: `${pPath}.speechBubble`,
                code: 'DEVANAGARI_DIGITS_NORMALIZED',
                message: `Shot #${sIdx + 1} Prop #${pIdx + 1}: normalized Devanagari digits in speechBubble.`,
              });
            } else if (pr.speechBubble && typeof pr.speechBubble === 'object' && !Array.isArray(pr.speechBubble)) {
              const sbObj = pr.speechBubble as Record<string, unknown>;
              normalizeDevanagariField(sbObj, 'text', `${pPath}.speechBubble.text`, autoFixes);
              normalizeDevanagariField(sbObj, 'label', `${pPath}.speechBubble.label`, autoFixes);
            }

            const rawPropRef = pr.assetRef ?? pr.$ref;
            if (typeof rawPropRef === 'string' && rawPropRef.trim()) {
              const slug = normalizeRefSlug(rawPropRef);
              const match = findFuzzyRefMatch(slug, propMap);
              if (!propMap || !match) {
                warnings.push({
                  severity: 'warning',
                  path: `${pPath}.assetRef`,
                  code: 'BROKEN_PROP_REF',
                  message: `Shot #${sIdx + 1} Prop #${pIdx + 1}: assetRef "${rawPropRef}" not found in assetLibrary.props.`,
                });
              } else if (match !== slug) {
                pr.assetRef = match;
                autoFixes.push({
                  severity: 'autofix',
                  path: `${pPath}.assetRef`,
                  code: 'PROP_REF_REPAIRED',
                  message: `Shot #${sIdx + 1}: repaired prop ref "${rawPropRef}" → "${match}".`,
                });
              }
            }

            if (typeof pr.layer === 'string') {
              const normPropLayer = pr.layer.trim().toLowerCase().replace(/[\s-]+/g, '_');
              if (normPropLayer === 'in_front' || normPropLayer === 'foreground' || normPropLayer === 'above_characters') {
                autoFixes.push({
                  severity: 'autofix',
                  path: `${pPath}.layer`,
                  code: 'PROP_LAYER_NORMALIZED',
                  message: `Shot #${sIdx + 1} Prop #${pIdx + 1}: normalized layer "${pr.layer}" → "front_overlay".`,
                });
                pr.layer = 'front_overlay';
              } else if (normPropLayer === 'behind' || normPropLayer === 'background' || normPropLayer === 'back') {
                autoFixes.push({
                  severity: 'autofix',
                  path: `${pPath}.layer`,
                  code: 'PROP_LAYER_NORMALIZED',
                  message: `Shot #${sIdx + 1} Prop #${pIdx + 1}: normalized layer "${pr.layer}" → "behind_character".`,
                });
                pr.layer = 'behind_character';
              }
            }

            if (
              typeof pr.y === 'number' &&
              Number.isFinite(pr.y) &&
              pr.lockFeetToGround !== false &&
              !isGroundAnchoredPropRecord(pr)
            ) {
              if (pr.y > 0.78 && pr.y <= 1.5) {
                const origY = pr.y;
                pr.y = 0.76;
                autoFixes.push({
                  severity: 'autofix',
                  path: `${pPath}.y`,
                  code: 'PROP_SAFE_ZONE_Y_CLAMPED',
                  message: `Shot #${sIdx + 1} Prop #${pIdx + 1}: clamped non-ground prop y ${origY} → 0.76 (caption safe zone).`,
                });
              } else if (pr.y > 78 && pr.y <= 105) {
                const origY = pr.y;
                pr.y = 76;
                autoFixes.push({
                  severity: 'autofix',
                  path: `${pPath}.y`,
                  code: 'PROP_SAFE_ZONE_Y_CLAMPED',
                  message: `Shot #${sIdx + 1} Prop #${pIdx + 1}: clamped non-ground prop y ${origY}% → 76% (caption safe zone).`,
                });
              }
            }

            if (typeof pr.scale === 'number' && Number.isFinite(pr.scale)) {
              const nextScale = clampUnifiedPropScale(pr.scale);
              if (Math.abs(nextScale - pr.scale) > 0.005) {
                autoFixes.push({
                  severity: 'autofix',
                  path: `${pPath}.scale`,
                  code: 'PROP_SCALE_CLAMPED',
                  message: `Shot #${sIdx + 1}: clamped prop scale ${pr.scale} → ${nextScale} (${BLUEPRINT_CONTRACT_BOUNDS.propScale.min}..${BLUEPRINT_CONTRACT_BOUNDS.propScale.max}).`,
                });
                pr.scale = nextScale;
              }
            }

            if (typeof pr.extrudeDepth === 'number' && Number.isFinite(pr.extrudeDepth)) {
              const clampedDepth = Number(Math.max(0.2, Math.min(2.5, pr.extrudeDepth)).toFixed(3));
              if (Math.abs(clampedDepth - pr.extrudeDepth) > 0.001) {
                autoFixes.push({
                  severity: 'autofix',
                  path: `${pPath}.extrudeDepth`,
                  code: 'EXTRUDE_DEPTH_CLAMPED',
                  message: `Shot #${sIdx + 1}: clamped prop extrudeDepth ${pr.extrudeDepth} → ${clampedDepth} (0.2..2.5).`,
                });
                pr.extrudeDepth = clampedDepth;
              }
            }

            if (Array.isArray(pr.customShapes)) {
              const rawShapes = pr.customShapes as unknown[];
              if (rawShapes.length > BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes) {
                warnings.push({
                  severity: 'warning',
                  path: `${pPath}.customShapes`,
                  code: 'ENTITY_SHAPE_BUDGET_CAPPED',
                  message: `Shot #${sIdx + 1}: prop customShapes (${rawShapes.length}) capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes}.`,
                });
              }
              pr.customShapes = capEntityShapesPreservingCoreRoles(
                rawShapes,
                BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes,
              )
                .map((s, si) =>
                  sanitizeAndValidateShape(s, `${pPath}.customShapes[${si}]`, errors, warnings, autoFixes, mediaMap),
                )
                .filter(Boolean);
              validateClipToPreviousSequence(pr.customShapes as unknown[], `${pPath}.customShapes`, warnings);
              stats.customShapeCount += (pr.customShapes as unknown[]).length;
            }
            if (pr.views && typeof pr.views === 'object' && !Array.isArray(pr.views)) {
              const validViews = sanitizeAndValidateMultiViews(
                pr.views,
                `${pPath}.views`,
                errors,
                warnings,
                autoFixes,
                stats,
                mediaMap,
              );
              if (validViews) pr.views = validViews;
            }
            if (Array.isArray(pr.partKeyframes)) {
              const validKfs = sanitizeAndValidatePartKeyframes(pr.partKeyframes, `${pPath}.partKeyframes`, warnings);
              if (validKfs) pr.partKeyframes = validKfs;
            }
            return pr;
          });
      }

      // Validate shot layers[] against Max Stress Ceiling
      if (Array.isArray(bpContainer.layers)) {
        const rawLayers = bpContainer.layers as unknown[];
        if (rawLayers.length > BLUEPRINT_CONTRACT_BOUNDS.maxLayersPerShot) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.layers`,
            code: 'LAYERS_BUDGET_CAPPED',
            message: `Shot #${sIdx + 1}: ${rawLayers.length} layers capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxLayersPerShot}.`,
          });
        }
        bpContainer.layers = rawLayers.slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxLayersPerShot).map((rawLayer, lIdx) => {
          if (!rawLayer || typeof rawLayer !== 'object' || Array.isArray(rawLayer)) return rawLayer;
          const layer = rawLayer as Record<string, unknown>;
          if (Array.isArray(layer.shapes)) {
            const rawShapes = layer.shapes as unknown[];
            if (rawShapes.length > BLUEPRINT_CONTRACT_BOUNDS.maxLayerShapes) {
              warnings.push({
                severity: 'warning',
                path: `${shotPath}.layers[${lIdx}].shapes`,
                code: 'LAYER_SHAPES_CAPPED',
                message: `Shot #${sIdx + 1} layer #${lIdx + 1}: ${rawShapes.length} shapes capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxLayerShapes}.`,
              });
            }
            layer.shapes = rawShapes
              .slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxLayerShapes)
              .map((s, si) =>
                sanitizeAndValidateShape(s, `${shotPath}.layers[${lIdx}].shapes[${si}]`, errors, warnings, autoFixes, mediaMap),
              )
              .filter(Boolean);
            validateClipToPreviousSequence(layer.shapes as unknown[], `${shotPath}.layers[${lIdx}].shapes`, warnings);
            if (options?.nonDestructiveClamp) {
              const clampLayerRes = clampOutOfBoundsNegativeYPolygons(layer.shapes as unknown[]);
              if (clampLayerRes.clampedCount > 0) {
                layer.shapes = clampLayerRes.shapes;
                autoFixes.push({
                  severity: 'autofix',
                  path: `${shotPath}.layers[${lIdx}].shapes`,
                  code: 'BG_POLYGON_NEGATIVE_Y_CLAMPED',
                  message: `Shot #${sIdx + 1} layer #${lIdx + 1}: clamped ${clampLayerRes.clampedCount} negative-Y polygon(s) to y>=0 without deleting shapes.`,
                });
              }
            } else {
              const stripLayerRes = stripOutOfBoundsNegativeYPolygons(layer.shapes as unknown[]);
              if (stripLayerRes.strippedCount > 0) {
                layer.shapes = stripLayerRes.shapes;
                autoFixes.push({
                  severity: 'autofix',
                  path: `${shotPath}.layers[${lIdx}].shapes`,
                  code: 'BG_POLYGON_NEGATIVE_Y_STRIPPED',
                  message: `Shot #${sIdx + 1} layer #${lIdx + 1}: stripped ${stripLayerRes.strippedCount} out-of-bounds negative-Y polygon(s).`,
                });
              }
            }
          }
          return layer;
        });
      }

      // Validate cameraKeyframes[] against Max Stress Ceiling
      if (Array.isArray(bpContainer.cameraKeyframes) && bpContainer.cameraKeyframes.length > BLUEPRINT_CONTRACT_BOUNDS.maxCameraKeyframes) {
        warnings.push({
          severity: 'warning',
          path: `${shotPath}.cameraKeyframes`,
          code: 'CAMERA_KEYFRAMES_CAPPED',
          message: `Shot #${sIdx + 1}: ${bpContainer.cameraKeyframes.length} cameraKeyframes capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxCameraKeyframes}.`,
        });
        bpContainer.cameraKeyframes = (bpContainer.cameraKeyframes as unknown[]).slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxCameraKeyframes);
      }

      // Validate particleEmitters[] against Max Stress Ceiling
      if (Array.isArray(bpContainer.particleEmitters)) {
        const rawEmitters = bpContainer.particleEmitters as unknown[];
        if (rawEmitters.length > BLUEPRINT_CONTRACT_BOUNDS.maxParticleEmitters) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.particleEmitters`,
            code: 'PARTICLE_EMITTERS_CAPPED',
            message: `Shot #${sIdx + 1}: ${rawEmitters.length} particleEmitters capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxParticleEmitters}.`,
          });
        }
        bpContainer.particleEmitters = rawEmitters.slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxParticleEmitters).map((rawEm, eIdx) => {
          if (!rawEm || typeof rawEm !== 'object' || Array.isArray(rawEm)) return rawEm;
          const em = rawEm as Record<string, unknown>;
          for (const key of ['count', 'rate'] as const) {
            if (typeof em[key] === 'number' && Number.isFinite(em[key]) && (em[key] as number) > BLUEPRINT_CONTRACT_BOUNDS.maxParticlesPerEmitter) {
              warnings.push({
                severity: 'warning',
                path: `${shotPath}.particleEmitters[${eIdx}].${key}`,
                code: 'PARTICLE_COUNT_CAPPED',
                message: `Shot #${sIdx + 1} emitter #${eIdx + 1}: ${key} (${em[key]}) capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxParticlesPerEmitter}.`,
              });
              em[key] = BLUEPRINT_CONTRACT_BOUNDS.maxParticlesPerEmitter;
            }
          }
          if (typeof em.layer === 'string') {
            const normLayer = em.layer.trim().toLowerCase().replace(/[\s-]+/g, '_');
            if (normLayer === 'in_front' || normLayer === 'front' || normLayer === 'above_characters') {
              const origLayer = em.layer;
              em.layer = 'foreground';
              autoFixes.push({
                severity: 'autofix',
                path: `${shotPath}.particleEmitters[${eIdx}].layer`,
                code: 'PARTICLE_EMITTER_LAYER_NORMALIZED',
                message: `Shot #${sIdx + 1} emitter #${eIdx + 1}: normalized layer "${origLayer}" → "foreground".`,
              });
            } else if (normLayer === 'behind' || normLayer === 'background' || normLayer === 'back') {
              const origLayer = em.layer;
              em.layer = 'behind_characters';
              autoFixes.push({
                severity: 'autofix',
                path: `${shotPath}.particleEmitters[${eIdx}].layer`,
                code: 'PARTICLE_EMITTER_LAYER_NORMALIZED',
                message: `Shot #${sIdx + 1} emitter #${eIdx + 1}: normalized layer "${origLayer}" → "behind_characters".`,
              });
            }
          }
          // Normalize particleEmitter 0..100% coordinate units into canonical 0..1 viewport fractions
          let normalizedEmitterCoords = false;
          for (const coordKey of ['x', 'y', 'width', 'height'] as const) {
            const rawVal = em[coordKey];
            if (typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal > 2.0) {
              const maxFrac = coordKey === 'width' || coordKey === 'height' ? 2.0 : 1.0;
              em[coordKey] = Number(Math.max(0, Math.min(maxFrac, rawVal / 100)).toFixed(4));
              normalizedEmitterCoords = true;
            }
          }
          if (normalizedEmitterCoords) {
            autoFixes.push({
              severity: 'autofix',
              path: `${shotPath}.particleEmitters[${eIdx}]`,
              code: 'PARTICLE_EMITTER_COORDS_NORMALIZED',
              message: `Shot #${sIdx + 1} emitter #${eIdx + 1}: normalized 0..100 percentage coordinates into canonical 0..1 viewport units.`,
            });
          }
          return em;
        });
      }

      // Build lookup set of valid character IDs/tokens in this shot & assetLibrary.characters
      const shotCharTokens = new Set<string>();
      if (Array.isArray(bpContainer.characters)) {
        for (const rawC of bpContainer.characters) {
          if (!rawC || typeof rawC !== 'object' || Array.isArray(rawC)) continue;
          const cRec = rawC as Record<string, unknown>;
          for (const idField of [cRec.characterId, cRec.id, cRec.name]) {
            if (typeof idField === 'string' && idField.trim()) {
              shotCharTokens.add(idField.trim().toLowerCase());
            }
          }
          const cRef = cRec.assetRef ?? cRec.$ref;
          if (typeof cRef === 'string' && cRef.trim()) {
            shotCharTokens.add(normalizeRefSlug(cRef).toLowerCase());
          }
        }
      }
      if (charMap) {
        for (const ck of Object.keys(charMap)) {
          shotCharTokens.add(ck.trim().toLowerCase());
        }
      }

      // Safety check: warn when a shot has completely empty narration/dialogue/dialogueTurns/captionText
      {
        const hasShotNarration = typeof bpContainer.narration === 'string' && bpContainer.narration.trim().length > 0;
        const hasShotDialogue = typeof bpContainer.dialogue === 'string' && bpContainer.dialogue.trim().length > 0;
        const hasShotCaption =
          (typeof bpContainer.captionText === 'string' && bpContainer.captionText.trim().length > 0) ||
          (typeof bpContainer.caption === 'string' && bpContainer.caption.trim().length > 0);
        const hasShotTurns =
          Array.isArray(bpContainer.dialogueTurns) &&
          bpContainer.dialogueTurns.some(
            (t) =>
              t &&
              typeof t === 'object' &&
              !Array.isArray(t) &&
              typeof (t as Record<string, unknown>).text === 'string' &&
              String((t as Record<string, unknown>).text).trim().length > 0,
          );
        const hasShotVisuals = Boolean(
          (Array.isArray(bpContainer.characters) && bpContainer.characters.length > 0) ||
            (Array.isArray(bpContainer.props) && bpContainer.props.length > 0) ||
            (Array.isArray(bpContainer.backgroundShapes) && bpContainer.backgroundShapes.length > 0) ||
            (Array.isArray(bpContainer.layers) && bpContainer.layers.length > 0) ||
            (Array.isArray(bpContainer.particleEmitters) && bpContainer.particleEmitters.length > 0) ||
            (typeof bpContainer.background === 'string' && bpContainer.background.trim().length > 0),
        );
        if (!hasShotNarration && !hasShotDialogue && !hasShotCaption && !hasShotTurns && !hasShotVisuals) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.narration`,
            code: 'EMPTY_SHOT_NARRATION',
            message: `Shot #${sIdx + 1}: narration, dialogue, dialogueTurns, captionText, and visual elements are all empty; this shot may be skipped on import.`,
          });
        }
      }

      // Non-blocking warnings for broken characterId speaker / prop attachment links + missing speakerCharacterId auto-fill
      let rawSpeakerId = typeof bpContainer.speakerCharacterId === 'string' ? bpContainer.speakerCharacterId.trim() : '';
      if (
        !rawSpeakerId &&
        bpContainer.isNarrator !== true &&
        Array.isArray(bpContainer.characters) &&
        bpContainer.characters.length > 0
      ) {
        let inferredSpeakerId = '';
        if (Array.isArray(bpContainer.dialogueTurns)) {
          for (const rawTurn of bpContainer.dialogueTurns) {
            if (!rawTurn || typeof rawTurn !== 'object' || Array.isArray(rawTurn)) continue;
            const tr = rawTurn as Record<string, unknown>;
            const cand =
              (typeof tr.speakerCharacterId === 'string' && tr.speakerCharacterId.trim()) ||
              (typeof tr.speakerId === 'string' && tr.speakerId.trim()) ||
              '';
            if (cand && cand.toLowerCase() !== 'narrator') {
              inferredSpeakerId = cand;
              break;
            }
          }
        }
        if (!inferredSpeakerId) {
          const charsArr = bpContainer.characters.filter(
            (c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && !Array.isArray(c)),
          );
          const activeSpeakerChar =
            charsArr.find((c) => c.action === 'speaking' || c.action === 'explaining') ||
            (charsArr.length === 1 ? charsArr[0] : undefined);
          const candId = activeSpeakerChar
            ? (typeof activeSpeakerChar.characterId === 'string' && activeSpeakerChar.characterId.trim()) ||
              (typeof activeSpeakerChar.id === 'string' && activeSpeakerChar.id.trim()) ||
              (typeof activeSpeakerChar.assetRef === 'string' && normalizeRefSlug(activeSpeakerChar.assetRef)) ||
              ''
            : '';
          if (candId) inferredSpeakerId = candId;
        }
        if (inferredSpeakerId) {
          bpContainer.speakerCharacterId = inferredSpeakerId;
          rawSpeakerId = inferredSpeakerId;
          autoFixes.push({
            severity: 'autofix',
            path: `${shotPath}.speakerCharacterId`,
            code: 'SPEAKER_CHARACTER_ID_INFERRED',
            message: `Shot #${sIdx + 1}: inferred missing speakerCharacterId "${inferredSpeakerId}" from dialogueTurns/shot characters.`,
          });
        }
      }
      if (rawSpeakerId && rawSpeakerId.toLowerCase() !== 'narrator' && !shotCharTokens.has(rawSpeakerId.toLowerCase())) {
        warnings.push({
          severity: 'warning',
          path: `${shotPath}.speakerCharacterId`,
          code: 'MISSING_SPEAKER_CHARACTER_REF',
          message: `Shot #${sIdx + 1}: speakerCharacterId "${rawSpeakerId}" does not match any character in this shot or assetLibrary.characters.`,
        });
      }
      if (Array.isArray(bpContainer.props)) {
        (bpContainer.props as unknown[]).forEach((rawP, pIdx) => {
          if (!rawP || typeof rawP !== 'object' || Array.isArray(rawP)) return;
          const pr = rawP as Record<string, unknown>;
          const rawAttachTarget =
            typeof pr.attachTo === 'string'
              ? pr.attachTo.trim()
              : pr.attachTo && typeof pr.attachTo === 'object' && typeof (pr.attachTo as Record<string, unknown>).characterId === 'string'
                ? String((pr.attachTo as Record<string, unknown>).characterId).trim()
                : '';
          if (rawAttachTarget && !shotCharTokens.has(rawAttachTarget.toLowerCase())) {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.props[${pIdx}].attachTo`,
              code: 'MISSING_PROP_ATTACH_TARGET',
              message: `Shot #${sIdx + 1} Prop #${pIdx + 1}: attachTo target "${rawAttachTarget}" not found among shot characters.`,
            });
          }
        });
      }

      // Validate & clean multi-speaker dialogueTurns[] (strip empty/punctuation-only turns + normalize Devanagari digits)
      if (Array.isArray(bpContainer.dialogueTurns)) {
        const rawTurns = bpContainer.dialogueTurns as unknown[];
        if (rawTurns.length > BLUEPRINT_CONTRACT_BOUNDS.maxDialogueTurns) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.dialogueTurns`,
            code: 'DIALOGUE_TURNS_CAPPED',
            message: `Shot #${sIdx + 1}: ${rawTurns.length} dialogueTurns capped to ${BLUEPRINT_CONTRACT_BOUNDS.maxDialogueTurns}.`,
          });
        }
        const cleanedTurns: unknown[] = [];
        let strippedTurnCount = 0;
        rawTurns.slice(0, BLUEPRINT_CONTRACT_BOUNDS.maxDialogueTurns).forEach((rawTurn, tIdx) => {
          if (!rawTurn || typeof rawTurn !== 'object' || Array.isArray(rawTurn)) return;
          const turn = rawTurn as Record<string, unknown>;
          const tPath = `${shotPath}.dialogueTurns[${tIdx}]`;
          if (isPunctOrEmptyDialogueText(turn.text)) {
            strippedTurnCount += 1;
            return;
          }
          normalizeDevanagariField(turn, 'text', `${tPath}.text`, autoFixes);
          const turnSpeaker =
            typeof turn.speakerId === 'string' && turn.speakerId.trim()
              ? turn.speakerId.trim()
              : typeof turn.speakerCharacterId === 'string' && turn.speakerCharacterId.trim()
                ? turn.speakerCharacterId.trim()
                : '';
          if (turnSpeaker && turnSpeaker.toLowerCase() !== 'narrator' && !shotCharTokens.has(turnSpeaker.toLowerCase())) {
            warnings.push({
              severity: 'warning',
              path: `${tPath}.speakerId`,
              code: 'MISSING_TURN_SPEAKER_REF',
              message: `Shot #${sIdx + 1} dialogueTurns[${tIdx}]: speaker "${turnSpeaker}" does not match any character in this shot.`,
            });
          }
          if (typeof turn.voiceProfile === 'string' && turn.voiceProfile.trim()) {
            const normVp = normalizeVoiceProfileAlias(turn.voiceProfile);
            if (normVp && normVp !== turn.voiceProfile) {
              autoFixes.push({
                severity: 'autofix',
                path: `${tPath}.voiceProfile`,
                code: 'VOICE_PROFILE_NORMALIZED',
                message: `Shot #${sIdx + 1} dialogueTurns[${tIdx}]: normalized voiceProfile "${turn.voiceProfile}" → "${normVp}".`,
              });
              turn.voiceProfile = normVp;
            }
          }
          if (typeof turn.voicePitch === 'number' && Number.isFinite(turn.voicePitch)) {
            turn.voicePitch = clampUnifiedVoicePitch(turn.voicePitch);
          }
          if (typeof turn.voiceRate === 'number' && Number.isFinite(turn.voiceRate)) {
            turn.voiceRate = clampUnifiedVoiceRate(turn.voiceRate);
          }
          cleanedTurns.push(turn);
        });
        if (strippedTurnCount > 0) {
          autoFixes.push({
            severity: 'autofix',
            path: `${shotPath}.dialogueTurns`,
            code: 'EMPTY_DIALOGUE_TURN_STRIPPED',
            message: `Shot #${sIdx + 1}: stripped ${strippedTurnCount} empty or punctuation-only dialogue turn${strippedTurnCount > 1 ? 's' : ''}.`,
          });
        }
        bpContainer.dialogueTurns = cleanedTurns;
      }

      // Soft non-blocking frame-budget warnings (active shapes > 2000 or shadowBlur shapes > 25)
      {
        let shotActiveShapes = 0;
        let shotShadowBlurShapes = 0;
        const addBudget = (list: unknown) => {
          const c = countShapeListBudget(list);
          shotActiveShapes += c.totalShapes;
          shotShadowBlurShapes += c.shadowBlurShapes;
        };
        if (Array.isArray(bpContainer.backgroundShapes) && bpContainer.backgroundShapes.length > 0) {
          addBudget(bpContainer.backgroundShapes);
        } else if (typeof rawBgRef === 'string' && rawBgRef.trim() && bgMap) {
          const bgMatch = findFuzzyRefMatch(normalizeRefSlug(rawBgRef), bgMap);
          const bgEntry = bgMatch ? (bgMap[bgMatch] as Record<string, unknown> | undefined) : undefined;
          if (bgEntry?.backgroundShapes) addBudget(bgEntry.backgroundShapes);
        }
        if (Array.isArray(bpContainer.layers)) {
          for (const rawL of bpContainer.layers) {
            if (rawL && typeof rawL === 'object') addBudget((rawL as Record<string, unknown>).shapes);
          }
        }
        if (Array.isArray(bpContainer.characters)) {
          for (const rawC of bpContainer.characters) {
            if (!rawC || typeof rawC !== 'object') continue;
            const cRec = rawC as Record<string, unknown>;
            const cRef = cRec.assetRef ?? cRec.$ref;
            const libChar =
              typeof cRef === 'string' && cRef.trim() && charMap
                ? (charMap[findFuzzyRefMatch(normalizeRefSlug(cRef), charMap) || ''] as Record<string, unknown> | undefined)
                : undefined;
            const activeShapes =
              (Array.isArray(cRec.customShapes) && cRec.customShapes.length > 0 ? cRec.customShapes : undefined) ??
              (cRec.views && typeof cRec.views === 'object'
                ? ((cRec.views as Record<string, unknown>).front ??
                  (cRec.views as Record<string, unknown>).side ??
                  (cRec.views as Record<string, unknown>).back)
                : undefined) ??
              (Array.isArray(libChar?.customShapes) && libChar.customShapes.length > 0 ? libChar.customShapes : undefined) ??
              (libChar?.views && typeof libChar.views === 'object'
                ? ((libChar.views as Record<string, unknown>).front ??
                  (libChar.views as Record<string, unknown>).side ??
                  (libChar.views as Record<string, unknown>).back)
                : undefined);
            addBudget(activeShapes);
          }
        }
        if (Array.isArray(bpContainer.props)) {
          for (const rawP of bpContainer.props) {
            if (!rawP || typeof rawP !== 'object') continue;
            const pRec = rawP as Record<string, unknown>;
            const pRef = pRec.assetRef ?? pRec.$ref;
            const libProp =
              typeof pRef === 'string' && pRef.trim() && propMap
                ? (propMap[findFuzzyRefMatch(normalizeRefSlug(pRef), propMap) || ''] as Record<string, unknown> | undefined)
                : undefined;
            const activeShapes =
              (Array.isArray(pRec.customShapes) && pRec.customShapes.length > 0 ? pRec.customShapes : undefined) ??
              (pRec.views && typeof pRec.views === 'object'
                ? ((pRec.views as Record<string, unknown>).front ??
                  (pRec.views as Record<string, unknown>).side ??
                  (pRec.views as Record<string, unknown>).back)
                : undefined) ??
              (Array.isArray(libProp?.customShapes) && libProp.customShapes.length > 0 ? libProp.customShapes : undefined) ??
              (libProp?.views && typeof libProp.views === 'object'
                ? ((libProp.views as Record<string, unknown>).front ??
                  (libProp.views as Record<string, unknown>).side ??
                  (libProp.views as Record<string, unknown>).back)
                : undefined);
            addBudget(activeShapes);
          }
        }
        stats.maxShotActiveShapes = Math.max(stats.maxShotActiveShapes, shotActiveShapes);
        stats.maxShotShadowBlurShapes = Math.max(stats.maxShotShadowBlurShapes, shotShadowBlurShapes);
        if (shotActiveShapes > BLUEPRINT_CONTRACT_BOUNDS.softWarnActiveFrameShapes) {
          warnings.push({
            severity: 'warning',
            path: shotPath,
            code: 'FRAME_SHAPE_BUDGET_HIGH',
            message: `Shot #${sIdx + 1}: ${shotActiveShapes} active frame shapes (soft target ≤ ${BLUEPRINT_CONTRACT_BOUNDS.softWarnActiveFrameShapes} for smooth 30fps export; blueprint will still render).`,
          });
        }
        if (shotShadowBlurShapes > BLUEPRINT_CONTRACT_BOUNDS.softWarnShadowBlurShapes) {
          warnings.push({
            severity: 'warning',
            path: shotPath,
            code: 'SHADOW_BLUR_BUDGET_HIGH',
            message: `Shot #${sIdx + 1}: ${shotShadowBlurShapes} shapes use shadowBlur (soft target ≤ ${BLUEPRINT_CONTRACT_BOUNDS.softWarnShadowBlurShapes} for fast Canvas2D rasterization; blueprint will still render).`,
          });
        }
      }

      // Post-merge backgroundShapes overflow warning (shot-level shapes take priority; excess library shapes are trimmed)
      {
        const bgRefRaw = String(bpContainer.backgroundAssetRef || bpContainer.backgroundRef || '').trim();
        const libBgRec =
          bgRefRaw &&
          root.assetLibrary &&
          typeof root.assetLibrary === 'object' &&
          !Array.isArray(root.assetLibrary)
            ? ((root.assetLibrary as Record<string, unknown>).backgrounds as Record<string, unknown> | undefined)?.[bgRefRaw]
            : undefined;
        const libBgCount =
          libBgRec && typeof libBgRec === 'object' && Array.isArray((libBgRec as Record<string, unknown>).backgroundShapes)
            ? ((libBgRec as Record<string, unknown>).backgroundShapes as unknown[]).length
            : 0;
        const shotBgCount = Array.isArray(bpContainer.backgroundShapes) ? bpContainer.backgroundShapes.length : 0;
        if (libBgCount > 0 && libBgCount + shotBgCount > BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.backgroundShapes`,
            code: 'BG_SHAPES_MERGED_CAPPED',
            message: `Shot #${sIdx + 1}: merged backgroundShapes (${libBgCount} from "${bgRefRaw}" + ${shotBgCount} on shot = ${libBgCount + shotBgCount}) exceeds ${BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes}; shot shapes take priority and overflow asset shapes are trimmed.`,
          });
        }
        // Check stage-space `path` shapes whose absolute Y coordinates extend above the top canvas edge (`baseY + localY < -1`)
        if (Array.isArray(bpContainer.backgroundShapes)) {
          for (let shIdx = 0; shIdx < bpContainer.backgroundShapes.length; shIdx++) {
            const rawSh = bpContainer.backgroundShapes[shIdx];
            if (!rawSh || typeof rawSh !== 'object' || Array.isArray(rawSh)) continue;
            const sh = rawSh as Record<string, unknown>;
            const k = String(sh.kind || sh.type || (sh.d ? 'path' : '')).toLowerCase();
            if (k !== 'path' || typeof sh.d !== 'string' || !sh.d.trim()) continue;
            const baseY = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : 0;
            const cmdMatches = sh.d.match(/[MLQTCS]\s*[^MLQTCSZ]+/gi) || [];
            let hasAbsNegY = baseY < -1;
            if (!hasAbsNegY) {
              for (const seg of cmdMatches) {
                const nums = seg.slice(1).match(/-?\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite) || [];
                for (let ni = 1; ni < nums.length; ni += 2) {
                  if (baseY + nums[ni] < -1) {
                    hasAbsNegY = true;
                    break;
                  }
                }
                if (hasAbsNegY) break;
              }
            }
            if (hasAbsNegY) {
              warnings.push({
                severity: 'warning',
                path: `${shotPath}.backgroundShapes[${shIdx}].d`,
                code: 'BG_PATH_NEGATIVE_Y',
                message: `Shot #${sIdx + 1} background path #${shIdx + 1}: path Y extends above the canvas (y < 0). Keep stage-space path Y coordinates >= 0.`,
              });
            }
          }
        }
      }

      // Character semantic conflict guards (non-blocking warnings so authored overrides remain testable)
      if (Array.isArray(bpContainer.characters)) {
        const assetCharsMap =
          root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
            ? ((root.assetLibrary as Record<string, unknown>).characters as Record<string, unknown> | undefined)
            : undefined;
        for (let cIdx = 0; cIdx < bpContainer.characters.length; cIdx++) {
          const rawC = bpContainer.characters[cIdx];
          if (!rawC || typeof rawC !== 'object' || Array.isArray(rawC)) continue;
          const cRec = rawC as Record<string, unknown>;
          const refKey = String(cRec.assetRef || cRec.characterId || '').trim();
          const libChar =
            refKey && assetCharsMap && typeof assetCharsMap[refKey] === 'object'
              ? (assetCharsMap[refKey] as Record<string, unknown>)
              : undefined;
          const cLabel = String(cRec.name || libChar?.name || cRec.characterId || cRec.id || `#${cIdx + 1}`).trim();
          const expr = String(cRec.expression || '').trim().toLowerCase();
          const facialExpr = String(cRec.facialExpression || '').trim().toLowerCase();
          if (expr && facialExpr && expr !== facialExpr) {
            const calmGroup = new Set(['calm', 'neutral', 'serious', 'thinking', 'focused', 'confident']);
            const joyGroup = new Set(['happy', 'laughing']);
            const negGroup = new Set(['angry', 'sad']);
            const shockGroup = new Set(['shocked', 'surprised']);
            const isContradictory =
              (negGroup.has(expr) && (joyGroup.has(facialExpr) || calmGroup.has(facialExpr) || shockGroup.has(facialExpr))) ||
              (negGroup.has(facialExpr) && (joyGroup.has(expr) || calmGroup.has(expr) || shockGroup.has(expr))) ||
              (expr === 'calm' && (joyGroup.has(facialExpr) && facialExpr === 'laughing' || shockGroup.has(facialExpr))) ||
              (expr === 'serious' && joyGroup.has(facialExpr)) ||
              (expr === 'thinking' && (facialExpr === 'laughing' || facialExpr === 'shocked')) ||
              (expr === 'happy' && (facialExpr === 'neutral' || shockGroup.has(facialExpr))) ||
              (expr === 'confident' && (facialExpr === 'laughing' || shockGroup.has(facialExpr)));
            if (isContradictory) {
              warnings.push({
                severity: 'warning',
                path: `${shotPath}.characters[${cIdx}]`,
                code: 'CHAR_EXPRESSION_CONFLICT',
                message: `Shot #${sIdx + 1} "${cLabel}": expression="${expr}" conflicts with facialExpression="${facialExpr}" (facialExpression takes precedence).`,
              });
            }
          }
          const pose = String(cRec.pose || '').trim().toLowerCase();
          const action = String(cRec.action || '').trim().toLowerCase();
          if (
            (pose === 'seated' && ['flying', 'walking', 'running', 'swimming', 'jumping'].includes(action)) ||
            (pose === 'meditating' && ['flying', 'walking', 'running', 'swimming', 'driving', 'jumping'].includes(action))
          ) {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.characters[${cIdx}]`,
              code: 'CHAR_POSE_ACTION_CONFLICT',
              message: `Shot #${sIdx + 1} "${cLabel}": pose="${pose}" conflicts with action="${action}" — verify intended staging.`,
            });
          }
          const facing = String(cRec.facing || '').trim().toLowerCase();
          if (pose === 'back_view' && facing && facing !== 'back') {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.characters[${cIdx}]`,
              code: 'CHAR_BACK_VIEW_FACING_CONFLICT',
              message: `Shot #${sIdx + 1} "${cLabel}": pose="back_view" conflicts with facing="${facing}".`,
            });
          }
        }
      }

      // Prop attachTo / trajectory sanity guards
      if (Array.isArray(bpContainer.props)) {
        const largeVehicleOrStructureRe = /\b(bike|motorcycle|scooter|car|suv|truck|bus|van|train|boat|ship|yacht|rath|chariot|carriage|wagon|house|building|temple|mandir|tree|mountain|cliff)\b/i;
        const immovableWorldPropRe = /\b(tree|house|building|temple|mandir|mountain|cliff|river|lake|pond|ocean)\b/i;
        for (let pIdx = 0; pIdx < bpContainer.props.length; pIdx++) {
          const rawP = bpContainer.props[pIdx];
          if (!rawP || typeof rawP !== 'object' || Array.isArray(rawP)) continue;
          const pRec = rawP as Record<string, unknown>;
          const pMeta = `${String(pRec.type || '')} ${String(pRec.id || '')} ${String(pRec.propId || '')} ${String(pRec.label || '')}`
            .toLowerCase()
            .replace(/[_-]+/g, ' ');
          const attach = pRec.attachTo;
          if (attach && typeof attach === 'object' && !Array.isArray(attach)) {
            const sock = String((attach as Record<string, unknown>).socket || 'rightHandSocket');
            if ((sock === 'leftHandSocket' || sock === 'rightHandSocket') && largeVehicleOrStructureRe.test(pMeta)) {
              warnings.push({
                severity: 'warning',
                path: `${shotPath}.props[${pIdx}].attachTo`,
                code: 'PROP_HAND_SOCKET_LARGE_OBJECT',
                message: `Shot #${sIdx + 1} prop "${pRec.type || pRec.id || pIdx + 1}": large object attached to "${sock}" will shrink to hand size.`,
              });
            }
          }
          if (pRec.trajectory && typeof pRec.trajectory === 'object' && immovableWorldPropRe.test(pMeta)) {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.props[${pIdx}].trajectory`,
              code: 'PROP_TRAJECTORY_IMMOVABLE',
              message: `Shot #${sIdx + 1} prop "${pRec.type || pRec.id || pIdx + 1}": projectile trajectory on a static world object may look unnatural.`,
            });
          }
        }
      }

      // Extreme camera zoom-swing strobe check
      if (Array.isArray(bpContainer.cameraKeyframes) && bpContainer.cameraKeyframes.length >= 2) {
        const sortedKfs = (bpContainer.cameraKeyframes as Array<Record<string, unknown>>)
          .filter((k) => k && typeof k === 'object' && typeof k.t === 'number' && typeof k.zoom === 'number')
          .sort((a, b) => (a.t as number) - (b.t as number));
        for (let k = 1; k < sortedKfs.length; k++) {
          const dt = (sortedKfs[k].t as number) - (sortedKfs[k - 1].t as number);
          const dz = Math.abs((sortedKfs[k].zoom as number) - (sortedKfs[k - 1].zoom as number));
          if (dt <= 0.15 && dz >= 2.0) {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.cameraKeyframes`,
              code: 'CAMERA_KEYFRAMES_EXTREME_SWING',
              message: `Shot #${sIdx + 1}: cameraKeyframes swing zoom by ${dz.toFixed(1)}x within dt=${dt.toFixed(2)} — may cause strobe/motion sickness.`,
            });
            break;
          }
        }
      }

      // High total particle density advisory
      if (Array.isArray(bpContainer.particleEmitters) && bpContainer.particleEmitters.length > 0) {
        const totalShotParticles = (bpContainer.particleEmitters as Array<Record<string, unknown>>).reduce(
          (sum, em) => sum + (em && typeof em === 'object' ? Math.max(0, Number(em.count ?? em.rate ?? 18) || 0) : 0),
          0,
        );
        if (totalShotParticles > 800) {
          warnings.push({
            severity: 'warning',
            path: `${shotPath}.particleEmitters`,
            code: 'PARTICLE_DENSITY_HIGH',
            message: `Shot #${sIdx + 1}: ${totalShotParticles} total particles across emitters (renderer adaptively strides above 900/layer for smooth playback).`,
          });
        }
      }

      // High dialogueTurns count advisory
      if (Array.isArray(bpContainer.dialogueTurns) && bpContainer.dialogueTurns.length >= 25) {
        warnings.push({
          severity: 'warning',
          path: `${shotPath}.dialogueTurns`,
          code: 'SHOT_DIALOGUE_TURNS_HIGH',
          message: `Shot #${sIdx + 1}: ${bpContainer.dialogueTurns.length} dialogueTurns in one shot — consider splitting into shorter shots for smoother TTS generation & pacing.`,
        });
      }

      if (Array.isArray(shot.wordTriggers) && shot.wordTriggers.length > 0) {
        webgl3dStats.wordTriggerCount =
          (webgl3dStats.wordTriggerCount ?? 0) +
          Math.min(shot.wordTriggers.length, OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT);
      }

      // Strict additive webgl3d / scene3d structural validator
      const rawWebgl3d = bpContainer.webgl3d !== undefined ? bpContainer.webgl3d : bpContainer.scene3d;
      if (rawWebgl3d !== undefined) {
        const cfgField = bpContainer.webgl3d !== undefined ? 'webgl3d' : 'scene3d';
        const rootLib =
          root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
            ? (root.assetLibrary as Record<string, unknown>)
            : null;
        const models3dMap =
          rootLib?.models3d && typeof rootLib.models3d === 'object' && !Array.isArray(rootLib.models3d)
            ? (rootLib.models3d as Record<string, unknown>)
            : undefined;
        const mediaMap =
          rootLib?.media && typeof rootLib.media === 'object' && !Array.isArray(rootLib.media)
            ? (rootLib.media as Record<string, unknown>)
            : undefined;
        const wDiags: Webgl3dValidationDiagnostic[] = [];
        validateWebgl3dShotConfig(rawWebgl3d, `${shotPath}.${cfgField}`, wDiags, {
          models3dMap,
          assetLibraryMedia: mediaMap,
          aspectRatio: stats.detectedAspectRatio,
          statsAcc: webgl3dStats,
        });
        for (const d of wDiags) {
          if (d.severity === 'error') errors.push(d);
          else warnings.push(d);
        }
      }

      return shot;
    });
  }

  // 5b. Audio Configuration Conflict, Missing-Upload & Voice-Gender Mismatch Guards
  if (root.audio && typeof root.audio === 'object' && !Array.isArray(root.audio)) {
    const audioRec = root.audio as Record<string, unknown>;
    const rawBgmMode = String(audioRec.bgmMode || '').trim().toLowerCase();
    if (audioRec.bgmEnabled === true && rawBgmMode === 'none') {
      audioRec.bgmEnabled = false;
      autoFixes.push({
        severity: 'autofix',
        path: '$.audio.bgmEnabled',
        code: 'AUDIO_BGM_MODE_NONE_CONFLICT',
        message: 'audio.bgmEnabled was true while audio.bgmMode is "none" — set bgmEnabled to false.',
      });
    }
    if (rawBgmMode === 'upload_bgm' && audioRec.bgmEnabled !== false) {
      warnings.push({
        severity: 'warning',
        path: '$.audio.bgmMode',
        code: 'AUDIO_UPLOAD_BGM_REMINDER',
        message: 'audio.bgmMode is "upload_bgm" — upload a custom MP3/WAV track in Studio before exporting, otherwise video exports without BGM.',
      });
    }
    if (audioRec.sfxEvents !== undefined) {
      if (!Array.isArray(audioRec.sfxEvents)) {
        warnings.push({
          severity: 'warning',
          path: '$.audio.sfxEvents',
          code: 'AUDIO_INVALID_SFX_EVENTS',
          message: 'audio.sfxEvents must be an array of { kind, atSec?/atT?/atWord?, volume? }.',
        });
      } else if (audioRec.sfxEvents.length > 64) {
        warnings.push({
          severity: 'warning',
          path: '$.audio.sfxEvents',
          code: 'AUDIO_SFX_EVENTS_CAP',
          message: `audio.sfxEvents count (${audioRec.sfxEvents.length}) exceeds cap of 64; extras are skipped.`,
        });
      }
    }
    if (audioRec.ducking !== undefined && audioRec.ducking !== null) {
      if (typeof audioRec.ducking !== 'object' || Array.isArray(audioRec.ducking)) {
        warnings.push({
          severity: 'warning',
          path: '$.audio.ducking',
          code: 'AUDIO_INVALID_DUCKING',
          message: 'audio.ducking must be an object with optional bgmSpeechGain, bgmPauseGain, sfxSpeechGain (0..1).',
        });
      } else {
        const duckObj = audioRec.ducking as Record<string, unknown>;
        for (const dk of ['bgmSpeechGain', 'bgmPauseGain', 'sfxSpeechGain'] as const) {
          const dv = duckObj[dk];
          if (dv !== undefined && (typeof dv !== 'number' || !Number.isFinite(dv) || dv < 0 || dv > 1)) {
            warnings.push({
              severity: 'warning',
              path: `$.audio.ducking.${dk}`,
              code: 'AUDIO_DUCKING_RANGE',
              message: `audio.ducking.${dk} (${String(dv)}) clamped to 0..1.`,
            });
          }
        }
      }
    }
    if (
      audioRec.ambientBed !== undefined &&
      audioRec.ambientBed !== null &&
      typeof audioRec.ambientBed === 'object' &&
      !Array.isArray(audioRec.ambientBed)
    ) {
      const bedObj = audioRec.ambientBed as Record<string, unknown>;
      if (
        bedObj.volume !== undefined &&
        (typeof bedObj.volume !== 'number' || !Number.isFinite(bedObj.volume) || bedObj.volume < 0 || bedObj.volume > 0.6)
      ) {
        warnings.push({
          severity: 'warning',
          path: '$.audio.ambientBed.volume',
          code: 'AUDIO_AMBIENT_RANGE',
          message: `audio.ambientBed.volume (${String(bedObj.volume)}) clamped to 0..0.6.`,
        });
      }
      if (
        bedObj.filterHz !== undefined &&
        (typeof bedObj.filterHz !== 'number' || !Number.isFinite(bedObj.filterHz) || bedObj.filterHz < 80 || bedObj.filterHz > 8000)
      ) {
        warnings.push({
          severity: 'warning',
          path: '$.audio.ambientBed.filterHz',
          code: 'AUDIO_AMBIENT_RANGE',
          message: `audio.ambientBed.filterHz (${String(bedObj.filterHz)}) clamped to 80..8000.`,
        });
      }
    }
    const rawVoiceMode = String(audioRec.voiceMode || '').trim().toLowerCase();
    const femaleDefaultToMaleHint: Record<string, string> = {
      mr_marathi: 'mr_manohar_male',
      gu_gujarati: 'gu_niranjan_male',
      bn_bengali: 'bn_bashkar_male',
      en_neerja_india: 'en_prabhat_male',
      hi_swara_natural: 'hi_madhur_male',
    };
    const suggestedMaleVoice = femaleDefaultToMaleHint[rawVoiceMode];
    if (suggestedMaleVoice && Array.isArray(root.shots) && root.shots.length > 0) {
      const libChars =
        root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
          ? ((root.assetLibrary as Record<string, unknown>).characters as Record<string, unknown> | undefined)
          : undefined;
      const speakerIds = new Set<string>();
      for (const sh of root.shots) {
        if (!sh || typeof sh !== 'object') continue;
        const sr = sh as Record<string, unknown>;
        if (typeof sr.speakerCharacterId === 'string' && sr.speakerCharacterId.trim()) {
          speakerIds.add(sr.speakerCharacterId.trim());
        }
        if (Array.isArray(sr.dialogueTurns)) {
          for (const dt of sr.dialogueTurns) {
            if (dt && typeof dt === 'object' && typeof (dt as Record<string, unknown>).speakerCharacterId === 'string') {
              const sid = String((dt as Record<string, unknown>).speakerCharacterId).trim();
              if (sid) speakerIds.add(sid);
            }
          }
        }
      }
      if (speakerIds.size === 1 && libChars) {
        const onlyId = Array.from(speakerIds)[0];
        const ch = libChars[onlyId];
        if (ch && typeof ch === 'object') {
          const vp = String((ch as Record<string, unknown>).voiceProfile || '').toLowerCase();
          const g = String((ch as Record<string, unknown>).gender || '').toLowerCase();
          if (g === 'male' || vp.startsWith('male_')) {
            warnings.push({
              severity: 'warning',
              path: '$.audio.voiceMode',
              code: 'AUDIO_VOICE_CHARACTER_GENDER_MISMATCH',
              message: `voiceMode "${rawVoiceMode}" is female, while the only speaking character "${onlyId}" is male — consider "${suggestedMaleVoice}".`,
            });
          }
        }
      }
    }
  }

  // 6. Stale Template Preset & BGM Mismatch Guard (non-blocking warning with one-click switch suggestion)
  let staleTemplateMismatch: StaleTemplateMismatchInfo | undefined;
  {
    const rawVisualPreset = String(root.visualPreset || root.preset || '').trim().toLowerCase();
    const rawAudioObj =
      root.audio && typeof root.audio === 'object' && !Array.isArray(root.audio)
        ? (root.audio as Record<string, unknown>)
        : undefined;
    const rawBgmMode = String(rawAudioObj?.bgmMode || '').trim().toLowerCase();
    const rawStyleObj =
      root.style && typeof root.style === 'object' && !Array.isArray(root.style)
        ? (root.style as Record<string, unknown>)
        : undefined;
    const styleSignal = `${String(rawStyleObj?.id || '')} ${String(rawStyleObj?.name || '')}`.trim();
    const topicSignal = `${String(root.topic || '')} ${String(root.title || '')} ${String(root.presetName || '')}`.trim();
    const rawShotSample = Array.isArray(root.shots)
      ? root.shots.slice(0, 3)
      : Array.isArray(root.scenes)
        ? root.scenes.slice(0, 3)
        : [];
    const shotTextSample = rawShotSample
      .map((sh) => {
        if (!sh || typeof sh !== 'object') return '';
        const r = sh as Record<string, unknown>;
        return `${String(r.narration || '')} ${String(r.caption || r.captionText || '')} ${String(r.title || '')}`;
      })
      .join(' ');
    const combinedSignal = `${styleSignal} ${topicSignal} ${shotTextSample}`.toLowerCase();

    const hasVedicPresetOrBgm =
      rawVisualPreset === 'vedic_astrology' || rawBgmMode === 'vedic_tanpura';
    const hasGenuineVedicContent =
      /(vedic|jyotish|kundal|astrolog|horoscope|shani|rahu|ketu|mangal|guru\b|nakshatra|panchang|mantra|shiva|krishna|ramayan|mahabharat|hanuman|ganesh|temple|mandir|aarti|puja|dharma|gita|puran|rishi|acharya|brahma|vishnu|devi|durga|lakshmi|saraswati|devotional|spiritual|ज्योतिष|कुंडली|शनि|राहु|केतु|मंदिर|मंत्र|ध्यान|शिव|कृष्ण|राम|हनुमान|पूजा|वेद|पुराण)/i.test(
        combinedSignal,
      );

    if (hasVedicPresetOrBgm && !hasGenuineVedicContent && combinedSignal.trim().length >= 4) {
      let detectedGenre = '';
      let suggestedVisualPreset: StaleTemplateMismatchInfo['suggestedVisualPreset'] = 'storytelling';
      let suggestedBgmMode: StaleTemplateMismatchInfo['suggestedBgmMode'] = 'cinematic_rise';

      if (
        /(tactical|fps|shooter|combat|battle|warfare|soldier|rifle|gun|ammo|sniper|squad|commando|military|stealth|mission|tank|helicopter|muzzle|zombie|hp\s*bar|warzone|pubg|bgmi|valorant|cod\b)/i.test(
          combinedSignal,
        )
      ) {
        detectedGenre = 'Tactical / Action / Gaming';
        suggestedVisualPreset = 'storytelling';
        suggestedBgmMode = 'mystery_suspense';
      } else if (
        /(cyberpunk|sci[- ]?fi|gaming|esports|mech|neon|hacker|coding|developer|software|algorithm|ai\s+tool|robot|futuristic|spacecraft|tech)/i.test(
          combinedSignal,
        )
      ) {
        detectedGenre = 'Tech / Sci-Fi / Gaming';
        suggestedVisualPreset = 'educational';
        suggestedBgmMode = 'tech_cyber';
      } else if (
        /(finance|stock|crypto|invest|trading|money|business|startup|saas|marketing|economy|corporate|revenue|wealth\s+strategy)/i.test(
          combinedSignal,
        )
      ) {
        detectedGenre = 'Finance / Business';
        suggestedVisualPreset = 'finance_facts';
        suggestedBgmMode = 'corporate_news';
      } else if (
        /(motivation|discipline|fitness|workout|gym|mindset|success|hustle|grind|athlete|sports)/i.test(
          combinedSignal,
        )
      ) {
        detectedGenre = 'Motivation / Sports';
        suggestedVisualPreset = 'motivation';
        suggestedBgmMode = 'cinematic_rise';
      } else if (
        /(cartoon|anime|comedy|kids|science|physics|biology|history|documentary|explainer|tutorial|mystery|thriller|noir|horror|detective)/i.test(
          combinedSignal,
        ) ||
        (styleSignal.length > 0 && !/(vedic|astro|spiritual|temple|cosmic)/i.test(styleSignal))
      ) {
        detectedGenre = /(mystery|thriller|noir|horror|detective)/i.test(combinedSignal)
          ? 'Mystery / Thriller'
          : 'Non-Vedic Story / Explainer';
        suggestedVisualPreset = /(science|physics|biology|explainer|tutorial)/i.test(combinedSignal)
          ? 'educational'
          : 'storytelling';
        suggestedBgmMode = /(mystery|thriller|noir|horror|detective)/i.test(combinedSignal)
          ? 'mystery_suspense'
          : 'cinematic_rise';
      }

      if (detectedGenre) {
        const staleParts: string[] = [];
        if (rawVisualPreset === 'vedic_astrology') staleParts.push('visualPreset: "vedic_astrology"');
        if (rawBgmMode === 'vedic_tanpura') staleParts.push('bgmMode: "vedic_tanpura"');
        const message = `Stale Vedic template leak detected (${staleParts.join(' & ')}) inside a "${detectedGenre}" blueprint — switch theme to "${suggestedVisualPreset}" & BGM to "${suggestedBgmMode}" before exporting.`;
        staleTemplateMismatch = {
          detectedGenre,
          ...(rawVisualPreset === 'vedic_astrology' ? { staleVisualPreset: rawVisualPreset } : {}),
          ...(rawBgmMode === 'vedic_tanpura' ? { staleBgmMode: rawBgmMode } : {}),
          suggestedVisualPreset,
          suggestedBgmMode,
          message,
        };
        warnings.push({
          severity: 'warning',
          path: rawBgmMode === 'vedic_tanpura' ? '$.audio.bgmMode' : '$.visualPreset',
          code: 'STALE_TEMPLATE_PRESET_MISMATCH',
          message,
        });
      }
    }
  }

  // 6b. Narration / dialogue script language vs. selected TTS voice mismatch guard
  {
    const rawAudioObj =
      root.audio && typeof root.audio === 'object' && !Array.isArray(root.audio)
        ? (root.audio as Record<string, unknown>)
        : undefined;
    const effectiveVoiceMode = String(
      options?.linterContext?.voiceMode ??
        rawAudioObj?.voiceMode ??
        root.voiceMode ??
        '',
    ).trim();
    const effectiveBrandLang = String(
      options?.linterContext?.brandLanguage ??
        root.language ??
        '',
    ).trim();
    const allShotsArr = Array.isArray(root.shots)
      ? root.shots
      : Array.isArray(root.scenes)
        ? root.scenes
        : [];
    const spokenChunks: string[] = [];
    if (typeof root.narration === 'string' && root.narration.trim()) {
      spokenChunks.push(root.narration.trim());
    }
    for (const rawS of allShotsArr) {
      if (!rawS || typeof rawS !== 'object' || Array.isArray(rawS)) continue;
      const sr = rawS as Record<string, unknown>;
      for (const fk of ['narration', 'elevenlabs_script', 'dialogue'] as const) {
        if (typeof sr[fk] === 'string' && (sr[fk] as string).trim()) {
          spokenChunks.push((sr[fk] as string).trim());
        }
      }
      if (Array.isArray(sr.dialogueTurns)) {
        for (const t of sr.dialogueTurns) {
          if (t && typeof t === 'object' && typeof (t as Record<string, unknown>).text === 'string') {
            spokenChunks.push(String((t as Record<string, unknown>).text).trim());
          }
        }
      }
    }
    const combinedSpoken = spokenChunks.join(' ').trim();
    if (combinedSpoken.length >= 12) {
      const devanagariCount = (combinedSpoken.match(/[\u0900-\u097F]/g) || []).length;
      const latinCount = (combinedSpoken.match(/[A-Za-z]/g) || []).length;
      const totalLetters = devanagariCount + latinCount;
      const isEnglishVoice =
        /^en(?:[-_]|$)/i.test(effectiveVoiceMode) ||
        /\b(en-US|en-GB|en_us|en_gb|english_)\b/i.test(effectiveVoiceMode) ||
        (!effectiveVoiceMode && /^en(?:[-_]|$)|english/i.test(effectiveBrandLang));
      const isHindiVoice =
        /^hi(?:[-_]|$)/i.test(effectiveVoiceMode) ||
        /\b(hi-IN|hi_in|hi_madhur|hi_swara|hi_kavya|hi_vikram|hi_acharya|hi_dialogue)\b/i.test(effectiveVoiceMode);
      const hasEnglishStopwords =
        /\b(the|and|with|your|this|that|from|will|have|into|about|which|their|when|where|here|today|how|why|what|for|are)\b/i.test(
          combinedSpoken,
        );
      if (
        isEnglishVoice &&
        devanagariCount >= 8 &&
        totalLetters > 0 &&
        devanagariCount / totalLetters >= 0.65
      ) {
        warnings.push({
          severity: 'warning',
          path: '$.audio.voiceMode',
          code: 'VOICE_LANGUAGE_MISMATCH',
          message: `Hindi Devanagari narration/dialogue detected while an English TTS voice/language ("${effectiveVoiceMode || effectiveBrandLang}") is selected — switch to a Hindi voice (e.g. hi_madhur_male / hi_swara_natural) for natural pronunciation.`,
        });
      } else if (
        isHindiVoice &&
        devanagariCount === 0 &&
        latinCount >= 18 &&
        hasEnglishStopwords
      ) {
        warnings.push({
          severity: 'warning',
          path: '$.audio.voiceMode',
          code: 'VOICE_LANGUAGE_MISMATCH',
          message: `English narration/dialogue detected while a Hindi TTS voice ("${effectiveVoiceMode}") is selected — switch to an English voice or Hindi script before exporting.`,
        });
      }
    }
  }

  // Smart non-blocking quality audits (helps users spot common AI-generated blueprint pitfalls early)
  {
    const assetLibCharsRaw =
      root.assetLibrary &&
      typeof root.assetLibrary === 'object' &&
      !Array.isArray(root.assetLibrary) &&
      (root.assetLibrary as Record<string, unknown>).characters &&
      typeof (root.assetLibrary as Record<string, unknown>).characters === 'object' &&
      !Array.isArray((root.assetLibrary as Record<string, unknown>).characters)
        ? ((root.assetLibrary as Record<string, unknown>).characters as Record<string, unknown>)
        : {};
    const auditShotsArr = Array.isArray(root.shots)
      ? root.shots
      : Array.isArray(root.scenes)
        ? root.scenes
        : [];

    // 1. Custom character facial partRole check (eyes buried in decor / mouth buried in head)
    const checkedCharIds = new Set<string>();
    const inspectCharFaceRoles = (
      charId: string,
      charObj: Record<string, unknown>,
      path: string,
    ) => {
      if (checkedCharIds.has(charId)) return;
      if (String(charObj.style || '').toLowerCase() !== 'custom') return;
      const shapes = Array.isArray(charObj.customShapes) ? charObj.customShapes : [];
      if (shapes.length === 0) return;
      checkedCharIds.add(charId);

      const hasEyesRole = shapes.some(
        (s) => s && typeof s === 'object' && String((s as Record<string, unknown>).partRole || '') === 'eyes',
      );
      const hasMouthRole = shapes.some(
        (s) => s && typeof s === 'object' && String((s as Record<string, unknown>).partRole || '') === 'mouth',
      );

      if (!hasEyesRole) {
        const decorEyeCandidates = shapes.filter((raw) => {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
          const s = raw as Record<string, unknown>;
          if (String(s.partRole || '') !== 'decor') return false;
          const kind = String(s.kind || '');
          if (kind !== 'circle' && kind !== 'ellipse') return false;
          const r =
            kind === 'circle'
              ? Number(s.r ?? 0)
              : Math.max(Number(s.rx ?? 0), Number(s.ry ?? 0));
          const cx = Number(s.cx ?? s.x ?? NaN);
          return Number.isFinite(cx) && Math.abs(cx) >= 3 && Math.abs(cx) <= 26 && r > 0 && r <= 12;
        });
        let foundMirroredEyePair = false;
        for (let i = 0; i < decorEyeCandidates.length; i++) {
          const a = decorEyeCandidates[i] as Record<string, unknown>;
          const ax = Number(a.cx ?? a.x ?? 0);
          const ay = Number(a.cy ?? a.y ?? 0);
          for (let j = i + 1; j < decorEyeCandidates.length; j++) {
            const b = decorEyeCandidates[j] as Record<string, unknown>;
            const bx = Number(b.cx ?? b.x ?? 0);
            const by = Number(b.cy ?? b.y ?? 0);
            if (ax * bx < 0 && Math.abs(Math.abs(ax) - Math.abs(bx)) <= 3 && Math.abs(ay - by) <= 4) {
              foundMirroredEyePair = true;
              break;
            }
          }
          if (foundMirroredEyePair) break;
        }
        if (foundMirroredEyePair) {
          warnings.push({
            severity: 'warning',
            path: `${path}.customShapes`,
            code: 'FACE_PARTS_IN_DECOR',
            message: `Character "${charId}" appears to place eye shapes under partRole "decor" instead of "eyes" — blinking and eye expressions will not animate until tagged partRole:"eyes".`,
          });
        }
      }

      if (!hasMouthRole) {
        const hasMouthInHead = shapes.some((raw) => {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
          const s = raw as Record<string, unknown>;
          if (String(s.partRole || '') !== 'head') return false;
          const kind = String(s.kind || '');
          if (kind === 'line') {
            const x1 = Number(s.x1 ?? NaN);
            const y1 = Number(s.y1 ?? NaN);
            const x2 = Number(s.x2 ?? NaN);
            const y2 = Number(s.y2 ?? NaN);
            if (![x1, y1, x2, y2].every(Number.isFinite)) return false;
            const spanX = Math.abs(x2 - x1);
            const spanY = Math.abs(y2 - y1);
            const midX = (x1 + x2) * 0.5;
            const midY = (y1 + y2) * 0.5;
            return Math.abs(midX) <= 6 && spanX >= 5 && spanX <= 26 && spanY <= 6 && midY >= -28 && midY <= 12;
          }
          return false;
        });
        if (hasMouthInHead) {
          warnings.push({
            severity: 'warning',
            path: `${path}.customShapes`,
            code: 'FACE_PARTS_IN_DECOR',
            message: `Character "${charId}" has a mouth-like line inside partRole "head" without a dedicated partRole:"mouth" — lip-sync will not animate that line until it is tagged partRole:"mouth".`,
          });
        }
      }
    };

    for (const [charKey, charVal] of Object.entries(assetLibCharsRaw)) {
      if (charVal && typeof charVal === 'object' && !Array.isArray(charVal)) {
        inspectCharFaceRoles(charKey, charVal as Record<string, unknown>, `$.assetLibrary.characters.${charKey}`);
      }
    }

    // Helpers for letterbox detection
    const isNearBlackFill = (val: unknown): boolean => {
      if (typeof val !== 'string') return false;
      const hex = val.trim().toLowerCase();
      if (hex === '#000' || hex === '#000000' || hex === 'black') return true;
      const m = hex.match(/^#([0-9a-f]{6})$/);
      if (!m) return false;
      const r = parseInt(m[1].slice(0, 2), 16);
      const g = parseInt(m[1].slice(2, 4), 16);
      const b = parseInt(m[1].slice(4, 6), 16);
      return r <= 24 && g <= 24 && b <= 24;
    };

    const kfSignatureCounts = new Map<string, string[]>();

    for (let si = 0; si < auditShotsArr.length; si++) {
      const rawS = auditShotsArr[si];
      if (!rawS || typeof rawS !== 'object' || Array.isArray(rawS)) continue;
      const shot = rawS as Record<string, unknown>;
      const shotLabel = String(shot.shotId || `shot_${si + 1}`);
      const shotPath = `$.shots[${si}]`;

      // 2. Camera keyframe direction conflict + copy-paste detection
      const kfs = Array.isArray(shot.cameraKeyframes) ? shot.cameraKeyframes : [];
      if (kfs.length >= 2) {
        const first = kfs[0] as Record<string, unknown> | undefined;
        const last = kfs[kfs.length - 1] as Record<string, unknown> | undefined;
        const firstZoom = Number(first?.zoom);
        const lastZoom = Number(last?.zoom);
        const camMove = String(shot.cameraMove || '').trim().toLowerCase();
        if (Number.isFinite(firstZoom) && Number.isFinite(lastZoom) && camMove) {
          if (/zoom_out/.test(camMove) && lastZoom > firstZoom + 0.03) {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.cameraKeyframes`,
              code: 'CAMERA_KEYFRAMES_CONFLICT',
              message: `${shotLabel}: cameraMove "${camMove}" conflicts with cameraKeyframes zooming IN (${firstZoom.toFixed(2)} → ${lastZoom.toFixed(2)}).`,
            });
          } else if (/^zoom_in(?:_|$)/.test(camMove) && lastZoom < firstZoom - 0.03) {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.cameraKeyframes`,
              code: 'CAMERA_KEYFRAMES_CONFLICT',
              message: `${shotLabel}: cameraMove "${camMove}" conflicts with cameraKeyframes zooming OUT (${firstZoom.toFixed(2)} → ${lastZoom.toFixed(2)}).`,
            });
          }
        }
        try {
          const sig = JSON.stringify(kfs);
          const list = kfSignatureCounts.get(sig) || [];
          list.push(shotLabel);
          kfSignatureCounts.set(sig, list);
        } catch {
          // ignore non-serializable values
        }
      }

      // 3. Inline character face checks + front-only horizontal travel warning
      const shotChars = Array.isArray(shot.characters) ? shot.characters : [];
      for (let ci = 0; ci < shotChars.length; ci++) {
        const rawC = shotChars[ci];
        if (!rawC || typeof rawC !== 'object' || Array.isArray(rawC)) continue;
        const ch = rawC as Record<string, unknown>;
        const charId = String(ch.characterId || ch.assetRef || `char_${ci + 1}`);
        if (!ch.assetRef) {
          inspectCharFaceRoles(charId, ch, `${shotPath}.characters[${ci}]`);
        }

        const motionPath =
          ch.motionPath && typeof ch.motionPath === 'object' && !Array.isArray(ch.motionPath)
            ? (ch.motionPath as Record<string, unknown>)
            : null;
        const fromX = Number(ch.fromX ?? motionPath?.fromX ?? NaN);
        const toX = Number(ch.toX ?? motionPath?.toX ?? NaN);
        if (Number.isFinite(fromX) && Number.isFinite(toX) && Math.abs(toX - fromX) >= 0.25) {
          const facing = String(ch.facing || 'front').toLowerCase();
          const libEntry = assetLibCharsRaw[String(ch.assetRef || ch.characterId || '')] as
            | Record<string, unknown>
            | undefined;
          const inlineViews =
            ch.views && typeof ch.views === 'object' ? (ch.views as Record<string, unknown>) : null;
          const libViews =
            libEntry?.views && typeof libEntry.views === 'object'
              ? (libEntry.views as Record<string, unknown>)
              : null;
          const hasSideView =
            (Array.isArray(inlineViews?.side) && inlineViews!.side.length > 0) ||
            (Array.isArray(libViews?.side) && libViews!.side.length > 0);
          if ((facing === 'front' || facing === 'back') && !hasSideView) {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.characters[${ci}]`,
              code: 'FRONT_ONLY_HORIZONTAL_TRAVEL',
              message: `${shotLabel}: "${charId}" travels horizontally (${fromX.toFixed(2)} → ${toX.toFixed(2)}) with facing "${facing}" and no views.side — add views.side or set facing "right"/"left" for natural sideways movement.`,
            });
          }
        }
      }

      // 4. Letterbox bars overlapping foreground backgroundShapes (e.g., grass clipped under bottom bar)
      const bgShapes = Array.isArray(shot.backgroundShapes) ? shot.backgroundShapes : [];
      if (bgShapes.length > 0) {
        let topBarBottom = -1;
        let bottomBarTop = 101;
        const barIndices = new Set<number>();
        for (let bi = 0; bi < bgShapes.length; bi++) {
          const rawB = bgShapes[bi];
          if (!rawB || typeof rawB !== 'object' || Array.isArray(rawB)) continue;
          const b = rawB as Record<string, unknown>;
          const kind = String(b.kind || '');
          if (kind !== 'rect' && kind !== 'rounded_rect') continue;
          const w = Number(b.w ?? 0);
          const h = Number(b.h ?? 0);
          const y = Number(b.y ?? NaN);
          if (w < 90 || h <= 0 || h > 10 || !Number.isFinite(y) || !isNearBlackFill(b.fill)) continue;
          const anchor = String(b.anchor || 'center').toLowerCase();
          const barTop = anchor === 'top_left' ? y : y - h * 0.5;
          const barBottom = anchor === 'top_left' ? y + h : y + h * 0.5;
          if (barTop <= 1 && barBottom <= 10) {
            topBarBottom = Math.max(topBarBottom, barBottom);
            barIndices.add(bi);
          } else if (barBottom >= 99 && barTop >= 90) {
            bottomBarTop = Math.min(bottomBarTop, barTop);
            barIndices.add(bi);
          }
        }
        if (topBarBottom > 0 || bottomBarTop < 100) {
          let clippedCount = 0;
          for (let bi = 0; bi < bgShapes.length; bi++) {
            if (barIndices.has(bi)) continue;
            const rawB = bgShapes[bi];
            if (!rawB || typeof rawB !== 'object' || Array.isArray(rawB)) continue;
            const b = rawB as Record<string, unknown>;
            const kind = String(b.kind || '');
            const bw = Number(b.w ?? 0);
            const bh = Number(b.h ?? 0);
            if ((kind === 'rect' || kind === 'rounded_rect') && bw >= 90 && bh >= 50) continue;
            const sy = Number(b.y ?? b.cy ?? NaN);
            if (!Number.isFinite(sy)) continue;
            if ((topBarBottom > 0 && sy <= topBarBottom) || (bottomBarTop < 100 && sy >= bottomBarTop)) {
              clippedCount++;
            }
          }
          if (clippedCount > 0) {
            warnings.push({
              severity: 'warning',
              path: `${shotPath}.backgroundShapes`,
              code: 'LETTERBOX_CLIPS_FOREGROUND',
              message: `${shotLabel}: black top/bottom letterbox bar(s) cover ${clippedCount} foreground shape(s) — remove letterbox bars on 9:16/full-bleed shots or move shapes inside y:${topBarBottom > 0 ? Math.ceil(topBarBottom) : 0}..${bottomBarTop < 100 ? Math.floor(bottomBarTop) : 100}.`,
            });
          }
        }
      }

      // 5. UI pill/card overlapping a character's head or name-pill zone
      if (bgShapes.length > 0 && Array.isArray(shot.characters) && shot.characters.length > 0) {
        const fmtObj =
          root.format && typeof root.format === 'object' && !Array.isArray(root.format)
            ? (root.format as Record<string, unknown>)
            : null;
        const aspect = String(fmtObj?.aspectRatio || '9:16');
        const isPortraitFmt = aspect === '9:16' || aspect === '4:5';
        const shotChars = shot.characters.filter(
          (c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && !Array.isArray(c)),
        );
        const uiTextPoints: Array<{ x: number; y: number; text: string }> = [];
        const uiCardBoxes: Array<{ x: number; y: number; w: number; h: number; label: string }> = [];
        for (const rawB of bgShapes) {
          if (!rawB || typeof rawB !== 'object' || Array.isArray(rawB)) continue;
          const b = rawB as Record<string, unknown>;
          const kind = String(b.kind || b.type || '').toLowerCase();
          if (kind === 'text' || kind === 'badge') {
            const tx = Number(b.x ?? b.cx ?? NaN);
            const ty = Number(b.y ?? b.cy ?? NaN);
            const txt = String(b.text || '').trim();
            if (Number.isFinite(tx) && Number.isFinite(ty) && txt && txt !== '↓' && txt !== '→' && txt !== '←') {
              uiTextPoints.push({ x: tx, y: ty, text: txt });
            }
          }
        }
        for (const rawB of bgShapes) {
          if (!rawB || typeof rawB !== 'object' || Array.isArray(rawB)) continue;
          const b = rawB as Record<string, unknown>;
          const kind = String(b.kind || b.type || '').toLowerCase();
          if (kind !== 'rounded_rect' && kind !== 'rect') continue;
          const layer = String(b.layer || '').toLowerCase();
          const bw = Number(b.w ?? 0);
          const bh = Number(b.h ?? 0);
          const bx = Number(b.x ?? b.cx ?? NaN);
          const by = Number(b.y ?? b.cy ?? NaN);
          if (!Number.isFinite(bx) || !Number.isFinite(by)) continue;
          if (bw < 10 || bw > 78 || bh < 4 || bh > 28) continue;
          if (by < 14 || by > 72) continue;
          const anchor = String(b.anchor || 'center').toLowerCase();
          const left = anchor === 'top_left' ? bx : bx - bw * 0.5;
          const top = anchor === 'top_left' ? by : by - bh * 0.5;
          const enclosedText = uiTextPoints.find(
            (tp) => tp.x >= left - 2 && tp.x <= left + bw + 2 && tp.y >= top - 2 && tp.y <= top + bh + 2,
          );
          if (!enclosedText && layer !== 'hud_overlay') continue;
          uiCardBoxes.push({
            x: left,
            y: top,
            w: bw,
            h: bh,
            label: enclosedText?.text || String(b.name || b.id || 'UI card'),
          });
        }

        if (uiCardBoxes.length > 0) {
          const baseCharHeightPct = isPortraitFmt
            ? shotChars.length === 1
              ? 41
              : 34
            : 42;
          const reportedOverlaps = new Set<string>();
          for (const ch of shotChars) {
            const rawCx = Number(ch.x ?? NaN);
            const rawCy = Number(ch.y ?? NaN);
            if (!Number.isFinite(rawCx) || !Number.isFinite(rawCy)) continue;
            const charCxPct = rawCx >= 0 && rawCx <= 1.5 ? rawCx * 100 : rawCx;
            const charFootYPct = rawCy >= 0 && rawCy <= 1.5 ? rawCy * 100 : rawCy;
            const charScale = Math.max(0.3, Math.min(2.5, Number(ch.scale ?? 1) || 1));
            const headTopPct = charFootYPct - baseCharHeightPct * charScale;
            const pillTopPct = headTopPct - 5.5;
            const headBotPct = headTopPct + baseCharHeightPct * charScale * 0.42;
            const charHalfWPct = (isPortraitFmt ? 11 : 7) * charScale;
            const charId = String(ch.characterId || ch.id || ch.name || 'character');
            for (const card of uiCardBoxes) {
              const overlapX = Math.min(charCxPct + charHalfWPct, card.x + card.w) - Math.max(charCxPct - charHalfWPct, card.x);
              const overlapY = Math.min(headBotPct, card.y + card.h) - Math.max(pillTopPct, card.y);
              if (overlapX > 3 && overlapY > 2) {
                const key = `${charId}:${card.label}`;
                if (reportedOverlaps.has(key)) continue;
                reportedOverlaps.add(key);
                warnings.push({
                  severity: 'warning',
                  path: `${shotPath}.backgroundShapes`,
                  code: 'CARD_OVERLAPS_CHARACTER',
                  message: `${shotLabel}: UI card/pill "${card.label}" overlaps "${charId}"'s head or name pill zone — move the card higher or lower character scale/position so neither covers the other.`,
                });
              }
            }
          }
        }
      }
    }

    // 6. Dialogue voiceMode without dialogueTurns[] (single narrator voice fallback)
    const audioObj =
      root.audio && typeof root.audio === 'object' && !Array.isArray(root.audio)
        ? (root.audio as Record<string, unknown>)
        : null;
    const rawVoiceMode = String(audioObj?.voiceMode || audioObj?.voiceId || '').trim();
    if (/(?:dialogue|swara_madhur)/i.test(rawVoiceMode) && auditShotsArr.length > 0) {
      let hasAnyDialogueTurnsOrTags = false;
      const distinctShotSpeakers = new Set<string>();
      for (const rawShot of auditShotsArr) {
        if (!rawShot || typeof rawShot !== 'object' || Array.isArray(rawShot)) continue;
        const sh = rawShot as Record<string, unknown>;
        if (
          Array.isArray(sh.dialogueTurns) &&
          sh.dialogueTurns.some((t) => t && typeof t === 'object' && String((t as Record<string, unknown>).text || '').trim().length > 0)
        ) {
          hasAnyDialogueTurnsOrTags = true;
          break;
        }
        if (/\[\s*(?:male|female)\s*\]/i.test(String(sh.narration || ''))) {
          hasAnyDialogueTurnsOrTags = true;
          break;
        }
        const spk = String(sh.speakerCharacterId || '').trim().toLowerCase();
        if (spk) distinctShotSpeakers.add(spk);
      }
      const distinctVoiceProfiles = new Set<string>();
      for (const rawDef of Object.values(assetLibCharsRaw)) {
        if (!rawDef || typeof rawDef !== 'object' || Array.isArray(rawDef)) continue;
        const vp = String((rawDef as Record<string, unknown>).voiceProfile || '').trim().toLowerCase();
        if (vp) distinctVoiceProfiles.add(vp);
      }
      if (!hasAnyDialogueTurnsOrTags && (distinctShotSpeakers.size >= 2 || distinctVoiceProfiles.size >= 2)) {
        warnings.push({
          severity: 'warning',
          path: '$.audio.voiceMode',
          code: 'DIALOGUE_MODE_MISSING_TURNS',
          message: `audio.voiceMode is "${rawVoiceMode}", but 0 of ${auditShotsArr.length} shots include dialogueTurns[] — multi-speaker lines will fall back to a single narrator voice instead of switching per line. Add shot.dialogueTurns[] for true dialogue switching.`,
        });
      }
    }

    // 7. Identical copy-pasted limb partKeyframes overriding differing shot action poses
    const limbKfUsage = new Map<
      string,
      { charId: string; roles: string[]; shots: Set<string>; actions: Set<string> }
    >();
    const limbRoleRe = /^(?:left|right)_(?:arm|upper_arm|forearm|leg|thigh|shin)$/;
    auditShotsArr.forEach((rawShot, sIdx) => {
      if (!rawShot || typeof rawShot !== 'object' || Array.isArray(rawShot)) return;
      const sh = rawShot as Record<string, unknown>;
      const sChars = Array.isArray(sh.characters) ? sh.characters : [];
      const shotLabel = `Shot ${sIdx + 1}`;
      for (const rawCh of sChars) {
        if (!rawCh || typeof rawCh !== 'object' || Array.isArray(rawCh)) continue;
        const ch = rawCh as Record<string, unknown>;
        const pkf = Array.isArray(ch.partKeyframes) ? ch.partKeyframes : [];
        if (pkf.length === 0) continue;
        const limbEntries = pkf.filter(
          (k): k is Record<string, unknown> =>
            Boolean(
              k &&
                typeof k === 'object' &&
                !Array.isArray(k) &&
                limbRoleRe.test(String((k as Record<string, unknown>).partRole || '').toLowerCase()),
            ),
        );
        if (limbEntries.length === 0) continue;
        const charId = String(ch.characterId || ch.id || ch.name || 'character');
        const action = String(ch.action || 'idle').trim().toLowerCase();
        if (!action || action === 'idle' || action === 'standing') continue;
        const roles = Array.from(new Set(limbEntries.map((k) => String(k.partRole).toLowerCase()))).sort();
        const sig = `${charId}::${JSON.stringify(limbEntries)}`;
        const existing = limbKfUsage.get(sig) || {
          charId,
          roles,
          shots: new Set<string>(),
          actions: new Set<string>(),
        };
        existing.shots.add(shotLabel);
        existing.actions.add(action);
        limbKfUsage.set(sig, existing);
      }
    });
    for (const usage of limbKfUsage.values()) {
      if (usage.shots.size >= 3 && usage.actions.size >= 2) {
        warnings.push({
          severity: 'warning',
          path: '$.shots',
          code: 'DUPLICATE_PART_KEYFRAMES_OVERRIDE_ACTION',
          message: `Character "${usage.charId}" reuses identical ${usage.roles.join('/')} partKeyframes across ${usage.shots.size} shots with different actions (${[...usage.actions].join(', ')}) — partKeyframes overrides action poses on those limbs, causing mismatched or stiff arms. Remove copy-pasted partKeyframes when using shot action poses.`,
        });
      }
    }

    // 8. Per-shot shape / animation overload budget warning
    const overloadedShots: string[] = [];
    let peakShapeShotLabel = '';
    let peakShapeCount = 0;
    let peakAnimCount = 0;
    // 9. Dark-on-dark / light-on-light or oversized textOutline stroke warning
    const badOutlineSamples: string[] = [];
    let badOutlineCount = 0;
    // 10. Non-HUD edge bars / bottom decorative rows under camera zoom (>1.05x)
    const edgeClipShots: string[] = [];
    let edgeClipSampleCount = 0;

    auditShotsArr.forEach((rawShot, sIdx) => {
      if (!rawShot || typeof rawShot !== 'object' || Array.isArray(rawShot)) return;
      const sh = rawShot as Record<string, unknown>;
      const shotLabel = `Shot ${sIdx + 1}`;
      const bgShapes = Array.isArray(sh.backgroundShapes) ? sh.backgroundShapes : [];
      let animCount = 0;
      let maxCamZoom = 1;
      const kfs = Array.isArray(sh.cameraKeyframes) ? sh.cameraKeyframes : [];
      for (const kf of kfs) {
        if (kf && typeof kf === 'object' && !Array.isArray(kf)) {
          const z = Number((kf as Record<string, unknown>).zoom);
          if (Number.isFinite(z) && z > maxCamZoom) maxCamZoom = z;
        }
      }
      let shotHasEdgeClipRisk = false;

      for (const rawShape of bgShapes) {
        if (!rawShape || typeof rawShape !== 'object' || Array.isArray(rawShape)) continue;
        const sObj = rawShape as Record<string, unknown>;
        if (sObj.motion && typeof sObj.motion === 'object' && !Array.isArray(sObj.motion)) {
          animCount++;
        }
        const kind = String(sObj.kind || sObj.type || '').toLowerCase();
        const isTextOrBadge = kind === 'text' || kind === 'badge';
        if (isTextOrBadge) {
          const textFill = String(sObj.textColor || sObj.fill || '');
          const strokeCol = String(sObj.strokeColor || (typeof sObj.textOutline === 'string' ? sObj.textOutline : '') || '');
          const strokeW = Number(sObj.strokeWidth);
          const fontPx = Number(sObj.fontSize);
          let hasBadOutline = false;
          if (textFill && strokeCol) {
            const textLum = estimateCssColorLuminance(textFill);
            const strokeLum = estimateCssColorLuminance(strokeCol);
            if (textLum !== null && strokeLum !== null && Math.abs(textLum - strokeLum) < 0.22) {
              hasBadOutline = true;
            }
          }
          if (
            !hasBadOutline &&
            Number.isFinite(strokeW) &&
            strokeW > 0 &&
            Number.isFinite(fontPx) &&
            fontPx > 0 &&
            strokeW / fontPx >= 0.16 &&
            (Boolean(strokeCol) || sObj.textOutline === true)
          ) {
            hasBadOutline = true;
          }
          if (hasBadOutline) {
            badOutlineCount++;
            if (badOutlineSamples.length < 4) {
              const snippet = String(sObj.text || '').trim().slice(0, 18);
              badOutlineSamples.push(snippet ? `"${snippet}" (${shotLabel})` : shotLabel);
            }
          }
        }
        if (maxCamZoom > 1.05 && sObj.layer !== 'hud_overlay' && !isTextOrBadge) {
          const sy = Number(sObj.y ?? sObj.cy);
          const shVal = Number(sObj.h ?? (typeof sObj.ry === 'number' ? sObj.ry * 2 : NaN));
          const isThinEdgeBar =
            (kind === 'rect' || kind === 'rounded_rect') &&
            Number.isFinite(sy) &&
            (sy <= 8 || sy >= 92) &&
            Number.isFinite(shVal) &&
            shVal <= 3.5;
          const isEdgeDecor =
            Number.isFinite(sy) && (sy <= 6 || sy >= 91) && (sObj.parallaxSpeed === undefined || Number(sObj.parallaxSpeed) !== 0);
          if (isThinEdgeBar || isEdgeDecor) {
            shotHasEdgeClipRisk = true;
            edgeClipSampleCount++;
          }
        }
      }

      if (bgShapes.length > 80 || animCount > 50) {
        overloadedShots.push(shotLabel);
        if (bgShapes.length > peakShapeCount || (bgShapes.length === peakShapeCount && animCount > peakAnimCount)) {
          peakShapeShotLabel = shotLabel;
          peakShapeCount = bgShapes.length;
          peakAnimCount = animCount;
        }
      }
      if (shotHasEdgeClipRisk) {
        edgeClipShots.push(shotLabel);
      }
    });

    if (overloadedShots.length > 0) {
      warnings.push({
        severity: 'warning',
        path: '$.shots',
        code: 'HIGH_SHAPE_BUDGET',
        message: `${overloadedShots.length} shot(s) exceed recommended shape/animation budget (peak: ${peakShapeShotLabel} with ${peakShapeCount} shapes, ${peakAnimCount} animated) — keep shots under 80 shapes and 50 animated for smooth mobile preview and export.`,
      });
    }
    if (badOutlineCount > 0) {
      warnings.push({
        severity: 'warning',
        path: '$.shots',
        code: 'LOW_CONTRAST_TEXT_OUTLINE',
        message: `${badOutlineCount} text shape(s) use low-contrast or oversized textOutline strokes (${badOutlineSamples.join(', ')}) — the renderer will auto-swap/clamp them, but adjusting strokeColor/strokeWidth in JSON yields cleaner typography.`,
      });
    }
    if (edgeClipShots.length > 0) {
      warnings.push({
        severity: 'warning',
        path: '$.shots',
        code: 'EDGE_ZOOM_CLIP_RISK',
        message: `${edgeClipShots.length} shot(s) zoom above 1.05x with ${edgeClipSampleCount} top/bottom edge shape(s) missing layer: "hud_overlay" (${edgeClipShots.slice(0, 6).join(', ')}${edgeClipShots.length > 6 ? ', ...' : ''}) — non-HUD edge bars/decor may drift or clip at screen edges during camera zoom.`,
      });
    }

    for (const [, shotLabels] of kfSignatureCounts.entries()) {
      if (shotLabels.length >= 4) {
        warnings.push({
          severity: 'warning',
          path: '$.shots',
          code: 'DUPLICATE_CAMERA_KEYFRAMES',
          message: `${shotLabels.length} shots (${shotLabels.slice(0, 6).join(', ')}${shotLabels.length > 6 ? ', ...' : ''}) share identical copy-pasted cameraKeyframes — vary pan/zoom direction per shot for more cinematic pacing.`,
        });
      }
    }
  }

  // Compact high-volume repetitive ellipse sync autofixes (keeps all fixes applied without spamming 100+ lines)
  const compactedAutoFixes: BlueprintDiagnosticItem[] = [];
  const noisyCodes = new Set(['ELLIPSE_RX_SYNCED', 'ELLIPSE_RY_SYNCED']);
  const noisyBuckets = new Map<string, BlueprintDiagnosticItem[]>();
  for (const fx of autoFixes) {
    if (noisyCodes.has(fx.code)) {
      const list = noisyBuckets.get(fx.code) || [];
      list.push(fx);
      noisyBuckets.set(fx.code, list);
    } else {
      compactedAutoFixes.push(fx);
    }
  }
  for (const [code, items] of noisyBuckets.entries()) {
    if (items.length >= 4) {
      const propLabel = code === 'ELLIPSE_RX_SYNCED' ? 'rx → w' : 'ry → h';
      compactedAutoFixes.push({
        severity: 'autofix',
        path: '$.shots',
        code,
        message: `Synced ${propLabel} on ${items.length} ellipse shapes.`,
      });
    } else {
      compactedAutoFixes.push(...items);
    }
  }

  const attachSourceLocation = <T extends { path: string; line?: number; column?: number }>(item: T): T => {
    if (!sourceMap || item.line !== undefined) return item;
    const loc = lookupJsonSourceLocation(sourceMap, item.path);
    if (loc) {
      item.line = loc.line;
      item.column = loc.column;
    }
    return item;
  };
  if (sourceMap) {
    errors.forEach(attachSourceLocation);
    warnings.forEach(attachSourceLocation);
    compactedAutoFixes.forEach(attachSourceLocation);
    preflight?.findings.forEach(attachSourceLocation);
  }

  const fixedJsonText = JSON.stringify(root, null, 2);
  stats.estimatedJsonKB = Number((fixedJsonText.length / 1024).toFixed(1));
  stats.totalDurationSec = Number(stats.totalDurationSec.toFixed(1));

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    autoFixes: compactedAutoFixes,
    stats,
    ...(webgl3dStats.webgl3dShotCount > 0 ? { webgl3dStats } : {}),
    ...(staleTemplateMismatch ? { staleTemplateMismatch } : {}),
    ...(preflight ? { preflight, qualityScore: preflight.qualityScore } : {}),
    fixedObject: root,
    fixedJsonText,
  };
}

export interface FrameBudgetOptimizationResult {
  changed: boolean;
  fixedJsonText: string;
  clearedShadowBlurs: number;
  prunedZeroOpacityShapes: number;
  summary: string;
}

/**
 * One-click non-destructive optimizer for high frame-shape / shadowBlur warnings:
 * - Prunes invisible (`opacity <= 0`) shapes across backgroundShapes / layers / entity shapes.
 * - Caps active `shadowBlur` shapes per shot/library container to a mobile-fast budget (<= 20)
 *   without removing characters, props, narrations, or durations.
 */
export function optimizeBlueprintFrameBudget(rawJsonText: string): FrameBudgetOptimizationResult {
  const parsedRes = tryParseJsonLenient(rawJsonText);
  if (!parsedRes.parsed) {
    return {
      changed: false,
      fixedJsonText: rawJsonText,
      clearedShadowBlurs: 0,
      prunedZeroOpacityShapes: 0,
      summary: 'Cannot optimize frame budget: invalid JSON syntax.',
    };
  }

  const root = parsedRes.parsed;
  const maxShadowBlurAllowed = Math.max(12, BLUEPRINT_CONTRACT_BOUNDS.softWarnShadowBlurShapes - 5);
  let clearedShadowBlurs = 0;
  let prunedZeroOpacityShapes = 0;

  const optimizeShapeArray = (arr: unknown[], shadowCounter: { used: number }): unknown[] => {
    const out: unknown[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        out.push(item);
        continue;
      }
      const shape = item as Record<string, unknown>;
      if (typeof shape.opacity === 'number' && Number.isFinite(shape.opacity) && shape.opacity <= 0) {
        prunedZeroOpacityShapes += 1;
        continue;
      }
      if (typeof shape.shadowBlur === 'number' && Number.isFinite(shape.shadowBlur) && shape.shadowBlur > 0) {
        if (shadowCounter.used < maxShadowBlurAllowed) {
          shadowCounter.used += 1;
        } else {
          delete shape.shadowBlur;
          delete shape.shadowColor;
          clearedShadowBlurs += 1;
        }
      }
      out.push(shape);
    }
    return out;
  };

  const assetLib =
    root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
      ? (root.assetLibrary as Record<string, unknown>)
      : undefined;
  if (assetLib) {
    const bgs = assetLib.backgrounds as Record<string, unknown> | undefined;
    if (bgs && typeof bgs === 'object' && !Array.isArray(bgs)) {
      for (const bgVal of Object.values(bgs)) {
        if (bgVal && typeof bgVal === 'object' && Array.isArray((bgVal as Record<string, unknown>).backgroundShapes)) {
          const rec = bgVal as Record<string, unknown>;
          rec.backgroundShapes = optimizeShapeArray(rec.backgroundShapes as unknown[], { used: 0 });
        }
      }
    }
    for (const bucketKey of ['characters', 'props'] as const) {
      const bucket = assetLib[bucketKey] as Record<string, unknown> | undefined;
      if (bucket && typeof bucket === 'object' && !Array.isArray(bucket)) {
        for (const entVal of Object.values(bucket)) {
          if (!entVal || typeof entVal !== 'object' || Array.isArray(entVal)) continue;
          const rec = entVal as Record<string, unknown>;
          const entCounter = { used: 0 };
          if (Array.isArray(rec.customShapes)) {
            rec.customShapes = optimizeShapeArray(rec.customShapes as unknown[], entCounter);
          }
          if (rec.views && typeof rec.views === 'object' && !Array.isArray(rec.views)) {
            const viewsObj = rec.views as Record<string, unknown>;
            for (const vk of Object.keys(viewsObj)) {
              if (Array.isArray(viewsObj[vk])) {
                viewsObj[vk] = optimizeShapeArray(viewsObj[vk] as unknown[], { used: 0 });
              }
            }
          }
        }
      }
    }
  }

  const shotsKey = Array.isArray(root.shots) ? 'shots' : Array.isArray(root.scenes) ? 'scenes' : null;
  if (shotsKey) {
    const shots = root[shotsKey] as unknown[];
    for (const rawShot of shots) {
      if (!rawShot || typeof rawShot !== 'object' || Array.isArray(rawShot)) continue;
      const shot = rawShot as Record<string, unknown>;
      const bp =
        shot.blueprint && typeof shot.blueprint === 'object' && !Array.isArray(shot.blueprint)
          ? (shot.blueprint as Record<string, unknown>)
          : shot.customAnim &&
              typeof shot.customAnim === 'object' &&
              (shot.customAnim as Record<string, unknown>).blueprintShot &&
              typeof (shot.customAnim as Record<string, unknown>).blueprintShot === 'object'
            ? ((shot.customAnim as Record<string, unknown>).blueprintShot as Record<string, unknown>)
            : shot;

      const shotShadowCounter = { used: 0 };
      if (Array.isArray(bp.backgroundShapes)) {
        bp.backgroundShapes = optimizeShapeArray(bp.backgroundShapes as unknown[], shotShadowCounter);
      }
      if (Array.isArray(bp.layers)) {
        for (const rawL of bp.layers as unknown[]) {
          if (rawL && typeof rawL === 'object' && Array.isArray((rawL as Record<string, unknown>).shapes)) {
            const lRec = rawL as Record<string, unknown>;
            lRec.shapes = optimizeShapeArray(lRec.shapes as unknown[], shotShadowCounter);
          }
        }
      }
      for (const entListKey of ['characters', 'props'] as const) {
        if (Array.isArray(bp[entListKey])) {
          for (const rawEnt of bp[entListKey] as unknown[]) {
            if (!rawEnt || typeof rawEnt !== 'object' || Array.isArray(rawEnt)) continue;
            const eRec = rawEnt as Record<string, unknown>;
            if (Array.isArray(eRec.customShapes)) {
              eRec.customShapes = optimizeShapeArray(eRec.customShapes as unknown[], shotShadowCounter);
            }
          }
        }
      }
    }
  }

  const changed = clearedShadowBlurs > 0 || prunedZeroOpacityShapes > 0;
  const parts: string[] = [];
  if (clearedShadowBlurs > 0) parts.push(`trimmed ${clearedShadowBlurs} excess shadowBlur(s)`);
  if (prunedZeroOpacityShapes > 0) parts.push(`removed ${prunedZeroOpacityShapes} hidden zero-opacity shape(s)`);
  return {
    changed,
    fixedJsonText: changed ? JSON.stringify(root, null, 2) : rawJsonText,
    clearedShadowBlurs,
    prunedZeroOpacityShapes,
    summary: changed
      ? `Optimized render budget: ${parts.join(' and ')}.`
      : 'Frame budget already has no trimmable shadowBlur or zero-opacity shapes.',
  };
}

/**
 * Generates an ultra-compact (~1.8 KB) authoritative prompt summary directly from
 * `createCompactAiBuilderContract()` and `BLUEPRINT_CONTRACT_BOUNDS` so OmniFlow's
 * internal AI Builder, Batch Queue, Asset Forge, and Surgical Editor stay 100% aligned
 * with zero contradictory ranges or bloated 39 KB legacy prompt text.
 */
export function buildCompactContractPromptBlock(): string {
  const c = createCompactAiBuilderContract();
  return [
    `UNIFIED _aiBuilderContract (${c.version} · ${c.schemaVersion}):`,
    `- COORDS: backgroundShapes=${c.coords.backgroundShapes} | entityCustomShapes=${c.coords.entityCustomShapes} | stagePos=${c.coords.stagePosition}`,
    `- SHAPES (exact fields): rect=${c.shapes.rect} | rounded_rect=${c.shapes.rounded_rect} | circle=${c.shapes.circle} | ellipse=${c.shapes.ellipse} | ring=${c.shapes.ring} | star=${c.shapes.star} | polygon=${c.shapes.polygon} | path=${c.shapes.path} | arc=${c.shapes.arc} | line=${c.shapes.line} | text=${c.shapes.text} | badge=${c.shapes.badge} | image=${c.shapes.image} | fillGradient=${c.shapes.fillGradient} | compositing=${c.shapes.compositing}`,
    `- RANGES: charScale ${c.ranges.charScale[0]}..${c.ranges.charScale[1]}, propScale ${c.ranges.propScale[0]}..${c.ranges.propScale[1]}, voicePitch ${c.ranges.voicePitch[0]}..${c.ranges.voicePitch[1]}, voiceRate ${c.ranges.voiceRate[0]}..${c.ranges.voiceRate[1]}, durationSec ${c.ranges.durationSec[0]}..${c.ranges.durationSec[1]}, cameraZoom ${c.ranges.cameraZoom[0]}..${c.ranges.cameraZoom[1]}, zIndex ${c.ranges.zIndex[0]}..${c.ranges.zIndex[1]}, caps=${c.ranges.maxCharactersPerShot} chars/${c.ranges.maxPropsPerShot} props/${c.ranges.maxEntityShapes} entityShapes/${c.ranges.maxBackgroundShapes} bgShapes/shot, maxInlineMedia=${c.ranges.maxInlineMediaKB}KB`,
    `- ENUMS: aspectRatios=${c.enums.aspectRatios.join('|')} | sceneTypes=${c.enums.sceneTypes.join('|')} | cameraMoves=${c.enums.cameraMoves.join('|')} | visualPresets=${c.enums.visualPresets.join('|')} | bgmModes=${c.enums.bgmModes.join('|')} | voiceModes=${c.enums.voiceModes.join('|')} | characterPresets=${c.enums.characterPresets.join('|')} | commonProps=${c.enums.propTypes.slice(0, 14).join('|')} | positions=${c.enums.positions.join('|')} | expressions=${c.enums.expressions.join('|')} | facialExpressions=${c.enums.facialExpressions.join('|')} | transitions=${c.enums.transitions.join('|')} | sfx=${c.enums.sfx.join('|')}`,
    `- SCENE FIELDS: facialExpression=${c.sceneFields.facialExpression} | travel=${c.sceneFields.travelMotion} | cards/diagrams=${c.sceneFields.cardAndDiagramFields} | fx=${c.sceneFields.fxAndTransitions}`,
    `- EXTREME FEATURES: dialogueTurns[]=${c.extremeFeatures.dialogueTurns} | cameraKeyframes[]=${c.extremeFeatures.cameraKeyframes} | cameraFx=${c.extremeFeatures.cameraAndLightingFx} | multiViewRig=${c.extremeFeatures.multiViewAndRigging} | splitScreen=${c.extremeFeatures.splitScreen} | propSocket=${c.extremeFeatures.socketAttachment} | propTrajectory=${c.extremeFeatures.propTrajectory} | particleEmitters=${c.extremeFeatures.particleEmitters} | waterline=${c.extremeFeatures.waterlineGrounding}`,
    `- PART ROLES: ${c.shapes.partRoles.join('|')} | SURFACE DEFORM: ${c.shapes.surfaceDeform.join('|')} | SOCKETS: ${c.enums.sockets.join('|')}`,
    `- ENGINE PRIMITIVES (v5.1): keyframes[] (universal t 0..1) | kind:"group"+children[] (depth<=4) | drawStartT/drawEndT/arrowHead (line/arc/path/connector) | motion.useGlobalTime:true | lipSync:"rms_auto" & visemes[] | atWord + animated clipMask keyframes[]`,
    `- STRICT 8 GUARDRAILS: ${c.strictAiGuardrails.join(' | ')}`,
    `- CLEAN BEATS & AUDIO: Keep title:"" and badge:"" empty on clean visual/story beats unless a beat specifically needs a script-derived headline or badge (NEVER emit generic/filler labels like "बड़ा सवाल"/"भ्रम बनाम सत्य"/"प्रगति के 4 चरण"/"KEY INSIGHT"/"SCENE FOCUS"/"Shot 1"). Rely on speakerCharacterId / dialogueTurns[].speakerCharacterId + voiceProfile instead of duplicating top-level shot.speaker. Place custom pill+text pairs in open space for 9:16|16:9|1:1|4:5 (clear of top headers, dialogue bubbles y>=headerBottom+14px, above captions y<=78 & bottom HUD y<88); keep narration concise (~2.4-2.8 wps).`,
    `- RULES: Define reusable characters once in assetLibrary.characters and keep per-shot characters minimal via assetRef | Prefer offline-safe media (#/assetLibrary/media/... or compact data:image/...) over external URLs | characters:[] valid for faceless videos | ALWAYS regenerate presetName, description, language, format.aspectRatio, visualPreset, style, seo & audio.bgmMode fresh for the user's topic (ZERO copied sample wording/hashtags) | ZERO tone/region restrictions (default unspecified human skin to bright fair/warm-peach #F5C7A5/#FFF0E2/#D49A74) | STRICTLY preserve user-specified silhouettes, outfits, proportions & exact color shades.`,
    `- OPTIONAL STAGE 4 POLISH (100% additive, zero breaking changes): Build 6–12 layered hero props (contact shadow, silhouette base, mid-tone fill, directional bevel/highlight, specular dot, soft outer halo opacity 0.14–0.24, strictly 6-digit #RRGGBB + numeric opacity) | Set root renderMode:"volumetric_25d", lighting.lightDirectionDeg (0..360), parallaxSpeed (0.0 sky -> 1.2 fg) on backgroundShapes[], and 2–3 ascending cameraKeyframes[] with gentle zoom (1.0 -> 1.07) + subtle orbitDeg/pitchDeg (no duplicate/unsorted t) | Optional rig constraints: parentId, pivotOffset:{x,y}, attachMode:"rigid"|"hinge"|"follow", minDeg, maxDeg, rigConstraint, followLag (0..1) | Optional surface material: material:{enabled:true,preset:"matte"|"gloss"|"metallic"|"cosmic_glass"|"velvet",baseColor?,intensity?} | Optional avian locomotion: avianLocomotion:{enabled:true,mode:"hover"|"flap"|"glide"|"takeoff",flapSpeed?,amplitude?} | Optional quadruped locomotion: quadrupedLocomotion:{enabled:true,gait:"idle"|"walk"|"trot"|"gallop",speed?,phaseOffset?} | Optional plant wind: plantWind:{enabled:true,mode:"calm"|"breeze"|"gust",strength?,swaySpeed?,phaseOffset?,growthReveal?} | Optional vehicle rig: vehicleRig:{enabled:true,wheelSpeed?,suspensionAmp?,doorOpenT?} | Optional per-shot lights[] (1–3/shot, max opacity<=0.85): global mood {type:"directional",layer:"overlay",opacity:0.18..0.35,blendMode:"screen" (dark) | "soft-light" (light)}; hero focus {type:"radial",layer:"behind_target"|"behind_all",radius:45..75,opacity:0.45..0.75} or {type:"cone",y:0 (top spotlight) or attachTo with prop-local offsetX/offsetY scaled with entity @1080p}.`,
  ].join('\n');
}

