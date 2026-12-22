import test from 'node:test';
import assert from 'node:assert/strict';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';
import {
  computeCinematicCameraFrame,
  drawBlueprintCustomLayers,
  drawBlueprintParticleEmitters,
} from './blueprintCinematicFx';
import { sanitizeBlueprintCustomShapes } from './cinemaStyleStore';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import {
  compileTimedStoryboard,
  resolveBrowserExportDimensions,
} from './browserNativeMp4Engine';
import { synthesizeOfflineCadenceVocalWavBlob } from './ttsService';
import { compositeDualFrameCrossDissolve } from './motionThemes';
import type {
  BlueprintCustomShape,
  BlueprintShotSpec,
  NormalizedStoryboardDoc,
} from './mp4DirectorService';

const baseDriver = {
  mouthOpenness: 0.2,
  viseme: 'aa' as const,
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0.15,
  gestureBoost: 0,
  impactBoost: 0,
  customOverlayDraws: [],
};

const scenePalette = {
  primaryBg: '#0F172A',
  secondaryBg: '#1E293B',
  accentColor: '#F59E0B',
  metallicAccent: '#FDE68A',
};

interface RecordedBatch7Op {
  op:
    | 'fill'
    | 'fillRect'
    | 'stroke'
    | 'fillText'
    | 'clip'
    | 'rect'
    | 'roundRect'
    | 'ellipse'
    | 'arc'
    | 'moveTo'
    | 'lineTo'
    | 'quadraticCurveTo';
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  globalAlpha: number;
  globalCompositeOperation: string;
  clipCount: number;
  tx: number;
  ty: number;
  args?: number[];
}

function createRecordingCtx(width = 1080, height = 1920, withPath2DMock = false) {
  let saveDepth = 0;
  let minSaveDepth = 0;
  let currentTx = 0;
  let currentTy = 0;
  let currentClipCount = 0;

  const stack: Array<{
    tx: number;
    ty: number;
    alpha: number;
    fillStyle: unknown;
    strokeStyle: unknown;
    lineWidth: number;
    gco: string;
    clipCount: number;
  }> = [];

  const ops: RecordedBatch7Op[] = [];
  const noop = () => {};

  const record = (op: RecordedBatch7Op['op'], args?: number[]) => {
    ops.push({
      op,
      fillStyle: ctxObj.fillStyle,
      strokeStyle: ctxObj.strokeStyle,
      lineWidth: ctxObj.lineWidth,
      globalAlpha: ctxObj.globalAlpha,
      globalCompositeOperation: ctxObj.globalCompositeOperation,
      clipCount: currentClipCount,
      tx: currentTx,
      ty: currentTy,
      args,
    });
  };

  const ctxObj: any = {
    canvas: { width, height, getContext: () => ctxObj },
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: currentTx, f: currentTy }),
    setTransform: (a?: number, _b?: number, _c?: number, _d?: number, e?: number, f?: number) => {
      if (typeof a === 'number' && typeof e === 'number' && typeof f === 'number') {
        currentTx = e;
        currentTy = f;
      }
    },
    save: () => {
      saveDepth++;
      stack.push({
        tx: currentTx,
        ty: currentTy,
        alpha: ctxObj.globalAlpha,
        fillStyle: ctxObj.fillStyle,
        strokeStyle: ctxObj.strokeStyle,
        lineWidth: ctxObj.lineWidth,
        gco: ctxObj.globalCompositeOperation,
        clipCount: currentClipCount,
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
        ctxObj.lineWidth = prev.lineWidth;
        ctxObj.globalCompositeOperation = prev.gco;
        currentClipCount = prev.clipCount;
      }
    },
    clearRect: noop,
    fillRect: (x: number, y: number, w: number, h: number) => record('fillRect', [x, y, w, h]),
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: (x: number, y: number) => record('moveTo', [x, y]),
    lineTo: (x: number, y: number) => record('lineTo', [x, y]),
    arc: (x: number, y: number, r: number) => record('arc', [x, y, r]),
    arcTo: noop,
    ellipse: (x: number, y: number, rx: number, ry: number) => record('ellipse', [x, y, rx, ry]),
    rect: (x: number, y: number, w: number, h: number) => record('rect', [x, y, w, h]),
    roundRect: (x: number, y: number, w: number, h: number, r?: number) =>
      record('roundRect', [x, y, w, h, typeof r === 'number' ? r : 0]),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => record('quadraticCurveTo', [cx, cy, x, y]),
    bezierCurveTo: noop,
    fill: () => record('fill'),
    stroke: () => record('stroke'),
    clip: () => {
      currentClipCount += 1;
      record('clip');
    },
    translate: (dx: number, dy: number) => {
      currentTx += dx;
      currentTy += dy;
    },
    scale: noop,
    rotate: noop,
    transform: noop,
    fillText: () => record('fillText'),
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
      finalGco: ctxObj.globalCompositeOperation,
      ops,
    }),
    cleanup: () => {
      if (withPath2DMock) {
        if (origPath2D === undefined) delete (globalThis as Record<string, unknown>).Path2D;
        else (globalThis as Record<string, unknown>).Path2D = origPath2D;
      }
    },
  };
}

test('Bug 1: resolveBrowserExportDimensions & 16:9 / 1:1 / 4:5 / 9:16 shape geometry preserve aspect ratios without right-edge clipping', () => {
  const dim169 = resolveBrowserExportDimensions('16:9', '720p', 30);
  assert.equal(dim169.width, 1280);
  assert.equal(dim169.height, 720);

  const dim11 = resolveBrowserExportDimensions('1:1', '1080p', 30);
  assert.equal(dim11.width, 1080);
  assert.equal(dim11.height, 1080);

  const dim45 = resolveBrowserExportDimensions('4:5', '1080p', 30);
  assert.equal(dim45.width, 1080);
  assert.equal(dim45.height, 1350);

  const dim916 = resolveBrowserExportDimensions('9:16', '1080p', 30);
  assert.equal(dim916.width, 1080);
  assert.equal(dim916.height, 1920);

  // Verify non-portrait rendering preserves top-left rects, rounded_rects, ellipses & circles cleanly inside canvas bounds
  for (const [w, h] of [
    [1280, 720],
    [1080, 1080],
    [1080, 1350],
  ] as const) {
    const { ctx, getStats } = createRecordingCtx(w, h);
    const shot: BlueprintShotSpec = {
      sceneType: 'cartoon_story',
      narration: 'Aspect ratio geometry test.',
      durationSec: 4,
      hideCaption: true,
      hideHud: true,
      backgroundShapes: [
        // Top-left 80..100 right edge span (0..100 normalized space)
        { kind: 'rect', x: 75, y: 10, w: 20, h: 30, fill: '#10B981' },
        { kind: 'rounded_rect', x: 10, y: 15, w: 30, h: 20, borderRadius: 4, fill: '#3B82F6' },
        { kind: 'ellipse', x: 50, y: 50, rx: 12, ry: 8, fill: '#EF4444' },
        { kind: 'circle', x: 85, y: 60, r: 8, fill: '#F59E0B' },
      ],
    };

    drawBlueprint2dScene({
      ctx,
      width: w,
      height: h,
      shot,
      localSec: 0,
      globalSec: 0,
      sceneProgress: 0.5,
      ...scenePalette,
      driverState: baseDriver,
    });

    const stats = getStats();
    assert.equal(stats.saveDepth, 0);
    const fillGreenIdx = stats.ops.findIndex(
      (o) => (o.op === 'fill' || o.op === 'fillRect') && o.fillStyle === '#10B981',
    );
    assert.ok(fillGreenIdx > 0, `Expected green rect fill for ${w}x${h}`);
    const greenOp = stats.ops[fillGreenIdx];
    const rectOp =
      greenOp.op === 'fillRect'
        ? greenOp
        : stats.ops
            .slice(0, fillGreenIdx)
            .reverse()
            .find((o) => o.op === 'rect');
    assert.ok(rectOp?.args, `Expected rect/fillRect geometry before #10B981 fill for ${w}x${h}`);
    const [rawRx, _rawRy, rw, rh] = rectOp!.args!;
    const absRx = rectOp!.tx + rawRx;
    // In 0..100 space: x=75..95 -> pixel span covers ~0.75w..0.95w with zero clipping
    assert.ok(Math.abs(rw) > w * 0.15 && Math.abs(rw) < w * 0.25, `Expected proportional width ~20% for ${w}x${h}, got ${rw}`);
    assert.ok(Math.abs(rh) > h * 0.24 && Math.abs(rh) < h * 0.36, `Expected proportional height ~30% for ${w}x${h}, got ${rh}`);
    assert.ok(absRx + Math.abs(rw) <= w + 2, `Expected right edge inside canvas (${absRx + Math.abs(rw)} <= ${w})`);

    const circleIdx = stats.ops.findIndex((o) => (o.op === 'fill' || o.op === 'stroke') && o.fillStyle === '#F59E0B');
    assert.ok(circleIdx > 0, `Expected amber circle fill for ${w}x${h}`);
    const arcBeforeCircle = stats.ops
      .slice(0, circleIdx)
      .reverse()
      .find((o) => o.op === 'arc');
    assert.ok(arcBeforeCircle?.args, `Expected true circular arc for ${w}x${h}`);
  }
});

test('Bug 2: Explicit shot.durationSec stays locked (no 60s -> 93.7s bloat) unless autoExtendDuration is enabled', () => {
  // 1) Offline cadence vocal synthesizer keeps multi-turn 60s shot locked at 60s
  const sixShots = Array.from({ length: 6 }, (_, i) => ({
    text: `Shot ${i + 1}: Here is a fairly detailed narration script with multiple clauses to verify speech fits cleanly.`,
    durationSec: 10,
    speaker: (i % 2 === 0 ? 'male' : 'female') as 'male' | 'female',
    dialogueTurns: [
      {
        speaker: 'male' as const,
        speakerId: 'char_a',
        text: 'This is a long opening dialogue turn explaining every detail carefully.',
      },
      {
        speaker: 'female' as const,
        speakerId: 'char_b',
        text: 'And here is an equally detailed follow up line that would have stretched the shot without duration locking.',
      },
    ],
  }));

  const locked = synthesizeOfflineCadenceVocalWavBlob({
    shots: sixShots,
    interShotPauseSec: 0,
    autoExtendDuration: false,
  });
  const totalLocked = locked.shotAudioDurationsSec.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(totalLocked - 60) < 0.05, `Expected 60.0s locked audio, got ${totalLocked}s`);

  // 2) compileTimedStoryboard with leadInSec=0, trailOutSec=0, interShotPauseSec=0 preserves exact 60s totalDurationSec
  const doc: NormalizedStoryboardDoc = {
    title: 'Exact 60s Test',
    caption: 'Exact 60s Test',
    visual: 'cosmic_hook',
    language: 'english',
    preset: 'vedic_astrology',
    tone: 'cinematic',
    narration: '',
    elevenlabs_script: '',
    brand: { name: 'Studio', logoUrl: '', cta: '' },
    houses: [],
    slices: [],
    format: { aspectRatio: '16:9', resolution: '720p', fps: 30 },
    scenes: sixShots.map((s, idx) => ({
      scene_type: 'cosmic_hook',
      camera_move: 'zoom_in',
      duration_sec: s.durationSec,
      durationSec: s.durationSec,
      kicker: `Shot ${idx + 1}`,
      caption: s.text,
      title: `Shot ${idx + 1}`,
      narration: s.text,
      elevenlabs_script: s.text,
      houses: [],
      accent_keyword: 'wealth',
      visual: 'cosmic_hook',
      slices: [],
    })),
  };

  const timeline = compileTimedStoryboard(
    doc,
    totalLocked,
    undefined,
    0,
    0,
    locked.shotAudioDurationsSec,
    0,
    null,
    locked.shotTurnTimingsSec,
    true,
  );
  assert.ok(
    Math.abs(timeline.totalDurationSec - 60) < 0.08,
    `Expected compiled timeline ~60.0s, got ${timeline.totalDurationSec}s`,
  );

  // 3) Explicit opt-in autoExtendDuration: true is still allowed to extend long multi-turn dialogue
  const extended = synthesizeOfflineCadenceVocalWavBlob({
    shots: sixShots,
    interShotPauseSec: 0.15,
    autoExtendDuration: true,
  });
  const totalExtended = extended.shotAudioDurationsSec.reduce((a, b) => a + b, 0);
  assert.ok(totalExtended > 60.1, `Expected autoExtendDuration: true to permit extension (>60s), got ${totalExtended}s`);
});

test('Bug 3: kind: "connector" renders actual strokes between fromId and toId shapes across backgroundShapes, layers, and schema validation', () => {
  const { ctx, getStats } = createRecordingCtx(1280, 720);

  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Connector test.',
    durationSec: 4,
    hideCaption: true,
    hideHud: true,
    backgroundShapes: [
      { id: 'node_a', kind: 'circle', x: 20, y: 40, r: 6, fill: '#22D3EE' },
      { id: 'node_b', kind: 'circle', x: 80, y: 60, r: 6, fill: '#F472B6' },
      {
        kind: 'connector',
        fromId: 'node_a',
        toId: 'node_b',
        connectorStyle: 'curved',
        stroke: '#00FF88',
        strokeWidth: 4.5,
      },
    ],
    layers: [
      {
        id: 'layer-conn',
        kind: 'shapes',
        zDepth: 1,
        shapes: [
          { id: 'l_a', kind: 'rect', x: 15, y: 20, w: 8, h: 8, fill: '#112233' },
          { id: 'l_b', kind: 'rect', x: 75, y: 20, w: 8, h: 8, fill: '#334455' },
          {
            kind: 'connector',
            fromId: 'l_a',
            toId: 'l_b',
            connectorStyle: 'straight',
            stroke: '#FF4499',
            strokeWidth: 3,
          },
        ],
      },
    ],
  };

  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot,
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
    driverState: baseDriver,
  });

  drawBlueprintCustomLayers({
    ctx,
    width: 1280,
    height: 720,
    layers: shot.layers,
    zMin: -999,
    zMax: 999,
    camFrame: computeCinematicCameraFrame({
      width: 1280,
      height: 720,
      shot,
      sceneProgress: 0.5,
      pulse: 0,
      globalSec: 1.0,
    }),
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    accent: '#F59E0B',
  });

  const stats = getStats();
  const bgConnStroke = stats.ops.find((o) => o.op === 'stroke' && o.strokeStyle === '#00FF88');
  assert.ok(bgConnStroke, 'Expected backgroundShapes connector stroke with #00FF88');
  assert.ok(bgConnStroke.lineWidth >= 4, `Expected strokeWidth >= 4, got ${bgConnStroke.lineWidth}`);

  const layerConnStroke = stats.ops.find((o) => o.op === 'stroke' && o.strokeStyle === '#FF4499');
  assert.ok(layerConnStroke, 'Expected layers[].shapes connector stroke with #FF4499');

  // Verify schema validator & sanitizeBlueprintCustomShapes preserve connector fields cleanly
  const sanitized = sanitizeBlueprintCustomShapes(shot.backgroundShapes, 'background');
  assert.equal(sanitized?.[2]?.kind, 'connector');
  assert.equal(sanitized?.[2]?.fromId, 'node_a');
  assert.equal(sanitized?.[2]?.toId, 'node_b');

  const report = validateAndAutoFixBlueprint({
    aspectRatio: '16:9',
    shots: [shot],
  });
  assert.equal(report.ok, true);
  assert.equal((report.fixedObject as any).shots[0].backgroundShapes[2].kind, 'connector');
});

test('Bug 4: sanitizeBlueprintCustomShapes & renderer preserve per-shape blendMode without leaking', () => {
  const input: BlueprintCustomShape[] = [
    { kind: 'circle', x: 30, y: 30, r: 10, fill: '#1111AA', blendMode: 'screen' },
    { kind: 'circle', x: 40, y: 40, r: 10, fill: '#2222BB', blendMode: 'multiply' },
    { kind: 'circle', x: 50, y: 50, r: 10, fill: '#3333CC', blendMode: 'overlay' },
    { kind: 'circle', x: 60, y: 60, r: 10, fill: '#4444DD', blendMode: 'lighter' },
    { kind: 'circle', x: 70, y: 70, r: 10, fill: '#5555EE' },
  ];

  const sanitized = sanitizeBlueprintCustomShapes(input, 'background')!;
  assert.equal(sanitized[0].blendMode, 'screen');
  assert.equal(sanitized[1].blendMode, 'multiply');
  assert.equal(sanitized[2].blendMode, 'overlay');
  assert.equal(sanitized[3].blendMode, 'lighter');
  assert.equal(sanitized[4].blendMode, undefined);

  const { ctx, getStats } = createRecordingCtx(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Blend check',
      durationSec: 4,
      hideCaption: true,
      hideHud: true,
      backgroundShapes: sanitized,
    },
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
    driverState: baseDriver,
  });

  const stats = getStats();
  assert.equal(stats.finalGco, 'source-over');
  assert.equal(stats.ops.find((o) => o.op === 'fill' && o.fillStyle === '#1111AA')?.globalCompositeOperation, 'screen');
  assert.equal(stats.ops.find((o) => o.op === 'fill' && o.fillStyle === '#2222BB')?.globalCompositeOperation, 'multiply');
  assert.equal(stats.ops.find((o) => o.op === 'fill' && o.fillStyle === '#3333CC')?.globalCompositeOperation, 'overlay');
  assert.equal(stats.ops.find((o) => o.op === 'fill' && o.fillStyle === '#4444DD')?.globalCompositeOperation, 'lighter');
  assert.equal(
    stats.ops.find((o) => o.op === 'fill' && o.fillStyle === '#5555EE')?.globalCompositeOperation,
    'source-over',
  );
});

test('Bug 5: clipChildren recursion renders all 4 depth levels and clipToPrevious clips to preceding zIndex-sorted shape', () => {
  const nested4: BlueprintCustomShape[] = [
    {
      kind: 'rect',
      x: 50,
      y: 50,
      w: 60,
      h: 60,
      fill: '#D00001',
      clipMask: true,
      clipChildren: [
        {
          kind: 'circle',
          x: 0,
          y: 0,
          r: 25,
          fill: '#D00002',
          clipMask: true,
          clipChildren: [
            {
              kind: 'rounded_rect',
              x: 0,
              y: 0,
              w: 24,
              h: 24,
              borderRadius: 4,
              fill: '#D00003',
              clipMask: true,
              clipChildren: [
                {
                  kind: 'star',
                  x: 0,
                  y: 0,
                  r: 10,
                  fill: '#D00004',
                  clipMask: true,
                  clipChildren: [{ kind: 'circle', x: 0, y: 0, r: 5, fill: '#D00005' }],
                },
              ],
            },
          ],
        },
      ],
    },
    // Higher zIndex shape sorted before lower zIndex sibling with clipToPrevious
    { kind: 'circle', x: 25, y: 25, r: 12, fill: '#E00002', zIndex: 10, clipToPrevious: true },
    { kind: 'rect', x: 25, y: 25, w: 20, h: 20, fill: '#E00001', zIndex: 5 },
  ];

  // Sanitizer must NOT strip depth 4
  const sanitized = sanitizeBlueprintCustomShapes(nested4, 'background')!;
  const depth4Child =
    sanitized[0]?.clipChildren?.[0]?.clipChildren?.[0]?.clipChildren?.[0]?.clipChildren?.[0];
  assert.equal(depth4Child?.fill, '#D00005', 'Expected depth-4 clipChild #D00005 preserved by sanitizer');
  assert.equal(sanitized[1].clipToPrevious, true);

  const { ctx, getStats, cleanup } = createRecordingCtx(1280, 720, true);
  try {
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: {
        sceneType: 'cartoon_story',
        narration: 'Depth 4 clip & zIndex clipToPrevious',
        durationSec: 4,
        hideCaption: true,
        hideHud: true,
        backgroundShapes: sanitized,
      },
      localSec: 1.0,
      globalSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
      driverState: baseDriver,
    });

    const stats = getStats();
    assert.equal(stats.saveDepth, 0);
    const findFill = (color: string) =>
      stats.ops.find((o) => (o.op === 'fill' || o.op === 'fillRect') && o.fillStyle === color);
    const f1 = findFill('#D00001');
    const f2 = findFill('#D00002');
    const f3 = findFill('#D00003');
    const f4 = findFill('#D00004');
    const f5 = findFill('#D00005');
    assert.ok(f1 && f2 && f3 && f4 && f5, 'All 4 nested clipChildren levels must render');
    assert.ok(f5.clipCount >= f1.clipCount + 4, `Expected depth-4 clipCount >= ${f1.clipCount + 4}, got ${f5.clipCount}`);

    // Verify zIndex=10 circle (#E00002) clips to zIndex=5 rect (#E00001) which drew immediately before it after sort
    const e1 = findFill('#E00001');
    const e2 = findFill('#E00002');
    assert.ok(e1 && e2);
    assert.equal(e2.clipCount, e1.clipCount + 1, 'Sorted clipToPrevious shape must clip to preceding zIndex shape');
  } finally {
    cleanup();
  }
});

test('Bug 6: Global zIndex orders negative backgroundShapes (-100) behind characters and high zIndex (200) in front of characters', () => {
  const shapes: BlueprintCustomShape[] = [
    { kind: 'rect', x: 50, y: 50, w: 30, h: 30, fill: '#F00200', zIndex: 200 },
    { kind: 'rect', x: 50, y: 50, w: 30, h: 30, fill: '#F00001', zIndex: -100 },
  ];

  const sanitized = sanitizeBlueprintCustomShapes(shapes, 'background')!;
  assert.equal(sanitized[0].zIndex, 200);
  assert.equal(sanitized[1].zIndex, -100);

  const { ctx, getStats } = createRecordingCtx(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Global zIndex pass test',
      durationSec: 4,
      hideCaption: true,
      hideHud: true,
      backgroundShapes: sanitized,
      characters: [
        {
          id: 'hero',
          name: 'Hero',
          role: 'educator',
          style: 'custom',
          x: 0.5,
          y: 0.78,
          customShapes: [{ kind: 'circle', x: 0, y: 0, r: 16, fill: '#C0FFEE' }],
        },
      ],
    },
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
    driverState: baseDriver,
  });

  const ops = getStats().ops;
  const backIdx = ops.findIndex((o) => (o.op === 'fill' || o.op === 'fillRect') && o.fillStyle === '#F00001');
  const charIdx = ops.findIndex((o) => (o.op === 'fill' || o.op === 'fillRect') && o.fillStyle === '#C0FFEE');
  const fgIdx = ops.findIndex((o) => (o.op === 'fill' || o.op === 'fillRect') && o.fillStyle === '#F00200');

  assert.ok(backIdx >= 0 && charIdx >= 0 && fgIdx >= 0, 'Expected back, char, and fg draws');
  assert.ok(backIdx < charIdx, `Expected negative zIndex (-100) before character (${backIdx} < ${charIdx})`);
  assert.ok(fgIdx > charIdx, `Expected high zIndex (200) after character (${fgIdx} > ${charIdx})`);
});

test('Bug 7: 1200 customShapes per entity render cleanly with full authored color and opacity (no ~100-shape grey/alpha cutoff)', () => {
  const shapes1200: BlueprintCustomShape[] = Array.from({ length: 1200 }, (_, i) => {
    const col = i % 40;
    const row = Math.floor(i / 40);
    return {
      kind: 'rect',
      x: -38 + col * 1.9,
      y: -38 + row * 2.5,
      w: 1.5,
      h: 1.8,
      fill: '#FF3366',
      opacity: 1,
    };
  });

  const { ctx, getStats } = createRecordingCtx(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: '1200 shapes stress test',
      durationSec: 4,
      hideCaption: true,
      hideHud: true,
      characters: [
        {
          id: 'detail-bot',
          name: 'Bot',
          role: 'educator',
          style: 'custom',
          x: 0.5,
          y: 0.78,
          customShapes: shapes1200,
        },
      ],
    },
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
    driverState: baseDriver,
  });

  const pinkFills = getStats().ops.filter(
    (o) => (o.op === 'fill' || o.op === 'fillRect') && o.fillStyle === '#FF3366',
  );
  assert.equal(pinkFills.length, 1200, `Expected all 1200 shapes rendered with #FF3366, got ${pinkFills.length}`);
  assert.ok(pinkFills.every((o) => o.globalAlpha >= 0.99), 'Expected full opacity preserved on all 1200 shapes');
});

test('Bug 8: Particle emitters (16 x 200) cap alpha/additive blowout & caption coverage; lightning & blur_dissolve avoid halo artifact', () => {
  // Part A: 16 emitters x 200 particles
  const emitters = Array.from({ length: 16 }, (_, idx) => ({
    id: `em-${idx}`,
    x: 50,
    y: 50,
    count: 200,
    shape: 'circle' as const,
    color: '#FDE047',
    opacity: 0.95,
    blendMode: 'lighter' as const,
    layer: 'foreground' as const,
    area: { xMin: 0.05, xMax: 0.95, yMin: 0.05, yMax: 0.95 },
  }));

  const { ctx: pCtx, getStats: getPStats } = createRecordingCtx(1280, 720);
  drawBlueprintParticleEmitters(pCtx, {
    width: 1280,
    height: 720,
    emitters,
    targetLayer: 'foreground',
    globalSec: 1.25,
    accent: '#F59E0B',
  });

  const pOps = getPStats().ops.filter((o) => o.op === 'fill');
  assert.ok(pOps.length > 0, 'Expected particle fill ops');
  assert.ok(
    pOps.every((o) => o.globalCompositeOperation === 'source-over'),
    'Dense emitters (>260 total particles) must downgrade lighter blend to prevent whiteout',
  );
  assert.ok(
    pOps.every((o) => o.globalAlpha <= 0.25),
    `Expected max per-particle alpha <= 0.25 under extreme density, got ${Math.max(...pOps.map((o) => o.globalAlpha))}`,
  );

  // Part B: ambientEffect: "lightning" does not inject #38BDF8 screen rim oval onto characters
  const { ctx: lCtx, getStats: getLStats } = createRecordingCtx(1280, 720);
  drawBlueprint2dScene({
    ctx: lCtx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Lightning check',
      durationSec: 4,
      hideCaption: true,
      hideHud: true,
      ambientEffect: 'lightning',
      characters: [
        {
          id: 'hero',
          name: 'Hero',
          role: 'educator',
          x: 0.5,
          y: 0.78,
        },
      ],
    },
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
    driverState: baseDriver,
  });

  const screenRimEllipses = getLStats().ops.filter(
    (o) => o.op === 'fill' && o.globalCompositeOperation === 'screen' && o.fillStyle === '#38BDF8',
  );
  assert.equal(screenRimEllipses.length, 0, 'Expected zero #38BDF8 screen oval halos during lightning');

  // Part C: blur_dissolve cross-dissolve draws incoming/outgoing frames unscaled (no 1.014x double-edge ghosting)
  const scaleCalls: Array<{ sx: number; sy: number }> = [];
  const { ctx: dCtx } = createRecordingCtx(1280, 720);
  const origScale = dCtx.scale.bind(dCtx);
  dCtx.scale = (sx: number, sy: number) => {
    scaleCalls.push({ sx, sy });
    return origScale(sx, sy);
  };
  const fakeCanvas = (w: number, h: number) =>
    ({
      width: w,
      height: h,
      getContext: () => createRecordingCtx(w, h).ctx,
    }) as unknown as HTMLCanvasElement;

  compositeDualFrameCrossDissolve({
    ctx: dCtx,
    width: 1280,
    height: 720,
    progress: 0.5,
    transition: 'blur_dissolve',
    drawPrev: () => undefined,
    drawNext: () => ({}),
    scratchCanvas: fakeCanvas(1280, 720),
    blurCanvas: fakeCanvas(640, 360),
  });
  assert.equal(scaleCalls.length, 0, 'Expected unscaled 1.0 frames during blur_dissolve to prevent double-edge halos');
});
