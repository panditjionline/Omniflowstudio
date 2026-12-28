import assert from 'node:assert/strict';
import test from 'node:test';
import { drawZoomBlurTransitionFrame } from './mp4Renderer';

function createTrackedCtx(initialWidth = 1080, initialHeight = 1920) {
  let depth = 0;
  let minDepth = 0;
  let maxDepth = 0;
  const filterWrites: string[] = [];
  const drawCalls: Array<{ source: unknown; w: number; h: number }> = [];
  let _filter = 'none';

  const ctx = {
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    get filter() {
      return _filter;
    },
    set filter(val: string) {
      filterWrites.push(String(val));
      _filter = val;
    },
    save() {
      depth += 1;
      maxDepth = Math.max(maxDepth, depth);
    },
    restore() {
      depth -= 1;
      minDepth = Math.min(minDepth, depth);
    },
    setTransform() {},
    translate() {},
    scale() {},
    clearRect() {},
    drawImage(source: unknown, _x: number, _y: number, w: number, h: number) {
      drawCalls.push({ source, w, h });
    },
    canvas: { width: initialWidth, height: initialHeight },
  } as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    getBalance: () => ({ depth, minDepth, maxDepth }),
    filterWrites,
    drawCalls,
  };
}

test('zoom_blur transition emits zero ctx.filter writes, downscales via scratch canvas, and keeps save/restore balanced at 0', () => {
  const target = createTrackedCtx(1080, 1920);
  const scratch = createTrackedCtx(1080, 1920);
  const scratchCanvas = { width: 1080, height: 1920 } as unknown as HTMLCanvasElement;
  const sourceA = { tag: 'sceneA' } as unknown as CanvasImageSource;
  const sourceB = { tag: 'sceneB' } as unknown as CanvasImageSource;

  // Mid-transition frame (strong blur): uses downscaled scratch canvas, zero ctx.filter writes
  drawZoomBlurTransitionFrame(target.ctx, sourceA, sourceB, 1080, 1920, 0.25, {
    canvas: scratchCanvas,
    ctx: scratch.ctx,
  });

  assert.equal(target.filterWrites.length, 0, 'target ctx.filter must never be written');
  assert.equal(scratch.filterWrites.length, 0, 'scratch ctx.filter must never be written');
  assert.deepEqual(target.getBalance(), { depth: 0, minDepth: 0, maxDepth: 1 });
  assert.deepEqual(scratch.getBalance(), { depth: 0, minDepth: 0, maxDepth: 1 });
  assert.ok(scratchCanvas.width < 1080 && scratchCanvas.width >= 32, 'scratch canvas must downscale');
  assert.ok(scratchCanvas.height < 1920 && scratchCanvas.height >= 32, 'scratch canvas must downscale');
  assert.equal(target.drawCalls.length, 2);
  assert.equal(target.drawCalls[1]?.source, scratchCanvas, 'incoming scene must blit from downscaled scratch');

  // Near-end frame (blurPx <= 0.45): bypasses scratch canvas and draws sharp sourceB directly
  const endTarget = createTrackedCtx(1080, 1920);
  const endScratch = createTrackedCtx(1080, 1920);
  drawZoomBlurTransitionFrame(endTarget.ctx, sourceA, sourceB, 1080, 1920, 0.98, {
    canvas: scratchCanvas,
    ctx: endScratch.ctx,
  });
  assert.equal(endTarget.filterWrites.length, 0);
  assert.equal(endScratch.drawCalls.length, 0, 'sharp end frame must skip scratch pass');
  assert.equal(endTarget.drawCalls[1]?.source, sourceB);
  assert.deepEqual(endTarget.getBalance(), { depth: 0, minDepth: 0, maxDepth: 1 });
});
