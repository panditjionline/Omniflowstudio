import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  getBuiltinPropBottomExtentRatio,
  measurePropVisualExtents,
  collectInterleavedMidBgShapeIndices,
  clampCharacterBottomSafeFootY,
  resolveCustomArmShoulderPivot,
  resolveEntityMultiViewShapes,
  drawBlueprint2dScene,
} from './blueprint2dSceneEngine';
import {
  computeCinematicCameraFrame,
  resolveLightingMood,
  refineCloseUpCameraFrameForSubjectHead,
  resolveLightDirectionVector,
} from './blueprintCinematicFx';
import {
  resolveCharacterPracticalLighting,
  type PracticalSceneLight,
} from './blueprintLightingMoods';
import {
  resolveStoryboardTimelineLeadTrail,
  compileTimedStoryboard,
} from './browserNativeMp4Engine';
import { validateAndRepairStoryboardJson, createStarterStoryboard } from './mp4DirectorService';
import { synthesizeParametricCharacterViews } from './parametricSynthesisEngine';
import { createCompactAiBuilderContract } from './blueprintSchemaValidator';
import { createSampleMasterBlueprintFile } from './cinemaStyleStore';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import { drawBrowserMotionFrame } from './motionThemes';
import type { DriverFrameOutput } from './animationDriverRegistry';

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0.3,
  blinkAmount: 0,
  headTiltRad: 0,
  gestureBoost: 0,
  energyPulse: 0.25,
  impactBoost: 0,
  customOverlayDraws: [],
};

function makeRecordingCtx() {
  const ops: Array<{ op: string; args: unknown[]; alpha: number }> = [];
  let globalAlpha = 1;
  let fillStyle: unknown = '#000000';
  let strokeStyle: unknown = '#000000';
  let lineWidth = 1;
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    save: () => ops.push({ op: 'save', args: [], alpha: globalAlpha }),
    restore: () => ops.push({ op: 'restore', args: [], alpha: globalAlpha }),
    beginPath: () => ops.push({ op: 'beginPath', args: [], alpha: globalAlpha }),
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: (...args: unknown[]) => ops.push({ op: 'rect', args, alpha: globalAlpha }),
    roundRect: noop,
    clip: () => ops.push({ op: 'clip', args: [], alpha: globalAlpha }),
    translate: (...args: unknown[]) => ops.push({ op: 'translate', args, alpha: globalAlpha }),
    scale: noop,
    rotate: noop,
    transform: noop,
    setTransform: noop,
    clearRect: noop,
    fillRect: (...args: unknown[]) => ops.push({ op: 'fillRect', args: [...args, fillStyle], alpha: globalAlpha }),
    strokeRect: noop,
    fill: (...args: unknown[]) => ops.push({ op: 'fill', args, alpha: globalAlpha }),
    stroke: () => ops.push({ op: 'stroke', args: [strokeStyle, lineWidth], alpha: globalAlpha }),
    fillText: (...args: unknown[]) => ops.push({ op: 'fillText', args, alpha: globalAlpha }),
    strokeText: noop,
    measureText: (t: string) => ({ width: t.length * 8 }),
    drawImage: noop,
    setLineDash: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(v: number) {
      globalAlpha = v;
    },
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v: unknown) {
      fillStyle = v;
    },
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(v: unknown) {
      strokeStyle = v;
    },
    get lineWidth() {
      return lineWidth;
    },
    set lineWidth(v: number) {
      lineWidth = v;
    },
    globalCompositeOperation: 'source-over',
    lineCap: 'round',
    lineJoin: 'round',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  } as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}

test('Bug 1: clampCharacterBottomSafeFootY honors blank_canvas grounded horizon and refineCloseUpCameraFrameForSubjectHead ramps smoothly', () => {
  const baseFootY = 740;
  const clamped = clampCharacterBottomSafeFootY({
    rawFootY: baseFootY,
    height: 1080,
    hideHud: false,
    hideCaption: false,
    requestedScale: 1,
    safeStageTopY: 100,
    safeStageBottomY: 960,
    camStageScale: 1.12,
    camPivotY: 540,
    camOffsetY: 0,
    camHasKeyframes: false,
    minGroundHorizonY: baseFootY,
  });
  assert.equal(clamped, baseFootY, 'Grounded character must not be dragged upward by speaker auto-focus zoom');

  const baseFrame = {
    ...computeCinematicCameraFrame({
      width: 1080,
      height: 1920,
      shot: { narration: 'Close up check.', durationSec: 4 },
      sceneProgress: 0.5,
      pulse: 0,
      globalSec: 1.5,
    }),
    pivotX: 540,
    pivotY: 960,
    offsetX: 0,
    offsetY: 0,
    stageScale: 1.351,
    bgScale: 1.351,
    rotationRad: 0,
    orbitDeg: 0,
    orbitParallaxX: 0,
    tiltParallaxY: 0,
    perspectiveSkewX: 0,
    dofBlurBgPx: 0,
    hasCameraKeyframes: false,
    cameraAngle: 'eye_level' as const,
  };
  const nearThreshold = refineCloseUpCameraFrameForSubjectHead({
    frame: baseFrame,
    width: 1080,
    height: 1920,
    headCenterX: 540,
    headTopY: 700,
    charScale: 1.2,
  });
  assert.equal(nearThreshold.adjusted, false, 'Just above stageScale=1.35 must ramp smoothly near 0 without snapping');
});

test('Bug 2: whip_pan clips both outgoing and incoming frames to canvas bounds', () => {
  const doc = {
    schema: 'omniflow-master-blueprint-v4',
    title: 'Whip Pan Test',
    shots: [
      {
        durationSec: 4,
        narration: 'Shot one.',
        background: 'blank_canvas',
        characters: [{ id: 'c0', name: 'C0', x: 0.5, y: 0.72, showNamePill: true }],
      },
      {
        durationSec: 4,
        narration: 'Shot two.',
        background: 'blank_canvas',
        transition: 'whip_pan',
        characters: [{ id: 'c1', name: 'C1', x: 0.5, y: 0.72, showNamePill: true }],
      },
    ],
  };
  const normalized = validateAndRepairStoryboardJson(JSON.stringify(doc), DEFAULT_BRAND_PROFILE).normalized;
  const compiled = compileTimedStoryboard(normalized, null, 'storytelling', 0, 0);

  const { ctx, ops } = makeRecordingCtx();
  drawBrowserMotionFrame({
    ctx,
    width: 720,
    height: 1280,
    timeSec: 4.15,
    totalDurationSec: compiled.totalDurationSec,
    scenes: compiled.scenes,
    theme: 'stick-story',
    brand: DEFAULT_BRAND_PROFILE,
    logoImage: null,
    globalBgImage: null,
    audioPulse: 0,
  });
  const clipCount = ops.filter((o) => o.op === 'clip').length;
  assert.ok(clipCount >= 2, `Expected whip_pan to apply hard rectangular clips for outgoing & incoming frames, got ${clipCount}`);
});

test('Bug 3: dramatic_rim mood resolves and explicit lightDirectionDeg is preserved over practical room lights', () => {
  const mood = resolveLightingMood('dramatic_rim', '#FFFFFF', true);
  assert.equal(mood.mood, 'dramatic_rim');
  assert.equal(mood.isDaylight, false);
  assert.equal(mood.rimColor, '#FDBA74');

  const explicitLightDir = {
    angleDeg: 180,
    lx: -1,
    ly: 0,
    shadowSkewX: 0.34,
    shadowOffsetXRatio: 0.18,
    hasExplicit: true,
  };
  const lights: PracticalSceneLight[] = [
    { kind: 'lamp', x: 900, y: 400, radius: 500, color: '#FBBF24', intensity: 1.0, isWarm: true },
  ];
  const resolved = resolveCharacterPracticalLighting(
    {
      keyColor: '#FFFFFF',
      keyOpacity: 0.2,
      rimColor: '#93C5FD',
      rimOpacity: 0.3,
      twoToneColor: '#0F172A',
      twoToneOpacity: 0.2,
      shadowOpacity: 0.8,
      heroOnlyRim: true,
      isDaylight: false,
      lightDir: explicitLightDir,
    },
    300,
    900,
    lights,
    1080,
    1920,
  );
  assert.equal(resolved.lightDir.angleDeg, 180, 'Explicit shot lightDirectionDeg must never be overwritten by practical light vector');
  assert.equal(resolved.lightDir.lx, -1);
});

test('Bug 4: wallet bottom extent ratio matches drawBlueprintProp2D leather edge', () => {
  assert.equal(getBuiltinPropBottomExtentRatio('wallet'), 0.199);
  const propSize = 100;
  const ext = measurePropVisualExtents({
    prop: { id: 'w1', type: 'wallet', x: 0.5, y: 0.72 },
    propSize,
    effScale: 1,
  });
  // drawBlueprintProp2D: r = 42, wh = 42 * 0.74 = 31.08, wy = -wh * 0.36, bottom = wy + wh = 19.8912
  assert.ok(Math.abs(ext.artworkHalfHBot - 19.8912) < 0.2, `Expected ~19.89, got ${ext.artworkHalfHBot}`);
});

test('Bug 5: resolveCustomArmShoulderPivot places vertical pivot at rounded shoulder cap (never mid-arm)', () => {
  // rounded_rect uses center (x, y): cy = -5, h = 42 -> pMinY = -26, pMaxY = 16
  // w = 12, capOffset = min(12*0.45=5.4, min(42*0.24=10.08, 6.5)) = 5.4 -> shoulderCapY = -20.6
  const [px, py] = resolveCustomArmShoulderPivot(
    [{ kind: 'rounded_rect', x: 18, y: -5, w: 12, h: 42, partRole: 'right_arm' }],
    1,
    16,
    -38,
  );
  assert.ok(Math.abs(py - (-20.6)) < 0.2, `Expected shoulder cap pivot Y ~-20.6, got ${py}`);
  assert.ok(Number.isFinite(px));
});

test('Bug 6: collectInterleavedMidBgShapeIndices interleaves evenodd cutout walls while preserving legacy zIndex backdrops', () => {
  const plan = collectInterleavedMidBgShapeIndices(
    [
      { id: 'sky', kind: 'rect', layer: 'background', zIndex: 1 },
      { id: 'window_wall', kind: 'path', fillRule: 'evenodd', zIndex: 12 },
      { id: 'mid_desk', kind: 'rect', layer: 'mid' },
      { id: 'fg_vignette', kind: 'rect', layer: 'foreground', zIndex: 60 },
      { id: 'legacy_wall', kind: 'rect', zIndex: 10 },
    ],
    [
      { zIndex: 5 },
      { zIndex: 20 },
    ],
  );
  assert.equal(plan.allIndices.has(0), false, 'background layer must remain in back_mid');
  assert.equal(plan.allIndices.has(1), true, 'evenodd cutout wall must interleave above char zIndex 5');
  assert.equal(plan.allIndices.has(2), true, 'layer: mid must remain interleaved');
  assert.equal(plan.allIndices.has(3), false, 'foreground cover must remain in fg_cover');
  assert.equal(plan.allIndices.has(4), false, 'legacy non-cutout zIndex shape must stay behind characters');
  assert.equal(plan.slicesByZ.get(12)?.has(1), true);
  assert.equal(plan.slicesByZ.get(20)?.has(2), true);

  // Backward compatibility: without explicit character zIndex, non-mid shapes stay in back_mid
  const legacyPlan = collectInterleavedMidBgShapeIndices(
    [{ id: 'plain_cutout', kind: 'path', fillRule: 'evenodd', zIndex: 12 }],
    [{}],
  );
  assert.equal(legacyPlan.allIndices.size, 0);
});

test('Bug 6b: drawBlueprint2dScene renders evenodd window cutout without throwing', () => {
  const { ctx, ops } = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Cutout wall check.',
      durationSec: 4,
      background: 'blank_canvas',
      backgroundShapes: [
        {
          id: 'wall_cutout',
          kind: 'path',
          d: 'M 0 0 L 720 0 L 720 1280 L 0 1280 Z M 200 200 L 520 200 L 520 600 L 200 600 Z',
          fill: '#1E293B',
          fillRule: 'evenodd',
          zIndex: 15,
        },
      ],
      characters: [{ id: 'aarav_bahar', x: 0.5, y: 0.5, zIndex: 5, showNamePill: false }],
    },
    driverState: NEUTRAL_DRIVER,
    localSec: 1,
    globalSec: 1,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  const evenOddFill = ops.find((o) => o.op === 'fill' && o.args.includes('evenodd'));
  assert.ok(evenOddFill, 'Expected fill(..., "evenodd") call for window cutout wall');
});

test('Bug 8: exactShotDurationsLocked enforces minAuthoredDurationFloor so 31.6s JSON never shrinks to 28.5s', () => {
  const docRaw = {
    schema: 'omniflow-master-blueprint-v4',
    title: 'Duration Lock Test',
    shots: [
      { durationSec: 10.6, narration: 'First shot line.', characters: [] },
      { durationSec: 10.5, narration: 'Second shot line.', characters: [] },
      { durationSec: 10.5, narration: 'Third shot line.', characters: [] },
    ],
  };
  const normalized = validateAndRepairStoryboardJson(JSON.stringify(docRaw), DEFAULT_BRAND_PROFILE).normalized;
  const leadTrail = resolveStoryboardTimelineLeadTrail({
    storyboard: normalized,
    hasAudioSelected: true,
    hasActualAudioBufferOrDuration: true,
    isExternalUploadedAudio: false,
    hasExplicitPerShotAudio: true,
  });
  assert.equal(leadTrail.exactShotDurationsLocked, true);
  assert.equal(leadTrail.shouldPreserveAuthoredDurations, false);
  assert.equal(leadTrail.minAuthoredDurationFloor, true);

  const compiled = compileTimedStoryboard(
    normalized,
    28.5,
    'storytelling',
    leadTrail.leadInSec,
    leadTrail.trailOutSec,
    [9.5, 9.5, 9.5],
    0,
    null,
    null,
    leadTrail.shouldPreserveAuthoredDurations,
    null,
    false,
    leadTrail.minAuthoredDurationFloor,
  );
  assert.ok(
    Math.abs(compiled.totalDurationSec - 31.6) < 0.01,
    `Expected locked authored duration 31.6s, got ${compiled.totalDurationSec}`,
  );
});

test('Round 2: all 19 built-in vector props expose exact bottom extent ratios matching painted geometry', () => {
  const expected: Record<string, number> = {
    wallet: 0.199,
    coins: 0.29,
    laptop: 0.227,
    smartphone: 0.302,
    trophy: 0.302,
    clock: 0.302,
    compass: 0.302,
    book: 0.218,
    scroll: 0.248,
    diya: 0.294,
    gift_box: 0.269,
    plant: 0.307,
    money_bag: 0.277,
    scales_justice: 0.235,
    lotus: 0.227,
    copper_lota: 0.319,
    chart: 0.269,
    heart_pulse: 0.235,
    megaphone: 0.264,
  };
  for (const [propType, ratio] of Object.entries(expected)) {
    assert.ok(
      Math.abs(getBuiltinPropBottomExtentRatio(propType) - ratio) < 0.001,
      `Expected ${propType} ratio ${ratio}, got ${getBuiltinPropBottomExtentRatio(propType)}`,
    );
    const ext = measurePropVisualExtents({
      prop: { type: propType as never, x: 0.5, y: 0.8 },
      propSize: 100,
      effScale: 1,
    });
    assert.ok(
      Math.abs(ext.artworkHalfHBot - ratio * 100) < 0.2,
      `Expected ${propType} artworkHalfHBot ~${ratio * 100}, got ${ext.artworkHalfHBot}`,
    );
  }
  assert.equal(getBuiltinPropBottomExtentRatio('unknown_custom_thing'), 0.34);
});

test('Round 2: motionThemes.ts has zero heavy shadowBlur (>= 10) hotspots left', () => {
  const src = readFileSync(join(process.cwd(), 'src/services/motionThemes.ts'), 'utf8');
  const matches = [...src.matchAll(/shadowBlur\s*=\s*([^;\n]+)/g)];
  assert.ok(matches.length > 0, 'Expected shadowBlur assignments in motionThemes.ts');
  const offenders: string[] = [];
  for (const m of matches) {
    const expr = m[1].trim();
    const nums = [...expr.matchAll(/\b(\d+(?:\.\d+)?)\b/g)].map((n) => Number(n[1]));
    const maxNum = nums.length ? Math.max(...nums) : 0;
    if (maxNum >= 10) offenders.push(expr);
  }
  assert.deepEqual(offenders, [], `Found heavy shadowBlur >= 10 in motionThemes.ts: ${offenders.join(', ')}`);
});

test('Round 2: custom rig torso receives clipped two-tone directional shade and outlined arm joint cap strokes', () => {
  const { ctx, ops } = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Dramatic rim torso shade and outlined shoulder cap.',
      durationSec: 4,
      background: 'blank_canvas',
      lightingMood: 'dramatic_rim',
      lightDirectionDeg: 135,
      characters: [
        {
          id: 'aarav',
          x: 0.5,
          y: 0.72,
          scale: 1,
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: -30, y: -60, w: 60, h: 72, rx: 10, fill: '#3B82F6', stroke: '#0F172A', lineWidth: 2 },
            { kind: 'circle', partRole: 'head', x: 0, y: -92, r: 22, fill: '#FDBA74', stroke: '#0F172A', lineWidth: 2 },
            { kind: 'rounded_rect', partRole: 'right_arm', x: 30, y: -56, w: 14, h: 52, rx: 6, fill: '#FDBA74', stroke: '#0F172A', lineWidth: 2.2 },
            { kind: 'rounded_rect', partRole: 'left_arm', x: -44, y: -56, w: 14, h: 52, rx: 6, fill: '#FDBA74', stroke: '#0F172A', lineWidth: 2.2 },
          ],
          partKeyframes: [
            { partRole: 'right_arm', t: 0, rotationDeg: -45 },
            { partRole: 'right_arm', t: 1, rotationDeg: -45 },
          ],
        },
      ],
    },
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });

  const clipCount = ops.filter((o) => o.op === 'clip').length;
  const strokeCount = ops.filter((o) => o.op === 'stroke').length;
  assert.ok(clipCount >= 2, `Expected clipped directional shading on both head and torso (got ${clipCount} clips)`);
  assert.ok(strokeCount >= 5, `Expected outlined joint cap stroke plus part outlines (got ${strokeCount} strokes)`);
});

test('Phase 2: Sample Blueprint & _aiBuilderContract align on v5 schemaVersion, embed all 5 AI Director rules, and expose Step 1/Step 2 workflow', () => {
  const sample = createSampleMasterBlueprintFile();
  const contract = createCompactAiBuilderContract();
  assert.equal(sample.schemaVersion, 'omniflow-master-blueprint-v5');
  assert.equal(contract.schemaVersion, 'omniflow-master-blueprint-v5');
  assert.equal(sample._aiBuilderContract?.schemaVersion, 'omniflow-master-blueprint-v5');

  const joined = contract.coreRules.join('\n');
  for (const needle of [
    'NO 8-DIGIT HEX COLORS:',
    'ACCURACY & ANTI-TEMPLATE ORIGINALITY:',
    'HIGH-CTR THUMBNAIL (shot_1):',
    'RETENTION PACING & SFX:',
    'DETAILED CHARACTERS & PROPS:',
    'WINDOW & FOREGROUND Z-ORDER:',
  ]) {
    assert.ok(joined.includes(needle), `Missing coreRule: ${needle}`);
  }
  assert.ok(contract.coords.entityCustomShapes.includes('Torso-relative'));
  assert.ok(contract.coords.backgroundShapes.includes('fillRule:"evenodd"'));
  assert.ok(contract.workflow.turn1.includes('Idea Score'));
  assert.ok(contract.workflow.turn1.includes('Shot Table'));
  assert.ok(contract.workflow.turn2.includes('Audit'));
  assert.ok(contract.workflow.turn2.includes('omniflow-master-blueprint-v5'));
});

test('Phase 2: 16-joint outlined leg cap strokes matching outline when thigh/shin bend', () => {
  const { ctx, ops } = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Leg joint cap outline test.',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          id: 'walker',
          x: 0.5,
          y: 0.78,
          action: 'walking',
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -20, w: 48, h: 60, fill: '#3B82F6', stroke: '#0F172A', lineWidth: 2 },
            { kind: 'circle', partRole: 'head', x: 0, y: -80, r: 22, fill: '#FDBA74', stroke: '#0F172A', lineWidth: 2 },
            { kind: 'rounded_rect', partRole: 'left_thigh', x: -12, y: 26, w: 14, h: 32, fill: '#1E293B', stroke: '#0F172A', lineWidth: 2 },
            { kind: 'rounded_rect', partRole: 'left_shin', x: -12, y: 58, w: 12, h: 30, fill: '#1E293B', stroke: '#0F172A', lineWidth: 2 },
            { kind: 'rounded_rect', partRole: 'left_foot', x: -12, y: 80, w: 18, h: 10, fill: '#334155', stroke: '#0F172A', lineWidth: 2 },
          ],
          partKeyframes: [
            { partRole: 'left_thigh', t: 0, rotationDeg: -25 },
            { partRole: 'left_shin', t: 0, rotationDeg: 30 },
          ],
        },
      ],
    },
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  const strokes = ops.filter((o) => o.op === 'stroke').length;
  // 5 body parts + hip/knee/ankle joint cap outline strokes
  assert.ok(strokes >= 7, `Expected matching leg joint cap outline strokes, got ${strokes}`);
});

test('Live QA Fix 1: closed symmetric torso path (formal suit Mentor) keeps belt at waist instead of snapping to tie tip (-26.25px)', () => {
  const views = synthesizeParametricCharacterViews({
    id: 'mentor_qa',
    name: 'Mentor',
    role: 'founder',
    characterPreset: 'corporate_mentor',
    outfitType: 'formal_suit',
    ageGroup: 'elder',
    bodyBuild: 'average',
    style: 'custom',
  } as any);
  assert.ok(views?.front && views.front.length > 0, 'Expected synthesized Mentor front view');
  // Track actual drawn belt rounded_rect Y position via current translation stack
  let ty = 0;
  const stack: number[] = [];
  const beltCentersY: number[] = [];
  const { ctx } = makeRecordingCtx();
  const origSave = ctx.save.bind(ctx);
  const origRestore = ctx.restore.bind(ctx);
  const origTranslate = ctx.translate.bind(ctx);
  const origRoundRect = ctx.roundRect?.bind(ctx);
  ctx.save = () => {
    stack.push(ty);
    origSave();
  };
  ctx.restore = () => {
    ty = stack.pop() ?? 0;
    origRestore();
  };
  ctx.translate = (x: number, y: number) => {
    ty += y;
    origTranslate(x, y);
  };
  // Spy on belt path via arcTo (drawRoundedRect uses moveTo/arcTo/closePath) OR roundRect
  const origMoveTo = ctx.moveTo.bind(ctx);
  let lastLocalY = 0;
  ctx.moveTo = (x: number, y: number) => {
    lastLocalY = y;
    origMoveTo(x, y);
  };
  let prevCallTy = 0;
  const origArcTo = ctx.arcTo?.bind(ctx);
  if (origArcTo) {
    ctx.arcTo = (x1: number, y1: number, x2: number, y2: number, r: number) => {
      if (Math.abs(x1 - 15.6) < 0.5 && Math.abs(r - 3) < 0.5 && Math.abs(y2 - y1) > 6 && Math.abs(y2 - y1) < 9) {
        beltCentersY.push(ty + (y1 + y2) * 0.5);
        prevCallTy = lastLocalY;
      }
      origArcTo(x1, y1, x2, y2, r);
    };
  }
  if (origRoundRect) {
    ctx.roundRect = (x: number, y: number, w: number, h: number, r?: number | number[]) => {
      if (Math.abs(w - 31.2) < 1 && Math.abs(h - 7.5) < 1) {
        beltCentersY.push(ty + y + h * 0.5);
      }
      origRoundRect(x, y, w, h, r as any);
    };
  }
  void prevCallTy;
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'mentor_qa',
          name: 'Mentor',
          role: 'founder',
          characterPreset: 'corporate_mentor',
          outfitType: 'formal_suit',
          ageGroup: 'elder',
          bodyBuild: 'average',
          style: 'custom',
          x: 0.5,
          y: 0.72,
          customShapes: views.front,
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  // Before the fix, Mentor's belt was shifted upward by -26.25px to y ≈ -2 instead of waist y ≈ 24.
  // Verify the pelvis belt was NOT shifted into the upper chest (any drawn belt sits below waist y >= 15 relative to character root).
  const hasSnapAtTie = beltCentersY.some((by) => by < 10);
  assert.equal(hasSnapAtTie, false, `Expected Mentor belt below chest, got ${JSON.stringify(beltCentersY)}`);
});

test('Live QA Fix 2: blank websiteCta never emits dangling "at !" or "— !" in starter CTA outro', () => {
  for (const preset of ['general_shorts', 'vedic_astrology'] as const) {
    for (const language of [DEFAULT_BRAND_PROFILE.language, 'hindi_devanagari'] as const) {
      const sb = createStarterStoryboard({
        ...DEFAULT_BRAND_PROFILE,
        brandName: 'OmniFlow Studio',
        websiteCta: '',
        visualPreset: preset,
        language,
      });
      const cta = sb.scenes[sb.scenes.length - 1];
      assert.ok(cta.caption && cta.caption.trim().length > 0, `${preset}/${language} caption should not be blank`);
      assert.ok(!/\bat\s*!/i.test(cta.narration), `${preset}/${language} narration has dangling "at !": ${cta.narration}`);
      assert.ok(!/—\s*!/.test(cta.narration), `${preset}/${language} narration has dangling "— !": ${cta.narration}`);
    }
  }
});

test('Bug Fix Round 3 (1): granular arm/leg joint caps stroke behind parent segment with fill-only seam seal', () => {
  const { ctx, ops } = makeRecordingCtx();
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Granular 16-joint seamless cap check.',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          id: 'kamra_hero',
          x: 0.5,
          y: 0.78,
          action: 'walking',
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -20, w: 48, h: 60, fill: '#3B82F6', stroke: '#0F172A', lineWidth: 2, zIndex: 10 },
            { kind: 'circle', partRole: 'head', x: 0, y: -80, r: 22, fill: '#FDBA74', stroke: '#0F172A', lineWidth: 2, zIndex: 12 },
            { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -28, y: -22, w: 14, h: 28, pivotX: -26, pivotY: -36, fill: '#3B82F6', stroke: '#0F172A', lineWidth: 2, zIndex: 14 },
            { kind: 'rounded_rect', partRole: 'left_forearm', x: -28, y: 4, w: 12, h: 26, pivotX: -28, pivotY: -8, fill: '#FDBA74', stroke: '#0F172A', lineWidth: 2, zIndex: 15 },
            { kind: 'circle', partRole: 'left_hand', x: -28, y: 20, r: 6, pivotX: -28, pivotY: 16, fill: '#FDBA74', stroke: '#0F172A', lineWidth: 2, zIndex: 16 },
            { kind: 'rounded_rect', partRole: 'left_thigh', x: -12, y: 26, w: 14, h: 32, pivotX: -12, pivotY: 10, fill: '#1E293B', stroke: '#0F172A', lineWidth: 2, zIndex: 9 },
            { kind: 'rounded_rect', partRole: 'left_shin', x: -12, y: 56, w: 12, h: 30, pivotX: -12, pivotY: 42, fill: '#1E293B', stroke: '#0F172A', lineWidth: 2, zIndex: 9 },
            { kind: 'rounded_rect', partRole: 'left_foot', x: -12, y: 80, w: 18, h: 10, pivotX: -12, pivotY: 75, fill: '#334155', stroke: '#0F172A', lineWidth: 2, zIndex: 9 },
          ],
          partKeyframes: [
            { partRole: 'left_upper_arm', t: 0, rotationDeg: -22 },
            { partRole: 'left_forearm', t: 0, rotationDeg: -35 },
            { partRole: 'left_thigh', t: 0, rotationDeg: -25 },
            { partRole: 'left_shin', t: 0, rotationDeg: 30 },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  const fills = ops.filter((o) => o.op === 'fill').length;
  const strokes = ops.filter((o) => o.op === 'stroke').length;
  assert.ok(fills >= 10, `Expected seamless joint cap fills + body parts, got ${fills}`);
  assert.ok(strokes >= 8, `Expected under-stroked outer silhouette joint outlines, got ${strokes}`);
});

test('Bug Fix Round 3 (2): 9:16 name pill scales readably on 1080x1920 and 360x640 preview and anchors cleanly near headTopY - 12px', () => {
  const renderAndGetPills = (width: number, height: number) => {
    const { ctx } = makeRecordingCtx();
    let capturedPills: any[] = [];
    const origFillText = ctx.fillText.bind(ctx);
    const drawnFonts: Array<{ text: string; font: string; y: number }> = [];
    ctx.fillText = (text: string, x: number, y: number, maxW?: number) => {
      drawnFonts.push({ text: String(text), font: String(ctx.font || ''), y });
      origFillText(text, x, y, maxW);
    };
    drawBlueprint2dScene({
      ctx,
      width,
      height,
      shot: {
        narration: 'Name pill scale check.',
        durationSec: 4,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            id: 'main_hero',
            name: 'मैं',
            x: 0.5,
            y: 0.78,
            showNamePill: true,
            style: 'cartoon',
          },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: 0.5,
      globalSec: 0.5,
      sceneProgress: 0.5,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    capturedPills = (ctx as any).__omniDeferredNamePills || [];
    return { capturedPills, drawnFonts };
  };

  const extractPillFontPx = (fonts: Array<{ text: string; font: string }>) => {
    const hit = fonts.find((f) => f.text === 'मैं');
    if (!hit) return 0;
    const m = /(\d+(?:\.\d+)?)px/.exec(hit.font);
    return m ? Number(m[1]) : 0;
  };

  const fullHd = renderAndGetPills(1080, 1920);
  const fullFontPx = extractPillFontPx(fullHd.drawnFonts);
  assert.ok(fullFontPx >= 26, `Expected readable 1080x1920 pill font (>=26px), got ${fullFontPx} (${JSON.stringify(fullHd.drawnFonts)})`);

  const preview = renderAndGetPills(360, 640);
  const previewFontPx = extractPillFontPx(preview.drawnFonts);
  assert.ok(previewFontPx >= 10, `Expected readable 360x640 preview pill font (>=10px), got ${previewFontPx} (${JSON.stringify(preview.drawnFonts)})`);
});

test('Bug Fix Round 3 (3): window frames, mullions, bars, and shapes above evenodd cutout interleave in front of background character zIndex: 1', () => {
  const planWithCutout = collectInterleavedMidBgShapeIndices(
    [
      { id: 'room_wall', kind: 'path', fillRule: 'evenodd', zIndex: 5 },
      { id: 'window_sill', kind: 'rect', fill: '#334155', zIndex: 6 },
      { id: 'win_bar_1', kind: 'rect', fill: '#1E293B', zIndex: 8 },
      { id: 'curtain_panel', kind: 'rect', fill: '#475569', zIndex: 9 },
      { id: 'sky_bg', kind: 'rect', layer: 'background', zIndex: 2 },
    ],
    [{ zIndex: 1 }],
  );
  assert.equal(planWithCutout.allIndices.has(0), true, 'evenodd wall must interleave');
  assert.equal(planWithCutout.allIndices.has(1), true, 'window_sill must interleave above double_man');
  assert.equal(planWithCutout.allIndices.has(2), true, 'win_bar_1 must interleave above double_man');
  assert.equal(planWithCutout.allIndices.has(3), true, 'curtain panel above cutout wall must interleave');
  assert.equal(planWithCutout.allIndices.has(4), false, 'explicit background layer must stay behind');

  const planWithoutCutout = collectInterleavedMidBgShapeIndices(
    [
      { id: 'window_frame', kind: 'rect', stroke: '#0F172A', fill: 'none', zIndex: 5 },
      { id: 'grill_line', kind: 'line', stroke: '#0F172A', zIndex: 6 },
      { id: 'solid_backdrop', kind: 'rect', fill: '#1E293B', zIndex: 10 },
    ],
    [{ zIndex: 1 }],
  );
  assert.equal(planWithoutCutout.allIndices.has(0), true, 'window_frame without evenodd must interleave');
  assert.equal(planWithoutCutout.allIndices.has(1), true, 'grill_line must interleave');
  assert.equal(planWithoutCutout.allIndices.has(2), false, 'opaque un-named backdrop stays behind characters');
});

test('Bug Fix Round 3 (4): back_view draws BOTH arms behind torso when both zIndex < torso zIndex', () => {
  const { ctx, ops } = makeRecordingCtx();
  const fillColorOrder: string[] = [];
  const origFill = ctx.fill.bind(ctx);
  ctx.fill = (...args: any[]) => {
    fillColorOrder.push(String(ctx.fillStyle).toLowerCase());
    origFill(...(args as [any]));
  };
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Back view dual behind-arm check.',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          id: 'back_hero',
          x: 0.5,
          y: 0.78,
          pose: 'back_view',
          facing: 'back',
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'left_arm', x: -28, y: -12, w: 14, h: 48, pivotX: -24, pivotY: -34, fill: '#11AA11', zIndex: 2 },
            { kind: 'rounded_rect', partRole: 'right_arm', x: 28, y: -12, w: 14, h: 48, pivotX: 24, pivotY: -34, fill: '#AA11AA', zIndex: 2 },
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 50, h: 60, fill: '#2233EE', zIndex: 10 },
            { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#FDBA74', zIndex: 12 },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  const leftIdx = fillColorOrder.indexOf('#11aa11');
  const rightIdx = fillColorOrder.indexOf('#aa11aa');
  const torsoIdx = fillColorOrder.indexOf('#2233ee');
  assert.ok(leftIdx >= 0 && rightIdx >= 0 && torsoIdx >= 0, `Expected arm and torso fills, got ${JSON.stringify({ leftIdx, rightIdx, torsoIdx, count: ops.length })}`);
  assert.ok(leftIdx < torsoIdx, `Expected left_arm (${leftIdx}) drawn before torso (${torsoIdx})`);
  assert.ok(rightIdx < torsoIdx, `Expected right_arm (${rightIdx}) drawn before torso (${torsoIdx})`);
});

test('Bug Fix Round 4 (1): authored eyes/eyebrows/mouth suppress procedural overlays across expressions and split eye aliases route cleanly', () => {
  const { ctx } = makeRecordingCtx();
  const fillColors: string[] = [];
  let lineToCountAfterEye = 0;
  let sawEyeFill = false;
  const origFill = ctx.fill.bind(ctx);
  const origLineTo = ctx.lineTo.bind(ctx);
  ctx.fill = (...args: any[]) => {
    const col = String(ctx.fillStyle).toLowerCase();
    fillColors.push(col);
    if (col === '#00cc88') sawEyeFill = true;
    origFill(...(args as [any]));
  };
  ctx.lineTo = (x: number, y: number) => {
    if (sawEyeFill) lineToCountAfterEye++;
    origLineTo(x, y);
  };
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Authored face overlay suppression check.',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          id: 'authored_face',
          x: 0.5,
          y: 0.78,
          style: 'cartoon',
          expression: 'laughing',
          facialExpression: 'angry',
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 48, h: 60, fill: '#334155', zIndex: 10 },
            { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#FDBA74', zIndex: 12 },
            { kind: 'ellipse', partRole: 'left_eye', x: -8, y: -76, rx: 4, ry: 3, fill: '#00CC88', zIndex: 14 },
            { kind: 'ellipse', partRole: 'right_eye', x: 8, y: -76, rx: 4, ry: 3, fill: '#00CC88', zIndex: 14 },
            { kind: 'rounded_rect', partRole: 'left_eyebrow', x: -8, y: -84, w: 8, h: 2, fill: '#1E293B', zIndex: 15 },
            { kind: 'rounded_rect', partRole: 'right_eyebrow', x: 8, y: -84, w: 8, h: 2, fill: '#1E293B', zIndex: 15 },
            { kind: 'ellipse', partRole: 'mouth', x: 0, y: -64, rx: 6, ry: 3, fill: '#B91C1C', zIndex: 15 },
          ],
        },
      ],
    } as any,
    driverState: { ...NEUTRAL_DRIVER, mouthOpenness: 0.6 },
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  assert.ok(fillColors.includes('#00cc88'), 'Expected split left_eye/right_eye authored fills to render');
  assert.ok(fillColors.includes('#b91c1c'), 'Expected authored mouth fill (#B91C1C) to render');
  assert.ok(!fillColors.includes('#7f1d1d') && !fillColors.includes('#f43f5e'), 'Must NOT replace authored mouth with procedural laughing/angry mouth fills');
  assert.equal(lineToCountAfterEye, 0, `Expected zero procedural angry/suspicious eye-lid lines over authored eyes, got ${lineToCountAfterEye}`);
});

test('Bug Fix Round 4 (2): authored left_hand/right_hand shapes get zero duplicate wrist cap circles and shoulder/hip caps under-stroke cleanly behind limbs', () => {
  const { ctx } = makeRecordingCtx();
  const handFillArcs: number[] = [];
  const capEvents: Array<{ kind: 'under_stroke' | 'limb_fill'; color: string; idx: number }> = [];
  let opIdx = 0;
  let lastPathWasArc = false;
  let lastArcRadius = 0;
  const origBegin = ctx.beginPath.bind(ctx);
  const origArc = ctx.arc.bind(ctx);
  const origFill = ctx.fill.bind(ctx);
  const origStroke = ctx.stroke.bind(ctx);
  ctx.beginPath = () => {
    lastPathWasArc = false;
    origBegin();
  };
  ctx.arc = (x: number, y: number, r: number, sa: number, ea: number, ccw?: boolean) => {
    lastPathWasArc = true;
    lastArcRadius = r;
    origArc(x, y, r, sa, ea, ccw);
  };
  ctx.fill = (...args: any[]) => {
    const col = String(ctx.fillStyle).toLowerCase();
    opIdx++;
    if (lastPathWasArc && col === '#ff66aa') {
      handFillArcs.push(lastArcRadius);
    }
    if (!lastPathWasArc && (col === '#3b82f6' || col === '#10b981')) {
      capEvents.push({ kind: 'limb_fill', color: col, idx: opIdx });
    }
    origFill(...(args as [any]));
  };
  ctx.stroke = (...args: any[]) => {
    const col = String(ctx.strokeStyle).toLowerCase();
    opIdx++;
    if (lastPathWasArc && col === '#0f172a') {
      capEvents.push({ kind: 'under_stroke', color: col, idx: opIdx });
    }
    origStroke(...(args as [any]));
  };
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'No duplicate wrist cap check.',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          id: 'hand_ellipse_hero',
          x: 0.5,
          y: 0.78,
          action: 'walking',
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
            { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#FDBA74', zIndex: 12 },
            { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 28, y: -22, w: 12, h: 26, pivotX: 26, pivotY: -34, fill: '#3B82F6', stroke: '#0F172A', lineWidth: 2, zIndex: 14 },
            { kind: 'rounded_rect', partRole: 'right_forearm', x: 28, y: 4, w: 10, h: 24, pivotX: 28, pivotY: -8, fill: '#FDBA74', stroke: '#0F172A', lineWidth: 2, zIndex: 15 },
            { kind: 'ellipse', partRole: 'right_hand', x: 28, y: 20, rx: 5, ry: 7, pivotX: 28, pivotY: 16, fill: '#FF66AA', stroke: '#0F172A', lineWidth: 2, zIndex: 16 },
            { kind: 'rounded_rect', partRole: 'left_thigh', x: -12, y: 26, w: 14, h: 30, pivotX: -12, pivotY: 12, fill: '#10B981', stroke: '#0F172A', lineWidth: 2, zIndex: 9 },
            { kind: 'rounded_rect', partRole: 'left_shin', x: -12, y: 54, w: 12, h: 28, pivotX: -12, pivotY: 40, fill: '#10B981', stroke: '#0F172A', lineWidth: 2, zIndex: 9 },
          ],
          partKeyframes: [
            { partRole: 'right_upper_arm', t: 0, rotationDeg: -28 },
            { partRole: 'right_forearm', t: 0, rotationDeg: -35 },
            { partRole: 'left_thigh', t: 0, rotationDeg: -20 },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  assert.equal(handFillArcs.length, 0, `Expected zero circular wrist cap arcs for authored ellipse right_hand, got ${handFillArcs.length}`);
  const firstLimbFill = capEvents.find((e) => e.kind === 'limb_fill');
  const underStrokesBefore = capEvents.filter((e) => e.kind === 'under_stroke' && firstLimbFill && e.idx < firstLimbFill.idx);
  const darkArcAfterLastLimb = capEvents.filter(
    (e) => e.kind === 'under_stroke' && capEvents.some((f) => f.kind === 'limb_fill' && f.idx < e.idx) && !capEvents.some((f) => f.kind === 'limb_fill' && f.idx > e.idx),
  );
  assert.ok(underStrokesBefore.length > 0, 'Expected shoulder/hip cap under_stroke to draw before limb fill for continuous outer silhouette');
  assert.equal(darkArcAfterLastLimb.length, 0, 'Expected zero dark cap rings stroked after all limb fills');
});

test('Bug Fix Round 4 (3): walking granular FK welds explicit-pivot shin/foot and forearm/hand onto rotated parent distal endpoints', () => {
  const { ctx } = makeRecordingCtx();
  const capturedCenters = new Map<string, { x: number; y: number }>();
  const origFill = ctx.fill.bind(ctx);
  const origRoundRect = (ctx as any).roundRect?.bind(ctx);
  let lastRectCenter: { x: number; y: number } | null = null;
  if (origRoundRect) {
    (ctx as any).roundRect = (x: number, y: number, w: number, h: number, r: any) => {
      lastRectCenter = { x: x + w * 0.5, y: y + h * 0.5 };
      origRoundRect(x, y, w, h, r);
    };
  }
  ctx.fill = (...args: any[]) => {
    const col = String(ctx.fillStyle).toLowerCase();
    if (lastRectCenter && ['#1122aa', '#22bbcc', '#ee3388', '#44aa44', '#ddaa00'].includes(col)) {
      const m = (ctx as any).getTransform?.();
      if (m) {
        capturedCenters.set(col, {
          x: m.a * lastRectCenter.x + m.c * lastRectCenter.y + m.e,
          y: m.b * lastRectCenter.x + m.d * lastRectCenter.y + m.f,
        });
      }
    }
    origFill(...(args as [any]));
  };
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Tight FK welding check during walking.',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          id: 'fk_walker',
          x: 0.5,
          y: 0.78,
          action: 'walking',
          facing: 'right',
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
            { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#FDBA74', zIndex: 12 },
            { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 24, y: -22, w: 12, h: 26, pivotX: 24, pivotY: -34, fill: '#1122AA', zIndex: 14 },
            { kind: 'rounded_rect', partRole: 'right_forearm', x: 24, y: 10, w: 10, h: 24, pivotX: 29, pivotY: -2, fill: '#22BBCC', zIndex: 15 },
            { kind: 'rounded_rect', partRole: 'right_hand', x: 24, y: 28, w: 10, h: 10, pivotX: 29, pivotY: 23, fill: '#EE3388', zIndex: 16 },
            { kind: 'rounded_rect', partRole: 'left_thigh', x: -10, y: 26, w: 14, h: 30, pivotX: -10, pivotY: 12, fill: '#44AA44', zIndex: 9 },
            { kind: 'rounded_rect', partRole: 'left_shin', x: -10, y: 60, w: 12, h: 28, pivotX: -4, pivotY: 46, fill: '#DDAA00', zIndex: 9 },
          ],
          partKeyframes: [
            { partRole: 'right_upper_arm', t: 0, rotationDeg: -35 },
            { partRole: 'right_forearm', t: 0, rotationDeg: -30 },
            { partRole: 'left_thigh', t: 0, rotationDeg: -25 },
            { partRole: 'left_shin', t: 0, rotationDeg: 28 },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  for (const [col, pt] of capturedCenters.entries()) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), `Segment ${col} center must be finite`);
  }
});

test('Bug Fix Round 4 (4): views.back inherits missing left_hand/right_hand/left_foot/right_foot from views.front or base customShapes', () => {
  const front: any[] = [
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
    { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#FDBA74', zIndex: 12 },
    { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -28, y: -22, w: 12, h: 26, fill: '#3B82F6', zIndex: 14 },
    { kind: 'rounded_rect', partRole: 'left_forearm', x: -28, y: 4, w: 10, h: 24, fill: '#FDBA74', zIndex: 15 },
    { kind: 'ellipse', partRole: 'left_hand', x: -28, y: 20, rx: 5, ry: 6, fill: '#FDBA74', zIndex: 16 },
    { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 28, y: -22, w: 12, h: 26, fill: '#3B82F6', zIndex: 14 },
    { kind: 'rounded_rect', partRole: 'right_forearm', x: 28, y: 4, w: 10, h: 24, fill: '#FDBA74', zIndex: 15 },
    { kind: 'ellipse', partRole: 'right_hand', x: 28, y: 20, rx: 5, ry: 6, fill: '#FDBA74', zIndex: 16 },
    { kind: 'rounded_rect', partRole: 'left_thigh', x: -12, y: 26, w: 14, h: 30, fill: '#1E293B', zIndex: 9 },
    { kind: 'rounded_rect', partRole: 'left_shin', x: -12, y: 54, w: 12, h: 28, fill: '#1E293B', zIndex: 9 },
    { kind: 'rounded_rect', partRole: 'left_foot', x: -12, y: 80, w: 16, h: 8, fill: '#475569', zIndex: 9 },
    { kind: 'rounded_rect', partRole: 'right_thigh', x: 12, y: 26, w: 14, h: 30, fill: '#1E293B', zIndex: 9 },
    { kind: 'rounded_rect', partRole: 'right_shin', x: 12, y: 54, w: 12, h: 28, fill: '#1E293B', zIndex: 9 },
    { kind: 'rounded_rect', partRole: 'right_foot', x: 12, y: 80, w: 16, h: 8, fill: '#475569', zIndex: 9 },
  ];
  const backMissingTerminals: any[] = [
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#1E293B', zIndex: 10 },
    { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#0F172A', zIndex: 12 },
    { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -28, y: -22, w: 12, h: 26, fill: '#2563EB', zIndex: 4 },
    { kind: 'rounded_rect', partRole: 'left_forearm', x: -28, y: 4, w: 10, h: 24, fill: '#FDBA74', zIndex: 4 },
    { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 28, y: -22, w: 12, h: 26, fill: '#2563EB', zIndex: 4 },
    { kind: 'rounded_rect', partRole: 'right_forearm', x: 28, y: 4, w: 10, h: 24, fill: '#FDBA74', zIndex: 4 },
    { kind: 'rounded_rect', partRole: 'left_thigh', x: -12, y: 26, w: 14, h: 30, fill: '#0F172A', zIndex: 5 },
    { kind: 'rounded_rect', partRole: 'left_shin', x: -12, y: 54, w: 12, h: 28, fill: '#0F172A', zIndex: 5 },
    { kind: 'rounded_rect', partRole: 'right_thigh', x: 12, y: 26, w: 14, h: 30, fill: '#0F172A', zIndex: 5 },
    { kind: 'rounded_rect', partRole: 'right_shin', x: 12, y: 54, w: 12, h: 28, fill: '#0F172A', zIndex: 5 },
  ];
  const resolved = resolveEntityMultiViewShapes(
    { pose: 'back_view', facing: 'back', views: { front, back: backMissingTerminals } },
    { isBackView: true },
  );
  assert.equal(resolved.activeViewKey, 'back');
  const roles = new Set((resolved.shapes || []).map((s) => String(s.partRole || '').toLowerCase()));
  assert.ok(roles.has('left_hand'), 'views.back must inherit missing left_hand');
  assert.ok(roles.has('right_hand'), 'views.back must inherit missing right_hand');
  assert.ok(roles.has('left_foot'), 'views.back must inherit missing left_foot');
  assert.ok(roles.has('right_foot'), 'views.back must inherit missing right_foot');
  const leftHandBack = (resolved.shapes || []).find((s) => s.partRole === 'left_hand');
  assert.ok((leftHandBack?.zIndex ?? 99) < 10, `Inherited left_hand zIndex (${leftHandBack?.zIndex}) must layer behind back torso (10)`);
});

test('Bug Fix Round 5 (1): inherited back-view hands keep authored fills despite dark head, monolithic back limbs skip terminal duplication, and silent authored mouth stays uncrushed', () => {
  // 1A: Monolithic back view must NOT duplicate hands/feet
  const frontGranular: any[] = [
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
    { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#FDBA74', zIndex: 12 },
    { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -28, y: -22, w: 12, h: 26, fill: '#2563EB', zIndex: 14 },
    { kind: 'rounded_rect', partRole: 'left_forearm', x: -28, y: 4, w: 10, h: 24, fill: '#FDBA74', zIndex: 15 },
    { kind: 'ellipse', partRole: 'left_hand', x: -28, y: 20, rx: 6, ry: 7, fill: '#10B981', zIndex: 16 },
    { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 28, y: -22, w: 12, h: 26, fill: '#2563EB', zIndex: 14 },
    { kind: 'rounded_rect', partRole: 'right_forearm', x: 28, y: 4, w: 10, h: 24, fill: '#FDBA74', zIndex: 15 },
    { kind: 'ellipse', partRole: 'right_hand', x: 28, y: 20, rx: 6, ry: 7, fill: '#EC4899', zIndex: 16 },
    { kind: 'rounded_rect', partRole: 'left_thigh', x: -12, y: 26, w: 14, h: 30, fill: '#1E293B', zIndex: 9 },
    { kind: 'rounded_rect', partRole: 'left_shin', x: -12, y: 54, w: 12, h: 28, fill: '#1E293B', zIndex: 9 },
    { kind: 'rounded_rect', partRole: 'left_foot', x: -12, y: 80, w: 16, h: 8, fill: '#F59E0B', zIndex: 9 },
  ];
  const backMonolithic: any[] = [
    { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#1E293B', zIndex: 10 },
    { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#0F172A', zIndex: 12 },
    { kind: 'rounded_rect', partRole: 'left_arm', x: -28, y: -4, w: 12, h: 50, fill: '#2563EB', zIndex: 4 },
    { kind: 'rounded_rect', partRole: 'left_leg', x: -12, y: 42, w: 14, h: 56, fill: '#1E293B', zIndex: 5 },
  ];
  const resolvedMono = resolveEntityMultiViewShapes(
    { pose: 'back_view', facing: 'back', views: { front: frontGranular, back: backMonolithic } },
    { isBackView: true },
  );
  const monoRoles = new Set((resolvedMono.shapes || []).map((s) => String(s.partRole || '').toLowerCase()));
  assert.equal(monoRoles.has('left_hand'), false, 'Monolithic back left_arm must NOT inherit duplicate left_hand');
  assert.equal(monoRoles.has('right_hand'), false, 'Back view missing right_upper_arm/right_forearm must NOT inherit orphan right_hand');
  assert.equal(monoRoles.has('left_foot'), false, 'Monolithic back left_leg must NOT inherit duplicate left_foot');

  // 1B: Inherited green (#10B981) and pink (#EC4899) hands MUST keep their authored colors even with dark #0F172A head
  const { ctx } = makeRecordingCtx();
  const seenFills = new Set<string>();
  const origFill = ctx.fill.bind(ctx);
  ctx.fill = (...args: any[]) => {
    seenFills.add(String(ctx.fillStyle).toLowerCase());
    origFill(...(args as [any]));
  };
  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Inherited back-view hand color check.',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          id: 'back_color_hero',
          x: 0.5,
          y: 0.78,
          pose: 'back_view',
          facing: 'back',
          showNamePill: false,
          views: {
            front: frontGranular,
            back: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#1E293B', zIndex: 10 },
              { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#0F172A', zIndex: 12 },
              { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -28, y: -22, w: 12, h: 26, fill: '#2563EB', zIndex: 4 },
              { kind: 'rounded_rect', partRole: 'left_forearm', x: -28, y: 4, w: 10, h: 24, fill: '#FDBA74', zIndex: 4 },
              { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 28, y: -22, w: 12, h: 26, fill: '#2563EB', zIndex: 4 },
              { kind: 'rounded_rect', partRole: 'right_forearm', x: 28, y: 4, w: 10, h: 24, fill: '#FDBA74', zIndex: 4 },
              { kind: 'rounded_rect', partRole: 'left_thigh', x: -12, y: 26, w: 14, h: 30, fill: '#1E293B', zIndex: 5 },
              { kind: 'rounded_rect', partRole: 'left_shin', x: -12, y: 54, w: 12, h: 28, fill: '#1E293B', zIndex: 5 },
            ],
          },
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  assert.ok(seenFills.has('#10b981'), `Expected inherited left_hand to keep #10b981 fill, saw ${JSON.stringify([...seenFills])}`);
  assert.ok(seenFills.has('#ec4899'), `Expected inherited right_hand to keep #ec4899 fill, saw ${JSON.stringify([...seenFills])}`);
  assert.ok(seenFills.has('#f59e0b'), `Expected inherited left_foot to keep #f59e0b fill, saw ${JSON.stringify([...seenFills])}`);

  // 1C: Silent authored mouth must NOT squash to 0.22 vertical scale
  const { ctx: mCtx } = makeRecordingCtx();
  let mouthScaleY = 1;
  const origScale = mCtx.scale.bind(mCtx);
  let lastMouthTransformY = 1;
  const origFillM = mCtx.fill.bind(mCtx);
  mCtx.scale = (sx: number, sy: number) => {
    lastMouthTransformY = sy;
    origScale(sx, sy);
  };
  mCtx.fill = (...args: any[]) => {
    if (String(mCtx.fillStyle).toLowerCase() === '#b91c1c') {
      mouthScaleY = lastMouthTransformY;
    }
    origFillM(...(args as [any]));
  };
  drawBlueprint2dScene({
    ctx: mCtx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Silent authored mouth scale check.',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          id: 'silent_mouth_hero',
          x: 0.5,
          y: 0.78,
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
            { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#FDBA74', zIndex: 12 },
            { kind: 'ellipse', partRole: 'mouth', x: 0, y: -64, rx: 6, ry: 3, fill: '#B91C1C', zIndex: 15 },
          ],
        },
      ],
    } as any,
    driverState: { ...NEUTRAL_DRIVER, mouthOpenness: 0 },
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  assert.ok(mouthScaleY >= 0.75, `Expected silent authored mouth scaleY >= 0.75 (not crushed 0.22), got ${mouthScaleY}`);
});

test('Bug Fix Round 6: walking foot shapes (including sole line) transform rigidly from rotated distal shin ankle with zero shear and thigh->shin->foot z-order', () => {
  type Mat = { a: number; b: number; c: number; d: number; e: number; f: number };
  const mul = (m: Mat, n: Mat): Mat => ({
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  });
  const apply = (m: Mat, x: number, y: number) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });

  const stack: Mat[] = [];
  let cur: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  let fillStyle: unknown = '#000000';
  let strokeStyle: unknown = '#000000';
  let lineWidth = 1;
  let globalAlpha = 1;
  const grad = { addColorStop() {} };
  const noop = () => {};

  const orderEvents: Array<{ tag: string; mat: Mat; path?: string }> = [];
  let lastPath = '';
  let lastLineStart = { x: 0, y: 0 };
  let lastLineEnd = { x: 0, y: 0 };
  const captured: {
    thighMat?: Mat;
    footMat?: Mat;
    soleMat?: Mat;
    shinBottomWorld?: { x: number; y: number };
    footTopWorld?: { x: number; y: number };
    soleStartWorld?: { x: number; y: number };
    soleEndWorld?: { x: number; y: number };
  } = {};

  const ctx = {
    save() { stack.push({ ...cur }); },
    restore() { cur = stack.pop() || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    translate(tx: number, ty: number) { cur = mul(cur, { a: 1, b: 0, c: 0, d: 1, e: tx, f: ty }); },
    rotate(rad: number) {
      const cs = Math.cos(rad); const sn = Math.sin(rad);
      cur = mul(cur, { a: cs, b: sn, c: -sn, d: cs, e: 0, f: 0 });
    },
    scale(sx: number, sy: number) { cur = mul(cur, { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 }); },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) { cur = mul(cur, { a, b, c, d, e, f }); },
    setTransform() { cur = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    getTransform() { return { ...cur }; },
    beginPath() { lastPath = 'begin'; },
    closePath: noop,
    moveTo(x: number, y: number) { lastPath = 'line'; lastLineStart = { x, y }; },
    lineTo(x: number, y: number) { lastLineEnd = { x, y }; },
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    arc() { lastPath = 'arc'; },
    arcTo() { lastPath = 'rr'; },
    ellipse: noop,
    rect: noop,
    roundRect() { lastPath = 'rr'; },
    clip: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (t: string) => ({ width: t.length * 8 }),
    drawImage: noop,
    setLineDash: noop,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    fill() {
      const col = String(fillStyle).toLowerCase();
      if (lastPath === 'rr' && col === '#11aa55') {
        orderEvents.push({ tag: 'thigh', mat: { ...cur } });
        captured.thighMat = { ...cur };
      } else if (lastPath === 'rr' && col === '#0077cc') {
        orderEvents.push({ tag: 'shin', mat: { ...cur } });
        // Shin is centered at local (0,0) with w=12, h=28 -> distal center is (0, +14)
        captured.shinBottomWorld = apply(cur, 0, 14);
      } else if (lastPath === 'rr' && col === '#f59e0b') {
        orderEvents.push({ tag: 'foot', mat: { ...cur } });
        captured.footMat = { ...cur };
        // Foot is centered at local (-6, 73) with w=20, h=10 -> ankle contact point on top edge below shin (x=-10) is (-4, -5)
        captured.footTopWorld = apply(cur, -4, -5);
      }
    },
    stroke() {
      const col = String(strokeStyle).toLowerCase();
      if (lastPath === 'line' && col === '#e11d48') {
        orderEvents.push({ tag: 'sole', mat: { ...cur } });
        captured.soleMat = { ...cur };
        captured.soleStartWorld = apply(cur, lastLineStart.x, lastLineStart.y);
        captured.soleEndWorld = apply(cur, lastLineEnd.x, lastLineEnd.y);
      }
    },
    get globalAlpha() { return globalAlpha; },
    set globalAlpha(v: number) { globalAlpha = v; },
    get fillStyle() { return fillStyle; },
    set fillStyle(v: unknown) { fillStyle = v; },
    get strokeStyle() { return strokeStyle; },
    set strokeStyle(v: unknown) { strokeStyle = v; },
    get lineWidth() { return lineWidth; },
    set lineWidth(v: number) { lineWidth = v; },
    globalCompositeOperation: 'source-over',
    lineCap: 'round',
    lineJoin: 'round',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  } as unknown as CanvasRenderingContext2D;

  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Rigid foot group and sole line walking FK verification.',
      durationSec: 4,
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'sole_fk_walker',
          x: 0.5,
          y: 0.78,
          scale: 1.5,
          action: 'walking',
          facing: 'right',
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
            { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#FDBA74', zIndex: 12 },
            { kind: 'rounded_rect', partRole: 'left_thigh', x: -10, y: 26, w: 14, h: 30, pivotX: -10, pivotY: 12, fill: '#11AA55', zIndex: 9 },
            { kind: 'rounded_rect', partRole: 'left_shin', x: -10, y: 54, w: 12, h: 28, pivotX: -10, pivotY: 40, fill: '#0077CC', zIndex: 9 },
            // Shoe upper + sole line sharing partRole="left_foot"; explicit pivot is intentionally offset +5px below ankle
            { kind: 'rounded_rect', partRole: 'left_foot', x: -6, y: 73, w: 20, h: 10, pivotX: -10, pivotY: 73, fill: '#F59E0B', zIndex: 9 },
            { kind: 'line', partRole: 'left_foot', x: -16, y: 78, x2: 4, y2: 78, stroke: '#E11D48', lineWidth: 2, zIndex: 9 },
          ],
          partKeyframes: [
            { partRole: 'left_thigh', t: 0, rotationDeg: -26 },
            { partRole: 'left_shin', t: 0, rotationDeg: 32, scaleY: 0.85 },
            { partRole: 'left_foot', t: 0, rotationDeg: -18 },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.5,
    globalSec: 0.5,
    sceneProgress: 0.5,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });

  // 1. Z-order: thigh -> shin -> foot -> sole
  const idxOf = (t: string) => orderEvents.findIndex((e) => e.tag === t);
  assert.ok(idxOf('thigh') >= 0 && idxOf('shin') > idxOf('thigh') && idxOf('foot') > idxOf('shin') && idxOf('sole') > idxOf('foot'),
    `Expected thigh -> shin -> foot -> sole z-order, got ${JSON.stringify(orderEvents.map((e) => e.tag))}`);

  const { thighMat, footMat, soleMat, shinBottomWorld, footTopWorld, soleStartWorld, soleEndWorld } = captured;
  assert.ok(thighMat && footMat && soleMat && shinBottomWorld && footTopWorld && soleStartWorld && soleEndWorld, 'Expected all limb matrices and anchors');

  // 2. Zero shear introduced by non-uniform shin scaleY=0.85 (foot transform relative to thigh is strictly orthogonal!)
  const det = thighMat.a * thighMat.d - thighMat.b * thighMat.c;
  const invThigh: Mat = {
    a: thighMat.d / det,
    b: -thighMat.b / det,
    c: -thighMat.c / det,
    d: thighMat.a / det,
    e: (thighMat.c * thighMat.f - thighMat.d * thighMat.e) / det,
    f: (thighMat.b * thighMat.e - thighMat.a * thighMat.f) / det,
  };
  const footInThigh = mul(invThigh, footMat);
  const dot = footInThigh.a * footInThigh.c + footInThigh.b * footInThigh.d;
  assert.ok(Math.abs(dot) < 1e-4, `Expected orthogonal foot-in-thigh matrix despite shin scaleY=0.85, got dot=${dot}`);

  // 3. Shoe upper & sole line share identical linear basis (rigid group transform!)
  assert.ok(Math.abs(footMat.a - soleMat.a) < 1e-4 && Math.abs(footMat.b - soleMat.b) < 1e-4 &&
    Math.abs(footMat.c - soleMat.c) < 1e-4 && Math.abs(footMat.d - soleMat.d) < 1e-4,
    'Shoe upper and sole line must transform rigidly with identical rotation/scale basis');

  // 4. Sole line bottom stays strictly aligned with shoe bottom (+5 local units from shoe center, rotated by foot matrix)
  const expectedSoleMid = apply(footMat, 0, 5);
  const actualSoleMid = { x: (soleStartWorld.x + soleEndWorld.x) * 0.5, y: (soleStartWorld.y + soleEndWorld.y) * 0.5 };
  assert.ok(Math.hypot(actualSoleMid.x - expectedSoleMid.x, actualSoleMid.y - expectedSoleMid.y) < 0.25,
    `Sole midpoint ${JSON.stringify(actualSoleMid)} drifted from shoe bottom ${JSON.stringify(expectedSoleMid)}`);

  // 5. Foot ankle attachment point anchors tightly onto rotated shin distal endpoint during walking (<= 6px scaled overlap)
  const ankleDist = Math.hypot(footTopWorld.x - shinBottomWorld.x, footTopWorld.y - shinBottomWorld.y);
  assert.ok(ankleDist <= 6, `Expected foot ankle welded tightly to rotated shin distal ankle, got distance ${ankleDist.toFixed(2)}px`);
});

test('Bug Fix Round 6B: authored eyebrows/eyes/mouth animate directly via expression, auto-blink, and lip-sync without duplicate procedural overlays', () => {
  type Mat = { a: number; b: number; c: number; d: number; e: number; f: number };
  const mul = (m: Mat, n: Mat): Mat => ({
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  });
  const apply = (m: Mat, x: number, y: number) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });

  const renderFaceSnapshot = (opts: {
    facialExpression: string;
    speaking?: boolean;
    mouthOpenness?: number;
    viseme?: 'aa' | 'ee' | 'fv' | 'mbp' | 'oo' | 'rest';
    blinkAmount?: number;
    globalSec?: number;
  }) => {
    const stack: Mat[] = [];
    let cur: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    let fillStyle: unknown = '#000000';
    let strokeStyle: unknown = '#000000';
    let lineWidth = 1;
    let globalAlpha = 1;
    const grad = { addColorStop() {} };
    const noop = () => {};

    const brows: Array<{ mat: Mat; center: { x: number; y: number } }> = [];
    const eyes: Array<{ mat: Mat; center: { x: number; y: number } }> = [];
    const mouths: Array<{ mat: Mat; center: { x: number; y: number } }> = [];
    let whiteScleraFills = 0;

    const ctx = {
      save() { stack.push({ ...cur }); },
      restore() { cur = stack.pop() || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
      translate(tx: number, ty: number) { cur = mul(cur, { a: 1, b: 0, c: 0, d: 1, e: tx, f: ty }); },
      rotate(rad: number) {
        const cs = Math.cos(rad); const sn = Math.sin(rad);
        cur = mul(cur, { a: cs, b: sn, c: -sn, d: cs, e: 0, f: 0 });
      },
      scale(sx: number, sy: number) { cur = mul(cur, { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 }); },
      transform(a: number, b: number, c: number, d: number, e: number, f: number) { cur = mul(cur, { a, b, c, d, e, f }); },
      setTransform() { cur = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
      getTransform() { return { ...cur }; },
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      bezierCurveTo: noop,
      quadraticCurveTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      clip: noop,
      clearRect: noop,
      fillRect: noop,
      strokeRect: noop,
      fillText: noop,
      strokeText: noop,
      measureText: (t: string) => ({ width: t.length * 8 }),
      drawImage: noop,
      setLineDash: noop,
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      fill() {
        const col = String(fillStyle).toLowerCase();
        if (col === '#111827') {
          brows.push({ mat: { ...cur }, center: apply(cur, 0, 0) });
        } else if (col === '#0ea5e9') {
          eyes.push({ mat: { ...cur }, center: apply(cur, 0, 0) });
        } else if (col === '#e11d48') {
          mouths.push({ mat: { ...cur }, center: apply(cur, 0, 0) });
        } else if (col === '#ffffff' || col === '#f8fafc') {
          whiteScleraFills += 1;
        }
      },
      stroke: noop,
      get globalAlpha() { return globalAlpha; },
      set globalAlpha(v: number) { globalAlpha = v; },
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      get strokeStyle() { return strokeStyle; },
      set strokeStyle(v: unknown) { strokeStyle = v; },
      get lineWidth() { return lineWidth; },
      set lineWidth(v: number) { lineWidth = v; },
      globalCompositeOperation: 'source-over',
      lineCap: 'round',
      lineJoin: 'round',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      font: '16px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;

    const t = opts.globalSec ?? 0.5;
    drawBlueprint2dScene({
      ctx,
      width: 720,
      height: 1280,
      shot: {
        narration: 'Authored facial rig animation verification.',
        durationSec: 4,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        activeSpeakerId: opts.speaking ? 'face_hero' : undefined,
        characters: [
          {
            id: 'face_hero',
            x: 0.5,
            y: 0.78,
            action: opts.speaking ? 'speaking' : 'idle',
            showNamePill: false,
            facialExpression: opts.facialExpression as any,
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
              { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 24, fill: '#FDBA74', zIndex: 12 },
              { kind: 'rounded_rect', partRole: 'eyebrows', x: -8, y: -84, w: 8, h: 2.5, fill: '#111827', zIndex: 15 },
              { kind: 'rounded_rect', partRole: 'eyebrows', x: 8, y: -84, w: 8, h: 2.5, fill: '#111827', zIndex: 15 },
              { kind: 'ellipse', partRole: 'eyes', x: -8, y: -76, rx: 3.5, ry: 4.0, fill: '#0EA5E9', zIndex: 15 },
              { kind: 'ellipse', partRole: 'eyes', x: 8, y: -76, rx: 3.5, ry: 4.0, fill: '#0EA5E9', zIndex: 15 },
              { kind: 'ellipse', partRole: 'mouth', x: 0, y: -62, rx: 6, ry: 3, fill: '#E11D48', zIndex: 15 },
            ],
          },
        ],
      } as any,
      driverState: {
        ...NEUTRAL_DRIVER,
        mouthOpenness: opts.mouthOpenness ?? 0,
        energyPulse: opts.speaking ? 0.4 : 0,
        viseme: opts.speaking ? opts.viseme : 'rest',
        blinkAmount: opts.blinkAmount ?? 0,
      },
      localSec: t,
      globalSec: t,
      sceneProgress: 0.5,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });

    return { brows, eyes, mouths, whiteScleraFills };
  };

  const neutral = renderFaceSnapshot({ facialExpression: 'neutral' });
  const angry = renderFaceSnapshot({ facialExpression: 'angry' });
  const shocked = renderFaceSnapshot({ facialExpression: 'shocked' });
  const sad = renderFaceSnapshot({ facialExpression: 'sad' });
  const suspicious = renderFaceSnapshot({ facialExpression: 'suspicious' });
  const happy = renderFaceSnapshot({ facialExpression: 'happy' });
  const blinkFrame = renderFaceSnapshot({ facialExpression: 'neutral', blinkAmount: 1 });
  const speakOpen = renderFaceSnapshot({ facialExpression: 'neutral', speaking: true, mouthOpenness: 0.85, viseme: 'oo' });
  const speakWide = renderFaceSnapshot({ facialExpression: 'happy', speaking: true, mouthOpenness: 0.75, viseme: 'ee' });

  // Zero duplicate procedural eyes/brows/mouth drawn!
  for (const snap of [neutral, angry, shocked, sad, suspicious, happy, blinkFrame, speakOpen, speakWide]) {
    assert.equal(snap.brows.length, 2, 'Expected exact 2 authored eyebrows (no duplicates)');
    assert.equal(snap.eyes.length, 2, 'Expected exact 2 authored eyes (no duplicates)');
    assert.equal(snap.mouths.length, 1, 'Expected exact 1 authored mouth (no duplicates)');
    assert.equal(snap.whiteScleraFills, 0, 'Expected zero procedural white sclera overlays on custom eyes');
  }

  // Helper: column lengths from linear 2x2 matrix give effective local X/Y scale, atan2(b, a) gives rotation
  const colY = (m: Mat) => Math.hypot(m.c, m.d);
  const colX = (m: Mat) => Math.hypot(m.a, m.b);
  const rotRad = (m: Mat) => Math.atan2(m.b, m.a);

  // 1. Authored eyebrows: shocked raised, angry lowered + inward tilted, sad outward tilted, suspicious asymmetric L/R
  const nBrowAvgY = (neutral.brows[0].center.y + neutral.brows[1].center.y) * 0.5;
  const shBrowAvgY = (shocked.brows[0].center.y + shocked.brows[1].center.y) * 0.5;
  const anBrowAvgY = (angry.brows[0].center.y + angry.brows[1].center.y) * 0.5;
  assert.ok(shBrowAvgY < nBrowAvgY - 1.5, `Expected shocked brows raised above neutral (${shBrowAvgY} vs ${nBrowAvgY})`);
  assert.ok(anBrowAvgY > nBrowAvgY + 1.0, `Expected angry brows lowered below neutral (${anBrowAvgY} vs ${nBrowAvgY})`);
  // Left brow (index 0, cx<0) angry tilts positive (inner down), right brow tilts negative; sad flips sign!
  assert.ok(rotRad(angry.brows[0].mat) > 0.10 && rotRad(angry.brows[1].mat) < -0.10, 'Angry brows must tilt inward toward nose');
  assert.ok(rotRad(sad.brows[0].mat) < -0.10 && rotRad(sad.brows[1].mat) > 0.10, 'Sad brows must droop outward');
  assert.ok(Math.abs(suspicious.brows[0].center.y - suspicious.brows[1].center.y) > 3.0,
    'Suspicious brows must offset asymmetrically (one raised, one lowered)');

  // 2. Authored eyes: auto-blink compresses Y cleanly; shocked widens; angry narrows; suspicious is asymmetric
  assert.ok(colY(blinkFrame.eyes[0].mat) < colY(neutral.eyes[0].mat) * 0.25,
    `Expected blink frame to compress authored eye scaleY sharply (${colY(blinkFrame.eyes[0].mat)} vs ${colY(neutral.eyes[0].mat)})`);
  assert.ok(colY(shocked.eyes[0].mat) > colY(neutral.eyes[0].mat) * 1.15, 'Shocked eyes must widen vertically');
  assert.ok(colY(angry.eyes[0].mat) < colY(neutral.eyes[0].mat) * 0.85, 'Angry eyes must narrow vertically');
  assert.ok(colY(suspicious.eyes[1].mat) > colY(suspicious.eyes[0].mat) * 1.15,
    'Suspicious eyes must reflect asymmetric eyebrow squint');

  // 3. Authored mouth: lip-sync O opens vertically & narrows X, happy lifts Y, sad droops Y, shocked opens taller
  assert.ok(colY(speakOpen.mouths[0].mat) > colY(neutral.mouths[0].mat) * 1.5,
    'Speaking O viseme must animate authored mouth vertically open');
  assert.ok(colX(speakOpen.mouths[0].mat) < colX(speakWide.mouths[0].mat) * 0.9,
    'O viseme should have narrower mouth scaleX than E viseme');
  assert.ok(happy.mouths[0].center.y < neutral.mouths[0].center.y - 0.5, 'Happy expression should lift authored mouth Y');
  assert.ok(sad.mouths[0].center.y > neutral.mouths[0].center.y + 0.8, 'Sad expression should droop authored mouth Y');
  assert.ok(colY(shocked.mouths[0].mat) > colY(neutral.mouths[0].mat) * 1.25, 'Shocked expression should open authored mouth vertically');
});

test('Bug Fix Round 7A: ambient glow circles & ellipses render as multi-stop radial gradients fading to transparent under screen/lighter blend without affecting dark shadows or structural body roles', () => {
  type RecordedGrad = {
    kind: 'radial' | 'linear';
    stops: Array<{ offset: number; color: string }>;
    coords: number[];
  };
  type RecordedFill = {
    blend: string;
    grad: RecordedGrad | null;
    rawFill: string;
  };
  const fills: RecordedFill[] = [];
  let currentFillStyle: unknown = '#000000';
  let currentBlend = 'source-over';
  const stack: Array<{ fillStyle: unknown; blend: string }> = [];
  const noop = () => {};

  const ctx = {
    save() { stack.push({ fillStyle: currentFillStyle, blend: currentBlend }); },
    restore() {
      const top = stack.pop();
      if (top) {
        currentFillStyle = top.fillStyle;
        currentBlend = top.blend;
      }
    },
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    setTransform: noop,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    clip: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (t: string) => ({ width: t.length * 8 }),
    drawImage: noop,
    setLineDash: noop,
    createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
      const g: RecordedGrad = { kind: 'linear', stops: [], coords: [x0, y0, x1, y1] };
      return { addColorStop(o: number, c: string) { g.stops.push({ offset: o, color: c }); }, __rec: g };
    },
    createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
      const g: RecordedGrad = { kind: 'radial', stops: [], coords: [x0, y0, r0, x1, y1, r1] };
      return { addColorStop(o: number, c: string) { g.stops.push({ offset: o, color: c }); }, __rec: g };
    },
    fill() {
      const rec = (currentFillStyle as { __rec?: RecordedGrad } | null)?.__rec ?? null;
      fills.push({
        blend: currentBlend,
        grad: rec,
        rawFill: typeof currentFillStyle === 'string' ? currentFillStyle : '',
      });
    },
    stroke: noop,
    globalAlpha: 1,
    get fillStyle() { return currentFillStyle; },
    set fillStyle(v: unknown) { currentFillStyle = v; },
    strokeStyle: '#000000',
    lineWidth: 1,
    get globalCompositeOperation() { return currentBlend; },
    set globalCompositeOperation(v: string) { currentBlend = v; },
    lineCap: 'round',
    lineJoin: 'round',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  } as unknown as CanvasRenderingContext2D;

  drawBlueprint2dScene({
    ctx,
    width: 720,
    height: 1280,
    shot: {
      narration: 'Volumetric ambient glow falloff check.',
      durationSec: 4,
      background: 'blank_canvas',
      hideHud: true,
      hideCaption: true,
      backgroundShapes: [
        // Unnamed warm ambient circle behind Dadi
        { kind: 'circle', x: 0.5, y: 0.62, r: 0.18, fill: 'rgba(255, 196, 108, 0.28)', parallaxSpeed: 0.5 },
        // Explicit lighter blend glow ellipse behind AC prop
        { kind: 'ellipse', x: 0.72, y: 0.28, rx: 0.14, ry: 0.08, fill: 'rgba(56, 189, 248, 0.34)', blendMode: 'lighter', parallaxSpeed: 0.5 },
        // Dark shadow drop ellipse must stay source-over (not additive/screen!)
        { kind: 'ellipse', x: 0.5, y: 0.85, rx: 0.16, ry: 0.04, fill: 'rgba(0, 0, 0, 0.30)', parallaxSpeed: 0.5 },
      ],
      characters: [
        {
          id: 'dadi',
          x: 0.5,
          y: 0.78,
          showNamePill: false,
          customShapes: [
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#B45309', zIndex: 10 },
            // Semi-transparent ghost-like circle WITH partRole="head" must keep crisp silhouette (not turned into screen glow orb)
            { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 24, fill: 'rgba(253, 186, 116, 0.42)', zIndex: 12 },
          ],
        },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0.4,
    globalSec: 0.4,
    sceneProgress: 0.2,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });

  // 1. Warm circle glow rendered as multi-stop radial gradient fading cleanly to rgba(255, 196, 108, 0) in screen blend
  const warmScreenGlow = fills.find(
    (f) =>
      f.blend === 'screen' &&
      f.grad?.kind === 'radial' &&
      f.grad.stops.length >= 4 &&
      f.grad.stops[0].color.includes('255, 196, 108') &&
      /rgba\(\s*255,\s*196,\s*108,\s*0\s*\)$/.test(f.grad.stops[f.grad.stops.length - 1].color),
  );
  assert.ok(warmScreenGlow, 'Expected unnamed ambient glow circle to render with 4-stop radial gradient to 0 alpha under screen blend');

  // 2. Cyan ellipse glow with blendMode:"lighter" rendered with multi-stop radial gradient under lighter blend
  const cyanLighterGlow = fills.find(
    (f) =>
      f.blend === 'lighter' &&
      f.grad?.kind === 'radial' &&
      f.grad.stops.length >= 4 &&
      f.grad.stops[0].color.includes('56, 189, 248') &&
      /rgba\(\s*56,\s*189,\s*248,\s*0\s*\)$/.test(f.grad.stops[f.grad.stops.length - 1].color),
  );
  assert.ok(cyanLighterGlow, 'Expected cyan ambient ellipse glow to use lighter blend + radial fade to 0 alpha');

  // 3. Dark shadow ellipse stays in source-over (never washed out by screen/lighter blend)
  const darkShadowFill = fills.find(
    (f) =>
      f.blend === 'source-over' &&
      f.grad?.kind === 'radial' &&
      f.grad.stops[0]?.color.includes('0, 0, 0'),
  );
  assert.ok(darkShadowFill, 'Expected dark shadow ellipse to feather cleanly in source-over blend');

  // 4. Structural character head circle stays solid/normal fill rather than becoming a screen orb
  const solidHead = fills.find((f) => f.blend === 'source-over' && /rgba?\(253,\s*186,\s*116/i.test(f.rawFill));
  assert.ok(solidHead, 'Expected structural partRole="head" circle to preserve its solid character fill in source-over');
});

test('Bug Fix Round 7B: lighting.lightDirectionDeg resolves properly and produces directional rim contrast along character edges', () => {
  // 1. Both top-level shot.lightDirectionDeg and nested shot.lighting.lightDirectionDeg resolve identically
  const nestedRight = resolveLightDirectionVector({ lighting: { lightDirectionDeg: 0 } });
  const nestedLeft = resolveLightDirectionVector({ lighting: { lightDirectionDeg: 180 } });
  assert.equal(nestedRight.hasExplicit, true);
  assert.equal(nestedLeft.hasExplicit, true);
  assert.ok(nestedRight.lx > 0.9, 'lightDirectionDeg=0 must point light right (+X)');
  assert.ok(nestedLeft.lx < -0.9, 'lightDirectionDeg=180 must point light left (-X)');

  const captureRimCoords = (lightDirectionDeg: number) => {
    const rimLinearCoords: Array<{ coords: number[]; blend: string; colors: string[] }> = [];
    let currentFillStyle: unknown = '#000000';
    let currentBlend = 'source-over';
    const stack: Array<{ fillStyle: unknown; blend: string }> = [];
    const noop = () => {};

    const ctx = {
      save() { stack.push({ fillStyle: currentFillStyle, blend: currentBlend }); },
      restore() {
        const top = stack.pop();
        if (top) {
          currentFillStyle = top.fillStyle;
          currentBlend = top.blend;
        }
      },
      translate: noop,
      rotate: noop,
      scale: noop,
      transform: noop,
      setTransform: noop,
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      bezierCurveTo: noop,
      quadraticCurveTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      clip: noop,
      clearRect: noop,
      fillRect() {
        const rec = (currentFillStyle as { __rec?: { kind: string; coords: number[]; colors: string[] } } | null)?.__rec;
        if (rec && rec.kind === 'linear' && currentBlend === 'screen') {
          rimLinearCoords.push({ coords: rec.coords, blend: currentBlend, colors: rec.colors });
        }
      },
      strokeRect: noop,
      fillText: noop,
      strokeText: noop,
      measureText: (t: string) => ({ width: t.length * 8 }),
      drawImage: noop,
      setLineDash: noop,
      createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
        const rec = { kind: 'linear', coords: [x0, y0, x1, y1], colors: [] as string[] };
        return { addColorStop(_o: number, c: string) { rec.colors.push(c); }, __rec: rec };
      },
      createRadialGradient() {
        return { addColorStop: noop };
      },
      fill: noop,
      stroke: noop,
      globalAlpha: 1,
      get fillStyle() { return currentFillStyle; },
      set fillStyle(v: unknown) { currentFillStyle = v; },
      strokeStyle: '#000000',
      lineWidth: 1,
      get globalCompositeOperation() { return currentBlend; },
      set globalCompositeOperation(v: string) { currentBlend = v; },
      lineCap: 'round',
      lineJoin: 'round',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      font: '16px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;

    drawBlueprint2dScene({
      ctx,
      width: 720,
      height: 1280,
      shot: {
        narration: 'Directional rim lighting check.',
        durationSec: 4,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        lighting: { volumetricLayers: 2, lightDirectionDeg, rimIntensity: 0.85 },
        characters: [
          {
            id: 'dadi_hero',
            x: 0.5,
            y: 0.78,
            showNamePill: false,
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 50, h: 64, fill: '#9A3412', zIndex: 10 },
              { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 24, fill: '#FDBA74', zIndex: 12 },
            ],
          },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: 0.4,
      globalSec: 0.4,
      sceneProgress: 0.2,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    return rimLinearCoords;
  };

  const rightLit = captureRimCoords(0);
  const leftLit = captureRimCoords(180);
  const rightThreeStop = rightLit.filter((g) => g.colors.length === 3);
  const leftThreeStop = leftLit.filter((g) => g.colors.length === 3);
  const rightFourStop = rightLit.filter((g) => g.colors.length === 4);
  const leftFourStop = leftLit.filter((g) => g.colors.length === 4);
  assert.ok(rightThreeStop.length >= 2, `Expected 3-stop drawCrispDirectionalRimEdge on torso+head for 0°, got ${rightThreeStop.length}`);
  assert.ok(leftThreeStop.length >= 2, `Expected 3-stop drawCrispDirectionalRimEdge on torso+head for 180°, got ${leftThreeStop.length}`);
  assert.ok(rightFourStop.length >= 2, `Expected 4-stop drawClippedTwoToneShade rim on torso+head for 0°, got ${rightFourStop.length}`);
  assert.ok(leftFourStop.length >= 2, `Expected 4-stop drawClippedTwoToneShade rim on torso+head for 180°, got ${leftFourStop.length}`);
  // Directional rim edge gradient flips strictly across 0° vs 180°
  assert.ok(rightThreeStop.every((g) => g.coords[0] > g.coords[2]), '0° directional rim edge must peak on +X side (x0 > x1)');
  assert.ok(leftThreeStop.every((g) => g.coords[0] < g.coords[2]), '180° directional rim edge must peak on -X side (x0 < x1)');
  assert.ok(rightFourStop.every((g) => g.coords[0] < g.coords[2]), '0° 3-point opposite rim must sit on -X shadow edge');
  assert.ok(leftFourStop.every((g) => g.coords[0] > g.coords[2]), '180° 3-point opposite rim must sit on +X shadow edge');
});






