import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isHeadRegionAttachment2D,
  shouldSuppressHeadAttachedPartKeyframe,
} from './customFaceRigHelpers';
import {
  analyzeBackgroundShapesComplexity,
  canCacheBackgroundBandShapes,
  computeCalmedAmbientMotionDelta,
  computeScaledSpeechEndSec,
  computeSmoothMediaRecorderClockSec,
  resolveCinemaDefaultLightingMood,
  resolveCinemaDefaultVolumetricLayers,
  resolveDefaultShotTransition,
  resolveMobileShadowBlurCap,
  resolvePairedChildParallaxSpeed,
  selectPreferredMediaRecorderMime,
  shouldLockTextLabelToWorldParent,
  isPairableLabelBackdropKind,
} from './exportPipelineHelpers';

test('mouth-adjacent beard/mustache decor stays attached to head even without facial hair id', () => {
  const head = { cx: 0, cy: -62, rx: 18, ry: 16 };
  const mouth = { cx: 0, cy: -45 };
  // Mustache arc positioned slightly below mouth (cy=-40, r=6 -> box cy=-40, ry=6)
  const mustacheBox = { cx: -5, cy: -40, rx: 6, ry: 6 };
  // Chin beard polygon spanning -40 down to -18 -> box cy=-29, ry=11
  const beardBox = { cx: 0, cy: -29, rx: 13, ry: 11 };
  // Torso collar/necklace far below head & mouth -> should stay on torso
  const collarBox = { cx: 0, cy: 8, rx: 22, ry: 12 };

  assert.equal(
    isHeadRegionAttachment2D(mustacheBox, mustacheBox.cy, head, false, { partRole: 'decor' }, mouth),
    true,
  );
  assert.equal(
    isHeadRegionAttachment2D(beardBox, beardBox.cy, head, false, { partRole: 'decor' }, mouth),
    true,
  );
  assert.equal(
    isHeadRegionAttachment2D(collarBox, collarBox.cy, head, false, { partRole: 'decor' }, mouth),
    false,
  );
});

test('head-attached decor suppresses duplicate partKeyframes inside articulated head block', () => {
  assert.equal(shouldSuppressHeadAttachedPartKeyframe('head', true), true);
  assert.equal(shouldSuppressHeadAttachedPartKeyframe('decor', true), true);
  assert.equal(shouldSuppressHeadAttachedPartKeyframe('eyes', true), false);
  assert.equal(shouldSuppressHeadAttachedPartKeyframe('decor', false), false);
});

test('heavy background scene complexity & mobile shadowBlur caps work deterministically', () => {
  const heavyShapes = Array.from({ length: 24 }, (_, idx) => ({
    kind: 'ellipse',
    shadowBlur: idx < 10 ? 18 : 0,
    blendMode: idx < 4 ? 'screen' : 'source-over',
    motion: idx < 6 ? 'pulse' : undefined,
  }));
  const metrics = analyzeBackgroundShapesComplexity(heavyShapes);
  assert.equal(metrics.totalShapes, 24);
  assert.equal(metrics.blurCount, 10);
  assert.equal(metrics.blendCount, 4);
  assert.equal(metrics.isHeavyScene, true);

  assert.equal(resolveMobileShadowBlurCap(18, 1.2, 24), 6);
  assert.equal(resolveMobileShadowBlurCap(18, 1.0, 6), 18);

  const staticFarBand = Array.from({ length: 10 }, () => ({
    kind: 'rect',
    parallaxSpeed: 0.2,
  }));
  assert.equal(canCacheBackgroundBandShapes(staticFarBand, 0, 0, 0, 8), true);
  assert.equal(canCacheBackgroundBandShapes(staticFarBand, 12, 0, 0, 8), false);
});

test('MediaRecorder prefers WebM VP8/VP9 over flaky Chromium MediaRecorder MP4 and smooths clock drift', () => {
  const mimeAll = selectPreferredMediaRecorderMime(() => true);
  assert.equal(mimeAll, 'video/webm;codecs=vp8,opus');

  const mimeMp4Only = selectPreferredMediaRecorderMime((m) => m.startsWith('video/mp4'));
  assert.equal(mimeMp4Only, 'video/mp4;codecs=avc1,mp4a.40.2');

  // Within small drift, follow audio clock cleanly
  assert.equal(
    computeSmoothMediaRecorderClockSec({
      audioClockSec: 4.15,
      wallElapsedSec: 4.0,
      prevElapsedSec: 3.9,
    }),
    4.15,
  );
  // On large 1.8s clock discrepancy, clamp smoothly instead of jumping 1.8s at once, and stay monotonic
  const smoothed = computeSmoothMediaRecorderClockSec({
    audioClockSec: 6.8,
    wallElapsedSec: 5.0,
    prevElapsedSec: 4.95,
  });
  assert.ok(smoothed > 4.95 && smoothed <= 5.35);
});

test('speechCadence scales voice end timestamp accurately for BGM/SFX envelopes', () => {
  assert.equal(computeScaledSpeechEndSec(0.25, 12.0, 1.2), 10.25);
  assert.equal(computeScaledSpeechEndSec(0.25, 12.0, 1.0), 12.25);
});

test('Cinema Look defaults enable volumetric depth & mood safely while preserving explicit overrides', () => {
  assert.equal(resolveCinemaDefaultVolumetricLayers(undefined, false), 2);
  assert.equal(resolveCinemaDefaultVolumetricLayers(undefined, true), 0);
  assert.equal(resolveCinemaDefaultVolumetricLayers(0, false), 0);
  assert.equal(resolveCinemaDefaultVolumetricLayers(9, false), 6);

  assert.equal(resolveCinemaDefaultLightingMood(undefined, false, false), 'dramatic_night');
  assert.equal(resolveCinemaDefaultLightingMood('auto', true, false), 'daylight');
  assert.equal(resolveCinemaDefaultLightingMood(undefined, true, true), undefined);
  assert.equal(resolveCinemaDefaultLightingMood('golden_hour', false, false), 'golden_hour');
});

test('calmed ambient pulse/flicker keeps background contrast gentle and readable labels stable', () => {
  for (let i = 0; i < 40; i++) {
    const t = i * 0.17;
    const pBg = computeCalmedAmbientMotionDelta('pulse', 'star', t, 2.0, 1.0);
    assert.ok(pBg.alphaMul >= 0.56 && pBg.alphaMul <= 1.0);
    assert.ok(pBg.scale >= 0.96 && pBg.scale <= 1.04);

    const fBg = computeCalmedAmbientMotionDelta('flicker', 'circle', t, 2.0, 1.0);
    assert.ok(fBg.alphaMul >= 0.62 && fBg.alphaMul <= 1.0);

    const fText = computeCalmedAmbientMotionDelta('flicker', 'text', t, 2.0, 1.0);
    assert.ok(fText.alphaMul >= 0.84 && fText.alphaMul <= 1.0);
  }
});

test('default shot transitions alternate smoothly after shot 0 while respecting explicit cut', () => {
  assert.equal(resolveDefaultShotTransition(undefined, 0), 'cut');
  assert.equal(resolveDefaultShotTransition(undefined, 1), 'smooth_fade');
  assert.equal(resolveDefaultShotTransition(undefined, 2), 'zoom_through');
  assert.equal(resolveDefaultShotTransition('cut', 1), 'cut');
  assert.equal(resolveDefaultShotTransition('flash_impact', 2), 'flash_impact');
});

test('background text labels pair with planets/rings/cards and stay locked in world space', () => {
  assert.equal(isPairableLabelBackdropKind('circle'), true);
  assert.equal(isPairableLabelBackdropKind('ring'), true);
  assert.equal(isPairableLabelBackdropKind('star'), true);
  assert.equal(isPairableLabelBackdropKind('polygon'), true);
  assert.equal(isPairableLabelBackdropKind('rounded_rect'), true);
  assert.equal(isPairableLabelBackdropKind('line'), false);

  // Planet label inside a circle stays in back_mid world space
  assert.equal(
    shouldLockTextLabelToWorldParent({
      textHasHudName: false,
      parentIsInHudOverlay: false,
      hasExplicitParentId: false,
      parentKind: 'circle',
      parentIsStageBoardOrBackdrop: false,
    }),
    true,
  );
  // Explicit parentId locks any non-HUD label to its parent
  assert.equal(
    shouldLockTextLabelToWorldParent({
      textHasHudName: false,
      parentIsInHudOverlay: false,
      hasExplicitParentId: true,
      parentKind: 'rounded_rect',
      parentIsStageBoardOrBackdrop: false,
    }),
    true,
  );
  // Explicit HUD overlay text remains screen-space pinned
  assert.equal(
    shouldLockTextLabelToWorldParent({
      textLayer: 'hud_overlay',
      textHasHudName: false,
      parentIsInHudOverlay: false,
      hasExplicitParentId: true,
      parentKind: 'circle',
      parentIsStageBoardOrBackdrop: false,
    }),
    false,
  );
  // Child inherits parent's parallax speed so zoom/pan never detaches them
  assert.equal(resolvePairedChildParallaxSpeed(undefined, 0.45), 0.45);
  assert.equal(resolvePairedChildParallaxSpeed(0, 0.8), 0.8);
  assert.equal(resolvePairedChildParallaxSpeed(0.2, undefined), 0.2);
});


