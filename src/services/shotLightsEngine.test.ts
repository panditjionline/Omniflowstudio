import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectBackgroundShapeLightAnchors,
  drawShotLight,
  drawShotLightsPass,
  hasEnabledShotLights,
  interpolateLightColorHex,
  resolveShotLightState,
  sanitizeBlueprintShotLights,
} from './shotLightsEngine';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { parseAndValidatePresetJson } from './cinemaStyleStore';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import { validateAndRepairStoryboardJson, type BlueprintShotLightSpec, type BlueprintShotSpec } from './mp4DirectorService';

interface RecordedOp {
  op: string;
  compositeOp?: string;
  stops?: Array<[number, string]>;
  args?: number[];
  text?: string;
  fillStyle?: string;
}

function createQaCanvasCtx(width = 1080, height = 1920) {
  let saveDepth = 0;
  let maxDepth = 0;
  let filterWrites = 0;
  let currentFilter = 'none';
  const ops: RecordedOp[] = [];
  const stateStack: Array<{ globalCompositeOperation: string; globalAlpha: number }> = [];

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
      saveDepth++;
      if (saveDepth > maxDepth) maxDepth = saveDepth;
      stateStack.push({
        globalCompositeOperation: ctxObj.globalCompositeOperation as string,
        globalAlpha: ctxObj.globalAlpha as number,
      });
    },
    restore() {
      saveDepth--;
      const prev = stateStack.pop();
      if (prev) {
        ctxObj.globalCompositeOperation = prev.globalCompositeOperation;
        ctxObj.globalAlpha = prev.globalAlpha;
      }
    },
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
    arc(...args: number[]) {
      ops.push({ op: 'arc', compositeOp: ctxObj.globalCompositeOperation as string, args });
    },
    arcTo() {},
    ellipse() {},
    rect() {},
    roundRect() {},
    clip() {},
    fill() {
      ops.push({ op: 'fill', compositeOp: ctxObj.globalCompositeOperation as string });
    },
    stroke() {},
    clearRect() {},
    fillRect(...args: number[]) {
      ops.push({ op: 'fillRect', compositeOp: ctxObj.globalCompositeOperation as string, args });
    },
    strokeRect() {},
    setLineDash() {},
    fillText(text: string, x: number, y: number) {
      ops.push({
        op: 'fillText',
        compositeOp: ctxObj.globalCompositeOperation as string,
        text: String(text),
        args: [x, y],
      });
    },
    strokeText() {},
    drawImage() {},
    measureText(text: string) {
      return { width: String(text || '').length * 8 };
    },
    createRadialGradient(...args: number[]) {
      const entry: RecordedOp = {
        op: 'radialGrad',
        compositeOp: ctxObj.globalCompositeOperation as string,
        args,
        stops: [],
      };
      ops.push(entry);
      return {
        addColorStop(offset: number, color: string) {
          entry.stops!.push([offset, color]);
        },
      };
    },
    createLinearGradient(...args: number[]) {
      const entry: RecordedOp = {
        op: 'linearGrad',
        compositeOp: ctxObj.globalCompositeOperation as string,
        args,
        stops: [],
      };
      ops.push(entry);
      return {
        addColorStop(offset: number, color: string) {
          entry.stops!.push([offset, color]);
        },
      };
    },
  };

  Object.defineProperty(ctxObj, 'filter', {
    get() {
      return currentFilter;
    },
    set(v: string) {
      filterWrites++;
      currentFilter = v;
    },
    enumerable: true,
  });

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    ops,
    getSaveDepth: () => saveDepth,
    getMaxDepth: () => maxDepth,
    getFilterWrites: () => filterWrites,
  };
}

test('hasEnabledShotLights and resolveShotLightState handle disabled, empty, and opacity caps', () => {
  assert.equal(hasEnabledShotLights(undefined), false);
  assert.equal(hasEnabledShotLights([]), false);
  assert.equal(hasEnabledShotLights([{ type: 'radial', enabled: false }]), false);
  assert.equal(hasEnabledShotLights([{ type: 'radial', enabled: true }]), true);

  assert.equal(resolveShotLightState({ type: 'radial', enabled: false, opacity: 0.5 }, 0.5, 1, 1080, 1920), null);
  assert.equal(resolveShotLightState({ type: 'radial', opacity: 0 }, 0.5, 1, 1080, 1920), null);

  const capped = resolveShotLightState({ type: 'radial', opacity: 5.0, color: '#ffaa00ff' }, 0.5, 1, 1080, 1920);
  assert.ok(capped);
  assert.equal(capped.opacity, 0.85, 'glare cap must clamp opacity to <= 0.85');
  assert.equal(capped.color, '#FFAA00', 'color must normalize to strictly 6-digit #RRGGBB');
});

test('radial, cone, and directional lights emit smooth alpha-0 gradients with zero ctx.filter and balanced save/restore', () => {
  const { ctx, ops, getSaveDepth, getFilterWrites } = createQaCanvasCtx(1080, 1920);

  const radial = resolveShotLightState(
    { id: 'r1', type: 'radial', x: 50, y: 30, radius: 25, opacity: 0.4, color: '#FFD700', blendMode: 'screen' },
    0.5,
    1.0,
    1080,
    1920,
  )!;
  drawShotLight(ctx, radial, 1080, 1920);

  const cone = resolveShotLightState(
    { id: 'c1', type: 'cone', x: 20, y: 20, radius: 45, angleDeg: 45, spreadDeg: 38, opacity: 0.5, color: '#38BDF8', blendMode: 'lighter' },
    0.5,
    1.0,
    1080,
    1920,
  )!;
  drawShotLight(ctx, cone, 1080, 1920);

  const dir = resolveShotLightState(
    { id: 'd1', type: 'directional', angleDeg: 180, opacity: 0.25, color: '#FDE68A', blendMode: 'soft-light' },
    0.5,
    1.0,
    1080,
    1920,
  )!;
  drawShotLight(ctx, dir, 1080, 1920);

  assert.equal(getSaveDepth(), 0, 'save/restore stack must remain strictly balanced at 0');
  assert.equal(getFilterWrites(), 0, 'must never write ctx.filter');

  const radGrad = ops.find((o) => o.op === 'radialGrad' && o.compositeOp === 'screen');
  assert.ok(radGrad && radGrad.stops && radGrad.stops.length === 4);
  assert.match(radGrad.stops[3][1], /, 0\.000\)$/, 'outer radial stop must fade to alpha 0');

  const coneGrads = ops.filter((o) => o.op === 'radialGrad' && o.compositeOp === 'lighter');
  assert.equal(coneGrads.length, 2, 'cone renders primary feathered beam + soft clipped source bloom');
  assert.match(coneGrads[1].stops![0][1], /, 0\.110\)$/, 'inner cone bloom must remain subtle (<=0.22x opacity) for a single-cone look');

  const dirGrad = ops.find((o) => o.op === 'linearGrad' && o.compositeOp === 'soft-light');
  assert.ok(dirGrad && dirGrad.stops);
  assert.match(dirGrad.stops[0][1], /, 0\.338\)$/, 'soft-light directional wash must lift mid/peak alpha safely (0.25 * 1.35 = 0.338)');
  assert.match(dirGrad.stops[1][1], /, 0\.209\)$/, 'directional mid-frame stop must remain visible (0.62x peak)');
  assert.match(dirGrad.stops[dirGrad.stops.length - 1][1], /, 0\.000\)$/);

  const dirFill = ops.find((o) => o.op === 'fillRect' && o.compositeOp === 'soft-light');
  assert.ok(dirFill && dirFill.args);
  assert.equal(dirFill.args[0], -540, 'directional fillRect must overscan to prevent camera-tilt corner clipping');
  assert.equal(dirFill.args[2], 2160);
});

test('keyframes (unsorted + duplicate t), color interpolation, attachTo anchors, and procedural motion work deterministically', () => {
  assert.equal(interpolateLightColorHex('#000000', '#FFFFFF', 0.5), '#808080');

  const anchors = new Map<string, { x: number; y: number }>();
  collectBackgroundShapeLightAnchors(
    [{ id: 'sun_orb', kind: 'circle', cx: 25, cy: 20, r: 8 }],
    1000,
    1000,
    anchors,
  );
  assert.deepEqual(anchors.get('sun_orb'), { x: 250, y: 200 });

  const spec: BlueprintShotLightSpec = {
    type: 'cone',
    attachTo: 'sun_orb',
    offsetX: 5,
    offsetY: 10,
    keyframes: [
      { t: 1, angleDeg: 180, radius: 60, opacity: 0.6, color: '#0000FF', easing: 'linear' },
      { t: 0, angleDeg: 0, radius: 20, opacity: 0.2, color: '#FF0000', easing: 'linear' },
    ],
  };
  const mid = resolveShotLightState(spec, 0.5, 0, 1000, 1000, anchors)!;
  assert.equal(Math.round(mid.x), 255); // 250 + 5px * (1000/1080)
  assert.equal(Math.round(mid.y), 209); // 200 + 10px * (1000/1080)
  assert.equal(Math.round(mid.angleDeg), 90);
  assert.equal(Math.round(mid.radiusPx), 400);
  assert.equal(mid.color, '#800080');
  assert.ok(Math.abs(mid.opacity - 0.4) < 0.001);

  // car_beam regression: attached offsetX:54 must stay +54px from car anchor on 1080p portrait & landscape (not +54% of frame)
  const carAnchors = new Map([['hero_car', { x: 400, y: 700 }]]);
  const carBeamPortrait = resolveShotLightState(
    { id: 'car_beam', type: 'cone', attachTo: 'hero_car', offsetX: 54, offsetY: -6, opacity: 0.55 },
    0.5,
    0,
    1080,
    1920,
    carAnchors,
  )!;
  const carBeamLandscape = resolveShotLightState(
    { id: 'car_beam', type: 'cone', attachTo: 'hero_car', offsetX: 54, offsetY: -6, opacity: 0.55 },
    0.5,
    0,
    1920,
    1080,
    carAnchors,
  )!;
  const carBeamHalfRes = resolveShotLightState(
    { id: 'car_beam', type: 'cone', attachTo: 'hero_car', offsetX: 54, offsetY: -6, opacity: 0.55 },
    0.5,
    0,
    540,
    960,
    carAnchors,
  )!;
  assert.equal(Math.round(carBeamPortrait.x), 454);
  assert.equal(Math.round(carBeamPortrait.y), 694);
  assert.equal(Math.round(carBeamLandscape.x), 454);
  assert.equal(Math.round(carBeamHalfRes.x), 427); // proportional half-res preview scaling

  const scaledCarAnchors = new Map([['hero_car', { x: 400, y: 700, scale: 1.5 }]]);
  const carBeamScaled = resolveShotLightState(
    { id: 'car_beam', type: 'cone', attachTo: 'hero_car', offsetX: 54, offsetY: -6, opacity: 0.55 },
    0.5,
    0,
    1080,
    1920,
    scaledCarAnchors,
  )!;
  assert.equal(Math.round(carBeamScaled.x), 481); // 400 + 54 * 1.5
  assert.equal(Math.round(carBeamScaled.y), 691); // 700 + (-6) * 1.5

  // Direct propScale alignment: local headlamp (x:52, y:2) with unitScalePx = 2.974 lands at +155px, +6px
  const customShapeCarAnchors = new Map([['headlight_car', { x: 400, y: 700, scale: 1, unitScalePx: 2.974 }]]);
  const carHeadlampAligned = resolveShotLightState(
    { id: 'car_beam', type: 'cone', attachTo: 'headlight_car', offsetX: 52, offsetY: 2, opacity: 0.55 },
    0.5,
    0,
    1080,
    1920,
    customShapeCarAnchors,
  )!;
  assert.equal(Math.round(carHeadlampAligned.x), 555);
  assert.equal(Math.round(carHeadlampAligned.y), 706);

  // Unattached lights keep frame-% offsetX/offsetY backward compatibility
  const unattached = resolveShotLightState(
    { type: 'radial', x: 50, y: 50, offsetX: 10, offsetY: -5, opacity: 0.4 },
    0.5,
    0,
    1000,
    1000,
  )!;
  assert.equal(Math.round(unattached.x), 600);
  assert.equal(Math.round(unattached.y), 450);

  // Duplicate t safety (no NaN / division by zero)
  const dup = resolveShotLightState(
    {
      type: 'radial',
      keyframes: [
        { t: 0.5, opacity: 0.2 },
        { t: 0.5, opacity: 0.6 },
      ],
    },
    0.5,
    0,
    1000,
    1000,
  )!;
  assert.ok(Number.isFinite(dup.opacity));

  // Procedural motion changes state visibly across trough/mid/peak timestamps (including low base opacity 0.34)
  const pulseSpec: BlueprintShotLightSpec = {
    type: 'radial',
    opacity: 0.34,
    radius: 30,
    motion: { type: 'pulse', amp: 0.22, speedHz: 1 },
  };
  const pulseMid = resolveShotLightState(pulseSpec, 0.5, 0.0, 1000, 1000)!;
  const pulsePeak = resolveShotLightState(pulseSpec, 0.5, 0.25, 1000, 1000)!;
  const pulseTrough = resolveShotLightState(pulseSpec, 0.5, 0.75, 1000, 1000)!;
  assert.ok(pulsePeak.opacity > pulseMid.opacity && pulseMid.opacity > pulseTrough.opacity);
  assert.ok(
    pulsePeak.opacity - pulseTrough.opacity >= 0.3,
    `expected clearly visible pulse swing >= 0.30 for base opacity 0.34, got ${(pulsePeak.opacity - pulseTrough.opacity).toFixed(3)}`,
  );
  assert.ok(pulsePeak.opacity <= 0.85 && pulseTrough.opacity >= 0);
  assert.ok(pulsePeak.radiusPx > pulseMid.radiusPx && pulseMid.radiusPx > pulseTrough.radiusPx);

  const sweepA = resolveShotLightState(
    { type: 'cone', angleDeg: 90, motion: { type: 'sweep', amp: 20, speedHz: 1 } },
    0.5,
    0.0,
    1000,
    1000,
  )!;
  const sweepB = resolveShotLightState(
    { type: 'cone', angleDeg: 90, motion: { type: 'sweep', amp: 20, speedHz: 1 } },
    0.5,
    0.25,
    1000,
    1000,
  )!;
  assert.ok(sweepB.angleDeg > sweepA.angleDeg);
});

test('drawShotLightsPass skips disabled and filters layer/target keys strictly', () => {
  const { ctx } = createQaCanvasCtx(1080, 1920);
  const lights: BlueprintShotLightSpec[] = [
    { id: 'off', type: 'radial', enabled: false, layer: 'behind_all' },
    { id: 'ba', type: 'radial', layer: 'behind_all', opacity: 0.3 },
    { id: 'bt_hero', type: 'radial', layer: 'behind_target', attachTo: 'hero', opacity: 0.4 },
    { id: 'bt_bg', type: 'radial', layer: 'behind_target', attachTo: 'moon', opacity: 0.4 },
    { id: 'ov', type: 'directional', layer: 'overlay', opacity: 0.2 },
  ];

  assert.equal(drawShotLightsPass(ctx, lights, { layer: 'behind_all', sceneProgress: 0.5, globalSec: 1, width: 1080, height: 1920 }), 1);
  assert.equal(
    drawShotLightsPass(ctx, lights, {
      layer: 'behind_target',
      sceneProgress: 0.5,
      globalSec: 1,
      width: 1080,
      height: 1920,
      excludeTargetKeys: new Set(['hero']),
    }),
    1,
  );
  assert.equal(
    drawShotLightsPass(ctx, lights, {
      layer: 'behind_target',
      sceneProgress: 0.5,
      globalSec: 1,
      width: 1080,
      height: 1920,
      onlyTargetKeys: ['hero'],
    }),
    1,
  );
  assert.equal(drawShotLightsPass(ctx, lights, { layer: 'overlay', sceneProgress: 0.5, globalSec: 1, width: 1080, height: 1920 }), 1);
});

const QA_DRIVER = {
  mouthOpenness: 0.25,
  viseme: 'aa' as const,
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0.15,
  gestureBoost: 0,
  impactBoost: 0,
  customOverlayDraws: [],
};

const QA_PALETTE = {
  primaryBg: '#0F172A',
  secondaryBg: '#1E293B',
  accentColor: '#F59E0B',
  metallicAccent: '#FDE68A',
};

test('end-to-end drawBlueprint2dScene enforces exact layer order, blend reset, zero ctx.filter, and balanced save/restore', () => {
  const baseShot: BlueprintShotSpec = {
    narration: 'Lights QA test shot',
    durationSec: 4,
    sceneType: 'cartoon_story',
    background: 'blank_canvas',
    canvasBaseColor: '#0F172A',
    renderMode: 'volumetric_25d',
    lightDirectionDeg: 225,
    hideHud: false,
    hideCaption: true,
    characters: [
      {
        characterId: 'hero_char',
        name: 'Hero',
        x: 0.5,
        y: 0.82,
        scale: 1,
        pose: 'standing',
        action: 'speaking',
      },
    ],
    props: [
      {
        id: 'hero_lamp',
        type: 'diya',
        x: 0.25,
        y: 0.55,
        scale: 1,
      },
    ],
  };

  // 1. Baseline shot without lights[] must render cleanly (backward compatibility)
  const baseline = createQaCanvasCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: baseline.ctx,
    width: 1080,
    height: 1920,
    shot: baseShot,
    driverState: QA_DRIVER,
    globalSec: 1.5,
    localSec: 1.5,
    sceneProgress: 0.375,
    ...QA_PALETTE,
    brandName: 'Pandit Ji Online',
  });
  assert.equal(baseline.getSaveDepth(), 0, 'baseline save/restore must balance at 0');
  assert.equal(baseline.getFilterWrites(), 0, 'baseline must emit zero ctx.filter writes');

  // 2. Shot WITH optional lights[] across every layer + disabled red light
  const lit = createQaCanvasCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: lit.ctx,
    width: 1080,
    height: 1920,
    shot: {
      ...baseShot,
      lights: [
        { id: 'sky_wash', type: 'directional', layer: 'behind_all', blendMode: 'soft-light', color: '#12ABEF', opacity: 0.18, angleDeg: 270 },
        { id: 'hero_aura', type: 'radial', layer: 'behind_target', attachTo: 'hero_char', blendMode: 'screen', color: '#FE12CA', opacity: 0.38, radius: 26, motion: { type: 'pulse', amp: 0.2, speedHz: 0.8 } },
        { id: 'disabled_light', type: 'radial', enabled: false, layer: 'overlay', blendMode: 'lighter', color: '#FF0000', opacity: 0.8, radius: 50 },
        { id: 'lamp_cone', type: 'cone', layer: 'overlay', attachTo: 'hero_lamp', blendMode: 'lighter', color: '#33DD77', opacity: 0.22, angleDeg: 35, spreadDeg: 40, radius: 36 },
      ],
    },
    driverState: QA_DRIVER,
    globalSec: 1.5,
    localSec: 1.5,
    sceneProgress: 0.375,
    ...QA_PALETTE,
    brandName: 'Pandit Ji Online',
  });

  assert.equal(lit.getSaveDepth(), 0, 'lit shot save/restore must balance at 0');
  assert.equal(lit.getFilterWrites(), 0, 'lit shot must emit zero ctx.filter writes');
  assert.equal((lit.ctx as unknown as { globalCompositeOperation: string }).globalCompositeOperation, 'source-over', 'composite op must reset cleanly');
  assert.ok(lit.ops.length > baseline.ops.length, 'enabled lights must add draw calls compared to baseline');

  // Locate each unique sentinel color in the recorded draw sequence
  const findColorGradIdx = (rgbPrefix: string, compositeOp: string) =>
    lit.ops.findIndex(
      (o) =>
        o.compositeOp === compositeOp &&
        o.stops?.some(([, col]) => col.startsWith(rgbPrefix)),
    );

  const behindAllIdx = findColorGradIdx('rgba(18, 171, 239,', 'soft-light'); // #12ABEF
  const behindHeroIdx = findColorGradIdx('rgba(254, 18, 202,', 'screen'); // #FE12CA
  const overlayConeIdx = findColorGradIdx('rgba(51, 221, 119,', 'lighter'); // #33DD77
  const heroPillTextIdx = lit.ops.findIndex((o) => o.op === 'fillText' && (o.text || '').includes('Hero'));

  assert.ok(behindAllIdx >= 0, 'behind_all soft-light directional wash must render');
  assert.ok(behindHeroIdx >= 0, 'behind_target screen radial aura must render');
  assert.ok(overlayConeIdx >= 0, 'overlay lighter cone must render');
  assert.ok(behindAllIdx < behindHeroIdx, 'behind_all must render strictly before behind_target');
  assert.ok(behindHeroIdx < overlayConeIdx, 'behind_target must render strictly before overlay');
  if (heroPillTextIdx >= 0) {
    assert.ok(overlayConeIdx < heroPillTextIdx, 'overlay light must render strictly before Pass 6 Hero pill/HUD text');
  }

  // Verify disabled light's bright #FF0000 never leaked into any gradient stop
  const leakedRed = lit.ops.some((o) => o.stops?.some(([, col]) => col.startsWith('rgba(255, 0, 0,')));
  assert.equal(leakedRed, false, 'enabled:false light must NEVER render');
});

test('attachTo resolves duplicate prop.type by distinct id and tracks moving targets across frames', () => {
  const buildShot = (rightLampX: number): BlueprintShotSpec => ({
    narration: 'Duplicate prop id QA',
    durationSec: 4,
    sceneType: 'cartoon_story',
    background: 'blank_canvas',
    canvasBaseColor: '#0F172A',
    hideHud: true,
    hideCaption: true,
    props: [
      { id: 'lamp_left', type: 'diya', x: 0.22, y: 0.6, scale: 1 },
      { id: 'lamp_right', type: 'diya', x: rightLampX, y: 0.6, scale: 1 },
    ],
    lights: [
      {
        id: 'right_only_glow',
        type: 'radial',
        layer: 'behind_target',
        attachTo: 'lamp_right',
        blendMode: 'screen',
        color: '#22CCEE',
        opacity: 0.45,
        radius: 20,
      },
    ],
  });

  const frameA = createQaCanvasCtx(1000, 1000);
  drawBlueprint2dScene({
    ctx: frameA.ctx,
    width: 1000,
    height: 1000,
    shot: buildShot(0.72),
    driverState: QA_DRIVER,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    ...QA_PALETTE,
  });

  const frameB = createQaCanvasCtx(1000, 1000);
  drawBlueprint2dScene({
    ctx: frameB.ctx,
    width: 1000,
    height: 1000,
    shot: buildShot(0.86),
    driverState: QA_DRIVER,
    globalSec: 2.0,
    localSec: 2.0,
    sceneProgress: 0.5,
    ...QA_PALETTE,
  });

  const gradA = frameA.ops.find((o) => o.op === 'radialGrad' && o.stops?.some(([, c]) => c.startsWith('rgba(34, 204, 238,')));
  const gradB = frameB.ops.find((o) => o.op === 'radialGrad' && o.stops?.some(([, c]) => c.startsWith('rgba(34, 204, 238,')));

  assert.ok(gradA?.args && gradB?.args, 'targeted radial glow must render on both frames');
  assert.ok(gradA.args[0] > 600, `expected lamp_right anchor near x=720, got ${gradA.args[0]}`);
  assert.ok(gradB.args[0] - gradA.args[0] > 100, `light must track moving target (+140px expected), delta=${gradB.args[0] - gradA.args[0]}`);
});

test('blueprintSchemaValidator accepts optional shot.lights[] with zero unknown-key warnings and preserves legacy v5 parity', () => {
  const withLights = {
    schemaVersion: 'omniflow-master-blueprint-v5',
    title: 'Lights Validation QA',
    renderMode: 'volumetric_25d',
    shots: [
      {
        id: 's1',
        title: 'Shot 1',
        narration: 'Testing optional shot lights validation.',
        durationSec: 4,
        sceneType: 'cartoon_story',
        background: 'blank_canvas',
        lightDirectionDeg: 225,
        lights: [
          {
            id: 'rim_key',
            type: 'cone',
            color: '#FFD700',
            opacity: 0.35,
            layer: 'behind_target',
            blendMode: 'screen',
            angleDeg: 135,
            spreadDeg: 40,
          },
        ],
      },
    ],
  };

  const res = validateAndAutoFixBlueprint(withLights);
  const unknownLightWarnings = [...res.errors, ...res.warnings].filter(
    (i) => i.message.toLowerCase().includes('unknown') && i.message.toLowerCase().includes('lights'),
  );
  assert.equal(unknownLightWarnings.length, 0, `unexpected unknown-key warning for lights: ${JSON.stringify(unknownLightWarnings)}`);
  const outShot = (res.fixedObject as { shots: Array<{ lights?: unknown[] }> }).shots[0];
  assert.equal(Array.isArray(outShot.lights), true, 'validator must preserve shot.lights[]');
  assert.equal(outShot.lights?.length, 1);

  const legacyWithoutLights = {
    schemaVersion: 'omniflow-master-blueprint-v5',
    title: 'Legacy No Lights QA',
    shots: [
      {
        id: 's1',
        title: 'Shot 1',
        narration: 'Legacy shot with no lights array.',
        durationSec: 4,
        sceneType: 'cartoon_story',
        background: 'blank_canvas',
      },
    ],
  };
  const legacyRes = validateAndAutoFixBlueprint(legacyWithoutLights);
  const legacyShot = (legacyRes.fixedObject as { shots: Array<{ lights?: unknown }> }).shots[0];
  assert.equal(legacyShot.lights, undefined, 'validator must not invent shot.lights[] on legacy shots');
});

test('resolveShotLightState has zero x=1 discontinuity across percent keyframes and integer coords', () => {
  const kfLight: BlueprintShotLightSpec = {
    type: 'radial',
    opacity: 0.4,
    keyframes: [
      { t: 0, x: 0, y: 50, easing: 'linear' },
      { t: 1, x: 100, y: 50, easing: 'linear' },
    ],
  };
  const at1Pct = resolveShotLightState(kfLight, 0.01, 0, 1000, 1000)!;
  assert.ok(Math.abs(at1Pct.x - 10) < 0.5, `at t=0.01 (x=1), expected 10px (1%), got ${at1Pct.x}`);

  const intPct = resolveShotLightState({ type: 'radial', x: 1, y: 50, opacity: 0.4 }, 0.5, 0, 1000, 1000)!;
  assert.ok(Math.abs(intPct.x - 10) < 0.5, `x:1 with y:50 must resolve as 1% (10px), got ${intPct.x}`);

  const normUnit = resolveShotLightState({ type: 'radial', x: 0.25, y: 0.5, opacity: 0.4 }, 0.5, 0, 1000, 1000)!;
  assert.ok(Math.abs(normUnit.x - 250) < 0.5);
  assert.ok(Math.abs(normUnit.y - 500) < 0.5);
});

test('real app JSON import parsers preserve shot.lights[] end-to-end (cinemaStyleStore + mp4DirectorService)', () => {
  const rawPayload = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v5',
    title: 'Lights Pipeline E2E',
    renderMode: 'volumetric_25d',
    shots: [
      {
        id: 's1',
        title: 'Lit Shot',
        narration: 'Real JSON import lights test.',
        durationSec: 4,
        sceneType: 'cartoon_story',
        background: 'blank_canvas',
        lightDirectionDeg: 225,
        lights: [
          {
            id: 'key_cone',
            type: 'cone',
            color: '#ffaa00ff',
            opacity: 1.5,
            x: 20,
            y: 10,
            angleDeg: 65,
            spreadDeg: 36,
            layer: 'overlay',
            blendMode: 'lighter',
            motion: { type: 'sweep', amp: 15, speedHz: 0.5 },
          },
        ],
      },
    ],
  });

  const sanitized = sanitizeBlueprintShotLights(JSON.parse(rawPayload).shots[0].lights);
  assert.ok(sanitized && sanitized.length === 1);
  assert.equal(sanitized[0].color, '#FFAA00');
  assert.equal(sanitized[0].opacity, 0.85);

  const presetParsed = parseAndValidatePresetJson(rawPayload);
  assert.equal(presetParsed.ok, true);
  const presetLights = presetParsed.preset?.shots?.[0]?.lights;
  assert.ok(Array.isArray(presetLights) && presetLights.length === 1, 'cinemaStyleStore must preserve shot.lights[]');
  assert.equal(presetLights![0].color, '#FFAA00');
  assert.equal(presetLights![0].opacity, 0.85);

  const dirParsed = validateAndRepairStoryboardJson(rawPayload, DEFAULT_BRAND_PROFILE);
  assert.equal(dirParsed.ok, true);
  const dirLights = dirParsed.normalized.scenes?.[0]?.customAnim?.blueprintShot?.lights;
  assert.ok(Array.isArray(dirLights) && dirLights.length === 1, 'mp4DirectorService must preserve shot.lights[]');
  assert.equal(dirLights![0].id, 'key_cone');
  assert.equal(dirLights![0].opacity, 0.85);
});

test('attachTo resolves props identified only by prop.propId (without prop.id) and tracks anchor position', () => {
  const buildPropIdShot = (propX: number): BlueprintShotSpec => ({
    narration: 'propId attachTo QA',
    durationSec: 4,
    sceneType: 'cartoon_story',
    background: 'blank_canvas',
    canvasBaseColor: '#0F172A',
    hideHud: true,
    hideCaption: true,
    props: [
      { propId: 'core_prism_decoy', type: 'diya', x: 0.2, y: 0.6, scale: 1 },
      { propId: 'core_prism', type: 'diya', x: propX, y: 0.6, scale: 1 },
    ],
    lights: [
      {
        id: 'bg_wash',
        type: 'directional',
        layer: 'behind_all',
        blendMode: 'soft-light',
        color: '#1122AA',
        opacity: 0.2,
        angleDeg: 270,
      },
      {
        id: 'color_shift_halo',
        type: 'radial',
        layer: 'behind_target',
        attachTo: 'core_prism',
        blendMode: 'screen',
        color: '#38BDF8',
        opacity: 0.65,
        radius: 58,
      },
      {
        id: 'ov_cap',
        type: 'radial',
        layer: 'overlay',
        blendMode: 'lighter',
        color: '#44EE77',
        opacity: 0.15,
        radius: 18,
      },
    ],
  });

  const frameA = createQaCanvasCtx(1000, 1000);
  drawBlueprint2dScene({
    ctx: frameA.ctx,
    width: 1000,
    height: 1000,
    shot: buildPropIdShot(0.78),
    driverState: QA_DRIVER,
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    ...QA_PALETTE,
  });

  const frameB = createQaCanvasCtx(1000, 1000);
  drawBlueprint2dScene({
    ctx: frameB.ctx,
    width: 1000,
    height: 1000,
    shot: buildPropIdShot(0.9),
    driverState: QA_DRIVER,
    globalSec: 2.0,
    localSec: 2.0,
    sceneProgress: 0.5,
    ...QA_PALETTE,
  });

  assert.equal(frameA.getSaveDepth(), 0);
  assert.equal(frameA.getFilterWrites(), 0);

  const behindAllIdx = frameA.ops.findIndex(
    (o) => o.compositeOp === 'soft-light' && o.stops?.some(([, c]) => c.startsWith('rgba(17, 34, 170,')),
  );
  const haloIdx = frameA.ops.findIndex(
    (o) => o.op === 'radialGrad' && o.stops?.some(([, c]) => c.startsWith('rgba(56, 189, 248,')),
  );
  const overlayIdx = frameA.ops.findIndex(
    (o) => o.compositeOp === 'lighter' && o.stops?.some(([, c]) => c.startsWith('rgba(68, 238, 119,')),
  );
  assert.ok(behindAllIdx >= 0 && haloIdx > behindAllIdx && overlayIdx > haloIdx, 'propId behind_target light must render between behind_all and overlay');

  const haloA = frameA.ops[haloIdx];
  const haloB = frameB.ops.find(
    (o) => o.op === 'radialGrad' && o.stops?.some(([, c]) => c.startsWith('rgba(56, 189, 248,')),
  );
  assert.ok(haloA?.args && haloB?.args);
  assert.ok(haloA.args[0] > 650, `expected core_prism propId anchor near x=780 (not fallback 500), got ${haloA.args[0]}`);
  assert.ok(haloB.args[0] - haloA.args[0] > 80, `expected halo to track moving propId (+120px), delta=${haloB.args[0] - haloA.args[0]}`);
});

test('attached headlight cone tracks live vehicleRig suspensionBounceY across frames', () => {
  const shotWithBouncingCar = {
    narration: 'Vehicle suspension beam sync QA',
    durationSec: 4,
    sceneType: 'cartoon_story',
    background: 'blank_canvas',
    canvasBaseColor: '#0F172A',
    hideHud: true,
    hideCaption: true,
    props: [
      {
        propId: 'headlight_car',
        type: 'car',
        x: 0.4,
        y: 0.72,
        scale: 1,
        customShapes: [{ kind: 'rect', x: -50, y: -15, w: 100, h: 30, fill: '#334155' }],
        vehicleRig: { enabled: true, speed: 180, suspensionAmp: 10, suspensionFreqHz: 1 },
      },
    ],
    lights: [
      {
        id: 'car_beam',
        type: 'cone',
        layer: 'overlay',
        attachTo: 'headlight_car',
        offsetX: 52,
        offsetY: 2,
        color: '#12EF89',
        opacity: 0.55,
        angleDeg: 0,
        spreadDeg: 28,
        radius: 36,
      },
    ],
  } as unknown as BlueprintShotSpec;

  const framePeak = createQaCanvasCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: framePeak.ctx,
    width: 1080,
    height: 1920,
    shot: shotWithBouncingCar,
    driverState: QA_DRIVER,
    globalSec: 0.25,
    localSec: 0.25,
    sceneProgress: 0.25,
    ...QA_PALETTE,
  });

  const frameTrough = createQaCanvasCtx(1080, 1920);
  drawBlueprint2dScene({
    ctx: frameTrough.ctx,
    width: 1080,
    height: 1920,
    shot: shotWithBouncingCar,
    driverState: QA_DRIVER,
    globalSec: 0.75,
    localSec: 0.75,
    sceneProgress: 0.25,
    ...QA_PALETTE,
  });

  const beamPeak = framePeak.ops.find(
    (o) => o.op === 'radialGrad' && o.stops?.some(([, c]) => c.startsWith('rgba(18, 239, 137,')),
  );
  const beamTrough = frameTrough.ops.find(
    (o) => o.op === 'radialGrad' && o.stops?.some(([, c]) => c.startsWith('rgba(18, 239, 137,')),
  );
  assert.ok(beamPeak?.args && beamTrough?.args, 'headlight cone must render on both frames');
  const bounceDelta = beamPeak.args[1] - beamTrough.args[1];
  assert.ok(
    Math.abs(bounceDelta) >= 8,
    `expected cone origin Y to bounce with vehicleRig suspension (>= 8px delta), got ${bounceDelta.toFixed(2)}px`,
  );
});

test('lights[] animate radius (from 0), spreadDeg, angleDeg, and opacity from locked origin with strict <= 0.01 zero-render guard', () => {
  const animLight: BlueprintShotLightSpec = {
    id: 'headlight_sweep',
    type: 'cone',
    layer: 'overlay',
    attachTo: 'car_hero',
    offsetX: 40,
    offsetY: 0,
    color: '#FDE047',
    keyframes: [
      { t: 0, radius: 0, spreadDeg: 10, angleDeg: -10, opacity: 0, easing: 'linear' },
      { t: 0.5, radius: 30, spreadDeg: 40, angleDeg: 10, opacity: 0.3, easing: 'linear' },
      { t: 1, radius: 60, spreadDeg: 70, angleDeg: 30, opacity: 0.6, easing: 'linear' },
    ],
  };

  const sanitized = sanitizeBlueprintShotLights([animLight]);
  assert.ok(sanitized && sanitized.length === 1);
  assert.equal(sanitized[0].keyframes?.[0]?.radius, 0);
  assert.equal(sanitized[0].keyframes?.[0]?.spreadDeg, 10);
  assert.equal(sanitized[0].keyframes?.[2]?.spreadDeg, 70);

  const anchors = new Map([['car_hero', { x: 300, y: 800, scale: 1 }]]);
  // t=0: radius=0 and opacity=0 -> must return null and emit zero draw calls
  assert.equal(resolveShotLightState(sanitized[0], 0, 0, 1000, 1000, anchors), null);
  const qaZero = createQaCanvasCtx(1000, 1000);
  const drawnZero = drawShotLightsPass(qaZero.ctx, sanitized, {
    layer: 'overlay',
    sceneProgress: 0,
    globalSec: 0,
    width: 1000,
    height: 1000,
    anchors,
  });
  assert.equal(drawnZero, 0);
  assert.equal(qaZero.ops.length, 0, 'radius<=0.01 / opacity<=0.01 light must emit zero canvas ops');

  // Early fade with opacity=0.01 and small radius=0.005 -> strict <=0.01 guard skips
  assert.equal(
    resolveShotLightState(
      { type: 'radial', x: 50, y: 50, radius: 0.005, opacity: 0.5 },
      0.5,
      0,
      1000,
      1000,
    ),
    null,
  );
  assert.equal(
    resolveShotLightState(
      { type: 'cone', x: 50, y: 50, radius: 40, spreadDeg: 0.005, opacity: 0.5 },
      0.5,
      0,
      1000,
      1000,
    ),
    null,
  );

  // t=0.25 (early emergence): radius=15% (150px), spreadDeg=25, angleDeg=0, opacity=0.15, origin locked
  const sEarly = resolveShotLightState(sanitized[0], 0.25, 1, 1000, 1000, anchors)!;
  const sLate = resolveShotLightState(sanitized[0], 1, 4, 1000, 1000, anchors)!;
  assert.ok(sEarly && sLate);
  assert.equal(Math.round(sEarly.x), 337);
  assert.equal(Math.round(sEarly.y), 800);
  assert.equal(sEarly.x, sLate.x, 'attached origin X must remain locked while keyframes animate radius/spread/angle');
  assert.equal(sEarly.y, sLate.y, 'attached origin Y must remain locked');
  assert.ok(Math.abs(sEarly.radiusPx - 150) < 1 && Math.abs(sLate.radiusPx - 600) < 1);
  assert.ok(Math.abs(sEarly.spreadDeg - 25) < 0.1 && Math.abs(sLate.spreadDeg - 70) < 0.1);
  assert.ok(Math.abs(sEarly.angleDeg - 0) < 0.1 && Math.abs(sLate.angleDeg - 30) < 0.1);
  assert.ok(Math.abs(sEarly.opacity - 0.15) < 0.001 && Math.abs(sLate.opacity - 0.6) < 0.001);
});



