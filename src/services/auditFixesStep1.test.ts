import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeUniversalBlueprintGradient,
  resolveLightDirectionVector,
  resolveVolumetricShaftOrigin,
} from './blueprintCinematicFx';
import {
  isAmbientGlowBackdropShape,
  sortBackgroundShapesForDraw,
} from './exportPipelineHelpers';
import {
  buildCustomShapeFillStyle,
  drawBlueprint2dScene,
  snapDistalLimbSegmentGaps,
} from './blueprint2dSceneEngine';

function createMockGradientCtx() {
  const calls: Array<{ type: 'linear' | 'radial'; args: number[]; stops: Array<[number, string]> }> = [];
  const ctx = {
    createRadialGradient(...args: number[]) {
      const entry: (typeof calls)[number] = { type: 'radial', args, stops: [] };
      calls.push(entry);
      return {
        addColorStop(offset: number, color: string) {
          entry.stops.push([offset, color]);
        },
      };
    },
    createLinearGradient(...args: number[]) {
      const entry: (typeof calls)[number] = { type: 'linear', args, stops: [] };
      calls.push(entry);
      return {
        addColorStop(offset: number, color: string) {
          entry.stops.push([offset, color]);
        },
      };
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

test('normalizeUniversalBlueprintGradient and buildCustomShapeFillStyle preserve numeric stop.opacity', () => {
  const grad = normalizeUniversalBlueprintGradient({
    type: 'radial',
    stops: [
      { offset: 0, color: '#FFD700', opacity: 0.45 },
      { offset: 1, color: '#FFD700', opacity: 0 },
    ],
  });
  assert.ok(grad);
  assert.equal(grad.stops[0].opacity, 0.45);
  assert.equal(grad.stops[1].opacity, 0);

  // Legacy stop without opacity stays clean (property omitted)
  const legacy = normalizeUniversalBlueprintGradient({
    type: 'linear',
    stops: [
      { offset: 0, color: '#112233' },
      { offset: 1, color: '#445566' },
    ],
  });
  assert.ok(legacy);
  assert.equal('opacity' in legacy.stops[0], false);

  const { ctx, calls } = createMockGradientCtx();
  buildCustomShapeFillStyle(
    ctx,
    {
      kind: 'circle',
      r: 40,
      fillGradient: {
        type: 'radial',
        stops: [
          { offset: 0, color: '#FFD700', opacity: 0.4 },
          { offset: 1, color: '#FFD700', opacity: 0 },
        ],
      },
    },
    80,
    80,
    40,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].stops[0][1], 'rgba(255, 215, 0, 0.4)');
  assert.equal(calls[0].stops[1][1], 'rgba(255, 215, 0, 0)');
});

test('isAmbientGlowBackdropShape catches stop.opacity:0 and sortBackgroundShapesForDraw places glows behind image at same zIndex', () => {
  const glowShape = {
    id: 'orb_bg',
    kind: 'circle',
    opacity: 0.2,
    fillGradient: {
      type: 'radial',
      stops: [
        { offset: 0, color: '#FFCC66', opacity: 0.6 },
        { offset: 1, color: '#FFCC66', opacity: 0 },
      ],
    },
  };
  assert.equal(isAmbientGlowBackdropShape(glowShape), true);

  const skyRect = { id: 'sky', kind: 'rect', zIndex: 0 };
  const heroImg = { id: 'hero_img', kind: 'image', zIndex: 0 };
  const borderRect = { id: 'frame', kind: 'rect', zIndex: 0 };
  const label = { id: 'lbl', kind: 'text', text: 'Title', zIndex: 0 };

  const sorted = sortBackgroundShapesForDraw([skyRect, heroImg, borderRect, glowShape, label], true);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ['sky', 'orb_bg', 'hero_img', 'frame', 'lbl'],
  );
});

test('snapDistalLimbSegmentGaps supports tight granular vertical and horizontal snapping without breaking legacy default', () => {
  const segments = [
    { id: 'thigh', kind: 'rect' as const, x: 0, y: 10, w: 12, h: 20 },
    { id: 'shin', kind: 'rect' as const, x: 14, y: 31.5, w: 12, h: 20 }, // vertical gap 1.5, horizontal edge gap 2
  ];
  // Legacy default (maxGap = 3, maxHorizClampPx = 0) leaves segment unchanged
  const legacyOut = snapDistalLimbSegmentGaps(segments, 3);
  assert.equal(legacyOut[1].x, 14);
  assert.equal(legacyOut[1].y, 31.5);

  // Tight granular mode closes both vertical and small horizontal seams
  const tightOut = snapDistalLimbSegmentGaps(segments, 0.5, 4);
  assert.ok((tightOut[1].y ?? 99) < 31.5);
  assert.ok((tightOut[1].x ?? 99) < 14);
});

test('surfaceMaterials gradient responds to lightDir and resolveVolumetricShaftOrigin widens explicit right-side clamp', () => {
  const { ctx, calls } = createMockGradientCtx();
  const shape = {
    kind: 'rect' as const,
    w: 100,
    h: 100,
    fill: '#D97706',
    material: { enabled: true, preset: 'metallic' as const },
  };
  const leftLight = resolveLightDirectionVector({ lightDirectionDeg: 180 });
  const rightLight = resolveLightDirectionVector({ lightDirectionDeg: 0 });
  buildCustomShapeFillStyle(ctx, shape, 100, 100, 0, undefined, 0, 0, leftLight);
  buildCustomShapeFillStyle(ctx, shape, 100, 100, 0, undefined, 0, 0, rightLight);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].args[0] < 0, 'left light starts gradient on negative X');
  assert.ok(calls[1].args[0] > 0, 'right light starts gradient on positive X');

  const rightShaft = resolveVolumetricShaftOrigin(1080, 1920, false, rightLight);
  assert.ok(rightShaft.topStartFrac > 0.36, `expected widened topStartFrac > 0.36, got ${rightShaft.topStartFrac}`);
});

test('blank_canvas canvasGradient preserves stop.opacity and radial glow circle clears shadowBlur before fill', () => {
  const grads: Array<{ stops: Array<[number, string]> }> = [];
  const fillShadowBlurs: number[] = [];
  let currentFill: unknown = '#000000';
  let currentShadowBlur = 0;

  const ctxObj: Record<string, unknown> = {
    canvas: { width: 1000, height: 1000 },
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    shadowColor: 'transparent',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    transform() {},
    setTransform() {},
    resetTransform() {},
    getTransform() {
      return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    arcTo() {},
    ellipse() {},
    rect() {},
    roundRect() {},
    clip() {},
    fill() {
      if (currentFill && typeof currentFill === 'object') {
        fillShadowBlurs.push(currentShadowBlur);
      }
    },
    stroke() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    setLineDash() {},
    fillText() {},
    strokeText() {},
    drawImage() {},
    measureText(t: string) {
      return { width: String(t || '').length * 8 };
    },
    createRadialGradient() {
      const entry: { stops: Array<[number, string]> } = { stops: [] };
      grads.push(entry);
      return {
        addColorStop(offset: number, color: string) {
          entry.stops.push([offset, color]);
        },
      };
    },
    createLinearGradient() {
      const entry: { stops: Array<[number, string]> } = { stops: [] };
      grads.push(entry);
      return {
        addColorStop(offset: number, color: string) {
          entry.stops.push([offset, color]);
        },
      };
    },
  };
  Object.defineProperty(ctxObj, 'fillStyle', {
    get: () => currentFill,
    set: (v) => { currentFill = v; },
    enumerable: true,
  });
  Object.defineProperty(ctxObj, 'shadowBlur', {
    get: () => currentShadowBlur,
    set: (v: number) => { currentShadowBlur = v; },
    enumerable: true,
  });

  drawBlueprint2dScene({
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    width: 1000,
    height: 1000,
    shot: {
      narration: 'Radial glow shadow test',
      durationSec: 4,
      sceneType: 'cartoon_story',
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      canvasGradient: {
        type: 'linear',
        stops: [
          { offset: 0, color: '#112233', opacity: 0.9 },
          { offset: 1, color: '#445566', opacity: 0.25 },
        ],
      },
      backgroundShapes: [
        {
          id: 'sun_radial',
          kind: 'circle',
          cx: 50,
          cy: 50,
          r: 22,
          opacity: 0.4,
          shadowBlur: 36,
          shadowColor: '#FFD700',
          fillGradient: {
            type: 'radial',
            stops: [
              { offset: 0, color: '#FFD700', opacity: 0.5 },
              { offset: 1, color: '#FFD700', opacity: 0 },
            ],
          },
        },
      ],
      characters: [],
    },
    driverState: {
      mouthOpenness: 0,
      viseme: 'aa',
      blinkAmount: 0,
      headTiltRad: 0,
      energyPulse: 0,
      gestureBoost: 0,
      impactBoost: 0,
      customOverlayDraws: [],
    },
    globalSec: 1,
    localSec: 1,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
  });

  const hasCanvasGradStopOp = grads.some((g) => g.stops.some(([, c]) => c === 'rgba(68, 85, 102, 0.25)'));
  assert.equal(hasCanvasGradStopOp, true, 'blank_canvas canvasGradient must preserve stop.opacity');

  const hasRadialFill = grads.some((g) => g.stops.some(([, c]) => c === 'rgba(255, 215, 0, 0)'));
  assert.equal(hasRadialFill, true, 'radial glow circle must preserve stop.opacity: 0');
  assert.ok(fillShadowBlurs.every((b) => b === 0), `soft transparent radial glow must clear shadowBlur before fill, saw ${JSON.stringify(fillShadowBlurs)}`);
});

