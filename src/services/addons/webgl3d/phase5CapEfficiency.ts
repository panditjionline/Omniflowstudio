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

export const WEBGL3D_MAX_INSTANCED_MESHES = 12;
export const WEBGL3D_ULTRA_MAX_INSTANCED_MESHES = 24;
export const WEBGL3D_MAX_ANIMATED_INSTANCED_MESHES = 4;
export const WEBGL3D_ULTRA_MAX_ANIMATED_INSTANCED_MESHES = 8;
export const WEBGL3D_MAX_INSTANCES_PER_MESH = 128;
export const WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH = 96;
export const WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH = 64;
export const WEBGL3D_ULTRA_MAX_INSTANCES_PER_MESH = 256;
export const WEBGL3D_MAX_MERGE_GROUP_SIZE = 24;
export const WEBGL3D_MAX_MERGE_BATCH_VERTICES = 48_000;
export const WEBGL3D_MAX_MATERIALS_CAP = 36;
export const WEBGL3D_ULTRA_MAX_MATERIALS_CAP = 64;
export const WEBGL3D_MAX_CANVAS_MAPS_GPU = 8;
export const WEBGL3D_ULTRA_MAX_CANVAS_MAPS_GPU = 16;
export const WEBGL3D_MAX_LOGICAL_CANVAS_MAPS = 32;
export const WEBGL3D_ULTRA_MAX_LOGICAL_CANVAS_MAPS = 64;
export const WEBGL3D_BASE_MAX_MESHES = 64;
export const WEBGL3D_BALANCED_MERGED_MAX_MESHES = 112;
export const WEBGL3D_MASTER_MERGED_MAX_MESHES = 160;
export const WEBGL3D_ULTRA_MERGED_MAX_MESHES = 320;
export const WEBGL3D_ULTRA_UNMERGED_MAX_MESHES = 128;
export const WEBGL3D_DRAFT_POST_MERGE_DRAW_CAP = 48;
export const WEBGL3D_BALANCED_POST_MERGE_DRAW_CAP = 64;
export const WEBGL3D_MASTER_POST_MERGE_DRAW_CAP = 72;
export const WEBGL3D_ULTRA_POST_MERGE_DRAW_CAP = 128;
export const WEBGL3D_ATLAS_TILE_SIZE = 256;
export const WEBGL3D_ATLAS_CANVAS_SIZE = 512;
export const WEBGL3D_ATLAS_SLOTS = 4;

export interface Webgl3dTierCaps {
  requestedQuality: string;
  effectiveQuality: 'draft' | 'balanced' | 'master' | 'ultra';
  demotedFromUltra: boolean;
  diagnostic: string | null;
  maxMeshes: number;
  maxPostMergeDrawCalls: number;
  maxMaterials: number;
  maxInstancedMeshes: number;
  maxAnimatedInstancedMeshes: number;
  maxInstancesPerMesh: number;
  maxCanvasMapsGpu: number;
  maxLogicalCanvasMaps: number;
  maxCanvasTexSize: number;
  atlasTileSize: number;
  atlasCanvasSize: number;
  maxLights: number;
  maxShadowLights: number;
  shadowMapSize: number;
  maxParticleSystems: number;
  maxParticlesPerSystem: number;
  maxClothShaders: number;
  maxWaterShaders: number;
  maxWorldAnchors: number;
  resolutionScaleCap: number;
}

/**
 * Single source of truth for tier-aware WebGL3D caps.
 * - Preserves every existing draft / balanced / master cap bit-identically.
 * - Auto-demotes `ultra` -> `balanced` on Software GL (SwiftShader/llvmpipe) with a non-blocking diagnostic.
 */
export function resolveWebgl3dTierCaps(
  qualityMode?: string | null,
  mergeStatic = false,
  isSoftwareGl = false,
): Webgl3dTierCaps {
  const rawQ = typeof qualityMode === 'string' ? qualityMode.trim().toLowerCase() : '';
  const demotedFromUltra = rawQ === 'ultra' && isSoftwareGl;
  const effectiveQuality: Webgl3dTierCaps['effectiveQuality'] = demotedFromUltra
    ? 'balanced'
    : rawQ === 'ultra'
      ? 'ultra'
      : rawQ === 'master'
        ? 'master'
        : rawQ === 'draft'
          ? 'draft'
          : 'balanced';
  const diagnostic = demotedFromUltra
    ? 'Ultra mode auto-demoted to balanced on software WebGL (SwiftShader/llvmpipe) for safe rendering.'
    : null;

  if (effectiveQuality === 'ultra') {
    return {
      requestedQuality: rawQ || 'ultra',
      effectiveQuality: 'ultra',
      demotedFromUltra: false,
      diagnostic: null,
      maxMeshes: mergeStatic ? WEBGL3D_ULTRA_MERGED_MAX_MESHES : WEBGL3D_ULTRA_UNMERGED_MAX_MESHES,
      maxPostMergeDrawCalls: WEBGL3D_ULTRA_POST_MERGE_DRAW_CAP,
      maxMaterials: WEBGL3D_ULTRA_MAX_MATERIALS_CAP,
      maxInstancedMeshes: WEBGL3D_ULTRA_MAX_INSTANCED_MESHES,
      maxAnimatedInstancedMeshes: WEBGL3D_ULTRA_MAX_ANIMATED_INSTANCED_MESHES,
      maxInstancesPerMesh: WEBGL3D_ULTRA_MAX_INSTANCES_PER_MESH,
      maxCanvasMapsGpu: WEBGL3D_ULTRA_MAX_CANVAS_MAPS_GPU,
      maxLogicalCanvasMaps: WEBGL3D_ULTRA_MAX_LOGICAL_CANVAS_MAPS,
      maxCanvasTexSize: 1024,
      atlasTileSize: 512,
      atlasCanvasSize: 1024,
      maxLights: 10,
      maxShadowLights: 2,
      shadowMapSize: 2048,
      maxParticleSystems: 8,
      maxParticlesPerSystem: 320,
      maxClothShaders: 16,
      maxWaterShaders: 4,
      maxWorldAnchors: 32,
      resolutionScaleCap: 1.0,
    };
  }

  const isDraft = effectiveQuality === 'draft';
  const isMaster = effectiveQuality === 'master';
  return {
    requestedQuality: rawQ || 'balanced',
    effectiveQuality,
    demotedFromUltra,
    diagnostic,
    maxMeshes: isDraft
      ? WEBGL3D_BASE_MAX_MESHES
      : mergeStatic
        ? isMaster
          ? WEBGL3D_MASTER_MERGED_MAX_MESHES
          : WEBGL3D_BALANCED_MERGED_MAX_MESHES
        : WEBGL3D_BASE_MAX_MESHES,
    maxPostMergeDrawCalls: isDraft
      ? WEBGL3D_DRAFT_POST_MERGE_DRAW_CAP
      : isMaster
        ? WEBGL3D_MASTER_POST_MERGE_DRAW_CAP
        : WEBGL3D_BALANCED_POST_MERGE_DRAW_CAP,
    maxMaterials: WEBGL3D_MAX_MATERIALS_CAP,
    maxInstancedMeshes: WEBGL3D_MAX_INSTANCED_MESHES,
    maxAnimatedInstancedMeshes: WEBGL3D_MAX_ANIMATED_INSTANCED_MESHES,
    maxInstancesPerMesh: isDraft
      ? WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH
      : rawQ === 'balanced' || demotedFromUltra
        ? WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH
        : WEBGL3D_MAX_INSTANCES_PER_MESH,
    maxCanvasMapsGpu: WEBGL3D_MAX_CANVAS_MAPS_GPU,
    maxLogicalCanvasMaps: WEBGL3D_MAX_LOGICAL_CANVAS_MAPS,
    maxCanvasTexSize: isDraft ? 256 : 512,
    atlasTileSize: WEBGL3D_ATLAS_TILE_SIZE,
    atlasCanvasSize: WEBGL3D_ATLAS_CANVAS_SIZE,
    maxLights: 6,
    maxShadowLights: 1,
    shadowMapSize: isDraft ? 0 : isMaster ? 1024 : 512,
    maxParticleSystems: 4,
    maxParticlesPerSystem: 160,
    maxClothShaders: 8,
    maxWaterShaders: 2,
    maxWorldAnchors: 16,
    resolutionScaleCap: isDraft ? 0.45 : isMaster ? 0.75 : 0.65,
  };
}

export interface Webgl3dInstanceContactShadowSpec {
  enabled?: boolean;
  radius?: number;
  opacity?: number;
  color?: string;
}

export interface NormalizedWebgl3dInstanceContactShadow {
  enabled: boolean;
  radius: number;
  opacity: number;
  color: string;
}

export interface Webgl3dInstanceTransformSpec {
  p: [number, number, number] | { x?: number; y?: number; z?: number };
  r?: [number, number, number] | { x?: number; y?: number; z?: number };
  s?: number | [number, number, number] | { x?: number; y?: number; z?: number };
  color?: string;
  yOffset?: number;
}

export interface Webgl3dInstanceScatterSpec {
  count: number;
  area: [number, number, number] | { x?: number; y?: number; z?: number };
  seed?: number;
  minScale?: number;
  maxScale?: number;
  alignY?: number;
  palette?: string[];
  snapToTerrain?: boolean;
  yOffset?: number;
  contactShadow?: boolean | Webgl3dInstanceContactShadowSpec;
  motion?: unknown;
}

export interface Webgl3dInstanceItemsSpec {
  items?: Webgl3dInstanceTransformSpec[];
  transforms?: Webgl3dInstanceTransformSpec[];
  palette?: string[];
  seed?: number;
  minScale?: number;
  maxScale?: number;
  snapToTerrain?: boolean;
  yOffset?: number;
  contactShadow?: boolean | Webgl3dInstanceContactShadowSpec;
  motion?: unknown;
}

export type Webgl3dInstancesInput =
  | Webgl3dInstanceTransformSpec[]
  | Webgl3dInstanceScatterSpec
  | Webgl3dInstanceItemsSpec;

export interface NormalizedWebgl3dInstance {
  p: [number, number, number];
  r: [number, number, number];
  s: [number, number, number];
  color: string | null;
  yOffset?: number;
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

function normalizeValidHexPalette(rawPalette: unknown): string[] {
  if (!Array.isArray(rawPalette) || rawPalette.length === 0) return [];
  const out: string[] = [];
  for (let i = 0; i < rawPalette.length && out.length < 32; i++) {
    const c = rawPalette[i];
    if (isStrictHex6(c)) {
      out.push(c.trim().toUpperCase());
    }
  }
  return out;
}

export function normalizeWebgl3dInstanceContactShadow(
  raw: boolean | Webgl3dInstanceContactShadowSpec | undefined | null,
): NormalizedWebgl3dInstanceContactShadow {
  if (raw === false || raw === null || raw === undefined) {
    return { enabled: false, radius: 0.9, opacity: 0.42, color: '#0F172A' };
  }
  if (raw === true) {
    return { enabled: true, radius: 0.9, opacity: 0.42, color: '#0F172A' };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: false, radius: 0.9, opacity: 0.42, color: '#0F172A' };
  }
  const obj = raw as Webgl3dInstanceContactShadowSpec;
  const enabled = obj.enabled !== false;
  const radius = clampNumeric(pickNumericOverride(obj.radius, 0.9, 0.9), 0.1, 15);
  const opacity = clampNumeric(pickNumericOverride(obj.opacity, 0.42, 0.42), 0.02, 0.95);
  const color = isStrictHex6(obj.color) ? obj.color.trim().toUpperCase() : '#0F172A';
  return { enabled, radius, opacity, color };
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
 * Resolves the quality-gated input `meshes[]` cap.
 * - `draft`: `64` (even with `mergeStatic: true`)
 * - `balanced` (or omitted quality) + `mergeStatic: true`: `112` (else `64`)
 * - `master` + `mergeStatic: true`: `160` (else `64`)
 */
export function resolveWebgl3dMeshCap(opts?: {
  mergeStatic?: boolean;
  qualityMode?: string | null;
  isDraft?: boolean;
  isSoftwareGl?: boolean;
}): number {
  const q = opts?.isDraft ? 'draft' : opts?.qualityMode;
  return resolveWebgl3dTierCaps(q, opts?.mergeStatic === true, opts?.isSoftwareGl === true).maxMeshes;
}

/**
 * Resolves the post-merge active draw-call guard enforced after `mergeStatic` / `mergeGroup`
 * batching so unmergeable animated scenes cannot stall mobile WebGL.
 */
export function resolveWebgl3dPostMergeDrawCap(opts?: {
  qualityMode?: string | null;
  isDraft?: boolean;
  isSoftwareGl?: boolean;
}): number {
  const q = opts?.isDraft ? 'draft' : opts?.qualityMode;
  return resolveWebgl3dTierCaps(q, false, opts?.isSoftwareGl === true).maxPostMergeDrawCalls;
}

/**
 * Normalizes `meshes[].instances` from either an explicit transform array OR a
 * deterministic `scatter` descriptor. Enforces strict 6-digit `#RRGGBB` instance colors
 * and tier-aware instance caps (`256` on `ultra`, `128` max, `96` balanced, `64` draft).
 */
export function resolveWebgl3dInstanceCap(opts?: {
  isDraft?: boolean;
  qualityMode?: string | null;
  isSoftwareGl?: boolean;
}): number {
  const q = opts?.isDraft ? 'draft' : opts?.qualityMode;
  return resolveWebgl3dTierCaps(q, false, opts?.isSoftwareGl === true).maxInstancesPerMesh;
}

export function normalizeWebgl3dInstances(
  raw: Webgl3dInstancesInput | undefined,
  opts?: { isDraft?: boolean; qualityMode?: string | null; isSoftwareGl?: boolean },
): NormalizedWebgl3dInstance[] {
  if (!raw || typeof raw !== 'object') return [];
  const cap = resolveWebgl3dInstanceCap(opts);

  const explicitItems = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as Webgl3dInstanceItemsSpec).items)
      ? (raw as Webgl3dInstanceItemsSpec).items
      : Array.isArray((raw as Webgl3dInstanceItemsSpec).transforms)
        ? (raw as Webgl3dInstanceItemsSpec).transforms
        : null;

  if (explicitItems) {
    const container = Array.isArray(raw) ? null : (raw as Webgl3dInstanceItemsSpec);
    const palette = container ? normalizeValidHexPalette(container.palette) : [];
    const seed = container ? pickNumericOverride(container.seed, 42, 42) : 42;
    const hasScaleRange =
      Boolean(container) &&
      (isFiniteNumber(container!.minScale) || isFiniteNumber(container!.maxScale));
    const rawMin = container ? clampNumeric(pickNumericOverride(container.minScale, 0.85, 0.85), 0.05, 20) : 1;
    const rawMax = container ? clampNumeric(pickNumericOverride(container.maxScale, 1.15, 1.15), 0.05, 20) : 1;
    const minS = Math.min(rawMin, rawMax);
    const maxS = Math.max(rawMin, rawMax);
    const scaleRand = hasScaleRange ? mulberry32(seed + 53.17) : null;
    const paletteRand = palette.length > 0 ? mulberry32(seed + 97.31) : null;

    const out: NormalizedWebgl3dInstance[] = [];
    const limit = Math.min(explicitItems.length, cap);
    for (let i = 0; i < limit; i++) {
      const item = explicitItems[i];
      if (!item || typeof item !== 'object') continue;
      const p = toVec3(item.p, [0, 0, 0]);
      const r = toVec3(item.r, [0, 0, 0]);
      let s: [number, number, number];
      if (item.s !== undefined) {
        s = toScaleVec3(item.s);
      } else if (scaleRand) {
        const sc = minS + scaleRand() * (maxS - minS);
        s = [sc, sc, sc];
      } else {
        s = [1, 1, 1];
      }
      const color = isStrictHex6(item.color)
        ? item.color.trim().toUpperCase()
        : paletteRand
          ? palette[Math.floor(paletteRand() * palette.length) % palette.length]
          : null;
      const entry: NormalizedWebgl3dInstance = { p, r, s, color };
      if (isFiniteNumber(item.yOffset)) {
        entry.yOffset = clampNumeric(item.yOffset, -50, 50);
      }
      out.push(entry);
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
  const palette = normalizeValidHexPalette(scatter.palette);

  const rand = mulberry32(seed);
  // Keep palette RNG separate so existing Phase 5C scatter positions/scales stay bit-identical when palette is added
  const paletteRand = palette.length > 0 ? mulberry32(seed + 97.31) : null;
  const out: NormalizedWebgl3dInstance[] = [];
  for (let i = 0; i < count; i++) {
    const px = (rand() - 0.5) * ax;
    const py = hasAlignY ? alignY : (rand() - 0.5) * ay;
    const pz = (rand() - 0.5) * az;
    const ry = rand() * 360;
    const sc = minS + rand() * (maxS - minS);
    const color = paletteRand
      ? palette[Math.floor(paletteRand() * palette.length) % palette.length]
      : null;
    out.push({
      p: [px, py, pz],
      r: [0, ry, 0],
      s: [sc, sc, sc],
      color,
    });
  }
  return out;
}

function addNonEmptyId(set: Set<string>, raw: unknown): void {
  if (typeof raw !== 'string') return;
  const trimmed = raw.trim();
  if (trimmed) set.add(trimmed);
}

function collectExpressionTargetIds(rawExpr: unknown, set: Set<string>): void {
  if (!rawExpr || typeof rawExpr !== 'object' || Array.isArray(rawExpr)) return;
  const targets = (rawExpr as { targets?: unknown }).targets;
  if (!targets || typeof targets !== 'object' || Array.isArray(targets)) return;
  for (const val of Object.values(targets as Record<string, unknown>)) {
    addNonEmptyId(set, val);
  }
}

/**
 * Collects every mesh ID referenced by dynamic systems (`meshOverrides`, anchors,
 * camera targets/DoF focus, shadows, particles, gaze targets, expression tracks,
 * and `parentId` hierarchy parents) so static batching preserves unmerged pivots.
 */
export function collectDynamicExcludedMeshIds(
  rawCfg: unknown,
  maxMeshes?: number,
): Set<string> {
  const excluded = new Set<string>();
  if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) {
    return excluded;
  }
  const cfg = rawCfg as Record<string, unknown>;

  const collectOverrideKeys = (rawMap: unknown) => {
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return;
    for (const k of Object.keys(rawMap as Record<string, unknown>)) {
      addNonEmptyId(excluded, k);
    }
  };
  collectOverrideKeys(cfg.meshOverrides);
  if (cfg.sharedWorld && typeof cfg.sharedWorld === 'object' && !Array.isArray(cfg.sharedWorld)) {
    collectOverrideKeys((cfg.sharedWorld as Record<string, unknown>).meshOverrides);
  }

  if (Array.isArray(cfg.worldAnchors)) {
    for (const anchor of cfg.worldAnchors) {
      if (anchor && typeof anchor === 'object') {
        addNonEmptyId(excluded, (anchor as { meshId?: unknown }).meshId);
      }
    }
  }

  if (cfg.camera && typeof cfg.camera === 'object' && !Array.isArray(cfg.camera)) {
    const cam = cfg.camera as Record<string, unknown>;
    addNonEmptyId(excluded, cam.targetMeshId);
    addNonEmptyId(excluded, cam.lookAtMeshId);
    if (cam.dof && typeof cam.dof === 'object' && !Array.isArray(cam.dof)) {
      addNonEmptyId(excluded, (cam.dof as { focusMeshId?: unknown }).focusMeshId);
    }
  }
  if (cfg.postProcess && typeof cfg.postProcess === 'object' && !Array.isArray(cfg.postProcess)) {
    const pp = cfg.postProcess as Record<string, unknown>;
    if (pp.dof && typeof pp.dof === 'object' && !Array.isArray(pp.dof)) {
      addNonEmptyId(excluded, (pp.dof as { focusMeshId?: unknown }).focusMeshId);
    }
  }
  if (cfg.cameraPreset && typeof cfg.cameraPreset === 'object' && !Array.isArray(cfg.cameraPreset)) {
    addNonEmptyId(excluded, (cfg.cameraPreset as { targetMeshId?: unknown }).targetMeshId);
  }
  if (cfg.contactShadow && typeof cfg.contactShadow === 'object' && !Array.isArray(cfg.contactShadow)) {
    addNonEmptyId(excluded, (cfg.contactShadow as { followMeshId?: unknown }).followMeshId);
  }

  const collectParticles = (rawParticles: unknown) => {
    if (!rawParticles) return;
    const list = Array.isArray(rawParticles) ? rawParticles : [rawParticles];
    for (const p of list) {
      if (p && typeof p === 'object') {
        addNonEmptyId(excluded, (p as { followMeshId?: unknown }).followMeshId);
      }
    }
  };
  collectParticles(cfg.particles);
  collectParticles(cfg.particles3d);

  collectExpressionTargetIds(cfg.expressionTrack, excluded);

  if (Array.isArray(cfg.meshes)) {
    const limit =
      typeof maxMeshes === 'number' && Number.isFinite(maxMeshes) && maxMeshes >= 0
        ? Math.min(cfg.meshes.length, Math.floor(maxMeshes))
        : cfg.meshes.length;
    for (let i = 0; i < limit; i++) {
      const m = cfg.meshes[i];
      if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
      const meshObj = m as Record<string, unknown>;
      // Any mesh referenced as a transform parent MUST keep its pivot group unmerged
      addNonEmptyId(excluded, meshObj.parentId);
      const rawGaze = meshObj.gazeTarget;
      if (typeof rawGaze === 'string') {
        const gt = rawGaze.trim();
        if (gt && gt.toLowerCase() !== 'camera') {
          excluded.add(gt);
        }
      } else if (rawGaze && typeof rawGaze === 'object' && !Array.isArray(rawGaze)) {
        const gt = typeof (rawGaze as { target?: unknown }).target === 'string'
          ? (rawGaze as { target: string }).target.trim()
          : '';
        if (gt && gt.toLowerCase() !== 'camera') {
          excluded.add(gt);
        }
      }
      collectExpressionTargetIds(meshObj.expressionTrack, excluded);
    }
  }

  return excluded;
}

/**
 * Computes the deterministic batch bucket key for static `mergeGroup` and `mergeStatic` batching.
 */
export function buildStaticMergeBucketKey(meshSpec: Record<string, unknown>): string {
  const mergeGroup =
    typeof meshSpec.mergeGroup === 'string' && meshSpec.mergeGroup.trim()
      ? meshSpec.mergeGroup.trim()
      : '__auto';
  const materialId =
    typeof meshSpec.materialId === 'string' && meshSpec.materialId.trim()
      ? meshSpec.materialId.trim()
      : '';
  const castShadow = meshSpec.castShadow !== false;
  const receiveShadow = meshSpec.receiveShadow !== false;
  const renderOrder = isFiniteNumber(meshSpec.renderOrder)
    ? Math.round(meshSpec.renderOrder)
    : 0;
  const fogKey =
    meshSpec.fog === false ? 'false' : meshSpec.fog === true ? 'true' : 'mat';
  return `${mergeGroup}::${materialId}::${castShadow}::${receiveShadow}::${renderOrder}::${fogKey}`;
}

/**
 * Pure TS eligibility check for static sibling `mergeGroup` and `mergeStatic` batching.
 * Excludes animated, parented, instanced, ID-referenced, special-shader, hidden, or unmergeable meshes.
 */
export function isMeshEligibleForStaticMerge(
  meshSpec: Record<string, unknown> | null | undefined,
  opts?: { allowAutoMerge?: boolean; excludedIds?: ReadonlySet<string> },
): boolean {
  if (!meshSpec || typeof meshSpec !== 'object') return false;
  if (meshSpec.mergeStatic === false) return false;
  const hasMergeGroup =
    typeof meshSpec.mergeGroup === 'string' && meshSpec.mergeGroup.trim().length > 0;
  if (!hasMergeGroup && opts?.allowAutoMerge !== true) return false;
  if (meshSpec.visible === false) return false;
  if (
    opts?.excludedIds &&
    typeof meshSpec.id === 'string' &&
    meshSpec.id.trim() &&
    opts.excludedIds.has(meshSpec.id.trim())
  ) {
    return false;
  }
  if (meshSpec.kind === 'group') return false;
  if (typeof meshSpec.materialId !== 'string' || !meshSpec.materialId.trim()) return false;
  if (meshSpec.material !== undefined && meshSpec.material !== null) return false;
  if (typeof meshSpec.parentId === 'string' && meshSpec.parentId.trim()) return false;

  const rawGeom = typeof meshSpec.geometry === 'string' ? meshSpec.geometry.trim() : '';
  if (rawGeom === 'terrain' || rawGeom === 'ribbonPath') return false;
  if (meshSpec.fog === false) return false;

  if (meshSpec.rimLight !== undefined && meshSpec.rimLight !== false && meshSpec.rimLight !== null) return false;
  if (meshSpec.emissiveRim !== undefined && meshSpec.emissiveRim !== false && meshSpec.emissiveRim !== null) return false;
  if (meshSpec.surfaceNoise !== undefined && meshSpec.surfaceNoise !== false && meshSpec.surfaceNoise !== null) return false;
  if (meshSpec.bloom !== undefined && meshSpec.bloom !== false && meshSpec.bloom !== null) return false;
  if (meshSpec.outline !== undefined && meshSpec.outline !== false && meshSpec.outline !== null) return false;
  if (meshSpec.outlineStyle !== undefined && meshSpec.outlineStyle !== false && meshSpec.outlineStyle !== null) return false;
  if (meshSpec.clipPlane !== undefined && meshSpec.clipPlane !== false && meshSpec.clipPlane !== null) return false;
  if (meshSpec.clipPlanes !== undefined && meshSpec.clipPlanes !== false && meshSpec.clipPlanes !== null) return false;
  if (meshSpec.clipExempt !== undefined && meshSpec.clipExempt !== false && meshSpec.clipExempt !== null) return false;
  if (meshSpec.cullDistance !== undefined && meshSpec.cullDistance !== false && meshSpec.cullDistance !== null) return false;

  if (meshSpec.instances !== undefined && meshSpec.instances !== null) return false;
  if (Array.isArray(meshSpec.keyframes) && meshSpec.keyframes.length > 0) return false;
  if (meshSpec.proceduralMotion !== undefined && meshSpec.proceduralMotion !== false && meshSpec.proceduralMotion !== null) return false;
  if (meshSpec.springFollow !== undefined && meshSpec.springFollow !== false && meshSpec.springFollow !== null) return false;
  if (meshSpec.audioReactive !== undefined && meshSpec.audioReactive !== false && meshSpec.audioReactive !== null) return false;
  if (meshSpec.blink !== undefined && meshSpec.blink !== false && meshSpec.blink !== null) return false;
  if (meshSpec.gazeTarget !== undefined && meshSpec.gazeTarget !== false && meshSpec.gazeTarget !== null) return false;
  if (meshSpec.clothWave !== undefined && meshSpec.clothWave !== false && meshSpec.clothWave !== null) return false;
  if (meshSpec.waterShader !== undefined && meshSpec.waterShader !== false && meshSpec.waterShader !== null) return false;
  if (meshSpec.footLock !== undefined && meshSpec.footLock !== false && meshSpec.footLock !== null) return false;
  if (meshSpec.trail !== undefined && meshSpec.trail !== false && meshSpec.trail !== null) return false;
  if (
    meshSpec.physicsMotion !== undefined &&
    meshSpec.physicsMotion !== false &&
    meshSpec.physicsMotion !== null &&
    (typeof meshSpec.physicsMotion !== 'object' ||
      (meshSpec.physicsMotion as { enabled?: unknown }).enabled !== false)
  ) {
    return false;
  }
  if (meshSpec.expressionTrack !== undefined && meshSpec.expressionTrack !== null) return false;
  if (typeof meshSpec.expressionRole === 'string' && meshSpec.expressionRole.trim().length > 0) return false;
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
