import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getNeutralAvianLocomotionState,
  isAvianLocomotionEnabled,
  sampleAvianLocomotion,
  type AvianLocomotionConfig,
} from './avianLocomotion';

test('avianLocomotion returns shared frozen neutral state when omitted or disabled (zero overhead/mutation)', () => {
  const neutral = getNeutralAvianLocomotionState();
  assert.equal(Object.isFrozen(neutral), true);
  assert.equal(isAvianLocomotionEnabled(undefined), false);
  assert.equal(isAvianLocomotionEnabled({ enabled: false }), false);
  assert.equal(sampleAvianLocomotion(1.5), neutral);
  assert.equal(sampleAvianLocomotion(1.5, { enabled: false, mode: 'takeoff' }), neutral);
});

test('avianLocomotion produces smooth periodic phases and obeys wing/bank/pitch angle bounds', () => {
  const cfg: AvianLocomotionConfig = {
    enabled: true,
    mode: 'flap',
    flapFreqHz: 2.0,
    flapAmplitudeDeg: 40,
    sweepDeg: 18,
    bankDeg: 15,
    bobAmpPx: 8,
    featherTipLagRad: 0.6,
    minWingDeg: -50,
    maxWingDeg: 50,
  };

  // Period is 0.5s at 2 Hz; verify periodicity of wing angles and bob
  const s0 = sampleAvianLocomotion(0, cfg);
  const sPeriod = sampleAvianLocomotion(0.5, cfg);
  assert.equal(s0.active, true);
  assert.ok(Math.abs(s0.phaseRad - sPeriod.phaseRad) < 1e-6);
  assert.ok(Math.abs(s0.wingSweepDeg - sPeriod.wingSweepDeg) < 1e-6);
  assert.ok(Math.abs(s0.leftTipLagDeg - sPeriod.leftTipLagDeg) < 1e-6);
  assert.ok(Math.abs(s0.bodyBobY - sPeriod.bodyBobY) < 1e-6);

  // Sample densely across a full cycle and assert bounds + continuity
  let prevWing = s0.leftWingDeg;
  for (let i = 1; i <= 40; i++) {
    const sample = sampleAvianLocomotion((i / 40) * 0.5, cfg);
    assert.ok(sample.leftWingDeg >= -50 && sample.leftWingDeg <= 50);
    assert.ok(sample.rightWingDeg >= -50 && sample.rightWingDeg <= 50);
    assert.ok(sample.leftTipLagDeg >= -65 && sample.leftTipLagDeg <= 65);
    assert.ok(sample.bodyBankDeg >= -40 && sample.bodyBankDeg <= 40);
    assert.ok(sample.bodyPitchDeg >= -30 && sample.bodyPitchDeg <= 30);
    assert.ok(sample.phaseRad >= 0 && sample.phaseRad < Math.PI * 2);
    assert.ok(Math.abs(sample.leftWingDeg - prevWing) < 25, 'wing motion must be smooth without snaps');
    prevWing = sample.leftWingDeg;
  }
});

test('avianLocomotion distinguishes glide vs hover vs takeoff characteristics without mutating config', () => {
  const glideCfg: AvianLocomotionConfig = { enabled: true, mode: 'glide', flapAmplitudeDeg: 40, bankDeg: 18 };
  const takeoffCfg: AvianLocomotionConfig = { enabled: true, mode: 'takeoff', flapAmplitudeDeg: 40 };
  const snapshot = JSON.stringify({ glideCfg, takeoffCfg });

  let maxGlideWing = 0;
  let maxTakeoffWing = 0;
  for (let i = 0; i < 24; i++) {
    const t = i * 0.05;
    maxGlideWing = Math.max(maxGlideWing, Math.abs(sampleAvianLocomotion(t, glideCfg).leftWingDeg));
    maxTakeoffWing = Math.max(maxTakeoffWing, Math.abs(sampleAvianLocomotion(t, takeoffCfg).leftWingDeg));
  }

  assert.ok(maxGlideWing < maxTakeoffWing, 'glide flap amplitude must be subtler than takeoff');
  assert.ok(sampleAvianLocomotion(0.1, takeoffCfg).bodyPitchDeg < 0, 'takeoff should pitch slightly upward');
  assert.equal(JSON.stringify({ glideCfg, takeoffCfg }), snapshot);
});
