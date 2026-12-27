import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatJsonSyntaxErrorWithLineCol,
  resolveThumbnailDimensions,
  stampShotDurationFromAudioTime,
  validateAndAutoFixImportJson,
} from './studioQolUtilities';
import { createSampleMasterBlueprintFile } from './cinemaStyleStore';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';

test('Phase 4-1a: converts 8-digit hex (#RRGGBBAA) to 6-digit #RRGGBB + numeric opacity', () => {
  const raw = JSON.stringify({
    shots: [
      {
        id: 'shot_1',
        backgroundShapes: [
          { kind: 'rect', x: 10, y: 10, w: 50, h: 20, fill: '#FF550080' },
          { kind: 'circle', x: 50, y: 50, r: 10, fill: '#00000033', opacity: 0.5 },
        ],
      },
    ],
  });

  const res = validateAndAutoFixImportJson(raw);
  assert.equal(res.ok, true);
  assert.equal(res.stats.hex8Fixed, 2);
  const shapes = ((res.parsed!.shots as any[])[0].backgroundShapes as any[]);
  assert.equal(shapes[0].fill, '#FF5500');
  assert.ok(Math.abs(shapes[0].opacity - 0.502) < 0.01, `Got opacity ${shapes[0].opacity}`);
  assert.equal(shapes[1].fill, '#000000');
  assert.ok(Math.abs(shapes[1].opacity - 0.1) < 0.01, `Expected combined opacity ~0.1, got ${shapes[1].opacity}`);
});

test('Phase 4-1b: clamps negative Y in world-space backgroundShapes/clipChildren while preserving local Y inside kind:"group"', () => {
  const raw = JSON.stringify({
    shots: [
      {
        id: 'shot_1',
        backgroundShapes: [
          { kind: 'rect', x: 10, y: -15, w: 40, h: 20 },
          { kind: 'circle', cx: 20, cy: -8, r: 5 },
          {
            kind: 'rect',
            x: 10,
            y: 10,
            w: 40,
            h: 20,
            clipMask: true,
            clipChildren: [{ kind: 'polygon', points: [[0, -12], [10, 5], [20, 5]] }],
          },
          {
            kind: 'group',
            x: 28,
            y: 23,
            children: [{ kind: 'badge', x: 0, y: -5.5, text: 'Local' }],
          },
        ],
      },
    ],
  });

  const res = validateAndAutoFixImportJson(raw);
  assert.equal(res.ok, true);
  assert.equal(res.stats.negativeYClamped, 3);
  const shapes = ((res.parsed!.shots as any[])[0].backgroundShapes as any[]);
  assert.equal(shapes[0].y, 0);
  assert.equal(shapes[1].cy, 0);
  assert.equal(shapes[2].clipChildren[0].points[0][1], 0);
  assert.equal(shapes[3].children[0].y, -5.5);
});

test('Phase 4-1c: warns clearly on missing assetRef with exact shotId + ref name without crashing', () => {
  const raw = JSON.stringify({
    assetLibrary: {
      characters: { dadi_hero: {} },
    },
    shots: [
      {
        id: 'scene_intro',
        backgroundAssetRef: 'missing_palace_bg',
        characters: [
          { id: 'c1', assetRef: 'dadi_hero' },
          { id: 'c2', assetRef: 'ghost_villain' },
        ],
        props: [{ type: 'custom', assetRef: 'missing_sword_prop' }],
      },
    ],
  });

  const res = validateAndAutoFixImportJson(raw);
  assert.equal(res.ok, true);
  assert.equal(res.stats.missingAssetRefs, 3);
  assert.ok(res.warnings.some((w) => w.includes('scene_intro') && w.includes('missing_palace_bg')));
  assert.ok(res.warnings.some((w) => w.includes('scene_intro') && w.includes('ghost_villain')));
  assert.ok(res.warnings.some((w) => w.includes('scene_intro') && w.includes('missing_sword_prop')));
  assert.equal(res.warnings.some((w) => w.includes('dadi_hero')), false);
});

test('Phase 4-1d: syntax errors report exact Line/Col coordinates', () => {
  const badJson = '{\n  "shots": [\n    { "id": "s1", }\n  ]\n}';
  const res = validateAndAutoFixImportJson(badJson);
  assert.equal(res.ok, false);
  assert.ok(res.syntaxError && /Line\s+\d+,\s+Col\s+\d+/.test(res.syntaxError), `Saw: ${res.syntaxError}`);

  const formatted = formatJsonSyntaxErrorWithLineCol(badJson, new SyntaxError('Unexpected token } in JSON at position 33'));
  assert.ok(formatted.includes('Line 3, Col'), `Expected Line 3, got: ${formatted}`);
});

test('Phase 4-2 & 4-3: Mark Shot End stamps durationSec and thumbnail resolver returns full native dimensions', () => {
  const raw = JSON.stringify({
    shots: [
      { id: 'shot_1', durationSec: 4 },
      { id: 'shot_2', durationSec: 5 },
    ],
  });
  const stamped = stampShotDurationFromAudioTime({
    rawJson: raw,
    shotIndex: 1,
    audioTimeSec: 7.45,
    shotStartSec: 4.0,
  });
  assert.ok(stamped);
  assert.equal(stamped.shotLabel, 'shot_2');
  assert.equal(stamped.newDurationSec, 3.45);
  assert.equal((JSON.parse(stamped.updatedJson).shots[1] as any).durationSec, 3.45);

  assert.deepEqual(resolveThumbnailDimensions('9:16'), { width: 1080, height: 1920 });
  assert.deepEqual(resolveThumbnailDimensions('16:9'), { width: 1920, height: 1080 });
  assert.deepEqual(resolveThumbnailDimensions('1:1'), { width: 1080, height: 1080 });
  assert.deepEqual(resolveThumbnailDimensions('4:5'), { width: 1080, height: 1350 });
});

test('Phase 5: Exported Sample Master Blueprint JSON emits omniflow-ai-contract-v5.1, 8 strict guardrails, all 6 engine primitives, upgraded 3 shots, and passes validation with 0 errors/warnings/auto-fixes', () => {
  const sample = createSampleMasterBlueprintFile();
  const contract = sample._aiBuilderContract;
  assert.ok(contract, 'Expected _aiBuilderContract');
  assert.equal(sample.schemaVersion, 'omniflow-master-blueprint-v5');
  assert.equal(contract.version, 'omniflow-ai-contract-v5.1');

  // Exact 8 zero-error guardrails
  assert.equal(contract.strictAiGuardrails.length, 8);
  const guardrailsText = contract.strictAiGuardrails.join(' ');
  for (const needle of ['8-DIGIT HEX', 'assetRef', 'NEGATIVE Y', '15..76', 'narration', 'dialogueTurns', 'SINGLE-HIERARCHY LIMBS', 'ZERO SAMPLE LEAK']) {
    assert.ok(guardrailsText.toLowerCase().includes(needle.toLowerCase()), `Missing guardrail keyword: ${needle}`);
  }

  // All 6 engine primitives documented with working examples
  const ep = contract.enginePrimitives;
  assert.ok(ep.universalKeyframes?.example && Array.isArray((ep.universalKeyframes.example as any).keyframes));
  assert.equal((ep.parentChildGroup?.example as any)?.kind, 'group');
  assert.ok(Array.isArray((ep.parentChildGroup?.example as any)?.children));
  assert.equal((ep.trimPathLineDraw?.example as any)?.arrowHead, true);
  assert.equal((ep.globalTimeMotion?.example as any)?.motion?.useGlobalTime, true);
  assert.equal((ep.lipSyncAndVisemes?.example as any)?.lipSync, 'rms_auto');
  assert.ok(Array.isArray((ep.lipSyncAndVisemes?.example as any)?.visemes));
  assert.ok((ep.atWordAndAnimatedClipMask?.examples?.atWord as any)?.atWord);
  assert.equal((ep.atWordAndAnimatedClipMask?.examples?.animatedClipMask as any)?.clipMask, true);

  // All 3 sample shots showcase the new primitives
  assert.equal(sample.shots?.length, 3);
  const [shot1, shot2, shot3] = sample.shots as any[];
  assert.ok(Array.isArray(shot1.dialogueTurns) && shot1.dialogueTurns.length >= 2);
  assert.equal(shot1.lipSync, 'rms_auto');
  assert.ok(shot1.narration?.trim().length > 0);
  assert.ok(shot1.backgroundShapes.some((s: any) => Array.isArray(s.keyframes) && s.keyframes.length > 0));
  assert.ok(shot1.backgroundShapes.some((s: any) => typeof s.atWord === 'string' && s.atWord.length > 0));

  assert.ok(shot2.backgroundShapes.some((s: any) => s.kind === 'group' && Array.isArray(s.children) && s.children.length >= 2));
  assert.ok(shot2.backgroundShapes.some((s: any) => s.clipMask === true && Array.isArray(s.keyframes) && Array.isArray(s.clipChildren)));
  assert.ok(shot2.backgroundShapes.some((s: any) => typeof s.atWord === 'string' && s.atWord.length > 0));

  const trimmedLines = shot3.backgroundShapes.filter((s: any) => s.kind === 'line' && typeof s.drawStartT === 'number' && typeof s.drawEndT === 'number' && s.arrowHead === true);
  assert.ok(trimmedLines.length >= 3);
  assert.ok(shot3.backgroundShapes.some((s: any) => s.motion?.useGlobalTime === true));
  assert.ok(shot3.backgroundShapes.filter((s: any) => typeof s.atWord === 'string').length >= 4);

  // Full schema + QOL import validation: 0 errors, 0 warnings, 0 hex8 fixes, 0 negative Y clamps, 0 missing refs
  const rawJson = JSON.stringify(sample, null, 2);
  const qol = validateAndAutoFixImportJson(rawJson);
  assert.equal(qol.ok, true);
  assert.equal(qol.stats.hex8Fixed, 0, `Unexpected hex8 fixes: ${JSON.stringify(qol.fixes)}`);
  assert.equal(qol.stats.negativeYClamped, 0, `Unexpected negative Y clamps: ${JSON.stringify(qol.fixes)}`);
  assert.equal(qol.stats.missingAssetRefs, 0, `Unexpected missing refs: ${JSON.stringify(qol.warnings)}`);

  const schemaRes = validateAndAutoFixBlueprint(rawJson);
  assert.equal(schemaRes.ok, true, `Schema errors: ${JSON.stringify(schemaRes.errors)}`);
  assert.equal(schemaRes.errors.length, 0, `Schema errors: ${JSON.stringify(schemaRes.errors)}`);
  assert.equal(schemaRes.warnings.length, 0, `Schema warnings: ${JSON.stringify(schemaRes.warnings)}`);
});

