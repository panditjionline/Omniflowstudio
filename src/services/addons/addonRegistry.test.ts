import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractOptionalRootAddonKeys,
  hasAddonData,
  normalizeBlueprintAddons,
  runAddonSafe,
} from './addonRegistry';
import {
  createCompactAiBuilderContract,
  normalizeBlueprint,
} from '../blueprintSchemaValidator';
import {
  buildCurrentStudioPresetFile,
  BUILTIN_CINEMA_STYLES,
} from '../cinemaStyleStore';
import type { NormalizedStoryboardDoc } from '../mp4DirectorService';

test('hasAddonData returns false for legacy v4/v5 shots', () => {
  const legacyShot = {
    shotId: 'shot_1',
    durationSec: 4.5,
    sceneType: 'vedic_frame',
    background: 'blank_canvas',
    depthOfField: { focusZ: 0.4, blurPx: 2 },
    particleEmitters: [{ shape: 'spark', count: 12, vx: 1, vy: -2, gravity: 0.5 }],
    backgroundShapes: [
      {
        kind: 'circle',
        cx: 50,
        cy: 40,
        r: 10,
        keyframes: [{ t: 0, opacity: 0 }, { t: 1, opacity: 1, easing: 'ease_out' }],
      },
    ],
  };
  assert.equal(hasAddonData(legacyShot), false);
  assert.equal(hasAddonData(null), false);
  assert.equal(hasAddonData(undefined), false);
});

test('hasAddonData returns true for each optional add-on category', () => {
  assert.equal(hasAddonData({ engineLayer: 'webgl_3d' }), true);
  assert.equal(hasAddonData({ engineLayer: '2d' }), false);
  assert.equal(hasAddonData({ addons: { colorGrading: true } }), true);
  assert.equal(hasAddonData({ addons: { colorGrading: false } }), false);
  assert.equal(hasAddonData({ colorGrading: { contrast: 1.1 } }), true);
  assert.equal(hasAddonData({ shake: { amp: 6, freq: 8 } }), true);
  assert.equal(hasAddonData({ camera: { shake: { amp: 4 } } }), true);
  assert.equal(hasAddonData({ depthOfField: { focalY: 0.55 } }), true);
  assert.equal(hasAddonData({ depthOfField: { blurAmount: 2.5 } }), true);
  assert.equal(hasAddonData({ particleEmitters: [{ shape: 'line' }] }), true);
  assert.equal(hasAddonData({ particleEmitters: [{ shape: 'glow' }] }), true);
  assert.equal(hasAddonData({ particleEmitters: [{ shape: 'circle', turbulence: 0.6 }] }), true);
  assert.equal(hasAddonData({ particleEmitters: [{ shape: 'circle', trailLength: 18 }] }), true);
  assert.equal(hasAddonData({ webgl3d: { meshes: [] } }), true);
  assert.equal(hasAddonData({ scene3d: { lights: [] } }), true);
  assert.equal(
    hasAddonData({
      backgroundShapes: [{ kind: 'rect', keyframes: [{ t: 0, blur: 3 }] }],
    }),
    true,
  );
  assert.equal(
    hasAddonData({
      props: [{ customShapes: [{ kind: 'rect', keyframes: [{ t: 0, clipProgress: 0.5 }] }] }],
    }),
    true,
  );
  assert.equal(
    hasAddonData({
      characters: [{ keyframes: [{ t: 0, shadowBlur: 6, cubicBezier: [0.2, 0, 0.8, 1] }] }],
    }),
    true,
  );
  assert.equal(
    hasAddonData({
      backgroundShapes: [{ kind: 'group', children: [{ kind: 'rect', keyframes: [{ t: 0, spring: { stiffness: 120 } }] }] }],
    }),
    true,
  );
});

test('runAddonSafe isolates thrown errors and returns fallback', () => {
  const originalWarn = console.warn;
  let warnCount = 0;
  console.warn = () => {
    warnCount += 1;
  };
  try {
    const out = runAddonSafe(
      'test_faulty_addon_unit',
      () => {
        throw new Error('boom');
      },
      'safe_fallback',
    );
    assert.equal(out, 'safe_fallback');
    assert.equal(warnCount, 1);

    const ok = runAddonSafe('test_healthy_addon_unit', () => 42, 0);
    assert.equal(ok, 42);
  } finally {
    console.warn = originalWarn;
  }
});

test('normalizeBlueprintAddons preserves legacy blueprints untouched without injecting keys', () => {
  const legacy = {
    schemaVersion: 'omniflow-master-blueprint-v5',
    shots: [
      {
        shotId: 's1',
        durationSec: 4,
        backgroundShapes: [{ kind: 'rect', x: 10, y: 10, w: 20, h: 20 }],
        depthOfField: { focusZ: 0.5, blurPx: 3 },
      },
    ],
  };
  const out = normalizeBlueprintAddons(legacy);
  assert.equal(out, legacy);
  assert.equal('engineLayer' in out, false);
  assert.equal('addons' in out, false);
  assert.equal('colorGrading' in out, false);
  assert.deepEqual(out.shots[0].depthOfField, { focusZ: 0.5, blurPx: 3 });
});

test('normalizeBlueprintAddons clamps optional add-on bounds and handles circular refs', () => {
  const bp: Record<string, unknown> = {
    engineLayer: 'WEBGL_3D',
    addons: { colorGrading: true, badFlag: 'yes' },
    colorGrading: {
      contrast: 9,
      saturation: -1,
      brightness: 0.01,
      vignette: 3,
      tintHex: '#ffaa0088',
      tintOpacity: 0.95,
    },
    webgl3d: { resolutionScale: 2.0, meshes: [] },
    shots: [
      {
        shotId: 's1',
        shake: { amp: 99, freq: -5, startT: 0.7, endT: 0.2 },
        camera: {
          depthOfField: { focusZ: 0.4, focalY: 1.8, blurAmount: 24 },
        },
        particleEmitters: [
          { shape: 'LINE', turbulence: 10, trailLength: 250 },
        ],
        backgroundShapes: [
          {
            kind: 'rect',
            keyframes: [
              {
                t: 0,
                blur: 99,
                strokeWidth: 999,
                clipProgress: -0.4,
                shadowBlur: 55,
                fill: ' #112233 ',
                cubicBezier: [-0.5, 5, 1.5, -5],
                spring: { stiffness: 9000, damping: -1, mass: 0 },
              },
            ],
          },
        ],
      },
    ],
  };
  // Add circular self-reference to verify no stack overflow.
  bp.selfRef = bp;

  const out = normalizeBlueprintAddons(bp) as Record<string, unknown>;
  assert.equal(out.engineLayer, 'webgl_3d');
  assert.deepEqual(out.addons, { colorGrading: true });
  assert.deepEqual(out.colorGrading, {
    contrast: 2.5,
    saturation: 0,
    brightness: 0.2,
    vignette: 1,
    tintOpacity: 0.6,
  });
  assert.deepEqual(out.webgl3d, { resolutionScale: 1.0, meshes: [] });

  const shot = (out.shots as Array<Record<string, unknown>>)[0];
  assert.deepEqual(shot.shake, { amp: 40, freq: 0, startT: 0.7, endT: 0.7 });
  assert.deepEqual((shot.camera as Record<string, unknown>).depthOfField, {
    focusZ: 0.4,
    focalY: 1,
    blurAmount: 6,
  });
  assert.deepEqual((shot.particleEmitters as Array<Record<string, unknown>>)[0], {
    shape: 'line',
    turbulence: 2,
    trailLength: 80,
  });
  const kf = (
    ((shot.backgroundShapes as Array<Record<string, unknown>>)[0].keyframes as Array<
      Record<string, unknown>
    >)[0]
  );
  assert.equal(kf.blur, 8);
  assert.equal(kf.strokeWidth, 40);
  assert.equal(kf.clipProgress, 0);
  assert.equal(kf.shadowBlur, 18);
  assert.equal(kf.fill, '#112233');
  assert.deepEqual(kf.cubicBezier, [0, 2, 1, -2]);
  assert.deepEqual(kf.spring, { stiffness: 1000, damping: 0.1, mass: 0.1 });
});

test('normalizeBlueprint connects to normalizeBlueprintAddons and contract exposes optionalAddons', () => {
  const normalized = normalizeBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v5',
    colorGrading: { contrast: 4.5, tintHex: '#abcdef', tintOpacity: 0.8 },
    shots: [
      {
        shotId: 's1',
        durationSec: 4,
        shake: { amp: 120, freq: 12, startT: 0.8, endT: 0.3 },
      },
    ],
  }) as Record<string, unknown>;

  assert.deepEqual(normalized.colorGrading, {
    contrast: 2.5,
    tintHex: '#ABCDEF',
    tintOpacity: 0.6,
  });
  const shot = (normalized.shots as Array<Record<string, unknown>>)[0];
  assert.deepEqual(shot.shake, { amp: 40, freq: 12, startT: 0.8, endT: 0.8 });

  const contract = createCompactAiBuilderContract();
  assert.ok(contract.optionalAddons, 'optionalAddons block should exist');
  assert.equal(contract.optionalAddons.status, 'optional_opt_in_addon_layer');
  assert.ok('universalKeyframesPlus' in contract.optionalAddons);
  assert.ok('particleEmittersPlus' in contract.optionalAddons);
  assert.ok('cameraLensRig' in contract.optionalAddons);
  assert.ok('colorGrading' in contract.optionalAddons);
  assert.ok('webgl3d' in contract.optionalAddons);
});

test('buildCurrentStudioPresetFile includes _aiBuilderContract.optionalAddons and passes root addon keys only when present', () => {
  const baseStoryboard: NormalizedStoryboardDoc = {
    title: 'Phase 1 Test',
    caption: 'Test',
    visual: 'Simple test frame',
    language: 'hindi_devanagari',
    preset: 'custom_topic',
    tone: 'neutral',
    narration: 'नमस्ते',
    scenes: [
      {
        scene_type: 'cosmic_hook',
        camera_move: 'static',
        duration_sec: 4,
        kicker: '',
        caption: 'Test',
        narration: 'नमस्ते',
        elevenlabs_script: 'नमस्ते',
        houses: [],
        accent_keyword: 'none',
        durationSec: 4,
        title: 'Test',
        visual: 'Simple test frame',
        slices: [],
      } as unknown as NormalizedStoryboardDoc['scenes'][number],
    ],
  } as NormalizedStoryboardDoc;

  const legacyExport = buildCurrentStudioPresetFile({
    style: BUILTIN_CINEMA_STYLES[0],
    aspectRatio: '9:16',
    resolution: '1080p',
    fps: 60,
    voiceMode: 'hi_madhur_male',
    bgmMode: 'none',
    cinemaSfx: false,
    captionPillStyle: 'glass_cinema',
    glowIntensity: 0.6,
    isStyleLocked: false,
    storyboard: baseStoryboard,
    includeShots: true,
  });
  assert.ok(legacyExport._aiBuilderContract?.optionalAddons);
  assert.equal('engineLayer' in legacyExport, false);
  assert.equal('colorGrading' in legacyExport, false);
  assert.equal('webgl3d' in legacyExport, false);

  const addonStoryboard = {
    ...baseStoryboard,
    engineLayer: '2d',
    addons: { colorGrading: true },
    colorGrading: { contrast: 1.15, vignette: 0.25 },
  } as NormalizedStoryboardDoc;
  const addonExport = buildCurrentStudioPresetFile({
    style: BUILTIN_CINEMA_STYLES[0],
    aspectRatio: '9:16',
    resolution: '1080p',
    fps: 60,
    voiceMode: 'hi_madhur_male',
    bgmMode: 'none',
    cinemaSfx: false,
    captionPillStyle: 'glass_cinema',
    glowIntensity: 0.6,
    isStyleLocked: false,
    storyboard: addonStoryboard,
    includeShots: true,
  });
  assert.equal(addonExport.engineLayer, '2d');
  assert.deepEqual(addonExport.addons, { colorGrading: true });
  assert.deepEqual(addonExport.colorGrading, { contrast: 1.15, vignette: 0.25 });
  assert.deepEqual(extractOptionalRootAddonKeys(baseStoryboard), {});
});
