/**
 * OmniFlow Phase 3 Three.js Helper: Lightweight Selective Bloom / Glow
 * - Primary path (GPU, balanced/master, opaque scene): `EffectComposer` + `UnrealBloomPass` at `0.5x` res
 * - Safe fallback (draft, software GL, transparent hybrid sandwich, or unavailable addons):
 *   Shared-texture additive radial `THREE.Sprite` halos (zero post-processing passes).
 *
 * Zero top-level runtime `three` import (`import type` only).
 */

import type * as ThreeNS from 'three';
import type {
  NormalizedWebgl3dBloom,
  NormalizedWebgl3dPostProcess,
} from './phase3QualityAndFx';
import {
  buildPostFxCompositeUniforms,
  WEBGL3D_POST_FX_COMPOSITE_FRAG,
  WEBGL3D_POST_FX_COMPOSITE_VERT,
} from './postFxCompositeShader';

export interface PostFxAddonConstructors {
  EffectComposer: new (
    renderer: ThreeNS.WebGLRenderer,
    renderTarget?: ThreeNS.WebGLRenderTarget,
  ) => {
    setSize: (w: number, h: number) => void;
    render: () => void;
    addPass?: (pass: unknown) => void;
    dispose?: () => void;
    renderTarget1?: ThreeNS.WebGLRenderTarget;
    renderTarget2?: ThreeNS.WebGLRenderTarget;
  };
  RenderPass: new (scene: ThreeNS.Scene, camera: ThreeNS.Camera) => unknown;
  UnrealBloomPass: new (
    resolution: ThreeNS.Vector2,
    strength: number,
    radius: number,
    threshold: number,
  ) => {
    resolution: ThreeNS.Vector2;
    strength: number;
    radius: number;
    threshold: number;
    dispose?: () => void;
  };
  ShaderPass?: new (
    shader: {
      uniforms: Record<string, { value: unknown }>;
      vertexShader: string;
      fragmentShader: string;
    },
    textureID?: string,
  ) => {
    uniforms?: Record<string, { value: unknown }>;
    material?: {
      uniforms?: Record<string, { value: unknown }>;
      dispose?: () => void;
    };
    renderToScreen?: boolean;
    needsSwap?: boolean;
    dispose?: () => void;
  };
}

export interface SelectiveBloomComposerHandle {
  render: (backW: number, backH: number) => boolean;
  setSize: (backW: number, backH: number) => void;
  dispose: () => void;
  setFocusDistance?: (distance: number) => void;
  setTime?: (timeSec: number) => void;
  setToneMapping?: (mode: 'default' | 'none' | 'aces', exposure: number) => void;
  setPostProcessOverrides?: (patch: {
    contrast?: number;
    saturation?: number;
    temperature?: number;
    tint?: number;
    vignette?: number;
    filmGrain?: number;
    chromaticAberration?: number;
    bloomStrength?: number;
    enabled?: boolean;
  } | null) => void;
  isHdrPipeline?: boolean;
  hasDepthTexture?: boolean;
  renderTargetFormat?: 'HalfFloat' | 'Default';
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [125, 211, 252];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Generates a reusable soft radial glow `CanvasTexture` for additive fallback sprites.
 */
export function buildSharedBloomGlowTexture(
  THREE: typeof ThreeNS,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 96;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;

  const half = size * 0.5;
  const grad = cctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.52)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.14)');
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
 * Attaches a lightweight additive radial halo sprite centered on a blooming mesh.
 * Safe on draft mode, software GL, and transparent hybrid 2D+3D sandwich shots.
 */
export function buildBloomGlowSprite(
  THREE: typeof ThreeNS,
  glowTexture: ThreeNS.CanvasTexture,
  colorHex: string,
  opacity: number,
  radiusScale: number,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.Sprite {
  const [r, g, b] = parseHexRgb(colorHex);
  const spriteColor = new THREE.Color(r / 255, g / 255, b / 255);
  const mat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: spriteColor,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(radiusScale, radiusScale, 1);
  sprite.renderOrder = 3;
  disposables.push(mat);
  return sprite;
}

/**
 * Creates a lightweight half-resolution (`0.5x`) `UnrealBloomPass` composer.
 * Falls back cleanly to `null` if postprocessing addons aren't available.
 */
export function buildSelectiveBloomComposer(
  THREE: typeof ThreeNS,
  renderer: ThreeNS.WebGLRenderer,
  scene: ThreeNS.Scene,
  camera: ThreeNS.PerspectiveCamera,
  backW: number,
  backH: number,
  bloomSpec: NormalizedWebgl3dBloom,
  addons: PostFxAddonConstructors | null,
): SelectiveBloomComposerHandle | null {
  if (!addons || !bloomSpec.enabled) return null;
  try {
    const halfW = Math.max(32, Math.round(backW * 0.5));
    const halfH = Math.max(32, Math.round(backH * 0.5));
    const composer = new addons.EffectComposer(renderer);
    const renderPass = new addons.RenderPass(scene, camera);
    const bloomPass = new addons.UnrealBloomPass(
      new THREE.Vector2(halfW, halfH),
      bloomSpec.strength,
      bloomSpec.radius,
      bloomSpec.threshold,
    );
    (composer as unknown as { addPass: (p: unknown) => void }).addPass(renderPass);
    (composer as unknown as { addPass: (p: unknown) => void }).addPass(bloomPass);
    composer.setSize(backW, backH);
    bloomPass.resolution.set(halfW, halfH);

    let lastW = backW;
    let lastH = backH;
    const baseStrength = bloomPass.strength;
    let isDisabled = false;

    return {
      setPostProcessOverrides(patch): void {
        bloomPass.strength = baseStrength;
        isDisabled = false;
        if (!patch) return;
        if (patch.enabled === false) {
          isDisabled = true;
          return;
        }
        if (typeof patch.bloomStrength === 'number' && Number.isFinite(patch.bloomStrength)) {
          bloomPass.strength = Math.min(2.5, Math.max(0, patch.bloomStrength));
        }
      },
      render(w: number, h: number): boolean {
        if (isDisabled) return false;
        if (w !== lastW || h !== lastH) {
          this.setSize(w, h);
        }
        composer.render();
        return true;
      },
      setSize(w: number, h: number): void {
        lastW = w;
        lastH = h;
        const hw = Math.max(32, Math.round(w * 0.5));
        const hh = Math.max(32, Math.round(h * 0.5));
        composer.setSize(w, h);
        bloomPass.resolution.set(hw, hh);
      },
      dispose(): void {
        try {
          if (typeof bloomPass.dispose === 'function') bloomPass.dispose();
          composer.renderTarget1?.dispose();
          composer.renderTarget2?.dispose();
          if (typeof composer.dispose === 'function') composer.dispose();
        } catch {
          // Safe cleanup on already-lost contexts
        }
      },
    };
  } catch {
    return null;
  }
}

export interface UnifiedHdrPostFxOptions {
  supportsHalfFloat?: boolean;
  transparentCanvas?: boolean;
  toneMappingMode?: 'default' | 'none' | 'aces';
  exposure?: number;
}

/**
 * Batch 2 Unified HDR Post-FX Composer:
 * - Single `HalfFloatType` `WebGLRenderTarget` (linear HDR)
 * - Optional `THREE.DepthTexture` allocated ONLY when `postProcess.dof.enabled` is true
 * - Optional half-res (`0.5x`) `UnrealBloomPass` (default threshold `>= 1.05` from `normalizeWebgl3dPostProcess`)
 * - One combined composite `ShaderPass` (5-tap CoC DOF + colorGrade + single ACESFilmicToneMapping + linear->sRGB + `hybridSandwich` alpha preservation + reserved Batch 7 uniform slots)
 * - Temporarily disables `renderer.toneMapping` during composer render and restores in `finally` to prevent double tone-mapping.
 * - Falls back cleanly to `null` if `ShaderPass` is unavailable or `supportsHalfFloat === false`.
 */
export function buildUnifiedHdrPostFxComposer(
  THREE: typeof ThreeNS,
  renderer: ThreeNS.WebGLRenderer,
  scene: ThreeNS.Scene,
  camera: ThreeNS.PerspectiveCamera,
  backW: number,
  backH: number,
  postProcess: NormalizedWebgl3dPostProcess,
  addons: PostFxAddonConstructors | null,
  opts?: UnifiedHdrPostFxOptions,
): SelectiveBloomComposerHandle | null {
  if (!addons || !addons.ShaderPass || !postProcess.useUnifiedHdrPipeline) return null;
  if (opts?.supportsHalfFloat === false) return null;

  let hdrTarget: ThreeNS.WebGLRenderTarget | null = null;
  let depthTexture: ThreeNS.DepthTexture | null = null;
  let bloomPass: {
    resolution: ThreeNS.Vector2;
    strength: number;
    radius: number;
    threshold: number;
    dispose?: () => void;
  } | null = null;
  let compositePass: {
    uniforms?: Record<string, { value: unknown }>;
    material?: { uniforms?: Record<string, { value: unknown }>; dispose?: () => void };
    dispose?: () => void;
  } | null = null;
  let composer: {
    setSize: (w: number, h: number) => void;
    render: () => void;
    addPass?: (pass: unknown) => void;
    dispose?: () => void;
    renderTarget1?: ThreeNS.WebGLRenderTarget;
    renderTarget2?: ThreeNS.WebGLRenderTarget;
  } | null = null;

  try {
    const safeW = Math.max(32, Math.round(backW));
    const safeH = Math.max(32, Math.round(backH));
    const halfW = Math.max(32, Math.round(safeW * 0.5));
    const halfH = Math.max(32, Math.round(safeH * 0.5));

    const needsDepth = postProcess.dof.enabled;
    hdrTarget = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    if (needsDepth) {
      depthTexture = new THREE.DepthTexture(safeW, safeH);
      depthTexture.type = THREE.UnsignedIntType;
      hdrTarget.depthTexture = depthTexture;
    }

    composer = new addons.EffectComposer(renderer, hdrTarget);
    const renderPass = new addons.RenderPass(scene, camera);
    (composer as unknown as { addPass: (p: unknown) => void }).addPass(renderPass);

    if (postProcess.bloom.enabled) {
      bloomPass = new addons.UnrealBloomPass(
        new THREE.Vector2(halfW, halfH),
        postProcess.bloom.strength,
        postProcess.bloom.radius,
        postProcess.bloom.threshold,
      );
      (composer as unknown as { addPass: (p: unknown) => void }).addPass(bloomPass);
    }

    const baseUniforms = buildPostFxCompositeUniforms({
      width: safeW,
      height: safeH,
      near: camera.near,
      far: camera.far,
      dof: postProcess.dof,
      colorGrade: postProcess.colorGrade,
      toneMappingMode: opts?.toneMappingMode ?? 'aces',
      exposure: opts?.exposure ?? 1.05,
      transparentCanvas: opts?.transparentCanvas === true,
      filmGrain: postProcess.filmGrain,
      chromaticAberration: postProcess.chromaticAberration,
    });
    const resArr = baseUniforms.uResolution.value as [number, number];
    const stArr = baseUniforms.uShadowTint.value as [number, number, number];
    const htArr = baseUniforms.uHighlightTint.value as [number, number, number];
    baseUniforms.uResolution = { value: new THREE.Vector2(resArr[0], resArr[1]) };
    baseUniforms.uShadowTint = { value: new THREE.Vector3(stArr[0], stArr[1], stArr[2]) };
    baseUniforms.uHighlightTint = { value: new THREE.Vector3(htArr[0], htArr[1], htArr[2]) };
    if (depthTexture) {
      baseUniforms.tDepth = { value: depthTexture };
    }

    compositePass = new addons.ShaderPass({
      uniforms: baseUniforms,
      vertexShader: WEBGL3D_POST_FX_COMPOSITE_VERT,
      fragmentShader: WEBGL3D_POST_FX_COMPOSITE_FRAG,
    });
    (composer as unknown as { addPass: (p: unknown) => void }).addPass(compositePass);

    const getUniforms = (): Record<string, { value: unknown }> | null =>
      compositePass?.uniforms ?? compositePass?.material?.uniforms ?? null;

    // `ShaderPass` clones uniform definitions via `UniformsUtils.clone`, so bind the live `DepthTexture` reference directly.
    const liveUniforms = getUniforms();
    if (liveUniforms && depthTexture && liveUniforms.tDepth) {
      liveUniforms.tDepth.value = depthTexture;
    }

    composer.setSize(safeW, safeH);
    if (bloomPass) {
      bloomPass.resolution.set(halfW, halfH);
    }

    let lastW = safeW;
    let lastH = safeH;
    let disposed = false;
    let isDisabled = false;
    const baseBloomStrength = bloomPass ? bloomPass.strength : 0;
    const baseUniformSnapshot = {
      contrast: typeof liveUniforms?.uContrast?.value === 'number' ? liveUniforms.uContrast.value : 1,
      saturation: typeof liveUniforms?.uSaturation?.value === 'number' ? liveUniforms.uSaturation.value : 1,
      temperature: typeof liveUniforms?.uTemperature?.value === 'number' ? liveUniforms.uTemperature.value : 0,
      tint: typeof liveUniforms?.uTint?.value === 'number' ? liveUniforms.uTint.value : 0,
      vignette: typeof liveUniforms?.uVignette?.value === 'number' ? liveUniforms.uVignette.value : 0,
      filmGrain: typeof liveUniforms?.uFilmGrain?.value === 'number' ? liveUniforms.uFilmGrain.value : 0,
      chromaticAberration:
        typeof liveUniforms?.uChromaticAberration?.value === 'number'
          ? liveUniforms.uChromaticAberration.value
          : 0,
    };

    const handle: SelectiveBloomComposerHandle = {
      isHdrPipeline: true,
      hasDepthTexture: Boolean(depthTexture),
      renderTargetFormat: 'HalfFloat',
      setPostProcessOverrides(patch): void {
        isDisabled = false;
        if (bloomPass) {
          bloomPass.strength = baseBloomStrength;
        }
        const u = getUniforms();
        if (u) {
          if (u.uContrast) u.uContrast.value = baseUniformSnapshot.contrast;
          if (u.uSaturation) u.uSaturation.value = baseUniformSnapshot.saturation;
          if (u.uTemperature) u.uTemperature.value = baseUniformSnapshot.temperature;
          if (u.uTint) u.uTint.value = baseUniformSnapshot.tint;
          if (u.uVignette) u.uVignette.value = baseUniformSnapshot.vignette;
          if (u.uFilmGrain) u.uFilmGrain.value = baseUniformSnapshot.filmGrain;
          if (u.uChromaticAberration) u.uChromaticAberration.value = baseUniformSnapshot.chromaticAberration;
        }
        if (!patch) return;
        if (patch.enabled === false) {
          isDisabled = true;
          return;
        }
        if (bloomPass && typeof patch.bloomStrength === 'number' && Number.isFinite(patch.bloomStrength)) {
          bloomPass.strength = Math.min(2.5, Math.max(0, patch.bloomStrength));
        }
        if (u) {
          if (typeof patch.contrast === 'number' && Number.isFinite(patch.contrast) && u.uContrast) {
            u.uContrast.value = Math.min(2.0, Math.max(0.4, patch.contrast));
          }
          if (typeof patch.saturation === 'number' && Number.isFinite(patch.saturation) && u.uSaturation) {
            u.uSaturation.value = Math.min(2.2, Math.max(0.0, patch.saturation));
          }
          if (typeof patch.temperature === 'number' && Number.isFinite(patch.temperature) && u.uTemperature) {
            u.uTemperature.value = Math.min(1.0, Math.max(-1.0, patch.temperature));
          }
          if (typeof patch.tint === 'number' && Number.isFinite(patch.tint) && u.uTint) {
            u.uTint.value = Math.min(1.0, Math.max(-1.0, patch.tint));
          }
          if (typeof patch.vignette === 'number' && Number.isFinite(patch.vignette) && u.uVignette) {
            u.uVignette.value = Math.min(1.0, Math.max(0.0, patch.vignette));
          }
          if (typeof patch.filmGrain === 'number' && Number.isFinite(patch.filmGrain) && u.uFilmGrain) {
            u.uFilmGrain.value = Math.min(0.35, Math.max(0.0, patch.filmGrain));
          }
          if (
            typeof patch.chromaticAberration === 'number' &&
            Number.isFinite(patch.chromaticAberration) &&
            u.uChromaticAberration
          ) {
            u.uChromaticAberration.value = Math.min(0.05, Math.max(0.0, patch.chromaticAberration));
          }
        }
      },
      setTime(timeSec: number): void {
        const u = getUniforms();
        if (!u || !u.uTime || !Number.isFinite(timeSec)) return;
        u.uTime.value = timeSec;
      },
      setFocusDistance(distance: number): void {
        const u = getUniforms();
        if (!u || !u.uFocusDistance || !Number.isFinite(distance)) return;
        u.uFocusDistance.value = Math.min(250, Math.max(0.2, distance));
      },
      setToneMapping(mode: 'default' | 'none' | 'aces', exposure: number): void {
        const u = getUniforms();
        if (!u) return;
        if (u.uToneMappingMode) {
          u.uToneMappingMode.value = mode === 'none' ? 0.0 : 1.0;
        }
        if (u.uExposure && Number.isFinite(exposure)) {
          u.uExposure.value = Math.max(0, exposure);
        }
      },
      render(w: number, h: number): boolean {
        if (disposed || isDisabled || !composer) return false;
        if (w !== lastW || h !== lastH) {
          handle.setSize(w, h);
        }
        const u = getUniforms();
        if (u) {
          if (u.uCameraNear) u.uCameraNear.value = Math.max(0.01, camera.near);
          if (u.uCameraFar) u.uCameraFar.value = Math.max(1, camera.far);
          if (depthTexture && u.tDepth) u.tDepth.value = depthTexture;
        }
        // Prevent double tone-mapping: compositePass performs the single ACESFilmic + linear->sRGB pass.
        const prevToneMapping = renderer.toneMapping;
        const prevExposure = renderer.toneMappingExposure;
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.toneMappingExposure = 1.0;
        try {
          composer.render();
        } finally {
          renderer.toneMapping = prevToneMapping;
          renderer.toneMappingExposure = prevExposure;
        }
        return true;
      },
      setSize(w: number, h: number): void {
        if (disposed || !composer) return;
        const sw = Math.max(32, Math.round(w));
        const sh = Math.max(32, Math.round(h));
        lastW = sw;
        lastH = sh;
        const hw = Math.max(32, Math.round(sw * 0.5));
        const hh = Math.max(32, Math.round(sh * 0.5));
        composer.setSize(sw, sh);
        if (bloomPass) {
          bloomPass.resolution.set(hw, hh);
        }
        const u = getUniforms();
        if (u?.uResolution) {
          const v = u.uResolution.value;
          if (v && typeof (v as ThreeNS.Vector2).set === 'function') {
            (v as ThreeNS.Vector2).set(sw, sh);
          } else {
            u.uResolution.value = [sw, sh];
          }
        }
      },
      dispose(): void {
        if (disposed) return;
        disposed = true;
        const seenTargets = new Set<unknown>();
        const safeDisposeTarget = (rt: ThreeNS.WebGLRenderTarget | null | undefined) => {
          if (!rt || seenTargets.has(rt)) return;
          seenTargets.add(rt);
          try {
            rt.dispose?.();
          } catch {
            // Safe cleanup on already-lost contexts
          }
        };
        try {
          if (bloomPass && typeof bloomPass.dispose === 'function') bloomPass.dispose();
        } catch {
          // Safe cleanup
        }
        try {
          if (compositePass) {
            if (typeof compositePass.dispose === 'function') compositePass.dispose();
            if (compositePass.material && typeof compositePass.material.dispose === 'function') {
              compositePass.material.dispose();
            }
          }
        } catch {
          // Safe cleanup
        }
        try {
          if (depthTexture && typeof depthTexture.dispose === 'function') {
            depthTexture.dispose();
          }
        } catch {
          // Safe cleanup
        }
        safeDisposeTarget(composer?.renderTarget1);
        safeDisposeTarget(composer?.renderTarget2);
        safeDisposeTarget(hdrTarget);
        try {
          if (composer && typeof composer.dispose === 'function') composer.dispose();
        } catch {
          // Safe cleanup
        }
      },
    };
    return handle;
  } catch {
    try {
      depthTexture?.dispose?.();
    } catch {
      // Ignore partial-build cleanup errors
    }
    try {
      hdrTarget?.dispose?.();
    } catch {
      // Ignore partial-build cleanup errors
    }
    try {
      bloomPass?.dispose?.();
    } catch {
      // Ignore partial-build cleanup errors
    }
    try {
      compositePass?.dispose?.();
    } catch {
      // Ignore partial-build cleanup errors
    }
    return null;
  }
}
