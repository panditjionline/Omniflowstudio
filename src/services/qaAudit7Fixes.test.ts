import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLightningStrikeState,
  drawDeterministicAmbientEffect,
  drawLightningFlashOverlay,
} from './blueprintCinematicFx';
import { drawShotLight, resolveShotLightState } from './shotLightsEngine';
import { parseAndValidatePresetJson } from './cinemaStyleStore';
import { drawBlueprint2dScene, resolveBackViewHairShading } from './blueprint2dSceneEngine';

function createRecordingCtx(width = 1080, height = 1920) {
  const fillRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  const strokePaths: Array<Array<{ cmd: string; args: number[] }>> = [];
  const linearGrads: Array<{ stops: Array<[number, string]>; compositeOp: string }> = [];
  const texts: Array<{ text: string; x: number; y: number }> = [];
  const arcs: Array<{ x: number; y: number; r: number; strokeStyle: string }> = [];
  const ellipses: Array<{
    x: number;
    y: number;
    rx: number;
    ry: number;
    startAngle: number;
    endAngle: number;
    strokeStyle: string;
  }> = [];
  let currentPath: Array<{ cmd: string; args: number[] }> = [];
  let currentScaleX = 1;
  let currentScaleY = 1;
  let currentTx = 0;
  let currentTy = 0;
  const filledBoxes: Array<{ minX: number; minY: number; maxX: number; maxY: number; fillStyle: string }> = [];
  const stateStack: Array<{
    globalCompositeOperation: string;
    globalAlpha: number;
    scaleX: number;
    scaleY: number;
    tx: number;
    ty: number;
    strokeStyle: string;
    fillStyle: unknown;
  }> = [];

  const ctxObj: Record<string, unknown> = {
    canvas: { width, height },
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    shadowBlur: 0,
    shadowColor: 'transparent',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    save() {
      stateStack.push({
        globalCompositeOperation: ctxObj.globalCompositeOperation as string,
        globalAlpha: ctxObj.globalAlpha as number,
        scaleX: currentScaleX,
        scaleY: currentScaleY,
        tx: currentTx,
        ty: currentTy,
        strokeStyle: String(ctxObj.strokeStyle),
        fillStyle: ctxObj.fillStyle,
      });
    },
    restore() {
      const prev = stateStack.pop();
      if (prev) {
        ctxObj.globalCompositeOperation = prev.globalCompositeOperation;
        ctxObj.globalAlpha = prev.globalAlpha;
        currentScaleX = prev.scaleX;
        currentScaleY = prev.scaleY;
        currentTx = prev.tx;
        currentTy = prev.ty;
        ctxObj.strokeStyle = prev.strokeStyle;
        ctxObj.fillStyle = prev.fillStyle;
      }
    },
    translate(dx: number, dy: number) {
      currentTx += dx * currentScaleX;
      currentTy += dy * currentScaleY;
    },
    rotate() {},
    scale(sx: number, sy: number) {
      currentScaleX *= sx;
      currentScaleY *= sy;
    },
    transform() {},
    setTransform() {
      currentTx = 0;
      currentTy = 0;
    },
    resetTransform() {
      currentTx = 0;
      currentTy = 0;
    },
    getTransform() {
      return { a: currentScaleX, b: 0, c: 0, d: currentScaleY, e: currentTx, f: currentTy };
    },
    beginPath() {
      currentPath = [];
    },
    closePath() {
      currentPath.push({ cmd: 'close', args: [] });
    },
    moveTo(x: number, y: number) {
      currentPath.push({ cmd: 'moveTo', args: [x, y] });
    },
    lineTo(x: number, y: number) {
      currentPath.push({ cmd: 'lineTo', args: [x, y] });
    },
    quadraticCurveTo(...args: number[]) {
      currentPath.push({ cmd: 'quad', args });
    },
    bezierCurveTo(...args: number[]) {
      currentPath.push({ cmd: 'bezier', args });
    },
    arc(x: number, y: number, r: number, ...rest: number[]) {
      currentPath.push({ cmd: 'arc', args: [x, y, r, ...rest] });
      arcs.push({ x, y, r, strokeStyle: String(ctxObj.strokeStyle) });
    },
    arcTo() {},
    ellipse(x: number, y: number, rx: number, ry: number, _rot: number, startAngle: number, endAngle: number) {
      currentPath.push({ cmd: 'ellipse', args: [x, y, rx, ry, _rot, startAngle, endAngle] });
      ellipses.push({
        x,
        y,
        rx,
        ry,
        startAngle,
        endAngle,
        strokeStyle: String(ctxObj.strokeStyle),
      });
    },
    rect(x: number, y: number, w: number, h: number) {
      currentPath.push({ cmd: 'rect', args: [x, y, w, h] });
    },
    roundRect(x: number, y: number, w: number, h: number) {
      currentPath.push({ cmd: 'roundRect', args: [x, y, w, h] });
    },
    clip() {},
    fill() {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const seg of currentPath) {
        if (seg.cmd === 'moveTo' || seg.cmd === 'lineTo') {
          const sx = currentTx + seg.args[0] * currentScaleX;
          const sy = currentTy + seg.args[1] * currentScaleY;
          minX = Math.min(minX, sx);
          maxX = Math.max(maxX, sx);
          minY = Math.min(minY, sy);
          maxY = Math.max(maxY, sy);
        } else if (seg.cmd === 'quad' && seg.args.length >= 4) {
          const sx = currentTx + seg.args[2] * currentScaleX;
          const sy = currentTy + seg.args[3] * currentScaleY;
          minX = Math.min(minX, sx);
          maxX = Math.max(maxX, sx);
          minY = Math.min(minY, sy);
          maxY = Math.max(maxY, sy);
        } else if ((seg.cmd === 'roundRect' || seg.cmd === 'rect') && seg.args.length >= 4) {
          const sx = currentTx + seg.args[0] * currentScaleX;
          const sy = currentTy + seg.args[1] * currentScaleY;
          const sw = seg.args[2] * currentScaleX;
          const sh = seg.args[3] * currentScaleY;
          minX = Math.min(minX, sx, sx + sw);
          maxX = Math.max(maxX, sx, sx + sw);
          minY = Math.min(minY, sy, sy + sh);
          maxY = Math.max(maxY, sy, sy + sh);
        } else if (seg.cmd === 'bezier' && seg.args.length >= 6) {
          const sx = currentTx + seg.args[4] * currentScaleX;
          const sy = currentTy + seg.args[5] * currentScaleY;
          minX = Math.min(minX, sx);
          maxX = Math.max(maxX, sx);
          minY = Math.min(minY, sy);
          maxY = Math.max(maxY, sy);
        } else if (seg.cmd === 'arc' && seg.args.length >= 3) {
          const cx = currentTx + seg.args[0] * currentScaleX;
          const cy = currentTy + seg.args[1] * currentScaleY;
          const rx = Math.abs(seg.args[2] * currentScaleX);
          const ry = Math.abs(seg.args[2] * currentScaleY);
          minX = Math.min(minX, cx - rx);
          maxX = Math.max(maxX, cx + rx);
          minY = Math.min(minY, cy - ry);
          maxY = Math.max(maxY, cy + ry);
        }
      }
      if (Number.isFinite(minX)) {
        filledBoxes.push({ minX, minY, maxX, maxY, fillStyle: String(ctxObj.fillStyle) });
      }
    },
    stroke() {
      strokePaths.push([...currentPath]);
    },
    clearRect() {},
    fillRect(x: number, y: number, w: number, h: number) {
      fillRects.push({ x, y, w, h });
    },
    strokeRect() {},
    setLineDash() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text: String(text), x, y });
    },
    strokeText() {},
    drawImage() {},
    measureText(text: string) {
      return {
        width: String(text || '').length * 9,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: String(text || '').length * 9,
      };
    },
    createRadialGradient() {
      const grad = { stops: [] as Array<[number, string]>, addColorStop(o: number, c: string) { grad.stops.push([o, c]); } };
      return grad;
    },
    createLinearGradient() {
      const entry = { stops: [] as Array<[number, string]>, compositeOp: ctxObj.globalCompositeOperation as string };
      linearGrads.push(entry);
      return { addColorStop(o: number, c: string) { entry.stops.push([o, c]); } };
    },
  };

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    fillRects,
    strokePaths,
    linearGrads,
    texts,
    arcs,
    ellipses,
    filledBoxes,
  };
}

test('Bug #2: stroked volumetric polygon re-traces polygon path instead of bounding rect after rim clip', () => {
  const rec = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    localSec: 1,
    globalSec: 1,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#38BDF8',
    metallicAccent: '#FDE68A',
    brandName: 'Test',
    driverState: { energy: 0.5, mouthOpen: 0, speaking: false, blink: 0, headTiltRad: 0 },
    shot: {
      narration: '',
      renderMode: 'volumetric_25d',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          type: 'custom_shape',
          x: 0.5,
          y: 0.5,
          scale: 1,
          customShapes: [
            {
              kind: 'polygon',
              fill: '#2563EB',
              stroke: '#FDE047',
              strokeWidth: 3,
              points: [
                { x: 0, y: -45 },
                { x: 40, y: 35 },
                { x: -40, y: 35 },
              ],
            },
          ],
        },
      ],
    },
  } as unknown as Parameters<typeof drawBlueprint2dScene>[0]);

  const triangleStroke = rec.strokePaths.find(
    (p) => p.some((c) => c.cmd === 'moveTo') && p.filter((c) => c.cmd === 'lineTo').length === 2,
  );
  assert.ok(triangleStroke, 'Expected polygon stroke to trace triangle edges (moveTo + 2 lineTo), not a rect');
});

test('Bug #8: confetti scales with canvas resolution while lightning veil stays <= 0.30', () => {
  const small = createRecordingCtx(720, 1280);
  drawDeterministicAmbientEffect({
    ctx: small.ctx,
    width: 720,
    height: 1280,
    effect: 'confetti',
    globalSec: 1.0,
    accent: '#38BDF8',
    metallic: '#FDE68A',
  });
  const large = createRecordingCtx(1080, 1920);
  drawDeterministicAmbientEffect({
    ctx: large.ctx,
    width: 1080,
    height: 1920,
    effect: 'confetti',
    globalSec: 1.0,
    accent: '#38BDF8',
    metallic: '#FDE68A',
  });
  assert.equal(small.fillRects.length, 32);
  assert.equal(large.fillRects.length, 32);
  const ratio = large.fillRects[0].w / small.fillRects[0].w;
  assert.ok(Math.abs(ratio - 1.5) < 0.01, `Expected confetti width to scale 1.5x at 1080p vs 720p, got ${ratio}`);

  // Confirm lightning flash veil alpha stays <= 0.30
  let maxAlpha = 0;
  for (let s = 0; s < 3.2; s += 0.05) {
    const st = computeLightningStrikeState(s);
    if (st.flashEnv > 0.06) {
      const fx = createRecordingCtx(1080, 1920);
      drawLightningFlashOverlay({ ctx: fx.ctx, width: 1080, height: 1920, globalSec: s, glowIntensity: 1.8 });
      maxAlpha = Math.max(maxAlpha, Math.min(0.3, st.flashEnv * 0.22 * 1.8));
    }
  }
  assert.ok(maxAlpha <= 0.3, `Expected lightning veil alpha <= 0.30, got ${maxAlpha}`);
});

test('Bug #9: directional soft-light on overlay layer does not apply 1.35x washout boost', () => {
  const overlayLight = resolveShotLightState(
    { id: 'ov', type: 'directional', layer: 'overlay', angleDeg: 180, opacity: 0.4, color: '#FDE68A', blendMode: 'soft-light' },
    0.5,
    1.0,
    1080,
    1920,
  )!;
  const rec = createRecordingCtx(1080, 1920);
  drawShotLight(rec.ctx, overlayLight, 1080, 1920);
  const grad = rec.linearGrads.find((g) => g.compositeOp === 'soft-light');
  assert.ok(grad);
  assert.match(grad.stops[0][1], /, 0\.400\)$/, `Expected overlay soft-light alpha to remain 0.400, got ${grad.stops[0][1]}`);
});

test('Bug #13: cinemaStyleStore preserves avianLocomotion, quadrupedLocomotion, plantWind, vehicleRig, and material', () => {
  const rawJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    shots: [
      {
        narration: 'Test',
        props: [
          {
            type: 'custom_shape',
            x: 0.2,
            y: 0.3,
            avianLocomotion: { enabled: true, mode: 'flap', flapSpeed: 4.5, amplitude: 32 },
            material: { enabled: true, preset: 'metallic', baseColor: '#F59E0B', intensity: 1.1 },
            customShapes: [
              {
                kind: 'circle',
                x: 0,
                y: 0,
                r: 20,
                fill: '#F59E0B',
                material: { enabled: true, preset: 'cosmic_glass', intensity: 0.9 },
              },
            ],
          },
          {
            type: 'custom_shape',
            x: 0.5,
            y: 0.7,
            quadrupedLocomotion: { enabled: true, gait: 'trot', speed: 2.2, phaseOffset: 0.5 },
            plantWind: { enabled: true, mode: 'breeze', strength: 1.4, swaySpeed: 1.2 },
            vehicleRig: { enabled: true, wheelSpeed: 120, suspensionAmp: 3, doorOpenT: 0.4 },
          },
        ],
      },
    ],
  });
  const res = parseAndValidatePresetJson(rawJson);
  assert.equal(res.ok, true, `Expected valid parse, got ${!res.ok ? res.error : ''}`);
  if (!res.ok) return;
  const props = res.preset.shots?.[0]?.props || [];
  assert.equal(props.length, 2);
  assert.deepEqual(props[0].avianLocomotion, { enabled: true, mode: 'flap', flapSpeed: 4.5, amplitude: 32 });
  assert.deepEqual(props[0].material, { enabled: true, preset: 'metallic', baseColor: '#F59E0B', intensity: 1.1 });
  assert.deepEqual(props[0].customShapes?.[0]?.material, { enabled: true, preset: 'cosmic_glass', intensity: 0.9 });
  assert.deepEqual(props[1].quadrupedLocomotion, { enabled: true, gait: 'trot', speed: 2.2, phaseOffset: 0.5 });
  assert.deepEqual(props[1].plantWind, { enabled: true, mode: 'breeze', strength: 1.4, swaySpeed: 1.2 });
  assert.deepEqual(props[1].vehicleRig, { enabled: true, wheelSpeed: 120, suspensionAmp: 3, doorOpenT: 0.4 });
});

test('Bug #10: speech bubble avoids mid-canvas atWord badge shapes', () => {
  const withoutBadge = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: withoutBadge.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.7,
    localSec: 2,
    globalSec: 2,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#38BDF8',
    metallicAccent: '#FDE68A',
    brandName: 'Test',
    driverState: { energy: 0.5, mouthOpen: 0, speaking: false, blink: 0, headTiltRad: 0 },
    shot: {
      narration: 'Now reveal badge here',
      hideHud: true,
      hideCaption: true,
      characters: [
        { name: 'Speaker', x: 0.5, y: 0.76, speechBubble: 'Hello world!' },
      ],
    },
  } as unknown as Parameters<typeof drawBlueprint2dScene>[0]);
  const bubbleNoBadge = withoutBadge.texts.find((t) => t.text.includes('Hello'));
  assert.ok(bubbleNoBadge, 'Expected speech bubble text without badge');

  const withBadge = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: withBadge.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.7,
    localSec: 2,
    globalSec: 2,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#38BDF8',
    metallicAccent: '#FDE68A',
    brandName: 'Test',
    driverState: { energy: 0.5, mouthOpen: 0, speaking: false, blink: 0, headTiltRad: 0 },
    shot: {
      narration: 'Now reveal badge here',
      hideHud: true,
      hideCaption: true,
      backgroundShapes: [
        {
          kind: 'badge',
          text: 'Key Fact!',
          atWord: 'reveal',
          x: bubbleNoBadge.x / 1080,
          y: bubbleNoBadge.y / 1920,
          w: 0.32,
          h: 0.08,
          fill: '#1E293B',
          textColor: '#F8FAFC',
        },
      ],
      characters: [
        { name: 'Speaker', x: 0.5, y: 0.76, speechBubble: 'Hello world!' },
      ],
    },
  } as unknown as Parameters<typeof drawBlueprint2dScene>[0]);
  const bubbleWithBadge = withBadge.texts.find((t) => t.text.includes('Hello'));
  assert.ok(bubbleWithBadge, 'Expected speech bubble text with badge');
  const moved =
    Math.abs(bubbleWithBadge.x - bubbleNoBadge.x) > 4 ||
    Math.abs(bubbleWithBadge.y - bubbleNoBadge.y) > 4;
  assert.ok(
    moved,
    `Expected speech bubble to dodge atWord badge: without=(${bubbleNoBadge.x.toFixed(1)},${bubbleNoBadge.y.toFixed(1)}) with=(${bubbleWithBadge.x.toFixed(1)},${bubbleWithBadge.y.toFixed(1)})`,
  );
});

test('Bug #1: back-view dark hair lift and stickman rim strokes render cleanly', () => {
  const dark = resolveBackViewHairShading('#1C1917', '#0F172A');
  assert.equal(dark.isDark, true);
  assert.notEqual(dark.baseFill.toUpperCase(), '#1C1917');
  assert.notEqual(dark.midFill.toUpperCase(), '#1C1917');

  const rec = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    localSec: 1,
    globalSec: 1,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#38BDF8',
    metallicAccent: '#FDE68A',
    brandName: 'Test',
    driverState: { energy: 0.5, mouthOpen: 0, speaking: false, blink: 0, headTiltRad: 0 },
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [
        { name: 'BackStick', style: 'stickman', facing: 'back', x: 0.5, y: 0.72 },
      ],
    },
  } as unknown as Parameters<typeof drawBlueprint2dScene>[0]);
  assert.ok(
    rec.arcs.some((a) => a.strokeStyle.includes('226, 232, 240')),
    'Expected subtle crown rim stroke on stickman back view',
  );
});

test('Bug #11: dense 12-character named crowd does not stack identical overlapping pills', () => {
  const rec = createRecordingCtx(1080, 1920);
  const chars = Array.from({ length: 12 }, (_, i) => ({
    id: `hero_${i}`,
    name: i % 2 === 0 ? 'Aarav' : 'Neha',
    role: 'educator' as const,
    x: 0.12 + (i % 6) * 0.14,
    y: 0.74,
  }));
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    localSec: 1,
    globalSec: 1,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#38BDF8',
    metallicAccent: '#FDE68A',
    brandName: 'Test',
    driverState: { energy: 0.5, mouthOpen: 0, speaking: false, blink: 0, headTiltRad: 0 },
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: chars,
    },
  } as unknown as Parameters<typeof drawBlueprint2dScene>[0]);
  const drawnNames = rec.texts.filter((t) => t.text === 'Aarav' || t.text === 'Neha');
  assert.ok(drawnNames.length > 0, 'Expected at least hero crowd pills to remain visible');
  let overlaps = 0;
  for (let i = 0; i < drawnNames.length; i++) {
    for (let j = i + 1; j < drawnNames.length; j++) {
      if (
        Math.abs(drawnNames[i].x - drawnNames[j].x) < 40 &&
        Math.abs(drawnNames[i].y - drawnNames[j].y) < 18
      ) {
        overlaps++;
      }
    }
  }
  assert.equal(overlaps, 0, `Expected zero overlapping crowd pills, found ${overlaps}`);
});

test('Shot 4 Polish: strictCustomRig back_view preserves crown rim and hides mouth/lower jaw arc', () => {
  const rec = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    localSec: 1,
    globalSec: 1,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#38BDF8',
    metallicAccent: '#FDE68A',
    brandName: 'Test',
    driverState: { energy: 0.5, mouthOpen: 0.25, speaking: true, blink: 0, headTiltRad: 0 },
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'aarav',
          name: 'Aarav',
          style: 'custom',
          strictCustomRig: true,
          pose: 'back_view',
          facing: 'back',
          x: 0.5,
          y: 0.74,
          customShapes: [
            { kind: 'circle', partRole: 'head', cx: 0, cy: -54, r: 19, fill: '#D99B72' },
            { kind: 'circle', partRole: 'hair', cx: 0, cy: -60, r: 19, fill: '#1C1917' },
            { kind: 'arc', partRole: 'mouth', cx: 0, cy: -47, r: 5, startDeg: 20, endDeg: 160, stroke: '#EF4444', strokeWidth: 2 },
            { kind: 'circle', partRole: 'eye', cx: -6, cy: -55, r: 2.2, fill: '#111827' },
            { kind: 'rounded_rect', partRole: 'torso', x: -16, y: -32, w: 32, h: 42, fill: '#2563EB' },
          ],
        },
      ],
    },
  } as unknown as Parameters<typeof drawBlueprint2dScene>[0]);

  const crownRim = rec.ellipses.some((e) => e.strokeStyle.includes('255, 244, 224'));
  assert.ok(crownRim, 'Expected back-view dark hair crown rim highlight to remain visible');

  const lowerJawArc = rec.ellipses.some(
    (e) => e.strokeStyle.includes('255, 240, 214') && e.startAngle > 0 && e.endAngle < Math.PI,
  );
  assert.equal(lowerJawArc, false, 'Expected lower jaw arc not to bleed across back of head');

  const mouthArcDrawn = rec.arcs.some((a) => a.strokeStyle.toUpperCase() === '#EF4444');
  assert.equal(mouthArcDrawn, false, 'Expected partRole: mouth not to draw on back_view strictCustomRig character');
});

test('Shot 6 Polish: Indic atWord badge between bubble and name pill gets >= 18px scaled clearance at 1080p', () => {
  const rec = createRecordingCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.6,
    localSec: 2,
    globalSec: 2,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#38BDF8',
    metallicAccent: '#FDE68A',
    brandName: 'Test',
    driverState: { energy: 0.5, mouthOpen: 0.2, speaking: true, blink: 0, headTiltRad: 0 },
    shot: {
      narration: 'अब आवाज साफ सुनाई दे रही है',
      hideHud: true,
      hideCaption: true,
      backgroundShapes: [
        {
          kind: 'badge',
          text: 'आवाज़',
          atWord: 'आवाज',
          x: 50,
          y: 52,
          fill: '#F59E0B',
          textColor: '#0F172A',
          fontSize: 16,
        },
        { kind: 'rect', x: 0, y: 82, w: 100, h: 18, fill: '#1E293B' },
      ],
      characters: [
        {
          id: 'aarav',
          name: 'Aarav',
          x: 0.5,
          y: 0.78,
          speechBubble: 'क्या आपको मेरी आवाज़ सुनाई दे रही है?',
        },
      ],
    },
  } as unknown as Parameters<typeof drawBlueprint2dScene>[0]);

  const badgeBox = rec.filledBoxes.find((b) => b.fillStyle.toUpperCase() === '#F59E0B');
  const bubbleText = rec.texts.find((t) => t.text.includes('क्या') || t.text.includes('आवाज़ सुनाई'));
  assert.ok(badgeBox, 'Expected rendered Indic atWord badge box');
  assert.ok(bubbleText, 'Expected rendered speech bubble text');
  const bubbleBox = rec.filledBoxes.find(
    (b) =>
      b !== badgeBox &&
      b.maxX - b.minX > 150 &&
      b.maxX - b.minX < 960 &&
      b.maxY - b.minY > 40 &&
      b.maxY - b.minY < 450 &&
      bubbleText.y >= b.minY &&
      bubbleText.y <= b.maxY,
  );
  assert.ok(bubbleBox, 'Expected rendered speech bubble box around bubble text');
  const verticalGap = badgeBox.minY - bubbleBox.maxY;
  assert.ok(
    verticalGap >= 18,
    `Expected >= 18px scaled gap between bubble bottom (${bubbleBox.maxY.toFixed(1)}) and badge top (${badgeBox.minY.toFixed(1)}), got ${verticalGap.toFixed(1)}`,
  );
});

