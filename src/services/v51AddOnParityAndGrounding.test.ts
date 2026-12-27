import test from 'node:test';
import assert from 'node:assert/strict';

import {
  drawBlueprint2dScene,
  resolveFlameHaloBudget,
  resolveStageDepthHazePassAlpha,
  shouldClampCharacterToUpperFlightCorridor,
} from './blueprint2dSceneEngine';
import {
  drawDeterministicAmbientEffect,
  drawStudioAtmosphericDepthHaze,
  resolveAtmosphericHazeBudget,
} from './blueprintCinematicFx';
import {
  resolveEffectiveGlowIntensityParity,
  resolveEffectiveRenderModeParity,
} from './exportPipelineHelpers';
import type { DriverFrameOutput } from './animationDriverRegistry';
import type { BlueprintShotSpec } from './mp4DirectorService';

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0.2,
  blinkAmount: 0,
  headTiltRad: 0,
  gestureBoost: 0,
  energyPulse: 0.15,
  impactBoost: 0,
  customOverlayDraws: [],
};

interface RecordedCanvasState {
  composites: string[];
  globalAlphas: number[];
  strokes: Array<{ strokeStyle: string; worldY: number; lineWidth: number }>;
  fillRects: Array<{ fillStyle: string; composite: string; globalAlpha: number; w: number; h: number }>;
  filledGrads: Array<{ composite: string; globalAlpha: number; stops: string[] }>;
  headWorldYs: number[];
}

function createParityCanvasMock(): {
  ctx: CanvasRenderingContext2D;
  state: RecordedCanvasState;
} {
  let mat: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
  let curFill: unknown = '#000000';
  let curStroke: unknown = '#000000';
  let curLineWidth = 1;
  let curAlpha = 1;
  let curComposite = 'source-over';
  let curFont = '16px sans-serif';
  let curShadowColor = 'transparent';
  let curShadowBlur = 0;
  let pathOps: Array<{ x: number; y: number }> = [];

  const stack: Array<{
    mat: [number, number, number, number, number, number];
    fill: unknown;
    stroke: unknown;
    lw: number;
    alpha: number;
    comp: string;
    font: string;
    sc: string;
    sb: number;
  }> = [];

  const state: RecordedCanvasState = {
    composites: [],
    globalAlphas: [],
    strokes: [],
    fillRects: [],
    filledGrads: [],
    headWorldYs: [],
  };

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

  const makeGrad = () => {
    const _stops: string[] = [];
    return {
      _stops,
      addColorStop(_o: number, c: string) {
        _stops.push(c);
      },
    };
  };

  const ctx = {
    save() {
      stack.push({
        mat: [...mat] as [number, number, number, number, number, number],
        fill: curFill,
        stroke: curStroke,
        lw: curLineWidth,
        alpha: curAlpha,
        comp: curComposite,
        font: curFont,
        sc: curShadowColor,
        sb: curShadowBlur,
      });
    },
    restore() {
      const prev = stack.pop();
      if (!prev) return;
      mat = prev.mat;
      curFill = prev.fill;
      curStroke = prev.stroke;
      curLineWidth = prev.lw;
      curAlpha = prev.alpha;
      curComposite = prev.comp;
      curFont = prev.font;
      curShadowColor = prev.sc;
      curShadowBlur = prev.sb;
    },
    translate(x: number, y: number) {
      mul([1, 0, 0, 1, x, y]);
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
      if (typeof a === 'object') {
        const m = a as DOMMatrix;
        mat = [m.a, m.b, m.c, m.d, m.e, m.f];
      } else {
        mat = [a, b, c, d, e, f];
      }
    },
    getTransform() {
      return { a: mat[0], b: mat[1], c: mat[2], d: mat[3], e: mat[4], f: mat[5] };
    },
    beginPath() {
      pathOps = [];
    },
    closePath() {},
    moveTo(x: number, y: number) {
      pathOps.push({ x, y });
    },
    lineTo(x: number, y: number) {
      pathOps.push({ x, y });
    },
    quadraticCurveTo(_cx: number, _cy: number, x: number, y: number) {
      pathOps.push({ x, y });
    },
    bezierCurveTo(_c1x: number, _c1y: number, _c2x: number, _c2y: number, x: number, y: number) {
      pathOps.push({ x, y });
    },
    arc(x: number, y: number, r: number) {
      pathOps.push({ x, y });
      const [, wy] = apply(x, y);
      if (curFill && typeof curFill === 'string' && curFill.toLowerCase() === '#d97706') {
        // Track painted character marker circles cleanly
        state.headWorldYs.push(wy);
      }
      void r;
    },
    ellipse(x: number, y: number) {
      pathOps.push({ x, y });
    },
    rect(x: number, y: number, w: number, h: number) {
      pathOps.push({ x, y });
      pathOps.push({ x: x + w, y: y + h });
    },
    roundRect(x: number, y: number, w: number, h: number) {
      pathOps.push({ x, y });
      pathOps.push({ x: x + w, y: y + h });
    },
    arcTo(_x1: number, _y1: number, x2: number, y2: number) {
      pathOps.push({ x: x2, y: y2 });
    },
    clip() {},
    setLineDash() {},
    createPattern() {
      return null;
    },
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    fill() {
      state.composites.push(curComposite);
      state.globalAlphas.push(curAlpha);
      if (curFill && typeof curFill === 'object' && Array.isArray((curFill as { _stops?: string[] })._stops)) {
        state.filledGrads.push({
          composite: curComposite,
          globalAlpha: curAlpha,
          stops: [...(curFill as { _stops: string[] })._stops],
        });
      }
    },
    stroke() {
      state.composites.push(curComposite);
      const wy = pathOps.length > 0 ? apply(pathOps[0].x, pathOps[0].y)[1] : mat[5];
      state.strokes.push({
        strokeStyle: typeof curStroke === 'string' ? curStroke : 'GRAD',
        worldY: wy,
        lineWidth: curLineWidth,
      });
    },
    fillRect(_x: number, _y: number, w: number, h: number) {
      state.composites.push(curComposite);
      state.globalAlphas.push(curAlpha);
      state.fillRects.push({
        fillStyle: typeof curFill === 'string' ? curFill : 'GRAD',
        composite: curComposite,
        globalAlpha: curAlpha,
        w,
        h,
      });
      if (curFill && typeof curFill === 'object' && Array.isArray((curFill as { _stops?: string[] })._stops)) {
        state.filledGrads.push({
          composite: curComposite,
          globalAlpha: curAlpha,
          stops: [...(curFill as { _stops: string[] })._stops],
        });
      }
    },
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    measureText(t: string) {
      return { width: t.length * 9 };
    },
    drawImage() {},
    get fillStyle() {
      return curFill;
    },
    set fillStyle(v: unknown) {
      curFill = v;
    },
    get strokeStyle() {
      return curStroke;
    },
    set strokeStyle(v: unknown) {
      curStroke = v;
    },
    get lineWidth() {
      return curLineWidth;
    },
    set lineWidth(v: number) {
      curLineWidth = v;
    },
    get globalAlpha() {
      return curAlpha;
    },
    set globalAlpha(v: number) {
      curAlpha = v;
    },
    get globalCompositeOperation() {
      return curComposite;
    },
    set globalCompositeOperation(v: string) {
      curComposite = v;
    },
    get font() {
      return curFont;
    },
    set font(v: string) {
      curFont = v;
    },
    get shadowColor() {
      return curShadowColor;
    },
    set shadowColor(v: string) {
      curShadowColor = v;
    },
    get shadowBlur() {
      return curShadowBlur;
    },
    set shadowBlur(v: number) {
      curShadowBlur = v;
    },
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    lineCap: 'round',
    lineJoin: 'round',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    canvas: { width: 1080, height: 1920 },
  } as unknown as CanvasRenderingContext2D;

  return { ctx, state };
}

test('Area 1: Contrast preservation & depth haze caps suppress dark-scene screen wash and avoid duplicate parallax haze', () => {
  const defaultDark = resolveAtmosphericHazeBudget({
    depthHazeAlpha: 0.16,
    isDaylight: false,
    plane: 'far_to_mid',
  });
  assert.ok(defaultDark.effAlpha > 0.14);
  assert.ok(defaultDark.screenWashAlpha > 0.04, 'Default preset remains unchanged');

  const preservedDark = resolveAtmosphericHazeBudget({
    depthHazeAlpha: 0.24,
    isDaylight: false,
    plane: 'far_to_mid',
    contrastPreserve: true,
  });
  assert.ok(preservedDark.effAlpha <= 0.085, 'contrastPreserve caps dark haze alpha');
  assert.equal(preservedDark.screenWashAlpha, 0, 'contrastPreserve skips screen wash on dark night scenes');

  const hardCapped = resolveAtmosphericHazeBudget({
    depthHazeAlpha: 0.3,
    isDaylight: true,
    plane: 'far_to_mid',
    maxHazeAlpha: 0.04,
    disableScreenHaze: true,
  });
  assert.ok(hardCapped.effAlpha <= 0.04);
  assert.equal(hardCapped.screenWashAlpha, 0);

  assert.equal(
    resolveStageDepthHazePassAlpha({
      baseAlpha: 0.14,
      alreadyDrawnInParallax: true,
      contrastPreserve: true,
    }),
    0,
    'Avoids stacking stage haze over already-drawn parallax haze when contrastPreserve is true',
  );
  assert.ok(
    resolveStageDepthHazePassAlpha({
      baseAlpha: 0.14,
      alreadyDrawnInParallax: false,
      maxHazeAlpha: 0.06,
    }) <= 0.06,
  );

  // Canvas spy check on drawStudioAtmosphericDepthHaze
  const { ctx, state } = createParityCanvasMock();
  drawStudioAtmosphericDepthHaze(ctx, {
    width: 1080,
    height: 1920,
    depthHazeAlpha: 0.2,
    rimColor: '#38BDF8',
    isDaylight: false,
    plane: 'far_to_mid',
    contrastPreserve: true,
  });
  assert.ok(
    !state.composites.includes('screen'),
    'Dark night drawStudioAtmosphericDepthHaze with contrastPreserve must not composite screen washes',
  );
});

test('Area 2: Flame core separation, glow clamping, matte smoke protection & spark alpha cap', () => {
  // Inner yellow flame core skips redundant yellow halo when preserveFlameCores is active
  const yellowCore = resolveFlameHaloBudget({
    fillHex: '#FDE047',
    preserveFlameCores: true,
    glowIntensity: 1.0,
  });
  assert.equal(yellowCore.drawHalo, false);

  // Outer crimson/orange flame retains subtle restrained halo capped by maxGlowAlpha
  const outerCrimson = resolveFlameHaloBudget({
    fillHex: '#DC2626',
    preserveFlameCores: true,
    glowIntensity: 1.2,
    maxGlowAlpha: 0.14,
  });
  assert.equal(outerCrimson.drawHalo, true);
  assert.ok(outerCrimson.stop0Alpha <= 0.14);

  // Sparks ambient effect honors glowIntensity + maxGlowAlpha without unconditional 'lighter' blowout
  const { ctx: sparkCtx, state: sparkState } = createParityCanvasMock();
  drawDeterministicAmbientEffect({
    ctx: sparkCtx,
    width: 1080,
    height: 1920,
    effect: 'sparks',
    globalSec: 1.2,
    accent: '#F97316',
    metallic: '#FDE047',
    glowIntensity: 0.75,
    maxGlowAlpha: 0.4,
  });
  assert.ok(!sparkState.composites.includes('lighter'), 'Clamped sparks use screen instead of lighter');
  for (const a of sparkState.globalAlphas) {
    assert.ok(a <= 0.4001, `Spark alpha ${a} exceeded maxGlowAlpha 0.4`);
  }

  // Matte smoke orb stays source-over (never switches to screen/lighter) inside drawBlueprint2dScene
  const { ctx: smokeCtx, state: smokeState } = createParityCanvasMock();
  const smokeShot: BlueprintShotSpec = {
    narration: '',
    background: 'minimal_studio',
    lightingMood: 'dramatic_night',
    hideHud: true,
    hideCaption: true,
    lighting: {
      contrastPreserve: true,
      preserveFlameCores: true,
      maxGlowAlpha: 0.25,
    },
    backgroundShapes: [
      {
        id: 'campfire_smoke_1',
        kind: 'circle',
        x: 50,
        y: 62,
        r: 8,
        fill: 'rgba(148, 163, 184, 0.35)',
        blendMode: 'source-over',
      },
      {
        id: 'flame_core',
        kind: 'circle',
        x: 50,
        y: 72,
        r: 5,
        fill: '#FDE047',
        surfaceDeform: 'flame',
      },
    ],
  };
  drawBlueprint2dScene({
    ctx: smokeCtx,
    width: 1080,
    height: 1920,
    shot: smokeShot,
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.3,
    primaryBg: '#090D16',
    secondaryBg: '#111827',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
  });
  assert.ok(
    !smokeState.composites.includes('lighter'),
    'Matte smoke + preserveFlameCores shot stays free of additive lighter composite mode',
  );
});

test('Area 3: crispEdges keeps liquid wave crests sharp and avoids screen rim blur on shadow polygons', () => {
  const { ctx, state } = createParityCanvasMock();
  const riverShot: BlueprintShotSpec = {
    narration: '',
    background: 'minimal_studio',
    renderMode: 'volumetric_25d',
    hideHud: true,
    hideCaption: true,
    lighting: {
      crispEdges: true,
      contrastPreserve: true,
      maxHazeAlpha: 0.05,
    },
    backgroundShapes: [
      {
        id: 'night_river',
        kind: 'rect',
        x: 50,
        y: 82,
        w: 100,
        h: 32,
        fill: '#0F2942',
        surfaceDeform: 'liquid',
      },
      {
        id: 'rock_shadow_patch',
        kind: 'circle',
        x: 25,
        y: 78,
        r: 9,
        fill: '#1E293B',
      },
    ],
  };
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: riverShot,
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.5,
    localSec: 1.5,
    sceneProgress: 0.4,
    primaryBg: '#060A14',
    secondaryBg: '#0F172A',
    accentColor: '#38BDF8',
    metallicAccent: '#BAE6FD',
  });
  const crestStroke = state.strokes.find((s) => s.strokeStyle === 'rgba(224, 242, 254, 0.56)');
  assert.ok(crestStroke, 'crispEdges boosts water surface wave crest stroke clarity to 0.56 alpha');
});

test('Area 4: Live preview vs export parity helpers resolve identical renderMode and glowIntensity', () => {
  assert.equal(
    resolveEffectiveRenderModeParity({
      explicitRenderMode: undefined,
      shotRenderMode: 'volumetric_25d',
      savedRenderMode: '2d',
    }),
    'volumetric_25d',
  );
  assert.equal(
    resolveEffectiveRenderModeParity({
      explicitRenderMode: '2d',
      shotRenderMode: 'volumetric_25d',
      docRenderMode: 'volumetric_25d',
    }),
    '2d',
  );
  assert.equal(
    resolveEffectiveGlowIntensityParity({
      shotLightingGlowIntensity: 0.64,
      cinemaStyleGlowIntensity: 1.25,
    }),
    0.64,
  );
  assert.equal(
    resolveEffectiveGlowIntensityParity({
      overrideGlowIntensity: 3.5,
    }),
    2.0,
    'Glow parity clamps safely into [0.2, 2.0]',
  );
});

test('Area 5: Lower-stage floating/seated yaatri (y: 0.7) stays grounded instead of flying into upper-sky corridor', () => {
  // Pure predicate tests
  assert.equal(
    shouldClampCharacterToUpperFlightCorridor({
      floating: true,
      pose: 'seated',
      jsonCharY: 1344, // 0.7 * 1920
      canvasHeight: 1920,
    }),
    false,
    'yaatri seated + floating at y=0.7 must NOT be hijacked into upper sky flight corridor',
  );
  assert.equal(
    shouldClampCharacterToUpperFlightCorridor({
      floating: true,
      pose: 'standing',
      jsonCharY: 1344, // 0.7 * 1920
      canvasHeight: 1920,
    }),
    false,
    'Explicit lower-stage floating character at y=0.7 keeps authored lower Y',
  );
  assert.equal(
    shouldClampCharacterToUpperFlightCorridor({
      action: 'flying',
      floating: true,
      jsonCharY: 1344,
      canvasHeight: 1920,
    }),
    true,
    'Explicit action:"flying" still routes to upper-sky corridor cleanly',
  );
  assert.equal(
    shouldClampCharacterToUpperFlightCorridor({
      floating: true,
      jsonCharY: 500, // ~0.26 * 1920
      canvasHeight: 1920,
    }),
    true,
    'Upper-sky floating character at y=0.26 keeps upper-sky flight corridor',
  );

  // Full drawBlueprint2dScene spatial integration test with campfire shot + grounded companion + floating yaatri
  const { ctx, state } = createParityCanvasMock();
  const campfireShot: BlueprintShotSpec = {
    narration: '',
    background: 'minimal_studio',
    hideHud: true,
    hideCaption: true,
    characters: [
      {
        id: 'companion_grounded',
        x: 0.32,
        y: 0.75,
        pose: 'standing',
        customShapes: [
          {
            id: 'comp_marker',
            kind: 'circle',
            partRole: 'torso',
            x: 0,
            y: -20,
            r: 14,
            fill: '#334155',
          },
        ],
      },
      {
        id: 'yaatri',
        x: 0.68,
        y: 0.7,
        floating: true,
        pose: 'seated',
        customShapes: [
          {
            id: 'yaatri_marker',
            kind: 'circle',
            partRole: 'head',
            x: 0,
            y: -40,
            r: 16,
            fill: '#D97706',
          },
        ],
      },
    ],
  };

  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: campfireShot,
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#090D16',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
  });

  assert.ok(state.headWorldYs.length > 0, 'yaatri custom head marker should render');
  const yaatriHeadY = Math.min(...state.headWorldYs);
  assert.ok(
    yaatriHeadY > 1920 * 0.44,
    `Expected yaatri at foot y=0.7 (1344px) to keep head in lower stage (>845px), rendered at ${yaatriHeadY.toFixed(1)}px`,
  );

  // Contrast check: same character with explicit action: "flying" DOES route into upper-sky corridor
  const { ctx: skyCtx, state: skyState } = createParityCanvasMock();
  const skyShot: BlueprintShotSpec = {
    ...campfireShot,
    characters: [
      campfireShot.characters![0],
      {
        ...campfireShot.characters![1],
        action: 'flying',
      },
    ],
  };
  drawBlueprint2dScene({
    ctx: skyCtx,
    width: 1080,
    height: 1920,
    shot: skyShot,
    driverState: NEUTRAL_DRIVER,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#090D16',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
  });
  const skyHeadY = Math.min(...skyState.headWorldYs);
  assert.ok(
    skyHeadY < yaatriHeadY - 120,
    `Expected action:"flying" (${skyHeadY.toFixed(1)}px) to sit significantly higher than grounded floating yaatri (${yaatriHeadY.toFixed(1)}px)`,
  );
});
