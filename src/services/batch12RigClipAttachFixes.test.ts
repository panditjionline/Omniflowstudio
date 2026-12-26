import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBlueprint2dScene,
  resolveCharacterRigSocketWorld,
  type Blueprint2dRenderParams,
} from './blueprint2dSceneEngine';
import { sanitizeAndNormalizeBlueprint } from './blueprintContractSanitizer';
import { sanitizeBlueprintCustomShapes } from './cinemaStyleStore';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { sanitizeAiCharacters } from './masterBlueprintAiEngine';
import type { BlueprintShotSpec } from './mp4DirectorService';
import type { DriverFrameOutput } from './animationDriverRegistry';

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0.3,
  blinkAmount: 0,
  headTiltRad: 0,
  gestureBoost: 0,
  energyPulse: 0.25,
  impactBoost: 0,
  customOverlayDraws: [],
};

function makeInspectCtx() {
  const fillRects: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    fill: unknown;
    rotDeg: number;
    drawOrder: number;
  }> = [];
  const fillTexts: Array<{ text: string; x: number; y: number; font: string }> = [];
  const pathFills: Array<{
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    fill: unknown;
    rotDeg: number;
    pts: Array<{ x: number; y: number }>;
    drawOrder: number;
  }> = [];
  const clipRects: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    hasRoundedCorners: boolean;
  }> = [];

  type State = { tx: number; ty: number; sx: number; sy: number; rot: number; fill: unknown; alpha: number; font: string };
  const stack: State[] = [];
  let state: State = { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, fill: '#000000', alpha: 1, font: '16px sans-serif' };
  let lastRect: { x: number; y: number; w: number; h: number } | null = null;
  let curPts: Array<{ x: number; y: number }> = [];
  let curArcRadii: number[] = [];
  let drawOrder = 0;

  const toWorld = (x: number, y: number) => {
    const c = Math.cos(state.rot);
    const s = Math.sin(state.rot);
    const sx = x * state.sx;
    const sy = y * state.sy;
    return { x: state.tx + sx * c - sy * s, y: state.ty + sx * s + sy * c };
  };

  const makeGrad = () => ({ addColorStop() {} });

  const ctx = {
    get fillStyle() {
      return state.fill;
    },
    set fillStyle(v: unknown) {
      state.fill = v;
    },
    get globalAlpha() {
      return state.alpha;
    },
    set globalAlpha(v: number) {
      state.alpha = v;
    },
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    globalCompositeOperation: 'source-over',
    strokeStyle: '#000000',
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
      stack.push({ ...state });
    },
    restore() {
      const prev = stack.pop();
      if (prev) state = prev;
    },
    translate(dx: number, dy: number) {
      const w = toWorld(dx, dy);
      state.tx = w.x;
      state.ty = w.y;
    },
    scale(sx: number, sy: number) {
      state.sx *= sx;
      state.sy *= sy;
    },
    rotate(rad: number) {
      state.rot += rad;
    },
    transform() {},
    setTransform() {},
    resetTransform() {
      state.tx = 0;
      state.ty = 0;
      state.sx = 1;
      state.sy = 1;
      state.rot = 0;
    },
    beginPath() {
      lastRect = null;
      curPts = [];
      curArcRadii = [];
    },
    closePath() {},
    moveTo(x = 0, y = 0) {
      if (Number.isFinite(x) && Number.isFinite(y)) curPts.push(toWorld(x, y));
    },
    lineTo(x = 0, y = 0) {
      if (Number.isFinite(x) && Number.isFinite(y)) curPts.push(toWorld(x, y));
    },
    quadraticCurveTo(cx = 0, cy = 0, x = 0, y = 0) {
      if (Number.isFinite(cx) && Number.isFinite(cy)) curPts.push(toWorld(cx, cy));
      if (Number.isFinite(x) && Number.isFinite(y)) curPts.push(toWorld(x, y));
    },
    bezierCurveTo(_c1x = 0, _c1y = 0, _c2x = 0, _c2y = 0, x = 0, y = 0) {
      if (Number.isFinite(x) && Number.isFinite(y)) curPts.push(toWorld(x, y));
    },
    arcTo(x1 = 0, y1 = 0, x2 = 0, y2 = 0, r = 0) {
      if (Number.isFinite(r) && r > 0) curArcRadii.push(r);
      if (Number.isFinite(x1) && Number.isFinite(y1)) curPts.push(toWorld(x1, y1));
      if (Number.isFinite(x2) && Number.isFinite(y2)) curPts.push(toWorld(x2, y2));
    },
    rect(x: number, y: number, w: number, h: number) {
      lastRect = { x, y, w, h };
      curPts.push(toWorld(x, y), toWorld(x + w, y + h));
    },
    roundRect(x: number, y: number, w: number, h: number, r = 0) {
      lastRect = { x, y, w, h };
      if (typeof r === 'number' && r > 0) curArcRadii.push(r);
      curPts.push(toWorld(x, y), toWorld(x + w, y + h));
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      const p = toWorld(x, y);
      curPts.push(
        { x: p.x - Math.abs(rx * state.sx), y: p.y - Math.abs(ry * state.sy) },
        { x: p.x + Math.abs(rx * state.sx), y: p.y + Math.abs(ry * state.sy) },
      );
    },
    arc(x: number, y: number, r: number) {
      const p = toWorld(x, y);
      curPts.push(
        { x: p.x - Math.abs(r * state.sx), y: p.y - Math.abs(r * state.sy) },
        { x: p.x + Math.abs(r * state.sx), y: p.y + Math.abs(r * state.sy) },
      );
    },
    clip() {
      if (lastRect) {
        const tl = toWorld(lastRect.x, lastRect.y);
        clipRects.push({
          x: tl.x,
          y: tl.y,
          w: lastRect.w * state.sx,
          h: lastRect.h * state.sy,
          hasRoundedCorners: curArcRadii.length > 0,
        });
      } else if (curPts.length >= 2) {
        const minX = Math.min(...curPts.map((p) => p.x));
        const maxX = Math.max(...curPts.map((p) => p.x));
        const minY = Math.min(...curPts.map((p) => p.y));
        const maxY = Math.max(...curPts.map((p) => p.y));
        clipRects.push({
          x: minX,
          y: minY,
          w: maxX - minX,
          h: maxY - minY,
          hasRoundedCorners: curArcRadii.length > 0,
        });
      }
    },
    fill() {
      const ord = ++drawOrder;
      if (lastRect) {
        fillRects.push({
          x: lastRect.x,
          y: lastRect.y,
          w: lastRect.w,
          h: lastRect.h,
          fill: state.fill,
          rotDeg: (state.rot * 180) / Math.PI,
          drawOrder: ord,
        });
      }
      if (curPts.length > 0) {
        pathFills.push({
          minX: Math.min(...curPts.map((p) => p.x)),
          maxX: Math.max(...curPts.map((p) => p.x)),
          minY: Math.min(...curPts.map((p) => p.y)),
          maxY: Math.max(...curPts.map((p) => p.y)),
          fill: state.fill,
          rotDeg: (state.rot * 180) / Math.PI,
          pts: [...curPts],
          drawOrder: ord,
        });
      }
    },
    stroke() {},
    fillRect(x: number, y: number, w: number, h: number) {
      const ord = ++drawOrder;
      fillRects.push({
        x,
        y,
        w,
        h,
        fill: state.fill,
        rotDeg: (state.rot * 180) / Math.PI,
        drawOrder: ord,
      });
    },
    strokeRect() {},
    clearRect() {},
    setLineDash() {},
    measureText(t: string) {
      const m = state.font.match(/(\d+(?:\.\d+)?)px/);
      const fs = m ? Number.parseFloat(m[1]) : 16;
      const w = String(t).length * fs * 0.62;
      return {
        width: w,
        actualBoundingBoxLeft: w * 0.5,
        actualBoundingBoxRight: w * 0.5,
        actualBoundingBoxAscent: fs * 0.78,
        actualBoundingBoxDescent: fs * 0.24,
      };
    },
    fillText(text: string, x: number, y: number) {
      const p = toWorld(x, y);
      fillTexts.push({ text: String(text), x: p.x, y: p.y, font: state.font });
    },
    strokeText() {},
    createLinearGradient() {
      return makeGrad();
    },
    createRadialGradient() {
      return makeGrad();
    },
    drawImage() {},
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fillRects, fillTexts, pathFills, clipRects };
}

function makeSceneParams(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  shot: BlueprintShotSpec,
  overrides?: Partial<Blueprint2dRenderParams>,
): Blueprint2dRenderParams {
  return {
    ctx,
    width,
    height,
    shot,
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.5,
    localSec: 1.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FBBF24',
    brandName: 'Test Studio',
    ...overrides,
  };
}

test('1. Bug 1: multi-shape & SVG path custom right_arm pivots around shoulder joint cleanly under partKeyframes while speaking', () => {
  const customArmShapes = [
    { kind: 'circle' as const, partRole: 'head' as const, x: 0, y: -62, r: 16, fill: '#F1C27D' },
    { kind: 'rounded_rect' as const, partRole: 'torso' as const, x: 0, y: -12, w: 36, h: 46, fill: '#1D4ED8' },
    { kind: 'rect' as const, partRole: 'left_leg' as const, x: -9, y: 42, w: 12, h: 52, fill: '#0F172A' },
    { kind: 'rect' as const, partRole: 'right_leg' as const, x: 9, y: 42, w: 12, h: 52, fill: '#0F172A' },
    // Multi-shape right_arm where forearm/hand bends inward across torso (x: -4..18) — old minX pivot broke to wrist!
    { kind: 'rounded_rect' as const, partRole: 'right_arm' as const, x: 22, y: -22, w: 10, h: 24, fill: '#22C55E' },
    { kind: 'rounded_rect' as const, partRole: 'right_arm' as const, x: 6, y: -6, w: 28, h: 9, fill: '#22C55E' },
  ];

  const charBase = {
    id: 'hero',
    name: 'Hero',
    style: 'custom' as const,
    action: 'speaking' as const,
    x: 0.5,
    y: 0.78,
    showNamePill: false,
    customShapes: customArmShapes,
    partKeyframes: [
      { t: 0, partRole: 'right_arm' as const, rotationDeg: 0, dx: 0, dy: 0 },
      { t: 1, partRole: 'right_arm' as const, rotationDeg: 80, dx: 0, dy: 0 },
    ],
  };

  const s0 = resolveCharacterRigSocketWorld({
    cx: 640,
    footY: 560,
    scale: 1,
    spec: charBase,
    socket: 'rightHandSocket',
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.0,
    localSec: 0,
    sceneProgress: 0,
    charIndex: 0,
    isActiveSpeaker: true,
  });
  const s1 = resolveCharacterRigSocketWorld({
    cx: 640,
    footY: 560,
    scale: 1,
    spec: charBase,
    socket: 'rightHandSocket',
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.0,
    localSec: 3.0,
    sceneProgress: 1,
    charIndex: 0,
    isActiveSpeaker: true,
  });

  // Hand socket must arc upward on +80deg rotation of inward forearm AND shoulder anchor must not snap away
  assert.ok(s1.y < s0.y - 25, `Expected rotated hand Y (${s1.y.toFixed(1)}) to raise above rest Y (${s0.y.toFixed(1)})`);

  // SVG path right_arm with explicit pivotX/pivotY must also stay rigidly pinned and follow exact authored pivot
  const { ctx, pathFills } = makeInspectCtx();
  drawBlueprint2dScene(
    makeSceneParams(
      ctx,
      1280,
      720,
      {
        narration: 'Arm pivot check.',
        durationSec: 3,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        cameraMove: 'static',
        characters: [
          {
            id: 'hero_path',
            name: 'Hero Path',
            style: 'custom',
            action: 'speaking',
            x: 0.5,
            y: 0.8,
            showNamePill: false,
            customShapes: [
              { kind: 'circle', partRole: 'head', x: 0, y: -62, r: 16, fill: '#F1C27D' },
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -12, w: 36, h: 46, fill: '#1D4ED8' },
              { kind: 'rect', partRole: 'left_leg', x: -9, y: 42, w: 12, h: 52, fill: '#0F172A' },
              { kind: 'rect', partRole: 'right_leg', x: 9, y: 42, w: 12, h: 52, fill: '#0F172A' },
              {
                kind: 'path',
                partRole: 'right_arm',
                d: 'M 20 -32 L 28 -32 L 28 18 L 20 18 Z',
                pivotX: 22,
                pivotY: -30,
                fill: '#10B981',
              },
            ],
            partKeyframes: [{ t: 0.5, partRole: 'right_arm', rotationDeg: -65 }],
          },
        ],
      },
      { sceneProgress: 0.5 },
    ),
  );
  const allGreenArmFills = pathFills.filter((p) => p.fill === '#10B981');
  const rotatedArmFills = allGreenArmFills.filter((p) => p.pts.length >= 4);
  assert.equal(rotatedArmFills.length, 1, '1-piece custom right_arm under partKeyframes must render intact without slicing into 2 detached pieces');
  assert.ok(
    Math.abs(Math.abs(rotatedArmFills[0].rotDeg) - 65) <= 6,
    `Expected clean ~-65deg arm rotation around shoulder pivot, got ${rotatedArmFills[0].rotDeg.toFixed(1)}deg`,
  );
});

test('2. Bug 2: backgroundShapes layer:"mid" interleaves between characters, clipRect clips character cleanly, and legacy zIndex stays behind', () => {
  const { ctx, pathFills, fillRects, clipRects } = makeInspectCtx();
  const shot: BlueprintShotSpec = {
    narration: 'Window Z-order check.',
    durationSec: 4,
    background: 'blank_canvas',
    hideHud: true,
    hideCaption: true,
    cameraMove: 'static',
    backgroundShapes: [
      { id: 'legacy_wall', kind: 'rect', x: 50, y: 50, w: 100, h: 100, zIndex: 10, fill: '#112233' },
      { id: 'window_frame_mid', kind: 'rect', layer: 'mid', x: 35, y: 35, w: 30, h: 30, zIndex: 20, fill: '#445566' },
      { id: 'fg_arch_frame', kind: 'rect', layer: 'foreground', x: 50, y: 50, w: 96, h: 72, zIndex: 60, fill: '#778899' },
    ],
    characters: [
      {
        id: 'aarav_bahar',
        name: 'Aarav',
        style: 'custom',
        x: 0.35,
        y: 0.72,
        zIndex: 5,
        showNamePill: false,
        clipRect: { x: 0.2, y: 0.2, w: 0.3, h: 0.3, rx: 0.02 },
        customShapes: [
          { kind: 'circle', partRole: 'head', x: 0, y: -60, r: 16, fill: '#11EE22' },
          { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 34, h: 48, fill: '#11EE22' },
          { kind: 'rect', partRole: 'left_leg', x: -8, y: 42, w: 10, h: 52, fill: '#11EE22' },
          { kind: 'rect', partRole: 'right_leg', x: 8, y: 42, w: 10, h: 52, fill: '#11EE22' },
        ],
      },
      {
        id: 'meera_inside',
        name: 'Meera',
        style: 'custom',
        x: 0.7,
        y: 0.8,
        zIndex: 35,
        showNamePill: false,
        customShapes: [
          { kind: 'circle', partRole: 'head', x: 0, y: -60, r: 16, fill: '#EE2244' },
          { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 34, h: 48, fill: '#EE2244' },
          { kind: 'rect', partRole: 'left_leg', x: -8, y: 42, w: 10, h: 52, fill: '#EE2244' },
          { kind: 'rect', partRole: 'right_leg', x: 8, y: 42, w: 10, h: 52, fill: '#EE2244' },
        ],
      },
    ],
  };

  drawBlueprint2dScene(makeSceneParams(ctx, 1280, 720, shot));

  const firstOrderOf = (hex: string) => {
    const orders = [
      ...fillRects.filter((r) => r.fill === hex).map((r) => r.drawOrder),
      ...pathFills.filter((p) => p.fill === hex).map((p) => p.drawOrder),
    ];
    return orders.length > 0 ? Math.min(...orders) : -1;
  };

  const legacyOrder = firstOrderOf('#112233');
  const aaravOrder = firstOrderOf('#11EE22');
  const windowMidOrder = firstOrderOf('#445566');
  const meeraOrder = firstOrderOf('#EE2244');
  const fgFrameOrder = firstOrderOf('#778899');

  assert.ok(legacyOrder > 0, 'Legacy backgroundShape must render');
  assert.ok(aaravOrder > legacyOrder, `Legacy zIndex:10 shape (${legacyOrder}) must stay behind zIndex:5 character (${aaravOrder})`);
  assert.ok(windowMidOrder > aaravOrder, `layer:"mid" window frame (${windowMidOrder}) must draw AFTER outside character zIndex:5 (${aaravOrder})`);
  assert.ok(meeraOrder > windowMidOrder, `Inside character zIndex:35 (${meeraOrder}) must draw AFTER layer:"mid" zIndex:20 window frame (${windowMidOrder})`);
  assert.ok(fgFrameOrder > meeraOrder, `Large architectural layer:"foreground" zIndex:60 frame (${fgFrameOrder}) must draw AFTER interior character (${meeraOrder})`);

  const charClipMatch = clipRects.find(
    (c) => Math.abs(c.x - 256) <= 2 && Math.abs(c.y - 144) <= 2 && Math.abs(c.w - 384) <= 2 && Math.abs(c.h - 216) <= 2,
  );
  assert.ok(charClipMatch, 'Expected character clipRect (0.2, 0.2, 0.3, 0.3 on 1280x720 -> 256, 144, 384, 216) to clip ctx');
  assert.equal(charClipMatch?.hasRoundedCorners, true, 'Expected rounded clipRect rx to apply rounded clip path');
});

test('3. Bug 3: everyday handheld props (e.g. room_key) attach to hand socket and rotate with animated right_arm under both string & object attachTo', () => {
  const renderKeyFrame = (attachTo: unknown, progress: number) => {
    const { ctx, pathFills } = makeInspectCtx();
    drawBlueprint2dScene(
      makeSceneParams(
        ctx,
        1280,
        720,
        {
          narration: 'Key attachment check.',
          durationSec: 4,
          background: 'blank_canvas',
          hideHud: true,
          hideCaption: true,
          cameraMove: 'static',
          characters: [
            {
              id: 'hero',
              name: 'Hero',
              style: 'custom',
              action: 'idle',
              x: 0.5,
              y: 0.8,
              showNamePill: false,
              customShapes: [
                { kind: 'circle', partRole: 'head', x: 0, y: -62, r: 16, fill: '#F1C27D' },
                { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -12, w: 36, h: 46, fill: '#1D4ED8' },
                { kind: 'rect', partRole: 'left_leg', x: -9, y: 42, w: 12, h: 52, fill: '#0F172A' },
                { kind: 'rect', partRole: 'right_leg', x: 9, y: 42, w: 12, h: 52, fill: '#0F172A' },
                { kind: 'rounded_rect', partRole: 'right_arm', x: 22, y: -8, w: 10, h: 44, pivotX: 20, pivotY: -28, fill: '#3B82F6' },
              ],
              partKeyframes: [
                { t: 0, partRole: 'right_arm', rotationDeg: 0 },
                { t: 1, partRole: 'right_arm', rotationDeg: -85 },
              ],
            },
          ],
          props: [
            {
              id: 'room_key',
              propId: 'room_key',
              type: 'custom',
              position: 'right',
              attachTo: attachTo as never,
              scale: 0.8,
              customShapes: [
                { kind: 'rect', x: 0, y: -12, w: 6, h: 24, fill: '#F59E0B' },
                { kind: 'circle', x: 0, y: 2, r: 6, fill: '#F59E0B' },
              ],
            },
          ],
        },
        { sceneProgress: progress },
      ),
    );
    const keyItems = pathFills
      .filter((p) => p.fill === '#F59E0B')
      .map((p) => ({ cy: (p.minY + p.maxY) * 0.5, cx: (p.minX + p.maxX) * 0.5, rotDeg: p.rotDeg }));
    assert.ok(keyItems.length > 0, 'Expected room_key customShapes to render');
    const avgCy = keyItems.reduce((sum, k) => sum + k.cy, 0) / keyItems.length;
    const avgCx = keyItems.reduce((sum, k) => sum + k.cx, 0) / keyItems.length;
    const maxAbsRot = Math.max(...keyItems.map((k) => Math.abs(k.rotDeg)));
    return { avgCx, avgCy, maxAbsRot };
  };

  // String shorthand `attachTo: "hero"`
  const str0 = renderKeyFrame('hero', 0);
  const str1 = renderKeyFrame('hero', 1);
  assert.ok(str1.avgCy < str0.avgCy - 30, `String attachTo: room_key should lift with rotated right_arm (${str1.avgCy.toFixed(1)} vs ${str0.avgCy.toFixed(1)})`);
  assert.ok(str1.maxAbsRot >= 55, `String attachTo: room_key should rotate with arm keyframe (got ${str1.maxAbsRot.toFixed(1)}deg)`);

  // Object socket form `{ characterId: 'hero', socket: 'rightHandSocket', rotateWithLimb: true }`
  const obj0 = renderKeyFrame({ characterId: 'hero', socket: 'rightHandSocket', rotateWithLimb: true }, 0);
  const obj1 = renderKeyFrame({ characterId: 'hero', socket: 'rightHandSocket', rotateWithLimb: true }, 1);
  assert.ok(obj1.avgCy < obj0.avgCy - 30, `Object attachTo: room_key should lift with rightHandSocket (${obj1.avgCy.toFixed(1)} vs ${obj0.avgCy.toFixed(1)})`);
  assert.ok(obj1.maxAbsRot >= 55, `Object attachTo: room_key should rotate with limb (got ${obj1.maxAbsRot.toFixed(1)}deg)`);
});

test('4. Bug 4: showNamePill:false, namePillPosition:"hidden", clipRect, and layer:"mid" survive sanitization and suppress name pills', () => {
  const rawPayload = {
    version: 'omniflow-master-blueprint-v5',
    title: 'Suspense Test',
    shots: [
      {
        id: 'shot_1',
        durationSec: 4,
        background: 'blank_canvas',
        backgroundShapes: [
          { id: 'win_frame', kind: 'rect', layer: 'mid', x: 50, y: 40, w: 30, h: 30, zIndex: 20, fill: '#334155' },
        ],
        characters: [
          {
            id: 'aarav',
            name: 'Aarav',
            role: 'protagonist',
            position: 'left',
            showNamePill: false,
            clipRect: { x: 0.2, y: 0.2, w: 0.3, h: 0.3, rx: 0.02 },
          },
          {
            id: 'meera',
            name: 'Meera',
            role: 'narrator',
            position: 'right',
            namePillPosition: 'hidden',
          },
          {
            id: 'kabir',
            name: 'Kabir',
            role: 'sidekick',
            position: 'center',
            showNamePill: true,
          },
        ],
      },
    ],
  };

  // Contract sanitizer preservation
  const sanitizedContract = sanitizeAndNormalizeBlueprint(
    {
      id: 'doc_suspense_test',
      title: 'Suspense Test',
      style: 'custom',
      aspectRatio: '16:9',
      totalDurationSec: 4,
      scenes: [
        {
          id: 'shot_1',
          index: 0,
          title: 'Shot 1',
          narration: 'Silence in the room.',
          visualPrompt: 'Suspense',
          durationSec: 4,
          startSec: 0,
          endSec: 4,
          customAnim: {
            blueprintShot: rawPayload.shots[0] as unknown as BlueprintShotSpec,
          },
        },
      ],
    } as never,
    { forceRun: true },
  );
  assert.ok(sanitizedContract?.normalized, 'Contract sanitizer should return normalized doc');
  const sChars = sanitizedContract.normalized.scenes[0]?.customAnim?.blueprintShot?.characters || [];
  assert.equal(sChars[0]?.showNamePill, false);
  assert.deepEqual(sChars[0]?.clipRect, { x: 0.2, y: 0.2, w: 0.3, h: 0.3, rx: 0.02 });
  assert.equal(sChars[1]?.namePillPosition, 'hidden');

  const cleanedBg = sanitizeBlueprintCustomShapes(rawPayload.shots[0].backgroundShapes, 'background');
  assert.equal(cleanedBg?.[0]?.layer, 'mid', 'sanitizeBlueprintCustomShapes must preserve layer:"mid"');

  // AI character sanitizer & schema validator preservation
  const aiChars = sanitizeAiCharacters(rawPayload.shots[0].characters);
  assert.equal(aiChars?.[0]?.showNamePill, false);
  assert.equal(aiChars?.[1]?.namePillPosition, 'hidden');
  assert.deepEqual(aiChars?.[0]?.clipRect, { x: 0.2, y: 0.2, w: 0.3, h: 0.3, rx: 0.02 });

  const validated = validateAndAutoFixBlueprint(rawPayload);
  const vShot = ((validated.fixedObject as { shots?: BlueprintShotSpec[] } | null)?.shots)?.[0];
  assert.equal(vShot?.characters?.[0]?.showNamePill, false);
  assert.equal(vShot?.characters?.[1]?.namePillPosition, 'hidden');
  assert.deepEqual(vShot?.characters?.[0]?.clipRect, { x: 0.2, y: 0.2, w: 0.3, h: 0.3, rx: 0.02 });
  assert.equal(vShot?.backgroundShapes?.[0]?.layer, 'mid');

  // Renderer enforcement: Aarav & Meera name pills suppressed, Kabir rendered
  const { ctx, fillTexts } = makeInspectCtx();
  drawBlueprint2dScene(
    makeSceneParams(ctx, 1280, 720, {
      narration: 'Name pill suppression check.',
      durationSec: 3,
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      cameraMove: 'static',
      characters: [
        { id: 'aarav', name: 'Aarav', position: 'left', showNamePill: false },
        { id: 'meera', name: 'Meera', position: 'right', namePillPosition: 'hidden' },
        { id: 'kabir', name: 'Kabir', position: 'center', showNamePill: true },
      ],
    }),
  );
  const renderedTexts = fillTexts.map((t) => t.text);
  assert.equal(renderedTexts.includes('Aarav'), false, 'showNamePill:false must suppress Aarav name pill');
  assert.equal(renderedTexts.includes('Meera'), false, 'namePillPosition:"hidden" must suppress Meera name pill');
  assert.equal(renderedTexts.includes('Kabir'), true, 'showNamePill:true must render Kabir name pill');
});
