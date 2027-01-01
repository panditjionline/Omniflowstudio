import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import {
  clearCustomAssetVault,
  exportPortableProjectBundleZip,
  findEnabledVaultItemById,
  getCachedCustomAssetVaultItems,
  getSelectedVaultItemsForPrompt,
  getVaultItemArrayBuffer,
  getVaultItemBinaryBlob,
  guessVaultClassification,
  importPortableProjectBundleZip,
  importSmartArchiveOrFilesToVault,
  isCustomAssetVaultEnabled,
  recategorizeCustomAssetVaultItem,
  scanGlbBinaryMetadata,
  scanPureJsonModel3d,
  setCustomAssetVaultEnabled,
  shouldSkipSmartImportPath,
  toggleVaultItemPromptSelection,
  upsertCustomAssetVaultItems,
} from '../customAssetVaultService';
import {
  AI_CONTEXT_CLIPBOARD_BYTE_THRESHOLD,
  buildAiMasterContextPayload,
  buildUniversalAiDirectorPrompt,
} from '../parametricSynthesisEngine';
import { createSampleMasterBlueprintFile } from '../cinemaStyleStore';
import {
  applyGlbCustomizationsAtTime,
  applyGlbMaterialOverrides,
  checkGlbInstancingTriangleGuard,
  evaluateGlbClipTimeSec,
  evaluateGlbMorphOverrideWeight,
  normalizeGlbAnimationClip,
  normalizeGlbAttachToBone,
  normalizeGlbBoneOverrides,
  normalizeGlbHideNodes,
  normalizeGlbMorphOverrides,
} from './webgl3d/glbVaultCustomizer';
import { validateWebgl3dShotConfig, type Webgl3dValidationDiagnostic } from './webgl3d/webgl3dValidator';
import type { AudioDriveEnvelopes } from './webgl3d/audioDriveHelper';

/** Helper: build a real glTF 2.0 binary `.glb` ArrayBuffer in memory for scanner tests. */
function buildSyntheticGlbBuffer(gltfJson: Record<string, unknown>): ArrayBuffer {
  const raw = new TextEncoder().encode(JSON.stringify(gltfJson));
  const paddedLen = Math.ceil(raw.length / 4) * 4;
  const totalLen = 12 + 8 + paddedLen;
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true); // version 2
  view.setUint32(8, totalLen, true);
  view.setUint32(12, paddedLen, true);
  view.setUint32(16, 0x4e4f534a, true); // 'JSON'
  const out = new Uint8Array(buf, 20, paddedLen);
  out.fill(0x20); // space padding per glTF spec
  out.set(raw, 0);
  return buf;
}

test('Batch 8.1: Use Vault Assets defaults strictly OFF with zero leakage in prompts, context JSON, sample blueprint & binary getters', async () => {
  await clearCustomAssetVault();
  setCustomAssetVaultEnabled(false);

  assert.equal(isCustomAssetVaultEnabled(), false);

  // Store a secret vault item directly to prove OFF strips it completely
  await upsertCustomAssetVaultItems([
    {
      compositeKey: '3d:3d_characters:secret_cyber_ninja',
      id: 'secret_cyber_ninja',
      category: 'characters',
      vaultDomain: '3d',
      subCategory: '3d_characters',
      label: 'Secret Cyber Ninja',
      sourceFile: 'ninja.glb',
      shapeCount: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      binaryArrayBuffer: new ArrayBuffer(32),
      payload: { sourceKind: 'glb' },
    },
  ]);

  // Selection & binary getters strictly blocked while OFF
  assert.equal(toggleVaultItemPromptSelection('3d:3d_characters:secret_cyber_ninja'), false);
  assert.deepEqual(getSelectedVaultItemsForPrompt(), []);
  assert.equal(findEnabledVaultItemById('secret_cyber_ninja'), null);
  assert.equal(await getVaultItemBinaryBlob('secret_cyber_ninja'), null);
  assert.equal(await getVaultItemArrayBuffer('secret_cyber_ninja'), null);

  // Prompt & AI Context JSON strictly omit all Vault metadata, IDs, and rules when OFF
  const purePrompt = buildUniversalAiDirectorPrompt('full');
  assert.equal(purePrompt.includes('secret_cyber_ninja'), false);
  assert.equal(purePrompt.includes('LOCAL ASSET VAULT CONTRACT'), false);
  assert.equal(purePrompt.includes('vaultAssetId'), false);

  const ctx = buildAiMasterContextPayload({
    mode: 'full',
    useVaultAssets: false,
    selectedVaultItems: [
      {
        id: 'secret_cyber_ninja',
        category: 'characters',
        label: 'Secret Cyber Ninja',
        sourceFile: 'ninja.glb',
        vaultDomain: '3d',
        subCategory: '3d_characters',
      },
    ],
  });
  assert.equal(ctx.vaultIncluded, false);
  assert.equal(ctx.assetCount, 0);
  assert.equal(ctx.jsonString.includes('secret_cyber_ninja'), false);
  assert.equal(ctx.jsonString.includes('vaultAssetId'), false);

  // Sample master blueprint remains 100% pure JSON
  const sampleJson = JSON.stringify(createSampleMasterBlueprintFile());
  assert.equal(sampleJson.includes('vaultAssetId'), false);
  assert.equal(sampleJson.includes('secret_cyber_ninja'), false);

  await clearCustomAssetVault();
});

test('Batch 8.2: Smart ZIP auto-importer skips clutter, auto-routes 2D/audio/3D & supports 1-tap recategorization', async () => {
  await clearCustomAssetVault();
  setCustomAssetVaultEnabled(true);

  assert.equal(shouldSkipSmartImportPath('__MACOSX/._hero.glb'), true);
  assert.equal(shouldSkipSmartImportPath('pack/README.md'), true);
  assert.equal(shouldSkipSmartImportPath('pack/.DS_Store'), true);
  assert.equal(shouldSkipSmartImportPath('pack/notes.exe'), true);
  assert.equal(shouldSkipSmartImportPath('pack/characters/hero_knight.glb'), false);

  assert.equal(guessVaultClassification('vehicles/sports_car.glb').subCategory, '3d_vehicles_creatures');
  assert.equal(guessVaultClassification('env/temple_courtyard.glb').subCategory, '3d_environments_buildings');
  assert.equal(guessVaultClassification('ui/brand_logo.png').subCategory, 'overlays_logos');
  assert.equal(guessVaultClassification('sfx/wind.mp3').subCategory, 'audio');

  const zip = new JSZip();
  zip.file('__MACOSX/._junk.glb', new Uint8Array([1, 2, 3]));
  zip.file('README.txt', 'ignore me');
  zip.file('brand_logo.png', new Uint8Array([137, 80, 78, 71]));
  zip.file('footstep.mp3', new Uint8Array([0x49, 0x44, 0x33]));
  zip.file(
    'models/hero_avatar.glb',
    buildSyntheticGlbBuffer({
      nodes: [{ name: 'Root' }, { name: 'Head' }, { name: 'Hand_R' }],
      meshes: [
        {
          primitives: [
            {
              attributes: { POSITION: 0 },
              indices: 1,
            },
          ],
          extras: { targetNames: ['mouthOpen', 'blinkLeft'] },
        },
      ],
      skins: [{ joints: [0, 1, 2] }],
      animations: [{ name: 'idle' }, { name: 'enter_car' }],
      accessors: [
        { count: 120, min: [-0.4, 0, -0.3], max: [0.4, 1.8, 0.3], type: 'VEC3' },
        { count: 180, type: 'SCALAR' },
      ],
    }),
  );
  zip.file(
    'json/props_pack.json',
    JSON.stringify({
      assetLibrary: {
        models3d: {
          stone_pillar: {
            meshes: [{ id: 'shaft', geometry: 'cylinder', position: [0, 1, 0], height: 2 }],
            actions: { rise: { keyframes: [] } },
          },
        },
      },
    }),
  );

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  const fakeZipFile = {
    name: 'studio_pack.zip',
    type: 'application/zip',
    arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength),
  } as unknown as File;

  const summary = await importSmartArchiveOrFilesToVault([fakeZipFile]);
  assert.equal(summary.skippedFiles, 2);
  assert.equal(summary.media2dImported, 1);
  assert.equal(summary.audioImported, 1);
  assert.equal(summary.assets3dImported, 2); // hero_avatar.glb + stone_pillar models3d

  const all = getCachedCustomAssetVaultItems();
  const glbItem = all.find((i) => i.id === 'hero_avatar');
  assert.ok(glbItem);
  assert.equal(glbItem.vaultDomain, '3d');
  assert.equal(glbItem.subCategory, '3d_characters');
  assert.equal(glbItem.scan3d?.triangleCount, 60);
  assert.deepEqual(glbItem.scan3d?.sizeMeters, [0.8, 1.8, 0.6]);
  assert.deepEqual(glbItem.scan3d?.animations, ['idle', 'enter_car']);
  assert.deepEqual(glbItem.scan3d?.bones, ['Root', 'Head', 'Hand_R']);
  assert.deepEqual(glbItem.scan3d?.morphTargets, ['mouthOpen', 'blinkLeft']);

  // 1-tap manual recategorization
  const moved = await recategorizeCustomAssetVaultItem(
    glbItem.compositeKey,
    '3d',
    '3d_vehicles_creatures',
  );
  assert.ok(moved);
  assert.equal(moved.subCategory, '3d_vehicles_creatures');

  await clearCustomAssetVault();
  setCustomAssetVaultEnabled(false);
});

test('Batch 8.3: 3D auto-scanner enforces caps (24 bones, 32 morphs, 20 nodes) and soft warns >50k tris & >10MB', () => {
  const nodes = Array.from({ length: 40 }, (_, i) => ({ name: `Node_${i}` }));
  const joints = Array.from({ length: 30 }, (_, i) => i);
  const targetNames = Array.from({ length: 40 }, (_, i) => `morph_${i}`);
  const buf = buildSyntheticGlbBuffer({
    nodes,
    skins: [{ joints }],
    meshes: [
      {
        primitives: [{ attributes: { POSITION: 0 }, indices: 1 }],
        extras: { targetNames },
      },
    ],
    accessors: [
      { count: 200000, min: [-1, 0, -1], max: [1, 3, 1] },
      { count: 165000 }, // 55,000 triangles (> 50k warn)
    ],
  });

  const scan = scanGlbBinaryMetadata(buf, 11 * 1024 * 1024); // 11 MB (> 10 MB warn)
  assert.equal(scan.bones.length, 24);
  assert.equal(scan.morphTargets.length, 32);
  assert.equal(scan.nodeNames.length, 20);
  assert.equal(scan.triangleCount, 55000);
  assert.equal(scan.groundNormalized, true);
  assert.equal(scan.forwardAxis, '+Z');
  assert.ok(scan.warnings.some((w) => w.includes('50,000')));
  assert.ok(scan.warnings.some((w) => w.includes('10 MB')));

  const pureScan = scanPureJsonModel3d({
    meshes: [{ id: 'base', geometry: 'box', position: [0, 0.5, 0], width: 2, height: 1, depth: 2 }],
    actions: { spin: {} },
  });
  assert.equal(pureScan.sourceKind, 'models3d');
  assert.deepEqual(pureScan.sizeMeters, [2, 1, 2]);
  assert.deepEqual(pureScan.animations, ['spin']);
});

test('Batch 8.4: Generic .GLB customizer supports slow-mo, reverse playback, post-mixer bones, audioDrive lip-sync, material overrides & instancing guard', () => {
  // Reverse playback (`enter_car` -> `exit_car` with negative timeScale)
  const revSpec = normalizeGlbAnimationClip({
    name: 'enter_car',
    timeScale: -0.5,
    startTime: 0,
    endTime: 4,
    loop: false,
    crossFadeSec: 0.5,
  })!;
  assert.equal(evaluateGlbClipTimeSec(revSpec, 0, 4).localTimeSec, 4);
  assert.equal(evaluateGlbClipTimeSec(revSpec, 2, 4).localTimeSec, 3);
  assert.equal(evaluateGlbClipTimeSec(revSpec, 10, 4).localTimeSec, 0);

  // Slow-mo looping
  const slowSpec = normalizeGlbAnimationClip({ name: 'walk', timeScale: 0.5, loop: true })!;
  assert.equal(evaluateGlbClipTimeSec(slowSpec, 3, 2).localTimeSec, 1.5);

  // Pose hold
  const holdSpec = normalizeGlbAnimationClip({ name: 'pose', timeScale: 0, startTime: 1.25 })!;
  assert.equal(evaluateGlbClipTimeSec(holdSpec, 5, 4).localTimeSec, 1.25);

  // Deterministic audioDrive morphTarget lip-sync
  const env: AudioDriveEnvelopes = {
    sampleRateHz: 10,
    voice: new Float32Array([0, 0, 0.2, 0.6, 0.9, 0.9, 0.5, 0.1, 0, 0]),
  };
  const morphs = normalizeGlbMorphOverrides({
    mouthOpen: {
      audioDrive: { source: 'voice', target: 'scaleY', min: 0, max: 1, gain: 1.2, threshold: 0.05 },
    },
    smile: 0.65,
  });
  const openMid = evaluateGlbMorphOverrideWeight(morphs[0], 0.45, 0.45, 1, env);
  assert.ok(openMid > 0.3, `Expected audio-driven mouthOpen > 0.3, got ${openMid}`);
  assert.equal(evaluateGlbMorphOverrideWeight(morphs[1], 0.5, 0.25, 2, env), 0.65);

  // Full applyGlbCustomizationsAtTime verifying post-mixer boneOverrides & hideNodes
  let mixerTimeSet = -1;
  const headBone = {
    name: 'Head',
    visible: true,
    scale: { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
    rotation: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
  };
  const hatNode = { name: 'Hat', visible: true };
  const influences = [0, 0];
  const res = applyGlbCustomizationsAtTime(
    {
      root: {},
      nodeMap: new Map([['Hat', hatNode]]),
      boneMap: new Map([['Head', headBone]]),
      morphMeshes: [{ dict: { mouthOpen: 0, smile: 1 }, influences }],
      animationSpec: revSpec,
      clipDurationSec: 4,
      mixerSetTime: (t) => {
        mixerTimeSet = t;
        // Simulate mixer resetting bone scale before post-mixer override
        headBone.scale.set(1, 1, 1);
      },
      boneOverrides: normalizeGlbBoneOverrides({ Head: { scale: [1.2, 1.2, 1.2], rotationDeg: [0, 45, 0] } }),
      morphOverrides: morphs,
      hideNodes: new Set(normalizeGlbHideNodes(['Hat'])),
    },
    2,
    0.5,
    4,
    env,
  );
  assert.equal(mixerTimeSet, 3);
  assert.equal(res.hiddenCount, 1);
  assert.equal(hatNode.visible, false);
  assert.equal(headBone.scale.x, 1.2); // post-mixer override wins!
  assert.equal(influences[1], 0.65);

  // Material overrides
  let setHex = '';
  const rootMatObj = {
    name: 'CarBody',
    material: {
      name: 'Paint',
      color: { set: (h: string) => { setHex = h; } },
      clearcoat: 0,
      emissiveIntensity: 0,
      opacity: 1,
      transparent: false,
    },
    traverse(cb: (c: unknown) => void) { cb(this); },
  };
  const matCount = applyGlbMaterialOverrides(rootMatObj as never, {
    Paint: { color: '#FF3300', clearcoat: 0.9, opacity: 0.8 },
  });
  assert.equal(matCount, 1);
  assert.equal(setHex, '#FF3300');
  assert.equal(rootMatObj.material.clearcoat, 0.9);
  assert.equal(rootMatObj.material.transparent, true);

  // attachToBone normalization & <= 3k tri instancing guard
  const atts = normalizeGlbAttachToBone([{ boneName: 'Hand_R', meshId: 'sword_01', offset: [0, 0.1, 0] }]);
  assert.equal(atts.length, 1);
  assert.equal(checkGlbInstancingTriangleGuard(2900).allowed, true);
  assert.equal(checkGlbInstancingTriangleGuard(3500).allowed, false);
});

test('Batch 8.5: Full Master Parity Prompt, >12KB auto-download threshold, Portable Bundle round-trip & Validator fallback', async () => {
  await clearCustomAssetVault();
  setCustomAssetVaultEnabled(true);

  const usedBuf = buildSyntheticGlbBuffer({ nodes: [{ name: 'Body' }] });
  const unusedBuf = buildSyntheticGlbBuffer({ nodes: [{ name: 'Unused' }] });
  await upsertCustomAssetVaultItems([
    {
      compositeKey: '3d:3d_props_weapons:hero_sword',
      id: 'hero_sword',
      category: 'props',
      vaultDomain: '3d',
      subCategory: '3d_props_weapons',
      label: 'Hero Sword',
      sourceFile: 'hero_sword.glb',
      shapeCount: 1,
      createdAt: 1,
      updatedAt: 2,
      mimeType: 'model/gltf-binary',
      binaryArrayBuffer: usedBuf,
      scan3d: scanGlbBinaryMetadata(usedBuf),
      payload: { sourceKind: 'glb' },
    },
    {
      compositeKey: '3d:3d_props_weapons:unused_crate',
      id: 'unused_crate',
      category: 'props',
      vaultDomain: '3d',
      subCategory: '3d_props_weapons',
      label: 'Unused Crate',
      sourceFile: 'unused_crate.glb',
      shapeCount: 1,
      createdAt: 1,
      updatedAt: 1,
      mimeType: 'model/gltf-binary',
      binaryArrayBuffer: unusedBuf,
      scan3d: scanGlbBinaryMetadata(unusedBuf),
      payload: { sourceKind: 'glb' },
    },
  ]);

  // Generate >12KB prompt via many selected manifest entries
  const manyItems = Array.from({ length: 45 }, (_, i) => ({
    id: `asset_${i}`,
    category: 'props',
    label: `Sample 3D Asset Number ${i}`,
    sourceFile: `asset_${i}.glb`,
    vaultDomain: '3d' as const,
    subCategory: '3d_props_weapons',
    scan3d: {
      sourceKind: 'glb' as const,
      sizeMeters: [1, 2, 1] as [number, number, number],
      groundNormalized: true,
      forwardAxis: '+Z' as const,
      triangleCount: 1200,
      animations: ['idle', 'action_a'],
      bones: ['Root', 'Spine', 'Head'],
      morphTargets: ['blink', 'smile'],
      nodeNames: ['Mesh_0'],
      warnings: [],
    },
  }));
  const bigCtx = buildAiMasterContextPayload({
    mode: 'full',
    useVaultAssets: true,
    selectedVaultItems: manyItems,
  });
  assert.equal(bigCtx.vaultIncluded, true);
  assert.ok(bigCtx.byteLength > AI_CONTEXT_CLIPBOARD_BYTE_THRESHOLD);
  assert.equal(bigCtx.shouldPreferDownload, true);
  assert.ok(bigCtx.promptText.includes('LOCAL ASSET VAULT CONTRACT'));
  assert.ok(bigCtx.promptText.includes('Hybrid Auto-Fallback Rule'));
  assert.ok(bigCtx.promptText.includes('negative = reverse playback'));

  // Portable Bundle (.zip) packs ONLY referenced Vault assets
  const blueprint = {
    schemaVersion: 'omniflow-master-blueprint-v5',
    shots: [
      {
        shotId: 's1',
        webgl3d: {
          meshes: [{ id: 'sw', vaultAssetId: 'hero_sword' }],
        },
      },
    ],
  };
  const exported = await exportPortableProjectBundleZip(blueprint);
  assert.equal(exported.packedAssetCount, 1);
  assert.deepEqual(exported.packedAssetIds, ['hero_sword']);

  // Clear and import round-trip
  await clearCustomAssetVault();
  const zipBytes = await exported.zipBlob.arrayBuffer();
  const imported = await importPortableProjectBundleZip(zipBytes);
  assert.equal(imported.restoredAssetCount, 1);
  assert.deepEqual(imported.restoredAssetIds, ['hero_sword']);
  assert.equal(isCustomAssetVaultEnabled(), true);

  // Validator graceful fallback warnings for invalid/missing/instanced vaultAssetId & GLB customizers
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      meshes: [
        {
          id: 'inst_glb',
          vaultAssetId: 'hero_sword',
          instances: { count: 10, area: [5, 0, 5] },
          animationClip: { name: 'idle', timeScale: -2 },
          attachToBone: [{ boneName: 'Hand_R' }], // missing meshId/vaultAssetId
        },
      ],
    },
    '$.webgl3d',
    diags,
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_GLB_INSTANCE_GUARD'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_ATTACHMENT'));
  assert.equal(diags.some((d) => d.severity === 'error'), false);

  await clearCustomAssetVault();
  setCustomAssetVaultEnabled(false);
});
