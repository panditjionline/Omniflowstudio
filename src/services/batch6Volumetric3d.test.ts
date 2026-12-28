import test from 'node:test';
import assert from 'node:assert/strict';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';
import {
  computeCinematicCameraFrame,
  computeWrappedParallaxOffsetPx,
  createVolumetricDirectionalFill,
  drawCrispDirectionalRimEdge,
  drawPerFootContactShadows,
  drawPseudo3dExtrusionPolygon,
  drawWheelContactShadow,
  resolveLightDirectionVector,
  resolvePseudo3dExtrusionOffset,
} from './blueprintCinematicFx';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import {
  buildCurrentStudioPresetFile,
  getCinemaStyleById,
  loadSavedVolumetricRenderMode,
  parseAndValidatePresetJson,
  VOLUMETRIC_RENDER_MODE_KEY,
} from './cinemaStyleStore';
import {
  compileScriptToV5BlueprintJson,
  loadSavedProBlueprintConfig,
} from './localScriptBlueprintCompiler';
import {
  deriveVolumetricThreeStopPalette,
  shadeHexColor,
} from './parametricSynthesisEngine';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import type { BlueprintShotSpec } from './mp4DirectorService';

const baseDriver = {
  mouthOpenness: 0.22,
  viseme: 'aa' as const,
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0.24,
  gestureBoost: 0.15,
  impactBoost: 0.05,
  customOverlayDraws: [],
};

interface GradientStopRecord {
  offset: number;
  color: string;
}

interface MockGradient {
  kind: 'linear' | 'radial';
  coords: number[];
  stops: GradientStopRecord[];
  addColorStop: (offset: number, color: string) => void;
}

interface SpyRecord {
  op: 'fill' | 'fillRect' | 'stroke' | 'ellipse' | 'arc' | 'moveTo' | 'lineTo';
  fillStyle: unknown;
  strokeStyle: unknown;
  args?: number[];
  tx: number;
  ty: number;
}

function createVolumetricSpyCtx(width = 1080, height = 1920) {
  let saveDepth = 0;
  let minDepth = 0;
  let currentTx = 0;
  let currentTy = 0;
  const stack: Array<{
    tx: number;
    ty: number;
    alpha: number;
    fillStyle: unknown;
    strokeStyle: unknown;
    gco: string;
    lineWidth: number;
  }> = [];

  const ops: SpyRecord[] = [];
  const gradients: MockGradient[] = [];
  const ellipses: Array<{ x: number; y: number; rx: number; ry: number; startAngle: number; endAngle: number }> = [];
  const arcs: Array<{ x: number; y: number; r: number; startAngle: number; endAngle: number }> = [];
  const noop = () => {};

  const record = (op: SpyRecord['op'], args?: number[]) => {
    ops.push({
      op,
      fillStyle: ctxObj.fillStyle,
      strokeStyle: ctxObj.strokeStyle,
      args,
      tx: currentTx,
      ty: currentTy,
    });
  };

  const ctxObj: any = {
    canvas: { width, height, getContext: () => ctxObj },
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: currentTx, f: currentTy }),
    setTransform: noop,
    save: () => {
      saveDepth++;
      stack.push({
        tx: currentTx,
        ty: currentTy,
        alpha: ctxObj.globalAlpha,
        fillStyle: ctxObj.fillStyle,
        strokeStyle: ctxObj.strokeStyle,
        gco: ctxObj.globalCompositeOperation,
        lineWidth: ctxObj.lineWidth,
      });
    },
    restore: () => {
      saveDepth--;
      if (saveDepth < minDepth) minDepth = saveDepth;
      const prev = stack.pop();
      if (prev) {
        currentTx = prev.tx;
        currentTy = prev.ty;
        ctxObj.globalAlpha = prev.alpha;
        ctxObj.fillStyle = prev.fillStyle;
        ctxObj.strokeStyle = prev.strokeStyle;
        ctxObj.globalCompositeOperation = prev.gco;
        ctxObj.lineWidth = prev.lineWidth;
      }
    },
    clearRect: noop,
    fillRect: (x: number, y: number, w: number, h: number) => record('fillRect', [x, y, w, h]),
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: (x: number, y: number) => record('moveTo', [x, y]),
    lineTo: (x: number, y: number) => record('lineTo', [x, y]),
    arc: (x: number, y: number, r: number, startAngle: number, endAngle: number) => {
      arcs.push({ x, y, r, startAngle, endAngle });
      record('arc', [x, y, r]);
    },
    arcTo: noop,
    ellipse: (
      x: number,
      y: number,
      rx: number,
      ry: number,
      _rot: number,
      startAngle: number,
      endAngle: number,
    ) => {
      ellipses.push({ x, y, rx, ry, startAngle, endAngle });
      record('ellipse', [x, y, rx, ry]);
    },
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    fill: () => record('fill'),
    stroke: () => record('stroke'),
    clip: noop,
    translate: (dx: number, dy: number) => {
      currentTx += dx;
      currentTy += dy;
    },
    scale: noop,
    rotate: noop,
    transform: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (t: string) => ({ width: String(t).length * 9 }),
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => {
      const grad: MockGradient = {
        kind: 'linear',
        coords: [x0, y0, x1, y1],
        stops: [],
        addColorStop(offset: number, color: string) {
          this.stops.push({ offset, color });
        },
      };
      gradients.push(grad);
      return grad;
    },
    createRadialGradient: (
      x0: number,
      y0: number,
      r0: number,
      x1: number,
      y1: number,
      r1: number,
    ) => {
      const grad: MockGradient = {
        kind: 'radial',
        coords: [x0, y0, r0, x1, y1, r1],
        stops: [],
        addColorStop(offset: number, color: string) {
          this.stops.push({ offset, color });
        },
      };
      gradients.push(grad);
      return grad;
    },
    setLineDash: noop,
    drawImage: noop,
    imageSmoothingEnabled: true,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '600 24px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    filter: 'none',
  };

  return {
    ctx: ctxObj as CanvasRenderingContext2D,
    ops,
    gradients,
    ellipses,
    arcs,
    getBalance: () => ({ saveDepth, minDepth }),
  };
}

test('Batch 6: volumetric renderMode defaults to unified SSOT ("volumetric_25d") across store, preset, and compiler', () => {
  assert.equal(VOLUMETRIC_RENDER_MODE_KEY, 'omniflow_volumetric_render_mode_v1');
  assert.equal(loadSavedVolumetricRenderMode(), 'volumetric_25d');

  const proDefaults = loadSavedProBlueprintConfig();
  assert.equal(proDefaults.renderMode, 'volumetric_25d');

  const compiled = compileScriptToV5BlueprintJson({
    script: 'पहला दृश्य यहाँ शुरू होता है। दूसरा दृश्य आगे बढ़ता है।',
    title: 'Backward Compat Check',
    brand: {
      ...DEFAULT_BRAND_PROFILE,
      brandName: 'Test Brand',
      websiteCta: '@test',
      visualPreset: 'educational',
      language: 'hindi_devanagari',
      tone: 'engaging',
    },
    activeStyle: getCinemaStyleById('auto_match')!,
    config: proDefaults,
    aspectRatio: '9:16',
  });
  assert.equal(compiled.storyboard.renderMode, 'volumetric_25d');

  const savedPreset = buildCurrentStudioPresetFile({
    voiceMode: 'hi_madhur_male',
    bgmMode: 'none',
    cinemaSfx: false,
    style: getCinemaStyleById('auto_match')!,
    isStyleLocked: false,
    storyboard: compiled.storyboard,
  });
  assert.equal(savedPreset.renderMode, 'volumetric_25d');
});

test('Batch 6: schema validator & preset parser preserve renderMode="volumetric_25d" and extrudeDepth cleanly', () => {
  const payload = {
    schemaVersion: '4.4',
    renderMode: 'volumetric_25d',
    title: 'Volumetric Courtyard',
    format: { aspectRatio: '9:16' },
    shots: [
      {
        durationSec: 4,
        renderMode: 'volumetric_25d',
        background: 'courtyard_day',
        lighting: { lightDirectionDeg: -40, sunRimIntensity: 0.9 },
        camera: { preset: 'orbit360', orbitDeg: 45, pitchDeg: 18 },
        characters: [
          {
            id: 'hero',
            archetype: 'young_man',
            role: 'primary_speaker',
            scale: 1,
          },
        ],
        props: [
          {
            kind: 'temple',
            name: 'Sacred Altar',
            extrudeDepth: 1.45,
            customShapes: [
              {
                kind: 'rect',
                x: -0.1,
                y: -0.05,
                w: 0.2,
                h: 0.14,
                fill: '#B45309',
                extrudeDepth: 1.6,
              },
            ],
          },
        ],
        narration: 'देखिए इस दृश्य में प्रकाश और गहराई कैसे उभरती है।',
      },
    ],
  };

  const schemaReport = validateAndAutoFixBlueprint(JSON.stringify(payload));
  assert.ok(schemaReport.fixedObject);
  const fixedRoot = schemaReport.fixedObject as Record<string, any>;
  assert.equal(fixedRoot.renderMode, 'volumetric_25d');
  assert.equal(fixedRoot.shots[0].renderMode, 'volumetric_25d');
  assert.equal(fixedRoot.shots[0].props[0].extrudeDepth, 1.45);
  assert.equal(fixedRoot.shots[0].props[0].customShapes[0].extrudeDepth, 1.6);

  const presetReport = parseAndValidatePresetJson(JSON.stringify(payload));
  assert.equal(presetReport.ok, true);
  assert.equal(presetReport.preset?.renderMode, 'volumetric_25d');
  assert.equal(presetReport.preset?.shots?.[0]?.renderMode, 'volumetric_25d');
  assert.equal(presetReport.preset?.shots?.[0]?.props?.[0]?.extrudeDepth, 1.45);
  assert.equal(presetReport.preset?.shots?.[0]?.props?.[0]?.customShapes?.[0]?.extrudeDepth, 1.6);

  // Invalid extrudeDepth / renderMode sanitize gracefully with non-blocking warnings
  const badPayload = {
    schemaVersion: '4.4',
    renderMode: 'magic_4d',
    shots: [
      {
        durationSec: 4,
        renderMode: 'bogus_mode',
        props: [{ kind: 'custom_prop', extrudeDepth: 9 }],
        narration: 'परीक्षण वाक्य।',
      },
    ],
  };
  const badReport = validateAndAutoFixBlueprint(JSON.stringify(badPayload));
  const badRoot = badReport.fixedObject as Record<string, any>;
  assert.equal(badRoot.renderMode, '2d');
  assert.equal(badRoot.shots[0].renderMode, '2d');
  assert.equal(badRoot.shots[0].props[0].extrudeDepth, 2.5);
  assert.ok(badReport.warnings.some((w) => w.code === 'INVALID_RENDER_MODE'));
});

test('Batch 6: directional 3-stop shading follows lightDirectionDeg polarity and builds 12-18% darker extrusion colors', () => {
  const palette = deriveVolumetricThreeStopPalette('#3B82F6');
  assert.notEqual(palette.highlight, palette.midtone);
  assert.notEqual(palette.shadow, palette.midtone);
  assert.equal(palette.extrusionTop, shadeHexColor('#3B82F6', -0.12, '#3B82F6'));
  assert.equal(palette.extrusionSide, shadeHexColor('#3B82F6', -0.15, '#3B82F6'));
  assert.equal(palette.extrusionBottom, shadeHexColor('#3B82F6', -0.18, '#3B82F6'));

  const rightSpy = createVolumetricSpyCtx(400, 400);
  const leftSpy = createVolumetricSpyCtx(400, 400);
  const flippedSpy = createVolumetricSpyCtx(400, 400);

  const rightLight = resolveLightDirectionVector({ lightDirectionDeg: 0 });
  const leftLight = resolveLightDirectionVector({ lightDirectionDeg: 180 });

  createVolumetricDirectionalFill(rightSpy.ctx, {
    baseColor: '#2563EB',
    x: 50,
    y: 50,
    w: 100,
    h: 120,
    lightDir: rightLight,
  });
  createVolumetricDirectionalFill(leftSpy.ctx, {
    baseColor: '#2563EB',
    x: 50,
    y: 50,
    w: 100,
    h: 120,
    lightDir: leftLight,
  });
  createVolumetricDirectionalFill(flippedSpy.ctx, {
    baseColor: '#2563EB',
    x: 50,
    y: 50,
    w: 100,
    h: 120,
    lightDir: rightLight,
    entityFlipX: -1,
  });

  assert.equal(rightSpy.gradients[0].stops.length, 3);
  assert.equal(rightSpy.gradients[0].stops[0].offset, 0);
  assert.equal(rightSpy.gradients[0].stops[1].offset, 0.5);
  assert.equal(rightSpy.gradients[0].stops[2].offset, 1);

  // Gradient start X reverses between lightDirectionDeg=0 and lightDirectionDeg=180
  assert.ok(rightSpy.gradients[0].coords[0] > rightSpy.gradients[0].coords[2]);
  assert.ok(leftSpy.gradients[0].coords[0] < leftSpy.gradients[0].coords[2]);
  // Mirrored character entityFlipX=-1 keeps world-space highlight direction accurate
  assert.ok(flippedSpy.gradients[0].coords[0] < flippedSpy.gradients[0].coords[2]);
});

test('Batch 6: rim edge, per-foot/wheel contact shadows & pseudo-3D extrusion react to orbitDeg/pitchDeg', () => {
  const spy = createVolumetricSpyCtx(1080, 1920);
  const lightDir = resolveLightDirectionVector({ lightDirectionDeg: -35 });

  drawCrispDirectionalRimEdge(spy.ctx, {
    cx: 540,
    cy: 900,
    radiusX: 60,
    radiusY: 90,
    lightDir,
    intensity: 0.9,
  });
  drawPerFootContactShadows(spy.ctx, {
    feet: [
      { x: 480, footY: 1420, radiusX: 22, radiusY: 7, liftRatio: 0 },
      { x: 580, footY: 1405, radiusX: 22, radiusY: 7, liftRatio: 0.35 },
    ],
    lightDir,
  });
  drawWheelContactShadow(spy.ctx, {
    x: 320,
    wheelBottomY: 1480,
    wheelRadiusX: 34,
    lightDir,
  });

  // Ground contact shadows (squashed radial arcs) + silhouette-clipped rim gradient (zero unclipped strokes!)
  assert.ok(spy.arcs.length >= 3);
  assert.ok(spy.ellipses.length >= 1);
  assert.ok(spy.arcs.length + spy.ellipses.length >= 4);
  assert.equal(spy.ops.some((o) => o.op === 'stroke'), false);

  const ext0 = resolvePseudo3dExtrusionOffset(0, 15, 220, 160, 1);
  const ext90 = resolvePseudo3dExtrusionOffset(90, 15, 220, 160, 1);
  const ext270 = resolvePseudo3dExtrusionOffset(270, 15, 220, 160, 1);
  const extLow = resolvePseudo3dExtrusionOffset(0, -30, 220, 160, 1);

  // Orbit 90deg vs 270deg reverses side extrusion polarity; low pitch reverses vertical bevel
  assert.ok(ext90.dx < 0);
  assert.ok(ext270.dx > 0);
  assert.ok(ext0.dy < 0);
  assert.ok(extLow.dy > 0);

  const extSpy = createVolumetricSpyCtx(800, 800);
  drawPseudo3dExtrusionPolygon(extSpy.ctx, {
    x: 200,
    y: 260,
    w: 220,
    h: 160,
    baseColor: '#8B5CF6',
    orbitDeg: 35,
    pitchDeg: 20,
  });
  const fills = extSpy.ops.filter((o) => o.op === 'fill').map((o) => String(o.fillStyle).toUpperCase());
  assert.equal(fills.length, 2);
  assert.equal(fills[0], shadeHexColor('#8B5CF6', -0.15, '#8B5CF6').toUpperCase());
  assert.equal(fills[1], shadeHexColor('#8B5CF6', -0.12, '#8B5CF6').toUpperCase());
  assert.deepEqual(extSpy.getBalance(), { saveDepth: 0, minDepth: 0 });
});

test('Batch 6: drawBlueprint2dScene renders Mode A & Mode B volumetric gradients, wheel shadows & extrusions while leaving default "2d" untouched', () => {
  const shot: BlueprintShotSpec = {
    durationSec: 5,
    sceneType: 'cartoon_story',
    background: 'nature_garden',
    lightDirectionDeg: -30,
    lighting: { volumetricLayers: 2, glowIntensity: 0.9 },
    camera: { cameraMove: 'orbit360', orbitDeg: 40, pitchDeg: 16 },
    characters: [
      {
        id: 'boy',
        ageGroup: 'youth',
        role: 'narrator',
        x: 0.34,
        y: 0.72,
        scale: 1,
        facing: 'right',
      },
    ],
    props: [
      { type: 'car', x: 0.74, y: 0.78, scale: 0.95 },
      { type: 'tree', x: 0.14, y: 0.75, scale: 0.9 },
      {
        type: 'custom',
        label: 'Altar Block',
        x: 0.54,
        y: 0.72,
        scale: 1,
        extrudeDepth: 1.3,
        customShapes: [
          {
            kind: 'rect',
            x: 0,
            y: -16,
            w: 56,
            h: 36,
            fill: '#D97706',
            stroke: '#78350F',
            strokeWidth: 2,
          },
        ],
      },
    ],
    backgroundShapes: [
      {
        kind: 'rect',
        x: 0.1,
        y: 0.2,
        w: 0.22,
        h: 0.12,
        fill: '#01C3A7',
        parallaxSpeed: 0.5,
      },
      {
        kind: 'rect',
        x: 0.05,
        y: 0.05,
        w: 0.12,
        h: 0.04,
        fill: '#FE019A',
        layer: 'hud_overlay',
        parallaxSpeed: 0.6,
      },
    ],
    narration: 'संवादात्मक परीक्षण दृश्य।',
  };

  const flatSpy = createVolumetricSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: flatSpy.ctx,
    width: 1080,
    height: 1920,
    shot,
    driverState: baseDriver,
    globalSec: 1.2,
    localSec: 1.2,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
    renderMode: '2d',
  });

  const volSpy = createVolumetricSpyCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: volSpy.ctx,
    width: 1080,
    height: 1920,
    shot,
    driverState: baseDriver,
    globalSec: 1.2,
    localSec: 1.2,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
    renderMode: 'volumetric_25d',
  });

  assert.deepEqual(flatSpy.getBalance(), { saveDepth: 0, minDepth: 0 });
  assert.deepEqual(volSpy.getBalance(), { saveDepth: 0, minDepth: 0 });

  // Volumetric mode generates significantly more 3-stop gradients, radial head/foliage gradients, and extrusion fills
  const threeStopGrads = volSpy.gradients.filter((g) => g.stops.length === 3);
  const flatThreeStopGrads = flatSpy.gradients.filter((g) => g.stops.length === 3);
  assert.ok(threeStopGrads.length > flatThreeStopGrads.length + 5);

  // Dark extrusion color for custom altar block appears in volumetric mode but not flat mode
  const altarSideColor = shadeHexColor('#D97706', -0.15, '#D97706').toUpperCase();
  assert.ok(
    volSpy.ops.some((o) => o.op === 'fill' && String(o.fillStyle).toUpperCase() === altarSideColor),
  );
  assert.ok(
    !flatSpy.ops.some((o) => o.op === 'fill' && String(o.fillStyle).toUpperCase() === altarSideColor),
  );

  // hud_overlay background shape is drawn only once (never parallax wrapped), while parallaxSpeed 0.5 shape tiles 3x
  const bgShapeFillsFlat = flatSpy.ops.filter(
    (o) => (o.op === 'fill' || o.op === 'fillRect') && String(o.fillStyle).toUpperCase() === '#01C3A7',
  ).length;
  const hudFillsFlat = flatSpy.ops.filter(
    (o) => (o.op === 'fill' || o.op === 'fillRect') && String(o.fillStyle).toUpperCase() === '#FE019A',
  ).length;
  assert.equal(bgShapeFillsFlat, 3);
  assert.equal(hudFillsFlat, 1);
});

test('Batch 6: seamless orbit360 and horizontal pan wrapping cover full [0..width] with zero blank seams', () => {
  const width = 1080;
  for (const offset of [-4800, -1080, -350, 0, 275, 1080, 3920]) {
    const w = computeWrappedParallaxOffsetPx(offset, width);
    assert.ok(w >= -width && w <= 0, `wrapped offset ${w} must be in [-width, 0]`);
    // 3 adjacent tiles starting at w, w+width, w+2*width always span [0, width]
    assert.ok(w <= 0 && w + 3 * width >= width);
  }

  for (const p of [0, 0.25, 0.5, 0.75, 1]) {
    const cam = computeCinematicCameraFrame({
      width: 1920,
      height: 1080,
      shot: {
        narration: '',
        durationSec: 6,
        camera: { cameraMove: 'orbit360', orbitDeg: p * 360, pitchDeg: 14 },
      },
      sceneProgress: p,
      pulse: 0.1,
      globalSec: p * 6,
    });
    assert.ok(Number.isFinite(cam.offsetX));
    assert.ok(cam.bgScale >= 1.0);
  }
});

test('Batch 6: extended character styles (anime, chibi, corporate_flat) receive full Volumetric 3D-Look shading & rim halos', () => {
  for (const style of ['anime', 'chibi', 'corporate_flat'] as const) {
    const extShot: BlueprintShotSpec = {
      narration: 'Extended Volumetric Check',
      durationSec: 4,
      background: 'office',
      cameraMove: 'static_crisp',
      characters: [
        {
          id: `hero_${style}`,
          name: 'Hero',
          style,
          position: 'center',
          action: 'speaking',
          expression: 'confident',
        },
      ],
    };

    const flatSpy = createVolumetricSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: flatSpy.ctx,
      width: 1080,
      height: 1920,
      shot: extShot,
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.4,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      accentColor: '#F59E0B',
      metallicAccent: '#FDE68A',
      renderMode: '2d',
    });

    const volSpy = createVolumetricSpyCtx(1080, 1920);
    drawBlueprint2dScene({
      ctx: volSpy.ctx,
      width: 1080,
      height: 1920,
      shot: extShot,
      driverState: baseDriver,
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.4,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      accentColor: '#F59E0B',
      metallicAccent: '#FDE68A',
      renderMode: 'volumetric_25d',
    });

    assert.deepEqual(flatSpy.getBalance(), { saveDepth: 0, minDepth: 0 });
    assert.deepEqual(volSpy.getBalance(), { saveDepth: 0, minDepth: 0 });
    assert.ok(
      volSpy.gradients.length > flatSpy.gradients.length,
      `expected volumetric gradients on ${style} (${volSpy.gradients.length} > ${flatSpy.gradients.length})`,
    );
    assert.ok(
      volSpy.gradients.filter((g) => g.stops.length >= 3).length >
        flatSpy.gradients.filter((g) => g.stops.length >= 3).length,
      `expected volumetric multi-stop (3+) shading gradients on ${style}`,
    );
    assert.ok(
      volSpy.gradients.filter((g) => g.stops.length === 4).length >= 6,
      `expected smooth 4-stop halo/rim gradients preserved on ${style}`,
    );
  }
});

