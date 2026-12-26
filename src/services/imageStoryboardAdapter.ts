/**
 * OmniFlow Image-to-Video Storyboard Adapter (omniflow-image-storyboard-v1)
 *
 * Validates lightweight AI-friendly image storyboard manifests, auto-matches
 * external AI-generated images to declared slots, and compiles them into
 * `omniflow-master-blueprint-v5` (100% compatible with v4/v5 renderers & MP4 Studio).
 */

import {
  CreatorBrandProfile,
  DEFAULT_BRAND_PROFILE,
  ScriptLanguageId,
} from '../data/creatorPresets';
import type { OmniFlowSmartPresetFile } from './cinemaStyleStore';
import type {
  BlueprintAmbientEffect,
  BlueprintAssetLibrary,
  BlueprintAssetLibraryBackground,
  BlueprintCameraAngle,
  BlueprintCharacterExpression,
  BlueprintCharacterPosition,
  BlueprintCharacterSpec,
  BlueprintLightingMood,
  BlueprintPropSpec,
  BlueprintShotSpec,
  NormalizedStoryboardDoc,
  RenderAspectRatio,
  StoryboardSceneItem,
  V3CameraMove,
} from './mp4DirectorService';
import type { FreeHindiVoiceId } from './ttsService';
import {
  BuiltRigAssetOutput,
  MAX_RIG_SPRITES_PER_PROJECT,
  RigFacingDirection,
  RigSubjectCategory,
  slugifyRigId,
} from './rigStudioImageProcessor';

export const IMAGE_STORYBOARD_SCHEMA_V1 = 'omniflow-image-storyboard-v1' as const;

export interface ImageStoryboardSlotSpec {
  slotId: string;
  prompt?: string;
  type: RigSubjectCategory;
  label?: string;
  facing?: RigFacingDirection;
  scale?: number;
  removeBackground?: boolean;
}

export interface ImageStoryboardShotSpec {
  imageRef: string;
  secondaryRefs?: string[];
  durationSec?: number;
  narration: string;
  lightingMood?: BlueprintLightingMood | string;
  cameraMove?: string;
  cameraAngle?: BlueprintCameraAngle | string;
  ambientEffect?: BlueprintAmbientEffect | string;
  speakerId?: string;
  expression?: BlueprintCharacterExpression | string;
  action?: BlueprintCharacterSpec['action'];
  position?: BlueprintCharacterPosition;
  title?: string;
  caption?: string;
}

export interface ImageStoryboardV1Doc {
  schema: typeof IMAGE_STORYBOARD_SCHEMA_V1;
  title?: string;
  language?: ScriptLanguageId;
  aspectRatio?: RenderAspectRatio;
  renderMode?: 'volumetric_25d' | '2d';
  brandName?: string;
  footerHandle?: string;
  audio?: {
    voiceMode?: FreeHindiVoiceId;
    bgmEnabled?: boolean;
    bgmMode?: 'none' | 'auto_match' | 'cinematic_rise' | 'calm_devotional' | 'tech_pulse';
  };
  imageSlots: ImageStoryboardSlotSpec[];
  shots: ImageStoryboardShotSpec[];
}

export interface ImageStoryboardValidationResult {
  ok: boolean;
  doc: ImageStoryboardV1Doc | null;
  errors: string[];
  warnings: string[];
}

export interface SlotMatchCandidate {
  slotId: string;
  type: RigSubjectCategory;
  matchedFileName?: string;
  confidence: 'exact' | 'normalized' | 'prefix' | 'none';
}

export interface ConvertedImageStoryboardOutput {
  preset: OmniFlowSmartPresetFile;
  storyboard: NormalizedStoryboardDoc;
  jsonText: string;
  warnings: string[];
  shotCount: number;
  totalDurationSec: number;
}

const VALID_LIGHTING = new Set<BlueprintLightingMood>([
  'auto',
  'daylight',
  'golden_hour',
  'dramatic_night',
  'neon',
  'divine_glow',
]);

const VALID_AMBIENT = new Set<BlueprintAmbientEffect>([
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
]);

const VALID_ANGLES = new Set<BlueprintCameraAngle>([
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
]);

function normalizeToken(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/^[0-9]+[_\-\s]+/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function mapCameraMoveToV3(raw?: string): V3CameraMove {
  const m = (raw || '').toLowerCase();
  if (m.includes('out')) return 'zoom_out';
  if (m.includes('left')) return 'pan_left';
  if (m.includes('right')) return 'pan_right';
  if (m.includes('pulse') || m.includes('beat')) return 'beat_pulse';
  return 'zoom_in';
}

function mapLightingMood(raw?: string): BlueprintLightingMood {
  const clean = (raw || '').trim().toLowerCase() as BlueprintLightingMood;
  if (VALID_LIGHTING.has(clean)) return clean;
  if (clean.includes('warm') || clean.includes('sacred') || clean.includes('gold')) return 'golden_hour';
  if (clean.includes('noir') || clean.includes('night') || clean.includes('dark')) return 'dramatic_night';
  if (clean.includes('neon') || clean.includes('cyber')) return 'neon';
  if (clean.includes('divine') || clean.includes('glow')) return 'divine_glow';
  if (clean.includes('day')) return 'daylight';
  return 'auto';
}

function mapAmbientEffect(raw?: string): BlueprintAmbientEffect {
  const clean = (raw || '').trim().toLowerCase() as BlueprintAmbientEffect;
  if (VALID_AMBIENT.has(clean)) return clean;
  return 'sun_dust';
}

function mapCameraAngle(raw?: string): BlueprintCameraAngle {
  const clean = (raw || '').trim().toLowerCase() as BlueprintCameraAngle;
  if (VALID_ANGLES.has(clean)) return clean;
  return 'medium';
}

function isObjectRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Fast schema detector for `omniflow-image-storyboard-v1`.
 */
export function isImageStoryboardV1Json(rawOrObj: string | unknown): boolean {
  try {
    const parsed = typeof rawOrObj === 'string' ? JSON.parse(rawOrObj) : rawOrObj;
    if (!isObjectRecord(parsed)) return false;
    const schema = typeof parsed.schema === 'string' ? parsed.schema.trim() : '';
    const schemaVersion = typeof parsed.schemaVersion === 'string' ? parsed.schemaVersion.trim() : '';
    return schema === IMAGE_STORYBOARD_SCHEMA_V1 || schemaVersion === IMAGE_STORYBOARD_SCHEMA_V1;
  } catch {
    return false;
  }
}

/**
 * Validates and normalizes `omniflow-image-storyboard-v1` JSON strictly without mutations.
 */
export function validateImageStoryboardV1(rawInput: string | unknown): ImageStoryboardValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    if (!rawInput.trim()) {
      return { ok: false, doc: null, errors: ['Storyboard JSON text is empty.'], warnings: [] };
    }
    try {
      parsed = JSON.parse(rawInput);
    } catch (err) {
      return {
        ok: false,
        doc: null,
        errors: [`Invalid JSON syntax: ${err instanceof Error ? err.message : 'Parse error'}`],
        warnings: [],
      };
    }
  }

  if (!isObjectRecord(parsed)) {
    return { ok: false, doc: null, errors: ['Root JSON must be an object.'], warnings: [] };
  }

  const schemaVal =
    typeof parsed.schema === 'string'
      ? parsed.schema.trim()
      : typeof parsed.schemaVersion === 'string'
        ? parsed.schemaVersion.trim()
        : '';
  if (schemaVal !== IMAGE_STORYBOARD_SCHEMA_V1) {
    errors.push(`Expected schema "${IMAGE_STORYBOARD_SCHEMA_V1}", received "${schemaVal || 'missing'}".`);
  }

  const rawSlots = Array.isArray(parsed.imageSlots) ? parsed.imageSlots : [];
  if (rawSlots.length === 0) {
    errors.push('imageSlots[] must contain at least 1 slot (character, prop, or full_scene).');
  }

  const cleanSlots: ImageStoryboardSlotSpec[] = [];
  const slotIdSet = new Set<string>();
  for (let i = 0; i < rawSlots.length; i++) {
    const item = rawSlots[i];
    if (!isObjectRecord(item)) {
      errors.push(`imageSlots[${i}] must be an object.`);
      continue;
    }
    const rawId = typeof item.slotId === 'string' ? item.slotId.trim() : '';
    if (!rawId) {
      errors.push(`imageSlots[${i}].slotId is required.`);
      continue;
    }
    const slotId = slugifyRigId(rawId, `slot_${i + 1}`);
    if (slotIdSet.has(slotId)) {
      warnings.push(`Duplicate slotId "${slotId}" normalized; first slot definition preferred.`);
      continue;
    }
    slotIdSet.add(slotId);

    const rawType = typeof item.type === 'string' ? item.type.trim().toLowerCase() : 'character';
    const type: RigSubjectCategory =
      rawType === 'prop' || rawType === 'full_scene' || rawType === 'character'
        ? rawType
        : 'character';

    cleanSlots.push({
      slotId,
      type,
      prompt: typeof item.prompt === 'string' ? item.prompt.trim() : undefined,
      label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : rawId,
      facing:
        item.facing === 'left' || item.facing === 'right' || item.facing === 'front'
          ? item.facing
          : 'front',
      scale: typeof item.scale === 'number' && Number.isFinite(item.scale) ? item.scale : 1,
      removeBackground:
        typeof item.removeBackground === 'boolean'
          ? item.removeBackground
          : type !== 'full_scene',
    });
  }

  if (cleanSlots.length > MAX_RIG_SPRITES_PER_PROJECT) {
    warnings.push(
      `${cleanSlots.length} imageSlots exceed the mobile memory recommendation of ${MAX_RIG_SPRITES_PER_PROJECT} rigged sprites — keep images <= 768px WebP for smooth 60 FPS.`,
    );
  }

  const rawShots = Array.isArray(parsed.shots) ? parsed.shots : [];
  if (rawShots.length === 0) {
    errors.push('shots[] must contain at least 1 shot.');
  }

  const cleanShots: ImageStoryboardShotSpec[] = [];
  for (let i = 0; i < rawShots.length; i++) {
    const sh = rawShots[i];
    if (!isObjectRecord(sh)) {
      errors.push(`shots[${i}] must be an object.`);
      continue;
    }
    const rawRef = typeof sh.imageRef === 'string' ? slugifyRigId(sh.imageRef, '') : '';
    const narration = typeof sh.narration === 'string' ? sh.narration.trim() : '';
    if (!rawRef) {
      errors.push(`shots[${i}].imageRef is required.`);
      continue;
    }
    if (!slotIdSet.has(rawRef)) {
      warnings.push(`shots[${i}].imageRef "${rawRef}" is not listed in imageSlots[]; will fall back if unmatched.`);
    }
    if (!narration) {
      warnings.push(`shots[${i}] has empty narration; placeholder caption added.`);
    }
    const secondaryRefs = Array.isArray(sh.secondaryRefs)
      ? sh.secondaryRefs
          .filter((r): r is string => typeof r === 'string' && Boolean(r.trim()))
          .map((r) => slugifyRigId(r, ''))
      : undefined;

    cleanShots.push({
      imageRef: rawRef,
      ...(secondaryRefs && secondaryRefs.length > 0 ? { secondaryRefs } : {}),
      durationSec:
        typeof sh.durationSec === 'number' && Number.isFinite(sh.durationSec)
          ? Math.max(1.2, Math.min(30, sh.durationSec))
          : 4,
      narration: narration || `Scene ${i + 1}`,
      lightingMood: typeof sh.lightingMood === 'string' ? sh.lightingMood : 'auto',
      cameraMove: typeof sh.cameraMove === 'string' ? sh.cameraMove : 'zoom_in',
      cameraAngle: typeof sh.cameraAngle === 'string' ? sh.cameraAngle : 'medium',
      ambientEffect: typeof sh.ambientEffect === 'string' ? sh.ambientEffect : 'sun_dust',
      speakerId: typeof sh.speakerId === 'string' ? slugifyRigId(sh.speakerId, '') : undefined,
      expression: typeof sh.expression === 'string' ? sh.expression : 'confident',
      action: typeof sh.action === 'string' ? (sh.action as BlueprintCharacterSpec['action']) : 'speaking',
      position:
        sh.position === 'left' || sh.position === 'right' || sh.position === 'center'
          ? sh.position
          : 'center',
      title: typeof sh.title === 'string' ? sh.title.trim() : undefined,
      caption: typeof sh.caption === 'string' ? sh.caption.trim() : undefined,
    });
  }

  const aspect: RenderAspectRatio =
    parsed.aspectRatio === '16:9' ||
    parsed.aspectRatio === '1:1' ||
    parsed.aspectRatio === '4:5' ||
    parsed.aspectRatio === '9:16'
      ? parsed.aspectRatio
      : '9:16';

  const langRaw = typeof parsed.language === 'string' ? parsed.language.trim().toLowerCase() : 'hi';
  const language: ScriptLanguageId =
    langRaw === 'en' || langRaw === 'english'
      ? 'english'
      : langRaw === 'hinglish'
        ? 'hinglish'
        : langRaw === 'marathi' || langRaw === 'mr'
          ? 'marathi'
          : langRaw === 'gujarati' || langRaw === 'gu'
            ? 'gujarati'
            : langRaw === 'bengali' || langRaw === 'bn'
              ? 'bengali'
              : 'hindi_devanagari';

  const audioObj = isObjectRecord(parsed.audio) ? parsed.audio : null;
  const doc: ImageStoryboardV1Doc | null =
    errors.length === 0
      ? {
          schema: IMAGE_STORYBOARD_SCHEMA_V1,
          title:
            typeof parsed.title === 'string' && parsed.title.trim()
              ? parsed.title.trim()
              : 'Image Storyboard Project',
          language,
          aspectRatio: aspect,
          renderMode: parsed.renderMode === '2d' ? '2d' : 'volumetric_25d',
          brandName: typeof parsed.brandName === 'string' ? parsed.brandName.trim() : undefined,
          footerHandle:
            typeof parsed.footerHandle === 'string' ? parsed.footerHandle.trim() : undefined,
          audio: audioObj
            ? {
                voiceMode: audioObj.voiceMode as FreeHindiVoiceId | undefined,
                bgmEnabled:
                  typeof audioObj.bgmEnabled === 'boolean' ? audioObj.bgmEnabled : true,
                bgmMode:
                  typeof audioObj.bgmMode === 'string'
                    ? (audioObj.bgmMode as NonNullable<ImageStoryboardV1Doc['audio']>['bgmMode'])
                    : 'auto_match',
              }
            : { bgmEnabled: true, bgmMode: 'auto_match' },
          imageSlots: cleanSlots,
          shots: cleanShots,
        }
      : null;

  return { ok: errors.length === 0, doc, errors, warnings };
}

/**
 * Deterministically matches uploaded/dropped image filenames against `imageSlots[]`.
 */
export function matchFilesToImageSlots<T extends { name: string }>(
  slots: ImageStoryboardSlotSpec[],
  files: T[],
): {
  matches: Array<SlotMatchCandidate & { file?: T }>;
  unmatchedFiles: T[];
} {
  const usedFileIdx = new Set<number>();
  const matches: Array<SlotMatchCandidate & { file?: T }> = [];

  for (const slot of slots) {
    const targetExact = slot.slotId.toLowerCase();
    const targetNorm = normalizeToken(slot.slotId);
    let bestIdx = -1;
    let confidence: SlotMatchCandidate['confidence'] = 'none';

    for (let i = 0; i < files.length; i++) {
      if (usedFileIdx.has(i)) continue;
      const base = files[i].name.replace(/\.[^.]+$/, '').trim().toLowerCase();
      if (base === targetExact) {
        bestIdx = i;
        confidence = 'exact';
        break;
      }
    }

    if (bestIdx === -1) {
      for (let i = 0; i < files.length; i++) {
        if (usedFileIdx.has(i)) continue;
        const norm = normalizeToken(files[i].name);
        if (norm === targetNorm) {
          bestIdx = i;
          confidence = 'normalized';
          break;
        }
      }
    }

    if (bestIdx === -1 && targetNorm.length >= 2) {
      for (let i = 0; i < files.length; i++) {
        if (usedFileIdx.has(i)) continue;
        const norm = normalizeToken(files[i].name);
        if (norm.includes(targetNorm) || targetNorm.includes(norm)) {
          bestIdx = i;
          confidence = 'prefix';
          break;
        }
      }
    }

    if (bestIdx >= 0) {
      usedFileIdx.add(bestIdx);
      matches.push({
        slotId: slot.slotId,
        type: slot.type,
        matchedFileName: files[bestIdx].name,
        confidence,
        file: files[bestIdx],
      });
    } else {
      matches.push({
        slotId: slot.slotId,
        type: slot.type,
        confidence: 'none',
      });
    }
  }

  const unmatchedFiles = files.filter((_, idx) => !usedFileIdx.has(idx));
  return { matches, unmatchedFiles };
}

/**
 * Generates an inline zero-API SVG preview sprite/backdrop when a slot does not yet have an external file,
 * guaranteeing that converting & previewing a storyboard never fails on missing images.
 */
export function createDemoSlotPreviewSvgDataUri(slot: ImageStoryboardSlotSpec): string {
  const safeLabel = (slot.label || slot.slotId).replace(/[<>&'"]/g, '').slice(0, 26);
  const svg =
    slot.type === 'full_scene'
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 1280"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="55%" stop-color="#1e293b"/><stop offset="100%" stop-color="#020617"/></linearGradient></defs><rect width="720" height="1280" fill="url(#g)"/><circle cx="520" cy="240" r="95" fill="#f59e0b" opacity="0.28"/><path d="M0 780 L210 620 L430 740 L720 560 L720 1280 L0 1280 Z" fill="#0f172a"/><text x="360" y="640" text-anchor="middle" fill="#e2e8f0" font-size="34" font-family="sans-serif">${safeLabel}</text></svg>`
      : slot.type === 'prop'
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect x="28" y="48" width="200" height="160" rx="22" fill="#1e293b" stroke="#f59e0b" stroke-width="6"/><text x="128" y="138" text-anchor="middle" fill="#fde68a" font-size="24" font-family="sans-serif">${safeLabel}</text></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 384"><circle cx="128" cy="88" r="44" fill="#f5c7a5" stroke="#1e293b" stroke-width="4"/><rect x="76" y="138" width="104" height="150" rx="26" fill="#0284c7"/><rect x="86" y="280" width="34" height="84" rx="10" fill="#1e293b"/><rect x="136" y="280" width="34" height="84" rx="10" fill="#1e293b"/><text x="128" y="220" text-anchor="middle" fill="#ffffff" font-size="18" font-family="sans-serif">${safeLabel}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Converts a validated `omniflow-image-storyboard-v1` document + rigged image assets into
 * a complete `omniflow-master-blueprint-v5` preset + `NormalizedStoryboardDoc`.
 */
export function convertImageStoryboardToBlueprintV5(params: {
  doc: ImageStoryboardV1Doc;
  riggedAssetsBySlotId: Record<string, BuiltRigAssetOutput>;
  brand?: CreatorBrandProfile;
}): ConvertedImageStoryboardOutput {
  const { doc, riggedAssetsBySlotId, brand = DEFAULT_BRAND_PROFILE } = params;
  const warnings: string[] = [];

  const backgrounds: Record<string, BlueprintAssetLibraryBackground> = {};
  const characters: Record<string, Partial<BlueprintCharacterSpec>> = {};
  const props: Record<string, Partial<BlueprintPropSpec>> = {};
  const media: NonNullable<BlueprintAssetLibrary['media']> = {};

  const slotTypeById = new Map<string, RigSubjectCategory>();
  for (const slot of doc.imageSlots) {
    slotTypeById.set(slot.slotId, slot.type);
    const rig = riggedAssetsBySlotId[slot.slotId];
    if (rig) {
      if (rig.mediaDataUri) {
        media[rig.mediaKey] = { dataUri: rig.mediaDataUri };
      }
      if (rig.extraMedia) {
        for (const [k, v] of Object.entries(rig.extraMedia)) {
          media[k] = v;
        }
      }
      if (rig.category === 'characters' && rig.characterDef) {
        characters[slot.slotId] = { ...rig.characterDef, id: slot.slotId, characterId: slot.slotId };
      } else if (rig.category === 'props' && rig.propDef) {
        props[slot.slotId] = { ...rig.propDef, id: slot.slotId, propId: slot.slotId };
      } else if (rig.category === 'backgrounds' && rig.backgroundDef) {
        backgrounds[slot.slotId] = rig.backgroundDef;
      }
    } else {
      warnings.push(`Slot "${slot.slotId}" had no uploaded image — created clean offline SVG placeholder rig.`);
      const demoUri = createDemoSlotPreviewSvgDataUri(slot);
      const demoMediaKey = `${slot.slotId}_demo`;
      media[demoMediaKey] = { dataUri: demoUri };
      const ref = `#/assetLibrary/media/${demoMediaKey}`;
      if (slot.type === 'full_scene') {
        backgrounds[slot.slotId] = {
          background: 'blank_canvas',
          canvasBaseColor: '#0F172A',
          backgroundShapes: [
            {
              id: `${slot.slotId}_demo_bg`,
              kind: 'image',
              src: ref,
              anchor: 'center',
              x: 50,
              y: 50,
              w: 108,
              h: 108,
              fit: 'cover',
              parallaxSpeed: 0.45,
              zIndex: -20,
            },
          ],
        };
      } else if (slot.type === 'prop') {
        props[slot.slotId] = {
          type: 'custom',
          id: slot.slotId,
          propId: slot.slotId,
          label: slot.label || slot.slotId,
          scale: slot.scale ?? 1,
          lockFeetToGround: true,
          customShapes: [
            {
              id: `${slot.slotId}_img`,
              kind: 'image',
              src: ref,
              x: 0,
              y: 0,
              w: 96,
              h: 96,
              fit: 'contain',
            },
          ],
        };
      } else {
        characters[slot.slotId] = {
          id: slot.slotId,
          characterId: slot.slotId,
          name: slot.label || slot.slotId,
          style: 'custom',
          facing: slot.facing || 'front',
          scale: slot.scale ?? 1,
          autoLimbs: false,
          autoTalkSwap: false,
          lockFeetToGround: true,
          customShapes: [
            {
              id: `${slot.slotId}_sprite`,
              kind: 'image',
              src: ref,
              x: 0,
              y: 0,
              w: 96,
              h: 156,
              fit: 'contain',
              partRole: 'head',
            },
          ],
        };
      }
    }
  }

  const assetLibrary: BlueprintAssetLibrary = {
    ...(Object.keys(backgrounds).length > 0 ? { backgrounds } : {}),
    ...(Object.keys(characters).length > 0 ? { characters } : {}),
    ...(Object.keys(props).length > 0 ? { props } : {}),
    ...(Object.keys(media).length > 0 ? { media } : {}),
  };

  const renderMode = doc.renderMode || 'volumetric_25d';
  const aspectRatio: RenderAspectRatio = doc.aspectRatio || '9:16';
  const language: ScriptLanguageId = doc.language || brand.language || 'hindi_devanagari';
  const title = doc.title || 'Image Storyboard Video';

  const v5Shots: BlueprintShotSpec[] = [];
  const scenes: StoryboardSceneItem[] = [];
  let totalDurationSec = 0;

  for (let i = 0; i < doc.shots.length; i++) {
    const sh = doc.shots[i];
    const durationSec = Math.max(1.2, Math.min(30, sh.durationSec ?? 4));
    totalDurationSec += durationSec;
    const primaryType = slotTypeById.get(sh.imageRef) || 'character';
    const allRefs = [sh.imageRef, ...(sh.secondaryRefs || [])];

    let backgroundAssetRef: string | undefined;
    const shotChars: BlueprintCharacterSpec[] = [];
    const shotProps: BlueprintPropSpec[] = [];

    for (let rIdx = 0; rIdx < allRefs.length; rIdx++) {
      const refId = allRefs[rIdx];
      const refType = slotTypeById.get(refId) || (rIdx === 0 ? primaryType : 'prop');
      if (refType === 'full_scene' || backgrounds[refId]) {
        if (!backgroundAssetRef) backgroundAssetRef = refId;
      } else if (refType === 'prop' || props[refId]) {
        shotProps.push({
          type: 'custom',
          id: refId,
          propId: refId,
          assetRef: refId,
          position: shotProps.length % 2 === 0 ? 'right' : 'left',
          scale: 1,
        });
      } else if (characters[refId]) {
        const isPrimarySpeaker =
          sh.speakerId ? sh.speakerId === refId : shotChars.length === 0;
        const pos: BlueprintCharacterPosition =
          shotChars.length === 0
            ? sh.position || 'center'
            : shotChars.length === 1
              ? 'right'
              : 'left';
        shotChars.push({
          id: refId,
          characterId: refId,
          assetRef: refId,
          style: 'custom',
          position: pos,
          action: isPrimarySpeaker ? sh.action || 'speaking' : 'idle',
          expression: (sh.expression as BlueprintCharacterExpression) || 'confident',
          autoLimbs: false,
          autoTalkSwap: false,
          lockFeetToGround: true,
        });
      }
    }

    const activeSpeakerId =
      sh.speakerId && characters[sh.speakerId]
        ? sh.speakerId
        : shotChars[0]?.id || undefined;

    const blueprintShot: BlueprintShotSpec = {
      narration: sh.narration,
      durationSec,
      sceneType: 'custom',
      renderMode,
      background: backgroundAssetRef ? 'blank_canvas' : 'minimal_studio',
      ...(backgroundAssetRef ? { backgroundAssetRef } : { canvasBaseColor: '#0F172A' }),
      characters: shotChars,
      ...(shotProps.length > 0 ? { props: shotProps } : {}),
      cameraAngle: mapCameraAngle(sh.cameraAngle),
      cameraMove: sh.cameraMove || 'zoom_in',
      lightingMood: mapLightingMood(sh.lightingMood),
      ambientEffect: mapAmbientEffect(sh.ambientEffect),
      depthPreset: 'cinema_25d',
      easing: 'ease_in_out_cubic',
      transition: i === 0 ? 'cut' : 'smooth_fade',
    };

    v5Shots.push(blueprintShot);

    const shortCap = sh.caption || sh.title || sh.narration.split(/[।.!?\n]/)[0].slice(0, 64);
    scenes.push({
      scene_type: i === 0 ? 'cosmic_hook' : i === doc.shots.length - 1 ? 'cta_seal' : 'acharya_wisdom',
      camera_move: mapCameraMoveToV3(sh.cameraMove),
      duration_sec: durationSec,
      durationSec,
      kicker: sh.title || `Scene ${i + 1}`,
      caption: shortCap,
      narration: sh.narration,
      elevenlabs_script: sh.narration,
      houses: [1, 4, 7, 10],
      accent_keyword: 'guru',
      title: sh.title || `Scene ${i + 1}`,
      visual: sh.title || shortCap,
      slices: [],
      speakerCharacterId: activeSpeakerId,
      authoredDurationLocked: true,
      customAnim: {
        blueprintShot,
      },
    });
  }

  const combinedNarration = scenes.map((s) => s.narration).join('\n');
  const voiceMode: FreeHindiVoiceId = doc.audio?.voiceMode || 'hi_dialogue_swara_madhur';
  const bgmEnabled = doc.audio?.bgmEnabled !== false;
  const bgmMode = bgmEnabled ? doc.audio?.bgmMode || 'auto_match' : 'none';
  const brandName = doc.brandName ?? brand.brandName ?? '';
  const footerHandle = doc.footerHandle ?? brand.websiteCta ?? '';

  const storyboard: NormalizedStoryboardDoc = {
    schemaVersion: 'omniflow-master-blueprint-v5',
    renderMode,
    title,
    caption: scenes[0]?.caption || title,
    visual: title,
    language,
    preset: brand.visualPreset || 'storytelling',
    tone: brand.tone || 'story',
    narration: combinedNarration,
    elevenlabs_script: combinedNarration,
    brand: {
      name: brandName,
      logoUrl: brand.logoUrl || '',
      ...(brand.logoUrl ? { logo: brand.logoUrl } : {}),
      cta: footerHandle,
      ...(footerHandle ? { footerUrl: footerHandle } : {}),
      placementMode: brand.placementMode || 'always_on',
    },
    blueprintConfig: {
      depthMode: 'cinematic_parallax',
      wpm: 145,
      segmentationMode: 'sentence_punctuation',
      safeZoneLock1080x1920: true,
      devanagariAutoShrink: true,
      renderMode,
    },
    format: {
      aspectRatio,
      resolution: '1080p',
      fps: 60,
    },
    audio: {
      bgmEnabled,
      bgmMode,
      voiceMode,
      speechCadence: 1.0,
      cinemaSfx: true,
      masteringCurve: 'transparent_broadcast_14lufs',
    },
    assetLibrary,
    houses: [1, 4, 7, 10],
    slices: [],
    scenes,
  };

  const preset: OmniFlowSmartPresetFile = {
    schemaVersion: 'omniflow-master-blueprint-v5',
    presetKind: 'master_video_blueprint',
    presetName: title,
    language,
    topic: title,
    brandName,
    footerHandle,
    brand: {
      name: brandName,
      ...(brand.logoUrl ? { logo: brand.logoUrl } : {}),
      ...(footerHandle ? { footerUrl: footerHandle } : {}),
      placementMode: brand.placementMode || 'always_on',
    },
    description: `Compiled from omniflow-image-storyboard-v1 (${doc.imageSlots.length} image slots, ${v5Shots.length} shots).`,
    exportedAt: new Date().toISOString(),
    rich2dSceneEngineEnabled: true,
    renderMode,
    visualPreset: brand.visualPreset || 'storytelling',
    format: {
      aspectRatio,
      resolution: '1080p',
      fps: 60,
    },
    blueprintConfig: storyboard.blueprintConfig,
    audio: {
      voiceMode,
      speechCadence: 1.0,
      bgmEnabled,
      bgmMode: bgmMode as OmniFlowSmartPresetFile['audio']['bgmMode'],
      cinemaSfx: true,
      masteringCurve: 'transparent_broadcast_14lufs',
    },
    style: {
      name: `${title} Style`,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      accentGlow: '#F59E0B',
      atmosphere: 'golden_stardust',
      artDirectionNote: 'Image-to-Video Rigged Storyboard Pipeline (60 FPS)',
    },
    assetLibrary,
    shots: v5Shots,
    ...(warnings.length > 0 ? { importWarnings: warnings } : {}),
  };

  return {
    preset,
    storyboard,
    jsonText: JSON.stringify(preset, null, 2),
    warnings,
    shotCount: v5Shots.length,
    totalDurationSec: Number(totalDurationSec.toFixed(2)),
  };
}

export function createSampleImageStoryboardV1Json(): string {
  const sample: ImageStoryboardV1Doc = {
    schema: IMAGE_STORYBOARD_SCHEMA_V1,
    title: 'Samrat Hero Image Storyboard',
    language: 'hindi_devanagari',
    aspectRatio: '9:16',
    renderMode: 'volumetric_25d',
    audio: {
      voiceMode: 'hi_dialogue_swara_madhur',
      bgmEnabled: true,
      bgmMode: 'cinematic_rise',
    },
    imageSlots: [
      {
        slotId: 'temple_courtyard',
        type: 'full_scene',
        label: 'Temple Courtyard Backdrop',
        prompt: 'Golden sunrise over serene ancient sandstone courtyard, 9:16 vertical cinematic art',
      },
      {
        slotId: 'hero_aarav',
        type: 'character',
        label: 'Aarav (Hero)',
        facing: 'front',
        prompt: 'Full body animated Indian young sage wearing saffron kurta, clean white background',
      },
      {
        slotId: 'sacred_scroll',
        type: 'prop',
        label: 'Sacred Scroll',
        prompt: 'Ancient golden palm-leaf scroll tied with red ribbon, isolated white background',
      },
    ],
    shots: [
      {
        imageRef: 'temple_courtyard',
        secondaryRefs: ['hero_aarav'],
        durationSec: 4,
        title: 'Opening Scene',
        narration: 'Jab sahi disha milti hai, toh har mushkil aasan lagne lagti hai.',
        lightingMood: 'golden_hour',
        cameraMove: 'zoom_in',
        ambientEffect: 'sun_dust',
        speakerId: 'hero_aarav',
        expression: 'confident',
      },
      {
        imageRef: 'hero_aarav',
        secondaryRefs: ['sacred_scroll'],
        durationSec: 4.5,
        title: 'Secret Scroll',
        narration: 'Ye teen niyam aapki roz ki mehnat ko double kar sakte hain!',
        lightingMood: 'divine_glow',
        cameraMove: 'pan_right',
        ambientEffect: 'sparks',
        speakerId: 'hero_aarav',
        expression: 'happy',
      },
    ],
  };
  return JSON.stringify(sample, null, 2);
}

/**
 * Generates a ready-to-paste prompt for Gemini / ChatGPT / Claude that produces:
 * 1) A valid `omniflow-image-storyboard-v1` JSON (`imageSlots[]` + `shots[]`)
 * 2) Matching AI image generation prompts for every `slotId` (`slotId.png`,
 *    "isolated on clean solid white/studio background, front view" for characters & props).
 */
export function buildAiImageStoryboardPrompt(): string {
  return `You are an expert storyboard director & AI image prompt engineer for OmniFlow Studio.
Given my topic/script below, generate BOTH deliverables in one reply:

=== DELIVERABLE 1: VALID JSON (omniflow-image-storyboard-v1) ===
Output a single valid JSON block following this exact schema (no trailing commas, no markdown comments inside JSON):

{
  "schema": "omniflow-image-storyboard-v1",
  "title": "Short Engaging Video Title",
  "language": "hindi_devanagari",
  "aspectRatio": "9:16",
  "renderMode": "volumetric_25d",
  "audio": {
    "voiceMode": "hi_dialogue_swara_madhur",
    "bgmEnabled": true,
    "bgmMode": "auto_match"
  },
  "imageSlots": [
    {
      "slotId": "scene_backdrop_1",
      "type": "full_scene",
      "label": "Main Scene Backdrop",
      "prompt": "Atmospheric 9:16 background art without characters or text"
    },
    {
      "slotId": "hero_character",
      "type": "character",
      "label": "Main Character",
      "facing": "front",
      "prompt": "Full body character, isolated on clean solid white/studio background, front view, crisp silhouette, no text"
    },
    {
      "slotId": "key_prop",
      "type": "prop",
      "label": "Featured Prop",
      "prompt": "Detailed single object prop, isolated on clean solid white/studio background, front view, centered, no text"
    }
  ],
  "shots": [
    {
      "imageRef": "scene_backdrop_1",
      "secondaryRefs": ["hero_character", "key_prop"],
      "durationSec": 4.0,
      "title": "Hook Title",
      "narration": "Spoken voiceover line for this shot.",
      "lightingMood": "golden_hour",
      "cameraMove": "zoom_in",
      "cameraAngle": "medium",
      "ambientEffect": "sun_dust",
      "speakerId": "hero_character",
      "expression": "confident",
      "action": "speaking",
      "position": "center"
    }
  ]
}

STRICT RULES FOR JSON:
- Root "schema" MUST be exactly "omniflow-image-storyboard-v1".
- Every "slotId" in imageSlots[] must use lowercase snake_case (e.g. "hero_aarav", "temple_courtyard", "golden_coin").
- Each imageSlots[].type MUST be one of: "character" | "prop" | "full_scene".
- Every shot in shots[] MUST include: "imageRef", "durationSec" (1.2..30), "narration", "lightingMood", "cameraMove", "ambientEffect", and "speakerId" (matching a character slotId when a character speaks).
- Allowed "lightingMood": "auto" | "daylight" | "golden_hour" | "dramatic_night" | "neon" | "divine_glow".
- Allowed "cameraMove": "zoom_in" | "zoom_out" | "pan_left" | "pan_right" | "parallax_glide" | "beat_pulse".
- Allowed "ambientEffect": "none" | "sun_dust" | "rain" | "snow" | "sparks" | "petals" | "speed_lines" | "flower_shower" | "lightning" | "fireflies" | "divine_aura" | "confetti" | "mist".
- Allowed "language": "hindi_devanagari" | "hinglish" | "english" | "marathi" | "gujarati" | "bengali".

=== DELIVERABLE 2: MATCHING AI IMAGE GENERATION PROMPTS ===
Right after the JSON, list a numbered image prompt section for EVERY single slotId in imageSlots[] using this exact format so I can generate & batch-upload them:
- Filename: slotId.png (MUST match the exact slotId + .png, e.g., hero_aarav.png)
- For EVERY type: "character" and type: "prop" slot: the prompt MUST explicitly include "isolated on clean solid white/studio background, front view" with full-subject framing, clean edges, and zero text/watermarks.
- For EVERY type: "full_scene" slot: describe an edge-to-edge environment matching the chosen aspectRatio with NO embedded characters and NO text/logos.

=== MY VIDEO TOPIC / SCRIPT ===
[Paste your topic, story, or voiceover script here]`;
}

const RIG_IMAGE_MIME_RE = /^image\/(png|jpe?g|webp|svg\+xml|gif|avif)$/i;
const RIG_IMAGE_EXT_RE = /\.(png|jpe?g|webp|svg|gif|avif)$/i;

/**
 * Validates image files picked without strict HTML `accept="image/*"` (needed on Android Chrome
 * so Downloads / File Manager is shown instead of Gallery-only Photo Picker).
 * Checks both MIME type and extension because some Android file managers leave `file.type` blank.
 */
export function isSupportedRigImageFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type || '').trim();
  if (mime && RIG_IMAGE_MIME_RE.test(mime)) return true;
  return RIG_IMAGE_EXT_RE.test((file.name || '').trim());
}

/**
 * Validates JSON storyboard files picked from Android Downloads / File Manager (even when MIME is empty).
 */
export function isJsonStoryboardFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type || '').trim().toLowerCase();
  if (mime === 'application/json' || mime === 'text/json') return true;
  return /\.json$/i.test((file.name || '').trim());
}

/**
 * Infers a clean MIME type from extension when Android File Manager / Downloads leaves `file.type` empty `""`.
 */
export function inferRigMimeTypeFromName(name: string, currentType?: string): string {
  const existing = (currentType || '').trim();
  if (existing) return existing;
  const lower = (name || '').trim().toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

export function partitionUploadedStoryboardFiles<T extends { name: string; type?: string }>(
  files: T[],
): {
  jsonFiles: T[];
  imageFiles: T[];
  unsupportedFiles: T[];
} {
  const jsonFiles: T[] = [];
  const imageFiles: T[] = [];
  const unsupportedFiles: T[] = [];
  for (const f of files) {
    if (isJsonStoryboardFile(f)) jsonFiles.push(f);
    else if (isSupportedRigImageFile(f)) imageFiles.push(f);
    else unsupportedFiles.push(f);
  }
  return { jsonFiles, imageFiles, unsupportedFiles };
}



