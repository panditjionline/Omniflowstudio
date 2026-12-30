/**
 * OmniFlow Phase 4 Optional Add-On: Lazy-Loaded WebGL / Three.js 3D Background Layer
 *
 * Strictly opt-in (`engineLayer: "webgl_3d"`):
 * - Zero top-level runtime `three` import (`import type` only).
 * - Dynamic `import('three')` executes ONLY when a shot explicitly enables `engineLayer: "webgl_3d"`.
 * - Reuses a single shared offscreen `WebGLRenderer` (`preserveDrawingBuffer: false`)
 *   with synchronous `ctx.drawImage()` composite onto the 2D canvas.
 * - Mobile export safety: internal resolution capped at `0.75x` (810×1440 on 1080×1920),
 *   graceful fallback to 2D on WebGL context loss or unsupported environments.
 * - Supports raw JSON primitives: `meshes[]` (incl. `capsule`, named dimensions,
 *   parent-child `parentId` hierarchy, `pivotOffset`, `kind: 'group'`, and `keyframes[]`),
 *   `lights[]`, `materials[]` (`roughness`, `clearCoat`, procedural `displacementMap`),
 *   `volumetricFog` (`FogExp2`), lightweight `hdriSky`, and opt-in `planarReflection`
 *   (half-res render target, max 1 plane).
 * - Future-proof note: `geometry: 'gltf'` / `gltfUrl` slot is reserved for future external
 *   model loading; `GLTFLoader` is intentionally not bundled yet.
 */

import type * as ThreeNS from 'three';
import { runAddonSafe } from './addonRegistry';
import {
  type BlueprintEasingOptions,
  evaluateCustomEasing,
  interpolateCssColor,
} from './universalKeyframeAddon';

export const WEBGL3D_MAX_RESOLUTION_SCALE = 0.75;
export const WEBGL3D_MIN_RESOLUTION_SCALE = 0.4;
export const WEBGL3D_MAX_MESHES = 64;
export const WEBGL3D_MAX_LIGHTS = 6;
export const WEBGL3D_MAX_MATERIALS = 24;
export const WEBGL3D_MAX_RIG_DEPTH = 12;
export const WEBGL3D_MAX_KEYFRAMES_PER_MESH = 32;

export interface Webgl3dVec3 {
  x?: number;
  y?: number;
  z?: number;
}

export interface Webgl3dMaterialSpec {
  id?: string;
  color?: string;
  roughness?: number;
  metalness?: number;
  clearCoat?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  displacementMap?: boolean | string | { seed?: number; scale?: number; frequency?: number };
  displacementScale?: number;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  transparent?: boolean;
  wireframe?: boolean;
}

export interface Webgl3dMeshKeyframe extends BlueprintEasingOptions {
  t: number;
  position?: Webgl3dVec3 | [number, number, number];
  rotationDeg?: Webgl3dVec3 | [number, number, number];
  scale?: number | Webgl3dVec3 | [number, number, number];
  opacity?: number;
  color?: string;
  easing?: string;
}

export interface NormalizedWebgl3dKeyframe extends BlueprintEasingOptions {
  t: number;
  position?: [number, number, number];
  rotationRad?: [number, number, number];
  scale?: [number, number, number];
  opacity?: number;
  color?: string;
  easing?: string;
}

export interface Webgl3dMeshSpec {
  id?: string;
  parentId?: string;
  pivotOffset?: Webgl3dVec3 | [number, number, number];
  kind?: 'mesh' | 'group';
  geometry?: 'box' | 'sphere' | 'plane' | 'cylinder' | 'cone' | 'torus' | 'icosahedron' | 'capsule';
  size?: number | [number, number, number];
  width?: number;
  height?: number;
  depth?: number;
  radius?: number;
  radiusTop?: number;
  radiusBottom?: number;
  length?: number;
  tube?: number;
  position?: Webgl3dVec3 | [number, number, number];
  rotationDeg?: Webgl3dVec3 | [number, number, number];
  scale?: number | Webgl3dVec3 | [number, number, number];
  materialId?: string;
  material?: Webgl3dMaterialSpec;
  spinDegPerSec?: Webgl3dVec3 | [number, number, number];
  keyframes?: Webgl3dMeshKeyframe[];
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface Webgl3dLightSpec {
  type?: 'ambient' | 'hemisphere' | 'directional' | 'point' | 'spot';
  color?: string;
  groundColor?: string;
  intensity?: number;
  position?: Webgl3dVec3 | [number, number, number];
}

export interface Webgl3dPlanarReflectionSpec {
  enabled?: boolean;
  y?: number;
  width?: number;
  depth?: number;
  opacity?: number;
  tintColor?: string;
}

export interface Webgl3dSceneConfig {
  resolutionScale?: number;
  backgroundColor?: string;
  transparent?: boolean;
  camera?: {
    fov?: number;
    position?: Webgl3dVec3 | [number, number, number];
    target?: Webgl3dVec3 | [number, number, number];
  };
  volumetricFog?:
    | boolean
    | {
        enabled?: boolean;
        color?: string;
        density?: number;
      };
  hdriSky?:
    | boolean
    | string
    | {
        enabled?: boolean;
        topColor?: string;
        horizonColor?: string;
        bottomColor?: string;
        exposure?: number;
      };
  planarReflection?: boolean | Webgl3dPlanarReflectionSpec;
  materials?: Webgl3dMaterialSpec[];
  lights?: Webgl3dLightSpec[];
  meshes?: Webgl3dMeshSpec[];
}

export interface NormalizedWebgl3dConfig {
  resolutionScale: number;
  backgroundColor: string;
  transparent: boolean;
  cameraFov: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  fogEnabled: boolean;
  fogColor: string;
  fogDensity: number;
  skyEnabled: boolean;
  skyTopColor: string;
  skyHorizonColor: string;
  skyBottomColor: string;
  skyExposure: number;
  hasExplicitSkyExposure: boolean;
  planarReflection: {
    enabled: boolean;
    y: number;
    width: number;
    depth: number;
    opacity: number;
    tintColor: string;
  };
  materials: Webgl3dMaterialSpec[];
  lights: Webgl3dLightSpec[];
  hasExplicitLights: boolean;
  meshes: Webgl3dMeshSpec[];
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

function toVec3Tuple(raw: unknown, fallback: [number, number, number]): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    return [
      isFiniteNum(raw[0]) ? raw[0] : fallback[0],
      isFiniteNum(raw[1]) ? raw[1] : fallback[1],
      isFiniteNum(raw[2]) ? raw[2] : fallback[2],
    ];
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Webgl3dVec3;
    return [
      isFiniteNum(o.x) ? o.x : fallback[0],
      isFiniteNum(o.y) ? o.y : fallback[1],
      isFiniteNum(o.z) ? o.z : fallback[2],
    ];
  }
  return fallback;
}

/**
 * Pure opt-in gate: returns `true` ONLY when a shot explicitly declares `engineLayer: "webgl_3d"`.
 * Legacy 2D/2.5D shots always return `false` with zero allocation.
 */
export function isWebgl3dShot(shot: unknown): boolean {
  if (!shot || typeof shot !== 'object') return false;
  const layer = (shot as { engineLayer?: unknown }).engineLayer;
  return typeof layer === 'string' && layer.trim().toLowerCase() === 'webgl_3d';
}

/**
 * Safely normalizes & clamps a raw JSON `webgl3d` / `scene3d` config with mobile export caps.
 */
export function normalizeWebgl3dConfig(raw: unknown): NormalizedWebgl3dConfig {
  const cfg = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Webgl3dSceneConfig) : {};

  const resolutionScale = clamp(
    isFiniteNum(cfg.resolutionScale) ? cfg.resolutionScale : WEBGL3D_MAX_RESOLUTION_SCALE,
    WEBGL3D_MIN_RESOLUTION_SCALE,
    WEBGL3D_MAX_RESOLUTION_SCALE,
  );
  const bgExplicit = typeof cfg.backgroundColor === 'string' && HEX_6_RE.test(cfg.backgroundColor.trim());
  const backgroundColor = sanitizeHex(cfg.backgroundColor, '#0B1120');
  const transparent = cfg.transparent === true;

  const cameraFov = clamp(isFiniteNum(cfg.camera?.fov) ? cfg.camera!.fov! : 45, 18, 95);
  const cameraPos = toVec3Tuple(cfg.camera?.position, [0, 2.4, 7.5]);
  const cameraTarget = toVec3Tuple(cfg.camera?.target, [0, 0.4, 0]);

  const fogObj = cfg.volumetricFog && typeof cfg.volumetricFog === 'object' ? cfg.volumetricFog : null;
  const fogEnabled =
    cfg.volumetricFog === true || (Boolean(fogObj) && fogObj!.enabled !== false);
  const fogColor = sanitizeHex(fogObj?.color, backgroundColor);
  const fogDensity = clamp(isFiniteNum(fogObj?.density) ? fogObj!.density! : 0.045, 0.002, 0.25);

  const skyObj = cfg.hdriSky && typeof cfg.hdriSky === 'object' ? cfg.hdriSky : null;
  const skyEnabled =
    cfg.hdriSky === true || typeof cfg.hdriSky === 'string' || (Boolean(skyObj) && skyObj!.enabled !== false);
  const skyTopColor = sanitizeHex(skyObj?.topColor, bgExplicit ? backgroundColor : '#1E293B');
  const skyHorizonColor = sanitizeHex(
    typeof cfg.hdriSky === 'string' ? cfg.hdriSky : skyObj?.horizonColor,
    bgExplicit ? backgroundColor : '#334155',
  );
  const skyBottomColor = sanitizeHex(skyObj?.bottomColor, bgExplicit ? backgroundColor : '#0F172A');
  const hasExplicitSkyExposure = isFiniteNum(skyObj?.exposure);
  const skyExposure = clamp(hasExplicitSkyExposure ? skyObj!.exposure! : 0.95, 0.3, 2.0);

  const reflObj =
    cfg.planarReflection && typeof cfg.planarReflection === 'object' ? cfg.planarReflection : null;
  const planarReflection = {
    enabled: cfg.planarReflection === true || (Boolean(reflObj) && reflObj!.enabled !== false),
    y: isFiniteNum(reflObj?.y) ? reflObj!.y! : 0,
    width: clamp(isFiniteNum(reflObj?.width) ? reflObj!.width! : 24, 2, 120),
    depth: clamp(isFiniteNum(reflObj?.depth) ? reflObj!.depth! : 24, 2, 120),
    opacity: clamp(isFiniteNum(reflObj?.opacity) ? reflObj!.opacity! : 0.35, 0.05, 0.85),
    tintColor: sanitizeHex(reflObj?.tintColor, '#CBD5E1'),
  };

  const materials = Array.isArray(cfg.materials) ? cfg.materials.slice(0, WEBGL3D_MAX_MATERIALS) : [];
  const hasExplicitLights = Array.isArray(cfg.lights);
  const lights = hasExplicitLights ? cfg.lights!.slice(0, WEBGL3D_MAX_LIGHTS) : [];
  const meshes = Array.isArray(cfg.meshes) ? cfg.meshes.slice(0, WEBGL3D_MAX_MESHES) : [];

  return {
    resolutionScale,
    backgroundColor,
    transparent,
    cameraFov,
    cameraPos,
    cameraTarget,
    fogEnabled,
    fogColor,
    fogDensity,
    skyEnabled,
    skyTopColor,
    skyHorizonColor,
    skyBottomColor,
    skyExposure,
    hasExplicitSkyExposure,
    planarReflection,
    materials,
    lights,
    hasExplicitLights,
    meshes,
  };
}

export interface Webgl3dParentResolution {
  /** Resolved parent mesh index in `meshes`, or `-1` when attached to root `scene`. */
  parentIndices: number[];
  /** Tree depth from root (`0` = root-level node, capped at `WEBGL3D_MAX_RIG_DEPTH`). */
  depths: number[];
  /** Indices whose requested `parentId` was missing/orphan, cyclic, self-parented, or exceeded max depth. */
  detachedToRoot: number[];
}

/**
 * Pure hierarchy validator for procedural 3D rigs:
 * - Resolves `parentId` -> index map.
 * - Detaches unknown/missing parents (orphans), self-parents, cycles, and chains exceeding
 *   `WEBGL3D_MAX_RIG_DEPTH` safely to root (`-1`).
 */
export function resolveWebgl3dParentLinks(
  meshes: ReadonlyArray<Pick<Webgl3dMeshSpec, 'id' | 'parentId'>>,
  maxDepth = WEBGL3D_MAX_RIG_DEPTH,
): Webgl3dParentResolution {
  const count = meshes.length;
  const idToIndex = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const rawId = meshes[i]?.id;
    if (typeof rawId === 'string') {
      const trimmed = rawId.trim();
      if (trimmed && !idToIndex.has(trimmed)) {
        idToIndex.set(trimmed, i);
      }
    }
  }

  const rawParents = new Array<number>(count).fill(-1);
  const detachedToRoot: number[] = [];

  for (let i = 0; i < count; i++) {
    const rawParentId = meshes[i]?.parentId;
    if (typeof rawParentId !== 'string' || !rawParentId.trim()) {
      rawParents[i] = -1;
      continue;
    }
    const pIdx = idToIndex.get(rawParentId.trim());
    if (pIdx === undefined || pIdx === i) {
      rawParents[i] = -1;
      detachedToRoot.push(i);
    } else {
      rawParents[i] = pIdx;
    }
  }

  const parentIndices = rawParents.slice();
  const depths = new Array<number>(count).fill(0);
  const visited = new Set<number>();

  for (let i = 0; i < count; i++) {
    if (parentIndices[i] === -1) {
      depths[i] = 0;
      continue;
    }
    visited.clear();
    visited.add(i);
    let cur = parentIndices[i];
    let depth = 1;
    let invalid = false;

    while (cur !== -1) {
      if (visited.has(cur) || depth > maxDepth) {
        invalid = true;
        break;
      }
      visited.add(cur);
      const next = rawParents[cur];
      if (next === -1) break;
      cur = next;
      depth += 1;
    }

    if (invalid) {
      parentIndices[i] = -1;
      depths[i] = 0;
      if (!detachedToRoot.includes(i)) {
        detachedToRoot.push(i);
      }
    } else {
      depths[i] = depth;
    }
  }

  return { parentIndices, depths, detachedToRoot };
}

function normalizeScaleTuple(
  raw: unknown,
  fallback: [number, number, number],
): [number, number, number] {
  if (isFiniteNum(raw)) {
    const s = clamp(raw, 0.001, 100);
    return [s, s, s];
  }
  const tup = toVec3Tuple(raw, fallback);
  return [
    clamp(Math.abs(tup[0]) > 1e-4 ? tup[0] : fallback[0], -100, 100),
    clamp(Math.abs(tup[1]) > 1e-4 ? tup[1] : fallback[1], -100, 100),
    clamp(Math.abs(tup[2]) > 1e-4 ? tup[2] : fallback[2], -100, 100),
  ];
}

function normalizeKeyframeTime(raw: unknown): number | null {
  if (!isFiniteNum(raw)) return null;
  const val = raw > 1.0 && raw <= 100 ? raw / 100 : raw;
  return clamp(val, 0, 1);
}

/**
 * Normalizes, clamps, caps (`WEBGL3D_MAX_KEYFRAMES_PER_MESH`), and sorts per-mesh keyframes by `t`.
 */
export function normalizeWebgl3dKeyframes(
  raw: ReadonlyArray<Webgl3dMeshKeyframe> | undefined,
): NormalizedWebgl3dKeyframe[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const out: NormalizedWebgl3dKeyframe[] = [];
  const limit = Math.min(raw.length, WEBGL3D_MAX_KEYFRAMES_PER_MESH);
  for (let i = 0; i < limit; i++) {
    const kf = raw[i];
    if (!kf || typeof kf !== 'object') continue;
    const t = normalizeKeyframeTime(kf.t);
    if (t === null) continue;
    const entry: NormalizedWebgl3dKeyframe = { t };
    if (kf.position !== undefined) {
      entry.position = toVec3Tuple(kf.position, [0, 0, 0]);
    }
    if (kf.rotationDeg !== undefined) {
      const deg = toVec3Tuple(kf.rotationDeg, [0, 0, 0]);
      entry.rotationRad = [
        (deg[0] * Math.PI) / 180,
        (deg[1] * Math.PI) / 180,
        (deg[2] * Math.PI) / 180,
      ];
    }
    if (kf.scale !== undefined) {
      entry.scale = normalizeScaleTuple(kf.scale, [1, 1, 1]);
    }
    if (isFiniteNum(kf.opacity)) {
      entry.opacity = clamp(kf.opacity, 0, 1);
    }
    if (typeof kf.color === 'string' && kf.color.trim()) {
      entry.color = kf.color.trim();
    }
    if (typeof kf.easing === 'string' && kf.easing.trim()) {
      entry.easing = kf.easing.trim();
    }
    if (kf.cubicBezier !== undefined) {
      entry.cubicBezier = kf.cubicBezier;
    }
    if (kf.spring !== undefined) {
      entry.spring = kf.spring;
    }
    out.push(entry);
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

function applyNamedEasing(u: number, easingName?: string): number {
  const c = clamp(u, 0, 1);
  switch ((easingName || '').toLowerCase()) {
    case 'easein':
    case 'ease_in':
      return c * c;
    case 'easeout':
    case 'ease_out':
      return 1 - (1 - c) * (1 - c);
    case 'easeinout':
    case 'ease_in_out':
      return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
    case 'step':
      return c >= 1 ? 1 : 0;
    case 'linear':
    default:
      return c;
  }
}

export interface Webgl3dMeshKfBase {
  pos: [number, number, number];
  rotRad: [number, number, number];
  scale: [number, number, number];
  opacity: number;
  color: string;
}

export interface Webgl3dMeshKfOut {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  opacity: number;
  color: string;
}

/**
 * Pure, deterministic keyframe evaluator for 3D rig nodes.
 * Writes directly into optional `target` to allow zero-allocation per-frame evaluation inside render loops.
 */
export function evaluateWebgl3dMeshKeyframes(
  keyframes: ReadonlyArray<NormalizedWebgl3dKeyframe>,
  progress: number,
  base: Webgl3dMeshKfBase,
  target?: Webgl3dMeshKfOut,
): Webgl3dMeshKfOut {
  const out: Webgl3dMeshKfOut = target ?? {
    posX: base.pos[0],
    posY: base.pos[1],
    posZ: base.pos[2],
    rotX: base.rotRad[0],
    rotY: base.rotRad[1],
    rotZ: base.rotRad[2],
    scaleX: base.scale[0],
    scaleY: base.scale[1],
    scaleZ: base.scale[2],
    opacity: base.opacity,
    color: base.color,
  };

  if (keyframes.length === 0) {
    out.posX = base.pos[0];
    out.posY = base.pos[1];
    out.posZ = base.pos[2];
    out.rotX = base.rotRad[0];
    out.rotY = base.rotRad[1];
    out.rotZ = base.rotRad[2];
    out.scaleX = base.scale[0];
    out.scaleY = base.scale[1];
    out.scaleZ = base.scale[2];
    out.opacity = base.opacity;
    out.color = base.color;
    return out;
  }

  const p = clamp(isFiniteNum(progress) ? progress : 0, 0, 1);

  const sampleVec = (
    idx: number,
    pick: (kf: NormalizedWebgl3dKeyframe) => [number, number, number] | undefined,
    fallback: [number, number, number],
  ): [number, number, number] => {
    for (let j = idx; j >= 0; j--) {
      const v = pick(keyframes[j]);
      if (v) return v;
    }
    return fallback;
  };
  const sampleNum = (
    idx: number,
    pick: (kf: NormalizedWebgl3dKeyframe) => number | undefined,
    fallback: number,
  ): number => {
    for (let j = idx; j >= 0; j--) {
      const v = pick(keyframes[j]);
      if (v !== undefined) return v;
    }
    return fallback;
  };
  const sampleStr = (
    idx: number,
    pick: (kf: NormalizedWebgl3dKeyframe) => string | undefined,
    fallback: string,
  ): string => {
    for (let j = idx; j >= 0; j--) {
      const v = pick(keyframes[j]);
      if (v !== undefined) return v;
    }
    return fallback;
  };

  if (p <= keyframes[0].t || keyframes.length === 1) {
    const k0 = keyframes[0];
    const pos = k0.position ?? base.pos;
    const rot = k0.rotationRad ?? base.rotRad;
    const scl = k0.scale ?? base.scale;
    out.posX = pos[0];
    out.posY = pos[1];
    out.posZ = pos[2];
    out.rotX = rot[0];
    out.rotY = rot[1];
    out.rotZ = rot[2];
    out.scaleX = scl[0];
    out.scaleY = scl[1];
    out.scaleZ = scl[2];
    out.opacity = k0.opacity ?? base.opacity;
    out.color = k0.color ?? base.color;
    return out;
  }

  const lastIdx = keyframes.length - 1;
  if (p >= keyframes[lastIdx].t) {
    const pos = sampleVec(lastIdx, (k) => k.position, base.pos);
    const rot = sampleVec(lastIdx, (k) => k.rotationRad, base.rotRad);
    const scl = sampleVec(lastIdx, (k) => k.scale, base.scale);
    out.posX = pos[0];
    out.posY = pos[1];
    out.posZ = pos[2];
    out.rotX = rot[0];
    out.rotY = rot[1];
    out.rotZ = rot[2];
    out.scaleX = scl[0];
    out.scaleY = scl[1];
    out.scaleZ = scl[2];
    out.opacity = sampleNum(lastIdx, (k) => k.opacity, base.opacity);
    out.color = sampleStr(lastIdx, (k) => k.color, base.color);
    return out;
  }

  let aIdx = 0;
  for (let i = 0; i < lastIdx; i++) {
    if (p >= keyframes[i].t && p <= keyframes[i + 1].t) {
      aIdx = i;
      break;
    }
  }
  const bIdx = aIdx + 1;
  const kA = keyframes[aIdx];
  const kB = keyframes[bIdx];
  const span = Math.max(1e-6, kB.t - kA.t);
  const rawU = clamp((p - kA.t) / span, 0, 1);
  const customEased = evaluateCustomEasing(rawU, kB);
  const u = customEased !== undefined ? customEased : applyNamedEasing(rawU, kB.easing ?? kA.easing);

  const posA = sampleVec(aIdx, (k) => k.position, base.pos);
  const posB = kB.position ?? posA;
  out.posX = posA[0] + (posB[0] - posA[0]) * u;
  out.posY = posA[1] + (posB[1] - posA[1]) * u;
  out.posZ = posA[2] + (posB[2] - posA[2]) * u;

  const rotA = sampleVec(aIdx, (k) => k.rotationRad, base.rotRad);
  const rotB = kB.rotationRad ?? rotA;
  out.rotX = rotA[0] + (rotB[0] - rotA[0]) * u;
  out.rotY = rotA[1] + (rotB[1] - rotA[1]) * u;
  out.rotZ = rotA[2] + (rotB[2] - rotA[2]) * u;

  const sclA = sampleVec(aIdx, (k) => k.scale, base.scale);
  const sclB = kB.scale ?? sclA;
  out.scaleX = sclA[0] + (sclB[0] - sclA[0]) * u;
  out.scaleY = sclA[1] + (sclB[1] - sclA[1]) * u;
  out.scaleZ = sclA[2] + (sclB[2] - sclA[2]) * u;

  const opA = sampleNum(aIdx, (k) => k.opacity, base.opacity);
  const opB = kB.opacity ?? opA;
  out.opacity = clamp(opA + (opB - opA) * u, 0, 1);

  const colA = sampleStr(aIdx, (k) => k.color, base.color);
  const colB = kB.color ?? colA;
  out.color = colA === colB ? colA : interpolateCssColor(colA, colB, u);

  return out;
}

/**
 * Computes mobile-capped internal WebGL backing dimensions (<= 0.75x target frame).
 */
export function computeWebgl3dBackingSize(
  width: number,
  height: number,
  resolutionScale = WEBGL3D_MAX_RESOLUTION_SCALE,
): { width: number; height: number; scale: number } {
  const scale = clamp(
    isFiniteNum(resolutionScale) ? resolutionScale : WEBGL3D_MAX_RESOLUTION_SCALE,
    WEBGL3D_MIN_RESOLUTION_SCALE,
    WEBGL3D_MAX_RESOLUTION_SCALE,
  );
  return {
    width: Math.max(64, Math.round(Math.max(1, width) * scale)),
    height: Math.max(64, Math.round(Math.max(1, height) * scale)),
    scale,
  };
}

// ---------------------------------------------------------------------------
// Lazy singleton Three.js runtime (loaded ONLY when engineLayer === "webgl_3d")
// ---------------------------------------------------------------------------

interface AnimatedWebgl3dNode {
  pivotGroup: ThreeNS.Group;
  pivotOffset: [number, number, number];
  basePos: [number, number, number];
  baseRot: [number, number, number];
  baseScale: [number, number, number];
  spinRad: [number, number, number];
  hasSpin: boolean;
  keyframes: NormalizedWebgl3dKeyframe[];
  kfBase: Webgl3dMeshKfBase;
  kfScratch: Webgl3dMeshKfOut;
  colorMaterial: (ThreeNS.MeshStandardMaterial | ThreeNS.MeshPhysicalMaterial) | null;
  hasColorKeyframes: boolean;
  hasOpacityKeyframes: boolean;
  scratchColor: ThreeNS.Color | null;
}

interface SharedWebgl3dState {
  THREE: typeof ThreeNS;
  renderer: ThreeNS.WebGLRenderer;
  canvas: HTMLCanvasElement;
  isSoftwareGl: boolean;
  contextLost: boolean;
  scene: ThreeNS.Scene | null;
  camera: ThreeNS.PerspectiveCamera | null;
  envTexture: ThreeNS.Texture | null;
  reflectionTarget: ThreeNS.WebGLRenderTarget | null;
  reflectionCamera: ThreeNS.PerspectiveCamera | null;
  reflectionPlane: ThreeNS.Mesh | null;
  activeSceneKey: string;
  animatedMeshes: AnimatedWebgl3dNode[];
  disposables: Array<{ dispose: () => void }>;
  handleContextLost: (e: Event) => void;
  handleContextRestored: () => void;
}

let cachedThreeModule: typeof ThreeNS | null = null;
let loadingThreePromise: Promise<typeof ThreeNS | null> | null = null;
let sharedState: SharedWebgl3dState | null = null;
let webglUnavailable = false;

function detectSoftwareWebgl(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Dynamically imports `three` on demand (zero bundle cost on 2D blueprints).
 */
export async function preloadWebgl3dAddon(): Promise<boolean> {
  if (webglUnavailable || typeof document === 'undefined') return false;
  if (cachedThreeModule) return true;
  if (!loadingThreePromise) {
    loadingThreePromise = import('three')
      .then((mod) => {
        cachedThreeModule = mod;
        return mod;
      })
      .catch((err) => {
        webglUnavailable = true;
        console.warn('[OmniFlow webgl_3d] Lazy Three.js load failed; falling back to 2D:', err);
        return null;
      })
      .finally(() => {
        loadingThreePromise = null;
      });
  }
  return Boolean(await loadingThreePromise);
}

/**
 * Convenience helper to await lazy Three.js loading only if any shot enables `engineLayer: "webgl_3d"`.
 * Returns immediately with `false` on pure 2D/2.5D projects.
 */
export async function ensureWebgl3dPreloadedForShots(shots: ReadonlyArray<unknown> | undefined): Promise<boolean> {
  if (!Array.isArray(shots) || !shots.some((s) => isWebgl3dShot(s))) {
    return false;
  }
  return preloadWebgl3dAddon();
}

/**
 * Resolves a dark fallback backdrop hex color for `engineLayer: "webgl_3d"` shots so lazy-load
 * or headless fallback frames never flash solid white `blank_canvas`.
 */
export function getWebgl3dFallbackBackgroundHex(shot: unknown): string {
  if (!isWebgl3dShot(shot)) return '#0B1120';
  const shotRec = shot as { webgl3d?: unknown; scene3d?: unknown };
  const rawCfg = shotRec.webgl3d ?? shotRec.scene3d;
  if (rawCfg && typeof rawCfg === 'object') {
    const bg = (rawCfg as { backgroundColor?: unknown }).backgroundColor;
    if (typeof bg === 'string' && HEX_6_RE.test(bg.trim())) {
      return bg.trim().toUpperCase();
    }
  }
  return '#0B1120';
}

function disposeActiveSceneGraph(state: SharedWebgl3dState): void {
  for (let i = 0; i < state.disposables.length; i++) {
    try {
      state.disposables[i].dispose();
    } catch {
      // Ignore individual disposal failures during cleanup.
    }
  }
  state.disposables = [];
  state.animatedMeshes = [];
  state.reflectionPlane = null;
  if (state.reflectionTarget) {
    state.reflectionTarget.dispose();
    state.reflectionTarget = null;
  }
  if (state.envTexture) {
    state.envTexture.dispose();
    state.envTexture = null;
  }
  if (state.scene) {
    state.scene.clear();
    state.scene = null;
  }
}

function ensureSharedRenderer(): SharedWebgl3dState | null {
  if (webglUnavailable || typeof document === 'undefined') return null;
  if (sharedState && !sharedState.contextLost) return sharedState;
  if (!cachedThreeModule) return null;

  const THREE = cachedThreeModule;
  const isSoftwareGl = detectSoftwareWebgl();
  const canvas = document.createElement('canvas');
  let renderer: ThreeNS.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      alpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    webglUnavailable = true;
    console.warn('[OmniFlow webgl_3d] WebGLRenderer init failed; falling back to 2D:', err);
    return null;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const state: SharedWebgl3dState = {
    THREE,
    renderer,
    canvas,
    isSoftwareGl,
    contextLost: false,
    scene: null,
    camera: null,
    envTexture: null,
    reflectionTarget: null,
    reflectionCamera: null,
    reflectionPlane: null,
    activeSceneKey: '',
    animatedMeshes: [],
    disposables: [],
    handleContextLost: (e: Event) => {
      e.preventDefault();
      state.contextLost = true;
      console.warn('[OmniFlow webgl_3d] WebGL context lost; gracefully falling back to 2D.');
    },
    handleContextRestored: () => {
      state.contextLost = false;
      state.activeSceneKey = '';
    },
  };
  canvas.addEventListener('webglcontextlost', state.handleContextLost, false);
  canvas.addEventListener('webglcontextrestored', state.handleContextRestored, false);
  sharedState = state;
  return state;
}

function buildProceduralDisplacementTexture(
  THREE: typeof ThreeNS,
  seed: number,
  frequency: number,
): ThreeNS.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;
  const img = cctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * frequency * Math.PI * 2;
      const ny = (y / size) * frequency * Math.PI * 2;
      const h =
        0.5 +
        0.28 * Math.sin(nx + seed) * Math.cos(ny + seed * 0.7) +
        0.22 * Math.sin(nx * 2.1 - ny * 1.7 + seed * 1.3);
      const val = clamp(Math.round(h * 255), 0, 255);
      const idx = (y * size + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  cctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildProceduralSkyTexture(
  THREE: typeof ThreeNS,
  topColor: string,
  horizonColor: string,
  bottomColor: string,
): ThreeNS.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cvs = document.createElement('canvas');
  cvs.width = 64;
  cvs.height = 128;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;
  const grad = cctx.createLinearGradient(0, 0, 0, cvs.height);
  grad.addColorStop(0, topColor);
  grad.addColorStop(0.5, horizonColor);
  grad.addColorStop(1, bottomColor);
  cctx.fillStyle = grad;
  cctx.fillRect(0, 0, cvs.width, cvs.height);
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

function buildGeometry(
  THREE: typeof ThreeNS,
  spec: Webgl3dMeshSpec,
): ThreeNS.BufferGeometry {
  const arr = Array.isArray(spec.size) ? spec.size : null;
  const s = isFiniteNum(spec.size) ? spec.size : 1;
  switch (spec.geometry) {
    case 'sphere':
      return new THREE.SphereGeometry(isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : s, 24, 18);
    case 'plane':
      return new THREE.PlaneGeometry(
        isFiniteNum(spec.width) ? Math.max(0.01, spec.width) : arr ? arr[0] : s * 4,
        isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : isFiniteNum(spec.depth) ? Math.max(0.01, spec.depth) : arr ? arr[1] : s * 4,
        16,
        16,
      );
    case 'cylinder':
      return new THREE.CylinderGeometry(
        isFiniteNum(spec.radiusTop) ? Math.max(0, spec.radiusTop) : isFiniteNum(spec.radius) ? Math.max(0, spec.radius) : arr ? arr[0] : s * 0.5,
        isFiniteNum(spec.radiusBottom) ? Math.max(0, spec.radiusBottom) : isFiniteNum(spec.radius) ? Math.max(0, spec.radius) : arr ? arr[1] : s * 0.5,
        isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : isFiniteNum(spec.length) ? Math.max(0.01, spec.length) : arr ? arr[2] : s * 1.5,
        24,
      );
    case 'cone':
      return new THREE.ConeGeometry(
        isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : isFiniteNum(spec.radiusBottom) ? Math.max(0.01, spec.radiusBottom) : arr ? arr[0] : s * 0.6,
        isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : isFiniteNum(spec.length) ? Math.max(0.01, spec.length) : arr ? arr[1] : s * 1.5,
        24,
      );
    case 'torus':
      return new THREE.TorusGeometry(
        isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : arr ? arr[0] : s * 0.7,
        isFiniteNum(spec.tube) ? Math.max(0.005, spec.tube) : arr ? arr[1] : s * 0.22,
        16,
        36,
      );
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : s, 1);
    case 'capsule':
      return new THREE.CapsuleGeometry(
        isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : arr ? arr[0] : s * 0.35,
        isFiniteNum(spec.length) ? Math.max(0.01, spec.length) : isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : arr ? arr[1] : s,
        6,
        12,
      );
    case 'box':
    default:
      return new THREE.BoxGeometry(
        isFiniteNum(spec.width) ? Math.max(0.01, spec.width) : arr ? arr[0] : s,
        isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : arr ? arr[1] : s,
        isFiniteNum(spec.depth) ? Math.max(0.01, spec.depth) : arr ? arr[2] : s,
      );
  }
}

function buildMaterial(
  THREE: typeof ThreeNS,
  spec: Webgl3dMaterialSpec | undefined,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.Material {
  const m = spec || {};
  const clearcoat = clamp(
    isFiniteNum(m.clearcoat) ? m.clearcoat : isFiniteNum(m.clearCoat) ? m.clearCoat : 0,
    0,
    1,
  );
  const usePhysical = clearcoat > 0.01;
  const dispObj = m.displacementMap && typeof m.displacementMap === 'object' ? m.displacementMap : null;
  const wantsDisp = Boolean(m.displacementMap);
  const dispTex = wantsDisp
    ? buildProceduralDisplacementTexture(
        THREE,
        isFiniteNum(dispObj?.seed) ? dispObj!.seed! : 1.7,
        clamp(isFiniteNum(dispObj?.frequency) ? dispObj!.frequency! : 2.0, 0.5, 8),
      )
    : null;
  if (dispTex) disposables.push(dispTex);

  const dispScale = clamp(
    isFiniteNum(m.displacementScale)
      ? m.displacementScale
      : isFiniteNum(dispObj?.scale)
        ? dispObj!.scale!
        : 0.12,
    0,
    1.5,
  );

  const common: ThreeNS.MeshStandardMaterialParameters = {
    color: sanitizeHex(m.color, '#CBD5E1'),
    roughness: clamp(isFiniteNum(m.roughness) ? m.roughness : 0.45, 0, 1),
    metalness: clamp(isFiniteNum(m.metalness) ? m.metalness : 0.2, 0, 1),
    emissive: sanitizeHex(m.emissive, '#000000'),
    emissiveIntensity: clamp(isFiniteNum(m.emissiveIntensity) ? m.emissiveIntensity : 0, 0, 3),
    transparent: m.transparent === true || (isFiniteNum(m.opacity) && m.opacity < 0.999),
    opacity: clamp(isFiniteNum(m.opacity) ? m.opacity : 1, 0.05, 1),
    wireframe: m.wireframe === true,
    ...(dispTex ? { displacementMap: dispTex, displacementScale: dispScale } : {}),
  };

  const mat = usePhysical
    ? new THREE.MeshPhysicalMaterial({
        ...common,
        clearcoat,
        clearcoatRoughness: clamp(isFiniteNum(m.clearcoatRoughness) ? m.clearcoatRoughness : 0.12, 0, 1),
      })
    : new THREE.MeshStandardMaterial(common);
  disposables.push(mat);
  return mat;
}

function rebuildScene(
  state: SharedWebgl3dState,
  config: NormalizedWebgl3dConfig,
  backW: number,
  backH: number,
): void {
  const { THREE, renderer } = state;
  disposeActiveSceneGraph(state);

  const scene = new THREE.Scene();
  renderer.setClearColor(new THREE.Color(config.backgroundColor), config.transparent ? 0 : 1);
  if (!config.transparent) {
    scene.background = new THREE.Color(config.backgroundColor);
  }
  if (config.fogEnabled) {
    scene.fog = new THREE.FogExp2(config.fogColor, config.fogDensity);
  }

  if (config.skyEnabled || config.hasExplicitSkyExposure) {
    renderer.toneMappingExposure = config.skyExposure;
  }
  if (config.skyEnabled) {
    const skyTex = buildProceduralSkyTexture(
      THREE,
      config.skyTopColor,
      config.skyHorizonColor,
      config.skyBottomColor,
    );
    if (skyTex) {
      state.disposables.push(skyTex);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRt = pmrem.fromEquirectangular(skyTex);
      scene.environment = envRt.texture;
      if ('environmentIntensity' in scene) {
        (scene as ThreeNS.Scene & { environmentIntensity: number }).environmentIntensity = clamp(
          config.skyExposure * 0.72,
          0.25,
          1.4,
        );
      }
      state.envTexture = envRt.texture;
      envRt.dispose();
      pmrem.dispose();
      // Keep explicit dark `backgroundColor` intact when authored; use sky texture as backdrop only if distinct gradient colors are supplied.
      const skyIsFlatBg =
        config.skyTopColor === config.backgroundColor &&
        config.skyHorizonColor === config.backgroundColor &&
        config.skyBottomColor === config.backgroundColor;
      if (!config.transparent && !skyIsFlatBg) {
        scene.background = skyTex;
      }
    }
  }

  // Camera
  const camera = new THREE.PerspectiveCamera(config.cameraFov, backW / Math.max(1, backH), 0.1, 250);
  camera.position.set(config.cameraPos[0], config.cameraPos[1], config.cameraPos[2]);
  camera.lookAt(config.cameraTarget[0], config.cameraTarget[1], config.cameraTarget[2]);

  // Lights: preserve explicit empty array `lights: []` for emissive-only scenes;
  // use neutral studio 3-point defaults only when `lights` is omitted.
  const lightSpecs: Webgl3dLightSpec[] = config.hasExplicitLights
    ? config.lights
    : [
        { type: 'hemisphere', color: '#E2E8F0', groundColor: '#1E293B', intensity: 0.7 },
        { type: 'directional', color: '#FFFBEB', intensity: 1.8, position: [5, 8, 6] },
        { type: 'point', color: '#38BDF8', intensity: 0.9, position: [-5, 3, -3] },
      ];

  for (const ls of lightSpecs) {
    const col = sanitizeHex(ls.color, '#FFFFFF');
    const intensity = clamp(isFiniteNum(ls.intensity) ? ls.intensity : 1, 0, 12);
    const pos = toVec3Tuple(ls.position, [4, 6, 4]);
    switch (ls.type) {
      case 'ambient':
        scene.add(new THREE.AmbientLight(col, intensity));
        break;
      case 'hemisphere':
        scene.add(new THREE.HemisphereLight(col, sanitizeHex(ls.groundColor, '#1E293B'), intensity));
        break;
      case 'point': {
        const pl = new THREE.PointLight(col, intensity, 60, 2);
        pl.position.set(pos[0], pos[1], pos[2]);
        scene.add(pl);
        break;
      }
      case 'spot': {
        const sl = new THREE.SpotLight(col, intensity, 80, Math.PI / 5, 0.5, 2);
        sl.position.set(pos[0], pos[1], pos[2]);
        scene.add(sl);
        break;
      }
      case 'directional':
      default: {
        const dl = new THREE.DirectionalLight(col, intensity);
        dl.position.set(pos[0], pos[1], pos[2]);
        if (!state.isSoftwareGl) {
          dl.castShadow = true;
          dl.shadow.mapSize.set(512, 512);
          dl.shadow.bias = -0.0005;
          dl.shadow.normalBias = 0.02;
        }
        scene.add(dl);
        break;
      }
    }
  }

  // Materials map
  const materialMap = new Map<string, ThreeNS.Material>();
  for (let i = 0; i < config.materials.length; i++) {
    const ms = config.materials[i];
    const mat = buildMaterial(THREE, ms, state.disposables);
    if (ms.id) materialMap.set(ms.id, mat);
  }

  // Two-pass procedural rig builder:
  // Pass 1 creates each node's pivot Group (plus optional Mesh offset by -pivotOffset).
  // Pass 2 wires validated parentId links (orphans, cycles, self-parents, and depth > 12 attach to root scene).
  const parentPlan = resolveWebgl3dParentLinks(config.meshes, WEBGL3D_MAX_RIG_DEPTH);
  const pivotGroups: ThreeNS.Group[] = [];

  for (let i = 0; i < config.meshes.length; i++) {
    const ms = config.meshes[i];
    const pivotGroup = new THREE.Group();
    const pos = toVec3Tuple(ms.position, [0, 0, 0]);
    const pivotOffset = toVec3Tuple(ms.pivotOffset, [0, 0, 0]);
    const rotDeg = toVec3Tuple(ms.rotationDeg, [0, 0, 0]);
    const scaleTuple = normalizeScaleTuple(ms.scale, [1, 1, 1]);
    const baseRot: [number, number, number] = [
      (rotDeg[0] * Math.PI) / 180,
      (rotDeg[1] * Math.PI) / 180,
      (rotDeg[2] * Math.PI) / 180,
    ];

    pivotGroup.position.set(
      pos[0] + pivotOffset[0],
      pos[1] + pivotOffset[1],
      pos[2] + pivotOffset[2],
    );
    pivotGroup.rotation.set(baseRot[0], baseRot[1], baseRot[2]);
    pivotGroup.scale.set(scaleTuple[0], scaleTuple[1], scaleTuple[2]);
    pivotGroups.push(pivotGroup);

    const kfs = normalizeWebgl3dKeyframes(ms.keyframes);
    const hasColorKeyframes = kfs.some((k) => k.color !== undefined);
    const hasOpacityKeyframes = kfs.some((k) => k.opacity !== undefined);
    const hasOpacityBelowOne = kfs.some((k) => k.opacity !== undefined && k.opacity < 0.999);
    let colorMaterial: (ThreeNS.MeshStandardMaterial | ThreeNS.MeshPhysicalMaterial) | null = null;

    if (ms.kind !== 'group') {
      const geom = buildGeometry(THREE, ms);
      state.disposables.push(geom);
      const sharedMat = ms.materialId ? materialMap.get(ms.materialId) : undefined;
      let mat: ThreeNS.Material;
      if (sharedMat) {
        if (hasColorKeyframes || hasOpacityKeyframes) {
          mat = sharedMat.clone();
          state.disposables.push(mat);
        } else {
          mat = sharedMat;
        }
      } else {
        mat = buildMaterial(THREE, ms.material, state.disposables);
      }

      if (mat instanceof THREE.MeshStandardMaterial) {
        if (hasOpacityBelowOne && !mat.transparent) {
          mat.transparent = true;
          mat.needsUpdate = true;
        }
        if (hasColorKeyframes || hasOpacityKeyframes) {
          colorMaterial = mat;
        }
      }

      const mesh = new THREE.Mesh(geom, mat);
      if (pivotOffset[0] !== 0 || pivotOffset[1] !== 0 || pivotOffset[2] !== 0) {
        mesh.position.set(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
      }
      mesh.castShadow = !state.isSoftwareGl && ms.castShadow !== false;
      mesh.receiveShadow = !state.isSoftwareGl && ms.receiveShadow !== false;
      pivotGroup.add(mesh);
    }

    const hasSpin = Boolean(ms.spinDegPerSec);
    if (hasSpin || kfs.length > 0) {
      const spinDeg = hasSpin ? toVec3Tuple(ms.spinDegPerSec, [0, 0, 0]) : [0, 0, 0];
      const baseOpacity = colorMaterial ? colorMaterial.opacity : 1;
      const baseColor = colorMaterial ? `#${colorMaterial.color.getHexString().toUpperCase()}` : '#CBD5E1';
      state.animatedMeshes.push({
        pivotGroup,
        pivotOffset,
        basePos: pos,
        baseRot,
        baseScale: scaleTuple,
        spinRad: [
          (spinDeg[0] * Math.PI) / 180,
          (spinDeg[1] * Math.PI) / 180,
          (spinDeg[2] * Math.PI) / 180,
        ],
        hasSpin,
        keyframes: kfs,
        kfBase: { pos, rotRad: baseRot, scale: scaleTuple, opacity: baseOpacity, color: baseColor },
        kfScratch: {
          posX: pos[0],
          posY: pos[1],
          posZ: pos[2],
          rotX: baseRot[0],
          rotY: baseRot[1],
          rotZ: baseRot[2],
          scaleX: scaleTuple[0],
          scaleY: scaleTuple[1],
          scaleZ: scaleTuple[2],
          opacity: baseOpacity,
          color: baseColor,
        },
        colorMaterial,
        hasColorKeyframes,
        hasOpacityKeyframes,
        scratchColor: colorMaterial && hasColorKeyframes ? new THREE.Color() : null,
      });
    }
  }

  for (let i = 0; i < pivotGroups.length; i++) {
    const pIdx = parentPlan.parentIndices[i];
    if (pIdx >= 0 && pIdx < pivotGroups.length && pIdx !== i) {
      pivotGroups[pIdx].add(pivotGroups[i]);
    } else {
      scene.add(pivotGroups[i]);
    }
  }

  // Optional single planar reflection plane (half-resolution WebGLRenderTarget)
  if (config.planarReflection.enabled) {
    const rw = Math.max(32, Math.round(backW * 0.5));
    const rh = Math.max(32, Math.round(backH * 0.5));
    const reflTarget = new THREE.WebGLRenderTarget(rw, rh, {
      depthBuffer: true,
      stencilBuffer: false,
    });
    const reflGeo = new THREE.PlaneGeometry(config.planarReflection.width, config.planarReflection.depth);
    const reflMat = new THREE.MeshBasicMaterial({
      map: reflTarget.texture,
      color: config.planarReflection.tintColor,
      transparent: true,
      opacity: config.planarReflection.opacity,
      depthWrite: false,
    });
    const reflPlane = new THREE.Mesh(reflGeo, reflMat);
    reflPlane.rotation.x = -Math.PI * 0.5;
    reflPlane.position.y = config.planarReflection.y;
    scene.add(reflPlane);

    state.disposables.push(reflGeo, reflMat);
    state.reflectionTarget = reflTarget;
    state.reflectionCamera = new THREE.PerspectiveCamera(
      config.cameraFov,
      backW / Math.max(1, backH),
      0.1,
      250,
    );
    state.reflectionPlane = reflPlane;
  }

  state.scene = scene;
  state.camera = camera;
}

/**
 * Synchronous composite hook called inside `drawBlueprint2dScene()` BEFORE the 2D stage layers.
 * - Immediately returns `false` on all legacy 2D/2.5D shots (zero overhead, zero `three` load).
 * - When `engineLayer === "webgl_3d"` and Three.js is not loaded yet, triggers lazy load in background
 *   and returns `false` (graceful 2D fallback until ready).
 * - Once loaded, renders into the single shared offscreen `WebGLRenderer` (`<= 0.75x` internal res)
 *   and synchronously blits via `ctx.drawImage()` onto the 2D canvas.
 */
export function drawWebgl3dLayerIfReady(
  ctx: CanvasRenderingContext2D,
  opts: {
    shot: unknown;
    width: number;
    height: number;
    globalSec: number;
    sceneProgress?: number;
    durationSec?: number;
    orbitDeg?: number;
    pitchDeg?: number;
    rollDeg?: number;
  },
): boolean {
  const {
    shot,
    width,
    height,
    globalSec,
    sceneProgress,
    durationSec,
    orbitDeg = 0,
    pitchDeg = 0,
    rollDeg = 0,
  } = opts;
  if (!isWebgl3dShot(shot)) return false;

  if (!cachedThreeModule) {
    void preloadWebgl3dAddon();
    return false;
  }

  const rendered = runAddonSafe<boolean>(
    'webgl3dLayerAddon',
    () => {
      const state = ensureSharedRenderer();
      if (!state || state.contextLost) return false;

      const shotRec = shot as { shotId?: string; webgl3d?: unknown; scene3d?: unknown };
      const rawCfg = shotRec.webgl3d ?? shotRec.scene3d;
      const config = normalizeWebgl3dConfig(rawCfg);
      const backing = computeWebgl3dBackingSize(width, height, config.resolutionScale);

      if (state.canvas.width !== backing.width || state.canvas.height !== backing.height) {
        state.renderer.setSize(backing.width, backing.height, false);
      }

      const sceneKey = `${shotRec.shotId || 'shot'}:${backing.width}x${backing.height}:${JSON.stringify(rawCfg || {})}`;
      if (!state.scene || !state.camera || state.activeSceneKey !== sceneKey) {
        rebuildScene(state, config, backing.width, backing.height);
        state.activeSceneKey = sceneKey;
      }

      if (!state.scene || !state.camera) return false;

      // Sync lightweight camera orbit/pitch/roll from 2D cinematic camera rig
      const basePos = config.cameraPos;
      const tgt = config.cameraTarget;
      const relX = basePos[0] - tgt[0];
      const relY = basePos[1] - tgt[1];
      const relZ = basePos[2] - tgt[2];
      const radiusXZ = Math.hypot(relX, relZ);
      const baseYaw = Math.atan2(relX, relZ);
      const yaw = baseYaw + (orbitDeg * Math.PI) / 180;
      const pitchOffsetY = Math.sin((pitchDeg * Math.PI) / 180) * Math.max(0.5, radiusXZ * 0.35);

      state.camera.aspect = backing.width / Math.max(1, backing.height);
      state.camera.position.set(
        tgt[0] + Math.sin(yaw) * radiusXZ,
        tgt[1] + relY + pitchOffsetY,
        tgt[2] + Math.cos(yaw) * radiusXZ,
      );
      state.camera.lookAt(tgt[0], tgt[1], tgt[2]);
      if (Math.abs(rollDeg) > 0.01) {
        state.camera.rotation.z += (rollDeg * Math.PI) / 180;
      }
      state.camera.updateProjectionMatrix();

      // Seek-exact node keyframes + additive spin (zero per-frame allocations)
      const t = isFiniteNum(globalSec) ? globalSec : 0;
      const kfT = isFiniteNum(sceneProgress)
        ? clamp(sceneProgress, 0, 1)
        : isFiniteNum(durationSec) && durationSec > 0
          ? clamp(t / durationSec, 0, 1)
          : 0;
      for (let i = 0; i < state.animatedMeshes.length; i++) {
        const entry = state.animatedMeshes[i];
        if (entry.keyframes.length > 0) {
          const sampled = evaluateWebgl3dMeshKeyframes(
            entry.keyframes,
            kfT,
            entry.kfBase,
            entry.kfScratch,
          );
          entry.pivotGroup.position.set(
            sampled.posX + entry.pivotOffset[0],
            sampled.posY + entry.pivotOffset[1],
            sampled.posZ + entry.pivotOffset[2],
          );
          entry.pivotGroup.rotation.set(
            sampled.rotX + (entry.hasSpin ? entry.spinRad[0] * t : 0),
            sampled.rotY + (entry.hasSpin ? entry.spinRad[1] * t : 0),
            sampled.rotZ + (entry.hasSpin ? entry.spinRad[2] * t : 0),
          );
          entry.pivotGroup.scale.set(sampled.scaleX, sampled.scaleY, sampled.scaleZ);
          if (entry.colorMaterial) {
            if (entry.hasOpacityKeyframes) {
              entry.colorMaterial.opacity = sampled.opacity;
            }
            if (entry.hasColorKeyframes && entry.scratchColor) {
              entry.scratchColor.set(sampled.color);
              entry.colorMaterial.color.copy(entry.scratchColor);
            }
          }
        } else if (entry.hasSpin) {
          entry.pivotGroup.rotation.set(
            entry.baseRot[0] + entry.spinRad[0] * t,
            entry.baseRot[1] + entry.spinRad[1] * t,
            entry.baseRot[2] + entry.spinRad[2] * t,
          );
        }
      }

      // Optional single planar reflection pass (half-res target)
      if (state.reflectionPlane && state.reflectionTarget && state.reflectionCamera) {
        const planeY = config.planarReflection.y;
        state.reflectionPlane.visible = false;
        state.reflectionCamera.copy(state.camera);
        state.reflectionCamera.position.y = planeY * 2 - state.camera.position.y;
        state.reflectionCamera.lookAt(tgt[0], planeY * 2 - tgt[1], tgt[2]);
        state.renderer.setRenderTarget(state.reflectionTarget);
        state.renderer.clear();
        state.renderer.render(state.scene, state.reflectionCamera);
        state.renderer.setRenderTarget(null);
        state.reflectionPlane.visible = true;
      }

      // Synchronous render + immediate blit (preserveDrawingBuffer: false safe!)
      state.renderer.setClearColor(new state.THREE.Color(config.backgroundColor), config.transparent ? 0 : 1);
      state.renderer.clear();
      state.renderer.render(state.scene, state.camera);
      if (!config.transparent) {
        ctx.save();
        ctx.fillStyle = config.backgroundColor;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      ctx.drawImage(state.canvas, 0, 0, width, height);
      return true;
    },
    false,
  );

  return rendered === true;
}

/**
 * Releases all Three.js geometries, materials, textures, render targets, and shared WebGLRenderer.
 * Call after export finishes or when tearing down a `webgl_3d` session.
 */
export function disposeWebgl3dAddon(): void {
  if (!sharedState) return;
  const state = sharedState;
  sharedState = null;
  disposeActiveSceneGraph(state);
  try {
    state.canvas.removeEventListener('webglcontextlost', state.handleContextLost, false);
    state.canvas.removeEventListener('webglcontextrestored', state.handleContextRestored, false);
    state.renderer.dispose();
  } catch {
    // Safe cleanup on already-lost contexts.
  }
}
