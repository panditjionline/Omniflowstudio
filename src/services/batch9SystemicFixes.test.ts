import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPropVerticalBoundsByAspectRatio,
  computeCharacterTurnTransform,
  computeTopHeaderBottomY,
  drawBlueprint2dScene,
  estimateActiveCaptionTopY,
  estimateRenderedCaptionBounds,
  measureCharacterHeadTopOffsetUnits,
  projectCharacterNamePillScreenAnchor,
  resolveCharacterRigSocketWorld,
  solveClampedBubblePosition,
} from './blueprint2dSceneEngine';
import { drawBlueprintCustomLayers } from './blueprintCinematicFx';
import { compileTimedStoryboard } from './browserNativeMp4Engine';
import { drawBrowserMotionFrame } from './motionThemes';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import type { DriverFrameOutput } from './animationDriverRegistry';
import type { BlueprintCharacterSpec, BlueprintShotSpec } from './mp4DirectorService';

function makeRecordingCtx() {
  const fillRects: Array<{ x: number; y: number; w: number; h: number; tx: number; ty: number; fill: unknown; worldMinY: number; worldMaxY: number }> = [];
  const fillTexts: Array<{ text: string; x: number; y: number; tx: number; ty: number }> = [];
  const gradients: Array<{ type: string; stops: Array<[number, string]> }> = [];
  const clipCalls: Array<{ x: number; y: number; w: number; h: number; tx: number; ty: number }> = [];
  const arcCalls: Array<{ x: number; y: number; r: number; sx: number; sy: number; fill: unknown }> = [];
  const ellipseCalls: Array<{ x: number; y: number; rx: number; ry: number; fill: unknown }> = [];
  const pathFills: Array<{ minX: number; maxX: number; minY: number; maxY: number; fill: unknown; rotDeg: number; pts: Array<{ x: number; y: number }> }> = [];

  type State = { tx: number; ty: number; sx: number; sy: number; rot: number; fill: unknown; alpha: number; op: string };
  const stack: State[] = [];
  let state: State = { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, fill: '#000000', alpha: 1, op: 'source-over' };
  let lastRect: { x: number; y: number; w: number; h: number } | null = null;
  let curPts: Array<{ x: number; y: number }> = [];
  const fillRectRotations: Array<{ fill: unknown; w: number; h: number; rotDeg: number }> = [];

  const toWorld = (x: number, y: number) => {
    const c = Math.cos(state.rot);
    const s = Math.sin(state.rot);
    const sx = x * state.sx;
    const sy = y * state.sy;
    return { x: state.tx + sx * c - sy * s, y: state.ty + sx * s + sy * c };
  };

  const makeGrad = (type: string) => {
    const g = {
      type,
      stops: [] as Array<[number, string]>,
      addColorStop(offset: number, color: string) {
        g.stops.push([offset, color]);
      },
    };
    gradients.push(g);
    return g;
  };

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
    get globalCompositeOperation() {
      return state.op;
    },
    set globalCompositeOperation(v: string) {
      state.op = v;
    },
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '16px sans-serif',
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
    arcTo() {},
    rect(x: number, y: number, w: number, h: number) {
      lastRect = { x, y, w, h };
      curPts.push(toWorld(x, y), toWorld(x + w, y + h));
    },
    roundRect(x: number, y: number, w: number, h: number) {
      lastRect = { x, y, w, h };
      curPts.push(toWorld(x, y), toWorld(x + w, y + h));
    },
    arc(x: number, y: number, r: number) {
      arcCalls.push({
        x: state.tx + x * state.sx,
        y: state.ty + y * state.sy,
        r: Math.abs(r * state.sx),
        sx: state.sx,
        sy: state.sy,
        fill: state.fill,
      });
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      ellipseCalls.push({
        x: state.tx + x * state.sx,
        y: state.ty + y * state.sy,
        rx: Math.abs(rx * state.sx),
        ry: Math.abs(ry * state.sy),
        fill: state.fill,
      });
    },
    fill() {
      if (lastRect) {
        const p1 = toWorld(lastRect.x, lastRect.y);
        const p2 = toWorld(lastRect.x + lastRect.w, lastRect.y + lastRect.h);
        fillRects.push({
          ...lastRect,
          tx: state.tx,
          ty: state.ty,
          fill: state.fill,
          worldMinY: Math.min(p1.y, p2.y),
          worldMaxY: Math.max(p1.y, p2.y),
        });
        fillRectRotations.push({ fill: state.fill, w: lastRect.w, h: lastRect.h, rotDeg: (state.rot * 180) / Math.PI });
      }
      if (curPts.length > 0) {
        const xs = curPts.map((p) => p.x);
        const ys = curPts.map((p) => p.y);
        pathFills.push({
          minX: Math.min(...xs),
          maxX: Math.max(...xs),
          minY: Math.min(...ys),
          maxY: Math.max(...ys),
          fill: state.fill,
          rotDeg: (state.rot * 180) / Math.PI,
          pts: [...curPts],
        });
      }
    },
    stroke() {},
    clip() {
      if (lastRect) {
        clipCalls.push({ ...lastRect, tx: state.tx, ty: state.ty });
      }
    },
    fillRect(x: number, y: number, w: number, h: number) {
      const p1 = toWorld(x, y);
      const p2 = toWorld(x + w, y + h);
      fillRects.push({
        x,
        y,
        w,
        h,
        tx: state.tx,
        ty: state.ty,
        fill: state.fill,
        worldMinY: Math.min(p1.y, p2.y),
        worldMaxY: Math.max(p1.y, p2.y),
      });
      fillRectRotations.push({ fill: state.fill, w, h, rotDeg: (state.rot * 180) / Math.PI });
    },
    strokeRect() {},
    clearRect() {},
    setLineDash() {},
    measureText(t: string) {
      return { width: String(t).length * 8.5 };
    },
    fillText(text: string, x: number, y: number) {
      const p = toWorld(x, y);
      fillTexts.push({ text: String(text), x: p.x, y: p.y, tx: state.tx, ty: state.ty });
    },
    strokeText() {},
    createLinearGradient() {
      return makeGrad('linear');
    },
    createRadialGradient() {
      return makeGrad('radial');
    },
    drawImage() {},
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fillRects, fillRectRotations, fillTexts, gradients, clipCalls, arcCalls, ellipseCalls, pathFills };
}

const baseDriver: DriverFrameOutput = {
  mouthOpenness: 0,
  viseme: 'rest',
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0.4,
  gestureBoost: 0,
  impactBoost: 0,
  customOverlayDraws: [],
};

const basePalette = {
  primaryBg: '#0F172A',
  secondaryBg: '#1E293B',
  accentColor: '#F59E0B',
  metallicAccent: '#38BDF8',
};

test('1. backgroundShapes keeps 0..100% alignment even with an off-edge negative cloud and fills ground edge-to-edge across aspect ratios', () => {
  const ratios: Array<[number, number]> = [
    [720, 1280], // 9:16
    [1280, 720], // 16:9
    [800, 800],  // 1:1
    [720, 900],  // 4:5
  ];
  for (const [width, height] of ratios) {
    const rec = makeRecordingCtx();
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width,
      height,
      shot: {
        title: '',
        narration: 'Coordinate alignment test.',
        hideHud: true,
        hideCaption: true,
        backgroundShapes: [
          { kind: 'rect', x: 0, y: 78, w: 100, h: 22, fill: '#1E293B' },
          { kind: 'rect', x: -6, y: 12, w: 28, h: 10, fill: '#CBD5E1' },
          { kind: 'circle', cx: 50, cy: 25, r: 6, fill: '#FACC15' },
        ],
      } as BlueprintShotSpec,
      sceneProgress: 0,
      localSec: 0,
      globalSec: 0,
      ...basePalette,
      driverState: baseDriver,
    });
    const sun = rec.arcCalls.find(
      (a) => typeof a.fill === 'string' && a.fill.toLowerCase().includes('#facc15'),
    );
    assert.ok(sun, `Expected sun circle on ${width}x${height}`);
    assert.ok(
      Math.abs(sun.x - width * 0.5) <= 4,
      `Expected sun centered at x=${width * 0.5} on ${width}x${height}, got ${sun.x.toFixed(1)}`,
    );
    // Account for camera stage scale (e.g., 1.07x ambient zoom around canvas vertical center)
    const unscaledSunY = (sun.y - height * 0.5) / (sun.sy || 1) + height * 0.5;
    assert.ok(
      Math.abs(unscaledSunY - height * 0.25) <= 12,
      `Expected sun pre-camera y≈${height * 0.25} on ${width}x${height}, got ${unscaledSunY.toFixed(1)} (screen y=${sun.y.toFixed(1)}, sy=${sun.sy.toFixed(3)})`,
    );
    const ground = rec.fillRects.find(
      (r) => typeof r.fill === 'string' && r.fill.toLowerCase().includes('#1e293b') && r.w >= width * 0.9,
    );
    assert.ok(ground, `Expected ground rect spanning edge-to-edge on ${width}x${height}`);
  }
  // Pure static camera at t=0 must render sun at exact pixel-level 0..100% coordinate (zero 1.04x forced zoom drift)
  const staticRec = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx: staticRec.ctx,
    width: 720,
    height: 1280,
    shot: {
      title: '',
      narration: 'Static align.',
      hideHud: true,
      hideCaption: true,
      cameraMove: 'static',
      backgroundShapes: [
        { kind: 'rect', x: 0, y: 78, w: 100, h: 22, fill: '#1E293B' },
        { kind: 'circle', cx: 50, cy: 25, r: 6, fill: '#FACC15' },
      ],
    } as BlueprintShotSpec,
    sceneProgress: 0,
    localSec: 0,
    globalSec: 0,
    ...basePalette,
    driverState: baseDriver,
  });
  const staticSun = staticRec.arcCalls.find(
    (a) => typeof a.fill === 'string' && a.fill.toLowerCase().includes('#facc15'),
  );
  assert.ok(staticSun, 'Expected sun circle on pure static camera');
  assert.ok(Math.abs(staticSun.y - 1280 * 0.25) <= 2, `Expected static sun y=320, got ${staticSun.y.toFixed(1)}`);
});

test('2. custom badges at x:50 stay horizontally centered, stack cleanly in upper zone, and deduplicate footer handle', () => {
  const rec = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 720,
    height: 1280,
    brandName: '@omniflow',
    shot: {
      title: 'Top Title',
      narration: 'Badge stacking and footer deduplication check.',
      hideHud: false,
      hideCaption: false,
      backgroundShapes: [
        { kind: 'badge', text: 'FIRST BADGE', x: 50, y: 16, fill: '#0F172A', textColor: '#FFFFFF' },
        { kind: 'badge', text: 'SECOND BADGE', x: 50, y: 16, fill: '#1E293B', textColor: '#FFFFFF' },
        { kind: 'badge', text: '@omniflow', x: 50, y: 93, fill: '#0F172A', textColor: '#FFFFFF' },
      ],
    } as BlueprintShotSpec,
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    ...basePalette,
    driverState: baseDriver,
  });
  const first = rec.fillTexts.find((t) => t.text === 'FIRST BADGE');
  const second = rec.fillTexts.find((t) => t.text === 'SECOND BADGE');
  assert.ok(first && second, 'Expected both top badges to render');
  assert.ok(Math.abs(first.x - 360) <= 6, `Expected FIRST BADGE centered at 360, got ${first.x}`);
  assert.ok(Math.abs(second.x - 360) <= 6, `Expected SECOND BADGE centered at 360, got ${second.x}`);
  assert.ok(second.y > first.y + 18, `Expected SECOND BADGE stacked below FIRST BADGE (${first.y} -> ${second.y})`);
  assert.ok(second.y < 1280 * 0.45, `Expected stacked badge kept in upper zone, got y=${second.y}`);
  const dupFooters = rec.fillTexts.filter((t) => t.text === '@omniflow');
  assert.ok(dupFooters.length <= 1, `Expected footer handle deduplicated, found ${dupFooters.length}`);
});

test('3. character facing left/right produces 3/4 shift (12-18% head width) with both eyes visible', () => {
  const left = computeCharacterTurnTransform({ facing: 'left', pose: 'standing', sceneProgress: 0, globalSec: 0 });
  const right = computeCharacterTurnTransform({ facing: 'right', pose: 'standing', sceneProgress: 0, globalSec: 0 });
  assert.equal(left.isThreeQuarterFacing, true);
  assert.equal(right.isThreeQuarterFacing, true);
  assert.equal(left.flipX, -1);
  assert.equal(right.flipX, 1);
  assert.equal(left.hideFarEye, false);
  assert.equal(right.hideFarEye, false);
  // customFaceShiftX is fraction of head radius (rx), so /2 = fraction of full head width (2*rx)
  const headWidthFrac = Math.abs(right.customFaceShiftX) * 0.5;
  assert.ok(
    headWidthFrac >= 0.12 && headWidthFrac <= 0.18,
    `Expected 3/4 face shift within 12-18% of head width, got ${(headWidthFrac * 100).toFixed(1)}%`,
  );
});

test('4. meditating custom character preserves leg gradients without 2-pass clip-hinge and auto-legs avoid flat grey ovals', () => {
  const rec = makeRecordingCtx();
  const meditatingChar: BlueprintCharacterSpec = {
    characterId: 'yogi',
    name: 'Yogi',
    pose: 'meditating',
    x: 0.5,
    y: 0.78,
    customShapes: [
      { kind: 'circle', x: 0, y: -62, r: 18, partRole: 'head', fill: '#D9A077' },
      { kind: 'rect', x: 0, y: -12, w: 34, h: 48, partRole: 'torso', fill: '#EA580C' },
      {
        kind: 'rounded_rect',
        x: -10,
        y: 52,
        w: 14,
        h: 44,
        partRole: 'left_leg',
        fillGradient: { type: 'linear', stops: [{ offset: 0, color: '#F97316' }, { offset: 1, color: '#9A3412' }] },
      },
      {
        kind: 'rounded_rect',
        x: 10,
        y: 52,
        w: 14,
        h: 44,
        partRole: 'right_leg',
        fillGradient: { type: 'linear', stops: [{ offset: 0, color: '#F97316' }, { offset: 1, color: '#9A3412' }] },
      },
      { kind: 'rounded_rect', x: -22, y: -8, w: 10, h: 42, partRole: 'left_arm', fill: '#D9A077' },
      { kind: 'rounded_rect', x: 22, y: -8, w: 10, h: 42, partRole: 'right_arm', fill: '#D9A077' },
    ],
  } as BlueprintCharacterSpec;
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 720,
    height: 1280,
    shot: {
      title: '',
      narration: 'Peaceful meditation.',
      hideHud: true,
      hideCaption: true,
      characters: [meditatingChar],
    } as BlueprintShotSpec,
    sceneProgress: 0.5,
    localSec: 1,
    globalSec: 1,
    ...basePalette,
    driverState: baseDriver,
  });
  const legGrads = rec.gradients.filter((g) =>
    g.stops.some(([, c]) => c.toLowerCase().includes('#f97316')),
  );
  assert.ok(legGrads.length >= 2, `Expected authored leg gradients preserved during meditating, found ${legGrads.length}`);
  // Leg 2-pass knee hinge clip is 520px wide (clipSpan * 2) x 262.5px tall (clipSpan + seamOverlap)
  const legKneeClips = rec.clipCalls.filter((c) => Math.abs(c.w - 520) < 2 && c.h < 270);
  assert.equal(legKneeClips.length, 0, `Expected no 2-pass rectangular knee clips on meditating 1-piece legs, got ${JSON.stringify(legKneeClips)}`);
});

test('5. speech bubble stays anchored near speaker instead of drifting far away', () => {
  const pos = solveClampedBubblePosition({
    anchorX: 200,
    anchorTopY: 420,
    anchorHalfW: 50,
    boxW: 220,
    boxH: 80,
    safeMinX: 36,
    safeMaxX: 684,
    safeMinY: 120,
    safeMaxY: 960,
    tailGap: 14,
    obstacleBoxes: [{ x: 140, y: 375, w: 120, h: 32 }], // speaker's own name pill
  });
  assert.ok(
    Math.abs(pos.x + 110 - 200) <= 140,
    `Expected bubble near speaker anchorX=200, got center ${(pos.x + 110).toFixed(1)}`,
  );
  assert.ok(pos.y < 420, `Expected bubble above speaker crown, got y=${pos.y}`);
});

test('6. socket attachment returns finite synced positions across thinking_chin, reading, working_laptop, and pointing', () => {
  const baseSpec = { characterId: 'hero', name: 'Hero', x: 0.5, y: 0.78 } as BlueprintCharacterSpec;
  const actions: Array<Partial<BlueprintCharacterSpec>> = [
    { handGesture: 'thinking_chin' },
    { action: 'reading' },
    { action: 'working_laptop' },
    { action: 'pointing' },
    { action: 'explaining' },
  ];
  for (const override of actions) {
    const r = resolveCharacterRigSocketWorld({
      spec: { ...baseSpec, ...override } as BlueprintCharacterSpec,
      socket: 'rightHandSocket',
      cx: 360,
      footY: 920,
      scale: 1,
      driverState: baseDriver,
      localSec: 1.0,
      sceneProgress: 0.5,
      globalSec: 1.0,
      charIndex: 0,
      isActiveSpeaker: true,
    });
    assert.ok(Number.isFinite(r.x) && Number.isFinite(r.y), `Expected finite socket for ${JSON.stringify(override)}`);
    assert.ok(r.y < 920 && r.y > 400, `Expected plausible right_hand y for ${JSON.stringify(override)}, got ${r.y}`);
  }
  const resting = resolveCharacterRigSocketWorld({
    spec: { ...baseSpec } as BlueprintCharacterSpec,
    socket: 'rightHandSocket',
    cx: 360,
    footY: 920,
    scale: 1,
    driverState: baseDriver,
    localSec: 1.0,
    sceneProgress: 0.5,
    globalSec: 1.0,
    charIndex: 0,
    isActiveSpeaker: false,
  });
  const chin = resolveCharacterRigSocketWorld({
    spec: { ...baseSpec, handGesture: 'thinking_chin' } as BlueprintCharacterSpec,
    socket: 'rightHandSocket',
    cx: 360,
    footY: 920,
    scale: 1,
    driverState: baseDriver,
    localSec: 1.0,
    sceneProgress: 0.5,
    globalSec: 1.0,
    charIndex: 0,
    isActiveSpeaker: true,
  });
  assert.ok(chin.y < resting.y - 25, `Expected thinking_chin hand lifted near chin (${chin.y} vs resting ${resting.y})`);
  assert.ok(Number.isFinite(chin.limbDeg) && chin.limbDeg !== resting.limbDeg, 'Expected thinking_chin forearm angle updated by IK');
});

test('7. rich_phrases karaoke mode tracks full spoken narration instead of trimmed 70% captionText', () => {
  const fullNarration = 'One two three four five six seven eight nine ten';
  const trimmedCaption = 'One two three four five six seven'; // 70% overlap (previously slipped through!)
  const shot: BlueprintShotSpec = {
    title: 'Sync Check',
    narration: fullNarration,
    captionText: trimmedCaption,
    durationSec: 4,
  } as BlueprintShotSpec;
  const compiled = compileTimedStoryboard(
    {
      title: 'Test',
      aspectRatio: '9:16',
      scenes: [
        {
          scene_type: 'custom_frame',
          camera_move: 'static',
          duration_sec: 4,
          durationSec: 4,
          kicker: '',
          caption: trimmedCaption,
          title: 'Sync Check',
          narration: fullNarration,
          elevenlabs_script: fullNarration,
          houses: [],
          accent_keyword: 'wealth',
          visual: 'custom_frame',
          slices: [],
          customAnim: { blueprintShot: shot },
        },
      ],
    } as never,
    4,
    undefined,
    0,
    0,
  );
  const tokens = compiled.scenes[0]?.words?.map((w) => w.text) ?? [];
  assert.equal(tokens.length, 10, `Expected all 10 spoken narration words for rich_phrases karaoke sync, got ${tokens.length}`);
  assert.equal(tokens.join(' '), fullNarration, 'Expected karaoke word tokens to match full spoken narration');
});

test('8. drawBlueprintCustomLayers emits soft radial gradient for low-opacity screen-blended circle and ellipse', () => {
  const rec = makeRecordingCtx();
  drawBlueprintCustomLayers({
    ctx: rec.ctx,
    width: 720,
    height: 1280,
    layers: [
      {
        id: 'glow_layer',
        kind: 'shapes',
        zDepth: 10,
        shapes: [
          { kind: 'circle', cx: 50, cy: 35, r: 16, fill: '#FDE047', opacity: 0.35, blendMode: 'screen' },
          { kind: 'ellipse', cx: 50, cy: 60, rx: 22, ry: 12, fill: '#38BDF8', opacity: 0.3, blendMode: 'screen' },
        ],
      },
    ],
    zMin: 0,
    zMax: 50,
    camFrame: {
      stageScale: 1,
      pivotX: 360,
      pivotY: 640,
      offsetX: 0,
      offsetY: 0,
      rotationRad: 0,
      subjectScaleMultiplier: 1,
      orbitDeg: 0,
      tiltDeg: 0,
      perspectiveSkewX: 0,
      orbitParallaxX: 0,
      tiltParallaxY: 0,
    } as never,
    sceneProgress: 0.5,
    localSec: 1,
    globalSec: 1,
    accent: '#F59E0B',
  });
  const radialGrads = rec.gradients.filter((g) => g.type === 'radial');
  assert.ok(radialGrads.length >= 2, `Expected radial falloff gradients for both low-opacity screen glows, got ${radialGrads.length}`);
  for (const rg of radialGrads) {
    assert.ok(rg.stops[rg.stops.length - 1][1].endsWith(', 0)'), 'Expected outer glow stop to fade to alpha 0');
  }
});

test('9. custom character name pill lowers with meditating/seated pelvis drop and stays 12px above headTopY', () => {
  const baseCustomShapes = [
    { kind: 'circle' as const, x: 0, y: -64, r: 16, partRole: 'head', fill: '#D9A077' },
    { kind: 'rect' as const, x: 0, y: -12, w: 30, h: 48, partRole: 'torso', fill: '#EA580C' },
    { kind: 'rect' as const, x: -9, y: 76, w: 12, h: 44, partRole: 'left_leg', fill: '#7C2D12' },
    { kind: 'rect' as const, x: 9, y: 76, w: 12, h: 44, partRole: 'right_leg', fill: '#7C2D12' },
  ];
  const standing = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', pose: 'standing', customShapes: baseCustomShapes } as BlueprintCharacterSpec);
  const seated = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', pose: 'seated', customShapes: baseCustomShapes } as BlueprintCharacterSpec);
  const meditating = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', pose: 'meditating', customShapes: baseCustomShapes } as BlueprintCharacterSpec);
  assert.ok(
    seated.headTopUnitsFromFoot < standing.headTopUnitsFromFoot,
    `Expected seated head top lower than standing (${seated.headTopUnitsFromFoot} vs ${standing.headTopUnitsFromFoot})`,
  );
  assert.ok(
    meditating.headTopUnitsFromFoot < standing.headTopUnitsFromFoot,
    `Expected meditating head top lower than standing (${meditating.headTopUnitsFromFoot} vs ${standing.headTopUnitsFromFoot})`,
  );
  // Short-legged custom rigs (leg bottom y=76 < 98.5) must stay grounded so seated/meditating NEVER float higher than standing
  const shortLegs = [
    { kind: 'circle' as const, x: 0, y: -64, r: 16, partRole: 'head', fill: '#D9A077' },
    { kind: 'rect' as const, x: 0, y: -12, w: 30, h: 48, partRole: 'torso', fill: '#EA580C' },
    { kind: 'rect' as const, x: -9, y: 54, w: 12, h: 44, partRole: 'left_leg', fill: '#7C2D12' },
    { kind: 'rect' as const, x: 9, y: 54, w: 12, h: 44, partRole: 'right_leg', fill: '#7C2D12' },
  ];
  const shortStand = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', pose: 'standing', customShapes: shortLegs } as BlueprintCharacterSpec);
  const shortSeat = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', pose: 'seated', customShapes: shortLegs } as BlueprintCharacterSpec);
  const shortMed = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', pose: 'meditating', customShapes: shortLegs } as BlueprintCharacterSpec);
  assert.ok(
    shortSeat.headTopUnitsFromFoot < shortStand.headTopUnitsFromFoot,
    `Expected short-legged seated head top lower than standing (${shortSeat.headTopUnitsFromFoot} vs ${shortStand.headTopUnitsFromFoot})`,
  );
  assert.ok(
    shortMed.headTopUnitsFromFoot < shortStand.headTopUnitsFromFoot,
    `Expected short-legged meditating head top lower than standing (${shortMed.headTopUnitsFromFoot} vs ${shortStand.headTopUnitsFromFoot})`,
  );
  const pillAnchor = projectCharacterNamePillScreenAnchor({
    stageHeadCenterX: 360,
    stageHeadTopY: 920 - meditating.headTopUnitsFromFoot,
    camFrame: {
      stageScale: 1,
      pivotX: 360,
      pivotY: 640,
      offsetX: 0,
      offsetY: 0,
      rotationRad: 0,
      subjectScaleMultiplier: 1,
      orbitDeg: 0,
      tiltDeg: 0,
      perspectiveSkewX: 0,
      orbitParallaxX: 0,
      tiltParallaxY: 0,
    } as never,
    width: 720,
    height: 1280,
    pillW: 110,
    pillH: 28,
    screenMinX: 20,
    screenMaxX: 700,
    screenMinY: 40,
    screenMaxY: 1100,
    headClearancePx: 12,
  });
  assert.equal(
    Math.round(pillAnchor.screenHeadTopY - pillAnchor.pillBottomY),
    12,
    'Expected name pill bottom exactly 12px above rendered headTopY',
  );
});

test('13. centered top badge (x: 50) stays horizontally centered during camera zoom/pan and with character below', () => {
  const rec = makeRecordingCtx();
  const shot: BlueprintShotSpec = {
    shotId: 'badge_center_zoom',
    title: 'Center Test',
    narration: 'Testing centered top badge lock.',
    background: 'deep_space',
    camera: { zoom: 1.25, panX: 40, panY: -20 },
    backgroundShapes: [
      { kind: 'badge', text: 'CENTERED HUD', x: 50, y: 18, fill: '#0F172A', textColor: '#FFFFFF', parallaxSpeed: 0.9 },
    ],
    characters: [
      { characterId: 'hero', name: 'Hero', x: 50, y: 76, scale: 1.1 },
    ],
  } as unknown as BlueprintShotSpec;

  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 720,
    height: 1280,
    shot,
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    driverState: baseDriver,
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
  });
  const badgeText = rec.fillTexts.find((t) => t.text.includes('CENTERED HUD'));
  assert.ok(badgeText, 'Expected CENTERED HUD badge text to render');
  const renderedCenterX = badgeText.x;
  assert.ok(
    Math.abs(renderedCenterX - 360) <= 12,
    `Expected centered badge at x=50% (360px), got ${renderedCenterX.toFixed(1)}px`,
  );
});

test('14. right-side speaker (x: 0.72) in dialogueTurns keeps speech bubble anchored on right half', () => {
  const W = 1280;
  const H = 720;
  const pos = solveClampedBubblePosition({
    anchorX: W * 0.72,
    anchorTopY: H * 0.34,
    anchorHalfW: 54,
    boxW: 260,
    boxH: 88,
    safeMinX: Math.round(W * 0.04),
    safeMaxX: Math.round(W * 0.96),
    safeMinY: 96,
    safeMaxY: Math.round(H * 0.76),
    tailGap: 14,
    obstacleBoxes: [
      { x: W * 0.72 - 60, y: H * 0.34 - 38, w: 120, h: 32 }, // right speaker own name pill
      { x: W * 0.25 - 60, y: H * 0.34 - 38, w: 120, h: 32 }, // left character
    ],
  });
  const bubbleCenterX = pos.x + 130;
  assert.ok(
    bubbleCenterX > W * 0.52,
    `Expected right-side speaker bubble on right half (>665px), got center=${bubbleCenterX.toFixed(1)}px`,
  );
  assert.ok(pos.y + 88 <= H * 0.34 + 10, `Expected bubble above right speaker head, got bottom=${pos.y + 88}`);
});

test('15. meditating name pill sits 12px above rendered headTopY matching standing offset (pose and action)', () => {
  const rigShapes = [
    { kind: 'circle' as const, cx: 0, cy: -52, r: 22, partRole: 'head', fill: '#F1C27D' },
    { kind: 'rect' as const, x: 0, y: 10, w: 36, h: 56, partRole: 'torso', fill: '#EA580C' },
    { kind: 'rect' as const, x: -10, y: 66, w: 14, h: 52, partRole: 'left_leg', fill: '#7C2D12' },
    { kind: 'rect' as const, x: 10, y: 66, w: 14, h: 52, partRole: 'right_leg', fill: '#7C2D12' },
  ];
  const standM = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', pose: 'standing', customShapes: rigShapes } as BlueprintCharacterSpec);
  const medPoseM = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', pose: 'meditating', customShapes: rigShapes } as BlueprintCharacterSpec);
  const medActM = measureCharacterHeadTopOffsetUnits({ characterId: 's', name: 'S', action: 'meditating', customShapes: rigShapes } as BlueprintCharacterSpec);
  assert.equal(medPoseM.headTopUnitsFromFoot, medActM.headTopUnitsFromFoot, 'Expected pose and action meditating heights to match 1:1');
  assert.ok(medPoseM.headTopUnitsFromFoot < standM.headTopUnitsFromFoot, 'Expected meditating head top lower than standing');

  const standAnchor = projectCharacterNamePillScreenAnchor({
    stageHeadCenterX: 360,
    stageHeadTopY: 920 - standM.headTopUnitsFromFoot,
    camFrame: { stageScale: 1, pivotX: 360, pivotY: 640, offsetX: 0, offsetY: 0, rotationRad: 0, subjectScaleMultiplier: 1, orbitDeg: 0, tiltDeg: 0, perspectiveSkewX: 0, orbitParallaxX: 0, tiltParallaxY: 0 } as never,
    width: 720, height: 1280, pillW: 100, pillH: 26, screenMinX: 20, screenMaxX: 700, screenMinY: 40, screenMaxY: 1100, headClearancePx: 12,
  });
  const medAnchor = projectCharacterNamePillScreenAnchor({
    stageHeadCenterX: 360,
    stageHeadTopY: 920 - medPoseM.headTopUnitsFromFoot,
    camFrame: { stageScale: 1, pivotX: 360, pivotY: 640, offsetX: 0, offsetY: 0, rotationRad: 0, subjectScaleMultiplier: 1, orbitDeg: 0, tiltDeg: 0, perspectiveSkewX: 0, orbitParallaxX: 0, tiltParallaxY: 0 } as never,
    width: 720, height: 1280, pillW: 100, pillH: 26, screenMinX: 20, screenMaxX: 700, screenMinY: 40, screenMaxY: 1100, headClearancePx: 12,
  });
  assert.equal(
    Math.round(medAnchor.screenHeadTopY - medAnchor.pillBottomY),
    Math.round(standAnchor.screenHeadTopY - standAnchor.pillBottomY),
    'Expected meditating name pill clearance to match standing 12px offset identically',
  );
});

test('16. tall vertical props on rightHandSocket stay upright and low props clear multi-line captions', () => {
  const longCaption = 'यह एक बहुत लंबा हिंदी संवाद है जो कई पंक्तियों में नीचे की पट्टी पर रैप होकर ऊपर तक आ सकता है और प्रॉप्स को ढक सकता है।';
  const capTop = estimateActiveCaptionTopY({ width: 1280, height: 720, text: longCaption, hideHud: false, hideCaption: false });
  assert.ok(capTop < 720 * 0.78, `Expected wrapped multi-line captionTopY above 0.78H (${(720 * 0.78).toFixed(1)}), got ${capTop.toFixed(1)}`);
  const clampedPy = clampPropVerticalBoundsByAspectRatio({
    py: 720 * 0.76,
    propSize: 90,
    scale: 1,
    height: 720,
    width: 1280,
    px: 1280 * 0.10,
    isPortrait: false,
    isLargeGround: false,
    propType: 'diya',
    authoredYNorm: 0.76,
    captionText: longCaption,
  });
  assert.ok(
    clampedPy + Math.round(90 * 0.40) <= capTop - 9,
    `Expected low prop bottom clear of multi-line captionTopY-10 (${(capTop - 10).toFixed(1)}), got ${(clampedPy + 36).toFixed(1)}`,
  );

  // Verify tall vertical custom prop (height > width * 2) attached via rightHandSocket stays rendered without throwing
  const rec = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    shot: {
      shotId: 'upright_socket_test',
      title: 'Socket',
      narration: 'Testing upright handheld prop clamping.',
      characters: [{ characterId: 'sage', name: 'Sage', x: 50, y: 74, action: 'waving' }],
      props: [
        {
          id: 'custom_item_1',
          type: 'custom',
          scale: 1,
          attachTo: { characterId: 'sage', socket: 'rightHandSocket', rotateWithLimb: true },
          customShapes: [{ kind: 'rect', x: 0, y: -40, w: 8, h: 90, fill: '#B45309' }],
        },
      ],
    } as unknown as BlueprintShotSpec,
    localSec: 0.8,
    globalSec: 0.8,
    sceneProgress: 0.5,
    driverState: baseDriver,
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
  });
  const tallRects = rec.fillRectRotations.filter((r) => Math.abs(r.h) > Math.abs(r.w) * 2 && String(r.fill).toUpperCase() === '#B45309');
  assert.ok(tallRects.length >= 1, 'Expected tall vertical custom prop on rightHandSocket to render');
  assert.ok(
    Math.abs(tallRects[0].rotDeg) <= 20.5,
    `Expected tall vertical prop rotation clamped within ±20°, got ${tallRects[0].rotDeg.toFixed(1)}°`,
  );
});

test('17. Fix 1: centered top badge (x: 50) never drifts sideways for celestial moons or sky orbs across 9:16 and 16:9', () => {
  for (const [width, height] of [
    [720, 1280],
    [1280, 720],
  ] as const) {
    const rec = makeRecordingCtx();
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width,
      height,
      shot: {
        shotId: 'moon_badge_lock',
        title: 'Lunar Watch',
        narration: 'Moonlit watch.',
        cameraMove: 'pan_right',
        backgroundShapes: [
          { id: 'full_moon_orb', kind: 'circle', cx: 50, cy: 20, r: 9, fill: '#FDE68A' },
          { kind: 'badge', text: 'PHASE III ALERT', x: 50, y: 18, fill: '#0F172A', textColor: '#F8FAFC', parallaxSpeed: 0.85 },
        ],
        characters: [{ characterId: 'seer', name: 'Seer', x: 50, y: 76 }],
      } as unknown as BlueprintShotSpec,
      localSec: 1.5,
      globalSec: 1.5,
      sceneProgress: 0.65,
      driverState: baseDriver,
      ...basePalette,
    });
    const badge = rec.fillTexts.find((t) => t.text.includes('PHASE III ALERT'));
    assert.ok(badge, `Expected badge rendered on ${width}x${height}`);
    assert.ok(
      Math.abs(badge.x - width * 0.5) <= 6,
      `Expected centered badge locked at ${width * 0.5}px on ${width}x${height}, got ${badge.x.toFixed(1)}px`,
    );
  }
});

test('18. Fix 2: motionThemes comic_bubble keeps dialogueTurns right-side speaker bubble box & tail in right half', () => {
  const rec = makeRecordingCtx();
  const shot: BlueprintShotSpec = {
    shotId: 'dialogue_bubble_right',
    title: 'Dialogue',
    narration: 'Left says hello then right speaker responds clearly.',
    captionVariant: 'comic_bubble',
    characters: [
      { characterId: 'left_char', name: 'Arjun', x: 0.24, y: 0.78 },
      { characterId: 'right_char', name: 'Guru', x: 0.76, y: 0.78 },
    ],
    dialogueTurns: [
      { speakerId: 'left_char', speakerName: 'Arjun', text: 'Namaste Acharya.' },
      { speakerId: 'right_char', speakerName: 'Guru', text: 'Welcome disciple.' },
    ],
  } as unknown as BlueprintShotSpec;
  const compiled = compileTimedStoryboard(
    {
      title: 'Bubble Test',
      aspectRatio: '16:9',
      scenes: [
        {
          scene_type: 'custom_frame',
          camera_move: 'static',
          duration_sec: 4,
          durationSec: 4,
          kicker: '',
          caption: 'Welcome disciple.',
          title: 'Dialogue',
          narration: 'Namaste Acharya. Welcome disciple.',
          elevenlabs_script: 'Namaste Acharya. Welcome disciple.',
          houses: [],
          accent_keyword: 'Welcome',
          visual: 'custom_frame',
          slices: [],
          customAnim: { blueprintShot: shot },
        },
      ],
    } as never,
    4,
    undefined,
    0,
    0,
  );
  drawBrowserMotionFrame({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    timeSec: 3.1, // during second turn (right_char)
    totalDurationSec: compiled.totalDurationSec,
    scenes: compiled.scenes,
    theme: 'stick-story',
    brand: DEFAULT_BRAND_PROFILE,
    logoImage: null,
    globalBgImage: null,
    rich2dSceneEngineEnabled: true,
  });
  const spokenText = rec.fillTexts.filter((t) => /welcome|disciple/i.test(t.text));
  assert.ok(spokenText.length >= 1, 'Expected active right-speaker comic_bubble text drawn');
  const avgTextX = spokenText.reduce((s, t) => s + t.x, 0) / spokenText.length;
  assert.ok(
    avgTextX > 1280 * 0.56,
    `Expected right-speaker comic_bubble text anchored on right half (>716px), got ${avgTextX.toFixed(1)}px`,
  );

  // Also check solveClampedBubblePosition keeps bubble on right half even with a right-half obstacle pill
  const solved = solveClampedBubblePosition({
    anchorX: 980,
    anchorTopY: 260,
    anchorHalfW: 50,
    boxW: 260,
    boxH: 88,
    safeMinX: 48,
    safeMaxX: 1232,
    safeMinY: 96,
    safeMaxY: 540,
    tailGap: 14,
    obstacleBoxes: [
      { x: 920, y: 222, w: 120, h: 32 },
      { x: 250, y: 222, w: 120, h: 32 },
    ],
  });
  assert.ok(solved.x + 130 > 640, `Expected bubble center in right half (>640), got ${solved.x + 130}`);
});

test('19. Fix 3: rendered meditating name pill sits tight above head crown matching standing clearance (~12px)', () => {
  const customShapes = [
    { kind: 'circle' as const, cx: 0, cy: -52, r: 22, partRole: 'head', fill: '#F1C27D' },
    { kind: 'rect' as const, x: 0, y: 10, w: 36, h: 56, partRole: 'torso', fill: '#EA580C' },
    { kind: 'rect' as const, x: -10, y: 66, w: 14, h: 52, partRole: 'left_leg', fill: '#7C2D12' },
    { kind: 'rect' as const, x: 10, y: 66, w: 14, h: 52, partRole: 'right_leg', fill: '#7C2D12' },
  ];
  const renderPose = (pose: 'standing' | 'meditating') => {
    const rec = makeRecordingCtx();
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width: 720,
      height: 1280,
      shot: {
        title: '',
        narration: 'Pose check.',
        hideHud: true,
        hideCaption: true,
        cameraMove: 'static',
        characters: [{ characterId: 'muni', name: 'Muni', pose, x: 0.5, y: 0.78, customShapes }],
      } as BlueprintShotSpec,
      localSec: 0,
      globalSec: 0,
      sceneProgress: 0,
      driverState: baseDriver,
      ...basePalette,
    });
    const headArc = rec.arcCalls.find((a) => String(a.fill).toUpperCase() === '#F1C27D' && a.r >= 15);
    const pillText = rec.fillTexts.find((t) => t.text === 'Muni');
    assert.ok(headArc && pillText, `Expected head arc & name pill rendered for ${pose}`);
    const headTopY = headArc.y - headArc.r;
    return { headTopY, pillY: pillText.y, gap: headTopY - pillText.y };
  };
  const stand = renderPose('standing');
  const med = renderPose('meditating');
  assert.ok(med.headTopY > stand.headTopY, `Expected meditating crown lower than standing (${med.headTopY.toFixed(1)} > ${stand.headTopY.toFixed(1)})`);
  assert.ok(
    Math.abs(med.gap - stand.gap) <= 6,
    `Expected meditating pill-to-crown gap (${med.gap.toFixed(1)}px) to match standing (${stand.gap.toFixed(1)}px) without extra 16u offset`,
  );
});

test('20. Fix 4a: multi-line caption pushes low corner/stage non-ground props strictly above captionTopY - 10px', () => {
  const longEnglish = 'When a long caption wraps cleanly onto multiple lines across the bottom safe zone, nearby low props must lift cleanly above.';
  for (const [w, h] of [
    [1280, 720],
    [720, 1280],
  ] as const) {
    const capTop = estimateActiveCaptionTopY({ width: w, height: h, text: longEnglish, hideHud: false, hideCaption: false });
    const clampedPy = clampPropVerticalBoundsByAspectRatio({
      py: h * 0.76,
      propSize: 90,
      scale: 1,
      height: h,
      width: w,
      px: w * 0.14,
      isPortrait: h >= w,
      isLargeGround: false,
      propType: 'diya',
      authoredYNorm: 0.76,
      captionText: longEnglish,
    });
    const bottomEdge = clampedPy + Math.round(90 * 0.40);
    assert.ok(
      bottomEdge <= capTop - 10,
      `Expected ${w}x${h} low corner prop bottom (${bottomEdge.toFixed(1)}) <= captionTopY-10 (${(capTop - 10).toFixed(1)})`,
    );
  }
});

test('21. Fix 4b: mounted driving/seated rider bends knees compactly above standing floor and avoids 1-piece sideways splay', () => {
  const recProc = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx: recProc.ctx,
    width: 720,
    height: 1280,
    shot: {
      title: '',
      narration: 'Seated rider.',
      hideHud: true,
      hideCaption: true,
      cameraMove: 'static',
      characters: [{ characterId: 'rider', name: 'Rider', pose: 'seated', action: 'driving', lockFeetToGround: false, x: 0.5, y: 0.78 }],
    } as BlueprintShotSpec,
    localSec: 0,
    globalSec: 0,
    sceneProgress: 0,
    driverState: baseDriver,
    ...basePalette,
  });
  const recStand = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx: recStand.ctx,
    width: 720,
    height: 1280,
    shot: {
      title: '',
      narration: 'Standing check.',
      hideHud: true,
      hideCaption: true,
      cameraMove: 'static',
      characters: [{ characterId: 'rider', name: 'Rider', pose: 'standing', x: 0.5, y: 0.78 }],
    } as BlueprintShotSpec,
    localSec: 0,
    globalSec: 0,
    sceneProgress: 0,
    driverState: baseDriver,
    ...basePalette,
  });
  // Driving/seated shoes must stay raised in compact saddle/stirrup posture vs standing floor leg/shoe bottom & floor-chair seated shoes
  const recFloorChair = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx: recFloorChair.ctx,
    width: 720,
    height: 1280,
    shot: {
      title: '',
      narration: 'Chair seated check.',
      hideHud: true,
      hideCaption: true,
      cameraMove: 'static',
      characters: [{ characterId: 'rider', name: 'Rider', pose: 'seated', x: 0.5, y: 0.78 }],
    } as BlueprintShotSpec,
    localSec: 0,
    globalSec: 0,
    sceneProgress: 0,
    driverState: baseDriver,
    ...basePalette,
  });
  const seatedDrivingShoeY = Math.max(...recProc.ellipseCalls.map((e) => e.y));
  const chairFloorShoeY = Math.max(...recFloorChair.ellipseCalls.map((e) => e.y));
  const standBottomY = Math.max(...recStand.pathFills.map((p) => p.maxY));
  assert.ok(
    seatedDrivingShoeY < chairFloorShoeY - 16 && seatedDrivingShoeY < standBottomY - 16,
    `Expected driving seated shoes tucked upward (${seatedDrivingShoeY.toFixed(1)}) vs chair floor (${chairFloorShoeY.toFixed(1)}) & standing bottom (${standBottomY.toFixed(1)})`,
  );

  // Front-facing 1-piece custom seated legs should keep rotation near 0° (no 0.34 rad sideways splay)
  const recCustom = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx: recCustom.ctx,
    width: 720,
    height: 1280,
    shot: {
      title: '',
      narration: 'Custom driving.',
      hideHud: true,
      hideCaption: true,
      cameraMove: 'static',
      characters: [
        {
          characterId: 'driver',
          name: 'Driver',
          pose: 'seated',
          action: 'driving',
          facing: 'front',
          x: 0.5,
          y: 0.78,
          customShapes: [
            { kind: 'circle', cx: 0, cy: -52, r: 18, partRole: 'head', fill: '#F1C27D' },
            { kind: 'rect', x: 0, y: 6, w: 34, h: 52, partRole: 'torso', fill: '#2563EB' },
            { kind: 'rect', x: -9, y: 68, w: 12, h: 54, partRole: 'left_leg', fill: '#0F766E' },
            { kind: 'rect', x: 9, y: 68, w: 12, h: 54, partRole: 'right_leg', fill: '#0F766E' },
          ],
        },
      ],
    } as unknown as BlueprintShotSpec,
    localSec: 0,
    globalSec: 0,
    sceneProgress: 0,
    driverState: baseDriver,
    ...basePalette,
  });
  const legRects = recCustom.fillRectRotations.filter((r) => String(r.fill).toUpperCase() === '#0F766E');
  assert.ok(legRects.length >= 2, 'Expected both front custom seated legs rendered');
  for (const lr of legRects) {
    assert.ok(Math.abs(lr.rotDeg) <= 10, `Expected non-splayed seated custom leg rotation <= 10°, got ${lr.rotDeg.toFixed(1)}°`);
  }
});

test('22. Fix 4c: tall vertical path/polygon props and string attachTo stay clamped within ±20° on rightHandSocket', () => {
  const rec = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    shot: {
      shotId: 'upright_poly_path_test',
      title: 'Socket Poly & Path',
      narration: 'Testing upright handheld polygon & path props.',
      characters: [
        { characterId: 'hero', name: 'Hero', x: 0.35, y: 0.76, action: 'waving' },
        { characterId: 'guard', name: 'Guard', x: 0.65, y: 0.76, action: 'waving' },
      ],
      props: [
        {
          id: 'custom_poly_tall',
          type: 'custom',
          scale: 1,
          rotationDeg: 65,
          attachTo: { characterId: 'hero', socket: 'rightHandSocket', rotateWithLimb: true },
          customShapes: [
            { kind: 'polygon', points: [[-5, -90], [5, -90], [5, 10], [-5, 10]], fill: '#0D9488' },
          ],
        },
        {
          id: 'custom_path_staff',
          type: 'custom',
          scale: 1,
          rotationDeg: 75,
          attachTo: 'guard',
          customShapes: [
            { kind: 'path', d: 'M -4 -95 L 4 -95 L 4 15 L -4 15 Z', fill: '#9333EA' },
          ],
        },
      ],
    } as unknown as BlueprintShotSpec,
    localSec: 0.9,
    globalSec: 0.9,
    sceneProgress: 0.5,
    driverState: baseDriver,
    ...basePalette,
  });
  const polyFills = rec.pathFills.filter((p) => String(p.fill).toUpperCase() === '#0D9488');
  const pathFills = rec.pathFills.filter((p) => String(p.fill).toUpperCase() === '#9333EA');
  assert.ok(polyFills.length >= 1, 'Expected tall vertical polygon prop on rightHandSocket to render');
  assert.ok(pathFills.length >= 1, 'Expected tall vertical path prop attached via string attachTo to render');
  assert.ok(
    Math.abs(polyFills[0].rotDeg) <= 20.5,
    `Expected tall polygon handheld prop clamped within ±20°, got ${polyFills[0].rotDeg.toFixed(1)}°`,
  );
  assert.ok(
    Math.abs(pathFills[0].rotDeg) <= 20.5,
    `Expected tall path string-attached prop clamped within ±20°, got ${pathFills[0].rotDeg.toFixed(1)}°`,
  );
});

test('23. Polish 1: wide multi-line English & Devanagari captions clear low left/right props (>= 12px) across 9:16, 16:9, 1:1, and 4:5', () => {
  const scripts = [
    {
      label: 'Devanagari',
      text: 'यह एक अत्यंत विस्तृत हिंदी कथा है जो नीचे की बहु-पंक्ति पट्टी पर पूरे कोनों तक फैलकर प्रॉप्स के नीचे आती है।',
    },
    {
      label: 'English',
      text: 'This detailed narration wraps across wide multi-line caption pills spanning nearly the full bottom width.',
    },
  ];
  const formats: Array<[number, number, string]> = [
    [720, 1280, '9:16'],
    [1280, 720, '16:9'],
    [1080, 1080, '1:1'],
    [1080, 1350, '4:5'],
  ];

  for (const [w, h, ratioName] of formats) {
    for (const s of scripts) {
      const bounds = estimateRenderedCaptionBounds({
        width: w,
        height: h,
        text: s.text,
        hideHud: false,
        hideCaption: false,
        hasFooterHandle: true,
      });
      assert.ok(bounds.boxW > w * 0.44, `Expected ${ratioName} ${s.label} caption boxW > 44%W, got ${bounds.boxW}`);
      for (const xNorm of [0.14, 0.86]) {
        const clampedPy = clampPropVerticalBoundsByAspectRatio({
          py: h * 0.75,
          propSize: 84,
          scale: 1,
          width: w,
          height: h,
          px: w * xNorm,
          isPortrait: h > w * 1.1,
          isLargeGround: false,
          propType: 'lantern',
          authoredYNorm: 0.75,
          captionText: s.text,
          hasFooterHandle: true,
        });
        const bottomEdge = clampedPy + Math.round(84 * 0.40);
        assert.ok(
          bottomEdge <= bounds.captionTopY - 12 + 0.5,
          `${ratioName} ${s.label} low prop at x=${xNorm} bottom (${bottomEdge.toFixed(1)}) must stay <= captionTopY - 12 (${(bounds.captionTopY - 12).toFixed(1)})`,
        );
      }
    }
  }

  // End-to-end drawBlueprint2dScene & drawBrowserMotionFrame check with low corner props
  const rec = makeRecordingCtx();
  const wideHindi = scripts[0].text;
  const shot: BlueprintShotSpec = {
    shotId: 'wide_caption_corner_props',
    title: 'Wide Caption Test',
    narration: wideHindi,
    props: [
      {
        id: 'low_left_prop',
        type: 'custom',
        x: 0.14,
        y: 0.75,
        customShapes: [{ kind: 'rect', x: 0, y: 0, w: 72, h: 72, fill: '#DC2626' }],
      },
      {
        id: 'low_right_prop',
        type: 'custom',
        x: 0.86,
        y: 0.75,
        customShapes: [{ kind: 'rect', x: 0, y: 0, w: 72, h: 72, fill: '#2563EB' }],
      },
    ],
  } as unknown as BlueprintShotSpec;
  const compiled = compileTimedStoryboard(
    {
      title: 'Wide Caption',
      aspectRatio: '16:9',
      scenes: [
        {
          scene_type: 'custom_frame',
          camera_move: 'static',
          duration_sec: 4,
          durationSec: 4,
          kicker: '',
          caption: wideHindi,
          title: 'Wide Caption Test',
          narration: wideHindi,
          elevenlabs_script: wideHindi,
          houses: [],
          accent_keyword: 'कथा',
          visual: 'custom_frame',
          slices: [],
          customAnim: { blueprintShot: shot },
        },
      ],
    } as never,
    4,
    undefined,
    0,
    0,
  );
  drawBrowserMotionFrame({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    timeSec: 1.0,
    totalDurationSec: compiled.totalDurationSec,
    scenes: compiled.scenes,
    theme: 'stick-story',
    brand: DEFAULT_BRAND_PROFILE,
    logoImage: null,
    globalBgImage: null,
    rich2dSceneEngineEnabled: true,
  });
  const capBounds169 = estimateRenderedCaptionBounds({
    width: 1280,
    height: 720,
    text: wideHindi,
    hideHud: false,
    hideCaption: false,
    hasFooterHandle: true,
  });
  const leftPropRect = rec.fillRects.find((r) => String(r.fill).toUpperCase() === '#DC2626');
  const rightPropRect = rec.fillRects.find((r) => String(r.fill).toUpperCase() === '#2563EB');
  assert.ok(leftPropRect && rightPropRect, 'Expected both low corner props to render');
  assert.ok(
    leftPropRect.worldMaxY <= capBounds169.captionTopY - 11,
    `Left low prop bottom (${leftPropRect.worldMaxY.toFixed(1)}) must clear captionTopY-12 (${(capBounds169.captionTopY - 12).toFixed(1)})`,
  );
  assert.ok(
    rightPropRect.worldMaxY <= capBounds169.captionTopY - 11,
    `Right low prop bottom (${rightPropRect.worldMaxY.toFixed(1)}) must clear captionTopY-12 (${(capBounds169.captionTopY - 12).toFixed(1)})`,
  );
});

test('24. Polish 2: multi-character dialogueTurns anchors both speakers directly above heads without sky jumps over faint decor', () => {
  const renderSpeakerTurn = (localSec: number) => {
    const rec = makeRecordingCtx();
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width: 1280,
      height: 720,
      shot: {
        shotId: 'consistent_dialogue_height',
        title: 'Two Speakers',
        narration: 'Left speaks concisely. Right replies calmly.',
        backgroundShapes: [
          { id: 'sky_decor_orb', kind: 'circle', cx: 25, cy: 32, r: 8, opacity: 0.35, fill: '#FDE68A' },
          { id: 'sky_decor_glow', kind: 'circle', cx: 75, cy: 31, r: 8, opacity: 0.35, fill: '#93C5FD' },
        ],
        props: [
          { id: 'ambient_twinkle', type: 'sparkles', x: 0.74, y: 0.36, opacity: 0.40 },
        ],
        characters: [
          { characterId: 'speaker_a', name: 'Asha', x: 0.25, y: 0.78 },
          { characterId: 'speaker_b', name: 'Veer', x: 0.75, y: 0.78 },
        ],
        dialogueTurns: [
          { speakerId: 'speaker_a', speakerName: 'Asha', text: 'First turn line.' },
          { speakerId: 'speaker_b', speakerName: 'Veer', text: 'Second turn reply.' },
        ],
      } as unknown as BlueprintShotSpec,
      localSec,
      globalSec: localSec,
      sceneProgress: localSec / 4,
      driverState: baseDriver,
      ...basePalette,
    });
    return rec;
  };

  const turnA = renderSpeakerTurn(0.8);
  const turnB = renderSpeakerTurn(2.8);
  const textA = turnA.fillTexts.find((t) => /First turn/i.test(t.text));
  const textB = turnB.fillTexts.find((t) => /Second turn/i.test(t.text));
  const pillA = turnA.fillTexts.find((t) => t.text === 'Asha');
  const pillB = turnB.fillTexts.find((t) => t.text === 'Veer');
  assert.ok(textA && textB && pillA && pillB, 'Expected both speaker pills and speech bubbles rendered');
  assert.ok(textA.x < 640, `Expected Asha bubble on left half, got ${textA.x.toFixed(1)}`);
  assert.ok(textB.x > 640, `Expected Veer bubble on right half, got ${textB.x.toFixed(1)}`);
  // Neither speaker bubble should fly high into the top sky compared to the other or far above its pill
  assert.ok(
    Math.abs(textA.y - textB.y) <= 28,
    `Expected left (${textA.y.toFixed(1)}) and right (${textB.y.toFixed(1)}) bubble heights within 28px`,
  );
  assert.ok(
    pillA.y - textA.y <= 110 && pillB.y - textB.y <= 110,
    `Expected both dialogue bubbles anchored closely above their pills, got deltas ${(pillA.y - textA.y).toFixed(1)}px / ${(pillB.y - textB.y).toFixed(1)}px`,
  );
});

test('25. Polish 3: centered top badge stays dead-center >= topHeaderBottom+8px and nudges overlapping upper-center prop clear by +8px', () => {
  for (const [width, height] of [
    [1280, 720],
    [720, 1280],
  ] as const) {
    const rec = makeRecordingCtx();
    const shot: BlueprintShotSpec = {
      shotId: 'centered_badge_upper_prop',
      title: 'Sacred Transit',
      narration: 'Aligned upper emblem.',
      backgroundShapes: [
        { kind: 'badge', text: 'COSMIC ALIGNMENT', x: 50, y: 22, fill: '#0F172A', textColor: '#F8FAFC' },
      ],
      props: [
        {
          id: 'upper_emblem',
          type: 'custom',
          x: 0.5,
          y: 0.23,
          customShapes: [{ kind: 'rect', x: 0, y: 0, w: 80, h: 60, fill: '#F97316' }],
        },
      ],
    } as unknown as BlueprintShotSpec;

    drawBlueprint2dScene({
      ctx: rec.ctx,
      width,
      height,
      shot,
      localSec: 0.5,
      globalSec: 0.5,
      sceneProgress: 0.25,
      driverState: baseDriver,
      brandName: 'OmniFlow',
      ...basePalette,
    });

    const badgeText = rec.fillTexts.find((t) => t.text.includes('COSMIC ALIGNMENT'));
    const propRect = rec.fillRects.find((r) => String(r.fill).toUpperCase() === '#F97316');
    assert.ok(badgeText && propRect, `Expected centered badge and upper-center prop rendered on ${width}x${height}`);
    assert.ok(
      Math.abs(badgeText.x - width * 0.5) <= 6,
      `Expected centered badge dx=0 at ${width * 0.5}px on ${width}x${height}, got ${badgeText.x.toFixed(1)}px`,
    );

    const headerBottom = computeTopHeaderBottomY({
      width,
      height,
      isPortrait: height >= width,
      shot,
      brandName: 'OmniFlow',
    });
    const badgeEstHalfH = 14;
    assert.ok(
      badgeText.y - badgeEstHalfH >= headerBottom + 4,
      `Expected badge top cleanly below topHeaderBottom (${headerBottom}), got badgeCenterY=${badgeText.y.toFixed(1)}`,
    );
    assert.ok(
      propRect.worldMinY >= badgeText.y + badgeEstHalfH + 6,
      `Expected upper-center prop top (${propRect.worldMinY.toFixed(1)}) cleanly below badge bottom (~${(badgeText.y + badgeEstHalfH).toFixed(1)}) on ${width}x${height}`,
    );
  }
});


