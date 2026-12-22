import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBlueprint2dScene,
  estimateRenderedCaptionBounds,
  measureCharacterHeadTopOffsetUnits,
  type Blueprint2dRenderParams,
} from './blueprint2dSceneEngine';
import { compileTimedStoryboard } from './browserNativeMp4Engine';
import { drawBrowserMotionFrame } from './motionThemes';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import type { DriverFrameOutput } from './animationDriverRegistry';
import type { BlueprintCharacterSpec, BlueprintShotSpec } from './mp4DirectorService';

const ASPECT_CONFIGS: Array<{ label: string; aspectRatio: '9:16' | '16:9' | '1:1' | '4:5'; width: number; height: number }> = [
  { label: '9:16', aspectRatio: '9:16', width: 1080, height: 1920 },
  { label: '16:9', aspectRatio: '16:9', width: 1920, height: 1080 },
  { label: '1:1', aspectRatio: '1:1', width: 1080, height: 1080 },
  { label: '4:5', aspectRatio: '4:5', width: 1080, height: 1350 },
];

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0,
  blinkAmount: 0,
  headTiltRad: 0,
  gestureBoost: 0,
  energyPulse: 0.25,
  impactBoost: 0,
  customOverlayDraws: [],
};

function makeInspectCtx() {
  const fillRects: Array<{ x: number; y: number; w: number; h: number; minX: number; maxX: number; minY: number; maxY: number; fill: unknown; rotDeg: number }> = [];
  const fillTexts: Array<{ text: string; x: number; y: number; font: string }> = [];
  const ellipses: Array<{ x: number; y: number; rx: number; ry: number; rotDeg: number; sx: number; sy: number; fill: unknown }> = [];
  const pathFills: Array<{ minX: number; maxX: number; minY: number; maxY: number; fill: unknown; rotDeg: number; sx: number; sy: number; pts: Array<{ x: number; y: number }> }> = [];

  type State = { tx: number; ty: number; sx: number; sy: number; rot: number; fill: unknown; alpha: number; font: string };
  const stack: State[] = [];
  let state: State = { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, fill: '#000000', alpha: 1, font: '16px sans-serif' };
  let lastRect: { x: number; y: number; w: number; h: number } | null = null;
  let curPts: Array<{ x: number; y: number }> = [];

  const toWorld = (x: number, y: number) => {
    const c = Math.cos(state.rot);
    const s = Math.sin(state.rot);
    const sx = x * state.sx;
    const sy = y * state.sy;
    return { x: state.tx + sx * c - sy * s, y: state.ty + sx * s + sy * c };
  };

  const makeGrad = () => ({
    addColorStop() {},
  });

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
    arcTo(x1 = 0, y1 = 0, x2 = 0, y2 = 0) {
      if (Number.isFinite(x1) && Number.isFinite(y1)) curPts.push(toWorld(x1, y1));
      if (Number.isFinite(x2) && Number.isFinite(y2)) curPts.push(toWorld(x2, y2));
    },
    rect(x: number, y: number, w: number, h: number) {
      lastRect = { x, y, w, h };
      curPts.push(toWorld(x, y), toWorld(x + w, y + h));
    },
    roundRect(x: number, y: number, w: number, h: number) {
      lastRect = { x, y, w, h };
      curPts.push(toWorld(x, y), toWorld(x + w, y + h));
    },
    arc(x: number, y: number, r: number) {
      const p = toWorld(x, y);
      const rr = Math.abs(r * state.sx);
      curPts.push({ x: p.x - rr, y: p.y - rr }, { x: p.x + rr, y: p.y + rr });
    },
    ellipse(x: number, y: number, rx: number, ry: number, rot = 0) {
      const p = toWorld(x, y);
      ellipses.push({
        x: p.x,
        y: p.y,
        rx: Math.abs(rx * state.sx),
        ry: Math.abs(ry * state.sy),
        rotDeg: ((state.rot + rot) * 180) / Math.PI,
        sx: state.sx,
        sy: state.sy,
        fill: state.fill,
      });
      curPts.push(
        { x: p.x - Math.abs(rx * state.sx), y: p.y - Math.abs(ry * state.sy) },
        { x: p.x + Math.abs(rx * state.sx), y: p.y + Math.abs(ry * state.sy) },
      );
    },
    fill() {
      if (lastRect) {
        const corners = [
          toWorld(lastRect.x, lastRect.y),
          toWorld(lastRect.x + lastRect.w, lastRect.y),
          toWorld(lastRect.x, lastRect.y + lastRect.h),
          toWorld(lastRect.x + lastRect.w, lastRect.y + lastRect.h),
        ];
        fillRects.push({
          ...lastRect,
          minX: Math.min(...corners.map((c) => c.x)),
          maxX: Math.max(...corners.map((c) => c.x)),
          minY: Math.min(...corners.map((c) => c.y)),
          maxY: Math.max(...corners.map((c) => c.y)),
          fill: state.fill,
          rotDeg: (state.rot * 180) / Math.PI,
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
          sx: state.sx,
          sy: state.sy,
          pts: [...curPts],
        });
      }
    },
    stroke() {
      if (curPts.length > 0) {
        pathFills.push({
          minX: Math.min(...curPts.map((p) => p.x)),
          maxX: Math.max(...curPts.map((p) => p.x)),
          minY: Math.min(...curPts.map((p) => p.y)),
          maxY: Math.max(...curPts.map((p) => p.y)),
          fill: ctx.strokeStyle,
          rotDeg: (state.rot * 180) / Math.PI,
          sx: state.sx,
          sy: state.sy,
          pts: [...curPts],
        });
      }
    },
    clip() {},
    fillRect(x: number, y: number, w: number, h: number) {
      const corners = [toWorld(x, y), toWorld(x + w, y), toWorld(x, y + h), toWorld(x + w, y + h)];
      fillRects.push({
        x,
        y,
        w,
        h,
        minX: Math.min(...corners.map((c) => c.x)),
        maxX: Math.max(...corners.map((c) => c.x)),
        minY: Math.min(...corners.map((c) => c.y)),
        maxY: Math.max(...corners.map((c) => c.y)),
        fill: state.fill,
        rotDeg: (state.rot * 180) / Math.PI,
      });
    },
    strokeRect() {},
    clearRect() {},
    setLineDash() {},
    measureText(t: string) {
      const m = state.font.match(/(\d+(?:\.\d+)?)px/);
      const fs = m ? Number.parseFloat(m[1]) : 16;
      return { width: String(t).length * fs * 0.56 };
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

  return { ctx, fillRects, fillTexts, ellipses, pathFills };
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
    sceneProgress: 0.35,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FBBF24',
    brandName: 'Vedic Lab',
    ...overrides,
  };
}

test('1. Seated/driving rider on custom-named mount auto-orients at t=0..1, seat-locks on saddle, and bends straddle legs', () => {
  const riderLegsCustom: BlueprintCharacterSpec = {
    name: 'Ashwin',
    style: 'custom',
    pose: 'seated',
    action: 'driving',
    facing: 'front',
    fromX: 0.2,
    toX: 0.85,
    y: 0.68,
    customShapes: [
      { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 16, fill: '#FDBA74' },
      { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 30, h: 48, fill: '#B91C1C' },
      { kind: 'rect', partRole: 'left_leg', x: -7, y: 48, w: 10, h: 68, fill: '#1E293B' },
      { kind: 'rect', partRole: 'right_leg', x: 7, y: 48, w: 10, h: 68, fill: '#334155' },
    ],
  };

  const makeShot = (travelRight: boolean, useProceduralRider = false): BlueprintShotSpec => ({
    title: '',
    narration: 'Mounted ride check.',
    hideHud: true,
    hideCaption: true,
    characters: [
      useProceduralRider
        ? {
            name: 'Karan',
            style: 'illustrated',
            pose: 'seated',
            action: 'driving',
            facing: 'front',
            fromX: travelRight ? 0.2 : 0.82,
            toX: travelRight ? 0.82 : 0.2,
            y: 0.68,
          }
        : {
            ...riderLegsCustom,
            fromX: travelRight ? 0.2 : 0.82,
            toX: travelRight ? 0.82 : 0.2,
          },
    ],
    props: [
      {
        id: 'war_steed',
        type: 'custom',
        fromX: travelRight ? 0.2 : 0.82,
        toX: travelRight ? 0.82 : 0.2,
        y: 0.72,
        scale: 1.0,
        customShapes: [
          { kind: 'ellipse', x: 0, y: 6, rx: 46, ry: 22, fill: '#1E1B18' },
          { kind: 'rect', x: -34, y: 18, w: 10, h: 44, fill: '#111111' },
          { kind: 'rect', x: 24, y: 18, w: 10, h: 44, fill: '#111111' },
          { kind: 'circle', x: 42, y: -18, r: 12, fill: '#1E1B18' },
        ],
      },
    ],
  });

  // 1a. At sceneProgress = 0 (first frame!), right-traveling rider must already orient right (`sx > 0`)
  // and left-traveling rider must auto-flip left (`sx < 0`), even with authored `facing: "front"`.
  for (const cfg of [ASPECT_CONFIGS[0], ASPECT_CONFIGS[1]]) {
    const rightRec = makeInspectCtx();
    drawBlueprint2dScene(
      makeSceneParams(rightRec.ctx, cfg.width, cfg.height, makeShot(true), { sceneProgress: 0, localSec: 0 }),
    );
    const rightHead = rightRec.pathFills.find((p) => p.fill === '#FDBA74') ?? rightRec.ellipses.find((e) => e.fill === '#FDBA74');
    assert.ok(rightHead, `${cfg.label}: Expected custom mounted rider head`);
    assert.ok(rightHead.sx > 0, `${cfg.label}: Right-moving rider must orient right (+X) at t=0`);

    const leftRec = makeInspectCtx();
    drawBlueprint2dScene(
      makeSceneParams(leftRec.ctx, cfg.width, cfg.height, makeShot(false), { sceneProgress: 0, localSec: 0 }),
    );
    const leftHead = leftRec.pathFills.find((p) => p.fill === '#FDBA74') ?? leftRec.ellipses.find((e) => e.fill === '#FDBA74');
    assert.ok(leftHead, `${cfg.label}: Expected left-moving custom mounted rider head`);
    assert.ok(leftHead.sx < 0, `${cfg.label}: Left-moving rider must auto-orient left (-X) at t=0`);

    // 1b. Seat-lock + bent straddle legs on custom rig (legs rotated diagonally instead of hanging straight vertically down!)
    const riderMountLegFills = rightRec.fillRects.filter((r) => r.fill === '#1E293B' || r.fill === '#334155');
    assert.ok(riderMountLegFills.length >= 2, `${cfg.label}: Expected custom straddle leg shapes rendered`);
    const hasBentRotatedThighOrShin = riderMountLegFills.some((r) => Math.abs(r.rotDeg) > 15);
    assert.ok(
      hasBentRotatedThighOrShin,
      `${cfg.label}: Expected mounted custom rider legs bent/rotated cleanly instead of straight vertical standing`,
    );

    // Rider legs stay compactly tucked around mount body instead of dangling far below mount hooves
    const mountHoovesMaxY = Math.max(...rightRec.fillRects.filter((r) => r.fill === '#111111').map((r) => r.maxY));
    const riderLegsMaxY = Math.max(...riderMountLegFills.map((r) => r.maxY));
    assert.ok(
      riderLegsMaxY <= mountHoovesMaxY + 8,
      `${cfg.label}: Mounted rider legs (${riderLegsMaxY.toFixed(1)}) must stay tucked on/beside mount (${mountHoovesMaxY.toFixed(1)})`,
    );

    // 1c. Procedural mounted rider (`style: 'illustrated'`) also uses mounted straddle legs (zero floating chair!)
    const procRec = makeInspectCtx();
    drawBlueprint2dScene(
      makeSceneParams(procRec.ctx, cfg.width, cfg.height, makeShot(true, true), { sceneProgress: 0.4 }),
    );
    const chairFills = procRec.fillRects.filter((r) => r.fill === '#475569');
    assert.equal(chairFills.length, 0, `${cfg.label}: Seated rider on custom-named mount must suppress chair support`);
  }
});

test('2. Wide/multi-line bottom captions (Devanagari & English) keep low props strictly above captionTopY - 12 across all aspect ratios', () => {
  const longDevanagariCaption =
    'यही कारण है कि धैर्य, अनुशासन और निरंतर अभ्यास से कठिन से कठिन लक्ष्य भी धीरे-धीरे सहज और संभव बन जाते हैं।';
  const longEnglishCaption =
    'Consistent daily discipline transforms every ambitious creative vision into tangible reality across every scene.';

  for (const cfg of ASPECT_CONFIGS) {
    for (const [langLabel, captionText] of [
      ['Devanagari', longDevanagariCaption],
      ['English', longEnglishCaption],
    ] as const) {
      const bounds = estimateRenderedCaptionBounds({
        width: cfg.width,
        height: cfg.height,
        text: captionText,
      });
      assert.ok(bounds.captionTopY > cfg.height * 0.55 && bounds.captionTopY < cfg.height, `${cfg.label} ${langLabel}: valid captionTopY`);

      // Compare against actual rendered caption pill via compileTimedStoryboard + drawBrowserMotionFrame
      const shot: BlueprintShotSpec = {
        title: 'Lesson',
        narration: captionText,
        characters: [],
        props: [
          {
            id: 'low_scroll',
            type: 'custom',
            x: 0.24,
            y: 0.78,
            width: 110,
            height: 110,
            customShapes: [{ kind: 'rect', x: -40, y: -40, w: 80, h: 80, fill: '#F97316' }],
          },
          {
            id: 'corner_plant',
            type: 'plant',
            x: 0.80,
            y: 0.80,
            scale: 1.0,
          },
        ],
      };

      const compiled = compileTimedStoryboard(
        {
          title: 'Caption Clearance Test',
          aspectRatio: cfg.aspectRatio,
          scenes: [
            {
              scene_type: 'custom_frame',
              camera_move: 'static',
              duration_sec: 6,
              durationSec: 6,
              kicker: '',
              caption: captionText,
              title: 'Lesson',
              narration: captionText,
              elevenlabs_script: captionText,
              houses: [],
              accent_keyword: '',
              visual: 'custom_frame',
              slices: [],
              customAnim: { blueprintShot: shot },
            },
          ],
        } as never,
        6,
        undefined,
        0,
        0,
      );
      const capRec = makeInspectCtx();
      drawBrowserMotionFrame({
        ctx: capRec.ctx,
        width: cfg.width,
        height: cfg.height,
        timeSec: 2.5,
        totalDurationSec: compiled.totalDurationSec,
        scenes: compiled.scenes,
        theme: 'stick-story',
        brand: DEFAULT_BRAND_PROFILE,
        logoImage: null,
        globalBgImage: null,
        rich2dSceneEngineEnabled: true,
      });

      // Verify rendered caption pill (drawn via drawRoundedRectPath -> arcTo -> pathFills) and low custom prop don't overlap
      const scrollInMotion = capRec.fillRects.find((r) => r.fill === '#F97316');
      assert.ok(scrollInMotion, `${cfg.label} ${langLabel}: Expected low custom prop in full motion frame`);
      const lowerCaptionBoxes = capRec.pathFills.filter((p) => {
        const w = p.maxX - p.minX;
        const h = p.maxY - p.minY;
        return (
          p.fill !== '#F97316' &&
          p.minY >= cfg.height * 0.58 &&
          p.maxY <= cfg.height * 0.96 &&
          w >= cfg.width * 0.25 &&
          h >= 24 &&
          h <= cfg.height * 0.32
        );
      });
      assert.ok(lowerCaptionBoxes.length >= 1, `${cfg.label} ${langLabel}: Expected rendered caption box in pathFills`);
      const renderedCaptionTopY = Math.min(...lowerCaptionBoxes.map((p) => p.minY));
      assert.ok(
        bounds.captionTopY <= renderedCaptionTopY + 8,
        `${cfg.label} ${langLabel}: Estimated captionTopY (${bounds.captionTopY.toFixed(1)}) must cover actual rendered caption top (${renderedCaptionTopY.toFixed(1)})`,
      );
      assert.ok(
        scrollInMotion.maxY <= renderedCaptionTopY - 8,
        `${cfg.label} ${langLabel}: Prop bottom (${scrollInMotion.maxY.toFixed(1)}) must clear rendered caption pill top (${renderedCaptionTopY.toFixed(1)})`,
      );

      // Verify low prop rendered via drawBlueprint2dScene clears bounds.captionTopY - 12 cleanly
      const sceneRec = makeInspectCtx();
      drawBlueprint2dScene(makeSceneParams(sceneRec.ctx, cfg.width, cfg.height, shot));
      const scrollRect = sceneRec.fillRects.find((r) => r.fill === '#F97316');
      assert.ok(scrollRect, `${cfg.label} ${langLabel}: Expected low custom prop rendered`);
      assert.ok(
        scrollRect.maxY <= bounds.captionTopY - 12 + 1.5,
        `${cfg.label} ${langLabel}: Low custom prop bottom (${scrollRect.maxY.toFixed(1)}) must stay <= captionTopY - 12 (${(bounds.captionTopY - 12).toFixed(1)})`,
      );
    }
  }
});

test('3. Centered top badges stay dead-center and nudge overlapping upper-center stage props downward cleanly across all aspect ratios', () => {
  for (const cfg of ASPECT_CONFIGS) {
    // 3a. Explicit kind: "badge" at x: 50 + overlapping upper-center prop at x: 0.5, y: 0.16
    const shotKindBadge: BlueprintShotSpec = {
      title: '',
      narration: 'Badge clearance check.',
      hideCaption: true,
      backgroundShapes: [
        { kind: 'badge', x: 50, y: 12, text: 'ACT 1: THE AWAKENING', fill: '#1E293B', stroke: '#FDE68A' },
      ],
      characters: [{ name: 'Rishi', style: 'illustrated', x: 0.25, y: 0.82 }],
      props: [
        {
          id: 'nine_asan_chart',
          type: 'custom',
          x: 0.5,
          y: 0.16,
          customShapes: [{ kind: 'rect', x: -75, y: -28, w: 150, h: 56, fill: '#0EA5E9' }],
        },
      ],
    };

    const recA = makeInspectCtx();
    drawBlueprint2dScene(makeSceneParams(recA.ctx, cfg.width, cfg.height, shotKindBadge));
    const badgeTextA = recA.fillTexts.find((t) => t.text.includes('ACT 1'));
    const propRectA = recA.fillRects.find((r) => r.fill === '#0EA5E9');
    assert.ok(badgeTextA, `${cfg.label}: Expected centered badge text rendered`);
    assert.ok(propRectA, `${cfg.label}: Expected upper-center custom prop rendered`);
    assert.ok(
      Math.abs(badgeTextA.x - cfg.width * 0.5) <= 2,
      `${cfg.label}: Centered badge must stay horizontally centered (got x=${badgeTextA.x.toFixed(1)}, expected ${(cfg.width * 0.5).toFixed(1)})`,
    );

    const badgeRectA =
      recA.fillRects.find(
        (r) =>
          r.minY <= badgeTextA.y &&
          r.maxY >= badgeTextA.y &&
          r.minX <= badgeTextA.x &&
          r.maxX >= badgeTextA.x &&
          r.h >= 16 &&
          r.h <= 110,
      ) ??
      recA.pathFills.find((p) => {
        const h = p.maxY - p.minY;
        const w = p.maxX - p.minX;
        return (
          p.minY <= badgeTextA.y &&
          p.maxY >= badgeTextA.y &&
          p.minX <= badgeTextA.x &&
          p.maxX >= badgeTextA.x &&
          h >= 16 &&
          h <= 110 &&
          w < cfg.width * 0.95
        );
      });
    assert.ok(badgeRectA, `${cfg.label}: Expected enclosing badge pill box`);
    assert.ok(
      propRectA.minY >= badgeRectA.maxY + 6,
      `${cfg.label}: Upper-center prop top (${propRectA.minY.toFixed(1)}) must clear badge bottom (${badgeRectA.maxY.toFixed(1)})`,
    );

    // 3b. Atomic centered rounded_rect + text pair at x: 50, y: 12
    const shotAtomicPill: BlueprintShotSpec = {
      title: '',
      narration: 'Atomic badge clearance check.',
      hideCaption: true,
      backgroundShapes: [
        { kind: 'rounded_rect', x: 50, y: 12, w: 34, h: 5.5, fill: '#312E81' },
        { kind: 'text', x: 50, y: 12, text: 'STAGE II OVERVIEW', fill: '#FFFFFF', fontSize: 18 },
      ],
      characters: [{ name: 'Seeker', style: 'illustrated', x: 0.75, y: 0.82 }],
      props: [
        {
          id: 'dharma_chakra_top',
          type: 'custom',
          x: 0.5,
          y: 0.14,
          customShapes: [{ kind: 'rect', x: -60, y: -30, w: 120, h: 60, fill: '#10B981' }],
        },
      ],
    };

    const recB = makeInspectCtx();
    drawBlueprint2dScene(makeSceneParams(recB.ctx, cfg.width, cfg.height, shotAtomicPill));
    const pillTextB = recB.fillTexts.find((t) => t.text.includes('STAGE II OVERVIEW'));
    const pillRectB =
      recB.fillRects.find((r) => r.fill === '#312E81') ??
      recB.pathFills.find((p) => p.fill === '#312E81');
    const propRectB = recB.fillRects.find((r) => r.fill === '#10B981');
    assert.ok(pillTextB && pillRectB && propRectB, `${cfg.label}: Expected atomic badge text, rect, and prop`);
    assert.ok(
      Math.abs((pillRectB.minX + pillRectB.maxX) * 0.5 - cfg.width * 0.5) <= 2,
      `${cfg.label}: Atomic centered top pill must stay horizontally dead-center`,
    );
    assert.ok(
      propRectB.minY >= pillRectB.maxY + 6,
      `${cfg.label}: Prop (${propRectB.minY.toFixed(1)}) must clear atomic centered badge bottom (${pillRectB.maxY.toFixed(1)})`,
    );
  }
});

test('4. pose="meditating" name pill stays flush above actual crown (robes/elder/child) & mid/lower-stage props never drift into sky', () => {
  // 4a. Custom meditating character wearing long robe/dhoti (`maxY=86`) + legs:
  // coreTorsoBotY excludes dhoti so meditatingPelvisDropY lowers crown cleanly and matches renderer 1:1.
  const customMedWithDhoti: BlueprintCharacterSpec = {
    name: 'Muni',
    style: 'custom',
    pose: 'meditating',
    customShapes: [
      { kind: 'circle', partRole: 'head', x: 0, y: -58, r: 16, fill: '#FED7AA' },
      { kind: 'rect', partRole: 'torso', x: 0, y: -14, w: 32, h: 48, fill: '#F97316' },
      { kind: 'rect', partRole: 'pelvis', x: 0, y: 49, w: 36, h: 74, fill: '#EA580C' },
      { kind: 'rect', partRole: 'left_leg', x: -7, y: 57, w: 10, h: 78, fill: '#9A3412' },
      { kind: 'rect', partRole: 'right_leg', x: 7, y: 57, w: 10, h: 78, fill: '#9A3412' },
    ],
  };
  const customMedNoDhoti: BlueprintCharacterSpec = {
    ...customMedWithDhoti,
    customShapes: (customMedWithDhoti.customShapes || []).filter((s) => s.partRole !== 'pelvis'),
  };
  const medWithDhotiM = measureCharacterHeadTopOffsetUnits(customMedWithDhoti);
  const medNoDhotiM = measureCharacterHeadTopOffsetUnits(customMedNoDhoti);
  assert.equal(
    medWithDhotiM.headTopUnitsFromFoot,
    medNoDhotiM.headTopUnitsFromFoot,
    'Long lower dhoti/pelvis garment must NOT inflate meditating headTopUnitsFromFoot above true waist drop',
  );

  // 4b. Rendered meditating character name pills (custom + elder procedural) stay tight above rendered head crown across all 4 aspect ratios
  for (const cfg of ASPECT_CONFIGS) {
    const shotMed: BlueprintShotSpec = {
      title: '',
      narration: 'Meditation stillness check.',
      hideHud: true,
      hideCaption: true,
      characters: [
        { ...customMedWithDhoti, name: 'Muni', x: 0.35, y: 0.80, scale: 1.0 },
        { name: 'Guru', style: 'illustrated', ageGroup: 'elder', pose: 'meditating', x: 0.70, y: 0.80 },
      ],
      props: [
        {
          id: 'mid_altar_lamp',
          type: 'custom',
          x: 0.16,
          y: 0.56,
          customShapes: [{ kind: 'rect', x: -24, y: -24, w: 48, h: 48, fill: '#FACC15' }],
        },
      ],
    };
    const rec = makeInspectCtx();
    drawBlueprint2dScene(makeSceneParams(rec.ctx, cfg.width, cfg.height, shotMed));

    // Check Muni's head top vs Muni's name pill bottom
    const muniHead = rec.pathFills.find((p) => p.fill === '#FED7AA') ?? rec.ellipses.find((e) => e.fill === '#FED7AA');
    const muniText = rec.fillTexts.find((t) => t.text === 'Muni');
    assert.ok(muniHead && muniText, `${cfg.label}: Expected Muni head & name pill text`);
    const muniHeadMinY = 'minY' in muniHead ? muniHead.minY : muniHead.y - muniHead.ry;
    const muniPillRect = rec.pathFills.find((p) => {
      const h = p.maxY - p.minY;
      const w = p.maxX - p.minX;
      return (
        p.minY <= muniText.y &&
        p.maxY >= muniText.y &&
        p.minX <= muniText.x &&
        p.maxX >= muniText.x &&
        h >= 16 &&
        h <= 80 &&
        w < cfg.width * 0.6
      );
    });
    assert.ok(muniPillRect, `${cfg.label}: Expected Muni name pill rect`);
    const gapPx = muniHeadMinY - muniPillRect.maxY;
    assert.ok(
      gapPx >= 4 && gapPx <= 28,
      `${cfg.label}: Muni meditating pill bottom (${muniPillRect.maxY.toFixed(1)}) must anchor cleanly ~12px above rendered crown (${muniHeadMinY.toFixed(1)}), got gap=${gapPx.toFixed(1)}`,
    );

    // Check Guru (elder without explicit scale) didn't suffer double ageHeightScale collapse or sky drift
    const guruText = rec.fillTexts.find((t) => t.text === 'Guru');
    assert.ok(guruText, `${cfg.label}: Expected Guru name pill`);
    assert.ok(
      guruText.y > cfg.height * 0.25 && guruText.y < cfg.height * 0.65,
      `${cfg.label}: Guru elder meditating pill Y (${guruText.y.toFixed(1)}) must sit right above elder crown, not drift or collapse`,
    );

    // 4c. Mid/lower-stage prop authored at y: 0.56 must NOT teleport up into upper sky (y <= 0.34)!
    const lampRect = rec.fillRects.find((r) => r.fill === '#FACC15');
    assert.ok(lampRect, `${cfg.label}: Expected mid_altar_lamp prop rendered`);
    const lampCenterY = (lampRect.minY + lampRect.maxY) * 0.5;
    assert.ok(
      lampCenterY >= cfg.height * 0.42,
      `${cfg.label}: Mid/lower-stage prop (authored y=0.56) centerY (${lampCenterY.toFixed(1)}) must stay >= 0.42*H (${(cfg.height * 0.42).toFixed(1)}), never drift into sky`,
    );
  }
});
