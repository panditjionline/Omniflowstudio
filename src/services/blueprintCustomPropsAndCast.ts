/**
 * OmniFlow Blueprint Custom Props & Parametric Cast Helper (60 FPS Zero-Allocation Canvas)
 *
 * Modular helper extracted cleanly from `blueprint2dSceneEngine.ts` providing:
 * 1. Full-scale real-world props, vehicles, & architecture (`car`, `suv`, `bike`, `doorway`,
 *    `house`, `table`, `bed`, `shop_counter`, `tree`) supporting `scale` 0.3–3.5 and dual-pass
 *    depth layering (`behind_character` interior/back + `front_overlay` exterior/door/cutout)
 *    so characters can realistically sit inside vehicles or walk through doorways.
 * 2. Full JSON-driven character customization (`ageGroup`, `bodyBuild`, `skinTone` presets/hex,
 *    `hairStyle` including `medium`/`turban`, `outfitType` including uniforms/ethnic/fantasy,
 *    `topColor`/`bottomColor`/`accentColor`, `headgear`, `eyewear`, `heldProp`) while keeping
 *    Vedic Acharya (`role: "sage"`) attire 100% untouched.
 */

import type {
  BlueprintBodyBuild,
  BlueprintCharacterAppearance,
  BlueprintCharacterSpec,
  BlueprintEyewearType,
  BlueprintHairStyle,
  BlueprintHeadgearType,
  BlueprintHeldPropType,
  BlueprintOutfitType,
  BlueprintPropLayer,
  BlueprintPropSpec,
  BlueprintPropType,
  BlueprintSkinTonePreset,
} from './mp4DirectorService';
import {
  createVolumetricDirectionalFill,
  drawWheelContactShadow,
  sanitizeUniversalBlueprintColor,
  withAlpha,
  type VolumetricShadingOptions,
} from './blueprintCinematicFx';

export const SKIN_TONE_PRESETS: Record<BlueprintSkinTonePreset, string> = {
  fair: '#FCE0CB',
  wheatish: '#F5C7A5',
  medium: '#E6B08A',
  tan: '#C88B62',
  dark: '#8A5638',
};

export function resolveUniversalCharacterColor(raw: string | undefined): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  return sanitizeUniversalBlueprintColor(raw, false);
}

export function resolveSkinToneColor(raw: string | undefined, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  // Direct CSS numeric/hex color formats first (hex, rgb/rgba, hsl/hsla)
  if (
    /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed) ||
    /^(?:rgb|rgba|hsl|hsla)\([^()]+\)$/i.test(trimmed)
  ) {
    const valid = sanitizeUniversalBlueprintColor(trimmed, false);
    if (valid) return valid;
  }
  // Named skin tone presets (`fair`, `wheatish`, `medium`, `tan`, `dark`) before generic named colors
  const key = trimmed.toLowerCase().replace(/[\s-]+/g, '_') as BlueprintSkinTonePreset;
  if (key in SKIN_TONE_PRESETS) return SKIN_TONE_PRESETS[key];
  // Any valid W3C CSS named color or artistic alias (e.g. peachpuff, bisque, sienna, peru, ivory, coral, crimson, etc.)
  const cssNamed = sanitizeUniversalBlueprintColor(trimmed, false);
  if (cssNamed) return cssNamed;
  if (
    key.includes('fair') ||
    key.includes('light') ||
    key.includes('pale') ||
    key.includes('ivory') ||
    key.includes('porcelain') ||
    key.includes('rose')
  ) {
    return SKIN_TONE_PRESETS.fair;
  }
  if (key.includes('peach') || key.includes('wheat') || key.includes('warm')) {
    return SKIN_TONE_PRESETS.wheatish;
  }
  if (key.includes('med') || key.includes('olive') || key.includes('golden')) {
    return SKIN_TONE_PRESETS.medium;
  }
  if (key.includes('tan') || key.includes('bronze') || key.includes('brown')) {
    return SKIN_TONE_PRESETS.tan;
  }
  if (key.includes('dark') || key.includes('deep') || key.includes('ebony')) {
    return SKIN_TONE_PRESETS.dark;
  }
  return fallback;
}

function safePropCanvasColor(raw: string | undefined, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  return sanitizeUniversalBlueprintColor(raw, false) || fallback;
}

export function getBodyBuildWidthMultiplier(build: BlueprintBodyBuild | undefined): number {
  switch (build) {
    case 'slim':
      return 0.80;
    case 'athletic':
      return 1.16;
    case 'heavy':
      return 1.36;
    case 'average':
    default:
      return 1.0;
  }
}

export function getAgeHeightMultiplier(
  ageGroup: BlueprintCharacterAppearance['ageGroup'],
): number {
  switch (ageGroup) {
    case 'child':
      return 0.82;
    case 'teen':
      return 0.92;
    case 'youth':
      return 0.97;
    case 'elder':
      return 0.98;
    case 'adult':
    default:
      return 1.0;
  }
}

export interface ResolvedCharacterCustomAppearance {
  ageGroup?: BlueprintCharacterAppearance['ageGroup'];
  bodyBuild?: BlueprintBodyBuild;
  skinTone?: string;
  hairStyle?: BlueprintHairStyle;
  hairColor?: string;
  beardStyle?: BlueprintCharacterAppearance['beardStyle'];
  outfitType?: BlueprintOutfitType;
  topColor?: string;
  bottomColor?: string;
  accentColor?: string;
  shoeColor?: string;
  headgear?: BlueprintHeadgearType;
  eyewear?: BlueprintEyewearType;
  heldProp?: BlueprintHeldPropType;
  /** True when skinTone was explicitly specified on spec or appearance (vs fallback) */
  hasExplicitSkinTone: boolean;
  /** True when topColor or outfitColor was explicitly specified (vs fallback) */
  hasExplicitOutfitColor: boolean;
  /** True when bottomColor was explicitly specified (vs fallback) */
  hasExplicitBottomColor: boolean;
  /** True when hairColor was explicitly specified (vs fallback) */
  hasExplicitHairColor: boolean;
  /** True when accentColor was explicitly specified (vs fallback) */
  hasExplicitAccentColor: boolean;
  /** True when shoeColor was explicitly specified (vs fallback) */
  hasExplicitShoeColor: boolean;
}

/**
 * Merges convenient top-level character fields and nested `character.appearance` into one unified config.
 * Supports all valid CSS color formats (hex, rgb/rgba, hsl/hsla, named CSS colors) and preserves
 * explicit vs fallback flags for universal character color harmonization.
 */
export function resolveCharacterCustomAppearance(
  spec: BlueprintCharacterSpec,
): ResolvedCharacterCustomAppearance {
  const ap = spec.appearance;
  const rawSkin = spec.skinTone ?? ap?.skinTone;
  const resolvedSkin = rawSkin ? resolveSkinToneColor(rawSkin, '') || undefined : undefined;
  const resolvedHair = resolveUniversalCharacterColor(spec.hairColor ?? ap?.hairColor);
  const resolvedTop = resolveUniversalCharacterColor(
    spec.topColor ?? ap?.topColor ?? spec.primaryColor ?? ap?.primaryColor ?? spec.outfitColor,
  );
  const resolvedBottom = resolveUniversalCharacterColor(spec.bottomColor ?? ap?.bottomColor);
  const resolvedAccent = resolveUniversalCharacterColor(
    spec.accentColor ?? ap?.accentColor ?? spec.auraColor ?? ap?.auraColor,
  );
  const resolvedShoe = resolveUniversalCharacterColor(spec.shoeColor ?? ap?.shoeColor);
  const rawBuild = String(spec.bodyBuild ?? ap?.bodyBuild ?? spec.build ?? ap?.build ?? '')
    .trim()
    .toLowerCase();
  const mappedBodyBuild: BlueprintBodyBuild | undefined =
    rawBuild === 'muscular' || rawBuild === 'athletic'
      ? 'athletic'
      : rawBuild === 'slender' || rawBuild === 'slim'
        ? 'slim'
        : rawBuild === 'heavy'
          ? 'heavy'
          : rawBuild === 'average'
            ? 'average'
            : undefined;
  const resolvedAgeGroup =
    spec.ageGroup ?? ap?.ageGroup ?? (rawBuild === 'child' ? ('child' as const) : undefined);
  return {
    ageGroup: resolvedAgeGroup,
    bodyBuild: mappedBodyBuild,
    skinTone: resolvedSkin,
    hairStyle: spec.hairStyle ?? ap?.hairStyle,
    hairColor: resolvedHair,
    beardStyle: spec.beardStyle ?? ap?.beardStyle,
    outfitType: (spec.outfitType ?? ap?.outfitType ?? spec.outfitStyle ?? ap?.outfitStyle) as BlueprintOutfitType | undefined,
    topColor: resolvedTop,
    bottomColor: resolvedBottom,
    accentColor: resolvedAccent,
    shoeColor: resolvedShoe,
    headgear: spec.headgear ?? ap?.headgear,
    eyewear: spec.eyewear ?? ap?.eyewear,
    heldProp: spec.heldProp ?? ap?.heldProp,
    hasExplicitSkinTone: Boolean(resolvedSkin),
    hasExplicitOutfitColor: Boolean(resolvedTop),
    hasExplicitBottomColor: Boolean(resolvedBottom),
    hasExplicitHairColor: Boolean(resolvedHair),
    hasExplicitAccentColor: Boolean(resolvedAccent),
    hasExplicitShoeColor: Boolean(resolvedShoe),
  };
}

/**
 * Identifies large architectural / vehicle / furniture props that should anchor cleanly
 * to the ground line (`footY`) and render multi-part realistic geometry at scales up to 3.5.
 */
const LARGE_GROUND_PROP_TYPES = new Set<BlueprintPropType>([
  'car',
  'suv',
  'bike',
  'doorway',
  'house',
  'table',
  'bed',
  'shop_counter',
  'tree',
  'rock',
  'mountain',
  'castle',
]);

const AIRBORNE_DEFAULT_PROP_TYPES = new Set<BlueprintPropType>([
  'bird',
  'rocket',
  'sparkles',
  'moon_phase',
  'star_icon',
  'lightbulb',
  'surya_yantra',
]);

/**
 * Returns true ONLY when a prop is intentionally floating/levitating in mid-air
 * (explicit `floating: true`, `gravity: false`, sky `fromY`/`toY` travel in 0.05..0.55,
 * top corner HUD slot, or naturally airborne icon types like bird/rocket/sparkles).
 */
export function isPropIntentionallyFloating(prop: BlueprintPropSpec): boolean {
  if (prop.floating === true) return true;
  if (prop.gravity === false) return true;
  if (prop.gravity === true) return false;
  const isLargeGroundedProp = LARGE_GROUND_PROP_TYPES.has(prop.type);
  const effFromY = prop.fromY ?? prop.motionPath?.fromY;
  const effToY = prop.toY ?? prop.motionPath?.toY;
  const hasSkyTravel =
    (typeof effFromY === 'number' && Number.isFinite(effFromY) && effFromY > 0 && effFromY <= 0.55) ||
    (typeof effToY === 'number' && Number.isFinite(effToY) && effToY > 0 && effToY <= 0.55);
  if (!isLargeGroundedProp && hasSkyTravel) return true;
  if (!isLargeGroundedProp && (prop.position === 'top_left' || prop.position === 'top_right')) return true;
  if (AIRBORNE_DEFAULT_PROP_TYPES.has(prop.type)) return true;
  return false;
}

export function isLargeScaleGroundProp(prop: BlueprintPropSpec): boolean {
  if (prop.attachTo) return false;
  if (
    (prop.customShapes && prop.customShapes.length > 0) ||
    Boolean(prop.views?.front?.length || prop.views?.side?.length || prop.views?.back?.length)
  ) {
    return false;
  }
  // Parametric themed/colored trees route cleanly through parametric vector synthesis in drawBlueprintProp2D
  if (prop.type === 'tree' && (prop.theme || prop.color)) {
    return false;
  }
  if (isPropIntentionallyFloating(prop)) return false;
  if (
    prop.type === 'suv' ||
    prop.type === 'bike' ||
    prop.type === 'doorway' ||
    prop.type === 'house' ||
    prop.type === 'table' ||
    prop.type === 'bed' ||
    prop.type === 'shop_counter' ||
    prop.type === 'rock' ||
    prop.type === 'mountain' ||
    prop.type === 'castle' ||
    prop.type === 'tree' ||
    prop.type === 'car'
  ) {
    return true;
  }
  return LARGE_GROUND_PROP_TYPES.has(prop.type);
}

const GROUNDED_SURFACE_PROP_TYPES = new Set<BlueprintPropType>([
  'diya',
  'plant',
  'gift_box',
  'trophy',
  'copper_lota',
  'rock',
  'mountain',
]);

/**
 * Identifies floor/pedestal props (diya, plant, gift_box, trophy, custom grounded objects)
 * that rest cleanly on a floor surface unless explicitly marked `floating: true` or `attachTo`.
 */
export function isGroundedSurfaceProp(prop: BlueprintPropSpec): boolean {
  if (prop.attachTo) return false;
  if (isPropIntentionallyFloating(prop)) return false;
  if (prop.customShapes && prop.customShapes.length > 0) {
    // Ground custom props by default unless authored explicitly in the upper sky (y <= 0.52)
    if (typeof prop.y === 'number' && Number.isFinite(prop.y) && prop.y > 0 && prop.y <= 0.52) {
      return false;
    }
    return true;
  }
  return GROUNDED_SURFACE_PROP_TYPES.has(prop.type);
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export interface LargeScalePropDrawParams {
  x: number;
  groundY: number;
  unitSize: number;
  prop: BlueprintPropSpec;
  pass: BlueprintPropLayer;
  globalSec: number;
  accent: string;
  metallic: string;
  /** Optional travel direction (+1 = facing/moving right, -1 = facing/moving left) */
  travelDir?: 1 | -1;
  /** Optional displacement-synced wheel rotation in radians */
  wheelSpinRad?: number;
  /** True when the prop is actively translating across the frame */
  isMoving?: boolean;
  /** Optional procedural volumetric 2.5D shading options (only active when renderMode === 'volumetric_25d') */
  volumetricOpts?: VolumetricShadingOptions;
}

/**
 * Renders full-scale real-world vehicles, doors, buildings, furniture, and trees anchored cleanly
 * on `groundY` (footY). Supports dual-pass layering:
 *  - `behind_character`: draws back structure (car cabin interior/seats, open doorway back,
 *    house facade, table/bed/counter back, tree trunk/foliage).
 *  - `front_overlay`: draws foreground occluders (car lower body/doors/roof pillars/wheels with
 *    transparent window cutout so a seated character is genuinely visible INSIDE the car;
 *    doorway front jamb; shop counter front lip; desk front).
 */
export function drawLargeScaleProp2D(
  ctx: CanvasRenderingContext2D,
  params: LargeScalePropDrawParams,
): void {
  const {
    x,
    groundY,
    unitSize,
    prop,
    pass,
    globalSec,
    accent,
    metallic,
    travelDir = 1,
    wheelSpinRad,
    isMoving = false,
    volumetricOpts,
  } = params;
  const clampedScale = Math.max(0, Math.min(3.5, prop.scale ?? 1.0));
  const scaleXMul =
    typeof prop.scaleX === 'number' && Number.isFinite(prop.scaleX) ? Math.max(0, Math.min(10, prop.scaleX)) : 1;
  const scaleYMul =
    typeof prop.scaleY === 'number' && Number.isFinite(prop.scaleY) ? Math.max(0, Math.min(10, prop.scaleY)) : 1;
  if (clampedScale * scaleXMul <= 0.01 || clampedScale * scaleYMul <= 0.01) return;
  const bodyColor = prop.accentColor || accent || '#2563EB';
  const trimColor = prop.secondaryColor || metallic || '#E2E8F0';
  const s = (unitSize * clampedScale) / 130; // normalized unit where 1.0 ~ 130px base
  const rotDeg =
    typeof prop.rotationDeg === 'number' && Number.isFinite(prop.rotationDeg)
      ? prop.rotationDeg
      : 0;
  const isVehicle = prop.type === 'car' || prop.type === 'suv' || prop.type === 'bike';

  ctx.save();
  ctx.translate(x, groundY);
  if (Math.abs(rotDeg) > 0.01) {
    ctx.rotate((rotDeg * Math.PI) / 180);
  }
  ctx.scale((isVehicle ? s * travelDir : s) * scaleXMul, s * scaleYMul);

  switch (prop.type) {
    case 'car':
    case 'suv': {
      const isSuv = prop.type === 'suv';
      const bodyW = isSuv ? 196 : 188;
      const halfW = bodyW * 0.5;
      const wheelR = isSuv ? 22 : 19;
      const wheelY = -wheelR;
      const chassisBottom = -16;
      const beltY = isSuv ? -66 : -58;
      const roofY = isSuv ? -112 : -100;
      const wheelSpin =
        typeof wheelSpinRad === 'number' && Number.isFinite(wheelSpinRad)
          ? wheelSpinRad
          : isMoving
            ? globalSec * 5.2
            : 0;
      const idleBounce = isMoving
        ? Math.sin(globalSec * 13.5) * 1.35 + Math.sin(globalSec * 27.0) * 0.25
        : Math.sin(globalSec * 6.8) * 0.35;
      const idlePitch = isMoving ? Math.sin(globalSec * 13.5 + 0.6) * 0.0085 : 0;

      if (pass === 'behind_character') {
        // Unified ground shadow is rendered once flush beneath tires by the scene pass
        // Subtle road-motion speed dashes trailing behind moving vehicles
        if (isMoving) {
          ctx.save();
          ctx.strokeStyle = 'rgba(248, 250, 252, 0.34)';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          const dashPhase = (globalSec * 120) % 44;
          for (let i = 0; i < 3; i++) {
            const dy = -12 - i * 24;
            const dxStart = -halfW - 14 - ((dashPhase + i * 17) % 36);
            const dashLen = 22 + (i % 2) * 12;
            ctx.beginPath();
            ctx.moveTo(dxStart, dy);
            ctx.lineTo(dxStart - dashLen, dy);
            ctx.stroke();
          }
          ctx.restore();
        }

        ctx.save();
        ctx.translate(0, idleBounce);
        if (Math.abs(idlePitch) > 0.0005) ctx.rotate(idlePitch);
        // Dark interior cabin cavity (visible behind seated character through windows)
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.moveTo(-halfW * 0.72, beltY + 6);
        ctx.bezierCurveTo(-halfW * (isSuv ? 0.68 : 0.60), roofY + 12, -halfW * (isSuv ? 0.62 : 0.50), roofY + 3, -halfW * (isSuv ? 0.56 : 0.42), roofY + 3);
        ctx.lineTo(halfW * (isSuv ? 0.48 : 0.36), roofY + 3);
        ctx.bezierCurveTo(halfW * (isSuv ? 0.56 : 0.50), roofY + 4, halfW * 0.64, beltY - 6, halfW * 0.68, beltY + 6);
        ctx.closePath();
        ctx.fill();

        // Car interior seats & headrests
        ctx.fillStyle = '#334155';
        roundedRectPath(ctx, -38, beltY - 26, 24, 34, 6);
        ctx.fill();
        roundedRectPath(ctx, -34, beltY - 37, 16, 12, 4);
        ctx.fill();
        roundedRectPath(ctx, 10, beltY - 26, 24, 34, 6);
        ctx.fill();
        roundedRectPath(ctx, 14, beltY - 37, 16, 12, 4);
        ctx.fill();

        // Back window glass sky tint
        const cabinGlassGrad = ctx.createLinearGradient(0, roofY + 6, 0, beltY);
        cabinGlassGrad.addColorStop(0, 'rgba(186, 230, 253, 0.24)');
        cabinGlassGrad.addColorStop(1, 'rgba(30, 41, 59, 0.22)');
        ctx.fillStyle = cabinGlassGrad;
        ctx.beginPath();
        ctx.moveTo(-halfW * 0.66, beltY);
        ctx.lineTo(-halfW * (isSuv ? 0.55 : 0.42), roofY + 8);
        ctx.lineTo(halfW * (isSuv ? 0.46 : 0.35), roofY + 8);
        ctx.lineTo(halfW * 0.62, beltY);
        ctx.closePath();
        ctx.fill();

        // Steering wheel visible on right/driver side
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(42, beltY - 8, 9, 13, -0.35, 0, Math.PI * 2);
        ctx.stroke();

        // If NOT paired with a front_overlay pass (e.g., character stands in front of car),
        // draw the full exterior car right here so single-layer `car` props still look 100% complete!
        if (prop.layer !== 'front_overlay') {
          drawVehicleExteriorBody(ctx, {
            halfW,
            wheelR,
            wheelY,
            chassisBottom,
            beltY,
            roofY,
            bodyColor,
            trimColor,
            isSuv,
            openDoor: Boolean(prop.openDoor),
            wheelSpin,
            transparentWindow: false,
            volumetricOpts,
          });
        }
        ctx.restore();
      } else {
        // `front_overlay` pass: exterior lower door, roof frame, pillars, & wheels with OPEN WINDOW cutout
        // so the character drawn in the middle pass is genuinely seated inside the cabin!
        ctx.save();
        ctx.translate(0, idleBounce);
        if (Math.abs(idlePitch) > 0.0005) ctx.rotate(idlePitch);
        drawVehicleExteriorBody(ctx, {
          halfW,
          wheelR,
          wheelY,
          chassisBottom,
          beltY,
          roofY,
          bodyColor,
          trimColor,
          isSuv,
          openDoor: Boolean(prop.openDoor),
          wheelSpin,
          transparentWindow: true,
          volumetricOpts,
        });
        ctx.restore();
      }
      break;
    }

    case 'bike': {
      const wheelR = 23;
      const rearX = -44;
      const frontX = 46;
      const wheelY = -wheelR;
      const bikeWheelSpin =
        typeof wheelSpinRad === 'number' && Number.isFinite(wheelSpinRad)
          ? wheelSpinRad
          : isMoving
            ? globalSec * 6.4
            : 0;
      const bikeBounce = isMoving ? Math.sin(globalSec * 15.0) * 1.25 : 0;
      const bikePitch = isMoving ? Math.sin(globalSec * 15.0 + 0.55) * 0.011 : 0;
      const safeBikeColor = safePropCanvasColor(bodyColor, '#E11D48');

      if (pass === 'behind_character') {
        // Unified ground shadow is rendered once by the scene pass
        // Subtle road-motion dashes when bike is riding
        if (isMoving) {
          ctx.save();
          ctx.strokeStyle = 'rgba(248, 250, 252, 0.36)';
          ctx.lineWidth = 2.1;
          ctx.lineCap = 'round';
          const dashPhase = (globalSec * 135) % 40;
          for (let i = 0; i < 3; i++) {
            const dy = -10 - i * 18;
            const dxStart = rearX - wheelR - 10 - ((dashPhase + i * 14) % 32);
            ctx.beginPath();
            ctx.moveTo(dxStart, dy);
            ctx.lineTo(dxStart - (18 + (i % 2) * 10), dy);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Wheels (rear & front) with alloy rims, brake rotors & displacement-synced rotating spokes
        for (const wx of [rearX, frontX]) {
          // Tire tread ring
          const tireGrad = ctx.createRadialGradient(wx - 4, wheelY - 4, wheelR * 0.4, wx, wheelY, wheelR);
          tireGrad.addColorStop(0, '#334155');
          tireGrad.addColorStop(0.7, '#0F172A');
          tireGrad.addColorStop(1, '#020617');
          ctx.fillStyle = tireGrad;
          ctx.beginPath();
          ctx.arc(wx, wheelY, wheelR, 0, Math.PI * 2);
          ctx.fill();
          // Outer metallic rim lip
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.arc(wx, wheelY, wheelR * 0.66, 0, Math.PI * 2);
          ctx.stroke();
          // Inner brake rotor disc
          ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.beginPath();
          ctx.arc(wx, wheelY, wheelR * 0.36, 0, Math.PI * 2);
          ctx.fill();
          // 6 rotating sculpted spokes (mirror-corrected via 2D transform determinant so Left->Right spins CW and Right->Left spins CCW)
          const bikeTf = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
          const mirrorSpinSign = bikeTf && bikeTf.a * bikeTf.d - bikeTf.b * bikeTf.c < 0 ? -1 : 1;
          ctx.save();
          ctx.translate(wx, wheelY);
          ctx.rotate(bikeWheelSpin * mirrorSpinSign);
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1.8;
          for (let sp = 0; sp < 6; sp++) {
            const a = (sp * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * wheelR * 0.64, Math.sin(a) * wheelR * 0.64);
            ctx.stroke();
          }
          ctx.restore();
          // Brake caliper accent
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(wx + (wx === frontX ? -5.5 : 5.5), wheelY - 4.5, 2.8, 0, Math.PI * 2);
          ctx.fill();
          // Center axle hub
          ctx.fillStyle = '#F8FAFC';
          ctx.beginPath();
          ctx.arc(wx, wheelY, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#1E293B';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.save();
        ctx.translate(0, bikeBounce);
        if (Math.abs(bikePitch) > 0.0005) ctx.rotate(bikePitch);

        // Rear swingarm & tubular steel trellis chassis frame
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(rearX, wheelY);
        ctx.lineTo(-10, -28);
        ctx.lineTo(24, -56);
        ctx.lineTo(14, -26);
        ctx.lineTo(-10, -28);
        ctx.stroke();

        // Rear mono-shock spring accent
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-26, -30);
        ctx.lineTo(-12, -46);
        ctx.stroke();

        // Finned metallic engine block & crankcase
        const engGrad = ctx.createLinearGradient(-16, -42, 16, -16);
        engGrad.addColorStop(0, '#64748B');
        engGrad.addColorStop(0.5, '#334155');
        engGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = engGrad;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-16, -38);
        ctx.lineTo(14, -40);
        ctx.quadraticCurveTo(20, -28, 13, -17);
        ctx.lineTo(-14, -17);
        ctx.quadraticCurveTo(-20, -26, -16, -38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Cooling fins
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.lineWidth = 1.1;
        for (let fi = 0; fi < 4; fi++) {
          ctx.beginPath();
          ctx.moveTo(-12, -35 + fi * 3.8);
          ctx.lineTo(10, -36 + fi * 3.8);
          ctx.stroke();
        }

        // Angled chrome exhaust pipe & muffler canister
        const exhGrad = ctx.createLinearGradient(-56, -24, -10, -18);
        exhGrad.addColorStop(0, '#F8FAFC');
        exhGrad.addColorStop(0.55, '#94A3B8');
        exhGrad.addColorStop(1, '#475569');
        ctx.strokeStyle = exhGrad;
        ctx.lineWidth = 5.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(8, -20);
        ctx.quadraticCurveTo(-10, -16, -26, -20);
        ctx.lineTo(-54, -27);
        ctx.stroke();
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(-54, -27, 2.4, 0, Math.PI * 2);
        ctx.stroke();

        // Sleek rear tail cowl + red LED taillight
        const tailGrad = ctx.createLinearGradient(-56, -62, -24, -44);
        tailGrad.addColorStop(0, safeBikeColor);
        tailGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(-22, -48);
        ctx.bezierCurveTo(-34, -56, -46, -59, -56, -56);
        ctx.quadraticCurveTo(-48, -46, -26, -42);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.ellipse(-54, -54.5, 4.2, 2.2, -0.25, 0, Math.PI * 2);
        ctx.fill();

        // Contoured stepped leather saddle
        const seatGrad = ctx.createLinearGradient(0, -60, 0, -44);
        seatGrad.addColorStop(0, '#334155');
        seatGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = seatGrad;
        ctx.beginPath();
        ctx.moveTo(-42, -55);
        ctx.quadraticCurveTo(-24, -54, -14, -49);
        ctx.quadraticCurveTo(-4, -46, 0, -49);
        ctx.lineTo(-4, -43);
        ctx.quadraticCurveTo(-22, -43, -44, -48);
        ctx.closePath();
        ctx.fill();

        // Sculpted Bezier sport/cruiser fuel tank with multi-stop metallic gradient & specular sheen
        const tankGrad = ctx.createLinearGradient(-4, -66, 26, -38);
        tankGrad.addColorStop(0, '#FFFFFF');
        tankGrad.addColorStop(0.18, safeBikeColor);
        tankGrad.addColorStop(0.75, safeBikeColor);
        tankGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = tankGrad;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(-6, -49);
        ctx.bezierCurveTo(-2, -62, 16, -68, 30, -58);
        ctx.bezierCurveTo(35, -52, 31, -42, 20, -40);
        ctx.bezierCurveTo(10, -39, 0, -42, -6, -49);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Specular tank shoulder ribbon
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(2, -56);
        ctx.quadraticCurveTo(14, -61, 25, -55);
        ctx.stroke();

        // Dual telescopic front forks & sporty handlebar + tinted mini windscreen
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(frontX, wheelY);
        ctx.lineTo(28, -74);
        ctx.stroke();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(28, -74);
        ctx.lineTo(17, -77);
        ctx.stroke();
        // Tinted aerodynamic mini windscreen cowl
        const cowlGrad = ctx.createLinearGradient(28, -82, 44, -60);
        cowlGrad.addColorStop(0, 'rgba(186, 230, 253, 0.62)');
        cowlGrad.addColorStop(1, 'rgba(15, 23, 42, 0.84)');
        ctx.fillStyle = cowlGrad;
        ctx.beginPath();
        ctx.moveTo(29, -76);
        ctx.quadraticCurveTo(40, -79, 44, -67);
        ctx.lineTo(35, -62);
        ctx.closePath();
        ctx.fill();

        // Glowing LED headlight + volumetric light beam cone
        const bikeBeamGrad = ctx.createLinearGradient(44, -64, 96, -54);
        bikeBeamGrad.addColorStop(0, 'rgba(254, 249, 195, 0.36)');
        bikeBeamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
        ctx.fillStyle = bikeBeamGrad;
        ctx.beginPath();
        ctx.moveTo(43, -68);
        ctx.lineTo(98, -80);
        ctx.lineTo(98, -42);
        ctx.lineTo(43, -59);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#FEF9C3';
        ctx.beginPath();
        ctx.ellipse(42, -64, 6.2, 4.6, -0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(43, -64.5, 3.2, 2.2, -0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Front overlay: sculpted front fender & fork lower in front of rider's knee
        ctx.save();
        ctx.translate(0, bikeBounce);
        if (Math.abs(bikePitch) > 0.0005) ctx.rotate(bikePitch);
        ctx.strokeStyle = safeBikeColor;
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(frontX, wheelY, wheelR + 4.5, Math.PI * 1.04, Math.PI * 1.72);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(frontX, wheelY, wheelR + 5.8, Math.PI * 1.18, Math.PI * 1.55);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'doorway': {
      const doorW = 86;
      const doorH = 156;
      if (pass === 'behind_character') {
        // Outer wooden/architectural wall surround
        ctx.fillStyle = '#475569';
        roundedRectPath(ctx, -doorW * 0.58, -doorH - 12, doorW * 1.16, doorH + 12, 6);
        ctx.fill();
        // Inner room/hallway depth
        const innerGrad = ctx.createLinearGradient(0, -doorH, 0, 0);
        innerGrad.addColorStop(0, '#0F172A');
        innerGrad.addColorStop(1, '#1E293B');
        ctx.fillStyle = innerGrad;
        ctx.fillRect(-doorW * 0.44, -doorH, doorW * 0.88, doorH);
        // Open door leaf swung inward or closed door panel
        if (prop.openDoor !== false) {
          ctx.fillStyle = bodyColor;
          ctx.beginPath();
          ctx.moveTo(-doorW * 0.44, -doorH);
          ctx.lineTo(-doorW * 0.14, -doorH + 12);
          ctx.lineTo(-doorW * 0.14, -10);
          ctx.lineTo(-doorW * 0.44, 0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
          ctx.lineWidth = 2;
          ctx.stroke();
          // Brass doorknob
          ctx.fillStyle = '#FBBF24';
          ctx.beginPath();
          ctx.arc(-doorW * 0.2, -doorH * 0.46, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = bodyColor;
          ctx.fillRect(-doorW * 0.44, -doorH, doorW * 0.88, doorH);
          ctx.fillStyle = '#FBBF24';
          ctx.beginPath();
          ctx.arc(doorW * 0.28, -doorH * 0.46, 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Front jamb frame molding framing character walking through
        ctx.strokeStyle = trimColor;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(-doorW * 0.48, 0);
        ctx.lineTo(-doorW * 0.48, -doorH - 4);
        ctx.lineTo(doorW * 0.48, -doorH - 4);
        ctx.lineTo(doorW * 0.48, 0);
        ctx.stroke();
      }
      break;
    }

    case 'house': {
      if (pass === 'behind_character') {
        const w = 166;
        const h = 112;
        // Brick chimney rising beside gable roof
        ctx.fillStyle = '#7C2D12';
        ctx.fillRect(w * 0.20, -h - 46, 20, 38);
        ctx.fillStyle = '#475569';
        roundedRectPath(ctx, w * 0.18, -h - 50, 24, 7, 2);
        ctx.fill();

        // Main house stucco gradient facade
        const wallGrad = ctx.createLinearGradient(0, -h, 0, 0);
        wallGrad.addColorStop(0, '#FFFBEB');
        wallGrad.addColorStop(0.65, '#F1F5F9');
        wallGrad.addColorStop(1, '#CBD5E1');
        ctx.fillStyle = wallGrad;
        roundedRectPath(ctx, -w * 0.5, -h, w, h, 4);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        // Stone plinth & eave shadow trim
        ctx.fillStyle = '#64748B';
        ctx.fillRect(-w * 0.5 + 1, -11, w - 2, 11);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
        ctx.fillRect(-w * 0.5 + 1, -h, w - 2, 9);

        // Pitched tiled roof with slate sheen gradient
        const roofGrad = ctx.createLinearGradient(-w * 0.3, -h - 56, w * 0.3, -h + 4);
        roofGrad.addColorStop(0, bodyColor === accent ? '#B91C1C' : bodyColor);
        roofGrad.addColorStop(1, '#1E293B');
        ctx.fillStyle = roofGrad;
        ctx.beginPath();
        ctx.moveTo(-w * 0.58, -h + 4);
        ctx.lineTo(0, -h - 56);
        ctx.lineTo(w * 0.58, -h + 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-w * 0.51, -h + 1);
        ctx.lineTo(0, -h - 51);
        ctx.stroke();

        // Cobblestone doorstep & paneled wooden front door
        ctx.fillStyle = '#94A3B8';
        roundedRectPath(ctx, -24, -5, 48, 5, 2);
        ctx.fill();
        const doorGrad = ctx.createLinearGradient(0, -64, 0, -4);
        doorGrad.addColorStop(0, '#92400E');
        doorGrad.addColorStop(1, '#451A03');
        ctx.fillStyle = doorGrad;
        roundedRectPath(ctx, -18, -64, 36, 60, 4);
        ctx.fill();
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.lineWidth = 1.2;
        roundedRectPath(ctx, -12, -57, 24, 20, 2);
        ctx.stroke();
        ctx.fillStyle = '#FBBF24';
        ctx.beginPath();
        ctx.arc(10, -31, 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Lit warm windows with sills & mullions
        for (const wx of [-62, 32]) {
          const winGrad = ctx.createLinearGradient(wx, -86, wx + 30, -58);
          winGrad.addColorStop(0, '#FEF08A');
          winGrad.addColorStop(1, '#F59E0B');
          ctx.fillStyle = winGrad;
          roundedRectPath(ctx, wx, -86, 30, 28, 3);
          ctx.fill();
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(wx + 15, -86);
          ctx.lineTo(wx + 15, -58);
          ctx.moveTo(wx, -72);
          ctx.lineTo(wx + 30, -72);
          ctx.stroke();
          ctx.fillStyle = '#475569';
          roundedRectPath(ctx, wx - 3, -58, 36, 5, 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'table': {
      const w = 138;
      const h = 58;
      const woodTop = bodyColor === accent ? '#B45309' : bodyColor;
      if (pass === 'behind_character') {
        // Tapered wooden legs & under-apron shadow
        ctx.fillStyle = '#5C260A';
        roundedRectPath(ctx, -w * 0.45, -h + 2, w * 0.90, 9, 2);
        ctx.fill();
        for (const lx of [-w * 0.44, w * 0.44 - 9]) {
          ctx.fillStyle = '#78350F';
          ctx.beginPath();
          ctx.moveTo(lx, -h + 4);
          ctx.lineTo(lx + 9, -h + 4);
          ctx.lineTo(lx + 7.5, 0);
          ctx.lineTo(lx + 1.5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#451A03';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        // Rich walnut beveled tabletop with subtle specular ridge
        const topGrad = ctx.createLinearGradient(-w * 0.5, -h - 10, w * 0.5, -h + 5);
        topGrad.addColorStop(0, '#D97706');
        topGrad.addColorStop(0.5, woodTop);
        topGrad.addColorStop(1, '#78350F');
        ctx.fillStyle = topGrad;
        roundedRectPath(ctx, -w * 0.5, -h - 10, w, 15, 4);
        ctx.fill();
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.34)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-w * 0.46, -h - 7.5);
        ctx.lineTo(w * 0.46, -h - 7.5);
        ctx.stroke();
      } else {
        // Front lip overlay for characters seated behind desk/table
        const frontGrad = ctx.createLinearGradient(0, -h - 8, 0, -h + 5);
        frontGrad.addColorStop(0, bodyColor === accent ? '#B45309' : bodyColor);
        frontGrad.addColorStop(1, '#78350F');
        ctx.fillStyle = frontGrad;
        roundedRectPath(ctx, -w * 0.5, -h - 8, w, 13, 3);
        ctx.fill();
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = '#78350F';
        ctx.fillRect(-w * 0.44, -h + 4, 8, h - 4);
        ctx.fillRect(w * 0.44 - 8, -h + 4, 8, h - 4);
      }
      break;
    }

    case 'bed': {
      const w = 162;
      if (pass === 'behind_character') {
        // Wooden headboard & frame
        ctx.fillStyle = '#78350F';
        roundedRectPath(ctx, -w * 0.5, -72, 14, 72, 4);
        ctx.fill();
        roundedRectPath(ctx, w * 0.5 - 12, -48, 12, 48, 3);
        ctx.fill();
        ctx.fillRect(-w * 0.5, -24, w, 16);
        // Mattress
        ctx.fillStyle = '#F8FAFC';
        roundedRectPath(ctx, -w * 0.42, -40, w * 0.84, 20, 5);
        ctx.fill();
        // Pillow
        ctx.fillStyle = '#E2E8F0';
        roundedRectPath(ctx, -w * 0.40, -52, 34, 15, 7);
        ctx.fill();
        // Blanket
        ctx.fillStyle = bodyColor;
        roundedRectPath(ctx, -w * 0.14, -42, w * 0.56, 26, 6);
        ctx.fill();
      } else {
        // Front blanket fold when character is tucked in bed
        ctx.fillStyle = bodyColor;
        roundedRectPath(ctx, -w * 0.14, -38, w * 0.56, 24, 5);
        ctx.fill();
      }
      break;
    }

    case 'shop_counter': {
      const w = 166;
      const h = 68;
      if (pass === 'behind_character') {
        ctx.fillStyle = '#334155';
        roundedRectPath(ctx, -w * 0.48, -h, w * 0.96, h, 4);
        ctx.fill();
      } else {
        // Front counter facade + polished top + glass display panel
        ctx.fillStyle = bodyColor;
        roundedRectPath(ctx, -w * 0.48, -h, w * 0.96, h, 5);
        ctx.fill();
        ctx.fillStyle = '#E2E8F0';
        roundedRectPath(ctx, -w * 0.52, -h - 9, w * 1.04, 11, 3);
        ctx.fill();
        // Glass showcase inset
        ctx.fillStyle = 'rgba(186, 230, 253, 0.32)';
        roundedRectPath(ctx, -w * 0.38, -h + 10, w * 0.76, 28, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      break;
    }

    case 'tree': {
      if (pass === 'behind_character') {
        const sway = Math.sin(globalSec * 1.6) * 2.5;
        // Textured trunk & roots with warm storybook shading
        if (volumetricOpts?.enabled) {
          ctx.fillStyle = createVolumetricDirectionalFill(ctx, {
            baseColor: '#78350F',
            x: -17,
            y: -92,
            w: 34,
            h: 93,
            lightDir: volumetricOpts.lightDir,
          });
        } else {
          const trunkGrad = ctx.createLinearGradient(-16, -50, 16, -50);
          trunkGrad.addColorStop(0, '#5C2B0E');
          trunkGrad.addColorStop(0.58, '#854D27');
          trunkGrad.addColorStop(1, '#451A03');
          ctx.fillStyle = trunkGrad;
        }
        ctx.beginPath();
        ctx.moveTo(-17, 1);
        ctx.quadraticCurveTo(-10, -40, -9, -92);
        ctx.lineTo(9, -92);
        ctx.quadraticCurveTo(10, -40, 17, 1);
        ctx.closePath();
        ctx.fill();
        if (volumetricOpts?.enabled) {
          const blobs: Array<[number, number, number, string]> = [
            [-34 + sway * 0.5, -104, 36, '#14532D'],
            [34 + sway * 0.5, -102, 34, '#14532D'],
            [sway, -132, 44, '#15803D'],
            [-22 + sway * 0.7, -120, 32, '#16A34A'],
            [24 + sway * 0.7, -116, 30, '#15803D'],
            [sway * 0.85, -140, 38, '#22C55E'],
          ];
          for (const [bx, by, br, col] of blobs) {
            ctx.fillStyle = createVolumetricDirectionalFill(ctx, {
              baseColor: col,
              x: bx - br,
              y: by - br,
              w: br * 2,
              h: br * 2,
              lightDir: volumetricOpts.lightDir,
              isSpherical: true,
            });
            ctx.beginPath();
            ctx.arc(bx, by, br, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Layered lush 2.5D canopy clusters (deep shadow base -> mid emerald -> sunlit rim)
          ctx.fillStyle = '#14532D';
          ctx.beginPath();
          ctx.arc(-34 + sway * 0.5, -104, 36, 0, Math.PI * 2);
          ctx.arc(34 + sway * 0.5, -102, 34, 0, Math.PI * 2);
          ctx.arc(sway, -132, 44, 0, Math.PI * 2);
          ctx.fill();
          const midCanopy = ctx.createLinearGradient(0, -172, 0, -82);
          midCanopy.addColorStop(0, '#22C55E');
          midCanopy.addColorStop(0.65, '#15803D');
          midCanopy.addColorStop(1, '#14532D');
          ctx.fillStyle = midCanopy;
          ctx.beginPath();
          ctx.arc(-22 + sway * 0.7, -120, 32, 0, Math.PI * 2);
          ctx.arc(24 + sway * 0.7, -116, 30, 0, Math.PI * 2);
          ctx.arc(sway * 0.85, -140, 38, 0, Math.PI * 2);
          ctx.fill();
        }
        // Sunlit upper-left foliage rim highlight
        ctx.fillStyle = 'rgba(134, 239, 172, 0.34)';
        ctx.beginPath();
        ctx.arc(-18 + sway * 0.9, -146, 20, 0, Math.PI * 2);
        ctx.arc(10 + sway * 0.9, -152, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'rock': {
      if (pass === 'behind_character') {
        // Multi-faceted 2.5D storybook granite boulder anchored flush at groundY (y = 0)
        const baseColor = safePropCanvasColor(prop.accentColor, '#64748B');
        const rockGrad = ctx.createLinearGradient(-72, -88, 68, 2);
        rockGrad.addColorStop(0, '#94A3B8');
        rockGrad.addColorStop(0.45, baseColor);
        rockGrad.addColorStop(1, '#334155');
        ctx.fillStyle = rockGrad;
        ctx.beginPath();
        ctx.moveTo(-78, 0);
        ctx.lineTo(-68, -44);
        ctx.lineTo(-34, -78);
        ctx.lineTo(14, -84);
        ctx.lineTo(58, -54);
        ctx.lineTo(78, 0);
        ctx.closePath();
        ctx.fill();
        // Deep shadow facet (right/lower slope)
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.beginPath();
        ctx.moveTo(14, -84);
        ctx.lineTo(58, -54);
        ctx.lineTo(78, 0);
        ctx.lineTo(6, 0);
        ctx.lineTo(18, -42);
        ctx.closePath();
        ctx.fill();
        // Sunlit warm ridge highlight (upper-left facet)
        ctx.fillStyle = 'rgba(241, 245, 249, 0.26)';
        ctx.beginPath();
        ctx.moveTo(-68, -44);
        ctx.lineTo(-34, -78);
        ctx.lineTo(14, -84);
        ctx.lineTo(-6, -46);
        ctx.lineTo(-42, -32);
        ctx.closePath();
        ctx.fill();
        // Secondary side stone tucked flush on ground
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.moveTo(-94, 0);
        ctx.lineTo(-82, -26);
        ctx.lineTo(-52, -32);
        ctx.lineTo(-36, 0);
        ctx.closePath();
        ctx.fill();
        // Soft moss accents along sunlit crevice
        ctx.fillStyle = 'rgba(34, 197, 94, 0.34)';
        ctx.beginPath();
        ctx.ellipse(-28, -56, 16, 5, -0.25, 0, Math.PI * 2);
        ctx.fill();
        // Clean crisp storybook contour
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-78, 0);
        ctx.lineTo(-68, -44);
        ctx.lineTo(-34, -78);
        ctx.lineTo(14, -84);
        ctx.lineTo(58, -54);
        ctx.lineTo(78, 0);
        ctx.stroke();
      }
      break;
    }

    case 'mountain': {
      if (pass === 'behind_character') {
        // Grand 2.5D storybook twin mountain peaks anchored flush at groundY (y = 0)
        const backGrad = ctx.createLinearGradient(0, -138, 0, 0);
        backGrad.addColorStop(0, '#64748B');
        backGrad.addColorStop(0.55, '#475569');
        backGrad.addColorStop(1, '#334155');
        ctx.fillStyle = backGrad;
        ctx.beginPath();
        ctx.moveTo(-36, 0);
        ctx.lineTo(44, -124);
        ctx.lineTo(126, 0);
        ctx.closePath();
        ctx.fill();
        // Main hero mountain with sunlit left face and deep slate right shadow
        const mainGrad = ctx.createLinearGradient(-122, -166, 76, 0);
        mainGrad.addColorStop(0, '#64748B');
        mainGrad.addColorStop(0.5, '#475569');
        mainGrad.addColorStop(1, '#1E293B');
        ctx.fillStyle = mainGrad;
        ctx.beginPath();
        ctx.moveTo(-124, 0);
        ctx.lineTo(-20, -162);
        ctx.lineTo(82, 0);
        ctx.closePath();
        ctx.fill();
        // Shadowed right slope
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.beginPath();
        ctx.moveTo(-20, -162);
        ctx.lineTo(82, 0);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-10, -78);
        ctx.closePath();
        ctx.fill();
        // Snow-capped summits with gentle golden rim glow
        const snowGrad = ctx.createLinearGradient(-20, -162, -20, -104);
        snowGrad.addColorStop(0, '#FFFFFF');
        snowGrad.addColorStop(1, '#DBEAFE');
        ctx.fillStyle = snowGrad;
        ctx.beginPath();
        ctx.moveTo(-20, -162);
        ctx.lineTo(-48, -116);
        ctx.lineTo(-28, -124);
        ctx.lineTo(-14, -110);
        ctx.lineTo(12, -118);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(44, -124);
        ctx.lineTo(24, -90);
        ctx.lineTo(44, -98);
        ctx.lineTo(64, -90);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'castle': {
      if (pass === 'behind_character') {
        const stoneGrad = ctx.createLinearGradient(0, -150, 0, 0);
        stoneGrad.addColorStop(0, '#CBD5E1');
        stoneGrad.addColorStop(1, '#64748B');
        ctx.fillStyle = stoneGrad;
        // Main keep + side towers anchored at groundY = 0
        roundedRectPath(ctx, -56, -98, 112, 98, 4);
        ctx.fill();
        roundedRectPath(ctx, -84, -124, 34, 124, 3);
        ctx.fill();
        roundedRectPath(ctx, 50, -124, 34, 124, 3);
        ctx.fill();
        // Turret spires
        ctx.fillStyle = bodyColor;
        for (const tx of [-67, 67]) {
          ctx.beginPath();
          ctx.moveTo(tx - 20, -124);
          ctx.lineTo(tx, -164);
          ctx.lineTo(tx + 20, -124);
          ctx.closePath();
          ctx.fill();
        }
        // Arched gate
        ctx.fillStyle = '#451A03';
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.lineTo(-20, -42);
        ctx.arc(0, -42, 20, Math.PI, 0, false);
        ctx.lineTo(20, 0);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    default:
      break;
  }

  ctx.restore();
}

function drawVehicleExteriorBody(
  ctx: CanvasRenderingContext2D,
  opts: {
    halfW: number;
    wheelR: number;
    wheelY: number;
    chassisBottom: number;
    beltY: number;
    roofY: number;
    bodyColor: string;
    trimColor: string;
    isSuv: boolean;
    openDoor: boolean;
    wheelSpin: number;
    transparentWindow: boolean;
    volumetricOpts?: VolumetricShadingOptions;
  },
): void {
  const {
    halfW,
    wheelR,
    wheelY,
    chassisBottom,
    beltY,
    roofY,
    bodyColor,
    trimColor,
    isSuv,
    openDoor,
    wheelSpin,
    transparentWindow,
    volumetricOpts,
  } = opts;

  const safeBodyColor = safePropCanvasColor(bodyColor, '#2563EB');

  // Lower metallic body shell with aerodynamic Bezier contours & multi-stop metallic gradient
  const bodyGrad = ctx.createLinearGradient(0, beltY - 2, 0, chassisBottom + 2);
  bodyGrad.addColorStop(0, '#F8FAFC');
  bodyGrad.addColorStop(0.14, safeBodyColor);
  bodyGrad.addColorStop(0.62, safeBodyColor);
  bodyGrad.addColorStop(0.88, '#1E293B');
  bodyGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  if (isSuv) {
    // Tall sculpted 4x4 SUV silhouette: upright rear tailgate, high hood & rugged wheel-clearance rocker panel
    ctx.moveTo(-halfW, chassisBottom - 4);
    ctx.bezierCurveTo(-halfW - 2, beltY + 26, -halfW - 1, beltY + 10, -halfW, beltY + 3);
    ctx.quadraticCurveTo(-halfW + 3, beltY - 2, -halfW * 0.86, beltY - 2);
    ctx.lineTo(halfW * 0.72, beltY - 1);
    ctx.bezierCurveTo(halfW * 0.90, beltY, halfW, beltY + 4, halfW + 1, beltY + 12);
    ctx.lineTo(halfW, chassisBottom - 4);
  } else {
    // Sleek sculpted fastback sedan/coupe Bezier profile
    ctx.moveTo(-halfW + 2, chassisBottom);
    ctx.bezierCurveTo(-halfW - 3, chassisBottom - 10, -halfW - 1, beltY + 16, -halfW + 1, beltY + 8);
    ctx.bezierCurveTo(-halfW + 6, beltY - 1, -halfW * 0.84, beltY - 1, -halfW * 0.70, beltY);
    ctx.lineTo(halfW * 0.66, beltY);
    ctx.bezierCurveTo(halfW * 0.86, beltY + 1, halfW - 1, beltY + 6, halfW + 2, beltY + 16);
    ctx.quadraticCurveTo(halfW + 3, chassisBottom - 4, halfW - 2, chassisBottom);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.lineWidth = 2.1;
  ctx.stroke();

  // Crisp metallic shoulder reflection ribbon & lower rocker shadow accent
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-halfW * 0.86, beltY + 5.5);
  ctx.quadraticCurveTo(0, beltY + 3.2, halfW * 0.82, beltY + 7.5);
  ctx.stroke();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
  roundedRectPath(ctx, -halfW * 0.36, chassisBottom - 6.5, halfW * 0.72, 4.5, 2);
  ctx.fill();

  if (isSuv) {
    // Rugged matte-black 4x4 lower cladding + front/rear off-road bumpers
    ctx.fillStyle = '#1E293B';
    roundedRectPath(ctx, -halfW - 3, chassisBottom - 12, halfW * 2 + 6, 10, 4);
    ctx.fill();
    // Rear-mounted full-size spare tire on upright SUV tailgate
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    roundedRectPath(ctx, -halfW - 14, beltY + 4, 14, 34, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = trimColor;
    ctx.fillRect(-halfW - 11, beltY + 15, 5, 12);
    // Raised matte wheel-arch flares
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 5;
    for (const wx of [-halfW * 0.54, halfW * 0.54]) {
      ctx.beginPath();
      ctx.arc(wx, wheelY, wheelR + 6, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    }
  }

  // Aerodynamic curved roofline & A/B/C/D pillars (leaving center window open when transparentWindow === true so character is visible inside!)
  ctx.strokeStyle = safeBodyColor;
  ctx.lineWidth = isSuv ? 8.5 : 7.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (isSuv) {
    // Boxy upright rear D-pillar & flat extended roof typical of a 4x4 SUV
    ctx.moveTo(-halfW * 0.88, beltY);
    ctx.lineTo(-halfW * 0.80, roofY);
    ctx.lineTo(halfW * 0.52, roofY);
    ctx.lineTo(halfW * 0.70, beltY + 1);
  } else {
    ctx.moveTo(-halfW * 0.74, beltY + 1);
    ctx.bezierCurveTo(-halfW * 0.62, roofY + 10, -halfW * 0.50, roofY, -halfW * 0.38, roofY);
    ctx.quadraticCurveTo(0, roofY - 2.2, halfW * 0.34, roofY);
    ctx.bezierCurveTo(halfW * 0.48, roofY + 1, halfW * 0.60, beltY - 12, halfW * 0.68, beltY + 1);
  }
  ctx.stroke();
  // Specular roofline highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-halfW * (isSuv ? 0.74 : 0.36), roofY - 2.2);
  ctx.lineTo(halfW * (isSuv ? 0.46 : 0.30), roofY - 2.2);
  ctx.stroke();

  if (isSuv) {
    // Sleek 4x4 Roof Rack Rail + stanchions above roofY
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-halfW * 0.74, roofY - 6);
    ctx.lineTo(halfW * 0.44, roofY - 6);
    ctx.moveTo(-halfW * 0.68, roofY - 6);
    ctx.lineTo(-halfW * 0.68, roofY - 1);
    ctx.moveTo(-halfW * 0.12, roofY - 6);
    ctx.lineTo(-halfW * 0.12, roofY - 1);
    ctx.moveTo(halfW * 0.38, roofY - 6);
    ctx.lineTo(halfW * 0.38, roofY - 1);
    ctx.stroke();
    // Rear C-pillar cargo window divider
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-halfW * 0.48, roofY + 2);
    ctx.lineTo(-halfW * 0.52, beltY);
    ctx.stroke();
  }

  // B-pillar dividing front & rear window
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(-4, roofY + 2);
  ctx.lineTo(-4, beltY);
  ctx.stroke();

  if (!transparentWindow) {
    // Multi-stop tinted gradient windshield & side glass panes with diagonal specular glare
    const glassGrad = ctx.createLinearGradient(-halfW * 0.4, roofY + 4, halfW * 0.4, beltY);
    glassGrad.addColorStop(0, 'rgba(186, 230, 253, 0.78)');
    glassGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.42)');
    glassGrad.addColorStop(1, 'rgba(15, 23, 42, 0.74)');
    ctx.fillStyle = glassGrad;
    ctx.beginPath();
    ctx.moveTo(-halfW * (isSuv ? 0.82 : 0.66), beltY - 1);
    ctx.lineTo(-halfW * (isSuv ? 0.74 : 0.38), roofY + 4.5);
    ctx.lineTo(halfW * (isSuv ? 0.47 : 0.32), roofY + 4.5);
    ctx.lineTo(halfW * (isSuv ? 0.63 : 0.61), beltY - 1);
    ctx.closePath();
    ctx.fill();
    // Crisp diagonal glass glare ribbons
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(10, roofY + 7);
    ctx.lineTo(24, beltY - 4);
    ctx.moveTo(-26, roofY + 8);
    ctx.lineTo(-14, beltY - 5);
    ctx.stroke();
  } else {
    // Subtle diagonal glass glare streak across open window so glass depth reads naturally over character
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(14, roofY + 8);
    ctx.lineTo(28, beltY - 5);
    ctx.moveTo(-26, roofY + 10);
    ctx.lineTo(-14, beltY - 6);
    ctx.stroke();
  }

  // Optional open car door panel swung outward for "character entering car" shots
  if (openDoor) {
    ctx.fillStyle = safeBodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, beltY + 1);
    ctx.lineTo(42, beltY + 8);
    ctx.lineTo(38, chassisBottom - 2);
    ctx.lineTo(4, chassisBottom);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Chrome beltline trim, side mirror & door handles
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-halfW * 0.88, beltY + 8);
  ctx.lineTo(halfW * 0.86, beltY + 8);
  ctx.stroke();
  ctx.fillStyle = safeBodyColor;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.2;
  roundedRectPath(ctx, halfW * 0.42, beltY - 5, 11, 6.5, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = trimColor;
  roundedRectPath(ctx, -28, beltY + 11, 10, 3.5, 1.5);
  ctx.fill();
  roundedRectPath(ctx, 18, beltY + 11, 10, 3.5, 1.5);
  ctx.fill();

  // Layered glowing LED headlight (front right) with volumetric gradient beam + sleek LED taillight bar (rear left)
  const beamGrad = ctx.createLinearGradient(halfW, beltY + 16, halfW + 64, beltY + 16);
  beamGrad.addColorStop(0, 'rgba(254, 249, 195, 0.42)');
  beamGrad.addColorStop(0.55, 'rgba(254, 240, 138, 0.16)');
  beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(halfW, beltY + 11);
  ctx.lineTo(halfW + 64, beltY - 2);
  ctx.lineTo(halfW + 64, beltY + 38);
  ctx.lineTo(halfW, beltY + 23);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FEF08A';
  roundedRectPath(ctx, halfW - 15, beltY + 11, 15, 9.5, 3.5);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  roundedRectPath(ctx, halfW - 12, beltY + 13, 10, 4.5, 2);
  ctx.fill();

  ctx.fillStyle = '#DC2626';
  roundedRectPath(ctx, -halfW + 1, beltY + 11, 12, 9.5, 3);
  ctx.fill();
  ctx.fillStyle = '#FCA5A5';
  roundedRectPath(ctx, -halfW + 2.5, beltY + 13.5, 8.5, 3, 1.5);
  ctx.fill();

  // Front & rear tires with sculpted metallic alloy spokes & brake caliper accent
  const wheelPositions = [-halfW * 0.58, halfW * 0.56];
  for (const wx of wheelPositions) {
    if (volumetricOpts?.enabled) {
      drawWheelContactShadow(ctx, {
        x: wx,
        wheelBottomY: wheelY + wheelR + 1,
        wheelRadiusX: wheelR,
        isDaylight: volumetricOpts.isDaylight,
        lightDir: volumetricOpts.lightDir,
      });
    }
    // Wheel arch cutout
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(wx, wheelY, wheelR + 4.5, Math.PI, 0);
    ctx.fill();
    // Tire with radial sidewall shading
    const carTireGrad = ctx.createRadialGradient(wx - 3, wheelY - 3, wheelR * 0.45, wx, wheelY, wheelR);
    carTireGrad.addColorStop(0, '#334155');
    carTireGrad.addColorStop(0.7, '#0F172A');
    carTireGrad.addColorStop(1, '#020617');
    ctx.fillStyle = carTireGrad;
    ctx.beginPath();
    ctx.arc(wx, wheelY, wheelR, 0, Math.PI * 2);
    ctx.fill();
    // Metallic alloy rim dish
    const rimGrad = ctx.createRadialGradient(wx - 2.5, wheelY - 2.5, 1, wx, wheelY, wheelR * 0.60);
    rimGrad.addColorStop(0, '#F8FAFC');
    rimGrad.addColorStop(0.65, '#CBD5E1');
    rimGrad.addColorStop(1, '#64748B');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(wx, wheelY, wheelR * 0.58, 0, Math.PI * 2);
    ctx.fill();
    // Subtle brake caliper behind spokes
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(wx + 4.5, wheelY - 3.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    // 5 rotating sculpted spokes (mirror-corrected via 2D transform determinant so Left->Right spins CW and Right->Left spins CCW)
    const carTf = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
    const mirrorSpinSign = carTf && carTf.a * carTf.d - carTf.b * carTf.c < 0 ? -1 : 1;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.0;
    for (let k = 0; k < 5; k++) {
      const ang = wheelSpin * mirrorSpinSign + (k * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.moveTo(wx, wheelY);
      ctx.lineTo(wx + Math.cos(ang) * wheelR * 0.54, wheelY + Math.sin(ang) * wheelR * 0.54);
      ctx.stroke();
    }
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(wx, wheelY, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.arc(wx, wheelY, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Draws extended JSON-driven outfit details (police uniform, doctor coat, sports jersey,
 * shopkeeper apron, school uniform, salwar suit, fantasy armor) directly over the character torso.
 * Never alters `role: "sage"` Vedic Acharya attire.
 */
export function drawCustomOutfitOverlay(
  ctx: CanvasRenderingContext2D,
  opts: {
    outfitType?: BlueprintOutfitType;
    role: BlueprintCharacterSpec['role'];
    torsoW: number;
    shoulderY: number;
    hipY: number;
    topColor: string;
    bottomColor?: string;
    accentColor: string;
    skipFormalBlazer?: boolean;
    isSideProfile?: boolean;
    yawSin?: number;
    globalSec?: number;
    motionAmp?: number;
  },
): void {
  const {
    outfitType,
    role,
    torsoW,
    shoulderY,
    hipY,
    topColor,
    bottomColor,
    accentColor,
    skipFormalBlazer = false,
    isSideProfile = false,
    yawSin,
    globalSec = 0,
    motionAmp = 0,
  } = opts;
  if (!outfitType || role === 'sage') return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const effectiveYawSin =
    typeof yawSin === 'number' && Number.isFinite(yawSin)
      ? Math.max(-1, Math.min(1, yawSin))
      : isSideProfile
        ? 0.66
        : 0;
  if (Math.abs(effectiveYawSin) > 0.05) {
    const outfitShiftX = effectiveYawSin * torsoW * 0.24;
    const outfitScaleX = Math.max(0.74, 1 - Math.abs(effectiveYawSin) * 0.22);
    ctx.translate(outfitShiftX, 0);
    ctx.scale(outfitScaleX, 1);
  }
  const h = hipY - shoulderY;

  if (outfitType === 'police_uniform') {
    // Crisp police shirt collar, center placket, clean shoulder epaulettes, dual flap pockets, star badge & waist-clamped leather belt
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(-8, shoulderY + 1);
    ctx.lineTo(-3.6, shoulderY + 7.5);
    ctx.lineTo(0, shoulderY + 3.8);
    ctx.lineTo(3.6, shoulderY + 7.5);
    ctx.lineTo(8, shoulderY + 1);
    ctx.moveTo(0, shoulderY + 4.8);
    ctx.lineTo(0, hipY - 6);
    ctx.stroke();
    // Shoulder epaulettes strictly inside shoulder contour (zero protruding edge tabs!)
    ctx.fillStyle = '#78350F';
    roundedRectPath(ctx, -torsoW * 0.80, shoulderY + 2.2, torsoW * 0.34, 4.2, 1.5);
    ctx.fill();
    roundedRectPath(ctx, torsoW * 0.46, shoulderY + 2.2, torsoW * 0.34, 4.2, 1.5);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    for (const px of [-torsoW * 0.67, -torsoW * 0.57, torsoW * 0.57, torsoW * 0.67]) {
      ctx.beginPath();
      ctx.arc(px, shoulderY + 4.3, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dual flap chest pockets strictly inside chest plane
    ctx.fillStyle = 'rgba(15, 23, 42, 0.11)';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
    ctx.lineWidth = 1.15;
    for (const px of [-torsoW * 0.64, torsoW * 0.18]) {
      roundedRectPath(ctx, px, shoulderY + 14.5, torsoW * 0.46, 12, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px + 0.5, shoulderY + 18.2);
      ctx.lineTo(px + torsoW * 0.23, shoulderY + 20.4);
      ctx.lineTo(px + torsoW * 0.46 - 0.5, shoulderY + 18.2);
      ctx.stroke();
    }
    // Sculpted 5-point gold badge star above right pocket
    ctx.fillStyle = '#FBBF24';
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    const bx = torsoW * 0.41;
    const by = shoulderY + 10.6;
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? 3.8 : 1.7;
      const sx = bx + Math.cos(ang) * rad;
      const sy = by + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Waist-clamped dark leather duty belt + metallic brass buckle (never extends outside pinched waist!)
    const beltHalfW = torsoW * 0.78;
    ctx.fillStyle = '#1E293B';
    roundedRectPath(ctx, -beltHalfW, hipY - 6, beltHalfW * 2, 6.2, 2);
    ctx.fill();
    ctx.fillStyle = '#FBBF24';
    roundedRectPath(ctx, -5.2, hipY - 6.2, 10.4, 6.6, 1.4);
    ctx.fill();
    ctx.fillStyle = '#78350F';
    ctx.fillRect(-2.2, hipY - 4.4, 4.4, 3.0);
  } else if (outfitType === 'doctor_coat' || outfitType === 'lab_coat') {
    // Crisp white medical/lab coat panels with notched lapels, chest pocket, pen clip & sleek stethoscope
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.lineWidth = 1.3;
    // Left coat panel
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.94, shoulderY + 1);
    ctx.lineTo(-torsoW * 0.30, shoulderY + 1);
    ctx.lineTo(-torsoW * 0.12, shoulderY + 22);
    ctx.lineTo(-torsoW * 0.12, hipY + 9);
    ctx.lineTo(-torsoW * 1.00, hipY + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Right coat panel
    ctx.beginPath();
    ctx.moveTo(torsoW * 0.94, shoulderY + 1);
    ctx.lineTo(torsoW * 0.30, shoulderY + 1);
    ctx.lineTo(torsoW * 0.12, shoulderY + 22);
    ctx.lineTo(torsoW * 0.12, hipY + 9);
    ctx.lineTo(torsoW * 1.00, hipY + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Notched lapels
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.32, shoulderY + 2);
    ctx.lineTo(-torsoW * 0.42, shoulderY + 14);
    ctx.lineTo(-torsoW * 0.14, shoulderY + 22);
    ctx.moveTo(torsoW * 0.32, shoulderY + 2);
    ctx.lineTo(torsoW * 0.42, shoulderY + 14);
    ctx.lineTo(torsoW * 0.14, shoulderY + 22);
    ctx.stroke();
    // Left breast pocket + ID card/pen detail
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
    ctx.lineWidth = 1.2;
    roundedRectPath(ctx, torsoW * 0.24, shoulderY + 19, torsoW * 0.48, 12, 2);
    ctx.stroke();
    ctx.fillStyle = accentColor || '#0284C7';
    ctx.fillRect(torsoW * 0.34, shoulderY + 16, 3.2, 5);
    // Sleek draped stethoscope (always for doctor_coat; subtle for lab_coat)
    if (outfitType === 'doctor_coat') {
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8.5, shoulderY + 1);
      ctx.quadraticCurveTo(-11, shoulderY + 20, -2, shoulderY + 25);
      ctx.quadraticCurveTo(10, shoulderY + 23, 8.5, shoulderY + 1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-2, shoulderY + 25);
      ctx.lineTo(-2, shoulderY + 32);
      ctx.stroke();
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-2, shoulderY + 35, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(-2, shoulderY + 35, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (outfitType === 'sports_jersey') {
    // Crisp athletic V-neck cutout collar + contrast shoulder piping + clean horizontal stripe + jersey badge
    const trim = accentColor && accentColor.toLowerCase() !== topColor.toLowerCase() ? accentColor : '#FACC15';
    // Athletic V-neck inner cutout
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.moveTo(-9, shoulderY);
    ctx.lineTo(0, shoulderY + 10.5);
    ctx.lineTo(9, shoulderY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-9.5, shoulderY + 0.5);
    ctx.lineTo(0, shoulderY + 10.5);
    ctx.lineTo(9.5, shoulderY + 0.5);
    ctx.stroke();
    // Dual shoulder piping stripes
    ctx.strokeStyle = trim;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.90, shoulderY + 2);
    ctx.lineTo(-torsoW * 0.48, shoulderY + 2);
    ctx.moveTo(torsoW * 0.48, shoulderY + 2);
    ctx.lineTo(torsoW * 0.90, shoulderY + 2);
    ctx.stroke();
    // Clean twin athletic chest band
    ctx.fillStyle = trim;
    ctx.fillRect(-torsoW * 0.94, shoulderY + h * 0.30, torsoW * 1.88, 5.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(-torsoW * 0.94, shoulderY + h * 0.30 + 6.5, torsoW * 1.88, 2.0);
    // Bold crisp jersey number with subtle shadow
    ctx.font = '800 13.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.fillText('10', 1, shoulderY + h * 0.67 + 1);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('10', 0, shoulderY + h * 0.67);
  } else if (outfitType === 'apron_shopkeeper') {
    // Crisp bib apron with smooth tapered bib, contrast straps, waist tie & dual front pocket
    const apronFill = bottomColor && bottomColor !== topColor ? bottomColor : '#F8FAFC';
    ctx.fillStyle = apronFill;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.52, shoulderY + 12);
    ctx.lineTo(torsoW * 0.52, shoulderY + 12);
    ctx.lineTo(torsoW * 0.78, shoulderY + 28);
    ctx.lineTo(torsoW * 0.78, hipY + 7);
    ctx.lineTo(-torsoW * 0.78, hipY + 7);
    ctx.lineTo(-torsoW * 0.78, shoulderY + 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Neck & waist straps
    ctx.strokeStyle = accentColor || '#475569';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.46, shoulderY + 12);
    ctx.lineTo(-8, shoulderY + 1);
    ctx.moveTo(torsoW * 0.46, shoulderY + 12);
    ctx.lineTo(8, shoulderY + 1);
    ctx.moveTo(-torsoW * 0.95, shoulderY + 29);
    ctx.lineTo(-torsoW * 0.76, shoulderY + 29);
    ctx.moveTo(torsoW * 0.76, shoulderY + 29);
    ctx.lineTo(torsoW * 0.95, shoulderY + 29);
    ctx.stroke();
    // Structured front divided pocket
    ctx.fillStyle = 'rgba(15, 23, 42, 0.06)';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
    ctx.lineWidth = 1.25;
    roundedRectPath(ctx, -torsoW * 0.48, hipY - 14, torsoW * 0.96, 13, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, hipY - 14);
    ctx.lineTo(0, hipY - 1);
    ctx.stroke();
  } else if (outfitType === 'school_uniform') {
    // White shirt collar + school tie + crest
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-10, shoulderY);
    ctx.lineTo(0, shoulderY + 11);
    ctx.lineTo(10, shoulderY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accentColor || '#DC2626';
    ctx.beginPath();
    ctx.moveTo(-3, shoulderY + 8);
    ctx.lineTo(3, shoulderY + 8);
    ctx.lineTo(4.5, shoulderY + 29);
    ctx.lineTo(0, shoulderY + 34);
    ctx.lineTo(-4.5, shoulderY + 29);
    ctx.closePath();
    ctx.fill();
  } else if (outfitType === 'salwar_suit') {
    // Draped dupatta sash across chest & decorative neckline border with gentle secondary-motion wave
    const dupattaSway = Math.sin(globalSec * 2.5) * (2.2 + motionAmp * 3.2);
    const dupattaRipple = Math.cos(globalSec * 4.1 + 0.5) * (1.1 + motionAmp * 1.6);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, shoulderY + 4, 9, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = withAlpha(accentColor, 0xdd / 255);
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.82, shoulderY + 2);
    ctx.lineTo(-torsoW * 0.42, shoulderY + 2);
    ctx.quadraticCurveTo(torsoW * 0.20 + dupattaSway * 0.45, shoulderY + h * 0.55, torsoW * 0.72 + dupattaSway, hipY + 9 + dupattaRipple * 0.3);
    ctx.lineTo(torsoW * 0.30 + dupattaSway * 0.65, hipY + 9 - dupattaRipple * 0.2);
    ctx.quadraticCurveTo(-torsoW * 0.08 + dupattaSway * 0.25, shoulderY + h * 0.52, -torsoW * 0.82, shoulderY + 2);
    ctx.closePath();
    ctx.fill();
  } else if (outfitType === 'armor_fantasy') {
    // Metallic breastplate + glowing core emblem + shoulder pauldrons
    const plateGrad = ctx.createLinearGradient(-torsoW, shoulderY, torsoW, hipY);
    plateGrad.addColorStop(0, '#CBD5E1');
    plateGrad.addColorStop(0.5, '#64748B');
    plateGrad.addColorStop(1, '#334155');
    ctx.fillStyle = plateGrad;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    roundedRectPath(ctx, -torsoW * 0.95, shoulderY + 2, torsoW * 1.9, h * 0.78, 7);
    ctx.fill();
    ctx.stroke();
    // Pauldrons
    ctx.beginPath();
    ctx.arc(-torsoW * 0.95, shoulderY + 7, 9, Math.PI * 0.7, Math.PI * 1.95);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(torsoW * 0.95, shoulderY + 7, 9, Math.PI * 1.05, Math.PI * 2.3);
    ctx.fill();
    ctx.stroke();
    // Glowing crest diamond
    ctx.fillStyle = accentColor || '#38BDF8';
    ctx.beginPath();
    ctx.moveTo(0, shoulderY + 12);
    ctx.lineTo(6, shoulderY + 20);
    ctx.lineTo(0, shoulderY + 28);
    ctx.lineTo(-6, shoulderY + 20);
    ctx.closePath();
    ctx.fill();
  } else if (outfitType === 'formal_suit' && !skipFormalBlazer) {
    // Crisp tailored blazer lapels + sealed white shirt collar + clean tie (zero neck-skin gap or lapel dots!)
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(-9.5, shoulderY - 3.2);
    ctx.lineTo(9.5, shoulderY - 3.2);
    ctx.lineTo(0, shoulderY + 23);
    ctx.closePath();
    ctx.fill();
    // Subtle crisp shirt collar wings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-8.5, shoulderY - 2.6);
    ctx.lineTo(-3.2, shoulderY + 3.2);
    ctx.lineTo(0, shoulderY + 0.5);
    ctx.lineTo(3.2, shoulderY + 3.2);
    ctx.lineTo(8.5, shoulderY - 2.6);
    ctx.stroke();
    // Clean silk tie knot + tapered blade
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(-2.6, shoulderY + 2.2);
    ctx.lineTo(2.6, shoulderY + 2.2);
    ctx.lineTo(3.4, shoulderY + 21.5);
    ctx.lineTo(0, shoulderY + 25.5);
    ctx.lineTo(-3.4, shoulderY + 21.5);
    ctx.closePath();
    ctx.fill();
    // Clean tailored notched blazer lapels framing shirt V (solid jacket fill, zero stray stroke dots!)
    ctx.fillStyle = topColor;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-9.5, shoulderY - 3.0);
    ctx.lineTo(-14.2, shoulderY + 6.5);
    ctx.lineTo(-11.2, shoulderY + 8.0);
    ctx.lineTo(-13.0, shoulderY + 12.5);
    ctx.lineTo(0, shoulderY + 24.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9.5, shoulderY - 3.0);
    ctx.lineTo(14.2, shoulderY + 6.5);
    ctx.lineTo(11.2, shoulderY + 8.0);
    ctx.lineTo(13.0, shoulderY + 12.5);
    ctx.lineTo(0, shoulderY + 24.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws optional JSON-driven headgear (`police_cap`, `helmet`, `turban`, `crown`, `cap`, `headband`)
 * and `medium` hair style cleanly anchored to the character's head.
 */
export function drawCustomHeadgearAndHair(
  ctx: CanvasRenderingContext2D,
  opts: {
    headgear?: BlueprintHeadgearType;
    hairStyle?: BlueprintHairStyle;
    hairColor: string;
    accentColor: string;
    headR: number;
    headCy: number;
    outlineColor: string;
    isBackView?: boolean;
    yawSin?: number;
  },
): void {
  const {
    headgear,
    hairStyle,
    hairColor,
    accentColor,
    headR,
    headCy,
    outlineColor,
    isBackView = false,
    yawSin = 0,
  } = opts;
  const yawShiftX = isBackView ? 0 : Math.max(-1, Math.min(1, yawSin)) * headR * 0.24;

  ctx.save();

  // Medium hair (suppressed whenever full helmet or turban covers the scalp!)
  const suppressesScalpHair =
    headgear === 'helmet' || headgear === 'turban' || hairStyle === 'turban';
  if (hairStyle === 'medium' && !suppressesScalpHair) {
    ctx.fillStyle = hairColor;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.5;
    if (isBackView) {
      ctx.beginPath();
      ctx.arc(0, headCy - 1, headR + 2.8, Math.PI * 0.78, Math.PI * 2.22);
      ctx.quadraticCurveTo(headR + 3, headCy + headR * 0.92, 0, headCy + headR * 0.88);
      ctx.quadraticCurveTo(-(headR + 3), headCy + headR * 0.92, -(headR + 2.8), headCy - 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, headCy - 2.5, headR + 2.0, Math.PI * 0.90, Math.PI * 2.10);
      ctx.quadraticCurveTo(headR + 2.2, headCy + headR * 0.34, headR * 0.80, headCy + headR * 0.44);
      ctx.quadraticCurveTo(headR * 0.54 + yawShiftX * 0.35, headCy - headR * 0.22, yawShiftX * 0.82, headCy - headR * 0.50);
      ctx.quadraticCurveTo(-headR * 0.54 + yawShiftX * 0.35, headCy - headR * 0.22, -headR * 0.80, headCy + headR * 0.44);
      ctx.quadraticCurveTo(-headR - 2.2, headCy + headR * 0.34, -(headR + 2.0), headCy - 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  const effectiveHeadgear: BlueprintHeadgearType | undefined =
    headgear && headgear !== 'none'
      ? headgear
      : hairStyle === 'turban'
        ? 'turban'
        : undefined;

  if (!effectiveHeadgear) {
    ctx.restore();
    return;
  }

  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 1.6;

  // All headgear lifted cleanly above eyebrow/forehead line so eyes & brows are never occluded
  if (effectiveHeadgear === 'police_cap') {
    if (!isBackView) {
      // Visor peak cleanly above brow line
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(yawShiftX * 0.65, headCy - headR * 0.78, headR * 1.14, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Peaked crown
    ctx.fillStyle = '#92400E';
    ctx.beginPath();
    ctx.moveTo(-headR * 0.94, headCy - headR * 0.80);
    ctx.lineTo(-headR * 1.06, headCy - headR * 1.28);
    ctx.quadraticCurveTo(0, headCy - headR * 1.50, headR * 1.06, headCy - headR * 1.28);
    ctx.lineTo(headR * 0.94, headCy - headR * 0.80);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Gold emblem on front only (tracks 3/4 yaw)
    if (!isBackView) {
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(yawShiftX * 0.85, headCy - headR * 1.10, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effectiveHeadgear === 'helmet') {
    ctx.fillStyle = accentColor || '#EF4444';
    if (isBackView) {
      // Full solid rear helmet shell
      ctx.beginPath();
      ctx.arc(0, headCy - headR * 0.10, headR + 4.5, Math.PI * 0.78, Math.PI * 2.22);
      ctx.quadraticCurveTo(0, headCy + headR * 0.72, -(headR + 3.2), headCy + headR * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Open-face protective dome sitting cleanly above eyebrow line
      ctx.beginPath();
      ctx.arc(0, headCy - headR * 0.24, headR + 4.0, Math.PI * 0.96, Math.PI * 2.04);
      ctx.quadraticCurveTo(0, headCy - headR * 0.62, -(headR + 4.0), headCy - headR * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Upper-forehead visor rim (keeps eyes & brows unobstructed!)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      roundedRectPath(ctx, -headR * 0.86, headCy - headR * 0.76, headR * 1.72, headR * 0.24, 4);
      ctx.fill();
    }
  } else if (effectiveHeadgear === 'turban') {
    // Authentic multi-fold Sikh / Rajasthani pagdi turban with rounded crown volume & crisp central forehead V-crest
    const turbanBase = accentColor || '#EA580C';
    const turbanTopY = headCy - headR * 1.56;
    const turbanMidY = headCy - headR * 0.88;
    const turbanSideY = headCy - headR * 0.22;

    // 1. Rounded crown volume dome (sits cleanly over scalp & temples, hiding scalp hair completely)
    ctx.fillStyle = turbanBase;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.65;
    const crestX = yawShiftX * 0.78;
    ctx.beginPath();
    if (isBackView) {
      // Full sculpted rear wrap covering cranium down to nape
      ctx.moveTo(-headR * 1.06, headCy + headR * 0.12);
      ctx.bezierCurveTo(-headR * 1.24, headCy - headR * 0.56, -headR * 1.06, turbanTopY + 3, 0, turbanTopY);
      ctx.bezierCurveTo(headR * 1.06, turbanTopY + 3, headR * 1.24, headCy - headR * 0.56, headR * 1.06, headCy + headR * 0.12);
      ctx.quadraticCurveTo(0, headCy + headR * 0.34, -headR * 1.06, headCy + headR * 0.12);
    } else {
      // Sculpted regal crown with central/yaw-tracked forehead V-crest cleanly above eyebrow line
      ctx.moveTo(-headR * 1.04, turbanSideY);
      ctx.bezierCurveTo(-headR * 1.22, headCy - headR * 0.76, -headR * 0.96, turbanTopY + 2, 0, turbanTopY);
      ctx.bezierCurveTo(headR * 0.96, turbanTopY + 2, headR * 1.22, headCy - headR * 0.76, headR * 1.04, turbanSideY);
      ctx.quadraticCurveTo(crestX + headR * 0.52, headCy - headR * 0.46, crestX, headCy - headR * 0.74);
      ctx.quadraticCurveTo(crestX - headR * 0.52, headCy - headR * 0.46, -headR * 1.04, turbanSideY);
    }
    ctx.closePath();
    ctx.fill();

    // 2. Clipped layered cross-wrapped diagonal folds meeting cleanly at the central V-crest
    ctx.save();
    ctx.clip();
    // Subtle vertical crown gradient for 3D silk cloth depth
    const crownShade = ctx.createLinearGradient(0, turbanTopY, 0, headCy + headR * 0.2);
    crownShade.addColorStop(0, 'rgba(255, 255, 255, 0.20)');
    crownShade.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    crownShade.addColorStop(1, 'rgba(15, 23, 42, 0.28)');
    ctx.fillStyle = crownShade;
    ctx.fillRect(-headR * 1.3, turbanTopY - 4, headR * 2.6, headR * 2.0);

    // Subtle left & right side wrap shadow bands
    ctx.fillStyle = 'rgba(15, 23, 42, 0.15)';
    ctx.beginPath();
    ctx.ellipse(-headR * 0.88, turbanMidY + 3, headR * 0.42, headR * 0.62, -0.25, 0, Math.PI * 2);
    ctx.ellipse(headR * 0.88, turbanMidY + 3, headR * 0.42, headR * 0.62, 0.25, 0, Math.PI * 2);
    ctx.fill();

    if (!isBackView) {
      // Lower-left & lower-right overlapping diagonal cloth bands converging into the central V-crest
      const foldBands: Array<{ side: -1 | 1; yStart: number; yEnd: number; shade: string }> = [
        { side: -1, yStart: headCy - headR * 0.36, yEnd: headCy - headR * 0.82, shade: 'rgba(15, 23, 42, 0.28)' },
        { side: 1, yStart: headCy - headR * 0.36, yEnd: headCy - headR * 0.82, shade: 'rgba(15, 23, 42, 0.28)' },
        { side: -1, yStart: headCy - headR * 0.62, yEnd: headCy - headR * 1.12, shade: 'rgba(15, 23, 42, 0.24)' },
        { side: 1, yStart: headCy - headR * 0.62, yEnd: headCy - headR * 1.12, shade: 'rgba(15, 23, 42, 0.24)' },
        { side: -1, yStart: headCy - headR * 0.92, yEnd: headCy - headR * 1.38, shade: 'rgba(15, 23, 42, 0.20)' },
        { side: 1, yStart: headCy - headR * 0.92, yEnd: headCy - headR * 1.38, shade: 'rgba(15, 23, 42, 0.20)' },
      ];
      foldBands.forEach((b) => {
        // Dark pleat crease line
        ctx.strokeStyle = b.shade;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(b.side * headR * 1.12, b.yStart);
        ctx.quadraticCurveTo(crestX + b.side * headR * 0.44, (b.yStart + b.yEnd) * 0.5 - 3.0, crestX - b.side * headR * 0.08, b.yEnd);
        ctx.stroke();
        // Crisp parallel silk highlight ridge directly above each fold crease
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.30)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(b.side * headR * 1.06, b.yStart - 2.3);
        ctx.quadraticCurveTo(crestX + b.side * headR * 0.42, (b.yStart + b.yEnd) * 0.5 - 5.2, crestX, b.yEnd - 2.1);
        ctx.stroke();
      });

      // Small contrasting under-band (fifty) peeking cleanly inside the forehead V-crest
      ctx.fillStyle = 'rgba(255, 251, 235, 0.90)';
      ctx.beginPath();
      ctx.moveTo(crestX - headR * 0.22, headCy - headR * 0.64);
      ctx.lineTo(crestX, headCy - headR * 0.76);
      ctx.lineTo(crestX + headR * 0.22, headCy - headR * 0.64);
      ctx.quadraticCurveTo(crestX, headCy - headR * 0.54, crestX - headR * 0.22, headCy - headR * 0.64);
      ctx.closePath();
      ctx.fill();
    } else {
      // Horizontal layered rear wrap bands for back_view
      for (let i = 0; i < 4; i++) {
        const fy = headCy - headR * (0.28 + i * 0.30);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.26)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-headR * 1.15, fy);
        ctx.quadraticCurveTo(0, fy + 4.5, headR * 1.15, fy);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(-headR * 1.08, fy - 2.2);
        ctx.quadraticCurveTo(0, fy + 2.2, headR * 1.08, fy - 2.2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Crisp outer silhouette stroke around full turban
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    if (isBackView) {
      ctx.moveTo(-headR * 1.06, headCy + headR * 0.12);
      ctx.bezierCurveTo(-headR * 1.24, headCy - headR * 0.56, -headR * 1.06, turbanTopY + 3, 0, turbanTopY);
      ctx.bezierCurveTo(headR * 1.06, turbanTopY + 3, headR * 1.24, headCy - headR * 0.56, headR * 1.06, headCy + headR * 0.12);
      ctx.quadraticCurveTo(0, headCy + headR * 0.34, -headR * 1.06, headCy + headR * 0.12);
    } else {
      ctx.moveTo(-headR * 1.04, turbanSideY);
      ctx.bezierCurveTo(-headR * 1.22, headCy - headR * 0.76, -headR * 0.96, turbanTopY + 2, 0, turbanTopY);
      ctx.bezierCurveTo(headR * 0.96, turbanTopY + 2, headR * 1.22, headCy - headR * 0.76, headR * 1.04, turbanSideY);
      ctx.quadraticCurveTo(crestX + headR * 0.52, headCy - headR * 0.46, crestX, headCy - headR * 0.74);
      ctx.quadraticCurveTo(crestX - headR * 0.52, headCy - headR * 0.46, -headR * 1.04, turbanSideY);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (effectiveHeadgear === 'crown') {
    ctx.fillStyle = '#FBBF24';
    ctx.beginPath();
    ctx.moveTo(-headR * 0.76, headCy - headR * 0.88);
    ctx.lineTo(-headR * 0.84, headCy - headR * 1.56);
    ctx.lineTo(-headR * 0.34, headCy - headR * 1.18);
    ctx.lineTo(0, headCy - headR * 1.66);
    ctx.lineTo(headR * 0.34, headCy - headR * 1.18);
    ctx.lineTo(headR * 0.84, headCy - headR * 1.56);
    ctx.lineTo(headR * 0.76, headCy - headR * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isBackView) {
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(yawShiftX * 0.75, headCy - headR * 1.08, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effectiveHeadgear === 'cap') {
    ctx.fillStyle = accentColor || '#2563EB';
    ctx.beginPath();
    ctx.arc(0, headCy - headR * 0.62, headR + 1.5, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Brim (front peak when facing front, subtle strap tab on back_view)
    if (!isBackView) {
      ctx.beginPath();
      ctx.ellipse(headR * 0.42 + yawShiftX * 0.45, headCy - headR * 0.64, headR * 0.94, 3.8, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#0F172A';
      roundedRectPath(ctx, -headR * 0.32, headCy - headR * 0.68, headR * 0.64, 3.6, 2);
      ctx.fill();
    }
  } else if (effectiveHeadgear === 'headband') {
    ctx.fillStyle = accentColor || '#EF4444';
    roundedRectPath(ctx, -headR - 0.8, headCy - headR * 0.74, (headR + 0.8) * 2, 5.2, 2.5);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws crisp glasses or dark tinted sunglasses squarely centered over character eyes
 * across all character styles, head sizes, and side-profile views. Automatically hidden on back_view.
 */
export function drawCustomEyewear(
  ctx: CanvasRenderingContext2D,
  opts: {
    eyewear?: BlueprintEyewearType;
    headR: number;
    headCy: number;
    eyeY?: number;
    eyeOffset?: number;
    isSideProfile?: boolean;
    isBackView?: boolean;
    isChibi?: boolean;
    isAnime?: boolean;
    isCartoon?: boolean;
    yawSin?: number;
    yawCos?: number;
  },
): void {
  const {
    eyewear,
    headR,
    headCy,
    eyeY: explicitEyeY,
    eyeOffset: explicitEyeOffset,
    isSideProfile = false,
    isBackView = false,
    isChibi = false,
    isAnime = false,
    isCartoon = false,
    yawSin = 0,
    yawCos,
  } = opts;
  if (!eyewear || eyewear === 'none' || isBackView) return;

  const clampedYawSin = Math.max(-0.85, Math.min(0.85, yawSin));
  const hasExplicitYaw = Math.abs(clampedYawSin) > 0.02 || (yawCos !== undefined && yawCos < 0.99);
  const maxShift = isChibi ? 4.4 : 4.8;
  const faceShiftX = hasExplicitYaw
    ? clampedYawSin * maxShift
    : isSideProfile
      ? (isChibi ? 3.8 : 4.6)
      : 0;
  const foreshortenX = hasExplicitYaw
    ? Math.max(0.76, yawCos ?? Math.cos(Math.asin(Math.min(0.82, Math.abs(clampedYawSin)))))
    : isSideProfile
      ? 0.80
      : 1;

  ctx.save();
  if (Math.abs(faceShiftX) > 0.05 || foreshortenX < 0.999) {
    ctx.translate(faceShiftX, 0);
    ctx.scale(foreshortenX, 1);
  }
  const localMinX = (-headR * 0.94 - faceShiftX) / foreshortenX;
  const localMaxX = (headR * 0.94 - faceShiftX) / foreshortenX;
  const eyeY = explicitEyeY ?? (headCy - (isChibi ? 0.5 : 2.0));
  const eyeOffset =
    explicitEyeOffset ??
    (isChibi ? 9.6 : isAnime ? 8.4 : isCartoon ? 8.0 : 7.2);
  const lensR = Math.max(4.4, Math.min(7.2, headR * 0.245));
  const sunW = Math.max(10.8, Math.min(15.2, lensR * 2.30));
  const sunH = Math.max(7.8, Math.min(10.8, lensR * 1.64));
  const leftX = Math.max(localMinX + lensR * 0.9, -eyeOffset);
  const rightX = Math.min(localMaxX - lensR * 0.9, eyeOffset);

  if (eyewear === 'sunglasses') {
    // 100% solid opaque dark lenses (#0F172A) so eyeballs/sclera NEVER bleed through in any style!
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.65;
    roundedRectPath(ctx, leftX - sunW * 0.5, eyeY - sunH * 0.5, sunW, sunH, 2.8);
    ctx.fill();
    ctx.stroke();
    roundedRectPath(ctx, rightX - sunW * 0.5, eyeY - sunH * 0.5, sunW, sunH, 2.8);
    ctx.fill();
    ctx.stroke();
    // Crisp dark top brow-bar + double bridge + subtle temple tips clipped to head contour
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(leftX + sunW * 0.5, eyeY - 1.4);
    ctx.lineTo(rightX - sunW * 0.5, eyeY - 1.4);
    ctx.moveTo(leftX - sunW * 0.5, eyeY - 1.5);
    ctx.lineTo(Math.max(localMinX, leftX - sunW * 0.5 - 3.2), eyeY - 2.2);
    ctx.moveTo(rightX + sunW * 0.5, eyeY - 1.5);
    ctx.lineTo(Math.min(localMaxX, rightX + sunW * 0.5 + 3.2), eyeY - 2.2);
    ctx.stroke();
    // Crisp metallic rim highlight along upper frame
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(leftX - sunW * 0.42, eyeY - sunH * 0.48);
    ctx.lineTo(leftX + sunW * 0.42, eyeY - sunH * 0.48);
    ctx.moveTo(rightX - sunW * 0.42, eyeY - sunH * 0.48);
    ctx.lineTo(rightX + sunW * 0.42, eyeY - sunH * 0.48);
    ctx.stroke();
    // Crisp diagonal specular shine slash across both dark lenses
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX - sunW * 0.28, eyeY - sunH * 0.24);
    ctx.lineTo(leftX + sunW * 0.06, eyeY + sunH * 0.22);
    ctx.moveTo(rightX - sunW * 0.28, eyeY - sunH * 0.24);
    ctx.lineTo(rightX + sunW * 0.06, eyeY + sunH * 0.22);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(leftX - sunW * 0.05, eyeY - sunH * 0.24);
    ctx.lineTo(leftX + sunW * 0.22, eyeY + sunH * 0.14);
    ctx.moveTo(rightX - sunW * 0.05, eyeY - sunH * 0.24);
    ctx.lineTo(rightX + sunW * 0.22, eyeY + sunH * 0.14);
    ctx.stroke();
  } else if (eyewear === 'glasses') {
    ctx.strokeStyle = '#1E293B';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.20)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(leftX, eyeY, lensR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rightX, eyeY, lensR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Bridge & subtle side temples clipped strictly inside head contour
    ctx.beginPath();
    ctx.moveTo(leftX + lensR, eyeY);
    ctx.lineTo(rightX - lensR, eyeY);
    ctx.moveTo(leftX - lensR, eyeY - 0.4);
    ctx.lineTo(Math.max(localMinX, leftX - lensR - 3.2), eyeY - 1.0);
    ctx.moveTo(rightX + lensR, eyeY - 0.4);
    ctx.lineTo(Math.min(localMaxX, rightX + lensR + 3.2), eyeY - 1.0);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws an in-hand prop cleanly anchored directly inside the character's gripping hand `(hx, hy)`
 * with recognizable vector detailing and overlapping thumb/fingers so it never floats beside the arm.
 */
export function drawCustomHeldProp(
  ctx: CanvasRenderingContext2D,
  opts: {
    heldProp?: BlueprintHeldPropType;
    hx: number;
    hy: number;
    accentColor: string;
    skinColor?: string;
    outlineColor?: string;
    globalSec?: number;
    action?: string;
    pulse?: number;
  },
): void {
  const {
    heldProp,
    hx,
    hy,
    accentColor,
    skinColor = '#F1C29B',
    outlineColor = '#0F172A',
    globalSec = 0,
    action,
    pulse = 0,
  } = opts;
  if (!heldProp || heldProp === 'none') return;

  const drawGripFingers = (gx: number, gy: number, count = 3, horizontal = true) => {
    ctx.save();
    ctx.fillStyle = skinColor;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.25;
    for (let i = 0; i < count; i++) {
      const fx = horizontal ? gx + i * 2.4 - (count - 1) * 1.2 : gx;
      const fy = horizontal ? gy : gy + i * 2.5 - (count - 1) * 1.25;
      ctx.beginPath();
      ctx.ellipse(fx, fy, horizontal ? 2.1 : 2.9, horizontal ? 2.8 : 1.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };

  ctx.save();
  ctx.translate(hx, hy);
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 1.5;

  switch (heldProp) {
    case 'phone': {
      // Slightly angled sleek smartphone held securely in palm
      ctx.save();
      ctx.rotate(-0.14);
      // Outer metallic body & shadow
      ctx.fillStyle = '#0F172A';
      roundedRectPath(ctx, -6.5, -16, 13, 22, 3);
      ctx.fill();
      ctx.stroke();
      // Subtle metallic side rail
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 0.9;
      roundedRectPath(ctx, -5.8, -15.3, 11.6, 20.6, 2.6);
      ctx.stroke();
      // Luminous screen bezel
      const scrGrad = ctx.createLinearGradient(-4.5, -13.5, 4.5, 3.5);
      scrGrad.addColorStop(0, '#38BDF8');
      scrGrad.addColorStop(0.55, '#0284C7');
      scrGrad.addColorStop(1, '#1E3A8A');
      ctx.fillStyle = scrGrad;
      roundedRectPath(ctx, -4.8, -13.6, 9.6, 17.2, 1.4);
      ctx.fill();
      // Top speaker/camera notch
      ctx.fillStyle = '#0F172A';
      roundedRectPath(ctx, -2.2, -13.2, 4.4, 1.6, 0.8);
      ctx.fill();
      // Crisp UI content bars & diagonal screen reflection
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(-3.4, -9.2, 6.8, 1.5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(-3.4, -6.2, 5.2, 1.3);
      ctx.fillRect(-3.4, -3.5, 6.0, 1.3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.moveTo(-4.4, -13.2);
      ctx.lineTo(1.2, -13.2);
      ctx.lineTo(-4.4, -5.2);
      ctx.closePath();
      ctx.fill();
      // Thumb & curled fingers visibly gripping the phone edges
      drawGripFingers(-5.6, -1.5, 1, false);
      drawGripFingers(5.5, -3.0, 3, false);
      ctx.restore();
      break;
    }
    case 'book': {
      // Detailed 3D bound hardcover book with spine, cream pages, emblem & bookmark ribbon
      ctx.save();
      ctx.rotate(-0.12);
      const coverColor = accentColor && accentColor !== '#38BDF8' ? accentColor : '#9A3412';
      // Back cover & stacked cream page block
      ctx.fillStyle = '#FFFBEB';
      roundedRectPath(ctx, -9.5, -14.5, 21, 20, 2);
      ctx.fill();
      ctx.stroke();
      // Fine ruled page-edge texture along right & bottom
      ctx.strokeStyle = '#D6C7A9';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(8.5, -13);
      ctx.lineTo(8.5, 4);
      ctx.moveTo(10.0, -13);
      ctx.lineTo(10.0, 4);
      ctx.stroke();
      // Front hardcover board
      ctx.fillStyle = coverColor;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.4;
      roundedRectPath(ctx, -11.5, -16, 19.5, 20, 2.2);
      ctx.fill();
      ctx.stroke();
      // Contrasting dark leather spine on left edge
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
      roundedRectPath(ctx, -11.5, -16, 4.2, 20, 1.5);
      ctx.fill();
      // Gold spine ribs & cover frame emblem
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-11.2, -11.5);
      ctx.lineTo(-7.6, -11.5);
      ctx.moveTo(-11.2, -1.5);
      ctx.lineTo(-7.6, -1.5);
      ctx.stroke();
      ctx.strokeRect(-5.6, -13.2, 11.4, 14.4);
      // Title emblem bar on cover
      ctx.fillStyle = '#FDE68A';
      ctx.fillRect(-3.6, -10.2, 7.4, 2.2);
      ctx.fillRect(-2.4, -6.5, 5.0, 1.3);
      // Hanging red/gold silk bookmark ribbon at bottom
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.moveTo(2.5, 4);
      ctx.lineTo(5.2, 4);
      ctx.lineTo(5.2, 9.5);
      ctx.lineTo(3.85, 7.6);
      ctx.lineTo(2.5, 9.5);
      ctx.closePath();
      ctx.fill();
      // Fingers cradling the bottom spine & thumb pressing the front cover
      drawGripFingers(-2.5, 3.8, 3, true);
      drawGripFingers(-9.2, -3.5, 1, false);
      ctx.restore();
      break;
    }
    case 'laptop': {
      ctx.save();
      // Subtle ambient screen glow onto the palm
      const screenGlow = ctx.createRadialGradient(0, -8, 2, 0, -8, 20);
      screenGlow.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
      screenGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = screenGlow;
      ctx.beginPath();
      ctx.arc(0, -8, 20, 0, Math.PI * 2);
      ctx.fill();

      // 3/4 front-angled tilted open display lid
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-12.5, -18.5);
      ctx.lineTo(13.5, -16.5);
      ctx.lineTo(15.2, -1.5);
      ctx.lineTo(-10.8, -2.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing cyan-blue screen panel angled toward viewer
      const scr = ctx.createLinearGradient(-10, -16, 12, -3);
      scr.addColorStop(0, '#38BDF8');
      scr.addColorStop(0.55, '#0EA5E9');
      scr.addColorStop(1, '#1D4ED8');
      ctx.fillStyle = scr;
      ctx.beginPath();
      ctx.moveTo(-10.6, -16.4);
      ctx.lineTo(11.6, -14.7);
      ctx.lineTo(13.1, -3.1);
      ctx.lineTo(-9.1, -3.9);
      ctx.closePath();
      ctx.fill();

      // Crisp code/UI bars on screen
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(-7.4, -12.6, 8.8, 1.5);
      ctx.fillStyle = 'rgba(224,242,254,0.72)';
      ctx.fillRect(-7.0, -9.8, 13.6, 1.3);
      ctx.fillRect(-6.6, -7.2, 10.2, 1.3);
      ctx.fillStyle = '#FDE68A';
      ctx.fillRect(5.2, -12.2, 4.2, 1.4);

      // Sleek 3/4 brushed-aluminum keyboard deck centered cleanly on palm (0, 0)
      const deckGrad = ctx.createLinearGradient(-16, -2.5, 16, 5);
      deckGrad.addColorStop(0, '#E2E8F0');
      deckGrad.addColorStop(0.55, '#CBD5E1');
      deckGrad.addColorStop(1, '#94A3B8');
      ctx.fillStyle = deckGrad;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(-10.8, -2.5);
      ctx.lineTo(15.2, -1.5);
      ctx.lineTo(12.2, 4.8);
      ctx.lineTo(-15.8, 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle key row grooves + front lip thickness
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.36)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-9.6, -0.4);
      ctx.lineTo(12.4, 0.4);
      ctx.moveTo(-11.2, 1.5);
      ctx.lineTo(10.8, 2.3);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.beginPath();
      ctx.moveTo(-15.8, 3.6);
      ctx.lineTo(12.2, 4.8);
      ctx.lineTo(12.2, 6.2);
      ctx.lineTo(-15.8, 5.0);
      ctx.closePath();
      ctx.fill();

      // Supporting cradle grip fingers along front base edge
      drawGripFingers(-1.5, 4.4, 3, true);
      ctx.restore();
      break;
    }
    case 'bag': {
      // Leather handle looped right through the closed fingers at (0, 0)
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 3.5, 5.5, Math.PI, 0);
      ctx.stroke();
      // Structured briefcase/satchel body
      ctx.fillStyle = '#92400E';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.4;
      roundedRectPath(ctx, -12, 4.5, 24, 18, 3.2);
      ctx.fill();
      ctx.stroke();
      // Top flap seam + brass clasp
      ctx.fillStyle = '#78350F';
      roundedRectPath(ctx, -12, 4.5, 24, 7.5, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FBBF24';
      roundedRectPath(ctx, -3, 9.5, 6, 4.2, 1.2);
      ctx.fill();
      ctx.stroke();
      // Fingers closed directly over the handle at (0, 0)
      drawGripFingers(0, -1.2, 3, true);
      break;
    }
    case 'mic': {
      ctx.save();
      ctx.rotate(-0.2);
      // Matte dark handle
      ctx.fillStyle = '#1E293B';
      roundedRectPath(ctx, -2.6, -4, 5.2, 14, 1.8);
      ctx.fill();
      ctx.stroke();
      // Accent ring
      ctx.fillStyle = accentColor || '#F59E0B';
      ctx.fillRect(-2.8, -4.5, 5.6, 2.2);
      // Metallic mesh capsule head
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(0, -9.5, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-5.5, -9.5);
      ctx.lineTo(5.5, -9.5);
      ctx.moveTo(-4.5, -12.5);
      ctx.lineTo(4.5, -12.5);
      ctx.stroke();
      drawGripFingers(0, 1.5, 3, false);
      ctx.restore();
      break;
    }
    case 'stick': {
      // Angled wooden walking/teaching staff cleanly in front of gripping hand with brass ferrule & wrapped fingers
      ctx.save();
      ctx.rotate(-0.08);
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 6.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2, -26);
      ctx.lineTo(8, 60);
      ctx.stroke();
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.moveTo(-2, -26);
      ctx.lineTo(8, 60);
      ctx.stroke();
      // Subtle highlight along shaft + decorative brass collar
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-2.8, -24);
      ctx.lineTo(6.8, 56);
      ctx.stroke();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-3.4, -14);
      ctx.lineTo(2.4, -14);
      ctx.stroke();
      // Gripping fingers & thumb clearly wrapped OVER the staff shaft so layering reads front-of-hand
      drawGripFingers(0.8, 0.4, 3, false);
      drawGripFingers(-2.6, -2.0, 1, false);
      ctx.restore();
      break;
    }
    case 'tool': {
      ctx.save();
      ctx.rotate(-0.15);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 4.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-1, 9);
      ctx.lineTo(5, -12);
      ctx.stroke();
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(6, -15, 6, 0.35, Math.PI * 1.75);
      ctx.fill();
      ctx.stroke();
      drawGripFingers(1, 0, 3, false);
      ctx.restore();
      break;
    }
    case 'sword': {
      ctx.save();
      ctx.rotate(-0.22);
      // Tapered double-edged steel blade with central fuller sheen
      const bladeGrad = ctx.createLinearGradient(-4.5, -52, 4.5, -8);
      bladeGrad.addColorStop(0, '#F8FAFC');
      bladeGrad.addColorStop(0.5, '#CBD5E1');
      bladeGrad.addColorStop(1, '#94A3B8');
      ctx.fillStyle = bladeGrad;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -56);
      ctx.lineTo(4.2, -44);
      ctx.lineTo(3.4, -7);
      ctx.lineTo(-3.4, -7);
      ctx.lineTo(-4.2, -44);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Central specular highlight ridge
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -50);
      ctx.lineTo(0, -10);
      ctx.stroke();
      // Golden ornate crossguard
      ctx.fillStyle = accentColor || '#F59E0B';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.3;
      roundedRectPath(ctx, -10.5, -9, 21, 4.2, 2);
      ctx.fill();
      ctx.stroke();
      // Leather grip + golden pommel
      ctx.fillStyle = '#5B2C16';
      roundedRectPath(ctx, -2.4, -5, 4.8, 12.5, 1.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accentColor || '#F59E0B';
      ctx.beginPath();
      ctx.arc(0, 9.2, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGripFingers(0, 0.8, 3, false);
      ctx.restore();
      break;
    }
    case 'trishul': {
      ctx.save();
      ctx.rotate(-0.1);
      // Tall golden/brass staff
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 5.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.lineTo(0, 48);
      ctx.stroke();
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.lineTo(0, 48);
      ctx.stroke();
      // Central spearhead + flanking curved trident prongs
      ctx.fillStyle = '#FBBF24';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(0, -64);
      ctx.lineTo(3.8, -46);
      ctx.lineTo(0, -40);
      ctx.lineTo(-3.8, -46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Left & right curved prongs
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -37);
      ctx.quadraticCurveTo(-12, -39, -11, -55);
      ctx.moveTo(0, -37);
      ctx.quadraticCurveTo(12, -39, 11, -55);
      ctx.stroke();
      // Saffron sacred cloth tie + small damru accent
      ctx.fillStyle = '#EA580C';
      ctx.beginPath();
      ctx.moveTo(-2, -32);
      ctx.quadraticCurveTo(9, -28, 12, -19);
      ctx.quadraticCurveTo(4, -23, -2, -28);
      ctx.closePath();
      ctx.fill();
      drawGripFingers(0, 0.5, 3, false);
      ctx.restore();
      break;
    }
    case 'bow': {
      ctx.save();
      ctx.rotate(-0.12);
      const isAimingBow = action === 'action_pose' || action === 'aiming' || action === 'fighting';
      const pullPulse = Math.sin(globalSec * (isAimingBow ? 4.4 : 2.2)) * (isAimingBow ? 2.6 : 1.1);
      const drawPullPx = Math.max(2.5, (isAimingBow ? 8.5 : 4.2) + pullPulse + pulse * 1.8);
      const tipShiftX = -6 - drawPullPx * 0.24;
      const tipInsetY = 34 - drawPullPx * 0.35;
      const nockX = -7 - drawPullPx;
      // Taut flexed bowstring anchored symmetrically from top/bottom tips to arrow nock notch
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(tipShiftX, -tipInsetY);
      ctx.lineTo(nockX, 0);
      ctx.lineTo(tipShiftX, tipInsetY);
      ctx.stroke();
      // Recurve wooden/gilded bow stave locked cleanly onto hand grip at (2, 0)
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 5.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tipShiftX, -tipInsetY);
      ctx.quadraticCurveTo(13 - drawPullPx * 0.14, -18, 2, 0);
      ctx.quadraticCurveTo(13 - drawPullPx * 0.14, 18, tipShiftX, tipInsetY);
      ctx.stroke();
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(tipShiftX, -tipInsetY);
      ctx.quadraticCurveTo(13 - drawPullPx * 0.14, -18, 2, 0);
      ctx.quadraticCurveTo(13 - drawPullPx * 0.14, 18, tipShiftX, tipInsetY);
      ctx.stroke();
      // Nocked arrow shaft strictly anchored from bowstring notch `(nockX, 0)` across bow grip shelf
      const tipX = 18 + Math.max(0, 6 - drawPullPx * 0.35);
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(nockX, 0);
      ctx.lineTo(tipX, 0);
      ctx.stroke();
      // Tail fletching vanes nocked cleanly onto bowstring
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(nockX + 4, -2.6);
      ctx.lineTo(nockX, 0);
      ctx.lineTo(nockX + 4, 2.6);
      ctx.stroke();
      // Broadhead tip
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(tipX + 5, 0);
      ctx.lineTo(tipX - 2.5, -3.1);
      ctx.lineTo(tipX - 2.5, 3.1);
      ctx.closePath();
      ctx.fill();
      drawGripFingers(2, 0, 3, false);
      ctx.restore();
      break;
    }
    case 'shield': {
      ctx.save();
      ctx.translate(4, 2);
      // Warrior kite shield with metallic rim & boss
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = accentColor || '#F59E0B';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(14, -12);
      ctx.quadraticCurveTo(13, 8, 0, 18);
      ctx.quadraticCurveTo(-13, 8, -14, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Heraldic inner stripe + central metallic boss
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 13);
      ctx.stroke();
      ctx.fillStyle = accentColor || '#FBBF24';
      ctx.beginPath();
      ctx.arc(0, -1, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'diya': {
      ctx.save();
      const flickerY =
        Math.sin(globalSec * 11.3) * 1.8 +
        Math.cos(globalSec * 17.7) * 1.1 +
        Math.sin(globalSec * 23.1) * 0.6;
      const swayX = Math.cos(globalSec * 8.4) * 1.6 + Math.sin(globalSec * 14.2) * 0.7;
      const glowR = 23 + flickerY * 0.8 + pulse * 3;
      // Multi-stop warm volumetric glow halo above handheld diya
      const glow = ctx.createRadialGradient(swayX * 0.35, -11, 1, swayX * 0.2, -11, glowR);
      glow.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
      glow.addColorStop(0.32, 'rgba(251, 191, 36, 0.56)');
      glow.addColorStop(0.68, 'rgba(245, 158, 11, 0.22)');
      glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(swayX * 0.2, -11, glowR, 0, Math.PI * 2);
      ctx.fill();
      // Terracotta / brass lamp bowl
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-10, -2);
      ctx.quadraticCurveTo(0, 7, 10, -2);
      ctx.quadraticCurveTo(0, 1.5, -10, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Organic flickering outer orange flame + luminous inner yellow core
      const tipY = -19.5 - flickerY * 0.75;
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.moveTo(swayX, tipY);
      ctx.quadraticCurveTo(5.2 + swayX * 0.3, -9, 0, -3);
      ctx.quadraticCurveTo(-5.2 + swayX * 0.3, -9, swayX, tipY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.moveTo(swayX * 0.65, -15.2 - flickerY * 0.45);
      ctx.quadraticCurveTo(2.5 + swayX * 0.2, -8.5, 0, -4.5);
      ctx.quadraticCurveTo(-2.5 + swayX * 0.2, -8.5, swayX * 0.65, -15.2 - flickerY * 0.45);
      ctx.closePath();
      ctx.fill();
      // Supporting palm fingers beneath bowl
      drawGripFingers(0, 3.2, 3, true);
      ctx.restore();
      break;
    }
    case 'lotus': {
      ctx.save();
      ctx.rotate(-0.14);
      // Green stem
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(0, -7);
      ctx.stroke();
      // Multi-layered pink sacred lotus petals
      const drawPetal = (ang: number, len: number, wid: number, fill: string) => {
        ctx.save();
        ctx.translate(0, -7);
        ctx.rotate(ang);
        ctx.fillStyle = fill;
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(wid, -len * 0.55, 0, -len);
        ctx.quadraticCurveTo(-wid, -len * 0.55, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      drawPetal(-0.62, 13, 4.5, '#F472B6');
      drawPetal(0.62, 13, 4.5, '#F472B6');
      drawPetal(-0.28, 15, 5.0, '#FB7185');
      drawPetal(0.28, 15, 5.0, '#FB7185');
      drawPetal(0, 16.5, 5.2, '#FDA4AF');
      // Golden center
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(0, -8.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
      drawGripFingers(0, 1.8, 3, false);
      ctx.restore();
      break;
    }
    case 'wand': {
      ctx.save();
      ctx.rotate(-0.25);
      // Tapered dark-wood magic wand shaft
      ctx.fillStyle = '#451A03';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-1.2, -24);
      ctx.lineTo(1.2, -24);
      ctx.lineTo(2.4, 9);
      ctx.lineTo(-2.4, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing star tip + soft aura
      const aura = ctx.createRadialGradient(0, -26, 1, 0, -26, 12);
      aura.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
      aura.addColorStop(0.5, 'rgba(56, 189, 248, 0.45)');
      aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -26, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const rad = k % 2 === 0 ? 5.6 : 2.4;
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
        if (k === 0) ctx.moveTo(Math.cos(a) * rad, -26 + Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, -26 + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      drawGripFingers(0, 1.2, 3, false);
      ctx.restore();
      break;
    }
    default:
      break;
  }

  ctx.restore();
}

// ============================================================================
// Quadruped Species Priority Resolver & Articulated 4-Legged Procedural Renderer
// ============================================================================

export type QuadrupedSpeciesId =
  | 'horse'
  | 'bull'
  | 'dog'
  | 'wolf'
  | 'lion'
  | 'tiger'
  | 'elephant'
  | 'deer'
  | 'camel';

export const QUADRUPED_SPECIES_LIST: readonly QuadrupedSpeciesId[] = [
  'horse',
  'bull',
  'dog',
  'wolf',
  'lion',
  'tiger',
  'elephant',
  'deer',
  'camel',
] as const;

const QUADRUPED_SPECIES_ALIASES: Record<string, QuadrupedSpeciesId> = {
  horse: 'horse',
  stallion: 'horse',
  mare: 'horse',
  pony: 'horse',
  steed: 'horse',
  ghoda: 'horse',
  bull: 'bull',
  ox: 'bull',
  cow: 'bull',
  nandi: 'bull',
  dog: 'dog',
  hound: 'dog',
  puppy: 'dog',
  wolf: 'wolf',
  lion: 'lion',
  lioness: 'lion',
  tiger: 'tiger',
  tigress: 'tiger',
  elephant: 'elephant',
  hathi: 'elephant',
  deer: 'deer',
  stag: 'deer',
  buck: 'deer',
  fawn: 'deer',
  camel: 'camel',
  dromedary: 'camel',
};

/**
 * Resolves a character's quadruped species strictly from `spec.species`.
 * Always takes priority over human style presets (`illustrated`, `cartoon`, etc.)
 * so animals NEVER fall back to bipedal humans.
 */
export function resolveQuadrupedSpecies(
  spec: Partial<BlueprintCharacterSpec> | Partial<BlueprintPropSpec> | undefined | null,
): QuadrupedSpeciesId | null {
  if (!spec || typeof spec.species !== 'string') return null;
  const cleaned = spec.species
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!cleaned) return null;
  if (cleaned in QUADRUPED_SPECIES_ALIASES) {
    return QUADRUPED_SPECIES_ALIASES[cleaned];
  }
  for (const [alias, canonical] of Object.entries(QUADRUPED_SPECIES_ALIASES)) {
    if (cleaned === alias || cleaned.endsWith(`_${alias}`) || cleaned.startsWith(`${alias}_`)) {
      return canonical;
    }
  }
  return null;
}

function defaultQuadrupedPalette(species: QuadrupedSpeciesId): {
  coat: string;
  coatDark: string;
  mane: string;
  hoof: string;
  saddle: string;
} {
  switch (species) {
    case 'horse':
      return { coat: '#F1ECE4', coatDark: '#D5CBBF', mane: '#6B4423', hoof: '#292524', saddle: '#B45309' };
    case 'bull':
      return { coat: '#7C4D33', coatDark: '#5B3623', mane: '#3B2314', hoof: '#1C1917', saddle: '#D97706' };
    case 'dog':
      return { coat: '#C68B59', coatDark: '#9A683F', mane: '#6E4726', hoof: '#442C18', saddle: '#DC2626' };
    case 'wolf':
      return { coat: '#788496', coatDark: '#525C6B', mane: '#374151', hoof: '#1F2937', saddle: '#38BDF8' };
    case 'lion':
      return { coat: '#D99B4E', coatDark: '#B87B32', mane: '#7C3F1D', hoof: '#451A03', saddle: '#F59E0B' };
    case 'tiger':
      return { coat: '#EA7A23', coatDark: '#C45E14', mane: '#1E1B18', hoof: '#27272A', saddle: '#F59E0B' };
    case 'elephant':
      return { coat: '#7D8591', coatDark: '#5B626E', mane: '#475569', hoof: '#334155', saddle: '#DC2626' };
    case 'deer':
      return { coat: '#B57A4A', coatDark: '#8F5B33', mane: '#6B4226', hoof: '#292524', saddle: '#F59E0B' };
    case 'camel':
      return { coat: '#D4A56A', coatDark: '#B3844B', mane: '#8A6030', hoof: '#3F2E1E', saddle: '#B91C1C' };
  }
}

/**
 * Renders a broadcast-grade, articulated 4-legged procedural quadruped in canonical `+X`-facing
 * character local coordinates (hooves/paws grounded cleanly at `y = 95`).
 * Zero per-frame allocations; supports walking/running diagonal gait, blinking, speaking jaw,
 * species-specific anatomy, and JSON color overrides.
 */
export function drawProceduralQuadrupedSpecies2D(
  ctx: CanvasRenderingContext2D,
  opts: {
    species: QuadrupedSpeciesId;
    spec: BlueprintCharacterSpec;
    customAp: ResolvedCharacterCustomAppearance;
    styleAccent: string;
    globalSec: number;
    isWalking: boolean;
    isRunning: boolean;
    isSpeaking: boolean;
    mouth: number;
    blink: number;
    outlineColor?: string;
    rimColor?: string;
  },
): void {
  const {
    species,
    spec,
    customAp,
    styleAccent,
    globalSec,
    isWalking,
    isRunning,
    isSpeaking,
    mouth,
    blink,
    outlineColor = '#1E293B',
    rimColor = '#FDE68A',
  } = opts;

  const defPal = defaultQuadrupedPalette(species);
  const coat =
    (customAp.hasExplicitSkinTone && customAp.skinTone) ||
    (customAp.hasExplicitOutfitColor && customAp.topColor) ||
    defPal.coat;
  const coatDark = customAp.hasExplicitBottomColor && customAp.bottomColor ? customAp.bottomColor : defPal.coatDark;
  const maneCol = customAp.hasExplicitHairColor && customAp.hairColor ? customAp.hairColor : defPal.mane;
  const hoofCol = customAp.hasExplicitShoeColor && customAp.shoeColor ? customAp.shoeColor : defPal.hoof;
  const saddleCol = customAp.hasExplicitAccentColor && customAp.accentColor ? customAp.accentColor : styleAccent || defPal.saddle;

  const isLocomoting = isWalking || isRunning;
  const gaitFreq = isRunning ? 9.8 : isWalking ? 6.4 : 2.1;
  const phase = globalSec * gaitFreq;
  const strideBob = isLocomoting ? Math.abs(Math.sin(phase)) * (isRunning ? -5.2 : -2.6) : Math.sin(globalSec * 2.1) * 1.1;
  const torsoPitch = isLocomoting ? Math.sin(phase * 2) * (isRunning ? 0.072 : 0.024) : 0;

  // Proportions per species (hoof/paw floor fixed at y = 95)
  const isElephant = species === 'elephant';
  const isHorse = species === 'horse';
  const isDeer = species === 'deer';
  const isCamel = species === 'camel';
  const isBull = species === 'bull';
  const isLion = species === 'lion';
  const isTiger = species === 'tiger';
  const isCanine = species === 'dog' || species === 'wolf';

  const isRearView = spec.facing === 'back' || spec.pose === 'back_view';
  if (isRearView) {
    // Dedicated symmetric rear view for quadruped companions (no sideways eye/snout, vertical knee-lift gait)
    const rumpW = isElephant ? 34 : isBull ? 28 : isHorse || isCamel ? 24 : 20;
    const rumpH = isElephant ? 28 : isBull ? 24 : 21;
    const rumpCy = (isElephant ? 24 : isCanine ? 36 : 26) + strideBob;
    const rearHipY = rumpCy + rumpH * 0.58;
    const legR = isElephant ? 10.5 : isBull ? 7.2 : isDeer ? 4.4 : 6.2;
    const legAnk = isElephant ? 8.5 : isDeer ? 2.8 : 4.2;
    const isHoovedRear = isHorse || isBull || isDeer || isCamel;

    const drawRearLeg = (side: -1 | 1, pOffset: number) => {
      const lift = isLocomoting ? Math.max(0, Math.sin(phase + pOffset)) * (isRunning ? 9 : 5.5) : 0;
      const hx = side * rumpW * 0.52;
      const legLen = Math.max(26, 94 - rearHipY);
      const footYPos = lift <= 0.05 && spec.lockFeetToGround !== false ? 95 : Math.min(95, rearHipY + legLen - lift);
      const foreshorten = Math.max(0.8, 1 - (lift / 10) * 0.2);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = legR * 2 + 2.2;
      ctx.beginPath();
      ctx.moveTo(hx, rearHipY - 3);
      ctx.lineTo(hx, footYPos - 4);
      ctx.stroke();
      ctx.strokeStyle = coatDark;
      ctx.lineWidth = legR * 1.9;
      ctx.stroke();
      ctx.fillStyle = hoofCol;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(hx, footYPos - 3 * foreshorten, legAnk * 1.35, 3.6 * foreshorten, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    drawRearLeg(-1, 0);
    drawRearLeg(1, Math.PI);

    // Rounded hindquarters + dorsal saddle/stripes
    ctx.save();
    ctx.translate(0, rumpCy);
    const rGrad = ctx.createRadialGradient(-rumpW * 0.2, -rumpH * 0.25, 3, 0, 0, Math.max(rumpW, rumpH) * 1.15);
    rGrad.addColorStop(0, coat);
    rGrad.addColorStop(0.8, coat);
    rGrad.addColorStop(1, coatDark);
    ctx.fillStyle = rGrad;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, rumpW, rumpH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (isHorse || isElephant || isCamel) {
      ctx.fillStyle = saddleCol;
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-rumpW * 0.62, -rumpH * 0.96, rumpW * 1.24, rumpH * 0.65, 6);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Top-of-head ears & mane peeking cleanly above the dorsal ridge
    const headTopY = rumpCy - rumpH - (isHorse || isCamel ? 18 : isDeer ? 16 : 8);
    ctx.save();
    ctx.fillStyle = coat;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, headTopY + 12, rumpW * 0.44, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (const s of [-1, 1] as const) {
      ctx.beginPath();
      ctx.ellipse(s * rumpW * 0.34, headTopY - 2, isElephant ? 10 : 4.5, isElephant ? 11 : 8.5, s * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (isHorse || isLion) {
      ctx.fillStyle = maneCol;
      ctx.beginPath();
      ctx.roundRect(-5, headTopY + 2, 10, rumpCy - rumpH - headTopY + 8, 4);
      ctx.fill();
    }
    ctx.restore();

    // Centered flowing tail hanging down the middle of hindquarters
    const rearTailSway = Math.sin(globalSec * (isLocomoting ? 6.5 : 2.8)) * (isLocomoting ? 6 : 3.5);
    ctx.save();
    ctx.lineCap = 'round';
    if (isHorse) {
      ctx.fillStyle = maneCol;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4, rumpCy - rumpH * 0.2);
      ctx.quadraticCurveTo(rearTailSway * 0.5 - 8, rumpCy + 20, rearTailSway - 6, rumpCy + 42);
      ctx.quadraticCurveTo(rearTailSway, rumpCy + 46, rearTailSway + 6, rumpCy + 42);
      ctx.quadraticCurveTo(rearTailSway * 0.5 + 8, rumpCy + 20, 4, rumpCy - rumpH * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (isHoovedRear || isElephant || isLion || isTiger || isCanine) {
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = isCanine ? 10 : 5.5;
      ctx.beginPath();
      ctx.moveTo(0, rumpCy - rumpH * 0.15);
      ctx.quadraticCurveTo(rearTailSway * 0.5, rumpCy + 14, rearTailSway, rumpCy + (isDeer ? 6 : 28));
      ctx.stroke();
      ctx.strokeStyle = coat;
      ctx.lineWidth = isCanine ? 7.5 : 3.4;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const bodyRx = isElephant ? 52 : isHorse || isCamel ? 48 : isBull ? 47 : isDeer ? 40 : 42;
  const bodyRy = isElephant ? 32 : isBull ? 26 : isHorse || isCamel ? 22 : isDeer ? 17 : 20;
  const bodyCy = (isElephant ? 24 : isCanine ? 36 : isDeer ? 28 : 26) + strideBob;
  const frontHipX = bodyRx * 0.62;
  const rearHipX = -bodyRx * 0.64;
  const hipY = bodyCy + bodyRy * 0.56;
  const legUpperR = isElephant ? 11.5 : isBull ? 7.8 : isDeer ? 4.6 : isCanine ? 5.8 : 6.8;
  const legMidR = isElephant ? 9.8 : isBull ? 5.6 : isDeer ? 3.2 : isCanine ? 4.3 : 4.8;
  const legAnkleR = isElephant ? 8.8 : isBull ? 4.4 : isDeer ? 2.6 : isCanine ? 3.5 : 3.8;
  const isHooved = isHorse || isBull || isDeer || isCamel;

  const evalGait = (p: number) => {
    if (!isLocomoting) return { forward: 0, lift: 0, kneeFlex: 0 };
    const s = Math.sin(p);
    const lift = Math.max(0, Math.cos(p)) * (isRunning ? 10 : 6.2);
    const kneeFlex = Math.max(0, Math.cos(p));
    return { forward: s, lift, kneeFlex };
  };

  // True 4-beat lateral walk sequence (`back_left` -> `front_left` -> `back_right` -> `front_right`)
  // and diagonal/bounding gallop phase when running
  const gBL = evalGait(isRunning ? phase + Math.PI - 0.16 : phase);
  const gFL = evalGait(isRunning ? phase : phase - Math.PI * 0.5);
  const gBR = evalGait(isRunning ? phase - 0.16 : phase + Math.PI);
  const gFR = evalGait(isRunning ? phase + Math.PI : phase + Math.PI * 0.5);

  const drawLeg = (hipX: number, isFront: boolean, isFar: boolean, g: { forward: number; lift: number; kneeFlex: number }) => {
    const legLen = Math.max(28, 94 - hipY);
    const reach = isRunning ? 20 : isWalking ? 14 : 0;
    const swingX = g.forward * reach;
    const jointBend = isFront ? -(1.5 + g.kneeFlex * 5.2) : -(5.2 + g.kneeFlex * 4.5);
    const kneeX = hipX + swingX * 0.5 + jointBend;
    const kneeY = hipY + legLen * 0.52 - g.lift * 0.5;
    const footX = hipX + swingX + (isFront ? 2.2 : -1.8);
    const footYPos = g.lift <= 0.05 && spec.lockFeetToGround !== false ? 95 : Math.min(95, hipY + legLen - g.lift);

    const fill = isFar ? coatDark : coat;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Upper segment
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = legUpperR * 2 + 2.4;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY - 3);
    ctx.lineTo(kneeX, kneeY);
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = legUpperR * 2;
    ctx.stroke();

    // Lower segment
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = legMidR * 2 + 2.2;
    ctx.beginPath();
    ctx.moveTo(kneeX, kneeY);
    ctx.lineTo(footX, footYPos - 2);
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = legMidR * 2;
    ctx.stroke();

    // Hoof or Paw grounded strictly at footYPos (<= 95)
    ctx.fillStyle = hoofCol;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (isHooved) {
      ctx.roundRect(footX - legAnkleR * 1.15, footYPos - 6.5, legAnkleR * 2.55, 7.2, 2.5);
    } else {
      ctx.ellipse(footX + 2.4, footYPos - 2.2, legAnkleR * 1.65, legAnkleR * 0.95, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  ctx.save();

  // 1. Far legs (behind torso)
  drawLeg(rearHipX - 3, false, true, gBL);
  drawLeg(frontHipX + 3, true, true, gFL);

  // 2. Articulated tail behind hindquarters
  const tailX = -bodyRx * 0.92;
  const tailY = bodyCy - bodyRy * 0.16;
  const tailWag = Math.sin(globalSec * (isLocomoting ? 7.5 : 3.2)) * (isLocomoting ? 10 : 6);
  ctx.save();
  ctx.lineCap = 'round';
  if (isHorse) {
    // Flowing multi-strand horsehair tail
    ctx.fillStyle = maneCol;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tailX + 2, tailY);
    ctx.quadraticCurveTo(tailX - 24, tailY + 6 + tailWag * 0.4, tailX - 28, tailY + 42 + tailWag);
    ctx.quadraticCurveTo(tailX - 14, tailY + 34 + tailWag * 0.6, tailX - 10, tailY + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (isCanine) {
    // Bushy wolf/dog tail
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 11.5;
    ctx.beginPath();
    ctx.moveTo(tailX + 2, tailY);
    ctx.quadraticCurveTo(tailX - 16, tailY - 12 + tailWag * 0.5, tailX - 28, tailY - 22 + tailWag);
    ctx.stroke();
    ctx.strokeStyle = coat;
    ctx.lineWidth = 8.5;
    ctx.stroke();
  } else if (isDeer) {
    // Short upturned white-underneath deer tail
    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(tailX - 6, tailY - 4 + tailWag * 0.2, 8, 5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Curved tail with tuft (lion, tiger, bull, elephant, camel)
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(tailX + 2, tailY);
    ctx.quadraticCurveTo(tailX - 18, tailY + 12 + tailWag * 0.5, tailX - 26, tailY + 26 + tailWag);
    ctx.stroke();
    ctx.strokeStyle = coat;
    ctx.lineWidth = 3.2;
    ctx.stroke();
    ctx.fillStyle = maneCol;
    ctx.beginPath();
    ctx.ellipse(tailX - 27, tailY + 28 + tailWag, 5.5, 4, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. Torso + Species dorsal features (camel hump / bull hump / royal saddle / tiger stripes)
  ctx.save();
  ctx.translate(0, bodyCy);
  ctx.rotate(torsoPitch);

  if (isCamel) {
    ctx.fillStyle = coat;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(-2, -bodyRy * 0.82, 18, 16, 0, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
  } else if (isBull) {
    ctx.fillStyle = coat;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(bodyRx * 0.38, -bodyRy * 0.72, 15, 11, -0.2, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
  }

  // Main muscular barrel torso
  const bodyGrad = ctx.createLinearGradient(0, -bodyRy, 0, bodyRy);
  bodyGrad.addColorStop(0, coat);
  bodyGrad.addColorStop(0.75, coat);
  bodyGrad.addColorStop(1, coatDark);
  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tiger stripes / Deer spots / Horse royal saddle blanket
  if (isTiger) {
    ctx.fillStyle = '#18181B';
    for (const sx of [-24, -10, 4, 18]) {
      ctx.beginPath();
      ctx.moveTo(sx - 3, -bodyRy * 0.92);
      ctx.lineTo(sx + 3, -bodyRy * 0.92);
      ctx.lineTo(sx, 2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (isDeer) {
    ctx.fillStyle = 'rgba(255, 248, 235, 0.72)';
    for (const [sx, sy] of [[-18, -6], [-6, -9], [8, -7], [-12, 1], [2, 0]]) {
      ctx.beginPath();
      ctx.arc(sx, sy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (isHorse || isElephant || isCamel) {
    // Decorative royal saddle cloth / blanket (honors accentColor / topColor)
    ctx.fillStyle = saddleCol;
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-16, -bodyRy * 0.92, 32, bodyRy * 1.05, 6);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  // 4. Near legs (in front of far legs, aligned cleanly with shoulders & flanks)
  drawLeg(rearHipX + 4, false, false, gBR);
  drawLeg(frontHipX - 3, true, false, gFR);

  // 5. Articulated Neck & Sculpted Species Head
  const headBob = isLocomoting ? Math.sin(phase - 0.5) * (isRunning ? 4 : 2.2) : Math.sin(globalSec * 2.2) * 1.2;
  const neckBaseX = bodyRx * 0.66;
  const neckBaseY = bodyCy - bodyRy * 0.34;
  const headX = isHorse || isCamel ? neckBaseX + 24 : isDeer ? neckBaseX + 20 : isElephant ? neckBaseX + 16 : neckBaseX + 18;
  const headY =
    (isHorse || isCamel ? neckBaseY - 34 : isDeer ? neckBaseY - 30 : isElephant ? neckBaseY - 6 : neckBaseY - 18) +
    headBob;

  ctx.save();
  // Muscular arched neck
  ctx.fillStyle = coat;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(neckBaseX - 10, neckBaseY + 12);
  ctx.quadraticCurveTo(neckBaseX + 4, (neckBaseY + headY) * 0.5, headX - 6, headY - 8);
  ctx.lineTo(headX + 8, headY + 8);
  ctx.quadraticCurveTo(neckBaseX + 16, neckBaseY + 10, neckBaseX + 8, neckBaseY + 20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Flowing Horse Mane along back of neck
  if (isHorse) {
    ctx.fillStyle = maneCol;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(headX - 8, headY - 12);
    ctx.quadraticCurveTo(neckBaseX - 10, (neckBaseY + headY) * 0.45, neckBaseX - 16, neckBaseY + 4);
    ctx.lineTo(neckBaseX - 4, neckBaseY + 8);
    ctx.quadraticCurveTo(neckBaseX + 2, (neckBaseY + headY) * 0.52, headX - 2, headY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Lion lush mane framing head
  if (isLion) {
    ctx.fillStyle = maneCol;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rad = i % 2 === 0 ? 25 : 20;
      const mx = headX + Math.cos(a) * rad;
      const my = headY + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Head + Muzzle
  ctx.fillStyle = coat;
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = 1.8;
  if (isHorse || isCamel || isDeer) {
    // Sleek angled equine/cervine skull & elongated muzzle
    ctx.beginPath();
    ctx.moveTo(headX - 10, headY - 10);
    ctx.lineTo(headX + 6, headY - 11);
    ctx.lineTo(headX + 28, headY + 3);
    ctx.quadraticCurveTo(headX + 29, headY + 12, headX + 20, headY + 13);
    ctx.lineTo(headX - 4, headY + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Nostril
    ctx.fillStyle = outlineColor;
    ctx.beginPath();
    ctx.arc(headX + 22, headY + 5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // Horse bridle strap
    if (isHorse) {
      ctx.strokeStyle = saddleCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(headX + 18, headY - 1);
      ctx.lineTo(headX + 15, headY + 11);
      ctx.moveTo(headX + 16, headY + 5);
      ctx.lineTo(headX - 2, headY - 2);
      ctx.stroke();
    }
  } else if (isElephant) {
    // Elephant skull + curved swaying trunk + ivory tusks + wide ear
    ctx.beginPath();
    ctx.arc(headX + 2, headY, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Wide ear
    ctx.fillStyle = coatDark;
    ctx.beginPath();
    ctx.ellipse(headX - 12, headY + 4, 13, 18, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Swaying trunk
    const trunkSway = Math.sin(globalSec * 2.4) * 6;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(headX + 16, headY + 4);
    ctx.quadraticCurveTo(headX + 28, headY + 22, headX + 22 + trunkSway, headY + 44);
    ctx.stroke();
    ctx.strokeStyle = coat;
    ctx.lineWidth = 8.8;
    ctx.stroke();
    // Ivory tusk
    ctx.fillStyle = '#FEFCE8';
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(headX + 12, headY + 11);
    ctx.quadraticCurveTo(headX + 26, headY + 18, headX + 34, headY + 10);
    ctx.quadraticCurveTo(headX + 24, headY + 12, headX + 13, headY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Bull, Lion, Tiger, Wolf, Dog sculpted head + snout
    ctx.beginPath();
    ctx.ellipse(headX + 2, headY, 16, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isTiger || isLion || isBull ? '#F5E6D3' : coatDark;
    ctx.beginPath();
    ctx.ellipse(headX + 16, headY + 4, 9.5, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Nose tip
    ctx.fillStyle = '#18181B';
    ctx.beginPath();
    ctx.ellipse(headX + 22, headY + 1.5, 3.2, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (isBull) {
      // Curved bull horns
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(headX - 2, headY - 10);
      ctx.quadraticCurveTo(headX + 2, headY - 26, headX + 15, headY - 22);
      ctx.stroke();
    }
  }

  // Ears & Antlers
  if (isDeer) {
    ctx.strokeStyle = '#6B4226';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(headX - 2, headY - 10);
    ctx.lineTo(headX - 8, headY - 28);
    ctx.moveTo(headX - 5, headY - 19);
    ctx.lineTo(headX + 4, headY - 26);
    ctx.moveTo(headX - 7, headY - 24);
    ctx.lineTo(headX - 15, headY - 30);
    ctx.stroke();
  }
  if (!isElephant) {
    ctx.fillStyle = coat;
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(headX - 6, headY - 9);
    ctx.lineTo(headX - 2, headY - 22);
    ctx.lineTo(headX + 4, headY - 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Expressive Eye with natural blinking
  const eyeX = headX + (isElephant ? 9 : 7);
  const eyeY = headY - (isElephant ? 3 : 3.5);
  if (blink > 0.42) {
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(eyeX - 3.5, eyeY);
    ctx.lineTo(eyeX + 3.5, eyeY);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(eyeX + 0.9, eyeY, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(eyeX + 1.5, eyeY - 0.9, 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  // Speaking jaw open when active dialogue speaker
  if (isSpeaking && mouth > 0.12 && !isElephant) {
    ctx.fillStyle = '#7F1D1D';
    ctx.beginPath();
    ctx.ellipse(headX + 18, headY + 9, 4.2, Math.max(1.5, mouth * 4.2), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.restore();
}

