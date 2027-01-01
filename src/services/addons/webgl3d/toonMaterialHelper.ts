/**
 * OmniFlow Phase 1 Opt-In Helper: Cel-Shading (`MeshToonMaterial`) + Single-Pass
 * Inverted-Hull Outlines (`THREE.BackSide`) with Smooth Averaged Normals.
 *
 * Strictly opt-in (`material.shaderMode: "toon"`, `mesh.outline`).
 * Zero top-level runtime `three` import (`import type` only).
 */

import type * as ThreeNS from 'three';

export const WEBGL3D_MAX_OUTLINE_MESHES = 24;
export const WEBGL3D_MIN_TOON_STEPS = 2;
export const WEBGL3D_MAX_TOON_STEPS = 5;

export interface Webgl3dOutlineSpec {
  enabled?: boolean;
  color?: string;
  thickness?: number;
}

export interface NormalizedWebgl3dOutline {
  enabled: boolean;
  color: string;
  thickness: number;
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

export function normalizeWebgl3dOutline(
  raw: boolean | Webgl3dOutlineSpec | undefined,
): NormalizedWebgl3dOutline {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  return {
    enabled,
    color: sanitizeHex(obj?.color, '#111827'),
    thickness: clamp(isFiniteNum(obj?.thickness) ? obj!.thickness! : 0.03, 0.002, 0.25),
  };
}

/**
 * Generates quantized luminance stops (0..255) for `THREE.DataTexture` `gradientMap`.
 */
export function normalizeToonGradientStops(
  toonSteps?: number,
  toonBands?: ReadonlyArray<number>,
): Uint8Array {
  if (Array.isArray(toonBands) && toonBands.length >= 2) {
    const count = Math.min(toonBands.length, 8);
    const arr = new Uint8Array(count);
    const isNormalized = toonBands.every((v) => isFiniteNum(v) && v >= 0 && v <= 1.0001);
    for (let i = 0; i < count; i++) {
      const raw = isFiniteNum(toonBands[i]) ? toonBands[i] : i / Math.max(1, count - 1);
      const byteVal = isNormalized ? Math.round(clamp(raw, 0, 1) * 255) : Math.round(clamp(raw, 0, 255));
      arr[i] = byteVal;
    }
    arr.sort();
    return arr;
  }

  const steps = clamp(
    isFiniteNum(toonSteps) ? Math.round(toonSteps) : 3,
    WEBGL3D_MIN_TOON_STEPS,
    WEBGL3D_MAX_TOON_STEPS,
  );
  const out = new Uint8Array(steps);
  if (steps === 2) {
    out[0] = 110;
    out[1] = 255;
  } else if (steps === 3) {
    out[0] = 84;
    out[1] = 178;
    out[2] = 255;
  } else {
    for (let i = 0; i < steps; i++) {
      out[i] = Math.round(68 + (i / (steps - 1)) * (255 - 68));
    }
  }
  return out;
}

export function buildToonGradientTexture(
  THREE: typeof ThreeNS,
  toonSteps: number | undefined,
  toonBands: ReadonlyArray<number> | undefined,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.DataTexture {
  const stops = normalizeToonGradientStops(toonSteps, toonBands);
  // 4-byte RGBA avoids WebGL1/alignment quirks on older mobile drivers while matching RedFormat luminance
  const rgba = new Uint8Array(stops.length * 4);
  for (let i = 0; i < stops.length; i++) {
    const v = stops[i];
    const base = i * 4;
    rgba[base] = v;
    rgba[base + 1] = v;
    rgba[base + 2] = v;
    rgba[base + 3] = 255;
  }
  const tex = new THREE.DataTexture(rgba, stops.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

export interface ToonMaterialBuildInput {
  color: string;
  emissive: string;
  emissiveIntensity: number;
  fog: boolean;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
  side: ThreeNS.Side;
  wireframe: boolean;
  map?: ThreeNS.Texture;
  bumpMap?: ThreeNS.Texture;
  bumpScale?: number;
  displacementMap?: ThreeNS.Texture;
  displacementScale?: number;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
  alphaTest?: number;
  toonSteps?: number;
  toonBands?: ReadonlyArray<number>;
}

export function buildToonMaterial(
  THREE: typeof ThreeNS,
  input: ToonMaterialBuildInput,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.MeshToonMaterial {
  const gradientMap = buildToonGradientTexture(THREE, input.toonSteps, input.toonBands, disposables);
  const mat = new THREE.MeshToonMaterial({
    color: input.color,
    gradientMap,
    emissive: input.emissive,
    emissiveIntensity: input.emissiveIntensity,
    fog: input.fog,
    transparent: input.transparent,
    opacity: input.opacity,
    depthWrite: input.depthWrite,
    side: input.side,
    wireframe: input.wireframe,
    ...(input.map ? { map: input.map } : {}),
    ...(input.bumpMap ? { bumpMap: input.bumpMap, bumpScale: input.bumpScale ?? 0.04 } : {}),
    ...(input.displacementMap
      ? { displacementMap: input.displacementMap, displacementScale: input.displacementScale ?? 0.12 }
      : {}),
    ...(input.polygonOffset
      ? {
          polygonOffset: true,
          polygonOffsetFactor: input.polygonOffsetFactor ?? -2,
          polygonOffsetUnits: input.polygonOffsetUnits ?? -2,
        }
      : {}),
    ...(input.alphaTest && input.alphaTest > 0 ? { alphaTest: input.alphaTest } : {}),
  });
  disposables.push(mat);
  return mat;
}

/**
 * Computes averaged coincident vertex normals into an `aSmoothNormal` attribute
 * on a cloned geometry shell so hard edges (boxes/bevels/extrudes) extrude without gaps.
 */
export function buildSmoothNormalOutlineGeometry(
  THREE: typeof ThreeNS,
  sourceGeom: ThreeNS.BufferGeometry,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.BufferGeometry {
  const geom = sourceGeom.clone();
  const posAttr = geom.getAttribute('position');
  const normAttr = geom.getAttribute('normal');
  if (!posAttr) {
    disposables.push(geom);
    return geom;
  }
  if (!normAttr) {
    geom.computeVertexNormals();
  }
  const activeNorm = geom.getAttribute('normal');
  const count = posAttr.count;
  const smooth = new Float32Array(count * 3);

  if (activeNorm) {
    const accum = new Map<string, [number, number, number]>();
    for (let i = 0; i < count; i++) {
      const key = `${Math.round(posAttr.getX(i) * 10000)}_${Math.round(posAttr.getY(i) * 10000)}_${Math.round(posAttr.getZ(i) * 10000)}`;
      let entry = accum.get(key);
      if (!entry) {
        entry = [0, 0, 0];
        accum.set(key, entry);
      }
      entry[0] += activeNorm.getX(i);
      entry[1] += activeNorm.getY(i);
      entry[2] += activeNorm.getZ(i);
    }
    for (let i = 0; i < count; i++) {
      const key = `${Math.round(posAttr.getX(i) * 10000)}_${Math.round(posAttr.getY(i) * 10000)}_${Math.round(posAttr.getZ(i) * 10000)}`;
      const entry = accum.get(key)!;
      const len = Math.hypot(entry[0], entry[1], entry[2]) || 1;
      const base = i * 3;
      smooth[base] = entry[0] / len;
      smooth[base + 1] = entry[1] / len;
      smooth[base + 2] = entry[2] / len;
    }
  }

  geom.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smooth, 3));
  disposables.push(geom);
  return geom;
}

/**
 * Builds a single-pass `BackSide` inverted-hull outline mesh extruded along averaged normals.
 * Zero post-processing targets; skips automatically when transparent, water, or clothWave is active.
 */
export function buildInvertedHullOutlineMesh(
  THREE: typeof ThreeNS,
  sourceGeom: ThreeNS.BufferGeometry,
  outline: NormalizedWebgl3dOutline,
  skipReasons: { isTransparentOrTranslucent: boolean; isWater: boolean; isCloth: boolean },
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.Mesh | null {
  if (!outline.enabled) return null;
  if (skipReasons.isTransparentOrTranslucent || skipReasons.isWater || skipReasons.isCloth) {
    return null;
  }

  const outlineGeom = buildSmoothNormalOutlineGeometry(THREE, sourceGeom, disposables);
  const outlineMat = new THREE.MeshBasicMaterial({
    color: outline.color,
    side: THREE.BackSide,
    fog: false,
  });
  outlineMat.customProgramCacheKey = () => 'omniflow_outline_hull_v1';
  outlineMat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineThickness = { value: outline.thickness };
    shader.vertexShader =
      `attribute vec3 aSmoothNormal;\nuniform float uOutlineThickness;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 _outN = length(aSmoothNormal) > 0.001 ? normalize(aSmoothNormal) : normalize(normal);
        transformed += _outN * uOutlineThickness;`,
      );
  };
  outlineMat.needsUpdate = true;
  disposables.push(outlineMat);

  const outlineMesh = new THREE.Mesh(outlineGeom, outlineMat);
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  return outlineMesh;
}

export interface FogClampPatchOptions {
  heightFalloff?: number;
  baseY?: number;
}

/**
 * Patches built-in Three.js fog distance, max opacity ceiling (`volumetricFog.near` / `maxFog`),
 * and optional height-exponential attenuation (`volumetricFog.heightFalloff` / `baseY`)
 * ONLY when authored away from legacy defaults (`near > 0 || maxFog < 0.999 || heightFalloff > 0`).
 * Chains cleanly onto existing `onBeforeCompile` hooks (`clothWave`, `surfaceNoise`, etc.).
 */
export function attachFogClampingToMaterial(
  mat: ThreeNS.Material,
  fogNear: number,
  fogMax: number,
  opts?: FogClampPatchOptions,
): void {
  const heightFalloff = isFiniteNum(opts?.heightFalloff) ? clamp(opts!.heightFalloff!, 0, 2) : 0;
  const baseY = isFiniteNum(opts?.baseY) ? clamp(opts!.baseY!, -100, 100) : 0;
  const useHeightFog = heightFalloff > 0.001;
  if (fogNear <= 0.001 && fogMax >= 0.999 && !useHeightFog) return;

  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => {
    const base = typeof prevKey === 'function' ? prevKey.call(mat) : 'std';
    return useHeightFog ? `${base}_fogclamp_hv2` : `${base}_fogclamp_v1`;
  };
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
    shader.uniforms.uFogNearOffset = { value: Math.max(0, fogNear) };
    shader.uniforms.uFogMaxFactor = { value: clamp(fogMax, 0.02, 1) };
    shader.uniforms.uFogHeightFalloff = { value: heightFalloff };
    shader.uniforms.uFogBaseY = { value: baseY };
    if (useHeightFog) {
      if (!shader.vertexShader.includes('vOfFogWorldY')) {
        shader.vertexShader =
          `varying float vOfFogWorldY;\n` +
          shader.vertexShader.replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
            vec4 _ofFogWp = vec4( transformed, 1.0 );
            #ifdef USE_INSTANCING
              _ofFogWp = instanceMatrix * _ofFogWp;
            #endif
            _ofFogWp = modelMatrix * _ofFogWp;
            vOfFogWorldY = _ofFogWp.y;`,
          );
      }
      if (!shader.fragmentShader.includes('vOfFogWorldY')) {
        shader.fragmentShader =
          `varying float vOfFogWorldY;\nuniform float uFogHeightFalloff;\nuniform float uFogBaseY;\n` +
          shader.fragmentShader;
      }
    }
    shader.fragmentShader =
      `uniform float uFogNearOffset;\nuniform float uFogMaxFactor;\n` +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          #ifdef FOG_EXP2
            float _fDist = max(0.0, vFogDepth - uFogNearOffset);
            float fogFactor = 1.0 - exp( - fogDensity * fogDensity * _fDist * _fDist );
          #else
            float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
          #endif
          ${
            useHeightFog
              ? `float _fHeightMul = exp(-max(0.0, vOfFogWorldY - uFogBaseY) * uFogHeightFalloff);
          fogFactor *= _fHeightMul;`
              : ''
          }
          fogFactor = min(clamp(fogFactor, 0.0, 1.0), uFogMaxFactor);
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
        #endif`,
      );
  };
  mat.needsUpdate = true;
}
