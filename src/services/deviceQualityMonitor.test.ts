import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeNextQualityTier,
  createDeviceQualityMonitor,
  DEVICE_QUALITY_TIER_BUDGETS,
  getDisabledQualitySnapshot,
} from './deviceQualityMonitor';

test('deviceQualityMonitor returns shared frozen snapshot when disabled or omitted (zero overhead)', () => {
  const disabled = getDisabledQualitySnapshot();
  assert.equal(Object.isFrozen(disabled), true);
  assert.equal(disabled.active, false);

  const mon = createDeviceQualityMonitor();
  assert.equal(mon.isEnabled, false);
  assert.equal(mon.recordFrame(40), disabled);
  assert.equal(mon.getSnapshot(), disabled);

  const monOff = createDeviceQualityMonitor({ enabled: false, initialTier: 'cool' });
  assert.equal(monOff.isEnabled, false);
  assert.equal(monOff.recordFrame(35), disabled);
});

test('deviceQualityMonitor enforces hysteresis thresholds to avoid rapid tier oscillation', () => {
  const mon = createDeviceQualityMonitor({
    enabled: true,
    windowSize: 10,
    minSamplesBeforeAdjust: 4,
    hysteresisFrames: 5,
    targetFps: 60,
    initialTier: 'high',
  });

  // 3 slow frames: still below minSamplesBeforeAdjust -> remains high
  for (let i = 0; i < 3; i++) {
    assert.equal(mon.recordFrame(24).suggestedTier, 'high');
  }

  // Feed slow frames (~41 fps = 24ms) — should NOT switch before 5 consecutive hysteresis frames
  let switchedAt = -1;
  for (let i = 1; i <= 10; i++) {
    const snap = mon.recordFrame(24);
    if (snap.recommendationChanged) {
      switchedAt = i;
      assert.equal(snap.suggestedTier, 'balanced');
      assert.equal(snap.budget, DEVICE_QUALITY_TIER_BUDGETS.balanced);
      break;
    }
  }
  assert.equal(switchedAt, 5, 'Should wait exact hysteresisFrames before switching high -> balanced');

  // Single fast spike should NOT immediately jump back to high
  assert.equal(mon.recordFrame(12).suggestedTier, 'balanced');

  // Reset returns cleanly to initial tier and zero sampleCount
  mon.reset();
  const afterReset = mon.getSnapshot();
  assert.equal(afterReset.tier, 'high');
  assert.equal(afterReset.sampleCount, 0);
});

test('deviceQualityMonitor downgrades to cool on sustained heavy load and upgrades cleanly on recovery', () => {
  assert.equal(computeNextQualityTier('high', 60, 60), 'high');
  assert.equal(computeNextQualityTier('high', 42, 60), 'balanced');
  assert.equal(computeNextQualityTier('balanced', 28, 60), 'cool');
  // Hysteresis dead-band: 49 fps stays balanced instead of oscillating back to high
  assert.equal(computeNextQualityTier('balanced', 49, 60), 'balanced');
  // Clear recovery climbs back
  assert.equal(computeNextQualityTier('cool', 45, 60), 'balanced');
  assert.equal(computeNextQualityTier('balanced', 58, 60), 'high');

  const mon = createDeviceQualityMonitor({
    enabled: true,
    windowSize: 8,
    minSamplesBeforeAdjust: 4,
    hysteresisFrames: 4,
    targetFps: 60,
    initialTier: 'high',
  });

  // Heavy frames (40ms -> 25 fps) trigger cool tier
  let lastSnap = mon.getSnapshot();
  for (let i = 0; i < 12; i++) {
    lastSnap = mon.recordFrame(40);
  }
  assert.equal(lastSnap.suggestedTier, 'cool');
  assert.equal(lastSnap.budget.maxShadowBlurPx, 0);
  assert.equal(lastSnap.budget.allowDofPass, false);

  // Sustained smooth 60fps frames (16ms -> 62.5 fps) recover back to high
  for (let i = 0; i < 16; i++) {
    lastSnap = mon.recordFrame(16);
  }
  assert.equal(lastSnap.suggestedTier, 'high');
  assert.equal(lastSnap.budget.particleMultiplier, 1.0);
});
