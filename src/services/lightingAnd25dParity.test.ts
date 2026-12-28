import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractShapeGradientBaseHex,
  isCharacterBodyOrFacePartRole,
  resolveCinemaDefaultVolumetricLayers,
  shouldFeatherRayPolygonShape,
  shouldUseCameraInvariantStaticShapesBake,
} from './exportPipelineHelpers';
import {
  computeCinematicCameraFrame,
  drawCrispDirectionalRimEdge,
  resolveLightDirectionVector,
  resolveVolumetricShaftOrigin,
} from './blueprintCinematicFx';

test('resolveVolumetricShaftOrigin respects explicit shot.lightDirectionDeg and falls back to legacy sky defaults', () => {
  const dirRight = resolveLightDirectionVector({ lightDirectionDeg: 0 });
  const rightOrigin = resolveVolumetricShaftOrigin(1080, 1920, false, dirRight);
  assert.ok(rightOrigin.sourceX > 1080 * 0.85);
  assert.equal(rightOrigin.slantDir, -1);

  const dirLeft = resolveVolumetricShaftOrigin(1080, 1920, true, resolveLightDirectionVector({ lightDirectionDeg: 180 }));
  assert.ok(dirLeft.sourceX < 1080 * 0.15);
  assert.equal(dirLeft.slantDir, 1);

  const warmLegacy = resolveVolumetricShaftOrigin(1080, 1920, true, resolveLightDirectionVector({}));
  assert.equal(warmLegacy.sourceX, 1080 * 0.78);
  assert.equal(warmLegacy.slantDir, -1);

  const coolLegacy = resolveVolumetricShaftOrigin(1080, 1920, false);
  assert.equal(coolLegacy.sourceX, 1080 * 0.24);
  assert.equal(coolLegacy.slantDir, 1);
});

test('resolveCinemaDefaultVolumetricLayers honors volumetric_rays atmosphere without overriding explicit 0 or blank white', () => {
  assert.equal(resolveCinemaDefaultVolumetricLayers(undefined, false, 'volumetric_rays'), 3);
  assert.equal(resolveCinemaDefaultVolumetricLayers(undefined, false, 'clean'), 2);
  assert.equal(resolveCinemaDefaultVolumetricLayers(0, false, 'volumetric_rays'), 0);
  assert.equal(resolveCinemaDefaultVolumetricLayers(undefined, true, 'volumetric_rays'), 0);
});

test('shouldUseCameraInvariantStaticShapesBake caches static non-parallax back_mid shapes safely', () => {
  const staticShapes = [
    { kind: 'rect', x: 50, y: 50, w: 90, h: 40 },
    { kind: 'circle', x: 30, y: 30, r: 10 },
    { kind: 'polygon', points: [{ x: 10, y: 80 }, { x: 50, y: 40 }, { x: 90, y: 80 }] },
    { kind: 'rounded_rect', x: 50, y: 70, w: 40, h: 20 },
  ];
  assert.equal(
    shouldUseCameraInvariantStaticShapesBake({
      shapes: staticShapes,
      hasExplicitBgParallax: false,
      areBgShapesStatic: true,
      dofBlurBgPx: 0,
      ambientEffect: 'sun_dust',
    }),
    true,
  );
  assert.equal(
    shouldUseCameraInvariantStaticShapesBake({
      shapes: staticShapes.slice(0, 3),
      hasExplicitBgParallax: false,
      areBgShapesStatic: true,
      dofBlurBgPx: 0,
    }),
    false,
  );
  assert.equal(
    shouldUseCameraInvariantStaticShapesBake({
      shapes: [...staticShapes.slice(0, 3), { blendMode: 'screen' }],
      hasExplicitBgParallax: false,
      areBgShapesStatic: true,
      dofBlurBgPx: 0,
    }),
    false,
  );
  assert.equal(
    shouldUseCameraInvariantStaticShapesBake({
      shapes: staticShapes,
      hasExplicitBgParallax: true,
      areBgShapesStatic: true,
      dofBlurBgPx: 0,
    }),
    false,
  );
});

test('computeCinematicCameraFrame interpolates fromOrbitDeg and toOrbitDeg inside cameraKeyframes', () => {
  const shot = {
    id: 'kf-orbit',
    durationSec: 4,
    cameraKeyframes: [
      { t: 0, x: 50, y: 50, zoom: 1, fromOrbitDeg: -20, toOrbitDeg: 40 },
      { t: 1, x: 50, y: 50, zoom: 1.2 },
    ],
  } as unknown as Parameters<typeof computeCinematicCameraFrame>[0]['shot'];

  const startFrame = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot,
    sceneProgress: 0,
    pulse: 0,
  });
  const endFrame = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot,
    sceneProgress: 1,
    pulse: 0,
  });
  assert.ok(Math.abs(startFrame.orbitDeg - -20) < 0.01);
  assert.ok(endFrame.orbitDeg > 15, `expected endFrame orbitDeg > 15, got ${endFrame.orbitDeg}`);
});

test('extractShapeGradientBaseHex, isCharacterBodyOrFacePartRole, and shouldFeatherRayPolygonShape behave deterministically', () => {
  assert.equal(
    extractShapeGradientBaseHex({
      fillGradient: { type: 'linear', stops: [{ offset: 0, color: 'rgba(0,0,0,0)' }, { offset: 0.5, color: '#38bdf8' }] },
    }),
    '#38BDF8',
  );
  assert.equal(extractShapeGradientBaseHex({ fill: '#abcdef' }), '#ABCDEF');
  assert.equal(isCharacterBodyOrFacePartRole('head'), true);
  assert.equal(isCharacterBodyOrFacePartRole('left_forearm'), true);
  assert.equal(isCharacterBodyOrFacePartRole('temple_pillar'), false);

  assert.equal(
    shouldFeatherRayPolygonShape({
      shapeKind: 'polygon',
      id: 'sun_ray_left',
      hasStroke: false,
      blendMode: 'screen',
      opacity: 0.9,
    }),
    true,
  );
  assert.equal(
    shouldFeatherRayPolygonShape({
      shapeKind: 'polygon',
      name: 'Golden Sunbeam',
      hasStroke: false,
      opacity: 0.45,
    }),
    true,
  );
  assert.equal(
    shouldFeatherRayPolygonShape({
      shapeKind: 'polygon',
      id: 'stone_pillar',
      hasStroke: false,
      blendMode: 'source-over',
      opacity: 1,
    }),
    false,
  );
});

test('drawCrispDirectionalRimEdge clips inside rect or ellipse silhouette with zero stroke calls', () => {
  let strokeCalls = 0;
  let fillRectCalls = 0;
  let clipCalls = 0;
  const mockCtx = {
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    ellipse() {},
    clip() { clipCalls++; },
    stroke() { strokeCalls++; },
    fillRect() { fillRectCalls++; },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    globalCompositeOperation: 'source-over',
    fillStyle: '',
  } as unknown as CanvasRenderingContext2D;

  drawCrispDirectionalRimEdge(mockCtx, {
    cx: 100,
    cy: 120,
    radiusX: 60,
    radiusY: 40,
    rimColor: '#FDE68A',
    intensity: 0.6,
    lightDir: resolveLightDirectionVector({ lightDirectionDeg: 315 }),
    shape: 'rect',
  });

  assert.equal(strokeCalls, 0);
  assert.equal(clipCalls, 1);
  assert.equal(fillRectCalls, 1);
});
