import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCinematicCameraFrame,
  computeLightningStrikeState,
  drawDeterministicAmbientEffect,
  drawLightningFlashOverlay,
  drawPostStageLightingMoodWash,
  drawVolumetricLightShafts,
} from './blueprintCinematicFx';

interface RecordedStop {
  offset: number;
  color: string;
}

function createMockCtx() {
  const gradients: RecordedStop[][] = [];
  let fillRectCalls = 0;
  let strokeCalls = 0;
  let compositeOps: string[] = [];

  const makeGrad = () => {
    const stops: RecordedStop[] = [];
    gradients.push(stops);
    return {
      addColorStop(offset: number, color: string) {
        stops.push({ offset, color });
      },
    };
  };

  let curComposite = 'source-over';
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    get globalCompositeOperation() {
      return curComposite;
    },
    set globalCompositeOperation(v: string) {
      curComposite = v;
      compositeOps.push(v);
    },
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {
      strokeCalls += 1;
    },
    fillRect() {
      fillRectCalls += 1;
    },
    createLinearGradient: () => makeGrad(),
    createRadialGradient: () => makeGrad(),
  } as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    gradients,
    getFillRectCalls: () => fillRectCalls,
    getStrokeCalls: () => strokeCalls,
    getCompositeOps: () => compositeOps,
  };
}

function extractAlpha(rgba: string): number {
  const m = rgba.match(/rgba\([^)]+,\s*([0-9.]+)\s*\)/i);
  return m ? Number(m[1]) : 1;
}

test('computeLightningStrikeState produces calm silence between strikes and damped double-flicker jolt during strikes', () => {
  const calm = computeLightningStrikeState(0.05);
  assert.equal(calm.isStrike, false);
  assert.equal(calm.flashEnv, 0);
  assert.equal(calm.shakeX, 0);
  assert.equal(calm.shakeY, 0);

  // Peak primary window: cycleLen 3.2 -> phase ~0.165 => globalSec ~0.528
  const peak = computeLightningStrikeState(3.2 * 0.165);
  assert.equal(peak.isStrike, true);
  assert.ok(peak.flashEnv > 0.3, `Expected strong flashEnv, got ${peak.flashEnv}`);
  assert.ok(Math.abs(peak.shakeX) <= 10.5 && Math.abs(peak.shakeY) <= 10.5);

  // Aftershock window: phase ~0.245 => globalSec ~0.784
  const aftershock = computeLightningStrikeState(3.2 * 0.245);
  assert.equal(aftershock.isStrike, true);
  assert.ok(aftershock.flashEnv > 0.4, `Expected aftershock flashEnv, got ${aftershock.flashEnv}`);
});

test('drawLightningFlashOverlay enforces <= 0.30 veil alpha and stays silent outside strike window', () => {
  const calmMock = createMockCtx();
  drawLightningFlashOverlay({
    ctx: calmMock.ctx,
    width: 1080,
    height: 1920,
    globalSec: 0.05,
    glowIntensity: 1.5,
  });
  assert.equal(calmMock.getFillRectCalls(), 0);

  const strikeMock = createMockCtx();
  drawLightningFlashOverlay({
    ctx: strikeMock.ctx,
    width: 1080,
    height: 1920,
    globalSec: 3.2 * 0.245,
    glowIntensity: 1.8,
  });
  assert.equal(strikeMock.getFillRectCalls(), 1);
  assert.ok(strikeMock.getCompositeOps().includes('screen'));
  for (const stops of strikeMock.gradients) {
    for (const s of stops) {
      assert.ok(extractAlpha(s.color) <= 0.301, `Flash veil stop exceeded 0.30 cap: ${s.color}`);
    }
  }
});

test('drawDeterministicAmbientEffect renders multi-pass forked lightning with glow bloom', () => {
  const mock = createMockCtx();
  drawDeterministicAmbientEffect({
    ctx: mock.ctx,
    width: 1080,
    height: 1920,
    effect: 'lightning',
    globalSec: 3.2 * 0.245,
    accent: '#38BDF8',
    metallic: '#E0F2FE',
    glowIntensity: 1.3,
  });
  assert.ok(mock.getFillRectCalls() >= 1);
  // Main bolt (3 passes) + upper fork (3 passes) + lower fork (3 passes) = 9 strokes
  assert.equal(mock.getStrokeCalls(), 9);
  assert.ok(mock.getCompositeOps().includes('screen'));
});

test('drawVolumetricLightShafts and drawPostStageLightingMoodWash scale visibly with glowIntensity', () => {
  const lowShaft = createMockCtx();
  drawVolumetricLightShafts(lowShaft.ctx, {
    width: 1080,
    height: 1920,
    volumetricLayers: 3,
    globalSec: 1.2,
    lightColor: '#FDE68A',
    isWarmSky: true,
    glowIntensity: 0.6,
  });
  const highShaft = createMockCtx();
  drawVolumetricLightShafts(highShaft.ctx, {
    width: 1080,
    height: 1920,
    volumetricLayers: 3,
    globalSec: 1.2,
    lightColor: '#FDE68A',
    isWarmSky: true,
    glowIntensity: 1.5,
  });
  const lowPeak = extractAlpha(lowShaft.gradients[1][0].color);
  const highPeak = extractAlpha(highShaft.gradients[1][0].color);
  assert.ok(highPeak > lowPeak, `Expected high glowIntensity shafts (${highPeak}) > low (${lowPeak})`);
  assert.ok(highPeak >= 0.08, `Expected visible shaft alpha, got ${highPeak}`);

  const moodLow = createMockCtx();
  drawPostStageLightingMoodWash({
    ctx: moodLow.ctx,
    width: 1080,
    height: 1920,
    mood: 'dramatic_night',
    globalSec: 1.2,
    glowIntensity: 0.8,
  });
  const moodHigh = createMockCtx();
  drawPostStageLightingMoodWash({
    ctx: moodHigh.ctx,
    width: 1080,
    height: 1920,
    mood: 'dramatic_night',
    globalSec: 1.2,
    glowIntensity: 1.4,
  });
  const nightLowEdge = extractAlpha(moodLow.gradients[0][2].color);
  const nightHighEdge = extractAlpha(moodHigh.gradients[0][2].color);
  assert.ok(nightHighEdge > nightLowEdge);
});

test('computeCinematicCameraFrame adds lightning shake, keeps static_crisp still, and preserves DoF contracts', () => {
  const baseShot = {
    title: 'Storm',
    narration: '',
    cameraMove: 'slow_dolly' as const,
  };
  const normal = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: baseShot,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 3.2 * 0.245,
  });
  const lightning = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { ...baseShot, ambientEffect: 'lightning' },
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 3.2 * 0.245,
  });
  assert.notEqual(
    Math.hypot(lightning.offsetX - normal.offsetX, lightning.offsetY - normal.offsetY),
    0,
    'Expected lightning strike shake to perturb camera offset',
  );

  // static_crisp must still suppress breathing drift
  const staticA = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { narration: '', cameraMove: 'static_crisp' },
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 1.0,
  });
  const staticB = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { narration: '', cameraMove: 'static_crisp' },
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 2.3,
  });
  assert.equal(staticA.offsetX, staticB.offsetX);
  assert.equal(staticA.offsetY, staticB.offsetY);

  // Boolean DoF contract preserved (bg blurred, fg sharp)
  const boolDof = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { narration: '', depthOfField: true },
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 1.0,
  });
  assert.ok(boolDof.dofBlurBgPx >= 3.2);
  assert.equal(boolDof.dofBlurFgPx, 0);

  // Explicit focusZ enables foreground bokeh blur (> 0.45 triggers fg_cover offscreen blur)
  const layeredDof = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { narration: '', depthOfField: { focusZ: 0, blurPx: 5 } },
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 1.0,
  });
  assert.ok(layeredDof.dofBlurBgPx > 0.45);
  assert.ok(layeredDof.dofBlurFgPx > 0.45);
});
