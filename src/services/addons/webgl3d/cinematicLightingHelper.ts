/**
 * OmniFlow Phase 2 Three.js Builders for Safe Cinematic Lighting Upgrades:
 * - Soft radial `contactShadow` quad (zero extra shadow-map pass)
 * - Lightweight additive `godRays` sunbeam planes (capped at 6 beams/shot)
 * - Hero highlight / `emissiveRim` Fresnel rim-light shader injection
 * - `RoomEnvironment` procedural IBL generator (zero external HDR assets)
 *
 * Zero top-level runtime `three` import (`import type` only).
 */

import type * as ThreeNS from 'three';
import type {
  NormalizedWebgl3dContactShadow,
  NormalizedWebgl3dEmissiveRim,
  NormalizedWebgl3dGodRays,
  NormalizedWebgl3dSurfaceNoise,
  NormalizedWebgl3dVfxShader,
  NormalizedWebgl3dVolumetricBeam,
} from './cinematicPresets';

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [0, 0, 0];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Generates a soft radial gradient contact-shadow mesh sitting slightly above ground (`y`).
 * Zero extra render passes, mobile 60fps safe.
 */
export function buildContactShadowMesh(
  THREE: typeof ThreeNS,
  spec: NormalizedWebgl3dContactShadow,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.Mesh | null {
  if (!spec.enabled || typeof document === 'undefined') return null;

  const size = 128;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;

  const [r, g, b] = parseHexRgb(spec.color);
  const half = size * 0.5;
  const innerStop = Math.max(0.05, Math.min(0.65, 1 - spec.softness));
  const grad = cctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(innerStop, `rgba(${r},${g},${b},0.72)`);
  grad.addColorStop(Math.min(0.95, innerStop + 0.35), `rgba(${r},${g},${b},0.18)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  cctx.fillStyle = grad;
  cctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const geom = new THREE.PlaneGeometry(spec.radius * 2, spec.radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: spec.opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.position.set(spec.x, spec.y, spec.z);
  mesh.scale.set(spec.scaleX, spec.scaleZ, 1);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;

  disposables.push(tex, geom, mat);
  return mesh;
}

export interface GodRaysRigHandle {
  group: ThreeNS.Group;
  rays: Array<{ mesh: ThreeNS.Mesh; baseX: number; baseRotZ: number; phase: number }>;
  baseOpacity: number;
  driftSpeed: number;
}

/**
 * Builds lightweight additive volumetric sunbeam planes using a single shared gradient texture.
 * Zero post-processing targets; mobile 60fps safe.
 */
export function buildGodRaysRig(
  THREE: typeof ThreeNS,
  spec: NormalizedWebgl3dGodRays,
  disposables: Array<{ dispose: () => void }>,
): GodRaysRigHandle | null {
  if (!spec.enabled || typeof document === 'undefined') return null;

  const cvs = document.createElement('canvas');
  cvs.width = 64;
  cvs.height = 192;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;

  // Soft vertical falloff × horizontal gaussian beam mask
  const img = cctx.createImageData(cvs.width, cvs.height);
  for (let y = 0; y < cvs.height; y++) {
    const v = y / (cvs.height - 1); // 0 = top source, 1 = bottom fade
    const vertFade = Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.5) * Math.pow(1 - v, 1.45);
    const topSoft = Math.min(1, v / 0.14);
    const vy = vertFade * topSoft;
    for (let x = 0; x < cvs.width; x++) {
      const u = (x / (cvs.width - 1)) * 2 - 1;
      const hx = Math.exp(-u * u * 4.5);
      const a = Math.max(0, Math.min(1, vy * hx));
      const idx = (y * cvs.width + x) * 4;
      img.data[idx] = 255;
      img.data[idx + 1] = 255;
      img.data[idx + 2] = 255;
      img.data[idx + 3] = Math.round(a * 255);
    }
  }
  cctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const geom = new THREE.PlaneGeometry(spec.width, spec.length);
  const mat = new THREE.MeshBasicMaterial({
    color: spec.color,
    map: tex,
    transparent: true,
    opacity: spec.opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });

  const group = new THREE.Group();
  group.position.set(spec.position[0], spec.position[1], spec.position[2]);
  const baseAngleRad = (spec.angleDeg * Math.PI) / 180;
  const rays: GodRaysRigHandle['rays'] = [];

  for (let i = 0; i < spec.count; i++) {
    const t = spec.count === 1 ? 0 : i / (spec.count - 1) - 0.5;
    const mesh = new THREE.Mesh(geom, mat);
    const baseX = t * spec.spread * 2;
    const baseRotZ = baseAngleRad + t * 0.14;
    mesh.position.set(baseX, -spec.length * 0.35, t * -0.45);
    mesh.rotation.z = baseRotZ;
    mesh.scale.set(0.82 + 0.32 * (1 - Math.abs(t)), 0.92 + 0.16 * ((i % 2) === 0 ? 1 : 0.4), 1);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 2;
    group.add(mesh);
    rays.push({ mesh, baseX, baseRotZ, phase: i * 1.47 });
  }

  disposables.push(tex, geom, mat);
  return {
    group,
    rays,
    baseOpacity: spec.opacity,
    driftSpeed: spec.driftSpeed,
  };
}

/**
 * Injects an opt-in Fresnel silhouette rim highlight (`emissiveRim`) into any built-in
 * `MeshStandardMaterial`, `MeshPhysicalMaterial`, or `MeshToonMaterial`.
 * Always binds `prevKey.call(mat)` and `prevCompile.call(mat, shader, renderer)` so chained
 * `clothWave` / `fogClamp` shader patches stay 100% safe.
 */
export function attachEmissiveRimToMaterial(
  THREE: typeof ThreeNS,
  mat: ThreeNS.Material,
  rim: NormalizedWebgl3dEmissiveRim,
): void {
  if (!rim.enabled || rim.intensity <= 0.001) return;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  const rimCol = new THREE.Color(rim.color);

  mat.customProgramCacheKey = () => {
    const base = typeof prevKey === 'function' ? prevKey.call(mat) : 'std';
    return `${base}_emissiverim_v1`;
  };
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimIntensity = { value: rim.intensity };
    shader.uniforms.uRimPower = { value: rim.power };
    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimIntensity;\nuniform float uRimPower;\n` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 _rimV = normalize(vViewPosition);
        float _rimNdotV = clamp(abs(dot(normalize(normal), _rimV)), 0.0, 1.0);
        float _rimFactor = pow(1.0 - _rimNdotV, uRimPower) * uRimIntensity;
        totalEmissiveRadiance += uRimColor * _rimFactor;`,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Generates a procedural `RoomEnvironment` PMREM render target for metallic/crystal PBR reflections.
 * Returns `null` safely if the environment class isn't available. Caller disposes the returned target.
 */
export function buildRoomEnvironmentTarget(
  THREE: typeof ThreeNS,
  renderer: ThreeNS.WebGLRenderer,
  RoomEnvCtor: (new () => ThreeNS.Scene) | null,
  blur: number,
): ThreeNS.WebGLRenderTarget | null {
  if (!RoomEnvCtor) return null;
  let pmrem: ThreeNS.PMREMGenerator | null = null;
  let roomScene: (ThreeNS.Scene & { dispose?: () => void }) | null = null;
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    roomScene = new RoomEnvCtor();
    const envRt = pmrem.fromScene(roomScene, blur);
    if (typeof roomScene.dispose === 'function') roomScene.dispose();
    pmrem.dispose();
    return envRt;
  } catch {
    if (roomScene && typeof roomScene.dispose === 'function') roomScene.dispose();
    pmrem?.dispose();
    return null;
  }
}

/**
 * Shared mobile-safe (float16 / mediump safe) GLSL procedural noise library using `mod(x, 289.0)`
 * permutation hashing (no `sin(dot)*43758` precision overflow).
 * Powers BOTH `material.surfaceNoise` and `terrain.microNoise` with zero duplicated shader chunks.
 */
export const WEBGL3D_SHARED_MOD289_NOISE_GLSL = `
vec3 _ofMod289_3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 _ofMod289_4(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 _ofPermute289(vec4 x) { return _ofMod289_4(((x * 34.0) + 1.0) * x); }

float _ofHash3(vec3 p) {
  vec3 c = _ofMod289_3(p);
  vec4 v = _ofPermute289(_ofPermute289(vec4(c.x, c.y, c.z, c.x + 17.0)) + vec4(c.y, c.z, c.x, c.y + 31.0));
  return fract(v.w * (1.0 / 41.0));
}

float _ofValueNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = _ofHash3(i + vec3(0.0, 0.0, 0.0));
  float n100 = _ofHash3(i + vec3(1.0, 0.0, 0.0));
  float n010 = _ofHash3(i + vec3(0.0, 1.0, 0.0));
  float n110 = _ofHash3(i + vec3(1.0, 1.0, 0.0));
  float n001 = _ofHash3(i + vec3(0.0, 0.0, 1.0));
  float n101 = _ofHash3(i + vec3(1.0, 0.0, 1.0));
  float n011 = _ofHash3(i + vec3(0.0, 1.0, 1.0));
  float n111 = _ofHash3(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
}

float _ofFbm289(vec3 p) {
  float sum = 0.0;
  float amp = 0.55;
  vec3 q = p;
  for (int i = 0; i < 3; i++) {
    sum += amp * _ofValueNoise3(q);
    q = q * 2.03 + vec3(13.1, 7.7, 5.3);
    amp *= 0.5;
  }
  return clamp(sum / 0.9625, 0.0, 1.0);
}

float _ofFbm289(vec3 p, int octaves) {
  float sum = 0.0;
  float amp = 0.55;
  float norm = 0.0;
  vec3 q = p;
  for (int i = 0; i < 4; i++) {
    if (i < octaves) {
      sum += amp * _ofValueNoise3(q);
      norm += amp;
      q = q * 2.03 + vec3(13.1, 7.7, 5.3);
      amp *= 0.5;
    }
  }
  return norm > 0.0 ? clamp(sum / norm, 0.0, 1.0) : 0.0;
}

// Strictly capped 1-octave 3x3 Voronoi cell distance (9 taps max for mobile 60fps)
float _ofVoronoi3x3_289(vec3 p) {
  vec2 q = vec2(p.x + p.y * 0.37, p.z - p.y * 0.31);
  vec2 cell = floor(q);
  vec2 frac = fract(q);
  float minDistSq = 4.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 nb = cell + g;
      float rx = _ofHash3(vec3(nb.x, nb.y, floor(p.y * 0.25)));
      float ry = _ofHash3(vec3(nb.x + 19.0, nb.y + 37.0, floor(p.y * 0.25) + 7.0));
      vec2 diff = g + vec2(rx, ry) - frac;
      minDistSq = min(minDistSq, dot(diff, diff));
    }
  }
  return clamp(sqrt(minDistSq), 0.0, 1.0);
}

float _ofStripes289(vec3 p) {
  float warp = _ofValueNoise3(p * 0.65);
  return 0.5 + 0.5 * sin((p.x + p.y * 0.45 + warp * 1.15) * 6.2831853);
}

float _ofSampleSurfaceNoise(vec3 p, float patternMode) {
  if (patternMode > 1.5) return _ofStripes289(p);
  if (patternMode > 0.5) return _ofVoronoi3x3_289(p);
  return _ofFbm289(p);
}
`;

export interface AttachSurfaceNoiseOptions {
  isSharedMaterial?: boolean;
  disposables?: Array<{ dispose: () => void }>;
}

/**
 * Injects mobile-safe `mod(289.0)` procedural detail (`material.surfaceNoise` or `terrain.microNoise`)
 * into `MeshStandardMaterial`, `MeshPhysicalMaterial`, or `MeshToonMaterial`.
 * Clones shared materials first when `isSharedMaterial: true`, and safely chains
 * `prevKey.call(targetMat)` and `prevCompile.call(targetMat, shader, renderer)`.
 */
export function attachSurfaceNoiseToMaterial<T extends ThreeNS.Material>(
  THREE: typeof ThreeNS,
  mat: T,
  spec: NormalizedWebgl3dSurfaceNoise,
  opts?: AttachSurfaceNoiseOptions,
): T {
  if (!spec.enabled) return mat;

  const targetMat = (opts?.isSharedMaterial && typeof mat.clone === 'function' ? mat.clone() : mat) as T;
  if (targetMat !== mat && opts?.disposables) {
    opts.disposables.push(targetMat);
  }

  const prevCompile = targetMat.onBeforeCompile;
  const prevKey = targetMat.customProgramCacheKey;

  const patternCode = spec.pattern === 'voronoi' ? 1 : spec.pattern === 'stripes' ? 2 : 0;
  const hasRoughnessRange = Boolean(spec.roughnessRange);
  const hasColorB = Boolean(spec.colorB);
  const isMicroTerrain = spec.isTerrainMicroNoise;
  const colorBVec = new THREE.Color(spec.colorB || '#FFFFFF');

  targetMat.customProgramCacheKey = () => {
    const base = typeof prevKey === 'function' ? prevKey.call(targetMat) : 'std';
    return `${base}_snoise_${patternCode}${hasRoughnessRange ? '_r' : ''}${hasColorB ? '_c' : ''}${isMicroTerrain ? '_tmn' : ''}_v1`;
  };

  targetMat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(targetMat, shader, renderer);

    shader.uniforms.uSurfScale = { value: spec.scale };
    shader.uniforms.uSurfBump = { value: spec.bumpStrength };
    shader.uniforms.uSurfPattern = { value: patternCode };
    shader.uniforms.uSurfColorB = { value: colorBVec };
    shader.uniforms.uSurfColorStrength = { value: spec.colorStrength };
    shader.uniforms.uSurfHasColorB = { value: hasColorB ? 1 : 0 };
    shader.uniforms.uSurfIsMicroTerrain = { value: isMicroTerrain ? 1 : 0 };
    shader.uniforms.uSurfRoughMin = { value: spec.roughnessRange ? spec.roughnessRange[0] : 0.4 };
    shader.uniforms.uSurfRoughMax = { value: spec.roughnessRange ? spec.roughnessRange[1] : 0.85 };

    if (!shader.vertexShader.includes('vOfSurfPos')) {
      shader.vertexShader = `varying vec3 vOfSurfPos;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vOfSurfPos = transformed + vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vOfSurfPos = transformed;
        #endif`,
      );
    }

    const fragUniforms = `varying vec3 vOfSurfPos;
uniform float uSurfScale;
uniform float uSurfBump;
uniform float uSurfPattern;
uniform vec3 uSurfColorB;
uniform float uSurfColorStrength;
uniform float uSurfHasColorB;
uniform float uSurfIsMicroTerrain;
uniform float uSurfRoughMin;
uniform float uSurfRoughMax;
`;
    const noiseLib = shader.fragmentShader.includes('_ofMod289_3')
      ? ''
      : `${WEBGL3D_SHARED_MOD289_NOISE_GLSL}\n`;

    shader.fragmentShader =
      (shader.fragmentShader.includes('uSurfScale') ? '' : fragUniforms) +
      noiseLib +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 _ofSnCoord = vOfSurfPos * uSurfScale;
      float _ofSnVal = _ofSampleSurfaceNoise(_ofSnCoord, uSurfPattern);
      if (uSurfHasColorB > 0.5) {
        diffuseColor.rgb = mix(diffuseColor.rgb, uSurfColorB, clamp(_ofSnVal * uSurfColorStrength, 0.0, 1.0));
      } else if (uSurfIsMicroTerrain > 0.5) {
        diffuseColor.rgb *= clamp(1.0 + (_ofSnVal - 0.5) * uSurfColorStrength, 0.6, 1.4);
      }`,
    );

    // Apply roughnessRange ONLY on PBR Standard/Physical shaders (MeshToonMaterial has no roughnessmap_fragment)
    if (hasRoughnessRange && shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(mix(uSurfRoughMin, uSurfRoughMax, _ofSnVal), 0.04, 1.0);`,
      );
    }

    if (spec.bumpStrength > 0.001 && shader.fragmentShader.includes('#include <normal_fragment_maps>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (uSurfBump > 0.001) {
          vec3 _ofDpX = dFdx(vViewPosition);
          vec3 _ofDpY = dFdy(vViewPosition);
          float _ofDhX = dFdx(_ofSnVal);
          float _ofDhY = dFdy(_ofSnVal);
          vec3 _ofR1 = cross(_ofDpY, normal);
          vec3 _ofR2 = cross(normal, _ofDpX);
          float _ofDet = dot(_ofDpX, _ofR1);
          if (abs(_ofDet) > 1e-6) {
            vec3 _ofSurfGrad = sign(_ofDet) * (_ofDhX * _ofR1 + _ofDhY * _ofR2);
            normal = normalize(abs(_ofDet) * normal - (uSurfBump * 0.18) * _ofSurfGrad);
          }
        }`,
      );
    }
  };

  targetMat.needsUpdate = true;
  return targetMat;
}

export interface VolumetricBeamBuildOptions {
  transparentCanvas?: boolean;
}

/**
 * Builds an opt-in soft-edged volumetric light beam material (`material.volumetricBeam`)
 * using lightweight `MeshBasicMaterial` + Fresnel edge softness + vertical UV falloff.
 * Zero extra render passes, `depthWrite: false`, `AdditiveBlending`, `FrontSide` (no 2x overdraw).
 */
export function buildVolumetricBeamMaterial(
  THREE: typeof ThreeNS,
  spec: NormalizedWebgl3dVolumetricBeam,
  options?: VolumetricBeamBuildOptions,
): ThreeNS.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: spec.color,
    transparent: true,
    opacity: spec.opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    fog: false,
  });

  const needsHybridAlpha = Boolean(options?.transparentCanvas);
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

  mat.customProgramCacheKey = () => {
    const base = typeof prevKey === 'function' ? prevKey.call(mat) : 'basic';
    return `${base}_vbeam_${needsHybridAlpha ? 'ha_' : ''}v1`;
  };

  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);

    shader.uniforms.uBeamEdgeSoftness = { value: spec.edgeSoftness };
    shader.uniforms.uBeamVerticalFade = { value: spec.verticalFade };

    shader.vertexShader =
      `varying vec3 vBeamNormal;\nvarying vec3 vBeamViewDir;\nvarying vec2 vBeamUv;\n` +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vBeamNormal = normalize(normalMatrix * normal);
        vBeamViewDir = normalize(-mvPosition.xyz);
        vBeamUv = uv;`,
      );

    let fShader =
      `varying vec3 vBeamNormal;\nvarying vec3 vBeamViewDir;\nvarying vec2 vBeamUv;\nuniform float uBeamEdgeSoftness;\nuniform float uBeamVerticalFade;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _vbNdotV = clamp(abs(dot(normalize(vBeamNormal), normalize(vBeamViewDir))), 0.0, 1.0);
        float _vbEdge = pow(_vbNdotV, uBeamEdgeSoftness);
        float _vbVert = pow(clamp(vBeamUv.y, 0.0, 1.0), uBeamVerticalFade) * smoothstep(1.0, 0.90, vBeamUv.y);
        diffuseColor.a *= _vbEdge * _vbVert;`,
      );

    if (needsHybridAlpha) {
      fShader = fShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        float _vbMaxRgb = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
        gl_FragColor.a = clamp(max(gl_FragColor.a, _vbMaxRgb * gl_FragColor.a), 0.0, 1.0);`,
      );
    }

    shader.fragmentShader = fShader;
  };

  mat.needsUpdate = true;
  return mat;
}

export interface VfxShaderBuildOptions {
  transparentCanvas?: boolean;
}

const VFX_MODE_TO_INDEX: Record<NormalizedWebgl3dVfxShader['mode'], number> = {
  flame: 0,
  energy: 1,
  plasma: 2,
  shockwave: 3,
  hologram: 4,
};

/**
 * Batch 7 generic GPU VFX ShaderMaterial (`material.vfxShader`):
 * - Modes: `flame | energy | plasma | shockwave | hologram`
 * - Reuses `WEBGL3D_SHARED_MOD289_NOISE_GLSL`
 * - Outputs HDR radiance (`uIntensity > 1.0` triggers Batch 2 selective bloom naturally)
 * - Strictly driven by `uTime = shotTimeSec` for 100% Preview <-> MP4 scrub parity
 * - Preserves `hybridSandwich` luminance-alpha when `transparentCanvas` is true
 */
export function buildVfxShaderMaterial(
  THREE: typeof ThreeNS,
  spec: NormalizedWebgl3dVfxShader,
  options?: VfxShaderBuildOptions,
): { material: ThreeNS.ShaderMaterial; timeUniform: { value: number } } {
  const timeUniform = { value: 0 };
  const modeIndex = VFX_MODE_TO_INDEX[spec.mode] ?? 1;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: spec.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: timeUniform,
      uMode: { value: modeIndex },
      uColorA: { value: new THREE.Color(spec.colorA) },
      uColorB: { value: new THREE.Color(spec.colorB) },
      uSpeed: { value: spec.speed },
      uScale: { value: spec.scale },
      uIntensity: { value: spec.intensity },
      uDistortion: { value: spec.distortion },
      uFresnelEdge: { value: spec.fresnelEdge },
      uVerticalFade: { value: spec.verticalFade },
      uTransparentCanvas: { value: options?.transparentCanvas ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec2 vVfxUv;
      varying vec3 vVfxNormal;
      varying vec3 vVfxViewDir;
      varying vec3 vVfxLocalPos;
      void main() {
        vVfxUv = uv;
        vVfxLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vVfxNormal = normalize(normalMatrix * normal);
        vVfxViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMode;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uSpeed;
      uniform float uScale;
      uniform float uIntensity;
      uniform float uDistortion;
      uniform float uFresnelEdge;
      uniform float uVerticalFade;
      uniform float uTransparentCanvas;
      varying vec2 vVfxUv;
      varying vec3 vVfxNormal;
      varying vec3 vVfxViewDir;
      varying vec3 vVfxLocalPos;

      ${WEBGL3D_SHARED_MOD289_NOISE_GLSL}

      void main() {
        float t = uTime * uSpeed;
        float ndotv = clamp(abs(dot(normalize(vVfxNormal), normalize(vVfxViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, max(0.25, uFresnelEdge));
        vec3 nPos = vec3(vVfxUv * uScale, 0.0);
        float energyMask = 0.0;
        float alpha = 1.0;
        vec3 col = uColorA;

        if (uMode < 0.5) {
          // 0: flame — upward drifting distorted fbm tongue with vertical tip fade
          vec3 p = vec3(vVfxUv.x * uScale, vVfxUv.y * uScale * 1.4 - t * 1.35, t * 0.25);
          float warp = (_ofFbm289(p + vec3(3.1, 1.7, 0.0), 3) - 0.5) * uDistortion;
          float n = _ofFbm289(p + vec3(warp, warp * 0.6, 0.0), 3);
          float centerX = 1.0 - smoothstep(0.08, 0.52, abs(vVfxUv.x - 0.5));
          float vertical = smoothstep(0.0, 0.14, vVfxUv.y) * (1.0 - smoothstep(0.25, 1.0, vVfxUv.y));
          float flameShape = clamp((n * 1.35 + centerX * 0.45 - vVfxUv.y * 0.72) * vertical, 0.0, 1.0);
          col = mix(uColorA, uColorB, smoothstep(0.28, 0.92, flameShape));
          energyMask = flameShape;
          alpha = smoothstep(0.04, 0.45, flameShape);
        } else if (uMode < 1.5) {
          // 1: energy — swirling electric fbm tendrils + Fresnel shell glow
          vec3 p = nPos + vec3(t * 0.42, -t * 0.31, t * 0.18);
          float warp = (_ofFbm289(p * 0.9 + vec3(5.2), 2) - 0.5) * uDistortion;
          float n = _ofFbm289(p + vec3(warp, -warp, t * 0.2), 3);
          float bands = smoothstep(0.32, 0.85, n);
          float rim = uFresnelEdge > 0.01 ? fresnel * 0.9 : 0.0;
          energyMask = clamp(bands * 0.75 + rim, 0.0, 1.4);
          col = mix(uColorA, uColorB, clamp(n * 0.85 + rim * 0.5, 0.0, 1.0));
          alpha = clamp(bands * 0.7 + rim * 0.85, 0.0, 1.0);
        } else if (uMode < 2.5) {
          // 2: plasma — animated voronoi cellular filaments + fbm core
          vec3 p = vec3(vVfxUv * uScale + vec2(t * 0.28, -t * 0.22), t * 0.25);
          float warp = (_ofFbm289(p, 2) - 0.5) * uDistortion;
          float cell = _ofVoronoi3x3_289(p + vec3(warp, warp * 0.5, 0.0));
          float ridge = 1.0 - smoothstep(0.0, 0.55, cell);
          float pulse = 0.78 + 0.22 * sin(t * 2.3 + vVfxUv.y * 6.28318);
          energyMask = clamp((ridge * 1.15 + fresnel * 0.45) * pulse, 0.0, 1.5);
          col = mix(uColorA, uColorB, clamp(ridge + fresnel * 0.35, 0.0, 1.0));
          alpha = clamp(ridge * 0.92 + fresnel * 0.5, 0.0, 1.0);
        } else if (uMode < 3.5) {
          // 3: shockwave — deterministic expanding radial ring synced to uTime
          vec2 centered = vVfxUv * 2.0 - 1.0;
          float dist = length(centered);
          float cycle = fract(t * 0.45);
          float radius = mix(0.08, 0.96, cycle);
          float warp = (_ofFbm289(vec3(centered * uScale, t * 0.5), 2) - 0.5) * 0.14 * uDistortion;
          float ring = 1.0 - smoothstep(0.02, 0.16, abs(dist + warp - radius));
          float fade = (1.0 - cycle) * smoothstep(0.0, 0.06, cycle);
          energyMask = ring * fade * 1.4;
          col = mix(uColorA, uColorB, clamp(dist, 0.0, 1.0));
          alpha = clamp(ring * fade, 0.0, 1.0);
        } else {
          // 4: hologram — crisp scanlines + chromatic Fresnel rim + subtle interference flicker
          float scan = 0.58 + 0.42 * sin(vVfxUv.y * uScale * 48.0 - t * 6.0);
          float glitch = 0.88 + 0.12 * sin(t * 17.0 + floor(vVfxUv.y * 14.0) * 3.7);
          float noiseMod = 0.85 + 0.15 * _ofFbm289(vec3(vVfxUv * uScale, t * 0.6), 2);
          float rim = max(0.18, fresnel * 1.25);
          energyMask = clamp((rim * 0.9 + 0.25) * scan * glitch * noiseMod, 0.0, 1.4);
          col = mix(uColorA, uColorB, clamp(fresnel * 0.85 + (1.0 - scan) * 0.3, 0.0, 1.0));
          alpha = clamp((0.22 + rim * 0.72) * scan * glitch, 0.0, 1.0);
        }

        if (uVerticalFade > 0.001) {
          float vFade = pow(clamp(1.0 - vVfxUv.y, 0.0, 1.0), uVerticalFade * 0.5) * smoothstep(0.0, 0.15, vVfxUv.y);
          // For flame mode keep natural top fade without over-darkening base
          float modeFade = uMode < 0.5 ? pow(clamp(1.0 - vVfxUv.y * 0.85, 0.0, 1.0), uVerticalFade) : vFade;
          energyMask *= modeFade;
          alpha *= modeFade;
        }

        vec3 hdrRgb = col * energyMask * uIntensity;
        if (uTransparentCanvas > 0.5) {
          float maxRgb = max(hdrRgb.r, max(hdrRgb.g, hdrRgb.b));
          alpha = clamp(max(alpha, maxRgb * 0.85), 0.0, 1.0);
        }
        gl_FragColor = vec4(hdrRgb, clamp(alpha, 0.0, 1.0));
      }
    `,
  });
  return { material, timeUniform };
}


