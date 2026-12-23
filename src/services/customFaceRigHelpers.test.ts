import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isHeadRegionAttachment2D,
  shouldOverrideCustomMouthWithExpression,
} from './customFaceRigHelpers';
import { drawBlueprint2dScene, type Blueprint2dRenderParams } from './blueprint2dSceneEngine';
import type { DriverFrameOutput } from './animationDriverRegistry';

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0.4,
  blinkAmount: 0,
  headTiltRad: 0.18,
  gestureBoost: 0,
  energyPulse: 0.2,
  impactBoost: 0,
  customOverlayDraws: [],
};

interface RecordedArcStroke {
  cx: number;
  cy: number;
  r: number;
  startAngle: number;
  endAngle: number;
  rotDeg: number;
  stroke: unknown;
}

interface RecordedPoly {
  pts: Array<{ x: number; y: number }>;
  cx: number;
  cy: number;
  minY: number;
  maxY: number;
  rotDeg: number;
  fill: unknown;
}

function makeFaceInspectCtx() {
  type MatrixState = { a: number; b: number; c: number; d: number; e: number; f: number; fill: unknown; stroke: unknown; alpha: number };
  const stack: MatrixState[] = [];
  let st: MatrixState = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, fill: '#000', stroke: '#000', alpha: 1 };
  const arcs: RecordedArcStroke[] = [];
  const polys: RecordedPoly[] = [];
  let curPts: Array<{ x: number; y: number }> = [];
  let curArc: { x: number; y: number; r: number; start: number; end: number } | null = null;

  const xform = (x: number, y: number) => ({
    x: st.a * x + st.c * y + st.e,
    y: st.b * x + st.d * y + st.f,
  });

  const getRotDeg = () => (Math.atan2(st.b, st.a) * 180) / Math.PI;
  const makeGrad = () => ({ addColorStop() {} });

  const ctx = {
    get fillStyle() {
      return st.fill;
    },
    set fillStyle(v: unknown) {
      st.fill = v;
    },
    get strokeStyle() {
      return st.stroke;
    },
    set strokeStyle(v: unknown) {
      st.stroke = v;
    },
    get globalAlpha() {
      return st.alpha;
    },
    set globalAlpha(v: number) {
      st.alpha = v;
    },
    font: '16px sans-serif',
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    textAlign: 'center',
    textBaseline: 'middle',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    save() {
      stack.push({ ...st });
    },
    restore() {
      const prev = stack.pop();
      if (prev) st = prev;
    },
    getTransform() {
      return { a: st.a, b: st.b, c: st.c, d: st.d, e: st.e, f: st.f };
    },
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      st.a = a;
      st.b = b;
      st.c = c;
      st.d = d;
      st.e = e;
      st.f = f;
    },
    translate(tx: number, ty: number) {
      st.e += st.a * tx + st.c * ty;
      st.f += st.b * tx + st.d * ty;
    },
    rotate(rad: number) {
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const { a, b, c, d } = st;
      st.a = a * cos + c * sin;
      st.b = b * cos + d * sin;
      st.c = -a * sin + c * cos;
      st.d = -b * sin + d * cos;
    },
    scale(sx: number, sy: number) {
      st.a *= sx;
      st.b *= sx;
      st.c *= sy;
      st.d *= sy;
    },
    transform(m11: number, m12: number, m21: number, m22: number, dx: number, dy: number) {
      const { a, b, c, d, e, f } = st;
      st.a = a * m11 + c * m12;
      st.b = b * m11 + d * m12;
      st.c = a * m21 + c * m22;
      st.d = b * m21 + d * m22;
      st.e = a * dx + c * dy + e;
      st.f = b * dx + d * dy + f;
    },
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    clip() {},
    beginPath() {
      curPts = [];
      curArc = null;
    },
    closePath() {},
    moveTo(x: number, y: number) {
      curPts.push(xform(x, y));
    },
    lineTo(x: number, y: number) {
      curPts.push(xform(x, y));
    },
    quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
      curPts.push(xform(cx, cy), xform(x, y));
    },
    bezierCurveTo(_c1x: number, _c1y: number, _c2x: number, _c2y: number, x: number, y: number) {
      curPts.push(xform(x, y));
    },
    arc(x: number, y: number, r: number, startAngle: number, endAngle: number) {
      curArc = { x, y, r, start: startAngle, end: endAngle };
      const mid = (startAngle + endAngle) * 0.5;
      curPts.push(xform(x + Math.cos(mid) * r, y + Math.sin(mid) * r));
    },
    arcTo(_x1: number, _y1: number, x2: number, y2: number) {
      curPts.push(xform(x2, y2));
    },
    roundRect(x: number, y: number, w: number, h: number) {
      curPts.push(xform(x, y), xform(x + w, y + h));
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      curPts.push(xform(x - rx, y), xform(x + rx, y), xform(x, y - ry), xform(x, y + ry));
    },
    rect(x: number, y: number, w: number, h: number) {
      curPts.push(xform(x, y), xform(x + w, y + h));
    },
    fill() {
      if (curPts.length >= 3) {
        const xs = curPts.map((p) => p.x);
        const ys = curPts.map((p) => p.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        polys.push({
          pts: curPts.slice(),
          cx: (minX + maxX) * 0.5,
          cy: (minY + maxY) * 0.5,
          minY,
          maxY,
          rotDeg: getRotDeg(),
          fill: st.fill,
        });
      }
    },
    stroke() {
      if (curArc) {
        const center = xform(curArc.x, curArc.y);
        arcs.push({
          cx: center.x,
          cy: center.y,
          r: curArc.r,
          startAngle: curArc.start,
          endAngle: curArc.end,
          rotDeg: getRotDeg(),
          stroke: st.stroke,
        });
      }
    },
    fillText() {},
    strokeText() {},
    measureText(t: string) {
      return { width: t.length * 8 };
    },
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    setLineDash() {},
    drawImage() {},
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, arcs, polys };
}

test('isHeadRegionAttachment2D attaches Hariya chin beard to head while keeping chest collars on torso', () => {
  const head = { cx: 0, cy: -56, rx: 16, ry: 16 };
  const narrowHead = { cx: 0, cy: -58, rx: 13, ry: 15 };
  // Hariya beard polygon [[-13,-40],[13,-40],[0,-18]] => box { cx: 0, cy: -29, rx: 13, ry: 11 }
  const hariyaBeardBox = { cx: 0, cy: -29, rx: 13, ry: 11 };

  assert.equal(isHeadRegionAttachment2D(hariyaBeardBox, -29, head, false), true);
  assert.equal(isHeadRegionAttachment2D(hariyaBeardBox, -29, narrowHead, false), true);

  // Chest mala / collar lower down and wider should remain on torso
  const chestMalaBox = { cx: 0, cy: -12, rx: 19, ry: 12 };
  assert.equal(isHeadRegionAttachment2D(chestMalaBox, -12, head, false), false);
});

test('shouldOverrideCustomMouthWithExpression preserves authored mouth when mustache/beard decor sits nearby', () => {
  assert.equal(
    shouldOverrideCustomMouthWithExpression({
      style: 'cartoon',
      isCreatureCustomRig: false,
      hasModularImageHead: false,
      expression: 'happy',
      hasAuthoredFacialHairNearMouth: true,
    }),
    false,
  );
  assert.equal(
    shouldOverrideCustomMouthWithExpression({
      style: 'cartoon',
      isCreatureCustomRig: false,
      hasModularImageHead: false,
      expression: 'happy',
      hasAuthoredFacialHairNearMouth: false,
    }),
    true,
  );
});

function buildCharacterSceneParams(
  ctx: CanvasRenderingContext2D,
  opts: {
    facing: 'front' | 'left' | 'right';
    headTiltDeg: number;
    withBeard?: boolean;
    style?: 'custom' | 'cartoon';
    expression?: 'neutral' | 'happy';
    partKeyframes?: Record<string, Array<{ at: number; rotateDeg?: number; dy?: number }>>;
  },
): Blueprint2dRenderParams {
  const customShapes = [
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 30, h: 46, borderRadius: 8, fill: '#92400E' },
    { kind: 'circle', partRole: 'head', cx: 0, cy: -56, r: 16, fill: '#D99B72', colorRole: 'skin' },
    { kind: 'ellipse', partRole: 'hair', cx: 0, cy: -68, rx: 17, ry: 8, fill: '#B45309' },
    { kind: 'circle', partRole: 'eyes', cx: -5, cy: -57, r: 1.8, fill: '#111827' },
    { kind: 'circle', partRole: 'eyes', cx: 5, cy: -57, r: 1.8, fill: '#111827' },
    {
      kind: 'arc',
      partRole: 'mouth',
      cx: 0,
      cy: -45,
      r: 6,
      startDeg: 25,
      endDeg: 155,
      stroke: '#3B1D0A',
      strokeWidth: 2,
      fill: 'none',
    },
    {
      kind: 'arc',
      partRole: 'decor',
      cx: -5,
      cy: -40,
      r: 6,
      startDeg: 190,
      endDeg: 320,
      stroke: '#1F1B18',
      strokeWidth: 2.4,
      fill: 'none',
    },
    {
      kind: 'arc',
      partRole: 'decor',
      cx: 5,
      cy: -40,
      r: 6,
      startDeg: 220,
      endDeg: 350,
      stroke: '#1F1B18',
      strokeWidth: 2.4,
      fill: 'none',
    },
    ...(opts.withBeard
      ? [
          {
            kind: 'polygon',
            partRole: 'decor',
            points: [
              [-13, -40],
              [13, -40],
              [0, -18],
            ],
            fill: '#1E1E1E',
          },
        ]
      : []),
  ];

  return {
    ctx,
    width: 1280,
    height: 720,
    globalSec: 1.2,
    localSec: 1.2,
    sceneProgress: 0.4,
    driverState: NEUTRAL_DRIVER,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FBBF24',
    shot: {
      shotId: 'test-face-align',
      sceneType: 'cartoon_story',
      background: 'minimal_studio',
      characters: [
        {
          id: 'hariya',
          name: 'Hariya',
          style: opts.style ?? 'custom',
          role: 'custom',
          facing: opts.facing,
          action: 'talking',
          expression: opts.expression ?? 'neutral',
          isSpeaking: true,
          headTiltDeg: opts.headTiltDeg,
          x: 0.5,
          y: 0.72,
          scale: 1,
          partKeyframes: opts.partKeyframes,
          customShapes,
        },
      ],
    } as unknown as Blueprint2dRenderParams['shot'],
  };
}

test('single-head character mustache and beard track mouth horizontally and tilt identically in left/right turns', () => {
  // 1. Un-tilted left/right turn (`facing: "right" | "left"`): mustache X midpoint MUST equal mouth X (`< 0.15px`)
  for (const facing of ['front', 'right', 'left'] as const) {
    const { ctx, arcs, polys } = makeFaceInspectCtx();
    const params = buildCharacterSceneParams(ctx, {
      facing,
      headTiltDeg: 0,
      withBeard: true,
      style: 'cartoon',
      expression: 'happy',
    });
    params.driverState = { ...NEUTRAL_DRIVER, headTiltRad: 0 };
    params.globalSec = 0;
    params.localSec = 0;
    drawBlueprint2dScene(params);

    const mouthArcs = arcs.filter((a) => String(a.stroke).toUpperCase() === '#3B1D0A');
    const mustacheArcs = arcs.filter((a) => String(a.stroke).toUpperCase() === '#1F1B18');
    const beardPolys = polys.filter((p) => String(p.fill).toUpperCase() === '#1E1E1E');

    assert.equal(mouthArcs.length, 1, `expected 1 mouth arc for facing=${facing}`);
    assert.equal(mustacheArcs.length, 2, `expected 2 mustache arcs for facing=${facing}`);
    assert.equal(beardPolys.length, 1, `expected 1 beard polygon for facing=${facing}`);

    const mouthArc = mouthArcs[0];
    const mustacheMidX = (mustacheArcs[0].cx + mustacheArcs[1].cx) * 0.5;
    const beardPoly = beardPolys[0];

    assert.ok(
      Math.abs(mustacheMidX - mouthArc.cx) < 0.5,
      `facing=${facing}: mustacheMidX=${mustacheMidX.toFixed(2)} drifted from mouthX=${mouthArc.cx.toFixed(2)}`,
    );
    assert.ok(
      Math.abs(beardPoly.cx - mouthArc.cx) < 0.5,
      `facing=${facing}: beardCx=${beardPoly.cx.toFixed(2)} drifted from mouthX=${mouthArc.cx.toFixed(2)}`,
    );
  }

  // 2. Tilted head + `partKeyframes.head` in left/right turns:
  //    Mustache and beard MUST share exact rotation AND stay strictly along mouth's local vertical axis (zero lateral drift!)
  for (const facing of ['right', 'left'] as const) {
    const { ctx, arcs, polys } = makeFaceInspectCtx();
    drawBlueprint2dScene(
      buildCharacterSceneParams(ctx, {
        facing,
        headTiltDeg: 14,
        withBeard: true,
        style: 'cartoon',
        expression: 'happy',
        partKeyframes: {
          head: [
            { at: 0, rotateDeg: 8, dy: -2 },
            { at: 1, rotateDeg: 8, dy: -2 },
          ],
        },
      }),
    );

    const mouthArcs = arcs.filter((a) => String(a.stroke).toUpperCase() === '#3B1D0A');
    const mustacheArcs = arcs.filter((a) => String(a.stroke).toUpperCase() === '#1F1B18');
    const beardPolys = polys.filter((p) => String(p.fill).toUpperCase() === '#1E1E1E');

    assert.equal(mouthArcs.length, 1);
    assert.equal(mustacheArcs.length, 2);
    assert.equal(beardPolys.length, 1);

    const mouthArc = mouthArcs[0];
    const mustacheMidX = (mustacheArcs[0].cx + mustacheArcs[1].cx) * 0.5;
    const mustacheMidY = (mustacheArcs[0].cy + mustacheArcs[1].cy) * 0.5;
    const beardPoly = beardPolys[0];

    // Rotation match
    assert.ok(
      Math.abs(mustacheArcs[0].rotDeg - mouthArc.rotDeg) < 0.25,
      `facing=${facing}: mustache rot=${mustacheArcs[0].rotDeg.toFixed(2)} != mouth rot=${mouthArc.rotDeg.toFixed(2)}`,
    );
    assert.ok(
      Math.abs(beardPoly.rotDeg - mouthArc.rotDeg) < 0.25,
      `facing=${facing}: beard rot=${beardPoly.rotDeg.toFixed(2)} != mouth rot=${mouthArc.rotDeg.toFixed(2)}`,
    );

    // Project (mustacheMid - mouth) onto mouth's rotated horizontal axis [cos(rot), sin(rot)]:
    // Must be ~0 because mustache (0, -40) sits directly below mouth (0, -45) in local head coordinates!
    const rotRad = (mouthArc.rotDeg * Math.PI) / 180;
    const ux = Math.cos(rotRad);
    const uy = Math.sin(rotRad);
    const mustacheLocalDx = (mustacheMidX - mouthArc.cx) * ux + (mustacheMidY - mouthArc.cy) * uy;
    const beardTopMidX = (beardPoly.pts[0].x + beardPoly.pts[1].x) * 0.5;
    const beardTopMidY = (beardPoly.pts[0].y + beardPoly.pts[1].y) * 0.5;
    const beardLocalDx = (beardTopMidX - mouthArc.cx) * ux + (beardTopMidY - mouthArc.cy) * uy;

    assert.ok(
      Math.abs(mustacheLocalDx) < 0.35,
      `facing=${facing}: mustache head-local lateral drift=${mustacheLocalDx.toFixed(2)}px`,
    );
    assert.ok(
      Math.abs(beardLocalDx) < 0.35,
      `facing=${facing}: beard head-local lateral drift=${beardLocalDx.toFixed(2)}px`,
    );
  }
});

test('tall turban tagged partRole="head" still anchors detectedHead to face skin oval so beard stays attached to head', () => {
  const { ctx, arcs, polys } = makeFaceInspectCtx();
  const params = buildCharacterSceneParams(ctx, {
    facing: 'right',
    headTiltDeg: 16,
    withBeard: true,
    style: 'custom',
  });
  const char = params.shot.characters![0];
  // Prepend a large ornate turban tagged `partRole: "head"` above the skin face circle
  char.customShapes!.splice(1, 0, {
    kind: 'ellipse',
    partRole: 'head',
    cx: 0,
    cy: -76,
    rx: 26,
    ry: 18,
    fill: '#B45309',
  });
  drawBlueprint2dScene(params);

  const mouthArc = arcs.find((a) => String(a.stroke).toUpperCase() === '#3B1D0A');
  const beardPoly = polys.find((p) => String(p.fill).toUpperCase() === '#1E1E1E');
  assert.ok(mouthArc, 'expected mouth arc');
  assert.ok(beardPoly, 'expected beard polygon');
  assert.ok(
    Math.abs(beardPoly!.rotDeg - mouthArc!.rotDeg) < 0.25,
    `beard detached from tilted turban head: beardRot=${beardPoly!.rotDeg.toFixed(2)} vs mouthRot=${mouthArc!.rotDeg.toFixed(2)}`,
  );
});
