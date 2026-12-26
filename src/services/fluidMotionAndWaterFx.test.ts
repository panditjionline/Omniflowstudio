import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCinematicCameraFrame,
  drawLiquidWaterShimmerHighlights,
  drawSceneEntityWaterReflection,
  evaluateAutoTransitionSquashStretch,
} from './blueprintCinematicFx';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';

function createRecordingCanvas2dSpy() {
  let gradientAllocations = 0;
  let filterSetCount = 0;
  let maxShadowBlurSeen = 0;
  let maxEffectiveAlpha = 0;
  let strokeCalls = 0;
  let ellipseCalls = 0;
  let fillCalls = 0;
  let drawImageCalls = 0;
  let currentGlobalAlpha = 1;
  const alphaStack: number[] = [];

  const extractColorAlpha = (style: unknown): number => {
    if (typeof style !== 'string') return 1;
    const m = style.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9]*\.?[0-9]+)\s*\)/i);
    if (m) {
      const a = Number(m[1]);
      return Number.isFinite(a) ? a : 1;
    }
    return 1;
  };

  const mockGrad = { addColorStop: () => {} };
  const rawCtx: Record<string, unknown> = {
    canvas: { width: 1080, height: 1920 },
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    shadowColor: 'transparent',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save: () => {
      alphaStack.push(currentGlobalAlpha);
    },
    restore: () => {
      const prev = alphaStack.pop();
      if (prev !== undefined) currentGlobalAlpha = prev;
    },
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    arc: () => {},
    arcTo: () => {},
    ellipse: () => {
      ellipseCalls++;
    },
    rect: () => {},
    roundRect: () => {},
    clip: () => {},
    translate: () => {},
    scale: () => {},
    rotate: () => {},
    transform: () => {},
    setTransform: () => {},
    resetTransform: () => {},
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    clearRect: () => {},
    fillRect: () => {
      fillCalls++;
    },
    strokeRect: () => {
      strokeCalls++;
    },
    fill: () => {
      fillCalls++;
      const eff = currentGlobalAlpha * extractColorAlpha(rawCtx.fillStyle);
      if (eff > maxEffectiveAlpha) maxEffectiveAlpha = eff;
    },
    stroke: () => {
      strokeCalls++;
      const eff = currentGlobalAlpha * extractColorAlpha(rawCtx.strokeStyle);
      if (eff > maxEffectiveAlpha) maxEffectiveAlpha = eff;
    },
    drawImage: () => {
      drawImageCalls++;
      if (currentGlobalAlpha > maxEffectiveAlpha) {
        maxEffectiveAlpha = currentGlobalAlpha;
      }
    },
    fillText: () => {},
    strokeText: () => {},
    measureText: (txt: string) => ({ width: String(txt || '').length * 9 }),
    setLineDash: () => {},
    createLinearGradient: () => {
      gradientAllocations++;
      return mockGrad;
    },
    createRadialGradient: () => {
      gradientAllocations++;
      return mockGrad;
    },
    createPattern: () => null,
  };

  Object.defineProperty(rawCtx, 'filter', {
    get: () => 'none',
    set: (val: string) => {
      if (val && val !== 'none') filterSetCount++;
    },
  });
  Object.defineProperty(rawCtx, 'shadowBlur', {
    get: () => 0,
    set: (val: number) => {
      if (typeof val === 'number' && val > maxShadowBlurSeen) {
        maxShadowBlurSeen = val;
      }
    },
  });
  Object.defineProperty(rawCtx, 'globalAlpha', {
    get: () => currentGlobalAlpha,
    set: (val: number) => {
      if (typeof val === 'number' && Number.isFinite(val)) {
        currentGlobalAlpha = val;
      }
    },
  });

  return {
    ctx: rawCtx as unknown as CanvasRenderingContext2D,
    stats: () => ({
      gradientAllocations,
      filterSetCount,
      maxShadowBlurSeen,
      maxEffectiveAlpha,
      strokeCalls,
      ellipseCalls,
      fillCalls,
      drawImageCalls,
    }),
  };
}

test('1. evaluateAutoTransitionSquashStretch provides joint-safe volume-preserving overshoot & decays cleanly', () => {
  const entry = evaluateAutoTransitionSquashStretch({
    localSec: 0.11,
    globalSec: 2.11,
    isJumping: false,
    isSeated: false,
  });
  assert.ok(Math.abs(entry.scaleX * entry.scaleY - 1) < 1e-6, 'Volume preservation scaleX*scaleY===1');
  assert.ok(Math.abs(entry.scaleY - 1) > 0.004, 'Should provide subtle settle elasticity on entry');
  assert.ok(Math.abs(entry.scaleY - 1) <= 0.045, 'Overshoot stays subtle and non-distorting');

  const settled = evaluateAutoTransitionSquashStretch({
    localSec: 0.9,
    globalSec: 2.9,
    isJumping: false,
    isSeated: false,
  });
  assert.equal(settled.scaleX, 1);
  assert.equal(settled.scaleY, 1);
  assert.equal(settled.offsetY, 0);

  const jumping = evaluateAutoTransitionSquashStretch({
    localSec: 0.1,
    globalSec: 2.1,
    isJumping: true,
    isSeated: false,
  });
  assert.deepEqual(jumping, { scaleX: 1, scaleY: 1, offsetY: 0 });
});

test('2. parallax_glide produces smooth dual-axis S-curve camera progression across shot duration', () => {
  const frames = [0, 0.25, 0.5, 0.75, 1].map((p) =>
    computeCinematicCameraFrame({
      width: 1080,
      height: 1920,
      shot: {
        durationSec: 4,
        narration: 'Glide test',
        cameraMove: 'parallax_glide',
        depthPreset: 'cinema_25d',
      },
      sceneProgress: p,
      pulse: 0.2,
      globalSec: p * 4,
    }),
  );

  for (const f of frames) {
    assert.ok(Number.isFinite(f.offsetX) && Number.isFinite(f.offsetY) && Number.isFinite(f.stageScale));
  }
  assert.ok(frames[4].offsetX > frames[0].offsetX, 'Horizontal glide advances smoothly left-to-right');
  assert.ok(frames[2].stageScale >= frames[0].stageScale, 'Smooth sinusoidal push arc mid-shot');
});

test('3. drawLiquidWaterShimmerHighlights runs with ZERO gradient allocations and zero ctx.filter/shadowBlur', () => {
  const spy = createRecordingCanvas2dSpy();
  drawLiquidWaterShimmerHighlights(spy.ctx, {
    left: -500,
    top: -120,
    width: 1000,
    height: 240,
    globalSec: 1.4,
    deformSpeed: 2.4,
    seed: 1,
    tintColor: '#E0F2FE',
  });
  const s = spy.stats();
  assert.equal(s.gradientAllocations, 0, 'Must allocate 0 CanvasGradients per frame');
  assert.equal(s.filterSetCount, 0);
  assert.equal(s.maxShadowBlurSeen, 0);
  assert.ok(s.strokeCalls >= 16, 'Expected multi-pass shimmer ripple strokes');
});

test('4. drawSceneEntityWaterReflection enforces alpha <= 0.18, zero filter/blur, and works with procedural & sprite entities', () => {
  const procSpy = createRecordingCanvas2dSpy();
  drawSceneEntityWaterReflection(procSpy.ctx, {
    x: 540,
    surfaceY: 1420,
    bandTopY: 1380,
    bandBottomY: 1920,
    entityWidthPx: 72,
    entityHeightPx: 150,
    tintColor: '#38BDF8',
    shimmerColor: '#E0F2FE',
    globalSec: 2.2,
    maxAlpha: 0.35, // Intentionally over-requested to verify strict <= 0.18 cap
  });
  const ps = procSpy.stats();
  assert.equal(ps.gradientAllocations, 0);
  assert.equal(ps.filterSetCount, 0);
  assert.equal(ps.maxShadowBlurSeen, 0);
  assert.equal(ps.ellipseCalls, 5);
  assert.equal(ps.strokeCalls, 3);
  assert.ok(ps.maxEffectiveAlpha <= 0.18 + 1e-6, 'Reflection opacity stays capped <= 0.18');

  const spriteSpy = createRecordingCanvas2dSpy();
  drawSceneEntityWaterReflection(spriteSpy.ctx, {
    x: 540,
    surfaceY: 1420,
    bandTopY: 1380,
    bandBottomY: 1920,
    entityWidthPx: 72,
    entityHeightPx: 150,
    tintColor: '#38BDF8',
    globalSec: 2.2,
    maxAlpha: 0.16,
    spriteImage: {} as unknown as CanvasImageSource,
    spriteNaturalW: 256,
    spriteNaturalH: 512,
  });
  const ss = spriteSpy.stats();
  assert.equal(ss.drawImageCalls, 5, 'Expected 5 wave-sliced sprite reflection strips');
  assert.ok(ss.maxEffectiveAlpha <= 0.18 + 1e-6);
});

test('5. drawBlueprint2dScene renders liquid water + cloth surfaceDeform + glossy rain floor reflections at 60fps safety', () => {
  const spy = createRecordingCanvas2dSpy();
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1080,
    height: 1920,
    shot: {
      durationSec: 4,
      narration: 'River waves and cloth banner flow smoothly.',
      background: 'minimal_studio',
      cameraMove: 'parallax_glide',
      lightingMood: 'neon',
      ambientEffect: 'rain',
      backgroundShapes: [
        {
          id: 'river_band',
          kind: 'rect',
          x: 50,
          y: 84,
          w: 100,
          h: 32,
          fill: '#0F4C81',
          surfaceDeform: 'liquid',
          deformAmp: 1.4,
          deformSpeed: 2.4,
        },
      ],
      layers: [
        {
          id: 'banner_layer',
          kind: 'shapes',
          zDepth: 0.3,
          shapes: [
            {
              kind: 'polygon',
              points: [
                { x: 20, y: 20 },
                { x: 35, y: 20 },
                { x: 35, y: 36 },
                { x: 20, y: 36 },
              ],
              fill: '#F59E0B',
              surfaceDeform: 'cloth',
              deformAmp: 1.2,
              deformSpeed: 2.2,
            },
          ],
        },
      ],
      characters: [
        {
          id: 'hero',
          name: 'Hero',
          role: 'founder',
          x: 50,
          y: 74,
          action: 'speaking',
          appearance: { hairStyle: 'long', gender: 'male' },
        },
      ],
    },
    localSec: 0.25,
    sceneProgress: 0.1,
    globalSec: 1.25,
    primaryBg: '#090D16',
    secondaryBg: '#1E293B',
    accentColor: '#38BDF8',
    metallicAccent: '#FDE68A',
    driverState: {
      mouthOpenness: 0.4,
      blinkAmount: 0,
      headTiltRad: 0.02,
      gestureBoost: 0.3,
      energyPulse: 0.25,
      impactBoost: 0,
      customOverlayDraws: [],
    },
  });

  const s = spy.stats();
  assert.equal(s.filterSetCount, 0, 'Must never set ctx.filter');
  assert.ok(s.maxShadowBlurSeen <= 6, `Must maintain zero heavy ctx.shadowBlur (got ${s.maxShadowBlurSeen})`);
  assert.ok(s.strokeCalls > 10 && s.fillCalls > 10, 'Rendered character, deformed cloth, and water shimmer');
});
