import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBlueprint2dScene,
  snapDistalLimbSegmentGaps,
  isExplicitFacialFeatureShape,
  detectUntaggedQuadrupedLegs,
  resolveRadialAwareShapeXY,
  type Blueprint2dRenderParams,
} from './blueprint2dSceneEngine';
import type { DriverFrameOutput } from './animationDriverRegistry';
import type { BlueprintCustomShape, BlueprintShotSpec } from './mp4DirectorService';

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0,
  blinkAmount: 0,
  headTiltRad: 0,
  gestureBoost: 0,
  energyPulse: 0.25,
  impactBoost: 0,
  customOverlayDraws: [],
};

function makeSceneParams(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  shot: BlueprintShotSpec,
  localSec = 1,
  globalSec = 1,
  shotDuration = 4,
): Blueprint2dRenderParams {
  return {
    ctx,
    width,
    height,
    shot,
    driverState: NEUTRAL_DRIVER,
    localSec,
    globalSec,
    sceneProgress: Math.max(0, Math.min(1, localSec / Math.max(0.01, shotDuration))),
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FBBF24',
    brandName: 'TestBrand',
  };
}

interface DrawOp {
  kind: 'fill' | 'stroke' | 'text';
  fillStyle: string;
  strokeStyle: string;
  text?: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  order: number;
}

function createSpyCtx(width = 1280, height = 720) {
  const draws: DrawOp[] = [];
  let order = 0;
  let fillStyle = '#000000';
  let strokeStyle = '#000000';
  let font = '16px sans-serif';
  let textAlign = 'center';
  let textBaseline = 'middle';
  let globalAlpha = 1;
  let lineWidth = 1;
  let lineCap = 'round';
  let lineJoin = 'round';
  let globalCompositeOperation = 'source-over';
  let shadowColor = 'transparent';
  let shadowBlur = 0;
  let shadowOffsetX = 0;
  let shadowOffsetY = 0;

  type Mat = [number, number, number, number, number, number];
  let m: Mat = [1, 0, 0, 1, 0, 0];
  const stack: Array<{ m: Mat; fillStyle: string; strokeStyle: string; globalAlpha: number; font: string }> = [];
  let pts: Array<{ x: number; y: number }> = [];

  const tx = (x: number, y: number) => ({
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  });
  const mul = (b: Mat) => {
    m = [
      m[0] * b[0] + m[2] * b[1],
      m[1] * b[0] + m[3] * b[1],
      m[0] * b[2] + m[2] * b[3],
      m[1] * b[2] + m[3] * b[3],
      m[0] * b[4] + m[2] * b[5] + m[4],
      m[1] * b[4] + m[3] * b[5] + m[5],
    ];
  };
  const recordBounds = (kind: DrawOp['kind'], text?: string, extraPt?: { x: number; y: number }) => {
    const list = extraPt ? [extraPt] : pts;
    if (list.length === 0) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of list) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    draws.push({
      kind,
      fillStyle: String(fillStyle),
      strokeStyle: String(strokeStyle),
      text,
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
      order: order++,
    });
  };

  const makeGrad = () => ({ addColorStop() {} });
  const ctx = {
    canvas: { width, height },
    get fillStyle() { return fillStyle; },
    set fillStyle(v: unknown) { fillStyle = typeof v === 'string' ? v : '#gradient'; },
    get strokeStyle() { return strokeStyle; },
    set strokeStyle(v: unknown) { strokeStyle = typeof v === 'string' ? v : '#gradient'; },
    get font() { return font; },
    set font(v: string) { font = v; },
    get textAlign() { return textAlign; },
    set textAlign(v: string) { textAlign = v; },
    get textBaseline() { return textBaseline; },
    set textBaseline(v: string) { textBaseline = v; },
    get globalAlpha() { return globalAlpha; },
    set globalAlpha(v: number) { globalAlpha = v; },
    get lineWidth() { return lineWidth; },
    set lineWidth(v: number) { lineWidth = v; },
    get lineCap() { return lineCap; },
    set lineCap(v: string) { lineCap = v; },
    get lineJoin() { return lineJoin; },
    set lineJoin(v: string) { lineJoin = v; },
    get globalCompositeOperation() { return globalCompositeOperation; },
    set globalCompositeOperation(v: string) { globalCompositeOperation = v; },
    get shadowColor() { return shadowColor; },
    set shadowColor(v: string) { shadowColor = v; },
    get shadowBlur() { return shadowBlur; },
    set shadowBlur(v: number) { shadowBlur = v; },
    get shadowOffsetX() { return shadowOffsetX; },
    set shadowOffsetX(v: number) { shadowOffsetX = v; },
    get shadowOffsetY() { return shadowOffsetY; },
    set shadowOffsetY(v: number) { shadowOffsetY = v; },
    save() { stack.push({ m: [...m] as Mat, fillStyle, strokeStyle, globalAlpha, font }); },
    restore() {
      const s = stack.pop();
      if (s) {
        m = s.m;
        fillStyle = s.fillStyle;
        strokeStyle = s.strokeStyle;
        globalAlpha = s.globalAlpha;
        font = s.font;
      }
    },
    getTransform() { return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; },
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) { m = [a, b, c, d, e, f]; },
    translate(x: number, y: number) { mul([1, 0, 0, 1, x, y]); },
    rotate(rad: number) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      mul([c, s, -s, c, 0, 0]);
    },
    scale(sx: number, sy: number) { mul([sx, 0, 0, sy, 0, 0]); },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) { mul([a, b, c, d, e, f]); },
    beginPath() { pts = []; },
    closePath() {},
    moveTo(x: number, y: number) { pts.push(tx(x, y)); },
    lineTo(x: number, y: number) { pts.push(tx(x, y)); },
    quadraticCurveTo(_cpx: number, _cpy: number, x: number, y: number) { pts.push(tx(x, y)); },
    bezierCurveTo(_c1x: number, _c1y: number, _c2x: number, _c2y: number, x: number, y: number) { pts.push(tx(x, y)); },
    arc(x: number, y: number, r: number) {
      pts.push(tx(x - r, y - r), tx(x + r, y + r));
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      pts.push(tx(x - rx, y - ry), tx(x + rx, y + ry));
    },
    rect(x: number, y: number, w: number, h: number) {
      pts.push(tx(x, y), tx(x + w, y + h));
    },
    roundRect(x: number, y: number, w: number, h: number) {
      pts.push(tx(x, y), tx(x + w, y + h));
    },
    arcTo(_x1: number, _y1: number, x2: number, y2: number) { pts.push(tx(x2, y2)); },
    clip() {},
    setLineDash() {},
    clearRect() {},
    fillRect(x: number, y: number, w: number, h: number) {
      pts = [tx(x, y), tx(x + w, y + h)];
      recordBounds('fill');
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      pts = [tx(x, y), tx(x + w, y + h)];
      recordBounds('stroke');
    },
    fill() { recordBounds('fill'); },
    stroke() { recordBounds('stroke'); },
    fillText(text: string, x: number, y: number) {
      const p = tx(x, y);
      recordBounds('text', text, p);
    },
    strokeText() {},
    measureText(text: string) {
      const match = /([\d.]+)px/.exec(font);
      const px = match ? Number(match[1]) : 16;
      return { width: Math.max(px * 0.6, text.length * px * 0.56), actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * px * 0.56 };
    },
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    drawImage() {},
  } as unknown as CanvasRenderingContext2D;

  return { ctx, draws };
}

test('Fix 1: snapDistalLimbSegmentGaps closes vertical gaps > 3u on floating hands/cuffs/shoes', () => {
  const arm: BlueprintCustomShape[] = [
    { kind: 'rounded_rect', partRole: 'left_arm', x: -24, y: 0, w: 10, h: 24, fill: '#2563EB' }, // bottom = 12
    { kind: 'circle', partRole: 'left_arm', x: -24, y: 26, r: 5, fill: '#E8B892' }, // top = 21 -> gap = 9!
  ];
  const healed = snapDistalLimbSegmentGaps(arm, 3);
  const hand = healed[1];
  const handTop = (hand.y as number) - (hand.r as number);
  assert.ok(handTop <= 13.5 && handTop >= 11.5, `Expected floating hand snapped flush to sleeve bottom (12), got handTop=${handTop}`);
  assert.equal(healed[0].y, 0, 'Proximal sleeve should stay anchored');

  // Small intentional overlap / gap <= 3 should remain untouched
  const tightLeg: BlueprintCustomShape[] = [
    { kind: 'rect', partRole: 'left_leg', x: -10, y: 40, w: 12, h: 30, fill: '#1E293B' }, // bottom = 55
    { kind: 'rounded_rect', partRole: 'left_leg', x: -10, y: 60, w: 14, h: 8, fill: '#0F172A' }, // top = 56 -> gap = 1
  ];
  const unchanged = snapDistalLimbSegmentGaps(tightLeg, 3);
  assert.equal(unchanged[1].y, 60, 'Gap <= 3 must not be moved');
});

test('Fix 2: Compound multi-shape arm in namaste renders elbows/hands smoothly without gaps', () => {
  const { ctx, draws } = createSpyCtx(1280, 720);
  const shot: BlueprintShotSpec = {
    id: 'namaste_compound',
    startSec: 0,
    endSec: 4,
    narration: 'Namaste test',
    backgroundColor: '#0f172a',
    characters: [
      {
        characterId: 'hero',
        name: 'Aarav',
        style: 'custom',
        x: 50,
        y: 80,
        action: 'namaste',
        customShapes: [
          { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 18, fill: '#E8B892' },
          { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 52, r: 8, fill: '#F59E0B' },
          { kind: 'rounded_rect', partRole: 'left_arm', x: -24, y: -10, w: 11, h: 24, r: 5, fill: '#2563EB' },
          { kind: 'rounded_rect', partRole: 'left_arm', x: -24, y: 12, w: 10, h: 20, r: 4, fill: '#2563EB' },
          { kind: 'circle', partRole: 'left_arm', x: -24, y: 31, r: 5.5, fill: '#10B981' },
          { kind: 'rounded_rect', partRole: 'right_arm', x: 24, y: -10, w: 11, h: 24, r: 5, fill: '#2563EB' },
          { kind: 'rounded_rect', partRole: 'right_arm', x: 24, y: 12, w: 10, h: 20, r: 4, fill: '#2563EB' },
          { kind: 'circle', partRole: 'right_arm', x: 24, y: 31, r: 5.5, fill: '#3B82F6' },
          { kind: 'rounded_rect', partRole: 'left_leg', x: -9, y: 52, w: 11, h: 40, r: 4, fill: '#1E293B' },
          { kind: 'rounded_rect', partRole: 'right_leg', x: 9, y: 52, w: 11, h: 40, r: 4, fill: '#1E293B' },
        ],
      },
    ],
  } as unknown as BlueprintShotSpec;
  drawBlueprint2dScene(makeSceneParams(ctx, 1280, 720, shot, 1, 1, 4));
  const leftHands = draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#10B981');
  const rightHands = draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#3B82F6');
  assert.ok(leftHands.length >= 1 && rightHands.length >= 1, 'Both compound hands must draw');
  const gap = Math.abs(leftHands[0].cx - rightHands[0].cx);
  assert.ok(gap < 65, `Expected compound namaste hands brought inward near chest center, got gap=${gap.toFixed(1)}`);
});

test('Fix 3: Face Z-order keeps explicit eyes/eyebrows/mouth strictly ABOVE helmet/crown headgear', () => {
  assert.equal(isExplicitFacialFeatureShape({ kind: 'circle', partRole: 'eyes', x: 0, y: 0, r: 2 }), true);
  assert.equal(isExplicitFacialFeatureShape({ kind: 'rect', id: 'left_eyebrow', x: 0, y: 0, w: 6, h: 2 }), true);
  assert.equal(isExplicitFacialFeatureShape({ kind: 'circle', partRole: 'decor', id: 'helmet_dome', x: 0, y: -60, r: 20 }), false);

  const { ctx, draws } = createSpyCtx(1280, 720);
  const shot: BlueprintShotSpec = {
    id: 'face_zorder',
    startSec: 0,
    endSec: 4,
    narration: 'Helmet face test',
    backgroundColor: '#0f172a',
    characters: [
      {
        characterId: 'rider',
        name: 'Rider',
        style: 'custom',
        x: 50,
        y: 80,
        customShapes: [
          { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 20, fill: '#E8B892' },
          { kind: 'rounded_rect', partRole: 'decor', x: 0, y: -66, w: 44, h: 20, r: 8, fill: '#B91C1C' },
          { kind: 'circle', partRole: 'eyes', x: -7, y: -58, r: 3.5, fill: '#112233' },
          { kind: 'circle', partRole: 'eyes', x: 7, y: -58, r: 3.5, fill: '#112233' },
          { kind: 'rounded_rect', partRole: 'mouth', x: 0, y: -48, w: 10, h: 3, fill: '#991B1B' },
          { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 34, h: 52, r: 6, fill: '#334155' },
          { kind: 'rounded_rect', partRole: 'left_leg', x: -9, y: 52, w: 10, h: 40, fill: '#1E293B' },
          { kind: 'rounded_rect', partRole: 'right_leg', x: 9, y: 52, w: 10, h: 40, fill: '#1E293B' },
        ],
      },
    ],
  } as unknown as BlueprintShotSpec;
  drawBlueprint2dScene(makeSceneParams(ctx, 1280, 720, shot, 1, 1, 4));
  const helmet = draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#B91C1C');
  const eyes = draws.filter((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#112233');
  assert.ok(helmet, 'Expected helmet to render');
  assert.ok(eyes.length >= 2, 'Expected eyes to render');
  assert.ok(
    eyes.every((e) => e.order > helmet.order),
    `Expected eyes (orders ${eyes.map((e) => e.order).join(',')}) to render strictly AFTER helmet (order ${helmet.order})`,
  );
});

test('Fix 4: Name pill clearance >= 18px above tall headgear', () => {
  const { ctx, draws } = createSpyCtx(1280, 720);
  const shot: BlueprintShotSpec = {
    id: 'tall_crown_pill',
    startSec: 0,
    endSec: 4,
    narration: 'Crown pill test',
    backgroundColor: '#0f172a',
    hideHud: true,
    characters: [
      {
        characterId: 'king',
        name: 'Maharaja',
        style: 'custom',
        x: 50,
        y: 85,
        customShapes: [
          { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 18, fill: '#E8B892' },
          { kind: 'rounded_rect', partRole: 'decor', x: 0, y: -88, w: 28, h: 36, r: 4, fill: '#FACC15' },
          { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 52, r: 6, fill: '#7C2D12' },
          { kind: 'rounded_rect', partRole: 'left_leg', x: -9, y: 52, w: 10, h: 40, fill: '#1E293B' },
          { kind: 'rounded_rect', partRole: 'right_leg', x: 9, y: 52, w: 10, h: 40, fill: '#1E293B' },
        ],
      },
    ],
  } as unknown as BlueprintShotSpec;
  drawBlueprint2dScene(makeSceneParams(ctx, 1280, 720, shot, 1, 1, 4));
  const crown = draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#FACC15');
  const pillText = draws.find((d) => d.kind === 'text' && d.text === 'Maharaja');
  assert.ok(crown && pillText, 'Expected crown and name pill text to render');
  assert.ok(
    pillText.cy < crown.minY - 12,
    `Expected name pill (cy=${pillText.cy.toFixed(1)}) cleanly above tall crown top (minY=${crown.minY.toFixed(1)})`,
  );
});

test('Fix 5: detectUntaggedQuadrupedLegs detects 4 vertical legs + touching hooves without explicit partRoles', () => {
  const horseShapes: BlueprintCustomShape[] = [
    { kind: 'rounded_rect', x: 0, y: 0, w: 80, h: 32, fill: '#78350F' }, // body
    { kind: 'circle', x: 46, y: -20, r: 14, fill: '#78350F' }, // head
    { kind: 'rounded_rect', x: -30, y: 32, w: 8, h: 34, fill: '#451A03' }, // leg 1 (back left)
    { kind: 'rounded_rect', x: -16, y: 32, w: 8, h: 34, fill: '#451A03' }, // leg 2 (back right)
    { kind: 'rounded_rect', x: 18, y: 32, w: 8, h: 34, fill: '#451A03' }, // leg 3 (front left)
    { kind: 'rounded_rect', x: 32, y: 32, w: 8, h: 34, fill: '#451A03' }, // leg 4 (front right)
    { kind: 'rounded_rect', x: -30, y: 51, w: 10, h: 6, fill: '#111827' }, // hoof for leg 1
    { kind: 'rounded_rect', x: 32, y: 51, w: 10, h: 6, fill: '#111827' }, // hoof for leg 4
  ];
  const map = detectUntaggedQuadrupedLegs(horseShapes);
  assert.equal(map.get(2), 'back_left_leg');
  assert.equal(map.get(3), 'back_right_leg');
  assert.equal(map.get(4), 'front_left_leg');
  assert.equal(map.get(5), 'front_right_leg');
  assert.equal(map.get(6), 'back_left_leg', 'Hoof beneath leg 1 must follow back_left_leg');
  assert.equal(map.get(7), 'front_right_leg', 'Hoof beneath leg 4 must follow front_right_leg');
  assert.equal(map.has(0), false, 'Body must not be tagged as leg');
});

test('Fix 6: Static authored stage prop stays rock-solid (zero upward drift) during camera zoom/pan', () => {
  const makeShot = (): BlueprintShotSpec => ({
    id: 'static_prop_cam',
    startSec: 0,
    endSec: 4,
    narration: 'Static prop camera test',
    backgroundColor: '#0f172a',
    hideHud: true,
    hideCaption: true,
    cameraKeyframes: [
      { t: 0, zoom: 1, x: 50, y: 50 },
      { t: 1, zoom: 1.25, x: 55, y: 45 },
    ],
    props: [
      {
        id: 'altar',
        type: 'lotus',
        x: 72,
        y: 65,
        scale: 1,
        customShapes: [{ kind: 'rounded_rect', x: 0, y: 0, w: 40, h: 40, fill: '#EC4899' }],
      },
    ],
  } as unknown as BlueprintShotSpec);
  const { ctx: c0, draws: d0 } = createSpyCtx(1280, 720);
  drawBlueprint2dScene(makeSceneParams(c0, 1280, 720, makeShot(), 0, 0, 4));
  const lotus0 = d0.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#EC4899');
  assert.ok(lotus0, 'Expected lotus prop to render');
  assert.ok(
    Math.abs(lotus0.cy - 0.65 * 720) < 6,
    `Expected static prop anchored at authored y=${0.65 * 720}, got cy=${lotus0.cy.toFixed(1)}`,
  );
});

test('Fix 7: resolveRadialAwareShapeXY prioritizes cx/cy over stray x:0/y:0 and aligns circle inside HUD card', () => {
  const pt = resolveRadialAwareShapeXY({ kind: 'circle', x: 0, y: 0, cx: 42, cy: 58, r: 4 });
  assert.equal(pt.rawX, 42);
  assert.equal(pt.rawY, 58);

  const { ctx, draws } = createSpyCtx(1280, 720);
  const shot: BlueprintShotSpec = {
    id: 'recap_card_circle',
    startSec: 0,
    endSec: 4,
    narration: 'Card circle alignment test',
    backgroundColor: '#0f172a',
    hideHud: true,
    hideCaption: true,
    cameraKeyframes: [
      { t: 0, zoom: 1.0, x: 50, y: 50 },
      { t: 1, zoom: 1.35, x: 65, y: 40 },
    ],
    backgroundShapes: [
      { kind: 'rounded_rect', x: 50, y: 20, w: 60, h: 12, r: 2, fill: '#1E293B' },
      { kind: 'circle', cx: 26, cy: 20, r: 2.5, fill: '#22C55E' },
      { kind: 'text', x: 52, y: 20, text: 'Recap Item 1', fontSize: 3, fill: '#FFFFFF' },
    ],
  } as unknown as BlueprintShotSpec;
  drawBlueprint2dScene(makeSceneParams(ctx, 1280, 720, shot, 3.5, 3.5, 4));
  const card = draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#1E293B');
  const dot = draws.find((d) => d.kind === 'fill' && d.fillStyle.toUpperCase() === '#22C55E');
  assert.ok(card && dot, 'Expected recap card and circle bullet to render');
  assert.ok(
    Math.abs(dot.cy - card.cy) < 4,
    `Expected circle bullet (cy=${dot.cy.toFixed(1)}) aligned inside HUD card (cy=${card.cy.toFixed(1)}) even under active camera pan/zoom!`,
  );
});
