import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPropVerticalBoundsByAspectRatio,
  computeDynamicCombatPoseState,
  drawBlueprint2dScene,
  measureCharacterHeadTopOffsetUnits,
  resolveShotDialogueTurnTimeline,
  resolveShotSpeakerAutoFocus,
} from './blueprint2dSceneEngine';
import {
  computeCinematicCameraFrame,
  computeSpeakerAutoFocusAdjustment,
} from './blueprintCinematicFx';
import {
  expandDirectorHorsesAndCrowdOnShot,
  repairAndParseBlueprintJson,
  synthesizeParametricCharacterViews,
  synthesizeParametricPropShapes,
} from './parametricSynthesisEngine';
import { compositeDualFrameCrossDissolve } from './motionThemes';
import type {
  BlueprintCharacterSpec,
  BlueprintCustomShape,
  BlueprintPropSpec,
  BlueprintShotSpec,
} from './mp4DirectorService';

const testBaseDriver = {
  mouthOpenness: 0.25,
  viseme: 'aa' as const,
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0.2,
  gestureBoost: 0,
  impactBoost: 0,
  customOverlayDraws: [],
};

const testScenePalette = {
  primaryBg: '#0F172A',
  secondaryBg: '#1E293B',
  accentColor: '#F59E0B',
  metallicAccent: '#FDE68A',
};

function createBatch2RecordingCtx() {
  const fillCalls: Array<{ fillStyle: unknown; globalAlpha: number }> = [];
  const fillRectCalls: Array<{ fillStyle: unknown; globalAlpha: number; w: number; h: number }> = [];
  const fillTextCalls: Array<{ text: string; x: number; y: number }> = [];
  const drawImageCalls: Array<{
    args: unknown[];
    globalAlpha: number;
    canvasId?: string;
  }> = [];

  const makeCtx = (canvasTag = 'main') => {
    const noop = () => {};
    const stateStack: Array<{ globalAlpha: number; fillStyle: unknown }> = [];
    const ctxObj: any = {
      canvas: { id: canvasTag, width: 1280, height: 720, getContext: () => ctxObj },
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      setTransform: noop,
      save: () => {
        stateStack.push({ globalAlpha: ctxObj.globalAlpha, fillStyle: ctxObj.fillStyle });
      },
      restore: () => {
        const prev = stateStack.pop();
        if (prev) {
          ctxObj.globalAlpha = prev.globalAlpha;
          ctxObj.fillStyle = prev.fillStyle;
        }
      },
      clearRect: noop,
      fillRect: (_x: number, _y: number, w: number, h: number) => {
        fillRectCalls.push({ fillStyle: ctxObj.fillStyle, globalAlpha: ctxObj.globalAlpha, w, h });
      },
      strokeRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      fill: () => {
        fillCalls.push({ fillStyle: ctxObj.fillStyle, globalAlpha: ctxObj.globalAlpha });
      },
      stroke: noop,
      clip: noop,
      translate: noop,
      scale: noop,
      rotate: noop,
      transform: noop,
      fillText: (text: string, x: number, y: number) => {
        fillTextCalls.push({ text: String(text), x, y });
      },
      strokeText: noop,
      measureText: (t: string) => ({ width: String(t).length * 9 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      setLineDash: noop,
      drawImage: (img: any, ...rest: unknown[]) => {
        drawImageCalls.push({
          args: rest,
          globalAlpha: ctxObj.globalAlpha,
          canvasId: img?.id,
        });
      },
      imageSmoothingEnabled: true,
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      filter: 'none',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      font: '16px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    };
    return ctxObj;
  };

  return {
    ctx: makeCtx('main') as CanvasRenderingContext2D,
    makeCanvas: (id: string, width: number, height: number) => {
      const subCtx = makeCtx(id);
      const c: any = {
        id,
        width,
        height,
        getContext: () => subCtx,
      };
      subCtx.canvas = c;
      return c as HTMLCanvasElement;
    },
    fillCalls,
    fillRectCalls,
    fillTextCalls,
    drawImageCalls,
  };
}

// ============================================================================
// 1. Mode B `aura` Render Bucket Renders Strictly Before `torso`
// ============================================================================

test('Mode B partRole "aura" renders strictly before "torso" silhouette instead of inside torso', () => {
  const rec = createBatch2RecordingCtx();
  const auraHex = '#fde047';
  const torsoHex = '#1e3a8a';
  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: '',
    hideCaption: true,
    hideHud: true,
    characters: [
      {
        id: 'hero_aura',
        name: 'Hero',
        x: 0.5,
        y: 0.72,
        style: 'custom',
        customShapes: [
          { kind: 'circle', partRole: 'torso', x: 0, y: 0, r: 22, fill: torsoHex, zIndex: 10 },
          { kind: 'circle', partRole: 'aura', x: 0, y: -15, r: 58, fill: auraHex, zIndex: 2 },
          { kind: 'circle', partRole: 'head', x: 0, y: -48, r: 16, fill: '#f5cba7', zIndex: 18 },
        ],
      },
    ],
  };

  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    shot,
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.4,
    ...testScenePalette,
    driverState: testBaseDriver,
  });

  const firstAuraIdx = rec.fillCalls.findIndex(
    (c) => String(c.fillStyle).toLowerCase() === auraHex,
  );
  const firstTorsoIdx = rec.fillCalls.findIndex(
    (c) => String(c.fillStyle).toLowerCase() === torsoHex,
  );
  assert.ok(firstAuraIdx >= 0, 'Expected aura shape fill to render');
  assert.ok(firstTorsoIdx >= 0, 'Expected torso shape fill to render');
  assert.ok(
    firstAuraIdx < firstTorsoIdx,
    `Expected aura (${firstAuraIdx}) to render before torso (${firstTorsoIdx})`,
  );
});

// ============================================================================
// 2. Ground Prop Vertical Clamp Gating in 16:9 Landscape
// ============================================================================

test('clampPropVerticalBoundsByAspectRatio keeps explicit 16:9 ground vehicles/furniture grounded up to y=0.85', () => {
  const carY = clampPropVerticalBoundsByAspectRatio({
    py: 1080 * 0.80,
    propSize: 180,
    scale: 1,
    height: 1080,
    width: 1920,
    px: 1920 * 0.5,
    isPortrait: false,
    isLargeGround: true,
    authoredYNorm: 0.80,
    isExplicitGroundProp: true,
  });
  assert.ok(Math.abs(carY / 1080 - 0.80) < 0.001, `Expected y=0.80 to remain un-clamped, got ${carY / 1080}`);

  const safeOffCenterY = clampPropVerticalBoundsByAspectRatio({
    py: 1080 * 0.76,
    propSize: 120,
    scale: 1,
    height: 1080,
    width: 1920,
    px: 1920 * 0.08,
    isPortrait: false,
    isLargeGround: false,
    authoredYNorm: 0.76,
  });
  assert.ok(Math.abs(safeOffCenterY / 1080 - 0.76) < 0.001);

  // Generic unflagged large center ground prop authored right at 0.85 caption overlap still obeys safety cap
  const legacyClamped = clampPropVerticalBoundsByAspectRatio({
    py: 1080 * 0.85,
    propSize: 180,
    scale: 1,
    height: 1080,
    width: 1920,
    isPortrait: false,
    isLargeGround: true,
    authoredYNorm: 0.85,
  });
  assert.ok(legacyClamped / 1080 <= 0.72 + 1e-6);
});

// ============================================================================
// 3. Talking Cars / Low-Height Vehicle Rig Fixes
// ============================================================================

test('Low-height vehicle and compact non-humanoid silhouettes avoid 128/160 inflation and running 11deg tilt/bob', () => {
  const talkingCarSpec: BlueprintCharacterSpec = {
    id: 'car_hero',
    name: 'Speedy',
    action: 'running',
    style: 'custom',
    customShapes: [
      { kind: 'rounded_rect', partRole: 'chassis', x: 0, y: 66, w: 96, h: 32, r: 8, fill: '#dc2626', zIndex: 5 },
      { kind: 'circle', partRole: 'back_wheel', x: -28, y: 84, r: 12, fill: '#1e293b', zIndex: 9 },
      { kind: 'circle', partRole: 'front_wheel', x: 28, y: 84, r: 12, fill: '#1e293b', zIndex: 9 },
      { kind: 'ellipse', partRole: 'eyes', x: 22, y: 60, w: 12, h: 9, fill: '#ffffff', zIndex: 12 },
    ],
  };

  const bounds = measureCharacterHeadTopOffsetUnits(talkingCarSpec);
  assert.ok(
    bounds.headTopUnitsFromFoot < 84,
    `Expected compact car headTopUnitsFromFoot < 84, got ${bounds.headTopUnitsFromFoot}`,
  );
  assert.ok(
    bounds.effectiveUnitHeight < 128,
    `Expected compact car effectiveUnitHeight < 128, got ${bounds.effectiveUnitHeight}`,
  );

  const vehicleRunPose = computeDynamicCombatPoseState({
    action: 'running',
    globalSec: 1.5,
    localSec: 1.5,
    sceneProgress: 0.4,
    isNonBiped: true,
  });
  assert.equal(vehicleRunPose.isRunning, true);
  assert.equal(vehicleRunPose.torsoLeanRad, 0);
  assert.equal(vehicleRunPose.extraBobY, 0);

  const humanRunPose = computeDynamicCombatPoseState({
    action: 'running',
    globalSec: 1.5,
    localSec: 1.5,
    sceneProgress: 0.4,
    isNonBiped: false,
  });
  assert.ok(humanRunPose.torsoLeanRad > 0.15, 'Human sprint still retains athletic forward lean');
});

// ============================================================================
// 4 & 5. Mode B Front-View Shoulder Overlap + Capsule Arms + Side-View Depth
// ============================================================================

test('Mode B synthesized front arms anchor inside torso, use round-cap capsules & mitten hands without cuff flaps', () => {
  const dnaChar: Partial<BlueprintCharacterSpec> = {
    id: 'hero_dna',
    name: 'Hero',
    appearance: {
      build: 'muscular',
      skinTone: '#e5a97c',
      hairStyle: 'long',
      hairColor: '#1e293b',
      beardStyle: 'none',
      headgear: 'none',
      outfitStyle: 'kurta',
      primaryColor: '#2563eb',
      accentColor: '#f59e0b',
    },
  };

  const views = synthesizeParametricCharacterViews(dnaChar);
  assert.ok(views?.front && views?.side);
  const frontLeftArm = views.front.filter((s: BlueprintCustomShape) => s.partRole === 'left_arm');
  const frontRightArm = views.front.filter((s: BlueprintCustomShape) => s.partRole === 'right_arm');

  assert.equal(frontLeftArm.length, 2, 'Front left arm should contain smooth capsule arm + palm/mitten hand');
  assert.equal(frontRightArm.length, 2, 'Front right arm should contain smooth capsule arm + palm/mitten hand');

  for (const s of [...frontLeftArm, ...frontRightArm]) {
    assert.equal(s.kind, 'path');
    assert.equal(s.lineCap, 'round');
    assert.equal(s.lineJoin, 'round');
    assert.ok((s.strokeWidth ?? 0) <= 1.5);
  }
  // Muscular build has sW = 24 -> front shoulder pivots overlap inside torso (|pivotX| < 24 by 4..6px)
  const leftPivotX = frontLeftArm[0].pivotX ?? 0;
  const rightPivotX = frontRightArm[0].pivotX ?? 0;
  assert.ok(leftPivotX > -24 && leftPivotX <= -17, `Expected front left pivot inside -24 shoulder, got ${leftPivotX}`);
  assert.ok(rightPivotX < 24 && rightPivotX >= 17, `Expected front right pivot inside +24 shoulder, got ${rightPivotX}`);

  // Side view: back arm behind torso (zIndex < 10), darker shaded fill, distinct pivot from front arm (zIndex > 10)
  const sideLeftArm = (views.side || []).filter((s: BlueprintCustomShape) => s.partRole === 'left_arm');
  const sideRightArm = (views.side || []).filter((s: BlueprintCustomShape) => s.partRole === 'right_arm');
  assert.ok((sideLeftArm[0].zIndex ?? 99) < 10, 'Far arm must render behind torso (zIndex < 10)');
  assert.ok((sideRightArm[0].zIndex ?? 0) > 10, 'Near arm must render in front of torso (zIndex > 10)');
  assert.notEqual(
    sideLeftArm[0].fill,
    sideRightArm[0].fill,
    'Far side arm must be shaded darker than near side arm',
  );
  assert.ok(
    Math.abs((sideLeftArm[0].pivotX ?? 0) - (sideRightArm[0].pivotX ?? 0)) >= 4,
    'Far and near arm pivots must remain horizontally distinct in side view',
  );
});

test('Side-profile behind-torso arm actually renders BEFORE torso in drawBlueprint2dScene', () => {
  const rec = createBatch2RecordingCtx();
  const farArmColor = '#a16207';
  const torsoColor = '#1d4ed8';
  const nearArmColor = '#facc15';
  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Side view dialogue',
    speakerCharacterId: 'hero_side',
    hideCaption: true,
    hideHud: true,
    characters: [
      {
        id: 'hero_side',
        name: 'Hero',
        x: 0.5,
        y: 0.72,
        facing: 'right',
        action: 'talking',
        style: 'custom',
        customShapes: [
          { kind: 'path', partRole: 'left_arm', pivotX: 4, pivotY: -25, d: 'M 0 -25 L 12 20 Z', fill: farArmColor, zIndex: 4 },
          { kind: 'rounded_rect', partRole: 'torso', x: 0, y: 0, w: 28, h: 52, r: 6, fill: torsoColor, zIndex: 10 },
          { kind: 'path', partRole: 'right_arm', pivotX: -3, pivotY: -25, d: 'M -7 -25 L 2 20 Z', fill: nearArmColor, zIndex: 16 },
          { kind: 'circle', partRole: 'head', x: 0, y: -48, r: 15, fill: '#f5cba7', zIndex: 18 },
        ],
      },
    ],
  };

  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    shot,
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.4,
    ...testScenePalette,
    driverState: testBaseDriver,
  });

  const farIdx = rec.fillCalls.findIndex((c) => String(c.fillStyle).toLowerCase() === farArmColor);
  const torsoIdx = rec.fillCalls.findIndex((c) => String(c.fillStyle).toLowerCase() === torsoColor);
  const nearIdx = rec.fillCalls.findIndex((c) => String(c.fillStyle).toLowerCase() === nearArmColor);

  assert.ok(farIdx >= 0 && torsoIdx >= 0 && nearIdx >= 0, 'Expected far arm, torso, and near arm to all draw');
  assert.ok(farIdx < torsoIdx, `Expected far arm (${farIdx}) before torso (${torsoIdx})`);
  assert.ok(torsoIdx < nearIdx, `Expected torso (${torsoIdx}) before near arm (${nearIdx})`);
});

// ============================================================================
// 6. Optional `?` Thought Bubble Gate & Chariot–Horse Harness
// ============================================================================

test('Thinking `?` cloud bubble stays disabled on bare action:"thinking" unless explicitly opted in', () => {
  const recOff = createBatch2RecordingCtx();
  const baseShot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: '',
    hideCaption: true,
    hideHud: true,
    characters: [
      { id: 'thinker', name: 'Rishi', x: 0.5, y: 0.72, action: 'thinking' },
    ],
  };

  drawBlueprint2dScene({
    ctx: recOff.ctx,
    width: 1280,
    height: 720,
    shot: baseShot,
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    ...testScenePalette,
    driverState: testBaseDriver,
  });
  assert.equal(
    recOff.fillTextCalls.some((t) => t.text.trim() === '?'),
    false,
    'Bare action: "thinking" must NOT force a floating "?" thought bubble',
  );

  const recOptIn = createBatch2RecordingCtx();
  drawBlueprint2dScene({
    ctx: recOptIn.ctx,
    width: 1280,
    height: 720,
    shot: {
      ...baseShot,
      autoThinkingBubble: true,
    },
    localSec: 1.0,
    globalSec: 1.0,
    sceneProgress: 0.5,
    ...testScenePalette,
    driverState: testBaseDriver,
  });
  assert.equal(
    recOptIn.fillTextCalls.some((t) => t.text.trim() === '?'),
    true,
    'Opt-in autoThinkingBubble: true renders "?" bubble',
  );
});

test('Chariot synthesis and expanded shot.horses include wooden pole, yoke, and reins harness', () => {
  const chariotShapes = synthesizeParametricPropShapes({
    type: 'chariot',
    theme: 'royal_chariot',
    color: '#d97706',
  }) || [];
  assert.ok(chariotShapes.some((s: BlueprintCustomShape) => s.partRole === 'harness_pole'));
  assert.ok(chariotShapes.some((s: BlueprintCustomShape) => s.partRole === 'harness_yoke'));
  assert.ok(chariotShapes.some((s: BlueprintCustomShape) => s.partRole === 'reins'));

  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Chariot charge',
    horses: { count: 2, color: '#ffffff', facing: 'right' },
    props: [{ propId: 'rath', type: 'chariot', x: 0.35, y: 0.75, scale: 1.2 }],
  };
  const expanded = expandDirectorHorsesAndCrowdOnShot(shot);
  const harnessProp = expanded.props?.find((p: BlueprintPropSpec) => p.propId === 'auto_chariot_harness');
  assert.ok(harnessProp, 'Expanded horse team should synthesize auto_chariot_harness bridge prop');
  assert.ok(
    harnessProp?.customShapes?.some((s: BlueprintCustomShape) => s.partRole === 'harness_pole'),
    'auto_chariot_harness should include harness_pole',
  );
  assert.ok(
    harnessProp?.customShapes?.some((s: BlueprintCustomShape) => s.partRole === 'reins'),
    'auto_chariot_harness should include reins',
  );
});

// ============================================================================
// 7. True Dual-Frame Alpha Cross-Dissolve & Downscaled Bilinear `blur_dissolve`
// ============================================================================

test('compositeDualFrameCrossDissolve performs true alpha cross-dissolve without dark veil flashes and supports blur_dissolve', () => {
  const rec = createBatch2RecordingCtx();
  const scratchCanvas = rec.makeCanvas('scratch', 1280, 720);
  const blurCanvas = rec.makeCanvas('blur', 640, 360);

  let prevDraws = 0;
  let nextDraws = 0;

  compositeDualFrameCrossDissolve({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    progress: 0.5,
    transition: 'crossfade',
    drawPrev: (c) => {
      prevDraws++;
      c.fillStyle = '#ff0000';
      c.fillRect(0, 0, 1280, 720);
      return 'prev-ok';
    },
    drawNext: (c) => {
      nextDraws++;
      c.fillStyle = '#00ff00';
      c.fillRect(0, 0, 1280, 720);
      return 'next-ok';
    },
    scratchCanvas,
    blurCanvas,
  });

  assert.equal(prevDraws, 1);
  assert.equal(nextDraws, 1);
  // Zero dark-veil rgba(7, 10, 18, ...) overlays should appear in fillRectCalls on crossfade!
  assert.equal(
    rec.fillRectCalls.some((r) => String(r.fillStyle).includes('rgba(7, 10, 18')),
    false,
  );
  const scratchComposite = rec.drawImageCalls.find((d) => d.canvasId === 'scratch');
  assert.ok(scratchComposite, 'Expected outgoing prev frame scratch canvas to composite via drawImage');
  assert.ok(
    Math.abs((scratchComposite?.globalAlpha ?? 1) - 0.5) < 0.01,
    `Expected midpoint alpha ~0.5, got ${scratchComposite?.globalAlpha}`,
  );

  // Now test blur_dissolve bilinear downscale pass
  const blurRec = createBatch2RecordingCtx();
  const scratch2 = blurRec.makeCanvas('scratch', 1280, 720);
  const blur2 = blurRec.makeCanvas('blur', 640, 360);
  compositeDualFrameCrossDissolve({
    ctx: blurRec.ctx,
    width: 1280,
    height: 720,
    progress: 0.5,
    transition: 'blur_dissolve',
    drawPrev: () => 'prev',
    drawNext: () => 'next',
    scratchCanvas: scratch2,
    blurCanvas: blur2,
  });
  const blurUpscale = blurRec.drawImageCalls.find((d) => d.canvasId === 'blur');
  assert.ok(blurUpscale, 'blur_dissolve must composite from downscaled bilinear blurCanvas');
});

// ============================================================================
// 8. Unlocked Single-Speaker & Speaking-Vehicle Auto-Focus
// ============================================================================

test('resolveShotSpeakerAutoFocus unlocks active zoom focus for single-speaker and speaking-vehicle scenes', () => {
  const talkingVehicleShot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Zooming through the city!',
    speakerCharacterId: 'red_car',
    props: [{ propId: 'red_car', type: 'vehicle', x: 0.25, y: 0.78 }],
  };
  const timeline = resolveShotDialogueTurnTimeline({
    shot: talkingVehicleShot,
    sceneProgress: 0.5,
  });
  const focus = resolveShotSpeakerAutoFocus({
    shot: talkingVehicleShot,
    isPortrait: false,
    sceneProgress: 0.5,
    dialogueTimeline: timeline,
  });

  assert.ok(focus, 'Speaking prop/vehicle should produce speaker auto-focus state');
  assert.equal(focus?.allowSingleSpeakerFocus, true);
  assert.ok(Math.abs((focus?.activeSpeakerNormX ?? 0) - 0.25) < 0.001);

  const adj = computeSpeakerAutoFocusAdjustment({
    speakerAutoFocus: focus,
    width: 1920,
    height: 1080,
    hasManualCameraOverride: false,
  });
  assert.equal(adj.active, true);
  assert.ok(adj.zoomMultiplier >= 1.08 && adj.zoomMultiplier <= 1.15);

  const frame = computeCinematicCameraFrame({
    shot: talkingVehicleShot,
    sceneProgress: 0.5,
    pulse: 0.2,
    width: 1920,
    height: 1080,
    globalSec: 1.5,
    speakerAutoFocus: focus,
  });
  assert.equal(frame.speakerAutoFocusActive, true);
  assert.ok(frame.stageScale > 1.05);

  // Blueprint compilation sanity check: parametric pipeline repairs/synthesizes cleanly
  const parsed = repairAndParseBlueprintJson(
    JSON.stringify({
      schemaVersion: '4.4',
      shots: [talkingVehicleShot],
    }),
  );
  assert.equal(parsed.ok, true);
});
