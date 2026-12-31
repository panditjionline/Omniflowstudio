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
