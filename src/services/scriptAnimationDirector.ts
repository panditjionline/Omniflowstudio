/**
 * Script-Driven Animation Director (Fixed 8-Action Full-Frame Library + Voice Trigger Sync)
 *
 * 1. Compiles every sentence into structured scene director metadata:
 *    { subject, action, trigger_word, camera_move, mood, transition, layout_variant }
 * 2. Fixed 8-action animation library (+ `ai_slow_motion` when no action matches — NEVER an unrelated icon):
 *    - diya_flame_ignites      : Diya flame ignites
 *    - kundli_house_lights_up  : Kundli house lights up
 *    - planet_moves_into_house : Planet moves into a house
 *    - saturn_rings_rotate     : Saturn rings rotate
 *    - walker_stops_at_wall    : Walker stops at a wall
 *    - blocked_path_opens      : Blocked path opens
 *    - mantra_mala_beads_count : Mantra mala beads count
 *    - kalash_fills            : Kalash fills
 * 3. Triggers each action at the exact moment its `trigger_word` is spoken using voice-synced
 *    word timestamps (or estimated proportionally from sentence duration if unavailable).
 * 4. Large full-frame visuals (zero box-inside-box!) with guaranteed anti-repetition layout rotation
 *    so no two consecutive shots ever share the same layout.
 */

import { VedicTopicPalette } from './cinemaMixEngine';
import { StoryboardSceneItem, V3CameraMove } from './mp4DirectorService';

export const DIRECTOR_FIXED_ACTIONS = [
  'diya_flame_ignites',
  'kundli_house_lights_up',
  'planet_moves_into_house',
  'saturn_rings_rotate',
  'walker_stops_at_wall',
  'blocked_path_opens',
  'mantra_mala_beads_count',
  'kalash_fills',
  'ai_slow_motion',
] as const;

export type DirectorActionId = (typeof DIRECTOR_FIXED_ACTIONS)[number];

export type DirectorMoodId =
  | 'sacred_gold'
  | 'cosmic_mystery'
  | 'urgent_obstacle'
  | 'breakthrough_dawn'
  | 'serene_devotion'
  | 'royal_prosperity';

export type DirectorTransitionId =
  | 'zoom_through'
  | 'glass_swipe'
  | 'glow_dissolve'
  | 'golden_wipe';

export type DirectorLayoutVariant =
  | 'full_bleed_center'
  | 'horizon_split'
  | 'orbital_wide'
  | 'asymmetric_left'
  | 'asymmetric_right'
  | 'diagonal_flow';

export interface ShotDirectorSpec {
  subject: string;
  action: DirectorActionId;
  trigger_word: string;
  camera_move: V3CameraMove;
  mood: DirectorMoodId;
  transition: DirectorTransitionId;
  layout_variant: DirectorLayoutVariant;
  /** Optional variation seed bumped when user taps Re-roll Action */
  variationSeed?: number;
}

export interface DirectorActionMeta {
  id: DirectorActionId;
  label: string;
  shortLabel: string;
  defaultSubject: string;
  defaultMood: DirectorMoodId;
  defaultCamera: V3CameraMove;
}

export const DIRECTOR_ACTION_LIBRARY: Record<DirectorActionId, DirectorActionMeta> = {
  diya_flame_ignites: {
    id: 'diya_flame_ignites',
    label: 'Diya Flame Ignites',
    shortLabel: 'Diya Ignites',
    defaultSubject: 'Sacred Brass Diya Lamp',
    defaultMood: 'sacred_gold',
    defaultCamera: 'zoom_in',
  },
  kundli_house_lights_up: {
    id: 'kundli_house_lights_up',
    label: 'Kundli House Lights Up',
    shortLabel: 'Kundli Lights Up',
    defaultSubject: '12-House North Indian Kundli',
    defaultMood: 'cosmic_mystery',
    defaultCamera: 'zoom_in',
  },
  planet_moves_into_house: {
    id: 'planet_moves_into_house',
    label: 'Planet Moves Into House',
    shortLabel: 'Planet → House',
    defaultSubject: 'Transiting Graha & House Grid',
    defaultMood: 'cosmic_mystery',
    defaultCamera: 'pan_right',
  },
  saturn_rings_rotate: {
    id: 'saturn_rings_rotate',
    label: 'Saturn Rings Rotate',
    shortLabel: 'Saturn Rings',
    defaultSubject: 'Ringed Shani Dev Planet',
    defaultMood: 'cosmic_mystery',
    defaultCamera: 'zoom_out',
  },
  walker_stops_at_wall: {
    id: 'walker_stops_at_wall',
    label: 'Walker Stops At Wall',
    shortLabel: 'Stops At Wall',
    defaultSubject: 'Traveler Facing Cosmic Barrier',
    defaultMood: 'urgent_obstacle',
    defaultCamera: 'pan_left',
  },
  blocked_path_opens: {
    id: 'blocked_path_opens',
    label: 'Blocked Path Opens',
    shortLabel: 'Path Opens',
    defaultSubject: 'Golden Gateway Breaking Barrier',
    defaultMood: 'breakthrough_dawn',
    defaultCamera: 'zoom_in',
  },
  mantra_mala_beads_count: {
    id: 'mantra_mala_beads_count',
    label: 'Mantra Mala Beads Count',
    shortLabel: 'Mala Beads Count',
    defaultSubject: '108-Bead Sacred Japa Mala',
    defaultMood: 'serene_devotion',
    defaultCamera: 'beat_pulse',
  },
  kalash_fills: {
    id: 'kalash_fills',
    label: 'Kalash Fills',
    shortLabel: 'Kalash Fills',
    defaultSubject: 'Golden Prosperity Kalash',
    defaultMood: 'royal_prosperity',
    defaultCamera: 'zoom_in',
  },
  ai_slow_motion: {
    id: 'ai_slow_motion',
    label: 'AI Scene · Slow Camera Motion',
    shortLabel: 'AI Slow Motion',
    defaultSubject: 'Full-Frame AI Cinematic Scene',
    defaultMood: 'sacred_gold',
    defaultCamera: 'zoom_in',
  },
};

export const DIRECTOR_ACTION_OPTIONS: DirectorActionMeta[] = DIRECTOR_FIXED_ACTIONS.map(
  (id) => DIRECTOR_ACTION_LIBRARY[id],
);

const LAYOUT_ROTATION: readonly DirectorLayoutVariant[] = [
  'full_bleed_center',
  'asymmetric_left',
  'orbital_wide',
  'horizon_split',
  'asymmetric_right',
  'diagonal_flow',
];

const TRANSITION_ROTATION: readonly DirectorTransitionId[] = [
  'zoom_through',
  'glass_swipe',
  'glow_dissolve',
  'golden_wipe',
];

interface ActionRule {
  action: DirectorActionId;
  pattern: RegExp;
  triggerCandidates: RegExp[];
  subject: string;
  mood: DirectorMoodId;
  camera: V3CameraMove;
}

const ACTION_MATCH_RULES: ActionRule[] = [
  {
    action: 'saturn_rings_rotate',
    pattern: /शनि|साढ़ेसाती|ढैय्या|saturn|shani|rings?/i,
    triggerCandidates: [/शनि[^\s।?!,]*/i, /साढ़ेसाती/i, /ढैय्या/i, /saturn/i, /shani/i],
    subject: 'Shani Dev & Golden Cosmic Rings',
    mood: 'cosmic_mystery',
    camera: 'zoom_out',
  },
  {
    action: 'diya_flame_ignites',
    pattern: /दीपक|दीप|दिया|जलाएँ|जलाएं|प्रज्वलित|कपूर|आरती|संध्याकाल|diya|lamp|flame|ignite/i,
    triggerCandidates: [
      /दीपक[^\s।?!,]*/i,
      /दीप[^\s।?!,]*/i,
      /दिया/i,
      /जला[^\s।?!,]*/i,
      /कपूर/i,
      /आरती/i,
      /diya|lamp|flame/i,
    ],
    subject: 'Sacred Brass Diya Flame',
    mood: 'sacred_gold',
    camera: 'zoom_in',
  },
  {
    action: 'mantra_mala_beads_count',
    pattern: /माला|जाप|108|मंत्र|जप|कमल\s*गट्टे|रुद्राक्ष|mala|mantra|chant|bead/i,
    triggerCandidates: [
      /माला/i,
      /108/i,
      /जाप|जप/i,
      /मंत्र[^\s।?!,]*/i,
      /mala|mantra|chant/i,
    ],
    subject: '108-Bead Japa Mala',
    mood: 'serene_devotion',
    camera: 'beat_pulse',
  },
  {
    action: 'kalash_fills',
    pattern: /कलश|धन\s*प्रवाह|धन\s*वृद्धि|समृद्धि|लक्ष्मी|तिजोरी|आय|पैसा|खजाना|संपत्ति|kalash|wealth|prosperity|lakshmi|fill/i,
    triggerCandidates: [
      /कलश/i,
      /धन[^\s।?!,]*/i,
      /लक्ष्मी[^\s।?!,]*/i,
      /समृद्धि/i,
      /आय|लाभ/i,
      /kalash|wealth|lakshmi/i,
    ],
    subject: 'Golden Prosperity Kalash',
    mood: 'royal_prosperity',
    camera: 'zoom_in',
  },
  {
    action: 'planet_moves_into_house',
    pattern: /(?:गोचर|प्रवेश|परिवर्तन|राशि\s*परिवर्तन|भाव\s*में|transit|enter|moves?\s+into).*(?:ग्रह|भाव|राशि|गुरु|बृहस्पति|शुक्र|राहु|केतु|मंगल|सूर्य|house|planet)|(?:गुरु|बृहस्पति|शुक्र|राहु|केतु|मंगल|सूर्य).*(?:गोचर|प्रवेश|भाव|दृष्टि|transit|house)/i,
    triggerCandidates: [
      /गोचर/i,
      /प्रवेश/i,
      /बृहस्पति|गुरु|शुक्र|राहु|मंगल|सूर्य/i,
      /भाव/i,
      /transit|planet/i,
    ],
    subject: 'Planetary Transit Into Kundli House',
    mood: 'cosmic_mystery',
    camera: 'pan_right',
  },
  {
    action: 'kundli_house_lights_up',
    pattern: /कुंडली|कुण्डली|भाव|द्वितीय|सप्तम|अष्टम|नवम|दशम|ग्यारहवाँ|एकादश|लग्न|दशा|महादशा|kundli|kundali|house/i,
    triggerCandidates: [
      /कुंडली|कुण्डली/i,
      /द्वितीय|सप्तम|अष्टम|नवम|दशम|एकादश|ग्यारह[^\s।?!,]*/i,
      /भाव/i,
      /दशा/i,
      /kundli|house/i,
    ],
    subject: '12-House North Indian Kundli Chart',
    mood: 'cosmic_mystery',
    camera: 'zoom_in',
  },
  {
    action: 'blocked_path_opens',
    pattern: /मार्ग\s*खुल|रास्ता\s*खुल|रास्ते\s*खुल|सफलता|समाधान|उपाय|दूर\s*होग|निकलें|खुल\s*जा|उन्नति|प्रगति|open|unlock|breakthrough|solution|path\s+open/i,
    triggerCandidates: [
      /खुल[^\s।?!,]*/i,
      /मार्ग|रास्त[^\s।?!,]*/i,
      /समाधान|उपाय/i,
      /सफलता|उन्नति|प्रगति/i,
      /open|unlock|breakthrough/i,
    ],
    subject: 'Opening Golden Path',
    mood: 'breakthrough_dawn',
    camera: 'zoom_in',
  },
  {
    action: 'walker_stops_at_wall',
    pattern: /रुकावट|बाधा|अड़चन|अटक|रुक\s*जा|नहीं\s*टिक|खर्च\s*हो|संघर्ष|परेशानी|दोष|असफल|blocked|wall|stuck|stall|obstacle|delay/i,
    triggerCandidates: [
      /रुकावट[^\s।?!,]*/i,
      /बाधा[^\s।?!,]*/i,
      /अटक[^\s।?!,]*/i,
      /रुक[^\s।?!,]*/i,
      /खर्च/i,
      /दोष/i,
      /wall|stuck|obstacle|delay/i,
    ],
    subject: 'Seeker Stopped At Stone Barrier',
    mood: 'urgent_obstacle',
    camera: 'pan_left',
  },
];

function extractTriggerWordFromSentence(sentence: string, candidates: RegExp[]): string {
  const clean = (sentence || '').replace(/<break\b[^>]*\/?>/gi, ' ').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  for (const rx of candidates) {
    for (const w of words) {
      if (rx.test(w)) {
        return w.replace(/[।?!.,;:'"()\-–—]+$/g, '').trim() || w;
      }
    }
  }
  // Fallback: pick a strong mid-sentence content word (~35% into sentence)
  if (words.length >= 3) {
    const pick = words[Math.min(words.length - 1, Math.floor(words.length * 0.35))];
    return pick.replace(/[।?!.,;:'"()\-–—]+$/g, '').trim() || pick;
  }
  return words[0] || '';
}

function pickNonRepeatingLayout(
  shotIndex: number,
  prevLayout?: DirectorLayoutVariant,
  variationSeed = 0,
): DirectorLayoutVariant {
  const candidate =
    LAYOUT_ROTATION[(shotIndex + Math.abs(variationSeed)) % LAYOUT_ROTATION.length];
  if (candidate !== prevLayout) return candidate;
  return LAYOUT_ROTATION[(shotIndex + Math.abs(variationSeed) + 1) % LAYOUT_ROTATION.length];
}

/**
 * Compiles a single storyboard shot into a deterministic Script-Driven Director JSON spec.
 * - Matches ONLY from the fixed 8-action library.
 * - If no action genuinely matches the sentence, assigns `ai_slow_motion` (never an unrelated icon!).
 * - Ensures no two consecutive shots ever share the same `layout_variant`.
 */
export function compileShotDirectorSpec(
  scene: Pick<
    StoryboardSceneItem,
    'narration' | 'caption' | 'kicker' | 'title' | 'camera_move' | 'directorSpec'
  >,
  shotIndex: number,
  prevLayout?: DirectorLayoutVariant,
): ShotDirectorSpec {
  const existing = scene.directorSpec;
  const sentence = `${scene.narration || scene.caption || scene.title || ''}`.trim();
  const fullContext = `${scene.kicker || ''} ${scene.caption || ''} ${sentence}`;

  // Preserve explicit user-edited directorSpec while still guaranteeing no consecutive layout collision
  if (existing && DIRECTOR_FIXED_ACTIONS.includes(existing.action)) {
    const safeLayout =
      existing.layout_variant && existing.layout_variant !== prevLayout
        ? existing.layout_variant
        : pickNonRepeatingLayout(shotIndex, prevLayout, existing.variationSeed || 0);
    return {
      ...existing,
      layout_variant: safeLayout,
    };
  }

  for (const rule of ACTION_MATCH_RULES) {
    if (rule.pattern.test(fullContext)) {
      const triggerWord = extractTriggerWordFromSentence(sentence, rule.triggerCandidates);
      return {
        subject: rule.subject,
        action: rule.action,
        trigger_word: triggerWord,
        camera_move: scene.camera_move || rule.camera,
        mood: rule.mood,
        transition: TRANSITION_ROTATION[shotIndex % TRANSITION_ROTATION.length],
        layout_variant: pickNonRepeatingLayout(shotIndex, prevLayout),
      };
    }
  }

  // Rule 6: If no action matches, use the AI scene with slow camera motion — NEVER an unrelated icon.
  const fallbackWord = extractTriggerWordFromSentence(sentence, []);
  return {
    subject: scene.caption || scene.kicker || 'Cinematic AI Scene',
    action: 'ai_slow_motion',
    trigger_word: fallbackWord,
    camera_move: scene.camera_move || (shotIndex % 2 === 0 ? 'zoom_in' : 'pan_right'),
    mood: 'sacred_gold',
    transition: TRANSITION_ROTATION[shotIndex % TRANSITION_ROTATION.length],
    layout_variant: pickNonRepeatingLayout(shotIndex, prevLayout),
  };
}

/**
 * Re-rolls a shot's Director Spec (cycles layout, camera move, and picks an alternate valid action or AI slow motion).
 */
export function rerollShotDirectorSpec(
  scene: Pick<
    StoryboardSceneItem,
    'narration' | 'caption' | 'kicker' | 'title' | 'camera_move' | 'directorSpec'
  >,
  shotIndex: number,
  prevLayout?: DirectorLayoutVariant,
): ShotDirectorSpec {
  const current = compileShotDirectorSpec(scene, shotIndex, prevLayout);
  const nextSeed = (current.variationSeed || 0) + 1;
  const cameras: V3CameraMove[] = ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'beat_pulse'];
  const nextCamera = cameras[(cameras.indexOf(current.camera_move) + 1) % cameras.length];
  const nextTransition =
    TRANSITION_ROTATION[(TRANSITION_ROTATION.indexOf(current.transition) + 1) % TRANSITION_ROTATION.length];
  const nextLayout = pickNonRepeatingLayout(shotIndex, current.layout_variant, nextSeed);

  // If sentence matches multiple rules, rotate among matching rules; otherwise keep action with fresh layout/camera
  const fullContext = `${scene.kicker || ''} ${scene.caption || ''} ${scene.narration || ''}`;
  const matching = ACTION_MATCH_RULES.filter((r) => r.pattern.test(fullContext));
  let nextAction: DirectorActionId = current.action;
  let nextSubject = current.subject;
  let nextMood = current.mood;
  let nextTrigger = current.trigger_word;

  if (matching.length > 1) {
    const idx = matching.findIndex((m) => m.action === current.action);
    const chosen = matching[(idx + 1) % matching.length];
    nextAction = chosen.action;
    nextSubject = chosen.subject;
    nextMood = chosen.mood;
    nextTrigger = extractTriggerWordFromSentence(scene.narration || '', chosen.triggerCandidates);
  } else if (matching.length === 1 && current.action === 'ai_slow_motion') {
    nextAction = matching[0].action;
    nextSubject = matching[0].subject;
    nextMood = matching[0].mood;
  }

  return {
    subject: nextSubject,
    action: nextAction,
    trigger_word: nextTrigger,
    camera_move: nextCamera,
    mood: nextMood,
    transition: nextTransition,
    layout_variant: nextLayout === prevLayout ? pickNonRepeatingLayout(shotIndex + 1, prevLayout, nextSeed) : nextLayout,
    variationSeed: nextSeed,
  };
}

/**
 * Resolves the exact normalized shot progress [0..1] when `trigger_word` is spoken,
 * using voice-synced `TimedWordToken[]` timestamps (or sentence word-ratio fallback).
 */
export function resolveTriggerWordStartNorm(
  words: Array<{ text: string; startNorm: number; endNorm: number }>,
  triggerWord: string,
): number {
  if (!words || words.length === 0) return 0.22;
  const cleanTarget = (triggerWord || '')
    .toLowerCase()
    .replace(/[।?!.,;:'"()\-–—]+/g, '')
    .trim();

  if (cleanTarget.length >= 2) {
    // 1. Exact or prefix stem match inside voice-synced words
    for (let i = 0; i < words.length; i++) {
      const w = words[i].text
        .toLowerCase()
        .replace(/[।?!.,;:'"()\-–—]+/g, '')
        .trim();
      if (!w) continue;
      if (w === cleanTarget || w.includes(cleanTarget) || cleanTarget.includes(w)) {
        return Math.max(0.06, Math.min(0.76, words[i].startNorm));
      }
    }
  }

  // 2. Fallback estimate from mid-early sentence rhythm (~28% into sentence)
  const fallbackIdx = Math.min(words.length - 1, Math.floor(words.length * 0.28));
  return Math.max(0.1, Math.min(0.65, words[fallbackIdx]?.startNorm ?? 0.26));
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Full-Frame Edge-to-Edge Renderer for the 8 Fixed Director Actions.
 * ZERO box-inside-box containers — every element breathes across the entire frame with
 * atmospheric depth and triggers sharply at the exact spoken `trigger_word` timestamp.
 */
export function drawDirectorFullFrameAction(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  spec: ShotDirectorSpec;
  sceneProgress: number;
  triggerStartNorm: number;
  globalSec: number;
  houses: number[];
  palette: VedicTopicPalette;
  voiceEnergy: number;
  hasAiBackdrop: boolean;
  enable3dCharacter?: boolean;
  onBounds?: (bounds: { top: number; bottom: number; isKundli: boolean }) => void;
}): boolean {
  const {
    ctx,
    width,
    height,
    spec,
    sceneProgress,
    triggerStartNorm,
    globalSec,
    houses,
    palette,
    voiceEnergy,
    hasAiBackdrop,
    enable3dCharacter = false,
    onBounds,
  } = params;

  if (spec.action === 'ai_slow_motion') {
    // Rule 6: let the full-screen AI scene with slow camera motion play cleanly without any overlaid icon!
    return false;
  }

  // Compute exact trigger activation ramp (0 before spoken word -> smooth 0..1 burst after trigger word)
  const remainingAfterTrigger = Math.max(0.18, 1 - triggerStartNorm);
  const rawPostTrigger = (sceneProgress - triggerStartNorm) / remainingAfterTrigger;
  const triggerProgress = clamp01(rawPostTrigger);
  const triggerRamp = easeOutCubic(Math.min(1, rawPostTrigger * 2.2));
  const minDim = Math.min(width, height);
  const isPortrait = height > width * 1.1;
  const isSquare = Math.abs(width - height) < 40;
  const isKundliAction =
    spec.action === 'kundli_house_lights_up' || spec.action === 'planet_moves_into_house';

  // Strict Horizontal Centering Rule:
  // Whenever 9:16 vertical (portrait) OR 3D Character is OFF (Faceless Mode), force EVERY Kundli chart
  // strictly centered at x = width / 2 with symmetrical left/right padding (zero split-screen or asymmetric shift).
  // Also keep vertical 9:16 full-frame actions centered so doors/kalash/mala never clip or collide with captions.
  const forceStrictCenter = (isKundliAction && (isPortrait || !enable3dCharacter)) || isPortrait;
  const layoutShiftX = forceStrictCenter
    ? 0
    : spec.layout_variant === 'asymmetric_left'
      ? -width * 0.06
      : spec.layout_variant === 'asymmetric_right'
        ? width * 0.06
        : 0;
  const layoutShiftY =
    isKundliAction || isPortrait
      ? 0
      : spec.layout_variant === 'horizon_split'
        ? height * 0.025
        : spec.layout_variant === 'diagonal_flow'
          ? -height * 0.02
          : 0;
  const cx = forceStrictCenter ? width * 0.5 : width * 0.5 + layoutShiftX;
  const baseHeroY = isKundliAction
    ? isPortrait
      ? height * 0.395
      : isSquare
        ? height * 0.41
        : height * 0.43
    : isPortrait
      ? height * 0.41
      : height * 0.44;
  const cy = baseHeroY + layoutShiftY;

  ctx.save();

  switch (spec.action) {
    // 1. DIYA FLAME IGNITES — full-frame warm brass diya at center-lower stage; flame bursts to life on trigger word!
    case 'diya_flame_ignites': {
      const r = minDim * (isPortrait ? 0.31 : 0.28);
      const flameIntensity = 0.08 + triggerRamp * 0.92;
      const glowR = minDim * (0.35 + triggerRamp * 0.45 + voiceEnergy * 0.08);

      // Full-frame golden ambient bloom expanding outward when ignited
      const aura = ctx.createRadialGradient(cx, cy - r * 0.12, r * 0.05, cx, cy - r * 0.12, glowR);
      aura.addColorStop(0, `rgba(254, 240, 138, ${(0.58 * flameIntensity).toFixed(3)})`);
      aura.addColorStop(0.35, `rgba(245, 158, 11, ${(0.32 * flameIntensity).toFixed(3)})`);
      aura.addColorStop(1, 'transparent');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, width, height);

      // Ornate Full-Scale Brass Diya Bowl (no outer card box!)
      ctx.save();
      ctx.translate(cx, cy + r * 0.24);
      const bowlGrad = ctx.createLinearGradient(-r * 0.65, -r * 0.1, r * 0.65, r * 0.26);
      bowlGrad.addColorStop(0, '#78350F');
      bowlGrad.addColorStop(0.45, '#F59E0B');
      bowlGrad.addColorStop(0.75, '#FDE68A');
      bowlGrad.addColorStop(1, '#92400E');
      ctx.fillStyle = bowlGrad;
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, -r * 0.04);
      ctx.quadraticCurveTo(-r * 0.48, r * 0.3, 0, r * 0.32);
      ctx.quadraticCurveTo(r * 0.48, r * 0.3, r * 0.66, -r * 0.08);
      ctx.quadraticCurveTo(0, r * 0.08, -r * 0.62, -r * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.72)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Oil surface & wick
      ctx.fillStyle = '#451A03';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.02, r * 0.48, r * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ignition Spark Burst right when trigger word hits
      if (rawPostTrigger >= 0 && rawPostTrigger < 0.35) {
        const sparkP = rawPostTrigger / 0.35;
        ctx.strokeStyle = `rgba(254, 249, 195, ${(1 - sparkP).toFixed(2)})`;
        ctx.lineWidth = 3;
        for (let s = 0; s < 10; s++) {
          const ang = (s / 10) * Math.PI * 2 + 0.2;
          const d0 = r * (0.1 + sparkP * 0.2);
          const d1 = r * (0.24 + sparkP * 0.52);
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * d0, -r * 0.22 + Math.sin(ang) * d0);
          ctx.lineTo(Math.cos(ang) * d1, -r * 0.22 + Math.sin(ang) * d1);
          ctx.stroke();
        }
      }

      // Multi-Layer Flickering Flame (grows smoothly from ember to tall radiant flame on trigger)
      const sway = Math.sin(globalSec * 9.2) * r * 0.045 * flameIntensity;
      const flameH = r * (0.16 + 0.72 * flameIntensity + voiceEnergy * 0.08);
      const flameW = r * (0.08 + 0.2 * flameIntensity);

      const outerGrad = ctx.createLinearGradient(0, -r * 0.05, 0, -r * 0.05 - flameH);
      outerGrad.addColorStop(0, '#EA580C');
      outerGrad.addColorStop(0.55, '#FACC15');
      outerGrad.addColorStop(1, '#FEF9C3');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.04);
      ctx.bezierCurveTo(-flameW, -r * 0.04 - flameH * 0.35, -flameW * 0.65 + sway, -r * 0.04 - flameH * 0.75, sway, -r * 0.04 - flameH);
      ctx.bezierCurveTo(flameW * 0.65 + sway, -r * 0.04 - flameH * 0.75, flameW, -r * 0.04 - flameH * 0.35, 0, -r * 0.04);
      ctx.fill();

      // Inner white-gold core
      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.ellipse(sway * 0.35, -r * 0.04 - flameH * 0.32, flameW * 0.36, flameH * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rising sparks
      for (let i = 0; i < 18; i++) {
        const p = ((globalSec * 0.45 + i * 0.17) % 1);
        const sx = Math.sin(globalSec * 2 + i * 1.9) * r * 0.55;
        const sy = -r * 0.18 - p * height * 0.42;
        ctx.fillStyle = `rgba(254, 240, 138, ${((1 - p) * 0.85 * flameIntensity).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2 + (i % 3) * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    // 2. KUNDLI HOUSE LIGHTS UP — full-frame translucent golden North Indian Diamond Kundli (strictly centered, no box!)
    case 'kundli_house_lights_up': {
      const size = isPortrait
        ? Math.min(width * 0.66, height * 0.32)
        : isSquare
          ? minDim * 0.36
          : Math.min(width * 0.36, height * 0.35);
      const half = size * 0.5;
      const kundliCenterX = isPortrait || !enable3dCharacter ? width * 0.5 : cx;
      const activeHouses = houses.length > 0 ? houses : [2, 11];
      const glowPulse = 0.25 + triggerRamp * 0.75 + Math.sin(globalSec * 5.2) * 0.12 * triggerRamp;

      onBounds?.({ top: cy - half, bottom: cy + half, isKundli: true });

      ctx.save();
      ctx.translate(kundliCenterX, cy);

      // Subtle atmospheric radial backing (no rectangular border box!)
      const rad = ctx.createRadialGradient(0, 0, size * 0.1, 0, 0, size * 0.78);
      rad.addColorStop(0, hasAiBackdrop ? 'rgba(6, 10, 24, 0.52)' : 'rgba(15, 23, 42, 0.36)');
      rad.addColorStop(1, 'transparent');
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.78, 0, Math.PI * 2);
      ctx.fill();

      // Draw glowing highlighted house polygons on trigger word
      const housePolys: Record<number, Array<[number, number]>> = {
        1: [[0, -half], [half * 0.5, -half * 0.5], [0, 0], [-half * 0.5, -half * 0.5]],
        2: [[-half, -half], [0, -half], [-half * 0.5, -half * 0.5]],
        3: [[-half, -half], [-half * 0.5, -half * 0.5], [-half, 0]],
        4: [[-half, 0], [-half * 0.5, -half * 0.5], [0, 0], [-half * 0.5, half * 0.5]],
        5: [[-half, 0], [-half * 0.5, half * 0.5], [-half, half]],
        6: [[-half, half], [-half * 0.5, half * 0.5], [0, half]],
        7: [[0, 0], [half * 0.5, half * 0.5], [0, half], [-half * 0.5, half * 0.5]],
        8: [[0, half], [half * 0.5, half * 0.5], [half, half]],
        9: [[half, 0], [half, half], [half * 0.5, half * 0.5]],
        10: [[0, 0], [half * 0.5, -half * 0.5], [half, 0], [half * 0.5, half * 0.5]],
        11: [[half, -half], [half, 0], [half * 0.5, -half * 0.5]],
        12: [[0, -half], [half, -half], [half * 0.5, -half * 0.5]],
      };

      for (const h of activeHouses) {
        const poly = housePolys[h];
        if (!poly) continue;
        ctx.save();
        ctx.fillStyle = `rgba(251, 191, 36, ${(0.12 + 0.42 * glowPulse).toFixed(3)})`;
        ctx.shadowColor = '#FBBF24';
        ctx.shadowBlur = 28 * glowPulse;
        ctx.beginPath();
        poly.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(254, 240, 138, ${(0.55 + 0.45 * glowPulse).toFixed(3)})`;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
      }

      // Main crisp golden North Indian Diamond lines
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 3.2;
      ctx.strokeRect(-half, -half, size, size);
      ctx.beginPath();
      ctx.moveTo(-half, -half);
      ctx.lineTo(half, half);
      ctx.moveTo(half, -half);
      ctx.lineTo(-half, half);
      ctx.moveTo(0, -half);
      ctx.lineTo(half, 0);
      ctx.lineTo(0, half);
      ctx.lineTo(-half, 0);
      ctx.closePath();
      ctx.stroke();

      // House Numbers
      const centers: Array<[number, number, number]> = [
        [1, 0, -half * 0.5],
        [2, -half * 0.5, -half * 0.78],
        [3, -half * 0.78, -half * 0.5],
        [4, -half * 0.5, 0],
        [5, -half * 0.78, half * 0.5],
        [6, -half * 0.5, half * 0.78],
        [7, 0, half * 0.5],
        [8, half * 0.5, half * 0.78],
        [9, half * 0.78, half * 0.5],
        [10, half * 0.5, 0],
        [11, half * 0.78, -half * 0.5],
        [12, half * 0.5, -half * 0.78],
      ];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const [num, hx, hy] of centers) {
        const isLit = activeHouses.includes(num);
        const fSize = Math.round(size * (isLit ? 0.068 : 0.048));
        ctx.font = `${isLit ? '800' : '600'} ${fSize}px 'Plus Jakarta Sans', sans-serif`;
        ctx.fillStyle = isLit ? '#FFFBEB' : 'rgba(254, 243, 199, 0.68)';
        ctx.fillText(String(num), hx, hy);
      }
      ctx.restore();
      break;
    }

    // 3. PLANET MOVES INTO A HOUSE — luminous planet glides along cosmic arc into target Kundli house on trigger word!
    case 'planet_moves_into_house': {
      const size = isPortrait
        ? Math.min(width * 0.64, height * 0.31)
        : isSquare
          ? minDim * 0.35
          : Math.min(width * 0.35, height * 0.34);
      const half = size * 0.5;
      const kundliCenterX = isPortrait || !enable3dCharacter ? width * 0.5 : cx;
      const targetHouse = houses[0] || 7;

      onBounds?.({ top: cy - half, bottom: cy + half, isKundli: true });

      ctx.save();
      ctx.translate(kundliCenterX, cy);
      // Translucent Kundli grid
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.62)';
      ctx.lineWidth = 2.8;
      ctx.strokeRect(-half, -half, size, size);
      ctx.beginPath();
      ctx.moveTo(-half, -half);
      ctx.lineTo(half, half);
      ctx.moveTo(half, -half);
      ctx.lineTo(-half, half);
      ctx.moveTo(0, -half);
      ctx.lineTo(half, 0);
      ctx.lineTo(0, half);
      ctx.lineTo(-half, 0);
      ctx.closePath();
      ctx.stroke();

      // Start outside frame, glide smoothly into target house center on trigger
      const targetPosMap: Record<number, [number, number]> = {
        1: [0, -half * 0.5],
        2: [-half * 0.5, -half * 0.76],
        4: [-half * 0.5, 0],
        7: [0, half * 0.5],
        10: [half * 0.5, 0],
        11: [half * 0.76, -half * 0.5],
      };
      const [tx, ty] = targetPosMap[targetHouse] || [0, -half * 0.5];
      const sx = -half * 1.15;
      const sy = -half * 0.85;
      const travel = easeInOutCubic(triggerProgress);
      const px = sx + (tx - sx) * travel;
      const py = sy + (ty - sy) * travel - Math.sin(travel * Math.PI) * half * 0.32;

      // Dashed cosmic trajectory curve
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + tx) * 0.5, (sy + ty) * 0.5 - half * 0.45, tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target arrival ripple
      if (travel > 0.75) {
        const rP = (travel - 0.75) / 0.25;
        ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - rP * 0.6).toFixed(2)})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(tx, ty, size * (0.08 + rP * 0.16), 0, Math.PI * 2);
        ctx.stroke();
      }

      // Glowing Planet Sphere
      const pR = size * (0.085 + voiceEnergy * 0.014);
      const pGlow = ctx.createRadialGradient(px, py, pR * 0.2, px, py, pR * 2.8);
      pGlow.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
      pGlow.addColorStop(0.4, palette.glowRgba);
      pGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = pGlow;
      ctx.beginPath();
      ctx.arc(px, py, pR * 2.8, 0, Math.PI * 2);
      ctx.fill();

      const pBody = ctx.createRadialGradient(px - pR * 0.3, py - pR * 0.3, pR * 0.1, px, py, pR);
      pBody.addColorStop(0, '#FFFBEB');
      pBody.addColorStop(0.5, '#F59E0B');
      pBody.addColorStop(1, '#78350F');
      ctx.fillStyle = pBody;
      ctx.beginPath();
      ctx.arc(px, py, pR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    // 4. SATURN RINGS ROTATE — massive edge-to-edge 3D tilted Shani planet with occluded rotating rings!
    case 'saturn_rings_rotate': {
      const pR = minDim * 0.2;
      const tilt = -0.28 + Math.sin(globalSec * 0.5) * 0.05;
      const spinSpeed = 0.7 + triggerRamp * 2.1;
      const ringAngle = globalSec * spinSpeed;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      // Back half of Saturn rings
      for (let k = 0; k < 3; k++) {
        const rx = pR * (1.75 + k * 0.34);
        const ry = pR * (0.42 + k * 0.09);
        ctx.strokeStyle = k === 1 ? 'rgba(254, 240, 138, 0.85)' : 'rgba(148, 163, 184, 0.65)';
        ctx.lineWidth = k === 1 ? 8 : 5;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
      }

      // Shani Sphere with atmospheric bands
      const sphereGrad = ctx.createRadialGradient(-pR * 0.32, -pR * 0.28, pR * 0.08, 0, 0, pR);
      sphereGrad.addColorStop(0, '#E2E8F0');
      sphereGrad.addColorStop(0.45, '#6366F1');
      sphereGrad.addColorStop(0.85, '#1E1B4B');
      sphereGrad.addColorStop(1, '#090D1F');
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(0, 0, pR, 0, Math.PI * 2);
      ctx.fill();

      // Front half of Saturn rings + orbiting cosmic shimmer particles
      for (let k = 0; k < 3; k++) {
        const rx = pR * (1.75 + k * 0.34);
        const ry = pR * (0.42 + k * 0.09);
        ctx.strokeStyle = k === 1 ? 'rgba(254, 240, 138, 0.92)' : 'rgba(203, 213, 225, 0.78)';
        ctx.lineWidth = k === 1 ? 9 : 5;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
        ctx.stroke();

        // Orbiting ring sparkle
        const a = ringAngle + k * 2.1;
        const sx = Math.cos(a) * rx;
        const sy = Math.sin(a) * ry;
        if (Math.sin(a) >= -0.15) {
          ctx.fillStyle = '#FEF9C3';
          ctx.beginPath();
          ctx.arc(sx, sy, 4 + triggerRamp * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      break;
    }

    // 5. WALKER STOPS AT A WALL — full-frame dramatic silhouetted seeker strides forward and halts at a glowing cosmic barrier on trigger!
    case 'walker_stops_at_wall': {
      const groundY = height * (isPortrait ? 0.56 : 0.6);
      const wallX = width * 0.66;
      const walkApproach = clamp01(sceneProgress / Math.max(0.18, triggerStartNorm));
      const walkerX = width * 0.16 + easeOutCubic(walkApproach) * (wallX - width * 0.25);
      const isStopped = sceneProgress >= triggerStartNorm;
      const stride = isStopped ? 0 : Math.sin(globalSec * 8.5);
      const figH = minDim * (isPortrait ? 0.26 : 0.24);

      ctx.save();
      // Full-frame perspective road / ground line
      const roadGrad = ctx.createLinearGradient(0, groundY, 0, height);
      roadGrad.addColorStop(0, 'rgba(244, 63, 94, 0.16)');
      roadGrad.addColorStop(1, 'rgba(9, 11, 22, 0.85)');
      ctx.fillStyle = roadGrad;
      ctx.fillRect(0, groundY, width, height - groundY);
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(width, groundY);
      ctx.stroke();

      // Massive Towering Stone / Energy Wall Barrier
      const wallW = width * 0.1;
      const wallH = height * (isPortrait ? 0.34 : 0.38);
      const wallGrad = ctx.createLinearGradient(wallX, groundY - wallH, wallX + wallW, groundY);
      wallGrad.addColorStop(0, '#4C0519');
      wallGrad.addColorStop(0.5, '#881337');
      wallGrad.addColorStop(1, '#1F121A');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(wallX, groundY - wallH, wallW, wallH);
      ctx.strokeStyle = isStopped ? '#FB7185' : 'rgba(251, 113, 133, 0.55)';
      ctx.lineWidth = isStopped ? 4 : 2;
      ctx.strokeRect(wallX, groundY - wallH, wallW, wallH);

      // Shockwave pulse when walker stops at wall on trigger word
      if (isStopped && rawPostTrigger < 0.45) {
        const sp = rawPostTrigger / 0.45;
        ctx.strokeStyle = `rgba(251, 113, 133, ${(1 - sp).toFixed(2)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(wallX, groundY - figH * 0.55, minDim * (0.04 + sp * 0.22), Math.PI * 0.5, Math.PI * 1.5);
        ctx.stroke();
      }

      // Clean Editorial Silhouette Walker
      ctx.strokeStyle = '#FFFBEB';
      ctx.fillStyle = '#090D1A';
      ctx.lineWidth = Math.max(5, figH * 0.055);
      ctx.lineCap = 'round';
      const headY = groundY - figH * 0.88;
      ctx.beginPath();
      ctx.arc(walkerX, headY, figH * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Torso & Limbs
      ctx.beginPath();
      ctx.moveTo(walkerX, headY + figH * 0.12);
      ctx.lineTo(walkerX, groundY - figH * 0.36);
      // Legs
      ctx.moveTo(walkerX, groundY - figH * 0.36);
      ctx.lineTo(walkerX - stride * figH * 0.18 - figH * 0.05, groundY);
      ctx.moveTo(walkerX, groundY - figH * 0.36);
      ctx.lineTo(walkerX + stride * figH * 0.18 + figH * 0.06, groundY);
      // Arms (raised forward toward wall when stopped)
      ctx.moveTo(walkerX, headY + figH * 0.24);
      ctx.lineTo(
        walkerX + (isStopped ? figH * 0.26 : stride * figH * 0.16),
        headY + figH * (isStopped ? 0.22 : 0.44),
      );
      ctx.stroke();
      ctx.restore();
      break;
    }

    // 6. BLOCKED PATH OPENS — glowing golden gates part wide across the frame on trigger word, flooding light forward (zero inner box!)
    case 'blocked_path_opens': {
      const openAmt = easeInOutCubic(triggerProgress);
      const gateGap = width * (0.03 + openAmt * 0.58);
      const horizonY = height * (isPortrait ? 0.57 : 0.6);

      ctx.save();
      // Radiant golden sunrise path pouring through the opening gap
      const lightGrad = ctx.createRadialGradient(
        cx,
        horizonY - height * 0.16,
        minDim * 0.02,
        cx,
        horizonY - height * 0.14,
        minDim * (0.28 + openAmt * 0.7),
      );
      lightGrad.addColorStop(0, `rgba(254, 249, 195, ${(0.28 + openAmt * 0.72).toFixed(3)})`);
      lightGrad.addColorStop(0.4, `rgba(251, 191, 36, ${(0.2 + openAmt * 0.4).toFixed(3)})`);
      lightGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = lightGrad;
      ctx.fillRect(0, 0, width, height);

      // Perspective Golden Road Leading Forward
      ctx.fillStyle = `rgba(251, 191, 36, ${(0.14 + openAmt * 0.32).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx - gateGap * 0.22, horizonY - height * 0.14);
      ctx.lineTo(cx + gateGap * 0.22, horizonY - height * 0.14);
      ctx.lineTo(cx + width * 0.46, height);
      ctx.lineTo(cx - width * 0.46, height);
      ctx.closePath();
      ctx.fill();

      // Left & Right Parting Barrier Doors (clean full-frame sliding panels, no inner frame box behind them)
      const doorW = width * 0.36;
      const doorTop = height * (isPortrait ? 0.21 : 0.23);
      const doorH = height * (isPortrait ? 0.36 : 0.38);
      const doorFill = ctx.createLinearGradient(0, doorTop, 0, doorTop + doorH);
      doorFill.addColorStop(0, 'rgba(28, 20, 44, 0.92)');
      doorFill.addColorStop(1, 'rgba(14, 10, 26, 0.94)');
      ctx.fillStyle = doorFill;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 3.5;

      // Left Door
      ctx.fillRect(cx - gateGap * 0.5 - doorW, doorTop, doorW, doorH);
      ctx.strokeRect(cx - gateGap * 0.5 - doorW, doorTop, doorW, doorH);
      // Right Door
      ctx.fillRect(cx + gateGap * 0.5, doorTop, doorW, doorH);
      ctx.strokeRect(cx + gateGap * 0.5, doorTop, doorW, doorH);
      ctx.restore();
      break;
    }

    // 7. MANTRA MALA BEADS COUNT — large sweeping full-frame 108-bead Japa Mala whose glowing bead advances bead-by-bead on trigger!
    case 'mantra_mala_beads_count': {
      const ringR = minDim * 0.34;
      const beadCount = 36; // Visual full-ring representation with glowing Sumeru crown bead
      const activeBeadFloat =
        triggerProgress > 0 ? triggerProgress * 14 : sceneProgress * 2;
      const activeIdx = Math.floor(activeBeadFloat) % beadCount;

      ctx.save();
      ctx.translate(cx, cy);
      // Soft sacred thread ring
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < beadCount; i++) {
        const a = -Math.PI / 2 + (i / beadCount) * Math.PI * 2;
        const bx = Math.cos(a) * ringR;
        const by = Math.sin(a) * ringR;
        const isCurrent = i === activeIdx;
        const isCounted = i < activeIdx && triggerProgress > 0;
        const bR = isCurrent ? ringR * 0.088 : ringR * 0.056;

        if (isCurrent) {
          const halo = ctx.createRadialGradient(bx, by, 2, bx, by, bR * 3.4);
          halo.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
          halo.addColorStop(0.5, 'rgba(245, 158, 11, 0.48)');
          halo.addColorStop(1, 'transparent');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(bx, by, bR * 3.4, 0, Math.PI * 2);
          ctx.fill();
        }

        const beadGrad = ctx.createRadialGradient(bx - bR * 0.3, by - bR * 0.3, 1, bx, by, bR);
        beadGrad.addColorStop(0, isCurrent ? '#FFFBEB' : isCounted ? '#FDE68A' : '#B45309');
        beadGrad.addColorStop(1, isCurrent ? '#F59E0B' : '#451A03');
        ctx.fillStyle = beadGrad;
        ctx.beginPath();
        ctx.arc(bx, by, bR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Live Count Badge in center (no box border, pure luminous gold typography)
      const displayCount = Math.min(108, Math.max(1, Math.round(1 + triggerProgress * 107)));
      ctx.font = `800 ${Math.round(ringR * 0.42)}px 'Plus Jakarta Sans', sans-serif`;
      ctx.fillStyle = '#FEF3C7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(245, 158, 11, 0.75)';
      ctx.shadowBlur = 22;
      ctx.fillText(String(displayCount), 0, -ringR * 0.04);
      ctx.font = `700 ${Math.round(ringR * 0.14)}px 'Noto Sans Devanagari', sans-serif`;
      ctx.fillStyle = '#FBBF24';
      ctx.fillText('१०८ जाप', 0, ringR * 0.22);
      ctx.restore();
      break;
    }

    // 8. KALASH FILLS — large ornate golden Kalash fills up with shimmering liquid gold & rising ₹ coins on trigger!
    case 'kalash_fills': {
      const r = minDim * 0.34;
      const fillLevel = 0.14 + easeOutCubic(triggerProgress) * 0.86;

      ctx.save();
      ctx.translate(cx, cy + r * 0.06);

      // Radiant golden prosperity glow
      const halo = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.55);
      halo.addColorStop(0, `rgba(251, 191, 36, ${(0.22 + fillLevel * 0.35).toFixed(3)})`);
      halo.addColorStop(1, 'transparent');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
      ctx.fill();

      // Mango Leaves behind Kalash Rim
      ctx.fillStyle = '#15803D';
      for (const ang of [-0.65, -0.35, 0.35, 0.65]) {
        ctx.save();
        ctx.translate(0, -r * 0.38);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.24, r * 0.11, r * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Kalash Vessel Path (used for both outline & clipping the rising liquid gold!)
      const traceKalash = () => {
        ctx.beginPath();
        ctx.moveTo(-r * 0.28, -r * 0.42);
        ctx.lineTo(r * 0.28, -r * 0.42);
        ctx.quadraticCurveTo(r * 0.22, -r * 0.26, r * 0.48, -r * 0.04);
        ctx.quadraticCurveTo(r * 0.6, r * 0.38, r * 0.32, r * 0.62);
        ctx.lineTo(-r * 0.32, r * 0.62);
        ctx.quadraticCurveTo(-r * 0.6, r * 0.38, -r * 0.48, -r * 0.04);
        ctx.quadraticCurveTo(-r * 0.22, -r * 0.26, -r * 0.28, -r * 0.42);
        ctx.closePath();
      };

      // Dark metallic base
      traceKalash();
      ctx.fillStyle = 'rgba(69, 26, 3, 0.82)';
      ctx.fill();

      // Rising Shimmering Liquid Gold Fill clipped inside Kalash
      ctx.save();
      traceKalash();
      ctx.clip();
      const fillTopY = r * 0.62 - fillLevel * r * 1.04;
      const goldGrad = ctx.createLinearGradient(-r * 0.5, fillTopY, r * 0.5, r * 0.62);
      goldGrad.addColorStop(0, '#FEF08A');
      goldGrad.addColorStop(0.45, '#F59E0B');
      goldGrad.addColorStop(1, '#B45309');
      ctx.fillStyle = goldGrad;
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, r * 0.7);
      ctx.lineTo(-r * 0.7, fillTopY);
      const wave = Math.sin(globalSec * 6.5) * r * 0.03;
      ctx.quadraticCurveTo(0, fillTopY + wave, r * 0.7, fillTopY - wave);
      ctx.lineTo(r * 0.7, r * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Golden Vessel Stroke
      traceKalash();
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Overflowing Golden ₹ Coins cascading up once trigger activates
      for (let c = 0; c < 6; c++) {
        const coinPhase = ((globalSec * 0.75 + c * 0.21) % 1);
        const coinX = Math.sin(c * 2.1 + globalSec * 1.5) * r * 0.48;
        const coinY = -r * 0.46 - coinPhase * r * 0.58 * fillLevel;
        const coinR = r * 0.095;
        ctx.save();
        ctx.globalAlpha = Math.sin(coinPhase * Math.PI) * fillLevel;
        ctx.fillStyle = '#FBBF24';
        ctx.strokeStyle = '#FEF9C3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(coinX, coinY, coinR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#78350F';
        ctx.font = `800 ${Math.round(coinR * 1.25)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('₹', coinX, coinY + 1);
        ctx.restore();
      }
      ctx.restore();
      break;
    }
  }

  ctx.restore();
  return true;
}
