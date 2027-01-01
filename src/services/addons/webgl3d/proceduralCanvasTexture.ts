/**
 * OmniFlow Phase 2 Opt-In Helper: Procedural 2D Canvas-to-Texture Generator
 * (`material.canvasMap`) for crisp anime/cartoon eyes, eyelashes, blush, decals,
 * emblems, and multi-layered UI textures purely from JSON — zero external PNG files.
 *
 * Zero top-level runtime `three` import (`import type` only).
 * Textures are rasterized ONCE at `rebuildScene()` and disposed on scene teardown.
 */

import type * as ThreeNS from 'three';
import {
  clampNumeric,
  isFiniteNumber,
  pickNumericOverride,
  resolveWithOverrides,
  sanitizeStrictHex6,
} from './overrideResolver';
import {
  createAudioDriveEvalScratch,
  evaluateAudioDriveTracksInto,
  normalizeWebgl3dAudioDrive,
  type AudioDriveEnvelopes,
  type NormalizedAudioDrive,
  type Webgl3dAudioDriveSpec,
} from './audioDriveHelper';

export const WEBGL3D_MAX_CANVAS_MAPS = 8;
export const WEBGL3D_MIN_CANVAS_TEX_SIZE = 128;
export const WEBGL3D_MAX_CANVAS_TEX_SIZE = 512;
export const WEBGL3D_ULTRA_MAX_CANVAS_TEX_SIZE = 1024;
export const WEBGL3D_DRAFT_MAX_CANVAS_TEX_SIZE = 256;
export const WEBGL3D_MAX_CANVAS_LAYERS = 48;
export const WEBGL3D_MAX_CANVAS_STATES = 16;
export const WEBGL3D_DEFAULT_ANIMATED_CANVAS_FPS_CAP = 24;
export const WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_DRAFT = 0;
export const WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_BALANCED = 2;
export const WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_MASTER = 4;
export const WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_ULTRA = 8;

/**
 * Resolves the active animated `canvasMap` cap per quality tier:
 * - `draft`: 0 (falls back to frame-0 static texture)
 * - `balanced` / default: 2
 * - `master`: 4
 * - `ultra` (GPU): 8 (demotes to balanced `2` on software GL)
 */
export function resolveWebgl3dAnimatedCanvasMapCap(
  qualityMode?: string | null,
  isSoftwareGl = false,
): number {
  const q = typeof qualityMode === 'string' ? qualityMode.trim().toLowerCase() : 'balanced';
  if (q === 'draft') return WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_DRAFT;
  if (q === 'ultra') {
    return isSoftwareGl
      ? WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_BALANCED
      : WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_ULTRA;
  }
  if (q === 'master') return WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_MASTER;
  return WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_BALANCED;
}

export interface Webgl3dCanvasMapLayerKeyframe {
  t?: number;
  atSec?: number;
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  w?: number;
  h?: number;
  r?: number;
  rx?: number;
  ry?: number;
  rotationDeg?: number;
  opacity?: number;
  fill?: string;
  color?: string;
  stroke?: string;
  strokeWidth?: number;
  startDeg?: number;
  endDeg?: number;
  easing?: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'step';
}

export interface Webgl3dCanvasMapStateKeyframe {
  t?: number;
  atSec?: number;
  state: string | number;
}

export interface NormalizedCanvasMapStateKeyframe {
  t: number | null;
  atSec: number | null;
  state: string | number;
}

export interface Webgl3dCanvasGradientStop {
  offset: number;
  color: string;
}

export interface Webgl3dCanvasGradientSpec {
  type?: 'linear' | 'radial';
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  cx?: number;
  cy?: number;
  r?: number;
  r0?: number;
  stops: Webgl3dCanvasGradientStop[];
}

export interface Webgl3dCanvasMapLayer {
  kind: 'rect' | 'roundedRect' | 'circle' | 'ellipse' | 'arc' | 'polygon' | 'polyline' | 'bezier' | 'text';
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  w?: number;
  h?: number;
  r?: number;
  rx?: number;
  ry?: number;
  radius?: number;
  borderRadius?: number;
  startDeg?: number;
  endDeg?: number;
  anticlockwise?: boolean;
  rotationDeg?: number;
  points?: Array<[number, number] | { x?: number; y?: number }>;
  cp1?: [number, number];
  cp2?: [number, number];
  x2?: number;
  y2?: number;
  text?: string;
  fontSize?: number;
  fontWeight?: string;
  align?: CanvasTextAlign;
  fill?: string;
  color?: string;
  fillGradient?: Webgl3dCanvasGradientSpec;
  stroke?: string;
  strokeWidth?: number;
  lineCap?: CanvasLineCap;
  opacity?: number;
  keyframes?: Webgl3dCanvasMapLayerKeyframe[];
  audioDrive?: Webgl3dAudioDriveSpec | Webgl3dAudioDriveSpec[];
}

export interface Webgl3dCanvasBumpMapSpec {
  enabled?: boolean;
  scale?: number;
  invert?: boolean;
}

export interface Webgl3dCanvasRoughnessMapSpec {
  enabled?: boolean;
  range?: [number, number];
  invert?: boolean;
}

export interface Webgl3dCanvasMapReliefSpec {
  bump?: boolean | Webgl3dCanvasBumpMapSpec;
  roughness?: boolean | Webgl3dCanvasRoughnessMapSpec;
}

export interface NormalizedWebgl3dCanvasBumpMap {
  enabled: boolean;
  scale: number;
  invert: boolean;
}

export interface NormalizedWebgl3dCanvasRoughnessMap {
  enabled: boolean;
  range: [number, number];
  invert: boolean;
}

export interface Webgl3dCanvasMapSpec {
  enabled?: boolean;
  size?: number;
  coordSpace?: 'normalized' | 'pixel';
  backgroundColor?: string;
  transparent?: boolean;
  alphaCutout?: boolean;
  repeat?: number | [number, number];
  layers?: Webgl3dCanvasMapLayer[];
  maps?: Webgl3dCanvasMapReliefSpec;
  bumpLayers?: Webgl3dCanvasMapLayer[];
  roughnessLayers?: Webgl3dCanvasMapLayer[];
  atlasId?: string;
  atlasSlot?: 0 | 1 | 2 | 3 | number;
  /** Opt-in animated canvas texture (default OFF -> 100% static, zero per-frame redraws). */
  animated?: boolean;
  /** Max texture redraw rate for animated `canvasMap` (default 24 fps, clamped 1..60). */
  fpsCap?: number;
  /** Optional named state layers map for crisp expressions / HUD / flipbook swaps. */
  states?: Record<string, Webgl3dCanvasMapLayer[]>;
  /** Optional deterministic step-hold keyframes switching between named `states`. */
  stateKeyframes?: Webgl3dCanvasMapStateKeyframe[];
  /** Optional audioDrive tracks targeting `stateIndex` or layer transforms. */
  audioDrive?: Webgl3dAudioDriveSpec | Webgl3dAudioDriveSpec[];
}

export interface NormalizedWebgl3dCanvasMap {
  enabled: boolean;
  size: number;
  coordSpace: 'normalized' | 'pixel';
  backgroundColor: string | null;
  transparent: boolean;
  alphaCutout: boolean;
  repeat: [number, number];
  layers: Webgl3dCanvasMapLayer[];
  bump: NormalizedWebgl3dCanvasBumpMap;
  roughness: NormalizedWebgl3dCanvasRoughnessMap;
  bumpLayers: Webgl3dCanvasMapLayer[];
  roughnessLayers: Webgl3dCanvasMapLayer[];
  atlasId: string | null;
  atlasSlot: 0 | 1 | 2 | 3;
  animated: boolean;
  fpsCap: number;
  stateNames: string[];
  states: Record<string, Webgl3dCanvasMapLayer[]>;
  stateKeyframes: NormalizedCanvasMapStateKeyframe[];
  hasLayerKeyframes: boolean;
  audioDrive: NormalizedAudioDrive[];
  hasAudioDrive: boolean;
}

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeHex(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && HEX_6_RE.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return fallback;
}

export function normalizeWebgl3dCanvasMap(
  raw: Webgl3dCanvasMapSpec | undefined,
  opts?: { isDraft?: boolean; maxTexSize?: number },
): NormalizedWebgl3dCanvasMap {
  const emptyBump: NormalizedWebgl3dCanvasBumpMap = { enabled: false, scale: 0.04, invert: false };
  const emptyRough: NormalizedWebgl3dCanvasRoughnessMap = {
    enabled: false,
    range: [0.25, 0.9],
    invert: false,
  };
  if (!raw || typeof raw !== 'object') {
    return {
      enabled: false,
      size: 256,
      coordSpace: 'normalized',
      backgroundColor: null,
      transparent: false,
      alphaCutout: false,
      repeat: [1, 1],
      layers: [],
      bump: emptyBump,
      roughness: emptyRough,
      bumpLayers: [],
      roughnessLayers: [],
      atlasId: null,
      atlasSlot: 0,
      animated: false,
      fpsCap: WEBGL3D_DEFAULT_ANIMATED_CANVAS_FPS_CAP,
      stateNames: [],
      states: {},
      stateKeyframes: [],
      hasLayerKeyframes: false,
      audioDrive: [],
      hasAudioDrive: false,
    };
  }
  const normalizeCanvasLayer = (layer: Webgl3dCanvasMapLayer): Webgl3dCanvasMapLayer => {
    if (!layer || typeof layer !== 'object') return layer;
    if (layer.fill === undefined && typeof layer.color === 'string' && layer.color.trim()) {
      return { ...layer, fill: layer.color.trim() };
    }
    return layer;
  };
  const layers = Array.isArray(raw.layers)
    ? raw.layers.slice(0, WEBGL3D_MAX_CANVAS_LAYERS).map(normalizeCanvasLayer)
    : [];
  const bumpLayers = Array.isArray(raw.bumpLayers)
    ? raw.bumpLayers.slice(0, WEBGL3D_MAX_CANVAS_LAYERS).map(normalizeCanvasLayer)
    : [];
  const roughnessLayers = Array.isArray(raw.roughnessLayers)
    ? raw.roughnessLayers.slice(0, WEBGL3D_MAX_CANVAS_LAYERS).map(normalizeCanvasLayer)
    : [];

  const states: Record<string, Webgl3dCanvasMapLayer[]> = {};
  const stateNames: string[] = [];
  if (raw.states && typeof raw.states === 'object' && !Array.isArray(raw.states)) {
    const keys = Object.keys(raw.states);
    for (let ki = 0; ki < keys.length && stateNames.length < WEBGL3D_MAX_CANVAS_STATES; ki++) {
      const k = keys[ki].trim();
      if (!k) continue;
      const arr = raw.states[keys[ki]];
      if (!Array.isArray(arr)) continue;
      states[k] = arr.slice(0, WEBGL3D_MAX_CANVAS_LAYERS).map(normalizeCanvasLayer);
      stateNames.push(k);
    }
  }
  const stateKeyframes: NormalizedCanvasMapStateKeyframe[] = [];
  if (Array.isArray(raw.stateKeyframes)) {
    for (let si = 0; si < Math.min(raw.stateKeyframes.length, 64); si++) {
      const sk = raw.stateKeyframes[si];
      if (!sk || typeof sk !== 'object') continue;
      const stateVal =
        typeof sk.state === 'string' && sk.state.trim()
          ? sk.state.trim()
          : isFiniteNumber(sk.state)
            ? Math.max(0, Math.round(sk.state))
            : null;
      if (stateVal === null) continue;
      stateKeyframes.push({
        t: isFiniteNumber(sk.t) ? clamp(sk.t, 0, 1) : null,
        atSec: isFiniteNumber(sk.atSec) ? Math.max(0, sk.atSec) : null,
        state: stateVal,
      });
    }
    stateKeyframes.sort((a, b) => {
      if (a.atSec !== null && b.atSec !== null) return a.atSec - b.atSec;
      return (a.t ?? 0) - (b.t ?? 0);
    });
  }
  const hasLayerKeyframes =
    layers.some((l) => Array.isArray(l?.keyframes) && l.keyframes.length > 0) ||
    stateNames.some((n) => states[n].some((l) => Array.isArray(l?.keyframes) && l.keyframes.length > 0));
  const audioDrive = normalizeWebgl3dAudioDrive(raw.audioDrive);
  const hasLayerAudioDrive =
    layers.some((l) => Boolean(l?.audioDrive)) ||
    stateNames.some((n) => states[n].some((l) => Boolean(l?.audioDrive)));
  const hasAudioDrive = audioDrive.length > 0 || hasLayerAudioDrive;
  const animated = raw.animated === true;
  const fpsCap = clampNumeric(
    isFiniteNumber(raw.fpsCap) ? Math.round(raw.fpsCap) : WEBGL3D_DEFAULT_ANIMATED_CANVAS_FPS_CAP,
    1,
    60,
  );

  const hasRenderableState = stateNames.some((n) => states[n].length > 0);
  const enabled = raw.enabled !== false && (layers.length > 0 || hasRenderableState);
  const maxTexSize =
    typeof opts?.maxTexSize === 'number' && Number.isFinite(opts.maxTexSize) && opts.maxTexSize >= WEBGL3D_MIN_CANVAS_TEX_SIZE
      ? Math.min(WEBGL3D_ULTRA_MAX_CANVAS_TEX_SIZE, Math.round(opts.maxTexSize))
      : opts?.isDraft
        ? WEBGL3D_DRAFT_MAX_CANVAS_TEX_SIZE
        : WEBGL3D_MAX_CANVAS_TEX_SIZE;
  const rawSize = isFiniteNumber(raw.size) ? raw.size : 256;
  const pow2 = rawSize >= 768 ? 1024 : rawSize >= 384 ? 512 : rawSize >= 192 ? 256 : 128;
  const size = clampNumeric(pow2, WEBGL3D_MIN_CANVAS_TEX_SIZE, maxTexSize);
  const coordSpace = raw.coordSpace === 'pixel' ? 'pixel' : 'normalized';
  const bg =
    typeof raw.backgroundColor === 'string' && HEX_6_RE.test(raw.backgroundColor.trim())
      ? sanitizeStrictHex6(raw.backgroundColor, '#000000')
      : null;
  const alphaCutout = raw.alphaCutout === true;
  const transparent =
    alphaCutout || raw.transparent === false
      ? false
      : raw.transparent === true || bg === null;
  const repX = Array.isArray(raw.repeat)
    ? clampNumeric(isFiniteNumber(raw.repeat[0]) ? raw.repeat[0] : 1, 0.25, 16)
    : isFiniteNumber(raw.repeat)
      ? clampNumeric(raw.repeat, 0.25, 16)
      : 1;
  const repY = Array.isArray(raw.repeat)
    ? clampNumeric(isFiniteNumber(raw.repeat[1]) ? raw.repeat[1] : repX, 0.25, 16)
    : repX;

  const resolvedBump = resolveWithOverrides<Record<string, any>>(
    { enabled: bumpLayers.length > 0 || (raw.maps?.bump !== undefined && raw.maps.bump !== false), scale: 0.04, invert: false },
    raw.maps?.bump as boolean | Record<string, any> | undefined,
    { numericKeys: ['scale'] },
  );
  const bumpObj = resolvedBump && typeof resolvedBump === 'object' ? resolvedBump : null;
  const bump: NormalizedWebgl3dCanvasBumpMap = {
    enabled:
      resolvedBump === true ||
      (Boolean(bumpObj) && bumpObj!.enabled !== false),
    scale: clampNumeric(pickNumericOverride(bumpObj?.scale, 0.04, 0.04), 0, 0.15),
    invert: bumpObj?.invert === true,
  };

  const resolvedRough = resolveWithOverrides<Record<string, any>>(
    { enabled: roughnessLayers.length > 0 || (raw.maps?.roughness !== undefined && raw.maps.roughness !== false), range: [0.25, 0.9], invert: false },
    raw.maps?.roughness as boolean | Record<string, any> | undefined,
  );
  const roughObj = resolvedRough && typeof resolvedRough === 'object' ? resolvedRough : null;
  const rawRange = Array.isArray(roughObj?.range) ? roughObj!.range : null;
  const rMin = clampNumeric(
    pickNumericOverride(rawRange?.[0], 0.25, 0.25),
    0,
    1,
  );
  const rMax = clampNumeric(
    pickNumericOverride(rawRange?.[1], 0.9, 0.9),
    0,
    1,
  );
  const roughness: NormalizedWebgl3dCanvasRoughnessMap = {
    enabled:
      resolvedRough === true ||
      (Boolean(roughObj) && roughObj!.enabled !== false),
    range: rMin <= rMax ? [rMin, rMax] : [rMax, rMin],
    invert: roughObj?.invert === true,
  };

  const atlasId =
    typeof raw.atlasId === 'string' && raw.atlasId.trim() ? raw.atlasId.trim() : null;
  const rawAtlasSlot = isFiniteNumber(raw.atlasSlot) ? Math.round(raw.atlasSlot) : 0;
  const atlasSlot = clampNumeric(rawAtlasSlot, 0, 3) as 0 | 1 | 2 | 3;

  return {
    enabled,
    size,
    coordSpace,
    backgroundColor: bg,
    transparent,
    alphaCutout,
    repeat: [repX, repY],
    layers,
    bump,
    roughness,
    bumpLayers,
    roughnessLayers,
    atlasId,
    atlasSlot,
    animated,
    fpsCap,
    stateNames,
    states,
    stateKeyframes,
    hasLayerKeyframes,
    audioDrive,
    hasAudioDrive,
  };
}

function resolveCoord(val: number | undefined, size: number, coordSpace: 'normalized' | 'pixel', fallback: number): number {
  const n = isFiniteNum(val) ? val : fallback;
  return coordSpace === 'pixel' ? n : n * size;
}

function resolvePointTuple(
  pt: [number, number] | { x?: number; y?: number },
  size: number,
  coordSpace: 'normalized' | 'pixel',
): [number, number] {
  if (Array.isArray(pt) && pt.length >= 2) {
    return [resolveCoord(pt[0], size, coordSpace, 0.5), resolveCoord(pt[1], size, coordSpace, 0.5)];
  }
  if (pt && typeof pt === 'object') {
    const obj = pt as { x?: number; y?: number };
    return [resolveCoord(obj.x, size, coordSpace, 0.5), resolveCoord(obj.y, size, coordSpace, 0.5)];
  }
  return [size * 0.5, size * 0.5];
}

function buildFillStyle(
  ctx: CanvasRenderingContext2D,
  layer: Webgl3dCanvasMapLayer,
  size: number,
  coordSpace: 'normalized' | 'pixel',
): string | CanvasGradient | null {
  if (layer.fillGradient && Array.isArray(layer.fillGradient.stops) && layer.fillGradient.stops.length > 0) {
    const g = layer.fillGradient;
    let grad: CanvasGradient;
    if (g.type === 'radial') {
      const cx = resolveCoord(g.cx ?? layer.cx ?? layer.x, size, coordSpace, 0.5);
      const cy = resolveCoord(g.cy ?? layer.cy ?? layer.y, size, coordSpace, 0.5);
      const r0 = resolveCoord(g.r0, size, coordSpace, 0);
      const r1 = Math.max(1, resolveCoord(g.r ?? layer.r, size, coordSpace, 0.35));
      grad = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    } else {
      const x1 = resolveCoord(g.x1, size, coordSpace, 0);
      const y1 = resolveCoord(g.y1, size, coordSpace, 0);
      const x2 = resolveCoord(g.x2, size, coordSpace, 0);
      const y2 = resolveCoord(g.y2, size, coordSpace, 1);
      grad = ctx.createLinearGradient(x1, y1, x2, y2);
    }
    for (const stop of g.stops) {
      if (!stop || !isFiniteNum(stop.offset)) continue;
      grad.addColorStop(clamp(stop.offset, 0, 1), sanitizeHex(stop.color, '#FFFFFF'));
    }
    return grad;
  }
  const rawFill =
    typeof layer.fill === 'string' && HEX_6_RE.test(layer.fill.trim())
      ? layer.fill
      : typeof layer.color === 'string' && HEX_6_RE.test(layer.color.trim())
        ? layer.color
        : null;
  if (rawFill) {
    return rawFill.trim().toUpperCase();
  }
  return null;
}

function resolveCanvasMetric(
  val: number | undefined,
  size: number,
  coordSpace: 'normalized' | 'pixel',
  fallbackNormalized: number,
  minPx: number,
  maxPx: number,
): number {
  const n = isFiniteNum(val) ? val : fallbackNormalized;
  if (coordSpace === 'pixel') {
    return clamp(n, minPx, maxPx);
  }
  // Guard against pixel-unit sizes (e.g. fontSize: 32, strokeWidth: 4) authored inside coordSpace: 'normalized'
  const px = n > 1 ? n * (size / 256) : n * size;
  return clamp(px, minPx, maxPx);
}

export function renderCanvasMapToContext(
  ctx: CanvasRenderingContext2D,
  spec: NormalizedWebgl3dCanvasMap,
): void {
  const s = spec.size;
  ctx.clearRect(0, 0, s, s);
  if (spec.backgroundColor) {
    ctx.fillStyle = spec.backgroundColor;
    ctx.fillRect(0, 0, s, s);
  }

  for (let i = 0; i < spec.layers.length; i++) {
    const layer = spec.layers[i];
    if (!layer || typeof layer !== 'object') continue;
    ctx.save();
    if (isFiniteNum(layer.opacity)) {
      ctx.globalAlpha = clamp(layer.opacity, 0, 1);
    }

    const fillStyle = buildFillStyle(ctx, layer, s, spec.coordSpace);
    const strokeHex =
      typeof layer.stroke === 'string' && HEX_6_RE.test(layer.stroke.trim())
        ? layer.stroke.trim().toUpperCase()
        : null;
    const lineWidth = resolveCanvasMetric(
      layer.strokeWidth,
      s,
      spec.coordSpace,
      0.02,
      0.5,
      s * 0.25,
    );
    ctx.lineCap = layer.lineCap || 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(0.5, lineWidth);

    const isRectKind = layer.kind === 'rect' || layer.kind === 'roundedRect';
    const isTopLeftRect =
      isRectKind &&
      layer.cx === undefined &&
      layer.cy === undefined &&
      (isFiniteNum(layer.x) || isFiniteNum(layer.y));
    const rectW = isRectKind ? resolveCoord(layer.w, s, spec.coordSpace, 0.4) : 0;
    const rectH = isRectKind ? resolveCoord(layer.h, s, spec.coordSpace, 0.4) : 0;
    const cx = isTopLeftRect
      ? resolveCoord(layer.x, s, spec.coordSpace, 0) + rectW * 0.5
      : resolveCoord(layer.cx ?? layer.x, s, spec.coordSpace, 0.5);
    const cy = isTopLeftRect
      ? resolveCoord(layer.y, s, spec.coordSpace, 0) + rectH * 0.5
      : resolveCoord(layer.cy ?? layer.y, s, spec.coordSpace, 0.5);

    if (isFiniteNum(layer.rotationDeg) && Math.abs(layer.rotationDeg) > 0.001) {
      ctx.translate(cx, cy);
      ctx.rotate((layer.rotationDeg * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }

    ctx.beginPath();
    switch (layer.kind) {
      case 'rect': {
        ctx.rect(cx - rectW * 0.5, cy - rectH * 0.5, rectW, rectH);
        break;
      }
      case 'roundedRect': {
        const radRaw = layer.borderRadius ?? layer.radius ?? layer.r;
        const rad = Math.min(
          rectW * 0.5,
          rectH * 0.5,
          resolveCanvasMetric(radRaw, s, spec.coordSpace, 0.06, 0, Math.max(rectW, rectH) * 0.5),
        );
        const x0 = cx - rectW * 0.5;
        const y0 = cy - rectH * 0.5;
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x0, y0, rectW, rectH, rad);
        } else {
          ctx.rect(x0, y0, rectW, rectH);
        }
        break;
      }
      case 'circle': {
        const r = Math.max(0.5, resolveCoord(layer.r ?? layer.radius, s, spec.coordSpace, 0.2));
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        break;
      }
      case 'ellipse': {
        const rx = Math.max(0.5, resolveCoord(layer.rx ?? (layer.w !== undefined ? layer.w * 0.5 : undefined), s, spec.coordSpace, 0.2));
        const ry = Math.max(0.5, resolveCoord(layer.ry ?? (layer.h !== undefined ? layer.h * 0.5 : undefined), s, spec.coordSpace, 0.14));
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        break;
      }
      case 'arc': {
        const r = Math.max(0.5, resolveCoord(layer.r ?? layer.radius, s, spec.coordSpace, 0.2));
        const a0 = ((isFiniteNum(layer.startDeg) ? layer.startDeg : 0) * Math.PI) / 180;
        const a1 = ((isFiniteNum(layer.endDeg) ? layer.endDeg : 180) * Math.PI) / 180;
        ctx.arc(cx, cy, r, a0, a1, Boolean(layer.anticlockwise));
        break;
      }
      case 'bezier': {
        const x0 = resolveCoord(layer.x, s, spec.coordSpace, 0.2);
        const y0 = resolveCoord(layer.y, s, spec.coordSpace, 0.5);
        const x2 = resolveCoord(layer.x2, s, spec.coordSpace, 0.8);
        const y2 = resolveCoord(layer.y2, s, spec.coordSpace, 0.5);
        const cp1 = layer.cp1
          ? [resolveCoord(layer.cp1[0], s, spec.coordSpace, 0.35), resolveCoord(layer.cp1[1], s, spec.coordSpace, 0.3)]
          : [(x0 + x2) * 0.5, y0 - s * 0.15];
        ctx.moveTo(x0, y0);
        if (layer.cp2) {
          ctx.bezierCurveTo(
            cp1[0],
            cp1[1],
            resolveCoord(layer.cp2[0], s, spec.coordSpace, 0.65),
            resolveCoord(layer.cp2[1], s, spec.coordSpace, 0.3),
            x2,
            y2,
          );
        } else {
          ctx.quadraticCurveTo(cp1[0], cp1[1], x2, y2);
        }
        break;
      }
      case 'polygon':
      case 'polyline': {
        if (Array.isArray(layer.points) && layer.points.length >= 2) {
          const first = resolvePointTuple(layer.points[0], s, spec.coordSpace);
          ctx.moveTo(first[0], first[1]);
          for (let p = 1; p < layer.points.length; p++) {
            const pt = resolvePointTuple(layer.points[p], s, spec.coordSpace);
            ctx.lineTo(pt[0], pt[1]);
          }
          if (layer.kind === 'polygon') ctx.closePath();
        }
        break;
      }
      case 'text': {
        if (typeof layer.text === 'string' && layer.text.length > 0) {
          const fs = resolveCanvasMetric(
            layer.fontSize,
            s,
            spec.coordSpace,
            0.14,
            8,
            s * 0.8,
          );
          ctx.font = `${layer.fontWeight || 'bold'} ${Math.round(fs)}px sans-serif`;
          ctx.textAlign = layer.align || 'center';
          ctx.textBaseline = 'middle';
          if (fillStyle) {
            ctx.fillStyle = fillStyle;
            ctx.fillText(layer.text, cx, cy);
          }
          if (strokeHex) {
            ctx.strokeStyle = strokeHex;
            ctx.strokeText(layer.text, cx, cy);
          }
        }
        ctx.restore();
        continue;
      }
    }

    if (fillStyle && layer.kind !== 'polyline' && layer.kind !== 'bezier') {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeHex) {
      ctx.strokeStyle = strokeHex;
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function buildProceduralCanvasTexture(
  THREE: typeof ThreeNS,
  spec: NormalizedWebgl3dCanvasMap,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.CanvasTexture | null {
  if (!spec.enabled || typeof document === 'undefined') return null;
  const cvs = document.createElement('canvas');
  cvs.width = spec.size;
  cvs.height = spec.size;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;

  renderCanvasMapToContext(cctx, spec);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (spec.repeat[0] !== 1 || spec.repeat[1] !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(spec.repeat[0], spec.repeat[1]);
  }
  tex.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

/**
 * Pure TS luminance-to-grayscale relief converter (safe for Node unit testing).
 * Converts RGBA pixels to opaque grayscale bytes mapped into `[minVal, maxVal]` with optional inversion.
 */
export function deriveGrayscaleReliefBuffer(
  rgba: Uint8ClampedArray,
  opts?: { minVal?: number; maxVal?: number; invert?: boolean },
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  const minV = clampNumeric(isFiniteNumber(opts?.minVal) ? opts!.minVal! : 0, 0, 1);
  const maxV = clampNumeric(isFiniteNumber(opts?.maxVal) ? opts!.maxVal! : 1, 0, 1);
  const span = maxV - minV;
  const invert = opts?.invert === true;

  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] / 255;
    let lum = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) / 255;
    lum *= alpha;
    if (invert) lum = 1 - lum;
    const mapped = Math.round((minV + lum * span) * 255);
    out[i] = mapped;
    out[i + 1] = mapped;
    out[i + 2] = mapped;
    out[i + 3] = 255;
  }
  return out;
}

export interface ProceduralCanvasTextureSet {
  map: ThreeNS.CanvasTexture | null;
  bumpMap?: ThreeNS.CanvasTexture;
  roughnessMap?: ThreeNS.CanvasTexture;
  canvas?: HTMLCanvasElement;
  ctx?: CanvasRenderingContext2D;
}

function finalizeLinearCanvasTexture(
  THREE: typeof ThreeNS,
  canvas: HTMLCanvasElement,
  repeat: [number, number],
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (repeat[0] !== 1 || repeat[1] !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

/**
 * Builds albedo `CanvasTexture` plus opt-in offscreen `bumpMap` / `roughnessMap` ONCE at rebuildScene().
 * When `maps` / `bumpLayers` / `roughnessLayers` are omitted, zero extra canvases are allocated.
 */
export function buildProceduralCanvasTextureSet(
  THREE: typeof ThreeNS,
  spec: NormalizedWebgl3dCanvasMap,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): ProceduralCanvasTextureSet {
  if (!spec.enabled || typeof document === 'undefined') {
    return { map: null };
  }

  const cvs = document.createElement('canvas');
  cvs.width = spec.size;
  cvs.height = spec.size;
  const cctx = cvs.getContext('2d');
  if (!cctx) return { map: null };
  renderCanvasMapToContext(cctx, spec);

  const map = new THREE.CanvasTexture(cvs);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  if (spec.repeat[0] !== 1 || spec.repeat[1] !== 1) {
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(spec.repeat[0], spec.repeat[1]);
  }
  map.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));
  map.needsUpdate = true;
  disposables.push(map);

  const result: ProceduralCanvasTextureSet = spec.animated
    ? { map, canvas: cvs, ctx: cctx }
    : { map };
  const needBump = spec.bump.enabled;
  const needRough = spec.roughness.enabled;
  if (!needBump && !needRough) return result;

  let albedoPixels: Uint8ClampedArray | null = null;
  const readAlbedoPixels = () => {
    if (!albedoPixels) {
      try {
        albedoPixels = cctx.getImageData(0, 0, spec.size, spec.size).data;
      } catch {
        albedoPixels = null;
      }
    }
    return albedoPixels;
  };

  if (needBump) {
    const bCvs = document.createElement('canvas');
    bCvs.width = spec.size;
    bCvs.height = spec.size;
    const bCtx = bCvs.getContext('2d');
    if (bCtx) {
      if (spec.bumpLayers.length > 0) {
        renderCanvasMapToContext(bCtx, {
          ...spec,
          backgroundColor: '#808080',
          transparent: false,
          layers: spec.bumpLayers,
        });
        if (spec.bump.invert) {
          try {
            const img = bCtx.getImageData(0, 0, spec.size, spec.size);
            const inv = deriveGrayscaleReliefBuffer(img.data, { minVal: 0, maxVal: 1, invert: true });
            img.data.set(inv);
            bCtx.putImageData(img, 0, 0);
          } catch {
            // keep rendered grayscale canvas if getImageData blocked
          }
        }
        result.bumpMap = finalizeLinearCanvasTexture(THREE, bCvs, spec.repeat, maxAnisotropy, disposables);
      } else {
        const px = readAlbedoPixels();
        if (px) {
          const out = deriveGrayscaleReliefBuffer(px, {
            minVal: 0,
            maxVal: 1,
            invert: spec.bump.invert,
          });
          const img = bCtx.createImageData(spec.size, spec.size);
          img.data.set(out);
          bCtx.putImageData(img, 0, 0);
          result.bumpMap = finalizeLinearCanvasTexture(THREE, bCvs, spec.repeat, maxAnisotropy, disposables);
        }
      }
    }
  }

  if (needRough) {
    const rCvs = document.createElement('canvas');
    rCvs.width = spec.size;
    rCvs.height = spec.size;
    const rCtx = rCvs.getContext('2d');
    if (rCtx) {
      if (spec.roughnessLayers.length > 0) {
        renderCanvasMapToContext(rCtx, {
          ...spec,
          backgroundColor: '#808080',
          transparent: false,
          layers: spec.roughnessLayers,
        });
        try {
          const img = rCtx.getImageData(0, 0, spec.size, spec.size);
          const mapped = deriveGrayscaleReliefBuffer(img.data, {
            minVal: spec.roughness.range[0],
            maxVal: spec.roughness.range[1],
            invert: spec.roughness.invert,
          });
          img.data.set(mapped);
          rCtx.putImageData(img, 0, 0);
        } catch {
          // keep rendered grayscale canvas if getImageData blocked
        }
        result.roughnessMap = finalizeLinearCanvasTexture(THREE, rCvs, spec.repeat, maxAnisotropy, disposables);
      } else {
        const px = readAlbedoPixels();
        if (px) {
          const out = deriveGrayscaleReliefBuffer(px, {
            minVal: spec.roughness.range[0],
            maxVal: spec.roughness.range[1],
            invert: spec.roughness.invert,
          });
          const img = rCtx.createImageData(spec.size, spec.size);
          img.data.set(out);
          rCtx.putImageData(img, 0, 0);
          result.roughnessMap = finalizeLinearCanvasTexture(THREE, rCvs, spec.repeat, maxAnisotropy, disposables);
        }
      }
    }
  }

  return result;
}

// ---------- Batch 5: Opt-In Animated `canvasMap` Pure Evaluators & Dirty-Check Renderer ----------

function evalCanvasEasing(u: number, easing?: string): number {
  const t = clamp(u, 0, 1);
  switch (easing) {
    case 'step':
      return t >= 1 ? 1 : 0;
    case 'easeIn':
      return t * t;
    case 'easeOut':
      return 1 - (1 - t) * (1 - t);
    case 'easeInOut':
      return t * t * (3 - 2 * t);
    case 'linear':
    default:
      return t;
  }
}

const ANIM_NUMERIC_LAYER_KEYS = [
  'x',
  'y',
  'cx',
  'cy',
  'w',
  'h',
  'r',
  'rx',
  'ry',
  'rotationDeg',
  'opacity',
  'strokeWidth',
  'startDeg',
  'endDeg',
] as const;

export function evaluateCanvasMapStateAtTime(
  spec: NormalizedWebgl3dCanvasMap,
  tSec: number,
  shotProgress: number,
  explicitStateIdx?: number | null,
): { stateIndex: number; stateName: string | null; layers: Webgl3dCanvasMapLayer[] } {
  const stateCount = spec.stateNames.length;
  if (stateCount === 0) {
    return { stateIndex: 0, stateName: null, layers: spec.layers };
  }
  let idx = 0;
  if (isFiniteNum(explicitStateIdx)) {
    idx = clamp(Math.round(explicitStateIdx), 0, stateCount - 1);
  } else if (spec.stateKeyframes.length > 0) {
    const safeT = clamp(isFiniteNum(shotProgress) ? shotProgress : 0, 0, 1);
    const safeSec = Math.max(0, isFiniteNum(tSec) ? tSec : 0);
    let chosen: string | number | null = null;
    for (let i = 0; i < spec.stateKeyframes.length; i++) {
      const kf = spec.stateKeyframes[i];
      const hit = kf.atSec !== null ? safeSec + 1e-6 >= kf.atSec : safeT + 1e-6 >= (kf.t ?? 0);
      if (hit) {
        chosen = kf.state;
      } else {
        break;
      }
    }
    if (typeof chosen === 'number') {
      idx = clamp(Math.round(chosen), 0, stateCount - 1);
    } else if (typeof chosen === 'string') {
      const found = spec.stateNames.indexOf(chosen);
      idx = found >= 0 ? found : 0;
    }
  }
  const stateName = spec.stateNames[idx] ?? null;
  const stateLayers = stateName ? spec.states[stateName] : null;
  return {
    stateIndex: idx,
    stateName,
    layers: stateLayers && stateLayers.length > 0 ? stateLayers : spec.layers,
  };
}

export function evaluateCanvasMapLayerAtTime(
  layer: Webgl3dCanvasMapLayer,
  tSec: number,
  shotProgress: number,
): Webgl3dCanvasMapLayer {
  const kfs = layer.keyframes;
  if (!Array.isArray(kfs) || kfs.length === 0) return layer;

  const safeT = clamp(isFiniteNum(shotProgress) ? shotProgress : 0, 0, 1);
  const safeSec = Math.max(0, isFiniteNum(tSec) ? tSec : 0);
  const useSec = kfs.some((k) => isFiniteNum(k?.atSec));
  const query = useSec ? safeSec : safeT;

  let prevIdx = 0;
  let nextIdx = 0;
  let prevTime = -Infinity;
  let nextTime = Infinity;
  for (let i = 0; i < kfs.length; i++) {
    const k = kfs[i];
    if (!k || typeof k !== 'object') continue;
    const kt = useSec ? (isFiniteNum(k.atSec) ? k.atSec : 0) : clamp(isFiniteNum(k.t) ? k.t : 0, 0, 1);
    if (kt <= query + 1e-6 && kt >= prevTime) {
      prevTime = kt;
      prevIdx = i;
    }
    if (kt >= query - 1e-6 && kt < nextTime) {
      nextTime = kt;
      nextIdx = i;
    }
  }
  const kA = kfs[prevTime === -Infinity ? nextIdx : prevIdx];
  const kB = kfs[nextTime === Infinity ? prevIdx : nextIdx];
  if (!kA && !kB) return layer;

  const tA = prevTime === -Infinity ? nextTime : prevTime;
  const tB = nextTime === Infinity ? prevTime : nextTime;
  const span = tB - tA;
  const u = span > 1e-6 ? evalCanvasEasing((query - tA) / span, kB?.easing ?? kA?.easing) : 0;

  const out: Webgl3dCanvasMapLayer = { ...layer };
  const outRec = out as unknown as Record<string, unknown>;
  const kARec = (kA ?? {}) as Record<string, unknown>;
  const kBRec = (kB ?? {}) as Record<string, unknown>;
  for (let ki = 0; ki < ANIM_NUMERIC_LAYER_KEYS.length; ki++) {
    const key = ANIM_NUMERIC_LAYER_KEYS[ki];
    const vA = isFiniteNum(kARec[key]) ? (kARec[key] as number) : undefined;
    const vB = isFiniteNum(kBRec[key]) ? (kBRec[key] as number) : undefined;
    if (vA !== undefined && vB !== undefined) {
      outRec[key] = vA + (vB - vA) * u;
    } else if (vA !== undefined) {
      outRec[key] = vA;
    } else if (vB !== undefined) {
      outRec[key] = vB;
    }
  }
  const kAFill = typeof kA?.fill === 'string' ? kA.fill : typeof kA?.color === 'string' ? kA.color : undefined;
  const kBFill = typeof kB?.fill === 'string' ? kB.fill : typeof kB?.color === 'string' ? kB.color : undefined;
  if (kAFill !== undefined || kBFill !== undefined) {
    const resolvedFill = u >= 0.5 && kBFill !== undefined ? kBFill : (kAFill ?? kBFill);
    out.fill = resolvedFill;
    out.color = resolvedFill;
  }
  if (typeof kA?.stroke === 'string' || typeof kB?.stroke === 'string') {
    out.stroke = u >= 0.5 && typeof kB?.stroke === 'string' ? kB.stroke : (kA?.stroke ?? kB?.stroke);
  }
  return out;
}

export interface AnimatedCanvasMapHandle {
  spec: NormalizedWebgl3dCanvasMap;
  canvas: HTMLCanvasElement | { width: number; height: number };
  ctx: CanvasRenderingContext2D;
  texture: { needsUpdate: boolean; dispose?: () => void };
  lastFrameKey: string;
  renderCount: number;
  uploadCount: number;
  ownerObject?: unknown;
}

export function computeAnimatedCanvasMapFrameKey(
  spec: NormalizedWebgl3dCanvasMap,
  tSec: number,
  stateIdx: number,
  audioQuantized?: string,
  shotProgress?: number,
): string {
  const safeSec = Math.max(0, isFiniteNum(tSec) ? tSec : 0);
  const fps = clamp(isFiniteNum(spec.fpsCap) ? spec.fpsCap : WEBGL3D_DEFAULT_ANIMATED_CANVAS_FPS_CAP, 1, 60);
  const frameIdx = Math.floor(safeSec * fps + 1e-6);
  const pQ =
    spec.hasLayerKeyframes && isFiniteNum(shotProgress)
      ? Math.floor(clamp(shotProgress, 0, 1) * fps + 1e-6)
      : -1;
  return `${frameIdx}|${stateIdx}|${pQ}|${audioQuantized ?? ''}`;
}

/**
 * Deterministically renders an opt-in animated `canvasMap` at `(tSec, shotProgress, stateIdx)`.
 * Skips redraw and `texture.needsUpdate = true` completely when the quantized frame key
 * (time bucket @ `fpsCap`, active state index, and quantized audioDrive values) is unchanged.
 * Returns `true` iff a redraw + GPU upload was scheduled.
 */
export function renderAnimatedCanvasMapAtTime(
  handle: AnimatedCanvasMapHandle,
  tSec: number,
  shotProgress: number,
  stateIdxOverride?: number | null,
  audioOpts?: { envelopes?: AudioDriveEnvelopes | null; fallbackVoiceLevel?: number },
): boolean {
  const spec = handle.spec;
  if (!spec.enabled || !spec.animated) return false;

  const safeSec = Math.max(0, isFiniteNum(tSec) ? tSec : 0);
  const safeProg = clamp(isFiniteNum(shotProgress) ? shotProgress : 0, 0, 1);

  let resolvedStateOverride = stateIdxOverride ?? null;
  let audioQ = '';
  const mapAudioScratch = spec.audioDrive.length > 0 ? createAudioDriveEvalScratch() : null;
  if (mapAudioScratch) {
    evaluateAudioDriveTracksInto(
      spec.audioDrive,
      audioOpts?.envelopes,
      safeSec,
      mapAudioScratch,
      audioOpts?.fallbackVoiceLevel ?? 0,
    );
    if (mapAudioScratch.hasStateIndex && resolvedStateOverride === null) {
      resolvedStateOverride = mapAudioScratch.stateIndex;
    }
    audioQ = `m:${Math.round(mapAudioScratch.scaleMulX * 100)}:${Math.round(mapAudioScratch.scaleMulY * 100)}:${Math.round(mapAudioScratch.opacity * 100)}:${mapAudioScratch.stateIndex}`;
  }

  const stateEval = evaluateCanvasMapStateAtTime(spec, safeSec, safeProg, resolvedStateOverride);
  if (spec.hasAudioDrive) {
    for (let li = 0; li < stateEval.layers.length; li++) {
      const l = stateEval.layers[li];
      if (!l?.audioDrive) continue;
      const tracks = normalizeWebgl3dAudioDrive(l.audioDrive);
      if (tracks.length === 0) continue;
      const lScratch = createAudioDriveEvalScratch();
      evaluateAudioDriveTracksInto(
        tracks,
        audioOpts?.envelopes,
        safeSec,
        lScratch,
        audioOpts?.fallbackVoiceLevel ?? 0,
      );
      audioQ += `|l${li}:${Math.round(lScratch.scaleMulX * 100)}:${Math.round(lScratch.scaleMulY * 100)}:${Math.round(lScratch.opacity * 100)}`;
    }
  }

  const frameKey = computeAnimatedCanvasMapFrameKey(
    spec,
    safeSec,
    stateEval.stateIndex,
    audioQ,
    safeProg,
  );
  if (handle.lastFrameKey === frameKey) {
    return false;
  }

  const evalLayers =
    spec.hasLayerKeyframes || spec.hasAudioDrive
      ? stateEval.layers.map((layer) => {
          let nextLayer = evaluateCanvasMapLayerAtTime(layer, safeSec, safeProg);
          if (nextLayer.audioDrive) {
            const tracks = normalizeWebgl3dAudioDrive(nextLayer.audioDrive);
            if (tracks.length > 0) {
              const lScratch = createAudioDriveEvalScratch();
              evaluateAudioDriveTracksInto(
                tracks,
                audioOpts?.envelopes,
                safeSec,
                lScratch,
                audioOpts?.fallbackVoiceLevel ?? 0,
              );
              const isRect = nextLayer.kind === 'rect' || nextLayer.kind === 'roundedRect';
              const isCircleOrArc = nextLayer.kind === 'circle' || nextLayer.kind === 'arc';
              const isEllipse = nextLayer.kind === 'ellipse';
              const pxFactor = spec.coordSpace === 'pixel' ? spec.size : 1;
              const baseW = isFiniteNum(nextLayer.w)
                ? nextLayer.w
                : isRect
                  ? 0.4 * pxFactor
                  : undefined;
              const baseH = isFiniteNum(nextLayer.h)
                ? nextLayer.h
                : isRect
                  ? 0.4 * pxFactor
                  : undefined;
              const baseR = isFiniteNum(nextLayer.r)
                ? nextLayer.r
                : isFiniteNum(nextLayer.radius)
                  ? nextLayer.radius
                  : isCircleOrArc
                    ? 0.2 * pxFactor
                    : undefined;
              const baseRx = isFiniteNum(nextLayer.rx)
                ? nextLayer.rx
                : isEllipse
                  ? (isFiniteNum(nextLayer.w) ? nextLayer.w * 0.5 : 0.2 * pxFactor)
                  : undefined;
              const baseRy = isFiniteNum(nextLayer.ry)
                ? nextLayer.ry
                : isEllipse
                  ? (isFiniteNum(nextLayer.h) ? nextLayer.h * 0.5 : 0.14 * pxFactor)
                  : undefined;
              const radialScaleMul =
                Math.abs(lScratch.scaleMulY - 1) >= Math.abs(lScratch.scaleMulX - 1)
                  ? lScratch.scaleMulY
                  : lScratch.scaleMulX;
              nextLayer = {
                ...nextLayer,
                w: baseW !== undefined ? baseW * lScratch.scaleMulX : nextLayer.w,
                h: baseH !== undefined ? baseH * lScratch.scaleMulY : nextLayer.h,
                rx: baseRx !== undefined ? baseRx * lScratch.scaleMulX : nextLayer.rx,
                ry: baseRy !== undefined ? baseRy * lScratch.scaleMulY : nextLayer.ry,
                r: baseR !== undefined ? baseR * radialScaleMul : nextLayer.r,
                opacity: lScratch.hasOpacity
                  ? clamp(lScratch.opacity, 0, 1)
                  : nextLayer.opacity,
              };
            }
          }
          return nextLayer;
        })
      : stateEval.layers;

  renderCanvasMapToContext(handle.ctx, {
    ...spec,
    layers: evalLayers,
  });
  handle.texture.needsUpdate = true;
  handle.lastFrameKey = frameKey;
  handle.renderCount += 1;
  handle.uploadCount += 1;
  return true;
}


