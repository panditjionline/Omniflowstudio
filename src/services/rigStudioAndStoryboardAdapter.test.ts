import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyEdgeChromaFloodMask,
  buildParallaxSceneBackgroundDef,
  buildRiggedCharacterDef,
  buildRiggedPropDef,
  clampNormalizedCropRect,
  computeParallaxBandRects,
  computeTargetResizeDimensions,
} from './rigStudioImageProcessor';
import {
  buildAiImageStoryboardPrompt,
  convertImageStoryboardToBlueprintV5,
  createSampleImageStoryboardV1Json,
  inferRigMimeTypeFromName,
  isImageStoryboardV1Json,
  isJsonStoryboardFile,
  isSupportedRigImageFile,
  matchFilesToImageSlots,
  partitionUploadedStoryboardFiles,
  validateImageStoryboardV1,
} from './imageStoryboardAdapter';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import {
  clearCustomAssetVault,
  getCachedCustomAssetVaultItems,
  isCustomAssetVaultEnabled,
  mergeVaultIntoAssetLibrary,
  saveRiggedAssetsToVault,
  setCustomAssetVaultEnabled,
} from './customAssetVaultService';

test('1. computeTargetResizeDimensions preserves aspect ratio and caps max side', () => {
  const tall = computeTargetResizeDimensions(1536, 2048, 768);
  assert.equal(tall.height, 768);
  assert.equal(tall.width, 576);

  const wide = computeTargetResizeDimensions(2560, 1440, 1280);
  assert.equal(wide.width, 1280);
  assert.equal(wide.height, 720);

  const small = computeTargetResizeDimensions(320, 480, 768);
  assert.equal(small.width, 320);
  assert.equal(small.height, 480);
});

test('2. clampNormalizedCropRect keeps boxes inside [0..1] and slugs id', () => {
  const clamped = clampNormalizedCropRect({
    id: 'Hero Rahul!!',
    label: 'Hero Rahul',
    category: 'character',
    facing: 'right',
    x: -0.2,
    y: 0.92,
    w: 1.4,
    h: 0.3,
    scale: 4.5,
  });
  assert.equal(clamped.id, 'hero_rahul');
  assert.equal(clamped.x, 0);
  assert.equal(clamped.w, 1);
  assert.ok(clamped.y + clamped.h <= 1.0001);
  assert.equal(clamped.scale, 2.5);
});

test('3. applyEdgeChromaFloodMask removes border white background while keeping center subject opaque', () => {
  const w = 10;
  const h = 10;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Fill everything with white background
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 255;
    rgba[i * 4 + 1] = 255;
    rgba[i * 4 + 2] = 255;
    rgba[i * 4 + 3] = 255;
  }
  // Draw an opaque colored subject in center [3..6] x [3..6]
  for (let y = 3; y <= 6; y++) {
    for (let x = 3; x <= 6; x++) {
      const o = (y * w + x) * 4;
      rgba[o] = 220;
      rgba[o + 1] = 90;
      rgba[o + 2] = 30;
      rgba[o + 3] = 255;
    }
  }

  const res = applyEdgeChromaFloodMask(rgba, w, h, { tolerance: 30, featherAlpha: false });
  assert.equal(res.hadPreexistingAlpha, false);
  assert.ok(res.removedPixels > 50, 'should clear connected white border pixels');
  assert.equal(rgba[3], 0, 'top-left corner must be transparent');
  assert.equal(rgba[(4 * w + 4) * 4 + 3], 255, 'center pixel must remain opaque');
});

test('4. computeParallaxBandRects splits scene into 3 overlapping depth bands', () => {
  const bands = computeParallaxBandRects(720, 1280);
  assert.equal(bands.length, 3);
  assert.deepEqual(
    bands.map((b) => [b.role, b.parallaxSpeed, b.zIndex]),
    [
      ['far', 0.15, -30],
      ['mid', 0.55, -20],
      ['fg', 0.95, 60],
    ],
  );
  assert.equal(bands[0].srcY, 0);
  assert.equal(bands[2].srcY + bands[2].srcH, 1280);
});

test('5. rig builders create schema-clean character, prop, and parallax background defs', () => {
  const tinyUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const charRig = buildRiggedCharacterDef({
    id: 'Hero Aarav',
    label: 'Hero Aarav',
    mediaKey: 'aarav_img',
    mediaDataUri: tinyUri,
    width: 400,
    height: 600,
    facing: 'right',
  });
  assert.equal(charRig.category, 'characters');
  assert.equal(charRig.characterDef?.style, 'custom');
  assert.equal(charRig.characterDef?.autoLimbs, false);
  assert.equal(charRig.characterDef?.customShapes?.[0]?.partRole, 'head');
  assert.equal(charRig.characterDef?.customShapes?.[0]?.src, '#/assetLibrary/media/aarav_img');

  const propRig = buildRiggedPropDef({
    id: 'Golden Scroll',
    label: 'Golden Scroll',
    mediaKey: 'scroll_img',
    mediaDataUri: tinyUri,
    width: 300,
    height: 200,
  });
  assert.equal(propRig.category, 'props');
  assert.equal(propRig.propDef?.type, 'custom');
  assert.equal(propRig.propDef?.customShapes?.[0]?.src, '#/assetLibrary/media/scroll_img');

  const bands = computeParallaxBandRects(720, 1280).map((g) => ({
    geometry: g,
    mediaKey: `temple_${g.role}`,
    dataUri: tinyUri,
  }));
  const bgRig = buildParallaxSceneBackgroundDef({
    id: 'Temple Yard',
    label: 'Temple Yard',
    bands,
    width: 720,
    height: 1280,
  });
  assert.equal(bgRig.category, 'backgrounds');
  assert.equal(bgRig.backgroundDef?.background, 'blank_canvas');
  assert.equal(bgRig.backgroundDef?.backgroundShapes?.length, 3);
  assert.equal(bgRig.backgroundDef?.backgroundShapes?.[2]?.parallaxSpeed, 0.95);
});

test('6. validateImageStoryboardV1 validates omniflow-image-storyboard-v1 and matchFilesToImageSlots matches prefixes', () => {
  const sampleJson = createSampleImageStoryboardV1Json();
  assert.equal(isImageStoryboardV1Json(sampleJson), true);
  assert.equal(isImageStoryboardV1Json('{"schema":"other"}'), false);

  const val = validateImageStoryboardV1(sampleJson);
  assert.equal(val.ok, true);
  assert.ok(val.doc);
  assert.equal(val.doc.imageSlots.length, 3);
  assert.equal(val.doc.shots.length, 2);

  const matched = matchFilesToImageSlots(val.doc.imageSlots, [
    { name: '01_temple_courtyard.webp' },
    { name: 'hero_aarav.png' },
    { name: 'unknown_extra.png' },
  ]);
  assert.equal(matched.matches[0].matchedFileName, '01_temple_courtyard.webp');
  assert.equal(matched.matches[0].confidence, 'normalized');
  assert.equal(matched.matches[1].matchedFileName, 'hero_aarav.png');
  assert.equal(matched.matches[1].confidence, 'exact');
  assert.equal(matched.matches[2].confidence, 'none');
  assert.equal(matched.unmatchedFiles.length, 1);
});

test('7. convertImageStoryboardToBlueprintV5 outputs valid v5 blueprint + NormalizedStoryboardDoc', () => {
  const sampleJson = createSampleImageStoryboardV1Json();
  const val = validateImageStoryboardV1(sampleJson);
  assert.ok(val.doc);

  const tinyUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const charRig = buildRiggedCharacterDef({
    id: 'hero_aarav',
    label: 'Aarav',
    mediaKey: 'aarav_sprite',
    mediaDataUri: tinyUri,
    width: 400,
    height: 600,
  });

  const converted = convertImageStoryboardToBlueprintV5({
    doc: val.doc,
    riggedAssetsBySlotId: {
      hero_aarav: charRig,
    },
  });

  assert.equal(converted.preset.schemaVersion, 'omniflow-master-blueprint-v5');
  assert.equal(converted.preset.renderMode, 'volumetric_25d');
  assert.equal(converted.storyboard.schemaVersion, 'omniflow-master-blueprint-v5');
  assert.equal(converted.storyboard.scenes.length, 2);
  assert.ok(converted.storyboard.scenes[0].customAnim?.blueprintShot?.backgroundAssetRef);
  assert.equal(
    converted.storyboard.scenes[0].customAnim?.blueprintShot?.characters?.[0]?.assetRef,
    'hero_aarav',
  );

  // Must pass core schema validator cleanly with 0 blocking errors
  const schemaReport = validateAndAutoFixBlueprint(converted.jsonText);
  assert.equal(schemaReport.ok, true, `Schema validator errors: ${schemaReport.errors.join('; ')}`);
});

test('8. saveRiggedAssetsToVault persists rigs and merges cleanly into assetLibrary', async () => {
  await clearCustomAssetVault();
  setCustomAssetVaultEnabled(false);

  const tinyUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const charRig = buildRiggedCharacterDef({
    id: 'vault_hero',
    label: 'Vault Hero',
    mediaKey: 'vault_hero_media',
    mediaDataUri: tinyUri,
    width: 400,
    height: 600,
  });

  const res = await saveRiggedAssetsToVault([charRig.vaultItem], { enableVault: true });
  assert.equal(res.savedCount, 1);
  assert.equal(isCustomAssetVaultEnabled(), true);
  assert.equal(getCachedCustomAssetVaultItems().length, 1);

  const merged = mergeVaultIntoAssetLibrary({
    characters: {
      local_char: { name: 'Local' },
    },
  });
  assert.ok(merged?.characters?.vault_hero, 'Vault character should merge into assetLibrary');
  assert.ok(merged?.characters?.local_char, 'Active JSON character must be preserved');
  assert.ok(merged?.media?.vault_hero_media, 'Vault media dependency must merge into assetLibrary.media');

  await clearCustomAssetVault();
  setCustomAssetVaultEnabled(false);
});

test('9. buildAiImageStoryboardPrompt emits complete omniflow-image-storyboard-v1 schema & slotId.png image prompt guide', () => {
  const prompt = buildAiImageStoryboardPrompt();
  assert.ok(prompt.includes('omniflow-image-storyboard-v1'));
  assert.ok(prompt.includes('"imageSlots"'));
  assert.ok(prompt.includes('"shots"'));
  for (const field of ['lightingMood', 'cameraMove', 'ambientEffect', 'speakerId', 'durationSec', 'narration']) {
    assert.ok(prompt.includes(field), `Prompt must document ${field}`);
  }
  assert.ok(prompt.includes('isolated on clean solid white/studio background, front view'));
  assert.ok(prompt.includes('slotId.png'));
});

test('10. JS file-type validators accept PNG/JPG/WebP/SVG/JSON even when Android Downloads leaves file.type empty', () => {
  assert.equal(isSupportedRigImageFile({ name: 'hero_aarav.png', type: '' }), true);
  assert.equal(isSupportedRigImageFile({ name: 'scene.WEBP', type: '' }), true);
  assert.equal(isSupportedRigImageFile({ name: 'prop.svg', type: 'image/svg+xml' }), true);
  assert.equal(isSupportedRigImageFile({ name: 'storyboard.json', type: 'application/json' }), false);
  assert.equal(isSupportedRigImageFile({ name: 'movie.mp4', type: 'video/mp4' }), false);

  assert.equal(isJsonStoryboardFile({ name: 'episode_1.json', type: '' }), true);
  assert.equal(isJsonStoryboardFile({ name: 'data', type: 'application/json' }), true);
  assert.equal(isJsonStoryboardFile({ name: 'hero.png', type: 'image/png' }), false);
});

test('11. inferRigMimeTypeFromName and partitionUploadedStoryboardFiles handle Android empty-MIME multi-select & images-before-JSON matching', () => {
  assert.equal(inferRigMimeTypeFromName('hero_aarav.png', ''), 'image/png');
  assert.equal(inferRigMimeTypeFromName('scene.JPG', ''), 'image/jpeg');
  assert.equal(inferRigMimeTypeFromName('story.json', ''), 'application/json');

  // Simulate selecting images with empty Android MIME before JSON arrives
  const queuedBeforeJson = [
    { name: 'hero_aarav.png', type: '' },
    { name: 'temple_courtyard.webp', type: '' },
    { name: 'readme.pdf', type: 'application/pdf' },
  ];
  const part1 = partitionUploadedStoryboardFiles(queuedBeforeJson);
  assert.equal(part1.jsonFiles.length, 0);
  assert.equal(part1.imageFiles.length, 2);
  assert.equal(part1.unsupportedFiles.length, 1);

  // Now JSON arrives afterward -> pending images match slots automatically
  const val = validateImageStoryboardV1(createSampleImageStoryboardV1Json());
  assert.ok(val.doc);
  const { matches, unmatchedFiles } = matchFilesToImageSlots(val.doc.imageSlots, part1.imageFiles);
  assert.equal(matches.filter((m) => Boolean(m.file)).length, 2);
  assert.equal(unmatchedFiles.length, 0);
});
