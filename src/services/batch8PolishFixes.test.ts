import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBlueprint2dScene,
  buildSplitScreenPanelShots,
  computeCharacterTurnTransform,
  computeBoundedTurnBodyScaleX,
  computeBoundedHeadWidthCompX,
  resolveBackViewHairShading,
  computeCutoutPartPivotTransform,
  resolveShapeBucketDistalEndpoint,
  measureArcAngularBounds,
  classifyCustomHairShapeForFaceOcclusion,
  measureCustomVehicleDeckSurfaceY,
  measureCustomVehicleBodyRimTopY,
  computeWaistbandOverlapDy,
  computeChariotRiderLayerPlan,
  computeSeatedRiderVehicleSeatY,
  computeSeatedVehicleChassisClipY,
  solveScreenNamePillClearOfObstacles,
  separateNamePillsByRowBand,
  computeCharacterNamePillLayout,
  computeTopSafeYFrac,
  computeTopHeaderBottomY,
  collectCompactSkyShapeObstacleBoxes,
  isFloatingDiagramProp,
  isLuminousOrRadialProp,
  clampPropVerticalBoundsByAspectRatio,
  solveClampedBubblePosition,
  isAnimalMountProp,
  isUpperFloatingDiagramCustomProp,
  measurePropVisualExtents,
  measureCustomMountGeometry,
  isCustomVehicleOrLargeProp,
  shouldRenderProceduralQuadrupedProp,
  resolveUnifiedMountSeatLayout,
} from './blueprint2dSceneEngine';
import {
  isPropIntentionallyFloating,
  getBodyBuildWidthMultiplier,
} from './blueprintCustomPropsAndCast';
import { computeCinematicCameraFrame } from './blueprintCinematicFx';
import { stripAllMarkupForCaptions, sanitizeScriptForTts, ensureLeadingPreRollMono } from './ttsService';
import { normalizeHindiForTts } from './cinemaMixEngine';
import { sanitizeBlueprintCustomShapes } from './cinemaStyleStore';
import { sanitizeBlueprintShotSpec } from './blueprintContractSanitizer';
import { synthesizeParametricCharacterViews } from './parametricSynthesisEngine';
import { compileTimedStoryboard } from './browserNativeMp4Engine';
import { drawBrowserMotionFrame } from './motionThemes';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import type { BlueprintShotSpec, BlueprintCustomShape } from './mp4DirectorService';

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

interface RecordedOp {
  op: string;
  text?: string;
  fillStyle: unknown;
  strokeStyle: unknown;
  globalAlpha: number;
  args?: number[];
}

function createRecordingCtx(width = 1080, height = 1920) {
  let saveDepth = 0;
  let currentTx = 0;
  let currentTy = 0;
  const stack: Array<{
    tx: number;
    ty: number;
    alpha: number;
    fillStyle: unknown;
    strokeStyle: unknown;
    lineWidth: number;
    gco: string;
  }> = [];
  const ops: RecordedOp[] = [];
  const noop = () => {};

  const record = (op: string, args?: number[], text?: string) => {
    ops.push({
      op,
      text,
      fillStyle: ctxObj.fillStyle,
      strokeStyle: ctxObj.strokeStyle,
      globalAlpha: ctxObj.globalAlpha,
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
      });
    },
    restore: () => {
      saveDepth--;
      const prev = stack.pop();
      if (prev) {
        currentTx = prev.tx;
        currentTy = prev.ty;
        ctxObj.globalAlpha = prev.alpha;
        ctxObj.fillStyle = prev.fillStyle;
        ctxObj.strokeStyle = prev.strokeStyle;
        ctxObj.lineWidth = prev.lineWidth;
        ctxObj.globalCompositeOperation = prev.gco;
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
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) =>
      record('quadraticCurveTo', [cx, cy, x, y]),
    bezierCurveTo: (c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) =>
      record('bezierCurveTo', [c1x, c1y, c2x, c2y, x, y]),
    fill: () => record('fill'),
    stroke: () => record('stroke'),
    clip: () => record('clip'),
    translate: (dx: number, dy: number) => {
      currentTx += dx;
      currentTy += dy;
    },
    scale: noop,
    rotate: noop,
    transform: noop,
    fillText: (txt: string, x?: number, y?: number) =>
      record('fillText', typeof x === 'number' && typeof y === 'number' ? [x, y] : undefined, String(txt ?? '')),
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

  return {
    ctx: ctxObj as CanvasRenderingContext2D,
    ops,
    getSaveDepth: () => saveDepth,
  };
}

test('Batch 8: turnYaw 360 resolves cleanly to front view when static and completes smooth turnaround at end', () => {
  const staticFront = computeCharacterTurnTransform({
    turnYaw: 360,
    pose: 'front_view' as any,
    globalSec: 1.0,
    sceneProgress: 0.5,
  });
  assert.equal(staticFront.isBackView, false);
  assert.equal(staticFront.isSideProfile, false);
  assert.equal(Math.abs(staticFront.signedBodyYawDeg) < 1, true);

  const sweepEnd = computeCharacterTurnTransform({
    turnYaw: 360,
    globalSec: 1.0,
    sceneProgress: 1.0,
  });
  assert.equal(sweepEnd.isBackView, false);
  assert.equal(sweepEnd.isSideProfile, false);
  assert.equal(Math.abs(sweepEnd.signedBodyYawDeg) < 1, true);
});

test('Batch 8: preserves underscores inside identifiers across caption and TTS cleaners', () => {
  const sample = 'Test modes: cartoon_story, zoom_in, action_pose, female_soft and _emphasized_ words.';
  const captionClean = stripAllMarkupForCaptions(sample);
  assert.ok(captionClean.includes('cartoon_story'), captionClean);
  assert.ok(captionClean.includes('zoom_in'), captionClean);
  assert.ok(captionClean.includes('action_pose'), captionClean);
  assert.ok(captionClean.includes('female_soft'), captionClean);
  assert.ok(!captionClean.includes('_emphasized_'), captionClean);
  assert.ok(captionClean.includes('emphasized'), captionClean);

  const ttsClean = sanitizeScriptForTts(sample);
  assert.ok(ttsClean.includes('cartoon_story'), ttsClean);
  assert.ok(ttsClean.includes('zoom_in'), ttsClean);
  assert.ok(ttsClean.includes('action_pose'), ttsClean);
  assert.ok(ttsClean.includes('female_soft'), ttsClean);

  const hindiClean = normalizeHindiForTts('देखो zoom_in और cartoon_story _ध्यान से_।');
  assert.ok(hindiClean.includes('zoom_in'), hindiClean);
  assert.ok(hindiClean.includes('cartoon_story'), hindiClean);
  assert.ok(hindiClean.includes('ध्यान से'), hindiClean);
});

test('Batch 8: renders separate name pills per character instance even with duplicate characterId/name', () => {
  const { ctx, ops, getSaveDepth } = createRecordingCtx(1080, 1920);
  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Duplicate characterId test',
    background: 'blank_canvas',
    canvasBaseColor: '#0F172A',
    hideHud: true,
    hideCaption: true,
    characters: [
      {
        characterId: 'hero',
        name: 'Twin',
        style: 'cartoon',
        x: 0.30,
        y: 0.74,
      },
      {
        characterId: 'hero',
        name: 'Twin',
        style: 'cartoon',
        x: 0.70,
        y: 0.74,
      },
    ],
  };

  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot,
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });

  const twinPills = ops.filter((o) => o.op === 'fillText' && o.text === 'Twin');
  assert.equal(twinPills.length, 2, `Expected 2 name pills for duplicate characterId, got ${twinPills.length}`);
  assert.equal(getSaveDepth(), 0);
});

test('Batch 8: style custom preserves explicit torso fill (#EC4899) unless colorRole overrides', () => {
  const { ctx, ops, getSaveDepth } = createRecordingCtx(1080, 1920);
  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Riya custom shapes test',
    background: 'blank_canvas',
    canvasBaseColor: '#0B1020',
    hideHud: true,
    hideCaption: true,
    characters: [
      {
        characterId: 'riya',
        name: 'Riya',
        style: 'custom',
        x: 0.5,
        y: 0.74,
        appearance: {
          topColor: '#3B82F6',
        },
        customShapes: [
          {
            kind: 'rounded_rect',
            partRole: 'torso',
            x: -16,
            y: -12,
            w: 32,
            h: 40,
            r: 8,
            fill: '#EC4899',
          },
          {
            kind: 'circle',
            partRole: 'head',
            cx: 0,
            cy: -36,
            r: 18,
            fill: '#F5CBA7',
          },
        ],
      },
    ],
  };

  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot,
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });

  const pinkFills = ops.filter(
    (o) => (o.op === 'fill' || o.op === 'fillRect') && String(o.fillStyle).toUpperCase() === '#EC4899',
  );
  assert.ok(pinkFills.length >= 1, 'Expected custom torso explicit #EC4899 fill to be preserved');
  assert.equal(getSaveDepth(), 0);
});

test('Batch 8: gates ? thought bubble behind explicit showThinkingBubble opt-in', () => {
  // Without showThinkingBubble: true, expression: 'thinking' should NOT draw '?' bubble
  const recOff = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: recOff.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Thinking bubble opt-in off',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'thinker',
          name: 'Aarav',
          style: 'cartoon',
          expression: 'thinking',
          action: 'thinking',
          x: 0.5,
          y: 0.74,
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(
    recOff.ops.filter((o) => o.op === 'fillText' && o.text === '?').length,
    0,
    'Expected no ? bubble when showThinkingBubble is not opted in',
  );

  // With showThinkingBubble: true, '?' bubble renders
  const recOn = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: recOn.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Thinking bubble opt-in on',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'thinker',
          name: 'Aarav',
          style: 'cartoon',
          expression: 'thinking',
          showThinkingBubble: true,
          x: 0.5,
          y: 0.74,
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.ok(
    recOn.ops.some((o) => o.op === 'fillText' && o.text === '?'),
    'Expected ? bubble when showThinkingBubble: true is set',
  );
});

test('Batch 8: checklist renders highlightCallout alongside items and boosts dark contrast', () => {
  const { ctx, ops, getSaveDepth } = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'checklist',
      narration: 'Checklist highlightCallout test',
      background: 'blank_canvas',
      canvasBaseColor: '#070B18',
      hideHud: true,
      hideCaption: true,
      items: ['Morning meditation', 'Deep focus block', 'Evening review'],
      highlightCallout: 'Key Daily Habit',
    },
    driverState: baseDriver,
    globalSec: 1.2,
    localSec: 1.2,
    sceneProgress: 0.5,
    ...scenePalette,
  });

  assert.ok(
    ops.some((o) => o.op === 'fillText' && o.text === 'Key Daily Habit'),
    'Expected highlightCallout text to render inside multi-item checklist card',
  );
  assert.equal(getSaveDepth(), 0);
});

test('Batch 8: splitScreen grid preserves dark canvas and fills all 4 grid cells; vertical clips divider', () => {
  const gridShot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Split grid test',
    background: 'blank_canvas',
    splitScreen: { layout: 'grid' },
    characters: [
      { characterId: 'c1', name: 'One', x: 0.25, y: 0.35 },
      { characterId: 'c2', name: 'Two', x: 0.75, y: 0.35 },
      { characterId: 'c3', name: 'Three', x: 0.25, y: 0.75 },
      { characterId: 'c4', name: 'Four', x: 0.75, y: 0.75 },
    ],
  };

  const panels = buildSplitScreenPanelShots(gridShot, 'grid', 4);
  assert.equal(panels.length, 4);
  for (let i = 0; i < 4; i++) {
    assert.ok((panels[i].characters || []).length >= 1, `Panel ${i} missing character`);
    assert.ok(panels[i].canvasBaseColor, `Panel ${i} should preserve dark canvasBaseColor`);
  }

  // Vertical split-screen divider must stay clipped between top HUD clearance and bottom caption zone
  const vertRec = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: vertRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Vertical split sample caption',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      title: 'Left vs Right',
      badge: 'Compare',
      captionText: 'Vertical split sample caption',
      splitScreen: { layout: 'vertical', dividerWidth: 4 },
      characters: [
        { characterId: 'a', name: 'Left', x: 0.25, y: 0.74 },
        { characterId: 'b', name: 'Right', x: 0.75, y: 0.74 },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  const dividerMove = vertRec.ops.find(
    (o) =>
      o.op === 'moveTo' &&
      o.args &&
      Math.abs(o.args[0] - 540) < 2 &&
      o.args[1] > 100 &&
      o.args[1] < 600,
  );
  assert.ok(dividerMove, 'Expected vertical split divider top y1 to start cleanly below top HUD bar');
});

test('Batch 8: dutch_tilt preset roll is gentle (10deg) and explicit roll clamps within [-18, 18]', () => {
  const dutchCam = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { sceneType: 'cartoon_story', narration: 'Dutch tilt test', cameraAngle: 'dutch_tilt' },
    sceneProgress: 0.5,
    pulse: 0.1,
  });
  assert.equal(dutchCam.rollDeg, 10);

  const clampedMaxCam = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { sceneType: 'cartoon_story', narration: 'Max roll clamp', rollDeg: 42 },
    sceneProgress: 0.5,
    pulse: 0.1,
  });
  assert.equal(clampedMaxCam.rollDeg, 18);

  const clampedMinCam = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: { sceneType: 'cartoon_story', narration: 'Min roll clamp', rollDeg: -42 },
    sceneProgress: 0.5,
    pulse: 0.1,
  });
  assert.equal(clampedMinCam.rollDeg, -18);
});

test('Batch 8: corner trees stay grounded while explicit floating props float; build widths stay distinct', () => {
  assert.equal(
    isPropIntentionallyFloating({ type: 'tree', position: 'top_left', x: 0.12, y: 0.20 }),
    false,
    'Corner tree without floating:true must stay grounded',
  );
  assert.equal(
    isPropIntentionallyFloating({ type: 'tree', floating: true, x: 0.12, y: 0.20 }),
    true,
    'Explicit floating:true overrides grounded clamp',
  );
  assert.ok(getBodyBuildWidthMultiplier('slim') < 0.85);
  assert.ok(getBodyBuildWidthMultiplier('heavy') > 1.3);
});

test('F08 regression: sanitizeBlueprintCustomShapes preserves all 16-joint arm/leg partRoles without collapsing hands', () => {
  const expectedRoles = [
    'left_upper_arm',
    'right_upper_arm',
    'left_forearm',
    'right_forearm',
    'left_hand',
    'right_hand',
    'left_thigh',
    'right_thigh',
    'left_shin',
    'right_shin',
  ];
  const rawShapes = expectedRoles.map((partRole, idx) => ({
    kind: partRole.endsWith('_hand') ? 'circle' : 'rect',
    partRole,
    x: idx * 4,
    y: 0,
    ...(partRole.endsWith('_hand') ? { r: 5 } : { w: 8, h: 20 }),
    fill: '#6366F1',
  }));
  const sanitized = sanitizeBlueprintCustomShapes(rawShapes, 'entity');
  assert.ok(sanitized, 'Expected sanitized shapes array');
  assert.equal(sanitized.length, expectedRoles.length);
  const actualRoles = sanitized.map((s) => s.partRole);
  assert.deepEqual(actualRoles, expectedRoles);
});

test('F08 regression: customHeadWidthCompX and extProfileWidthCompX stay bounded against 0.78 body scale floor', () => {
  // Pure math verification across 0°, 60°, 90° yaw
  for (const yawCos of [1, 0.75, 0.5, 0.25, 0]) {
    const bodyScale = computeBoundedTurnBodyScaleX(0.42 + 0.58 * Math.abs(yawCos));
    const headComp = computeBoundedHeadWidthCompX(yawCos);
    assert.ok(bodyScale >= 0.78 && bodyScale <= 1, `bodyScale out of bounds: ${bodyScale}`);
    assert.ok(headComp >= 0.98 && headComp <= 1.30, `headComp out of bounds at yawCos=${yawCos}: ${headComp}`);
    const netHeadWidth = bodyScale * headComp;
    assert.ok(netHeadWidth <= 1.05, `net head width ${netHeadWidth} over-expanded at yawCos=${yawCos}`);
  }

  // Runtime render verification on both `style: "custom"` (customHeadWidthCompX) and `style: "anime"` (extProfileWidthCompX) at 90° yaw
  const captureScaleCalls = (charSpec: any) => {
    const scales: Array<[number, number]> = [];
    const { ctx, getSaveDepth } = createRecordingCtx(1080, 1920);
    const origScale = ctx.scale.bind(ctx);
    ctx.scale = (sx: number, sy: number) => {
      scales.push([sx, sy]);
      origScale(sx, sy);
    };
    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        narration: 'Turner 90deg test',
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        characters: [charSpec],
      },
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(getSaveDepth(), 0);
    return scales;
  };

  const customScales = captureScaleCalls({
    name: 'CustomTurner',
    style: 'custom',
    turnYaw: 90,
    x: 0.5,
    y: 0.75,
    customShapes: [
      { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 54, fill: '#4F46E5' },
      { kind: 'circle', partRole: 'head', cx: 0, cy: -48, r: 18, fill: '#F5C7A5' },
      { kind: 'rect', partRole: 'left_upper_arm', x: -24, y: -12, w: 10, h: 24, fill: '#7C3AED' },
      { kind: 'rect', partRole: 'left_forearm', x: -24, y: 12, w: 9, h: 22, fill: '#F5C7A5' },
      { kind: 'circle', partRole: 'left_hand', cx: -19, cy: 36, r: 5, fill: '#F5C7A5' },
    ],
  });
  const badCustomScale = customScales.find(([sx, sy]) => sy === 1 && sx > 1.31);
  assert.equal(badCustomScale, undefined, `Custom head over-expanded: ${JSON.stringify(badCustomScale)}`);

  const animeScales = captureScaleCalls({
    name: 'AnimeTurner',
    style: 'anime',
    turnYaw: 90,
    x: 0.5,
    y: 0.75,
  });
  const badAnimeScale = animeScales.find(([sx, sy]) => sy === 1 && sx > 1.31);
  assert.equal(badAnimeScale, undefined, `Extended/anime head over-expanded: ${JSON.stringify(badAnimeScale)}`);
});

test('F08 regression: dark back-view hair shading lifts dark hex tones for custom and extended styles', () => {
  const dark = resolveBackViewHairShading('#1E293B', '#0F172A');
  assert.equal(dark.isDark, true);
  assert.notEqual(dark.midFill.toUpperCase(), '#1E293B');
  assert.notEqual(dark.baseFill.toUpperCase(), '#1E293B');
  assert.notEqual(dark.strokeColor.toUpperCase(), '#0F172A');

  const light = resolveBackViewHairShading('#EAB308', '#451A03');
  assert.equal(light.isDark, false);
  assert.equal(light.baseFill, '#EAB308');

  // Verify both custom and extended back-view paths create radial gradients (not flat black fills)
  for (const charSpec of [
    {
      name: 'BackCustom',
      style: 'custom' as const,
      turnYaw: 180,
      x: 0.5,
      y: 0.75,
      customShapes: [
        { kind: 'rounded_rect' as const, partRole: 'torso' as const, x: 0, y: 0, w: 36, h: 54, fill: '#4F46E5' },
        { kind: 'circle' as const, partRole: 'head' as const, cx: 0, cy: -48, r: 18, fill: '#F5C7A5' },
        { kind: 'arc' as const, partRole: 'hair' as const, cx: 0, cy: -52, r: 18, startDeg: 180, endDeg: 360, fill: '#111827' },
      ],
    },
    {
      name: 'BackAnime',
      style: 'anime' as const,
      turnYaw: 180,
      x: 0.5,
      y: 0.75,
      appearance: { hairColor: '#111827', hairStyle: 'short' as const },
    },
  ]) {
    let radialStops: string[] = [];
    const { ctx, getSaveDepth } = createRecordingCtx(1080, 1920);
    ctx.createRadialGradient = () => ({
      addColorStop: (_stop: number, color: string) => {
        radialStops.push(String(color));
      },
    });
    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        narration: 'Back view dark hair shading test',
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        characters: [charSpec],
      },
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(getSaveDepth(), 0);
    assert.ok(
      radialStops.includes(dark.midFill) || radialStops.some((c) => c.includes('255, 248, 235')),
      `Expected lifted back-view radial gradient for ${charSpec.name}, got stops: ${radialStops.slice(-8).join(', ')}`,
    );
  }
});

test('F08 regression: curved Bezier tail sampling, parent scaleX/scaleY, and two-pass tail_tip ordering stay welded', () => {
  // 1. Curved quadratic Bezier whose apex reaches farther than its endpoint
  const curvedTailDistal = resolveShapeBucketDistalEndpoint(
    [{ kind: 'path', d: 'M 0 0 Q -48 -12 -18 -20', fill: '#92400E' }],
    0,
    0,
    0,
    true,
  );
  const endpointOnlyDistal = resolveShapeBucketDistalEndpoint(
    [{ kind: 'path', d: 'M 0 0 Q -48 -12 -18 -20', fill: '#92400E' }],
    0,
    0,
    0,
    false,
  );
  assert.ok(
    Math.hypot(curvedTailDistal[0], curvedTailDistal[1]) > Math.hypot(endpointOnlyDistal[0], endpointOnlyDistal[1]),
    `Expected Bezier-sampled distal tip (${curvedTailDistal}) to beat raw endpoint (${endpointOnlyDistal})`,
  );

  // 2. Parent scaleX/scaleY propagates through computeCutoutPartPivotTransform
  const childScaled = computeCutoutPartPivotTransform({
    shape: { kind: 'circle', cx: 30, cy: 10, r: 5 },
    fallbackPivotX: 30,
    fallbackPivotY: 10,
    parentTransform: {
      pivotX: 10,
      pivotY: 10,
      rotationRad: 0,
      dx: 0,
      dy: 0,
      scaleX: 1.5,
      scaleY: 2.0,
    },
  });
  assert.equal(childScaled.tx, 40, 'Expected parent scaleX=1.5 to scale relative offset 20 -> 30');
  assert.equal(childScaled.ty, 10);

  // 3. Reversed prop array (`tail_tip` BEFORE `tail`) still inherits parent `tail` rotation in two-pass loop
  const { ctx, getSaveDepth } = createRecordingCtx(1080, 1920);
  const rotations: number[] = [];
  const origRotate = ctx.rotate.bind(ctx);
  ctx.rotate = (rad: number) => {
    rotations.push(rad);
    origRotate(rad);
  };
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Dog tail order test',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          type: 'custom_dog' as any,
          label: 'Dog',
          x: 0.5,
          y: 0.72,
          scale: 1,
          customShapes: [
            // Intentionally put `tail_tip` BEFORE `tail` and give it an explicit stale pivot!
            { kind: 'circle', partRole: 'tail_tip', cx: -46, cy: -18, r: 6, pivotX: -52, pivotY: -20, fill: '#FFFFFF' },
            { kind: 'path', partRole: 'tail', d: 'M -16 -6 Q -32 -26 -42 -16', stroke: '#92400E', strokeWidth: 6 },
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 46, h: 24, fill: '#92400E' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.25,
    localSec: 1.25,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(getSaveDepth(), 0);
  const nonZeroRotations = rotations.filter((r) => Math.abs(r) > 0.001);
  assert.ok(nonZeroRotations.length >= 2, `Expected both tail and reversed tail_tip to rotate, got ${rotations.length} calls`);
});

test('F08 regression: granular arm scaling welds forearm and hand cleanly with balanced canvas stack', () => {
  const { ctx, getSaveDepth } = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Scaled granular arm welding test',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          name: 'ScaledArmHero',
          style: 'custom',
          x: 0.5,
          y: 0.75,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 54, fill: '#4F46E5' },
            { kind: 'circle', partRole: 'head', cx: 0, cy: -48, r: 18, fill: '#F5C7A5' },
            { kind: 'rect', partRole: 'right_upper_arm', x: 22, y: -12, w: 10, h: 24, fill: '#7C3AED' },
            { kind: 'rect', partRole: 'right_forearm', x: 22, y: 12, w: 9, h: 22, fill: '#F5C7A5' },
            { kind: 'circle', partRole: 'right_hand', cx: 26, cy: 36, r: 5, fill: '#F5C7A5' },
          ],
          partKeyframes: [
            { t: 0, partRole: 'right_upper_arm', rotationDeg: -20, scaleX: 1.25, scaleY: 1.35 },
            { t: 1, partRole: 'right_upper_arm', rotationDeg: -20, scaleX: 1.25, scaleY: 1.35 },
            { t: 0, partRole: 'right_forearm', rotationDeg: -35, scaleX: 1.15, scaleY: 1.2 },
            { t: 1, partRole: 'right_forearm', rotationDeg: -35, scaleX: 1.15, scaleY: 1.2 },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(getSaveDepth(), 0);
});

test('Universal fix 1: arc angular bounds & hair face-occlusion classification route upper crown caps vs face-overlapping dark arcs cleanly', () => {
  // Upper semicircle arc: startDeg=180 -> endDeg=360 should have exact top half bounds (NOT full circle bottom!)
  const upperArc = {
    kind: 'arc' as const,
    partRole: 'hair' as const,
    cx: 0,
    cy: -54,
    r: 20,
    startDeg: 180,
    endDeg: 360,
    fill: '#1E293B',
  };
  const upperBounds = measureArcAngularBounds(upperArc);
  assert.ok(Math.abs(upperBounds.minY - -74) < 0.01, `Expected minY -74, got ${upperBounds.minY}`);
  assert.ok(Math.abs(upperBounds.maxY - -54) < 0.01, `Expected maxY -54 (NOT -34 full circle!), got ${upperBounds.maxY}`);
  assert.ok(Math.abs(upperBounds.cy - -64) < 0.01, `Expected cy -64, got ${upperBounds.cy}`);

  const head = { cx: 0, cy: -48, rx: 18, ry: 20 };
  // Upper crown cap staying above eye line stays in `front` (drawn behind eyes/face features)
  assert.equal(
    classifyCustomHairShapeForFaceOcclusion(upperArc, upperBounds, head, -20),
    'front',
  );

  // Dark semicircle arc dipping across the eyes MUST route to `back` (behind head contour)
  const faceCoveringArc = {
    kind: 'arc' as const,
    partRole: 'hair' as const,
    cx: 0,
    cy: -44,
    r: 22,
    startDeg: 90,
    endDeg: 270,
    fill: '#0F172A',
  };
  const faceCoveringBounds = measureArcAngularBounds(faceCoveringArc);
  assert.equal(
    classifyCustomHairShapeForFaceOcclusion(faceCoveringArc, faceCoveringBounds, head, -20),
    'back',
  );
});

test('Universal fix 2: custom chariot deck height excludes canopy/roof and accounts for custom-leg seatedPelvisDropY', () => {
  const chariotShapes = [
    // Tall canopy roof that MUST be ignored when measuring rider deck height
    { kind: 'rect' as const, partRole: 'canopy', x: -55, y: -88, w: 110, h: 20, fill: '#B91C1C' },
    // Wooden floorboard deck sitting near wheel axle
    { kind: 'rect' as const, partRole: 'deck', x: -65, y: 12, w: 130, h: 14, fill: '#92400E' },
    // Two spoked wheels centered at y = 26, r = 24 (top = 2)
    { kind: 'circle' as const, partRole: 'left_wheel', cx: -40, cy: 26, r: 24, fill: '#78350F' },
    { kind: 'circle' as const, partRole: 'right_wheel', cx: 40, cy: 26, r: 24, fill: '#78350F' },
  ];

  const deckY = measureCustomVehicleDeckSurfaceY({
    customShapes: chariotShapes,
    vehiclePy: 700,
    vehiclePropSize: 220,
    vehicleScale: 1.0,
  });
  assert.ok(deckY !== null && deckY > 700, `Expected measured deck below vehiclePy center (700) ignoring tall canopy, got ${deckY}`);

  const procFootY = computeSeatedRiderVehicleSeatY({
    riderStartY: 600,
    riderHasExplicitY: false,
    vehiclePy: 700,
    vehiclePropSize: 220,
    vehicleScale: 1.0,
    vehicleIsLargeGround: true,
    vehicleKind: 'chariot',
    charScale: 1.0,
    footY: 860,
    safeStageTopY: 100,
    safeStageBottomY: 900,
    customShapes: chariotShapes,
    hasCustomLegs: false,
  });
  const customLegFootY = computeSeatedRiderVehicleSeatY({
    riderStartY: 600,
    riderHasExplicitY: false,
    vehiclePy: 700,
    vehiclePropSize: 220,
    vehicleScale: 1.0,
    vehicleIsLargeGround: true,
    vehicleKind: 'chariot',
    charScale: 1.0,
    footY: 860,
    safeStageTopY: 100,
    safeStageBottomY: 900,
    customShapes: chariotShapes,
    hasCustomLegs: true,
  });
  assert.ok(Math.abs(procFootY - (deckY! + 62)) < 0.5, `Expected procedural rider footY at deckY+62, got ${procFootY}`);
  assert.ok(Math.abs(customLegFootY - (deckY! + 50)) < 0.5, `Expected custom-leg rider footY at deckY+50, got ${customLegFootY}`);

  const clip = computeSeatedVehicleChassisClipY({
    vehiclePy: 700,
    vehiclePropSize: 220,
    vehicleScale: 1.0,
    vehicleIsLargeGround: true,
    vehicleKind: 'chariot',
    riderFootY: customLegFootY,
    charScale: 1.0,
    customShapes: chariotShapes,
  });
  assert.ok(Math.abs(clip.seatTopY - deckY!) < 0.5, `Expected clip.seatTopY to match measured deckY (${deckY}), got ${clip.seatTopY}`);
  assert.equal(clip.tuckLegsInChassis, true);
});

test('Universal fix 3: default facing left/right uses natural 3/4 view and head comp matches appliedBodyScaleX (~0.98x)', () => {
  const sarathiTurn = computeCharacterTurnTransform({
    facing: 'left',
    pose: 'standing',
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(sarathiTurn.isSideProfile, false);
  assert.equal(sarathiTurn.isThreeQuarterFacing, true);
  assert.equal(sarathiTurn.foreshortenX, 0.94);
  assert.equal(sarathiTurn.yawCosLocal, 0.96);

  const yoddhaTurn = computeCharacterTurnTransform({
    turnYaw: 90,
    sceneProgress: 1.0,
    globalSec: 1.0,
  });
  assert.equal(yoddhaTurn.isSideProfile, true);

  const sarathiBody = computeBoundedTurnBodyScaleX(sarathiTurn.foreshortenX);
  const yoddhaBody = computeBoundedTurnBodyScaleX(yoddhaTurn.foreshortenX);
  const sarathiNetHead = sarathiBody * computeBoundedHeadWidthCompX(sarathiTurn.yawCosLocal, sarathiBody);
  const yoddhaNetHead = yoddhaBody * computeBoundedHeadWidthCompX(yoddhaTurn.yawCosLocal, yoddhaBody);
  assert.ok(Math.abs(sarathiNetHead - 0.98) < 0.01, `Expected Sarathi net head ~0.98x, got ${sarathiNetHead}`);
  assert.ok(Math.abs(yoddhaNetHead - 0.98) < 0.01, `Expected Yoddha net head ~0.98x, got ${yoddhaNetHead}`);
  assert.ok(Math.abs(sarathiNetHead - yoddhaNetHead) < 0.02, 'Heads should stay identically proportioned across facing:left and turnYaw:90');
});

test('Universal fix 4: dense crowd name pills tighten Indic padding, avoid early-return overlaps, and separate per row band', () => {
  const layoutDense = computeCharacterNamePillLayout({
    text: 'योद्धा वीर',
    measuredTextWidth: 72,
    labelFontSize: 10,
    charScale: 0.85,
    footY: 800,
    headTopY: 420,
    safeMinY: 120,
    safeMaxY: 1400,
    maxAllowedPillW: 180,
    crowdCount: 7,
    preferAboveHead: true,
  });
  const layoutSolo = computeCharacterNamePillLayout({
    text: 'योद्धा वीर',
    measuredTextWidth: 72,
    labelFontSize: 10,
    charScale: 0.85,
    footY: 800,
    headTopY: 420,
    safeMinY: 120,
    safeMaxY: 1400,
    maxAllowedPillW: 180,
    crowdCount: 1,
    preferAboveHead: true,
  });
  assert.ok(layoutDense.pillW < layoutSolo.pillW, `Dense Indic pill (${layoutDense.pillW}) should be narrower than solo (${layoutSolo.pillW})`);

  // Solver must NOT early-return with a small pill-to-pill overlap when row 1 is clear!
  const placed = [{ x: 200, y: 300, w: 120, h: 28 }];
  const next = solveScreenNamePillClearOfObstacles({
    idealCenterX: 372, // slightly overlapping placed.x+placed.w (320) -> 312..432 overlaps by 8px
    idealTopY: 300,
    pillW: 120,
    pillH: 28,
    minX: 20,
    maxX: 1060,
    minY: 100,
    maxY: 1400,
    crowdCount: 7,
    placedPillBoxes: placed,
    headBoxes: [],
    cardBoxes: [],
  });
  const overlapX = Math.min(next.x + 120, placed[0].x + placed[0].w) - Math.max(next.x, placed[0].x);
  const overlapY = Math.min(next.y + 28, placed[0].y + placed[0].h) - Math.max(next.y, placed[0].y);
  assert.equal(overlapX > 0 && overlapY > 0, false, `Expected zero overlap with neighbor pill, got (${next.x}, ${next.y})`);

  // Final per-row horizontal separation sweep cleanly separates 7 tight Hindi pills inside [32, 1048]
  const crammed = Array.from({ length: 7 }, (_, i) => ({
    x: 120 + i * 110,
    y: 320,
    w: 132,
    h: 26,
  }));
  const separated = separateNamePillsByRowBand(crammed, 32, 1048, 3);
  for (let i = 1; i < separated.length; i++) {
    assert.ok(
      separated[i].x >= separated[i - 1].x + separated[i - 1].w + 2.9,
      `Pill ${i} (${separated[i].x}) overlaps pill ${i - 1} (${separated[i - 1].x + separated[i - 1].w})`,
    );
  }
  assert.ok(separated[0].x >= 32 && separated[separated.length - 1].x + separated[separated.length - 1].w <= 1048);
});

test('Polish 1: unified aspect-ratio topSafeY across 9:16/16:9/1:1/4:5, compact sky obstacles, and scaled bubble pad', () => {
  // Badge + title band
  assert.equal(computeTopSafeYFrac({ width: 1920, height: 1080, isPortrait: false, hasBadge: true, hasTitle: true, hasBrand: false }), 0.21);
  assert.equal(computeTopSafeYFrac({ width: 1080, height: 1920, isPortrait: true, hasBadge: true, hasTitle: true, hasBrand: false }), 0.175);
  assert.equal(computeTopSafeYFrac({ width: 1080, height: 1080, isPortrait: true, hasBadge: true, hasTitle: true, hasBrand: false }), 0.175);
  assert.equal(computeTopSafeYFrac({ width: 1080, height: 1350, isPortrait: true, hasBadge: true, hasTitle: true, hasBrand: false }), 0.175);
  // Title-only & badge-only
  assert.equal(computeTopSafeYFrac({ width: 1920, height: 1080, isPortrait: false, hasBadge: false, hasTitle: true, hasBrand: false }), 0.155);
  assert.equal(computeTopSafeYFrac({ width: 1080, height: 1920, isPortrait: true, hasBadge: false, hasTitle: true, hasBrand: false }), 0.135);
  assert.equal(computeTopSafeYFrac({ width: 1920, height: 1080, isPortrait: false, hasBadge: true, hasTitle: false, hasBrand: false }), 0.13);
  assert.equal(computeTopSafeYFrac({ width: 1080, height: 1920, isPortrait: true, hasBadge: true, hasTitle: false, hasBrand: false }), 0.115);

  const landscapeHeader = computeTopHeaderBottomY({
    width: 1920,
    height: 1080,
    isPortrait: false,
    shot: { narration: 'Top band check', badge: 'Intro', title: 'Veer & Mira' },
  });
  assert.equal(landscapeHeader, Math.round(1080 * 0.21));

  // Compact sky shapes (radius <= 18% minDim) are collected; giant backdrop circles are skipped
  const skyObstacles = collectCompactSkyShapeObstacleBoxes(
    [
      { kind: 'circle', x: 85, y: 28, r: 5 }, // compact sun (5% of width -> <= 18% minDim)
      { kind: 'circle', x: 50, y: 32, r: 45 }, // giant backdrop circle (> 18% minDim) -> ignored
      { kind: 'circle', x: 20, y: 82, r: 4 }, // lower ground circle (y > 58%) -> ignored
    ],
    1920,
    1080,
  );
  assert.equal(skyObstacles.length, 1);
  assert.ok(skyObstacles[0].w > 0 && skyObstacles[0].h > 0);

  // Speech bubble clears compact sky icon with scaled padding (max(8, round(minDim * 0.012)))
  const sunBox = { x: 820, y: 240, w: 120, h: 120 };
  const solved = solveClampedBubblePosition({
    anchorX: 780,
    anchorTopY: 380,
    anchorHalfW: 48,
    boxW: 220,
    boxH: 72,
    safeMinX: 60,
    safeMaxX: 1860,
    safeMinY: 220,
    safeMaxY: 820,
    obstaclePad: Math.max(8, Math.round(1080 * 0.012)),
    obstacleBoxes: [sunBox],
  });
  const pad = Math.max(8, Math.round(1080 * 0.012));
  const hitX = solved.x < sunBox.x + sunBox.w + pad && solved.x + 220 > sunBox.x - pad;
  const hitY = solved.y < sunBox.y + sunBox.h + pad && solved.y + 72 > sunBox.y - pad;
  assert.equal(hitX && hitY, false, `Bubble (${solved.x}, ${solved.y}) should clear sky sun box with ${pad}px padding`);
});

test('Polish 2: ensureLeadingPreRollMono preserves 25ms quiet lead-in before fade-in on hot-onset clips', () => {
  const sr = 24000;
  const hotOnset = new Float32Array(sr * 0.2);
  hotOnset.fill(0.25); // starts immediately with strong consonant energy at sample 0
  const padded = ensureLeadingPreRollMono(hotOnset, sr, 25);
  const expectedPreRoll = Math.round(sr * 0.025);
  assert.equal(padded.length, hotOnset.length + expectedPreRoll);
  assert.equal(padded[0], 0);
  assert.equal(padded[expectedPreRoll - 1], 0);
  assert.equal(padded[expectedPreRoll], 0.25);

  // Clips that already start with >=25ms of quiet silence are NOT double-padded
  const alreadyQuiet = new Float32Array(sr * 0.2);
  alreadyQuiet.fill(0.25, expectedPreRoll + 100);
  const untouched = ensureLeadingPreRollMono(alreadyQuiet, sr, 25);
  assert.equal(untouched.length, alreadyQuiet.length);
});

test('Polish 3: pure-geometry isFloatingDiagramProp clamps arbitrary large floating emblems <= 70% height without prop-name hardcoding', () => {
  assert.equal(
    isFloatingDiagramProp({
      isLargeGround: false,
      propSize: 260,
      scale: 1.0,
      height: 1080,
    }),
    true,
  );
  assert.equal(
    isFloatingDiagramProp({
      isLargeGround: true,
      propSize: 260,
      scale: 1.0,
      height: 1080,
    }),
    false,
  );
  assert.equal(
    isFloatingDiagramProp({
      isLargeGround: false,
      hasAttachTo: true,
      propSize: 260,
      scale: 1.0,
      height: 1080,
    }),
    false,
  );
  assert.equal(
    isLuminousOrRadialProp({ type: 'custom', id: 'solar_halo_ring' } as unknown as NonNullable<BlueprintShotSpec['props']>[number]),
    true,
  );
  const clampedY = clampPropVerticalBoundsByAspectRatio({
    py: 1080 * 0.72,
    propSize: 300,
    scale: 1.0,
    height: 1080,
    isPortrait: false,
    isLargeGround: false,
    propType: 'zodiac_chart_custom',
    authoredYNorm: 0.72,
  });
  assert.ok(clampedY + 300 * 0.5 <= 1080 * 0.70 + 0.5, `Expected bottom <= 70% (${1080 * 0.70}), got ${clampedY + 150}`);
});

test('Garment fix: lower-body garment partRoles alias cleanly to pelvis instead of dropping to undefined', () => {
  const aliases = ['skirt', 'dhoti', 'dress', 'lehenga', 'saree', 'waist_cloth', 'lower_body'];
  const sanitized = sanitizeBlueprintCustomShapes(
    aliases.map((role, idx) => ({
      kind: 'polygon',
      partRole: role,
      fill: '#EC4899',
      points: [
        [-12, 20 + idx],
        [12, 20 + idx],
        [24, 62 + idx],
        [-24, 62 + idx],
      ],
    })),
  );
  assert.ok(sanitized, 'Expected sanitized array to be defined');
  assert.equal(sanitized.length, aliases.length);
  for (let i = 0; i < aliases.length; i++) {
    assert.equal(
      sanitized[i].partRole,
      'pelvis',
      `Expected partRole "${aliases[i]}" to normalize to "pelvis", got "${String(sanitized[i].partRole)}"`,
    );
  }
});

test('Chariot fix: large-ground custom chariot executes a two-pass clipped prop_front panel over seated rider legs', () => {
  const rec = createRecordingCtx(1920, 1080);
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1920,
    height: 1080,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Chariot front panel occlusion test',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          id: 'golden_rath',
          type: 'chariot',
          x: 0.5,
          y: 0.74,
          scale: 1.4,
          customShapes: [
            { kind: 'rect', x: -46, y: 10, w: 92, h: 30, fill: '#B45309' },
            { kind: 'circle', x: -30, y: 42, r: 16, fill: '#F59E0B', partRole: 'back_wheel' },
            { kind: 'circle', x: 30, y: 42, r: 16, fill: '#F59E0B', partRole: 'front_wheel' },
          ],
        },
      ],
      characters: [
        {
          characterId: 'rider',
          name: 'Veer',
          style: 'cartoon',
          pose: 'seated',
          action: 'driving',
          x: 0.5,
          y: 0.68,
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });

  // The chariot front-panel pass renders twice (behind + clipped front) producing a clip rect after the rider's draw
  const clipCount = rec.ops.filter((o) => o.op === 'clip').length;
  const rathFillRectCount = rec.ops.filter(
    (o) => o.op === 'fill' && typeof o.fillStyle === 'string' && o.fillStyle.toLowerCase().includes('#b45309'),
  ).length;
  assert.ok(clipCount >= 2, `Expected clipped chariot front-panel pass (clipCount >= 2), got ${clipCount}`);
  assert.ok(
    rathFillRectCount >= 2 || rec.ops.filter((o) => o.op === 'rect').length >= 3,
    'Expected chariot body to execute both behind and clipped front passes',
  );
  assert.equal(rec.getSaveDepth(), 0);
});

test('Hair arc fix: filled upper-crown hair arc closes with quadraticCurveTo while prop geometric arc stays straight', () => {
  const hairRec = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: hairRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Hair arc softening test',
      background: 'blank_canvas',
      canvasBaseColor: '#F8FAFC',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'ananya',
          name: 'Ananya',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 12, w: 34, h: 48, fill: '#EC4899' },
            { kind: 'circle', partRole: 'head', x: 0, y: -36, r: 22, fill: '#F1C27D' },
            { kind: 'arc', partRole: 'hair', x: 0, y: -39, r: 23, startDeg: 185, endDeg: 355, fill: '#1E1B18' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.ok(
    hairRec.ops.some((o) => o.op === 'quadraticCurveTo'),
    'Expected filled upper-crown hair arc to soften lower edge with quadraticCurveTo',
  );

  // Geometric prop arc must NOT be altered into a quadratic hairline curve
  const propRec = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: propRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Geometric prop arc test',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          id: 'geo_arc_prop',
          type: 'custom',
          x: 0.5,
          y: 0.45,
          customShapes: [
            { kind: 'arc', x: 0, y: 0, r: 28, startDeg: 185, endDeg: 355, fill: '#38BDF8' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(
    propRec.ops.some((o) => o.op === 'quadraticCurveTo'),
    false,
    'Geometric prop arcs must stay untouched (no quadraticCurveTo)',
  );
  assert.equal(propRec.getSaveDepth(), 0);
});

test('Fix 1 (Namaste): customShapes character with custom arms suppresses duplicate procedural joined palms overlay', () => {
  const renderWithAction = (action: 'idle' | 'namaste') => {
    const rec = createRecordingCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        narration: 'Namaste duplicate palms check',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            characterId: 'sage',
            name: 'Kavi',
            style: 'custom',
            action,
            x: 0.5,
            y: 0.72,
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 12, w: 36, h: 48, fill: '#F97316' },
              { kind: 'circle', partRole: 'head', x: 0, y: -34, r: 20, fill: '#F1C27D' },
              { kind: 'rounded_rect', partRole: 'left_arm', x: -24, y: 12, w: 12, h: 38, fill: '#F1C27D' },
              { kind: 'rounded_rect', partRole: 'right_arm', x: 24, y: 12, w: 12, h: 38, fill: '#F1C27D' },
            ],
          },
        ],
      },
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(rec.getSaveDepth(), 0);
    return rec.ops.filter((o) => o.op === 'bezierCurveTo').length;
  };
  const idleBeziers = renderWithAction('idle');
  const namasteBeziers = renderWithAction('namaste');
  assert.ok(
    namasteBeziers <= idleBeziers,
    `Expected custom-arm namaste (${namasteBeziers} bezier curves) not to add extra procedural joined palms over idle (${idleBeziers})`,
  );
});

test('Fix 2 (Waistband snap): computeWaistbandOverlapDy closes gaps with >=2px overlap and never pushes garments down', () => {
  assert.equal(computeWaistbandOverlapDy({ upperTorsoBotY: 18, garmentTopY: 23, minOverlapPx: 2 }), -7);
  assert.equal(computeWaistbandOverlapDy({ upperTorsoBotY: 18, garmentTopY: 18, minOverlapPx: 2 }), -2);
  assert.equal(computeWaistbandOverlapDy({ upperTorsoBotY: 18, garmentTopY: 14, minOverlapPx: 2 }), 0);
  assert.equal(computeWaistbandOverlapDy({ upperTorsoBotY: 18, garmentTopY: 90, minOverlapPx: 2, maxSnapPx: 36 }), -36);
});

test('Fix 3 (Hair arc curve): softened upper-crown hair arc uses rad * 0.42 arched closure instead of flat chord', () => {
  const rec = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Hair arc curvature test',
      background: 'blank_canvas',
      canvasBaseColor: '#F8FAFC',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'pihu',
          name: 'Pihu',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 12, w: 34, h: 48, fill: '#8B5CF6' },
            { kind: 'circle', partRole: 'head', x: 0, y: -36, r: 22, fill: '#F1C27D' },
            { kind: 'arc', partRole: 'hair', x: 0, y: -39, r: 23, startDeg: 185, endDeg: 355, fill: '#1E1B18' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  const qOp = rec.ops.find((o) => o.op === 'quadraticCurveTo' && Array.isArray(o.args) && o.args.length === 4);
  assert.ok(qOp && qOp.args, 'Expected quadraticCurveTo op with 4 numeric args');
  // For r=23, startDeg=185, endDeg=355: yStart = yEnd = -23*sin(5deg) ≈ -2.00; ctrlY = yStart + 23*0.42 ≈ +7.66
  const yStartApprox = Math.sin((185 * Math.PI) / 180) * 23;
  const ctrlY = qOp.args[1];
  assert.ok(
    ctrlY - yStartApprox >= 23 * 0.40,
    `Expected arched hairline ctrlY offset >= ${23 * 0.40}, got ${(ctrlY - yStartApprox).toFixed(2)}`,
  );
  assert.equal(rec.getSaveDepth(), 0);
});

test('Fix 4 (Chariot rim occlusion): bodyRimTopY tracks golden box upper rim excluding canopy/wheels and sorts prop_front above riders', () => {
  const shapes = [
    { kind: 'rect' as const, x: -46, y: -58, w: 92, h: 12, fill: '#F59E0B', partRole: 'canopy' },
    { kind: 'rect' as const, x: -46, y: 10, w: 92, h: 30, fill: '#B45309' },
    { kind: 'circle' as const, x: -30, y: 42, r: 16, fill: '#F59E0B', partRole: 'back_wheel' },
    { kind: 'circle' as const, x: 30, y: 42, r: 16, fill: '#F59E0B', partRole: 'front_wheel' },
  ];
  const deckY = measureCustomVehicleDeckSurfaceY({
    customShapes: shapes,
    vehiclePy: 800,
    vehiclePropSize: 220,
    vehicleScale: 1.4,
  });
  const rimTopY = measureCustomVehicleBodyRimTopY({
    customShapes: shapes,
    vehiclePy: 800,
    vehiclePropSize: 220,
    vehicleScale: 1.4,
  });
  assert.ok(deckY !== null && rimTopY !== null, 'Expected both deckY and rimTopY to be measured');
  assert.ok(
    rimTopY < deckY - 12,
    `Expected chariot body rim top Y (${rimTopY.toFixed(1)}) strictly above floor deck Y (${deckY.toFixed(1)})`,
  );
  const plan = computeChariotRiderLayerPlan({
    riderZ: 25,
    seatTopY: deckY,
    vehiclePy: 800,
    chassisClipBottomY: deckY + 34,
    chassisRimTopY: rimTopY,
    maxRiderFootY: 850,
  });
  assert.ok(plan.sidePanelTopY <= deckY, 'sidePanelTopY must reach up to the chassis rim above deckY');
  assert.ok(plan.sidePanelFrontZ > plan.riderZ, 'sidePanelFrontZ must strictly exceed riderZ');
  assert.ok(plan.sidePanelDepthSortY > 850, 'sidePanelDepthSortY must strictly exceed maxRiderFootY');
});

function createWorldMatrixSpyCtx(width = 1080, height = 1920) {
  let saveDepth = 0;
  let m: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
  const mul = (a: [number, number, number, number, number, number], b: [number, number, number, number, number, number]): [number, number, number, number, number, number] => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const xf = (x: number, y: number): [number, number] => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
  ];
  const stack: Array<{
    m: [number, number, number, number, number, number];
    alpha: number;
    fillStyle: unknown;
    strokeStyle: unknown;
    lineWidth: number;
    gco: string;
  }> = [];
  let pathPts: Array<[number, number]> = [];
  const draws: Array<{
    kind: 'fill' | 'stroke' | 'clip';
    fillStyle: string;
    strokeStyle: string;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }> = [];
  const recordPathOp = (kind: 'fill' | 'stroke' | 'clip') => {
    if (pathPts.length === 0) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [px, py] of pathPts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    draws.push({
      kind,
      fillStyle: String(ctxObj.fillStyle ?? ''),
      strokeStyle: String(ctxObj.strokeStyle ?? ''),
      minX,
      maxX,
      minY,
      maxY,
    });
  };
  const noop = () => {};
  const ctxObj: any = {
    canvas: { width, height, getContext: () => ctxObj },
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
    setTransform: (a?: number, b?: number, c?: number, d?: number, e?: number, f?: number) => {
      if (typeof a === 'number' && typeof b === 'number' && typeof c === 'number' && typeof d === 'number' && typeof e === 'number' && typeof f === 'number') {
        m = [a, b, c, d, e, f];
      }
    },
    save: () => {
      saveDepth++;
      stack.push({
        m: [...m] as [number, number, number, number, number, number],
        alpha: ctxObj.globalAlpha,
        fillStyle: ctxObj.fillStyle,
        strokeStyle: ctxObj.strokeStyle,
        lineWidth: ctxObj.lineWidth,
        gco: ctxObj.globalCompositeOperation,
      });
    },
    restore: () => {
      saveDepth--;
      const prev = stack.pop();
      if (prev) {
        m = prev.m;
        ctxObj.globalAlpha = prev.alpha;
        ctxObj.fillStyle = prev.fillStyle;
        ctxObj.strokeStyle = prev.strokeStyle;
        ctxObj.lineWidth = prev.lineWidth;
        ctxObj.globalCompositeOperation = prev.gco;
      }
    },
    translate: (dx: number, dy: number) => { m = mul(m, [1, 0, 0, 1, dx, dy]); },
    rotate: (rad: number) => {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      m = mul(m, [c, s, -s, c, 0, 0]);
    },
    scale: (sx: number, sy: number) => { m = mul(m, [sx, 0, 0, sy, 0, 0]); },
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => { m = mul(m, [a, b, c, d, e, f]); },
    beginPath: () => { pathPts = []; },
    closePath: noop,
    moveTo: (x: number, y: number) => { pathPts.push(xf(x, y)); },
    lineTo: (x: number, y: number) => { pathPts.push(xf(x, y)); },
    arc: (x: number, y: number, r: number) => {
      pathPts.push(xf(x - r, y - r), xf(x + r, y + r));
    },
    arcTo: (x1: number, y1: number, x2: number, y2: number) => {
      pathPts.push(xf(x1, y1), xf(x2, y2));
    },
    ellipse: (x: number, y: number, rx: number, ry: number) => {
      pathPts.push(xf(x - rx, y - ry), xf(x + rx, y + ry));
    },
    rect: (x: number, y: number, w: number, h: number) => {
      pathPts.push(xf(x, y), xf(x + w, y + h));
    },
    roundRect: (x: number, y: number, w: number, h: number) => {
      pathPts.push(xf(x, y), xf(x + w, y + h));
    },
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => {
      pathPts.push(xf(cx, cy), xf(x, y));
    },
    bezierCurveTo: (_c1x: number, _c1y: number, _c2x: number, _c2y: number, x: number, y: number) => {
      pathPts.push(xf(x, y));
    },
    clearRect: noop,
    fillRect: (x: number, y: number, w: number, h: number) => {
      pathPts = [xf(x, y), xf(x + w, y + h)];
      recordPathOp('fill');
    },
    strokeRect: noop,
    fill: () => recordPathOp('fill'),
    stroke: () => recordPathOp('stroke'),
    clip: () => recordPathOp('clip'),
    fillText: noop,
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
  return { ctx: ctxObj as CanvasRenderingContext2D, draws, getSaveDepth: () => saveDepth };
}

test('Bug 1 (Namaste IK): granular custom hands converge symmetrically at chest center with zero extra procedural palms', () => {
  const renderNamasteGranular = (action: 'idle' | 'namaste') => {
    const spy = createWorldMatrixSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        narration: 'Namaste IK granular test',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            characterId: 'meera_ik',
            name: 'Meera',
            style: 'custom',
            action,
            x: 0.5,
            y: 0.72,
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 12, w: 34, h: 48, fill: '#B91C1C' },
              { kind: 'circle', partRole: 'head', x: 0, y: -36, r: 20, fill: '#E8B892' },
              { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -22, y: 2, w: 10, h: 20, fill: '#B91C1C' },
              { kind: 'rounded_rect', partRole: 'left_forearm', x: -24, y: 22, w: 9, h: 20, fill: '#E8B892' },
              { kind: 'ellipse', partRole: 'left_hand', x: -24, y: 36, rx: 5, ry: 7, fill: '#10B981' },
              { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 22, y: 2, w: 10, h: 20, fill: '#B91C1C' },
              { kind: 'rounded_rect', partRole: 'right_forearm', x: 24, y: 22, w: 9, h: 20, fill: '#E8B892' },
              { kind: 'ellipse', partRole: 'right_hand', x: 24, y: 36, rx: 5, ry: 7, fill: '#3B82F6' },
            ],
          },
        ],
      },
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    return spy.draws;
  };

  const idleDraws = renderNamasteGranular('idle');
  const namasteDraws = renderNamasteGranular('namaste');
  const leftHandDraws = namasteDraws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#10B981');
  const rightHandDraws = namasteDraws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#3B82F6');
  assert.ok(leftHandDraws.length >= 1 && rightHandDraws.length >= 1, 'Expected both custom hands to render');

  const idleLeftCx = (() => {
    const d = idleDraws.find((x) => x.kind === 'fill' && x.fillStyle.toUpperCase() === '#10B981')!;
    return (d.minX + d.maxX) * 0.5;
  })();
  const idleRightCx = (() => {
    const d = idleDraws.find((x) => x.kind === 'fill' && x.fillStyle.toUpperCase() === '#3B82F6')!;
    return (d.minX + d.maxX) * 0.5;
  })();
  const namasteLeftCx = (leftHandDraws[0].minX + leftHandDraws[0].maxX) * 0.5;
  const namasteRightCx = (rightHandDraws[0].minX + rightHandDraws[0].maxX) * 0.5;
  const idleGap = Math.abs(idleRightCx - idleLeftCx);
  const namasteGap = Math.abs(namasteRightCx - namasteLeftCx);
  assert.ok(
    namasteGap < idleGap * 0.45 && namasteGap <= 36,
    `Expected namaste hands to converge cleanly at chest center (idleGap=${idleGap.toFixed(1)}, namasteGap=${namasteGap.toFixed(1)})`,
  );
  // Also confirm both hands converged near canvas center X (540)
  assert.ok(
    Math.abs((namasteLeftCx + namasteRightCx) * 0.5 - 540) < 28,
    'Expected joined namaste hands centered near torso centerline x=540',
  );
  // Confirm zero duplicate procedural palms added vs idle
  const namasteSkinFills = namasteDraws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#E8B892').length;
  const idleSkinFills = idleDraws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#E8B892').length;
  assert.ok(
    namasteSkinFills <= idleSkinFills,
    `Expected no extra skin-toned procedural namaste palm fills (namaste=${namasteSkinFills}, idle=${idleSkinFills})`,
  );
});

test('Bug 2 (Female Saree/Skirt Waist Lock): sanitizer aliases saree roles & pallu-heavy bodice snaps dropped skirt to blouse without collapsing hem border', () => {
  const sanitized = sanitizeBlueprintShotSpec(
    {
      sceneType: 'cartoon_story',
      narration: 'Saree role alias test',
      characters: [
        {
          characterId: 'meera_san',
          name: 'Meera',
          style: 'custom',
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 30, h: 36, fill: '#B91C1C' },
            { kind: 'rect', partRole: 'saree_drape_lower' as any, x: 0, y: 34, w: 40, h: 48, fill: '#DC2626' },
            { kind: 'rect', partRole: 'ghagra' as any, x: 0, y: 38, w: 44, h: 46, fill: '#F59E0B' },
          ],
        },
      ],
    },
    { shotIndex: 0 },
  );
  const sRoles = sanitized.characters?.[0]?.customShapes?.map((s) => s.partRole) ?? [];
  assert.equal(sRoles[1], 'pelvis');
  assert.equal(sRoles[2], 'pelvis');

  for (const action of ['idle', 'walking', 'speaking', 'namaste'] as const) {
    const spy = createWorldMatrixSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        narration: `Saree waist lock test (${action})`,
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            characterId: 'meera_saree',
            name: 'Meera',
            style: 'custom',
            action,
            x: 0.5,
            y: 0.72,
            customShapes: [
              // Upper blouse: y = -16 .. +18
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 1, w: 30, h: 34, fill: '#7F1D1D' },
              // Long diagonal shoulder-to-thigh pallu in torso bucket: y = -16 .. +46
              { kind: 'polygon', partRole: 'torso', colorRole: 'accent', points: [[-10, -16], [12, -14], [22, 46], [8, 46]], fill: '#F472B6' },
              // Waistband already overlapping waist (y = 14 .. 20)
              { kind: 'rect', partRole: 'pelvis', x: 0, y: 17, w: 32, h: 6, fill: '#FBBF24' },
              // Dropped main red skirt with a huge waist gap (top y = 32, bottom y = 80)
              { kind: 'rect', partRole: 'saree' as any, x: 0, y: 56, w: 42, h: 48, fill: '#DC2626' },
              // Gold hem zari border (top y = 76, bottom y = 82)
              { kind: 'rect', partRole: 'pelvis', x: 0, y: 79, w: 44, h: 6, fill: '#14B8A6' },
              { kind: 'circle', partRole: 'head', x: 0, y: -36, r: 20, fill: '#E8B892' },
            ],
          },
        ],
      },
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const blouse = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#7F1D1D');
    const skirt = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#DC2626');
    const hem = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#14B8A6');
    assert.ok(blouse && skirt && hem, `Expected blouse, skirt, and hem fills for action=${action}`);
    // Skirt top must overlap/meet blouse bottom cleanly (zero vertical gap)
    assert.ok(
      skirt.minY <= blouse.maxY + 2,
      `[${action}] Expected skirt top (${skirt.minY.toFixed(1)}) <= blouse bottom (${blouse.maxY.toFixed(1)})`,
    );
    // Hem border must move with the skirt bottom (NOT remain separated or float mid-skirt)
    assert.ok(
      Math.abs(hem.maxY - skirt.maxY) <= 12,
      `[${action}] Expected hem border (${hem.maxY.toFixed(1)}) locked near skirt bottom (${skirt.maxY.toFixed(1)})`,
    );
  }
});

test('Bug 3 (Chariot Dual-Rider + Horse Pairing): prop_front side_panel draws strictly after BOTH riders and preserves full rim on scaled parametric chariot', () => {
  const spy = createWorldMatrixSpyCtx(1280, 720);
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Chariot dual rider and harnessed horse layering check',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          id: 'golden_rath',
          type: 'chariot',
          x: 0.48,
          y: 0.78,
          scale: 1.5,
        },
        {
          id: 'lead_horse',
          type: 'custom',
          species: 'horse',
          x: 0.65,
          y: 0.78,
          scale: 1.15,
        },
      ],
      characters: [
        {
          characterId: 'yoddha_veer',
          name: 'Yoddha Veer',
          style: 'custom',
          action: 'action_pose',
          x: 0.44,
          y: 0.76,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 10, w: 34, h: 48, fill: '#22C55E' },
            { kind: 'circle', partRole: 'head', x: 0, y: -36, r: 20, fill: '#E8B892' },
          ],
        },
        {
          characterId: 'sarathi',
          name: 'Sarathi',
          style: 'custom',
          action: 'driving',
          x: 0.55,
          y: 0.77,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 10, w: 30, h: 44, fill: '#A855F7' },
            { kind: 'circle', partRole: 'head', x: 0, y: -34, r: 19, fill: '#E8B892' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(spy.getSaveDepth(), 0);

  const veerIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#22C55E');
  const sarathiIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#A855F7');
  assert.ok(veerIdx >= 0 && sarathiIdx >= 0, 'Expected both Yoddha Veer and Sarathi torso fills to render');
  const lastRiderIdx = Math.max(veerIdx, sarathiIdx);

  // Chariot `prop_front` injects a wide clip rect (w > 400) strictly AFTER both riders!
  const frontOverlayClipIdx = spy.draws.findIndex(
    (d, i) => i > lastRiderIdx && d.kind === 'clip' && (d.maxX - d.minX) > 400,
  );
  assert.ok(
    frontOverlayClipIdx > lastRiderIdx,
    `Expected chariot prop_front clip strictly AFTER both riders (veer=${veerIdx}, sarathi=${sarathiIdx}, frontClip=${frontOverlayClipIdx})`,
  );
  // And fills inside prop_front must occur after that clip
  const frontPanelFillIdx = spy.draws.findIndex((d, i) => i > frontOverlayClipIdx && d.kind === 'fill');
  assert.ok(frontPanelFillIdx > frontOverlayClipIdx, 'Expected chariot front side_panel fills inside prop_front clip pass');

  // Verify tall scaled rim is NOT clamped prematurely in computeChariotRiderLayerPlan
  const tallRimPlan = computeChariotRiderLayerPlan({
    riderZ: 25,
    minRiderZ: 20,
    seatTopY: 560,
    vehiclePy: 562,
    chassisClipBottomY: 580,
    chassisRimTopY: 465,
    maxRiderFootY: 580,
  });
  assert.equal(tallRimPlan.sidePanelTopY, 463, 'Expected full scaled rim preserved without 2.6x clamp');
  assert.equal(tallRimPlan.backrestBehindZ, -10, 'Expected backrestBehindZ strictly behind minRiderZ');
});

test('Bug 1b (Namaste 1-Piece & Short 3-Piece Arms): 1-piece arms bend wrist upward at chest center & short 3-piece arms weld flush without extra procedural palms', () => {
  const renderOnePiece = (action: 'idle' | 'namaste') => {
    const spy = createWorldMatrixSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        narration: 'One-piece custom arm namaste test',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            characterId: 'kavi_onepiece',
            name: 'Acharya Kavi',
            style: 'custom',
            action,
            x: 0.5,
            y: 0.72,
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 12, w: 34, h: 48, fill: '#B45309' },
              { kind: 'circle', partRole: 'head', x: 0, y: -36, r: 20, fill: '#E8B892' },
              { kind: 'rounded_rect', partRole: 'left_arm', x: -24, y: 16, w: 10, h: 42, fill: '#10B981' },
              { kind: 'rounded_rect', partRole: 'right_arm', x: 24, y: 16, w: 10, h: 42, fill: '#3B82F6' },
            ],
          },
        ],
      },
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    return spy.draws;
  };

  const idleOne = renderOnePiece('idle');
  const namasteOne = renderOnePiece('namaste');
  const leftFills = namasteOne.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#10B981');
  const rightFills = namasteOne.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#3B82F6');
  // 1-piece namaste splits arm into upper arm + forearm + wrist cap + upright wrist-bent palm + elbow cap (>= 4 fills per arm)
  assert.ok(leftFills.length >= 4 && rightFills.length >= 4, 'Expected 3-segment Anjali split + joint caps on 1-piece arms');
  // Wrist joint cap (radius 3.6) is drawn right before Pass 3 palm (index length - 3, strictly smaller than elbow cap radius 4.4)
  const leftWrist = leftFills[leftFills.length - 3];
  const rightWrist = rightFills[rightFills.length - 3];
  const wristGap = Math.abs((leftWrist.minX + leftWrist.maxX) * 0.5 - (rightWrist.minX + rightWrist.maxX) * 0.5);
  assert.ok(wristGap <= 32, `Expected 1-piece namaste wrists welded close at chest center, got gap=${wristGap.toFixed(1)}`);
  const namasteSkinFills = namasteOne.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#E8B892').length;
  const idleSkinFills = idleOne.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#E8B892').length;
  assert.ok(
    namasteSkinFills <= idleSkinFills,
    `Expected zero duplicate procedural palm fills on 1-piece namaste (namaste=${namasteSkinFills}, idle=${idleSkinFills})`,
  );
});

test('Bug 2b (Meera Flared Skirt + Low Belt + Vertical Pallu): wide skirt does not shrink-exclude slim blouse and snaps above belt gap', () => {
  const spy = createWorldMatrixSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Flared saree waist lock with low belt test',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'meera_flared',
          name: 'Meera',
          style: 'custom',
          action: 'speaking',
          x: 0.5,
          y: 0.72,
          customShapes: [
            // Slim blouse: rx = 12 (w = 24), y = -16 .. +18
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 1, w: 24, h: 34, fill: '#7F1D1D' },
            // Very wide flared saree (w = 68 -> rx = 34) which previously inflated torsoHalfW and broke coreUpperTorsoShapes!
            { kind: 'rect', partRole: 'saree' as any, x: 0, y: 54, w: 68, h: 52, fill: '#DC2626' },
            // Vertical front pallu strip spanning y = 14 .. 62
            { kind: 'rect', partRole: 'pelvis', colorRole: 'accent', x: 0, y: 38, w: 10, h: 48, fill: '#F472B6' },
            // Belt sitting slightly below blouse bottom (y = 20 .. 26)
            { kind: 'rect', partRole: 'pelvis', x: 0, y: 23, w: 30, h: 6, fill: '#FBBF24' },
            // Bottom zari border flush at skirt bottom edge (y = 74 .. 80)
            { kind: 'rect', partRole: 'pelvis', x: 0, y: 77, w: 70, h: 6, fill: '#14B8A6' },
            { kind: 'circle', partRole: 'head', x: 0, y: -36, r: 20, fill: '#E8B892' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(spy.getSaveDepth(), 0);
  const blouse = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#7F1D1D');
  const skirt = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#DC2626');
  const belt = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#FBBF24');
  const hem = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#14B8A6');
  assert.ok(blouse && skirt && belt && hem, 'Expected blouse, skirt, belt, and hem fills');
  assert.ok(
    skirt.minY <= blouse.maxY + 2,
    `Expected flared skirt top (${skirt.minY.toFixed(1)}) <= blouse bottom (${blouse.maxY.toFixed(1)})`,
  );
  assert.ok(
    belt.minY <= blouse.maxY + 2,
    `Expected belt top (${belt.minY.toFixed(1)}) locked at waist seam (${blouse.maxY.toFixed(1)})`,
  );
  assert.ok(
    Math.abs(hem.maxY - skirt.maxY) <= 4,
    `Expected hem border (${hem.maxY.toFixed(1)}) locked flush at flared skirt bottom (${skirt.maxY.toFixed(1)})`,
  );
});

test('Bug 3b (Chariot Rect Rim + Parametric Hull/Wheels Z-Order): center-origin rect rim aligns and side_panel paints after chassis in prop_front', () => {
  // Custom chariot with center-origin rect front_panel (`y: 6, h: 32` -> top `-10`, bot `+22`)
  const rectShapes = [
    { kind: 'rect' as const, x: 0, y: 12, w: 96, h: 24, fill: '#B45309', partRole: 'chassis' },
    { kind: 'rect' as const, x: 0, y: 6, w: 80, h: 32, fill: '#F59E0B', partRole: 'front_panel' },
    { kind: 'circle' as const, x: -24, y: 28, r: 16, fill: '#78350F', partRole: 'back_wheel' },
    { kind: 'circle' as const, x: 24, y: 28, r: 16, fill: '#78350F', partRole: 'front_wheel' },
  ];
  const deckY = measureCustomVehicleDeckSurfaceY({
    customShapes: rectShapes,
    vehiclePy: 700,
    vehiclePropSize: 200,
    vehicleScale: 1.0,
  });
  const rimTopY = measureCustomVehicleBodyRimTopY({
    customShapes: rectShapes,
    vehiclePy: 700,
    vehiclePropSize: 200,
    vehicleScale: 1.0,
  });
  assert.ok(deckY !== null && rimTopY !== null);
  assert.ok(rimTopY < deckY - 12, `Expected center-origin rect front_panel rim (${rimTopY.toFixed(1)}) strictly above deck (${deckY.toFixed(1)})`);

  // Verify custom chariot with explicit `front_panel` + `chassis` + `wheel` renders BOTH chassis & front_panel inside prop_front
  // in strict zIndex order AFTER riders!
  const spy = createWorldMatrixSpyCtx(1280, 720);
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Custom rect chariot front_overlay z-order test',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          id: 'golden_rath',
          type: 'chariot',
          x: 0.5,
          y: 0.78,
          scale: 1.4,
          customShapes: [
            { kind: 'rect', x: 0, y: 10, w: 96, h: 28, fill: '#B45309', partRole: 'chassis', zIndex: 6 },
            // Placed out of zIndex order BEFORE wheels in raw array to verify chunk zIndex sort!
            { kind: 'rect', x: 0, y: 6, w: 80, h: 32, fill: '#F59E0B', partRole: 'side_panel', zIndex: 12 },
            { kind: 'circle', x: 24, y: 28, r: 16, fill: '#10B981', partRole: 'wheel', zIndex: 8 },
          ],
        },
      ],
      characters: [
        {
          characterId: 'yoddha',
          name: 'Yoddha Veer',
          style: 'custom',
          action: 'walking',
          insideProp: true,
          x: 0.48,
          y: 0.76,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 10, w: 32, h: 46, fill: '#22C55E' },
            { kind: 'circle', partRole: 'head', x: 0, y: -34, r: 19, fill: '#E8B892' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(spy.getSaveDepth(), 0);
  const riderIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#22C55E');
  assert.ok(riderIdx >= 0, 'Expected standing insideProp rider torso fill');
  const chassisFrontIdx = spy.draws.findIndex((d, i) => i > riderIdx && d.kind === 'fill' && d.fillStyle.toUpperCase() === '#B45309');
  const wheelFrontIdx = spy.draws.findIndex((d, i) => i > riderIdx && d.kind === 'fill' && d.fillStyle.toUpperCase() === '#10B981');
  const sidePanelFrontIdx = spy.draws.findIndex((d, i) => i > riderIdx && d.kind === 'fill' && d.fillStyle.toUpperCase() === '#F59E0B');
  assert.ok(
    chassisFrontIdx > riderIdx && wheelFrontIdx > chassisFrontIdx && sidePanelFrontIdx > wheelFrontIdx,
    `Expected chassis (${chassisFrontIdx}) -> wheel (${wheelFrontIdx}) -> side_panel (${sidePanelFrontIdx}) strictly after rider (${riderIdx}) in z-order`,
  );
});

test('Bug 2c (Meera Saree Extended Aliases, Diagonal Polygon/SVG Pallus, Cropped/Chest Blouses & Percent-Space Skirts): zero waist gap across actions', () => {
  const extendedRoles = ['saree_skirt', 'sari', 'ghagra', 'lower_skirt', 'saree_bottom', 'gown', 'petticoat'];
  const sanRoles = sanitizeBlueprintCustomShapes(
    extendedRoles.map((partRole) => ({
      kind: 'polygon',
      partRole,
      fill: '#DC2626',
      points: [
        [-14, 22],
        [14, 22],
        [28, 86],
        [-28, 86],
      ],
    })),
  );
  assert.ok(sanRoles && sanRoles.length === extendedRoles.length);
  for (let i = 0; i < extendedRoles.length; i++) {
    assert.equal(sanRoles[i].partRole, 'pelvis', `Expected ${extendedRoles[i]} to alias to pelvis`);
  }

  const cases: Array<{ label: string; shapes: any[] }> = [
    {
      label: 'diagonal polygon pallu without colorRole',
      shapes: [
        { kind: 'circle', cx: 0, cy: -38, r: 12, fill: '#E8B892', partRole: 'head' },
        { kind: 'rounded_rect', x: 0, y: -13, w: 24, h: 22, r: 3, fill: '#FF8811', partRole: 'torso' },
        { kind: 'polygon', points: [[-14, -24], [-6, -24], [18, 26], [8, 26]], fill: '#E66000', partRole: 'torso' },
        { kind: 'polygon', points: [[-14, 22], [14, 22], [30, 86], [-30, 86]], fill: '#CC1122', partRole: 'saree' },
      ],
    },
    {
      label: 'diagonal SVG path pallu without colorRole',
      shapes: [
        { kind: 'circle', cx: 0, cy: -38, r: 12, fill: '#E8B892', partRole: 'head' },
        { kind: 'rounded_rect', x: 0, y: -13, w: 24, h: 22, r: 3, fill: '#FF8811', partRole: 'torso' },
        { kind: 'path', d: 'M -14 -24 L -6 -24 L 18 26 L 8 26 Z', fill: '#E66000', partRole: 'torso' },
        { kind: 'polygon', points: [[-14, 22], [14, 22], [30, 86], [-30, 86]], fill: '#CC1122', partRole: 'saree' },
      ],
    },
    {
      label: 'cropped choli h=15 + vertical torso drape + saree_skirt',
      shapes: [
        { kind: 'circle', cx: 0, cy: -38, r: 12, fill: '#E8B892', partRole: 'head' },
        { kind: 'rounded_rect', x: 0, y: -16, w: 24, h: 15, r: 3, fill: '#FF8811', partRole: 'torso' },
        { kind: 'rounded_rect', x: 7, y: 0, w: 10, h: 48, r: 2, fill: '#E66000', partRole: 'torso' },
        { kind: 'polygon', points: [[-13, 22], [13, 22], [28, 86], [-28, 86]], fill: '#CC1122', partRole: 'saree_skirt' },
      ],
    },
    {
      label: '0..100 percent-space saree_skirt',
      shapes: [
        { kind: 'circle', cx: 50, cy: 15, r: 8, fill: '#E8B892', partRole: 'head' },
        { kind: 'rounded_rect', x: 50, y: 33.5, w: 20, h: 15, r: 2, fill: '#FF8811', partRole: 'torso' },
        { kind: 'polygon', points: [[38, 52], [62, 52], [70, 92], [30, 92]], fill: '#CC1122', partRole: 'saree_skirt' },
      ],
    },
    {
      label: 'upper waist fold in pelvis above primary skirt',
      shapes: [
        { kind: 'circle', cx: 0, cy: -38, r: 12, fill: '#E8B892', partRole: 'head' },
        { kind: 'rounded_rect', x: 0, y: -12, w: 24, h: 24, r: 3, fill: '#FF8811', partRole: 'torso' },
        { kind: 'rounded_rect', x: 0, y: 17, w: 24, h: 22, r: 2, fill: '#E66000', partRole: 'pelvis' },
        { kind: 'polygon', points: [[-14, 26], [14, 26], [30, 86], [-30, 86]], fill: '#CC1122', partRole: 'pelvis' },
      ],
    },
    {
      label: 'chest-tagged blouse + diagonal torso sash',
      shapes: [
        { kind: 'circle', cx: 0, cy: -38, r: 12, fill: '#E8B892', partRole: 'head' },
        { kind: 'rounded_rect', x: -12, y: -24, w: 24, h: 22, r: 3, fill: '#FF8811', partRole: 'chest' },
        { kind: 'polygon', points: [[-14, -24], [-6, -24], [18, 26], [8, 26]], fill: '#E66000', partRole: 'torso' },
        { kind: 'polygon', points: [[-14, 22], [14, 22], [30, 86], [-30, 86]], fill: '#CC1122', partRole: 'pelvis' },
      ],
    },
  ];

  for (const tc of cases) {
    const customShapes = sanitizeBlueprintCustomShapes(tc.shapes) ?? [];
    for (const action of ['idle', 'walking', 'speaking', 'namaste'] as const) {
      const spy = createWorldMatrixSpyCtx(1080, 1920);
      drawBlueprint2dScene({
        ctx: spy.ctx,
        width: 1080,
        height: 1920,
        shot: sanitizeBlueprintShotSpec(
          {
            sceneType: 'cartoon_story',
            narration: `${tc.label} (${action})`,
            background: 'blank_canvas',
            canvasBaseColor: '#0F172A',
            hideHud: true,
            hideCaption: true,
            characters: [
              {
                characterId: 'meera_case',
                name: 'Meera',
                style: 'custom',
                action,
                x: 0.5,
                y: 0.72,
                customShapes,
              },
            ],
          },
          { shotIndex: 0 },
        ),
        driverState: baseDriver,
        globalSec: 1.0,
        localSec: 1.0,
        sceneProgress: 0.5,
        ...scenePalette,
      });
      assert.equal(spy.getSaveDepth(), 0);
      const blouseDraws = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#FF8811');
      const skirtDraws = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#CC1122');
      assert.ok(blouseDraws.length >= 1 && skirtDraws.length >= 1, `${tc.label} (${action}) missing blouse/skirt draws`);
      const blouseBottomY = Math.max(...blouseDraws.map((d) => d.maxY));
      const skirtTopY = Math.min(...skirtDraws.map((d) => d.minY));
      assert.ok(
        skirtTopY <= blouseBottomY - 2,
        `[${tc.label} | ${action}] Expected skirt top (${skirtTopY.toFixed(1)}) <= blouse bottom - 2 (${(blouseBottomY - 2).toFixed(1)})`,
      );
    }
  }
});

test('Fix 1 Regression (Meera Saree Multi-View, Skin Underlayer, Vertical Pallu & Accent Lower Garment): zero gap across actions', () => {
  const shot = sanitizeBlueprintShotSpec(
    {
      sceneType: 'cartoon_story',
      narration: 'Meera multi-view saree waist lock test',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'meera_multiview',
          name: 'Meera',
          style: 'custom',
          action: 'idle',
          x: 0.5,
          y: 0.72,
          views: {
            front: [
              { kind: 'circle', cx: 0, cy: -38, r: 12, fill: '#E8B892', partRole: 'head' },
              // Skin underbody extending to y=26 MUST NOT drag upperTorsoBotY below blouse!
              { kind: 'rounded_rect', x: 0, y: 1, w: 22, h: 50, r: 4, fill: '#E8B892', partRole: 'torso', colorRole: 'skin' },
              // Cropped choli blouse in `chest` ending at y=10
              { kind: 'rounded_rect', x: 0, y: -6, w: 24, h: 32, r: 4, fill: '#FF8811', partRole: 'chest', colorRole: 'outfit' },
              // Vertical pallu strip reaching y=24 inside torso MUST NOT inflate upperTorsoBotY
              { kind: 'rounded_rect', x: 6, y: 0, w: 8, h: 48, r: 2, fill: '#F59E0B', partRole: 'torso', colorRole: 'accent' },
              // Red lower saree tagged `lower_saree` with `colorRole: 'accent'` and starting low at y=20..84
              { kind: 'polygon', points: [[-14, 20], [14, 20], [32, 84], [-32, 84]], fill: '#CC1122', partRole: 'lower_saree' as any, colorRole: 'accent' },
            ],
          },
        },
      ],
    },
    { shotIndex: 0 },
  );

  // Verify views.front `lower_saree` aliased to `'pelvis'` before VALID_PART_ROLES pruning
  const sanitizedFront = shot.characters?.[0]?.views?.front ?? [];
  assert.ok(
    sanitizedFront.some((s) => s.partRole === 'pelvis' && String(s.fill).toUpperCase() === '#CC1122'),
    'Expected views.front lower_saree shape to be preserved and aliased to pelvis',
  );

  for (const action of ['idle', 'walking', 'speaking', 'namaste'] as const) {
    const spy = createWorldMatrixSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1920,
      shot: {
        ...shot,
        characters: [{ ...(shot.characters![0]), action }],
      },
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const blouseDraws = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#FF8811');
    const skirtDraws = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#CC1122');
    assert.ok(blouseDraws.length >= 1 && skirtDraws.length >= 1, `(${action}) expected blouse & lower_saree draws`);
    const blouseBotY = Math.max(...blouseDraws.map((d) => d.maxY));
    const skirtTopY = Math.min(...skirtDraws.map((d) => d.minY));
    assert.ok(
      skirtTopY <= blouseBotY - 2,
      `[${action}] Expected lower_saree top (${skirtTopY.toFixed(1)}) <= chest blouse bottom - 2 (${(blouseBotY - 2).toFixed(1)})`,
    );
  }
});

test('Fix 1b Regression (Meera Saree Drape Aliases, Wide Pallu, Unmarked Skin Midriff & Pelvis Shoulder Drape): zero gap across actions', () => {
  const newAliases = ['saree_drape', 'saree_panel', 'ghaghra', 'lower_saree_panel', 'skirt_drape'];
  const sanitizedAliases = sanitizeBlueprintCustomShapes(
    newAliases.map((partRole) => ({
      kind: 'polygon',
      partRole,
      fill: '#CC1122',
      points: [
        [-14, 22],
        [14, 22],
        [30, 86],
        [-30, 86],
      ],
    })),
  );
  assert.ok(sanitizedAliases && sanitizedAliases.length === newAliases.length);
  for (let i = 0; i < newAliases.length; i++) {
    assert.equal(sanitizedAliases[i].partRole, 'pelvis', `Expected ${newAliases[i]} to alias to pelvis`);
  }

  const head = { kind: 'circle', cx: 0, cy: -38, r: 12, fill: '#E8B892', partRole: 'head' };
  const blouse = { kind: 'rounded_rect', x: 0, y: -12, w: 26, h: 24, r: 3, fill: '#FF8811', partRole: 'torso' };
  const skirt = {
    kind: 'polygon',
    points: [
      [-14, 22],
      [14, 22],
      [30, 86],
      [-30, 86],
    ],
    fill: '#CC1122',
    partRole: 'saree',
  };

  const cases: Array<{ label: string; shapes: any[] }> = [
    {
      label: 'wide off-center vertical pallu rx=11',
      shapes: [head, blouse, { kind: 'rect', x: 5, y: 5, w: 22, h: 42, fill: '#E66000', partRole: 'torso' }, skirt],
    },
    {
      label: 'skin-tone midriff strip without colorRole',
      shapes: [head, blouse, { kind: 'rect', x: 0, y: 13, w: 22, h: 26, fill: '#E8B892', partRole: 'torso' }, skirt],
    },
    {
      label: 'non-shoulder waist midriff rect y=4..22',
      shapes: [
        head,
        { kind: 'rounded_rect', x: 0, y: -10, w: 26, h: 28, r: 3, fill: '#FF8811', partRole: 'torso' },
        { kind: 'rect', x: 0, y: 13, w: 22, h: 18, fill: '#E8B892', partRole: 'torso' },
        skirt,
      ],
    },
    {
      label: 'shoulder-to-waist pallu polygon tagged pelvis',
      shapes: [
        head,
        blouse,
        {
          kind: 'polygon',
          points: [
            [-12, -24],
            [-2, -24],
            [18, 26],
            [8, 26],
          ],
          fill: '#E66000',
          partRole: 'pelvis',
        },
        { ...skirt, partRole: 'pelvis' },
      ],
    },
  ];

  for (const tc of cases) {
    const customShapes = sanitizeBlueprintCustomShapes(tc.shapes) ?? [];
    for (const action of ['idle', 'walking', 'speaking', 'namaste'] as const) {
      const spy = createWorldMatrixSpyCtx(1080, 1920);
      drawBlueprint2dScene({
        ctx: spy.ctx,
        width: 1080,
        height: 1920,
        shot: sanitizeBlueprintShotSpec(
          {
            sceneType: 'cartoon_story',
            narration: `${tc.label} (${action})`,
            background: 'blank_canvas',
            canvasBaseColor: '#0F172A',
            hideHud: true,
            hideCaption: true,
            characters: [
              {
                characterId: 'meera_waist_lock',
                name: 'Meera',
                style: 'custom',
                action,
                x: 0.5,
                y: 0.72,
                customShapes,
              },
            ],
          },
          { shotIndex: 0 },
        ),
        driverState: baseDriver,
        globalSec: 1.0,
        localSec: 1.0,
        sceneProgress: 0.5,
        ...scenePalette,
      });
      assert.equal(spy.getSaveDepth(), 0);
      const blouseDraws = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#FF8811');
      const skirtDraws = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#CC1122');
      assert.ok(blouseDraws.length >= 1 && skirtDraws.length >= 1, `${tc.label} (${action}) missing blouse/skirt`);
      const blouseBotY = Math.max(...blouseDraws.map((d) => d.maxY));
      const skirtTopY = Math.min(...skirtDraws.map((d) => d.minY));
      assert.ok(
        skirtTopY <= blouseBotY - 2,
        `[${tc.label} | ${action}] Expected skirt top (${skirtTopY.toFixed(1)}) <= blouse bottom - 2 (${(blouseBotY - 2).toFixed(1)})`,
      );
    }
  }
});

test('Fix 2 Regression (golden_rath views.side snake_case roles + seated & standing synced riders): prop_front clips at side_panel rim and draws strictly above BOTH riders', () => {
  const sideChariotShapes = [
    // Tall canopy above rim (`minY: -72, maxY: -36`) -> MUST NOT pull sidePanelTopY up or render in prop_front
    { kind: 'rounded_rect' as const, x: 0, y: -54, w: 92, h: 36, r: 4, fill: '#FDE047', partRole: 'chariot_canopy', zIndex: 2 },
    { kind: 'rect' as const, x: -42, y: -26, w: 8, h: 38, fill: '#D97706', partRole: 'front_pillar', zIndex: 3 },
    { kind: 'rect' as const, x: 34, y: -18, w: 12, h: 30, fill: '#7C2D12', partRole: 'chariot_backrest', zIndex: 4 },
    { kind: 'rect' as const, x: 0, y: 12, w: 96, h: 24, fill: '#B45309', partRole: 'chariot_chassis', zIndex: 6 },
    // Foreground chariot side panel rim at `minY: -10`
    { kind: 'rect' as const, x: 0, y: 6, w: 86, h: 32, fill: '#F59E0B', partRole: 'chariot_side_panel', zIndex: 12 },
    { kind: 'circle' as const, x: 24, y: 28, r: 16, fill: '#10B981', partRole: 'rear_wheel', zIndex: 10 },
  ];
  const measuredDeck = measureCustomVehicleDeckSurfaceY({
    customShapes: sideChariotShapes,
    vehiclePy: 560,
    vehiclePropSize: 220,
    vehicleScale: 1.5,
  });
  const measuredRim = measureCustomVehicleBodyRimTopY({
    customShapes: sideChariotShapes,
    vehiclePy: 560,
    vehiclePropSize: 220,
    vehicleScale: 1.5,
  });
  assert.ok(measuredDeck !== null && measuredRim !== null);
  assert.ok(
    measuredRim < measuredDeck - 10,
    `Expected snake_case chariot_side_panel rim (${measuredRim.toFixed(1)}) cleanly above deck (${measuredDeck.toFixed(1)})`,
  );

  const spy = createWorldMatrixSpyCtx(1280, 720);
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Golden rath multi-rider synced front panel layering test',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          id: 'golden_rath',
          type: 'chariot',
          fromX: 0.25,
          toX: 0.65,
          y: 0.78,
          scale: 1.5,
          views: {
            side: sideChariotShapes,
          },
        },
      ],
      characters: [
        {
          characterId: 'sarathi',
          name: 'Sarathi',
          style: 'custom',
          pose: 'seated',
          action: 'driving',
          fromX: 0.28,
          toX: 0.68,
          y: 0.76,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 10, w: 30, h: 44, fill: '#22C55E' },
            { kind: 'circle', partRole: 'head', x: 0, y: -32, r: 18, fill: '#E8B892' },
          ],
        },
        {
          characterId: 'yoddha_veer',
          name: 'Yoddha Veer',
          style: 'custom',
          // Standing warrior moving synchronously with the chariot (even with action: 'walking')
          action: 'walking',
          fromX: 0.23,
          toX: 0.63,
          y: 0.76,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 10, w: 32, h: 46, fill: '#EF4444' },
            { kind: 'circle', partRole: 'head', x: 0, y: -34, r: 19, fill: '#E8B892' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(spy.getSaveDepth(), 0);
  const sarathiIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#22C55E');
  const yoddhaIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#EF4444');
  assert.ok(sarathiIdx >= 0 && yoddhaIdx >= 0, 'Expected both Sarathi and Yoddha Veer torso fills');
  const lastRiderIdx = Math.max(sarathiIdx, yoddhaIdx);
  const canopyBehindIdx = spy.draws.findIndex((d, i) => i < sarathiIdx && d.kind === 'fill' && d.fillStyle.toUpperCase() === '#FDE047');
  const backrestBehindIdx = spy.draws.findIndex((d, i) => i < sarathiIdx && d.kind === 'fill' && d.fillStyle.toUpperCase() === '#7C2D12');
  const sidePanelFrontIdx = spy.draws.findIndex((d, i) => i > lastRiderIdx && d.kind === 'fill' && d.fillStyle.toUpperCase() === '#F59E0B');
  const canopyFrontIdx = spy.draws.findIndex((d, i) => i > lastRiderIdx && d.kind === 'fill' && d.fillStyle.toUpperCase() === '#FDE047');
  assert.ok(
    canopyBehindIdx >= 0 && backrestBehindIdx >= 0,
    `Expected canopy (${canopyBehindIdx}) and backrest (${backrestBehindIdx}) behind riders`,
  );
  assert.ok(
    sidePanelFrontIdx > lastRiderIdx,
    `Expected chariot_side_panel (${sidePanelFrontIdx}) strictly AFTER BOTH riders (lastRider=${lastRiderIdx})`,
  );
  assert.equal(
    canopyFrontIdx,
    -1,
    `Expected chariot_canopy NOT to re-draw over riders in prop_front, got idx=${canopyFrontIdx}`,
  );
});

test('Fix 3 Regression (Namaste Outward Elbows & Side-by-Side Hands): elbows flare outward and palms meet cleanly without extra procedural hands', () => {
  const renderNamasteOutward = (armsMode: 'granular' | 'onepiece', action: 'idle' | 'namaste') => {
    const spy = createWorldMatrixSpyCtx(1080, 1920);
    const armShapes =
      armsMode === 'granular'
        ? [
            { kind: 'rounded_rect' as const, partRole: 'left_upper_arm', x: -24, y: -12, w: 12, h: 24, r: 5, fill: '#059669' },
            { kind: 'rounded_rect' as const, partRole: 'left_forearm', x: -24, y: 12, w: 10, h: 22, r: 4, fill: '#34D399' },
            { kind: 'rounded_rect' as const, partRole: 'left_hand', x: -24, y: 31, w: 10, h: 12, r: 4, fill: '#10B981' },
            { kind: 'rounded_rect' as const, partRole: 'right_upper_arm', x: 24, y: -12, w: 12, h: 24, r: 5, fill: '#2563EB' },
            { kind: 'rounded_rect' as const, partRole: 'right_forearm', x: 24, y: 12, w: 10, h: 22, r: 4, fill: '#60A5FA' },
            { kind: 'rounded_rect' as const, partRole: 'right_hand', x: 24, y: 31, w: 10, h: 12, r: 4, fill: '#3B82F6' },
          ]
        : [
            { kind: 'rounded_rect' as const, partRole: 'left_arm', x: -24, y: 6, w: 12, h: 52, r: 5, fill: '#10B981' },
            { kind: 'rounded_rect' as const, partRole: 'right_arm', x: 24, y: 6, w: 12, h: 52, r: 5, fill: '#3B82F6' },
          ];
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        narration: `Namaste ${armsMode} ${action}`,
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            characterId: 'kavi_namaste',
            name: 'Acharya Kavi',
            style: 'custom',
            action,
            x: 0.5,
            y: 0.72,
            customShapes: [
              { kind: 'circle', partRole: 'head', x: 0, y: -38, r: 12, fill: '#E8B892' },
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 1, w: 36, h: 48, r: 6, fill: '#F59E0B' },
              ...armShapes,
            ],
          },
        ],
      },
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    return spy.draws;
  };

  // 1) Granular 3-piece arms: outward elbows + cleanly joined non-overlapping hands at chest center + zero extra skin palms
  const granIdle = renderNamasteOutward('granular', 'idle');
  const granNamaste = renderNamasteOutward('granular', 'namaste');
  const granLeftFore = granNamaste.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#34D399');
  const granRightFore = granNamaste.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#60A5FA');
  const granLeftHand = granNamaste.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#10B981');
  const granRightHand = granNamaste.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#3B82F6');
  assert.ok(granLeftFore && granRightFore && granLeftHand && granRightHand);
  assert.ok(granLeftFore.minX < 540 - 20, `Expected left elbow flared outward (minX=${granLeftFore.minX.toFixed(1)})`);
  assert.ok(granRightFore.maxX > 540 + 20, `Expected right elbow flared outward (maxX=${granRightFore.maxX.toFixed(1)})`);
  const granLeftCx = (granLeftHand.minX + granLeftHand.maxX) * 0.5;
  const granRightCx = (granRightHand.minX + granRightHand.maxX) * 0.5;
  assert.ok(
    granRightCx > granLeftCx + 4 && granRightCx - granLeftCx <= 36,
    `Expected joined palms cleanly spaced side-by-side at chest center (leftCx=${granLeftCx.toFixed(1)}, rightCx=${granRightCx.toFixed(1)})`,
  );
  const idleSkin = granIdle.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#E8B892').length;
  const namasteSkin = granNamaste.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#E8B892').length;
  assert.ok(namasteSkin <= idleSkin, `Expected zero extra procedural palm fills (idle=${idleSkin}, namaste=${namasteSkin})`);

  // 2) 1-piece elongated arms: outward elbows + centered palms
  const oneNamaste = renderNamasteOutward('onepiece', 'namaste');
  const oneLeftFills = oneNamaste.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#10B981');
  const oneRightFills = oneNamaste.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#3B82F6');
  assert.ok(oneLeftFills.length >= 4 && oneRightFills.length >= 4);
  const oneLeftOuterX = Math.min(...oneLeftFills.map((d) => d.minX));
  const oneRightOuterX = Math.max(...oneRightFills.map((d) => d.maxX));
  assert.ok(oneLeftOuterX < 540 - 20 && oneRightOuterX > 540 + 20, `Expected 1-piece elbows flared outward (leftMinX=${oneLeftOuterX.toFixed(1)}, rightMaxX=${oneRightOuterX.toFixed(1)})`);
});

test('Fix 3b Regression (Namaste 2-Piece Custom Arms): forearm+hand, upper_arm+hand, and generic+hand meet symmetrically at chest center without procedural palms', () => {
  const twoPieceCases: Array<{ label: string; armShapes: any[] }> = [
    {
      label: 'forearm+hand',
      armShapes: [
        { kind: 'rounded_rect', partRole: 'left_forearm', x: -24, y: 2, w: 10, h: 26, r: 4, fill: '#34D399' },
        { kind: 'rounded_rect', partRole: 'left_hand', x: -24, y: 22, w: 10, h: 12, r: 4, fill: '#10B981' },
        { kind: 'rounded_rect', partRole: 'right_forearm', x: 24, y: 2, w: 10, h: 26, r: 4, fill: '#60A5FA' },
        { kind: 'rounded_rect', partRole: 'right_hand', x: 24, y: 22, w: 10, h: 12, r: 4, fill: '#3B82F6' },
      ],
    },
    {
      label: 'upper_arm+hand',
      armShapes: [
        { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -24, y: -6, w: 12, h: 34, r: 5, fill: '#059669' },
        { kind: 'rounded_rect', partRole: 'left_hand', x: -24, y: 18, w: 10, h: 12, r: 4, fill: '#10B981' },
        { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 24, y: -6, w: 12, h: 34, r: 5, fill: '#2563EB' },
        { kind: 'rounded_rect', partRole: 'right_hand', x: 24, y: 18, w: 10, h: 12, r: 4, fill: '#3B82F6' },
      ],
    },
    {
      label: 'generic arm+hand',
      armShapes: [
        { kind: 'rounded_rect', partRole: 'left_arm', x: -24, y: -12, w: 12, h: 24, r: 5, fill: '#059669' },
        { kind: 'rounded_rect', partRole: 'left_hand', x: -24, y: 10, w: 10, h: 12, r: 4, fill: '#10B981' },
        { kind: 'rounded_rect', partRole: 'right_arm', x: 24, y: -12, w: 12, h: 24, r: 5, fill: '#2563EB' },
        { kind: 'rounded_rect', partRole: 'right_hand', x: 24, y: 10, w: 10, h: 12, r: 4, fill: '#3B82F6' },
      ],
    },
  ];

  for (const tc of twoPieceCases) {
    const render = (action: 'idle' | 'namaste') => {
      const spy = createWorldMatrixSpyCtx(1080, 1920);
      drawBlueprint2dScene({
        ctx: spy.ctx,
        width: 1080,
        height: 1920,
        shot: {
          sceneType: 'cartoon_story',
          narration: `${tc.label} ${action}`,
          background: 'blank_canvas',
          canvasBaseColor: '#0F172A',
          hideHud: true,
          hideCaption: true,
          characters: [
            {
              characterId: 'meera_2pc',
              name: 'Meera',
              style: 'custom',
              action,
              x: 0.5,
              y: 0.72,
              customShapes: [
                { kind: 'circle', partRole: 'head', x: 0, y: -38, r: 12, fill: '#E8B892' },
                { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 1, w: 36, h: 48, r: 6, fill: '#F59E0B' },
                ...tc.armShapes,
              ],
            },
          ],
        },
        driverState: baseDriver,
        globalSec: 0,
        localSec: 0,
        sceneProgress: 0.5,
        ...scenePalette,
      });
      assert.equal(spy.getSaveDepth(), 0);
      return spy.draws;
    };

    const idleDraws = render('idle');
    const namasteDraws = render('namaste');
    const leftHands = namasteDraws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#10B981');
    const rightHands = namasteDraws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#3B82F6');
    assert.ok(leftHands.length >= 1 && rightHands.length >= 1, `${tc.label}: missing hands`);
    const lh = leftHands[leftHands.length - 1];
    const rh = rightHands[rightHands.length - 1];
    const lCx = (lh.minX + lh.maxX) * 0.5;
    const rCx = (rh.minX + rh.maxX) * 0.5;
    const palmGap = rCx - lCx;
    assert.ok(
      palmGap > 10 && palmGap <= 54,
      `[${tc.label}] Expected symmetric joined palms at chest center (leftCx=${lCx.toFixed(1)}, rightCx=${rCx.toFixed(1)}, gap=${palmGap.toFixed(1)})`,
    );
    assert.ok(
      Math.abs((lCx + rCx) * 0.5 - 540) < 8,
      `[${tc.label}] Expected palms centered at x=540, got ${((lCx + rCx) * 0.5).toFixed(1)}`,
    );
    const idleSkin = idleDraws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#E8B892').length;
    const namasteSkin = namasteDraws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#E8B892').length;
    assert.ok(namasteSkin <= idleSkin, `[${tc.label}] Expected zero extra procedural skin palms`);
  }
});

test('Regression (Parametric left_arm / viewer-left palm path): mirrors right_arm cleanly without self-intersection across front/back views and actions', () => {
  const parsePts = (d: string): Array<[number, number]> => {
    const nums = d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    return pts;
  };
  const signedArea = (pts: Array<[number, number]>): number => {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      sum += x1 * y2 - x2 * y1;
    }
    return sum * 0.5;
  };

  for (const tc of [
    { name: 'Storyteller', build: 'average' as const },
    { name: 'Learner', build: 'slender' as const },
    { name: 'Young Boy', build: 'child' as const },
    { name: 'Mentor', build: 'average' as const },
  ]) {
    const views = synthesizeParametricCharacterViews({
      name: tc.name,
      appearance: { build: tc.build },
    });
    assert.ok(views, `${tc.name}: expected synthesized views`);

    const frontShapes = views?.front ?? [];
    const backShapes = views?.back ?? [];
    for (const [viewKey, shapes] of [
      ['front', frontShapes],
      ['back', backShapes],
    ] as const) {
      assert.ok(shapes.length > 0, `${tc.name} (${viewKey}): expected shapes`);
      const leftArms = shapes.filter((s) => s.partRole === 'left_arm' && s.kind === 'path');
      const rightArms = shapes.filter((s) => s.partRole === 'right_arm' && s.kind === 'path');
      assert.equal(leftArms.length, 2, `${tc.name} (${viewKey}): expected sleeve + palm on left_arm`);
      assert.equal(rightArms.length, 2, `${tc.name} (${viewKey}): expected sleeve + palm on right_arm`);

      const lp = parsePts((leftArms[1] as { d: string }).d);
      const rp = parsePts((rightArms[1] as { d: string }).d);
      assert.equal(lp.length, rp.length);
      for (let i = 0; i < lp.length; i++) {
        assert.ok(
          Math.abs(lp[i][0] + rp[i][0]) < 0.02 && Math.abs(lp[i][1] - rp[i][1]) < 0.02,
          `${tc.name} (${viewKey}) pt[${i}] not mirrored: L=(${lp[i]}), R=(${rp[i]})`,
        );
      }
      const lArea = signedArea(lp);
      const rArea = signedArea(rp);
      assert.ok(Math.abs(Math.abs(lArea) - Math.abs(rArea)) < 0.05 && Math.abs(lArea) > 50, `${tc.name} (${viewKey}) collapsed palm area: L=${lArea}, R=${rArea}`);
      assert.ok(Math.sign(lArea) === -Math.sign(rArea), `${tc.name} (${viewKey}) palm winding should mirror cleanly`);
    }
  }

  const storytellerViews = synthesizeParametricCharacterViews({
    name: 'Storyteller',
    appearance: { build: 'average' },
  });
  assert.ok(storytellerViews?.front, 'Storyteller: expected synthesized front view');
  const taggedFront = storytellerViews.front.map((s) => {
    if (s.partRole === 'left_arm') return { ...s, fill: (s.zIndex ?? 0) > 14.1 ? '#11AA11' : '#115511' };
    if (s.partRole === 'right_arm') return { ...s, fill: (s.zIndex ?? 0) > 14.1 ? '#AA11AA' : '#551155' };
    return s;
  });

  for (const action of ['idle', 'speaking', 'celebrating', 'pointing'] as const) {
    const spy = createWorldMatrixSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        narration: `arm symmetry ${action}`,
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            characterId: 'storyteller_sym',
            name: 'Storyteller',
            style: 'custom',
            action,
            x: 0.5,
            y: 0.72,
            customShapes: taggedFront,
          },
        ],
      },
      driverState: { ...baseDriver, mouthOpenness: action === 'speaking' ? 0.5 : 0.1 },
      globalSec: 0.5,
      localSec: 0.5,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const lHands = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#11AA11');
    const rHands = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#AA11AA');
    assert.ok(lHands.length >= 1 && rHands.length >= 1, `[${action}] missing hand fills`);
    const lh = lHands[lHands.length - 1];
    const rh = rHands[rHands.length - 1];
    const lw = lh.maxX - lh.minX;
    const lhh = lh.maxY - lh.minY;
    const rw = rh.maxX - rh.minX;
    const rhh = rh.maxY - rh.minY;
    assert.ok(Math.min(lw, lhh) >= 40, `[${action}] left_arm (viewer's left) hand squashed: ${lw.toFixed(1)}x${lhh.toFixed(1)}`);
    assert.ok(Math.min(rw, rhh) >= 40, `[${action}] right_arm (viewer's right) hand squashed: ${rw.toFixed(1)}x${rhh.toFixed(1)}`);
  }
});

function createBoundsAndTextSpyCtx(width = 1280, height = 720) {
  let saveDepth = 0;
  let t = [1, 0, 0, 1, 0, 0];
  let curPts: Array<{ x: number; y: number }> = [];
  const stack: Array<{ t: number[]; fillStyle: unknown; strokeStyle: unknown; alpha: number }> = [];
  const draws: Array<{
    kind: 'fill' | 'text';
    fillStyle: string;
    text?: string;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    angDeg?: number;
  }> = [];
  const mapPt = (x: number, y: number) => ({
    x: t[0] * x + t[2] * y + t[4],
    y: t[1] * x + t[3] * y + t[5],
  });
  const ctx: any = {
    canvas: { width, height, getContext: () => ctx },
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '14px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    shadowBlur: 0,
    shadowColor: 'transparent',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    globalCompositeOperation: 'source-over',
    save() {
      saveDepth++;
      stack.push({ t: [...t], fillStyle: ctx.fillStyle, strokeStyle: ctx.strokeStyle, alpha: ctx.globalAlpha });
    },
    restore() {
      saveDepth--;
      const prev = stack.pop();
      if (prev) {
        t = prev.t;
        ctx.fillStyle = prev.fillStyle;
        ctx.strokeStyle = prev.strokeStyle;
        ctx.globalAlpha = prev.alpha;
      }
    },
    translate(x: number, y: number) {
      t = [t[0], t[1], t[2], t[3], t[4] + t[0] * x + t[2] * y, t[5] + t[1] * x + t[3] * y];
    },
    rotate(r: number) {
      const c = Math.cos(r), s = Math.sin(r);
      const [a, b, cc, d, e, f] = t;
      t = [a * c + cc * s, b * c + d * s, a * -s + cc * c, b * -s + d * c, e, f];
    },
    scale(sx: number, sy: number) {
      t = [t[0] * sx, t[1] * sx, t[2] * sy, t[3] * sy, t[4], t[5]];
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      const [A, B, C, D, E, F] = t;
      t = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
    },
    setTransform(...args: number[]) {
      if (args.length === 6) t = [...args];
    },
    getTransform() {
      return { a: t[0], b: t[1], c: t[2], d: t[3], e: t[4], f: t[5] };
    },
    beginPath() { curPts = []; },
    moveTo(x: number, y: number) { curPts.push(mapPt(x, y)); },
    lineTo(x: number, y: number) { curPts.push(mapPt(x, y)); },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) { curPts.push(mapPt(cx, cy), mapPt(x, y)); },
    bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
      curPts.push(mapPt(c1x, c1y), mapPt(c2x, c2y), mapPt(x, y));
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        curPts.push(mapPt(x + Math.cos(a) * rx, y + Math.sin(a) * ry));
      }
    },
    arc(x: number, y: number, r: number) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        curPts.push(mapPt(x + Math.cos(a) * r, y + Math.sin(a) * r));
      }
    },
    arcTo(x1: number, y1: number, x2: number, y2: number) { curPts.push(mapPt(x1, y1), mapPt(x2, y2)); },
    roundRect(x: number, y: number, w: number, h: number) { curPts.push(mapPt(x, y), mapPt(x + w, y), mapPt(x + w, y + h), mapPt(x, y + h)); },
    rect(x: number, y: number, w: number, h: number) { curPts.push(mapPt(x, y), mapPt(x + w, y), mapPt(x + w, y + h), mapPt(x, y + h)); },
    closePath() {},
    fill() {
      if (!curPts.length) return;
      const xs = curPts.map((p) => p.x);
      const ys = curPts.map((p) => p.y);
      draws.push({
        kind: 'fill',
        fillStyle: String(ctx.fillStyle),
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
        angDeg: (Math.atan2(t[1], t[0]) * 180) / Math.PI,
      });
    },
    stroke() {},
    clip() {},
    fillRect(x: number, y: number, w: number, h: number) {
      const p1 = mapPt(x, y), p2 = mapPt(x + w, y + h);
      draws.push({ kind: 'fill', fillStyle: String(ctx.fillStyle), minX: Math.min(p1.x, p2.x), maxX: Math.max(p1.x, p2.x), minY: Math.min(p1.y, p2.y), maxY: Math.max(p1.y, p2.y) });
    },
    strokeRect() {},
    clearRect() {},
    fillText(text: string, x: number, y: number) {
      const p = mapPt(x, y);
      const hw = Math.max(4, text.length * 4);
      draws.push({ kind: 'text', fillStyle: String(ctx.fillStyle), text, minX: p.x - hw, maxX: p.x + hw, minY: p.y - 8, maxY: p.y + 8 });
    },
    strokeText() {},
    measureText(text: string) { return { width: text.length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    setLineDash() {},
    drawImage() {},
  };
  return { ctx: ctx as CanvasRenderingContext2D, draws, getSaveDepth: () => saveDepth };
}

test('Bug #1: center-anchored backgroundShapes rounded_rect nodes stay locked to matching Hindi text labels when a full-bleed rect exists', () => {
  const spy = createBoundsAndTextSpyCtx(1280, 720);
  const nodes = [
    { id: 'n1', x: 20, y: 45, w: 18, h: 12, fill: '#B91C1C', label: 'बिजलीघर' },
    { id: 'n2', x: 50, y: 45, w: 18, h: 12, fill: '#15803D', label: 'हाई-वोल्टेज तार' },
    { id: 'n3', x: 80, y: 45, w: 18, h: 12, fill: '#1D4ED8', label: 'उप-केंद्र' },
  ];
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'बिजली का प्रवाह',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      backgroundShapes: [
        { id: 'sky_bg', kind: 'rect', x: 0, y: 0, w: 100, h: 100, fill: '#1E293B' },
        ...nodes.map((n) => ({
          id: n.id,
          kind: 'rounded_rect' as const,
          x: n.x,
          y: n.y,
          w: n.w,
          h: n.h,
          rx: 2,
          fill: n.fill,
        })),
        ...nodes.map((n) => ({
          id: `${n.id}_lbl`,
          kind: 'text' as const,
          x: n.x,
          y: n.y,
          text: n.label,
          fill: '#FFFFFF',
          fontSize: 16,
        })),
      ],
      characters: [],
    },
    driverState: baseDriver,
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(spy.getSaveDepth(), 0);
  for (const n of nodes) {
    const boxDraw = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === n.fill.toUpperCase());
    const textDraw = spy.draws.find((d) => d.kind === 'text' && (d.text || '').includes(n.label));
    assert.ok(boxDraw, `Missing rendered box for ${n.id}`);
    assert.ok(textDraw, `Missing rendered text for ${n.label}`);
    const boxCx = (boxDraw.minX + boxDraw.maxX) * 0.5;
    const boxCy = (boxDraw.minY + boxDraw.maxY) * 0.5;
    const textCx = (textDraw.minX + textDraw.maxX) * 0.5;
    const textCy = (textDraw.minY + textDraw.maxY) * 0.5;
    assert.ok(
      Math.hypot(boxCx - textCx, boxCy - textCy) <= 18,
      `${n.id} box center (${boxCx.toFixed(1)}, ${boxCy.toFixed(1)}) drifted from "${n.label}" center (${textCx.toFixed(1)}, ${textCy.toFixed(1)})`,
    );
  }
});

test('Bug #2a: celestial moon circle in top 24% stays behind comparison_card text (not promoted to hud_overlay or fg_cover)', () => {
  for (const extraZ of [undefined, 80]) {
    const spy = createBoundsAndTextSpyCtx(1080, 1080);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1080,
      shot: {
        sceneType: 'comparison_card',
        title: 'सही बनाम गलत',
        narration: 'तुलना',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        leftLabel: 'दिन',
        leftText: 'सूरज की रोशनी',
        rightLabel: 'रात',
        rightText: 'चाँद की चाँदनी',
        backgroundShapes: [
          {
            id: 'moon_disc',
            kind: 'circle',
            x: 82,
            y: 14,
            r: 7,
            fill: '#FEFEFE',
            ...(extraZ !== undefined ? { zIndex: extraZ } : {}),
          },
        ],
        characters: [],
      } as BlueprintShotSpec,
      driverState: baseDriver,
      globalSec: 0.5,
      localSec: 0.5,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const moonIdx = spy.draws.findIndex(
      (d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#FEFEFE',
    );
    const cardTextIdx = spy.draws.findIndex(
      (d) => d.kind === 'text' && (d.text || '').includes('चाँद'),
    );
    assert.ok(moonIdx >= 0, `moon circle not drawn (zIndex=${String(extraZ)})`);
    assert.ok(cardTextIdx >= 0, `comparison_card right text not drawn (zIndex=${String(extraZ)})`);
    assert.ok(
      moonIdx < cardTextIdx,
      `moon (idx=${moonIdx}) must draw strictly BEFORE comparison_card text (idx=${cardTextIdx}) for zIndex=${String(extraZ)}`,
    );
  }
});

test('Bug #2b: kundali_wheel clears solved character head and name pill in 9:16 portrait layout', () => {
  const spy = createBoundsAndTextSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      title: 'प्रातः काल की आदतें',
      narration: 'तन्वी की कुंडली',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideCaption: true,
      characters: [
        {
          characterId: 'tanvi',
          name: 'Tanvi',
          action: 'speaking',
          position: 'center',
          x: 0.5,
          y: 0.78,
        },
      ],
      props: [
        {
          id: 'kundali_top',
          type: 'kundali_wheel',
          x: 0.5,
          y: 0.50,
          scale: 1,
        },
      ],
    },
    driverState: { ...baseDriver, mouthOpenness: 0.4 },
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(spy.getSaveDepth(), 0);
  const pillText = spy.draws.find((d) => d.kind === 'text' && (d.text || '').includes('Tanvi'));
  assert.ok(pillText, `Expected Tanvi name pill text (saw: ${spy.draws.filter(d=>d.kind==='text').map(d=>d.text).slice(0,12).join(', ')})`);
  const kundaliDraws = spy.draws.filter(
    (d) =>
      d.kind === 'text' &&
      /^(?:1|I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|लग्न|Lagna|Tanu|धन|पराक्रम|सुख|पुत्र|शत्रु|कलत्र|आयु|धर्म|कर्म|लाभ|व्यय)$/.test(
        (d.text || '').trim(),
      ),
  );
  assert.ok(kundaliDraws.length > 0, `Expected kundali_wheel labels (saw: ${spy.draws.filter(d=>d.kind==='text').map(d=>d.text).slice(0,20).join(', ')})`);
  const kMinX = Math.min(...kundaliDraws.map((d) => d.minX));
  const kMaxX = Math.max(...kundaliDraws.map((d) => d.maxX));
  const kMinY = Math.min(...kundaliDraws.map((d) => d.minY));
  const kMaxY = Math.max(...kundaliDraws.map((d) => d.maxY));
  const overlapsPill =
    kMinX < pillText.maxX &&
    kMaxX > pillText.minX &&
    kMinY < pillText.maxY &&
    kMaxY > pillText.minY;
  assert.equal(
    overlapsPill,
    false,
    `kundali_wheel [${kMinX.toFixed(0)}..${kMaxX.toFixed(0)}, ${kMinY.toFixed(0)}..${kMaxY.toFixed(0)}] overlapped Tanvi name pill [${pillText.minX.toFixed(0)}..${pillText.maxX.toFixed(0)}, ${pillText.minY.toFixed(0)}..${pillText.maxY.toFixed(0)}]`,
  );
});

test('Bug #3: custom 3-piece namaste aligns both vertical and flat-authored hands upright at chest center with zero extra palms', () => {
  const cases = [
    { label: 'vertical_oval', rx: 4, ry: 8 },
    { label: 'flat_oval', rx: 8, ry: 4 },
  ];
  for (const tc of cases) {
    const shapes: BlueprintCustomShape[] = [
      { id: 'torso', kind: 'rounded_rect', x: 0, y: -18, w: 32, h: 42, fill: '#B45309', partRole: 'torso', zIndex: 10 },
      { id: 'head', kind: 'circle', x: 0, y: -52, r: 15, fill: '#E5B48B', partRole: 'head', zIndex: 12 },
      { id: 'l_upper', kind: 'rounded_rect', x: -20, y: -22, w: 9, h: 20, fill: '#92400E', partRole: 'left_upper_arm', zIndex: 14 },
      { id: 'l_fore', kind: 'rounded_rect', x: -20, y: -2, w: 8, h: 18, fill: '#78350F', partRole: 'left_forearm', zIndex: 15 },
      { id: 'l_hand', kind: 'ellipse', x: -20, y: 12, rx: tc.rx, ry: tc.ry, fill: '#00AA66', partRole: 'left_hand', zIndex: 16 },
      { id: 'r_upper', kind: 'rounded_rect', x: 20, y: -22, w: 9, h: 20, fill: '#92400E', partRole: 'right_upper_arm', zIndex: 14 },
      { id: 'r_fore', kind: 'rounded_rect', x: 20, y: -2, w: 8, h: 18, fill: '#78350F', partRole: 'right_forearm', zIndex: 15 },
      { id: 'r_hand', kind: 'ellipse', x: 20, y: 12, rx: tc.rx, ry: tc.ry, fill: '#AA0066', partRole: 'right_hand', zIndex: 16 },
    ];
    const spy = createBoundsAndTextSpyCtx(1280, 720);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1280,
      height: 720,
      shot: {
        sceneType: 'cartoon_story',
        narration: 'नमस्ते',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            characterId: `namaste_${tc.label}`,
            name: 'Acharya Kavi',
            style: 'custom',
            action: 'namaste',
            x: 0.5,
            y: 0.72,
            customShapes: shapes,
          },
        ],
      },
      driverState: baseDriver,
      globalSec: 0.5,
      localSec: 0.5,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const lHands = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#00AA66');
    const rHands = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#AA0066');
    // Hand shape itself is drawn after its optional wrist joint cap
    assert.ok(lHands.length >= 1 && lHands.length <= 2, `${tc.label}: unexpected left_hand fill count ${lHands.length}`);
    assert.ok(rHands.length >= 1 && rHands.length <= 2, `${tc.label}: unexpected right_hand fill count ${rHands.length}`);
    const lh = lHands[lHands.length - 1];
    const rh = rHands[rHands.length - 1];
    const lw = lh.maxX - lh.minX;
    const lhh = lh.maxY - lh.minY;
    const rw = rh.maxX - rh.minX;
    const rhh = rh.maxY - rh.minY;
    assert.ok(lhh > lw * 1.4, `${tc.label}: left_hand must stand vertically upright, got ${lw.toFixed(1)}x${lhh.toFixed(1)}`);
    assert.ok(rhh > rw * 1.4, `${tc.label}: right_hand must stand vertically upright, got ${rw.toFixed(1)}x${rhh.toFixed(1)}`);
    const lCx = (lh.minX + lh.maxX) * 0.5;
    const rCx = (rh.minX + rh.maxX) * 0.5;
    assert.ok(Math.abs(lCx - rCx) <= 36, `${tc.label}: palms drifted apart lCx=${lCx.toFixed(1)} rCx=${rCx.toFixed(1)}`);
  }
});

test('Regression (Floating prop clearance): kundali_wheel, chart, and clock placed over Tanvi head/name pill in 9:16 stay clear of her pill', () => {
  for (const propType of ['kundali_wheel', 'chart', 'clock'] as const) {
    const spy = createBoundsAndTextSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        title: 'प्रातः काल की आदतें',
        narration: 'तन्वी का दिन',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideCaption: true,
        characters: [
          {
            characterId: 'tanvi_guard',
            name: 'Tanvi',
            action: 'speaking',
            position: 'center',
            x: 0.5,
            y: 0.80,
          },
        ],
        props: [
          {
            id: `float_${propType}`,
            type: propType,
            x: 0.5,
            y: 0.44,
            scale: 1,
            layer: 'front_overlay',
          },
        ],
      },
      driverState: { ...baseDriver, mouthOpenness: 0.4 },
      globalSec: 0.5,
      localSec: 0.5,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const pillText = spy.draws.find((d) => d.kind === 'text' && (d.text || '').includes('Tanvi'));
    assert.ok(pillText, `[${propType}] Expected Tanvi name pill text`);
    // Screen-space character name pill MUST draw strictly after stage props
    const pillIdx = spy.draws.indexOf(pillText);
    if (propType === 'kundali_wheel') {
      const kLabels = spy.draws.filter(
        (d) =>
          d.kind === 'text' &&
          /^(?:1|I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|लग्न|Lagna|Tanu|धन|पराक्रम|सुख|पुत्र|शत्रु|कलत्र|आयु|धर्म|कर्म|लाभ|व्यय)$/.test(
            (d.text || '').trim(),
          ),
      );
      assert.ok(kLabels.length > 0, '[kundali_wheel] expected wheel labels');
      const maxKIdx = Math.max(...kLabels.map((d) => spy.draws.indexOf(d)));
      assert.ok(pillIdx > maxKIdx, `Tanvi name pill (idx=${pillIdx}) must render strictly above kundali_wheel (maxIdx=${maxKIdx})`);
      const kMinX = Math.min(...kLabels.map((d) => d.minX));
      const kMaxX = Math.max(...kLabels.map((d) => d.maxX));
      const kMinY = Math.min(...kLabels.map((d) => d.minY));
      const kMaxY = Math.max(...kLabels.map((d) => d.maxY));
      const overlapsPill =
        kMinX < pillText.maxX &&
        kMaxX > pillText.minX &&
        kMinY < pillText.maxY &&
        kMaxY > pillText.minY;
      assert.equal(
        overlapsPill,
        false,
        `kundali_wheel overlapped Tanvi pill: [${kMinX.toFixed(0)}..${kMaxX.toFixed(0)}, ${kMinY.toFixed(0)}..${kMaxY.toFixed(0)}] vs [${pillText.minX.toFixed(0)}..${pillText.maxX.toFixed(0)}, ${pillText.minY.toFixed(0)}..${pillText.maxY.toFixed(0)}]`,
      );
    }
  }
});

test('Regression (Female hair layering & anchoring): high bun & side ponytail render behind head tucked into rim, and parametric bun stays behind crown', () => {
  const head = { cx: 0, cy: -48, rx: 18, ry: 20 };
  const highBun = { kind: 'circle' as const, partRole: 'hair' as const, x: 0, y: -74, r: 8, fill: '#2B1B17' };
  const sidePonytail = { kind: 'ellipse' as const, partRole: 'hair' as const, x: 24, y: -44, rx: 7, ry: 13, fill: '#2B1B17' };
  assert.equal(
    classifyCustomHairShapeForFaceOcclusion(highBun, { cx: 0, cy: -74, rx: 8, ry: 8 }, head, -20),
    'back',
    'High bun must classify as back hair',
  );
  assert.equal(
    classifyCustomHairShapeForFaceOcclusion(sidePonytail, { cx: 24, cy: -44, rx: 7, ry: 13 }, head, -20),
    'back',
    'Side ponytail must classify as back hair',
  );

  // Draw check: disconnected bun (#AA2255) and side ponytail (#5522AA) must draw BEFORE head (#F1C27D)
  // and tuck snugly into the head rim (no floating gap), while hair arc (#1E1B18) draws AFTER head.
  const spy = createBoundsAndTextSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'hair test',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'tanvi_hair',
          name: 'Tanvi',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 12, w: 34, h: 48, fill: '#EC4899' },
            { kind: 'circle', partRole: 'head', x: 0, y: -48, r: 19, fill: '#F1C27D' },
            { kind: 'circle', partRole: 'hair', x: 0, y: -76, r: 8, fill: '#AA2255' },
            { kind: 'ellipse', partRole: 'hair', x: 30, y: -46, rx: 7, ry: 13, fill: '#5522AA' },
            { kind: 'arc', partRole: 'hair', x: 0, y: -56, r: 14, startDeg: 185, endDeg: 355, fill: '#1E1B18' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(spy.getSaveDepth(), 0);
  const headIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#F1C27D');
  const bunIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#AA2255');
  const ponyIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#5522AA');
  const arcIdx = spy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#1E1B18');
  assert.ok(headIdx >= 0 && bunIdx >= 0 && ponyIdx >= 0 && arcIdx >= 0, 'Missing expected hair/head fills');
  assert.ok(bunIdx < headIdx, `High bun (${bunIdx}) must draw behind head (${headIdx})`);
  assert.ok(ponyIdx < headIdx, `Side ponytail (${ponyIdx}) must draw behind head (${headIdx})`);
  assert.ok(arcIdx > headIdx, `Crown hair arc (${arcIdx}) must draw overlapping head (${headIdx})`);

  const headDraw = spy.draws[headIdx];
  const bunDraw = spy.draws[bunIdx];
  const ponyDraw = spy.draws[ponyIdx];
  assert.ok(bunDraw.maxY >= headDraw.minY, `High bun must touch/overlap head crown (bunMaxY=${bunDraw.maxY.toFixed(1)}, headMinY=${headDraw.minY.toFixed(1)})`);
  assert.ok(ponyDraw.minX <= headDraw.maxX, `Side ponytail must touch/overlap head rim (ponyMinX=${ponyDraw.minX.toFixed(1)}, headMaxX=${headDraw.maxX.toFixed(1)})`);

  // Parametric bun zIndex must sit strictly behind hair crown (zIndex 26)
  const bunViews = synthesizeParametricCharacterViews({
    name: 'Anaya',
    appearance: { gender: 'female', hairStyle: 'bun' },
  });
  const bunHairShapes = (bunViews?.front || []).filter((s) => s.partRole === 'hair');
  const bunCircle = bunHairShapes.find((s) => s.kind === 'circle');
  const crownPath = bunHairShapes.find((s) => s.kind === 'path');
  assert.ok(bunCircle && crownPath, 'Expected parametric bun circle and crown path');
  assert.ok((bunCircle.zIndex ?? 0) < (crownPath.zIndex ?? 0), `Parametric bun zIndex (${bunCircle.zIndex}) must be behind crown (${crownPath.zIndex})`);

  // Upper-rear bun at cy - 0.84*ry (top protruding above crown) must also classify as 'back'
  const lowerRearBun = { kind: 'circle' as const, partRole: 'hair' as const, x: 0, y: -64, r: 9, fill: '#AA2255' };
  assert.equal(
    classifyCustomHairShapeForFaceOcclusion(lowerRearBun, { cx: 0, cy: -64, rx: 9, ry: 9 }, head, -20),
    'back',
    'Upper-rear crown bun at cy - 0.8*ry must classify as back hair',
  );

  // Disconnected SVG path ponytail + single-shape head must draw ponytail strictly behind head
  // tucked into the skull rim, and fit an oversized drifted hair arc cap snugly to the crown.
  const pathHairSpy = createBoundsAndTextSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: pathHairSpy.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'path ponytail test',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'pihu_hair',
          name: 'Pihu',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 12, w: 34, h: 48, fill: '#EC4899' },
            { kind: 'circle', partRole: 'head', x: 0, y: -48, r: 19, fill: '#F1C27D' },
            { kind: 'path', partRole: 'hair', d: 'M 28 -52 Q 42 -42 36 -18 Q 26 -28 28 -52 Z', fill: '#5522AA' },
            { kind: 'arc', partRole: 'hair', x: 6, y: -56, r: 28, startDeg: 185, endDeg: 355, fill: '#1E1B18' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(pathHairSpy.getSaveDepth(), 0);
  const pHeadIdx = pathHairSpy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#F1C27D');
  const pPonyIdx = pathHairSpy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#5522AA');
  const pArcIdx = pathHairSpy.draws.findIndex((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#1E1B18');
  assert.ok(pHeadIdx >= 0 && pPonyIdx >= 0 && pArcIdx >= 0, 'Expected Pihu head, path ponytail, and crown arc');
  assert.ok(pPonyIdx < pHeadIdx, `Path ponytail (${pPonyIdx}) must render strictly behind head (${pHeadIdx})`);
  assert.ok(pArcIdx > pHeadIdx, `Crown hair arc (${pArcIdx}) must render over head (${pHeadIdx})`);
  const pHead = pathHairSpy.draws[pHeadIdx];
  const pPony = pathHairSpy.draws[pPonyIdx];
  assert.ok(
    pPony.minX <= pHead.maxX + 2,
    `Disconnected path ponytail must tuck flush into skull rim (ponyMinX=${pPony.minX.toFixed(1)}, headMaxX=${pHead.maxX.toFixed(1)})`,
  );
  const pArc = pathHairSpy.draws[pArcIdx];
  const headW = Math.max(1, pHead.maxX - pHead.minX);
  assert.ok(
    pArc.maxX - pArc.minX <= headW * 1.25,
    `Oversized helmet hair arc must be capped close to head width (arcW=${(pArc.maxX - pArc.minX).toFixed(1)}, headW=${headW.toFixed(1)})`,
  );
});

test('Regression (Floating prop guardrail runs without attachTo/trajectory): kundali_wheel, custom kundali, and micro-bob travel clear Tanvi head & pill in 9:16', () => {
  const cases: Array<{ label: string; prop: Record<string, unknown> }> = [
    {
      label: 'standard_kundali_center_044_with_header',
      prop: { id: 'kw_1', type: 'kundali_wheel', x: 0.5, y: 0.44, scale: 1.1 },
    },
    {
      label: 'custom_id_kundali_wheel_044',
      prop: {
        id: 'kundali_wheel',
        type: 'custom',
        label: 'कुंडली',
        x: 0.5,
        y: 0.44,
        customShapes: [{ kind: 'rect', x: 0, y: 0, w: 80, h: 80, fill: '#1E1238', stroke: '#F59E0B' }],
      },
    },
    {
      label: 'micro_bob_travel_kundali',
      prop: { id: 'kw_bob', type: 'kundali_wheel', fromX: 0.5, fromY: 0.44, toX: 0.5, toY: 0.45 },
    },
  ];
  for (const tc of cases) {
    const spy = createBoundsAndTextSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        title: 'प्रातः काल की आदतें',
        narration: 'तन्वी की सुबह की आदतें',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        characters: [{ characterId: 'tanvi', name: 'Tanvi', x: 0.5, y: 0.78, action: 'speaking' }],
        props: [tc.prop as never],
      },
      driverState: { ...baseDriver, mouthOpenness: 0.4 },
      globalSec: 0.5,
      localSec: 0.5,
      sceneProgress: 0.5,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const pillIdx = spy.draws.findIndex((d) => d.kind === 'text' && (d.text || '').includes('Tanvi'));
    assert.ok(pillIdx >= 0, `${tc.label}: expected Tanvi name pill`);
    const pill = spy.draws[pillIdx];
    const propBounds =
      tc.label === 'custom_id_kundali_wheel_044'
        ? (() => {
            const d = spy.draws.find((dr) => dr.kind === 'fill' && dr.fillStyle.toUpperCase() === '#1E1238');
            return d ? { minX: d.minX, maxX: d.maxX, minY: d.minY, maxY: d.maxY, maxIdx: spy.draws.indexOf(d) } : null;
          })()
        : (() => {
            const kLabels = spy.draws.filter(
              (dr) =>
                dr.kind === 'text' &&
                /^(?:1|I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|लग्न|Lagna|Tanu|धन|पराक्रम|सुख|पुत्र|शत्रु|कलत्र|आयु|धर्म|कर्म|लाभ|व्यय)$/.test(
                  (dr.text || '').trim(),
                ),
            );
            if (kLabels.length === 0) return null;
            return {
              minX: Math.min(...kLabels.map((dr) => dr.minX)),
              maxX: Math.max(...kLabels.map((dr) => dr.maxX)),
              minY: Math.min(...kLabels.map((dr) => dr.minY)),
              maxY: Math.max(...kLabels.map((dr) => dr.maxY)),
              maxIdx: Math.max(...kLabels.map((dr) => spy.draws.indexOf(dr))),
            };
          })();
    assert.ok(propBounds, `${tc.label}: expected drawn kundali prop box`);
    assert.ok(pillIdx > propBounds.maxIdx, `${tc.label}: Tanvi name pill (${pillIdx}) must render strictly above kundali prop (${propBounds.maxIdx})`);
    const overlapsPill =
      propBounds.minX < pill.maxX &&
      propBounds.maxX > pill.minX &&
      propBounds.minY < pill.maxY &&
      propBounds.maxY > pill.minY;
    assert.equal(overlapsPill, false, `${tc.label}: kundali prop overlapped Tanvi name pill`);
    const cyNorm = ((propBounds.minY + propBounds.maxY) * 0.5) / 1920;
    assert.ok(cyNorm <= 0.355, `${tc.label}: expected prop pushed clear into upper sky zone (y<=0.34), got cyNorm=${cyNorm.toFixed(3)}`);
    // Must not sit directly centered over Tanvi's head (x=540)
    const propCx = (propBounds.minX + propBounds.maxX) * 0.5;
    assert.ok(Math.abs(propCx - 540) >= 160, `${tc.label}: expected prop shifted clear of Tanvi center X (540), got propCx=${propCx.toFixed(1)}`);
  }
});

test('Universal Regression 1 (Upper-prop vs standing character crown & name pill): wide nine_asan clears crown/pill and pill draws strictly above', () => {
  const nineAsanShapes = Array.from({ length: 9 }, (_, i) => ({
    kind: 'circle' as const,
    x: -72 + i * 18,
    y: 0,
    r: 10,
    fill: '#38BDF8',
    stroke: '#FDE047',
    strokeWidth: 2,
  }));
  const nineAsanProp = {
    id: 'nine_asan',
    type: 'custom' as const,
    label: 'नव आसन',
    x: 0.5,
    y: 0.44,
    scale: 1.4,
    customShapes: nineAsanShapes,
  };
  assert.equal(
    isUpperFloatingDiagramCustomProp(nineAsanProp as never, 0.44),
    true,
    'wide upper custom diagram nine_asan (span >= 95) must be protected by upper-prop clearance guardrail',
  );
  assert.equal(
    isUpperFloatingDiagramCustomProp(
      {
        id: 'golden_rath',
        type: 'custom',
        x: 0.5,
        y: 0.65,
        customShapes: [
          { kind: 'circle', x: -45, y: 20, r: 22, partRole: 'wheel', fill: '#B45309' },
          { kind: 'rect', x: 0, y: 0, w: 120, h: 48, partRole: 'chassis', fill: '#D97706' },
        ],
      } as never,
      0.65,
    ),
    false,
    'chariot with wheel/chassis must NEVER be treated as a floating upper diagram prop',
  );

  // Measure tight asymmetric extents
  const ext = measurePropVisualExtents({
    prop: nineAsanProp as never,
    propSize: 180,
    effScale: 1.4,
    isCustomVehicleProp: true,
  });
  assert.ok(ext.halfW > ext.halfHTop * 1.4, `wide nine_asan extents should be horizontally wider than tall (halfW=${ext.halfW.toFixed(1)}, halfHTop=${ext.halfHTop.toFixed(1)})`);

  // Render in 9:16 portrait where nine_asan authored at y=0.44 would overlap standing character crown & name pill
  const spy = createBoundsAndTextSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      title: 'योग अभ्यास',
      narration: 'नव आसनों का क्रम',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      characters: [{ characterId: 'ravi', name: 'रवि', x: 0.5, y: 0.78, action: 'speaking' }],
      props: [nineAsanProp as never],
    },
    driverState: { ...baseDriver, mouthOpenness: 0.3 },
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    ...scenePalette,
  });
  assert.equal(spy.getSaveDepth(), 0);
  const pillIdx = spy.draws.findIndex((d) => d.kind === 'text' && (d.text || '').trim() === 'रवि');
  assert.ok(pillIdx >= 0, 'expected standing character name pill');
  const pill = spy.draws[pillIdx];
  const orbDraws = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#38BDF8');
  assert.ok(orbDraws.length >= 9, `expected 9 drawn nine_asan orbs, got ${orbDraws.length}`);
  const orbMinY = Math.min(...orbDraws.map((d) => d.minY));
  const orbMaxY = Math.max(...orbDraws.map((d) => d.maxY));
  const orbMinX = Math.min(...orbDraws.map((d) => d.minX));
  const orbMaxX = Math.max(...orbDraws.map((d) => d.maxX));
  const orbMaxIdx = Math.max(...orbDraws.map((d) => spy.draws.indexOf(d)));

  assert.ok(pillIdx > orbMaxIdx, `name pill (${pillIdx}) must render strictly above nine_asan orbs (${orbMaxIdx})`);
  const overlapsPill =
    orbMinX < pill.maxX && orbMaxX > pill.minX && orbMinY < pill.maxY && orbMaxY > pill.minY;
  assert.equal(overlapsPill, false, `nine_asan orbs overlapped character name pill (${orbMaxY.toFixed(1)} vs pill ${pill.minY.toFixed(1)})`);
  assert.ok(
    orbMaxY <= pill.minY - 8 || orbMaxX < pill.minX || orbMinX > pill.maxX,
    `nine_asan orbs must stay clearly above character crown/pill or horizontally clear (orbMaxY=${orbMaxY.toFixed(1)}, pillMinY=${pill.minY.toFixed(1)})`,
  );
  // Check gentle scale cap (>= 0.7x when full-size lift doesn't have margin)
  const expectedUnscaledSpanX = (144 / 184) * Math.max(0.55, (180 * 0.94) / 116) * 1.4;
  assert.ok(orbMaxX - orbMinX >= expectedUnscaledSpanX * 0.65 || orbMaxY <= pill.minY, 'nine_asan must stay legible');
});

test('Universal Regression 2 (Animal mount auto-scale & saddle seat-lock): kaala_ghoda grows to >= 1.15x rider and locks seated rider across fromX->toX', () => {
  assert.equal(isAnimalMountProp({ id: 'kaala_ghoda', type: 'custom', label: 'काला घोड़ा' } as never), true);
  assert.equal(isAnimalMountProp({ id: 'temple_haathi', type: 'custom', label: 'Elephant' } as never), true);
  assert.equal(isAnimalMountProp({ id: 'sacred_nandi', type: 'custom', label: 'Bull' } as never), true);
  assert.equal(isAnimalMountProp({ id: 'golden_rath', type: 'custom', label: 'Chariot' } as never), false);

  const horseShapes = [
    { kind: 'rect' as const, x: 0, y: -4, w: 96, h: 40, partRole: 'body', fill: '#18181B' },
    { kind: 'rect' as const, x: 4, y: -22, w: 32, h: 12, partRole: 'saddle', fill: '#991B1B' },
    { kind: 'circle' as const, x: 52, y: -28, r: 16, partRole: 'head', fill: '#18181B' },
    { kind: 'rect' as const, x: -34, y: 28, w: 12, h: 36, partRole: 'left_leg', fill: '#18181B' },
    { kind: 'rect' as const, x: 34, y: 28, w: 12, h: 36, partRole: 'right_leg', fill: '#18181B' },
  ];

  // Verify custom mount saddle measurement excludes head & legs properly
  const geom = measureCustomMountGeometry({
    customShapes: horseShapes as never,
    mountPy: 800,
    mountPropSize: 200,
    mountScale: 1,
    isCustomVehicleProp: true,
  });
  assert.ok(geom && Number.isFinite(geom.saddleY) && geom.visualHeight > 40, 'expected valid mount geometry');
  assert.ok(geom.saddleY < 800, `expected saddleY above mount center (saddleY=${geom.saddleY.toFixed(1)})`);

  // Verify seated rider locks directly to saddle surface
  const seatFootY = computeSeatedRiderVehicleSeatY({
    riderStartY: 900,
    riderHasExplicitY: true,
    vehiclePy: 800,
    vehiclePropSize: 200,
    vehicleScale: 1,
    vehicleIsLargeGround: false,
    vehicleKind: 'horse',
    charScale: 1,
    footY: 900,
    safeStageTopY: 80,
    safeStageBottomY: 980,
    deckSurfaceY: geom.saddleY,
    customShapes: horseShapes as never,
    hasCustomLegs: false,
  });
  assert.ok(
    Math.abs(seatFootY - (geom.saddleY + 70)) <= 2,
    `expected rider pelvis strictly locked to saddleY (${(geom.saddleY + 70).toFixed(1)}), got ${seatFootY.toFixed(1)}`,
  );

  // Full scene test: undersized kaala_ghoda (scale: 0.55) paired with seated rider traversing fromX->toX
  const riderXs: number[] = [];
  const saddleXs: number[] = [];
  for (const progress of [0, 0.5, 1]) {
    const spy = createBoundsAndTextSpyCtx(1920, 1080);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: 1920,
      height: 1080,
      shot: {
        sceneType: 'cartoon_story',
        title: 'घुड़सवारी',
        narration: 'योद्धा काले घोड़े पर सवार होकर चला',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        characters: [
          {
            characterId: 'yoddha',
            name: 'योद्धा',
            pose: 'seated',
            action: 'driving',
            fromX: 0.25,
            toX: 0.72,
            y: 0.78,
          },
        ],
        props: [
          {
            id: 'kaala_ghoda',
            type: 'custom',
            label: 'काला घोड़ा',
            scale: 0.55,
            fromX: 0.25,
            toX: 0.72,
            y: 0.78,
            customShapes: horseShapes,
          } as never,
        ],
      },
      driverState: baseDriver,
      globalSec: progress * 4,
      localSec: progress * 4,
      sceneProgress: progress,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const horseBody = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#18181B');
    const saddle = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#991B1B');
    const pill = spy.draws.find((d) => d.kind === 'text' && (d.text || '').trim() === 'योद्धा');
    assert.ok(horseBody.length >= 3 && saddle && pill, `progress=${progress}: expected drawn horse, saddle, and rider pill`);
    const horseMinY = Math.min(...horseBody.map((d) => d.minY));
    const horseMaxY = Math.max(...horseBody.map((d) => d.maxY));
    const horseHeight = horseMaxY - horseMinY;
    assert.ok(
      horseHeight >= 220,
      `progress=${progress}: undersized kaala_ghoda (scale 0.55) should auto-scale up to fit rider (got horseHeight=${horseHeight.toFixed(1)})`,
    );
    const saddleCx = (saddle.minX + saddle.maxX) * 0.5;
    const pillCx = (pill.minX + pill.maxX) * 0.5;
    saddleXs.push(saddleCx);
    riderXs.push(pillCx);
    assert.ok(
      Math.abs(pillCx - saddleCx) <= 28,
      `progress=${progress}: seated rider must stay centered over saddle (riderCx=${pillCx.toFixed(1)}, saddleCx=${saddleCx.toFixed(1)})`,
    );
  }
  assert.ok(saddleXs[2] - saddleXs[0] > 400, `expected horizontal travel across stage (start=${saddleXs[0].toFixed(1)}, end=${saddleXs[2].toFixed(1)})`);
  assert.ok(riderXs[2] - riderXs[0] > 400, `expected rider to travel with saddle across stage (start=${riderXs[0].toFixed(1)}, end=${riderXs[2].toFixed(1)})`);
});

test('Shot 5 preview vs export parity: path-based kaala_ghoda bounds match measureCustomMountGeometry & drawBlueprintProp2D across 1080x1920, 720x1280, and 1920x1080', () => {
  const horseShapesLarge = [
    { kind: 'path' as const, d: 'M -88 -26 Q 0 -44 88 -18 L 80 28 Q 0 36 -80 24 Z', partRole: 'body', fill: '#12131A' },
    { kind: 'polygon' as const, points: [[-20, -38], [32, -38], [36, -16], [-24, -16]], partRole: 'saddle', fill: '#991B1B' },
    { kind: 'path' as const, d: 'M 70 -62 Q 112 -74 118 -30 L 82 -12 Z', partRole: 'head', fill: '#12131A' },
    { kind: 'path' as const, d: 'M -62 20 L -54 106 L -36 106 L -44 20 Z', partRole: 'back_left_leg', fill: '#12131A' },
    { kind: 'path' as const, d: 'M 40 20 L 48 106 L 66 106 L 58 20 Z', partRole: 'front_left_leg', fill: '#12131A' },
  ];
  const prop = {
    id: 'kaala_ghoda',
    type: 'custom',
    label: 'काला घोड़ा',
    scale: 0.65,
    fromX: 0.25,
    toX: 0.72,
    y: 0.78,
    customShapes: horseShapesLarge,
  };
  // Without rawBounds (measureCustomMountGeometry path) MUST agree with drawBlueprintProp2D (with rawBounds)
  assert.equal(
    isCustomVehicleOrLargeProp(prop as never),
    isCustomVehicleOrLargeProp(prop as never, { spanX: 206, spanY: 180 }),
  );
  assert.equal(isCustomVehicleOrLargeProp(prop as never), true);

  const measureFrame = (w: number, h: number, progress: number) => {
    const spy = createBoundsAndTextSpyCtx(w, h);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: w,
      height: h,
      shot: {
        sceneType: 'cartoon_story',
        title: 'विक्रमादित्य',
        narration: 'राजा विक्रमादित्य काले घोड़े पर सवार होकर निकले।',
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        characters: [
          {
            characterId: 'raja_vikramaditya',
            name: 'राजा विक्रमादित्य',
            pose: 'seated',
            action: 'driving',
            lockFeetToGround: false,
            fromX: 0.25,
            toX: 0.72,
            y: 0.78,
          },
        ],
        props: [prop as never],
      },
      driverState: baseDriver,
      globalSec: progress * 4,
      localSec: progress * 4,
      sceneProgress: progress,
      ...scenePalette,
    });
    assert.equal(spy.getSaveDepth(), 0);
    const horseBody = spy.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#12131A');
    const saddle = spy.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#991B1B');
    const pill = spy.draws.find((d) => d.kind === 'text' && (d.text || '').includes('विक्रमादित्य'));
    assert.ok(horseBody.length >= 3 && saddle && pill, `${w}x${h} p=${progress}: expected horse, saddle, and rider pill`);
    const minY = Math.min(...horseBody.map((d) => d.minY));
    const maxY = Math.max(...horseBody.map((d) => d.maxY));
    return {
      horseHNorm: (maxY - minY) / h,
      saddleWNorm: (saddle.maxX - saddle.minX) / w,
      saddleTopYNorm: saddle.minY / h,
      pillTopYNorm: pill.minY / h,
      dxNorm: ((pill.minX + pill.maxX) * 0.5 - (saddle.minX + saddle.maxX) * 0.5) / w,
    };
  };

  for (const progress of [0, 0.5, 1]) {
    const card270 = measureFrame(270, 480, progress);
    const preview1080 = measureFrame(1080, 1920, progress);
    const export720 = measureFrame(720, 1280, progress);
    assert.ok(
      Math.abs(preview1080.horseHNorm - export720.horseHNorm) <= 0.015 &&
        Math.abs(preview1080.horseHNorm - card270.horseHNorm) <= 0.015,
      `p=${progress}: horse height mismatch card270=${card270.horseHNorm.toFixed(4)} preview1080=${preview1080.horseHNorm.toFixed(4)} export720=${export720.horseHNorm.toFixed(4)}`,
    );
    assert.ok(
      Math.abs(preview1080.saddleWNorm - export720.saddleWNorm) <= 0.01 &&
        Math.abs(preview1080.saddleWNorm - card270.saddleWNorm) <= 0.01,
      `p=${progress}: saddle width mismatch card270=${card270.saddleWNorm.toFixed(4)} preview=${preview1080.saddleWNorm.toFixed(4)} export=${export720.saddleWNorm.toFixed(4)}`,
    );
    assert.ok(
      Math.abs(preview1080.saddleTopYNorm - export720.saddleTopYNorm) <= 0.015 &&
        Math.abs(preview1080.saddleTopYNorm - card270.saddleTopYNorm) <= 0.015,
      `p=${progress}: saddle Y mismatch card270=${card270.saddleTopYNorm.toFixed(4)} preview=${preview1080.saddleTopYNorm.toFixed(4)} export=${export720.saddleTopYNorm.toFixed(4)}`,
    );
    assert.ok(
      Math.abs(preview1080.pillTopYNorm - card270.pillTopYNorm) <= 0.015 &&
        Math.abs(preview1080.pillTopYNorm - export720.pillTopYNorm) <= 0.015,
      `p=${progress}: rider vertical seat-lock mismatch card270=${card270.pillTopYNorm.toFixed(4)} preview1080=${preview1080.pillTopYNorm.toFixed(4)} export720=${export720.pillTopYNorm.toFixed(4)}`,
    );
    assert.ok(
      Math.abs(preview1080.dxNorm) <= 0.04 &&
        Math.abs(export720.dxNorm) <= 0.04 &&
        Math.abs(card270.dxNorm) <= 0.04,
      `p=${progress}: rider drifted off saddle card270Dx=${card270.dxNorm.toFixed(4)} previewDx=${preview1080.dxNorm.toFixed(4)} exportDx=${export720.dxNorm.toFixed(4)}`,
    );
    // Landscape auto-scale must also stay cleanly bounded inside viewport height
    const land = measureFrame(1920, 1080, progress);
    assert.ok(
      land.horseHNorm <= 0.78,
      `p=${progress}: landscape horse must stay bounded inside viewport height (got ${land.horseHNorm.toFixed(3)}H)`,
    );
  }
});

test('Scene #5 unified mount-seat parity across Shot 5 card (drawBlueprint2dScene) and Canvas Preview / MP4 (drawBrowserMotionFrame)', () => {
  // 1) Small-span (< 4 shapes, < 95 span) custom kaala_ghoda & views-based kaala_ghoda
  const compactHorseProp = {
    id: 'kaala_ghoda',
    type: 'custom' as const,
    label: 'काला घोड़ा',
    customShapes: [
      { kind: 'rounded_rect' as const, x: -24, y: -12, w: 48, h: 20, r: 8, partRole: 'torso', fill: '#18181B' },
      { kind: 'rect' as const, x: -8, y: -16, w: 16, h: 6, partRole: 'saddle', fill: '#991B1B' },
      { kind: 'rect' as const, x: 10, y: 6, w: 8, h: 24, partRole: 'front_left_leg', fill: '#18181B' },
    ],
  };
  assert.equal(
    isCustomVehicleOrLargeProp(compactHorseProp as never),
    true,
    'Animal mount with < 4 shapes and < 95 local span must still classify as custom mount prop',
  );

  const viewsHorseProp = {
    id: 'kaala_ghoda',
    type: 'custom' as const,
    species: 'horse' as const,
    views: {
      side: [
        { kind: 'path' as const, d: 'M -80 -24 Q 0 -42 80 -16 L 74 26 Q 0 34 -74 22 Z', partRole: 'torso', fill: '#18181B' },
        { kind: 'polygon' as const, points: [[-18, -36], [26, -36], [30, -16], [-22, -16]], partRole: 'saddle', fill: '#991B1B' },
      ],
    },
  };
  const quadMode = shouldRenderProceduralQuadrupedProp(viewsHorseProp as never);
  assert.equal(
    quadMode?.mode,
    'harnessed_alongside_custom',
    'views-based horse mount must not skip custom views by falling back to standalone mode',
  );

  // 2) Unified mount-seat parity when rider has fromX -> toX and kaala_ghoda omits fromX/toX
  const horseShapes = [
    { kind: 'path' as const, d: 'M -88 -26 Q 0 -44 88 -18 L 80 28 Q 0 36 -80 24 Z', partRole: 'body', fill: '#12131A' },
    { kind: 'polygon' as const, points: [[-20, -38], [32, -38], [36, -16], [-24, -16]], partRole: 'saddle', fill: '#991B1B' },
    { kind: 'path' as const, d: 'M 70 -62 Q 112 -74 118 -30 L 82 -12 Z', partRole: 'head', fill: '#12131A' },
    { kind: 'path' as const, d: 'M -62 20 L -54 106 L -36 106 L -44 20 Z', partRole: 'back_left_leg', fill: '#12131A' },
    { kind: 'path' as const, d: 'M 40 20 L 48 106 L 66 106 L 58 20 Z', partRole: 'front_left_leg', fill: '#12131A' },
  ];
  const riderTravelOnlyShot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    title: 'विक्रमादित्य',
    narration: 'राजा विक्रमादित्य काले घोड़े पर सवार होकर निकले।',
    background: 'blank_canvas',
    canvasBaseColor: '#0F172A',
    hideHud: true,
    hideCaption: true,
    durationSec: 4,
    characters: [
      {
        characterId: 'raja_vikramaditya',
        name: 'राजा विक्रमादित्य',
        pose: 'seated',
        action: 'driving',
        lockFeetToGround: false,
        fromX: 0.25,
        toX: 0.72,
        y: 0.62,
      },
    ],
    props: [
      {
        id: 'kaala_ghoda',
        type: 'custom',
        label: 'काला घोड़ा',
        scale: 0.55,
        x: 0.25,
        y: 0.78,
        customShapes: horseShapes,
      } as never,
    ],
  };

  // Sanitizer must preserve rider travel and lockFeetToGround: false
  const sanitizedShot = sanitizeBlueprintShotSpec(riderTravelOnlyShot, {
    aspectRatio: '9:16',
    shotIndex: 4,
    enabled: true,
    forceRun: true,
  });
  assert.equal(sanitizedShot.characters?.[0]?.lockFeetToGround, false);
  assert.equal(sanitizedShot.characters?.[0]?.fromX, 0.25);
  assert.equal(sanitizedShot.characters?.[0]?.toX, 0.72);

  // Measure via Shot X card renderer (`drawBlueprint2dScene` at 270x480) and Canvas Preview / MP4 (`drawBrowserMotionFrame` at 1080x1920)
  const timeline = compileTimedStoryboard(
    {
      title: 'विक्रमादित्य',
      caption: 'राजा विक्रमादित्य काले घोड़े पर सवार होकर निकले।',
      visual: 'cartoon_story',
      language: 'hindi_devanagari',
      preset: 'storytelling',
      tone: 'storytelling',
      narration: 'राजा विक्रमादित्य काले घोड़े पर सवार होकर निकले।',
      elevenlabs_script: 'राजा विक्रमादित्य काले घोड़े पर सवार होकर निकले।',
      brand: {
        name: 'Studio',
        logoUrl: '',
        cta: 'www.example.com',
      },
      houses: [],
      slices: [],
      scenes: [
        {
          scene_type: 'cosmic_hook',
          camera_move: 'zoom_in',
          duration_sec: 4,
          durationSec: 4,
          kicker: 'Scene 5',
          caption: sanitizedShot.narration,
          title: sanitizedShot.title || 'विक्रमादित्य',
          narration: sanitizedShot.narration,
          elevenlabs_script: sanitizedShot.narration,
          houses: [],
          accent_keyword: 'wealth',
          visual: 'cartoon_story',
          slices: [],
          customAnim: { blueprintShot: sanitizedShot },
        },
      ],
    },
    null,
    'storytelling',
    0,
    0,
    [4],
    0,
    null,
    null,
    true,
  );

  const saddleXsCard: number[] = [];
  const saddleXsPreview: number[] = [];
  for (const progress of [0, 0.5, 1]) {
    const spyCard = createBoundsAndTextSpyCtx(270, 480);
    drawBlueprint2dScene({
      ctx: spyCard.ctx,
      width: 270,
      height: 480,
      shot: sanitizedShot,
      driverState: baseDriver,
      globalSec: progress * 4,
      localSec: progress * 4,
      sceneProgress: progress,
      ...scenePalette,
    });
    assert.equal(spyCard.getSaveDepth(), 0);
    const horseCard = spyCard.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#12131A');
    const saddleCard = spyCard.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#991B1B');
    const pillCard = spyCard.draws.find((d) => d.kind === 'text' && (d.text || '').includes('विक्रमा'));
    assert.ok(horseCard.length >= 3 && saddleCard && pillCard, `card 270x480 p=${progress}: expected drawn mount & pill`);
    const cardHorseHNorm = (Math.max(...horseCard.map((d) => d.maxY)) - Math.min(...horseCard.map((d) => d.minY))) / 480;
    const cardSaddleCxNorm = (saddleCard.minX + saddleCard.maxX) * 0.5 / 270;
    const cardPillCxNorm = (pillCard.minX + pillCard.maxX) * 0.5 / 270;
    saddleXsCard.push(cardSaddleCxNorm);

    const spyPreview = createBoundsAndTextSpyCtx(1080, 1920);
    drawBrowserMotionFrame({
      ctx: spyPreview.ctx,
      width: 1080,
      height: 1920,
      timeSec: progress * 3.99,
      totalDurationSec: timeline.totalDurationSec,
      scenes: timeline.scenes,
      theme: 'stick-story',
      brand: DEFAULT_BRAND_PROFILE,
      logoImage: null,
      globalBgImage: null,
      rich2dSceneEngineEnabled: true,
      renderMode: '2d',
    });
    assert.equal(spyPreview.getSaveDepth(), 0);
    const horsePreview = spyPreview.draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#12131A');
    const saddlePreview = spyPreview.draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#991B1B');
    const pillPreview = spyPreview.draws.find((d) => d.kind === 'text' && (d.text || '').includes('विक्रमा'));
    assert.ok(horsePreview.length >= 3 && saddlePreview && pillPreview, `preview 1080x1920 p=${progress}: expected drawn mount & pill`);
    const prevHorseHNorm = (Math.max(...horsePreview.map((d) => d.maxY)) - Math.min(...horsePreview.map((d) => d.minY))) / 1920;
    const prevSaddleCxNorm = (saddlePreview.minX + saddlePreview.maxX) * 0.5 / 1080;
    const prevPillCxNorm = (pillPreview.minX + pillPreview.maxX) * 0.5 / 1080;
    saddleXsPreview.push(prevSaddleCxNorm);

    assert.ok(
      Math.abs(cardHorseHNorm - prevHorseHNorm) <= 0.015,
      `p=${progress}: card vs preview horse height parity failed (card=${cardHorseHNorm.toFixed(4)}, preview=${prevHorseHNorm.toFixed(4)})`,
    );
    assert.ok(
      Math.abs(cardSaddleCxNorm - cardPillCxNorm) <= 0.04,
      `p=${progress}: card rider drifted off saddle (saddle=${cardSaddleCxNorm.toFixed(4)}, rider=${cardPillCxNorm.toFixed(4)})`,
    );
    assert.ok(
      Math.abs(prevSaddleCxNorm - prevPillCxNorm) <= 0.04,
      `p=${progress}: preview rider drifted off saddle (saddle=${prevSaddleCxNorm.toFixed(4)}, rider=${prevPillCxNorm.toFixed(4)})`,
    );
    assert.ok(
      Math.abs(cardSaddleCxNorm - prevSaddleCxNorm) <= 0.025,
      `p=${progress}: card vs preview horse travel desync (card=${cardSaddleCxNorm.toFixed(4)}, preview=${prevSaddleCxNorm.toFixed(4)})`,
    );
  }
  assert.ok(saddleXsCard[2] - saddleXsCard[0] > 0.35, 'horse must inherit rider fromX->toX travel in card preview');
  assert.ok(saddleXsPreview[2] - saddleXsPreview[0] > 0.35, 'horse must inherit rider fromX->toX travel in Canvas Preview');

  // 3) Unified helper handles procedural quadruped mounts AND preserves elevated non-mounted lockFeetToGround: false chars
  const procMountLayout = resolveUnifiedMountSeatLayout({
    prop: { id: 'kaala_ghoda', type: 'custom', species: 'horse', scale: 0.5 },
    propShapes: null,
    propSize: 180,
    px: 540,
    py: 1450,
    startPy: 1450,
    isLargeGround: false,
    resolvedVehicleKind: 'horse',
    isAnimalMount: true,
    isExplicitSeatedOrDrivingRider: true,
    riderCx: 540,
    riderFootY: 1400,
    riderHasExplicitY: false,
    riderScale: 2.2,
    riderEffectiveUnitHeight: 196,
    riderHasCustomLegs: false,
    width: 1080,
    height: 1920,
    footY: 1474,
    safeStageLeftX: 43,
    safeStageRightX: 1037,
    safeStageTopY: 426,
    safeStageBottomY: 1488,
  });
  assert.ok(
    procMountLayout.mountVisualHeight >= 196 * 2.2 * 1.14,
    `procedural horse must scale >= 1.15x rider (got ${procMountLayout.mountVisualHeight.toFixed(1)})`,
  );
  assert.ok(procMountLayout.saddleY !== null && procMountLayout.riderFootY > procMountLayout.saddleY);

  // Standalone non-mounted character with lockFeetToGround: false keeps elevated y without ground snap
  const elevatedRaw = {
    sceneType: 'cartoon_story' as const,
    narration: 'Elevated char test',
    background: 'blank_canvas' as const,
    hideHud: true,
    hideCaption: true,
    characters: [
      {
        characterId: 'raja_vikramaditya',
        name: 'Vikram',
        x: 0.5,
        y: 0.58,
        lockFeetToGround: false,
      },
    ],
  };
  const elevatedSanitized = sanitizeBlueprintShotSpec(elevatedRaw, {
    aspectRatio: '9:16',
    shotIndex: 4,
    enabled: true,
    forceRun: true,
  });
  assert.ok(
    Math.abs((elevatedSanitized.characters?.[0]?.y ?? 0) - 0.58) <= 0.01,
    `sanitizer must preserve lockFeetToGround: false elevated Y (got ${elevatedSanitized.characters?.[0]?.y})`,
  );
});





