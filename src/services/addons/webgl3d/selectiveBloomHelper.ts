/**
 * OmniFlow Phase 3 Three.js Helper: Lightweight Selective Bloom / Glow
 * - Primary path (GPU, balanced/master, opaque scene): `EffectComposer` + `UnrealBloomPass` at `0.5x` res
 * - Safe fallback (draft, software GL, transparent hybrid sandwich, or unavailable addons):
 *   Shared-texture additive radial `THREE.Sprite` halos (zero post-processing passes).
 *
 * Zero top-level runtime `three` import (`import type` only).
 */

import type * as ThreeNS from 'three';
import type { NormalizedWebgl3dBloom } from './phase3QualityAndFx';

export interface PostFxAddonConstructors {
  EffectComposer: new (
    renderer: ThreeNS.WebGLRenderer,
  ) => {
    setSize: (w: number, h: number) => void;
    render: () => void;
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
}

export interface SelectiveBloomComposerHandle {
  render: (backW: number, backH: number) => boolean;
  setSize: (backW: number, backH: number) => void;
  dispose: () => void;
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

    return {
      render(w: number, h: number): boolean {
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
