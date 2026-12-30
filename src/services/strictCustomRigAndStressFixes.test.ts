import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeCanonicalUpperArmPivotInset,
  computeGranularLimbPivot,
  resolveCustomArmShoulderPivot,
  resolveEntityMultiViewShapes,
  drawBlueprint2dScene,
} from './blueprint2dSceneEngine';
import { applyExtendedCanvasEffects } from './addons/universalKeyframeAddon';
import { drawExtendedParticleEmitter } from './addons/weatherLensGradeAddon';
import {
  normalizeWebgl3dConfig,
  getWebgl3dFallbackBackgroundHex,
  ensureWebgl3dPreloadedForShots,
} from './addons/webgl3dLayerAddon';
import {
  normalizeCssColorToHex6,
  normalizeColorGradingParams,
} from './addons/weatherLensGradeAddon';
import { parseAndValidatePresetJson, sanitizeEntityKeyframes } from './cinemaStyleStore';
import { projectRoadPoint } from './spriteAndRoadRenderer';
import { createCompactAiBuilderContract } from './blueprintSchemaValidator';

const NEUTRAL_DRIVER: any = {
  talkOpenness: 0,
  isSpeaking: false,
  blinkAmt: 0,
  browRaise: 0,
  headNod: 0,
  gesturePhase: 0,
  breathPhase: 0,
  activeEmotion: 'neutral',
  activeViseme: 'X',
};

interface RecordedOp {
  type: string;
  fillStyle?: string;
  strokeStyle?: string;
  lineWidth?: number;
  globalAlpha?: number;
  shadowBlur?: number;
  filter?: string;
  globalCompositeOperation?: string;
  sx?: number;
  sy?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  segments?: number;
}

function createRecordingCtx() {
  const ops: RecordedOp[] = [];
  let fillStyle: any = '#000000';
  let strokeStyle: any = '#000000';
  let lineWidth = 1;
  let globalAlpha = 1;
  let shadowBlur = 0;
  let shadowColor = 'transparent';
  let filter = 'none';
  let globalCompositeOperation = 'source-over';
  let pendingSegments = 0;
  const stack: any[] = [];

  const gradStub = { addColorStop() {} };

  const ctx: any = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: any) {
      fillStyle = v;
    },
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(v: any) {
      strokeStyle = v;
    },
    get lineWidth() {
      return lineWidth;
    },
    set lineWidth(v: number) {
      lineWidth = v;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(v: number) {
      globalAlpha = v;
    },
    get shadowBlur() {
      return shadowBlur;
    },
    set shadowBlur(v: number) {
      shadowBlur = v;
    },
    get shadowColor() {
      return shadowColor;
    },
    set shadowColor(v: string) {
      shadowColor = v;
    },
    get filter() {
      return filter;
    },
    set filter(v: string) {
      filter = v;
    },
    get globalCompositeOperation() {
      return globalCompositeOperation;
    },
    set globalCompositeOperation(v: string) {
      globalCompositeOperation = v;
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {
      stack.push({ fillStyle, strokeStyle, lineWidth, globalAlpha, shadowBlur, shadowColor, filter, globalCompositeOperation });
    },
    restore() {
      const s = stack.pop();
      if (s) {
        fillStyle = s.fillStyle;
        strokeStyle = s.strokeStyle;
        lineWidth = s.lineWidth;
        globalAlpha = s.globalAlpha;
        shadowBlur = s.shadowBlur;
        shadowColor = s.shadowColor;
        filter = s.filter;
        globalCompositeOperation = s.globalCompositeOperation;
      }
    },
    translate() {},
    rotate() {},
    transform() {},
    setTransform() {},
    resetTransform() {},
    scale(sx: number, sy: number) {
      ops.push({ type: 'scale', sx, sy });
    },
    beginPath() {
      pendingSegments = 0;
    },
    closePath() {},
    moveTo() {},
    lineTo() {
      pendingSegments += 1;
    },
    quadraticCurveTo() {},
    bezierCurveTo() {},
    rect(x: number, y: number, w: number, h: number) {
      ops.push({ type: 'rect', x, y, w, h });
    },
    roundRect(x: number, y: number, w: number, h: number) {
      ops.push({ type: 'roundRect', x, y, w, h });
    },
    arc(_x: number, _y: number, r: number) {
      ops.push({ type: 'arc', r });
    },
    arcTo() {},
    ellipse(x: number, y: number, rx: number, ry: number) {
      ops.push({ type: 'ellipse', x, y, w: rx * 2, h: ry * 2 });
    },
    clip() {},
    fill() {
      ops.push({
        type: 'fill',
        fillStyle: typeof fillStyle === 'string' ? fillStyle : 'gradient',
        filter,
        shadowBlur,
        globalAlpha,
      });
    },
    stroke() {
      ops.push({
        type: 'stroke',
        strokeStyle: typeof strokeStyle === 'string' ? strokeStyle : 'gradient',
        lineWidth,
        globalAlpha,
        shadowBlur,
        globalCompositeOperation,
        segments: pendingSegments,
      });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      ops.push({
        type: 'fillRect',
        x,
        y,
        w,
        h,
        fillStyle: typeof fillStyle === 'string' ? fillStyle : 'gradient',
        filter,
        shadowBlur,
        globalAlpha,
      });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      ops.push({
        type: 'strokeRect',
        x,
        y,
        w,
        h,
        strokeStyle: typeof strokeStyle === 'string' ? strokeStyle : 'gradient',
        lineWidth,
      });
    },
    clearRect() {},
    fillText() {},
    strokeText() {},
    measureText(t: string) {
      return { width: (t || '').length * 10 };
    },
    drawImage() {},
    setLineDash() {},
    getLineDash() {
      return [];
    },
    createLinearGradient() {
      return gradStub;
    },
    createRadialGradient() {
      return gradStub;
    },
    createPattern() {
      return {};
    },
  };

  return { ctx: ctx as CanvasRenderingContext2D, ops };
}

test('Part 1: unified upper-arm pivot inset matches between computeGranularLimbPivot and resolveCustomArmShoulderPivot while explicit pivot wins', () => {
  const w = 12;
  const h = 42;
  const inset = computeCanonicalUpperArmPivotInset(w, h);
  assert.equal(inset.insetX, Math.min(w * 0.2, 5));
  assert.equal(inset.insetY, Math.min(w * 0.45, Math.min(h * 0.24, 6.5)));

  const rightBounds = { minX: 12, maxX: 24, minY: -26, maxY: 16 };
  const granular = computeGranularLimbPivot('right_upper_arm', rightBounds);
  assert.ok(granular);
  assert.equal(granular[0], rightBounds.minX + inset.insetX);
  assert.equal(granular[1], rightBounds.minY + inset.insetY);

  // rounded_rect center (18, -5), w=12, h=42 -> exact same bounds [12..24, -26..16]
  const [sx, sy] = resolveCustomArmShoulderPivot(
    [{ kind: 'rounded_rect', x: 18, y: -5, w: 12, h: 42, partRole: 'right_arm' }],
    1,
    16,
    -38,
  );
  assert.ok(Math.abs(sy - (rightBounds.minY + inset.insetY)) < 0.001, `Expected ${rightBounds.minY + inset.insetY}, got ${sy}`);
  assert.ok(Number.isFinite(sx));

  // Explicit pivotX/pivotY always overrides canonical fallback
  const [ex, ey] = resolveCustomArmShoulderPivot(
    [{ kind: 'rounded_rect', x: 18, y: -5, w: 12, h: 42, partRole: 'right_arm', pivotX: 19.5, pivotY: -22.25 }],
    1,
    16,
    -38,
  );
  assert.equal(ex, 19.5);
  assert.equal(ey, -22.25);
});

test('Part 1: authoredSideFacing="left" prevents double-flipping left-drawn views.side', () => {
  const sideShapes = [{ kind: 'rect', x: 0, y: 0, w: 10, h: 20, fill: '#38BDF8', partRole: 'head' }];
  const frontShapes = [{ kind: 'circle', cx: 0, cy: 0, r: 10, fill: '#F1C27D', partRole: 'head' }];

  const leftDrawnFacingLeft = resolveEntityMultiViewShapes({
    customShapes: frontShapes,
    views: { front: frontShapes, side: sideShapes },
    facing: 'left',
    authoredSideFacing: 'left',
  } as any);
  assert.equal(leftDrawnFacingLeft.usesAuthoredSideView, true);
  assert.equal(leftDrawnFacingLeft.viewMirrorFlipX, 1);

  const leftDrawnFacingRight = resolveEntityMultiViewShapes({
    customShapes: frontShapes,
    views: { front: frontShapes, side: sideShapes },
    facing: 'right',
    authoredSideFacing: 'left',
  } as any);
  assert.equal(leftDrawnFacingRight.usesAuthoredSideView, true);
  assert.equal(leftDrawnFacingRight.viewMirrorFlipX, -1);

  // Default (right-drawn / omitted) preserves existing viewMirrorFlipX=-1 for facing="left"
  const defaultFacingLeft = resolveEntityMultiViewShapes({
    customShapes: frontShapes,
    views: { front: frontShapes, side: sideShapes },
    facing: 'left',
  } as any);
  assert.equal(defaultFacingLeft.usesAuthoredSideView, true);
  assert.equal(defaultFacingLeft.viewMirrorFlipX, -1);
});

test('Part 1: strictCustomRig=true suppresses auto-limbs/face/shadows and suppressShadow=true suppresses outer shadow', () => {
  const minimalTorsoChar = {
    id: 'strict_box',
    name: 'StrictBox',
    style: 'custom',
    position: 'center',
    scale: 1,
    strictCustomRig: true,
    customShapes: [
      { kind: 'rect', x: 0, y: 0, w: 40, h: 60, fill: '#14B8A6', partRole: 'torso' },
    ],
  };

  const strictRec = createRecordingCtx();
  drawBlueprint2dScene({
    ctx: strictRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'strict_shot',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [minimalTorsoChar as any],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 1,
    globalSec: 1,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: '',
    accentColor: '#14B8A6',
    metallicAccent: '#FBBF24',
  });

  // Strict custom rig should render ONLY the authored teal torso rect (zero auto-limbs, zero auto-face/joint-cap arcs, zero ground shadow ellipses)
  const strictGradientFills = strictRec.ops.filter((o) => o.type === 'fill' && o.fillStyle === 'gradient').length;
  const strictAnatomicalArcs = strictRec.ops.filter((o) => o.type === 'arc' && o.r !== 1).length;
  const strictEllipses = strictRec.ops.filter((o) => o.type === 'ellipse').length;
  assert.equal(strictAnatomicalArcs, 0, `Expected 0 auto-face/joint-cap arcs under strictCustomRig, got ${strictAnatomicalArcs}`);
  assert.equal(strictEllipses, 0, `Expected 0 auto-shadow ellipses under strictCustomRig, got ${strictEllipses}`);

  // Compare with suppressShadow=false default (auto-limbs/face/ground shadows DO appear)
  const defaultRec = createRecordingCtx();
  drawBlueprint2dScene({
    ctx: defaultRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'default_shot',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [{ ...minimalTorsoChar, strictCustomRig: false } as any],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 1,
    globalSec: 1,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: '',
    accentColor: '#14B8A6',
    metallicAccent: '#FBBF24',
  });
  const defaultArcs = defaultRec.ops.filter((o) => o.type === 'arc').length;
  const defaultGradFills = defaultRec.ops.filter((o) => o.type === 'fill' && o.fillStyle === 'gradient').length;
  assert.ok(defaultArcs > 0 || defaultGradFills > strictGradientFills, 'Default non-strict rig must keep legacy auto-limbs/face/shadow');

  // suppressShadow=true suppresses outer ground shadow even when strictCustomRig=false
  const noShadowRec = createRecordingCtx();
  drawBlueprint2dScene({
    ctx: noShadowRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'no_shadow_shot',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [{ ...minimalTorsoChar, strictCustomRig: false, suppressShadow: true } as any],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 1,
    globalSec: 1,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: '',
    accentColor: '#14B8A6',
    metallicAccent: '#FBBF24',
  });
  const noShadowGradFills = noShadowRec.ops.filter((o) => o.type === 'fill' && o.fillStyle === 'gradient').length;
  assert.ok(noShadowGradFills <= defaultGradFills, 'suppressShadow=true must not add extra shadow gradients');
});

test('Part 1: turnYaw on style="custom" triggers uniform body scaling (zero affine shear)', () => {
  const { ctx, ops } = createRecordingCtx();
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'turn_yaw_uniform',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'yaw_hero',
          name: 'YawHero',
          style: 'custom',
          position: 'center',
          scale: 1,
          turnYaw: 42,
          strictCustomRig: true,
          customShapes: [
            { kind: 'rect', x: 0, y: 0, w: 30, h: 50, fill: '#3B82F6', partRole: 'torso' },
          ],
        } as any,
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 1,
    globalSec: 1,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: '',
    accentColor: '#3B82F6',
    metallicAccent: '#FBBF24',
  });

  // Exclude large unit-circle halo oval scales (sx/sy > 15) and check the character's uniform turnYaw scale
  const characterUniformScales = ops.filter(
    (o) =>
      o.type === 'scale' &&
      typeof o.sx === 'number' &&
      typeof o.sy === 'number' &&
      Math.abs(o.sy) > 2.0 &&
      Math.abs(o.sy) < 12.0,
  );
  assert.ok(characterUniformScales.length >= 1, 'Expected at least one character scale transform');
  for (const s of characterUniformScales) {
    assert.ok(
      Math.abs(Math.abs(s.sx!) - Math.abs(s.sy!)) <= 0.01,
      `Expected uniform character scale under turnYaw=42 on custom rig, got sx=${s.sx}, sy=${s.sy}`,
    );
  }
});

test('Part 2 (Shot 2): applyExtendedCanvasEffects clamps blur<=8px & shadowBlur<=18px even at 1080x1920 scale', () => {
  const { ctx } = createRecordingCtx();
  applyExtendedCanvasEffects(ctx, { blur: 8, shadowBlur: 18 }, undefined, 2.25);
  assert.equal(ctx.filter, 'blur(8.00px)');
  assert.equal(ctx.shadowBlur, 18);

  const { ctx: ctx2 } = createRecordingCtx();
  applyExtendedCanvasEffects(ctx2, { blur: 6, shadowBlur: 10 }, undefined, 2.25);
  assert.equal(ctx2.filter, 'blur(8.00px)');
  assert.equal(ctx2.shadowBlur, 18);

  const { ctx: ctx3 } = createRecordingCtx();
  applyExtendedCanvasEffects(ctx3, { blur: 2, shadowBlur: 4 }, undefined, 2.0);
  assert.equal(ctx3.filter, 'blur(4.00px)');
  assert.equal(ctx3.shadowBlur, 8);
});

test('Part 2 (Shot 2): keyframe fill overrides static fillGradient and morphs path shapes too', () => {
  const sampleFillAt = (t: number, shape: any): string[] => {
    const { ctx, ops } = createRecordingCtx();
    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        id: 'kf_fill_morph',
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 4,
        narration: '',
        hideHud: true,
        hideCaption: true,
        backgroundShapes: [shape],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: t * 4,
      globalSec: t * 4,
      sceneProgress: t,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: '',
      accentColor: '#3B82F6',
      metallicAccent: '#FBBF24',
    });
    return ops
      .filter((o) => (o.type === 'fill' || o.type === 'fillRect') && typeof o.fillStyle === 'string')
      .map((o) => o.fillStyle!.toLowerCase());
  };

  // 1) rect with static fillGradient + keyframes[].fill must render solid morphed fill, not static gradient
  const gradRect = {
    kind: 'rect',
    x: 50,
    y: 50,
    w: 30,
    h: 30,
    fill: '#3B82F6',
    fillGradient: { from: '#EF4444', to: '#7C3AED' },
    keyframes: [
      { t: 0, fill: '#3B82F6' },
      { t: 0.5, fill: '#10B981' },
      { t: 1, fill: '#F59E0B' },
    ],
  };
  assert.ok(sampleFillAt(0, gradRect).includes('#3b82f6'), 'Expected #3b82f6 at t=0 overriding fillGradient');
  assert.ok(sampleFillAt(0.5, gradRect).includes('#10b981'), 'Expected #10b981 at t=0.5 overriding fillGradient');
  assert.ok(sampleFillAt(1, gradRect).includes('#f59e0b'), 'Expected #f59e0b at t=1 overriding fillGradient');

  // 2) path shape with static fillGradient + keyframes[].fill must also morph cleanly
  const gradPath = {
    kind: 'path',
    d: 'M -10 -10 L 10 -10 L 10 10 L -10 10 Z',
    x: 50,
    y: 50,
    fill: '#3B82F6',
    fillGradient: { from: '#EF4444', to: '#7C3AED' },
    keyframes: [
      { t: 0, fill: '#3B82F6' },
      { t: 1, fill: '#F59E0B' },
    ],
  };
  assert.ok(sampleFillAt(0, gradPath).includes('#3b82f6'), 'Expected path morph #3b82f6 at t=0');
  assert.ok(sampleFillAt(1, gradPath).includes('#f59e0b'), 'Expected path morph #f59e0b at t=1');
});

test('Part 2 (Shot 3): batched rain line emitter wraps particles at high t, scales width >= 1.5, normalizes 0..100 coords, and uses zero shadowBlur', () => {
  const { ctx, ops } = createRecordingCtx();
  const rendered = drawExtendedParticleEmitter(ctx, {
    emitter: {
      shape: 'line',
      x: 50,
      y: 50,
      width: 100,
      height: 100,
      count: 64,
      vx: -0.6,
      vy: 2.4,
      gravity: 0.8,
      trailLength: 28,
      color: '#BAE6FD',
      opacity: 0.85,
      size: 2,
    },
    emitterIndex: 0,
    width: 1080,
    height: 1920,
    globalSec: 12.5, // high globalSec where unwrapped drops would be culled far below height
    accent: '#BAE6FD',
  });

  assert.equal(rendered, true);
  const strokeOps = ops.filter((o) => o.type === 'stroke');
  assert.equal(strokeOps.length, 1, 'Batched rain must issue a single stroke() call');
  assert.equal(strokeOps[0].shadowBlur, 0, 'Mobile rain must keep shadowBlur === 0');
  assert.ok((strokeOps[0].lineWidth ?? 0) >= 1.5, `Expected visible lineWidth >= 1.5 at 1080x1920, got ${strokeOps[0].lineWidth}`);
  assert.ok((strokeOps[0].globalAlpha ?? 0) >= 0.5, `Expected crisp rain alpha >= 0.5, got ${strokeOps[0].globalAlpha}`);
  assert.equal(strokeOps[0].segments, 64, 'Wrap-around must keep all 64 streaks drawn even at globalSec=12.5');
});

test('Part 2 (Shot 5): webgl3d dark config preserves backgroundColor, avoids bright #F59E0B horizon default, and sync fallback paints dark (never white)', async () => {
  const cfgDefault = normalizeWebgl3dConfig({});
  assert.equal(cfgDefault.backgroundColor, '#0B1120');
  assert.equal(cfgDefault.skyHorizonColor, '#334155');
  assert.equal(cfgDefault.skyExposure, 0.95);

  const cfgDarkSky = normalizeWebgl3dConfig({
    backgroundColor: '#050814',
    hdriSky: { enabled: true },
  });
  assert.equal(cfgDarkSky.backgroundColor, '#050814');
  assert.equal(cfgDarkSky.skyTopColor, '#050814');
  assert.equal(cfgDarkSky.skyHorizonColor, '#050814');
  assert.equal(cfgDarkSky.skyBottomColor, '#050814');

  assert.equal(
    getWebgl3dFallbackBackgroundHex({ engineLayer: 'webgl_3d', webgl3d: { backgroundColor: '#111827' } }),
    '#111827',
  );
  assert.equal(getWebgl3dFallbackBackgroundHex({ engineLayer: 'webgl_3d' }), '#0B1120');

  // Calling preload helper with 2D-only shots must resolve cleanly with false/no-op
  const preloadedNone = await ensureWebgl3dPreloadedForShots([{ sceneType: 'custom' }]);
  assert.equal(preloadedNone, false);

  // Sync render before WebGL is ready must paint dark fallback (#111827 / #0B1120), NEVER white #F8FAFC
  const { ctx, ops } = createRecordingCtx();
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'webgl3d_fallback',
      engineLayer: 'webgl_3d',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      hideHud: true,
      hideCaption: true,
      webgl3d: { backgroundColor: '#111827' },
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0,
    globalSec: 0,
    sceneProgress: 0,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: '',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });

  const bgFills = ops
    .filter((o) => o.type === 'fillRect' && typeof o.fillStyle === 'string')
    .map((o) => o.fillStyle!.toLowerCase());
  assert.ok(bgFills.includes('#111827'), `Expected dark fallback fill #111827, got ${JSON.stringify(bgFills)}`);
  assert.ok(!bgFills.includes('#f8fafc') && !bgFills.includes('#ffffff'), `Must never fall back to white, got ${JSON.stringify(bgFills)}`);
});

test('Approved Fix 1: cinemaStyleStore preserves all optional add-on fields with bounds and omits them on legacy shots', () => {
  const kfOut = sanitizeEntityKeyframes([
    {
      t: 0.5,
      x: 10,
      blur: 14,
      fill: ' #38bdf8 ',
      strokeWidth: 55,
      clipProgress: 1.4,
      shadowBlur: 32,
      cubicBezier: [-0.2, 2.5, 1.3, -2.5],
      spring: { stiffness: 2000, damping: 0, mass: 99 },
    },
  ]);
  assert.ok(kfOut && kfOut.length === 1);
  assert.equal(kfOut[0].blur, 8);
  assert.equal(kfOut[0].fill, '#38bdf8');
  assert.equal(kfOut[0].strokeWidth, 40);
  assert.equal(kfOut[0].clipProgress, 1);
  assert.equal(kfOut[0].shadowBlur, 18);
  assert.deepEqual(kfOut[0].cubicBezier, [0, 2, 1, -2]);
  assert.deepEqual(kfOut[0].spring, { stiffness: 1000, damping: 0.1, mass: 50 });

  const bpJson = JSON.stringify({
    schemaVersion: '5.0',
    format: 'omniflow_master_blueprint',
    shots: [
      {
        narration: 'Addon shot',
        engineLayer: 'webgl_3d',
        addons: { webgl3d: true, colorGrading: true },
        colorGrading: { contrast: 1.1, vignette: 0, tintHex: '#0F172A', tintOpacity: 0.2 },
        handheld: { amp: 40, freq: 5 },
        shake: { amp: 8, freq: 12, startT: 0.2, endT: 0.6 },
        webgl3d: { backgroundColor: '#050814', lights: [] },
        characters: [
          {
            name: 'Hero',
            style: 'custom',
            strictCustomRig: true,
            suppressShadow: true,
            authoredSideFacing: 'left',
            customShapes: [{ kind: 'rect', x: 0, y: 0, w: 30, h: 50, fill: '#3B82F6', partRole: 'torso' }],
          },
        ],
        particleEmitters: [
          { x: 0.5, y: 0.5, shape: 'line', turbulence: 5, trailLength: 120 },
          { x: 0.5, y: 0.5, shape: 'glow', turbulence: 0.8 },
        ],
        cameraKeyframes: [
          {
            t: 0,
            x: 50,
            y: 50,
            zoom: 1,
            focusY: 0.35,
            focalY: 0.4,
            blurAmount: 9,
            cubicBezier: [0.22, 1, 0.36, 1],
            spring: { stiffness: 180, damping: 18, mass: 1 },
          },
        ],
      },
      {
        narration: 'Legacy shot',
        background: 'gradient_dark',
      },
    ],
  });

  const parsed = parseAndValidatePresetJson(bpJson);
  assert.equal(parsed.ok, true, !parsed.ok ? `Unexpected parse error: ${parsed.error}` : undefined);
  if (!parsed.ok) return;
  assert.ok(parsed.preset.shots && parsed.preset.shots.length === 2);

  const shot0 = parsed.preset.shots![0] as any;
  assert.equal(shot0.engineLayer, 'webgl_3d');
  assert.deepEqual(shot0.addons, { webgl3d: true, colorGrading: true });
  assert.equal(shot0.colorGrading.vignette, 0);
  assert.deepEqual(shot0.handheld, { amp: 24, freq: 3 });
  assert.deepEqual(shot0.shake, { amp: 8, freq: 12, startT: 0.2, endT: 0.6 });
  assert.deepEqual(shot0.webgl3d.lights, []);
  assert.equal(shot0.characters[0].strictCustomRig, true);
  assert.equal(shot0.characters[0].suppressShadow, true);
  assert.equal(shot0.characters[0].authoredSideFacing, 'left');
  assert.equal(shot0.particleEmitters[0].shape, 'line');
  assert.equal(shot0.particleEmitters[0].turbulence, 2);
  assert.equal(shot0.particleEmitters[0].trailLength, 80);
  assert.equal(shot0.particleEmitters[1].shape, 'glow');
  assert.equal(shot0.cameraKeyframes[0].focusY, 0.35);
  assert.equal(shot0.cameraKeyframes[0].focalY, 0.4);
  assert.equal(shot0.cameraKeyframes[0].blurAmount, 6);
  assert.deepEqual(shot0.cameraKeyframes[0].cubicBezier, [0.22, 1, 0.36, 1]);
  assert.deepEqual(shot0.cameraKeyframes[0].spring, { stiffness: 180, damping: 18, mass: 1 });

  // Legacy shot must remain free of injected add-on keys
  const shot1 = parsed.preset.shots![1] as any;
  assert.equal(shot1.engineLayer, undefined);
  assert.equal(shot1.addons, undefined);
  assert.equal(shot1.colorGrading, undefined);
  assert.equal(shot1.webgl3d, undefined);
  assert.equal(shot1.handheld, undefined);
  assert.equal(shot1.shake, undefined);
});

test('Approved Fix 3: projectRoadPoint responds to horizonShiftPx/orbitDeg and keeps 0-degree shots identical', () => {
  const cfg = { horizonY: 0.6, roadWidthBottom: 1.5, roadWidthTop: 0.2, curve: 0 };
  const basePt = projectRoadPoint(0.25, 0, cfg, 1080, 1920);
  const zeroOffsetPt = projectRoadPoint(0.25, 0, cfg, 1080, 1920, { horizonShiftPx: 0, orbitDeg: 0 });
  assert.equal(zeroOffsetPt.x, basePt.x);
  assert.equal(zeroOffsetPt.y, basePt.y);

  const angledPt = projectRoadPoint(0.25, 0, cfg, 1080, 1920, { horizonShiftPx: -60, orbitDeg: 30 });
  assert.ok(angledPt.y < basePt.y, `Expected horizon shift up, got ${angledPt.y} vs ${basePt.y}`);
  assert.ok(angledPt.x > basePt.x, `Expected orbit horizontal shift right, got ${angledPt.x} vs ${basePt.x}`);
});

test('Approved Fix 4: webgl3d distinguishes omitted lights from explicit lights:[] and tracks explicit sky exposure', () => {
  const omitted = normalizeWebgl3dConfig({});
  assert.equal(omitted.hasExplicitLights, false);
  assert.equal(omitted.hasExplicitSkyExposure, false);
  assert.deepEqual(omitted.lights, []);

  const explicitEmpty = normalizeWebgl3dConfig({ lights: [], hdriSky: { enabled: true, exposure: 1.25 } });
  assert.equal(explicitEmpty.hasExplicitLights, true);
  assert.deepEqual(explicitEmpty.lights, []);
  assert.equal(explicitEmpty.hasExplicitSkyExposure, true);
  assert.equal(explicitEmpty.skyExposure, 1.25);
});

test('Approved Fix 5: weatherLensGradeAddon accepts #RGB, #RRGGBB, rgb(), and rgba() colors cleanly', () => {
  assert.equal(normalizeCssColorToHex6('#0af'), '#00AAFF');
  assert.equal(normalizeCssColorToHex6('#1a2b3c'), '#1A2B3C');
  assert.equal(normalizeCssColorToHex6('rgb(15, 23, 42)'), '#0F172A');
  assert.equal(normalizeCssColorToHex6('rgba(255, 128, 0, 0.5)'), '#FF8000');
  assert.equal(normalizeCssColorToHex6('not-a-color'), undefined);

  const graded = normalizeColorGradingParams({ tintHex: 'rgba(14, 165, 233, 0.4)', tintOpacity: 0.25 });
  assert.ok(graded);
  assert.equal(graded.tintHex, '#0EA5E9');
  assert.equal(graded.tintOpacity, 0.25);
});

test('Approved Fix 6: schema validator engineLayer description reflects active opt-in lazy-loaded Three.js layer', () => {
  const contract = createCompactAiBuilderContract();
  const engineLayerDesc = String(contract.optionalAddons?.engineLayer ?? '');
  assert.ok(engineLayerDesc.includes('opt-in lazy-loaded Three.js background layer'));
  assert.ok(!engineLayerDesc.includes('reserved for future'));
});

test('Approved Fix 3: explicit colorGrading.vignette=0 skips default studio vignette and webgl3d fallback uses neutral/explicit rim color', () => {
  const countVignetteGrads = (colorGrading: any, extraShot: any = {}) => {
    const { ctx, ops } = createRecordingCtx();
    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        id: 'vignette_check',
        sceneType: 'custom',
        background: 'blank_canvas',
        canvasBaseColor: '#0B1120',
        durationSec: 4,
        narration: '',
        hideHud: true,
        hideCaption: true,
        ...(colorGrading !== undefined ? { colorGrading } : {}),
        ...extraShot,
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: 0,
      globalSec: 0,
      sceneProgress: 0,
      primaryBg: '#0B1120',
      secondaryBg: '#1E293B',
      brandName: '',
      accentColor: '#38BDF8',
      metallicAccent: '#E2E8F0',
    });
    return ops.filter((o) => o.type === 'fillRect' && o.fillStyle === 'gradient').length;
  };

  const withDefaultVignette = countVignetteGrads(undefined);
  const withZeroVignette = countVignetteGrads({ vignette: 0 });
  assert.ok(withDefaultVignette > withZeroVignette, `Expected vignette:0 (${withZeroVignette}) to skip default studio vignette (${withDefaultVignette})`);
});

test('Shot 3 regression: diagonal_rain (y:0.0, narrow height, count:110, #93C5FD, opacity:0.65) spans full 1080x1920 viewport, resets dash, and fades cleanly', () => {
  const ys: number[] = [];
  let dashResetCalled = false;
  let lastStroke: any = null;
  let pendingSegments = 0;
  let strokeStyle: any = '#000000';
  let lineWidth = 1;
  let globalAlpha = 1;
  let shadowBlur = 0;
  const ctx: any = {
    save() {},
    restore() {},
    setLineDash(arr: number[]) {
      if (Array.isArray(arr) && arr.length === 0) dashResetCalled = true;
    },
    get strokeStyle() { return strokeStyle; },
    set strokeStyle(v: any) { strokeStyle = v; },
    get lineWidth() { return lineWidth; },
    set lineWidth(v: number) { lineWidth = v; },
    get globalAlpha() { return globalAlpha; },
    set globalAlpha(v: number) { globalAlpha = v; },
    get shadowBlur() { return shadowBlur; },
    set shadowBlur(v: number) { shadowBlur = v; },
    shadowColor: 'transparent',
    lineCap: 'butt',
    globalCompositeOperation: 'source-over',
    beginPath() { pendingSegments = 0; },
    moveTo(_x: number, y: number) { ys.push(y); },
    lineTo() { pendingSegments += 1; },
    stroke() {
      lastStroke = { strokeStyle, lineWidth, globalAlpha, shadowBlur, segments: pendingSegments };
    },
  };

  const rendered = drawExtendedParticleEmitter(ctx, {
    emitter: {
      shape: 'line',
      x: 0.5,
      y: 0.0,
      width: 1.0,
      height: 0.12,
      count: 110,
      vx: -0.25,
      vy: 1.35,
      trailLength: 28,
      color: '#93C5FD',
      opacity: 0.65,
    },
    emitterIndex: 0,
    width: 1080,
    height: 1920,
    globalSec: 0,
    accent: '#93C5FD',
    opacityMultiplier: 1,
  });

  assert.equal(rendered, true);
  assert.equal(dashResetCalled, true, 'Must reset inherited lineDash before stroking rain');
  assert.ok(lastStroke);
  assert.equal(lastStroke.segments, 110);
  assert.equal(lastStroke.strokeStyle, '#93C5FD');
  assert.equal(lastStroke.shadowBlur, 0);
  assert.ok(lastStroke.lineWidth >= 2.0, `Expected lineWidth >= 2.0 for H.264 clarity, got ${lastStroke.lineWidth}`);
  assert.ok(lastStroke.globalAlpha >= 0.55, `Expected visible alpha >= 0.55, got ${lastStroke.globalAlpha}`);
  const maxY = Math.max(...ys);
  const minY = Math.min(...ys);
  assert.ok(maxY > 1400, `Expected rain to span lower viewport (>1400px), got maxY=${maxY}`);
  assert.ok(minY < 300, `Expected rain in upper viewport (<300px), got minY=${minY}`);

  // Fade-out transition must still reach globalAlpha === 0
  lastStroke = null;
  drawExtendedParticleEmitter(ctx, {
    emitter: { shape: 'line', x: 0.5, y: 0.0, count: 40, vx: -0.25, vy: 1.35, trailLength: 28, color: '#93C5FD', opacity: 0.65 },
    emitterIndex: 0,
    width: 1080,
    height: 1920,
    globalSec: 2,
    accent: '#93C5FD',
    opacityMultiplier: 0,
  });
  assert.equal(lastStroke.globalAlpha, 0, 'Zero opacityMultiplier must fade line emitter to 0');
});

test('Shot 2 regression: Aarav name pill avoids animated y:42 rounded card at t=0.5 and t=1.0 under camera zoom', () => {
  for (const t of [0.5, 1.0]) {
    const { ctx } = createRecordingCtx();
    const textDraws: Array<{ text: string; x: number; y: number; m: number[] }> = [];
    let mat = [1, 0, 0, 1, 0, 0];
    const matStack: number[][] = [];
    const origSave = ctx.save.bind(ctx);
    const origRestore = ctx.restore.bind(ctx);
    ctx.save = () => { matStack.push([...mat]); origSave(); };
    ctx.restore = () => { const prev = matStack.pop(); if (prev) mat = prev; origRestore(); };
    ctx.translate = (tx: number, ty: number) => {
      mat = [mat[0], mat[1], mat[2], mat[3], mat[0] * tx + mat[2] * ty + mat[4], mat[1] * tx + mat[3] * ty + mat[5]];
    };
    ctx.scale = (sx: number, sy: number) => {
      mat = [mat[0] * sx, mat[1] * sx, mat[2] * sy, mat[3] * sy, mat[4], mat[5]];
    };
    ctx.fillText = (text: string, x: number, y: number) => {
      textDraws.push({ text: String(text), x, y, m: [...mat] });
    };

    const card = {
      kind: 'rounded_rect',
      x: 50,
      y: 42,
      w: 58,
      h: 16,
      anchor: 'center',
      fill: '#10B981',
      stroke: '#F59E0B',
      lineWidth: 3,
      keyframes: [
        { t: 0, fill: '#10B981', scale: 0.92 },
        { t: 0.5, fill: '#F59E0B', scale: 1.05 },
        { t: 1.0, fill: '#10B981', scale: 1.0 },
      ],
    };
    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        id: 'shot2_pill_vs_card',
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 4,
        narration: '',
        hideHud: true,
        hideCaption: true,
        cameraZoom: 1.12,
        backgroundShapes: [card],
        characters: [
          {
            id: 'aarav',
            name: 'Aarav',
            style: 'custom',
            x: 50,
            y: 72,
            scale: 1.05,
            strictCustomRig: true,
            customShapes: [
              { kind: 'rect', x: 0, y: -60, w: 32, h: 32, fill: '#F5C7A5', partRole: 'head' },
              { kind: 'rect', x: 0, y: -15, w: 42, h: 55, fill: '#3B82F6', partRole: 'torso' },
            ],
          } as any,
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: t * 4,
      globalSec: t * 4,
      sceneProgress: t,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: '',
      accentColor: '#F59E0B',
      metallicAccent: '#FBBF24',
    });

    const aaravDraw = textDraws.find((d) => d.text === 'Aarav');
    assert.ok(aaravDraw, `Expected Aarav name pill text draw at t=${t}`);
    const screenY = aaravDraw.m[1] * aaravDraw.x + aaravDraw.m[3] * aaravDraw.y + aaravDraw.m[5];
    const scaleEff = t === 0.5 ? 1.05 : 1.0;
    const cardWorldHalfH = 0.08 * scaleEff * 1920;
    const cardWorldTop = 0.42 * 1920 - cardWorldHalfH;
    const cardWorldBot = 0.42 * 1920 + cardWorldHalfH;
    // Project card world Y under centered zoom=1.12 to screen Y for exact comparison
    const pivotY = 1920 * 0.5;
    const cardScreenTop = pivotY + (cardWorldTop - pivotY) * 1.12;
    const cardScreenBot = pivotY + (cardWorldBot - pivotY) * 1.12;
    const overlapsCard = screenY > cardScreenTop + 2 && screenY < cardScreenBot - 2;
    assert.equal(
      overlapsCard,
      false,
      `At t=${t}, Aarav pill center (${screenY.toFixed(1)}px) must NOT overlap card [${cardScreenTop.toFixed(1)}..${cardScreenBot.toFixed(1)}px]`,
    );
  }
});

test('Shot 2 regression (Part A): omitted-anchor card with tight headroom moves Aarav pill below feet instead of overlapping card/face', () => {
  const { ctx } = createRecordingCtx();
  const textDraws: Array<{ text: string; x: number; y: number; m: number[] }> = [];
  let mat = [1, 0, 0, 1, 0, 0];
  const matStack: number[][] = [];
  const origSave = ctx.save.bind(ctx);
  const origRestore = ctx.restore.bind(ctx);
  ctx.save = () => { matStack.push([...mat]); origSave(); };
  ctx.restore = () => { const prev = matStack.pop(); if (prev) mat = prev; origRestore(); };
  ctx.translate = (tx: number, ty: number) => {
    mat = [mat[0], mat[1], mat[2], mat[3], mat[0] * tx + mat[2] * ty + mat[4], mat[1] * tx + mat[3] * ty + mat[5]];
  };
  ctx.scale = (sx: number, sy: number) => {
    mat = [mat[0] * sx, mat[1] * sx, mat[2] * sy, mat[3] * sy, mat[4], mat[5]];
  };
  ctx.fillText = (text: string, x: number, y: number) => {
    textDraws.push({ text: String(text), x, y, m: [...mat] });
  };

  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'shot2_omitted_anchor_tight',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      hideHud: false,
      hideCaption: true,
      backgroundShapes: [
        {
          // Omitted `anchor` in 0..100 stage space — conservative union spans [32%..58%] vertically
          kind: 'rounded_rect',
          x: 50,
          y: 42,
          w: 62,
          h: 18,
          fill: '#10B981',
        },
      ],
      characters: [
        {
          id: 'aarav_tight',
          name: 'Aarav',
          style: 'custom',
          x: 50,
          y: 65,
          scale: 1.05,
          strictCustomRig: true,
          customShapes: [
            { kind: 'rect', x: 0, y: -140, w: 32, h: 32, fill: '#F5C7A5', partRole: 'head' },
            { kind: 'rect', x: 0, y: -80, w: 42, h: 80, fill: '#3B82F6', partRole: 'torso' },
          ],
        } as any,
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 2,
    globalSec: 2,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: '',
    accentColor: '#F59E0B',
    metallicAccent: '#FBBF24',
  });

  const aaravDraw = textDraws.find((d) => d.text === 'Aarav');
  assert.ok(aaravDraw, 'Expected Aarav name pill draw');
  const screenY = aaravDraw.m[1] * aaravDraw.x + aaravDraw.m[3] * aaravDraw.y + aaravDraw.m[5];
  // Card conservative union spans 33%..60% of 1920px = 633.6..1152px
  const unionTop = 0.33 * 1920;
  const unionBot = 0.60 * 1920;
  assert.ok(
    screenY < unionTop || screenY > unionBot,
    `Expected Aarav pill (${screenY.toFixed(1)}px) clear of omitted-anchor card union [${unionTop.toFixed(1)}..${unionBot.toFixed(1)}px]`,
  );
  // With character feet around y=65% (1248px) and card blocking head/above-head, pill should cleanly sit below feet or well above unionTop
  assert.ok(
    screenY > 1180 || screenY < unionTop,
    `Expected Aarav pill cleanly below feet or above card top, got ${screenY.toFixed(1)}px`,
  );
});

test('T7 regression (shot_7): unsorted backgroundShapes evenodd wall (layer:mid, zIndex:15) renders strictly AFTER story_guide (zIndex:5)', () => {
  for (const wallLayer of ['mid', undefined] as const) {
    const events: string[] = [];
    const { ctx } = createRecordingCtx();
    const origFill = ctx.fill.bind(ctx);
    const origFillRect = ctx.fillRect.bind(ctx);
    ctx.fill = (...args: any[]) => {
      const fs = typeof ctx.fillStyle === 'string' ? ctx.fillStyle.toLowerCase() : '';
      if (args.includes('evenodd') || fs === '#7c3f2c') {
        events.push(`evenodd_wall:${args.includes('evenodd') ? 'evenodd' : 'fill'}`);
      } else if (fs === '#0ea5e9') {
        events.push('story_guide');
      }
      return (origFill as any)(...args);
    };
    ctx.fillRect = (x: number, y: number, w: number, h: number) => {
      const fs = typeof ctx.fillStyle === 'string' ? ctx.fillStyle.toLowerCase() : '';
      if (fs === '#0ea5e9') {
        events.push('story_guide');
      }
      return origFillRect(x, y, w, h);
    };

    const windowWall: any = {
      id: 'window_wall',
      kind: 'path',
      d: 'M 0 0 L 100 0 L 100 100 L 0 100 Z M 20 20 L 80 20 L 80 60 L 20 60 Z',
      fill: '#7C3F2C',
      fillRule: 'evenodd',
      zIndex: 15,
      ...(wallLayer ? { layer: wallLayer } : {}),
    };

    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        id: 'shot_7',
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 4,
        narration: '',
        hideHud: true,
        hideCaption: true,
        // Intentionally unsorted so sortBackgroundShapesForDraw shifts `windowWall` away from index 0
        backgroundShapes: [
          windowWall,
          { id: 'sky_back', kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#1E293B', zIndex: -10 },
          { id: 'distant_balcony', kind: 'rect', x: 50, y: 70, w: 80, h: 10, fill: '#334155', zIndex: 2 },
        ],
        characters: [
          {
            id: 'story_guide',
            name: 'Guide',
            style: 'custom',
            x: 50,
            y: 55,
            scale: 1,
            zIndex: 5,
            lockFeetToGround: false,
            floating: true,
            strictCustomRig: true,
            customShapes: [
              { kind: 'rect', x: 0, y: -40, w: 40, h: 80, fill: '#0EA5E9', partRole: 'torso' },
            ],
          } as any,
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: 1,
      globalSec: 1,
      sceneProgress: 0.25,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: '',
      accentColor: '#F59E0B',
      metallicAccent: '#FBBF24',
    });

    const charIdx = events.indexOf('story_guide');
    const wallIndices = events
      .map((e, i) => (e.startsWith('evenodd_wall:') ? i : -1))
      .filter((i) => i >= 0);
    assert.ok(charIdx >= 0, `layer=${String(wallLayer)}: Expected story_guide fill`);
    assert.ok(wallIndices.length >= 1, `layer=${String(wallLayer)}: Expected evenodd_wall fill, saw ${JSON.stringify(events)}`);
    assert.ok(
      wallIndices.every((wi) => wi > charIdx),
      `layer=${String(wallLayer)}: Expected evenodd wall drawn strictly AFTER story_guide (${charIdx}), saw ${JSON.stringify(events)}`,
    );
  }
});


