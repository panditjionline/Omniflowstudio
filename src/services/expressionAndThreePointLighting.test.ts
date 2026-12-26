import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeSixDigitHexAndOpacity,
  resolveLightDirectionVector,
  resolveThreePointLighting,
  selectHeroLightingIndices,
} from './blueprintCinematicFx';
import {
  SIX_CORE_EXPRESSION_MOODS,
  applyDialogueTurnEmotionToMix,
  clampExpressionTransitionSec,
  computeStaggeredBlinkAmount,
  easeOutBack,
  getExpressionPartParams,
  normalizeExpressionMood,
  resolveBlendedExpressionPose,
  resolveModularExpressionMix,
  sanitizeExpressionMixSpec,
} from './blueprintFaceExpressionRig';

test('supports all 6 core moods including suspicious with independent mixing', () => {
  assert.deepEqual(
    [...SIX_CORE_EXPRESSION_MOODS],
    ['neutral', 'happy', 'angry', 'shocked', 'sad', 'suspicious'],
  );
  assert.equal(normalizeExpressionMood('skeptical'), 'suspicious');
  assert.equal(normalizeExpressionMood('side-eye'), 'suspicious');

  const mix = resolveModularExpressionMix({
    facialExpression: 'neutral',
    expressionMix: {
      eyes: 'suspicious',
      eyebrows: 'angry',
      mouth: 'happy',
      transitionSec: 0.17,
    },
  });
  assert.equal(mix.eyes, 'suspicious');
  assert.equal(mix.eyebrows, 'angry');
  assert.equal(mix.mouth, 'happy');
  assert.equal(mix.transitionSec, 0.17);

  // Suspicious part params should be clearly narrowed & asymmetric
  const suspiciousParams = getExpressionPartParams('suspicious');
  assert.ok(suspiciousParams.eyeOpenness < 0.75);
  assert.equal(suspiciousParams.browAsymmetry, 1.0);
  assert.ok(suspiciousParams.mouthSmirkShift > 0.4);
});

test('remains 100% backward-compatible when expressionMix is omitted', () => {
  const mix = resolveModularExpressionMix({ facialExpression: 'shocked' });
  assert.equal(mix.eyes, 'shocked');
  assert.equal(mix.eyebrows, 'shocked');
  assert.equal(mix.mouth, 'shocked');
  assert.equal(mix.transitionSec, 0.18);

  const legacyMix = resolveModularExpressionMix({ expression: 'surprised' });
  assert.equal(legacyMix.eyes, 'shocked');
  assert.equal(legacyMix.eyebrows, 'shocked');
  assert.equal(legacyMix.mouth, 'shocked');
});

test('sanitizes expressionMix and clamps transitionSec cleanly into 0.15s–0.20s', () => {
  assert.equal(clampExpressionTransitionSec(0.05), 0.15);
  assert.equal(clampExpressionTransitionSec(0.45), 0.2);
  assert.equal(clampExpressionTransitionSec(0.18), 0.18);

  const sanitized = sanitizeExpressionMixSpec({
    eyes: 'side_eye',
    brows: 'angry',
    mouth: 'happy',
    transitionSec: 0.9,
  });
  assert.deepEqual(sanitized, {
    eyes: 'suspicious',
    eyebrows: 'angry',
    mouth: 'happy',
    transitionSec: 0.2,
  });
  assert.equal(sanitizeExpressionMixSpec({ unknown: 'foo' }), undefined);
});

test('easeOutBack produces smooth overshoot bounce and resolves blended pose across transitions', () => {
  assert.equal(easeOutBack(0), 0);
  assert.equal(easeOutBack(1), 1);
  // Overshoot peaks > 1.0 around t=0.6..0.75
  assert.ok(easeOutBack(0.68) > 1.05);

  const poseMid = resolveBlendedExpressionPose({
    fromMix: { eyes: 'neutral', eyebrows: 'neutral', mouth: 'neutral' },
    toMix: { eyes: 'shocked', eyebrows: 'angry', mouth: 'happy', transitionSec: 0.18 },
    elapsedSec: 0.12,
  });
  assert.equal(poseMid.isTransitioning, true);
  assert.ok(poseMid.easedProgress > 1.0, `Expected overshoot > 1, got ${poseMid.easedProgress}`);

  const poseSettled = resolveBlendedExpressionPose({
    fromMix: { eyes: 'neutral', eyebrows: 'neutral', mouth: 'neutral' },
    toMix: { eyes: 'shocked', eyebrows: 'angry', mouth: 'happy', transitionSec: 0.18 },
    elapsedSec: 0.25,
  });
  assert.equal(poseSettled.isTransitioning, false);
  assert.equal(poseSettled.eyesScaleY, 1);
  assert.equal(poseSettled.mouthScaleX, 1);
  assert.equal(poseSettled.eyesMood, 'shocked');
  assert.equal(poseSettled.eyebrowsMood, 'angry');
  assert.equal(poseSettled.mouthMood, 'happy');
});

test('dialogueTurns emotion transitions preserve explicit character expressionMix overrides', () => {
  const explicitBase = resolveModularExpressionMix({
    expressionMix: { eyes: 'suspicious', eyebrows: 'angry', mouth: 'happy' },
  });
  const locked = applyDialogueTurnEmotionToMix(
    explicitBase,
    { emotion: 'sad' },
    { emotion: 'neutral' },
    true,
  );
  assert.equal(locked.toMix.eyes, 'suspicious');
  assert.equal(locked.toMix.mouth, 'happy');

  const autoTurn = applyDialogueTurnEmotionToMix(
    resolveModularExpressionMix({ facialExpression: 'neutral' }),
    { emotion: 'shocked' },
    { emotion: 'suspicious' },
    false,
  );
  assert.equal(autoTurn.fromMix.eyes, 'suspicious');
  assert.equal(autoTurn.toMix.eyes, 'shocked');
});

test('auto-blink is staggered around ~3.5s so characters never blink in robotic unison', () => {
  const peakTimesFor = (charIndex: number): number[] => {
    const peaks: number[] = [];
    let inBlink = false;
    for (let ms = 0; ms <= 12000; ms += 20) {
      const val = computeStaggeredBlinkAmount(ms / 1000, charIndex, 3.5);
      if (val > 0.7 && !inBlink) {
        peaks.push(ms / 1000);
        inBlink = true;
      } else if (val < 0.2) {
        inBlink = false;
      }
    }
    return peaks;
  };
  const p0 = peakTimesFor(0);
  const p1 = peakTimesFor(1);
  assert.ok(p0.length >= 3);
  const delta0 = p0[1] - p0[0];
  assert.ok(delta0 >= 3.2 && delta0 <= 3.55, `Expected ~3.35s period for char 0, got ${delta0}`);
  const delta1 = p1[1] - p1[0];
  assert.ok(delta1 >= 3.45 && delta1 <= 3.75, `Expected ~3.60s period for char 1, got ${delta1}`);
  // First blink times must differ between characters
  assert.ok(Math.abs(p0[0] - p1[0]) > 0.5);
});

test('3-point lighting sanitizer strictly outputs 6-digit hex (#RRGGBB) and separate opacity', () => {
  const converted = normalizeSixDigitHexAndOpacity('#FFAA3380', '#FFFFFF', 1);
  assert.match(converted.hex, /^#[0-9A-F]{6}$/);
  assert.equal(converted.hex, '#FFAA33');
  assert.ok(converted.opacity > 0.49 && converted.opacity < 0.51);

  const shortHex = normalizeSixDigitHexAndOpacity('#f0a8', '#000000', 1);
  assert.match(shortHex.hex, /^#[0-9A-F]{6}$/);
  assert.equal(shortHex.hex, '#FF00AA');

  const lightDir = resolveLightDirectionVector({ lightDirectionDeg: 225 });
  const resolved = resolveThreePointLighting({
    shotLighting: {
      keyColor: '#FFE8B6CC',
      keyIntensity: 0.7,
      rimColor: '#38BDF8B3',
      rimIntensity: 0.8,
      twoToneOpacity: 0.16,
      heroOnlyRim: true,
    },
    isDaylight: false,
    lightDir,
    renderMode: 'volumetric_25d',
  });
  assert.match(resolved.keyColor, /^#[0-9A-F]{6}$/);
  assert.match(resolved.rimColor, /^#[0-9A-F]{6}$/);
  assert.match(resolved.twoToneColor, /^#[0-9A-F]{6}$/);
  assert.equal(resolved.heroOnlyRim, true);
  assert.equal(resolved.twoToneOpacity, 0.16);
});

test('hero-only 3-point lighting cap selects active speaker plus primary hero (max 2 chars)', () => {
  const cast = [
    { zLayer: 'back', scale: 0.85 },
    { zLayer: 'mid', scale: 1.0 },
    { zLayer: 'front', scale: 1.15 },
    { zLayer: 'mid', scale: 0.9 },
  ];
  const heroes = selectHeroLightingIndices(cast, 1, true, 2);
  assert.equal(heroes.size, 2);
  assert.equal(heroes.has(1), true); // active speaker
  assert.equal(heroes.has(2), true); // front hero
  assert.equal(heroes.has(0), false); // background crowd skipped for mobile FPS
  assert.equal(heroes.has(3), false);
});
