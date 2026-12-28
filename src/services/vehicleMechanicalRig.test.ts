import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateVehicleRig,
  getNeutralVehicleRigState,
  isVehicleRigEnabled,
} from './vehicleMechanicalRig';

test('vehicleMechanicalRig returns frozen neutral state when omitted or disabled (zero alloc)', () => {
  const neutral = getNeutralVehicleRigState();
  assert.equal(isVehicleRigEnabled(undefined), false);
  assert.equal(isVehicleRigEnabled({ enabled: false, speed: 120 }), false);
  assert.equal(evaluateVehicleRig(2.0), neutral);
  assert.equal(evaluateVehicleRig(2.0, { enabled: false }), neutral);
  assert.equal(neutral.active, false);
  assert.equal(neutral.wheelRotationDeg, 0);
  assert.equal(neutral.suspensionBounceY, 0);
  assert.equal(neutral.doorAngleDeg, 0);
});

test('vehicleMechanicalRig computes exact rolling wheel spin and reverse direction', () => {
  const r = 20;
  const speed = 20 * Math.PI; // 1 half-rotation per second (pi rad/s = 180 deg/s)
  const forward = evaluateVehicleRig(1.0, {
    enabled: true,
    wheelRadius: r,
    speed,
    suspensionAmp: 0,
  });
  assert.equal(forward.active, true);
  assert.ok(Math.abs(forward.wheelRotationDeg - 180) < 1e-6);

  const reverse = evaluateVehicleRig(1.0, {
    enabled: true,
    wheelRadius: r,
    wheelSpeed: -speed, // contract alias
    suspensionAmp: 0,
  });
  assert.ok(Math.abs(reverse.wheelRotationDeg + 180) < 1e-6);
});

test('vehicleMechanicalRig handles chassis suspension bounce and eased doorOpenT hinge angle', () => {
  const closed = evaluateVehicleRig(0.25, {
    enabled: true,
    wheelSpeed: 100,
    suspensionAmp: 3,
    doorOpenT: 0,
    maxDoorDeg: 70,
  });
  const half = evaluateVehicleRig(0.25, {
    enabled: true,
    wheelSpeed: 100,
    suspensionAmp: 3,
    doorOpenT: 0.5,
    maxDoorDeg: 70,
  });
  const open = evaluateVehicleRig(0.25, {
    enabled: true,
    wheelSpeed: 100,
    suspensionAmp: 3,
    doorOpenT: 1,
    maxDoorDeg: 70,
  });

  assert.equal(closed.doorAngleDeg, 0);
  assert.ok(half.doorAngleDeg > 35 && half.doorAngleDeg < 70);
  assert.equal(open.doorAngleDeg, 70);
  assert.ok(Math.abs(half.suspensionBounceY) <= 5.5);
  assert.ok(Math.abs(half.chassisPitchDeg) <= 6);
});
