import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isHeadRegionAttachment2D,
  shouldSuppressHeadAttachedPartKeyframe,
} from './customFaceRigHelpers';
import {
  advanceMediaRecorderFrameDeadline,
  analyzeBackgroundShapesComplexity,
  canCacheBackgroundBandShapes,
  computeCalmedAmbientMotionDelta,
  computeProportionalBgStrokeScale,
  computeScaledSpeechEndSec,
  computeSmoothMediaRecorderClockSec,
  hasExplicitAuthoredShapeCoords,
  isAmbientGlowBackdropShape,
  resolveCinemaDefaultLightingMood,
  resolveCinemaDefaultVolumetricLayers,
  resolveDefaultShotTransition,
  resolveMobileShadowBlurCap,
  resolvePairedChildParallaxSpeed,
  resolvePropTrajectoryRotationDeg,
  resolveUprightTextTransformCorrection,
  sampleEnvelopeLinear,
  selectPreferredMediaRecorderMime,
  shouldLockTextLabelToWorldParent,
  shouldPreserveBgArrayOrderForBands,
  shouldPromoteTextShapeToHudOverlay,
  shouldUseStaticBackgroundBake,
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

test('hasExplicitAuthoredShapeCoords recognizes x/y, cx/cy, x1/y1, and polygon points', () => {
  assert.equal(hasExplicitAuthoredShapeCoords({ x: 50, y: 20 }), true);
  assert.equal(hasExplicitAuthoredShapeCoords({ cx: 50, cy: 40 }), true);
  assert.equal(hasExplicitAuthoredShapeCoords({ x1: 10, y1: 15 }), true);
  assert.equal(hasExplicitAuthoredShapeCoords({ points: [[10, 20], [30, 40]] }), true);
  assert.equal(hasExplicitAuthoredShapeCoords({}), false);
  assert.equal(hasExplicitAuthoredShapeCoords({ x: 50 }), false);
  assert.equal(hasExplicitAuthoredShapeCoords({ points: [[10, 20]] }), false);
});

test('isAmbientGlowBackdropShape detects glow/corona IDs, low opacity, and transparent radial gradients', () => {
  assert.equal(isAmbientGlowBackdropShape({ id: 'shot_5_s1_corona' }), true);
  assert.equal(isAmbientGlowBackdropShape({ name: 'Soft sun halo' }), true);
  assert.equal(isAmbientGlowBackdropShape({ id: 'bg_orb', opacity: 0.08 }), true);
  assert.equal(
    isAmbientGlowBackdropShape({
      id: 'shot_5_radial',
      fillGradient: {
        type: 'radial',
        stops: [
          { offset: 0, color: 'rgba(255,190,60,0.5)' },
          { offset: 1, color: 'rgba(255,190,60,0)' },
        ],
      },
    }),
    true,
  );
  assert.equal(isAmbientGlowBackdropShape({ id: 'shot_5_s1_disc', fill: '#F59E0B', opacity: 1 }), false);
  assert.equal(isAmbientGlowBackdropShape({ id: 'shot_1_card', fill: '#1E293B', opacity: 0.92 }), false);
});

test('proportional background stroke and shadowBlur scale identically from 270p modal to 1080p export', () => {
  const s270 = computeProportionalBgStrokeScale(270, 480);
  const s720 = computeProportionalBgStrokeScale(720, 1280);
  const s1080 = computeProportionalBgStrokeScale(1080, 1920);
  assert.equal(s270, 0.5625);
  assert.equal(s720, 1.5);
  assert.equal(s1080, 2.25);
  // 2px stroke occupies identical % of canvas width across every resolution
  assert.ok(Math.abs((2 * s270) / 270 - (2 * s1080) / 1080) < 0.0001);
  // Scaled shadowBlur preserves proportional glow on heavy 24+ shape layers at 1080p (capped mobile-safely)
  assert.equal(resolveMobileShadowBlurCap(18, s1080, 24, s1080), 13.5);
  assert.equal(resolveMobileShadowBlurCap(18, s270, 24, s270), 3.375);
});

test('shouldPreserveBgArrayOrderForBands protects interleaved and cross-band grouped shapes', () => {
  assert.equal(
    shouldPreserveBgArrayOrderForBands([
      { kind: 'circle', parallaxSpeed: 0.1 },
      { kind: 'rect', parallaxSpeed: 0.5 },
      { kind: 'circle', parallaxSpeed: 0.9 },
    ]),
    false,
  );
  // Interleaved back-to-front ordering must preserve exact array order
  assert.equal(
    shouldPreserveBgArrayOrderForBands([
      { kind: 'circle', parallaxSpeed: 0.9 },
      { kind: 'text', parallaxSpeed: 0.2 },
    ]),
    true,
  );
  // Shared groupId spanning two parallax bands must preserve exact array order
  assert.equal(
    shouldPreserveBgArrayOrderForBands([
      { kind: 'circle', groupId: 'sun', parallaxSpeed: 0.2 },
      { kind: 'text', groupId: 'sun', parallaxSpeed: 0.6 },
    ]),
    true,
  );
  // parentId spanning two parallax bands must preserve exact array order
  assert.equal(
    shouldPreserveBgArrayOrderForBands([
      { kind: 'circle', id: 'p1', parallaxSpeed: 0.2 },
      { kind: 'text', parentId: 'p1', parallaxSpeed: 0.85 },
    ]),
    true,
  );
});

test('shouldPromoteTextShapeToHudOverlay keeps bare diagram labels in back_mid world-space', () => {
  // Bare unpaired zodiac/chart/diagram text stays in world-space so it zooms & pans with shapes
  assert.equal(
    shouldPromoteTextShapeToHudOverlay({
      kind: 'text',
      hasHudName: false,
      pairedBackdropIsHud: false,
      pairedBackdropIsCompactTopPill: false,
    }),
    false,
  );
  // Explicit layer:"hud_overlay" stays pinned in screen-space
  assert.equal(
    shouldPromoteTextShapeToHudOverlay({
      kind: 'text',
      layer: 'hud_overlay',
      hasHudName: false,
      pairedBackdropIsHud: false,
      pairedBackdropIsCompactTopPill: false,
    }),
    true,
  );
  // HUD-named text stays pinned in screen-space
  assert.equal(
    shouldPromoteTextShapeToHudOverlay({
      kind: 'text',
      hasHudName: true,
      pairedBackdropIsHud: false,
      pairedBackdropIsCompactTopPill: false,
    }),
    true,
  );
  // Badges always stay in screen-space HUD overlay
  assert.equal(
    shouldPromoteTextShapeToHudOverlay({
      kind: 'badge',
      hasHudName: false,
      pairedBackdropIsHud: false,
      pairedBackdropIsCompactTopPill: false,
    }),
    true,
  );
  // Text inside a compact top header pill stays paired in hud_overlay
  assert.equal(
    shouldPromoteTextShapeToHudOverlay({
      kind: 'text',
      hasHudName: false,
      pairedBackdropIsHud: false,
      pairedBackdropIsCompactTopPill: true,
    }),
    true,
  );
  // Text inside an explicit HUD card stays in hud_overlay
  assert.equal(
    shouldPromoteTextShapeToHudOverlay({
      kind: 'text',
      hasHudName: false,
      pairedBackdropIsHud: true,
      pairedBackdropIsCompactTopPill: false,
    }),
    true,
  );
});

test('resolveUprightTextTransformCorrection counter-rotates rotated parents and only un-flips true mirrors', () => {
  const deg = (d: number) => (d * Math.PI) / 180;
  const makeMat = (angleDeg: number, flipX = 1, sx = 2, sy = 2) => {
    const r = deg(angleDeg);
    const c = Math.cos(r);
    const s = Math.sin(r);
    // R(angleDeg) * S(flipX * sx, sy)
    return { a: c * flipX * sx, b: s * flipX * sx, c: -s * sy, d: c * sy };
  };
  const applyCorrection = (m: ReturnType<typeof makeMat>, corr: ReturnType<typeof resolveUprightTextTransformCorrection>) => {
    const a1 = m.a * corr.flipX;
    const b1 = m.b * corr.flipX;
    const c1 = m.c;
    const d1 = m.d;
    const cr = Math.cos(corr.counterRotateRad);
    const sr = Math.sin(corr.counterRotateRad);
    return {
      a: a1 * cr + c1 * sr,
      b: b1 * cr + d1 * sr,
      c: -a1 * sr + c1 * cr,
      d: -b1 * sr + d1 * cr,
    };
  };

  for (const angleDeg of [0, 45, 90, 135, 180, -45, -135]) {
    for (const flipX of [1, -1] as const) {
      const m = makeMat(angleDeg, flipX, 2, 2);
      const corr = resolveUprightTextTransformCorrection(m, 0);
      assert.equal(corr.flipX, flipX, `flipX mismatch at ${angleDeg}° flip=${flipX}`);
      const res = applyCorrection(m, corr);
      assert.ok(Math.abs(res.a - 2) < 1e-6, `res.a=${res.a} at ${angleDeg}° flip=${flipX}`);
      assert.ok(Math.abs(res.b) < 1e-6, `res.b=${res.b} at ${angleDeg}° flip=${flipX}`);
      assert.ok(Math.abs(res.c) < 1e-6, `res.c=${res.c} at ${angleDeg}° flip=${flipX}`);
      assert.ok(Math.abs(res.d - 2) < 1e-6, `res.d=${res.d} at ${angleDeg}° flip=${flipX}`);
    }
  }
  // Intentional text rotation (e.g. 15deg) preserved even when parent rotates 180deg
  const m180 = makeMat(180, 1, 1, 1);
  const corr15 = resolveUprightTextTransformCorrection(m180, deg(15));
  const res15 = applyCorrection(m180, corr15);
  assert.ok(Math.abs(Math.atan2(res15.b, res15.a) - deg(15)) < 1e-6);
});

test('resolvePropTrajectoryRotationDeg honors explicit spinDegPerSec: 0 without falling through to atan2', () => {
  // Explicit spinDegPerSec: 0 on leftward arc keeps prop upright at 0deg
  assert.equal(
    resolvePropTrajectoryRotationDeg({
      trajKind: 'arc',
      spinDegPerSec: 0,
      baseRotationDeg: 0,
      localSec: 2.5,
      dx: -200,
      dy: 30,
      spanDx: -200,
      spanDy: 0,
    }),
    0,
  );
  // Explicit spinDegPerSec: 0 with authored baseRotationDeg preserves baseRotationDeg
  assert.equal(
    resolvePropTrajectoryRotationDeg({
      trajKind: 'linear',
      spinDegPerSec: 0,
      baseRotationDeg: 12,
      localSec: 1.5,
      dx: -180,
      dy: -40,
      spanDx: -180,
      spanDy: -40,
    }),
    12,
  );
  // Explicit non-zero spinDegPerSec spins continuously
  assert.equal(
    resolvePropTrajectoryRotationDeg({
      trajKind: 'arc',
      spinDegPerSec: 90,
      baseRotationDeg: 10,
      localSec: 2,
      dx: 100,
      dy: 0,
      spanDx: 100,
      spanDy: 0,
    }),
    190,
  );
  // Omitted spinDegPerSec on arc still orients along velocity tangent (atan2)
  const heading = resolvePropTrajectoryRotationDeg({
    trajKind: 'arc',
    spinDegPerSec: undefined,
    baseRotationDeg: undefined,
    localSec: 1,
    dx: -100,
    dy: 0,
    spanDx: -100,
    spanDy: 0,
  });
  assert.ok(typeof heading === 'number' && Math.abs(heading - 180) < 1e-6);
});

test('shouldUseStaticBackgroundBake disables coarse stage bake on moving cameras and animated skies/water', () => {
  const staticArgs = {
    hasExplicitBgParallax: false,
    bg: 'minimal_studio',
    areBgShapesStatic: true,
    cameraMove: 'static_crisp',
    cameraAngle: 'medium',
    hasCameraKeyframes: false,
    hasOrbitSweep: false,
    hasSpeakerAutoFocus: false,
    ambientEffect: 'none',
  };
  assert.equal(shouldUseStaticBackgroundBake(staticArgs), true);

  // Moving camera presets must bypass coarse threshold bake so background moves at 60fps in lockstep with characters
  for (const move of ['slow_dolly', 'zoom_in', 'pan_left', 'pan_right', 'parallax_glide', 'orbit360', 'beat_pulse']) {
    assert.equal(
      shouldUseStaticBackgroundBake({ ...staticArgs, cameraMove: move }),
      false,
      `moving camera ${move} must not use coarse static bake`,
    );
  }
  assert.equal(shouldUseStaticBackgroundBake({ ...staticArgs, hasCameraKeyframes: true }), false);
  assert.equal(shouldUseStaticBackgroundBake({ ...staticArgs, hasOrbitSweep: true }), false);
  assert.equal(shouldUseStaticBackgroundBake({ ...staticArgs, hasSpeakerAutoFocus: true }), false);
  assert.equal(shouldUseStaticBackgroundBake({ ...staticArgs, ambientEffect: 'lightning' }), false);

  // Animated background presets (`nature_hills`, `temple`, `cosmos`, `ocean`, etc.) update per-frame
  for (const animBg of ['cosmos', 'abstract_glow', 'nature_hills', 'temple', 'ocean']) {
    assert.equal(
      shouldUseStaticBackgroundBake({ ...staticArgs, bg: animBg }),
      false,
      `animated bg ${animBg} must animate every frame`,
    );
  }
});

test('sampleEnvelopeLinear interpolates smoothly between adjacent 60Hz bins without quantization steps', () => {
  const env = new Float32Array([0.0, 0.4, 0.8, 0.2]);
  assert.equal(sampleEnvelopeLinear(env, 0, 60), 0.0);
  // Halfway between bin 0 (0.0) and bin 1 (0.4) at t = 0.5/60
  assert.ok(Math.abs(sampleEnvelopeLinear(env, 0.5 / 60, 60) - 0.2) < 1e-5);
  // Quarter-way between bin 1 (0.4) and bin 2 (0.8) at t = 1.25/60
  assert.ok(Math.abs(sampleEnvelopeLinear(env, 1.25 / 60, 60) - 0.5) < 1e-5);
  // Clamps safely at ends
  assert.ok(Math.abs(sampleEnvelopeLinear(env, 10, 60) - 0.2) < 1e-5);
  assert.equal(sampleEnvelopeLinear(null, 1, 60), 0);
});

test('advanceMediaRecorderFrameDeadline paces 90Hz/120Hz rAF ticks onto steady monotonic target intervals', () => {
  const interval = 1000 / 30; // 33.33ms
  // Early 120Hz tick at +8.3ms should wait
  const early = advanceMediaRecorderFrameDeadline({
    nowWallMs: 8.3,
    nextTargetWallMs: interval,
    frameIntervalMs: interval,
    isFinalFrame: false,
  });
  assert.equal(early.shouldDraw, false);
  assert.equal(early.nextTargetWallMs, interval);

  // Tick arriving slightly early inside 18% tolerance (~29ms) hits slot cleanly and increments target by exact interval
  const onTime = advanceMediaRecorderFrameDeadline({
    nowWallMs: 29.0,
    nextTargetWallMs: interval,
    frameIntervalMs: interval,
    isFinalFrame: false,
  });
  assert.equal(onTime.shouldDraw, true);
  assert.ok(Math.abs(onTime.nextTargetWallMs - interval * 2) < 1e-5);

  // Late spike recovers cleanly without queuing bursts
  const recovered = advanceMediaRecorderFrameDeadline({
    nowWallMs: 200,
    nextTargetWallMs: interval,
    frameIntervalMs: interval,
    isFinalFrame: false,
  });
  assert.equal(recovered.shouldDraw, true);
  assert.ok(Math.abs(recovered.nextTargetWallMs - (200 + interval)) < 1e-5);
});




