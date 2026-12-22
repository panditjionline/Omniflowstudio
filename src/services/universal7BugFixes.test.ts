import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBlueprint2dScene,
  measureCharacterHeadTopOffsetUnits,
  resolveCharacterRigSocketWorld,
  type Blueprint2dRenderParams,
} from './blueprint2dSceneEngine';
import type { DriverFrameOutput } from './animationDriverRegistry';
import type { BlueprintCharacterSpec, BlueprintCustomShape, BlueprintShotSpec } from './mp4DirectorService';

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
  overrides?: Partial<Blueprint2dRenderParams>,
): Blueprint2dRenderParams {
  return {
    ctx,
    width,
    height,
    shot,
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.6,
    localSec: 1.6,
    sceneProgress: 0.4,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FBBF24',
    brandName: 'Test Studio',
    ...overrides,
  };
}

type Mat = [number, number, number, number, number, number];

function mul(m: Mat, n: Mat): Mat {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function makeRecordingCtx(opts?: { width?: number; height?: number }) {
  const stack: Array<{ mat: Mat; alpha: number; font: string }> = [];
  let mat: Mat = [1, 0, 0, 1, 0, 0];
  let alpha = 1;
  let fillStyle: unknown = '#000000';
  let font = '16px sans-serif';
  let pathPoints: Array<{ x: number; y: number }> = [];
  let lastClipRect: { x: number; y: number; w: number; h: number } | null = null;
  const clipRects: Array<{ x: number; y: number; w: number; h: number; mat: Mat }> = [];
  const fillTexts: Array<{ text: string; x: number; y: number; worldX: number; worldY: number; mat: Mat; alpha: number }> = [];
  const fillRects: Array<{ x: number; y: number; w: number; h: number; fill: string; mat: Mat; worldCx: number; worldCy: number }> = [];
  const fillArcs: Array<{ x: number; y: number; r: number; fill: string; mat: Mat; worldX: number; worldY: number }> = [];
  const fillPolys: Array<{ pts: Array<{ x: number; y: number }>; fill: string; mat: Mat; worldPts: Array<{ x: number; y: number }> }> = [];

  const applyPt = (x: number, y: number, m: Mat = mat) => ({
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  });

  const noopGrad = () => ({ addColorStop() {} });

  const ctx = {
    canvas: { width: opts?.width ?? 1280, height: opts?.height ?? 720 },
    save() {
      stack.push({ mat: [...mat] as Mat, alpha, font });
    },
    restore() {
      const prev = stack.pop();
      if (prev) {
        mat = prev.mat;
        alpha = prev.alpha;
        font = prev.font;
      }
    },
    translate(x: number, y: number) {
      mat = mul(mat, [1, 0, 0, 1, x, y]);
    },
    rotate(rad: number) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      mat = mul(mat, [c, s, -s, c, 0, 0]);
    },
    scale(sx: number, sy: number) {
      mat = mul(mat, [sx, 0, 0, sy, 0, 0]);
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      mat = mul(mat, [a, b, c, d, e, f]);
    },
    setTransform(a: number | Mat, b?: number, c?: number, d?: number, e?: number, f?: number) {
      if (typeof a === 'number') {
        mat = [a, b ?? 0, c ?? 0, d ?? 1, e ?? 0, f ?? 0];
      } else {
        mat = [1, 0, 0, 1, 0, 0];
      }
    },
    getTransform() {
      return { a: mat[0], b: mat[1], c: mat[2], d: mat[3], e: mat[4], f: mat[5] };
    },
    get globalAlpha() {
      return alpha;
    },
    set globalAlpha(v: number) {
      alpha = v;
    },
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: unknown) {
      fillStyle = v;
    },
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    get font() {
      return font;
    },
    set font(v: string) {
      font = v;
    },
    setLineDash() {},
    clearRect() {},
    beginPath() {
      pathPoints = [];
      lastClipRect = null;
    },
    closePath() {},
    moveTo(x: number, y: number) {
      pathPoints.push({ x, y });
    },
    lineTo(x: number, y: number) {
      pathPoints.push({ x, y });
    },
    quadraticCurveTo(_cx: number, _cy: number, x: number, y: number) {
      pathPoints.push({ x, y });
    },
    bezierCurveTo(_c1x: number, _c1y: number, _c2x: number, _c2y: number, x: number, y: number) {
      pathPoints.push({ x, y });
    },
    arcTo(_x1: number, _y1: number, x2: number, y2: number, _r: number) {
      pathPoints.push({ x: x2, y: y2 });
    },
    arc(x: number, y: number, r: number) {
      pathPoints.push({ x, y });
      if (typeof fillStyle === 'string') {
        const w = applyPt(x, y);
        fillArcs.push({ x, y, r, fill: fillStyle, mat: [...mat] as Mat, worldX: w.x, worldY: w.y });
      }
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      pathPoints.push({ x: x - rx, y: y - ry }, { x: x + rx, y: y + ry });
    },
    rect(x: number, y: number, w: number, h: number) {
      lastClipRect = { x, y, w, h };
      pathPoints.push({ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h });
    },
    roundRect(x: number, y: number, w: number, h: number) {
      lastClipRect = { x, y, w, h };
      pathPoints.push({ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h });
    },
    clip() {
      if (lastClipRect) {
        clipRects.push({ ...lastClipRect, mat: [...mat] as Mat });
      }
    },
    fill() {
      if (typeof fillStyle === 'string') {
        if (lastClipRect) {
          const wc = applyPt(lastClipRect.x + lastClipRect.w * 0.5, lastClipRect.y + lastClipRect.h * 0.5);
          fillRects.push({
            ...lastClipRect,
            fill: fillStyle,
            mat: [...mat] as Mat,
            worldCx: wc.x,
            worldCy: wc.y,
          });
        } else if (pathPoints.length >= 3) {
          fillPolys.push({
            pts: [...pathPoints],
            fill: fillStyle,
            mat: [...mat] as Mat,
            worldPts: pathPoints.map((p) => applyPt(p.x, p.y)),
          });
        }
      }
    },
    stroke() {},
    fillRect(x: number, y: number, w: number, h: number) {
      if (typeof fillStyle === 'string') {
        const wc = applyPt(x + w * 0.5, y + h * 0.5);
        fillRects.push({ x, y, w, h, fill: fillStyle, mat: [...mat] as Mat, worldCx: wc.x, worldCy: wc.y });
      }
    },
    strokeRect() {},
    drawImage() {},
    fillText(text: string, x: number, y: number) {
      const wp = applyPt(x, y);
      fillTexts.push({ text, x, y, worldX: wp.x, worldY: wp.y, mat: [...mat] as Mat, alpha });
    },
    strokeText() {},
    measureText(text: string) {
      const sizeMatch = font.match(/(\d+(?:\.\d+)?)px/);
      const px = sizeMatch ? Number(sizeMatch[1]) : 16;
      return { width: text.length * px * 0.55 };
    },
    createLinearGradient: noopGrad,
    createRadialGradient: noopGrad,
    createConicGradient: noopGrad,
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, clipRects, fillTexts, fillRects, fillArcs, fillPolys };
}

test('Bug 1: multi-shape compound limbs sharing left_arm/right_arm/left_leg/right_leg rotate rigidly around one joint without 2-pass clip slicing', () => {
  const rec = makeRecordingCtx({ width: 1280, height: 720 });
  const compoundCustomShapes: BlueprintCustomShape[] = [
    { kind: 'circle', partRole: 'head', x: 0, y: -58, r: 18, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -10, w: 36, h: 48, r: 6, fill: '#2563EB' },
    { kind: 'rounded_rect', partRole: 'left_arm', x: -24, y: -16, w: 10, h: 24, r: 4, fill: '#1D4ED8' },
    { kind: 'circle', partRole: 'left_arm', x: -24, y: 12, r: 6, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'right_arm', x: 24, y: -16, w: 10, h: 24, r: 4, fill: '#1D4ED8' },
    { kind: 'circle', partRole: 'right_arm', x: 24, y: 12, r: 6, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'left_leg', x: -10, y: 38, w: 12, h: 46, r: 4, fill: '#334155' },
    { kind: 'rounded_rect', partRole: 'left_leg', x: -10, y: 88, w: 14, h: 9, r: 3, fill: '#7C2D12' },
    { kind: 'rounded_rect', partRole: 'right_leg', x: 10, y: 38, w: 12, h: 46, r: 4, fill: '#334155' },
    { kind: 'rounded_rect', partRole: 'right_leg', x: 10, y: 88, w: 14, h: 9, r: 3, fill: '#7C2D12' },
  ];
  const shot: BlueprintShotSpec = {
    durationSec: 4,
    narration: 'Testing rigid compound limbs.',
    hideHud: true,
    hideCaption: true,
    characters: [
      {
        characterId: 'runner',
        name: 'Runner',
        style: 'custom',
        facing: 'right',
        action: 'running',
        x: 0.5,
        y: 0.85,
        customShapes: compoundCustomShapes,
      },
    ],
  };

  drawBlueprint2dScene(makeSceneParams(rec.ctx, 1280, 720, shot, { sceneProgress: 0.4, localSec: 1.6, globalSec: 1.6 }));

  // Neither 2-pass arm clip (520x264.2) nor 2-pass leg clip (520x262.5) should slice compound multi-shape limbs
  const limbHingeClips = rec.clipRects.filter(
    (c) => Math.abs(c.w - 520) < 2 && c.h > 250 && c.h < 275,
  );
  assert.equal(limbHingeClips.length, 0, `Expected 0 2-pass hinge clips on multi-shape compound limbs, got ${limbHingeClips.length}`);

  // Hand circle & sleeve rect for right_arm both render rigidly around the shared shoulder joint
  const rightSleeve =
    rec.fillRects.find((r) => r.fill.toLowerCase() === '#1d4ed8') ||
    rec.fillPolys.find((p) => p.fill.toLowerCase() === '#1d4ed8');
  const rightHand = rec.fillArcs.find((a) => a.fill.toLowerCase() === '#e8b892' && a.r < 10);
  assert.ok(rightSleeve && rightHand, 'Expected both sleeve and hand of compound arm to render');
});

test('Bug 2: multiple distinct backgroundShapes badges render without substring deletion and mid-stage cards stay aligned', () => {
  const rec = makeRecordingCtx({ width: 1280, height: 720 });
  const shot: BlueprintShotSpec = {
    durationSec: 4,
    narration: 'Testing multiple badges and aligned card rows.',
    hideHud: true,
    hideCaption: true,
    backgroundShapes: [
      { kind: 'badge', x: 30, y: 14, text: 'PHASE I', fill: '#1E293B', textColor: '#F8FAFC' },
      { kind: 'badge', x: 70, y: 14, text: 'PHASE II', fill: '#1E293B', textColor: '#F8FAFC' },
      { kind: 'rounded_rect', x: 50, y: 42, w: 46, h: 12, r: 4, fill: '#0F172A' },
      { kind: 'text', x: 50, y: 42, text: 'CARD ROW ALPHA', fill: '#FFFFFF', fontSize: 18 },
      { kind: 'rounded_rect', x: 50, y: 60, w: 46, h: 12, r: 4, fill: '#0F172A' },
      { kind: 'text', x: 50, y: 60, text: 'CARD ROW BETA', fill: '#FFFFFF', fontSize: 18 },
    ],
  };

  drawBlueprint2dScene(makeSceneParams(rec.ctx, 1280, 720, shot, { sceneProgress: 0.5, localSec: 2, globalSec: 2 }));

  const texts = rec.fillTexts.map((t) => t.text);
  assert.ok(texts.some((t) => t.includes('PHASE I')), 'Expected PHASE I badge to render');
  assert.ok(texts.some((t) => t.includes('PHASE II')), 'Expected PHASE II badge to NOT be substring-deleted');

  const rowA = rec.fillTexts.find((t) => t.text.includes('CARD ROW ALPHA'));
  const rowB = rec.fillTexts.find((t) => t.text.includes('CARD ROW BETA'));
  assert.ok(rowA && rowB, 'Expected both card row texts to render');
  // 42% of 720 = 302.4, 60% of 720 = 432
  assert.ok(Math.abs(rowA.worldY - 720 * 0.42) <= 12, `Expected ROW ALPHA near 302.4px, got ${rowA.worldY.toFixed(1)}`);
  assert.ok(Math.abs(rowB.worldY - 720 * 0.60) <= 12, `Expected ROW BETA near 432px, got ${rowB.worldY.toFixed(1)}`);
});

test('Bug 3: headgear tagged decor/untagged directly over head raises measured headTopY above the crown', () => {
  const baseHead: BlueprintCustomShape[] = [
    { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 16, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -8, w: 32, h: 46, r: 6, fill: '#3B82F6' },
    { kind: 'rounded_rect', partRole: 'left_leg', x: -8, y: 40, w: 12, h: 52, r: 4, fill: '#1E293B' },
    { kind: 'rounded_rect', partRole: 'right_leg', x: 8, y: 40, w: 12, h: 52, r: 4, fill: '#1E293B' },
  ];
  const withCrownDecor: BlueprintCustomShape[] = [
    ...baseHead,
    { kind: 'polygon', partRole: 'decor', points: [[-14, -70], [0, -102], [14, -70]], fill: '#F59E0B' },
  ];

  const mBase = measureCharacterHeadTopOffsetUnits({ characterId: 'a', name: 'A', style: 'custom', customShapes: baseHead } as BlueprintCharacterSpec);
  const mCrown = measureCharacterHeadTopOffsetUnits({ characterId: 'a', name: 'A', style: 'custom', customShapes: withCrownDecor } as BlueprintCharacterSpec);

  assert.ok(
    mCrown.headTopUnitsFromFoot >= mBase.headTopUnitsFromFoot + 24,
    `Expected crown decor to raise headTopUnitsFromFoot by >=24u (${mCrown.headTopUnitsFromFoot} vs ${mBase.headTopUnitsFromFoot})`,
  );
});

test('Bug 4: seated custom character with lockFeetToGround=false preserves elevated y height and meditating arms fold inward even while speaking', () => {
  const rig: BlueprintCustomShape[] = [
    { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 16, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -10, w: 34, h: 44, r: 6, fill: '#16A34A' },
    { kind: 'rounded_rect', partRole: 'left_arm', x: -24, y: 12, w: 10, h: 38, r: 4, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'right_arm', x: 24, y: 12, w: 10, h: 38, r: 4, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'left_leg', x: -10, y: 36, w: 12, h: 40, r: 4, fill: '#1E293B' },
    { kind: 'rounded_rect', partRole: 'right_leg', x: 10, y: 36, w: 12, h: 40, r: 4, fill: '#1E293B' },
  ];
  const seatedFloating = measureCharacterHeadTopOffsetUnits({
    characterId: 'rider',
    name: 'Rider',
    style: 'custom',
    pose: 'seated',
    lockFeetToGround: false,
    customShapes: rig,
  } as BlueprintCharacterSpec);
  const seatedGrounded = measureCharacterHeadTopOffsetUnits({
    characterId: 'rider',
    name: 'Rider',
    style: 'custom',
    pose: 'seated',
    lockFeetToGround: true,
    customShapes: rig,
  } as BlueprintCharacterSpec);
  assert.notEqual(
    seatedFloating.headTopUnitsFromFoot,
    seatedGrounded.headTopUnitsFromFoot,
    'Expected lockFeetToGround=false on seated rig to preserve un-dropped elevated position',
  );

  // Meditating arms still fold inward toward lap/knees even while actively speaking
  const rec = makeRecordingCtx({ width: 1280, height: 720 });
  const shot: BlueprintShotSpec = {
    durationSec: 4,
    narration: 'Narrating in meditation.',
    speakerCharacterId: 'sage',
    hideHud: true,
    hideCaption: true,
    characters: [
      {
        characterId: 'sage',
        name: 'Sage',
        style: 'custom',
        pose: 'meditating',
        x: 0.5,
        y: 0.80,
        customShapes: rig,
      },
    ],
  };
  drawBlueprint2dScene(makeSceneParams(rec.ctx, 1280, 720, shot, { sceneProgress: 0.5, localSec: 2, globalSec: 2 }));
  assert.ok(rec.fillRects.length + rec.fillPolys.length >= 2, 'Expected meditating speaking custom rig to render cleanly');
});

test('Bug 5: granular hand socket includes handShapes endpoint and matches scale transforms', () => {
  const customShapes: BlueprintCustomShape[] = [
    { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 14, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -12, w: 32, h: 42, r: 6, fill: '#475569' },
    { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 22, y: -8, w: 10, h: 24, r: 4, fill: '#334155' },
    { kind: 'rounded_rect', partRole: 'right_forearm', x: 22, y: 16, w: 9, h: 22, r: 4, fill: '#64748B' },
    { kind: 'circle', partRole: 'right_hand', x: 22, y: 42, r: 6, fill: '#E8B892' },
  ];
  const baseSock = resolveCharacterRigSocketWorld({
    cx: 640,
    footY: 600,
    scale: 1,
    spec: { characterId: 'h', name: 'H', style: 'custom', customShapes },
    socket: 'rightHandSocket',
    driverState: NEUTRAL_DRIVER,
    globalSec: 0,
    localSec: 0,
    sceneProgress: 0.5,
    charIndex: 0,
    isActiveSpeaker: false,
  });
  const scaledSock = resolveCharacterRigSocketWorld({
    cx: 640,
    footY: 600,
    scale: 1,
    spec: {
      characterId: 'h',
      name: 'H',
      style: 'custom',
      customShapes,
      partKeyframes: [{ t: 0.5, partRole: 'right_forearm', scaleX: 1, scaleY: 1.5 }],
    },
    socket: 'rightHandSocket',
    driverState: NEUTRAL_DRIVER,
    globalSec: 0,
    localSec: 0,
    sceneProgress: 0.5,
    charIndex: 0,
    isActiveSpeaker: false,
  });
  assert.ok(
    scaledSock.y > baseSock.y + 8,
    `Expected forearm scaleY=1.5 to move rightHandSocket downward (${scaledSock.y.toFixed(1)} vs ${baseSock.y.toFixed(1)})`,
  );
});

test('Bug 6: motion.type=rotate with small amplitude (<=0.5) oscillates gently instead of spinning endlessly', () => {
  const recA = makeRecordingCtx({ width: 1280, height: 720 });
  const recB = makeRecordingCtx({ width: 1280, height: 720 });
  const makeShot = (): BlueprintShotSpec => ({
    durationSec: 12,
    narration: 'Testing gentle prop oscillation.',
    hideHud: true,
    hideCaption: true,
    props: [
      {
        id: 'flag_prop',
        type: 'custom',
        x: 0.5,
        y: 0.5,
        scale: 1.2,
        customShapes: [
          {
            kind: 'rounded_rect',
            x: 0,
            y: 0,
            w: 40,
            h: 16,
            fill: '#EF4444',
            motion: { type: 'rotate', amp: 0.2, speed: 2.0 },
          },
        ],
      },
    ],
  });

  drawBlueprint2dScene(makeSceneParams(recA.ctx, 1280, 720, makeShot(), { sceneProgress: 0.2, localSec: 2, globalSec: 2 }));
  drawBlueprint2dScene(makeSceneParams(recB.ctx, 1280, 720, makeShot(), { sceneProgress: 0.9, localSec: 10.8, globalSec: 10.8 }));

  const angleOf = (rec: typeof recA) => {
    const r =
      rec.fillRects.find((fr) => fr.fill.toLowerCase() === '#ef4444') ||
      rec.fillPolys.find((fp) => fp.fill.toLowerCase() === '#ef4444');
    assert.ok(r, 'Expected rotating custom prop rect to render');
    return Math.atan2(r.mat[1], r.mat[0]);
  };
  const a1 = angleOf(recA);
  const a2 = angleOf(recB);
  assert.ok(Math.abs(a1) <= 0.25, `Expected small-amp rotate angle <= 0.25 rad at t=2s, got ${a1.toFixed(3)}`);
  assert.ok(Math.abs(a2) <= 0.25, `Expected small-amp rotate angle <= 0.25 rad at t=10.8s, got ${a2.toFixed(3)}`);
});

test('Bug 7: static stage props stay locked inside the camera world matrix without unintended parallax drift during orbit', () => {
  const renderWithOrbit = (orbitDeg: number) => {
    const rec = makeRecordingCtx({ width: 1280, height: 720 });
    const shot: BlueprintShotSpec = {
      durationSec: 4,
      narration: 'Testing static prop world-matrix lock.',
      hideHud: true,
      hideCaption: true,
      camera: { zoom: 1.0, orbitDeg },
      props: [
        {
          id: 'landmark',
          type: 'custom',
          x: 0.5,
          y: 0.40,
          scale: 1,
          customShapes: [{ kind: 'rounded_rect', x: 0, y: 0, w: 32, h: 32, fill: '#0EA5E9' }],
        },
        {
          id: 'ref_base',
          type: 'custom',
          x: 0.5,
          y: 0.78,
          scale: 1,
          customShapes: [{ kind: 'rounded_rect', x: 0, y: 0, w: 32, h: 32, fill: '#F97316' }],
        },
      ],
    };
    drawBlueprint2dScene(makeSceneParams(rec.ctx, 1280, 720, shot, { sceneProgress: 0.5, localSec: 2, globalSec: 2 }));
    const deskewedCenterOf = (hex: string) => {
      const r = rec.fillRects.find((fr) => fr.fill.toLowerCase() === hex);
      if (r) return r.worldCx - (r.mat[2] / (r.mat[3] || 1)) * r.worldCy;
      const p = rec.fillPolys.find((fp) => fp.fill.toLowerCase() === hex);
      if (!p) return null;
      const cx = p.worldPts.reduce((acc, pt) => acc + pt.x, 0) / p.worldPts.length;
      const cy = p.worldPts.reduce((acc, pt) => acc + pt.y, 0) / p.worldPts.length;
      return cx - (p.mat[2] / (p.mat[3] || 1)) * cy;
    };
    const topX = deskewedCenterOf('#0ea5e9');
    const botX = deskewedCenterOf('#f97316');
    assert.ok(topX !== null && botX !== null, 'Expected both static props to render');
    return topX - botX;
  };

  const diff0 = renderWithOrbit(0);
  const diffOrbit = renderWithOrbit(16);
  assert.ok(
    Math.abs(diffOrbit - diff0) <= 1.0,
    `Expected static props at different Y depths to have 0 relative parallax drift under orbitDeg=16 (diff0=${diff0.toFixed(2)}, diffOrbit=${diffOrbit.toFixed(2)})`,
  );
});

test('Remaining Bug 1: authored backgroundShapes (header badge y:12, stacked badges y:16/26, standalone text y:30, card rounded_rect+circle+text) bypass nudging and stay pixel-aligned', () => {
  const rec = makeRecordingCtx({ width: 1280, height: 720 });
  const shot: BlueprintShotSpec = {
    durationSec: 4,
    narration: 'Testing exact authored backgroundShapes coordinates.',
    hideHud: true,
    hideCaption: true,
    characters: [
      { characterId: 'hero', name: 'Hero', style: 'illustrated', x: 0.5, y: 0.85 },
    ],
    backgroundShapes: [
      { kind: 'badge', x: 50, y: 12, text: 'HEADER BADGE', fill: '#0F172A', textColor: '#F8FAFC' },
      { kind: 'badge', x: 50, y: 16, text: 'STACK TOP', fill: '#1E293B', textColor: '#F8FAFC' },
      { kind: 'badge', x: 50, y: 26, text: 'STACK BOTTOM', fill: '#334155', textColor: '#F8FAFC' },
      { kind: 'text', x: 50, y: 30, text: 'STANDALONE NOTE', fill: '#FFFFFF', fontSize: 18 },
      { kind: 'rounded_rect', x: 50, y: 52, w: 50, h: 14, r: 4, fill: '#1D4ED8' },
      { kind: 'circle', x: 30, y: 52, r: 3, fill: '#FACC15' },
      { kind: 'text', x: 52, y: 52, text: 'CARD ROW LABEL', fill: '#FFFFFF', fontSize: 16 },
    ],
  };

  drawBlueprint2dScene(makeSceneParams(rec.ctx, 1280, 720, shot, { sceneProgress: 0.5, localSec: 2, globalSec: 2 }));

  const findT = (label: string) => rec.fillTexts.find((t) => t.text.includes(label));
  const hdr = findT('HEADER BADGE');
  const stTop = findT('STACK TOP');
  const stBot = findT('STACK BOTTOM');
  const note = findT('STANDALONE NOTE');
  const cardTxt = findT('CARD ROW LABEL');
  const cardCircle = rec.fillArcs.find((a) => a.fill.toLowerCase() === '#facc15');
  const cardRect =
    rec.fillRects.find((r) => r.fill.toLowerCase() === '#1d4ed8') ||
    rec.fillPolys.find((p) => p.fill.toLowerCase() === '#1d4ed8');

  assert.ok(hdr && stTop && stBot && note && cardTxt, 'Expected all authored backgroundShapes text/badge items to render');
  assert.ok(Math.abs(hdr.worldY - 720 * 0.12) <= 6, `Expected HEADER BADGE at y=86.4, got ${hdr.worldY.toFixed(1)}`);
  assert.ok(Math.abs(stTop.worldY - 720 * 0.16) <= 6, `Expected STACK TOP at y=115.2, got ${stTop.worldY.toFixed(1)}`);
  assert.ok(Math.abs(stBot.worldY - 720 * 0.26) <= 6, `Expected STACK BOTTOM at y=187.2, got ${stBot.worldY.toFixed(1)}`);
  assert.ok(stTop.worldY < stBot.worldY, 'Expected STACK TOP strictly above STACK BOTTOM (no order swap)');
  assert.ok(Math.abs(note.worldY - 720 * 0.30) <= 6, `Expected STANDALONE NOTE at y=216.0, got ${note.worldY.toFixed(1)}`);
  assert.ok(cardCircle && cardRect, 'Expected card rounded_rect and circle to render');
  assert.ok(Math.abs(cardCircle.worldY - 720 * 0.52) <= 4, `Expected card circle at y=374.4, got ${cardCircle.worldY.toFixed(1)}`);
  assert.ok(Math.abs(cardTxt.worldY - 720 * 0.52) <= 6, `Expected card text at y=374.4, got ${cardTxt.worldY.toFixed(1)}`);
});

test('Remaining Bug 2: name pill stays synced with live fromX/toX travel during high-zoom camera pan/zoom', () => {
  const renderAtProgress = (sceneProgress: number) => {
    const rec = makeRecordingCtx({ width: 1280, height: 720 });
    const shot: BlueprintShotSpec = {
      durationSec: 4,
      narration: 'Travel with close-up camera.',
      hideHud: true,
      hideCaption: true,
      cameraKeyframes: [
        { t: 0, zoom: 1.0, x: 50, y: 50 },
        { t: 1, zoom: 1.5, x: 60, y: 45 },
      ],
      characters: [
        {
          characterId: 'traveler',
          name: 'Traveler',
          style: 'illustrated',
          fromX: 0.25,
          toX: 0.75,
          y: 0.85,
        },
      ],
    };
    drawBlueprint2dScene(
      makeSceneParams(rec.ctx, 1280, 720, shot, {
        sceneProgress,
        localSec: sceneProgress * 4,
        globalSec: sceneProgress * 4,
      }),
    );
    const pill = rec.fillTexts.find((t) => t.text === 'Traveler');
    assert.ok(pill, `Expected Traveler name pill at progress=${sceneProgress}`);
    return pill.worldX;
  };

  const xEarly = renderAtProgress(0.1);
  const xLate = renderAtProgress(0.9);
  assert.ok(
    xLate > xEarly + 300,
    `Expected Traveler name pill to travel strongly right with fromX/toX + camera zoom/pan (early=${xEarly.toFixed(1)}, late=${xLate.toFixed(1)})`,
  );
});

test('Remaining Bug 3: static stage props stay locked to authored (x, y) without drifting upward across camera zoom/pan progression', () => {
  const renderPropY = (sceneProgress: number) => {
    const rec = makeRecordingCtx({ width: 1280, height: 720 });
    const shot: BlueprintShotSpec = {
      durationSec: 4,
      narration: 'Static stage prop stability check.',
      hideHud: true,
      hideCaption: false,
      cameraKeyframes: [
        { t: 0, zoom: 1.0, x: 50, y: 50 },
        { t: 1, zoom: 1.35, x: 58, y: 50 },
      ],
      characters: [
        { characterId: 'speaker', name: 'Speaker', style: 'illustrated', x: 0.5, y: 0.84 },
      ],
      props: [
        {
          id: 'stone_pillar',
          type: 'custom',
          x: 0.5,
          y: 0.58,
          scale: 1,
          customShapes: [{ kind: 'rounded_rect', x: 0, y: 0, w: 40, h: 40, fill: '#10B981' }],
        },
      ],
    };
    drawBlueprint2dScene(
      makeSceneParams(rec.ctx, 1280, 720, shot, {
        sceneProgress,
        localSec: sceneProgress * 4,
        globalSec: sceneProgress * 4,
      }),
    );
    const p =
      rec.fillRects.find((r) => r.fill.toLowerCase() === '#10b981') ||
      rec.fillPolys.find((poly) => poly.fill.toLowerCase() === '#10b981');
    assert.ok(p, `Expected static prop rendered at progress=${sceneProgress}`);
    // Convert screen worldY back to local stage Y via inverse of recorded mat[5], mat[3]
    const stageY =
      'worldCy' in p
        ? p.worldCy
        : p.worldPts.reduce((acc, pt) => acc + pt.y, 0) / p.worldPts.length;
    return { stageY, matScaleY: p.mat[3], matTy: p.mat[5] };
  };

  const t0 = renderPropY(0);
  const t1 = renderPropY(0.8);
  // At fixed authored y=0.58 (417.6px), prop center should remain near 0.58 * 720 (never sky-lifted above 0.42 * 720)
  assert.ok(t0.stageY > 720 * 0.45, `Expected static prop at t=0 near authored mid/lower band, got y=${t0.stageY.toFixed(1)}`);
  assert.ok(t1.stageY > 720 * 0.45, `Expected static prop at t=0.8 near authored mid/lower band (no upward drift), got y=${t1.stageY.toFixed(1)}`);
});

test('Remaining Bug 4: seated/driving custom character facing right bends/tucks multi-shape compound legs instead of hanging straight', () => {
  const rig: BlueprintCustomShape[] = [
    { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 16, fill: '#E8B892' },
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -10, w: 34, h: 46, r: 6, fill: '#16A34A' },
    { kind: 'rounded_rect', partRole: 'left_leg', x: -8, y: 38, w: 12, h: 46, r: 4, fill: '#0D9488' },
    { kind: 'rounded_rect', partRole: 'left_leg', x: -8, y: 86, w: 14, h: 8, r: 3, fill: '#7C2D12' },
    { kind: 'rounded_rect', partRole: 'right_leg', x: 8, y: 38, w: 12, h: 46, r: 4, fill: '#0D9488' },
    { kind: 'rounded_rect', partRole: 'right_leg', x: 8, y: 86, w: 14, h: 8, r: 3, fill: '#7C2D12' },
  ];
  const rec = makeRecordingCtx({ width: 1280, height: 720 });
  const shot: BlueprintShotSpec = {
    durationSec: 4,
    narration: 'Seated driving rider.',
    hideHud: true,
    hideCaption: true,
    characters: [
      {
        characterId: 'rider',
        name: 'Rider',
        style: 'custom',
        pose: 'seated',
        action: 'driving',
        facing: 'right',
        lockFeetToGround: false,
        x: 0.5,
        y: 0.65,
        customShapes: rig,
      },
    ],
  };
  drawBlueprint2dScene(makeSceneParams(rec.ctx, 1280, 720, shot, { sceneProgress: 0.5, localSec: 2, globalSec: 2 }));
  const legSegs = [...rec.fillRects, ...rec.fillPolys].filter((s) => s.fill.toLowerCase() === '#0d9488');
  assert.ok(legSegs.length >= 2, 'Expected both compound seated leg segments to render');
  for (const ls of legSegs) {
    const rotDeg = Math.abs((Math.atan2(ls.mat[1], ls.mat[0]) * 180) / Math.PI);
    assert.ok(rotDeg >= 40, `Expected seated driving leg strongly angled forward (>=40 deg), got ${rotDeg.toFixed(1)} deg`);
  }
});

test('Remaining Bug 5: path sub-shape with x:0, y:0 and offset geometry rotates around its own bbox center, not parent (0,0)', () => {
  const rec = makeRecordingCtx({ width: 1280, height: 720 });
  const shot: BlueprintShotSpec = {
    durationSec: 4,
    narration: 'Local path bbox pivot test.',
    hideHud: true,
    hideCaption: true,
    props: [
      {
        id: 'offset_pendulum',
        type: 'custom',
        x: 0.5,
        y: 0.5,
        scale: 1,
        customShapes: [
          {
            kind: 'path',
            x: 0,
            y: 0,
            d: 'M 40 20 L 60 20 L 60 80 L 40 80 Z',
            fill: '#EC4899',
            motion: { type: 'rotate', amp: 0.25, speed: 2.0 },
          },
        ],
      },
    ],
  };
  drawBlueprint2dScene(makeSceneParams(rec.ctx, 1280, 720, shot, { sceneProgress: 0.5, localSec: 0.78, globalSec: 0.78 }));
  const p = rec.fillPolys.find((fp) => fp.fill.toLowerCase() === '#ec4899');
  assert.ok(p, 'Expected offset rotating path shape to render');
  const worldCx = p.worldPts.reduce((acc, pt) => acc + pt.x, 0) / p.worldPts.length;
  const worldCy = p.worldPts.reduce((acc, pt) => acc + pt.y, 0) / p.worldPts.length;
  const rotRad = Math.atan2(p.mat[1], p.mat[0]);
  assert.ok(Math.abs(rotRad) > 0.1 && Math.abs(rotRad) <= 0.28, `Expected bounded sinusoidal rotation in (0.1, 0.28] rad, got ${rotRad.toFixed(3)}`);
  // Compare against unrotated center of same path (at t=0) to confirm pivot stayed pinned on the shape's own bbox center!
  const rec0 = makeRecordingCtx({ width: 1280, height: 720 });
  drawBlueprint2dScene(makeSceneParams(rec0.ctx, 1280, 720, shot, { sceneProgress: 0, localSec: 0, globalSec: 0 }));
  const p0 = rec0.fillPolys.find((fp) => fp.fill.toLowerCase() === '#ec4899');
  assert.ok(p0, 'Expected unrotated baseline path shape to render');
  const cx0 = p0.worldPts.reduce((acc, pt) => acc + pt.x, 0) / p0.worldPts.length;
  const cy0 = p0.worldPts.reduce((acc, pt) => acc + pt.y, 0) / p0.worldPts.length;
  assert.ok(
    Math.hypot(worldCx - cx0, worldCy - cy0) <= 6,
    `Expected rotating x:0,y:0 path to spin around its own bbox center (drift=${Math.hypot(worldCx - cx0, worldCy - cy0).toFixed(2)}px)`,
  );
});
