import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isHeadRegionAttachment2D,
  shouldSuppressHeadAttachedPartKeyframe,
} from './customFaceRigHelpers';
import {
  analyzeBackgroundShapesComplexity,
  canCacheBackgroundBandShapes,
  computeScaledSpeechEndSec,
  computeSmoothMediaRecorderClockSec,
  resolveMobileShadowBlurCap,
  selectPreferredMediaRecorderMime,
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
