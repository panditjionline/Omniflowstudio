import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeCameraSafeBgPad,
  computeCinematicCameraFrame,
  computeLayerParallaxProjection,
  computeSpeakerAutoFocusAdjustment,
  evaluateCriticallyDampedStep,
  resolveCameraKeyframeTargetPercent,
} from './blueprintCinematicFx';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';
import { parseAndValidatePresetJson } from './cinemaStyleStore';
import type { BlueprintShotSpec } from './mp4DirectorService';

function assertAllCornersCovered(params: {
  width: number;
  height: number;
  bgScale: number;
  pivotX: number;
  pivotY: number;
  offsetX: number;
  offsetY: number;
  rotationRad: number;
  perspectiveSkewX: number;
  orbitParallaxX: number;
  tiltParallaxY: number;
  depthFactor: number;
  label: string;
}): void {
  const {
    width,
    height,
    bgScale,
    pivotX,
    pivotY,
    offsetX,
    offsetY,
    rotationRad,
    perspectiveSkewX,
    orbitParallaxX,
    tiltParallaxY,
    depthFactor,
    label,
  } = params;
  const tx = offsetX + orbitParallaxX * depthFactor;
  const ty = offsetY + tiltParallaxY * depthFactor;
  const skew = perspectiveSkewX * depthFactor;
  const cosR = Math.cos(rotationRad);
  const sinR = Math.sin(rotationRad);
  const corners: Array<[number, number]> = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
  for (const [vx, vy] of corners) {
    const rx = vx - pivotX - tx;
    const ry = vy - pivotY - ty;
    const ux = rx * cosR + ry * sinR;
    const uy = -rx * sinR + ry * cosR;
    const srcX = pivotX + (ux - skew * uy) / bgScale;
    const srcY = pivotY + uy / bgScale;
    assert.ok(
      srcX >= -0.5 && srcX <= width + 0.5 && srcY >= -0.5 && srcY <= height + 0.5,
      `${label}: corner (${vx},${vy}) maps outside source bg at (${srcX.toFixed(2)}, ${srcY.toFixed(2)}) with bgScale=${bgScale.toFixed(4)}`,
    );
  }
}

test('Phase 2.1: computeCameraSafeBgPad guarantees full corner coverage for pan + tilt + roll + skew in both keyframe and non-keyframe modes', () => {
  for (const [width, height] of [
    [1080, 1920],
    [1920, 1080],
  ]) {
    // Direct pad test with combined extreme transforms
    const pad = computeCameraSafeBgPad({
      width,
      height,
      pivotX: width * 0.5,
      pivotY: height * 0.68,
      offsetX: width * 0.18,
      offsetY: -height * 0.12,
      rotationRad: (12 * Math.PI) / 180,
      perspectiveSkewX: 0.055,
      orbitParallaxX: width * 0.08,
      tiltParallaxY: height * 0.04,
    });
    for (const df of [0.42, 1.0]) {
      assertAllCornersCovered({
        width,
        height,
        bgScale: pad,
        pivotX: width * 0.5,
        pivotY: height * 0.68,
        offsetX: width * 0.18,
        offsetY: -height * 0.12,
        rotationRad: (12 * Math.PI) / 180,
        perspectiveSkewX: 0.055,
        orbitParallaxX: width * 0.08,
        tiltParallaxY: height * 0.04,
        depthFactor: df,
        label: `direct-${width}x${height}-df${df}`,
      });
    }

    // Keyframe mode
    const kfFrame = computeCinematicCameraFrame({
      width,
      height,
      shot: {
        narration: 'kf test',
        cameraKeyframes: [
          { t: 0, x: 25, y: 35, zoom: 1.0, rollDeg: 8, orbitDeg: 18, tiltDeg: 10 },
          { t: 1, x: 75, y: 65, zoom: 1.2, rollDeg: -10, orbitDeg: -22, tiltDeg: -12 },
        ],
      } as BlueprintShotSpec,
      sceneProgress: 0.15,
      pulse: 0,
      globalSec: 1.2,
    });
    for (const df of [0.42, 1.0]) {
      assertAllCornersCovered({
        width,
        height,
        bgScale: kfFrame.bgScale,
        pivotX: kfFrame.pivotX,
        pivotY: kfFrame.pivotY,
        offsetX: kfFrame.offsetX,
        offsetY: kfFrame.offsetY,
        rotationRad: kfFrame.rotationRad,
        perspectiveSkewX: kfFrame.perspectiveSkewX,
        orbitParallaxX: kfFrame.orbitParallaxX,
        tiltParallaxY: kfFrame.tiltParallaxY,
        depthFactor: df,
        label: `keyframe-${width}x${height}-df${df}`,
      });
    }

    // Non-keyframe mode
    const stdFrame = computeCinematicCameraFrame({
      width,
      height,
      shot: {
        narration: 'std test',
        cameraMove: 'pan_right',
        cameraAngle: 'dutch_tilt',
        orbitDeg: 20,
        tiltDeg: 12,
      } as BlueprintShotSpec,
      sceneProgress: 0.85,
      pulse: 0,
      globalSec: 2.5,
    });
    for (const df of [0.42, 1.0]) {
      assertAllCornersCovered({
        width,
        height,
        bgScale: stdFrame.bgScale,
        pivotX: stdFrame.pivotX,
        pivotY: stdFrame.pivotY,
        offsetX: stdFrame.offsetX,
        offsetY: stdFrame.offsetY,
        rotationRad: stdFrame.rotationRad,
        perspectiveSkewX: stdFrame.perspectiveSkewX,
        orbitParallaxX: stdFrame.orbitParallaxX,
        tiltParallaxY: stdFrame.tiltParallaxY,
        depthFactor: df,
        label: `std-${width}x${height}-df${df}`,
      });
    }
  }

  // Static frame with no transform stays exact 1.0
  assert.equal(
    computeCameraSafeBgPad({ width: 1080, height: 1920 }),
    1,
    'Zero transform should return exact pad 1',
  );
});

test('Phase 2.2: coordMode explicitly disambiguates percent vs normalized while preserving legacy heuristic', () => {
  // Explicit percent: 1 means 1%, NOT 100%!
  assert.equal(resolveCameraKeyframeTargetPercent(1, 50, 'percent'), 1);
  assert.equal(resolveCameraKeyframeTargetPercent(0.5, 50, 'percent'), 0.5);
  // Explicit normalized: 0.5 means 50%, 1 means 100%
  assert.equal(resolveCameraKeyframeTargetPercent(0.5, 50, 'normalized'), 50);
  assert.equal(resolveCameraKeyframeTargetPercent(1, 50, 'normalized'), 100);
  // Omitted keeps legacy heuristic verbatim
  assert.equal(resolveCameraKeyframeTargetPercent(0.5, 50), 50);
  assert.equal(resolveCameraKeyframeTargetPercent(1, 50), 100);
  assert.equal(resolveCameraKeyframeTargetPercent(32, 50), 32);

  // Inside computeCinematicCameraFrame
  const pctFrame = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: {
      narration: 'percent coord',
      cameraCoordMode: 'percent',
      cameraKeyframes: [
        { t: 0, x: 1, y: 50, zoom: 1.0 },
        { t: 1, x: 1, y: 50, zoom: 1.0 },
      ],
    } as BlueprintShotSpec,
    sceneProgress: 0.5,
    pulse: 0,
  });
  assert.equal(pctFrame.targetX, 1, 'cameraCoordMode="percent" must keep x=1 at 1%');

  const normFrame = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: {
      narration: 'normalized coord',
      cameraCoordMode: 'normalized',
      cameraKeyframes: [
        { t: 0, x: 0.25, y: 0.4, zoom: 1.0 },
        { t: 1, x: 0.75, y: 0.6, zoom: 1.0 },
      ],
    } as BlueprintShotSpec,
    sceneProgress: 0.5,
    pulse: 0,
  });
  assert.ok(Math.abs(normFrame.targetX - 50) < 0.01, `Expected 50%, got ${normFrame.targetX}`);
  assert.ok(Math.abs(normFrame.targetY - 50) < 0.01, `Expected 50%, got ${normFrame.targetY}`);

  // Sanitization preserves Phase 2 optional camera fields and respects percent coordMode on targetX: 1
  const parsed = parseAndValidatePresetJson(
    JSON.stringify({
      name: 'Camera Phase 2 Test',
      shots: [
        {
          narration: 'Test camera fields',
          camera: {
            smoothing: 0.6,
            autoFocusDamping: 0.5,
            carryFromPrevShot: true,
            coordMode: 'percent',
            targetX: 1,
          },
          cameraKeyframes: [
            { t: 0, x: 1, y: 50, zoom: 1.0, coordMode: 'percent', targetX: 1 },
            { t: 1, x: 80, y: 50, zoom: 1.2 },
          ],
        },
      ],
    }),
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const s0 = parsed.preset.shots?.[0];
  assert.ok(s0);
  assert.equal(s0.cameraSmoothing, 0.6);
  assert.equal(s0.autoFocusDamping, 0.5);
  assert.equal(s0.carryFromPrevShot, true);
  assert.equal(s0.cameraCoordMode, 'percent');
  assert.equal(s0.targetX, 1, 'Sanitizer must NOT multiply targetX=1 by 100 when coordMode="percent"');
  assert.equal(s0.cameraKeyframes?.[0]?.coordMode, 'percent');
  assert.equal(s0.cameraKeyframes?.[0]?.targetX, 1);
});

test('Phase 2.3: deterministic smoothing, autoFocusDamping, and carryFromPrevShot are seek-repeatable and preserve legacy defaults', () => {
  assert.equal(evaluateCriticallyDampedStep(0, 0.8), 0);
  assert.equal(evaluateCriticallyDampedStep(1, 0.8), 1);
  assert.ok(evaluateCriticallyDampedStep(0.35, 0.9) < evaluateCriticallyDampedStep(0.35, 0.2));

  // Smoothing produces smooth deterministic spline interpolation across 3 keyframes
  const kfShotBase: BlueprintShotSpec = {
    narration: '3-kf shot',
    cameraKeyframes: [
      { t: 0, x: 20, y: 50, zoom: 1.0, easing: 'linear' },
      { t: 0.5, x: 80, y: 50, zoom: 1.4, easing: 'linear' },
      { t: 1, x: 50, y: 50, zoom: 1.1, easing: 'linear' },
    ],
  };
  const kfLegacyMid = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: kfShotBase,
    sceneProgress: 0.25,
    pulse: 0,
  });
  const kfSmoothA = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { ...kfShotBase, cameraSmoothing: 0.85 },
    sceneProgress: 0.25,
    pulse: 0,
  });
  const kfSmoothB = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { ...kfShotBase, cameraSmoothing: 0.85 },
    sceneProgress: 0.25,
    pulse: 0,
  });
  assert.deepEqual(kfSmoothA, kfSmoothB, 'Random-access seek with smoothing must be 100% deterministic');
  assert.notEqual(
    kfSmoothA.targetX,
    kfLegacyMid.targetX,
    'cameraSmoothing > 0 should smooth intermediate keyframe motion',
  );

  // autoFocusDamping widens settle window deterministically
  const afLegacy = computeSpeakerAutoFocusAdjustment({
    width: 1080,
    height: 1920,
    hasManualCameraOverride: false,
    speakerAutoFocus: {
      hasMultipleCharacters: true,
      isActiveSpeech: true,
      activeSpeakerNormX: 0.25,
      prevSpeakerNormX: 0.75,
      turnProgress: 0.2,
      isTurnTransition: true,
    },
  });
  const afDamped = computeSpeakerAutoFocusAdjustment({
    width: 1080,
    height: 1920,
    autoFocusDamping: 0.8,
    hasManualCameraOverride: false,
    speakerAutoFocus: {
      hasMultipleCharacters: true,
      isActiveSpeech: true,
      activeSpeakerNormX: 0.25,
      prevSpeakerNormX: 0.75,
      turnProgress: 0.2,
      isTurnTransition: true,
    },
  });
  assert.ok(
    afDamped.focusNormX > afLegacy.focusNormX,
    `Damped auto-focus should lag more smoothly at turnProgress=0.2 (damped=${afDamped.focusNormX.toFixed(3)}, legacy=${afLegacy.focusNormX.toFixed(3)})`,
  );

  // carryFromPrevShot blends smoothly from prevShot's t=1 end frame
  const prevShot: BlueprintShotSpec = {
    narration: 'Prev shot',
    cameraKeyframes: [
      { t: 0, x: 50, y: 50, zoom: 1.0 },
      { t: 1, x: 72, y: 40, zoom: 1.35 },
    ],
  };
  const nextShotNoCarry: BlueprintShotSpec = {
    narration: 'Next shot',
    cameraKeyframes: [
      { t: 0, x: 30, y: 60, zoom: 1.0 },
      { t: 1, x: 30, y: 60, zoom: 1.0 },
    ],
  };
  const nextWithout = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: nextShotNoCarry,
    prevShot,
    sceneProgress: 0,
    pulse: 0,
  });
  const nextWithStart = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { ...nextShotNoCarry, carryFromPrevShot: true },
    prevShot,
    sceneProgress: 0,
    pulse: 0,
  });
  const nextWithDone = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { ...nextShotNoCarry, carryFromPrevShot: true },
    prevShot,
    sceneProgress: 0.55,
    pulse: 0,
  });
  assert.equal(nextWithout.targetX, 30, 'Legacy default without carryFromPrevShot must NOT blend');
  assert.ok(Math.abs(nextWithStart.targetX - 72) < 0.01, 'carryFromPrevShot at t=0 must start at prevShot end X');
  assert.ok(Math.abs(nextWithStart.stageScale - 1.35) < 0.01, 'carryFromPrevShot at t=0 must start at prevShot end zoom');
  assert.ok(Math.abs(nextWithDone.targetX - 30) < 0.01, 'carryFromPrevShot settles onto current shot targetX');
});

test('Phase 2.4: computeLayerParallaxProjection uses unified camFrame without duplicated 0.048 drift', () => {
  const frame = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: {
      narration: 'Parallax shot',
      cameraMove: 'pan_right',
      orbitDeg: 14,
      tiltDeg: 8,
    } as BlueprintShotSpec,
    sceneProgress: 0.75,
    pulse: 0,
    globalSec: 2.0,
  });
  const pStage = computeLayerParallaxProjection(frame, 1.0);
  const pMid = computeLayerParallaxProjection(frame, 0.5);
  assert.equal(pStage.baseDriftX, frame.offsetX + frame.orbitParallaxX);
  assert.equal(pStage.baseDriftY, frame.offsetY + frame.tiltParallaxY);
  assert.equal(pStage.perspectiveSkewX, frame.perspectiveSkewX);
  assert.equal(pStage.zoomDelta, frame.stageScale - 1);
  assert.equal(pMid.perspectiveSkewX, frame.perspectiveSkewX * 0.5);
  assert.equal(pMid.baseDriftX, frame.offsetX + frame.orbitParallaxX * 0.5);
});

test('Phase 2.5: close-up shot (stageScale >= 1.35) shares a single immutable camFrame across background and stage', () => {
  const recordedTransforms: Array<{ ty: number; sx: number; sy: number }> = [];
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  let curTx = 0;
  let curTy = 0;
  let curSx = 1;
  let curSy = 1;
  const stack: Array<{ tx: number; ty: number; sx: number; sy: number }> = [];

  const mockCtx = {
    save: () => stack.push({ tx: curTx, ty: curTy, sx: curSx, sy: curSy }),
    restore: () => {
      const prev = stack.pop();
      if (prev) ({ tx: curTx, ty: curTy, sx: curSx, sy: curSy } = prev);
    },
    translate: (x: number, y: number) => {
      curTx += x * curSx;
      curTy += y * curSy;
    },
    scale: (x: number, y: number) => {
      curSx *= x;
      curSy *= y;
      if (x >= 1.35) {
        recordedTransforms.push({ ty: curTy, sx: curSx, sy: curSy });
      }
    },
    rotate: noop,
    transform: noop,
    setTransform: noop,
    resetTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    getLineDash: () => [],
    lineDashOffset: 0,
    drawImage: noop,
    measureText: (txt: string) => ({
      width: txt.length * 10,
      actualBoundingBoxAscent: 12,
      actualBoundingBoxDescent: 4,
    }),
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    createConicGradient: () => gradStub,
    createPattern: () => null,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    imageSmoothingEnabled: true,
    canvas: { width: 1080, height: 1920 },
  } as unknown as CanvasRenderingContext2D;

  drawBlueprint2dScene({
    ctx: mockCtx,
    width: 1080,
    height: 1920,
    shot: {
      narration: 'Dramatic awakening close up',
      background: 'blank_canvas',
      cameraZoom: 1.55,
      cameraMove: 'static_crisp',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'hero',
          name: 'Hero',
          x: 0.5,
          y: 0.88,
          scale: 1.0,
          action: 'idle',
        },
      ],
      backgroundShapes: [
        { kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#1e293b' },
      ],
    },
    driverState: {
      energyPulse: 0,
      beatPulse: 0,
      amplitude: 0,
      bass: 0,
      mid: 0,
      high: 0,
      bpm: 120,
      wordIndex: 0,
      spokenWords: [],
      activeWord: '',
      isSpeaking: false,
      progress: 0.5,
      timeSec: 1.0,
    } as never,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#e2e8f0',
  });

  // Collect all unique camera-level transforms at stageScale ~ 1.55
  const camLevelTransforms = recordedTransforms.filter((t) => Math.abs(t.sx - 1.55) < 0.02);
  assert.ok(camLevelTransforms.length >= 2, 'Expected both background and character stage camera transforms');
  const firstTy = camLevelTransforms[0].ty;
  for (const t of camLevelTransforms) {
    assert.ok(
      Math.abs(t.ty - firstTy) < 0.01,
      `Expected background & stage to share ONE immutable camFrame (got ty=${firstTy.toFixed(2)} vs ${t.ty.toFixed(2)})`,
    );
  }
});
