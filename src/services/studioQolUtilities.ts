/**
 * Phase 4 — Studio Quality-of-Life Utilities (Pure, Unit-Testable Helpers)
 *
 * 1. Import-Time JSON Validator & Auto-Fixer:
 *    - Converts 8-digit hex colors (#RRGGBBAA) -> 6-digit #RRGGBB + numeric `opacity`
 *    - Clamps negative Y values in `backgroundShapes[]` (recursively) to `0`
 *    - Warns clearly on missing `assetRef` / `$ref` with exact `shotId` + ref name
 *    - Formats JSON syntax errors with exact 1-based Line/Column numbers
 * 2. Audio Tap-to-Sync duration stamper (`Mark Shot End`)
 * 3. Full-resolution Thumbnail PNG dimension resolver (`1080×1920` / `1920×1080` / etc.)
 */

export interface ImportJsonAutoFixStats {
  hex8Fixed: number;
  negativeYClamped: number;
  missingAssetRefs: number;
}

export interface ImportJsonAutoFixResult {
  ok: boolean;
  fixedJsonText: string;
  parsed: Record<string, unknown> | null;
  fixes: string[];
  warnings: string[];
  syntaxError?: string;
  stats: ImportJsonAutoFixStats;
}

const HEX8_COLOR_RE = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})$/;
const COLOR_FIELD_KEYS = new Set([
  'fill',
  'stroke',
  'strokeColor',
  'color',
  'textColor',
  'shadowColor',
  'bgColor',
  'backgroundColor',
  'accentColor',
  'borderColor',
  'canvasBaseColor',
  'skyTop',
  'skyBottom',
  'horizonColor',
  'groundColor',
  'highlightColor',
  'glowColor',
  'rimColor',
  'shirtColor',
  'skinTone',
  'hairColor',
]);

/**
 * Formats a JSON.parse error with exact 1-based `Line L, Col C` coordinates and a short context hint.
 */
export function formatJsonSyntaxErrorWithLineCol(rawText: string, err: unknown): string {
  const rawMsg = err instanceof Error ? err.message : String(err || 'Invalid JSON syntax.');
  // Firefox/Safari format: "line X column Y"
  const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(rawMsg);
  if (lineColMatch) {
    const line = Math.max(1, Number(lineColMatch[1]));
    const col = Math.max(1, Number(lineColMatch[2]));
    return `JSON syntax error at Line ${line}, Col ${col}: ${rawMsg}`;
  }

  // V8 / Chromium / Node format: "at position N"
  const posMatch = /position\s+(\d+)/i.exec(rawMsg);
  if (posMatch) {
    const pos = Math.max(0, Math.min(rawText.length, Number(posMatch[1])));
    let line = 1;
    let col = 1;
    for (let i = 0; i < pos; i++) {
      if (rawText.charCodeAt(i) === 10) {
        line += 1;
        col = 1;
      } else {
        col += 1;
      }
    }
    const lineText = (rawText.split(/\r?\n/)[line - 1] || '').trim().slice(0, 60);
    return `JSON syntax error at Line ${line}, Col ${col}${lineText ? ` (near "${lineText}")` : ''}: ${rawMsg}`;
  }

  return `JSON syntax error at Line 1, Col 1: ${rawMsg}`;
}

function normalizeRefKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^#\//, '')
    .replace(/^assetLibrary\//i, '')
    .replace(/^(backgrounds|characters|props|media|fonts)\//i, '')
    .trim();
}

function collectAssetLibraryKeys(root: Record<string, unknown>): {
  all: Set<string>;
  byCategory: Record<string, Set<string>>;
} {
  const all = new Set<string>();
  const byCategory: Record<string, Set<string>> = {
    backgrounds: new Set(),
    characters: new Set(),
    props: new Set(),
    media: new Set(),
  };

  const addRecordKeys = (obj: unknown, bucket: Set<string>) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
    for (const k of Object.keys(obj as Record<string, unknown>)) {
      const clean = k.trim();
      if (!clean) continue;
      bucket.add(clean);
      bucket.add(clean.toLowerCase());
      all.add(clean);
      all.add(clean.toLowerCase());
    }
  };

  const lib = root.assetLibrary;
  if (lib && typeof lib === 'object' && !Array.isArray(lib)) {
    const libRec = lib as Record<string, unknown>;
    addRecordKeys(libRec.backgrounds, byCategory.backgrounds);
    addRecordKeys(libRec.characters, byCategory.characters);
    addRecordKeys(libRec.props, byCategory.props);
    addRecordKeys(libRec.media, byCategory.media);
    // Also tolerate flat assetLibrary maps
    for (const [k, v] of Object.entries(libRec)) {
      if (k === 'backgrounds' || k === 'characters' || k === 'props' || k === 'media' || k === 'fonts') {
        continue;
      }
      if (v && typeof v === 'object') {
        all.add(k.trim());
        all.add(k.trim().toLowerCase());
      }
    }
  }
  addRecordKeys(root.media, byCategory.media);
  addRecordKeys(root.assets, byCategory.media);
  return { all, byCategory };
}

function convertHex8InPlace(
  node: unknown,
  fixes: string[],
  stats: ImportJsonAutoFixStats,
): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      convertHex8InPlace(node[i], fixes, stats);
    }
    return;
  }

  const rec = node as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    const val = rec[key];
    if (typeof val === 'string' && (COLOR_FIELD_KEYS.has(key) || HEX8_COLOR_RE.test(val.trim()))) {
      const match = HEX8_COLOR_RE.exec(val.trim());
      if (match) {
        const hex6 = `#${match[1].toUpperCase()}`;
        const alpha = Number((parseInt(match[2], 16) / 255).toFixed(3));
        rec[key] = hex6;
        // Set or combine numeric opacity on shape/stop objects (avoid stomping unrelated sibling colors if already set)
        if (key === 'stopColor' || (key === 'color' && typeof rec.offset === 'number')) {
          if (typeof rec.opacity !== 'number') {
            rec.opacity = alpha;
          }
        } else if (key === 'fill' || key === 'bgColor' || key === 'backgroundColor' || key === 'color' || key === 'textColor') {
          if (typeof rec.opacity === 'number' && Number.isFinite(rec.opacity)) {
            rec.opacity = Number(Math.max(0, Math.min(1, rec.opacity * alpha)).toFixed(3));
          } else {
            rec.opacity = alpha;
          }
        } else if (typeof rec.opacity !== 'number') {
          rec.opacity = alpha;
        }
        stats.hex8Fixed += 1;
        if (fixes.length < 8) {
          fixes.push(`Converted 8-digit hex "${val.trim()}" → "${hex6}" (opacity ${alpha}).`);
        }
      }
    } else if (val && typeof val === 'object') {
      convertHex8InPlace(val, fixes, stats);
    }
  }
}

function clampNegativeYInShapes(
  shapes: unknown,
  fixes: string[],
  stats: ImportJsonAutoFixStats,
  depth = 0,
): void {
  if (!Array.isArray(shapes) || depth > 6) return;
  for (const raw of shapes) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const sh = raw as Record<string, unknown>;
    for (const yKey of ['y', 'cy', 'y1', 'y2'] as const) {
      if (typeof sh[yKey] === 'number' && Number.isFinite(sh[yKey]) && (sh[yKey] as number) < 0) {
        const oldVal = sh[yKey] as number;
        sh[yKey] = 0;
        stats.negativeYClamped += 1;
        if (fixes.length < 12) {
          fixes.push(`Clamped negative backgroundShape ${yKey}=${oldVal} → 0.`);
        }
      }
    }
    if (Array.isArray(sh.points)) {
      for (const pt of sh.points) {
        if (Array.isArray(pt) && typeof pt[1] === 'number' && Number.isFinite(pt[1]) && pt[1] < 0) {
          pt[1] = 0;
          stats.negativeYClamped += 1;
        } else if (pt && typeof pt === 'object' && !Array.isArray(pt)) {
          const pRec = pt as Record<string, unknown>;
          if (typeof pRec.y === 'number' && Number.isFinite(pRec.y) && pRec.y < 0) {
            pRec.y = 0;
            stats.negativeYClamped += 1;
          }
        }
      }
    }
    if (Array.isArray(sh.clipChildren)) {
      clampNegativeYInShapes(sh.clipChildren, fixes, stats, depth + 1);
    }
    // Note: Do NOT clamp sh.children for kind:"group" because children use local
    // coordinates relative to the group's positive world-space origin (e.g., y: -5.5).
    const kind = String(sh.kind ?? sh.type ?? '').trim().toLowerCase();
    if (Array.isArray(sh.children) && kind !== 'group') {
      clampNegativeYInShapes(sh.children, fixes, stats, depth + 1);
    }
  }
}

function checkMissingAssetRefs(
  root: Record<string, unknown>,
  warnings: string[],
  stats: ImportJsonAutoFixStats,
): void {
  const { all, byCategory } = collectAssetLibraryKeys(root);
  const existsIn = (refStr: string, category: 'backgrounds' | 'characters' | 'props' | 'media'): boolean => {
    const clean = normalizeRefKey(refStr);
    if (!clean) return true;
    const lower = clean.toLowerCase();
    // Ignore direct URLs / data URIs
    if (/^(https?:|data:|blob:|\/)/i.test(clean)) return true;
    return (
      byCategory[category].has(clean) ||
      byCategory[category].has(lower) ||
      all.has(clean) ||
      all.has(lower)
    );
  };

  const flagMissing = (shotId: string, refStr: string, kind: string) => {
    stats.missingAssetRefs += 1;
    warnings.push(`Shot "${shotId}": missing ${kind} assetRef "${refStr}"`);
  };

  const scanShapeRefs = (shapes: unknown, shotId: string, depth = 0) => {
    if (!Array.isArray(shapes) || depth > 6) return;
    for (const raw of shapes) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const sh = raw as Record<string, unknown>;
      const refRaw = sh.assetRef ?? sh.$ref;
      if (typeof refRaw === 'string' && refRaw.trim() && !existsIn(refRaw, 'media')) {
        flagMissing(shotId, refRaw.trim(), 'shape');
      }
      if (Array.isArray(sh.children)) scanShapeRefs(sh.children, shotId, depth + 1);
      if (Array.isArray(sh.clipChildren)) scanShapeRefs(sh.clipChildren, shotId, depth + 1);
    }
  };

  const shots = Array.isArray(root.shots)
    ? root.shots
    : Array.isArray(root.scenes)
      ? root.scenes
      : [];
  shots.forEach((rawShot, idx) => {
    if (!rawShot || typeof rawShot !== 'object' || Array.isArray(rawShot)) return;
    const shot = rawShot as Record<string, unknown>;
    const shotId =
      typeof shot.id === 'string' && shot.id.trim()
        ? shot.id.trim()
        : typeof shot.shotId === 'string' && shot.shotId.trim()
          ? shot.shotId.trim()
          : `shot_${idx + 1}`;

    const bgRef = shot.backgroundAssetRef ?? shot.backgroundRef ?? shot.$ref;
    if (typeof bgRef === 'string' && bgRef.trim() && !existsIn(bgRef, 'backgrounds')) {
      flagMissing(shotId, bgRef.trim(), 'background');
    }
    if (Array.isArray(shot.characters)) {
      for (const rawChar of shot.characters) {
        if (!rawChar || typeof rawChar !== 'object' || Array.isArray(rawChar)) continue;
        const c = rawChar as Record<string, unknown>;
        const cRef = c.assetRef ?? c.$ref;
        if (typeof cRef === 'string' && cRef.trim() && !existsIn(cRef, 'characters')) {
          flagMissing(shotId, cRef.trim(), 'character');
        }
      }
    }
    if (Array.isArray(shot.props)) {
      for (const rawProp of shot.props) {
        if (!rawProp || typeof rawProp !== 'object' || Array.isArray(rawProp)) continue;
        const p = rawProp as Record<string, unknown>;
        const pRef = p.assetRef ?? p.$ref;
        if (typeof pRef === 'string' && pRef.trim() && !existsIn(pRef, 'props')) {
          flagMissing(shotId, pRef.trim(), 'prop');
        }
      }
    }
    scanShapeRefs(shot.backgroundShapes, shotId);
  });

  if (Array.isArray(root.backgroundShapes)) {
    scanShapeRefs(root.backgroundShapes, 'root');
  }
}

/**
 * Runs Phase 4 import-time validation & auto-fixes on any raw pasted/imported blueprint JSON string.
 */
export function validateAndAutoFixImportJson(rawText: string): ImportJsonAutoFixResult {
  const fixes: string[] = [];
  const warnings: string[] = [];
  const stats: ImportJsonAutoFixStats = {
    hex8Fixed: 0,
    negativeYClamped: 0,
    missingAssetRefs: 0,
  };

  if (typeof rawText !== 'string' || !rawText.trim()) {
    return {
      ok: false,
      fixedJsonText: rawText || '',
      parsed: null,
      fixes,
      warnings,
      syntaxError: 'JSON syntax error at Line 1, Col 1: Empty JSON input.',
      stats,
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch (err) {
    return {
      ok: false,
      fixedJsonText: rawText,
      parsed: null,
      fixes,
      warnings,
      syntaxError: formatJsonSyntaxErrorWithLineCol(rawText, err),
      stats,
    };
  }

  if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
    return {
      ok: false,
      fixedJsonText: rawText,
      parsed: null,
      fixes,
      warnings,
      syntaxError: 'JSON syntax error at Line 1, Col 1: Blueprint root must be a JSON object ({ ... }).',
      stats,
    };
  }

  const root = parsedRaw as Record<string, unknown>;

  // (a) 8-digit hex -> 6-digit hex + numeric opacity
  convertHex8InPlace(root, fixes, stats);

  // (b) Negative Y values in backgroundShapes -> clamp to 0
  if (Array.isArray(root.backgroundShapes)) {
    clampNegativeYInShapes(root.backgroundShapes, fixes, stats);
  }
  const shotLists = [root.shots, root.scenes].filter(Array.isArray) as unknown[][];
  for (const list of shotLists) {
    for (const s of list) {
      if (s && typeof s === 'object' && !Array.isArray(s)) {
        const sRec = s as Record<string, unknown>;
        if (Array.isArray(sRec.backgroundShapes)) {
          clampNegativeYInShapes(sRec.backgroundShapes, fixes, stats);
        }
        // Also support blueprint nested inside scene.blueprint.backgroundShapes
        const bp = sRec.blueprint;
        if (bp && typeof bp === 'object' && !Array.isArray(bp)) {
          const bpRec = bp as Record<string, unknown>;
          if (Array.isArray(bpRec.backgroundShapes)) {
            clampNegativeYInShapes(bpRec.backgroundShapes, fixes, stats);
          }
        }
      }
    }
  }

  // (c) Missing assetRef warnings with exact shotId + ref name
  checkMissingAssetRefs(root, warnings, stats);

  const changed = stats.hex8Fixed > 0 || stats.negativeYClamped > 0;
  return {
    ok: true,
    fixedJsonText: changed ? JSON.stringify(root, null, 2) : rawText,
    parsed: root,
    fixes,
    warnings,
    stats,
  };
}

/**
 * Computes the stamped `durationSec` for `shotIndex` given the current audio playback timestamp
 * and updates `shots[shotIndex].durationSec` / `scenes[shotIndex].durationSec` in JSON cleanly.
 */
export function stampShotDurationFromAudioTime(params: {
  rawJson: string;
  shotIndex: number;
  audioTimeSec: number;
  shotStartSec?: number;
}): { updatedJson: string; newDurationSec: number; shotLabel: string } | null {
  const { rawJson, shotIndex, audioTimeSec, shotStartSec = 0 } = params;
  if (!Number.isFinite(audioTimeSec) || shotIndex < 0) return null;
  let root: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    root = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  const rawDelta = audioTimeSec > shotStartSec ? audioTimeSec - shotStartSec : audioTimeSec;
  const newDurationSec = Number(Math.max(0.5, Math.min(180, rawDelta)).toFixed(2));
  let matched = false;
  let shotLabel = `shot_${shotIndex + 1}`;

  const patchArray = (arr: unknown) => {
    if (!Array.isArray(arr) || shotIndex >= arr.length) return;
    const item = arr[shotIndex];
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const rec = item as Record<string, unknown>;
    rec.durationSec = newDurationSec;
    if (typeof rec.id === 'string' && rec.id.trim()) {
      shotLabel = rec.id.trim();
    } else if (typeof rec.shotId === 'string' && rec.shotId.trim()) {
      shotLabel = rec.shotId.trim();
    }
    matched = true;
  };

  patchArray(root.shots);
  patchArray(root.scenes);
  if (!matched) return null;

  return {
    updatedJson: JSON.stringify(root, null, 2),
    newDurationSec,
    shotLabel,
  };
}

/**
 * Returns full native thumbnail PNG resolution matching the project's aspect ratio.
 */
export function resolveThumbnailDimensions(
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5' | string,
): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1920, height: 1080 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
      return { width: 1080, height: 1350 };
    case '9:16':
    default:
      return { width: 1080, height: 1920 };
  }
}
