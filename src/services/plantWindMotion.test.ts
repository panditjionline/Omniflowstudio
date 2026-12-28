import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluatePlantWindOffset,
  getNeutralPlantWindState,
  isPlantWindEnabled,
} from './plantWindMotion';

test('plantWindMotion returns frozen neutral state when omitted or disabled (zero alloc)', () => {
  const neutral = getNeutralPlantWindState();
  assert.equal(isPlantWindEnabled(undefined), false);
  assert.equal(isPlantWindEnabled({ enabled: false, mode: 'gust' }), false);
  assert.equal(evaluatePlantWindOffset(1.5), neutral);
  assert.equal(evaluatePlantWindOffset(1.5, { enabled: false }), neutral);
  assert.equal(neutral.active, false);
  assert.equal(neutral.swayX, 0);
  assert.equal(neutral.bendDeg, 0);
  assert.equal(neutral.growthScale, 1);
});

test('plantWindMotion keeps base grounded at heightRatio=0 and scales sway toward tip', () => {
  const base = evaluatePlantWindOffset(0.8, { enabled: true, mode: 'breeze', strength: 1 }, 0);
  const mid = evaluatePlantWindOffset(0.8, { enabled: true, mode: 'breeze', strength: 1 }, 0.5);
  const tip = evaluatePlantWindOffset(0.8, { enabled: true, mode: 'breeze', strength: 1 }, 1);

  assert.equal(base.active, true);
  assert.equal(base.swayX, 0);
  assert.equal(base.bendDeg, 0);
  assert.ok(Math.abs(tip.bendDeg) > Math.abs(mid.bendDeg));
  assert.ok(Math.abs(tip.swayX) > Math.abs(mid.swayX));
});

test('plantWindMotion desyncs plants with phaseOffset and supports gust & growthReveal', () => {
  const calm = evaluatePlantWindOffset(1.2, { enabled: true, mode: 'calm', strength: 1 });
  const gust = evaluatePlantWindOffset(1.2, { enabled: true, mode: 'gust', strength: 1 });
  assert.ok(Math.abs(gust.bendDeg) > Math.abs(calm.bendDeg));

  const plantA = evaluatePlantWindOffset(0.9, { enabled: true, mode: 'breeze', phaseOffset: 0 });
  const plantB = evaluatePlantWindOffset(0.9, { enabled: true, mode: 'breeze', phaseOffset: 1.7 });
  assert.notEqual(plantA.phaseRad, plantB.phaseRad);

  const sproutStart = evaluatePlantWindOffset(0.5, {
    enabled: true,
    growthReveal: true,
    growthProgress: 0,
  });
  const sproutMid = evaluatePlantWindOffset(0.5, {
    enabled: true,
    growthReveal: true,
    growthProgress: 0.5,
  });
  const sproutDone = evaluatePlantWindOffset(0.5, {
    enabled: true,
    growthReveal: true,
    growthProgress: 1,
  });
  assert.equal(sproutStart.growthScale, 0);
  assert.ok(sproutMid.growthScale > 0.5 && sproutMid.growthScale < 1);
  assert.equal(sproutDone.growthScale, 1);
});
