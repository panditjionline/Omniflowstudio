/**
 * OmniFlow Universal File Importer (Adapter Layer)
 *
 * Keeps the core rendering engine 100% JSON-first by converting practical
 * external creator formats (.txt, .md, .csv, .srt, .vtt, .svg, .png, .webp)
 * into schema-valid OmniFlow Master Blueprint JSON (`OmniFlowSmartPresetFile`)
 * or standard `BlueprintCustomLayerSpec` / `BlueprintPropSpec` / Vault assets
 * with strict validation and sanitization.
 */

import { CreatorBrandProfile, DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import type { BgmMode } from './browserNativeMp4Engine';
import type {
  BlueprintBackgroundId,
  BlueprintCameraAngle,
  BlueprintCustomLayerSpec,
  BlueprintDialogueTurn,
  BlueprintLightingMood,
  BlueprintPropSpec,
  BlueprintShotSpec,
  BlueprintTransitionType,
  NormalizedStoryboardDoc,
  RenderAspectRatio,
} from './mp4DirectorService';
import type { OmniFlowSmartPresetFile } from './cinemaStyleStore';
import {
  computeDeterministicShotDurationSec,
  DEFAULT_PRO_BLUEPRINT_CONFIG,
  ProBlueprintCompilerConfig,
  segmentScriptByPacingRule,
} from './localScriptBlueprintCompiler';
import {
  BLUEPRINT_CONTRACT_BOUNDS,
  resolveBlueprintContractBounds,
  type BlueprintContractTier,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import {
  mapDirectorAudioMood,
  mapDirectorEmotion,
  mapDirectorTransition,
} from './parametricSynthesisEngine';
import type { CustomAssetVaultItem } from './customAssetVaultService';
import {
  convertImageStoryboardToBlueprintV5,
  isImageStoryboardV1Json,
  validateImageStoryboardV1,
} from './imageStoryboardAdapter';

export type SupportedUniversalImportFormat =
  | 'txt'
  | 'md'
  | 'csv'
  | 'srt'
  | 'vtt'
  | 'svg'
  | 'png'
  | 'webp';

export type VisualAssetPlacementRole = 'overlay' | 'background' | 'prop';

export interface VisualAssetImportPlacement {
  role?: VisualAssetPlacementRole;
  x?: number; // 0..1 normalized center
  y?: number; // 0..1 normalized center
  w?: number; // 0.05..2.0 normalized width box
  h?: number; // 0.05..2.0 normalized height box
  scale?: number;
  opacity?: number;
  zDepth?: number;
  fit?: 'contain' | 'cover';
  targetShot?: 'current' | 'all';
  saveToVault?: boolean;
}

export interface UniversalImportOptions {
  brand?: CreatorBrandProfile;
  aspectRatio?: RenderAspectRatio;
  compilerConfig?: Partial<ProBlueprintCompilerConfig>;
  visualPlacement?: VisualAssetImportPlacement;
}

export interface UniversalScriptImportSuccess {
  ok: true;
  kind: 'blueprint';
  format: 'txt' | 'md' | 'csv' | 'srt' | 'vtt';
  fileName: string;
  preset: OmniFlowSmartPresetFile;
  shotCount: number;
  totalDurationSec: number;
  warnings: string[];
  summary: string;
}

export interface UniversalVisualAssetImportSuccess {
  ok: true;
  kind: 'visual_asset';
  format: 'svg' | 'png' | 'webp';
  fileName: string;
  assetId: string;
  mediaKey: string;
  label: string;
  width: number;
  height: number;
  hasAlpha: boolean;
  role: VisualAssetPlacementRole;
  mediaEntry: { dataUri: string; svg?: string };
  layerSpec: BlueprintCustomLayerSpec & { fit?: 'contain' | 'cover' };
  propSpec: BlueprintPropSpec;
  vaultItem: CustomAssetVaultItem;
  warnings: string[];
  summary: string;
}

export interface UniversalImportFailure {
  ok: false;
  fileName: string;
  format: SupportedUniversalImportFormat | 'unknown';
  error: string;
}

export type UniversalImportResult =
  | UniversalScriptImportSuccess
  | UniversalVisualAssetImportSuccess
  | UniversalImportFailure;

export const MAX_TEXT_IMPORT_BYTES = 4 * 1024 * 1024; // 4 MB safety cap for txt/md/csv/srt/vtt
export const MAX_VISUAL_IMPORT_BYTES = BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes; // 10 MB
export function resolveMaxVisualImportBytes(tier?: BlueprintContractTier | string | null): number {
  return resolveBlueprintContractBounds(tier).maxInlineMediaBytes;
}
export const MAX_RASTER_INPUT_BEFORE_RESIZE_BYTES = 16 * 1024 * 1024; // 16 MB raw drop limit

const VALID_LIGHTING_MOODS = new Set<BlueprintLightingMood>([
  'auto',
  'daylight',
  'golden_hour',
  'dramatic_night',
  'neon',
  'divine_glow',
]);

const VALID_BACKGROUNDS = new Set<BlueprintBackgroundId>([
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
]);

const VALID_CAMERA_ANGLES = new Set<BlueprintCameraAngle>([
  'wide',
  'medium',
  'close_up',
  'low_angle',
  'over_shoulder',
  'top_bird_eye',
  'high_angle',
  'low_angle_hero',
  'dutch_tilt',
  'orbit360',
]);

export function detectUniversalImportFormat(
  fileName: string,
  mimeType = '',
): SupportedUniversalImportFormat | null {
  const extMatch = fileName.trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch?.[1] || '';
  if (ext === 'txt' || ext === 'text') return 'txt';
  if (ext === 'md' || ext === 'markdown') return 'md';
  if (ext === 'csv') return 'csv';
  if (ext === 'srt') return 'srt';
  if (ext === 'vtt') return 'vtt';
  if (ext === 'svg') return 'svg';
  if (ext === 'png') return 'png';
  if (ext === 'webp') return 'webp';

  const mime = mimeType.trim().toLowerCase();
  if (mime === 'text/plain') return 'txt';
  if (mime === 'text/markdown') return 'md';
  if (mime === 'text/csv' || mime === 'application/csv') return 'csv';
  if (mime === 'application/x-subrip' || mime === 'text/srt') return 'srt';
  if (mime === 'text/vtt') return 'vtt';
  if (mime === 'image/svg+xml') return 'svg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return null;
}

function stripBomAndNormalizeNewlines(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function containsBinaryNullBytes(text: string): boolean {
  return text.indexOf('\u0000') !== -1;
}

function sanitizeControlChars(text: string): string {
  // Preserve \n and \t, strip unsafe C0/C1 control characters
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 9 || code === 10 || (code >= 32 && code !== 127)) {
      out += text[i];
    }
  }
  return out;
}

function stripFileExtension(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').trim() || 'Imported Project';
}

export function slugifyAssetKey(raw: string, fallbackPrefix = 'asset'): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 44);
  return base || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function makeShortTitle(text: string, index: number): string {
  const cleaned = text
    .replace(/[।.!?؟,:;'"()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length === 0) return `Shot ${index + 1}`;
  return words.slice(0, 6).join(' ');
}

function buildPresetFromShots(params: {
  presetName: string;
  topic: string;
  shots: BlueprintShotSpec[];
  brand?: CreatorBrandProfile;
  aspectRatio?: RenderAspectRatio;
  compilerConfig?: Partial<ProBlueprintCompilerConfig>;
  audioMood?: string;
  warnings?: string[];
}): OmniFlowSmartPresetFile {
  const {
    presetName,
    topic,
    shots,
    brand = DEFAULT_BRAND_PROFILE,
    aspectRatio = '9:16',
    compilerConfig,
    audioMood,
    warnings,
  } = params;

  const cfg: ProBlueprintCompilerConfig = {
    ...DEFAULT_PRO_BLUEPRINT_CONFIG,
    ...(compilerConfig || {}),
  };

  const mappedMood = audioMood ? mapDirectorAudioMood(audioMood) : undefined;
  const resolvedBgmMode: BgmMode =
    !cfg.bgmEnabled
      ? 'none'
      : ((mappedMood as BgmMode | undefined) || cfg.bgmMode || 'auto_match');

  return {
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetKind: 'master_video_blueprint',
    presetName: presetName.slice(0, 80) || 'Imported Blueprint',
    language: brand.language,
    topic: topic.slice(0, 120) || presetName,
    brandName: brand.brandName,
    footerHandle: brand.websiteCta,
    brand: {
      name: brand.brandName,
      ...(brand.logoUrl ? { logo: brand.logoUrl } : {}),
      footerUrl: brand.websiteCta,
      placementMode: brand.placementMode || 'always_on',
    },
    rich2dSceneEngineEnabled: true,
    visualPreset: brand.visualPreset,
    format: {
      aspectRatio,
    },
    blueprintConfig: {
      depthMode: cfg.depthMode,
      wpm: cfg.wpm,
      segmentationMode: cfg.segmentationMode,
      safeZoneLock1080x1920: cfg.safeZoneLock1080x1920,
      devanagariAutoShrink: cfg.devanagariAutoShrink,
      renderMode: cfg.renderMode || 'volumetric_25d',
    },
    audio: {
      voiceMode: 'hi_dialogue_swara_madhur',
      speechCadence: 1.0,
      bgmEnabled: cfg.bgmEnabled,
      bgmMode: resolvedBgmMode,
      cinemaSfx: true,
      masteringCurve: 'transparent_broadcast_14lufs',
    },
    style: {
      id: 'auto_match',
      name: 'Auto-Match Script',
      primaryBg: '#0B0A1A',
      secondaryBg: '#16112E',
      accentGlow: '#F59E0B',
      metallicAccent: '#FDE68A',
      atmosphere: 'golden_stardust',
      cameraMotion: 'slow_dolly',
      artDirectionNote: 'Clean JSON-first imported storyboard blueprint.',
      lockStyle: false,
    },
    shots,
    ...(warnings && warnings.length > 0 ? { importWarnings: warnings } : {}),
  };
}

// ============================================================================
// 1. Plain Text (.txt) & Markdown (.md) Importer
// ============================================================================

function stripMarkdownFormatting(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*(?:[-*+]|(?:\d+\.))\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function importTxtOrMdToBlueprint(
  rawText: string,
  fileName: string,
  format: 'txt' | 'md' = 'txt',
  options?: UniversalImportOptions,
): UniversalScriptImportSuccess | UniversalImportFailure {
  if (typeof rawText !== 'string' || containsBinaryNullBytes(rawText)) {
    return {
      ok: false,
      fileName,
      format,
      error: `Invalid .${format} file: binary bytes detected where plain text was expected.`,
    };
  }
  if (rawText.length > MAX_TEXT_IMPORT_BYTES) {
    return {
      ok: false,
      fileName,
      format,
      error: `File "${fileName}" exceeds the 4 MB plain-script import limit.`,
    };
  }

  const normalized = sanitizeControlChars(stripBomAndNormalizeNewlines(rawText)).trim();
  if (!normalized) {
    return {
      ok: false,
      fileName,
      format,
      error: `File "${fileName}" is empty. Add script lines or paragraphs before importing.`,
    };
  }

  const cfg: ProBlueprintCompilerConfig = {
    ...DEFAULT_PRO_BLUEPRINT_CONFIG,
    ...(options?.compilerConfig || {}),
  };

  const warnings: string[] = [];
  let docTitle = stripFileExtension(fileName);

  // Split Markdown into headed sections when H1/H2/H3 headings are used,
  // preserving section headings as shot titles while keeping narration crisp.
  interface ScriptSection {
    heading?: string;
    bodyLines: string[];
  }
  const sections: ScriptSection[] = [];
  let currentSection: ScriptSection = { bodyLines: [] };

  const lines = normalized.split('\n');
  let insideFence = false;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^```/.test(trimmed)) {
      insideFence = !insideFence;
      continue;
    }
    if (insideFence) continue;
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      if (currentSection.bodyLines.length > 0) {
        sections.push(currentSection);
        currentSection = { heading: currentSection.heading, bodyLines: [] };
      }
      continue;
    }

    if (format === 'md') {
      const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        const cleanHeading = stripMarkdownFormatting(hMatch[2]);
        if (level === 1 && sections.length === 0 && currentSection.bodyLines.length === 0) {
          if (cleanHeading) docTitle = cleanHeading;
          continue;
        }
        if (currentSection.bodyLines.length > 0) {
          sections.push(currentSection);
        }
        currentSection = { heading: cleanHeading || undefined, bodyLines: [] };
        continue;
      }
    }

    currentSection.bodyLines.push(rawLine);
  }
  if (currentSection.bodyLines.length > 0 || currentSection.heading) {
    sections.push(currentSection);
  }

  const shots: BlueprintShotSpec[] = [];
  const defaultTransitions: BlueprintTransitionType[] = [
    'smooth_fade',
    'cut',
    'slide_left',
    'zoom_through',
  ];

  for (const sec of sections) {
    const joinedBody = sec.bodyLines.join('\n').trim();
    const cleanedBody =
      format === 'md'
        ? joinedBody
            .split(/\n{2,}/)
            .map((p) => stripMarkdownFormatting(p))
            .filter(Boolean)
            .join('\n')
        : joinedBody
            .split(/\n+/)
            .map((l) => l.replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim())
            .filter(Boolean)
            .join('\n');

    const effectiveText = cleanedBody || sec.heading || '';
    if (!effectiveText) continue;

    // Default to paragraph splitting when explicit multi-line script beats exist,
    // or respect caller's segmentationMode if lines are long prose.
    const hasMultipleLineBreaks = effectiveText.includes('\n');
    const rule =
      options?.compilerConfig?.segmentationMode ||
      (hasMultipleLineBreaks ? 'paragraph' : cfg.segmentationMode);

    const segs = segmentScriptByPacingRule(effectiveText, rule, cfg.wpm);
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const idx = shots.length;
      const shotTitle =
        sec.heading && i === 0 ? sec.heading.slice(0, 56) : makeShortTitle(seg.narration, idx);
      shots.push({
        narration: seg.narration,
        captionText: seg.caption,
        title: shotTitle,
        badge: `SHOT ${String(idx + 1).padStart(2, '0')}`,
        durationSec: clampNum(
          seg.durationSec,
          BLUEPRINT_CONTRACT_BOUNDS.durationSec.min,
          BLUEPRINT_CONTRACT_BOUNDS.durationSec.max,
        ),
        sceneType: 'custom',
        background: idx % 2 === 0 ? 'minimal_studio' : 'abstract_glow',
        depthPreset: 'cinema_25d',
        easing: 'ease_in_out_cubic',
        cameraMove: idx === 0 ? 'zoom_in' : idx % 2 === 0 ? 'pan_right' : 'slow_dolly',
        transition: idx === 0 ? 'smooth_fade' : defaultTransitions[idx % defaultTransitions.length],
        captionAutoShrink: cfg.devanagariAutoShrink,
        ...(seg.speaker ? { speaker: seg.speaker } : {}),
      });
    }
  }

  if (shots.length === 0) {
    return {
      ok: false,
      fileName,
      format,
      error: `No readable script text found in "${fileName}".`,
    };
  }

  if (shots.length > 60) {
    warnings.push(`Imported ${shots.length} shots — capped preview list cleanly at 60 shots.`);
    shots.length = 60;
  }

  const totalDurationSec =
    Math.round(shots.reduce((sum, s) => sum + (s.durationSec || 3.5), 0) * 10) / 10;

  const preset = buildPresetFromShots({
    presetName: docTitle,
    topic: docTitle,
    shots,
    brand: options?.brand,
    aspectRatio: options?.aspectRatio,
    compilerConfig: cfg,
    warnings,
  });

  return {
    ok: true,
    kind: 'blueprint',
    format,
    fileName,
    preset,
    shotCount: shots.length,
    totalDurationSec,
    warnings,
    summary: `Imported ${format.toUpperCase()} "${docTitle}" → ${shots.length} shot${shots.length > 1 ? 's' : ''} (~${totalDurationSec}s).`,
  };
}

// ============================================================================
// 2. CSV (.csv) Batch / Sheet Importer
// ============================================================================

function detectCsvDelimiter(firstLine: string): ',' | ';' | '\t' {
  let inQuotes = false;
  let commas = 0;
  let semis = 0;
  let tabs = 0;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      else if (ch === ';') semis += 1;
      else if (ch === '\t') tabs += 1;
    }
  }
  if (commas === 0 && tabs > 0 && tabs >= semis) return '\t';
  if (commas === 0 && semis > 0) return ';';
  return ',';
}

export function parseCsvMatrixStrict(
  rawText: string,
): { ok: true; rows: string[][] } | { ok: false; error: string } {
  const clean = sanitizeControlChars(stripBomAndNormalizeNewlines(rawText));
  if (!clean.trim()) {
    return { ok: false, error: 'CSV file is empty.' };
  }
  const firstLine = clean.split('\n')[0] || '';
  const delimiter = detectCsvDelimiter(firstLine);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let justClosedQuote = false;
  let rowNumber = 1;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];

    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else {
        if (ch === '\n') rowNumber += 1;
        currentField += ch;
      }
      continue;
    }

    if (justClosedQuote) {
      if (ch === delimiter) {
        currentRow.push(currentField);
        currentField = '';
        justClosedQuote = false;
        continue;
      }
      if (ch === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        justClosedQuote = false;
        rowNumber += 1;
        continue;
      }
      if (ch === ' ' || ch === '\t') {
        // Tolerate trailing whitespace between closing quote and delimiter/EOL
        continue;
      }
      return {
        ok: false,
        error: `Malformed CSV at row ${rowNumber}: unexpected character "${ch}" after closing quote.`,
      };
    }

    if (ch === '"') {
      if (currentField.trim().length > 0) {
        return {
          ok: false,
          error: `Malformed CSV at row ${rowNumber}: unescaped quote inside unquoted field.`,
        };
      }
      currentField = '';
      inQuotes = true;
      continue;
    }

    if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
      continue;
    }

    if (ch === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      rowNumber += 1;
      continue;
    }

    currentField += ch;
  }

  if (inQuotes) {
    return {
      ok: false,
      error: `Malformed CSV at row ${rowNumber}: unclosed quoted field at end of file.`,
    };
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  // Drop trailing completely empty rows
  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim().length > 0));
  return { ok: true, rows: nonEmptyRows };
}

function parseDurationCell(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  // Support MM:SS or HH:MM:SS
  const mmss = s.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
  if (mmss) {
    const hrs = mmss[1] ? Number(mmss[1]) : 0;
    const mins = Number(mmss[2]);
    const secs = Number(mmss[3]);
    const total = hrs * 3600 + mins * 60 + secs;
    return Number.isFinite(total) && total > 0 ? total : null;
  }
  const numMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)?$/);
  if (numMatch) {
    const n = Number(numMatch[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

function normalizeHeaderToken(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function resolveCsvMood(rawMood: string): {
  lightingMood?: BlueprintLightingMood;
  emotion?: string;
  audioMood?: string;
} {
  const norm = normalizeHeaderToken(rawMood);
  if (!norm) return {};
  const audioMood = mapDirectorAudioMood(norm);
  const emotionObj = mapDirectorEmotion(norm);
  let lightingMood: BlueprintLightingMood | undefined;
  if (VALID_LIGHTING_MOODS.has(norm as BlueprintLightingMood)) {
    lightingMood = norm as BlueprintLightingMood;
  } else if (/night|dark|dramatic|tense|mystery|suspense/.test(norm)) {
    lightingMood = 'dramatic_night';
  } else if (/warm|golden|sunset|dawn|calm|serene|peaceful|spiritual|devotional/.test(norm)) {
    lightingMood = 'golden_hour';
  } else if (/cyber|tech|neon|futur|electric/.test(norm)) {
    lightingMood = 'neon';
  } else if (/divine|sacred|glow|epic|heroic|triumph/.test(norm)) {
    lightingMood = 'divine_glow';
  } else if (/bright|day|happy|cheerful|clean|corporate/.test(norm)) {
    lightingMood = 'daylight';
  }
  return {
    ...(lightingMood ? { lightingMood } : {}),
    ...(emotionObj.facialExpression || emotionObj.expression ? { emotion: norm } : {}),
    ...(audioMood ? { audioMood } : {}),
  };
}

export function importCsvToBlueprint(
  rawText: string,
  fileName: string,
  options?: UniversalImportOptions,
): UniversalScriptImportSuccess | UniversalImportFailure {
  if (typeof rawText !== 'string' || containsBinaryNullBytes(rawText)) {
    return {
      ok: false,
      fileName,
      format: 'csv',
      error: 'Invalid .csv file: binary bytes detected.',
    };
  }
  if (rawText.length > MAX_TEXT_IMPORT_BYTES) {
    return {
      ok: false,
      fileName,
      format: 'csv',
      error: `CSV "${fileName}" exceeds the 4 MB import limit.`,
    };
  }

  const parsed = parseCsvMatrixStrict(rawText);
  if (!parsed.ok) {
    return { ok: false, fileName, format: 'csv', error: parsed.error };
  }

  const { rows } = parsed;
  if (rows.length < 2) {
    return {
      ok: false,
      fileName,
      format: 'csv',
      error: 'CSV must include a header row (e.g. title,narration,duration,mood) and at least one shot row.',
    };
  }

  const headers = rows[0].map(normalizeHeaderToken);
  const findCol = (aliases: string[]): number => {
    for (const alias of aliases) {
      const idx = headers.indexOf(alias);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const titleCol = findCol(['title', 'shot_title', 'scene_title', 'heading', 'scene', 'name', 'kicker', 'badge']);
  const narrationCol = findCol([
    'narration',
    'script',
    'text',
    'dialogue',
    'voiceover',
    'vo',
    'line',
    'spoken',
    'speech',
    'content',
    'body',
  ]);
  const captionCol = findCol(['caption', 'caption_text', 'subtitle', 'on_screen_text', 'overlay_text']);
  const durationCol = findCol(['duration', 'duration_sec', 'durationsec', 'sec', 'seconds', 'time', 'length']);
  const moodCol = findCol(['mood', 'tone', 'lighting_mood', 'lighting', 'audio_mood', 'emotion', 'atmosphere', 'vibe']);
  const speakerCol = findCol(['speaker', 'voice', 'character', 'speaker_id']);
  const bgCol = findCol(['background', 'bg', 'setting', 'location']);
  const camCol = findCol(['camera', 'camera_move', 'cameramove', 'camera_angle']);
  const transitionCol = findCol(['transition', 'cut']);

  if (narrationCol === -1 && captionCol === -1 && titleCol === -1) {
    return {
      ok: false,
      fileName,
      format: 'csv',
      error: `CSV missing a narration/script/caption/title column. Found headers: [${rows[0].join(', ')}].`,
    };
  }

  const cfg: ProBlueprintCompilerConfig = {
    ...DEFAULT_PRO_BLUEPRINT_CONFIG,
    ...(options?.compilerConfig || {}),
  };

  const warnings: string[] = [];
  const shots: BlueprintShotSpec[] = [];
  let firstAudioMood: string | undefined;

  for (let rIdx = 1; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    const cell = (col: number): string => (col >= 0 && col < row.length ? row[col].trim() : '');

    if (row.length > headers.length + 2) {
      warnings.push(`Row ${rIdx + 1} has ${row.length} columns (header has ${headers.length}) — extra trailing cells ignored.`);
    }

    const rawTitle = cell(titleCol);
    const rawNarration = cell(narrationCol);
    const rawCaption = cell(captionCol);
    const effectiveNarration = rawNarration || rawCaption || rawTitle;
    if (!effectiveNarration) {
      warnings.push(`Skipped row ${rIdx + 1} (no narration, caption, or title text).`);
      continue;
    }

    const idx = shots.length;
    const rawDurStr = cell(durationCol);
    let durationSec: number;
    if (rawDurStr) {
      const parsedDur = parseDurationCell(rawDurStr);
      if (parsedDur === null) {
        durationSec = computeDeterministicShotDurationSec(effectiveNarration, cfg.wpm);
        warnings.push(`Row ${rIdx + 1} has invalid duration "${rawDurStr}" — estimated ${durationSec}s from script length.`);
      } else {
        const clamped = clampNum(
          parsedDur,
          BLUEPRINT_CONTRACT_BOUNDS.durationSec.min,
          BLUEPRINT_CONTRACT_BOUNDS.durationSec.max,
        );
        if (clamped !== parsedDur) {
          warnings.push(`Row ${rIdx + 1} duration ${parsedDur}s clamped to ${clamped}s.`);
        }
        durationSec = Math.round(clamped * 100) / 100;
      }
    } else {
      durationSec = computeDeterministicShotDurationSec(effectiveNarration, cfg.wpm);
    }

    const rawMood = cell(moodCol);
    const moodInfo = rawMood ? resolveCsvMood(rawMood) : {};
    if (!firstAudioMood && moodInfo.audioMood) {
      firstAudioMood = moodInfo.audioMood;
    }

    const rawSpeaker = cell(speakerCol).toLowerCase();
    const speaker: 'male' | 'female' | undefined =
      /female|woman|girl|swara|neerja/.test(rawSpeaker)
        ? 'female'
        : /male|man|boy|madhur|acharya|vikram/.test(rawSpeaker)
          ? 'male'
          : undefined;

    const rawBg = normalizeHeaderToken(cell(bgCol));
    const background: BlueprintBackgroundId = VALID_BACKGROUNDS.has(rawBg as BlueprintBackgroundId)
      ? (rawBg as BlueprintBackgroundId)
      : idx % 2 === 0
        ? 'minimal_studio'
        : 'abstract_glow';

    const rawCam = normalizeHeaderToken(cell(camCol));
    const cameraAngle = VALID_CAMERA_ANGLES.has(rawCam as BlueprintCameraAngle)
      ? (rawCam as BlueprintCameraAngle)
      : undefined;
    const cameraMove =
      !cameraAngle && rawCam
        ? rawCam
        : idx === 0
          ? 'zoom_in'
          : idx % 2 === 0
            ? 'pan_right'
            : 'slow_dolly';

    const rawTransition = cell(transitionCol);
    const transition =
      (rawTransition ? mapDirectorTransition(rawTransition) : undefined) ||
      (idx === 0 ? 'smooth_fade' : 'cut');

    shots.push({
      narration: effectiveNarration,
      captionText: rawCaption || effectiveNarration,
      title: rawTitle || makeShortTitle(effectiveNarration, idx),
      badge: `ROW ${String(idx + 1).padStart(2, '0')}`,
      durationSec,
      sceneType: 'custom',
      background,
      depthPreset: 'cinema_25d',
      easing: 'ease_in_out_cubic',
      cameraMove,
      ...(cameraAngle ? { cameraAngle } : {}),
      ...(moodInfo.lightingMood ? { lightingMood: moodInfo.lightingMood } : {}),
      ...(moodInfo.emotion ? { emotion: moodInfo.emotion } : {}),
      ...(moodInfo.audioMood ? { audioMood: moodInfo.audioMood } : {}),
      ...(speaker ? { speaker } : {}),
      transition,
      captionAutoShrink: cfg.devanagariAutoShrink,
    });
  }

  if (shots.length === 0) {
    return {
      ok: false,
      fileName,
      format: 'csv',
      error: 'CSV contained zero usable shot rows.',
    };
  }

  const baseName = stripFileExtension(fileName);
  const totalDurationSec =
    Math.round(shots.reduce((sum, s) => sum + (s.durationSec || 3.5), 0) * 10) / 10;

  const preset = buildPresetFromShots({
    presetName: baseName,
    topic: shots[0]?.title || baseName,
    shots,
    brand: options?.brand,
    aspectRatio: options?.aspectRatio,
    compilerConfig: cfg,
    audioMood: firstAudioMood,
    warnings,
  });

  return {
    ok: true,
    kind: 'blueprint',
    format: 'csv',
    fileName,
    preset,
    shotCount: shots.length,
    totalDurationSec,
    warnings,
    summary: `Imported CSV "${fileName}" → ${shots.length} sequential shot${shots.length > 1 ? 's' : ''} (~${totalDurationSec}s).`,
  };
}

// ============================================================================
// 3. Subtitle (.srt / .vtt) Importer
// ============================================================================

function parseSubtitleTimestampSec(raw: string): number | null {
  const s = raw.trim();
  const match = s.match(/^(?:(\d{1,3}):)?([0-5]?\d):([0-5]\d)(?:[.,](\d{1,3}))?$/);
  if (!match) return null;
  const hrs = match[1] ? Number(match[1]) : 0;
  const mins = Number(match[2]);
  const secs = Number(match[3]);
  const msStr = (match[4] || '0').padEnd(3, '0').slice(0, 3);
  const ms = Number(msStr);
  if (!Number.isFinite(hrs) || !Number.isFinite(mins) || !Number.isFinite(secs) || !Number.isFinite(ms)) {
    return null;
  }
  return hrs * 3600 + mins * 60 + secs + ms / 1000;
}

function formatCueTimeBadge(startSec: number, endSec: number): string {
  const fmt = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  return `${fmt(startSec)}–${fmt(endSec)}`;
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function inferSpeakerGenderFromTag(speakerTag: string): 'male' | 'female' | undefined {
  const s = speakerTag.trim().toLowerCase();
  if (!s) return undefined;
  if (/female|woman|girl|lady|swara|neerja|narrator_f|sita|radha|devi/.test(s)) return 'female';
  if (/male|man|boy|madhur|acharya|vikram|pandit|host|narrator_m|ram|krishna/.test(s)) return 'male';
  return undefined;
}

function extractCueSpeakerAndCleanText(rawLines: string[]): {
  text: string;
  speakerName?: string;
  speakerGender?: 'male' | 'female';
} {
  const joined = rawLines.join(' ').trim();
  let speakerName: string | undefined;

  // Check WebVTT voice span `<v Speaker>...</v>` or `<v.class Speaker>`
  const vMatch = joined.match(/^<v(?:\.[^>\s]+)?\s+([^>]+)>/i);
  let body = joined;
  if (vMatch) {
    speakerName = vMatch[1].trim();
    body = joined.replace(/^<v[^>]*>/i, '').replace(/<\/v>/gi, '');
  }

  // Strip VTT karaoke timestamps & HTML/cue markup (`<i>`, `<b>`, `<c>`, etc.)
  body = body
    .replace(/<\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?>/g, ' ')
    .replace(/<\/?[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, ''); // SSA/ASS inline override tags like {\an8}

  body = decodeBasicEntities(body).replace(/\s+/g, ' ').trim();

  // Check `[Speaker] text` or `Speaker: text` (only short clean labels without URLs/times)
  if (!speakerName) {
    const bracketMatch = body.match(/^\[([A-Za-z\u0900-\u097F][A-Za-z0-9\u0900-\u097F _.-]{0,24})\]\s*(.+)$/);
    if (bracketMatch) {
      speakerName = bracketMatch[1].trim();
      body = bracketMatch[2].trim();
    } else {
      const colonMatch = body.match(/^([A-Za-z\u0900-\u097F][A-Za-z0-9\u0900-\u097F _.-]{0,20}):\s+(.+)$/);
      if (colonMatch && !/^https?$/i.test(colonMatch[1])) {
        speakerName = colonMatch[1].trim();
        body = colonMatch[2].trim();
      }
    }
  }

  const speakerGender = speakerName ? inferSpeakerGenderFromTag(speakerName) : undefined;
  return { text: body, speakerName, speakerGender };
}

export function importSrtOrVttToBlueprint(
  rawText: string,
  fileName: string,
  format: 'srt' | 'vtt' = 'srt',
  options?: UniversalImportOptions,
): UniversalScriptImportSuccess | UniversalImportFailure {
  if (typeof rawText !== 'string' || containsBinaryNullBytes(rawText)) {
    return {
      ok: false,
      fileName,
      format,
      error: `Invalid .${format} subtitle file: binary bytes detected.`,
    };
  }
  if (rawText.length > MAX_TEXT_IMPORT_BYTES) {
    return {
      ok: false,
      fileName,
      format,
      error: `Subtitle file "${fileName}" exceeds the 4 MB import limit.`,
    };
  }

  const normalized = sanitizeControlChars(stripBomAndNormalizeNewlines(rawText)).trim();
  if (!normalized) {
    return {
      ok: false,
      fileName,
      format,
      error: `Subtitle file "${fileName}" is empty.`,
    };
  }

  const blocks = normalized.split(/\n{2,}/);
  const warnings: string[] = [];
  let malformedCueCount = 0;
  let clampedMinCount = 0;

  interface ParsedCue {
    startSec: number;
    endSec: number;
    text: string;
    speakerName?: string;
    speakerGender?: 'male' | 'female';
  }
  const cues: ParsedCue[] = [];

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx].trim();
    if (!block) continue;

    // Skip WebVTT header / NOTE / STYLE / REGION blocks
    if (bIdx === 0 && /^WEBVTT(?:\s|$|-)/i.test(block)) {
      continue;
    }
    if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(block)) {
      continue;
    }

    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    // Locate the `start --> end` timing line (usually line 0 or line 1 after cue number/id)
    let timingLineIdx = -1;
    for (let li = 0; li < Math.min(2, lines.length); li++) {
      if (lines[li].includes('-->')) {
        timingLineIdx = li;
        break;
      }
    }

    if (timingLineIdx === -1) {
      // If block looks like a stray cue number with no timing, note malformed cue
      if (/^\d+$/.test(lines[0]) || lines.length > 0) {
        malformedCueCount += 1;
      }
      continue;
    }

    const timingLine = lines[timingLineIdx];
    const parts = timingLine.split('-->');
    if (parts.length !== 2) {
      malformedCueCount += 1;
      continue;
    }

    const startRaw = parts[0].trim();
    // WebVTT cue settings follow end timestamp after whitespace
    const endRaw = parts[1].trim().split(/\s+/)[0] || '';

    const startSec = parseSubtitleTimestampSec(startRaw);
    const endSec = parseSubtitleTimestampSec(endRaw);
    if (startSec === null || endSec === null || endSec <= startSec) {
      malformedCueCount += 1;
      continue;
    }

    const textLines = lines.slice(timingLineIdx + 1);
    const extracted = extractCueSpeakerAndCleanText(textLines);
    if (!extracted.text) {
      malformedCueCount += 1;
      continue;
    }

    cues.push({
      startSec,
      endSec,
      text: extracted.text,
      speakerName: extracted.speakerName,
      speakerGender: extracted.speakerGender,
    });
  }

  if (cues.length === 0) {
    return {
      ok: false,
      fileName,
      format,
      error: `No valid ${format.toUpperCase()} subtitle cues (HH:MM:SS,mmm --> HH:MM:SS,mmm) found in "${fileName}".`,
    };
  }

  if (malformedCueCount > 0) {
    warnings.push(
      `Skipped ${malformedCueCount} malformed or invalid-timestamp cue block${malformedCueCount > 1 ? 's' : ''}.`,
    );
  }

  const cfg: ProBlueprintCompilerConfig = {
    ...DEFAULT_PRO_BLUEPRINT_CONFIG,
    ...(options?.compilerConfig || {}),
  };

  const shots: BlueprintShotSpec[] = cues.map((cue, idx) => {
    const rawDur = Math.round((cue.endSec - cue.startSec) * 100) / 100;
    const clampedDur = clampNum(
      rawDur,
      BLUEPRINT_CONTRACT_BOUNDS.durationSec.min,
      BLUEPRINT_CONTRACT_BOUNDS.durationSec.max,
    );
    if (rawDur < BLUEPRINT_CONTRACT_BOUNDS.durationSec.min) {
      clampedMinCount += 1;
    }

    const dialogueTurns: BlueprintDialogueTurn[] | undefined = cue.speakerName
      ? [
          {
            speakerId: slugifyAssetKey(cue.speakerName, 'speaker'),
            speakerCharacterId: slugifyAssetKey(cue.speakerName, 'speaker'),
            text: cue.text,
            ...(cue.speakerGender ? { speaker: cue.speakerGender } : {}),
          },
        ]
      : undefined;

    return {
      narration: cue.text,
      captionText: cue.text,
      title: cue.speakerName
        ? `${cue.speakerName} · ${formatCueTimeBadge(cue.startSec, cue.endSec)}`
        : makeShortTitle(cue.text, idx),
      badge: formatCueTimeBadge(cue.startSec, cue.endSec),
      durationSec: clampedDur,
      sceneType: 'custom',
      background: idx % 2 === 0 ? 'minimal_studio' : 'abstract_glow',
      depthPreset: 'cinema_25d',
      easing: 'ease_in_out_cubic',
      cameraMove: idx === 0 ? 'zoom_in' : 'slow_dolly',
      transition: 'cut',
      captionAutoShrink: cfg.devanagariAutoShrink,
      ...(cue.speakerGender ? { speaker: cue.speakerGender } : {}),
      ...(dialogueTurns ? { dialogueTurns } : {}),
    };
  });

  if (clampedMinCount > 0) {
    warnings.push(
      `${clampedMinCount} short subtitle cue${clampedMinCount > 1 ? 's' : ''} (< ${BLUEPRINT_CONTRACT_BOUNDS.durationSec.min}s) extended to ${BLUEPRINT_CONTRACT_BOUNDS.durationSec.min}s minimum shot duration.`,
    );
  }

  const baseName = stripFileExtension(fileName);
  const totalDurationSec =
    Math.round(shots.reduce((sum, s) => sum + (s.durationSec || 3.5), 0) * 10) / 10;

  const preset = buildPresetFromShots({
    presetName: baseName,
    topic: baseName,
    shots,
    brand: options?.brand,
    aspectRatio: options?.aspectRatio,
    compilerConfig: cfg,
    warnings,
  });

  return {
    ok: true,
    kind: 'blueprint',
    format,
    fileName,
    preset,
    shotCount: shots.length,
    totalDurationSec,
    warnings,
    summary: `Imported ${format.toUpperCase()} "${fileName}" → ${shots.length} synced cue shot${shots.length > 1 ? 's' : ''} (~${totalDurationSec}s).`,
  };
}

// ============================================================================
// 4. SVG (.svg) Strict Sanitizer & Asset Importer
// ============================================================================

function parsePositiveSvgDim(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const m = trimmed.match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? Math.min(4096, Math.round(n)) : null;
}

function sanitizeSvgStyleBlock(cssText: string, removals: string[]): string {
  let out = cssText;
  if (/@import\b/i.test(out)) {
    removals.push('Removed @import CSS rules from SVG.');
    out = out.replace(/@import[^;]*(?:;|$)/gi, '');
  }
  if (/expression\s*\(|-moz-binding|behavior\s*:|javascript\s*:|vbscript\s*:/i.test(out)) {
    removals.push('Removed unsafe CSS expressions/protocols from SVG.');
    out = out
      .replace(/expression\s*\([^)]*\)/gi, 'none')
      .replace(/-moz-binding\s*:[^;"]*(?:;|$)/gi, '')
      .replace(/behavior\s*:[^;"]*(?:;|$)/gi, '')
      .replace(/javascript\s*:[^;"]*/gi, '')
      .replace(/vbscript\s*:[^;"]*/gi, '');
  }
  // Block external url(...) inside CSS while preserving local fragment url(#id)
  out = out.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_full, _q, inner: string) => {
    const val = inner.trim();
    if (/^#[a-zA-Z_][\w.:-]*$/.test(val)) {
      return `url(${val})`;
    }
    removals.push('Blocked external CSS url(...) inside SVG.');
    return 'none';
  });
  return out;
}

export function sanitizeSvgMarkupStrict(rawSvg: string):
  | {
      ok: true;
      svg: string;
      dataUri: string;
      width: number;
      height: number;
      warnings: string[];
    }
  | { ok: false; error: string } {
  if (typeof rawSvg !== 'string' || containsBinaryNullBytes(rawSvg)) {
    return { ok: false, error: 'Invalid SVG: binary null bytes detected.' };
  }
  if (rawSvg.length > MAX_VISUAL_IMPORT_BYTES) {
    return {
      ok: false,
      error: `SVG exceeds the ${Math.round(MAX_VISUAL_IMPORT_BYTES / (1024 * 1024))} MB inline media size limit.`,
    };
  }

  let work = stripBomAndNormalizeNewlines(rawSvg).trim();
  if (!work) {
    return { ok: false, error: 'SVG file is empty.' };
  }

  if (/^\s*(?:<!doctype\s+html|<html[\s>])/i.test(work)) {
    return { ok: false, error: 'Rejected HTML document claiming to be an SVG.' };
  }

  const warnings: string[] = [];

  // Strip DTD / XXE entity declarations & unsafe processing instructions
  if (/<!(?:doctype|entity)\b/i.test(work)) {
    warnings.push('Stripped XML DOCTYPE / ENTITY declarations for security.');
    work = work.replace(/<!(?:doctype|entity)[\s\S]*?>/gi, '');
  }
  work = work.replace(/<\?(?!xml[\s?])[\s\S]*?\?>/gi, '');
  work = work.replace(/^<\?xml[\s\S]*?\?>\s*/i, '');

  const svgStart = work.search(/<svg(?:\s|>)/i);
  if (svgStart < 0) {
    return { ok: false, error: 'File does not contain a valid <svg> root element.' };
  }
  work = work.slice(svgStart);
  const svgEnd = work.lastIndexOf('</svg>');
  if (svgEnd < 0) {
    return { ok: false, error: 'Malformed SVG: missing closing </svg> tag.' };
  }
  work = work.slice(0, svgEnd + '</svg>'.length);

  // Strip dangerous container tags and their contents (including self-closing)
  const dangerousContainers = [
    'script',
    'foreignObject',
    'iframe',
    'frame',
    'frameset',
    'object',
    'embed',
    'applet',
    'meta',
    'link',
    'base',
    'audio',
    'video',
    'canvas',
    'textarea',
    'input',
    'button',
    'form',
  ];
  for (const tag of dangerousContainers) {
    const pairRe = new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
    const selfRe = new RegExp(`<${tag}(?:\\s[^>]*)?\\/\\s*>`, 'gi');
    const unclosedRe = new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'gi');
    if (pairRe.test(work) || selfRe.test(work) || unclosedRe.test(work)) {
      warnings.push(`Stripped blocked <${tag}> element from SVG.`);
      work = work.replace(pairRe, '').replace(selfRe, '').replace(unclosedRe, '');
    }
  }

  // Strip SMIL <animate> / <set> elements targeting href / xlink:href / on*
  const smilHrefRe =
    /<(?:animate|set|animateMotion|animateTransform)\b[^>]*\battributeName\s*=\s*(?:"(?:[^"]*href|on[^"]*)"|'(?:[^']*href|on[^']*)'|(?:href|xlink:href|on\S*))[^>]*>(?:[\s\S]*?<\/(?:animate|set|animateMotion|animateTransform)\s*>)?/gi;
  if (smilHrefRe.test(work)) {
    warnings.push('Stripped SMIL animation targeting href/event attributes.');
    work = work.replace(smilHrefRe, '');
  }

  // Strip ALL inline event handler attributes (`onload=`, `onclick=`, `onerror=`, etc.)
  const eventAttrRe =
    /\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|`[^`]*`|[^\s>]+)/gi;
  if (eventAttrRe.test(work)) {
    warnings.push('Stripped inline event handler attributes (on*) from SVG.');
    work = work.replace(eventAttrRe, '');
  }

  // Sanitize href / xlink:href / src / action / formaction attributes:
  // allow ONLY local `#id` fragments or safe raster `data:image/(png|jpeg|webp|gif);base64,...`
  const uriAttrRe =
    /\s+(xlink:href|href|src|action|formaction|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  work = work.replace(
    uriAttrRe,
    (full, attrName: string, dq?: string, sq?: string, bare?: string) => {
      const val = decodeBasicEntities((dq ?? sq ?? bare ?? '').trim());
      if (/^#[a-zA-Z_][\w.:-]*$/.test(val)) {
        return ` ${attrName}="${val}"`;
      }
      if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(val)) {
        return ` ${attrName}="${val}"`;
      }
      warnings.push(`Blocked unsafe/external ${attrName} URI in SVG.`);
      return '';
    },
  );

  // Sanitize <style> blocks
  work = work.replace(
    /<style([^>]*)>([\s\S]*?)<\/style>/gi,
    (_full, attrs: string, cssBody: string) =>
      `<style${attrs}>${sanitizeSvgStyleBlock(cssBody, warnings)}</style>`,
  );

  // Sanitize inline style="..." attributes
  work = work.replace(
    /\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_full, dq?: string, sq?: string) => {
      const body = dq ?? sq ?? '';
      const cleanCss = sanitizeSvgStyleBlock(body, warnings).trim();
      return cleanCss ? ` style="${cleanCss.replace(/"/g, "'")}"` : '';
    },
  );

  // Normalize root <svg ...> attributes (xmlns, positive numeric width/height)
  const openMatch = work.match(/^<svg([^>]*)>/i);
  if (!openMatch) {
    return { ok: false, error: 'Invalid root <svg> element after sanitization.' };
  }

  let attrs = openMatch[1];
  if (!/\bxmlns\s*=/i.test(attrs)) {
    attrs += ' xmlns="http://www.w3.org/2000/svg"';
  }

  const vbMatch = attrs.match(
    /\bviewBox\s*=\s*["']\s*[-+]?(?:\d*\.\d+|\d+)[\s,]+[-+]?(?:\d*\.\d+|\d+)[\s,]+(\d*\.\d+|\d+)[\s,]+(\d*\.\d+|\d+)\s*["']/i,
  );
  const vbW = vbMatch ? Math.max(16, Math.min(4096, Math.round(Number(vbMatch[1]) || 256))) : 256;
  const vbH = vbMatch ? Math.max(16, Math.min(4096, Math.round(Number(vbMatch[2]) || 256))) : 256;

  const wMatch = attrs.match(/\bwidth\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const hMatch = attrs.match(/\bheight\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const parsedW = parsePositiveSvgDim(wMatch?.[1] ?? wMatch?.[2] ?? wMatch?.[3]);
  const parsedH = parsePositiveSvgDim(hMatch?.[1] ?? hMatch?.[2] ?? hMatch?.[3]);
  const finalW = parsedW ?? vbW;
  const finalH = parsedH ?? vbH;

  if (!parsedW) {
    attrs = wMatch
      ? attrs.replace(/\bwidth\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, `width="${finalW}"`)
      : `${attrs} width="${finalW}"`;
  }
  if (!parsedH) {
    attrs = hMatch
      ? attrs.replace(/\bheight\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, `height="${finalH}"`)
      : `${attrs} height="${finalH}"`;
  }

  const cleanSvg = `<svg${attrs}>${work.slice(openMatch[0].length)}`;
  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;

  if (dataUri.length > MAX_VISUAL_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Sanitized SVG exceeds the ${Math.round(MAX_VISUAL_IMPORT_BYTES / (1024 * 1024))} MB inline limit. Simplify paths or reduce embedded data.`,
    };
  }

  return {
    ok: true,
    svg: cleanSvg,
    dataUri,
    width: finalW,
    height: finalH,
    warnings: Array.from(new Set(warnings)),
  };
}

function buildAspectFittedBox(
  naturalW: number,
  naturalH: number,
  role: VisualAssetPlacementRole,
  placement?: VisualAssetImportPlacement,
): { x: number; y: number; w: number; h: number; zDepth: number; opacity: number; scale: number; fit: 'contain' | 'cover' } {
  const aspect = naturalW / Math.max(1, naturalH);
  const defaultIsBg = role === 'background';
  const targetMaxSpan = defaultIsBg ? 1.0 : clampNum(placement?.w ?? 0.44, 0.08, 1.8);

  let w = targetMaxSpan;
  let h = w / Math.max(0.1, aspect);
  if (!defaultIsBg && h > targetMaxSpan * 1.15) {
    h = targetMaxSpan * 1.15;
    w = h * aspect;
  }
  if (defaultIsBg) {
    w = clampNum(placement?.w ?? 1, 0.2, 2.0);
    h = clampNum(placement?.h ?? 1, 0.2, 2.0);
  }

  return {
    x: clampNum(placement?.x ?? 0.5, 0, 1),
    y: clampNum(placement?.y ?? (defaultIsBg ? 0.5 : 0.46), 0, 1),
    w: Number(clampNum(w, 0.06, 2.0).toFixed(3)),
    h: Number(clampNum(placement?.h ?? h, 0.06, 2.0).toFixed(3)),
    zDepth:
      typeof placement?.zDepth === 'number' && Number.isFinite(placement.zDepth)
        ? clampNum(placement.zDepth, -100, 150)
        : defaultIsBg
          ? -10
          : 55,
    opacity: clampNum(placement?.opacity ?? 1, 0.05, 1),
    scale: clampNum(placement?.scale ?? 1, 0.1, 3.5),
    fit: placement?.fit || (defaultIsBg ? 'cover' : 'contain'),
  };
}

export function importSvgAsset(
  rawSvg: string,
  fileName: string,
  options?: UniversalImportOptions,
): UniversalVisualAssetImportSuccess | UniversalImportFailure {
  const sanitized = sanitizeSvgMarkupStrict(rawSvg);
  if (!sanitized.ok) {
    return {
      ok: false,
      fileName,
      format: 'svg',
      error: sanitized.error,
    };
  }

  const role: VisualAssetPlacementRole = options?.visualPlacement?.role || 'prop';
  const assetId = slugifyAssetKey(fileName, 'svg_asset');
  const mediaKey = `${assetId}_media`;
  const label = stripFileExtension(fileName).slice(0, 60) || assetId;
  const box = buildAspectFittedBox(sanitized.width, sanitized.height, role, options?.visualPlacement);
  const mediaSrcRef = `#/assetLibrary/media/${mediaKey}`;

  const layerSpec: BlueprintCustomLayerSpec & { fit?: 'contain' | 'cover' } = {
    id: assetId,
    kind: 'image',
    zDepth: box.zDepth,
    parallaxFactor: role === 'background' ? 0.3 : 1.1,
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    scale: box.scale,
    opacity: box.opacity,
    safeZone: role !== 'background',
    fit: box.fit,
    imageUrl: mediaSrcRef,
  };

  // Vector prop coordinate space uses center `(0, 0)` in customShapes!
  const propHalfW = Math.round(Math.min(180, Math.max(60, 140 * Math.min(1.4, sanitized.width / Math.max(1, sanitized.height)))));
  const propHalfH = Math.round(propHalfW * (sanitized.height / Math.max(1, sanitized.width)));
  const propSpec: BlueprintPropSpec = {
    id: assetId,
    propId: assetId,
    assetRef: assetId,
    type: 'custom',
    label,
    x: Math.round(box.x * 100),
    y: Math.round(box.y * 100),
    scale: clampNum(box.scale, BLUEPRINT_CONTRACT_BOUNDS.propScale.min, BLUEPRINT_CONTRACT_BOUNDS.propScale.max),
    layer: role === 'background' ? 'behind_character' : 'front_overlay',
    customShapes: [
      {
        kind: 'image',
        src: mediaSrcRef,
        x: Math.round(-propHalfW / 2),
        y: Math.round(-propHalfH / 2),
        w: propHalfW,
        h: propHalfH,
        fit: 'contain',
      },
    ],
  };

  const now = Date.now();
  const vaultCategory = role === 'background' ? 'backgrounds' : 'props';
  const vaultItem: CustomAssetVaultItem = {
    compositeKey: `${vaultCategory}:${assetId.toLowerCase()}`,
    id: assetId,
    category: vaultCategory,
    label,
    sourceFile: fileName,
    shapeCount: 1,
    createdAt: now,
    updatedAt: now,
    payload:
      vaultCategory === 'backgrounds'
        ? {
            background: 'blank_canvas',
            layers: [layerSpec],
          }
        : propSpec,
    mediaDeps: {
      [mediaKey]: {
        svg: sanitized.svg,
        dataUri: sanitized.dataUri,
      },
    },
  };

  return {
    ok: true,
    kind: 'visual_asset',
    format: 'svg',
    fileName,
    assetId,
    mediaKey,
    label,
    width: sanitized.width,
    height: sanitized.height,
    hasAlpha: true,
    role,
    mediaEntry: {
      svg: sanitized.svg,
      dataUri: sanitized.dataUri,
    },
    layerSpec,
    propSpec,
    vaultItem,
    warnings: sanitized.warnings,
    summary: `Sanitized SVG "${label}" (${sanitized.width}×${sanitized.height}) ready as ${role === 'background' ? 'background layer' : role === 'overlay' ? 'overlay layer' : 'scalable vector prop'} & Vault asset.`,
  };
}

// ============================================================================
// 5. PNG / WebP Cutouts & Backgrounds Validator + Importer
// ============================================================================

export interface ValidatedRasterBinaryInfo {
  ok: true;
  format: 'png' | 'webp';
  width: number;
  height: number;
  hasAlpha: boolean;
}

export function validateRasterImageBinary(
  bytes: Uint8Array,
  expectedFormat: 'png' | 'webp',
): ValidatedRasterBinaryInfo | { ok: false; error: string } {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 16) {
    return {
      ok: false,
      error: `Invalid .${expectedFormat} file: buffer is too small or corrupted.`,
    };
  }

  if (expectedFormat === 'png') {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < sig.length; i++) {
      if (bytes[i] !== sig[i]) {
        return {
          ok: false,
          error: 'Invalid PNG file: file header signature does not match image/png.',
        };
      }
    }
    if (bytes.byteLength < 29) {
      return { ok: false, error: 'Invalid PNG file: truncated IHDR header.' };
    }
    // Check IHDR chunk tag at bytes 12..15
    if (
      bytes[12] !== 0x49 ||
      bytes[13] !== 0x48 ||
      bytes[14] !== 0x44 ||
      bytes[15] !== 0x52
    ) {
      return { ok: false, error: 'Invalid PNG file: missing IHDR header chunk.' };
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    const colorType = bytes[25];
    if (width < 1 || height < 1 || width > 8192 || height > 8192) {
      return {
        ok: false,
        error: `Invalid PNG dimensions (${width}×${height}). Must be 1–8192 px.`,
      };
    }
    // PNG colorType 4 (grayscale+alpha) or 6 (RGBA), or palette/tRNS
    const hasAlpha = colorType === 4 || colorType === 6 || colorType === 3;
    return { ok: true, format: 'png', width, height, hasAlpha };
  }

  // WebP validation: 'RIFF' (0..3) + size + 'WEBP' (8..11)
  if (
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46 ||
    bytes[8] !== 0x57 ||
    bytes[9] !== 0x45 ||
    bytes[10] !== 0x42 ||
    bytes[11] !== 0x50
  ) {
    return {
      ok: false,
      error: 'Invalid WebP file: RIFF/WEBP signature mismatch.',
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkTag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  let width = 0;
  let height = 0;
  let hasAlpha = false;

  if (chunkTag === 'VP8X' && bytes.byteLength >= 30) {
    hasAlpha = (bytes[20] & 0x10) !== 0;
    width = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1;
    height = (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1;
  } else if (chunkTag === 'VP8L' && bytes.byteLength >= 25 && bytes[20] === 0x2f) {
    const bits = view.getUint32(21, true);
    width = (bits & 0x3fff) + 1;
    height = ((bits >> 14) & 0x3fff) + 1;
    hasAlpha = true;
  } else if (chunkTag === 'VP8 ' && bytes.byteLength >= 30) {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return { ok: false, error: 'Invalid WebP VP8 bitstream header.' };
    }
    width = view.getUint16(26, true) & 0x3fff;
    height = view.getUint16(28, true) & 0x3fff;
    hasAlpha = false;
  } else {
    return { ok: false, error: `Unsupported or corrupt WebP chunk "${chunkTag}".` };
  }

  if (width < 1 || height < 1 || width > 8192 || height > 8192) {
    return {
      ok: false,
      error: `Invalid WebP dimensions (${width}×${height}). Must be 1–8192 px.`,
    };
  }

  return { ok: true, format: 'webp', width, height, hasAlpha };
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function downscaleRasterInBrowserIfOversized(
  bytes: Uint8Array,
  format: 'png' | 'webp',
  info: ValidatedRasterBinaryInfo,
): Promise<{ bytes: Uint8Array; width: number; height: number; resized: boolean } | null> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined'
  ) {
    return null;
  }
  const mime = format === 'png' ? 'image/png' : 'image/webp';
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode raster image'));
      el.src = objectUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(info.width, info.height));
    const targetW = Math.max(16, Math.round(info.width * scale));
    const targetH = Math.max(16, Math.round(info.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Try WebP alpha-preserving encode first if original is WebP or PNG > budget
    const candidates: Array<{ outMime: string; quality?: number }> =
      format === 'webp'
        ? [
            { outMime: 'image/webp', quality: 0.9 },
            { outMime: 'image/webp', quality: 0.78 },
          ]
        : [
            { outMime: 'image/png' },
            { outMime: 'image/webp', quality: 0.88 },
          ];

    for (const c of candidates) {
      const outBlob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, c.outMime, c.quality),
      );
      if (outBlob && outBlob.size <= 1_450_000) {
        const ab = await outBlob.arrayBuffer();
        return {
          bytes: new Uint8Array(ab),
          width: targetW,
          height: targetH,
          resized: true,
        };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function importRasterBytesToAsset(
  bytes: Uint8Array,
  fileName: string,
  expectedFormat: 'png' | 'webp',
  options?: UniversalImportOptions,
): UniversalVisualAssetImportSuccess | UniversalImportFailure {
  const checked = validateRasterImageBinary(bytes, expectedFormat);
  if (!checked.ok) {
    return {
      ok: false,
      fileName,
      format: expectedFormat,
      error: checked.error,
    };
  }

  const base64 = uint8ArrayToBase64(bytes);
  const dataUri = `data:image/${expectedFormat};base64,${base64}`;
  if (dataUri.length > MAX_VISUAL_IMPORT_BYTES) {
    return {
      ok: false,
      fileName,
      format: expectedFormat,
      error: `Image "${fileName}" exceeds the ${Math.round(MAX_VISUAL_IMPORT_BYTES / (1024 * 1024))} MB inline blueprint asset limit (${(dataUri.length / (1024 * 1024)).toFixed(2)} MB encoded).`,
    };
  }

  const role: VisualAssetPlacementRole = options?.visualPlacement?.role || 'overlay';
  const assetId = slugifyAssetKey(fileName, `${expectedFormat}_asset`);
  const mediaKey = `${assetId}_media`;
  const label = stripFileExtension(fileName).slice(0, 60) || assetId;
  const box = buildAspectFittedBox(checked.width, checked.height, role, options?.visualPlacement);
  const mediaSrcRef = `#/assetLibrary/media/${mediaKey}`;

  const layerSpec: BlueprintCustomLayerSpec & { fit?: 'contain' | 'cover' } = {
    id: assetId,
    kind: 'image',
    zDepth: box.zDepth,
    parallaxFactor: role === 'background' ? 0.3 : 1.15,
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    scale: box.scale,
    opacity: box.opacity,
    safeZone: role !== 'background',
    fit: box.fit,
    imageUrl: mediaSrcRef,
  };

  const propHalfW = Math.round(
    Math.min(180, Math.max(60, 140 * Math.min(1.4, checked.width / Math.max(1, checked.height)))),
  );
  const propHalfH = Math.round(propHalfW * (checked.height / Math.max(1, checked.width)));
  const propSpec: BlueprintPropSpec = {
    id: assetId,
    propId: assetId,
    assetRef: assetId,
    type: 'custom',
    label,
    x: Math.round(box.x * 100),
    y: Math.round(box.y * 100),
    scale: clampNum(
      box.scale,
      BLUEPRINT_CONTRACT_BOUNDS.propScale.min,
      BLUEPRINT_CONTRACT_BOUNDS.propScale.max,
    ),
    layer: role === 'background' ? 'behind_character' : 'front_overlay',
    customShapes: [
      {
        kind: 'image',
        src: mediaSrcRef,
        x: Math.round(-propHalfW / 2),
        y: Math.round(-propHalfH / 2),
        w: propHalfW,
        h: propHalfH,
        fit: 'contain',
      },
    ],
  };

  const now = Date.now();
  const vaultCategory = role === 'background' ? 'backgrounds' : 'props';
  const vaultItem: CustomAssetVaultItem = {
    compositeKey: `${vaultCategory}:${assetId.toLowerCase()}`,
    id: assetId,
    category: vaultCategory,
    label,
    sourceFile: fileName,
    shapeCount: 1,
    createdAt: now,
    updatedAt: now,
    payload:
      vaultCategory === 'backgrounds'
        ? {
            background: 'blank_canvas',
            layers: [layerSpec],
          }
        : propSpec,
    mediaDeps: {
      [mediaKey]: {
        dataUri,
      },
    },
  };

  return {
    ok: true,
    kind: 'visual_asset',
    format: expectedFormat,
    fileName,
    assetId,
    mediaKey,
    label,
    width: checked.width,
    height: checked.height,
    hasAlpha: checked.hasAlpha,
    role,
    mediaEntry: { dataUri },
    layerSpec,
    propSpec,
    vaultItem,
    warnings: [],
    summary: `Imported ${expectedFormat.toUpperCase()} "${label}" (${checked.width}×${checked.height}) as ${role === 'background' ? 'background layer' : role === 'prop' ? 'prop asset' : 'overlay layer'}.`,
  };
}

// ============================================================================
// Master File Dispatcher
// ============================================================================

export interface UniversalFileLike {
  name: string;
  type?: string;
  size?: number;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export async function importUniversalFile(
  file: UniversalFileLike,
  options?: UniversalImportOptions,
): Promise<UniversalImportResult> {
  const format = detectUniversalImportFormat(file.name, file.type);
  if (!format) {
    return {
      ok: false,
      fileName: file.name,
      format: 'unknown',
      error: `Unsupported file type for "${file.name}". Supported: .txt, .md, .csv, .srt, .vtt, .svg, .png, .webp.`,
    };
  }

  try {
    if (format === 'txt' || format === 'md' || format === 'csv' || format === 'srt' || format === 'vtt' || format === 'svg') {
      const cap = format === 'svg' ? MAX_VISUAL_IMPORT_BYTES : MAX_TEXT_IMPORT_BYTES;
      if (typeof file.size === 'number' && file.size > cap) {
        return {
          ok: false,
          fileName: file.name,
          format,
          error: `File "${file.name}" (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the ${(cap / (1024 * 1024)).toFixed(0)} MB limit.`,
        };
      }
      const text = await file.text();
      if (format === 'txt' || format === 'md') {
        return importTxtOrMdToBlueprint(text, file.name, format, options);
      }
      if (format === 'csv') {
        return importCsvToBlueprint(text, file.name, options);
      }
      if (format === 'srt' || format === 'vtt') {
        return importSrtOrVttToBlueprint(text, file.name, format, options);
      }
      return importSvgAsset(text, file.name, options);
    }

    // Binary raster formats: .png / .webp
    if (typeof file.size === 'number' && file.size > MAX_RASTER_INPUT_BEFORE_RESIZE_BYTES) {
      return {
        ok: false,
        fileName: file.name,
        format,
        error: `Image "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) is too large. Please keep PNG/WebP assets under 16 MB.`,
      };
    }

    const ab = await file.arrayBuffer();
    let bytes: Uint8Array = new Uint8Array(ab);
    const checked = validateRasterImageBinary(bytes, format);
    if (!checked.ok) {
      return {
        ok: false,
        fileName: file.name,
        format,
        error: checked.error,
      };
    }

    let resizedWarning: string | null = null;
    // Base64 adds ~33% overhead, so keep binary <= ~72% of the inline data URI limit
    const maxBinaryBeforeResize = Math.floor(MAX_VISUAL_IMPORT_BYTES * 0.72);
    if (bytes.byteLength > maxBinaryBeforeResize) {
      const scaled = await downscaleRasterInBrowserIfOversized(bytes, format, checked);
      if (scaled) {
        const rechecked = validateRasterImageBinary(scaled.bytes, scaled.bytes[0] === 0x52 ? 'webp' : 'png');
        if (rechecked.ok) {
          bytes = scaled.bytes;
          const outFmt = rechecked.format;
          const res = importRasterBytesToAsset(bytes, file.name, outFmt, options);
          if (res.ok) {
            res.warnings.push(
              `Auto-resized oversized image cleanly to ${scaled.width}×${scaled.height} to stay within the ${Math.round(MAX_VISUAL_IMPORT_BYTES / (1024 * 1024))} MB inline blueprint budget.`,
            );
          }
          return res;
        }
      }
      resizedWarning = `Image "${file.name}" exceeds ${(maxBinaryBeforeResize / (1024 * 1024)).toFixed(1)} MB binary (~${Math.round(MAX_VISUAL_IMPORT_BYTES / (1024 * 1024))} MB base64 budget) — please compress or resize slightly.`;
    }

    const result = importRasterBytesToAsset(bytes, file.name, format, options);
    if (!result.ok && resizedWarning) {
      return { ...result, error: resizedWarning };
    }
    return result;
  } catch (err) {
    return {
      ok: false,
      fileName: file.name,
      format,
      error: `Failed to import "${file.name}": ${err instanceof Error ? err.message : 'Unknown read error'}.`,
    };
  }
}

// ============================================================================
// JSON-First Blueprint Asset Injection Helper
// ============================================================================

export function injectVisualAssetIntoBlueprintJson(params: {
  currentJsonText: string;
  normalizedDoc?: NormalizedStoryboardDoc;
  asset: UniversalVisualAssetImportSuccess;
  placement?: VisualAssetImportPlacement;
  activeShotIndex?: number;
}): {
  ok: true;
  nextJsonText: string;
  targetShotIndices: number[];
  warnings: string[];
} | {
  ok: false;
  error: string;
} {
  const {
    currentJsonText,
    normalizedDoc,
    asset,
    placement,
    activeShotIndex = 0,
  } = params;

  const role = placement?.role || asset.role;
  const targetShotMode = placement?.targetShot || 'current';

  let rootObj: Record<string, unknown> | null = null;
  if (currentJsonText && currentJsonText.trim()) {
    const validated = validateAndAutoFixBlueprint(currentJsonText);
    if (validated.fixedObject) {
      rootObj = validated.fixedObject;
    }
  }
  if (!rootObj && normalizedDoc) {
    rootObj = JSON.parse(JSON.stringify(normalizedDoc)) as Record<string, unknown>;
  }
  if (!rootObj) {
    return {
      ok: false,
      error: 'No active JSON blueprint loaded yet. Write a script or import a script/JSON first, then attach layer/prop assets.',
    };
  }

  // Ensure assetLibrary.media has the imported media entry
  const existingLib =
    rootObj.assetLibrary && typeof rootObj.assetLibrary === 'object' && !Array.isArray(rootObj.assetLibrary)
      ? ({ ...(rootObj.assetLibrary as Record<string, unknown>) })
      : {};
  const existingMedia =
    existingLib.media && typeof existingLib.media === 'object' && !Array.isArray(existingLib.media)
      ? ({ ...(existingLib.media as Record<string, unknown>) })
      : {};

  // Ensure unique mediaKey if key collision exists
  let mediaKey = asset.mediaKey;
  if (existingMedia[mediaKey]) {
    let suffix = 2;
    while (existingMedia[`${mediaKey}_${suffix}`]) suffix += 1;
    mediaKey = `${mediaKey}_${suffix}`;
  }
  existingMedia[mediaKey] = asset.mediaEntry;
  existingLib.media = existingMedia;

  const mediaRef = `#/assetLibrary/media/${mediaKey}`;
  const layerSpec: BlueprintCustomLayerSpec & { fit?: 'contain' | 'cover' } = {
    ...asset.layerSpec,
    ...buildAspectFittedBox(asset.width, asset.height, role, placement),
    imageUrl: mediaRef,
  };
  const propSpec: BlueprintPropSpec = {
    ...asset.propSpec,
    scale: clampNum(
      placement?.scale ?? asset.propSpec.scale ?? 1,
      BLUEPRINT_CONTRACT_BOUNDS.propScale.min,
      BLUEPRINT_CONTRACT_BOUNDS.propScale.max,
    ),
    ...(typeof placement?.x === 'number' ? { x: Math.round(clampNum(placement.x, 0, 1) * 100) } : {}),
    ...(typeof placement?.y === 'number' ? { y: Math.round(clampNum(placement.y, 0, 1) * 100) } : {}),
    customShapes: (asset.propSpec.customShapes || []).map((sh) => ({
      ...sh,
      src: mediaRef,
    })),
  };

  if (role === 'prop') {
    const existingProps =
      existingLib.props && typeof existingLib.props === 'object' && !Array.isArray(existingLib.props)
        ? ({ ...(existingLib.props as Record<string, unknown>) })
        : {};
    existingProps[asset.assetId] = propSpec;
    existingLib.props = existingProps;
  }

  rootObj.assetLibrary = existingLib;

  const injectIntoShotSpec = (
    shot: BlueprintShotSpec,
    tier?: BlueprintContractTier | string | null,
  ): BlueprintShotSpec => {
    const bounds = resolveBlueprintContractBounds(tier);
    const next = { ...shot };
    if (role === 'prop') {
      const prevProps = Array.isArray(next.props) ? [...next.props] : [];
      // Replace same-id prop cleanly or append
      const filtered = prevProps.filter((p) => (p.id || p.propId) !== propSpec.id);
      filtered.push(propSpec);
      next.props = filtered.slice(0, bounds.maxPropsPerShot);
    } else {
      const prevLayers = Array.isArray(next.layers) ? [...next.layers] : [];
      const filtered = prevLayers.filter((l) => l.id !== layerSpec.id);
      filtered.push(layerSpec);
      next.layers = filtered.slice(0, bounds.maxLayersPerShot);
    }
    return next;
  };

  const touchedIndices: number[] = [];

  if (Array.isArray(rootObj.scenes) && rootObj.scenes.length > 0) {
    const total = rootObj.scenes.length;
    const indices =
      targetShotMode === 'all'
        ? Array.from({ length: total }, (_, i) => i)
        : [Math.max(0, Math.min(total - 1, activeShotIndex))];

    rootObj.scenes = rootObj.scenes.map((rawScene, idx) => {
      if (!indices.includes(idx) || !rawScene || typeof rawScene !== 'object') return rawScene;
      touchedIndices.push(idx);
      const sceneRec = { ...(rawScene as Record<string, unknown>) };
      const customAnim =
        sceneRec.customAnim && typeof sceneRec.customAnim === 'object'
          ? { ...(sceneRec.customAnim as Record<string, unknown>) }
          : {};
      const existingBpShot: BlueprintShotSpec =
        customAnim.blueprintShot && typeof customAnim.blueprintShot === 'object'
          ? (customAnim.blueprintShot as BlueprintShotSpec)
          : {
              narration: String(sceneRec.narration || sceneRec.caption || ''),
              sceneType: 'custom',
              background: 'minimal_studio',
            };
      customAnim.blueprintShot = injectIntoShotSpec(existingBpShot);
      sceneRec.customAnim = customAnim;
      return sceneRec;
    });
  } else if (Array.isArray(rootObj.shots) && rootObj.shots.length > 0) {
    const total = rootObj.shots.length;
    const indices =
      targetShotMode === 'all'
        ? Array.from({ length: total }, (_, i) => i)
        : [Math.max(0, Math.min(total - 1, activeShotIndex))];

    rootObj.shots = rootObj.shots.map((rawShot, idx) => {
      if (!indices.includes(idx) || !rawShot || typeof rawShot !== 'object') return rawShot;
      touchedIndices.push(idx);
      return injectIntoShotSpec(rawShot as BlueprintShotSpec);
    });
  } else {
    return {
      ok: false,
      error: 'Active JSON blueprint has no shots or scenes to attach the layer/prop asset to.',
    };
  }

  const finalCheck = validateAndAutoFixBlueprint(rootObj);
  const nextJsonText = finalCheck.fixedObject
    ? JSON.stringify(finalCheck.fixedObject, null, 2)
    : JSON.stringify(rootObj, null, 2);

  return {
    ok: true,
    nextJsonText,
    targetShotIndices: touchedIndices,
    warnings: [
      ...asset.warnings,
      ...finalCheck.warnings.map((w) => w.message),
    ],
  };
}

export function tryImportImageStoryboardV1Json(
  rawText: string,
  fileName: string,
  brand?: CreatorBrandProfile,
): {
  matched: boolean;
  ok: boolean;
  preset?: OmniFlowSmartPresetFile;
  summaryToast?: string;
  warnings?: string[];
  error?: string;
} {
  if (!isImageStoryboardV1Json(rawText)) {
    return { matched: false, ok: false };
  }
  const val = validateImageStoryboardV1(rawText);
  if (!val.ok || !val.doc) {
    return {
      matched: true,
      ok: false,
      error: val.errors.join(' '),
    };
  }
  const converted = convertImageStoryboardToBlueprintV5({
    doc: val.doc,
    riggedAssetsBySlotId: {},
    brand,
  });
  return {
    matched: true,
    ok: true,
    preset: converted.preset,
    summaryToast: `Converted Image Storyboard v1 "${fileName}" (${converted.shotCount} shots, ${converted.totalDurationSec}s) -> v5 Blueprint.`,
    warnings: [...val.warnings, ...converted.warnings],
  };
}
