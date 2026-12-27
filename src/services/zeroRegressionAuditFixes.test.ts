import test from 'node:test';
import assert from 'node:assert/strict';

import {
  drawBlueprint2dScene,
  smoothNoseLPath,
  softenRadialHeadShapeForVolumetric,
} from './blueprint2dSceneEngine';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { validateAndAutoFixImportJson } from './studioQolUtilities';
import type { DriverFrameOutput } from './animationDriverRegistry';

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0.25,
  blinkAmount: 0,
  headTiltRad: 0,
  gestureBoost: 0,
  energyPulse: 0.2,
  impactBoost: 0,
  customOverlayDraws: [],
};

interface CanvasSpyOp {
  type: 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'bezierCurveTo' | 'arc' | 'roundRect' | 'rect' | 'fillRect' | 'fillText';
  x: number;
  y: number;
  worldX: number;
  worldY: number;
  w?: number;
  h?: number;
  r?: number;
  worldR?: number;
  text?: string;
  strokeStyle: string;
  fillStyle: string;
  lineWidth: number;
  globalAlpha: number;
  gradientColors?: string[];
}

function createAuditCanvasSpy() {
  let mat: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
  const stack: Array<{
    mat: [number, number, number, number, number, number];
    strokeStyle: unknown;
    fillStyle: unknown;
    lineWidth: number;
    globalAlpha: number;
    font: string;
  }> = [];
  const ops: CanvasSpyOp[] = [];
  const filledPaths: Array<{ fillStyle: string; gradientColors: string[]; boundsCount: number }> = [];
  const strokedPaths: Array<{ strokeStyle: string; lineWidth: number; opsSlice: CanvasSpyOp[] }> = [];
  let pathOps: CanvasSpyOp[] = [];
  let curStroke: unknown = '#000000';
  let curFill: unknown = '#000000';
  let curLineWidth = 1;
  let curGlobalAlpha = 1;
  let curFont = '16px sans-serif';

  const apply = (x: number, y: number): [number, number] => [
    mat[0] * x + mat[2] * y + mat[4],
    mat[1] * x + mat[3] * y + mat[5],
  ];

  const mul = (m: [number, number, number, number, number, number]) => {
    mat = [
      mat[0] * m[0] + mat[2] * m[1],
      mat[1] * m[0] + mat[3] * m[1],
      mat[0] * m[2] + mat[2] * m[3],
      mat[1] * m[2] + mat[3] * m[3],
      mat[0] * m[4] + mat[2] * m[5] + mat[4],
      mat[1] * m[4] + mat[3] * m[5] + mat[5],
    ];
  };

  const describeStyle = (s: unknown): { label: string; gradColors: string[] } => {
    if (s && typeof s === 'object' && Array.isArray((s as { _colors?: string[] })._colors)) {
      return {
        label: 'GRADIENT',
        gradColors: [...(s as { _colors: string[] })._colors],
      };
    }
    return { label: String(s ?? ''), gradColors: [] };
  };

  const pushOp = (
    type: CanvasSpyOp['type'],
    x: number,
    y: number,
    extra: Partial<CanvasSpyOp> = {},
  ) => {
    const [wx, wy] = apply(x, y);
    const st = describeStyle(curStroke);
    const fl = describeStyle(curFill);
    const op: CanvasSpyOp = {
      type,
      x,
      y,
      worldX: wx,
      worldY: wy,
      strokeStyle: st.label,
      fillStyle: fl.label,
      lineWidth: curLineWidth,
      globalAlpha: curGlobalAlpha,
      gradientColors: fl.gradColors.length > 0 ? fl.gradColors : st.gradColors,
      ...extra,
    };
    ops.push(op);
    pathOps.push(op);
    return op;
  };

  const makeGrad = () => {
    const colors: string[] = [];
    return {
      _colors: colors,
      addColorStop(_offset: number, color: string) {
        colors.push(color);
      },
    };
  };

  const ctx = {
    get globalAlpha() {
      return curGlobalAlpha;
    },
    set globalAlpha(v: number) {
      curGlobalAlpha = v;
    },
    globalCompositeOperation: 'source-over',
    get lineWidth() {
      return curLineWidth;
    },
    set lineWidth(v: number) {
      curLineWidth = v;
    },
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    get font() {
      return curFont;
    },
    set font(v: string) {
      curFont = v;
    },
    textAlign: 'left',
    textBaseline: 'alphabetic',
    filter: 'none',
    get strokeStyle() {
      return curStroke;
    },
    set strokeStyle(v: unknown) {
      curStroke = v;
    },
    get fillStyle() {
      return curFill;
    },
    set fillStyle(v: unknown) {
      curFill = v;
    },
    save() {
      stack.push({
        mat: [...mat] as [number, number, number, number, number, number],
        strokeStyle: curStroke,
        fillStyle: curFill,
        lineWidth: curLineWidth,
        globalAlpha: curGlobalAlpha,
        font: curFont,
      });
    },
    restore() {
      const prev = stack.pop();
      if (prev) {
        mat = prev.mat;
        curStroke = prev.strokeStyle;
        curFill = prev.fillStyle;
        curLineWidth = prev.lineWidth;
        curGlobalAlpha = prev.globalAlpha;
        curFont = prev.font;
      }
    },
    translate(tx: number, ty: number) {
      mul([1, 0, 0, 1, tx, ty]);
    },
    rotate(rad: number) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      mul([c, s, -s, c, 0, 0]);
    },
    scale(sx: number, sy: number) {
      mul([sx, 0, 0, sy, 0, 0]);
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      mul([a, b, c, d, e, f]);
    },
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      mat = [a, b, c, d, e, f];
    },
    getTransform() {
      return { a: mat[0], b: mat[1], c: mat[2], d: mat[3], e: mat[4], f: mat[5] };
    },
    beginPath() {
      pathOps = [];
    },
    closePath() {},
    moveTo(x: number, y: number) {
      pushOp('moveTo', x, y);
    },
    lineTo(x: number, y: number) {
      pushOp('lineTo', x, y);
    },
    quadraticCurveTo(_cx: number, _cy: number, x: number, y: number) {
      pushOp('quadraticCurveTo', x, y);
    },
    bezierCurveTo(_c1x: number, _c1y: number, _c2x: number, _c2y: number, x: number, y: number) {
      pushOp('bezierCurveTo', x, y);
    },
    arc(x: number, y: number, r: number) {
      const worldR = r * Math.hypot(mat[0], mat[1]);
      pushOp('arc', x, y, { r, worldR });
    },
    arcTo() {},
    ellipse() {},
    rect(x: number, y: number, w: number, h: number) {
      pushOp('rect', x, y, { w, h });
    },
    roundRect(x: number, y: number, w: number, h: number) {
      pushOp('roundRect', x, y, { w, h });
    },
    fill() {
      const fl = describeStyle(curFill);
      filledPaths.push({
        fillStyle: fl.label,
        gradientColors: fl.gradColors,
        boundsCount: pathOps.length,
      });
    },
    stroke() {
      const st = describeStyle(curStroke);
      for (const op of pathOps) {
        op.strokeStyle = st.label;
      }
      strokedPaths.push({
        strokeStyle: st.label,
        lineWidth: curLineWidth,
        opsSlice: [...pathOps],
      });
    },
    clip() {},
    setLineDash() {},
    getLineDash() {
      return [];
    },
    fillRect(x: number, y: number, w: number, h: number) {
      pushOp('fillRect', x, y, { w, h });
    },
    strokeRect() {},
    clearRect() {},
    fillText(text: string, x: number, y: number) {
      pushOp('fillText', x, y, { text });
    },
    strokeText() {},
    measureText(txt: string) {
      const pxMatch = /(\d+(?:\.\d+)?)px/.exec(curFont);
      const fontSize = pxMatch ? Number.parseFloat(pxMatch[1]) : 16;
      return {
        width: txt.length * fontSize * 0.54,
        actualBoundingBoxAscent: fontSize * 0.8,
        actualBoundingBoxDescent: fontSize * 0.2,
      };
    },
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    drawImage() {},
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops, filledPaths, strokedPaths };
}

test('Area 1: softenRadialHeadShapeForVolumetric lifts dark outer radial stops without mutating non-head roles', () => {
  const head = {
    kind: 'circle' as const,
    partRole: 'head',
    cx: 0,
    cy: -44,
    r: 18,
    fill: '#E8B89A',
    fillGradient: {
      type: 'radial' as const,
      stops: [
        { offset: 0, color: '#F5C7A5' },
        { offset: 0.72, color: '#D49A74' },
        { offset: 1, color: '#6E4630' },
      ],
    },
  };
  const softened = softenRadialHeadShapeForVolumetric(head as any, true);
  const softGrad =
    softened.fillGradient && typeof softened.fillGradient === 'object' ? softened.fillGradient : null;
  assert.ok(softGrad && Array.isArray(softGrad.stops) && softGrad.stops.length === 3);
  const outerHex = softGrad!.stops[2].color ?? '';
  const oldB = Number.parseInt('6E', 16);
  const newR = Number.parseInt(outerHex.slice(1, 3), 16);
  assert.ok(newR > oldB + 40, `Expected outer stop darkened mud to be lifted toward highlight skin, got ${outerHex}`);

  const sleeve = { ...head, partRole: 'left_upper_arm' };
  const untouched = softenRadialHeadShapeForVolumetric(sleeve as any, true);
  const untouchedGrad =
    untouched.fillGradient && typeof untouched.fillGradient === 'object' ? untouched.fillGradient : null;
  assert.equal(untouchedGrad?.stops[2].color, '#6E4630');
});

test('Area 1 & 2: skin drift harmonization preserves blue sleeves/cuffs/gloves while syncing mismatched neck/hand, and joints weld seamlessly', () => {
  const { ctx, filledPaths } = createAuditCanvasSpy();
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'skin_and_joints_test',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      shadingMode: 'volumetric_25d',
      lightDir: [-0.6, -0.7],
      narration: '',
      characters: [
        {
          characterId: 'hero_rig',
          style: 'custom',
          x: 0.5,
          y: 0.78,
          scale: 1,
          action: 'waving',
          facing: 'right',
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 38, h: 54, fill: '#1D4ED8' },
            // Off-shade greyer neck/forearm/hand vs brighter face head
            { kind: 'rounded_rect', partRole: 'neck', x: 0, y: -27, w: 12, h: 12, fill: '#C59A7E' },
            { kind: 'circle', partRole: 'head', cx: 0, cy: -44, r: 18, fill: '#F0C4A6' },
            // Sleeve (blue) must stay blue; forearm skin should harmonize; cuff (white) stays white; dark glove untouched if distant
            { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 24, y: -12, w: 12, h: 24, fill: '#1D4ED8' },
            { kind: 'rounded_rect', partRole: 'right_forearm', x: 24, y: 12, w: 10, h: 22, fill: '#C79B7F' },
            { kind: 'rounded_rect', partRole: 'right_hand', x: 24, y: 26, w: 9, h: 10, fill: '#F0C4A6' },
            { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -24, y: -12, w: 12, h: 24, fill: '#1D4ED8' },
            { kind: 'rounded_rect', partRole: 'left_forearm', x: -24, y: 12, w: 10, h: 22, fill: '#FFFFFF' },
            { kind: 'rounded_rect', partRole: 'left_hand', x: -24, y: 26, w: 9, h: 10, fill: '#111827' },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });

  const fillColors = filledPaths.map((p) => p.fillStyle.toUpperCase());
  assert.ok(fillColors.includes('#1D4ED8'), 'Blue upper arm sleeves must be preserved');
  assert.ok(fillColors.includes('#FFFFFF'), 'White cuff/forearm must be preserved');
  assert.ok(fillColors.includes('#111827'), 'Dark glove hand must be preserved');
  assert.ok(
    !fillColors.includes('#C59A7E') && !fillColors.includes('#C79B7F'),
    `Off-shade skin tones should harmonize toward face reference tone; saw ${fillColors.join(', ')}`,
  );
});

test('Area 3: smoothNoseLPath converts sharp 3-point L-line into quadratic Q curve and leaves rich Bezier noses intact', () => {
  const sharpNose = 'M -2 -44 L -6 -38 L -1 -37';
  const smoothed = smoothNoseLPath(sharpNose);
  assert.ok(smoothed.includes(' Q '), `Expected quadratic curve smoothing, got "${smoothed}"`);
  assert.ok(smoothed.startsWith('M -2 -44 '), 'Must preserve nose root start point');

  const relSharpNose = 'm -2 -44 l -4 6 l 5 1';
  const smoothedRel = smoothNoseLPath(relSharpNose);
  assert.ok(smoothedRel.includes(' Q '), `Expected relative L-nose smoothing, got "${smoothedRel}"`);

  const cubicNose = 'M -2 -44 C -5 -41 -5 -38 -1 -37';
  assert.equal(smoothNoseLPath(cubicNose), cubicNose, 'Existing cubic Bezier nose paths must remain untouched');
});

test('Area 3: dark internal torso overlays are softened and curved nose renders with quadratic curve & softer stroke', () => {
  const { ctx, ops, filledPaths } = createAuditCanvasSpy();
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'torso_and_nose_test',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      characters: [
        {
          characterId: 'kurta_speaker',
          style: 'custom',
          x: 0.5,
          y: 0.80,
          scale: 1,
          action: 'idle',
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 40, h: 56, fill: '#F59E0B' },
            // Harsh near-black internal shadow patch inside torso
            {
              kind: 'polygon',
              partRole: 'torso',
              points: [
                [-18, -22],
                [4, -22],
                [-6, 22],
                [-18, 22],
              ],
              fill: '#0A0A0C',
              stroke: '#000000',
              strokeWidth: 2,
              opacity: 0.6,
            },
            { kind: 'circle', partRole: 'head', cx: 0, cy: -44, r: 18, fill: '#F5C7A5' },
            {
              kind: 'svg_path',
              id: 'character_nose',
              partRole: 'head',
              d: 'M -1 -45 L -5 -39 L 0 -38',
              fill: 'none',
              stroke: '#7C4A2D',
              strokeWidth: 3,
            },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.12,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });

  const qOps = ops.filter((op) => op.type === 'quadraticCurveTo');
  assert.ok(qOps.length > 0, 'Expected nose L-path to draw with quadraticCurveTo smoothing');

  // Verify harsh near-black polygon inside torso converted to softened gradient fill (not solid #0A0A0C)
  const rawBlackPolygonFill = filledPaths.some((p) => p.fillStyle.toUpperCase() === '#0A0A0C');
  assert.equal(rawBlackPolygonFill, false, 'Harsh dark torso overlay polygon must be converted to soft fading gradient');
});

test('Area 4: character name pills respect multi-line top titles, tall captions, and sibling pills across 9:16, 16:9, 1:1, and 4:5', () => {
  const aspectRatios: Array<{ w: number; h: number; label: string }> = [
    { w: 1080, h: 1920, label: '9:16' },
    { w: 1920, h: 1080, label: '16:9' },
    { w: 1080, h: 1080, label: '1:1' },
    { w: 1080, h: 1350, label: '4:5' },
  ];

  for (const ar of aspectRatios) {
    const { ctx, ops } = createAuditCanvasSpy();
    drawBlueprint2dScene({
      ctx,
      width: ar.w,
      height: ar.h,
      shot: {
        id: `pill_bounds_${ar.label}`,
        title: 'THIS IS A VERY LONG MULTI-LINE HEADLINE THAT OCCUPIES THE UPPER SAFE ZONE AREA',
        footerHandle: '@auditstudio',
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 6,
        narration:
          'This is an extended multi-line spoken caption that sits at the bottom of the frame and must never collide with character name pills in any aspect ratio.',
        characters: [
          {
            characterId: 'char_a',
            name: 'Speaker One',
            style: 'custom',
            x: 0.45,
            y: 0.78,
            scale: 1.45,
            action: 'talking',
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 52, fill: '#0EA5E9' },
              { kind: 'circle', partRole: 'head', cx: 0, cy: -42, r: 18, fill: '#F5C7A5' },
            ],
          },
          {
            characterId: 'char_b',
            name: 'Speaker Two',
            style: 'custom',
            x: 0.49,
            y: 0.79,
            scale: 1.45,
            action: 'idle',
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 52, fill: '#10B981' },
              { kind: 'circle', partRole: 'head', cx: 0, cy: -42, r: 18, fill: '#F5C7A5' },
            ],
          },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: 1.5,
      globalSec: 1.5,
      sceneProgress: 0.25,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'AuditBrand',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });

    const pillTexts = ops.filter(
      (op) => op.type === 'fillText' && (op.text === 'Speaker One' || op.text === 'Speaker Two'),
    );
    assert.equal(pillTexts.length, 2, `Expected both name pills drawn on ${ar.label}`);

    const minSafeY = ar.h * 0.10;
    const maxSafeY = ar.h * 0.90;
    for (const pt of pillTexts) {
      assert.ok(
        pt.worldY >= minSafeY && pt.worldY <= maxSafeY,
        `Pill "${pt.text}" Y=${pt.worldY.toFixed(1)} out of safe range [${minSafeY.toFixed(1)}..${maxSafeY.toFixed(1)}] on ${ar.label}`,
      );
    }
    const yDelta = Math.abs(pillTexts[0].worldY - pillTexts[1].worldY);
    const xDelta = Math.abs(pillTexts[0].worldX - pillTexts[1].worldX);
    assert.ok(
      yDelta > 20 || xDelta > 90,
      `Sibling name pills overlapped on ${ar.label}: p1=(${pillTexts[0].worldX.toFixed(1)},${pillTexts[0].worldY.toFixed(1)}), p2=(${pillTexts[1].worldX.toFixed(1)},${pillTexts[1].worldY.toFixed(1)})`,
    );
  }
});

test('Area 5: backgroundShapes clamps top rect, centers badge at (50%, 40%), skips type:group neg-Y clamping, and scales group line vs ring uniformly in 9:16', () => {
  const rawInput = JSON.stringify({
    title: 'Group & Background Sanity',
    shots: [
      {
        id: 'bg_group_test',
        durationSec: 4,
        backgroundShapes: [
          {
            type: 'group',
            x: 50,
            y: 50,
            children: [
              { kind: 'circle', cx: 0, cy: 0, r: 22, stroke: '#38BDF8', fill: 'none', strokeWidth: 2 },
              { kind: 'line', x1: -22, y1: -5.5, x2: 22, y2: -5.5, stroke: '#F59E0B', strokeWidth: 2 },
            ],
          },
          { kind: 'rect', x: 50, y: -15, w: 80, h: 20, anchor: 'center', fill: '#EF4444' },
        ],
      },
    ],
  });

  const fixed = validateAndAutoFixImportJson(rawInput);
  assert.equal(fixed.ok, true);
  const parsed = fixed.parsed as { shots: Array<{ backgroundShapes: Array<Record<string, unknown>> }> };
  const grp = parsed.shots[0].backgroundShapes[0] as { children: Array<Record<string, unknown>> };
  assert.equal(grp.children[1].y1, -5.5, 'type: "group" local negative child y1 must NOT be clamped');
  assert.equal(parsed.shots[0].backgroundShapes[1].y, 0, 'Root negative backgroundShape y must clamp to 0');

  const { ctx, ops } = createAuditCanvasSpy();
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'bg_group_render',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      backgroundShapes: [
        { kind: 'rect', x: 50, y: 0, w: 80, h: 20, anchor: 'center', fill: '#EF4444' },
        { kind: 'badge', x: 50, y: 40, text: 'CENTERED', fill: '#10B981', textColor: '#FFFFFF' },
        {
          kind: 'group',
          x: 50,
          y: 65,
          children: [
            { kind: 'ring', cx: 0, cy: 0, r: 22, stroke: '#38BDF8', strokeWidth: 2 },
            { kind: 'line', x1: -22, y1: 0, x2: 22, y2: 0, stroke: '#F59E0B', strokeWidth: 2 },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.12,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });

  const badgeOp = ops.find((op) => op.type === 'fillText' && op.text === 'CENTERED');
  assert.ok(badgeOp, 'Expected CENTERED badge text rendered');
  const badgeXPct = (badgeOp!.worldX / 1080) * 100;
  const badgeYPct = (badgeOp!.worldY / 1920) * 100;
  assert.ok(Math.abs(badgeXPct - 50) < 2, `Expected badge at 50% X, got ${badgeXPct.toFixed(2)}%`);
  assert.ok(Math.abs(badgeYPct - 40) < 2, `Expected badge at 40% Y, got ${badgeYPct.toFixed(2)}%`);

  const ringOp = ops.find((op) => op.type === 'arc' && (op.worldR ?? 0) > 150 && (op.strokeStyle.toUpperCase() === '#38BDF8' || op.fillStyle.toUpperCase() === '#38BDF8'));
  const lineEnd = ops.find((op) => op.type === 'lineTo' && op.strokeStyle.toUpperCase() === '#F59E0B');
  const lineIdx = lineEnd ? ops.indexOf(lineEnd) : -1;
  const lineStart = lineIdx > 0 ? ops[lineIdx - 1] : undefined;
  assert.ok(ringOp && lineStart && lineEnd && lineStart.type === 'moveTo', 'Expected ring and line inside group');
  const lineWorldHalf = Math.hypot(lineEnd!.worldX - lineStart!.worldX, lineEnd!.worldY - lineStart!.worldY) * 0.5;
  const ringWorldR = ringOp!.worldR ?? 0;
  assert.ok(
    Math.abs(lineWorldHalf - ringWorldR) <= 2.5,
    `Group line half-width (${lineWorldHalf.toFixed(1)}px) must match ring world radius (${ringWorldR.toFixed(1)}px)`,
  );
});

test('Area 6: validateAndAutoFixBlueprint preserves audio.bgmEnabled: false even when audioMood is specified', () => {
  const result = validateAndAutoFixBlueprint({
    title: 'Silent Blueprint',
    audioMood: 'epic_cinematic',
    audio: {
      bgmEnabled: false,
      bgmMode: 'cinematic_rise',
    },
    shots: [
      {
        id: 's1',
        durationSec: 4,
        audioMood: 'upbeat_corporate',
        narration: 'Silence test shot.',
      },
    ],
  });

  const audio = (result.fixedObject as { audio?: { bgmEnabled?: boolean; bgmMode?: string } }).audio;
  assert.equal(audio?.bgmEnabled, false, 'bgmEnabled: false must never be overwritten by audioMood');
  assert.equal(audio?.bgmMode, 'none', 'bgmMode must normalize to "none" when bgmEnabled is false');
});
