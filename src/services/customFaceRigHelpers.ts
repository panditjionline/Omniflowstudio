export interface HeadRegionBox2D {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface HeadAttachmentShapeHint {
  partRole?: string;
  id?: string;
  name?: string;
}

export function isFacialHairShapeHint(shape?: HeadAttachmentShapeHint): boolean {
  if (!shape) return false;
  const roleStr = String(shape.partRole ?? '').trim().toLowerCase();
  const idStr = String(shape.id ?? shape.name ?? '').trim().toLowerCase();
  const rx = /(?:^|[_-\s])(beard|mustache|moustache|goatee|stubble|whisker|whiskers|sideburn|sideburns)(?:$|[_-\s\d])/i;
  return rx.test(roleStr) || rx.test(idStr);
}

/**
 * Determines whether a `decor` or untagged shape belongs in the articulated `head`
 * transform group (tilt, nod, 3/4 turn shift, facing flip) rather than `torso` space.
 * Properly keeps chin beards and mustaches anchored to the head while leaving collars,
 * necklaces, and chest drapes on the torso.
 */
export function isHeadRegionAttachment2D(
  box: HeadRegionBox2D | null,
  fallbackY: number,
  detectedHead: HeadRegionBox2D | null,
  strictUntagged = false,
  shapeHint?: HeadAttachmentShapeHint,
  detectedMouth?: { cx: number; cy: number } | null,
): boolean {
  if (!detectedHead) return false;
  if (!box) return fallbackY < detectedHead.cy + detectedHead.ry * 1.15;

  const isNamedFacialHair = !strictUntagged && isFacialHairShapeHint(shapeHint);
  const withinHeadX =
    Math.abs(box.cx - detectedHead.cx) <=
    detectedHead.rx * (strictUntagged ? 1.42 : isNamedFacialHair ? 1.85 : 1.75);
  const overlapsHeadY =
    box.cy - box.ry <= detectedHead.cy + detectedHead.ry * 1.15 &&
    box.cy <= detectedHead.cy + detectedHead.ry * (strictUntagged ? 1.12 : 1.32);

  // Explicit mouth-proximity facial hair lock: mustaches/goatees authored just below mouth
  // (e.g. cy=-40 under mouth cy=-45) stay parented to the head even without a beard/mustache id.
  const isNearDetectedMouth = Boolean(
    !strictUntagged &&
      detectedMouth &&
      Math.abs(box.cx - detectedMouth.cx) <= Math.max(18, detectedHead.rx * 1.18) &&
      box.cy - box.ry <= detectedMouth.cy + 16 &&
      box.cy + box.ry >= detectedMouth.cy - 14 &&
      box.cy + box.ry <= detectedHead.cy + detectedHead.ry * 2.55 &&
      box.rx <= detectedHead.rx * 1.18,
  );

  // Chin beards & lower-face facial hair (e.g. triangular polygon beard starting at lower face cy=-40 down to -18)
  const withinChinX = Math.abs(box.cx - detectedHead.cx) <= detectedHead.rx * (strictUntagged ? 0.78 : 1.05);
  const startsAtLowerFace =
    box.cy - box.ry <= detectedHead.cy + detectedHead.ry * (strictUntagged ? 1.18 : 1.52);
  const endsWithinChinZone =
    box.cy <= detectedHead.cy + detectedHead.ry * (strictUntagged ? 1.75 : isNamedFacialHair ? 2.45 : 2.25) &&
    box.cy + box.ry <= detectedHead.cy + detectedHead.ry * (isNamedFacialHair ? 3.1 : 2.85);
  const narrowerThanShoulders = box.rx <= detectedHead.rx * (strictUntagged ? 0.92 : 1.18);
  const isChinOrFacialHairSpan =
    isNamedFacialHair ||
    isNearDetectedMouth ||
    (!strictUntagged && withinChinX && startsAtLowerFace && endsWithinChinZone && narrowerThanShoulders);

  const extendsDeepIntoChest =
    !isChinOrFacialHairSpan &&
    box.cy + box.ry > detectedHead.cy + detectedHead.ry * (strictUntagged ? 1.42 : 1.72) &&
    box.rx > detectedHead.rx * (strictUntagged ? 0.78 : 0.96);

  const isTopHeadgearSpan =
    box.cy < detectedHead.cy - detectedHead.ry * 0.22 &&
    box.cy - box.ry <= detectedHead.cy - detectedHead.ry * 0.5 &&
    box.rx <= detectedHead.rx * 1.95;

  if (strictUntagged && box.rx > detectedHead.rx * 1.38 && !isTopHeadgearSpan) return false;
  return withinHeadX && (overlapsHeadY || isChinOrFacialHairSpan) && !extendsDeepIntoChest;
}

/**
 * Inside the articulated head matrix (`suppressHeadRolePartKf = true`), head-parented
 * `decor` shapes (mustaches, beards, tilaks, crowns) already inherit head nod/tilt/turn
 * and must NOT apply a second `partKeyframes` transform around their own bounding center.
 */
export function shouldSuppressHeadAttachedPartKeyframe(
  canonicalRole: string | undefined,
  suppressHeadRolePartKf: boolean,
): boolean {
  if (!suppressHeadRolePartKf || !canonicalRole) return false;
  return canonicalRole === 'head' || canonicalRole === 'decor';
}

const OVERRIDE_MOUTH_EXPRESSIONS = new Set([
  'happy',
  'laughing',
  'shocked',
  'surprised',
  'angry',
  'sad',
  'focused',
  'serious',
  'confident',
]);

export function shouldOverrideCustomMouthWithExpression(opts: {
  style?: string;
  isCreatureCustomRig: boolean;
  hasModularImageHead: boolean;
  expression: string;
  hasAuthoredFacialHairNearMouth: boolean;
}): boolean {
  if (opts.style === 'custom') return false;
  if (opts.isCreatureCustomRig || opts.hasModularImageHead) return false;
  if (opts.hasAuthoredFacialHairNearMouth) return false;
  return OVERRIDE_MOUTH_EXPRESSIONS.has(String(opts.expression || '').toLowerCase());
}

const BINDI_OR_TILAK_RX =
  /(?:^|[_-\s])(bindi|tilak|tika|teeka|kumkum|sindoor|chandlo|bottu|pottu|third_eye)(?:$|[_-\s\d])/i;

/**
 * Returns true when a shape metadata hint explicitly identifies a forehead bindi, tilak,
 * tika, kumkum, or similar centered forehead mark so it is never treated as static crown headgear.
 */
export function isForeheadBindiOrTilakShape(shape?: HeadAttachmentShapeHint): boolean {
  if (!shape) return false;
  const roleStr = String(shape.partRole ?? '').trim().toLowerCase();
  const idStr = String(shape.id ?? '').trim().toLowerCase();
  const nameStr = String(shape.name ?? '').trim().toLowerCase();
  return BINDI_OR_TILAK_RX.test(roleStr) || BINDI_OR_TILAK_RX.test(idStr) || BINDI_OR_TILAK_RX.test(nameStr);
}

/**
 * Geometric fallback for small unnamed forehead marks (e.g. a plain red circle bindi with
 * `partRole: "decor"` or `"head"` and no `id`/`name`) sitting on the head centerline in the
 * brow/forehead band. Excludes top crowns, wide brims, ears, and eyes.
 */
export function isLikelyForeheadCenterMark(
  box: HeadRegionBox2D | null,
  detectedHead: HeadRegionBox2D | null,
  hasVisibleFill: boolean,
  shapeHint?: HeadAttachmentShapeHint,
): boolean {
  if (isForeheadBindiOrTilakShape(shapeHint)) return true;
  if (!box || !detectedHead || !hasVisibleFill) return false;
  const maxDim = Math.max(box.rx, box.ry) * 2;
  const nearCenterX = Math.abs(box.cx - detectedHead.cx) <= detectedHead.rx * 0.24;
  const smallMark = maxDim > 0 && maxDim <= detectedHead.rx * 0.42;
  const inForeheadBand =
    box.cy >= detectedHead.cy - detectedHead.ry * 0.68 &&
    box.cy <= detectedHead.cy - detectedHead.ry * 0.04;
  return nearCenterX && smallMark && inForeheadBand;
}

/**
 * Computes the exact horizontal midpoint between left and right eyes/eyebrows in local head space,
 * matching `drawCharacterFace()` yaw translation, foreshortening, and 3/4 far-eye perspective nudge.
 */
export function computeProceduralFaceCenterX(opts: {
  isStickman?: boolean;
  isCartoon?: boolean;
  isAnime?: boolean;
  isChibi?: boolean;
  isSideProfile?: boolean;
  hideFarEye?: boolean;
  yawSin?: number;
  yawCos?: number;
}): number {
  const {
    isStickman = false,
    isCartoon = false,
    isAnime = false,
    isChibi = false,
    isSideProfile = false,
    hideFarEye = false,
    yawSin,
    yawCos,
  } = opts;
  const eyeOffset = isChibi ? 9.6 : isAnime ? 8.4 : isCartoon ? 8.0 : isStickman ? 6.2 : 7.2;
  const effectiveYawSin =
    typeof yawSin === 'number' && Number.isFinite(yawSin)
      ? Math.max(-1, Math.min(1, yawSin))
      : isSideProfile
        ? 0.68
        : 0;
  const effectiveYawCos =
    typeof yawCos === 'number' && Number.isFinite(yawCos)
      ? Math.max(-1, Math.min(1, yawCos))
      : isSideProfile
        ? 0.74
        : 1;
  const hasYawTransform = Boolean(isSideProfile) || Math.abs(effectiveYawSin) > 0.04;
  if (!hasYawTransform) return 0;

  const maxShift = isChibi ? 4.4 : isStickman ? 3.8 : 4.8;
  const faceScaleX = Math.max(0.84, 0.84 + 0.16 * Math.max(0, effectiveYawCos));
  const absYawSin = Math.abs(effectiveYawSin);
  const isTurnLeftFace = effectiveYawSin < -0.14;
  const nearEyeSign: -1 | 1 = isTurnLeftFace ? -1 : 1;
  const farEyeSign: -1 | 1 = nearEyeSign === 1 ? -1 : 1;
  const isThreeQuarterEyeView = !hideFarEye && absYawSin > 0.14;
  const get3QEyeCenterX = (rawEx: number): number => {
    if (!isThreeQuarterEyeView) return rawEx;
    const isFar = (rawEx < 0 ? -1 : 1) === farEyeSign;
    return isFar ? rawEx * 0.80 + nearEyeSign * 1.6 : rawEx * 0.94;
  };
  const localMidX = hideFarEye
    ? get3QEyeCenterX(nearEyeSign * eyeOffset)
    : (get3QEyeCenterX(-eyeOffset) + get3QEyeCenterX(eyeOffset)) * 0.5;
  return effectiveYawSin * maxShift + faceScaleX * localMidX;
}

/**
 * Returns the horizontal translation `dx` that anchors a custom bindi/tilak shape group strictly
 * to the rendered eyebrow midpoint (falling back to rendered eye midpoint, then `headCenterX + profileFaceShiftPx`).
 */
export function resolveCustomBindiShiftX(params: {
  bindiCx: number;
  headCenterX: number;
  profileFaceShiftPx: number;
  renderedBrowMidX?: number | null;
  renderedEyeMidX?: number | null;
}): number {
  const { bindiCx, headCenterX, profileFaceShiftPx, renderedBrowMidX, renderedEyeMidX } = params;
  const targetCenterX =
    typeof renderedBrowMidX === 'number' && Number.isFinite(renderedBrowMidX)
      ? renderedBrowMidX
      : typeof renderedEyeMidX === 'number' && Number.isFinite(renderedEyeMidX)
        ? renderedEyeMidX
        : headCenterX + profileFaceShiftPx;
  return targetCenterX - bindiCx;
}

