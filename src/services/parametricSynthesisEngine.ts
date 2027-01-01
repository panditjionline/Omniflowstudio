import type {
  BlueprintAssetLibrary,
  BlueprintCharacterAppearance,
  BlueprintCharacterExpression,
  BlueprintCharacterSpec,
  BlueprintCustomLayerSpec,
  BlueprintCustomShape,
  BlueprintFacialExpression,
  BlueprintMultiViewShapes,
  BlueprintPropSpec,
  BlueprintPropType,
  BlueprintShapeGradient,
  BlueprintShotSpec,
  BlueprintTransitionType,
} from './mp4DirectorService';

export interface RepairedJsonResult {
  ok: true;
  parsed: Record<string, unknown>;
  repairedSyntax: boolean;
  wasTruncated: boolean;
  repairs: string[];
}

export interface FailedJsonResult {
  ok: false;
  error: string;
}

/**
 * Smart string-aware JSON sanitizer & truncated-output auto-repair:
 * 1) Strips BOM, markdown ```json ... ``` fences (including unclosed trailing fences), and leading prose before `{`
 * 2) Normalizes smart curly quotes (“ ”) outside JSON escape semantics
 * 3) Strips // and /* *\/ comments outside string literals
 * 4) Strips trailing commas before `}` or `]` outside string literals
 * 5) Auto-balances any unclosed strings, trailing dangling properties/colons/commas, and missing `]` / `}` brackets
 */
export function repairAndParseBlueprintJson(rawText: string): RepairedJsonResult | FailedJsonResult {
  if (typeof rawText !== 'string') {
    return { ok: false, error: 'Blueprint JSON input must be a string.' };
  }
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Blueprint JSON is empty.' };
  }

  // Fast path: untouched valid JSON object
  try {
    const direct = JSON.parse(trimmed);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return {
        ok: true,
        parsed: direct as Record<string, unknown>,
        repairedSyntax: false,
        wasTruncated: false,
        repairs: [],
      };
    }
    return { ok: false, error: 'Root JSON value must be an object { ... }.' };
  } catch {
    // Proceed to intelligent multi-stage repair
  }

  const repairs: string[] = [];
  let text = trimmed;

  // Stage 1: Strip markdown code fences (including unclosed trailing ``` when truncated!)
  const hadFence = /^```/m.test(text) || /```$/m.test(text);
  if (hadFence) {
    text = text
      .replace(/^[\s\S]*?```(?:json|jsonc|javascript|js)?\s*\n?/i, (full) => {
        // Keep text before fence ONLY if the opening fence itself was at start; otherwise discard LLM intro chatter
        void full;
        return '';
      })
      .replace(/\n?\s*```[\s\S]*$/i, '')
      .trim();
    repairs.push('Stripped markdown code fences.');
  }

  // Stage 2: Extract starting from first `{` if preambled by conversational text
  const firstBrace = text.indexOf('{');
  if (firstBrace > 0) {
    text = text.slice(firstBrace);
    repairs.push('Trimmed leading non-JSON preamble.');
  } else if (firstBrace < 0) {
    return { ok: false, error: 'No JSON object `{ ... }` found in input.' };
  }

  // Stage 3: Normalize curly smart quotes (`“ ”`) that break JSON parsing when pasted from docs/chat
  if (/[\u201C\u201D]/.test(text)) {
    text = text.replace(/[\u201C\u201D]/g, '"');
    repairs.push('Replaced smart curly quotes with standard ASCII quotes.');
  }

  // Stage 4: String-aware pass to remove // comments, /* */ comments, and trailing commas `,}` / `,]`
  const stripCommentsAndTrailingCommas = (input: string): { out: string; changed: boolean } => {
    let out = '';
    let changed = false;
    let inString = false;
    let escaped = false;
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (inString) {
        out += ch;
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        out += ch;
        continue;
      }

      // Single-line comment // ...
      if (ch === '/' && input[i + 1] === '/') {
        changed = true;
        i += 2;
        while (i < input.length && input[i] !== '\n') i++;
        if (i < input.length && input[i] === '\n') out += '\n';
        continue;
      }

      // Block comment /* ... */
      if (ch === '/' && input[i + 1] === '*') {
        changed = true;
        i += 2;
        while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i++;
        i++; // skip `/`
        continue;
      }

      // Trailing comma before closing `}` or `]`
      if (ch === ',') {
        let j = i + 1;
        while (j < input.length && /\s/.test(input[j])) j++;
        if (input[j] === '}' || input[j] === ']') {
          changed = true;
          continue; // skip trailing comma
        }
      }

      out += ch;
    }
    return { out, changed };
  };

  const pass1 = stripCommentsAndTrailingCommas(text);
  text = pass1.out;
  if (pass1.changed) {
    repairs.push('Removed invalid trailing commas or comments.');
  }

  // Try parsing after syntax cleanup (without needing bracket balancing yet)
  try {
    const cleaned = JSON.parse(text);
    if (cleaned && typeof cleaned === 'object' && !Array.isArray(cleaned)) {
      return {
        ok: true,
        parsed: cleaned as Record<string, unknown>,
        repairedSyntax: true,
        wasTruncated: false,
        repairs,
      };
    }
  } catch {
    // Proceed to truncated JSON auto-balancing
  }

  // Stage 5: Auto-balance truncated JSON near the end
  // Track open stack (`{` / `[`), string state, and last complete token boundary so truncated values/keys are cleanly closed
  const balanceTruncatedJson = (input: string): string => {
    const stack: string[] = [];
    let inString = false;
    let escaped = false;
    let stringStartIdx = -1;

    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
          stringStartIdx = -1;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
        stringStartIdx = i;
      } else if (ch === '{') {
        stack.push('}');
      } else if (ch === '[') {
        stack.push(']');
      } else if ((ch === '}' || ch === ']') && stack.length > 0) {
        if (stack[stack.length - 1] === ch) {
          stack.pop();
        }
      }
    }

    let repaired = input;
    // Remove dangling trailing backslash inside an unterminated string before closing quotes
    if (inString) {
      if (escaped && repaired.endsWith('\\')) {
        repaired = repaired.slice(0, -1);
      }
      // Check whether this unterminated string was an object key or value
      const beforeStr = repaired.slice(0, stringStartIdx).trimEnd();
      const topCloser = stack[stack.length - 1];
      if (topCloser === '}' && (beforeStr.endsWith('{') || beforeStr.endsWith(','))) {
        // Truncated right inside an incomplete key (`{ "foo`) -> drop the incomplete key
        repaired = beforeStr;
      } else {
        repaired += '"';
      }
    }

    // Repeatedly strip incomplete trailing tokens (trailing commas, colons, orphan object keys without value, partial primitives)
    const cleanupLoopLimit = 12;
    for (let iter = 0; iter < cleanupLoopLimit; iter++) {
      const trimmedTail = repaired.trimEnd();
      if (trimmedTail.endsWith(',')) {
        repaired = trimmedTail.slice(0, -1);
        continue;
      }
      if (trimmedTail.endsWith(':')) {
        // Truncated right after `"key":` -> drop `"key":` and preceding comma
        const colonRemoved = trimmedTail.slice(0, -1).trimEnd();
        const orphanKeyMatch = /"([^"\\]|\\.)*"\s*$/.exec(colonRemoved);
        if (orphanKeyMatch) {
          repaired = colonRemoved.slice(0, orphanKeyMatch.index).trimEnd();
          continue;
        }
        repaired = `${trimmedTail} null`;
        break;
      }
      // Check if an object has an orphan string key right at EOF with no `: value`
      const curTop = (() => {
        const s: string[] = [];
        let inS = false;
        let esc = false;
        for (let k = 0; k < trimmedTail.length; k++) {
          const c = trimmedTail[k];
          if (inS) {
            if (esc) esc = false;
            else if (c === '\\') esc = true;
            else if (c === '"') inS = false;
          } else if (c === '"') inS = true;
          else if (c === '{') s.push('}');
          else if (c === '[') s.push(']');
          else if ((c === '}' || c === ']') && s.length && s[s.length - 1] === c) s.pop();
        }
        return s;
      })();
      if (curTop[curTop.length - 1] === '}') {
        const keyOnly = /(?:^|[,{])\s*("(?:[^"\\]|\\.)*")\s*$/.exec(trimmedTail);
        if (keyOnly && keyOnly[1]) {
          const keyStart = trimmedTail.lastIndexOf(keyOnly[1]);
          repaired = trimmedTail.slice(0, keyStart).trimEnd();
          continue;
        }
      }
      // Partial boolean/null/number signifier at tail like `, "x": tr` or `, tru`
      const partialIdent = /[:,]\s*(t|tr|tru|f|fa|fal|fals|n|nu|nul|-|\d+\.)$/.exec(trimmedTail);
      if (partialIdent) {
        const sepIdx = trimmedTail.lastIndexOf(partialIdent[0]);
        if (trimmedTail[sepIdx] === ':') {
          const beforeColon = trimmedTail.slice(0, sepIdx).trimEnd();
          const keyM = /"(?:[^"\\]|\\.)*"\s*$/.exec(beforeColon);
          if (keyM) {
            repaired = beforeColon.slice(0, keyM.index).trimEnd();
            continue;
          }
        } else {
          repaired = trimmedTail.slice(0, sepIdx).trimEnd();
          continue;
        }
      }
      break;
    }

    // Recompute remaining unclosed bracket stack on cleaned tail
    const finalStack: string[] = [];
    let finalInStr = false;
    let finalEsc = false;
    for (let i = 0; i < repaired.length; i++) {
      const ch = repaired[i];
      if (finalInStr) {
        if (finalEsc) finalEsc = false;
        else if (ch === '\\') finalEsc = true;
        else if (ch === '"') finalInStr = false;
        continue;
      }
      if (ch === '"') finalInStr = true;
      else if (ch === '{') finalStack.push('}');
      else if (ch === '[') finalStack.push(']');
      else if ((ch === '}' || ch === ']') && finalStack.length > 0 && finalStack[finalStack.length - 1] === ch) {
        finalStack.pop();
      }
    }
    if (finalInStr) repaired += '"';
    repaired = repaired.replace(/,\s*$/, '');
    while (finalStack.length > 0) {
      repaired += finalStack.pop();
    }
    return repaired;
  };

  const balanced = balanceTruncatedJson(text);
  try {
    const recovered = JSON.parse(balanced);
    if (recovered && typeof recovered === 'object' && !Array.isArray(recovered)) {
      repairs.push('Auto-balanced missing closing brackets/quotes on truncated JSON.');
      return {
        ok: true,
        parsed: recovered as Record<string, unknown>,
        repairedSyntax: true,
        wasTruncated: true,
        repairs,
      };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
  return { ok: false, error: 'Root JSON value must be an object { ... }.' };
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 10000;
}

export function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function parseHexColorRgb(hex: string): [number, number, number] | null {
  const raw = String(hex || '').trim();
  const rgbMatch = raw.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i,
  );
  if (rgbMatch) {
    return [
      clampByte(Number(rgbMatch[1])),
      clampByte(Number(rgbMatch[2])),
      clampByte(Number(rgbMatch[3])),
    ];
  }
  const clean = raw.replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean) || /^[0-9a-f]{8}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

export function shadeHexColor(color: string, factor: number, fallback: string): string {
  const rgb = parseHexColorRgb(color);
  if (!rgb) return fallback;
  if (factor >= 0) {
    // lighten toward white
    return `#${rgb
      .map((c) => clampByte(c + (255 - c) * Math.min(1, factor)).toString(16).padStart(2, '0'))
      .join('')}`;
  }
  const f = Math.max(0, 1 + factor);
  return `#${rgb
    .map((c) => clampByte(c * f).toString(16).padStart(2, '0'))
    .join('')}`;
}

export function withAlphaHex(color: string, alpha: number, fallbackRgba: string): string {
  const rgb = parseHexColorRgb(color);
  if (!rgb) return fallbackRgba;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
}

export interface VolumetricThreeStopPalette {
  highlight: string;
  midtone: string;
  shadow: string;
  /** 15% darker shade for pseudo-3D side extrusion */
  extrusionSide: string;
  /** 12% darker shade for pseudo-3D top bevel extrusion */
  extrusionTop: string;
  /** 18% darker shade for pseudo-3D bottom underside extrusion */
  extrusionBottom: string;
  rim: string;
}

export function deriveVolumetricThreeStopPalette(
  baseColor: string,
  fallback = '#64748B',
): VolumetricThreeStopPalette {
  const rgb = parseHexColorRgb(baseColor) || parseHexColorRgb(fallback) || [100, 116, 139];
  const canonicalHex = `#${rgb.map((c) => clampByte(c).toString(16).padStart(2, '0')).join('')}`;
  return {
    highlight: shadeHexColor(canonicalHex, 0.28, fallback),
    midtone: canonicalHex,
    shadow: shadeHexColor(canonicalHex, -0.24, fallback),
    extrusionSide: shadeHexColor(canonicalHex, -0.15, fallback),
    extrusionTop: shadeHexColor(canonicalHex, -0.12, fallback),
    extrusionBottom: shadeHexColor(canonicalHex, -0.18, fallback),
    rim: shadeHexColor(canonicalHex, 0.56, '#FEF3C7'),
  };
}

const SKIN_PRESET_MAP: Record<string, string> = {
  fair: '#F7D7C4',
  wheatish: '#E7B98A',
  medium: '#D69E72',
  tan: '#BA7E4E',
  dark: '#7C4B32',
  porcelain: '#FCE5D8',
  olive: '#D5A978',
  golden: '#E0AC69',
  bronze: '#A86B3E',
  ebony: '#5C3826',
};

function resolveSkinHex(raw?: string, seedVal = 0): string {
  if (!raw || !raw.trim()) {
    const defaults = ['#F5D0B5', '#E7B98A', '#D69E72', '#C58A5E', '#EBD0B3'];
    return defaults[seedVal % defaults.length];
  }
  const key = raw.trim().toLowerCase();
  if (SKIN_PRESET_MAP[key]) return SKIN_PRESET_MAP[key];
  if (/^#[0-9a-f]{3,8}$/i.test(raw.trim())) return raw.trim();
  return raw.trim();
}

function pickSeedPalette(seed: number): { primary: string; accent: string; hair: string } {
  const primaries = ['#1D4ED8', '#7C3AED', '#B91C1C', '#0F766E', '#C2410C', '#0369A1', '#4338CA'];
  const accents = ['#F59E0B', '#38BDF8', '#F43F5E', '#10B981', '#FBBF24', '#A78BFA', '#EAB308'];
  const hairs = ['#1E1B18', '#3B2314', '#5C3A21', '#0F172A', '#64748B', '#7C2D12'];
  return {
    primary: primaries[seed % primaries.length],
    accent: accents[(seed >> 2) % accents.length],
    hair: hairs[(seed >> 3) % hairs.length],
  };
}

/**
 * Checks strictly whether a character already owns explicit user vectors or sprite assets.
 * Under the STRICT CUSTOM OVERRIDE RULE, returning true suppresses all parametric synthesis.
 */
export function hasExplicitCustomCharacterVectors(spec: Partial<BlueprintCharacterSpec>): boolean {
  if (Array.isArray(spec.customShapes) && spec.customShapes.length > 0) return true;
  if (
    spec.views &&
    ((Array.isArray(spec.views.front) && spec.views.front.length > 0) ||
      (Array.isArray(spec.views.side) && spec.views.side.length > 0) ||
      (Array.isArray(spec.views.back) && spec.views.back.length > 0))
  ) {
    return true;
  }
  if (spec.spriteUrl || spec.baseSpriteId || spec.libraryPosePackId) return true;
  return false;
}

/**
 * Returns true if the character has parametric DNA attributes (via `appearance` or top-level traits)
 * that warrant dynamic multi-view vector synthesis when custom `views`/`customShapes` are omitted.
 */
export function hasParametricAppearanceDna(spec: Partial<BlueprintCharacterSpec>): boolean {
  if (hasExplicitCustomCharacterVectors(spec)) return false;
  if (spec.style === 'stickman') return false;
  const ap = (spec.appearance || {}) as BlueprintCharacterAppearance;
  const hasRichDnaFields = Boolean(
    ap.build ||
      ap.outfitStyle ||
      ap.primaryColor ||
      ap.auraColor ||
      spec.build ||
      spec.outfitStyle ||
      spec.primaryColor ||
      spec.auraColor,
  );
  if (hasRichDnaFields) return true;
  if (spec.characterPreset) return false;
  // Exclude legacy auto-injected Acharya Ji (`role: "sage"` without v4.4 DNA keys) so classic Vedic scenes stay intact
  if (
    spec.role === 'sage' &&
    ap.outfitType === 'kurta' &&
    ap.accessory === 'tilak' &&
    !ap.topColor &&
    !ap.hairColor
  ) {
    return false;
  }
  // For characters with `appearance` (and no legacy fixed characterPreset), always synthesize unique multi-view geometry
  if (spec.appearance && Object.keys(spec.appearance).length > 0) {
    return true;
  }
  // If characterPreset is omitted and top-level DNA styling traits are given, synthesize cleanly too
  if (
    Boolean(
      spec.skinTone ||
        spec.hairStyle ||
        spec.hairColor ||
        spec.beardStyle ||
        spec.headgear ||
        spec.outfitType ||
        spec.topColor ||
        spec.bodyBuild,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Synthesizes rich, non-template multi-view (`front`, `side`, `back`) anatomical character vector shapes
 * driven directly by `appearance` DNA (`build`, `skinTone`, `hairStyle`, `hairColor`, `beardStyle`,
 * `headgear`, `outfitStyle`, `primaryColor`, `accentColor`, `auraColor`).
 *
 * STRICT OVERRIDE: Returns `undefined` immediately if the character already defines `views` or `customShapes`.
 */
export function synthesizeParametricCharacterViews(
  spec: Partial<BlueprintCharacterSpec>,
): BlueprintMultiViewShapes | undefined {
  if (hasExplicitCustomCharacterVectors(spec)) {
    return undefined;
  }
  const ap: BlueprintCharacterAppearance = {
    ...(spec.appearance || {}),
    ...(spec.build ? { build: spec.build } : {}),
    ...(spec.bodyBuild ? { bodyBuild: spec.bodyBuild } : {}),
    ...(spec.skinTone ? { skinTone: spec.skinTone } : {}),
    ...(spec.hairStyle ? { hairStyle: spec.hairStyle } : {}),
    ...(spec.hairColor ? { hairColor: spec.hairColor } : {}),
    ...(spec.beardStyle ? { beardStyle: spec.beardStyle } : {}),
    ...(spec.headgear ? { headgear: spec.headgear } : {}),
    ...(spec.outfitStyle ? { outfitStyle: spec.outfitStyle } : {}),
    ...(spec.outfitType ? { outfitType: spec.outfitType } : {}),
    ...(spec.primaryColor ? { primaryColor: spec.primaryColor } : {}),
    ...(spec.topColor || spec.outfitColor ? { topColor: spec.topColor || spec.outfitColor } : {}),
    ...(spec.bottomColor ? { bottomColor: spec.bottomColor } : {}),
    ...(spec.accentColor ? { accentColor: spec.accentColor } : {}),
    ...(spec.auraColor ? { auraColor: spec.auraColor } : {}),
  };

  const identitySeed = hashSeed(
    `${spec.characterId || spec.id || spec.name || 'hero'}_${ap.build || ap.bodyBuild || ''}_${ap.outfitStyle || ap.outfitType || ''}_${ap.hairStyle || ''}_${ap.headgear || ''}`,
  );
  const seedPal = pickSeedPalette(identitySeed);

  const rawBuild = String(ap.build || ap.bodyBuild || (ap.ageGroup === 'child' ? 'child' : 'average'))
    .trim()
    .toLowerCase();
  const buildMode: 'muscular' | 'slender' | 'heavy' | 'child' | 'average' =
    rawBuild === 'muscular' || rawBuild === 'athletic'
      ? 'muscular'
      : rawBuild === 'slender' || rawBuild === 'slim'
        ? 'slender'
        : rawBuild === 'heavy'
          ? 'heavy'
          : rawBuild === 'child' || ap.ageGroup === 'child'
            ? 'child'
            : 'average';

  // Anatomical proportion parameterization
  const shoulderHalf =
    buildMode === 'muscular'
      ? 26
      : buildMode === 'heavy'
        ? 25
        : buildMode === 'slender'
          ? 16
          : buildMode === 'child'
            ? 14
            : 20;
  const waistHalf =
    buildMode === 'muscular'
      ? 14
      : buildMode === 'heavy'
        ? 23
        : buildMode === 'slender'
          ? 11.5
          : buildMode === 'child'
            ? 12
            : 15;
  const armWidth =
    buildMode === 'muscular' ? 10 : buildMode === 'heavy' ? 9.5 : buildMode === 'slender' ? 6.5 : buildMode === 'child' ? 6 : 8;
  const legWidth =
    buildMode === 'muscular' ? 11.5 : buildMode === 'heavy' ? 12 : buildMode === 'slender' ? 8 : buildMode === 'child' ? 7.5 : 9.5;
  const headScale = buildMode === 'child' ? 1.06 : buildMode === 'muscular' ? 0.96 : 1.0;
  const jawTaper = buildMode === 'muscular' ? 11.5 : buildMode === 'heavy' ? 14 : buildMode === 'slender' ? 8.5 : 10;

  const skinHex = resolveSkinHex(ap.skinTone, identitySeed);
  const skinLight = shadeHexColor(skinHex, 0.22, '#FDE8D7');
  const skinDark = shadeHexColor(skinHex, -0.22, '#B77952');

  const primaryHex = ap.primaryColor || ap.topColor || spec.outfitColor || seedPal.primary;
  const primaryLight = shadeHexColor(primaryHex, 0.25, '#93C5FD');
  const primaryDark = shadeHexColor(primaryHex, -0.34, '#0F172A');

  const accentHex = ap.accentColor || seedPal.accent;
  const accentLight = shadeHexColor(accentHex, 0.35, '#FEF08A');
  const accentDark = shadeHexColor(accentHex, -0.28, '#92400E');

  const bottomHex = ap.bottomColor || shadeHexColor(primaryHex, -0.45, '#1E293B');
  const hairHex = ap.hairColor || seedPal.hair;
  const hairHighlight = shadeHexColor(hairHex, 0.26, '#475569');
  const eyeHex = ap.eyeColor || '#1E293B';
  const auraHex = ap.auraColor;

  const outfitNorm = String(ap.outfitStyle || ap.outfitType || 'tunic').trim().toLowerCase();
  const isArmor = /(armor|knight|warrior|paladin|kshatriya|cyber|mecha|plate)/i.test(outfitNorm);
  const isDraped = /(drap|saree|sari|dhoti|robe|monk|sage|kurta|uttariya|royal|silk|toga|cloak)/i.test(outfitNorm);
  const isSuit = /(suit|blazer|formal|coat|tux|jacket)/i.test(outfitNorm);
  const hairStyle = String(ap.hairStyle || (ap.gender === 'female' ? 'long' : 'short')).trim().toLowerCase();
  const beardStyle = String(ap.beardStyle || 'none').trim().toLowerCase();
  const headgear = String(ap.headgear || 'none').trim().toLowerCase();

  const outline = '#0F172A';

  const makeAuraShapes = (): BlueprintCustomShape[] => {
    if (!auraHex) return [];
    const auraMid = withAlphaHex(auraHex, 0.34, 'rgba(245, 158, 11, 0.34)');
    const auraEdge = withAlphaHex(auraHex, 0, 'rgba(245, 158, 11, 0)');
    return [
      {
        kind: 'circle',
        partRole: 'aura',
        x: 0,
        y: -12,
        r: 72,
        fillGradient: {
          type: 'radial',
          cx: 0.5,
          cy: 0.5,
          r: 0.5,
          stops: [
            { offset: 0, color: auraMid },
            { offset: 0.65, color: withAlphaHex(auraHex, 0.14, 'rgba(245, 158, 11, 0.14)') },
            { offset: 1, color: auraEdge },
          ],
        },
        stroke: 'none',
        zIndex: -40,
        motion: { type: 'pulse', amp: 0.05, speed: 1.8 },
      },
    ];
  };

  const buildTorsoAndLower = (view: 'front' | 'side' | 'back'): BlueprintCustomShape[] => {
    const shapes: BlueprintCustomShape[] = [];
    const torsoGrad: BlueprintShapeGradient = {
      type: 'linear',
      angleDeg: 145,
      stops: [
        { offset: 0, color: primaryLight },
        { offset: 0.48, color: primaryHex },
        { offset: 1, color: primaryDark },
      ],
    };
    const metallicTrimGrad: BlueprintShapeGradient = {
      type: 'linear',
      angleDeg: 135,
      stops: [
        { offset: 0, color: accentLight },
        { offset: 0.5, color: accentHex },
        { offset: 1, color: accentDark },
      ],
    };

    const sW = view === 'side' ? shoulderHalf * 0.64 : shoulderHalf;
    const wW = view === 'side' ? waistHalf * 0.72 : waistHalf;

    // Optional royal / flowing cape anchored along rounded shoulder line behind torso
    if (isDraped || isArmor || view === 'back') {
      shapes.push({
        kind: 'path',
        partRole: 'cape',
        d:
          view === 'side'
            ? `M -4 -29 Q -25 6 -30 56 Q -18 61 -8 58 Q -2 12 2 -28 Z`
            : `M ${-sW * 0.84} -29 Q ${-sW - 6} 18 ${-wW - 12} 60 Q 0 66 ${wW + 12} 60 Q ${sW + 6} 18 ${sW * 0.84} -29 Z`,
        fillGradient: {
          type: 'linear',
          angleDeg: 180,
          stops: [
            { offset: 0, color: accentDark },
            { offset: 1, color: primaryDark },
          ],
        },
        stroke: outline,
        strokeWidth: 1.4,
        zIndex: view === 'back' ? 16 : -14,
      });
    }

    // Legs (`left_leg` / `right_leg`) — tucked cleanly behind belt/pelvis with knee highlight + boots
    const legTopY = 21;
    const footY = 93;
    const legSpread = view === 'side' ? 3 : Math.max(7, wW * 0.44);
    const drawLeg = (role: 'left_leg' | 'right_leg', lx: number, z: number) => {
      const hipW = legWidth * 0.56;
      const ankleW = legWidth * 0.42;
      shapes.push({
        kind: 'polygon',
        partRole: role,
        pivotX: lx,
        pivotY: legTopY,
        points: [
          [lx - hipW, legTopY],
          [lx + hipW, legTopY],
          [lx + ankleW, footY - 8],
          [lx - ankleW, footY - 8],
        ],
        fill: bottomHex,
        stroke: outline,
        strokeWidth: 1.5,
        zIndex: z,
      });
      shapes.push({
        kind: 'ellipse',
        partRole: role,
        pivotX: lx,
        pivotY: legTopY,
        x: lx,
        y: 56,
        w: legWidth * 0.72,
        h: 7,
        fill: shadeHexColor(bottomHex, 0.14, bottomHex),
        opacity: 0.45,
        zIndex: z + 0.2,
      });
      // Boot / greave / shoe cuff
      shapes.push({
        kind: 'rounded_rect',
        partRole: role,
        pivotX: lx,
        pivotY: legTopY,
        x: lx + (view === 'side' ? 2 : 0),
        y: footY - 4,
        w: legWidth * (view === 'side' ? 1.55 : 1.18),
        h: 10,
        r: 4,
        fill: isArmor ? accentDark : shadeHexColor(bottomHex, -0.35, '#0F172A'),
        stroke: outline,
        strokeWidth: 1.4,
        zIndex: z + 0.5,
      });
    };

    if (view === 'side') {
      drawLeg('left_leg', -2, 3);
      drawLeg('right_leg', 2, 7);
    } else {
      drawLeg('left_leg', -legSpread, 5);
      drawLeg('right_leg', legSpread, 5);
    }

    // Sculpted V-taper / heavy / slender Torso & Pelvis
    shapes.push({
      kind: 'path',
      partRole: 'torso',
      d: `M ${-sW} -30 C ${-sW * 0.96} -6 ${-wW} 10 ${-wW} 27 L ${wW} 27 C ${wW} 10 ${sW * 0.96} -6 ${sW} -30 Q 0 -35 ${-sW} -30 Z`,
      fillGradient: torsoGrad,
      stroke: outline,
      strokeWidth: 1.7,
      zIndex: 10,
    });

    // Chest armor plates or silk sash drape
    if (isArmor) {
      shapes.push({
        kind: 'path',
        partRole: 'chest',
        d: `M ${-sW * 0.85} -26 L 0 -16 L ${sW * 0.85} -26 L ${wW * 0.78} -2 L 0 5 L ${-wW * 0.78} -2 Z`,
        fillGradient: metallicTrimGrad,
        stroke: accentDark,
        strokeWidth: 1.4,
        zIndex: 11,
      });
      // Shoulder pauldrons
      if (view !== 'back') {
        shapes.push({
          kind: 'ellipse',
          partRole: 'chest',
          x: -sW * 0.92,
          y: -26,
          w: armWidth * 1.9,
          h: 13,
          fillGradient: metallicTrimGrad,
          stroke: accentDark,
          strokeWidth: 1.3,
          zIndex: 14,
        });
      }
      shapes.push({
        kind: 'ellipse',
        partRole: 'chest',
        x: sW * 0.92,
        y: -26,
        w: armWidth * 1.9,
        h: 13,
        fillGradient: metallicTrimGrad,
        stroke: accentDark,
        strokeWidth: 1.3,
        zIndex: 14,
      });
    } else if (isDraped) {
      // Diagonal silk uttariya / pallu sash across chest
      shapes.push({
        kind: 'path',
        partRole: 'chest',
        d: `M ${-sW * 0.76} -28 Q ${-sW * 0.1} 0 ${wW * 0.92} 22 L ${wW * 0.65} 28 Q ${-sW * 0.28} 6 ${-sW * 0.94} -21 Z`,
        fillGradient: metallicTrimGrad,
        stroke: accentDark,
        strokeWidth: 1.2,
        zIndex: 12,
      });
    } else if (isSuit) {
      // Crisp V-lapel & tie accent
      shapes.push({
        kind: 'polygon',
        partRole: 'chest',
        points: [
          [-7, -30],
          [7, -30],
          [0, -4],
        ],
        fill: '#F8FAFC',
        stroke: outline,
        strokeWidth: 1.1,
        zIndex: 12,
      });
      shapes.push({
        kind: 'polygon',
        partRole: 'chest',
        points: [
          [-2.2, -28],
          [2.2, -28],
          [3, -8],
          [0, -3],
          [-3, -8],
        ],
        fill: accentHex,
        zIndex: 13,
      });
    }

    // Ornate belt / kamarbandh + waist sash
    shapes.push({
      kind: 'rounded_rect',
      partRole: 'pelvis',
      x: 0,
      y: 24,
      w: wW * 2.08,
      h: 7.5,
      r: 3,
      fillGradient: metallicTrimGrad,
      stroke: outline,
      strokeWidth: 1.2,
      zIndex: 13,
    });
    if (isDraped || isArmor) {
      shapes.push({
        kind: 'path',
        partRole: 'pelvis',
        d: `M ${-wW * 0.36} 27 L ${wW * 0.36} 27 L ${wW * 0.24} 50 L 0 56 L ${-wW * 0.24} 50 Z`,
        fill: accentHex,
        stroke: accentDark,
        strokeWidth: 1.2,
        zIndex: 12,
      });
    }

    // Arms (`left_arm`, `right_arm`) — rounded smooth capsule silhouette overlapping shoulder 4–6px + tapered palm/mitten hand
    const shoulderInset = Math.min(6, Math.max(4, sW * 0.24));
    const drawArm = (
      role: 'left_arm' | 'right_arm',
      ax: number,
      dir: -1 | 1,
      z: number,
      opts?: {
        shadeDelta?: number;
        elbowShiftX?: number;
        handShiftX?: number;
        handYOffset?: number;
      },
    ) => {
      const shoulderY = -25;
      const handY = 23 + (opts?.handYOffset ?? 0);
      const wristY = handY - 6;
      const shadeDelta = opts?.shadeDelta ?? 0;
      const baseFill = isArmor || isSuit ? primaryHex : skinHex;
      const armFill = shadeDelta !== 0 ? shadeHexColor(baseFill, shadeDelta, '#0F172A') : baseFill;
      const handFill = shadeDelta !== 0 ? shadeHexColor(skinHex, shadeDelta, '#0F172A') : skinHex;
      const upperR = Math.max(3.6, armWidth * 0.5);
      const wristR = Math.max(2.9, armWidth * 0.36);
      const elbowShiftX = opts?.elbowShiftX ?? dir * 3.5;
      const handShiftX = opts?.handShiftX ?? dir * 2.5;
      const elbowCenterX = ax + elbowShiftX;
      const wristCenterX = ax + handShiftX;
      const midY = (shoulderY + wristY) * 0.5;
      const shoulderCapTopY = shoulderY - upperR * 1.02;

      shapes.push({
        kind: 'path',
        partRole: role,
        pivotX: ax,
        pivotY: shoulderY,
        d: `M ${(ax - upperR).toFixed(2)} ${(shoulderY + 1).toFixed(2)} C ${(ax - upperR).toFixed(2)} ${shoulderCapTopY.toFixed(2)} ${(ax + upperR).toFixed(2)} ${shoulderCapTopY.toFixed(2)} ${(ax + upperR).toFixed(2)} ${(shoulderY + 1).toFixed(2)} Q ${(elbowCenterX + upperR * 0.92).toFixed(2)} ${midY.toFixed(2)} ${(wristCenterX + wristR).toFixed(2)} ${wristY.toFixed(2)} C ${(wristCenterX + wristR).toFixed(2)} ${(wristY + wristR * 1.15).toFixed(2)} ${(wristCenterX - wristR).toFixed(2)} ${(wristY + wristR * 1.15).toFixed(2)} ${(wristCenterX - wristR).toFixed(2)} ${wristY.toFixed(2)} Q ${(elbowCenterX - upperR * 0.92).toFixed(2)} ${midY.toFixed(2)} ${(ax - upperR).toFixed(2)} ${(shoulderY + 1).toFixed(2)} Z`,
        fill: armFill,
        stroke: outline,
        strokeWidth: 1.35,
        lineCap: 'round',
        lineJoin: 'round',
        zIndex: z,
      });

      // Soft tapered palm + thumb mitten silhouette (clean stroke <= 1.3px, zero boxy cuff flaps)
      const palmX = wristCenterX + dir * 0.6;
      const palmTopY = wristY - 0.5;
      const palmBotY = handY + 5.2;
      const palmOuterR = armWidth * 0.52;
      const palmInnerR = armWidth * 0.44;
      const innerX = palmX - dir * palmInnerR;
      const thumbCtrlX = palmX + dir * (palmOuterR + 1.8);
      const thumbTipX = palmX + dir * (palmOuterR + 1.2);
      const outerBotCtrlX = palmX + dir * (palmOuterR * 0.65);
      const innerBotCtrlX = palmX - dir * (palmOuterR * 0.72);
      shapes.push({
        kind: 'path',
        partRole: role,
        pivotX: ax,
        pivotY: shoulderY,
        d: `M ${innerX.toFixed(2)} ${palmTopY.toFixed(2)} Q ${thumbCtrlX.toFixed(2)} ${(palmTopY + 1.2).toFixed(2)} ${thumbTipX.toFixed(2)} ${(palmTopY + 4.4).toFixed(2)} Q ${outerBotCtrlX.toFixed(2)} ${palmBotY.toFixed(2)} ${palmX.toFixed(2)} ${(palmBotY + 0.8).toFixed(2)} Q ${innerBotCtrlX.toFixed(2)} ${palmBotY.toFixed(2)} ${innerX.toFixed(2)} ${(palmTopY + 3.2).toFixed(2)} Z`,
        fill: handFill,
        stroke: outline,
        strokeWidth: 1.2,
        lineCap: 'round',
        lineJoin: 'round',
        zIndex: z + 0.3,
      });
    };

    if (view === 'side') {
      // Side profile: far arm behind torso (zIndex 4 < torso 10), 14% darker, extended subtly forward;
      // near arm in front of torso (zIndex 16 > torso 10), normal shade & distinct resting angle so arms never stack!
      drawArm('left_arm', sW * 0.22, 1, 4, {
        shadeDelta: -0.14,
        elbowShiftX: 7,
        handShiftX: 12,
        handYOffset: 1,
      });
      drawArm('right_arm', -sW * 0.14, 1, 16, {
        shadeDelta: 0,
        elbowShiftX: -2,
        handShiftX: 2.5,
        handYOffset: 0,
      });
    } else {
      drawArm('left_arm', -(sW - shoulderInset), -1, 14);
      drawArm('right_arm', sW - shoulderInset, 1, 14);
    }

    // Neck seated cleanly between torso collar and head base with zero seam gap
    shapes.push({
      kind: 'rounded_rect',
      partRole: 'neck',
      x: 0,
      y: -34,
      w: buildMode === 'muscular' ? 14 : 11,
      h: 16,
      r: 4,
      fill: skinDark,
      stroke: outline,
      strokeWidth: 1.2,
      zIndex: 13,
    });

    return shapes;
  };

  const buildHeadHairBeardCrown = (view: 'front' | 'side' | 'back'): BlueprintCustomShape[] => {
    const shapes: BlueprintCustomShape[] = [];
    const hCenterY = -56;
    const rx = 17 * headScale;
    const ry = 20 * headScale;

    // Head contour: sculpted jawline in front, lateral profile with nose bridge in side, rounded cranium in back
    if (view === 'front') {
      shapes.push({
        kind: 'path',
        partRole: 'head',
        pivotX: 0,
        pivotY: -36,
        d: `M ${-rx} ${hCenterY - ry * 0.2} C ${-rx} ${hCenterY - ry * 1.08} ${rx} ${hCenterY - ry * 1.08} ${rx} ${hCenterY - ry * 0.2} L ${rx * 0.88} ${hCenterY + ry * 0.36} Q ${jawTaper * 0.72} ${hCenterY + ry * 0.88} 0 ${hCenterY + ry * 0.98} Q ${-jawTaper * 0.72} ${hCenterY + ry * 0.88} ${-rx * 0.88} ${hCenterY + ry * 0.36} Z`,
        fillGradient: {
          type: 'radial',
          cx: 0.42,
          cy: 0.36,
          r: 0.68,
          stops: [
            { offset: 0, color: skinLight },
            { offset: 0.65, color: skinHex },
            { offset: 1, color: skinDark },
          ],
        },
        stroke: outline,
        strokeWidth: 1.6,
        zIndex: 20,
      });
      // Subtle ears
      for (const ex of [-rx - 1.5, rx + 1.5]) {
        shapes.push({
          kind: 'ellipse',
          partRole: 'head',
          pivotX: 0,
          pivotY: -36,
          x: ex,
          y: hCenterY + 1,
          w: 5.5,
          h: 9,
          fill: skinDark,
          stroke: outline,
          strokeWidth: 1.1,
          zIndex: 18,
        });
      }
      // Subtle nose bridge shadow
      shapes.push({
        kind: 'path',
        partRole: 'head',
        pivotX: 0,
        pivotY: -36,
        d: `M 0 ${hCenterY - 2} L 1.6 ${hCenterY + 5.5} L -1 ${hCenterY + 6.5}`,
        stroke: skinDark,
        strokeWidth: 1.4,
        zIndex: 22,
      });
    } else if (view === 'side') {
      // True side profile with brow ridge, projecting nose bridge, lips contour & firm chin
      shapes.push({
        kind: 'path',
        partRole: 'head',
        pivotX: 0,
        pivotY: -36,
        d: `M ${-rx * 0.86} ${hCenterY - ry * 0.1} C ${-rx * 0.88} ${hCenterY - ry * 1.06} ${rx * 0.72} ${hCenterY - ry * 1.05} ${rx * 0.78} ${hCenterY - ry * 0.22} L ${rx * 1.18} ${hCenterY + 4} L ${rx * 0.84} ${hCenterY + 7} L ${rx * 0.88} ${hCenterY + 11.5} L ${rx * 0.76} ${hCenterY + ry * 0.82} Q ${rx * 0.1} ${hCenterY + ry * 0.96} ${-rx * 0.56} ${hCenterY + ry * 0.62} Z`,
        fillGradient: {
          type: 'radial',
          cx: 0.48,
          cy: 0.38,
          r: 0.65,
          stops: [
            { offset: 0, color: skinLight },
            { offset: 0.7, color: skinHex },
            { offset: 1, color: skinDark },
          ],
        },
        stroke: outline,
        strokeWidth: 1.6,
        zIndex: 20,
      });
      // Visible near-side ear
      shapes.push({
        kind: 'ellipse',
        partRole: 'head',
        pivotX: 0,
        pivotY: -36,
        x: -rx * 0.42,
        y: hCenterY + 2,
        w: 6,
        h: 9.5,
        fill: skinDark,
        stroke: outline,
        strokeWidth: 1.2,
        zIndex: 21,
      });
    } else {
      // Back view: clean rounded cranium base with zero facial parts
      shapes.push({
        kind: 'ellipse',
        partRole: 'head',
        pivotX: 0,
        pivotY: -36,
        x: 0,
        y: hCenterY,
        w: rx * 1.92,
        h: ry * 1.88,
        fill: skinDark,
        stroke: outline,
        strokeWidth: 1.5,
        zIndex: 20,
      });
    }

    // Expressive eyes, brows, mouth, and beard ONLY in `front` and `side` views (never in `back`)
    if (view !== 'back') {
      const eyePositions = view === 'side' ? [rx * 0.42] : [-rx * 0.36, rx * 0.36];
      eyePositions.forEach((ex) => {
        // Eyebrow
        shapes.push({
          kind: 'path',
          partRole: 'eyebrows',
          pivotX: 0,
          pivotY: -36,
          d: `M ${ex - 4.2} ${hCenterY - 8.5} Q ${ex} ${hCenterY - 11} ${ex + 4.2} ${hCenterY - 8.2}`,
          stroke: hairHex,
          strokeWidth: 2.1,
          zIndex: 24,
        });
        // Sclera
        shapes.push({
          kind: 'ellipse',
          partRole: 'eyes',
          pivotX: 0,
          pivotY: -36,
          x: ex,
          y: hCenterY - 3.6,
          w: view === 'side' ? 5.6 : 7.2,
          h: 5.0,
          fill: '#FFFFFF',
          stroke: outline,
          strokeWidth: 1.0,
          zIndex: 23,
        });
        // Iris
        shapes.push({
          kind: 'circle',
          partRole: 'eyes',
          pivotX: 0,
          pivotY: -36,
          x: ex + (view === 'side' ? 0.9 : 0),
          y: hCenterY - 3.6,
          r: 2.0,
          fill: eyeHex,
          zIndex: 24,
        });
        // Catchlight highlight
        shapes.push({
          kind: 'circle',
          partRole: 'eyes',
          pivotX: 0,
          pivotY: -36,
          x: ex + (view === 'side' ? 1.5 : 0.7),
          y: hCenterY - 4.4,
          r: 0.85,
          fill: '#FFFFFF',
          zIndex: 25,
        });
      });

      // Mouth
      shapes.push({
        kind: 'path',
        partRole: 'mouth',
        pivotX: 0,
        pivotY: -36,
        d:
          view === 'side'
            ? `M ${rx * 0.32} ${hCenterY + 11.2} Q ${rx * 0.62} ${hCenterY + 12.2} ${rx * 0.82} ${hCenterY + 11.2}`
            : `M -4.8 ${hCenterY + 11.2} Q 0 ${hCenterY + 13.6} 4.8 ${hCenterY + 11.2}`,
        stroke: '#7C2D12',
        strokeWidth: 1.8,
        zIndex: 24,
      });

      // Optional Beard Style
      if (beardStyle !== 'none') {
        const isFull = beardStyle.includes('full') || beardStyle.includes('sage') || beardStyle.includes('royal');
        const isGoatee = beardStyle.includes('goatee');
        const isTrimmed = beardStyle.includes('trimmed') || beardStyle.includes('stubble');
        if (isFull) {
          shapes.push({
            kind: 'path',
            partRole: 'hair',
            pivotX: 0,
            pivotY: -36,
            d:
              view === 'side'
                ? `M ${-rx * 0.25} ${hCenterY + 4} L ${rx * 0.92} ${hCenterY + 13} Q ${rx * 0.45} ${hCenterY + ry * 1.18} ${-rx * 0.42} ${hCenterY + ry * 0.78} Z`
                : `M ${-rx * 0.86} ${hCenterY + 2} Q ${-rx * 0.92} ${hCenterY + ry * 1.02} 0 ${hCenterY + ry * 1.24} Q ${rx * 0.92} ${hCenterY + ry * 1.02} ${rx * 0.86} ${hCenterY + 2} Q 0 ${hCenterY + 8} ${-rx * 0.86} ${hCenterY + 2} Z`,
            fill: hairHex,
            stroke: outline,
            strokeWidth: 1.2,
            zIndex: 23.5,
          });
        } else if (isGoatee) {
          shapes.push({
            kind: 'path',
            partRole: 'hair',
            pivotX: 0,
            pivotY: -36,
            d: `M -6 ${hCenterY + 12} L 6 ${hCenterY + 12} L 3 ${hCenterY + ry * 1.08} L -3 ${hCenterY + ry * 1.08} Z`,
            fill: hairHex,
            zIndex: 23.5,
          });
        } else if (isTrimmed) {
          shapes.push({
            kind: 'path',
            partRole: 'hair',
            pivotX: 0,
            pivotY: -36,
            d:
              view === 'side'
                ? `M ${-rx * 0.12} ${hCenterY + 6} L ${rx * 0.86} ${hCenterY + 12} Q ${rx * 0.4} ${hCenterY + ry * 0.96} ${-rx * 0.28} ${hCenterY + ry * 0.68} Z`
                : `M ${-rx * 0.8} ${hCenterY + 5} Q ${-rx * 0.7} ${hCenterY + ry * 0.92} 0 ${hCenterY + ry * 1.02} Q ${rx * 0.7} ${hCenterY + ry * 0.92} ${rx * 0.8} ${hCenterY + 5} Q 0 ${hCenterY + 10} ${-rx * 0.8} ${hCenterY + 5} Z`,
            fill: hairHex,
            opacity: beardStyle.includes('stubble') ? 0.34 : 0.78,
            zIndex: 23.2,
          });
        }
        // Mustache across beard/mustache styles
        if (!beardStyle.includes('stubble')) {
          shapes.push({
            kind: 'path',
            partRole: 'hair',
            pivotX: 0,
            pivotY: -36,
            d:
              view === 'side'
                ? `M ${rx * 0.2} ${hCenterY + 9} Q ${rx * 0.65} ${hCenterY + 7.5} ${rx * 0.95} ${hCenterY + 10}`
                : `M -8 ${hCenterY + 9.2} Q -3.5 ${hCenterY + 6.8} 0 ${hCenterY + 8.6} Q 3.5 ${hCenterY + 6.8} 8 ${hCenterY + 9.2}`,
            stroke: hairHex,
            strokeWidth: 2.5,
            zIndex: 24.5,
          });
        }
      }
    }

    // Layered Hair Silhouette (`front`, `side`, `back`)
    if (hairStyle !== 'bald') {
      const hairGrad: BlueprintShapeGradient = {
        type: 'linear',
        angleDeg: 165,
        stops: [
          { offset: 0, color: hairHighlight },
          { offset: 0.55, color: hairHex },
          { offset: 1, color: shadeHexColor(hairHex, -0.35, '#090D16') },
        ],
      };
      if (view === 'back') {
        shapes.push({
          kind: 'path',
          partRole: 'hair',
          pivotX: 0,
          pivotY: -36,
          d:
            hairStyle === 'long' || hairStyle === 'flowing'
              ? `M ${-rx * 1.04} ${hCenterY - ry * 0.1} C ${-rx * 1.12} ${hCenterY - ry * 1.24} ${rx * 1.12} ${hCenterY - ry * 1.24} ${rx * 1.04} ${hCenterY - ry * 0.1} L ${rx * 1.1} ${hCenterY + ry * 1.48} Q 0 ${hCenterY + ry * 1.62} ${-rx * 1.1} ${hCenterY + ry * 1.48} Z`
              : hairStyle === 'medium'
                ? `M ${-rx * 1.06} ${hCenterY} C ${-rx * 1.12} ${hCenterY - ry * 1.22} ${rx * 1.12} ${hCenterY - ry * 1.22} ${rx * 1.06} ${hCenterY} L ${rx * 1.02} ${hCenterY + ry * 1.06} Q 0 ${hCenterY + ry * 1.18} ${-rx * 1.02} ${hCenterY + ry * 1.06} Z`
                : `M ${-rx * 1.04} ${hCenterY + 5} C ${-rx * 1.08} ${hCenterY - ry * 1.22} ${rx * 1.08} ${hCenterY - ry * 1.22} ${rx * 1.04} ${hCenterY + 5} Q 0 ${hCenterY + ry * 0.84} ${-rx * 1.04} ${hCenterY + 5} Z`,
          fillGradient: hairGrad,
          stroke: outline,
          strokeWidth: 1.5,
          zIndex: 25,
        });
        if (hairStyle === 'ponytail') {
          shapes.push({
            kind: 'path',
            partRole: 'hair',
            pivotX: 0,
            pivotY: -36,
            d: `M -4 ${hCenterY - ry * 0.35} Q 4 ${hCenterY + 8} 10 ${hCenterY + ry * 1.38} Q 0 ${hCenterY + ry * 1.54} -8 ${hCenterY + ry * 1.26} Q -4 ${hCenterY + 6} -4 ${hCenterY - ry * 0.35} Z`,
            fill: hairHex,
            stroke: outline,
            strokeWidth: 1.3,
            zIndex: 26,
          });
        }
      } else if (view === 'side') {
        shapes.push({
          kind: 'path',
          partRole: 'hair',
          pivotX: 0,
          pivotY: -36,
          d:
            hairStyle === 'spiky'
              ? `M ${-rx * 0.95} ${hCenterY + 4} L ${-rx * 1.15} ${hCenterY - 12} L ${-rx * 0.65} ${hCenterY - ry * 1.28} L ${rx * 0.1} ${hCenterY - ry * 1.32} L ${rx * 0.92} ${hCenterY - ry * 0.84} Q ${rx * 0.12} ${hCenterY - ry * 0.56} ${-rx * 0.45} ${hCenterY - 2} Z`
              : `M ${-rx * 0.98} ${hCenterY + (hairStyle === 'long' || hairStyle === 'flowing' ? ry * 1.25 : hairStyle === 'medium' ? ry * 0.72 : 8)} C ${-rx * 1.12} ${hCenterY - ry * 1.22} ${rx * 0.92} ${hCenterY - ry * 1.24} ${rx * 0.82} ${hCenterY - ry * 0.52} Q ${rx * 0.1} ${hCenterY - ry * 0.58} ${-rx * 0.46} ${hCenterY - 2} Z`,
          fillGradient: hairGrad,
          stroke: outline,
          strokeWidth: 1.5,
          zIndex: 26,
        });
        if (hairStyle === 'ponytail') {
          shapes.push({
            kind: 'path',
            partRole: 'hair',
            pivotX: 0,
            pivotY: -36,
            d: `M ${-rx * 0.78} ${hCenterY - 5} Q ${-rx * 1.48} ${hCenterY + 6} ${-rx * 1.22} ${hCenterY + 26} Q ${-rx * 0.68} ${hCenterY + 14} ${-rx * 0.74} ${hCenterY + 2} Z`,
            fill: hairHex,
            stroke: outline,
            strokeWidth: 1.3,
            zIndex: 17,
          });
        }
      } else {
        // Front view sculpted hair crown + swept locks
        shapes.push({
          kind: 'path',
          partRole: 'hair',
          pivotX: 0,
          pivotY: -36,
          d:
            hairStyle === 'spiky'
              ? `M ${-rx * 0.98} ${hCenterY - 6} L ${-rx * 1.15} ${hCenterY - 20} L ${-rx * 0.55} ${hCenterY - ry * 1.32} L 0 ${hCenterY - ry * 1.44} L ${rx * 0.55} ${hCenterY - ry * 1.32} L ${rx * 1.15} ${hCenterY - 20} L ${rx * 0.98} ${hCenterY - 6} Q 0 ${hCenterY - ry * 0.62} ${-rx * 0.98} ${hCenterY - 6} Z`
              : hairStyle === 'curly'
                ? `M ${-rx * 1.06} ${hCenterY - 2} Q ${-rx * 1.24} ${hCenterY - ry * 0.85} ${-rx * 0.6} ${hCenterY - ry * 1.18} Q 0 ${hCenterY - ry * 1.35} ${rx * 0.6} ${hCenterY - ry * 1.18} Q ${rx * 1.24} ${hCenterY - ry * 0.85} ${rx * 1.06} ${hCenterY - 2} Q 0 ${hCenterY - ry * 0.58} ${-rx * 1.06} ${hCenterY - 2} Z`
                : hairStyle === 'medium'
                  ? `M ${-rx * 1.12} ${hCenterY + 6} C ${-rx * 1.18} ${hCenterY - ry * 1.22} ${rx * 1.18} ${hCenterY - ry * 1.22} ${rx * 1.12} ${hCenterY + 6} Q ${rx * 0.38} ${hCenterY - ry * 0.52} 0 ${hCenterY - ry * 0.44} Q ${-rx * 0.38} ${hCenterY - ry * 0.52} ${-rx * 1.12} ${hCenterY + 6} Z`
                  : `M ${-rx * 1.02} ${hCenterY - 2} C ${-rx * 1.12} ${hCenterY - ry * 1.22} ${rx * 1.12} ${hCenterY - ry * 1.22} ${rx * 1.02} ${hCenterY - 2} Q ${rx * 0.3} ${hCenterY - ry * 0.68} 0 ${hCenterY - ry * 0.52} Q ${-rx * 0.3} ${hCenterY - ry * 0.68} ${-rx * 1.02} ${hCenterY - 2} Z`,
          fillGradient: hairGrad,
          stroke: outline,
          strokeWidth: 1.5,
          zIndex: 26,
        });
        if (hairStyle === 'ponytail') {
          shapes.push({
            kind: 'path',
            partRole: 'hair',
            pivotX: 0,
            pivotY: -36,
            d: `M ${-rx * 0.80} ${hCenterY - 5} Q ${-rx * 1.54} ${hCenterY + 4} ${-rx * 1.28} ${hCenterY + 26} Q ${-rx * 0.78} ${hCenterY + 14} ${-rx * 0.78} ${hCenterY + 2} Z`,
            fill: hairHex,
            stroke: outline,
            strokeWidth: 1.3,
            zIndex: 17,
          });
        }
        if (hairStyle === 'long' || hairStyle === 'flowing' || hairStyle === 'two_braids' || hairStyle === 'pigtails') {
          for (const side of [-1, 1]) {
            shapes.push({
              kind: 'path',
              partRole: 'hair',
              pivotX: 0,
              pivotY: -36,
              d: `M ${side * rx * 0.92} ${hCenterY - 4} Q ${side * rx * 1.18} ${hCenterY + 14} ${side * rx * 0.95} ${hCenterY + ry * 1.38} Q ${side * rx * 0.62} ${hCenterY + 20} ${side * rx * 0.78} ${hCenterY + 2} Z`,
              fill: hairHex,
              stroke: outline,
              strokeWidth: 1.2,
              zIndex: 17,
            });
          }
        }
      }
      if (hairStyle === 'bun' || hairStyle === 'traditional_shikha') {
        shapes.push({
          kind: 'circle',
          partRole: 'hair',
          pivotX: 0,
          pivotY: -36,
          x: view === 'side' ? -rx * 0.54 : 0,
          y: hCenterY - ry * 1.00,
          r: hairStyle === 'bun' ? 7.5 : 5.2,
          fill: hairHex,
          stroke: outline,
          strokeWidth: 1.3,
          zIndex: 17,
        });
      }
    }

    // Layered Headgear (`crown`, `turban`, `helmet`, `hood`, `cap`, `headband`)
    if (headgear !== 'none') {
      const hgGrad: BlueprintShapeGradient = {
        type: 'linear',
        angleDeg: 135,
        stops: [
          { offset: 0, color: accentLight },
          { offset: 0.52, color: accentHex },
          { offset: 1, color: accentDark },
        ],
      };
      if (headgear.includes('crown') || headgear.includes('mukut') || headgear.includes('tiara')) {
        shapes.push({
          kind: 'path',
          partRole: 'headgear',
          pivotX: 0,
          pivotY: -36,
          d: `M ${-rx * 0.86} ${hCenterY - ry * 0.72} L ${-rx * 0.92} ${hCenterY - ry * 1.48} L ${-rx * 0.42} ${hCenterY - ry * 1.18} L 0 ${hCenterY - ry * 1.72} L ${rx * 0.42} ${hCenterY - ry * 1.18} L ${rx * 0.92} ${hCenterY - ry * 1.48} L ${rx * 0.86} ${hCenterY - ry * 0.72} Z`,
          fillGradient: hgGrad,
          stroke: outline,
          strokeWidth: 1.4,
          zIndex: 28,
        });
        // Center jewel on crown
        if (view !== 'back') {
          shapes.push({
            kind: 'circle',
            partRole: 'headgear',
            pivotX: 0,
            pivotY: -36,
            x: view === 'side' ? rx * 0.48 : 0,
            y: hCenterY - ry * 1.05,
            r: 3.1,
            fill: primaryHex,
            stroke: '#FFFFFF',
            strokeWidth: 0.9,
            zIndex: 29,
          });
        }
      } else if (headgear.includes('turban') || headgear.includes('pagdi')) {
        shapes.push({
          kind: 'ellipse',
          partRole: 'headgear',
          pivotX: 0,
          pivotY: -36,
          x: 0,
          y: hCenterY - ry * 0.92,
          w: rx * 2.25,
          h: ry * 1.05,
          fillGradient: hgGrad,
          stroke: outline,
          strokeWidth: 1.5,
          zIndex: 28,
        });
        shapes.push({
          kind: 'path',
          partRole: 'headgear',
          pivotX: 0,
          pivotY: -36,
          d: `M ${-rx * 0.9} ${hCenterY - ry * 0.85} Q 0 ${hCenterY - ry * 1.35} ${rx * 0.9} ${hCenterY - ry * 0.85}`,
          stroke: accentDark,
          strokeWidth: 2.0,
          zIndex: 28.5,
        });
      } else if (headgear.includes('helmet') || headgear.includes('helm')) {
        shapes.push({
          kind: 'path',
          partRole: 'headgear',
          pivotX: 0,
          pivotY: -36,
          d: `M ${-rx * 1.06} ${hCenterY + 2} C ${-rx * 1.12} ${hCenterY - ry * 1.28} ${rx * 1.12} ${hCenterY - ry * 1.28} ${rx * 1.06} ${hCenterY + 2} L ${rx * 0.85} ${hCenterY - ry * 0.25} L ${-rx * 0.85} ${hCenterY - ry * 0.25} Z`,
          fillGradient: hgGrad,
          stroke: outline,
          strokeWidth: 1.6,
          zIndex: 28,
        });
      } else if (headgear.includes('headband')) {
        shapes.push({
          kind: 'rounded_rect',
          partRole: 'headgear',
          pivotX: 0,
          pivotY: -36,
          x: 0,
          y: hCenterY - ry * 0.62,
          w: rx * 1.98,
          h: 5.5,
          r: 2.5,
          fill: accentHex,
          stroke: outline,
          strokeWidth: 1.2,
          zIndex: 28,
        });
      } else {
        // Default cap / hood silhouette
        shapes.push({
          kind: 'ellipse',
          partRole: 'headgear',
          pivotX: 0,
          pivotY: -36,
          x: 0,
          y: hCenterY - ry * 0.88,
          w: rx * 2.05,
          h: ry * 0.85,
          fill: primaryHex,
          stroke: outline,
          strokeWidth: 1.4,
          zIndex: 28,
        });
      }
    }

    return shapes;
  };

  const aura = makeAuraShapes();
  return {
    front: [...aura, ...buildTorsoAndLower('front'), ...buildHeadHairBeardCrown('front')],
    side: [...aura, ...buildTorsoAndLower('side'), ...buildHeadHairBeardCrown('side')],
    back: [...aura, ...buildTorsoAndLower('back'), ...buildHeadHairBeardCrown('back')],
  };
}

const PARAMETRIC_PROP_CATEGORY_PATTERN =
  /^(vehicle|chariot|weapon|bow|furniture|throne|instrument|tree)$/i;

/**
 * Checks if a prop belongs to a parametric category (`vehicle`, `chariot`, `weapon`, `bow`,
 * `furniture`, `throne`, `instrument`, `tree`) and does NOT already define explicit custom shapes/views.
 * STRICT CUSTOM OVERRIDE: Never overrides explicit `customShapes` or `views`.
 */
export function synthesizeParametricPropShapes(
  prop: Partial<BlueprintPropSpec>,
): BlueprintCustomShape[] | undefined {
  if (Array.isArray(prop.customShapes) && prop.customShapes.length > 0) return undefined;
  if (
    prop.views &&
    ((Array.isArray(prop.views.front) && prop.views.front.length > 0) ||
      (Array.isArray(prop.views.side) && prop.views.side.length > 0) ||
      (Array.isArray(prop.views.back) && prop.views.back.length > 0))
  ) {
    return undefined;
  }
  const rawType = String(prop.type || '').trim().toLowerCase();
  const theme = String(prop.theme || '').trim().toLowerCase();
  if (!PARAMETRIC_PROP_CATEGORY_PATTERN.test(rawType)) return undefined;

  const baseColor = prop.color || prop.accentColor || '#D97706';
  const baseLight = shadeHexColor(baseColor, 0.34, '#FEF08A');
  const baseDark = shadeHexColor(baseColor, -0.35, '#451A03');
  const secColor = prop.secondaryColor || '#1E293B';
  const outline = '#0F172A';

  const metalGrad: BlueprintShapeGradient = {
    type: 'linear',
    angleDeg: 140,
    stops: [
      { offset: 0, color: baseLight },
      { offset: 0.5, color: baseColor },
      { offset: 1, color: baseDark },
    ],
  };

  let resolvedType = rawType;
  if (resolvedType === 'vehicle' && /(rath|chariot|carriage|wagon)/i.test(theme)) {
    resolvedType = 'chariot';
  } else if (resolvedType === 'chariot' && /(modern_car|car|sedan|suv|cyber|auto)/i.test(theme)) {
    resolvedType = 'vehicle';
  } else if (resolvedType === 'weapon' && /(bow|longbow|dhanush|archery)/i.test(theme)) {
    resolvedType = 'bow';
  } else if (resolvedType === 'bow' && /(sword|katana|spear|trident|mace|axe)/i.test(theme)) {
    resolvedType = 'weapon';
  } else if (resolvedType === 'furniture' && /throne|sinhasan/i.test(theme)) {
    resolvedType = 'throne';
  } else if (resolvedType === 'throne' && /(wooden_seat|stone_altar|bench|chair|table|altar)/i.test(theme)) {
    resolvedType = 'furniture';
  }

  switch (resolvedType) {
    case 'chariot': {
      const isRoyalChariot = /royal_chariot/i.test(theme);
      const wheelSpokes = (cx: number, cy: number, r: number): BlueprintCustomShape[] => {
        const list: BlueprintCustomShape[] = [
          {
            kind: 'circle',
            partRole: cx < 0 ? 'back_wheel' : 'front_wheel',
            pivotX: cx,
            pivotY: cy,
            x: cx,
            y: cy,
            r,
            fill: 'none',
            stroke: baseDark,
            strokeWidth: 4.5,
            zIndex: 8,
          },
          {
            kind: 'circle',
            partRole: cx < 0 ? 'back_wheel' : 'front_wheel',
            pivotX: cx,
            pivotY: cy,
            x: cx,
            y: cy,
            r: r - 3,
            fill: 'none',
            stroke: baseColor,
            strokeWidth: 2.2,
            zIndex: 9,
          },
        ];
        const spokeCount = isRoyalChariot ? 8 : 6;
        for (let k = 0; k < spokeCount; k++) {
          const ang = (k * Math.PI * 2) / spokeCount;
          list.push({
            kind: 'line',
            partRole: 'spoke',
            pivotX: cx,
            pivotY: cy,
            x1: cx,
            y1: cy,
            x2: Number((cx + Math.cos(ang) * (r - 3)).toFixed(2)),
            y2: Number((cy + Math.sin(ang) * (r - 3)).toFixed(2)),
            stroke: baseLight,
            strokeWidth: 2,
            zIndex: 10,
          });
        }
        list.push({
          kind: 'circle',
          partRole: cx < 0 ? 'back_wheel' : 'front_wheel',
          pivotX: cx,
          pivotY: cy,
          x: cx,
          y: cy,
          r: 4,
          fill: baseLight,
          stroke: outline,
          strokeWidth: 1.2,
          zIndex: 11,
        });
        return list;
      };
      const bannerColor = secColor === '#1E293B' ? (isRoyalChariot ? '#7C3AED' : '#DC2626') : secColor;
      const shapes: BlueprintCustomShape[] = [
        // Royal backrest arch behind rider
        {
          kind: 'path',
          partRole: 'backrest',
          d: isRoyalChariot
            ? 'M -46 12 L -48 -42 Q -12 -64 26 -40 L 18 12 Z'
            : 'M -42 12 L -46 -32 Q -18 -50 12 -32 L 10 12 Z',
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.8,
          zIndex: 2,
        },
        // Fluttering chariot banner flag
        {
          kind: 'path',
          partRole: 'flag',
          d: 'M -40 -34 L -40 -68 L -10 -56 L -40 -44 Z',
          fill: bannerColor,
          stroke: baseLight,
          strokeWidth: 1.3,
          surfaceDeform: 'cloth',
          deformAmp: 3,
          zIndex: 3,
        },
        // Scrolled golden chariot deck / chassis
        {
          kind: 'path',
          partRole: 'chassis',
          d: 'M -46 10 L 38 10 Q 52 10 56 -6 L 44 26 L -42 26 Z',
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.8,
          zIndex: 6,
        },
        // Foreground side-panel masking rider lower legs cleanly
        {
          kind: 'path',
          partRole: 'side_panel',
          d: 'M -34 26 L 34 26 Q 42 4 38 -8 Q 6 -4 -30 4 Z',
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.6,
          zIndex: 12,
        },
        ...wheelSpokes(-18, 28, 20),
        ...wheelSpokes(24, 28, 17),
        // Forward wooden draft pole (iska/pole), shoulder yoke bar & leather/gold reins
        {
          kind: 'path',
          partRole: 'harness_pole',
          d: 'M 38 14 L 116 4 L 116 10 L 38 20 Z',
          fill: baseDark,
          stroke: outline,
          strokeWidth: 1.3,
          lineCap: 'round',
          lineJoin: 'round',
          zIndex: 5,
        },
        {
          kind: 'rounded_rect',
          partRole: 'harness_yoke',
          x: 112,
          y: 2,
          w: 8,
          h: 22,
          r: 3,
          fill: baseColor,
          stroke: outline,
          strokeWidth: 1.3,
          zIndex: 7,
        },
        {
          kind: 'path',
          partRole: 'reins',
          d: 'M 14 -14 Q 68 -24 114 -4 M 18 -10 Q 70 -16 112 2',
          fill: 'none',
          stroke: baseLight,
          strokeWidth: 1.6,
          lineCap: 'round',
          lineJoin: 'round',
          zIndex: 13,
        },
      ];
      if (isRoyalChariot) {
        shapes.push({
          kind: 'path',
          partRole: 'decor',
          d: 'M -46 -42 Q -12 -68 24 -42',
          fill: 'none',
          stroke: '#FDE047',
          strokeWidth: 3.2,
          zIndex: 4,
        });
      }
      return shapes;
    }

    case 'vehicle': {
      const isSciFi = /(cyber|sci|future|hover|neon|space)/i.test(theme);
      return [
        {
          kind: 'path',
          partRole: 'chassis',
          d: isSciFi
            ? 'M -52 16 L -46 -2 L -20 -20 L 22 -18 L 52 2 L 50 18 Z'
            : 'M -50 18 L -46 0 L -24 -22 L 18 -22 L 42 -2 L 52 4 L 50 18 Z',
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.8,
          zIndex: 5,
        },
        // Windshield / canopy glass
        {
          kind: 'path',
          partRole: 'side_panel',
          d: 'M -20 -18 L 16 -18 L 34 -3 L -32 -3 Z',
          fillGradient: {
            type: 'linear',
            angleDeg: 135,
            stops: [
              { offset: 0, color: '#BAE6FD' },
              { offset: 0.6, color: '#0284C7' },
              { offset: 1, color: '#0F172A' },
            ],
          },
          stroke: '#E0F2FE',
          strokeWidth: 1.2,
          zIndex: 7,
        },
        // Glowing headlight
        {
          kind: 'ellipse',
          partRole: 'chassis',
          x: 47,
          y: 6,
          w: 7,
          h: 5,
          fill: '#FEF08A',
          zIndex: 8,
        },
        // Front & Rear spinning alloy wheels
        ...([-28, 28] as const).flatMap((wx, wIdx): BlueprintCustomShape[] => [
          {
            kind: 'circle',
            partRole: wIdx === 0 ? 'back_wheel' : 'front_wheel',
            pivotX: wx,
            pivotY: 20,
            x: wx,
            y: 20,
            r: 13,
            fill: '#0F172A',
            stroke: '#475569',
            strokeWidth: 1.5,
            zIndex: 9,
          },
          {
            kind: 'circle',
            partRole: 'spoke',
            pivotX: wx,
            pivotY: 20,
            x: wx,
            y: 20,
            r: 7.5,
            fill: '#CBD5E1',
            zIndex: 10,
          },
          {
            kind: 'line',
            partRole: 'spoke',
            pivotX: wx,
            pivotY: 20,
            x1: wx - 6,
            y1: 20,
            x2: wx + 6,
            y2: 20,
            stroke: '#334155',
            strokeWidth: 1.8,
            zIndex: 11,
          },
          {
            kind: 'line',
            partRole: 'spoke',
            pivotX: wx,
            pivotY: 20,
            x1: wx,
            y1: 14,
            x2: wx,
            y2: 26,
            stroke: '#334155',
            strokeWidth: 1.8,
            zIndex: 11,
          },
        ]),
      ];
    }

    case 'bow': {
      const isWoodenBow = /wooden_longbow|wooden|wood|ash|teak|longbow/i.test(theme);
      const bowMain = isWoodenBow && !prop.color ? '#92400E' : baseColor;
      const bowLight = isWoodenBow && !prop.color ? '#D97706' : baseLight;
      const bowDark = isWoodenBow && !prop.color ? '#451A03' : baseDark;
      const shapes: BlueprintCustomShape[] = [
        // Sculpted golden/wooden recurve limbs
        {
          kind: 'path',
          partRole: 'chassis',
          d: isWoodenBow
            ? 'M -6 -48 C 16 -28 16 28 -6 48'
            : 'M -4 -44 C 24 -30 22 -8 8 -2 L 8 2 C 22 8 24 30 -4 44',
          fill: 'none',
          stroke: bowMain,
          strokeWidth: isWoodenBow ? 4 : 4.8,
          zIndex: 5,
        },
        {
          kind: 'path',
          partRole: 'decor',
          d: isWoodenBow
            ? 'M -6 -48 C 16 -28 16 28 -6 48'
            : 'M -4 -44 C 24 -30 22 -8 8 -2 L 8 2 C 22 8 24 30 -4 44',
          fill: 'none',
          stroke: isWoodenBow ? bowLight : '#FEF08A',
          strokeWidth: 1.5,
          zIndex: 6,
        },
        // Bow handle grip
        {
          kind: 'rounded_rect',
          partRole: 'decor',
          x: isWoodenBow ? 9 : 8,
          y: 0,
          w: 6,
          h: 14,
          r: 2,
          fill: bowDark,
          stroke: outline,
          strokeWidth: 1,
          zIndex: 7,
        },
        // Taut bowstring (detectable by Run 7 nocked-arrow tracker!)
        {
          kind: 'line',
          partRole: 'string',
          x1: isWoodenBow ? -6 : -4,
          y1: isWoodenBow ? -48 : -44,
          x2: isWoodenBow ? -6 : -4,
          y2: isWoodenBow ? 48 : 44,
          stroke: isWoodenBow ? '#E2E8F0' : '#FEF9C3',
          strokeWidth: 1.5,
          zIndex: 4,
        },
      ];
      if (!isWoodenBow) {
        // Celestial bow radiant tip gems
        shapes.push(
          { kind: 'circle', x: -4, y: -44, r: 3.5, fill: '#FDE047', stroke: outline, strokeWidth: 0.9, zIndex: 8 },
          { kind: 'circle', x: -4, y: 44, r: 3.5, fill: '#FDE047', stroke: outline, strokeWidth: 0.9, zIndex: 8 },
        );
      }
      return shapes;
    }

    case 'weapon': {
      const isSpear = /(trident|trishul|spear|staff|halberd|lance)/i.test(theme);
      const isTrident = /(trident|trishul)/i.test(theme);
      const isKatana = /katana|saber|scimitar/i.test(theme);
      if (isTrident) {
        return [
          {
            kind: 'rounded_rect',
            x: 0,
            y: 12,
            w: 4.5,
            h: 72,
            r: 2,
            fill: baseDark,
            stroke: outline,
            strokeWidth: 1.2,
            zIndex: 4,
          },
          {
            kind: 'path',
            d: 'M 0 -52 L -4 -22 L 4 -22 Z M -16 -38 Q -16 -18 0 -18 Q 16 -18 16 -38 L 11 -32 Q 10 -22 0 -22 Q -10 -22 -11 -32 Z',
            fillGradient: metalGrad,
            stroke: outline,
            strokeWidth: 1.3,
            zIndex: 6,
          },
        ];
      }
      if (isSpear) {
        return [
          {
            kind: 'rounded_rect',
            x: 0,
            y: 10,
            w: 4.5,
            h: 82,
            r: 2,
            fill: '#78350F',
            stroke: outline,
            strokeWidth: 1.2,
            zIndex: 4,
          },
          {
            kind: 'path',
            d: 'M 0 -56 L 8 -28 L 0 -22 L -8 -28 Z',
            fillGradient: {
              type: 'linear',
              angleDeg: 90,
              stops: [
                { offset: 0, color: '#F8FAFC' },
                { offset: 0.6, color: '#CBD5E1' },
                { offset: 1, color: '#64748B' },
              ],
            },
            stroke: outline,
            strokeWidth: 1.3,
            zIndex: 6,
          },
          {
            kind: 'path',
            d: 'M 0 -24 L 10 -12 L 4 -4 L -2 -16 Z',
            fill: '#DC2626',
            stroke: outline,
            strokeWidth: 0.9,
            zIndex: 5,
          },
        ];
      }
      if (isKatana) {
        return [
          {
            kind: 'path',
            d: 'M -2 20 Q 4 -12 8 -50 L 3 -54 Q -2 -14 -7 20 Z',
            fillGradient: {
              type: 'linear',
              angleDeg: 90,
              stops: [
                { offset: 0, color: '#F8FAFC' },
                { offset: 0.6, color: '#E2E8F0' },
                { offset: 1, color: '#64748B' },
              ],
            },
            stroke: outline,
            strokeWidth: 1.3,
            zIndex: 6,
          },
          // Circular tsuba guard
          {
            kind: 'ellipse',
            x: -4,
            y: 20,
            w: 16,
            h: 5,
            fillGradient: metalGrad,
            stroke: outline,
            strokeWidth: 1.2,
            zIndex: 7,
          },
          // Wrapped tsuka hilt
          {
            kind: 'rounded_rect',
            x: -5,
            y: 33,
            w: 5.5,
            h: 22,
            r: 2,
            fill: '#1E293B',
            stroke: outline,
            strokeWidth: 1.2,
            zIndex: 5,
          },
        ];
      }
      // Sculpted royal sword / double-edged blade
      return [
        {
          kind: 'path',
          d: 'M 0 -52 L 6 -36 L 5 18 L -5 18 L -6 -36 Z',
          fillGradient: {
            type: 'linear',
            angleDeg: 90,
            stops: [
              { offset: 0, color: '#F8FAFC' },
              { offset: 0.5, color: '#CBD5E1' },
              { offset: 1, color: '#64748B' },
            ],
          },
          stroke: outline,
          strokeWidth: 1.4,
          zIndex: 6,
        },
        {
          kind: 'rounded_rect',
          x: 0,
          y: 18,
          w: 24,
          h: 6,
          r: 2,
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.2,
          zIndex: 7,
        },
        {
          kind: 'rounded_rect',
          x: 0,
          y: 30,
          w: 6,
          h: 18,
          r: 2,
          fill: baseDark,
          stroke: outline,
          strokeWidth: 1.2,
          zIndex: 5,
        },
        {
          kind: 'circle',
          x: 0,
          y: 41,
          r: 5,
          fill: baseColor,
          stroke: outline,
          strokeWidth: 1.2,
          zIndex: 8,
        },
      ];
    }

    case 'throne': {
      const cushionColor = prop.secondaryColor || '#991B1B';
      return [
        // Tiered pedestal plinth
        {
          kind: 'rounded_rect',
          x: 0,
          y: 36,
          w: 88,
          h: 12,
          r: 3,
          fill: baseDark,
          stroke: outline,
          strokeWidth: 1.4,
          zIndex: 1,
        },
        // Ornate carved high backrest
        {
          kind: 'path',
          partRole: 'backrest',
          d: 'M -28 24 L -32 -36 Q 0 -58 32 -36 L 28 24 Z',
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.8,
          zIndex: 2,
        },
        // Royal velvet backrest panel
        {
          kind: 'path',
          partRole: 'backrest',
          d: 'M -20 20 L -22 -28 Q 0 -44 22 -28 L 20 20 Z',
          fill: cushionColor,
          stroke: baseLight,
          strokeWidth: 1.2,
          zIndex: 3,
        },
        // Seat cushion
        {
          kind: 'rounded_rect',
          x: 0,
          y: 22,
          w: 58,
          h: 12,
          r: 4,
          fill: cushionColor,
          stroke: baseLight,
          strokeWidth: 1.3,
          zIndex: 4,
        },
        // Carved golden armrests
        {
          kind: 'rounded_rect',
          x: -29,
          y: 12,
          w: 10,
          h: 22,
          r: 4,
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.3,
          zIndex: 5,
        },
        {
          kind: 'rounded_rect',
          x: 29,
          y: 12,
          w: 10,
          h: 22,
          r: 4,
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.3,
          zIndex: 5,
        },
        // Crown crest on throne top
        {
          kind: 'circle',
          x: 0,
          y: -44,
          r: 7,
          fill: baseLight,
          stroke: baseDark,
          strokeWidth: 1.4,
          zIndex: 6,
        },
      ];
    }

    case 'furniture': {
      const isStoneAltar = /stone_altar|altar|stone|granite|pedestal|vedic_altar/i.test(theme);
      if (isStoneAltar) {
        const stoneBase = prop.color || '#64748B';
        const stoneLight = shadeHexColor(stoneBase, 0.25, '#CBD5E1');
        const stoneDark = shadeHexColor(stoneBase, -0.32, '#334155');
        return [
          {
            kind: 'rounded_rect',
            x: 0,
            y: 34,
            w: 96,
            h: 14,
            r: 3,
            fill: stoneDark,
            stroke: outline,
            strokeWidth: 1.5,
            zIndex: 2,
          },
          {
            kind: 'rounded_rect',
            x: 0,
            y: 14,
            w: 72,
            h: 28,
            r: 3,
            fillGradient: {
              type: 'linear',
              angleDeg: 180,
              stops: [
                { offset: 0, color: stoneLight },
                { offset: 1, color: stoneDark },
              ],
            },
            stroke: outline,
            strokeWidth: 1.5,
            zIndex: 3,
          },
          {
            kind: 'rounded_rect',
            x: 0,
            y: -4,
            w: 84,
            h: 12,
            r: 3,
            fill: stoneLight,
            stroke: outline,
            strokeWidth: 1.5,
            zIndex: 4,
          },
          {
            kind: 'circle',
            x: 0,
            y: 14,
            r: 8,
            fill: prop.accentColor || '#F59E0B',
            stroke: outline,
            strokeWidth: 1.1,
            zIndex: 5,
          },
        ];
      }
      const woodColor = prop.color || prop.accentColor || '#78350F';
      const woodLight = shadeHexColor(woodColor, 0.25, '#B45309');
      const woodDark = shadeHexColor(woodColor, -0.3, '#451A03');
      if (/(wooden_seat|sofa|couch|bench|chair|seat)/i.test(theme)) {
        return [
          {
            kind: 'rounded_rect',
            partRole: 'backrest',
            x: 0,
            y: -6,
            w: 84,
            h: 28,
            r: 8,
            fill: woodColor,
            stroke: outline,
            strokeWidth: 1.6,
            zIndex: 2,
          },
          {
            kind: 'rounded_rect',
            x: 0,
            y: 14,
            w: 88,
            h: 16,
            r: 5,
            fill: woodLight,
            stroke: outline,
            strokeWidth: 1.5,
            zIndex: 3,
          },
          {
            kind: 'rounded_rect',
            x: -36,
            y: 28,
            w: 8,
            h: 14,
            r: 2,
            fill: woodDark,
            zIndex: 1,
          },
          {
            kind: 'rounded_rect',
            x: 36,
            y: 28,
            w: 8,
            h: 14,
            r: 2,
            fill: woodDark,
            zIndex: 1,
          },
        ];
      }
      // Classic crafted table / desk
      return [
        {
          kind: 'rounded_rect',
          x: 0,
          y: -4,
          w: 92,
          h: 11,
          r: 4,
          fillGradient: {
            type: 'linear',
            angleDeg: 180,
            stops: [
              { offset: 0, color: woodLight },
              { offset: 1, color: woodColor },
            ],
          },
          stroke: outline,
          strokeWidth: 1.5,
          zIndex: 5,
        },
        {
          kind: 'rounded_rect',
          x: 0,
          y: 6,
          w: 72,
          h: 9,
          r: 2,
          fill: woodDark,
          stroke: outline,
          strokeWidth: 1.1,
          zIndex: 4,
        },
        {
          kind: 'rounded_rect',
          x: -34,
          y: 20,
          w: 9,
          h: 38,
          r: 2,
          fill: woodDark,
          stroke: outline,
          strokeWidth: 1.2,
          zIndex: 3,
        },
        {
          kind: 'rounded_rect',
          x: 34,
          y: 20,
          w: 9,
          h: 38,
          r: 2,
          fill: woodDark,
          stroke: outline,
          strokeWidth: 1.2,
          zIndex: 3,
        },
      ];
    }

    case 'instrument': {
      const isFlute = /(flute|bansuri|pipe)/i.test(theme);
      const isConch = /(conch|shankh|shankha|shell)/i.test(theme);
      const isDrum = /(war_drum|drum|dhol|tabla|mridangam)/i.test(theme);
      if (isFlute) {
        return [
          {
            kind: 'rounded_rect',
            x: 0,
            y: 0,
            w: 88,
            h: 8,
            r: 4,
            fillGradient: metalGrad,
            stroke: outline,
            strokeWidth: 1.3,
            rotationDeg: -14,
            zIndex: 5,
          },
          ...([-18, -8, 2, 12, 22] as const).map((fx, i): BlueprintCustomShape => ({
            kind: 'circle',
            x: fx,
            y: Math.round(-fx * 0.24),
            r: 1.8,
            fill: '#0F172A',
            zIndex: 6 + i * 0.01,
          })),
        ];
      }
      if (isConch) {
        return [
          {
            kind: 'path',
            d: 'M -28 8 Q -24 -24 6 -22 Q 34 -18 38 4 Q 32 24 6 24 Q -18 22 -28 8 Z',
            fillGradient: {
              type: 'radial',
              cx: 0.45,
              cy: 0.35,
              r: 0.65,
              stops: [
                { offset: 0, color: '#FFFFFF' },
                { offset: 0.65, color: '#FDE68A' },
                { offset: 1, color: '#D97706' },
              ],
            },
            stroke: outline,
            strokeWidth: 1.5,
            zIndex: 4,
          },
          {
            kind: 'path',
            d: 'M -8 -14 Q 6 -4 2 14 M 8 -14 Q 20 -2 16 14',
            fill: 'none',
            stroke: '#B45309',
            strokeWidth: 1.6,
            zIndex: 5,
          },
          {
            kind: 'circle',
            x: -30,
            y: 8,
            r: 5,
            fill: '#FEF08A',
            stroke: outline,
            strokeWidth: 1.2,
            zIndex: 6,
          },
        ];
      }
      if (isDrum) {
        return [
          {
            kind: 'rounded_rect',
            x: 0,
            y: 6,
            w: 56,
            h: 40,
            r: 12,
            fillGradient: metalGrad,
            stroke: outline,
            strokeWidth: 1.6,
            zIndex: 4,
          },
          {
            kind: 'ellipse',
            x: -28,
            y: 6,
            w: 14,
            h: 38,
            fill: '#FEF3C7',
            stroke: outline,
            strokeWidth: 1.4,
            zIndex: 5,
          },
          {
            kind: 'ellipse',
            x: 28,
            y: 6,
            w: 14,
            h: 38,
            fill: '#FEF3C7',
            stroke: outline,
            strokeWidth: 1.4,
            zIndex: 5,
          },
          {
            kind: 'path',
            d: 'M -20 -12 L -8 24 L 6 -12 L 20 24',
            fill: 'none',
            stroke: '#FDE047',
            strokeWidth: 2,
            zIndex: 6,
          },
          {
            kind: 'line',
            x1: -22,
            y1: 24,
            x2: -32,
            y2: 40,
            stroke: '#451A03',
            strokeWidth: 3.5,
            zIndex: 2,
          },
          {
            kind: 'line',
            x1: 22,
            y1: 24,
            x2: 32,
            y2: 40,
            stroke: '#451A03',
            strokeWidth: 3.5,
            zIndex: 2,
          },
        ];
      }
      // Classic Veena / Sitar / Lute silhouette
      return [
        {
          kind: 'circle',
          x: -16,
          y: 16,
          r: 20,
          fillGradient: metalGrad,
          stroke: outline,
          strokeWidth: 1.6,
          zIndex: 4,
        },
        {
          kind: 'circle',
          x: -16,
          y: 16,
          r: 7,
          fill: '#451A03',
          stroke: baseLight,
          strokeWidth: 1.2,
          zIndex: 5,
        },
        {
          kind: 'rounded_rect',
          x: 10,
          y: -12,
          w: 66,
          h: 7,
          r: 3,
          fill: baseDark,
          stroke: outline,
          strokeWidth: 1.3,
          rotationDeg: -42,
          zIndex: 6,
        },
        {
          kind: 'line',
          x1: -22,
          y1: 20,
          x2: 34,
          y2: -34,
          stroke: '#FEF08A',
          strokeWidth: 1.2,
          zIndex: 7,
        },
      ];
    }

    case 'tree': {
      const isPine = /(pine|evergreen|fir|spruce|alpine)/i.test(theme);
      const isSakura = /(sakura|cherry|blossom|pink)/i.test(theme);
      const isBanyan = /(banyan|peepal|sacred|bodhi|kalpa)/i.test(theme);
      const isAshramGrove = /ashram_grove|ashram|grove|hermitage/i.test(theme);
      const leafMain = prop.color || prop.accentColor || (isSakura ? '#F472B6' : isPine ? '#166534' : '#15803D');
      const leafLight = shadeHexColor(leafMain, 0.28, '#86EFAC');
      const leafDark = shadeHexColor(leafMain, -0.32, '#14532D');
      const trunkHex = '#5C3A21';

      if (isPine) {
        return [
          {
            kind: 'rounded_rect',
            x: 0,
            y: 34,
            w: 14,
            h: 28,
            r: 3,
            fill: trunkHex,
            stroke: outline,
            strokeWidth: 1.4,
            zIndex: 2,
          },
          ...([-12, -28, -42] as const).map((ty, idx): BlueprintCustomShape => {
            const halfW = 36 - idx * 7;
            return {
              kind: 'polygon',
              points: [
                [0, ty - 28],
                [halfW, ty + 22],
                [-halfW, ty + 22],
              ],
              fillGradient: {
                type: 'linear',
                angleDeg: 180,
                stops: [
                  { offset: 0, color: leafLight },
                  { offset: 0.65, color: leafMain },
                  { offset: 1, color: leafDark },
                ],
              },
              stroke: outline,
              strokeWidth: 1.4,
              zIndex: 4 + idx,
            };
          }),
        ];
      }

      if (isAshramGrove) {
        return [
          { kind: 'rounded_rect', x: 0, y: 42, w: 86, h: 10, r: 4, fill: '#3F6212', stroke: outline, strokeWidth: 1.2, zIndex: 1 },
          { kind: 'path', d: 'M -24 40 L -26 -8 L -14 -8 L -12 40 Z', fill: trunkHex, stroke: outline, strokeWidth: 1.3, zIndex: 2 },
          { kind: 'path', d: 'M 22 40 L 20 -2 L 32 -2 L 34 40 Z', fill: trunkHex, stroke: outline, strokeWidth: 1.3, zIndex: 2 },
          { kind: 'circle', x: -20, y: -22, r: 24, fill: leafMain, stroke: outline, strokeWidth: 1.4, zIndex: 4 },
          { kind: 'circle', x: 24, y: -14, r: 20, fill: leafDark, stroke: outline, strokeWidth: 1.4, zIndex: 4 },
          { kind: 'circle', x: 2, y: -28, r: 22, fill: leafLight, stroke: outline, strokeWidth: 1.3, zIndex: 5 },
          // Glowing hermitage lantern
          { kind: 'line', x1: -2, y1: -8, x2: -2, y2: 10, stroke: '#92400E', strokeWidth: 1.6, zIndex: 6 },
          { kind: 'circle', x: -2, y: 12, r: 5, fill: '#FDE047', stroke: '#B45309', strokeWidth: 1.2, zIndex: 7 },
        ];
      }

      const canopyShapes: BlueprintCustomShape[] = [
        {
          kind: 'path',
          d: 'M -8 46 Q -6 14 -12 -6 L 12 -6 Q 6 14 8 46 Z',
          fill: trunkHex,
          stroke: outline,
          strokeWidth: 1.5,
          zIndex: 2,
        },
        {
          kind: 'circle',
          x: -22,
          y: -14,
          r: 22,
          fill: leafDark,
          stroke: outline,
          strokeWidth: 1.4,
          zIndex: 4,
        },
        {
          kind: 'circle',
          x: 22,
          y: -14,
          r: 22,
          fill: leafDark,
          stroke: outline,
          strokeWidth: 1.4,
          zIndex: 4,
        },
        {
          kind: 'circle',
          x: 0,
          y: -26,
          r: 28,
          fillGradient: {
            type: 'radial',
            cx: 0.42,
            cy: 0.35,
            r: 0.65,
            stops: [
              { offset: 0, color: leafLight },
              { offset: 0.65, color: leafMain },
              { offset: 1, color: leafDark },
            ],
          },
          stroke: outline,
          strokeWidth: 1.5,
          zIndex: 6,
        },
      ];
      if (isBanyan) {
        canopyShapes.push(
          { kind: 'line', x1: -24, y1: 4, x2: -26, y2: 44, stroke: '#78350F', strokeWidth: 2.2, zIndex: 3 },
          { kind: 'line', x1: 24, y1: 4, x2: 26, y2: 44, stroke: '#78350F', strokeWidth: 2.2, zIndex: 3 },
        );
      }
      return canopyShapes;
    }

    default:
      return undefined;
  }
}

export interface ParametricBackgroundInput {
  skyTop?: string;
  skyBottom?: string;
  horizonColor?: string;
  groundColor?: string;
  sunPosition?: 'left' | 'center' | 'right' | 'top_left' | 'top_right' | { x: number; y: number } | string;
  terrainStyle?: string;
  accentColor?: string;
}

/**
 * Checks whether a shot or assetLibrary background ALREADY provides explicit custom shapes/layers.
 * STRICT CUSTOM OVERRIDE: Never replace or inject synthesized background layers if user vectors exist.
 */
export function hasExplicitCustomBackgroundVectors(bgOrShot: Record<string, unknown>): boolean {
  if (Array.isArray(bgOrShot.backgroundShapes) && bgOrShot.backgroundShapes.length > 0) return true;
  if (Array.isArray(bgOrShot.customShapes) && bgOrShot.customShapes.length > 0) return true;
  if (Array.isArray(bgOrShot.shapes) && bgOrShot.shapes.length > 0) return true;
  if (Array.isArray(bgOrShot.layers) && bgOrShot.layers.length > 0) return true;
  return false;
}

/**
 * Synthesizes a true multi-layer depth-parallax background from atmospheric parameters
 * (`skyTop`, `skyBottom`, `horizonColor`, `groundColor`, `sunPosition`, `terrainStyle`).
 */
export function synthesizeParametricBackground(input: ParametricBackgroundInput): {
  canvasBaseColor: string;
  canvasGradient: BlueprintShapeGradient;
  layers: BlueprintCustomLayerSpec[];
} {
  const skyTop = input.skyTop?.trim() || '#0F172A';
  const skyBottom = input.skyBottom?.trim() || input.horizonColor?.trim() || '#312E81';
  const horizonColor = input.horizonColor?.trim() || shadeHexColor(skyBottom, 0.25, '#F59E0B');
  const groundColor = input.groundColor?.trim() || '#1E293B';
  const groundDark = shadeHexColor(groundColor, -0.35, '#090D16');
  const terrainStyle = String(input.terrainStyle || 'hills').trim().toLowerCase();

  // Resolve sun/moon position in 0..100 stage coordinates
  let sunX = 72;
  let sunY = 24;
  const rawSun = input.sunPosition;
  if (rawSun && typeof rawSun === 'object') {
    const sx = typeof rawSun.x === 'number' && Number.isFinite(rawSun.x) ? rawSun.x : 0.72;
    const sy = typeof rawSun.y === 'number' && Number.isFinite(rawSun.y) ? rawSun.y : 0.24;
    sunX = sx <= 1.2 ? sx * 100 : sx;
    sunY = sy <= 1.2 ? sy * 100 : sy;
  } else if (typeof rawSun === 'string') {
    const sLower = rawSun.trim().toLowerCase();
    if (sLower.includes('left')) sunX = 24;
    else if (sLower.includes('center')) sunX = 50;
    else if (sLower.includes('right')) sunX = 76;
    if (sLower.includes('low') || sLower.includes('horizon')) sunY = 58;
    else if (sLower.includes('high') || sLower.includes('top')) sunY = 18;
  }

  const canvasGradient: BlueprintShapeGradient = {
    type: 'linear',
    angleDeg: 180,
    stops: [
      { offset: 0, color: skyTop },
      { offset: 0.58, color: skyBottom },
      { offset: 0.78, color: horizonColor },
      { offset: 1, color: groundDark },
    ],
  };

  // Far parallax layer (celestial disc + soft atmospheric halo)
  const farShapes: BlueprintCustomShape[] = [
    {
      kind: 'circle',
      x: sunX,
      y: sunY,
      r: 18,
      fillGradient: {
        type: 'radial',
        cx: 0.5,
        cy: 0.5,
        r: 0.5,
        stops: [
          { offset: 0, color: withAlphaHex(horizonColor, 0.55, 'rgba(253, 224, 71, 0.55)') },
          { offset: 1, color: 'rgba(0,0,0,0)' },
        ],
      },
      zIndex: 1,
    },
    {
      kind: 'circle',
      x: sunX,
      y: sunY,
      r: 7,
      fill: shadeHexColor(horizonColor, 0.55, '#FEF9C3'),
      zIndex: 2,
    },
  ];

  // Mid parallax layer (terrain silhouette tuned by terrainStyle)
  const midColorFar = shadeHexColor(groundColor, 0.14, '#334155');
  const midColorNear = shadeHexColor(groundColor, -0.1, '#1E293B');
  const midShapes: BlueprintCustomShape[] = [];
  if (/(mountain|peak|alpine|himalaya)/i.test(terrainStyle)) {
    midShapes.push(
      {
        kind: 'polygon',
        points: [
          [-8, 76],
          [18, 42],
          [46, 76],
          [72, 38],
          [108, 76],
        ],
        fill: midColorFar,
        zIndex: 1,
      },
      {
        kind: 'polygon',
        points: [
          [-6, 78],
          [34, 48],
          [64, 78],
          [88, 52],
          [106, 78],
        ],
        fill: midColorNear,
        zIndex: 2,
      },
    );
  } else if (/(city|urban|skyline|cyber)/i.test(terrainStyle)) {
    const heights = [26, 40, 20, 48, 32, 42, 24, 34];
    heights.forEach((bh, idx) => {
      midShapes.push({
        kind: 'rect',
        x: 6 + idx * 12.5,
        y: 74 - bh * 0.5,
        w: 11,
        h: bh,
        fill: idx % 2 === 0 ? midColorFar : midColorNear,
        zIndex: idx % 2 === 0 ? 1 : 2,
      });
    });
  } else if (/(forest|jungle|woods)/i.test(terrainStyle)) {
    for (let i = 0; i < 7; i++) {
      const tx = 6 + i * 15;
      midShapes.push({
        kind: 'polygon',
        points: [
          [tx, 48 + (i % 2) * 6],
          [tx + 10, 76],
          [tx - 10, 76],
        ],
        fill: i % 2 === 0 ? midColorFar : midColorNear,
        zIndex: i % 2 === 0 ? 1 : 2,
      });
    }
  } else if (/(desert|dune)/i.test(terrainStyle)) {
    midShapes.push({
      kind: 'path',
      d: 'M -8 78 Q 22 54 52 70 Q 82 56 108 76 L 108 82 L -8 82 Z',
      fill: midColorFar,
      zIndex: 1,
    });
  } else {
    // Rolling hills / palace horizon ridge default
    midShapes.push({
      kind: 'path',
      d: 'M -8 76 Q 24 56 54 68 Q 84 58 108 74 L 108 80 L -8 80 Z',
      fill: midColorFar,
      zIndex: 1,
    });
  }

  // Near ground & horizon haze band
  const nearShapes: BlueprintCustomShape[] = [
    {
      kind: 'rect',
      x: 50,
      y: 73,
      w: 112,
      h: 8,
      fillGradient: {
        type: 'linear',
        angleDeg: 180,
        stops: [
          { offset: 0, color: 'rgba(255,255,255,0)' },
          { offset: 0.5, color: withAlphaHex(horizonColor, 0.28, 'rgba(255,255,255,0.22)') },
          { offset: 1, color: 'rgba(255,255,255,0)' },
        ],
      },
      zIndex: 1,
    },
    {
      kind: 'rect',
      x: 50,
      y: 88,
      w: 112,
      h: 28,
      fillGradient: {
        type: 'linear',
        angleDeg: 180,
        stops: [
          { offset: 0, color: groundColor },
          { offset: 1, color: groundDark },
        ],
      },
      zIndex: 2,
    },
  ];

  const layers: BlueprintCustomLayerSpec[] = [
    { id: 'parametric_sky_far', kind: 'shapes', zDepth: -40, parallaxSpeed: 0.15, shapes: farShapes },
    { id: 'parametric_terrain_mid', kind: 'shapes', zDepth: -20, parallaxSpeed: 0.45, shapes: midShapes },
    { id: 'parametric_ground_near', kind: 'shapes', zDepth: -5, parallaxSpeed: 0.9, shapes: nearShapes },
  ];

  return {
    canvasBaseColor: skyTop,
    canvasGradient,
    layers,
  };
}

export function mapDirectorEmotion(rawEmotion: unknown): {
  expression?: BlueprintCharacterExpression;
  facialExpression?: BlueprintFacialExpression;
} {
  const norm = String(rawEmotion ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!norm) return {};
  switch (norm) {
    case 'calm':
    case 'serene':
    case 'peaceful':
      return { expression: 'calm', facialExpression: 'neutral' };
    case 'fierce':
    case 'angry':
    case 'furious':
    case 'intense':
    case 'wrathful':
      return { expression: 'serious', facialExpression: 'angry' };
    case 'determined':
    case 'focused':
    case 'resolute':
    case 'brave':
      return { expression: 'confident', facialExpression: 'focused' };
    case 'sorrow':
    case 'sad':
    case 'grief':
    case 'melancholy':
      return { expression: 'serious', facialExpression: 'sad' };
    case 'joyful':
    case 'happy':
    case 'joy':
    case 'cheerful':
      return { expression: 'happy', facialExpression: 'happy' };
    case 'laughing':
    case 'laugh':
    case 'giggling':
      return { expression: 'happy', facialExpression: 'laughing' };
    case 'shocked':
    case 'surprised':
    case 'astonished':
    case 'amazed':
      return { expression: 'surprised', facialExpression: 'shocked' };
    case 'confident':
    case 'proud':
    case 'assured':
      return { expression: 'confident', facialExpression: 'confident' };
    default:
      return {};
  }
}

export function mapDirectorTransition(rawTransition: unknown): BlueprintTransitionType | undefined {
  const norm = String(rawTransition ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!norm) return undefined;
  if (norm === 'crossfade' || norm === 'fade' || norm === 'dissolve' || norm === 'smooth_fade') {
    return 'smooth_fade';
  }
  if (norm === 'zoom_dissolve' || norm === 'zoom_through' || norm === 'zoom') {
    return 'zoom_through';
  }
  if (norm === 'glitch' || norm === 'glitch_cut') {
    return 'glitch_cut';
  }
  if (norm === 'lightleak' || norm === 'light_leak') {
    return 'light_leak';
  }
  if (norm === 'zoomblur' || norm === 'zoom_blur') {
    return 'zoom_blur';
  }
  if (norm === 'cut') return 'cut';
  const valid: BlueprintTransitionType[] = [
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
  return valid.includes(norm as BlueprintTransitionType) ? (norm as BlueprintTransitionType) : undefined;
}

export function mapDirectorAudioMood(rawMood: unknown): string | undefined {
  const norm = String(rawMood ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!norm) return undefined;
  if (norm === 'epic_war' || norm === 'triumphant' || norm === 'heroic' || norm === 'dramatic') {
    return 'cinematic_rise';
  }
  if (norm === 'serene_flute' || norm === 'flute' || norm === 'meditative' || norm === 'devotional' || norm === 'peaceful') {
    return 'vedic_tanpura';
  }
  if (norm === 'tense_mystery' || norm === 'mystery' || norm === 'suspense') {
    return 'mystery_suspense';
  }
  if (
    norm === 'none' ||
    norm === 'auto_match' ||
    norm === 'vedic_tanpura' ||
    norm === 'tech_cyber' ||
    norm === 'cinematic_rise' ||
    norm === 'corporate_news' ||
    norm === 'mystery_suspense'
  ) {
    return norm;
  }
  return undefined;
}

export function inferDirectorPropCategoryFromThemeOrRef(themeOrRef: unknown): BlueprintPropType {
  const s = String(themeOrRef ?? '').trim().toLowerCase();
  if (/bow|longbow|dhanush/.test(s)) return 'bow';
  if (/sword|katana|spear|trident|trishul|weapon|blade|mace/.test(s)) return 'weapon';
  if (/rath|chariot/.test(s)) return 'chariot';
  if (/car|vehicle|sedan|suv/.test(s)) return 'vehicle';
  if (/throne|sinhasan/.test(s)) return 'throne';
  if (/seat|altar|chair|table|furniture/.test(s)) return 'furniture';
  if (/flute|bansuri|conch|shankh|sitar|veena|drum|instrument/.test(s)) return 'instrument';
  if (/banyan|pine|ashram|grove|tree/.test(s)) return 'tree';
  return 'weapon';
}

export function applyDirectorEmotionToCharacter(
  charSpec: BlueprintCharacterSpec,
  shotEmotion?: string,
): BlueprintCharacterSpec {
  const rawEmo = charSpec.emotion ?? shotEmotion;
  if (!rawEmo) return charSpec;
  const mapped = mapDirectorEmotion(rawEmo);
  if (!mapped.expression && !mapped.facialExpression) return charSpec;
  return {
    ...charSpec,
    ...(charSpec.emotion === undefined ? { emotion: rawEmo } : {}),
    ...(!charSpec.expression && mapped.expression ? { expression: mapped.expression } : {}),
    ...(!charSpec.facialExpression && mapped.facialExpression
      ? { facialExpression: mapped.facialExpression }
      : {}),
  };
}

/**
 * Wires `character.holding` (prop `assetRef` or theme name) cleanly onto `shot.props[]` via
 * `attachTo: { characterId, socket: "rightHandSocket", rotateWithLimb: true }`, and marks
 * `handGesture: "holding_prop"` on the holding character so Bow-to-Hand Lock & Weapon Grip work seamlessly.
 */
export function wireDirectorHoldingPropOnShot(
  shot: BlueprintShotSpec,
  assetLibrary?: BlueprintAssetLibrary,
): BlueprintShotSpec {
  if (!Array.isArray(shot.characters) || shot.characters.length === 0) return shot;
  let propsChanged = false;
  let charsChanged = false;
  const nextProps: BlueprintPropSpec[] = Array.isArray(shot.props) ? shot.props.map((p) => ({ ...p })) : [];

  const nextCharacters = shot.characters.map((ch, cIdx) => {
    const rawHolding = typeof ch.holding === 'string' ? ch.holding.trim() : '';
    if (!rawHolding) return ch;

    const charKey = (ch.characterId || ch.id || ch.assetRef || `char_${cIdx + 1}`).trim();
    const holdNorm = rawHolding.toLowerCase();
    const attachSpec = {
      characterId: charKey,
      socket: 'rightHandSocket' as const,
      rotateWithLimb: true,
    };

    // Match an unattached or already-attached prop in `shot.props[]` by `propId`, `id`, `assetRef`, or `type`
    const existingPropIdx = nextProps.findIndex((p) => {
      const keys = [p.assetRef, p.propId, p.id, p.theme, p.type]
        .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
        .map((v) => v.trim().toLowerCase());
      if (!keys.includes(holdNorm)) return false;
      if (typeof p.attachTo === 'object' && p.attachTo?.characterId) {
        return p.attachTo.characterId.toLowerCase() === charKey.toLowerCase();
      }
      if (typeof p.attachTo === 'string') {
        return p.attachTo.toLowerCase() === charKey.toLowerCase();
      }
      return true;
    });

    if (existingPropIdx >= 0) {
      const existing = nextProps[existingPropIdx];
      if (!existing.attachTo) {
        nextProps[existingPropIdx] = {
          ...existing,
          attachTo: attachSpec,
        };
        propsChanged = true;
      }
    } else {
      // Synthesize a held prop instance from `assetLibrary.props` or theme/ref inference
      let libDef: Partial<BlueprintPropSpec> | undefined;
      if (assetLibrary?.props) {
        for (const [k, v] of Object.entries(assetLibrary.props)) {
          if (k.trim().toLowerCase() === holdNorm) {
            libDef = v;
            break;
          }
        }
      }
      const inferredType = libDef?.type ?? inferDirectorPropCategoryFromThemeOrRef(rawHolding);
      const inferredTheme = libDef?.theme ?? rawHolding;
      nextProps.push({
        ...(libDef ? { ...libDef } : {}),
        propId: `held_${charKey}_${rawHolding}`.slice(0, 48),
        assetRef: rawHolding,
        type: inferredType,
        ...(inferredTheme ? { theme: inferredTheme } : {}),
        ...(ch.x !== undefined ? { x: ch.x } : {}),
        ...(ch.y !== undefined ? { y: ch.y } : {}),
        scale: libDef?.scale ?? 0.9,
        attachTo: attachSpec,
      });
      propsChanged = true;
    }

    if (ch.handGesture !== 'holding_prop') {
      charsChanged = true;
      return {
        ...ch,
        ...(ch.id ? {} : { id: charKey }),
        ...(ch.characterId ? {} : { characterId: charKey }),
        handGesture: 'holding_prop' as const,
      };
    }
    return ch;
  });

  if (!propsChanged && !charsChanged) return shot;
  return {
    ...shot,
    characters: nextCharacters,
    props: nextProps,
  };
}

/**
 * Expands high-level `prop.horses` / `shot.horses` onto harnessed running/standing horse quadruped props
 * synced with the chariot/vehicle, and expands `shot.crowd` into depth-layered background crowd characters.
 * Idempotent (tags expanded props/characters with deterministic IDs so repeated calls never duplicate them).
 */
export function expandDirectorHorsesAndCrowdOnShot(shot: BlueprintShotSpec): BlueprintShotSpec {
  let nextProps = Array.isArray(shot.props) ? [...shot.props] : [];
  let nextChars = Array.isArray(shot.characters) ? [...shot.characters] : [];
  let changedProps = false;
  let changedChars = false;

  const alreadyHasExpandedHorse = nextProps.some(
    (p) => typeof p.propId === 'string' && p.propId.startsWith('auto_horse_'),
  );

  // 1. Expand horses from chariot/vehicle props OR shot-level `horses`
  const vehicleProp = nextProps.find(
    (p) => p.type === 'chariot' || p.type === 'vehicle' || Boolean(p.horses),
  );
  const horseConfigSource = vehicleProp?.horses ?? shot.horses;
  if (horseConfigSource && !alreadyHasExpandedHorse) {
    const rawCount =
      typeof horseConfigSource === 'number'
        ? horseConfigSource
        : typeof horseConfigSource === 'boolean'
          ? horseConfigSource
            ? 2
            : 0
          : typeof horseConfigSource.count === 'number'
            ? horseConfigSource.count
            : 2;
    const count = Math.max(0, Math.min(4, Math.round(rawCount)));
    if (count > 0) {
      const horseColor =
        typeof horseConfigSource === 'object' && horseConfigSource?.color
          ? horseConfigSource.color
          : '#F8FAFC';
      const baseFacing =
        (typeof horseConfigSource === 'object' && horseConfigSource?.facing) ||
        vehicleProp?.facing ||
        'right';
      const dir = baseFacing === 'left' ? -1 : 1;
      const baseX = typeof vehicleProp?.x === 'number' ? vehicleProp.x : 0.45;
      const baseY = typeof vehicleProp?.y === 'number' ? vehicleProp.y : 0.72;
      const baseFromX = vehicleProp?.fromX;
      const baseToX = vehicleProp?.toX;
      const baseFromY = vehicleProp?.fromY;
      const baseToY = vehicleProp?.toY;

      const clampX = (v: number) => Number(Math.max(0.05, Math.min(0.95, v)).toFixed(3));
      const clampY = (v: number) => Number(Math.max(0.45, Math.min(0.88, v)).toFixed(3));
      const harnessLead = (0.08 + Math.min(0.04, (count - 1) * 0.015)) * dir;
      const hasExplicitHarness = nextProps.some(
        (p) => typeof p.propId === 'string' && p.propId === 'auto_chariot_harness',
      );
      if (!hasExplicitHarness) {
        const flipSign = dir;
        nextProps.push({
          propId: 'auto_chariot_harness',
          type: 'custom',
          facing: baseFacing === 'left' ? 'left' : 'right',
          scale: Math.max(0.65, Math.min(1.4, (vehicleProp?.scale ?? 1) * 0.92)),
          x: clampX(baseX + harnessLead),
          y: clampY(baseY - 0.015),
          ...(typeof baseFromX === 'number' ? { fromX: clampX(baseFromX + harnessLead) } : {}),
          ...(typeof baseToX === 'number' ? { toX: clampX(baseToX + harnessLead) } : {}),
          ...(typeof baseFromY === 'number' ? { fromY: clampY(baseFromY - 0.015) } : {}),
          ...(typeof baseToY === 'number' ? { toY: clampY(baseToY - 0.015) } : {}),
          ...(vehicleProp?.motionPath
            ? {
                motionPath: {
                  ...vehicleProp.motionPath,
                  ...(typeof vehicleProp.motionPath.fromX === 'number'
                    ? { fromX: clampX(vehicleProp.motionPath.fromX + harnessLead) }
                    : {}),
                  ...(typeof vehicleProp.motionPath.toX === 'number'
                    ? { toX: clampX(vehicleProp.motionPath.toX + harnessLead) }
                    : {}),
                },
              }
            : {}),
          zIndex: 7,
          customShapes: [
            // Wooden draft pole bridging chariot chassis to horse shoulder yoke
            {
              kind: 'path',
              partRole: 'harness_pole',
              d: `M ${-48 * flipSign} 12 L ${46 * flipSign} 2 L ${46 * flipSign} 8 L ${-48 * flipSign} 18 Z`,
              fill: '#78350F',
              stroke: '#0F172A',
              strokeWidth: 1.4,
              lineCap: 'round',
              lineJoin: 'round',
              zIndex: 6,
            },
            // Cross-yoke & brass collar rings at horse chest
            {
              kind: 'rounded_rect',
              partRole: 'harness_yoke',
              x: 44 * flipSign,
              y: 2,
              w: 8,
              h: 22,
              r: 3,
              fill: '#D97706',
              stroke: '#0F172A',
              strokeWidth: 1.3,
              zIndex: 8,
            },
            // Draped twin reins from rider hand height to horse harness yoke
            {
              kind: 'path',
              partRole: 'reins',
              d: `M ${-42 * flipSign} -16 Q 0 -22 ${44 * flipSign} -6 M ${-42 * flipSign} -11 Q 2 -14 ${42 * flipSign} 0`,
              fill: 'none',
              stroke: '#FDE047',
              strokeWidth: 1.6,
              lineCap: 'round',
              lineJoin: 'round',
              zIndex: 9,
            },
          ],
        });
      }

      for (let i = 0; i < count; i++) {
        const offsetLead = (0.14 + i * 0.055) * dir;
        const offsetY = i % 2 === 0 ? 0.01 : -0.015;
        nextProps.push({
          propId: `auto_horse_${i + 1}`,
          type: 'custom',
          species: 'horse',
          color: horseColor,
          facing: baseFacing === 'left' ? 'left' : 'right',
          scale: Math.max(0.65, Math.min(1.4, (vehicleProp?.scale ?? 1) * 0.85)),
          x: clampX(baseX + offsetLead),
          y: clampY(baseY + offsetY),
          ...(typeof baseFromX === 'number' ? { fromX: clampX(baseFromX + offsetLead) } : {}),
          ...(typeof baseToX === 'number' ? { toX: clampX(baseToX + offsetLead) } : {}),
          ...(typeof baseFromY === 'number' ? { fromY: clampY(baseFromY + offsetY) } : {}),
          ...(typeof baseToY === 'number' ? { toY: clampY(baseToY + offsetY) } : {}),
          ...(vehicleProp?.motionPath
            ? {
                motionPath: {
                  ...vehicleProp.motionPath,
                  ...(typeof vehicleProp.motionPath.fromX === 'number'
                    ? { fromX: clampX(vehicleProp.motionPath.fromX + offsetLead) }
                    : {}),
                  ...(typeof vehicleProp.motionPath.toX === 'number'
                    ? { toX: clampX(vehicleProp.motionPath.toX + offsetLead) }
                    : {}),
                },
              }
            : {}),
          zIndex: i % 2 === 0 ? 8 : 5,
        });
      }
      changedProps = true;
    }
  }

  // 2. Expand optional `shot.crowd` parameter into background depth-layered figures
  const alreadyHasExpandedCrowd = nextChars.some(
    (c) => typeof c.characterId === 'string' && c.characterId.startsWith('auto_crowd_'),
  );
  if (shot.crowd && !alreadyHasExpandedCrowd) {
    const rawCount =
      typeof shot.crowd === 'number'
        ? shot.crowd
        : typeof shot.crowd === 'boolean'
          ? shot.crowd
            ? 8
            : 0
          : typeof shot.crowd.count === 'number'
            ? shot.crowd.count
            : 8;
    const count = Math.max(0, Math.min(16, Math.round(rawCount)));
    if (count > 0) {
      const crowdObj = typeof shot.crowd === 'object' ? shot.crowd : {};
      const outfitType =
        (crowdObj.style as BlueprintCharacterAppearance['outfitType']) || 'kurta';
      const primaryColor = crowdObj.primaryColor || '#475569';
      const accentColor = crowdObj.accentColor || '#D97706';
      const crowdFacing = crowdObj.facing;
      // Collect horizontal bands occupied by chariot/horse/vehicle props so crowd soldiers never spawn overlapping them
      const blockedBands: Array<[number, number]> = [];
      for (const p of nextProps) {
        const isVehOrHorse =
          p.type === 'chariot' ||
          p.type === 'vehicle' ||
          p.species === 'horse' ||
          String(p.propId || '').startsWith('auto_horse_') ||
          /\b(chariot|rath|carriage|horse|steed)\b/i.test(`${p.type || ''} ${p.propId || ''} ${p.label || ''}`);
        if (!isVehOrHorse) continue;
        const pxNorm = typeof p.x === 'number' && Number.isFinite(p.x) ? p.x : typeof p.fromX === 'number' ? p.fromX : 0.5;
        const spanHalf = p.species === 'horse' || String(p.propId || '').startsWith('auto_horse_') ? 0.08 : 0.14;
        blockedBands.push([Math.max(0, pxNorm - spanHalf), Math.min(1, pxNorm + spanHalf)]);
      }
      const openCrowdXs: number[] = [];
      const scanSteps = Math.max(count * 3, 24);
      for (let s = 0; s < scanSteps; s++) {
        const candX = 0.07 + (s / Math.max(1, scanSteps - 1)) * 0.86;
        if (!blockedBands.some(([b0, b1]) => candX >= b0 && candX <= b1)) {
          openCrowdXs.push(candX);
        }
      }
      for (let i = 0; i < count; i++) {
        const t = count > 1 ? i / (count - 1) : 0.5;
        const rawCx =
          openCrowdXs.length >= count
            ? openCrowdXs[Math.min(openCrowdXs.length - 1, Math.round(t * (openCrowdXs.length - 1)))]
            : 0.08 + t * 0.84;
        const cx = Number(rawCx.toFixed(3));
        const rowBack = i % 2 === 0;
        nextChars.push({
          id: `auto_crowd_${i + 1}`,
          characterId: `auto_crowd_${i + 1}`,
          name: `${crowdObj.role || 'Soldier'} ${i + 1}`,
          role: 'seeker',
          style: 'illustrated',
          pose: 'standing',
          action: 'idle',
          zLayer: 'back',
          hideNamePill: true,
          ...(crowdFacing ? { facing: crowdFacing } : {}),
          x: cx,
          y: rowBack ? 0.67 : 0.71,
          scale: rowBack ? 0.68 : 0.78,
          appearance: {
            build: i % 3 === 0 ? 'muscular' : 'slender',
            skinTone: i % 2 === 0 ? '#D99B66' : '#C68642',
            hairStyle: 'short',
            hairColor: '#1E1B18',
            beardStyle: i % 2 === 0 ? 'stubble' : 'none',
            headgear: /soldier|warrior|army/i.test(`${crowdObj.role || ''} ${crowdObj.style || ''}`)
              ? 'helmet'
              : 'turban',
            outfitStyle: outfitType,
            primaryColor,
            accentColor,
          },
        });
      }
      changedChars = true;
    }
  }

  if (!changedProps && !changedChars) return shot;
  return {
    ...shot,
    ...(changedProps ? { props: nextProps } : {}),
    ...(changedChars ? { characters: nextChars } : {}),
  };
}

export type AiBuilderPromptMode = 'full' | '2d' | '25d' | '3d' | 'hybrid';

export interface AiBuilderEngineModeEntry {
  mode: Exclude<AiBuilderPromptMode, 'full'>;
  label: string;
  config: Record<string, unknown>;
  useWhen: string;
  keyFields: string[];
}

export interface AiBuilderEngineModeSelector {
  rule: string;
  defaultMode: '2d' | '25d';
  modes: Record<Exclude<AiBuilderPromptMode, 'full'>, AiBuilderEngineModeEntry>;
}

/**
 * Single source of truth for Engine-Mode selection across `_aiBuilderContract`
 * and `buildUniversalAiDirectorPrompt(mode)`. Zero mandatory presets.
 */
export function getAiBuilderEngineModeSelector(): AiBuilderEngineModeSelector {
  return {
    rule: 'Pick the lightest engine mode that tells the script clearly. Derive palette, lighting direction, mood, and camera pacing freshly from the script (Dynamic Visual Brief) — never reuse a fixed template palette unless the user locks a Saved Style.',
    defaultMode: '25d',
    modes: {
      '2d': {
        mode: '2d',
        label: 'Flat 2D Vector',
        config: { renderMode: '2d', engineLayer: '2d' },
        useWhen: 'Clean explainers, typography, charts, checklists, fast motion-graphics, or low-end mobile priority.',
        keyFields: ['sceneType:"custom"', 'background:"blank_canvas"', 'canvasGradient', 'backgroundShapes[]', 'keyframes[]', 'relativeTiming', 'wordTriggers[]'],
      },
      '25d': {
        mode: '25d',
        label: 'Volumetric 2.5D',
        config: { renderMode: 'volumetric_25d', engineLayer: '2d' },
        useWhen: 'Storytelling, character dialogue, depth parallax, directional rim lighting, and crisp 60fps mobile shorts.',
        keyFields: ['renderMode:"volumetric_25d"', 'lighting.lightDirectionDeg', 'parallaxSpeed', 'lights[]', 'cameraKeyframes[]', 'lipSync:"rms_auto"'],
      },
      '3d': {
        mode: '3d',
        label: 'Pure WebGL 3D',
        config: { renderMode: '2d', engineLayer: 'webgl_3d', addons: { webgl3d: true } },
        useWhen: 'Anatomy/cutaways, machines, rooms, spatial orbits, variable tubes, instanced crowds, or procedural 3D props (zero .glb).',
        keyFields: ['webgl3d.meshes[]', 'webgl3d.lights[]', 'webgl3d.materials[]', 'tubeVariableRadius', 'clipPlane', 'instances', 'canvasMap', 'lazyDispose'],
      },
      hybrid: {
        mode: 'hybrid',
        label: 'Hybrid Sandwich (2D / 3D / 2D)',
        config: {
          renderMode: 'volumetric_25d',
          engineLayer: 'webgl_3d',
          addons: { webgl3d: true },
          webgl3d: { transparent: true, layerOrder: '2d_sky_3d_mid_2d_front', depthMode: 'locked_front' },
        },
        useWhen: 'Expressive 2D/2.5D characters standing cleanly in front of a rotating, cross-sectioned, or atmospheric 3D mid-layer with a custom 2D sky behind.',
        keyFields: ['webgl3d.layerOrder:"2d_sky_3d_mid_2d_front"', 'webgl3d.transparent:true', 'webgl3d.depthMode:"locked_front"', 'characters[]', 'wordTriggers[]'],
      },
    },
  };
}

/**
 * Compact, strictly valid Phase 5-6 golden mini-examples (strict 6-digit "#RRGGBB" + numeric opacity 0..1).
 * Uses neutral structural IDs and daylight/editorial colors so external AIs copy syntax, not motifs.
 */
export function getAiBuilderGoldenExamples(
  mode: AiBuilderPromptMode = 'full',
): Record<string, Record<string, unknown>> {
  const timingExamples: Record<string, Record<string, unknown>> = {
    relativeTiming: {
      note: 'Declarative anchor timing on shots[] or cues[] — supports after:<id>, after:<id> + <sec>s, after:<id> - <sec>s, with:<id>, end:<id>.',
      shots: [
        { shotId: 'cue_intro', durationSec: 3.5, start: 0 },
        { shotId: 'cue_detail', durationSec: 2.5, start: 'after:cue_intro + 0.2s' },
        { shotId: 'cue_callout', durationSec: 2.0, start: 'with:cue_detail', end: 'end:cue_detail' },
      ],
    },
    wordTriggers: {
      note: 'Structured atWord (Hindi/Devanagari & Hinglish normalized) + shot.wordTriggers[] (max 16/shot). Legacy string atWord stays unchanged.',
      atWord: { turnId: 'turn_1', matchText: 'focus', offsetSec: 0.1 },
      wordTriggers: [
        {
          id: 'trig_accent',
          atWord: { matchText: 'focus', offsetSec: 0.0 },
          target: 'camera',
          action: { cameraPunch: 0.08, durationSec: 0.35, color: '#0F766E', opacity: 0.9 },
        },
        {
          id: 'trig_speaker',
          atWord: 'clear',
          target: 'character',
          targetId: 'speaker_a',
          action: { expression: 'confident', gesture: 'pointing', durationSec: 0.6 },
        },
      ],
    },
  };

  const webgl3dExamples: Record<string, Record<string, unknown>> = {
    tubeVariableRadius: {
      id: 'organic_branch_01',
      geometry: 'tube',
      path: [
        [0, 0, 0],
        [0.4, 0.7, 0.1],
        [0.9, 1.3, -0.2],
        [1.2, 1.9, 0],
      ],
      tubularSegments: 16,
      radialSegments: 8,
      radiusProfile: [
        { u: 0, r: 0.16 },
        { u: 0.5, r: 0.09 },
        { u: 1, r: 0.02 },
      ],
      material: { color: '#3F6212', roughness: 0.65, metalness: 0.05, opacity: 1 },
    },
    clipPlane: {
      enabled: true,
      normal: [0, -1, 0],
      constant: 1.2,
      doubleSide: true,
      helper: { visible: true, color: '#0284C7', opacity: 0.25, size: 4 },
      keyframes: [
        { t: 0, constant: 1.8 },
        { t: 0.6, constant: 0.1 },
        { t: 1, constant: 0.1 },
      ],
    },
    instancedMesh: {
      id: 'scatter_pebbles_01',
      geometry: 'icosahedron',
      radius: 0.12,
      segments: 1,
      instances: { count: 24, area: [4.5, 0.2, 3.0], seed: 42, minScale: 0.6, maxScale: 1.4, alignY: 0 },
      material: { color: '#94A3B8', roughness: 0.82, metalness: 0.04, opacity: 1 },
    },
    extrudePath2d: {
      id: 'arch_panel_01',
      geometry: 'extrude',
      path2d: 'M -1 0 L -1 1.2 Q 0 2.0 1 1.2 L 1 0 Z',
      holes: ['M -0.4 0.3 L 0.4 0.3 L 0.4 0.9 L -0.4 0.9 Z'],
      depth: 0.24,
      curveSegments: 8,
      bevel: true,
      material: { color: '#E2E8F0', roughness: 0.5, metalness: 0.08, opacity: 1 },
    },
    canvasAtlas2x2: {
      id: 'panel_decal_01',
      geometry: 'plane',
      width: 1.2,
      height: 1.2,
      material: {
        color: '#FFFFFF',
        roughness: 0.55,
        opacity: 1,
        canvasMap: {
          atlasId: 'shot_ui_atlas',
          atlasSlot: 0,
          size: 256,
          coordSpace: 'normalized',
          backgroundColor: '#F8FAFC',
          transparent: false,
          layers: [
            { kind: 'roundedRect', cx: 0.5, cy: 0.5, w: 0.84, h: 0.76, borderRadius: 0.08, fill: '#E2E8F0', opacity: 1 },
            { kind: 'text', text: 'LABEL', x: 0.5, y: 0.52, fontSize: 0.14, fill: '#0F172A', align: 'center', opacity: 1 },
          ],
          maps: { bump: { scale: 0.03, invert: false }, roughness: { range: [0.35, 0.85], invert: false } },
        },
      },
    },
    lazyDispose: {
      enabled: true,
      keepAhead: 1,
      releaseOn2d: true,
      gcAfterExport: true,
    },
    explicitOverridesRule: {
      note: 'Named presets (mood, cameraPreset, quality, particles.preset) are optional defaults ONLY. Explicit finite numbers (including 0), explicit false, and lights: [] always override them.',
      quality: { mode: 'balanced', resolutionScaleCap: 0.65, segmentFactor: 0.75, shadowMapSize: 512 },
      cameraPreset: { preset: 'hero_front', distance: 6.5, elevationDeg: 14, fov: 42 },
      particles: { preset: 'dust', count: 36, color: '#CBD5E1', opacity: 0.45, speed: 0.35, gravity: 0.02 },
    },
    physicsMotionAndFullRes3d: {
      note: 'Optional Batch 9 features (100% opt-in, default OFF): physicsMotion (O(1) deterministic ballistic/pendulum), offline textureMaps via #/assetLibrary/media/<key> or data:image/..., worldAnchors.hideWhenOffScreen, and exportFullRes3d.',
      exportFullRes3d: false,
      physicsMotion: {
        mode: 'ballistic',
        velocity: [1.4, 4.2, 0],
        gravity: -9.81,
        restitution: 0.55,
        floorY: 0,
        damping: 0.08,
        startSec: 0,
      },
      textureMapsMaterial: {
        color: '#FFFFFF',
        roughness: 0.75,
        textureMaps: {
          albedo: '#/assetLibrary/media/surface_albedo_key',
          normal: '#/assetLibrary/media/surface_normal_key',
          roughness: '#/assetLibrary/media/surface_rough_key',
          repeat: [2, 2],
          normalScale: 1.0,
        },
      },
      worldAnchor: {
        id: 'anchor_prop_01',
        meshId: 'topic_prop_3d_01',
        label: 'Focus Object',
        hideWhenOffScreen: false,
      },
    },
  };

  if (mode === '2d' || mode === '25d') {
    return timingExamples;
  }
  if (mode === '3d') {
    return {
      ...webgl3dExamples,
      relativeTiming: timingExamples.relativeTiming,
    };
  }
  if (mode === 'hybrid') {
    return {
      wordTriggers: timingExamples.wordTriggers,
      clipPlane: webgl3dExamples.clipPlane,
      lazyDispose: webgl3dExamples.lazyDispose,
      explicitOverridesRule: webgl3dExamples.explicitOverridesRule,
    };
  }
  return {
    ...timingExamples,
    ...webgl3dExamples,
  };
}

/**
 * Generates the universal 2-step interactive `omniflow-master-blueprint-v5` AI Director Prompt
 * for any external AI (ChatGPT, Gemini, Claude). Scoped via optional `mode`:
 * `'full' | '2d' | '25d' | '3d' | 'hybrid'`.
 * Zero preset bias, zero fixed palette/motif leak, strict 6-digit `#RRGGBB` + numeric `opacity`.
 */
export function buildUniversalAiDirectorPrompt(
  mode: AiBuilderPromptMode = 'full',
  opts?: BuildUniversalAiPromptOptions,
): string {
  const modeSelector = getAiBuilderEngineModeSelector();
  const goldenExamples = getAiBuilderGoldenExamples(mode);
  const vaultContractSection =
    opts?.useVaultAssets === true
      ? buildVaultMasterParitySection(
          Array.isArray(opts.selectedVaultItems)
            ? opts.selectedVaultItems.map(summarizeVaultItemForAi)
            : [],
        )
      : '';
  const modeLabels: Record<AiBuilderPromptMode, string> = {
    full: 'Full (2D / 2.5D / 3D / Hybrid)',
    '2d': '2D Flat Vector',
    '25d': 'Volumetric 2.5D',
    '3d': 'Pure WebGL 3D (Zero .glb)',
    hybrid: 'Hybrid Sandwich (2D Sky / 3D Mid / 2D Front)',
  };

  const modeSection =
    mode === 'full'
      ? Object.values(modeSelector.modes)
          .map((m) => `- **${m.mode}** (${m.label}): ${m.useWhen} -> \`${JSON.stringify(m.config)}\``)
          .join('\n')
      : `- Locked mode **${mode}** (${modeSelector.modes[mode].label}): ${modeSelector.modes[mode].useWhen}\n  Config: \`${JSON.stringify(modeSelector.modes[mode].config)}\``;

  const sampleShotExtra =
    mode === '3d' || mode === 'hybrid'
      ? `,
      "engineLayer": "webgl_3d",
      "addons": { "webgl3d": true },
      "webgl3d": {
        "transparent": ${mode === 'hybrid' ? 'true' : 'false'},
        "layerOrder": "${mode === 'hybrid' ? '2d_sky_3d_mid_2d_front' : 'default'}",
        "depthMode": "${mode === 'hybrid' ? 'locked_front' : 'default'}",
        "backgroundColor": "#F1F5F9",
        "lazyDispose": { "enabled": true, "keepAhead": 1, "releaseOn2d": true, "gcAfterExport": true },
        "camera": { "fov": 42, "position": [0, 2.2, 6.8], "target": [0, 0.5, 0] },
        "lights": [
          { "type": "hemisphere", "color": "#FFFFFF", "groundColor": "#CBD5E1", "intensity": 0.9 },
          { "type": "directional", "color": "#FFFBEB", "intensity": 1.6, "position": [4, 7, 5], "castShadow": true }
        ],
        "meshes": [
          {
            "id": "topic_prop_3d_01",
            "geometry": "extrude",
            "path2d": "M -0.8 0 L -0.8 1.0 Q 0 1.6 0.8 1.0 L 0.8 0 Z",
            "depth": 0.2,
            "curveSegments": 8,
            "bevel": true,
            "position": [0, 0.2, 0],
            "material": { "color": "#0F766E", "roughness": 0.45, "metalness": 0.1, "opacity": 1 }
          }
        ]
      }`
      : '';

  return `You are an expert Film Director, Motion Designer & YouTube/Reels Producer generating an OmniFlow Studio Master Blueprint JSON (\`schemaVersion: "omniflow-master-blueprint-v5"\`, target mode: **${modeLabels[mode]}**).

====================================================================
STEP 1 — DYNAMIC VISUAL BRIEF & INTERACTIVE INTAKE (WAIT FOR "OK")
====================================================================
If the user has NOT provided their complete script/story and preferences yet, ask these 4 short numbered questions FIRST (do NOT output JSON yet):
1. Language: Hindi (Devanagari), Hinglish, English, Marathi, Gujarati, or Bengali?
2. Format & Duration: \`9:16\` (Shorts/Reels), \`16:9\` (YouTube), \`1:1\`, or \`4:5\` — and target length (e.g., 6 shots / ~30 sec)?
3. Brand & Handle: Exact \`brandName\` and \`footerHandle\` (or blank \`""\` to hide both)?
4. Script / Topic & Saved Style: Share your script/idea (and whether you have a locked Saved Style; if not, I will design a fresh custom visual brief for this script).

Once the script IS known, return a concise **Dynamic Visual Brief** BEFORE generating JSON:
- **Fresh Palette (strict 6-digit \`#RRGGBB\` + numeric \`opacity\`)**: Primary BG, Secondary BG, Accent, Neutral Ink — derived freshly from the script's subject/setting/time-of-day (NO default dark-navy/gold templates unless the script explicitly calls for night + gold!).
- **Lighting Direction & Mood**: Explicit \`lightDirectionDeg\` (0..360), warm/cool/daylight/editorial mood, and camera pacing.
- **Engine-Mode Choice**: Pick one of \`2d\`, \`25d\`, \`3d\`, or \`hybrid\` with a 1-line reason.
- **Shot Table**: Time | Narration | Visual | Camera | SFX | Retention Hook.
- Wait for user "OK" (or proceed directly if the user explicitly says "generate now").

====================================================================
STEP 2 — FINAL DELIVERABLE
====================================================================
1. **YouTube/Reels SEO Pack**: Fresh Title, Description, and Hashtags matching the script.
2. A downloadable file named \`omniflow_blueprint.json\` (when supported).
3. One valid, complete \`\`\`json ... \`\`\` fenced code block (\`omniflow-master-blueprint-v5\`).

====================================================================
ENGINE-MODE SELECTOR (ZERO MANDATORY PRESETS)
====================================================================
${modeSection}

====================================================================
NON-NEGOTIABLE SCHEMA & ORIGINALITY RULES
====================================================================
- **Zero Sample Leak & Zero Preset Bias**: Always invent fresh \`presetName\`, \`topic\`, \`description\`, \`seo\`, IDs, palette, camera pacing, and visual motifs from the user's script. Default to \`sceneType: "custom"\`, \`background: "blank_canvas"\` + \`canvasGradient\` + \`backgroundShapes[]\`, \`style: "custom"\` characters (or \`characters: []\` for faceless videos), and \`type: "custom"\` props.
- **Strict 6-Digit Hex + Separate Numeric Opacity**: Use ONLY \`"#RRGGBB"\` everywhere + separate numeric \`opacity\` (\`0..1\`). NEVER emit 8-digit \`#RRGGBBAA\`, \`#RGB\`, or \`rgb(...)\`.
- **Explicit Numeric Overrides**: Named presets (\`mood\`, \`cameraPreset\`, \`quality\`, \`particles.preset\`, \`cameraShake.preset\`) act ONLY as optional defaults. Always expose explicit numeric controls (e.g., \`fov\`, \`distance\`, \`elevationDeg\`, \`roughness\`, \`metalness\`, \`intensity\`, \`opacity\`, \`resolutionScaleCap\`). Explicit finite numbers (including \`0\`), explicit \`false\`, and \`lights: []\` ALWAYS override presets.
- **Reuse via \`assetLibrary\`**: Define reusable backgrounds, characters, props, media, and fonts ONCE inside root \`assetLibrary\`; keep per-shot entries minimal with \`assetRef\`. Never emit dangling \`assetRef\` pointers.
- **Safe Zones & Coords**:
  - \`backgroundShapes[]\`: \`0..100\` percent canvas, center-origin \`anchor: "center"\` (or explicit \`"top_left"\`), keep ALL \`y\` and polygon points \`>= 0\`.
  - Stage entities: numeric \`0..1\` viewport (\`x: 0.12..0.88\`, \`footY: 0.78..0.88\`, non-ground props \`y <= 0.76\`, safe titles/badges \`y: 15..76\`).
  - Characters: single-hierarchy limb \`partRole\`s only (EITHER \`left_arm/right_arm/left_leg/right_leg\` OR granular \`upper_arm/forearm/hand\` & \`thigh/shin/foot\`).
- **Audio & Narration**: Always include clean top-level \`narration\` on every shot even when \`dialogueTurns[]\` is present. Match \`audio.voiceMode\` to \`language\`. Keep \`voiceProfile\` on \`assetLibrary.characters\`.
- **No External \`.glb\` Dependencies**: All 3D geometry is pure procedural JSON (\`box|sphere|plane|cylinder|cone|torus|icosahedron|capsule|lathe|extrude|tube\`).
- **Optional Batch 9 3D Polish (All Default OFF / 100% Opt-In)**:
  - \`webgl3d.exportFullRes3d?: boolean\` (default \`false\`): renders WebGL3D at crisp \`1.0x\` resolution during offline MP4 export on \`balanced\`/\`master\`/\`ultra\` GPUs.
  - \`webgl3d.meshes[].physicsMotion\`: O(1) scrub-deterministic \`mode: "ballistic" | "pendulum"\` (\`velocity\`, \`gravity\` default \`-9.81\`, \`restitution\`, \`floorY\`, \`axis\`, \`maxAngleDeg\`, \`freq\`, \`damping\`, \`startSec\`).
  - \`webgl3d.materials[].textureMaps\`: offline textures (\`albedo?\`, \`normal?\`, \`roughness?\`, \`repeat?\`, \`offset?\`, \`normalScale?\`) referencing \`#/assetLibrary/media/<key>\` or \`data:image/...\` URIs (external \`http://\` URLs disabled for offline safety).
  - \`webgl3d.worldAnchors[].hideWhenOffScreen?: boolean\` (default \`false\`): suppresses anchored HUD labels cleanly when a mesh leaves the camera frustum.

====================================================================
VALIDATED PHASE 5–6 GOLDEN MINI-EXAMPLES (COPY STRUCTURE, NOT THEME)
====================================================================
\`\`\`json
${JSON.stringify(goldenExamples, null, 2)}
\`\`\`

====================================================================
NEUTRAL STRUCTURAL SKELETON (REPLACE EVERY ID, TEXT & COLOR)
====================================================================
\`\`\`json
{
  "schemaVersion": "omniflow-master-blueprint-v5",
  "presetKind": "master_video_blueprint",
  "presetName": "[Topic Title — Replace]",
  "language": "en",
  "brandName": "",
  "footerHandle": "",
  "format": { "aspectRatio": "9:16", "resolution": "1080p", "fps": 60 },
  "renderMode": "${mode === '2d' || mode === '3d' ? '2d' : 'volumetric_25d'}",
  "lighting": { "lightDirectionDeg": 135, "glowIntensity": 0.4 },
  "audio": { "voiceMode": "en_neerja_india", "bgmEnabled": true, "bgmMode": "auto_match" },
  "seo": { "title": "[SEO Title]", "description": "[SEO Summary]", "hashtags": ["#TopicTag"] },
  "assetLibrary": {
    "backgrounds": {
      "main_stage_01": {
        "canvasBaseColor": "#F1F5F9",
        "canvasGradient": {
          "type": "linear",
          "angleDeg": 180,
          "stops": [
            { "offset": 0, "color": "#F8FAFC" },
            { "offset": 1, "color": "#E2E8F0" }
          ]
        },
        "backgroundShapes": [
          { "kind": "rect", "anchor": "center", "x": 50, "y": 89, "w": 100, "h": 22, "fill": "#CBD5E1", "opacity": 1 }
        ]
      }
    },
    "characters": {
      "speaker_a": {
        "characterId": "speaker_a",
        "name": "Speaker A",
        "role": "educator",
        "style": "custom",
        "voiceProfile": "female_warm",
        "customShapes": [
          { "kind": "rounded_rect", "partRole": "left_leg", "x": -11, "y": 44, "w": 12, "h": 46, "borderRadius": 6, "fill": "#334155", "opacity": 1 },
          { "kind": "rounded_rect", "partRole": "right_leg", "x": 11, "y": 44, "w": 12, "h": 46, "borderRadius": 6, "fill": "#334155", "opacity": 1 },
          { "kind": "rounded_rect", "partRole": "torso", "x": 0, "y": 8, "w": 42, "h": 64, "borderRadius": 12, "fill": "#0F766E", "opacity": 1 },
          { "kind": "circle", "partRole": "head", "cx": 0, "cy": -52, "r": 21, "fill": "#F5C7A5", "opacity": 1 },
          { "kind": "circle", "partRole": "eyes", "cx": -7, "cy": -54, "r": 2.4, "fill": "#0F172A", "opacity": 1 },
          { "kind": "circle", "partRole": "eyes", "cx": 7, "cy": -54, "r": 2.4, "fill": "#0F172A", "opacity": 1 }
        ]
      }
    },
    "props": {
      "topic_prop_01": {
        "type": "custom",
        "customShapes": [
          { "kind": "rounded_rect", "anchor": "center", "x": 0, "y": 0, "w": 36, "h": 24, "borderRadius": 8, "fill": "#FFFFFF", "stroke": "#0F766E", "strokeWidth": 2, "opacity": 1 }
        ]
      }
    }
  },
  "shots": [
    {
      "shotId": "shot_1",
      "title": "",
      "badge": "",
      "durationSec": 4.5,
      "sceneType": "custom",
      "background": "blank_canvas",
      "backgroundAssetRef": "main_stage_01",
      "narration": "Replace with one crisp spoken sentence tailored to the user's topic.",
      "speakerCharacterId": "speaker_a",
      "lipSync": "rms_auto",
      "characters": [
        { "characterId": "speaker_a", "assetRef": "speaker_a", "x": 0.35, "y": 0.84, "pose": "standing", "action": "speaking", "facialExpression": "confident" }
      ],
      "props": [
        { "propId": "prop_main_01", "type": "custom", "assetRef": "topic_prop_01", "x": 0.72, "y": 0.42, "scale": 1.0 }
      ],
      "transition": "cut",
      "cameraMove": "zoom_in"${sampleShotExtra}
    }
  ]
}
\`\`\`${vaultContractSection}`;
}

export const AI_CONTEXT_CLIPBOARD_BYTE_THRESHOLD = 12 * 1024;

export interface AiMasterContextVaultItemSummary {
  assetId: string;
  domain: '2d' | '3d';
  subCategory: string;
  label: string;
  sourceFile: string;
  widthPx?: number;
  heightPx?: number;
  aspectRatio?: number;
  hasAlpha?: boolean;
  durationSec?: number;
  scan3d?: {
    sourceKind: 'glb' | 'models3d';
    sizeMeters: [number, number, number];
    groundNormalized: boolean;
    forwardAxis: '+Z';
    triangleCount: number;
    animations: string[];
    bones: string[];
    morphTargets: string[];
    nodeNames: string[];
    warnings: string[];
  };
}

export interface BuildUniversalAiPromptOptions {
  useVaultAssets?: boolean;
  selectedVaultItems?: Array<{
    id: string;
    category: string;
    label: string;
    sourceFile: string;
    vaultDomain?: '2d' | '3d';
    subCategory?: string;
    widthPx?: number;
    heightPx?: number;
    aspectRatio?: number;
    hasAlpha?: boolean;
    durationSec?: number;
    scan3d?: AiMasterContextVaultItemSummary['scan3d'];
  }>;
}

export interface AiMasterContextPayload {
  schemaVersion: 'omniflow-ai-master-context-v1';
  mode: AiBuilderPromptMode;
  vaultIncluded: boolean;
  assetCount: number;
  promptText: string;
  jsonString: string;
  byteLength: number;
  shouldPreferDownload: boolean;
}

function summarizeVaultItemForAi(
  item: NonNullable<BuildUniversalAiPromptOptions['selectedVaultItems']>[number],
): AiMasterContextVaultItemSummary {
  const domain: '2d' | '3d' =
    item.vaultDomain === '3d' || item.subCategory?.startsWith('3d_') || item.scan3d ? '3d' : '2d';
  return {
    assetId: item.id,
    domain,
    subCategory: item.subCategory || item.category,
    label: item.label,
    sourceFile: item.sourceFile,
    ...(item.widthPx !== undefined ? { widthPx: item.widthPx } : {}),
    ...(item.heightPx !== undefined ? { heightPx: item.heightPx } : {}),
    ...(item.aspectRatio !== undefined ? { aspectRatio: item.aspectRatio } : {}),
    ...(item.hasAlpha !== undefined ? { hasAlpha: item.hasAlpha } : {}),
    ...(item.durationSec !== undefined ? { durationSec: item.durationSec } : {}),
    ...(item.scan3d
      ? {
          scan3d: {
            sourceKind: item.scan3d.sourceKind,
            sizeMeters: item.scan3d.sizeMeters,
            groundNormalized: item.scan3d.groundNormalized,
            forwardAxis: item.scan3d.forwardAxis,
            triangleCount: item.scan3d.triangleCount,
            animations: item.scan3d.animations,
            bones: item.scan3d.bones.slice(0, 24),
            morphTargets: item.scan3d.morphTargets.slice(0, 32),
            nodeNames: item.scan3d.nodeNames.slice(0, 20),
            warnings: item.scan3d.warnings,
          },
        }
      : {}),
  };
}

function buildVaultMasterParitySection(
  summaries: AiMasterContextVaultItemSummary[],
): string {
  const manifestJson = JSON.stringify(summaries, null, 2);
  return `

====================================================================
LOCAL ASSET VAULT CONTRACT (USE VAULT ASSETS: ON)
====================================================================
The user has opted in to reuse local assets from their OmniFlow Vault.
- **Hybrid Auto-Fallback Rule**: Reference listed assets via \`vaultAssetId\` (3D \`.glb\` / \`models3d\`) or \`assetRef\` / \`backgroundAssetRef\` (2D/2.5D). For any object, character, prop, or environment NOT listed in the manifest below, generate it purely procedurally in JSON (\`customShapes[]\`, \`backgroundShapes[]\`, or pure-JSON \`webgl3d.meshes[]\`). Never invent unlisted \`vaultAssetId\` values.
- **Generic \`.GLB\` Customization Syntax (supported on any \`vaultAssetId\` mesh)**:
  - \`animationClip?: { name, timeScale? (negative = reverse playback e.g. enter_car -> exit_car; 0 = pose hold; 0.5 = slow-mo), startTime?, endTime?, loop?, crossFadeSec? }\`
  - \`boneOverrides?: Record<boneName, { scale?: [x,y,z], rotationDeg?: [x,y,z] }>\` (applied strictly post-mixer)
  - \`morphOverrides?: Record<morphName, number | { keyframes?, audioDrive? }>\` (face/body sliders + deterministic voice lip-sync)
  - \`materialOverrides?: Record<matOrNodeName, { color?, emissive?, emissiveIntensity?, roughness?, metalness?, clearcoat?, opacity? }>\`
  - \`hideNodes?: string[]\`
  - \`attachToBone?: [{ boneName, meshId?, vaultAssetId?, offset?, rotationDeg?, scale? }]\`
  - \`nodeEffects?: Record<nodeName, { clothWave?: boolean | object }>\`
  - \`instances?: ...\` (GPU-instanced scattering allowed only for lightweight \`.glb\` assets <= 3,000 tris)
- **Full Master Parity Capabilities**: Combine Vault assets freely with all OmniFlow pure-JSON features (Batches 1–9): \`mergeStatic\`, sky dome/clouds/water foam, HDR \`postProcess\` (\`bloom\`, \`dof\`, \`colorGrade\`, \`filmGrain\`, \`chromaticAberration\`), \`camera.impulse\`, \`lookAtMeshId\`, \`ultra\` tier, animated \`canvasMap\`, scrub-deterministic \`audioDrive\`, \`sharedWorld\` / \`refModel\` / \`environmentOverrides\`, frustum culling, \`vfxShader\`, \`lights[].flicker\`, \`particles3d\` floor bounce, height fog, \`hdriSky.generateEnvMap\`, \`physicsMotion\`, \`exportFullRes3d\`, \`worldAnchors[].hideWhenOffScreen\`, and \`materials[].textureMaps\` (accepting Vault image IDs alongside \`#/assetLibrary/media/<key>\` & \`data:image/...\`).

Selected Vault Asset Manifest (${summaries.length} items):
\`\`\`json
${manifestJson}
\`\`\``;
}

function measureUtf8Bytes(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

/**
 * Generates the downloadable `omniflow-ai-master-context.json` + clipboard prompt payload.
 * When `useVaultAssets` is `false` (default), strictly omits all Vault metadata, IDs & rules.
 */
export function buildAiMasterContextPayload(opts?: {
  mode?: AiBuilderPromptMode;
  useVaultAssets?: boolean;
  selectedVaultItems?: BuildUniversalAiPromptOptions['selectedVaultItems'];
}): AiMasterContextPayload {
  const mode: AiBuilderPromptMode = opts?.mode ?? 'full';
  const vaultIncluded = opts?.useVaultAssets === true;
  const summaries =
    vaultIncluded && Array.isArray(opts?.selectedVaultItems)
      ? opts.selectedVaultItems.map(summarizeVaultItemForAi)
      : [];

  const promptText = buildUniversalAiDirectorPrompt(mode, {
    useVaultAssets: vaultIncluded,
    selectedVaultItems: vaultIncluded ? opts?.selectedVaultItems : undefined,
  });

  const contextObj: Record<string, unknown> = {
    schemaVersion: 'omniflow-ai-master-context-v1',
    targetBlueprintSchema: 'omniflow-master-blueprint-v5',
    mode,
    capabilities: {
      engineModes: getAiBuilderEngineModeSelector().modes,
      pureJsonFeatures: [
        'mergeStatic',
        'skyDomeCloudsWaterFoam',
        'hdrPostProcessDofColorGradeBloom',
        'cameraImpulseAndLookAtMeshId',
        'ultraTier',
        'animatedCanvasMap',
        'scrubDeterministicAudioDrive',
        'sharedWorldRefModelOpenWorld',
        'frustumAndDistanceCulling',
        'vfxShaderFilmGrainChromaticAberrationFlickerBounceHeightFogPmrem',
        'exportFullRes3d',
        'offlineMaterialTextureMaps',
        'ballisticAndPendulumPhysicsMotion',
        'worldAnchorsHideWhenOffScreen',
      ],
    },
    masterPrompt: promptText,
    ...(vaultIncluded
      ? {
          vault: {
            enabled: true,
            hybridFallbackRule:
              'Use listed vaultAssetId/assetRef items; generate any missing object procedurally in pure JSON.',
            glbCustomizationSyntax: {
              animationClip: { name: 'string', timeScale: 'number (negative = reverse)', startTime: 'number', endTime: 'number', loop: 'boolean', crossFadeSec: 'number' },
              boneOverrides: 'Record<boneName, { scale?, rotationDeg? }>',
              morphOverrides: 'Record<morphName, number | { keyframes?, audioDrive? }>',
              materialOverrides: 'Record<matOrNodeName, Partial<Webgl3dMaterial>>',
              hideNodes: 'string[]',
              attachToBone: 'Array<{ boneName, meshId?, vaultAssetId?, offset?, rotationDeg?, scale? }>',
              nodeEffects: 'Record<nodeName, { clothWave? }>',
              instancesGuard: 'max 3000 triangles for GPU-instanced .glb Vault assets',
            },
            selectedAssets: summaries,
          },
        }
      : {}),
  };

  const jsonString = JSON.stringify(contextObj, null, 2);
  const byteLength = measureUtf8Bytes(promptText);
  return {
    schemaVersion: 'omniflow-ai-master-context-v1',
    mode,
    vaultIncluded,
    assetCount: summaries.length,
    promptText,
    jsonString,
    byteLength,
    shouldPreferDownload: byteLength > AI_CONTEXT_CLIPBOARD_BYTE_THRESHOLD,
  };
}

