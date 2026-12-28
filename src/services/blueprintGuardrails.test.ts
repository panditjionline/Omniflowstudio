import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampRectAwayFromBoxes,
  computeSafeFooterCenterY,
  isRawDebugOrTestPill,
  shouldHideDebugPillInExport,
  clampLimbAngleDeg,
  sanitizeHandPoseGuardrail,
  resolveDefaultSpeakerGazeX,
  clampGroundedFootBaselineY,
  classifyLowDetailPropFallback,
  collectBlueprintImportGuardrailWarnings,
} from './blueprintGuardrails';

test('Guardrail 1: clampRectAwayFromBoxes moves badge clear of character face inside safe bounds', () => {
  const faceBox = { x: 400, y: 500, w: 120, h: 120 };
  const overlappingBadge = { x: 410, y: 520, w: 100, h: 36 };
  const res = clampRectAwayFromBoxes(
    overlappingBadge,
    [faceBox],
    { safeLeftX: 20, safeRightX: 1060, safeTopY: 120, safeBottomY: 1500 },
    6,
  );
  assert.equal(res.shifted, true);
  const stillOverlaps =
    res.x < faceBox.x + faceBox.w + 6 &&
    res.x + overlappingBadge.w + 6 > faceBox.x &&
    res.y < faceBox.y + faceBox.h + 6 &&
    res.y + overlappingBadge.h + 6 > faceBox.y;
  assert.equal(stillOverlaps, false);
  assert.ok(res.y >= 120 && res.y + overlappingBadge.h <= 1500);
});

test('Guardrail 1: computeSafeFooterCenterY keeps bottom brand pill below captions', () => {
  const y = computeSafeFooterCenterY({
    height: 1920,
    pillHeight: 48,
    preferredCenterY: 1680,
    captionBottomY: 1710,
    minGapPx: 10,
    bottomEdgeMarginPx: 12,
  });
  assert.ok(y - 24 >= 1720, `expected footer top >= 1720, got ${y - 24}`);
  assert.ok(y + 24 <= 1908, `expected footer bottom <= 1908, got ${y + 24}`);
});

test('Guardrail 2: isRawDebugOrTestPill catches debug/test pills without stripping real titles', () => {
  assert.equal(isRawDebugOrTestPill('example animation'), true);
  assert.equal(isRawDebugOrTestPill('Example Animation'), true);
  assert.equal(isRawDebugOrTestPill('DEBUG MODE'), true);
  assert.equal(isRawDebugOrTestPill('sample animation'), true);
  assert.equal(isRawDebugOrTestPill('', 'test_pill'), true);
  assert.equal(isRawDebugOrTestPill('Example of Karma'), false);
  assert.equal(isRawDebugOrTestPill('www.panditjionline.online'), false);
  assert.equal(isRawDebugOrTestPill('Pandit Ji Online'), false);

  assert.equal(
    shouldHideDebugPillInExport({ isFinalExport: false, text: 'example animation' }),
    false,
  );
  assert.equal(
    shouldHideDebugPillInExport({ isFinalExport: true, text: 'example animation' }),
    true,
  );
  assert.equal(
    shouldHideDebugPillInExport({
      isFinalExport: true,
      allowDebugPills: true,
      text: 'example animation',
    }),
    false,
  );
});

test('Guardrail 3: limb bounds, handPose sanitization, grounding clamp, and speaker gaze defaults', () => {
  assert.deepEqual(clampLimbAngleDeg(240, 'shoulder'), { value: 165, clamped: true });
  assert.deepEqual(clampLimbAngleDeg(-200, 'elbow'), { value: -145, clamped: true });
  assert.deepEqual(clampLimbAngleDeg(45, 'wrist'), { value: 45, clamped: false });
  assert.deepEqual(clampLimbAngleDeg(Number.NaN, 'knee'), { value: 0, clamped: true });

  assert.deepEqual(sanitizeHandPoseGuardrail('namaste'), { value: 'namaste', warned: false });
  assert.deepEqual(sanitizeHandPoseGuardrail('weird_custom_claw'), { value: 'relaxed', warned: true });

  assert.equal(
    resolveDefaultSpeakerGazeX({
      explicitEyeLookX: -0.8,
      isActiveSpeaker: false,
      charX: 200,
      speakerX: 800,
    }),
    -0.8,
  );
  assert.equal(
    resolveDefaultSpeakerGazeX({ isActiveSpeaker: false, charX: 200, speakerX: 800 }),
    0.42,
  );
  assert.equal(
    resolveDefaultSpeakerGazeX({ isActiveSpeaker: true, charX: 800, speakerX: 800 }),
    0,
  );

  const groundClamp = clampGroundedFootBaselineY({
    rawFootY: 1850,
    floorY: 1380,
    height: 1920,
    hideCaption: false,
    isFloating: false,
  });
  assert.equal(groundClamp.clamped, true);
  assert.ok(groundClamp.footY <= 1920 * 0.84);
});

test('Guardrail 4: classifyLowDetailPropFallback distinguishes enemy, weather, and high-detail props', () => {
  const enemy = classifyLowDetailPropFallback({ type: 'asura_enemy', customShapes: [{ kind: 'circle' }] });
  assert.equal(enemy.apply, true);
  assert.equal(enemy.category, 'enemy');
  assert.equal(enemy.contactShadow, true);

  const weather = classifyLowDetailPropFallback({ type: 'storm_cloud', customShapes: [{ kind: 'ellipse' }] });
  assert.equal(weather.apply, true);
  assert.equal(weather.category, 'weather');
  assert.equal(weather.contactShadow, false);

  const detailed = classifyLowDetailPropFallback({
    type: 'royal_chariot',
    customShapes: [{}, {}, {}, {}, {}, {}],
  });
  assert.equal(detailed.apply, false);
});

test('Warning-only import audit returns warnings without throwing or mutating input', () => {
  const sampleDoc = {
    scenes: [
      {
        customAnim: {
          blueprintShot: {
            backgroundShapes: [
              { kind: 'badge', text: 'example animation', y: 52 },
            ],
            characters: [
              { name: 'Rishi', y: 0.12, handPose: 'alien_claw', shoulderAngle: 220 },
            ],
            props: [
              { type: 'cloud', customShapes: [{ kind: 'ellipse' }] },
            ],
          },
        },
      },
    ],
  };
  const warnings = collectBlueprintImportGuardrailWarnings(sampleDoc);
  assert.ok(warnings.some((w) => w.includes('example animation')));
  assert.ok(warnings.some((w) => w.includes('character head/face')));
  assert.ok(warnings.some((w) => w.includes('unusual vertical anchor')));
  assert.ok(warnings.some((w) => w.includes('handPose')));
  assert.ok(warnings.some((w) => w.includes('shoulderAngle')));
  assert.ok(warnings.some((w) => w.includes('soft-3D')));
  // Input untouched
  assert.equal(sampleDoc.scenes[0].customAnim.blueprintShot.characters[0].shoulderAngle, 220);
});
