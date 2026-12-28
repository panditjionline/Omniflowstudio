import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampFootToGroundBaseline,
  getNeutralQuadrupedLocomotionState,
  isQuadrupedLocomotionEnabled,
  QUADRUPED_GAIT_PHASE_OFFSETS,
  sampleQuadrupedLocomotion,
  type QuadrupedLocomotionConfig,
} from './quadrupedLocomotion';

test('quadrupedLocomotion returns shared frozen neutral state when omitted or disabled (zero overhead/mutation)', () => {
  const neutral = getNeutralQuadrupedLocomotionState();
  assert.equal(Object.isFrozen(neutral), true);
  assert.equal(isQuadrupedLocomotionEnabled(undefined), false);
  assert.equal(isQuadrupedLocomotionEnabled({ enabled: false }), false);
  assert.equal(sampleQuadrupedLocomotion(2.0), neutral);
  assert.equal(sampleQuadrupedLocomotion(2.0, { enabled: false, gait: 'gallop' }), neutral);
});

test('quadrupedLocomotion enforces periodic walk/trot/gallop phase offsets and joint bend bounds', () => {
  assert.equal(QUADRUPED_GAIT_PHASE_OFFSETS.trot.fl, QUADRUPED_GAIT_PHASE_OFFSETS.trot.br);
  assert.equal(QUADRUPED_GAIT_PHASE_OFFSETS.trot.fr, QUADRUPED_GAIT_PHASE_OFFSETS.trot.bl);

  const gaits = ['walk', 'trot', 'gallop'] as const;
  for (const gait of gaits) {
    const cfg: QuadrupedLocomotionConfig = {
      enabled: true,
      gait,
      speedHz: 2.0,
      strideDeg: 32,
      maxKneeBendDeg: 58,
      maxAnkleBendDeg: 28,
      groundY: 100,
      liftHeight: 14,
      spinePitchAmpDeg: 6,
    };
    const snapshot = JSON.stringify(cfg);

    // Verify periodicity at period = 0.5s (2 Hz)
    const s0 = sampleQuadrupedLocomotion(0, cfg);
    const sPeriod = sampleQuadrupedLocomotion(0.5, cfg);
    assert.equal(s0.active, true);
    assert.ok(Math.abs(s0.frontLeft.hipDeg - sPeriod.frontLeft.hipDeg) < 1e-6);
    assert.ok(Math.abs(s0.spinePitchDeg - sPeriod.spinePitchDeg) < 1e-6);

    for (let i = 0; i < 20; i++) {
      const s = sampleQuadrupedLocomotion((i / 20) * 0.5, cfg);
      assert.ok(s.phaseRad >= 0 && s.phaseRad < Math.PI * 2);
      assert.ok(s.spinePitchDeg >= -18 && s.spinePitchDeg <= 18);
      assert.ok(s.bodyBobY <= 0);
      for (const leg of [s.frontLeft, s.frontRight, s.backLeft, s.backRight]) {
        assert.ok(leg.hipDeg >= -55 && leg.hipDeg <= 55);
        assert.ok(Math.abs(leg.kneeDeg) <= 58 + 1e-6);
        assert.ok(Math.abs(leg.ankleDeg) <= 28 + 1e-6);
        assert.ok(leg.liftY >= 0);
        const clampedFootY = clampFootToGroundBaseline(s.groundY - leg.liftY, s.groundY);
        assert.ok(clampedFootY <= s.groundY);
      }
    }

    assert.equal(JSON.stringify(cfg), snapshot);
  }
});

test('quadrupedLocomotion idle keeps all legs grounded and clampFootToGroundBaseline stops floor penetration', () => {
  const idle = sampleQuadrupedLocomotion(3.5, { enabled: true, gait: 'idle', groundY: 240 });
  assert.equal(idle.active, true);
  assert.equal(idle.spinePitchDeg, 0);
  assert.equal(idle.bodyBobY, 0);
  for (const leg of [idle.frontLeft, idle.frontRight, idle.backLeft, idle.backRight]) {
    assert.equal(leg.grounded, true);
    assert.equal(leg.liftY, 0);
    assert.equal(leg.hipDeg, 0);
    assert.equal(leg.kneeDeg, 0);
    assert.equal(leg.ankleDeg, 0);
  }

  assert.equal(clampFootToGroundBaseline(252, 240), 240);
  assert.equal(clampFootToGroundBaseline(228, 240), 228);
});
