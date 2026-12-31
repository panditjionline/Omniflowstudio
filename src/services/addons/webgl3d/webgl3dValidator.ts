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
  WEBGL3D_PARTICLE_PRESETS,
} from './phase4FxAndRig';
import {
  isMeshEligibleForStaticMerge,
  WEBGL3D_MAX_INSTANCED_MESHES,
  WEBGL3D_MAX_INSTANCES_PER_MESH,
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

export interface Webgl3dValidationDiagnostic {
  severity: 'error' | 'warning';
  path: string;
  code: string;
  message: string;
}

export interface Webgl3dHealthStats {
  webgl3dShotCount: number;
  maxMeshes: number;
  meshCap: 64;
  maxOutlines: number;
  outlineCap: 24;
  maxCanvasMaps: number;
  canvasMapCap: 8;
  maxLights: number;
  lightCap: 6;
  maxMaterials: number;
  materialCap: 24;
  maxWaterShaders: number;
  waterShaderCap: 2;
  maxClothShaders: number;
  clothShaderCap: 8;
  maxSpringNodes: number;
  springNodeCap: 24;
  maxGodRays?: number;
  godRayCap?: 6;
  maxEmissiveRims?: number;
  emissiveRimCap?: 16;
  activeMood?: string | null;
  qualityMode?: string | null;
  bloomEnabled?: boolean;
  layerOrder?: string | null;
  depthMode?: string | null;
  particleSystemCount?: number;
  trailRibbonCount?: number;
  hasFootLock?: boolean;
  hasExpressionTrack?: boolean;
  instancedMeshCount?: number;
  mergedGroupCount?: number;
  atlasCount?: number;
  wordTriggerCount?: number;
  clipPlaneCount?: number;
  variableTubeCount?: number;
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
    canvasMapCap: 8,
    maxLights: 0,
    lightCap: 6,
    maxMaterials: 0,
    materialCap: 24,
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
    bloomEnabled: false,
    layerOrder: null,
    depthMode: null,
    particleSystemCount: 0,
    trailRibbonCount: 0,
    hasFootLock: false,
    hasExpressionTrack: false,
    instancedMeshCount: 0,
    mergedGroupCount: 0,
    atlasCount: 0,
    wordTriggerCount: 0,
    clipPlaneCount: 0,
    variableTubeCount: 0,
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
const VALID_FOOTLOCK_MODE_SET = new Set<string>(WEBGL3D_FOOTLOCK_MODES);
const VALID_EXPRESSION_PRESET_SET = new Set<string>(WEBGL3D_EXPRESSION_PRESETS);
const VALID_EXPRESSION_ROLE_SET = new Set<string>(WEBGL3D_EXPRESSION_ROLES);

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

function validateMaterialSpec(
  mat: unknown,
  matPath: string,
  out: Webgl3dValidationDiagnostic[],
  counters: { canvasMaps: number; emissiveRims: number; atlasIds: Set<string> },
): void {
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
  if (mat.emissiveRim !== undefined && mat.emissiveRim !== false) {
    if (mat.emissiveRim === true) {
      counters.emissiveRims += 1;
    } else if (isPlainObject(mat.emissiveRim)) {
      validateHex6Field(mat.emissiveRim.color, `${matPath}.emissiveRim.color`, out);
      if (mat.emissiveRim.enabled !== false) {
        counters.emissiveRims += 1;
      }
    }
    if (counters.emissiveRims > WEBGL3D_MAX_EMISSIVE_RIMS) {
      out.push({
        severity: 'warning',
        path: `${matPath}.emissiveRim`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `emissiveRim count exceeds mobile cap of ${WEBGL3D_MAX_EMISSIVE_RIMS} per shot; extras are skipped.`,
      });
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
      if (rawAtlasId) {
        if (!counters.atlasIds.has(rawAtlasId)) {
          counters.atlasIds.add(rawAtlasId);
          counters.canvasMaps += 1;
        }
      } else {
        counters.canvasMaps += 1;
      }
      if (counters.canvasMaps > 8) {
        out.push({
          severity: 'warning',
          path: `${matPath}.canvasMap`,
          code: 'WEBGL3D_CAP_EXCEEDED',
          message: `canvasMap count exceeds mobile cap of 8 per shot; extras are skipped.`,
        });
      }
      if (isFiniteNum(mat.canvasMap.size) && (mat.canvasMap.size < 128 || mat.canvasMap.size > 512)) {
        out.push({
          severity: 'warning',
          path: `${matPath}.canvasMap.size`,
          code: 'WEBGL3D_CANVAS_SIZE_RANGE',
          message: `canvasMap.size (${mat.canvasMap.size}) clamped to mobile bounds 128..512.`,
        });
      }
      if (!Array.isArray(mat.canvasMap.layers) || mat.canvasMap.layers.length === 0) {
        out.push({
          severity: 'warning',
          path: `${matPath}.canvasMap.layers`,
          code: 'WEBGL3D_EMPTY_CANVAS_LAYERS',
          message: `canvasMap has empty layers[] and will not render a texture.`,
        });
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

  if (
    rawCfg.resolutionScale !== undefined &&
    (!isFiniteNum(rawCfg.resolutionScale) ||
      rawCfg.resolutionScale < 0.4 ||
      rawCfg.resolutionScale > 0.75)
  ) {
    out.push({
      severity: 'warning',
      path: `${cfgPath}.resolutionScale`,
      code: 'WEBGL3D_RESOLUTION_CLAMPED',
      message: `resolutionScale (${String(rawCfg.resolutionScale)}) clamped to 0.4..0.75 for 60fps mobile export.`,
    });
  }

  validateHex6Field(rawCfg.backgroundColor, `${cfgPath}.backgroundColor`, out);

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
  if (rawCfg.quality !== undefined) {
    const qKey = typeof rawCfg.quality === 'string' ? rawCfg.quality.trim().toLowerCase() : '';
    if (!VALID_QUALITY_SET.has(qKey)) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.quality`,
        code: 'WEBGL3D_UNKNOWN_QUALITY',
        message: `Unknown quality "${String(rawCfg.quality)}" at ${cfgPath}.quality (valid: ${WEBGL3D_QUALITY_MODES.join(', ')}).`,
      });
    } else if (statsAcc && !statsAcc.qualityMode) {
      statsAcc.qualityMode = qKey;
    }
  }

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
      if (rawCfg.bloom.enabled !== false && statsAcc) {
        statsAcc.bloomEnabled = true;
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
    if (pList.length > WEBGL3D_MAX_PARTICLE_SYSTEMS) {
      if (statsAcc) statsAcc.hasCapOverflow = true;
      out.push({
        severity: 'warning',
        path: `${cfgPath}.${particleField}`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `${particleField} count (${pList.length}) exceeds cap of ${WEBGL3D_MAX_PARTICLE_SYSTEMS}; extras are skipped.`,
      });
    }
    let activeP = 0;
    for (let pi = 0; pi < Math.min(pList.length, WEBGL3D_MAX_PARTICLE_SYSTEMS); pi++) {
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
        if (isFiniteNum(pItem.count) && pItem.count > WEBGL3D_MAX_PARTICLES_PER_SYSTEM) {
          out.push({
            severity: 'warning',
            path: `${pPath}.count`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `particle count (${pItem.count}) clamped to ${WEBGL3D_MAX_PARTICLES_PER_SYSTEM} for 60fps mobile export.`,
          });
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
    if (rawCfg.camera.shake !== undefined) {
      validateShakeSpec(rawCfg.camera.shake, `${cfgPath}.camera.shake`);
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
  }

  if (isPlainObject(rawCfg.hdriSky)) {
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

  // Materials
  const materialIds = new Set<string>();
  const counters = { canvasMaps: 0, emissiveRims: 0, atlasIds: new Set<string>() };
  if (Array.isArray(rawCfg.materials)) {
    if (statsAcc) {
      statsAcc.maxMaterials = Math.max(statsAcc.maxMaterials, rawCfg.materials.length);
      if (rawCfg.materials.length > 24) statsAcc.hasCapOverflow = true;
    }
    if (rawCfg.materials.length > 24) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.materials`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `materials[] length (${rawCfg.materials.length}) exceeds cap of 24; extra entries are ignored.`,
      });
    }
    const matLimit = Math.min(rawCfg.materials.length, 24);
    for (let i = 0; i < matLimit; i++) {
      const m = rawCfg.materials[i];
      validateMaterialSpec(m, `${cfgPath}.materials[${i}]`, out, counters);
      if (isPlainObject(m) && typeof m.id === 'string' && m.id.trim()) {
        materialIds.add(m.id.trim());
      }
    }
  }

  // Lights
  if (Array.isArray(rawCfg.lights)) {
    if (statsAcc) {
      statsAcc.maxLights = Math.max(statsAcc.maxLights, rawCfg.lights.length);
      if (rawCfg.lights.length > 6) statsAcc.hasCapOverflow = true;
    }
    if (rawCfg.lights.length > 6) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.lights`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `lights[] length (${rawCfg.lights.length}) exceeds cap of 6; extra lights are ignored.`,
      });
    }
    const lLimit = Math.min(rawCfg.lights.length, 6);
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
    }
  }

  // Meshes & hierarchy
  if (Array.isArray(rawCfg.meshes)) {
    if (statsAcc) {
      statsAcc.maxMeshes = Math.max(statsAcc.maxMeshes, rawCfg.meshes.length);
      if (rawCfg.meshes.length > 64) statsAcc.hasCapOverflow = true;
    }
    if (rawCfg.meshes.length > 64) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.meshes`,
        code: 'WEBGL3D_CAP_EXCEEDED',
        message: `meshes[] length (${rawCfg.meshes.length}) exceeds mobile cap of 64; extra meshes are dropped.`,
      });
    }

    const meshIds = new Map<string, number>();
    const meshLimit = Math.min(rawCfg.meshes.length, 64);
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
    const mergeGroupCounts = new Map<string, number>();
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
        validateMaterialSpec(m.material, `${mPath}.material`, out, counters);
      }
      if (m.emissiveRim !== undefined && m.emissiveRim !== false) {
        if (m.emissiveRim === true) {
          counters.emissiveRims += 1;
        } else if (isPlainObject(m.emissiveRim)) {
          validateHex6Field(m.emissiveRim.color, `${mPath}.emissiveRim.color`, out);
          if (m.emissiveRim.enabled !== false) {
            counters.emissiveRims += 1;
          }
        }
        if (counters.emissiveRims > WEBGL3D_MAX_EMISSIVE_RIMS) {
          out.push({
            severity: 'warning',
            path: `${mPath}.emissiveRim`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `emissiveRim count exceeds mobile cap of ${WEBGL3D_MAX_EMISSIVE_RIMS} per shot; extras are skipped.`,
          });
        }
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
        if (clothCount > 8) {
          out.push({
            severity: 'warning',
            path: `${mPath}.clothWave`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `clothWave count exceeds mobile cap of 8 shaders; extra cloth waves are disabled.`,
          });
        }
      }

      if (m.waterShader === true || (isPlainObject(m.waterShader) && m.waterShader.enabled !== false)) {
        waterCount += 1;
        if (waterCount > 2) {
          out.push({
            severity: 'warning',
            path: `${mPath}.waterShader`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `waterShader count exceeds mobile cap of 2 shaders; extra water meshes fall back to standard material.`,
          });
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

      // Phase 5C: InstancedMesh validation
      if (m.instances !== undefined && m.instances !== null) {
        instancedMeshCount += 1;
        if (instancedMeshCount > WEBGL3D_MAX_INSTANCED_MESHES) {
          out.push({
            severity: 'warning',
            path: `${mPath}.instances`,
            code: 'WEBGL3D_CAP_EXCEEDED',
            message: `instancedMesh count exceeds mobile cap of ${WEBGL3D_MAX_INSTANCED_MESHES} per shot; extra instanced groups render as single meshes.`,
          });
        }
        if (Array.isArray(m.instances)) {
          if (m.instances.length > WEBGL3D_MAX_INSTANCES_PER_MESH) {
            out.push({
              severity: 'warning',
              path: `${mPath}.instances`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `instances[] length (${m.instances.length}) exceeds cap of ${WEBGL3D_MAX_INSTANCES_PER_MESH}; extra instances are dropped.`,
            });
          }
          const lim = Math.min(m.instances.length, WEBGL3D_MAX_INSTANCES_PER_MESH);
          for (let ii = 0; ii < lim; ii++) {
            const inst = m.instances[ii];
            if (isPlainObject(inst) && inst.color !== undefined) {
              validateHex6Field(inst.color, `${mPath}.instances[${ii}].color`, out);
            }
          }
        } else if (isPlainObject(m.instances)) {
          const cnt = m.instances.count;
          if (isFiniteNum(cnt) && (cnt < 1 || cnt > WEBGL3D_MAX_INSTANCES_PER_MESH)) {
            out.push({
              severity: 'warning',
              path: `${mPath}.instances.count`,
              code: 'WEBGL3D_CAP_EXCEEDED',
              message: `instances.count (${cnt}) clamped to 1..${WEBGL3D_MAX_INSTANCES_PER_MESH} (${64} on draft).`,
            });
          }
        } else {
          out.push({
            severity: 'warning',
            path: `${mPath}.instances`,
            code: 'WEBGL3D_INVALID_INSTANCES',
            message: `instances at ${mPath}.instances must be a transform array or scatter object.`,
          });
        }
      }

      // Phase 5C: Static mergeGroup tracking
      if (isMeshEligibleForStaticMerge(m) && materialIds.has((m.materialId as string).trim())) {
        const gKey = `${(m.mergeGroup as string).trim()}::${(m.materialId as string).trim()}`;
        mergeGroupCounts.set(gKey, (mergeGroupCounts.get(gKey) ?? 0) + 1);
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

    if (statsAcc) {
      statsAcc.maxOutlines = Math.max(statsAcc.maxOutlines, outlineCount);
      statsAcc.maxCanvasMaps = Math.max(statsAcc.maxCanvasMaps, counters.canvasMaps);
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
      if (
        outlineCount > 24 ||
        counters.canvasMaps > 8 ||
        counters.emissiveRims > WEBGL3D_MAX_EMISSIVE_RIMS ||
        waterCount > 2 ||
        clothCount > 8 ||
        springCount > 24 ||
        trailCount > WEBGL3D_MAX_TRAIL_RIBBONS ||
        instancedMeshCount > WEBGL3D_MAX_INSTANCED_MESHES ||
        totalClipPlaneCount > WEBGL3D_MAX_SHOT_CLIP_PLANES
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
    statsAcc.maxEmissiveRims = Math.max(statsAcc.maxEmissiveRims ?? 0, counters.emissiveRims);
    statsAcc.atlasCount = Math.max(statsAcc.atlasCount ?? 0, counters.atlasIds.size);
    statsAcc.clipPlaneCount = Math.max(statsAcc.clipPlaneCount ?? 0, totalClipPlaneCount);
    if (
      counters.canvasMaps > 8 ||
      counters.emissiveRims > WEBGL3D_MAX_EMISSIVE_RIMS ||
      totalClipPlaneCount > WEBGL3D_MAX_SHOT_CLIP_PLANES
    ) {
      statsAcc.hasCapOverflow = true;
    }
  }
}
