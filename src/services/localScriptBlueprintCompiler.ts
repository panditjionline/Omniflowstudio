/**
 * OmniFlow Hybrid Pro Mode — Deterministic Local Script-to-JSON-to-MP4 Compiler (v5)
 *
 * 100% client-side, zero-AI, zero-token deterministic JavaScript compiler.
 * Converts any plain script (any language, any niche, any topic) into a valid
 * OmniFlow v5 NormalizedStoryboardDoc ready for immediate live preview & local
 * WebCodecs MP4 export — without requiring any API key or coding knowledge.
 *
 * Also supports applying Direct JSON Blueprint Controls (2.5D Depth Preset,
 * Auto-Pacing WPM & Segmentation Rule, 1080x1920 Devanagari Safe-Zone Lock,
 * and Master BGM ON/OFF) cleanly onto an existing storyboard JSON in place
 * while preserving custom characters, props, layers[], and customOverride.
 */

import {
  CreatorBrandProfile,
  DEFAULT_BRAND_PROFILE,
} from '../data/creatorPresets';
import type { BgmMode } from './browserNativeMp4Engine';
import { resolveDefaultShotTransition } from './exportPipelineHelpers';
import type {
  BlueprintCameraAngle,
  BlueprintCharacterSpec,
  BlueprintDepthPreset,
  BlueprintLightingMood,
  BlueprintMotionEasing,
  BlueprintRenderMode,
  BlueprintShotSpec,
  BlueprintTransitionType,
  NormalizedStoryboardDoc,
  StoryboardSceneItem,
  V3CameraMove,
  V3SceneType,
} from './mp4DirectorService';
import {
  looksLikeBlueprintJsonPayload,
  resolveEffectiveToneLabel,
  stripSsmlBreakTags,
  validateAndRepairStoryboardJson,
} from './mp4DirectorService';
import {
  generateViralSocialSeoPack,
  toStoryboardSeoMetadata,
} from './socialSeoGenerator';
import { estimatePhoneticWordWeight } from './lipSyncVisemeAnalyzer';
import type { CinemaVisualStylePreset } from './cinemaStyleStore';
import { inferBlueprintShotForScene } from './masterBlueprintAiEngine';
import type { RenderAspectRatio } from './mp4DirectorService';
import { sanitizeAndNormalizeBlueprint } from './blueprintContractSanitizer';
import { createCompactAiBuilderContract } from './blueprintSchemaValidator';

export type ProDepthModePreset =
  | 'cinematic_parallax'
  | 'storybook_zoom'
  | 'minimalist_focus'
  | 'custom';

export type ProSegmentationRule = 'sentence_punctuation' | 'short_punchy' | 'paragraph';

export interface ProBlueprintCompilerConfig {
  depthMode: ProDepthModePreset;
  /** Target speaking speed in Words Per Minute (clamped 100..200, default 145) */
  wpm: number;
  segmentationMode: ProSegmentationRule;
  /** Locks captions & title inside 1080x1920 vertical Shorts/Reels safe margins */
  safeZoneLock1080x1920: boolean;
  /** Automatically shrinks long Devanagari / multi-script captions so glyphs never clip */
  devanagariAutoShrink: boolean;
  /** Synced directly with audio.bgmEnabled in JSON */
  bgmEnabled: boolean;
  bgmMode?: BgmMode;
  /** Pro Mode Master Toggle: automatically compile script -> v4 JSON & bind to 2D/2.5D renderer */
  autoTriggerJsonBlueprint: boolean;
  /** Optional Volumetric 3D-Look toggle ('2d' default OFF, or 'volumetric_25d') */
  renderMode?: BlueprintRenderMode;
}

export const DEFAULT_PRO_BLUEPRINT_CONFIG: ProBlueprintCompilerConfig = {
  depthMode: 'cinematic_parallax',
  wpm: 145,
  segmentationMode: 'sentence_punctuation',
  safeZoneLock1080x1920: true,
  devanagariAutoShrink: true,
  bgmEnabled: true,
  bgmMode: 'auto_match',
  autoTriggerJsonBlueprint: true,
  renderMode: 'volumetric_25d',
};

export interface ProDepthPresetMeta {
  id: ProDepthModePreset;
  label: string;
  shortDesc: string;
  engineDepthPreset: BlueprintDepthPreset;
  easing: BlueprintMotionEasing;
}

export const PRO_DEPTH_MODE_OPTIONS: ProDepthPresetMeta[] = [
  {
    id: 'cinematic_parallax',
    label: 'Cinematic Parallax',
    shortDesc: 'Multi-plane 2.5D depth, dolly zooms & smooth easing',
    engineDepthPreset: 'cinema_25d',
    easing: 'ease_in_out_cubic',
  },
  {
    id: 'storybook_zoom',
    label: 'Storybook Zoom',
    shortDesc: 'Deep diorama staging, soft spring zooms & warm lighting',
    engineDepthPreset: 'deep_diorama',
    easing: 'spring_soft',
  },
  {
    id: 'minimalist_focus',
    label: 'Minimalist Focus',
    shortDesc: 'Clean subtle parallax, crisp cuts & uncluttered framing',
    engineDepthPreset: 'subtle_parallax',
    easing: 'ease_out_cubic',
  },
  {
    id: 'custom',
    label: 'Custom JSON',
    shortDesc: 'Preserve per-shot depthPreset, layers[] & customOverride',
    engineDepthPreset: 'cinema_25d',
    easing: 'ease_in_out_cubic',
  },
];

export const PRO_SEGMENTATION_OPTIONS: Array<{
  id: ProSegmentationRule;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'sentence_punctuation',
    label: 'Sentence & Punctuation (। . ! ?)',
    shortDesc: 'Splits naturally on sentences & full stops',
  },
  {
    id: 'short_punchy',
    label: 'Short Punchy Cuts (7–12 words)',
    shortDesc: 'Fast retention pacing for Shorts & Reels',
  },
  {
    id: 'paragraph',
    label: 'Paragraph Beats (Line Breaks)',
    shortDesc: 'Keeps each paragraph or line block as one shot',
  },
];

const STORAGE_PRO_BLUEPRINT_CONFIG_KEY = 'omniflow_pro_blueprint_config_v1';

export function loadSavedProBlueprintConfig(): ProBlueprintCompilerConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_PRO_BLUEPRINT_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_PRO_BLUEPRINT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ProBlueprintCompilerConfig>;
    const depthMode: ProDepthModePreset =
      parsed.depthMode === 'storybook_zoom' ||
      parsed.depthMode === 'minimalist_focus' ||
      parsed.depthMode === 'custom'
        ? parsed.depthMode
        : 'cinematic_parallax';
    const segmentationMode: ProSegmentationRule =
      parsed.segmentationMode === 'short_punchy' || parsed.segmentationMode === 'paragraph'
        ? parsed.segmentationMode
        : 'sentence_punctuation';
    const wpm =
      typeof parsed.wpm === 'number' && Number.isFinite(parsed.wpm)
        ? Math.max(100, Math.min(200, Math.round(parsed.wpm)))
        : 145;
    return {
      depthMode,
      wpm,
      segmentationMode,
      safeZoneLock1080x1920: parsed.safeZoneLock1080x1920 !== false,
      devanagariAutoShrink: parsed.devanagariAutoShrink !== false,
      bgmEnabled: parsed.bgmEnabled !== false,
      bgmMode: parsed.bgmMode || 'auto_match',
      autoTriggerJsonBlueprint: parsed.autoTriggerJsonBlueprint !== false,
      renderMode: parsed.renderMode === '2d' ? '2d' : 'volumetric_25d',
    };
  } catch {
    return { ...DEFAULT_PRO_BLUEPRINT_CONFIG };
  }
}

export function saveProBlueprintConfig(cfg: ProBlueprintCompilerConfig): void {
  try {
    window.localStorage.setItem(STORAGE_PRO_BLUEPRINT_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export interface SegmentedScriptShot {
  narration: string;
  caption: string;
  durationSec: number;
  wordCount: number;
  speaker?: 'male' | 'female';
}

function countWordsUniversal(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function extractSpeakerPrefix(rawLine: string): {
  text: string;
  speaker?: 'male' | 'female';
} {
  const trimmed = rawLine.trim();
  const femaleMatch = trimmed.match(
    /^(?:\[\s*(?:female|swara|woman|lady|girl|narrator_f)\s*\]|(?:female|swara|महिला|स्वरा)\s*[:\-–—])\s*/i,
  );
  if (femaleMatch) {
    return { text: trimmed.slice(femaleMatch[0].length).trim(), speaker: 'female' };
  }
  const maleMatch = trimmed.match(
    /^(?:\[\s*(?:male|madhur|man|acharya|pandit|narrator_m|host)\s*\]|(?:male|madhur|पुरुष|मधुर|आचार्य)\s*[:\-–—])\s*/i,
  );
  if (maleMatch) {
    return { text: trimmed.slice(maleMatch[0].length).trim(), speaker: 'male' };
  }
  return { text: trimmed };
}

/**
 * Deterministic WPM duration formula with natural punctuation breathing pause.
 * Works identically for Hindi/Devanagari, Hinglish, English, and any other script.
 */
export function computeDeterministicShotDurationSec(
  text: string,
  wpm: number,
  voiceRate = 1.0,
): number {
  const safeWpm = Math.max(100, Math.min(200, Number.isFinite(wpm) ? wpm : 145));
  const safeRate = Math.max(0.75, Math.min(1.35, Number.isFinite(voiceRate) && voiceRate > 0 ? voiceRate : 1.0));
  const tokens = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const words = countWordsUniversal(text);
  // Phonetic syllable-weighted effective word count (~5.4 phonetic units per average spoken word)
  const phoneticUnits = tokens.reduce((acc, tok) => acc + estimatePhoneticWordWeight(tok), 0);
  const phoneticWordEq = phoneticUnits > 0 ? phoneticUnits / 5.4 : words;
  const effectiveWords = Math.max(2, words * 0.45 + phoneticWordEq * 0.55);
  const commaCount = (text.match(/[,;،、]/g) || []).length;
  const terminalCount = (text.match(/[।.!?؟]/g) || []).length;
  const baseSec = (effectiveWords / (safeWpm * safeRate)) * 60;
  const pauseBonus = Math.min(1.15, commaCount * 0.14 + Math.max(0, terminalCount - 1) * 0.22 + 0.32);
  const clamped = Math.max(1.8, Math.min(12.5, baseSec + pauseBonus));
  return Math.round(clamped * 10) / 10;
}

/**
 * Splits any plain script into timed shot segments using the user's Auto-Pacing & Timing Rule.
 */
export function segmentScriptByPacingRule(
  rawScript: string,
  segmentationMode: ProSegmentationRule,
  wpm: number,
): SegmentedScriptShot[] {
  const normalizedInput = stripSsmlBreakTags(rawScript || '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!normalizedInput) return [];

  const rawChunks: Array<{ text: string; speaker?: 'male' | 'female' }> = [];

  if (segmentationMode === 'paragraph') {
    const blocks = normalizedInput
      .split(/\n+/)
      .map((b) => b.trim())
      .filter(Boolean);
    for (const block of blocks) {
      const parsed = extractSpeakerPrefix(block);
      if (parsed.text) rawChunks.push(parsed);
    }
  } else {
    // Split on explicit line breaks first so intentional script beats stay respected
    const lines = normalizedInput
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      const { text: cleanLine, speaker } = extractSpeakerPrefix(line);
      if (!cleanLine) continue;

      // Split on sentence-ending punctuation (Devanagari danda ।, ., !, ?, Urdu ؟)
      const sentenceMatches = cleanLine.match(/[^।.!?؟]+[।.!?؟]?/g) || [cleanLine];
      for (const rawSentence of sentenceMatches) {
        const sentence = rawSentence.trim();
        if (!sentence) continue;

        if (segmentationMode === 'short_punchy') {
          const words = sentence.split(/\s+/).filter(Boolean);
          if (words.length <= 12) {
            rawChunks.push({ text: sentence, speaker });
          } else {
            // Split long sentences on commas/clauses first, then chunk cleanly at ~9-11 words
            const clauses = sentence
              .split(/(?<=[,;:\-–—])\s+/)
              .map((c) => c.trim())
              .filter(Boolean);
            for (const clause of clauses) {
              const cWords = clause.split(/\s+/).filter(Boolean);
              if (cWords.length <= 12) {
                rawChunks.push({ text: clause, speaker });
              } else {
                const targetLen = cWords.length <= 18 ? Math.ceil(cWords.length / 2) : 10;
                for (let i = 0; i < cWords.length; i += targetLen) {
                  const slice = cWords.slice(i, i + targetLen).join(' ').trim();
                  if (slice) rawChunks.push({ text: slice, speaker });
                }
              }
            }
          }
        } else {
          // sentence_punctuation: keep whole sentence unless extremely long (> 26 words)
          const words = sentence.split(/\s+/).filter(Boolean);
          if (words.length <= 26) {
            rawChunks.push({ text: sentence, speaker });
          } else {
            const mid = Math.ceil(words.length / 2);
            rawChunks.push({ text: words.slice(0, mid).join(' '), speaker });
            rawChunks.push({ text: words.slice(mid).join(' '), speaker });
          }
        }
      }
    }
  }

  // Merge tiny stray 1-2 word fragments into the previous chunk (except if it's the only chunk)
  const merged: Array<{ text: string; speaker?: 'male' | 'female' }> = [];
  for (const chunk of rawChunks) {
    const wc = countWordsUniversal(chunk.text);
    if (
      wc <= 2 &&
      merged.length > 0 &&
      merged[merged.length - 1].speaker === chunk.speaker &&
      countWordsUniversal(merged[merged.length - 1].text) <= 18
    ) {
      merged[merged.length - 1].text = `${merged[merged.length - 1].text} ${chunk.text}`.trim();
    } else {
      merged.push({ ...chunk });
    }
  }

  return merged.map((chunk) => {
    const cleanText = chunk.text.replace(/\s+/g, ' ').trim();
    return {
      narration: cleanText,
      caption: cleanText,
      durationSec: computeDeterministicShotDurationSec(cleanText, wpm),
      wordCount: countWordsUniversal(cleanText),
      ...(chunk.speaker ? { speaker: chunk.speaker } : {}),
    };
  });
}

function buildDepthOverridesForShot(
  depthMode: ProDepthModePreset,
  index: number,
  totalScenes: number,
  existing?: BlueprintShotSpec,
): Partial<BlueprintShotSpec> {
  const hasExplicit25dCamera = Boolean(
    existing?.camera ||
      typeof existing?.pitchDeg === 'number' ||
      typeof existing?.rollDeg === 'number' ||
      typeof existing?.fromOrbitDeg === 'number' ||
      typeof existing?.toOrbitDeg === 'number' ||
      (existing?.cameraAngle &&
        ['top_bird_eye', 'high_angle', 'low_angle_hero', 'dutch_tilt', 'orbit360'].includes(
          existing.cameraAngle,
        )),
  );
  const preserved25dFields: Partial<BlueprintShotSpec> = hasExplicit25dCamera
    ? {
        ...(existing?.camera ? { camera: existing.camera } : {}),
        ...(existing?.cameraAngle ? { cameraAngle: existing.cameraAngle } : {}),
        ...(existing?.cameraMove ? { cameraMove: existing.cameraMove } : {}),
        ...(typeof existing?.pitchDeg === 'number' ? { pitchDeg: existing.pitchDeg } : {}),
        ...(typeof existing?.rollDeg === 'number' ? { rollDeg: existing.rollDeg } : {}),
        ...(typeof existing?.orbitDeg === 'number' ? { orbitDeg: existing.orbitDeg } : {}),
        ...(typeof existing?.fromOrbitDeg === 'number' ? { fromOrbitDeg: existing.fromOrbitDeg } : {}),
        ...(typeof existing?.toOrbitDeg === 'number' ? { toOrbitDeg: existing.toOrbitDeg } : {}),
      }
    : {};

  if (depthMode === 'custom') {
    return {
      depthPreset: existing?.depthPreset || 'cinema_25d',
      easing: existing?.easing || 'ease_in_out_cubic',
      ...preserved25dFields,
    };
  }

  const isFirst = index === 0;
  const isLast = index === totalScenes - 1;

  if (depthMode === 'storybook_zoom') {
    const moves = ['zoom_in', 'slow_dolly', 'beat_pulse', 'pan_right', 'zoom_out'];
    const angles: BlueprintCameraAngle[] = ['wide', 'medium', 'close_up', 'medium'];
    const transitions: BlueprintTransitionType[] = ['smooth_fade', 'slide_left', 'smooth_fade'];
    const defaultKeyframes =
      existing?.cameraKeyframes && existing.cameraKeyframes.length > 0
        ? existing.cameraKeyframes
        : index % 2 === 0
          ? [
              { t: 0, x: 50, y: 52, zoom: 1.0 },
              { t: 1, x: 50, y: 49, zoom: 1.12, easing: 'ease_in_out' as const },
            ]
          : [
              { t: 0, x: 48, y: 50, zoom: 1.1 },
              { t: 1, x: 52, y: 50, zoom: 1.02, easing: 'ease_in_out' as const },
            ];
    return {
      depthPreset: 'deep_diorama',
      easing: 'spring_soft',
      cameraMove: isFirst ? 'zoom_in' : moves[index % moves.length],
      cameraAngle: isFirst ? 'wide' : isLast ? 'medium' : angles[index % angles.length],
      cameraZoom: isFirst ? 1.12 : 1.06 + (index % 3) * 0.04,
      cameraKeyframes: defaultKeyframes,
      lightingMood: (existing?.lightingMood && existing.lightingMood !== 'auto'
        ? existing.lightingMood
        : 'golden_hour') as BlueprintLightingMood,
      lighting: {
        volumetricLayers: existing?.lighting?.volumetricLayers ?? 2,
        glowIntensity: existing?.lighting?.glowIntensity ?? 1.08,
      },
      rimLightIntensity: existing?.rimLightIntensity ?? 0.78,
      ...(existing?.particleEmitters && existing.particleEmitters.length > 0
        ? { particleEmitters: existing.particleEmitters }
        : {
            particleEmitters: [
              {
                id: `auto_ambient_${index}`,
                x: 0.5,
                y: 0.36,
                width: 0.9,
                height: 0.55,
                shape: 'spark' as const,
                count: 14,
                layer: 'behind_characters' as const,
              },
            ],
          }),
      transition: isFirst ? 'smooth_fade' : transitions[index % transitions.length],
      ...preserved25dFields,
    };
  }

  if (depthMode === 'minimalist_focus') {
    const moves = ['slow_dolly', 'zoom_in', 'slow_dolly'];
    return {
      depthPreset: 'subtle_parallax',
      easing: 'ease_out_cubic',
      cameraMove: moves[index % moves.length],
      cameraAngle: 'medium',
      cameraZoom: 1.03,
      lighting: {
        volumetricLayers: existing?.lighting?.volumetricLayers ?? 1,
        glowIntensity: existing?.lighting?.glowIntensity ?? 0.9,
      },
      transition: isFirst ? 'smooth_fade' : index % 2 === 0 ? 'cut' : 'smooth_fade',
      ...preserved25dFields,
    };
  }

  // Default: cinematic_parallax
  const moves = ['zoom_in', 'pan_right', 'slow_dolly', 'pan_left', 'zoom_out'];
  const angles: BlueprintCameraAngle[] = ['wide', 'medium', 'close_up', 'low_angle', 'medium'];
  const transitions: BlueprintTransitionType[] = ['smooth_fade', 'zoom_through', 'slide_left', 'smooth_fade'];
  const defaultCinematicKeyframes =
    existing?.cameraKeyframes && existing.cameraKeyframes.length > 0
      ? existing.cameraKeyframes
      : isFirst
        ? [
            { t: 0, x: 50, y: 52, zoom: 1.0 },
            { t: 1, x: 50, y: 48, zoom: 1.14, easing: 'ease_in_out' as const },
          ]
        : index % 3 === 1
          ? [
              { t: 0, x: 47, y: 50, zoom: 1.04 },
              { t: 1, x: 53, y: 50, zoom: 1.1, easing: 'ease_in_out' as const },
            ]
          : index % 3 === 2
            ? [
                { t: 0, x: 53, y: 50, zoom: 1.12 },
                { t: 1, x: 48, y: 50, zoom: 1.02, easing: 'ease_in_out' as const },
              ]
            : [
                { t: 0, x: 50, y: 50, zoom: 1.02 },
                { t: 1, x: 50, y: 48, zoom: 1.11, easing: 'ease_in_out' as const },
              ];
  return {
    depthPreset: 'cinema_25d',
    easing: 'ease_in_out_cubic',
    cameraMove: isFirst ? 'zoom_in' : moves[index % moves.length],
    cameraAngle: isFirst ? 'wide' : isLast ? 'medium' : angles[index % angles.length],
    cameraZoom: isFirst ? 1.1 : 1.05 + (index % 3) * 0.04,
    cameraKeyframes: defaultCinematicKeyframes,
    lighting: {
      volumetricLayers: existing?.lighting?.volumetricLayers ?? 2,
      glowIntensity: existing?.lighting?.glowIntensity ?? 1.05,
    },
    rimLightIntensity: existing?.rimLightIntensity ?? 0.78,
    ...(existing?.particleEmitters && existing.particleEmitters.length > 0
      ? { particleEmitters: existing.particleEmitters }
      : {
          particleEmitters: [
            {
              id: `auto_ambient_${index}`,
              x: 0.5,
              y: 0.34,
              width: 0.92,
              height: 0.58,
              shape: 'spark' as const,
              count: 14,
              layer: 'behind_characters' as const,
            },
          ],
        }),
    transition: isFirst ? 'smooth_fade' : transitions[index % transitions.length],
    ...preserved25dFields,
  };
}

function buildSafeZoneOverride(config: ProBlueprintCompilerConfig): BlueprintShotSpec['customOverride'] {
  if (!config.safeZoneLock1080x1920) {
    return {
      safeZoneOverride: {
        autoShrink: config.devanagariAutoShrink,
      },
    };
  }
  // Strictly locks captions inside 1080x1920 Reels/Shorts safe zone (avoiding right action bar & bottom UI)
  return {
    safeZoneOverride: {
      captionYNorm: 0.825,
      maxCaptionWidthNorm: 0.84,
      minFontPx: 18,
      autoShrink: config.devanagariAutoShrink,
    },
  };
}

function makeShortSceneTitle(narration: string, index: number, total: number): string {
  const clean = narration.replace(/[।.!?؟,:;'"()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = clean.split(' ').filter(Boolean);
  if (words.length === 0) {
    return index === 0 ? 'Opening Hook' : index === total - 1 ? 'Closing Note' : `Scene ${index + 1}`;
  }
  return words.slice(0, 5).join(' ');
}

function makeKickerForPosition(index: number, total: number): string {
  if (index === 0) return 'HOOK';
  if (index === total - 1 && total >= 3) return 'TAKEAWAY';
  return `SCENE ${String(index + 1).padStart(2, '0')}`;
}

/**
 * Compiles any plain script into a complete, schema-valid v5 NormalizedStoryboardDoc
 * locally in milliseconds (0 tokens, 0 API calls).
 */
export function compileScriptToV5BlueprintJson(params: {
  script: string;
  title?: string;
  brand?: CreatorBrandProfile;
  activeStyle?: CinemaVisualStylePreset | null;
  config: ProBlueprintCompilerConfig;
  preferredCharacters?: BlueprintCharacterSpec[];
  aspectRatio?: RenderAspectRatio;
}): {
  storyboard: NormalizedStoryboardDoc;
  formattedJson: string;
  shotCount: number;
  totalDurationSec: number;
  repairs: string[];
  warnings: string[];
} {
  const {
    script,
    title,
    brand = DEFAULT_BRAND_PROFILE,
    activeStyle = null,
    config,
    preferredCharacters,
    aspectRatio = '9:16',
  } = params;

  // CRITICAL GUARD: If the input is already a structured Blueprint JSON (even with markdown fences,
  // trailing commas, or surrounding chat prose), parse it cleanly into shots and NEVER segment JSON as speech!
  if (looksLikeBlueprintJsonPayload(script)) {
    const repaired = validateAndRepairStoryboardJson(script, brand, { aspectRatio });
    if (repaired.ok && repaired.normalized.scenes.length > 0) {
      const synced = applyDirectBlueprintControlsToStoryboard({
        storyboard: repaired.normalized,
        config: { ...config, depthMode: 'custom' },
        recalculateTiming: false,
        resegmentFromScript: false,
        brand,
        activeStyle,
        aspectRatio,
      });
      const sanitized = sanitizeAndNormalizeBlueprint(synced, {
        aspectRatio,
        hasLockedExternalAudio: false,
      });
      const totalDur =
        Math.round(
          sanitized.normalized.scenes.reduce((acc, s) => acc + (s.durationSec || 3.5), 0) * 10,
        ) / 10;
      return {
        storyboard: sanitized.normalized,
        formattedJson: JSON.stringify(sanitized.normalized, null, 2),
        shotCount: sanitized.normalized.scenes.length,
        totalDurationSec: totalDur,
        repairs: Array.from(new Set([...repaired.repairs, ...sanitized.repairs])),
        warnings: Array.from(new Set([...repaired.warnings, ...sanitized.warnings])),
      };
    }
  }

  const segments = segmentScriptByPacingRule(script, config.segmentationMode, config.wpm);
  const safeSegments: SegmentedScriptShot[] =
    segments.length > 0
      ? segments
      : [
          {
            narration: 'Welcome to your new story. Paste your script above and click Compile to generate scenes locally.',
            caption: 'Paste your script and click Compile to generate scenes locally.',
            durationSec: 4.0,
            wordCount: 15,
          },
        ];

  const derivedTitle =
    (title || '').trim() || makeShortSceneTitle(safeSegments[0].narration, 0, safeSegments.length);

  // Only pass explicitly provided preferredCharacters (e.g. Style-Only DNA); NEVER silently hijack
  // multi-character scripts with a global library override or freeze Shot 1's single character across all shots!
  const explicitPreferredCast: BlueprintCharacterSpec[] | undefined =
    preferredCharacters && preferredCharacters.length > 0 ? preferredCharacters : undefined;

  const scenes: StoryboardSceneItem[] = safeSegments.map((seg, idx) => {
    const defaultSceneType: V3SceneType =
      idx === 0 ? 'cosmic_hook' : idx === safeSegments.length - 1 ? 'cta_seal' : 'growth_chart';
    const defaultCamMove: V3CameraMove =
      idx === 0 ? 'zoom_in' : idx % 2 === 1 ? 'pan_right' : 'pan_left';
    const baseScene: StoryboardSceneItem = {
      scene_type: defaultSceneType,
      camera_move: defaultCamMove,
      duration_sec: seg.durationSec,
      durationSec: seg.durationSec,
      kicker: '',
      title: makeShortSceneTitle(seg.narration, idx, safeSegments.length),
      caption: seg.caption,
      narration: seg.narration,
      elevenlabs_script: seg.narration,
      houses: [],
      accent_keyword: 'guru',
      slices: [],
      visual: activeStyle?.name ? `${activeStyle.name} 2.5D scene` : '2.5D animated storytelling scene',
      ...(seg.speaker ? { speaker: seg.speaker } : {}),
    };

    const inferredBp = inferBlueprintShotForScene({
      scene: baseScene,
      index: idx,
      totalScenes: safeSegments.length,
      visualPreset: brand.visualPreset,
      style: activeStyle,
      topicHint: derivedTitle,
      preferredCharacters: explicitPreferredCast,
    });

    const depthPatch = buildDepthOverridesForShot(
      config.depthMode,
      idx,
      safeSegments.length,
      inferredBp,
    );
    const safeZonePatch = buildSafeZoneOverride(config);

    const finalBp: BlueprintShotSpec = {
      ...inferredBp,
      ...depthPatch,
      transition: resolveDefaultShotTransition(inferredBp.transition, idx),
      durationSec: seg.durationSec,
      captionAutoShrink: config.devanagariAutoShrink,
      customOverride: {
        ...(inferredBp.customOverride || {}),
        ...(safeZonePatch || {}),
        safeZoneOverride: {
          ...(inferredBp.customOverride?.safeZoneOverride || {}),
          ...(safeZonePatch?.safeZoneOverride || {}),
        },
      },
    };

    const firstSpeakerId =
      finalBp.speakerCharacterId ||
      finalBp.characters?.[0]?.characterId ||
      undefined;

    return {
      ...baseScene,
      ...(firstSpeakerId ? { speakerCharacterId: firstSpeakerId } : {}),
      customAnim: {
        ...(baseScene.customAnim || {}),
        ...(activeStyle?.id ? { cinemaStyleId: activeStyle.id } : {}),
        blueprintShot: finalBp,
      },
    };
  });

  const joinedNarration = scenes.map((s) => s.narration).join(' ').trim();
  const totalDurationSec =
    Math.round(scenes.reduce((acc, s) => acc + (s.durationSec || 3.5), 0) * 10) / 10;

  const storyboard: NormalizedStoryboardDoc = {
    _aiBuilderContract: createCompactAiBuilderContract() as unknown as Record<string, unknown>,
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: derivedTitle,
    caption: scenes[0]?.caption || derivedTitle,
    visual: activeStyle?.name || 'OmniFlow Hybrid 2.5D Cinema',
    language: brand.language,
    preset: brand.visualPreset,
    tone: resolveEffectiveToneLabel(brand),
    narration: joinedNarration,
    elevenlabs_script: joinedNarration,
    brand: {
      name: brand.brandName.trim() || DEFAULT_BRAND_PROFILE.brandName,
      logoUrl: brand.logoUrl.trim(),
      ...(brand.logoUrl.trim() ? { logo: brand.logoUrl.trim() } : {}),
      cta: brand.websiteCta.trim(),
      ...(brand.websiteCta.trim() ? { footerUrl: brand.websiteCta.trim() } : {}),
      placementMode: brand.placementMode || 'always_on',
      ...(brand.customBrandShots?.trim()
        ? { customBrandShots: brand.customBrandShots.trim() }
        : {}),
    },
    renderMode: config.renderMode === '2d' ? '2d' : 'volumetric_25d',
    blueprintConfig: {
      depthMode: config.depthMode,
      wpm: config.wpm,
      segmentationMode: config.segmentationMode,
      safeZoneLock1080x1920: config.safeZoneLock1080x1920,
      devanagariAutoShrink: config.devanagariAutoShrink,
      renderMode: config.renderMode === '2d' ? '2d' : 'volumetric_25d',
    },
    audio: {
      bgmEnabled: config.bgmEnabled,
      ...(config.bgmMode ? { bgmMode: config.bgmEnabled ? config.bgmMode : 'none' } : {}),
    },
    houses: [],
    slices: [],
    scenes,
  };

  const computedSeoPack = generateViralSocialSeoPack({
    storyboard,
    brand,
    topicHint: derivedTitle,
  });
  storyboard.seo = toStoryboardSeoMetadata(computedSeoPack);

  const sanitized = sanitizeAndNormalizeBlueprint(storyboard, {
    aspectRatio,
    hasLockedExternalAudio: false,
  });
  const finalTotalDurationSec =
    Math.round(
      sanitized.normalized.scenes.reduce((acc, s) => acc + (s.durationSec || 3.5), 0) * 10,
    ) / 10;

  return {
    storyboard: sanitized.normalized,
    formattedJson: JSON.stringify(sanitized.normalized, null, 2),
    shotCount: sanitized.normalized.scenes.length,
    totalDurationSec: finalTotalDurationSec || totalDurationSec,
    repairs: sanitized.repairs,
    warnings: sanitized.warnings,
  };
}

/**
 * Applies Direct JSON Blueprint Controls live onto an existing storyboard JSON
 * without discarding custom characters, props, layers[], or customOverride matrices.
 */
export function applyDirectBlueprintControlsToStoryboard(params: {
  storyboard: NormalizedStoryboardDoc;
  config: ProBlueprintCompilerConfig;
  recalculateTiming?: boolean;
  resegmentFromScript?: boolean;
  brand?: CreatorBrandProfile;
  activeStyle?: CinemaVisualStylePreset | null;
  aspectRatio?: RenderAspectRatio;
}): NormalizedStoryboardDoc {
  const {
    storyboard,
    config,
    recalculateTiming = false,
    resegmentFromScript = false,
    brand,
    activeStyle,
    aspectRatio = '9:16',
  } = params;

  if (resegmentFromScript) {
    const fullScript = storyboard.scenes
      .map((s) => s.narration || s.caption)
      .filter(Boolean)
      .join('\n');
    const existingChars = storyboard.scenes[0]?.customAnim?.blueprintShot?.characters;
    return compileScriptToV5BlueprintJson({
      script: fullScript || storyboard.narration,
      title: storyboard.title,
      brand,
      activeStyle,
      config,
      preferredCharacters: existingChars,
      aspectRatio,
    }).storyboard;
  }

  const total = storyboard.scenes.length;
  const safeZonePatch = buildSafeZoneOverride(config);

  const nextScenes: StoryboardSceneItem[] = storyboard.scenes.map((scene, idx) => {
    const nextDuration = recalculateTiming
      ? computeDeterministicShotDurationSec(scene.narration || scene.caption || '', config.wpm)
      : scene.durationSec;

    const existingBp = scene.customAnim?.blueprintShot;
    const depthPatch = buildDepthOverridesForShot(config.depthMode, idx, total, existingBp);

    const nextBp: BlueprintShotSpec = {
      ...(existingBp || {
        narration: scene.narration || scene.caption || '',
      }),
      ...depthPatch,
      durationSec: nextDuration,
      captionAutoShrink: config.devanagariAutoShrink,
      customOverride: {
        ...(existingBp?.customOverride || {}),
        ...(safeZonePatch || {}),
        safeZoneOverride: {
          ...(existingBp?.customOverride?.safeZoneOverride || {}),
          ...(safeZonePatch?.safeZoneOverride || {}),
        },
      },
    };

    return {
      ...scene,
      duration_sec: nextDuration,
      durationSec: nextDuration,
      customAnim: {
        ...(scene.customAnim || {}),
        blueprintShot: nextBp,
      },
    };
  });

  return sanitizeAndNormalizeBlueprint(
    {
      ...storyboard,
      schemaVersion: 'omniflow-master-blueprint-v4',
      ...(config.renderMode ? { renderMode: config.renderMode } : {}),
      blueprintConfig: {
        depthMode: config.depthMode,
        wpm: config.wpm,
        segmentationMode: config.segmentationMode,
        safeZoneLock1080x1920: config.safeZoneLock1080x1920,
        devanagariAutoShrink: config.devanagariAutoShrink,
        ...(config.renderMode ? { renderMode: config.renderMode } : {}),
      },
      audio: {
        ...(storyboard.audio || {}),
        bgmEnabled: config.bgmEnabled,
        ...(config.bgmMode ? { bgmMode: config.bgmEnabled ? config.bgmMode : 'none' } : {}),
      },
      scenes: nextScenes,
    },
    { aspectRatio, hasLockedExternalAudio: !recalculateTiming },
  ).normalized;
}
