import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeIndicVerticalMetrics,
  drawCrispTextWithStroke,
  estimateCssColorLuminance,
  hasIndicScript,
  resolveTextStrokeSpec,
} from './indicTextMetrics';
import {
  collectBlueprintFontFamilies,
  computeCinematicCameraFrame,
  computeCompactBadgeDimensions,
  computeSpeakerAutoFocusAdjustment,
  drawBlueprintParticleEmitters,
  drawStudioGroundContactShadow,
  inferCameraPresetFromScriptCue,
  normalizeCameraAngleAlias,
  normalizeParticleEmitterSpec,
  refineCloseUpCameraFrameForSubjectHead,
  resolveCameraKeyframeTargetPercent,
  resolveLightDirectionVector,
} from './blueprintCinematicFx';
import {
  buildCustomShapeFillStyle,
  buildVerticalSplitPanelShots,
  clampCharacterBottomSafeFootY,
  clampArmJointCoords,
  clearStaticBackgroundCache,
  clampPropVerticalBoundsByAspectRatio,
  clampWeaponArmRotationDeg,
  computeAutoScaledCardFontPx,
  computeBuoyantWaterlineY,
  computeBoundedTurnBodyScaleX,
  computeChariotRiderLayerPlan,
  computeCharacterNamePillLayout,
  computeCharacterTurnTransform,
  computeCreatureRigPartTransform,
  computeCrowdCharacterScaleAndLayoutMod,
  computeCutoutPartPivotTransform,
  computeDynamicCombatPoseState,
  computeDialogueBubbleMinY,
  computeDistanceLockedStridePhaseRad,
  computeGranularLimbPivot,
  computeIllustratedHeadContourSpec,
  computeLocomotionStrideAngles,
  computeNonCrossingBipedLegSwing,
  computePropWheelSpinRad,
  computeSeatedRiderVehicleSeatY,
  computeSeatedVehicleChassisClipY,
  computeSplitScreenPanelRects,
  computeTopHeaderBottomY,
  computeVehicleRigFrameState,
  distributeDenseCrowdHorizontalSlots,
  drawBlueprint2dScene,
  evaluateMotionPathPixelPosition,
  evaluatePartKeyframeMap,
  fitKundaliHouseMarkerLines,
  hasActiveStructuredCardContent,
  hasCustomCreaturePartRoles,
  hasCustomWheelPartRoles,
  isCreaturePartRole,
  isCustomVehicleOrLargeProp,
  isSpokePartRole,
  isStaticBackgroundShapeList,
  isStrayCharacterCrossMarkerShape,
  isVerticalSplitCenterDividerProp,
  isWeaponHoldingArm,
  resolveCharacterRigSocketWorld,
  isWindFlutterPartRole,
  measureCharacterHeadTopOffsetUnits,
  parseSvgPathLocalBounds,
  projectCharacterNamePillScreenAnchor,
  resolveBackViewMergedShapes,
  resolveCharacterIkTargetLocal,
  resolveEntityMotionEndpoints,
  resolveEntityMultiViewShapes,
  resolveMixedLimbParentAndSubparts,
  resolveNearestWheelHubForSpoke,
  resolveNamedViewportPositionFraction,
  resolvePropTravelOrientationFlipX,
  resolveQuadrupedSpecies,
  resolveShapeBucketDistalEndpoint,
  resolveShapeBucketProximalPivot,
  resolveShotDialogueTurnTimeline,
  resolveShotSpeakerAutoFocus,
  resolveViewportSafeZones,
  shouldRenderCustomBackViewHairCoverage,
  shouldRenderProceduralQuadrupedProp,
  softenHighShapeSecondaryDecor,
  solveClampedBubblePosition,
  solveScreenNamePillClearOfObstacles,
  solveTwoBoneIk2D,
} from './blueprint2dSceneEngine';
import { sanitizeBlueprintShotSpec } from './blueprintContractSanitizer';
import { drawCustomHeldProp } from './blueprintCustomPropsAndCast';
import {
  autoSynthesizeBlueprintFreeVoice,
  detectLanguageFromScriptAndHint,
  extractDistinctShotNarration,
  isExplicitMaleFreeVoiceId,
  normalizeFreeVoiceModeId,
  resolvePreferredHindiVoiceOrder,
  resolveRegionalEdgeVoice,
  stripAllMarkupForCaptions,
  synthesizeOfflineCadenceVocalWavBlob,
} from './ttsService';
import {
  BLUEPRINT_CONTRACT_BOUNDS,
  capEntityShapesPreservingCoreRoles,
  createCompactAiBuilderContract,
  normalizeVoiceProfileAlias,
  optimizeBlueprintFrameBudget,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import {
  createSampleMasterBlueprintFile,
  loadRich2dSceneEngineEnabled,
  parseAndValidatePresetJson,
  stripBlueprintToStyleOnlyPreset,
} from './cinemaStyleStore';
import {
  alignCaptionWordTimingsToSpeech,
  buildStoryboardVoiceSpecs,
  compileTimedStoryboard,
  detectSilenceSnappedShotDurations,
  parsePcmWavArrayBuffer,
  resolveMp4ExportVoiceTrack,
} from './browserNativeMp4Engine';
import { clampBgmStartOffsetSec } from './proceduralAudioEngine';
import {
  drawBrowserMotionFrame,
  drawPill,
  BROWSER_MOTION_THEMES,
  resolveBrandPlacementVisibility,
} from './motionThemes';
import {
  DEFAULT_BRAND_PROFILE,
  ensureRemixSafeLocalStorageMigration,
  STUDIO_REMIX_SAFE_DEFAULTS,
} from '../data/creatorPresets';
import {
  resolvePresetCharacterSpec,
  resolveSavedCustomSpriteVariants,
  type CustomCharacterSpriteEntry,
} from './customCharacterLibrary';
import {
  loadAutoFixSanitizeJsonMode,
  resolveBlueprintAssetLibraryShots,
  sanitizeAndNormalizeBlueprint,
} from './blueprintContractSanitizer';
import {
  enforceDurationAndWordBudget,
  loadSavedAudioPrefs,
  validateAndRepairStoryboardJson,
  type BlueprintCustomShape,
  type BlueprintCustomShapePartRole,
  type BlueprintShotSpec,
  type NormalizedStoryboardDoc,
} from './mp4DirectorService';
import {
  compileScriptToV5BlueprintJson,
  DEFAULT_PRO_BLUEPRINT_CONFIG,
} from './localScriptBlueprintCompiler';

// ============================================================================
// 1. Smart Speaker Auto-Zoom & Framing Tests
// ============================================================================

test('Smart Speaker Auto-Zoom: eases toward active speaker in multi-character dialogueTurns and switches smoothly', () => {
  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'सुनो मीरा, आज कुछ बड़ा होने वाला है।',
    characters: [
      { id: 'arjun', name: 'Arjun', x: 0.25, y: 0.72, role: 'educator' },
      { id: 'meera', name: 'Meera', x: 0.78, y: 0.72, role: 'seeker' },
    ],
    dialogueTurns: [
      { speakerCharacterId: 'arjun', text: 'सुनो मीरा, आज कुछ बड़ा होने वाला है।' },
      { speakerCharacterId: 'meera', text: 'अरे वाह! चलो देखते हैं क्या खास है।' },
    ],
  };

  // Beat 1: Arjun speaking (on left, x=0.25)
  const timeline1 = resolveShotDialogueTurnTimeline({
    shot,
    sceneProgress: 0.2,
  });
  assert.equal(timeline1.turn?.speakerCharacterId, 'arjun');
  const focus1 = resolveShotSpeakerAutoFocus({
    shot,
    isPortrait: true,
    sceneProgress: 0.2,
    dialogueTimeline: timeline1,
  });
  assert.ok(focus1, 'Expected speaker auto-focus input during multi-character dialogue');
  assert.equal(focus1.activeSpeakerNormX, 0.25);

  const cam1 = computeCinematicCameraFrame({
    shot,
    sceneProgress: 0.2,
    pulse: 0.5,
    width: 1080,
    height: 1920,
    globalSec: 1.6,
    speakerAutoFocus: focus1,
  });
  assert.equal(cam1.speakerAutoFocusActive, true);
  assert.ok(
    cam1.stageScale >= 1.04 && cam1.stageScale <= 1.15,
    `Expected subtle ~1.05-1.10x zoom, got ${cam1.stageScale}`,
  );
  // Speaker is on left (x=0.25 < 0.5) => camera offsetX shifts positive to bring speaker toward center
  assert.ok(cam1.offsetX > 0, `Expected positive offsetX for left speaker, got ${cam1.offsetX}`);
  // Clamped safely inside canvas margins so other character & pills stay on-screen
  assert.ok(Math.abs(cam1.offsetX) <= 1080 * 0.08, `Expected safe offsetX clamp, got ${cam1.offsetX}`);

  // Beat 2: Meera speaking (on right, x=0.78)
  const timeline2 = resolveShotDialogueTurnTimeline({
    shot,
    sceneProgress: 0.8,
  });
  assert.equal(timeline2.turn?.speakerCharacterId, 'meera');
  const focus2 = resolveShotSpeakerAutoFocus({
    shot,
    isPortrait: true,
    sceneProgress: 0.8,
    dialogueTimeline: timeline2,
  });
  assert.ok(focus2);
  assert.equal(focus2.activeSpeakerNormX, 0.78);
  assert.equal(focus2.prevSpeakerNormX, 0.25);

  const cam2 = computeCinematicCameraFrame({
    shot,
    sceneProgress: 0.8,
    pulse: 0.5,
    width: 1080,
    height: 1920,
    globalSec: 6.4,
    speakerAutoFocus: focus2,
  });
  assert.equal(cam2.speakerAutoFocusActive, true);
  assert.ok(cam2.offsetX < 0, `Expected negative offsetX for right speaker, got ${cam2.offsetX}`);
  assert.ok(cam2.bgScale >= cam2.stageScale, 'Background scale must absorb pan without black edge gaps');
});

test('Smart Speaker Auto-Zoom: respects autoFocusSpeaker: false, explicit cameraKeyframes, and single-character shots', () => {
  const optOutShot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Opt out test narration.',
    autoFocusSpeaker: false,
    speakerCharacterId: 'a',
    characters: [
      { id: 'a', name: 'A', x: 0.25, y: 0.72, role: 'educator' },
      { id: 'b', name: 'B', x: 0.75, y: 0.72, role: 'seeker' },
    ],
  };
  const optOutTimeline = resolveShotDialogueTurnTimeline({ shot: optOutShot, sceneProgress: 0.5 });
  assert.equal(
    resolveShotSpeakerAutoFocus({
      shot: optOutShot,
      isPortrait: true,
      sceneProgress: 0.5,
      dialogueTimeline: optOutTimeline,
    }),
    undefined,
  );

  const manualKeyframeShot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Manual camera keyframe test.',
    speakerCharacterId: 'a',
    characters: [
      { id: 'a', name: 'A', x: 0.25, y: 0.72, role: 'educator' },
      { id: 'b', name: 'B', x: 0.75, y: 0.72, role: 'seeker' },
    ],
    cameraKeyframes: [
      { t: 0, zoom: 1.0, x: 50, y: 50 },
      { t: 1, zoom: 1.25, x: 40, y: 50 },
    ],
  };
  const camManual = computeCinematicCameraFrame({
    shot: manualKeyframeShot,
    sceneProgress: 0.5,
    pulse: 0.5,
    width: 1920,
    height: 1080,
    globalSec: 3,
    speakerAutoFocus: {
      hasMultipleCharacters: true,
      isActiveSpeech: true,
      activeSpeakerNormX: 0.25,
      turnProgress: 0.5,
    },
  });
  assert.equal(Boolean(camManual.speakerAutoFocusActive), false);
  assert.equal(camManual.hasCameraKeyframes, true);

  const singleCharShot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Single speaker test.',
    speakerCharacterId: 'solo',
    characters: [{ id: 'solo', name: 'Solo', x: 0.3, y: 0.72, role: 'educator' }],
  };
  const soloTimeline = resolveShotDialogueTurnTimeline({ shot: singleCharShot, sceneProgress: 0.5 });
  const soloFocus = resolveShotSpeakerAutoFocus({
    shot: singleCharShot,
    isPortrait: true,
    sceneProgress: 0.5,
    dialogueTimeline: soloTimeline,
  });
  assert.ok(soloFocus);
  assert.equal(soloFocus?.allowSingleSpeakerFocus, true);
  assert.equal(soloFocus?.activeSpeakerNormX, 0.3);

  const narratorSingleCharShot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Voiceover narration only.',
    isNarrator: true,
    characters: [{ id: 'solo', name: 'Solo', x: 0.3, y: 0.72, role: 'educator' }],
  };
  const narratorTimeline = resolveShotDialogueTurnTimeline({ shot: narratorSingleCharShot, sceneProgress: 0.5 });
  assert.equal(
    resolveShotSpeakerAutoFocus({
      shot: narratorSingleCharShot,
      isPortrait: true,
      sceneProgress: 0.5,
      dialogueTimeline: narratorTimeline,
    }),
    undefined,
  );

  // Direct adjustment guard when disabled / single character
  const adj = computeSpeakerAutoFocusAdjustment({
    speakerAutoFocus: {
      hasMultipleCharacters: false,
      isActiveSpeech: true,
      activeSpeakerNormX: 0.2,
      turnProgress: 0.5,
    },
    width: 1080,
    height: 1920,
    hasManualCameraOverride: false,
  });
  assert.equal(adj.active, false);
  assert.equal(adj.zoomMultiplier, 1);
  assert.equal(adj.panOffsetX, 0);
});

// ============================================================================
// 2. Hindi / Devanagari Matra Clipping Protection & Crisp Text Stroke Tests
// ============================================================================

test('Indic/Devanagari detection & vertical metrics add +18%-24% breathing room while leaving Latin unchanged', () => {
  assert.equal(hasIndicScript('नमस्ते दुनिया — सुबह की किरणें'), true);
  assert.equal(hasIndicScript('குறள்'), true); // Tamil in \u0900-\u0DFF
  assert.equal(hasIndicScript('Hello World 123!'), false);
  assert.equal(hasIndicScript(''), false);

  const latin = computeIndicVerticalMetrics('Top 3 Rules', 32);
  const hindi = computeIndicVerticalMetrics('शनि देव के 3 अद्भुत वैदिक नियम', 32);

  assert.equal(latin.isIndic, false);
  assert.equal(hindi.isIndic, true);
  const lineRatio = hindi.lineHeight / latin.lineHeight;
  const pillRatio = hindi.pillMinHeight / latin.pillMinHeight;
  assert.ok(
    lineRatio >= 1.18 && lineRatio <= 1.25,
    `Expected +18%-24% line-height boost, got ratio ${lineRatio.toFixed(3)}`,
  );
  assert.ok(
    pillRatio >= 1.18 && pillRatio <= 1.26,
    `Expected +18%-24% pill height boost, got ratio ${pillRatio.toFixed(3)}`,
  );
  assert.ok(hindi.padY > latin.padY * 1.18);
  assert.ok(hindi.matraGuardPx >= 2);
  assert.equal(latin.matraGuardPx, 0);
});

test('Crisp text stroke resolves explicit strokeColor/strokeWidth, auto-contrast fallback, and draws strokeText before fillText with round join', () => {
  const explicit = resolveTextStrokeSpec({
    fontPx: 36,
    textColor: '#FFFFFF',
    strokeColor: '#0F172A',
    strokeWidth: 4,
  });
  assert.ok(explicit);
  assert.equal(explicit.color, '#0F172A');
  assert.equal(explicit.lineWidth, 4);

  const autoDarkOnLightText = resolveTextStrokeSpec({
    fontPx: 36,
    textColor: '#FFF8DC',
    textOutline: true,
  });
  assert.ok(autoDarkOnLightText);
  assert.ok(autoDarkOnLightText.color.startsWith('rgba(6, 10, 22'));

  const autoLightOnDarkText = resolveTextStrokeSpec({
    fontPx: 36,
    textColor: '#111827',
    highContrast: true,
  });
  assert.ok(autoLightOnDarkText);
  assert.ok(autoLightOnDarkText.color.startsWith('rgba(255, 255, 255'));

  const whiteLum = estimateCssColorLuminance('#FFFFFF');
  const blackLum = estimateCssColorLuminance('#000000');
  assert.ok(whiteLum !== null && whiteLum > 0.9);
  assert.ok(blackLum !== null && blackLum < 0.05);

  const calls: string[] = [];
  const fakeCtx = {
    lineJoin: 'miter',
    lineCap: 'butt',
    miterLimit: 10,
    strokeStyle: '',
    lineWidth: 0,
    save() {
      calls.push('save');
    },
    restore() {
      calls.push('restore');
    },
    strokeText(t: string) {
      calls.push(`strokeText:${t}:join=${this.lineJoin}`);
    },
    fillText(t: string) {
      calls.push(`fillText:${t}`);
    },
  };

  drawCrispTextWithStroke(
    fakeCtx as unknown as CanvasRenderingContext2D,
    'हिन्दी',
    100,
    100,
    undefined,
    explicit,
  );
  assert.deepEqual(calls, [
    'save',
    'strokeText:हिन्दी:join=round',
    'restore',
    'fillText:हिन्दी',
  ]);
});

test('resolveTextStrokeSpec swaps muddy low-contrast strokes and clamps oversized strokeWidth on small text', () => {
  const darkOnDark = resolveTextStrokeSpec({
    fontPx: 16,
    textColor: '#451A03',
    strokeColor: '#05030F',
    strokeWidth: 3,
    textOutline: true,
  });
  assert.ok(darkOnDark);
  assert.ok(
    darkOnDark.color.startsWith('rgba(255, 255, 255'),
    `Expected dark-on-dark outline to swap to light halo, got ${darkOnDark.color}`,
  );
  assert.ok(
    darkOnDark.lineWidth <= 2.25,
    `Expected oversized 3px stroke on 16px text to clamp (<=2.25), got ${darkOnDark.lineWidth}`,
  );

  const lightOnLight = resolveTextStrokeSpec({
    fontPx: 20,
    textColor: '#FFFFFF',
    strokeColor: '#F1F5F9',
    strokeWidth: 4,
  });
  assert.ok(lightOnLight);
  assert.ok(
    lightOnLight.color.startsWith('rgba(6, 10, 22'),
    `Expected light-on-light outline to swap to dark halo, got ${lightOnLight.color}`,
  );
  assert.ok(
    lightOnLight.lineWidth <= 2.8,
    `Expected oversized stroke to clamp (<=2.8), got ${lightOnLight.lineWidth}`,
  );
});

// ============================================================================
// 3. Pre-Export JSON Health Summary Stats & Budget Optimizer Tests
// ============================================================================

test('validateAndAutoFixBlueprint computes health stats, accepts new keys with 0 unknown-key warnings, and detects stale preset/BGM mismatch', () => {
  const sampleBlueprint = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Cyberpunk Hacker Coding Showcase',
    visualPreset: 'vedic_astrology',
    format: { aspectRatio: '16:9', width: 1920, height: 1080 },
    audio: { bgmMode: 'vedic_tanpura' },
    shots: [
      {
        id: 'shot_1',
        title: 'Neon Algorithm',
        narration: 'Futuristic cyberpunk developer activates the neon algorithm.',
        durationSec: 5.5,
        autoFocusSpeaker: true,
        captionStrokeColor: '#09090B',
        captionStrokeWidth: 3.5,
        textOutline: true,
        characters: [
          { id: 'neo', name: 'Neo', x: 0.3, y: 0.72 },
          { id: 'trinity', name: 'Trinity', x: 0.72, y: 0.72 },
        ],
        props: [{ id: 'laptop', kind: 'laptop', x: 0.5, y: 0.65 }],
        backgroundShapes: [
          {
            kind: 'text',
            x: 50,
            y: 25,
            text: 'मुख्य मिशन शुरू',
            fill: '#FFFFFF',
            strokeColor: '#000000',
            strokeWidth: 3,
            textOutline: true,
          },
        ],
      },
      {
        id: 'shot_2',
        title: 'System Ready',
        narration: 'The robotic software finishes compiling cleanly.',
        durationSec: 4.5,
        characters: [{ id: 'neo', name: 'Neo', x: 0.5, y: 0.72 }],
      },
    ],
  };

  const report = validateAndAutoFixBlueprint(sampleBlueprint);
  assert.equal(report.ok, true);
  assert.equal(report.errors.length, 0);
  assert.equal(report.stats.shotCount, 2);
  assert.equal(report.stats.totalDurationSec, 10);
  assert.equal(report.stats.detectedAspectRatio, '16:9');
  assert.equal(report.stats.characterCount, 3);
  assert.equal(report.stats.propCount, 1);

  // New keys must NOT trigger UNKNOWN_SHOT_KEY or UNKNOWN_SHAPE_KEY warnings
  const unknownWarnings = report.warnings.filter(
    (w) => w.code === 'UNKNOWN_SHOT_KEY' || w.code === 'UNKNOWN_SHAPE_KEY',
  );
  assert.equal(
    unknownWarnings.length,
    0,
    `Unexpected unknown key warnings: ${JSON.stringify(unknownWarnings)}`,
  );

  // Text shape strokeColor must be preserved (not converted/deleted into shape.stroke)
  const fixedShots = (
    report.fixedObject as { shots: Array<{ backgroundShapes?: Array<Record<string, unknown>> }> }
  ).shots;
  assert.equal(fixedShots[0].backgroundShapes?.[0]?.strokeColor, '#000000');

  // Stale Vedic template leak in Cyberpunk/Tech blueprint must surface with one-click suggestion
  assert.ok(report.staleTemplateMismatch, 'Expected staleTemplateMismatch warning');
  assert.equal(report.staleTemplateMismatch.suggestedBgmMode, 'tech_cyber');
});

test('optimizeBlueprintFrameBudget clears excess shadowBlur and zero-opacity shapes to resolve budget warnings', () => {
  const heavyShapes = [
    ...Array.from({ length: 30 }, (_, i) => ({
      kind: 'circle',
      x: 10 + (i % 10) * 8,
      y: 20 + Math.floor(i / 10) * 15,
      r: 3,
      fill: '#38BDF8',
      shadowBlur: 18,
      shadowColor: '#0EA5E9',
    })),
    { kind: 'rect', x: 0, y: 0, w: 10, h: 10, fill: '#000', opacity: 0 },
  ];

  const rawJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    format: { aspectRatio: '9:16' },
    shots: [
      {
        id: 's1',
        durationSec: 5,
        narration: 'Heavy glow test shot.',
        backgroundShapes: heavyShapes,
      },
    ],
  });

  const before = validateAndAutoFixBlueprint(rawJson);
  assert.ok(before.stats.maxShotShadowBlurShapes === 30);
  assert.ok(before.warnings.some((w) => w.code === 'SHADOW_BLUR_BUDGET_HIGH'));

  const optimized = optimizeBlueprintFrameBudget(rawJson);
  assert.equal(optimized.changed, true);
  assert.equal(optimized.prunedZeroOpacityShapes, 1);
  assert.ok(optimized.clearedShadowBlurs >= 10);

  const after = validateAndAutoFixBlueprint(optimized.fixedJsonText);
  assert.ok(after.stats.maxShotShadowBlurShapes <= 20);
  assert.equal(
    after.warnings.some((w) => w.code === 'SHADOW_BLUR_BUDGET_HIGH'),
    false,
    'SHADOW_BLUR_BUDGET_HIGH warning should clear after one-click optimization',
  );
});

// ============================================================================
// 4. High-ROI Fixes & Contracted Feature Wirings Tests
// ============================================================================

test('drawBrowserMotionFrame preserves caller preview DOMMatrix scale instead of wiping to identity', () => {
  const previewMatrix = { a: 0.375, b: 0, c: 0, d: 0.375, e: 0, f: 0 };
  const setTransformCalls: unknown[][] = [];
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const fakeCtx = {
    getTransform: () => previewMatrix,
    setTransform: (...args: unknown[]) => {
      setTransformCalls.push(args);
    },
    save: noop,
    restore: noop,
    clearRect: noop,
    fillRect: noop,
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
    fill: noop,
    stroke: noop,
    clip: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    transform: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (t: string) => ({ width: t.length * 10 }),
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    setLineDash: noop,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    filter: 'none',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  };

  drawBrowserMotionFrame({
    ctx: fakeCtx as unknown as CanvasRenderingContext2D,
    width: 1920,
    height: 1080,
    timeSec: 0.5,
    totalDurationSec: 4,
    scenes: [
      {
        index: 0,
        startSec: 0,
        endSec: 4,
        durationSec: 4,
        context: 'generic' as never,
        transitionKind: 'cut' as never,
        cleanKicker: '',
        cleanCaption: 'Test 16:9 preview frame',
        cleanNarration: 'Test 16:9 preview frame',
        words: [{ text: 'Test', startNorm: 0.02, endNorm: 0.25 }],
        scene: {
          scene_type: 'cosmic_hook',
          camera_move: 'zoom_in',
          duration_sec: 4,
          durationSec: 4,
          kicker: '',
          title: '',
          caption: 'Test 16:9 preview frame',
          narration: 'Test 16:9 preview frame',
          elevenlabs_script: 'Test 16:9 preview frame',
          houses: [],
          slices: [],
          accent_keyword: 'wealth',
          visual: 'Test',
        },
      },
    ],
    theme: BROWSER_MOTION_THEMES[0].id,
    brand: {
      brandName: 'TestBrand',
      footerUrl: '',
      visualPreset: 'storytelling',
      brandLogoDataUrl: '',
      brandPlacementMode: 'none',
    } as never,
    enableOutro: false,
    logoImage: null,
    globalBgImage: null,
    sceneImages: new Map(),
  });

  assert.ok(setTransformCalls.length >= 1, 'Expected setTransform to restore caller matrix');
  // Must NEVER wipe to (1, 0, 0, 1, 0, 0)
  const wipedToIdentity = setTransformCalls.some(
    (args) => args.length === 6 && args[0] === 1 && args[3] === 1 && args[4] === 0 && args[5] === 0,
  );
  assert.equal(wipedToIdentity, false, 'drawBrowserMotionFrame must NOT wipe caller DOMMatrix to identity');
  assert.equal(setTransformCalls[0][0], previewMatrix);
});

test('cinemaStyleStore preserves dialogueTurns speakerCharacterId/voiceProfile, shot polish fields, ikTargets, wheel partRoles, bgmStartSec, and emits _aiBuilderContract v4.4', () => {
  const inputJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Carriage Split Test',
    format: { aspectRatio: '16:9' },
    audio: { bgmEnabled: true, bgmMode: 'upload_bgm', bgmStartSec: 12.5 },
    shots: [
      {
        narration: 'राजा का रथ आगे बढ़ा।',
        durationSec: 6,
        autoFocusSpeaker: false,
        captionStrokeColor: '#09090B',
        captionStrokeWidth: 3.2,
        textOutline: true,
        lightDirectionDeg: 315,
        splitScreen: {
          layout: 'vertical',
          dividerColor: '#F59E0B',
          dividerWidth: 4,
          panels: [
            { id: 'left', title: 'दृश्य 1', canvasBaseColor: '#0F172A' },
            { id: 'right', title: 'दृश्य 2', canvasBaseColor: '#1E293B' },
          ],
        },
        dialogueTurns: [
          {
            speakerCharacterId: 'king_1',
            speaker: 'male',
            voiceProfile: 'male_deep',
            text: 'रथ तेज़ चलाओ!',
          },
        ],
        backgroundShapes: [
          {
            kind: 'text',
            x: 50,
            y: 20,
            text: 'शाही सवारी',
            textColor: '#FFFFFF',
            strokeColor: '#111827',
            textOutline: true,
          },
        ],
        layers: [
          {
            kind: 'text_callout',
            zDepth: 60,
            text: 'अध्याय 1',
            textColor: '#FEF3C7',
            strokeColor: '#0F172A',
            strokeWidth: 2.5,
            textOutline: true,
          },
        ],
        characters: [
          {
            characterId: 'king_1',
            name: 'King',
            role: 'educator',
            ikTargets: { rightHand: { x: 0.62, y: 0.48 } },
          },
        ],
        props: [
          {
            type: 'custom',
            fromX: 0.2,
            toX: 0.8,
            customShapes: [
              { kind: 'circle', cx: -30, cy: 20, r: 14, partRole: 'back_wheel', fill: '#78350F' },
              { kind: 'circle', cx: 30, cy: 20, r: 14, partRole: 'front_wheel', fill: '#78350F' },
            ],
          },
        ],
      },
    ],
  });

  const parsed = parseAndValidatePresetJson(inputJson);
  assert.equal(parsed.ok, true);
  assert.ok(parsed.preset);
  assert.equal(parsed.preset.audio?.bgmStartSec, 12.5);

  const shot = parsed.preset.shots?.[0];
  assert.ok(shot);
  assert.equal(shot.autoFocusSpeaker, false);
  assert.equal(shot.captionStrokeColor, '#09090B');
  assert.equal(shot.captionStrokeWidth, 3.2);
  assert.equal(shot.textOutline, true);
  assert.equal(shot.lightDirectionDeg, 315);
  assert.equal(shot.splitScreen?.layout, 'vertical');
  assert.equal(shot.splitScreen?.panels?.length, 2);
  assert.equal(shot.dialogueTurns?.length, 1);
  assert.equal(shot.dialogueTurns?.[0].speakerId, 'king_1');
  assert.equal(shot.dialogueTurns?.[0].speakerCharacterId, 'king_1');
  assert.equal(shot.dialogueTurns?.[0].voiceProfile, 'male_deep');
  assert.equal(shot.dialogueTurns?.[0].speaker, 'male');
  assert.equal(shot.backgroundShapes?.[0].strokeColor, '#111827');
  assert.equal(shot.backgroundShapes?.[0].textOutline, true);
  assert.equal(shot.layers?.[0].strokeColor, '#0F172A');
  assert.equal(shot.layers?.[0].strokeWidth, 2.5);
  assert.equal(shot.layers?.[0].textOutline, true);
  assert.deepEqual(shot.characters?.[0].ikTargets?.rightHand, { x: 0.62, y: 0.48 });
  assert.equal(shot.props?.[0].customShapes?.[0].partRole, 'back_wheel');
  assert.equal(shot.props?.[0].customShapes?.[1].partRole, 'front_wheel');

  // Style-only preset export emits _aiBuilderContract v4.4 (never legacy _aiStrictContract)
  const styleOnly = stripBlueprintToStyleOnlyPreset(parsed.preset);
  assert.equal(styleOnly._aiBuilderContract?.version, 'omniflow-ai-contract-v4.4');
  assert.equal(styleOnly._aiStrictContract, undefined);
});

test('buildStoryboardVoiceSpecs resolves speakerCharacterId fallback and prioritizes per-turn voiceProfile', () => {
  const doc = {
    title: 'Multi-Speaker Test',
    narration: 'Line one. Line two.',
    houses: [],
    slices: [],
    scenes: [
      {
        scene_type: 'cosmic_hook',
        camera_move: 'zoom_in',
        duration_sec: 6,
        title: '',
        caption: 'Line one.',
        narration: 'Line one. Line two.',
        elevenlabs_script: 'Line one. Line two.',
        houses: [],
        accent_keyword: 'gold',
        visual: 'Dialogue',
        customAnim: {
          blueprintShot: {
            narration: 'Line one. Line two.',
            characters: [
              { characterId: 'ravi', name: 'Ravi', role: 'educator', voiceProfile: 'male_youth' },
              { characterId: 'meera', name: 'Meera', role: 'seeker', voiceProfile: 'female_warm' },
            ],
            dialogueTurns: [
              { speakerCharacterId: 'ravi', voiceProfile: 'male_deep', speaker: 'male', text: 'Line one.' },
              { speakerCharacterId: 'meera', text: 'Line two.' },
            ],
          },
        },
      },
    ],
  } as unknown as NormalizedStoryboardDoc;

  const specs = buildStoryboardVoiceSpecs(doc);
  assert.equal(specs.length, 1);
  const turns = specs[0].dialogueTurns;
  assert.ok(turns && turns.length === 2);
  assert.equal(turns[0].speakerId, 'ravi');
  assert.equal(turns[0].voiceProfile, 'male_deep'); // per-turn override wins over char's male_youth
  assert.equal(turns[1].speakerId, 'meera');
  assert.equal(turns[1].voiceProfile, 'female_warm');
});

test('Custom vehicle/carriage wheel spin, directional lighting vector, split-screen rects, 2-bone IK, bgmStartSec clamp, static bg cache & font collector', () => {
  // 1. Custom wheel spin
  const carriageShapes = [
    { kind: 'rect' as const, x: -40, y: -15, w: 80, h: 30, fill: '#92400E' },
    { kind: 'circle' as const, cx: -28, cy: 20, r: 14, partRole: 'back_wheel' as const },
    { kind: 'circle' as const, cx: 28, cy: 20, r: 14, partRole: 'front_wheel' as const },
  ];
  assert.equal(hasCustomWheelPartRoles(carriageShapes), true);
  const spinRad = computePropWheelSpinRad({
    propType: 'custom',
    customShapes: carriageShapes,
    isMoving: true,
    displacementPx: 180,
    propSize: 160,
    effPropScale: 1,
    hasDrivingCharacter: false,
    globalSec: 2,
  });
  assert.ok(spinRad > 5, `Expected positive wheel spin radians for moving custom carriage, got ${spinRad}`);
  assert.equal(
    computePropWheelSpinRad({
      propType: 'custom',
      customShapes: [{ kind: 'rect', x: 0, y: 0, w: 20, h: 20 }],
      isMoving: true,
      displacementPx: 180,
      propSize: 160,
      effPropScale: 1,
      hasDrivingCharacter: false,
      globalSec: 2,
    }),
    0,
  );

  // 2. Directional lighting vector
  const rightLight = resolveLightDirectionVector({ lightDirectionDeg: 0 });
  assert.equal(rightLight.hasExplicit, true);
  assert.equal(rightLight.lx, 1);
  assert.equal(rightLight.ly, 0);
  assert.ok(rightLight.shadowSkewX < 0, 'Light from right should cast shadow toward left');
  const cardinalLight = resolveLightDirectionVector({ lightDirection: 'top_right' });
  assert.equal(cardinalLight.angleDeg, 315);
  assert.ok(cardinalLight.lx > 0 && cardinalLight.ly < 0);

  // 3. Split-screen panel geometry
  const vSplit = computeSplitScreenPanelRects('vertical', 1920, 1080, 2);
  assert.equal(vSplit.rects.length, 2);
  assert.equal(vSplit.rects[0].w, 960);
  assert.equal(vSplit.rects[1].x, 960);
  assert.equal(vSplit.dividers.length, 1);

  const gSplit = computeSplitScreenPanelRects('grid', 1000, 1000, 4);
  assert.equal(gSplit.rects.length, 4);
  assert.equal(gSplit.dividers.length, 2);

  // 4. 2-bone IK solver accuracy & clamping
  const solved = solveTwoBoneIk2D(0, 0, 30, 10, 25, 25, 1);
  const handErr = Math.hypot(solved.hx - 30, solved.hy - 10);
  assert.ok(handErr < 0.5, `Expected hand to reach target within 0.5 units, got err ${handErr}`);
  const upperLenActual = Math.hypot(solved.ex, solved.ey);
  assert.ok(Math.abs(upperLenActual - 25) < 0.2);

  const farSolved = solveTwoBoneIk2D(0, 0, 500, 0, 25, 25, 1);
  assert.ok(Number.isFinite(farSolved.ex) && Number.isFinite(farSolved.hx));
  assert.ok(farSolved.hx <= 50, 'Unreachable target must clamp gracefully to max reach');

  const localIk = resolveCharacterIkTargetLocal({ x: 0.6, y: 0.5 }, 500, 800, 1, 1, 1000, 1000);
  assert.ok(localIk && localIk.x === 100);

  // 5. BGM start offset clamp
  assert.equal(clampBgmStartOffsetSec(undefined, 60), 0);
  assert.equal(clampBgmStartOffsetSec(-5, 60), 0);
  assert.equal(clampBgmStartOffsetSec(15, 60), 15);
  assert.equal(clampBgmStartOffsetSec(99, 60), 58);
  assert.equal(clampBgmStartOffsetSec(5, 1.5), 0);

  // 6. Static background offscreen caching eligibility
  const staticList = Array.from({ length: 24 }, (_, i) => ({
    kind: 'rect' as const,
    x: i * 3,
    y: 10,
    w: 2,
    h: 5,
    fill: '#334155',
  }));
  assert.equal(isStaticBackgroundShapeList(staticList, 0, 0, 0), true);
  assert.equal(
    isStaticBackgroundShapeList(
      [...staticList, { kind: 'circle', x: 50, y: 50, r: 5, motion: { type: 'pulse' } }],
      0,
      0,
      0,
    ),
    false,
  );

  // 7. Asset library font collector
  const fams = collectBlueprintFontFamilies({
    title: 'Fonts',
    narration: 'Test',
    houses: [],
    slices: [],
    assetLibrary: {
      fonts: {
        display: { family: 'Cinzel', url: 'https://example.com/cinzel.woff2' },
        hindi: 'Kalam',
      },
    },
    scenes: [
      {
        scene_type: 'cosmic_hook',
        camera_move: 'zoom_in',
        duration_sec: 4,
        durationSec: 4,
        kicker: '',
        title: '',
        caption: 'Test',
        narration: 'Test',
        elevenlabs_script: 'Test',
        houses: [],
        slices: [],
        accent_keyword: 'wealth',
        visual: 'Test',
        customAnim: {
          blueprintShot: {
            narration: 'Test',
            backgroundShapes: [{ kind: 'text', text: 'Hi', fontFamily: 'Oswald' }],
          },
        },
      },
    ],
  } as unknown as NormalizedStoryboardDoc);
  assert.deepEqual(fams.sort(), ['Cinzel', 'Kalam', 'Oswald']);

  // 8. Duration bounds up to 180s preserved (not capped at legacy 20s/45s)
  const longDoc = {
    title: 'Long Shot',
    narration: 'Long meditative visual.',
    houses: [],
    slices: [],
    scenes: [
      {
        scene_type: 'cosmic_hook',
        camera_move: 'zoom_in',
        duration_sec: 120,
        durationSec: 120,
        kicker: '',
        title: '',
        caption: 'Long meditative visual.',
        narration: 'Long meditative visual.',
        elevenlabs_script: 'Long meditative visual.',
        houses: [],
        slices: [],
        accent_keyword: 'wealth',
        visual: 'Long',
      },
    ],
  } as unknown as NormalizedStoryboardDoc;
  const sanitizedLong = sanitizeAndNormalizeBlueprint(longDoc, {
    aspectRatio: '16:9',
    hasLockedExternalAudio: true,
    forceRun: true,
  });
  assert.equal(sanitizedLong.normalized.scenes[0].durationSec, 120);
  assert.equal(BLUEPRINT_CONTRACT_BOUNDS.durationSec.max, 180);
});

// ============================================================================
// 5. Runtime Render Fixes (Quadruped Species, Carriage True-Size, motionPath,
//    Exact Shot-Sum Duration Lock + 16:9/9:16 Aspect Sync, Name Pill Placement)
// ============================================================================

test('Quadruped species priority resolves all 9 quadruped species even when style is illustrated or cartoon', () => {
  const speciesList = [
    'horse',
    'bull',
    'dog',
    'wolf',
    'lion',
    'tiger',
    'elephant',
    'deer',
    'camel',
  ] as const;

  for (const sp of speciesList) {
    assert.equal(
      resolveQuadrupedSpecies({
        id: `char_${sp}`,
        name: sp,
        role: 'seeker',
        style: 'illustrated',
        species: sp,
      }),
      sp,
      `Expected species "${sp}" with style:"illustrated" to route to 4-legged quadruped renderer`,
    );
    assert.equal(
      resolveQuadrupedSpecies({
        id: `char_${sp}_cartoon`,
        name: sp,
        role: 'educator',
        style: 'cartoon',
        species: sp,
      }),
      sp,
    );
  }
  assert.equal(
    resolveQuadrupedSpecies({
      id: 'human_hero',
      name: 'मधुर',
      role: 'educator',
      style: 'illustrated',
    }),
    null,
  );
});

test('Custom vehicle/carriage (royal_baggi) detects life-size proportions while small handheld icons stay compact', () => {
  const royalBaggi = {
    type: 'custom' as const,
    propId: 'royal_baggi',
    scale: 1.0,
    customShapes: [
      { kind: 'rect' as const, x: -70, y: -35, w: 140, h: 48, fill: '#92400E' },
      { kind: 'rect' as const, x: -58, y: -74, w: 116, h: 40, fill: '#B45309' },
      { kind: 'circle' as const, cx: -46, cy: 24, r: 22, partRole: 'back_wheel' as const },
      { kind: 'circle' as const, cx: 46, cy: 24, r: 22, partRole: 'front_wheel' as const },
    ],
  };
  assert.equal(isCustomVehicleOrLargeProp(royalBaggi), true);

  const largeMultiPartNoKeywords = {
    type: 'custom' as const,
    propId: 'custom_float_01',
    customShapes: [
      { kind: 'rect' as const, x: -65, y: -20, w: 130, h: 40, fill: '#78350F' },
      { kind: 'rect' as const, x: -50, y: -55, w: 100, h: 35, fill: '#F59E0B' },
      { kind: 'circle' as const, cx: -40, cy: 26, r: 18, fill: '#1E293B' },
      { kind: 'circle' as const, cx: 40, cy: 26, r: 18, fill: '#1E293B' },
    ],
  };
  assert.equal(isCustomVehicleOrLargeProp(largeMultiPartNoKeywords), true);

  const smallHeldIcon = {
    type: 'custom' as const,
    propId: 'tiny_coin',
    attachTo: 'hero_1',
    customShapes: [{ kind: 'circle' as const, cx: 0, cy: 0, r: 16, fill: '#FACC15' }],
  };
  assert.equal(isCustomVehicleOrLargeProp(smallHeldIcon), false);
});

test('motionPath (fromX, toX, fromY, toY) interpolates smoothly across progress t and survives cinemaStyleStore sanitization', () => {
  const json = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Royal Baggi Parade',
    format: { aspectRatio: '16:9', width: 1920, height: 1080 },
    shots: [
      {
        narration: 'सफेद घोड़ा और शाही बग्गी आगे बढ़ रही है।',
        durationSec: 5.0,
        characters: [
          {
            id: 'white_horse',
            name: 'घोड़ा',
            species: 'horse',
            style: 'illustrated',
            action: 'walking',
            motionPath: { fromX: 0.18, toX: 0.68, fromY: 0.80, toY: 0.80, easing: 'linear' },
          },
        ],
        props: [
          {
            type: 'custom',
            propId: 'royal_baggi',
            motionPath: { fromX: 0.32, toX: 0.82, fromY: 0.78, toY: 0.78, easing: 'linear' },
            customShapes: [
              { kind: 'rect', x: -70, y: -35, w: 140, h: 48, fill: '#92400E' },
              { kind: 'circle', cx: -46, cy: 24, r: 22, partRole: 'back_wheel' },
              { kind: 'circle', cx: 46, cy: 24, r: 22, partRole: 'front_wheel' },
            ],
          },
        ],
      },
    ],
  });

  const parsed = parseAndValidatePresetJson(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.preset?.format?.aspectRatio, '16:9');
  const shot = parsed.preset?.shots?.[0];
  assert.ok(shot);
  assert.equal(shot.characters?.[0].species, 'horse');
  assert.deepEqual(shot.characters?.[0].motionPath, {
    fromX: 0.18,
    toX: 0.68,
    fromY: 0.8,
    toY: 0.8,
    easing: 'linear',
  });
  assert.deepEqual(shot.props?.[0].motionPath, {
    fromX: 0.32,
    toX: 0.82,
    fromY: 0.78,
    toY: 0.78,
    easing: 'linear',
  });

  const charEp = resolveEntityMotionEndpoints(shot.characters![0]);
  assert.equal(charEp.hasTravelX, true);
  const startPos = evaluateMotionPathPixelPosition({
    endpoints: charEp,
    fallbackX: 960,
    fallbackY: 864,
    progress: 0,
    defaultEasing: 'linear',
    width: 1920,
    height: 1080,
  });
  const midPos = evaluateMotionPathPixelPosition({
    endpoints: charEp,
    fallbackX: 960,
    fallbackY: 864,
    progress: 0.5,
    defaultEasing: 'linear',
    width: 1920,
    height: 1080,
  });
  const endPos = evaluateMotionPathPixelPosition({
    endpoints: charEp,
    fallbackX: 960,
    fallbackY: 864,
    progress: 1,
    defaultEasing: 'linear',
    width: 1920,
    height: 1080,
  });
  assert.ok(Math.abs(startPos.x - 1920 * 0.18) < 1);
  assert.ok(Math.abs(midPos.x - 1920 * 0.43) < 1);
  assert.ok(Math.abs(endPos.x - 1920 * 0.68) < 1);
  assert.ok(endPos.x > midPos.x && midPos.x > startPos.x);
});

test('Exact shot-sum export duration lock (14.5s & 16.0s never stretch to 40s) and 16:9 / 9:16 format.aspectRatio sync', () => {
  const raw145Json = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Royal Procession 14.5s',
    format: { aspectRatio: '16:9', width: 1920, height: 1080 },
    shots: [
      { id: 's1', durationSec: 4.5, narration: 'पहला दृश्य शुरू होता है।' },
      { id: 's2', durationSec: 5.0, narration: 'शाही बग्गी और सफेद घोड़ा निकलते हैं।' },
      { id: 's3', durationSec: 5.0, narration: 'मधुर मुस्कुराकर स्वागत करता है।' },
    ],
  });

  const dummyBrand = {
    brandName: 'Test',
    logoUrl: '',
    websiteCta: '',
    language: 'hi',
    visualPreset: 'storytelling',
    tone: 'warm',
    customTone: '',
  } as never;

  const repaired = validateAndRepairStoryboardJson(raw145Json, dummyBrand, {
    aspectRatio: '9:16',
    autoFixEnabled: true,
  });
  assert.equal(repaired.normalized.format?.aspectRatio, '16:9');
  assert.equal(repaired.normalized.scenes.length, 3);
  const sumAfterRepair = repaired.normalized.scenes.reduce((a, s) => a + (s.durationSec ?? s.duration_sec), 0);
  assert.equal(Number(sumAfterRepair.toFixed(2)), 14.5);

  const sanitized = sanitizeAndNormalizeBlueprint(repaired.normalized, {
    aspectRatio: '16:9',
    forceRun: true,
  });
  const sumAfterSanitize = sanitized.normalized.scenes.reduce((a, s) => a + (s.durationSec ?? s.duration_sec), 0);
  assert.equal(Number(sumAfterSanitize.toFixed(2)), 14.5);

  const budgeted = enforceDurationAndWordBudget(sanitized.normalized.scenes, 'reel_60s');
  const sumAfterBudget = budgeted.reduce((a, s) => a + (s.durationSec ?? s.duration_sec), 0);
  assert.equal(Number(sumAfterBudget.toFixed(2)), 14.5);

  // Silent export locks strictly to 14.5s (never padded to 40s)
  const compiledSilent = compileTimedStoryboard(sanitized.normalized, null, 'storytelling', 0, 0);
  assert.equal(compiledSilent.totalDurationSec, 14.5);

  // Per-shot TTS shorter than authored (4.1 + 4.7 + 4.5 + lead 0.25 + 2*0.15 pauses + 0.25 outro = 14.1s)
  // locks strictly 1:1 to measured spoken audio so Shot 2 voiceover NEVER spills into Shot 1's caption!
  const compiledShorterTts = compileTimedStoryboard(
    sanitized.normalized,
    13.6,
    'storytelling',
    0.25,
    0.25,
    [4.1, 4.7, 4.5],
    0.15,
  );
  assert.equal(compiledShorterTts.totalDurationSec, 14.1);
  assert.equal(compiledShorterTts.scenes[0]?.startSec, 0);
  assert.equal(Number(compiledShorterTts.scenes[0]?.endSec.toFixed(2)), 4.5);
  assert.equal(Number(compiledShorterTts.scenes[1]?.startSec.toFixed(2)), 4.5);
  assert.equal(Number(compiledShorterTts.scenes[1]?.endSec.toFixed(2)), 9.35);

  // Per-shot TTS longer on shot 2 (4.1 + 5.8 + 4.5 + 0.25 + 0.30 + 0.25 = 15.2s) expands strictly 1:1
  const compiledLongerTts = compileTimedStoryboard(
    sanitized.normalized,
    15.2,
    'storytelling',
    0.25,
    0.25,
    [4.1, 5.8, 4.5],
    0.15,
  );
  assert.equal(compiledLongerTts.totalDurationSec, 15.2);
});

test('Character name pill sits strictly below shoes, flips above head when bottom HUD is tight, and widens for Hindi "मधुर"', () => {
  // 1. Ample lower space -> pill top strictly below shoes (>= footY + shoeClearance + 10)
  const footY = 760;
  const headTopY = 540;
  const scale = 1.1;
  const below = computeCharacterNamePillLayout({
    text: 'मधुर',
    measuredTextWidth: 48,
    labelFontSize: 16,
    charScale: scale,
    footY,
    headTopY,
    safeMinY: 120,
    safeMaxY: 960,
    bottomHudTopY: 940,
    maxAllowedPillW: 360,
    crowdCount: 2,
  });
  assert.equal(below.placedAboveHead, false);
  assert.equal(below.isIndic, true);
  const expectedShoeClearance = Math.round(Math.max(8, 10 * scale));
  const pillTopY = below.centerY - below.pillH * 0.5;
  assert.ok(
    pillTopY >= footY + expectedShoeClearance + 10 - 0.5,
    `Expected pill top (${pillTopY}) strictly below shoes (${footY + expectedShoeClearance + 10})`,
  );
  // Generous Hindi auto-width: pillW must comfortably exceed measured width + shaping buffer so "मधुर" never clips
  assert.ok(
    below.pillW >= Math.ceil(48 * 1.14 + 16 * 0.45) + below.pillPadX * 2 - 1,
    `Expected wide Hindi capsule for "मधुर", got pillW=${below.pillW}, padX=${below.pillPadX}`,
  );
  assert.ok(below.textMaxWidth > 48 * 1.14, 'textMaxWidth must never crush Hindi characters');

  // 2. Tight bottom clearance above captions -> automatically flips cleanly above head (headTopY - 12px)
  const flipped = computeCharacterNamePillLayout({
    text: 'मधुर',
    measuredTextWidth: 48,
    labelFontSize: 16,
    charScale: scale,
    footY: 860,
    headTopY: 640,
    safeMinY: 120,
    safeMaxY: 880,
    bottomHudTopY: 875,
    maxAllowedPillW: 360,
    crowdCount: 2,
  });
  assert.equal(flipped.placedAboveHead, true);
  const flippedBottomY = flipped.centerY + flipped.pillH * 0.5;
  assert.ok(
    flippedBottomY <= 640 - 12 + 0.5,
    `Expected flipped pill bottom (${flippedBottomY}) cleanly above head (${640 - 12})`,
  );
});

// ============================================================================
// 6. 8-Point Stability & Fidelity Regression Tests
// ============================================================================

test('Arc { cx, cy } and { x, y } align cleanly in validator, and external/local PNG/WebP partRole images pass validation without BROKEN_MEDIA_REF', () => {
  const rawJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Arc & Modular PNG Test',
    assetLibrary: {
      media: {
        banner: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      },
    },
    shots: [
      {
        id: 's1',
        durationSec: 4,
        narration: 'Modular character and arc test.',
        characters: [
          {
            id: 'hero',
            name: 'Hero',
            style: 'custom',
            facing: 'right',
            customShapes: [
              { kind: 'image', partRole: 'head', src: 'https://cdn.example.com/hero_head.webp', x: 0, y: -56, w: 46, h: 46 },
              { kind: 'image', partRole: 'torso', src: '/assets/hero_torso.png', x: 0, y: 0, w: 50, h: 64 },
              { kind: 'arc', partRole: 'decor', cx: 12, cy: -10, r: 16, startDeg: 0, endDeg: 180, stroke: '#F59E0B' },
              { kind: 'arc', partRole: 'decor', x: -12, y: -10, r: 16, startDeg: 180, endDeg: 360, stroke: '#F59E0B' },
            ],
          },
        ],
      },
    ],
  });

  const res = validateAndAutoFixBlueprint(rawJson);
  assert.equal(res.errors.length, 0, `Unexpected errors: ${JSON.stringify(res.errors)}`);
  const shapes = (
    ((res.fixedObject as { shots: Array<{ characters: Array<{ customShapes: Array<Record<string, unknown>> }> }> }).shots[0]
      .characters[0].customShapes)
  );
  assert.equal(shapes[2].x, 12);
  assert.equal(shapes[2].y, -10);
  assert.equal(shapes[2].cx, 12);
  assert.equal(shapes[2].cy, -10);
  assert.equal(shapes[3].cx, -12);
  assert.equal(shapes[3].cy, -10);
});

test('12-24 character crowds distribute smoothly across 0.06..0.94 without stacking on 0.82, and seated riders stay un-clamped with name pills at headTopY - 12px', () => {
  const dummyBrand = {
    brandName: 'CrowdTest',
    logoUrl: '',
    websiteCta: '',
    language: 'en',
    visualPreset: 'storytelling',
    tone: 'warm',
    customTone: '',
  } as never;

  const crowd18 = Array.from({ length: 18 }, (_, i) => ({
    id: `villager_${i}`,
    name: `V${i}`,
    role: 'seeker',
    x: 0.5, // intentionally overlapping so sanitizer spreads them
    y: 0.82,
  }));
  const rawCrowdJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Festival Crowd',
    format: { aspectRatio: '16:9', width: 1920, height: 1080 },
    shots: [
      {
        id: 'crowd_1',
        durationSec: 5,
        narration: 'Eighteen villagers gather across the square.',
        characters: crowd18,
      },
    ],
  });

  const repaired = validateAndRepairStoryboardJson(rawCrowdJson, dummyBrand, {
    aspectRatio: '16:9',
    autoFixEnabled: true,
  });
  const sanitized = sanitizeAndNormalizeBlueprint(repaired.normalized, {
    aspectRatio: '16:9',
    forceRun: true,
  });
  const xs = (sanitized.normalized.scenes[0].customAnim?.blueprintShot?.characters || []).map((c) => c.x ?? 0);
  assert.equal(xs.length, 18);
  assert.ok(Math.abs(xs[0] - 0.06) <= 0.01, `Expected leftmost crowd char near 0.06, got ${xs[0]}`);
  assert.ok(Math.abs(xs[xs.length - 1] - 0.94) <= 0.01, `Expected rightmost crowd char near 0.94, got ${xs[xs.length - 1]}`);
  const uniqueXs = new Set(xs.map((v) => v.toFixed(3)));
  assert.equal(uniqueXs.size, 18, 'All 18 crowd characters must occupy distinct horizontal positions');

  // Seated rider name pill strictly anchors above head at headTopY - 12px
  const riderPill = computeCharacterNamePillLayout({
    text: 'Raja',
    measuredTextWidth: 44,
    labelFontSize: 15,
    charScale: 1.0,
    footY: 780,
    headTopY: 560,
    safeMinY: 120,
    safeMaxY: 960,
    bottomHudTopY: 940,
    maxAllowedPillW: 320,
    crowdCount: 2,
    preferAboveHead: true,
  });
  assert.equal(riderPill.placedAboveHead, true);
  assert.ok(
    riderPill.centerY + riderPill.pillH * 0.5 <= 560 - 12 + 0.5,
    `Seated rider name pill must sit at headTopY - 12px`,
  );
});

test('computeSpeakerAutoFocusAdjustment reaches 1.12x zoom on off-center speakers and computeDialogueBubbleMinY clamps strictly below active top headers (y >= headerBottom + 14px)', () => {
  const focusAdj = computeSpeakerAutoFocusAdjustment({
    width: 1920,
    height: 1080,
    hasManualCameraOverride: false,
    speakerAutoFocus: {
      hasMultipleCharacters: true,
      isActiveSpeech: true,
      activeSpeakerNormX: 0.2,
      prevSpeakerNormX: 0.8,
      turnProgress: 0.9,
      isTurnTransition: true,
    },
  });
  assert.equal(focusAdj.active, true);
  assert.ok(
    focusAdj.zoomMultiplier >= 1.11 && focusAdj.zoomMultiplier <= 1.121,
    `Expected ~1.12x zoom on off-center speaker, got ${focusAdj.zoomMultiplier}`,
  );
  assert.ok(focusAdj.panOffsetX > 0, 'Left speaker must pan positively toward center');

  const headerShot: BlueprintShotSpec = {
    narration: 'Header clamp test.',
    badge: 'CHAPTER 1',
    title: 'The Royal Court',
    backgroundShapes: [
      { kind: 'text', x: 50, y: 20, text: 'ROYAL ANNOUNCEMENT', fontSize: 36 },
    ],
  };
  const headerBottom = 1080 * 0.2 + Math.max(22, 36 * (1080 / 720) * 1.45) * 0.5;
  const minBubbleY = computeDialogueBubbleMinY({
    width: 1920,
    height: 1080,
    isPortrait: false,
    shot: headerShot,
  });
  assert.ok(
    minBubbleY >= Math.ceil(headerBottom + 14),
    `Expected dialogue bubble minY (${minBubbleY}) >= headerBottom + 14 (${Math.ceil(headerBottom + 14)})`,
  );
});

test('buildVerticalSplitPanelShots maps left (x < 0.5) and right (x >= 0.5) stage halves into vertical panels instead of duplicating the full scene', () => {
  const splitShot: BlueprintShotSpec = {
    narration: 'Two rivals face off across the split screen.',
    splitScreen: {
      layout: 'vertical',
      panels: [{ title: 'Left Side' }, { title: 'Right Side' }],
    },
    characters: [
      { id: 'left_hero', name: 'Left Hero', role: 'educator', x: 0.25, y: 0.82 },
      { id: 'right_rival', name: 'Right Rival', role: 'seeker', x: 0.75, y: 0.82 },
    ],
    props: [
      { type: 'scroll', propId: 'left_prop', x: 0.2, y: 0.5 },
      { type: 'trophy', propId: 'right_prop', x: 0.8, y: 0.5 },
    ],
    dialogueTurns: [
      { speakerCharacterId: 'left_hero', text: 'I stand on the left.' },
      { speakerCharacterId: 'right_rival', text: 'I stand on the right.' },
    ],
  };

  const [leftPanel, rightPanel] = buildVerticalSplitPanelShots(splitShot);
  assert.equal(leftPanel.characters?.length, 1);
  assert.equal(leftPanel.characters?.[0].id, 'left_hero');
  assert.equal(leftPanel.characters?.[0].x, 0.5);
  assert.equal(leftPanel.props?.length, 1);
  assert.equal(leftPanel.props?.[0].propId, 'left_prop');
  assert.equal(leftPanel.dialogueTurns?.length, 1);
  assert.equal(leftPanel.dialogueTurns?.[0].speakerCharacterId, 'left_hero');

  assert.equal(rightPanel.characters?.length, 1);
  assert.equal(rightPanel.characters?.[0].id, 'right_rival');
  assert.equal(rightPanel.characters?.[0].x, 0.5);
  assert.equal(rightPanel.props?.length, 1);
  assert.equal(rightPanel.props?.[0].propId, 'right_prop');
  assert.equal(rightPanel.dialogueTurns?.length, 1);
  assert.equal(rightPanel.dialogueTurns?.[0].speakerCharacterId, 'right_rival');
});

test('capEntityShapesPreservingCoreRoles preserves all core structural body/face partRoles on high-shape (400-1200+) entities and explicit shots[] wins over stale scenes[]', () => {
  const decorBurst = Array.from({ length: 1300 }, (_, i) => ({
    kind: 'circle',
    partRole: 'decor',
    x: i % 40,
    y: Math.floor(i / 40),
    r: 2,
  }));
  const coreTail = [
    { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 22 },
    { kind: 'circle', partRole: 'eyes', x: -6, y: -58, r: 3 },
    { kind: 'arc', partRole: 'mouth', cx: 0, cy: -48, r: 6 },
    { kind: 'rect', partRole: 'torso', x: -16, y: -32, w: 32, h: 48 },
    { kind: 'rect', partRole: 'left_arm', x: -24, y: -30, w: 8, h: 36 },
    { kind: 'rect', partRole: 'right_arm', x: 16, y: -30, w: 8, h: 36 },
    { kind: 'rect', partRole: 'left_leg', x: -12, y: 16, w: 10, h: 40 },
    { kind: 'rect', partRole: 'right_leg', x: 2, y: 16, w: 10, h: 40 },
  ];
  const combined = [...decorBurst, ...coreTail];
  const capped = capEntityShapesPreservingCoreRoles(combined, BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes);
  assert.equal(capped.length, BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes);
  const keptRoles = new Set(capped.map((s) => s.partRole));
  for (const required of ['head', 'eyes', 'mouth', 'torso', 'left_arm', 'right_arm', 'left_leg', 'right_leg']) {
    assert.ok(keptRoles.has(required), `Core structural role "${required}" must be preserved when capping high-shape entity`);
  }

  // Imported Blueprint JSON with explicit shots[] must override stale cached scenes[]
  const dummyBrand = {
    brandName: 'ImportTest',
    logoUrl: '',
    websiteCta: '',
    language: 'en',
    visualPreset: 'storytelling',
    tone: 'warm',
    customTone: '',
  } as never;
  const mixedImportJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Fresh Import',
    scenes: [{ title: 'STALE_CACHED_SHOT', narration: 'Old cached narration', durationSec: 9 }],
    shots: [
      { id: 'new_1', title: 'Fresh Shot One', narration: 'Brand new shot one.', durationSec: 4 },
      { id: 'new_2', title: 'Fresh Shot Two', narration: 'Brand new shot two.', durationSec: 4 },
    ],
  });
  const parsed = validateAndRepairStoryboardJson(mixedImportJson, dummyBrand, {
    aspectRatio: '16:9',
    autoFixEnabled: true,
  });
  assert.equal(parsed.normalized.scenes.length, 2);
  assert.equal(parsed.normalized.scenes[0].title, 'Fresh Shot One');
  assert.equal(parsed.normalized.scenes[1].title, 'Fresh Shot Two');
});

test('sanitizeAndNormalizeBlueprint preserves elevated Y for seated/driving riders on moving chariots without pulling them down', () => {
  const doc = {
    title: 'Chariot Rider Elevation Test',
    format: { aspectRatio: '16:9' },
    elevenlabs_script: 'The rider steers the royal chariot.',
    scenes: [
      {
        scene_type: 'cosmic_hook',
        duration_sec: 5,
        durationSec: 5,
        title: 'Chariot Shot',
        caption: 'Chariot Shot',
        narration: 'The rider steers the royal chariot.',
        elevenlabs_script: 'The rider steers the royal chariot.',
        kicker: '',
        visual: 'Chariot moving right',
        camera_move: 'zoom_in',
        houses: [],
        slices: [],
        accent_keyword: 'wealth',
        customAnim: {
          blueprintShot: {
            sceneType: 'cartoon_story',
            background: 'custom',
            narration: 'The rider steers the royal chariot.',
            characters: [
              {
                id: 'charioteer',
                name: 'Arjuna',
                role: 'educator',
                pose: 'seated',
                action: 'driving',
                x: 0.35,
                y: 0.58,
                fromX: 0.2,
                toX: 0.72,
              },
            ],
            props: [
              {
                type: 'custom',
                label: 'Royal Chariot',
                fromX: 0.2,
                toX: 0.72,
                y: 0.78,
                customShapes: [
                  { kind: 'circle', cx: -28, cy: 20, r: 16, partRole: 'back_wheel', fill: '#78350F' },
                  { kind: 'circle', cx: 28, cy: 20, r: 16, partRole: 'front_wheel', fill: '#78350F' },
                ],
              },
            ],
          },
        },
      },
    ],
  } as unknown as NormalizedStoryboardDoc;

  const sanitized = sanitizeAndNormalizeBlueprint(doc, { aspectRatio: '16:9', forceRun: true });
  const rider = sanitized.normalized.scenes[0].customAnim?.blueprintShot?.characters?.[0];
  assert.ok(rider);
  assert.equal(rider.y, 0.58, 'Seated/driving rider elevated Y (0.58) must not be pulled down to ground 0.78..0.88');
});

test('cinemaStyleStore parseAndValidatePresetJson preserves core body/face partRoles when entity shapes exceed 1200', () => {
  const filler = Array.from({ length: 1260 }, (_, i) => ({
    kind: 'circle',
    partRole: 'decor',
    x: (i % 40) - 20,
    y: Math.floor(i / 40) - 20,
    r: 1.5,
    fill: '#F59E0B',
  }));
  const coreParts = [
    { kind: 'image', partRole: 'head', x: 0, y: -54, w: 36, h: 36, src: 'https://example.com/head.png' },
    { kind: 'circle', partRole: 'eyes', x: -6, y: -56, r: 3, fill: '#111827' },
    { kind: 'arc', partRole: 'mouth', cx: 0, cy: -48, r: 6, stroke: '#7F1D1D' },
    { kind: 'image', partRole: 'torso', x: 0, y: -12, w: 42, h: 52, src: 'https://example.com/torso.webp' },
  ];
  const presetJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'High-Shape Core Role Preservation',
    shots: [
      {
        narration: 'High-detail modular hero test.',
        durationSec: 4,
        characters: [
          {
            id: 'hero_hi',
            name: 'Hero',
            customShapes: [...filler, ...coreParts],
          },
        ],
      },
    ],
  });

  const parsed = parseAndValidatePresetJson(presetJson);
  assert.equal(parsed.ok, true);
  const shapes = parsed.preset?.shots?.[0]?.characters?.[0]?.customShapes || [];
  assert.equal(shapes.length, BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes);
  const roles = new Set(shapes.map((s) => s.partRole));
  for (const role of ['head', 'eyes', 'mouth', 'torso']) {
    assert.ok(roles.has(role as never), `Preset sanitizer must keep core role "${role}" on >1200 shape entity`);
  }
});

test('evaluatePartKeyframeMap keeps granular 16-joint limb sub-roles independent while preserving coarse limb fallback', () => {
  const kfMap = evaluatePartKeyframeMap(
    [
      { partRole: 'left_upper_arm', t: 0, rotationDeg: 0 },
      { partRole: 'left_upper_arm', t: 1, rotationDeg: -40 },
      { partRole: 'left_forearm', t: 0, rotationDeg: 0 },
      { partRole: 'left_forearm', t: 1, rotationDeg: 60 },
      { partRole: 'left_hand', t: 0, rotationDeg: 0 },
      { partRole: 'left_hand', t: 1, rotationDeg: 20 },
      { partRole: 'right_arm', t: 0, rotationDeg: 0 },
      { partRole: 'right_arm', t: 1, rotationDeg: 30 },
    ],
    1.0,
  );
  assert.ok(kfMap);
  const upper = kfMap.get('left_upper_arm');
  const forearm = kfMap.get('left_forearm');
  const hand = kfMap.get('left_hand');
  const rightArm = kfMap.get('right_arm');
  assert.ok(upper && forearm && hand && rightArm);
  assert.ok(Math.abs(upper.rotationRad - (-40 * Math.PI) / 180) < 0.001);
  assert.ok(Math.abs(forearm.rotationRad - (60 * Math.PI) / 180) < 0.001);
  assert.ok(Math.abs(hand.rotationRad - (20 * Math.PI) / 180) < 0.001);
  assert.ok(Math.abs(rightArm.rotationRad - (30 * Math.PI) / 180) < 0.001);
});

test('Sample Master Blueprint v4.4 aligns 100% with _aiBuilderContract v4.4, validates cleanly with 0 errors/warnings, and round-trips language, seo, 4:5/1:1, minimal assetRef cast, FX & legacy shot.speaker', () => {
  const sample = createSampleMasterBlueprintFile();
  const contract = sample._aiBuilderContract;
  assert.equal(sample.schemaVersion, 'omniflow-master-blueprint-v4');
  assert.equal(contract?.version, 'omniflow-ai-contract-v4.4');
  assert.equal(sample.language, 'hi');
  assert.ok(sample.seo && sample.seo.title.includes('[Sample') && sample.seo.hashtags.length > 0);
  assert.ok(sample.assetLibrary?.backgrounds?.aurora_story_stage);
  assert.ok(sample.assetLibrary?.characters?.story_guide);
  assert.ok(sample.assetLibrary?.characters?.mentor_neha);
  assert.ok(sample.assetLibrary?.props?.golden_compass_orb);
  assert.ok(sample.assetLibrary?.props?.focus_beacon_prism);
  assert.ok(sample.assetLibrary?.media?.studio_emblem);
  assert.ok(sample.assetLibrary?.fonts?.display && sample.assetLibrary?.fonts?.body);

  // Verify complete codebase-accurate enums (keeping legacy compatibility), sceneFields & structured minimalExample.canvasGradient
  assert.ok(contract?.enums.sceneTypes.includes('comparison_card'));
  assert.ok(contract?.enums.cameraMoves.includes('zoom_in') && contract.enums.cameraMoves.includes('slow_dolly'));
  assert.ok(contract?.enums.visualPresets.includes('storytelling'));
  assert.ok(contract?.enums.bgmModes.includes('cinematic_rise'));
  assert.ok(contract?.enums.voiceModes.includes('hi_dialogue_swara_madhur'));
  assert.ok(contract?.enums.characterPresets.includes('corporate_mentor'));
  for (const p of ['lightbulb', 'diya', 'lotus', 'kundali_wheel']) {
    assert.ok(contract?.enums.propTypes.includes(p), `Expected propTypes enum to include "${p}"`);
  }
  assert.ok(contract?.sceneFields.cardAndDiagramFields.includes('houseMarkers'));
  assert.ok(contract?.sceneFields.cardAndDiagramFields.includes('highlightCallout'));
  const minGrad = contract?.minimalExample?.canvasGradient as Record<string, unknown> | undefined;
  assert.equal(minGrad?.type, 'linear');
  assert.ok(Array.isArray(minGrad?.stops) && (minGrad.stops as unknown[]).length >= 2);
  assert.equal((contract?.minimalExample as Record<string, unknown>)?.sceneType, 'custom');

  // Verify 100% custom zero-preset beats (title: "", badge: ""), no duplicate shot.speaker, minimal assetRef cast, and working FX/transitions/emitters
  const shots = sample.shots || [];
  assert.equal(shots.length, 3);
  for (const sh of shots) {
    assert.equal(sh.sceneType, 'custom', 'Sample shots must showcase 100% custom scenes (no comparison_card/diagram presets)');
    assert.equal(sh.title, '');
    assert.equal(sh.badge, '');
    assert.equal(sh.speaker, undefined, 'Sample shots must not emit duplicate top-level shot.speaker');
    assert.ok(sh.transition && sh.sfx, 'Sample shots should demonstrate working transition & sfx');
    for (const ch of sh.characters || []) {
      assert.ok(ch.assetRef, 'Sample shot characters must use reusable assetRef');
      assert.equal(ch.name, undefined, 'Sample shot characters must not duplicate name');
      assert.equal(ch.role, undefined, 'Sample shot characters must not duplicate role');
      assert.equal(ch.style, undefined, 'Sample shot characters must not duplicate style');
      assert.equal(ch.characterPreset, undefined, 'Sample shot characters must not duplicate characterPreset');
      assert.equal(ch.appearance, undefined, 'Sample shot characters must not duplicate appearance metadata');
      assert.equal(ch.customShapes, undefined, 'Sample shot characters must not duplicate customShapes');
      assert.equal(ch.voiceProfile, undefined, 'Sample shot characters must not duplicate voiceProfile');
    }
  }
  assert.equal(shots[0].dialogueTurns?.length, 2);
  assert.equal(shots[0].dialogueTurns?.[0]?.voiceProfile, undefined, 'dialogueTurns[0] must inherit voiceProfile from assetLibrary.characters.story_guide');
  assert.equal(shots[0].dialogueTurns?.[1]?.voiceProfile, undefined, 'dialogueTurns[1] must inherit voiceProfile from assetLibrary.characters.mentor_neha');
  assert.equal(shots[0].ambientEffect, 'sun_dust');
  assert.equal(shots[2].ambientEffect, 'sparks');
  assert.ok(Array.isArray(shots[2].particleEmitters) && shots[2].particleEmitters.length === 1);

  const sampleJson = JSON.stringify(sample);
  const validation = validateAndAutoFixBlueprint(sampleJson);
  assert.equal(validation.ok, true, `Sample Master Blueprint failed validation: ${JSON.stringify(validation.errors)}`);
  assert.equal(validation.errors.length, 0, `Expected 0 errors, got: ${JSON.stringify(validation.errors)}`);
  assert.equal(validation.warnings.length, 0, `Expected 0 warnings, got: ${JSON.stringify(validation.warnings)}`);
  assert.equal(validation.autoFixes.length, 0, `Expected 0 autoFixes, got: ${JSON.stringify(validation.autoFixes)}`);
  assert.equal(validation.stats.detectedAspectRatio, '9:16');
  assert.ok(validation.stats.assetLibraryEntries >= 7);

  // Round-trip through parseAndValidatePresetJson with 4:5 aspect ratio — verifies true assetRef expansion & post-merge speaker inference
  const sample45 = {
    ...sample,
    format: { aspectRatio: '4:5', width: 1080, height: 1350, fps: 30 },
  };
  const parsed45 = parseAndValidatePresetJson(JSON.stringify(sample45));
  assert.equal(parsed45.ok, true);
  assert.equal(parsed45.preset?.format?.aspectRatio, '4:5');
  assert.equal(parsed45.preset?.language, 'hi');
  assert.equal(parsed45.preset?.seo?.title, sample.seo?.title);
  assert.ok(parsed45.preset?.assetLibrary?.fonts);
  const resolvedShot1 = parsed45.preset?.shots?.[0];
  assert.equal(resolvedShot1?.characters?.[0]?.name, 'Aarav');
  assert.equal(resolvedShot1?.characters?.[0]?.voiceProfile, 'male_deep');
  assert.equal(resolvedShot1?.characters?.[0]?.style, 'custom');
  const resolvedShot2 = parsed45.preset?.shots?.[1];
  assert.equal(resolvedShot2?.speaker, 'female', 'Omitted shot.speaker must auto-infer from resolved mentor_neha assetRef');
  assert.equal(resolvedShot2?.characters?.[0]?.name, 'Neha');
  assert.equal(resolvedShot2?.characters?.[0]?.voiceProfile, 'female_warm');
  assert.equal(resolvedShot2?.characters?.[0]?.style, 'custom');
  assert.equal(resolvedShot2?.characters?.[0]?.characterPreset, undefined);
  assert.equal(resolvedShot2?.transition, 'smooth_fade');
  assert.equal(resolvedShot2?.sfx, 'whoosh');
  const resolvedShot3 = parsed45.preset?.shots?.[2];
  assert.equal(resolvedShot3?.speaker, 'male');
  assert.equal(resolvedShot3?.characters?.[0]?.name, 'Aarav');
  assert.equal(resolvedShot3?.characters?.[0]?.voiceProfile, 'male_deep');
  assert.equal(resolvedShot3?.ambientEffect, 'sparks');
  assert.equal(resolvedShot3?.particleEmitters?.[0]?.shape, 'spark');

  // Verify buildStoryboardVoiceSpecs inherits per-turn voiceProfile from hydrated assetLibrary.characters & honors explicit overrides
  const sampleVoiceSpecs = buildStoryboardVoiceSpecs({
    scenes: (parsed45.preset?.shots || []).map((shot, idx) => ({
      id: `sample_shot_${idx + 1}`,
      title: shot.title || '',
      narration: shot.narration,
      captionText: shot.captionText || shot.narration,
      durationSec: shot.durationSec || 5,
      speaker: shot.speaker,
      speakerCharacterId: shot.speakerCharacterId,
      customAnim: { blueprintShot: shot },
    })),
  } as unknown as Parameters<typeof buildStoryboardVoiceSpecs>[0]);
  assert.equal(sampleVoiceSpecs[0]?.dialogueTurns?.length, 2);
  assert.equal(sampleVoiceSpecs[0]?.dialogueTurns?.[0]?.voiceProfile, 'male_deep');
  assert.equal(sampleVoiceSpecs[0]?.dialogueTurns?.[0]?.speaker, 'male');
  assert.equal(sampleVoiceSpecs[0]?.dialogueTurns?.[1]?.voiceProfile, 'female_warm');
  assert.equal(sampleVoiceSpecs[0]?.dialogueTurns?.[1]?.speaker, 'female');

  const overrideTurnVoiceSpecs = buildStoryboardVoiceSpecs({
    scenes: [
      {
        id: 'override_turn_shot',
        title: '',
        narration: 'Override turn check.',
        captionText: 'Override turn check.',
        durationSec: 4,
        speakerCharacterId: 'story_guide',
        customAnim: {
          blueprintShot: {
            ...resolvedShot1,
            dialogueTurns: [
              { speakerCharacterId: 'story_guide', voiceProfile: 'male_elder', text: 'Explicit turn override.' },
            ],
          },
        },
      },
    ],
  } as unknown as Parameters<typeof buildStoryboardVoiceSpecs>[0]);
  assert.equal(overrideTurnVoiceSpecs[0]?.dialogueTurns?.[0]?.voiceProfile, 'male_elder');

  const val45 = validateAndAutoFixBlueprint(JSON.stringify(sample45));
  assert.equal(val45.stats.detectedAspectRatio, '4:5');

  // Legacy v4/v4.3 JSON with explicit shot.speaker stays 100% backward-compatible
  const legacyParsed = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Legacy v4.3 Compatibility Check',
      shots: [{ narration: 'Legacy male narrator beat.', durationSec: 4, speaker: 'male', isNarrator: true }],
    }),
  );
  assert.equal(legacyParsed.ok, true);
  assert.equal(legacyParsed.preset?.shots?.[0]?.speaker, 'male');

  // Also verify 1:1 square detection
  const sample11 = {
    ...sample,
    format: { aspectRatio: '1:1', width: 1080, height: 1080, fps: 30 },
  };
  const val11 = validateAndAutoFixBlueprint(JSON.stringify(sample11));
  assert.equal(val11.stats.detectedAspectRatio, '1:1');
});

// ============================================================================
// 25. Stress-Test Visual/Layout Polish Regression Suite
// ============================================================================

test('Quadruped horse props stay visible (standalone & harnessed with chariot) and seated riders align cleanly to vehicle seat height', () => {
  // 1) Sanitizer preserves species: "horse" on type: "custom" props
  const parsed = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Chariot Horse Stress Test',
      shots: [
        {
          narration: 'सारथी रथ चला रहा है।',
          durationSec: 5,
          characters: [
            { id: 'sarathi', name: 'Sarathi', role: 'hero', pose: 'seated', action: 'driving', fromX: 0.22, toX: 0.72, y: 0.50 },
          ],
          props: [
            { id: 'horse_1', type: 'custom', species: 'horse', fromX: 0.34, toX: 0.84, y: 0.78 },
            {
              id: 'chariot_1',
              type: 'custom',
              species: 'horse',
              fromX: 0.22,
              toX: 0.72,
              y: 0.78,
              customShapes: [
                { kind: 'rect', x: -45, y: -20, w: 90, h: 36, fill: '#92400E' },
                { kind: 'circle', cx: -28, cy: 22, r: 16, partRole: 'back_wheel', fill: '#78350F' },
                { kind: 'circle', cx: 28, cy: 22, r: 16, partRole: 'front_wheel', fill: '#78350F' },
              ],
            },
          ],
        },
      ],
    }),
  );
  assert.equal(parsed.ok, true);
  const horseProp = parsed.preset?.shots?.[0]?.props?.[0];
  const chariotHorseProp = parsed.preset?.shots?.[0]?.props?.[1];
  assert.equal(horseProp?.species, 'horse');
  assert.deepEqual(shouldRenderProceduralQuadrupedProp(horseProp), {
    species: 'horse',
    mode: 'standalone',
  });
  assert.deepEqual(shouldRenderProceduralQuadrupedProp(chariotHorseProp), {
    species: 'horse',
    mode: 'harnessed_alongside_custom',
  });

  // 2) Seated rider vertical seat alignment prevents detached high-floating OR sunken riders
  const vehiclePy = 720;
  const vehiclePropSize = 240;
  const charScale = 1.2;
  const idealSeatY = vehiclePy - vehiclePropSize * 0.02 + 62 * charScale; // lowered fallback deck plane (0.02)
  const alignedFromFloating = computeSeatedRiderVehicleSeatY({
    riderStartY: 500, // authored far too high (floating)
    riderHasExplicitY: true,
    vehiclePy,
    vehiclePropSize,
    vehicleScale: 1,
    vehicleIsLargeGround: false,
    charScale,
    footY: 820,
    safeStageTopY: 90,
    safeStageBottomY: 880,
  });
  const alignedFromSunken = computeSeatedRiderVehicleSeatY({
    riderStartY: 860, // authored too low (sunk below seat)
    riderHasExplicitY: true,
    vehiclePy,
    vehiclePropSize,
    vehicleScale: 1,
    vehicleIsLargeGround: false,
    charScale,
    footY: 820,
    safeStageTopY: 90,
    safeStageBottomY: 880,
  });
  assert.ok(
    Math.abs(alignedFromFloating - idealSeatY) <= 18,
    `Floating seated rider should snap close to chariot seat (${idealSeatY}), got ${alignedFromFloating}`,
  );
  assert.ok(
    Math.abs(alignedFromSunken - idealSeatY) <= 18,
    `Sunken seated rider should snap close to chariot seat (${idealSeatY}), got ${alignedFromSunken}`,
  );
});

test('Accurate headTopY measurement on 600-shape centered entities prevents floating detached name pills', () => {
  // Build a 600-shape centered (-85..+85) custom character (Atlas) standing near bottom (y = 0.84)
  const coreShapes = [
    { kind: 'circle' as const, x: 0, y: -56, r: 16, partRole: 'head' as const, fill: '#F5CBA7' },
    { kind: 'arc' as const, x: 0, y: -64, r: 17, partRole: 'hair' as const, fill: '#1E293B' },
    { kind: 'rect' as const, x: -18, y: -36, w: 36, h: 52, partRole: 'torso' as const, fill: '#2563EB' },
    { kind: 'rect' as const, x: -14, y: 16, w: 12, h: 68, partRole: 'left_leg' as const, fill: '#1E293B' },
    { kind: 'rect' as const, x: 2, y: 16, w: 12, h: 68, partRole: 'right_leg' as const, fill: '#1E293B' },
  ];
  const decorGrid = Array.from({ length: 595 }, (_, i) => ({
    kind: 'rect' as const,
    x: -44 + (i % 20) * 4.5,
    y: -80 + Math.floor(i / 20) * 5,
    w: 3,
    h: 3,
    fill: '#38BDF8',
    opacity: 1,
  }));

  const metrics = measureCharacterHeadTopOffsetUnits({
    name: 'Atlas',
    role: 'educator',
    style: 'custom',
    customShapes: [...coreShapes, ...decorGrid],
  });
  // Actual head/hair top is near -81 with feet at +84 (+14.5 groundOffset) -> ~164u above footY (NOT 262u!)
  assert.ok(
    metrics.headTopUnitsFromFoot >= 145 && metrics.headTopUnitsFromFoot <= 190,
    `Expected accurate headTopUnitsFromFoot (~165u), got ${metrics.headTopUnitsFromFoot}`,
  );
  assert.ok(Math.abs(metrics.headCenterLocalX) <= 4, `Expected centered headCenterLocalX near 0, got ${metrics.headCenterLocalX}`);

  // Anchoring the name pill with preferAboveHead: true places bottom strictly at headTopY - 12px
  const footY = 907; // 0.84 * 1080
  const scale = 1.4;
  const headTopY = footY - metrics.headTopUnitsFromFoot * scale;
  const pill = computeCharacterNamePillLayout({
    text: 'Atlas',
    measuredTextWidth: 46,
    labelFontSize: 15,
    charScale: scale,
    footY,
    headTopY,
    safeMinY: 110,
    safeMaxY: 960,
    maxAllowedPillW: 220,
    preferAboveHead: true,
  });
  assert.equal(pill.placedAboveHead, true);
  assert.equal(Math.round(pill.centerY + pill.pillH * 0.5), Math.round(headTopY - 12));

  // Soften dense 600-shape secondary micro-decor grid so it doesn't form a harsh opaque block over torso
  const softened = softenHighShapeSecondaryDecor(decorGrid, 600);
  assert.ok(softened.subtleBackdropGridShapes.length > 500, 'Dense decorative micro-grid should route to subtle backdrop layer');
  assert.ok(
    softened.subtleBackdropGridShapes.every((s) => (s.opacity ?? 1) <= 0.32),
    'All softened micro-decor shapes must have subtle opacity <= 0.32',
  );
});

test('Split-screen vertical panels separate upper/mid props cleanly from characters, 12-24 crowds attenuate gracefully, and top brand headers stay clear', () => {
  // 1) Split-screen vertical spacing: clock/trophy in each half lifted to balanced upper band & compacted
  const splitShot: BlueprintShotSpec = {
    narration: 'समय बनाम जीत।',
    splitScreen: {
      layout: 'vertical',
      panels: [
        { id: 'left', title: 'सुबह' },
        { id: 'right', title: 'शाम' },
      ],
    },
    characters: [
      { id: 'aarav', name: 'Aarav', x: 0.25, y: 0.82, role: 'educator' },
      { id: 'meera', name: 'Meera', x: 0.75, y: 0.82, role: 'seeker' },
    ],
    props: [
      { id: 'clock_1', type: 'clock', x: 0.25, y: 0.42, scale: 1.1 },
      { id: 'trophy_1', type: 'trophy', x: 0.75, y: 0.44, scale: 1.15 },
    ],
  };
  const [leftPanel, rightPanel] = buildVerticalSplitPanelShots(splitShot);
  assert.equal(leftPanel.characters?.length, 1);
  assert.equal(rightPanel.characters?.length, 1);
  assert.equal(leftPanel.props?.length, 1);
  assert.equal(rightPanel.props?.length, 1);
  assert.ok((leftPanel.props?.[0].y ?? 1) <= 0.25, `Left split prop should lift to upper breathing band, got ${leftPanel.props?.[0].y}`);
  assert.ok((rightPanel.props?.[0].y ?? 1) <= 0.25, `Right split prop should lift to upper breathing band, got ${rightPanel.props?.[0].y}`);
  assert.ok((leftPanel.props?.[0].scale ?? 2) <= 0.92);

  // 2) Dense 12-24 crowd scaling preserves central hero prominence & Z-boost while scaling secondary members down
  const heroMod24 = computeCrowdCharacterScaleAndLayoutMod({
    totalGrounded: 24,
    crowdSlotIndex: 12,
    isHeroOrSpeaker: true,
    isPortrait: false,
    height: 1080,
  });
  const memberMod24 = computeCrowdCharacterScaleAndLayoutMod({
    totalGrounded: 24,
    crowdSlotIndex: 4,
    isHeroOrSpeaker: false,
    isPortrait: false,
    height: 1080,
  });
  assert.ok(memberMod24.scaleMult < 0.55, `24-character secondary crowd should attenuate below 0.55, got ${memberMod24.scaleMult}`);
  assert.ok(heroMod24.scaleMult > memberMod24.scaleMult + 0.30, 'Hero in 24-character crowd must stay markedly larger than crowd members');
  assert.ok(heroMod24.depthZOffset > memberMod24.depthZOffset, 'Hero must sort in front of crowd members');
  assert.ok(heroMod24.heroGapBoostPx > 0, 'Hero must reserve horizontal breathing gap');

  // 3) Top brand header clearance stays active even when shot.title === "" and shot.badge === ""
  const brandOnlyHeaderY = computeTopHeaderBottomY({
    height: 1080,
    isPortrait: false,
    shot: { narration: 'Clean beat.', title: '', badge: '' },
    brandName: 'OmniFlow Studio',
    hasBrandLogo: false,
  });
  assert.ok(brandOnlyHeaderY >= 100, `Top brand header clearance must reserve >= 100px at 1080p, got ${brandOnlyHeaderY}`);
  const bubbleMinYWithBrand = computeDialogueBubbleMinY({
    width: 1920,
    height: 1080,
    isPortrait: false,
    shot: { narration: 'Clean beat.', title: '', badge: '' },
    brandName: 'OmniFlow Studio',
    hasBrandLogo: true,
  });
  assert.ok(bubbleMinYWithBrand >= brandOnlyHeaderY + 14);
});

test('Screen-space name pill anchoring stays pinned at headTopY - 12px across zoom, pan, orbit/tilt & SVG path heads', () => {
  // 1) SVG path-authored head + granular thigh/shin/foot legs measure exact crown without falling back to generic height
  const asRole = (r: string) => r as BlueprintCustomShapePartRole;
  const svgTitanHead = measureCharacterHeadTopOffsetUnits({
    name: 'Parvat',
    scale: 2.0,
    customShapes: [
      { kind: 'path', partRole: 'head', d: 'M -18 -72 C -18 -96 18 -96 18 -72 L 18 -46 L -18 -46 Z', fill: '#22C55E' },
      { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -12, w: 54, h: 64, fill: '#15803D' },
      { kind: 'rounded_rect', partRole: asRole('left_thigh'), x: -16, y: 34, w: 18, h: 28, fill: '#166534' },
      { kind: 'rounded_rect', partRole: asRole('left_shin'), x: -16, y: 62, w: 15, h: 26, fill: '#166534' },
      { kind: 'ellipse', partRole: asRole('left_foot'), x: -16, y: 84, rx: 11, ry: 5, fill: '#14532D' },
      { kind: 'rounded_rect', partRole: asRole('right_thigh'), x: 16, y: 34, w: 18, h: 28, fill: '#166534' },
      { kind: 'rounded_rect', partRole: asRole('right_shin'), x: 16, y: 62, w: 15, h: 26, fill: '#166534' },
      { kind: 'ellipse', partRole: asRole('right_foot'), x: 16, y: 84, rx: 11, ry: 5, fill: '#14532D' },
    ],
  });
  assert.ok(
    svgTitanHead.headTopUnitsFromFoot >= 165 && svgTitanHead.headTopUnitsFromFoot <= 210,
    `Expected accurate SVG-path headTopUnitsFromFoot in [165..210], got ${svgTitanHead.headTopUnitsFromFoot}`,
  );

  // 2) Screen-space projection keeps pill bottom pinned strictly at `screenHeadTopY - 12px` under 2.0x zoom + orbit + tilt
  const camZoomOrbit = computeCinematicCameraFrame({
    width: 1920,
    height: 1080,
    shot: {
      narration: 'Awakening close-up.',
      cameraKeyframes: [
        { t: 0, x: 50, y: 38, zoom: 1.85, orbitDeg: 14, tiltDeg: -8 },
      ],
    },
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 2.0,
  });
  const anchored = projectCharacterNamePillScreenAnchor({
    stageHeadCenterX: 960,
    stageHeadTopY: 390,
    camFrame: camZoomOrbit,
    width: 1920,
    height: 1080,
    pillW: 116,
    pillH: 30,
    screenMinX: 60,
    screenMaxX: 1860,
    screenMinY: 20,
    screenMaxY: 960,
    headClearancePx: 12,
  });
  assert.equal(anchored.isOnScreen, true);
  assert.ok(
    Math.abs(anchored.pillBottomY - (anchored.screenHeadTopY - 12)) <= 1,
    `Name pill bottom (${anchored.pillBottomY}) must stay pinned at screenHeadTopY - 12 (${anchored.screenHeadTopY - 12})`,
  );
  assert.ok(
    Math.abs(anchored.idealCenterX - anchored.screenHeadX) <= 1,
    `Name pill center X (${anchored.idealCenterX}) must stay horizontally centered over screenHeadX (${anchored.screenHeadX})`,
  );
});

test('Awakening shot camera framing normalizes 0..1 & 0..100 keyframes and keeps glowing eyes framed in upper/mid viewport', () => {
  // 1) Normalized 0..1 and 0..100 cameraKeyframes coordinates both resolve to percentage space
  assert.equal(resolveCameraKeyframeTargetPercent(0.5, 50), 50);
  assert.equal(resolveCameraKeyframeTargetPercent(0.32, 50), 32);
  assert.equal(resolveCameraKeyframeTargetPercent(32, 50), 32);
  assert.equal(resolveCameraKeyframeTargetPercent(undefined, 50), 50);

  // 2) High-zoom awakening shot (shot_3) aiming above the head must NOT let Parvat's glowing eyes dip near bottom edge
  const width = 1920;
  const height = 1080;
  const rawAwakeningCam = computeCinematicCameraFrame({
    width,
    height,
    shot: {
      narration: 'Parvat opens glowing emerald eyes.',
      cameraKeyframes: [
        { t: 0, x: 0.5, y: 0.18, zoom: 2.35 },
        { t: 1, x: 0.5, y: 0.22, zoom: 2.5 },
      ],
    },
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 1.5,
  });
  const headTopY = height * 0.34;
  const charScale = 1.65;
  const refined = refineCloseUpCameraFrameForSubjectHead({
    frame: rawAwakeningCam,
    width,
    height,
    headCenterX: width * 0.5,
    headTopY,
    charScale,
    hideCaption: false,
    hideHud: false,
  });
  assert.equal(refined.adjusted, true, 'Close-up guardrail must adjust when glowing eyes dip too low');
  const eyeStageY = headTopY + 26 * charScale;
  const projectedEyeY =
    refined.frame.pivotY +
    refined.frame.offsetY +
    (refined.frame.tiltParallaxY || 0) +
    (eyeStageY - refined.frame.pivotY) * refined.frame.stageScale;
  assert.ok(
    projectedEyeY >= height * 0.18 && projectedEyeY <= height * 0.50,
    `Awakening glowing eyes must frame in upper/mid viewport [18%..50%], got ${(projectedEyeY / height * 100).toFixed(1)}%`,
  );
  assert.ok(refined.frame.bgScale >= refined.frame.stageScale, 'Adjusted bgScale must absorb vertical pan with zero edge gaps');
});

test('16-joint granular limb pivots, high-shape limb decor softening & giant character y <= 78% bottom caption safe zone', () => {
  // 1) Granular thigh / shin / foot / upper_arm / forearm / hand pivots resolve anatomically
  const thighPivot = computeGranularLimbPivot('left_thigh', { minX: -24, maxX: -8, minY: 22, maxY: 56 });
  const shinPivot = computeGranularLimbPivot('left_shin', { minX: -22, maxX: -10, minY: 54, maxY: 86 });
  const footPivot = computeGranularLimbPivot('left_foot', { minX: -26, maxX: -6, minY: 84, maxY: 96 });
  const forearmPivot = computeGranularLimbPivot('right_forearm', { minX: 28, maxX: 46, minY: -8, maxY: 26 });
  assert.ok(thighPivot && shinPivot && footPivot && forearmPivot);
  assert.ok(thighPivot[1] < shinPivot[1] && shinPivot[1] < footPivot[1], 'Hip -> knee -> ankle pivots must descend monotonically');
  assert.ok(forearmPivot[0] <= 34, 'Right forearm elbow pivot must anchor near inner upper edge');

  // 2) High-shape decorative micro-grids on legs soften cleanly while keeping structural leg shapes untouched
  const asRole = (r: string) => r as BlueprintCustomShapePartRole;
  const legBucket: BlueprintCustomShape[] = [
    { kind: 'rounded_rect', partRole: asRole('left_thigh'), x: -16, y: 34, w: 20, h: 32, opacity: 1 },
    { kind: 'rounded_rect', partRole: asRole('left_shin'), x: -16, y: 64, w: 18, h: 30, opacity: 1 },
    { kind: 'rounded_rect', partRole: asRole('left_foot'), x: -16, y: 90, w: 22, h: 10, opacity: 1 },
  ];
  for (let i = 0; i < 24; i++) {
    legBucket.push({
      kind: 'rect',
      partRole: 'left_leg',
      x: -22 + (i % 4) * 5,
      y: 28 + Math.floor(i / 4) * 9,
      w: 4,
      h: 4,
      opacity: 0.9,
    });
  }
  const softenedLegs = softenHighShapeSecondaryDecor(legBucket, 520, { allowLimbRoles: true });
  assert.equal(softenedLegs.regularShapes.length, 3, 'All 3 structural thigh/shin/foot shapes must remain crisp');
  assert.equal(softenedLegs.subtleBackdropGridShapes.length, 24, 'All 24 leg micro-grid shapes must soften to backdrop');
  assert.ok(
    softenedLegs.subtleBackdropGridShapes.every((s) => (s.opacity ?? 1) <= 0.25),
    'Softened limb decorative micro-grid opacity must stay <= 0.25',
  );

  // 3) Giant character (scale > 1.8) feet clamp cleanly above the bottom caption bar (`y <= 78%`)
  const giantFootY = clampCharacterBottomSafeFootY({
    rawFootY: 1080 * 0.86,
    height: 1080,
    hideHud: false,
    hideCaption: false,
    requestedScale: 2.05,
    safeStageTopY: 135,
    safeStageBottomY: 1080 * 0.778,
  });
  assert.ok(
    giantFootY <= 1080 * 0.78,
    `Giant character footY (${(giantFootY / 1080 * 100).toFixed(2)}%) must stay strictly <= 78% above bottom caption bar`,
  );
  const giantNoCaptionFootY = clampCharacterBottomSafeFootY({
    rawFootY: 1080 * 0.83,
    height: 1080,
    hideHud: false,
    hideCaption: true,
    requestedScale: 2.05,
    safeStageTopY: 135,
    safeStageBottomY: 1080 * 0.84,
  });
  assert.ok(giantNoCaptionFootY > 1080 * 0.78, 'When hideCaption is true, full bottom stage space remains available');
});

test('31. VehicleKind seat-lock tightly binds bike, horse, and chariot riders without floating or chassis sinking', () => {
  const bikeRiderFootY = computeSeatedRiderVehicleSeatY({
    riderStartY: 520, // authored way too high (floating mid-air)
    riderHasExplicitY: true,
    vehiclePy: 810,
    vehiclePropSize: 180,
    vehicleScale: 1.0,
    vehicleIsLargeGround: true,
    vehicleKind: 'bike',
    charScale: 1.0,
    footY: 820,
    safeStageTopY: 120,
    safeStageBottomY: 838,
  });
  // Bike saddle is 810 - 180*0.40 = 738; pelvis sits at footY - 62 -> idealFootY = 800, tight clamp within ±9px
  assert.ok(Math.abs(bikeRiderFootY - 800) <= 10, `Bike rider must stay locked to saddle plane (got ${bikeRiderFootY})`);

  const horseRiderFootY = computeSeatedRiderVehicleSeatY({
    riderStartY: 890, // authored way too low (sinking into horse legs)
    riderHasExplicitY: true,
    vehiclePy: 740,
    vehiclePropSize: 200,
    vehicleScale: 1.0,
    vehicleIsLargeGround: false,
    vehicleKind: 'horse',
    charScale: 1.0,
    footY: 820,
    safeStageTopY: 120,
    safeStageBottomY: 838,
  });
  // Centered custom horse saddle is 740 - 200*0.16 = 708 -> idealFootY = 770, tight clamp within ±9px
  assert.ok(Math.abs(horseRiderFootY - 770) <= 10, `Horse rider must stay locked to saddle plane (got ${horseRiderFootY})`);

  const chariotRiderFootY = computeSeatedRiderVehicleSeatY({
    riderStartY: 600,
    riderHasExplicitY: false,
    vehiclePy: 740,
    vehiclePropSize: 210,
    vehicleScale: 1.0,
    vehicleIsLargeGround: false,
    vehicleKind: 'chariot',
    charScale: 1.0,
    footY: 820,
    safeStageTopY: 120,
    safeStageBottomY: 838,
  });
  // Fallback chariot deck (without customShapes) is 740 - 210*0.02 = 735.8 -> idealFootY = 797.8
  assert.ok(Math.abs(chariotRiderFootY - 797.8) <= 2, `Chariot rider must lock cleanly to chariot deck (got ${chariotRiderFootY})`);
});

test('32. Side-profile, 360-deg turnYaw, and camera orbitDeg produce clean foreshortening & face projection without skew', () => {
  const sideProf = computeCharacterTurnTransform({
    pose: 'side_profile',
    facing: 'right',
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(sideProf.isSideProfile, true);
  assert.equal(sideProf.isBackView, false);
  assert.equal(sideProf.flipX, 1);
  assert.ok(sideProf.foreshortenX < 0.8 && sideProf.foreshortenX >= 0.7, 'Side profile subtly narrows torso without squashing face');
  assert.ok(sideProf.customFaceShiftX > 0.14, 'Custom character face shifts cleanly into 3/4 profile when views.side is absent');
  assert.equal(sideProf.hideFarEye, false, 'Both eyes remain cleanly visible inside face bounds on turned views');

  // When authored `views.side` exists, do not double-squash or double-shift the face
  const authoredSide = computeCharacterTurnTransform({
    pose: 'side_profile',
    facing: 'left',
    sceneProgress: 0.5,
    globalSec: 1.0,
    usesAuthoredSideView: true,
  });
  assert.equal(authoredSide.foreshortenX, 1.0);
  assert.equal(authoredSide.customFaceShiftX, 0);
  assert.equal(authoredSide.hideFarEye, false);
  assert.equal(authoredSide.flipX, -1);

  // 360° turnaround hits side profile around 0.25 and back view at 0.50
  const turnQuarter = computeCharacterTurnTransform({
    turnYaw: 360,
    sceneProgress: 0.30,
    globalSec: 1.0,
  });
  const turnHalf = computeCharacterTurnTransform({
    turnYaw: 360,
    sceneProgress: 0.50,
    globalSec: 1.0,
  });
  assert.equal(turnQuarter.isSideProfile, true);
  assert.equal(turnHalf.isBackView, true);

  // Camera orbitDeg syncs character turn orientation when no explicit turnYaw is set
  const orbitSynced = computeCharacterTurnTransform({
    facing: 'front',
    cameraOrbitDeg: 35,
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(orbitSynced.isTurnActive, true);
  assert.equal(orbitSynced.isSideProfile, true);
});

test('33. Walk/run contrapposto stride drives opposite legs, knee bend, and safe anatomical partKeyframes clamping', () => {
  const walk = computeLocomotionStrideAngles({
    stridePhaseRad: Math.PI * 0.4,
    isRunning: false,
    isWalking: true,
  });
  assert.equal(walk.active, true);
  assert.ok(Math.abs(walk.leftLegHipRad + walk.rightLegHipRad) < 1e-6, 'Left and right leg hip swings must be strictly opposite');
  assert.ok(Math.abs(walk.rightLegHipRad) > 0.25, 'Walking leg stride must have visible hip swing');
  assert.ok(walk.leftKneeBendRad > 0 || walk.rightKneeBendRad > 0, 'Swinging leg must bend at the knee');

  const run = computeLocomotionStrideAngles({
    stridePhaseRad: Math.PI * 0.4,
    isRunning: true,
    isWalking: false,
  });
  assert.ok(Math.abs(run.rightLegHipRad) > Math.abs(walk.rightLegHipRad), 'Running stride must exceed walking amplitude');
  assert.ok(Math.abs(run.rightArmSwingDeg) > Math.abs(walk.rightArmSwingDeg), 'Running arm counter-swing must exceed walking');

  // Extreme partKeyframes angles/offsets are clamped to anatomical safe bounds
  const kfMap = evaluatePartKeyframeMap(
    [
      { partRole: 'head', t: 0, rotationDeg: 240, x: 180, y: -150 },
      { partRole: 'left_arm', t: 0, rotationDeg: -260, x: -120, y: 120 },
      { partRole: 'right_leg', t: 0, rotationDeg: 210, x: 90, y: -90 },
    ],
    0,
  );
  assert.ok(kfMap);
  const headKf = kfMap!.get('head')!;
  const armKf = kfMap!.get('left_arm')!;
  const legKf = kfMap!.get('right_leg')!;
  assert.ok(Math.abs((headKf.rotationRad * 180) / Math.PI) <= 65.1, 'Head rotation must clamp to <= 65°');
  assert.ok(Math.abs(headKf.dx) <= 48 && Math.abs(headKf.dy) <= 48, 'Head offset must clamp within ±48u');
  assert.ok(Math.abs((armKf.rotationRad * 180) / Math.PI) <= 155.1, 'Arm rotation must clamp to <= 155°');
  assert.ok(Math.abs((legKf.rotationRad * 180) / Math.PI) <= 115.1, 'Leg rotation must clamp to <= 115°');
});

test('34. Zoom-safe feet clamping keeps scale >= 1.2 & giant characters above bottom caption bar (<= 78%) & headTopY parity', () => {
  // During a 1.18x zoom_in around pivotY = 540 (1080p), raw stage footY = 835 would project to 540 + 295*1.18 = 888 (82.2%!)
  const zoomSafeFootY = clampCharacterBottomSafeFootY({
    rawFootY: 835,
    height: 1080,
    hideHud: false,
    hideCaption: false,
    requestedScale: 1.35,
    safeStageTopY: 130,
    safeStageBottomY: 840,
    camStageScale: 1.18,
    camPivotY: 540,
    camOffsetY: 0,
    camHasKeyframes: false,
  });
  const projectedScreenFootY = 540 + (zoomSafeFootY - 540) * 1.18;
  assert.ok(
    projectedScreenFootY <= 1080 * 0.78 + 0.5,
    `Zoomed screen footY (${projectedScreenFootY.toFixed(1)}) must remain <= 78% (${(1080 * 0.78).toFixed(1)})`,
  );

  // Explicit scale + child ageGroup must NOT double-shrink measured headTopUnitsFromFoot (1:1 parity with drawBlueprintCharacter2D)
  const scaledChildMetrics = measureCharacterHeadTopOffsetUnits({
    name: 'Aarav',
    ageGroup: 'child',
    scale: 1.1,
  });
  const unscaledChildMetrics = measureCharacterHeadTopOffsetUnits({
    name: 'Aarav',
    ageGroup: 'child',
  });
  assert.ok(
    scaledChildMetrics.headTopUnitsFromFoot > unscaledChildMetrics.headTopUnitsFromFoot,
    'Explicit scale bypasses ageHeightScale double-shrink in measureCharacterHeadTopOffsetUnits',
  );
});

test('35. 12-24 dense crowd 3-tier layout & high-shape 400-1200 decor radial contour opacity falloff', () => {
  const tiers = [0, 1, 2].map((slot) =>
    computeCrowdCharacterScaleAndLayoutMod({
      totalGrounded: 24,
      crowdSlotIndex: slot,
      isHeroOrSpeaker: false,
      isPortrait: false,
      height: 1080,
    }),
  );
  assert.ok(tiers[0].scaleMult <= 0.40, `24-char crowd secondary scale must compact cleanly (got ${tiers[0].scaleMult})`);
  assert.ok(tiers[2].rowFootYOffsetPx < tiers[1].rowFootYOffsetPx && tiers[1].rowFootYOffsetPx < tiers[0].rowFootYOffsetPx, '3-tier depth stagger must separate front/mid/rear rows');
  assert.ok(tiers[2].depthZOffset < tiers[1].depthZOffset && tiers[1].depthZOffset < tiers[0].depthZOffset, '3-tier z-order must layer rear rows behind front rows');

  // High-shape 600-shape entity with dense decor grid: outer-corner decor shapes must fade softer than center decor shapes
  const gridShapes: BlueprintCustomShape[] = [];
  for (let gx = -5; gx <= 5; gx++) {
    for (let gy = -5; gy <= 5; gy++) {
      gridShapes.push({
        kind: 'rect',
        partRole: 'decor',
        x: gx * 12,
        y: gy * 12,
        w: 10,
        h: 10,
        fill: '#38BDF8',
        opacity: 0.9,
      });
    }
  }
  const softened = softenHighShapeSecondaryDecor(gridShapes, 600);
  assert.equal(softened.subtleBackdropGridShapes.length, gridShapes.length);
  const centerShape = softened.subtleBackdropGridShapes.find((s) => s.x === 0 && s.y === 0)!;
  const cornerShape = softened.subtleBackdropGridShapes.find((s) => s.x === -60 && s.y === -60)!;
  assert.ok((centerShape.opacity ?? 1) <= 0.26, `Center decor grid should soften cleanly (got ${centerShape.opacity})`);
  assert.ok(
    (cornerShape.opacity ?? 1) < (centerShape.opacity ?? 1),
    `Outer contour decor shape (${cornerShape.opacity}) must fade softer than center (${centerShape.opacity})`,
  );
});

// ============================================================================
// PASS 1B: Mixed Limb Hierarchy, Weapon Swing Clamp, Back-View Hair Coverage,
//          Custom Library Sprite Packs, Always-On Branding & Safe Zones
// ============================================================================

test('36. Mixed parent + sub-part limb resolution suppresses duplicate 4-arms overlay while keeping partial parent shapes bound to upper pivot', () => {
  const fullLengthParentArm: BlueprintCustomShape = {
    kind: 'rect',
    partRole: 'left_arm',
    x: -24,
    y: -20,
    w: 12,
    h: 56,
    fill: '#E5B89B',
  };
  const compactShoulderPauldron: BlueprintCustomShape = {
    kind: 'circle',
    partRole: 'left_arm',
    x: -24,
    y: -38,
    r: 6,
    fill: '#F59E0B',
  };
  const upperArm: BlueprintCustomShape = {
    kind: 'rect',
    partRole: 'left_upper_arm',
    x: -24,
    y: -32,
    w: 11,
    h: 26,
    fill: '#E5B89B',
  };
  const forearm: BlueprintCustomShape = {
    kind: 'rect',
    partRole: 'left_forearm',
    x: -24,
    y: -4,
    w: 10,
    h: 24,
    fill: '#E5B89B',
  };
  const hand: BlueprintCustomShape = {
    kind: 'circle',
    partRole: 'left_hand',
    x: -24,
    y: 12,
    r: 6,
    fill: '#E5B89B',
  };

  // Full upper + lower coverage: duplicate full-length parent arm suppressed (no 4-arms!), compact pauldron stays attached to upper pivot
  const resolvedFull = resolveMixedLimbParentAndSubparts({
    genericParentShapes: [fullLengthParentArm, compactShoulderPauldron],
    upperShapes: [upperArm],
    lowerShapes: [forearm],
    extremityShapes: [hand],
  });
  assert.equal(resolvedFull.hasGranularSubparts, true);
  assert.equal(resolvedFull.suppressedDuplicateParentCount, 1);
  assert.equal(resolvedFull.parentAttachedToUpper.length, 1);
  assert.equal(resolvedFull.parentAttachedToUpper[0], compactShoulderPauldron);

  // Partial sub-part coverage (parent left_arm + left_hand only): parent arm moves INSIDE upper pivot with hand
  const resolvedPartial = resolveMixedLimbParentAndSubparts({
    genericParentShapes: [fullLengthParentArm],
    upperShapes: [],
    lowerShapes: [],
    extremityShapes: [hand],
  });
  assert.equal(resolvedPartial.hasGranularSubparts, true);
  assert.equal(resolvedPartial.suppressedDuplicateParentCount, 0);
  assert.deepEqual(resolvedPartial.parentAttachedToUpper, [fullLengthParentArm]);
});

test('37. Weapon-holding arm detection & swing clamp prevents blades from swinging inward across torso during walking and speaking', () => {
  assert.equal(
    isWeaponHoldingArm({
      side: 1,
      heldProp: 'golden_sword',
    }),
    true,
  );
  assert.equal(
    isWeaponHoldingArm({
      side: -1,
      armShapes: [{ kind: 'rect', id: 'trishul_shaft', x: -30, y: 0, w: 4, h: 40, fill: '#F59E0B' } as BlueprintCustomShape],
    }),
    true,
  );
  assert.equal(
    isWeaponHoldingArm({
      side: 1,
      heldProp: 'book',
      armShapes: [{ kind: 'rect', x: 24, y: 0, w: 10, h: 28, fill: '#E5B89B' }],
    }),
    false,
  );

  // Walking inward swing (+24°) clamps strictly outward (<= -14°)
  const walkClamped = clampWeaponArmRotationDeg({
    armDeg: 24,
    isWeaponArm: true,
    isWalking: true,
    isSpeaking: false,
  });
  assert.ok(walkClamped <= -14 && walkClamped >= -62, `Weapon arm walking swing must stay outward, got ${walkClamped}`);

  // Speaking inward gesture (+18°) clamps strictly outward (<= -14°)
  const speakClamped = clampWeaponArmRotationDeg({
    armDeg: 18,
    isWeaponArm: true,
    isWalking: false,
    isSpeaking: true,
  });
  assert.ok(speakClamped <= -14 && speakClamped >= -62, `Weapon arm speaking swing must stay outward, got ${speakClamped}`);

  // Non-weapon arm and explicit authored armDeg remain untouched
  assert.equal(
    clampWeaponArmRotationDeg({ armDeg: 24, isWeaponArm: false, isWalking: true, isSpeaking: false }),
    24,
  );
  assert.equal(
    clampWeaponArmRotationDeg({ armDeg: 10, isWeaponArm: true, isWalking: true, isSpeaking: false, hasExplicitArmDeg: true }),
    10,
  );
});

test('38. Back-view threshold (90° < |yaw| < 270° and facing:"back") triggers full back-of-head hair coverage unless bald or authored back view', () => {
  const yaw105 = computeCharacterTurnTransform({ turnYaw: 105, sceneProgress: 1, globalSec: 1 });
  const yaw255 = computeCharacterTurnTransform({ turnYaw: 255, sceneProgress: 1, globalSec: 1 });
  const yaw80 = computeCharacterTurnTransform({ turnYaw: 80, sceneProgress: 1, globalSec: 1 });
  const facingBack = computeCharacterTurnTransform({ facing: 'back', sceneProgress: 0.5, globalSec: 1 });

  assert.equal(yaw105.isBackView, true, '105° yaw must be back view');
  assert.equal(yaw255.isBackView, true, '255° yaw (-105° wrapped) must be back view');
  assert.equal(yaw80.isBackView, false, '80° yaw must remain side profile, not back view');
  assert.equal(yaw80.isSideProfile, true, '80° yaw must be side profile');
  assert.equal(facingBack.isBackView, true, 'facing:"back" must trigger back view');

  assert.equal(
    shouldRenderCustomBackViewHairCoverage({
      isBackView: true,
      hasDetectedHead: true,
      isCreatureCustomRig: false,
      isTransparentHead: false,
      hairStyle: 'short',
    }),
    true,
  );
  assert.equal(
    shouldRenderCustomBackViewHairCoverage({
      isBackView: true,
      hasDetectedHead: true,
      isCreatureCustomRig: false,
      isTransparentHead: false,
      hairStyle: 'bald',
    }),
    false,
  );
  assert.equal(
    shouldRenderCustomBackViewHairCoverage({
      isBackView: true,
      hasDetectedHead: true,
      isCreatureCustomRig: false,
      isTransparentHead: false,
      hasAuthoredBackView: true,
    }),
    false,
  );
});

test('39. Custom library sprite pack resolves baseSpriteId / libraryPosePackId + spritePose BEFORE customShapes and survives blueprint import', () => {
  const mockLibrary: CustomCharacterSpriteEntry[] = [
    {
      characterId: '1000453462_idle',
      name: '1000453462 Idle',
      spriteUrl: 'data:image/png;base64,IDLE_PNG',
      sizeBytes: 1024,
      width: 512,
      height: 512,
      defaultScale: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      characterId: '1000453462_pointing',
      name: '1000453462 Pointing',
      spriteUrl: 'data:image/png;base64,POINTING_PNG',
      sizeBytes: 1024,
      width: 512,
      height: 512,
      defaultScale: 1,
      createdAt: '2026-01-01T00:00:01.000Z',
      updatedAt: '2026-01-01T00:00:01.000Z',
    },
    {
      characterId: '1000453462_speaking',
      name: '1000453462 Speaking',
      spriteUrl: 'data:image/png;base64,SPEAKING_PNG',
      sizeBytes: 1024,
      width: 512,
      height: 512,
      defaultScale: 1,
      createdAt: '2026-01-01T00:00:02.000Z',
      updatedAt: '2026-01-01T00:00:02.000Z',
    },
  ];

  const resolvedByBaseId = resolveSavedCustomSpriteVariants(
    {
      characterId: 'narrator_hero',
      name: 'Narrator',
      baseSpriteId: '1000453462',
      spritePose: 'pointing',
      style: 'custom',
      customShapes: [{ kind: 'circle', x: 0, y: -40, r: 20, fill: '#FDE68A' }],
    },
    { libraryEntries: mockLibrary },
  );
  assert.equal(resolvedByBaseId.baseUrl, 'data:image/png;base64,POINTING_PNG');
  assert.equal(resolvedByBaseId.speakingUrl, 'data:image/png;base64,SPEAKING_PNG');
  assert.equal(resolvedByBaseId.idleUrl, 'data:image/png;base64,IDLE_PNG');

  const resolvedByPackId = resolveSavedCustomSpriteVariants(
    {
      characterId: 'guide_2',
      libraryPosePackId: '1000453462',
      action: 'explaining',
    },
    { libraryEntries: mockLibrary },
  );
  assert.equal(resolvedByPackId.baseUrl, 'data:image/png;base64,SPEAKING_PNG');

  // Verify baseSpriteId / libraryPosePackId / spritePose / autoTalkSwap survive preset JSON parsing & sanitizer
  const rawJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Sprite Pack Persistence',
    assetLibrary: {
      characters: {
        hero_pack: {
          name: 'Hero',
          baseSpriteId: '1000453462',
          libraryPosePackId: '1000453462',
          autoTalkSwap: false,
        },
      },
    },
    shots: [
      {
        id: 's1',
        durationSec: 4,
        narration: 'Sprite pack hero enters.',
        characters: [
          {
            characterId: 'hero_pack',
            assetRef: 'hero_pack',
            spritePose: 'pointing',
            x: 0.5,
            y: 0.72,
          },
        ],
      },
    ],
  });
  const parsed = parseAndValidatePresetJson(rawJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.preset?.shots?.[0].characters?.[0].spritePose, 'pointing');

  const dummyBrand = {
    brandName: 'Test',
    logoUrl: '',
    websiteCta: '',
    language: 'en',
    visualPreset: 'storytelling',
    tone: 'warm',
    customTone: '',
  } as never;
  const repaired = validateAndRepairStoryboardJson(rawJson, dummyBrand, {
    aspectRatio: '9:16',
    autoFixEnabled: true,
  });
  const sanitized = sanitizeAndNormalizeBlueprint(repaired.normalized, {
    aspectRatio: '9:16',
    forceRun: true,
  });
  const charOut = sanitized.normalized.scenes[0].customAnim?.blueprintShot?.characters?.[0];
  assert.equal(charOut?.baseSpriteId, '1000453462');
  assert.equal(charOut?.libraryPosePackId, '1000453462');
  assert.equal(charOut?.spritePose, 'pointing');
  assert.equal(charOut?.autoTalkSwap, false);
});

test('40. Persistent always_on branding default keeps top Brand Badge and bottom Footer Handle visible on EVERY shot while legacy modes stay backward-compatible', () => {
  assert.equal(DEFAULT_BRAND_PROFILE.placementMode, 'always_on');

  // Default (omitted placementMode) & explicit 'always_on': visible on shot 0, middle shot 2, and final shot 4
  for (const sceneIndex of [0, 2, 4]) {
    const vis = resolveBrandPlacementVisibility({
      sceneIndex,
      totalScenesCount: 5,
      localSec: 2.0,
      sceneDurationSec: 5.0,
      isFinalCtaShot: sceneIndex === 4,
      isNaturalCtaMoment: sceneIndex === 4,
      hasCtaText: true,
    });
    assert.equal(vis.showBrandIdentity, true, `Shot ${sceneIndex} must show top Brand Badge by default`);
    assert.equal(vis.showWebsiteCtaPill, true, `Shot ${sceneIndex} must show bottom Footer Handle by default`);
    assert.equal(vis.brandOverlayAlpha, 1);
    assert.equal(vis.renderAsSubtleCorner, false);
  }

  // Legacy 'end_card_only' and 'smart_script_aware' remain 100% backward compatible
  const midEndCard = resolveBrandPlacementVisibility({
    placementMode: 'end_card_only',
    sceneIndex: 2,
    totalScenesCount: 5,
    localSec: 2.0,
    sceneDurationSec: 5.0,
    hasCtaText: true,
  });
  assert.equal(midEndCard.showBrandIdentity, false);
  assert.equal(midEndCard.showWebsiteCtaPill, false);

  const midSmart = resolveBrandPlacementVisibility({
    placementMode: 'smart_script_aware',
    sceneIndex: 2,
    totalScenesCount: 5,
    localSec: 2.0,
    sceneDurationSec: 5.0,
    hasCtaText: true,
  });
  assert.equal(midSmart.showBrandIdentity, false);
  assert.equal(midSmart.showWebsiteCtaPill, false);
});

test('41. Aspect-ratio prop safe-zone clamping (9:16 <= 78%, 16:9 <= 72%) and card-clear character name pills', () => {
  // 9:16 portrait (height=1920): diya/temple prop authored at y=0.86 (1651px) clamps bottom <= 78% (1497.6px)
  const clamped916 = clampPropVerticalBoundsByAspectRatio({
    py: 1920 * 0.86,
    propSize: 160,
    scale: 1.0,
    height: 1920,
    isPortrait: true,
    isLargeGround: false,
    authoredYNorm: 0.86,
  });
  const bottom916 = clamped916 + Math.round(160 * 0.40);
  assert.ok(
    bottom916 <= 1920 * 0.78 + 0.5,
    `9:16 prop bottom (${bottom916}) must stay <= 78% (${1920 * 0.78})`,
  );

  // 16:9 landscape (height=1080): temple base authored at y=0.85 (918px) clamps bottom <= 72% (777.6px)
  const clamped169 = clampPropVerticalBoundsByAspectRatio({
    py: 1080 * 0.85,
    propSize: 180,
    scale: 1.0,
    height: 1080,
    isPortrait: false,
    isLargeGround: true,
    authoredYNorm: 0.85,
  });
  assert.ok(
    clamped169 <= 1080 * 0.72 + 0.5,
    `16:9 large ground prop base (${clamped169}) must stay <= 72% (${1080 * 0.72})`,
  );

  // Floating/sky props remain unclamped
  const skyPy = clampPropVerticalBoundsByAspectRatio({
    py: 200,
    propSize: 120,
    scale: 1.0,
    height: 1080,
    isPortrait: false,
    isLargeGround: false,
    isFloating: true,
    authoredYNorm: 0.18,
  });
  assert.equal(skyPy, 200);

  // Name pill jumps cleanly clear of an overlapping diagram / comparison_card box
  const cardBox = { x: 240, y: 260, w: 600, h: 180 };
  const solvedPill = solveScreenNamePillClearOfObstacles({
    idealCenterX: 540,
    idealTopY: 320, // inside cardBox
    pillW: 110,
    pillH: 30,
    minX: 20,
    maxX: 1060,
    minY: 120,
    maxY: 1500,
    crowdCount: 2,
    placedPillBoxes: [],
    headBoxes: [{ x: 495, y: 365, w: 90, h: 90 }],
    cardBoxes: [cardBox],
  });
  const overlapsCardX = solvedPill.x < cardBox.x + cardBox.w && solvedPill.x + 110 > cardBox.x;
  const overlapsCardY = solvedPill.y < cardBox.y + cardBox.h && solvedPill.y + 30 > cardBox.y;
  assert.equal(
    overlapsCardX && overlapsCardY,
    false,
    `Name pill (${solvedPill.x}, ${solvedPill.y}) must stay clear of diagram/comparison card (${JSON.stringify(cardBox)})`,
  );
});

// ============================================================================
// PASS 2: Particles, Dynamic Fonts & Custom Canvas, Kundali Safe Zone,
//         Split-Screen Non-Duplication, Clamped Bubbles, Captions & Crowds
// ============================================================================

test('42. Particle emitter normalization handles 0..1 fractions (width: 1.2 -> 120%), 0..100% percentages, and layer "in_front" -> "foreground"', () => {
  // 1) Fractional width > 1.0 (<= 2.0) maps to 120% of viewport width (NOT 1.2px!) and layer "in_front" maps to "foreground"
  const normFrac = normalizeParticleEmitterSpec(
    {
      x: 0.5,
      y: 0.85,
      width: 1.2,
      height: 0.4,
      shape: 'spark',
      layer: 'in_front',
      size: 3,
    },
    1080,
    1920,
  );
  assert.equal(normFrac.layer, 'foreground');
  assert.ok(Math.abs(normFrac.ox - 540) < 0.5, `Expected x=540, got ${normFrac.ox}`);
  assert.ok(Math.abs(normFrac.oy - 1632) < 0.5, `Expected y=1632, got ${normFrac.oy}`);
  assert.ok(Math.abs(normFrac.spanW - 1296) < 1, `width: 1.2 must normalize to 120% (1296px), got ${normFrac.spanW}`);
  assert.ok(Math.abs(normFrac.spanH - 768) < 1, `height: 0.4 must normalize to 40% (768px), got ${normFrac.spanH}`);
  assert.ok(normFrac.baseSize >= 3.2, `Readable particle baseSize must be >= 3.2px, got ${normFrac.baseSize}`);

  // 2) Percentage values (> 2.0 .. 200) map to percentage of viewport dimensions
  const normPct = normalizeParticleEmitterSpec(
    {
      x: 50,
      y: 90,
      width: 80,
      height: 30,
      shape: 'petal',
      layer: 'behind_characters',
    },
    1920,
    1080,
  );
  assert.equal(normPct.layer, 'behind_characters');
  assert.ok(Math.abs(normPct.ox - 960) < 0.5);
  assert.ok(Math.abs(normPct.oy - 972) < 0.5);
  assert.ok(Math.abs(normPct.spanW - 1536) < 1, `width: 80 must normalize to 80% (1536px), got ${normPct.spanW}`);
  assert.ok(Math.abs(normPct.spanH - 324) < 1, `height: 30 must normalize to 30% (324px), got ${normPct.spanH}`);

  // 3) Sanitizer preserves layer: "in_front" normalized to "foreground" & optional cardStyle/typography overrides
  const parsed = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'PASS 2 Particle & Typography Test',
      shots: [
        {
          narration: 'स्पार्क्स और कस्टम कार्ड।',
          durationSec: 4,
          sceneType: 'comparison_card',
          leftLabel: 'भ्रम',
          leftText: 'खर्च?',
          rightLabel: 'सत्य',
          rightText: 'व्यय + मोक्ष भाव',
          accentColor: '#38BDF8',
          cardStyle: { bgColor: '#0B1120', opacity: 0.86, borderColor: '#38BDF8', borderRadius: 22, fontSize: 38 },
          particleEmitters: [{ x: 0.5, y: 0.9, width: 1.2, height: 0.3, shape: 'spark', layer: 'in_front' }],
        },
      ],
    }),
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.preset?.shots?.[0]?.particleEmitters?.[0]?.layer, 'foreground');
  assert.equal(parsed.preset?.shots?.[0]?.cardStyle?.fontSize, 38);
  assert.equal(parsed.preset?.shots?.[0]?.cardStyle?.borderRadius, 22);
  assert.equal(parsed.preset?.shots?.[0]?.accentColor, '#38BDF8');
});

test('43. Dynamic font auto-scaling makes short labels bold inside large boxes, honors explicit overrides, and treats sceneType "custom" as first-class canvas', () => {
  const shortLabelPx = computeAutoScaledCardFontPx({
    text: 'खर्च?',
    containerW: 440,
    containerH: 180,
    minFontPx: 26,
    maxFontPx: 58,
    maxLines: 3,
  });
  const longParagraphPx = computeAutoScaledCardFontPx({
    text: 'यह एक बहुत लंबा वाक्य है जो कई शब्दों और लाइनों में विभाजित होकर कार्ड के भीतर साफ-सुथरे ढंग से फिट होना चाहिए।',
    containerW: 440,
    containerH: 180,
    minFontPx: 26,
    maxFontPx: 58,
    maxLines: 3,
  });
  assert.ok(shortLabelPx >= 46, `Short label "खर्च?" should scale boldly (>= 46px), got ${shortLabelPx}`);
  assert.ok(
    shortLabelPx > longParagraphPx + 12,
    `Short label (${shortLabelPx}px) must scale visibly larger than long copy (${longParagraphPx}px)`,
  );

  // Explicit JSON override is honored
  const explicitPx = computeAutoScaledCardFontPx({
    text: 'व्यय + मोक्ष भाव',
    containerW: 440,
    containerH: 180,
    minFontPx: 24,
    maxFontPx: 58,
    explicitFontPx: 52,
  });
  assert.equal(explicitPx, 52);

  // First-class custom canvas (`sceneType: "custom"` + custom `backgroundShapes`/`props`) must NOT force rigid preset card boxes
  const customFacelessShot: BlueprintShotSpec = {
    sceneType: 'custom',
    background: 'blank_canvas',
    narration: 'Faceless custom typography scene.',
    characters: [],
    highlightCallout: 'Custom highlight',
    backgroundShapes: [
      { kind: 'rounded_rect', x: 50, y: 45, w: 72, h: 24, fill: '#0F172A' },
      { kind: 'text', x: 50, y: 45, w: 68, h: 18, text: 'व्यय + मोक्ष भाव', fill: '#FDE68A' },
    ],
  };
  assert.equal(
    hasActiveStructuredCardContent(customFacelessShot),
    false,
    'sceneType: "custom" with custom backgroundShapes must render freely without forced preset card overlay',
  );

  // Legacy comparison_card / diagram / checklist stay 100% active and backward compatible
  assert.equal(
    hasActiveStructuredCardContent({
      sceneType: 'comparison_card',
      narration: 'Compare.',
      leftText: 'खर्च?',
      rightText: 'व्यय + मोक्ष भाव',
    }),
    true,
  );
  assert.equal(
    hasActiveStructuredCardContent({
      sceneType: 'diagram',
      narration: 'Steps.',
      items: ['एक', 'दो', 'तीन'],
    }),
    true,
  );
});

test('44. kundali_wheel clamps strictly above bottom caption safe zone (y <= 0.70) and wraps houseMarkers like "Vyaya / Moksha" inside house cells', () => {
  // 1) Portrait 9:16 (height=1920): kundali_wheel authored low at y=0.72 clamps visual bottom <= 0.70 * 1920 (1344px)
  const clampedPortraitPy = clampPropVerticalBoundsByAspectRatio({
    py: 1920 * 0.72,
    propSize: 380,
    scale: 1.0,
    height: 1920,
    isPortrait: true,
    isLargeGround: false,
    propType: 'kundali_wheel',
    authoredYNorm: 0.72,
  });
  const portraitBottom = clampedPortraitPy + 380 * 0.50;
  assert.ok(
    portraitBottom <= 1920 * 0.70 + 0.5,
    `9:16 kundali_wheel bottom (${portraitBottom}) must stay <= 70% (${1920 * 0.70})`,
  );

  // 2) Landscape 16:9 (height=1080): kundali_wheel authored low at y=0.68 clamps visual bottom <= 0.70 * 1080 (756px)
  const clampedLandscapePy = clampPropVerticalBoundsByAspectRatio({
    py: 1080 * 0.68,
    propSize: 340,
    scale: 1.0,
    height: 1080,
    isPortrait: false,
    isLargeGround: false,
    propType: 'kundali_wheel',
    authoredYNorm: 0.68,
  });
  const landscapeBottom = clampedLandscapePy + 340 * 0.50;
  assert.ok(
    landscapeBottom <= 1080 * 0.70 + 0.5,
    `16:9 kundali_wheel bottom (${landscapeBottom}) must stay <= 70% (${1080 * 0.70})`,
  );

  // 3) House marker wrapping splits "Vyaya / Moksha" cleanly into 2 balanced lines sized inside triangular house width
  const fittedTri = fitKundaliHouseMarkerLines({
    markers: ['Vyaya / Moksha'],
    isDiamond: false,
    cellHalfSize: 110,
    baseFontPx: 19,
  });
  assert.deepEqual(fittedTri.lines, ['Vyaya', 'Moksha']);
  assert.ok(
    fittedTri.fontPx <= 14.5 && fittedTri.fontPx >= 7.5,
    `Wrapped triangular house marker fontPx should scale cleanly inside triangle, got ${fittedTri.fontPx}`,
  );
  assert.ok(fittedTri.maxLineWidthPx <= 110 * 0.45);
});

test('45. Vertical split-screen comparison scenes render left card solely in left panel and right card solely in right panel (zero duplication)', () => {
  const splitCompareShot: BlueprintShotSpec = {
    sceneType: 'comparison_card',
    narration: 'भ्रम बनाम सत्य।',
    leftLabel: 'भ्रम',
    leftText: 'खर्च?',
    rightLabel: 'सत्य',
    rightText: 'व्यय + मोक्ष भाव',
    splitScreen: {
      layout: 'vertical',
      panels: [
        { id: 'left_panel', title: 'भ्रम' },
        { id: 'right_panel', title: 'सत्य' },
      ],
    },
  };
  const [leftPanel, rightPanel] = buildVerticalSplitPanelShots(splitCompareShot);
  assert.equal(leftPanel.leftLabel, 'भ्रम');
  assert.equal(leftPanel.leftText, 'खर्च?');
  assert.equal(leftPanel.rightLabel, undefined, 'Left split panel must NOT duplicate rightLabel');
  assert.equal(leftPanel.rightText, undefined, 'Left split panel must NOT duplicate rightText');
  assert.equal(hasActiveStructuredCardContent(leftPanel), true, 'Single-side left panel card remains active');

  assert.equal(rightPanel.rightLabel, 'सत्य');
  assert.equal(rightPanel.rightText, 'व्यय + मोक्ष भाव');
  assert.equal(rightPanel.leftLabel, undefined, 'Right split panel must NOT duplicate leftLabel');
  assert.equal(rightPanel.leftText, undefined, 'Right split panel must NOT duplicate leftText');
  assert.equal(hasActiveStructuredCardContent(rightPanel), true, 'Single-side right panel card remains active');
});

test('46. Thought (?) & dialogue bubbles clamp to y >= headerBottom + 14px, viewport X bounds, and dodge comparison_card/diagram headers in 24-character crowds', () => {
  const headerBottom = computeTopHeaderBottomY({
    height: 1080,
    isPortrait: false,
    shot: { narration: 'Crowd dialogue.', title: '', badge: '' },
    brandName: 'OmniFlow Studio',
    hasBrandLogo: true,
  });
  const safeMinY = headerBottom + 14;
  const comparisonCardBox = { x: 260, y: 200, w: 680, h: 170 };
  const crowdFaceBoxes = Array.from({ length: 24 }, (_, idx) => ({
    x: 110 + idx * 70,
    y: 520,
    w: 52,
    h: 110,
  }));

  // 1) Dialogue bubble above an active speaker positioned right under a comparison_card header dodges the card & stays >= safeMinY
  const solvedDialogue = solveClampedBubblePosition({
    anchorX: 540,
    anchorTopY: 380,
    anchorHalfW: 48,
    boxW: 260,
    boxH: 64,
    safeMinX: 115,
    safeMaxX: 1805,
    safeMinY,
    safeMaxY: 820,
    placement: 'auto',
    obstacleBoxes: crowdFaceBoxes,
    cardBoxes: [comparisonCardBox],
  });
  assert.ok(solvedDialogue.y >= safeMinY, `Bubble y (${solvedDialogue.y}) must be >= headerBottom + 14px (${safeMinY})`);
  assert.ok(
    solvedDialogue.x >= 115 && solvedDialogue.x + 260 <= 1805,
    `Bubble X (${solvedDialogue.x}) must stay inside horizontal safe bounds`,
  );
  const overlapsCardX = solvedDialogue.x < comparisonCardBox.x + comparisonCardBox.w && solvedDialogue.x + 260 > comparisonCardBox.x;
  const overlapsCardY = solvedDialogue.y < comparisonCardBox.y + comparisonCardBox.h && solvedDialogue.y + 64 > comparisonCardBox.y;
  assert.equal(
    overlapsCardX && overlapsCardY,
    false,
    `Dialogue bubble (${solvedDialogue.x}, ${solvedDialogue.y}) must not collide with comparison_card header (${JSON.stringify(comparisonCardBox)})`,
  );

  // 2) Edge-anchored `?` thought bubble near top-left still clamps inside safeMinX and safeMinY
  const solvedThought = solveClampedBubblePosition({
    anchorX: 40,
    anchorTopY: 60,
    anchorHalfW: 36,
    boxW: 88,
    boxH: 48,
    safeMinX: 115,
    safeMaxX: 1805,
    safeMinY,
    safeMaxY: 820,
    placement: 'auto',
    cardBoxes: [comparisonCardBox],
  });
  assert.ok(solvedThought.x >= 115 && solvedThought.y >= safeMinY);
});

test('47. Captions preserve literal brackets such as "characters: []" while still stripping stage cues and timestamps', () => {
  const captionWithBrackets = stripAllMarkupForCaptions(
    '[0:08] [Visual: clean typography] Faceless mode (characters: []) with [pause] items[0] stays intact!',
  );
  assert.ok(
    captionWithBrackets.includes('(characters: [])'),
    `Expected literal "(characters: [])" preserved in captions, got: "${captionWithBrackets}"`,
  );
  assert.ok(
    captionWithBrackets.includes('items[0]'),
    `Expected literal "items[0]" preserved in captions, got: "${captionWithBrackets}"`,
  );
  assert.equal(captionWithBrackets.includes('[0:08]'), false);
  assert.equal(captionWithBrackets.includes('[Visual:'), false);
  assert.equal(captionWithBrackets.includes('[pause]'), false);
});

test('48. Dense 12-24 crowds fan evenly across 0.06..0.94 and 600-shape decor dot grids soften with radial contour falloff', () => {
  // 1) 24 bunched crowd characters (all starting near center 0.45..0.55) fan out cleanly across 0.06..0.94
  const width = 1920;
  const minX = width * 0.06;
  const maxX = width * 0.94;
  const bunchedAnchors = Array.from({ length: 24 }, (_, idx) => ({
    cx: width * (0.45 + (idx / 23) * 0.10),
    isHero: idx === 12,
  }));
  const distributed = distributeDenseCrowdHorizontalSlots({
    anchors: bunchedAnchors,
    minX,
    maxX,
  });
  assert.equal(distributed.length, 24);
  assert.ok(Math.abs(distributed[0] - minX) <= 1, `First crowd slot should anchor near 6% (${minX}), got ${distributed[0]}`);
  assert.ok(Math.abs(distributed[23] - maxX) <= 1, `Last crowd slot should anchor near 94% (${maxX}), got ${distributed[23]}`);
  for (let i = 0; i < distributed.length - 1; i++) {
    const gap = distributed[i + 1] - distributed[i];
    assert.ok(gap >= 60, `Pairwise gap between crowd members ${i} and ${i + 1} must be distinct (>= 60px at 1080p), got ${gap}`);
  }

  // 2) Dense circular `decor` dot cloud (`cx`/`cy`/`r`) on a 600-shape entity softens cleanly with radial contour falloff
  const dotCloud: BlueprintCustomShape[] = [];
  for (let gx = -5; gx <= 5; gx++) {
    for (let gy = -5; gy <= 5; gy++) {
      dotCloud.push({
        kind: 'circle',
        partRole: 'decor',
        cx: gx * 10,
        cy: gy * 10,
        r: 4,
        fill: '#F59E0B',
        opacity: 0.95,
      });
    }
  }
  const softenedDots = softenHighShapeSecondaryDecor(dotCloud, 600);
  assert.equal(softenedDots.subtleBackdropGridShapes.length, dotCloud.length);
  const centerDot = softenedDots.subtleBackdropGridShapes.find((s) => s.cx === 0 && s.cy === 0)!;
  const outerDot = softenedDots.subtleBackdropGridShapes.find((s) => s.cx === -50 && s.cy === -50)!;
  assert.ok((centerDot.opacity ?? 1) <= 0.26);
  assert.ok(
    (outerDot.opacity ?? 1) < (centerDot.opacity ?? 1),
    `Outer decor dot (${outerDot.opacity}) must fade softer than center dot (${centerDot.opacity})`,
  );
});

// ============================================================================
// PASS 3 Regression Tests: Voice Export Aliases, Exact Audio-Caption Sync,
// Zero-Preset Sample & Contract, Optional _aiBuilderContract, Validator Auto-Fixes
// ============================================================================

test('49. Legacy voiceProfile aliases (female_soft -> female_warm) and non-Hindi voiceMode values (en_neerja_india, mr_marathi) survive parsing and TTS spec mapping', () => {
  assert.equal(normalizeVoiceProfileAlias('female_soft'), 'female_warm');
  assert.equal(normalizeVoiceProfileAlias('female_gentle'), 'female_warm');
  assert.equal(normalizeVoiceProfileAlias('male_calm'), 'male_deep');
  assert.equal(normalizeVoiceProfileAlias('child'), 'child_voice');
  assert.equal(normalizeVoiceProfileAlias('female_bright'), 'female_bright');

  const parsed = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Voice Alias & Multilingual Check',
      language: 'en',
      audio: {
        voiceMode: 'en_neerja_india',
        bgmMode: 'cinematic_rise',
      },
      assetLibrary: {
        characters: {
          meera: {
            characterId: 'meera',
            name: 'Meera',
            role: 'hero',
            voiceProfile: 'female_soft',
          },
        },
      },
      shots: [
        {
          narration: 'Hello! Today we discover exact voice sync.',
          durationSec: 4,
          speakerCharacterId: 'meera',
          characters: [{ characterId: 'meera', assetRef: 'characters.meera', position: 'center' }],
          dialogueTurns: [
            { speakerCharacterId: 'meera', voiceProfile: 'female_soft', text: 'Hello! Today we discover exact voice sync.' },
          ],
        },
      ],
    }),
  );

  assert.equal(parsed.ok, true);
  assert.equal(parsed.preset?.language, 'en');
  assert.equal(parsed.preset?.audio?.voiceMode, 'en_neerja_india');
  const hydratedShot = parsed.preset?.shots?.[0];
  assert.equal(hydratedShot?.characters?.[0]?.voiceProfile, 'female_warm');
  assert.equal(hydratedShot?.dialogueTurns?.[0]?.voiceProfile, 'female_warm');

  const specs = buildStoryboardVoiceSpecs({
    scenes: [
      {
        id: 'voice_alias_shot_1',
        title: '',
        narration: hydratedShot!.narration,
        captionText: hydratedShot!.narration,
        durationSec: 4,
        speakerCharacterId: 'meera',
        customAnim: { blueprintShot: hydratedShot },
      },
    ],
  } as unknown as Parameters<typeof buildStoryboardVoiceSpecs>[0]);
  assert.equal(specs[0]?.voiceProfile, 'female_warm');
  assert.equal(specs[0]?.speaker, 'female');
  assert.equal(specs[0]?.dialogueTurns?.[0]?.voiceProfile, 'female_warm');
  assert.equal(specs[0]?.dialogueTurns?.[0]?.speaker, 'female');
});

test('50. Exact voice-to-caption timeline duration lock and dialogueTurn/punctuation/anchor word-highlight alignment', () => {
  // 1) Multi-speaker dialogueTurnWindows alignment: words stay strictly inside turn windows and pause across silent inter-turn gaps
  const alignedDialogue = alignCaptionWordTimingsToSpeech({
    captionText: 'Aarav speaks first. Neha answers cleanly!',
    narrationText: 'Aarav speaks first. Neha answers cleanly!',
    leadNorm: 0.04,
    voicedEndNorm: 0.96,
    dialogueTurnWindows: [
      { speakerId: 'aarav', text: 'Aarav speaks first.', startNorm: 0.05, endNorm: 0.40, voicedStartNorm: 0.05, voicedEndNorm: 0.40 },
      { speakerId: 'neha', text: 'Neha answers cleanly!', startNorm: 0.62, endNorm: 0.94, voicedStartNorm: 0.62, voicedEndNorm: 0.94 }, // 0.22 normalized silent pause between turns!
    ],
  });
  assert.equal(alignedDialogue.length, 6);
  // Turn 1 words ("Aarav", "speaks", "first.") stay inside [0.05, 0.40]
  assert.ok(alignedDialogue[0].startNorm >= 0.049 && alignedDialogue[2].endNorm <= 0.405);
  // Turn 2 words ("Neha", "answers", "cleanly!") wait until turn 2 starts at 0.62
  assert.ok(
    alignedDialogue[3].startNorm >= 0.619,
    `Turn 2 word "Neha" should start at >= 0.62 after silent pause, got ${alignedDialogue[3].startNorm}`,
  );
  assert.ok(alignedDialogue[5].endNorm <= 0.945);

  // 2) Shortened captionText differing from longer narrationText anchors shared spoken words cleanly
  const alignedAnchor = alignCaptionWordTimingsToSpeech({
    captionText: 'Focus builds mastery',
    narrationText: 'Intro preamble before Focus eventually builds true lifelong mastery right now',
    leadNorm: 0.0,
    voicedEndNorm: 1.0,
  });
  assert.equal(alignedAnchor.length, 3);
  // "Focus" appears after "Intro preamble before" so it should not start at 0.00
  assert.ok(
    alignedAnchor[0].startNorm > 0.12 && alignedAnchor[0].startNorm < 0.45,
    `Expected anchored "Focus" startNorm in mid-early range, got ${alignedAnchor[0].startNorm}`,
  );
  assert.ok(alignedAnchor[1].startNorm >= alignedAnchor[0].endNorm - 0.001);
  assert.ok(alignedAnchor[2].startNorm >= alignedAnchor[1].endNorm - 0.001);
  assert.ok(alignedAnchor[2].endNorm <= 1.0);
});

test('51. Zero-preset Sample Blueprint & _aiBuilderContract enforce custom blank_canvas, single-hierarchy limbs, turnYaw, 0..1 emitters & baseSpriteId', () => {
  const sample = createSampleMasterBlueprintFile();
  const contract = createCompactAiBuilderContract();

  // Zero preset widgets in sample
  for (const shot of sample.shots || []) {
    assert.equal(shot.sceneType, 'custom');
    assert.equal(shot.background, 'blank_canvas');
    assert.equal(shot.leftLabel, undefined);
    assert.equal(shot.rightLabel, undefined);
    assert.equal(shot.items, undefined);
    for (const prop of shot.props || []) {
      assert.equal(prop.type, 'custom', 'Sample props must use custom vector artwork instead of preset prop types');
    }
  }
  assert.equal(sample.assetLibrary?.characters?.story_guide?.style, 'custom');
  assert.equal(sample.assetLibrary?.characters?.mentor_neha?.style, 'custom');
  assert.equal(sample.assetLibrary?.characters?.mentor_neha?.characterPreset, undefined);

  // Contract rules cover PASS 1B/2/3 standards
  const joinedRules = contract.coreRules.join(' ');
  assert.ok(joinedRules.includes('blank_canvas'));
  assert.ok(joinedRules.includes('single-hierarchy'));
  assert.ok(joinedRules.includes('turnYaw'));
  assert.ok(joinedRules.includes('baseSpriteId'));
  assert.ok(joinedRules.includes('0..1'));
  assert.ok(joinedRules.toLowerCase().includes('seated/driving riders'));
  assert.ok(joinedRules.includes('_aiBuilderContract'));
});

test('52. Lite omniflow-master-blueprint-v4 JSON without _aiBuilderContract validates and parses with 0 errors and 0 warnings', () => {
  const liteBlueprint = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Lite Custom Blueprint (No Contract Block)',
    language: 'hi',
    format: { aspectRatio: '9:16', width: 1080, height: 1920, fps: 30 },
    audio: { voiceMode: 'hi_swara_natural', bgmMode: 'ambient_chill' },
    shots: [
      {
        sceneType: 'custom',
        background: 'blank_canvas',
        narration: 'यह लाइट ब्लूप्रिंट बिना कॉन्ट्रैक्ट ब्लॉक के भी पूरी तरह मान्य है।',
        durationSec: 4.5,
        canvasGradient: {
          type: 'linear',
          angleDeg: 180,
          stops: [
            { offset: 0, color: '#0F172A' },
            { offset: 1, color: '#1E293B' },
          ],
        },
        backgroundShapes: [
          { kind: 'text', x: 50, y: 34, text: 'Lite Custom Scene', fontSize: 56, fontWeight: 800, fill: '#F8FAFC', align: 'center' },
        ],
      },
    ],
  };

  const json = JSON.stringify(liteBlueprint);
  const val = validateAndAutoFixBlueprint(json);
  assert.equal(val.ok, true, `Lite blueprint validation errors: ${JSON.stringify(val.errors)}`);
  assert.equal(val.errors.length, 0);
  assert.equal(val.warnings.length, 0);

  const parsed = parseAndValidatePresetJson(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.preset?.shots?.length, 1);
  assert.equal(parsed.preset?.audio?.voiceMode, 'hi_swara_natural');
});

test('53. validateAndAutoFixBlueprint auto-normalizes layer:"in_front", voiceProfile:"female_soft", 0..100 particleEmitters, and non-ground props y > 0.78 while preserving ground props', () => {
  const rawInput = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Auto-Normalization Verification',
    format: { aspectRatio: '9:16', width: 1080, height: 1920, fps: 30 },
    assetLibrary: {
      characters: {
        guide_f: {
          characterId: 'guide_f',
          name: 'Meera',
          voiceProfile: 'female_soft',
        },
      },
    },
    shots: [
      {
        sceneType: 'custom',
        background: 'blank_canvas',
        narration: 'ऑटो-नॉर्मलाइज़ेशन परीक्षण।',
        durationSec: 4,
        characters: [{ characterId: 'guide_f', voiceProfile: 'female_gentle', position: 'center' }],
        dialogueTurns: [{ speakerCharacterId: 'guide_f', voiceProfile: 'female_soft', text: 'नमस्ते!' }],
        particleEmitters: [
          {
            id: 'spark_storm',
            shape: 'spark',
            x: 50,
            y: 40,
            width: 80,
            height: 60,
            layer: 'in_front',
            count: 24,
          },
        ],
        props: [
          { id: 'floating_lantern', type: 'custom', x: 0.5, y: 0.88, layer: 'in_front', customShapes: [{ kind: 'circle', cx: 0, cy: 0, r: 14, fill: '#FACC15' }] },
          { id: 'floating_orb_pct', type: 'custom', x: 30, y: 86, customShapes: [{ kind: 'circle', cx: 0, cy: 0, r: 12, fill: '#38BDF8' }] },
          { id: 'hero_chariot', type: 'car', x: 0.5, y: 0.86 },
          { id: 'hero_horse', type: 'custom', species: 'horse', x: 0.65, y: 0.86 },
        ],
      },
    ],
  };

  const val = validateAndAutoFixBlueprint(JSON.stringify(rawInput));
  assert.equal(val.ok, true, `Auto-fix validation failed: ${JSON.stringify(val.errors)}`);
  const fixed = val.fixedObject as Record<string, unknown>;
  const libChars = ((fixed.assetLibrary as Record<string, unknown>).characters as Record<string, Record<string, unknown>>);
  assert.equal(libChars.guide_f.voiceProfile, 'female_warm');

  const shot0 = (fixed.shots as Record<string, unknown>[])[0];
  const chars0 = shot0.characters as Record<string, unknown>[];
  assert.equal(chars0[0].voiceProfile, 'female_warm');

  const turns0 = shot0.dialogueTurns as Record<string, unknown>[];
  assert.equal(turns0[0].voiceProfile, 'female_warm');

  const emitter0 = (shot0.particleEmitters as Record<string, unknown>[])[0];
  assert.equal(emitter0.layer, 'foreground');
  assert.equal(emitter0.x, 0.5);
  assert.equal(emitter0.y, 0.4);
  assert.equal(emitter0.width, 0.8);
  assert.equal(emitter0.height, 0.6);

  const props0 = shot0.props as Record<string, unknown>[];
  assert.equal(props0[0].layer, 'front_overlay');
  assert.equal(props0[0].y, 0.76, 'Non-ground prop y=0.88 must auto-clamp to 0.76 above captions');
  assert.equal(props0[1].y, 76, 'Non-ground percentage prop y=86 must auto-clamp to 76 above captions');
  assert.equal(props0[2].y, 0.86, 'Ground-anchored car prop y=0.86 must NOT be lifted');
  assert.equal(props0[3].y, 0.86, 'Ground-anchored horse prop y=0.86 must NOT be lifted');

  const codes = new Set(val.autoFixes.map((f) => f.code));
  assert.ok(codes.has('VOICE_PROFILE_NORMALIZED'));
  assert.ok(codes.has('PARTICLE_EMITTER_LAYER_NORMALIZED'));
  assert.ok(codes.has('PARTICLE_EMITTER_COORDS_NORMALIZED'));
  assert.ok(codes.has('PROP_LAYER_NORMALIZED'));
  assert.ok(codes.has('PROP_SAFE_ZONE_Y_CLAMPED'));
});

test('54. PASS 4 vehicle_rig rotates wheels proportional to horizontal travel and applies smooth moving chassis bounce', () => {
  const customChariotShapes: BlueprintCustomShape[] = [
    { kind: 'rect', x: 0, y: -20, w: 120, h: 40, fill: '#B45309', partRole: 'torso' },
    { kind: 'circle', x: -40, y: 12, r: 18, pivotX: -40, pivotY: 12, fill: '#1E293B', partRole: 'back_wheel' },
    { kind: 'circle', x: 40, y: 12, r: 18, pivotX: 40, pivotY: 12, fill: '#1E293B', partRole: 'front_wheel' },
  ];

  // Wheel rotation scales strictly linearly with horizontal displacement (displacementPx / wheelRadiusPx)
  const spin100 = computePropWheelSpinRad({
    propType: 'custom',
    customShapes: customChariotShapes,
    isMoving: true,
    displacementPx: 100,
    propSize: 130,
    effPropScale: 1,
    hasDrivingCharacter: false,
    globalSec: 1.0,
  });
  const spin300 = computePropWheelSpinRad({
    propType: 'custom',
    customShapes: customChariotShapes,
    isMoving: true,
    displacementPx: 300,
    propSize: 130,
    effPropScale: 1,
    hasDrivingCharacter: false,
    globalSec: 2.0,
  });
  assert.ok(spin100 > 0, 'Moving wheel-rigged prop must produce positive wheel spin');
  assert.ok(
    Math.abs(spin300 / spin100 - 3) < 1e-6,
    `Wheel rotation must be strictly proportional to displacement (expected 3x, got ${spin300 / spin100})`,
  );

  // Built-in chariot, car, bike are all recognized by vehicle_rig
  const chariotMoving = computeVehicleRigFrameState({
    propType: 'chariot',
    isMoving: true,
    displacementPx: 240,
    propSize: 130,
    effPropScale: 1,
    globalSec: 0.14,
  });
  assert.equal(chariotMoving.isVehicleRig, true);
  assert.ok(chariotMoving.wheelSpinRad > 0);
  assert.ok(Math.abs(chariotMoving.chassisBouncePx) > 0.05, 'Moving vehicle chassis must apply subtle suspension bounce');
  assert.ok(Math.abs(chariotMoving.chassisBouncePx) <= 2.2, 'Chassis bounce must remain subtle and controlled');

  // Stationary vehicle has zero bounce and zero spin
  const carParked = computeVehicleRigFrameState({
    propType: 'car',
    isMoving: false,
    displacementPx: 0,
    propSize: 130,
    effPropScale: 1,
    globalSec: 1.5,
  });
  assert.equal(carParked.isVehicleRig, true);
  assert.equal(carParked.wheelSpinRad, 0);
  assert.equal(carParked.chassisBouncePx, 0);
  assert.equal(carParked.chassisPitchRad, 0);
});

test('55. PASS 4 creature_rig drives sinusoidal wing flapping, tail sway, diagonal 4-leg stride, and flag flutter', () => {
  const birdShapes: BlueprintCustomShape[] = [
    { kind: 'ellipse', x: 0, y: 0, rx: 22, ry: 12, fill: '#F59E0B', partRole: 'torso' },
    { kind: 'path', d: 'M 0 0 L -42 -18 L -30 8 Z', pivotX: -4, pivotY: -2, partRole: 'left_wing' },
    { kind: 'path', d: 'M -36 -14 L -62 -24 L -48 2 Z', pivotX: -36, pivotY: -14, partRole: 'left_wing_tip' },
    { kind: 'path', d: 'M 0 0 L 42 -18 L 30 8 Z', pivotX: 4, pivotY: -2, partRole: 'right_wing' },
    { kind: 'path', d: 'M 36 -14 L 62 -24 L 48 2 Z', pivotX: 36, pivotY: -14, partRole: 'right_wing_tip' },
    { kind: 'path', d: 'M 0 8 L -14 34 L 14 34 Z', pivotX: 0, pivotY: 10, partRole: 'tail' },
    { kind: 'path', d: 'M 0 30 L -8 48 L 8 48 Z', pivotX: 0, pivotY: 30, partRole: 'tail_tip' },
  ];
  assert.equal(hasCustomCreaturePartRoles(birdShapes), true);
  assert.equal(isCreaturePartRole('left_wing'), true);
  assert.equal(isCreaturePartRole('front_left_leg'), true);
  assert.equal(isWindFlutterPartRole('cape'), true);

  // Opposite-sign symmetric wing flapping + hierarchical parentRole on wing tips
  const lw = computeCreatureRigPartTransform({ partRole: 'left_wing', globalSec: 0.2, isMoving: true, isFlying: true });
  const rw = computeCreatureRigPartTransform({ partRole: 'right_wing', globalSec: 0.2, isMoving: true, isFlying: true });
  assert.ok(Math.abs(lw.rotationRad) > 0.1, 'Left wing must flap actively');
  assert.ok(Math.abs(lw.rotationRad + rw.rotationRad) < 1e-6, 'Left and right wings must mirror symmetrically');
  const lwt = computeCreatureRigPartTransform({ partRole: 'left_wing_tip', globalSec: 0.2, isMoving: true, isFlying: true });
  assert.equal(lwt.parentRole, 'left_wing', 'left_wing_tip must inherit from left_wing parent joint');
  assert.notEqual(lwt.rotationRad, lw.rotationRad, 'Wing tip must flex with phase delay');

  // Tail & tail_tip organic sway
  const tail = computeCreatureRigPartTransform({ partRole: 'tail', globalSec: 0.35, isMoving: true });
  const tailTip = computeCreatureRigPartTransform({ partRole: 'tail_tip', globalSec: 0.35, isMoving: true });
  assert.ok(Math.abs(tail.rotationRad) > 0.05);
  assert.equal(tailTip.parentRole, 'tail');

  // Natural diagonal-pair 4-leg quadruped stride: front_left & back_right move together, opposite front_right & back_left
  const fl = computeCreatureRigPartTransform({ partRole: 'front_left_leg', globalSec: 0.22, isMoving: true });
  const fr = computeCreatureRigPartTransform({ partRole: 'front_right_leg', globalSec: 0.22, isMoving: true });
  const bl = computeCreatureRigPartTransform({ partRole: 'back_left_leg', globalSec: 0.22, isMoving: true });
  const br = computeCreatureRigPartTransform({ partRole: 'back_right_leg', globalSec: 0.22, isMoving: true });
  assert.ok(fl.rotationRad * fr.rotationRad < 0, 'Front left and front right legs must swing opposite each other');
  assert.ok(fl.rotationRad * br.rotationRad > 0, 'Diagonal pair (front_left + back_right) must stay in phase');
  assert.ok(fr.rotationRad * bl.rotationRad > 0, 'Opposite diagonal pair (front_right + back_left) must stay in phase');
});

test('56. PASS 4 cutout part-rigging resolves #/assetLibrary/media/<key> and preserves hierarchical pivotX/pivotY transforms', () => {
  const inlineSvg = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="%23F59E0B"/></svg>';
  const resolvedShots = resolveBlueprintAssetLibraryShots(
    [
      {
        durationSec: 4,
        narration: 'Cutout test',
        props: [
          {
            id: 'garuda_cutout',
            type: 'custom',
            x: 50,
            y: 45,
            customShapes: [
              { kind: 'image', src: '#/assetLibrary/media/wing_upper', x: -20, y: -10, w: 40, h: 20, pivotX: 0, pivotY: 0, partRole: 'left_wing' },
              { kind: 'image', src: '#/assetLibrary/media/wing_tip', x: -50, y: -10, w: 30, h: 16, pivotX: -36, pivotY: 0, partRole: 'left_wing_tip' },
            ],
          },
        ],
      },
    ],
    {
      media: {
        wing_upper: inlineSvg,
        wing_tip: inlineSvg,
      },
    },
  );
  const propShapes = resolvedShots[0].props?.[0].customShapes ?? [];
  assert.equal(propShapes[0].src, inlineSvg, 'kind: "image" #/assetLibrary/media/<key> must resolve to inline SVG data URI');
  assert.equal(propShapes[1].src, inlineSvg);

  // Verify exact 90-degree parent joint pivot rotation propagates into child cutout pivot
  const parentJoint = computeCutoutPartPivotTransform({
    shape: propShapes[0],
    localRotationRad: Math.PI / 2,
    localDx: 10,
    localDy: -5,
  });
  assert.equal(parentJoint.pivotX, 0);
  assert.equal(parentJoint.pivotY, 0);
  assert.equal(parentJoint.tx, 10);
  assert.equal(parentJoint.ty, -5);

  const childJoint = computeCutoutPartPivotTransform({
    shape: propShapes[1],
    localRotationRad: Math.PI / 4,
    parentTransform: {
      pivotX: parentJoint.pivotX,
      pivotY: parentJoint.pivotY,
      rotationRad: parentJoint.rotationRad,
      dx: parentJoint.tx - parentJoint.pivotX,
      dy: parentJoint.ty - parentJoint.pivotY,
    },
  });
  // Rotating (-36, 0) by +90deg around (0, 0) yields (0, -36), plus parent translation (10, -5) => (10, -41)
  assert.ok(Math.abs(childJoint.tx - 10) < 1e-6, `Expected child tx=10, got ${childJoint.tx}`);
  assert.ok(Math.abs(childJoint.ty - -41) < 1e-6, `Expected child ty=-41, got ${childJoint.ty}`);
  assert.ok(Math.abs(childJoint.rotationRad - (Math.PI * 3) / 4) < 1e-6, 'Child rotation must compose parent + local');
});

test('57. PASS 4 style: illustrated presets, vehicles, and Path2D clipMask + clipChildren render cleanly with active clip', () => {
  // Verify organic Bezier head contour ratios differ meaningfully by gender/anime/role
  const maleHead = computeIllustratedHeadContourSpec({ headR: 22, headCy: -24.5, isFemale: false, role: 'mentor' });
  const femaleHead = computeIllustratedHeadContourSpec({ headR: 22, headCy: -24.5, isFemale: true, role: 'seeker' });
  const animeHead = computeIllustratedHeadContourSpec({ headR: 22, headCy: -24.5, isAnime: true });
  assert.ok(femaleHead.jawX < maleHead.jawX, 'Female illustrated jawline should taper more delicately than male');
  assert.ok(animeHead.jawX < maleHead.jawX, 'Anime hero jawline should taper sharply to the chin');
  assert.ok(maleHead.chinY > maleHead.jawY, 'Chin Y must sit cleanly below jawline');

  // Lightweight mock Path2D + CanvasRenderingContext2D to smoke-test full rendering AND assert Path2D clipMask stays active!
  const prevPath2D = (globalThis as unknown as { Path2D?: unknown }).Path2D;
  class MockPath2D {
    d?: string;
    constructor(d?: string) {
      this.d = d;
    }
  }
  (globalThis as unknown as { Path2D?: unknown }).Path2D = MockPath2D;

  const clipStack: boolean[] = [false];
  let path2DClipCalls = 0;
  let fillsUnderActivePath2DClip = 0;

  const mockGrad = { addColorStop: () => {} };
  const mockCtx = {
    canvas: { width: 1080, height: 1920 },
    fillStyle: '#000',
    strokeStyle: '#000',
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
    save: () => {
      clipStack.push(clipStack[clipStack.length - 1]);
    },
    restore: () => {
      if (clipStack.length > 1) clipStack.pop();
    },
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    transform: () => {},
    setTransform: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    arc: () => {},
    arcTo: () => {},
    ellipse: () => {},
    rect: () => {},
    roundRect: () => {},
    clip: (arg?: unknown) => {
      if (arg instanceof MockPath2D) {
        path2DClipCalls++;
        clipStack[clipStack.length - 1] = true;
      }
    },
    fill: () => {
      if (clipStack[clipStack.length - 1]) {
        fillsUnderActivePath2DClip++;
      }
    },
    stroke: () => {},
    fillRect: () => {
      if (clipStack[clipStack.length - 1]) {
        fillsUnderActivePath2DClip++;
      }
    },
    strokeRect: () => {},
    clearRect: () => {},
    fillText: () => {},
    strokeText: () => {},
    measureText: (txt: string) => ({ width: txt.length * 10 }),
    setLineDash: () => {},
    drawImage: () => {},
    createLinearGradient: () => mockGrad,
    createRadialGradient: () => mockGrad,
  } as unknown as CanvasRenderingContext2D;

  try {
    const shot: BlueprintShotSpec = {
      durationSec: 6,
      narration: 'Testing illustrated presets, vehicles, creature props, and clipped Bezier paths.',
      background: 'blank_canvas',
      characters: [
        { id: 'c1', name: 'Acharya', characterPreset: 'vedic_acharya', style: 'illustrated', x: 18, y: 74, expression: 'calm', action: 'speaking' },
        { id: 'c2', name: 'Jyotish', characterPreset: 'modern_jyotish', style: 'illustrated', x: 36, y: 74, expression: 'happy', action: 'explaining' },
        { id: 'c3', name: 'Hero', characterPreset: 'anime_hero', style: 'anime', x: 54, y: 74, expression: 'surprised', action: 'pointing' },
        { id: 'c4', name: 'Mentor', characterPreset: 'corporate_mentor', style: 'illustrated', x: 70, y: 74, expression: 'confident', action: 'idle' },
        { id: 'c5', name: 'Seeker', characterPreset: 'female_seeker', style: 'illustrated', x: 86, y: 74, expression: 'happy', action: 'waving' },
      ],
      props: [
        { id: 'car1', type: 'car', fromX: 15, toX: 85, y: 80, accentColor: '#2563EB' },
        { id: 'bike1', type: 'bike', fromX: 80, toX: 25, y: 82, accentColor: '#E11D48' },
        {
          id: 'temple_clipped',
          type: 'custom',
          x: 50,
          y: 42,
          customShapes: [
            {
              kind: 'path',
              d: 'M -50 40 C -45 -10 -15 -50 0 -60 C 15 -50 45 -10 50 40 Z',
              fillGradient: {
                type: 'linear',
                angleDeg: 180,
                stops: [
                  { offset: 0, color: '#FDE68A' },
                  { offset: 0.5, color: '#D97706' },
                  { offset: 1, color: '#78350F' },
                ],
              },
              clipMask: true,
              clipChildren: [
                { kind: 'rect', x: 0, y: 0, w: 120, h: 24, fill: '#FEF3C7' },
                { kind: 'circle', x: 0, y: -20, r: 16, fill: '#F59E0B' },
              ],
            },
            {
              kind: 'path',
              d: 'M 0 -60 L 28 -54 L 6 -44 Z',
              pivotX: 0,
              pivotY: -60,
              fill: '#EA580C',
              partRole: 'cape',
            },
          ],
        },
      ],
    };

    drawBlueprint2dScene({
      ctx: mockCtx,
      width: 1080,
      height: 1920,
      shot,
      driverState: {
        mouthOpenness: 0.45,
        viseme: 'aa',
        blinkAmount: 0,
        headTiltRad: 0.04,
        energyPulse: 0.5,
        gestureBoost: 0.6,
        impactBoost: 0.1,
        customOverlayDraws: [],
      },
      globalSec: 1.8,
      localSec: 1.8,
      sceneProgress: 0.3,
      primaryBg: '#0B1026',
      secondaryBg: '#1E1B4B',
      accentColor: '#F59E0B',
      metallicAccent: '#FDE68A',
      shotSpeaker: 'male',
    });

    assert.ok(path2DClipCalls >= 1, 'kind: "path" with clipMask: true must call ctx.clip(Path2D)');
    assert.ok(
      fillsUnderActivePath2DClip >= 2,
      `clipChildren must draw while Path2D clip mask is actively applied (got ${fillsUnderActivePath2DClip} clipped fills)`,
    );
  } finally {
    if (prevPath2D === undefined) {
      delete (globalThis as unknown as { Path2D?: unknown }).Path2D;
    } else {
      (globalThis as unknown as { Path2D?: unknown }).Path2D = prevPath2D;
    }
  }
});

// ============================================================================
// FINAL END-TO-END CONSOLIDATION AUDIT TESTS (Passes 1–4)
// ============================================================================

test('58. Canvas save/restore parity & cross-pass stress render (illustrated + anime + vehicle_rig + creature_rig + clipMask + splitScreen + kundali_wheel + particles + bubbles) ends at exact saveDepth 0 in 9:16 and 16:9', () => {
  const prevPath2D = (globalThis as unknown as { Path2D?: unknown }).Path2D;
  class MockPath2D {
    d: string;
    constructor(d = '') {
      this.d = d;
    }
  }
  (globalThis as unknown as { Path2D: unknown }).Path2D = MockPath2D;

  try {
    const createStrictParityMockCtx = () => {
      let saveDepth = 0;
      let minSaveDepth = 0;
      let maxSaveDepth = 0;
      const noop = () => {};
      const grad = { addColorStop: noop };
      const ctx = new Proxy(
        {
          save() {
            saveDepth += 1;
            if (saveDepth > maxSaveDepth) maxSaveDepth = saveDepth;
          },
          restore() {
            saveDepth -= 1;
            if (saveDepth < minSaveDepth) minSaveDepth = saveDepth;
          },
          createLinearGradient: () => grad,
          createRadialGradient: () => grad,
          createPattern: () => null,
          measureText: (t: string) => ({ width: Math.max(12, String(t || '').length * 10) }),
          getLineDash: () => [],
          globalAlpha: 1,
          globalCompositeOperation: 'source-over',
          fillStyle: '#000',
          strokeStyle: '#000',
          lineWidth: 1,
          lineCap: 'round',
          lineJoin: 'round',
          font: '600 18px sans-serif',
          textAlign: 'left',
          textBaseline: 'alphabetic',
          shadowColor: 'transparent',
          shadowBlur: 0,
          shadowOffsetX: 0,
          shadowOffsetY: 0,
          filter: 'none',
        } as Record<string, unknown>,
        {
          get(target, prop) {
            if (prop in target) return target[prop as string];
            return noop;
          },
        },
      ) as unknown as CanvasRenderingContext2D;
      return {
        ctx,
        getStats: () => ({ saveDepth, minSaveDepth, maxSaveDepth }),
      };
    };

    const stressShots: BlueprintShotSpec[] = [
      {
        sceneType: 'custom',
        background: 'blank_canvas',
        canvasGradient: { type: 'linear', stops: [{ offset: 0, color: '#0B1026' }, { offset: 1, color: '#1E1B4B' }] },
        narration: 'Full cross-pass visual verification frame.',
        captionText: 'Full cross-pass visual verification frame.',
        durationSec: 5,
        ambientEffect: 'sparks',
        particleEmitters: [
          {
            id: 'audit_sparks',
            x: 0.5,
            y: 0.4,
            width: 1.1,
            height: 0.35,
            shape: 'spark',
            count: 14,
            color: '#FDE68A',
            layer: 'in_front',
          },
        ],
        backgroundShapes: [
          {
            kind: 'path',
            d: 'M -40 -25 L 40 -25 L 40 25 L -40 25 Z',
            x: 50,
            y: 45,
            w: 80,
            h: 50,
            clipMask: true,
            clipChildren: [
              { kind: 'circle', x: 0, y: 0, r: 16, fill: '#38BDF8' },
            ],
          },
        ],
        characters: [
          {
            characterId: 'acharya',
            name: 'Acharya',
            style: 'illustrated',
            characterPreset: 'vedic_acharya',
            position: 'left',
            action: 'speaking',
            expression: 'calm',
            speechBubble: { text: 'Stay balanced and focused.', style: 'speech' },
          },
          {
            characterId: 'hero',
            name: 'Hero',
            style: 'anime',
            characterPreset: 'anime_hero',
            position: 'right',
            turnYaw: 180,
            action: 'idle',
          },
          {
            characterId: 'rider',
            name: 'Sarathi',
            style: 'illustrated',
            pose: 'seated',
            action: 'driving',
            fromX: 25,
            toX: 70,
          },
          {
            characterId: 'dragon_custom',
            name: 'Agni',
            style: 'custom',
            rigType: 'avian',
            x: 78,
            y: 42,
            customShapes: [
              { kind: 'ellipse', x: 0, y: 0, rx: 32, ry: 18, fill: '#DC2626', partRole: 'torso' },
              { kind: 'polygon', points: [[0, -6], [42, -38], [26, 2]], fill: '#F59E0B', partRole: 'wing' },
              { kind: 'path', d: 'M -30 4 Q -52 12 -64 -4', stroke: '#B91C1C', strokeWidth: 5, partRole: 'tail' },
            ],
          },
        ],
        props: [
          {
            id: 'ratha_car',
            type: 'custom',
            species: 'horse',
            fromX: 25,
            toX: 70,
            y: 72,
            customShapes: [
              { kind: 'rect', x: 0, y: -12, w: 72, h: 24, fill: '#B45309', partRole: 'torso' },
              { kind: 'circle', x: -24, y: 12, r: 12, fill: '#1F2937', partRole: 'back_wheel' },
              { kind: 'circle', x: 24, y: 12, r: 12, fill: '#1F2937', partRole: 'front_wheel' },
            ],
          },
          {
            type: 'kundali_wheel',
            x: 50,
            y: 34,
            scale: 0.9,
            houseMarkers: { '1': ['Sun', 'Mercury'], '10': ['Saturn'] },
          },
        ],
      },
      {
        sceneType: 'custom',
        background: 'blank_canvas',
        narration: 'Split-screen verification shot.',
        captionText: 'Split-screen verification shot.',
        durationSec: 4,
        splitScreen: {
          layout: 'vertical',
          panels: [
            {
              id: 'left',
              title: 'Before',
              background: 'cosmos',
              characters: [{ characterId: 'p1', name: 'A', style: 'illustrated', position: 'center' }],
            },
            {
              id: 'right',
              title: 'After',
              background: 'blank_canvas',
              characters: [{ characterId: 'p2', name: 'B', style: 'illustrated', position: 'center' }],
            },
          ],
        },
        characters: [
          { characterId: 'p1', name: 'A', style: 'illustrated', position: 'left' },
          { characterId: 'p2', name: 'B', style: 'illustrated', position: 'right' },
        ],
      },
    ];

    const viewports: Array<[number, number]> = [
      [1080, 1920],
      [1920, 1080],
    ];
    for (const [vw, vh] of viewports) {
      for (const shot of stressShots) {
        const { ctx, getStats } = createStrictParityMockCtx();
        drawBlueprint2dScene({
          ctx,
          width: vw,
          height: vh,
          shot,
          driverState: {
            mouthOpenness: 0.5,
            viseme: 'aa',
            blinkAmount: 0.1,
            headTiltRad: 0.03,
            energyPulse: 0.6,
            gestureBoost: 0.5,
            impactBoost: 0.1,
            customOverlayDraws: [],
          },
          globalSec: 2.0,
          localSec: 2.0,
          sceneProgress: 0.45,
          primaryBg: '#0B1026',
          secondaryBg: '#1E1B4B',
          accentColor: '#F59E0B',
          metallicAccent: '#FDE68A',
          shotSpeaker: 'male',
        });
        const stats = getStats();
        assert.equal(
          stats.saveDepth,
          0,
          `Canvas save/restore depth must end at 0 for ${vw}x${vh} (got ${stats.saveDepth}, max=${stats.maxSaveDepth})`,
        );
        assert.ok(
          stats.minSaveDepth >= 0,
          `Canvas restore() must never underflow below 0 (got min=${stats.minSaveDepth})`,
        );
      }
    }

    // Verify Pass 4 headContour crown aligns cleanly with Pass 1 headTopY measurement
    const contour = computeIllustratedHeadContourSpec({ headR: 20, headCy: -24.5 });
    const headMetrics = measureCharacterHeadTopOffsetUnits({
      characterId: 'acharya',
      style: 'illustrated',
      characterPreset: 'vedic_acharya',
    });
    assert.ok(
      contour.crownY < -40 && headMetrics.headTopUnitsFromFoot >= 180,
      `Illustrated head contour crown (${contour.crownY}) and headTop measurement (${headMetrics.headTopUnitsFromFoot}) must stay aligned`,
    );
  } finally {
    if (prevPath2D === undefined) {
      delete (globalThis as unknown as { Path2D?: unknown }).Path2D;
    } else {
      (globalThis as unknown as { Path2D?: unknown }).Path2D = prevPath2D;
    }
  }
});

test('59. Audio & caption sync edge cases: dialogueTurns-only shots get accurate spoken weight in detectSilenceSnappedShotDurations and silent shots preserve 1:1 lock in compileTimedStoryboard', () => {
  // 1) Mock 10s AudioBuffer with a clear silence valley around 6.8s (matching Shot 1 long dialogueTurns vs Shot 2 short line)
  const sampleRate = 1000;
  const totalSec = 10;
  const data = new Float32Array(sampleRate * totalSec);
  for (let i = 0; i < data.length; i++) {
    const t = i / sampleRate;
    const isSilenceValley = t >= 6.6 && t <= 7.0;
    data[i] = isSilenceValley ? 0 : 0.25 * Math.sin(i * 0.2);
  }
  const mockAudioBuffer = {
    duration: totalSec,
    sampleRate,
    length: data.length,
    numberOfChannels: 1,
    getChannelData: () => data,
  } as unknown as AudioBuffer;

  const dialogueOnlyDoc = {
    title: 'Dialogue Turns Only Test',
    caption: '',
    narration: '',
    elevenlabs_script: '',
    visual: 'custom',
    houses: [],
    scenes: [
      {
        scene_type: 'concept',
        camera_move: 'zoom_in',
        duration_sec: 4,
        durationSec: 4,
        kicker: 'Shot 1',
        caption: '',
        narration: '',
        elevenlabs_script: '',
        houses: [],
        accent_keyword: 'gold',
        title: 'Shot 1',
        visual: 'custom',
        customAnim: {
          blueprintShot: {
            sceneType: 'custom',
            narration: '',
            dialogueTurns: [
              { speakerId: 'a', text: 'Namaste dosto, aaj hum ek bahut hi gehra aur rochak rahasya samajhne wale hain jo aapki soch badal dega.' },
              { speakerId: 'b', text: 'Bilkul sahi kaha, chaliye isko vistar se dekhte hain.' },
            ],
          },
        },
      },
      {
        scene_type: 'concept',
        camera_move: 'pan_right',
        duration_sec: 4,
        durationSec: 4,
        kicker: 'Shot 2',
        caption: '',
        narration: '',
        elevenlabs_script: '',
        houses: [],
        accent_keyword: 'gold',
        title: 'Shot 2',
        visual: 'custom',
        customAnim: {
          blueprintShot: {
            sceneType: 'custom',
            narration: '',
            dialogueTurns: [{ speakerId: 'a', text: 'Shuru karein.' }],
          },
        },
      },
    ],
  } as unknown as NormalizedStoryboardDoc;

  const snapped = detectSilenceSnappedShotDurations(mockAudioBuffer, dialogueOnlyDoc);
  assert.ok(snapped && snapped.length === 2, 'Should snap 2-shot dialogueTurns-only storyboard');
  assert.ok(
    snapped![0] > snapped![1] * 1.6,
    `Shot 1 with long dialogueTurns (${snapped![0].toFixed(2)}s) must get much larger share than Shot 2 (${snapped![1].toFixed(2)}s)`,
  );

  // 2) Mixed spoken + silent dramatic shot + spoken shot in compileTimedStoryboard with locked per-shot durations
  const mixedDoc = {
    title: 'Mixed Silent Shot Sync',
    caption: '',
    narration: 'Pehla shot. Teesra shot.',
    elevenlabs_script: 'Pehla shot. Teesra shot.',
    visual: 'custom',
    houses: [],
    scenes: [
      {
        scene_type: 'concept',
        camera_move: 'zoom_in',
        duration_sec: 3,
        durationSec: 3,
        kicker: 'S1',
        caption: 'Pehla shot bol raha hai.',
        narration: 'Pehla shot bol raha hai.',
        elevenlabs_script: 'Pehla shot bol raha hai.',
        houses: [],
        accent_keyword: 'gold',
        title: 'S1',
        visual: 'custom',
      },
      {
        scene_type: 'concept',
        camera_move: 'zoom_out',
        duration_sec: 3.5,
        durationSec: 3.5,
        kicker: 'S2',
        caption: '',
        narration: '',
        elevenlabs_script: '',
        houses: [],
        accent_keyword: 'gold',
        title: 'Silent Dramatic Beat',
        visual: 'custom',
      },
      {
        scene_type: 'concept',
        camera_move: 'pan_left',
        duration_sec: 2.8,
        durationSec: 2.8,
        kicker: 'S3',
        caption: 'Teesra shot wapas bolta hai.',
        narration: 'Teesra shot wapas bolta hai.',
        elevenlabs_script: 'Teesra shot wapas bolta hai.',
        houses: [],
        accent_keyword: 'gold',
        title: 'S3',
        visual: 'custom',
      },
    ],
  } as unknown as NormalizedStoryboardDoc;

  const compiled = compileTimedStoryboard(
    mixedDoc,
    9.6,
    undefined,
    0.25,
    0.2,
    [3.0, 3.5, 2.8],
    0.15,
  );
  assert.equal(compiled.scenes.length, 3);
  // Shot 1: [0, 3.25 + 0.15] = 3.40; Shot 2 (silent 3.5s): starts at 3.40, ends at 7.05; Shot 3: starts at 7.05
  assert.ok(
    Math.abs(compiled.scenes[1].startSec - 3.4) < 0.05,
    `Silent Shot 2 must start strictly at 3.40s (got ${compiled.scenes[1].startSec})`,
  );
  assert.ok(
    Math.abs(compiled.scenes[2].startSec - 7.05) < 0.05,
    `Shot 3 must start strictly after 3.5s silent Shot 2 + 0.15s pause = 7.05s (got ${compiled.scenes[2].startSec})`,
  );
  assert.ok(
    compiled.scenes[2].words.length > 0 &&
      compiled.scenes[2].words.every(
        (w) => w.startNorm >= 0 && w.endNorm <= 1.001 && w.endNorm >= w.startNorm,
      ),
    'Shot 3 caption word timings must stay strictly normalized inside Shot 3 boundaries with zero drift',
  );
});

test('60. Zero-preset Sample Master Blueprint, Lite JSON without _aiBuilderContract, and Legacy v4/v4.3/v4.4 presets all validate cleanly with 0 false errors', () => {
  // 1) Default Sample Master Blueprint has zero legacy preset traps
  const sample = createSampleMasterBlueprintFile();
  const sampleShots = sample.shots || [];
  const sampleJson = JSON.stringify(sample);
  assert.ok(
    sampleShots.length > 0 &&
      sampleShots.every((s) => s.sceneType === 'custom' && s.background === 'blank_canvas'),
    'Default sample shots must use sceneType:"custom" and background:"blank_canvas"',
  );
  for (const shot of sampleShots) {
    assert.ok(
      !['comparison_card', 'diagram', 'checklist'].includes(String(shot.sceneType)),
      `Sample shot must not use legacy preset sceneType (${shot.sceneType})`,
    );
    for (const ch of shot.characters || []) {
      assert.equal(ch.characterPreset, undefined, 'Sample characters must not use legacy characterPreset');
    }
  }
  const sampleParsed = parseAndValidatePresetJson(sampleJson);
  assert.equal(
    sampleParsed.ok,
    true,
    `Sample blueprint must parse cleanly (got ${sampleParsed.ok ? 'ok' : sampleParsed.error})`,
  );
  const sampleValidated = validateAndAutoFixBlueprint(sample);
  assert.equal(sampleValidated.errors.length, 0, 'Sample blueprint must validate with 0 errors');

  // 2) Lite JSON without _aiBuilderContract imports cleanly
  const liteJson = {
    presetName: 'Lite Zero-Contract Import',
    format: { aspectRatio: '9:16' },
    shots: [
      {
        sceneType: 'custom',
        background: 'blank_canvas',
        narration: 'A clean lite blueprint with no contract header.',
        durationSec: 4,
      },
    ],
  };
  const liteParsed = parseAndValidatePresetJson(JSON.stringify(liteJson));
  assert.equal(
    liteParsed.ok,
    true,
    `Lite JSON without _aiBuilderContract must import cleanly (got ${liteParsed.ok ? 'ok' : liteParsed.error})`,
  );
  const liteValidated = validateAndAutoFixBlueprint(liteJson);
  assert.equal(liteValidated.errors.length, 0, 'Lite JSON without _aiBuilderContract must produce 0 errors');

  // 3) Legacy v4 / v4.3 / v4.4 JSON with comparison_card, diagram, checklist & characterPreset remains 100% accepted
  const legacyV4 = {
    schemaVersion: 'omniflow-master-video-blueprint-v4.3',
    presetName: 'Legacy v4.3 Compatibility Test',
    format: { aspectRatio: '16:9' },
    shots: [
      {
        sceneType: 'comparison_card',
        leftLabel: 'Old',
        leftText: 'Manual steps',
        rightLabel: 'New',
        rightText: 'Automated flow',
        narration: 'Compare the old and new workflows.',
        durationSec: 4,
        characters: [{ characterId: 'g1', characterPreset: 'vedic_acharya', position: 'left' }],
      },
      {
        sceneType: 'checklist',
        items: ['Step 1', 'Step 2', 'Step 3'],
        narration: 'Follow these three steps.',
        durationSec: 4,
      },
      {
        sceneType: 'diagram',
        items: ['Input', 'Process', 'Output'],
        narration: 'Watch how data flows.',
        durationSec: 4,
      },
    ],
  };
  const legacyParsed = parseAndValidatePresetJson(JSON.stringify(legacyV4));
  assert.equal(
    legacyParsed.ok,
    true,
    `Legacy v4.3 JSON must parse cleanly (got ${legacyParsed.ok ? 'ok' : legacyParsed.error})`,
  );
  const legacyValidated = validateAndAutoFixBlueprint(legacyV4);
  assert.equal(legacyValidated.errors.length, 0, 'Legacy v4.3 JSON must produce 0 false errors');
});

test('61. clearStaticBackgroundCache releases cache cleanly without throwing in headless/Node environments', () => {
  assert.doesNotThrow(() => clearStaticBackgroundCache());
});

// ============================================================================
// 62–67. Consolidated Remix-Safe Hotfix & Production Lock Regression Suite
// ============================================================================

test('62. Auto-runs built-in Free Voice synthesis on MP4 export when no audio blob exists (dialogueTurns, voiceMode aliases, offline PCM WAV fallback, status badge, 1:1 caption sync)', async () => {
  // 1) Voice mode & profile alias normalization never returns null/empty
  assert.equal(normalizeFreeVoiceModeId('hi_dialogue_swara_madhur'), 'hi_dialogue_swara_madhur');
  assert.equal(normalizeFreeVoiceModeId('female_soft'), 'hi_swara_natural');
  assert.equal(normalizeVoiceProfileAlias('female_soft'), 'female_warm');
  assert.equal(normalizeFreeVoiceModeId(undefined, { hasDialogue: true }), 'hi_dialogue_swara_madhur');

  // 2) Blueprint with dialogueTurns[] and empty top-level narration triggers auto-synthesis cleanly
  const blueprintShots: BlueprintShotSpec[] = [
    {
      sceneType: 'cartoon_story',
      durationSec: 4,
      narration: '',
      dialogueTurns: [
        { speaker: 'female', speakerId: 'meera', voiceProfile: 'female_soft' as never, text: 'नमस्ते आचार्य जी, आज का विशेष उपाय क्या है?' },
        { speaker: 'male', speakerId: 'guru', voiceProfile: 'male_elder', text: 'धैर्य और भक्ति से हर बाधा दूर होती है।' },
      ],
    },
    {
      sceneType: 'custom',
      durationSec: 3.5,
      narration: 'अधिक जानकारी के लिए वेबसाइट देखें।',
    },
  ];
  const repaired = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Auto Free Voice Remix Test',
      format: { aspectRatio: '9:16' },
      audio: { bgmEnabled: false, voiceMode: 'hi_dialogue_swara_madhur' },
      shots: blueprintShots,
    }),
    DEFAULT_BRAND_PROFILE,
    { aspectRatio: '9:16', autoFixEnabled: true },
  );
  const storyboard: NormalizedStoryboardDoc = repaired.normalized;

  // 2a) Simulate network/cloud TTS blocked -> offline playable PCM RIFF WAV fallback + explicit status badge
  const offlineResolved = await resolveMp4ExportVoiceTrack({
    storyboard,
    audioBlob: null,
    voiceMode: 'hi_dialogue_swara_madhur',
    autoSynthesizeVoice: true,
    allowOfflineVocalFallback: true,
    voiceSynthesizer: async () => {
      throw new Error('Offline network blocked');
    },
  });
  assert.ok(offlineResolved.audioBlob && offlineResolved.audioBlob.size > 44, 'Offline fallback must produce playable WAV blob > 44 bytes');
  const wavHeaderBytes = new Uint8Array(await offlineResolved.audioBlob.slice(0, 12).arrayBuffer());
  const riffTag = String.fromCharCode(wavHeaderBytes[0], wavHeaderBytes[1], wavHeaderBytes[2], wavHeaderBytes[3]);
  const waveTag = String.fromCharCode(wavHeaderBytes[8], wavHeaderBytes[9], wavHeaderBytes[10], wavHeaderBytes[11]);
  assert.equal(riffTag, 'RIFF', 'Offline fallback blob must be a valid RIFF WAV container');
  assert.equal(waveTag, 'WAVE', 'Offline fallback blob must carry WAVE header');
  assert.equal(offlineResolved.voiceAutoSynthesized, true);
  assert.equal(offlineResolved.voiceStatusState, 'fallback');
  assert.ok(offlineResolved.voiceStatusBadge.includes('Free Voice Track Ready'));
  assert.ok(offlineResolved.shotAudioDurationsSec && offlineResolved.shotAudioDurationsSec.length === 2);

  // 2b) When offline fallback is disabled and cloud TTS fails -> explicit failure status badge (never silent drop)
  const failedResolved = await resolveMp4ExportVoiceTrack({
    storyboard,
    audioBlob: null,
    voiceMode: 'hi_dialogue_swara_madhur',
    autoSynthesizeVoice: true,
    allowOfflineVocalFallback: false,
    voiceSynthesizer: async () => {
      throw new Error('TTS gateway timeout');
    },
  });
  assert.equal(failedResolved.audioBlob, null);
  assert.equal(failedResolved.voiceStatusState, 'failed');
  assert.ok(failedResolved.voiceStatusBadge.startsWith('Voice Synthesis Failed:'));
  assert.ok(failedResolved.voiceFailureReason?.includes('TTS gateway timeout'));

  // 2c) When Free TTS succeeds -> status badge is "Free Voice Track Ready" and compiles 1:1 with compileTimedStoryboard
  const fakeWav = synthesizeOfflineCadenceVocalWavBlob({
    shots: [
      { text: 'नमस्ते आचार्य जी', durationSec: 3.2, speaker: 'female' },
      { text: 'अधिक जानकारी देखें', durationSec: 2.8, speaker: 'male' },
    ],
  });
  let receivedVoiceId = '';
  const liveResolved = await autoSynthesizeBlueprintFreeVoice({
    shots: blueprintShots,
    voiceMode: 'hi_dialogue_swara_madhur',
    customSynthesizer: async (synthParams) => {
      receivedVoiceId = synthParams.voiceId || '';
      return {
        blob: fakeWav.blob,
        mimeType: 'audio/wav',
        extension: 'wav',
        tierUsed: 'gemini_tts',
        fromCache: false,
        durationSec: fakeWav.durationSec,
        shotAudioDurationsSec: fakeWav.shotAudioDurationsSec,
        shotTurnTimingsSec: fakeWav.shotTurnTimingsSec,
        providerLabel: 'Edge Neural Free TTS',
        voiceLabel: 'Swara + Madhur',
      };
    },
  });
  assert.equal(receivedVoiceId, 'hi_dialogue_swara_madhur');
  assert.equal(liveResolved.statusState, 'ready');
  assert.equal(liveResolved.statusBadge, 'Free Voice Track Ready');
  assert.ok(liveResolved.audioBlob && liveResolved.audioBlob.size > 44);

  const compiled = compileTimedStoryboard(
    storyboard,
    liveResolved.durationSec,
    undefined,
    0,
    0,
    liveResolved.shotAudioDurationsSec,
    0,
    null,
    liveResolved.shotTurnTimingsSec,
  );
  assert.equal(compiled.scenes.length, 2);
  assert.ok(
    Math.abs(compiled.scenes[0].durationSec - liveResolved.shotAudioDurationsSec[0]) < 0.08,
    `Shot 1 duration (${compiled.scenes[0].durationSec}) must lock 1:1 to synthesized voice (${liveResolved.shotAudioDurationsSec[0]})`,
  );
  assert.ok(
    Math.abs(compiled.scenes[1].durationSec - liveResolved.shotAudioDurationsSec[1]) < 0.08,
    `Shot 2 duration (${compiled.scenes[1].durationSec}) must lock 1:1 to synthesized voice (${liveResolved.shotAudioDurationsSec[1]})`,
  );
  const alignedWords = alignCaptionWordTimingsToSpeech({
    captionText: 'अधिक जानकारी के लिए वेबसाइट देखें।',
    narrationText: 'अधिक जानकारी के लिए वेबसाइट देखें।',
    leadNorm: 0.04,
    voicedEndNorm: 0.96,
  });
  assert.equal(alignedWords.length, 6);
  assert.ok(alignedWords[alignedWords.length - 1].endNorm <= 1.0);
});

test('63. views.back / turnYaw 180° (and 90° < |yaw| < 270°) preserves torso, neck, limbs, and renders heldProp visibly across front, side, and back views', () => {
  const baseBodyShapes: BlueprintCustomShape[] = [
    { kind: 'rect', partRole: 'torso', x: 0, y: 0, w: 36, h: 48, fill: '#991B1B' },
    { kind: 'rect', partRole: 'neck', x: 0, y: -28, w: 12, h: 12, fill: '#E5B48B' },
    { kind: 'circle', partRole: 'head', x: 0, y: -46, r: 16, fill: '#E5B48B' },
    { kind: 'circle', partRole: 'eyes', x: 0, y: -46, r: 3, fill: '#111827' },
    { kind: 'rect', partRole: 'left_arm', x: -22, y: -6, w: 10, h: 36, fill: '#E5B48B' },
    { kind: 'rect', partRole: 'right_arm', x: 22, y: -6, w: 10, h: 36, fill: '#E5B48B' },
    { kind: 'rect', partRole: 'left_leg', x: -10, y: 46, w: 12, h: 44, fill: '#374151' },
    { kind: 'rect', partRole: 'right_leg', x: 10, y: 46, w: 12, h: 44, fill: '#374151' },
  ];
  const backOnlyHeadShapes: BlueprintCustomShape[] = [
    { kind: 'circle', partRole: 'head', x: 0, y: -46, r: 16, fill: '#1F2937' },
    { kind: 'ellipse', partRole: 'hair', x: 0, y: -44, rx: 18, ry: 20, fill: '#111827' },
  ];

  // Direct merge helper preserves torso, neck, arms, legs while replacing front head/eyes with back head/hair
  const merged = resolveBackViewMergedShapes(baseBodyShapes, backOnlyHeadShapes);
  const mergedRoles = new Set(merged.map((s) => s.partRole));
  assert.ok(mergedRoles.has('torso'), 'views.back merge must preserve torso');
  assert.ok(mergedRoles.has('neck'), 'views.back merge must preserve neck');
  assert.ok(mergedRoles.has('left_arm') && mergedRoles.has('right_arm'), 'views.back merge must preserve arms');
  assert.ok(mergedRoles.has('left_leg') && mergedRoles.has('right_leg'), 'views.back merge must preserve legs');
  assert.ok(mergedRoles.has('head') && mergedRoles.has('hair'), 'views.back merge must apply back head/hair');
  assert.equal(mergedRoles.has('eyes'), false, 'views.back merge must hide frontal eyes');
  assert.equal(merged.find((s) => s.partRole === 'head')?.fill, '#1F2937', 'views.back merge must swap head to back view');

  // resolveEntityMultiViewShapes at turnYaw 180 and 115 (inside 90° < |yaw| < 270°) triggers back merge cleanly
  for (const yaw of [180, 115, 250]) {
    const resolved = resolveEntityMultiViewShapes({
      customShapes: baseBodyShapes,
      views: { front: baseBodyShapes, back: backOnlyHeadShapes },
      turnYaw: yaw,
    });
    assert.equal(resolved.activeViewKey, 'back', `turnYaw=${yaw} must resolve to back view`);
    const roles = new Set((resolved.shapes || []).map((s) => s.partRole));
    assert.ok(roles.has('torso') && roles.has('neck'), `turnYaw=${yaw} must keep torso & neck intact`);
    assert.ok(roles.has('hair'), `turnYaw=${yaw} must include views.back hair`);
  }

  // Render full custom character with heldProp="trishul" across front (0°), side (90°), and back (180°) views
  for (const yaw of [0, 90, 180]) {
    let saveDepth = 0;
    let drawCalls = 0;
    const mockGrad = { addColorStop: () => {} };
    const ctx = {
      fillStyle: '#000',
      strokeStyle: '#000',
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
      save: () => { saveDepth++; },
      restore: () => { saveDepth--; },
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      transform: () => {},
      setTransform: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      arc: () => {},
      arcTo: () => {},
      ellipse: () => {},
      rect: () => {},
      roundRect: () => {},
      clip: () => {},
      fill: () => { drawCalls++; },
      stroke: () => { drawCalls++; },
      fillRect: () => { drawCalls++; },
      strokeRect: () => { drawCalls++; },
      clearRect: () => {},
      fillText: () => { drawCalls++; },
      strokeText: () => { drawCalls++; },
      measureText: (t: string) => ({ width: t.length * 9 }),
      setLineDash: () => {},
      drawImage: () => {},
      createLinearGradient: () => mockGrad,
      createRadialGradient: () => mockGrad,
    } as unknown as CanvasRenderingContext2D;

    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        background: 'blank_canvas',
        narration: 'Warrior with trishul.',
        durationSec: 4,
        characters: [
          {
            id: 'warrior_custom',
            name: 'Veer',
            x: 50,
            y: 74,
            turnYaw: yaw,
            heldProp: 'trishul',
            customShapes: baseBodyShapes,
            views: { front: baseBodyShapes, back: backOnlyHeadShapes },
          },
        ],
      },
      driverState: {
        mouthOpenness: 0.2,
        viseme: 'aa',
        blinkAmount: 0,
        headTiltRad: 0,
        energyPulse: 0.3,
        gestureBoost: 0.2,
        impactBoost: 0,
        customOverlayDraws: [],
      },
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.25,
      primaryBg: '#0B1026',
      secondaryBg: '#1E1B4B',
      accentColor: '#F59E0B',
      metallicAccent: '#FDE68A',
      shotSpeaker: 'male',
    });

    assert.equal(saveDepth, 0, `Canvas save/restore depth must remain balanced at turnYaw=${yaw}`);
    assert.ok(drawCalls > 15, `Custom character + heldProp trishul must render visibly at turnYaw=${yaw} (got ${drawCalls} draw calls)`);
  }
});

test('64. Biped walk legs swing cleanly along the walk plane without crossing inward over x = 0 into an X-shape', () => {
  const hipHalfSpacing = 12;
  const legLength = 58;
  for (let step = 0; step < 36; step++) {
    const phase = (step / 36) * Math.PI * 2;
    const stride = computeLocomotionStrideAngles({
      stridePhaseRad: phase,
      isWalking: true,
      isRunning: false,
    });
    const leftSwing = computeNonCrossingBipedLegSwing({
      role: 'left_leg',
      legRotRad: stride.leftLegHipRad,
      hipPivotX: -hipHalfSpacing,
      legLength,
      isSideProfile: false,
      isLocomoting: true,
    });
    const rightSwing = computeNonCrossingBipedLegSwing({
      role: 'right_leg',
      legRotRad: stride.rightLegHipRad,
      hipPivotX: hipHalfSpacing,
      legLength,
      isSideProfile: false,
      isLocomoting: true,
    });
    assert.ok(
      leftSwing.projectedTipX <= -1.5,
      `Phase ${phase.toFixed(2)}: left leg foot X (${leftSwing.projectedTipX.toFixed(2)}) must stay strictly on left side (<= -1.5)`,
    );
    assert.ok(
      rightSwing.projectedTipX >= 1.5,
      `Phase ${phase.toFixed(2)}: right leg foot X (${rightSwing.projectedTipX.toFixed(2)}) must stay strictly on right side (>= 1.5)`,
    );
    assert.ok(
      leftSwing.projectedTipX < rightSwing.projectedTipX,
      `Phase ${phase.toFixed(2)}: left & right legs must never cross into an X-shape`,
    );
  }
});

test('65. Seated chariot/vehicle rider aligns pelvis on seatTopY with chassis leg tuck, and name pill anchors >= 12px above turban/crown headTopY', () => {
  // 1) Seated chariot rider alignment & chassis clipping
  const vehiclePy = 1420;
  const vehiclePropSize = 260;
  const vehicleScale = 1.1;
  const riderFootY = computeSeatedRiderVehicleSeatY({
    riderStartY: 1620,
    riderHasExplicitY: false,
    vehiclePy,
    vehiclePropSize,
    vehicleScale,
    vehicleIsLargeGround: true,
    vehicleKind: 'chariot',
    charScale: 1.0,
    footY: 1620,
    safeStageTopY: 160,
    safeStageBottomY: 1580,
  });
  const chassisClip = computeSeatedVehicleChassisClipY({
    vehiclePy,
    vehiclePropSize,
    vehicleScale,
    vehicleIsLargeGround: true,
    vehicleKind: 'chariot',
    riderFootY,
    charScale: 1.0,
  });
  assert.equal(chassisClip.suppressChair, true, 'Seated chariot rider must suppress standalone wooden chair/stool');
  assert.equal(chassisClip.tuckLegsInChassis, true, 'Seated chariot rider must tuck lower legs inside chassis');
  assert.ok(
    chassisClip.chassisClipBottomY < vehiclePy,
    `Chariot chassis clip bottom (${chassisClip.chassisClipBottomY}) must stay strictly above wheel/ground base (${vehiclePy})`,
  );
  assert.ok(
    Math.abs(riderFootY - (chassisClip.seatTopY + 62)) <= 30,
    `Seated rider pelvis must anchor cleanly on chariot seatTopY (${chassisClip.seatTopY}), got footY=${riderFootY}`,
  );

  // 2) Name pill anchors strictly >= 12px above turban/crown visual head top
  const turbanHeadMetrics = measureCharacterHeadTopOffsetUnits({
    id: 'raja_turban',
    name: 'Maharaja',
    characterPreset: 'vedic_acharya',
    appearance: { hairStyle: 'turban', headgear: 'turban' },
  });
  const plainHeadMetrics = measureCharacterHeadTopOffsetUnits({
    id: 'plain_char',
    name: 'Seeker',
    characterPreset: 'modern_jyotish',
    appearance: { hairStyle: 'short' },
  });
  assert.ok(
    turbanHeadMetrics.headTopUnitsFromFoot >= plainHeadMetrics.headTopUnitsFromFoot + 18,
    `Turban headTopUnitsFromFoot (${turbanHeadMetrics.headTopUnitsFromFoot}) must extend further upward than short hair (${plainHeadMetrics.headTopUnitsFromFoot})`,
  );

  const charScale = 1.0;
  const footY = 1280;
  const visualHeadTopStageY = footY - turbanHeadMetrics.headTopUnitsFromFoot * charScale;
  const camFrame = computeCinematicCameraFrame({
    shot: { sceneType: 'cartoon_story', narration: 'Chariot scene', durationSec: 4 },
    sceneProgress: 0.5,
    width: 1080,
    height: 1920,
    globalSec: 1.0,
    pulse: 0,
  });
  const anchor = projectCharacterNamePillScreenAnchor({
    stageHeadCenterX: 540,
    stageHeadTopY: visualHeadTopStageY,
    camFrame,
    width: 1080,
    height: 1920,
    pillW: 160,
    pillH: 34,
    screenMinX: 60,
    screenMaxX: 1020,
    screenMinY: 120,
    screenMaxY: 1750,
    headClearancePx: 12,
  });
  assert.ok(
    anchor.screenHeadTopY - anchor.pillBottomY >= 11.5,
    `Name pill bottom (${anchor.pillBottomY}) must stay >= 12px above visual turban top (${anchor.screenHeadTopY})`,
  );
});

test('66. Strips stray × / cross-hair markers beside characters while preserving anatomy and renders cosmic background without 6px crosshair line-pairs', () => {
  // 1) Stray × text and flanking X-path markers are detected and stripped
  assert.equal(isStrayCharacterCrossMarkerShape({ kind: 'text', text: '×', x: -42, y: -10 }), true);
  assert.equal(isStrayCharacterCrossMarkerShape({ kind: 'text', text: '✕', x: 42, y: -10, partRole: 'decor' }), true);
  assert.equal(
    isStrayCharacterCrossMarkerShape({
      kind: 'path',
      d: 'M 38 -6 L 46 2 M 46 -6 L 38 2',
      partRole: 'decor',
    }),
    true,
  );
  // Real body parts / props are NEVER stripped
  assert.equal(
    isStrayCharacterCrossMarkerShape({
      kind: 'rect',
      partRole: 'torso',
      x: 0,
      y: 0,
      w: 36,
      h: 48,
      fill: '#D97706',
    }),
    false,
  );
  assert.equal(
    isStrayCharacterCrossMarkerShape({
      kind: 'text',
      partRole: 'decor',
      text: 'www.panditjionline.online',
      x: 0,
      y: 0,
    }),
    false,
  );

  // 2) Cosmic background + pointing character draws ZERO 6px crosshair line-pairs
  let shortCrosshairSegments = 0;
  let lastMove: { x: number; y: number } | null = null;
  const mockGrad = { addColorStop: () => {} };
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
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
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    transform: () => {},
    setTransform: () => {},
    beginPath: () => { lastMove = null; },
    closePath: () => {},
    moveTo: (x: number, y: number) => { lastMove = { x, y }; },
    lineTo: (x: number, y: number) => {
      if (lastMove) {
        const dx = Math.abs(x - lastMove.x);
        const dy = Math.abs(y - lastMove.y);
        if ((Math.abs(dx - 12) < 0.01 && dy < 0.01) || (Math.abs(dy - 12) < 0.01 && dx < 0.01)) {
          shortCrosshairSegments++;
        }
      }
    },
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    arc: () => {},
    arcTo: () => {},
    ellipse: () => {},
    rect: () => {},
    roundRect: () => {},
    clip: () => {},
    fill: () => {},
    stroke: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    fillText: () => {},
    strokeText: () => {},
    measureText: (t: string) => ({ width: t.length * 9 }),
    setLineDash: () => {},
    drawImage: () => {},
    createLinearGradient: () => mockGrad,
    createRadialGradient: () => mockGrad,
  } as unknown as CanvasRenderingContext2D;

  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      sceneType: 'cartoon_story',
      background: 'cosmos',
      narration: 'Standing speaker in cosmic sky.',
      durationSec: 4,
      characters: [
        { id: 'stand1', name: 'Acharya', characterPreset: 'vedic_acharya', x: 50, y: 74, action: 'pointing' },
      ],
    },
    driverState: {
      mouthOpenness: 0.3,
      viseme: 'aa',
      blinkAmount: 0,
      headTiltRad: 0,
      energyPulse: 0.4,
      gestureBoost: 0.3,
      impactBoost: 0,
      customOverlayDraws: [],
    },
    globalSec: 1.2,
    localSec: 1.2,
    sceneProgress: 0.3,
    primaryBg: '#0B1026',
    secondaryBg: '#1E1B4B',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
    shotSpeaker: 'male',
  });
  assert.equal(shortCrosshairSegments, 0, 'Cosmic background must NOT draw 6px crosshair line-pairs');
});

test('67. Compact kind="badge" pill height uses fontSize * 1.9 & horizontal padding fontSize * 1.1, and cross-account remix defaults & storage migration stay locked in source', () => {
  // 1) Compact badge pill dimensions for URL badge (e.g. www.panditjionline.online, fontSize 17, omitted w/h)
  const urlBadge = computeCompactBadgeDimensions({
    textWidth: 215,
    fontPx: 17,
    isIndic: false,
    maxBadgeW: 960,
  });
  assert.equal(urlBadge.bh, Math.round(17 * 1.9), 'Badge height must equal Math.round(fontSize * 1.9) = 32');
  assert.ok(Math.abs(urlBadge.padX - 17 * 1.1) < 0.01, 'Horizontal padding must equal fontSize * 1.1');
  assert.equal(urlBadge.bw, Math.round(215 + 17 * 1.1 * 2), 'Badge width must wrap text + horizontal padding tightly');
  assert.ok(urlBadge.bh <= 36, 'Badge height must NEVER inflate vertically into a tall box');

  // 2) Cross-account AI Studio remix-safe defaults encoded directly in source code
  assert.equal(STUDIO_REMIX_SAFE_DEFAULTS.brandPlacementMode, 'always_on');
  assert.equal(DEFAULT_BRAND_PROFILE.placementMode, 'always_on');
  assert.equal(STUDIO_REMIX_SAFE_DEFAULTS.rich2dSceneEngineEnabled, true);
  assert.equal(STUDIO_REMIX_SAFE_DEFAULTS.autoFixGuardrailJson, true);
  assert.equal(STUDIO_REMIX_SAFE_DEFAULTS.zeroPresetCustomFirst, true);
  assert.equal(BLUEPRINT_CONTRACT_BOUNDS.zeroPresetCustomFirst, true);

  // 3) Safe localStorage migration recovers cleanly from empty or corrupted storage on fresh remix accounts
  const backing = new Map<string, string>([
    ['omniflow_mp4_audio_prefs_v1', '{CORRUPT_JSON'],
  ]);
  const mockStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
    getItem: (k) => (backing.has(k) ? backing.get(k)! : null),
    setItem: (k, v) => { backing.set(k, v); },
    removeItem: (k) => { backing.delete(k); },
  };
  const migrated = ensureRemixSafeLocalStorageMigration(mockStorage);
  assert.equal(migrated.migrated, true);
  assert.equal(backing.has('omniflow_mp4_audio_prefs_v1'), false, 'Corrupt audio prefs JSON must be purged safely');
  assert.equal(backing.get('omniflow_rich_2d_scene_engine_v1'), 'true');
  assert.equal(backing.get('omniflow_auto_fix_sanitize_json_v1'), 'true');

  // 4) Loaders return remix-safe production defaults cleanly in headless/Node environments (no window.localStorage)
  assert.equal(loadRich2dSceneEngineEnabled(), true);
  assert.equal(loadAutoFixSanitizeJsonMode(), true);
  const defaultAudio = loadSavedAudioPrefs();
  assert.equal(defaultAudio.mode, 'free_hindi_voice');
  assert.equal(defaultAudio.elevenLabsApiKey, '');
});

test('68. Custom kind="path" + fillGradient parses relative Bezier bounds accurately, falls back cleanly on zero/NaN gradient bounds, and preserves granular limb roles & torso->neck->head->hair Z-order', () => {
  // 1) Relative cubic Bezier (c) path must NOT drift curX/curY on intermediate control points
  const headPathD = 'M -14 -56 c 0 -16 28 -16 28 0 c 0 18 -28 18 -28 0 Z';
  const bounds = parseSvgPathLocalBounds(headPathD);
  assert.ok(bounds, 'SVG head path must parse valid bounds');
  assert.ok(bounds!.minX >= -15 && bounds!.maxX <= 15, `Relative cubic Bezier X bounds [${bounds!.minX}, ${bounds!.maxX}] must stay tightly around [-14, 14]`);
  assert.ok(bounds!.minY >= -74 && bounds!.maxY <= -38, `Relative cubic Bezier Y bounds [${bounds!.minY}, ${bounds!.maxY}] must stay tightly around head coordinates`);

  // 2) buildCustomShapeFillStyle gracefully falls back to solid color when bounds are zero or NaN
  const mockCtx = {
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => {
      if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) {
        throw new Error('Non-finite gradient coords');
      }
      return { addColorStop: () => {} };
    },
    createRadialGradient: () => ({ addColorStop: () => {} }),
  } as unknown as CanvasRenderingContext2D;

  const fallbackZero = buildCustomShapeFillStyle(
    mockCtx,
    {
      kind: 'path',
      d: headPathD,
      fill: '#D97706',
      fillGradient: { type: 'linear', angleDeg: 90, stops: [{ offset: 0, color: '#FDE68A' }, { offset: 1, color: '#B45309' }] },
    },
    0,
    0,
    0,
  );
  assert.equal(fallbackZero, '#D97706', 'Zero-span fillGradient must fall back to solid fill instead of transparent');

  const fallbackNaN = buildCustomShapeFillStyle(
    mockCtx,
    {
      kind: 'path',
      d: headPathD,
      fillGradient: { type: 'linear', angleDeg: 90, stops: [{ offset: 0, color: '#F59E0B' }, { offset: 1, color: '#92400E' }] },
    },
    Number.NaN,
    10,
    0,
  );
  assert.equal(fallbackNaN, '#F59E0B', 'NaN-bound fillGradient without fill must fall back to first gradient stop color');

  // 3) Sanitizer preserves granular 16-joint part roles and orders torso -> neck -> head -> hair -> eyes/mouth
  const repairedHero = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Sculpted Custom Vector Path Hero',
      format: { aspectRatio: '9:16' },
      shots: [
        {
          sceneType: 'cartoon_story',
          durationSec: 4,
          narration: 'Sculpted vector warrior.',
          characters: [
            {
              id: 'sculpted_hero',
              name: 'Arjun',
              x: 50,
              y: 72,
              customShapes: [
                { kind: 'circle', partRole: 'eyes', x: 0, y: -58, r: 2.5, fill: '#111827' },
                { kind: 'path', partRole: 'hair', d: 'M -16 -64 Q 0 -82 16 -64 Z', fill: '#1F2937' },
                { kind: 'path', partRole: 'head', d: headPathD, fillGradient: { type: 'radial', stops: [{ offset: 0, color: '#F5CBA7' }, { offset: 1, color: '#C68642' }] } },
                { kind: 'rounded_rect', partRole: 'neck', x: 0, y: -42, w: 10, h: 10, fill: '#E5B48B' },
                { kind: 'path', partRole: 'torso', d: 'M -18 -36 L 18 -36 L 14 14 L -14 14 Z', fillGradient: { type: 'linear', angleDeg: 90, stops: [{ offset: 0, color: '#B91C1C' }, { offset: 1, color: '#7F1D1D' }] } },
                { kind: 'path', partRole: 'left_thigh', d: 'M -12 14 L -2 14 L -4 44 L -12 44 Z', fill: '#374151' },
                { kind: 'path', partRole: 'left_shin', d: 'M -11 44 L -4 44 L -5 70 L -11 70 Z', fill: '#1F2937' },
              ],
            },
          ],
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
    { aspectRatio: '9:16', autoFixEnabled: true },
  );
  const sanitized = sanitizeAndNormalizeBlueprint(repairedHero.normalized);
  const charShapes = sanitized.normalized.scenes[0]?.customAnim?.blueprintShot?.characters?.[0]?.customShapes || [];
  const roles = charShapes.map((s) => s.partRole);
  assert.ok(roles.includes('left_thigh') && roles.includes('left_shin'), 'Sanitizer must preserve granular left_thigh and left_shin partRoles');
  assert.ok(
    roles.indexOf('torso') < roles.indexOf('neck') &&
      roles.indexOf('neck') < roles.indexOf('head') &&
      roles.indexOf('head') < roles.indexOf('hair') &&
      roles.indexOf('hair') < roles.indexOf('eyes'),
    `Sanitizer must order torso -> neck -> head -> hair -> eyes (got ${roles.join(' -> ')})`,
  );
});

test('69. Hero horizontal travel (fromX -> toX) moves smoothly across a 12-character crowd without pinning, never draws blank pills, and hides background crowd pills', () => {
  const crowdChars = Array.from({ length: 11 }, (_, idx) => ({
    id: `crowd_${idx}`,
    name: idx === 0 ? '   ' : `साधक ${idx}`,
    characterPreset: 'modern_jyotish' as const,
    x: 15 + idx * 7,
    y: 74,
    action: 'idle' as const,
  }));
  const heroChar = {
    id: 'hero_walker',
    name: 'आचार्य जी',
    characterPreset: 'vedic_acharya' as const,
    fromX: 0.25,
    toX: 0.72,
    y: 74,
    action: 'walking' as const,
    isSpeaking: true,
  };

  const captureHeroPillX = (progress: number): { heroX: number; drawnLabels: string[] } => {
    const drawnLabels: string[] = [];
    let heroX = -1;
    const mockGrad = { addColorStop: () => {} };
    const ctx = {
      fillStyle: '#000',
      strokeStyle: '#000',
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
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      transform: () => {},
      setTransform: () => {},
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      arc: () => {},
      arcTo: () => {},
      ellipse: () => {},
      rect: () => {},
      roundRect: () => {},
      clip: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      clearRect: () => {},
      fillText: (text: string, x: number) => {
        const clean = String(text);
        drawnLabels.push(clean);
        if (clean.includes('आचार्य')) heroX = x;
      },
      strokeText: () => {},
      measureText: (t: string) => ({ width: t.length * 9 }),
      setLineDash: () => {},
      drawImage: () => {},
      createLinearGradient: () => mockGrad,
      createRadialGradient: () => mockGrad,
    } as unknown as CanvasRenderingContext2D;

    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        background: 'temple',
        narration: 'आचार्य जी भक्तों के बीच चलते हैं।',
        durationSec: 5,
        speakerCharacterId: 'hero_walker',
        characters: [heroChar, ...crowdChars],
      },
      driverState: {
        mouthOpenness: 0.35,
        viseme: 'aa',
        blinkAmount: 0,
        headTiltRad: 0,
        energyPulse: 0.4,
        gestureBoost: 0.25,
        impactBoost: 0,
        customOverlayDraws: [],
      },
      globalSec: progress * 5,
      localSec: progress * 5,
      sceneProgress: progress,
      primaryBg: '#0B1026',
      secondaryBg: '#1E1B4B',
      accentColor: '#F59E0B',
      metallicAccent: '#FDE68A',
      shotSpeaker: 'male',
    });
    return { heroX, drawnLabels };
  };

  const early = captureHeroPillX(0.05);
  const late = captureHeroPillX(0.95);
  assert.ok(early.heroX > 0 && late.heroX > 0, 'Speaking hero name pill must render at both start and end of travel');
  assert.ok(
    late.heroX - early.heroX >= 320,
    `Hero traveling fromX=0.25 to toX=0.72 must advance cleanly across 1080px stage even in a 12-person crowd (early=${early.heroX.toFixed(1)}, late=${late.heroX.toFixed(1)})`,
  );
  assert.equal(
    late.drawnLabels.some((lbl) => lbl.trim() === ''),
    false,
    'Blank/whitespace name pills must never be drawn',
  );
  assert.equal(
    late.drawnLabels.some((lbl) => lbl.includes('साधक')),
    false,
    'Non-speaking background crowd pills must be hidden in 10–24 character crowds so they never overlap hero torso',
  );
});

test('70. 360° spin (action="spinning" and turnYaw=360) traverses 0°->90°->180°->270°->360° with visible foreshortening, jump name pill tracks raised head, and walk/run legs stay non-crossing', () => {
  // 1) action: "spinning" completes full 360° turn across sceneProgress [0..1]
  const spin0 = computeCharacterTurnTransform({ action: 'spinning', sceneProgress: 0.0, globalSec: 0 });
  const spin25 = computeCharacterTurnTransform({ action: 'spinning', sceneProgress: 0.25, globalSec: 1 });
  const spin50 = computeCharacterTurnTransform({ action: 'spinning', sceneProgress: 0.5, globalSec: 2 });
  const spin75 = computeCharacterTurnTransform({ action: 'spinning', sceneProgress: 0.75, globalSec: 3 });
  const spin100 = computeCharacterTurnTransform({ action: 'spinning', sceneProgress: 1.0, globalSec: 4 });
  assert.ok(Math.abs(spin0.signedBodyYawDeg) < 5 && !spin0.isBackView, 'Spin at t=0 starts front-facing');
  assert.ok(spin25.isSideProfile && spin25.foreshortenX <= 0.55, `Spin at t=0.25 must show side profile & foreshortening (yaw=${spin25.signedBodyYawDeg}, fx=${spin25.foreshortenX})`);
  assert.ok(spin50.isBackView && Math.abs(Math.abs(spin50.signedBodyYawDeg) - 180) < 10, `Spin at t=0.50 must show full back view (yaw=${spin50.signedBodyYawDeg})`);
  assert.ok(spin75.isSideProfile && Math.abs(spin75.signedBodyYawDeg + 90) < 15 && spin75.flipX === -1, `Spin at t=0.75 must show opposite side profile (yaw=${spin75.signedBodyYawDeg}, flipX=${spin75.flipX})`);
  assert.ok(!spin100.isBackView && Math.abs(spin100.signedBodyYawDeg) < 5, `Spin at t=1.0 must complete 360° return to front (yaw=${spin100.signedBodyYawDeg})`);

  // 2) turnYaw: 360 traverses all four quadrants visibly
  const yaw25 = computeCharacterTurnTransform({ turnYaw: 360, sceneProgress: 0.25, globalSec: 1 });
  const yaw50 = computeCharacterTurnTransform({ turnYaw: 360, sceneProgress: 0.5, globalSec: 2 });
  const yaw75 = computeCharacterTurnTransform({ turnYaw: 360, sceneProgress: 0.75, globalSec: 3 });
  assert.ok(yaw25.isSideProfile && yaw25.foreshortenX <= 0.72, `turnYaw=360 at 0.25 must enter side profile with foreshortening (yaw=${yaw25.signedBodyYawDeg}, fx=${yaw25.foreshortenX})`);
  assert.ok(yaw50.isBackView, `turnYaw=360 at 0.50 must show back view (yaw=${yaw50.signedBodyYawDeg})`);
  assert.ok(yaw75.isSideProfile, `turnYaw=360 at 0.75 must show opposite side profile (yaw=${yaw75.signedBodyYawDeg})`);

  // 3) Jumping character's name pill rises cleanly with raised head (never drops onto chest)
  const measurePillY = (action: 'idle' | 'jumping', globalSec: number): number => {
    let pillY = -1;
    const mockGrad = { addColorStop: () => {} };
    const ctx = {
      fillStyle: '#000',
      strokeStyle: '#000',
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
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      transform: () => {},
      setTransform: () => {},
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      arc: () => {},
      arcTo: () => {},
      ellipse: () => {},
      rect: () => {},
      roundRect: () => {},
      clip: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      clearRect: () => {},
      fillText: (text: string, _x: number, y: number) => {
        if (String(text).includes('Hanuman')) pillY = y;
      },
      strokeText: () => {},
      measureText: (t: string) => ({ width: t.length * 9 }),
      setLineDash: () => {},
      drawImage: () => {},
      createLinearGradient: () => mockGrad,
      createRadialGradient: () => mockGrad,
    } as unknown as CanvasRenderingContext2D;

    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      shot: {
        sceneType: 'cartoon_story',
        background: 'blank_canvas',
        narration: 'Jump test.',
        durationSec: 4,
        characters: [{ id: 'j1', name: 'Hanuman', characterPreset: 'vedic_acharya', x: 50, y: 74, action }],
      },
      driverState: {
        mouthOpenness: 0.1,
        viseme: 'rest',
        blinkAmount: 0,
        headTiltRad: 0,
        energyPulse: 0.2,
        gestureBoost: 0.1,
        impactBoost: 0,
        customOverlayDraws: [],
      },
      globalSec,
      localSec: globalSec,
      sceneProgress: 0.4,
      primaryBg: '#0B1026',
      secondaryBg: '#1E1B4B',
      accentColor: '#F59E0B',
      metallicAccent: '#FDE68A',
      shotSpeaker: 'male',
    });
    return pillY;
  };

  const idlePillY = measurePillY('idle', 0.35);
  const apexJumpPillY = measurePillY('jumping', 0.45);
  assert.ok(idlePillY > 0 && apexJumpPillY > 0, 'Both idle and jumping pills must render');
  assert.ok(
    apexJumpPillY < idlePillY - 12,
    `Jumping character name pill Y (${apexJumpPillY.toFixed(1)}) must rise significantly above idle pill Y (${idlePillY.toFixed(1)})`,
  );

  // 4) Running legs never cross inward into an X-shape on front/3-4 views
  for (let i = 0; i < 24; i++) {
    const phase = (i / 24) * Math.PI * 2;
    const stride = computeLocomotionStrideAngles({ stridePhaseRad: phase, isWalking: false, isRunning: true });
    const leftSwing = computeNonCrossingBipedLegSwing({
      role: 'left_leg',
      legRotRad: stride.leftLegHipRad,
      hipPivotX: -12,
      legLength: 56,
      isSideProfile: false,
      isLocomoting: true,
    });
    const rightSwing = computeNonCrossingBipedLegSwing({
      role: 'right_leg',
      legRotRad: stride.rightLegHipRad,
      hipPivotX: 12,
      legLength: 56,
      isSideProfile: false,
      isLocomoting: true,
    });
    assert.ok(leftSwing.safeLegRotRad >= 0, 'Front/3-4 left leg rotation must never swing inward across center');
    assert.ok(rightSwing.safeLegRotRad <= 0, 'Front/3-4 right leg rotation must never swing inward across center');
    assert.ok(leftSwing.projectedTipX < -2 && rightSwing.projectedTipX > 2, 'Running feet must maintain strict left/right separation');
  }
});

test('71. Chariot rider Z-order places backrest behind rider, torso/head in front of backrest, and foreground side-panel clipping lower legs cleanly', () => {
  const layerPlan = computeChariotRiderLayerPlan({
    riderZ: 1345,
    seatTopY: 1280,
    vehiclePy: 1420,
    chassisClipBottomY: 1310,
  });
  assert.ok(
    layerPlan.backrestBehindZ < layerPlan.riderZ && layerPlan.riderZ < layerPlan.sidePanelFrontZ,
    `Chariot layering must satisfy backrestBehindZ (${layerPlan.backrestBehindZ}) < riderZ (${layerPlan.riderZ}) < sidePanelFrontZ (${layerPlan.sidePanelFrontZ})`,
  );
  assert.ok(
    layerPlan.sidePanelTopY >= 1265 && layerPlan.sidePanelTopY < 1420,
    `Foreground chariot side-panel top (${layerPlan.sidePanelTopY}) must sit at seat rim below torso/head and above wheel base`,
  );
  assert.ok(
    layerPlan.sidePanelBottomY >= layerPlan.sidePanelTopY && layerPlan.sidePanelBottomY <= 1430,
    `Foreground side-panel bottom (${layerPlan.sidePanelBottomY}) must cover lower legs cleanly inside chariot body`,
  );
});

test('72. Foot/shoe safe-zone stays strictly <= 76% (captionTopY - 10px), and stray 4-point sparkles/stars are stripped unless ambientEffect="divine_aura"', () => {
  const height = 1920;
  const maxSafeSoleY = Math.min(height * 0.76, height * 0.78 - 10);
  const clampedFootY = clampCharacterBottomSafeFootY({
    rawFootY: height * 0.92,
    height,
    safeStageTopY: height * 0.14,
    safeStageBottomY: height * 0.84,
    requestedScale: 1.15,
  });
  const soleBottomY = clampedFootY + 5 * 1.15;
  assert.ok(
    soleBottomY <= maxSafeSoleY + 0.5,
    `Shoe sole bottom (${soleBottomY.toFixed(1)}) must stay strictly <= 76% safe zone (${maxSafeSoleY.toFixed(1)})`,
  );

  // Stray 4-point sparkle symbols & star primitives stripped by default, allowed ONLY with allowDivineSparkles=true
  const sparkleText: BlueprintCustomShape = { kind: 'text', text: '✦', x: 18, y: -30, fontSize: 16, fill: '#FDE68A' };
  const sparkleStar: BlueprintCustomShape = { kind: 'star', x: -16, y: -40, r: 8, spikes: 4, fill: '#FDE68A' };
  const sparkleDiamondPoly: BlueprintCustomShape = {
    kind: 'polygon',
    x: 24,
    y: -32,
    points: [
      [0, -10], [2, -2], [10, 0], [2, 2], [0, 10], [-2, 2], [-10, 0], [-2, -2],
    ],
    fill: '#FEF08A',
  };
  assert.equal(isStrayCharacterCrossMarkerShape(sparkleText), true, 'Stray ✦ glyph on character must be stripped by default');
  assert.equal(isStrayCharacterCrossMarkerShape(sparkleStar), true, 'Stray 4-point star primitive on character must be stripped by default');
  assert.equal(isStrayCharacterCrossMarkerShape(sparkleDiamondPoly), true, 'Stray 4-point diamond sparkle polygon on character must be stripped by default');
  assert.equal(
    isStrayCharacterCrossMarkerShape(sparkleText, { allowDivineSparkles: true }),
    false,
    'Sparkles are permitted when ambientEffect="divine_aura" sets allowDivineSparkles=true',
  );
  assert.equal(
    isStrayCharacterCrossMarkerShape(sparkleStar, { allowDivineSparkles: true }),
    false,
    '4-point stars are permitted when ambientEffect="divine_aura" sets allowDivineSparkles=true',
  );
});

test('73. Guaranteed MP4 free voice synthesis normalizes hi_dialogue_swara_madhur & female_soft, decodes offline PCM WAV cleanly via parsePcmWavArrayBuffer, and surfaces Offline Vocal Fallback Active badge', async () => {
  assert.equal(normalizeFreeVoiceModeId('hi_dialogue_swara_madhur', { hasDialogue: true }), 'hi_dialogue_swara_madhur');
  assert.equal(normalizeVoiceProfileAlias('female_soft'), 'female_warm');

  const offline = synthesizeOfflineCadenceVocalWavBlob({
    shots: [
      {
        text: 'नमस्ते, आज का विशेष संदेश सुनें।',
        durationSec: 2.8,
        speaker: 'female',
        voiceProfile: 'female_soft' as never,
      },
    ],
  });
  const wavBuf = await offline.blob.arrayBuffer();
  const parsed = parsePcmWavArrayBuffer(wavBuf);
  assert.ok(parsed, 'parsePcmWavArrayBuffer must deterministically decode offline 16-bit PCM WAV');
  assert.equal(parsed!.numChannels, 1);
  assert.ok(parsed!.sampleRate >= 16000);
  let peakAmp = 0;
  for (let i = 0; i < parsed!.channels[0].length; i++) {
    const a = Math.abs(parsed!.channels[0][i]);
    if (a > peakAmp) peakAmp = a;
  }
  assert.ok(peakAmp > 0.05, `Decoded offline PCM vocal WAV must contain real audible energy (peak=${peakAmp.toFixed(4)})`);

  const repaired = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Guaranteed Voice Audio Test',
      format: { aspectRatio: '9:16' },
      audio: { bgmEnabled: false, voiceMode: 'hi_dialogue_swara_madhur' },
      shots: [{ sceneType: 'custom', durationSec: 3, narration: 'हर कदम पर शुभ ऊर्जा साथ रहती है।' }],
    }),
    DEFAULT_BRAND_PROFILE,
    { aspectRatio: '9:16', autoFixEnabled: true },
  );
  const resolvedOffline = await resolveMp4ExportVoiceTrack({
    storyboard: repaired.normalized,
    audioBlob: null,
    voiceMode: 'hi_dialogue_swara_madhur',
    autoSynthesizeVoice: true,
    allowOfflineVocalFallback: true,
    voiceSynthesizer: async () => {
      throw new Error('Edge TTS rate limited');
    },
  });
  assert.equal(resolvedOffline.voiceStatusState, 'fallback');
  assert.ok(
    resolvedOffline.voiceStatusBadge.includes('Offline Vocal Fallback Active'),
    `Fallback badge must explicitly include "Offline Vocal Fallback Active" (got "${resolvedOffline.voiceStatusBadge}")`,
  );
  assert.ok(resolvedOffline.audioBlob && resolvedOffline.audioBlob.size > 1000, 'Fallback must produce a full playable WAV audio blob');
});

test('74. Auto-orient moving birds/creatures and vehicles toward travel direction (toX < fromX -> flipX=-1) while honoring explicit facing="right" and keeping cross-account remix defaults locked', () => {
  // 1) Leftward-moving bird/creature without explicit facing flips horizontally (-1)
  const leftwardBird = resolvePropTravelOrientationFlipX({
    prop: { id: 'garuda_bird', type: 'custom', fromX: 0.85, toX: 0.15, y: 24 },
    travelDir: -1,
    isMoving: true,
    customShapes: [
      { kind: 'ellipse', partRole: 'torso', x: 0, y: 0, rx: 18, ry: 9, fill: '#B45309' },
      { kind: 'path', partRole: 'left_wing', d: 'M -4 -2 Q -22 -24 -34 -6 Z', fill: '#F59E0B' },
    ],
  });
  assert.equal(leftwardBird, -1, 'Leftward-moving bird (toX < fromX) without explicit facing must mirror (scaleX = -1)');

  // 2) Leftward-moving chariot/vehicle without explicit facing flips horizontally (-1)
  const leftwardCar = resolvePropTravelOrientationFlipX({
    prop: { id: 'royal_chariot', type: 'car', fromX: 0.8, toX: 0.2, y: 74 },
    travelDir: -1,
    isMoving: true,
    customShapes: [
      { kind: 'rect', partRole: 'decor', x: 0, y: -12, w: 72, h: 28, fill: '#991B1B' },
      { kind: 'circle', partRole: 'front_wheel', x: 24, y: 12, r: 12, fill: '#D97706' },
    ],
  });
  assert.equal(leftwardCar, -1, 'Leftward-moving chariot/vehicle without explicit facing must mirror (scaleX = -1)');

  // 3) Explicit facing: "right" overrides leftward auto-mirror
  const explicitRightCar = resolvePropTravelOrientationFlipX({
    prop: { id: 'royal_chariot_right', type: 'car', fromX: 0.8, toX: 0.2, y: 74, facing: 'right' },
    travelDir: -1,
    isMoving: true,
  });
  assert.equal(explicitRightCar, 1, 'Explicit facing="right" must keep scaleX = 1');

  // 4) Rightward-moving bird stays unflipped (1)
  const rightwardBird = resolvePropTravelOrientationFlipX({
    prop: { id: 'garuda_right', type: 'custom', fromX: 0.15, toX: 0.85, y: 24 },
    travelDir: 1,
    isMoving: true,
    customShapes: [{ kind: 'ellipse', partRole: 'left_wing', x: 0, y: 0, rx: 16, ry: 6, fill: '#F59E0B' }],
  });
  assert.equal(rightwardBird, 1, 'Rightward-moving bird must stay facing right (scaleX = 1)');

  // 5) Cross-account Remix defaults remain strictly locked
  assert.equal(STUDIO_REMIX_SAFE_DEFAULTS.brandPlacementMode, 'always_on');
  assert.equal(STUDIO_REMIX_SAFE_DEFAULTS.autoFixGuardrailJson, true);
});

test('75. Fix 1: buildCustomShapeFillStyle falls back directly to shape.fill when fillGradient stops are transparent or gradient creation fails', () => {
  const transparentGradCtx = {
    createLinearGradient: () => ({
      addColorStop: () => {},
    }),
    createRadialGradient: () => ({
      addColorStop: () => {},
    }),
  } as unknown as CanvasRenderingContext2D;

  // All-transparent gradient stops must fall back directly to solid `shape.fill` (never invisible head/torso)
  const headFallback = buildCustomShapeFillStyle(
    transparentGradCtx,
    {
      kind: 'circle',
      partRole: 'head',
      x: 0,
      y: -58,
      r: 22,
      fill: '#F1C27D',
      fillGradient: {
        type: 'radial',
        stops: [
          { offset: 0, color: 'rgba(241, 194, 125, 0)' },
          { offset: 1, color: '#00000000' },
        ],
      },
    },
    44,
    44,
    22,
    '#F59E0B',
  );
  assert.equal(headFallback, '#F1C27D', 'Transparent fillGradient stops on head must fall back directly to shape.fill');

  // Failing gradient creation throws -> must fall back cleanly to solid `shape.fill`
  const throwingCtx = {
    createLinearGradient: () => {
      throw new Error('Synthetic gradient failure');
    },
    createRadialGradient: () => {
      throw new Error('Synthetic radial gradient failure');
    },
  } as unknown as CanvasRenderingContext2D;
  const torsoFallback = buildCustomShapeFillStyle(
    throwingCtx,
    {
      kind: 'rounded_rect',
      partRole: 'torso',
      x: 0,
      y: 0,
      w: 40,
      h: 56,
      fill: '#EA580C',
      fillGradient: {
        type: 'linear',
        stops: [
          { offset: 0, color: '#F97316' },
          { offset: 1, color: '#C2410C' },
        ],
      },
    },
    40,
    56,
    20,
    '#F59E0B',
  );
  assert.equal(torsoFallback, '#EA580C', 'Throwing createLinearGradient on torso must fall back directly to shape.fill');
});

test('76. Fix 2: style="custom" character preserves authored limb fills (#FFFBEB dhoti & #0284C7 sleeves) without retinting or generic capsule replacement', () => {
  const fillStylesUsed: string[] = [];
  const noop = () => {};
  const mockCtx = new Proxy(
    {
      save: noop,
      restore: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      arc: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      clip: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      transform: noop,
      setLineDash: noop,
      stroke: noop,
      fillRect: noop,
      strokeRect: noop,
      fillText: noop,
      strokeText: noop,
      measureText: () => ({ width: 60 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      fill() {
        if (typeof (mockCtx as unknown as { fillStyle: unknown }).fillStyle === 'string') {
          fillStylesUsed.push((mockCtx as unknown as { fillStyle: string }).fillStyle.toUpperCase());
        }
      },
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      globalAlpha: 1,
      font: '700 14px sans-serif',
    },
    {
      get(target, prop) {
        return prop in target ? (target as Record<PropertyKey, unknown>)[prop] : noop;
      },
      set(target, prop, value) {
        (target as Record<PropertyKey, unknown>)[prop] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;

  drawBlueprint2dScene({
    ctx: mockCtx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Custom dhoti and blue sleeves',
      durationSec: 4,
      hideHud: true,
      characters: [
        {
          id: 'pandit_custom',
          name: 'Pandit',
          style: 'custom',
          x: 0.5,
          y: 0.74,
          bottomColor: '#451A03',
          outfitColor: '#7C2D12',
          customShapes: [
            { kind: 'circle', partRole: 'head', x: 0, y: -56, r: 20, fill: '#F1C27D' },
            { kind: 'rounded_rect', partRole: 'torso', x: 0, y: -8, w: 36, h: 48, fill: '#F97316' },
            { kind: 'rounded_rect', partRole: 'left_thigh', x: -10, y: 32, w: 14, h: 28, fill: '#FFFBEB', stroke: '#D6D3D1' },
            { kind: 'rounded_rect', partRole: 'left_shin', x: -10, y: 60, w: 12, h: 26, fill: '#FFFBEB', stroke: '#D6D3D1' },
            { kind: 'rounded_rect', partRole: 'right_thigh', x: 10, y: 32, w: 14, h: 28, fill: '#FFFBEB', stroke: '#D6D3D1' },
            { kind: 'rounded_rect', partRole: 'right_shin', x: 10, y: 60, w: 12, h: 26, fill: '#FFFBEB', stroke: '#D6D3D1' },
            { kind: 'rounded_rect', partRole: 'left_upper_arm', x: -24, y: -10, w: 10, h: 28, fill: '#0284C7', stroke: '#0369A1' },
            { kind: 'rounded_rect', partRole: 'right_upper_arm', x: 24, y: -10, w: 10, h: 28, fill: '#0284C7', stroke: '#0369A1' },
          ],
        },
      ],
    },
    driverState: {
      mouthOpenness: 0.2,
      viseme: 'rest',
      blinkAmount: 0,
      headTiltRad: 0,
      gestureBoost: 0,
      energyPulse: 0,
      impactBoost: 0,
      customOverlayDraws: [],
    },
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
  });

  assert.ok(fillStylesUsed.includes('#FFFBEB'), 'Authored white dhoti limb fill (#FFFBEB) must be preserved on custom character legs');
  assert.ok(fillStylesUsed.includes('#0284C7'), 'Authored blue sleeve fill (#0284C7) must be preserved on custom character arms');
});

test('77. Fix 3: fromX -> toX traveling character in a 14-character crowd uses direct interpolated x(t) without crowd slot locking', () => {
  const makeShotWithCrowd = () => ({
    sceneType: 'cartoon_story' as const,
    narration: 'Hero walks through crowd',
    durationSec: 4,
    hideHud: true,
    characters: [
      {
        id: 'hero_traveler',
        name: 'Traveler',
        style: 'cartoon' as const,
        action: 'walking' as const,
        fromX: 0.08,
        toX: 0.92,
        y: 0.74,
      },
      ...Array.from({ length: 13 }, (_, idx) => ({
        id: `crowd_${idx}`,
        name: `Guest ${idx + 1}`,
        style: 'cartoon' as const,
        action: 'idle' as const,
        x: 0.12 + (idx / 12) * 0.76,
        y: 0.74,
      })),
    ],
  });

  const sampleTravelerPillX = (progress: number): number => {
    let capturedX: number | null = null;
    const noop = () => {};
    const mockCtx = new Proxy(
      {
        save: noop,
        restore: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        quadraticCurveTo: noop,
        bezierCurveTo: noop,
        arc: noop,
        ellipse: noop,
        rect: noop,
        roundRect: noop,
        clip: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
        transform: noop,
        setLineDash: noop,
        fill: noop,
        stroke: noop,
        fillRect: noop,
        strokeRect: noop,
        strokeText: noop,
        fillText(text: string, x: number) {
          if (text.includes('Traveler')) capturedX = x;
        },
        measureText: () => ({ width: 54 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        fillStyle: '#000',
        strokeStyle: '#000',
        lineWidth: 1,
        globalAlpha: 1,
        font: '700 12px sans-serif',
      },
      {
        get(target, prop) {
          return prop in target ? (target as Record<PropertyKey, unknown>)[prop] : noop;
        },
        set(target, prop, value) {
          (target as Record<PropertyKey, unknown>)[prop] = value;
          return true;
        },
      },
    ) as unknown as CanvasRenderingContext2D;

    drawBlueprint2dScene({
      ctx: mockCtx,
      width: 1280,
      height: 720,
      shot: makeShotWithCrowd(),
      driverState: {
        mouthOpenness: 0,
        viseme: 'rest',
        blinkAmount: 0,
        headTiltRad: 0,
        gestureBoost: 0,
        energyPulse: 0,
        impactBoost: 0,
        customOverlayDraws: [],
      },
      globalSec: progress * 4,
      localSec: progress * 4,
      sceneProgress: progress,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      accentColor: '#F59E0B',
      metallicAccent: '#FDE68A',
    });
    return capturedX ?? -1;
  };

  const xEarly = sampleTravelerPillX(0.05);
  const xMid = sampleTravelerPillX(0.5);
  const xLate = sampleTravelerPillX(0.95);
  assert.ok(xEarly > 0 && xLate > 0, `Traveler must render in crowd (got early=${xEarly}, late=${xLate})`);
  assert.ok(
    xLate - xEarly > 700,
    `Traveling character in 14-character crowd must travel across stage unobstructed (early=${xEarly}, mid=${xMid}, late=${xLate})`,
  );
  assert.ok(xEarly < xMid && xMid < xLate, `Travel X must increase monotonically (${xEarly} < ${xMid} < ${xLate})`);
});

test('78. Fix 4: Jump name-pill maintains 12px clearance, 360-deg spin resets arm compression cleanly, and vertical split-screen keeps x=0.50 center prop centered', () => {
  // 4a) Jump Name Pill keeps strictly 12px above jumping head even when leaping into top HUD zone
  const camFrame = computeCinematicCameraFrame({
    shot: { sceneType: 'cartoon_story', narration: 'Jump high', durationSec: 4 },
    sceneProgress: 0.5,
    width: 1280,
    height: 720,
    globalSec: 2,
    pulse: 0,
  });
  const jumpAnchor = projectCharacterNamePillScreenAnchor({
    stageHeadCenterX: 640,
    stageHeadTopY: 220,
    jumpOffsetY: -105,
    camFrame,
    width: 1280,
    height: 720,
    pillW: 110,
    pillH: 26,
    screenMinX: 40,
    screenMaxX: 1240,
    screenMinY: 140,
    screenMaxY: 620,
    headClearancePx: 12,
  });
  assert.ok(
    jumpAnchor.screenHeadTopY - jumpAnchor.pillBottomY >= 11.5,
    `Jump pill bottom (${jumpAnchor.pillBottomY}) must stay >= 12px above leaping head top (${jumpAnchor.screenHeadTopY})`,
  );

  // 4b) 360° spin cleanly resets horizontal compression, face shift, and spin whip at 0° & 360°
  const spinStart = computeCharacterTurnTransform({ action: 'spinning', sceneProgress: 0, globalSec: 0 });
  const spinEnd = computeCharacterTurnTransform({ action: 'spinning', sceneProgress: 1, globalSec: 4 });
  const yaw360End = computeCharacterTurnTransform({ turnYaw: 360, sceneProgress: 1, globalSec: 4 });
  for (const [label, xf] of [
    ['spinStart', spinStart],
    ['spinEnd', spinEnd],
    ['yaw360End', yaw360End],
  ] as const) {
    assert.equal(xf.foreshortenX, 1, `${label} must reset foreshortenX to exact 1.0`);
    assert.equal(xf.spinWhipRad, 0, `${label} must reset spinWhipRad to 0`);
    assert.equal(xf.customFaceShiftX, 0, `${label} must reset customFaceShiftX to 0`);
    assert.equal(xf.isSideProfile, false, `${label} must not stay in side profile`);
    assert.equal(xf.isBackView, false, `${label} must not stay in back view`);
  }

  // 4c) Split-screen center divider prop (0.48 <= x <= 0.52) stays out of right-panel shifting
  assert.equal(isVerticalSplitCenterDividerProp({ type: 'trophy', x: 0.5, y: 0.5 }), true);
  assert.equal(isVerticalSplitCenterDividerProp({ type: 'trophy', x: 0.49, y: 0.5 }), true);
  assert.equal(isVerticalSplitCenterDividerProp({ type: 'trophy', x: 0.25, y: 0.5 }), false);
  assert.equal(isVerticalSplitCenterDividerProp({ type: 'trophy', x: 0.78, y: 0.5 }), false);
  const [leftPanel, rightPanel] = buildVerticalSplitPanelShots({
    sceneType: 'cartoon_story',
    narration: 'Split screen with center trophy',
    durationSec: 4,
    splitScreen: { layout: 'vertical', panels: [{ title: 'Left' }, { title: 'Right' }] },
    props: [
      { id: 'left_prop', type: 'book', x: 0.22, y: 0.5 },
      { id: 'center_divider_prop', type: 'trophy', x: 0.5, y: 0.5 },
      { id: 'right_prop', type: 'clock', x: 0.78, y: 0.5 },
    ],
  });
  assert.equal(leftPanel.props?.some((p) => p.id === 'center_divider_prop'), false);
  assert.equal(rightPanel.props?.some((p) => p.id === 'center_divider_prop'), false);
});

test('79. Fix 5: kind="rect" inside entity customShapes is center-anchored (matching kind="path" and kind="rounded_rect")', () => {
  const fillRectCalls: Array<{ x: number; y: number; w: number; h: number }> = [];
  const noop = () => {};
  const mockCtx = new Proxy(
    {
      save: noop,
      restore: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      arc: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      clip: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      transform: noop,
      setLineDash: noop,
      fill: noop,
      stroke: noop,
      fillRect(x: number, y: number, w: number, h: number) {
        fillRectCalls.push({ x, y, w, h });
      },
      strokeRect: noop,
      fillText: noop,
      strokeText: noop,
      measureText: () => ({ width: 40 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      globalAlpha: 1,
      font: '700 12px sans-serif',
    },
    {
      get(target, prop) {
        return prop in target ? (target as Record<PropertyKey, unknown>)[prop] : noop;
      },
      set(target, prop, value) {
        (target as Record<PropertyKey, unknown>)[prop] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;

  drawBlueprint2dScene({
    ctx: mockCtx,
    width: 1280,
    height: 720,
    shot: {
      sceneType: 'cartoon_story',
      narration: 'Sculpted temple with center-anchored rect base beneath spire',
      durationSec: 4,
      hideHud: true,
      props: [
        {
          id: 'sculpted_temple',
          type: 'custom',
          x: 0.5,
          y: 0.65,
          customShapes: [
            { kind: 'path', d: 'M 0 -54 L -30 -10 L 30 -10 Z', fill: '#D97706' },
            { kind: 'rect', x: 0, y: 12, w: 60, h: 44, fill: '#FDE68A' },
          ],
        },
      ],
    },
    driverState: {
      mouthOpenness: 0,
      viseme: 'rest',
      blinkAmount: 0,
      headTiltRad: 0,
      gestureBoost: 0,
      energyPulse: 0,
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

  // The temple base rect (x: 0, y: 12, w: 60, h: 44) must be drawn center-anchored (`x = -w / 2`, `y = -h / 2`), never top-left (`x = 0`)!
  const centeredBaseCall = fillRectCalls.find(
    (c) => c.w > 20 && c.h > 20 && Math.abs(c.x + c.w * 0.5) < 1 && Math.abs(c.y + c.h * 0.5) < 1,
  );
  assert.ok(
    Boolean(centeredBaseCall),
    `Expected center-anchored rect call (-w/2, -h/2) for sculpted_temple base, got ${JSON.stringify(fillRectCalls.slice(-6))}`,
  );
});

test('80. Fix 6: Hindi voice prefers hi-IN-MadhurNeural / hi-IN-SwaraNeural when Offline Mode is OFF and softens offline synthesis with gentle 800-1300Hz low-pass roll-off', async () => {
  // 6a) When Offline / Local-Only Mode is OFF, real neural Hindi voices come first before browser/local fallback
  const maleOrderOnline = resolvePreferredHindiVoiceOrder({
    gender: 'male',
    offlineLocalOnly: false,
    hasUserGeminiKey: false,
    hasBrowserHindiVoice: true,
  });
  assert.equal(maleOrderOnline.neuralEdgeVoice, 'hi-IN-MadhurNeural');
  assert.equal(maleOrderOnline.tiers[0], 'edge_neural_hindi');
  assert.ok(
    maleOrderOnline.tiers.indexOf('browser_hindi') < maleOrderOnline.tiers.indexOf('offline_soft_local'),
    'Browser Hindi voice must rank before offline local synthesis',
  );

  const femaleOrderOnline = resolvePreferredHindiVoiceOrder({
    gender: 'female',
    offlineLocalOnly: false,
    hasUserGeminiKey: false,
    hasBrowserHindiVoice: true,
  });
  assert.equal(femaleOrderOnline.neuralEdgeVoice, 'hi-IN-SwaraNeural');
  assert.equal(femaleOrderOnline.tiers[0], 'edge_neural_hindi');

  // 6b) When Offline / Local-Only Mode is ON, cloud tiers are skipped cleanly
  const maleOrderOffline = resolvePreferredHindiVoiceOrder({
    gender: 'male',
    offlineLocalOnly: true,
    hasBrowserHindiVoice: true,
  });
  assert.equal(maleOrderOffline.tiers.includes('edge_neural_hindi'), false);
  assert.equal(maleOrderOffline.tiers[0], 'browser_hindi');

  // 6c) Softened offline WAV synthesis produces warm, smooth, non-clipping, low-harshness PCM audio
  const synth = synthesizeOfflineCadenceVocalWavBlob({
    shots: [{ text: 'नमस्ते दोस्तों, आज हम एक मधुर और शांत कहानी सुनेंगे।', durationSec: 2.0, speaker: 'male' }],
    sampleRate: 24000,
  });
  assert.ok(synth.blob.size > 40000, 'Offline WAV blob must be valid non-empty 16-bit PCM WAV');
  const ab = await synth.blob.arrayBuffer();
  const dv = new DataView(ab);
  let peak = 0;
  let maxSampleDelta = 0;
  let prev = 0;
  const sampleCount = (ab.byteLength - 44) / 2;
  for (let i = 0; i < sampleCount; i++) {
    const val = dv.getInt16(44 + i * 2, true) / 32768;
    const absVal = Math.abs(val);
    if (absVal > peak) peak = absVal;
    const delta = Math.abs(val - prev);
    if (i > 0 && delta > maxSampleDelta) maxSampleDelta = delta;
    prev = val;
  }
  assert.ok(peak > 0.08 && peak < 0.75, `Softened offline Hindi audio peak (${peak.toFixed(3)}) must be audible yet gentle`);
  // Gentle 800-1300Hz low-pass filter keeps adjacent sample-to-sample jumps very smooth (no harsh high-frequency buzz/clicks)
  assert.ok(
    maxSampleDelta < 0.12,
    `Low-pass filtered offline audio must have smooth waveform transitions (maxSampleDelta=${maxSampleDelta.toFixed(4)})`,
  );
});

// ============================================================================
// 81–84. RUN 1 Verification Suite: Audio-Locked Captions & Strict Durations,
//        Dead-Center Brand Pill, Top Badge Dedupe, Footer Clearance & Male Lock
// ============================================================================

function createRecordingCanvas2dCtx() {
  const filledRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }> = [];
  const texts: Array<{ text: string; x: number; y: number; fillStyle: string; textAlign: string }> = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let curFill = '#FFFFFF';
  let curAlign = 'center';
  let tx = 0;
  let ty = 0;
  const txStack: Array<{ tx: number; ty: number }> = [];
  const resetBounds = () => {
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
  };
  const addPt = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const gx = x + tx;
    const gy = y + ty;
    if (gx < minX) minX = gx;
    if (gy < minY) minY = gy;
    if (gx > maxX) maxX = gx;
    if (gy > maxY) maxY = gy;
  };
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    save() {
      txStack.push({ tx, ty });
    },
    restore() {
      const prev = txStack.pop();
      if (prev) {
        tx = prev.tx;
        ty = prev.ty;
      }
    },
    clearRect: noop,
    fillRect(x: number, y: number, w: number, h: number) {
      filledRects.push({ x: x + tx, y: y + ty, w, h, fillStyle: curFill });
    },
    strokeRect: noop,
    beginPath: resetBounds,
    closePath: noop,
    moveTo: addPt,
    lineTo: addPt,
    arc(x: number, y: number, r: number) {
      addPt(x - r, y - r);
      addPt(x + r, y + r);
    },
    arcTo(x1: number, y1: number, x2: number, y2: number) {
      addPt(x1, y1);
      addPt(x2, y2);
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      addPt(x - rx, y - ry);
      addPt(x + rx, y + ry);
    },
    rect(x: number, y: number, w: number, h: number) {
      addPt(x, y);
      addPt(x + w, y + h);
    },
    roundRect(x: number, y: number, w: number, h: number) {
      addPt(x, y);
      addPt(x + w, y + h);
    },
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number) {
      addPt(cpx, cpy);
      addPt(x, y);
    },
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number) {
      addPt(cp1x, cp1y);
      addPt(cp2x, cp2y);
      addPt(x, y);
    },
    fill() {
      if (Number.isFinite(minX) && Number.isFinite(maxX) && maxX > minX && maxY > minY) {
        filledRects.push({
          x: minX,
          y: minY,
          w: maxX - minX,
          h: maxY - minY,
          fillStyle: curFill,
        });
      }
    },
    stroke: noop,
    clip: noop,
    translate(dx: number, dy: number) {
      if (Number.isFinite(dx)) tx += dx;
      if (Number.isFinite(dy)) ty += dy;
    },
    scale: noop,
    rotate: noop,
    transform: noop,
    setLineDash: noop,
    fillText(text: string, x: number, y: number) {
      texts.push({ text: String(text), x: x + tx, y: y + ty, fillStyle: curFill, textAlign: curAlign });
    },
    strokeText: noop,
    measureText: (s: string) => ({ width: Math.max(10, s.length * 13) }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    get fillStyle() {
      return curFill;
    },
    set fillStyle(v: unknown) {
      curFill = String(v);
    },
    get textAlign() {
      return curAlign;
    },
    set textAlign(v: unknown) {
      curAlign = String(v);
    },
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    filter: 'none',
    font: '700 36px sans-serif',
    textBaseline: 'middle',
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, filledRects, texts };
}

test('81. RUN 1 Fix 1: Honors explicit JSON durationSec without external audio, distributes uploaded audio proportionally by narration weight, and advances karaoke caption word highlight monotonically', () => {
  const storyboard = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Audio Lock Test',
      format: { aspectRatio: '9:16' },
      audio: { bgmEnabled: false, voiceMode: 'hi_madhur_male' },
      shots: [
        {
          sceneType: 'custom',
          durationSec: 4.5,
          narration: 'शुभ प्रभात।',
          caption: 'शुभ प्रभात।',
        },
        {
          sceneType: 'custom',
          durationSec: 4.5,
          narration:
            'यह एक लंबा और विस्तृत वाक्य है जिसमें बहुत सारे शब्द और विचार शामिल किए गए हैं ताकि समय का विभाजन बिल्कुल सटीक हो।',
          caption:
            'यह एक लंबा और विस्तृत वाक्य है जिसमें बहुत सारे शब्द और विचार शामिल किए गए हैं।',
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;

  // 1a) Without external audio & without per-shot TTS timings, honor JSON durationSec strictly
  const authoredTimeline = compileTimedStoryboard(
    storyboard,
    null,
    'vedic_astrology',
    0.1,
    0.2,
    null,
    0.15,
    null,
    null,
    true,
  );
  assert.ok(
    Math.abs(authoredTimeline.scenes[0].durationSec - 4.5) < 0.15,
    `Early short-line shot must strictly honor JSON durationSec=4.5 (got ${authoredTimeline.scenes[0].durationSec})`,
  );

  // 1b) External uploaded audio without per-shot timestamps distributes shotDurationSec proportionally by spoken word/syllable count
  const uploadedTimeline = compileTimedStoryboard(
    storyboard,
    16.0,
    'vedic_astrology',
    0.15,
    0.35,
    null,
    0,
    null,
    null,
    false,
  );
  assert.ok(
    uploadedTimeline.scenes[1].durationSec > uploadedTimeline.scenes[0].durationSec * 3,
    `Uploaded audio must distribute longer shot proportionally by narration weight (shot0=${uploadedTimeline.scenes[0].durationSec.toFixed(2)}s, shot1=${uploadedTimeline.scenes[1].durationSec.toFixed(2)}s)`,
  );

  // 1c) Monotonic audio-locked karaoke progression (never snaps backward to word 0 before shot end)
  const testWords = ['धैर्य', 'और', 'सही', 'कर्म', 'से', 'सफलता', 'मिलती', 'है।'];
  const wordTimelineDoc = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Karaoke Lock',
      format: { aspectRatio: '9:16' },
      shots: [
        {
          sceneType: 'custom',
          durationSec: 4.0,
          narration: testWords.join(' '),
          caption: testWords.join(' '),
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;
  const compiled = compileTimedStoryboard(wordTimelineDoc, null, 'storytelling', 0.15, 0.35, null, 0, null, null, true);

  const detectHighlightedWordIndexAt = (tSec: number): number => {
    const rec = createRecordingCanvas2dCtx();
    drawBrowserMotionFrame({
      ctx: rec.ctx,
      width: 1080,
      height: 1920,
      timeSec: tSec,
      totalDurationSec: compiled.totalDurationSec,
      scenes: compiled.scenes,
      theme: BROWSER_MOTION_THEMES[0].id,
      brand: {
        ...DEFAULT_BRAND_PROFILE,
        brandName: '',
        websiteCta: '',
        placementMode: 'none',
      } as never,
      enableOutro: false,
      logoImage: null,
      globalBgImage: null,
      sceneImages: new Map(),
    });
    const highlightBoxes = rec.filledRects.filter(
      (r) => r.y > 1300 && r.w > 18 && r.w < 260 && r.h > 20 && r.h < 95,
    );
    const activeBox = highlightBoxes[highlightBoxes.length - 1];
    if (!activeBox) return -1;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let wi = 0; wi < testWords.length; wi++) {
      const match = rec.texts.find((d) => d.text === testWords[wi] && d.y > 1300);
      if (!match) continue;
      const dist =
        Math.abs(match.x - (activeBox.x + activeBox.w * 0.5)) +
        Math.abs(match.y - (activeBox.y + activeBox.h * 0.5));
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = wi;
      }
    }
    return bestIdx;
  };

  const sampledIndices = [0.3, 1.0, 2.0, 3.0, 3.85].map(detectHighlightedWordIndexAt);
  assert.ok(sampledIndices[0] >= 0, 'First word must highlight early in shot');
  for (let i = 1; i < sampledIndices.length; i++) {
    assert.ok(
      sampledIndices[i] >= sampledIndices[i - 1],
      `Karaoke word highlight must advance monotonically (got [${sampledIndices.join(', ')}])`,
    );
  }
  assert.equal(
    sampledIndices[sampledIndices.length - 1],
    testWords.length - 1,
    `Near shot end, highlight must reach last spoken word rather than snapping to 0 (got [${sampledIndices.join(', ')}])`,
  );
});

test('82. RUN 1 Fix 2a: Top brand pill stays dead-center with symmetric horizontal padding across 9:16, 16:9, 1:1, 4:5 and top duplicate badges are deduplicated', () => {
  const frames: Array<{ w: number; h: number }> = [
    { w: 1080, h: 1920 },
    { w: 1920, h: 1080 },
    { w: 1080, h: 1080 },
    { w: 1080, h: 1350 },
  ];

  const doc = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Brand Centering & Dedupe',
      format: { aspectRatio: '9:16' },
      shots: [
        {
          sceneType: 'custom',
          durationSec: 4,
          badge: 'PanditJi Online',
          title: 'Daily Vedic Wisdom',
          highlightCallout: 'PanditJi Online',
          narration: 'शुभ संदेश।',
          caption: 'शुभ संदेश।',
          backgroundShapes: [
            { kind: 'badge', x: 14, y: 8, text: 'TOP LEFT CHIP', fill: '#1E293B', stroke: '#F59E0B', color: '#FFFFFF' },
            { kind: 'badge', x: 86, y: 8, text: 'TOP RIGHT CHIP', fill: '#1E293B', stroke: '#F59E0B', color: '#FFFFFF' },
            { kind: 'badge', x: 50, y: 12, text: 'PanditJi Online', fill: '#0F172A', stroke: '#F59E0B', color: '#FDE68A' },
          ],
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;
  const compiled = compileTimedStoryboard(doc, null, 'vedic_astrology', 0.15, 0.35, null, 0, null, null, true);

  for (const { w, h } of frames) {
    const rec = createRecordingCanvas2dCtx();
    drawBrowserMotionFrame({
      ctx: rec.ctx,
      width: w,
      height: h,
      timeSec: 1.0,
      totalDurationSec: compiled.totalDurationSec,
      scenes: compiled.scenes,
      theme: BROWSER_MOTION_THEMES[0].id,
      brand: {
        ...DEFAULT_BRAND_PROFILE,
        brandName: 'PanditJi Online',
        websiteCta: 'www.panditjionline.online',
        placementMode: 'always_on',
      } as never,
      enableOutro: false,
      logoImage: null,
      globalBgImage: null,
      sceneImages: new Map(),
    });

    const brandDraws = rec.texts.filter((t) => t.text.toUpperCase() === 'PANDITJI ONLINE' && t.y <= h * 0.22);
    assert.equal(
      brandDraws.length,
      1,
      `${w}x${h}: Duplicate top badges matching brandName must be suppressed so PanditJi Online renders once (got ${brandDraws.length})`,
    );
    const brandTextX = brandDraws[0].x;
    assert.ok(
      Math.abs(brandTextX - w / 2) <= 1.5,
      `${w}x${h}: Top brand pill text must be centered at canvas.width/2=${w / 2} (got ${brandTextX})`,
    );
    const matchingPill = rec.filledRects.find(
      (r) =>
        r.y <= brandDraws[0].y &&
        r.y + r.h >= brandDraws[0].y &&
        r.x <= brandTextX &&
        r.x + r.w >= brandTextX &&
        r.w >= 100 &&
        r.w < w * 0.9 &&
        r.h < h * 0.15,
    );
    assert.ok(matchingPill, `${w}x${h}: Brand pill container rect must be drawn around brand text`);
    const leftPad = brandTextX - matchingPill!.x;
    const rightPad = matchingPill!.x + matchingPill!.w - brandTextX;
    assert.ok(
      Math.abs(leftPad - rightPad) <= 2,
      `${w}x${h}: Top brand pill horizontal padding must be symmetric (left=${leftPad.toFixed(1)}, right=${rightPad.toFixed(1)})`,
    );
  }
});

test('83. RUN 1 Fix 2b: Bottom captions clear bottom website footer URL pills on standard and closing CTA shots across aspect ratios', () => {
  const frames: Array<{ w: number; h: number }> = [
    { w: 1080, h: 1920 },
    { w: 1920, h: 1080 },
    { w: 1080, h: 1080 },
    { w: 1080, h: 1350 },
  ];

  const doc = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Footer Clearance',
      format: { aspectRatio: '9:16' },
      shots: [
        {
          sceneType: 'cta_seal',
          durationSec: 4,
          narration: 'आज ही हमारी वेबसाइट पर जाकर अपनी कुंडली की पूरी जानकारी प्राप्त करें।',
          caption: 'आज ही हमारी वेबसाइट पर जाकर अपनी कुंडली की पूरी जानकारी प्राप्त करें।',
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;
  const compiled = compileTimedStoryboard(doc, null, 'vedic_astrology', 0.15, 0.35, null, 0, null, null, true);

  for (const { w, h } of frames) {
    const rec = createRecordingCanvas2dCtx();
    drawBrowserMotionFrame({
      ctx: rec.ctx,
      width: w,
      height: h,
      timeSec: 1.5,
      totalDurationSec: compiled.totalDurationSec,
      scenes: compiled.scenes,
      theme: BROWSER_MOTION_THEMES[0].id,
      brand: {
        ...DEFAULT_BRAND_PROFILE,
        brandName: 'PanditJi Online',
        websiteCta: 'www.panditjionline.online',
        placementMode: 'always_on',
      } as never,
      enableOutro: false,
      logoImage: null,
      globalBgImage: null,
      sceneImages: new Map(),
    });

    const footerDraw = rec.texts.find((t) => /panditjionline\.online/i.test(t.text));
    assert.ok(footerDraw, `${w}x${h}: Footer URL pill text must render`);
    const footerPill = rec.filledRects.find(
      (r) =>
        r.y <= footerDraw!.y &&
        r.y + r.h >= footerDraw!.y &&
        r.w >= 120 &&
        r.w < w * 0.9 &&
        r.h < h * 0.15,
    );
    assert.ok(footerPill, `${w}x${h}: Footer URL pill container rect must render`);

    const captionPill = rec.filledRects.find(
      (r) =>
        r.y >= h * 0.65 &&
        r.y + r.h <= footerPill!.y + 2 &&
        r.w >= w * 0.4 &&
        r.h >= 40 &&
        r.h < h * 0.3,
    );
    assert.ok(captionPill, `${w}x${h}: Caption pill must render cleanly above footer URL pill`);
    assert.ok(
      captionPill!.y + captionPill!.h <= footerPill!.y - 6,
      `${w}x${h}: Caption bottom (${(captionPill!.y + captionPill!.h).toFixed(1)}) must clear footer top (${footerPill!.y.toFixed(1)})`,
    );
  }
});

test('84. RUN 1 Fix 3: Male voices (hi_madhur_male, hi_acharya_deep, hi_vikram_impact) stay locked male across normalization, synthesis & UI wiring unless dialogueTurns[] explicitly assigns female', async () => {
  // 1) normalizeFreeVoiceModeId never switches explicit male IDs or male aliases to female/dialogue
  for (const maleId of ['hi_madhur_male', 'hi_acharya_deep', 'hi_vikram_impact', 'male', 'acharya', 'vikram']) {
    const norm = normalizeFreeVoiceModeId(maleId, { hasDialogue: true, language: 'en' });
    assert.equal(
      isExplicitMaleFreeVoiceId(norm),
      true,
      `Male selection "${maleId}" must stay locked male under hasDialogue+en (got "${norm}")`,
    );
  }
  assert.equal(normalizeFreeVoiceModeId('hi_acharya_deep', { hasDialogue: true, language: 'en' }), 'hi_acharya_deep');
  assert.equal(normalizeFreeVoiceModeId('hi_vikram_impact', { hasDialogue: true, language: 'en' }), 'hi_vikram_impact');

  // 2) autoSynthesizeBlueprintFreeVoice keeps voiceIdUsed locked male even with multi-shot narration & [female] tags
  const capturedSynthCalls: Array<{ voiceId?: string; speakers: Array<string | undefined> }> = [];
  const resLockedMale = await autoSynthesizeBlueprintFreeVoice({
    voiceMode: 'hi_acharya_deep',
    language: 'hi',
    narrationText: '[female] आज हम एक विशेष कथा सुनेंगे।',
    shots: [
      {
        narration: '[female] पहले दृश्य की कहानी।',
        durationSec: 3.5,
      },
      {
        narration: 'दूसरे दृश्य की कहानी।',
        durationSec: 4.0,
      },
    ],
    customSynthesizer: async (synthParams) => {
      capturedSynthCalls.push({
        voiceId: synthParams.voiceId,
        speakers: (synthParams.shotVoiceSpecs || []).map((s) => s.speaker),
      });
      const offline = synthesizeOfflineCadenceVocalWavBlob({
        shots: (synthParams.shotTexts || ['नमस्ते']).map((t, i) => ({
          text: t,
          durationSec: synthParams.shotFallbackDurationsSec?.[i] || 3.5,
          speaker: 'male',
        })),
      });
      return {
        blob: offline.blob,
        mimeType: 'audio/wav',
        extension: 'wav',
        tierUsed: 'free_hindi_neural',
        providerLabel: 'Mock Neural Male',
        voiceLabel: 'Acharya Madhur',
        fromCache: false,
        durationSec: offline.durationSec,
        shotAudioDurationsSec: offline.shotAudioDurationsSec,
      };
    },
  });
  assert.equal(resLockedMale.voiceIdUsed, 'hi_acharya_deep');
  assert.equal(capturedSynthCalls[0]?.voiceId, 'hi_acharya_deep');

  // 3) UI & Studio wiring invariants: SimpleStudioModeView exposes all 3 male options & CreatorRenderStudio passes raw selected ID
  const fs = await import('node:fs');
  const path = await import('node:path');
  const simpleViewSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/media/SimpleStudioModeView.tsx'), 'utf8');
  assert.ok(simpleViewSrc.includes("'hi_madhur_male'"));
  assert.ok(simpleViewSrc.includes("'hi_acharya_deep'"));
  assert.ok(simpleViewSrc.includes("'hi_vikram_impact'"));

  const studioSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/media/CreatorRenderStudio.tsx'), 'utf8');
  assert.ok(
    studioSrc.includes("selectedVoiceId={audioPrefs.freeHindiVoice || 'hi_madhur_male'}"),
    'CreatorRenderStudio must pass all male voice IDs cleanly to SimpleStudioModeView without coercing them to hi_madhur_male',
  );
  assert.ok(
    studioSrc.includes('handleSelectFreeHindiVoice'),
    'CreatorRenderStudio must sync UI voice selection cleanly with audioPrefs and JSON audio.voiceMode',
  );
});

// ============================================================================
// RUN 3 TESTS: 2.5D Cinema Camera Director (Top-Down, Low-Angle, Orbit360, Pitch, Roll, Script Cues)
// ============================================================================

test('85. RUN 3 Fix 1: Supports full 2.5D cameraAngle presets, shot.camera, cameraKeyframes[], corner-safe roll padding, ground compression, and pan clamping', () => {
  const width = 1080;
  const height = 1920;

  const topBirdShot: BlueprintShotSpec = {
    narration: 'Drone view overlooking the golden courtyard.',
    cameraAngle: 'top_bird_eye',
    cameraMove: 'pan_right',
    characters: [{ id: 'hero', name: 'Hero', x: 0.5, y: 0.72, role: 'educator' }],
  };
  const topFrame = computeCinematicCameraFrame({
    width,
    height,
    shot: topBirdShot,
    sceneProgress: 0.5,
    pulse: 0.2,
    globalSec: 1.0,
  });
  assert.equal(topFrame.cameraAngle, 'top_bird_eye');
  assert.ok(topFrame.pitchDeg >= 35, `Expected positive downward pitchDeg for top_bird_eye, got ${topFrame.pitchDeg}`);
  assert.ok(topFrame.horizonShiftPx < -50, `Expected horizon to shift upward on top_bird_eye, got ${topFrame.horizonShiftPx}`);
  assert.ok(topFrame.groundScaleY < 0.9, `Expected foreshortened groundScaleY < 0.9, got ${topFrame.groundScaleY}`);
  assert.equal(topFrame.skyParallaxFactor, 0.25);
  assert.equal(topFrame.midParallaxFactor, 0.55);
  assert.equal(topFrame.fgParallaxFactor, 1.0);

  const lowHeroShot: BlueprintShotSpec = {
    narration: 'Hero rises toward victory.',
    cameraAngle: 'low_angle_hero',
    characters: [{ id: 'hero', name: 'Hero', x: 0.5, y: 0.72, role: 'educator' }],
  };
  const lowFrame = computeCinematicCameraFrame({
    width,
    height,
    shot: lowHeroShot,
    sceneProgress: 0.5,
    pulse: 0.2,
    globalSec: 1.0,
  });
  assert.equal(lowFrame.cameraAngle, 'low_angle_hero');
  assert.ok(lowFrame.pitchDeg <= -20, `Expected upward pitchDeg <= -20 for low_angle_hero, got ${lowFrame.pitchDeg}`);
  assert.ok(lowFrame.horizonShiftPx > 40, `Expected horizon to drop for low_angle_hero, got ${lowFrame.horizonShiftPx}`);
  assert.ok(lowFrame.groundScaleY > 1.02, `Expected expanded groundScaleY > 1.02, got ${lowFrame.groundScaleY}`);

  const dutchShot: BlueprintShotSpec = {
    narration: 'Dramatic tension strikes suddenly!',
    cameraAngle: 'dutch_tilt',
    rollDeg: 18,
  };
  const dutchFrame = computeCinematicCameraFrame({
    width,
    height,
    shot: dutchShot,
    sceneProgress: 0.5,
    pulse: 0.1,
    globalSec: 1.2,
  });
  assert.equal(dutchFrame.cameraAngle, 'dutch_tilt');
  assert.equal(dutchFrame.rollDeg, 18);
  const rad = (18 * Math.PI) / 180;
  const requiredMinPad = Math.cos(rad) + (height / width) * Math.sin(rad);
  assert.ok(
    dutchFrame.bgScale >= requiredMinPad - 0.005,
    `Expected bgScale (${dutchFrame.bgScale}) >= diagonal corner pad (${requiredMinPad.toFixed(3)}) so 9:16 rotated background never leaves black corners`,
  );

  // Nested `shot.camera` + `fromOrbitDeg -> toOrbitDeg` + `cameraKeyframes[]`
  const orbitShot: BlueprintShotSpec = {
    narration: 'Camera orbits full 360 around the warrior.',
    camera: {
      cameraAngle: 'orbit360',
      fromOrbitDeg: 0,
      toOrbitDeg: 360,
      targetX: 52,
      targetY: 64,
      pitchDeg: 12,
      rollDeg: -6,
    },
    characters: [{ id: 'warrior', name: 'Warrior', x: 0.2, y: 0.72, role: 'educator' }],
  };
  const orbitMid = computeCinematicCameraFrame({
    width,
    height,
    shot: orbitShot,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 2.0,
  });
  assert.equal(orbitMid.cameraAngle, 'orbit360');
  assert.ok(Math.abs(orbitMid.orbitDeg - 180) < 12, `Expected mid-orbit near 180°, got ${orbitMid.orbitDeg}`);
  assert.equal(orbitMid.pitchDeg, 12);
  assert.equal(orbitMid.rollDeg, -6);
  // Check subject-safe pan clamping keeps far-left character inside safe frame [14%..86%]
  const screenXNorm = (0.2 * width * orbitMid.stageScale + orbitMid.offsetX) / width;
  assert.ok(
    screenXNorm >= 0.13 && screenXNorm <= 0.87,
    `Expected subject screenXNorm (${screenXNorm.toFixed(3)}) clamped inside [0.14..0.86]`,
  );

  // Aliases normalize cleanly
  assert.equal(normalizeCameraAngleAlias("bird's eye"), 'top_bird_eye');
  assert.equal(normalizeCameraAngleAlias('orbit_360'), 'orbit360');
  assert.equal(normalizeCameraAngleAlias('eye_level'), 'eye_level');
});

test('86. RUN 3 Fix 2: orbit360 seamlessly switches multi-view entity views (front -> side -> back -> mirrored side -> front) while preserving 35° orbit framing', () => {
  const heroEntity = {
    facing: 'front' as const,
    views: {
      front: [{ id: 'f_torso', kind: 'rect' as const, partRole: 'torso' as const, x: -20, y: -30, w: 40, h: 60, fill: '#F97316' }],
      side: [{ id: 's_torso', kind: 'rect' as const, partRole: 'torso' as const, x: -12, y: -30, w: 24, h: 60, fill: '#F97316' }],
      back: [{ id: 'b_torso', kind: 'rect' as const, partRole: 'torso' as const, x: -20, y: -30, w: 40, h: 60, fill: '#EA580C' }],
    },
  };

  const at0 = resolveEntityMultiViewShapes(heroEntity, { cameraOrbitDeg: 0 });
  assert.equal(at0.activeViewKey, 'front');
  assert.equal(at0.viewMirrorFlipX, 1);

  const at90 = resolveEntityMultiViewShapes(heroEntity, { cameraOrbitDeg: 90 });
  assert.equal(at90.activeViewKey, 'side');
  assert.equal(at90.viewMirrorFlipX, 1);

  const at180 = resolveEntityMultiViewShapes(heroEntity, { cameraOrbitDeg: 180 });
  assert.equal(at180.activeViewKey, 'back');

  const at270 = resolveEntityMultiViewShapes(heroEntity, { cameraOrbitDeg: 270 });
  assert.equal(at270.activeViewKey, 'side');
  assert.equal(at270.viewMirrorFlipX, -1);

  const at360 = resolveEntityMultiViewShapes(heroEntity, { cameraOrbitDeg: 360 });
  assert.equal(at360.activeViewKey, 'front');

  const turnAt180 = computeCharacterTurnTransform({
    pose: 'standing',
    facing: 'front',
    cameraOrbitDeg: 180,
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(turnAt180.isBackView, true);

  const turnAt35 = computeCharacterTurnTransform({
    pose: 'standing',
    facing: 'front',
    cameraOrbitDeg: 35,
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.ok(Math.abs(turnAt35.signedBodyYawDeg) <= 75);
});

test('87. RUN 3 Fix 3: Hindi and English script camera cues auto-direct 2.5D angles and localScriptBlueprintCompiler preserves them', () => {
  assert.equal(inferCameraPresetFromScriptCue('ड्रोन शॉट में ऊपर से पूरा मैदान दिखता है।')?.cameraAngle, 'top_bird_eye');
  assert.equal(inferCameraPresetFromScriptCue('कैमरा नायक के चारों ओर घूमकर शक्ति दिखाता है।')?.cameraAngle, 'orbit360');
  assert.equal(inferCameraPresetFromScriptCue('नीचे से भव्य दृश्य में विजेता खड़ा है।')?.cameraAngle, 'low_angle_hero');
  assert.equal(inferCameraPresetFromScriptCue('अचानक तिरछा एंगल संकट दिखाता है।')?.cameraAngle, 'dutch_tilt');
  assert.equal(inferCameraPresetFromScriptCue("Wide bird's eye aerial sweep over rooftops")?.cameraAngle, 'top_bird_eye');
  assert.equal(inferCameraPresetFromScriptCue('Dynamic high angle overview of traffic')?.cameraAngle, 'high_angle');

  const compiled = compileScriptToV5BlueprintJson({
    script:
      'ड्रोन शॉट में ऊपर से पूरा मैदान चमक रहा है। तभी कैमरा नायक के चारों ओर घूमकर उसकी जीत दिखाता है।',
    brand: DEFAULT_BRAND_PROFILE,
    config: DEFAULT_PRO_BLUEPRINT_CONFIG,
    aspectRatio: '9:16',
  });
  const angles = compiled.storyboard.scenes.map((s) => s.customAnim?.blueprintShot?.cameraAngle);
  assert.ok(angles.includes('top_bird_eye'), `Expected compiled script to preserve top_bird_eye, got ${JSON.stringify(angles)}`);
  assert.ok(angles.includes('orbit360'), `Expected compiled script to preserve orbit360, got ${JSON.stringify(angles)}`);
});

// ============================================================================
// RUN 7 Polish Tests (11 Engine & Scene Fixes)
// ============================================================================

const run7BaseDriver = {
  mouthOpenness: 0,
  viseme: 'rest' as const,
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0,
  gestureBoost: 0,
  impactBoost: 0,
  customOverlayDraws: [],
};

const run7ScenePalette = {
  primaryBg: '#0F172A',
  secondaryBg: '#1E293B',
  accentColor: '#F59E0B',
  metallicAccent: '#FDE68A',
};

function createRun7RecordingMockCtx() {
  const noop = () => {};
  const gradStops: Array<{ offset: number; color: string }> = [];
  const radialGradCalls: Array<{
    x0: number;
    y0: number;
    r0: number;
    x1: number;
    y1: number;
    r1: number;
    stops: Array<{ offset: number; color: string }>;
  }> = [];
  const moveTos: Array<{ x: number; y: number }> = [];
  const lineTos: Array<{ x: number; y: number }> = [];
  const arcs: Array<{ x: number; y: number; r: number }> = [];
  const ellipses: Array<{ x: number; y: number; rx: number; ry: number; fillStyle: unknown }> = [];
  const fills: unknown[] = [];
  const fillTexts: Array<{ text: string; x: number; y: number }> = [];
  const rotates: number[] = [];
  let clipCount = 0;

  const ctxObj = {
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    setTransform: noop,
    save: noop,
    restore: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: (x: number, y: number) => {
      moveTos.push({ x, y });
    },
    lineTo: (x: number, y: number) => {
      lineTos.push({ x, y });
    },
    arc: (x: number, y: number, r: number) => {
      arcs.push({ x, y, r });
    },
    arcTo: noop,
    ellipse: (x: number, y: number, rx: number, ry: number) => {
      ellipses.push({ x, y, rx, ry, fillStyle: ctxObj.fillStyle });
    },
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    fill: () => {
      fills.push(ctxObj.fillStyle);
    },
    stroke: noop,
    clip: () => {
      clipCount++;
    },
    translate: noop,
    scale: noop,
    rotate: (rad: number) => {
      rotates.push(rad);
    },
    transform: noop,
    fillText: (text: string, x: number, y: number) => {
      fillTexts.push({ text: String(text), x, y });
    },
    strokeText: noop,
    measureText: (t: string) => ({ width: t.length * 9 }),
    createLinearGradient: () => ({
      addColorStop: (offset: number, color: string) => {
        gradStops.push({ offset, color });
      },
    }),
    createRadialGradient: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) => {
      const stops: Array<{ offset: number; color: string }> = [];
      radialGradCalls.push({ x0, y0, r0, x1, y1, r1, stops });
      return {
        addColorStop: (offset: number, color: string) => {
          stops.push({ offset, color });
          gradStops.push({ offset, color });
        },
      };
    },
    setLineDash: noop,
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
    textAlign: 'center',
    textBaseline: 'middle',
  };

  return {
    ctx: ctxObj as unknown as CanvasRenderingContext2D,
    getClipCount: () => clipCount,
    gradStops,
    radialGradCalls,
    moveTos,
    lineTos,
    arcs,
    ellipses,
    fills,
    fillTexts,
    rotates,
  };
}

test('88. RUN 7 Fix 1: Facing left/right activates natural 3/4 profile while keeping BOTH eyes cleanly visible inside face bounds', () => {
  const rightFacing = computeCharacterTurnTransform({
    pose: 'standing',
    facing: 'right',
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(rightFacing.isSideProfile, false);
  assert.equal(rightFacing.isThreeQuarterFacing, true);
  assert.equal(rightFacing.hideFarEye, false);
  assert.ok(Math.abs(rightFacing.foreshortenX - 0.94) < 0.005, `Expected natural 3/4 foreshortenX 0.94, got ${rightFacing.foreshortenX}`);
  assert.ok(Math.abs(rightFacing.yawCosLocal - 0.96) < 0.005, `Expected natural 3/4 yawCosLocal 0.96, got ${rightFacing.yawCosLocal}`);
  assert.equal(rightFacing.flipX, 1);

  const leftFacing = computeCharacterTurnTransform({
    pose: 'standing',
    facing: 'left',
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(leftFacing.isSideProfile, false);
  assert.equal(leftFacing.isThreeQuarterFacing, true);
  assert.equal(leftFacing.hideFarEye, false);
  assert.equal(leftFacing.flipX, -1);

  // Explicit `pose: "front_view"` opts out back into front orientation
  const frontOptOut = computeCharacterTurnTransform({
    pose: 'front_view' as unknown as 'standing',
    facing: 'right',
    sceneProgress: 0.5,
    globalSec: 1.0,
  });
  assert.equal(frontOptOut.isSideProfile, false);
  assert.equal(frontOptOut.hideFarEye, false);

  // Render full character in front vs facing="right" vs facing="left" and verify BOTH eyes stay visible
  const renderEyeScleraCount = (facing: 'front' | 'right' | 'left') => {
    const rec = createRun7RecordingMockCtx();
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width: 1280,
      height: 720,
      shot: {
        narration: '',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            id: 'hero',
            name: 'Hero',
            role: 'educator',
            style: 'illustrated',
            pose: 'standing',
            facing,
            x: 0.5,
            y: 0.76,
          },
        ],
      },
      sceneProgress: 0.5,
      localSec: 1.0,
      globalSec: 1.0,
      ...run7ScenePalette,
      driverState: run7BaseDriver,
    });
    return rec.fills.filter((f) => String(f).toUpperCase() === '#FAF9F6').length;
  };
  const frontSclera = renderEyeScleraCount('front');
  const rightSclera = renderEyeScleraCount('right');
  const leftSclera = renderEyeScleraCount('left');
  assert.ok(frontSclera >= 2, `Expected front view to draw >= 2 sclera fills, got ${frontSclera}`);
  assert.ok(rightSclera >= 2, `Expected right-facing view to keep both eye sclera fills visible, got ${rightSclera}`);
  assert.ok(leftSclera >= 2, `Expected left-facing view to keep both eye sclera fills visible, got ${leftSclera}`);
});

test('89. RUN 7 Fix 2: Seated leg bend & vehicle wall clipping mount riders cleanly inside chariot/car chassis', () => {
  const carClip = computeSeatedVehicleChassisClipY({
    vehiclePy: 520,
    vehiclePropSize: 180,
    vehicleScale: 1.0,
    vehicleIsLargeGround: true,
    vehicleKind: 'car',
    riderFootY: 500,
    charScale: 1.0,
  });
  assert.equal(carClip.tuckLegsInChassis, true);
  assert.equal(carClip.suppressChair, true);
  assert.ok(carClip.chassisClipBottomY > carClip.seatTopY);

  const chariotLayers = computeChariotRiderLayerPlan({
    riderZ: 10,
    seatTopY: carClip.seatTopY,
    vehiclePy: 520,
    chassisClipBottomY: carClip.chassisClipBottomY,
  });
  assert.ok(chariotLayers.backrestBehindZ < chariotLayers.riderZ);
  assert.ok(chariotLayers.sidePanelFrontZ > chariotLayers.riderZ);
  assert.ok(chariotLayers.sidePanelBottomY > chariotLayers.sidePanelTopY);

  const rec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          id: 'chariot',
          propId: 'chariot',
          type: 'car',
          label: 'Royal Chariot',
          x: 0.5,
          y: 0.74,
          scale: 1.1,
        },
      ],
      characters: [
        {
          id: 'driver',
          name: 'Driver',
          role: 'educator',
          style: 'illustrated',
          pose: 'seated',
          action: 'driving',
          facing: 'right',
          x: 0.5,
          y: 0.68,
        },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.2,
    globalSec: 1.2,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(rec.getClipCount() >= 1, `Expected seated driving rider to trigger canvas chassis clip, got ${rec.getClipCount()}`);
});

test('90. RUN 7 Fix 3: Strict exclusive views on custom props & entities suppress base customShapes when views.front/side is authored', () => {
  const baseLegacy: BlueprintCustomShape[] = [
    { kind: 'rect', partRole: 'torso', x: 0, y: 0, w: 60, h: 60, fill: '#DC2626' },
  ];
  const propWithExclusiveViews = {
    customShapes: baseLegacy,
    facing: 'front' as const,
    views: {
      front: [{ kind: 'rect' as const, partRole: 'torso' as const, x: 0, y: 0, w: 40, h: 50, fill: '#2563EB' }],
      side: [{ kind: 'rect' as const, partRole: 'torso' as const, x: 0, y: 0, w: 22, h: 50, fill: '#16A34A' }],
      back: [{ kind: 'rect' as const, partRole: 'torso' as const, x: 0, y: 0, w: 40, h: 50, fill: '#9333EA' }],
    },
  };

  for (const angle of [0, 90, 180, 270] as const) {
    const res = resolveEntityMultiViewShapes(propWithExclusiveViews, { cameraOrbitDeg: angle });
    assert.ok(res.shapes && res.shapes.length === 1);
    assert.ok(
      !res.shapes.some((s) => s.fill === '#DC2626'),
      `Legacy base customShapes must stay strictly suppressed at orbit ${angle}° when explicit views are authored`,
    );
  }

  // Missing `views.back` falls back to `views.front`, never mixing in `customShapes`
  const frontOnlyViews = {
    customShapes: baseLegacy,
    facing: 'back' as const,
    views: {
      front: propWithExclusiveViews.views.front,
    },
  };
  const backRes = resolveEntityMultiViewShapes(frontOnlyViews, { isBackView: true });
  assert.equal(backRes.activeViewKey, 'front');
  assert.ok(!backRes.shapes?.some((s) => s.fill === '#DC2626'));

  // Narrow head-only `views.back` patch (without `views.front`/`views.side`) STILL merges with torso base `customShapes`
  const headOnlyPatchEntity = {
    customShapes: [
      { kind: 'rect' as const, partRole: 'torso' as const, x: 0, y: 10, w: 30, h: 50, fill: '#0284C7' },
      { kind: 'circle' as const, partRole: 'head' as const, cx: 0, cy: -30, r: 16, fill: '#F1C29B' },
    ],
    facing: 'back' as const,
    views: {
      back: [{ kind: 'circle' as const, partRole: 'hair' as const, cx: 0, cy: -32, r: 17, fill: '#0F172A' }],
    },
  };
  const mergedBack = resolveEntityMultiViewShapes(headOnlyPatchEntity, { isBackView: true });
  assert.equal(mergedBack.activeViewKey, 'back');
  assert.ok(mergedBack.shapes?.some((s) => s.fill === '#0284C7'));
  assert.ok(mergedBack.shapes?.some((s) => s.fill === '#0F172A'));
});

test('91. RUN 7 Fix 4: Bow-to-hand lock & animated bowstring arrow nocking align arrow directly onto flexed bowstring', () => {
  const recIdle = createRun7RecordingMockCtx();
  drawCustomHeldProp(recIdle.ctx, {
    heldProp: 'bow',
    hx: 100,
    hy: 120,
    accentColor: '#F59E0B',
    globalSec: 0,
    action: 'idle',
    pulse: 0,
  });

  const recAim = createRun7RecordingMockCtx();
  drawCustomHeldProp(recAim.ctx, {
    heldProp: 'bow',
    hx: 100,
    hy: 120,
    accentColor: '#F59E0B',
    globalSec: 0.35,
    action: 'action_pose',
    pulse: 1,
  });

  // In bow draw: bowstring hits (nockX, 0) and nocked arrow shaft starts right at (nockX, 0)
  const idleZeroY = recIdle.lineTos.filter((pt) => Math.abs(pt.y) < 0.001);
  const aimZeroY = recAim.lineTos.filter((pt) => Math.abs(pt.y) < 0.001);
  assert.ok(idleZeroY.length >= 2, 'Expected nock + arrow line points at y=0');
  assert.ok(aimZeroY.length >= 2, 'Expected aiming nock + arrow line points at y=0');
  // Aiming pulls nock farther negative X than idle
  assert.ok(
    aimZeroY[0].x < idleZeroY[0].x,
    `Expected aiming bowstring pull farther negative X (${aimZeroY[0].x} < ${idleZeroY[0].x})`,
  );

  // Full scene with attached custom bow prop attached to hand socket renders cleanly
  const sceneRec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: sceneRec.ctx,
    width: 1280,
    height: 720,
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'archer',
          name: 'Archer',
          role: 'educator',
          style: 'illustrated',
          pose: 'standing',
          facing: 'right',
          action: 'action_pose',
          x: 0.45,
          y: 0.76,
        },
      ],
      props: [
        {
          id: 'dhanush',
          type: 'bow' as unknown as 'trophy',
          attachTo: { characterId: 'archer', socket: 'rightHandSocket' },
          customShapes: [
            { kind: 'rect', x: 0, y: 0, w: 8, h: 90, fill: '#B45309' },
          ],
        },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(sceneRec.ellipses.length > 0 || sceneRec.arcs.length > 0);
});

test('92. RUN 7 Fix 5: Swimming waterline & head buoyancy keep chin/face dry above wave crests', () => {
  const calmWater = computeBuoyantWaterlineY({
    charFootY: 580,
    finalCharScale: 1.0,
    headTopUnitsFromFoot: 155,
    ageHeightScale: 1.0,
    isSwimming: true,
    waveAmpPx: 3,
  });
  const headTopCalm = calmWater.charFootY - 155;
  assert.ok(
    calmWater.waterlineY - headTopCalm >= 49,
    `Expected buoyant dry headroom >= 49px above head top, got ${calmWater.waterlineY - headTopCalm}`,
  );

  // Even under strong wave amplitude inside a narrow river water band, waterline honors minKeepDry + waveAmpPx * 1.35
  const choppyWater = computeBuoyantWaterlineY({
    charFootY: 500,
    finalCharScale: 0.95,
    headTopUnitsFromFoot: 150,
    ageHeightScale: 1.0,
    isSwimming: true,
    waveAmpPx: 11,
    minWaterBandTopY: 460,
    maxWaterBandBottomY: 620,
  });
  const headTopChoppy = choppyWater.charFootY - 150 * 0.95;
  assert.ok(choppyWater.waterlineY >= 460 && choppyWater.waterlineY <= 620);
  assert.ok(
    choppyWater.waterlineY - headTopChoppy >= 60,
    `Expected choppy swim dry headroom >= 60px, got ${choppyWater.waterlineY - headTopChoppy}`,
  );

  // Full scene render of `action: "swimming"` clips submerged body cleanly at waterline
  const rec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      background: 'nature_hills',
      characters: [
        {
          id: 'swimmer',
          name: 'Swimmer',
          role: 'seeker',
          style: 'illustrated',
          action: 'swimming',
          inWater: true,
          x: 0.5,
          y: 0.72,
        },
      ],
    },
    sceneProgress: 0.4,
    localSec: 1.5,
    globalSec: 1.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(rec.getClipCount() >= 1, 'Expected swimming character to trigger waterline submersion clip');
});

test('93. RUN 7 Fix 6: Foot-slide lock ties walking/running gait phase proportionally to horizontal displacement', () => {
  // Moving walk: stride phase depends on `travelDisplacementPx`, NOT drifting arbitrarily with `globalSec`
  const pA = computeDistanceLockedStridePhaseRad({
    globalSec: 0.5,
    isRunning: false,
    isWalking: true,
    effectiveScale: 1.0,
    travelDisplacementPx: 114,
  });
  const pB = computeDistanceLockedStridePhaseRad({
    globalSec: 4.5,
    isRunning: false,
    isWalking: true,
    effectiveScale: 1.0,
    travelDisplacementPx: 114,
  });
  assert.equal(pA, pB);
  assert.ok(Math.abs(pA - 3 * Math.PI) < 0.001, `Expected 114px / 38px * PI == 3*PI, got ${pA}`);

  // Increasing distance advances phase linearly
  const pFurther = computeDistanceLockedStridePhaseRad({
    globalSec: 4.5,
    isRunning: false,
    isWalking: true,
    effectiveScale: 1.0,
    travelDisplacementPx: 152,
  });
  assert.ok(Math.abs(pFurther - 4 * Math.PI) < 0.001);

  // Stationary in-place walk (`startX === currentX`) gracefully uses time-based stepping
  const pIdle1 = computeDistanceLockedStridePhaseRad({
    globalSec: 1.0,
    isRunning: false,
    isWalking: true,
    effectiveScale: 1.0,
    startX: 300,
    currentX: 300,
  });
  const pIdle2 = computeDistanceLockedStridePhaseRad({
    globalSec: 2.0,
    isRunning: false,
    isWalking: true,
    effectiveScale: 1.0,
    startX: 300,
    currentX: 300,
  });
  assert.ok(pIdle2 > pIdle1);
});

test('94. RUN 7 Fix 7: Wheel spoke rotation clamps to nearest parent wheel axle and clips strictly within rim radius', () => {
  assert.equal(isSpokePartRole('spokes'), true);
  assert.equal(isSpokePartRole('wheel_spokes'), true);
  assert.equal(isSpokePartRole('spoke'), true);
  assert.equal(isSpokePartRole('torso'), false);

  const hub = resolveNearestWheelHubForSpoke({
    spokeBounds: { minX: -54, maxX: -24, minY: 6, maxY: 36 }, // center (-39, 21) near front wheel (-40, 20)
    wheelHubs: [
      { cx: -40, cy: 20, radius: 18 },
      { cx: 40, cy: 20, radius: 18 },
    ],
  });
  assert.ok(hub);
  assert.equal(hub.cx, -40);
  assert.equal(hub.cy, 20);
  assert.equal(hub.radius, 18);

  const orphan = resolveNearestWheelHubForSpoke({
    spokeBounds: { minX: 400, maxX: 420, minY: 400, maxY: 420 },
    wheelHubs: [{ cx: 0, cy: 0, radius: 18 }],
  });
  assert.equal(orphan, null);

  // Full render of moving custom cart prop with separate wheel + spokes activates hub-clamped circular clip & spoke spin
  const rec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      props: [
        {
          id: 'cart',
          type: 'car',
          fromX: 0.2,
          toX: 0.8,
          y: 0.74,
          customShapes: [
            { kind: 'rect', partRole: 'torso', x: 0, y: 0, w: 120, h: 40, fill: '#B45309' },
            { kind: 'circle', partRole: 'front_wheel', cx: -40, cy: 24, r: 18, fill: '#1E293B' },
            { kind: 'rect', partRole: 'spokes', x: -39, y: 24, w: 32, h: 4, fill: '#FDE68A' },
          ],
        },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.5,
    globalSec: 1.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(rec.getClipCount() >= 1, 'Expected custom spoke chunk to invoke rim clip');
  assert.ok(rec.rotates.some((r) => Math.abs(r) > 0.05), 'Expected moving wheel/spokes to rotate');
});

test('95. RUN 7 Fix 8: Smart name-pill and speech-bubble collision avoidance clears prop labels, cards, and heads', () => {
  const pillW = 110;
  const pillH = 28;
  const headBox = { x: 585, y: 310, w: 110, h: 120 };
  const propLabelObstacle = { x: 560, y: 270, w: 160, h: 32 };
  const placedPill = { x: 585, y: 236, w: pillW, h: pillH };

  const solved = solveScreenNamePillClearOfObstacles({
    idealCenterX: 640,
    idealTopY: 272,
    pillW,
    pillH,
    minX: 20,
    maxX: 1260,
    minY: 20,
    maxY: 660,
    crowdCount: 4,
    placedPillBoxes: [placedPill],
    headBoxes: [headBox],
    cardBoxes: [propLabelObstacle],
  });

  const rectOverlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
    Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);

  const solvedBox = { x: solved.x, y: solved.y, w: pillW, h: pillH };
  assert.equal(rectOverlap(solvedBox, headBox), false);
  assert.equal(rectOverlap(solvedBox, propLabelObstacle), false);
  assert.equal(rectOverlap(solvedBox, placedPill), false);

  // Full scene with labeled prop + character pill + speech bubble renders without collision crash
  const rec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1280,
    height: 720,
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      props: [
        { id: 'altar', type: 'trophy', label: 'Sacred Lamp', x: 0.48, y: 0.65 },
      ],
      characters: [
        {
          id: 'sage',
          name: 'Acharya Ji',
          role: 'sage',
          style: 'illustrated',
          x: 0.5,
          y: 0.76,
          speechBubble: 'Watch the sacred flame!',
        },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    ...run7ScenePalette,
    driverState: {
      ...run7BaseDriver,
      mouthOpenness: 0.5,
      viseme: 'aa',
      energyPulse: 0.6,
    },
  });
  assert.ok(rec.fillTexts.some((t) => t.text.includes('Acharya Ji')));
  assert.ok(rec.fillTexts.some((t) => t.text.includes('Sacred Lamp')));
});

test('96. RUN 7 Fix 9: Organic flickering flame & volumetric multi-stop glow animate over time on diya and surfaceDeform="flame"', () => {
  const recA = createRun7RecordingMockCtx();
  drawCustomHeldProp(recA.ctx, {
    heldProp: 'diya',
    hx: 80,
    hy: 90,
    accentColor: '#F59E0B',
    globalSec: 0.0,
    pulse: 0.1,
  });
  const recB = createRun7RecordingMockCtx();
  drawCustomHeldProp(recB.ctx, {
    heldProp: 'diya',
    hx: 80,
    hy: 90,
    accentColor: '#F59E0B',
    globalSec: 0.42,
    pulse: 0.8,
  });
  assert.ok(recA.radialGradCalls.length >= 1, 'Expected diya to emit volumetric radial glow');
  assert.ok(
    recA.radialGradCalls[0].stops.some((s) => s.color.includes('254, 240, 138')),
    'Expected warm amber inner glow stop on diya halo',
  );
  // Flame tip Y animates over time
  const tipA = recA.moveTos.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('|');
  const tipB = recB.moveTos.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('|');
  assert.notEqual(tipA, tipB);

  // Scene with `surfaceDeform: "flame"` circle/ellipse emits volumetric glow gradient + animates flame shape
  const sceneFlame1 = createRun7RecordingMockCtx();
  const sceneFlame2 = createRun7RecordingMockCtx();
  const flameShot: BlueprintShotSpec = {
    narration: '',
    hideHud: true,
    hideCaption: true,
    props: [
      {
        id: 'havan',
        type: 'diya',
        x: 0.5,
        y: 0.72,
        customShapes: [
          {
            kind: 'ellipse',
            cx: 0,
            cy: -12,
            rx: 12,
            ry: 24,
            fill: '#F97316',
            surfaceDeform: 'flame',
            deformSpeed: 3.2,
            deformAmp: 1.5,
          },
        ],
      },
    ],
  };
  drawBlueprint2dScene({
    ctx: sceneFlame1.ctx,
    width: 1280,
    height: 720,
    shot: flameShot,
    sceneProgress: 0.2,
    localSec: 0.1,
    globalSec: 0.1,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  drawBlueprint2dScene({
    ctx: sceneFlame2.ctx,
    width: 1280,
    height: 720,
    shot: flameShot,
    sceneProgress: 0.5,
    localSec: 0.65,
    globalSec: 0.65,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(
    sceneFlame1.radialGradCalls.some((g) => g.stops.some((s) => s.color === 'rgba(254, 240, 138, 0.34)')),
    'Expected volumetric glow gradient stop behind surfaceDeform="flame" primitive',
  );
  assert.ok(sceneFlame1.moveTos.length > 0);
  assert.notDeepEqual(sceneFlame1.moveTos, sceneFlame2.moveTos);
});

test('97. RUN 7 Fix 10: Ground contact shadows use unified rgba(0, 0, 0, 0.320) daylight radial alpha in helper & scene engine', () => {
  const rec = createRun7RecordingMockCtx();
  drawStudioGroundContactShadow(rec.ctx, {
    x: 640,
    footY: 540,
    radiusX: 48,
    radiusY: 14,
    opacityMultiplier: 1,
    altitudeRatio: 0,
    isDaylight: true,
  });
  assert.ok(
    rec.gradStops.some((s) => s.offset === 0 && s.color === 'rgba(0, 0, 0, 0.320)'),
    `Expected daylight contact shadow stop rgba(0, 0, 0, 0.320), got ${JSON.stringify(rec.gradStops)}`,
  );

  // Verify daylight full scene grounded character shadow ALSO emits 0.320 stop (not clipped/double-stacked 0.294)
  const sceneRec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: sceneRec.ctx,
    width: 1280,
    height: 720,
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      background: 'nature_garden',
      characters: [
        { id: 'c1', name: 'Rohan', role: 'student', style: 'illustrated', x: 0.5, y: 0.78 },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(
    sceneRec.gradStops.some((s) => s.offset === 0 && s.color === 'rgba(0, 0, 0, 0.320)'),
    'Expected full scene daylight character ground contact shadow to use peak alpha rgba(0, 0, 0, 0.320)',
  );
});

test('98. RUN 7 Fix 11: Multi-row crowd depth staggers >= 8 characters across clean rows and spreads slots across 0.06..0.94', () => {
  // 7 characters stay uncrowded (`scaleMult === 1.0`, `rowFootYOffsetPx === 0`)
  const mod7 = computeCrowdCharacterScaleAndLayoutMod({
    totalGrounded: 7,
    crowdSlotIndex: 3,
    isHeroOrSpeaker: false,
    isPortrait: false,
    height: 1080,
  });
  assert.equal(mod7.scaleMult, 1.0);
  assert.equal(mod7.rowFootYOffsetPx, 0);

  // 8 characters immediately trigger multi-row crowd depth & compact scaling
  const mod8Row0 = computeCrowdCharacterScaleAndLayoutMod({
    totalGrounded: 8,
    crowdSlotIndex: 0,
    isHeroOrSpeaker: false,
    isPortrait: false,
    height: 1080,
  });
  const mod8Row1 = computeCrowdCharacterScaleAndLayoutMod({
    totalGrounded: 8,
    crowdSlotIndex: 1,
    isHeroOrSpeaker: false,
    isPortrait: false,
    height: 1080,
  });
  assert.ok(mod8Row0.scaleMult < 1.0 && mod8Row1.scaleMult < mod8Row0.scaleMult);
  assert.equal(mod8Row0.rowFootYOffsetPx, 0);
  assert.ok(mod8Row1.rowFootYOffsetPx < 0, `Expected row 1 rear stagger < 0px at 8 chars, got ${mod8Row1.rowFootYOffsetPx}`);

  // Slot distribution distributes 8 crowded anchors cleanly across stage width [40..1240]
  const slots8 = distributeDenseCrowdHorizontalSlots({
    anchors: Array.from({ length: 8 }, () => ({ cx: 640 })),
    minX: 40,
    maxX: 1240,
  });
  assert.equal(slots8.length, 8);
  assert.ok(slots8[slots8.length - 1] - slots8[0] > 900);

  // Blueprint contract sanitizer expands overlapping 8-char crowd across 0.06..0.94
  const crowdDoc = {
    title: 'Eight Person Crowd',
    caption: 'Eight people gathered together.',
    visual: 'Wide crowd scene.',
    preset: 'educational_explainer',
    accent_keyword: 'crowd',
    brand_name: 'Studio',
    aspectRatio: '9:16',
    scenes: [
      {
        index: 0,
        narration: 'Eight people gathered together.',
        durationSec: 5,
        customAnim: {
          engine: 'blueprint_2d',
          blueprintShot: {
            narration: 'Eight people gathered together.',
            characters: Array.from({ length: 8 }, (_, idx) => ({
              id: `crowd_${idx}`,
              name: `Guest ${idx + 1}`,
              role: 'seeker' as const,
              x: 0.5,
              y: 0.8,
            })),
          },
        },
      },
    ],
  } as unknown as NormalizedStoryboardDoc;
  const sanitized = sanitizeAndNormalizeBlueprint(crowdDoc, {
    aspectRatio: '9:16',
    forceRun: true,
  });
  const outChars = sanitized.normalized.scenes[0].customAnim?.blueprintShot?.characters ?? [];
  assert.equal(outChars.length, 8);
  const xs = outChars.map((c) => c.x ?? 0).sort((a, b) => a - b);
  assert.ok(xs[0] <= 0.07, `Expected min crowd x <= 0.07, got ${xs[0]}`);
  assert.ok(xs[xs.length - 1] >= 0.93, `Expected max crowd x >= 0.93, got ${xs[xs.length - 1]}`);
});

test('99. Global Footer Handle Pill (@omniflowstudio) locks strictly inside bottom safe-zone across preview scales and 9:16, 4:5, 16:9', () => {
  // 1) Scaled 0.5x preview canvas (540x960 raw pixels representing 1080x1920 logical space):
  // drawPill must NOT clamp bottom pills up into mid-canvas (~910px) using raw canvas height.
  const scaledFillTexts: Array<{ text: string; x: number; y: number }> = [];
  const noop = () => {};
  const scaledCtx = {
    canvas: { width: 540, height: 960 },
    getTransform: () => ({ a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0 }),
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arcTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    translate: noop,
    scale: noop,
    measureText: (t: string) => ({ width: t.length * 14 }),
    fillText: (text: string, x: number, y: number) => {
      scaledFillTexts.push({ text: String(text), x, y });
    },
    strokeText: noop,
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetY: 0,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '26px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  } as unknown as CanvasRenderingContext2D;

  drawPill(scaledCtx, {
    text: '@omniflowstudio',
    centerX: 540,
    centerY: 1850,
    font: '700 26px sans-serif',
    textColor: '#FFFFFF',
    bgColor: '#0F172A',
    padX: 24,
    padY: 10,
    frameWidth: 1080,
    frameHeight: 1920,
  });
  const handleDraw = scaledFillTexts.find((f) => f.text === '@omniflowstudio');
  assert.ok(handleDraw, 'Expected @omniflowstudio pill text to be drawn');
  assert.ok(
    handleDraw.y >= 1760,
    `Expected @omniflowstudio pill on 0.5x preview canvas to remain near bottom safe-zone (>=1760), got y=${handleDraw.y}`,
  );

  // 2) Full drawBrowserMotionFrame across 9:16, 4:5, and 16:9 with 0.5x preview transform must keep @omniflowstudio >= 88.5% height
  const formats: Array<{ w: number; h: number }> = [
    { w: 1080, h: 1920 },
    { w: 1080, h: 1350 },
    { w: 1920, h: 1080 },
  ];
  for (const fmt of formats) {
    const texts: Array<{ text: string; x: number; y: number }> = [];
    const gradStub = { addColorStop: noop };
    const ctxStub = {
      canvas: { width: Math.round(fmt.w * 0.5), height: Math.round(fmt.h * 0.5) },
      getTransform: () => ({ a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0 }),
      setTransform: noop,
      save: noop,
      restore: noop,
      clearRect: noop,
      fillRect: noop,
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
      fill: noop,
      stroke: noop,
      clip: noop,
      translate: noop,
      scale: noop,
      rotate: noop,
      transform: noop,
      fillText: (text: string, x: number, y: number) => {
        texts.push({ text: String(text), x, y });
      },
      strokeText: noop,
      measureText: (t: string) => ({ width: t.length * 10 }),
      createLinearGradient: () => gradStub,
      createRadialGradient: () => gradStub,
      setLineDash: noop,
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      filter: 'none',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '16px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
    };

    drawBrowserMotionFrame({
      ctx: ctxStub as unknown as CanvasRenderingContext2D,
      width: fmt.w,
      height: fmt.h,
      timeSec: 1.5,
      totalDurationSec: 4,
      scenes: [
        {
          index: 0,
          startSec: 0,
          endSec: 4,
          durationSec: 4,
          context: 'generic' as never,
          transitionKind: 'cut' as never,
          cleanKicker: '',
          cleanCaption: 'Footer pill positioning check',
          cleanNarration: 'Footer pill positioning check',
          words: [{ text: 'Footer', startNorm: 0.05, endNorm: 0.4 }],
          scene: {
            scene_type: 'cosmic_hook',
            camera_move: 'zoom_in',
            duration_sec: 4,
            durationSec: 4,
            kicker: '',
            title: '',
            caption: 'Footer pill positioning check',
            narration: 'Footer pill positioning check',
            elevenlabs_script: 'Footer pill positioning check',
            houses: [],
            slices: [],
            accent_keyword: 'wealth',
            visual: 'Studio test',
            customAnim: {
              blueprintShot: {
                narration: 'Footer pill positioning check',
                footerHandleConfig: { show: true, x: 0.5, y: 0.45 }, // Attempted mid-canvas Y must clamp strictly into bottom safe-zone!
              },
            },
          },
        },
      ],
      theme: BROWSER_MOTION_THEMES[0].id,
      brand: {
        brandName: 'OmniFlow',
        websiteCta: '@omniflowstudio',
        visualPreset: 'storytelling',
        placementMode: 'always_on',
      } as never,
      enableOutro: false,
      logoImage: null,
      globalBgImage: null,
      sceneImages: new Map(),
    });

    const footerDraw = texts.find((t) => t.text === '@omniflowstudio');
    assert.ok(footerDraw, `Expected @omniflowstudio rendered for ${fmt.w}x${fmt.h}`);
    assert.ok(
      footerDraw.y >= fmt.h * 0.88,
      `Expected @omniflowstudio strictly inside bottom safe-zone (>=${Math.round(fmt.h * 0.88)}) for ${fmt.w}x${fmt.h}, got y=${footerDraw.y}`,
    );
  }
});

test('100. Arm shoulder socket overlap & elbow angle clamping keep explaining, throwing, walking, dynamic, and turning poses intact', () => {
  // Acute folded arm coords must clamp forearm >= 28 deg away from upper arm and keep segment lengths bounded
  const folded = clampArmJointCoords(14, -27, 44, -27, 15, -27);
  const bx = 14 - folded.ex;
  const by = -27 - folded.ey;
  const fx = folded.hx - folded.ex;
  const fy = folded.hy - folded.ey;
  const bLen = Math.hypot(bx, by);
  const fLen = Math.hypot(fx, fy);
  const cosAngle = (bx * fx + by * fy) / (bLen * fLen);
  const angleDeg = (Math.acos(Math.max(-1, Math.min(1, cosAngle))) * 180) / Math.PI;
  assert.ok(angleDeg >= 27.5, `Expected clamped interior elbow angle >= 28 deg, got ${angleDeg.toFixed(1)}`);
  assert.ok(bLen >= 14 && bLen <= 34, `Expected clamped upper-arm length in [14,34], got ${bLen}`);
  assert.ok(fLen >= 13 && fLen <= 34, `Expected clamped forearm length in [13,34], got ${fLen}`);

  // Detached extreme reach coords must also clamp smoothly
  const stretched = clampArmJointCoords(-14, -27, -95, -80, -180, -120);
  assert.ok(Math.hypot(stretched.ex - -14, stretched.ey - -27) <= 34.01);
  assert.ok(Math.hypot(stretched.hx - stretched.ex, stretched.hy - stretched.ey) <= 34.01);

  // Full scene render of all reported arm action poses succeeds cleanly with zero errors
  const actionConfigs: Array<{
    name: string;
    pose: 'standing' | 'dynamic';
    action: 'explaining' | 'throwing' | 'walking' | 'dynamic' | 'turning';
  }> = [
    { name: 'explaining', pose: 'standing', action: 'explaining' },
    { name: 'throwing', pose: 'dynamic', action: 'throwing' },
    { name: 'walking', pose: 'standing', action: 'walking' },
    { name: 'dynamic', pose: 'dynamic', action: 'dynamic' },
    { name: 'turning', pose: 'standing', action: 'turning' },
  ];
  for (const cfg of actionConfigs) {
    const rec = createRun7RecordingMockCtx();
    assert.doesNotThrow(() => {
      drawBlueprint2dScene({
        ctx: rec.ctx,
        width: 1080,
        height: 1920,
        shot: {
          narration: '',
          hideHud: true,
          hideCaption: true,
          characters: [
            {
              id: `char_${cfg.name}`,
              name: 'Actor',
              role: 'educator',
              style: 'illustrated',
              pose: cfg.pose,
              action: cfg.action as never,
              turnYaw: cfg.name === 'turning' ? 140 : undefined,
              facing: cfg.name === 'throwing' ? 'right' : 'front',
              x: 0.5,
              y: 0.76,
            },
          ],
        },
        sceneProgress: 0.5,
        localSec: 1.5,
        globalSec: 1.5,
        ...run7ScenePalette,
        driverState: run7BaseDriver,
      });
    }, `Expected action=${cfg.name} to render cleanly`);
  }
});

test('101. 3/4 & side-profile head/face contours stay balanced and keep both eyes visible across all reported character presets', () => {
  const contour = computeIllustratedHeadContourSpec({
    headR: 32,
    headCy: -54,
    role: 'educator',
  });
  const cheekRatio = contour.cheekX / 32;
  const templeRatio = contour.templeX / 32;
  assert.ok(cheekRatio >= 0.92 && cheekRatio <= 1.02, `Expected balanced cheekRatio near 0.96, got ${cheekRatio}`);
  assert.ok(templeRatio >= 0.92 && templeRatio <= 1.02, `Expected balanced templeRatio near 0.96, got ${templeRatio}`);

  const presets = [
    'curious_child',
    'indian_householder',
    'corporate_mentor',
    'vedic_acharya',
    'modern_jyotish',
    'anime_hero',
    'anime_student',
  ] as const;

  for (const preset of presets) {
    for (const facing of ['left', 'right'] as const) {
      const rec = createRun7RecordingMockCtx();
      drawBlueprint2dScene({
        ctx: rec.ctx,
        width: 1080,
        height: 1920,
        shot: {
          narration: '',
          hideHud: true,
          hideCaption: true,
          characters: [
            {
              id: `${preset}_${facing}`,
              name: preset,
              role: 'seeker',
              characterPreset: preset,
              pose: 'standing',
              action: 'thinking' as never,
              expression: 'thinking',
              facing,
              turnYaw: facing === 'left' ? -45 : 45,
              x: 0.5,
              y: 0.76,
            },
          ],
        },
        sceneProgress: 0.5,
        localSec: 1.2,
        globalSec: 1.2,
        ...run7ScenePalette,
        driverState: run7BaseDriver,
      });
      const scleraCount = rec.fills.filter((f) => String(f).toUpperCase() === '#FAF9F6').length;
      assert.ok(
        scleraCount >= 2,
        `Expected preset=${preset} facing=${facing} in thinking/3-4 turn to draw >= 2 eye sclera fills, got ${scleraCount}`,
      );
    }
  }
});

test('102. Driving pose legs, meditating pose, sparkles prop preservation & bird center alignment render cleanly', () => {
  // 1) Sparkles prop must NEVER be coerced into vedic_badge by blueprintContractSanitizer
  const sparkleDoc = {
    title: 'Sparkles & Bird Check',
    caption: 'Test',
    visual: 'Test',
    preset: 'educational_explainer',
    accent_keyword: 'magic',
    brand_name: 'OmniFlow',
    aspectRatio: '9:16',
    assetLibrary: {
      props: {
        magic_sparkle: {
          type: 'sparkles',
          color: '#FDE047',
        },
      },
    },
    scenes: [
      {
        index: 0,
        narration: 'Magic shines bright.',
        durationSec: 4,
        customAnim: {
          engine: 'blueprint_2d',
          blueprintShot: {
            narration: 'Magic shines bright.',
            props: [
              { id: 'sp_1', type: 'sparkles', assetRef: 'magic_sparkle', x: 0.5, y: 0.35, scale: 1.0 },
              { id: 'bird_1', type: 'bird', x: 0.4, y: 0.25, scale: 1.0 },
            ],
          },
        },
      },
    ],
  } as unknown as NormalizedStoryboardDoc;

  const sanitized = sanitizeAndNormalizeBlueprint(sparkleDoc, { aspectRatio: '9:16', forceRun: true });
  const outProps = sanitized.normalized.scenes[0].customAnim?.blueprintShot?.props ?? [];
  const outSparkle = outProps.find((p) => p.id === 'sp_1');
  assert.equal(outSparkle?.type, 'sparkles', 'Expected prop.type="sparkles" to stay sparkles rather than becoming vedic_badge');

  // 2) Full scene render with driving + meditating + sparkles + bird succeeds without broken geometry
  const rec = createRun7RecordingMockCtx();
  assert.doesNotThrow(() => {
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width: 1080,
      height: 1920,
      shot: {
        narration: '',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            id: 'driver',
            name: 'Driver',
            role: 'founder',
            style: 'illustrated',
            pose: 'seated',
            action: 'driving' as never,
            x: 0.35,
            y: 0.72,
          },
          {
            id: 'yogi',
            name: 'Yogi',
            role: 'sage',
            style: 'illustrated',
            pose: 'meditating',
            x: 0.68,
            y: 0.74,
          },
        ],
        props: [
          { id: 'car_1', type: 'car', x: 0.35, y: 0.76, scale: 1.2 },
          { id: 'sp_1', type: 'sparkles', x: 0.5, y: 0.32, scale: 1.0 },
          { id: 'bird_1', type: 'bird', x: 0.65, y: 0.24, scale: 1.0 },
        ],
      },
      sceneProgress: 0.5,
      localSec: 1.5,
      globalSec: 1.5,
      ...run7ScenePalette,
      driverState: run7BaseDriver,
    });
  });

  // 3) Verify sparkles emits bright star core fills (#FFFFFF / #FEF08A) and multiple elliptical cross-legs for meditating pose
  const sparkleBrightCores = rec.fills.filter((f) => {
    const s = String(f).toUpperCase();
    return s === '#FFFFFF' || s === '#FEF08A';
  }).length;
  assert.ok(sparkleBrightCores >= 2, `Expected sparkles prop to draw bright white/gold star cores, got ${sparkleBrightCores}`);
  assert.ok(rec.ellipses.length >= 6, `Expected meditating cross-legs, bird body/wings, and character eyes ellipses >= 6, got ${rec.ellipses.length}`);
});

test('103. Global host override rejects vedic_acharya/sage and mapDirectorEmotion maps laughing, shocked, and confident', async () => {
  const { isEligibleForGlobalHostOverride } = await import('./customCharacterLibrary');
  const { mapDirectorEmotion } = await import('./parametricSynthesisEngine');

  assert.equal(
    isEligibleForGlobalHostOverride({ id: 'host_1', role: 'narrator', characterPreset: 'vedic_acharya' }),
    false,
    'vedic_acharya must never be overridden to a generic host suit',
  );
  assert.equal(
    isEligibleForGlobalHostOverride({ id: 'sage_1', role: 'sage', characterPreset: 'vedic_acharya' }),
    false,
    'sage role must never be overridden to a generic host suit',
  );
  assert.equal(
    isEligibleForGlobalHostOverride({ id: 'host_1', role: 'narrator', name: 'Host' }),
    true,
    'generic host slot should remain eligible for global host override',
  );

  const laugh = mapDirectorEmotion('laughing');
  assert.equal(laugh.expression, 'happy');
  assert.equal(laugh.facialExpression, 'laughing');
  const shocked = mapDirectorEmotion('shocked');
  assert.equal(shocked.expression, 'surprised');
  assert.equal(shocked.facialExpression, 'shocked');
  const confident = mapDirectorEmotion('confident');
  assert.equal(confident.expression, 'confident');
  assert.equal(confident.facialExpression, 'confident');
});

test('104. Dynamic pose produces distinct stance during speaking and rig sockets honor partKeyframes & ikTargets', () => {
  const idleStance = computeDynamicCombatPoseState({
    action: 'speaking',
    pose: 'standing',
    globalSec: 0.4,
    localSec: 0.4,
    sceneProgress: 0.2,
  });
  const dynamicStance = computeDynamicCombatPoseState({
    action: 'speaking',
    pose: 'dynamic',
    globalSec: 0.4,
    localSec: 0.4,
    sceneProgress: 0.2,
  });
  assert.ok(dynamicStance.stanceDropY > idleStance.stanceDropY + 2, 'pose="dynamic" should drop stance cleanly');
  assert.ok(Math.abs(dynamicStance.torsoLeanRad) > Math.abs(idleStance.torsoLeanRad) + 0.04, 'pose="dynamic" should lean torso');
  assert.notEqual(dynamicStance.leftLegRotAdd, idleStance.leftLegRotAdd, 'pose="dynamic" should offset legs');

  const baseSocket = resolveCharacterRigSocketWorld({
    cx: 540,
    footY: 1400,
    scale: 1,
    spec: { id: 'rig_1', name: 'Rig', role: 'founder', action: 'idle' },
    socket: 'rightHandSocket',
    driverState: run7BaseDriver,
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    charIndex: 0,
    isActiveSpeaker: false,
  });
  const kfSocket = resolveCharacterRigSocketWorld({
    cx: 540,
    footY: 1400,
    scale: 1,
    spec: {
      id: 'rig_1',
      name: 'Rig',
      role: 'founder',
      action: 'idle',
      partKeyframes: [
        { partRole: 'right_arm', t: 0, rotationDeg: -120 },
        { partRole: 'right_arm', t: 1, rotationDeg: -120 },
        { partRole: 'head', t: 0.5, y: -12 },
      ],
    },
    socket: 'rightHandSocket',
    driverState: run7BaseDriver,
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    charIndex: 0,
    isActiveSpeaker: false,
  });
  assert.ok(kfSocket.y < baseSocket.y - 30, `Expected right_arm -120° keyframe to raise hand socket (base=${baseSocket.y.toFixed(1)}, kf=${kfSocket.y.toFixed(1)})`);

  const ikSocket = resolveCharacterRigSocketWorld({
    cx: 540,
    footY: 1400,
    scale: 1,
    spec: {
      id: 'rig_1',
      name: 'Rig',
      role: 'founder',
      action: 'idle',
      ikTargets: { rightHand: { x: 40, y: -55 } },
    },
    socket: 'rightHandSocket',
    driverState: run7BaseDriver,
    globalSec: 0.5,
    localSec: 0.5,
    sceneProgress: 0.5,
    charIndex: 0,
    isActiveSpeaker: false,
  });
  assert.ok(ikSocket.y < baseSocket.y - 30, `Expected ikTargets.rightHand to pull hand socket upward (base=${baseSocket.y.toFixed(1)}, ik=${ikSocket.y.toFixed(1)})`);
});

test('105. Dense crowds keep explicit named cast pills (r1, c_1, c_2) while hiding crowd_* filler pills', () => {
  const rec = createRun7RecordingMockCtx();
  const characters = [
    { id: 'r1', name: 'Ravi', role: 'founder' as const, x: 0.10, y: 0.72 },
    { id: 'c_1', name: 'Asha', role: 'sage' as const, x: 0.22, y: 0.72 },
    { id: 'c_2', name: 'Vikram', role: 'narrator' as const, x: 0.34, y: 0.72 },
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `crowd_${i}`,
      name: `Extra ${i}`,
      role: 'narrator' as const,
      x: 0.48 + i * 0.08,
      y: 0.72,
    })),
  ];
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1920,
    height: 1080,
    shot: {
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters,
    },
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  const drawnTexts = rec.fillTexts.map((t) => t.text);
  assert.ok(drawnTexts.some((t) => t.includes('Ravi')), `Expected explicit named cast pill Ravi, got ${drawnTexts.join(', ')}`);
  assert.ok(drawnTexts.some((t) => t.includes('Asha')), `Expected explicit named cast pill Asha, got ${drawnTexts.join(', ')}`);
  assert.ok(drawnTexts.some((t) => t.includes('Vikram')), `Expected explicit named cast pill Vikram, got ${drawnTexts.join(', ')}`);
  assert.ok(!drawnTexts.some((t) => t.includes('Extra')), `Expected auto crowd_* filler pills hidden, got ${drawnTexts.join(', ')}`);
});

test('106. Decorative back_mid/fg_cover paths clip above caption safe-zone and right-edge glowing props stay inside viewport', () => {
  const clipRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  const rec = createRun7RecordingMockCtx();
  rec.ctx.rect = (x: number, y: number, w: number, h: number) => {
    clipRects.push({ x, y, w, h });
  };
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: 'Caption zone must stay clear.',
      hideHud: false,
      hideCaption: false,
      backgroundShapes: [
        {
          id: 'decor_ribbon',
          kind: 'polygon',
          points: [[10, 72], [40, 88], [20, 92]],
          fill: '#F59E0B',
          parallaxSpeed: 0.5,
        },
        {
          id: 'fg_leaf',
          kind: 'path',
          d: 'M 20 82 Q 30 90 40 85',
          stroke: '#10B981',
          parallaxSpeed: 1.0,
        },
      ],
      props: [
        {
          id: 'orb_right',
          type: 'sparkles',
          x: 0.99,
          y: 0.40,
          scale: 1.2,
          label: 'Compass Orb',
        },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  const expectedClipBottom = 1920 * 0.778;
  assert.ok(
    clipRects.some((r) => r.w === 1080 && r.y >= 0 && r.h > 40 && r.y + r.h <= expectedClipBottom && r.y + r.h >= expectedClipBottom - 20),
    `Expected decorative clip rect bounded inside [headerBottom, ${expectedClipBottom.toFixed(1)}], saw ${JSON.stringify(clipRects.slice(0, 12))}`,
  );
  const orbLabel = rec.fillTexts.find((t) => t.text.includes('Compass Orb'));
  assert.ok(orbLabel, 'Expected right-edge prop label to render');
  assert.ok(orbLabel.x < 1080 * 0.92, `Expected right-edge glowing prop clamped safely inside 92% width, got x=${orbLabel.x.toFixed(1)}`);
});

test('107. Regional TTS maps Gujarati/Bengali/Marathi voices natively and auto-detects Unicode scripts', () => {
  assert.equal(resolveRegionalEdgeVoice('gu', 'male'), 'gu-IN-NiranjanNeural');
  assert.equal(resolveRegionalEdgeVoice('gu', 'female'), 'gu-IN-DhwaniNeural');
  assert.equal(resolveRegionalEdgeVoice('bn', 'male'), 'bn-IN-BashkarNeural');
  assert.equal(resolveRegionalEdgeVoice('bn', 'female'), 'bn-IN-TanishaaNeural');
  assert.equal(resolveRegionalEdgeVoice('mr', 'male'), 'mr-IN-ManoharNeural');
  assert.equal(resolveRegionalEdgeVoice('mr', 'female'), 'mr-IN-AarohiNeural');
  assert.equal(resolveRegionalEdgeVoice('en', 'male'), 'en-IN-PrabhatNeural');
  assert.equal(resolveRegionalEdgeVoice('hi', 'female'), 'hi-IN-SwaraNeural');

  assert.equal(detectLanguageFromScriptAndHint('નમસ્તે મિત્રો આજે શુભ દિવસ છે'), 'gu');
  assert.equal(detectLanguageFromScriptAndHint('নমস্কার বন্ধুরা আজ শুভ দিন'), 'bn');
  assert.equal(detectLanguageFromScriptAndHint('નમસ્તે મિત્રો', 'hi'), 'gu');
  assert.equal(detectLanguageFromScriptAndHint('নমস্কার বন্ধুরা', 'hi'), 'bn');
  assert.equal(detectLanguageFromScriptAndHint('Hello everyone welcome'), 'en');

  assert.equal(normalizeFreeVoiceModeId('', { language: 'gu', voiceProfile: 'male_youth' }), 'gu_gujarati');
  assert.equal(normalizeFreeVoiceModeId('', { language: 'bn', voiceProfile: 'male_deep' }), 'bn_bengali');
  assert.equal(normalizeFreeVoiceModeId('', { language: 'mr', voiceProfile: 'male_elder' }), 'mr_marathi');
  assert.equal(normalizeFreeVoiceModeId('male_deep', { language: 'hi' }), 'hi_madhur_male');
});

test('108. Distinct narration precedes dialogueTurns[0] and 40-turn shot locks exact 16.0s duration', () => {
  assert.equal(
    extractDistinctShotNarration('Intro narration by host.', [
      { text: 'Namaste Neha!' },
      { text: 'Namaste Aarav!' },
    ]),
    'Intro narration by host.',
  );
  assert.equal(
    extractDistinctShotNarration('Namaste Neha! Namaste Aarav!', [
      { text: 'Namaste Neha!' },
      { text: 'Namaste Aarav!' },
    ]),
    null,
  );

  // QA-V10 & QA-V01: Distinct narration played before turn 0; turn 0 (aarav) retained
  const seqRes = synthesizeOfflineCadenceVocalWavBlob({
    shots: [
      {
        text: 'Welcome to the studio debate.',
        durationSec: 6.0,
        dialogueTurns: [
          { text: 'First point by Aarav.', speakerId: 'aarav', speaker: 'male' },
          { text: 'Second point by Neha.', speakerId: 'neha', speaker: 'female' },
        ],
      },
    ],
  });
  assert.equal(seqRes.shotTurnTimingsSec[0].length, 2);
  assert.equal(seqRes.shotTurnTimingsSec[0][0].speakerId, 'aarav');
  assert.ok(
    seqRes.shotTurnTimingsSec[0][0].startSec > 0.3,
    `Expected turn[0] to start after lead narration, got ${seqRes.shotTurnTimingsSec[0][0].startSec}`,
  );
  assert.ok(seqRes.shotTurnTimingsSec[0][1].startSec > seqRes.shotTurnTimingsSec[0][0].startSec);

  // F10-S08: 40 dialogueTurns inside a 16.0s shot inside a 60.0s blueprint
  const fortyTurns = Array.from({ length: 40 }, (_, i) => ({
    text: `Line ${i + 1} quick test`,
    speakerId: i % 2 === 0 ? 'aarav' : 'neha',
    speaker: (i % 2 === 0 ? 'male' : 'female') as 'male' | 'female',
    pauseAfterSec: 0.08,
  }));
  const multiRes = synthesizeOfflineCadenceVocalWavBlob({
    shots: [
      { text: 'Opening scene.', durationSec: 22.0 },
      { text: '', durationSec: 16.0, dialogueTurns: fortyTurns },
      { text: 'Closing scene.', durationSec: 22.0 },
    ],
  });
  assert.equal(multiRes.shotTurnTimingsSec[1].length, 40);
  assert.ok(
    Math.abs(multiRes.durationSec - 60.0) < 0.2,
    `Expected locked total duration ~60.0s, got ${multiRes.durationSec}s`,
  );
  assert.ok(
    multiRes.shotTurnTimingsSec[1][39].endSec <= 16.0,
    `Expected last turn inside 16.0s budget, got ${multiRes.shotTurnTimingsSec[1][39].endSec}s`,
  );
});

test('109. Polygon particle emitter draws 6-sided hexagons when customShape.points is omitted', () => {
  let lineToCount = 0;
  let arcCount = 0;
  const rec = createRun7RecordingMockCtx();
  const origLineTo = rec.ctx.lineTo.bind(rec.ctx);
  rec.ctx.lineTo = (x: number, y: number) => {
    lineToCount += 1;
    origLineTo(x, y);
  };
  const origArc = rec.ctx.arc.bind(rec.ctx);
  rec.ctx.arc = (x: number, y: number, r: number, s: number, e: number, ccw?: boolean) => {
    arcCount += 1;
    origArc(x, y, r, s, e, ccw);
  };
  drawBlueprintParticleEmitters(rec.ctx, {
    width: 1080,
    height: 1920,
    globalSec: 1.5,
    accent: '#38BDF8',
    targetLayer: 'foreground',
    emitters: [
      {
        shape: 'polygon',
        count: 6,
        size: 14,
        color: '#38BDF8',
        x: 0.5,
        y: 0.4,
        layer: 'foreground',
      },
    ],
  });
  assert.ok(lineToCount >= 5 * 6, `Expected >= 30 lineTo calls for 6 hexagons, got ${lineToCount}`);
  assert.equal(arcCount, 0, `Expected polygon particles to NOT fall back to circle arcs, got ${arcCount}`);
});

test('110. Camera perspectives show distinct vertical/scale bias, boolean DoF keeps fg sharp, and zoomed dutch_tilt protects legs', () => {
  const bird = computeCinematicCameraFrame({
    shot: { narration: 'bird eye', cameraAngle: 'top_bird_eye' },
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    pulse: 0.5,
    globalSec: 1.0,
  });
  const high = computeCinematicCameraFrame({
    shot: { narration: 'high angle', cameraAngle: 'high_angle' },
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    pulse: 0.5,
    globalSec: 1.0,
  });
  const lowHero = computeCinematicCameraFrame({
    shot: { narration: 'low hero', cameraAngle: 'low_angle_hero' },
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    pulse: 0.5,
    globalSec: 1.0,
  });
  assert.ok(bird.verticalShiftY < high.verticalShiftY);
  assert.ok(high.verticalShiftY < lowHero.verticalShiftY);
  assert.ok(bird.subjectScaleMultiplier < lowHero.subjectScaleMultiplier);
  assert.ok(bird.pitchDeg > high.pitchDeg && lowHero.pitchDeg < -25);

  const dofCam = computeCinematicCameraFrame({
    shot: { narration: 'dof', depthOfField: true },
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    pulse: 0.5,
    globalSec: 1.0,
  });
  assert.ok(dofCam.dofBlurBgPx >= 3.2, `Expected background blur >= 3.2, got ${dofCam.dofBlurBgPx}`);
  assert.equal(dofCam.dofBlurFgPx, 0, `Expected foreground blur === 0 for boolean DoF, got ${dofCam.dofBlurFgPx}`);

  const tiltedZoom = computeCinematicCameraFrame({
    shot: { narration: 'tilt zoom', cameraAngle: 'dutch_tilt', cameraZoom: 1.25 },
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    pulse: 0.5,
    globalSec: 1.0,
  });
  assert.ok(
    tiltedZoom.pivotY >= 1920 * 0.62,
    `Expected zoomed dutch_tilt pivotY >= ${1920 * 0.62}, got ${tiltedZoom.pivotY}`,
  );
});

test('111. Crowd spacing smooths wide rightmost gaps and seated rider r1 keeps name pill visible', () => {
  const wideGapAnchors = [
    { cx: 100 }, { cx: 180 }, { cx: 260 }, { cx: 340 }, { cx: 420 },
    { cx: 500 }, { cx: 580 }, { cx: 660 }, { cx: 740 }, { cx: 820 }, { cx: 1050 },
  ];
  const smoothed = distributeDenseCrowdHorizontalSlots({
    anchors: wideGapAnchors,
    minX: 65,
    maxX: 1015,
  });
  const gaps = smoothed.slice(1).map((x, i) => x - smoothed[i]);
  const maxGap = Math.max(...gaps);
  const minGap = Math.min(...gaps);
  assert.ok(maxGap - minGap < 2, `Expected uniform crowd gaps, got ${JSON.stringify(gaps)}`);

  const rec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      narration: 'Rider inside vehicle.',
      hideHud: false,
      hideCaption: false,
      props: [{ id: 'car1', type: 'car', x: 0.5, y: 0.64, scale: 1.0 }],
      characters: [
        {
          id: 'r1',
          name: 'Rider R1',
          characterId: 'indian_householder',
          insideProp: true,
          x: 0.5,
          y: 0.62,
        },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.0,
    globalSec: 1.0,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(
    rec.fillTexts.some((t) => t.text.includes('Rider R1')),
    `Expected seated rider r1 name pill to render, saw ${rec.fillTexts.map((t) => t.text).join(', ')}`,
  );
});

test('112. Named prop positions map to distinct portrait quadrants and rocket arc stays below top title', () => {
  const positions: Array<'left' | 'center' | 'right' | 'top_left' | 'top_right' | 'bottom_left' | 'bottom_right'> = [
    'left', 'center', 'right', 'top_left', 'top_right', 'bottom_left', 'bottom_right',
  ];
  const coords = positions.map((pos) => {
    const rec = createRun7RecordingMockCtx();
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width: 1080,
      height: 1920,
      shot: {
        narration: `Pos ${pos}`,
        hideHud: true,
        hideCaption: true,
        props: [{ id: `p_${pos}`, type: 'coins', position: pos, label: `LBL_${pos}` }],
      },
      sceneProgress: 0.5,
      localSec: 1.0,
      globalSec: 1.0,
      ...run7ScenePalette,
      driverState: run7BaseDriver,
    });
    const hit = rec.fillTexts.find((t) => t.text.includes(`LBL_${pos}`));
    assert.ok(hit, `Missing label for ${pos}`);
    return { pos, x: hit.x, y: hit.y };
  });
  const byPos = Object.fromEntries(coords.map((c) => [c.pos, c]));
  assert.ok(byPos.top_left.x < byPos.center.x && byPos.center.x < byPos.top_right.x);
  assert.ok(byPos.bottom_left.x < byPos.center.x && byPos.center.x < byPos.bottom_right.x);
  assert.ok(byPos.top_left.y < byPos.left.y && byPos.left.y < byPos.bottom_left.y);
  assert.ok(byPos.top_right.y < byPos.right.y && byPos.right.y < byPos.bottom_right.y);

  // QA-V09: High parabolic rocket arc must stay below top shot title safe-zone
  const rocketRec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: rocketRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      title: 'Rocket Launch Peak Test',
      narration: 'Rocket soaring across sky.',
      hideHud: false,
      hideCaption: false,
      props: [
        {
          id: 'rocket1',
          type: 'rocket',
          label: 'RKT',
          trajectory: {
            kind: 'arc',
            from: { x: 0.15, y: 0.35 },
            to: { x: 0.85, y: 0.35 },
            arcHeight: 0.55,
          },
        },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.5,
    globalSec: 1.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  const rktLabel = rocketRec.fillTexts.find((t) => t.text.includes('RKT'));
  assert.ok(rktLabel, 'Expected rocket label to render');
  assert.ok(
    rktLabel.y > 1920 * 0.14,
    `Expected rocket peak clamped below top title safe-zone, got label y=${rktLabel.y.toFixed(1)}`,
  );
});

test('113. Final QA patch: vedic_acharya preset lock, turnYaw 3/4 visibility, sparkles routing, QA-V02 clearance, QA-V07 shoulder cap, QA-V08 zoomed dutch_tilt, and QA-V10 namaste join', () => {
  // 1a. QA-V03: `preset: "vedic_acharya"` (without `characterPreset` or `assetRef`) strictly locks to traditional attire
  const resolvedAcharya = resolvePresetCharacterSpec({
    id: 'acharya_qa',
    name: 'Acharya Ji',
    role: 'educator',
    outfitType: 'suit',
    preset: 'vedic_acharya',
  } as unknown as Parameters<typeof resolvePresetCharacterSpec>[0]);
  assert.equal(resolvedAcharya.characterPreset, 'vedic_acharya');
  assert.equal(resolvedAcharya.role, 'sage');
  assert.equal(resolvedAcharya.outfitType, 'kurta');
  assert.equal(resolvedAcharya.topColor, '#F59E0B');
  assert.equal(resolvedAcharya.bottomColor, '#FFF3CD');
  assert.equal(resolvedAcharya.appearance?.accessory, 'tilak');

  // 1b. QA-V03: `facing: "left"`, `turnYaw: -35`, `action: "turning"` shows visible 3/4 angle from frame 0
  const turnStart = computeCharacterTurnTransform({
    facing: 'left',
    pose: 'standing',
    action: 'turning',
    turnYaw: -35,
    sceneProgress: 0,
    globalSec: 0,
    charIndex: 0,
  });
  assert.ok(
    Math.abs(turnStart.signedBodyYawDeg) >= 12 && Math.abs(turnStart.signedHeadYawDeg) >= 15,
    `Expected visible 3/4 turnYaw at progress=0, got body=${turnStart.signedBodyYawDeg.toFixed(1)} head=${turnStart.signedHeadYawDeg.toFixed(1)}`,
  );
  assert.ok(Math.abs(turnStart.yawSinLocal) >= 0.2, `Expected non-flat yawSinLocal, got ${turnStart.yawSinLocal}`);

  // 2. QA-V01 / QA-V09: `sparkles` prop stays `sparkles` (never falls back to `vedic_badge` disc)
  const parsedSparklesPreset = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetKind: 'master_video_blueprint',
      presetName: 'QA Sparkles Check',
      shots: [
        {
          id: 's1',
          title: 'Sparkles Test',
          narration: 'Glowing sparkles test.',
          durationSec: 4,
          props: [{ type: 'sparkles', position: 'top_right' }],
          characters: [{ name: 'Acharya', preset: 'vedic_acharya', action: 'speaking' }],
        },
      ],
    }),
  );
  assert.equal(parsedSparklesPreset.ok, true);
  const parsedShot0 = parsedSparklesPreset.preset?.shots?.[0];
  assert.equal(parsedShot0?.props?.[0]?.type, 'sparkles');
  assert.equal(parsedShot0?.characters?.[0]?.role, 'sage');
  assert.equal(parsedShot0?.characters?.[0]?.outfitType, 'kurta');

  // 3. QA-V02: 16:9 `All Primitives` title + `CLIP & BLEND` badge (y:14) + center circle (cx:50, cy:32) stay separated
  const txStack: Array<{ x: number; y: number }> = [];
  let curTx = 0;
  let curTy = 0;
  const worldFillTexts: Array<{ text: string; x: number; y: number }> = [];
  const qa02BaseRec = createRun7RecordingMockCtx();
  const qa02Raw = qa02BaseRec.ctx as unknown as Record<string, unknown>;
  const qa02Ctx = {
    ...qa02Raw,
    save: () => txStack.push({ x: curTx, y: curTy }),
    restore: () => {
      const prev = txStack.pop();
      if (prev) {
        curTx = prev.x;
        curTy = prev.y;
      }
    },
    translate: (dx: number, dy: number) => {
      curTx += dx;
      curTy += dy;
    },
    fillText: (text: string, x: number, y: number) => {
      worldFillTexts.push({ text: String(text), x: curTx + x, y: curTy + y });
    },
  } as unknown as CanvasRenderingContext2D;
  drawBlueprint2dScene({
    ctx: qa02Ctx,
    width: 1280,
    height: 720,
    shot: {
      title: 'All Primitives',
      narration: 'Testing primitive shapes with non-overlapping badge.',
      hideHud: false,
      hideCaption: false,
      backgroundShapes: [
        { type: 'circle', cx: 50, cy: 32, r: 10, fill: '#F97316' },
        { kind: 'badge', text: 'CLIP & BLEND', x: 50, y: 14, fill: '#0F172A', textColor: '#F8FAFC' },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.5,
    globalSec: 1.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  const clipBlendText = worldFillTexts.find((t) => t.text.includes('CLIP & BLEND'));
  assert.ok(clipBlendText, 'Expected CLIP & BLEND badge text to render');
  assert.ok(
    clipBlendText.y >= 720 * 0.145,
    `Expected CLIP & BLEND below top title safe-zone, got y=${clipBlendText.y.toFixed(1)}`,
  );
  const circleTopPx = (32 - 10) * 7.2;
  const circleBotPx = (32 + 10) * 7.2;
  const circleLeftPx = (50 - 10) * 7.2;
  const circleRightPx = (50 + 10) * 7.2;
  const insideCircleBandY = clipBlendText.y > circleTopPx - 8 && clipBlendText.y < circleBotPx + 8;
  const insideCircleBandX = clipBlendText.x > 640 - (circleRightPx - circleLeftPx) * 0.55 && clipBlendText.x < 640 + (circleRightPx - circleLeftPx) * 0.55;
  assert.equal(
    insideCircleBandX && insideCircleBandY,
    false,
    `Expected CLIP & BLEND cleared away from central circle, got (${clipBlendText.x.toFixed(1)}, ${clipBlendText.y.toFixed(1)})`,
  );

  // 4. QA-V08: cameraKeyframes zoom 1.25x + dutch_tilt lifts pivotY / bottom framing clear of captions
  const kfDutchFrame = computeCinematicCameraFrame({
    shot: {
      title: 'Dutch Zoom KF',
      narration: 'Zoomed dutch tilt camera keyframe test.',
      cameraAngle: 'dutch_tilt',
      depthOfField: true,
      renderMode: 'volumetric_25d',
      hideCaption: false,
      cameraKeyframes: [
        { t: 0, zoom: 1.25, x: 50, y: 50, rotationDeg: 8 },
        { t: 1, zoom: 1.25, x: 50, y: 50, rotationDeg: 8 },
      ],
    },
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 1.5,
  });
  assert.ok(
    kfDutchFrame.pivotY >= 1920 * 0.6,
    `Expected zoomed dutch_tilt cameraKeyframe pivotY >= 60% height, got ${kfDutchFrame.pivotY.toFixed(1)}`,
  );
  assert.ok(kfDutchFrame.offsetY < 0, `Expected upward safe lift offsetY < 0, got ${kfDutchFrame.offsetY.toFixed(1)}`);
  assert.ok(kfDutchFrame.dofBlurBgPx >= 3.2 && kfDutchFrame.dofBlurFgPx === 0);

  // 5. QA-V07 & QA-V10: Smoke-render custom 16-joint right_arm -45° rotation + namaste symmetric palms with zero errors
  const rigRec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: rigRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      title: 'Rig & Namaste',
      narration: 'Namaste and shoulder rotation.',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'rig_char',
          name: 'Riggy',
          style: 'custom',
          customShapes: [
            { kind: 'circle', cx: 0, cy: -52, r: 16, fill: '#F1C27D', partRole: 'head' },
            { kind: 'rect', x: 0, y: -12, w: 30, h: 42, fill: '#2563EB', partRole: 'torso' },
            { kind: 'rect', x: 18, y: -18, w: 12, h: 24, fill: '#2563EB', partRole: 'right_upper_arm' },
            { kind: 'rect', x: 18, y: 6, w: 10, h: 22, fill: '#F1C27D', partRole: 'right_forearm' },
          ],
          partKeyframes: [
            { t: 0, partRole: 'right_arm', rotationDeg: -45 },
            { t: 1, partRole: 'right_arm', rotationDeg: -45 },
          ],
        },
        {
          id: 'namaste_char',
          name: 'Acharya',
          characterPreset: 'vedic_acharya',
          action: 'namaste',
          position: 'right',
        },
      ],
    },
    sceneProgress: 0.5,
    localSec: 1.5,
    globalSec: 1.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(rigRec.rotates.length > 0 && rigRec.fillTexts.length > 0, 'Expected rig + namaste scene to render cleanly');
});

test('114. Final QA & F10 patch: F10-S10 named positions, F10-S08 40-turn 60s lock, QA-V04 uniform 12-char spacing, QA-V03 saffron kurta & tilak clearance, F10-S06 zigzag clip, F10-S05 1200-shape pill, Veer & Mira hair/prop clearance, QA-V07 single-rotation right_arm, QA-V08 dutch lift', () => {
  // 1. F10-S10: bottom_left and bottom_right preserved cleanly by parseAndValidatePresetJson
  const f10Positions = ['left', 'center', 'right', 'top_left', 'top_right', 'bottom_left', 'bottom_right'] as const;
  const f10Res = parseAndValidatePresetJson(
    JSON.stringify({
      name: 'F10-S10 Positions',
      schemaVersion: 'omniflow-master-blueprint-v4',
      shots: [
        {
          id: 's10',
          durationSec: 4,
          narration: 'Named prop positions test.',
          props: f10Positions.map((pos, idx) => ({ type: 'star_icon', propId: `p_${idx}`, position: pos })),
        },
      ],
    }),
  );
  assert.equal(f10Res.ok, true);
  if (f10Res.ok) {
    const outPositions = ((f10Res.preset as any).shots?.[0]?.props || []).map((p: any) => p.position);
    assert.deepEqual(outPositions, [...f10Positions]);
  }

  // 2. F10-S08: 40-turn shot with authored durationSec=16.0 preserves total 60.0s even with shorter shotAudioDurationsSec
  const fortyTurns = Array.from({ length: 40 }, (_, i) => ({
    speakerCharacterId: i % 2 === 0 ? 'a' : 'b',
    text: `Turn ${i + 1}`,
  }));
  const doc60: NormalizedStoryboardDoc = {
    title: 'F10-S08 Duration Lock',
    format: { aspectRatio: '16:9', width: 1280, height: 720 },
    elevenlabs_script: 'Duration lock test.',
    scenes: [
      {
        scene_type: 'explainer',
        duration_sec: 16,
        durationSec: 16,
        title: 'High Turn Shot',
        caption: 'Turn shot',
        narration: 'Forty dialogue turns.',
        elevenlabs_script: 'Forty dialogue turns.',
        kicker: '',
        visual: '',
        camera_move: 'zoom_in',
        houses: [],
        slices: [],
        accent_keyword: '',
        customAnim: { blueprintShot: { narration: 'Forty dialogue turns.', dialogueTurns: fortyTurns } },
      },
      {
        scene_type: 'explainer',
        duration_sec: 44,
        durationSec: 44,
        title: 'Remainder Shot',
        caption: 'Remainder',
        narration: 'Rest of video.',
        elevenlabs_script: 'Rest of video.',
        kicker: '',
        visual: '',
        camera_move: 'zoom_in',
        houses: [],
        slices: [],
        accent_keyword: '',
        customAnim: { blueprintShot: { narration: 'Rest of video.' } },
      },
    ],
  } as unknown as NormalizedStoryboardDoc;
  const compiled60 = compileTimedStoryboard(
    doc60,
    null,
    undefined,
    0,
    0,
    [12.5, 44.0],
    0,
  );
  assert.ok(Math.abs(compiled60.scenes[0].durationSec - 16.0) < 0.05, `Expected 16.0s shot, got ${compiled60.scenes[0].durationSec}`);
  assert.ok(Math.abs(compiled60.totalDurationSec - 60.0) < 0.05, `Expected 60.0s total, got ${compiled60.totalDurationSec}`);

  // 3. QA-V04: 12-char crowd with isHero stays uniformly spaced across 0.06..0.94 with zero extra c_10..c_11 gap
  const crowd12 = distributeDenseCrowdHorizontalSlots({
    anchors: Array.from({ length: 12 }, (_, i) => ({
      cx: 60 + i * 70,
      isHero: i === 10,
    })),
    minX: 60,
    maxX: 940,
  });
  assert.equal(crowd12.length, 12);
  const gaps = crowd12.slice(1).map((x, i) => x - crowd12[i]);
  const minGap = Math.min(...gaps);
  const maxGap = Math.max(...gaps);
  assert.ok(maxGap - minGap < 1.5, `Expected uniform 12-char spacing, got gaps=${gaps.map((g) => g.toFixed(1)).join(',')}`);

  // 4. QA-V03 Shot 1: vedic_acharya resolves to warm saffron (#F59E0B) kurta + cream (#FFF3CD) dhoti
  const acharyaSpec = resolvePresetCharacterSpec({ preset: 'vedic_acharya' } as any);
  assert.equal(acharyaSpec?.topColor, '#F59E0B');
  assert.equal(acharyaSpec?.bottomColor, '#FFF3CD');

  // 5. QA-V03 Shot 1 cross-shot continuity guard + Shot 2 modern_jyotish tilak above glasses
  const vedicRec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: vedicRec.ctx,
    width: 1280,
    height: 720,
    shot: {
      title: 'Seed Navy',
      narration: 'Seeding dark outfit under same id.',
      hideHud: true,
      hideCaption: true,
      characters: [{ id: 'c_shared', name: 'Host', role: 'narrator', topColor: '#0F172A', position: 'center' }],
    },
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  const vedicRec2 = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: vedicRec2.ctx,
    width: 1280,
    height: 720,
    shot: {
      title: 'Vedic & Jyotish',
      narration: 'Vedic acharya and modern jyotish.',
      hideHud: true,
      hideCaption: true,
      characters: [
        { id: 'c_shared', name: 'Acharya', characterPreset: 'vedic_acharya', position: 'left' } as any,
        { id: 'c_jyotish', name: 'Jyotish', characterPreset: 'modern_jyotish', position: 'right' } as any,
      ],
    },
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(vedicRec2.fillTexts.some((t) => t.text.includes('Acharya')), 'Expected Acharya rendered cleanly');

  // 6. F10-S06: tall yellow zigzag path is clipped above bottom caption safe-zone (<= 77.8% height)
  const clipRects: Array<[number, number, number, number]> = [];
  const zigRec = createRun7RecordingMockCtx();
  const origRect = zigRec.ctx.rect.bind(zigRec.ctx);
  zigRec.ctx.rect = (x: number, y: number, w: number, h: number) => {
    clipRects.push([x, y, w, h]);
    return origRect(x, y, w, h);
  };
  drawBlueprint2dScene({
    ctx: zigRec.ctx,
    width: 1280,
    height: 720,
    shot: {
      title: 'Zigzag Clip',
      narration: 'Long yellow zigzag must stay above captions.',
      hideHud: false,
      hideCaption: false,
      backgroundShapes: [
        {
          kind: 'polyline',
          stroke: '#FACC15',
          strokeWidth: 4,
          points: [
            [15, 14],
            [35, 38],
            [20, 62],
            [45, 92],
          ],
        } as any,
      ],
    },
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(
    clipRects.some(([, y, w, h]) => y >= 0 && w >= 1200 && h > 40 && y + h <= Math.ceil(720 * 0.778) && y + h >= Math.floor(720 * 0.74)),
    'Expected tall decorative zigzag polyline to be clipped strictly inside [headerBottom+14, captionTop-12] safe-zone',
  );

  // 7. Veer & Mira: illustrated male headTopOffset >= 204 (clears hair cap)
  const veerHead = measureCharacterHeadTopOffsetUnits({ id: 'veer', name: 'Veer', style: 'illustrated', role: 'educator' });
  assert.ok(veerHead.headTopUnitsFromFoot >= 204, `Expected Veer headTopUnitsFromFoot >= 204, got ${veerHead.headTopUnitsFromFoot}`);

  // 8. F10-S05: 1200-shape untagged grid character still centers its name pill directly above its head
  const gridShapes: BlueprintCustomShape[] = Array.from({ length: 1200 }, (_, i) => ({
    kind: 'rect',
    x: (i % 30) * 2 - 30,
    y: Math.floor(i / 30) * 2 - 40,
    w: 2,
    h: 2,
    fill: i % 2 === 0 ? '#38BDF8' : '#6366F1',
  }));
  const gridRec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: gridRec.ctx,
    width: 1280,
    height: 720,
    shot: {
      title: '1200 Shapes',
      narration: 'Stress grid.',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'grid_char',
          name: '1200 shapes',
          style: 'custom',
          position: 'center',
          customShapes: gridShapes,
        } as any,
      ],
    },
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  const gridPill = gridRec.fillTexts.find((t) => t.text.includes('1200 shapes'));
  assert.ok(gridPill, 'Expected 1200 shapes pill to render');
  assert.ok(Math.abs(gridPill.x - 640) < 160, `Expected 1200 shapes pill near horizontal center (640), got x=${gridPill.x.toFixed(1)}`);

  // 9. QA-V07: 1-piece right_arm rotated -45deg via partKeyframes rotates ONCE (never double-rotated to -90deg!)
  const armRec = createRun7RecordingMockCtx();
  drawBlueprint2dScene({
    ctx: armRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      title: 'Single Rotate Arm',
      narration: 'Right arm rotates cleanly once.',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'single_arm_char',
          name: 'ArmTest',
          style: 'custom',
          customShapes: [
            { kind: 'circle', cx: 0, cy: -50, r: 15, fill: '#F1C27D', partRole: 'head' },
            { kind: 'rect', x: 0, y: -10, w: 30, h: 42, fill: '#2563EB', partRole: 'torso' },
            { kind: 'rect', x: 18, y: -2, w: 10, h: 40, fill: '#F1C27D', partRole: 'right_arm' },
          ],
          partKeyframes: [
            { t: 0, partRole: 'right_arm', rotationDeg: -45 },
            { t: 1, partRole: 'right_arm', rotationDeg: -45 },
          ],
        } as any,
      ],
    },
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  const rad45Count = armRec.rotates.filter((r) => Math.abs(r + Math.PI / 4) < 0.08).length;
  assert.equal(rad45Count, 1, `Expected -45deg rotation applied exactly once (not double-rotated), got count=${rad45Count}`);

  // 10. QA-V08: zoomed 1.25x + dutch_tilt lifts pivotY to 0.68 * height for caption-safe legs
  const dutchFrame = computeCinematicCameraFrame({
    shot: {
      title: 'Dutch Lift',
      narration: 'Dutch lift check.',
      cameraAngle: 'dutch_tilt',
      hideCaption: false,
      cameraKeyframes: [
        { t: 0, zoom: 1.25, x: 50, y: 50, rotationDeg: 8 },
        { t: 1, zoom: 1.25, x: 50, y: 50, rotationDeg: 8 },
      ],
    },
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    pulse: 0,
    globalSec: 1.0,
  });
  assert.ok(dutchFrame.pivotY >= 1920 * 0.67, `Expected pivotY >= 0.67 * height, got ${dutchFrame.pivotY.toFixed(1)}`);
  assert.ok(dutchFrame.offsetY < -100, `Expected stronger upward caption-safe lift, got ${dutchFrame.offsetY.toFixed(1)}`);
});

test('115. F08 & F10 hierarchical welding patch: F08-S03 rect IK/keyframe limbs & joint caps, F08-S05 curved tail_tip distal welding, F08-S11 turn squash & back-view gradient, F10-S06 d-only zigzag clip, F10-S10 bottom_left/bottom_right face clearance', () => {
  // 1. F08-S03: center-anchored rect upper_arm -> forearm -> hand distal/proximal joint landmarks weld with 0 corner drift
  const upperArmShapes: any[] = [{ kind: 'rect', x: 22, y: -12, w: 10, h: 24, fill: '#2563EB', partRole: 'right_upper_arm' }];
  const forearmShapes: any[] = [{ kind: 'rect', x: 22, y: 12, w: 8, h: 22, fill: '#F1C27D', partRole: 'right_forearm' }];
  const handShapes: any[] = [{ kind: 'circle', cx: 22, cy: 26, r: 5, fill: '#F1C27D', partRole: 'right_hand' }];
  const [upperEndX, upperEndY] = resolveShapeBucketDistalEndpoint(upperArmShapes, 22, -24, 1.5);
  assert.ok(Math.abs(upperEndX - 22) < 0.5, `Expected center-anchored upper_arm distal X=22 (not top-left shifted 27), got ${upperEndX.toFixed(2)}`);
  assert.ok(Math.abs(upperEndY - -1.5) < 0.6, `Expected upper_arm distal Y near -1.5 (bottom edge 0 minus 1.5 overlap), got ${upperEndY.toFixed(2)}`);
  const [foreProxX, foreProxY] = resolveShapeBucketProximalPivot(forearmShapes, upperEndX, upperEndY, 1.5);
  assert.ok(Math.abs(foreProxX - 22) < 0.5, `Expected center-anchored forearm proximal X=22, got ${foreProxX.toFixed(2)}`);
  assert.ok(foreProxY >= 1 && foreProxY <= 3.5, `Expected forearm proximal Y near top edge 1 + 1.5 inset, got ${foreProxY.toFixed(2)}`);
  const [foreEndX, foreEndY] = resolveShapeBucketDistalEndpoint(forearmShapes, foreProxX, foreProxY, 1.2);
  const [handProxX, handProxY] = resolveShapeBucketProximalPivot(handShapes, foreEndX, foreEndY, 1.2);
  assert.ok(Math.abs(handProxX - 22) < 0.5 && Math.abs(handProxY - 22.2) < 1.2, `Expected hand proximal welded near wrist (22, 22.2), got (${handProxX.toFixed(2)}, ${handProxY.toFixed(2)})`);

  // Render granular rect arm + leg under IK targets & -120° partKeyframes: zero errors, widened elbow curl, rounded joint caps
  const ikRec = createRun7RecordingMockCtx();
  let arcCount = 0;
  const origArc = ikRec.ctx.arc.bind(ikRec.ctx);
  ikRec.ctx.arc = (...args: Parameters<CanvasRenderingContext2D['arc']>) => {
    arcCount++;
    return origArc(...args);
  };
  drawBlueprint2dScene({
    ctx: ikRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      title: 'IK hands and feet targets',
      narration: 'Hierarchical 16-joint IK limb test.',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'ik_char',
          name: 'IKHero',
          style: 'custom',
          customShapes: [
            { kind: 'circle', cx: 0, cy: -60, r: 16, fill: '#F1C27D', partRole: 'head' },
            { kind: 'rect', x: 0, y: -12, w: 30, h: 42, fill: '#2563EB', partRole: 'torso' },
            { kind: 'rect', x: 20, y: -18, w: 10, h: 24, fill: '#2563EB', partRole: 'right_upper_arm' },
            { kind: 'rect', x: 20, y: 6, w: 8, h: 22, fill: '#F1C27D', partRole: 'right_forearm' },
            { kind: 'circle', cx: 20, cy: 20, r: 5, fill: '#F1C27D', partRole: 'right_hand' },
            { kind: 'rect', x: -8, y: 26, w: 10, h: 28, fill: '#1E293B', partRole: 'left_thigh' },
            { kind: 'rect', x: -8, y: 54, w: 9, h: 26, fill: '#334155', partRole: 'left_shin' },
            { kind: 'rect', x: -10, y: 74, w: 14, h: 8, fill: '#0F172A', partRole: 'left_foot' },
          ],
          partKeyframes: [
            { t: 0, partRole: 'right_forearm', rotationDeg: -120 },
            { t: 1, partRole: 'right_forearm', rotationDeg: -120 },
          ],
          ikTargets: {
            rightHand: { x: 46, y: -42 },
          },
        } as any,
      ],
    },
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(arcCount >= 4, `Expected smooth rounded shoulder/elbow/wrist/joint caps, got arcCount=${arcCount}`);
  const wideBendCount = ikRec.rotates.filter((r) => Math.abs(r) > 0.96).length;
  assert.ok(wideBendCount >= 1, `Expected widened elbow curl (> 0.96 rad) under IK/-120deg keyframe, got ${ikRec.rotates.map((r) => r.toFixed(2)).join(', ')}`);

  // 2. F08-S05: curved diagonal tail resolves TRUE distal vertex (-24, -18), never vertical midpoint y=-9
  const dogTail: any[] = [{ kind: 'path', d: 'M 0 0 Q -14 -4 -24 -18', stroke: '#92400E', fill: 'none', partRole: 'tail' }];
  const [tailEndX, tailEndY] = resolveShapeBucketDistalEndpoint(dogTail, 0, 0, 1.5);
  assert.ok(tailEndX < -20 && tailEndY < -14, `Expected diagonal tail distal vertex near (-24, -18), got (${tailEndX.toFixed(2)}, ${tailEndY.toFixed(2)})`);
  const detachedTip: any[] = [{ kind: 'circle', cx: -40, cy: -4, r: 5, fill: '#FDE68A', partRole: 'tail_tip' }];
  const [tipRootX, tipRootY] = resolveShapeBucketProximalPivot(detachedTip, tailEndX, tailEndY, 1.5);
  assert.ok(tipRootX < -30 && Number.isFinite(tipRootY), `Expected valid proximal root for detached tail_tip, got (${tipRootX.toFixed(2)}, ${tipRootY.toFixed(2)})`);

  // 3. F08-S11: turning/spinning procedural character keeps visual body scale >= 0.78 & uses radial gradient on back-view dark hair
  const spinRec = createRun7RecordingMockCtx();
  const capturedScales: Array<[number, number]> = [];
  const origScale = spinRec.ctx.scale.bind(spinRec.ctx);
  spinRec.ctx.scale = (sx: number, sy: number) => {
    capturedScales.push([sx, sy]);
    return origScale(sx, sy);
  };
  let radialGradCount = 0;
  const origRadGrad = spinRec.ctx.createRadialGradient.bind(spinRec.ctx);
  spinRec.ctx.createRadialGradient = (...args: Parameters<CanvasRenderingContext2D['createRadialGradient']>) => {
    radialGradCount++;
    return origRadGrad(...args);
  };
  drawBlueprint2dScene({
    ctx: spinRec.ctx,
    width: 1080,
    height: 1920,
    shot: {
      title: 'Turner',
      narration: 'Back-view orbit test.',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'turner',
          name: 'Turner',
          characterPreset: 'aarav',
          action: 'spinning',
          position: 'center',
        } as any,
      ],
    },
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  const charRootScales = capturedScales.filter(([sx, sy]) => Math.abs(sy) > 0.5 && Math.abs(Math.abs(sx) / sy) > 0.4 && Math.abs(Math.abs(sx) / sy) < 1.2);
  assert.ok(
    charRootScales.every(([sx, sy]) => Math.abs(sx) / Math.abs(sy) >= 0.75),
    `Expected no pancake horizontal squash (< 0.75x) during spinning turn, got ratios=${charRootScales.map(([sx, sy]) => (Math.abs(sx) / Math.abs(sy)).toFixed(2)).join(',')}`,
  );
  assert.ok(radialGradCount >= 2, `Expected radial shading gradients on back-view turning head, got ${radialGradCount}`);

  // 4. F10-S06: d-only yellow zigzag path (omitting kind!) still triggers caption-safe clipping <= 78% height
  const zigRec = createRun7RecordingMockCtx();
  const clipRects: Array<{ y: number; h: number }> = [];
  let lastRect: { y: number; h: number } | null = null;
  const origRect = zigRec.ctx.rect.bind(zigRec.ctx);
  zigRec.ctx.rect = (x: number, y: number, w: number, h: number) => {
    lastRect = { y, h };
    return origRect(x, y, w, h);
  };
  const origClip = zigRec.ctx.clip.bind(zigRec.ctx);
  zigRec.ctx.clip = (...args: any[]) => {
    if (lastRect) clipRects.push(lastRect);
    return origClip(...args);
  };
  drawBlueprint2dScene({
    ctx: zigRec.ctx,
    width: 1280,
    height: 720,
    shot: {
      title: 'D-Only Zigzag',
      narration: 'Clip tall d-only zigzag above captions.',
      hideHud: false,
      hideCaption: false,
      backgroundShapes: [
        { d: 'M 40 20 L 60 80 L 40 100 L 60 95', stroke: '#FACC15', fill: 'none' } as any,
      ],
    } as any,
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
  });
  assert.ok(
    clipRects.some((r) => r.y >= 0 && r.h > 40 && r.y + r.h <= Math.ceil(720 * 0.78)),
    `Expected d-only zigzag path to trigger caption-safe decor clip rect (<= 78% height), got ${JSON.stringify(clipRects)}`,
  );

  // 5. F10-S10: bottom_left front_overlay prop avoids face-clearance demotion when character stands at center
  const sanitized = sanitizeBlueprintShotSpec(
    {
      title: 'Corner Check',
      narration: 'Corner mapping test.',
      characters: [{ id: 'hero', name: 'Hero', position: 'center', x: 0.5, y: 0.65 }],
      props: [
        { type: 'star_icon', position: 'bottom_left', layer: 'front_overlay' },
        { type: 'star_icon', position: 'bottom_right', layer: 'front_overlay' },
      ],
    } as any,
    { shotIndex: 0, forceRun: true },
  );
  assert.equal(sanitized.props?.[0]?.layer, 'front_overlay', 'Expected bottom_left front_overlay prop to remain in its lower-left quadrant (not falsely demoted as center face overlap)');
  assert.equal(sanitized.props?.[1]?.layer, 'front_overlay', 'Expected bottom_right front_overlay prop to remain in its lower-right quadrant (not falsely demoted as center face overlap)');
});

test('116. Exact 2D affine matrix verification for F08-S02 single forearm rotation, F08-S03 2-bone/missing-forearm weld, F10-S10 7-position quadrant layout & F10-S08 continuous audio lock', () => {
  type Mat = [number, number, number, number, number, number];
  const mul = (a: Mat, b: Mat): Mat => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const pt = (m: Mat, x: number, y: number) => ({
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  });
  const makeMatrixRecorder = (w: number, h: number) => {
    let m: Mat = [1, 0, 0, 1, 0, 0];
    const stack: Mat[] = [];
    const arcs: Array<{ fill: any; angDeg: number; x: number; y: number }> = [];
    const texts: Array<{ text: string; xPct: number; yPct: number }> = [];
    let fillStyle: any = '#000';
    let strokeStyle: any = '#000';
    const noop = () => {};
    const grad = { addColorStop: noop };
    const ctx: any = {
      canvas: { width: w, height: h },
      save: () => stack.push([...m] as Mat),
      restore: () => { if (stack.length) m = stack.pop()!; },
      translate: (x: number, y: number) => { m = mul(m, [1, 0, 0, 1, x, y]); },
      rotate: (r: number) => { const c = Math.cos(r), s = Math.sin(r); m = mul(m, [c, s, -s, c, 0, 0]); },
      scale: (x: number, y?: number) => { m = mul(m, [x, 0, 0, y ?? x, 0, 0]); },
      transform: (a: number, b: number, c: number, d: number, e: number, f: number) => { m = mul(m, [a, b, c, d, e, f]); },
      setTransform: noop,
      getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
      get fillStyle() { return fillStyle; }, set fillStyle(v: any) { fillStyle = v; },
      get strokeStyle() { return strokeStyle; }, set strokeStyle(v: any) { strokeStyle = v; },
      lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over', font: '16px sans-serif',
      textAlign: 'left', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter', lineDashOffset: 0,
      shadowColor: 'transparent', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
      createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({}),
      beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, bezierCurveTo: noop, quadraticCurveTo: noop, arcTo: noop,
      arc: (x: number, y: number) => {
        const p = pt(m, x, y);
        arcs.push({ fill: fillStyle, angDeg: (Math.atan2(m[1], m[0]) * 180) / Math.PI, x: p.x, y: p.y });
      },
      ellipse: noop, rect: noop, roundRect: noop,
      fill: noop, stroke: noop, clip: noop, clearRect: noop, fillRect: noop, strokeRect: noop,
      setLineDash: noop, drawImage: noop,
      measureText: (t: string) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 4 }),
      fillText: (t: string, x: number, y: number) => {
        const p = pt(m, x, y);
        texts.push({ text: String(t), xPct: (p.x / w) * 100, yPct: (p.y / h) * 100 });
      },
      strokeText: noop,
    };
    return { ctx: ctx as CanvasRenderingContext2D, arcs, texts };
  };

  // 1. F08-S02: right_upper_arm -45deg + right_forearm -120deg must compose ONCE to ~-165deg (never double-rotated ~+70deg / -290deg)
  const s02 = makeMatrixRecorder(1080, 1920);
  drawBlueprint2dScene({
    ctx: s02.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
    shot: {
      title: '16 joint partKeyframes',
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'hero',
          name: 'Hero',
          style: 'custom',
          position: 'center',
          scale: 1.0,
          customShapes: [
            { kind: 'rect', x: 0, y: -12, w: 30, h: 42, fill: '#334155', partRole: 'torso' },
            { kind: 'circle', cx: 0, cy: -60, r: 16, fill: '#f1c27d', partRole: 'head' },
            { kind: 'rect', x: 20, y: -18, w: 10, h: 24, fill: '#7c3aed', partRole: 'right_upper_arm' },
            { kind: 'rect', x: 20, y: 6, w: 8, h: 22, fill: '#d97706', partRole: 'right_forearm' },
            { kind: 'circle', cx: 20, cy: 22, r: 5, fill: '#22c55e', partRole: 'right_hand' },
          ],
          partKeyframes: [
            { t: 0, partRole: 'right_upper_arm', rotationDeg: -45 },
            { t: 1, partRole: 'right_upper_arm', rotationDeg: -45 },
            { t: 0, partRole: 'right_forearm', rotationDeg: -120 },
            { t: 1, partRole: 'right_forearm', rotationDeg: -120 },
          ],
        } as any,
      ],
    },
  });
  const upperCap = s02.arcs.find((a) => a.fill === '#7c3aed');
  const handArcs = s02.arcs.filter((a) => a.fill === '#22c55e');
  assert.ok(upperCap && Math.abs(upperCap.angDeg - -45) <= 6, `Expected right_upper_arm near -45deg, got ${upperCap?.angDeg?.toFixed(1)}`);
  assert.ok(handArcs.length >= 2, `Expected wrist cap + hand circle inside forearm transform, got ${handArcs.length}`);
  for (const ha of handArcs) {
    assert.ok(Math.abs(ha.angDeg - -165) <= 6, `Expected hand/wrist nested inside single -120deg forearm bend (~-165deg, NOT double-rotated), got ${ha.angDeg.toFixed(1)}`);
  }

  // 2. F08-S03: arm omitting forearm (upper_arm + hand only) & stroke-only limb still gets welded wrist cap
  const s03 = makeMatrixRecorder(1080, 1920);
  drawBlueprint2dScene({
    ctx: s03.ctx,
    width: 1080,
    height: 1920,
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
    shot: {
      title: 'Two-part arm',
      narration: '',
      hideHud: true,
      hideCaption: true,
      characters: [
        {
          id: 'hero2',
          name: 'Hero2',
          style: 'custom',
          position: 'center',
          customShapes: [
            { kind: 'rect', x: 0, y: -12, w: 30, h: 42, fill: '#334155', partRole: 'torso' },
            { kind: 'circle', cx: 0, cy: -60, r: 16, fill: '#f1c27d', partRole: 'head' },
            { kind: 'line', x1: -18, y1: -16, x2: -24, y2: 12, stroke: '#9333ea', strokeWidth: 6, partRole: 'left_upper_arm' },
            { kind: 'circle', cx: -32, cy: 26, r: 5, fill: '#10b981', partRole: 'left_hand' },
          ],
        } as any,
      ],
    },
  });
  assert.ok(s03.arcs.some((a) => a.fill === '#9333ea' || a.fill === '#10b981'), 'Expected joint caps on stroke-only upper_arm + directly welded hand');

  // 3. F10-S10: all 7 named positions in 1280x720 default scale occupy distinct rows and lanes
  const named = ['left', 'center', 'right', 'top_left', 'top_right', 'bottom_left', 'bottom_right'];
  const s10 = makeMatrixRecorder(1280, 720);
  drawBlueprint2dScene({
    ctx: s10.ctx,
    width: 1280,
    height: 720,
    sceneProgress: 0.5,
    localSec: 0.5,
    globalSec: 0.5,
    ...run7ScenePalette,
    driverState: run7BaseDriver,
    shot: {
      title: 'Named Positions',
      hideHud: false,
      hideCaption: false,
      props: named.map((pos) => ({ id: 'p_' + pos, type: 'star_icon', position: pos, label: pos })),
    } as any,
  });
  const byLabel = new Map(s10.texts.filter((t) => named.includes(t.text)).map((t) => [t.text, t]));
  assert.equal(byLabel.size, 7, `Expected all 7 named prop labels rendered, got ${Array.from(byLabel.keys()).join(',')}`);
  assert.ok(byLabel.get('top_left')!.xPct < 30 && byLabel.get('top_left')!.yPct < 42, `top_left misplaced: ${JSON.stringify(byLabel.get('top_left'))}`);
  assert.ok(byLabel.get('top_right')!.xPct > 70 && byLabel.get('top_right')!.yPct < 42, `top_right misplaced: ${JSON.stringify(byLabel.get('top_right'))}`);
  assert.ok(byLabel.get('left')!.xPct < 30 && byLabel.get('left')!.yPct > 45 && byLabel.get('left')!.yPct < 66, `left misplaced: ${JSON.stringify(byLabel.get('left'))}`);
  assert.ok(byLabel.get('center')!.xPct > 40 && byLabel.get('center')!.xPct < 60, `center misplaced: ${JSON.stringify(byLabel.get('center'))}`);
  assert.ok(byLabel.get('right')!.xPct > 70 && byLabel.get('right')!.yPct > 45 && byLabel.get('right')!.yPct < 66, `right misplaced: ${JSON.stringify(byLabel.get('right'))}`);
  assert.ok(byLabel.get('bottom_left')!.xPct < 30 && byLabel.get('bottom_left')!.yPct > 68, `bottom_left misplaced: ${JSON.stringify(byLabel.get('bottom_left'))}`);
  assert.ok(byLabel.get('bottom_right')!.xPct > 70 && byLabel.get('bottom_right')!.yPct > 68, `bottom_right misplaced: ${JSON.stringify(byLabel.get('bottom_right'))}`);

  // 4. F10-S08: 40-turn 16.0s shot preserves 60.0s total and 16.0s shot duration under continuous audioDurationSec=56.5
  const turns40 = Array.from({ length: 40 }, (_, i) => ({ speaker: i % 2 ? 'A' : 'B', text: 'Turn ' + (i + 1), startSec: i * 0.4, endSec: (i + 1) * 0.4 }));
  const sb = {
    title: 'F10-S08 Continuous Audio',
    scenes: [
      { id: 's1', title: 'S1', durationSec: 22, narration: 'Opening narration text for scene one.' },
      { id: 's2', title: 'S2', durationSec: 16, narration: 'Dialogue shot.', customAnim: { blueprintShot: { dialogueTurns: turns40 } } },
      { id: 's3', title: 'S3', durationSec: 22, narration: 'Closing narration text for scene three.' },
    ],
  } as any;
  const tlCont = compileTimedStoryboard(sb, 56.5, 'storytelling', 0, 0);
  assert.ok(tlCont.totalDurationSec >= 60.0, `Expected totalDurationSec >= 60.0s under continuous 56.5s audio with 40-turn shot, got ${tlCont.totalDurationSec}`);
  assert.ok(tlCont.scenes[1].durationSec >= 16.0, `Expected 40-turn shot >= 16.0s under continuous audio, got ${tlCont.scenes[1].durationSec}`);
  const tlLocked = compileTimedStoryboard(sb, null, 'storytelling', 0, 0, [20, 12.5, 24], 0);
  assert.ok(tlLocked.scenes[1].durationSec >= 16.0, `Expected 40-turn shot >= 16.0s under locked per-shot audio, got ${tlLocked.scenes[1].durationSec}`);
});

test('117. Universal zero-hardcode invariants across arbitrary shot IDs, names, scales (0.4..2.5), yaw angles, 4 aspect ratios & randomized dialogue counts', () => {
  // Deterministic PRNG so assertions are reproducible across every run
  let seed = 0x51a7f3c1;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const randRange = (lo: number, hi: number) => lo + (hi - lo) * rand();

  // 1. Universal bounded turnYaw projection across 0..360 deg (zero pancake collapse)
  for (let yaw = 0; yaw <= 360; yaw += 15) {
    const turn = computeCharacterTurnTransform({
      action: 'spinning',
      turnYaw: yaw,
      sceneProgress: yaw / 360,
      globalSec: 1.2,
    });
    const bounded = computeBoundedTurnBodyScaleX(turn.foreshortenX);
    assert.ok(bounded >= 0.72 && bounded <= 1.0, `Bounded turn scale out of range at yaw=${yaw}: ${bounded}`);
  }

  // 2. Universal hierarchical forward kinematics for randomized leg/arm bone geometry & scales (0.4..2.5)
  for (let i = 0; i < 6; i++) {
    const sc = randRange(0.4, 2.5);
    const upperAngDeg = Math.round(randRange(-175, 175));
    const foreAngDeg = Math.round(randRange(-175, 175));
    const randShotId = `arbitrary_${Math.floor(rand() * 1e6)}`;
    const randName = `Entity_${Math.floor(rand() * 1e6)}`;
    const rec = createRun7RecordingMockCtx();
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width: 1080,
      height: 1920,
      sceneProgress: rand(),
      localSec: 0.4,
      globalSec: 0.4,
      ...run7ScenePalette,
      driverState: run7BaseDriver,
      shot: {
        id: randShotId,
        title: `Random IK ${i}`,
        narration: '',
        hideHud: true,
        hideCaption: true,
        characters: [
          {
            id: `c_${i}`,
            name: randName,
            style: 'custom',
            scale: sc,
            customShapes: [
              { kind: 'rect', x: 0, y: -12, w: 28, h: 42, fill: '#334155', partRole: 'torso' },
              { kind: 'circle', cx: 0, cy: -58, r: 15, fill: '#f1c27d', partRole: 'head' },
              { kind: 'line', x1: 16, y1: -16, x2: 24, y2: 6, stroke: '#6366f1', strokeWidth: 6, partRole: 'right_upper_arm' },
              { kind: 'line', x1: 24, y1: 6, x2: 30, y2: 26, stroke: '#f59e0b', strokeWidth: 5, partRole: 'right_forearm' },
              { kind: 'circle', cx: 30, cy: 30, r: 5, fill: '#10b981', partRole: 'right_hand' },
              { kind: 'line', x1: -8, y1: 18, x2: -10, y2: 46, stroke: '#475569', strokeWidth: 7, partRole: 'left_thigh' },
              { kind: 'rect', x: -12, y: 66, w: 14, h: 8, fill: '#0f172a', partRole: 'left_foot' },
            ],
            partKeyframes: [
              { t: 0, partRole: 'right_upper_arm', rotationDeg: upperAngDeg },
              { t: 1, partRole: 'right_upper_arm', rotationDeg: upperAngDeg },
              { t: 0, partRole: 'right_forearm', rotationDeg: foreAngDeg },
              { t: 1, partRole: 'right_forearm', rotationDeg: foreAngDeg },
            ],
          } as any,
        ],
      } as any,
    });
    assert.ok(rec.rotates.every((r) => Number.isFinite(r)), `Non-finite rotation at scale=${sc.toFixed(2)}`);
  }

  // 3. Universal off-center custom rig bbox centerX & tall height measurement (10..1200 shapes)
  const offCenterX = Math.round(randRange(18, 42));
  const shapes1200: any[] = [];
  for (let i = 0; i < 1200; i++) {
    const gx = (i % 40) - 20;
    const gy = Math.floor(i / 40) - 15;
    shapes1200.push({ kind: 'rect', x: offCenterX + gx * 1.4, y: gy * 1.4 - 40, w: 1.2, h: 1.2, fill: '#38bdf8' });
  }
  const m1200 = measureCharacterHeadTopOffsetUnits({ id: 'rand_grid', name: 'RandomGrid', style: 'custom', customShapes: shapes1200 } as any);
  assert.ok(m1200.headCenterLocalX > offCenterX * 0.5, `Expected off-center 1200-shape rig centerX near +${offCenterX}, got ${m1200.headCenterLocalX.toFixed(1)}`);
  assert.ok(m1200.headTopUnitsFromFoot >= 24 && m1200.headTopUnitsFromFoot <= 340, `Expected bounded headTopUnitsFromFoot, got ${m1200.headTopUnitsFromFoot}`);

  // 4. Universal safe-zone bands & 7 named positions across ALL 4 aspect ratios (9:16, 16:9, 1:1, 4:5)
  const aspects: Array<[number, number]> = [
    [1080, 1920],
    [1280, 720],
    [1080, 1080],
    [1080, 1350],
  ];
  const named = ['top_left', 'top_right', 'left', 'center', 'right', 'bottom_left', 'bottom_right'];
  for (const [w, h] of aspects) {
    const zones = resolveViewportSafeZones({
      width: w,
      height: h,
      shot: { title: `Safe ${w}x${h}`, narration: 'Check bands.' },
      brandName: 'Brand',
    });
    assert.ok(zones.decorMinY > zones.headerBottomPx, `Expected decorMinY > headerBottomPx for ${w}x${h}`);
    assert.ok(zones.decorMaxY < zones.captionTopPx && zones.decorMaxY > zones.decorMinY, `Invalid decor band for ${w}x${h}: ${JSON.stringify(zones)}`);
    const coords = named.map((pos) => resolveNamedViewportPositionFraction(pos, w, h));
    for (let a = 0; a < coords.length; a++) {
      for (let b = a + 1; b < coords.length; b++) {
        const dist = Math.hypot(coords[a].xNorm - coords[b].xNorm, coords[a].yNorm - coords[b].yNorm);
        assert.ok(dist >= 0.18, `Named positions ${named[a]} & ${named[b]} clustered on ${w}x${h}: dist=${dist.toFixed(3)}`);
      }
    }
  }

  // 5. Universal duration lock for arbitrary dialogue-heavy shots across randomized durations
  for (let trial = 0; trial < 4; trial++) {
    const d1 = Math.round(randRange(8, 18));
    const d2 = Math.round(randRange(12, 24));
    const d3 = Math.round(randRange(8, 18));
    const sum = d1 + d2 + d3;
    const turnsN = 10 + Math.floor(rand() * 40);
    const turns = Array.from({ length: turnsN }, (_, k) => ({
      speaker: k % 2 ? 'X' : 'Y',
      text: `Line ${k}`,
      startSec: (k * d2) / turnsN,
      endSec: ((k + 1) * d2) / turnsN,
    }));
    const arbSb = {
      title: `RandomTimeline_${trial}`,
      scenes: [
        { id: `u_${trial}_0`, title: 'A', durationSec: d1, narration: 'Alpha beat.' },
        { id: `u_${trial}_1`, title: 'B', durationSec: d2, narration: 'Beta beat.', customAnim: { blueprintShot: { dialogueTurns: turns } } },
        { id: `u_${trial}_2`, title: 'C', durationSec: d3, narration: 'Gamma beat.' },
      ],
    } as any;
    const tl = compileTimedStoryboard(arbSb, Math.max(5, sum - 4.5), 'storytelling', 0, 0);
    assert.ok(tl.totalDurationSec >= sum, `Trial ${trial}: expected total >= ${sum}, got ${tl.totalDurationSec}`);
    assert.ok(tl.scenes[1].durationSec >= d2, `Trial ${trial}: expected ${turnsN}-turn shot >= ${d2}, got ${tl.scenes[1].durationSec}`);
  }
});







