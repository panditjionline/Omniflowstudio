import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCreatureRigPartTransform,
  computeLocomotionStrideAngles,
  drawBlueprint2dScene,
} from './blueprint2dSceneEngine';
import { compositeDualFrameCrossDissolve } from './motionThemes';

function createRecordingCanvas(width = 1280, height = 720) {
  const ops: Array<{ type: string; args: unknown[]; transform: number[]; alpha: number }> = [];
  const transforms: number[][] = [[1, 0, 0, 1, 0, 0]];
  const alphas: number[] = [1];
  let currentFill: unknown = '';
  let currentStroke: unknown = '';
  let currentFont = '16px sans-serif';
  let currentAlpha = 1;
  let lastPathBounds: { minX: number; maxX: number; minY: number; maxY: number } | null = null;

  const mult = (m: number[], n: number[]) => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];

  const applyPt = (x: number, y: number) => {
    const m = transforms[transforms.length - 1];
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  };

  const trackRect = (x: number, y: number, w: number, h: number) => {
    const pts = [applyPt(x, y), applyPt(x + w, y), applyPt(x + w, y + h), applyPt(x, y + h)];
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    lastPathBounds = {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  };

  const ctx = {
    canvas: { width, height },
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(v: unknown) {
      currentFill = v;
    },
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(v: unknown) {
      currentStroke = v;
    },
    get font() {
      return currentFont;
    },
    set font(v: string) {
      currentFont = v;
    },
    get globalAlpha() {
      return currentAlpha;
    },
    set globalAlpha(v: number) {
      currentAlpha = v;
    },
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    textAlign: 'center',
    textBaseline: 'middle',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    save() {
      transforms.push([...transforms[transforms.length - 1]]);
      alphas.push(currentAlpha);
    },
    restore() {
      if (transforms.length > 1) transforms.pop();
      if (alphas.length > 1) currentAlpha = alphas.pop()!;
    },
    getTransform() {
      const m = transforms[transforms.length - 1];
      return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] };
    },
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      transforms[transforms.length - 1] = [a, b, c, d, e, f];
    },
    translate(x: number, y: number) {
      transforms[transforms.length - 1] = mult(transforms[transforms.length - 1], [1, 0, 0, 1, x, y]);
    },
    scale(x: number, y: number) {
      transforms[transforms.length - 1] = mult(transforms[transforms.length - 1], [x, 0, 0, y, 0, 0]);
    },
    rotate(rad: number) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      transforms[transforms.length - 1] = mult(transforms[transforms.length - 1], [c, s, -s, c, 0, 0]);
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      transforms[transforms.length - 1] = mult(transforms[transforms.length - 1], [a, b, c, d, e, f]);
    },
    beginPath() {
      lastPathBounds = null;
    },
    closePath() {},
    moveTo(x: number, y: number) {
      const [px, py] = applyPt(x, y);
      lastPathBounds = lastPathBounds
        ? {
            minX: Math.min(lastPathBounds.minX, px),
            maxX: Math.max(lastPathBounds.maxX, px),
            minY: Math.min(lastPathBounds.minY, py),
            maxY: Math.max(lastPathBounds.maxY, py),
          }
        : { minX: px, maxX: px, minY: py, maxY: py };
    },
    lineTo(x: number, y: number) {
      this.moveTo(x, y);
    },
    quadraticCurveTo(_cx: number, _cy: number, x: number, y: number) {
      this.moveTo(x, y);
    },
    bezierCurveTo(_c1x: number, _c1y: number, _c2x: number, _c2y: number, x: number, y: number) {
      this.moveTo(x, y);
    },
    arcTo(_x1: number, _y1: number, x2: number, y2: number) {
      this.moveTo(x2, y2);
    },
    arc(x: number, y: number, r: number) {
      const [x0, y0] = applyPt(x - r, y - r);
      const [x1, y1] = applyPt(x + r, y + r);
      lastPathBounds = {
        minX: Math.min(x0, x1),
        maxX: Math.max(x0, x1),
        minY: Math.min(y0, y1),
        maxY: Math.max(y0, y1),
      };
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      trackRect(x - rx, y - ry, rx * 2, ry * 2);
    },
    rect(x: number, y: number, w: number, h: number) {
      trackRect(x, y, w, h);
    },
    roundRect(x: number, y: number, w: number, h: number) {
      trackRect(x, y, w, h);
    },
    fillRect(x: number, y: number, w: number, h: number) {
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
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createPattern() {
      return null;
    },
    setLineDash() {},
    getLineDash() {
      return [];
    },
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

test('Fix 1: Name pill stays tight above standard head and visible across full fromX->toX travel', () => {
  for (const progress of [0.0, 0.5, 1.0]) {
    const { ctx, ops } = createRecordingCanvas(1280, 720);
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: {
        id: 'np1',
        durationSec: 4,
        sceneType: 'cartoon_story',
        background: 'minimal_studio',
        characters: [
          {
            characterId: 'traveler',
            name: 'Aarav',
            style: 'custom',
            fromX: 0.18,
            toX: 0.82,
            y: 0.74,
            scale: 1,
            customShapes: [
              { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 20, fill: '#f1c27d' },
              { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 34, h: 42, fill: '#2563eb' },
              { kind: 'rect', partRole: 'left_leg', x: -8, y: 28, w: 10, h: 36, fill: '#1e293b' },
              { kind: 'rect', partRole: 'right_leg', x: 8, y: 28, w: 10, h: 36, fill: '#1e293b' },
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
    const headOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#f1c27d');
    const pillOp = ops.find((o) => o.type === 'fillText' && String(o.args[0]) === 'Aarav');
    assert.ok(headOp && pillOp, `Expected head and name pill visible at progress=${progress}`);
    const headB = headOp.args[1] as { minY: number };
    const m = pillOp.transform;
    const pillCy = m[1] * (pillOp.args[1] as number) + m[3] * (pillOp.args[2] as number) + m[5];
    const gapToCenter = headB.minY - pillCy;
    assert.ok(
      gapToCenter >= 16 && gapToCenter <= 56,
      `Expected tight name pill above standard head (16..56px to center), got ${gapToCenter.toFixed(1)}px (headMinY=${headB.minY.toFixed(1)}, pillCy=${pillCy.toFixed(1)}) at progress=${progress}`,
    );
  }
});

test('Fix 2: dialogueTurns[] live switching overrides stale Turn-1 static speechBubble cleanly', () => {
  const shot = {
    id: 'dt1',
    durationSec: 4,
    sceneType: 'cartoon_story',
    background: 'minimal_studio',
    title: 'Important Header',
    dialogueTurns: [
      { speakerId: 'a', text: 'First turn line', startSec: 0, endSec: 2 },
      { speakerId: 'b', text: 'Second turn reply', startSec: 2, endSec: 4 },
    ],
    characters: [
      {
        characterId: 'a',
        name: 'Alice',
        style: 'cartoon',
        x: 0.3,
        y: 0.78,
        scale: 1,
        speechBubble: { text: 'Stale Turn 1 bubble', style: 'speech' },
      },
      {
        characterId: 'b',
        name: 'Bob',
        style: 'cartoon',
        x: 0.7,
        y: 0.78,
        scale: 1,
      },
    ],
  };

  // Turn 1
  {
    const { ctx, ops } = createRecordingCanvas(1280, 720);
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: shot as never,
      driverState: NEUTRAL_DRIVER,
      globalSec: 0.8,
      localSec: 0.8,
      sceneProgress: 0.2,
      primaryBg: '#0b1020',
      secondaryBg: '#162040',
      accentColor: '#f59e0b',
      metallicAccent: '#fbbf24',
      brandName: 'TestBrand',
    });
    const texts = ops.filter((o) => o.type === 'fillText').map((o) => String(o.args[0]));
    assert.ok(texts.some((t) => t.includes('First turn line')), 'Expected live Turn 1 text');
    assert.ok(!texts.some((t) => t.includes('Stale Turn 1')), 'Expected stale static speechBubble ignored during dialogueTurns[]');
    assert.ok(!texts.some((t) => t.includes('Second turn reply')), 'Expected Turn 2 text absent during Turn 1');
  }

  // Turn 2
  {
    const { ctx, ops } = createRecordingCanvas(1280, 720);
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: shot as never,
      driverState: NEUTRAL_DRIVER,
      globalSec: 3.0,
      localSec: 3.0,
      sceneProgress: 0.75,
      primaryBg: '#0b1020',
      secondaryBg: '#162040',
      accentColor: '#f59e0b',
      metallicAccent: '#fbbf24',
      brandName: 'TestBrand',
    });
    const texts = ops.filter((o) => o.type === 'fillText').map((o) => String(o.args[0]));
    assert.ok(texts.some((t) => t.includes('Second turn reply')), 'Expected live Turn 2 text');
    assert.ok(!texts.some((t) => t.includes('First turn line')), 'Expected Turn 1 text replaced when Turn 2 starts');
    assert.ok(!texts.some((t) => t.includes('Stale Turn 1')), 'Expected stale Turn 1 static bubble suppressed during Turn 2');
  }
});

test('Fix 3: Static authored stage prop renders at full scale at t=0 and stays locked to authored (x, y)', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'pr1',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      props: [
        {
          id: 'badge_prop',
          type: 'custom_prop',
          x: 0.25,
          y: 0.65,
          scale: 1.0,
          customShapes: [{ kind: 'rect', x: 0, y: 0, w: 32, h: 32, fill: '#10b981' }],
        },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER,
    globalSec: 0,
    localSec: 0,
    sceneProgress: 0,
    primaryBg: '#0b1020',
    secondaryBg: '#162040',
    accentColor: '#f59e0b',
    metallicAccent: '#fbbf24',
    brandName: 'TestBrand',
  });
  const op = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#10b981');
  assert.ok(op, 'Expected prop visible right at t=0');
  const b = op.args[1] as { minX: number; maxX: number; minY: number; maxY: number };
  const cx = (b.minX + b.maxX) * 0.5;
  const cy = (b.minY + b.maxY) * 0.5;
  assert.ok(Math.abs(cx - 1280 * 0.25) <= 6, `Expected prop X locked near 320, got ${cx.toFixed(1)}`);
  assert.ok(Math.abs(cy - 720 * 0.65) <= 6, `Expected prop Y locked near 468, got ${cy.toFixed(1)}`);
  assert.ok(op.alpha >= 0.99, `Expected full opacity at t=0, got ${op.alpha}`);
});

test('Fix 4: pose="meditating" actively folds custom left_leg & right_leg inward into lotus posture', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'med1',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      characters: [
        {
          characterId: 'yogi',
          name: 'Yogi',
          style: 'custom',
          pose: 'meditating',
          action: 'meditating',
          x: 0.5,
          y: 0.78,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 18, fill: '#f1c27d' },
            { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 36, h: 42, fill: '#ea580c' },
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
  const leftLeg = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#9a3412');
  const rightLeg = ops.find((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#7c2d12');
  assert.ok(leftLeg && rightLeg, 'Expected both meditating leg shapes to render');
  const leftAngle = Math.atan2(leftLeg.transform[1], leftLeg.transform[0]);
  const rightAngle = Math.atan2(rightLeg.transform[1], rightLeg.transform[0]);
  assert.ok(Math.abs(leftAngle) >= 1.1, `Expected left leg strongly folded inward (>=1.1 rad), got ${leftAngle.toFixed(2)}`);
  assert.ok(Math.abs(rightAngle) >= 1.1, `Expected right leg strongly folded inward (>=1.1 rad), got ${rightAngle.toFixed(2)}`);
  assert.ok(leftAngle * rightAngle < 0, 'Expected opposite-side cross-legged fold');
});

test('Fix 5: Quadruped leg swing stays within ±18° and unordered legs render strictly behind body', () => {
  for (let i = 0; i < 40; i++) {
    const tf = computeCreatureRigPartTransform({
      partRole: 'front_left_leg',
      globalSec: i * 0.08,
      isMoving: true,
      isRunning: true,
      isFlying: false,
      seedOffset: 0,
    });
    const deg = Math.abs((tf.rotationRad * 180) / Math.PI);
    assert.ok(deg <= 18.01, `Expected running quadruped leg swing <= 18°, got ${deg.toFixed(2)}°`);
  }

  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'qord',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      props: [
        {
          id: 'horse_1',
          type: 'custom_prop',
          fromX: 0.2,
          toX: 0.8,
          y: 0.72,
          scale: 1.2,
          customShapes: [
            // Body authored FIRST, legs authored AFTER — engine must draw legs BEHIND body!
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -10, w: 68, h: 28, fill: '#92400e' },
            { kind: 'rect', partRole: 'front_left_leg', x: 20, y: 18, w: 10, h: 30, fill: '#451a03' },
            { kind: 'rect', partRole: 'back_left_leg', x: -20, y: 18, w: 10, h: 30, fill: '#451a03' },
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
  const firstLegIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#451a03');
  const bodyIdx = ops.findIndex((o) => (o.type === 'fill' || o.type === 'fillRect') && String(o.args[0]).toLowerCase() === '#92400e');
  assert.ok(firstLegIdx >= 0 && bodyIdx >= 0, 'Expected both leg and body fills');
  assert.ok(firstLegIdx < bodyIdx, `Expected quadruped legs (${firstLegIdx}) drawn behind body (${bodyIdx})`);
});

test('Fix 6: flash_impact caps veil opacity subtly and clears outgoing frame swiftly', () => {
  const { ctx, ops } = createRecordingCanvas(640, 360);
  const { ctx: scratch } = createRecordingCanvas(640, 360);
  const mockScratchCanvas = { width: 640, height: 360, getContext: () => scratch };
  compositeDualFrameCrossDissolve({
    ctx,
    width: 640,
    height: 360,
    progress: 0.5,
    transition: 'flash_impact',
    scratchCanvas: mockScratchCanvas as unknown as HTMLCanvasElement,
    drawPrev: () => 'prev',
    drawNext: () => 'next',
  });
  // At t=0.5, outgoing frame has already snapped out (0.5 >= 0.35), so zero ghosting drawImage!
  assert.equal(ops.filter((o) => o.type === 'drawImage').length, 0, 'Expected outgoing frame cleared by t=0.5 in flash_impact');
  const flashRect = ops.find((o) => o.type === 'fillRect' && String(o.args[0]).includes('255, 246, 224'));
  assert.ok(flashRect, 'Expected brief warm optical flash');
  const alphaMatch = /,\s*([0-9.]+)\)$/.exec(String(flashRect.args[0]));
  assert.ok(alphaMatch && Number(alphaMatch[1]) <= 0.23, `Expected subtle flash alpha <= 0.23, got ${flashRect.args[0]}`);
});

test('Fix 7: Running leg stride angles stay balanced at ±20° opposite-phase without scissoring', () => {
  let maxDeg = 0;
  for (let i = 0; i < 64; i++) {
    const res = computeLocomotionStrideAngles({
      stridePhaseRad: (i / 64) * Math.PI * 2,
      isRunning: true,
      isWalking: false,
    });
    assert.ok(
      Math.abs(res.leftLegHipRad + res.rightLegHipRad) < 1e-9,
      'Expected strictly opposite-phase running hip angles',
    );
    maxDeg = Math.max(maxDeg, Math.abs((res.rightLegHipRad * 180) / Math.PI));
  }
  assert.ok(maxDeg >= 19.5 && maxDeg <= 20.1, `Expected peak running hip swing ~20°, got ${maxDeg.toFixed(2)}°`);
});
