/**
 * OmniFlow Phase 3 Helper: Strict Pure-TypeScript `webgl3d` / `scene3d` Validator
 *
 * - ZERO `three` runtime or type imports (safe for pure validator & 2D bundles).
 * - Non-blocking diagnostics (`error` | `warning`) with transparent field paths
 *   to eliminate silent drops on `webgl3d` scenes.
 */

import { expandWebgl3dAssetRefs } from './model3dAssetExpander';
import {
  WEBGL3D_CAMERA_PRESET_IDS,
  WEBGL3D_LIGHT_PULSE_MODES,
  WEBGL3D_MAX_EMISSIVE_RIMS,
  WEBGL3D_MAX_GOD_RAYS,
  WEBGL3D_MOOD_IDS,
  WEBGL3D_SURFACE_NOISE_PATTERNS,
  WEBGL3D_VFX_MODES,
} from './cinematicPresets';
import {
  WEBGL3D_DEPTH_MODES,
  WEBGL3D_LAYER_ORDERS,
  WEBGL3D_QUALITY_MODES,
  WEBGL3D_SHAKE_PRESETS,
} from './phase3QualityAndFx';
import {
  WEBGL3D_EXPRESSION_PRESETS,
  WEBGL3D_EXPRESSION_ROLES,
  WEBGL3D_FOOTLOCK_MODES,
  WEBGL3D_MAX_PARTICLES_PER_SYSTEM,
  WEBGL3D_MAX_PARTICLE_SYSTEMS,
  WEBGL3D_MAX_TRAIL_RIBBONS,
  WEBGL3D_PARTICLE_BLEND_MODES,
  WEBGL3D_PARTICLE_PRESETS,
} from './phase4FxAndRig';
import {
  buildStaticMergeBucketKey,
  collectDynamicExcludedMeshIds,
  isMeshEligibleForStaticMerge,
  resolveWebgl3dInstanceCap,
  resolveWebgl3dMeshCap,
  resolveWebgl3dPostMergeDrawCap,
  resolveWebgl3dTierCaps,
  WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH,
  WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH,
  WEBGL3D_MAX_ANIMATED_INSTANCED_MESHES,
  WEBGL3D_MAX_CANVAS_MAPS_GPU,
  WEBGL3D_MAX_INSTANCED_MESHES,
  WEBGL3D_MAX_INSTANCES_PER_MESH,
  WEBGL3D_MAX_LOGICAL_CANVAS_MAPS,
  WEBGL3D_MAX_MATERIALS_CAP,
  WEBGL3D_MAX_MERGE_GROUP_SIZE,
} from './phase5CapEfficiency';
import {
  WEBGL3D_MAX_CLIP_CONSTANT,
  WEBGL3D_MAX_SCENE_CLIP_PLANES,
  WEBGL3D_MAX_SHOT_CLIP_PLANES,
  WEBGL3D_MAX_TUBE_RADIUS,
  WEBGL3D_MAX_TUBE_RADIUS_PROFILE,
  WEBGL3D_MIN_CLIP_CONSTANT,
  WEBGL3D_MIN_TUBE_RADIUS,
} from './phase6CutawayAndTube';
import {
  WEBGL3D_CAMERA_FAR_MAX,
  WEBGL3D_CAMERA_FAR_MIN,
  WEBGL3D_CULL_DIST_MAX,
  WEBGL3D_CULL_DIST_MIN,
  WEBGL3D_MAX_CAMERA_IMPULSES,
  WEBGL3D_MAX_DELTA_MESHES,
  WEBGL3D_MAX_LIGHT_OVERRIDES,
  WEBGL3D_MAX_MESH_OVERRIDES,
  WEBGL3D_MAX_TERRAIN_COLOR_STOPS,
  WEBGL3D_MAX_WORLD_ANCHORS,
} from './phase7WorldAndCamera';
import {
  AUDIO_DRIVE_CURVES,
  AUDIO_DRIVE_MAX_TRACKS,
  AUDIO_DRIVE_SOURCES,
  AUDIO_DRIVE_TARGETS,
} from './audioDriveHelper';
import {
  resolveWebgl3dAnimatedCanvasMapCap,
  WEBGL3D_MAX_CANVAS_STATES,
} from './proceduralCanvasTexture';
import {
  GLB_INSTANCE_MAX_TRIS,
  GLB_MAX_ATTACHMENTS,
  GLB_MAX_BONE_OVERRIDES,
  GLB_MAX_HIDE_NODES,
  GLB_MAX_MORPH_OVERRIDES,
} from './glbVaultCustomizer';
import {
  classifyTextureMapSource,
  resolveTextureMapTierCountCap,
} from './textureMapsHelper';
import { isCustomAssetVaultEnabled } from '../../customAssetVaultService';

const VALID_AUDIO_DRIVE_SOURCES = new Set<string>(AUDIO_DRIVE_SOURCES);
const VALID_AUDIO_DRIVE_TARGETS = new Set<string>(AUDIO_DRIVE_TARGETS);
const VALID_AUDIO_DRIVE_CURVES = new Set<string>(AUDIO_DRIVE_CURVES);

function validateAudioDriveField(
  rawDrive: unknown,
  fieldPath: string,
  out: Webgl3dValidationDiagnostic[],
): void {
  if (rawDrive === undefined || rawDrive === null) return;
  const list = Array.isArray(rawDrive) ? rawDrive : [rawDrive];
  if (list.length > AUDIO_DRIVE_MAX_TRACKS) {
    out.push({
      severity: 'warning',
      path: fieldPath,
      code: 'WEBGL3D_CAP_EXCEEDED',
      message: `audioDrive length (${list.length}) exceeds cap of ${AUDIO_DRIVE_MAX_TRACKS} tracks.`,
    });
  }
  const lim = Math.min(list.length, AUDIO_DRIVE_MAX_TRACKS);
  for (let i = 0; i < lim; i++) {
    const item = list[i];
    const itemPath = Array.isArray(rawDrive) ? `${fieldPath}[${i}]` : fieldPath;
    if (!isPlainObject(item)) {
      out.push({
        severity: 'warning',
        path: itemPath,
        code: 'WEBGL3D_INVALID_AUDIO_DRIVE',
        message: `audioDrive entry at ${itemPath} must be an object.`,
      });
      continue;
    }
    if (item.source !== undefined) {
      const src = typeof item.source === 'string' ? item.source.trim().toLowerCase() : '';
      if (!VALID_AUDIO_DRIVE_SOURCES.has(src)) {
        out.push({
          severity: 'warning',
          path: `${itemPath}.source`,
          code: 'WEBGL3D_UNKNOWN_AUDIO_DRIVE_SOURCE',
          message: `Unknown audioDrive.source "${String(item.source)}" (expected "voice" or "bgm").`,
        });
      }
    }
    if (item.target !== undefined) {
      const tgt = typeof item.target === 'string' ? item.target.trim() : '';
      if (!VALID_AUDIO_DRIVE_TARGETS.has(tgt)) {
        out.push({
          severity: 'warning',
          path: `${itemPath}.target`,
          code: 'WEBGL3D_UNKNOWN_AUDIO_DRIVE_TARGET',
          message: `Unknown audioDrive.target "${String(item.target)}" (expected ${AUDIO_DRIVE_TARGETS.join(', ')}).`,
        });
      }
    }
    if (item.curve !== undefined) {
      const crv = typeof item.curve === 'string' ? item.curve.trim() : '';
      if (!VALID_AUDIO_DRIVE_CURVES.has(crv)) {
        out.push({
          severity: 'warning',
          path: `${itemPath}.curve`,
          code: 'WEBGL3D_UNKNOWN_AUDIO_DRIVE_CURVE',
          message: `Unknown audioDrive.curve "${String(item.curve)}" (expected ${AUDIO_DRIVE_CURVES.join(', ')}).`,
        });
      }
    }
    if (
      item.threshold !== undefined &&
      (!isFiniteNum(item.threshold) || item.threshold < 0 || item.threshold > 1)
    ) {
      out.push({
        severity: 'warning',
        path: `${itemPath}.threshold`,
        code: 'WEBGL3D_AUDIO_DRIVE_RANGE',
        message: `audioDrive.threshold (${String(item.threshold)}) clamped to 0..1.`,
      });
    }
    if (
      item.gain !== undefined &&
      (!isFiniteNum(item.gain) || item.gain < 0 || item.gain > 8)
    ) {
      out.push({
        severity: 'warning',
        path: `${itemPath}.gain`,
        code: 'WEBGL3D_AUDIO_DRIVE_RANGE',
        message: `audioDrive.gain (${String(item.gain)}) clamped to 0..8.`,
      });
    }
    if (isFiniteNum(item.min) && isFiniteNum(item.max) && item.min > item.max) {
      out.push({
        severity: 'warning',
        path: `${itemPath}.min`,
        code: 'WEBGL3D_AUDIO_DRIVE_RANGE',
        message: `audioDrive.min (${item.min}) is greater than max (${item.max}).`,
      });
    }
  }
}

export interface Webgl3dValidationDiagnostic {
  severity: 'error' | 'warning';
  path: string;
  code: string;
  message: string;
}

export interface Webgl3dHealthStats {
  webgl3dShotCount: number;
  maxMeshes: number;
  meshCap: number;
  maxOutlines: number;
  outlineCap: 24;
  maxCanvasMaps: number;
  canvasMapCap: number;
  logicalCanvasMaps?: number;
  maxLights: number;
  lightCap: number;
  maxMaterials: number;
  materialCap: number;
  maxWaterShaders: number;
  waterShaderCap: number;
  maxClothShaders: number;
  clothShaderCap: number;
  maxSpringNodes: number;
  springNodeCap: 24;
  maxGodRays?: number;
  godRayCap?: 6;
  maxEmissiveRims?: number;
  emissiveRimCap?: 16;
  activeMood?: string | null;
  qualityMode?: string | null;
  demotedFromUltra?: boolean;
  bloomEnabled?: boolean;
  layerOrder?: string | null;
  depthMode?: string | null;
  particleSystemCount?: number;
  particleSystemCap?: number;
  trailRibbonCount?: number;
  hasFootLock?: boolean;
  hasExpressionTrack?: boolean;
  instancedMeshCount?: number;
  instancedMeshCap?: number;
  mergedGroupCount?: number;
  atlasCount?: number;
  wordTriggerCount?: number;
  clipPlaneCount?: number;
  variableTubeCount?: number;
  terrainCount?: number;
  ribbonCount?: number;
  worldAnchorCount?: number;
  worldAnchorCap?: number;
  sharedWorldCount?: number;
  animatedInstancedCount?: number;
  animatedInstancedCap?: number;
  postMergeDrawCalls?: number;
  postMergeDrawCap?: number;
  shadowLightCap?: number;
  assetRefCount: number;
  modelLibraryCount: number;
  hasCapOverflow: boolean;
}

export function createEmptyWebgl3dHealthStats(modelLibraryCount = 0): Webgl3dHealthStats {
  return {
    webgl3dShotCount: 0,
    maxMeshes: 0,
    meshCap: 64,
    maxOutlines: 0,
    outlineCap: 24,
    maxCanvasMaps: 0,
    canvasMapCap: WEBGL3D_MAX_CANVAS_MAPS_GPU,
    logicalCanvasMaps: 0,
    maxLights: 0,
    lightCap: 6,
    maxMaterials: 0,
    materialCap: WEBGL3D_MAX_MATERIALS_CAP,
    maxWaterShaders: 0,
    waterShaderCap: 2,
    maxClothShaders: 0,
    clothShaderCap: 8,
    maxSpringNodes: 0,
    springNodeCap: 24,
    maxGodRays: 0,
    godRayCap: 6,
    maxEmissiveRims: 0,
    emissiveRimCap: 16,
    activeMood: null,
    qualityMode: null,
    demotedFromUltra: false,
    bloomEnabled: false,
    layerOrder: null,
    depthMode: null,
    particleSystemCount: 0,
    particleSystemCap: WEBGL3D_MAX_PARTICLE_SYSTEMS,
    trailRibbonCount: 0,
    hasFootLock: false,
    hasExpressionTrack: false,
    instancedMeshCount: 0,
    instancedMeshCap: WEBGL3D_MAX_INSTANCED_MESHES,
    mergedGroupCount: 0,
    atlasCount: 0,
    wordTriggerCount: 0,
    clipPlaneCount: 0,
    variableTubeCount: 0,
    terrainCount: 0,
    ribbonCount: 0,
    worldAnchorCount: 0,
    worldAnchorCap: WEBGL3D_MAX_WORLD_ANCHORS,
    sharedWorldCount: 0,
    animatedInstancedCount: 0,
    animatedInstancedCap: WEBGL3D_MAX_ANIMATED_INSTANCED_MESHES,
    shadowLightCap: 1,
    assetRefCount: 0,
    modelLibraryCount,
    hasCapOverflow: false,
  };
}

const VALID_GEOMETRIES = new Set([
  'box',
  'sphere',
  'plane',
  'cylinder',
  'cone',
  'torus',
  'icosahedron',
  'capsule',
  'lathe',
  'extrude',
  'tube',
  'terrain',
  'ribbonPath',
]);

const VALID_LIGHT_TYPES = new Set([
  'ambient',
  'hemisphere',
  'directional',
  'point',
  'spot',
]);

const VALID_SHADER_MODES = new Set(['pbr', 'toon']);

const VALID_AUDIO_SOURCES = new Set(['energy', 'openness', 'width']);

const VALID_MOOD_SET = new Set<string>(WEBGL3D_MOOD_IDS);
const VALID_CAMERA_PRESET_SET = new Set<string>(WEBGL3D_CAMERA_PRESET_IDS);
const VALID_PULSE_MODE_SET = new Set<string>(WEBGL3D_LIGHT_PULSE_MODES);
const VALID_QUALITY_SET = new Set<string>(WEBGL3D_QUALITY_MODES);
const VALID_SHAKE_PRESET_SET = new Set<string>(WEBGL3D_SHAKE_PRESETS);
const VALID_LAYER_ORDER_SET = new Set<string>(WEBGL3D_LAYER_ORDERS);
const VALID_DEPTH_MODE_SET = new Set<string>(WEBGL3D_DEPTH_MODES);
const VALID_PARTICLE_PRESET_SET = new Set<string>(WEBGL3D_PARTICLE_PRESETS);
const VALID_PARTICLE_BLEND_SET = new Set<string>(WEBGL3D_PARTICLE_BLEND_MODES);
const VALID_FOOTLOCK_MODE_SET = new Set<string>(WEBGL3D_FOOTLOCK_MODES);
const VALID_EXPRESSION_PRESET_SET = new Set<string>(WEBGL3D_EXPRESSION_PRESETS);
const VALID_EXPRESSION_ROLE_SET = new Set<string>(WEBGL3D_EXPRESSION_ROLES);
const VALID_TONEMAPPING_SET = new Set<string>(['none', 'aces', 'aces_filmic', 'acesfilmic']);

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateHex6Field(
  val: unknown,
  path: string,
  out: Webgl3dValidationDiagnostic[],
): void {
  if (val === undefined) return;
  if (typeof val !== 'string' || !HEX_6_RE.test(val.trim())) {
    out.push({
      severity: 'warning',
      path,
      code: 'WEBGL3D_INVALID_HEX6',
      message: `Expected strict 6-digit "#RRGGBB" color at ${path} (got ${JSON.stringify(val)}); falling back to default.`,
    });
  }
}

function validateVec3Field(
  val: unknown,
  path: string,
  out: Webgl3dValidationDiagnostic[],
): [number, number, number] | null {
  if (val === undefined) return null;
  if (Array.isArray(val)) {
    if (
      val.length < 3 ||
      !isFiniteNum(val[0]) ||
      !isFiniteNum(val[1]) ||
      !isFiniteNum(val[2])
    ) {
      out.push({
        severity: 'warning',
        path,
        code: 'WEBGL3D_INVALID_VEC3',
        message: `Expected [x, y, z] finite numbers (length >= 3) at ${path}; reverting to default.`,
      });
      return null;
    }
    return [val[0], val[1], val[2]];
  }
  if (isPlainObject(val)) {
    for (const axis of ['x', 'y', 'z'] as const) {
      if (val[axis] !== undefined && !isFiniteNum(val[axis])) {
        out.push({
          severity: 'warning',
          path: `${path}.${axis}`,
          code: 'WEBGL3D_INVALID_VEC3',
          message: `Vector axis ${path}.${axis} must be a finite number.`,
        });
        return null;
      }
    }
    return [
      isFiniteNum(val.x) ? val.x : 0,
      isFiniteNum(val.y) ? val.y : 0,
      isFiniteNum(val.z) ? val.z : 0,
    ];
  }
  out.push({
    severity: 'warning',
    path,
    code: 'WEBGL3D_INVALID_VEC3',
    message: `Scalar or non-vector value at ${path}; expected [x, y, z] or {x, y, z}.`,
  });
  return null;
}

const VALID_SURFACE_NOISE_PATTERN_SET = new Set<string>([
  ...WEBGL3D_SURFACE_NOISE_PATTERNS,
  'cells',
]);

function validateRimLightField(
  rawRim: unknown,
  fieldPath: string,
  out: Webgl3dValidationDiagnostic[],
  counters: { emissiveRims: number },
): void {
  if (rawRim === undefined || rawRim === false) return;
  if (rawRim === true) {
    counters.emissiveRims += 1;
  } else if (isPlainObject(rawRim)) {
    validateHex6Field(rawRim.color, `${fieldPath}.color`, out);
    if (rawRim.enabled !== false) {
      counters.emissiveRims += 1;
    }
  }
  if (counters.emissiveRims > WEBGL3D_MAX_EMISSIVE_RIMS) {
    out.push({
      severity: 'warning',
      path: fieldPath,
      code: 'WEBGL3D_CAP_EXCEEDED',
      message: `emissiveRim/rimLight count exceeds mobile cap of ${WEBGL3D_MAX_EMISSIVE_RIMS} per shot; extras are skipped.`,
    });
  }
}

function validateSurfaceNoiseField(
  rawNoise: unknown,
  fieldPath: string,
  out: Webgl3dValidationDiagnostic[],
): void {
  if (rawNoise === undefined || rawNoise === false || rawNoise === true) return;
  if (!isPlainObject(rawNoise)) {
    out.push({
      severity: 'warning',
      path: fieldPath,
      code: 'WEBGL3D_INVALID_SURFACE_NOISE',
      message: `surfaceNoise at ${fieldPath} must be a boolean or object.`,
    });
    return;
  }
  if (rawNoise.pattern !== undefined) {
    const p = typeof rawNoise.pattern === 'string' ? rawNoise.pattern.trim().toLowerCase() : '';
    if (!VALID_SURFACE_NOISE_PATTERN_SET.has(p)) {
      out.push({
        severity: 'warning',
        path: `${fieldPath}.pattern`,
        code: 'WEBGL3D_UNKNOWN_SURFACE_NOISE_PATTERN',
        message: `Unknown surfaceNoise pattern "${String(rawNoise.pattern)}" (expected "fbm", "voronoi", or "stripes").`,
      });
    }
  }
  validateHex6Field(rawNoise.colorB, `${fieldPath}.colorB`, out);
  if (isFiniteNum(rawNoise.scale) && (rawNoise.scale < 0.1 || rawNoise.scale > 80)) {
    out.push({
      severity: 'warning',
      path: `${fieldPath}.scale`,
      code: 'WEBGL3D_SURFACE_NOISE_RANGE',
      message: `surfaceNoise.scale (${rawNoise.scale}) clamped to 0.1..80.`,
    });
  }
  if (isFiniteNum(rawNoise.bumpStrength) && (rawNoise.bumpStrength < 0 || rawNoise.bumpStrength > 1.5)) {
    out.push({
      severity: 'warning',
      path: `${fieldPath}.bumpStrength`,
      code: 'WEBGL3D_SURFACE_NOISE_RANGE',
      message: `surfaceNoise.bumpStrength (${rawNoise.bumpStrength}) clamped to 0..1.5.`,
    });
  }
  if (
    Array.isArray(rawNoise.roughnessRange) &&
    rawNoise.roughnessRange.some((v) => isFiniteNum(v) && (v < 0.04 || v > 1))
  ) {
    out.push({
      severity: 'warning',
      path: `${fieldPath}.roughnessRange`,
      code: 'WEBGL3D_SURFACE_NOISE_RANGE',
      message: `surfaceNoise.roughnessRange values clamped to 0.04..1.0.`,
    });
  }
}

function validateVolumetricBeamField(
  rawBeam: unknown,
  fieldPath: string,
  out: Webgl3dValidationDiagnostic[],
): void {
  if (rawBeam === undefined || rawBeam === false || rawBeam === true) return;
  if (!isPlainObject(rawBeam)) {
    out.push({
      severity: 'warning',
      path: fieldPath,
      code: 'WEBGL3D_INVALID_BEAM',
      message: `volumetricBeam at ${fieldPath} must be a boolean or object.`,
    });
    return;
  }
  validateHex6Field(rawBeam.color, `${fieldPath}.color`, out);
  if (rawBeam.opacity !== undefined && (!isFiniteNum(rawBeam.opacity) || rawBeam.opacity < 0.02 || rawBeam.opacity > 1)) {
    out.push({
      severity: 'warning',
      path: `${fieldPath}.opacity`,
      code: 'WEBGL3D_OPACITY_RANGE',
      message: `volumetricBeam.opacity (${String(rawBeam.opacity)}) clamped to 0.02..1.`,
    });
  }
  if (
    rawBeam.edgeSoftness !== undefined &&
    (!isFiniteNum(rawBeam.edgeSoftness) || rawBeam.edgeSoftness < 0.5 || rawBeam.edgeSoftness > 8)
  ) {
    out.push({
      severity: 'warning',
      path: `${fieldPath}.edgeSoftness`,
      code: 'WEBGL3D_BEAM_RANGE',
      message: `volumetricBeam.edgeSoftness (${String(rawBeam.edgeSoftness)}) clamped to 0.5..8.`,
    });
  }
  if (
    rawBeam.verticalFade !== undefined &&
    (!isFiniteNum(rawBeam.verticalFade) || rawBeam.verticalFade < 0.2 || rawBeam.verticalFade > 6)
  ) {
    out.push({
      severity: 'warning',
      path: `${fieldPath}.verticalFade`,
      code: 'WEBGL3D_BEAM_RANGE',
      message: `volumetricBeam.verticalFade (${String(rawBeam.verticalFade)}) clamped to 0.2..6.`,
    });
  }
}

function validateMaterialSpec(
  mat: unknown,
  matPath: string,
  out: Webgl3dValidationDiagnostic[],
  counters: {
    canvasMaps: number;
    logicalCanvasMaps: number;
    animatedCanvasMaps: number;
    emissiveRims: number;
    atlasIds: Set<string>;
    textureMaps?: number;
  },
  limits?: {
    maxCanvasMapsGpu?: number;
    maxLogicalCanvasMaps?: number;
    maxAnimatedCanvasMaps?: number;
    maxCanvasTexSize?: number;
    maxTextureMaps?: number;
    assetLibraryMedia?: Record<string, unknown> | null;
  },
): void {
  const maxCanvasMapsGpu = limits?.maxCanvasMapsGpu ?? WEBGL3D_MAX_CANVAS_MAPS_GPU;
  const maxLogicalCanvasMaps = limits?.maxLogicalCanvasMaps ?? WEBGL3D_MAX_LOGICAL_CANVAS_MAPS;
  const maxAnimatedCanvasMaps = limits?.maxAnimatedCanvasMaps ?? 4;
  const maxCanvasTexSize = limits?.maxCanvasTexSize ?? 512;
  if (!isPlainObject(mat)) {
    out.push({
      severity: 'warning',
      path: matPath,
      code: 'WEBGL3D_INVALID_MATERIAL',
      message: `Material entry at ${matPath} must be an object.`,
    });
    return;
  }
  validateHex6Field(mat.color, `${matPath}.color`, out);
  validateHex6Field(mat.emissive, `${matPath}.emissive`, out);
  validateHex6Field(mat.sheenColor, `${matPath}.sheenColor`, out);
  const rimFieldName = mat.rimLight !== undefined ? 'rimLight' : 'emissiveRim';
  validateRimLightField(mat.rimLight !== undefined ? mat.rimLight : mat.emissiveRim, `${matPath}.${rimFieldName}`, out, counters);
  if (mat.surfaceNoise !== undefined) {
    validateSurfaceNoiseField(mat.surfaceNoise, `${matPath}.surfaceNoise`, out);
  }
  if (mat.volumetricBeam !== undefined) {
    validateVolumetricBeamField(mat.volumetricBeam, `${matPath}.volumetricBeam`, out);
  }
  if (mat.vfxShader !== undefined && mat.vfxShader !== false && mat.vfxShader !== true) {
    if (typeof mat.vfxShader === 'string') {
      const m = mat.vfxShader.trim().toLowerCase();
      if (m.length > 0 && m !== 'none' && !(WEBGL3D_VFX_MODES as readonly string[]).includes(m)) {
        out.push({
          severity: 'warning',
          path: `${matPath}.vfxShader`,
          code: 'WEBGL3D_UNKNOWN_VFX_MODE',
          message: `Unknown vfxShader mode "${mat.vfxShader}" (valid: ${WEBGL3D_VFX_MODES.join(', ')}).`,
        });
      }
    } else if (!isPlainObject(mat.vfxShader)) {
      out.push({
        severity: 'warning',
        path: `${matPath}.vfxShader`,
        code: 'WEBGL3D_INVALID_VFX',
        message: `vfxShader at ${matPath}.vfxShader must be a boolean, mode string, or object.`,
      });
    } else if (mat.vfxShader.enabled !== false) {
      const vs = mat.vfxShader;
      if (vs.mode !== undefined) {
        const mk = typeof vs.mode === 'string' ? vs.mode.trim().toLowerCase() : '';
        if (!(WEBGL3D_VFX_MODES as readonly string[]).includes(mk)) {
          out.push({
            severity: 'warning',
            path: `${matPath}.vfxShader.mode`,
            code: 'WEBGL3D_UNKNOWN_VFX_MODE',
            message: `Unknown vfxShader mode "${String(vs.mode)}" (valid: ${WEBGL3D_VFX_MODES.join(', ')}).`,
          });
        }
      }
      validateHex6Field(vs.colorA, `${matPath}.vfxShader.colorA`, out);
      validateHex6Field(vs.colorB, `${matPath}.vfxShader.colorB`, out);
      const checkVfxRange = (val: unknown, key: string, min: number, max: number) => {
        if (val !== undefined && (!isFiniteNum(val) || val < min || val > max)) {
          out.push({
            severity: 'warning',
            path: `${matPath}.vfxShader.${key}`,
            code: 'WEBGL3D_RANGE_CLAMP',
            message: `vfxShader.${key} (${String(val)}) clamped to ${min}..${max}.`,
          });
        }
      };
      checkVfxRange(vs.speed, 'speed', 0, 12);
      checkVfxRange(vs.scale, 'scale', 0.2, 20);
      checkVfxRange(vs.intensity, 'intensity', 0, 4);
      checkVfxRange(vs.distortion, 'distortion', 0, 2.5);
      checkVfxRange(vs.fresnelEdge, 'fresnelEdge', 0, 6);
      checkVfxRange(vs.verticalFade, 'verticalFade', 0, 4);
    }
  }
  if (isPlainObject(mat.bloom)) {
    validateHex6Field(mat.bloom.color, `${matPath}.bloom.color`, out);
    if (
      mat.bloom.opacity !== undefined &&
      (!isFiniteNum(mat.bloom.opacity) || mat.bloom.opacity < 0.05 || mat.bloom.opacity > 0.95)
    ) {
      out.push({
        severity: 'warning',
        path: `${matPath}.bloom.opacity`,
        code: 'WEBGL3D_OPACITY_RANGE',
        message: `bloom.opacity (${String(mat.bloom.opacity)}) clamped to 0.05..0.95.`,
      });
    }
  }

  if (mat.shaderMode !== undefined) {
    const mode = typeof mat.shaderMode === 'string' ? mat.shaderMode.trim().toLowerCase() : '';
    if (!VALID_SHADER_MODES.has(mode)) {
      out.push({
        severity: 'warning',
        path: `${matPath}.shaderMode`,
        code: 'WEBGL3D_UNKNOWN_SHADER_MODE',
        message: `Unknown shaderMode "${String(mat.shaderMode)}" at ${matPath}.shaderMode (expected "pbr" or "toon").`,
      });
    }
  }
  if (mat.toonSteps !== undefined && (!isFiniteNum(mat.toonSteps) || mat.toonSteps < 2 || mat.toonSteps > 5)) {
    out.push({
      severity: 'warning',
      path: `${matPath}.toonSteps`,
      code: 'WEBGL3D_TOON_STEPS_RANGE',
      message: `toonSteps (${String(mat.toonSteps)}) clamped to 2..5.`,
    });
  }
  if (mat.canvasMap !== undefined) {
    if (!isPlainObject(mat.canvasMap)) {
      out.push({
        severity: 'warning',
        path: `${matPath}.canvasMap`,
        code: 'WEBGL3D_INVALID_CANVAS_MAP',
        message: `canvasMap at ${matPath}.canvasMap must be an object with layers[].`,
      });
    } else {
      const rawAtlasId =
        typeof mat.canvasMap.atlasId === 'string' && mat.canvasMap.atlasId.trim()
          ? mat.canvasMap.atlasId.trim()
          : null;
      counters.logicalCanvasMaps += 1;
      if (counters.logicalCanvasMaps > maxLogicalCanvasMaps) {
        out.push({
          severity: 'warning',
          path: `${matPath}.canvasMap`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `canvasMap logical reference count exceeds cap of ${maxLogicalCanvasMaps} per shot; extras are skipped.`,
        });
      }
      if (rawAtlasId) {
        if (!counters.atlasIds.has(rawAtlasId)) {
          counters.atlasIds.add(rawAtlasId);
          counters.canvasMaps += 1;
        }
      } else {
        counters.canvasMaps += 1;
      }
      if (counters.canvasMaps > maxCanvasMapsGpu) {
        out.push({
          severity: 'warning',
          path: `${matPath}.canvasMap`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `canvasMap count exceeds cap of ${maxCanvasMapsGpu} GPU textures per shot; extras are skipped.`,
        });
      }
      if (isFiniteNum(mat.canvasMap.size) && (mat.canvasMap.size < 128 || mat.canvasMap.size > maxCanvasTexSize)) {
        out.push({
          severity: 'warning',
          path: `${matPath}.canvasMap.size`,
          code: 'WEBGL3D_CANVAS_SIZE_RANGE',
          message: `canvasMap.size (${mat.canvasMap.size}) clamped to bounds 128..${maxCanvasTexSize}.`,
        });
      }
      if (!Array.isArray(mat.canvasMap.layers) || mat.canvasMap.layers.length === 0) {
        if (!isPlainObject(mat.canvasMap.states) || Object.keys(mat.canvasMap.states).length === 0) {
          out.push({
            severity: 'warning',
            path: `${matPath}.canvasMap.layers`,
            code: 'WEBGL3D_EMPTY_CANVAS_LAYERS',
            message: `canvasMap has empty layers[] and will not render a texture.`,
          });
        }
      }
      if (mat.canvasMap.animated === true) {
        counters.animatedCanvasMaps += 1;
        if (counters.animatedCanvasMaps > maxAnimatedCanvasMaps) {
          out.push({
            severity: 'warning',
            path: `${matPath}.canvasMap.animated`,
            code: 'WEBGL3D_ANIMATED_CANVAS_CAP_EXCEEDED',
            message: `Animated canvasMap count exceeds active tier cap (${maxAnimatedCanvasMaps}); excess maps fall back to frame-0 static texture.`,
          });
        }
      }
      if (
        mat.canvasMap.fpsCap !== undefined &&
        (!isFiniteNum(mat.canvasMap.fpsCap) || mat.canvasMap.fpsCap < 1 || mat.canvasMap.fpsCap > 60)
      ) {
        out.push({
          severity: 'warning',
          path: `${matPath}.canvasMap.fpsCap`,
          code: 'WEBGL3D_CANVAS_FPS_RANGE',
          message: `canvasMap.fpsCap (${String(mat.canvasMap.fpsCap)}) clamped to 1..60.`,
        });
      }
      if (isPlainObject(mat.canvasMap.states)) {
        const stateKeys = Object.keys(mat.canvasMap.states);
        if (stateKeys.length > WEBGL3D_MAX_CANVAS_STATES) {
          out.push({
            severity: 'warning',
            path: `${matPath}.canvasMap.states`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `canvasMap.states has ${stateKeys.length} entries; max is ${WEBGL3D_MAX_CANVAS_STATES}.`,
          });
        }
      }
      if (mat.canvasMap.stateKeyframes !== undefined && !Array.isArray(mat.canvasMap.stateKeyframes)) {
        out.push({
          severity: 'warning',
          path: `${matPath}.canvasMap.stateKeyframes`,
          code: 'WEBGL3D_INVALID_CANVAS_STATE_KF',
          message: `canvasMap.stateKeyframes must be an array of { state, t? | atSec? }.`,
        });
      }
      if (mat.canvasMap.audioDrive !== undefined) {
        validateAudioDriveField(mat.canvasMap.audioDrive, `${matPath}.canvasMap.audioDrive`, out);
      }
      if (Array.isArray(mat.canvasMap.layers)) {
        for (let li = 0; li < mat.canvasMap.layers.length; li++) {
          const lyr = mat.canvasMap.layers[li];
          if (isPlainObject(lyr)) {
            if (lyr.color !== undefined) {
              validateHex6Field(lyr.color, `${matPath}.canvasMap.layers[${li}].color`, out);
            }
            if (lyr.fill !== undefined) {
              validateHex6Field(lyr.fill, `${matPath}.canvasMap.layers[${li}].fill`, out);
            }
            if (lyr.audioDrive !== undefined) {
              validateAudioDriveField(lyr.audioDrive, `${matPath}.canvasMap.layers[${li}].audioDrive`, out);
            }
          }
        }
      }
      if (isPlainObject(mat.canvasMap.maps)) {
        const mapsObj = mat.canvasMap.maps as Record<string, unknown>;
        if (isPlainObject(mapsObj.bump)) {
          const bumpScale = (mapsObj.bump as Record<string, unknown>).scale;
          if (isFiniteNum(bumpScale) && (bumpScale < 0 || bumpScale > 0.15)) {
            out.push({
              severity: 'warning',
              path: `${matPath}.canvasMap.maps.bump.scale`,
              code: 'WEBGL3D_RELIEF_RANGE',
              message: `canvasMap.maps.bump.scale (${bumpScale}) clamped to 0..0.15.`,
            });
          }
        }
        if (isPlainObject(mapsObj.roughness)) {
          const rng = (mapsObj.roughness as Record<string, unknown>).range;
          if (Array.isArray(rng) && rng.some((v) => isFiniteNum(v) && (v < 0 || v > 1))) {
            out.push({
              severity: 'warning',
              path: `${matPath}.canvasMap.maps.roughness.range`,
              code: 'WEBGL3D_RELIEF_RANGE',
              message: `canvasMap.maps.roughness.range values clamped to 0..1.`,
            });
          }
        }
      }
    }
  }
  if (mat.textureMaps !== undefined) {
    if (!isPlainObject(mat.textureMaps)) {
      out.push({
        severity: 'warning',
        path: `${matPath}.textureMaps`,
        code: 'WEBGL3D_INVALID_TEXTURE_MAPS',
        message: `textureMaps at ${matPath}.textureMaps must be an object ({ albedo?, normal?, roughness?, repeat?, offset?, normalScale? }).`,
      });
    } else {
      const tm = mat.textureMaps;
      const maxTexCount = limits?.maxTextureMaps ?? 6;
      const vaultOn = isCustomAssetVaultEnabled();
      for (const slot of ['albedo', 'normal', 'roughness'] as const) {
        const rawSlot = tm[slot];
        if (rawSlot === undefined) continue;
        if (typeof rawSlot !== 'string' || !rawSlot.trim()) {
          out.push({
            severity: 'warning',
            path: `${matPath}.textureMaps.${slot}`,
            code: 'WEBGL3D_INVALID_TEXTURE_MAPS',
            message: `textureMaps.${slot} must be a non-empty string (assetLibrary.media key, data:image/ URI, or Vault ID).`,
          });
          continue;
        }
        if (counters.textureMaps !== undefined) {
          counters.textureMaps += 1;
          if (counters.textureMaps > maxTexCount) {
            out.push({
              severity: 'warning',
              path: `${matPath}.textureMaps.${slot}`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `textureMaps slot count exceeds tier cap of ${maxTexCount}; extra maps are skipped.`,
            });
          }
        }
        if (/^https?:\/\//i.test(rawSlot.trim())) {
          out.push({
            severity: 'warning',
            path: `${matPath}.textureMaps.${slot}`,
            code: 'WEBGL3D_TEXTURE_MAP_OFFLINE_ONLY',
            message: `textureMaps.${slot} uses external HTTP URL which is blocked in offline mode; use assetLibrary.media, data:image/ URI, or Vault ID.`,
          });
        } else {
          const res = classifyTextureMapSource(rawSlot, limits?.assetLibraryMedia, vaultOn);
          if (res.kind === 'vault_disabled') {
            out.push({
              severity: 'warning',
              path: `${matPath}.textureMaps.${slot}`,
              code: 'WEBGL3D_TEXTURE_MAP_VAULT_OFF',
              message: `textureMaps.${slot} references "${res.assetId}" while Use Vault Assets is OFF (or media key missing).`,
            });
          }
        }
      }
      if (
        tm.normalScale !== undefined &&
        (!isFiniteNum(tm.normalScale) || tm.normalScale < 0 || tm.normalScale > 4)
      ) {
        out.push({
          severity: 'warning',
          path: `${matPath}.textureMaps.normalScale`,
          code: 'WEBGL3D_RANGE_CLAMP',
          message: `textureMaps.normalScale (${String(tm.normalScale)}) clamped to 0..4.`,
        });
      }
    }
  }
}

/**
 * Pure validator for a shot's `webgl3d` / `scene3d` descriptor.
 * Flags typos, missing `materialId`, broken/cyclic `parentId`, cap overflows,
 * and heavy fog washout risks without mutating legacy blueprints.
 */
export function validateWebgl3dShotConfig(
  rawCfgInput: unknown,
  cfgPath: string,
  out: Webgl3dValidationDiagnostic[],
  opts?: {
    models3dMap?: Record<string, unknown>;
    assetLibraryMedia?: Record<string, unknown>;
    aspectRatio?: string;
    statsAcc?: Webgl3dHealthStats;
  },
): void {
  if (!isPlainObject(rawCfgInput)) {
    out.push({
      severity: 'error',
      path: cfgPath,
      code: 'WEBGL3D_INVALID_CONFIG',
      message: `${cfgPath} must be a JSON object.`,
    });
    return;
  }

  let rawCfg = rawCfgInput;
  const expansion = expandWebgl3dAssetRefs(rawCfgInput, opts?.models3dMap, cfgPath);
  if (expansion.diagnostics.length > 0) {
    for (const ed of expansion.diagnostics) {
      out.push(ed);
    }
  }
  if (expansion.didExpand) {
    rawCfg = expansion.config;
  }

  const statsAcc = opts?.statsAcc;
  if (statsAcc) {
    statsAcc.webgl3dShotCount += 1;
    statsAcc.assetRefCount += expansion.expandedRefCount;
    if (opts?.models3dMap) {
      statsAcc.modelLibraryCount = Math.max(
        statsAcc.modelLibraryCount,
        Object.keys(opts.models3dMap).length,
      );
    }
  }

  // Pre-resolve quality mode so all downstream caps respect draft/balanced/master/ultra
  let preResolvedQualityMode: string | null = null;
  if (rawCfg.quality !== undefined) {
    const qPre =
      typeof rawCfg.quality === 'string'
        ? rawCfg.quality.trim().toLowerCase()
        : isPlainObject(rawCfg.quality) && typeof rawCfg.quality.mode === 'string'
          ? rawCfg.quality.mode.trim().toLowerCase()
          : '';
    if (VALID_QUALITY_SET.has(qPre)) {
      preResolvedQualityMode = qPre;
    }
  }
  const tierCaps = resolveWebgl3dTierCaps(
    preResolvedQualityMode,
    rawCfg.mergeStatic === true,
    false,
  );
  if (statsAcc) {
    statsAcc.canvasMapCap = Math.max(statsAcc.canvasMapCap, tierCaps.maxCanvasMapsGpu);
    statsAcc.lightCap = Math.max(statsAcc.lightCap, tierCaps.maxLights);
    statsAcc.materialCap = Math.max(statsAcc.materialCap, tierCaps.maxMaterials);
    statsAcc.waterShaderCap = Math.max(statsAcc.waterShaderCap, tierCaps.maxWaterShaders);
    statsAcc.clothShaderCap = Math.max(statsAcc.clothShaderCap, tierCaps.maxClothShaders);
    statsAcc.particleSystemCap = Math.max(
      statsAcc.particleSystemCap ?? WEBGL3D_MAX_PARTICLE_SYSTEMS,
      tierCaps.maxParticleSystems,
    );
    statsAcc.instancedMeshCap = Math.max(
      statsAcc.instancedMeshCap ?? WEBGL3D_MAX_INSTANCED_MESHES,
      tierCaps.maxInstancedMeshes,
    );
    statsAcc.animatedInstancedCap = Math.max(
      statsAcc.animatedInstancedCap ?? WEBGL3D_MAX_ANIMATED_INSTANCED_MESHES,
      tierCaps.maxAnimatedInstancedMeshes,
    );
    statsAcc.worldAnchorCap = Math.max(
      statsAcc.worldAnchorCap ?? WEBGL3D_MAX_WORLD_ANCHORS,
      tierCaps.maxWorldAnchors,
    );
    statsAcc.shadowLightCap = Math.max(statsAcc.shadowLightCap ?? 1, tierCaps.maxShadowLights);
  }

  if (
    rawCfg.resolutionScale !== undefined &&
    (!isFiniteNum(rawCfg.resolutionScale) ||
      rawCfg.resolutionScale < 0.4 ||
      rawCfg.resolutionScale > tierCaps.resolutionScaleCap)
  ) {
    out.push({
      severity: 'warning',
      path: `${cfgPath}.resolutionScale`,
      code: 'WEBGL3D_RESOLUTION_CLAMPED',
      message: `resolutionScale (${String(rawCfg.resolutionScale)}) clamped to 0.4..${tierCaps.resolutionScaleCap} for ${tierCaps.effectiveQuality} mode.`,
    });
  }
  if (rawCfg.exportFullRes3d !== undefined && typeof rawCfg.exportFullRes3d !== 'boolean') {
    out.push({
      severity: 'warning',
      path: `${cfgPath}.exportFullRes3d`,
      code: 'WEBGL3D_INVALID_TYPE',
      message: `exportFullRes3d at ${cfgPath}.exportFullRes3d must be a boolean.`,
    });
  }

  validateHex6Field(rawCfg.backgroundColor, `${cfgPath}.backgroundColor`, out);

  if (rawCfg.toneMapping !== undefined) {
    const tm = typeof rawCfg.toneMapping === 'string' ? rawCfg.toneMapping.trim().toLowerCase() : '';
    if (!VALID_TONEMAPPING_SET.has(tm)) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.toneMapping`,
        code: 'WEBGL3D_UNKNOWN_TONE_MAPPING',
        message: `Unknown toneMapping "${String(rawCfg.toneMapping)}" at ${cfgPath}.toneMapping (expected "none" or "aces").`,
      });
    }
  }
  if (
    rawCfg.toneMappingExposure !== undefined &&
    (!isFiniteNum(rawCfg.toneMappingExposure) ||
      rawCfg.toneMappingExposure < 0.5 ||
      rawCfg.toneMappingExposure > 2.0)
  ) {
    out.push({
      severity: 'warning',
      path: `${cfgPath}.toneMappingExposure`,
      code: 'WEBGL3D_EXPOSURE_RANGE',
      message: `toneMappingExposure (${String(rawCfg.toneMappingExposure)}) clamped to 0.5..2.0.`,
    });
  }

  // Opt-in Phase 2: mood preset
  if (rawCfg.mood !== undefined) {
    const moodKey =
      typeof rawCfg.mood === 'string'
        ? rawCfg.mood.trim().toLowerCase().replace(/[\s-]+/g, '_')
        : '';
    if (!VALID_MOOD_SET.has(moodKey)) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.mood`,
        code: 'WEBGL3D_UNKNOWN_MOOD',
        message: `Unknown mood "${String(rawCfg.mood)}" at ${cfgPath}.mood (valid: ${WEBGL3D_MOOD_IDS.join(', ')}).`,
      });
    } else if (statsAcc && !statsAcc.activeMood) {
      statsAcc.activeMood = moodKey;
    }
  }

  // Opt-in Phase 3: Auto-LOD quality scaler
  let resolvedQualityMode: string | null = null;
  if (rawCfg.quality !== undefined) {
    const qKey =
      typeof rawCfg.quality === 'string'
        ? rawCfg.quality.trim().toLowerCase()
        : isPlainObject(rawCfg.quality) && typeof rawCfg.quality.mode === 'string'
          ? rawCfg.quality.mode.trim().toLowerCase()
          : '';
    if (!VALID_QUALITY_SET.has(qKey)) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.quality`,
        code: 'WEBGL3D_UNKNOWN_QUALITY',
        message: `Unknown quality "${String(rawCfg.quality)}" at ${cfgPath}.quality (valid: ${WEBGL3D_QUALITY_MODES.join(', ')}).`,
      });
    } else {
      resolvedQualityMode = qKey;
      if (statsAcc && !statsAcc.qualityMode) {
        statsAcc.qualityMode = qKey;
      }
    }
  }
  const instCap = resolveWebgl3dInstanceCap({
    isDraft: resolvedQualityMode === 'draft',
    qualityMode: resolvedQualityMode,
  });

  // Opt-in Phase 3: Selective Bloom
  if (rawCfg.bloom !== undefined && rawCfg.bloom !== false) {
    if (rawCfg.bloom === true) {
      if (statsAcc) statsAcc.bloomEnabled = true;
    } else if (isPlainObject(rawCfg.bloom)) {
      validateHex6Field(rawCfg.bloom.color, `${cfgPath}.bloom.color`, out);
      if (
        rawCfg.bloom.opacity !== undefined &&
        (!isFiniteNum(rawCfg.bloom.opacity) || rawCfg.bloom.opacity < 0.05 || rawCfg.bloom.opacity > 0.95)
      ) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.bloom.opacity`,
          code: 'WEBGL3D_OPACITY_RANGE',
          message: `bloom.opacity (${String(rawCfg.bloom.opacity)}) clamped to 0.05..0.95.`,
        });
      }
      if (
        rawCfg.bloom.threshold !== undefined &&
        (!isFiniteNum(rawCfg.bloom.threshold) || rawCfg.bloom.threshold < 0 || rawCfg.bloom.threshold > 2.5)
      ) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.bloom.threshold`,
          code: 'WEBGL3D_RANGE_CLAMP',
          message: `bloom.threshold (${String(rawCfg.bloom.threshold)}) clamped to 0..2.5.`,
        });
      }
      if (rawCfg.bloom.enabled !== false && statsAcc) {
        statsAcc.bloomEnabled = true;
      }
    }
  }

  // Opt-in Batch 2: Unified HDR Post-FX (`postProcess.{bloom,dof,colorGrade}` & `camera.dof`)
  const validateDofBlock = (rawDof: unknown, dofPath: string) => {
    if (rawDof === undefined || typeof rawDof === 'boolean') return;
    if (!isPlainObject(rawDof)) {
      out.push({
        severity: 'warning',
        path: dofPath,
        code: 'WEBGL3D_INVALID_TYPE',
        message: `${dofPath} should be a boolean or object.`,
      });
      return;
    }
    if (
      rawDof.focusDistance !== undefined &&
      (!isFiniteNum(rawDof.focusDistance) || rawDof.focusDistance < 0.2 || rawDof.focusDistance > 250)
    ) {
      out.push({
        severity: 'warning',
        path: `${dofPath}.focusDistance`,
        code: 'WEBGL3D_RANGE_CLAMP',
        message: `dof.focusDistance (${String(rawDof.focusDistance)}) clamped to 0.2..250.`,
      });
    }
    if (
      rawDof.aperture !== undefined &&
      (!isFiniteNum(rawDof.aperture) || rawDof.aperture < 0 || rawDof.aperture > 2.0)
    ) {
      out.push({
        severity: 'warning',
        path: `${dofPath}.aperture`,
        code: 'WEBGL3D_RANGE_CLAMP',
        message: `dof.aperture (${String(rawDof.aperture)}) clamped to 0..2.0.`,
      });
    }
    if (
      rawDof.maxBlur !== undefined &&
      (!isFiniteNum(rawDof.maxBlur) || rawDof.maxBlur < 0 || rawDof.maxBlur > 0.05)
    ) {
      out.push({
        severity: 'warning',
        path: `${dofPath}.maxBlur`,
        code: 'WEBGL3D_RANGE_CLAMP',
        message: `dof.maxBlur (${String(rawDof.maxBlur)}) clamped to 0..0.05.`,
      });
    }
  };

  if (isPlainObject(rawCfg.camera) && rawCfg.camera.dof !== undefined) {
    validateDofBlock(rawCfg.camera.dof, `${cfgPath}.camera.dof`);
  }

  if (rawCfg.postProcess !== undefined && rawCfg.postProcess !== false) {
    if (!isPlainObject(rawCfg.postProcess) && rawCfg.postProcess !== true) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.postProcess`,
        code: 'WEBGL3D_INVALID_TYPE',
        message: `${cfgPath}.postProcess should be a boolean or object.`,
      });
    } else if (isPlainObject(rawCfg.postProcess) && rawCfg.postProcess.enabled !== false) {
      const pp = rawCfg.postProcess;
      if (pp.bloom !== undefined && pp.bloom !== false) {
        if (pp.bloom === true) {
          if (statsAcc) statsAcc.bloomEnabled = true;
        } else if (isPlainObject(pp.bloom)) {
          validateHex6Field(pp.bloom.color, `${cfgPath}.postProcess.bloom.color`, out);
          if (
            pp.bloom.threshold !== undefined &&
            (!isFiniteNum(pp.bloom.threshold) || pp.bloom.threshold < 0 || pp.bloom.threshold > 2.5)
          ) {
            out.push({
              severity: 'warning',
              path: `${cfgPath}.postProcess.bloom.threshold`,
              code: 'WEBGL3D_RANGE_CLAMP',
              message: `postProcess.bloom.threshold (${String(pp.bloom.threshold)}) clamped to 0..2.5.`,
            });
          }
          if (
            pp.bloom.opacity !== undefined &&
            (!isFiniteNum(pp.bloom.opacity) || pp.bloom.opacity < 0.05 || pp.bloom.opacity > 0.95)
          ) {
            out.push({
              severity: 'warning',
              path: `${cfgPath}.postProcess.bloom.opacity`,
              code: 'WEBGL3D_OPACITY_RANGE',
              message: `postProcess.bloom.opacity (${String(pp.bloom.opacity)}) clamped to 0.05..0.95.`,
            });
          }
          if (pp.bloom.enabled !== false && statsAcc) {
            statsAcc.bloomEnabled = true;
          }
        }
      }
      if (pp.dof !== undefined) {
        validateDofBlock(pp.dof, `${cfgPath}.postProcess.dof`);
      }
      if (isPlainObject(pp.colorGrade)) {
        const cg = pp.colorGrade;
        validateHex6Field(cg.shadowTint, `${cfgPath}.postProcess.colorGrade.shadowTint`, out);
        validateHex6Field(cg.highlightTint, `${cfgPath}.postProcess.colorGrade.highlightTint`, out);
        const checkRange = (val: unknown, key: string, min: number, max: number) => {
          if (val !== undefined && (!isFiniteNum(val) || val < min || val > max)) {
            out.push({
              severity: 'warning',
              path: `${cfgPath}.postProcess.colorGrade.${key}`,
              code: 'WEBGL3D_RANGE_CLAMP',
              message: `postProcess.colorGrade.${key} (${String(val)}) clamped to ${min}..${max}.`,
            });
          }
        };
        checkRange(cg.contrast, 'contrast', 0.4, 2.0);
        checkRange(cg.saturation, 'saturation', 0.0, 2.2);
        checkRange(cg.temperature, 'temperature', -1.0, 1.0);
        checkRange(cg.tint, 'tint', -1.0, 1.0);
        checkRange(cg.vignette, 'vignette', 0.0, 1.0);
      }
      if (pp.filmGrain !== undefined && (!isFiniteNum(pp.filmGrain) || pp.filmGrain < 0 || pp.filmGrain > 0.35)) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.postProcess.filmGrain`,
          code: 'WEBGL3D_RANGE_CLAMP',
          message: `postProcess.filmGrain (${String(pp.filmGrain)}) clamped to 0..0.35.`,
        });
      }
      if (
        pp.chromaticAberration !== undefined &&
        (!isFiniteNum(pp.chromaticAberration) || pp.chromaticAberration < 0 || pp.chromaticAberration > 0.05)
      ) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.postProcess.chromaticAberration`,
          code: 'WEBGL3D_RANGE_CLAMP',
          message: `postProcess.chromaticAberration (${String(pp.chromaticAberration)}) clamped to 0..0.05.`,
        });
      }
    }
  }

  // Opt-in Phase 3: True 3D cameraShake
  const validateShakeSpec = (rawShake: unknown, shakePath: string) => {
    if (rawShake === undefined || typeof rawShake === 'boolean') return;
    if (typeof rawShake === 'string') {
      const key = rawShake.trim().toLowerCase();
      if (!VALID_SHAKE_PRESET_SET.has(key)) {
        out.push({
          severity: 'warning',
          path: shakePath,
          code: 'WEBGL3D_UNKNOWN_SHAKE_PRESET',
          message: `Unknown cameraShake preset "${rawShake}" (valid: ${WEBGL3D_SHAKE_PRESETS.join(', ')}).`,
        });
      }
    } else if (isPlainObject(rawShake) && rawShake.preset !== undefined) {
      const key = typeof rawShake.preset === 'string' ? rawShake.preset.trim().toLowerCase() : '';
      if (!VALID_SHAKE_PRESET_SET.has(key)) {
        out.push({
          severity: 'warning',
          path: `${shakePath}.preset`,
          code: 'WEBGL3D_UNKNOWN_SHAKE_PRESET',
          message: `Unknown cameraShake.preset "${String(rawShake.preset)}" (valid: ${WEBGL3D_SHAKE_PRESETS.join(', ')}).`,
        });
      }
    }
  };
  validateShakeSpec(rawCfg.cameraShake, `${cfgPath}.cameraShake`);

  // Opt-in Phase 3: Hybrid 2D+3D Sandwich layerOrder / depthMode
  if (rawCfg.layerOrder !== undefined) {
    const lo = typeof rawCfg.layerOrder === 'string' ? rawCfg.layerOrder.trim().toLowerCase() : '';
    if (!VALID_LAYER_ORDER_SET.has(lo)) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.layerOrder`,
        code: 'WEBGL3D_UNKNOWN_LAYER_ORDER',
        message: `Unknown layerOrder "${String(rawCfg.layerOrder)}" (valid: ${WEBGL3D_LAYER_ORDERS.join(', ')}).`,
      });
    } else if (statsAcc && lo !== 'default') {
      statsAcc.layerOrder = lo;
    }
  }
  if (rawCfg.depthMode !== undefined) {
    const dm = typeof rawCfg.depthMode === 'string' ? rawCfg.depthMode.trim().toLowerCase() : '';
    if (!VALID_DEPTH_MODE_SET.has(dm)) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.depthMode`,
        code: 'WEBGL3D_UNKNOWN_DEPTH_MODE',
        message: `Unknown depthMode "${String(rawCfg.depthMode)}" (valid: ${WEBGL3D_DEPTH_MODES.join(', ')}).`,
      });
    } else if (statsAcc && dm !== 'default') {
      statsAcc.depthMode = dm;
    }
  }

  // Opt-in Phase 4: Lightweight 3D Particle System
  const rawParticles = rawCfg.particles !== undefined ? rawCfg.particles : rawCfg.particles3d;
  const particleField = rawCfg.particles !== undefined ? 'particles' : 'particles3d';
  if (rawParticles !== undefined && rawParticles !== false) {
    const pList = Array.isArray(rawParticles) ? rawParticles : [rawParticles];
    if (pList.length > tierCaps.maxParticleSystems) {
      if (statsAcc) statsAcc.hasCapOverflow = true;
      out.push({
        severity: 'warning',
        path: `${cfgPath}.${particleField}`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `${particleField} count (${pList.length}) exceeds cap of ${tierCaps.maxParticleSystems}; extras are skipped.`,
      });
    }
    let activeP = 0;
    for (let pi = 0; pi < Math.min(pList.length, tierCaps.maxParticleSystems); pi++) {
      const pItem = pList[pi];
      const pPath = Array.isArray(rawParticles) ? `${cfgPath}.${particleField}[${pi}]` : `${cfgPath}.${particleField}`;
      if (pItem === false) continue;
      if (typeof pItem === 'string') {
        activeP += 1;
        if (!VALID_PARTICLE_PRESET_SET.has(pItem.trim().toLowerCase())) {
          out.push({
            severity: 'warning',
            path: pPath,
            code: 'WEBGL3D_UNKNOWN_PARTICLE_PRESET',
            message: `Unknown particle preset "${pItem}" (valid: ${WEBGL3D_PARTICLE_PRESETS.join(', ')}).`,
          });
        }
      } else if (isPlainObject(pItem) && pItem.enabled !== false) {
        activeP += 1;
        if (pItem.preset !== undefined) {
          const pk = typeof pItem.preset === 'string' ? pItem.preset.trim().toLowerCase() : '';
          if (!VALID_PARTICLE_PRESET_SET.has(pk)) {
            out.push({
              severity: 'warning',
              path: `${pPath}.preset`,
              code: 'WEBGL3D_UNKNOWN_PARTICLE_PRESET',
              message: `Unknown particle preset "${String(pItem.preset)}" (valid: ${WEBGL3D_PARTICLE_PRESETS.join(', ')}).`,
            });
          }
        }
        validateHex6Field(pItem.color, `${pPath}.color`, out);
        validateHex6Field(pItem.secondaryColor, `${pPath}.secondaryColor`, out);
        validateVec3Field(pItem.origin, `${pPath}.origin`, out);
        if (pItem.opacity !== undefined && (!isFiniteNum(pItem.opacity) || pItem.opacity < 0.05 || pItem.opacity > 1)) {
          out.push({
            severity: 'warning',
            path: `${pPath}.opacity`,
            code: 'WEBGL3D_OPACITY_RANGE',
            message: `particle opacity (${String(pItem.opacity)}) clamped to 0.05..1.`,
          });
        }
        if (isFiniteNum(pItem.count) && pItem.count > tierCaps.maxParticlesPerSystem) {
          out.push({
            severity: 'warning',
            path: `${pPath}.count`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `particle count (${pItem.count}) clamped to ${tierCaps.maxParticlesPerSystem} for ${tierCaps.effectiveQuality} mode.`,
          });
        }
        if (pItem.softPuff !== undefined && typeof pItem.softPuff !== 'boolean') {
          out.push({
            severity: 'warning',
            path: `${pPath}.softPuff`,
            code: 'WEBGL3D_INVALID_PARTICLE_OPTION',
            message: `particle softPuff at ${pPath}.softPuff must be a boolean.`,
          });
        }
        if (pItem.floorY !== undefined && (!isFiniteNum(pItem.floorY) || pItem.floorY < -100 || pItem.floorY > 100)) {
          out.push({
            severity: 'warning',
            path: `${pPath}.floorY`,
            code: 'WEBGL3D_RANGE_CLAMP',
            message: `particle floorY (${String(pItem.floorY)}) clamped to -100..100.`,
          });
        }
        if (pItem.bounce !== undefined && (!isFiniteNum(pItem.bounce) || pItem.bounce < 0 || pItem.bounce > 0.95)) {
          out.push({
            severity: 'warning',
            path: `${pPath}.bounce`,
            code: 'WEBGL3D_RANGE_CLAMP',
            message: `particle bounce (${String(pItem.bounce)}) clamped to 0..0.95.`,
          });
        }
        if (pItem.blendMode !== undefined) {
          const bm = typeof pItem.blendMode === 'string' ? pItem.blendMode.trim().toLowerCase() : '';
          if (!VALID_PARTICLE_BLEND_SET.has(bm)) {
            out.push({
              severity: 'warning',
              path: `${pPath}.blendMode`,
              code: 'WEBGL3D_UNKNOWN_PARTICLE_BLEND',
              message: `Unknown particle blendMode "${String(pItem.blendMode)}" (expected "normal" or "additive").`,
            });
          }
        }
        if (pItem.scaleOverLife !== undefined) {
          const arr = pItem.scaleOverLife;
          if (
            !Array.isArray(arr) ||
            arr.length < 2 ||
            !isFiniteNum(arr[0]) ||
            !isFiniteNum(arr[1]) ||
            arr[0] < 0.05 ||
            arr[0] > 6 ||
            arr[1] < 0.05 ||
            arr[1] > 6
          ) {
            out.push({
              severity: 'warning',
              path: `${pPath}.scaleOverLife`,
              code: 'WEBGL3D_PARTICLE_CURVE_RANGE',
              message: `scaleOverLife at ${pPath}.scaleOverLife must be [startScale, endScale] within 0.05..6.`,
            });
          }
        }
        if (pItem.alphaOverLife !== undefined) {
          const arr = pItem.alphaOverLife;
          if (
            !Array.isArray(arr) ||
            arr.length < 2 ||
            !arr.slice(0, 3).every((v) => isFiniteNum(v) && v >= 0 && v <= 1)
          ) {
            out.push({
              severity: 'warning',
              path: `${pPath}.alphaOverLife`,
              code: 'WEBGL3D_PARTICLE_CURVE_RANGE',
              message: `alphaOverLife at ${pPath}.alphaOverLife must be [startAlpha, peakAlpha, endAlpha] within 0..1.`,
            });
          }
        }
      } else if (pItem === true) {
        activeP += 1;
      }
    }
    if (statsAcc) {
      statsAcc.particleSystemCount = Math.max(statsAcc.particleSystemCount ?? 0, activeP);
    }
  }

  // Opt-in Phase 4: Scene-level modular 3D expressionTrack
  const validateExpressionTrack = (exprRaw: unknown, exprPath: string) => {
    if (exprRaw === undefined || exprRaw === false) return false;
    const isArr = Array.isArray(exprRaw);
    const keys = isArr ? exprRaw : isPlainObject(exprRaw) && Array.isArray(exprRaw.keys) ? exprRaw.keys : [];
    if (isPlainObject(exprRaw) && exprRaw.enabled === false) return false;
    if (isPlainObject(exprRaw) && exprRaw.defaultExpression !== undefined) {
      const ek = typeof exprRaw.defaultExpression === 'string' ? exprRaw.defaultExpression.trim().toLowerCase() : '';
      if (!VALID_EXPRESSION_PRESET_SET.has(ek)) {
        out.push({
          severity: 'warning',
          path: `${exprPath}.defaultExpression`,
          code: 'WEBGL3D_UNKNOWN_EXPRESSION',
          message: `Unknown expression "${String(exprRaw.defaultExpression)}" (valid: ${WEBGL3D_EXPRESSION_PRESETS.join(', ')}).`,
        });
      }
    }
    if (isPlainObject(exprRaw) && exprRaw.role !== undefined) {
      const rk = typeof exprRaw.role === 'string' ? exprRaw.role.trim() : '';
      if (!VALID_EXPRESSION_ROLE_SET.has(rk)) {
        out.push({
          severity: 'warning',
          path: `${exprPath}.role`,
          code: 'WEBGL3D_UNKNOWN_EXPRESSION_ROLE',
          message: `Unknown expressionTrack role "${String(exprRaw.role)}" (valid: ${WEBGL3D_EXPRESSION_ROLES.join(', ')}).`,
        });
      }
    }
    for (let ki = 0; ki < Math.min(keys.length, 32); ki++) {
      const k = keys[ki];
      if (!isPlainObject(k) || k.expression === undefined) continue;
      const ek = typeof k.expression === 'string' ? k.expression.trim().toLowerCase() : '';
      if (!VALID_EXPRESSION_PRESET_SET.has(ek)) {
        out.push({
          severity: 'warning',
          path: `${exprPath}${isArr ? '' : '.keys'}[${ki}].expression`,
          code: 'WEBGL3D_UNKNOWN_EXPRESSION',
          message: `Unknown expression "${String(k.expression)}" (valid: ${WEBGL3D_EXPRESSION_PRESETS.join(', ')}).`,
        });
      }
    }
    return true;
  };
  if (validateExpressionTrack(rawCfg.expressionTrack, `${cfgPath}.expressionTrack`) && statsAcc) {
    statsAcc.hasExpressionTrack = true;
  }

  // Opt-in Phase 2: smart cameraPreset rig & targetMeshId
  let cameraTargetMeshIdToCheck: string | null = null;
  let cameraTargetMeshIdPath = '';
  let cameraLookAtMeshIdToCheck: string | null = null;
  if (rawCfg.cameraPreset !== undefined) {
    if (typeof rawCfg.cameraPreset === 'string') {
      const key = rawCfg.cameraPreset.trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (!VALID_CAMERA_PRESET_SET.has(key)) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.cameraPreset`,
          code: 'WEBGL3D_UNKNOWN_CAMERA_PRESET',
          message: `Unknown cameraPreset "${rawCfg.cameraPreset}" (valid: ${WEBGL3D_CAMERA_PRESET_IDS.join(', ')}).`,
        });
      }
    } else if (isPlainObject(rawCfg.cameraPreset)) {
      if (rawCfg.cameraPreset.preset !== undefined) {
        const key =
          typeof rawCfg.cameraPreset.preset === 'string'
            ? rawCfg.cameraPreset.preset.trim().toLowerCase().replace(/[\s-]+/g, '_')
            : '';
        if (!VALID_CAMERA_PRESET_SET.has(key)) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.cameraPreset.preset`,
            code: 'WEBGL3D_UNKNOWN_CAMERA_PRESET',
            message: `Unknown cameraPreset.preset "${String(rawCfg.cameraPreset.preset)}".`,
          });
        }
      }
      validateVec3Field(rawCfg.cameraPreset.targetOffset, `${cfgPath}.cameraPreset.targetOffset`, out);
      if (typeof rawCfg.cameraPreset.targetMeshId === 'string' && rawCfg.cameraPreset.targetMeshId.trim()) {
        cameraTargetMeshIdToCheck = rawCfg.cameraPreset.targetMeshId.trim();
        cameraTargetMeshIdPath = `${cfgPath}.cameraPreset.targetMeshId`;
      }
    }
  }

  if (isPlainObject(rawCfg.camera)) {
    validateVec3Field(rawCfg.camera.position, `${cfgPath}.camera.position`, out);
    validateVec3Field(rawCfg.camera.target, `${cfgPath}.camera.target`, out);
    if (rawCfg.camera.preset !== undefined) {
      const key =
        typeof rawCfg.camera.preset === 'string'
          ? rawCfg.camera.preset.trim().toLowerCase().replace(/[\s-]+/g, '_')
          : '';
      if (!VALID_CAMERA_PRESET_SET.has(key)) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.camera.preset`,
          code: 'WEBGL3D_UNKNOWN_CAMERA_PRESET',
          message: `Unknown camera.preset "${String(rawCfg.camera.preset)}".`,
        });
      }
    }
    if (!cameraTargetMeshIdToCheck && typeof rawCfg.camera.targetMeshId === 'string' && rawCfg.camera.targetMeshId.trim()) {
      cameraTargetMeshIdToCheck = rawCfg.camera.targetMeshId.trim();
      cameraTargetMeshIdPath = `${cfgPath}.camera.targetMeshId`;
    }
    if (typeof rawCfg.camera.lookAtMeshId === 'string' && rawCfg.camera.lookAtMeshId.trim()) {
      cameraLookAtMeshIdToCheck = rawCfg.camera.lookAtMeshId.trim();
    }
    if (rawCfg.camera.shake !== undefined) {
      validateShakeSpec(rawCfg.camera.shake, `${cfgPath}.camera.shake`);
    }
    if (rawCfg.camera.impulse !== undefined && rawCfg.camera.impulse !== false) {
      const impList = Array.isArray(rawCfg.camera.impulse)
        ? rawCfg.camera.impulse
        : [rawCfg.camera.impulse];
      if (impList.length > WEBGL3D_MAX_CAMERA_IMPULSES) {
        if (statsAcc) statsAcc.hasCapOverflow = true;
        out.push({
          severity: 'warning',
          path: `${cfgPath}.camera.impulse`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `camera.impulse count (${impList.length}) exceeds cap of ${WEBGL3D_MAX_CAMERA_IMPULSES}; extras are skipped.`,
        });
      }
      for (let ii = 0; ii < Math.min(impList.length, WEBGL3D_MAX_CAMERA_IMPULSES); ii++) {
        const imp = impList[ii];
        const impPath = Array.isArray(rawCfg.camera.impulse)
          ? `${cfgPath}.camera.impulse[${ii}]`
          : `${cfgPath}.camera.impulse`;
        if (!isPlainObject(imp)) {
          out.push({
            severity: 'warning',
            path: impPath,
            code: 'WEBGL3D_INVALID_TYPE',
            message: `${impPath} must be an object.`,
          });
          continue;
        }
        const checkImpRange = (val: unknown, key: string, min: number, max: number) => {
          if (val !== undefined && (!isFiniteNum(val) || val < min || val > max)) {
            out.push({
              severity: 'warning',
              path: `${impPath}.${key}`,
              code: 'WEBGL3D_RANGE_CLAMP',
              message: `camera.impulse.${key} (${String(val)}) clamped to ${min}..${max}.`,
            });
          }
        };
        checkImpRange(imp.ampPos, 'ampPos', 0, 2.0);
        checkImpRange(imp.ampRotDeg, 'ampRotDeg', 0, 15);
        checkImpRange(imp.freq, 'freq', 0.5, 30);
        checkImpRange(imp.damping, 'damping', 0.2, 20);
        checkImpRange(imp.atT, 'atT', 0, 1);
        if (imp.atSec !== undefined && (!isFiniteNum(imp.atSec) || imp.atSec < 0)) {
          out.push({
            severity: 'warning',
            path: `${impPath}.atSec`,
            code: 'WEBGL3D_RANGE_CLAMP',
            message: `camera.impulse.atSec (${String(imp.atSec)}) must be >= 0.`,
          });
        }
      }
    }
    if (
      rawCfg.camera.fov !== undefined &&
      (!isFiniteNum(rawCfg.camera.fov) || rawCfg.camera.fov < 18 || rawCfg.camera.fov > 95)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.camera.fov`,
        code: 'WEBGL3D_FOV_RANGE',
        message: `camera.fov (${String(rawCfg.camera.fov)}) clamped to 18..95.`,
      });
    }
    if (
      rawCfg.camera.far !== undefined &&
      (!isFiniteNum(rawCfg.camera.far) ||
        rawCfg.camera.far < WEBGL3D_CAMERA_FAR_MIN ||
        rawCfg.camera.far > WEBGL3D_CAMERA_FAR_MAX)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.camera.far`,
        code: 'WEBGL3D_CAMERA_FAR_RANGE',
        message: `camera.far (${String(rawCfg.camera.far)}) clamped to ${WEBGL3D_CAMERA_FAR_MIN}..${WEBGL3D_CAMERA_FAR_MAX}.`,
      });
    }
    if (isPlainObject(rawCfg.camera.drift)) {
      if (
        rawCfg.camera.drift.amp !== undefined &&
        (!isFiniteNum(rawCfg.camera.drift.amp) || rawCfg.camera.drift.amp < 0 || rawCfg.camera.drift.amp > 1.5)
      ) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.camera.drift.amp`,
          code: 'WEBGL3D_CAMERA_DRIFT_RANGE',
          message: `camera.drift.amp (${String(rawCfg.camera.drift.amp)}) clamped to 0..1.5.`,
        });
      }
      if (
        rawCfg.camera.drift.freq !== undefined &&
        (!isFiniteNum(rawCfg.camera.drift.freq) || rawCfg.camera.drift.freq < 0.05 || rawCfg.camera.drift.freq > 6)
      ) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.camera.drift.freq`,
          code: 'WEBGL3D_CAMERA_DRIFT_RANGE',
          message: `camera.drift.freq (${String(rawCfg.camera.drift.freq)}) clamped to 0.05..6.`,
        });
      }
    }
  }

  let fogEnabled = false;
  let fogDensity = 0.045;
  let fogMax = 1.0;
  if (rawCfg.volumetricFog === true) {
    fogEnabled = true;
  } else if (isPlainObject(rawCfg.volumetricFog)) {
    fogEnabled = rawCfg.volumetricFog.enabled !== false;
    validateHex6Field(rawCfg.volumetricFog.color, `${cfgPath}.volumetricFog.color`, out);
    if (isFiniteNum(rawCfg.volumetricFog.density)) fogDensity = rawCfg.volumetricFog.density;
    if (isFiniteNum(rawCfg.volumetricFog.maxFog)) {
      fogMax = rawCfg.volumetricFog.maxFog;
      if (rawCfg.volumetricFog.maxFog < 0.02 || rawCfg.volumetricFog.maxFog > 1) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.volumetricFog.maxFog`,
          code: 'WEBGL3D_FOG_MAX_RANGE',
          message: `volumetricFog.maxFog (${rawCfg.volumetricFog.maxFog}) clamped to 0.02..1.`,
        });
      }
    }
    if (
      rawCfg.volumetricFog.near !== undefined &&
      (!isFiniteNum(rawCfg.volumetricFog.near) || rawCfg.volumetricFog.near < 0 || rawCfg.volumetricFog.near > 80)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.volumetricFog.near`,
        code: 'WEBGL3D_FOG_NEAR_RANGE',
        message: `volumetricFog.near (${String(rawCfg.volumetricFog.near)}) clamped to 0..80.`,
      });
    }
    if (
      rawCfg.volumetricFog.heightFalloff !== undefined &&
      (!isFiniteNum(rawCfg.volumetricFog.heightFalloff) ||
        rawCfg.volumetricFog.heightFalloff < 0 ||
        rawCfg.volumetricFog.heightFalloff > 2)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.volumetricFog.heightFalloff`,
        code: 'WEBGL3D_RANGE_CLAMP',
        message: `volumetricFog.heightFalloff (${String(rawCfg.volumetricFog.heightFalloff)}) clamped to 0..2.`,
      });
    }
    if (
      rawCfg.volumetricFog.baseY !== undefined &&
      (!isFiniteNum(rawCfg.volumetricFog.baseY) ||
        rawCfg.volumetricFog.baseY < -100 ||
        rawCfg.volumetricFog.baseY > 100)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.volumetricFog.baseY`,
        code: 'WEBGL3D_RANGE_CLAMP',
        message: `volumetricFog.baseY (${String(rawCfg.volumetricFog.baseY)}) clamped to -100..100.`,
      });
    }
  }

  if (isPlainObject(rawCfg.hdriSky)) {
    if (rawCfg.hdriSky.generateEnvMap !== undefined && typeof rawCfg.hdriSky.generateEnvMap !== 'boolean') {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.hdriSky.generateEnvMap`,
        code: 'WEBGL3D_RANGE_CLAMP',
        message: `hdriSky.generateEnvMap must be a boolean.`,
      });
    }
    validateHex6Field(rawCfg.hdriSky.topColor, `${cfgPath}.hdriSky.topColor`, out);
    validateHex6Field(rawCfg.hdriSky.horizonColor, `${cfgPath}.hdriSky.horizonColor`, out);
    validateHex6Field(rawCfg.hdriSky.bottomColor, `${cfgPath}.hdriSky.bottomColor`, out);
    if (
      rawCfg.hdriSky.envIntensity !== undefined &&
      (!isFiniteNum(rawCfg.hdriSky.envIntensity) ||
        rawCfg.hdriSky.envIntensity < 0 ||
        rawCfg.hdriSky.envIntensity > 1.5)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.hdriSky.envIntensity`,
        code: 'WEBGL3D_SKY_ENV_INTENSITY_RANGE',
        message: `hdriSky.envIntensity (${String(rawCfg.hdriSky.envIntensity)}) clamped to 0..1.5.`,
      });
    }
    if (rawCfg.hdriSky.sunDir !== undefined) {
      validateVec3Field(rawCfg.hdriSky.sunDir, `${cfgPath}.hdriSky.sunDir`, out);
    }
    validateHex6Field(rawCfg.hdriSky.sunColor, `${cfgPath}.hdriSky.sunColor`, out);
    if (
      rawCfg.hdriSky.sunSize !== undefined &&
      (!isFiniteNum(rawCfg.hdriSky.sunSize) ||
        rawCfg.hdriSky.sunSize < 0 ||
        rawCfg.hdriSky.sunSize > 0.35)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.hdriSky.sunSize`,
        code: 'WEBGL3D_SKY_DOME_RANGE',
        message: `hdriSky.sunSize (${String(rawCfg.hdriSky.sunSize)}) clamped to 0..0.35.`,
      });
    }
    if (
      rawCfg.hdriSky.sunHalo !== undefined &&
      (!isFiniteNum(rawCfg.hdriSky.sunHalo) ||
        rawCfg.hdriSky.sunHalo < 0 ||
        rawCfg.hdriSky.sunHalo > 1)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.hdriSky.sunHalo`,
        code: 'WEBGL3D_SKY_DOME_RANGE',
        message: `hdriSky.sunHalo (${String(rawCfg.hdriSky.sunHalo)}) clamped to 0..1.`,
      });
    }
    if (
      rawCfg.hdriSky.starDensity !== undefined &&
      (!isFiniteNum(rawCfg.hdriSky.starDensity) ||
        rawCfg.hdriSky.starDensity < 0 ||
        rawCfg.hdriSky.starDensity > 1)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.hdriSky.starDensity`,
        code: 'WEBGL3D_SKY_DOME_RANGE',
        message: `hdriSky.starDensity (${String(rawCfg.hdriSky.starDensity)}) clamped to 0..1.`,
      });
    }
    if (rawCfg.hdriSky.clouds !== undefined && typeof rawCfg.hdriSky.clouds !== 'boolean') {
      if (!isPlainObject(rawCfg.hdriSky.clouds)) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.hdriSky.clouds`,
          code: 'WEBGL3D_INVALID_SKY_CLOUDS',
          message: `hdriSky.clouds must be a boolean or object.`,
        });
      } else {
        const cl = rawCfg.hdriSky.clouds;
        validateHex6Field(cl.color, `${cfgPath}.hdriSky.clouds.color`, out);
        if (cl.coverage !== undefined && (!isFiniteNum(cl.coverage) || cl.coverage < 0 || cl.coverage > 1)) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.hdriSky.clouds.coverage`,
            code: 'WEBGL3D_SKY_DOME_RANGE',
            message: `hdriSky.clouds.coverage (${String(cl.coverage)}) clamped to 0..1.`,
          });
        }
        if (cl.speed !== undefined && (!isFiniteNum(cl.speed) || cl.speed < -1 || cl.speed > 1)) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.hdriSky.clouds.speed`,
            code: 'WEBGL3D_SKY_DOME_RANGE',
            message: `hdriSky.clouds.speed (${String(cl.speed)}) clamped to -1..1.`,
          });
        }
        if (cl.scale !== undefined && (!isFiniteNum(cl.scale) || cl.scale < 0.3 || cl.scale > 12)) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.hdriSky.clouds.scale`,
            code: 'WEBGL3D_SKY_DOME_RANGE',
            message: `hdriSky.clouds.scale (${String(cl.scale)}) clamped to 0.3..12.`,
          });
        }
        if (cl.opacity !== undefined && (!isFiniteNum(cl.opacity) || cl.opacity < 0 || cl.opacity > 1)) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.hdriSky.clouds.opacity`,
            code: 'WEBGL3D_OPACITY_RANGE',
            message: `hdriSky.clouds.opacity (${String(cl.opacity)}) clamped to 0..1.`,
          });
        }
      }
    }
  } else if (typeof rawCfg.hdriSky === 'string' && rawCfg.hdriSky.trim().length > 0) {
    validateHex6Field(rawCfg.hdriSky, `${cfgPath}.hdriSky`, out);
  }

  if (isPlainObject(rawCfg.planarReflection)) {
    validateHex6Field(rawCfg.planarReflection.tintColor, `${cfgPath}.planarReflection.tintColor`, out);
  }

  // Opt-in Phase 2: environment / ibl
  const rawEnvCfg = rawCfg.environment !== undefined ? rawCfg.environment : rawCfg.ibl;
  if (isPlainObject(rawEnvCfg)) {
    if (rawEnvCfg.preset !== undefined && rawEnvCfg.preset !== 'room' && rawEnvCfg.preset !== 'sky') {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.${rawCfg.environment !== undefined ? 'environment' : 'ibl'}.preset`,
        code: 'WEBGL3D_UNKNOWN_ENV_PRESET',
        message: `Unknown environment preset "${String(rawEnvCfg.preset)}" (expected "room" or "sky").`,
      });
    }
  }

  // Opt-in Phase 2: contactShadow
  let contactShadowFollowId: string | null = null;
  if (isPlainObject(rawCfg.contactShadow)) {
    validateHex6Field(rawCfg.contactShadow.color, `${cfgPath}.contactShadow.color`, out);
    if (
      rawCfg.contactShadow.opacity !== undefined &&
      (!isFiniteNum(rawCfg.contactShadow.opacity) ||
        rawCfg.contactShadow.opacity < 0 ||
        rawCfg.contactShadow.opacity > 0.95)
    ) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.contactShadow.opacity`,
        code: 'WEBGL3D_OPACITY_RANGE',
        message: `contactShadow.opacity (${String(rawCfg.contactShadow.opacity)}) clamped to 0..0.95.`,
      });
    }
    if (typeof rawCfg.contactShadow.followMeshId === 'string' && rawCfg.contactShadow.followMeshId.trim()) {
      contactShadowFollowId = rawCfg.contactShadow.followMeshId.trim();
    }
  }

  // Opt-in Phase 2: additive godRays
  let godRayCount = 0;
  if (rawCfg.godRays === true) {
    godRayCount = 3;
  } else if (isPlainObject(rawCfg.godRays) && rawCfg.godRays.enabled !== false) {
    validateHex6Field(rawCfg.godRays.color, `${cfgPath}.godRays.color`, out);
    validateVec3Field(rawCfg.godRays.position, `${cfgPath}.godRays.position`, out);
    godRayCount = isFiniteNum(rawCfg.godRays.count) ? Math.max(1, Math.round(rawCfg.godRays.count)) : 3;
    if (godRayCount > WEBGL3D_MAX_GOD_RAYS) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.godRays.count`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `godRays.count (${godRayCount}) exceeds mobile cap of ${WEBGL3D_MAX_GOD_RAYS}; clamped.`,
      });
    }
  }
  if (statsAcc) {
    statsAcc.maxGodRays = Math.max(statsAcc.maxGodRays ?? 0, godRayCount);
    if (godRayCount > WEBGL3D_MAX_GOD_RAYS) statsAcc.hasCapOverflow = true;
  }

  // Phase 6: Scene-level clipPlane / clipPlanes validation
  const validateClipPlaneList = (
    rawSingle: unknown,
    rawList: unknown,
    basePath: string,
    maxPerScope: number,
  ): number => {
    const items: Array<{ item: unknown; path: string }> = [];
    if (Array.isArray(rawList)) {
      for (let ci = 0; ci < rawList.length; ci++) {
        items.push({ item: rawList[ci], path: `${basePath}.clipPlanes[${ci}]` });
      }
    } else if (rawList !== undefined) {
      items.push({ item: rawList, path: `${basePath}.clipPlanes` });
    }
    if (rawSingle !== undefined) {
      items.push({ item: rawSingle, path: `${basePath}.clipPlane` });
    }
    let active = 0;
    for (const { item, path } of items) {
      if (!item || item === false) continue;
      if (item === true) {
        active += 1;
        continue;
      }
      if (!isPlainObject(item)) {
        out.push({
          severity: 'warning',
          path,
          code: 'WEBGL3D_INVALID_CLIP_PLANE',
          message: `clipPlane at ${path} must be an object with normal: [x,y,z] and constant.`,
        });
        continue;
      }
      if (item.enabled === false) continue;
      active += 1;
      const nVec = validateVec3Field(item.normal, `${path}.normal`, out);
      if (nVec && Math.hypot(nVec[0], nVec[1], nVec[2]) <= 1e-6) {
        out.push({
          severity: 'warning',
          path: `${path}.normal`,
          code: 'WEBGL3D_ZERO_CLIP_NORMAL',
          message: `clipPlane normal at ${path}.normal is zero-length; falling back to [0, -1, 0].`,
        });
      }
      if (
        item.constant !== undefined &&
        (!isFiniteNum(item.constant) ||
          item.constant < WEBGL3D_MIN_CLIP_CONSTANT ||
          item.constant > WEBGL3D_MAX_CLIP_CONSTANT)
      ) {
        out.push({
          severity: 'warning',
          path: `${path}.constant`,
          code: 'WEBGL3D_CLIP_RANGE',
          message: `clipPlane constant (${String(item.constant)}) clamped to ${WEBGL3D_MIN_CLIP_CONSTANT}..${WEBGL3D_MAX_CLIP_CONSTANT}.`,
        });
      }
      if (isPlainObject(item.helper)) {
        validateHex6Field(item.helper.color, `${path}.helper.color`, out);
        if (
          item.helper.opacity !== undefined &&
          (!isFiniteNum(item.helper.opacity) || item.helper.opacity < 0 || item.helper.opacity > 1)
        ) {
          out.push({
            severity: 'warning',
            path: `${path}.helper.opacity`,
            code: 'WEBGL3D_OPACITY_RANGE',
            message: `clipPlane helper.opacity (${String(item.helper.opacity)}) clamped to 0..1.`,
          });
        }
      }
    }
    if (active > maxPerScope) {
      out.push({
        severity: 'warning',
        path: `${basePath}.clipPlanes`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `clipPlane count (${active}) exceeds cap of ${maxPerScope}; extra planes are ignored.`,
      });
    }
    return active;
  };
  let totalClipPlaneCount = validateClipPlaneList(
    rawCfg.clipPlane,
    rawCfg.clipPlanes,
    cfgPath,
    WEBGL3D_MAX_SCENE_CLIP_PLANES,
  );
  let variableTubeCount = 0;
  let terrainCount = 0;
  let ribbonCount = 0;
  const worldAnchorCount = Array.isArray(rawCfg.worldAnchors) ? rawCfg.worldAnchors.length : 0;
  if (worldAnchorCount > tierCaps.maxWorldAnchors) {
    out.push({
      severity: 'warning',
      path: `${cfgPath}.worldAnchors`,
      code: 'WEBGL3D_CAP_EXCEEDED',
      message: `worldAnchors[] length (${worldAnchorCount}) exceeds cap of ${tierCaps.maxWorldAnchors}; extras are ignored.`,
    });
  }
  if (Array.isArray(rawCfg.worldAnchors)) {
    const waLimit = Math.min(rawCfg.worldAnchors.length, tierCaps.maxWorldAnchors);
    for (let wi = 0; wi < waLimit; wi++) {
      const wa = rawCfg.worldAnchors[wi];
      if (!isPlainObject(wa)) continue;
      const waPath = `${cfgPath}.worldAnchors[${wi}]`;
      validateHex6Field(wa.pinColor, `${waPath}.pinColor`, out);
      validateHex6Field(wa.bgColor, `${waPath}.bgColor`, out);
      validateHex6Field(wa.textColor, `${waPath}.textColor`, out);
      if (wa.opacity !== undefined && (!isFiniteNum(wa.opacity) || wa.opacity < 0 || wa.opacity > 1)) {
        out.push({
          severity: 'warning',
          path: `${waPath}.opacity`,
          code: 'WEBGL3D_OPACITY_RANGE',
          message: `worldAnchor opacity (${String(wa.opacity)}) clamped to 0..1.`,
        });
      }
    }
  }

  // Phase 7C: sharedWorld, deltaMeshes, lightOverrides
  let sharedWorldActive = 0;
  if (rawCfg.sharedWorld !== undefined && rawCfg.sharedWorld !== false) {
    if (typeof rawCfg.sharedWorld === 'string') {
      if (rawCfg.sharedWorld.trim().length > 0) sharedWorldActive = 1;
    } else if (isPlainObject(rawCfg.sharedWorld)) {
      const swId = typeof rawCfg.sharedWorld.id === 'string' ? rawCfg.sharedWorld.id.trim() : '';
      if (!swId) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.sharedWorld.id`,
          code: 'WEBGL3D_SHARED_WORLD_ID',
          message: `sharedWorld at ${cfgPath}.sharedWorld requires a non-empty string id.`,
        });
      } else if (rawCfg.sharedWorld.reuse !== false) {
        sharedWorldActive = 1;
      }
      if (rawCfg.sharedWorld.lightOverrides !== undefined && !Array.isArray(rawCfg.sharedWorld.lightOverrides)) {
        out.push({
          severity: 'warning',
          path: `${cfgPath}.sharedWorld.lightOverrides`,
          code: 'WEBGL3D_INVALID_LIGHT_OVERRIDES',
          message: `sharedWorld.lightOverrides must be an array.`,
        });
      }
      if (rawCfg.sharedWorld.hideMeshes !== undefined) {
        if (!Array.isArray(rawCfg.sharedWorld.hideMeshes)) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.sharedWorld.hideMeshes`,
            code: 'WEBGL3D_INVALID_HIDE_MESHES',
            message: `sharedWorld.hideMeshes must be an array of mesh id strings.`,
          });
        } else if (rawCfg.sharedWorld.hideMeshes.length > WEBGL3D_MAX_MESH_OVERRIDES) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.sharedWorld.hideMeshes`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `sharedWorld.hideMeshes length (${rawCfg.sharedWorld.hideMeshes.length}) exceeds cap of ${WEBGL3D_MAX_MESH_OVERRIDES}; extras ignored.`,
          });
        }
      }
      if (rawCfg.sharedWorld.addMeshes !== undefined) {
        if (!Array.isArray(rawCfg.sharedWorld.addMeshes)) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.sharedWorld.addMeshes`,
            code: 'WEBGL3D_INVALID_ADD_MESHES',
            message: `sharedWorld.addMeshes must be an array of mesh specs.`,
          });
        } else {
          if (rawCfg.sharedWorld.addMeshes.length > WEBGL3D_MAX_DELTA_MESHES) {
            out.push({
              severity: 'warning',
              path: `${cfgPath}.sharedWorld.addMeshes`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `sharedWorld.addMeshes length (${rawCfg.sharedWorld.addMeshes.length}) exceeds cap of ${WEBGL3D_MAX_DELTA_MESHES}; extras are dropped.`,
            });
          }
          const addLim = Math.min(rawCfg.sharedWorld.addMeshes.length, WEBGL3D_MAX_DELTA_MESHES);
          for (let ai = 0; ai < addLim; ai++) {
            const am = rawCfg.sharedWorld.addMeshes[ai];
            if (!isPlainObject(am)) continue;
            if (am.kind !== 'group' && am.geometry !== undefined) {
              if (typeof am.geometry !== 'string' || !VALID_GEOMETRIES.has(am.geometry)) {
                out.push({
                  severity: 'error',
                  path: `${cfgPath}.sharedWorld.addMeshes[${ai}].geometry`,
                  code: 'WEBGL3D_UNKNOWN_GEOMETRY',
                  message: `Unknown geometry "${String(am.geometry)}" at ${cfgPath}.sharedWorld.addMeshes[${ai}].geometry.`,
                });
              }
            }
          }
        }
      }
      if (rawCfg.sharedWorld.environmentOverrides !== undefined) {
        const eo = rawCfg.sharedWorld.environmentOverrides;
        if (!isPlainObject(eo)) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.sharedWorld.environmentOverrides`,
            code: 'WEBGL3D_INVALID_ENV_OVERRIDES',
            message: `sharedWorld.environmentOverrides must be an object.`,
          });
        } else {
          validateHex6Field(eo.background, `${cfgPath}.sharedWorld.environmentOverrides.background`, out);
          if (isPlainObject(eo.fog)) {
            validateHex6Field(eo.fog.color, `${cfgPath}.sharedWorld.environmentOverrides.fog.color`, out);
          }
          if (typeof eo.hdriSky === 'string' && eo.hdriSky.trim().length > 0) {
            validateHex6Field(eo.hdriSky, `${cfgPath}.sharedWorld.environmentOverrides.hdriSky`, out);
          } else if (isPlainObject(eo.hdriSky)) {
            validateHex6Field(eo.hdriSky.topColor, `${cfgPath}.sharedWorld.environmentOverrides.hdriSky.topColor`, out);
            validateHex6Field(eo.hdriSky.horizonColor, `${cfgPath}.sharedWorld.environmentOverrides.hdriSky.horizonColor`, out);
            validateHex6Field(eo.hdriSky.bottomColor, `${cfgPath}.sharedWorld.environmentOverrides.hdriSky.bottomColor`, out);
          }
          if (eo.lights !== undefined) {
            if (!Array.isArray(eo.lights)) {
              out.push({
                severity: 'warning',
                path: `${cfgPath}.sharedWorld.environmentOverrides.lights`,
                code: 'WEBGL3D_INVALID_LIGHT_OVERRIDES',
                message: `sharedWorld.environmentOverrides.lights must be an array.`,
              });
            } else {
              if (eo.lights.length > WEBGL3D_MAX_LIGHT_OVERRIDES) {
                out.push({
                  severity: 'warning',
                  path: `${cfgPath}.sharedWorld.environmentOverrides.lights`,
                  code: 'WEBGL3D_CAP_EXCEEDED',
                  message: `environmentOverrides.lights length (${eo.lights.length}) exceeds cap of ${WEBGL3D_MAX_LIGHT_OVERRIDES}; extras ignored.`,
                });
              }
              for (let li = 0; li < Math.min(eo.lights.length, WEBGL3D_MAX_LIGHT_OVERRIDES); li++) {
                const lv = eo.lights[li];
                if (!isPlainObject(lv)) continue;
                validateHex6Field(lv.color, `${cfgPath}.sharedWorld.environmentOverrides.lights[${li}].color`, out);
                validateHex6Field(lv.groundColor, `${cfgPath}.sharedWorld.environmentOverrides.lights[${li}].groundColor`, out);
                validateVec3Field(lv.position, `${cfgPath}.sharedWorld.environmentOverrides.lights[${li}].position`, out);
              }
            }
          }
        }
      }
    } else {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.sharedWorld`,
        code: 'WEBGL3D_INVALID_SHARED_WORLD',
        message: `sharedWorld at ${cfgPath}.sharedWorld must be a string id or { id, reuse?, lightOverrides?, deltaMeshes?, hideMeshes?, addMeshes?, environmentOverrides? }.`,
      });
    }
  }
  if (
    rawCfg.shadowDistance !== undefined &&
    (!isFiniteNum(rawCfg.shadowDistance) ||
      rawCfg.shadowDistance < WEBGL3D_CULL_DIST_MIN ||
      rawCfg.shadowDistance > WEBGL3D_CULL_DIST_MAX)
  ) {
    out.push({
      severity: 'warning',
      path: `${cfgPath}.shadowDistance`,
      code: 'WEBGL3D_SHADOW_DIST_RANGE',
      message: `shadowDistance (${String(rawCfg.shadowDistance)}) clamped to ${WEBGL3D_CULL_DIST_MIN}..${WEBGL3D_CULL_DIST_MAX}.`,
    });
  }
  const rawDeltaMeshes = Array.isArray(rawCfg.deltaMeshes)
    ? rawCfg.deltaMeshes
    : isPlainObject(rawCfg.sharedWorld) && Array.isArray(rawCfg.sharedWorld.deltaMeshes)
      ? rawCfg.sharedWorld.deltaMeshes
      : null;
  if (rawDeltaMeshes) {
    const deltaPath = Array.isArray(rawCfg.deltaMeshes)
      ? `${cfgPath}.deltaMeshes`
      : `${cfgPath}.sharedWorld.deltaMeshes`;
    if (rawDeltaMeshes.length > WEBGL3D_MAX_DELTA_MESHES) {
      out.push({
        severity: 'warning',
        path: deltaPath,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `deltaMeshes[] length (${rawDeltaMeshes.length}) exceeds cap of ${WEBGL3D_MAX_DELTA_MESHES}; extras are dropped.`,
      });
    }
    const dLimit = Math.min(rawDeltaMeshes.length, WEBGL3D_MAX_DELTA_MESHES);
    for (let di = 0; di < dLimit; di++) {
      const dm = rawDeltaMeshes[di];
      const dmPath = `${deltaPath}[${di}]`;
      if (!isPlainObject(dm)) continue;
      if (dm.kind !== 'group' && dm.geometry !== undefined) {
        if (typeof dm.geometry !== 'string' || !VALID_GEOMETRIES.has(dm.geometry)) {
          out.push({
            severity: 'error',
            path: `${dmPath}.geometry`,
            code: 'WEBGL3D_UNKNOWN_GEOMETRY',
            message: `Unknown geometry "${String(dm.geometry)}" at ${dmPath}.geometry.`,
          });
        }
      }
      if (
        dm.cullDistance !== undefined &&
        (!isFiniteNum(dm.cullDistance) ||
          dm.cullDistance < WEBGL3D_CULL_DIST_MIN ||
          dm.cullDistance > WEBGL3D_CULL_DIST_MAX)
      ) {
        out.push({
          severity: 'warning',
          path: `${dmPath}.cullDistance`,
          code: 'WEBGL3D_CULL_DIST_RANGE',
          message: `cullDistance (${String(dm.cullDistance)}) clamped to ${WEBGL3D_CULL_DIST_MIN}..${WEBGL3D_CULL_DIST_MAX}.`,
        });
      }
    }
  }
  const rawLightOverrides = Array.isArray(rawCfg.lightOverrides)
    ? rawCfg.lightOverrides
    : isPlainObject(rawCfg.sharedWorld) && Array.isArray(rawCfg.sharedWorld.lightOverrides)
      ? rawCfg.sharedWorld.lightOverrides
      : null;
  if (rawLightOverrides) {
    const loPath = Array.isArray(rawCfg.lightOverrides)
      ? `${cfgPath}.lightOverrides`
      : `${cfgPath}.sharedWorld.lightOverrides`;
    if (rawLightOverrides.length > WEBGL3D_MAX_LIGHT_OVERRIDES) {
      out.push({
        severity: 'warning',
        path: loPath,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `lightOverrides[] length (${rawLightOverrides.length}) exceeds cap of ${WEBGL3D_MAX_LIGHT_OVERRIDES}; extras ignored.`,
      });
    }
    const loLim = Math.min(rawLightOverrides.length, WEBGL3D_MAX_LIGHT_OVERRIDES);
    for (let li = 0; li < loLim; li++) {
      const lov = rawLightOverrides[li];
      if (!isPlainObject(lov)) continue;
      validateHex6Field(lov.color, `${loPath}[${li}].color`, out);
      validateHex6Field(lov.groundColor, `${loPath}[${li}].groundColor`, out);
      validateVec3Field(lov.position, `${loPath}[${li}].position`, out);
    }
  }

  // Phase 9A: meshOverrides (shot-level or sharedWorld.meshOverrides)
  const validateMeshOverridesObj = (rawOverrides: unknown, moPath: string): void => {
    if (rawOverrides === undefined) return;
    if (!isPlainObject(rawOverrides)) {
      out.push({
        severity: 'warning',
        path: moPath,
        code: 'WEBGL3D_INVALID_MESH_OVERRIDES',
        message: `meshOverrides at ${moPath} must be an object keyed by meshId.`,
      });
      return;
    }
    const keys = Object.keys(rawOverrides);
    if (keys.length > WEBGL3D_MAX_MESH_OVERRIDES) {
      out.push({
        severity: 'warning',
        path: moPath,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `meshOverrides key count (${keys.length}) exceeds cap of ${WEBGL3D_MAX_MESH_OVERRIDES}; extras ignored.`,
      });
    }
    const lim = Math.min(keys.length, WEBGL3D_MAX_MESH_OVERRIDES);
    for (let mi = 0; mi < lim; mi++) {
      const k = keys[mi];
      const ov = rawOverrides[k];
      const ovPath = `${moPath}.${k}`;
      if (!isPlainObject(ov)) {
        out.push({
          severity: 'warning',
          path: ovPath,
          code: 'WEBGL3D_INVALID_MESH_OVERRIDE_ENTRY',
          message: `meshOverride at ${ovPath} must be an object.`,
        });
        continue;
      }
      validateVec3Field(ov.position, `${ovPath}.position`, out);
      validateVec3Field(ov.rotationDeg, `${ovPath}.rotationDeg`, out);
      if (ov.scale !== undefined) {
        if (isFiniteNum(ov.scale)) {
          if (ov.scale <= 0) {
            out.push({
              severity: 'warning',
              path: `${ovPath}.scale`,
              code: 'WEBGL3D_SCALE_RANGE',
              message: `meshOverride scale (${ov.scale}) clamped above 0.`,
            });
          }
        } else {
          validateVec3Field(ov.scale, `${ovPath}.scale`, out);
        }
      }
      if (ov.visible !== undefined && typeof ov.visible !== 'boolean') {
        out.push({
          severity: 'warning',
          path: `${ovPath}.visible`,
          code: 'WEBGL3D_INVALID_BOOL',
          message: `meshOverride visible at ${ovPath}.visible must be a boolean.`,
        });
      }
      if (ov.keyframes !== undefined) {
        if (!Array.isArray(ov.keyframes)) {
          out.push({
            severity: 'warning',
            path: `${ovPath}.keyframes`,
            code: 'WEBGL3D_INVALID_KEYFRAMES',
            message: `meshOverride keyframes at ${ovPath}.keyframes must be an array (pass [] to clear base keyframes).`,
          });
        } else if (ov.keyframes.length > 32) {
          out.push({
            severity: 'warning',
            path: `${ovPath}.keyframes`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `meshOverride keyframes length (${ov.keyframes.length}) exceeds cap of 32; extras ignored.`,
          });
        }
      }
    }
  };
  if (isPlainObject(rawCfg.sharedWorld) && rawCfg.sharedWorld.meshOverrides !== undefined) {
    validateMeshOverridesObj(rawCfg.sharedWorld.meshOverrides, `${cfgPath}.sharedWorld.meshOverrides`);
  }
  validateMeshOverridesObj(rawCfg.meshOverrides, `${cfgPath}.meshOverrides`);

  // Materials
  const materialLimits = {
    maxCanvasMapsGpu: tierCaps.maxCanvasMapsGpu,
    maxLogicalCanvasMaps: tierCaps.maxLogicalCanvasMaps,
    maxAnimatedCanvasMaps: resolveWebgl3dAnimatedCanvasMapCap(
      tierCaps.effectiveQuality,
      false,
    ),
    maxCanvasTexSize: tierCaps.maxCanvasTexSize,
    maxTextureMaps: resolveTextureMapTierCountCap(tierCaps.effectiveQuality),
    assetLibraryMedia: opts?.assetLibraryMedia ?? null,
  };
  const materialIds = new Set<string>();
  const counters = {
    canvasMaps: 0,
    logicalCanvasMaps: 0,
    animatedCanvasMaps: 0,
    emissiveRims: 0,
    textureMaps: 0,
    atlasIds: new Set<string>(),
  };
  if (Array.isArray(rawCfg.materials)) {
    if (statsAcc) {
      statsAcc.maxMaterials = Math.max(statsAcc.maxMaterials, rawCfg.materials.length);
      if (rawCfg.materials.length > tierCaps.maxMaterials) statsAcc.hasCapOverflow = true;
    }
    if (rawCfg.materials.length > tierCaps.maxMaterials) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.materials`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `materials[] length (${rawCfg.materials.length}) exceeds cap of ${tierCaps.maxMaterials}; extra entries are ignored.`,
      });
    }
    const matLimit = Math.min(rawCfg.materials.length, tierCaps.maxMaterials);
    for (let i = 0; i < matLimit; i++) {
      const m = rawCfg.materials[i];
      validateMaterialSpec(m, `${cfgPath}.materials[${i}]`, out, counters, materialLimits);
      if (isPlainObject(m) && typeof m.id === 'string' && m.id.trim()) {
        materialIds.add(m.id.trim());
      }
    }
  } else if (isPlainObject(rawCfg.materials)) {
    const entries = Object.entries(rawCfg.materials);
    if (statsAcc) {
      statsAcc.maxMaterials = Math.max(statsAcc.maxMaterials, entries.length);
      if (entries.length > tierCaps.maxMaterials) statsAcc.hasCapOverflow = true;
    }
    if (entries.length > tierCaps.maxMaterials) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.materials`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `materials length (${entries.length}) exceeds cap of ${tierCaps.maxMaterials}; extra entries are ignored.`,
      });
    }
    const matLimit = Math.min(entries.length, tierCaps.maxMaterials);
    for (let i = 0; i < matLimit; i++) {
      const [matKey, m] = entries[i];
      validateMaterialSpec(m, `${cfgPath}.materials.${matKey}`, out, counters, materialLimits);
      if (matKey.trim()) {
        materialIds.add(matKey.trim());
      }
    }
  }

  // Lights
  if (Array.isArray(rawCfg.lights)) {
    if (statsAcc) {
      statsAcc.maxLights = Math.max(statsAcc.maxLights, rawCfg.lights.length);
      if (rawCfg.lights.length > tierCaps.maxLights) statsAcc.hasCapOverflow = true;
    }
    if (rawCfg.lights.length > tierCaps.maxLights) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.lights`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `lights[] length (${rawCfg.lights.length}) exceeds cap of ${tierCaps.maxLights}; extra lights are ignored.`,
      });
    }
    const lLimit = Math.min(rawCfg.lights.length, tierCaps.maxLights);
    let shadowLightsRequested = 0;
    for (let i = 0; i < lLimit; i++) {
      const l = rawCfg.lights[i];
      const lPath = `${cfgPath}.lights[${i}]`;
      if (!isPlainObject(l)) continue;
      if (l.type !== undefined && (typeof l.type !== 'string' || !VALID_LIGHT_TYPES.has(l.type.trim().toLowerCase()))) {
        out.push({
          severity: 'warning',
          path: `${lPath}.type`,
          code: 'WEBGL3D_UNKNOWN_LIGHT_TYPE',
          message: `Unknown light type "${String(l.type)}" at ${lPath}; defaulting to "directional".`,
        });
      }
      if (l.castShadow === true) {
        shadowLightsRequested += 1;
        if (shadowLightsRequested > tierCaps.maxShadowLights) {
          out.push({
            severity: 'warning',
            path: `${lPath}.castShadow`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `castShadow light count exceeds cap of ${tierCaps.maxShadowLights} in ${tierCaps.effectiveQuality} mode; extra shadow maps are skipped.`,
          });
        }
      }
      if (
        isFiniteNum(l.shadowMapSize) &&
        l.shadowMapSize > tierCaps.shadowMapSize
      ) {
        out.push({
          severity: 'warning',
          path: `${lPath}.shadowMapSize`,
          code: 'WEBGL3D_SHADOW_MAP_CLAMPED',
          message: `shadowMapSize (${l.shadowMapSize}) clamped to ${tierCaps.shadowMapSize} in ${tierCaps.effectiveQuality} mode.`,
        });
      }
      validateHex6Field(l.color, `${lPath}.color`, out);
      validateHex6Field(l.groundColor, `${lPath}.groundColor`, out);
      validateVec3Field(l.position, `${lPath}.position`, out);
      if (isPlainObject(l.pulse)) {
        if (l.pulse.mode !== undefined) {
          const pm = typeof l.pulse.mode === 'string' ? l.pulse.mode.trim().toLowerCase() : '';
          if (!VALID_PULSE_MODE_SET.has(pm)) {
            out.push({
              severity: 'warning',
              path: `${lPath}.pulse.mode`,
              code: 'WEBGL3D_UNKNOWN_PULSE_MODE',
              message: `Unknown light pulse mode "${String(l.pulse.mode)}" (valid: ${WEBGL3D_LIGHT_PULSE_MODES.join(', ')}).`,
            });
          }
        }
        validateHex6Field(l.pulse.colorA, `${lPath}.pulse.colorA`, out);
        validateHex6Field(l.pulse.colorB, `${lPath}.pulse.colorB`, out);
      }
      if (isPlainObject(l.flicker)) {
        if (l.flicker.speed !== undefined && (!isFiniteNum(l.flicker.speed) || l.flicker.speed < 0.1 || l.flicker.speed > 24)) {
          out.push({
            severity: 'warning',
            path: `${lPath}.flicker.speed`,
            code: 'WEBGL3D_RANGE_CLAMP',
            message: `light flicker.speed (${String(l.flicker.speed)}) clamped to 0.1..24.`,
          });
        }
        if (l.flicker.amount !== undefined && (!isFiniteNum(l.flicker.amount) || l.flicker.amount < 0 || l.flicker.amount > 1)) {
          out.push({
            severity: 'warning',
            path: `${lPath}.flicker.amount`,
            code: 'WEBGL3D_RANGE_CLAMP',
            message: `light flicker.amount (${String(l.flicker.amount)}) clamped to 0..1.`,
          });
        }
      }
    }
  }

  // Meshes & hierarchy
  const allowAutoMerge = rawCfg.mergeStatic === true;
  const meshCap = resolveWebgl3dMeshCap({
    mergeStatic: allowAutoMerge,
    qualityMode: resolvedQualityMode,
  });
  const postMergeDrawCap = resolveWebgl3dPostMergeDrawCap({
    qualityMode: resolvedQualityMode,
  });
  if (statsAcc) {
    statsAcc.meshCap = Math.max(statsAcc.meshCap, meshCap);
    statsAcc.postMergeDrawCap = postMergeDrawCap;
  }
  if (Array.isArray(rawCfg.meshes)) {
    if (statsAcc) {
      statsAcc.maxMeshes = Math.max(statsAcc.maxMeshes, rawCfg.meshes.length);
      if (rawCfg.meshes.length > meshCap) statsAcc.hasCapOverflow = true;
    }
    if (rawCfg.meshes.length > meshCap) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.meshes`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `meshes[] length (${rawCfg.meshes.length}) exceeds mobile cap of ${meshCap}; extra meshes are dropped.`,
      });
    }

    const meshIds = new Map<string, number>();
    const meshLimit = Math.min(rawCfg.meshes.length, meshCap);
    const dynamicExcludedIds = collectDynamicExcludedMeshIds(rawCfg, meshLimit);
    for (let i = 0; i < meshLimit; i++) {
      const m = rawCfg.meshes[i];
      if (isPlainObject(m) && typeof m.id === 'string' && m.id.trim()) {
        meshIds.set(m.id.trim(), i);
      }
    }

    let springCount = 0;
    let clothCount = 0;
    let waterCount = 0;
    let outlineCount = 0;
    let trailCount = 0;
    let instancedMeshCount = 0;
    let animatedInstancedCount = 0;
    let unmergedDrawCalls = 0;
    const mergeGroupCounts = new Map<string, number>();
    const staticBatchBucketCounts = new Map<string, number>();
    let hasDistantFogSusceptibleMesh = false;

    for (let i = 0; i < meshLimit; i++) {
      const m = rawCfg.meshes[i];
      const mPath = `${cfgPath}.meshes[${i}]`;
      if (!isPlainObject(m)) {
        out.push({
          severity: 'error',
          path: mPath,
          code: 'WEBGL3D_INVALID_MESH',
          message: `Mesh entry at ${mPath} must be an object.`,
        });
        continue;
      }

      if (m.kind !== 'group' && m.geometry !== undefined) {
        if (typeof m.geometry !== 'string' || !VALID_GEOMETRIES.has(m.geometry)) {
          out.push({
            severity: 'error',
            path: `${mPath}.geometry`,
            code: 'WEBGL3D_UNKNOWN_GEOMETRY',
            message: `Unknown geometry "${String(m.geometry)}" at ${mPath}.geometry.`,
          });
        }
      }

      if (m.geometry === 'lathe') {
        if (!Array.isArray(m.points) || m.points.length < 2) {
          out.push({
            severity: 'warning',
            path: `${mPath}.points`,
            code: 'WEBGL3D_LATHE_POINTS',
            message: `Lathe geometry at ${mPath} needs at least 2 points; falling back to default vase profile.`,
          });
        } else if (m.points.length > 32) {
          out.push({
            severity: 'warning',
            path: `${mPath}.points`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `Lathe points[] (${m.points.length}) exceeds cap of 32 and will be truncated.`,
          });
        }
      }

      if (m.geometry === 'extrude') {
        const hasPath2d = typeof m.path2d === 'string' && m.path2d.trim().length > 0;
        const extrudePts = Array.isArray(m.outlinePoints)
          ? m.outlinePoints
          : Array.isArray(m.outline)
            ? m.outline
            : null;
        const extrudeField = Array.isArray(m.outlinePoints) ? 'outlinePoints' : 'outline';
        if (!hasPath2d) {
          if (!extrudePts || extrudePts.length < 3) {
            out.push({
              severity: 'warning',
              path: `${mPath}.${extrudeField}`,
              code: 'WEBGL3D_EXTRUDE_OUTLINE',
              message: `Extrude geometry at ${mPath} needs at least 3 outline points; falling back to default silhouette.`,
            });
          } else if (extrudePts.length > 32) {
            out.push({
              severity: 'warning',
              path: `${mPath}.${extrudeField}`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `Extrude ${extrudeField}[] (${extrudePts.length}) exceeds cap of 32 and will be truncated.`,
            });
          }
        }
        if (Array.isArray(m.holes) && m.holes.length > 4) {
          out.push({
            severity: 'warning',
            path: `${mPath}.holes`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `Extrude holes[] (${m.holes.length}) exceeds cap of 4 and will be truncated.`,
          });
        }
      }

      if (m.geometry === 'tube') {
        if (!Array.isArray(m.path) || m.path.length < 2) {
          out.push({
            severity: 'warning',
            path: `${mPath}.path`,
            code: 'WEBGL3D_TUBE_PATH',
            message: `Tube geometry at ${mPath} needs at least 2 path points; falling back to default curve.`,
          });
        } else if (m.path.length > 32) {
          out.push({
            severity: 'warning',
            path: `${mPath}.path`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `Tube path[] (${m.path.length}) exceeds cap of 32 and will be truncated.`,
          });
        }
        const checkTubeR = (val: unknown, fieldPath: string) => {
          if (
            val !== undefined &&
            (!isFiniteNum(val) || val < WEBGL3D_MIN_TUBE_RADIUS || val > WEBGL3D_MAX_TUBE_RADIUS)
          ) {
            out.push({
              severity: 'warning',
              path: fieldPath,
              code: 'WEBGL3D_TUBE_RADIUS_RANGE',
              message: `Tube radius (${String(val)}) clamped to ${WEBGL3D_MIN_TUBE_RADIUS}..${WEBGL3D_MAX_TUBE_RADIUS}.`,
            });
          }
        };
        if (m.radiusStart !== undefined || m.radiusEnd !== undefined || m.radiusProfile !== undefined) {
          variableTubeCount += 1;
        }
        checkTubeR(m.radiusStart, `${mPath}.radiusStart`);
        checkTubeR(m.radiusEnd, `${mPath}.radiusEnd`);
        if (Array.isArray(m.radiusProfile)) {
          if (m.radiusProfile.length > WEBGL3D_MAX_TUBE_RADIUS_PROFILE) {
            out.push({
              severity: 'warning',
              path: `${mPath}.radiusProfile`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `Tube radiusProfile[] (${m.radiusProfile.length}) exceeds cap of ${WEBGL3D_MAX_TUBE_RADIUS_PROFILE} stops; extras are truncated.`,
            });
          }
          const lim = Math.min(m.radiusProfile.length, WEBGL3D_MAX_TUBE_RADIUS_PROFILE);
          for (let ri = 0; ri < lim; ri++) {
            const stop = m.radiusProfile[ri];
            if (isPlainObject(stop)) {
              checkTubeR(stop.r, `${mPath}.radiusProfile[${ri}].r`);
            } else {
              checkTubeR(stop, `${mPath}.radiusProfile[${ri}]`);
            }
          }
        }
      }

      if (m.geometry === 'terrain') {
        terrainCount += 1;
        const tObj = isPlainObject(m.terrain) ? m.terrain : m;
        const stops = Array.isArray(tObj.elevationColors) ? tObj.elevationColors : null;
        if (stops) {
          if (stops.length > WEBGL3D_MAX_TERRAIN_COLOR_STOPS) {
            out.push({
              severity: 'warning',
              path: `${mPath}.elevationColors`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `terrain elevationColors[] (${stops.length}) exceeds cap of ${WEBGL3D_MAX_TERRAIN_COLOR_STOPS}; extras are truncated.`,
            });
          }
          const lim = Math.min(stops.length, WEBGL3D_MAX_TERRAIN_COLOR_STOPS);
          for (let si = 0; si < lim; si++) {
            const st = stops[si];
            if (isPlainObject(st)) {
              validateHex6Field(st.color, `${mPath}.elevationColors[${si}].color`, out);
            }
          }
        }
        const microObj = m.microNoise !== undefined ? m.microNoise : tObj.microNoise;
        if (isPlainObject(microObj)) {
          if (isFiniteNum(microObj.scale) && (microObj.scale < 0.1 || microObj.scale > 80)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.microNoise.scale`,
              code: 'WEBGL3D_TERRAIN_MICRO_NOISE_RANGE',
              message: `terrain.microNoise.scale (${microObj.scale}) clamped to 0.1..80.`,
            });
          }
          if (isFiniteNum(microObj.strength) && (microObj.strength < 0 || microObj.strength > 1.5)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.microNoise.strength`,
              code: 'WEBGL3D_TERRAIN_MICRO_NOISE_RANGE',
              message: `terrain.microNoise.strength (${microObj.strength}) clamped to 0..1.5.`,
            });
          }
        }
      }

      if (m.geometry === 'ribbonPath') {
        ribbonCount += 1;
        const rObj = isPlainObject(m.ribbonPath) ? m.ribbonPath : m;
        const rPath = Array.isArray(rObj.path) ? rObj.path : Array.isArray(m.path) ? m.path : null;
        if (!rPath || rPath.length < 2) {
          out.push({
            severity: 'warning',
            path: `${mPath}.path`,
            code: 'WEBGL3D_RIBBON_PATH',
            message: `ribbonPath geometry at ${mPath} needs at least 2 path points; falling back to default curve.`,
          });
        } else if (rPath.length > 32) {
          out.push({
            severity: 'warning',
            path: `${mPath}.path`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `ribbonPath path[] (${rPath.length}) exceeds cap of 32 and will be truncated.`,
          });
        }
      }

      if (m.clipPlane !== undefined || m.clipPlanes !== undefined) {
        totalClipPlaneCount += validateClipPlaneList(
          m.clipPlane,
          m.clipPlanes,
          mPath,
          WEBGL3D_MAX_SHOT_CLIP_PLANES,
        );
      }

      const posTuple = validateVec3Field(m.position, `${mPath}.position`, out);
      if (posTuple && Math.abs(posTuple[2]) >= 15 && m.fog !== false) {
        hasDistantFogSusceptibleMesh = true;
      }
      validateVec3Field(m.rotationDeg, `${mPath}.rotationDeg`, out);
      validateVec3Field(m.pivotOffset, `${mPath}.pivotOffset`, out);
      validateVec3Field(m.spinDegPerSec, `${mPath}.spinDegPerSec`, out);

      if (typeof m.materialId === 'string' && m.materialId.trim() && !materialIds.has(m.materialId.trim())) {
        out.push({
          severity: 'error',
          path: `${mPath}.materialId`,
          code: 'WEBGL3D_MISSING_MATERIAL_ID',
          message: `Mesh ${mPath} references unknown materialId "${m.materialId}".`,
        });
      }
      if (m.material !== undefined) {
        validateMaterialSpec(m.material, `${mPath}.material`, out, counters, materialLimits);
      }
      const meshRimField = m.rimLight !== undefined ? 'rimLight' : 'emissiveRim';
      validateRimLightField(
        m.rimLight !== undefined ? m.rimLight : m.emissiveRim,
        `${mPath}.${meshRimField}`,
        out,
        counters,
      );
      if (m.surfaceNoise !== undefined) {
        validateSurfaceNoiseField(m.surfaceNoise, `${mPath}.surfaceNoise`, out);
      }
      if (isPlainObject(m.bloom)) {
        validateHex6Field(m.bloom.color, `${mPath}.bloom.color`, out);
        if (
          m.bloom.opacity !== undefined &&
          (!isFiniteNum(m.bloom.opacity) || m.bloom.opacity < 0.05 || m.bloom.opacity > 0.95)
        ) {
          out.push({
            severity: 'warning',
            path: `${mPath}.bloom.opacity`,
            code: 'WEBGL3D_OPACITY_RANGE',
            message: `bloom.opacity (${String(m.bloom.opacity)}) clamped to 0.05..0.95.`,
          });
        }
      }

      const rawOutlineSpec = !Array.isArray(m.outline) && m.outline !== undefined ? m.outline : m.outlineStyle;
      const outlineField = !Array.isArray(m.outline) && m.outline !== undefined ? 'outline' : 'outlineStyle';
      let hasActiveOutline = false;
      if (isPlainObject(rawOutlineSpec)) {
        validateHex6Field(rawOutlineSpec.color, `${mPath}.${outlineField}.color`, out);
        if (rawOutlineSpec.enabled !== false) {
          outlineCount += 1;
          hasActiveOutline = true;
        }
      } else if (rawOutlineSpec === true) {
        outlineCount += 1;
        hasActiveOutline = true;
      }
      if (hasActiveOutline && outlineCount > 24) {
        out.push({
          severity: 'warning',
          path: `${mPath}.${outlineField}`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `Outlined mesh count exceeds cap of 24; extra outlines are skipped.`,
        });
      }

      // Opt-in Phase 4: Mesh trail ribbon
      if (m.trail === true || (isPlainObject(m.trail) && m.trail.enabled !== false)) {
        trailCount += 1;
        if (isPlainObject(m.trail)) {
          validateHex6Field(m.trail.color, `${mPath}.trail.color`, out);
          if (
            m.trail.opacity !== undefined &&
            (!isFiniteNum(m.trail.opacity) || m.trail.opacity < 0.05 || m.trail.opacity > 0.95)
          ) {
            out.push({
              severity: 'warning',
              path: `${mPath}.trail.opacity`,
              code: 'WEBGL3D_OPACITY_RANGE',
              message: `trail.opacity (${String(m.trail.opacity)}) clamped to 0.05..0.95.`,
            });
          }
        }
        if (trailCount > WEBGL3D_MAX_TRAIL_RIBBONS) {
          out.push({
            severity: 'warning',
            path: `${mPath}.trail`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `trail ribbon count exceeds cap of ${WEBGL3D_MAX_TRAIL_RIBBONS} per shot; extras are skipped.`,
          });
        }
      }

      // Opt-in Phase 4: Ground footLock / IK clamping
      if (m.footLock === true || (isPlainObject(m.footLock) && m.footLock.enabled !== false)) {
        if (statsAcc) statsAcc.hasFootLock = true;
        if (isPlainObject(m.footLock) && m.footLock.mode !== undefined) {
          const fm = typeof m.footLock.mode === 'string' ? m.footLock.mode.trim().toLowerCase() : '';
          if (!VALID_FOOTLOCK_MODE_SET.has(fm)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.footLock.mode`,
              code: 'WEBGL3D_UNKNOWN_FOOTLOCK_MODE',
              message: `Unknown footLock mode "${String(m.footLock.mode)}" (valid: ${WEBGL3D_FOOTLOCK_MODES.join(', ')}).`,
            });
          }
        }
      }

      // Opt-in Phase 4: Per-mesh expressionRole & expressionTrack
      if (m.expressionRole !== undefined) {
        const rk = typeof m.expressionRole === 'string' ? m.expressionRole.trim() : '';
        if (!VALID_EXPRESSION_ROLE_SET.has(rk)) {
          out.push({
            severity: 'warning',
            path: `${mPath}.expressionRole`,
            code: 'WEBGL3D_UNKNOWN_EXPRESSION_ROLE',
            message: `Unknown expressionRole "${String(m.expressionRole)}" (valid: ${WEBGL3D_EXPRESSION_ROLES.join(', ')}).`,
          });
        }
      }
      if (validateExpressionTrack(m.expressionTrack, `${mPath}.expressionTrack`) && statsAcc) {
        statsAcc.hasExpressionTrack = true;
      }

      if (m.springFollow === true || (isPlainObject(m.springFollow) && m.springFollow.enabled !== false)) {
        springCount += 1;
        if (springCount > 24) {
          out.push({
            severity: 'warning',
            path: `${mPath}.springFollow`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `springFollow count exceeds cap of 24 nodes; extra springs are disabled.`,
          });
        }
      }

      if (m.clothWave === true || (isPlainObject(m.clothWave) && m.clothWave.enabled !== false)) {
        clothCount += 1;
        if (clothCount > tierCaps.maxClothShaders) {
          out.push({
            severity: 'warning',
            path: `${mPath}.clothWave`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `clothWave count exceeds cap of ${tierCaps.maxClothShaders} shaders; extra cloth waves are disabled.`,
          });
        }
      }

      if (m.waterShader === true || (isPlainObject(m.waterShader) && m.waterShader.enabled !== false)) {
        waterCount += 1;
        if (waterCount > tierCaps.maxWaterShaders) {
          out.push({
            severity: 'warning',
            path: `${mPath}.waterShader`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `waterShader count exceeds cap of ${tierCaps.maxWaterShaders} shaders; extra water meshes fall back to standard material.`,
          });
        }
        if (isPlainObject(m.waterShader)) {
          const ws = m.waterShader;
          validateHex6Field(ws.baseColor, `${mPath}.waterShader.baseColor`, out);
          validateHex6Field(ws.deepColor, `${mPath}.waterShader.deepColor`, out);
          validateHex6Field(ws.highlightColor, `${mPath}.waterShader.highlightColor`, out);
          validateHex6Field(ws.foamColor, `${mPath}.waterShader.foamColor`, out);
          if (ws.fresnelPower !== undefined && (!isFiniteNum(ws.fresnelPower) || ws.fresnelPower < 0.5 || ws.fresnelPower > 8)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.waterShader.fresnelPower`,
              code: 'WEBGL3D_WATER_RANGE',
              message: `waterShader.fresnelPower (${String(ws.fresnelPower)}) clamped to 0.5..8.`,
            });
          }
          if (ws.foamWidth !== undefined && (!isFiniteNum(ws.foamWidth) || ws.foamWidth < 0 || ws.foamWidth > 1)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.waterShader.foamWidth`,
              code: 'WEBGL3D_WATER_RANGE',
              message: `waterShader.foamWidth (${String(ws.foamWidth)}) clamped to 0..1.`,
            });
          }
          if (ws.flowSpeed !== undefined && (!isFiniteNum(ws.flowSpeed) || ws.flowSpeed < -8 || ws.flowSpeed > 8)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.waterShader.flowSpeed`,
              code: 'WEBGL3D_WATER_RANGE',
              message: `waterShader.flowSpeed (${String(ws.flowSpeed)}) clamped to -8..8.`,
            });
          }
          if (ws.flowDir !== undefined) {
            if (!Array.isArray(ws.flowDir) || ws.flowDir.length < 2 || !isFiniteNum(ws.flowDir[0]) || !isFiniteNum(ws.flowDir[1])) {
              out.push({
                severity: 'warning',
                path: `${mPath}.waterShader.flowDir`,
                code: 'WEBGL3D_WATER_RANGE',
                message: `waterShader.flowDir must be a numeric [x, z] tuple.`,
              });
            }
          }
          if (ws.waveHeight !== undefined && (!isFiniteNum(ws.waveHeight) || ws.waveHeight < 0 || ws.waveHeight > 2.5)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.waterShader.waveHeight`,
              code: 'WEBGL3D_WATER_RANGE',
              message: `waterShader.waveHeight (${String(ws.waveHeight)}) clamped to 0..2.5.`,
            });
          }
        }
      }

      if (Array.isArray(m.keyframes) && m.keyframes.length > 32) {
        out.push({
          severity: 'warning',
          path: `${mPath}.keyframes`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `keyframes[] length (${m.keyframes.length}) exceeds cap of 32 per mesh.`,
        });
      }
      if (Array.isArray(m.proceduralMotion) && m.proceduralMotion.length > 6) {
        out.push({
          severity: 'warning',
          path: `${mPath}.proceduralMotion`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `proceduralMotion length (${m.proceduralMotion.length}) exceeds cap of 6 tracks per mesh.`,
        });
      }
      if (m.audioReactive !== undefined) {
        const list = Array.isArray(m.audioReactive) ? m.audioReactive : [m.audioReactive];
        if (list.length > 4) {
          out.push({
            severity: 'warning',
            path: `${mPath}.audioReactive`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `audioReactive length (${list.length}) exceeds cap of 4 tracks per mesh.`,
          });
        }
        for (let ai = 0; ai < Math.min(list.length, 4); ai++) {
          const ar = list[ai];
          if (isPlainObject(ar) && ar.source !== undefined) {
            const src = typeof ar.source === 'string' ? ar.source.trim().toLowerCase() : '';
            if (!VALID_AUDIO_SOURCES.has(src)) {
              out.push({
                severity: 'warning',
                path: `${mPath}.audioReactive${Array.isArray(m.audioReactive) ? `[${ai}]` : ''}.source`,
                code: 'WEBGL3D_UNKNOWN_AUDIO_SOURCE',
                message: `Unknown audioReactive.source "${String(ar.source)}" (expected "energy", "openness", or "width").`,
              });
            }
          }
        }
      }

      if (m.audioDrive !== undefined) {
        validateAudioDriveField(m.audioDrive, `${mPath}.audioDrive`, out);
      }
      if (m.physicsMotion !== undefined && typeof m.physicsMotion !== 'boolean') {
        if (!isPlainObject(m.physicsMotion)) {
          out.push({
            severity: 'warning',
            path: `${mPath}.physicsMotion`,
            code: 'WEBGL3D_INVALID_PHYSICS_MOTION',
            message: `physicsMotion at ${mPath}.physicsMotion must be an object ({ mode: "ballistic"|"pendulum", ... }).`,
          });
        } else if (m.physicsMotion.enabled !== false) {
          const pm = m.physicsMotion;
          if (pm.mode !== undefined) {
            const pMode = typeof pm.mode === 'string' ? pm.mode.trim().toLowerCase() : '';
            if (pMode !== 'ballistic' && pMode !== 'pendulum') {
              out.push({
                severity: 'warning',
                path: `${mPath}.physicsMotion.mode`,
                code: 'WEBGL3D_UNKNOWN_PHYSICS_MODE',
                message: `Unknown physicsMotion.mode "${String(pm.mode)}" (expected "ballistic" or "pendulum").`,
              });
            }
          }
          if (pm.gravity !== undefined && (!isFiniteNum(pm.gravity) || pm.gravity < -40 || pm.gravity > 0)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.physicsMotion.gravity`,
              code: 'WEBGL3D_RANGE_CLAMP',
              message: `physicsMotion.gravity (${String(pm.gravity)}) clamped to -40..0.`,
            });
          }
          if (pm.restitution !== undefined && (!isFiniteNum(pm.restitution) || pm.restitution < 0 || pm.restitution > 0.95)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.physicsMotion.restitution`,
              code: 'WEBGL3D_RANGE_CLAMP',
              message: `physicsMotion.restitution (${String(pm.restitution)}) clamped to 0..0.95.`,
            });
          }
          if (pm.freq !== undefined && (!isFiniteNum(pm.freq) || pm.freq < 0.05 || pm.freq > 12)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.physicsMotion.freq`,
              code: 'WEBGL3D_RANGE_CLAMP',
              message: `physicsMotion.freq (${String(pm.freq)}) clamped to 0.05..12.`,
            });
          }
        }
      }

      // Phase 5C + 7C: InstancedMesh & instances.motion validation
      if (m.instances !== undefined && m.instances !== null) {
        instancedMeshCount += 1;
        if (instancedMeshCount > tierCaps.maxInstancedMeshes) {
          out.push({
            severity: 'warning',
            path: `${mPath}.instances`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `instancedMesh count exceeds cap of ${tierCaps.maxInstancedMeshes} per shot; extra instanced groups render as single meshes.`,
          });
        }
        const rawMotion =
          (isPlainObject(m.instances) ? m.instances.motion : undefined) ?? m.instanceMotion;
        if (
          isPlainObject(rawMotion) &&
          rawMotion.enabled !== false &&
          (rawMotion.mode !== undefined ||
            rawMotion.pathFollow === true ||
            Array.isArray(rawMotion.path) ||
            isFiniteNum(rawMotion.bobAmp) ||
            isFiniteNum(rawMotion.swayDeg) ||
            isFiniteNum(rawMotion.glideSpeed) ||
            rawMotion.spinDegPerSec !== undefined)
        ) {
          animatedInstancedCount += 1;
          if (animatedInstancedCount > tierCaps.maxAnimatedInstancedMeshes) {
            out.push({
              severity: 'warning',
              path: `${mPath}.instances.motion`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `animatedInstancedMesh count exceeds cap of ${tierCaps.maxAnimatedInstancedMeshes} per shot; extra animated instances stay static.`,
            });
          }
        }
        if (Array.isArray(m.instances)) {
          if (m.instances.length > instCap) {
            out.push({
              severity: 'warning',
              path: `${mPath}.instances`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `instances[] length (${m.instances.length}) exceeds cap of ${instCap} (${WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH} draft / ${WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH} balanced / ${WEBGL3D_MAX_INSTANCES_PER_MESH} master); extra instances are dropped.`,
            });
          }
          const lim = Math.min(m.instances.length, instCap);
          for (let ii = 0; ii < lim; ii++) {
            const inst = m.instances[ii];
            if (isPlainObject(inst) && inst.color !== undefined) {
              validateHex6Field(inst.color, `${mPath}.instances[${ii}].color`, out);
            }
          }
        } else if (isPlainObject(m.instances)) {
          if (Array.isArray(m.instances.palette)) {
            const pLim = Math.min(m.instances.palette.length, 32);
            for (let pi = 0; pi < pLim; pi++) {
              validateHex6Field(m.instances.palette[pi], `${mPath}.instances.palette[${pi}]`, out);
            }
          }
          if (isPlainObject(m.instances.contactShadow)) {
            validateHex6Field(m.instances.contactShadow.color, `${mPath}.instances.contactShadow.color`, out);
            if (
              m.instances.contactShadow.opacity !== undefined &&
              (!isFiniteNum(m.instances.contactShadow.opacity) ||
                m.instances.contactShadow.opacity < 0.02 ||
                m.instances.contactShadow.opacity > 0.95)
            ) {
              out.push({
                severity: 'warning',
                path: `${mPath}.instances.contactShadow.opacity`,
                code: 'WEBGL3D_OPACITY_RANGE',
                message: `instances.contactShadow.opacity (${String(m.instances.contactShadow.opacity)}) clamped to 0.02..0.95.`,
              });
            }
          }
          const explicitList = Array.isArray(m.instances.items)
            ? m.instances.items
            : Array.isArray(m.instances.transforms)
              ? m.instances.transforms
              : null;
          if (explicitList) {
            if (explicitList.length > instCap) {
              out.push({
                severity: 'warning',
                path: `${mPath}.instances`,
                code: 'WEBGL3D_CAP_EXCEEDED',
                message: `instances items[] length (${explicitList.length}) exceeds cap of ${instCap}; extra instances are dropped.`,
              });
            }
            const lim = Math.min(explicitList.length, instCap);
            for (let ii = 0; ii < lim; ii++) {
              const inst = explicitList[ii];
              if (isPlainObject(inst) && inst.color !== undefined) {
                validateHex6Field(inst.color, `${mPath}.instances[${ii}].color`, out);
              }
            }
          } else {
            const cnt = m.instances.count;
            if (isFiniteNum(cnt) && (cnt < 1 || cnt > instCap)) {
              out.push({
                severity: 'warning',
                path: `${mPath}.instances.count`,
                code: 'WEBGL3D_CAP_EXCEEDED',
                message: `instances.count (${cnt}) clamped to 1..${instCap} (${WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH} draft / ${WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH} balanced / ${WEBGL3D_MAX_INSTANCES_PER_MESH} master).`,
              });
            }
          }
        } else {
          out.push({
            severity: 'warning',
            path: `${mPath}.instances`,
            code: 'WEBGL3D_INVALID_INSTANCES',
            message: `instances at ${mPath}.instances must be a transform array, { items, motion? }, or scatter object.`,
          });
        }
      }

      if (
        m.cullDistance !== undefined &&
        (!isFiniteNum(m.cullDistance) ||
          m.cullDistance < WEBGL3D_CULL_DIST_MIN ||
          m.cullDistance > WEBGL3D_CULL_DIST_MAX)
      ) {
        out.push({
          severity: 'warning',
          path: `${mPath}.cullDistance`,
          code: 'WEBGL3D_CULL_DIST_RANGE',
          message: `cullDistance (${String(m.cullDistance)}) clamped to ${WEBGL3D_CULL_DIST_MIN}..${WEBGL3D_CULL_DIST_MAX}.`,
        });
      }

      // Batch 8: Optional Local Asset Vault `.GLB` reference & generic customizers (graceful fallback)
      if (m.vaultAssetId !== undefined) {
        if (typeof m.vaultAssetId !== 'string' || !m.vaultAssetId.trim()) {
          out.push({
            severity: 'warning',
            path: `${mPath}.vaultAssetId`,
            code: 'WEBGL3D_VAULT_ASSET_FALLBACK',
            message: `Empty or invalid vaultAssetId at ${mPath}.vaultAssetId; gracefully falling back.`,
          });
        } else if (m.instances !== undefined && m.instances !== null) {
          out.push({
            severity: 'warning',
            path: `${mPath}.instances`,
            code: 'WEBGL3D_GLB_INSTANCE_GUARD',
            message: `Instanced Vault asset "${m.vaultAssetId.trim()}" enforces a <= ${GLB_INSTANCE_MAX_TRIS.toLocaleString()}-triangle guard at runtime.`,
          });
        }
      }
      if (m.animationClip !== undefined) {
        if (!isPlainObject(m.animationClip) || typeof m.animationClip.name !== 'string' || !m.animationClip.name.trim()) {
          out.push({
            severity: 'warning',
            path: `${mPath}.animationClip`,
            code: 'WEBGL3D_INVALID_ANIMATION_CLIP',
            message: `animationClip at ${mPath}.animationClip requires a non-empty string "name".`,
          });
        } else if (
          m.animationClip.timeScale !== undefined &&
          (!isFiniteNum(m.animationClip.timeScale) || m.animationClip.timeScale < -8 || m.animationClip.timeScale > 8)
        ) {
          out.push({
            severity: 'warning',
            path: `${mPath}.animationClip.timeScale`,
            code: 'WEBGL3D_RANGE_CLAMP',
            message: `animationClip.timeScale (${String(m.animationClip.timeScale)}) clamped to -8..8 (negative = reverse playback).`,
          });
        }
      }
      if (isPlainObject(m.boneOverrides) && Object.keys(m.boneOverrides).length > GLB_MAX_BONE_OVERRIDES) {
        out.push({
          severity: 'warning',
          path: `${mPath}.boneOverrides`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `boneOverrides exceeds cap of ${GLB_MAX_BONE_OVERRIDES}; extras are ignored.`,
        });
      }
      if (isPlainObject(m.morphOverrides)) {
        const mEntries = Object.entries(m.morphOverrides);
        if (mEntries.length > GLB_MAX_MORPH_OVERRIDES) {
          out.push({
            severity: 'warning',
            path: `${mPath}.morphOverrides`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `morphOverrides exceeds cap of ${GLB_MAX_MORPH_OVERRIDES}; extras are ignored.`,
          });
        }
        for (const [mk, mv] of mEntries.slice(0, GLB_MAX_MORPH_OVERRIDES)) {
          if (isPlainObject(mv) && mv.audioDrive !== undefined) {
            validateAudioDriveField(mv.audioDrive, `${mPath}.morphOverrides.${mk}.audioDrive`, out);
          }
        }
      }
      if (Array.isArray(m.hideNodes) && m.hideNodes.length > GLB_MAX_HIDE_NODES) {
        out.push({
          severity: 'warning',
          path: `${mPath}.hideNodes`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `hideNodes exceeds cap of ${GLB_MAX_HIDE_NODES}; extras are ignored.`,
        });
      }
      if (Array.isArray(m.attachToBone)) {
        if (m.attachToBone.length > GLB_MAX_ATTACHMENTS) {
          out.push({
            severity: 'warning',
            path: `${mPath}.attachToBone`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `attachToBone exceeds cap of ${GLB_MAX_ATTACHMENTS}; extras are ignored.`,
          });
        }
        for (let ai = 0; ai < Math.min(m.attachToBone.length, GLB_MAX_ATTACHMENTS); ai++) {
          const att = m.attachToBone[ai];
          if (!isPlainObject(att) || typeof att.boneName !== 'string' || !att.boneName.trim() || (!att.meshId && !att.vaultAssetId)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.attachToBone[${ai}]`,
              code: 'WEBGL3D_INVALID_ATTACHMENT',
              message: `attachToBone[${ai}] requires boneName and either meshId or vaultAssetId.`,
            });
          }
        }
      }

      // Phase 5C + Batch 1: Static mergeGroup & mergeStatic tracking
      if (isMeshEligibleForStaticMerge(m) && materialIds.has((m.materialId as string).trim())) {
        const gKey = `${(m.mergeGroup as string).trim()}::${(m.materialId as string).trim()}`;
        mergeGroupCounts.set(gKey, (mergeGroupCounts.get(gKey) ?? 0) + 1);
      }
      if (m.kind !== 'group' && m.visible !== false) {
        if (
          isMeshEligibleForStaticMerge(m, {
            allowAutoMerge,
            excludedIds: dynamicExcludedIds,
          }) &&
          materialIds.has((m.materialId as string).trim())
        ) {
          const bKey = buildStaticMergeBucketKey(m);
          staticBatchBucketCounts.set(bKey, (staticBatchBucketCounts.get(bKey) ?? 0) + 1);
        } else {
          unmergedDrawCalls += 1;
        }
      }

      // Parent link & cycle checks
      if (typeof m.parentId === 'string' && m.parentId.trim()) {
        const pid = m.parentId.trim();
        if (typeof m.id === 'string' && pid === m.id.trim()) {
          out.push({
            severity: 'error',
            path: `${mPath}.parentId`,
            code: 'WEBGL3D_SELF_PARENT',
            message: `Mesh "${pid}" cannot parent itself (${mPath}.parentId); attached to root instead.`,
          });
        } else if (!meshIds.has(pid)) {
          out.push({
            severity: 'error',
            path: `${mPath}.parentId`,
            code: 'WEBGL3D_ORPHAN_PARENT',
            message: `Mesh ${mPath} references missing parentId "${pid}"; attached to root instead.`,
          });
        } else {
          // Walk ancestors for cycle or > 16 depth
          const visited = new Set<number>([i]);
          let cur: number | undefined = meshIds.get(pid);
          let depth = 1;
          while (cur !== undefined) {
            if (visited.has(cur)) {
              out.push({
                severity: 'error',
                path: `${mPath}.parentId`,
                code: 'WEBGL3D_PARENT_CYCLE',
                message: `Cyclic parentId chain detected at ${mPath}.parentId ("${pid}"); detached to root.`,
              });
              break;
            }
            visited.add(cur);
            const curMesh = rawCfg.meshes[cur];
            const nextPid = isPlainObject(curMesh) && typeof curMesh.parentId === 'string'
              ? curMesh.parentId.trim()
              : '';
            if (!nextPid || !meshIds.has(nextPid)) break;
            depth += 1;
            if (depth > 16) {
              out.push({
                severity: 'warning',
                path: `${mPath}.parentId`,
                code: 'WEBGL3D_RIG_DEPTH_EXCEEDED',
                message: `Hierarchy depth exceeds limit of 16 at ${mPath}; deeper node detached to root.`,
              });
              break;
            }
            cur = meshIds.get(nextPid);
          }
        }
      }
    }

    if (cameraTargetMeshIdToCheck && !meshIds.has(cameraTargetMeshIdToCheck)) {
      out.push({
        severity: 'warning',
        path: cameraTargetMeshIdPath,
        code: 'WEBGL3D_MISSING_CAMERA_TARGET',
        message: `camera targetMeshId "${cameraTargetMeshIdToCheck}" does not match any mesh id; falling back to camera.target.`,
      });
    }
    if (cameraLookAtMeshIdToCheck && !meshIds.has(cameraLookAtMeshIdToCheck)) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.camera.lookAtMeshId`,
        code: 'WEBGL3D_MISSING_CAMERA_TARGET',
        message: `camera.lookAtMeshId "${cameraLookAtMeshIdToCheck}" does not match any mesh id; falling back to default look-at.`,
      });
    } else if (cameraLookAtMeshIdToCheck && meshIds.has(cameraLookAtMeshIdToCheck)) {
      // QA Bug #5 guard: warn if turning camera.lookAtMeshId clips other foreground meshes off-screen in portrait/narrow views
      const parsePos = (rawPos: unknown, fallback: [number, number, number]): [number, number, number] => {
        if (Array.isArray(rawPos) && rawPos.length >= 3) {
          return [
            isFiniteNum(rawPos[0]) ? rawPos[0] : fallback[0],
            isFiniteNum(rawPos[1]) ? rawPos[1] : fallback[1],
            isFiniteNum(rawPos[2]) ? rawPos[2] : fallback[2],
          ];
        }
        if (isPlainObject(rawPos)) {
          return [
            isFiniteNum(rawPos.x) ? rawPos.x : fallback[0],
            isFiniteNum(rawPos.y) ? rawPos.y : fallback[1],
            isFiniteNum(rawPos.z) ? rawPos.z : fallback[2],
          ];
        }
        return fallback;
      };
      const targetIdx = meshIds.get(cameraLookAtMeshIdToCheck)!;
      const targetRaw = rawCfg.meshes[targetIdx];
      const tgtPos = parsePos(isPlainObject(targetRaw) ? targetRaw.position : undefined, [0, 0, 0]);
      const rawCam = isPlainObject(rawCfg.camera) ? rawCfg.camera : null;
      const camPos = parsePos(rawCam?.position, [0, 2.4, 7.5]);
      const fovDeg = rawCam && isFiniteNum(rawCam.fov) ? Math.min(95, Math.max(18, rawCam.fov)) : 45;
      const ar =
        opts?.aspectRatio === '16:9'
          ? 16 / 9
          : opts?.aspectRatio === '1:1'
            ? 1
            : opts?.aspectRatio === '4:5'
              ? 4 / 5
              : 9 / 16;
      const fx = tgtPos[0] - camPos[0];
      const fy = tgtPos[1] - camPos[1];
      const fz = tgtPos[2] - camPos[2];
      const fLen = Math.hypot(fx, fy, fz);
      if (fLen > 1e-4) {
        const invF = 1 / fLen;
        const nfx = fx * invF;
        const nfy = fy * invF;
        const nfz = fz * invF;
        // right = normalize(cross(forward, up(0,1,0))) = normalize(-nfz, 0, nfx)
        const rx = -nfz;
        const rz = nfx;
        const rLen = Math.hypot(rx, rz);
        if (rLen > 1e-4) {
          const nrx = rx / rLen;
          const nrz = rz / rLen;
          const tanHalfV = Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
          const clippedIds: string[] = [];
          for (let i = 0; i < meshLimit; i++) {
            if (i === targetIdx) continue;
            const m = rawCfg.meshes[i];
            if (!isPlainObject(m) || m.kind === 'group' || m.visible === false || typeof m.parentId === 'string') continue;
            const mp = parsePos(m.position, [0, 0, 0]);
            const dx = mp[0] - camPos[0];
            const dy = mp[1] - camPos[1];
            const dz = mp[2] - camPos[2];
            const depth = dx * nfx + dy * nfy + dz * nfz;
            if (depth <= 0.2) continue;
            const horizOff = Math.abs(dx * nrx + dz * nrz);
            const halfW = tanHalfV * ar * depth;
            if (horizOff > halfW + 0.15) {
              clippedIds.push(typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `meshes[${i}]`);
            }
          }
          if (clippedIds.length > 0) {
            out.push({
              severity: 'warning',
              path: `${cfgPath}.camera.lookAtMeshId`,
              code: 'WEBGL3D_LOOKAT_FRUSTUM_CLIP',
              message: `camera.lookAtMeshId="${cameraLookAtMeshIdToCheck}" aims off-center (${opts?.aspectRatio || '9:16'}), placing ${clippedIds.slice(0, 3).join(', ')} outside the horizontal frustum; widen camera.fov, increase camera.position.z, or set worldAnchors[].hideWhenOffScreen: true.`,
            });
          }
        }
      }
    }
    if (contactShadowFollowId && !meshIds.has(contactShadowFollowId)) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.contactShadow.followMeshId`,
        code: 'WEBGL3D_MISSING_SHADOW_TARGET',
        message: `contactShadow.followMeshId "${contactShadowFollowId}" does not match any mesh id; shadow will stay static.`,
      });
    }

    let mergedGroupCount = 0;
    for (const [gKey, cnt] of mergeGroupCounts.entries()) {
      if (cnt >= 2) {
        mergedGroupCount += 1;
        if (cnt > WEBGL3D_MAX_MERGE_GROUP_SIZE) {
          out.push({
            severity: 'warning',
            path: `${cfgPath}.meshes`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `mergeGroup "${gKey}" has ${cnt} static siblings (max ${WEBGL3D_MAX_MERGE_GROUP_SIZE}/batch); extra siblings render separately.`,
          });
        }
      }
    }

    let postMergeDrawCalls = unmergedDrawCalls;
    for (const cnt of staticBatchBucketCounts.values()) {
      const fullBatches = Math.floor(cnt / WEBGL3D_MAX_MERGE_GROUP_SIZE);
      const rem = cnt % WEBGL3D_MAX_MERGE_GROUP_SIZE;
      postMergeDrawCalls += fullBatches + (rem >= 2 ? 1 : rem);
    }
    if (postMergeDrawCalls > postMergeDrawCap) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.meshes`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `Estimated post-merge active draw calls (${postMergeDrawCalls}) exceed mobile guard of ${postMergeDrawCap}; reduce unmergeable meshes or enable mergeStatic.`,
      });
    }

    if (statsAcc) {
      statsAcc.maxOutlines = Math.max(statsAcc.maxOutlines, outlineCount);
      statsAcc.maxCanvasMaps = Math.max(statsAcc.maxCanvasMaps, counters.canvasMaps);
      statsAcc.logicalCanvasMaps = Math.max(statsAcc.logicalCanvasMaps ?? 0, counters.logicalCanvasMaps);
      statsAcc.maxEmissiveRims = Math.max(statsAcc.maxEmissiveRims ?? 0, counters.emissiveRims);
      statsAcc.maxWaterShaders = Math.max(statsAcc.maxWaterShaders, waterCount);
      statsAcc.maxClothShaders = Math.max(statsAcc.maxClothShaders, clothCount);
      statsAcc.maxSpringNodes = Math.max(statsAcc.maxSpringNodes, springCount);
      statsAcc.trailRibbonCount = Math.max(statsAcc.trailRibbonCount ?? 0, trailCount);
      statsAcc.instancedMeshCount = Math.max(statsAcc.instancedMeshCount ?? 0, instancedMeshCount);
      statsAcc.mergedGroupCount = Math.max(statsAcc.mergedGroupCount ?? 0, mergedGroupCount);
      statsAcc.atlasCount = Math.max(statsAcc.atlasCount ?? 0, counters.atlasIds.size);
      statsAcc.clipPlaneCount = Math.max(statsAcc.clipPlaneCount ?? 0, totalClipPlaneCount);
      statsAcc.variableTubeCount = Math.max(statsAcc.variableTubeCount ?? 0, variableTubeCount);
      statsAcc.terrainCount = Math.max(statsAcc.terrainCount ?? 0, terrainCount);
      statsAcc.ribbonCount = Math.max(statsAcc.ribbonCount ?? 0, ribbonCount);
      statsAcc.worldAnchorCount = Math.max(statsAcc.worldAnchorCount ?? 0, worldAnchorCount);
      statsAcc.sharedWorldCount = (statsAcc.sharedWorldCount ?? 0) + sharedWorldActive;
      statsAcc.animatedInstancedCount = Math.max(statsAcc.animatedInstancedCount ?? 0, animatedInstancedCount);
      statsAcc.postMergeDrawCalls = Math.max(statsAcc.postMergeDrawCalls ?? 0, postMergeDrawCalls);
      if (
        outlineCount > 24 ||
        counters.canvasMaps > tierCaps.maxCanvasMapsGpu ||
        counters.logicalCanvasMaps > tierCaps.maxLogicalCanvasMaps ||
        counters.emissiveRims > WEBGL3D_MAX_EMISSIVE_RIMS ||
        waterCount > tierCaps.maxWaterShaders ||
        clothCount > tierCaps.maxClothShaders ||
        springCount > 24 ||
        trailCount > WEBGL3D_MAX_TRAIL_RIBBONS ||
        instancedMeshCount > tierCaps.maxInstancedMeshes ||
        animatedInstancedCount > tierCaps.maxAnimatedInstancedMeshes ||
        postMergeDrawCalls > postMergeDrawCap ||
        totalClipPlaneCount > WEBGL3D_MAX_SHOT_CLIP_PLANES ||
        worldAnchorCount > tierCaps.maxWorldAnchors
      ) {
        statsAcc.hasCapOverflow = true;
      }
    }

    if (fogEnabled && fogDensity > 0.05 && fogMax >= 0.99 && hasDistantFogSusceptibleMesh) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.volumetricFog`,
        code: 'WEBGL3D_FOG_WASHOUT_RISK',
        message: `volumetricFog.density=${fogDensity} with distant meshes (|z| >= 15) may wash out background silhouettes; set maxFog (e.g. 0.45), near, or fog: false on skyline meshes.`,
      });
    }
  } else if (statsAcc) {
    statsAcc.maxCanvasMaps = Math.max(statsAcc.maxCanvasMaps, counters.canvasMaps);
    statsAcc.logicalCanvasMaps = Math.max(statsAcc.logicalCanvasMaps ?? 0, counters.logicalCanvasMaps);
    statsAcc.maxEmissiveRims = Math.max(statsAcc.maxEmissiveRims ?? 0, counters.emissiveRims);
    statsAcc.atlasCount = Math.max(statsAcc.atlasCount ?? 0, counters.atlasIds.size);
    statsAcc.clipPlaneCount = Math.max(statsAcc.clipPlaneCount ?? 0, totalClipPlaneCount);
    statsAcc.worldAnchorCount = Math.max(statsAcc.worldAnchorCount ?? 0, worldAnchorCount);
    statsAcc.sharedWorldCount = (statsAcc.sharedWorldCount ?? 0) + sharedWorldActive;
    if (
      counters.canvasMaps > tierCaps.maxCanvasMapsGpu ||
      counters.logicalCanvasMaps > tierCaps.maxLogicalCanvasMaps ||
      counters.emissiveRims > WEBGL3D_MAX_EMISSIVE_RIMS ||
      totalClipPlaneCount > WEBGL3D_MAX_SHOT_CLIP_PLANES ||
      worldAnchorCount > tierCaps.maxWorldAnchors
    ) {
      statsAcc.hasCapOverflow = true;
    }
  }
}
