/**
 * Stage 4 — Batch 1: Universal Object Builder & Parent-Child Rig Constraints.
 *
 * Strictly additive and opt-in:
 * - Zero breaking changes when optional fields (`parentId`, `pivotOffset`,
 *   `attachMode`, `minDeg`, `maxDeg`, `rigConstraint`) are omitted.
 * - Composes clean 6–12 layered volumetric `BlueprintCustomShape[]` arrays using
 *   strictly 6-digit `#RRGGBB` hex colors + separate numeric `opacity`.
 * - Pure deterministic math with zero side effects and zero mutation of inputs.
 */

import type {
  BlueprintAngleLimits,
  BlueprintCustomShape,
  BlueprintPivotOffset,
  BlueprintPropSpec,
  BlueprintRigAttachMode,
  BlueprintRigConstraint,
} from './mp4DirectorService';

export type {
  BlueprintAngleLimits,
  BlueprintPivotOffset,
  BlueprintRigAttachMode,
  BlueprintRigConstraint,
};

export interface RigNodeTransform {
  x: number;
  y: number;
  rotationDeg: number;
  scale: number;
}

export interface RigNodeSpec extends Partial<RigNodeTransform> {
  id?: string;
  parentId?: string;
  pivotOffset?: BlueprintPivotOffset;
  attachMode?: BlueprintRigAttachMode;
  minDeg?: number;
  maxDeg?: number;
  followLag?: number;
  rigConstraint?: BlueprintRigConstraint;
}

export interface ResolvedRigNodeTransform extends RigNodeTransform {
  id: string;
  parentId?: string;
  attachMode?: BlueprintRigAttachMode;
  wasClamped: boolean;
  usedFallback: boolean;
}

export interface ResolveConstraintOptions {
  /** For `hinge`: when true, child rotation stays relative to world axis instead of adding parent rotation. */
  worldSpaceHinge?: boolean;
  /** Override follow interpolation factor (0..1) when `attachMode === 'follow'`. */
  followLag?: number;
}

const DEG_TO_RAD = Math.PI / 180;
const HEX6_RE = /^#[0-9a-fA-F]{6}$/;

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toSafeHex6(raw: string | undefined, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (HEX6_RE.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{8}$/.test(trimmed)) {
    return trimmed.slice(0, 7).toUpperCase();
  }
  return fallback;
}

function shiftHexBrightness(hex: string, delta: number): string {
  const safe = toSafeHex6(hex, '#94A3B8');
  const r = clamp(parseInt(safe.slice(1, 3), 16) + delta, 0, 255);
  const g = clamp(parseInt(safe.slice(3, 5), 16) + delta, 0, 255);
  const b = clamp(parseInt(safe.slice(5, 7), 16) + delta, 0, 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

/**
 * Normalizes optional angle bounds and clamps `angleDeg` deterministically.
 * Swapped bounds (`minDeg > maxDeg`) are normalized safely without throwing.
 */
export function clampRigAngleDeg(
  angleDeg: number,
  minDeg?: number,
  maxDeg?: number,
): { angleDeg: number; wasClamped: boolean } {
  const base = finiteOr(angleDeg, 0);
  const hasMin = typeof minDeg === 'number' && Number.isFinite(minDeg);
  const hasMax = typeof maxDeg === 'number' && Number.isFinite(maxDeg);
  if (!hasMin && !hasMax) {
    return { angleDeg: base, wasClamped: false };
  }
  let lo = hasMin ? minDeg : -Infinity;
  let hi = hasMax ? maxDeg : Infinity;
  if (lo > hi) {
    const tmp = lo;
    lo = hi;
    hi = tmp;
  }
  const clamped = clamp(base, lo, hi);
  return { angleDeg: clamped, wasClamped: Math.abs(clamped - base) > 1e-9 };
}

/**
 * Extracts merged constraint properties from either top-level optional fields
 * or grouped `rigConstraint` (top-level takes precedence if both exist).
 */
export function extractRigConstraint(node: RigNodeSpec | null | undefined): BlueprintRigConstraint | null {
  if (!node || typeof node !== 'object') return null;
  const grp = node.rigConstraint;
  const parentId =
    typeof node.parentId === 'string' && node.parentId.trim()
      ? node.parentId.trim()
      : typeof grp?.parentId === 'string' && grp.parentId.trim()
        ? grp.parentId.trim()
        : undefined;
  const attachMode = node.attachMode ?? grp?.attachMode;
  const pivotOffset = node.pivotOffset ?? grp?.pivotOffset;
  const minDeg =
    typeof node.minDeg === 'number' && Number.isFinite(node.minDeg)
      ? node.minDeg
      : typeof grp?.minDeg === 'number' && Number.isFinite(grp.minDeg)
        ? grp.minDeg
        : undefined;
  const maxDeg =
    typeof node.maxDeg === 'number' && Number.isFinite(node.maxDeg)
      ? node.maxDeg
      : typeof grp?.maxDeg === 'number' && Number.isFinite(grp.maxDeg)
        ? grp.maxDeg
        : undefined;
  const followLag =
    typeof node.followLag === 'number' && Number.isFinite(node.followLag)
      ? node.followLag
      : typeof grp?.followLag === 'number' && Number.isFinite(grp.followLag)
        ? grp.followLag
        : undefined;

  if (
    parentId === undefined &&
    attachMode === undefined &&
    pivotOffset === undefined &&
    minDeg === undefined &&
    maxDeg === undefined &&
    followLag === undefined
  ) {
    return null;
  }

  return { parentId, attachMode, pivotOffset, minDeg, maxDeg, followLag };
}

/**
 * Fast-path guard: returns `false` when a node carries zero Stage 4 optional constraint fields,
 * guaranteeing exact legacy v4/v5 rendering parity.
 */
export function hasRigConstraint(node: RigNodeSpec | null | undefined): boolean {
  return extractRigConstraint(node) !== null;
}

/**
 * Rotates a local `(ox, oy)` offset vector by `rotationDeg` and scales it by `scale`.
 */
export function rotateAndScalePivotOffset(
  offset: BlueprintPivotOffset | undefined,
  rotationDeg: number,
  scale = 1,
): BlueprintPivotOffset {
  const ox = finiteOr(offset?.x, 0) * scale;
  const oy = finiteOr(offset?.y, 0) * scale;
  if (ox === 0 && oy === 0) return { x: 0, y: 0 };
  const rad = finiteOr(rotationDeg, 0) * DEG_TO_RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: ox * cos - oy * sin,
    y: ox * sin + oy * cos,
  };
}

/**
 * Computes a child node's world-space transform relative to a resolved parent transform.
 * - `rigid`: fully inherits parent rotation, scale, and rotated pivot offset.
 * - `hinge`: pins child pivot to parent's rotated offset; rotation is relative (or world-stabilized).
 * - `follow`: smoothly tracks parent's rotated offset using `followLag` (0..1, default 0.35).
 * When no parent/constraint is present, returns the child's own local transform unchanged.
 */
export function resolveParentChildTransform(
  parent: RigNodeTransform | null | undefined,
  child: RigNodeSpec,
  options?: ResolveConstraintOptions,
): ResolvedRigNodeTransform {
  const childId = typeof child.id === 'string' && child.id.trim() ? child.id.trim() : '';
  const localX = finiteOr(child.x, 0);
  const localY = finiteOr(child.y, 0);
  const localRot = finiteOr(child.rotationDeg, 0);
  const localScale = finiteOr(child.scale, 1);

  const constraint = extractRigConstraint(child);
  if (!constraint) {
    return {
      id: childId,
      x: localX,
      y: localY,
      rotationDeg: localRot,
      scale: localScale,
      wasClamped: false,
      usedFallback: false,
    };
  }

  // Angle bounds still apply even if standalone (no parent)
  if (!parent || !constraint.parentId) {
    const clamped = clampRigAngleDeg(localRot, constraint.minDeg, constraint.maxDeg);
    return {
      id: childId,
      parentId: constraint.parentId,
      attachMode: constraint.attachMode,
      x: localX,
      y: localY,
      rotationDeg: clamped.angleDeg,
      scale: localScale,
      wasClamped: clamped.wasClamped,
      usedFallback: Boolean(constraint.parentId && !parent),
    };
  }

  const mode: BlueprintRigAttachMode = constraint.attachMode ?? 'rigid';
  const parentScale = Math.max(0.01, finiteOr(parent.scale, 1));
  const parentRot = finiteOr(parent.rotationDeg, 0);
  const parentX = finiteOr(parent.x, 0);
  const parentY = finiteOr(parent.y, 0);

  const rotatedOffset = rotateAndScalePivotOffset(constraint.pivotOffset, parentRot, parentScale);
  const anchorX = parentX + rotatedOffset.x;
  const anchorY = parentY + rotatedOffset.y;

  if (mode === 'follow') {
    const lag = clamp(finiteOr(options?.followLag ?? constraint.followLag, 0.35), 0, 1);
    const x = localX + (anchorX - localX) * lag;
    const y = localY + (anchorY - localY) * lag;
    const targetRot = localRot + (parentRot - localRot) * lag;
    const clamped = clampRigAngleDeg(targetRot, constraint.minDeg, constraint.maxDeg);
    return {
      id: childId,
      parentId: constraint.parentId,
      attachMode: mode,
      x,
      y,
      rotationDeg: clamped.angleDeg,
      scale: localScale,
      wasClamped: clamped.wasClamped,
      usedFallback: false,
    };
  }

  if (mode === 'hinge') {
    // Use `worldSpaceHinge: true` for child limbs/props whose `minDeg`/`maxDeg` are local-axis limits
    // so parent torso lean cannot clamp and invert the child pose inward.
    const rawRot = options?.worldSpaceHinge ? localRot : parentRot + localRot;
    const clamped = clampRigAngleDeg(rawRot, constraint.minDeg, constraint.maxDeg);
    return {
      id: childId,
      parentId: constraint.parentId,
      attachMode: mode,
      x: anchorX,
      y: anchorY,
      rotationDeg: clamped.angleDeg,
      scale: parentScale * localScale,
      wasClamped: clamped.wasClamped,
      usedFallback: false,
    };
  }

  // 'rigid' default
  const localVec = rotateAndScalePivotOffset({ x: localX, y: localY }, parentRot, parentScale);
  const clamped = clampRigAngleDeg(parentRot + localRot, constraint.minDeg, constraint.maxDeg);
  return {
    id: childId,
    parentId: constraint.parentId,
    attachMode: mode,
    x: anchorX + localVec.x,
    y: anchorY + localVec.y,
    rotationDeg: clamped.angleDeg,
    scale: parentScale * localScale,
    wasClamped: clamped.wasClamped,
    usedFallback: false,
  };
}

/**
 * Resolves an unordered list of rig nodes in parent-before-child order with safe
 * cycle detection and missing-parent fallback. Never mutates input nodes.
 */
export function resolveRigHierarchy(
  nodes: readonly RigNodeSpec[],
  options?: ResolveConstraintOptions,
): Map<string, ResolvedRigNodeTransform> {
  const byId = new Map<string, RigNodeSpec>();
  const orderedIds: string[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!node || typeof node !== 'object') continue;
    const id = typeof node.id === 'string' && node.id.trim() ? node.id.trim() : `__node_${i}`;
    byId.set(id, { ...node, id });
    orderedIds.push(id);
  }

  const resolved = new Map<string, ResolvedRigNodeTransform>();
  const visiting = new Set<string>();

  const solve = (id: string): ResolvedRigNodeTransform | null => {
    const cached = resolved.get(id);
    if (cached) return cached;

    const node = byId.get(id);
    if (!node) return null;

    if (visiting.has(id)) {
      // Break cycle cleanly by falling back to local transform
      const clamped = clampRigAngleDeg(
        finiteOr(node.rotationDeg, 0),
        node.minDeg ?? node.rigConstraint?.minDeg,
        node.maxDeg ?? node.rigConstraint?.maxDeg,
      );
      const fallback: ResolvedRigNodeTransform = {
        id,
        parentId: node.parentId ?? node.rigConstraint?.parentId,
        attachMode: node.attachMode ?? node.rigConstraint?.attachMode,
        x: finiteOr(node.x, 0),
        y: finiteOr(node.y, 0),
        rotationDeg: clamped.angleDeg,
        scale: finiteOr(node.scale, 1),
        wasClamped: clamped.wasClamped,
        usedFallback: true,
      };
      resolved.set(id, fallback);
      return fallback;
    }

    visiting.add(id);
    const constraint = extractRigConstraint(node);
    const parentId = constraint?.parentId;
    const parentTransform =
      parentId && parentId !== id && byId.has(parentId) ? solve(parentId) : null;

    const result = resolveParentChildTransform(parentTransform, node, options);
    visiting.delete(id);
    resolved.set(id, result);
    return result;
  };

  for (const id of orderedIds) {
    solve(id);
  }

  return resolved;
}

export type UniversalObjectArchetype =
  | 'orb'
  | 'cylinder'
  | 'box'
  | 'arch'
  | 'emblem'
  | 'body';

export interface UniversalObjectDescriptor {
  /** Base archetype controlling primary silhouette and bevel geometry. */
  archetype?: UniversalObjectArchetype;
  /** Optional width/height in local prop coordinates (defaults to 40x40). */
  width?: number;
  height?: number;
  /** Optional center offset in local prop coordinates (defaults to 0, 0). */
  cx?: number;
  cy?: number;
  /** Primary 6-digit `#RRGGBB` base color. */
  baseColor: string;
  /** Optional 6-digit `#RRGGBB` accent/trim color. */
  accentColor?: string;
  /** Optional 6-digit `#RRGGBB` highlight/glow color. */
  highlightColor?: string;
  /** Optional 6-digit `#RRGGBB` contact-shadow color (defaults to `#0F172A`). */
  shadowColor?: string;
  /** Optional light direction angle in degrees (0..360, default 45). */
  lightDirectionDeg?: number;
  /** Optional soft outer glow halo opacity (0..0.35, default 0.16). */
  haloOpacity?: number;
  /** Optional border radius for `box` / `body` archetypes. */
  borderRadius?: number;
  /** Optional additional detail layers (capped so total stays cleanly within 6..12 layers). */
  extraLayers?: BlueprintCustomShape[];
}

/**
 * Optional Stage 4 layered shape descriptor helper (`universalObjectBuilder`).
 * Composes 6–12 layered volumetric `BlueprintCustomShape[]` entries with contact shadow,
 * base silhouette, directional bevel/shadow, inner highlight, rim sheen, accent detail,
 * and soft glow halo — strictly using 6-digit `#RRGGBB` hex colors + numeric `opacity`.
 */
export function universalObjectBuilder(descriptor: UniversalObjectDescriptor): BlueprintCustomShape[] {
  const archetype: UniversalObjectArchetype = descriptor.archetype ?? 'orb';
  const w = Math.max(8, finiteOr(descriptor.width, 40));
  const h = Math.max(8, finiteOr(descriptor.height, 40));
  const cx = finiteOr(descriptor.cx, 0);
  const cy = finiteOr(descriptor.cy, 0);
  const rx = w / 2;
  const ry = h / 2;

  const base = toSafeHex6(descriptor.baseColor, '#D97706');
  const dark = shiftHexBrightness(base, -44);
  const light = toSafeHex6(descriptor.highlightColor, shiftHexBrightness(base, 54));
  const accent = toSafeHex6(descriptor.accentColor, shiftHexBrightness(base, 28));
  const shadow = toSafeHex6(descriptor.shadowColor, '#0F172A');
  const haloOpacity = clamp(finiteOr(descriptor.haloOpacity, 0.16), 0, 0.35);
  const lightRad = finiteOr(descriptor.lightDirectionDeg, 45) * DEG_TO_RAD;
  const lx = Math.cos(lightRad);
  const ly = Math.sin(lightRad);
  const borderRadius = clamp(finiteOr(descriptor.borderRadius, Math.min(w, h) * 0.2), 1, Math.min(w, h) * 0.5);

  const layers: BlueprintCustomShape[] = [];

  // Layer 1: Soft radial atmosphere halo
  layers.push({
    kind: 'circle',
    cx,
    cy,
    r: Math.max(rx, ry) * 1.28,
    fill: light,
    opacity: haloOpacity,
  });

  // Layer 2: Ground contact shadow
  layers.push({
    kind: 'ellipse',
    cx,
    cy: cy + ry * 0.92,
    rx: rx * 0.92,
    ry: Math.max(2.5, ry * 0.22),
    fill: shadow,
    opacity: 0.34,
  });

  // Layers 3–6: Archetype silhouette + directional bevel + mid-tone fill + rim highlight
  if (archetype === 'orb' || archetype === 'emblem') {
    const r = Math.min(rx, ry);
    layers.push({
      kind: 'circle',
      cx,
      cy,
      r,
      fill: dark,
      stroke: accent,
      strokeWidth: Math.max(1, r * 0.08),
      opacity: 1,
    });
    layers.push({
      kind: 'circle',
      cx: cx - lx * r * 0.08,
      cy: cy - ly * r * 0.08,
      r: r * 0.88,
      fill: base,
      opacity: 0.98,
    });
    layers.push({
      kind: 'ellipse',
      cx: cx - lx * r * 0.26,
      cy: cy - ly * r * 0.26,
      rx: r * 0.42,
      ry: r * 0.28,
      fill: light,
      opacity: 0.42,
    });
    layers.push({
      kind: archetype === 'emblem' ? 'star' : 'ring',
      cx,
      cy,
      r: r * 0.58,
      ...(archetype === 'emblem'
        ? { innerRadius: r * 0.26, spikes: 6, fill: accent, opacity: 0.85 }
        : { stroke: light, strokeWidth: Math.max(1, r * 0.07), opacity: 0.52 }),
    });
  } else if (archetype === 'cylinder') {
    layers.push({
      kind: 'rounded_rect',
      anchor: 'center',
      x: cx,
      y: cy,
      w,
      h: h * 0.86,
      borderRadius: Math.min(rx, ry * 0.24),
      fill: dark,
      stroke: accent,
      strokeWidth: 1.2,
      opacity: 1,
    });
    layers.push({
      kind: 'rect',
      anchor: 'center',
      x: cx - lx * w * 0.09,
      y: cy,
      w: w * 0.62,
      h: h * 0.82,
      fill: base,
      opacity: 0.96,
    });
    layers.push({
      kind: 'ellipse',
      cx,
      cy: cy - ry * 0.72,
      rx: rx * 0.98,
      ry: Math.max(3, ry * 0.24),
      fill: light,
      stroke: accent,
      strokeWidth: 1,
      opacity: 0.92,
    });
    layers.push({
      kind: 'rect',
      anchor: 'center',
      x: cx - lx * w * 0.24,
      y: cy + ry * 0.04,
      w: Math.max(2.2, w * 0.14),
      h: h * 0.66,
      fill: light,
      opacity: 0.36,
    });
  } else if (archetype === 'arch') {
    layers.push({
      kind: 'rounded_rect',
      anchor: 'center',
      x: cx,
      y: cy + ry * 0.12,
      w,
      h: h * 0.84,
      borderRadius: w * 0.48,
      fill: dark,
      stroke: accent,
      strokeWidth: 1.4,
      opacity: 1,
    });
    layers.push({
      kind: 'rounded_rect',
      anchor: 'center',
      x: cx,
      y: cy + ry * 0.16,
      w: w * 0.78,
      h: h * 0.72,
      borderRadius: w * 0.38,
      fill: base,
      opacity: 0.96,
    });
    layers.push({
      kind: 'rounded_rect',
      anchor: 'center',
      x: cx,
      y: cy + ry * 0.24,
      w: w * 0.48,
      h: h * 0.52,
      borderRadius: w * 0.24,
      fill: shadow,
      opacity: 0.52,
    });
    layers.push({
      kind: 'arc',
      cx,
      cy: cy - ry * 0.04,
      r: rx * 0.74,
      startDeg: 205,
      endDeg: 335,
      stroke: light,
      strokeWidth: 1.6,
      opacity: 0.58,
    });
  } else {
    // 'box' | 'body'
    layers.push({
      kind: 'rounded_rect',
      anchor: 'center',
      x: cx,
      y: cy,
      w,
      h,
      borderRadius,
      fill: dark,
      stroke: accent,
      strokeWidth: 1.2,
      opacity: 1,
    });
    layers.push({
      kind: 'rounded_rect',
      anchor: 'center',
      x: cx - lx * w * 0.05,
      y: cy - ly * h * 0.05,
      w: w * 0.88,
      h: h * 0.86,
      borderRadius: Math.max(1, borderRadius * 0.82),
      fill: base,
      opacity: 0.98,
    });
    layers.push({
      kind: 'rounded_rect',
      anchor: 'center',
      x: cx - lx * w * 0.08,
      y: cy - ry * 0.44,
      w: w * 0.72,
      h: Math.max(3, h * 0.16),
      borderRadius: Math.max(1, borderRadius * 0.4),
      fill: light,
      opacity: 0.34,
    });
    layers.push({
      kind: 'line',
      x1: cx - w * 0.32,
      y1: cy + ry * 0.26,
      x2: cx + w * 0.32,
      y2: cy + ry * 0.26,
      stroke: accent,
      strokeWidth: 1.4,
      lineCap: 'round',
      opacity: 0.7,
    });
  }

  // Layer 7: Crisp specular catchlight dot for volumetric readability
  layers.push({
    kind: 'circle',
    cx: cx - lx * rx * 0.34,
    cy: cy - ly * ry * 0.34,
    r: Math.max(1.4, Math.min(rx, ry) * 0.12),
    fill: '#FFFFFF',
    opacity: 0.62,
  });

  // Append optional extra detail layers while capping total strictly at <= 12 layers
  if (Array.isArray(descriptor.extraLayers) && descriptor.extraLayers.length > 0) {
    const remainingSlots = Math.max(0, 12 - layers.length);
    for (let i = 0; i < Math.min(remainingSlots, descriptor.extraLayers.length); i++) {
      const extra = descriptor.extraLayers[i];
      if (extra && typeof extra === 'object') {
        layers.push({ ...extra });
      }
    }
  }

  return layers;
}

/**
 * Convenience wrapper building a standard `BlueprintPropSpec` (`type: "custom"`)
 * powered by `universalObjectBuilder`, with optional Stage 4 rig constraints.
 */
export function buildLayeredPropSpec(
  descriptor: UniversalObjectDescriptor,
  overrides?: Partial<Omit<BlueprintPropSpec, 'type' | 'customShapes'>>,
): BlueprintPropSpec {
  return {
    type: 'custom',
    ...overrides,
    customShapes: universalObjectBuilder(descriptor),
  };
}
