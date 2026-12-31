import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCompactAiBuilderContract,
  createScopedAiBuilderContract,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import { createSampleMasterBlueprintFile } from './cinemaStyleStore';
import {
  buildUniversalAiDirectorPrompt,
  getAiBuilderGoldenExamples,
  type AiBuilderPromptMode,
} from './parametricSynthesisEngine';
import {
  normalizeWordTriggers,
  resolveRelativeTimeline,
} from './addons/relativeTimingAndTriggers';
import {
  validateWebgl3dShotConfig,
  type Webgl3dValidationDiagnostic,
} from './addons/webgl3d/webgl3dValidator';

const EIGHT_DIGIT_HEX_RE = /#[0-9A-Fa-f]{8}\b/;

test('contract v5.1 includes Dynamic Visual Brief, engineModeSelector, neutral minimalExample, and all 9 goldenExamples', () => {
  const full = createCompactAiBuilderContract();
  assert.ok(full.workflow.turn1.includes('Dynamic Visual Brief'));
  assert.ok(full.workflow.turn1.includes('Engine-Mode Choice'));
  assert.ok(full.engineModeSelector);
  for (const mode of ['2d', '25d', '3d', 'hybrid'] as const) {
    assert.ok(full.engineModeSelector.modes[mode], `Missing engine mode ${mode}`);
  }

  const minJson = JSON.stringify(full.minimalExample);
  for (const leaked of ['#0F172A', '#1E293B', '#F59E0B', 'story_guide', 'golden_compass_orb']) {
    assert.ok(!minJson.includes(leaked), `minimalExample must not leak "${leaked}"`);
  }
  assert.ok(!EIGHT_DIGIT_HEX_RE.test(minJson), 'minimalExample must not use 8-digit hex');

  const expectedExamples = [
    'relativeTiming',
    'wordTriggers',
    'tubeVariableRadius',
    'clipPlane',
    'instancedMesh',
    'extrudePath2d',
    'canvasAtlas2x2',
    'lazyDispose',
    'explicitOverridesRule',
  ];
  assert.ok(full.goldenExamples);
  for (const key of expectedExamples) {
    assert.ok(full.goldenExamples[key], `Missing goldenExample "${key}"`);
  }
  assert.ok(!EIGHT_DIGIT_HEX_RE.test(JSON.stringify(full.goldenExamples)), 'goldenExamples must not contain #RRGGBBAA');
});

test('createScopedAiBuilderContract produces strictly smaller JSON for 2d, 25d, 3d, and hybrid than full', () => {
  const fullSize = JSON.stringify(createScopedAiBuilderContract('full')).length;
  for (const mode of ['2d', '25d', '3d', 'hybrid'] as const) {
    const scoped = createScopedAiBuilderContract(mode);
    const scopedSize = JSON.stringify(scoped).length;
    assert.ok(
      scopedSize < fullSize,
      `Expected createScopedAiBuilderContract("${mode}") (${scopedSize}B) < full (${fullSize}B)`,
    );
    assert.ok(scoped.engineModeSelector?.modes[mode], `Scoped ${mode} must retain its own mode entry`);
  }
});

test('all 9 goldenExamples validate cleanly through runtime validators with zero errors', () => {
  const g = getAiBuilderGoldenExamples('full');

  // 1. relativeTiming
  const rtShots = (g.relativeTiming.shots as Array<Record<string, unknown>>).map((s) => ({
    id: String(s.shotId),
    durationSec: Number(s.durationSec),
    start: s.start as string | number | undefined,
    end: s.end as string | number | undefined,
  }));
  const rtRes = resolveRelativeTimeline(rtShots);
  assert.equal(rtRes.warnings.length, 0, `relativeTiming warnings: ${JSON.stringify(rtRes.warnings)}`);
  assert.equal(rtRes.items.length, 3);

  // 2. wordTriggers
  const wtRes = normalizeWordTriggers(g.wordTriggers.wordTriggers, {
    narration: 'Stay calm, keep focus, and make every step clear.',
    durationSec: 4.5,
  });
  assert.equal(wtRes.length, 2);

  // 3..9. webgl3d golden examples
  const w3dSpec = {
    backgroundColor: '#F1F5F9',
    lazyDispose: g.lazyDispose,
    clipPlane: g.clipPlane,
    quality: (g.explicitOverridesRule as Record<string, unknown>).quality,
    cameraPreset: (g.explicitOverridesRule as Record<string, unknown>).cameraPreset,
    particles: (g.explicitOverridesRule as Record<string, unknown>).particles,
    meshes: [
      g.tubeVariableRadius,
      g.instancedMesh,
      g.extrudePath2d,
      g.canvasAtlas2x2,
    ],
  };
  const diagnostics: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(w3dSpec, 'shots[0].webgl3d', diagnostics);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  assert.equal(errors.length, 0, `webgl3d goldenExamples errors: ${JSON.stringify(errors)}`);
});

test('buildUniversalAiDirectorPrompt embeds valid neutral skeleton across all modes with zero #RRGGBBAA', () => {
  const modes: AiBuilderPromptMode[] = ['full', '2d', '25d', '3d', 'hybrid'];
  for (const mode of modes) {
    const prompt = buildUniversalAiDirectorPrompt(mode);
    assert.ok(!EIGHT_DIGIT_HEX_RE.test(prompt), `Prompt (${mode}) must not emit 8-digit hex`);

    // Extract the final JSON fenced block (neutral structural skeleton)
    const blocks = [...prompt.matchAll(/```json\n([\s\S]*?)```/g)];
    assert.ok(blocks.length >= 2, `Prompt (${mode}) should include goldenExamples and neutral skeleton JSON blocks`);
    const skeletonJson = blocks[blocks.length - 1][1];
    const check = validateAndAutoFixBlueprint(skeletonJson);
    assert.equal(check.ok, true, `Skeleton (${mode}) failed validation: ${JSON.stringify(check.errors)}`);
    assert.equal(check.errors.length, 0, `Skeleton (${mode}) errors: ${JSON.stringify(check.errors)}`);
  }
});

test('neutralized createSampleMasterBlueprintFile has zero legacy motif leaks and passes validator cleanly', () => {
  const sample = createSampleMasterBlueprintFile();
  const sampleJson = JSON.stringify(sample);
  for (const leaked of [
    'aurora_story_stage',
    'story_guide',
    'mentor_neha',
    'golden_compass_orb',
    'focus_beacon_prism',
    'bespoke_midnight_aurora',
    'Midnight Aurora',
  ]) {
    assert.ok(!sampleJson.includes(leaked), `Sample blueprint must not leak "${leaked}"`);
  }
  const samplePayloadJson = JSON.stringify({ ...sample, _aiBuilderContract: undefined });
  assert.ok(!EIGHT_DIGIT_HEX_RE.test(samplePayloadJson), 'Sample blueprint payload must not contain #RRGGBBAA');

  const validation = validateAndAutoFixBlueprint(sampleJson);
  assert.equal(validation.ok, true);
  assert.equal(validation.errors.length, 0, `Errors: ${JSON.stringify(validation.errors)}`);
  assert.equal(validation.warnings.length, 0, `Warnings: ${JSON.stringify(validation.warnings)}`);
  assert.equal(validation.autoFixes.length, 0, `AutoFixes: ${JSON.stringify(validation.autoFixes)}`);

  assert.deepEqual(
    (sample.shots || []).map((s) => s.shotId),
    ['shot_1', 'shot_2', 'shot_3'],
  );
  assert.equal(sample.shots?.[0]?.durationSec, 9.0);

  const contract = createCompactAiBuilderContract();
  assert.ok(contract.strictAiGuardrails.some((g) => g.includes('x: 0.15..0.85, y: 0.18..0.76')));
  assert.ok(contract.coords.stagePosition.includes('safeX 0.15..0.85, safeY 0.18..0.76'));
  assert.ok(contract.extremeFeatures.cameraAndLightingFx.includes('rollDeg (-18..18'));
  assert.ok(contract.extremeFeatures.cameraAndLightingFx.includes('cameraKeyframes[] overrides cameraMove / cameraAngle'));
});
