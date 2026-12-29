import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalizeCustomPartRole,
  drawBlueprint2dScene,
  normalizeEntityCustomShapes,
} from './blueprint2dSceneEngine';
import { parseAndValidatePresetJson } from './cinemaStyleStore';

function createRigSpyCtx(width = 1080, height = 1920) {
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const allFills: string[] = [];
  const draws: Array<{
    kind: 'rect' | 'roundRect' | 'fillRect' | 'ellipse' | 'arc';
    fillStyle: string;
    x: number;
    y: number;
    w: number;
    h: number;
    worldMinX: number;
    worldMaxX: number;
    worldMinY: number;
    worldMaxY: number;
    tx: number;
    ty: number;
    a: number;
    d: number;
  }> = [];
  // Track full 2D affine matrix [a, b, c, d, e, f]
  let m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const stack: Array<typeof m> = [];
  const mul = (n: typeof m) => {
    m = {
      a: m.a * n.a + m.c * n.b,
      b: m.b * n.a + m.d * n.b,
      c: m.a * n.c + m.c * n.d,
      d: m.b * n.c + m.d * n.d,
      e: m.a * n.e + m.c * n.f + m.e,
      f: m.b * n.e + m.d * n.f + m.f,
    };
  };
  const project = (x: number, y: number) => ({
    x: m.a * x + m.c * y + m.e,
    y: m.b * x + m.d * y + m.f,
  });
  let currentFill = '#000000';
  let pendingRect: { kind: 'rect' | 'roundRect'; x: number; y: number; w: number; h: number } | null = null;
  let pendingEllipse: { x: number; y: number; rx: number; ry: number } | null = null;

  const recordBox = (
    kind: 'rect' | 'roundRect' | 'fillRect' | 'ellipse' | 'arc',
    x: number,
    y: number,
    w: number,
    h: number,
    fillStyle: string,
  ) => {
    const pts = [
      project(x, y),
      project(x + w, y),
      project(x, y + h),
      project(x + w, y + h),
    ];
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    draws.push({
      kind,
      fillStyle,
      x,
      y,
      w,
      h,
      worldMinX: Math.min(...xs),
      worldMaxX: Math.max(...xs),
      worldMinY: Math.min(...ys),
      worldMaxY: Math.max(...ys),
      tx: m.e,
      ty: m.f,
      a: m.a,
      d: m.d,
    });
  };

  const ctx = {
    canvas: { width, height },
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(v: string) {
      currentFill = typeof v === 'string' ? v : currentFill;
    },
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    save() {
      stack.push({ ...m });
    },
    restore() {
      const prev = stack.pop();
      if (prev) m = prev;
    },
    translate(dx: number, dy: number) {
      mul({ a: 1, b: 0, c: 0, d: 1, e: dx, f: dy });
    },
    scale(sx: number, sy: number) {
      mul({ a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });
    },
    rotate(rad: number) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      mul({ a: c, b: s, c: -s, d: c, e: 0, f: 0 });
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      mul({ a, b, c, d, e, f });
    },
    setTransform(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) {
      m = { a, b, c, d, e, f };
    },
    resetTransform() {
      m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    },
    getTransform() {
      return { ...m };
    },
    beginPath() {
      pendingRect = null;
      pendingEllipse = null;
    },
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    arc(x: number, y: number, r: number) {
      pendingEllipse = { x, y, rx: r, ry: r };
    },
    arcTo: noop,
    ellipse(x: number, y: number, rx: number, ry: number) {
      pendingEllipse = { x, y, rx, ry };
    },
    rect(x: number, y: number, w: number, h: number) {
      pendingRect = { kind: 'rect', x, y, w, h };
    },
    roundRect(x: number, y: number, w: number, h: number) {
      pendingRect = { kind: 'roundRect', x, y, w, h };
    },
    fill() {
      allFills.push(currentFill.toLowerCase());
      if (pendingRect) {
        recordBox(pendingRect.kind, pendingRect.x, pendingRect.y, pendingRect.w, pendingRect.h, currentFill);
      } else if (pendingEllipse) {
        recordBox(
          'ellipse',
          pendingEllipse.x - pendingEllipse.rx,
          pendingEllipse.y - pendingEllipse.ry,
          pendingEllipse.rx * 2,
          pendingEllipse.ry * 2,
          currentFill,
        );
      }
    },
    stroke: noop,
    clip: noop,
    fillRect(x: number, y: number, w: number, h: number) {
      recordBox('fillRect', x, y, w, h, currentFill);
    },
    strokeRect: noop,
    clearRect: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (t: string) => ({
      width: t.length * 9,
      actualBoundingBoxAscent: 12,
      actualBoundingBoxDescent: 4,
    }),
    setLineDash: noop,
    getLineDash: () => [],
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    createPattern: () => null,
    drawImage: noop,
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    putImageData: noop,
  } as unknown as CanvasRenderingContext2D;

  return { ctx, draws, allFills, stackDepth: () => stack.length };
}

const NEUTRAL_DRIVER = {
  energyPulse: 0,
  beatPulse: 0,
  amplitude: 0,
  bass: 0,
  mid: 0,
  high: 0,
  bpm: 120,
  wordIndex: 0,
  spokenWords: [],
  activeWord: '',
  isSpeaking: false,
  progress: 0.5,
  timeSec: 0.5,
};

test('Fix 6a: canonicalizeCustomPartRole and JSON preset sanitization preserve all 12 granular limb roles and aliases', () => {
  const granularRoles = [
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
    'left_foot',
    'right_foot',
  ] as const;

  for (const role of granularRoles) {
    assert.equal(canonicalizeCustomPartRole(role), role, `Must preserve granular role ${role}`);
  }

  // Alias canonicalization keeps granular precision
  assert.equal(canonicalizeCustomPartRole('upper_left_arm'), 'left_upper_arm');
  assert.equal(canonicalizeCustomPartRole('upper_right_arm'), 'right_upper_arm');
  assert.equal(canonicalizeCustomPartRole('forearm_left'), 'left_forearm');
  assert.equal(canonicalizeCustomPartRole('right_lower_arm'), 'right_forearm');
  assert.equal(canonicalizeCustomPartRole('hand_left'), 'left_hand');
  assert.equal(canonicalizeCustomPartRole('hand_right'), 'right_hand');
  assert.equal(canonicalizeCustomPartRole('left_upper_leg'), 'left_thigh');
  assert.equal(canonicalizeCustomPartRole('upper_right_leg'), 'right_thigh');
  assert.equal(canonicalizeCustomPartRole('left_calf'), 'left_shin');
  assert.equal(canonicalizeCustomPartRole('lower_right_leg'), 'right_shin');
  assert.equal(canonicalizeCustomPartRole('foot_left'), 'left_foot');
  assert.equal(canonicalizeCustomPartRole('foot_right'), 'right_foot');

  // Monolithic aliases remain intact
  assert.equal(canonicalizeCustomPartRole('arm_left'), 'left_arm');
  assert.equal(canonicalizeCustomPartRole('arm_right'), 'right_arm');
  assert.equal(canonicalizeCustomPartRole('leg_left'), 'left_leg');
  assert.equal(canonicalizeCustomPartRole('leg_right'), 'right_leg');

  // End-to-end JSON sanitizer round-trip preserves left_foot/right_foot & granular aliases
  const parsed = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v5',
      presetName: 'Granular Rig Test',
      shots: [
        {
          narration: 'नमस्ते',
          background: 'blank_canvas',
          characters: [
            {
              characterId: 'pandit_granular',
              style: 'custom',
              customShapes: [
                { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -24, y: -12, w: 12, h: 24, fill: '#f97316' },
                { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 24, y: -12, w: 12, h: 24, fill: '#f97316' },
                { kind: 'rounded_rect', partRole: 'forearm_left', x: -24, y: 12, w: 10, h: 22, fill: '#f5c7a5' },
                { kind: 'rounded_rect', partRole: 'lower_right_arm', x: 24, y: 12, w: 10, h: 22, fill: '#f5c7a5' },
                { kind: 'rounded_rect', partRole: 'left_thigh', x: -12, y: 34, w: 12, h: 26, fill: '#7c2d12' },
                { kind: 'rounded_rect', partRole: 'right_upper_leg', x: 12, y: 34, w: 12, h: 26, fill: '#7c2d12' },
                { kind: 'rounded_rect', partRole: 'left_calf', x: -12, y: 60, w: 10, h: 26, fill: '#f5c7a5' },
                { kind: 'rounded_rect', partRole: 'right_shin', x: 12, y: 60, w: 10, h: 26, fill: '#f5c7a5' },
                { kind: 'rect', partRole: 'left_foot', x: -12, y: 86, w: 16, h: 8, fill: '#92400e' },
                { kind: 'rect', partRole: 'foot_right', x: 12, y: 86, w: 16, h: 8, fill: '#92400e' },
              ],
            },
          ],
        },
      ],
    }),
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const roles = (parsed.preset.shots?.[0]?.characters?.[0]?.customShapes ?? []).map((s) => s.partRole);
    assert.deepEqual(roles, [
      'left_upper_arm',
      'right_upper_arm',
      'left_forearm',
      'right_forearm',
      'left_thigh',
      'right_thigh',
      'left_shin',
      'right_shin',
      'left_foot',
      'right_foot',
    ]);
  }
});

test('Fix 6b: normalizeEntityCustomShapes converts anchor:top_left rects to center-origin while preserving centered rigs and clipMask bars', () => {
  const topLeftRig = [
    { kind: 'circle' as const, partRole: 'head' as const, cx: 0, cy: -42, r: 16, fill: '#f5c7a5' },
    { kind: 'rect' as const, partRole: 'torso' as const, anchor: 'top_left' as const, x: -18, y: -20, w: 36, h: 48, fill: '#f97316' },
    { kind: 'rounded_rect' as const, partRole: 'left_foot' as const, anchor: 'top_left' as const, x: -20, y: 78, w: 16, h: 8, r: 3, fill: '#92400e' },
  ];
  const normalized = normalizeEntityCustomShapes(topLeftRig, 54, 88);
  assert.equal(normalized[1].anchor, 'center');
  assert.equal(normalized[1].x, 0, 'top_left torso x=-18, w=36 should normalize to center x=0');
  assert.equal(normalized[1].y, 4, 'top_left torso y=-20, h=48 should normalize to center y=4');
  assert.equal(normalized[2].anchor, 'center');
  assert.equal(normalized[2].x, -12, 'top_left foot x=-20, w=16 should normalize to center x=-12');
  assert.equal(normalized[2].y, 82, 'top_left foot y=78, h=8 should normalize to center y=82');

  // Default centered rig passes through untouched (referential identity)
  const centeredRig = [
    { kind: 'circle' as const, partRole: 'head' as const, cx: 0, cy: -42, r: 16, fill: '#f5c7a5' },
    { kind: 'rect' as const, partRole: 'torso' as const, x: 0, y: 4, w: 36, h: 48, fill: '#f97316' },
  ];
  assert.equal(normalizeEntityCustomShapes(centeredRig, 54, 88), centeredRig);

  // clipMask:true + anchor:'top_left' progress bar must stay untouched
  const clipBarRig = [
    { kind: 'circle' as const, partRole: 'head' as const, cx: 0, cy: -42, r: 16, fill: '#f5c7a5' },
    { kind: 'rect' as const, x: 0, y: 10, w: 40, h: 12, anchor: 'top_left' as const, clipMask: true, fill: '#22c55e' },
  ];
  const normBar = normalizeEntityCustomShapes(clipBarRig, 54, 88);
  assert.equal(normBar, clipBarRig);
});

test('Fix 3: granular left_foot/right_foot and lower-body decor shoes ground cleanly while crown_base and lockFeetToGround:false stay untouched', () => {
  // 3a. Granular 16-part rig with left_foot/right_foot and lockFeetToGround:true renders feet grounded at same Y
  const footMock = createRigSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: footMock.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: '',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'granular_feet_test',
          style: 'custom',
          x: 0.5,
          y: 0.80,
          scale: 1,
          lockFeetToGround: true,
          partKeyframes: [
            { t: 0, partRole: 'left_arm', rotateDeg: -12 },
            { t: 1, partRole: 'left_arm', rotateDeg: 12 },
          ],
          customShapes: [
            { kind: 'circle', partRole: 'head', cx: 0, cy: -48, r: 16, fill: '#f5c7a5' },
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -6, w: 36, h: 46, fill: '#f97316' },
            { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -24, y: -12, w: 10, h: 20, fill: '#1d4ed8' },
            { kind: 'rounded_rect', partRole: 'left_forearm', x: -24, y: 8, w: 9, h: 18, fill: '#f5c7a5' },
            { kind: 'rounded_rect', partRole: 'left_thigh', x: -10, y: 26, w: 12, h: 26, fill: '#7c2d12' },
            { kind: 'rounded_rect', partRole: 'left_shin', x: -10, y: 50, w: 10, h: 24, fill: '#f5c7a5' },
            { kind: 'rect', partRole: 'left_foot', x: -11, y: 74, w: 16, h: 8, fill: '#92400e' },
            { kind: 'rounded_rect', partRole: 'right_thigh', x: 10, y: 26, w: 12, h: 26, fill: '#7c2d12' },
            { kind: 'rounded_rect', partRole: 'right_shin', x: 10, y: 50, w: 10, h: 24, fill: '#f5c7a5' },
            { kind: 'rect', partRole: 'right_foot', x: 11, y: 74, w: 16, h: 8, fill: '#92400e' },
          ],
        },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER as never,
    globalSec: 1,
    localSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#f59e0b',
    metallicAccent: '#e2e8f0',
  });
  const footDraws = footMock.draws.filter((d) => d.fillStyle.toLowerCase() === '#92400e');
  const armRendered = footMock.allFills.includes('#1d4ed8');
  assert.ok(footDraws.length >= 2, `Expected both left_foot and right_foot to render, got ${footDraws.length}`);
  assert.ok(armRendered, `Expected granular left_upper_arm to render under parent left_arm keyframe; fills=${footMock.allFills.join(',')}`);
  const footBottomDiff = Math.abs(footDraws[0].worldMaxY - footDraws[1].worldMaxY);
  assert.ok(footBottomDiff < 6, `Expected left_foot and right_foot aligned flush, delta=${footBottomDiff}`);
  assert.equal(footMock.stackDepth(), 0);

  // 3b. Underscore decor shoes (`left_shoe`) ground cleanly while `crown_base` above head stays above torso
  const decorMock = createRigSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: decorMock.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: '',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'decor_shoe_test',
          style: 'custom',
          x: 0.5,
          y: 0.80,
          scale: 1,
          customShapes: [
            { kind: 'circle', partRole: 'head', cx: 0, cy: -48, r: 16, fill: '#f5c7a5' },
            { kind: 'rect', partRole: 'decor', id: 'crown_base', x: 0, y: -66, w: 24, h: 8, fill: '#eab308' },
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -6, w: 36, h: 48, fill: '#f97316' },
            { kind: 'rect', partRole: 'left_leg', x: -10, y: 40, w: 11, h: 36, fill: '#7c2d12' },
            { kind: 'rect', partRole: 'decor', id: 'left_shoe', x: -11, y: 78, w: 18, h: 10, fill: '#14b8a6' },
          ],
        },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER as never,
    globalSec: 1,
    localSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#f59e0b',
    metallicAccent: '#e2e8f0',
  });
  const crownDraw = decorMock.draws.find((d) => d.fillStyle.toLowerCase() === '#eab308');
  const shoeDraw = decorMock.draws.find((d) => d.fillStyle.toLowerCase() === '#14b8a6');
  assert.ok(crownDraw && shoeDraw, 'Expected both crown_base and left_shoe decor shapes to render');
  assert.ok(crownDraw.worldMaxY < shoeDraw.worldMinY - 100, 'crown_base must remain far above left_shoe');
  assert.equal(decorMock.stackDepth(), 0);

  // 3c. lockFeetToGround:false keeps authored airborne elevation intact
  const airMock = createRigSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: airMock.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: '',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          characterId: 'floating_granular',
          style: 'custom',
          x: 0.5,
          y: 0.35,
          scale: 1,
          lockFeetToGround: false,
          floating: true,
          customShapes: [
            { kind: 'circle', partRole: 'head', cx: 0, cy: -44, r: 16, fill: '#f5c7a5' },
            { kind: 'rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 48, fill: '#38bdf8' },
            { kind: 'rect', partRole: 'left_foot', x: -10, y: 58, w: 14, h: 8, fill: '#a855f7' },
          ],
        },
      ],
    } as never,
    driverState: NEUTRAL_DRIVER as never,
    globalSec: 1,
    localSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#e2e8f0',
  });
  const airFoot = airMock.draws.find((d) => d.fillStyle.toLowerCase() === '#a855f7');
  assert.ok(airFoot, 'Expected floating rig left_foot to render');
  assert.ok(airFoot.worldMaxY < 1000, `Expected lockFeetToGround:false rig to stay elevated in upper half, got y=${airFoot.worldMaxY}`);
  assert.equal(airMock.stackDepth(), 0);
});
