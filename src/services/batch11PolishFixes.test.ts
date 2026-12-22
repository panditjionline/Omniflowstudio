import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawBlueprint2dScene,
  resolveCharacterRigSocketWorld,
  type Blueprint2dRenderParams,
} from './blueprint2dSceneEngine';
import { compileTimedStoryboard } from './browserNativeMp4Engine';
import { drawBrowserMotionFrame } from './motionThemes';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import {
  normalizeBlueprint,
  stripOutOfBoundsNegativeYPolygons,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import {
  resolveBlueprintAssetLibraryShots,
  sanitizeAndNormalizeBlueprint,
  sanitizeBlueprintShotSpec,
} from './blueprintContractSanitizer';
import {
  validateAndRepairStoryboardJson,
  type BlueprintCharacterSpec,
  type BlueprintShotSpec,
} from './mp4DirectorService';
import type { DriverFrameOutput } from './animationDriverRegistry';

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
  const fillRects: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    fill: unknown;
    rotDeg: number;
  }> = [];
  const fillTexts: Array<{ text: string; x: number; y: number; font: string }> = [];
  const pathFills: Array<{
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    fill: unknown;
    rotDeg: number;
    arcRadii: number[];
    pts: Array<{ x: number; y: number }>;
  }> = [];

  type State = { tx: number; ty: number; sx: number; sy: number; rot: number; fill: unknown; alpha: number; font: string };
  const stack: State[] = [];
  let state: State = { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, fill: '#000000', alpha: 1, font: '16px sans-serif' };
  let lastRect: { x: number; y: number; w: number; h: number } | null = null;
  let curPts: Array<{ x: number; y: number }> = [];
  let curArcRadii: number[] = [];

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
    clip() {},
    fill() {
      if (lastRect) {
        const corners = [
          toWorld(lastRect.x, lastRect.y),
          toWorld(lastRect.x + lastRect.w, lastRect.y),
          toWorld(lastRect.x, lastRect.y + lastRect.h),
          toWorld(lastRect.x + lastRect.w, lastRect.y + lastRect.h),
        ];
        fillRects.push({
          x: lastRect.x,
          y: lastRect.y,
          w: lastRect.w,
          h: lastRect.h,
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
          arcRadii: [...curArcRadii],
          pts: curPts,
        });
      }
    },
    stroke() {},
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

  return { ctx, fillRects, fillTexts, pathFills };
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
    sceneProgress: 0.45,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FBBF24',
    brandName: 'Pandit Ji Online',
    ...overrides,
  };
}

test('1. rich_phrases Devanagari caption active-word highlight (e.g. "हुए,") renders a non-circular horizontal pill with proportional corner radius', () => {
  const captionText = 'न्याय की ओर संकेत करते हुए, शनिदेव ने अपना दंड उठाया।';
  const compiled = compileTimedStoryboard(
    {
      title: 'Caption Pill Check',
      aspectRatio: '9:16',
      scenes: [
        {
          scene_type: 'custom_frame',
          camera_move: 'static',
          duration_sec: 6,
          durationSec: 6,
          kicker: '',
          caption: captionText,
          title: 's04',
          narration: captionText,
          elevenlabs_script: captionText,
          houses: [],
          accent_keyword: '',
          visual: 'custom_frame',
          slices: [],
          customAnim: {
            blueprintShot: {
              shotId: 's04',
              captionText,
              captionHighlightColor: '#F97316',
              characters: [],
            },
          },
        },
      ],
    } as never,
    6,
    undefined,
    0,
    0,
  );

  // Sample across scene time to hit the short word "हुए,"
  let matchedWordPill: { w: number; h: number; r: number } | null = null;
  for (let t = 0.2; t <= 5.5; t += 0.25) {
    const rec = makeInspectCtx();
    drawBrowserMotionFrame({
      ctx: rec.ctx,
      width: 1080,
      height: 1920,
      timeSec: t,
      totalDurationSec: compiled.totalDurationSec,
      scenes: compiled.scenes,
      theme: 'stick-story',
      brand: DEFAULT_BRAND_PROFILE,
      logoImage: null,
      globalBgImage: null,
      rich2dSceneEngineEnabled: true,
    });
    const activePill = rec.pathFills.find(
      (p) =>
        p.fill === '#F97316' &&
        p.minY >= 1920 * 0.72 &&
        p.maxX - p.minX < 400 &&
        p.maxY - p.minY >= 24,
    );
    if (activePill) {
      const pw = activePill.maxX - activePill.minX;
      const ph = activePill.maxY - activePill.minY;
      const r = activePill.arcRadii[0] ?? 0;
      if (!matchedWordPill || pw < matchedWordPill.w) {
        matchedWordPill = { w: pw, h: ph, r };
      }
    }
  }

  assert.ok(matchedWordPill, 'Expected rendered active word highlight pill in rich_phrases caption');
  assert.ok(
    matchedWordPill.w > matchedWordPill.h,
    `Expected active Devanagari word highlight pill to stay wider than tall (not circular), got ${matchedWordPill.w.toFixed(1)}x${matchedWordPill.h.toFixed(1)}`,
  );
  assert.ok(
    matchedWordPill.r > 0 && matchedWordPill.r <= matchedWordPill.h * 0.28,
    `Expected non-circular corner radius (<= 0.28 * pillH = ${(matchedWordPill.h * 0.28).toFixed(1)}), got r=${matchedWordPill.r.toFixed(1)}`,
  );
});

test('2. shani_dev pointing aligns right_arm and shani_danda along one continuous limb vector while non-pointing waving stays upright', () => {
  const shaniCustomChar: BlueprintCharacterSpec = {
    characterId: 'shani_dev',
    name: 'Shani Dev',
    style: 'custom',
    x: 0.45,
    y: 0.80,
    facing: 'right',
    action: 'pointing',
    customShapes: [
      { kind: 'circle', partRole: 'head', cx: 0, cy: -56, r: 16, fill: '#1E293B' },
      { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 32, h: 48, fill: '#0F172A' },
      { kind: 'rect', partRole: 'left_arm', x: -20, y: -6, w: 10, h: 44, fill: '#334155' },
      { kind: 'rect', partRole: 'right_arm', x: 20, y: -6, w: 10, h: 44, fill: '#334155' },
      { kind: 'rect', partRole: 'left_leg', x: -10, y: 42, w: 11, h: 44, fill: '#1E293B' },
      { kind: 'rect', partRole: 'right_leg', x: 10, y: 42, w: 11, h: 44, fill: '#1E293B' },
    ],
  };

  const pointingShot: BlueprintShotSpec = {
    narration: 'Shani Dev points forward with the danda.',
    hideHud: true,
    hideCaption: true,
    characters: [shaniCustomChar],
    props: [
      {
        id: 'shani_danda',
        propId: 'shani_danda',
        type: 'custom',
        scale: 1,
        attachTo: { characterId: 'shani_dev', socket: 'rightHandSocket', rotateWithLimb: true },
        customShapes: [{ kind: 'rect', x: 0, y: -42, w: 8, h: 92, fill: '#D97706' }],
      },
    ],
  };

  const sockPoint = resolveCharacterRigSocketWorld({
    cx: 1080 * 0.45,
    footY: 1920 * 0.80,
    scale: 1.0,
    spec: shaniCustomChar,
    socket: 'rightHandSocket',
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.5,
    localSec: 1.5,
    sceneProgress: 0.45,
    charIndex: 0,
    isActiveSpeaker: true,
  });
  assert.ok(sockPoint, 'Expected rightHandSocket resolved for shani_dev');
  const expectedAlignedDeg = 90 + sockPoint.limbDeg;
  assert.ok(
    Math.abs(expectedAlignedDeg) > 22,
    `Expected pointing limb-aligned target deg (${expectedAlignedDeg.toFixed(1)}°) to tilt well past upright 20° clamp`,
  );

  const recPoint = makeInspectCtx();
  drawBlueprint2dScene(makeSceneParams(recPoint.ctx, 1080, 1920, pointingShot));
  const dandaRectPoint = recPoint.fillRects.find((r) => r.fill === '#D97706');
  assert.ok(dandaRectPoint, 'Expected shani_danda rendered in s04');
  // shani_danda customShape extends along -Y at rest (-90°), so its rendered shaft world angle is (rotDeg - 90)°
  const dandaWorldAxisDeg = dandaRectPoint.rotDeg - 90;
  const normAngleDiff = (a: number, b: number) => {
    const d = ((a - b) % 360 + 540) % 360 - 180;
    return Math.abs(d);
  };
  assert.ok(
    normAngleDiff(dandaWorldAxisDeg, expectedAlignedDeg) < 2.5,
    `Expected shani_danda world shaft axis (${dandaWorldAxisDeg.toFixed(1)}°) aligned with right_arm limb vector (${expectedAlignedDeg.toFixed(1)}°)`,
  );

  // Verify non-pointing action ('waving') still clamps tall vertical prop within ±20°
  const wavingChar: BlueprintCharacterSpec = { ...shaniCustomChar, action: 'waving' };
  const wavingShot: BlueprintShotSpec = {
    ...pointingShot,
    characters: [wavingChar],
  };
  const recWave = makeInspectCtx();
  drawBlueprint2dScene(makeSceneParams(recWave.ctx, 1080, 1920, wavingShot));
  const dandaRectWave = recWave.fillRects.find((r) => r.fill === '#D97706');
  assert.ok(dandaRectWave, 'Expected shani_danda rendered during waving');
  assert.ok(
    Math.abs(dandaRectWave.rotDeg) <= 21,
    `Expected waving prop rotDeg (${dandaRectWave.rotDeg.toFixed(1)}°) to stay upright within ±20°`,
  );
});

test('3. s05 seated rider on kaala_ghoda drops pelvis onto saddle & s07 non-crowd name pill dodges sky moon while crowdCount>=4 pills are unchanged', () => {
  const customRider: BlueprintCharacterSpec = {
    characterId: 'shani_dev',
    name: 'शनिदेव',
    style: 'custom',
    x: 0.5,
    y: 0.68,
    pose: 'seated',
    customShapes: [
      { kind: 'circle', partRole: 'head', cx: 0, cy: -56, r: 16, fill: '#1E293B' },
      { kind: 'rect', partRole: 'torso', x: 0, y: -12, w: 30, h: 48, fill: '#0F172A' },
      { kind: 'rect', partRole: 'left_leg', x: -8, y: 46, w: 10, h: 52, fill: '#334155' },
      { kind: 'rect', partRole: 'right_leg', x: 8, y: 46, w: 10, h: 52, fill: '#334155' },
    ],
  };

  const horseMountShot: BlueprintShotSpec = {
    narration: 'Riding kaala_ghoda.',
    hideHud: true,
    hideCaption: true,
    characters: [customRider],
    props: [
      {
        id: 'kaala_ghoda',
        type: 'custom',
        x: 0.5,
        y: 0.72,
        customShapes: [{ kind: 'ellipse', x: 0, y: 4, rx: 48, ry: 22, fill: '#111827' }],
      },
    ],
  };

  const recHorse = makeInspectCtx();
  drawBlueprint2dScene(makeSceneParams(recHorse.ctx, 1080, 1920, horseMountShot));

  const torsoHorse = recHorse.fillRects.find((r) => r.fill === '#0F172A');
  const horseBodyFill = recHorse.pathFills.find((p) => p.fill === '#111827');
  const horseRiderLegs = recHorse.fillRects.filter((r) => r.fill === '#334155');
  assert.ok(torsoHorse && horseBodyFill, 'Expected rider torso and kaala_ghoda body rendered');
  assert.ok(
    horseRiderLegs.length >= 2,
    `Expected rider knees/legs rendered in seated pose on kaala_ghoda, got ${horseRiderLegs.length}`,
  );
  // Rider pelvis/torso bottom must sit cleanly onto the horse's back/saddle (never floating far above horseBodyFill.minY!)
  assert.ok(
    torsoHorse.maxY >= horseBodyFill.minY - 60 && torsoHorse.maxY <= horseBodyFill.maxY + 20,
    `Expected s05 kaala_ghoda seated rider torso bottom (${torsoHorse.maxY.toFixed(1)}) locked to horse saddle (${horseBodyFill.minY.toFixed(1)}..${horseBodyFill.maxY.toFixed(1)})`,
  );

  // Check s07 meditating + moon obstacle clearance for non-crowd (crowdCount < 4)
  const s07MoonShot: BlueprintShotSpec = {
    narration: 'Meditating beneath the crescent moon.',
    hideHud: true,
    hideCaption: true,
    background: 'blank_canvas',
    backgroundShapes: [
      { kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#0B1026' },
      { kind: 'path', id: 'crescent_moon', x: 50, y: 65, r: 9, d: 'M 44 60 A 9 9 0 1 1 44 72 A 7 7 0 1 0 44 60 Z', fill: '#FEF3C7' },
    ],
    props: [
      {
        id: 'moon_disc',
        type: 'moon_phase',
        x: 0.5,
        y: 0.50,
        scale: 1.2,
      },
    ],
    characters: [
      {
        characterId: 'meditator',
        name: 'शनिदेव',
        x: 0.5,
        y: 0.80,
        scale: 1.2,
        pose: 'meditating',
      },
    ],
  };

  const recS07 = makeInspectCtx();
  drawBlueprint2dScene(makeSceneParams(recS07.ctx, 1080, 1920, s07MoonShot));
  const labelText = recS07.fillTexts.find((t) => t.text === 'शनिदेव');
  assert.ok(labelText, 'Expected character name pill text in s07');
  // Moon disc at y=0.50*1920=960 covers roughly [890..1030]; verify pill text cleared away from moon center (540, 960)
  const distToMoonCenter = Math.hypot(labelText.x - 540, labelText.y - 960);
  assert.ok(
    distToMoonCenter > 65,
    `Expected non-crowd s07 name pill (${labelText.x.toFixed(1)}, ${labelText.y.toFixed(1)}) to dodge moon obstacle at (540, 960)`,
  );

  // Verify crowd pills (crowdCount >= 4) still place cleanly without moon-obstacle regression
  const crowdShot: BlueprintShotSpec = {
    ...s07MoonShot,
    characters: [
      { characterId: 'c1', name: 'ऋषि १', x: 0.2, y: 0.82 },
      { characterId: 'c2', name: 'ऋषि २', x: 0.4, y: 0.82 },
      { characterId: 'c3', name: 'ऋषि ३', x: 0.6, y: 0.82 },
      { characterId: 'c4', name: 'ऋषि ४', x: 0.8, y: 0.82 },
    ],
  };
  const recCrowd = makeInspectCtx();
  drawBlueprint2dScene(makeSceneParams(recCrowd.ctx, 1080, 1920, crowdShot));
  const crowdLabels = recCrowd.fillTexts.filter((t) => t.text.startsWith('ऋषि '));
  assert.equal(crowdLabels.length, 4, 'Expected all 4 crowd name pills rendered');
});

test('4. divya_prabhat out-of-bounds negative-Y polygons are stripped across import, normalization, and auto-fix while preserving valid stage and centered sprite shapes', () => {
  const divyaPrabhatBlueprint = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Divya Prabhat Test',
    assetLibrary: {
      backgrounds: {
        divya_prabhat: {
          background: 'blank_canvas',
          backgroundShapes: [
            { kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#0F172A' },
            // Out-of-bounds rays (including one completely above y=5 and another spanning from y=-22 to y=40)
            { kind: 'polygon', points: [[40, -35], [55, -8], [70, -30]], fill: '#FDE047' },
            { kind: 'polygon', points: [[20, -22], [50, 40], [80, -18]], fill: '#FBBF24' },
            // Valid in-bounds mountain polygon
            { kind: 'polygon', points: [[0, 72], [35, 48], [75, 72]], fill: '#334155' },
          ],
          layers: [
            {
              id: 'sun_rays_layer',
              shapes: [
                { kind: 'polyline', points: [[50, 10], [65, -14]], stroke: '#FACC15' },
                { kind: 'circle', cx: 50, cy: 22, r: 8, fill: '#FDE047' },
              ],
            },
          ],
        },
      },
    },
    shots: [
      {
        shotId: 's01',
        durationSec: 4,
        narration: 'Divya prabhat dawn.',
        backgroundAssetRef: 'divya_prabhat',
        backgroundShapes: [
          { kind: 'polygon', points: [[10, -12], [25, 3], [40, -10]], fill: '#F59E0B' },
          { kind: 'polygon', points: [[60, 65], [80, 42], [100, 65]], fill: '#1E293B' },
        ],
        layers: [
          {
            id: 'fg_accent',
            shapes: [
              { kind: 'polygon', points: [[0, -5], [20, -25], [40, -5]], fill: '#FDBA74' },
              { kind: 'rect', x: 50, y: 85, w: 100, h: 30, fill: '#020617' },
            ],
          },
        ],
      },
    ],
  };

  // A. validateAndAutoFixBlueprint strips all out-of-bounds negative-Y polygons in assetLibrary, layers, and shot
  const autoFixed = validateAndAutoFixBlueprint(JSON.stringify(divyaPrabhatBlueprint));
  assert.equal(autoFixed.ok, true);
  assert.ok(
    autoFixed.autoFixes.some((f) => f.code === 'BG_POLYGON_NEGATIVE_Y_STRIPPED'),
    'Expected BG_POLYGON_NEGATIVE_Y_STRIPPED autofix diagnostic',
  );
  const fixedRoot = autoFixed.fixedObject as typeof divyaPrabhatBlueprint;
  const fixedDivya = fixedRoot.assetLibrary.backgrounds.divya_prabhat;
  assert.equal(fixedDivya.backgroundShapes.length, 2, 'Expected both negative-Y rays stripped from divya_prabhat.backgroundShapes');
  assert.equal(fixedDivya.layers[0].shapes.length, 1, 'Expected negative-Y polyline stripped from divya_prabhat.layers[0].shapes');
  assert.equal(fixedRoot.shots[0].backgroundShapes.length, 1, 'Expected negative-Y polygon stripped from shot backgroundShapes');
  assert.equal(fixedRoot.shots[0].layers[0].shapes.length, 1, 'Expected negative-Y polygon stripped from shot layers[0].shapes');

  // B. normalizeBlueprint strips them on pre-processing
  const normDoc = normalizeBlueprint(divyaPrabhatBlueprint);
  assert.equal(normDoc.assetLibrary.backgrounds.divya_prabhat.backgroundShapes.length, 2);
  assert.equal(normDoc.assetLibrary.backgrounds.divya_prabhat.layers[0].shapes.length, 1);
  assert.equal(normDoc.shots[0].backgroundShapes.length, 1);

  // C. resolveBlueprintAssetLibraryShots + sanitizeBlueprintShotSpec + sanitizeAndNormalizeBlueprint + validateAndRepairStoryboardJson
  const resolvedShots = resolveBlueprintAssetLibraryShots(
    divyaPrabhatBlueprint.shots as unknown as BlueprintShotSpec[],
    divyaPrabhatBlueprint.assetLibrary as never,
  );
  // divya_prabhat contributes 2 valid shapes (sky rect + mountain polygon) + shot contributes 1 valid polygon = 3
  assert.equal(resolvedShots[0].backgroundShapes?.length, 3, 'Expected merged divya_prabhat + shot valid shapes only');
  const shotRepairs: string[] = [];
  const sanitizedShot = sanitizeBlueprintShotSpec(divyaPrabhatBlueprint.shots[0] as unknown as BlueprintShotSpec, {
    repairs: shotRepairs,
    forceRun: true,
  });
  assert.equal(sanitizedShot.backgroundShapes?.length, 1);
  assert.equal(sanitizedShot.layers?.[0]?.shapes?.length, 1);
  assert.ok(shotRepairs.some((r) => /negative-Y/i.test(r)));

  const repairedImport = validateAndRepairStoryboardJson(JSON.stringify(divyaPrabhatBlueprint), DEFAULT_BRAND_PROFILE, {
    autoFixEnabled: true,
  });
  assert.equal(repairedImport.ok, true);
  const importedLibBg = repairedImport.normalized.assetLibrary?.backgrounds?.divya_prabhat;
  assert.ok(importedLibBg, 'Expected imported divya_prabhat background in assetLibrary');
  assert.equal(importedLibBg.backgroundShapes?.length, 2);
  assert.equal(importedLibBg.layers?.[0]?.shapes?.length, 1);

  // D. Direct unit check on sanitizeAndNormalizeBlueprint preserving genuinely centered (-50..+50) backgrounds
  const centeredObjShapes = [
    { kind: 'circle', cx: -20, cy: -18, r: 8, fill: '#FACC15' },
    { kind: 'rect', x: 18, y: -16, w: 12, h: 12, fill: '#38BDF8' },
    { kind: 'polygon', points: [[0, -28], [-12, 12], [12, 12]], fill: '#F59E0B' },
  ];
  const centeredRes = stripOutOfBoundsNegativeYPolygons(centeredObjShapes);
  assert.equal(centeredRes.strippedCount, 0, 'Expected centered -50..+50 geometry untouched');

  const sanitizedDoc = sanitizeAndNormalizeBlueprint(
    {
      title: 'Import Check',
      assetLibrary: divyaPrabhatBlueprint.assetLibrary,
      scenes: [
        {
          scene_type: 'custom_frame',
          camera_move: 'static',
          duration_sec: 4,
          durationSec: 4,
          kicker: '',
          caption: 'Dawn',
          title: 's01',
          narration: 'Dawn breaks.',
          elevenlabs_script: 'Dawn breaks.',
          houses: [],
          accent_keyword: '',
          visual: 'custom_frame',
          slices: [],
          customAnim: { blueprintShot: divyaPrabhatBlueprint.shots[0] },
        },
      ],
    } as never,
    { forceRun: true },
  );
  assert.ok(sanitizedDoc.repairs.some((r) => /negative-Y/i.test(r)));
});
