import type {
  BlueprintCharacterExpression,
  BlueprintCharacterSpec,
  BlueprintDialogueTurn,
  BlueprintExpressionMixSpec,
  BlueprintFacialExpression,
} from './mp4DirectorService';

/**
 * Six core modular moods supported independently on `eyes`, `eyebrows`, and `mouth`.
 * Legacy moods (`laughing`, `focused`, `confident`) remain fully supported and map cleanly.
 */
export const SIX_CORE_EXPRESSION_MOODS = [
  'neutral',
  'happy',
  'angry',
  'shocked',
  'sad',
  'suspicious',
] as const;

export type CoreExpressionMood = (typeof SIX_CORE_EXPRESSION_MOODS)[number];

export interface ResolvedExpressionMix {
  eyes: BlueprintFacialExpression;
  eyebrows: BlueprintFacialExpression;
  mouth: BlueprintFacialExpression;
  transitionSec: number;
  fromEyes?: BlueprintFacialExpression;
  fromEyebrows?: BlueprintFacialExpression;
  fromMouth?: BlueprintFacialExpression;
}

export interface ExpressionPartParams {
  /** Relative vertical eye scale multiplier (1 = default) */
  eyeOpenness: number;
  /** Subtle eyelid squint factor (0 = open, 1 = tight squint) */
  eyeSquint: number;
  /** Pupil/iris scale multiplier */
  pupilScale: number;
  /** Optional left/right eye asymmetry (-1..1, positive narrows left eye slightly) */
  eyeAsymmetry: number;
  /** Eyebrow vertical shift in character-local units (negative = raised) */
  browLift: number;
  /** Symmetric eyebrow angle in degrees (positive = angry inward slope) */
  browAngle: number;
  /** Eyebrow asymmetry (0 = symmetric, 1 = one raised / one furrowed) */
  browAsymmetry: number;
  /** Mouth smile/frown curvature (-1 = frown, +1 = wide smile) */
  mouthCurve: number;
  /** Mouth horizontal width multiplier */
  mouthWidth: number;
  /** Base mouth opening without active speech */
  mouthOpenBase: number;
  /** Sideways smirk offset (-1..1) */
  mouthSmirkShift: number;
}

export interface BlendedExpressionPose {
  eyesMood: BlueprintFacialExpression;
  eyebrowsMood: BlueprintFacialExpression;
  mouthMood: BlueprintFacialExpression;
  /** Raw 0..1 transition progress */
  transitionProgress: number;
  /** Overshoot `ease_out_back` curve value (may briefly exceed 1.0 around t=0.6..0.9) */
  easedProgress: number;
  /** Whether an overshoot transition is actively playing */
  isTransitioning: boolean;
  /** Relative scale factor applied smoothly to eyes during mood switch */
  eyesScaleY: number;
  /** Additive eyebrow lift in local units during transition */
  browLiftOffset: number;
  /** Additive eyebrow tilt in degrees during transition */
  browTiltOffsetDeg: number;
  /** Relative mouth horizontal scale during transition */
  mouthScaleX: number;
  /** Relative mouth vertical scale during transition */
  mouthScaleY: number;
  /** Blended numeric params for fine-grained rigs */
  eyesParams: ExpressionPartParams;
  eyebrowsParams: ExpressionPartParams;
  mouthParams: ExpressionPartParams;
}

const VALID_FACIAL_EXPRESSIONS = new Set<BlueprintFacialExpression>([
  'neutral',
  'happy',
  'angry',
  'shocked',
  'sad',
  'suspicious',
  'focused',
  'confident',
  'laughing',
]);

/**
 * Standard smooth overshoot easing (`ease_out_back`) used for expressive 0.15s–0.20s face transitions.
 */
export function easeOutBack(t: number): number {
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 1));
  if (x === 0) return 0;
  if (x === 1) return 1;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Clamps modular expression transition duration into the snappy studio window (0.15s–0.20s).
 */
export function clampExpressionTransitionSec(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0.18;
  return Number(Math.max(0.15, Math.min(0.2, value)).toFixed(3));
}

/**
 * Natural staggered auto-blink pulse centered around ~3.5s per character so dual/group casts
 * never blink in robotic unison. Stateless & zero-allocation (safe for mobile MP4 export).
 */
export function computeStaggeredBlinkAmount(
  globalSec: number,
  charIndex = 0,
  basePeriodSec = 3.5,
): number {
  const safeSec = Number.isFinite(globalSec) ? globalSec : 0;
  const safeIdx = Math.max(0, Math.floor(charIndex));
  const safeBase = Number.isFinite(basePeriodSec) ? Math.max(2.0, Math.min(6.0, basePeriodSec)) : 3.5;
  // Stagger period around ~3.5s: 3.35s, 3.60s, 3.85s (mean ≈ 3.60s)
  const period = safeBase - 0.15 + (safeIdx % 3) * 0.25;
  const blinkDuration = 0.16;
  const cycle = (((safeSec + 0.85 + safeIdx * 1.37) % period) + period) % period;
  return cycle < blinkDuration ? Math.sin((cycle / blinkDuration) * Math.PI) : 0;
}

/**
 * Normalizes any mood string / alias into a valid `BlueprintFacialExpression`.
 */
export function normalizeExpressionMood(
  raw: unknown,
  fallback: BlueprintFacialExpression = 'neutral',
): BlueprintFacialExpression {
  if (typeof raw !== 'string') return fallback;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!key) return fallback;
  if (VALID_FACIAL_EXPRESSIONS.has(key as BlueprintFacialExpression)) {
    return key as BlueprintFacialExpression;
  }
  if (key.includes('suspici') || key.includes('skeptic') || key.includes('doubt') || key.includes('side_eye') || key === 'wary' || key === 'squint') {
    return 'suspicious';
  }
  if (key.includes('laugh') || key.includes('giggle') || key.includes('chuckl')) {
    return 'laughing';
  }
  if (key.includes('shock') || key.includes('surpris') || key.includes('astonish') || key.includes('gasp')) {
    return 'shocked';
  }
  if (key.includes('angry') || key.includes('furious') || key.includes('mad') || key.includes('annoy') || key.includes('rage') || key === 'fierce') {
    return 'angry';
  }
  if (key.includes('sad') || key.includes('upset') || key.includes('cry') || key.includes('sorrow') || key.includes('grief') || key.includes('worried')) {
    return 'sad';
  }
  if (key.includes('focus') || key.includes('serious') || key.includes('determin') || key.includes('intense') || key.includes('think')) {
    return 'focused';
  }
  if (key.includes('confiden') || key.includes('proud') || key.includes('assured') || key === 'serene') {
    return 'confident';
  }
  if (key.includes('happy') || key.includes('smile') || key.includes('joy') || key.includes('cheer')) {
    return 'happy';
  }
  if (key === 'neutral' || key.includes('calm') || key === 'idle') {
    return 'neutral';
  }
  return fallback;
}

/**
 * Sanitizes an incoming `expressionMix` JSON object while enforcing backward compatibility.
 */
export function sanitizeExpressionMixSpec(raw: unknown): BlueprintExpressionMixSpec | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const parseOptMood = (v: unknown): BlueprintFacialExpression | undefined => {
    if (typeof v !== 'string' || !v.trim()) return undefined;
    const norm = normalizeExpressionMood(v, 'neutral');
    const rawKey = v.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (norm === 'neutral' && rawKey !== 'neutral' && !rawKey.includes('calm') && rawKey !== 'idle') {
      return undefined;
    }
    return norm;
  };
  const eyes = parseOptMood(rec.eyes);
  const eyebrows = parseOptMood(rec.eyebrows ?? rec.brows);
  const mouth = parseOptMood(rec.mouth);
  const fromEyes = parseOptMood(rec.fromEyes ?? rec.prevEyes);
  const fromEyebrows = parseOptMood(rec.fromEyebrows ?? rec.prevEyebrows ?? rec.fromBrows);
  const fromMouth = parseOptMood(rec.fromMouth ?? rec.prevMouth);
  const hasExplicitTransition =
    typeof rec.transitionSec === 'number' && Number.isFinite(rec.transitionSec);
  const transitionSec = hasExplicitTransition
    ? clampExpressionTransitionSec(rec.transitionSec as number)
    : undefined;

  if (!eyes && !eyebrows && !mouth && !fromEyes && !fromEyebrows && !fromMouth && transitionSec === undefined) {
    return undefined;
  }
  return {
    ...(eyes ? { eyes } : {}),
    ...(eyebrows ? { eyebrows } : {}),
    ...(mouth ? { mouth } : {}),
    ...(transitionSec !== undefined ? { transitionSec } : {}),
    ...(fromEyes ? { fromEyes } : {}),
    ...(fromEyebrows ? { fromEyebrows } : {}),
    ...(fromMouth ? { fromMouth } : {}),
  };
}

/**
 * Resolves the effective modular `eyes`, `eyebrows`, and `mouth` moods for any character.
 * When `spec.expressionMix` is omitted, all 3 parts inherit `facialExpression` or legacy `expression`.
 */
export function resolveModularExpressionMix(
  spec: Pick<BlueprintCharacterSpec, 'facialExpression' | 'expression' | 'expressionMix'>,
  legacyExpressionOverride?: BlueprintCharacterExpression,
): ResolvedExpressionMix {
  const baseMood = spec.facialExpression
    ? normalizeExpressionMood(spec.facialExpression, 'neutral')
    : normalizeExpressionMood(legacyExpressionOverride ?? spec.expression, 'neutral');
  const mix = spec.expressionMix;
  return {
    eyes: mix?.eyes ? normalizeExpressionMood(mix.eyes, baseMood) : baseMood,
    eyebrows: mix?.eyebrows ? normalizeExpressionMood(mix.eyebrows, baseMood) : baseMood,
    mouth: mix?.mouth ? normalizeExpressionMood(mix.mouth, baseMood) : baseMood,
    transitionSec: clampExpressionTransitionSec(mix?.transitionSec),
    ...(mix?.fromEyes ? { fromEyes: normalizeExpressionMood(mix.fromEyes, baseMood) } : {}),
    ...(mix?.fromEyebrows ? { fromEyebrows: normalizeExpressionMood(mix.fromEyebrows, baseMood) } : {}),
    ...(mix?.fromMouth ? { fromMouth: normalizeExpressionMood(mix.fromMouth, baseMood) } : {}),
  };
}

const PART_PARAMS_TABLE: Record<BlueprintFacialExpression, ExpressionPartParams> = {
  neutral: {
    eyeOpenness: 1.0,
    eyeSquint: 0,
    pupilScale: 1.0,
    eyeAsymmetry: 0,
    browLift: 0,
    browAngle: 0,
    browAsymmetry: 0,
    mouthCurve: 0.15,
    mouthWidth: 1.0,
    mouthOpenBase: 0,
    mouthSmirkShift: 0,
  },
  happy: {
    eyeOpenness: 0.94,
    eyeSquint: 0.18,
    pupilScale: 1.04,
    eyeAsymmetry: 0,
    browLift: -1.1,
    browAngle: -4,
    browAsymmetry: 0,
    mouthCurve: 0.95,
    mouthWidth: 1.14,
    mouthOpenBase: 0.05,
    mouthSmirkShift: 0,
  },
  angry: {
    eyeOpenness: 0.80,
    eyeSquint: 0.35,
    pupilScale: 0.90,
    eyeAsymmetry: 0,
    browLift: 1.9,
    browAngle: 16,
    browAsymmetry: 0,
    mouthCurve: -0.82,
    mouthWidth: 1.02,
    mouthOpenBase: 0.08,
    mouthSmirkShift: 0,
  },
  shocked: {
    eyeOpenness: 1.20,
    eyeSquint: 0,
    pupilScale: 0.72,
    eyeAsymmetry: 0,
    browLift: -2.8,
    browAngle: -10,
    browAsymmetry: 0,
    mouthCurve: 0,
    mouthWidth: 0.76,
    mouthOpenBase: 0.72,
    mouthSmirkShift: 0,
  },
  sad: {
    eyeOpenness: 0.86,
    eyeSquint: 0.16,
    pupilScale: 1.0,
    eyeAsymmetry: 0,
    browLift: 0.6,
    browAngle: -14,
    browAsymmetry: 0,
    mouthCurve: -0.78,
    mouthWidth: 0.92,
    mouthOpenBase: 0,
    mouthSmirkShift: 0,
  },
  suspicious: {
    eyeOpenness: 0.68,
    eyeSquint: 0.48,
    pupilScale: 0.92,
    eyeAsymmetry: 0.45,
    browLift: 0.9,
    browAngle: 8,
    browAsymmetry: 1.0,
    mouthCurve: -0.14,
    mouthWidth: 0.88,
    mouthOpenBase: 0,
    mouthSmirkShift: 0.55,
  },
  focused: {
    eyeOpenness: 0.88,
    eyeSquint: 0.24,
    pupilScale: 0.96,
    eyeAsymmetry: 0,
    browLift: 1.0,
    browAngle: 9,
    browAsymmetry: 0,
    mouthCurve: 0.02,
    mouthWidth: 0.96,
    mouthOpenBase: 0,
    mouthSmirkShift: 0,
  },
  confident: {
    eyeOpenness: 0.92,
    eyeSquint: 0.14,
    pupilScale: 1.0,
    eyeAsymmetry: 0.12,
    browLift: -0.7,
    browAngle: -2,
    browAsymmetry: 0.45,
    mouthCurve: 0.52,
    mouthWidth: 1.08,
    mouthOpenBase: 0,
    mouthSmirkShift: 0.42,
  },
  laughing: {
    eyeOpenness: 0.56,
    eyeSquint: 0.85,
    pupilScale: 1.0,
    eyeAsymmetry: 0,
    browLift: -1.8,
    browAngle: -6,
    browAsymmetry: 0,
    mouthCurve: 1.0,
    mouthWidth: 1.24,
    mouthOpenBase: 0.68,
    mouthSmirkShift: 0,
  },
};

export function getExpressionPartParams(mood: BlueprintFacialExpression): ExpressionPartParams {
  return PART_PARAMS_TABLE[mood] ?? PART_PARAMS_TABLE.neutral;
}

function lerpVal(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPartParams(
  from: ExpressionPartParams,
  to: ExpressionPartParams,
  t: number,
): ExpressionPartParams {
  return {
    eyeOpenness: lerpVal(from.eyeOpenness, to.eyeOpenness, t),
    eyeSquint: lerpVal(from.eyeSquint, to.eyeSquint, t),
    pupilScale: lerpVal(from.pupilScale, to.pupilScale, t),
    eyeAsymmetry: lerpVal(from.eyeAsymmetry, to.eyeAsymmetry, t),
    browLift: lerpVal(from.browLift, to.browLift, t),
    browAngle: lerpVal(from.browAngle, to.browAngle, t),
    browAsymmetry: lerpVal(from.browAsymmetry, to.browAsymmetry, t),
    mouthCurve: lerpVal(from.mouthCurve, to.mouthCurve, t),
    mouthWidth: lerpVal(from.mouthWidth, to.mouthWidth, t),
    mouthOpenBase: lerpVal(from.mouthOpenBase, to.mouthOpenBase, t),
    mouthSmirkShift: lerpVal(from.mouthSmirkShift, to.mouthSmirkShift, t),
  };
}

/**
 * Resolves the live blended pose between `fromMix` and `toMix` using `ease_out_back`
 * over `0.15s–0.20s`. Zero allocations outside returned value; safe at 60 FPS on mobile.
 */
export function resolveBlendedExpressionPose(opts: {
  fromMix?: Partial<ResolvedExpressionMix> | null;
  toMix: ResolvedExpressionMix;
  elapsedSec: number;
  transitionSec?: number;
}): BlendedExpressionPose {
  const { fromMix, toMix } = opts;
  const dur = clampExpressionTransitionSec(opts.transitionSec ?? toMix.transitionSec);
  const elapsed = Number.isFinite(opts.elapsedSec) ? Math.max(0, opts.elapsedSec) : dur;

  const srcEyes = fromMix?.eyes ?? toMix.fromEyes ?? toMix.eyes;
  const srcBrows = fromMix?.eyebrows ?? toMix.fromEyebrows ?? toMix.eyebrows;
  const srcMouth = fromMix?.mouth ?? toMix.fromMouth ?? toMix.mouth;

  const hasDelta =
    srcEyes !== toMix.eyes || srcBrows !== toMix.eyebrows || srcMouth !== toMix.mouth;

  if (!hasDelta || elapsed >= dur) {
    const eyesParams = getExpressionPartParams(toMix.eyes);
    const eyebrowsParams = getExpressionPartParams(toMix.eyebrows);
    const mouthParams = getExpressionPartParams(toMix.mouth);
    return {
      eyesMood: toMix.eyes,
      eyebrowsMood: toMix.eyebrows,
      mouthMood: toMix.mouth,
      transitionProgress: 1,
      easedProgress: 1,
      isTransitioning: false,
      eyesScaleY: 1,
      browLiftOffset: 0,
      browTiltOffsetDeg: 0,
      mouthScaleX: 1,
      mouthScaleY: 1,
      eyesParams,
      eyebrowsParams,
      mouthParams,
    };
  }

  const rawT = Math.max(0, Math.min(1, elapsed / dur));
  const eased = easeOutBack(rawT);

  const fromEyeP = getExpressionPartParams(srcEyes);
  const toEyeP = getExpressionPartParams(toMix.eyes);
  const fromBrowP = getExpressionPartParams(srcBrows);
  const toBrowP = getExpressionPartParams(toMix.eyebrows);
  const fromMouthP = getExpressionPartParams(srcMouth);
  const toMouthP = getExpressionPartParams(toMix.mouth);

  const eyesParams = lerpPartParams(fromEyeP, toEyeP, eased);
  const eyebrowsParams = lerpPartParams(fromBrowP, toBrowP, eased);
  const mouthParams = lerpPartParams(fromMouthP, toMouthP, eased);

  // Subtle overshoot ratios relative to target pose so discrete SVG/canvas feature shapes pop smoothly!
  const eyesScaleY = Math.max(
    0.55,
    Math.min(1.28, toEyeP.eyeOpenness > 0.05 ? eyesParams.eyeOpenness / toEyeP.eyeOpenness : 1),
  );
  const browLiftOffset = Math.max(-4.5, Math.min(4.5, eyebrowsParams.browLift - toBrowP.browLift));
  const browTiltOffsetDeg = Math.max(-22, Math.min(22, eyebrowsParams.browAngle - toBrowP.browAngle));
  const mouthScaleX = Math.max(
    0.72,
    Math.min(1.24, toMouthP.mouthWidth > 0.05 ? mouthParams.mouthWidth / toMouthP.mouthWidth : 1),
  );
  const overshootBounce = Math.max(0, eased - 1); // peaks around ~0.10
  const mouthScaleY = Math.max(0.76, Math.min(1.26, 0.90 + 0.10 * eased + overshootBounce * 0.42));

  return {
    eyesMood: rawT < 0.35 ? srcEyes : toMix.eyes,
    eyebrowsMood: rawT < 0.35 ? srcBrows : toMix.eyebrows,
    mouthMood: rawT < 0.35 ? srcMouth : toMix.mouth,
    transitionProgress: Number(rawT.toFixed(4)),
    easedProgress: Number(eased.toFixed(4)),
    isTransitioning: true,
    eyesScaleY: Number(eyesScaleY.toFixed(4)),
    browLiftOffset: Number(browLiftOffset.toFixed(3)),
    browTiltOffsetDeg: Number(browTiltOffsetDeg.toFixed(3)),
    mouthScaleX: Number(mouthScaleX.toFixed(4)),
    mouthScaleY: Number(mouthScaleY.toFixed(4)),
    eyesParams,
    eyebrowsParams,
    mouthParams,
  };
}

/**
 * Helper to derive a live `fromMix` -> `toMix` transition across `dialogueTurns[]` emotion shifts.
 */
export function applyDialogueTurnEmotionToMix(
  baseMix: ResolvedExpressionMix,
  activeTurn: Pick<BlueprintDialogueTurn, 'emotion'> | null | undefined,
  prevTurn: Pick<BlueprintDialogueTurn, 'emotion'> | null | undefined,
  hasExplicitCharacterMix: boolean,
): { fromMix: ResolvedExpressionMix; toMix: ResolvedExpressionMix } {
  const activeMood = activeTurn?.emotion
    ? normalizeExpressionMood(activeTurn.emotion, baseMix.eyes)
    : undefined;
  const prevMood = prevTurn?.emotion
    ? normalizeExpressionMood(prevTurn.emotion, baseMix.eyes)
    : undefined;

  if (!activeMood || hasExplicitCharacterMix) {
    return {
      fromMix: {
        ...baseMix,
        eyes: baseMix.fromEyes ?? baseMix.eyes,
        eyebrows: baseMix.fromEyebrows ?? baseMix.eyebrows,
        mouth: baseMix.fromMouth ?? baseMix.mouth,
      },
      toMix: baseMix,
    };
  }
  return {
    fromMix: {
      ...baseMix,
      eyes: prevMood ?? baseMix.fromEyes ?? baseMix.eyes,
      eyebrows: prevMood ?? baseMix.fromEyebrows ?? baseMix.eyebrows,
      mouth: prevMood ?? baseMix.fromMouth ?? baseMix.mouth,
    },
    toMix: {
      ...baseMix,
      eyes: activeMood,
      eyebrows: activeMood,
      mouth: activeMood,
    },
  };
}
