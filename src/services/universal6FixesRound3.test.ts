import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCompactBadgeDimensions,
  detectUntaggedQuadrupedLegs,
  drawBlueprint2dScene,
  separateNamePillsByRowBand,
  solveScreenNamePillClearOfObstacles,
} from './blueprint2dSceneEngine';

function createRecordingCanvas(width = 1280, height = 720) {
  const ops: Array<{ type: string; args: unknown[]; transform: number[] }> = [];
  const transforms: number[][] = [[1, 0, 0, 1, 0, 0]];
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
    const pts = [
      applyPt(x, y),
      applyPt(x + w, y),
      applyPt(x + w, y + h),
      applyPt(x, y + h),
    ];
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
    save() {
      transforms.push([...transforms[transforms.length - 1]]);
    },
    restore() {
      if (transforms.length > 1) transforms.pop();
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
      const minX = Math.min(x0, x1);
      const maxX = Math.max(x0, x1);
      const minY = Math.min(y0, y1);
      const maxY = Math.max(y0, y1);
      lastPathBounds = lastPathBounds
        ? {
            minX: Math.min(lastPathBounds.minX, minX),
            maxX: Math.max(lastPathBounds.maxX, maxX),
            minY: Math.min(lastPathBounds.minY, minY),
            maxY: Math.max(lastPathBounds.maxY, maxY),
          }
        : { minX, maxX, minY, maxY };
      ops.push({ type: 'arc', args: [x, y, r, currentFill], transform: [...transforms[transforms.length - 1]] });
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      trackRect(x - rx, y - ry, rx * 2, ry * 2);
      ops.push({ type: 'ellipse', args: [x, y, rx, ry, currentFill], transform: [...transforms[transforms.length - 1]] });
    },
    rect(x: number, y: number, w: number, h: number) {
      trackRect(x, y, w, h);
    },
    roundRect(x: number, y: number, w: number, h: number) {
      trackRect(x, y, w, h);
    },
    fillRect(x: number, y: number, w: number, h: number) {
      trackRect(x, y, w, h);
      ops.push({ type: 'fill', args: [currentFill, lastPathBounds], transform: [...transforms[transforms.length - 1]] });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      trackRect(x, y, w, h);
    },
    clearRect() {},
    clip() {},
    fill() {
      ops.push({ type: 'fill', args: [currentFill, lastPathBounds], transform: [...transforms[transforms.length - 1]] });
    },
    stroke() {
      ops.push({ type: 'stroke', args: [currentStroke, lastPathBounds], transform: [...transforms[transforms.length - 1]] });
    },
    fillText(text: string, x: number, y: number) {
      ops.push({ type: 'fillText', args: [text, x, y, currentFill], transform: [...transforms[transforms.length - 1]] });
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
    drawImage() {},
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

const NEUTRAL_DRIVER = {
  mouthOpenness: 0,
  blinkAmount: 0,
  gestureBoost: 0,
  impactBoost: 0,
  headTiltRad: 0,
  energyPulse: 0,
  customOverlayDraws: [],
};

test('1. detectUntaggedQuadrupedLegs matches exact h >= w * 1.8 boundary and quadruped body bobs while moving', () => {
  const shapes = [
    { kind: 'rounded_rect' as const, x: 0, y: -10, w: 68, h: 28, fill: '#8B4513' }, // body
    { kind: 'rect' as const, x: -24, y: 18, w: 10, h: 18, fill: '#5C3317' }, // exact 1.8 ratio!
    { kind: 'rect' as const, x: -10, y: 18, w: 10, h: 18, fill: '#5C3317' },
    { kind: 'rect' as const, x: 10, y: 18, w: 10, h: 18, fill: '#5C3317' },
    { kind: 'rect' as const, x: 24, y: 18, w: 10, h: 18, fill: '#5C3317' },
  ];
  const detected = detectUntaggedQuadrupedLegs(shapes);
  assert.equal(detected.size, 4, 'Expected exact h === w * 1.8 quadruped legs to be detected');

  const bodyYs: number[] = [];
  const legSins: number[] = [];
  for (const t of [0.05, 0.19, 0.37]) {
    const { ctx, ops } = createRecordingCanvas(1280, 720);
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: {
        id: 'q1',
        durationSec: 4,
        sceneType: 'cartoon_story',
        background: 'minimal_studio',
        props: [
          {
            id: 'animal_1',
            type: 'custom_prop',
            fromX: 0.25,
            toX: 0.75,
            y: 0.72,
            scale: 1.2,
            customShapes: shapes,
          },
        ],
      } as never,
      driverState: NEUTRAL_DRIVER,
      globalSec: t * 2,
      localSec: t * 2,
      sceneProgress: t,
      primaryBg: '#0b1020',
      secondaryBg: '#162040',
      accentColor: '#f59e0b',
      metallicAccent: '#fbbf24',
      brandName: 'TestBrand',
    });
    const bodyOp = ops.find((op) => op.type === 'fill' && String(op.args[0]).toLowerCase() === '#8b4513');
    assert.ok(bodyOp, 'Expected quadruped body fill op');
    const bounds = bodyOp.args[1] as { minY: number; maxY: number };
    bodyYs.push((bounds.minY + bounds.maxY) * 0.5);
    const legOp = ops.find((op) => op.type === 'fill' && String(op.args[0]).toLowerCase() === '#5c3317');
    assert.ok(legOp, 'Expected quadruped leg fill op');
    legSins.push(legOp.transform[1]);
  }
  const ySpread = Math.max(...bodyYs) - Math.min(...bodyYs);
  assert.ok(ySpread > 0.4, `Expected moving quadruped body stride bob > 0.4px, got ${ySpread.toFixed(2)}`);
  const rotSpread = Math.max(...legSins) - Math.min(...legSins);
  assert.ok(rotSpread > 0.05, `Expected untagged moving quadruped legs to actually swing/rotate, got sin spread=${rotSpread.toFixed(4)}`);
});

test('2. Static authored stage prop stays anchored vertically across camera motion and top badges', () => {
  const samplePropY = (progress: number) => {
    const { ctx, ops } = createRecordingCanvas(1280, 720);
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: {
        id: 'p1',
        durationSec: 3,
        sceneType: 'cartoon_story',
        background: 'minimal_studio',
        badge: 'HEADER BADGE',
        cameraKeyframes: [
          { t: 0, zoom: 1, x: 0.5, y: 0.5 },
          { t: 1, zoom: 1, x: 0.58, y: 0.5 },
        ],
        props: [
          {
            id: 'lamp_prop',
            type: 'star_icon',
            x: 0.5,
            y: 0.22,
            scale: 1,
            customShapes: [{ kind: 'rect', x: 0, y: 0, w: 30, h: 30, fill: '#12ab34' }],
          },
        ],
      } as never,
      driverState: NEUTRAL_DRIVER,
      globalSec: progress * 3,
      localSec: progress * 3,
      sceneProgress: progress,
      primaryBg: '#0b1020',
      secondaryBg: '#162040',
      accentColor: '#f59e0b',
      metallicAccent: '#fbbf24',
      brandName: 'Brand',
    });
    const op = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#12ab34');
    assert.ok(op, 'Expected static authored stage prop fill op');
    const b = op.args[1] as { minY: number; maxY: number };
    return (b.minY + b.maxY) * 0.5;
  };
  const y0 = samplePropY(0);
  const y1 = samplePropY(1);
  assert.ok(Math.abs(y1 - y0) <= 1.5, `Expected static prop Y anchored across pan, got y0=${y0.toFixed(1)}, y1=${y1.toFixed(1)}`);
});

test('3. Name pill obstacle solver prefers vertical clear over horizontal lag and leaves non-overlapping pills exact', () => {
  const solved = solveScreenNamePillClearOfObstacles({
    idealCenterX: 600,
    idealTopY: 200,
    pillW: 100,
    pillH: 26,
    minX: 20,
    maxX: 1260,
    minY: 20,
    maxY: 680,
    crowdCount: 1,
    placedPillBoxes: [],
    headBoxes: [{ x: 540, y: 196, w: 120, h: 34 }],
  });
  assert.equal(solved.x, 550, 'Expected pill to stay centered horizontally (dx = 0) when vertical shift clears');
  assert.notEqual(solved.y, 200, 'Expected pill to shift vertically clear of obstacle');

  const spaced = separateNamePillsByRowBand(
    [
      { x: 100, y: 100, w: 80, h: 24 },
      { x: 420, y: 100, w: 80, h: 24 },
    ],
    20,
    1260,
    4,
  );
  assert.equal(spaced[0].x, 100);
  assert.equal(spaced[1].x, 420);
});

test('4. Displaced thin horizontal belt (partRole: torso, w > h * 2.5) auto-clamps to torsoMaxY', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'b1',
      durationSec: 2,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      characters: [
        {
          characterId: 'hero',
          name: 'Hero',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -55, r: 18, fill: '#f1c27d' },
            { kind: 'rect', partRole: 'torso', x: 0, y: -10, w: 36, h: 40, fill: '#2563eb' }, // bottom = +10
            { kind: 'rect', partRole: 'torso', x: 0, y: 38, w: 38, h: 6, fill: '#e11d48' }, // displaced belt below torso!
            { kind: 'rect', partRole: 'left_leg', x: -8, y: 30, w: 10, h: 36, fill: '#1e293b' },
            { kind: 'rect', partRole: 'right_leg', x: 8, y: 30, w: 10, h: 36, fill: '#1e293b' },
          ],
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
  const torsoOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#2563eb');
  const beltOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#e11d48');
  assert.ok(torsoOp && beltOp, 'Expected both torso and belt fills to render');
  const torsoB = torsoOp.args[1] as { minY: number; maxY: number };
  const beltB = beltOp.args[1] as { minY: number; maxY: number };
  assert.ok(
    beltB.maxY <= torsoB.maxY + 4,
    `Expected displaced belt bottom (${beltB.maxY.toFixed(1)}) clamped near torso bottom (${torsoB.maxY.toFixed(1)})`,
  );
});

test('5. Low horizontal helmet/hair brim (rect) nudges above eyebrows and eyes paint last', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'h1',
      durationSec: 2,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      characters: [
        {
          characterId: 'rider',
          name: 'Rider',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -55, r: 22, fill: '#f1c27d' },
            { kind: 'rect', partRole: 'hair', x: 0, y: -58, w: 46, h: 10, fill: '#111827' }, // brim dipping over eyes!
            { kind: 'circle', partRole: 'eyes', x: -7, y: -56, r: 3, fill: '#00ff88' },
            { kind: 'circle', partRole: 'eyes', x: 7, y: -56, r: 3, fill: '#00ff88' },
            { kind: 'rect', partRole: 'torso', x: 0, y: -10, w: 34, h: 40, fill: '#334155' },
          ],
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
  const brimIdx = ops.findIndex((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#111827');
  const eyeIdx = ops.findIndex((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#00ff88');
  assert.ok(brimIdx >= 0 && eyeIdx >= 0, 'Expected both brim and eye fills');
  assert.ok(eyeIdx > brimIdx, 'Expected eyes to paint strictly AFTER helmet/hair brim');
  const brimB = ops[brimIdx].args[1] as { minY: number; maxY: number };
  const eyeB = ops[eyeIdx].args[1] as { minY: number; maxY: number };
  assert.ok(
    brimB.maxY <= eyeB.minY + 2,
    `Expected brim bottom (${brimB.maxY.toFixed(1)}) nudged above eye top (${eyeB.minY.toFixed(1)})`,
  );
});

test('6. Compact badge respects explicit width without over-expanding and ring uses outerRadius centered with circle', () => {
  const dim = computeCompactBadgeDimensions({
    textWidth: 60,
    fontPx: 14,
    explicitW: 84,
    explicitH: 26,
    maxBadgeW: 400,
  });
  assert.equal(dim.bw, 84, 'Expected explicit badge width to be preserved tightly');
  assert.equal(dim.bh, 26, 'Expected explicit badge height to be preserved tightly');

  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'r1',
      durationSec: 2,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      backgroundShapes: [
        { kind: 'circle', x: 50, y: 40, r: 8, fill: '#00ccff' },
        { kind: 'ring', x: 50, y: 40, outerRadius: 16, innerRadius: 11, fill: '#ffcc00' },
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
  const circleOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#00ccff');
  const ringOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#ffcc00');
  assert.ok(circleOp && ringOp, 'Expected both circle and ring fills');
  const cB = circleOp.args[1] as { minX: number; maxX: number; minY: number; maxY: number };
  const rB = ringOp.args[1] as { minX: number; maxX: number; minY: number; maxY: number };
  const cCx = (cB.minX + cB.maxX) * 0.5;
  const cCy = (cB.minY + cB.maxY) * 0.5;
  const rCx = (rB.minX + rB.maxX) * 0.5;
  const rCy = (rB.minY + rB.maxY) * 0.5;
  assert.ok(Math.hypot(cCx - rCx, cCy - rCy) <= 0.5, `Expected concentric ring/circle centers aligned, got delta=${Math.hypot(cCx - rCx, cCy - rCy).toFixed(2)}`);
  assert.ok((rB.maxX - rB.minX) > (cB.maxX - cB.minX) * 1.4, 'Expected ring to honor outerRadius > inner circle');
});

test('7. primaryTorsoMaxY excludes displaced belt and small buckle, clamping both together to waist', () => {
  const { ctx, ops } = createRecordingCanvas(1280, 720);
  drawBlueprint2dScene({
    ctx,
    width: 1280,
    height: 720,
    shot: {
      id: 'b2',
      durationSec: 2,
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      characters: [
        {
          characterId: 'guard',
          name: 'Guard',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -54, r: 18, fill: '#f1c27d' },
            { kind: 'rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 44, fill: '#2563eb' }, // bottom = +22
            { kind: 'rect', partRole: 'torso', x: 0, y: 42, w: 38, h: 6, fill: '#78350f' }, // displaced belt on knees
            { kind: 'rect', partRole: 'torso', x: 0, y: 42, w: 8, h: 8, fill: '#facc15' }, // companion small buckle (h<=12) at same y
            { kind: 'rect', partRole: 'left_leg', x: -8, y: 38, w: 10, h: 36, fill: '#1e293b' },
            { kind: 'rect', partRole: 'right_leg', x: 8, y: 38, w: 10, h: 36, fill: '#1e293b' },
          ],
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
  const torsoOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#2563eb');
  const beltOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#78350f');
  const buckleOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#facc15');
  assert.ok(torsoOp && beltOp && buckleOp, 'Expected torso, belt, and buckle fills to render');
  const torsoB = torsoOp.args[1] as { minY: number; maxY: number };
  const beltB = beltOp.args[1] as { minY: number; maxY: number };
  const buckleB = buckleOp.args[1] as { minY: number; maxY: number };
  assert.ok(
    beltB.maxY <= torsoB.maxY + 2,
    `Expected displaced belt bottom (${beltB.maxY.toFixed(1)}) clamped to torso bottom (${torsoB.maxY.toFixed(1)})`,
  );
  const beltCy = (beltB.minY + beltB.maxY) * 0.5;
  const buckleCy = (buckleB.minY + buckleB.maxY) * 0.5;
  assert.ok(
    Math.abs(buckleCy - beltCy) <= 1.5,
    `Expected companion buckle center (${buckleCy.toFixed(1)}) to move with belt center (${beltCy.toFixed(1)})`,
  );
});

test('8. World-space name pill stays locked over live character anchor with upright text during simultaneous travel + camera pan/zoom + facing left/right', () => {
  const sampleFrame = (progress: number, facing: 'left' | 'right') => {
    const { ctx, ops } = createRecordingCanvas(1280, 720);
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: {
        id: 'ws1',
        durationSec: 4,
        sceneType: 'cartoon_story',
        background: 'minimal_studio',
        cameraKeyframes: [
          { t: 0, zoom: 1.0, x: 0.35, y: 0.5 },
          { t: 1, zoom: 1.55, x: 0.72, y: 0.54 },
        ],
        characters: [
          {
            characterId: 'runner',
            name: 'Vikram',
            style: 'custom',
            fromX: 0.2,
            toX: 0.8,
            y: 0.74,
            facing,
            scale: 1,
            customShapes: [
              { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 20, fill: '#f0b882' },
              { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 34, h: 42, fill: '#0ea5e9' },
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

    const headOp = ops.find((o) => o.type === 'fill' && String(o.args[0]).toLowerCase() === '#f0b882');
    const pillTextOp = ops.find((o) => o.type === 'fillText' && String(o.args[0]) === 'Vikram');
    assert.ok(headOp && pillTextOp, `Expected head and name pill text at progress=${progress} facing=${facing}`);
    const headB = headOp.args[1] as { minX: number; maxX: number; minY: number; maxY: number };
    const tx = pillTextOp.args[1] as number;
    const ty = pillTextOp.args[2] as number;
    const m = pillTextOp.transform;
    return {
      headScreenCx: (headB.minX + headB.maxX) * 0.5,
      headMinY: headB.minY,
      pillScreenCx: m[0] * tx + m[2] * ty + m[4],
      pillScreenCy: m[1] * tx + m[3] * ty + m[5],
      transformA: m[0],
    };
  };

  let prevPillX = -Infinity;
  for (const progress of [0.1, 0.5, 0.9]) {
    const left = sampleFrame(progress, 'left');
    const right = sampleFrame(progress, 'right');

    assert.ok(left.transformA > 0, `Expected upright non-mirrored pill text facing=left at progress=${progress}`);
    assert.ok(right.transformA > 0, `Expected upright non-mirrored pill text facing=right at progress=${progress}`);
    assert.ok(
      Math.abs(left.pillScreenCx - right.pillScreenCx) <= 0.5,
      `Expected identical world-space pill anchor for left (${left.pillScreenCx.toFixed(1)}) vs right (${right.pillScreenCx.toFixed(1)}) at progress=${progress}`,
    );
    const neutralHeadMidX = (left.headScreenCx + right.headScreenCx) * 0.5;
    assert.ok(
      Math.abs(left.pillScreenCx - neutralHeadMidX) <= 1.0,
      `Expected zero-lag name pill X (${left.pillScreenCx.toFixed(1)}) aligned with neutral head center (${neutralHeadMidX.toFixed(1)}) at progress=${progress}`,
    );
    assert.ok(
      left.pillScreenCy < left.headMinY - 12,
      `Expected name pill (${left.pillScreenCy.toFixed(1)}) cleanly above head top (${left.headMinY.toFixed(1)}) at progress=${progress}`,
    );
    assert.ok(left.pillScreenCx > prevPillX + 50, `Expected pill to track rightward travel at progress=${progress}`);
    prevPillX = left.pillScreenCx;
  }
});

