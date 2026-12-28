import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  createCompactAiBuilderContract,
  runBlueprintImportPreflight,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';

test('Stage 3 preflight never hard-rejects valid, minimal, legacy, or broken JSON (blocking is always false)', () => {
  const broken = runBlueprintImportPreflight('{ broken json');
  assert.equal(broken.blocking, false);
  assert.equal(broken.qualityScore, 0);
  assert.equal(broken.errorCount, 1);
  assert.equal(broken.findings[0]?.severity, 'error');
  assert.equal(broken.findings[0]?.code, 'PREFLIGHT_JSON_SYNTAX');

  const minimal = runBlueprintImportPreflight({
    shots: [{ durationSec: 3, narration: 'Simple AI draft shot.' }],
  });
  assert.equal(minimal.blocking, false);
  assert.ok(minimal.qualityScore >= 0 && minimal.qualityScore <= 100);
});

test('Stage 3 preflight catches 8-digit hex codes (#RRGGBBAA) while skipping _aiBuilderContract docs', () => {
  const bp = {
    _aiBuilderContract: createCompactAiBuilderContract(),
    renderMode: 'volumetric_25d',
    lightDirectionDeg: 45,
    assetLibrary: { backgrounds: {}, characters: {}, props: {}, media: {} },
    shots: [
      {
        durationSec: 4,
        narration: 'Hex8 test shot.',
        backgroundShapes: [
          { kind: 'rect', x: 50, y: 50, w: 60, h: 30, fill: '#0F172ACC', parallaxSpeed: 0.2 },
          { kind: 'circle', cx: 50, cy: 50, r: 10, fill: '#F59E0B', stroke: '#FFFFFF88', opacity: 0.9 },
        ],
      },
    ],
  };

  const preflight = runBlueprintImportPreflight(bp);
  assert.equal(preflight.blocking, false);
  const hexFindings = preflight.findings.filter((f) => f.code === 'HEX8_ALPHA_COLOR');
  assert.equal(hexFindings.length, 2, `Expected 2 hex8 findings, got ${JSON.stringify(hexFindings)}`);
  assert.ok(hexFindings.every((f) => f.severity === 'warning'));
  assert.ok(hexFindings.every((f) => !f.path.includes('_aiBuilderContract')));
});

test('Stage 3 preflight catches missing assetRef pointers and negative y in backgroundShapes', () => {
  const bp = {
    renderMode: 'volumetric_25d',
    lightDirectionDeg: 35,
    assetLibrary: {
      backgrounds: { valid_bg: { backgroundShapes: [] } },
      characters: { hero: {} },
      props: { valid_prop: {} },
      media: { logo_png: { dataUrl: 'data:image/png;base64,AA==' } },
    },
    shots: [
      {
        durationSec: 4,
        backgroundAssetRef: 'missing_bg',
        narration: 'Missing ref and negative y check.',
        backgroundShapes: [
          { kind: 'polygon', points: [[10, -5], [90, 0], [50, 40]], fill: '#1E293B', parallaxSpeed: 0.1 },
          { kind: 'rect', x: 50, y: -12, w: 80, h: 20, fill: '#334155' },
          { kind: 'image', src: '#/assetLibrary/media/missing_logo', x: 50, y: 40, w: 20, h: 20 },
          { kind: 'image', src: '#/assetLibrary/media/logo_png', x: 50, y: 40, w: 20, h: 20 },
        ],
        characters: [
          { characterId: 'c1', assetRef: 'hero', x: 0.3, y: 0.84 },
          { characterId: 'c2', assetRef: 'ghost_char', x: 0.7, y: 0.84 },
        ],
        props: [
          { type: 'custom', assetRef: 'valid_prop', x: 0.4, y: 0.4 },
          { type: 'custom', assetRef: 'ghost_prop', x: 0.6, y: 0.4 },
        ],
      },
    ],
  };

  const preflight = runBlueprintImportPreflight(bp);
  assert.equal(preflight.blocking, false);

  const missingRefs = preflight.findings.filter((f) => f.code === 'MISSING_ASSET_REF');
  assert.equal(missingRefs.length, 4, `Expected 4 missing asset refs, got ${JSON.stringify(missingRefs)}`);
  assert.ok(missingRefs.every((f) => f.severity === 'error'));

  const negY = preflight.findings.filter((f) => f.code === 'BACKGROUND_NEGATIVE_Y');
  assert.equal(negY.length, 2, `Expected 2 negative-y findings, got ${JSON.stringify(negY)}`);
  assert.ok(negY.every((f) => f.severity === 'warning'));
});

test('Stage 3 preflight catches duplicate/unsorted keyframes.t without false positives across distinct partRoles', () => {
  const bp = {
    renderMode: 'volumetric_25d',
    lightDirectionDeg: 60,
    assetLibrary: { backgrounds: {}, characters: {}, props: {}, media: {} },
    shots: [
      {
        durationSec: 5,
        narration: 'Keyframes ordering check.',
        cameraKeyframes: [
          { t: 0, x: 50, y: 50, zoom: 1.0 },
          { t: 0.5, x: 50, y: 48, zoom: 1.05 },
          { t: 0.5, x: 52, y: 48, zoom: 1.08 },
          { t: 0.3, x: 49, y: 50, zoom: 1.02 },
        ],
        backgroundShapes: [
          {
            kind: 'circle',
            cx: 50,
            cy: 40,
            r: 12,
            fill: '#38BDF8',
            parallaxSpeed: 0.4,
            keyframes: [
              { t: 0.8, opacity: 1 },
              { t: 0.2, opacity: 0.5 },
            ],
          },
        ],
        characters: [
          {
            characterId: 'guide',
            x: 0.5,
            y: 0.84,
            partKeyframes: [
              { t: 0.5, partRole: 'left_arm', rotationDeg: 15 },
              { t: 0.5, partRole: 'right_arm', rotationDeg: -15 },
              { t: 1.0, partRole: 'left_arm', rotationDeg: 0 },
              { t: 1.0, partRole: 'right_arm', rotationDeg: 0 },
            ],
          },
        ],
      },
    ],
  };

  const preflight = runBlueprintImportPreflight(bp);
  assert.equal(preflight.blocking, false);

  const dups = preflight.findings.filter((f) => f.code === 'KEYFRAMES_DUPLICATE_T');
  const unsorted = preflight.findings.filter((f) => f.code === 'KEYFRAMES_UNSORTED_T');
  assert.equal(dups.length, 1, `Expected exactly 1 duplicate t warning (cameraKeyframes), got ${JSON.stringify(dups)}`);
  assert.equal(unsorted.length, 2, `Expected 2 unsorted t warnings (camera + circle), got ${JSON.stringify(unsorted)}`);
});

test('Stage 3 preflight catches atWord + keyframes clash and safe-zone violations (y < 15 or y > 76)', () => {
  const bp = {
    renderMode: 'volumetric_25d',
    lightDirectionDeg: 40,
    assetLibrary: { backgrounds: {}, characters: {}, props: {}, media: {} },
    shots: [
      {
        durationSec: 4,
        narration: 'लक्ष्य की ओर बढ़ते रहो।',
        backgroundShapes: [
          {
            kind: 'badge',
            text: 'लक्ष्य',
            x: 50,
            y: 10, // safe-zone violation (< 15)
            fill: '#0F172A',
            atWord: 'लक्ष्य',
            keyframes: [{ t: 0, opacity: 0 }, { t: 0.4, opacity: 1 }],
            parallaxSpeed: 0,
          },
          {
            kind: 'text',
            text: 'Bottom Caption Area',
            x: 50,
            y: 82, // safe-zone violation (> 76)
            fill: '#FFFFFF',
          },
          {
            kind: 'badge',
            text: 'HUD Progress',
            x: 50,
            y: 4, // allowed because layer === 'hud_overlay'
            layer: 'hud_overlay',
            fill: '#38BDF8',
          },
        ],
        props: [
          { type: 'custom', id: 'floating_orb', x: 0.7, y: 0.85 }, // non-ground > 76% -> warning
          { type: 'car', id: 'road_car', x: 0.5, y: 0.86 }, // ground-anchored -> allowed
        ],
      },
    ],
  };

  const preflight = runBlueprintImportPreflight(bp);
  assert.equal(preflight.blocking, false);

  const clashes = preflight.findings.filter((f) => f.code === 'ATWORD_KEYFRAMES_CLASH');
  assert.equal(clashes.length, 1);
  assert.equal(clashes[0]?.severity, 'warning');

  const safeZones = preflight.findings.filter((f) => f.code === 'SAFE_ZONE_VIOLATION');
  assert.equal(safeZones.length, 3, `Expected 3 safe-zone warnings, got ${JSON.stringify(safeZones)}`);
  assert.ok(safeZones.every((f) => f.severity === 'warning'));
});

test('Stage 3 preflight qualityScore (0–100) rewards rich v5 blueprints and hints on flat props / missing 2.5D lighting / parallax', () => {
  const flatLegacy = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    shots: [
      {
        durationSec: 4,
        narration: 'Flat legacy shot.',
        backgroundShapes: [
          { kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#111827' },
          { kind: 'circle', cx: 50, cy: 40, r: 20, fill: '#1E293B' },
          { kind: 'ellipse', cx: 50, cy: 65, rx: 40, ry: 8, fill: '#0F172A' },
        ],
        props: [
          {
            type: 'custom',
            x: 0.5,
            y: 0.5,
            customShapes: [
              { kind: 'rect', x: 0, y: 0, w: 20, h: 20, fill: '#F59E0B' },
              { kind: 'circle', cx: 0, cy: 0, r: 6, fill: '#FEF08A' },
            ],
          },
        ],
      },
    ],
  };

  const flatReport = runBlueprintImportPreflight(flatLegacy);
  assert.equal(flatReport.blocking, false);
  const qualityCodes = new Set(
    flatReport.findings.filter((f) => f.severity === 'quality_score').map((f) => f.code),
  );
  assert.ok(qualityCodes.has('QUALITY_FLAT_PROP'));
  assert.ok(qualityCodes.has('QUALITY_MISSING_VOLUMETRIC_25D'));
  assert.ok(qualityCodes.has('QUALITY_MISSING_LIGHT_DIRECTION'));
  assert.ok(qualityCodes.has('QUALITY_MISSING_PARALLAX_SPEED'));
  assert.equal(flatReport.qualityScore, 100 - 6 - 15 - 10 - 10);

  const polishedV5 = {
    schemaVersion: 'omniflow-master-blueprint-v5',
    renderMode: 'volumetric_25d',
    lighting: { lightDirectionDeg: 45, volumetricLayers: 3, glowIntensity: 0.85 },
    assetLibrary: {
      backgrounds: {},
      characters: {},
      props: {
        ornate_diya: {
          customShapes: [
            { kind: 'ellipse', cx: 0, cy: 10, rx: 18, ry: 5, fill: '#451A03' },
            { kind: 'polygon', points: [[-16, 0], [16, 0], [10, 10], [-10, 10]], fill: '#B45309' },
            { kind: 'ellipse', cx: 0, cy: 0, rx: 16, ry: 4, fill: '#78350F' },
            { kind: 'circle', cx: 0, cy: -8, r: 10, fill: '#F59E0B', opacity: 0.2 },
            { kind: 'ellipse', cx: 0, cy: -6, rx: 4, ry: 8, fill: '#FB923C' },
            { kind: 'ellipse', cx: 0, cy: -5, rx: 2, ry: 4, fill: '#FEF9C3' },
          ],
        },
      },
      media: {},
    },
    shots: [
      {
        durationSec: 4,
        narration: 'Polished volumetric v5 shot.',
        backgroundShapes: [
          { kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#0F172A', parallaxSpeed: 0.0 },
          { kind: 'circle', cx: 50, cy: 36, r: 18, fill: '#1E293B', parallaxSpeed: 0.2 },
          { kind: 'badge', text: 'Shubh', x: 50, y: 24, fill: '#F59E0B', textColor: '#0F172A', parallaxSpeed: 0.4 },
        ],
        props: [{ type: 'custom', assetRef: 'ornate_diya', x: 0.5, y: 0.55 }],
      },
    ],
  };

  const polishedReport = runBlueprintImportPreflight(polishedV5);
  assert.equal(polishedReport.blocking, false);
  assert.equal(polishedReport.errorCount, 0);
  assert.equal(polishedReport.warningCount, 0);
  assert.equal(polishedReport.qualityHintCount, 0);
  assert.equal(polishedReport.qualityScore, 100);
});

test('validateAndAutoFixBlueprint attaches preflight & qualityScore without blocking v4/v5 blueprints', () => {
  // Synthetic brihaspati-cosmic-pro-v4.json compatible v4 blueprint
  const brihaspatiV4 = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetKind: 'master_video_blueprint',
    presetName: 'Brihaspati Cosmic Pro v4',
    language: 'hi',
    format: { aspectRatio: '9:16', resolution: '1080p', fps: 60 },
    lighting: { volumetricLayers: 4, glowIntensity: 0.88 },
    assetLibrary: {
      backgrounds: {},
      characters: { guru: { voiceProfile: 'male_elder' } },
      props: {},
      media: {},
    },
    shots: [
      {
        shotId: 'shot_1',
        durationSec: 4.5,
        sceneType: 'custom',
        background: 'cosmos',
        narration: 'गुरु ग्रह ज्ञान और धर्म के कारक हैं।',
        backgroundShapes: [
          { kind: 'circle', cx: 50, cy: 38, r: 14, fill: '#F59E0B88' },
        ],
        characters: [{ characterId: 'guru', assetRef: 'guru', x: 0.5, y: 0.84, action: 'speaking' }],
        props: [],
      },
    ],
  };

  const report = validateAndAutoFixBlueprint(brihaspatiV4);
  assert.equal(report.ok, true);
  assert.ok(report.preflight, 'Expected preflight report attached');
  assert.equal(report.preflight?.blocking, false);
  assert.equal(report.qualityScore, report.preflight?.qualityScore);
  assert.ok(
    report.preflight?.findings.some((f) => f.code === 'HEX8_ALPHA_COLOR'),
    'Expected preflight to catch raw #F59E0B88 before normalization',
  );

  // Real bundled sample blueprints in public/assets/aistudio must also pass non-blockingly
  const samplePaths = [
    path.resolve('public/assets/aistudio/pitru-dosh-faceless-blueprint_55fddd91.json'),
    path.resolve('public/assets/aistudio/shani-dev-nyay-blueprint-v4.4-voice-synced_55151d46.json'),
  ];
  for (const samplePath of samplePaths) {
    if (!fs.existsSync(samplePath)) continue;
    const raw = fs.readFileSync(samplePath, 'utf8');
    const sampleReport = validateAndAutoFixBlueprint(raw);
    assert.equal(sampleReport.ok, true, `Sample ${path.basename(samplePath)} must import cleanly`);
    assert.equal(sampleReport.preflight?.blocking, false);
    assert.ok(
      typeof sampleReport.qualityScore === 'number' &&
        sampleReport.qualityScore >= 0 &&
        sampleReport.qualityScore <= 100,
    );
  }
});
