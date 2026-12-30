import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CAMERA_RIG_BOUNDS,
  clampFullCameraPose,
  computeHandheldSwayOffset,
  evaluateCameraRackFocus,
  evaluateCameraSegmentEasing,
  hasCameraRigAddon,
} from './cameraRigAddon';
import { computeCinematicCameraFrame, evaluateBlueprintEasing } from '../blueprintCinematicFx';
import { createCompactAiBuilderContract } from '../blueprintSchemaValidator';

test('hasCameraRigAddon returns false for legacy shots and true for camera rig add-on fields', () => {
  assert.equal(hasCameraRigAddon(undefined, undefined), false);
  assert.equal(hasCameraRigAddon({ amp: 0, freq: 0.5 }, [{ t: 0 }, { t: 1 }]), false);
  assert.equal(hasCameraRigAddon({ amp: 4, freq: 0.6 }, undefined), true);
  assert.equal(hasCameraRigAddon(undefined, [{ t: 0, cubicBezier: [0.22, 1, 0.36, 1] }]), true);
  assert.equal(hasCameraRigAddon(undefined, [{ t: 0, spring: { stiffness: 200, damping: 20, mass: 1 } }]), true);
  assert.equal(hasCameraRigAddon(undefined, [{ t: 0, focusY: 0.4 }]), true);
  assert.equal(hasCameraRigAddon(undefined, [{ t: 0, focalY: 0.7 }]), true);
  assert.equal(hasCameraRigAddon(undefined, [{ t: 0, blurAmount: 3.5 }]), true);
});

test('clampFullCameraPose enforces safe bounds across all 6 axes and lens properties', () => {
  const pose = clampFullCameraPose({
    x: -25,
    y: 140,
    zoom: 9,
    pitchDeg: -99,
    rollDeg: 45,
    orbitDeg: 720,
    targetX: 120,
    targetY: -10,
    focusY: 2.5,
    blurAmount: 14,
  });
  assert.equal(pose.x, CAMERA_RIG_BOUNDS.x.min);
  assert.equal(pose.y, CAMERA_RIG_BOUNDS.y.max);
  assert.equal(pose.zoom, CAMERA_RIG_BOUNDS.zoom.max);
  assert.equal(pose.pitchDeg, CAMERA_RIG_BOUNDS.pitchDeg.min);
  assert.equal(pose.rollDeg, CAMERA_RIG_BOUNDS.rollDeg.max);
  assert.equal(pose.orbitDeg, CAMERA_RIG_BOUNDS.orbitDeg.max);
  assert.equal(pose.targetX, CAMERA_RIG_BOUNDS.targetX.max);
  assert.equal(pose.targetY, CAMERA_RIG_BOUNDS.targetY.min);
  assert.equal(pose.focusY, CAMERA_RIG_BOUNDS.focusY.max);
  assert.equal(pose.blurAmount, CAMERA_RIG_BOUNDS.blurAmount.max);
});

test('computeHandheldSwayOffset is deterministic, zero at amp 0, and strictly bounded', () => {
  assert.deepEqual(computeHandheldSwayOffset(undefined, 2.5), { x: 0, y: 0, rotRad: 0 });
  assert.deepEqual(computeHandheldSwayOffset({ amp: 0, freq: 1 }, 2.5), { x: 0, y: 0, rotRad: 0 });

  const a1 = computeHandheldSwayOffset({ amp: 10, freq: 0.7 }, 3.14);
  const a2 = computeHandheldSwayOffset({ amp: 10, freq: 0.7 }, 3.14);
  assert.deepEqual(a1, a2);
  assert.ok(Math.abs(a1.x) > 0 || Math.abs(a1.y) > 0);

  const extreme = computeHandheldSwayOffset({ amp: 999, freq: 50 }, 1.23);
  assert.ok(Math.abs(extreme.x) <= CAMERA_RIG_BOUNDS.handheldAmp.max);
  assert.ok(Math.abs(extreme.y) <= CAMERA_RIG_BOUNDS.handheldAmp.max);
  assert.ok(Math.abs(extreme.rotRad) <= 0.015);
});

test('evaluateCameraSegmentEasing supports cubicBezier/spring and falls back cleanly', () => {
  const fb = (u: number, e?: string) => evaluateBlueprintEasing(u, e as Parameters<typeof evaluateBlueprintEasing>[1]);
  const legacyMid = evaluateCameraSegmentEasing(0.5, { easing: 'linear' }, undefined, fb);
  assert.ok(Math.abs(legacyMid - 0.5) < 1e-6);

  const bezierMid = evaluateCameraSegmentEasing(
    0.5,
    { cubicBezier: [0.16, 1, 0.3, 1] },
    undefined,
    fb,
  );
  assert.ok(bezierMid > 0.7 && bezierMid <= 1.0);

  const springMid = evaluateCameraSegmentEasing(
    0.35,
    { spring: { stiffness: 320, damping: 14, mass: 1 } },
    undefined,
    fb,
  );
  assert.ok(Number.isFinite(springMid));
  assert.ok(springMid >= -0.35 && springMid <= 1.35);
});

test('evaluateCameraRackFocus returns null on legacy keyframes and smoothly interpolates focalY/blurAmount', () => {
  const fb = (u: number, e?: string) => evaluateBlueprintEasing(u, e as Parameters<typeof evaluateBlueprintEasing>[1]);
  assert.equal(evaluateCameraRackFocus([{ t: 0, easing: 'linear' }, { t: 1 }], 0.5, fb), null);

  const kfs = [
    { t: 0, focusY: 0.2, blurAmount: 0, easing: 'linear' },
    { t: 1, focalY: 0.8, blurAmount: 12, easing: 'linear' },
  ];
  const mid = evaluateCameraRackFocus(kfs, 0.5, fb);
  assert.ok(mid);
  assert.ok(Math.abs(mid.focalY - 0.5) < 1e-4);
  assert.equal(mid.blurAmount, 3); // end clamped to 6px, halfway = 3px

  const end = evaluateCameraRackFocus(kfs, 1, fb);
  assert.ok(end);
  assert.equal(end.focalY, 0.8);
  assert.equal(end.blurAmount, 6);
});

test('computeCinematicCameraFrame integrates handheld, custom easing, target look-at, and rack-focus without altering legacy shots', () => {
  const legacyShot = {
    shotId: 'legacy_1',
    durationSec: 4,
    sceneType: 'custom' as const,
    narration: '',
    cameraKeyframes: [
      { t: 0, x: 50, y: 50, zoom: 1.0, easing: 'linear' as const },
      { t: 1, x: 50, y: 50, zoom: 1.2, easing: 'linear' as const },
    ],
  };
  const legacyFrame = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: legacyShot,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 2.0,
  });
  assert.equal(legacyFrame.dofFocalY, undefined);
  assert.equal(legacyFrame.dofBlurAmount, undefined);

  const cinemaShot = {
    shotId: 'cinema_1',
    durationSec: 4,
    sceneType: 'custom' as const,
    narration: '',
    handheld: { amp: 8, freq: 0.6 },
    cameraKeyframes: [
      {
        t: 0,
        x: 30,
        y: 50,
        targetX: 40,
        targetY: 50,
        zoom: 1.0,
        pitchDeg: -20,
        rollDeg: 6,
        orbitDeg: -10,
        focusY: 0.3,
        blurAmount: 1,
        easing: 'linear' as const,
      },
      {
        t: 1,
        x: 70,
        y: 40,
        targetX: 80,
        targetY: 45,
        zoom: 1.4,
        pitchDeg: 25,
        rollDeg: -6,
        orbitDeg: 25,
        focusY: 0.75,
        blurAmount: 5,
        cubicBezier: [0.22, 1, 0.36, 1] as [number, number, number, number],
      },
    ],
  };
  const cinemaFrame = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: cinemaShot,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 2.0,
  });
  assert.ok(cinemaFrame.dofFocalY !== undefined && cinemaFrame.dofFocalY > 0.3 && cinemaFrame.dofFocalY < 0.75);
  assert.ok(cinemaFrame.dofBlurAmount !== undefined && cinemaFrame.dofBlurAmount > 1 && cinemaFrame.dofBlurAmount <= 6);
  assert.ok(cinemaFrame.targetX > 40 && cinemaFrame.targetX < 80);
  assert.ok(cinemaFrame.bgScale >= 1.0);
  assert.ok(Math.abs(cinemaFrame.pitchDeg) <= 60);
  assert.ok(Math.abs(cinemaFrame.rollDeg) <= 18);

  // Seek-exact determinism
  const cinemaFrame2 = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: cinemaShot,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 2.0,
  });
  assert.deepEqual(cinemaFrame, cinemaFrame2);
});

test('_aiBuilderContract.optionalAddons.cameraLensRig documents full 6-axis + lens camera rig', () => {
  const contract = createCompactAiBuilderContract() as {
    optionalAddons?: { cameraLensRig?: Record<string, string> };
  };
  const rig = contract.optionalAddons?.cameraLensRig;
  assert.ok(rig);
  assert.equal(rig.status, 'active');
  assert.ok(rig.handheld?.includes('amp'));
  assert.ok(rig.cameraKeyframes?.includes('pitchDeg'));
  assert.ok(rig.cameraKeyframes?.includes('focusY'));
  assert.ok(rig.cameraKeyframes?.includes('cubicBezier'));
  assert.ok(rig.cameraKeyframes?.includes('spring'));
});
