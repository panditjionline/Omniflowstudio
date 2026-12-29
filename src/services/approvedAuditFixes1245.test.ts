import assert from 'node:assert/strict';
import test from 'node:test';

import type { CreatorBrandProfile } from '../data/creatorPresets';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';
import { loadPreserveBrandOnImport } from './blueprintContractSanitizer';
import {
  buildCurrentStudioPresetFile,
  BUILTIN_CINEMA_STYLES,
  parseAndValidatePresetJson,
  resolveBrandProfileOnBlueprintImport,
} from './cinemaStyleStore';

function createRectCaptureCtx(width = 1080, height = 1920) {
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const rectCalls: Array<{ x: number; y: number; w: number; h: number; tx: number; ty: number }> = [];
  const paths: Array<Array<{ x: number; y: number }>> = [];
  let activePath: Array<{ x: number; y: number }> | null = null;
  let tx = 0;
  let ty = 0;
  let sx = 1;
  let sy = 1;
  const stack: Array<{ tx: number; ty: number; sx: number; sy: number }> = [];

  const ctx = {
    canvas: { width, height },
    fillStyle: '#000000',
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
      stack.push({ tx, ty, sx, sy });
    },
    restore() {
      const prev = stack.pop();
      if (prev) {
        tx = prev.tx;
        ty = prev.ty;
        sx = prev.sx;
        sy = prev.sy;
      }
    },
    translate(dx: number, dy: number) {
      tx += dx * sx;
      ty += dy * sy;
    },
    scale(nsx: number, nsy: number) {
      sx *= nsx;
      sy *= nsy;
    },
    rotate: noop,
    transform: noop,
    setTransform() {
      tx = 0;
      ty = 0;
      sx = 1;
      sy = 1;
    },
    resetTransform() {
      tx = 0;
      ty = 0;
      sx = 1;
      sy = 1;
    },
    getTransform() {
      return { a: sx, b: 0, c: 0, d: sy, e: tx, f: ty };
    },
    beginPath() {
      activePath = [];
      paths.push(activePath);
    },
    closePath: noop,
    moveTo(x: number, y: number) {
      activePath?.push({ x: tx + x * sx, y: ty + y * sy });
    },
    lineTo(x: number, y: number) {
      activePath?.push({ x: tx + x * sx, y: ty + y * sy });
    },
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number) {
      activePath?.push(
        { x: tx + cp1x * sx, y: ty + cp1y * sy },
        { x: tx + cp2x * sx, y: ty + cp2y * sy },
        { x: tx + x * sx, y: ty + y * sy },
      );
    },
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number) {
      activePath?.push(
        { x: tx + cpx * sx, y: ty + cpy * sy },
        { x: tx + x * sx, y: ty + y * sy },
      );
    },
    arc: noop,
    arcTo(x1: number, y1: number, x2: number, y2: number) {
      activePath?.push(
        { x: tx + x1 * sx, y: ty + y1 * sy },
        { x: tx + x2 * sx, y: ty + y2 * sy },
      );
    },
    ellipse: noop,
    rect(x: number, y: number, w: number, h: number) {
      rectCalls.push({ x, y, w, h, tx, ty });
    },
    roundRect(x: number, y: number, w: number, h: number) {
      rectCalls.push({ x, y, w, h, tx, ty });
    },
    fill: noop,
    stroke: noop,
    clip: noop,
    fillRect(x: number, y: number, w: number, h: number) {
      rectCalls.push({ x, y, w, h, tx, ty });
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

  return { ctx, rectCalls, paths, stackDepth: () => stack.length };
}

const panditBrand: CreatorBrandProfile = {
  brandName: 'Pandit Ji Online',
  logoUrl: '',
  websiteCta: 'www.panditjionline.online',
  placementMode: 'always_on',
  language: 'hindi_devanagari',
  visualPreset: 'vedic_astrology',
  tone: 'calm_spiritual',
  customTone: '',
};

test('Fix 1: loadPreserveBrandOnImport defaults ON, keeps omitted brand, and honors explicit empty strings', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>();
  try {
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => store.set(k, v),
      },
    };
    assert.equal(loadPreserveBrandOnImport(), true, 'Unset storage should default to true');
    store.set('omniflow_preserve_brand_on_import_v1', 'false');
    assert.equal(loadPreserveBrandOnImport(), false, 'Explicit false must be respected');
    store.set('omniflow_preserve_brand_on_import_v1', 'true');
    assert.equal(loadPreserveBrandOnImport(), true);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }

  // External JSON omitting brandName/footerHandle keeps Pandit Ji Online when preserve mode is ON
  const parsedOmitted = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v5',
      presetName: 'External AI Shot',
      brand: { logo: 'https://example.com/icon.png' },
      shots: [{ narration: 'नमस्ते', background: 'blank_canvas' }],
    }),
  );
  assert.equal(parsedOmitted.ok, true);
  if (parsedOmitted.ok) {
    assert.equal(parsedOmitted.preset.brandName, undefined);
    assert.equal(parsedOmitted.preset.brand?.name, undefined);
    const kept = resolveBrandProfileOnBlueprintImport(
      panditBrand,
      parsedOmitted.preset,
      'vedic_astrology',
      false,
      { preserveBrandWhenOmitted: true },
    );
    assert.equal(kept.brandName, 'Pandit Ji Online');
    assert.equal(kept.websiteCta, 'www.panditjionline.online');
  }

  // Explicit empty brandName/footerHandle hides badge & footer even when preserve mode is ON
  const parsedEmpty = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v5',
      presetName: 'Hidden Brand Shot',
      brandName: '',
      footerHandle: '',
      shots: [{ narration: 'नमस्ते', background: 'blank_canvas' }],
    }),
  );
  assert.equal(parsedEmpty.ok, true);
  if (parsedEmpty.ok) {
    assert.equal(parsedEmpty.preset.brandName, '');
    assert.equal(parsedEmpty.preset.footerHandle, '');
    const hidden = resolveBrandProfileOnBlueprintImport(
      panditBrand,
      parsedEmpty.preset,
      'vedic_astrology',
      false,
      { preserveBrandWhenOmitted: true },
    );
    assert.equal(hidden.brandName, '');
    assert.equal(hidden.websiteCta, '');
  }
});

test('Fix 2: buildCurrentStudioPresetFile never injects sample shots when empty and strips directives on style-only export', () => {
  const baseStyle = {
    ...BUILTIN_CINEMA_STYLES[0],
    sceneDirectives: [
      { sceneIndex: 0, directive: { layout: 'comparison' as const, motionDirection: 'slide_left' as const } },
    ],
  };

  const emptyFull = buildCurrentStudioPresetFile({
    presetName: 'Clean Empty Export',
    brandName: 'Pandit Ji Online',
    footerHandle: 'www.panditjionline.online',
    voiceMode: 'hi_madhur_male',
    bgmMode: 'none',
    cinemaSfx: false,
    style: baseStyle,
    isStyleLocked: false,
    includeShots: true,
  });
  assert.equal(emptyFull.shots?.length, 0, 'Empty storyboard must export 0 shots, never sample shots');

  const styleOnly = buildCurrentStudioPresetFile({
    presetName: 'Clean Style Only',
    brandName: 'Pandit Ji Online',
    footerHandle: 'www.panditjionline.online',
    voiceMode: 'hi_madhur_male',
    bgmMode: 'none',
    cinemaSfx: false,
    style: baseStyle,
    isStyleLocked: true,
    includeShots: false,
    topic: 'Old Video Topic',
  });
  assert.equal(styleOnly.shots, undefined);
  assert.equal(styleOnly.topic, undefined);
  assert.equal(styleOnly.seo, undefined);
  assert.deepEqual(styleOnly.animation?.sceneDirectives, []);
});

test('Fix 4: flush left-edge unanchored rect shifts to center origin and rounded_rect border radius preserves 0..1 normalized coords', () => {
  // 4a. Unanchored left-edge rect in 0..100 space: x=0, y=12, w=40, h=20 -> center x should be 20% (216px on 1080w)
  const leftMock = createRectCaptureCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: leftMock.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: '',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      backgroundShapes: [
        { kind: 'rect', x: 0, y: 12, w: 40, h: 20, fill: '#f59e0b' },
        { kind: 'rect', x: 50, y: 80, w: 60, h: 20, fill: '#1e293b', anchor: 'center' },
      ],
    } as never,
    driverState: {
      energyPulse: 0, beatPulse: 0, amplitude: 0, bass: 0, mid: 0, high: 0, bpm: 120,
      wordIndex: 0, spokenWords: [], activeWord: '', isSpeaking: false, progress: 0.5, timeSec: 0.5,
    } as never,
    globalSec: 1,
    localSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#f59e0b',
    metallicAccent: '#e2e8f0',
  });
  const shiftedLeftRect = leftMock.rectCalls.find(
    (c) => Math.abs(c.w - 432) < 6 && Math.abs(c.h - 384) < 6,
  );
  assert.ok(shiftedLeftRect, 'Expected 40%x20% rect (432x384px) to be drawn');
  assert.ok(
    shiftedLeftRect.tx > 150 && shiftedLeftRect.tx < 280,
    `Expected flush left-edge rect centered near x=216px, got tx=${shiftedLeftRect.tx}`,
  );
  assert.equal(leftMock.stackDepth(), 0);

  // 4b. Normalized 0..1 rounded_rect with pixel border-radius r=12 stays in 0..1 space (width ~540px, NOT 5.4px)
  const normMock = createRectCaptureCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: normMock.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: '',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      backgroundShapes: [
        { kind: 'rounded_rect', x: 0.5, y: 0.5, w: 0.5, h: 0.25, r: 12, fill: '#38bdf8' },
      ],
    } as never,
    driverState: {
      energyPulse: 0, beatPulse: 0, amplitude: 0, bass: 0, mid: 0, high: 0, bpm: 120,
      wordIndex: 0, spokenWords: [], activeWord: '', isSpeaking: false, progress: 0.5, timeSec: 0.5,
    } as never,
    globalSec: 1,
    localSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#e2e8f0',
  });
  const pathBounds = normMock.paths
    .filter((pts) => pts.length >= 4)
    .map((pts) => {
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
    });
  const normRect =
    normMock.rectCalls.find((c) => Math.abs(c.w - 540) < 10 && Math.abs(c.h - 480) < 10) ??
    pathBounds.find(
      (b) => Math.abs(b.w - 540) < 100 && Math.abs(b.h - 480) < 100 && b.minX > 150 && b.minY > 500,
    );
  assert.ok(
    normRect,
    `Expected normalized 0.5x0.25 rounded_rect with r:12 to render at ~540x480px, rects=${JSON.stringify(normMock.rectCalls.slice(0, 6))}, paths=${JSON.stringify(pathBounds.slice(0, 6))}`,
  );
  assert.equal(normMock.stackDepth(), 0);
});

test('Fix 5: style:custom rig with explicit pivotX/pivotY and partKeyframes skips destructive gap-snap and belt-clamp', () => {
  const mock = createRectCaptureCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: mock.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: '',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'pandit_rig',
          name: 'Pandit',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          scale: 1,
          partKeyframes: [
            { t: 0, partRole: 'left_arm', rotateDeg: -10 },
            { t: 1, partRole: 'left_arm', rotateDeg: 10 },
          ],
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 38, h: 52, fill: '#f97316' },
            // Explicitly pivoted belt strip positioned lower than torso maxY
            { kind: 'rect', partRole: 'torso', x: 0, y: 36, w: 40, h: 6, fill: '#eab308', pivotX: 0, pivotY: 36 },
            { kind: 'rect', partRole: 'left_arm', x: -26, y: -12, w: 10, h: 24, fill: '#f5c7a5', pivotX: -26, pivotY: -24 },
            { kind: 'circle', partRole: 'left_arm', x: -26, y: 18, r: 5, fill: '#f5c7a5', pivotX: -26, pivotY: 13 },
            { kind: 'circle', partRole: 'head', cx: 0, cy: -42, r: 18, fill: '#f5c7a5' },
          ],
        },
      ],
    } as never,
    driverState: {
      energyPulse: 0, beatPulse: 0, amplitude: 0, bass: 0, mid: 0, high: 0, bpm: 120,
      wordIndex: 0, spokenWords: [], activeWord: '', isSpeaking: false, progress: 0.5, timeSec: 0.5,
    } as never,
    globalSec: 1,
    localSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#f59e0b',
    metallicAccent: '#e2e8f0',
  });
  // Verify the explicitly pivoted belt strip stayed at its authored vertical offset (ty relative to torso tx/ty differs by > 30px)
  const beltDraw = mock.rectCalls.find((c) => Math.abs(c.w - 40) < 2 && Math.abs(c.h - 6) < 2);
  const torsoDraw = mock.rectCalls.find((c) => Math.abs(c.w - 38) < 2 && Math.abs(c.h - 52) < 2);
  assert.ok(beltDraw && torsoDraw, 'Expected both torso and belt rects to render');
  assert.ok(
    beltDraw.ty - torsoDraw.ty >= 30,
    `Expected authored belt to stay below torso (delta >= 30), got delta=${beltDraw.ty - torsoDraw.ty}`,
  );
  assert.equal(mock.stackDepth(), 0);
});
