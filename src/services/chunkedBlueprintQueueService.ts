/**
 * OmniFlow Uncapped Chunked Blueprint Queue Service (IndexedDB Crash-Safe)
 *
 * Generates uncapped long-form videos (3+ minutes / 40–150+ shots / 10,000+ JSON lines)
 * in clean 5–6 shot batches so LLM context windows never overflow or truncate JSON.
 *
 * Architecture:
 * - Each batch sends ONLY:
 *     1. Compact reusable `assets` manifest (locked characters, recurring props, style DNA, custom character library)
 *     2. Previous shot boundary context (`lastBoundary`: background, character positions/presets, carried prop states, lighting, transition)
 *     3. The next 5–6 narration lines for this batch
 * - Every completed batch is immediately checkpointed to IndexedDB (`omniflow_chunked_queue_v1`)
 *   so browser refreshes, tab kills, or rate-limit pauses resume seamlessly from the last finished batch.
 * - Uses OmniFlow's Multi-Key Rotation Pool (`rotatePoolCursor: true`, `maxRetriesPerKey: 2`)
 *   with strict schema validation per batch and deterministic local fallback if all keys are offline.
 */

import { CreatorBrandProfile, VisualPresetId } from '../data/creatorPresets';
import { ApiKeyEntry, KeyHealthStatus } from '../types/studio';
import {
  CinemaVisualStylePreset,
  resolveBlueprintAssetLibraryShots,
  sanitizeBlueprintColorValue,
  sanitizeBlueprintCustomLayers,
  sanitizeBlueprintCustomShapes,
  sanitizeBlueprintShapeGradient,
} from './cinemaStyleStore';
import {
  findExplicitMatchingLibraryGroup,
  isEligibleForGlobalHostOverride,
  listGroupedSavedCustomCharacters,
  loadActiveCustomCharacterOverrideId,
  summarizeCustomCharacterLibraryForPrompt,
} from './customCharacterLibrary';
import {
  generateStructuredJsonWithAiFallback,
  KeyPoolRotationLogEntry,
} from './llmClient';
import {
  auditAndEnrichBespokeAssetLibrary,
  deepMergeShotDelta,
  enforceAntiBypassBespokeMapping,
  forgeBespokeBlueprintAssetLibrary,
  inferBlueprintShotForScene,
  repairBlueprintWithValidatorFeedback,
} from './masterBlueprintAiEngine';
import {
  buildCompactContractPromptBlock,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import {
  BLUEPRINT_CHARACTER_PRESETS,
  BlueprintAssetLibrary,
  BlueprintBackgroundId,
  BlueprintCaptionAlign,
  BlueprintCaptionVariant,
  BlueprintCharacterSpec,
  BlueprintDepthPreset,
  BlueprintLightingMood,
  BlueprintMotionEasing,
  BlueprintPropSpec,
  BlueprintShotSpec,
  BlueprintTransitionType,
  NormalizedStoryboardDoc,
  RenderAspectRatio,
  StoryboardSceneItem,
  V3CameraMove,
} from './mp4DirectorService';

const CHUNKED_QUEUE_DB_NAME = 'omniflow_chunked_queue_v1';
const CHUNKED_QUEUE_DB_VERSION = 1;
const CHUNKED_QUEUE_STORE = 'blueprint_jobs';

export type ChunkedQueueJobStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed';

export interface ChunkedBlueprintAssetsManifest {
  brandName: string;
  visualPreset: VisualPresetId;
  aspectRatio: RenderAspectRatio;
  styleName: string;
  primaryBg: string;
  secondaryBg: string;
  accentGlow: string;
  isStyleLocked?: boolean;
  assetLibrary?: BlueprintAssetLibrary;
  lockedCharacters: BlueprintCharacterSpec[];
  recurringPropTypes: string[];
  customLibraryIds: Array<{ characterId: string; name: string; defaultScale: number; poses: string[] }>;
}

export interface ChunkedShotBoundaryContext {
  lastShotIndex: number;
  background?: BlueprintBackgroundId;
  customScenePrompt?: string;
  lightingMood?: BlueprintLightingMood;
  depthPreset?: BlueprintDepthPreset;
  easing?: BlueprintMotionEasing;
  transition?: BlueprintTransitionType;
  characters: Array<{
    characterId?: string;
    characterPreset?: string;
    name?: string;
    position?: string;
    scale?: number;
    style?: string;
    role?: string;
  }>;
  carriedProps: Array<{
    propId?: string;
    type: string;
    highlights?: number[];
    markers?: string[];
    values?: number[];
    label?: string;
  }>;
  lastNarrationTail: string;
}

export interface ChunkedBlueprintJobRecord {
  id: string;
  title: string;
  topicHint: string;
  sourceScript: string;
  status: ChunkedQueueJobStatus;
  batchSize: number;
  totalShots: number;
  totalBatches: number;
  completedBatches: number;
  narrationBatches: string[][];
  completedScenes: StoryboardSceneItem[];
  assets: ChunkedBlueprintAssetsManifest;
  lastBoundary: ChunkedShotBoundaryContext | null;
  lastProviderLabel?: string;
  lastError?: string;
  rotationLog: KeyPoolRotationLogEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface ChunkedQueueProgressEvent {
  job: ChunkedBlueprintJobRecord;
  batchIndex: number;
  totalBatches: number;
  completedShots: number;
  totalShots: number;
  percent: number;
  activeProviderLabel: string;
  message: string;
}

// ---------- IndexedDB Crash-Safe Persistence ----------

function openChunkedQueueDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CHUNKED_QUEUE_DB_NAME, CHUNKED_QUEUE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CHUNKED_QUEUE_STORE)) {
          const store = db.createObjectStore(CHUNKED_QUEUE_STORE, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveChunkedBlueprintJob(job: ChunkedBlueprintJobRecord): Promise<void> {
  const db = await openChunkedQueueDb();
  if (!db) return;
  const stamped: ChunkedBlueprintJobRecord = {
    ...job,
    updatedAt: Date.now(),
    rotationLog: job.rotationLog.slice(-40),
  };
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CHUNKED_QUEUE_STORE, 'readwrite');
      tx.objectStore(CHUNKED_QUEUE_STORE).put(stamped);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getChunkedBlueprintJob(id: string): Promise<ChunkedBlueprintJobRecord | null> {
  const db = await openChunkedQueueDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CHUNKED_QUEUE_STORE, 'readonly');
      const req = tx.objectStore(CHUNKED_QUEUE_STORE).get(id);
      req.onsuccess = () => resolve((req.result as ChunkedBlueprintJobRecord | undefined) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listChunkedBlueprintJobs(): Promise<ChunkedBlueprintJobRecord[]> {
  const db = await openChunkedQueueDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CHUNKED_QUEUE_STORE, 'readonly');
      const req = tx.objectStore(CHUNKED_QUEUE_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as ChunkedBlueprintJobRecord[]) : [];
        rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function loadLatestIncompleteChunkedJob(): Promise<ChunkedBlueprintJobRecord | null> {
  const jobs = await listChunkedBlueprintJobs();
  return (
    jobs.find(
      (j) =>
        j.status === 'paused' ||
        j.status === 'queued' ||
        j.status === 'running' ||
        (j.status === 'failed' && j.completedBatches < j.totalBatches),
    ) || null
  );
}

export async function deleteChunkedBlueprintJob(id: string): Promise<void> {
  const db = await openChunkedQueueDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CHUNKED_QUEUE_STORE, 'readwrite');
      tx.objectStore(CHUNKED_QUEUE_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ---------- Uncapped Script Splitter (Zero Shot Cap — Supports 3+ Min / 40–180+ Shots) ----------

/**
 * Splits any script (Hindi, Hinglish, English, or multilingual) into clean, speakable shot
 * narration lines with NO artificial shot cap (supports 3+ minute, 5-minute, or 10-minute scripts).
 */
export function splitLongScriptIntoUncappedShots(
  rawScript: string,
  options?: { maxWordsPerShot?: number; minWordsPerShot?: number },
): string[] {
  const cleaned = rawScript
    .replace(/\r\n/g, '\n')
    .replace(/\[(?:pause|beat|sfx|cut)[^\]]*\]/gi, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
  if (!cleaned) return [];

  const maxWords = Math.max(10, Math.min(34, options?.maxWordsPerShot ?? 20));
  const minWords = Math.max(4, Math.min(10, options?.minWordsPerShot ?? 6));

  // Step 1: Split along paragraphs and natural sentence boundaries (Hindi । + . ! ?)
  const rawUnits: string[] = [];
  const paragraphs = cleaned
    .split(/\n+/)
    .map((p) => p.replace(/^\s*(?:[-•*]|\d+[.)]|shot\s*\d+[:.-]?)\s*/i, '').trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    const sentences = para
      .split(/(?<=[।.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of sentences) {
      const words = s.split(/\s+/).filter(Boolean);
      if (words.length <= maxWords) {
        rawUnits.push(s);
      } else {
        // Split very long run-on sentences cleanly at clause boundaries (commas, semicolons, dashes)
        const clauses = s
          .split(/(?<=[,;—–:-])\s+/)
          .map((c) => c.trim())
          .filter(Boolean);
        let acc = '';
        for (const cl of clauses) {
          const accWords = acc ? acc.split(/\s+/).length : 0;
          const clWords = cl.split(/\s+/).length;
          if (acc && accWords + clWords > maxWords) {
            rawUnits.push(acc.trim());
            acc = cl;
          } else {
            acc = acc ? `${acc} ${cl}` : cl;
          }
        }
        if (acc.trim()) {
          // If still oversized (no punctuation at all), chunk by maxWords cleanly
          const remWords = acc.trim().split(/\s+/).filter(Boolean);
          for (let i = 0; i < remWords.length; i += maxWords) {
            rawUnits.push(remWords.slice(i, i + maxWords).join(' '));
          }
        }
      }
    }
  }

  // Step 2: Merge ultra-tiny orphan fragments (< minWords) into neighbors so pacing feels cinematic
  const merged: string[] = [];
  for (const unit of rawUnits) {
    const uWords = unit.split(/\s+/).filter(Boolean).length;
    if (
      merged.length > 0 &&
      uWords < minWords &&
      merged[merged.length - 1].split(/\s+/).length + uWords <= maxWords + 4
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${unit}`;
    } else {
      merged.push(unit);
    }
  }

  return merged.filter((line) => line.trim().length > 0);
}

export function estimateShotDurationFromNarration(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const est = Math.max(2.6, Math.min(9.5, words / 2.65 + 0.65));
  return Number(est.toFixed(1));
}

// ---------- Assets Manifest & Boundary Context Helpers ----------

export function buildChunkedAssetsManifest(params: {
  brand: CreatorBrandProfile;
  aspectRatio: RenderAspectRatio;
  activeStyle?: CinemaVisualStylePreset | null;
  isStyleLocked?: boolean;
  assetLibrary?: BlueprintAssetLibrary;
  lockedCharacters?: BlueprintCharacterSpec[];
  recurringPropTypes?: string[];
}): ChunkedBlueprintAssetsManifest {
  const libraryChars = summarizeCustomCharacterLibraryForPrompt();
  const lockedCharacters =
    params.lockedCharacters && params.lockedCharacters.length > 0
      ? params.lockedCharacters.slice(0, 3)
      : params.activeStyle?.lockedCharacters?.slice(0, 3) || [];

  return {
    brandName: params.brand.brandName || 'OmniFlow Creator',
    visualPreset: params.brand.visualPreset || 'general_shorts',
    aspectRatio: params.aspectRatio || '9:16',
    styleName: params.activeStyle?.name || 'OmniFlow Cinema 2.5D',
    primaryBg: params.activeStyle?.primaryBg || '#0f172a',
    secondaryBg: params.activeStyle?.secondaryBg || '#1e1b4b',
    accentGlow: params.activeStyle?.accentGlow || '#f59e0b',
    ...(params.isStyleLocked ? { isStyleLocked: true } : {}),
    ...(params.assetLibrary ? { assetLibrary: params.assetLibrary } : {}),
    lockedCharacters,
    recurringPropTypes: params.recurringPropTypes || [],
    customLibraryIds: libraryChars.map((c) => ({
      characterId: c.characterId,
      name: c.name,
      defaultScale: c.defaultScale,
      poses: c.poses,
    })),
  };
}

export function extractShotBoundaryContext(
  scene: StoryboardSceneItem,
  shotIndex: number,
  prevBoundary?: ChunkedShotBoundaryContext | null,
): ChunkedShotBoundaryContext {
  const bp = scene.customAnim?.blueprintShot;
  const carriedMap = new Map<string, ChunkedShotBoundaryContext['carriedProps'][number]>();
  for (const prevProp of prevBoundary?.carriedProps || []) {
    const key = (prevProp.propId || prevProp.type).toLowerCase();
    carriedMap.set(key, { ...prevProp });
  }
  for (const p of bp?.props || []) {
    const key = (p.propId || p.type).toLowerCase();
    if (p.carryState === false) {
      carriedMap.delete(key);
      continue;
    }
    if (p.carryState !== true) continue;
    const prev = carriedMap.get(key);
    const mergedHighlights =
      p.highlights && p.highlights.length > 0 ? p.highlights : prev?.highlights;
    const mergedMarkers =
      p.markers && p.markers.length > 0 ? p.markers : prev?.markers;
    const mergedValues =
      p.values && p.values.length > 0 ? p.values : prev?.values;
    carriedMap.set(key, {
      ...(p.propId ? { propId: p.propId } : {}),
      type: p.type,
      ...(mergedHighlights ? { highlights: mergedHighlights } : {}),
      ...(mergedMarkers ? { markers: mergedMarkers } : {}),
      ...(mergedValues ? { values: mergedValues } : {}),
      ...(p.label || prev?.label ? { label: p.label || prev?.label } : {}),
    });
  }

  return {
    lastShotIndex: shotIndex,
    background: bp?.background,
    customScenePrompt: bp?.customScenePrompt,
    lightingMood: bp?.lightingMood,
    depthPreset: bp?.depthPreset,
    easing: bp?.easing,
    transition: bp?.transition,
    characters: (bp?.characters || []).slice(0, 3).map((c) => ({
      ...(c.characterId ? { characterId: c.characterId } : {}),
      ...(c.characterPreset ? { characterPreset: c.characterPreset } : {}),
      ...(c.name ? { name: c.name } : {}),
      ...(c.position ? { position: c.position } : {}),
      ...(typeof c.scale === 'number' ? { scale: c.scale } : {}),
      ...(c.style ? { style: c.style } : {}),
      ...(c.role ? { role: c.role } : {}),
    })),
    carriedProps: Array.from(carriedMap.values()).slice(0, 4),
    lastNarrationTail: (scene.narration || scene.caption || '').slice(-120),
  };
}

// ---------- Create & Run Uncapped Chunked Blueprint Queue ----------

export async function createChunkedBlueprintJob(params: {
  title: string;
  script: string;
  topicHint?: string;
  brand: CreatorBrandProfile;
  aspectRatio: RenderAspectRatio;
  activeStyle?: CinemaVisualStylePreset | null;
  isStyleLocked?: boolean;
  assetLibrary?: BlueprintAssetLibrary;
  lockedCharacters?: BlueprintCharacterSpec[];
  batchSize?: number;
}): Promise<ChunkedBlueprintJobRecord> {
  const shotLines = splitLongScriptIntoUncappedShots(params.script);
  if (shotLines.length === 0) {
    throw new Error('Please enter a script or narration lines before starting a chunked long-video build.');
  }

  // Adaptive chunk batching: 2–3 shots/batch when white-screen/blank-canvas rich vector mode is requested
  // so 24–64 layered vector primitives never truncate; 5–6 shots/batch for standard long-form builds.
  const isWhiteScreenRichRequest =
    /\b(white[\s-]?screen|blank[\s-]?canvas|whiteboard|custom[\s-]?vector|custom[\s-]?shapes?)\b/i.test(
      `${params.title} ${params.topicHint || ''} ${params.script.slice(0, 400)}`,
    );
  const defaultBatchSize = isWhiteScreenRichRequest ? 3 : 6;
  const batchSize = Math.max(2, Math.min(6, Math.round(params.batchSize ?? defaultBatchSize)));
  const narrationBatches: string[][] = [];
  for (let i = 0; i < shotLines.length; i += batchSize) {
    narrationBatches.push(shotLines.slice(i, i + batchSize));
  }

  const assets = buildChunkedAssetsManifest({
    brand: params.brand,
    aspectRatio: params.aspectRatio,
    activeStyle: params.activeStyle,
    isStyleLocked: params.isStyleLocked,
    assetLibrary: params.assetLibrary,
    lockedCharacters: params.lockedCharacters,
  });

  const job: ChunkedBlueprintJobRecord = {
    id: `chunk_job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: params.title.trim().slice(0, 80) || 'Long-Form Blueprint Video',
    topicHint: (params.topicHint || params.title || '').trim().slice(0, 140),
    sourceScript: params.script,
    status: 'queued',
    batchSize,
    totalShots: shotLines.length,
    totalBatches: narrationBatches.length,
    completedBatches: 0,
    narrationBatches,
    completedScenes: [],
    assets,
    lastBoundary: null,
    rotationLog: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  await saveChunkedBlueprintJob(job);
  return job;
}

function buildCompactBatchPrompt(params: {
  job: ChunkedBlueprintJobRecord;
  batchIndex: number;
  batchLines: string[];
  globalStartIndex: number;
}): { systemPrompt: string; userPrompt: string } {
  const { job, batchIndex, batchLines, globalStartIndex } = params;
  const compactAssets = {
    brand: job.assets.brandName,
    preset: job.assets.visualPreset,
    aspectRatio: job.assets.aspectRatio,
    isStyleLocked: Boolean(job.assets.isStyleLocked),
    palette: {
      primaryBg: job.assets.primaryBg,
      secondaryBg: job.assets.secondaryBg,
      accentGlow: job.assets.accentGlow,
    },
    ...(job.assets.assetLibrary
      ? {
          forgedAssetLibraryKeys: {
            backgrounds: Object.keys(job.assets.assetLibrary.backgrounds || {}),
            characters: Object.keys(job.assets.assetLibrary.characters || {}),
            props: Object.keys(job.assets.assetLibrary.props || {}),
          },
        }
      : {}),
    lockedCharacters: job.assets.lockedCharacters.map((c) => ({
      characterId: c.characterId || c.id,
      characterPreset: c.characterPreset,
      name: c.name,
      style: c.style,
      role: c.role,
      scale: c.scale,
      voiceProfile: c.voiceProfile,
    })),
    customLibraryIds: job.assets.customLibraryIds,
  };

  const compactContractBlock = buildCompactContractPromptBlock();
  const systemPrompt = `You are OmniFlow Master Blueprint Batch Director (Universal for ANY niche, topic, or language).
Generate ONLY the exact ${batchLines.length} shots for this batch as strict valid JSON following the unified _aiBuilderContract:

${compactContractBlock}

OUTPUT SCHEMA:
{
  "assetLibrary": {
    "backgrounds": { "optional_bg_id": { "background": "blank_canvas", "canvasBaseColor": "#F8FAFC", "backgroundShapes": [] } },
    "characters": { "optional_char_id": { "style": "custom", "autoLimbs": true, "customShapes": [] } },
    "props": { "optional_prop_id": { "type": "custom", "customShapes": [] } }
  },
  "shots": [
    {
      "shotIndex": 1,
      "title": "Short title",
      "kicker": "2-4 word label",
      "captionText": "Exact crisp caption",
      "narration": "Exact provided narration line",
      "durationSec": 4.2,
      "sceneType": "cartoon_story | vedic_frame | comparison_card | checklist | diagram | custom_frame",
      "background": "blank_canvas | custom | temple | study_room | cosmos | minimal_studio | office | modern_office | nature_hills | nature_garden | sunrise_peak | classroom | tech_lab | home_living | abstract_glow",
      "canvasBaseColor": "#F8FAFC (optional for blank_canvas)",
      "canvasGradient": { "type": "linear|radial", "angleDeg": 180, "stops": [{ "offset": 0, "color": "#FFFFFF" }, { "offset": 1, "color": "#EEF2FF" }] },
      "backgroundAssetRef": "optional key from forgedAssetLibraryKeys.backgrounds",
      "customScenePrompt": "optional when background is custom",
      "backgroundShapes": [],
      "depthPreset": "flat_2d | subtle_parallax | cinema_25d | deep_diorama | isometric_stage",
      "easing": "linear | ease_in_out | ease_out_cubic | ease_in_out_cubic | spring_soft | snappy_expo",
      "cameraMove": "zoom_in | zoom_out | pan_left | pan_right | beat_pulse",
      "cameraAngle": "wide | medium | close_up | low_angle | over_shoulder",
      "cameraKeyframes": [{ "t": 0, "x": 50, "y": 50, "zoom": 1.0, "rotationDeg": 0 }],
      "lightingMood": "auto | daylight | golden_hour | dramatic_night | neon | divine_glow",
      "ambientEffect": "none | sun_dust | rain | snow | sparks | petals | speed_lines | lightning | fireflies | confetti | mist",
      "transition": "cut | smooth_fade | slide_left | zoom_through | flash_impact | wipe_right | wipe_up | iris_circle | whip_pan | glitch_cut | blur_dissolve | light_leak | zoom_blur",
      "speakerCharacterId": "character_id",
      "dialogueTurns": [{ "speakerId": "character_id", "text": "optional multi-speaker turn", "emotion": "neutral|happy|focused|angry|sad|shocked|confident|laughing" }],
      "characters": [{ "characterId": "...", "assetRef": "optional forged key", "characterPreset": "${BLUEPRINT_CHARACTER_PRESETS.join('|')}", "style": "custom|illustrated|cartoon|anime|chibi|stickman|corporate_flat|sketch_doodle", "autoLimbs": true, "scale": 1.0, "x": 0.28, "y": 0.77, "pose": "standing|seated|meditating|side_profile|back_view|dynamic", "action": "speaking|explaining|pointing|thinking|walking|waving|celebrating|meditating|reading|working_laptop|driving|flying|jumping|swimming|idle", "facialExpression": "neutral|happy|laughing|shocked|angry|sad|focused|confident", "handGesture": "none|pointing|explaining|namaste|thumbs_up|thinking_chin|holding_prop", "position": "left|center|right", "customShapes": [] }],
      "props": [{ "propId": "optional_stable_id", "assetRef": "optional forged key", "type": "...", "position": "left|center|right|top_right|top_left", "x": 0.70, "y": 0.44, "attachTo": { "characterId": "...", "socket": "rightHandSocket" }, "trajectory": { "kind": "arc", "to": { "x": 0.85, "y": 0.5 }, "arcHeight": 0.22 }, "carryState": true, "customShapes": [] }],
      "layers": [],
      "customOverride": {}
    }
  ]
}

STRICT RULES:
1. Return ONLY raw JSON with exactly ${batchLines.length} objects inside "shots". No markdown fences, no commentary.
2. Preserve each shot's exact provided narration text verbatim (zero translation or rewriting).
3. PRECEDENCE: Honor lockedCharacters and customLibraryIds whenever present; use 100% original non-trademarked designs.
4. Maintain visual continuity with PREVIOUS_SHOT_BOUNDARY (same recurring characterId/scale, continuous propId states, crisp transitions).
5. ZERO-PRESET CUSTOM BINDING: Whenever ASSETS_MANIFEST.forgedAssetLibraryKeys is present and isStyleLocked is false, bind background: "blank_canvas" + backgroundAssetRef from forgedAssetLibraryKeys.backgrounds, style: "custom" + autoLimbs: true + assetRef from forgedAssetLibraryKeys.characters, and type: "custom" + assetRef from forgedAssetLibraryKeys.props.
6. ANTI-SHORTCUT RULE: Never draw crude 2-3 primitive custom shapes; either reference forgedAssetLibraryKeys or compose layered multi-primitive vector art with depth and shadows.
7. For kundali_wheel conjunctions, ALWAYS lock conjunction planets into the exact target house using houseMarkers (e.g. {"10": ["सूर्य", "बुध"]}) + highlights: [10].
8. NEVER emit empty card placeholders ("Practice"/"Result" or empty items[]).`;

  const numberedLines = batchLines
    .map((line, idx) => `${globalStartIndex + idx + 1}. "${line}" (est ~${estimateShotDurationFromNarration(line)}s)`)
    .join('\n');

  const userPrompt = `Batch ${batchIndex + 1}/${job.totalBatches} (Shots #${globalStartIndex + 1}..#${globalStartIndex + batchLines.length} of ${job.totalShots})
Video Title: ${job.title}
ASSETS_MANIFEST:
${JSON.stringify(compactAssets)}

PREVIOUS_SHOT_BOUNDARY:
${job.lastBoundary ? JSON.stringify(job.lastBoundary) : 'null (opening batch)'}

NARRATION_LINES_FOR_THIS_BATCH:
${numberedLines}`;

  return { systemPrompt, userPrompt };
}

function validateBatchShotsSchema(
  parsed: Record<string, unknown>,
  expectedCount: number,
): { ok: boolean; error?: string } {
  if (!Array.isArray(parsed.shots) || parsed.shots.length === 0) {
    return { ok: false, error: 'Missing non-empty "shots" array.' };
  }
  if (parsed.shots.length < Math.max(1, expectedCount - 1)) {
    return {
      ok: false,
      error: `Expected ${expectedCount} shots in batch, received only ${parsed.shots.length}.`,
    };
  }
  for (let i = 0; i < parsed.shots.length; i++) {
    const item = parsed.shots[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `shots[${i}] is not a valid object.` };
    }
  }
  return { ok: true };
}

function buildSceneFromBatchShot(params: {
  rawShot: Record<string, unknown> | null;
  narrationLine: string;
  globalIndex: number;
  totalShots: number;
  brand: CreatorBrandProfile;
  activeStyle?: CinemaVisualStylePreset | null;
  lockedCharacters?: BlueprintCharacterSpec[];
  topicHint: string;
}): StoryboardSceneItem {
  const {
    rawShot,
    narrationLine,
    globalIndex,
    totalShots,
    brand,
    activeStyle,
    lockedCharacters,
    topicHint,
  } = params;

  const estDuration = estimateShotDurationFromNarration(narrationLine);
  const rawDur =
    rawShot && typeof rawShot.durationSec === 'number' && Number.isFinite(rawShot.durationSec)
      ? Math.max(1.8, Math.min(18, rawShot.durationSec))
      : estDuration;

  const baseScene: StoryboardSceneItem = {
    scene_type: 'cosmic_hook',
    camera_move:
      rawShot &&
      typeof rawShot.cameraMove === 'string' &&
      ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'beat_pulse'].includes(rawShot.cameraMove)
        ? (rawShot.cameraMove as V3CameraMove)
        : (['zoom_in', 'pan_right', 'zoom_out', 'pan_left', 'beat_pulse'][
            globalIndex % 5
          ] as V3CameraMove),
    duration_sec: rawDur,
    durationSec: rawDur,
    kicker:
      rawShot && typeof rawShot.kicker === 'string' && rawShot.kicker.trim()
        ? rawShot.kicker.trim().slice(0, 32)
        : `Shot ${globalIndex + 1}`,
    title:
      rawShot && typeof rawShot.title === 'string' && rawShot.title.trim()
        ? rawShot.title.trim().slice(0, 56)
        : narrationLine.slice(0, 44),
    caption:
      rawShot && typeof rawShot.captionText === 'string' && rawShot.captionText.trim()
        ? rawShot.captionText.trim()
        : narrationLine,
    narration: narrationLine,
    elevenlabs_script: narrationLine,
    houses:
      rawShot && Array.isArray(rawShot.houses)
        ? rawShot.houses.filter((h): h is number => typeof h === 'number' && h >= 1 && h <= 12)
        : [],
    accent_keyword: 'wealth',
    visual: 'blueprint_2d',
    slices: [],
  };

  const inferredFallback = inferBlueprintShotForScene({
    scene: baseScene,
    index: globalIndex,
    totalScenes: totalShots,
    visualPreset: brand.visualPreset,
    style: activeStyle,
    topicHint,
    preferredCharacters: lockedCharacters,
  });

  let bpShot: BlueprintShotSpec;
  if (rawShot) {
    const sanitizedBgShapes = sanitizeBlueprintCustomShapes(
      rawShot.backgroundShapes ?? rawShot.bgShapes ?? rawShot.customBackgroundShapes,
      'background',
    );
    const sanitizedLayers = sanitizeBlueprintCustomLayers(rawShot.layers);
    const sanitizedCanvasBase = sanitizeBlueprintColorValue(
      rawShot.canvasBaseColor ?? rawShot.canvasColor,
      false,
    );
    const sanitizedCanvasGrad = sanitizeBlueprintShapeGradient(rawShot.canvasGradient);
    const sanitizedBgAssetRef =
      typeof rawShot.backgroundAssetRef === 'string' && rawShot.backgroundAssetRef.trim()
        ? rawShot.backgroundAssetRef.trim().slice(0, 64)
        : undefined;

    const sanitizedCharacters = Array.isArray(rawShot.characters) && rawShot.characters.length > 0
      ? (rawShot.characters.slice(0, 3) as Array<Record<string, unknown>>).map((ch) => {
          const cs = sanitizeBlueprintCustomShapes(ch.customShapes, 'entity');
          return {
            ...(ch as unknown as BlueprintCharacterSpec),
            ...(cs ? { customShapes: cs } : {}),
          };
        })
      : undefined;

    const sanitizedProps = Array.isArray(rawShot.props)
      ? (rawShot.props.slice(0, 4) as Array<Record<string, unknown>>).map((pr) => {
          const cs = sanitizeBlueprintCustomShapes(pr.customShapes ?? pr.shapes, 'entity');
          return {
            ...(pr as unknown as BlueprintPropSpec),
            ...(cs ? { customShapes: cs } : {}),
          };
        })
      : undefined;

    const partialDelta: Partial<BlueprintShotSpec> = {
      ...(typeof rawShot.sceneType === 'string'
        ? { sceneType: rawShot.sceneType as BlueprintShotSpec['sceneType'] }
        : {}),
      ...(typeof rawShot.background === 'string'
        ? { background: rawShot.background as BlueprintBackgroundId }
        : {}),
      ...(sanitizedCanvasBase ? { canvasBaseColor: sanitizedCanvasBase } : {}),
      ...(sanitizedCanvasGrad ? { canvasGradient: sanitizedCanvasGrad } : {}),
      ...(sanitizedBgAssetRef ? { backgroundAssetRef: sanitizedBgAssetRef } : {}),
      ...(typeof rawShot.customScenePrompt === 'string' && rawShot.customScenePrompt.trim()
        ? { customScenePrompt: rawShot.customScenePrompt.trim().slice(0, 200) }
        : {}),
      ...(sanitizedBgShapes && sanitizedBgShapes.length > 0 ? { backgroundShapes: sanitizedBgShapes } : {}),
      ...(typeof rawShot.depthPreset === 'string'
        ? { depthPreset: rawShot.depthPreset as BlueprintDepthPreset }
        : {}),
      ...(typeof rawShot.easing === 'string'
        ? { easing: rawShot.easing as BlueprintMotionEasing }
        : {}),
      ...(typeof rawShot.captionAutoShrink === 'boolean'
        ? { captionAutoShrink: rawShot.captionAutoShrink }
        : {}),
      ...(typeof rawShot.holdEndSec === 'number' && Number.isFinite(rawShot.holdEndSec)
        ? { holdEndSec: Number(Math.max(0, Math.min(4, rawShot.holdEndSec)).toFixed(3)) }
        : {}),
      ...(typeof rawShot.hideHud === 'boolean' ? { hideHud: rawShot.hideHud } : {}),
      ...(typeof rawShot.hideTitle === 'boolean' ? { hideTitle: rawShot.hideTitle } : {}),
      ...(typeof rawShot.captionX === 'number' && Number.isFinite(rawShot.captionX)
        ? { captionX: Number(Math.max(0.1, Math.min(0.9, rawShot.captionX)).toFixed(3)) }
        : {}),
      ...(typeof rawShot.captionY === 'number' && Number.isFinite(rawShot.captionY)
        ? { captionY: Number(Math.max(0.12, Math.min(0.92, rawShot.captionY)).toFixed(3)) }
        : {}),
      ...(typeof rawShot.captionWidth === 'number' && Number.isFinite(rawShot.captionWidth)
        ? { captionWidth: Number(Math.max(0.3, Math.min(0.96, rawShot.captionWidth)).toFixed(3)) }
        : {}),
      ...(typeof rawShot.captionAlign === 'string' &&
      ['left', 'center', 'right'].includes(rawShot.captionAlign.trim().toLowerCase())
        ? { captionAlign: rawShot.captionAlign.trim().toLowerCase() as BlueprintCaptionAlign }
        : {}),
      ...(typeof rawShot.captionVariant === 'string' &&
      ['pill', 'box', 'subtitle', 'minimal', 'outline', 'karaoke_bar'].includes(
        rawShot.captionVariant.trim().toLowerCase(),
      )
        ? { captionVariant: rawShot.captionVariant.trim().toLowerCase() as BlueprintCaptionVariant }
        : {}),
      ...(sanitizeBlueprintColorValue(rawShot.captionBgColor, true)
        ? { captionBgColor: sanitizeBlueprintColorValue(rawShot.captionBgColor, true) }
        : {}),
      ...(sanitizeBlueprintColorValue(rawShot.captionTextColor, false)
        ? { captionTextColor: sanitizeBlueprintColorValue(rawShot.captionTextColor, false) }
        : {}),
      ...(sanitizeBlueprintColorValue(rawShot.captionHighlightColor, false)
        ? { captionHighlightColor: sanitizeBlueprintColorValue(rawShot.captionHighlightColor, false) }
        : {}),
      ...(sanitizeBlueprintColorValue(rawShot.captionBorderColor, true)
        ? { captionBorderColor: sanitizeBlueprintColorValue(rawShot.captionBorderColor, true) }
        : {}),
      ...(typeof rawShot.captionBorderRadius === 'number' && Number.isFinite(rawShot.captionBorderRadius)
        ? { captionBorderRadius: Number(Math.max(0, Math.min(48, rawShot.captionBorderRadius)).toFixed(1)) }
        : {}),
      ...(typeof rawShot.captionFontSize === 'number' && Number.isFinite(rawShot.captionFontSize)
        ? { captionFontSize: Number(Math.max(0.65, Math.min(1.6, rawShot.captionFontSize)).toFixed(2)) }
        : {}),
      ...(typeof rawShot.hideCaption === 'boolean' ? { hideCaption: rawShot.hideCaption } : {}),
      ...(typeof rawShot.cameraMove === 'string'
        ? { cameraMove: rawShot.cameraMove as V3CameraMove }
        : {}),
      ...(typeof rawShot.cameraAngle === 'string'
        ? { cameraAngle: rawShot.cameraAngle as BlueprintShotSpec['cameraAngle'] }
        : {}),
      ...(typeof rawShot.lightingMood === 'string'
        ? { lightingMood: rawShot.lightingMood as BlueprintLightingMood }
        : {}),
      ...(typeof rawShot.ambientEffect === 'string'
        ? { ambientEffect: rawShot.ambientEffect as BlueprintShotSpec['ambientEffect'] }
        : {}),
      ...(typeof rawShot.transition === 'string'
        ? { transition: rawShot.transition as BlueprintTransitionType }
        : {}),
      ...(typeof rawShot.speakerCharacterId === 'string' && rawShot.speakerCharacterId.trim()
        ? { speakerCharacterId: rawShot.speakerCharacterId.trim().slice(0, 40) }
        : {}),
      ...(sanitizedCharacters && sanitizedCharacters.length > 0 ? { characters: sanitizedCharacters } : {}),
      ...(sanitizedProps ? { props: sanitizedProps } : {}),
      ...(sanitizedLayers && sanitizedLayers.length > 0 ? { layers: sanitizedLayers } : {}),
      ...(rawShot.customOverride && typeof rawShot.customOverride === 'object' && !Array.isArray(rawShot.customOverride)
        ? { customOverride: rawShot.customOverride as BlueprintShotSpec['customOverride'] }
        : {}),
      narration: narrationLine,
      captionText: baseScene.caption,
      title: baseScene.title,
      badge: baseScene.kicker,
      durationSec: rawDur,
    };
    bpShot = deepMergeShotDelta(inferredFallback, partialDelta);
  } else {
    bpShot = inferredFallback;
  }

  // Bind user's active Saved Custom Character override ONLY to matching or eligible generic Host slots
  // (NEVER overwrite distinct named story characters, animals, robots, or custom vector rigs!).
  const activeCustomId = loadActiveCustomCharacterOverrideId();
  if (activeCustomId && !bpShot.isNarrator) {
    const groupedPacks = listGroupedSavedCustomCharacters();
    const savedPack = groupedPacks.find((g) => g.baseId === activeCustomId);
    if (savedPack) {
      if (bpShot.characters && bpShot.characters.length > 0) {
        const primary = bpShot.characters[0];
        const explicitMatch = findExplicitMatchingLibraryGroup(primary, groupedPacks);
        if (explicitMatch || isEligibleForGlobalHostOverride(primary)) {
          const boundPack = explicitMatch || savedPack;
          bpShot = {
            ...bpShot,
            speakerCharacterId: boundPack.baseId,
            characters: [
              {
                ...primary,
                id: boundPack.baseId,
                characterId: boundPack.baseId,
                name: primary.name || boundPack.name,
                ...(boundPack.voiceProfile && !primary.voiceProfile
                  ? { voiceProfile: boundPack.voiceProfile }
                  : {}),
              },
              ...bpShot.characters.slice(1),
            ],
          };
        }
      } else {
        bpShot = {
          ...bpShot,
          speakerCharacterId: savedPack.baseId,
          characters: [
            {
              id: savedPack.baseId,
              characterId: savedPack.baseId,
              name: savedPack.name,
              role: brand.visualPreset === 'vedic_astrology' ? 'sage' : 'narrator',
              style: 'illustrated',
              position: bpShot.props && bpShot.props.length > 0 ? 'left' : 'center',
              pose: 'standing',
              action: 'speaking',
              expression: 'calm',
              scale: savedPack.defaultScale || 1.12,
              ...(savedPack.voiceProfile ? { voiceProfile: savedPack.voiceProfile } : {}),
            },
          ],
        };
      }
    }
  }

  const speakerCharId =
    bpShot.speakerCharacterId ||
    bpShot.characters?.find((c) => c.action === 'speaking' || c.action === 'explaining')?.characterId ||
    bpShot.characters?.[0]?.characterId;

  return {
    ...baseScene,
    ...(bpShot.speaker ? { speaker: bpShot.speaker } : {}),
    ...(speakerCharId ? { speakerCharacterId: speakerCharId } : {}),
    customAnim: {
      blueprintShot: bpShot,
      summaryLabel: `Chunked 2.5D · ${bpShot.sceneType || 'cartoon_story'}`,
    },
  };
}

export function assembleStoryboardFromChunkedJob(
  job: ChunkedBlueprintJobRecord,
  brand: CreatorBrandProfile,
): NormalizedStoryboardDoc {
  const scenes = job.completedScenes;
  const fullNarration = scenes.map((s) => s.narration).join(' ').trim();
  const fullEleven = scenes.map((s) => s.elevenlabs_script || s.narration).join(' [pause] ').trim();

  return {
    title: job.title,
    preset: brand.visualPreset,
    visual: 'blueprint_2d',
    language: brand.language,
    tone: brand.tone,
    brand: {
      name: brand.brandName,
      logoUrl: brand.logoUrl || '',
      cta: brand.websiteCta || '',
    },
    caption: scenes[0]?.caption || job.title,
    narration: fullNarration,
    elevenlabs_script: fullEleven,
    ...(job.assets.assetLibrary ? { assetLibrary: job.assets.assetLibrary } : {}),
    houses: scenes[0]?.houses || [],
    slices: scenes[0]?.slices || [],
    scenes,
  };
}

/**
 * Executes or resumes an uncapped Chunked Blueprint Queue job batch-by-batch (5–6 shots/batch).
 * Checkpoints to IndexedDB after every batch so pauses, rate limits, or browser reloads never lose progress.
 */
export async function runChunkedBlueprintQueueJob(params: {
  job: ChunkedBlueprintJobRecord;
  brand: CreatorBrandProfile;
  activeStyle?: CinemaVisualStylePreset | null;
  isStyleLocked?: boolean;
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  signal?: AbortSignal;
  onProgress?: (event: ChunkedQueueProgressEvent) => void;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<{
  job: ChunkedBlueprintJobRecord;
  storyboard: NormalizedStoryboardDoc;
}> {
  const effectiveStyleLocked = Boolean(
    params.isStyleLocked ?? params.job.assets.isStyleLocked,
  );
  let currentJob: ChunkedBlueprintJobRecord = {
    ...params.job,
    status: 'running',
    lastError: undefined,
    assets: {
      ...params.job.assets,
      ...(effectiveStyleLocked ? { isStyleLocked: true } : {}),
    },
    completedScenes: [...params.job.completedScenes],
    rotationLog: [...params.job.rotationLog],
  };
  await saveChunkedBlueprintJob(currentJob);

  const hasRemoteKeys = params.keys.some((k) => k.enabled && k.apiKey.trim().length > 0);
  const lockedChars = currentJob.assets.lockedCharacters;

  try {
    // PASS 1 OF 2-PASS BESPOKE ASSET FORGE: forge reusable worlds/characters/props once before Batch 1
    if (!effectiveStyleLocked && !currentJob.assets.assetLibrary) {
      params.onProgress?.({
        job: currentJob,
        batchIndex: 0,
        totalBatches: currentJob.totalBatches,
        completedShots: currentJob.completedScenes.length,
        totalShots: currentJob.totalShots,
        percent: 2,
        activeProviderLabel: 'Pass 1 Asset Forge',
        message: 'Pass 1/2: Forging bespoke 2.5D worlds, articulated characters & props...',
      });
      const forged = await forgeBespokeBlueprintAssetLibrary({
        topic: currentJob.topicHint || currentJob.title,
        scriptPreview: currentJob.sourceScript.slice(0, 1000),
        visualPreset: currentJob.assets.visualPreset,
        style: params.activeStyle,
        aspectRatio: currentJob.assets.aspectRatio,
        keys: params.keys,
        preferredKeyId: params.preferredKeyId,
        signal: params.signal,
        onKeyHealthUpdate: params.onKeyHealthUpdate,
      });
      currentJob = {
        ...currentJob,
        assets: {
          ...currentJob.assets,
          assetLibrary: forged.assetLibrary,
        },
        lastProviderLabel: forged.providerLabel,
        updatedAt: Date.now(),
      };
      await saveChunkedBlueprintJob(currentJob);
    }

    for (
      let batchIdx = currentJob.completedBatches;
      batchIdx < currentJob.totalBatches;
      batchIdx++
    ) {
      if (params.signal?.aborted) {
        currentJob = {
          ...currentJob,
          status: 'paused',
          updatedAt: Date.now(),
        };
        await saveChunkedBlueprintJob(currentJob);
        throw new DOMException('Chunked blueprint queue paused.', 'AbortError');
      }

      const batchLines = currentJob.narrationBatches[batchIdx] || [];
      const globalStartIndex = currentJob.completedScenes.length;

      params.onProgress?.({
        job: currentJob,
        batchIndex: batchIdx,
        totalBatches: currentJob.totalBatches,
        completedShots: currentJob.completedScenes.length,
        totalShots: currentJob.totalShots,
        percent: Math.round((batchIdx / Math.max(1, currentJob.totalBatches)) * 100),
        activeProviderLabel: currentJob.lastProviderLabel || 'Multi-Key Pool',
        message: `Generating batch ${batchIdx + 1}/${currentJob.totalBatches} (Shots #${globalStartIndex + 1}–#${globalStartIndex + batchLines.length})...`,
      });

      let aiRawShots: Array<Record<string, unknown>> = [];
      let batchProviderLabel = 'OmniFlow Local Blueprint Engine';
      let mergedBatchAssetLib: BlueprintAssetLibrary | undefined = currentJob.assets.assetLibrary;

      if (hasRemoteKeys && batchLines.length > 0) {
        const { systemPrompt, userPrompt } = buildCompactBatchPrompt({
          job: currentJob,
          batchIndex: batchIdx,
          batchLines,
          globalStartIndex,
        });

        const aiRes = await generateStructuredJsonWithAiFallback({
          systemPrompt,
          userPrompt,
          keys: params.keys,
          preferredKeyId: params.preferredKeyId,
          rotatePoolCursor: true,
          maxRetriesPerKey: 2,
          timeoutMs: 36_000,
          validateSchema: (parsed) => validateBatchShotsSchema(parsed, batchLines.length),
          signal: params.signal,
          onKeyHealthUpdate: params.onKeyHealthUpdate,
          onRotationEvent: (entry) => {
            currentJob.rotationLog.push(entry);
          },
        });

        let batchAssetLib: BlueprintAssetLibrary | undefined;
        if (aiRes && Array.isArray(aiRes.parsed.shots)) {
          aiRawShots = aiRes.parsed.shots.filter(
            (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && !Array.isArray(s)),
          );
          if (aiRes.parsed.assetLibrary && typeof aiRes.parsed.assetLibrary === 'object' && !Array.isArray(aiRes.parsed.assetLibrary)) {
            batchAssetLib = aiRes.parsed.assetLibrary as BlueprintAssetLibrary;
          }
          batchProviderLabel = `${aiRes.providerLabel} (${aiRes.modelUsed})`;
        }

        if (batchAssetLib) {
          const combinedLib: BlueprintAssetLibrary = {
            backgrounds: {
              ...(mergedBatchAssetLib?.backgrounds || {}),
              ...(batchAssetLib.backgrounds || {}),
            },
            characters: {
              ...(mergedBatchAssetLib?.characters || {}),
              ...(batchAssetLib.characters || {}),
            },
            props: {
              ...(mergedBatchAssetLib?.props || {}),
              ...(batchAssetLib.props || {}),
            },
          };
          mergedBatchAssetLib = effectiveStyleLocked
            ? combinedLib
            : auditAndEnrichBespokeAssetLibrary(combinedLib, {
                topic: currentJob.topicHint || currentJob.title,
                visualPreset: currentJob.assets.visualPreset,
                primaryBg: currentJob.assets.primaryBg,
                secondaryBg: currentJob.assets.secondaryBg,
                accentGlow: currentJob.assets.accentGlow,
              });
        }

        if (mergedBatchAssetLib && aiRawShots.length > 0) {
          aiRawShots = resolveBlueprintAssetLibraryShots(
            aiRawShots as unknown as BlueprintShotSpec[],
            mergedBatchAssetLib,
          ) as unknown as Array<Record<string, unknown>>;
        }
      }

      const rawBatchScenes: StoryboardSceneItem[] = batchLines.map((line, localIdx) => {
        const globalIndex = globalStartIndex + localIdx;
        const rawShot = aiRawShots[localIdx] || null;
        return buildSceneFromBatchShot({
          rawShot,
          narrationLine: line,
          globalIndex,
          totalShots: currentJob.totalShots,
          brand: params.brand,
          activeStyle: params.activeStyle,
          lockedCharacters: lockedChars,
          topicHint: currentJob.topicHint,
        });
      });

      // Anti-Bypass Bespoke Mapping per batch (respects style lock; per-character sprite detection stays exact)
      const batchScenes: StoryboardSceneItem[] = mergedBatchAssetLib
        ? (() => {
            const bps = rawBatchScenes
              .map((sc) => sc.customAnim?.blueprintShot)
              .filter((bp): bp is BlueprintShotSpec => Boolean(bp));
            const enforced = enforceAntiBypassBespokeMapping(bps, mergedBatchAssetLib, {
              respectStyleLock: effectiveStyleLocked,
              hasCustomSprites: false,
            });
            return rawBatchScenes.map((sc, idx) => ({
              ...sc,
              customAnim: {
                ...(sc.customAnim || {}),
                blueprintShot: enforced[idx] || sc.customAnim?.blueprintShot,
              },
            }));
          })()
        : rawBatchScenes;

      let nextBoundary = currentJob.lastBoundary;
      for (let i = 0; i < batchScenes.length; i++) {
        nextBoundary = extractShotBoundaryContext(
          batchScenes[i],
          globalStartIndex + i,
          nextBoundary,
        );
      }

      // Auto-lock the lead character discovered in Batch 1 if none was locked upfront
      let nextAssets: ChunkedBlueprintAssetsManifest = {
        ...currentJob.assets,
        ...(mergedBatchAssetLib ? { assetLibrary: mergedBatchAssetLib } : {}),
      };
      if (batchIdx === 0 && nextAssets.lockedCharacters.length === 0) {
        const firstChars = batchScenes[0]?.customAnim?.blueprintShot?.characters || [];
        if (firstChars.length > 0) {
          nextAssets = {
            ...nextAssets,
            lockedCharacters: firstChars.slice(0, 2).map((c) => ({ ...c })),
          };
        }
      }

      currentJob = {
        ...currentJob,
        assets: nextAssets,
        completedScenes: [...currentJob.completedScenes, ...batchScenes],
        completedBatches: batchIdx + 1,
        lastBoundary: nextBoundary,
        lastProviderLabel: batchProviderLabel,
        updatedAt: Date.now(),
      };

      // Crash-safe IndexedDB checkpoint right after each batch completes
      await saveChunkedBlueprintJob(currentJob);

      params.onProgress?.({
        job: currentJob,
        batchIndex: batchIdx + 1,
        totalBatches: currentJob.totalBatches,
        completedShots: currentJob.completedScenes.length,
        totalShots: currentJob.totalShots,
        percent: Math.round(((batchIdx + 1) / Math.max(1, currentJob.totalBatches)) * 100),
        activeProviderLabel: batchProviderLabel,
        message: `Saved batch ${batchIdx + 1}/${currentJob.totalBatches} (${currentJob.completedScenes.length}/${currentJob.totalShots} shots) via ${batchProviderLabel}`,
      });
    }

    currentJob = {
      ...currentJob,
      status: 'completed',
      updatedAt: Date.now(),
    };
    await saveChunkedBlueprintJob(currentJob);

    let storyboard = assembleStoryboardFromChunkedJob(currentJob, params.brand);
    const schemaCheck = validateAndAutoFixBlueprint(storyboard, {
      refreshContract: true,
      stripLegacyBloatHeaders: true,
    });
    if (schemaCheck.errors.length > 0 && params.keys.some((k) => k.enabled && k.apiKey.trim())) {
      const repaired = await repairBlueprintWithValidatorFeedback({
        storyboard,
        errors: schemaCheck.errors,
        keys: params.keys,
        preferredKeyId: params.preferredKeyId,
        signal: params.signal,
        onKeyHealthUpdate: params.onKeyHealthUpdate,
      });
      if (repaired.repaired) {
        storyboard = repaired.storyboard;
      }
    }
    return { job: currentJob, storyboard };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    currentJob = {
      ...currentJob,
      status: 'failed',
      lastError: msg,
      updatedAt: Date.now(),
    };
    await saveChunkedBlueprintJob(currentJob);
    throw err;
  }
}
