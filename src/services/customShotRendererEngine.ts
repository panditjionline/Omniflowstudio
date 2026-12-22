/**
 * OmniFlow Per-Shot Generative Cinema Canvas Engine
 *
 * Generates self-contained, error-proof 60fps JavaScript Canvas render functions:
 *   renderCustomShot(ctx, progress, width, height)
 * matched to every shot's exact narration, visual meaning, and active (built-in or custom) style.
 *
 * Strict Cinema Art-Direction Standards:
 * - Minimum 4 parallax depth layers (atmospheric gradient + style particles + focal hero + foreground bokeh)
 * - Additive volumetric light rays (globalCompositeOperation = 'lighter')
 * - Metallic gold/bronze/copper radial gradients & soft rim lighting
 * - Smooth easeInOutSine camera dolly & parallax motion at 60fps
 * - ZERO childish stick figures, cartoon faces, thick black outlines, flat clip-art, or rectangular boxes
 * - Strict diversity cap: never repeats the exact same scene archetype more than twice per video
 */

import { CreatorBrandProfile, VisualPresetId } from '../data/creatorPresets';
import {
  CinemaVisualStylePreset,
  getCinemaStyleById,
  parseCustomArtDirectionNote,
  resolveEffectiveCinemaStyle,
} from './cinemaStyleStore';
import {
  BlueprintCharacterSpec,
  buildAutoSyncedStoryboardFromNarration,
  CustomShotMotionDirection,
  CustomShotVisualDirective,
  NormalizedStoryboardDoc,
  StoryboardSceneItem,
  validateAndRepairStoryboardJson,
} from './mp4DirectorService';
import { enrichStoryboardWithMasterBlueprint } from './masterBlueprintAiEngine';
import { FreeHindiVoiceId } from './ttsService';

export type CinemaShotArchetypeId =
  | 'myth_vs_reality_card'
  | 'gemstone_callout_card'
  | 'rule_checklist_card'
  | 'comparison_verdict_card'
  | 'key_takeaway_callout'
  | 'copper_pot_sun_offering'
  | 'peepal_diya_shrine'
  | 'golden_diamond_kundli'
  | 'flowing_sacred_river'
  | 'luxury_growth_curve'
  | 'cosmic_time_wheel'
  | 'meditating_sage_aura'
  | 'lotus_tilak_awakening'
  | 'celestial_saturn_rings'
  | 'temple_sanctum_rays'
  | 'mountain_breakthrough_peak'
  | 'neural_knowledge_constellation'
  | 'myth_shatter_prism'
  | 'sacred_kalash_prosperity'
  | 'golden_compass_target'
  | 'ascending_light_staircase'
  | 'sacred_gemstone_aura';

export interface ShotVisualCardData {
  kickerTag: string;
  headline: string;
  leftLabel: string;
  leftText: string;
  rightLabel: string;
  rightText: string;
  items: string[];
  badgeWord: string;
  gemAccent: string;
  motionDirection?: CustomShotMotionDirection;
  customAccent?: string;
}

export const STRUCTURED_CARD_ARCHETYPES: ReadonlySet<CinemaShotArchetypeId> = new Set<CinemaShotArchetypeId>([
  'myth_vs_reality_card',
  'gemstone_callout_card',
  'rule_checklist_card',
  'comparison_verdict_card',
  'key_takeaway_callout',
]);

export interface GeneratedCustomShotResult {
  code: string;
  archetype: CinemaShotArchetypeId;
  label: string;
  styleId: string;
  seed: number;
}

export const ARCHETYPE_LABELS: Record<CinemaShotArchetypeId, string> = {
  myth_vs_reality_card: '2.5D Myth vs Reality Card (❌ / ✅)',
  gemstone_callout_card: '2.5D Gemstone / Item Callout Card',
  rule_checklist_card: '2.5D Numbered Rules & Upay Checklist',
  comparison_verdict_card: '2.5D Cause → Effect Verdict Card',
  key_takeaway_callout: '2.5D Editorial Key Takeaway Spotlight',
  copper_pot_sun_offering: 'Copper Kalash Surya Arghya',
  peepal_diya_shrine: 'Peepal Tree & Brass Diya',
  golden_diamond_kundli: 'Golden Diamond Vedic Kundli',
  flowing_sacred_river: 'Flowing Sacred River & Lamps',
  luxury_growth_curve: '3D Exponential Wealth Curve',
  cosmic_time_wheel: 'Golden Cosmic Time Wheel',
  meditating_sage_aura: 'Rim-Lit Meditating Sage Aura',
  lotus_tilak_awakening: 'Unfolding Golden Lotus',
  celestial_saturn_rings: 'Volumetric Ringed Saturn',
  temple_sanctum_rays: 'Temple Sanctum Light Rays',
  mountain_breakthrough_peak: 'Volumetric Summit Sunrise',
  neural_knowledge_constellation: '3D Holographic Knowledge Web',
  myth_shatter_prism: 'Volumetric Truth Prism',
  sacred_kalash_prosperity: 'Metallic Copper-Gold Kalash',
  golden_compass_target: 'Golden Compass & Focus Target',
  ascending_light_staircase: 'Ascending Golden Light Staircase',
  sacred_gemstone_aura: 'Faceted Gemstone & Planetary Aura',
};

const ALL_ARCHETYPES: CinemaShotArchetypeId[] = [
  'myth_vs_reality_card',
  'gemstone_callout_card',
  'rule_checklist_card',
  'comparison_verdict_card',
  'key_takeaway_callout',
  'golden_diamond_kundli',
  'copper_pot_sun_offering',
  'peepal_diya_shrine',
  'mountain_breakthrough_peak',
  'flowing_sacred_river',
  'luxury_growth_curve',
  'celestial_saturn_rings',
  'meditating_sage_aura',
  'ascending_light_staircase',
  'neural_knowledge_constellation',
  'temple_sanctum_rays',
  'sacred_gemstone_aura',
  'cosmic_time_wheel',
  'myth_shatter_prism',
  'sacred_kalash_prosperity',
  'golden_compass_target',
  'lotus_tilak_awakening',
];

// Distinct per-category 2D/2.5D rotations across ALL 7 Visual Theme Presets
// (prioritizing rich Myth/Warning, 3-Point/Comparison, and Rule/Takeaway cards instead of generic network/compass loops)
const GENERAL_SHORTS_ROTATION: CinemaShotArchetypeId[] = [
  'myth_vs_reality_card',
  'rule_checklist_card',
  'comparison_verdict_card',
  'key_takeaway_callout',
  'ascending_light_staircase',
  'mountain_breakthrough_peak',
];

const EDUCATIONAL_ROTATION: CinemaShotArchetypeId[] = [
  'rule_checklist_card',
  'comparison_verdict_card',
  'myth_vs_reality_card',
  'key_takeaway_callout',
  'gemstone_callout_card',
  'luxury_growth_curve',
];

const STORYTELLING_ROTATION: CinemaShotArchetypeId[] = [
  'key_takeaway_callout',
  'myth_vs_reality_card',
  'comparison_verdict_card',
  'flowing_sacred_river',
  'rule_checklist_card',
  'mountain_breakthrough_peak',
];

const VEDIC_ROTATION: CinemaShotArchetypeId[] = [
  'myth_vs_reality_card',
  'golden_diamond_kundli',
  'gemstone_callout_card',
  'rule_checklist_card',
  'comparison_verdict_card',
  'copper_pot_sun_offering',
  'key_takeaway_callout',
  'peepal_diya_shrine',
  'lotus_tilak_awakening',
  'sacred_kalash_prosperity',
];

const FINANCE_ROTATION: CinemaShotArchetypeId[] = [
  'comparison_verdict_card',
  'luxury_growth_curve',
  'rule_checklist_card',
  'myth_vs_reality_card',
  'key_takeaway_callout',
  'ascending_light_staircase',
];

const MOTIVATION_ROTATION: CinemaShotArchetypeId[] = [
  'myth_vs_reality_card',
  'key_takeaway_callout',
  'rule_checklist_card',
  'comparison_verdict_card',
  'mountain_breakthrough_peak',
  'ascending_light_staircase',
];

const CUSTOM_STUDIO_ROTATION: CinemaShotArchetypeId[] = [
  'myth_vs_reality_card',
  'rule_checklist_card',
  'comparison_verdict_card',
  'key_takeaway_callout',
  'gemstone_callout_card',
];

const FORBIDDEN_CUSTOM_SHOT_PATTERNS: RegExp[] = [
  /\b(window|document|globalThis|self|top|parent|frames|location|navigator|history)\b/,
  /\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|Worker)\b/,
  /\b(localStorage|sessionStorage|indexedDB|caches|cookie)\b/,
  /\b(eval|Function|Proxy|Reflect|process|require|module|exports)\b/,
  /\b(alert|confirm|prompt|open|close|postMessage|setTimeout|setInterval|requestAnimationFrame)\b/,
  /\b(__proto__|prototype|constructor)\b/,
  /(?:https?:\/\/|data:|blob:|javascript:|\bnew\s+Image\b|\bdrawImage\b)/i,
  /(?:while\s*\(\s*true\s*\)|for\s*\(\s*;\s*;\s*\))/,
];

export interface CustomShotRuntimePalette {
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
  bgTop: string;
  bgBottom: string;
  isDark: boolean;
}

type CompiledShotFn = (
  ctx: CanvasRenderingContext2D,
  progress: number,
  width: number,
  height: number,
  time?: number,
  audioLevel?: number,
  palette?: CustomShotRuntimePalette,
) => void;

const compiledShotCache = new Map<string, CompiledShotFn | null>();

function hashCodeString(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${str.length}_${(h >>> 0).toString(36)}`;
}

function sanitizeCardDisplayText(raw: string, maxChars = 72): string {
  const cleaned = String(raw || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b(?:javascript|data|blob):[^\s]*/gi, '')
    .replace(/\[\s*(?:female|male|pause|thoughtful)\s*\]/gi, ' ')
    .replace(/<break\b[^>]*\/?>/gi, ' ')
    .replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=[\s).,!?]|$)/g, '$1$2')
    .replace(/[*`~#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;
  const cut = cleaned.slice(0, maxChars - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxChars * 0.55 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function encodeSandboxSafeJsonString(val: string): string {
  return JSON.stringify(val).replace(/[A-Za-z]/g, (ch) =>
    `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

function serializeSandboxSafeCardData(card: ShotVisualCardData): string {
  const safeItems = card.items.slice(0, 3).map((item) => encodeSandboxSafeJsonString(item));
  const safeMotion =
    card.motionDirection === 'slide_up' ||
    card.motionDirection === 'slide_left' ||
    card.motionDirection === 'zoom_pop' ||
    card.motionDirection === 'stagger_reveal'
      ? card.motionDirection
      : 'auto';
  const safeCustomAccent =
    typeof card.customAccent === 'string' && /^#[0-9a-f]{6}$/i.test(card.customAccent.trim())
      ? card.customAccent.trim().toUpperCase()
      : '';
  return `{` +
    `kickerTag:${encodeSandboxSafeJsonString(card.kickerTag)},` +
    `headline:${encodeSandboxSafeJsonString(card.headline)},` +
    `leftLabel:${encodeSandboxSafeJsonString(card.leftLabel)},` +
    `leftText:${encodeSandboxSafeJsonString(card.leftText)},` +
    `rightLabel:${encodeSandboxSafeJsonString(card.rightLabel)},` +
    `rightText:${encodeSandboxSafeJsonString(card.rightText)},` +
    `items:[${safeItems.join(',')}],` +
    `badgeWord:${encodeSandboxSafeJsonString(card.badgeWord)},` +
    `gemAccent:${JSON.stringify(card.gemAccent || '#F59E0B')},` +
    `motionDir:${JSON.stringify(safeMotion)},` +
    `customAccent:${JSON.stringify(safeCustomAccent)}` +
    `}`;
}

/**
 * Parses optional inline Custom Mode directives from a script line/clause:
 *   [card: myth] [badge: सावधान] [title: ...] [points: A | B | C] [highlight: ...] [motion: slide_left] [accent: #14B8A6]
 * Strips the directive brackets from spoken narration so voiceover & captions stay 100% clean.
 */
export function parseInlineScriptDirectives(rawText: string): {
  cleanText: string;
  directive?: CustomShotVisualDirective;
} {
  let working = String(rawText || '');
  const directive: CustomShotVisualDirective = {};
  let foundAny = false;

  const extractTag = (pattern: RegExp, onMatch: (val: string) => void) => {
    working = working.replace(pattern, (_full, captured: string) => {
      const val = String(captured || '').trim();
      if (val) {
        foundAny = true;
        onMatch(val);
      }
      return ' ';
    });
  };

  extractTag(/\[\s*(?:card|layout|anim|animation)\s*:\s*([^\]]+)\]/gi, (val) => {
    directive.rawAnimationName = val;
    const norm = val.toLowerCase();
    if (/(myth|warn|warning|question|alert|bust|wrong|false|danger)/.test(norm)) {
      directive.layout = 'myth_warning';
    } else if (/(multi|point|bullet|list|step|3|three|checklist|items|numbered)/.test(norm)) {
      directive.layout = 'multi_point';
    } else if (/(compar|cause|effect|before|after|split|verdict|versus)/.test(norm)) {
      directive.layout = 'comparison';
    } else if (/(gem|ratna|product|callout|diagram|feature)/.test(norm)) {
      directive.layout = 'gemstone_callout';
    } else if (/(rule|takeaway|summary|quote|statement|key|spotlight|lesson)/.test(norm)) {
      directive.layout = 'rule_takeaway';
    }
  });
  extractTag(/\[\s*(?:badge|tag|label)\s*:\s*([^\]]+)\]/gi, (val) => {
    directive.badge = val;
  });
  extractTag(/\[\s*(?:title|headline|heading)\s*:\s*([^\]]+)\]/gi, (val) => {
    directive.cardTitle = val;
  });
  extractTag(/\[\s*(?:points|items|bullets|list)\s*:\s*([^\]]+)\]/gi, (val) => {
    const parts = val
      .split(/\s*[|;]\s*/)
      .map((p) => p.trim())
      .filter(Boolean)
      .slice(0, 3);
    if (parts.length > 0) directive.items = parts;
  });
  extractTag(/\[\s*(?:left|before|wrong)\s*:\s*([^\]]+)\]/gi, (val) => {
    directive.leftText = val;
  });
  extractTag(/\[\s*(?:right|after|truth)\s*:\s*([^\]]+)\]/gi, (val) => {
    directive.rightText = val;
  });
  extractTag(/\[\s*(?:highlight|callout)\s*:\s*([^\]]+)\]/gi, (val) => {
    directive.highlightCallout = val;
  });
  extractTag(/\[\s*(?:motion|dir|direction)\s*:\s*([^\]]+)\]/gi, (val) => {
    const norm = val.toLowerCase().replace(/[\s-]+/g, '_');
    if (norm.includes('left') || norm.includes('right') || norm.includes('horiz')) {
      directive.motionDirection = 'slide_left';
    } else if (norm.includes('up') || norm.includes('rise') || norm.includes('vert')) {
      directive.motionDirection = 'slide_up';
    } else if (norm.includes('zoom') || norm.includes('pop') || norm.includes('slam')) {
      directive.motionDirection = 'zoom_pop';
    } else if (norm.includes('stagger') || norm.includes('step') || norm.includes('list')) {
      directive.motionDirection = 'stagger_reveal';
    } else {
      directive.motionDirection = 'auto';
    }
  });
  extractTag(/\[\s*(?:accent|color)\s*:\s*(#[0-9a-f]{3,6})\s*\]/gi, (val) => {
    if (/^#[0-9a-f]{3}$/i.test(val)) {
      directive.accentColor = `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`.toUpperCase();
    } else if (/^#[0-9a-f]{6}$/i.test(val)) {
      directive.accentColor = val.toUpperCase();
    }
  });

  const cleanText = working.replace(/\s+/g, ' ').trim();
  return {
    cleanText,
    directive: foundAny ? directive : undefined,
  };
}

/**
 * Safely maps ANY structured or unstructured/unexpected custom animation directive
 * (from script tags, BYOK JSON, or Free API responses) to a valid deterministic 2D card archetype.
 * Never returns null or crashes on unknown animation names.
 */
export function resolveCustomDirectiveArchetype(
  directive: CustomShotVisualDirective | undefined,
  fallbackText = '',
): CinemaShotArchetypeId | null {
  if (!directive) return null;
  const rawName = `${directive.layout || ''} ${directive.rawAnimationName || ''}`.trim().toLowerCase();

  if (rawName) {
    if (/(myth|warn|warning|question|alert|bust|wrong|false|danger|mistake|truth|vs)/.test(rawName)) {
      return 'myth_vs_reality_card';
    }
    if (/(multi|point|bullet|list|step|3|three|checklist|items|numbered)/.test(rawName)) {
      return 'rule_checklist_card';
    }
    if (/(compar|cause|effect|before|after|split|verdict|versus|stat|chart|growth|outcome)/.test(rawName)) {
      return 'comparison_verdict_card';
    }
    if (/(gem|ratna|item|product|callout|diagram|label|anatomy|feature|pointer)/.test(rawName)) {
      return 'gemstone_callout_card';
    }
    if (/(rule_takeaway|takeaway|summary|quote|statement|key|spotlight|headline|hook|secret|lesson|rule|tip)/.test(rawName)) {
      return Array.isArray(directive.items) && directive.items.length >= 2
        ? 'rule_checklist_card'
        : 'key_takeaway_callout';
    }
  }

  // Fallback inference from directive payload fields when rawAnimationName is unstructured/unknown
  if (Array.isArray(directive.items) && directive.items.length >= 2) {
    return 'rule_checklist_card';
  }
  if (directive.leftText && directive.rightText) {
    return 'comparison_verdict_card';
  }
  if (directive.highlightCallout || directive.cardTitle || directive.badge) {
    const semantic = matchSemanticHindiSceneCandidates(fallbackText);
    const structuredFallback = semantic.find((id) => STRUCTURED_CARD_ARCHETYPES.has(id));
    return structuredFallback || 'key_takeaway_callout';
  }

  // Completely unknown rawAnimationName with no payload -> safely pick best matching 2D card
  if (rawName && rawName !== 'auto') {
    const semantic = matchSemanticHindiSceneCandidates(fallbackText);
    const structuredFallback = semantic.find((id) => STRUCTURED_CARD_ARCHETYPES.has(id));
    return structuredFallback || 'key_takeaway_callout';
  }

  return null;
}

/**
 * Extracts crisp, script-driven visual labels, myth/reality splits, gemstone callouts,
 * numbered rule beats, and cause→effect takeaways directly from each shot's narration/caption.
 */
export function extractShotVisualCardData(
  scene: Pick<StoryboardSceneItem, 'narration' | 'caption' | 'title' | 'kicker' | 'visual' | 'customAnim'>,
  archetype: CinemaShotArchetypeId,
  style?: CinemaVisualStylePreset,
): ShotVisualCardData {
  const directive = scene.customAnim?.customDirective;
  const customNoteHints =
    style && !style.isBuiltIn
      ? parseCustomArtDirectionNote(style.artDirectionNote, style.atmosphere, style.cameraMotion)
      : null;
  const rawNarration = sanitizeCardDisplayText(scene.narration || scene.caption || '', 190);
  const rawTitle = sanitizeCardDisplayText(
    directive?.cardTitle || scene.title || customNoteHints?.cardTitle || '',
    44,
  );
  const isHindi = /[\u0900-\u097F]/.test(
    `${rawNarration} ${rawTitle} ${directive?.badge || customNoteHints?.badge || ''}`,
  );
  const lower = `${rawNarration} ${rawTitle} ${scene.visual || ''}`.toLowerCase();

  // Detect gemstone/sacred-item color & badge word
  let gemAccent =
    typeof directive?.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(directive.accentColor.trim())
      ? directive.accentColor.trim().toUpperCase()
      : '#F59E0B';
  let gemBadge = isHindi ? 'रत्न' : 'GEM';
  if (/(नीलम|neelam|blue\s*sapphire|sapphire)/i.test(lower)) {
    gemAccent = '#3B82F6';
    gemBadge = isHindi ? 'नीलम' : 'NEELAM';
  } else if (/(पुखराज|pukhraj|yellow\s*sapphire|topaz)/i.test(lower)) {
    gemAccent = '#FACC15';
    gemBadge = isHindi ? 'पुखराज' : 'PUKHRAJ';
  } else if (/(पन्ना|panna|emerald)/i.test(lower)) {
    gemAccent = '#10B981';
    gemBadge = isHindi ? 'पन्ना' : 'PANNA';
  } else if (/(माणिक्य|माणिक|manikya|ruby)/i.test(lower)) {
    gemAccent = '#EF4444';
    gemBadge = isHindi ? 'माणिक्य' : 'RUBY';
  } else if (/(मूंगा|moonga|coral)/i.test(lower)) {
    gemAccent = '#F97316';
    gemBadge = isHindi ? 'मूंगा' : 'CORAL';
  } else if (/(मोती|moti|pearl)/i.test(lower)) {
    gemAccent = '#E2E8F0';
    gemBadge = isHindi ? 'मोती' : 'PEARL';
  } else if (/(हीरा|diamond)/i.test(lower)) {
    gemAccent = '#93C5FD';
    gemBadge = isHindi ? 'हीरा' : 'DIAMOND';
  } else if (/(गोमेद|gomed|hessonite)/i.test(lower)) {
    gemAccent = '#D97706';
    gemBadge = isHindi ? 'गोमेद' : 'GOMED';
  } else if (/(रुद्राक्ष|rudraksha)/i.test(lower)) {
    gemAccent = '#EA580C';
    gemBadge = isHindi ? 'रुद्राक्ष' : 'RUDRAKSHA';
  }

  // Split narration into clean semantic clauses
  const rawClauses = rawNarration
    .split(/(?:[।?!;—–]+|\s+-\s+|\s*,\s*)/)
    .map((c) => sanitizeCardDisplayText(c, 64))
    .filter((c) => c.length >= 4);

  const words = rawNarration.split(/\s+/).filter(Boolean);
  const splitHalf = (): [string, string] => {
    if (rawClauses.length >= 2) {
      return [rawClauses[0], rawClauses.slice(1).join(' — ')];
    }
    if (words.length >= 6) {
      const mid = Math.ceil(words.length / 2);
      return [
        sanitizeCardDisplayText(words.slice(0, mid).join(' '), 58),
        sanitizeCardDisplayText(words.slice(mid).join(' '), 58),
      ];
    }
    return [
      sanitizeCardDisplayText(rawNarration || rawTitle, 56),
      isHindi ? 'सही ज्ञान और अनुशासन ही असली उपाय है' : 'Clarity and disciplined practice bring real results',
    ];
  };

  // Contrast split for Myth vs Reality
  let leftText = '';
  let rightText = '';
  const contrastMatch = rawNarration.match(
    /^(.*?)[\s,।—–-]+(लेकिन|बल्कि|जबकि|परंतु|मगर|बनाम|असली\s*सच|पर\s*सच|but|instead|actually|whereas|vs\.?)\s+(.*)$/i,
  );
  if (contrastMatch && contrastMatch[1].trim().length >= 5 && contrastMatch[3].trim().length >= 5) {
    leftText = sanitizeCardDisplayText(contrastMatch[1], 56);
    rightText = sanitizeCardDisplayText(contrastMatch[3], 56);
  } else if (archetype === 'comparison_verdict_card') {
    const causeMatch = rawNarration.match(
      /^(.*?)[\s,।—–-]+(तो|इसलिए|जिससे|क्योंकि|फलस्वरूप|परिणाम|असर|so|because|leads\s+to|results?\s+in)\s+(.*)$/i,
    );
    if (causeMatch && causeMatch[1].trim().length >= 5 && causeMatch[3].trim().length >= 5) {
      leftText = sanitizeCardDisplayText(causeMatch[1], 56);
      rightText = sanitizeCardDisplayText(causeMatch[3], 56);
    } else {
      [leftText, rightText] = splitHalf();
    }
  } else {
    [leftText, rightText] = splitHalf();
  }

  // Never split a single sentence into broken numbered fragments inside checklist/bullet cards.
  // Only populate multi-item arrays when explicit self-contained items are supplied via directive.
  const explicitDirectiveList = (directive?.items || [])
    .map((it) => sanitizeCardDisplayText(it, 64))
    .filter((it) => it.length >= 4);
  let items: string[] = [];
  if (explicitDirectiveList.length >= 2) {
    items = explicitDirectiveList.slice(0, 3);
  } else {
    const cleanSingle = sanitizeCardDisplayText(rawNarration || rawTitle, 72);
    items = cleanSingle
      ? [cleanSingle]
      : isHindi
        ? ['सही विधि का पालन करें', 'कुंडली और ग्रह स्थिति समझें', 'निरंतर सकारात्मक अभ्यास']
        : ['Follow the authentic method', 'Verify alignment & timing', 'Stay consistent daily'];
  }

  // Short focused headline for top of structured card
  const headline = sanitizeCardDisplayText(
    directive?.cardTitle ||
      directive?.highlightCallout ||
      (rawClauses[0] && rawClauses[0].length <= 42
        ? rawClauses[0]
        : rawTitle && !/^(shot|scene|शॉट)\s*\d+/i.test(rawTitle)
          ? rawTitle
          : words.slice(0, Math.min(6, words.length)).join(' ')),
    42,
  ) || (isHindi ? 'विशेष मार्गदर्शन' : 'Key Insight');

  // Archetype-specific labels
  let kickerTag = isHindi ? 'मुख्य संदेश' : 'KEY TAKEAWAY';
  let leftLabel = isHindi ? 'मिथक / भ्रम' : 'MYTH';
  let rightLabel = isHindi ? 'असली सच' : 'REALITY';
  let badgeWord = isHindi ? 'सार' : 'KEY';

  if (archetype === 'myth_vs_reality_card') {
    kickerTag = isHindi ? 'मिथक बनाम सच' : 'MYTH VS REALITY';
    leftLabel = isHindi ? 'गलत धारणा' : 'MYTH';
    rightLabel = isHindi ? 'सच्चाई' : 'REALITY';
    badgeWord = isHindi ? 'सत्य' : 'FACT';
  } else if (archetype === 'gemstone_callout_card') {
    kickerTag = isHindi ? 'रत्न एवं ऊर्जा विश्लेषण' : 'GEMSTONE ANALYSIS';
    badgeWord = gemBadge;
    items = items.slice(0, 3).map((it) => sanitizeCardDisplayText(it, 34));
    while (items.length < 3) {
      items.push(
        items.length === 1
          ? isHindi
            ? 'कुंडली मिलान आवश्यक'
            : 'Chart verification needed'
          : isHindi
            ? 'शुद्धता और सही मुहूर्त'
            : 'Purity & right timing',
      );
    }
  } else if (archetype === 'rule_checklist_card') {
    const ruleMatch = rawNarration.match(/(पहला|दूसरा|तीसरा|चौथा|पाँचवाँ)\s*(नियम|उपाय|कदम|तथ्य)/);
    kickerTag = ruleMatch
      ? `${ruleMatch[1]} ${ruleMatch[2]}`
      : isHindi
        ? 'सही नियम और उपाय'
        : 'ACTION RULES';
    badgeWord = isHindi ? 'नियम' : 'STEP';
  } else if (archetype === 'comparison_verdict_card') {
    kickerTag = isHindi ? 'कारण और परिणाम' : 'CAUSE → EFFECT';
    leftLabel = isHindi ? 'कारण / कर्म' : 'CAUSE';
    rightLabel = isHindi ? 'परिणाम / प्रभाव' : 'EFFECT';
    badgeWord = isHindi ? 'फल' : 'RESULT';
  } else if (archetype === 'key_takeaway_callout') {
    kickerTag = isHindi ? 'याद रखने योग्य बात' : 'KEY TAKEAWAY';
    badgeWord = isHindi ? 'ज्ञान' : 'INSIGHT';
  }

  // Apply Custom Visual Style art-direction cues as clean defaults (without overriding per-shot directives)
  if (customNoteHints) {
    if (!directive?.badge && customNoteHints.badge) {
      kickerTag = sanitizeCardDisplayText(customNoteHints.badge, 32);
      badgeWord = sanitizeCardDisplayText(customNoteHints.badge, 14);
    }
    if (!directive?.leftLabel && customNoteHints.leftLabel) {
      leftLabel = sanitizeCardDisplayText(customNoteHints.leftLabel, 24);
    }
    if (!directive?.rightLabel && customNoteHints.rightLabel) {
      rightLabel = sanitizeCardDisplayText(customNoteHints.rightLabel, 24);
    }
    if ((!directive?.items || directive.items.length === 0) && customNoteHints.items && customNoteHints.items.length > 0 && rawClauses.length < 2) {
      items = customNoteHints.items
        .map((it) => sanitizeCardDisplayText(it, 48))
        .filter(Boolean)
        .slice(0, 3);
    }
    if (!directive?.highlightCallout && customNoteHints.highlightCallout && items.length < 2) {
      const hi = sanitizeCardDisplayText(customNoteHints.highlightCallout, 48);
      if (hi && !items.includes(hi)) items.push(hi);
    }
  }

  // Apply explicit Custom Mode / Free API directive overrides cleanly
  if (directive) {
    if (directive.badge) {
      kickerTag = sanitizeCardDisplayText(directive.badge, 32);
      badgeWord = sanitizeCardDisplayText(directive.badge, 14);
    }
    if (directive.leftLabel) leftLabel = sanitizeCardDisplayText(directive.leftLabel, 24);
    if (directive.leftText) leftText = sanitizeCardDisplayText(directive.leftText, 58);
    if (directive.rightLabel) rightLabel = sanitizeCardDisplayText(directive.rightLabel, 24);
    if (directive.rightText) rightText = sanitizeCardDisplayText(directive.rightText, 58);
    if (Array.isArray(directive.items) && directive.items.length > 0) {
      items = directive.items
        .map((it) => sanitizeCardDisplayText(it, 48))
        .filter(Boolean)
        .slice(0, 3);
    }
    if (directive.highlightCallout && items.length < 3) {
      const hi = sanitizeCardDisplayText(directive.highlightCallout, 48);
      if (hi && !items.includes(hi)) items.unshift(hi);
      items = items.slice(0, 3);
    }
  }

  // Guarantee zero empty/placeholder text fields on any structured 2D card
  const safeHeadline =
    headline ||
    sanitizeCardDisplayText(rawNarration || rawTitle, 42) ||
    (isHindi ? 'विशेष मार्गदर्शन' : 'Key Insight');
  const safeItems = items.filter((x) => x && x.trim().length > 0).slice(0, 3);
  if (safeItems.length === 0) {
    safeItems.push(safeHeadline);
  }
  const safeLeftText =
    leftText ||
    safeItems[0] ||
    (isHindi ? 'सही समझ से शुरुआत करें' : 'Start with clear understanding');
  const safeRightText =
    rightText ||
    safeItems[safeItems.length - 1] ||
    safeHeadline;

  return {
    kickerTag: kickerTag || (isHindi ? 'मुख्य संदेश' : 'KEY INSIGHT'),
    headline: safeHeadline,
    leftLabel: leftLabel || (isHindi ? 'पहला पक्ष' : 'BEFORE'),
    leftText: safeLeftText,
    rightLabel: rightLabel || (isHindi ? 'निष्कर्ष' : 'AFTER'),
    rightText: safeRightText,
    items: safeItems,
    badgeWord: badgeWord || (isHindi ? 'सार' : 'KEY'),
    gemAccent,
    motionDirection:
      directive?.motionDirection && directive.motionDirection !== 'auto'
        ? directive.motionDirection
        : customNoteHints?.motionDirection || 'auto',
    customAccent:
      typeof directive?.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(directive.accentColor.trim())
        ? directive.accentColor.trim().toUpperCase()
        : undefined,
  };
}

/**
 * Extracts ordered semantic cinema scene candidates from Hindi/Hinglish/English narration or title text.
 * Maps real domain keywords directly to matching 2D/2.5D structured cards & 4-layer cinema scenes
 * before any shotIndex rotation.
 */
function matchSemanticHindiSceneCandidates(text: string): CinemaShotArchetypeId[] {
  const lower = text.toLowerCase();
  const matched: CinemaShotArchetypeId[] = [];
  const pushUnique = (id: CinemaShotArchetypeId) => {
    if (!matched.includes(id)) matched.push(id);
  };

  // 0A. Myth vs Reality / Mistake / Contrast -> 2.5D Myth vs Reality Card (❌ / ✅ + animated golden arrow)
  if (
    /(मिथक|भ्रम|गलत|गलती|सच्चाई|बनाम|असली\s*सच|झूठ|अफवाह|अधिकतर\s*लोग|ज़्यादातर\s*लोग|बल्कि|जबकि|\bmyth\b|\breality\b|\bmistake\b|\bfalse\b|\bwrong\b|\bvs\b|\bactually\b|\btruth\b|\billusion\b)/i.test(
      lower,
    )
  ) {
    pushUnique('myth_vs_reality_card');
    pushUnique('myth_shatter_prism');
  }

  // 0B. Gemstones / Ratna / Rudraksha / Yantra -> 2.5D Gemstone Callout Card with animated pointer arrows
  if (
    /(रत्न|हीरा|नीलम|पुखराज|माणिक्य|माणिक|पन्ना|मोती|मूंगा|गोमेद|लहसुनिया|अंगूठी|नवरत्न|रुद्राक्ष|यंत्र|\bgem(stone)?s?\b|\bstone\b|\bring\b|\bdiamond\b|\bsapphire\b|\bruby\b|\bemerald\b|\btopaz\b|\bratna\b|\bneelam\b|\bpukhraj\b|\bmanikya\b|\bpanna\b|\bmoonga\b|\brudraksha\b|\byantra\b)/i.test(
      lower,
    )
  ) {
    pushUnique('gemstone_callout_card');
    pushUnique('sacred_gemstone_aura');
  }

  // 0C. Single-sentence rule/tip callout -> clean editorial spotlight (NEVER force single sentence into broken 1/2/3 checklist)
  if (
    /(पहला\s*नियम|दूसरा\s*नियम|तीसरा\s*नियम|नियम|तरीका|सुझाव|टिप्स|बातें|सावधानी|उपाय|चरण|\brule(s)?\b|\btip(s)?\b|\bstep\s*\d|\bremedy\b|\bguidelines?\b)/i.test(
      lower,
    )
  ) {
    pushUnique('key_takeaway_callout');
  }

  // 0D. Cause → Effect / Result / Impact / Comparison -> 2.5D Comparison Verdict Card with animated energy bridge
  if (
    /(परिणाम|असर|प्रभाव|फायदा|नुकसान|कारण|फल|बदलाव|तुलना|पहले|बाद|इसलिए|जिससे|\bresult(s)?\b|\beffect\b|\bcause\b|\bimpact\b|\bbenefit\b|\bloss\b|\bcompare\b|\boutcome\b|\bbefore\b|\bafter\b)/i.test(
      lower,
    )
  ) {
    pushUnique('comparison_verdict_card');
    pushUnique('luxury_growth_curve');
  }

  // 1. Kundli / Graha / Planets / Houses / Transit -> Diamond Kundli chart or orbiting golden planet
  const hasKundliTerms =
    /(कुंडली|भाव|राशि|लग्न|दशम|10वें|दशा|महादशा|योगकारक|\bkundli\b|\bkundali\b|\b10th\s*house\b|\btenth\s*house\b|\bhoroscope\b|\bbhav\b|\brashi\b)/i.test(
      lower,
    );
  const hasPlanetTerms =
    /(ग्रह|शनि|चंद्र|चन्द्र|मंगल|बुध|गुरु|बृहस्पति|शुक्र|राहु|केतु|गोचर|साढ़ेसाती|ढैय्या|\bplanet\b|\btransit\b|\bshani\b|\bsaturn\b|\bjupiter\b|\bmars\b|\bvenus\b|\bmercury\b|\brahu\b|\bketu\b|\bgraha\b|\borbit\b)/i.test(
      lower,
    );
  const hasSuryaRitualTerms =
    /(अर्घ्य|तांबे|लोटे|जल\s*चढ़ा|उगते\s*सूर्य|\barghya\b|\bcopper\s*(pot|lota)\b|\bpour(ing)?\s*water\b)/i.test(
      lower,
    );
  if (hasKundliTerms) {
    pushUnique('golden_diamond_kundli');
    pushUnique('celestial_saturn_rings');
  }
  if (hasPlanetTerms) {
    pushUnique('celestial_saturn_rings');
    pushUnique('golden_diamond_kundli');
  }

  // 2. Diya / Temple / Puja / Mantra / Sankalp -> Warm glowing brass diya flame & volumetric temple rays
  if (/(दीया|दीपक|पीपल|सरसों|तेल|ज्योति|जलाएं|\bdiya\b|\blamp\b|\bpeepal\b|\bmustard\s*oil\b)/i.test(lower)) {
    pushUnique('peepal_diya_shrine');
    pushUnique('temple_sanctum_rays');
  }
  if (
    /(मंदिर|पूजा|मंत्र|संकल्प|आरती|भक्ति|प्रार्थना|गर्भगृह|शंख|\btemple\b|\bmandir\b|\britual\b|\bpuja\b|\bmantra\b|\bprayer\b|\bdevotion\b|\bsankalp\b)/i.test(
      lower,
    )
  ) {
    pushUnique('temple_sanctum_rays');
    pushUnique('peepal_diya_shrine');
    pushUnique('sacred_kalash_prosperity');
  }

  // 3. Mind / Brain / Thought / Curiosity / Takeaway / Secret
  if (
    /(रहस्य|संदेश|सार|याद\s*रख|ध्यान\s*दें|निष्कर्ष|ज्ञान|शुरुआत|सीख|अद्भुत|किस्मत|सेव|शेयर|\bsecret\b|\btakeaway\b|\bremember\b|\blesson\b|\bsummary\b|\bmessage\b|\bsave\b|\bshare\b)/i.test(
      lower,
    )
  ) {
    pushUnique('key_takeaway_callout');
    pushUnique('neural_knowledge_constellation');
  }
  if (
    /(दिमाग|मस्तिष्क|जिज्ञासा|सवाल|तथ्य|विज्ञान|\bbrain\b|\bneural\b|\bcuriosity\b|\bquestion\b|\bscience\b|\bnetwork\b|\bdata\b|\bfact\b)/i.test(
      lower,
    )
  ) {
    pushUnique('neural_knowledge_constellation');
    pushUnique('key_takeaway_callout');
  }
  if (
    /(मन|ध्यान|साधना|योग|शांत|ऋषि|तप|\bmind\b|\bmeditat|\bsage\b|\bmonk\b|\bcalm\b|\bdhyan\b|\bsadhana\b)/i.test(
      lower,
    )
  ) {
    pushUnique('meditating_sage_aura');
    pushUnique('key_takeaway_callout');
  }

  // 4. Sun / Water / Morning / Nature / River / Mountain
  if (hasSuryaRitualTerms) {
    pushUnique('copper_pot_sun_offering');
    pushUnique('mountain_breakthrough_peak');
  }
  if (
    /(नदी|जल|गंगा|बहती|जलधारा|लहर|प्रवाह|प्रकृति|\briver\b|\bwater\b|\bnature\b|\bganga\b|\bstream\b|\bocean\b)/i.test(
      lower,
    )
  ) {
    pushUnique('flowing_sacred_river');
    pushUnique('mountain_breakthrough_peak');
  }
  if (
    /(सूर्य|सुबह|सवेरा|सूर्योदय|प्रातः|पर्वत|पहाड़|शिखर|ऊंचाई|\bsun\b|\bsunrise\b|\bmorning\b|\bmountain\b|\bpeak\b|\bclimb\b|\bdawn\b|\bsurya\b)/i.test(
      lower,
    )
  ) {
    if (/(सूर्य|surya)/i.test(lower) && (hasKundliTerms || hasPlanetTerms)) {
      pushUnique('celestial_saturn_rings');
      pushUnique('mountain_breakthrough_peak');
    } else if (/(सूर्य|surya)/i.test(lower) && /(जल|सुबह|water|morning)/i.test(lower)) {
      pushUnique('copper_pot_sun_offering');
      pushUnique('mountain_breakthrough_peak');
    } else {
      pushUnique('mountain_breakthrough_peak');
      pushUnique('flowing_sacred_river');
    }
  }

  // 5. Wealth / Money / Success / Growth / Business / Goal
  if (
    /(सफलता|कामयाबी|प्रगति|तरक्की|सीढ़ी|कदम|निरंतरता|उन्नति|आदत|\bsuccess\b|\bprogress\b|\bstair|\bstep\b|\bladder\b|\bascend\b|\bconsistency\b|\bhabit\b)/i.test(
      lower,
    )
  ) {
    pushUnique('key_takeaway_callout');
    pushUnique('luxury_growth_curve');
  }
  if (
    /(पैसा|धन|ग्रोथ|व्यापार|कमाई|निवेश|लाभ|करोड़|दौलत|समृद्धि|\bwealth\b|\bmoney\b|\bgrowth\b|\bbusiness\b|\binvest\b|\bprofit\b|\bfinance\b|\bincome\b|\bstock\b|\bcompound\b)/i.test(
      lower,
    )
  ) {
    pushUnique('luxury_growth_curve');
    pushUnique('comparison_verdict_card');
  }
  if (
    /(लक्ष्य|दिशा|निशाना|रणनीति|मार्ग|रास्ता|जीत|हिम्मत|\bgoal\b|\btarget\b|\bcompass\b|\bdirection\b|\bfocus\b|\bstrategy\b|\bvictory\b)/i.test(
      lower,
    )
  ) {
    pushUnique('golden_compass_target');
    pushUnique('key_takeaway_callout');
  }

  // Secondary traditional motifs (only when explicitly mentioned)
  if (/(कलश|नारियल|मंगल\s*कलश|\bkalash\b|\bcoconut\b|\babundance\b)/i.test(lower)) {
    pushUnique('sacred_kalash_prosperity');
  }
  if (/(समय|चक्र|बाधा|रुकावट|धैर्य|कालचक्र|परीक्षा|\btime\b|\bclock\b|\bwheel\b|\bkarma\b|\bpatience\b|\bcycle\b)/i.test(lower)) {
    pushUnique('cosmic_time_wheel');
  }
  if (/(कमल|तिलक|आशीर्वाद|लक्ष्मी|\blotus\b|\btilak\b|\bkamal\b|\blakshmi\b)/i.test(lower)) {
    pushUnique('lotus_tilak_awakening');
  }

  return matched;
}

/**
 * Matches a shot's Hindi narration + title to the exact matching 4-layer cinema archetype FIRST,
 * falling back to style-matched `shotIndex` rotation ONLY when no topic keyword matches,
 * while strictly preventing consecutive duplicate scenes.
 */
export function selectCinemaArchetypeForShot(params: {
  text: string;
  secondaryVisualHint?: string;
  sceneIndex: number;
  style: CinemaVisualStylePreset;
  usedCounts: Map<CinemaShotArchetypeId, number>;
  excludeArchetype?: CinemaShotArchetypeId;
  customDirective?: CustomShotVisualDirective;
}): CinemaShotArchetypeId {
  const {
    text,
    secondaryVisualHint = '',
    sceneIndex,
    style,
    usedCounts,
    excludeArchetype,
    customDirective,
  } = params;

  // Priority 0: Explicit Custom Mode / Free API directive (with safe fallback for unstructured animation names)
  const directiveArch = resolveCustomDirectiveArchetype(customDirective, text);
  if (directiveArch) {
    return directiveArch;
  }

  // Priority 0.5: Custom Visual Style Art-Direction Note explicit 2D layouts/props
  const parsedCustomStyle = !style.isBuiltIn
    ? parseCustomArtDirectionNote(style.artDirectionNote, style.atmosphere, style.cameraMotion)
    : null;
  if (parsedCustomStyle && parsedCustomStyle.preferredArchetypes.length > 0) {
    const customCandidates = parsedCustomStyle.preferredArchetypes as CinemaShotArchetypeId[];
    const rotatedCustom = customCandidates.map(
      (_, idx) => customCandidates[(sceneIndex + idx) % customCandidates.length],
    );
    for (const candidate of rotatedCustom) {
      if (excludeArchetype && candidate === excludeArchetype) continue;
      if ((usedCounts.get(candidate) || 0) === 0) {
        return candidate;
      }
    }
    if (sceneIndex % 2 === 0) {
      const nonConsecCustom = rotatedCustom.find(
        (c) => c !== excludeArchetype && (usedCounts.get(c) || 0) <= 2,
      );
      if (nonConsecCustom) return nonConsecCustom;
    }
  }

  // Priority 1: True Semantic Hindi/Hinglish Keyword Match on the shot's narration + title
  const primarySemantic = matchSemanticHindiSceneCandidates(text);
  const secondarySemantic =
    primarySemantic.length === 0 && secondaryVisualHint.trim()
      ? matchSemanticHindiSceneCandidates(secondaryVisualHint)
      : [];
  const semanticMatches = primarySemantic.length > 0 ? primarySemantic : secondarySemantic;

  if (semanticMatches.length > 0) {
    for (const candidate of semanticMatches) {
      if (excludeArchetype && candidate === excludeArchetype) continue;
      if ((usedCounts.get(candidate) || 0) === 0) {
        return candidate;
      }
    }
    for (const candidate of semanticMatches) {
      if (excludeArchetype && candidate === excludeArchetype) continue;
      if ((usedCounts.get(candidate) || 0) <= 1) {
        return candidate;
      }
    }
    const nonConsecSemantic = semanticMatches.find((c) => c !== excludeArchetype);
    if (nonConsecSemantic) return nonConsecSemantic;
  }

  // Priority 2: Distinct per-category rotation across all 7 Visual Theme Presets + Custom Styles
  const customStylePool: CinemaShotArchetypeId[] | null =
    parsedCustomStyle && parsedCustomStyle.preferredArchetypes.length > 0
      ? [
          ...(parsedCustomStyle.preferredArchetypes as CinemaShotArchetypeId[]),
          ...CUSTOM_STUDIO_ROTATION.filter(
            (a) => !(parsedCustomStyle.preferredArchetypes as string[]).includes(a),
          ),
        ]
      : null;

  const stylePool =
    customStylePool ||
    (style.visualPresetId === 'vedic_astrology' ||
    style.id === 'vedic_temple_gold' ||
    style.cardThemeStyle === 'vedic_sacred' ||
    style.atmosphere === 'sacred_mandala'
      ? VEDIC_ROTATION
      : style.visualPresetId === 'finance_facts' ||
          style.id === 'luxury_finance' ||
          style.cardThemeStyle === 'editorial_finance'
        ? FINANCE_ROTATION
        : style.visualPresetId === 'motivation' ||
            style.id === 'high_impact_myth' ||
            style.cardThemeStyle === 'crimson_impact'
          ? MOTIVATION_ROTATION
          : style.visualPresetId === 'storytelling' ||
              style.id === 'stories_cinema_violet' ||
              style.cardThemeStyle === 'cinema_story'
            ? STORYTELLING_ROTATION
            : style.visualPresetId === 'educational' ||
                style.id === 'modern_doc_3d' ||
                style.cardThemeStyle === 'blueprint_edu'
              ? EDUCATIONAL_ROTATION
              : style.visualPresetId === 'custom_topic' ||
                  style.id === 'custom_topic_editorial' ||
                  !style.isBuiltIn
                ? CUSTOM_STUDIO_ROTATION
                : GENERAL_SHORTS_ROTATION);

  const rotationCandidates: CinemaShotArchetypeId[] = [];
  const pushRot = (id: CinemaShotArchetypeId) => {
    if (!rotationCandidates.includes(id)) rotationCandidates.push(id);
  };
  for (let i = 0; i < stylePool.length; i++) {
    pushRot(stylePool[(sceneIndex + i) % stylePool.length]);
  }
  for (let i = 0; i < CUSTOM_STUDIO_ROTATION.length; i++) {
    pushRot(CUSTOM_STUDIO_ROTATION[(sceneIndex + i) % CUSTOM_STUDIO_ROTATION.length]);
  }

  for (const maxAllowed of [0, 1, 2]) {
    for (const candidate of rotationCandidates) {
      if (excludeArchetype && candidate === excludeArchetype) continue;
      if ((usedCounts.get(candidate) || 0) <= maxAllowed) {
        return candidate;
      }
    }
  }

  const fallback = stylePool[sceneIndex % stylePool.length];
  return fallback === excludeArchetype
    ? stylePool[(sceneIndex + 1) % stylePool.length]
    : fallback;
}

/**
 * Generates a self-contained JavaScript `renderCustomShot(ctx, progress, width, height)` function
 * customized to the shot's visual archetype, active style colors, atmosphere, cardTheme, camera motion, and seed.
 */
export function buildCustomShotCanvasCode(params: {
  archetype: CinemaShotArchetypeId;
  style: CinemaVisualStylePreset;
  seed: number;
  activeHouses?: number[];
  cardData?: ShotVisualCardData;
}): string {
  const { archetype, style, seed, activeHouses = [10], cardData } = params;
  const resolvedCard: ShotVisualCardData =
    cardData ||
    extractShotVisualCardData(
      { narration: '', caption: '', title: ARCHETYPE_LABELS[archetype], kicker: '', visual: '' },
      archetype,
      style,
    );
  const isCardArch = STRUCTURED_CARD_ARCHETYPES.has(archetype);
  const resolvedAccent = resolvedCard.customAccent || style.accentGlow;
  const parsedCustom = !style.isBuiltIn
    ? parseCustomArtDirectionNote(style.artDirectionNote, style.atmosphere, style.cameraMotion)
    : null;
  const cardTheme =
    (parsedCustom?.hasExplicitCues ? parsedCustom.cardThemeStyle : undefined) ||
    style.cardThemeStyle ||
    parsedCustom?.cardThemeStyle ||
    (style.id === 'vedic_temple_gold'
      ? 'vedic_sacred'
      : style.id === 'luxury_finance'
        ? 'editorial_finance'
        : style.id === 'high_impact_myth'
          ? 'crimson_impact'
          : style.id === 'stories_cinema_violet'
            ? 'cinema_story'
            : style.id === 'modern_doc_3d'
              ? 'blueprint_edu'
              : style.id === 'custom_topic_editorial'
                ? 'custom_studio'
                : 'kinetic_reels');
  const baseCfg = JSON.stringify({
    bg1: style.primaryBg,
    bg2: style.secondaryBg,
    accent: resolvedAccent,
    metal: style.metallicAccent,
    atmo: style.atmosphere,
    cam: style.cameraMotion,
    cardTheme,
    seed: Math.max(1, Math.floor(seed)),
    houses: activeHouses.length > 0 ? activeHouses.slice(0, 4) : [10],
    isCard: isCardArch,
  });
  const cfgLiteral = `${baseCfg.slice(0, -1)},card:${serializeSandboxSafeCardData(resolvedCard)}}`;

  const focalSnippet = getArchetypeDrawSnippet(archetype);

  return `function renderCustomShot(ctx, progress, width, height) {
  const C = ${cfgLiteral};
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  const ease = -(Math.cos(Math.PI * p) - 1) / 2;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const easeBack = (t) => {
    const u = clamp01(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
  };
  const cx = width * 0.5;
  const cy = height * 0.445;
  const minD = Math.min(width, height);
  const fontStack = '"Noto Sans Devanagari", "Inter", system-ui, sans-serif';
  const rand = (n) => {
    const x = Math.sin((n + C.seed * 13.37) * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };
  const hexRgba = (hex, a) => {
    const h = String(hex || '#F59E0B').replace('#', '');
    const r = parseInt(h.slice(0, 2), 16) || 245;
    const g = parseInt(h.slice(2, 4), 16) || 158;
    const b = parseInt(h.slice(4, 6), 16) || 11;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  };
  const rRect = (rx, ry, rw, rh, rad) => {
    const rr = Math.min(rad, rw * 0.5, rh * 0.5);
    ctx.beginPath();
    ctx.moveTo(rx + rr, ry);
    ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, rr);
    ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, rr);
    ctx.arcTo(rx, ry + rh, rx, ry, rr);
    ctx.arcTo(rx, ry, rx + rw, ry, rr);
    ctx.closePath();
  };
  const wrapLines = (txt, maxW, maxLines) => {
    const wordsArr = String(txt || '').trim().split(/\\s+/).filter(Boolean);
    if (!wordsArr.length) return [];
    const out = [];
    let cur = '';
    for (let i = 0; i < wordsArr.length; i++) {
      const cand = cur ? cur + ' ' + wordsArr[i] : wordsArr[i];
      if (ctx.measureText(cand).width <= maxW || !cur) {
        cur = cand;
      } else {
        out.push(cur);
        cur = wordsArr[i];
        if (out.length === maxLines - 1) {
          let rest = wordsArr.slice(i).join(' ');
          while (rest.length > 4 && ctx.measureText(rest + '…').width > maxW) {
            rest = rest.slice(0, -1);
          }
          out.push(rest.length < wordsArr.slice(i).join(' ').length ? rest.trim() + '…' : rest);
          return out;
        }
      }
    }
    if (cur && out.length < maxLines) out.push(cur);
    return out;
  };
  const drawStatusCircle = (bx, by, rad, kind, popScale) => {
    const sc = Math.max(0.01, popScale);
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(sc, sc);
    const isOk = kind === 'check';
    const colA = isOk ? '#34D399' : '#FB7185';
    const colB = isOk ? '#059669' : '#BE123C';
    ctx.shadowColor = isOk ? 'rgba(16,185,129,0.75)' : 'rgba(244,63,94,0.75)';
    ctx.shadowBlur = rad * 0.9;
    const g = ctx.createRadialGradient(-rad * 0.25, -rad * 0.25, rad * 0.1, 0, 0, rad);
    g.addColorStop(0, colA);
    g.addColorStop(1, colB);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = Math.max(2.2, rad * 0.16);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (isOk) {
      ctx.moveTo(-rad * 0.36, rad * 0.02);
      ctx.lineTo(-rad * 0.08, rad * 0.32);
      ctx.lineTo(rad * 0.4, -rad * 0.26);
    } else {
      ctx.moveTo(-rad * 0.3, -rad * 0.3);
      ctx.lineTo(rad * 0.3, rad * 0.3);
      ctx.moveTo(rad * 0.3, -rad * 0.3);
      ctx.lineTo(-rad * 0.3, rad * 0.3);
    }
    ctx.stroke();
    ctx.restore();
  };
  const drawGlowArrow = (x1, y1, x2, y2, col, lw, prog) => {
    const pr = clamp01(prog);
    if (pr <= 0.02) return;
    const ex = x1 + (x2 - x1) * pr;
    const ey = y1 + (y2 - y1) * pr;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(10, lw * 3.4);
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.shadowColor = col;
    ctx.shadowBlur = lw * 3.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (pr > 0.25) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - headLen * Math.cos(ang - 0.5), ey - headLen * Math.sin(ang - 0.5));
      ctx.lineTo(ex - headLen * Math.cos(ang + 0.5), ey - headLen * Math.sin(ang + 0.5));
      ctx.closePath();
      ctx.fill();
    }
    const pulsePos = (p * 1.6) % 1;
    const px = x1 + (ex - x1) * pulsePos;
    const py = y1 + (ey - y1) * pulsePos;
    ctx.fillStyle = '#FFFDF5';
    ctx.beginPath();
    ctx.arc(px, py, lw * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  const drawCardGlass = (bx, by, bw, bh, rad, tintHex, rimHex, glowAmt) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.58)';
    ctx.shadowBlur = minD * 0.045;
    ctx.shadowOffsetY = minD * 0.014;
    const cg = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    cg.addColorStop(0, hexRgba(tintHex, 0.9));
    cg.addColorStop(1, 'rgba(8, 10, 22, 0.94)');
    ctx.fillStyle = cg;
    rRect(bx, by, bw, bh, rad);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = hexRgba(rimHex, 0.55 + glowAmt * 0.35);
    ctx.lineWidth = Math.max(1.8, minD * 0.0028);
    ctx.stroke();
    // Subtle inner highlight along upper edge for 2.5D bevel feel
    const bevel = ctx.createLinearGradient(bx, by, bx, by + bh * 0.35);
    bevel.addColorStop(0, 'rgba(255,255,255,0.12)');
    bevel.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bevel;
    rRect(bx + 2, by + 2, bw - 4, bh * 0.42, Math.max(4, rad - 2));
    ctx.fill();
    // Distinct per-theme 2D card frame ornament across all 7 Visual Theme Presets
    if (C.cardTheme === 'kinetic_reels') {
      ctx.fillStyle = hexRgba(C.accent, 0.92);
      rRect(bx + 5, by + bh * 0.16, Math.max(4, minD * 0.0065), bh * 0.68, 4);
      ctx.fill();
    } else if (C.cardTheme === 'blueprint_edu') {
      ctx.strokeStyle = hexRgba(C.metal, 0.72);
      ctx.lineWidth = Math.max(1.5, minD * 0.0024);
      const tick = minD * 0.022;
      ctx.beginPath();
      ctx.moveTo(bx + 10, by + 10 + tick);
      ctx.lineTo(bx + 10, by + 10);
      ctx.lineTo(bx + 10 + tick, by + 10);
      ctx.moveTo(bx + bw - 10, by + bh - 10 - tick);
      ctx.lineTo(bx + bw - 10, by + bh - 10);
      ctx.lineTo(bx + bw - 10 - tick, by + bh - 10);
      ctx.stroke();
    } else if (C.cardTheme === 'cinema_story') {
      ctx.strokeStyle = hexRgba(C.metal, 0.32);
      ctx.lineWidth = 1.2;
      rRect(bx + 7, by + 7, bw - 14, bh - 14, Math.max(4, rad - 5));
      ctx.stroke();
    } else if (C.cardTheme === 'editorial_finance') {
      const barGrad = ctx.createLinearGradient(bx, by, bx + bw, by);
      barGrad.addColorStop(0, hexRgba(C.accent, 0.9));
      barGrad.addColorStop(0.5, hexRgba(C.metal, 0.95));
      barGrad.addColorStop(1, hexRgba(C.accent, 0.15));
      ctx.fillStyle = barGrad;
      rRect(bx + 12, by + 3, bw - 24, Math.max(3, minD * 0.0045), 3);
      ctx.fill();
    } else if (C.cardTheme === 'crimson_impact') {
      ctx.fillStyle = hexRgba(C.metal, 0.85);
      ctx.beginPath();
      ctx.moveTo(bx + bw - minD * 0.06, by + 2);
      ctx.lineTo(bx + bw - 2, by + 2);
      ctx.lineTo(bx + bw - 2, by + minD * 0.045);
      ctx.closePath();
      ctx.fill();
    } else if (C.cardTheme === 'vedic_sacred') {
      ctx.strokeStyle = hexRgba(C.metal, 0.55);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(bx + bw * 0.5, by + 4, minD * 0.016, 0, Math.PI);
      ctx.stroke();
    } else if (C.cardTheme === 'custom_studio') {
      ctx.strokeStyle = hexRgba(C.accent, 0.78);
      ctx.lineWidth = Math.max(1.8, minD * 0.0028);
      ctx.setLineDash([minD * 0.014, minD * 0.008]);
      rRect(bx + 6, by + 6, bw - 12, bh - 12, Math.max(4, rad - 4));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const drawChipPill = (px, py, txt, bgCol, borderCol, textCol, fs) => {
    ctx.save();
    ctx.font = '800 ' + fs + 'px ' + fontStack;
    const tw = ctx.measureText(txt).width;
    const padX = fs * 0.72;
    const pw = tw + padX * 2;
    const ph = fs * 1.65;
    ctx.fillStyle = bgCol;
    rRect(px - pw * 0.5, py - ph * 0.5, pw, ph, ph * 0.5);
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = Math.max(1.2, fs * 0.08);
    ctx.stroke();
    ctx.fillStyle = textCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, px, py + fs * 0.04);
    ctx.restore();
    return { pw, ph };
  };

  // LAYER 1: Deep Obsidian / Midnight Atmospheric Gradient with distinct per-style & custom motion
  const mDir = C.card && C.card.motionDir ? C.card.motionDir : 'auto';
  const enterT = clamp01(p / 0.16);
  const enterEase = easeBack(enterT);
  const dirShiftX =
    mDir === 'slide_left' || (mDir === 'auto' && C.cardTheme === 'editorial_finance')
      ? (1 - enterEase) * width * 0.06
      : 0;
  const dirShiftY =
    mDir === 'slide_up' || (mDir === 'auto' && C.cardTheme === 'blueprint_edu')
      ? (1 - enterEase) * height * 0.045
      : 0;
  const dirZoomBoost =
    mDir === 'zoom_pop' || (mDir === 'auto' && (C.cardTheme === 'kinetic_reels' || C.cardTheme === 'crimson_impact'))
      ? 0.94 + 0.06 * enterEase
      : 1;

  const zoomAmp = C.isCard ? 0.55 : 1.0;
  const panAmp = C.isCard ? 0.55 : 1.0;
  const baseCamZoom =
    C.cam === 'static_crisp'
      ? 1.0
      : C.cam === 'kinetic_push'
        ? 1 + ease * 0.08 * zoomAmp
        : C.cam === 'zoom_out_reveal'
          ? 1 + (1 - ease) * 0.075 * zoomAmp
          : C.cam === 'slow_dolly'
            ? 1 + ease * 0.05 * zoomAmp
            : C.cam === 'parallax_glide'
              ? 1.01 + Math.sin(p * Math.PI) * 0.025 * zoomAmp
              : 1.015 + ease * 0.02 * zoomAmp;
  const camZoom = baseCamZoom * (C.cam === 'static_crisp' ? 1 : dirZoomBoost);
  const camPanX =
    (C.cam === 'static_crisp'
      ? 0
      : C.cam === 'executive_pan'
        ? (ease - 0.5) * width * 0.048 * panAmp
        : Math.sin(p * Math.PI) * width * 0.012 * panAmp) + (C.cam === 'static_crisp' ? 0 : dirShiftX);
  const camPanY =
    (C.cam === 'static_crisp'
      ? 0
      : C.cam === 'parallax_glide'
        ? (0.5 - ease) * height * 0.036 * panAmp
        : 0) + (C.cam === 'static_crisp' ? 0 : dirShiftY);

  const bgGrad = ctx.createRadialGradient(cx + camPanX * 0.4, cy * 0.85, minD * 0.04, cx, cy, Math.max(width, height) * 0.85);
  bgGrad.addColorStop(0, C.bg2);
  bgGrad.addColorStop(0.55, C.bg1);
  bgGrad.addColorStop(1, '#04030A');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient nebula depth bloom
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ambGlow = ctx.createRadialGradient(cx, cy * 0.9, 0, cx, cy * 0.9, minD * 0.62);
  ambGlow.addColorStop(0, hexRgba(C.accent, 0.24));
  ambGlow.addColorStop(0.5, hexRgba(C.accent, 0.07));
  ambGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ambGlow;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // LAYER 2: Distinct Per-Style Visual Theme Backdrop across all 7 Visual Theme Presets
  ctx.save();
  if (C.cardTheme === 'blueprint_edu') {
    const gridStep = Math.round(minD * 0.08);
    ctx.strokeStyle = hexRgba(C.accent, 0.11);
    ctx.lineWidth = 1;
    const shiftX = (p * gridStep * 0.5) % gridStep;
    for (let gx = -gridStep; gx < width + gridStep; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx + shiftX, 0);
      ctx.lineTo(gx + shiftX, height);
      ctx.stroke();
    }
    for (let gy = 0; gy < height; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
      ctx.stroke();
    }
  } else if (C.cardTheme === 'editorial_finance') {
    ctx.fillStyle = hexRgba(C.accent, 0.08);
    const barCount = 9;
    const barSlot = width / barCount;
    for (let b = 0; b < barCount; b++) {
      const bh = height * (0.08 + 0.16 * (0.4 + 0.6 * Math.sin(b * 0.85 + p * 1.4)));
      ctx.fillRect(b * barSlot + barSlot * 0.2, height - bh, barSlot * 0.48, bh);
    }
  } else if (C.cardTheme === 'cinema_story') {
    const bandH = height * 0.045;
    ctx.fillStyle = 'rgba(4, 2, 10, 0.52)';
    ctx.fillRect(0, 0, width, bandH);
    ctx.fillRect(0, height - bandH, width, bandH);
    ctx.strokeStyle = hexRgba(C.metal, 0.28);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(width * 0.1, bandH);
    ctx.lineTo(width * 0.9, bandH);
    ctx.moveTo(width * 0.1, height - bandH);
    ctx.lineTo(width * 0.9, height - bandH);
    ctx.stroke();
  } else if (C.cardTheme === 'kinetic_reels') {
    ctx.globalCompositeOperation = 'lighter';
    for (let s = 0; s < 5; s++) {
      const offset = ((p * width * 0.45 + s * width * 0.28) % (width * 1.4)) - width * 0.2;
      const sg = ctx.createLinearGradient(offset, 0, offset + width * 0.14, height);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.5, hexRgba(C.accent, 0.11));
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + width * 0.08, 0);
      ctx.lineTo(offset - width * 0.12, height);
      ctx.lineTo(offset - width * 0.2, height);
      ctx.closePath();
      ctx.fill();
    }
  } else if (C.cardTheme === 'custom_studio') {
    ctx.strokeStyle = hexRgba(C.accent, 0.18);
    ctx.lineWidth = 1.5;
    const pad = minD * 0.045;
    const rail = minD * 0.07;
    ctx.beginPath();
    ctx.moveTo(pad, pad + rail);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + rail, pad);
    ctx.moveTo(width - pad - rail, pad);
    ctx.lineTo(width - pad, pad);
    ctx.lineTo(width - pad, pad + rail);
    ctx.moveTo(pad, height - pad - rail);
    ctx.lineTo(pad, height - pad);
    ctx.lineTo(pad + rail, height - pad);
    ctx.moveTo(width - pad - rail, height - pad);
    ctx.lineTo(width - pad, height - pad);
    ctx.lineTo(width - pad, height - pad - rail);
    ctx.stroke();
  }

  if (C.atmo === 'volumetric_rays') {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const spread = (i - 3) * 0.16 + Math.sin(p * Math.PI * 1.2 + i) * 0.03;
      ctx.save();
      ctx.translate(cx, -height * 0.08);
      ctx.rotate(spread);
      const rayW = minD * (0.06 + (i % 3) * 0.025);
      const rayGrad = ctx.createLinearGradient(0, 0, 0, height * 0.92);
      rayGrad.addColorStop(0, hexRgba(C.metal, 0.18));
      rayGrad.addColorStop(0.5, hexRgba(C.accent, 0.06));
      rayGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(-rayW * 0.22, 0);
      ctx.lineTo(rayW * 0.22, 0);
      ctx.lineTo(rayW * 1.45, height * 0.92);
      ctx.lineTo(-rayW * 1.45, height * 0.92);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else if (C.atmo === 'sacred_mandala') {
    ctx.translate(cx, cy);
    ctx.rotate(p * 0.35);
    ctx.strokeStyle = hexRgba(C.metal, 0.15);
    ctx.lineWidth = Math.max(1, minD * 0.0022);
    for (let rIdx = 1; rIdx <= 3; rIdx++) {
      const r = minD * (0.22 + rIdx * 0.11);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * minD * 0.22, Math.sin(ang) * minD * 0.22);
      ctx.lineTo(Math.cos(ang) * minD * 0.55, Math.sin(ang) * minD * 0.55);
      ctx.stroke();
    }
  } else if (C.atmo === 'clean_3d_rim') {
    ctx.strokeStyle = hexRgba(C.accent, 0.16);
    ctx.lineWidth = Math.max(1, minD * 0.002);
    for (let i = 0; i < 4; i++) {
      const rx = minD * (0.28 + i * 0.12);
      const ry = rx * 0.36;
      ctx.beginPath();
      ctx.ellipse(cx, cy + height * 0.14, rx, ry, (i % 2 === 0 ? 1 : -1) * 0.08 * ease, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (C.atmo === 'neon_sparks') {
    ctx.globalCompositeOperation = 'lighter';
    for (let s = 0; s < 6; s++) {
      const sy = ((rand(s * 5 + 11) * height - p * height * 0.42) % height + height) % height;
      const sx = ((rand(s * 5 + 17) * width + p * width * 0.35) % width + width) % width;
      const len = minD * (0.12 + (s % 3) * 0.05);
      const sg = ctx.createLinearGradient(sx, sy, sx + len, sy - len * 0.55);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.5, hexRgba(C.accent, 0.35));
      sg.addColorStop(1, hexRgba(C.metal, 0.72));
      ctx.strokeStyle = sg;
      ctx.lineWidth = Math.max(2, minD * 0.0045);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + len, sy - len * 0.55);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Deep starfield & drifting metallic bokeh particles (skipped for Minimal Studio Clean)
  if (C.atmo !== 'minimal_clean') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const particleCount = C.atmo === 'neon_sparks' ? 32 : 44;
    const speedMult = C.atmo === 'neon_sparks' ? 2.1 : 1.0;
    for (let i = 0; i < particleCount; i++) {
      const px = ((rand(i * 3 + 1) * width + p * speedMult * (14 + (i % 5) * 8) * (i % 2 === 0 ? 1 : -0.6)) % width + width) % width;
      const py = ((rand(i * 3 + 2) * height - p * speedMult * (28 + (i % 4) * 14)) % height + height) % height;
      const rad = minD * (0.0018 + rand(i * 3 + 3) * 0.0055);
      const twinkle = 0.35 + 0.65 * Math.sin(p * Math.PI * 4 + i * 1.7);
      const g = ctx.createRadialGradient(px, py, 0, px, py, rad * 3.2);
      g.addColorStop(0, hexRgba(i % 3 === 0 ? C.metal : C.accent, 0.55 * twinkle));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, rad * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // LAYER 3: Focal Cinema Hero Scene (with smooth easeInOutSine dolly & parallax)
  ctx.save();
  ctx.translate(cx + camPanX, cy + camPanY);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-cx, -cy);
  ${focalSnippet}
  ctx.restore();

  // LAYER 4: Foreground Out-of-Focus Golden Bokeh & Subtle Cinema Vignette
  if (C.atmo !== 'minimal_clean') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const fx = ((rand(90 + i * 7) * width + (ease - 0.5) * 90 * (i % 2 === 0 ? 1 : -1)) % width + width) % width;
      const fy = ((rand(140 + i * 7) * height - ease * 60) % height + height) % height;
      const fr = minD * (0.025 + rand(200 + i) * 0.035);
      const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
      fg.addColorStop(0, hexRgba(C.metal, 0.14));
      fg.addColorStop(0.6, hexRgba(C.accent, 0.05));
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Soft edge vignette to keep focal subject luminous and 1-line captions crisp
  const vig = ctx.createRadialGradient(cx, cy, minD * 0.25, cx, height * 0.5, Math.max(width, height) * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.75, 'rgba(3,2,8,0.22)');
  vig.addColorStop(1, 'rgba(2,1,6,0.68)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}`;
}

function getArchetypeDrawSnippet(archetype: CinemaShotArchetypeId): string {
  switch (archetype) {
    case 'myth_vs_reality_card':
      return `
  // 2.5D Myth vs Reality Split/Stacked Glass Cards with Animated ❌ / ✅ & Glowing Golden Arrow
  const isWide = width > height * 1.05;
  const card = C.card;
  const floatY = Math.sin(p * Math.PI * 2) * minD * 0.006;
  const headerY = isWide ? height * 0.22 : height * 0.215;
  const chipFs = Math.round(minD * (isWide ? 0.028 : 0.026));
  drawChipPill(cx, headerY, card.kickerTag, 'rgba(18, 12, 34, 0.92)', hexRgba(C.metal, 0.78), '#FDE68A', chipFs);

  const mythIn = 0.55 + 0.45 * clamp01(p / 0.16);
  const arrowProg = 0.25 + 0.75 * clamp01((p - 0.12) / 0.24);
  const truthIn = 0.35 + 0.65 * clamp01((p - 0.22) / 0.24);

  if (isWide) {
    const panelW = width * 0.38;
    const panelH = height * 0.36;
    const panelY = height * 0.30 + floatY;
    const leftX = cx - panelW - width * 0.055;
    const rightX = cx + width * 0.055;
    const rad = minD * 0.032;

    // Panel A: Myth (Crimson Obsidian)
    ctx.save();
    ctx.globalAlpha = mythIn;
    ctx.translate((1 - easeBack(mythIn)) * -width * 0.05, 0);
    drawCardGlass(leftX, panelY, panelW, panelH, rad, '#2B0D18', '#FB7185', 0.35);
    const badgeR = minD * 0.042;
    drawStatusCircle(leftX + badgeR * 1.45, panelY + badgeR * 1.45, badgeR, 'cross', easeBack(clamp01((p - 0.06) / 0.2)));
    const lblFs = Math.round(minD * 0.028);
    ctx.font = '800 ' + lblFs + 'px ' + fontStack;
    ctx.fillStyle = '#FDA4AF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.leftLabel, leftX + badgeR * 2.75, panelY + badgeR * 1.45);
    const bodyFs = Math.round(minD * 0.034);
    ctx.font = '700 ' + bodyFs + 'px ' + fontStack;
    ctx.fillStyle = '#FFF1F2';
    const mLines = wrapLines(card.leftText, panelW - minD * 0.07, 4);
    mLines.forEach((ln, idx) => {
      ctx.fillText(ln, leftX + minD * 0.035, panelY + badgeR * 3.1 + idx * bodyFs * 1.38);
    });
    ctx.restore();

    // Animated Golden Connecting Arrow
    drawGlowArrow(leftX + panelW + width * 0.012, panelY + panelH * 0.5, rightX - width * 0.012, panelY + panelH * 0.5, C.metal, minD * 0.0085, arrowProg);

    // Panel B: Reality (Emerald-Gold Elevated 2.5D Card)
    ctx.save();
    ctx.globalAlpha = truthIn;
    const popSc = 0.92 + 0.08 * easeBack(truthIn);
    ctx.translate(rightX + panelW * 0.5, panelY + panelH * 0.5 - floatY * 1.4);
    ctx.scale(popSc, popSc);
    ctx.translate(-(rightX + panelW * 0.5), -(panelY + panelH * 0.5));
    drawCardGlass(rightX, panelY, panelW, panelH, rad, '#0B2822', '#34D399', 0.65);
    drawStatusCircle(rightX + badgeR * 1.45, panelY + badgeR * 1.45, badgeR, 'check', easeBack(clamp01((p - 0.42) / 0.22)));
    ctx.font = '800 ' + lblFs + 'px ' + fontStack;
    ctx.fillStyle = '#6EE7B7';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.rightLabel, rightX + badgeR * 2.75, panelY + badgeR * 1.45);
    ctx.font = '800 ' + bodyFs + 'px ' + fontStack;
    ctx.fillStyle = '#FFFDF5';
    const rLines = wrapLines(card.rightText, panelW - minD * 0.07, 4);
    rLines.forEach((ln, idx) => {
      ctx.fillText(ln, rightX + minD * 0.035, panelY + badgeR * 3.1 + idx * bodyFs * 1.38);
    });
    // Animated gold sheen sweep across Reality card
    const sweep = clamp01((p - 0.58) / 0.32);
    if (sweep > 0 && sweep < 1) {
      ctx.save();
      rRect(rightX, panelY, panelW, panelH, rad);
      ctx.clip();
      const sx = rightX - panelW * 0.3 + sweep * panelW * 1.6;
      const sg = ctx.createLinearGradient(sx - 40, panelY, sx + 40, panelY + panelH);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(253,230,138,0.28)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(rightX, panelY, panelW, panelH);
      ctx.restore();
    }
    ctx.restore();
  } else {
    // Portrait / 4:5 / 1:1 Stacked Two-Tier Cards strictly inside y = 0.26..0.68
    const panelW = width * 0.86;
    const panelH = height * 0.168;
    const panelX = cx - panelW * 0.5;
    const upperY = height * 0.265 + floatY * 0.5;
    const lowerY = height * 0.495 - floatY * 0.7;
    const rad = minD * 0.032;
    const badgeR = minD * 0.036;
    const lblFs = Math.round(minD * 0.026);
    const bodyFs = Math.round(minD * 0.033);

    // Upper Tier: Myth (❌)
    ctx.save();
    ctx.globalAlpha = mythIn;
    ctx.translate(0, (1 - easeBack(mythIn)) * -height * 0.03);
    drawCardGlass(panelX, upperY, panelW, panelH, rad, '#2B0D18', '#FB7185', 0.35);
    drawStatusCircle(panelX + badgeR * 1.5, upperY + panelH * 0.5, badgeR, 'cross', easeBack(clamp01((p - 0.06) / 0.2)));
    const textX = panelX + badgeR * 3.1;
    const textW = panelW - badgeR * 3.6;
    ctx.font = '800 ' + lblFs + 'px ' + fontStack;
    ctx.fillStyle = '#FDA4AF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.leftLabel, textX, upperY + panelH * 0.27);
    ctx.font = '700 ' + bodyFs + 'px ' + fontStack;
    ctx.fillStyle = '#FFF1F2';
    const mLines = wrapLines(card.leftText, textW, 2);
    mLines.forEach((ln, idx) => {
      ctx.fillText(ln, textX, upperY + panelH * 0.56 + idx * bodyFs * 1.28);
    });
    ctx.restore();

    // Animated Vertical Golden Arrow between Tiers
    drawGlowArrow(cx, upperY + panelH + height * 0.008, cx, lowerY - height * 0.01, C.metal, minD * 0.0085, arrowProg);

    // Lower Tier: Reality (✅)
    ctx.save();
    ctx.globalAlpha = truthIn;
    const popSc = 0.92 + 0.08 * easeBack(truthIn);
    ctx.translate(cx, lowerY + panelH * 0.5);
    ctx.scale(popSc, popSc);
    ctx.translate(-cx, -(lowerY + panelH * 0.5));
    drawCardGlass(panelX, lowerY, panelW, panelH, rad, '#0B2822', '#34D399', 0.72);
    drawStatusCircle(panelX + badgeR * 1.5, lowerY + panelH * 0.5, badgeR, 'check', easeBack(clamp01((p - 0.42) / 0.22)));
    ctx.font = '800 ' + lblFs + 'px ' + fontStack;
    ctx.fillStyle = '#6EE7B7';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.rightLabel, textX, lowerY + panelH * 0.27);
    ctx.font = '800 ' + bodyFs + 'px ' + fontStack;
    ctx.fillStyle = '#FFFDF5';
    const rLines = wrapLines(card.rightText, textW, 2);
    rLines.forEach((ln, idx) => {
      ctx.fillText(ln, textX, lowerY + panelH * 0.56 + idx * bodyFs * 1.28);
    });
    const sweep = clamp01((p - 0.58) / 0.32);
    if (sweep > 0 && sweep < 1) {
      ctx.save();
      rRect(panelX, lowerY, panelW, panelH, rad);
      ctx.clip();
      const sx = panelX - panelW * 0.25 + sweep * panelW * 1.5;
      const sg = ctx.createLinearGradient(sx - 45, lowerY, sx + 45, lowerY + panelH);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(253,230,138,0.32)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(panelX, lowerY, panelW, panelH);
      ctx.restore();
    }
    ctx.restore();
  }`;

    case 'gemstone_callout_card':
      return `
  // 2.5D Faceted Gemstone / Sacred Item Pedestal with 3 Staggered Animated Callout Pointer Arrows & Spec Tags
  const isWide = width > height * 1.05;
  const card = C.card;
  const gemCol = card.gemAccent || C.accent;
  const gemX = isWide ? cx - width * 0.17 : cx;
  const gemY = isWide ? height * 0.47 : height * 0.43;
  const gR = minD * (isWide ? 0.135 : 0.115);
  const floatY = Math.sin(p * Math.PI * 2.2) * minD * 0.01;

  // Header Chip
  const chipFs = Math.round(minD * (isWide ? 0.026 : 0.025));
  drawChipPill(cx, height * 0.218, card.kickerTag, 'rgba(14, 16, 36, 0.92)', hexRgba(gemCol, 0.8), '#FDE68A', chipFs);

  // Rotating Aura Rings + Radiant Pedestal
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const aura = ctx.createRadialGradient(gemX, gemY + floatY, gR * 0.1, gemX, gemY + floatY, gR * 2.5);
  aura.addColorStop(0, hexRgba(gemCol, 0.62));
  aura.addColorStop(0.45, hexRgba(C.metal, 0.24));
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(gemX, gemY + floatY, gR * 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(gemX, gemY + floatY);
  ctx.rotate(p * 0.8);
  ctx.strokeStyle = hexRgba(C.metal, 0.42);
  ctx.lineWidth = minD * 0.0028;
  ctx.setLineDash([minD * 0.014, minD * 0.01]);
  ctx.beginPath();
  ctx.arc(0, 0, gR * 1.48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Faceted Jewel Cut
  ctx.save();
  ctx.translate(gemX, gemY + floatY);
  const gScale = 0.85 + 0.15 * easeBack(clamp01(p / 0.25));
  ctx.scale(gScale, gScale);
  const pts = [
    [0, -gR * 1.15],
    [gR * 0.8, -gR * 0.42],
    [gR * 0.8, gR * 0.42],
    [0, gR * 1.15],
    [-gR * 0.8, gR * 0.42],
    [-gR * 0.8, -gR * 0.42],
  ];
  const gemGrad = ctx.createLinearGradient(-gR, -gR, gR, gR);
  gemGrad.addColorStop(0, '#FFFFFF');
  gemGrad.addColorStop(0.26, gemCol);
  gemGrad.addColorStop(0.75, hexRgba(gemCol, 0.85));
  gemGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = gemGrad;
  ctx.strokeStyle = '#FEF3C7';
  ctx.lineWidth = minD * 0.004;
  ctx.shadowColor = gemCol;
  ctx.shadowBlur = minD * 0.05;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Inner crown table + refraction lines
  const inner = pts.map((pt) => [pt[0] * 0.52, pt[1] * 0.52]);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.strokeStyle = 'rgba(255,251,235,0.75)';
  ctx.lineWidth = minD * 0.0022;
  ctx.beginPath();
  ctx.moveTo(inner[0][0], inner[0][1]);
  for (let i = 1; i < inner.length; i++) ctx.lineTo(inner[i][0], inner[i][1]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < pts.length; i++) {
    ctx.beginPath();
    ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.lineTo(inner[i][0], inner[i][1]);
    ctx.stroke();
  }
  // Animated specular glint
  const glintY = -gR * 0.5 + ((p * 1.6) % 1) * gR;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(gR * 0.16, glintY, minD * 0.016, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Badge pill on pedestal beneath gem
  drawChipPill(gemX, gemY + gR * 1.48, card.badgeWord, 'rgba(10,14,32,0.92)', hexRgba(gemCol, 0.85), '#FFFFFF', Math.round(minD * 0.024));

  // 3 Staggered Callout Pointer Arrows & Floating Glass Tags
  const tagItems = card.items.slice(0, 3);
  const tagFs = Math.round(minD * (isWide ? 0.026 : 0.025));
  const tagCoords = isWide
    ? [
        { tx: cx + width * 0.18, ty: height * 0.31, ax: gemX + gR * 0.85, ay: gemY - gR * 0.45, tw: width * 0.38 },
        { tx: cx + width * 0.18, ty: height * 0.465, ax: gemX + gR * 0.92, ay: gemY, tw: width * 0.38 },
        { tx: cx + width * 0.18, ty: height * 0.62, ax: gemX + gR * 0.85, ay: gemY + gR * 0.45, tw: width * 0.38 },
      ]
    : [
        { tx: width * 0.27, ty: height * 0.295, ax: gemX - gR * 0.62, ay: gemY - gR * 0.45, tw: width * 0.43 },
        { tx: width * 0.73, ty: height * 0.295, ax: gemX + gR * 0.62, ay: gemY - gR * 0.45, tw: width * 0.43 },
        { tx: cx, ty: height * 0.635, ax: gemX, ay: gemY + gR * 1.05, tw: width * 0.78 },
      ];

  for (let i = 0; i < tagItems.length; i++) {
    const tc = tagCoords[i];
    const startP = i * 0.16;
    const arrowP = i === 0 ? 0.35 + 0.65 * clamp01(p / 0.18) : clamp01((p - startP) / 0.18);
    const boxP = i === 0 ? 0.52 + 0.48 * clamp01(p / 0.18) : clamp01((p - startP - 0.04) / 0.18);
    const boxH = minD * (isWide ? 0.105 : 0.092);
    const bx = tc.tx - tc.tw * 0.5;
    const by = tc.ty - boxH * 0.5;

    // Animated pointer arrow from gem facet toward tag
    const targetEdgeX = isWide ? bx - 6 : i === 0 ? bx + tc.tw * 0.72 : i === 1 ? bx + tc.tw * 0.28 : tc.tx;
    const targetEdgeY = isWide ? tc.ty : i < 2 ? by + boxH + 4 : by - 4;
    drawGlowArrow(tc.ax, tc.ay + floatY, targetEdgeX, targetEdgeY, C.metal, minD * 0.0055, arrowP);

    if (boxP > 0.02) {
      ctx.save();
      ctx.globalAlpha = boxP;
      const sc = 0.88 + 0.12 * easeBack(boxP);
      ctx.translate(tc.tx, tc.ty);
      ctx.scale(sc, sc);
      ctx.translate(-tc.tx, -tc.ty);
      drawCardGlass(bx, by, tc.tw, boxH, minD * 0.022, '#131632', i === 2 ? C.metal : gemCol, 0.55);
      ctx.font = '800 ' + tagFs + 'px ' + fontStack;
      ctx.fillStyle = '#FFFDF5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = wrapLines(tagItems[i], tc.tw - minD * 0.045, 2);
      const baseLineY = tc.ty - ((lines.length - 1) * tagFs * 1.2) * 0.5;
      lines.forEach((ln, lIdx) => {
        ctx.fillText(ln, tc.tx, baseLineY + lIdx * tagFs * 1.25);
      });
      ctx.restore();
    }
  }`;

    case 'rule_checklist_card':
      return `
  // 2.5D Structured Numbered Rule / Upay Checklist Card with Animated Checkmarks & Active Spotlight
  const isWide = width > height * 1.05;
  const card = C.card;
  const panelW = isWide ? width * 0.72 : width * 0.88;
  const panelH = isWide ? height * 0.49 : height * 0.445;
  const panelX = cx - panelW * 0.5;
  const panelY = isWide ? height * 0.215 : height * 0.225;
  const rad = minD * 0.036;
  const floatY = Math.sin(p * Math.PI * 2) * minD * 0.005;

  ctx.save();
  ctx.translate(0, floatY);
  const cardIn = 0.58 + 0.42 * clamp01(p / 0.14);
  ctx.globalAlpha = cardIn;
  drawCardGlass(panelX, panelY, panelW, panelH, rad, '#12102B', C.metal, 0.52);

  // Header Strip inside Card
  const chipFs = Math.round(minD * (isWide ? 0.024 : 0.023));
  drawChipPill(cx, panelY + minD * 0.048, card.kickerTag, hexRgba(C.accent, 0.22), hexRgba(C.metal, 0.82), '#FDE68A', chipFs);
  const headFs = Math.round(minD * (isWide ? 0.034 : 0.033));
  ctx.font = '800 ' + headFs + 'px ' + fontStack;
  ctx.fillStyle = '#FFFDF5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const headLines = wrapLines(card.headline, panelW - minD * 0.08, 1);
  if (headLines[0]) {
    ctx.fillText(headLines[0], cx, panelY + minD * 0.108);
  }

  // Checklist Rows (2–3 items) with Active Gliding Highlight + Popping Checkmarks
  const rows = card.items.slice(0, 3);
  const rowsStartY = panelY + minD * 0.15;
  const availH = panelH - minD * 0.19;
  const rowGap = minD * 0.018;
  const rowH = (availH - rowGap * Math.max(0, rows.length - 1)) / Math.max(1, rows.length);
  const activeIdx = Math.min(rows.length - 1, Math.floor(p * rows.length * 1.15));
  const rowFs = Math.round(minD * (isWide ? 0.029 : 0.0285));

  for (let i = 0; i < rows.length; i++) {
    const ry = rowsStartY + i * (rowH + rowGap);
    const rx = panelX + minD * 0.034;
    const rw = panelW - minD * 0.068;
    const rowIn = i === 0 ? 0.58 + 0.42 * clamp01(p / 0.14) : 0.2 + 0.8 * clamp01((p - (0.04 + i * 0.14)) / 0.16);
    const isChecked = p >= 0.14 + i * 0.22;
    const isActive = i === activeIdx;

    ctx.save();
    ctx.globalAlpha = rowIn;
    ctx.translate((1 - easeBack(rowIn)) * minD * 0.04, 0);
    ctx.fillStyle = isActive ? hexRgba(C.accent, 0.22) : 'rgba(255, 255, 255, 0.05)';
    rRect(rx, ry, rw, rowH, minD * 0.022);
    ctx.fill();
    ctx.strokeStyle = isActive ? hexRgba(C.metal, 0.9) : 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = isActive ? Math.max(2, minD * 0.0032) : 1;
    ctx.stroke();

    const badgeR = Math.min(rowH * 0.34, minD * 0.032);
    const badgeX = rx + badgeR * 1.55;
    const badgeY = ry + rowH * 0.5;
    if (isChecked) {
      drawStatusCircle(badgeX, badgeY, badgeR, 'check', easeBack(clamp01((p - (0.18 + i * 0.24)) / 0.16)));
    } else {
      ctx.fillStyle = hexRgba(C.metal, 0.22);
      ctx.strokeStyle = hexRgba(C.metal, 0.8);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '800 ' + Math.round(badgeR * 1.1) + 'px ' + fontStack;
      ctx.fillStyle = '#FDE68A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), badgeX, badgeY + 1);
    }

    ctx.font = (isActive ? '800 ' : '700 ') + rowFs + 'px ' + fontStack;
    ctx.fillStyle = isActive ? '#FFFDF5' : '#E2E8F0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const rLines = wrapLines(rows[i], rw - badgeR * 3.8, 2);
    const textBaseY = ry + rowH * 0.5 - ((rLines.length - 1) * rowFs * 1.18) * 0.5;
    rLines.forEach((ln, lIdx) => {
      ctx.fillText(ln, rx + badgeR * 3.15, textBaseY + lIdx * rowFs * 1.2);
    });
    ctx.restore();
  }

  // Slim animated golden progress bar at bottom edge of card
  const barX = panelX + minD * 0.04;
  const barW = panelW - minD * 0.08;
  const barY = panelY + panelH - minD * 0.022;
  const barH = Math.max(4, minD * 0.0065);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rRect(barX, barY, barW, barH, barH * 0.5);
  ctx.fill();
  const barGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
  barGrad.addColorStop(0, C.accent);
  barGrad.addColorStop(1, '#34D399');
  ctx.fillStyle = barGrad;
  rRect(barX, barY, Math.max(barH, barW * clamp01(p * 1.05)), barH, barH * 0.5);
  ctx.fill();
  ctx.restore();`;

    case 'comparison_verdict_card':
      return `
  // 2.5D Cause → Effect / Before → After Verdict Cards with Animated Energy Bridge & Impact Gauge
  const isWide = width > height * 1.05;
  const card = C.card;
  const floatY = Math.sin(p * Math.PI * 2) * minD * 0.006;
  const chipFs = Math.round(minD * (isWide ? 0.027 : 0.025));
  drawChipPill(cx, height * 0.215, card.kickerTag, 'rgba(16, 16, 36, 0.92)', hexRgba(C.metal, 0.8), '#FDE68A', chipFs);

  const stage1In = 0.56 + 0.44 * clamp01(p / 0.16);
  const bridgeP = 0.22 + 0.78 * clamp01((p - 0.12) / 0.22);
  const stage2In = 0.36 + 0.64 * clamp01((p - 0.24) / 0.22);
  const gaugeFill = clamp01((p - 0.42) / 0.42);

  const rad = minD * 0.032;
  const lblFs = Math.round(minD * 0.026);
  const bodyFs = Math.round(minD * (isWide ? 0.033 : 0.032));

  if (isWide) {
    const pW = width * 0.38;
    const pH = height * 0.38;
    const pY = height * 0.295 + floatY;
    const x1 = cx - pW - width * 0.052;
    const x2 = cx + width * 0.052;

    // Stage 1: Cause / Action
    ctx.save();
    ctx.globalAlpha = stage1In;
    drawCardGlass(x1, pY, pW, pH, rad, '#24180B', '#F59E0B', 0.45);
    drawChipPill(x1 + pW * 0.5, pY + minD * 0.048, card.leftLabel, 'rgba(245,158,11,0.2)', '#F59E0B', '#FDE68A', lblFs);
    ctx.font = '700 ' + bodyFs + 'px ' + fontStack;
    ctx.fillStyle = '#FFFBEB';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cLines = wrapLines(card.leftText, pW - minD * 0.06, 4);
    const cStart = pY + pH * 0.56 - ((cLines.length - 1) * bodyFs * 1.32) * 0.5;
    cLines.forEach((ln, idx) => ctx.fillText(ln, x1 + pW * 0.5, cStart + idx * bodyFs * 1.35));
    ctx.restore();

    // Glowing Energy Bridge
    drawGlowArrow(x1 + pW + width * 0.01, pY + pH * 0.5, x2 - width * 0.01, pY + pH * 0.5, '#34D399', minD * 0.009, bridgeP);

    // Stage 2: Effect / Verdict + Impact Gauge
    ctx.save();
    ctx.globalAlpha = stage2In;
    drawCardGlass(x2, pY, pW, pH, rad, '#0A2524', '#34D399', 0.7);
    drawChipPill(x2 + pW * 0.5, pY + minD * 0.048, card.rightLabel, 'rgba(16,185,129,0.22)', '#34D399', '#A7F3D0', lblFs);
    ctx.font = '800 ' + bodyFs + 'px ' + fontStack;
    ctx.fillStyle = '#FFFDF5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const eLines = wrapLines(card.rightText, pW - minD * 0.06, 3);
    const eStart = pY + pH * 0.49 - ((eLines.length - 1) * bodyFs * 1.3) * 0.5;
    eLines.forEach((ln, idx) => ctx.fillText(ln, x2 + pW * 0.5, eStart + idx * bodyFs * 1.32));

    // Charging Outcome Meter
    const gX = x2 + minD * 0.04;
    const gW = pW - minD * 0.08;
    const gY = pY + pH - minD * 0.045;
    const gH = Math.max(8, minD * 0.012);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    rRect(gX, gY, gW, gH, gH * 0.5);
    ctx.fill();
    const mGrad = ctx.createLinearGradient(gX, gY, gX + gW, gY);
    mGrad.addColorStop(0, C.metal);
    mGrad.addColorStop(1, '#34D399');
    ctx.fillStyle = mGrad;
    rRect(gX, gY, Math.max(gH, gW * (0.12 + 0.82 * gaugeFill)), gH, gH * 0.5);
    ctx.fill();
    ctx.restore();
  } else {
    const pW = width * 0.86;
    const pH1 = height * 0.16;
    const pH2 = height * 0.185;
    const pX = cx - pW * 0.5;
    const y1 = height * 0.262 + floatY * 0.5;
    const y2 = height * 0.485 - floatY * 0.5;

    // Stage 1
    ctx.save();
    ctx.globalAlpha = stage1In;
    drawCardGlass(pX, y1, pW, pH1, rad, '#24180B', '#F59E0B', 0.45);
    drawChipPill(cx, y1 + minD * 0.036, card.leftLabel, 'rgba(245,158,11,0.22)', '#F59E0B', '#FDE68A', lblFs);
    ctx.font = '700 ' + bodyFs + 'px ' + fontStack;
    ctx.fillStyle = '#FFFBEB';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cLines = wrapLines(card.leftText, pW - minD * 0.08, 2);
    const cStart = y1 + pH1 * 0.64 - ((cLines.length - 1) * bodyFs * 1.2) * 0.5;
    cLines.forEach((ln, idx) => ctx.fillText(ln, cx, cStart + idx * bodyFs * 1.26));
    ctx.restore();

    // Energy Bridge Arrow
    drawGlowArrow(cx, y1 + pH1 + height * 0.008, cx, y2 - height * 0.01, '#34D399', minD * 0.009, bridgeP);

    // Stage 2 + Impact Gauge
    ctx.save();
    ctx.globalAlpha = stage2In;
    drawCardGlass(pX, y2, pW, pH2, rad, '#0A2524', '#34D399', 0.72);
    drawChipPill(cx, y2 + minD * 0.036, card.rightLabel, 'rgba(16,185,129,0.22)', '#34D399', '#A7F3D0', lblFs);
    ctx.font = '800 ' + bodyFs + 'px ' + fontStack;
    ctx.fillStyle = '#FFFDF5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const eLines = wrapLines(card.rightText, pW - minD * 0.08, 2);
    const eStart = y2 + pH2 * 0.54 - ((eLines.length - 1) * bodyFs * 1.22) * 0.5;
    eLines.forEach((ln, idx) => ctx.fillText(ln, cx, eStart + idx * bodyFs * 1.26));

    const gX = pX + minD * 0.05;
    const gW = pW - minD * 0.1;
    const gY = y2 + pH2 - minD * 0.034;
    const gH = Math.max(7, minD * 0.011);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    rRect(gX, gY, gW, gH, gH * 0.5);
    ctx.fill();
    const mGrad = ctx.createLinearGradient(gX, gY, gX + gW, gY);
    mGrad.addColorStop(0, C.metal);
    mGrad.addColorStop(1, '#34D399');
    ctx.fillStyle = mGrad;
    rRect(gX, gY, Math.max(gH, gW * (0.12 + 0.82 * gaugeFill)), gH, gH * 0.5);
    ctx.fill();
    ctx.restore();
  }`;

    case 'key_takeaway_callout':
      return `
  // 2.5D Editorial Spotlight Key Takeaway Card with Animated Highlight Ribbon Sweep & Emblem Badge
  const isWide = width > height * 1.05;
  const card = C.card;
  const pW = isWide ? width * 0.72 : width * 0.86;
  const pH = isWide ? height * 0.45 : height * 0.41;
  const pX = cx - pW * 0.5;
  const pY = isWide ? height * 0.235 : height * 0.24;
  const rad = minD * 0.038;
  const floatY = Math.sin(p * Math.PI * 2) * minD * 0.007;

  // Radiant Spotlight Halo behind Editorial Card
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(cx, pY + pH * 0.45, minD * 0.04, cx, pY + pH * 0.45, minD * 0.52);
  halo.addColorStop(0, hexRgba(C.metal, 0.36));
  halo.addColorStop(0.55, hexRgba(C.accent, 0.14));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, pY + pH * 0.45, minD * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  const cardIn = 0.58 + 0.42 * clamp01(p / 0.16);
  const sc = 0.94 + 0.06 * easeBack(cardIn);
  ctx.globalAlpha = cardIn;
  ctx.translate(cx, pY + pH * 0.5 + floatY);
  ctx.scale(sc, sc);
  ctx.translate(-cx, -(pY + pH * 0.5));

  drawCardGlass(pX, pY, pW, pH, rad, '#18102E', C.metal, 0.65);

  // Ornamental Golden Corner Brackets
  const brLen = minD * 0.045;
  ctx.strokeStyle = hexRgba(C.metal, 0.88);
  ctx.lineWidth = Math.max(2.5, minD * 0.004);
  ctx.lineCap = 'round';
  const corners = [
    [pX + 14, pY + 14, 1, 1],
    [pX + pW - 14, pY + 14, -1, 1],
    [pX + 14, pY + pH - 14, 1, -1],
    [pX + pW - 14, pY + pH - 14, -1, -1],
  ];
  for (let c = 0; c < corners.length; c++) {
    const cr = corners[c];
    ctx.beginPath();
    ctx.moveTo(cr[0], cr[1] + cr[3] * brLen);
    ctx.lineTo(cr[0], cr[1]);
    ctx.lineTo(cr[0] + cr[2] * brLen, cr[1]);
    ctx.stroke();
  }

  // Emblem Badge Pill at Upper Rim
  drawChipPill(cx, pY + minD * 0.046, '✦ ' + card.kickerTag + ' ✦', 'rgba(30, 18, 52, 0.96)', hexRgba(C.metal, 0.9), '#FDE68A', Math.round(minD * 0.024));

  // Headline with Animated Golden Highlighter Ribbon Sweep behind it
  const headFs = Math.round(minD * (isWide ? 0.044 : 0.041));
  ctx.font = '800 ' + headFs + 'px ' + fontStack;
  const headLines = wrapLines(card.headline, pW - minD * 0.1, 2);
  const headCenterY = pY + pH * 0.39;
  const hiSweep = clamp01((p - 0.16) / 0.28);
  if (hiSweep > 0.02 && headLines.length > 0) {
    const hiW = Math.min(pW - minD * 0.12, ctx.measureText(headLines[0]).width + minD * 0.05) * hiSweep;
    const hiH = headFs * 1.18;
    ctx.fillStyle = hexRgba(C.accent, 0.28);
    rRect(cx - hiW * 0.5, headCenterY - ((headLines.length - 1) * headFs * 0.65) - hiH * 0.5, hiW, hiH, hiH * 0.35);
    ctx.fill();
  }
  ctx.fillStyle = '#FFFDF5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hStart = headCenterY - ((headLines.length - 1) * headFs * 1.25) * 0.5;
  headLines.forEach((ln, idx) => {
    ctx.fillText(ln, cx, hStart + idx * headFs * 1.28);
  });

  // Supporting Point Chips fading in below headline
  const subPoints = card.items.slice(0, 2);
  const subFs = Math.round(minD * (isWide ? 0.027 : 0.026));
  for (let i = 0; i < subPoints.length; i++) {
    const ptIn = clamp01((p - (0.32 + i * 0.18)) / 0.2);
    const py = pY + pH * (subPoints.length === 1 ? 0.74 : 0.66 + i * 0.16);
    const pillW = pW - minD * 0.1;
    const pillH = minD * 0.062;
    ctx.save();
    ctx.globalAlpha = ptIn;
    ctx.translate(0, (1 - ptIn) * minD * 0.018);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    rRect(cx - pillW * 0.5, py - pillH * 0.5, pillW, pillH, pillH * 0.45);
    ctx.fill();
    ctx.strokeStyle = hexRgba(C.metal, 0.36);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = '700 ' + subFs + 'px ' + fontStack;
    ctx.fillStyle = '#FEF3C7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pLines = wrapLines(subPoints[i], pillW - minD * 0.06, 1);
    if (pLines[0]) ctx.fillText('• ' + pLines[0], cx, py + 1);
    ctx.restore();
  }
  ctx.restore();`;

    case 'copper_pot_sun_offering':
      return `
  // Rising Golden Sun with Volumetric God-Rays
  const sunX = cx + minD * 0.16;
  const sunY = cy - minD * 0.12 - ease * minD * 0.035;
  const sunR = minD * 0.145;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let r = 0; r < 14; r++) {
    const ang = (r / 14) * Math.PI * 2 + p * 0.45;
    const len = minD * (0.28 + (r % 2) * 0.12);
    const rg = ctx.createLinearGradient(sunX, sunY, sunX + Math.cos(ang) * len, sunY + Math.sin(ang) * len);
    rg.addColorStop(0, hexRgba(C.metal, 0.28));
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = rg;
    ctx.lineWidth = minD * 0.022;
    ctx.beginPath();
    ctx.moveTo(sunX, sunY);
    ctx.lineTo(sunX + Math.cos(ang) * len, sunY + Math.sin(ang) * len);
    ctx.stroke();
  }
  const sunOrb = ctx.createRadialGradient(sunX, sunY, sunR * 0.1, sunX, sunY, sunR * 1.9);
  sunOrb.addColorStop(0, '#FFFDF2');
  sunOrb.addColorStop(0.32, C.metal);
  sunOrb.addColorStop(0.62, hexRgba(C.accent, 0.6));
  sunOrb.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunOrb;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Tilted Metallic Copper Kalash / Lota (specular bronze-copper radial gradient)
  const potX = cx - minD * 0.18;
  const potY = cy - minD * 0.12 + Math.sin(p * Math.PI * 2) * minD * 0.01;
  ctx.save();
  ctx.translate(potX, potY);
  ctx.rotate(0.58 + Math.sin(p * Math.PI) * 0.12);
  ctx.shadowColor = hexRgba(C.accent, 0.45);
  ctx.shadowBlur = minD * 0.04;
  const potGrad = ctx.createRadialGradient(-minD * 0.03, -minD * 0.03, minD * 0.01, 0, 0, minD * 0.13);
  potGrad.addColorStop(0, '#FDBA74');
  potGrad.addColorStop(0.38, '#C25E28');
  potGrad.addColorStop(0.78, '#6B2810');
  potGrad.addColorStop(1, '#2D0F06');
  ctx.fillStyle = potGrad;
  ctx.beginPath();
  ctx.ellipse(0, minD * 0.02, minD * 0.088, minD * 0.095, 0, 0, Math.PI * 2);
  ctx.fill();
  // Neck & flared rim
  ctx.beginPath();
  ctx.moveTo(-minD * 0.042, -minD * 0.06);
  ctx.quadraticCurveTo(-minD * 0.06, -minD * 0.105, -minD * 0.068, -minD * 0.118);
  ctx.lineTo(minD * 0.068, -minD * 0.118);
  ctx.quadraticCurveTo(minD * 0.06, -minD * 0.105, minD * 0.042, -minD * 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = hexRgba(C.metal, 0.7);
  ctx.lineWidth = minD * 0.005;
  ctx.beginPath();
  ctx.ellipse(0, -minD * 0.118, minD * 0.068, minD * 0.018, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Luminous Golden-Aqua Pouring Water Stream & Splashing Light Droplets
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const startX = potX + minD * 0.085;
  const startY = potY - minD * 0.08;
  const endX = cx + minD * 0.02;
  const endY = cy + minD * 0.28;
  for (let s = 0; s < 3; s++) {
    const streamGrad = ctx.createLinearGradient(startX, startY, endX, endY);
    streamGrad.addColorStop(0, 'rgba(255,250,235,0.85)');
    streamGrad.addColorStop(0.45, hexRgba(C.metal, 0.65));
    streamGrad.addColorStop(1, 'rgba(125,211,252,0.12)');
    ctx.strokeStyle = streamGrad;
    ctx.lineWidth = minD * (0.016 - s * 0.004);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(
      startX + minD * (0.07 + s * 0.008),
      startY + minD * 0.06,
      endX - minD * 0.03,
      endY - minD * 0.14,
      endX + Math.sin(p * 12 + s) * minD * 0.008,
      endY,
    );
    ctx.stroke();
  }
  for (let d = 0; d < 18; d++) {
    const t = (p * 1.8 + d / 18) % 1;
    const bx = (1 - t) * (1 - t) * startX + 2 * (1 - t) * t * (startX + minD * 0.08) + t * t * endX;
    const by = (1 - t) * (1 - t) * startY + 2 * (1 - t) * t * (startY + minD * 0.08) + t * t * endY;
    const dr = minD * (0.004 + (d % 3) * 0.0025);
    ctx.fillStyle = hexRgba('#FFF7D6', (1 - t * 0.4) * 0.85);
    ctx.beginPath();
    ctx.arc(bx + Math.sin(d * 4 + p * 8) * minD * 0.014, by, dr, 0, Math.PI * 2);
    ctx.fill();
  }
  // Water ripple rings at base
  for (let w = 0; w < 3; w++) {
    const wt = (p + w / 3) % 1;
    ctx.strokeStyle = hexRgba(C.metal, (1 - wt) * 0.55);
    ctx.lineWidth = minD * 0.003;
    ctx.beginPath();
    ctx.ellipse(endX, endY, minD * (0.04 + wt * 0.18), minD * (0.012 + wt * 0.045), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();`;

    case 'peepal_diya_shrine':
      return `
  // Rim-lit Peepal Tree Branch & Delicate Heart Leaves in Upper Parallax
  ctx.save();
  ctx.strokeStyle = hexRgba(C.metal, 0.35);
  ctx.lineWidth = minD * 0.014;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - width * 0.45, cy - minD * 0.34);
  ctx.quadraticCurveTo(cx - minD * 0.05, cy - minD * 0.24, cx + minD * 0.28, cy - minD * 0.29);
  ctx.stroke();
  for (let lf = 0; lf < 9; lf++) {
    const lx = cx - minD * 0.28 + lf * minD * 0.068;
    const ly = cy - minD * 0.28 + Math.sin(lf * 1.3) * minD * 0.03;
    const sway = Math.sin(p * Math.PI * 2 + lf * 0.9) * 0.09;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(0.25 + sway + (lf % 2 === 0 ? 0.15 : -0.2));
    const lg = ctx.createLinearGradient(0, 0, 0, minD * 0.075);
    lg.addColorStop(0, '#0F1B14');
    lg.addColorStop(1, '#1E3A24');
    ctx.fillStyle = lg;
    ctx.strokeStyle = hexRgba(C.metal, 0.5);
    ctx.lineWidth = minD * 0.0022;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(minD * 0.032, minD * 0.014, minD * 0.025, minD * 0.055, 0, minD * 0.085);
    ctx.bezierCurveTo(-minD * 0.025, minD * 0.055, -minD * 0.032, minD * 0.014, 0, 0);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Ornate Hammered Brass Diya & Flickering Mustard-Oil Flame
  const diyaY = cy + minD * 0.16;
  const flick = Math.sin(p * Math.PI * 10) * minD * 0.008;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const aura = ctx.createRadialGradient(cx, diyaY - minD * 0.12, minD * 0.01, cx, diyaY - minD * 0.12, minD * 0.38);
  aura.addColorStop(0, 'rgba(255,248,220,0.75)');
  aura.addColorStop(0.28, hexRgba(C.accent, 0.45));
  aura.addColorStop(0.65, hexRgba(C.accent, 0.12));
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, diyaY - minD * 0.12, minD * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Diya brass bowl
  const brass = ctx.createLinearGradient(cx - minD * 0.18, diyaY, cx + minD * 0.18, diyaY + minD * 0.09);
  brass.addColorStop(0, '#78350F');
  brass.addColorStop(0.35, '#F59E0B');
  brass.addColorStop(0.6, '#FEF3C7');
  brass.addColorStop(1, '#451A03');
  ctx.fillStyle = brass;
  ctx.shadowColor = hexRgba(C.accent, 0.55);
  ctx.shadowBlur = minD * 0.04;
  ctx.beginPath();
  ctx.moveTo(cx - minD * 0.18, diyaY);
  ctx.quadraticCurveTo(cx, diyaY + minD * 0.13, cx + minD * 0.18, diyaY);
  ctx.quadraticCurveTo(cx, diyaY + minD * 0.032, cx - minD * 0.18, diyaY);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Animated 3-layer realistic flame
  const fBaseY = diyaY - minD * 0.01;
  const fTopY = diyaY - minD * 0.21 + Math.sin(p * Math.PI * 14) * minD * 0.012;
  const fGrad = ctx.createLinearGradient(cx, fTopY, cx, fBaseY);
  fGrad.addColorStop(0, '#FFFBEB');
  fGrad.addColorStop(0.45, '#FBBF24');
  fGrad.addColorStop(1, '#EA580C');
  ctx.fillStyle = fGrad;
  ctx.beginPath();
  ctx.moveTo(cx, fBaseY);
  ctx.bezierCurveTo(cx + minD * 0.075, fBaseY - minD * 0.06, cx + minD * 0.04 + flick, fTopY + minD * 0.05, cx + flick, fTopY);
  ctx.bezierCurveTo(cx - minD * 0.04 + flick, fTopY + minD * 0.05, cx - minD * 0.075, fBaseY - minD * 0.06, cx, fBaseY);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(cx, fBaseY - minD * 0.015);
  ctx.bezierCurveTo(cx + minD * 0.028, fBaseY - minD * 0.05, cx + minD * 0.015 + flick * 0.5, fTopY + minD * 0.09, cx + flick * 0.5, fTopY + minD * 0.065);
  ctx.bezierCurveTo(cx - minD * 0.015 + flick * 0.5, fTopY + minD * 0.09, cx - minD * 0.028, fBaseY - minD * 0.05, cx, fBaseY - minD * 0.015);
  ctx.fill();`;

    case 'golden_diamond_kundli':
      return `
  // Floating Golden Diamond Vedic Kundli (Zero outer solid card — pure glowing sacred lines on starfield)
  const sz = minD * 0.44;
  const half = sz * 0.5;
  const pulse = 0.72 + 0.28 * Math.sin(p * Math.PI * 4);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const kAura = ctx.createRadialGradient(cx, cy, minD * 0.02, cx, cy, sz * 0.88);
  kAura.addColorStop(0, hexRgba(C.accent, 0.26 * pulse));
  kAura.addColorStop(0.6, hexRgba(C.accent, 0.07));
  kAura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = kAura;
  ctx.beginPath();
  ctx.arc(cx, cy, sz * 0.88, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rotating subtle celestial zodiac ring behind diamond
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p * 0.4);
  ctx.strokeStyle = hexRgba(C.metal, 0.25);
  ctx.lineWidth = minD * 0.0025;
  ctx.beginPath();
  ctx.arc(0, 0, half * 1.48, 0, Math.PI * 2);
  ctx.stroke();
  for (let z = 0; z < 24; z++) {
    const a = (z / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * half * 1.42, Math.sin(a) * half * 1.42);
    ctx.lineTo(Math.cos(a) * half * 1.52, Math.sin(a) * half * 1.52);
    ctx.stroke();
  }
  ctx.restore();

  // Illuminated Active House Diamond (default 10th house — right central diamond)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const activeH = C.houses[0] || 10;
  const hCenter = activeH === 1 ? [cx, cy - half * 0.5] : activeH === 4 ? [cx - half * 0.5, cy] : activeH === 7 ? [cx, cy + half * 0.5] : [cx + half * 0.5, cy];
  const hGlow = ctx.createRadialGradient(hCenter[0], hCenter[1], 0, hCenter[0], hCenter[1], half * 0.65);
  hGlow.addColorStop(0, hexRgba(C.metal, 0.62 * pulse));
  hGlow.addColorStop(0.55, hexRgba(C.accent, 0.24 * pulse));
  hGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGlow;
  ctx.beginPath();
  ctx.moveTo(hCenter[0], hCenter[1] - half * 0.5);
  ctx.lineTo(hCenter[0] + half * 0.5, hCenter[1]);
  ctx.lineTo(hCenter[0], hCenter[1] + half * 0.5);
  ctx.lineTo(hCenter[0] - half * 0.5, hCenter[1]);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp metallic gold hairline North-Indian Kundli geometry
  ctx.save();
  const lineGrad = ctx.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
  lineGrad.addColorStop(0, C.metal);
  lineGrad.addColorStop(0.5, C.accent);
  lineGrad.addColorStop(1, C.metal);
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = Math.max(1.6, minD * 0.0042);
  ctx.shadowColor = hexRgba(C.accent, 0.7);
  ctx.shadowBlur = minD * 0.025;
  ctx.beginPath();
  // Diagonals
  ctx.moveTo(cx - half, cy - half);
  ctx.lineTo(cx + half, cy + half);
  ctx.moveTo(cx + half, cy - half);
  ctx.lineTo(cx - half, cy + half);
  // Inner diamond
  ctx.moveTo(cx, cy - half);
  ctx.lineTo(cx + half, cy);
  ctx.lineTo(cx, cy + half);
  ctx.lineTo(cx - half, cy);
  ctx.closePath();
  // Soft corner brackets instead of heavy outer rectangle
  ctx.moveTo(cx - half, cy - half);
  ctx.lineTo(cx + half, cy - half);
  ctx.lineTo(cx + half, cy + half);
  ctx.lineTo(cx - half, cy + half);
  ctx.closePath();
  ctx.stroke();

  // Subtle house number label inside active diamond
  ctx.fillStyle = '#FFFBEB';
  ctx.font = '600 ' + Math.round(minD * 0.048) + 'px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(activeH) + 'H', hCenter[0], hCenter[1]);
  ctx.restore();`;

    case 'flowing_sacred_river':
      return `
  // Twilight Himalayan Horizon Silhouettes with Golden Rim Light
  const horizonY = cy + minD * 0.02;
  ctx.save();
  for (let m = 0; m < 2; m++) {
    ctx.beginPath();
    ctx.moveTo(0, horizonY + minD * 0.05);
    ctx.lineTo(width * 0.18, horizonY - minD * (0.14 - m * 0.04));
    ctx.lineTo(width * 0.42, horizonY - minD * (0.04 - m * 0.02));
    ctx.lineTo(width * 0.68, horizonY - minD * (0.18 - m * 0.05));
    ctx.lineTo(width, horizonY - minD * 0.02);
    ctx.lineTo(width, horizonY + minD * 0.08);
    ctx.lineTo(0, horizonY + minD * 0.08);
    ctx.closePath();
    ctx.fillStyle = m === 0 ? 'rgba(12,10,24,0.72)' : 'rgba(6,5,14,0.92)';
    ctx.fill();
    ctx.strokeStyle = hexRgba(C.metal, m === 0 ? 0.25 : 0.42);
    ctx.lineWidth = minD * 0.0025;
    ctx.stroke();
  }
  ctx.restore();

  // Moon / Twilight Reflection Pillar
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const moonY = cy - minD * 0.21;
  const moonG = ctx.createRadialGradient(cx, moonY, 0, cx, moonY, minD * 0.16);
  moonG.addColorStop(0, '#FFFBEB');
  moonG.addColorStop(0.35, hexRgba(C.metal, 0.5));
  moonG.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = moonG;
  ctx.beginPath();
  ctx.arc(cx, moonY, minD * 0.16, 0, Math.PI * 2);
  ctx.fill();

  // Flowing Luminous River Waves
  for (let w = 0; w < 14; w++) {
    const wy = horizonY + minD * 0.04 + w * minD * 0.028;
    const waveShift = Math.sin(p * Math.PI * 3 + w * 0.8) * minD * 0.05;
    const wGrad = ctx.createLinearGradient(0, wy, width, wy);
    wGrad.addColorStop(0, 'rgba(0,0,0,0)');
    wGrad.addColorStop(0.35, hexRgba(C.accent, 0.22));
    wGrad.addColorStop(0.5, hexRgba(C.metal, 0.55));
    wGrad.addColorStop(0.65, hexRgba(C.accent, 0.22));
    wGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = wGrad;
    ctx.lineWidth = minD * (0.0025 + w * 0.0004);
    ctx.beginPath();
    ctx.moveTo(width * 0.05, wy);
    ctx.bezierCurveTo(width * 0.35, wy + waveShift * 0.3, width * 0.65, wy - waveShift * 0.3, width * 0.95, wy);
    ctx.stroke();
  }

  // Drifting Glowing Floating Lamps on the Water
  for (let d = 0; d < 5; d++) {
    const dt = (p * 0.35 + d * 0.21) % 1;
    const dx = width * (0.14 + dt * 0.72);
    const dy = horizonY + minD * (0.08 + (d % 3) * 0.085) + Math.sin(p * 6 + d) * minD * 0.008;
    const dg = ctx.createRadialGradient(dx, dy, 0, dx, dy, minD * 0.055);
    dg.addColorStop(0, '#FFFDF2');
    dg.addColorStop(0.35, hexRgba(C.accent, 0.6));
    dg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(dx, dy, minD * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();`;

    case 'luxury_growth_curve':
      return `
  // Sleek Minimalist Horizon Grid Lines (No boxes)
  const leftX = cx - minD * 0.34;
  const rightX = cx + minD * 0.34;
  const baseY = cy + minD * 0.22;
  const topY = cy - minD * 0.24;
  ctx.save();
  ctx.strokeStyle = hexRgba(C.metal, 0.12);
  ctx.lineWidth = Math.max(1, minD * 0.0018);
  for (let g = 0; g < 5; g++) {
    const gy = baseY - (g / 4) * (baseY - topY);
    ctx.beginPath();
    ctx.moveTo(leftX, gy);
    ctx.lineTo(rightX, gy);
    ctx.stroke();
  }

  // Glowing 3D Ascending Bars (Translucent obsidian-emerald glass)
  const barCount = 6;
  for (let b = 0; b < barCount; b++) {
    const bt = Math.max(0, Math.min(1, p * 1.4 - b * 0.09));
    const be = -(Math.cos(Math.PI * bt) - 1) / 2;
    const bx = leftX + (b + 0.5) * ((rightX - leftX) / barCount);
    const bw = minD * 0.055;
    const bh = (minD * 0.08 + Math.pow((b + 1) / barCount, 1.55) * (baseY - topY) * 0.85) * be;
    const bg = ctx.createLinearGradient(bx, baseY - bh, bx, baseY);
    bg.addColorStop(0, hexRgba(C.accent, 0.65));
    bg.addColorStop(1, hexRgba(C.accent, 0.04));
    ctx.fillStyle = bg;
    ctx.fillRect(bx - bw * 0.5, baseY - bh, bw, bh);
    ctx.fillStyle = C.metal;
    ctx.fillRect(bx - bw * 0.5, baseY - bh, bw, Math.max(2, minD * 0.004));
  }

  // Smooth Exponential Metallic Gold Curve Drawing with Progress
  ctx.globalCompositeOperation = 'lighter';
  const steps = Math.max(2, Math.floor(40 * (0.18 + ease * 0.82)));
  ctx.strokeStyle = C.metal;
  ctx.lineWidth = minD * 0.009;
  ctx.lineCap = 'round';
  ctx.shadowColor = hexRgba(C.accent, 0.85);
  ctx.shadowBlur = minD * 0.035;
  ctx.beginPath();
  let tipX = leftX;
  let tipY = baseY;
  for (let i = 0; i <= steps; i++) {
    const t = i / 40;
    const x = leftX + t * (rightX - leftX);
    const y = baseY - Math.pow(t, 1.65) * (baseY - topY);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    tipX = x;
    tipY = y;
  }
  ctx.stroke();

  // Leading Milestone Light Beacon
  const beacon = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, minD * 0.09);
  beacon.addColorStop(0, '#FFFFFF');
  beacon.addColorStop(0.3, C.metal);
  beacon.addColorStop(0.65, hexRgba(C.accent, 0.45));
  beacon.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = beacon;
  ctx.beginPath();
  ctx.arc(tipX, tipY, minD * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();`;

    case 'cosmic_time_wheel':
      return `
  // Ornate Counter-Rotating Metallic Gold Kalachakra / Time Wheel
  const wheelR = minD * 0.3;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = hexRgba(C.accent, 0.65);
  ctx.shadowBlur = minD * 0.03;

  // Outer engraved metallic ring
  ctx.save();
  ctx.rotate(ease * Math.PI * 0.55);
  ctx.strokeStyle = C.metal;
  ctx.lineWidth = minD * 0.008;
  ctx.beginPath();
  ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = minD * 0.003;
  ctx.strokeStyle = hexRgba(C.accent, 0.8);
  ctx.beginPath();
  ctx.arc(0, 0, wheelR * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  for (let s = 0; s < 12; s++) {
    const a = (s / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * wheelR * 0.25, Math.sin(a) * wheelR * 0.25);
    ctx.lineTo(Math.cos(a) * wheelR, Math.sin(a) * wheelR);
    ctx.stroke();
  }
  ctx.restore();

  // Counter-rotating inner celestial ring
  ctx.save();
  ctx.rotate(-ease * Math.PI * 0.9);
  ctx.strokeStyle = C.accent;
  ctx.lineWidth = minD * 0.005;
  ctx.beginPath();
  ctx.arc(0, 0, wheelR * 0.56, 0, Math.PI * 2);
  ctx.stroke();
  for (let n = 0; n < 8; n++) {
    const a = (n / 8) * Math.PI * 2;
    ctx.fillStyle = C.metal;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * wheelR * 0.56, Math.sin(a) * wheelR * 0.56, minD * 0.011, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Radiant volumetric sunburst core
  ctx.globalCompositeOperation = 'lighter';
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, wheelR * 0.45);
  core.addColorStop(0, '#FFFDF5');
  core.addColorStop(0.35, hexRgba(C.metal, 0.7));
  core.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, wheelR * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();`;

    case 'meditating_sage_aura':
      return `
  // Realistic Rim-Lit Meditating Silhouette Floating Directly on Starfield (ZERO Boxes!)
  const breathe = Math.sin(p * Math.PI * 2) * minD * 0.009;
  const figY = cy + minD * 0.08 + breathe;

  // Expanding golden halo & sacred aura ripples
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(cx, figY - minD * 0.14, minD * 0.02, cx, figY - minD * 0.1, minD * 0.38);
  halo.addColorStop(0, hexRgba(C.metal, 0.65));
  halo.addColorStop(0.35, hexRgba(C.accent, 0.28));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, figY - minD * 0.1, minD * 0.38, 0, Math.PI * 2);
  ctx.fill();
  for (let r = 0; r < 3; r++) {
    const rt = (p + r / 3) % 1;
    ctx.strokeStyle = hexRgba(C.metal, (1 - rt) * 0.38);
    ctx.lineWidth = minD * 0.0028;
    ctx.beginPath();
    ctx.arc(cx, figY - minD * 0.12, minD * (0.12 + rt * 0.28), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Smooth sculpted meditating silhouette with luminous golden rim light
  ctx.save();
  ctx.fillStyle = '#080614';
  ctx.strokeStyle = hexRgba(C.metal, 0.85);
  ctx.lineWidth = minD * 0.0042;
  ctx.shadowColor = hexRgba(C.accent, 0.85);
  ctx.shadowBlur = minD * 0.032;
  // Head & topknot
  ctx.beginPath();
  ctx.arc(cx, figY - minD * 0.215, minD * 0.044, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, figY - minD * 0.265, minD * 0.017, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Shoulders, serene folded arms & lotus-seated posture
  ctx.beginPath();
  ctx.moveTo(cx - minD * 0.025, figY - minD * 0.17);
  ctx.bezierCurveTo(cx - minD * 0.11, figY - minD * 0.14, cx - minD * 0.13, figY - minD * 0.02, cx - minD * 0.185, figY + minD * 0.085);
  ctx.quadraticCurveTo(cx - minD * 0.18, figY + minD * 0.145, cx, figY + minD * 0.145);
  ctx.quadraticCurveTo(cx + minD * 0.18, figY + minD * 0.145, cx + minD * 0.185, figY + minD * 0.085);
  ctx.bezierCurveTo(cx + minD * 0.13, figY - minD * 0.02, cx + minD * 0.11, figY - minD * 0.14, cx + minD * 0.025, figY - minD * 0.17);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle 7 Chakra Energy Light Points Along Spine
  ctx.globalCompositeOperation = 'lighter';
  for (let c = 0; c < 7; c++) {
    const cyPt = figY + minD * 0.1 - c * minD * 0.046;
    const pulse = 0.55 + 0.45 * Math.sin(p * Math.PI * 4 - c * 0.7);
    const cg = ctx.createRadialGradient(cx, cyPt, 0, cx, cyPt, minD * 0.022);
    cg.addColorStop(0, '#FFFFFF');
    cg.addColorStop(0.5, hexRgba(C.metal, 0.75 * pulse));
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx, cyPt, minD * 0.022, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();`;

    case 'lotus_tilak_awakening':
      return `
  // Unfolding Multi-Layered Metallic Golden Lotus & Ascending Light Beam
  const openAmt = 0.65 + ease * 0.35;
  const lotusY = cy + minD * 0.14;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const beam = ctx.createLinearGradient(cx, lotusY, cx, cy - minD * 0.38);
  beam.addColorStop(0, hexRgba(C.metal, 0.55));
  beam.addColorStop(0.5, hexRgba(C.accent, 0.2));
  beam.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(cx - minD * 0.04, lotusY);
  ctx.lineTo(cx + minD * 0.04, lotusY);
  ctx.lineTo(cx + minD * 0.18, cy - minD * 0.38);
  ctx.lineTo(cx - minD * 0.18, cy - minD * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Sculpted Metallic Gold Petals (outer & inner tiers)
  for (let tier = 0; tier < 2; tier++) {
    const count = tier === 0 ? 9 : 5;
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * (tier === 0 ? 0.25 : 0.22) * openAmt;
      const pLen = minD * (tier === 0 ? 0.24 : 0.18);
      const pWid = minD * (tier === 0 ? 0.068 : 0.055);
      ctx.save();
      ctx.translate(cx, lotusY);
      ctx.rotate(spread);
      const pg = ctx.createLinearGradient(0, -pLen, 0, 0);
      pg.addColorStop(0, C.metal);
      pg.addColorStop(0.5, C.accent);
      pg.addColorStop(1, '#3B1908');
      ctx.fillStyle = pg;
      ctx.strokeStyle = hexRgba('#FFFBEB', 0.55);
      ctx.lineWidth = minD * 0.0024;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(pWid, -pLen * 0.35, pWid * 0.75, -pLen * 0.85, 0, -pLen);
      ctx.bezierCurveTo(-pWid * 0.75, -pLen * 0.85, -pWid, -pLen * 0.35, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  // Glowing sacred central jewel
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const jg = ctx.createRadialGradient(cx, lotusY - minD * 0.12, 0, cx, lotusY - minD * 0.12, minD * 0.11);
  jg.addColorStop(0, '#FFFFFF');
  jg.addColorStop(0.4, hexRgba(C.metal, 0.75));
  jg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = jg;
  ctx.beginPath();
  ctx.arc(cx, lotusY - minD * 0.12, minD * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();`;

    case 'celestial_saturn_rings':
      return `
  // 3D Volumetric Ringed Planet with Sunlit Rim & Orbital Dust
  const pR = minD * 0.16;
  const tilt = -0.34 + Math.sin(p * Math.PI) * 0.05;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);

  // Back half of rings
  for (let r = 0; r < 3; r++) {
    ctx.strokeStyle = hexRgba(r === 1 ? C.metal : C.accent, 0.35 + r * 0.12);
    ctx.lineWidth = minD * (0.014 - r * 0.003);
    ctx.beginPath();
    ctx.ellipse(0, 0, pR * (1.75 + r * 0.24), pR * (0.44 + r * 0.06), 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }

  // Shaded 3D Planet Sphere
  const sp = ctx.createRadialGradient(-pR * 0.4, -pR * 0.4, pR * 0.1, 0, 0, pR * 1.1);
  sp.addColorStop(0, C.metal);
  sp.addColorStop(0.38, C.accent);
  sp.addColorStop(0.75, '#1D1433');
  sp.addColorStop(1, '#07050F');
  ctx.fillStyle = sp;
  ctx.beginPath();
  ctx.arc(0, 0, pR, 0, Math.PI * 2);
  ctx.fill();

  // Front half of rings
  ctx.globalCompositeOperation = 'lighter';
  for (let r = 0; r < 3; r++) {
    ctx.strokeStyle = hexRgba(r === 1 ? C.metal : C.accent, 0.55);
    ctx.lineWidth = minD * (0.016 - r * 0.003);
    ctx.beginPath();
    ctx.ellipse(0, 0, pR * (1.75 + r * 0.24), pR * (0.44 + r * 0.06), 0, 0, Math.PI);
    ctx.stroke();
  }
  ctx.restore();`;

    case 'temple_sanctum_rays':
      return `
  // Majestic Rim-Lit Temple Shikhara & Pillars with Volumetric Sanctum Light
  const baseY = cy + minD * 0.24;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const ang = -0.35 + i * 0.175 + Math.sin(p * Math.PI) * 0.04;
    ctx.save();
    ctx.translate(cx, cy - minD * 0.34);
    ctx.rotate(ang);
    const rg = ctx.createLinearGradient(0, 0, 0, minD * 0.65);
    rg.addColorStop(0, hexRgba(C.metal, 0.36));
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(-minD * 0.015, 0);
    ctx.lineTo(minD * 0.015, 0);
    ctx.lineTo(minD * 0.095, minD * 0.65);
    ctx.lineTo(-minD * 0.095, minD * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Sculpted Temple Shikhara Silhouette with Metallic Gold Rim
  ctx.save();
  ctx.fillStyle = '#090612';
  ctx.strokeStyle = hexRgba(C.metal, 0.68);
  ctx.lineWidth = minD * 0.0035;
  ctx.beginPath();
  ctx.moveTo(cx, cy - minD * 0.32);
  ctx.quadraticCurveTo(cx + minD * 0.09, cy - minD * 0.12, cx + minD * 0.17, baseY);
  ctx.lineTo(cx - minD * 0.17, baseY);
  ctx.quadraticCurveTo(cx - minD * 0.09, cy - minD * 0.12, cx, cy - minD * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Kalash spire at apex
  ctx.fillStyle = C.metal;
  ctx.beginPath();
  ctx.arc(cx, cy - minD * 0.345, minD * 0.016, 0, Math.PI * 2);
  ctx.fill();
  // Warm glowing sanctum doorway
  const doorG = ctx.createRadialGradient(cx, baseY - minD * 0.06, 0, cx, baseY - minD * 0.06, minD * 0.12);
  doorG.addColorStop(0, '#FFFBEB');
  doorG.addColorStop(0.45, hexRgba(C.accent, 0.72));
  doorG.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = doorG;
  ctx.beginPath();
  ctx.arc(cx, baseY - minD * 0.06, minD * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();`;

    case 'mountain_breakthrough_peak':
      return `
  // Volumetric Golden Sunrise Behind Heroic Summit
  const sunY = cy - minD * 0.04 - ease * minD * 0.07;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const sun = ctx.createRadialGradient(cx, sunY, 0, cx, sunY, minD * 0.42);
  sun.addColorStop(0, '#FFFDF5');
  sun.addColorStop(0.28, hexRgba(C.metal, 0.72));
  sun.addColorStop(0.6, hexRgba(C.accent, 0.25));
  sun.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(cx, sunY, minD * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Multi-layer Parallax Mountain Ridges with Rim Highlight
  const baseY = cy + minD * 0.32;
  ctx.save();
  ctx.fillStyle = '#090712';
  ctx.strokeStyle = hexRgba(C.metal, 0.75);
  ctx.lineWidth = minD * 0.0038;
  ctx.beginPath();
  ctx.moveTo(cx - width * 0.46, baseY);
  ctx.lineTo(cx - minD * 0.22, cy - minD * 0.04);
  ctx.lineTo(cx - minD * 0.09, cy + minD * 0.06);
  ctx.lineTo(cx, cy - minD * 0.22);
  ctx.lineTo(cx + minD * 0.12, cy + minD * 0.05);
  ctx.lineTo(cx + minD * 0.26, cy - minD * 0.08);
  ctx.lineTo(cx + width * 0.46, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();`;

    case 'neural_knowledge_constellation':
      return `
  // 3D Holographic Interconnected Knowledge Nodes & Flowing Energy Paths
  const pts = [];
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + p * 0.45;
    const rad = minD * (i % 2 === 0 ? 0.27 : 0.15);
    pts.push({
      x: cx + Math.cos(ang) * rad,
      y: cy + Math.sin(ang) * rad * 0.85,
      r: minD * (i % 3 === 0 ? 0.022 : 0.014),
    });
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = hexRgba(C.accent, 0.38);
  ctx.lineWidth = minD * 0.003;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const c = pts[(i + 3) % pts.length];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(cx, cy, b.x, b.y);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
    ctx.stroke();
  }
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    const ng = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pt.r * 3.2);
    ng.addColorStop(0, '#FFFFFF');
    ng.addColorStop(0.35, C.metal);
    ng.addColorStop(0.7, hexRgba(C.accent, 0.45));
    ng.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r * 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();`;

    case 'myth_shatter_prism':
      return `
  // High-Contrast Volumetric Truth Prism Refracting Light Beams
  const prR = minD * 0.22;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Incoming focused beam
  const inBeam = ctx.createLinearGradient(0, cy + minD * 0.06, cx - prR * 0.4, cy);
  inBeam.addColorStop(0, 'rgba(255,255,255,0.05)');
  inBeam.addColorStop(1, '#FFFDF5');
  ctx.strokeStyle = inBeam;
  ctx.lineWidth = minD * 0.016;
  ctx.beginPath();
  ctx.moveTo(0, cy + minD * 0.08);
  ctx.lineTo(cx - prR * 0.38, cy);
  ctx.stroke();

  // Refracted golden & luminous spectrum rays
  const rayColors = [C.metal, C.accent, '#38BDF8', '#F43F5E'];
  for (let i = 0; i < rayColors.length; i++) {
    const spreadY = cy + (i - 1.5) * minD * 0.14 + Math.sin(p * Math.PI * 2 + i) * minD * 0.02;
    const rg = ctx.createLinearGradient(cx + prR * 0.3, cy, width, spreadY);
    rg.addColorStop(0, hexRgba(rayColors[i], 0.85));
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = rg;
    ctx.lineWidth = minD * 0.022;
    ctx.beginPath();
    ctx.moveTo(cx + prR * 0.3, cy);
    ctx.lineTo(width, spreadY);
    ctx.stroke();
  }
  ctx.restore();

  // Floating Crystalline Prism with Rim Reflections
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(p * Math.PI) * 0.08);
  const pGrad = ctx.createLinearGradient(-prR, -prR, prR, prR);
  pGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
  pGrad.addColorStop(0.5, hexRgba(C.accent, 0.16));
  pGrad.addColorStop(1, 'rgba(10,8,20,0.65)');
  ctx.fillStyle = pGrad;
  ctx.strokeStyle = hexRgba(C.metal, 0.85);
  ctx.lineWidth = minD * 0.0045;
  ctx.shadowColor = hexRgba(C.accent, 0.75);
  ctx.shadowBlur = minD * 0.035;
  ctx.beginPath();
  ctx.moveTo(0, -prR);
  ctx.lineTo(prR * 0.92, prR * 0.68);
  ctx.lineTo(-prR * 0.92, prR * 0.68);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();`;

    case 'golden_compass_target':
      return `
  // Golden Compass Rose & Precision Target Rings with Rotating Needle
  const cR = minD * 0.255;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const cHalo = ctx.createRadialGradient(cx, cy, 0, cx, cy, cR * 1.65);
  cHalo.addColorStop(0, hexRgba(C.metal, 0.42));
  cHalo.addColorStop(0.5, hexRgba(C.accent, 0.16));
  cHalo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = cHalo;
  ctx.beginPath();
  ctx.arc(cx, cy, cR * 1.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  for (let ring = 0; ring < 3; ring++) {
    const rr = cR * (1 - ring * 0.28);
    ctx.strokeStyle = hexRgba(ring === 0 ? C.metal : C.accent, 0.8 - ring * 0.18);
    ctx.lineWidth = minD * (ring === 0 ? 0.005 : 0.0028);
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Degree ticks around outer compass bezel
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + p * 0.25;
    const isMajor = i % 9 === 0;
    const r0 = cR * (isMajor ? 0.86 : 0.92);
    ctx.strokeStyle = hexRgba(C.metal, isMajor ? 0.92 : 0.42);
    ctx.lineWidth = minD * (isMajor ? 0.004 : 0.0018);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * cR, Math.sin(a) * cR);
    ctx.stroke();
  }
  // Smooth oscillating golden compass needle locking onto true north
  const needleAng = -Math.PI / 2 + Math.sin(p * Math.PI * 2.5) * (1 - p * 0.72) * 0.55;
  ctx.rotate(needleAng);
  const nGrad = ctx.createLinearGradient(-cR * 0.72, 0, cR * 0.82, 0);
  nGrad.addColorStop(0, hexRgba(C.accent, 0.45));
  nGrad.addColorStop(0.5, '#FEF3C7');
  nGrad.addColorStop(1, C.metal);
  ctx.fillStyle = nGrad;
  ctx.shadowColor = hexRgba(C.metal, 0.75);
  ctx.shadowBlur = minD * 0.025;
  ctx.beginPath();
  ctx.moveTo(cR * 0.82, 0);
  ctx.lineTo(0, -minD * 0.024);
  ctx.lineTo(-cR * 0.62, 0);
  ctx.lineTo(0, minD * 0.024);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#FFFBEB';
  ctx.beginPath();
  ctx.arc(0, 0, minD * 0.018, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();`;

    case 'ascending_light_staircase':
      return `
  // Ascending Golden Light Staircase Rising Into Radiant Portal Horizon
  const portalY = cy - minD * 0.22;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pGlow = ctx.createRadialGradient(cx, portalY, 0, cx, portalY, minD * 0.42);
  pGlow.addColorStop(0, '#FFFBEB');
  pGlow.addColorStop(0.28, hexRgba(C.metal, 0.56));
  pGlow.addColorStop(0.68, hexRgba(C.accent, 0.2));
  pGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pGlow;
  ctx.beginPath();
  ctx.arc(cx, portalY, minD * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Perspective glowing steps climbing upward with animated golden wave
  const totalSteps = 10;
  for (let i = 0; i < totalSteps; i++) {
    const t = i / (totalSteps - 1);
    const stepY = cy + minD * 0.30 - t * minD * 0.44;
    const stepW = minD * (0.48 - t * 0.31);
    const stepH = minD * (0.026 - t * 0.011);
    const wave = Math.max(0, 1 - Math.abs(t - ((p * 1.15) % 1.15)) * 4.2);
    const sg = ctx.createLinearGradient(cx - stepW / 2, stepY, cx + stepW / 2, stepY);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(0.2, hexRgba(C.accent, 0.38 + wave * 0.42));
    sg.addColorStop(0.5, wave > 0.3 ? '#FEF3C7' : hexRgba(C.metal, 0.82));
    sg.addColorStop(0.8, hexRgba(C.accent, 0.38 + wave * 0.42));
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(cx - stepW / 2, stepY, stepW, stepH);
    ctx.fillStyle = hexRgba('#FFFFFF', 0.24 + wave * 0.55);
    ctx.fillRect(cx - stepW * 0.42, stepY, stepW * 0.84, Math.max(1.5, stepH * 0.22));
  }

  // Rising golden light orb ascending the staircase
  const orbT = Math.min(1, p * 1.08);
  const orbY = cy + minD * 0.26 - orbT * minD * 0.44;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const oGrad = ctx.createRadialGradient(cx, orbY, 0, cx, orbY, minD * 0.075);
  oGrad.addColorStop(0, '#FFFFFF');
  oGrad.addColorStop(0.35, hexRgba(C.metal, 0.88));
  oGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = oGrad;
  ctx.beginPath();
  ctx.arc(cx, orbY, minD * 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();`;

    case 'sacred_gemstone_aura':
      return `
  // Faceted Glowing Sacred Gemstone with Refractive Light Rays & Orbiting Planetary Aura
  const gR = minD * 0.21;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const auraG = ctx.createRadialGradient(cx, cy, gR * 0.15, cx, cy, gR * 2.15);
  auraG.addColorStop(0, '#FFFBEB');
  auraG.addColorStop(0.26, hexRgba(C.metal, 0.56));
  auraG.addColorStop(0.62, hexRgba(C.accent, 0.26));
  auraG.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = auraG;
  ctx.beginPath();
  ctx.arc(cx, cy, gR * 2.15, 0, Math.PI * 2);
  ctx.fill();

  // Refractive crystalline light rays radiating outward from gem facets
  const rayCount = 12;
  for (let i = 0; i < rayCount; i++) {
    const ang = (i / rayCount) * Math.PI * 2 + p * 0.42;
    const rayLen = gR * (1.55 + 0.55 * Math.sin(p * Math.PI * 3 + i * 1.3));
    const rg = ctx.createLinearGradient(
      cx + Math.cos(ang) * gR * 0.35,
      cy + Math.sin(ang) * gR * 0.35,
      cx + Math.cos(ang) * rayLen,
      cy + Math.sin(ang) * rayLen,
    );
    rg.addColorStop(0, i % 2 === 0 ? hexRgba('#FFFBEB', 0.72) : hexRgba(C.accent, 0.62));
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = rg;
    ctx.lineWidth = minD * (i % 2 === 0 ? 0.012 : 0.006);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * gR * 0.35, cy + Math.sin(ang) * gR * 0.35);
    ctx.lineTo(cx + Math.cos(ang) * rayLen, cy + Math.sin(ang) * rayLen);
    ctx.stroke();
  }
  ctx.restore();

  // Orbiting Planetary Aura Ring & Mini Navagraha Nodes
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.24);
  ctx.strokeStyle = hexRgba(C.metal, 0.55);
  ctx.lineWidth = minD * 0.003;
  ctx.beginPath();
  ctx.ellipse(0, 0, gR * 1.62, gR * 0.54, 0, 0, Math.PI * 2);
  ctx.stroke();
  for (let k = 0; k < 5; k++) {
    const oa = (k / 5) * Math.PI * 2 + p * Math.PI * 1.4;
    const ox = Math.cos(oa) * gR * 1.62;
    const oy = Math.sin(oa) * gR * 0.54;
    ctx.fillStyle = k % 2 === 0 ? '#FEF3C7' : C.accent;
    ctx.shadowColor = hexRgba(C.metal, 0.85);
    ctx.shadowBlur = minD * 0.02;
    ctx.beginPath();
    ctx.arc(ox, oy, minD * 0.011, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.restore();

  // Sculpted Octagonal Faceted Gemstone Crown & Pavilion
  ctx.save();
  ctx.translate(cx, cy + Math.sin(p * Math.PI * 2) * minD * 0.014);
  ctx.rotate(Math.sin(p * Math.PI * 2) * 0.06);
  const gemFill = ctx.createLinearGradient(-gR, -gR, gR, gR);
  gemFill.addColorStop(0, '#FFFBEB');
  gemFill.addColorStop(0.28, hexRgba(C.accent, 0.92));
  gemFill.addColorStop(0.68, hexRgba(C.metal, 0.78));
  gemFill.addColorStop(1, '#1E1B4B');
  ctx.fillStyle = gemFill;
  ctx.strokeStyle = '#FEF3C7';
  ctx.lineWidth = minD * 0.0042;
  ctx.shadowColor = hexRgba(C.accent, 0.78);
  ctx.shadowBlur = minD * 0.036;
  const pts = [
    [0, -gR * 1.15],
    [gR * 0.78, -gR * 0.42],
    [gR * 0.78, gR * 0.42],
    [0, gR * 1.15],
    [-gR * 0.78, gR * 0.42],
    [-gR * 0.78, -gR * 0.42],
  ];
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner crown table & facet lines for jewel-like refraction
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.72)';
  ctx.lineWidth = minD * 0.0024;
  const inner = pts.map((pt) => [pt[0] * 0.52, pt[1] * 0.52]);
  ctx.beginPath();
  ctx.moveTo(inner[0][0], inner[0][1]);
  for (let i = 1; i < inner.length; i++) ctx.lineTo(inner[i][0], inner[i][1]);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < pts.length; i++) {
    ctx.beginPath();
    ctx.moveTo(pts[i][0], pts[i][1]);
    ctx.lineTo(inner[i][0], inner[i][1]);
    ctx.stroke();
  }
  // Animated specular glint sweeping across crown facet
  const glintY = -gR * 0.48 + ((p * 1.5) % 1) * gR * 0.96;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(gR * 0.14, glintY, minD * 0.015, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();`;

    case 'sacred_kalash_prosperity':
    default:
      return `
  // Metallic Copper-Gold Sacred Kalash with Rim-Lit Mango Leaves & Rising Golden Aura
  const ky = cy + minD * 0.08;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const kHalo = ctx.createRadialGradient(cx, ky - minD * 0.08, 0, cx, ky - minD * 0.05, minD * 0.36);
  kHalo.addColorStop(0, hexRgba(C.metal, 0.58));
  kHalo.addColorStop(0.5, hexRgba(C.accent, 0.22));
  kHalo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = kHalo;
  ctx.beginPath();
  ctx.arc(cx, ky - minD * 0.05, minD * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Mango leaves fan
  for (let i = -2; i <= 2; i++) {
    ctx.save();
    ctx.translate(cx, ky - minD * 0.12);
    ctx.rotate(i * 0.34 + Math.sin(p * Math.PI * 2 + i) * 0.04);
    ctx.fillStyle = '#123524';
    ctx.strokeStyle = hexRgba(C.metal, 0.6);
    ctx.lineWidth = minD * 0.0025;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(minD * 0.036, -minD * 0.075, 0, -minD * 0.14);
    ctx.quadraticCurveTo(-minD * 0.036, -minD * 0.075, 0, 0);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Ornate Copper-Gold Kalash Vessel
  const kv = ctx.createRadialGradient(cx - minD * 0.05, ky - minD * 0.02, minD * 0.01, cx, ky + minD * 0.03, minD * 0.19);
  kv.addColorStop(0, '#FEF3C7');
  kv.addColorStop(0.35, '#F59E0B');
  kv.addColorStop(0.75, '#9A3412');
  kv.addColorStop(1, '#2D0F06');
  ctx.fillStyle = kv;
  ctx.shadowColor = hexRgba(C.accent, 0.55);
  ctx.shadowBlur = minD * 0.035;
  ctx.beginPath();
  ctx.ellipse(cx, ky + minD * 0.04, minD * 0.145, minD * 0.135, 0, 0, Math.PI * 2);
  ctx.fill();
  // Neck & Rim
  ctx.beginPath();
  ctx.moveTo(cx - minD * 0.075, ky - minD * 0.075);
  ctx.lineTo(cx - minD * 0.105, ky - minD * 0.135);
  ctx.lineTo(cx + minD * 0.105, ky - minD * 0.135);
  ctx.lineTo(cx + minD * 0.075, ky - minD * 0.075);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;`;
  }
}

/**
 * Compiles & safely executes `renderCustomShot(ctx, progress, width, height)` inside a try/catch sandbox.
 */
export function executeCustomShotCodeSafe(params: {
  code: string;
  ctx: CanvasRenderingContext2D;
  progress: number;
  width: number;
  height: number;
  time?: number;
  audioLevel?: number;
  palette?: CustomShotRuntimePalette;
}): boolean {
  const { code, ctx, progress, width, height, time, audioLevel, palette } = params;
  if (!code || typeof code !== 'string') return false;

  const key = hashCodeString(code);
  let compiled = compiledShotCache.get(key);

  if (compiled === undefined) {
    // Strip single-line & block comments before static security validation so benign comments never false-positive
    const codeNoComments = code
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\/\/[^\n]*/g, ' ');
    for (const pat of FORBIDDEN_CUSTOM_SHOT_PATTERNS) {
      if (pat.test(codeNoComments)) {
        compiledShotCache.set(key, null);
        return false;
      }
    }
    try {
      const wrapped = `
        "use strict";
        ${code}
        if (typeof renderCustomShot === 'function') {
          renderCustomShot(ctx, progress, width, height, time, audioLevel, palette);
        }
      `;
      // NOTE: never include 'eval' or 'arguments' as parameter names in strict mode (throws SyntaxError!)
      const factory = new Function(
        'ctx',
        'progress',
        'width',
        'height',
        'time',
        'audioLevel',
        'palette',
        'window',
        'document',
        'globalThis',
        'fetch',
        'localStorage',
        wrapped,
      ) as (
        ctx: CanvasRenderingContext2D,
        progress: number,
        width: number,
        height: number,
        time: number,
        audioLevel: number,
        palette: CustomShotRuntimePalette | undefined,
        ...shadowed: undefined[]
      ) => void;

      compiled = (c, p, w, h, t, al, pal) => {
        factory(
          c,
          p,
          w,
          h,
          typeof t === 'number' && Number.isFinite(t) ? t : p * 6,
          typeof al === 'number' && Number.isFinite(al) ? al : 0.42,
          pal,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
        );
      };
      compiledShotCache.set(key, compiled);
    } catch {
      compiledShotCache.set(key, null);
      return false;
    }
  }

  if (!compiled) return false;

  ctx.save();
  try {
    compiled(ctx, progress, width, height, time, audioLevel, palette);
    return true;
  } catch {
    return false;
  } finally {
    ctx.restore();
  }
}

/**
 * Generates or re-themes per-shot custom 60fps Canvas animations across an entire storyboard
 * WITHOUT touching existing voiceover audio or captions!
 * Strictly enforces shot-by-shot visual diversity (never repeats the same archetype in consecutive shots).
 */
export function applyCinemaStyleToStoryboard(params: {
  storyboard: NormalizedStoryboardDoc;
  globalStyleId: string;
  topicHint?: string;
  preserveShotOverrides?: boolean;
}): NormalizedStoryboardDoc {
  const { storyboard, globalStyleId, topicHint = '', preserveShotOverrides = true } = params;
  const resolvedGlobalStyle = resolveEffectiveCinemaStyle(
    globalStyleId,
    `${topicHint} ${storyboard.title} ${storyboard.narration}`,
    storyboard.preset,
  );
  const usedCounts = new Map<CinemaShotArchetypeId, number>();
  let prevArchetype: CinemaShotArchetypeId | undefined;

  const styledScenes: StoryboardSceneItem[] = storyboard.scenes.map((scene, idx) => {
    const overrideStyle =
      preserveShotOverrides && scene.customAnim?.styleOverrideId
        ? getCinemaStyleById(scene.customAnim.styleOverrideId)
        : null;
    const effectiveStyle = overrideStyle && !overrideStyle.isAutoMatch
      ? overrideStyle
      : resolvedGlobalStyle;

    const primaryNarrationText = `${scene.narration || ''} ${scene.title || ''} ${scene.caption || ''} ${scene.kicker || ''}`;
    const archetype = selectCinemaArchetypeForShot({
      text: primaryNarrationText,
      secondaryVisualHint: scene.visual || '',
      sceneIndex: idx,
      style: effectiveStyle,
      usedCounts,
      excludeArchetype: prevArchetype,
      customDirective: scene.customAnim?.customDirective,
    });
    prevArchetype = archetype;
    usedCounts.set(archetype, (usedCounts.get(archetype) || 0) + 1);

    const hasExplicit2dTemplateHero = Boolean(
      scene.customAnim?.blueprintShot ||
        scene.customAnim?.characterRig ||
        scene.customAnim?.layoutMode === 'split_compare' ||
        scene.customAnim?.layoutMode === 'bullet_list_123' ||
        scene.layoutMode === 'split_compare' ||
        scene.layoutMode === 'bullet_list_123',
    );
    if (hasExplicit2dTemplateHero) {
      const bpShot = scene.customAnim?.blueprintShot;
      const bpBg = bpShot?.background;
      const hasCustomBlueprintBackdrop = Boolean(
        bpShot &&
          (bpBg === 'blank_canvas' ||
            bpShot.backgroundAssetRef ||
            bpShot.canvasBaseColor ||
            bpShot.canvasGradient ||
            bpShot.skyTop ||
            (bpShot.backgroundShapes && bpShot.backgroundShapes.length > 0) ||
            (bpShot.layers && bpShot.layers.length > 0)),
      );
      const usesGlobalStyleBg =
        !hasCustomBlueprintBackdrop && (!bpBg || bpBg === 'minimal_studio' || bpBg === 'abstract_glow');
      const explicitBpAccent =
        preserveShotOverrides && bpShot?.accentColor && bpShot.accentColor.trim()
          ? bpShot.accentColor.trim()
          : undefined;
      return {
        ...scene,
        customAnim: {
          ...(scene.customAnim || {}),
          ...(usesGlobalStyleBg
            ? {
                bgTop: effectiveStyle.primaryBg,
                bgBottom: effectiveStyle.secondaryBg,
              }
            : {
                bgTop: undefined,
                bgBottom: undefined,
              }),
          accent: explicitBpAccent || effectiveStyle.accentGlow,
          glowColor: effectiveStyle.metallicAccent,
          cinemaStyleId: effectiveStyle.id,
          customShotCode: undefined,
        },
      };
    }

    const seed = scene.customAnim?.customShotSeed || (idx + 1) * 97 + 13;
    const cardData = extractShotVisualCardData(scene, archetype, effectiveStyle);
    const code = buildCustomShotCanvasCode({
      archetype,
      style: effectiveStyle,
      seed,
      activeHouses: scene.houses && scene.houses.length > 0 ? scene.houses : [10],
      cardData,
    });

    return {
      ...scene,
      customAnim: {
        ...(scene.customAnim || {}),
        bgTop: effectiveStyle.primaryBg,
        bgBottom: effectiveStyle.secondaryBg,
        accent: effectiveStyle.accentGlow,
        glowColor: effectiveStyle.metallicAccent,
        cinemaStyleId: effectiveStyle.id,
        customShotCode: code,
        customShotArchetype: archetype,
        customShotLabel: ARCHETYPE_LABELS[archetype],
        customShotSeed: seed,
      },
    };
  });

  return {
    ...storyboard,
    scenes: styledScenes,
  };
}

/**
 * Regenerates a single shot's custom 60fps Canvas animation with a fresh archetype/seed
 * (used by Pro Mode's "↻ Regenerate Shot Visual" button and per-shot style override).
 */
export function regenerateSingleShotCinemaVisual(params: {
  storyboard: NormalizedStoryboardDoc;
  shotIndex: number;
  globalStyleId: string;
  overrideStyleId?: string | null;
  forceNewArchetype?: boolean;
}): NormalizedStoryboardDoc {
  const { storyboard, shotIndex, globalStyleId, overrideStyleId, forceNewArchetype = true } = params;
  if (shotIndex < 0 || shotIndex >= storyboard.scenes.length) return storyboard;

  const targetScene = storyboard.scenes[shotIndex];
  const nextOverrideId =
    overrideStyleId === undefined ? targetScene.customAnim?.styleOverrideId : overrideStyleId || undefined;
  const resolvedStyle =
    (nextOverrideId ? getCinemaStyleById(nextOverrideId) : null) ||
    resolveEffectiveCinemaStyle(
      globalStyleId,
      `${storyboard.title} ${targetScene.narration}`,
      storyboard.preset,
    );

  const usedCounts = new Map<CinemaShotArchetypeId, number>();
  storyboard.scenes.forEach((sc, idx) => {
    if (idx === shotIndex) return;
    const arch = sc.customAnim?.customShotArchetype as CinemaShotArchetypeId | undefined;
    if (arch) usedCounts.set(arch, (usedCounts.get(arch) || 0) + 1);
  });

  const prevArch = targetScene.customAnim?.customShotArchetype as CinemaShotArchetypeId | undefined;
  const nextArch = forceNewArchetype
    ? selectCinemaArchetypeForShot({
        text: `${targetScene.visual || ''} ${targetScene.narration || ''}`,
        sceneIndex: shotIndex + Math.floor(Math.random() * 5) + 1,
        style: resolvedStyle,
        usedCounts,
        excludeArchetype: prevArch,
      })
    : prevArch ||
      selectCinemaArchetypeForShot({
        text: `${targetScene.visual || ''} ${targetScene.narration || ''}`,
        sceneIndex: shotIndex,
        style: resolvedStyle,
        usedCounts,
      });

  const nextSeed = ((targetScene.customAnim?.customShotSeed || 41) + 53 + Math.floor(Math.random() * 197)) % 9999;
  const cardData = extractShotVisualCardData(targetScene, nextArch, resolvedStyle);
  const code = buildCustomShotCanvasCode({
    archetype: nextArch,
    style: resolvedStyle,
    seed: nextSeed,
    activeHouses: targetScene.houses && targetScene.houses.length > 0 ? targetScene.houses : [10],
    cardData,
  });

  const nextScenes = storyboard.scenes.map((sc, idx) =>
    idx === shotIndex
      ? {
          ...sc,
          customAnim: {
            ...(sc.customAnim || {}),
            bgTop: resolvedStyle.primaryBg,
            bgBottom: resolvedStyle.secondaryBg,
            accent: resolvedStyle.accentGlow,
            glowColor: resolvedStyle.metallicAccent,
            cinemaStyleId: resolvedStyle.id,
            styleOverrideId: nextOverrideId,
            customShotCode: code,
            customShotArchetype: nextArch,
            customShotLabel: ARCHETYPE_LABELS[nextArch],
            customShotSeed: nextSeed,
          },
        }
      : sc,
  );

  return {
    ...storyboard,
    scenes: nextScenes,
  };
}

/**
 * Zero-Config Instant 1-Minute Storyboard Builder:
 * Works with ZERO API key so first-time users in Simple Mode can generate & download a complete
 * 55–60s cinema video immediately on any topic (Male, Female, or Dialogue Swara + Madhur!).
 */
export function buildZeroConfigOneMinuteStoryboard(params: {
  topic: string;
  voiceMode: FreeHindiVoiceId;
  styleId: string;
  brand: CreatorBrandProfile;
  respectExplicitPreset?: boolean;
  preferredCharacters?: BlueprintCharacterSpec[];
}): NormalizedStoryboardDoc {
  const {
    topic,
    voiceMode,
    styleId,
    brand,
    respectExplicitPreset = false,
    preferredCharacters,
  } = params;
  const cleanTopic = topic.trim() || 'शनि देव और कर्म का अद्भुत रहस्य';
  const isDialogue = voiceMode === 'hi_dialogue_swara_madhur';
  const lower = cleanTopic.toLowerCase();

  let visualPreset: VisualPresetId = respectExplicitPreset ? brand.visualPreset : 'general_shorts';
  let rawShots: Array<{ speaker: 'male' | 'female'; visual: string; narration: string; duration: number; houses?: number[] }> = [];

  const isVedicTarget = respectExplicitPreset
    ? brand.visualPreset === 'vedic_astrology'
    : /(vedic|astrolog|jyotish|kundli|shani|surya|diya|peepal|karma|graha|शनि|कुंडली|सूर्य|ज्योतिष|उपाय|पीपल|दीया|भाग्य|ग्रह)/i.test(
        lower,
      );
  if (isVedicTarget) {
    if (!respectExplicitPreset) visualPreset = 'vedic_astrology';
    rawShots = [
      {
        speaker: 'female',
        visual: 'Volumetric golden sunrise behind copper kalash offering water',
        narration: `क्या आप जानते हैं ${cleanTopic} से जुड़ा वह प्राचीन रहस्य जो आपकी *किस्मत* बदल सकता है?`,
        duration: 6.5,
      },
      {
        speaker: 'male',
        visual: 'Golden diamond 10th house Vedic kundli glowing in cosmic stardust',
        narration: 'अधिकतर लोग बिना सही नियम समझे प्रयास करते हैं, जबकि कुंडली का दसवां भाव सीधे आपके कर्म से जुड़ता है।',
        duration: 7.5,
        houses: [10],
      },
      {
        speaker: 'female',
        visual: 'Rotating golden cosmic time wheel breaking obstacles',
        narration: 'जब समय और ग्रह परीक्षा लेते हैं, तो घबराने के बजाय सही *अनुशासन* अपनाना सबसे बड़ा उपाय है।',
        duration: 7.0,
      },
      {
        speaker: 'male',
        visual: 'Copper pot pouring water to rising sun Surya Arghya',
        narration: 'पहला नियम — सुबह तांबे के लोटे से उगते सूर्य को जल अर्पित करें और किरणों में ध्यान लगाएं।',
        duration: 7.5,
      },
      {
        speaker: 'female',
        visual: 'Glowing brass mustard-oil diya beneath sacred Peepal tree leaves',
        narration: 'दूसरा नियम — शनिवार शाम पीपल के नीचे सरसों के तेल का दीया जलाकर सकारात्मक संकल्प लें।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: 'Rim-lit meditating sage floating on cosmic starfield with golden chakra aura',
        narration: 'तीसरा नियम — दिन में केवल पाँच मिनट शांत मन से *ध्यान* और आत्मचिंतन ज़रूर करें।',
        duration: 7.0,
      },
      {
        speaker: 'female',
        visual: 'Flowing sacred twilight river with drifting golden lamps',
        narration: 'बहती नदी की तरह निरंतर आगे बढ़ते रहने से जीवन की हर रुकावट अपने आप दूर होने लगती है।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: 'Unfolding metallic golden lotus petals with glowing sacred light beam',
        narration: 'इस ज्ञान को अपने जीवन में उतारें और आज से ही एक नई *शुभ* शुरुआत करें।',
        duration: 6.5,
      },
    ];
  } else if (
    respectExplicitPreset
      ? brand.visualPreset === 'finance_facts'
      : /(finance|money|invest|sip|stock|wealth|paisa|tax|income|पैसा|निवेश|धन|करोड़|शेयर|कमाई|बिज़नेस)/i.test(
          lower,
        )
  ) {
    if (!respectExplicitPreset) visualPreset = 'finance_facts';
    rawShots = [
      {
        speaker: 'female',
        visual: 'Obsidian 3D exponential emerald-gold growth curve',
        narration: `अधिकतर लोग ${cleanTopic} के बारे में एक बहुत बड़ी गलती हर महीने दोहराते हैं।`,
        duration: 6.5,
      },
      {
        speaker: 'male',
        visual: 'Volumetric truth prism refracting light beams',
        narration: 'असली अमीरी ज़्यादा कमाई से नहीं, बल्कि सही *निवेश* और कंपाउंडिंग के अनुशासन से बनती है।',
        duration: 7.5,
      },
      {
        speaker: 'female',
        visual: 'Golden cosmic time wheel representing compounding years',
        narration: 'अगर आप शुरुआत में छोटा कदम भी रोज़ और हर महीने लगातार उठाते हैं, तो समय आपका सबसे बड़ा साथी बनता है।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: '3D holographic knowledge constellation nodes',
        narration: 'पहला नियम — अपनी आमदनी का कम से कम बीस प्रतिशत हिस्सा खर्च से पहले ही *सुरक्षित* निवेश में लगाएं।',
        duration: 7.5,
      },
      {
        speaker: 'female',
        visual: 'Luxury growth curve with pulsing milestone beacons',
        narration: 'दूसरा नियम — शॉर्टकट या भावनाओं में बहकर फैसले लेने के बजाय लॉन्ग-टर्म ग्रोथ पर ध्यान दें।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: 'Volumetric mountain breakthrough summit sunrise',
        narration: 'तीसरा नियम — हर साल अपनी स्किल और इनकम दोनों को थोड़ा-थोड़ा बढ़ाते चलें।',
        duration: 7.0,
      },
      {
        speaker: 'female',
        visual: 'Flowing twilight river representing steady cashflow',
        narration: 'धैर्य और लगातार अनुशासन आपको आर्थिक आज़ादी के *शिखर* तक पहुँचा सकता है।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: 'Temple sanctum golden rays representing enduring wealth',
        narration: 'आज ही अपना पहला स्मार्ट कदम उठाएं और इस टिप को सेव करके रखें।',
        duration: 6.0,
      },
    ];
  } else if (
    respectExplicitPreset
      ? brand.visualPreset === 'motivation' || brand.visualPreset === 'storytelling'
      : /(motivat|success|discipline|goal|habit|mindset|story|सफलता|मोटिवेशन|हिम्मत|लक्ष्य|आदत|कहानी)/i.test(
          lower,
        )
  ) {
    if (!respectExplicitPreset) visualPreset = 'motivation';
    rawShots = [
      {
        speaker: 'male',
        visual: 'Volumetric golden sunrise behind heroic mountain summit',
        narration: `जब हर रास्ता बंद लगे, तब ${cleanTopic} की यह सच्चाई आपको फिर से *खड़ा* कर देगी।`,
        duration: 6.5,
      },
      {
        speaker: 'female',
        visual: 'Cosmic golden time wheel turning through resistance',
        narration: 'ज़िंदगी में बड़ी कामयाबी कभी एक दिन में नहीं मिलती, वह हर सुबह के छोटे फैसलों से बनती है।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: 'Volumetric truth prism shattering doubt',
        narration: 'डर और बहाने सिर्फ़ एक भ्रम हैं — जैसे ही आप पहला कदम बढ़ाते हैं, रास्ता खुद साफ होने लगता है।',
        duration: 7.5,
      },
      {
        speaker: 'female',
        visual: 'Rim-lit meditating silhouette glowing with focus',
        narration: 'शोर से दूर रहकर अपने लक्ष्य पर चुपचाप *मेहनत* करने वाले लोग ही इतिहास रचते हैं।',
        duration: 7.0,
      },
      {
        speaker: 'male',
        visual: 'Flowing twilight river carving through mountain valleys',
        narration: 'नदी भी चट्टान को एक झटके में नहीं, बल्कि अपने लगातार प्रवाह से काटती है।',
        duration: 7.5,
      },
      {
        speaker: 'female',
        visual: '3D ascending golden curve showing daily 1 percent growth',
        narration: 'रोज़ खुद को कल से सिर्फ़ एक प्रतिशत बेहतर बनाएं और साल भर में चमत्कार देखें।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: 'Unfolding golden lotus rising into light',
        narration: 'आपकी असली ताकत आपके *धैर्य* और निरंतरता में छिपी है।',
        duration: 7.0,
      },
      {
        speaker: 'female',
        visual: 'Volumetric summit sunrise with soaring golden rays',
        narration: 'आज से रुकना नहीं है — अपना लक्ष्य चुनें और शुरुआत अभी करें।',
        duration: 6.5,
      },
    ];
  } else {
    if (!respectExplicitPreset) visualPreset = 'educational';
    rawShots = [
      {
        speaker: 'female',
        visual: '3D holographic knowledge constellation glowing in obsidian space',
        narration: `क्या आपने कभी सोचा है कि ${cleanTopic} के पीछे का असली *विज्ञान* और रहस्य क्या है?`,
        duration: 6.5,
      },
      {
        speaker: 'male',
        visual: 'Volumetric crystal prism refracting truth beams',
        narration: 'ज़्यादातर लोग इसके बारे में सुनी-सुनाई बातों पर भरोसा कर लेते हैं, लेकिन सच्चाई कहीं ज़्यादा रोचक है।',
        duration: 7.5,
      },
      {
        speaker: 'female',
        visual: 'Rotating celestial time wheel showing patterns',
        narration: 'पहला दिलचस्प तथ्य — हमारा दिमाग पैटर्न और विज़ुअल संकेतों को शब्दों से कई गुना तेज़ी से समझता है।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: 'Obsidian 3D ascending data curve with luminous beacons',
        narration: 'दूसरा बड़ा तथ्य — छोटे-छोटे सुधार लगातार करने से परिणाम *कई गुना* तेज़ी से बढ़ते हैं।',
        duration: 7.5,
      },
      {
        speaker: 'female',
        visual: 'Flowing twilight river representing dynamic equilibrium',
        narration: 'प्रकृति से लेकर आधुनिक तकनीक तक, हर सफल सिस्टम संतुलन और लय पर ही काम करता है।',
        duration: 7.5,
      },
      {
        speaker: 'male',
        visual: 'Volumetric mountain summit breaking through mist',
        narration: 'जब आप किसी विषय की जड़ को समझ लेते हैं, तो कठिन से कठिन समस्या भी आसान लगने लगती है।',
        duration: 7.5,
      },
      {
        speaker: 'female',
        visual: 'Rim-lit focused silhouette surrounded by golden light rings',
        narration: 'जिज्ञासा और सही सवाल पूछने की आदत ही इंसान को *असाधारण* बनाती है।',
        duration: 7.0,
      },
      {
        speaker: 'male',
        visual: 'Golden lotus light beam ascending',
        narration: 'ऐसे ही रोचक और सटीक ज्ञान के लिए इस वीडियो को सेव और शेयर ज़रूर करें।',
        duration: 6.0,
      },
    ];
  }

  const singleSpeaker: 'male' | 'female' =
    voiceMode === 'hi_swara_natural' ? 'female' : 'male';

  const deriveShortShotPhrase = (narrationText: string, topicFallback: string): string => {
    const cleaned = narrationText
      .replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=[\s).,!?]|$)/g, '$1$2')
      .replace(/[*`~]/g, '')
      .replace(/[।?!.,:;—–\-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const words = cleaned.split(' ').filter((w) => w.length > 1);
    if (words.length >= 2) {
      return words.slice(0, Math.min(3, words.length)).join(' ').slice(0, 26);
    }
    return topicFallback.slice(0, 26) || 'विशेष संदेश';
  };

  const scenesJson = rawShots.map((s, idx) => {
    const spk = isDialogue ? s.speaker : singleSpeaker;
    const cleanNarration = s.narration.replace(/\*/g, '');
    const prosodyLine = isDialogue ? `[${spk}] ${s.narration}` : s.narration;
    const meaningfulTitle = deriveShortShotPhrase(cleanNarration, cleanTopic);
    return {
      scene_type: 'concept',
      camera_move: idx % 2 === 0 ? 'slow_zoom_in' : 'pan_right',
      duration_sec: s.duration,
      kicker: meaningfulTitle,
      caption: cleanNarration,
      narration: cleanNarration,
      elevenlabs_script: prosodyLine,
      houses: s.houses || [],
      accent_keyword: 'gold',
      title: meaningfulTitle,
      visual: s.visual,
      speaker: spk,
    };
  });

  const rawDoc = {
    title: cleanTopic,
    caption: cleanTopic,
    visual: rawShots[0].visual,
    language: brand.language || 'hindi',
    preset: visualPreset,
    tone: brand.tone || 'storytelling',
    narration: scenesJson.map((s) => s.narration).join(' '),
    elevenlabs_script: scenesJson.map((s) => s.elevenlabs_script).join(' [pause] '),
    scenes: scenesJson,
  };

  const repaired = validateAndRepairStoryboardJson(JSON.stringify(rawDoc), {
    ...brand,
    visualPreset,
  });

  const styledDoc = applyCinemaStyleToStoryboard({
    storyboard: repaired.normalized,
    globalStyleId: styleId,
    topicHint: cleanTopic,
    preserveShotOverrides: false,
  });

  // Upgrade default category scenes directly to rich Master Blueprint 2D characters, backgrounds & props
  // instead of repeating basic wireframe mountain/prism/compass/stairs templates.
  const effectiveStyle = resolveEffectiveCinemaStyle(styleId, cleanTopic, visualPreset);
  return enrichStoryboardWithMasterBlueprint({
    storyboard: styledDoc,
    visualPreset,
    style: effectiveStyle,
    topicHint: cleanTopic,
    preferredCharacters: preferredCharacters || effectiveStyle.lockedCharacters,
  });
}

/**
 * Returns true when the user pasted an actual multi-sentence script (rather than a short topic title)
 * so Simple Mode keeps their text verbatim instead of replacing it with a generic template.
 */
export function looksLikeMultiSentenceVerbatimScript(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (/\[\s*(?:female|male)\s*\]/i.test(trimmed)) return true;

  const nonEmptyLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (nonEmptyLines.length >= 2) return true;

  const sentences = trimmed
    .split(/(?<=[।?!.])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
  if (sentences.length >= 2) return true;

  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length >= 22;
}

/**
 * Proportionally distributes an exact uploaded audio file duration across storyboard shots
 * by spoken word + character weight so captions and 60fps scene transitions stay locked to the audio.
 */
export function distributeShotDurationsToAudioSec(
  scenes: Array<{
    narration?: string;
    caption?: string;
    duration_sec?: number;
    durationSec?: number;
    customAnim?: {
      blueprintShot?: {
        dialogueTurns?: Array<{ text?: string }>;
      };
    };
  }>,
  totalAudioDurationSec: number,
): number[] {
  if (!scenes.length || !Number.isFinite(totalAudioDurationSec) || totalAudioDurationSec <= 0.3) {
    return [];
  }
  const estimateSyllablesForWord = (word: string): number => {
    const cleaned = word.replace(/[^\p{L}\p{N}\u0900-\u097F]+/gu, '');
    if (!cleaned) return 0;
    const isIndic = /[\u0900-\u097F]/.test(cleaned);
    if (isIndic) {
      const consonants = (cleaned.match(/[\u0915-\u0939\u0958-\u095F]/g) || []).length;
      const indepVowels = (cleaned.match(/[\u0905-\u0914]/g) || []).length;
      const halants = (cleaned.match(/\u094D/g) || []).length;
      return Math.max(1, consonants + indepVowels - halants * 0.5);
    }
    const vowelClusters = cleaned.toLowerCase().replace(/[^aeiouy]+/g, ' ').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, vowelClusters || Math.ceil(cleaned.length / 3.2));
  };

  const weights = scenes.map((sc) => {
    const turnsText = Array.isArray(sc.customAnim?.blueprintShot?.dialogueTurns)
      ? sc.customAnim!.blueprintShot!.dialogueTurns!
          .map((t) => (typeof t?.text === 'string' ? t.text.trim() : ''))
          .filter(Boolean)
          .join(' ')
      : '';
    const clean = (sc.narration || turnsText || sc.caption || '')
      .replace(/\[\s*(?:female|male|pause|thoughtful)\s*\]/gi, ' ')
      .replace(/<break\b[^>]*\/?>/gi, ' ')
      .replace(/(^|[\s(])_([^_\s][^_\n]*?)_(?=[\s).,!?]|$)/g, '$1$2')
      .replace(/[*`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const words = clean.split(' ').filter((w) => w.length > 0 && /[\p{L}\p{N}]/u.test(w));
    if (words.length === 0) {
      const explicitFallback = Number(sc.duration_sec || sc.durationSec || 1);
      return Math.max(0.5, Number.isFinite(explicitFallback) ? explicitFallback : 1);
    }
    let syllables = 0;
    for (const w of words) {
      syllables += estimateSyllablesForWord(w);
    }
    return Math.max(0.6, words.length * 0.55 + syllables * 0.35);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const scaled = weights.map((w) =>
    Number(Math.max(0.25, (w / totalWeight) * totalAudioDurationSec).toFixed(3)),
  );
  // Ensure final sum matches exact uploaded audio duration without drift
  if (scaled.length > 0) {
    const rawSum = scaled.reduce((a, b) => a + b, 0) || totalAudioDurationSec;
    const normFactor = totalAudioDurationSec / rawSum;
    const normalized = scaled.map((d) => Number(Math.max(0.2, d * normFactor).toFixed(3)));
    const sumExceptLast = normalized.slice(0, -1).reduce((a, b) => a + b, 0);
    normalized[normalized.length - 1] = Number(
      Math.max(0.2, totalAudioDurationSec - sumExceptLast).toFixed(3),
    );
    return normalized;
  }
  return scaled;
}

/**
 * Returns true when a storyboard contains structured 2D/2.5D Master Blueprint shots,
 * custom shot renderers, or an embedded v4 assetLibrary that must NEVER be overwritten by
 * plain-script re-segmentation when syncing to an uploaded `.mp3`/`.wav` file.
 */
export function isStructuredBlueprintStoryboard(
  doc?: NormalizedStoryboardDoc | null,
): boolean {
  if (!doc || !Array.isArray(doc.scenes) || doc.scenes.length === 0) {
    return false;
  }
  if (doc.assetLibrary && Object.keys(doc.assetLibrary).length > 0) {
    return true;
  }
  return doc.scenes.some(
    (sc) => Boolean(sc.customAnim?.blueprintShot) || Boolean(sc.customAnim?.customShotCode),
  );
}

/**
 * Synchronizes a storyboard's shot durations to an uploaded or synthesized audio duration.
 * - For structured Blueprint JSONs (`omniflow-master-blueprint-v4` / `blueprintShot` / `assetLibrary`):
 *   strictly preserves ALL scenes, shot count, `customAnim.blueprintShot`, characters, props,
 *   `dialogueTurns`, `backgroundShapes`, `splitScreen`, and `assetLibrary` while scaling or
 *   silence-snapping `duration_sec`/`durationSec` cleanly to match `audioDurationSec`.
 * - For plain text/auto-generated storyboards: re-segments via `buildAutoSyncedStoryboardFromNarration`
 *   and applies silence-snapped cuts when available.
 */
export function syncStoryboardAudioDurationsPreservingBlueprint(params: {
  storyboard: NormalizedStoryboardDoc;
  audioDurationSec: number;
  brand: CreatorBrandProfile;
  topicHint?: string;
  silenceSnappedDurations?: number[] | null;
  narrationOverride?: string;
}): {
  syncedDoc: NormalizedStoryboardDoc;
  shotDurationsSec: number[];
  preservedBlueprint: boolean;
} {
  const {
    storyboard,
    audioDurationSec,
    brand,
    topicHint,
    silenceSnappedDurations,
    narrationOverride,
  } = params;
  const safeAudioSec = Math.max(0.5, Number(audioDurationSec) || 4);

  if (isStructuredBlueprintStoryboard(storyboard)) {
    const rawScenes = storyboard.scenes || [];
    const hasValidSnapped =
      Array.isArray(silenceSnappedDurations) &&
      silenceSnappedDurations.length === rawScenes.length &&
      silenceSnappedDurations.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0.15);

    const authoredDurations = rawScenes.map((sc) =>
      Number(sc.duration_sec ?? sc.durationSec ?? sc.customAnim?.blueprintShot?.durationSec ?? 0),
    );
    const hasAllExplicitDurations =
      authoredDurations.length > 0 &&
      authoredDurations.every((d) => Number.isFinite(d) && d > 0.15);
    const authoredTotal = hasAllExplicitDurations
      ? authoredDurations.reduce((acc, d) => acc + d, 0)
      : 0;

    let distributed: number[];
    if (hasValidSnapped) {
      distributed = silenceSnappedDurations!.map((d) => Number(Math.max(0.25, d).toFixed(2)));
    } else if (hasAllExplicitDurations && authoredTotal > 0.2) {
      const ratio = safeAudioSec / authoredTotal;
      const scaled = authoredDurations.map((d) => Number(Math.max(0.25, d * ratio).toFixed(2)));
      if (scaled.length > 1) {
        const sumExceptLast = scaled.slice(0, -1).reduce((a, b) => a + b, 0);
        scaled[scaled.length - 1] = Number(Math.max(0.25, safeAudioSec - sumExceptLast).toFixed(2));
      } else if (scaled.length === 1) {
        scaled[0] = Number(Math.max(0.5, safeAudioSec).toFixed(2));
      }
      distributed = scaled;
    } else {
      distributed = distributeShotDurationsToAudioSec(rawScenes, safeAudioSec).map((d) =>
        Number(Math.max(0.25, d).toFixed(2)),
      );
    }
    const syncedScenes = rawScenes.map((sc, idx) => {
      const prevDur = Math.max(0.25, Number(sc.duration_sec || sc.durationSec || sc.customAnim?.blueprintShot?.durationSec || 4));
      const nextDur = distributed[idx] ?? prevDur;
      const ratio = nextDur / prevDur;
      const existingBlueprintShot = sc.customAnim?.blueprintShot;
      const nextBlueprintShot = existingBlueprintShot
        ? {
            ...existingBlueprintShot,
            durationSec: nextDur,
            dialogueTurns: Array.isArray(existingBlueprintShot.dialogueTurns)
              ? existingBlueprintShot.dialogueTurns.map((t) => {
                  const tt = t as typeof t & { startSec?: number; endSec?: number; durationSec?: number };
                  return {
                    ...tt,
                    ...(typeof tt.startSec === 'number' && Number.isFinite(tt.startSec)
                      ? { startSec: Number((tt.startSec * ratio).toFixed(3)) }
                      : {}),
                    ...(typeof tt.endSec === 'number' && Number.isFinite(tt.endSec)
                      ? { endSec: Number((tt.endSec * ratio).toFixed(3)) }
                      : {}),
                    ...(typeof tt.durationSec === 'number' && Number.isFinite(tt.durationSec)
                      ? { durationSec: Number(Math.max(0.1, tt.durationSec * ratio).toFixed(3)) }
                      : {}),
                  };
                })
              : existingBlueprintShot.dialogueTurns,
          }
        : undefined;
      return {
        ...sc,
        duration_sec: nextDur,
        durationSec: nextDur,
        ...(sc.customAnim && nextBlueprintShot
          ? {
              customAnim: {
                ...sc.customAnim,
                blueprintShot: nextBlueprintShot,
              },
            }
          : {}),
      };
    });
    return {
      syncedDoc: {
        ...storyboard,
        scenes: syncedScenes,
      },
      shotDurationsSec: distributed,
      preservedBlueprint: true,
    };
  }

  const cleanNarration = (narrationOverride ?? storyboard.narration ?? '')
    .replace(/<break\b[^>]*\/?>/gi, ' ')
    .trim();
  let nextDoc = buildAutoSyncedStoryboardFromNarration({
    narration: cleanNarration,
    audioDurationSec: safeAudioSec,
    brand,
    topicHint: topicHint || storyboard.title,
    existingDoc: storyboard,
  });

  const hasValidSnapped =
    Array.isArray(silenceSnappedDurations) &&
    silenceSnappedDurations.length === nextDoc.scenes.length &&
    silenceSnappedDurations.every((d) => typeof d === 'number' && Number.isFinite(d) && d > 0.15);
  if (hasValidSnapped) {
    const snapped = silenceSnappedDurations!.map((d) => Number(Math.max(0.25, d).toFixed(2)));
    nextDoc = {
      ...nextDoc,
      scenes: nextDoc.scenes.map((sc, idx) => {
        const dur = snapped[idx] ?? sc.duration_sec;
        return { ...sc, duration_sec: dur, durationSec: dur };
      }),
    };
    return {
      syncedDoc: nextDoc,
      shotDurationsSec: snapped,
      preservedBlueprint: false,
    };
  }

  const finalDurations = nextDoc.scenes.map((sc) =>
    Number(Math.max(0.25, Number(sc.duration_sec || sc.durationSec || 4)).toFixed(2)),
  );
  return {
    syncedDoc: nextDoc,
    shotDurationsSec: finalDurations,
    preservedBlueprint: false,
  };
}

/**
 * Splits a user's exact pasted Hindi/Hinglish/English script VERBATIM into storyboard shots,
 * never rewriting or replacing any words with generic templates, matches every shot's 4-layer
 * 60fps animation to the Hindi keywords in that shot, and proportionally syncs durations to
 * an uploaded `.mp3`/`.wav` file when provided.
 */
export function buildVerbatimScriptStoryboard(params: {
  scriptText: string;
  targetAudioDurationSec?: number;
  voiceMode: FreeHindiVoiceId;
  styleId: string;
  brand: CreatorBrandProfile;
  respectExplicitPreset?: boolean;
  preferredCharacters?: BlueprintCharacterSpec[];
}): NormalizedStoryboardDoc {
  const {
    scriptText,
    targetAudioDurationSec,
    voiceMode,
    styleId,
    brand,
    respectExplicitPreset = false,
    preferredCharacters,
  } = params;
  const rawInput = scriptText.trim();
  const isDialogue =
    voiceMode === 'hi_dialogue_swara_madhur' || /\[\s*(?:female|male)\s*\]/i.test(rawInput);
  const defaultSpeaker: 'male' | 'female' =
    voiceMode === 'hi_swara_natural' ? 'female' : 'male';

  // Honor explicit Visual Theme Preset selection when not in Auto-Match mode
  const lower = rawInput.toLowerCase();
  const visualPreset: VisualPresetId = respectExplicitPreset
    ? brand.visualPreset
    : /(रत्न|हीरा|नीलम|पुखराज|माणिक्य|पन्ना|कुंडली|शनि|सूर्य|ग्रह|उपाय|मंत्र|मंदिर|दीपक|दीया|राशि|भाव|kundli|shani|surya|vedic|astro|ratna|gem)/i.test(
          lower,
        )
      ? 'vedic_astrology'
      : /(पैसा|धन|निवेश|ग्रोथ|करोड़|कमाई|व्यापार|finance|money|wealth|invest|stock|business)/i.test(
            lower,
          )
        ? 'finance_facts'
        : /(कहानी|किस्सा|इतिहास|गाथा|story|narrative|tale|history|legend)/i.test(lower)
          ? 'storytelling'
          : /(सफलता|हिम्मत|लक्ष्य|कामयाबी|मेहनत|motivation|success|discipline|goal)/i.test(lower)
            ? 'motivation'
            : 'educational';

  // Parse verbatim lines/sentences + optional inline Custom Mode directives without altering spoken words
  const rawSegments: Array<{
    text: string;
    speaker: 'male' | 'female';
    prosody: string;
    directive?: CustomShotVisualDirective;
  }> = [];
  let currentSpeaker: 'male' | 'female' = defaultSpeaker;

  const pushClause = (clause: string) => {
    const trimmed = clause.trim();
    if (!trimmed) return;
    const spkMatch = trimmed.match(/^\[\s*(female|male)\s*\]\s*/i);
    if (spkMatch) {
      currentSpeaker = spkMatch[1].toLowerCase() === 'female' ? 'female' : 'male';
    }
    const withoutSpeaker = trimmed
      .replace(/^\[\s*(?:female|male)\s*\]\s*/i, '')
      .replace(/^(?:female|male|swara|madhur)\s*:\s*/i, '')
      .replace(/<break\b[^>]*\/?>/gi, ' ');
    const parsedDir = parseInlineScriptDirectives(withoutSpeaker);
    const cleanText = parsedDir.cleanText;
    const shotDirective = parsedDir.directive;
    if (!cleanText) return;

    const words = cleanText.split(/\s+/).filter(Boolean);
    if (words.length > 26) {
      const subParts = cleanText
        .split(/(?<=[,;—–])\s+/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (subParts.length > 1) {
        let buf = '';
        let firstPart = true;
        for (const sub of subParts) {
          const next = buf ? `${buf} ${sub}` : sub;
          if (buf && next.split(/\s+/).length > 20) {
            rawSegments.push({
              text: buf,
              speaker: currentSpeaker,
              prosody: isDialogue ? `[${currentSpeaker}] ${buf}` : buf,
              directive: firstPart ? shotDirective : undefined,
            });
            firstPart = false;
            buf = sub;
          } else {
            buf = next;
          }
        }
        if (buf) {
          rawSegments.push({
            text: buf,
            speaker: currentSpeaker,
            prosody: isDialogue ? `[${currentSpeaker}] ${buf}` : buf,
            directive: firstPart ? shotDirective : undefined,
          });
        }
        return;
      }
      const mid = Math.ceil(words.length / 2);
      const firstHalf = words.slice(0, mid).join(' ');
      const secondHalf = words.slice(mid).join(' ');
      rawSegments.push({
        text: firstHalf,
        speaker: currentSpeaker,
        prosody: isDialogue ? `[${currentSpeaker}] ${firstHalf}` : firstHalf,
        directive: shotDirective,
      });
      rawSegments.push({
        text: secondHalf,
        speaker: currentSpeaker,
        prosody: isDialogue ? `[${currentSpeaker}] ${secondHalf}` : secondHalf,
      });
      return;
    }

    rawSegments.push({
      text: cleanText,
      speaker: currentSpeaker,
      prosody: isDialogue ? `[${currentSpeaker}] ${cleanText}` : cleanText,
      directive: shotDirective,
    });
  };

  const lines = rawInput
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const sentences = line
      .split(/(?<=[।?!.])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of sentences) {
      pushClause(s);
    }
  }

  const mergedShots: Array<{
    text: string;
    speaker: 'male' | 'female';
    prosody: string;
    directive?: CustomShotVisualDirective;
  }> = [];
  for (const seg of rawSegments) {
    const prev = mergedShots[mergedShots.length - 1];
    const segWords = seg.text.split(/\s+/).filter(Boolean).length;
    const prevWords = prev ? prev.text.split(/\s+/).filter(Boolean).length : 0;
    if (
      prev &&
      !seg.directive &&
      prev.speaker === seg.speaker &&
      (segWords < 5 || prevWords < 5) &&
      prevWords + segWords <= 22
    ) {
      prev.text = `${prev.text} ${seg.text}`;
      prev.prosody = isDialogue ? `[${prev.speaker}] ${prev.text}` : prev.text;
    } else {
      mergedShots.push({ ...seg });
    }
  }

  if (mergedShots.length === 0) {
    mergedShots.push({
      text: rawInput || 'सटीक ज्ञान और मार्गदर्शन।',
      speaker: defaultSpeaker,
      prosody: rawInput || 'सटीक ज्ञान और मार्गदर्शन।',
    });
  }

  const exactDurations =
    targetAudioDurationSec && targetAudioDurationSec > 0.3
      ? distributeShotDurationsToAudioSec(
          mergedShots.map((m) => ({ narration: m.text })),
          targetAudioDurationSec,
        )
      : mergedShots.map((m) => {
          const wc = Math.max(2, m.text.split(/\s+/).filter(Boolean).length);
          return Number(Math.max(2.6, Math.min(8.5, wc / 2.35)).toFixed(2));
        });

  const deriveVerbatimTitle = (text: string): string => {
    const words = text
      .replace(/[*`~।?!.,:;—–\-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter((w) => w.length > 1);
    return words.slice(0, Math.min(3, words.length)).join(' ').slice(0, 26) || 'विशेष संदेश';
  };

  const docTitle = deriveVerbatimTitle(mergedShots[0].text);

  const scenesJson = mergedShots.map((s, idx) => {
    const titlePhrase = deriveVerbatimTitle(s.text);
    const dur = exactDurations[idx] ?? 5.0;
    return {
      scene_type: 'concept',
      camera_move: idx % 2 === 0 ? 'slow_zoom_in' : 'pan_right',
      duration_sec: dur,
      kicker: s.directive?.badge || titlePhrase,
      caption: s.text,
      narration: s.text,
      elevenlabs_script: s.prosody,
      houses: [],
      accent_keyword: 'gold',
      title: s.directive?.cardTitle || titlePhrase,
      visual: s.text,
      speaker: s.speaker,
      ...(s.directive ? { customAnim: { customDirective: s.directive } } : {}),
    };
  });

  const rawDoc = {
    title: docTitle,
    caption: docTitle,
    visual: mergedShots[0].text,
    language: brand.language || 'hindi_devanagari',
    preset: visualPreset,
    tone: brand.tone || 'storytelling',
    narration: mergedShots.map((s) => s.text).join(' '),
    elevenlabs_script: mergedShots.map((s) => s.prosody).join(' [pause] '),
    scenes: scenesJson,
  };

  const repaired = validateAndRepairStoryboardJson(JSON.stringify(rawDoc), {
    ...brand,
    visualPreset,
  });

  const verbatimPreserved: NormalizedStoryboardDoc = {
    ...repaired.normalized,
    preset: visualPreset,
    narration: mergedShots.map((s) => s.text).join(' '),
    elevenlabs_script: mergedShots.map((s) => s.prosody).join(' [pause] '),
    scenes: repaired.normalized.scenes.map((sc, idx) => {
      const orig = mergedShots[idx];
      const dur = exactDurations[idx] ?? sc.duration_sec;
      if (!orig) return sc;
      const cleanTitle = orig.directive?.cardTitle || deriveVerbatimTitle(orig.text);
      return {
        ...sc,
        narration: orig.text,
        caption: orig.text,
        kicker: orig.directive?.badge || cleanTitle,
        title: cleanTitle,
        elevenlabs_script: orig.prosody,
        duration_sec: dur,
        durationSec: dur,
        speaker: orig.speaker,
        ...(orig.directive
          ? {
              customAnim: {
                ...(sc.customAnim || {}),
                customDirective: orig.directive,
              },
            }
          : {}),
      };
    }),
  };

  const styledVerbatim = applyCinemaStyleToStoryboard({
    storyboard: verbatimPreserved,
    globalStyleId: styleId,
    topicHint: docTitle,
    preserveShotOverrides: false,
  });

  const effectiveStyle = resolveEffectiveCinemaStyle(styleId, docTitle, visualPreset);
  return enrichStoryboardWithMasterBlueprint({
    storyboard: styledVerbatim,
    visualPreset,
    style: effectiveStyle,
    topicHint: docTitle,
    preferredCharacters: preferredCharacters || effectiveStyle.lockedCharacters,
  });
}

