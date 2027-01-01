/**
 * OmniFlow Phase 4 Three.js Runtime Helper:
 * - Single-draw-call `THREE.Points` Particle System (`sparks` | `dust` | `embers` | `magic`)
 * - Single-draw-call tapered Mesh Trail Ribbon
 *
 * Zero top-level runtime `three` import (`import type` only).
 * Zero per-frame allocations inside `update()` methods.
 */

import type * as ThreeNS from 'three';
import {
  buildDeterministicParticleSeeds,
  evaluateParticlePositionsInPlace,
  type NormalizedWebgl3dParticleSystem,
  type NormalizedWebgl3dTrailRibbon,
} from './phase4FxAndRig';

export interface ParticleSystemHandle {
  points: ThreeNS.Points;
  followGroup: ThreeNS.Object3D | null;
  update: (timeSec: number) => void;
}

export interface TrailRibbonHandle {
  mesh: ThreeNS.Mesh;
  spec: NormalizedWebgl3dTrailRibbon;
  sampleBuffer: Float32Array;
  updateFromBuffer: (sampleCount: number) => void;
}

function parseHexRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [1, 1, 1];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

export interface ParticleSystemBuildOptions {
  puffTexture?: ThreeNS.CanvasTexture | null;
  transparentCanvas?: boolean;
}

/**
 * Generates a reusable soft circular dot texture for `THREE.Points`.
 */
export function buildSharedParticleDotTexture(
  THREE: typeof ThreeNS,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;

  const half = size * 0.5;
  const grad = cctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  cctx.fillStyle = grad;
  cctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

/**
 * Generates a reusable 64x64 multi-lobe soft-feathered billowing cloud puff texture
 * for `softPuff: true` smoke, fire, steam, and dust emitters. Fades smoothly to 0 alpha
 * before the quad perimeter so sprites never clip.
 */
export function buildSharedParticlePuffTexture(
  THREE: typeof ThreeNS,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;

  const half = size * 0.5;
  const lobes: Array<[number, number, number, number]> = [
    [half, half, half * 0.84, 0.72],
    [half - size * 0.14, half - size * 0.06, half * 0.58, 0.55],
    [half + size * 0.15, half - size * 0.05, half * 0.56, 0.52],
    [half - size * 0.08, half + size * 0.14, half * 0.54, 0.48],
    [half + size * 0.11, half + size * 0.12, half * 0.52, 0.46],
  ];

  for (let i = 0; i < lobes.length; i++) {
    const [cx, cy, r, peakA] = lobes[i];
    const grad = cctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(255,255,255,${peakA})`);
    grad.addColorStop(0.45, `rgba(255,255,255,${(peakA * 0.55).toFixed(3)})`);
    grad.addColorStop(0.82, `rgba(255,255,255,${(peakA * 0.12).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    cctx.fillStyle = grad;
    cctx.beginPath();
    cctx.arc(cx, cy, r, 0, Math.PI * 2);
    cctx.fill();
  }

  // Smooth circular edge mask guarantees zero rectangular quad edges inside r = 0.92
  cctx.globalCompositeOperation = 'destination-in';
  const mask = cctx.createRadialGradient(half, half, half * 0.25, half, half, half * 0.92);
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.7, 'rgba(255,255,255,0.68)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  cctx.fillStyle = mask;
  cctx.fillRect(0, 0, size, size);
  cctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

/**
 * Builds a single-draw-call `THREE.Points` particle system with pre-allocated buffers.
 */
export function buildParticleSystemHandle(
  THREE: typeof ThreeNS,
  spec: NormalizedWebgl3dParticleSystem,
  dotTexture: ThreeNS.CanvasTexture | null,
  followGroup: ThreeNS.Object3D | null,
  disposables: Array<{ dispose: () => void }>,
  options?: ParticleSystemBuildOptions,
): ParticleSystemHandle {
  const count = spec.count;
  const seeds = buildDeterministicParticleSeeds(count, spec.seed, Math.max(160, count));
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  const [r1, g1, b1] = parseHexRgb01(spec.color);
  const [r2, g2, b2] = spec.secondaryColor ? parseHexRgb01(spec.secondaryColor) : [r1, g1, b1];
  for (let i = 0; i < count; i++) {
    const mix = seeds[i * 6 + 5];
    const c = i * 3;
    colors[c] = r1 + (r2 - r1) * mix;
    colors[c + 1] = g1 + (g2 - g1) * mix;
    colors[c + 2] = b1 + (b2 - b1) * mix;
  }

  const hasScaleOverLife = spec.scaleOverLife !== null;
  const hasAlphaOverLife = spec.alphaOverLife !== null;
  const needsLifeAttr = hasScaleOverLife || hasAlphaOverLife;
  const ages = needsLifeAttr ? new Float32Array(count) : null;

  evaluateParticlePositionsInPlace(spec, seeds, 0, positions, ages ?? undefined);

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  let ageAttr: ThreeNS.BufferAttribute | null = null;
  if (ages) {
    ageAttr = new THREE.BufferAttribute(ages, 1);
    ageAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aLife', ageAttr);
  }

  const isAdditive = spec.blendMode === 'additive';
  const resolvedMap = spec.softPuff
    ? (options?.puffTexture !== undefined
        ? options.puffTexture
        : buildSharedParticlePuffTexture(THREE, disposables)) ?? dotTexture
    : dotTexture;

  const mat = new THREE.PointsMaterial({
    size: spec.size,
    sizeAttenuation: true,
    transparent: true,
    opacity: spec.opacity,
    vertexColors: true,
    depthWrite: false,
    fog: false,
    blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
    ...(resolvedMap ? { map: resolvedMap } : {}),
  });

  const needsHybridAlpha = Boolean(options?.transparentCanvas && isAdditive);
  if (needsLifeAttr || needsHybridAlpha) {
    const prevCompile = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    const scaleTuple = spec.scaleOverLife ?? [1, 1];
    const alphaTuple = spec.alphaOverLife ?? [1, 1, 1];

    mat.customProgramCacheKey = () => {
      const base = typeof prevKey === 'function' ? prevKey.call(mat) : 'pts';
      return `${base}_ofpt_${hasScaleOverLife ? 1 : 0}${hasAlphaOverLife ? 1 : 0}${needsHybridAlpha ? 1 : 0}`;
    };

    mat.onBeforeCompile = (shader, renderer) => {
      if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);

      if (hasScaleOverLife) {
        shader.uniforms.uScaleOverLife = {
          value: new THREE.Vector2(scaleTuple[0], scaleTuple[1]),
        };
      }
      if (hasAlphaOverLife) {
        shader.uniforms.uAlphaOverLife = {
          value: new THREE.Vector3(alphaTuple[0], alphaTuple[1], alphaTuple[2]),
        };
      }

      if (needsLifeAttr) {
        let vertPrefix = 'attribute float aLife;\n';
        if (hasScaleOverLife) vertPrefix += 'uniform vec2 uScaleOverLife;\n';
        if (hasAlphaOverLife) vertPrefix += 'uniform vec3 uAlphaOverLife;\nvarying float vLifeAlpha;\n';

        let vShader = vertPrefix + shader.vertexShader;
        if (hasAlphaOverLife) {
          vShader = vShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float _ptLifeT = clamp(aLife, 0.0, 1.0);
            vLifeAlpha = _ptLifeT < 0.25
              ? mix(uAlphaOverLife.x, uAlphaOverLife.y, smoothstep(0.0, 0.25, _ptLifeT))
              : mix(uAlphaOverLife.y, uAlphaOverLife.z, smoothstep(0.25, 1.0, _ptLifeT));`,
          );
        }
        if (hasScaleOverLife) {
          vShader = vShader.replace(
            'gl_PointSize = size;',
            'gl_PointSize = size * mix(uScaleOverLife.x, uScaleOverLife.y, clamp(aLife, 0.0, 1.0));',
          );
        }
        shader.vertexShader = vShader;
      }

      let fShader = shader.fragmentShader;
      if (hasAlphaOverLife) {
        fShader =
          'varying float vLifeAlpha;\n' +
          fShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            diffuseColor.a *= clamp(vLifeAlpha, 0.0, 1.0);`,
          );
      }
      if (needsHybridAlpha) {
        fShader = fShader.replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          float _ptMaxRgb = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
          gl_FragColor.a = clamp(max(gl_FragColor.a, _ptMaxRgb * gl_FragColor.a), 0.0, 1.0);`,
        );
      }
      shader.fragmentShader = fShader;
    };
    mat.needsUpdate = true;
  }

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = spec.softPuff && !isAdditive ? 3 : 2;

  disposables.push(geo, mat);

  const scratchPos = new THREE.Vector3();

  return {
    points,
    followGroup,
    update(timeSec: number): void {
      evaluateParticlePositionsInPlace(spec, seeds, timeSec, positions, ages ?? undefined);
      posAttr.needsUpdate = true;
      if (ageAttr) ageAttr.needsUpdate = true;
      if (followGroup) {
        followGroup.getWorldPosition(scratchPos);
        points.position.copy(scratchPos);
      }
    },
  };
}

/**
 * Builds a single-draw-call tapered ribbon mesh driven by a pre-allocated XYZ sample buffer.
 * Zero per-frame allocations inside `updateFromBuffer()`.
 */
export function buildTrailRibbonHandle(
  THREE: typeof ThreeNS,
  spec: NormalizedWebgl3dTrailRibbon,
  disposables: Array<{ dispose: () => void }>,
): TrailRibbonHandle {
  const segs = spec.segments;
  const vertCount = (segs + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const [cr, cg, cb] = parseHexRgb01(spec.color);
  for (let i = 0; i <= segs; i++) {
    const fade = 1 - i / Math.max(1, segs);
    const v0 = i * 2 * 3;
    const v1 = v0 + 3;
    colors[v0] = cr * fade;
    colors[v0 + 1] = cg * fade;
    colors[v0 + 2] = cb * fade;
    colors[v1] = cr * fade;
    colors[v1 + 1] = cg * fade;
    colors[v1 + 2] = cb * fade;
    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: spec.opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  disposables.push(geo, mat);

  // Sample buffer holds `[x0, y0, z0, x1, y1, z1, ...]` from head (0) to tail (segs).
  const sampleBuffer = new Float32Array((segs + 1) * 3);

  const prefX = spec.axis === 'x' ? 1 : 0;
  const prefY = spec.axis === 'y' ? 1 : 0;
  const prefZ = spec.axis === 'z' ? 1 : 0;

  return {
    mesh,
    spec,
    sampleBuffer,
    updateFromBuffer(sampleCount: number): void {
      const n = Math.min(segs + 1, Math.max(2, sampleCount));
      for (let i = 0; i <= segs; i++) {
        const si = Math.min(i, n - 1) * 3;
        const px = sampleBuffer[si];
        const py = sampleBuffer[si + 1];
        const pz = sampleBuffer[si + 2];

        const nextIdx = Math.min(i + 1, n - 1) * 3;
        const prevIdx = Math.max(i - 1, 0) * 3;
        let tx = sampleBuffer[prevIdx] - sampleBuffer[nextIdx];
        let ty = sampleBuffer[prevIdx + 1] - sampleBuffer[nextIdx + 1];
        let tz = sampleBuffer[prevIdx + 2] - sampleBuffer[nextIdx + 2];
        const tLen = Math.hypot(tx, ty, tz);
        if (tLen > 1e-5) {
          tx /= tLen;
          ty /= tLen;
          tz /= tLen;
        } else {
          tx = 1;
          ty = 0;
          tz = 0;
        }

        // Cross tangent with preferred axis to form ribbon side vector
        let sx = ty * prefZ - tz * prefY;
        let sy = tz * prefX - tx * prefZ;
        let sz = tx * prefY - ty * prefX;
        let sLen = Math.hypot(sx, sy, sz);
        if (sLen < 1e-4) {
          // Fallback perpendicular when tangent parallels preferred axis
          sx = -tz;
          sy = 0;
          sz = tx;
          sLen = Math.hypot(sx, sy, sz);
        }
        if (sLen > 1e-5) {
          sx /= sLen;
          sy /= sLen;
          sz /= sLen;
        } else {
          sx = 0;
          sy = 1;
          sz = 0;
        }

        const taperMul = spec.taper ? Math.max(0.02, 1 - i / Math.max(1, segs)) : 1;
        const hw = spec.width * 0.5 * taperMul;

        const v0 = i * 2 * 3;
        positions[v0] = px + sx * hw;
        positions[v0 + 1] = py + sy * hw;
        positions[v0 + 2] = pz + sz * hw;
        positions[v0 + 3] = px - sx * hw;
        positions[v0 + 4] = py - sy * hw;
        positions[v0 + 5] = pz - sz * hw;
      }
      posAttr.needsUpdate = true;
    },
  };
}
