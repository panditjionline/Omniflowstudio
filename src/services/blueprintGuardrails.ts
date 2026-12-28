/**
 * Pure, DOM-free warning-only import & render guardrails for OmniFlow Studio.
 *
 * All functions here are additive and non-destructive:
 * - Never hard-reject JSON blueprints.
 * - Preserve full backward compatibility with omniflow-master-blueprint-v5 and brihaspati-cosmic-pro-v4.json.
 * - Never touch audio/TTS/SFX timing, captions, or user branding strings.
 */

export interface GuardrailRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GuardrailBounds {
  safeLeftX: number;
  safeRightX: number;
  safeTopY: number;
  safeBottomY: number;
}

export type LimbJointKind = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle';

const LIMB_ANGLE_BOUNDS_DEG: Record<LimbJointKind, [number, number]> = {
  shoulder: [-165, 165],
  elbow: [-145, 145],
  wrist: [-95, 95],
  hip: [-140, 140],
  knee: [-140, 140],
  ankle: [-70, 70],
};

const VALID_HAND_POSES = new Set([
  'relaxed',
  'open',
  'open_palm',
  'fist',
  'point',
  'pointing',
  'namaste',
  'prayer',
  'wave',
  'waving',
  'thumbs_up',
  'pinch',
  'pinch_explain',
  'grip',
  'hold',
  'bless',
  'blessing',
  'abhaya',
  'chin_mudra',
  'ok',
  'peace',
  'raise',
  'raised',
  'salute',
]);

/**
 * Guardrail 1A: Checks overlap between two rectangles with optional padding.
 */
export function guardrailRectsOverlap(
  a: GuardrailRect,
  b: GuardrailRect,
  pad = 4,
): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}

/**
 * Guardrail 1B: Gently nudges a badge/label/name-tag rectangle away from character
 * head/face obstacle boxes while clamping strictly inside safe canvas bounds.
 */
export function clampRectAwayFromBoxes(
  rect: GuardrailRect,
  avoidBoxes: readonly GuardrailRect[],
  bounds: GuardrailBounds,
  pad = 6,
): { x: number; y: number; shifted: boolean } {
  const minX = bounds.safeLeftX;
  const maxX = Math.max(minX, bounds.safeRightX - rect.w);
  const minY = bounds.safeTopY;
  const maxY = Math.max(minY, bounds.safeBottomY - rect.h);

  const clampX = (val: number) => Math.max(minX, Math.min(maxX, val));
  const clampY = (val: number) => Math.max(minY, Math.min(maxY, val));

  let x = clampX(rect.x);
  let y = clampY(rect.y);

  const hitsAny = (tx: number, ty: number) =>
    avoidBoxes.some((b) => guardrailRectsOverlap({ x: tx, y: ty, w: rect.w, h: rect.h }, b, pad));

  if (!hitsAny(x, y)) {
    return { x, y, shifted: Math.abs(x - rect.x) > 0.5 || Math.abs(y - rect.y) > 0.5 };
  }

  for (const obs of avoidBoxes) {
    if (!guardrailRectsOverlap({ x, y, w: rect.w, h: rect.h }, obs, pad)) continue;
    const candidates: Array<[number, number]> = [
      [x, clampY(obs.y - rect.h - pad)], // directly above head/face
      [x, clampY(obs.y + obs.h + pad)], // directly below head/face
      [clampX(obs.x - rect.w - pad), y], // left of face
      [clampX(obs.x + obs.w + pad), y], // right of face
      [clampX(obs.x - rect.w - pad), clampY(obs.y - rect.h - pad)],
      [clampX(obs.x + obs.w + pad), clampY(obs.y - rect.h - pad)],
    ];
    let best: [number, number] | null = null;
    let bestDist = Infinity;
    for (const [cx, cy] of candidates) {
      if (hitsAny(cx, cy)) continue;
      const dist = Math.hypot(cx - x, cy - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = [cx, cy];
      }
    }
    if (best) {
      x = best[0];
      y = best[1];
      break;
    }
  }

  return { x, y, shifted: Math.abs(x - rect.x) > 0.5 || Math.abs(y - rect.y) > 0.5 };
}

/**
 * Guardrail 1C: Computes a bottom brand-pill center Y that stays cleanly separated
 * below the bottom caption band and above the frame bottom edge.
 */
export function computeSafeFooterCenterY(params: {
  height: number;
  pillHeight: number;
  preferredCenterY: number;
  captionBottomY?: number;
  minGapPx?: number;
  bottomEdgeMarginPx?: number;
}): number {
  const {
    height,
    pillHeight,
    preferredCenterY,
    captionBottomY,
    minGapPx = 8,
    bottomEdgeMarginPx = 10,
  } = params;
  const maxCenterY = Math.max(pillHeight * 0.5, height - pillHeight * 0.5 - bottomEdgeMarginPx);
  const captionFloor =
    typeof captionBottomY === 'number' && Number.isFinite(captionBottomY) && captionBottomY > height * 0.55
      ? captionBottomY + minGapPx + pillHeight * 0.5
      : height * 0.885 + pillHeight * 0.5;
  const minCenterY = Math.min(maxCenterY, captionFloor);
  return Math.max(minCenterY, Math.min(maxCenterY, preferredCenterY));
}

const RAW_DEBUG_PILL_TEXT_RE =
  /^(?:example\s+animation|sample\s+animation|demo\s+animation|test\s+animation|debug\s*(?:mode|pill|overlay|label|tag|test|view)?|placeholder(?:\s+(?:pill|label|text|badge|tag))?|test\s*(?:pill|badge|label|tag|overlay)|lorem\s+ipsum(?:\s+.*)?|wip\s*(?:pill|label|tag)?|todo\s*:.*|\[debug\].*|\[test\].*)$/i;

const RAW_DEBUG_PILL_ID_RE =
  /(?:^|[_-])(debug_pill|debug_badge|debug_label|test_pill|test_badge|example_anim|example_animation|sample_pill|placeholder_pill|placeholder_badge)(?:$|[_-])/i;

/**
 * Guardrail 2A: Conservative matcher for raw debug/test pill labels (e.g. "example animation").
 * Intentionally avoids stripping legitimate content titles such as "Example of Karma".
 */
export function isRawDebugOrTestPill(text?: unknown, idOrName?: unknown): boolean {
  const t = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (t && RAW_DEBUG_PILL_TEXT_RE.test(t)) return true;
  const idStr = typeof idOrName === 'string' ? idOrName.trim() : '';
  if (idStr && RAW_DEBUG_PILL_ID_RE.test(idStr)) return true;
  return false;
}

/**
 * Guardrail 2B: Returns true only during final export when debug pills are not explicitly enabled.
 */
export function shouldHideDebugPillInExport(params: {
  isFinalExport?: boolean;
  allowDebugPills?: boolean;
  text?: unknown;
  idOrName?: unknown;
}): boolean {
  if (!params.isFinalExport || params.allowDebugPills === true) return false;
  return isRawDebugOrTestPill(params.text, params.idOrName);
}

/**
 * Guardrail 3A: Clamps individual limb/joint rotation angles into anatomically sane bounds.
 * Non-finite inputs return 0 cleanly.
 */
export function clampLimbAngleDeg(value: number, joint: LimbJointKind): { value: number; clamped: boolean } {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { value: 0, clamped: value !== 0 };
  }
  const [min, max] = LIMB_ANGLE_BOUNDS_DEG[joint];
  const next = Math.max(min, Math.min(max, value));
  return { value: next, clamped: Math.abs(next - value) > 0.001 };
}

/**
 * Guardrail 3B: Validates handPose strings and falls back softly to `'relaxed'` only for unrecognized values.
 */
export function sanitizeHandPoseGuardrail(
  handPose: unknown,
): { value: string | undefined; warned: boolean } {
  if (handPose === undefined || handPose === null || handPose === '') {
    return { value: undefined, warned: false };
  }
  if (typeof handPose !== 'string') {
    return { value: 'relaxed', warned: true };
  }
  const norm = handPose.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!norm || VALID_HAND_POSES.has(norm)) {
    return { value: norm || undefined, warned: false };
  }
  return { value: 'relaxed', warned: true };
}

/**
 * Guardrail 3C: Defaults pupil gaze toward the active speaker (for listeners) or camera (0)
 * whenever explicit `eyeLookX` is omitted, while strictly preserving authored gaze values.
 */
export function resolveDefaultSpeakerGazeX(params: {
  explicitEyeLookX?: number;
  isSideProfile?: boolean;
  isActiveSpeaker?: boolean;
  charX: number;
  speakerX?: number | null;
}): number {
  if (typeof params.explicitEyeLookX === 'number' && Number.isFinite(params.explicitEyeLookX)) {
    return Math.max(-1, Math.min(1, params.explicitEyeLookX));
  }
  if (params.isSideProfile) return 0.58;
  if (
    !params.isActiveSpeaker &&
    typeof params.speakerX === 'number' &&
    Number.isFinite(params.speakerX)
  ) {
    const dx = params.speakerX - params.charX;
    if (Math.abs(dx) > 24) {
      return dx > 0 ? 0.42 : -0.42;
    }
  }
  return 0;
}

/**
 * Guardrail 3D: Softly clamps non-floating grounded character foot Y onto the stage floor /
 * contact-shadow baseline without lifting characters into the sky or clipping beneath captions.
 */
export function clampGroundedFootBaselineY(params: {
  rawFootY: number;
  floorY: number;
  height: number;
  hideCaption?: boolean;
  isFloating?: boolean;
}): { footY: number; clamped: boolean } {
  const { rawFootY, floorY, height, hideCaption = false, isFloating = false } = params;
  if (isFloating || !Number.isFinite(rawFootY) || !Number.isFinite(height) || height <= 0) {
    return { footY: rawFootY, clamped: false };
  }
  const safeMinY = Math.max(height * 0.28, Math.min(floorY - height * 0.22, height * 0.52));
  const safeMaxY = hideCaption ? height * 0.90 : height * 0.84;
  const clampedY = Math.max(safeMinY, Math.min(safeMaxY, rawFootY));
  return { footY: clampedY, clamped: Math.abs(clampedY - rawFootY) > 0.5 };
}

export interface Soft3dPropFallbackSpec {
  apply: boolean;
  category: 'enemy' | 'weather' | 'prop' | 'none';
  gradientSheen: boolean;
  rimArc: boolean;
  contactShadow: boolean;
}

const ENEMY_PROP_RE =
  /\b(enemy|villain|demon|asura|rakshasa|monster|boss|goblin|zombie|ghost|slime|minion|villain_orb|skull|shadow_beast|dragon_enemy)\b/i;
const WEATHER_PROP_RE =
  /\b(cloud|clouds|storm|rain|raindrop|snow|snowflake|fog|mist|haze|thunder|lightning|wind|tornado|cyclone|weather|sun_disc|moon_disc)\b/i;
const LOW_DETAIL_PROP_RE =
  /\b(orb|sphere|ball|rock|stone|boulder|crate|box|barrel|block|cube|pillar|column|shield|potion|coin|gem|crystal|egg|pot|jar|vase|bomb|barrel|log|bush|hedge|cactus|lantern|lamp|vase|drum|altar|pedestal)\b/i;

/**
 * Guardrail 4: Identifies low-detail props, enemies, or weather shapes so the renderer can apply
 * a subtle soft-3D fallback (layered gradient sheen, upper-left rim arc, and grounded contact shadow)
 * without altering authored high-detail artwork or adding contact shadows to sky/weather/held shapes.
 */
export function classifyLowDetailPropFallback(prop: {
  id?: string;
  propId?: string;
  type?: string;
  kind?: string;
  label?: string;
  customShapes?: unknown[];
  shapes?: unknown[];
  isFloating?: boolean;
  floating?: boolean;
  attachedSocket?: string;
  fillGradient?: unknown;
  gradient?: unknown;
}): Soft3dPropFallbackSpec {
  const ident = `${prop.id || ''} ${prop.propId || ''} ${prop.type || ''} ${prop.kind || ''} ${prop.label || ''}`
    .replace(/[_-]+/g, ' ')
    .trim();
  const shapeList = Array.isArray(prop.customShapes)
    ? prop.customShapes
    : Array.isArray(prop.shapes)
      ? prop.shapes
      : [];
  const shapeCount = shapeList.length;

  // High-detail custom props (>= 5 layered shapes) or already carrying explicit gradients keep their authored look.
  const hasExplicitGradient = Boolean(prop.fillGradient || prop.gradient);
  if (shapeCount >= 5) {
    return { apply: false, category: 'none', gradientSheen: false, rimArc: false, contactShadow: false };
  }

  const isAttached = Boolean(prop.attachedSocket);
  const isAirborne = Boolean(prop.isFloating || prop.floating || isAttached);

  if (ENEMY_PROP_RE.test(ident)) {
    return {
      apply: true,
      category: 'enemy',
      gradientSheen: !hasExplicitGradient,
      rimArc: true,
      contactShadow: !isAirborne,
    };
  }
  if (WEATHER_PROP_RE.test(ident)) {
    return {
      apply: true,
      category: 'weather',
      gradientSheen: !hasExplicitGradient,
      rimArc: true,
      contactShadow: false, // weather/clouds never cast hard ground shadow under themselves
    };
  }
  if ((shapeCount > 0 && shapeCount <= 3 && !hasExplicitGradient) || LOW_DETAIL_PROP_RE.test(ident)) {
    return {
      apply: true,
      category: 'prop',
      gradientSheen: !hasExplicitGradient,
      rimArc: true,
      contactShadow: !isAirborne,
    };
  }
  return { apply: false, category: 'none', gradientSheen: false, rimArc: false, contactShadow: false };
}

/**
 * Warning-only import audit: inspects normalized storyboard shots and emits concise,
 * actionable warnings for debug pills, badge/head overlaps, grounding/pose bounds, and
 * low-detail props/enemies/weather shapes. NEVER rejects or mutates the document.
 */
export function collectBlueprintImportGuardrailWarnings(doc: {
  scenes?: Array<{
    customAnim?: {
      blueprintShot?: {
        hideCaption?: boolean;
        backgroundShapes?: Array<{
          id?: string;
          name?: string;
          kind?: string;
          type?: string;
          text?: string;
          x?: number;
          y?: number;
          layer?: string;
        }>;
        characters?: Array<{
          id?: string;
          characterId?: string;
          name?: string;
          y?: number;
          floating?: boolean;
          isFloating?: boolean;
          handPose?: string;
          shoulderAngle?: number;
          elbowAngle?: number;
          wristAngle?: number;
          kneeAngle?: number;
          namePillPosition?: string;
        }>;
        props?: Array<{
          id?: string;
          propId?: string;
          type?: string;
          kind?: string;
          label?: string;
          customShapes?: unknown[];
          shapes?: unknown[];
          floating?: boolean;
          isFloating?: boolean;
          fillGradient?: unknown;
          gradient?: unknown;
        }>;
      };
    };
  }>;
}): string[] {
  const warnings: string[] = [];
  const scenes = Array.isArray(doc?.scenes) ? doc.scenes : [];

  for (let sIdx = 0; sIdx < scenes.length; sIdx++) {
    const bp = scenes[sIdx]?.customAnim?.blueprintShot;
    if (!bp) continue;
    const tag = `Shot #${sIdx + 1}`;

    const chars = Array.isArray(bp.characters) ? bp.characters : [];
    const bgShapes = Array.isArray(bp.backgroundShapes) ? bp.backgroundShapes : [];
    const props = Array.isArray(bp.props) ? bp.props : [];

    // 1. Badges/labels near character head/face regions & 2. raw debug/test pills
    for (const sh of bgShapes) {
      if (!sh || typeof sh !== 'object') continue;
      const k = String(sh.kind ?? sh.type ?? '').toLowerCase();
      if (k !== 'badge' && k !== 'text') continue;
      const txt = typeof sh.text === 'string' ? sh.text.trim() : '';
      if (isRawDebugOrTestPill(txt, sh.id || sh.name)) {
        warnings.push(
          `${tag}: raw debug/test pill "${txt || sh.id || sh.name}" detected — it will be hidden during final export unless allowDebugPills is enabled.`,
        );
      }
      if (typeof sh.y === 'number' && Number.isFinite(sh.y)) {
        const ny = Math.abs(sh.y) > 1.5 ? sh.y / 100 : sh.y;
        if (ny >= 0.44 && ny <= 0.66 && chars.length > 0 && k === 'badge') {
          warnings.push(
            `${tag}: badge "${txt.slice(0, 24) || sh.id || 'unnamed'}" is positioned near the character head/face band (y=${ny.toFixed(2)}) — renderer will clamp it clear of faces.`,
          );
        }
      }
    }

    // 3. Foot grounding, limb/hand pose bounds
    for (const ch of chars) {
      if (!ch || typeof ch !== 'object') continue;
      const cName = ch.name || ch.characterId || ch.id || 'character';
      const isFloating = Boolean(ch.floating || ch.isFloating);
      if (!isFloating && typeof ch.y === 'number' && Number.isFinite(ch.y)) {
        const ny = Math.abs(ch.y) > 1.5 ? ch.y / 100 : ch.y;
        if (ny < 0.25 || ny > 0.96) {
          warnings.push(
            `${tag}: grounded character "${cName}" has unusual vertical anchor y=${ny.toFixed(2)} — renderer will clamp feet to the floor/contact-shadow baseline.`,
          );
        }
      }
      const handCheck = sanitizeHandPoseGuardrail(ch.handPose);
      if (handCheck.warned) {
        warnings.push(
          `${tag}: character "${cName}" uses unrecognized handPose "${String(ch.handPose)}" — defaulting softly to "relaxed".`,
        );
      }
      const joints: Array<[LimbJointKind, number | undefined]> = [
        ['shoulder', ch.shoulderAngle],
        ['elbow', ch.elbowAngle],
        ['wrist', ch.wristAngle],
        ['knee', ch.kneeAngle],
      ];
      for (const [jName, jVal] of joints) {
        if (typeof jVal === 'number' && Number.isFinite(jVal)) {
          if (clampLimbAngleDeg(jVal, jName).clamped) {
            warnings.push(
              `${tag}: character "${cName}" ${jName}Angle=${jVal}° exceeds sane rig bounds — renderer will clamp it safely.`,
            );
          }
        }
      }
    }

    // 4. Low-detail props/enemies/weather soft-3D fallback hint
    let lowDetailCount = 0;
    for (const prop of props) {
      if (!prop || typeof prop !== 'object') continue;
      if (classifyLowDetailPropFallback(prop).apply) {
        lowDetailCount++;
      }
    }
    if (lowDetailCount > 0) {
      warnings.push(
        `${tag}: ${lowDetailCount} low-detail prop/enemy/weather shape(s) detected — soft-3D gradient/rim-arc/contact-shadow fallback will apply automatically.`,
      );
    }
  }

  return Array.from(new Set(warnings));
}
