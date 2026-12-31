import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUniversalAiDirectorPrompt,
  mapDirectorAudioMood,
  mapDirectorEmotion,
  mapDirectorTransition,
  synthesizeParametricPropShapes,
} from './parametricSynthesisEngine';
import {
  validateAndRepairStoryboardJson,
  type BlueprintPropSpec,
} from './mp4DirectorService';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { parseAndValidatePresetJson } from './cinemaStyleStore';
import { sanitizeBlueprintShotSpec } from './blueprintContractSanitizer';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';

function createNoopCtx(): CanvasRenderingContext2D {
  const mockGrad = { addColorStop: () => {} };
  return {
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
    createLinearGradient: () => mockGrad,
    createRadialGradient: () => mockGrad,
  } as unknown as CanvasRenderingContext2D;
}

test('buildUniversalAiDirectorPrompt uses custom-first omniflow-master-blueprint-v5, Dynamic Visual Brief, Engine-Mode selector, Explicit Numeric Overrides, and zero legacy template bias', () => {
  const prompt = buildUniversalAiDirectorPrompt();
  assert.ok(prompt.includes('omniflow-master-blueprint-v5'));
  assert.ok(prompt.includes('STEP 1'));
  assert.ok(prompt.includes('STEP 2'));
  assert.ok(prompt.includes('Dynamic Visual Brief'));
  assert.ok(prompt.includes('ENGINE-MODE SELECTOR'));
  assert.ok(prompt.includes('Explicit Numeric Overrides'));
  assert.ok(prompt.includes('omniflow_blueprint.json'));
  assert.ok(prompt.includes('YouTube/Reels SEO Pack'));
  assert.ok(prompt.includes('#RRGGBB'));
  assert.ok(prompt.includes('relativeTiming'));
  assert.ok(prompt.includes('wordTriggers'));
  assert.ok(prompt.includes('tubeVariableRadius'));
  assert.ok(prompt.includes('clipPlane'));
  assert.ok(prompt.includes('instancedMesh'));
  assert.ok(prompt.includes('extrudePath2d'));
  assert.ok(prompt.includes('canvasAtlas2x2'));
  assert.ok(prompt.includes('lazyDispose'));
  for (const leaked of ['Arjuna', 'golden_rath', 'celestial_bow', 'aurora_story_stage', 'story_guide', 'golden_compass_orb', '"schemaVersion": "4.4"']) {
    assert.ok(!prompt.includes(leaked), `prompt must NOT leak legacy template motif "${leaked}"`);
  }
});

test('synthesizeParametricPropShapes generates rich custom silhouettes for all 18 v4.4 Type->Theme combinations', () => {
  const pairs: Array<[BlueprintPropSpec['type'], string]> = [
    ['chariot', 'golden_rath'],
    ['chariot', 'royal_chariot'],
    ['vehicle', 'modern_car'],
    ['bow', 'celestial_bow'],
    ['bow', 'wooden_longbow'],
    ['weapon', 'royal_sword'],
    ['weapon', 'katana'],
    ['weapon', 'spear'],
    ['throne', 'royal_gold_throne'],
    ['furniture', 'wooden_seat'],
    ['furniture', 'stone_altar'],
    ['instrument', 'bamboo_flute'],
    ['instrument', 'conch_shankh'],
    ['instrument', 'sitar'],
    ['instrument', 'war_drum'],
    ['tree', 'banyan'],
    ['tree', 'pine'],
    ['tree', 'ashram_grove'],
  ];

  for (const [type, theme] of pairs) {
    const shapes = synthesizeParametricPropShapes({ type, theme, color: '#D97706' });
    assert.ok(shapes && shapes.length >= 2, `${type}/${theme} must synthesize >=2 vector shapes`);
  }
});

test('v4.4 pure helper mappers cover emotion, transition, and audioMood accurately', () => {
  assert.deepEqual(mapDirectorEmotion('calm'), { expression: 'calm', facialExpression: 'neutral' });
  assert.deepEqual(mapDirectorEmotion('fierce'), { expression: 'serious', facialExpression: 'angry' });
  assert.deepEqual(mapDirectorEmotion('determined'), { expression: 'confident', facialExpression: 'focused' });
  assert.deepEqual(mapDirectorEmotion('sorrow'), { expression: 'serious', facialExpression: 'sad' });
  assert.deepEqual(mapDirectorEmotion('joyful'), { expression: 'happy', facialExpression: 'happy' });

  assert.equal(mapDirectorTransition('crossfade'), 'smooth_fade');
  assert.equal(mapDirectorTransition('cut'), 'cut');
  assert.equal(mapDirectorTransition('zoom_dissolve'), 'zoom_through');

  assert.equal(mapDirectorAudioMood('epic_war'), 'cinematic_rise');
  assert.equal(mapDirectorAudioMood('triumphant'), 'cinematic_rise');
  assert.equal(mapDirectorAudioMood('serene_flute'), 'vedic_tanpura');
  assert.equal(mapDirectorAudioMood('tense_mystery'), 'mystery_suspense');
});

test('v4.4 full pipeline preserves schemaVersion 4.4, separates narration vs dialogue+speaker, wires holding/emotion/transition/audioMood/horses/crowd, and handles multi-instance props & placement precedence', () => {
  const sampleV44 = {
    schemaVersion: '4.4',
    presetName: 'Kurukshetra Resolve',
    brandName: 'Sanatan Studio',
    footerHandle: '@SanatanStudio',
    audioMood: 'epic_war',
    format: { aspectRatio: '16:9' },
    assetLibrary: {
      characters: {
        krishna: {
          name: 'Krishna',
          appearance: {
            build: 'slender',
            skinTone: '#3B6EA5',
            hairStyle: 'flowing',
            hairColor: '#111827',
            headgear: 'crown',
            outfitStyle: 'draped_silk',
            primaryColor: '#F59E0B',
            accentColor: '#38BDF8',
          },
        },
        arjuna: {
          name: 'Arjuna',
          appearance: {
            build: 'muscular',
            skinTone: '#D4956A',
            hairStyle: 'tied_bun',
            hairColor: '#1E1B18',
            headgear: 'crown',
            outfitStyle: 'royal_armor',
            primaryColor: '#B91C1C',
            accentColor: '#FBBF24',
          },
        },
      },
      props: {
        gandiva_bow: { type: 'bow', theme: 'celestial_bow', color: '#F59E0B' },
        war_rath: { type: 'chariot', theme: 'golden_rath', color: '#D97706' },
        grove_tree: { type: 'tree', theme: 'ashram_grove', color: '#15803D' },
      },
    },
    shots: [
      {
        shotId: 'shot_1',
        durationSec: 5,
        narration: 'Upon the field of Dharma, the golden chariot comes to a halt.',
        dialogue: 'Lift your bow, Partha, and see the truth beyond doubt.',
        speaker: 'krishna',
        emotion: 'fierce',
        transition: 'zoom_dissolve',
        background: {
          skyTop: '#0F172A',
          skyBottom: '#F97316',
          horizonColor: '#FDE68A',
          groundColor: '#78350F',
          terrainStyle: 'plains',
        },
        crowd: { count: 6, role: 'Soldier', style: 'royal_armor' },
        characters: [
          {
            assetRef: 'krishna',
            characterId: 'krishna',
            pose: 'seated',
            action: 'driving',
            x: 0.78, // Intentionally too far from chariot at 0.45 -> should align within ±0.06
          },
          {
            assetRef: 'arjuna',
            characterId: 'arjuna',
            pose: 'standing',
            action: 'talking',
            holding: 'gandiva_bow',
            x: 0.25,
            y: 0.82,
          },
          {
            id: 'elder_scout',
            characterId: 'elder_scout',
            pose: 'standing',
            action: 'idle',
            facing: 'front', // Explicit facing must ALWAYS win
            x: 0.84,
            y: 0.82,
          },
        ],
        props: [
          { propId: 'main_chariot', assetRef: 'war_rath', x: 0.45, y: 0.74, horses: 2 },
          { propId: 'tree_left', assetRef: 'grove_tree', x: 0.12, y: 0.76 },
          { propId: 'tree_right', assetRef: 'grove_tree', x: 0.88, y: 0.76 },
        ],
      },
    ],
  };

  const jsonStr = JSON.stringify(sampleV44);

  // 1. parseAndValidatePresetJson
  const presetRes = parseAndValidatePresetJson(jsonStr);
  assert.equal(presetRes.ok, true);
  if (presetRes.ok) {
    assert.equal(presetRes.preset.schemaVersion, '4.4');
    assert.equal(presetRes.preset.audio.bgmMode, 'cinematic_rise');
    assert.equal(presetRes.preset.audio.bgmEnabled, true);

    const shot1 = presetRes.preset.shots![0];
    assert.equal(shot1.narration, 'Upon the field of Dharma, the golden chariot comes to a halt.');
    assert.equal(shot1.dialogue, 'Lift your bow, Partha, and see the truth beyond doubt.');
    assert.equal(shot1.speakerCharacterId, 'krishna');
    assert.equal(shot1.transition, 'zoom_through');
    assert.ok(shot1.dialogueTurns && shot1.dialogueTurns.length === 2);
    assert.equal(shot1.dialogueTurns![1].speakerCharacterId, 'krishna');

    const krishna = shot1.characters!.find((c) => c.characterId === 'krishna')!;
    const arjuna = shot1.characters!.find((c) => c.characterId === 'arjuna')!;
    const scout = shot1.characters!.find((c) => c.characterId === 'elder_scout')!;

    // Emotion mapping
    assert.equal(krishna.facialExpression, 'angry');
    assert.equal(arjuna.expression, 'serious');

    // Holding hand lock
    assert.equal(arjuna.handGesture, 'holding_prop');
    const heldBow = shot1.props!.find(
      (p) => typeof p.attachTo === 'object' && p.attachTo?.characterId === 'arjuna' && p.attachTo?.socket === 'rightHandSocket',
    );
    assert.ok(heldBow, 'holding: gandiva_bow must wire a bow prop onto rightHandSocket');
    assert.equal(heldBow!.type, 'bow');
    assert.equal(heldBow!.theme, 'celestial_bow');

    // Horses expansion
    const horses = shot1.props!.filter((p) => p.species === 'horse');
    assert.equal(horses.length, 2, 'horses: 2 on chariot must expand 2 horse quadruped props');

    // Crowd expansion (6 depth-layered crowd characters)
    const crowdChars = shot1.characters!.filter((c) => String(c.characterId).startsWith('auto_crowd_'));
    assert.equal(crowdChars.length, 6, 'crowd: 6 must expand 6 depth-layered crowd characters');
    assert.ok(crowdChars.every((c) => c.zLayer === 'back' && c.y! < 0.75), 'crowd stays in background depth band');

    // Seated chariot x proximity (±0.06)
    const chariotProp = shot1.props!.find((p) => p.propId === 'main_chariot')!;
    assert.ok(
      Math.abs(krishna.x! - chariotProp.x!) <= 0.061,
      `seated rider krishna.x (${krishna.x}) must stay within ±0.06 of chariot x (${chariotProp.x})`,
    );

    // Explicit facing precedence vs auto-facing on talking
    assert.equal(arjuna.facing, 'right', 'standing character with omitted facing & action talking faces nearest counterpart');
    assert.equal(scout.facing, 'front', 'explicit facing must ALWAYS take precedence');

    // Multiple prop instances with unique propIds referencing same assetRef
    const leftTree = shot1.props!.find((p) => p.propId === 'tree_left');
    const rightTree = shot1.props!.find((p) => p.propId === 'tree_right');
    assert.ok(leftTree && rightTree, 'both tree instances with unique propIds must be preserved');
    assert.equal(leftTree!.assetRef, 'grove_tree');
    assert.equal(rightTree!.assetRef, 'grove_tree');
    assert.notEqual(leftTree!.x, rightTree!.x);

    // End-to-end canvas render without errors
    const ctx = createNoopCtx();
    drawBlueprint2dScene({
      ctx,
      width: 1280,
      height: 720,
      shot: shot1,
      driverState: {
        mouthOpenness: 0.45,
        viseme: 'aa',
        blinkAmount: 0,
        headTiltRad: 0,
        energyPulse: 0.25,
        gestureBoost: 0.4,
        impactBoost: 0,
        customOverlayDraws: [],
      },
      globalSec: 1.5,
      localSec: 1.5,
      sceneProgress: 0.3,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      accentColor: '#F59E0B',
      metallicAccent: '#FDE68A',
      shotSpeaker: 'male',
    });
  }

  // 2. validateAndRepairStoryboardJson
  const dirRes = validateAndRepairStoryboardJson(jsonStr, DEFAULT_BRAND_PROFILE);
  assert.equal(dirRes.ok, true);
  assert.equal(dirRes.normalized?.schemaVersion, '4.4');
  assert.equal(dirRes.normalized?.audio?.bgmMode, 'cinematic_rise');
  assert.equal(dirRes.normalized?.scenes?.[0]?.customAnim?.blueprintShot?.dialogue, 'Lift your bow, Partha, and see the truth beyond doubt.');

  // 3. validateAndAutoFixBlueprint
  const valRes = validateAndAutoFixBlueprint(jsonStr);
  assert.equal(valRes.ok, true);
  assert.equal(valRes.fixedObject?.schemaVersion, '4.4');

  // 4. sanitizeBlueprintShotSpec directly on seated within ±0.06 must preserve exact x
  const exactSeated = sanitizeBlueprintShotSpec(
    {
      narration: 'Seated near driver offset.',
      props: [{ propId: 'c1', type: 'chariot', x: 0.45, y: 0.74 }],
      characters: [{ id: 'driver', pose: 'seated', action: 'driving', x: 0.49, y: 0.66 }],
    },
    { aspectRatio: '16:9', forceRun: true },
  );
  assert.equal(exactSeated.characters![0].x, 0.49, 'seated character already within ±0.06 keeps authored x');
});
