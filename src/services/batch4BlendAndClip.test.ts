import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBlueprint2dScene,
  isStaticBackgroundShapeList,
} from './blueprint2dSceneEngine';
import {
  CLIP_TO_PREVIOUS_SUPPORTED_KINDS,
  computeCinematicCameraFrame,
  drawBlueprintCustomLayers,
  isClipToPreviousSupportedKind,
  normalizeBlueprintBlendMode,
} from './blueprintCinematicFx';
import {
  createCompactAiBuilderContract,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import type { BlueprintCustomShape, BlueprintShotSpec } from './mp4DirectorService';

const testBaseDriver = {
  mouthOpenness: 0.25,
  viseme: 'aa' as const,
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0.2,
  gestureBoost: 0,
  impactBoost: 0,
  customOverlayDraws: [],
};

const testScenePalette = {
  primaryBg: '#0F172A',
  secondaryBg: '#1E293B',
  accentColor: '#F59E0B',
  metallicAccent: '#FDE68A',
};

const testCamFrame = computeCinematicCameraFrame({
  width: 1080,
  height: 1920,
  shot: { narration: '', durationSec: 4 },
  sceneProgress: 0.5,
  pulse: 0,
  globalSec: 1.0,
});

interface RecordedDrawOp {
  op: 'fill' | 'fillRect' | 'stroke' | 'fillText' | 'clip';
  fillStyle: unknown;
  globalCompositeOperation: string;
  clipCount: number;
  lastClipRule?: string;
  tx: number;
  ty: number;
}

function createRecordingCanvasCtx(withPath2DMock = false) {
  let saveDepth = 0;
  let minSaveDepth = 0;
  let currentTx = 0;
  let currentTy = 0;
  let currentClipCount = 0;
  let lastClipRule: string | undefined;

  const stack: Array<{
    tx: number;
    ty: number;
    alpha: number;
    fillStyle: unknown;
    strokeStyle: unknown;
    gco: string;
    clipCount: number;
    lastClipRule?: string;
  }> = [];

  const drawOps: RecordedDrawOp[] = [];
  const noop = () => {};

  const recordOp = (op: RecordedDrawOp['op']) => {
    drawOps.push({
      op,
      fillStyle: ctxObj.fillStyle,
      globalCompositeOperation: ctxObj.globalCompositeOperation,
      clipCount: currentClipCount,
      lastClipRule,
      tx: currentTx,
      ty: currentTy,
    });
  };

  const ctxObj: any = {
    canvas: { width: 1080, height: 1920, getContext: () => ctxObj },
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: currentTx, f: currentTy }),
    setTransform: noop,
    save: () => {
      saveDepth++;
      stack.push({
        tx: currentTx,
        ty: currentTy,
        alpha: ctxObj.globalAlpha,
        fillStyle: ctxObj.fillStyle,
        strokeStyle: ctxObj.strokeStyle,
        gco: ctxObj.globalCompositeOperation,
        clipCount: currentClipCount,
        lastClipRule,
      });
    },
    restore: () => {
      saveDepth--;
      if (saveDepth < minSaveDepth) minSaveDepth = saveDepth;
      const prev = stack.pop();
      if (prev) {
        currentTx = prev.tx;
        currentTy = prev.ty;
        ctxObj.globalAlpha = prev.alpha;
        ctxObj.fillStyle = prev.fillStyle;
        ctxObj.strokeStyle = prev.strokeStyle;
        ctxObj.globalCompositeOperation = prev.gco;
        currentClipCount = prev.clipCount;
        lastClipRule = prev.lastClipRule;
      }
    },
    clearRect: noop,
    fillRect: () => recordOp('fillRect'),
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    fill: () => recordOp('fill'),
    stroke: () => recordOp('stroke'),
    clip: (_pathOrRule?: unknown, maybeRule?: unknown) => {
      const rule =
        typeof _pathOrRule === 'string'
          ? _pathOrRule
          : typeof maybeRule === 'string'
            ? maybeRule
            : 'nonzero';
      currentClipCount += 1;
      lastClipRule = rule;
      recordOp('clip');
    },
    translate: (dx: number, dy: number) => {
      currentTx += dx;
      currentTy += dy;
    },
    scale: noop,
    rotate: noop,
    transform: noop,
    fillText: () => recordOp('fillText'),
    strokeText: noop,
    measureText: (t: string) => ({ width: String(t).length * 9 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    setLineDash: noop,
    drawImage: noop,
    imageSmoothingEnabled: true,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  };

  let origPath2D: unknown;
  if (withPath2DMock) {
    origPath2D = (globalThis as Record<string, unknown>).Path2D;
    (globalThis as Record<string, unknown>).Path2D = class MockPath2D {
      d?: string;
      constructor(d?: string) {
        this.d = d;
      }
    };
  }

  return {
    ctx: ctxObj as CanvasRenderingContext2D,
    getStats: () => ({
      saveDepth,
      minSaveDepth,
      currentTx,
      currentTy,
      finalGco: ctxObj.globalCompositeOperation,
      drawOps,
    }),
    cleanup: () => {
      if (withPath2DMock) {
        if (origPath2D === undefined) delete (globalThis as Record<string, unknown>).Path2D;
        else (globalThis as Record<string, unknown>).Path2D = origPath2D;
      }
    },
  };
}

test('normalizeBlueprintBlendMode and isClipToPreviousSupportedKind classify values deterministically', () => {
  assert.equal(normalizeBlueprintBlendMode('screen'), 'screen');
  assert.equal(normalizeBlueprintBlendMode('Multiply'), 'multiply');
  assert.equal(normalizeBlueprintBlendMode(' overlay '), 'overlay');
  assert.equal(normalizeBlueprintBlendMode('lighter'), 'lighter');
  assert.equal(normalizeBlueprintBlendMode('add'), 'lighter');
  assert.equal(normalizeBlueprintBlendMode('plus_lighter'), 'lighter');
  assert.equal(normalizeBlueprintBlendMode('source-over'), 'source-over');
  assert.equal(normalizeBlueprintBlendMode('invalid-blend'), undefined);

  for (const kind of ['rect', 'rounded_rect', 'circle', 'ellipse', 'ring', 'star', 'polygon', 'path', 'wedge']) {
    assert.equal(isClipToPreviousSupportedKind(kind), true, `${kind} should be supported for clipToPrevious`);
    assert.ok((CLIP_TO_PREVIOUS_SUPPORTED_KINDS as readonly string[]).includes(kind));
  }
  for (const kind of ['line', 'arrow', 'bezier', 'arc', 'text', 'badge', 'image', 'connector']) {
    assert.equal(isClipToPreviousSupportedKind(kind), false, `${kind} must fall back safely`);
  }
});

test('Per-shape blendMode applies globalCompositeOperation inside drawClampedCustomShapes (backgroundShapes, characters, props) without leaking to siblings', () => {
  const { ctx, getStats } = createRecordingCanvasCtx();

  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Blend mode isolation check.',
    durationSec: 4,
    hideCaption: true,
    hideHud: true,
    backgroundShapes: [
      { kind: 'circle', x: 50, y: 50, r: 18, fill: '#112233', blendMode: 'screen' },
      { kind: 'circle', x: 52, y: 52, r: 14, fill: '#223344', blendMode: 'multiply' },
      { kind: 'circle', x: 54, y: 54, r: 12, fill: '#334455', blendMode: 'overlay' },
      { kind: 'circle', x: 56, y: 56, r: 10, fill: '#445566', blendMode: 'lighter' },
      { kind: 'circle', x: 58, y: 58, r: 8, fill: '#556677' }, // Sibling with omitted blendMode MUST stay source-over
    ],
    characters: [
      {
        id: 'hero',
        name: 'Hero',
        role: 'educator',
        style: 'custom',
        x: 0.5,
        y: 0.78,
        customShapes: [
          { kind: 'rect', x: 0, y: 0, w: 30, h: 40, fill: '#AABBCC', blendMode: 'multiply' },
          { kind: 'rect', x: 0, y: 5, w: 20, h: 20, fill: '#BBCCDD' }, // Must stay source-over
        ],
      },
    ],
    props: [
      {
        id: 'orb',
        type: 'custom',
        x: 0.3,
        y: 0.5,
        customShapes: [
          { kind: 'circle', x: 0, y: 0, r: 18, fill: '#CCDD11', blendMode: 'screen' },
          { kind: 'circle', x: 0, y: 0, r: 10, fill: '#DD1122' }, // Must stay source-over
        ],
      },
    ],
  };

  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot,
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    ...testScenePalette,
    driverState: testBaseDriver,
  });

  const stats = getStats();
  assert.equal(stats.saveDepth, 0);
  assert.equal(stats.minSaveDepth, 0);
  assert.equal(stats.finalGco, 'source-over');

  const expectOp = (color: string, expectedGco: string) => {
    const matches = stats.drawOps.filter((op) => op.fillStyle === color && (op.op === 'fill' || op.op === 'fillRect'));
    assert.ok(matches.length >= 1, `Expected draw op for ${color}`);
    for (const m of matches) {
      assert.equal(m.globalCompositeOperation, expectedGco, `Expected ${color} to draw with ${expectedGco}`);
    }
  };

  expectOp('#112233', 'screen');
  expectOp('#223344', 'multiply');
  expectOp('#334455', 'overlay');
  expectOp('#445566', 'lighter');
  expectOp('#556677', 'source-over');
  expectOp('#AABBCC', 'multiply');
  expectOp('#BBCCDD', 'source-over');
  expectOp('#CCDD11', 'screen');
  expectOp('#DD1122', 'source-over');
});

test('Per-shape blendMode in layers[].shapes works alongside layers[].blendMode and stays isolated', () => {
  const { ctx, getStats } = createRecordingCanvasCtx();

  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Layer and shape blendMode compatibility.',
    durationSec: 4,
    layers: [
      {
        id: 'fx-layer',
        kind: 'shapes',
        zDepth: 1,
        blendMode: 'screen',
        shapes: [
          { kind: 'circle', x: 50, y: 50, r: 20, fill: '#123456' }, // Inherits layer's screen
          { kind: 'circle', x: 52, y: 52, r: 15, fill: '#234567', blendMode: 'multiply' }, // Overrides shape to multiply
          { kind: 'circle', x: 54, y: 54, r: 10, fill: '#345678' }, // Back to layer's screen without leakage
        ],
      },
      {
        id: 'normal-layer',
        kind: 'shapes',
        zDepth: 2,
        shapes: [
          { kind: 'circle', x: 60, y: 60, r: 10, fill: '#456789' }, // Normal layer remains source-over
        ],
      },
    ],
  };

  drawBlueprintCustomLayers({
    ctx,
    width: 1080,
    height: 1920,
    layers: shot.layers,
    zMin: -999,
    zMax: 999,
    camFrame: testCamFrame,
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    accent: '#F59E0B',
  });

  const stats = getStats();
  assert.equal(stats.saveDepth, 0);
  assert.equal(stats.finalGco, 'source-over');

  const byColor = (c: string) => stats.drawOps.filter((op) => op.op === 'fill' && op.fillStyle === c);
  assert.equal(byColor('#123456')[0]?.globalCompositeOperation, 'screen');
  assert.equal(byColor('#234567')[0]?.globalCompositeOperation, 'multiply');
  assert.equal(byColor('#345678')[0]?.globalCompositeOperation, 'screen');
  assert.equal(byColor('#456789')[0]?.globalCompositeOperation, 'source-over');
});

test('isStaticBackgroundShapeList bypasses transparent offscreen cache when any shape or clipChild uses non-normal blendMode', () => {
  const mkCircle = (i: number, blendMode?: BlueprintCustomShape['blendMode']): BlueprintCustomShape => ({
    kind: 'circle',
    x: 10 + i,
    y: 20,
    r: 4,
    fill: '#ABCDEF',
    ...(blendMode ? { blendMode } : {}),
  });

  const staticShapes = Array.from({ length: 18 }, (_, i) => mkCircle(i));
  assert.equal(isStaticBackgroundShapeList(staticShapes, 0, 0, 0), true);

  const sourceOverExplicit = [...staticShapes, mkCircle(19, 'source-over')];
  assert.equal(isStaticBackgroundShapeList(sourceOverExplicit, 0, 0, 0), true);

  const screenBlended = [...staticShapes, mkCircle(19, 'screen')];
  assert.equal(isStaticBackgroundShapeList(screenBlended, 0, 0, 0), false);

  const nestedMultiplyChild: BlueprintCustomShape[] = [
    ...staticShapes,
    {
      kind: 'rect',
      x: 50,
      y: 50,
      w: 30,
      h: 30,
      clipMask: true,
      clipChildren: [{ kind: 'circle', x: 0, y: 0, r: 8, fill: '#FEDCBA', blendMode: 'multiply' }],
    },
  ];
  assert.equal(isStaticBackgroundShapeList(nestedMultiplyChild, 0, 0, 0), false);
});

test('clipToPrevious:true clips using immediately preceding supported shape geometry inside save/restore and leaves siblings unclipped (drawBlueprint2dScene & drawBlueprintCustomLayers)', () => {
  const { ctx, getStats, cleanup } = createRecordingCanvasCtx(true);
  try {
    const shot: BlueprintShotSpec = {
      sceneType: 'cartoon_story',
      narration: 'clipToPrevious clipping chain and isolation.',
      durationSec: 4,
      hideCaption: true,
      hideHud: true,
      backgroundShapes: [
        { kind: 'circle', x: 40, y: 40, r: 22, rotationDeg: 25, fill: '#A10001' },
        { kind: 'rect', x: 40, y: 40, w: 40, h: 40, fill: '#A10002', clipToPrevious: true },
        { kind: 'ring', x: 60, y: 60, r: 24, innerRadius: 10, fill: '#A10003' }, // Unclipped + becomes evenodd mask for next
        { kind: 'rect', x: 60, y: 60, w: 40, h: 40, fill: '#A10004', clipToPrevious: true },
        { kind: 'path', d: 'M -10 -10 L 10 -10 L 10 10 Z', x: 75, y: 75, fill: '#A10005' },
        { kind: 'star', x: 75, y: 75, r: 16, fill: '#A10006', clipToPrevious: true },
        { kind: 'rect', x: 80, y: 80, w: 20, h: 20, fill: '#A10007' }, // Sibling after clipToPrevious MUST have same clip depth as unclipped A10001!
      ],
      layers: [
        {
          id: 'clip-layer',
          kind: 'shapes',
          zDepth: 1,
          shapes: [
            { kind: 'ring', x: 30, y: 30, r: 20, innerRadius: 8, rotation: 15, fill: '#B10001' },
            { kind: 'rect', x: 30, y: 30, w: 45, h: 45, fill: '#B10002', clipToPrevious: true },
            { kind: 'circle', x: 50, y: 50, r: 10, fill: '#B10003' },
          ],
        },
      ],
    };

    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot,
      localSec: 1.0,
      globalSec: 1.0,
      sceneProgress: 0.5,
      ...testScenePalette,
      driverState: testBaseDriver,
    });
    drawBlueprintCustomLayers({
      ctx,
      width: 1080,
      height: 1920,
      layers: shot.layers,
      zMin: -999,
      zMax: 999,
      camFrame: testCamFrame,
      sceneProgress: 0.5,
      localSec: 1.0,
      globalSec: 1.0,
      accent: '#F59E0B',
    });

    const stats = getStats();
    assert.equal(stats.saveDepth, 0);
    assert.equal(stats.minSaveDepth, 0);

    const findDraw = (c: string) =>
      stats.drawOps.find((op) => op.fillStyle === c && (op.op === 'fill' || op.op === 'fillRect'));

    const dA1 = findDraw('#A10001');
    const dA2 = findDraw('#A10002');
    const dA3 = findDraw('#A10003');
    const dA4 = findDraw('#A10004');
    const dA5 = findDraw('#A10005');
    const dA6 = findDraw('#A10006');
    const dA7 = findDraw('#A10007');

    assert.ok(dA1 && dA2 && dA3 && dA4 && dA5 && dA6 && dA7);
    assert.equal(dA2.clipCount, dA1.clipCount + 1, 'A2 should add 1 clip from preceding circle');
    assert.equal(dA3.clipCount, dA1.clipCount, 'A3 must not inherit A2 clip');
    assert.equal(dA4.clipCount, dA3.clipCount + 1, 'A4 should clip to preceding ring');
    assert.equal(dA4.lastClipRule, 'evenodd', 'Preceding ring mask should clip with evenodd rule');
    assert.equal(dA6.clipCount, dA5.clipCount + 1, 'A6 should clip to preceding path');
    assert.equal(dA7.clipCount, dA1.clipCount, 'A7 must restore back to container clip depth');

    const dB1 = findDraw('#B10001');
    const dB2 = findDraw('#B10002');
    const dB3 = findDraw('#B10003');
    assert.ok(dB1 && dB2 && dB3);
    assert.equal(dB2.clipCount, dB1.clipCount + 1, 'Layer rect B2 must clip to preceding ring B1');
    assert.equal(dB2.lastClipRule, 'evenodd');
    assert.equal(dB3.clipCount, dB1.clipCount, 'Layer sibling B3 must remain unclipped');
  } finally {
    cleanup();
  }
});

test('clipToPrevious:true gracefully falls back unclipped without crashing at index 0, after hidden/unsupported kinds, and leaves clipMask+clipChildren[] untouched', () => {
  const { ctx, getStats } = createRecordingCanvasCtx();

  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Graceful fallback and clipMask backward compatibility.',
    durationSec: 4,
    hideCaption: true,
    hideHud: true,
    backgroundShapes: [
      { kind: 'rect', x: 20, y: 35, w: 30, h: 30, fill: '#C10001', clipToPrevious: true }, // Index 0 fallback
      { kind: 'line', x1: 20, y1: 45, x2: 80, y2: 45, stroke: '#FFFFFF' },
      { kind: 'circle', x: 40, y: 40, r: 15, fill: '#C10002', clipToPrevious: true }, // After line -> fallback unclipped
      { kind: 'circle', x: 50, y: 50, r: 15, opacity: 0, fill: '#C10003' }, // Hidden -> clears prevShapeClip
      { kind: 'rect', x: 50, y: 50, w: 20, h: 20, fill: '#C10004', clipToPrevious: true }, // After hidden -> fallback unclipped
      {
        kind: 'rounded_rect',
        x: 70,
        y: 70,
        w: 30,
        h: 30,
        borderRadius: 6,
        fill: '#C10005',
        clipMask: true,
        clipChildren: [
          { kind: 'circle', x: 0, y: 0, r: 10, fill: '#C10006' },
          { kind: 'rect', x: 0, y: 0, w: 16, h: 16, fill: '#C10007', clipToPrevious: true },
        ],
      },
    ],
    layers: [
      {
        id: 'fallback-layer',
        kind: 'shapes',
        zDepth: 1,
        shapes: [
          { kind: 'text', x: 50, y: 20, text: 'Header', fontSize: 16, fill: '#FFFFFF' },
          { kind: 'rect', x: 50, y: 25, w: 40, h: 12, fill: '#D10001', clipToPrevious: true }, // After text -> unclipped
        ],
      },
    ],
  };

  assert.doesNotThrow(() => {
    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot,
      localSec: 1.0,
      globalSec: 1.0,
      sceneProgress: 0.5,
      ...testScenePalette,
      driverState: testBaseDriver,
    });
    drawBlueprintCustomLayers({
      ctx,
      width: 1080,
      height: 1920,
      layers: shot.layers,
      zMin: -999,
      zMax: 999,
      camFrame: testCamFrame,
      sceneProgress: 0.5,
      localSec: 1.0,
      globalSec: 1.0,
      accent: '#F59E0B',
    });
  });

  const stats = getStats();
  assert.equal(stats.saveDepth, 0);
  assert.equal(stats.minSaveDepth, 0);

  const findDraw = (c: string) =>
    stats.drawOps.find((op) => op.fillStyle === c && (op.op === 'fill' || op.op === 'fillRect'));

  const dC1 = findDraw('#C10001');
  const dC2 = findDraw('#C10002');
  const dC4 = findDraw('#C10004');
  const dC5 = findDraw('#C10005');
  const dC6 = findDraw('#C10006');
  const dC7 = findDraw('#C10007');
  const dD1 = findDraw('#D10001');

  assert.ok(dC1 && dC2 && dC4 && dC5 && dC6 && dC7 && dD1);
  // None of C1, C2, C4 should have an extra clip above baseline container depth
  assert.equal(dC2.clipCount, dC1.clipCount);
  assert.equal(dC4.clipCount, dC1.clipCount);
  // clipMask (C5) clips its children: C6 gets clipMask (+ childClipRect), and C7 inside clipChildren gets +1 from C6
  assert.ok(dC6.clipCount >= dC5.clipCount + 1, 'clipMask:true + clipChildren[] must still clip child C6');
  assert.equal(dC7.clipCount, dC6.clipCount + 1, 'clipToPrevious inside clipChildren[] clips to C6');
  // Layer fallback D1 draws unclipped without crashing
  assert.equal(dD1.op, 'fill');
  assert.equal(dD1.clipCount, 0);
});

test('blueprintSchemaValidator documents exact clipToPrevious supported kinds and validates blendMode & clipToPrevious sequences', () => {
  const contract = createCompactAiBuilderContract();
  const compDoc = contract.shapes.compositing;
  for (const kind of CLIP_TO_PREVIOUS_SUPPORTED_KINDS) {
    assert.ok(compDoc.includes(kind), `Contract compositing doc must document supported kind "${kind}"`);
  }
  assert.ok(compDoc.includes('clipMask:true+clipChildren[]'));
  assert.ok(compDoc.includes('blendMode'));

  // Valid blueprint with supported clipToPrevious + valid blendMode -> 0 warnings
  const validBp = {
    aspectRatio: '16:9',
    shots: [
      {
        durationSec: 4,
        narration: 'Clean vector compositing shot.',
        backgroundShapes: [
          { kind: 'circle', x: 50, y: 50, r: 20, fill: '#112233' },
          { kind: 'rect', x: 50, y: 50, w: 40, h: 40, fill: '#445566', blendMode: 'Screen', clipToPrevious: 'true' },
        ],
      },
    ],
  };
  const cleanReport = validateAndAutoFixBlueprint(validBp);
  assert.equal(cleanReport.ok, true);
  assert.equal(cleanReport.warnings.length, 0, `Expected 0 warnings, got: ${JSON.stringify(cleanReport.warnings)}`);
  const fixedBg = (cleanReport.fixedObject as any).shots[0].backgroundShapes;
  assert.equal(fixedBg[1].blendMode, 'screen');
  assert.equal(fixedBg[1].clipToPrevious, true);

  // Invalid blendMode + unsupported predecessor for clipToPrevious -> emits explicit non-fatal warnings
  const warnBp = {
    aspectRatio: '16:9',
    shots: [
      {
        durationSec: 4,
        narration: 'Invalid compositing diagnostics test.',
        backgroundShapes: [
          { kind: 'line', x1: 10, y1: 10, x2: 90, y2: 10, stroke: '#FFFFFF' },
          { kind: 'rect', x: 50, y: 50, w: 30, h: 30, fill: '#FF0000', blendMode: 'cosmic-warp', clipToPrevious: true },
        ],
      },
    ],
  };
  const warnReport = validateAndAutoFixBlueprint(warnBp);
  assert.equal(warnReport.ok, true);
  assert.ok(warnReport.warnings.some((w) => w.code === 'UNKNOWN_SHAPE_BLEND_MODE'));
  assert.ok(warnReport.warnings.some((w) => w.code === 'CLIP_TO_PREVIOUS_UNSUPPORTED_SOURCE'));
});
