import assert from 'node:assert/strict';
import test from 'node:test';

import {
  drawPerspectiveRoad,
  drawSpriteSheetFrame,
  projectRoadPoint,
  resolveSpriteSheetFrame,
} from './spriteAndRoadRenderer';
import {
  collectBlueprintShotImageUrls,
  drawBlueprint2dScene,
} from './blueprint2dSceneEngine';
import { parseAndValidatePresetJson } from './cinemaStyleStore';
import { runBlueprintImportPreflight, validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { resolveBlueprintAssetLibraryShots } from './blueprintContractSanitizer';
import {
  __resetBlueprintImageCacheForTests,
  storeDecodedBlueprintImage,
} from './blueprintImageCache';
import {
  computeCinematicCameraFrame,
  drawBlueprintCustomLayers,
  normalizeBlueprintImageSrc,
} from './blueprintCinematicFx';

interface MockCanvasResult {
  ctx: CanvasRenderingContext2D;
  drawImageCalls: unknown[][];
  saveCount: () => number;
  restoreCount: () => number;
  scaleCalls: Array<[number, number]>;
  gradientCalls: () => number;
  shadowBlurWrites: number[];
  filterWrites: string[];
  fillCount: () => number;
}

function createMockCtx(width = 1080, height = 1920): MockCanvasResult {
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const drawImageCalls: unknown[][] = [];
  const scaleCalls: Array<[number, number]> = [];
  const shadowBlurWrites: number[] = [];
  const filterWrites: string[] = [];
  let saves = 0;
  let restores = 0;
  let gradients = 0;
  let fills = 0;
  let _shadowBlur = 0;
  let _filter = 'none';

  const ctx = {
    save: () => {
      saves += 1;
    },
    restore: () => {
      restores += 1;
    },
    translate: noop,
    scale: (x: number, y: number) => {
      scaleCalls.push([x, y]);
    },
    rotate: noop,
    transform: noop,
    setTransform: noop,
    resetTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: () => {
      fills += 1;
    },
    stroke: noop,
    clip: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    getLineDash: () => [],
    lineDashOffset: 0,
    drawImage: (...args: unknown[]) => {
      drawImageCalls.push(args);
    },
    measureText: (txt: string) => ({
      width: txt.length * 10,
      actualBoundingBoxAscent: 12,
      actualBoundingBoxDescent: 4,
    }),
    createLinearGradient: () => {
      gradients += 1;
      return gradStub;
    },
    createRadialGradient: () => {
      gradients += 1;
      return gradStub;
    },
    createConicGradient: () => {
      gradients += 1;
      return gradStub;
    },
    createPattern: () => null,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    get shadowBlur() {
      return _shadowBlur;
    },
    set shadowBlur(v: number) {
      _shadowBlur = v;
      shadowBlurWrites.push(v);
    },
    get filter() {
      return _filter;
    },
    set filter(v: string) {
      _filter = v;
      filterWrites.push(v);
    },
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    imageSmoothingEnabled: true,
    canvas: { width, height },
  } as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    drawImageCalls,
    saveCount: () => saves,
    restoreCount: () => restores,
    scaleCalls,
    gradientCalls: () => gradients,
    shadowBlurWrites,
    filterWrites,
    fillCount: () => fills,
  };
}

test('resolveSpriteSheetFrame slices grid cells accurately and respects frameCount, startFrame/endFrame, loop, pingPong, flipX', () => {
  const sheet = { cols: 4, rows: 2, frameCount: 6, fps: 10, loop: true };
  // Frame 0 at t=0
  const f0 = resolveSpriteSheetFrame(sheet, 400, 200, 0);
  assert.deepEqual(f0, {
    frameIndex: 0,
    col: 0,
    row: 0,
    sx: 0,
    sy: 0,
    sw: 100,
    sh: 100,
    flipX: false,
  });

  // Frame 5 at t=0.5 (row 1, col 1)
  const f5 = resolveSpriteSheetFrame(sheet, 400, 200, 0.5);
  assert.equal(f5.frameIndex, 5);
  assert.equal(f5.col, 1);
  assert.equal(f5.row, 1);
  assert.equal(f5.sx, 100);
  assert.equal(f5.sy, 100);
  assert.equal(f5.sw, 100);
  assert.equal(f5.sh, 100);

  // Wraps around frameCount=6 (not cols*rows=8)
  const fWrap = resolveSpriteSheetFrame(sheet, 400, 200, 0.6);
  assert.equal(fWrap.frameIndex, 0);

  // Sub-range startFrame..endFrame with loop: false clamps at endFrame
  const ranged = { cols: 4, rows: 2, startFrame: 2, endFrame: 4, fps: 10, loop: false };
  assert.equal(resolveSpriteSheetFrame(ranged, 400, 200, 0).frameIndex, 2);
  assert.equal(resolveSpriteSheetFrame(ranged, 400, 200, 0.1).frameIndex, 3);
  assert.equal(resolveSpriteSheetFrame(ranged, 400, 200, 5.0).frameIndex, 4);

  // Ping-pong over 0..3 -> 0, 1, 2, 3, 2, 1, 0
  const pp = { cols: 4, rows: 1, fps: 1, pingPong: true, loop: true, flipX: true };
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((t) => resolveSpriteSheetFrame(pp, 400, 100, t).frameIndex),
    [0, 1, 2, 3, 2, 1, 0],
  );
  assert.equal(resolveSpriteSheetFrame(pp, 400, 100, 1).flipX, true);

  // Safe clamping on odd image dimensions
  const odd = resolveSpriteSheetFrame({ cols: 3, rows: 3, fps: 1 }, 100, 100, 8);
  assert.ok(odd.sx >= 0 && odd.sx + odd.sw <= 100);
  assert.ok(odd.sy >= 0 && odd.sy + odd.sh <= 100);
  assert.ok(odd.sw >= 1 && odd.sh >= 1);
});

test('drawSpriteSheetFrame uses 9-arg drawImage and balances save/restore on flipX', () => {
  const mock = createMockCtx();
  const fakeImg = { width: 400, height: 200 } as unknown as CanvasImageSource;

  drawSpriteSheetFrame(
    mock.ctx,
    fakeImg,
    { cols: 4, rows: 2, fps: 10, flipX: false },
    400,
    200,
    0.2,
    10,
    20,
    80,
    90,
  );
  assert.equal(mock.drawImageCalls.length, 1);
  assert.deepEqual(mock.drawImageCalls[0], [fakeImg, 200, 0, 100, 100, 10, 20, 80, 90]);
  assert.equal(mock.saveCount(), mock.restoreCount());

  drawSpriteSheetFrame(
    mock.ctx,
    fakeImg,
    { cols: 4, rows: 2, fps: 10, flipX: true },
    400,
    200,
    0.5,
    10,
    20,
    80,
    90,
  );
  assert.equal(mock.drawImageCalls.length, 2);
  assert.deepEqual(mock.drawImageCalls[1], [fakeImg, 100, 100, 100, 100, -40, -45, 80, 90]);
  assert.ok(mock.scaleCalls.some(([sx, sy]) => sx === -1 && sy === 1));
  assert.equal(mock.saveCount(), mock.restoreCount());
});

test('projectRoadPoint maps horizon, bottom, lane edges, curvature, and monotonic perspective scale', () => {
  const cfg = { horizonY: 0.48, roadWidthBottom: 1.2, roadWidthTop: 0.1, curve: 0.5 };
  const w = 1080;
  const h = 1920;

  const farCenter = projectRoadPoint(0, 0, cfg, w, h);
  const nearCenter = projectRoadPoint(1, 0, cfg, w, h);
  const midLeft = projectRoadPoint(0.5, -1, cfg, w, h);
  const midCenter = projectRoadPoint(0.5, 0, cfg, w, h);
  const midRight = projectRoadPoint(0.5, 1, cfg, w, h);

  assert.ok(Math.abs(farCenter.y - 0.48 * h) < 0.01);
  assert.ok(Math.abs(nearCenter.y - h) < 0.01);
  assert.ok(Math.abs(midCenter.x - (midLeft.x + midRight.x) / 2) < 0.01);
  assert.ok(midLeft.x < midCenter.x && midCenter.x < midRight.x);
  assert.ok(farCenter.scale < midCenter.scale && midCenter.scale < nearCenter.scale);
  // Positive curve shifts far horizon more to the right than the near bottom edge
  assert.ok(Math.abs(farCenter.centerX - w * 0.5) > Math.abs(nearCenter.centerX - w * 0.5));
  assert.ok(farCenter.centerX > nearCenter.centerX);
});

test('drawPerspectiveRoad clamps segments to 8..14, uses zero gradients/shadowBlur/filter, and animates across time', () => {
  const low = createMockCtx();
  const rLow = drawPerspectiveRoad(low.ctx, { segments: 2, lanes: 3 }, 1080, 1920, 0);
  assert.equal(rLow.segments, 8);

  const high = createMockCtx();
  const rHigh = drawPerspectiveRoad(high.ctx, { segments: 40, lanes: 3 }, 1080, 1920, 0);
  assert.equal(rHigh.segments, 14);
  assert.equal(high.gradientCalls(), 0);
  assert.equal(high.shadowBlurWrites.filter((v) => v > 0).length, 0);
  assert.equal(high.filterWrites.length, 0);
  assert.equal(high.saveCount(), high.restoreCount());
  assert.ok(high.fillCount() > 0);

  // Confirm animated scroll parity changes emitted stripe draw calls across time
  const fillsT0: string[] = [];
  const fillsT1: string[] = [];
  const capture = (arr: string[]) => {
    const m = createMockCtx();
    const origFill = m.ctx.fill as () => void;
    m.ctx.fill = () => {
      arr.push(String(m.ctx.fillStyle));
      origFill.call(m.ctx);
    };
    return m;
  };
  drawPerspectiveRoad(capture(fillsT0).ctx, { segments: 12, lanes: 3, speed: 1 }, 1080, 1920, 0);
  drawPerspectiveRoad(capture(fillsT1).ctx, { segments: 12, lanes: 3, speed: 1 }, 1080, 1920, 0.25);
  assert.notDeepEqual(fillsT0, fillsT1);
});

test('collectBlueprintShotImageUrls picks up spriteSheet.src on backgroundShapes, characters, and props', () => {
  const bgSheet = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';
  const charSheet = 'https://example.com/hero-walk.png';
  const propSheet = 'https://example.com/lamp-glow.png';

  const urls = collectBlueprintShotImageUrls(
    {
      scenes: [
        {
          customAnim: {
            blueprintShot: {
              backgroundShapes: [
                {
                  kind: 'image',
                  x: 50,
                  y: 50,
                  w: 20,
                  h: 20,
                  spriteSheet: { src: bgSheet, cols: 4, rows: 1, fps: 8 },
                },
              ],
              characters: [
                {
                  id: 'hero',
                  name: 'Hero',
                  spriteSheet: { src: charSheet, cols: 4, rows: 2, fps: 12 },
                },
              ],
              props: [
                {
                  id: 'lamp',
                  type: 'street_lamp',
                  spriteSheet: { src: propSheet, cols: 2, rows: 2, fps: 6 },
                },
              ],
            },
          },
        },
      ],
    } as never,
    0,
  );

  assert.ok(urls.has(bgSheet), 'Expected backgroundShapes spriteSheet.src to be preloaded');
  assert.ok(urls.has(charSheet), 'Expected character spriteSheet.src to be preloaded');
  assert.ok(urls.has(propSheet), 'Expected prop spriteSheet.src to be preloaded');
});

test('parseAndValidatePresetJson preserves spriteSheet and perspective_road config & aliases', () => {
  const input = {
    version: '4.0',
    title: 'Phase 3 Test',
    shots: [
      {
        narration: 'Driving into sunset',
        durationSec: 4,
        backgroundShapes: [
          {
            kind: 'road_perspective',
            horizonY: 0.46,
            roadWidthBottom: 1.3,
            roadWidthTop: 0.08,
            lanes: 4,
            speed: 1.4,
            curve: -0.25,
            asphaltColor: '#111827',
            stripeColor: '#FDE047',
            shoulderColor: '#4B5563',
            useGlobalTime: false,
            segments: 99,
          },
          {
            kind: 'image',
            x: 50,
            y: 50,
            w: 18,
            h: 18,
            spriteSheet: {
              src: 'https://example.com/fx.png',
              cols: 4,
              rows: 2,
              frameCount: 7,
              fps: 15,
              loop: true,
              pingPong: true,
              startFrame: 1,
              endFrame: 6,
              useGlobalTime: false,
              flipX: true,
            },
          },
        ],
        characters: [
          {
            id: 'runner',
            name: 'Runner',
            spriteSheet: {
              src: 'https://example.com/runner.png',
              cols: 6,
              rows: 1,
              fps: 12,
            },
          },
        ],
        props: [
          {
            id: 'torch',
            type: 'campfire',
            spriteUrl: 'https://example.com/torch.png',
            spriteSheet: {
              src: 'https://example.com/torch-sheet.png',
              cols: 3,
              rows: 1,
              fps: 10,
            },
          },
        ],
      },
    ],
  };

  const parsed = parseAndValidatePresetJson(JSON.stringify(input));
  assert.equal(parsed.ok, true, parsed.ok ? '' : parsed.error);
  if (!parsed.ok) return;

  const shot = parsed.preset.shots?.[0];
  assert.ok(shot);
  const road = shot?.backgroundShapes?.[0];
  assert.equal(road?.kind, 'perspective_road');
  assert.equal(road?.horizonY, 0.46);
  assert.equal(road?.roadWidthBottom, 1.3);
  assert.equal(road?.roadWidthTop, 0.08);
  assert.equal(road?.lanes, 4);
  assert.equal(road?.speed, 1.4);
  assert.equal(road?.curve, -0.25);
  assert.equal(road?.asphaltColor, '#111827');
  assert.equal(road?.stripeColor, '#FDE047');
  assert.equal(road?.shoulderColor, '#4B5563');
  assert.equal(road?.useGlobalTime, false);
  assert.equal(road?.segments, 14);

  const imgShape = shot?.backgroundShapes?.[1];
  assert.equal(imgShape?.spriteSheet?.src, 'https://example.com/fx.png');
  assert.equal(imgShape?.spriteSheet?.cols, 4);
  assert.equal(imgShape?.spriteSheet?.rows, 2);
  assert.equal(imgShape?.spriteSheet?.frameCount, 7);
  assert.equal(imgShape?.spriteSheet?.fps, 15);
  assert.equal(imgShape?.spriteSheet?.pingPong, true);
  assert.equal(imgShape?.spriteSheet?.startFrame, 1);
  assert.equal(imgShape?.spriteSheet?.endFrame, 6);
  assert.equal(imgShape?.spriteSheet?.useGlobalTime, false);
  assert.equal(imgShape?.spriteSheet?.flipX, true);

  const charSpec = shot?.characters?.[0];
  assert.equal(charSpec?.spriteSheet?.src, 'https://example.com/runner.png');
  assert.equal(charSpec?.spriteSheet?.cols, 6);

  const propSpec = shot?.props?.[0];
  assert.equal(propSpec?.spriteUrl, 'https://example.com/torch.png');
  assert.equal(propSpec?.spriteSheet?.src, 'https://example.com/torch-sheet.png');
});

test('runBlueprintImportPreflight emits warning-only findings for invalid spriteSheet grids and perspective_road bounds, and validateAndAutoFixBlueprint has zero UNKNOWN_SHAPE_KEY warnings', () => {
  const preflight = runBlueprintImportPreflight({
    version: '4.0',
    title: 'Warning Check',
    shots: [
      {
        narration: 'Testing warnings',
        durationSec: 3,
        backgroundShapes: [
          {
            kind: 'perspective_road',
            segments: 24,
            lanes: 12,
          },
          {
            kind: 'image',
            x: 50,
            y: 50,
            w: 10,
            h: 10,
            spriteSheet: { src: 'https://example.com/bad.png', cols: 2, rows: 2, frameCount: 9 },
          },
        ],
        characters: [
          {
            id: 'c1',
            name: 'C1',
            spriteSheet: { src: 'https://example.com/c1.png', cols: 0, rows: 2 },
          },
        ],
      },
    ],
  });

  const warnCodes = new Set(preflight.findings.filter((f) => f.severity === 'warning').map((w) => w.code));
  assert.equal(preflight.blocking, false);
  assert.ok(warnCodes.has('PERSPECTIVE_ROAD_SEGMENTS_HIGH'), `Missing segments warning: ${[...warnCodes].join(',')}`);
  assert.ok(warnCodes.has('PERSPECTIVE_ROAD_LANES_RANGE'), `Missing lanes warning: ${[...warnCodes].join(',')}`);
  assert.ok(warnCodes.has('SPRITE_SHEET_INVALID_GRID'), `Missing grid warning: ${[...warnCodes].join(',')}`);

  const validated = validateAndAutoFixBlueprint({
    version: '4.0',
    title: 'Clean Phase 3 Keys',
    shots: [
      {
        narration: 'Clean check',
        durationSec: 3,
        backgroundShapes: [
          {
            kind: 'perspective_road',
            horizonY: 0.48,
            roadWidthBottom: 1.25,
            roadWidthTop: 0.1,
            lanes: 3,
            speed: 1.2,
            curve: 0.1,
            asphaltColor: '#1F2937',
            stripeColor: '#F8FAFC',
            shoulderColor: '#6B7280',
            useGlobalTime: true,
            segments: 12,
          },
          {
            kind: 'image',
            x: 50,
            y: 50,
            w: 10,
            h: 10,
            spriteSheet: { src: 'https://example.com/ok.png', cols: 4, rows: 2, fps: 12 },
          },
        ],
      },
    ],
  });
  const unknownShapeWarnings = validated.warnings.filter((w) => w.code === 'UNKNOWN_SHAPE_KEY');
  assert.equal(unknownShapeWarnings.length, 0, `Unexpected UNKNOWN_SHAPE_KEY warnings: ${unknownShapeWarnings.map((w) => w.path).join(', ')}`);
});

test('drawBlueprint2dScene renders perspective_road cleanly with balanced save/restore and zero shadowBlur', () => {
  const mock = createMockCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: mock.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: 'Open highway night drive',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      backgroundShapes: [
        {
          kind: 'perspective_road',
          horizonY: 0.48,
          roadWidthBottom: 1.25,
          roadWidthTop: 0.1,
          lanes: 3,
          speed: 1.2,
          curve: 0.15,
          segments: 12,
        },
      ],
    },
    driverState: {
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
      timeSec: 1.2,
    } as never,
    globalSec: 1.2,
    localSec: 1.2,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#e2e8f0',
  });

  assert.equal(mock.saveCount(), mock.restoreCount());
  assert.equal(mock.shadowBlurWrites.filter((v) => v > 0).length, 0);
  assert.equal(mock.filterWrites.length, 0);
  assert.ok(mock.fillCount() >= 12);
});

test('resolveBlueprintAssetLibraryShots resolves #/assetLibrary/media/<key> inside spriteSheet.src, group children, characters, props, and layers', () => {
  const sheetSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100" width="400" height="100">' +
    '<rect x="0" y="0" width="100" height="100" fill="#ef4444"/>' +
    '<rect x="100" y="0" width="100" height="100" fill="#22c55e"/>' +
    '<rect x="200" y="0" width="100" height="100" fill="#3b82f6"/>' +
    '<rect x="300" y="0" width="100" height="100" fill="#eab308"/>' +
    '</svg>';

  const [resolved] = resolveBlueprintAssetLibraryShots(
    [
      {
        narration: 'Sprite sheet expansion test',
        background: 'blank_canvas',
        backgroundShapes: [
          {
            kind: 'image',
            src: '#/assetLibrary/media/test_sprite_4f',
            x: 50,
            y: 50,
            w: 30,
            h: 15,
            spriteSheet: { cols: 4, rows: 1, frameCount: 4, fps: 4, loop: true },
          },
          {
            kind: 'image',
            x: 20,
            y: 30,
            w: 15,
            h: 15,
            spriteSheet: { src: '#/assetLibrary/media/test_sprite_4f', cols: 4, rows: 1, fps: 4 },
          },
          {
            kind: 'group',
            x: 50,
            y: 50,
            children: [
              {
                kind: 'image',
                x: 0,
                y: 0,
                w: 10,
                h: 10,
                spriteSheet: { src: 'media:test_sprite_4f', cols: 4, rows: 1, fps: 4 },
              },
            ],
          },
        ],
        characters: [
          {
            id: 'hero',
            name: 'Hero',
            spriteUrl: '#/assetLibrary/media/test_sprite_4f',
            spriteSheet: { src: '#/assetLibrary/media/test_sprite_4f', cols: 4, rows: 1, fps: 4 },
          },
        ],
        props: [
          {
            id: 'coin',
            type: 'custom',
            spriteUrl: '#/assetLibrary/media/test_sprite_4f',
            spriteSheet: { src: '#/assetLibrary/media/test_sprite_4f', cols: 4, rows: 1, fps: 4 },
          },
        ],
        layers: [
          {
            id: 'fx_layer',
            kind: 'shapes',
            zDepth: 1,
            shapes: [
              {
                kind: 'image',
                x: 50,
                y: 50,
                w: 20,
                h: 20,
                spriteSheet: { src: '#/assetLibrary/media/test_sprite_4f', cols: 4, rows: 1, fps: 4 },
              },
            ],
          },
        ],
      } as never,
    ],
    { media: { test_sprite_4f: { svg: sheetSvg } } },
  );

  assert.equal(resolved.backgroundShapes?.[0]?.src, sheetSvg);
  assert.equal(resolved.backgroundShapes?.[1]?.spriteSheet?.src, sheetSvg);
  assert.equal(resolved.backgroundShapes?.[2]?.children?.[0]?.spriteSheet?.src, sheetSvg);
  assert.equal(resolved.characters?.[0]?.spriteUrl, sheetSvg);
  assert.equal(resolved.characters?.[0]?.spriteSheet?.src, sheetSvg);
  assert.equal(resolved.props?.[0]?.spriteUrl, sheetSvg);
  assert.equal(resolved.props?.[0]?.spriteSheet?.src, sheetSvg);
  assert.equal(resolved.layers?.[0]?.shapes?.[0]?.spriteSheet?.src, sheetSvg);
});

test('Shot 2 regression: unresolved #/assetLibrary/media/<key> + spriteSheet renders identically on backgroundShapes, props, characters, and layers once preloaded', () => {
  __resetBlueprintImageCacheForTests();
  const sheetSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100" width="400" height="100">' +
    '<rect x="0" y="0" width="100" height="100" fill="#ef4444"/>' +
    '<rect x="100" y="0" width="100" height="100" fill="#22c55e"/>' +
    '<rect x="200" y="0" width="100" height="100" fill="#3b82f6"/>' +
    '<rect x="300" y="0" width="100" height="100" fill="#eab308"/>' +
    '</svg>';
  const svgDataUri = `data:image/svg+xml;base64,${Buffer.from(sheetSvg).toString('base64')}`;

  // Base64 whitespace cleanup regression check
  const wrappedPng = 'data:image/png;base64,iVBORw0K\n GgoAAAANSUhEUg==';
  assert.equal(
    normalizeBlueprintImageSrc(wrappedPng),
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
  );

  const shot = {
    narration: 'Sprite sheet runtime alias test',
    background: 'blank_canvas',
    hideHud: true,
    hideCaption: true,
    backgroundShapes: [
      {
        kind: 'image' as const,
        src: '#/assetLibrary/media/test_sprite_4f',
        x: 50,
        y: 50,
        w: 30,
        h: 15,
        spriteSheet: { cols: 4, rows: 1, frameCount: 4, fps: 4, loop: true },
      },
    ],
    characters: [
      {
        id: 'runner',
        name: 'Runner',
        x: 0.3,
        y: 0.72,
        spriteSheet: { src: '#/assetLibrary/media/test_sprite_4f', cols: 4, rows: 1, frameCount: 4, fps: 4, loop: true },
      },
    ],
    props: [
      {
        id: 'beacon',
        type: 'custom' as const,
        x: 0.7,
        y: 0.65,
        scale: 1,
        spriteSheet: { src: '#/assetLibrary/media/test_sprite_4f', cols: 4, rows: 1, frameCount: 4, fps: 4, loop: true },
      },
    ],
  };

  // Preloading via collectBlueprintShotImageUrls registers the media-ref alias
  const urls = collectBlueprintShotImageUrls(
    {
      assetLibrary: { media: { test_sprite_4f: { dataUri: svgDataUri } } },
      scenes: [{ customAnim: { blueprintShot: shot } }],
    } as never,
    0,
  );
  assert.equal(urls.size, 1);
  const [cachedKey] = Array.from(urls);
  const fakeImg = { width: 400, height: 100 } as unknown as HTMLImageElement;
  storeDecodedBlueprintImage(cachedKey, fakeImg);

  // Frame at localSec = 0.50 (fps=4 => frameIndex=2 => sx=200, sy=0, sw=100, sh=100)
  const mock = createMockCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: mock.ctx,
    width: 1080,
    height: 1920,
    shot: shot as never,
    driverState: {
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
    } as never,
    globalSec: 2.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#e2e8f0',
  });

  // Expect 3 distinct 9-arg sprite-sheet blits (backgroundShape + character + prop), all on frame 2 (sx=200)
  const nineArgBlits = mock.drawImageCalls.filter((args) => args.length === 9);
  assert.equal(nineArgBlits.length, 3, `Expected 3 spriteSheet 9-arg blits (bg+char+prop), got ${nineArgBlits.length}`);
  for (const args of nineArgBlits) {
    assert.deepEqual(args.slice(1, 5), [200, 0, 100, 100]);
  }
  assert.equal(mock.saveCount(), mock.restoreCount());

  // Also verify blueprintCinematicFx drawBlueprintCustomLayers slices spriteSheet on frame 3 (localSec=0.75 => sx=300)
  const layerMock = createMockCtx(1080, 1920);
  const layerCamFrame = computeCinematicCameraFrame({
    width: 1080,
    height: 1920,
    shot: shot as never,
    sceneProgress: 0.75,
    pulse: 0,
    globalSec: 2.75,
  });
  drawBlueprintCustomLayers({
    ctx: layerMock.ctx,
    width: 1080,
    height: 1920,
    camFrame: layerCamFrame,
    layers: [
      {
        id: 'fx_layer',
        kind: 'shapes',
        zDepth: 1,
        shapes: [
          {
            kind: 'image',
            src: '#/assetLibrary/media/test_sprite_4f',
            x: 50,
            y: 50,
            w: 40,
            h: 40,
            spriteSheet: { cols: 4, rows: 1, frameCount: 4, fps: 4, loop: true },
          },
        ],
      },
    ] as never,
    zMin: 0,
    zMax: 10,
    sceneProgress: 0.75,
    localSec: 0.75,
    globalSec: 2.75,
    accent: '#38bdf8',
  });
  const layerBlits = layerMock.drawImageCalls.filter((args) => args.length === 9);
  assert.equal(layerBlits.length, 1, 'Expected layer kind:image spriteSheet to blit via 9-arg drawImage');
  assert.deepEqual(layerBlits[0].slice(1, 5), [300, 0, 100, 100]);
  __resetBlueprintImageCacheForTests();
});
