import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LIGHTING_MOOD_PRESETS,
  resolveGenreLightingMoodPreset,
  isHeroCelShadedPropKind,
  extractPracticalSceneLights,
  resolveCharacterPracticalLighting,
} from './blueprintLightingMoods';
import {
  shouldRebakeStaticBackground,
  drawSoftHeroRimHalo,
  drawEnvironmentalRimSpill,
  drawLightingMoodAtmosphere,
  drawCrispDirectionalRimEdge,
  drawPropTwoToneCelOverlay,
} from './blueprintCinematicFx';
import {
  buildCurrentStudioPresetFile,
  BUILTIN_CINEMA_STYLES,
  createSampleMasterBlueprintFile,
  loadSavedVolumetricRenderMode,
} from './cinemaStyleStore';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';

test('P2: all 6 lighting mood presets use strictly 6-digit hex colors and numeric opacities', () => {
  const expectedKeys = [
    'sacred_warm',
    'noir_cool',
    'neon_cyber',
    'daylight_soft',
    'dramatic_rim',
    'flat_studio',
  ] as const;
  for (const key of expectedKeys) {
    const p = LIGHTING_MOOD_PRESETS[key];
    assert.ok(p, `missing preset ${key}`);
    assert.match(p.keyColor, /^#[0-9A-Fa-f]{6}$/);
    assert.match(p.midColor, /^#[0-9A-Fa-f]{6}$/);
    assert.match(p.hazeColor, /^#[0-9A-Fa-f]{6}$/);
    assert.match(p.rimColor, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(p.keyOpacity >= 0 && p.keyOpacity <= 1);
    assert.ok(p.midOpacity >= 0 && p.midOpacity <= 1);
    assert.ok(p.hazeOpacity >= 0 && p.hazeOpacity <= 1);
    assert.ok(p.vignetteOpacity >= 0 && p.vignetteOpacity <= 1);
  }
});

test('P2: resolveGenreLightingMoodPreset routes genres distinctly and isHeroCelShadedPropKind filters hero props', () => {
  assert.equal(resolveGenreLightingMoodPreset({ sceneType: 'cartoon_story' }, 'temple', false).moodKey, 'sacred_warm');
  assert.equal(resolveGenreLightingMoodPreset({ sceneType: 'cartoon_story' }, 'abstract_glow', false).moodKey, 'neon_cyber');
  assert.equal(resolveGenreLightingMoodPreset({ sceneType: 'cartoon_story' }, 'modern_office', false).moodKey, 'noir_cool');
  assert.equal(resolveGenreLightingMoodPreset({ sceneType: 'cartoon_story' }, 'minimal_studio', true).moodKey, 'flat_studio');
  assert.equal(resolveGenreLightingMoodPreset({ sceneType: 'cartoon_story', lightingMood: 'golden_hour' }, 'office', true).moodKey, 'sacred_warm');

  assert.equal(isHeroCelShadedPropKind('bike'), true);
  assert.equal(isHeroCelShadedPropKind('wallet'), true);
  assert.equal(isHeroCelShadedPropKind('cloud'), false);
});

test('P2: shouldRebakeStaticBackground caches steady frames and rebakes on shot/camera/DoF threshold delta', () => {
  const baseCam = {
    stageScale: 1.0,
    bgScale: 1.04,
    offsetX: 0,
    offsetY: 0,
    orbitDeg: 0,
    pitchDeg: 0,
    rotationRad: 0,
    dofBlurPx: 1.2,
  };
  const prev = { key: 'shot_1', width: 1080, height: 1920, cam: baseCam };

  assert.equal(shouldRebakeStaticBackground(null, 'shot_1', 1080, 1920, baseCam), true);
  // Tiny sub-threshold jitter reuses cached offscreen bake
  assert.equal(
    shouldRebakeStaticBackground(prev, 'shot_1', 1080, 1920, {
      ...baseCam,
      offsetX: 0.8,
      offsetY: -0.9,
      orbitDeg: 0.5,
      dofBlurPx: 1.35,
    }),
    false,
  );
  // Shot change, dimension change, or meaningful camera/DoF change triggers rebake
  assert.equal(shouldRebakeStaticBackground(prev, 'shot_2', 1080, 1920, baseCam), true);
  assert.equal(shouldRebakeStaticBackground(prev, 'shot_1', 720, 1280, baseCam), true);
  assert.equal(
    shouldRebakeStaticBackground(prev, 'shot_1', 1080, 1920, { ...baseCam, offsetX: 3.2 }),
    true,
  );
  assert.equal(
    shouldRebakeStaticBackground(prev, 'shot_1', 1080, 1920, { ...baseCam, dofBlurPx: 2.0 }),
    true,
  );
});

test('P2: schema v5 unification emits v5, keeps volumetric_25d default SSOT, and accepts v4 cleanly with zero schema warnings', () => {
  assert.equal(loadSavedVolumetricRenderMode(), 'volumetric_25d');

  const sample = createSampleMasterBlueprintFile();
  assert.equal(sample.schemaVersion, 'omniflow-master-blueprint-v5');

  const exported = buildCurrentStudioPresetFile({
    voiceMode: 'hi_madhur_male',
    bgmMode: 'auto_match',
    cinemaSfx: true,
    style: BUILTIN_CINEMA_STYLES[0],
    isStyleLocked: false,
  });
  assert.equal(exported.schemaVersion, 'omniflow-master-blueprint-v5');

  const v5Res = validateAndAutoFixBlueprint(
    JSON.stringify({ schemaVersion: 'omniflow-master-blueprint-v5', shots: [{ narration: 'Hello', durationSec: 3 }] }),
  );
  assert.equal(v5Res.warnings.some((w) => w.code === 'SCHEMA_VERSION_MISMATCH'), false);

  const v4Res = validateAndAutoFixBlueprint(
    JSON.stringify({ schemaVersion: 'omniflow-master-blueprint-v4', shots: [{ narration: 'Hello', durationSec: 3 }] }),
  );
  assert.equal(v4Res.warnings.some((w) => w.code === 'SCHEMA_VERSION_MISMATCH'), false);
});

function createRecordingCanvasCtx() {
  const counts = { stroke: 0, lineTo: 0, fill: 0, fillRect: 0 };
  const dummyGrad = { addColorStop: () => {} };
  const ctx = {
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    ellipse: () => {},
    arc: () => {},
    moveTo: () => {},
    lineTo: () => { counts.lineTo += 1; },
    rect: () => {},
    clip: () => {},
    closePath: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    fill: () => { counts.fill += 1; },
    fillRect: () => { counts.fillRect += 1; },
    stroke: () => { counts.stroke += 1; },
    createRadialGradient: () => dummyGrad,
    createLinearGradient: () => dummyGrad,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, counts };
}

test('Rim fix: drawSoftHeroRimHalo, drawEnvironmentalRimSpill, drawCrispDirectionalRimEdge, and drawPropTwoToneCelOverlay emit zero stroke calls', () => {
  const { ctx, counts } = createRecordingCanvasCtx();
  drawSoftHeroRimHalo(ctx, {
    cx: 360,
    cy: 640,
    radiusX: 70,
    radiusY: 110,
    lighting: {
      keyColor: '#FDE68A',
      keyOpacity: 0.22,
      rimColor: '#93C5FD',
      rimOpacity: 0.36,
      shadowColor: '#0F172A',
      shadowOpacity: 0.28,
      lightDir: { lx: -0.65, ly: -0.5, deg: -142, hasExplicit: true },
      enabled: true,
    } as never,
    entityFlipX: 1,
  });
  drawEnvironmentalRimSpill(ctx, {
    cx: 360,
    cy: 640,
    radiusX: 70,
    radiusY: 110,
    color: '#93C5FD',
    opacity: 0.24,
    lightDirX: 1,
  });
  drawCrispDirectionalRimEdge(ctx, {
    cx: 360,
    cy: 640,
    radiusX: 70,
    radiusY: 110,
    rimColor: '#FFFBEB',
    intensity: 0.8,
    lightDir: { angleDeg: -142, lx: -0.65, ly: -0.5, shadowSkewX: 0.2, shadowOffsetXRatio: 0.1, hasExplicit: true },
    shape: 'ellipse',
  });
  drawCrispDirectionalRimEdge(ctx, {
    cx: 360,
    cy: 640,
    radiusX: 70,
    radiusY: 110,
    rimColor: '#FFFBEB',
    intensity: 0.8,
    lightDir: { angleDeg: -142, lx: -0.65, ly: -0.5, shadowSkewX: 0.2, shadowOffsetXRatio: 0.1, hasExplicit: true },
    shape: 'rect',
  });
  drawPropTwoToneCelOverlay(ctx, {
    cx: 200,
    cy: 400,
    halfW: 50,
    halfH: 40,
    lightDir: { angleDeg: -142, lx: -0.65, ly: -0.5, shadowSkewX: 0.2, shadowOffsetXRatio: 0.1, hasExplicit: true },
  });
  assert.equal(counts.stroke, 0);
  assert.ok(counts.fill >= 2);
  assert.ok(counts.fillRect >= 3);
});

test('Lighting fix: dramatic_night and divine_glow moods emit zero hard polygon lineTo edges', () => {
  const { ctx, counts } = createRecordingCanvasCtx();
  drawLightingMoodAtmosphere({
    ctx,
    width: 1080,
    height: 1920,
    mood: 'dramatic_night',
    globalSec: 1.5,
    accent: '#38BDF8',
    metallic: '#94A3B8',
  });
  drawLightingMoodAtmosphere({
    ctx,
    width: 1080,
    height: 1920,
    mood: 'divine_glow',
    globalSec: 1.5,
    accent: '#F59E0B',
    metallic: '#FDE68A',
  });
  assert.equal(counts.lineTo, 0);
  assert.ok(counts.fillRect >= 3);
  assert.ok(counts.fill >= 3);
});

test('Practical lighting: detects yellow ceiling lamp and blue window and tints opposite characters distinctly', () => {
  const lights = extractPracticalSceneLights(
    {
      lightingMood: 'dramatic_night',
      backgroundShapes: [
        { id: 'ceiling_lamp_1', kind: 'circle', x: 0.2, y: 0.16, r: 0.04, fill: '#FBBF24' } as never,
        { id: 'moon_window_1', kind: 'rect', x: 0.8, y: 0.28, w: 0.22, h: 0.24, fill: '#93C5FD' } as never,
      ],
    },
    'custom',
    1080,
    1920,
    false,
  );
  assert.equal(lights.length, 2);
  assert.equal(lights[0].kind, 'lamp');
  assert.equal(lights[0].isWarm, true);
  assert.equal(lights[1].kind, 'window');
  assert.equal(lights[1].isWarm, false);

  const baseLighting = {
    keyColor: '#FFFFFF',
    keyOpacity: 0.12,
    rimColor: '#E2E8F0',
    rimOpacity: 0.16,
    twoToneColor: '#0F172A',
    twoToneOpacity: 0.18,
    shadowOpacity: 0.28,
    heroOnlyRim: false,
    isDaylight: false,
    lightDir: {
      angleDeg: -90,
      lx: 0,
      ly: -1,
      shadowSkewX: 0,
      shadowOffsetXRatio: 0,
      hasExplicit: false,
    },
  };
  const leftChar = resolveCharacterPracticalLighting(baseLighting, 240, 1200, lights, 1080, 1920);
  const rightChar = resolveCharacterPracticalLighting(baseLighting, 840, 1200, lights, 1080, 1920);
  assert.equal(leftChar.keyColor, '#FBBF24');
  assert.equal(leftChar.rimColor, '#93C5FD');
  assert.equal(rightChar.keyColor, '#93C5FD');
  assert.equal(rightChar.rimColor, '#FBBF24');
  assert.notEqual(Math.sign(leftChar.lightDir.lx), Math.sign(rightChar.lightDir.lx));
  // Ensure base object was not mutated
  assert.equal(baseLighting.keyColor, '#FFFFFF');

  // Verify built-in home_living fallback window aligns with the rendered right-wall window (~0.75 * width)
  const livingLights = extractPracticalSceneLights({}, 'home_living', 1080, 1920, false);
  const livingWin = livingLights.find((l) => l.kind === 'window');
  assert.ok(livingWin);
  assert.ok(Math.abs(livingWin.x - 1080 * 0.75) < 2);
  assert.ok(Math.abs(livingWin.y - 1920 * 0.28) < 2);
});
