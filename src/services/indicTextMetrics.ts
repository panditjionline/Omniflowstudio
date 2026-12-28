/**
 * Shared Devanagari / Indic Script Typography Protection & Crisp Text Stroke Helpers.
 *
 * Detects Devanagari & Indic Unicode ranges (`\u0900-\u0DFF`) across all OmniFlow
 * Canvas2D text renderers (`motionThemes.ts`, `blueprint2dSceneEngine.ts`,
 * `blueprintCinematicFx.ts`) and provides:
 * - Automatic +18%..24% extra line-height & pill vertical breathing room so upper matras
 *   (`ि`, `ी`, `े`, `ै`, `ो`, `ौ`, `ं`, `ँ`) and lower matras (`ु`, `ू`, `ृ`) never touch
 *   or clip against pill borders or canvas edges.
 * - Safe `textBaseline` optical offset calculation.
 * - Crisp optional `strokeColor` / `strokeWidth` & auto-contrast text outline fallback
 *   rendered cleanly via `ctx.strokeText` BEFORE `ctx.fillText` with `lineJoin = 'round'`.
 */

/** Covers Devanagari (\u0900-\u097F) and all major Indic scripts (\u0980-\u0DFF). */
export const INDIC_UNICODE_REGEX = /[\u0900-\u0DFF]/;

/** Returns true if `text` contains any Devanagari or Indic script characters. */
export function hasIndicScript(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  return INDIC_UNICODE_REGEX.test(text);
}

export interface IndicVerticalMetrics {
  isIndic: boolean;
  /** Safe line height in px (+20% for Indic text). */
  lineHeight: number;
  /** Safe vertical pill/box padding in px (+22% for Indic text). */
  padY: number;
  /** Minimum pill height in px (+22% vertical breathing room for Indic text). */
  pillMinHeight: number;
  /** Safe optical vertical shift when using `textBaseline = 'middle'`. */
  middleBaselineOffsetY: number;
  /** Extra top/bottom guard margin in px to protect upper/lower matras from edge clipping. */
  matraGuardPx: number;
}

/**
 * Computes Devanagari/Indic-aware line-height, vertical pill padding, and baseline offsets.
 * Preserves exact Latin/ASCII metrics when no Indic characters are present.
 */
export function computeIndicVerticalMetrics(
  text: string | null | undefined,
  fontPx: number,
  options?: {
    baseLineHeightMult?: number;
    basePadY?: number;
    basePillHeightMult?: number;
  },
): IndicVerticalMetrics {
  const safeFontPx = Math.max(8, Number.isFinite(fontPx) ? fontPx : 16);
  const isIndic = hasIndicScript(text);
  const baseLineMult = options?.baseLineHeightMult ?? 1.26;
  const basePadY = options?.basePadY ?? Math.round(safeFontPx * 0.34);
  const basePillMult = options?.basePillHeightMult ?? 1.55;

  if (!isIndic) {
    return {
      isIndic: false,
      lineHeight: Math.round(safeFontPx * baseLineMult),
      padY: Math.round(basePadY),
      pillMinHeight: Math.round(safeFontPx * basePillMult),
      middleBaselineOffsetY: 0,
      matraGuardPx: 0,
    };
  }

  // +20% line-height and +22% vertical padding / pill breathing room for upper/lower matras
  const indicLineMult = baseLineMult * 1.2;
  const indicPillMult = Math.max(basePillMult * 1.22, 1.9);
  const matraGuardPx = Math.max(2, Math.round(safeFontPx * 0.1));
  const boostedPadY = Math.max(
    Math.ceil(basePadY * 1.22) + Math.max(2, Math.round(safeFontPx * 0.06)),
    Math.round(safeFontPx * 0.38),
  );

  return {
    isIndic: true,
    lineHeight: Math.round(safeFontPx * indicLineMult),
    padY: boostedPadY,
    pillMinHeight: Math.round(safeFontPx * indicPillMult),
    middleBaselineOffsetY: Math.round(safeFontPx * 0.03),
    matraGuardPx,
  };
}

/**
 * Parses a CSS hex or rgb/rgba color into approximate perceived luminance (0..1).
 * Returns null if the string cannot be parsed.
 */
export function estimateCssColorLuminance(color?: string | null): number | null {
  if (!color || typeof color !== 'string') return null;
  const trimmed = color.trim();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'none') return null;

  const hex3 = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const h = hex3[1];
    const r = parseInt(h[0] + h[0], 16);
    const g = parseInt(h[1] + h[1], 16);
    const b = parseInt(h[2] + h[2], 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  const hex6 = trimmed.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  if (hex6) {
    const h = hex6[1];
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  const rgb = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) {
    const r = Math.max(0, Math.min(255, Number(rgb[1])));
    const g = Math.max(0, Math.min(255, Number(rgb[2])));
    const b = Math.max(0, Math.min(255, Number(rgb[3])));
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  return null;
}

export interface ResolvedTextStrokeSpec {
  color: string;
  lineWidth: number;
}

/**
 * Resolves crisp text stroke outline configuration:
 * - Honors explicit `strokeColor` and `strokeWidth`.
 * - When `textOutline` (boolean or color string) or `highContrast` is enabled (or when
 *   `autoContrastOnBusyBg` is true and no solid backdrop is present), computes a crisp
 *   auto-contrast outline color opposing the text luminance.
 */
export function resolveTextStrokeSpec(opts: {
  fontPx: number;
  textColor?: string | null;
  strokeColor?: string | null;
  strokeWidth?: number;
  textOutline?: boolean | string;
  highContrast?: boolean;
  autoContrastOnBusyBg?: boolean;
}): ResolvedTextStrokeSpec | null {
  const safeFontPx = Math.max(8, Number.isFinite(opts.fontPx) ? opts.fontPx : 16);
  const explicitColor =
    typeof opts.strokeColor === 'string' &&
    opts.strokeColor.trim() &&
    opts.strokeColor.trim().toLowerCase() !== 'none' &&
    opts.strokeColor.trim().toLowerCase() !== 'transparent'
      ? opts.strokeColor.trim()
      : typeof opts.textOutline === 'string' &&
          opts.textOutline.trim() &&
          opts.textOutline.trim().toLowerCase() !== 'none'
        ? opts.textOutline.trim()
        : null;

  const wantsAutoOutline =
    opts.textOutline === true || opts.highContrast === true || opts.autoContrastOnBusyBg === true;

  if (!explicitColor && !wantsAutoOutline) {
    if (typeof opts.strokeWidth === 'number' && Number.isFinite(opts.strokeWidth) && opts.strokeWidth > 0) {
      // Explicit positive strokeWidth without strokeColor -> pick auto-contrast color
    } else {
      return null;
    }
  }

  const textLum = estimateCssColorLuminance(opts.textColor);
  const autoContrastColor =
    textLum !== null && textLum < 0.45 ? 'rgba(255, 255, 255, 0.90)' : 'rgba(6, 10, 22, 0.88)';

  let resolvedColor = explicitColor;
  let swappedLowContrast = false;
  if (!resolvedColor) {
    // Light text gets deep slate/ink outline; dark text gets crisp light halo outline
    resolvedColor = autoContrastColor;
  } else if (textLum !== null) {
    const explicitLum = estimateCssColorLuminance(resolvedColor);
    if (explicitLum !== null && Math.abs(textLum - explicitLum) < 0.22) {
      // Guard against muddy dark-on-dark (e.g. #451A03 + #05030F) or invisible light-on-light strokes
      resolvedColor = autoContrastColor;
      swappedLowContrast = true;
    }
  }

  const defaultWidth = Math.max(2.0, Math.min(6.0, Number((safeFontPx * 0.115).toFixed(2))));
  const maxSafeWidth = Math.max(
    1.5,
    Number((safeFontPx * (swappedLowContrast ? 0.14 : 0.16)).toFixed(2)),
  );
  const rawWidth =
    typeof opts.strokeWidth === 'number' && Number.isFinite(opts.strokeWidth) && opts.strokeWidth > 0
      ? Math.max(0.75, Math.min(12, opts.strokeWidth))
      : defaultWidth;
  const resolvedWidth = Math.min(rawWidth, maxSafeWidth);

  return {
    color: resolvedColor,
    lineWidth: resolvedWidth,
  };
}

/**
 * Draws crisp canvas text with optional round-join outline stroke drawn cleanly BEFORE fillText.
 * Preserves existing canvas fillStyle/strokeStyle/lineJoin/miterLimit state.
 */
export function drawCrispTextWithStroke(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth?: number,
  strokeSpec?: ResolvedTextStrokeSpec | null,
): void {
  const safeText = (text || '').normalize('NFC');
  if (!safeText) return;

  if (strokeSpec && strokeSpec.lineWidth > 0) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.miterLimit = 2;
    ctx.strokeStyle = strokeSpec.color;
    ctx.lineWidth = strokeSpec.lineWidth;
    if (maxWidth && maxWidth > 0) {
      ctx.strokeText(safeText, x, y, maxWidth);
    } else {
      ctx.strokeText(safeText, x, y);
    }
    ctx.restore();
  }

  if (maxWidth && maxWidth > 0) {
    ctx.fillText(safeText, x, y, maxWidth);
  } else {
    ctx.fillText(safeText, x, y);
  }
}

const TRAILING_CAPTION_CONNECTORS = new Set<string>([
  // Hindi postpositions, conjunctions, and pre-noun modifiers that read awkwardly when stranded at chunk/line end
  'का', 'के', 'की', 'को', 'में', 'पर', 'से', 'ने', 'तक', 'लिए', 'द्वारा',
  'और', 'या', 'व', 'तथा', 'कि', 'तो', 'भी', 'ही', 'जब', 'जहाँ', 'जैसे',
  'अगर', 'यदि', 'क्योंकि', 'लेकिन', 'मगर', 'परंतु',
  'एक', 'इस', 'उस', 'इन', 'उन', 'ये', 'वे', 'हर', 'कुछ', 'कई',
  'अपना', 'अपनी', 'अपने', 'मेरा', 'मेरी', 'मेरे', 'तेरा', 'तेरी', 'तेरे',
  'इसका', 'इसकी', 'इसके', 'उसका', 'उसकी', 'उसके', 'उनका', 'उनकी', 'उनके',
  // Common English dangling articles/prepositions/conjunctions
  'a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'and', 'or', 'but', 'with', 'by', 'from',
]);

export function isTrailingCaptionConnectorToken(rawText: string): boolean {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return false;
  // Explicit sentence/clause punctuation is an intentional boundary — never override it
  if (/[।.?!,;—–:]$/.test(trimmed)) return false;
  const cleaned = trimmed.replace(/^["'“”‘’(\[]+|["'“”‘’)\]]+$/g, '').toLowerCase();
  return TRAILING_CAPTION_CONNECTORS.has(cleaned);
}

export function chooseBalancedCaptionLineSplitIndex(
  items: Array<{ text: string; w: number }>,
  innerMaxW: number,
  gapPx: number,
): number {
  if (items.length <= 1) return items.length;
  let bestSplit = Math.ceil(items.length / 2);
  let bestScore = Infinity;
  const anyFitsBoth = items.some((_, s) => {
    if (s <= 0 || s >= items.length) return false;
    const w1 = items.slice(0, s).reduce((a, b) => a + b.w, 0) + Math.max(0, s - 1) * gapPx;
    const w2 = items.slice(s).reduce((a, b) => a + b.w, 0) + Math.max(0, items.length - s - 1) * gapPx;
    return w1 <= innerMaxW && w2 <= innerMaxW;
  });
  for (let s = 1; s < items.length; s++) {
    const l1 = items.slice(0, s);
    const l2 = items.slice(s);
    const w1 = l1.reduce((a, b) => a + b.w, 0) + Math.max(0, l1.length - 1) * gapPx;
    const w2 = l2.reduce((a, b) => a + b.w, 0) + Math.max(0, l2.length - 1) * gapPx;
    const mx = Math.max(w1, w2);
    if (anyFitsBoth && mx > innerMaxW) continue;
    let penalty = 0;
    const endToken = l1[l1.length - 1]?.text || '';
    if (isTrailingCaptionConnectorToken(endToken)) {
      penalty += Math.max(80, innerMaxW * 0.55);
    }
    if (items.length >= 4 && (l1.length === 1 || l2.length === 1)) {
      penalty += Math.max(24, innerMaxW * 0.14);
    }
    const score = mx + penalty;
    if (score < bestScore) {
      bestScore = score;
      bestSplit = s;
    }
  }
  return bestSplit;
}

