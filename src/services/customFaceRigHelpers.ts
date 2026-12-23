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

  // Chin beards & lower-face facial hair (e.g. triangular polygon beard starting at lower face cy=-40 down to -18)
  const withinChinX = Math.abs(box.cx - detectedHead.cx) <= detectedHead.rx * (strictUntagged ? 0.78 : 0.98);
  const startsAtLowerFace =
    box.cy - box.ry <= detectedHead.cy + detectedHead.ry * (strictUntagged ? 1.18 : 1.38);
  const endsWithinChinZone =
    box.cy <= detectedHead.cy + detectedHead.ry * (strictUntagged ? 1.75 : isNamedFacialHair ? 2.45 : 2.15) &&
    box.cy + box.ry <= detectedHead.cy + detectedHead.ry * (isNamedFacialHair ? 3.1 : 2.85);
  const narrowerThanShoulders = box.rx <= detectedHead.rx * (strictUntagged ? 0.92 : 1.15);
  const isChinOrFacialHairSpan =
    isNamedFacialHair ||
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
