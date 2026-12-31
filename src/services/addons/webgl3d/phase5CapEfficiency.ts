/**
 * OmniFlow Phase 5C Pure-TypeScript Cap Efficiency Helpers:
 * - `InstancedMesh` transform & deterministic scatter normalizers (max 8/shot, 128 inst, 64 on draft)
 * - Static `mergeGroup` eligibility & attribute normalization (max 16 siblings/batch)
 * - 2×2 Procedural `canvasMap` Texture Atlas tile math (4×256px inside one 512×512 CanvasTexture)
 *
 * STRICT RULES:
 * - ZERO top-level runtime `three` imports (`import type` only).
 * - Strict 6-digit `#RRGGBB` hex colors with separate numeric `opacity`.
 * - Explicit Numeric Override precedence via `overrideResolver.ts`.
 * - 100% opt-in: zero change when `instances`, `mergeGroup`, or `atlasId` are omitted.
 */

import type * as ThreeNS from 'three';
import {
  clampNumeric,
  isFiniteNumber,
  isStrictHex6,
  pickNumericOverride,
} from './overrideResolver';

export const WEBGL3D_MAX_INSTANCED_MESHES = 8;
export const WEBGL3D_MAX_INSTANCES_PER_MESH = 128;
export const WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH = 64;
export const WEBGL3D_MAX_MERGE_GROUP_SIZE = 16;
export const WEBGL3D_ATLAS_TILE_SIZE = 256;
export const WEBGL3D_ATLAS_CANVAS_SIZE = 512;
export const WEBGL3D_ATLAS_SLOTS = 4;

export interface Webgl3dInstanceTransformSpec {
  p: [number, number, number] | { x?: number; y?: number; z?: number };
  r?: [number, number, number] | { x?: number; y?: number; z?: number };
  s?: number | [number, number, number] | { x?: number; y?: number; z?: number };
  color?: string;
}

export interface Webgl3dInstanceScatterSpec {
  count: number;
  area: [number, number, number] | { x?: number; y?: number; z?: number };
  seed?: number;
  minScale?: number;
  maxScale?: number;
  alignY?: number;
}

export type Webgl3dInstancesInput =
  | Webgl3dInstanceTransformSpec[]
  | Webgl3dInstanceScatterSpec;

export interface NormalizedWebgl3dInstance {
  p: [number, number, number];
  r: [number, number, number];
  s: [number, number, number];
  color: string | null;
}

function mulberry32(seed: number): () => number {
  let a = Math.floor(seed * 10000) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toVec3(raw: unknown, fallback: [number, number, number]): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    return [
      isFiniteNumber(raw[0]) ? raw[0] : fallback[0],
      isFiniteNumber(raw[1]) ? raw[1] : fallback[1],
      isFiniteNumber(raw[2]) ? raw[2] : fallback[2],
    ];
  }
  if (raw && typeof raw === 'object') {
    const o = raw as { x?: unknown; y?: unknown; z?: unknown };
    return [
      isFiniteNumber(o.x) ? o.x : fallback[0],
      isFiniteNumber(o.y) ? o.y : fallback[1],
      isFiniteNumber(o.z) ? o.z : fallback[2],
    ];
  }
  return fallback;
}

function toScaleVec3(raw: unknown): [number, number, number] {
  if (isFiniteNumber(raw)) {
    const v = clampNumeric(Math.abs(raw) <= 1e-4 ? 1 : raw, 0.01, 50);
    return [v, v, v];
  }
  const t = toVec3(raw, [1, 1, 1]);
  return [
    clampNumeric(Math.abs(t[0]) <= 1e-4 ? 1 : t[0], 0.01, 50),
    clampNumeric(Math.abs(t[1]) <= 1e-4 ? 1 : t[1], 0.01, 50),
    clampNumeric(Math.abs(t[2]) <= 1e-4 ? 1 : t[2], 0.01, 50),
  ];
}

/**
 * Normalizes `meshes[].instances` from either an explicit transform array OR a
 * deterministic `scatter` descriptor. Enforces strict 6-digit `#RRGGBB` instance colors
 * and mobile instance caps (`128` max, `64` on `draft`).
 */
export function normalizeWebgl3dInstances(
  raw: Webgl3dInstancesInput | undefined,
  opts?: { isDraft?: boolean },
): NormalizedWebgl3dInstance[] {
  if (!raw || typeof raw !== 'object') return [];
  const cap = opts?.isDraft
    ? WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH
    : WEBGL3D_MAX_INSTANCES_PER_MESH;

  if (Array.isArray(raw)) {
    const out: NormalizedWebgl3dInstance[] = [];
    const limit = Math.min(raw.length, cap);
    for (let i = 0; i < limit; i++) {
      const item = raw[i];
      if (!item || typeof item !== 'object') continue;
      const p = toVec3(item.p, [0, 0, 0]);
      const r = toVec3(item.r, [0, 0, 0]);
      const s = toScaleVec3(item.s);
      const color = isStrictHex6(item.color) ? item.color.trim().toUpperCase() : null;
      out.push({ p, r, s, color });
    }
    return out;
  }

  // Deterministic scatter object
  const scatter = raw as Webgl3dInstanceScatterSpec;
  const count = Math.round(clampNumeric(pickNumericOverride(scatter.count, 16, 16), 1, cap));
  const area = toVec3(scatter.area, [8, 0, 8]);
  const ax = Math.max(0, Math.abs(area[0]));
  const ay = Math.max(0, Math.abs(area[1]));
  const az = Math.max(0, Math.abs(area[2]));
  const seed = pickNumericOverride(scatter.seed, 42, 42);
  const rawMin = clampNumeric(pickNumericOverride(scatter.minScale, 0.8, 0.8), 0.05, 20);
  const rawMax = clampNumeric(pickNumericOverride(scatter.maxScale, 1.2, 1.2), 0.05, 20);
  const minS = Math.min(rawMin, rawMax);
  const maxS = Math.max(rawMin, rawMax);
  const hasAlignY = isFiniteNumber(scatter.alignY);
  const alignY = hasAlignY ? clampNumeric(scatter.alignY!, -100, 100) : 0;

  const rand = mulberry32(seed);
  const out: NormalizedWebgl3dInstance[] = [];
  for (let i = 0; i < count; i++) {
    const px = (rand() - 0.5) * ax;
    const py = hasAlignY ? alignY : (rand() - 0.5) * ay;
    const pz = (rand() - 0.5) * az;
    const ry = rand() * 360;
    const sc = minS + rand() * (maxS - minS);
    out.push({
      p: [px, py, pz],
      r: [0, ry, 0],
      s: [sc, sc, sc],
      color: null,
    });
  }
  return out;
}

/**
 * Pure TS eligibility check for static sibling `mergeGroup` batching.
 * Excludes animated, parented, instanced, cloth, water, footLock, trail, or expression meshes.
 */
export function isMeshEligibleForStaticMerge(meshSpec: Record<string, unknown> | null | undefined): boolean {
  if (!meshSpec || typeof meshSpec !== 'object') return false;
  if (typeof meshSpec.mergeGroup !== 'string' || !meshSpec.mergeGroup.trim()) return false;
  if (meshSpec.kind === 'group') return false;
  if (typeof meshSpec.materialId !== 'string' || !meshSpec.materialId.trim()) return false;
  if (typeof meshSpec.parentId === 'string' && meshSpec.parentId.trim()) return false;
  if (meshSpec.instances !== undefined && meshSpec.instances !== null) return false;
  if (Array.isArray(meshSpec.keyframes) && meshSpec.keyframes.length > 0) return false;
  if (meshSpec.proceduralMotion !== undefined && meshSpec.proceduralMotion !== false) return false;
  if (meshSpec.springFollow !== undefined && meshSpec.springFollow !== false) return false;
  if (meshSpec.audioReactive !== undefined && meshSpec.audioReactive !== false) return false;
  if (meshSpec.blink !== undefined && meshSpec.blink !== false) return false;
  if (meshSpec.gazeTarget !== undefined && meshSpec.gazeTarget !== false) return false;
  if (meshSpec.clothWave !== undefined && meshSpec.clothWave !== false) return false;
  if (meshSpec.waterShader !== undefined && meshSpec.waterShader !== false) return false;
  if (meshSpec.footLock !== undefined && meshSpec.footLock !== false) return false;
  if (meshSpec.trail !== undefined && meshSpec.trail !== false) return false;
  if (meshSpec.expressionTrack !== undefined && meshSpec.expressionTrack !== null) return false;
  if (meshSpec.spinDegPerSec !== undefined && meshSpec.spinDegPerSec !== null) return false;
  return true;
}

/**
 * Ensures a cloned BufferGeometry has compatible non-indexed `position`, `normal`, and `uv`
 * attributes for `BufferGeometryUtils.mergeGeometries()`.
 */
export function normalizeGeometryAttributesForMerge(
  THREE: typeof ThreeNS,
  geom: ThreeNS.BufferGeometry,
  forceNonIndexed: boolean,
): ThreeNS.BufferGeometry {
  const g = forceNonIndexed && geom.index ? geom.toNonIndexed() : geom;
  const posAttr = g.getAttribute('position');
  if (!posAttr) return g;

  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.getAttribute('uv')) {
    const uvArr = new Float32Array(posAttr.count * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  }

  // Strip mismatched extra attributes so mergeGeometries never rejects the batch
  const keep = new Set(['position', 'normal', 'uv']);
  for (const key of Object.keys(g.attributes)) {
    if (!keep.has(key)) {
      g.deleteAttribute(key);
    }
  }
  return g;
}

/**
 * Returns tile pixel coordinates and UV offset/repeat for a 2×2 512×512 texture atlas slot (`0..3`).
 * - Slot 0: top-left     (px: 0,   0)   | uv offset: (0,   0.5)
 * - Slot 1: top-right    (px: 256, 0)   | uv offset: (0.5, 0.5)
 * - Slot 2: bottom-left  (px: 0,   256) | uv offset: (0,   0)
 * - Slot 3: bottom-right (px: 256, 256) | uv offset: (0.5, 0)
 */
export function getAtlasSlotTransform(rawSlot: unknown): {
  slot: 0 | 1 | 2 | 3;
  pxX: number;
  pxY: number;
  uvOffsetX: number;
  uvOffsetY: number;
  uvRepeatX: number;
  uvRepeatY: number;
} {
  const num = isFiniteNumber(rawSlot) ? Math.round(rawSlot) : 0;
  const slot = clampNumeric(num, 0, WEBGL3D_ATLAS_SLOTS - 1) as 0 | 1 | 2 | 3;
  const col = slot % 2;
  const row = Math.floor(slot / 2); // 0 = top row, 1 = bottom row
  return {
    slot,
    pxX: col * WEBGL3D_ATLAS_TILE_SIZE,
    pxY: row * WEBGL3D_ATLAS_TILE_SIZE,
    uvOffsetX: col * 0.5,
    // Canvas Y runs top->bottom while Three.js CanvasTexture flipY maps row 0 to v=[0.5..1]
    uvOffsetY: row === 0 ? 0.5 : 0,
    uvRepeatX: 0.5,
    uvRepeatY: 0.5,
  };
}
