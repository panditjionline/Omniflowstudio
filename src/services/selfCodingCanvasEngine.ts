/**
 * OmniFlow Autonomous Self-Coding 3D/Canvas Scene Engine
 *
 * Allows the active Free AI model to write, validate, sandbox-compile, preview,
 * and permanently save procedural 60fps HTML5 Canvas 2D/3D draw functions:
 *   (ctx, width, height, progress, time, audioLevel, palette) => { ... }
 *
 * Security & Crash-Proof Guarantees:
 * - Static blocklist prevents access to DOM, network, storage, eval, or external image URLs.
 * - Shadowed global parameters isolate execution to pure Canvas + Math math.
 * - Dry-run smoke test on an offscreen 64x64 canvas catches runtime bugs before saving.
 * - Per-frame try/catch + ctx.save()/ctx.restore() ensures malformed code NEVER crashes MP4 Studio
 *   and gracefully falls back to the glowing Kundli/Mandala renderer.
 */

import { VisualPresetId } from '../data/creatorPresets';
import { ApiKeyEntry } from '../types/studio';
import { CinemaVisualStylePreset } from './cinemaStyleStore';
import { getActiveGeminiKeys } from './imageService';
import { NormalizedStoryboardDoc } from './mp4DirectorService';

export const SELF_CODED_ANIMATIONS_STORAGE_KEY = 'omniflow_self_coded_animations_v1';
export const SELF_CODED_ANIMATIONS_CHANGED_EVENT = 'omniflow:self-coded-animations-changed';

export interface SelfCodedPalette {
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
  bgTop: string;
  bgBottom: string;
  isDark: boolean;
}

export interface SelfCodedAnimationPreset {
  id: string;
  name: string;
  prompt: string;
  keywords: string[];
  code: string;
  source: 'manual' | 'auto_coded';
  category?: VisualPresetId;
  providerLabel?: string;
  polishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type CompiledSelfCodedDrawFn = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  time: number,
  audioLevel: number,
  palette: SelfCodedPalette,
) => void;

const FORBIDDEN_CODE_PATTERNS: Array<{ re: RegExp; label: string }> = [
  {
    re: /\b(window|document|globalThis|self|top|parent|frames|location|navigator|history)\b/,
    label: 'DOM/browser globals are not allowed inside procedural canvas code',
  },
  {
    re: /\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|Worker|SharedWorker|ServiceWorker)\b/,
    label: 'Network and worker APIs are not allowed',
  },
  {
    re: /\b(localStorage|sessionStorage|indexedDB|caches|cookie)\b/,
    label: 'Storage APIs are not allowed',
  },
  {
    re: /\b(eval|Function|Proxy|Reflect|process|require|module|exports)\b/,
    label: 'Dynamic code evaluation and host modules are not allowed',
  },
  {
    re: /\b(alert|confirm|prompt|open|close|postMessage|setTimeout|setInterval|requestAnimationFrame)\b/,
    label: 'Timers and browser dialogs are not allowed',
  },
  {
    re: /\b(__proto__|prototype|constructor)\b/,
    label: 'Prototype manipulation is not allowed',
  },
  {
    re: /(?:https?:\/\/|data:|blob:|javascript:|\bnew\s+Image\b|\bdrawImage\b)/i,
    label: 'External URLs and image elements are not allowed — draw procedurally with Canvas paths',
  },
  {
    re: /(?:while\s*\(\s*true\s*\)|for\s*\(\s*;\s*;\s*\))/,
    label: 'Unbounded loops are not allowed',
  },
];

/**
 * Normalizes AI-returned JS code into a clean function body accepting:
 * (ctx, width, height, progress, time, audioLevel, palette)
 */
export function extractProceduralFunctionBody(rawCode: string): string {
  let code = (rawCode || '').trim();
  // Strip markdown fences if present
  const fenced = code.match(/```(?:javascript|js|ts|typescript)?\s*\n([\s\S]*?)```/i);
  if (fenced) {
    code = fenced[1].trim();
  }

  // Strip leading `export default` or `const draw =`
  code = code.replace(/^(?:export\s+default\s+|const\s+\w+\s*=\s*|let\s+\w+\s*=\s*|var\s+\w+\s*=\s*)/, '').trim();
  code = code.replace(/;+\s*$/, '').trim();

  // Unwrap arrow function `(ctx, width, ...) => { ... }`
  const arrowMatch = code.match(
    /^\(\s*[^)]*\)\s*=>\s*\{([\s\S]*)\}$/,
  );
  if (arrowMatch) {
    return arrowMatch[1].trim();
  }

  // Unwrap classic `function draw(ctx, ...) { ... }`
  const fnMatch = code.match(
    /^function(?:\s+\w+)?\s*\(\s*[^)]*\)\s*\{([\s\S]*)\}$/,
  );
  if (fnMatch) {
    return fnMatch[1].trim();
  }

  return code;
}

export function validateProceduralCanvasCode(rawCode: string): {
  ok: boolean;
  body: string;
  error?: string;
} {
  const body = extractProceduralFunctionBody(rawCode);
  if (!body || body.length < 24) {
    return { ok: false, body: '', error: 'Generated canvas code is empty or too short.' };
  }
  if (body.length > 14_000) {
    return { ok: false, body: '', error: 'Generated canvas code exceeds 14KB safety limit.' };
  }

  // Strip single-line and block comments before static safety regex checks so benign comments never false-positive
  const bodyWithoutComments = body
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');

  for (const rule of FORBIDDEN_CODE_PATTERNS) {
    if (rule.re.test(bodyWithoutComments)) {
      return { ok: false, body: '', error: `Blocked by sandbox safety check: ${rule.label}.` };
    }
  }

  return { ok: true, body };
}

const compiledFnCache = new Map<string, CompiledSelfCodedDrawFn | null>();

/**
 * Compiles & dry-run smoke-tests a procedural Canvas function in a shadowed sandbox.
 */
export function compileSelfCodedDrawFn(
  rawCode: string,
  cacheKey?: string,
): { fn: CompiledSelfCodedDrawFn | null; error?: string } {
  const key = cacheKey ? `${cacheKey}::${rawCode.length}::${rawCode.slice(0, 64)}` : '';
  if (key && compiledFnCache.has(key)) {
    const cached = compiledFnCache.get(key) ?? null;
    return { fn: cached };
  }

  const check = validateProceduralCanvasCode(rawCode);
  if (!check.ok) {
    if (key) compiledFnCache.set(key, null);
    return { fn: null, error: check.error };
  }

  try {
    // Shadow sensitive host globals with `undefined` parameters inside strict mode
    // (NOTE: never include 'eval' or 'arguments' as parameter names in strict mode — JS throws SyntaxError!)
    const rawCompiled = new Function(
      'ctx',
      'width',
      'height',
      'progress',
      'time',
      'audioLevel',
      'palette',
      'window',
      'document',
      'globalThis',
      'self',
      'fetch',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'Function',
      `"use strict";\n${check.body}`,
    ) as (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number,
      progress: number,
      time: number,
      audioLevel: number,
      palette: SelfCodedPalette,
      ...shadowed: undefined[]
    ) => void;

    const safeWrapped: CompiledSelfCodedDrawFn = (
      ctx,
      width,
      height,
      progress,
      time,
      audioLevel,
      palette,
    ) => {
      rawCompiled(
        ctx,
        width,
        height,
        progress,
        time,
        audioLevel,
        palette,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
      );
    };

    // Smoke-test on tiny offscreen canvas so syntax/runtime ReferenceErrors fail fast before live use
    if (typeof document !== 'undefined') {
      const testCanvas = document.createElement('canvas');
      testCanvas.width = 96;
      testCanvas.height = 96;
      const testCtx = testCanvas.getContext('2d');
      if (testCtx) {
        testCtx.save();
        try {
          safeWrapped(testCtx, 96, 96, 0.45, 1.25, 0.35, {
            primary: '#FBBF24',
            secondary: '#F59E0B',
            accent: '#38BDF8',
            glow: 'rgba(251, 191, 36, 0.5)',
            bgTop: '#0B1026',
            bgBottom: '#050814',
            isDark: true,
          });
        } finally {
          testCtx.restore();
        }
      }
    }

    if (key) {
      if (compiledFnCache.size > 60) {
        compiledFnCache.clear();
      }
      compiledFnCache.set(key, safeWrapped);
    }
    return { fn: safeWrapped };
  } catch (err) {
    if (key) compiledFnCache.set(key, null);
    return {
      fn: null,
      error: err instanceof Error ? err.message : 'Failed to compile procedural canvas function.',
    };
  }
}

/**
 * Crash-proof per-frame sandbox executor.
 * Returns `true` if rendered cleanly, or `false` if fallback to Kundli/Mandala should run.
 */
export function renderSelfCodedAnimationSafe(params: {
  preset: SelfCodedAnimationPreset | null | undefined;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  progress: number;
  time: number;
  audioLevel: number;
  palette: SelfCodedPalette;
}): boolean {
  const { preset, ctx, width, height, progress, time, audioLevel, palette } = params;
  if (!preset || !preset.code) return false;
  const { fn } = compileSelfCodedDrawFn(preset.code, preset.id);
  if (!fn) return false;

  ctx.save();
  try {
    fn(ctx, width, height, progress, time, audioLevel, palette);
    return true;
  } catch {
    // Never allow malformed AI code to crash MP4 Studio — return false for graceful Mandala fallback
    compiledFnCache.set(`${preset.id}::${preset.code.length}::${preset.code.slice(0, 64)}`, null);
    return false;
  } finally {
    ctx.restore();
  }
}

// ---------- Persistent localStorage CRUD ----------

export function loadSelfCodedAnimations(): SelfCodedAnimationPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SELF_CODED_ANIMATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SelfCodedAnimationPreset =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.name === 'string' &&
              typeof item.code === 'string',
          ),
      )
      .slice(0, 60);
  } catch {
    return [];
  }
}

export function getSelfCodedAnimationById(
  id: string | null | undefined,
  cachedList?: SelfCodedAnimationPreset[],
): SelfCodedAnimationPreset | null {
  if (!id) return null;
  const list = cachedList || loadSelfCodedAnimations();
  return list.find((item) => item.id === id) || null;
}

function writeSelfCodedAnimations(items: SelfCodedAnimationPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SELF_CODED_ANIMATIONS_STORAGE_KEY,
      JSON.stringify(items.slice(0, 60)),
    );
    window.dispatchEvent(new CustomEvent(SELF_CODED_ANIMATIONS_CHANGED_EVENT));
  } catch {
    // ignore quota errors
  }
}

export function saveSelfCodedAnimation(
  preset: SelfCodedAnimationPreset,
): SelfCodedAnimationPreset[] {
  const existing = loadSelfCodedAnimations();
  const next = [preset, ...existing.filter((p) => p.id !== preset.id)].slice(0, 60);
  writeSelfCodedAnimations(next);
  return next;
}

export function deleteSelfCodedAnimation(id: string): SelfCodedAnimationPreset[] {
  const existing = loadSelfCodedAnimations();
  const next = existing.filter((p) => p.id !== id);
  writeSelfCodedAnimations(next);
  return next;
}

export function mergeRestoredSelfCodedAnimations(
  incoming: unknown,
): { restoredCount: number; list: SelfCodedAnimationPreset[] } {
  if (!Array.isArray(incoming)) {
    return { restoredCount: 0, list: loadSelfCodedAnimations() };
  }
  const existing = loadSelfCodedAnimations();
  const map = new Map<string, SelfCodedAnimationPreset>();
  for (const item of existing) map.set(item.id, item);

  let restoredCount = 0;
  for (const raw of incoming) {
    if (
      raw &&
      typeof raw === 'object' &&
      typeof (raw as SelfCodedAnimationPreset).id === 'string' &&
      typeof (raw as SelfCodedAnimationPreset).name === 'string' &&
      typeof (raw as SelfCodedAnimationPreset).code === 'string'
    ) {
      const candidate = raw as SelfCodedAnimationPreset;
      const check = validateProceduralCanvasCode(candidate.code);
      if (!check.ok) continue;
      map.set(candidate.id, {
        id: candidate.id,
        name: candidate.name.slice(0, 64),
        prompt: String(candidate.prompt || candidate.name).slice(0, 300),
        keywords: Array.isArray(candidate.keywords)
          ? candidate.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 14)
          : [],
        code: check.body,
        source: candidate.source === 'auto_coded' ? 'auto_coded' : 'manual',
        category: candidate.category,
        providerLabel: candidate.providerLabel ? String(candidate.providerLabel) : undefined,
        polishedAt: candidate.polishedAt ? String(candidate.polishedAt) : undefined,
        createdAt: candidate.createdAt || new Date().toISOString(),
        updatedAt: candidate.updatedAt || new Date().toISOString(),
      });
      restoredCount += 1;
    }
  }

  const merged = Array.from(map.values())
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, 60);
  writeSelfCodedAnimations(merged);
  return { restoredCount, list: merged };
}

/**
 * Auto-Pilot keyword matcher: finds the highest-scoring saved self-coded animation
 * whose Hindi/English keywords match a shot's kicker/caption/narration/imagePrompt.
 */
export function matchSelfCodedAnimationForText(
  text: string,
  list?: SelfCodedAnimationPreset[],
): SelfCodedAnimationPreset | null {
  const items = list || loadSelfCodedAnimations();
  if (items.length === 0 || !text.trim()) return null;
  const lower = text.toLowerCase();

  let best: SelfCodedAnimationPreset | null = null;
  let bestScore = 0;

  for (const item of items) {
    let score = 0;
    const nameLower = item.name.toLowerCase().trim();
    if (nameLower.length >= 4 && lower.includes(nameLower)) {
      score += 4;
    }
    for (const kw of item.keywords || []) {
      const cleanKw = kw.toLowerCase().trim();
      if (cleanKw.length < 2) continue;
      if (lower.includes(cleanKw)) {
        score += cleanKw.length >= 5 ? 3 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return bestScore >= 2 ? best : null;
}

/**
 * Built-in coverage check: returns a crisp visual concept prompt when a shot mentions
 * a vivid visual object/phenomenon NOT already covered by the built-in 12 Vedic/General styles
 * (e.g., Rotating Sri Yantra, Golden Hourglass, Solar Eclipse, Lotus Blooming, DNA Helix,
 * Quantum Atom, Trishul, Peacock Feather, Brain Neural Network, Compass, Cosmic Portal).
 */
const UNKNOWN_VISUAL_CONCEPT_MATCHERS: Array<{ re: RegExp; concept: string }> = [
  // Vedic & Astrology
  { re: /(?:रत्न|नीलम|पुखराज|माणिक्य|पन्ना|मोती|मूंगा|गोमेद|लहसुनिया|नवरत्न|gemstone|sapphire|emerald|topaz|ruby|ratna)/i, concept: 'Faceted glowing sacred gemstone with refractive crystalline light rays and an orbiting golden planetary aura' },
  { re: /(?:श्री\s*यंत्र|sri\s*yantra|shree\s*yantra)/i, concept: 'Rotating luminous golden 3D Sri Yantra sacred geometry with concentric lotus petals and glowing energy pulses' },
  { re: /(?:hourglass|रेत\s*घड़ी|समय\s*का\s*चक्र|sand\s*timer|समय\s*रेत)/i, concept: 'Floating golden 3D hourglass with shimmering glowing sand particles pouring through the narrow neck' },
  { re: /(?:सूर्य\s*ग्रहण|चंद्र\s*ग्रहण|solar\s*eclipse|lunar\s*eclipse|eclipse\s*corona|ग्रहण)/i, concept: 'Dramatic cosmic solar eclipse with blazing golden corona flares, diamond-ring burst, and orbiting dust' },
  { re: /(?:कमल\s*खिल|lotus\s*bloom|blooming\s*lotus|सहस्रार|पद्म|दिव्य\s*कमल)/i, concept: 'Radiant golden-pink multi-layered sacred lotus blooming open petal by petal with rising light pollen' },
  { re: /(?:त्रिशूल|trishul|डमरू|damru|महादेव|शिव\s*लिंग)/i, concept: 'Glowing golden Shiva Trishul with ethereal crescent moon aura and swirling sacred energy arcs' },
  { re: /(?:सुदर्शन\s*चक्र|sudarshan\s*chakra|चक्र\s*घूम)/i, concept: 'Spinning blazing golden Sudarshan Chakra with serrated luminous blades and trailing fire sparks' },
  { re: /(?:मोर\s*पंख|peacock\s*feather|बांसुरी|flute)/i, concept: 'Luminous emerald-and-gold peacock feather swaying gently beside sparkling flute musical light waves' },
  { re: /(?:शंख|conch|shankh|घंटी|temple\s*bell)/i, concept: 'Sacred glowing ivory-and-gold Shankh emitting expanding harmonic golden sound rings' },
  // Educational & Explainer
  { re: /(?:quantum|क्वांटम|atom|परमाणु|qubit|dna|डीएनए|helix)/i, concept: 'Rotating 3D quantum atomic and double-helix glowing cyan-and-gold orbital energy rings with pulsing nodes' },
  { re: /(?:neural|न्यूरो|दिमाग|brain|मस्तिष्क|ai\s*mind|चेतना|algorithm|एल्गोरिदम)/i, concept: 'Luminous 3D holographic neural constellation network with synaptic golden light impulses firing across nodes' },
  { re: /(?:प्रिज़्म|prism|spectrum|इंद्रधनुष|light\s*ray|optics)/i, concept: 'Crystal 3D glass prism refracting a crisp white laser beam into a glowing volumetric rainbow spectrum' },
  { re: /(?:microchip|chip|प्रोसेसर|processor|circuit|सर्किट|server|क्लाउड)/i, concept: 'Borderless holographic 3D quantum processor with glowing cyan circuit pathways and pulsing light signals' },
  // Finance & Facts
  { re: /(?:तिजोरी|vault|compounding|चक्रवृद्धि|सिक्कों\s*का\s*पहाड़|gold\s*bars|संपत्ति\s*वृद्धि|\bsip\b|portfolio|निवेश\s*चक्र)/i, concept: 'Sleek executive 3D glowing compounding growth curve with ascending golden coin light trails and luminous emerald milestones' },
  { re: /(?:stock\s*market|शेयर\s*बाजार|bull\s*run|inflation|महंगाई|economy|अर्थव्यवस्था)/i, concept: 'Holographic dark-gold and emerald 3D financial momentum waves with rising glowing candlestick beams and particle sparks' },
  // Motivation & Mindset
  { re: /(?:पहाड़|शिखर|mountain\s*peak|summit|सूर्योदय|sunrise|god\s*rays|उड़ान|breakthrough)/i, concept: 'Dramatic backlit mountain summit silhouette pierced by volumetric rising golden sunbeams and ascending glowing embers' },
  { re: /(?:हीरा|diamond|दबाव|pressure|फीनिक्स|phoenix|आग\s*से\s*उठ|जिद्द|हौसला)/i, concept: 'Radiant faceted 3D glowing diamond or rising phoenix light silhouette forged amidst swirling upward golden embers' },
  // Stories & Narratives
  { re: /(?:लालटेन|lantern|अंधेरा\s*जंगल|misty\s*forest|दोराहा|crossroads|lighthouse|प्रकाश\s*स्तंभ|नाव|तूफान)/i, concept: 'Atmospheric rim-lit glowing lantern floating in a misty twilight valley with drifting fireflies and parallax moonlight' },
  { re: /(?:कम्पास|compass|दिशा\s*सूचक|ध्रुव\s*तारा|किस्मत|ताक़दीर|destiny)/i, concept: 'Antique glowing brass celestial compass with rotating needle locking onto a radiant north star amidst drifting stardust' },
  { re: /(?:ब्लैक\s*होल|black\s*hole|wormhole|पोर्टल|समय\s*यात्रा|time\s*portal)/i, concept: 'Swirling 3D cosmic accretion disk and gravitational light portal bending golden starlight' },
  // General Shorts / Productivity
  { re: /(?:habit|आदत|productivity|फोकस|focus|dopamine|डोपामाइन|flywheel|रूटीन|routine)/i, concept: 'Sleek glowing kinetic 3D momentum flywheel with glassmorphic energy rings and rhythmic neon-emerald micro-pulses' },
];

const BUILTIN_COVERED_RE =
  /(?:कुंडली|कुण्डली|kundli|kundali|शनि|saturn|दीपक|दीया|दिया|diya|कलश|kalash|रुद्राक्ष|माला|mala|जप|दरवाजा|द्वार|दीवार|wall|gate|door)/i;

export function detectUnknownVisualConceptForShot(
  shotText: string,
  existingAnimations: SelfCodedAnimationPreset[],
): string | null {
  const clean = shotText.trim();
  if (!clean) return null;

  // Already covered by a saved self-coded animation? Reuse it instead of re-coding!
  if (matchSelfCodedAnimationForText(clean, existingAnimations)) {
    return null;
  }

  for (const matcher of UNKNOWN_VISUAL_CONCEPT_MATCHERS) {
    if (matcher.re.test(clean)) {
      return matcher.concept;
    }
  }

  // If the shot doesn't hit any built-in Vedic/General keywords and has a descriptive visual prompt,
  // check for explicit visual cues like "3D ...", "rotating ...", "glowing ..."
  if (!BUILTIN_COVERED_RE.test(clean)) {
    const explicitVisual = clean.match(
      /(?:rotating|spinning|blooming|floating|glowing|flowing|3d)\s+[a-z0-9\s-]{4,36}/i,
    );
    if (explicitVisual) {
      return explicitVisual[0].trim();
    }
  }

  return null;
}

/* ============================================================================
 * TRUE SCRIPT-DRIVEN AI 60FPS CANVAS GENERATOR (LOCKED VISUAL STYLE DNA)
 * ============================================================================
 * Whenever a Gemini API key is configured, dynamically generates bespoke,
 * 4-layer 60fps HTML5 Canvas animation code tailored to EACH shot's exact
 * Hindi narration + visual meaning inside the creator's locked Brand Format DNA.
 * Gracefully falls back to the 14 keyword-matched 4-layer preset scenes when
 * no Gemini key is active, on timeout, or if validation fails.
 */

export interface AiShotVisualStyleDna {
  styleId: string;
  styleName: string;
  primaryBg: string;
  secondaryBg: string;
  accentGlow: string;
  metallicAccent: string;
  atmosphere: string;
  cameraMotion: string;
  artDirectionNote: string;
  glowIntensity: number;
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5';
}

export interface AiGeneratedShotCanvasResult {
  usedAi: boolean;
  code?: string;
  label?: string;
  modelUsed?: string;
  error?: string;
}

const aiShotCanvasSessionCache = new Map<string, { code: string; label: string; modelUsed: string }>();

function hashShotPromptKey(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function hexToRgbaSafe(hex: string, alpha: number): string {
  const clean = (hex || '#F59E0B').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 245;
  const g = parseInt(full.slice(2, 4), 16) || 158;
  const b = parseInt(full.slice(4, 6), 16) || 11;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
}

/**
 * Wraps a validated self-coded Canvas body (which expects ctx, width, height,
 * progress, time, audioLevel, palette) into the unified `renderCustomShot`
 * entrypoint executed at 60fps by `executeCustomShotCodeSafe`.
 */
export function wrapAiBodyAsCustomShotCode(
  validatedBody: string,
  styleDna: AiShotVisualStyleDna,
): string {
  const fallbackPaletteJson = JSON.stringify({
    primary: styleDna.accentGlow,
    secondary: styleDna.metallicAccent,
    accent: styleDna.accentGlow,
    glow: hexToRgbaSafe(styleDna.accentGlow, Math.min(0.95, 0.52 * styleDna.glowIntensity)),
    bgTop: styleDna.primaryBg,
    bgBottom: styleDna.secondaryBg,
    isDark: true,
  });

  return `function renderCustomShot(ctx, progress, width, height, _timeArg, _audioArg, _paletteArg) {
  const time = typeof _timeArg === 'number' && Number.isFinite(_timeArg) ? _timeArg : progress * 6.0;
  const audioLevel = typeof _audioArg === 'number' && Number.isFinite(_audioArg) ? _audioArg : 0.42;
  const palette = _paletteArg && typeof _paletteArg === 'object' ? _paletteArg : ${fallbackPaletteJson};
${validatedBody}
}`;
}

async function requestGeminiCanvasJson(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  signal?: AbortSignal;
}): Promise<{ name: string; code: string; modelUsed: string }> {
  const cleanModel = (params.model || 'gemini-2.5-flash').trim();
  const candidateModels = Array.from(
    new Set(
      [
        cleanModel,
        'gemini-2.5-flash',
        'gemini-2.0-flash',
      ].filter((m) => m && !/tts|imagen|veo|embedding|audio/i.test(m)),
    ),
  );

  let lastErr = 'Gemini canvas generation failed.';
  for (const modelName of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(params.apiKey.trim())}`;
    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: params.systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
    };
    if (!/^gemini-4/i.test(modelName)) {
      body.generationConfig = {
        temperature: 0.45,
        responseMimeType: 'application/json',
      };
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: params.signal,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      lastErr = `HTTP ${resp.status}: ${errText.slice(0, 140)}`;
      // Retry alternate model on 404/400 unsupported model; abort immediately on 401/403/429
      if (resp.status === 404 || resp.status === 400) {
        continue;
      }
      throw new Error(lastErr);
    }

    const data = (await resp.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = (data.candidates?.[0]?.content?.parts || [])
      .map((p) => (typeof p.text === 'string' ? p.text : ''))
      .join('\n')
      .trim();

    if (!rawText) {
      lastErr = 'Empty response from Gemini.';
      continue;
    }

    const fenced = rawText.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
    const cleaned = (fenced ? fenced[1] : rawText).trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    const jsonSlice =
      firstBrace !== -1 && lastBrace > firstBrace
        ? cleaned.slice(firstBrace, lastBrace + 1)
        : cleaned;

    const parsed = JSON.parse(jsonSlice.replace(/,\s*([}\]])/g, '$1')) as {
      name?: string;
      code?: string;
    };

    const name = String(parsed.name || 'AI Cinema Scene')
      .replace(/[^\p{L}\p{N}\s\-+]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 42);
    const code = String(parsed.code || '').trim();
    if (!code) {
      lastErr = 'Gemini JSON omitted canvas code.';
      continue;
    }
    return {
      name: name || 'AI Cinema Scene',
      code,
      modelUsed: modelName,
    };
  }

  throw new Error(lastErr);
}

/**
 * Generates bespoke, 4-layer 60fps HTML5 Canvas animation code for ONE shot using
 * the active Gemini API key inside the creator's locked Visual Style DNA.
 */
export async function generateSingleAiShotCanvasCode(params: {
  narration: string;
  visualContext?: string;
  caption?: string;
  shotIndex: number;
  totalShots: number;
  previousShotVisualHint?: string;
  styleDna: AiShotVisualStyleDna;
  apiKeys: ApiKeyEntry[];
  bypassCache?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<AiGeneratedShotCanvasResult> {
  const geminiKeys = getActiveGeminiKeys(params.apiKeys);
  if (geminiKeys.length === 0) {
    return { usedAi: false, error: 'No active Gemini API key configured.' };
  }

  const cacheKey = hashShotPromptKey(
    [
      params.styleDna.styleId,
      params.styleDna.primaryBg,
      params.styleDna.accentGlow,
      params.styleDna.atmosphere,
      params.styleDna.aspectRatio,
      String(params.shotIndex),
      params.narration.trim(),
      (params.visualContext || '').trim(),
    ].join('|'),
  );

  if (!params.bypassCache) {
    const cached = aiShotCanvasSessionCache.get(cacheKey);
    if (cached) {
      return {
        usedAi: true,
        code: cached.code,
        label: cached.label,
        modelUsed: cached.modelUsed,
      };
    }
  }

  const systemPrompt = `You are OmniFlow's Cinema-Grade 60fps HTML5 Canvas 2D Creative Coder.
Write a bespoke, luminous, multi-layered 60fps procedural HTML5 Canvas animation function body specifically illustrating the exact meaning of a single Hindi video shot inside the creator's locked Brand Visual Style DNA.

RETURN ONLY VALID JSON:
{
  "name": "Short 2-4 word visual title in English",
  "code": "JavaScript function body string"
}

VISUAL & ART-DIRECTION MANDATE (4 VOLUMETRIC LAYERS):
1. Layer 1 (Background & Camera): Fill full frame (0,0,width,height) with rich radial/linear atmospheric gradient using palette.bgTop and palette.bgBottom, subtle slow camera dolly/parallax zoom driven by progress (0..1) and time.
2. Layer 2 (Atmosphere & Volumetric Light): Render style-matched ambiance (${params.styleDna.atmosphere}) with additive volumetric light rays or delicate rotating sacred geometry (ctx.globalCompositeOperation = 'lighter', then reset to 'source-over').
3. Layer 3 (Hero Bespoke Subject): Place the main sculptural hero centered around (width * 0.5, height * 0.45) sized to ~0.34 * Math.min(width, height). Illustrate the EXACT concrete metaphor in this Hindi narration (e.g. glowing faceted sapphire/emerald gemstone with refractive beams, orbiting ringed planet & golden kundli houses, warm brass diya flame with rising embers, sunrise over silhouette mountains, flowing golden river carving canyon rock, ascending luminous staircase, cosmic neural constellation, glowing compass locking north, precision financial wave). NEVER draw stick figures, cartoon faces, raw text labels, or flat boxes.
4. Layer 4 (Foreground Depth): Floating blurred golden/accent bokeh orbs and subtle voice-reactive aura pulses using audioLevel (0..1).

STRICT SANDBOX RULES FOR "code":
- Already in scope: ctx, width, height, progress (0..1), time (seconds), audioLevel (0..1), palette ({ primary, secondary, accent, glow, bgTop, bgBottom, isDark }).
- Use ONLY ctx, Math, Array, Object, Number, String, palette, width, height, progress, time, audioLevel.
- FORBIDDEN IDENTIFIERS (NEVER use even as local variable names!): window, document, globalThis, self, top, parent, frames, location, navigator, history, fetch, eval, Function, open, close, alert, setTimeout, localStorage, Image, drawImage, constructor, prototype. Use yTop / peakY / curY instead of top!
- Keep code clean (under 6500 chars), 60fps fast (<= 90 particles/segments), zero NaN/division-by-zero, and always reset ctx.globalCompositeOperation = 'source-over' and ctx.shadowBlur = 0 when done.`;

  const userPrompt = `SHOT ${params.shotIndex + 1} OF ${Math.max(1, params.totalShots)} (${params.styleDna.aspectRatio})
Hindi Narration: "${params.narration.trim()}"
Visual Cue: "${(params.visualContext || params.caption || '').trim()}"
${params.previousShotVisualHint ? `Previous Shot Motif (MUST depict a DIFFERENT visual subject than this): "${params.previousShotVisualHint}"` : ''}

LOCKED BRAND VISUAL STYLE DNA:
- Style Name: ${params.styleDna.styleName}
- Primary BG: ${params.styleDna.primaryBg} | Secondary BG: ${params.styleDna.secondaryBg}
- Accent Glow: ${params.styleDna.accentGlow} | Metallic Highlight: ${params.styleDna.metallicAccent}
- Atmosphere: ${params.styleDna.atmosphere} | Camera Motion: ${params.styleDna.cameraMotion}
- Volumetric Glow Intensity: ${params.styleDna.glowIntensity}
- Art Direction: ${params.styleDna.artDirectionNote}

Generate bespoke 4-layer 60fps Canvas code tailored specifically to this shot's meaning inside this exact Brand Visual Style DNA.`;

  const timeoutMs = params.timeoutMs ?? 14_000;
  const maxKeysToTry = Math.min(geminiKeys.length, 2);

  for (let i = 0; i < maxKeysToTry; i++) {
    if (params.signal?.aborted) {
      return { usedAi: false, error: 'Aborted' };
    }
    const keyEntry = geminiKeys[i];
    const ctrl = new AbortController();
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => ctrl.abort(), timeoutMs)
        : setTimeout(() => ctrl.abort(), timeoutMs);
    const onExternalAbort = () => ctrl.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const result = await requestGeminiCanvasJson({
        apiKey: keyEntry.apiKey,
        model: keyEntry.model || 'gemini-2.5-flash',
        systemPrompt,
        userPrompt,
        signal: ctrl.signal,
      });

      const extractedBody = extractProceduralFunctionBody(result.code);
      const compiled = compileSelfCodedDrawFn(extractedBody);
      if (!compiled.fn) {
        continue;
      }

      const wrappedCode = wrapAiBodyAsCustomShotCode(extractedBody, params.styleDna);
      const label = `✨ AI 60fps: ${result.name}`;
      if (aiShotCanvasSessionCache.size > 80) {
        aiShotCanvasSessionCache.clear();
      }
      aiShotCanvasSessionCache.set(cacheKey, {
        code: wrappedCode,
        label,
        modelUsed: result.modelUsed,
      });

      return {
        usedAi: true,
        code: wrappedCode,
        label,
        modelUsed: result.modelUsed,
      };
    } catch {
      // Try next Gemini key or gracefully fall back to the 14 keyword-matched preset scenes
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  return { usedAi: false, error: 'Gemini shot animation timed out or failed validation; kept 4-layer preset fallback.' };
}

/**
 * Enhances an entire storyboard (or specific shot indices) with bespoke Gemini-generated
 * 60fps HTML5 Canvas animations inside the locked Brand Format Visual Style DNA.
 *
 * - If NO active Gemini API key is present: returns immediately, preserving the
 *   14 keyword-matched 4-layer preset scenes with zero latency.
 * - If an active Gemini API key IS configured: generates bespoke per-shot 60fps Canvas
 *   code in bounded parallel batches (concurrency = 3), validating & smoke-testing every
 *   shot before attaching. Any failed/timed-out shot seamlessly keeps its 4-layer preset fallback.
 */
export async function generateAiScriptDrivenCanvasShots(params: {
  storyboard: NormalizedStoryboardDoc;
  style: CinemaVisualStylePreset;
  glowIntensity?: number;
  aspectRatio?: '9:16' | '16:9' | '1:1' | '4:5';
  apiKeys: ApiKeyEntry[];
  shotIndices?: number[];
  bypassCache?: boolean;
  signal?: AbortSignal;
  onShotProgress?: (info: {
    completed: number;
    total: number;
    shotIndex: number;
    label: string;
    usedAi: boolean;
  }) => void;
}): Promise<{
  storyboard: NormalizedStoryboardDoc;
  usedGemini: boolean;
  aiGeneratedCount: number;
  fallbackCount: number;
}> {
  const {
    storyboard,
    style,
    glowIntensity = 0.88,
    aspectRatio = '9:16',
    apiKeys,
    shotIndices,
    bypassCache = false,
    signal,
    onShotProgress,
  } = params;

  const geminiKeys = getActiveGeminiKeys(apiKeys);
  if (geminiKeys.length === 0 || storyboard.scenes.length === 0) {
    return {
      storyboard,
      usedGemini: false,
      aiGeneratedCount: 0,
      fallbackCount: storyboard.scenes.length,
    };
  }

  const targetIndices =
    shotIndices && shotIndices.length > 0
      ? shotIndices.filter((idx) => idx >= 0 && idx < storyboard.scenes.length)
      : storyboard.scenes.map((_, idx) => idx);

  if (targetIndices.length === 0) {
    return {
      storyboard,
      usedGemini: true,
      aiGeneratedCount: 0,
      fallbackCount: 0,
    };
  }

  const styleDna: AiShotVisualStyleDna = {
    styleId: style.id,
    styleName: style.name,
    primaryBg: style.primaryBg,
    secondaryBg: style.secondaryBg,
    accentGlow: style.accentGlow,
    metallicAccent: style.metallicAccent,
    atmosphere: style.atmosphere,
    cameraMotion: style.cameraMotion,
    artDirectionNote: style.artDirectionNote,
    glowIntensity,
    aspectRatio,
  };

  const nextScenes = storyboard.scenes.map((sc) => ({ ...sc }));
  let completed = 0;
  let aiGeneratedCount = 0;
  let fallbackCount = 0;

  const concurrency = Math.min(3, targetIndices.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < targetIndices.length) {
      if (signal?.aborted) return;
      const myPos = cursor++;
      const idx = targetIndices[myPos];
      const sc = nextScenes[idx];
      const prevScene = idx > 0 ? nextScenes[idx - 1] : null;
      const prevHint =
        prevScene?.customAnim?.customShotLabel || prevScene?.visual || prevScene?.narration?.slice(0, 80);

      const res = await generateSingleAiShotCanvasCode({
        narration: sc.narration || sc.caption || storyboard.title,
        visualContext: sc.visual,
        caption: sc.caption,
        shotIndex: idx,
        totalShots: nextScenes.length,
        previousShotVisualHint: prevHint,
        styleDna,
        apiKeys,
        bypassCache,
        signal,
      });

      if (res.usedAi && res.code) {
        aiGeneratedCount++;
        nextScenes[idx] = {
          ...sc,
          customAnim: {
            ...(sc.customAnim || {}),
            bgTop: style.primaryBg,
            bgBottom: style.secondaryBg,
            accent: style.accentGlow,
            glowColor: style.metallicAccent,
            cinemaStyleId: style.id,
            customShotCode: res.code,
            customShotArchetype: 'ai_generative_canvas',
            customShotLabel: res.label || '✨ AI 60fps Scene',
          },
        };
      } else {
        fallbackCount++;
      }

      completed++;
      onShotProgress?.({
        completed,
        total: targetIndices.length,
        shotIndex: idx,
        label:
          nextScenes[idx].customAnim?.customShotLabel ||
          `Shot ${idx + 1} 4-Layer Cinema Scene`,
        usedAi: Boolean(res.usedAi && res.code),
      });
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return {
    storyboard: {
      ...storyboard,
      scenes: nextScenes,
    },
    usedGemini: true,
    aiGeneratedCount,
    fallbackCount,
  };
}
