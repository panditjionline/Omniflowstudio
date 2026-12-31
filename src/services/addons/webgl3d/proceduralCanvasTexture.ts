/**
 * OmniFlow Phase 2 Opt-In Helper: Procedural 2D Canvas-to-Texture Generator
 * (`material.canvasMap`) for crisp anime/cartoon eyes, eyelashes, blush, decals,
 * emblems, and multi-layered UI textures purely from JSON — zero external PNG files.
 *
 * Zero top-level runtime `three` import (`import type` only).
 * Textures are rasterized ONCE at `rebuildScene()` and disposed on scene teardown.
 */

import type * as ThreeNS from 'three';

export const WEBGL3D_MAX_CANVAS_MAPS = 8;
export const WEBGL3D_MIN_CANVAS_TEX_SIZE = 128;
export const WEBGL3D_MAX_CANVAS_TEX_SIZE = 512;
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

export interface Webgl3dCanvasMapSpec {
  enabled?: boolean;
  size?: number;
  coordSpace?: 'normalized' | 'pixel';
  backgroundColor?: string;
  transparent?: boolean;
  repeat?: number | [number, number];
  layers?: Webgl3dCanvasMapLayer[];
}

export interface NormalizedWebgl3dCanvasMap {
  enabled: boolean;
  size: number;
  coordSpace: 'normalized' | 'pixel';
  backgroundColor: string | null;
  transparent: boolean;
  repeat: [number, number];
  layers: Webgl3dCanvasMapLayer[];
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
): NormalizedWebgl3dCanvasMap {
  if (!raw || typeof raw !== 'object') {
    return {
      enabled: false,
      size: 256,
      coordSpace: 'normalized',
      backgroundColor: null,
      transparent: false,
      repeat: [1, 1],
      layers: [],
    };
  }
  const layers = Array.isArray(raw.layers) ? raw.layers.slice(0, WEBGL3D_MAX_CANVAS_LAYERS) : [];
  const enabled = raw.enabled !== false && layers.length > 0;
  const rawSize = isFiniteNum(raw.size) ? raw.size : 256;
  const pow2 = rawSize >= 384 ? 512 : rawSize >= 192 ? 256 : 128;
  const size = clamp(pow2, WEBGL3D_MIN_CANVAS_TEX_SIZE, WEBGL3D_MAX_CANVAS_TEX_SIZE);
  const coordSpace = raw.coordSpace === 'pixel' ? 'pixel' : 'normalized';
  const bg = typeof raw.backgroundColor === 'string' && HEX_6_RE.test(raw.backgroundColor.trim())
    ? raw.backgroundColor.trim().toUpperCase()
    : null;
  const transparent = raw.transparent === true || bg === null;
  const repX = Array.isArray(raw.repeat)
    ? clamp(isFiniteNum(raw.repeat[0]) ? raw.repeat[0] : 1, 0.25, 16)
    : isFiniteNum(raw.repeat)
      ? clamp(raw.repeat, 0.25, 16)
      : 1;
  const repY = Array.isArray(raw.repeat)
    ? clamp(isFiniteNum(raw.repeat[1]) ? raw.repeat[1] : repX, 0.25, 16)
    : repX;

  return {
    enabled,
    size,
    coordSpace,
    backgroundColor: bg,
    transparent,
    repeat: [repX, repY],
    layers,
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
    const lineWidth = resolveCoord(layer.strokeWidth, s, spec.coordSpace, 0.02);
    ctx.lineCap = layer.lineCap || 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(0.5, lineWidth);

    const cx = resolveCoord(layer.cx ?? layer.x, s, spec.coordSpace, 0.5);
    const cy = resolveCoord(layer.cy ?? layer.y, s, spec.coordSpace, 0.5);

    if (isFiniteNum(layer.rotationDeg) && Math.abs(layer.rotationDeg) > 0.001) {
      ctx.translate(cx, cy);
      ctx.rotate((layer.rotationDeg * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }

    ctx.beginPath();
    switch (layer.kind) {
      case 'rect': {
        const w = resolveCoord(layer.w, s, spec.coordSpace, 0.4);
        const h = resolveCoord(layer.h, s, spec.coordSpace, 0.4);
        ctx.rect(cx - w * 0.5, cy - h * 0.5, w, h);
        break;
      }
      case 'roundedRect': {
        const w = resolveCoord(layer.w, s, spec.coordSpace, 0.4);
        const h = resolveCoord(layer.h, s, spec.coordSpace, 0.4);
        const rad = Math.min(w * 0.5, h * 0.5, resolveCoord(layer.borderRadius ?? layer.radius, s, spec.coordSpace, 0.06));
        const x0 = cx - w * 0.5;
        const y0 = cy - h * 0.5;
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x0, y0, w, h, rad);
        } else {
          ctx.rect(x0, y0, w, h);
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
          const fs = Math.max(8, resolveCoord(layer.fontSize, s, spec.coordSpace, 0.14));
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
