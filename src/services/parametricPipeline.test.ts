import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUniversalAiDirectorPrompt,
  hasExplicitCustomBackgroundVectors,
  hasExplicitCustomCharacterVectors,
  hasParametricAppearanceDna,
  repairAndParseBlueprintJson,
  synthesizeParametricBackground,
  synthesizeParametricCharacterViews,
  synthesizeParametricPropShapes,
} from './parametricSynthesisEngine';
import {
  buildCustomShapeFillStyle,
  drawBlueprint2dScene,
  resolveEntityMultiViewShapes,
} from './blueprint2dSceneEngine';
import { normalizeUniversalBlueprintGradient } from './blueprintCinematicFx';
import {
  normalizeBlueprint,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import { parseAndValidatePresetJson } from './cinemaStyleStore';
import { sanitizeBlueprintShotSpec } from './blueprintContractSanitizer';
import type {
  BlueprintCharacterSpec,
  BlueprintPropSpec,
  BlueprintShotSpec,
} from './mp4DirectorService';

function createGradientTrackingMockCtx() {
  const linearCalls: Array<[number, number, number, number]> = [];
  const radialCalls: Array<[number, number, number, number, number, number]> = [];
  const colorStops: Array<[number, string]> = [];
  const mockGrad = {
    addColorStop: (offset: number, color: string) => {
      colorStops.push([offset, color]);
    },
  };
  const ctx = {
    canvas: { width: 1080, height: 1920 },
    save: () => {},
    restore: () => {},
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
    fill: () => {},
    stroke: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    fillText: () => {},
    strokeText: () => {},
    measureText: (txt: string) => ({ width: txt.length * 10 }),
    setLineDash: () => {},
    drawImage: () => {},
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => {
      linearCalls.push([x0, y0, x1, y1]);
      return mockGrad;
    },
    createRadialGradient: (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) => {
      radialCalls.push([x0, y0, r0, x1, y1, r1]);
      return mockGrad;
    },
  } as unknown as CanvasRenderingContext2D;

  return { ctx, linearCalls, radialCalls, colorStops };
}

test('Parametric Character Synthesizer generates multi-view anatomy from appearance DNA without overwriting custom vectors', () => {
  const builds = ['muscular', 'slender', 'heavy', 'child'] as const;
  for (const build of builds) {
    const charSpec: BlueprintCharacterSpec = {
      id: `hero_${build}`,
      name: `Hero ${build}`,
      appearance: {
        build,
        skinTone: '#D99B72',
        hairStyle: 'flowing',
        hairColor: '#1E293B',
        beardStyle: build === 'child' ? 'none' : 'royal',
        headgear: build === 'muscular' ? 'crown' : build === 'slender' ? 'turban' : 'none',
        outfitStyle: build === 'muscular' ? 'royal_armor' : 'draped_silk',
        primaryColor: '#4338CA',
        accentColor: '#F59E0B',
        auraColor: '#38BDF8',
      },
    };
    assert.equal(hasExplicitCustomCharacterVectors(charSpec), false);
    assert.equal(hasParametricAppearanceDna(charSpec), true);

    const views = synthesizeParametricCharacterViews(charSpec);
    assert.ok(views, `${build} should synthesize parametric views`);
    assert.ok(views!.front && views!.front.length >= 10, `${build} should synthesize rich front view`);
    assert.ok(views!.side && views!.side.length >= 10, `${build} should synthesize side profile view`);
    assert.ok(views!.back && views!.back.length >= 8, `${build} should synthesize back view`);

    // Back view must strictly omit facial eyes/mouth/eyebrows
    const backFacialParts = views!.back!.filter((s) =>
      ['eyes', 'mouth', 'eyebrows'].includes(String(s.partRole || '')),
    );
    assert.equal(backFacialParts.length, 0, `${build} back view must omit eyes/mouth`);

    // Front view should include aura glow when auraColor is specified
    const auraShapes = views!.front!.filter((s) => s.partRole === 'aura');
    assert.ok(auraShapes.length >= 1, `${build} front view should include aura glow`);
  }

  // Build sizing check: muscular shoulder/chest width wider than slender and child
  const muscularViews = synthesizeParametricCharacterViews({
    appearance: { build: 'muscular', outfitStyle: 'royal_armor', primaryColor: '#1D4ED8' },
  });
  const slenderViews = synthesizeParametricCharacterViews({
    appearance: { build: 'slender', outfitStyle: 'kurta', primaryColor: '#1D4ED8' },
  });
  const musTorso = muscularViews?.front?.find((s) => s.partRole === 'torso' || s.partRole === 'chest');
  const slenTorso = slenderViews?.front?.find((s) => s.partRole === 'torso' || s.partRole === 'chest');
  assert.ok(musTorso && slenTorso);
  assert.ok((musTorso.w || 40) > (slenTorso.w || 30), 'muscular build should have broader upper torso than slender');

  // Strict Custom Override Rule: explicit views / customShapes must NEVER be overwritten
  const customMarkerShape = {
    kind: 'rect' as const,
    partRole: 'torso' as const,
    x: 0,
    y: -50,
    w: 44,
    h: 66,
    fill: '#123456',
  };
  const customChar: BlueprintCharacterSpec = {
    id: 'custom_warrior',
    appearance: {
      build: 'muscular',
      outfitStyle: 'royal_armor',
      primaryColor: '#FF0000',
    },
    customShapes: [customMarkerShape],
  };
  assert.equal(hasExplicitCustomCharacterVectors(customChar), true);
  const resolvedCustom = resolveEntityMultiViewShapes(customChar, { isBackView: false });
  assert.ok(resolvedCustom.shapes);
  assert.equal(resolvedCustom.shapes!.length, 1);
  assert.equal(resolvedCustom.shapes![0].fill, '#123456');
});

test('Parametric Prop Synthesizer supports all categories and respects strict custom override rule', () => {
  const propSpecs: BlueprintPropSpec[] = [
    { type: 'vehicle', theme: 'futuristic_rover', color: '#2563EB' },
    { type: 'chariot', theme: 'golden_rath', color: '#D97706' },
    { type: 'weapon', theme: 'royal_sword', color: '#E2E8F0' },
    { type: 'bow', theme: 'celestial_dhanush', color: '#F59E0B' },
    { type: 'furniture', theme: 'wooden_desk', color: '#92400E' },
    { type: 'throne', theme: 'ivory_imperial', color: '#7C2D12' },
    { type: 'instrument', theme: 'classical_sitar', color: '#B45309' },
    { type: 'tree', theme: 'autumn_maple', color: '#EA580C' },
  ];

  for (const prop of propSpecs) {
    const shapes = synthesizeParametricPropShapes(prop);
    assert.ok(shapes && shapes.length >= 4, `prop type "${prop.type}" should synthesize parametric shapes`);
    if (prop.type === 'vehicle' || prop.type === 'chariot') {
      const wheelShapes = shapes!.filter((s) => String(s.partRole || '').includes('wheel'));
      assert.ok(wheelShapes.length >= 2, `${prop.type} must synthesize front/back wheel partRoles`);
    }
    if (prop.type === 'bow') {
      const stringShape = shapes!.find((s) => s.partRole === 'string');
      assert.ok(stringShape, 'bow prop must synthesize bow string partRole');
    }
  }

  // Strict Custom Override Rule on props
  const customProp: BlueprintPropSpec = {
    type: 'chariot',
    theme: 'golden_rath',
    color: '#D97706',
    customShapes: [{ kind: 'circle', x: 0, y: 0, r: 22, fill: '#00FFAA' }],
  };
  const resolvedProp = resolveEntityMultiViewShapes(customProp, { isBackView: false });
  assert.ok(resolvedProp.shapes);
  assert.equal(resolvedProp.shapes!.length, 1);
  assert.equal(resolvedProp.shapes![0].fill, '#00FFAA');
});

test('Universal Gradient & Background Parser handles hex, CSS gradients, gradient objects, and atmospheric parallax layers without clobbering custom scenes', () => {
  // 1. Gradient parsing across formats
  const cssLinear = normalizeUniversalBlueprintGradient('linear-gradient(135deg, #0F172A 0%, #312E81 100%)');
  assert.ok(cssLinear);
  assert.equal(cssLinear.type, 'linear');
  assert.equal(cssLinear.stops.length, 2);

  const cssRadialAt = normalizeUniversalBlueprintGradient('radial-gradient(circle at 25% 30%, #FDE68A 0%, #1E1B4B 100%)');
  assert.ok(cssRadialAt);
  assert.equal(cssRadialAt.type, 'radial');
  assert.equal(cssRadialAt.cx, 0.25);
  assert.equal(cssRadialAt.cy, 0.3);

  const { ctx, linearCalls, radialCalls, colorStops } = createGradientTrackingMockCtx();
  const objLinearStyle = buildCustomShapeFillStyle(ctx, {
    fill: {
      type: 'linear',
      x1: 0,
      y1: 0,
      x2: 1,
      y2: 0.5,
      stops: [
        { offset: 0, color: '#0B1026' },
        { offset: 1, color: '#4338CA' },
      ],
    },
  }, 100, 80, 40);
  assert.ok(objLinearStyle && typeof objLinearStyle === 'object');
  assert.equal(linearCalls.length, 1);
  assert.equal(colorStops.length, 2);

  const objRadialStyle = buildCustomShapeFillStyle(ctx, {
    fill: {
      type: 'radial',
      cx: 50,
      cy: 25,
      r: 0.6,
      stops: [
        { offset: 0, color: '#FEF08A' },
        { offset: 1, color: '#00000000' },
      ],
    },
  }, 200, 100, 50);
  assert.ok(objRadialStyle && typeof objRadialStyle === 'object');
  assert.equal(radialCalls.length, 1);

  // 2. Atmospheric synthesis & end-to-end canvas draw with zero white-screen errors
  const shot: BlueprintShotSpec = {
    narration: 'Dawn breaks over majestic peaks.',
    background: 'blank_canvas',
    skyTop: '#0F172A',
    skyBottom: '#F59E0B',
    horizonColor: '#FDE68A',
    groundColor: '#1E293B',
    sunPosition: 'top_right',
    terrainStyle: 'mountains',
    characters: [
      {
        id: 'traveler',
        name: 'Aarav',
        appearance: {
          build: 'slender',
          skinTone: '#E0AC69',
          hairStyle: 'short',
          hairColor: '#111827',
          outfitStyle: 'kurta',
          primaryColor: '#0EA5E9',
          accentColor: '#FACC15',
        },
        action: 'talking',
        x: 0.35,
        y: 0.82,
      },
    ],
    props: [
      {
        id: 'sit1',
        type: 'instrument',
        theme: 'sitar',
        color: '#D97706',
        x: 0.68,
        y: 0.78,
      },
    ],
  };

  assert.equal(hasExplicitCustomBackgroundVectors(shot as unknown as Record<string, unknown>), false);
  const synthBg = synthesizeParametricBackground(shot);
  assert.ok(synthBg.canvasGradient, 'atmospheric synthesis produces sky gradient');
  assert.ok(synthBg.layers.length >= 3, 'atmospheric synthesis produces multi-layer parallax terrain/sun');

  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot,
    driverState: {
      mouthOpenness: 0.4,
      viseme: 'aa',
      blinkAmount: 0,
      headTiltRad: 0.02,
      energyPulse: 0.3,
      gestureBoost: 0.5,
      impactBoost: 0,
      customOverlayDraws: [],
    },
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.35,
    primaryBg: '#0B1026',
    secondaryBg: '#1E1B4B',
    accentColor: '#F59E0B',
    metallicAccent: '#FDE68A',
    shotSpeaker: 'male',
  });
  assert.ok(linearCalls.length >= 2, 'drawBlueprint2dScene executes sky & shape linear gradients cleanly');

  // 3. Strict Custom Background Override Rule
  const customBgShot = {
    skyTop: '#FF0000',
    terrainStyle: 'mountains',
    backgroundShapes: [{ kind: 'rect' as const, x: 50, y: 50, w: 100, h: 100, fill: '#0A0A0A' }],
  };
  assert.equal(hasExplicitCustomBackgroundVectors(customBgShot), true);
  const normCustomBg = normalizeBlueprint({
    shots: [
      {
        id: 's1',
        narration: 'Custom backdrop untouched',
        background: customBgShot,
      },
    ],
  }) as { shots: Array<Record<string, unknown>> };
  assert.equal(Array.isArray(normCustomBg.shots[0].layers), false, 'custom backgroundShapes must NOT have atmospheric layers injected over them');
});

test('Truncated & Malformed JSON Repair fixes markdown fences, trailing commas, smart quotes, comments, and unclosed brackets', () => {
  const malformedAndTruncated = `Sure! Here is your custom OmniFlow blueprint:
\`\`\`json
{
  // Generated with v4.4 lightweight schema
  “presetName”: “Sky Kingdom”,
  "assets": {
    "characters": {
      "arjun": {
        "name": "Arjun",
        "appearance": {
          "build": "muscular",
          "outfitStyle": "royal_armor",
          "primaryColor": "#1E3A8A",
          "accentColor": "#F59E0B",
        },
      }
    },
  },
  "shots": [
    {
      "narration": "Victory awaits on the horizon!",
      "camera": "zoom_in",
      "background": {
        "skyTop": "#0B1026",
        "skyBottom": "#F97316",
        "terrainStyle": "mountains",
      },
      "characters": [
        { "assetRef": "arjun", "action": "talking" },
      ],
      "props": [
        { "type": "chariot", "theme": "golden_rath", "color": "#D97706"
`;

  const repaired = repairAndParseBlueprintJson(malformedAndTruncated);
  assert.equal(repaired.ok, true, 'truncated + fenced + smart-quoted + trailing-comma JSON must repair cleanly');
  if (repaired.ok) {
    assert.equal(repaired.wasTruncated, true);
    assert.equal(repaired.parsed.presetName, 'Sky Kingdom');
  }

  // End-to-end import through parseAndValidatePresetJson + validateAndAutoFixBlueprint
  const presetRes = parseAndValidatePresetJson(malformedAndTruncated);
  assert.equal(presetRes.ok, true);
  if (presetRes.ok) {
    assert.ok(presetRes.preset.shots && presetRes.preset.shots.length === 1);
    assert.equal(presetRes.preset.shots![0].cameraMove, 'zoom_in', 'camera alias should normalize to cameraMove');
    assert.ok(presetRes.preset.assetLibrary?.characters?.arjun, 'assets.characters should normalize to assetLibrary.characters');
    assert.equal(presetRes.preset.shots![0].props?.[0]?.type, 'chariot');
    assert.equal(presetRes.preset.shots![0].props?.[0]?.theme, 'golden_rath');
    assert.ok(presetRes.preset.shots![0].layers && presetRes.preset.shots![0].layers.length >= 2, 'atmospheric background should synthesize parallax layers');
  }

  const validatorRes = validateAndAutoFixBlueprint(malformedAndTruncated);
  assert.equal(validatorRes.ok, true);
  assert.ok(validatorRes.autoFixes.some((f) => f.code === 'JSON_TRUNCATION_REPAIRED'));
});

test('Schema Alias Normalization & Physics Guardrails handle Auto-Seat Alignment, seatOffset lock, and Auto-Facing Dialogue', () => {
  // 1. Alias normalization (`assets` <-> `assetLibrary`, `layers` <-> `shapes`, `camera` <-> `cameraMove`)
  const normalized = normalizeBlueprint({
    assets: {
      characters: [{ id: 'maya', name: 'Maya', appearance: { build: 'slender', primaryColor: '#EC4899' } }],
    },
    shots: [
      {
        narration: 'Maya walks into the studio.',
        camera: { move: 'pan_right', zoom: 1.15 },
        shapes: [{ kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#111827' }],
        layers: [{ id: 'fg', zDepth: 20, layers: [{ kind: 'circle', x: 20, y: 20, r: 10, fill: '#FBBF24' }] }],
      },
    ],
  }) as unknown as { assetLibrary: { characters: Record<string, unknown> }; shots: Array<Record<string, unknown>> };

  assert.ok(normalized.assetLibrary?.characters?.maya, 'array assets.characters converts into keyed assetLibrary map');
  assert.equal(normalized.shots[0].cameraMove, 'pan_right');
  assert.ok(Array.isArray(normalized.shots[0].backgroundShapes));

  // 2. Auto-Seat Alignment snaps sunken/omitted seated rider inside vehicle cabin bounds, while respecting seatOffset lock
  const seatedShot = sanitizeBlueprintShotSpec(
    {
      narration: 'Riding across the bridge.',
      props: [{ id: 'ch1', type: 'chariot', x: 0.5, y: 0.78 }],
      characters: [
        { id: 'unaligned_driver', pose: 'seated', action: 'driving', x: 0.5, y: 0.92 },
        { id: 'locked_rider', pose: 'seated', x: 0.54, y: 0.55, seatOffset: { y: -0.23 } },
      ],
    },
    { aspectRatio: '16:9', forceRun: true },
  );
  assert.ok(seatedShot.characters);
  assert.ok(
    seatedShot.characters![0].y! >= 0.45 && seatedShot.characters![0].y! <= 0.77,
    `unaligned seated rider should snap inside vehicle cabin bounds (got ${seatedShot.characters![0].y})`,
  );
  assert.equal(
    seatedShot.characters![1].y,
    0.55,
    'explicit seatOffset lock must preserve exact authored Y without auto-snapping',
  );

  // 3. Auto-Facing Dialogue orients two standing characters toward each other when talking without explicit facing
  const dialogueShot = sanitizeBlueprintShotSpec(
    {
      narration: 'Good morning, let us discuss the plan!',
      characters: [
        { id: 'c1', name: 'Kabir', position: 'left', x: 0.26, y: 0.82, action: 'talking' },
        { id: 'c2', name: 'Meera', position: 'right', x: 0.74, y: 0.82, action: 'idle' },
      ],
    },
    { aspectRatio: '16:9', forceRun: true },
  );
  assert.equal(dialogueShot.characters![0].facing, 'right');
  assert.equal(dialogueShot.characters![1].facing, 'left');

  // Explicit facing is always respected
  const explicitFacingShot = sanitizeBlueprintShotSpec(
    {
      narration: 'Addressing the audience directly.',
      characters: [
        { id: 'c1', position: 'left', x: 0.26, y: 0.82, action: 'talking', facing: 'front' },
        { id: 'c2', position: 'right', x: 0.74, y: 0.82, action: 'idle', facing: 'front' },
      ],
    },
    { aspectRatio: '16:9', forceRun: true },
  );
  assert.equal(explicitFacingShot.characters![0].facing, 'front');
  assert.equal(explicitFacingShot.characters![1].facing, 'front');
});

test('buildUniversalAiDirectorPrompt supports scoped modes and documents omniflow-master-blueprint-v5 traits cleanly', () => {
  const fullPrompt = buildUniversalAiDirectorPrompt('full');
  assert.ok(fullPrompt.includes('omniflow-master-blueprint-v5'));
  assert.ok(fullPrompt.includes('Dynamic Visual Brief'));
  assert.ok(fullPrompt.includes('cameraMove'));
  assert.ok(fullPrompt.includes('volumetric_25d'));
  assert.ok(fullPrompt.includes('2d_sky_3d_mid_2d_front'));
  assert.ok(fullPrompt.includes('main_stage_01'));
  assert.ok(fullPrompt.includes('speaker_a'));
  assert.ok(fullPrompt.includes('topic_prop_01'));
  for (const mode of ['2d', '25d', '3d', 'hybrid'] as const) {
    const scoped = buildUniversalAiDirectorPrompt(mode);
    assert.ok(scoped.length < fullPrompt.length, `Scoped prompt (${mode}) must be smaller than full`);
  }
});
