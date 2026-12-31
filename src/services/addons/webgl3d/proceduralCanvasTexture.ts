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

export const WEBGL3D_MAX_CANVAS_MAPS = 8;
export const WEBGL3D_MIN_CANVAS_TEX_SIZE = 128;
export const WEBGL3D_MAX_CANVAS_TEX_SIZE = 512;
export const WEBGL3D_DRAFT_MAX_CANVAS_TEX_SIZE = 256;
export const WEBGL3D_MAX_CANVAS_LAYERS = 48;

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
  fillGradient?: Webgl3dCanvasGradientSpec;
  stroke?: string;
  strokeWidth?: number;
  lineCap?: CanvasLineCap;
  opacity?: number;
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
  opts?: { isDraft?: boolean },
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
    };
  }
  const layers = Array.isArray(raw.layers) ? raw.layers.slice(0, WEBGL3D_MAX_CANVAS_LAYERS) : [];
  const bumpLayers = Array.isArray(raw.bumpLayers)
    ? raw.bumpLayers.slice(0, WEBGL3D_MAX_CANVAS_LAYERS)
    : [];
  const roughnessLayers = Array.isArray(raw.roughnessLayers)
    ? raw.roughnessLayers.slice(0, WEBGL3D_MAX_CANVAS_LAYERS)
    : [];

  const enabled = raw.enabled !== false && layers.length > 0;
  const maxTexSize = opts?.isDraft ? WEBGL3D_DRAFT_MAX_CANVAS_TEX_SIZE : WEBGL3D_MAX_CANVAS_TEX_SIZE;
  const rawSize = isFiniteNumber(raw.size) ? raw.size : 256;
  const pow2 = rawSize >= 384 ? 512 : rawSize >= 192 ? 256 : 128;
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
  if (typeof layer.fill === 'string' && HEX_6_RE.test(layer.fill.trim())) {
    return layer.fill.trim().toUpperCase();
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

  const result: ProceduralCanvasTextureSet = { map };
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

