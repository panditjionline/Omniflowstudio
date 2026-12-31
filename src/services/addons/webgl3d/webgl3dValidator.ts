/**
 * OmniFlow Phase 3 Helper: Strict Pure-TypeScript `webgl3d` / `scene3d` Validator
 *
 * - ZERO `three` runtime or type imports (safe for pure validator & 2D bundles).
 * - Non-blocking diagnostics (`error` | `warning`) with transparent field paths
 *   to eliminate silent drops on `webgl3d` scenes.
 */

export interface Webgl3dValidationDiagnostic {
  severity: 'error' | 'warning';
  path: string;
  code: string;
  message: string;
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
  counters: { canvasMaps: number },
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
      counters.canvasMaps += 1;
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
    }
  }
}

/**
 * Pure validator for a shot's `webgl3d` / `scene3d` descriptor.
 * Flags typos, missing `materialId`, broken/cyclic `parentId`, cap overflows,
 * and heavy fog washout risks without mutating legacy blueprints.
 */
export function validateWebgl3dShotConfig(
  rawCfg: unknown,
  cfgPath: string,
  out: Webgl3dValidationDiagnostic[],
): void {
  if (!isPlainObject(rawCfg)) {
    out.push({
      severity: 'error',
      path: cfgPath,
      code: 'WEBGL3D_INVALID_CONFIG',
      message: `${cfgPath} must be a JSON object.`,
    });
    return;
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

  if (isPlainObject(rawCfg.camera)) {
    validateVec3Field(rawCfg.camera.position, `${cfgPath}.camera.position`, out);
    validateVec3Field(rawCfg.camera.target, `${cfgPath}.camera.target`, out);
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

  // Materials
  const materialIds = new Set<string>();
  const counters = { canvasMaps: 0 };
  if (Array.isArray(rawCfg.materials)) {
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
    }
  }

  // Meshes & hierarchy
  if (Array.isArray(rawCfg.meshes)) {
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
        const extrudePts = Array.isArray(m.outlinePoints)
          ? m.outlinePoints
          : Array.isArray(m.outline)
            ? m.outline
            : null;
        const extrudeField = Array.isArray(m.outlinePoints) ? 'outlinePoints' : 'outline';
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

    if (fogEnabled && fogDensity > 0.05 && fogMax >= 0.99 && hasDistantFogSusceptibleMesh) {
      out.push({
        severity: 'warning',
        path: `${cfgPath}.volumetricFog`,
        code: 'WEBGL3D_FOG_WASHOUT_RISK',
        message: `volumetricFog.density=${fogDensity} with distant meshes (|z| >= 15) may wash out background silhouettes; set maxFog (e.g. 0.45), near, or fog: false on skyline meshes.`,
      });
    }
  }
}
