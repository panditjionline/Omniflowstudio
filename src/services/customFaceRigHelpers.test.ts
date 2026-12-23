import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProceduralFaceCenterX,
  isForeheadBindiOrTilakShape,
  isHeadRegionAttachment2D,
  isLikelyForeheadCenterMark,
  resolveCustomBindiShiftX,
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

test('isForeheadBindiOrTilakShape and isLikelyForeheadCenterMark classify bindi/tilak accurately without touching crowns, eyes, or nose', () => {
  const head = { cx: 0, cy: -56.5, rx: 21, ry: 25.5 };
  assert.equal(isForeheadBindiOrTilakShape({ partRole: 'bindi' }), true);
  assert.equal(isForeheadBindiOrTilakShape({ partRole: 'decor', id: 'maa_bindi' }), true);
  assert.equal(isForeheadBindiOrTilakShape({ partRole: 'head', name: 'Kumkum Tilak' }), true);
  assert.equal(isForeheadBindiOrTilakShape({ partRole: 'decor', id: 'earring_left' }), false);
  assert.equal(isForeheadBindiOrTilakShape({ partRole: 'decor', id: 'crown_gold' }), false);

  // Unnamed small red dot sitting in the forehead band between/above eyebrows
  assert.equal(isLikelyForeheadCenterMark({ cx: 0, cy: -68, rx: 3, ry: 3 }, head, true), true);
  assert.equal(isLikelyForeheadCenterMark({ cx: 0, cy: -66, rx: 2.5, ry: 2.5 }, head, true), true);

  // Wide crown, top jewel above hairline, eye at ±8, cheek blush at ±13, and nose/mouth below forehead band
  assert.equal(isLikelyForeheadCenterMark({ cx: 0, cy: -70, rx: 16, ry: 6 }, head, true), false);
  assert.equal(isLikelyForeheadCenterMark({ cx: 0, cy: -80, rx: 3, ry: 3 }, head, true), false);
  assert.equal(isLikelyForeheadCenterMark({ cx: -8, cy: -62, rx: 2.5, ry: 2.5 }, head, true), false);
  assert.equal(isLikelyForeheadCenterMark({ cx: 13, cy: -47, rx: 4, ry: 2.4 }, head, true), false);
  assert.equal(isLikelyForeheadCenterMark({ cx: 0, cy: -45, rx: 2, ry: 2 }, head, true), false);
  assert.equal(isLikelyForeheadCenterMark({ cx: 0, cy: -66, rx: 2.5, ry: 2.5 }, head, false), false);
});

test('computeProceduralFaceCenterX and resolveCustomBindiShiftX match exact eye/eyebrow midpoint across all yaw angles', () => {
  assert.equal(computeProceduralFaceCenterX({ yawSin: 0, yawCos: 1 }), 0);
  // 3/4 right: yawSin=0.32, yawCos=0.96, eyeOffset=7.2, maxShift=4.8
  const faceScale3Q = 0.84 + 0.16 * 0.96;
  const expected3QRight = 0.32 * 4.8 + faceScale3Q * (( -0.8 * 7.2 + 1.6 + 0.94 * 7.2) * 0.5);
  assert.ok(
    Math.abs(computeProceduralFaceCenterX({ yawSin: 0.32, yawCos: 0.96 }) - expected3QRight) < 1e-6,
  );
  // Exact mirror symmetry for left yaw
  assert.ok(
    Math.abs(
      computeProceduralFaceCenterX({ yawSin: -0.32, yawCos: 0.96 }) +
        computeProceduralFaceCenterX({ yawSin: 0.32, yawCos: 0.96 }),
    ) < 1e-6,
  );
  // Side profile: yawSin=0.68, yawCos=0.74
  const faceScaleSide = 0.84 + 0.16 * 0.74;
  const expectedSide = 0.68 * 4.8 + faceScaleSide * ((-0.8 * 7.2 + 1.6 + 0.94 * 7.2) * 0.5);
  assert.ok(
    Math.abs(computeProceduralFaceCenterX({ isSideProfile: true, yawSin: 0.68, yawCos: 0.74 }) - expectedSide) < 1e-6,
  );

  // resolveCustomBindiShiftX prioritizes renderedBrowMidX > renderedEyeMidX > headCenterX + profileFaceShiftPx
  assert.equal(
    resolveCustomBindiShiftX({
      bindiCx: 0,
      headCenterX: 0,
      profileFaceShiftPx: 6,
      renderedBrowMidX: 7.2,
      renderedEyeMidX: 6.5,
    }),
    7.2,
  );
  assert.equal(
    resolveCustomBindiShiftX({
      bindiCx: 1,
      headCenterX: 0,
      profileFaceShiftPx: 6,
      renderedBrowMidX: null,
      renderedEyeMidX: 6.5,
    }),
    5.5,
  );
  assert.equal(
    resolveCustomBindiShiftX({
      bindiCx: 0,
      headCenterX: 2,
      profileFaceShiftPx: 6,
    }),
    8,
  );
});

function makeCircleCenterSpyCtx() {
  type State = { a: number; b: number; c: number; d: number; e: number; f: number; fill: unknown; stroke: unknown; alpha: number };
  const stack: State[] = [];
  let st: State = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, fill: '#000', stroke: '#000', alpha: 1 };
  const filledCenters: Array<{
    cx: number;
    cy: number;
    fill: string;
    rotDeg: number;
    ux: number;
    uy: number;
    mA: number;
    mB: number;
    mC: number;
    mD: number;
  }> = [];
  let lastCenter: { cx: number; cy: number } | null = null;
  const xform = (x: number, y: number) => ({ x: st.a * x + st.c * y + st.e, y: st.b * x + st.d * y + st.f });
  const makeGrad = () => ({ addColorStop() {} });

  const ctx = {
    get fillStyle() { return st.fill; },
    set fillStyle(v: unknown) { st.fill = v; },
    get strokeStyle() { return st.stroke; },
    set strokeStyle(v: unknown) { st.stroke = v; },
    get globalAlpha() { return st.alpha; },
    set globalAlpha(v: number) { st.alpha = v; },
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
    save() { stack.push({ ...st }); },
    restore() { const prev = stack.pop(); if (prev) st = prev; },
    getTransform() { return { a: st.a, b: st.b, c: st.c, d: st.d, e: st.e, f: st.f }; },
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      st.a = a; st.b = b; st.c = c; st.d = d; st.e = e; st.f = f;
    },
    translate(tx: number, ty: number) { st.e += st.a * tx + st.c * ty; st.f += st.b * tx + st.d * ty; },
    rotate(rad: number) {
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const { a, b, c, d } = st;
      st.a = a * cos + c * sin; st.b = b * cos + d * sin;
      st.c = -a * sin + c * cos; st.d = -b * sin + d * cos;
    },
    scale(sx: number, sy: number) { st.a *= sx; st.b *= sx; st.c *= sy; st.d *= sy; },
    transform(m11: number, m12: number, m21: number, m22: number, dx: number, dy: number) {
      const { a, b, c, d, e, f } = st;
      st.a = a * m11 + c * m12; st.b = b * m11 + d * m12;
      st.c = a * m21 + c * m22; st.d = b * m21 + d * m22;
      st.e = a * dx + c * dy + e; st.f = b * dx + d * dy + f;
    },
    clearRect() {}, fillRect() {}, strokeRect() {}, clip() {},
    beginPath() { lastCenter = null; },
    closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    arc(x: number, y: number) { const p = xform(x, y); lastCenter = { cx: p.x, cy: p.y }; },
    arcTo() {}, roundRect() {},
    ellipse(x: number, y: number) { const p = xform(x, y); lastCenter = { cx: p.x, cy: p.y }; },
    rect() {},
    fill() {
      if (lastCenter && typeof st.fill === 'string') {
        const len = Math.hypot(st.a, st.b) || 1;
        filledCenters.push({
          cx: lastCenter.cx,
          cy: lastCenter.cy,
          fill: st.fill.toUpperCase(),
          rotDeg: (Math.atan2(st.b, st.a) * 180) / Math.PI,
          ux: st.a / len,
          uy: st.b / len,
          mA: st.a,
          mB: st.b,
          mC: st.c,
          mD: st.d,
        });
      }
    },
    stroke() {}, fillText() {}, strokeText() {},
    measureText(t: string) { return { width: t.length * 8 }; },
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    setLineDash() {}, drawImage() {},
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, filledCenters };
}

test('custom mother character (माँ) bindi stays strictly centered between eyebrows in front, left, right, side_profile, and tilted views', () => {
  const variants: Array<{
    label: string;
    bindiShape: Record<string, unknown>;
  }> = [
    {
      label: 'high forehead decor bindi with id',
      bindiShape: { kind: 'circle', partRole: 'decor', id: 'maa_bindi', cx: 0, cy: -68, r: 3, fill: '#DC2626' },
    },
    {
      label: 'explicit partRole=bindi',
      bindiShape: { kind: 'circle', partRole: 'bindi', cx: 0, cy: -66, r: 2.8, fill: '#DC2626' },
    },
    {
      label: 'unnamed plain red forehead circle',
      bindiShape: { kind: 'circle', partRole: 'decor', cx: 0, cy: -67, r: 2.5, fill: '#DC2626' },
    },
  ];

  const views: Array<{ facing: 'front' | 'left' | 'right'; pose?: string; headTiltDeg: number }> = [
    { facing: 'front', headTiltDeg: 0 },
    { facing: 'right', headTiltDeg: 0 },
    { facing: 'left', headTiltDeg: 0 },
    { facing: 'right', pose: 'side_profile', headTiltDeg: 0 },
    { facing: 'left', pose: 'side_profile', headTiltDeg: 0 },
    { facing: 'right', headTiltDeg: 14 },
    { facing: 'left', headTiltDeg: 14 },
  ];

  for (const variant of variants) {
    for (const v of views) {
      const { ctx, filledCenters } = makeCircleCenterSpyCtx();
      const customShapes = [
        { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 34, h: 52, borderRadius: 10, fill: '#DB2777' },
        { kind: 'ellipse', partRole: 'head', cx: 0, cy: -56.5, rx: 21, ry: 25.5, fill: '#F5C7A5', colorRole: 'skin' },
        { kind: 'ellipse', partRole: 'hair', cx: 0, cy: -74, rx: 22, ry: 11, fill: '#1E1B18' },
        { kind: 'ellipse', partRole: 'eyebrows', cx: -8, cy: -62.5, rx: 5.5, ry: 1.3, fill: '#24110F' },
        { kind: 'ellipse', partRole: 'eyebrows', cx: 8, cy: -62.5, rx: 5.5, ry: 1.3, fill: '#24110F' },
        { kind: 'circle', partRole: 'eyes', cx: -8, cy: -56, r: 2.5, fill: '#0F172A' },
        { kind: 'circle', partRole: 'eyes', cx: 8, cy: -56, r: 2.5, fill: '#0F172A' },
        variant.bindiShape,
        { kind: 'ellipse', partRole: 'mouth', cx: 0, cy: -42, rx: 5, ry: 2, fill: '#9F1239' },
      ];

      drawBlueprint2dScene({
        ctx,
        width: 1080,
        height: 1920,
        globalSec: 0,
        localSec: 0,
        sceneProgress: 0.5,
        driverState: { ...NEUTRAL_DRIVER, headTiltRad: 0, mouthOpenness: 0 },
        primaryBg: '#0F172A',
        secondaryBg: '#1E293B',
        accentColor: '#F59E0B',
        metallicAccent: '#FBBF24',
        shot: {
          shotId: 'test-maa-bindi',
          sceneType: 'cartoon_story',
          background: 'minimal_studio',
          characters: [
            {
              id: 'maa',
              name: 'माँ',
              style: 'custom',
              role: 'custom',
              facing: v.facing,
              pose: v.pose ?? 'standing',
              action: 'idle',
              expression: 'neutral',
              headTiltDeg: v.headTiltDeg,
              x: 0.5,
              y: 0.72,
              scale: 1,
              customShapes,
            },
          ],
        } as unknown as Blueprint2dRenderParams['shot'],
      });

      const brows = filledCenters.filter((c) => c.fill === '#24110F');
      const bindis = filledCenters.filter((c) => c.fill === '#DC2626');
      assert.equal(brows.length, 2, `${variant.label} (${v.facing}/${v.pose ?? '3Q'}): expected 2 eyebrows`);
      assert.equal(bindis.length, 1, `${variant.label} (${v.facing}/${v.pose ?? '3Q'}): expected 1 bindi`);

      const browMidX = (brows[0].cx + brows[1].cx) * 0.5;
      const browMidY = (brows[0].cy + brows[1].cy) * 0.5;
      const bindi = bindis[0];
      // Project (bindi - browMid) onto the rotated head's horizontal axis `u`
      const lateralErr = Math.abs((bindi.cx - browMidX) * bindi.ux + (bindi.cy - browMidY) * bindi.uy);
      assert.ok(
        lateralErr < 0.08,
        `${variant.label} (${v.facing}/${v.pose ?? 'standing'}/tilt=${v.headTiltDeg}): bindi drifted ${lateralErr.toFixed(3)}px from eyebrow midpoint`,
      );
    }
  }
});

test('procedural character tilak/bindi stays aligned to rendered eye midpoint in front, left, right, and side_profile views', () => {
  const views: Array<{ facing: 'front' | 'left' | 'right'; pose?: string }> = [
    { facing: 'front' },
    { facing: 'right' },
    { facing: 'left' },
    { facing: 'right', pose: 'side_profile' },
    { facing: 'left', pose: 'side_profile' },
  ];

  const cases = [
    {
      label: 'female educator accessory=tilak',
      char: {
        id: 'maa_proc',
        name: 'माँ',
        role: 'educator',
        characterPreset: 'educator',
        style: 'illustrated',
        action: 'idle',
        expression: 'neutral',
        appearance: { gender: 'female', accessory: 'tilak', eyeColor: '#123456' },
        x: 0.5,
        y: 0.72,
        scale: 1,
      },
      eyeFill: '#090D16',
    },
    {
      label: 'legacy sage tilak',
      char: {
        id: 'acharya_proc',
        name: 'आचार्य',
        role: 'sage',
        style: 'illustrated',
        action: 'idle',
        expression: 'neutral',
        appearance: { gender: 'male', outfitType: 'kurta', accessory: 'tilak' },
        x: 0.5,
        y: 0.72,
        scale: 1,
      },
      eyeFill: '#09090B',
    },
  ];

  for (const c of cases) {
    for (const v of views) {
      const { ctx, filledCenters } = makeCircleCenterSpyCtx();
      drawBlueprint2dScene({
        ctx,
        width: 1080,
        height: 1920,
        globalSec: 0,
        localSec: 0,
        sceneProgress: 0.5,
        driverState: { ...NEUTRAL_DRIVER, headTiltRad: 0, mouthOpenness: 0 },
        primaryBg: '#0F172A',
        secondaryBg: '#1E293B',
        accentColor: '#F59E0B',
        metallicAccent: '#FBBF24',
        shot: {
          shotId: 'test-proc-tilak',
          sceneType: 'cartoon_story',
          background: 'minimal_studio',
          characters: [
            {
              ...c.char,
              facing: v.facing,
              pose: v.pose ?? 'standing',
              eyeLookX: 0,
            },
          ],
        } as unknown as Blueprint2dRenderParams['shot'],
      });

      const eyes = filledCenters.filter((item) => item.fill === c.eyeFill);
      const tilaks = filledCenters.filter((item) => item.fill === '#EF4444');
      assert.ok(eyes.length >= 2, `${c.label} (${v.facing}/${v.pose ?? '3Q'}): expected 2 eye pupils`);
      assert.equal(tilaks.length, 1, `${c.label} (${v.facing}/${v.pose ?? '3Q'}): expected 1 tilak/bindi`);

      const eyeMidX = (eyes[0].cx + eyes[1].cx) * 0.5;
      const eyeMidY = (eyes[0].cy + eyes[1].cy) * 0.5;
      const tilak = tilaks[0];
      const det = tilak.mA * tilak.mD - tilak.mB * tilak.mC || 1;
      const localDx = ((tilak.cx - eyeMidX) * tilak.mD - (tilak.cy - eyeMidY) * tilak.mC) / det;
      assert.ok(
        Math.abs(localDx) < 0.05,
        `${c.label} (${v.facing}/${v.pose ?? 'standing'}): tilak drifted ${localDx.toFixed(4)} head units from eye midpoint`,
      );
    }
  }
});

test('head-surrounding halo glow and ring rims (e.g. Surya/Shani prabhavali) render behind torso/head/face, never over facial features', () => {
  const views: Array<{ facing: 'front' | 'right' | 'left' | 'back'; headTiltDeg: number }> = [
    { facing: 'front', headTiltDeg: 0 },
    { facing: 'right', headTiltDeg: 0 },
    { facing: 'left', headTiltDeg: 10 },
    { facing: 'back', headTiltDeg: 0 },
  ];

  for (const v of views) {
    const { ctx, filledCenters } = makeCircleCenterSpyCtx();
    const drawOrder: Array<{ op: 'fill' | 'stroke'; color: string; cx: number | null; cy: number | null }> = [];
    const origFill = ctx.fill.bind(ctx);
    const origStroke = ctx.stroke.bind(ctx);
    const origArc = ctx.arc.bind(ctx);
    let trackedPt: { cx: number; cy: number } | null = null;
    (ctx as unknown as { beginPath: () => void }).beginPath = () => {
      trackedPt = null;
    };
    (ctx as unknown as { arc: (x: number, y: number, r: number, sa: number, ea: number) => void }).arc = (
      x: number,
      y: number,
      r: number,
      sa: number,
      ea: number,
    ) => {
      origArc(x, y, r, sa, ea);
      const t = ctx.getTransform();
      trackedPt = { cx: t.a * x + t.c * y + t.e, cy: t.b * x + t.d * y + t.f };
    };
    ctx.fill = () => {
      origFill();
      if (typeof ctx.fillStyle === 'string') {
        drawOrder.push({
          op: 'fill',
          color: ctx.fillStyle.toUpperCase(),
          cx: trackedPt?.cx ?? null,
          cy: trackedPt?.cy ?? null,
        });
      }
    };
    ctx.stroke = () => {
      origStroke();
      if (typeof ctx.strokeStyle === 'string') {
        drawOrder.push({
          op: 'stroke',
          color: ctx.strokeStyle.toUpperCase(),
          cx: trackedPt?.cx ?? null,
          cy: trackedPt?.cy ?? null,
        });
      }
    };

    const customShapes = [
      { kind: 'circle', partRole: 'decor', x: 0, y: -55, r: 40, fill: '#FBBF24', opacity: 0.3 },
      { kind: 'ring', partRole: 'decor', x: 0, y: -55, r: 33, stroke: '#FFC83D', strokeWidth: 3.5, opacity: 0.85 },
      { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 48, borderRadius: 8, fill: '#F2751A' },
      { kind: 'rounded_rect', partRole: 'neck', x: 0, y: -29, w: 13, h: 14, fill: '#EDB27A' },
      { kind: 'circle', partRole: 'head', x: 0, y: -52, r: 22, fill: '#EDB27A' },
      { kind: 'polygon', partRole: 'decor', points: [[-16, -70], [0, -90], [16, -70]], fill: '#F6C453' },
      { kind: 'circle', partRole: 'eyes', x: -8, y: -54, r: 2.6, fill: '#2B1408' },
      { kind: 'circle', partRole: 'eyes', x: 8, y: -54, r: 2.6, fill: '#2B1408' },
      { kind: 'arc', partRole: 'mouth', x: 0, y: -44, r: 6, stroke: '#7C2D12' },
    ];

    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      globalSec: 0,
      localSec: 0,
      sceneProgress: 0.5,
      driverState: { ...NEUTRAL_DRIVER, headTiltRad: 0, mouthOpenness: 0 },
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      accentColor: '#F59E0B',
      metallicAccent: '#FBBF24',
      shot: {
        shotId: 'test-halo-rim-behind-head',
        sceneType: 'custom',
        background: 'minimal_studio',
        characters: [
          {
            id: 'surya',
            name: 'Surya Dev',
            style: 'custom',
            role: 'custom',
            facing: v.facing,
            pose: 'standing',
            action: 'idle',
            expression: 'neutral',
            headTiltDeg: v.headTiltDeg,
            x: 0.5,
            y: 0.72,
            scale: 1,
            customShapes,
          },
        ],
      } as unknown as Blueprint2dRenderParams['shot'],
    });

    const haloGlowIdx = drawOrder.findIndex((e) => e.op === 'fill' && e.color === '#FBBF24');
    const haloRingIdx = drawOrder.findIndex((e) => e.op === 'stroke' && e.color === '#FFC83D');
    const torsoIdx = drawOrder.findIndex((e) => e.op === 'fill' && e.color === '#F2751A');
    const headIdx = drawOrder.findIndex((e) => e.op === 'fill' && e.color === '#EDB27A');

    assert.ok(haloGlowIdx >= 0, `${v.facing}: expected halo glow draw`);
    assert.ok(haloRingIdx >= 0, `${v.facing}: expected halo ring draw`);
    assert.ok(torsoIdx >= 0, `${v.facing}: expected torso draw`);
    assert.ok(headIdx >= 0, `${v.facing}: expected head draw`);
    assert.ok(haloGlowIdx < torsoIdx, `${v.facing}: halo glow (${haloGlowIdx}) must draw before torso (${torsoIdx})`);
    assert.ok(haloRingIdx < torsoIdx, `${v.facing}: halo ring (${haloRingIdx}) must draw before torso (${torsoIdx})`);
    assert.ok(haloRingIdx < headIdx, `${v.facing}: halo ring (${haloRingIdx}) must draw before head (${headIdx})`);

    if (v.facing !== 'back') {
      const eyeIdx = drawOrder.findIndex((e) => e.op === 'fill' && e.color === '#2B1408');
      const crownIdx = drawOrder.findIndex((e) => e.op === 'fill' && e.color === '#F6C453');
      assert.ok(haloRingIdx < crownIdx, `${v.facing}: halo ring (${haloRingIdx}) must draw before crown (${crownIdx})`);
      assert.ok(haloRingIdx < eyeIdx, `${v.facing}: halo ring (${haloRingIdx}) must draw before eyes (${eyeIdx})`);
    }

    // Verify halo ring stays concentric with tilted/bobbed head center
    const headCenter = filledCenters.find((c) => c.fill === '#EDB27A');
    const haloRingEvt = drawOrder[haloRingIdx];
    assert.ok(headCenter && haloRingEvt.cx !== null && haloRingEvt.cy !== null);
    assert.ok(
      Math.abs(haloRingEvt.cx - headCenter.cx) < 1.5,
      `${v.facing}: halo ring X (${haloRingEvt.cx.toFixed(2)}) should match head center X (${headCenter.cx.toFixed(2)})`,
    );
  }
});

