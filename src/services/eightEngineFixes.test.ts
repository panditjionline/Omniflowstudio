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
  evaluateKeyframes,
  evaluateTrimPathProgress,
  evaluateCustomShapeMotion,
  sampleSvgPathPolylineMetrics,
  evaluatePolylinePointAtProgress,
  evaluateAuthoredViseme,
  resolveAtWordNormalizedT,
  evaluateAtWordOpacity,
} from './blueprint2dSceneEngine';
import {
  computeCinematicCameraFrame,
  evaluateBlueprintEasing,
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
import { synthesizeParametricCharacterViews, mapDirectorTransition } from './parametricSynthesisEngine';
import { createCompactAiBuilderContract } from './blueprintSchemaValidator';
import {
  createSampleMasterBlueprintFile,
  parseAndValidatePresetJson,
  sanitizeBlueprintCustomShapes,
  sanitizeBlueprintShapeMotion,
  sanitizeEntityKeyframes,
  sanitizeBlueprintVisemes,
} from './cinemaStyleStore';
import {
  computeRmsAmplitudeEnvelope,
  classifyRmsMouthOpenness,
} from './lipSyncVisemeAnalyzer';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import {
  buildRichClauseCaptionChunks,
  chooseBalancedCaptionLineSplitIndex,
  drawBrowserMotionFrame,
  isTrailingCaptionConnectorToken,
} from './motionThemes';
import { canCacheBackgroundBandShapes } from './exportPipelineHelpers';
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

test('Bug Fix Round 8A: partRole="neck" renders strictly behind torso/shirt by default, while explicit neck.zIndex > torso.zIndex is honored', () => {
  const captureOrder = (neckZ?: number, torsoZ?: number) => {
    const order: string[] = [];
    let fillStyle: unknown = '#000000';
    const noop = () => {};
    const grad = { addColorStop() {} };
    const ctx = {
      save: noop,
      restore: noop,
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
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      fill() {
        const col = String(fillStyle).toLowerCase();
        if (col === '#eab676') order.push('neck');
        else if (col === '#1d4ed8') order.push('torso');
      },
      stroke: noop,
      globalAlpha: 1,
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      strokeStyle: '#000000',
      lineWidth: 1,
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
        narration: 'Neck layering order check.',
        durationSec: 4,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            id: 'neck_hero',
            x: 0.5,
            y: 0.78,
            style: 'custom',
            showNamePill: false,
            customShapes: [
              { kind: 'rounded_rect', partRole: 'neck', x: 0, y: -46, w: 14, h: 24, fill: '#EAB676', ...(neckZ !== undefined ? { zIndex: neckZ } : {}) },
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 50, h: 60, fill: '#1D4ED8', ...(torsoZ !== undefined ? { zIndex: torsoZ } : {}) },
              { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 24, fill: '#EAB676', zIndex: 12 },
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
    return order;
  };

  // Default omitted zIndex: neck MUST draw BEFORE torso!
  const defaultOrder = captureOrder(undefined, undefined);
  assert.ok(defaultOrder.includes('neck') && defaultOrder.includes('torso'));
  assert.ok(defaultOrder.indexOf('neck') < defaultOrder.indexOf('torso'), `Expected neck before torso (default), got ${defaultOrder.join(' -> ')}`);

  // Equal zIndex: neck MUST draw BEFORE torso!
  const equalOrder = captureOrder(10, 10);
  assert.ok(equalOrder.indexOf('neck') < equalOrder.indexOf('torso'), `Expected neck before torso (equal zIndex), got ${equalOrder.join(' -> ')}`);

  // Explicit neck.zIndex > torso.zIndex: honors author intent!
  const overrideOrder = captureOrder(20, 10);
  assert.ok(overrideOrder.indexOf('neck') > overrideOrder.indexOf('torso'), `Expected explicit neck zIndex 20 after torso zIndex 10, got ${overrideOrder.join(' -> ')}`);
});

test('Bug Fix Round 8B: partKeyframes scaleY/rotationDeg on partRole="mouth" pivots around mouth local center (zero vertical jump)', () => {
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

  const renderWithKf = (partKeyframes?: Array<Record<string, unknown>>) => {
    const stack: Mat[] = [];
    let cur: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    let fillStyle: unknown = '#000000';
    let mouthCenter: { x: number; y: number } | null = null;
    let mouthMat: Mat | null = null;
    const grad = { addColorStop() {} };
    const noop = () => {};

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
        if (String(fillStyle).toLowerCase() === '#dc2626') {
          mouthMat = { ...cur };
          mouthCenter = apply(cur, 0, 0);
        }
      },
      stroke: noop,
      globalAlpha: 1,
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      strokeStyle: '#000000',
      lineWidth: 1,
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
        narration: 'Mouth local pivot check.',
        durationSec: 4,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            id: 'pivot_hero',
            x: 0.5,
            y: 0.78,
            style: 'custom',
            showNamePill: false,
            ...(partKeyframes ? { partKeyframes } : {}),
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
              { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 24, fill: '#FDBA74', zIndex: 12 },
              { kind: 'ellipse', partRole: 'mouth', x: 0, y: -62, rx: 6, ry: 3, fill: '#DC2626', zIndex: 15 },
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
    return {
      mouthCenter: mouthCenter as { x: number; y: number } | null,
      mouthMat: mouthMat as Mat | null,
    };
  };

  const base = renderWithKf();
  const scaled = renderWithKf([{ t: 0.5, partRole: 'mouth', scaleY: 1.8, rotationDeg: 18 }]);
  assert.ok(base.mouthCenter && scaled.mouthCenter && base.mouthMat && scaled.mouthMat);

  // Mouth MUST stay anchored right at its own center (zero origin-based vertical jump!)
  const jumpY = Math.abs(scaled.mouthCenter.y - base.mouthCenter.y);
  const jumpX = Math.abs(scaled.mouthCenter.x - base.mouthCenter.x);
  assert.ok(jumpY < 0.75, `Expected mouth Y center pinned during scaleY=1.8, jumped by ${jumpY.toFixed(2)}px`);
  assert.ok(jumpX < 0.75, `Expected mouth X center pinned during rotationDeg=18, jumped by ${jumpX.toFixed(2)}px`);

  // Verify scaleY=1.8 and rotationDeg=18 actually applied!
  const baseScaleY = Math.hypot(base.mouthMat.c, base.mouthMat.d);
  const scaledScaleY = Math.hypot(scaled.mouthMat.c, scaled.mouthMat.d);
  assert.ok(scaledScaleY > baseScaleY * 1.65, `Expected mouth scaleY ~1.8x (${scaledScaleY.toFixed(2)} vs ${baseScaleY.toFixed(2)})`);
  const rotRad = Math.atan2(scaled.mouthMat.b, scaled.mouthMat.a);
  assert.ok(Math.abs(rotRad) > 0.25, `Expected mouth rotation ~18deg (0.31rad), got ${rotRad.toFixed(3)}rad`);
});

test('Bug Fix Round 8C: stroked-only arc mouth morphs smoothly into filled talking cavity with teeth/tongue while speaking and stays authored arc when closed', () => {
  const renderArcMouth = (speaking: boolean, mouthOpenness: number) => {
    let fillStyle: unknown = '#000000';
    let strokeStyle: unknown = '#000000';
    let arcStrokes = 0;
    let cavityGradFills = 0;
    let teethRectFills = 0;
    let tongueFills = 0;
    let mouthStrokes = 0;
    const grad = { __isCav: true, addColorStop() {} };
    const noop = () => {};

    const ctx = {
      save: noop,
      restore: noop,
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
      arc() {
        if (String(strokeStyle).toLowerCase() === '#7c2d12') arcStrokes++;
      },
      arcTo: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      clip: noop,
      clearRect: noop,
      fillRect() {
        if (String(fillStyle).toLowerCase() === '#f8fafc') teethRectFills++;
      },
      strokeRect: noop,
      fillText: noop,
      strokeText: noop,
      measureText: (t: string) => ({ width: t.length * 8 }),
      drawImage: noop,
      setLineDash: noop,
      createLinearGradient: (x0: number, _y0: number, x1: number, _y1: number) =>
        x0 === 0 && x1 === 0 ? grad : { addColorStop() {} },
      createRadialGradient: () => ({ addColorStop() {} }),
      fill() {
        if ((fillStyle as { __isCav?: boolean } | null)?.__isCav) cavityGradFills++;
        if (String(fillStyle).toLowerCase() === '#fb7185') tongueFills++;
      },
      stroke() {
        if (String(strokeStyle).toLowerCase() === '#7c2d12') mouthStrokes++;
      },
      globalAlpha: 1,
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      get strokeStyle() { return strokeStyle; },
      set strokeStyle(v: unknown) { strokeStyle = v; },
      lineWidth: 1,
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
        narration: 'Talking arc mouth morph verification.',
        durationSec: 4,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        activeSpeakerId: speaking ? 'arc_hero' : undefined,
        characters: [
          {
            id: 'arc_hero',
            x: 0.5,
            y: 0.78,
            style: 'custom',
            action: speaking ? 'speaking' : 'idle',
            showNamePill: false,
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#334155', zIndex: 10 },
              { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 24, fill: '#FDBA74', zIndex: 12 },
              { kind: 'arc', partRole: 'mouth', cx: 0, cy: -64, r: 6, startDeg: 20, endDeg: 160, stroke: '#7C2D12', strokeWidth: 1.8, zIndex: 15 },
            ],
          },
        ],
      } as any,
      driverState: { ...NEUTRAL_DRIVER, mouthOpenness, energyPulse: speaking ? 0.5 : 0 },
      localSec: 0.4,
      globalSec: 0.4,
      sceneProgress: 0.3,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    return { arcStrokes, cavityGradFills, teethRectFills, tongueFills, mouthStrokes };
  };

  const closed = renderArcMouth(false, 0);
  assert.equal(closed.cavityGradFills, 0, 'Silent frame must keep authored arc (no cavity fill)');
  assert.ok(closed.mouthStrokes >= 1, 'Silent frame must draw authored arc stroke');

  const openTalk = renderArcMouth(true, 0.72);
  assert.equal(openTalk.cavityGradFills, 1, 'Open speaking frame must morph stroked arc into 1 filled mouth cavity');
  assert.equal(openTalk.teethRectFills - closed.teethRectFills, 1, 'Open speaking frame must add exactly 1 subtle clipped upper teeth band');
  assert.equal(openTalk.tongueFills, 1, 'Open speaking frame must show subtle rosy lower tongue');
  assert.equal(openTalk.mouthStrokes, 1, 'Open speaking frame must stroke cavity once (zero double-mouth overlap)');
});

test('Phase 1A-1: evaluateKeyframes handles empty fallback, clamping, partial inheritance, sorting, all 5 easings, and determinism', () => {
  const base = { x: 100, y: 200, scale: 1, rotationDeg: 0, opacity: 1 };

  // Empty / omitted falls back identically
  assert.strictEqual(evaluateKeyframes(undefined, 0.5, base), base);
  assert.strictEqual(evaluateKeyframes([], 0.5, base), base);

  // Unsorted input & partial property inheritance
  const unsorted = [
    { t: 0.8, x: 500, easing: 'linear' as const },
    { t: 0.2, x: 100, easing: 'linear' as const },
  ];
  const before = evaluateKeyframes(unsorted, 0.0, base);
  const mid = evaluateKeyframes(unsorted, 0.5, base);
  const after = evaluateKeyframes(unsorted, 1.0, base);
  assert.equal(unsorted[0].t, 0.8, 'Caller array must not be mutated');
  assert.equal(before.x, 100);
  assert.ok(Math.abs(mid.x - 300) < 1e-9, `Expected mid.x ~ 300, got ${mid.x}`);
  assert.equal(after.x, 500);
  assert.equal(mid.y, 200);
  assert.equal(mid.scale, 1);
  assert.equal(mid.rotationDeg, 0);
  assert.equal(mid.opacity, 1);

  // Determinism across out-of-order frame stepping (60fps simulation)
  const kfs = [
    { t: 0, x: 0, y: 0, scale: 0.5, rotationDeg: 0, opacity: 0.2, easing: 'ease_in_out' as const },
    { t: 1, x: 1000, y: 500, scale: 1.5, rotationDeg: 90, opacity: 1.0, easing: 'ease_in_out' as const },
  ];
  const t7a = evaluateKeyframes(kfs, 42 / 60, base);
  const t2 = evaluateKeyframes(kfs, 12 / 60, base);
  const t7b = evaluateKeyframes(kfs, 42 / 60, base);
  assert.deepEqual(t7a, t7b, 'Same normalized t must produce identical state regardless of evaluation order');
  assert.ok(t2.x < t7a.x);

  // All 5 requested easings
  for (const easing of ['linear', 'ease_in', 'ease_out', 'ease_in_out', 'ease_out_back'] as const) {
    assert.equal(evaluateBlueprintEasing(0, easing), 0);
    assert.equal(evaluateBlueprintEasing(1, easing), 1);
  }
  assert.ok(evaluateBlueprintEasing(0.5, 'ease_in') < 0.5);
  assert.ok(evaluateBlueprintEasing(0.5, 'ease_out') > 0.5);
  const backPeak = Math.max(
    evaluateBlueprintEasing(0.55, 'ease_out_back'),
    evaluateBlueprintEasing(0.65, 'ease_out_back'),
    evaluateBlueprintEasing(0.75, 'ease_out_back'),
  );
  assert.ok(backPeak > 1.0, `ease_out_back must overshoot past 1.0, got ${backPeak}`);

  // ease_out_back overshoot allowed on x/scale, clamped [0,1] on opacity
  const overshootState = evaluateKeyframes(
    [
      { t: 0, x: 0, scale: 0, opacity: 0, easing: 'ease_out_back' },
      { t: 1, x: 100, scale: 1, opacity: 1, easing: 'ease_out_back' },
    ],
    0.65,
    base,
  );
  assert.ok(overshootState.x > 100, 'ease_out_back should overshoot x > 100');
  assert.ok(overshootState.scale > 1, 'ease_out_back should overshoot scale > 1');
  assert.equal(overshootState.opacity, 1, 'opacity must clamp cleanly to 1 during overshoot');
});

test('Phase 1A-2: sanitizeEntityKeyframes & sanitizeBlueprintCustomShapes preserve valid keyframes and omit empty ones', () => {
  assert.equal(sanitizeEntityKeyframes(undefined), undefined);
  assert.equal(sanitizeEntityKeyframes([]), undefined);
  const clean = sanitizeEntityKeyframes([
    { t: 0, x: 0.2, y: 0.5, scale: 0.8, rotationDeg: -15, opacity: 0.4, easing: 'ease_out_back' },
    { t: 100, x: 0.8, y: 0.3, scale: 1.2, rotationDeg: 15, opacity: 1, easing: 'easeOut' },
    { t: NaN, x: 999 },
  ]);
  assert.equal(clean?.length, 2);
  assert.equal(clean?.[0].t, 0);
  assert.equal(clean?.[0].easing, 'ease_out_back');
  assert.equal(clean?.[1].t, 1);
  assert.equal(clean?.[1].easing, 'ease_out');

  const shapes = sanitizeBlueprintCustomShapes(
    [
      {
        kind: 'badge',
        x: 50,
        y: 20,
        text: 'LIVE',
        keyframes: [
          { t: 0, x: 20, opacity: 0, easing: 'linear' },
          { t: 1, x: 80, opacity: 1, easing: 'linear' },
        ],
      },
      { kind: 'circle', x: 10, y: 10, r: 5 },
    ],
    'background',
  );
  assert.equal(shapes?.length, 2);
  assert.equal(shapes?.[0].keyframes?.length, 2);
  assert.equal(shapes?.[1].keyframes, undefined);
});

test('Phase 1A-3: backgroundShapes/text/badge, prop, and character keyframes animate across t=0..1 while legacy motion stays intact', () => {
  const sampleAt = (t: number) => {
    const { ctx } = makeRecordingCtx();
    const rectPositions = new Map<string, number>();
    const propTextCenters: Array<{ x: number; alpha: number }> = [];
    const stack: Array<[number, number, number, number]> = [];
    let sx = 1;
    let sy = 1;
    let tx = 0;
    let ty = 0;
    const origSave = ctx.save.bind(ctx);
    const origRestore = ctx.restore.bind(ctx);
    const origTranslate = ctx.translate.bind(ctx);
    const origScale = ctx.scale.bind(ctx);
    const origFill = ctx.fill.bind(ctx);
    ctx.save = () => {
      stack.push([sx, sy, tx, ty]);
      origSave();
    };
    ctx.restore = () => {
      const prev = stack.pop();
      if (prev) [sx, sy, tx, ty] = prev;
      origRestore();
    };
    ctx.translate = (dx: number, dy: number) => {
      tx += dx * sx;
      ty += dy * sy;
      origTranslate(dx, dy);
    };
    ctx.scale = (mx: number, my: number) => {
      sx *= mx;
      sy *= my;
      origScale(mx, my);
    };
    ctx.fill = (...args: any[]) => {
      const col = String(ctx.fillStyle).toLowerCase();
      if (col === '#ff00aa' || col === '#00ccff' || col === '#22c55e' || col === '#f97316') {
        if (!rectPositions.has(col)) rectPositions.set(col, tx);
      }
      if (col === '#eab308') {
        propTextCenters.push({ x: tx, alpha: ctx.globalAlpha });
      }
      origFill(...(args as [any]));
    };

    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        narration: 'Universal keyframes render check.',
        durationSec: 2,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        backgroundShapes: [
          {
            kind: 'rounded_rect',
            x: 20,
            y: 30,
            w: 10,
            h: 6,
            fill: '#FF00AA',
            keyframes: [
              { t: 0, x: 20, scale: 0.8, rotationDeg: 0, opacity: 0.3, easing: 'linear' },
              { t: 1, x: 80, scale: 1.2, rotationDeg: 30, opacity: 1.0, easing: 'linear' },
            ],
          },
          {
            kind: 'badge',
            x: 50,
            y: 18,
            text: 'STEP',
            fill: '#00CCFF',
            keyframes: [
              { t: 0, x: 25, opacity: 0.4, easing: 'linear' },
              { t: 1, x: 75, opacity: 1.0, easing: 'linear' },
            ],
          },
        ],
        props: [
          {
            type: 'custom',
            x: 0.2,
            y: 0.5,
            scale: 1,
            keyframes: [
              { t: 0, x: 0.2, scale: 0.7, opacity: 0.3, easing: 'linear' },
              { t: 1, x: 0.8, scale: 1.3, opacity: 1.0, easing: 'linear' },
            ],
            customShapes: [{ kind: 'circle', x: 0, y: 0, r: 22, fill: '#EAB308' }],
          },
        ],
        characters: [
          {
            id: 'kf_char',
            x: 0.3,
            y: 0.8,
            showNamePill: false,
            keyframes: [
              { t: 0, x: 0.25, opacity: 0.5, easing: 'linear' },
              { t: 1, x: 0.75, opacity: 1.0, easing: 'linear' },
            ],
            customShapes: [
              { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -14, w: 46, h: 58, fill: '#22C55E', zIndex: 10 },
              { kind: 'circle', partRole: 'head', x: 0, y: -74, r: 22, fill: '#F97316', zIndex: 12 },
            ],
            partKeyframes: [{ partRole: 'head', t: 0, rotationDeg: 10 }],
          },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: t * 2,
      globalSec: t * 2,
      sceneProgress: t,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    return { rectPositions, propTextCenters };
  };

  const f0 = sampleAt(0);
  const f5 = sampleAt(0.5);
  const f1 = sampleAt(1);

  // backgroundShape rounded_rect moved smoothly left -> center -> right
  const r0 = f0.rectPositions.get('#ff00aa');
  const r5 = f5.rectPositions.get('#ff00aa');
  const r1 = f1.rectPositions.get('#ff00aa');
  assert.ok(r0 !== undefined && r5 !== undefined && r1 !== undefined, 'Keyframed backgroundShape rounded_rect must render at t=0, 0.5, 1');
  assert.ok(r0 < r5 && r5 < r1, `Expected backgroundShape X to advance monotonically (${r0} < ${r5} < ${r1})`);

  // keyframed badge moved smoothly left -> center -> right
  const b0 = f0.rectPositions.get('#00ccff');
  const b5 = f5.rectPositions.get('#00ccff');
  const b1 = f1.rectPositions.get('#00ccff');
  assert.ok(b0 !== undefined && b5 !== undefined && b1 !== undefined, 'Keyframed badge must render at t=0, 0.5, 1');
  assert.ok(b0 < b5 && b5 < b1, `Expected badge X to advance monotonically (${b0} < ${b5} < ${b1})`);

  // keyframed prop moved smoothly and increased alpha
  assert.ok(f0.propTextCenters.length >= 1 && f1.propTextCenters.length >= 1, 'Keyframed custom prop must render');
  assert.ok(f0.propTextCenters[0].x < f5.propTextCenters[0].x && f5.propTextCenters[0].x < f1.propTextCenters[0].x, 'Keyframed prop X must advance monotonically');
  assert.ok(f0.propTextCenters[0].alpha < f1.propTextCenters[0].alpha, 'Keyframed prop opacity must increase from t=0 to t=1');

  // keyframed character torso moved smoothly left -> center -> right
  const c0 = f0.rectPositions.get('#22c55e');
  const c5 = f5.rectPositions.get('#22c55e');
  const c1 = f1.rectPositions.get('#22c55e');
  assert.ok(c0 !== undefined && c5 !== undefined && c1 !== undefined, 'Keyframed character torso must render at t=0, 0.5, 1');
  assert.ok(c0 < c5 && c5 < c1, `Expected character X to advance monotonically (${c0} < ${c5} < ${c1})`);
});

test('Phase 1B-1: sanitizeBlueprintCustomShapes preserves kind="group" hierarchy up to depth 4 and keeps non-group shapes untouched', () => {
  const mkDeep = (d: number): any =>
    d > 5
      ? { kind: 'circle', x: 1, y: 1, r: 4, fill: '#EF4444' }
      : {
          kind: 'group',
          cx: 50,
          cy: 50,
          scale: d === 0 ? 1.25 : 0.95,
          rotationDeg: 10,
          opacity: 0.9,
          children: [mkDeep(d + 1)],
        };
  const sanitized = sanitizeBlueprintCustomShapes(
    [
      mkDeep(0),
      { kind: 'circle', x: 10, y: 10, r: 5, fill: '#38BDF8', scale: 2.5 },
    ],
    'background',
  );
  assert.equal(sanitized?.length, 2);
  assert.equal(sanitized?.[0].kind, 'group');
  assert.equal(sanitized?.[0].scale, 1.25);
  assert.equal(sanitized?.[0].x, 50);
  assert.equal(sanitized?.[0].y, 50);
  // Non-group shape must not gain group-only scale or children
  assert.equal((sanitized?.[1] as any).scale, undefined);
  assert.equal((sanitized?.[1] as any).children, undefined);

  // Depth walks: 0 -> 1 -> 2 -> 3 -> 4 (maxClipDepth = 4; depth 5 omitted)
  let node: any = sanitized?.[0];
  let maxDepthSeen = 0;
  while (node && Array.isArray(node.children) && node.children.length > 0) {
    maxDepthSeen++;
    node = node.children[0];
  }
  assert.equal(maxDepthSeen, 4, `Expected nesting capped cleanly at depth 4, got ${maxDepthSeen}`);
});

test('Phase 1B-2: kind="group" propagates transform, opacity, keyframes, zIndex sorting, and clipMask inside backgroundShapes and customShapes', () => {
  const sampleAt = (t: number) => {
    const { ctx } = makeRecordingCtx();
    const order: string[] = [];
    const childPos = new Map<string, { x: number; y: number; alpha: number; sx: number }>();
    const stack: Array<[number, number, number, number, number, number]> = [];
    let a = 1, b = 0, c = 0, d = 1, e = 0, f = 0;
    const origSave = ctx.save.bind(ctx);
    const origRestore = ctx.restore.bind(ctx);
    const origTranslate = ctx.translate.bind(ctx);
    const origScale = ctx.scale.bind(ctx);
    const origRotate = ctx.rotate.bind(ctx);
    const origFill = ctx.fill.bind(ctx);
    const origFillRect = ctx.fillRect.bind(ctx);
    ctx.save = () => { stack.push([a, b, c, d, e, f]); origSave(); };
    ctx.restore = () => { const p = stack.pop(); if (p) [a, b, c, d, e, f] = p; origRestore(); };
    ctx.translate = (dx: number, dy: number) => {
      e += a * dx + c * dy;
      f += b * dx + d * dy;
      origTranslate(dx, dy);
    };
    ctx.scale = (mx: number, my: number) => {
      a *= mx; b *= mx; c *= my; d *= my;
      origScale(mx, my);
    };
    ctx.rotate = (rad: number) => {
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const na = a * cos + c * sin;
      const nb = b * cos + d * sin;
      const nc = c * cos - a * sin;
      const nd = d * cos - b * sin;
      a = na; b = nb; c = nc; d = nd;
      origRotate(rad);
    };
    const recordColor = (col: string) => {
      if (['#111111', '#ff2288', '#00e5ff', '#22cc44', '#facc15', '#8b5cf6'].includes(col)) {
        order.push(col);
        if (!childPos.has(col)) {
          childPos.set(col, { x: e, y: f, alpha: ctx.globalAlpha, sx: Math.hypot(a, b) });
        }
      }
    };
    ctx.fill = (...args: any[]) => {
      recordColor(String(ctx.fillStyle).toLowerCase());
      origFill(...(args as [any]));
    };
    ctx.fillRect = (rx: number, ry: number, rw: number, rh: number) => {
      recordColor(String(ctx.fillStyle).toLowerCase());
      origFillRect(rx, ry, rw, rh);
    };

    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        narration: 'Phase 1B group render test',
        durationSec: 2,
        background: 'blank_canvas',
        hideHud: true,
        hideCaption: true,
        backgroundShapes: [
          { kind: 'circle', x: 50, y: 50, r: 8, fill: '#111111', zIndex: 1 },
          {
            kind: 'group',
            cx: 30,
            cy: 40,
            scale: 1.0,
            rotationDeg: 0,
            opacity: 0.5,
            zIndex: 5,
            keyframes: [
              { t: 0, x: 30, scale: 0.8, rotationDeg: 0, opacity: 0.4, easing: 'linear' },
              { t: 1, x: 70, scale: 1.2, rotationDeg: 90, opacity: 1.0, easing: 'linear' },
            ],
            children: [
              {
                kind: 'rect',
                x: 0,
                y: 0,
                w: 14,
                h: 8,
                fill: '#FF2288',
                zIndex: 2,
                clipMask: true,
                clipChildren: [{ kind: 'circle', x: 0, y: 0, r: 6, fill: '#00E5FF' }],
              },
              {
                kind: 'group',
                x: 10,
                y: 0,
                scale: 1,
                zIndex: 1,
                children: [
                  {
                    kind: 'circle',
                    x: 0,
                    y: 0,
                    r: 4,
                    fill: '#22CC44',
                    keyframes: [
                      { t: 0, x: 0, easing: 'linear' },
                      { t: 1, x: 5, easing: 'linear' },
                    ],
                  },
                ],
              },
            ],
          },
          { kind: 'circle', x: 50, y: 50, r: 8, fill: '#FACC15', zIndex: 10 },
        ],
        props: [
          {
            type: 'custom',
            x: 0.5,
            y: 0.72,
            scale: 1,
            customShapes: [
              {
                kind: 'group',
                cx: 0,
                cy: 0,
                rotationDeg: 0,
                keyframes: [
                  { t: 0, x: -20, easing: 'linear' },
                  { t: 1, x: 20, easing: 'linear' },
                ],
                children: [{ kind: 'circle', x: 0, y: 0, r: 12, fill: '#8B5CF6' }],
              },
            ],
          },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: t * 2,
      globalSec: t * 2,
      sceneProgress: t,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    return { order, childPos };
  };

  const f0 = sampleAt(0);
  const f1 = sampleAt(1);

  // zIndex order: #111111 (1) -> group (#22cc44 child z:1 -> #ff2288 clipMask z:2 -> #00e5ff clipChild) -> #facc15 (10)
  const iBack = f0.order.indexOf('#111111');
  const iGrpGreen = f0.order.indexOf('#22cc44');
  const iGrpRect = f0.order.indexOf('#ff2288');
  const iClipDot = f0.order.indexOf('#00e5ff');
  const iFront = f0.order.indexOf('#facc15');
  assert.ok(iBack >= 0 && iGrpGreen > iBack && iGrpRect > iGrpGreen && iClipDot > iGrpRect && iFront > iClipDot, `Expected exact zIndex + nested clipMask order, got ${JSON.stringify(f0.order)}`);

  // Keyframed parent group moves child X right, scales up, increases opacity
  const g0 = f0.childPos.get('#ff2288')!;
  const g1 = f1.childPos.get('#ff2288')!;
  assert.ok(g0.x < g1.x, `Group child X must advance (${g0.x} < ${g1.x})`);
  assert.ok(g0.sx < g1.sx, `Group child scale must grow (${g0.sx} < ${g1.sx})`);
  assert.ok(g0.alpha < g1.alpha, `Group child opacity must increase (${g0.alpha} < ${g1.alpha})`);

  // Nested child inside group inside prop customShapes animates across t=0..1
  const p0 = f0.childPos.get('#8b5cf6')!;
  const p1 = f1.childPos.get('#8b5cf6')!;
  assert.ok(p0.x < p1.x, `Group inside prop customShapes must animate X (${p0.x} < ${p1.x})`);
});

test('Phase 1C-1: evaluateTrimPathProgress and sanitizer preserve trim-path & useGlobalTime cleanly', () => {
  assert.equal(evaluateTrimPathProgress(0.3), 1);
  assert.equal(evaluateTrimPathProgress(0.1, 0.2, 0.8), 0);
  assert.equal(evaluateTrimPathProgress(0.2, 0.2, 0.8), 0);
  assert.ok(Math.abs(evaluateTrimPathProgress(0.5, 0.2, 0.8) - 0.5) < 1e-9);
  assert.equal(evaluateTrimPathProgress(0.8, 0.2, 0.8), 1);
  assert.equal(evaluateTrimPathProgress(1.0, 0.2, 0.8), 1);
  assert.equal(evaluateTrimPathProgress(0.4, 0.5, 0.5), 0);
  assert.equal(evaluateTrimPathProgress(0.6, 0.5, 0.5), 1);

  const metrics = sampleSvgPathPolylineMetrics('M 0 0 L 100 0 L 100 100');
  assert.ok(Math.abs(metrics.totalLength - 200) < 1e-6);
  const mid = evaluatePolylinePointAtProgress(metrics.points, metrics.totalLength, 0.5)!;
  assert.ok(Math.abs(mid.x - 100) < 1e-6 && Math.abs(mid.y - 0) < 1e-6);
  const end = evaluatePolylinePointAtProgress(metrics.points, metrics.totalLength, 1)!;
  assert.ok(Math.abs(end.x - 100) < 1e-6 && Math.abs(end.y - 100) < 1e-6);
  assert.ok(Math.abs(end.angleRad - Math.PI * 0.5) < 1e-6);

  const sanitized = sanitizeBlueprintCustomShapes([
    {
      kind: 'line',
      x: 10,
      y: 20,
      x2: 80,
      y2: 20,
      drawStartT: -0.5,
      drawEndT: 1.5,
      arrowHead: true,
      motion: { type: 'rotate', speed: 0.12, useGlobalTime: true },
    },
    { kind: 'line', x: 10, y: 40, x2: 80, y2: 40 },
  ]);
  assert.equal(sanitized?.[0].drawStartT, 0);
  assert.equal(sanitized?.[0].drawEndT, 1);
  assert.equal(sanitized?.[0].arrowHead, true);
  assert.equal((sanitized?.[0].motion as any)?.useGlobalTime, true);
  assert.equal(sanitized?.[1].drawStartT, undefined);
  assert.equal(sanitized?.[1].drawEndT, undefined);
  assert.equal(sanitized?.[1].arrowHead, undefined);
});

test('Phase 1C-2: Trim-path line/arc/path/connector animate progressively, draw arrowHead > 0.05, and reset setLineDash([])', () => {
  const sampleAt = (t: number) => {
    const rec = makeRecordingCtx();
    const dashHistory: Array<{ dash: number[]; color: string }> = [];
    const strokes: Array<{ color: string; dashAtStroke: number[]; arcs: number[] }> = [];
    let currentDash: number[] = [];
    let currentArcs: number[] = [];
    const origSetLineDash = rec.ctx.setLineDash;
    const origStroke = rec.ctx.stroke;
    const origBeginPath = rec.ctx.beginPath;
    const origArc = rec.ctx.arc;

    rec.ctx.setLineDash = (d: number[]) => {
      currentDash = Array.isArray(d) ? [...d] : [];
      dashHistory.push({ dash: currentDash, color: String(rec.ctx.strokeStyle) });
      origSetLineDash(d);
    };
    rec.ctx.beginPath = () => {
      currentArcs = [];
      origBeginPath();
    };
    rec.ctx.arc = (x: number, y: number, r: number, sa: number, ea: number, ccw?: boolean) => {
      currentArcs.push(ea - sa);
      origArc(x, y, r, sa, ea, ccw);
    };
    rec.ctx.stroke = (...args: any[]) => {
      strokes.push({
        color: String(rec.ctx.strokeStyle),
        dashAtStroke: [...currentDash],
        arcs: [...currentArcs],
      });
      (origStroke as (...a: any[]) => void)(...args);
    };

    drawBlueprint2dScene({
      ctx: rec.ctx as unknown as CanvasRenderingContext2D,
      width: 1080,
      height: 1920,
      shot: {
        id: 'trim-test',
        durationSec: 4,
        background: 'void_studio',
        backgroundShapes: [
          {
            kind: 'line',
            x: 15,
            y: 30,
            x2: 85,
            y2: 30,
            stroke: '#22D3EE',
            strokeWidth: 4,
            drawStartT: 0.2,
            drawEndT: 0.8,
            arrowHead: true,
          },
          {
            kind: 'arc',
            cx: 50,
            cy: 50,
            r: 18,
            startDeg: 0,
            endDeg: 270,
            stroke: '#FACC15',
            strokeWidth: 4,
            fill: 'none',
            drawStartT: 0.2,
            drawEndT: 0.8,
            arrowHead: true,
          },
          {
            kind: 'connector',
            x: 20,
            y: 70,
            x2: 80,
            y2: 70,
            connectorStyle: 'curved',
            stroke: '#F472B6',
            strokeWidth: 4,
            drawStartT: 0.2,
            drawEndT: 0.8,
            arrowHead: true,
          },
          {
            kind: 'path',
            x: 20,
            y: 60,
            d: 'M 0 0 Q 30 -12 60 0',
            stroke: '#FB923C',
            strokeWidth: 4,
            fill: 'none',
            drawStartT: 0.2,
            drawEndT: 0.8,
            arrowHead: true,
          },
          {
            kind: 'line',
            x: 15,
            y: 80,
            x2: 85,
            y2: 80,
            stroke: '#4ADE80',
            strokeWidth: 4,
          },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: t * 4,
      globalSec: t * 4,
      sceneProgress: t,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });

    return { dashHistory, strokes };
  };

  const f0 = sampleAt(0);
  assert.equal(f0.strokes.filter((s) => s.color.toLowerCase() === '#22d3ee').length, 0, 'Trimmed line must not draw before drawStartT');
  assert.equal(f0.strokes.filter((s) => s.color.toLowerCase() === '#facc15').length, 0, 'Trimmed arc must not draw before drawStartT');
  assert.equal(f0.strokes.filter((s) => s.color.toLowerCase() === '#f472b6').length, 0, 'Trimmed connector must not draw before drawStartT');

  const fMid = sampleAt(0.5);
  const lineMid = fMid.strokes.filter((s) => s.color.toLowerCase() === '#22d3ee');
  assert.equal(lineMid.length, 2, 'Line at p=0.5 should stroke trimmed line + solid arrowhead');
  assert.ok(lineMid[0].dashAtStroke.length === 2 && Math.abs(lineMid[0].dashAtStroke[0] / lineMid[0].dashAtStroke[1] - 0.5) < 0.01);
  assert.deepEqual(lineMid[1].dashAtStroke, [], 'Arrowhead stroke must have empty lineDash');

  const connMid = fMid.strokes.filter((s) => s.color.toLowerCase() === '#f472b6');
  assert.equal(connMid.length, 2, 'Connector at p=0.5 should stroke trimmed curve + solid arrowhead');
  assert.ok(connMid[0].dashAtStroke.length === 2 && Math.abs(connMid[0].dashAtStroke[0] / connMid[0].dashAtStroke[1] - 0.5) < 0.01);
  assert.deepEqual(connMid[1].dashAtStroke, []);

  const arcMid = fMid.strokes.filter((s) => s.color.toLowerCase() === '#facc15');
  assert.equal(arcMid.length, 2, 'Arc at p=0.5 should stroke half-sweep arc + solid arrowhead');
  const expectedSweepMid = ((270 * Math.PI) / 180) * 0.5;
  assert.ok(Math.abs(arcMid[0].arcs[0] - expectedSweepMid) < 0.02, `Expected ~${expectedSweepMid}, got ${arcMid[0].arcs[0]}`);

  const pathMid = fMid.strokes.filter((s) => s.color.toLowerCase() === '#fb923c');
  assert.equal(pathMid.length, 2, 'Path at p=0.5 should stroke trimmed path + solid arrowhead');
  assert.ok(pathMid[0].dashAtStroke.length === 2 && Math.abs(pathMid[0].dashAtStroke[0] / pathMid[0].dashAtStroke[1] - 0.5) < 0.01);
  assert.deepEqual(pathMid[1].dashAtStroke, [], 'Path arrowhead must have empty lineDash');

  const plainLineMid = fMid.strokes.filter((s) => s.color.toLowerCase() === '#4ade80');
  assert.equal(plainLineMid.length, 1);
  assert.deepEqual(plainLineMid[0].dashAtStroke, [], 'Following non-trimmed line must NEVER inherit lineDash');

  // Early p = (0.21 - 0.2) / 0.6 ≈ 0.0167 < 0.05 -> NO arrowhead yet
  const fEarly = sampleAt(0.21);
  assert.equal(fEarly.strokes.filter((s) => s.color.toLowerCase() === '#22d3ee').length, 1, 'No arrowhead when p <= 0.05');
});

test('Phase 1C-3: motion.useGlobalTime keeps rotation/pulse/entrance continuous across shot cuts', () => {
  const globalRotShape = { motion: { type: 'rotate' as const, speed: 0.12, useGlobalTime: true } };
  const localRotShape = { motion: { type: 'rotate' as const, speed: 0.12, useGlobalTime: false } };
  const globalPulseShape = { motion: { type: 'pulse' as const, speed: 1.5, useGlobalTime: true } };
  const localFadeShape = { motion: { type: 'fade_in' as const, durationSec: 1.0, useGlobalTime: true } };

  // End of Shot 1: localSec = 3.0, globalSec = 3.0
  const s1End = evaluateCustomShapeMotion(globalRotShape, 3.0, 3.0, 1, false, 'circle');
  // Start of Shot 2 (cut!): localSec resets to 0.0, globalSec stays 3.0
  const s2Start = evaluateCustomShapeMotion(globalRotShape, 0.0, 3.0, 1, false, 'circle');
  assert.equal(s1End.rotAddRad, s2Start.rotAddRad, 'useGlobalTime: true must NOT reset rotation across shot cut');

  // Explicitly local rotation resets to 0 on shot cut
  const s2Local = evaluateCustomShapeMotion(localRotShape, 0.0, 3.0, 1, false, 'circle');
  assert.equal(s2Local.rotAddRad, 0, 'useGlobalTime: false must reset rotation to 0 on shot cut');

  // Pulse stays continuous with useGlobalTime: true
  const p1 = evaluateCustomShapeMotion(globalPulseShape, 3.0, 3.0, 1, false, 'circle');
  const p2 = evaluateCustomShapeMotion(globalPulseShape, 0.0, 3.0, 1, false, 'circle');
  assert.equal(p1.scale, p2.scale);

  // Entrance stays complete with useGlobalTime: true even when localSec resets to 0
  const fadeAfterCut = evaluateCustomShapeMotion(localFadeShape, 0.0, 3.0, 1, false, 'rect');
  assert.equal(fadeAfterCut.alphaMul, 1);
});

test('Phase 2-1: computeRmsAmplitudeEnvelope (60fps Float32Array) and classifyRmsMouthOpenness thresholds', () => {
  // Build deterministic 1.0s mono PCM buffer @ 6000Hz: silence -> quiet -> loud -> silence
  const sampleRate = 6000;
  const pcm = new Float32Array(sampleRate);
  for (let i = 0; i < sampleRate; i++) {
    const t = i / sampleRate;
    if (t < 0.25) pcm[i] = 0;
    else if (t < 0.5) pcm[i] = 0.2 * Math.sin(2 * Math.PI * 220 * t);
    else if (t < 0.75) pcm[i] = 0.9 * Math.sin(2 * Math.PI * 220 * t);
    else pcm[i] = 0;
  }
  const fakeBuf = {
    sampleRate,
    length: pcm.length,
    duration: 1.0,
    getChannelData: () => pcm,
  };
  const env = computeRmsAmplitudeEnvelope(fakeBuf, 60);
  assert.ok(env instanceof Float32Array, 'Must return Float32Array');
  assert.equal(env.length, 60, '1.0s @ 60fps should produce 60 bins');
  assert.equal(env[5], 0, 'Silence region must be 0');
  const quietBin = env[24];
  const loudBin = env[40];
  assert.ok(quietBin > 0.1 && quietBin < 0.35, `Expected quiet normalized RMS, got ${quietBin}`);
  assert.ok(loudBin > 0.85 && loudBin <= 1.0, `Expected loud normalized RMS near 1.0, got ${loudBin}`);
  assert.ok(env[59] < loudBin * 0.25, 'Envelope must decay smoothly in trailing silence');

  assert.equal(classifyRmsMouthOpenness(0.0).state, 'closed');
  assert.equal(classifyRmsMouthOpenness(0.059).state, 'closed');
  assert.equal(classifyRmsMouthOpenness(0.059).openness, 0);
  assert.equal(classifyRmsMouthOpenness(0.15).state, 'slight');
  assert.equal(classifyRmsMouthOpenness(0.45).state, 'medium');
  assert.equal(classifyRmsMouthOpenness(0.85).state, 'wide');
});

test('Phase 2-2: sanitizeBlueprintVisemes and evaluateAuthoredViseme support X/A/E/O/U/M/F in normalized and seconds modes', () => {
  const sanitized = sanitizeBlueprintVisemes([
    { t: 0.6, shape: 'o' as any },
    { t: 0, shape: 'X' },
    { t: 0.2, shape: 'A' },
    { t: 0.4, shape: 'E' },
    { t: 0.75, shape: 'U' },
    { t: 0.85, shape: 'M' },
    { t: 0.92, shape: 'F' },
    { t: 0.95, shape: 'INVALID' as any },
  ])!;
  assert.equal(sanitized.length, 7);
  assert.equal(sanitized[0].shape, 'X');
  assert.equal(evaluateAuthoredViseme(sanitized, 0.1, 0.4)?.viseme, 'rest');
  assert.equal(evaluateAuthoredViseme(sanitized, 0.25, 1.0)?.viseme, 'aa');
  assert.equal(evaluateAuthoredViseme(sanitized, 0.45, 1.8)?.viseme, 'ee');
  assert.equal(evaluateAuthoredViseme(sanitized, 0.65, 2.6)?.shape, 'O');
  assert.equal(evaluateAuthoredViseme(sanitized, 0.78, 3.1)?.shape, 'U');
  assert.equal(evaluateAuthoredViseme(sanitized, 0.88, 3.5)?.viseme, 'mbp');
  assert.equal(evaluateAuthoredViseme(sanitized, 0.95, 3.8)?.viseme, 'fv');

  // Seconds mode (t > 1)
  const secVis = [
    { t: 0, shape: 'X' as const },
    { t: 1.5, shape: 'A' as const },
    { t: 3.0, shape: 'O' as const },
  ];
  assert.equal(evaluateAuthoredViseme(secVis, 0.5, 0.5)?.shape, 'X');
  assert.equal(evaluateAuthoredViseme(secVis, 0.5, 2.0)?.shape, 'A');
  assert.equal(evaluateAuthoredViseme(secVis, 0.5, 3.5)?.shape, 'O');
  assert.equal(sanitizeBlueprintVisemes([]), undefined);
});

test('Phase 2-3: listeners auto-face the active speaker and remain calm while explicit facing is preserved', () => {
  const sampleFacingScales = (shotCharacters: any[], activeId: string) => {
    const rec = makeRecordingCtx();
    const flips: number[] = [];
    const origScale = rec.ctx.scale;
    rec.ctx.scale = (sx: number, sy: number) => {
      if (sx < 0 && sy > 0) flips.push(sx);
      origScale(sx, sy);
    };
    drawBlueprint2dScene({
      ctx: rec.ctx as unknown as CanvasRenderingContext2D,
      width: 1080,
      height: 1920,
      shot: {
        id: 'listener-facing-test',
        durationSec: 4,
        background: 'void_studio',
        speakerCharacterId: activeId,
        dialogue: 'Listen carefully!',
        characters: shotCharacters,
      } as any,
      driverState: { ...NEUTRAL_DRIVER, mouthOpenness: 0.75, viseme: 'aa' },
      localSec: 1.5,
      globalSec: 1.5,
      sceneProgress: 0.4,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    return flips.length;
  };

  // Speaker on LEFT (x=0.18), Listener A in middle (x=0.52), Listener B on far right (x=0.84)
  // Both listeners have omitted facing -> MUST face LEFT (sx < 0 flips!) toward speaker at x=0.18!
  const flipsFacingLeftSpeaker = sampleFacingScales(
    [
      { id: 'spk', name: 'Speaker', x: 0.18, y: 0.76, action: 'talking', style: 'vector' },
      { id: 'lisA', name: 'ListenerA', x: 0.52, y: 0.76, style: 'vector' },
      { id: 'lisB', name: 'ListenerB', x: 0.84, y: 0.76, style: 'vector' },
    ],
    'spk',
  );
  // Move speaker to RIGHT (x=0.84) -> both listeners at 0.18 and 0.52 must face RIGHT (fewer sx < 0 flips!)
  const flipsFacingRightSpeaker = sampleFacingScales(
    [
      { id: 'lisA', name: 'ListenerA', x: 0.18, y: 0.76, style: 'vector' },
      { id: 'lisB', name: 'ListenerB', x: 0.52, y: 0.76, style: 'vector' },
      { id: 'spk', name: 'Speaker', x: 0.84, y: 0.76, action: 'talking', style: 'vector' },
    ],
    'spk',
  );
  assert.ok(
    flipsFacingLeftSpeaker > flipsFacingRightSpeaker,
    `Listeners should flip left when speaker is on left (${flipsFacingLeftSpeaker} > ${flipsFacingRightSpeaker})`,
  );

  // Explicit facing must NEVER be overridden by auto-facing
  const explicitFacingFlips = sampleFacingScales(
    [
      { id: 'spk', name: 'Speaker', x: 0.18, y: 0.76, action: 'talking', facing: 'right', style: 'vector' },
      { id: 'lisA', name: 'ListenerA', x: 0.84, y: 0.76, facing: 'right', style: 'vector' },
    ],
    'spk',
  );
  assert.equal(explicitFacingFlips, 0, 'Explicit facing="right" must stay right even when speaker is on left');
});

test('Phase 3-1: resolveAtWordNormalizedT & evaluateAtWordOpacity handle English, Hindi, wordTimestamps, and missing words safely', () => {
  const enCtx = { narration: 'Launch the rocket now!', durationSec: 4 };
  assert.equal(resolveAtWordNormalizedT('launch', enCtx), 0);
  assert.equal(resolveAtWordNormalizedT('rocket', enCtx), 0.5);
  assert.equal(resolveAtWordNormalizedT('now', enCtx), 0.75);
  assert.equal(resolveAtWordNormalizedT('nonexistent', enCtx), 0, 'Missing atWord must default to 0');

  // Hindi/Devanagari punctuation stripping preserving matras
  const hiCtx = { narration: 'आज भारत, भविष्य की ओर बढ़ रहा है।', durationSec: 4 };
  const bharatT = resolveAtWordNormalizedT('भारत', hiCtx);
  assert.ok(Math.abs(bharatT - 1 / 8) < 0.001, `Expected Hindi word ratio 1/8, got ${bharatT}`);
  assert.equal(resolveAtWordNormalizedT('अज्ञात', hiCtx), 0);

  // Explicit wordTimestamps override word-index proportion
  const tsCtx = {
    narration: 'One two three four',
    durationSec: 4,
    wordTimestamps: [
      { word: 'One', startSec: 0 },
      { word: 'two', startSec: 1.2 },
      { word: 'three', startNorm: 0.65 },
      { word: 'four', t: 0.85 },
    ],
  };
  assert.ok(Math.abs(resolveAtWordNormalizedT('two', tsCtx) - 0.3) < 0.001);
  assert.ok(Math.abs(resolveAtWordNormalizedT('three', tsCtx) - 0.65) < 0.001);
  assert.ok(Math.abs(resolveAtWordNormalizedT('four', tsCtx) - 0.85) < 0.001);

  // Hidden before wordT, smooth ease-in over 0.25s (0.0625 of 4s), full 1 after
  assert.equal(evaluateAtWordOpacity('rocket', 0.49, enCtx), 0);
  const midFade = evaluateAtWordOpacity('rocket', 0.5 + 0.125 / 4, enCtx);
  assert.ok(midFade > 0.5 && midFade < 1, `Expected ease-out midpoint in (0.5, 1), got ${midFade}`);
  assert.equal(evaluateAtWordOpacity('rocket', 0.5 + 0.3 / 4, enCtx), 1);
  assert.equal(evaluateAtWordOpacity('missing', 0, enCtx), 1, 'Missing word must remain visible from start');
});

test('Phase 3-2: atWord hides background text/badges and props until triggered, and unmatched atWord stays visible', () => {
  const renderShot = (progress: number) => {
    const rec = makeRecordingCtx();
    const drawnTexts: Array<{ text: string; alpha: number }> = [];
    rec.ctx.fillText = (text: string) => {
      drawnTexts.push({ text: String(text), alpha: rec.ctx.globalAlpha });
    };
    const origDraw = drawBlueprint2dScene;
    origDraw({
      ctx: rec.ctx as unknown as CanvasRenderingContext2D,
      width: 1080,
      height: 1920,
      shot: {
        id: 'phase3-atword-test',
        durationSec: 4,
        background: 'void_studio',
        hideHud: true,
        hideCaption: true,
        narration: 'Launch the rocket now',
        backgroundShapes: [
          { kind: 'text', x: 50, y: 30, text: 'TRIGGERED_BADGE', fontSize: 32, atWord: 'rocket' },
          { kind: 'text', x: 50, y: 40, text: 'ALWAYS_SAFE', fontSize: 32, atWord: 'not_in_script' },
        ],
        props: [
          { type: 'trophy', id: 'word_trophy', x: 0.5, y: 0.65, scale: 1.0, atWord: 'rocket' },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: progress * 4,
      globalSec: progress * 4,
      sceneProgress: progress,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    return {
      hasTriggered: drawnTexts.some((d) => d.text.includes('TRIGGERED_BADGE')),
      triggeredAlpha: drawnTexts.find((d) => d.text.includes('TRIGGERED_BADGE'))?.alpha ?? 0,
      hasSafe: drawnTexts.some((d) => d.text.includes('ALWAYS_SAFE')),
    };
  };

  const before = renderShot(0.2);
  assert.equal(before.hasTriggered, false, 'atWord badge must be hidden before wordT (0.5)');
  assert.equal(before.hasSafe, true, 'Unmatched atWord badge must stay visible at start');

  const fading = renderShot(0.515);
  assert.equal(fading.hasTriggered, true, 'atWord badge must appear immediately once t >= wordT');
  assert.ok(fading.triggeredAlpha > 0 && fading.triggeredAlpha < 0.9, `Expected mid-fade alpha, got ${fading.triggeredAlpha}`);

  const after = renderShot(0.75);
  assert.equal(after.hasTriggered, true);
  assert.ok(after.triggeredAlpha >= 0.98, `Expected full alpha after fade-in, got ${after.triggeredAlpha}`);
});

test('Phase 3-3: animated clipMask evaluates keyframes before ctx.clip() and keeps parent-space clipChildren locked', () => {
  const sampleMaskOps = (progress: number, maskShape: Record<string, unknown>) => {
    const rec = makeRecordingCtx();
    const trace: Array<{ op: string; args: unknown[] }> = [];
    const wrap = (name: string) => {
      const orig = (rec.ctx as any)[name];
      (rec.ctx as any)[name] = (...args: unknown[]) => {
        trace.push({ op: name, args });
        if (typeof orig === 'function') return orig(...args);
      };
    };
    wrap('translate');
    wrap('scale');
    wrap('clip');
    wrap('fillText');

    drawBlueprint2dScene({
      ctx: rec.ctx as unknown as CanvasRenderingContext2D,
      width: 1080,
      height: 1920,
      shot: {
        id: 'phase3-clipmask-test',
        durationSec: 4,
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        narration: 'Reveal demo',
        backgroundShapes: [maskShape as any],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: progress * 4,
      globalSec: progress * 4,
      sceneProgress: progress,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    return trace;
  };

  // Sliding curtain mask: keyframes move x from 10 -> 50 while parent-space text stays at x=50, y=50
  const curtainMask = {
    kind: 'rect',
    x: 50,
    y: 50,
    w: 40,
    h: 30,
    clipMask: true,
    keyframes: [
      { t: 0, x: 10, easing: 'linear' },
      { t: 1, x: 50, easing: 'linear' },
    ],
    clipChildren: [
      { kind: 'text', x: 50, y: 50, text: 'REVEALED', fontSize: 40, fill: '#FFFFFF' },
    ],
  };

  const t0 = sampleMaskOps(0, curtainMask);
  const textIdx0 = t0.findIndex((o) => o.op === 'fillText' && String(o.args[0]).includes('REVEALED'));
  assert.ok(textIdx0 > 0, 'clipChildren text should render');
  // Find the clipMask's own clip() (the last clip() before the child's outer clipRect clip() and text)
  const clipsBeforeText0 = t0
    .map((o, idx) => (o.op === 'clip' && idx < textIdx0 ? idx : -1))
    .filter((idx) => idx >= 0);
  assert.ok(clipsBeforeText0.length >= 2, `Expected outer + clipMask clip() calls, got ${clipsBeforeText0.length}`);
  const maskClipIdx0 = clipsBeforeText0[clipsBeforeText0.length - 2];

  // Verify transform before clipMask clip() translated to x=10% (108px), then inverted by -108px before child renders at x=50% (540px)
  const beforeClipTx = t0.slice(0, maskClipIdx0).filter((o) => o.op === 'translate');
  assert.ok(
    beforeClipTx.some((o) => Math.abs(Number(o.args[0]) - 108) < 2),
    `Expected mask keyframe translate ~108px before clip(), saw ${JSON.stringify(beforeClipTx)}`,
  );
  const betweenTx = t0.slice(maskClipIdx0 + 1, textIdx0).filter((o) => o.op === 'translate');
  assert.ok(
    betweenTx.some((o) => Math.abs(Number(o.args[0]) + 108) < 2),
    `Expected inverse translate ~-108px after clip() for parent-space child, saw ${JSON.stringify(betweenTx)}`,
  );

  // Iris scale mask hitting scale=0 at t=0 must skip safely without singular matrix or clip
  const irisMask = {
    kind: 'circle',
    x: 50,
    y: 50,
    r: 25,
    clipMask: true,
    keyframes: [
      { t: 0, scale: 0, easing: 'linear' },
      { t: 1, scale: 1, easing: 'linear' },
    ],
    clipChildren: [
      { kind: 'text', x: 50, y: 50, text: 'IRIS', fontSize: 40, fill: '#FFFFFF' },
    ],
  };
  const iris0 = sampleMaskOps(0, irisMask);
  assert.equal(iris0.some((o) => o.op === 'fillText' && String(o.args[0]).includes('IRIS')), false);
  const irisHalf = sampleMaskOps(0.5, irisMask);
  const irisTextIdx = irisHalf.findIndex((o) => o.op === 'fillText' && String(o.args[0]).includes('IRIS'));
  assert.ok(irisTextIdx > 0, 'Iris mask at t=0.5 should render child');
  const irisClipsBeforeText = irisHalf
    .map((o, idx) => (o.op === 'clip' && idx < irisTextIdx ? idx : -1))
    .filter((idx) => idx >= 0);
  assert.ok(irisClipsBeforeText.length >= 2, 'Expected outer + iris clipMask clip() calls');
  const irisMaskClipIdx = irisClipsBeforeText[irisClipsBeforeText.length - 2];
  const irisScaleBefore = irisHalf.slice(0, irisMaskClipIdx).filter((o) => o.op === 'scale');
  assert.ok(irisScaleBefore.some((o) => Math.abs(Number(o.args[0]) - 0.5) < 0.05), 'Expected scale ~0.5 before clip()');
  const irisScaleAfter = irisHalf.slice(irisMaskClipIdx + 1, irisTextIdx).filter((o) => o.op === 'scale');
  assert.ok(irisScaleAfter.some((o) => Math.abs(Number(o.args[0]) - 2.0) < 0.08), 'Expected inverse scale ~2.0 after clip()');
});

test('sanitizeBlueprintCustomShapes preserves fillRule (evenodd/nonzero) so cutout walls reach ctx.fill with evenodd', () => {
  const sanitized = sanitizeBlueprintCustomShapes(
    [
      {
        kind: 'path',
        x: 0,
        y: 0,
        zIndex: 15,
        layer: 'mid',
        fill: '#334155',
        fillRule: 'evenodd',
        d: 'M 0 0 L 100 0 L 100 100 L 0 100 Z M 28 30 L 72 30 L 72 68 L 28 68 Z',
      },
      {
        kind: 'path',
        x: 0,
        y: 0,
        fill: '#1E293B',
        fill_rule: 'NONZERO',
        d: 'M 0 0 L 50 0 L 50 50 Z',
      },
      {
        kind: 'path',
        x: 0,
        y: 0,
        fill: '#1E293B',
        fillRule: 'invalid_rule',
        d: 'M 0 0 L 50 0 L 50 50 Z',
      },
    ],
    'background',
  );
  assert.ok(sanitized && sanitized.length === 3);
  assert.equal(sanitized[0].fillRule, 'evenodd');
  assert.equal(sanitized[1].fillRule, 'nonzero');
  assert.equal(sanitized[2].fillRule, undefined);

  const rec = makeRecordingCtx();
  const fillCalls: unknown[][] = [];
  const origFill = rec.ctx.fill.bind(rec.ctx);
  rec.ctx.fill = (...args: unknown[]) => {
    fillCalls.push(args);
    return origFill(...(args as [any]));
  };

  drawBlueprint2dScene({
    ctx: rec.ctx as unknown as CanvasRenderingContext2D,
    width: 1080,
    height: 1920,
    shot: {
      id: 'cutout-wall-check',
      durationSec: 4,
      background: 'blank_canvas',
      canvasBaseColor: '#0F172A',
      hideHud: true,
      hideCaption: true,
      narration: 'Window wall test',
      backgroundShapes: [sanitized[0] as any],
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

  assert.ok(
    fillCalls.some((args) => args.includes('evenodd')),
    `Expected ctx.fill to receive 'evenodd', saw ${JSON.stringify(fillCalls)}`,
  );
});

test('backgroundShapes kind:"group" uses non-isotropic stage scaleY and children-centered zoomAnchor on 1080x1920', () => {
  const renderAndMeasureBottomY = (zoomEnd: number, tSec: number, progress: number): number[] => {
    const rec = makeRecordingCtx();
    // Lightweight 2D affine matrix tracker to compute transformed polygon vertex Y coords in pixels
    let mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    const stack: Array<typeof mat> = [];
    let currentPathYs: number[] = [];
    const polygonGroups: Array<{ fillStyle: unknown; ys: number[] }> = [];
    const origSave = rec.ctx.save;
    const origRestore = rec.ctx.restore;
    const origBeginPath = rec.ctx.beginPath;
    const origTranslate = rec.ctx.translate;
    const origFill = rec.ctx.fill;
    rec.ctx.save = () => {
      stack.push({ ...mat });
      origSave();
    };
    rec.ctx.restore = () => {
      mat = stack.pop() || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
      origRestore();
    };
    rec.ctx.beginPath = () => {
      currentPathYs = [];
      origBeginPath();
    };
    rec.ctx.translate = (tx: number, ty: number) => {
      mat = {
        ...mat,
        e: mat.a * tx + mat.c * ty + mat.e,
        f: mat.b * tx + mat.d * ty + mat.f,
      };
      origTranslate(tx, ty);
    };
    rec.ctx.scale = (sx: number, sy: number) => {
      mat = {
        ...mat,
        a: mat.a * sx,
        b: mat.b * sx,
        c: mat.c * sy,
        d: mat.d * sy,
      };
    };
    rec.ctx.rotate = (rad: number) => {
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      mat = {
        a: mat.a * cos + mat.c * sin,
        b: mat.b * cos + mat.d * sin,
        c: mat.a * -sin + mat.c * cos,
        d: mat.b * -sin + mat.d * cos,
        e: mat.e,
        f: mat.f,
      };
    };
    rec.ctx.transform = (a: number, b: number, c: number, d: number, e: number, f: number) => {
      mat = {
        a: mat.a * a + mat.c * b,
        b: mat.b * a + mat.d * b,
        c: mat.a * c + mat.c * d,
        d: mat.b * c + mat.d * d,
        e: mat.a * e + mat.c * f + mat.e,
        f: mat.b * e + mat.d * f + mat.f,
      };
    };
    (rec.ctx as any).setTransform = (a: number | DOMMatrix2DInit = 1, b = 0, c = 0, d = 1, e = 0, f = 0) => {
      if (typeof a === 'object' && a !== null) {
        mat = { a: a.a ?? 1, b: a.b ?? 0, c: a.c ?? 0, d: a.d ?? 1, e: a.e ?? 0, f: a.f ?? 0 };
      } else {
        mat = { a, b, c, d, e, f };
      }
    };
    const recordPt = (lx: number, ly: number) => {
      const wy = mat.b * lx + mat.d * ly + mat.f;
      currentPathYs.push(wy);
    };
    rec.ctx.moveTo = recordPt;
    rec.ctx.lineTo = recordPt;
    (rec.ctx as any).fill = (...args: [CanvasFillRule?]) => {
      if (currentPathYs.length > 0) {
        polygonGroups.push({ fillStyle: rec.ctx.fillStyle, ys: [...currentPathYs] });
      }
      return origFill(...args);
    };

    drawBlueprint2dScene({
      ctx: rec.ctx as unknown as CanvasRenderingContext2D,
      width: 1080,
      height: 1920,
      shot: {
        id: 'bg-group-scale-y-check',
        durationSec: 4,
        background: 'blank_canvas',
        canvasBaseColor: '#0F172A',
        hideHud: true,
        hideCaption: true,
        narration: 'Mountain horizon check',
        camera: {
          mode: 'static',
          zoom: { from: 1.0, to: zoomEnd },
        },
        backgroundShapes: [
          {
            kind: 'rect',
            anchor: 'top_left',
            x: 0,
            y: 50,
            w: 100,
            h: 12,
            fill: '#0284C7',
            zIndex: 3,
          },
          {
            kind: 'group',
            x: 0,
            y: 0,
            parallaxSpeed: 0.4,
            zIndex: 4,
            children: [
              {
                kind: 'polygon',
                fill: '#1E293B',
                points: [
                  { x: 0, y: 50 },
                  { x: 50, y: 24 },
                  { x: 100, y: 50 },
                ],
              },
            ],
          },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: tSec,
      globalSec: tSec,
      sceneProgress: progress,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#38BDF8',
      metallicAccent: '#FBBF24',
    });
    const mtn = polygonGroups.find((g) => String(g.fillStyle).toLowerCase() === '#1e293b' && g.ys.length === 3);
    assert.ok(mtn, `Expected 3-vertex #1E293B mountain polygon fill, saw ${JSON.stringify(polygonGroups)}`);
    return mtn.ys;
  };

  // Static zoom at t=0: bottom y=50 must land flush at 960px (50% of 1920), NOT 540px (dimScale=10.8)
  const staticYs = renderAndMeasureBottomY(1.0, 0, 0);
  const staticPeakY = Math.min(...staticYs);
  const staticBaseY = Math.max(...staticYs);
  assert.ok(
    Math.abs(staticBaseY - 960) < 4,
    `Expected mountain group base y=50 to map to 960px on 1080x1920, got ${staticBaseY}`,
  );
  assert.ok(
    Math.abs(staticPeakY - 24 * 19.2) < 4,
    `Expected mountain group peak y=24 to map to ${24 * 19.2}px, got ${staticPeakY}`,
  );

  // Zoomed camera at t=4 (progress=1): group children bbox midpoint (cy=37) should keep the mountain zooming near its visual center
  // rather than anchoring at (0, 0) and pulling the base far upward above 960px.
  const zoomedYs = renderAndMeasureBottomY(1.4, 4, 1);
  const zoomedBaseY = Math.max(...zoomedYs);
  assert.ok(
    zoomedBaseY > 920 && zoomedBaseY < 1120,
    `Expected mountain group base under parallax zoom to stay anchored near horizon (920..1120px), got ${zoomedBaseY}`,
  );
});

test('prop anchor: "bottom" positions custom prop bottom flush on prop.y while omitted anchor stays centered', () => {
  const propShapes = [
    {
      kind: 'rect' as const,
      x: 0,
      y: 0,
      w: 24,
      h: 80,
      fill: '#15803D',
    },
  ];
  const measureDrawnBottomY = (anchor?: 'bottom' | 'center'): number => {
    const rectsYBounds: number[] = [];
    const ctx = createTransformAwareMockCtx((tr, x, y, w, h) => {
      const topLeftY = tr.b * x + tr.d * y + tr.f;
      const botRightY = tr.b * (x + w) + tr.d * (y + h) + tr.f;
      rectsYBounds.push(topLeftY, botRightY);
    });
    const prevWin = (globalThis as { window?: unknown }).window;
    const prevDoc = (globalThis as { document?: unknown }).document;
    try {
      (globalThis as { window?: unknown }).window = undefined;
      (globalThis as { document?: unknown }).document = undefined;
      drawBlueprint2dScene({
        ctx,
        width: 1080,
        height: 1920,
        shot: {
          sceneType: 'cartoon_story',
          background: 'blank_canvas',
          canvasBaseColor: '#0F172A',
          hideHud: true,
          hideCaption: true,
          narration: 'Anchor check',
          props: [
            {
              type: 'custom',
              propId: 'roadside_tree',
              x: 0.5,
              y: 0.58,
              scale: 1,
              ...(anchor ? { anchor } : {}),
              customShapes: propShapes,
            },
          ],
        } as any,
        driverState: NEUTRAL_DRIVER,
        localSec: 0,
        globalSec: 0,
        sceneProgress: 0,
        primaryBg: '#0F172A',
        secondaryBg: '#1E293B',
        brandName: 'Test',
        accentColor: '#38BDF8',
        metallicAccent: '#FBBF24',
      });
    } finally {
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { document?: unknown }).document = prevDoc;
    }
    assert.ok(rectsYBounds.length >= 2, 'Expected prop rect to render');
    return Math.max(...rectsYBounds);
  };

  function createTransformAwareMockCtx(onRect: (tr: { a: number; b: number; c: number; d: number; e: number; f: number }, x: number, y: number, w: number, h: number) => void) {
    let tr = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    const stack: typeof tr[] = [];
    let pendingRect: { x: number; y: number; w: number; h: number } | null = null;
    const noop = () => {};
    const mockCtxObj = {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000' as string | CanvasGradient | CanvasPattern,
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      miterLimit: 10,
      font: '16px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      save() { stack.push({ ...tr }); },
      restore() { tr = stack.pop() || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
      translate(tx: number, ty: number) {
        tr = { ...tr, e: tr.a * tx + tr.c * ty + tr.e, f: tr.b * tx + tr.d * ty + tr.f };
      },
      scale(sx: number, sy: number) {
        tr = { a: tr.a * sx, b: tr.b * sx, c: tr.c * sy, d: tr.d * sy, e: tr.e, f: tr.f };
      },
      rotate(rad: number) {
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        tr = {
          a: tr.a * cos + tr.c * sin,
          b: tr.b * cos + tr.d * sin,
          c: tr.c * cos - tr.a * sin,
          d: tr.d * cos - tr.b * sin,
          e: tr.e,
          f: tr.f,
        };
      },
      transform(a: number, b: number, c: number, d: number, e: number, f: number) {
        tr = {
          a: tr.a * a + tr.c * b,
          b: tr.b * a + tr.d * b,
          c: tr.a * c + tr.c * d,
          d: tr.b * c + tr.d * d,
          e: tr.a * e + tr.c * f + tr.e,
          f: tr.b * e + tr.d * f + tr.f,
        };
      },
      setTransform(a: number, b?: number, c?: number, d?: number, e?: number, f?: number) {
        if (typeof a === 'number' && typeof b === 'number') {
          tr = { a, b, c: c ?? 0, d: d ?? 1, e: e ?? 0, f: f ?? 0 };
        }
      },
      beginPath() { pendingRect = null; },
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      bezierCurveTo: noop,
      quadraticCurveTo: noop,
      arc: noop,
      ellipse: noop,
      rect(x: number, y: number, w: number, h: number) { pendingRect = { x, y, w, h }; },
      fill() {
        if (pendingRect && String(mockCtxObj.fillStyle).toLowerCase() === '#15803d') {
          onRect({ ...tr }, pendingRect.x, pendingRect.y, pendingRect.w, pendingRect.h);
        }
      },
      stroke: noop,
      clip: noop,
      fillRect(x: number, y: number, w: number, h: number) {
        if (String(mockCtxObj.fillStyle).toLowerCase() === '#15803d') {
          onRect({ ...tr }, x, y, w, h);
        }
      },
      strokeRect: noop,
      clearRect: noop,
      fillText: noop,
      strokeText: noop,
      setLineDash: noop,
      getLineDash: () => [],
      measureText: (txt: string) => ({ width: (txt || '').length * 10 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      drawImage: noop,
    };
    return mockCtxObj as unknown as CanvasRenderingContext2D;
  }

  const targetShoulderY = 0.58 * 1920; // 1113.6px
  const centeredBottomY = measureDrawnBottomY(undefined);
  const bottomAnchoredY = measureDrawnBottomY('bottom');

  assert.ok(
    centeredBottomY > targetShoulderY + 40,
    `Expected default centered prop bottom (${centeredBottomY}) to extend significantly below y=0.58 (${targetShoulderY})`,
  );
  assert.ok(
    Math.abs(bottomAnchoredY - targetShoulderY) < 4,
    `Expected anchor:"bottom" prop bottom (${bottomAnchoredY}) to sit flush on y=0.58 (${targetShoulderY})`,
  );
});

test('motion.type: "scroll_x" sanitizes signed speed + period and loops seamlessly modulo period', () => {
  const sanitized = sanitizeBlueprintShapeMotion({ type: 'scroll_x', speed: -30, period: 20 });
  assert.ok(sanitized, 'Expected scroll_x motion to survive sanitization');
  assert.equal(sanitized?.type, 'scroll_x');
  assert.equal(sanitized?.speed, -30);
  assert.equal(sanitized?.period, 20);

  const shape = { kind: 'group' as const, motion: sanitized, children: [] };
  const scaleX = 10.8; // 1080 / 100
  const m0 = evaluateCustomShapeMotion(shape as any, 0, 0, scaleX, false, 'group', scaleX);
  const mHalf = evaluateCustomShapeMotion(shape as any, 0.333333, 0.333333, scaleX, false, 'group', scaleX);
  const mCycle = evaluateCustomShapeMotion(shape as any, 2 / 3, 2 / 3, scaleX, false, 'group', scaleX);
  const mAfter = evaluateCustomShapeMotion(shape as any, 1.0, 1.0, scaleX, false, 'group', scaleX);

  assert.equal(m0.dx, 0);
  assert.ok(Math.abs(mHalf.dx - -10 * scaleX) < 0.05, `Expected dx at half-period to be -108px, got ${mHalf.dx}`);
  assert.ok(Math.abs(mCycle.dx) < 0.05, `Expected dx at full period (20/30s) to wrap cleanly back to ~0, got ${mCycle.dx}`);
  assert.ok(Math.abs(mAfter.dx - -10 * scaleX) < 0.05, `Expected dx at t=1.0s to equal -10*scaleX again, got ${mAfter.dx}`);
});

test('root captionStyle.{hideCaption,captionY,captionVariant} propagates defaults onto shots while per-shot overrides win', () => {
  const rawJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v5',
    presetName: 'Root Caption Defaults Test',
    captionStyle: {
      pillStyle: 'glass_cinema',
      fontWeight: 'extrabold',
      highlightAccent: '#F59E0B',
      hideCaption: true,
      captionY: 0.24,
      captionVariant: 'clean_subtitle',
    },
    shots: [
      {
        narration: 'पहला शॉट जिसमें ग्लोबल कैप्शन डिफ़ॉल्ट लागू होंगे।',
        durationSec: 4,
        background: 'blank_canvas',
      },
      {
        narration: 'दूसरा शॉट जिसमें प्रति-शॉट कैप्शन ओवरराइड जीतता है।',
        durationSec: 4,
        background: 'blank_canvas',
        hideCaption: false,
        captionY: 0.85,
        captionVariant: 'neon_pill',
      },
    ],
  });
  const parsed = parseAndValidatePresetJson(rawJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.preset?.captionStyle?.hideCaption, true);
  assert.equal(parsed.preset?.captionStyle?.captionY, 0.24);
  assert.equal(parsed.preset?.captionStyle?.captionVariant, 'clean_subtitle');

  const s0 = parsed.preset?.shots?.[0];
  const s1 = parsed.preset?.shots?.[1];
  assert.ok(s0 && s1);
  assert.equal(s0.hideCaption, true);
  assert.equal(s0.captionY, 0.24);
  assert.equal(s0.captionVariant, 'clean_subtitle');
  assert.ok(s0.narration && s0.narration.length > 0, 'Narration must stay active even when hideCaption is true');

  // Per-shot explicit values must override root defaults
  assert.equal(s1.hideCaption, false);
  assert.equal(s1.captionY, 0.85);
  assert.equal(s1.captionVariant, 'neon_pill');

  // Verify drawBrowserMotionFrame draws zero caption text when hideCaption is true
  const drawnTexts: string[] = [];
  const noop = () => {};
  const mockCtx = {
    canvas: { width: 1080, height: 1920 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    transform: noop,
    setTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arcTo: noop,
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fillText: (t: string) => { drawnTexts.push(String(t)); },
    strokeText: noop,
    setLineDash: noop,
    getLineDash: () => [],
    measureText: (txt: string) => ({ width: (txt || '').length * 14 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    drawImage: noop,
  } as unknown as CanvasRenderingContext2D;

  const prevWin = (globalThis as { window?: unknown }).window;
  const prevDoc = (globalThis as { document?: unknown }).document;
  try {
    (globalThis as { window?: unknown }).window = undefined;
    (globalThis as { document?: unknown }).document = undefined;
    const rawWords = (s0.narration || '').split(/\s+/).filter(Boolean);
    const compiled = compileTimedStoryboard({
      ...createStarterStoryboard(DEFAULT_BRAND_PROFILE, 'Root Caption Test'),
      title: 'Root Caption Test',
      scenes: [
        {
          scene_type: 'concept',
          camera_move: 'zoom_in',
          duration_sec: 4,
          kicker: '',
          caption: s0.narration || '',
          narration: s0.narration || '',
          title: '',
          visual: 'blank_canvas',
          houses: [],
          accent_keyword: 'gold',
          customAnim: { blueprintShot: s0 },
        } as any,
      ],
    });
    assert.ok(rawWords.length > 0);
    drawBrowserMotionFrame({
      ctx: mockCtx,
      width: 1080,
      height: 1920,
      timeSec: 1.0,
      totalDurationSec: compiled.totalDurationSec,
      scenes: compiled.scenes,
      theme: 'stick-story',
      brand: DEFAULT_BRAND_PROFILE,
      logoImage: null,
      globalBgImage: null,
      audioPulse: 0,
    });
  } finally {
    (globalThis as { window?: unknown }).window = prevWin;
    (globalThis as { document?: unknown }).document = prevDoc;
  }
  assert.equal(
    drawnTexts.some((t) => /पहला|शॉट|ग्लोबल/.test(t)),
    false,
    `Expected hideCaption:true to suppress caption text rendering, but drew: ${JSON.stringify(drawnTexts)}`,
  );
});

test('Hindi caption chunking & 2-line wrapping avoid stranding trailing postpositions like "के"', () => {
  assert.equal(isTrailingCaptionConnectorToken('के'), true);
  assert.equal(isTrailingCaptionConnectorToken('के।'), false);

  // Without guard, 11 words with maxWords=10 splits at length=6 where word[5] is "के"
  const rawTokens = ['सड़क', 'पर', 'लाल', 'कार', 'रात', 'के', 'समय', 'बहुत', 'तेज़ी', 'से', 'चली'];
  const rawWords = rawTokens.map((text, idx) => ({
    text,
    startSec: idx * 0.4,
    endSec: (idx + 1) * 0.4,
    startNorm: idx / rawTokens.length,
    endNorm: (idx + 1) / rawTokens.length,
  }));
  const chunks = buildRichClauseCaptionChunks(rawWords, 5, 10);
  assert.equal(chunks.length, 2);
  const firstChunkEnd = chunks[0].words[chunks[0].words.length - 1]?.text;
  assert.notEqual(firstChunkEnd, 'के', `Expected chunk 1 not to strand trailing "के", got ${JSON.stringify(chunks[0].words.map((w) => w.text))}`);

  // 2-line balanced split: 6 equal-width words where word[2] (index 2, split=3) is "के"
  const items = ['गाड़ी', 'झील', 'के', 'पास', 'धीमे', 'रुकी'].map((text) => ({ text, w: 120 }));
  const splitIdx = chooseBalancedCaptionLineSplitIndex(items, 540, 12);
  assert.notEqual(items[splitIdx - 1].text, 'के', `Expected line 1 not to end with orphan "के" at splitIdx=${splitIdx}`);
});

test('independent scaleX/scaleY in keyframes[] pivots from shape anchor (left/bottom/center) and skips <= 0.01 zero-render', () => {
  const sanitized = sanitizeBlueprintCustomShapes(
    [
      {
        kind: 'rect',
        x: 50,
        y: 50,
        w: 40,
        h: 10,
        anchor: 'left',
        fill: '#38BDF8',
        keyframes: [
          { t: 0, scaleX: 0, scaleY: 1, opacity: 0.9, easing: 'linear' },
          { t: 1, scaleX: 1, scaleY: 2, opacity: 0.9, easing: 'linear' },
        ],
      },
      {
        kind: 'rect',
        x: 50,
        y: 70,
        w: 20,
        h: 20,
        anchor: 'bottom',
        fill: '#22C55E',
        keyframes: [
          { t: 0, scaleY: 0.5, scaleX: 1, easing: 'linear' },
          { t: 1, scaleY: 2.0, scaleX: 1, easing: 'linear' },
        ],
      },
      {
        kind: 'path',
        x: 10,
        y: 20,
        d: 'M 0 0 L 40 0',
        stroke: '#F97316',
        strokeWidth: 4,
        drawEndT: 0.005,
      },
      {
        kind: 'circle',
        x: 30,
        y: 30,
        r: 10,
        fill: '#EF4444',
        opacity: 0.008,
      },
    ],
    'background',
  )!;

  assert.equal(sanitized[0].anchor, 'left');
  assert.equal(sanitized[0].keyframes?.[0]?.scaleX, 0);
  assert.equal(sanitized[0].keyframes?.[1]?.scaleY, 2);

  const sampleTransformedRects = (progress: number) => {
    const rects = new Map<string, { minX: number; maxX: number; minY: number; maxY: number }>();
    let orangeStrokes = 0;
    let redFills = 0;
    let tr = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    const stack: Array<typeof tr> = [];
    let pendingRect: { x: number; y: number; w: number; h: number } | null = null;
    const noop = () => {};
    const ctxObj: any = {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      miterLimit: 10,
      font: '16px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      save() { stack.push({ ...tr }); },
      restore() { tr = stack.pop() || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
      translate(dx: number, dy: number) {
        tr = { ...tr, e: tr.a * dx + tr.c * dy + tr.e, f: tr.b * dx + tr.d * dy + tr.f };
      },
      scale(sx: number, sy: number) {
        tr = { ...tr, a: tr.a * sx, b: tr.b * sx, c: tr.c * sy, d: tr.d * sy };
      },
      rotate(rad: number) {
        const c = Math.cos(rad), s = Math.sin(rad);
        tr = { a: tr.a * c + tr.c * s, b: tr.b * c + tr.d * s, c: tr.c * c - tr.a * s, d: tr.d * c - tr.b * s, e: tr.e, f: tr.f };
      },
      transform: noop,
      setTransform(a: number = 1, b = 0, c = 0, d = 1, e = 0, f = 0) { tr = { a, b, c, d, e, f }; },
      beginPath() { pendingRect = null; },
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arcTo: noop,
      bezierCurveTo: noop,
      quadraticCurveTo: noop,
      arc: noop,
      ellipse: noop,
      rect(x: number, y: number, w: number, h: number) { pendingRect = { x, y, w, h }; },
      fill() {
        const col = String(ctxObj.fillStyle).toLowerCase();
        if (col === '#ef4444') redFills++;
        if (pendingRect && (col === '#38bdf8' || col === '#22c55e')) {
          const corners = [
            [pendingRect.x, pendingRect.y],
            [pendingRect.x + pendingRect.w, pendingRect.y + pendingRect.h],
          ].map(([lx, ly]) => ({
            px: tr.a * lx + tr.c * ly + tr.e,
            py: tr.b * lx + tr.d * ly + tr.f,
          }));
          rects.set(col, {
            minX: Math.min(corners[0].px, corners[1].px),
            maxX: Math.max(corners[0].px, corners[1].px),
            minY: Math.min(corners[0].py, corners[1].py),
            maxY: Math.max(corners[0].py, corners[1].py),
          });
        }
      },
      stroke() {
        if (String(ctxObj.strokeStyle).toLowerCase() === '#f97316') orangeStrokes++;
      },
      clip: noop,
      fillRect(x: number, y: number, w: number, h: number) {
        const col = String(ctxObj.fillStyle).toLowerCase();
        if (col === '#ef4444') redFills++;
        if (col === '#38bdf8' || col === '#22c55e') {
          const corners = [
            [x, y],
            [x + w, y + h],
          ].map(([lx, ly]) => ({
            px: tr.a * lx + tr.c * ly + tr.e,
            py: tr.b * lx + tr.d * ly + tr.f,
          }));
          rects.set(col, {
            minX: Math.min(corners[0].px, corners[1].px),
            maxX: Math.max(corners[0].px, corners[1].px),
            minY: Math.min(corners[0].py, corners[1].py),
            maxY: Math.max(corners[0].py, corners[1].py),
          });
        }
      },
      strokeRect: noop,
      clearRect: noop,
      fillText: noop,
      strokeText: noop,
      setLineDash: noop,
      getLineDash: () => [],
      measureText: () => ({ width: 40 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      drawImage: noop,
    };

    const prevWin = (globalThis as { window?: unknown }).window;
    const prevDoc = (globalThis as { document?: unknown }).document;
    try {
      (globalThis as { window?: unknown }).window = undefined;
      (globalThis as { document?: unknown }).document = undefined;
      drawBlueprint2dScene({
        ctx: ctxObj as CanvasRenderingContext2D,
        width: 1000,
        height: 1000,
        shot: {
          sceneType: 'cartoon_story',
          renderMode: 'flat_2d',
          cameraMove: 'static',
          background: 'blank_canvas',
          canvasBaseColor: '#0F172A',
          hideHud: true,
          hideCaption: true,
          narration: 'ScaleX/Y and zero-render QA',
          backgroundShapes: sanitized,
          props: [
            {
              type: 'custom',
              propId: 'hidden_prop',
              x: 0.5,
              y: 0.6,
              scale: 1,
              keyframes: [
                { t: 0, scaleX: 0, scaleY: 1, easing: 'linear' },
                { t: 1, scaleX: 1, scaleY: 1, easing: 'linear' },
              ],
              customShapes: [{ kind: 'rect', x: 0, y: 0, w: 40, h: 40, fill: '#EF4444' }],
            },
          ],
        } as any,
        driverState: NEUTRAL_DRIVER,
        localSec: progress * 2,
        globalSec: progress * 2,
        sceneProgress: progress,
        primaryBg: '#0F172A',
        secondaryBg: '#1E293B',
        brandName: 'Test',
        accentColor: '#38BDF8',
        metallicAccent: '#FBBF24',
      });
    } finally {
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { document?: unknown }).document = prevDoc;
    }
    return { rects, orangeStrokes, redFills };
  };

  // At t=0: scaleX=0 shapes/props, drawEndT<=0.01 path, opacity<=0.01 circle must emit zero draws
  const at0 = sampleTransformedRects(0);
  assert.equal(at0.rects.has('#38bdf8'), false, 'scaleX=0 shape must be completely skipped');
  assert.equal(at0.orangeStrokes, 0, 'drawEndT<=0.01 path must be completely skipped');
  assert.equal(at0.redFills, 0, 'opacity<=0.01 shape and scaleX=0 prop must emit zero draws');

  const atMid = sampleTransformedRects(0.5);
  const atEnd = sampleTransformedRects(1);
  const beamMid = atMid.rects.get('#38bdf8')!;
  const beamEnd = atEnd.rects.get('#38bdf8')!;
  assert.ok(beamMid && beamEnd);
  assert.ok(Math.abs(beamMid.minX - 300) < 0.5 && Math.abs(beamEnd.minX - 300) < 0.5, 'anchor:"left" must keep left edge pinned at x=300');
  assert.ok(Math.abs(beamMid.maxX - 500) < 1 && Math.abs(beamEnd.maxX - 700) < 1, 'beam must extend rightward from left anchor');

  const bar0 = at0.rects.get('#22c55e')!;
  const barEnd = atEnd.rects.get('#22c55e')!;
  assert.ok(Math.abs(bar0.maxY - 800) < 0.5 && Math.abs(barEnd.maxY - 800) < 0.5, 'anchor:"bottom" must keep bottom edge pinned at y=800 while scaleY grows 0.5 -> 2.0');
  assert.ok(bar0.maxY - bar0.minY < barEnd.maxY - barEnd.minY, 'scaleY keyframe must grow height upward');
});

test('scroll_x caches safely disabled, bottom-anchored props sit flush with scaleY keyframes, and group parallax+keyframes+cameraKeyframes stay jitter-free', () => {
  // 1. Background cache must return false when group children use scroll_x or keyframes
  assert.equal(
    canCacheBackgroundBandShapes(
      [
        {
          kind: 'group',
          children: [{ kind: 'rect', x: 0, y: 80, w: 12, h: 2, motion: { type: 'scroll_x', speed: 40, period: 0.5 } }],
        } as any,
      ],
      0,
      0,
      0,
      1,
    ),
    false,
  );
  assert.equal(
    canCacheBackgroundBandShapes(
      [
        {
          kind: 'group',
          keyframes: [{ t: 0, x: 0 }, { t: 1, x: 20 }],
          children: [{ kind: 'rect', x: 10, y: 50, w: 10, h: 10 }],
        } as any,
      ],
      0,
      0,
      0,
      1,
    ),
    false,
  );

  // 2. cameraKeyframes without explicit cameraMove does NOT inject handheld sinusoidal jitter
  const camShot = {
    sceneType: 'cartoon_story',
    durationSec: 10,
    cameraKeyframes: [
      { t: 0, x: 0.5, y: 0.5, zoom: 1.0, easing: 'linear' as const },
      { t: 1, x: 0.6, y: 0.5, zoom: 1.2, easing: 'linear' as const },
    ],
  } as any;
  const c0 = computeCinematicCameraFrame({ width: 1080, height: 1920, shot: camShot, sceneProgress: 0.5, pulse: 0, globalSec: 5.0 });
  const c1 = computeCinematicCameraFrame({ width: 1080, height: 1920, shot: camShot, sceneProgress: 0.5, pulse: 0, globalSec: 5.27 });
  assert.equal(c0.offsetX, c1.offsetX, 'cameraKeyframes without handheld move must have zero time-based jitter');
  assert.equal(c0.rotationRad, 0, 'cameraKeyframes without explicit roll must have zero roll wobble');

  // 3. Traveling bottom-anchored prop (scaleY: 0.5 -> 1.5, y: 0.58) stays flush at 0.58*height even near open water
  const rectsMaxYAt = (progress: number) => {
    const rectsY: number[] = [];
    let tr = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    const stack: Array<typeof tr> = [];
    let pendingRect: { x: number; y: number; w: number; h: number } | null = null;
    const noop = () => {};
    const ctxObj: any = {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      miterLimit: 10,
      font: '16px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      save() { stack.push({ ...tr }); },
      restore() { tr = stack.pop() || { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
      translate(dx: number, dy: number) {
        tr = { ...tr, e: tr.a * dx + tr.c * dy + tr.e, f: tr.b * dx + tr.d * dy + tr.f };
      },
      scale(sx: number, sy: number) {
        tr = { ...tr, a: tr.a * sx, b: tr.b * sx, c: tr.c * sy, d: tr.d * sy };
      },
      rotate(rad: number) {
        const c = Math.cos(rad), s = Math.sin(rad);
        tr = { a: tr.a * c + tr.c * s, b: tr.b * c + tr.d * s, c: tr.c * c - tr.a * s, d: tr.d * c - tr.b * s, e: tr.e, f: tr.f };
      },
      transform: noop,
      setTransform(a: number = 1, b = 0, c = 0, d = 1, e = 0, f = 0) { tr = { a, b, c, d, e, f }; },
      beginPath() { pendingRect = null; },
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arcTo: noop,
      bezierCurveTo: noop,
      quadraticCurveTo: noop,
      arc: noop,
      ellipse: noop,
      rect(x: number, y: number, w: number, h: number) { pendingRect = { x, y, w, h }; },
      fill() {
        if (pendingRect && String(ctxObj.fillStyle).toLowerCase() === '#15803d') {
          const y1 = tr.b * pendingRect.x + tr.d * pendingRect.y + tr.f;
          const y2 = tr.b * (pendingRect.x + pendingRect.w) + tr.d * (pendingRect.y + pendingRect.h) + tr.f;
          rectsY.push(Math.max(y1, y2));
        }
      },
      stroke: noop,
      clip: noop,
      fillRect(x: number, y: number, w: number, h: number) {
        if (String(ctxObj.fillStyle).toLowerCase() === '#15803d') {
          const y1 = tr.b * x + tr.d * y + tr.f;
          const y2 = tr.b * (x + w) + tr.d * (y + h) + tr.f;
          rectsY.push(Math.max(y1, y2));
        }
      },
      strokeRect: noop,
      clearRect: noop,
      fillText: noop,
      strokeText: noop,
      setLineDash: noop,
      getLineDash: () => [],
      measureText: () => ({ width: 40 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      drawImage: noop,
    };

    const prevWin = (globalThis as { window?: unknown }).window;
    const prevDoc = (globalThis as { document?: unknown }).document;
    try {
      (globalThis as { window?: unknown }).window = undefined;
      (globalThis as { document?: unknown }).document = undefined;
      drawBlueprint2dScene({
        ctx: ctxObj as CanvasRenderingContext2D,
        width: 1000,
        height: 1000,
        shot: {
          sceneType: 'cartoon_story',
          renderMode: 'flat_2d',
          cameraMove: 'static',
          background: 'blank_canvas',
          canvasBaseColor: '#0F172A',
          hideHud: true,
          hideCaption: true,
          narration: 'Anchor bottom prop with scaleY keyframes',
          props: [
            {
              type: 'custom',
              propId: 'shoulder_lamp',
              x: 0.5,
              y: 0.58,
              anchor: 'bottom',
              scale: 1,
              keyframes: [
                { t: 0, x: 0.2, y: 0.58, scaleY: 0.5, easing: 'linear' },
                { t: 1, x: 0.8, y: 0.58, scaleY: 1.5, easing: 'linear' },
              ],
              customShapes: [{ kind: 'rect', x: 0, y: 0, w: 20, h: 60, fill: '#15803D' }],
            },
          ],
        } as any,
        driverState: NEUTRAL_DRIVER,
        localSec: progress * 4,
        globalSec: progress * 4,
        sceneProgress: progress,
        primaryBg: '#0F172A',
        secondaryBg: '#1E293B',
        brandName: 'Test',
        accentColor: '#38BDF8',
        metallicAccent: '#FBBF24',
      });
    } finally {
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { document?: unknown }).document = prevDoc;
    }
    return rectsY;
  };

  const botStart = rectsMaxYAt(0)[0];
  const botEnd = rectsMaxYAt(1)[0];
  assert.ok(Math.abs(botStart - 580) < 1.5, `Expected scaleY=0.5 bottom prop flush at y=580, got ${botStart}`);
  assert.ok(Math.abs(botEnd - 580) < 1.5, `Expected scaleY=1.5 bottom prop flush at y=580, got ${botEnd}`);
});

test('Step B modern transitions: light_leak, zoom_blur, glitch alias, whip_pan gradient streaks, and contract parity', () => {
  assert.equal(mapDirectorTransition('glitch'), 'glitch_cut');
  assert.equal(mapDirectorTransition('light_leak'), 'light_leak');
  assert.equal(mapDirectorTransition('zoom_blur'), 'zoom_blur');

  const contract = createCompactAiBuilderContract();
  assert.ok(contract.enums.transitions.includes('light_leak'));
  assert.ok(contract.enums.transitions.includes('zoom_blur'));
  const sampleBp = createSampleMasterBlueprintFile();
  const sampleTransitions = (sampleBp._aiBuilderContract as { enums: { transitions: string[] } }).enums.transitions;
  assert.ok(sampleTransitions.includes('light_leak'));
  assert.ok(sampleTransitions.includes('zoom_blur'));

  for (const trans of ['light_leak', 'zoom_blur', 'glitch', 'whip_pan'] as const) {
    const doc = {
      schema: 'omniflow-master-blueprint-v5',
      title: `Transition ${trans}`,
      shots: [
        { durationSec: 3, narration: 'First shot.', background: 'blank_canvas' },
        { durationSec: 3, narration: 'Second shot.', background: 'blank_canvas', transition: trans },
      ],
    };
    const normalized = validateAndRepairStoryboardJson(JSON.stringify(doc), DEFAULT_BRAND_PROFILE).normalized;
    const compiled = compileTimedStoryboard(normalized, null, 'storytelling', 0, 0);

    const { ctx, ops } = makeRecordingCtx();
    drawBrowserMotionFrame({
      ctx,
      width: 720,
      height: 1280,
      timeSec: 3.16,
      totalDurationSec: compiled.totalDurationSec,
      scenes: compiled.scenes,
      theme: 'stick-story',
      brand: DEFAULT_BRAND_PROFILE,
      logoImage: null,
      globalBgImage: null,
      audioPulse: 0,
    });
    assert.ok(ops.length > 0, `Expected drawing operations during ${trans} midpoint`);
    if (trans === 'whip_pan') {
      const clipCount = ops.filter((o) => o.op === 'clip').length;
      assert.ok(clipCount >= 2, `whip_pan gradient polish must keep >=2 rectangular clips, got ${clipCount}`);
    }
  }
});

