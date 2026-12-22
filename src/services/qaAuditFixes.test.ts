import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBlueprintAssetLibraryShots } from './blueprintContractSanitizer';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { validateAndRepairStoryboardJson } from './mp4DirectorService';
import { compileTimedStoryboard } from './browserNativeMp4Engine';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';

test('resolveBlueprintAssetLibraryShots keeps shot-level backgroundShapes (including tail polygon) over overflow asset shapes', () => {
  const libShapes = Array.from({ length: 5 }, (_, i) => ({
    kind: 'circle' as const,
    cx: 10 + i,
    cy: 10,
    r: 2,
    fill: '#ffffff',
  }));
  const shotShapes = [
    ...Array.from({ length: 599 }, (_, i) => ({
      kind: 'circle' as const,
      cx: (i % 10) * 10,
      cy: 50,
      r: 1,
      fill: '#fde68a',
    })),
    {
      kind: 'polygon' as const,
      points: [
        [20, 20],
        [40, 20],
        [30, 40],
      ] as [number, number][],
      fill: '#1e293b',
    },
  ];
  const resolved = resolveBlueprintAssetLibraryShots(
    [
      {
        narration: 'Test shot',
        durationSec: 5,
        background: 'blank_canvas',
        backgroundAssetRef: 'stage',
        backgroundShapes: shotShapes,
      },
    ],
    {
      backgrounds: {
        stage: { backgroundShapes: libShapes },
      },
    },
  );
  const out = resolved[0].backgroundShapes || [];
  assert.equal(out.length, 600);
  assert.equal(out.some((s) => s.kind === 'polygon'), true);
});

test('validateAndRepairStoryboardJson preserves speechCadence & masteringCurve, fixes bgm conflict, warns on upload_bgm, and suppresses v4 legacy warnings', () => {
  const json = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'QA Check',
    language: 'hi',
    format: { aspectRatio: '9:16' },
    audio: {
      voiceMode: 'hi_madhur_male',
      speechCadence: 1.15,
      masteringCurve: 'transparent_broadcast_14lufs',
      bgmEnabled: true,
      bgmMode: 'none',
      cinemaSfx: true,
    },
    shots: [
      {
        narration: 'हर नया कदम आगे ले जाता है।',
        durationSec: 4,
        background: 'blank_canvas',
        transition: 'whip_pan',
      },
    ],
  });

  const rep = validateAndRepairStoryboardJson(json, DEFAULT_BRAND_PROFILE, {
    aspectRatio: '9:16',
    autoFixEnabled: true,
  });
  assert.equal(rep.ok, true);
  assert.equal(rep.normalized.audio?.bgmEnabled, false);
  assert.equal(rep.normalized.audio?.bgmMode, 'none');
  assert.equal(rep.normalized.audio?.speechCadence, 1.15);
  assert.equal(rep.normalized.audio?.masteringCurve, 'transparent_broadcast_14lufs');
  assert.equal(
    rep.warnings.some((w) => /Missing "caption"|Missing "visual"|Optional "slices"/.test(w)),
    false,
  );
  assert.equal(
    rep.warnings.some((w) => w.includes('bgmEnabled is true while audio.bgmMode is "none"')),
    true,
  );

  const compiled = compileTimedStoryboard(rep.normalized, undefined, undefined, undefined, undefined, null, undefined, null, null, true);
  assert.equal(compiled.scenes[0].transitionKind, 'glass_swipe');

  const uploadJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Upload BGM Check',
    format: { aspectRatio: '9:16' },
    audio: { bgmEnabled: true, bgmMode: 'upload_bgm' },
    shots: [{ narration: 'नमस्ते।', durationSec: 3, background: 'blank_canvas' }],
  });
  const uploadRep = validateAndRepairStoryboardJson(uploadJson, DEFAULT_BRAND_PROFILE, {
    aspectRatio: '9:16',
    autoFixEnabled: true,
  });
  assert.equal(
    uploadRep.warnings.some((w) => w.includes('upload_bgm')),
    true,
  );
});

test('validateAndAutoFixBlueprint catches audio conflicts, voice gender mismatch, character/prop conflicts, extreme zoom swings, and high density', () => {
  const report = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Audit Guards',
    language: 'mr',
    format: { aspectRatio: '9:16' },
    audio: {
      voiceMode: 'mr_marathi',
      bgmEnabled: true,
      bgmMode: 'none',
    },
    assetLibrary: {
      backgrounds: {
        stage: {
          backgroundShapes: Array.from({ length: 5 }, (_, i) => ({
            kind: 'circle',
            cx: i * 10,
            cy: 10,
            r: 2,
            fill: '#fff',
          })),
        },
      },
      characters: {
        guide: {
          name: 'Aarav',
          gender: 'male',
          voiceProfile: 'male_deep',
        },
      },
    },
    shots: [
      {
        narration: 'नमस्कार मित्रांनो.',
        durationSec: 5,
        speakerCharacterId: 'guide',
        background: 'blank_canvas',
        backgroundAssetRef: 'stage',
        backgroundShapes: Array.from({ length: 598 }, (_, i) => ({
          kind: 'circle',
          cx: i % 100,
          cy: 50,
          r: 1,
          fill: '#000',
        })),
        characters: [
          {
            characterId: 'guide',
            assetRef: 'guide',
            pose: 'seated',
            action: 'flying',
            expression: 'calm',
            facialExpression: 'laughing',
          },
          {
            characterId: 'other',
            pose: 'back_view',
            facing: 'right',
          },
        ],
        props: [
          {
            id: 'bike1',
            type: 'bike',
            attachTo: { characterId: 'guide', socket: 'rightHandSocket' },
          },
          {
            id: 'tree1',
            type: 'tree',
            trajectory: { type: 'homing', startT: 0, endT: 1, toX: 0.7, toY: 0.5 },
          },
        ],
        cameraKeyframes: [
          { t: 0, x: 50, y: 50, zoom: 0.6 },
          { t: 0.05, x: 50, y: 50, zoom: 3.5 },
        ],
        particleEmitters: Array.from({ length: 5 }, (_, idx) => ({
          id: `e${idx}`,
          x: 0.5,
          y: 0.5,
          shape: 'spark',
          count: 200,
        })),
        dialogueTurns: Array.from({ length: 26 }, () => ({
          speakerCharacterId: 'guide',
          text: 'हो.',
        })),
      },
    ],
  });

  const warningCodes = new Set(report.warnings.map((w) => w.code));
  const fixCodes = new Set(report.autoFixes.map((a) => a.code));

  assert.equal(fixCodes.has('AUDIO_BGM_MODE_NONE_CONFLICT'), true);
  assert.equal(warningCodes.has('AUDIO_VOICE_CHARACTER_GENDER_MISMATCH'), true);
  assert.equal(warningCodes.has('BG_SHAPES_MERGED_CAPPED'), true);
  assert.equal(warningCodes.has('CHAR_EXPRESSION_CONFLICT'), true);
  assert.equal(warningCodes.has('CHAR_POSE_ACTION_CONFLICT'), true);
  assert.equal(warningCodes.has('CHAR_BACK_VIEW_FACING_CONFLICT'), true);
  assert.equal(warningCodes.has('PROP_HAND_SOCKET_LARGE_OBJECT'), true);
  assert.equal(warningCodes.has('PROP_TRAJECTORY_IMMOVABLE'), true);
  assert.equal(warningCodes.has('CAMERA_KEYFRAMES_EXTREME_SWING'), true);
  assert.equal(warningCodes.has('PARTICLE_DENSITY_HIGH'), true);
  assert.equal(warningCodes.has('SHOT_DIALOGUE_TURNS_HIGH'), true);
});

test('validateAndRepairStoryboardJson preserves male voice gender when auto-mapping hi_* voices to en/mr/gu/bn', () => {
  const cases = [
    { lang: 'mr', hiVoice: 'hi_madhur_male', expected: 'mr_manohar_male' },
    { lang: 'en', hiVoice: 'hi_acharya_deep', expected: 'en_prabhat_male' },
    { lang: 'gu', hiVoice: 'hi_vikram_impact', expected: 'gu_niranjan_male' },
    { lang: 'bn', hiVoice: 'hi_madhur_male', expected: 'bn_bashkar_male' },
    { lang: 'mr', hiVoice: 'hi_swara_natural', expected: 'mr_marathi' },
  ];
  for (const tc of cases) {
    const raw = JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Voice Gender Check',
      language: tc.lang,
      format: { aspectRatio: '9:16' },
      audio: { voiceMode: tc.hiVoice, bgmEnabled: false, bgmMode: 'none' },
      shots: [{ narration: 'नमस्ते।', durationSec: 3, background: 'blank_canvas' }],
    });
    const rep = validateAndRepairStoryboardJson(raw, DEFAULT_BRAND_PROFILE, {
      aspectRatio: '9:16',
      autoFixEnabled: true,
    });
    assert.equal(rep.normalized.audio?.voiceMode, tc.expected);
  }
});

test('validateAndAutoFixBlueprint warns on negative-Y stage-space path shapes without false-alarming valid local hill curves', () => {
  const offCanvas = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Negative Y Path Check',
    language: 'hi',
    format: { aspectRatio: '9:16' },
    shots: [
      {
        narration: 'टेस्ट।',
        durationSec: 3,
        background: 'blank_canvas',
        backgroundShapes: [
          {
            kind: 'path',
            y: 5,
            d: 'M 0 -20 L 20 0 L 40 10',
            fill: '#334155',
          },
        ],
      },
    ],
  });
  assert.equal(
    offCanvas.warnings.some((w) => w.code === 'BG_PATH_NEGATIVE_Y'),
    true,
  );

  const validHill = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Valid Hill Curve Check',
    language: 'hi',
    format: { aspectRatio: '9:16' },
    shots: [
      {
        narration: 'टेस्ट।',
        durationSec: 3,
        background: 'blank_canvas',
        backgroundShapes: [
          {
            kind: 'path',
            y: 78,
            d: 'M -52 0 Q 0 -14 52 0 L 52 30 L -52 30 Z',
            fill: '#1e293b',
          },
        ],
      },
    ],
  });
  assert.equal(
    validHill.warnings.some((w) => w.code === 'BG_PATH_NEGATIVE_Y'),
    false,
  );
});

