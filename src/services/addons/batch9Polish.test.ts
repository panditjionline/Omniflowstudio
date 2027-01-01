import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  normalizeWebgl3dCanvasMap,
  renderAnimatedCanvasMapAtTime,
  type AnimatedCanvasMapHandle,
  type Webgl3dCanvasMapSpec,
} from './webgl3d/proceduralCanvasTexture';
import {
  normalizeWebgl3dWorldAnchors,
  projectWorldAnchorNdcToScreenInto,
} from './webgl3d/phase7WorldAndCamera';
import { isMeshEligibleForStaticMerge } from './webgl3d/phase5CapEfficiency';
import {
  createPhysicsMotionScratch,
  evaluatePhysicsMotionInto,
  normalizeWebgl3dPhysicsMotion,
} from './webgl3d/physicsMotionHelper';
import {
  classifyTextureMapSource,
  normalizeWebgl3dTextureMaps,
  resolveTextureMapTierDimCap,
} from './webgl3d/textureMapsHelper';
import {
  validateWebgl3dShotConfig,
  type Webgl3dValidationDiagnostic,
} from './webgl3d/webgl3dValidator';
import {
  computeWebgl3dBackingSize,
  createHeadlessWebgl3dLifecycleHarnessForTest,
} from './webgl3dLayerAddon';
import {
  setCustomAssetVaultEnabled,
  clearCustomAssetVault,
} from '../customAssetVaultService';
import {
  validateAndAutoFixBlueprint,
  createCompactAiBuilderContract,
  normalizeBlueprint,
} from '../blueprintSchemaValidator';
import { DEFAULT_BRAND_PROFILE } from '../../data/creatorPresets';
import { validateAndRepairStoryboardJson } from '../mp4DirectorService';
import { parseAndValidatePresetJson, storyboardSceneToBlueprintShot } from '../cinemaStyleStore';
import {
  buildAiMasterContextPayload,
  buildUniversalAiDirectorPrompt,
} from '../parametricSynthesisEngine';
import { groupBlueprintDiagnosticsByShot } from '../../components/media/BlueprintJsonHealthSummary';

function createStub2dContext() {
  const ops: Array<{ op: string; args: unknown[] }> = [];
  const ctx = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '16px sans-serif',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    save: () => ops.push({ op: 'save', args: [] }),
    restore: () => ops.push({ op: 'restore', args: [] }),
    translate: (...args: unknown[]) => ops.push({ op: 'translate', args }),
    rotate: (...args: unknown[]) => ops.push({ op: 'rotate', args }),
    scale: (...args: unknown[]) => ops.push({ op: 'scale', args }),
    beginPath: () => ops.push({ op: 'beginPath', args: [] }),
    closePath: () => ops.push({ op: 'closePath', args: [] }),
    moveTo: (...args: unknown[]) => ops.push({ op: 'moveTo', args }),
    lineTo: (...args: unknown[]) => ops.push({ op: 'lineTo', args }),
    arc: (...args: unknown[]) => ops.push({ op: 'arc', args }),
    rect: (...args: unknown[]) => ops.push({ op: 'rect', args }),
    roundRect: (...args: unknown[]) => ops.push({ op: 'roundRect', args }),
    fillRect: (...args: unknown[]) => ops.push({ op: 'fillRect', args }),
    clearRect: (...args: unknown[]) => ops.push({ op: 'clearRect', args }),
    fill: () => ops.push({ op: 'fill', args: [] }),
    stroke: () => ops.push({ op: 'stroke', args: [] }),
    fillText: (...args: unknown[]) => ops.push({ op: 'fillText', args }),
    strokeText: (...args: unknown[]) => ops.push({ op: 'strokeText', args }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    measureText: (txt: string) => ({ width: txt.length * 8 }),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

test('Bug 1: canvasMap layers accept .color alias and animated audioDrive scales omitted default dims cleanly', () => {
  const spec: Webgl3dCanvasMapSpec = {
    size: 256,
    coordSpace: 'normalized',
    animated: true,
    layers: [
      {
        kind: 'rect',
        cx: 0.5,
        cy: 0.5,
        color: '#22C55E', // alias for fill when fill omitted!
        audioDrive: { source: 'voice', target: 'scaleY', min: 0.5, max: 2.0 },
      } as unknown as NonNullable<Webgl3dCanvasMapSpec['layers']>[number],
      {
        kind: 'circle',
        cx: 0.25,
        cy: 0.5,
        color: '#38BDF8',
        audioDrive: { source: 'voice', target: 'scaleY', min: 1.0, max: 2.0 },
      } as unknown as NonNullable<Webgl3dCanvasMapSpec['layers']>[number],
    ],
  };

  const norm = normalizeWebgl3dCanvasMap(spec, { maxTexSize: 512 });
  assert.equal(norm.layers[0].fill, '#22C55E');
  assert.equal(norm.layers[1].fill, '#38BDF8');

  const { ctx, ops } = createStub2dContext();
  const handle: AnimatedCanvasMapHandle = {
    spec: norm,
    canvas: { width: 256, height: 256 },
    ctx,
    texture: { needsUpdate: false },
    lastFrameKey: '',
    renderCount: 0,
    uploadCount: 0,
  };

  renderAnimatedCanvasMapAtTime(handle, 0.2, 0.1, null, { fallbackVoiceLevel: 0 });
  const quietRectOp = [...ops].reverse().find((o) => o.op === 'rect');
  const quietArcOp = [...ops].reverse().find((o) => o.op === 'arc');
  const quietRectH = Number(quietRectOp?.args[3] ?? 0);
  const quietCircleR = Number(quietArcOp?.args[2] ?? 0);

  ops.length = 0;
  renderAnimatedCanvasMapAtTime(handle, 0.6, 0.2, null, { fallbackVoiceLevel: 1 });
  const loudRectOp = [...ops].reverse().find((o) => o.op === 'rect');
  const loudArcOp = [...ops].reverse().find((o) => o.op === 'arc');
  const loudRectH = Number(loudRectOp?.args[3] ?? 0);
  const loudCircleR = Number(loudArcOp?.args[2] ?? 0);

  assert.ok(quietRectH > 10 && loudRectH > quietRectH * 3.5);
  assert.ok(quietCircleR > 10 && Math.abs(loudCircleR - quietCircleR * 2) < 1e-4);
});

test('Bug 2: clothWave meshes default receiveShadow=false (preventing self-shadow blotches) unless receiveShadow:true', () => {
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, { isSoftwareGl: false });
  try {
    harness.stepShot({
      shotId: 'cloth_shadow_test',
      engineLayer: 'webgl_3d',
      addons: { webgl3d: true },
      webgl3d: {
        lights: [{ type: 'directional', color: '#FFFFFF', intensity: 1.5, position: [3, 6, 4], castShadow: true }],
        meshes: [
          {
            id: 'banner_auto',
            geometry: 'plane',
            width: 2,
            height: 2,
            clothWave: { amp: 0.08, freq: 2.0 },
            material: { color: '#EF4444' },
          },
          {
            id: 'banner_explicit_receive',
            geometry: 'plane',
            width: 2,
            height: 2,
            clothWave: true,
            receiveShadow: true,
            material: { color: '#3B82F6' },
          },
          {
            id: 'solid_floor',
            geometry: 'box',
            width: 8,
            height: 0.2,
            depth: 8,
            material: { color: '#E2E8F0' },
          },
        ],
      },
    });

    const getFirstChildMesh = (id: string): THREE.Mesh => {
      const grp = harness.state.meshIdToPivotGroup.get(id);
      assert.ok(grp, `missing pivot group ${id}`);
      const m = grp.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh);
      assert.ok(m, `missing Three.Mesh inside ${id}`);
      return m;
    };

    assert.equal(getFirstChildMesh('banner_auto').receiveShadow, false);
    assert.equal(getFirstChildMesh('banner_explicit_receive').receiveShadow, true);
    assert.equal(getFirstChildMesh('solid_floor').receiveShadow, true);
  } finally {
    harness.disposeWorld();
  }
});

test('Bug 3: assetLibrary.models3d + refModel + webgl3d + layerOrder + depthMode survive full import/store/validator pipeline', () => {
  const blueprint = {
    schemaVersion: 'omniflow-master-blueprint-v5',
    presetName: 'Batch9 Bug3 Continuity',
    format: { aspectRatio: '9:16', resolution: '1080p', fps: 60 },
    assetLibrary: {
      models3d: {
        desk_unit: {
          meshes: [
            { id: 'top', geometry: 'box', width: 1.6, height: 0.1, depth: 0.8, position: [0, 0.75, 0], material: { color: '#A16207' } },
          ],
        },
      },
    },
    shots: [
      {
        shotId: 's1',
        durationSec: 4,
        narration: 'Testing full 3D model ref preservation across pipeline.',
        engineLayer: 'webgl_3d',
        layerOrder: '2d_sky_3d_mid_2d_front',
        depthMode: 'locked_front',
        addons: { webgl3d: true },
        webgl3d: {
          transparent: true,
          meshes: [
            { id: 'desk_instance', refModel: 'desk_unit', position: [0, 0, 0] },
          ],
        },
      },
    ],
  };

  const parsedPreset = parseAndValidatePresetJson(JSON.stringify(blueprint));
  assert.equal(parsedPreset.ok, true);
  if (parsedPreset.ok) {
    assert.ok(parsedPreset.preset.assetLibrary?.models3d?.desk_unit, 'parseAndValidatePresetJson preserves assetLibrary.models3d');
    const firstShot = parsedPreset.preset.shots?.[0] as { engineLayer?: string; layerOrder?: string; depthMode?: string } | undefined;
    assert.equal(firstShot?.engineLayer, 'webgl_3d');
    assert.equal(firstShot?.layerOrder, '2d_sky_3d_mid_2d_front');
    assert.equal(firstShot?.depthMode, 'locked_front');
  }

  const repaired = validateAndRepairStoryboardJson(JSON.stringify(blueprint), DEFAULT_BRAND_PROFILE);
  const rawModels3d = (repaired.normalized as { assetLibrary?: { models3d?: Record<string, unknown> } }).assetLibrary?.models3d;
  assert.ok(rawModels3d && rawModels3d.desk_unit, 'mp4DirectorService preserves assetLibrary.models3d');
  const s0 = repaired.normalized.scenes[0] as unknown as {
    engineLayer?: string;
    layerOrder?: string;
    depthMode?: string;
    webgl3d?: { meshes?: Array<{ refModel?: string }> };
    customAnim?: { blueprintShot?: { engineLayer?: string; layerOrder?: string; depthMode?: string; webgl3d?: { meshes?: unknown[] } } };
  };
  assert.equal(s0.engineLayer, 'webgl_3d');
  assert.equal(s0.layerOrder, '2d_sky_3d_mid_2d_front');
  assert.equal(s0.depthMode, 'locked_front');
  assert.ok(s0.webgl3d?.meshes?.[0]?.refModel === 'desk_unit');
  assert.equal(s0.customAnim?.blueprintShot?.layerOrder, '2d_sky_3d_mid_2d_front');

  const roundTripShot = storyboardSceneToBlueprintShot(repaired.normalized.scenes[0], 0, 'custom_topic');
  assert.equal(roundTripShot.engineLayer, 'webgl_3d');
  assert.equal(roundTripShot.layerOrder, '2d_sky_3d_mid_2d_front');
  assert.equal(roundTripShot.depthMode, 'locked_front');

  const normDoc = normalizeBlueprint(blueprint);
  const normModels = (normDoc as { assetLibrary?: { models3d?: Record<string, unknown> } }).assetLibrary?.models3d;
  assert.ok(normModels && normModels.desk_unit, 'normalizeBlueprint preserves assetLibrary.models3d');

  const schemaCheck = validateAndAutoFixBlueprint(blueprint);
  assert.equal(schemaCheck.errors.length, 0);
  assert.ok((schemaCheck.webgl3dStats?.assetRefCount ?? 0) >= 1);
  assert.ok((schemaCheck.webgl3dStats?.maxMeshes ?? 0) >= 1);
});

test('Bug 4: sharedWorld environmentOverrides updates sky/stars/clouds/fog/background on Shot 2 and restores Shot 1 on scrub back', () => {
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  try {
    const baseShot = {
      shotId: 'day_shot_1',
      engineLayer: 'webgl_3d',
      addons: { webgl3d: true },
      webgl3d: {
        backgroundColor: '#BAE6FD',
        fog: { enabled: false },
        hdriSky: { enabled: false },
        sharedWorld: { id: 'open_plaza' },
        meshes: [
          { id: 'plaza', geometry: 'box', width: 6, height: 0.2, depth: 6, material: { color: '#CBD5E1' } },
        ],
      },
    };
    const nightShot = {
      shotId: 'night_shot_2',
      engineLayer: 'webgl_3d',
      addons: { webgl3d: true },
      webgl3d: {
        sharedWorld: {
          id: 'open_plaza',
          environmentOverrides: {
            background: '#0F172A',
            fog: { enabled: true, color: '#1E293B', density: 0.05 },
            hdriSky: {
              enabled: true,
              topColor: '#020617',
              horizonColor: '#1E1B4B',
              bottomColor: '#0F172A',
              starDensity: 0.8,
              clouds: { enabled: true, coverage: 0.45, opacity: 0.65 },
            },
          },
        },
      },
    };

    // Shot 1 initially has NO sky dome and NO fog
    harness.stepShot(baseShot, 1080, 1920, false);
    const stats1 = harness.getStats();
    assert.equal(stats1.skyDomeVisible, false);
    assert.equal(stats1.activeFogDensity, null);
    assert.equal(stats1.activeBackgroundColor, '#BAE6FD');

    // Step forward to Shot 2 -> lazy creates + enables star/cloud skyDome & night fog & background
    harness.stepShot(nightShot, 1080, 1920, false);
    const stats2 = harness.getStats();
    assert.equal(stats2.worldReuseCount, 1);
    assert.equal(stats2.skyDomeVisible, true);
    assert.ok(Math.abs((stats2.activeFogDensity ?? 0) - 0.05) < 1e-4);
    assert.equal(stats2.activeBackgroundColor, '#0F172A');

    // Scrub BACK to Shot 1 -> exact baseline restored!
    harness.stepShot(baseShot, 1080, 1920, false);
    const statsBack = harness.getStats();
    assert.equal(statsBack.worldReuseCount, 2);
    assert.equal(statsBack.skyDomeVisible, false);
    assert.equal(statsBack.activeFogDensity, null);
    assert.equal(statsBack.activeBackgroundColor, '#BAE6FD');
  } finally {
    harness.disposeWorld();
  }
});

test('Bug 5: Test 21 portrait lookAtMeshId frustum clip diagnostic, opt-in hideWhenOffScreen, and clampToSafeZone default intact', () => {
  // 1) Validator emits non-blocking WEBGL3D_LOOKAT_FRUSTUM_CLIP when lookAtMeshId="two" in 9:16 portrait pushes "one" outside frustum
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      camera: { fov: 45, position: [0, 2.4, 7.5], lookAtMeshId: 'two' },
      meshes: [
        { id: 'one', geometry: 'sphere', position: [-2, 0.4, 0], material: { color: '#38BDF8' } },
        { id: 'two', geometry: 'box', position: [2, 0.5, 0], material: { color: '#F59E0B' } },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
    { aspectRatio: '9:16' },
  );
  assert.ok(
    diags.some((d) => d.code === 'WEBGL3D_LOOKAT_FRUSTUM_CLIP' && d.severity === 'warning'),
    'Expected WEBGL3D_LOOKAT_FRUSTUM_CLIP warning for portrait Test 21 layout',
  );

  // 2) worldAnchors: default clampToSafeZone remains true, while hideWhenOffScreen:true sets visible=false off-screen
  const anchors = normalizeWebgl3dWorldAnchors([
    { id: 'a_default', meshId: 'one', label: 'One' },
    { id: 'a_hide', meshId: 'one', label: 'One Hidden', hideWhenOffScreen: true },
  ]);
  assert.equal(anchors[0].clampToSafeZone, true);
  assert.equal(anchors[0].hideWhenOffScreen, false);
  assert.equal(anchors[1].hideWhenOffScreen, true);

  const outDefault = {
    id: '',
    label: '',
    x: 0,
    y: 0,
    ndcZ: 0,
    visible: false,
    opacity: 1,
    pinColor: '#FFFFFF',
    bgColor: '#000000',
    textColor: '#FFFFFF',
    sublabel: '',
    leaderLenPx: 0,
    clamped: false,
  };
  const outHidden = { ...outDefault };
  projectWorldAnchorNdcToScreenInto(-1.35, 0.1, 0.4, anchors[0], 1, outDefault);
  projectWorldAnchorNdcToScreenInto(-1.35, 0.1, 0.4, anchors[1], 1, outHidden);
  assert.equal(outDefault.visible, true);
  assert.equal(outHidden.visible, false);

  // 3) local lookAtMeshId aim in scene graph points toward "two" cleanly
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, { isSoftwareGl: false });
  try {
    harness.stepShot(
      {
        shotId: 't21',
        engineLayer: 'webgl_3d',
        addons: { webgl3d: true },
        webgl3d: {
          camera: { fov: 45, position: [0, 2.4, 7.5], lookAtMeshId: 'two' },
          meshes: [
            { id: 'one', geometry: 'sphere', position: [-2, 0.4, 0] },
            { id: 'two', geometry: 'box', position: [2, 0.5, 0] },
          ],
        },
      },
      1080,
      1920,
    );
    const res = harness.applyPostSpringLookAtAndDof('two', null);
    assert.ok(res.lookAtY !== null && Math.abs(res.lookAtY - 0.5) < 1e-4);
  } finally {
    harness.disposeWorld();
  }
});

test('Batch 9.1: exportFullRes3d unlocks 1.0x strictly for offline GPU non-draft exports while Preview stays <=0.75x', () => {
  // Legacy 3-arg call (Live Preview / default) capped <= 0.75x
  const previewDims = computeWebgl3dBackingSize(1080, 1920, 0.75);
  assert.equal(previewDims.width, 810);
  assert.equal(previewDims.height, 1440);

  // Even if JSON/caller requests 1.0 scale without exportFullRes3d + isOfflineExport, stays <= 0.75x
  const previewReq10 = computeWebgl3dBackingSize(1080, 1920, 1.0, {
    isOfflineExport: false,
    exportFullRes3d: true,
    qualityMode: 'master',
    isSoftwareGl: false,
  });
  assert.equal(previewReq10.width, 810);

  // Offline export with exportFullRes3d:false stays capped <= 0.75x
  const exportOff = computeWebgl3dBackingSize(1080, 1920, 1.0, {
    isOfflineExport: true,
    exportFullRes3d: false,
    qualityMode: 'master',
    isSoftwareGl: false,
  });
  assert.equal(exportOff.width, 810);

  // Offline export on draft OR Software GL stays capped <= 0.75x even when exportFullRes3d:true
  const exportDraft = computeWebgl3dBackingSize(1080, 1920, 1.0, {
    isOfflineExport: true,
    exportFullRes3d: true,
    qualityMode: 'draft',
    isSoftwareGl: false,
  });
  assert.equal(exportDraft.width, 810);

  const exportSwGl = computeWebgl3dBackingSize(1080, 1920, 1.0, {
    isOfflineExport: true,
    exportFullRes3d: true,
    qualityMode: 'ultra',
    isSoftwareGl: true,
  });
  assert.equal(exportSwGl.width, 810);

  // Offline export + exportFullRes3d:true + balanced/master/ultra GPU unlocks 1.0x crisp 1080x1920!
  const exportFullRes = computeWebgl3dBackingSize(1080, 1920, 1.0, {
    isOfflineExport: true,
    exportFullRes3d: true,
    qualityMode: 'balanced',
    isSoftwareGl: false,
  });
  assert.equal(exportFullRes.width, 1080);
  assert.equal(exportFullRes.height, 1920);
});

test('Batch 9.2: groupBlueprintDiagnosticsByShot cleanly groups per-shot & global findings while ignoring stale preset noise', () => {
  const grouped = groupBlueprintDiagnosticsByShot(
    {
      ok: false,
      errors: [{ severity: 'error', code: 'ERR_1', path: '$.shots[2].characters[0]', message: 'Bad char' }],
      warnings: [
        { severity: 'warning', code: 'STALE_TEMPLATE_PRESET_MISMATCH', path: '$.audio', message: 'Ignore me' },
        { severity: 'warning', code: 'WEBGL3D_LOOKAT_FRUSTUM_CLIP', path: '$.shots[0].webgl3d.camera', message: 'Frustum clip' },
        { severity: 'warning', code: 'Shot #2', path: 'webgl3d', message: 'Shot #2 cloth warning' },
      ],
      autoFixes: [{ severity: 'autofix', code: 'AUTO_FIX_CLAMP', path: '$.shots[0].durationSec', message: 'Clamped duration' }],
      preflight: {
        blocking: false,
        qualityScore: 90,
        errorCount: 0,
        warningCount: 1,
        qualityHintCount: 0,
        findings: [
          { severity: 'warning', code: 'PF_GLOB', path: '$.format', message: 'Portrait 9:16 verified' },
        ],
      },
      stats: {
        shotCount: 3,
        totalDurationSec: 12,
        characterCount: 1,
        propCount: 0,
        customShapeCount: 0,
        backgroundShapeCount: 0,
        assetLibraryEntries: 0,
        inlineMediaBytes: 0,
        estimatedJsonKB: 4,
        maxShotActiveShapes: 4,
        maxShotShadowBlurShapes: 0,
        detectedAspectRatio: '9:16',
      },
      fixedObject: null,
      fixedJsonText: '',
    },
    ['Normalized Shot #2 spacing'],
    ['Global advisory note'],
  );

  assert.equal(grouped.shots.length, 3);
  assert.equal(grouped.shots[0].shotNumber, 1);
  assert.equal(grouped.shots[0].items.length, 2); // warning + autoFix on shots[0]
  assert.equal(grouped.shots[1].shotNumber, 2); // message "Shot #2 ..."
  assert.equal(grouped.shots[1].items.length, 2);
  assert.equal(grouped.shots[2].shotNumber, 3);
  assert.equal(grouped.shots[2].items.length, 1);
  assert.equal(grouped.globalItems.length, 2); // preflight $.format + extraWarning
});

test('Batch 9.3: textureMaps enforces offline-only safety, zero Vault reads when OFF, and tier dimension caps', async () => {
  await clearCustomAssetVault();
  setCustomAssetVaultEnabled(false);

  assert.equal(resolveTextureMapTierDimCap('draft'), 256);
  assert.equal(resolveTextureMapTierDimCap('balanced'), 512);
  assert.equal(resolveTextureMapTierDimCap('master'), 512);
  assert.equal(resolveTextureMapTierDimCap('ultra'), 1024);

  const normMaps = normalizeWebgl3dTextureMaps({
    albedo: '#/assetLibrary/media/stone_albedo',
    normal: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    roughness: 'https://cdn.example.com/blocked.png',
    repeat: [2, 3],
    offset: [0.1, -0.2],
    normalScale: 1.5,
  });
  assert.equal(normMaps.enabled, true);
  assert.deepEqual(normMaps.repeat, [2, 3]);
  assert.deepEqual(normMaps.offset, [0.1, -0.2]);
  assert.equal(normMaps.normalScale, 1.5);

  const mediaLib = {
    stone_albedo: {
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    },
  };
  assert.equal(classifyTextureMapSource(normMaps.albedo!, mediaLib).kind, 'media');
  assert.equal(classifyTextureMapSource(normMaps.normal!, mediaLib).kind, 'data_uri');
  assert.equal(classifyTextureMapSource(normMaps.roughness!, mediaLib).kind, 'missing');
  assert.equal(classifyTextureMapSource('my_vault_tex_id', mediaLib).kind, 'vault_disabled');

  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      materials: {
        bad_mat: {
          color: '#FFFFFF',
          textureMaps: {
            albedo: 'https://evil.example.com/tex.png',
            normal: 'vault_id_blocked_while_off',
          },
        },
      },
      meshes: [],
    },
    '$.shots[0].webgl3d',
    diags,
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_TEXTURE_MAP_OFFLINE_ONLY'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_TEXTURE_MAP_VAULT_OFF'));
});

test('Batch 9.4: physicsMotion ballistic & pendulum are scrub-deterministic, excluded from mergeStatic, and integrate with scene graph', () => {
  // 1) Ballistic projectile bounce above floorY=0
  const ballNorm = normalizeWebgl3dPhysicsMotion({
    mode: 'ballistic',
    velocity: [2.0, 5.0, 0],
    gravity: -10.0,
    restitution: 0.5,
    floorY: 0,
    damping: 0,
    startSec: 0,
  });
  assert.ok(ballNorm.enabled);
  const scratchA = createPhysicsMotionScratch();
  const scratchB = createPhysicsMotionScratch();
  // Peak first arc at t = v0/g = 0.5s -> dy = 0.5 * 5 - 0.5 * 10 * 0.25 = 1.25m, dx = 1.0m
  evaluatePhysicsMotionInto(ballNorm, 0.5, 4.0, 0.2, scratchA);
  assert.ok(Math.abs(scratchA.posX - 1.0) < 1e-4);
  assert.ok(Math.abs(scratchA.posY - 1.25) < 1e-4);
  // Bounce at t ~ 1.04s hits ground; at t = 1.25s second arc rises & scrubbing backward reproduces exact same coords!
  evaluatePhysicsMotionInto(ballNorm, 1.25, 4.0, 0.2, scratchA);
  evaluatePhysicsMotionInto(ballNorm, 0.1, 4.0, 0.2, scratchB);
  evaluatePhysicsMotionInto(ballNorm, 1.25, 4.0, 0.2, scratchB);
  assert.ok(scratchA.posY >= -0.2);
  assert.equal(scratchA.posX, scratchB.posX);
  assert.equal(scratchA.posY, scratchB.posY);
  assert.equal(scratchA.rotZ, scratchB.rotZ);

  // 2) Pendulum damped harmonic sway (at t=0, cos(0)=1 -> maxAngleDeg)
  const pendNorm = normalizeWebgl3dPhysicsMotion({
    mode: 'pendulum',
    axis: 'z',
    maxAngleDeg: 30,
    freq: 1.0,
    damping: 0,
    startSec: 0,
  });
  evaluatePhysicsMotionInto(pendNorm, 0.0, 4.0, 1.0, scratchA);
  assert.ok(Math.abs(scratchA.rotZ - (30 * Math.PI) / 180) < 1e-4);

  // 3) Excluded from static merge + mounted scene graph updates forward/backward cleanly
  assert.equal(
    isMeshEligibleForStaticMerge({
      geometry: 'sphere',
      physicsMotion: { mode: 'ballistic', gravity: -9.81 },
    }),
    false,
  );

  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, { isSoftwareGl: false });
  try {
    harness.stepShot({
      shotId: 'phys_shot',
      engineLayer: 'webgl_3d',
      addons: { webgl3d: true },
      webgl3d: {
        meshes: [
          {
            id: 'bouncing_orb',
            geometry: 'sphere',
            position: [0, 0.5, 0],
            physicsMotion: {
              mode: 'ballistic',
              velocity: [1.5, 4.0, 0],
              gravity: -9.81,
              restitution: 0.6,
              floorY: 0,
            },
          },
        ],
      },
    });
    harness.tickFrame(0.4, 0.1);
    const orbGroup = harness.state.meshIdToPivotGroup.get('bouncing_orb')!;
    const yAt04 = orbGroup.position.y;
    const xAt04 = orbGroup.position.x;
    assert.ok(yAt04 > 0.5 && xAt04 > 0.4);
    harness.tickFrame(0.0, 0);
    assert.ok(Math.abs(orbGroup.position.x) < 1e-4 && Math.abs(orbGroup.position.y - 0.5) < 1e-4);
    harness.tickFrame(0.4, 0.1);
    assert.ok(Math.abs(orbGroup.position.y - yAt04) < 1e-5);
  } finally {
    harness.disposeWorld();
  }
});

test('Batch 9.4b Regression (Shot 5 ballistic): non-zero globalSec uses shot-local time for exact t=0, apex, and floorY=-0.38 bounce', () => {
  const shot5Dur = 4.0;
  const shot5StartGlobalSec = 16.0;
  const spec = normalizeWebgl3dPhysicsMotion({
    enabled: true,
    mode: 'ballistic',
    startSec: 0.05,
    velocity: [0.75, 3.6, 0],
    gravity: -10.5,
    floorY: -0.38,
    restitution: 0.74,
    maxBounces: 8,
    damping: 0.04,
  });
  const scratch = createPhysicsMotionScratch();

  // Pure evaluator checks
  evaluatePhysicsMotionInto(spec, 0, shot5Dur, 1.8, scratch);
  assert.equal(-1.5 + scratch.posX, -1.5);
  assert.equal(1.8 + scratch.posY, 1.8);
  assert.equal(0.4 + scratch.posZ, 0.4);

  const apexShotSec = 0.05 + 3.6 / 10.5; // ~0.392857s
  evaluatePhysicsMotionInto(spec, apexShotSec, shot5Dur, 1.8, scratch);
  assert.ok(Math.abs((-1.5 + scratch.posX) - (-1.244615)) < 1e-4);
  assert.ok(Math.abs((1.8 + scratch.posY) - 2.417143) < 1e-4);
  assert.equal(0.4 + scratch.posZ, 0.4);

  const hitTau = (-3.6 - Math.sqrt(3.6 * 3.6 - 4 * (-5.25) * 2.18)) / -10.5; // ~1.072782s
  const hitShotSec = 0.05 + hitTau; // ~1.122782s
  evaluatePhysicsMotionInto(spec, hitShotSec, shot5Dur, 1.8, scratch);
  assert.ok(Math.abs((1.8 + scratch.posY) - (-0.38)) < 1e-5);

  // Scene-graph harness with Shot 5 globalSec offset (globalSec = 16s..17.5s, sceneProgress = local/4)
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, { isSoftwareGl: false });
  try {
    harness.stepShot({
      shotId: 'shot_5_ballistic',
      durationSec: shot5Dur,
      engineLayer: 'webgl_3d',
      addons: { webgl3d: true },
      webgl3d: {
        meshes: [
          {
            id: 'shot5_sphere',
            geometry: 'sphere',
            radius: 0.42,
            position: [-1.5, 1.8, 0.4],
            physicsMotion: {
              enabled: true,
              mode: 'ballistic',
              startSec: 0.05,
              velocity: [0.75, 3.6, 0],
              gravity: -10.5,
              floorY: -0.38,
              restitution: 0.74,
              maxBounces: 8,
              damping: 0.04,
            },
          },
        ],
      },
    });
    const grp = harness.state.meshIdToPivotGroup.get('shot5_sphere')!;
    assert.ok(grp);

    // Frame 0 of Shot 5 (shotTimeSec = 0 < startSec = 0.05, despite globalSec = 16s)
    harness.tickFrame(shot5StartGlobalSec, 0, shot5Dur);
    assert.ok(Math.abs(grp.position.x - (-1.5)) < 1e-5);
    assert.ok(Math.abs(grp.position.y - 1.8) < 1e-5);
    assert.ok(Math.abs(grp.position.z - 0.4) < 1e-5);

    // Peak apex
    harness.tickFrame(shot5StartGlobalSec + apexShotSec, apexShotSec / shot5Dur, shot5Dur);
    assert.ok(Math.abs(grp.position.x - (-1.244615)) < 1e-4);
    assert.ok(Math.abs(grp.position.y - 2.417143) < 1e-4);
    assert.ok(Math.abs(grp.position.z - 0.4) < 1e-5);

    // First floor contact at floorY = -0.38
    harness.tickFrame(shot5StartGlobalSec + hitShotSec, hitShotSec / shot5Dur, shot5Dur);
    assert.ok(Math.abs(grp.position.y - (-0.38)) < 1e-5);

    // Rebound arc above floorY at shotTimeSec = 1.5s
    harness.tickFrame(shot5StartGlobalSec + 1.5, 1.5 / shot5Dur, shot5Dur);
    assert.ok(grp.position.y > 0.9 && grp.position.x > -0.5);

    // Scrub backward to shotTimeSec = 0 restores exact initial position
    harness.tickFrame(shot5StartGlobalSec, 0, shot5Dur);
    assert.ok(Math.abs(grp.position.x - (-1.5)) < 1e-5);
    assert.ok(Math.abs(grp.position.y - 1.8) < 1e-5);
    assert.ok(Math.abs(grp.position.z - 0.4) < 1e-5);
  } finally {
    harness.disposeWorld();
  }
});

test('Batch 9.5: AI prompt, Master Context JSON & _aiBuilderContract document Batch 9 opt-ins with zero Vault leakage when OFF', () => {
  const contract = createCompactAiBuilderContract();
  const w3dContract = (contract.optionalAddons as { webgl3d: Record<string, unknown> }).webgl3d;
  assert.ok(typeof w3dContract.exportFullRes3d === 'string');
  assert.ok(typeof w3dContract.textureMaps === 'string');
  assert.ok(typeof w3dContract.physicsMotion === 'string');
  assert.ok(typeof w3dContract.worldAnchors === 'string');

  const promptOff = buildUniversalAiDirectorPrompt('full', { useVaultAssets: false });
  assert.ok(promptOff.includes('exportFullRes3d'));
  assert.ok(promptOff.includes('physicsMotion'));
  assert.ok(promptOff.includes('textureMaps'));
  assert.ok(promptOff.includes('hideWhenOffScreen'));
  assert.equal(promptOff.includes('vaultAssetId'), false);
  assert.equal(promptOff.includes('LOCAL ASSET VAULT CONTRACT'), false);

  const ctxOff = buildAiMasterContextPayload({ mode: 'full', useVaultAssets: false });
  assert.ok(ctxOff.jsonString.includes('exportFullRes3d'));
  assert.ok(ctxOff.jsonString.includes('ballisticAndPendulumPhysicsMotion'));
  assert.equal(ctxOff.jsonString.includes('vaultAssetId'), false);
});
