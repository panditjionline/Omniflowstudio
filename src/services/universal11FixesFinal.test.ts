import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCreatureRigPartTransform,
  computeLocomotionStrideAngles,
  drawBlueprint2dScene,
} from './blueprint2dSceneEngine';
import { compositeDualFrameCrossDissolve } from './motionThemes';

type RecordedOp = {
  type: 'fill' | 'fillRect' | 'stroke' | 'fillText' | 'drawImage';
  args: unknown[];
  transform: [number, number, number, number, number, number];
  alpha: number;
};

function createRecordingCanvas(width: number, height: number) {
  const ops: RecordedOp[] = [];
  const stack: Array<{
    fillStyle: unknown;
    strokeStyle: unknown;
    lineWidth: number;
    font: string;
    alpha: number;
    transform: [number, number, number, number, number, number];
  }> = [];

  let currentFill: unknown = '#000000';
  let currentStroke: unknown = '#000000';
  let currentLineWidth = 1;
  let currentFont = '16px sans-serif';
  let currentAlpha = 1;
  let transforms: Array<[number, number, number, number, number, number]> = [[1, 0, 0, 1, 0, 0]];
  let lastPathBounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

  const mul = (
    a: [number, number, number, number, number, number],
    b: [number, number, number, number, number, number],
  ): [number, number, number, number, number, number] => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];

  const applyPt = (x: number, y: number) => {
    const m = transforms[transforms.length - 1];
    return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
  };

  const trackPt = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const p = applyPt(x, y);
    if (p.x < lastPathBounds.minX) lastPathBounds.minX = p.x;
    if (p.y < lastPathBounds.minY) lastPathBounds.minY = p.y;
    if (p.x > lastPathBounds.maxX) lastPathBounds.maxX = p.x;
    if (p.y > lastPathBounds.maxY) lastPathBounds.maxY = p.y;
  };

  const trackRect = (x: number, y: number, w: number, h: number) => {
    trackPt(x, y);
    trackPt(x + w, y);
    trackPt(x, y + h);
    trackPt(x + w, y + h);
  };

  const ctx = {
    canvas: { width, height },
    get fillStyle() { return currentFill; },
    set fillStyle(v: unknown) { currentFill = v; },
    get strokeStyle() { return currentStroke; },
    set strokeStyle(v: unknown) { currentStroke = v; },
    get lineWidth() { return currentLineWidth; },
    set lineWidth(v: number) { currentLineWidth = v; },
    get font() { return currentFont; },
    set font(v: string) { currentFont = v; },
    get globalAlpha() { return currentAlpha; },
    set globalAlpha(v: number) { if (Number.isFinite(v)) currentAlpha = v; },
    textAlign: 'center',
    textBaseline: 'middle',
    lineCap: 'round',
    lineJoin: 'round',
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save() {
      stack.push({
        fillStyle: currentFill,
        strokeStyle: currentStroke,
        lineWidth: currentLineWidth,
        font: currentFont,
        alpha: currentAlpha,
        transform: [...transforms[transforms.length - 1]],
      });
    },
    restore() {
      const prev = stack.pop();
      if (prev) {
        currentFill = prev.fillStyle;
        currentStroke = prev.strokeStyle;
        currentLineWidth = prev.lineWidth;
        currentFont = prev.font;
        currentAlpha = prev.alpha;
        transforms[transforms.length - 1] = prev.transform;
      }
    },
    translate(x: number, y: number) {
      transforms[transforms.length - 1] = mul(transforms[transforms.length - 1], [1, 0, 0, 1, x, y]);
    },
    scale(x: number, y: number) {
      transforms[transforms.length - 1] = mul(transforms[transforms.length - 1], [x, 0, 0, y, 0, 0]);
    },
    rotate(rad: number) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      transforms[transforms.length - 1] = mul(transforms[transforms.length - 1], [c, s, -s, c, 0, 0]);
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      transforms[transforms.length - 1] = mul(transforms[transforms.length - 1], [a, b, c, d, e, f]);
    },
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      transforms[transforms.length - 1] = [a, b, c, d, e, f];
    },
    getTransform() {
      const m = transforms[transforms.length - 1];
      return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] };
    },
    beginPath() {
      lastPathBounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    },
    closePath() {},
    moveTo(x: number, y: number) { trackPt(x, y); },
    lineTo(x: number, y: number) { trackPt(x, y); },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) { trackPt(cx, cy); trackPt(x, y); },
    bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
      trackPt(c1x, c1y); trackPt(c2x, c2y); trackPt(x, y);
    },
    arcTo(x1: number, y1: number, x2: number, y2: number) { trackPt(x1, y1); trackPt(x2, y2); },
    arc(x: number, y: number, r: number) { trackRect(x - r, y - r, r * 2, r * 2); },
    ellipse(x: number, y: number, rx: number, ry: number) { trackRect(x - rx, y - ry, rx * 2, ry * 2); },
    rect(x: number, y: number, w: number, h: number) { trackRect(x, y, w, h); },
    roundRect(x: number, y: number, w: number, h: number) { trackRect(x, y, w, h); },
    fillRect(x: number, y: number, w: number, h: number) {
      lastPathBounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      trackRect(x, y, w, h);
      ops.push({ type: 'fillRect', args: [currentFill, lastPathBounds], transform: [...transforms[transforms.length - 1]], alpha: currentAlpha });
    },
    strokeRect() {},
    clearRect() {},
    clip() {},
    fill() {
      ops.push({ type: 'fill', args: [currentFill, lastPathBounds], transform: [...transforms[transforms.length - 1]], alpha: currentAlpha });
    },
    stroke() {
      ops.push({ type: 'stroke', args: [currentStroke, lastPathBounds], transform: [...transforms[transforms.length - 1]], alpha: currentAlpha });
    },
    fillText(text: string, x: number, y: number) {
      ops.push({ type: 'fillText', args: [text, x, y, currentFill], transform: [...transforms[transforms.length - 1]], alpha: currentAlpha });
    },
    strokeText() {},
    measureText(text: string) {
      const m = /([0-9]+(?:\.[0-9]+)?)px/.exec(currentFont);
      const px = m ? Number(m[1]) : 16;
      return {
        width: text.length * px * 0.52,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: text.length * px * 0.52,
        actualBoundingBoxAscent: px * 0.72,
        actualBoundingBoxDescent: px * 0.22,
      };
    },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createPattern() { return null; },
    setLineDash() {},
    getLineDash() { return []; },
    drawImage() {
      ops.push({ type: 'drawImage', args: [], transform: [...transforms[transforms.length - 1]], alpha: currentAlpha });
    },
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

const NEUTRAL_DRIVER = {
  mouthOpenness: 0.1,
  blinkAmount: 0,
  gestureBoost: 0,
  impactBoost: 0,
  headTiltRad: 0,
  energyPulse: 0,
  customOverlayDraws: [],
};

test('Universal 11 (Fix 1 & 11): Name pill tight above hair/head at full opacity=1 during fromX->toX travel', () => {
  for (const progress of [0.0, 0.5, 1.0]) {
    const { ctx, ops } = createRecordingCanvas(1280, 720);
    // Simulate stale leaked ctx.globalAlpha from an earlier render pass
    ctx.globalAlpha = 0.62;
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: {
        id: 'u1',
        durationSec: 4,
        sceneType: 'cartoon_story',
        background: 'minimal_studio',
        characters: [
          {
            characterId: 'hero',
            name: 'Rohan',
            style: 'custom',
            fromX: 0.2,
            toX: 0.8,
            y: 0.76,
            scale: 1,
            customShapes: [
              { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 18, fill: '#f1c27d' },
              { kind: 'arc', partRole: 'hair', x: 0, y: -56, r: 19, startAngle: 180, endAngle: 360, fill: '#1e293b' },
              { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 34, h: 42, fill: '#2563eb' },
              { kind: 'rect', partRole: 'left_leg', x: -8, y: 28, w: 10, h: 36, fill: '#0f172a' },
              { kind: 'rect', partRole: 'right_leg', x: 8, y: 28, w: 10, h: 36, fill: '#0f172a' },
            ],
          },
        ],
      } as never,
      driverState: NEUTRAL_DRIVER,
      globalSec: progress * 4,
      localSec: progress * 4,
      sceneProgress: progress,
      primaryBg: '#0b1020',
      secondaryBg: '#162040',
      accentColor: '#f59e0b',
      metallicAccent: '#fbbf24',
      brandName: 'TestBrand',
    });
    const torsoOp = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#2563eb');
    const headOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#f1c27d');
    const pillOp = ops.find((o) => o.type === 'fillText' && String(o.args[0]) === 'Rohan');
    assert.ok(torsoOp && headOp && pillOp, `Expected torso, head, and pill at progress=${progress}`);
    assert.ok(torsoOp.alpha >= 0.99, `Expected character opacity guarded to 1.0, got ${torsoOp.alpha}`);
    const headB = headOp.args[1] as { minY: number };
    const m = pillOp.transform;
    const pillCy = m[1] * (pillOp.args[1] as number) + m[3] * (pillOp.args[2] as number) + m[5];
    const gap = headB.minY - pillCy;
    assert.ok(gap >= 16 && gap <= 46, `Expected tight ~14px clearance pill above hair/head, got center-gap=${gap.toFixed(1)}px`);
  }
});

test('Universal 11 (Fix 2): Speech bubble stays strictly below top backgroundShapes header badge', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'u2',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      hideHud: true,
      backgroundShapes: [
        { kind: 'badge', x: 50, y: 10, text: 'Top Scene Header Banner', fontSize: 30, fill: '#facc15' },
      ],
      dialogueTurns: [
        { speakerId: 'a', text: 'First turn text', startSec: 0, endSec: 2 },
        { speakerId: 'b', text: 'Second turn reply cleanly below banner', startSec: 2, endSec: 4 },
      ],
      characters: [
        { characterId: 'a', name: 'A', style: 'cartoon', x: 0.3, y: 0.72, scale: 1 },
        { characterId: 'b', name: 'B', style: 'cartoon', x: 0.7, y: 0.56, scale: 1 },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER,
    globalSec: 2.8,
    localSec: 2.8,
    sceneProgress: 0.7,
    primaryBg: '#0b1020',
    secondaryBg: '#162040',
    accentColor: '#f59e0b',
    metallicAccent: '#fbbf24',
    brandName: 'TestBrand',
  });
  const bubbleTextOp = ops.find((o) => o.type === 'fillText' && String(o.args[0]).includes('Second turn'));
  assert.ok(bubbleTextOp, 'Expected Turn 2 speech bubble text rendered');
  const m = bubbleTextOp.transform;
  const bubbleTextY = m[1] * (bubbleTextOp.args[1] as number) + m[3] * (bubbleTextOp.args[2] as number) + m[5];
  // Top header badge is centered at y=10% = 72px, estH ~49.5px -> bottom ~97px -> +14px safe >= 111px
  assert.ok(bubbleTextY >= 108, `Expected bubble text below top backgroundShapes header (>=108px), got ${bubbleTextY.toFixed(1)}px`);
});

test('Universal 11 (Fix 3): pose="meditating" draws folded lotus legs strictly BEHIND pelvis/dhoti while protruding visibly outside', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'u3',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      characters: [
        {
          characterId: 'sage_1',
          name: 'Sage',
          style: 'custom',
          pose: 'meditating',
          action: 'meditating',
          x: 0.5,
          y: 0.78,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 18, fill: '#f1c27d' },
            { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 36, h: 42, fill: '#ea580c' },
            { kind: 'rect', partRole: 'pelvis', x: 0, y: 16, w: 40, h: 24, fill: '#fde047' },
            { kind: 'rect', partRole: 'left_leg', x: -10, y: 30, w: 12, h: 40, fill: '#9a3412' },
            { kind: 'rect', partRole: 'right_leg', x: 10, y: 30, w: 12, h: 40, fill: '#7c2d12' },
          ],
        },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0b1020',
    secondaryBg: '#162040',
    accentColor: '#f59e0b',
    metallicAccent: '#fbbf24',
    brandName: 'TestBrand',
  });
  const pelvisIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#fde047');
  const leftLegIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#9a3412');
  const rightLegIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#7c2d12');
  assert.ok(pelvisIdx >= 0 && leftLegIdx >= 0 && leftLegIdx < pelvisIdx && rightLegIdx >= 0 && rightLegIdx < pelvisIdx, `Expected meditating legs (${leftLegIdx}, ${rightLegIdx}) rendered strictly BEHIND pelvis (${pelvisIdx})`);
  const pb = ops[pelvisIdx].args[1] as { minX: number; maxX: number; maxY: number };
  const lb = ops[leftLegIdx].args[1] as { minX: number; maxX: number; maxY: number };
  const rb = ops[rightLegIdx].args[1] as { minX: number; maxX: number; maxY: number };
  assert.ok(lb.minX < pb.minX - 2 || rb.maxX > pb.maxX + 2, `Expected folded lotus knees protruding beside pelvis (${pb.minX.toFixed(1)}..${pb.maxX.toFixed(1)}), got leftMinX=${lb.minX.toFixed(1)}, rightMaxX=${rb.maxX.toFixed(1)}`);
});

test('Universal 11 (Fix 4 & 5): action="namaste" palms meet at chest center and running strides balance at ±20°', () => {
  const stride = computeLocomotionStrideAngles({ stridePhaseRad: Math.PI * 0.5, isRunning: true, isWalking: false });
  assert.ok(Math.abs(Math.abs((stride.leftLegHipRad * 180) / Math.PI) - 20) <= 0.5);
  assert.ok(Math.abs(stride.leftLegHipRad + stride.rightLegHipRad) < 1e-6);

  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'u4',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      characters: [
        {
          characterId: 'namaste_hero',
          name: 'Dev',
          style: 'custom',
          action: 'namaste',
          x: 0.5,
          y: 0.78,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 16, fill: '#f1c27d' },
            { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 36, h: 42, fill: '#ea580c' },
            { kind: 'rect', partRole: 'left_upper_arm', x: -22, y: -22, w: 8, h: 20, fill: '#c2410c' },
            { kind: 'rect', partRole: 'left_forearm', x: -22, y: -2, w: 8, h: 20, fill: '#9a3412' },
            { kind: 'rect', partRole: 'left_hand', x: -22, y: 12, w: 8, h: 10, fill: '#f59e0b' },
            { kind: 'rect', partRole: 'right_upper_arm', x: 22, y: -22, w: 8, h: 20, fill: '#2563eb' },
            { kind: 'rect', partRole: 'right_forearm', x: 22, y: -2, w: 8, h: 20, fill: '#1d4ed8' },
            { kind: 'rect', partRole: 'right_hand', x: 22, y: 12, w: 8, h: 10, fill: '#38bdf8' },
          ],
        },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER,
    globalSec: 0,
    localSec: 0,
    sceneProgress: 0.25,
    primaryBg: '#0b1020',
    secondaryBg: '#162040',
    accentColor: '#f59e0b',
    metallicAccent: '#fbbf24',
    brandName: 'TestBrand',
  });
  const lh = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#f59e0b');
  const rh = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#38bdf8');
  assert.ok(lh && rh, 'Expected both namaste hands rendered');
  const lb = lh.args[1] as { minX: number; maxX: number };
  const rb = rh.args[1] as { minX: number; maxX: number };
  const gapPx = rb.minX - lb.maxX;
  assert.ok(gapPx <= 4, `Expected left and right palms to touch/meet cleanly at chest center (gap=${gapPx.toFixed(1)}px)`);
});

test('Universal 11 (Fix 6): Seated rider preserves explicit horizontal saddle offset & authored y during mount travel', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'u6',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      hideHud: true,
      characters: [
        {
          characterId: 'rider_1',
          name: 'Rider',
          style: 'custom',
          pose: 'seated',
          action: 'driving',
          lockFeetToGround: false,
          // Deliberate -0.05 saddle offset relative to mount fromX=0.25
          fromX: 0.20,
          toX: 0.70,
          y: 0.65,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 16, fill: '#f1c27d' },
            { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 30, h: 40, fill: '#dc2626' },
            { kind: 'rect', partRole: 'left_leg', x: -8, y: 24, w: 9, h: 32, fill: '#1e293b' },
            { kind: 'rect', partRole: 'right_leg', x: 8, y: 24, w: 9, h: 32, fill: '#1e293b' },
          ],
        },
      ],
      props: [
        {
          id: 'horse_mount',
          type: 'custom',
          fromX: 0.25,
          toX: 0.75,
          y: 0.75,
          scale: 1.0,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'body', x: 0, y: 0, w: 90, h: 32, fill: '#78350f' },
            { kind: 'rect', partRole: 'front_left_leg', x: 28, y: 24, w: 10, h: 36, fill: '#451a03' },
            { kind: 'rect', partRole: 'back_left_leg', x: -28, y: 24, w: 10, h: 36, fill: '#451a03' },
          ],
        } as never,
      ],
    } as never,
    driverState: NEUTRAL_DRIVER,
    globalSec: 2.0,
    localSec: 2.0,
    sceneProgress: 0.5,
    primaryBg: '#0b1020',
    secondaryBg: '#162040',
    accentColor: '#f59e0b',
    metallicAccent: '#fbbf24',
    brandName: 'TestBrand',
  });
  const riderTorso = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#dc2626');
  const horseBody = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#78350f');
  assert.ok(riderTorso && horseBody, 'Expected rider and horse rendered');
  const rb = riderTorso.args[1] as { minX: number; maxX: number };
  const hb = horseBody.args[1] as { minX: number; maxX: number };
  const riderCx = (rb.minX + rb.maxX) * 0.5;
  const horseCx = (hb.minX + hb.maxX) * 0.5;
  // Authored horizontal offset is -0.05 * 1280 = -64px; ensure rider stays offset behind horse center (not snapped to +saddleCenter)
  assert.ok(horseCx - riderCx >= 32, `Expected authored saddle offset preserved (~64px), got horseCx-riderCx=${(horseCx - riderCx).toFixed(1)}px`);
});

test('Universal 11 (Fix 7, 8, 9, 10, 11): Quadruped diagonal gait + zIndex:0 leg depth, rotate origin pivot, top-left pillar, flash_impact', () => {
  // Fix 8: Diagonal trot gait & travelDir sign flip
  const fl = computeCreatureRigPartTransform({ partRole: 'front_left_leg', globalSec: 0.4, isMoving: true, travelDir: 1 });
  const br = computeCreatureRigPartTransform({ partRole: 'back_right_leg', globalSec: 0.4, isMoving: true, travelDir: 1 });
  const fr = computeCreatureRigPartTransform({ partRole: 'front_right_leg', globalSec: 0.4, isMoving: true, travelDir: 1 });
  const flRev = computeCreatureRigPartTransform({ partRole: 'front_left_leg', globalSec: 0.4, isMoving: true, travelDir: -1 });
  assert.ok(Math.abs(fl.rotationRad - br.rotationRad) < 1e-6, 'Expected front_left and back_right synchronized in diagonal walk');
  assert.ok(Math.abs(fl.rotationRad + fr.rotationRad) < 1e-6, 'Expected diagonal pairs opposite phase');
  assert.ok(Math.abs(fl.rotationRad + flRev.rotationRad) < 1e-6, 'Expected travelDir=-1 to mirror leg swing direction');

  // Fix 8 zIndex:0 legs behind zIndex:0 torso + Fix 9 wing M 0 0 rotate pivot + Fix 10 top-left pillar
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'u8910',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      hideHud: true,
      cameraKeyframes: [
        { timeSec: 0, x: 0.5, y: 0.5, zoom: 1 },
        { timeSec: 4, x: 0.5, y: 0.5, zoom: 1 },
      ],
      backgroundShapes: [
        // Top-left pillar without explicit anchor (top edge at y=0)
        { kind: 'rect', x: 10, y: 0, w: 8, h: 60, fill: '#64748b' },
      ],
      props: [
        {
          id: 'horse_z0',
          type: 'custom_prop',
          fromX: 0.2,
          toX: 0.8,
          y: 0.72,
          scale: 1,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', zIndex: 0, x: 0, y: -10, w: 68, h: 28, fill: '#92400e' },
            { kind: 'rect', partRole: 'front_left_leg', zIndex: 0, x: 20, y: 18, w: 10, h: 30, fill: '#451a03' },
            { kind: 'rect', partRole: 'back_left_leg', zIndex: 0, x: -20, y: 18, w: 10, h: 30, fill: '#451a03' },
          ],
        },
        {
          id: 'bird_wing',
          type: 'custom_prop',
          x: 0.5,
          y: 0.4,
          scale: 1,
          customShapes: [
            {
              kind: 'path',
              x: 20,
              y: -10,
              d: 'M 0 0 L 40 0 L 40 16 Z',
              fill: '#38bdf8',
              motion: { type: 'rotate', amp: 0.4, speed: 3 },
            },
          ],
        },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER,
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.2,
    primaryBg: '#0b1020',
    secondaryBg: '#162040',
    accentColor: '#f59e0b',
    metallicAccent: '#fbbf24',
    brandName: 'TestBrand',
  });

  // Pillar converted to center-origin (y=0..60% = 0..432px, with ~1.077x bgScale overscan around y=360 -> -27.7..437.5px)
  const pillarOp = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#64748b');
  assert.ok(pillarOp, 'Expected top-left backgroundShapes pillar drawn');
  const pb = pillarOp.args[1] as { minY: number; maxY: number };
  assert.ok(
    pb.minY >= -36 && pb.minY <= 12 && pb.maxY >= 420,
    `Expected pillar converted to top-left (y=0..60%), got minY=${pb.minY.toFixed(1)}, maxY=${pb.maxY.toFixed(1)}`,
  );

  // zIndex:0 quadruped legs strictly behind zIndex:0 torso
  const legIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#451a03');
  const torsoIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#92400e');
  assert.ok(legIdx >= 0 && legIdx < torsoIdx, `Expected zIndex:0 quadruped leg (${legIdx}) behind torso (${torsoIdx})`);

  // Wing M 0 0 path pivots right at attachment (x=20, y=-10) in prop space so moveTo(0,0) lands near prop center + (20, -10)
  const wingOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#38bdf8');
  assert.ok(wingOp, 'Expected rotating wing path drawn');
  const wm = wingOp.transform;
  const rotDeg = Math.abs((Math.atan2(wm[1], wm[0]) * 180) / Math.PI);
  assert.ok(rotDeg > 2, `Expected active wing rotation, got ${rotDeg.toFixed(2)}°`);

  // Fix 11: flash_impact veil subtle (<=0.25)
  const comp = createRecordingCanvas(640, 360);
  const { ctx: scratch } = createRecordingCanvas(640, 360);
  compositeDualFrameCrossDissolve({
    ctx: comp.ctx,
    width: 640,
    height: 360,
    progress: 0.4,
    transition: 'flash_impact',
    scratchCanvas: { width: 640, height: 360, getContext: () => scratch } as unknown as HTMLCanvasElement,
    drawPrev: () => 'prev',
    drawNext: () => 'next',
  });
  const flashOp = comp.ops.find((o) => o.type === 'fillRect' && String(o.args[0]).includes('255, 246, 224'));
  assert.ok(flashOp, 'Expected flash_impact fillRect');
  const flashMatch = /,\s*([0-9.]+)\)$/.exec(String(flashOp.args[0]));
  assert.ok(flashMatch && Number(flashMatch[1]) <= 0.145, `Expected flash_impact veil <= 0.14, got ${flashOp.args[0]}`);
});

test('Permanent 8 Fixes (Round 5): Companion pillar cap/base lock, flicker >= 0.78 on badge/text, rect header bubble clearance, flush horse saddle & rear tail attachment', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'p8_main',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      hideHud: true,
      backgroundShapes: [
        // Top-left full-height pillar + companion cap & base at same x=15
        { kind: 'rect', x: 15, y: 12, w: 6, h: 72, fill: '#475569' },
        { kind: 'rect', x: 13, y: 12, w: 10, h: 4, fill: '#94a3b8' },
        { kind: 'rect', x: 13, y: 80, w: 10, h: 4, fill: '#cbd5e1' },
        // Top header rect container
        { kind: 'rounded_rect', x: 50, y: 10, w: 46, h: 12, fill: '#1e293b' },
        // Flickering badge label whose opacity must never drop below 0.78
        { kind: 'badge', x: 50, y: 10, text: 'Flicker Safe Title', fontSize: 22, fill: '#facc15', motion: { type: 'flicker', speed: 24, amp: 1 } },
      ],
      dialogueTurns: [
        { speakerId: 'rider', text: 'First turn', durationSec: 1.5 },
        { speakerId: 'rider', text: 'Second turn active right below rect banner', durationSec: 2.5 },
      ],
      characters: [
        {
          characterId: 'rider',
          name: 'Cavalier',
          style: 'custom',
          pose: 'seated',
          action: 'driving',
          lockFeetToGround: false,
          x: 0.48,
          y: 0.62,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 16, fill: '#f1c27d' },
            { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 30, h: 40, fill: '#dc2626' },
            { kind: 'rect', partRole: 'pelvis', x: 0, y: 12, w: 32, h: 16, fill: '#b91c1c' },
            { kind: 'rect', partRole: 'left_leg', x: -8, y: 24, w: 9, h: 32, fill: '#1e293b' },
            { kind: 'rect', partRole: 'right_leg', x: 8, y: 24, w: 9, h: 32, fill: '#1e293b' },
          ],
        },
      ],
      props: [
        {
          id: 'steed_1',
          type: 'custom_prop',
          fromX: 0.45,
          toX: 0.65,
          y: 0.74,
          scale: 1.1,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', zIndex: 0, x: 0, y: -6, w: 86, h: 30, fill: '#78350f' },
            { kind: 'rect', partRole: 'front_left_leg', zIndex: 0, x: 24, y: 20, w: 10, h: 34, fill: '#451a03' },
            { kind: 'rect', partRole: 'back_left_leg', zIndex: 0, x: -24, y: 20, w: 10, h: 34, fill: '#451a03' },
            // Left-extending tail authored AFTER torso at same zIndex — must render behind torso!
            { kind: 'path', partRole: 'tail', zIndex: 0, x: -43, y: -8, d: 'M 0 0 Q -26 6 -34 26 L -22 28 Q -16 12 0 6 Z', fill: '#a16207' },
          ],
        },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.85,
    localSec: 1.85,
    sceneProgress: 1.85 / 4,
    primaryBg: '#0b1020',
    secondaryBg: '#162040',
    accentColor: '#f59e0b',
    metallicAccent: '#fbbf24',
    brandName: 'TestBrand',
  });

  // 1. Companion pillar cap/base lock to normalized top-left pillar bounds
  const pillarOp = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#475569');
  const capOp = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#94a3b8');
  const baseOp = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#cbd5e1');
  assert.ok(pillarOp && capOp && baseOp, 'Expected pillar, cap, and base rendered');
  const pillB = pillarOp.args[1] as { minY: number; maxY: number };
  const capB = capOp.args[1] as { minY: number; maxY: number };
  const baseB = baseOp.args[1] as { minY: number; maxY: number };
  assert.ok(Math.abs(capB.minY - pillB.minY) <= 12, `Expected pillar top cap locked to pillar top (${pillB.minY.toFixed(1)} vs ${capB.minY.toFixed(1)})`);
  assert.ok(Math.abs(baseB.maxY - pillB.maxY) <= 12, `Expected pillar base locked to pillar bottom (${pillB.maxY.toFixed(1)} vs ${baseB.maxY.toFixed(1)})`);

  // 2. Flickering badge opacity never drops below 0.78
  const badgeTexts = ops.filter((o) => o.type === 'fillText' && String(o.args[0]).includes('Flicker Safe Title'));
  assert.ok(badgeTexts.length > 0 && badgeTexts.every((o) => o.alpha >= 0.78), `Expected badge flicker alpha >= 0.78, got ${badgeTexts.map((o) => o.alpha)}`);

  // 3. Explicit durationSec switched cleanly at t=1.85s (> 1.5s) and stayed below top rect header
  const secondTurnOp = ops.find((o) => o.type === 'fillText' && String(o.args[0]).includes('Second turn active'));
  assert.ok(secondTurnOp, 'Expected Turn 2 speech bubble active after 1.5s boundary');
  const bm = secondTurnOp.transform;
  const bubbleTextY = bm[1] * (secondTurnOp.args[1] as number) + bm[3] * (secondTurnOp.args[2] as number) + bm[5];
  assert.ok(bubbleTextY >= 120, `Expected speech bubble pushed cleanly below top rect header (>=120px), got ${bubbleTextY.toFixed(1)}px`);

  // 4. Tail renders strictly BEHIND torso even when authored after torso at same zIndex:0
  const tailIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#a16207');
  const steedTorsoIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#78350f');
  assert.ok(tailIdx >= 0 && steedTorsoIdx >= 0 && tailIdx < steedTorsoIdx, `Expected prop tail (${tailIdx}) behind body (${steedTorsoIdx})`);

  // 5. Seated rider pelvis bottom contacts or overlaps horse saddle top (zero air-gap hover!)
  const pelvisOp = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#b91c1c');
  const steedTorsoOp = ops[steedTorsoIdx];
  assert.ok(pelvisOp && steedTorsoOp, 'Expected rider pelvis and horse saddle rendered');
  const pelvB = pelvisOp.args[1] as { maxY: number };
  const horseB = steedTorsoOp.args[1] as { minY: number };
  const airGap = horseB.minY - pelvB.maxY;
  assert.ok(airGap <= 1, `Expected zero air gap between rider pelvis bottom (${pelvB.maxY.toFixed(1)}) and horse saddle top (${horseB.minY.toFixed(1)}), got gap=${airGap.toFixed(1)}px`);
});
