import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_MOBILE_ADDON_PARTICLES,
  applyColorGradingAddon,
  applyDepthOfFieldBandMask,
  computeCameraShakeOffset,
  computeDeterministicParticleState,
  drawExtendedParticleEmitter,
  hasExtendedParticleEmitterAddon,
  normalizeColorGradingParams,
} from './weatherLensGradeAddon';
import {
  computeCinematicCameraFrame,
  drawBlueprintParticleEmitters,
} from '../blueprintCinematicFx';
import { createCompactAiBuilderContract } from '../blueprintSchemaValidator';

test('hasExtendedParticleEmitterAddon skips legacy emitters and detects Phase 3 keys', () => {
  assert.equal(hasExtendedParticleEmitterAddon({ shape: 'spark', count: 12 }), false);
  assert.equal(hasExtendedParticleEmitterAddon({ shape: 'circle', turbulence: 0, trailLength: 0 }), false);
  assert.equal(hasExtendedParticleEmitterAddon({ shape: 'line' }), true);
  assert.equal(hasExtendedParticleEmitterAddon({ shape: 'glow' }), true);
  assert.equal(hasExtendedParticleEmitterAddon({ shape: 'circle', turbulence: 0.4 }), true);
  assert.equal(hasExtendedParticleEmitterAddon({ shape: 'circle', trailLength: 18 }), true);
});

test('computeDeterministicParticleState is seek-exact and applies turbulence', () => {
  const baseParams = {
    seed: 101,
    globalSec: 2.35,
    lifeSec: 3,
    ox: 540,
    oy: 960,
    spanW: 1080,
    spanH: 1920,
    vxBase: 80,
    vyBase: 400,
    wind: 20,
    gravity: 120,
    turbulence: 0,
  };
  const a = computeDeterministicParticleState(baseParams);
  const b = computeDeterministicParticleState({ ...baseParams, globalSec: 9.1 });
  const aAgain = computeDeterministicParticleState(baseParams);
  assert.deepEqual(a, aAgain);
  assert.notEqual(a.py, b.py);

  const turb = computeDeterministicParticleState({ ...baseParams, turbulence: 1.2 });
  assert.ok(turb.px !== a.px || turb.py !== a.py, 'Turbulence should perturb deterministic position');
});

test('drawExtendedParticleEmitter batches line rain into single beginPath+stroke with zero shadowBlur and caps count', () => {
  let beginPathCount = 0;
  let strokeCount = 0;
  let moveToCount = 0;
  let lineToCount = 0;
  let maxShadowBlur = 0;

  const mockCtxObj = {
    shadowBlur: 12,
    shadowColor: '#fff',
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save() {},
    restore() {},
    beginPath() {
      beginPathCount++;
    },
    moveTo() {
      moveToCount++;
    },
    lineTo() {
      lineToCount++;
    },
    stroke() {
      maxShadowBlur = Math.max(maxShadowBlur, mockCtxObj.shadowBlur);
      strokeCount++;
    },
    arc() {},
    fill() {},
  };
  const mockCtx = mockCtxObj as unknown as CanvasRenderingContext2D;

  const handled = drawExtendedParticleEmitter(mockCtx, {
    emitter: {
      x: 0.5,
      y: 0.5,
      width: 1,
      height: 1,
      shape: 'line',
      count: 500,
      vx: -0.2,
      vy: 1.0,
      trailLength: 32,
      color: '#BAE6FD',
    },
    emitterIndex: 0,
    width: 1080,
    height: 1920,
    globalSec: 1.25,
    accent: '#FDE68A',
  });

  assert.equal(handled, true);
  assert.equal(beginPathCount, 1, 'Rain lines must batch into a single beginPath()');
  assert.equal(strokeCount, 1, 'Rain lines must draw in a single stroke()');
  assert.equal(maxShadowBlur, 0, 'Rain lines must never use shadowBlur');
  assert.ok(
    moveToCount > 0 && moveToCount <= MAX_MOBILE_ADDON_PARTICLES && moveToCount === lineToCount,
    `Expected batched line count <= ${MAX_MOBILE_ADDON_PARTICLES}, got ${moveToCount}`,
  );

  // Also confirm drawBlueprintParticleEmitters delegates cleanly without throwing
  drawBlueprintParticleEmitters(mockCtx, {
    width: 1080,
    height: 1920,
    emitters: [{ x: 0.5, y: 0.5, shape: 'glow', count: 20, color: '#FDE68A' }],
    targetLayer: 'foreground',
    globalSec: 1.0,
    accent: '#FDE68A',
  });
});

test('computeCameraShakeOffset clamps bounds, gates by startT/endT, and integrates into computeCinematicCameraFrame', () => {
  const shake = { amp: 999, freq: 99, startT: 0.2, endT: 0.8 };
  assert.deepEqual(computeCameraShakeOffset(shake, 0.1, 1.0), { x: 0, y: 0, rotRad: 0 });
  assert.deepEqual(computeCameraShakeOffset(shake, 0.9, 1.0), { x: 0, y: 0, rotRad: 0 });

  const mid1 = computeCameraShakeOffset(shake, 0.5, 1.23);
  const mid2 = computeCameraShakeOffset(shake, 0.5, 1.23);
  assert.deepEqual(mid1, mid2);
  assert.ok(Math.abs(mid1.x) <= 40 && Math.abs(mid1.y) <= 40);
  assert.ok(Math.abs(mid1.rotRad) <= 0.04);
  assert.ok(Math.hypot(mid1.x, mid1.y) > 0.1, 'Shake should be non-zero inside active window');

  // Verify computeCinematicCameraFrame stays identical when shake is omitted
  const baseShot = {
    shotId: 's1',
    narration: '',
    durationSec: 4,
    cameraMove: 'static_crisp' as const,
  };
  const legacyFrame = computeCinematicCameraFrame({
    shot: baseShot,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 1.23,
    width: 1080,
    height: 1920,
  });
  const shakenFrame = computeCinematicCameraFrame({
    shot: { ...baseShot, shake: { amp: 16, freq: 10, startT: 0.1, endT: 0.9 } } as typeof baseShot,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 1.23,
    width: 1080,
    height: 1920,
  });
  assert.ok(
    shakenFrame.offsetX !== legacyFrame.offsetX || shakenFrame.offsetY !== legacyFrame.offsetY,
    'Explicit shake should offset camera frame matrix',
  );
});

test('colorGrading skips identity defaults, clamps ranges, and skips filter pass for tint/vignette only', () => {
  assert.equal(normalizeColorGradingParams(undefined), null);
  assert.equal(
    normalizeColorGradingParams({ contrast: 1, saturation: 1, brightness: 1, vignette: 0, tintOpacity: 0 }),
    null,
  );
  assert.equal(
    normalizeColorGradingParams({ tintHex: '#FF000088', tintOpacity: 0.5 }),
    null,
    '8-digit hex should be rejected',
  );

  const tintOnly = normalizeColorGradingParams({
    contrast: 1,
    saturation: 1,
    brightness: 1,
    tintHex: '#ffaa00',
    tintOpacity: 0.9,
    vignette: 2.0,
  })!;
  assert.equal(tintOnly.needsFilterPass, false);
  assert.equal(tintOnly.tintHex, '#FFAA00');
  assert.equal(tintOnly.tintOpacity, 0.6);
  assert.equal(tintOnly.vignette, 1);

  const graded = normalizeColorGradingParams({ contrast: 5, saturation: -2, brightness: 0.05 })!;
  assert.equal(graded.needsFilterPass, true);
  assert.equal(graded.contrast, 2.5);
  assert.equal(graded.saturation, 0);
  assert.equal(graded.brightness, 0.2);

  let fillRectCount = 0;
  let filterSetCount = 0;
  const mockCtx = {
    canvas: null,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    set filter(_v: string) {
      filterSetCount++;
    },
    get filter() {
      return 'none';
    },
    save() {},
    restore() {},
    fillRect() {
      fillRectCount++;
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
  } as unknown as CanvasRenderingContext2D;

  assert.equal(applyColorGradingAddon(mockCtx, 1080, 1920, { contrast: 1, saturation: 1, brightness: 1 }), false);
  assert.equal(fillRectCount, 0);
  assert.equal(filterSetCount, 0);

  assert.equal(
    applyColorGradingAddon(mockCtx, 1080, 1920, { tintHex: '#F59E0B', tintOpacity: 0.2, vignette: 0.35 }),
    true,
  );
  assert.equal(fillRectCount, 2, 'Tint wash + vignette should execute 2 fast fillRect calls');
  assert.equal(filterSetCount, 0, 'Filter must not run when contrast/saturation/brightness are 1.0');
});

test('applyDepthOfFieldBandMask safely no-ops when omitted or blurAmount <= 0.1', () => {
  const mockCtx = {} as CanvasRenderingContext2D;
  assert.equal(applyDepthOfFieldBandMask(mockCtx, { width: 1080, height: 1920 }), false);
  assert.equal(
    applyDepthOfFieldBandMask(mockCtx, { width: 1080, height: 1920, depthOfField: { focusZ: 0.5, blurPx: 2 } }),
    false,
  );
  assert.equal(
    applyDepthOfFieldBandMask(mockCtx, { width: 1080, height: 1920, depthOfField: { focalY: 0.5, blurAmount: 0 } }),
    false,
  );
});

test('_aiBuilderContract.optionalAddons marks all Phase 3 and Phase 4 blocks active', () => {
  const addons = createCompactAiBuilderContract().optionalAddons!;
  assert.equal((addons.particleEmittersPlus as Record<string, unknown>).status, 'active');
  assert.equal((addons.cameraLensRig as Record<string, unknown>).status, 'active');
  assert.equal((addons.colorGrading as Record<string, unknown>).status, 'active');
  assert.equal((addons.webgl3d as Record<string, unknown>).status, 'active');
});
