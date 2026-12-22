import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePreflightExportParitySummary,
  resolveBackgroundShapeCoordSpaceAndAnchor,
} from './blueprintContractSanitizer';
import {
  clampOutOfBoundsNegativeYPolygons,
  validateAndAutoFixBlueprint,
} from './blueprintSchemaValidator';
import { resolveBrandProfileOnBlueprintImport } from './cinemaStyleStore';
import { isTtsEndpoint404Error, TTS_ENDPOINT_404_CODE } from './ttsService';
import type { CreatorBrandProfile } from '../data/creatorPresets';

test('resolveBackgroundShapeCoordSpaceAndAnchor classifies 0..1, 0..100, and centered_local arrays once while honoring explicit anchor', () => {
  const unitShapes = [
    { kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#0F172A' },
    { kind: 'badge', x: 0.5, y: 0.2, text: 'Title' },
    { kind: 'rect', x: 0.2, y: 0.3, w: 0.4, h: 0.2, anchor: 'top_left' },
  ];
  assert.deepEqual(resolveBackgroundShapeCoordSpaceAndAnchor(unitShapes, unitShapes[0]), {
    coordSpace: 'normalized',
    scaleToPct: 100,
    anchor: 'top_left',
    explicitAnchor: false,
  });
  assert.deepEqual(resolveBackgroundShapeCoordSpaceAndAnchor(unitShapes, unitShapes[1]), {
    coordSpace: 'normalized',
    scaleToPct: 100,
    anchor: 'center',
    explicitAnchor: false,
  });
  assert.deepEqual(resolveBackgroundShapeCoordSpaceAndAnchor(unitShapes, unitShapes[2]), {
    coordSpace: 'normalized',
    scaleToPct: 100,
    anchor: 'top_left',
    explicitAnchor: true,
  });

  const pctShapes = [
    { kind: 'rect', x: 0, y: 0, w: 100, h: 45, fill: '#1E293B' },
    { kind: 'rounded_rect', x: 50, y: 50, w: 60, h: 20, anchor: 'center' },
  ];
  assert.equal(resolveBackgroundShapeCoordSpaceAndAnchor(pctShapes, pctShapes[0]).coordSpace, 'percent');
  assert.equal(resolveBackgroundShapeCoordSpaceAndAnchor(pctShapes, pctShapes[0]).anchor, 'top_left');
  assert.equal(resolveBackgroundShapeCoordSpaceAndAnchor(pctShapes, pctShapes[1]).anchor, 'center');
  assert.equal(resolveBackgroundShapeCoordSpaceAndAnchor(pctShapes, pctShapes[1]).explicitAnchor, true);

  const centeredLocal = [
    { kind: 'circle', cx: -20, cy: -18, r: 8 },
    { kind: 'rect', x: 18, y: -16, w: 12, h: 12 },
  ];
  assert.equal(
    resolveBackgroundShapeCoordSpaceAndAnchor(centeredLocal, centeredLocal[0]).coordSpace,
    'centered_local',
  );
});

test('clampOutOfBoundsNegativeYPolygons heals negative-Y rays without deleting shapes and leaves centered sprites untouched', () => {
  const stageShapes = [
    { kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#0F172A' },
    { kind: 'polygon', y: -5, points: [[20, -22], [50, 40], [80, -18]], fill: '#FBBF24' },
    { kind: 'polyline', points: [{ x: 10, y: -12 }, { x: 20, y: 15 }], stroke: '#FACC15' },
  ];
  const healed = clampOutOfBoundsNegativeYPolygons(stageShapes);
  assert.equal(healed.shapes.length, 3, 'Must NOT delete shapes when non-destructively clamping');
  assert.equal(healed.clampedCount, 2);
  assert.deepEqual(healed.clampedIndices, [1, 2]);
  assert.equal((healed.shapes[1] as { y: number }).y, 0);
  assert.deepEqual((healed.shapes[1] as { points: number[][] }).points, [
    [20, 0],
    [50, 40],
    [80, 0],
  ]);
  assert.deepEqual((healed.shapes[2] as { points: Array<{ x: number; y: number }> }).points, [
    { x: 10, y: 0 },
    { x: 20, y: 15 },
  ]);

  const centeredSprite = [
    { kind: 'circle', cx: -20, cy: -18, r: 8, fill: '#FACC15' },
    { kind: 'rect', x: 18, y: -16, w: 12, h: 12, fill: '#38BDF8' },
    { kind: 'polygon', points: [[0, -28], [-12, 12], [12, 12]], fill: '#F59E0B' },
  ];
  const untouched = clampOutOfBoundsNegativeYPolygons(centeredSprite);
  assert.equal(untouched.clampedCount, 0);
});

test('validateAndAutoFixBlueprint coerces numeric and invalid object fills without rejecting shapes', () => {
  const blueprint = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Fill Healing Test',
    shots: [
      {
        shotId: 's01',
        durationSec: 4,
        narration: 'Testing non-destructive fill coercion.',
        background: 'blank_canvas',
        props: [
          {
            id: 'orb_num',
            type: 'custom',
            x: 0.5,
            y: 0.5,
            customShapes: [
              { kind: 'circle', cx: 0, cy: 0, r: 14, fill: 0xffaa00 },
              { kind: 'rect', x: -10, y: 20, w: 20, h: 10, fill: { invalid: true } },
            ],
          },
        ],
      },
    ],
  };
  const result = validateAndAutoFixBlueprint(JSON.stringify(blueprint));
  assert.equal(result.ok, true);
  assert.ok(result.autoFixes.some((f) => f.code === 'FILL_NUMERIC_COERCED'));
  assert.ok(result.autoFixes.some((f) => f.code === 'FILL_INVALID_COERCED'));
  const props = (result.fixedObject as { shots: Array<{ props: Array<{ customShapes: Array<{ fill: string }> }> }> }).shots[0].props;
  assert.equal(props[0].customShapes.length, 2);
  assert.equal(props[0].customShapes[0].fill, '#FFAA00');
  assert.equal(props[0].customShapes[1].fill, '#94A3B8');
});

test('resolveBrandProfileOnBlueprintImport respects preserveBrandWhenOmitted option without breaking default reset', () => {
  const prevBrand: CreatorBrandProfile = {
    brandName: 'Pandit Ji Online',
    logoUrl: '',
    websiteCta: 'www.panditjionline.online',
    placementMode: 'always_on',
    language: 'hindi_devanagari',
    visualPreset: 'vedic_astrology',
    tone: 'calm_spiritual',
    customTone: '',
  };

  // Default behavior: resets omitted fields cleanly
  const defaultReset = resolveBrandProfileOnBlueprintImport(prevBrand, {}, 'general_shorts', false);
  assert.equal(defaultReset.brandName, '');
  assert.equal(defaultReset.websiteCta, '');

  // Opt-in preserve mode: keeps user brand when JSON omits fields
  const preserved = resolveBrandProfileOnBlueprintImport(prevBrand, {}, 'general_shorts', false, {
    preserveBrandWhenOmitted: true,
  });
  assert.equal(preserved.brandName, 'Pandit Ji Online');
  assert.equal(preserved.websiteCta, 'www.panditjionline.online');

  // Explicit fields still override even when preserve mode is ON
  const overridden = resolveBrandProfileOnBlueprintImport(
    prevBrand,
    { brandName: 'Custom Channel', footerHandle: '@custom' },
    'educational',
    false,
    { preserveBrandWhenOmitted: true },
  );
  assert.equal(overridden.brandName, 'Custom Channel');
  assert.equal(overridden.websiteCta, '@custom');
});

test('isTtsEndpoint404Error detects structured code and HTTP 404 TTS messages', () => {
  const coded = Object.assign(new Error('endpoint missing'), { code: TTS_ENDPOINT_404_CODE });
  assert.equal(isTtsEndpoint404Error(coded), true);
  assert.equal(
    isTtsEndpoint404Error(`[${TTS_ENDPOINT_404_CODE}] Server TTS endpoint returned HTTP 404.`),
    true,
  );
  assert.equal(isTtsEndpoint404Error('Direct male fallback returned HTTP 404.'), false);
  assert.equal(isTtsEndpoint404Error('TTS endpoint returned 404 Not Found'), true);
  assert.equal(isTtsEndpoint404Error('Network timeout 500'), false);
});

test('validateAndAutoFixBlueprint with nonDestructiveClamp preserves negative-Y polygons and clamps to y>=0', () => {
  const blueprint = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Non-Destructive Clamp Check',
    shots: [
      {
        shotId: 's01',
        durationSec: 4,
        narration: 'Dawn rays stay intact.',
        background: 'blank_canvas',
        backgroundShapes: [
          { kind: 'rect', x: 50, y: 50, w: 100, h: 100, fill: '#0F172A' },
          { kind: 'polygon', points: [[20, -22], [50, 40], [80, -18]], fill: '#FBBF24' },
        ],
      },
    ],
  };

  const res = validateAndAutoFixBlueprint(JSON.stringify(blueprint), {
    nonDestructiveClamp: true,
  });
  assert.equal(res.ok, true);
  assert.ok(res.autoFixes.some((f) => f.code === 'BG_POLYGON_NEGATIVE_Y_CLAMPED'));
  const fixedBg = (res.fixedObject as { shots: Array<{ backgroundShapes: Array<{ points?: number[][] }> }> })
    .shots[0].backgroundShapes;
  assert.equal(fixedBg.length, 2, 'Shape count must stay preserved when nonDestructiveClamp=true');
  assert.deepEqual(fixedBg[1].points, [
    [20, 0],
    [50, 40],
    [80, 0],
  ]);
});

test('computePreflightExportParitySummary verifies brand, footer, aspect, resolution, and audio peak parity', () => {
  const matched = computePreflightExportParitySummary({
    previewBrandName: 'Pandit Ji Online',
    exportBrandName: 'Pandit Ji Online',
    previewFooterHandle: 'www.panditjionline.online',
    exportFooterHandle: 'www.panditjionline.online',
    previewAspectRatio: '9:16',
    exportAspectRatio: '9:16',
    previewResolution: '1080p',
    exportResolution: '1080p',
    hasMasteredVoiceAudio: true,
    audioPeakLinear: 0.72,
  });
  assert.equal(matched.ok, true);
  assert.equal(matched.mismatches.length, 0);
  assert.equal(matched.warnings.length, 0);

  const mismatched = computePreflightExportParitySummary({
    previewBrandName: 'Pandit Ji Online',
    exportBrandName: 'Other Brand',
    previewFooterHandle: 'www.panditjionline.online',
    exportFooterHandle: '@other',
    previewAspectRatio: '9:16',
    exportAspectRatio: '16:9',
    previewResolution: '720p',
    exportResolution: '1080p',
    hasMasteredVoiceAudio: true,
    audioPeakLinear: 1.02,
  });
  assert.equal(mismatched.ok, false);
  assert.equal(mismatched.mismatches.length, 3);
  assert.ok(mismatched.warnings.some((w) => /resolution/i.test(w)));
  assert.ok(mismatched.warnings.some((w) => /clipping/i.test(w)));
});
