import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBlueprint2dScene,
  clampCharacterBottomSafeFootY,
} from './blueprint2dSceneEngine';
import {
  DEFAULT_PRO_BLUEPRINT_CONFIG,
  compileScriptToV5BlueprintJson,
} from './localScriptBlueprintCompiler';
import {
  evaluateBlueprintEasing,
  computeCinematicCameraFrame,
} from './blueprintCinematicFx';
import {
  getBackgroundShapeNumericZIndex,
  isBackgroundTextOrBadgeShape,
  sortBackgroundShapesForDraw,
  resolveGroundedPropTargetY,
  shouldClampPropVerticalSafeZone,
  normalizeBlueprintEasingAlias,
} from './exportPipelineHelpers';
import {
  resolveRenderOutputSettings,
  loadSavedRenderOutputPrefs,
} from './mp4DirectorService';
import { DEFAULT_VIDEO_FPS } from './mp4Renderer';
import {
  parseAndValidatePresetJson,
  buildCurrentStudioPresetFile,
  createSampleMasterBlueprintFile,
  BUILTIN_CINEMA_STYLES,
} from './cinemaStyleStore';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';

const baseDriver = {
  mouthOpenness: 0.25,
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

function createBoundsAndTextSpyCtx(width = 1280, height = 720) {
  let saveDepth = 0;
  let t = [1, 0, 0, 1, 0, 0];
  let curPts: Array<{ x: number; y: number }> = [];
  const stack: Array<{ t: number[]; fillStyle: unknown; strokeStyle: unknown; alpha: number }> = [];
  const draws: Array<{
    kind: 'fill' | 'text';
    fillStyle: string;
    strokeStyle?: string;
    text?: string;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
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
      const c = Math.cos(r);
      const s = Math.sin(r);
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
    beginPath() {
      curPts = [];
    },
    moveTo(x: number, y: number) {
      curPts.push(mapPt(x, y));
    },
    lineTo(x: number, y: number) {
      curPts.push(mapPt(x, y));
    },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
      curPts.push(mapPt(cx, cy), mapPt(x, y));
    },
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
    arcTo(x1: number, y1: number, x2: number, y2: number) {
      curPts.push(mapPt(x1, y1), mapPt(x2, y2));
    },
    roundRect(x: number, y: number, w: number, h: number) {
      curPts.push(mapPt(x, y), mapPt(x + w, y), mapPt(x + w, y + h), mapPt(x, y + h));
    },
    rect(x: number, y: number, w: number, h: number) {
      curPts.push(mapPt(x, y), mapPt(x + w, y), mapPt(x + w, y + h), mapPt(x, y + h));
    },
    closePath() {},
    fill() {
      if (!curPts.length) return;
      const xs = curPts.map((p) => p.x);
      const ys = curPts.map((p) => p.y);
      draws.push({
        kind: 'fill',
        fillStyle: String(ctx.fillStyle),
        strokeStyle: String(ctx.strokeStyle),
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
      });
    },
    stroke() {},
    clip() {},
    fillRect(x: number, y: number, w: number, h: number) {
      const p1 = mapPt(x, y);
      const p2 = mapPt(x + w, y + h);
      draws.push({
        kind: 'fill',
        fillStyle: String(ctx.fillStyle),
        minX: Math.min(p1.x, p2.x),
        maxX: Math.max(p1.x, p2.x),
        minY: Math.min(p1.y, p2.y),
        maxY: Math.max(p1.y, p2.y),
      });
    },
    strokeRect() {},
    clearRect() {},
    fillText(text: string, x: number, y: number) {
      const p = mapPt(x, y);
      const hw = Math.max(4, text.length * 4);
      draws.push({
        kind: 'text',
        fillStyle: String(ctx.fillStyle),
        text,
        minX: p.x - hw,
        maxX: p.x + hw,
        minY: p.y - 8,
        maxY: p.y + 8,
      });
    },
    strokeText() {},
    measureText(text: string) {
      return { width: text.length * 8 };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    setLineDash() {},
    drawImage() {},
  };
  return { ctx: ctx as CanvasRenderingContext2D, draws, getSaveDepth: () => saveDepth };
}

test('Fix 2 unit: sortBackgroundShapesForDraw sorts numeric zIndex and puts text/badge after rect/rounded_rect at same zIndex', () => {
  assert.equal(getBackgroundShapeNumericZIndex(undefined), 0);
  assert.equal(getBackgroundShapeNumericZIndex({ zIndex: '3' }), 3);
  assert.equal(isBackgroundTextOrBadgeShape({ kind: 'text', text: 'Hi' }), true);
  assert.equal(isBackgroundTextOrBadgeShape({ kind: 'badge', text: 'Tag' }), true);
  assert.equal(isBackgroundTextOrBadgeShape({ kind: 'rounded_rect' }), false);

  const sorted = sortBackgroundShapesForDraw([
    { id: 'txt_same_z', kind: 'text', text: 'जूता घर', zIndex: 0 },
    { id: 'front_box', kind: 'rect', zIndex: 2 },
    { id: 'box_same_z', kind: 'rounded_rect', zIndex: 0 },
    { id: 'back_sky', kind: 'rect', zIndex: -5 },
    { id: 'badge_same_z', kind: 'badge', text: 'NEW' },
  ]);

  assert.deepEqual(
    sorted.map((s) => s.id),
    ['back_sky', 'box_same_z', 'txt_same_z', 'badge_same_z', 'front_box'],
  );
});

test('Fix 2 scene: backgroundShapes draws text signboard "जूता घर" above its red rounded_rect even when listed before rect in JSON', () => {
  const spy = createBoundsAndTextSpyCtx(1280, 720);
  drawBlueprint2dScene({
    ctx: spy.ctx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'दुकान का दृश्य',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      backgroundShapes: [
        {
          id: 'sign_text',
          kind: 'text',
          x: 0.5,
          y: 0.25,
          text: 'जूता घर',
          fill: '#FFFFFF',
          fontSize: 20,
          zIndex: 0,
        },
        {
          id: 'sign_box',
          kind: 'rounded_rect',
          x: 0.5,
          y: 0.25,
          w: 0.24,
          h: 0.1,
          rx: 0.02,
          fill: '#DC2626',
          zIndex: 0,
        },
        {
          id: 'high_z_txt',
          kind: 'text',
          x: 0.5,
          y: 0.38,
          text: 'मोची',
          fill: '#FDE047',
          fontSize: 16,
          zIndex: 2,
        },
        {
          id: 'high_z_rect',
          kind: 'rect',
          x: 0.5,
          y: 0.38,
          w: 0.16,
          h: 0.08,
          fill: '#1D4ED8',
          zIndex: 1,
        },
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
  const redBoxIdx = spy.draws.findIndex(
    (d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#DC2626',
  );
  const signTextIdx = spy.draws.findIndex(
    (d) => d.kind === 'text' && (d.text || '').includes('जूता घर'),
  );
  assert.ok(redBoxIdx >= 0, 'Expected red signboard box to be rendered');
  assert.ok(signTextIdx >= 0, 'Expected "जूता घर" text to be rendered');
  assert.ok(
    signTextIdx > redBoxIdx,
    `Expected "जूता घर" text (${signTextIdx}) to render AFTER red rounded_rect (${redBoxIdx})`,
  );

  const blueBoxIdx = spy.draws.findIndex(
    (d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#1D4ED8',
  );
  const highTextIdx = spy.draws.findIndex(
    (d) => d.kind === 'text' && (d.text || '').includes('मोची'),
  );
  assert.ok(blueBoxIdx >= 0 && highTextIdx > blueBoxIdx);
});

test('Fix 1 unit: resolveGroundedPropTargetY & shouldClampPropVerticalSafeZone contracts', () => {
  assert.equal(
    resolveGroundedPropTargetY({ footY: 860, bottomArtworkExtentPx: 42, isLargeGround: false }),
    818,
  );
  assert.equal(
    resolveGroundedPropTargetY({ footY: 860, bottomArtworkExtentPx: 42, isLargeGround: true }),
    860,
  );

  // lockFeetToGround: true -> handled by ground lock, never clamped upward
  assert.equal(
    shouldClampPropVerticalSafeZone({ lockFeetToGround: true, hasExplicitY: true, hasPropTravel: false }),
    false,
  );
  // lockFeetToGround: false or undefined with explicit y -> NEVER clamp authored airborne/close-up props
  assert.equal(
    shouldClampPropVerticalSafeZone({ lockFeetToGround: false, hasExplicitY: true, hasPropTravel: false }),
    false,
  );
  assert.equal(
    shouldClampPropVerticalSafeZone({ lockFeetToGround: undefined, hasExplicitY: true, hasPropTravel: false }),
    false,
  );
  assert.equal(
    shouldClampPropVerticalSafeZone({ lockFeetToGround: undefined, hasExplicitY: false, hasPropTravel: true }),
    false,
  );
});

test('Fix 1 scene: lockFeetToGround:true aligns prop bottom edge to stage footY while lockFeetToGround:false/undefined props are never clamped', () => {
  const width = 1080;
  const height = 1920;
  const spy = createBoundsAndTextSpyCtx(width, height);

  drawBlueprint2dScene({
    ctx: spy.ctx,
    width,
    height,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'जूते और उड़ता पत्थर',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'standing_hero',
          name: 'Hero',
          x: 0.72,
          y: 0.45,
          scale: 1.0,
          lockFeetToGround: true,
          customShapes: [
            { kind: 'rounded_rect', x: 0, y: 10, w: 32, h: 48, fill: '#475569', partRole: 'torso' },
            { kind: 'rounded_rect', x: -10, y: 60, w: 14, h: 38, fill: '#22C55E', partRole: 'left_leg' },
            { kind: 'rounded_rect', x: 10, y: 60, w: 14, h: 38, fill: '#22C55E', partRole: 'right_leg' },
          ],
        },
      ],
      props: [
        {
          id: 'grounded_shoe',
          type: 'custom',
          x: 0.25,
          y: 0.5, // Authored mid-frame, but lockFeetToGround:true must snap bottom edge to footY!
          scale: 1.0,
          lockFeetToGround: true,
          customShapes: [
            { kind: 'rounded_rect', x: 0, y: 0, w: 70, h: 44, fill: '#D97706' },
          ],
        },
        {
          id: 'explicit_false_prop',
          type: 'custom',
          x: 0.5,
          y: 0.88,
          scale: 1.0,
          lockFeetToGround: false,
          customShapes: [
            { kind: 'rounded_rect', x: 0, y: 0, w: 40, h: 30, fill: '#10B981' },
          ],
        },
        {
          id: 'undefined_lock_prop',
          type: 'custom',
          x: 0.82,
          y: 0.88,
          scale: 1.0,
          customShapes: [
            { kind: 'rounded_rect', x: 0, y: 0, w: 40, h: 30, fill: '#3B82F6' },
          ],
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 0.4,
    localSec: 0.4,
    sceneProgress: 0.4,
    ...scenePalette,
  });

  assert.equal(spy.getSaveDepth(), 0);
  const footDraws = spy.draws.filter(
    (d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#22C55E',
  );
  const shoeDraw = spy.draws.find(
    (d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#D97706',
  );
  const falseLockDraw = spy.draws.find(
    (d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#10B981',
  );
  const undefLockDraw = spy.draws.find(
    (d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#3B82F6',
  );

  assert.ok(footDraws.length >= 1, 'Expected grounded character feet');
  assert.ok(shoeDraw, 'Expected grounded shoe prop');
  assert.ok(falseLockDraw, 'Expected lockFeetToGround:false prop');
  assert.ok(undefLockDraw, 'Expected lockFeetToGround:undefined prop');

  const charFootBottomY = Math.max(...footDraws.map((d) => d.maxY));
  assert.ok(
    Math.abs(shoeDraw.maxY - charFootBottomY) <= 8,
    `Grounded shoe bottom (${shoeDraw.maxY.toFixed(1)}) should align with character foot bottom (${charFootBottomY.toFixed(1)})`,
  );

  const activeCam = computeCinematicCameraFrame({
    width,
    height,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'जूते और उड़ता पत्थर',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
    },
    sceneProgress: 0.4,
    pulse: baseDriver.energyPulse,
    globalSec: 0.4,
  });
  const expectedCamY88 =
    activeCam.pivotY + activeCam.offsetY + (height * 0.88 - activeCam.pivotY) * activeCam.stageScale;
  const falseCenterY = (falseLockDraw.minY + falseLockDraw.maxY) * 0.5;
  const undefCenterY = (undefLockDraw.minY + undefLockDraw.maxY) * 0.5;
  assert.ok(
    falseCenterY > height * 0.84 && Math.abs(falseCenterY - expectedCamY88) <= 6,
    `lockFeetToGround:false prop should stay un-clamped at authored y=0.88 (expected ~${expectedCamY88.toFixed(1)}), got ${falseCenterY.toFixed(1)}`,
  );
  assert.ok(
    undefCenterY > height * 0.84 && Math.abs(undefCenterY - expectedCamY88) <= 6,
    `lockFeetToGround:undefined prop should stay un-clamped at authored y=0.88 (expected ~${expectedCamY88.toFixed(1)}), got ${undefCenterY.toFixed(1)}`,
  );
});

test('Fix 1 validator: preserves lockFeetToGround:false and authored y without clamping', () => {
  const result = validateAndAutoFixBlueprint({
    title: 'Prop Grounding Test',
    shots: [
      {
        sceneType: 'cartoon_story',
        durationSec: 4,
        narration: 'टेस्ट दृश्य',
        props: [
          { id: 'grounded_box', type: 'box', x: 0.3, y: 0.86, lockFeetToGround: true },
          { id: 'free_prop', type: 'custom', x: 0.7, y: 0.88, lockFeetToGround: false },
        ],
      },
    ],
  });
  const props = (result.fixedObject as { shots: Array<{ props?: Array<Record<string, unknown>> }> }).shots[0].props ?? [];
  assert.equal(props[0].lockFeetToGround, true);
  assert.equal(props[0].y, 0.86);
  assert.equal(props[1].lockFeetToGround, false);
  assert.equal(props[1].y, 0.88);
});

test('Fix 3 scene: off-screen speaker renders top-middle narration pill instead of placing speech bubble over wrong character head', () => {
  const width = 1080;
  const height = 1920;
  const spy = createBoundsAndTextSpyCtx(width, height);

  drawBlueprint2dScene({
    ctx: spy.ctx,
    width,
    height,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'यह आकाशवाणी है',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      speakerCharacterId: 'offscreen_narrator',
      dialogueTurns: [
        {
          speakerCharacterId: 'offscreen_narrator',
          text: 'न्याय सबके लिए है',
          startNorm: 0,
          endNorm: 1,
        },
      ],
      characters: [
        {
          id: 'cobbler',
          name: 'मोची',
          x: 0.28,
          lockFeetToGround: true,
          speechBubble: { text: 'गलत बबल नहीं दिखना चाहिए' },
        },
        {
          id: 'customer',
          name: 'ग्राहक',
          x: 0.74,
          lockFeetToGround: true,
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
  const wrongBubbleText = spy.draws.find(
    (d) => d.kind === 'text' && (d.text || '').includes('गलत बबल'),
  );
  assert.equal(wrongBubbleText, undefined, 'Wrong on-screen character speech bubble must NOT render when speaker is offscreen');

  const pillTexts = spy.draws.filter(
    (d) => d.kind === 'text' && (d.text || '').includes('न्याय'),
  );
  assert.ok(pillTexts.length >= 1, 'Expected centered narration pill text to render');
  const pillCenterX =
    pillTexts.reduce((acc, d) => acc + (d.minX + d.maxX) * 0.5, 0) / pillTexts.length;
  const pillMinY = Math.min(...pillTexts.map((d) => d.minY));
  assert.ok(
    Math.abs(pillCenterX - width * 0.5) <= 28,
    `Expected narration pill centered horizontally near ${width * 0.5}, got ${pillCenterX.toFixed(1)}`,
  );
  assert.ok(
    pillMinY < height * 0.35,
    `Expected narration pill near top-middle zone (< ${height * 0.35}), got ${pillMinY.toFixed(1)}`,
  );
});

test('Fix 3 scene: when speakerCharacterId matches an on-screen character, bubble anchors above that speaker', () => {
  const width = 1280;
  const height = 720;
  const spy = createBoundsAndTextSpyCtx(width, height);

  drawBlueprint2dScene({
    ctx: spy.ctx,
    width,
    height,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'ग्राहक बोल रहा है',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      speakerCharacterId: 'customer',
      dialogueTurns: [
        {
          speakerCharacterId: 'customer',
          text: 'मेरे जूते बन गए?',
          startNorm: 0,
          endNorm: 1,
        },
      ],
      characters: [
        {
          id: 'cobbler',
          name: 'मोची',
          x: 0.25,
          lockFeetToGround: true,
        },
        {
          id: 'customer',
          name: 'ग्राहक',
          x: 0.78,
          lockFeetToGround: true,
        },
      ],
    },
    driverState: baseDriver,
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    ...scenePalette,
  });

  const bubbleTexts = spy.draws.filter(
    (d) => d.kind === 'text' && (d.text || '').includes('जूते बन'),
  );
  assert.ok(bubbleTexts.length >= 1, 'Expected customer speech bubble to render');
  const cx =
    bubbleTexts.reduce((acc, d) => acc + (d.minX + d.maxX) * 0.5, 0) / bubbleTexts.length;
  assert.ok(cx > width * 0.55, `Expected bubble anchored above right-side customer (> ${width * 0.55}), got ${cx.toFixed(1)}`);
});

test('Fix 4 unit: easing aliases normalize cleanly and match snake_case curves in cameraKeyframes', () => {
  assert.equal(normalizeBlueprintEasingAlias('easeIn'), 'ease_in');
  assert.equal(normalizeBlueprintEasingAlias('easeOut'), 'ease_out');
  assert.equal(normalizeBlueprintEasingAlias('easeInOut'), 'ease_in_out');
  assert.equal(normalizeBlueprintEasingAlias('easeInOutCubic'), 'ease_in_out_cubic');
  assert.equal(normalizeBlueprintEasingAlias('springSoft'), 'spring_soft');
  assert.equal(normalizeBlueprintEasingAlias('snappyExpo'), 'snappy_expo');

  for (const u of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    assert.equal(evaluateBlueprintEasing(u, 'easeIn' as any), evaluateBlueprintEasing(u, 'ease_in'));
    assert.equal(evaluateBlueprintEasing(u, 'easeOut' as any), evaluateBlueprintEasing(u, 'ease_out'));
    assert.equal(evaluateBlueprintEasing(u, 'easeInOut' as any), evaluateBlueprintEasing(u, 'ease_in_out'));
    assert.equal(evaluateBlueprintEasing(u, 'easeInOutCubic' as any), evaluateBlueprintEasing(u, 'ease_in_out_cubic'));
  }

  // easeIn at u=0.25 must be non-linear (0.25^3 = 0.015625, not 0.25)
  assert.ok(Math.abs(evaluateBlueprintEasing(0.25, 'easeIn' as any) - 0.015625) < 1e-6);

  const camCamel = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    sceneProgress: 0.25,
    pulse: 0,
    shot: {
      narration: 'test',
      cameraKeyframes: [
        { t: 0, zoom: 1, x: 0.5, y: 0.5 },
        { t: 1, zoom: 1.4, x: 0.7, y: 0.4, easing: 'easeInOut' as any },
      ],
    },
  });
  const camSnake = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    sceneProgress: 0.25,
    pulse: 0,
    shot: {
      narration: 'test',
      cameraKeyframes: [
        { t: 0, zoom: 1, x: 0.5, y: 0.5 },
        { t: 1, zoom: 1.4, x: 0.7, y: 0.4, easing: 'ease_in_out' },
      ],
    },
  });
  assert.equal(camCamel.stageScale, camSnake.stageScale);
  assert.equal(camCamel.offsetX, camSnake.offsetX);
  assert.equal(camCamel.offsetY, camSnake.offsetY);
});

test('Fix 4 defaults & parser: default FPS is 30 across renderer/presets and camelCase easing survives JSON import', () => {
  assert.equal(DEFAULT_VIDEO_FPS, 30);
  assert.equal(resolveRenderOutputSettings('9:16', '1080p').fps, 30);
  assert.equal(loadSavedRenderOutputPrefs().fps, 30);

  const sampleBlueprint = createSampleMasterBlueprintFile();
  assert.equal(sampleBlueprint.format?.fps, 30);

  const exported = buildCurrentStudioPresetFile({
    voiceMode: 'hi_madhur_male',
    bgmMode: 'auto_match',
    cinemaSfx: true,
    style: BUILTIN_CINEMA_STYLES[0],
    isStyleLocked: false,
  });
  assert.equal(exported.format?.fps, 30);

  const parsed = parseAndValidatePresetJson(
    JSON.stringify({
      presetName: 'Easing & Grounding Test',
      shots: [
        {
          sceneType: 'cartoon_story',
          durationSec: 4,
          narration: 'कैमरा टेस्ट',
          cameraKeyframes: [
            { t: 0, zoom: 1 },
            { t: 1, zoom: 1.25, easing: 'easeInOut' },
          ],
          props: [
            { id: 'box1', type: 'box', x: 0.5, y: 0.85, lockFeetToGround: true },
            { id: 'star1', type: 'star', x: 0.5, y: 0.2, lockFeetToGround: false },
          ],
        },
      ],
    }),
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const shot = parsed.preset.shots?.[0] ?? parsed.preset.content?.shots?.[0];
    assert.equal(shot?.cameraKeyframes?.[1]?.easing, 'ease_in_out');
    assert.equal(shot?.props?.[0]?.lockFeetToGround, true);
    assert.equal(shot?.props?.[1]?.lockFeetToGround, false);
  }
});

test('Regression: synthesized parametric character hair path sits snugly on head without double-Y offset', () => {
  const width = 1080;
  const height = 1920;
  let tf = [1, 0, 0, 1, 0, 0];
  let pts: Array<{ x: number; y: number }> = [];
  const stack: number[][] = [];
  const draws: Array<{ fill: string; minY: number; maxY: number; tf5: number }> = [];
  let curFill = '';
  const mapPt = (x: number, y: number) => ({
    x: tf[0] * x + tf[2] * y + tf[4],
    y: tf[1] * x + tf[3] * y + tf[5],
  });
  const mul = (a: number[], b: number[]) => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const ctx: any = {
    canvas: { width, height, getContext: () => ctx },
    save() {
      stack.push([...tf]);
    },
    restore() {
      if (stack.length) tf = stack.pop()!;
    },
    translate(x: number, y: number) {
      tf = mul(tf, [1, 0, 0, 1, x, y]);
    },
    scale(x: number, y: number) {
      tf = mul(tf, [x, 0, 0, y, 0, 0]);
    },
    rotate(r: number) {
      const c = Math.cos(r);
      const s = Math.sin(r);
      tf = mul(tf, [c, s, -s, c, 0, 0]);
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      tf = mul(tf, [a, b, c, d, e, f]);
    },
    setTransform(a: any, b?: any, c?: any, d?: any, e?: any, f?: any) {
      tf = typeof a === 'number' ? [a, b, c, d, e, f] : [1, 0, 0, 1, 0, 0];
    },
    setLineDash() {},
    beginPath() {
      pts = [];
    },
    closePath() {},
    moveTo(x: number, y: number) {
      pts.push(mapPt(x, y));
    },
    lineTo(x: number, y: number) {
      pts.push(mapPt(x, y));
    },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
      pts.push(mapPt(cx, cy), mapPt(x, y));
    },
    bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
      pts.push(mapPt(c1x, c1y), mapPt(c2x, c2y), mapPt(x, y));
    },
    arc(x: number, y: number, r: number) {
      pts.push(mapPt(x - r, y - r), mapPt(x + r, y + r));
    },
    arcTo() {},
    ellipse(x: number, y: number, rx: number, ry: number) {
      pts.push(mapPt(x - rx, y - ry), mapPt(x + rx, y + ry));
    },
    rect(x: number, y: number, w: number, h: number) {
      pts.push(mapPt(x, y), mapPt(x + w, y + h));
    },
    roundRect(x: number, y: number, w: number, h: number) {
      pts.push(mapPt(x, y), mapPt(x + w, y + h));
    },
    clip() {},
    fill() {
      if (pts.length > 0) {
        const ys = pts.map((p) => p.y);
        draws.push({
          fill: curFill,
          minY: Math.min(...ys),
          maxY: Math.max(...ys),
          tf5: tf[5],
        });
      }
    },
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    measureText: (t: string) => ({ width: t.length * 10 }),
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => ({
      tag: `lin(${Math.round(x0)},${Math.round(y0)}->${Math.round(x1)},${Math.round(y1)})`,
      addColorStop() {},
    }),
    createRadialGradient: (x0: number, y0: number, _r0: number, _x1: number, _y1: number, r1: number) => ({
      tag: `rad(${Math.round(x0)},${Math.round(y0)},r=${Math.round(r1)})`,
      addColorStop() {},
    }),
    get fillStyle() {
      return curFill;
    },
    set fillStyle(v: any) {
      curFill = typeof v === 'string' ? v : v?.tag || 'grad';
    },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  };

  drawBlueprint2dScene({
    ctx,
    width,
    height,
    shot: {
      id: 's_hair',
      durationSec: 4,
      sceneType: 'storm_night',
      characters: [
        {
          id: 'arjun',
          name: 'Arjun',
          x: 0.5,
          y: 0.84,
          scale: 1.05,
          lockFeetToGround: true,
          outfitColor: '#1E3A8A',
          accentColor: '#38BDF8',
          skinTone: '#F5C7A5',
          expression: 'shocked',
        },
      ],
    } as any,
    driverState: baseDriver,
    sceneProgress: 0.2,
    localSec: 0.8,
    globalSec: 0.8,
    ...scenePalette,
  });

  const head = draws.find((d) => d.fill.startsWith('rad(-3,-63'));
  const hair = draws.find((d) => d.fill.startsWith('lin(-5,-80'));
  assert.ok(head, 'Expected synthesized head radial fill to render');
  assert.ok(hair, 'Expected synthesized hair linear fill to render');
  assert.ok(
    Math.abs(head.tf5 - hair.tf5) < 25,
    `Hair transform Y (${hair.tf5.toFixed(1)}) drifted too far from head (${head.tf5.toFixed(1)})`,
  );
  assert.ok(
    hair.maxY > head.minY + 30,
    `Hair bottom (${hair.maxY.toFixed(1)}) must overlap upper crown of head (top=${head.minY.toFixed(1)})`,
  );
});

test('Grounding fix: zoom-safe foot clamping uses real captionTopY and never floats feet above horizonY', () => {
  const height = 1920;
  const horizonFloorY = height * 0.738;
  // Without zoom, real captionTopY (0.815) allows deeper grounded stance (~0.799) instead of legacy 0.757
  const groundedNormal = clampCharacterBottomSafeFootY({
    rawFootY: height * 0.84,
    height,
    hideHud: false,
    hideCaption: false,
    requestedScale: 1.05,
    safeStageTopY: height * 0.22,
    safeStageBottomY: height * 0.808,
    camStageScale: 1.0,
    camPivotY: height * 0.5,
    captionTopY: height * 0.815,
    minGroundHorizonY: horizonFloorY,
  });
  assert.ok(groundedNormal > height * 0.785, `Expected feet grounded deeper on floor (>78.5%), got ${(groundedNormal / height * 100).toFixed(2)}%`);
  assert.ok(groundedNormal < height * 0.815 - 10, 'Shoes must stay cleanly above real captionTopY');

  // Even at strong camera zoom (1.32x), zoom inverse-projection must NEVER lift feet above minGroundHorizonY
  const groundedZoomed = clampCharacterBottomSafeFootY({
    rawFootY: height * 0.84,
    height,
    hideHud: false,
    hideCaption: false,
    requestedScale: 1.05,
    safeStageTopY: height * 0.22,
    safeStageBottomY: height * 0.808,
    camStageScale: 1.32,
    camPivotY: height * 0.5,
    captionTopY: height * 0.815,
    minGroundHorizonY: horizonFloorY,
  });
  assert.ok(
    groundedZoomed >= horizonFloorY - 0.5,
    `Zoomed footY (${(groundedZoomed / height * 100).toFixed(2)}%) must stay on floor (>= 73.8%), never floating above horizon`,
  );
});

test('Local compiler cinematic defaults: volumetric_25d, lighting, cameraKeyframes, and ambient particles enabled by default', () => {
  assert.equal(DEFAULT_PRO_BLUEPRINT_CONFIG.renderMode, 'volumetric_25d');
  const compiled = compileScriptToV5BlueprintJson({
    script: 'एक रात अचानक बिजली चमकी। अर्जुन ने आसमान की ओर देखा और चौंक गया।',
    config: DEFAULT_PRO_BLUEPRINT_CONFIG,
  });
  assert.equal(compiled.storyboard.renderMode, 'volumetric_25d');
  const shot0 = compiled.storyboard.scenes[0]?.customAnim?.blueprintShot;
  assert.ok(shot0, 'Expected compiled shot 0');
  assert.ok((shot0.lighting?.volumetricLayers ?? 0) >= 2, 'Expected volumetricLayers >= 2 by default');
  assert.ok((shot0.lighting?.glowIntensity ?? 0) >= 1.0, 'Expected glowIntensity >= 1.0 by default');
  assert.ok((shot0.cameraKeyframes?.length ?? 0) >= 2, 'Expected default cameraKeyframes on compiled shot');
  assert.ok((shot0.particleEmitters?.length ?? 0) >= 1, 'Expected ambient particleEmitters on compiled shot');

  const compiled2d = compileScriptToV5BlueprintJson({
    script: 'एक साधारण कहानी।',
    config: { ...DEFAULT_PRO_BLUEPRINT_CONFIG, renderMode: '2d' },
  });
  assert.equal(compiled2d.storyboard.renderMode, '2d', 'Explicit 2d override must be preserved');
});


