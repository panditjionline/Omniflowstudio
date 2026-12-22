import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBlueprintEasing } from './blueprintCinematicFx';
import {
  computeCharacterTurnTransform,
  computeLocomotionStrideAngles,
  drawBlueprint2dScene,
} from './blueprint2dSceneEngine';
import { drawArticulatedCharacter2DStage } from './characterRig2dEngine';

function createPhase3SpyCtx(width = 1080, height = 1920) {
  let matrix = [1, 0, 0, 1, 0, 0]; // [a, b, c, d, e, f]
  const stack: Array<{ matrix: number[]; fillStyle: unknown; strokeStyle: unknown }> = [];
  const drawEvents: Array<{ kind: string; fillStyle?: unknown; text?: string; x?: number; y?: number }> = [];
  const scleraTransforms: Array<{ sx: number; sy: number }> = [];
  const pathPoints: Array<{ x: number; y: number }> = [];
  const fillTexts: Array<{ text: string; x: number; y: number; maxWidth?: number }> = [];
  let clipCalls = 0;

  const applyPt = (x: number, y: number) => ({
    x: matrix[0] * x + matrix[2] * y + matrix[4],
    y: matrix[1] * x + matrix[3] * y + matrix[5],
  });

  const noop = () => {};
  const ctxObj: Record<string, unknown> = {
    canvas: { width, height },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000000',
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
    getTransform: () => ({
      a: matrix[0],
      b: matrix[1],
      c: matrix[2],
      d: matrix[3],
      e: matrix[4],
      f: matrix[5],
    }),
    setTransform: (a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) => {
      matrix = [a, b, c, d, e, f];
    },
    save: () => {
      stack.push({
        matrix: [...matrix],
        fillStyle: ctxObj.fillStyle,
        strokeStyle: ctxObj.strokeStyle,
      });
    },
    restore: () => {
      const top = stack.pop();
      if (top) {
        matrix = top.matrix;
        ctxObj.fillStyle = top.fillStyle;
        ctxObj.strokeStyle = top.strokeStyle;
      }
    },
    translate: (dx: number, dy: number) => {
      const [a, b, c, d, e, f] = matrix;
      matrix = [a, b, c, d, a * dx + c * dy + e, b * dx + d * dy + f];
    },
    scale: (sx: number, sy: number) => {
      const [a, b, c, d, e, f] = matrix;
      matrix = [a * sx, b * sx, c * sy, d * sy, e, f];
    },
    rotate: (rad: number) => {
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const [a, b, c, d, e, f] = matrix;
      matrix = [
        a * cos + c * sin,
        b * cos + d * sin,
        c * cos - a * sin,
        d * cos - b * sin,
        e,
        f,
      ];
    },
    transform: (m11: number, m12: number, m21: number, m22: number, dx: number, dy: number) => {
      const [a, b, c, d, e, f] = matrix;
      matrix = [
        a * m11 + c * m12,
        b * m11 + d * m12,
        a * m21 + c * m22,
        b * m21 + d * m22,
        a * dx + c * dy + e,
        b * dx + d * dy + f,
      ];
    },
    clearRect: noop,
    fillRect: (x: number, y: number, w: number, h: number) => {
      const p = applyPt(x, y);
      drawEvents.push({ kind: 'fillRect', fillStyle: ctxObj.fillStyle, x: p.x, y: p.y });
      pathPoints.push(p, applyPt(x + w, y + h));
    },
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: (x: number, y: number) => {
      pathPoints.push(applyPt(x, y));
    },
    lineTo: (x: number, y: number) => {
      pathPoints.push(applyPt(x, y));
    },
    arc: (x: number, y: number, r: number) => {
      const c = applyPt(x, y);
      pathPoints.push(c, { x: c.x + r, y: c.y + r });
    },
    arcTo: noop,
    ellipse: (x: number, y: number) => {
      pathPoints.push(applyPt(x, y));
    },
    rect: (x: number, y: number, w: number, h: number) => {
      pathPoints.push(applyPt(x, y), applyPt(x + w, y + h));
    },
    roundRect: (x: number, y: number, w: number, h: number) => {
      pathPoints.push(applyPt(x, y), applyPt(x + w, y + h));
    },
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => {
      pathPoints.push(applyPt(x, y));
    },
    bezierCurveTo: (_c1x: number, _c1y: number, _c2x: number, _c2y: number, x: number, y: number) => {
      pathPoints.push(applyPt(x, y));
    },
    fill: () => {
      const fs = String(ctxObj.fillStyle || '');
      drawEvents.push({ kind: 'fill', fillStyle: fs });
      if (fs.toUpperCase() === '#FAF9F6' || fs.toUpperCase() === '#1E293B') {
        const sx = Math.hypot(matrix[0], matrix[1]);
        const sy = Math.hypot(matrix[2], matrix[3]);
        scleraTransforms.push({ sx, sy });
      }
    },
    stroke: () => {
      drawEvents.push({ kind: 'stroke', fillStyle: ctxObj.strokeStyle });
    },
    clip: () => {
      clipCalls++;
    },
    fillText: (text: string, x: number, y: number, maxWidth?: number) => {
      const p = applyPt(x, y);
      const evt = { kind: 'fillText', text: String(text), x: p.x, y: p.y, maxWidth };
      fillTexts.push(evt);
      drawEvents.push(evt);
    },
    strokeText: noop,
    measureText: (t: string) => ({ width: String(t).length * 9 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    setLineDash: noop,
    drawImage: noop,
  };

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    drawEvents,
    scleraTransforms,
    pathPoints,
    fillTexts,
    getClipCalls: () => clipCalls,
  };
}

const phase3Driver = {
  mouthOpenness: 0.25,
  viseme: 'rest' as const,
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0.4,
  gestureBoost: 0.5,
  impactBoost: 0,
  customOverlayDraws: [],
};

const phase3Palette = {
  primaryBg: '#0F172A',
  secondaryBg: '#1E293B',
  accentColor: '#38BDF8',
  metallicAccent: '#FDE68A',
};

test('Phase 3: Easing normalization, locomotion ease-in-out, breathing, periodic blink & cloth sway', () => {
  // 1. CSS hyphenated easing strings resolve properly
  assert.ok(Math.abs(evaluateBlueprintEasing(0.5, 'ease-in-out' as unknown as 'ease_in_out') - 0.5) < 1e-12);
  assert.ok(evaluateBlueprintEasing(0.25, 'ease-in-out' as unknown as 'ease_in_out') < 0.25);
  assert.ok(evaluateBlueprintEasing(0.75, 'ease-in-out' as unknown as 'ease_in_out') > 0.75);
  assert.ok(evaluateBlueprintEasing(0.25, 'ease-out' as unknown as 'ease_out') > 0.25);

  // 2. Locomotion stride preserves exact symmetry across full cycle
  for (const p of [0, 0.15, 0.33, 0.5, 0.78]) {
    const stride = computeLocomotionStrideAngles({ stridePhaseRad: p * Math.PI * 2, isWalking: true, isRunning: false });
    assert.ok(Math.abs(stride.leftLegHipRad + stride.rightLegHipRad) < 1e-9, `Stride symmetry failed at p=${p}`);
  }

  // 3. Rig engine procedural breathing + periodic blink + loose cloth sway produce frame-to-frame motion without NaNs
  const rigConfig = {
    rigId: 'sage' as const,
    gesture: 'explaining' as const,
    accentColor: '#F59E0B',
    outfitColor: '#FDE68A',
    skinTone: '#E8B896',
  };
  const spyOpen = createPhase3SpyCtx(1080, 1920);
  drawArticulatedCharacter2DStage(spyOpen.ctx, {
    x: 40,
    y: 420,
    cardW: 1000,
    cardH: 1080,
    config: rigConfig,
    driverState: { ...phase3Driver, blinkAmount: 0 },
    localSec: 0.4,
    globalSec: 0.4,
  });

  const spyBlinkFrame = createPhase3SpyCtx(1080, 1920);
  drawArticulatedCharacter2DStage(spyBlinkFrame.ctx, {
    x: 40,
    y: 420,
    cardW: 1000,
    cardH: 1080,
    config: rigConfig,
    driverState: { ...phase3Driver, blinkAmount: 0 },
    localSec: 3.19,
    globalSec: 3.19,
  });

  for (const pt of spyOpen.pathPoints) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), 'Expected finite coordinates on open-eye frame');
  }
  const hasGeometryDiff = spyOpen.pathPoints.some((pt, idx) => {
    const other = spyBlinkFrame.pathPoints[idx];
    return !other || Math.abs(pt.x - other.x) > 0.05 || Math.abs(pt.y - other.y) > 0.05;
  });
  assert.ok(hasGeometryDiff, 'Expected procedural breathing, periodic blink & cloth sway geometry delta across time');
});

test('Phase 3: 3/4 view hardening keeps both eyes visible without squashed skull & clips tilak/hair safely', () => {
  // Explicit 3/4 pose must keep hideFarEye = false while angling facing left/right
  const tqRight = computeCharacterTurnTransform({
    pose: 'three_quarter' as unknown as 'standing',
    facing: 'right',
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(tqRight.isSideProfile, false);
  assert.equal(tqRight.hideFarEye, false);
  assert.equal(tqRight.flipX, 1);

  const tqLeft = computeCharacterTurnTransform({
    pose: 'three_quarter' as unknown as 'standing',
    facing: 'left',
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(tqLeft.isSideProfile, false);
  assert.equal(tqLeft.hideFarEye, false);
  assert.equal(tqLeft.flipX, -1);

  // Mid-angle yaw turn (`turnYaw: 28` and `-28`) draws BOTH eyes with anatomical un-squashed skull aspect
  // across both procedural character rig (`role: "sage"`) AND parametric `appearance` synthesizer!
  for (const turnYaw of [28, -28]) {
    for (const withAppearance of [false, true]) {
      const spy = createPhase3SpyCtx(1280, 720);
      drawBlueprint2dScene({
        ctx: spy.ctx,
        width: 1280,
        height: 720,
        shot: {
          narration: '',
          hideHud: true,
          hideCaption: true,
          characters: [
            {
              id: 'acharya',
              name: 'Acharya',
              role: 'sage',
              style: 'illustrated',
              pose: 'standing',
              turnYaw,
              ...(withAppearance ? { appearance: { accessory: 'tilak', hairStyle: 'medium' } } : {}),
              x: 0.5,
              y: 0.78,
            },
          ],
        },
        sceneProgress: 0.5,
        localSec: 1.0,
        globalSec: 1.0,
        ...phase3Palette,
        driverState: phase3Driver,
      });
      assert.ok(
        spy.scleraTransforms.length >= 2,
        `Expected both eyes visible in 3/4 turnYaw=${turnYaw} (withAppearance=${withAppearance}), got ${spy.scleraTransforms.length}`,
      );
      for (const tr of spy.scleraTransforms) {
        const aspectRatio = tr.sx / Math.max(0.001, tr.sy);
        assert.ok(
          aspectRatio >= 0.78,
          `Expected un-squashed eye/skull transform ratio >= 0.78 at turnYaw=${turnYaw} (withAppearance=${withAppearance}), got ${aspectRatio.toFixed(3)}`,
        );
      }
      assert.ok(spy.getClipCalls() >= 1, 'Expected head/tilak clipping calls to anchor features cleanly to head contour');
    }
  }
});

test('Phase 3: Speech bubbles paint above foreground sun/clouds & stay padded inside 9:16 and 16:9 bounds for Hindi text', () => {
  const hindiText = 'अरे वाह! आज का सूर्य और बादल दोनों कितने सुंदर और चमकदार लग रहे हैं!';
  const shoutText = 'जल्दी देखो भाई!';

  for (const dims of [
    { width: 1080, height: 1920, label: '9:16' },
    { width: 1920, height: 1080, label: '16:9' },
  ]) {
    const spy = createPhase3SpyCtx(dims.width, dims.height);
    drawBlueprint2dScene({
      ctx: spy.ctx,
      width: dims.width,
      height: dims.height,
      shot: {
        narration: '',
        badge: 'SCENE 1',
        title: 'प्रभात दृश्य',
        layers: [
          {
            id: 'fg_cloud_sun_layer',
            kind: 'shapes',
            zDepth: 85,
            opacity: 0.95,
            shapes: [
              {
                kind: 'text',
                x: 50,
                y: 25,
                text: 'FG_CLOUD_SUN_MARKER',
                fontSize: 28,
                fill: '#FDE047',
              },
            ],
          },
        ],
        characters: [
          {
            id: 'speaker_edge',
            name: 'राहुल',
            role: 'founder',
            style: 'illustrated',
            pose: 'standing',
            x: 0.88,
            y: 0.76,
            speechBubble: {
              text: hindiText,
              style: 'speech',
            },
          },
          {
            id: 'speaker_shout',
            name: 'मीरा',
            role: 'educator',
            style: 'cartoon',
            pose: 'standing',
            x: 0.14,
            y: 0.76,
            speechBubble: {
              text: shoutText,
              style: 'shout',
            },
          },
        ],
      },
      sceneProgress: 0.5,
      localSec: 1.0,
      globalSec: 1.0,
      ...phase3Palette,
      driverState: phase3Driver,
    });

    const fgCloudIdx = spy.drawEvents.findIndex(
      (e) => e.kind === 'fillText' && e.text === 'FG_CLOUD_SUN_MARKER',
    );
    const hindiBubbleIdx = spy.drawEvents.findIndex(
      (e) => e.kind === 'fillText' && e.text && e.text.includes('अरे वाह'),
    );
    const shoutBubbleIdx = spy.drawEvents.findIndex(
      (e) => e.kind === 'fillText' && e.text && e.text.includes('जल्दी देखो'),
    );

    assert.ok(fgCloudIdx >= 0, `[${dims.label}] Expected foreground cloud/sun layer marker to draw`);
    assert.ok(hindiBubbleIdx > fgCloudIdx, `[${dims.label}] Expected Hindi speech bubble (${hindiBubbleIdx}) strictly AFTER foreground cloud/sun (${fgCloudIdx})`);
    assert.ok(shoutBubbleIdx > fgCloudIdx, `[${dims.label}] Expected shout bubble (${shoutBubbleIdx}) strictly AFTER foreground cloud/sun (${fgCloudIdx})`);

    const bubbleTexts = spy.fillTexts.filter(
      (t) => t.text.includes('अरे') || t.text.includes('जल्दी') || t.text.includes('सुंदर') || t.text.includes('देखो'),
    );
    assert.ok(bubbleTexts.length >= 2, `[${dims.label}] Expected wrapped Hindi speech bubble lines`);
    for (const bt of bubbleTexts) {
      assert.ok(bt.x >= 24 && bt.x <= dims.width - 24, `[${dims.label}] Bubble text X=${bt.x} clipped near horizontal viewport edge`);
      assert.ok(bt.y >= 16 && bt.y <= dims.height - 16, `[${dims.label}] Bubble text Y=${bt.y} clipped near vertical viewport edge`);
    }
  }
});
