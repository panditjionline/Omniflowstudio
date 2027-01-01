import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { attachFogClampingToMaterial, buildToonMaterial } from './webgl3d/toonMaterialHelper';
import {
  WEBGL3D_MAX_EXTRUDE_HOLES,
  WEBGL3D_MAX_EXTRUDE_PATH2D_POINTS,
  buildExtrudeGeometry,
  buildTubeGeometry,
  parseSvgPath2dCommands,
  resampleLathePointsCatmullRom,
  weldLatheSeamNormals,
} from './webgl3d/curvedGeometryBuilder';
import {
  WEBGL3D_MAX_CLIP_CONSTANT,
  WEBGL3D_MAX_SCENE_CLIP_PLANES,
  WEBGL3D_MAX_TUBE_RADIUS_PROFILE,
  evaluateWebgl3dClipPlaneInto,
  normalizeUnitNormal,
  normalizeWebgl3dClipPlanes,
  normalizeWebgl3dLazyDispose,
  normalizeWebgl3dTubeRadiusSpec,
  sampleTubeRadiusAtU,
  shouldReleaseWebgl3dOnShotTransition,
} from './webgl3d/phase6CutawayAndTube';
import {
  WEBGL3D_CAMERA_COORD_LIMIT,
  WEBGL3D_CAMERA_ROLL_MAX,
  WEBGL3D_CAMERA_ROLL_MIN,
  WEBGL3D_MAX_CAMERA_WAYPOINTS,
  WEBGL3D_MAX_WORLD_ANCHORS,
  WEBGL3D_SAFE_ZONE_X_MAX,
  WEBGL3D_SAFE_ZONE_X_MIN,
  WEBGL3D_SAFE_ZONE_Y_MAX,
  WEBGL3D_SAFE_ZONE_Y_MIN,
  computePathPolylineLength,
  evaluateCameraBankRollDeg,
  evaluateCameraDriftInto,
  evaluateCameraPathEasing,
  evaluateWebgl3dCameraKeyframesInto,
  isDegeneratePathPolyline,
  normalizeWebgl3dCameraDrift,
  normalizeWebgl3dCameraKeyframes,
  normalizeWebgl3dCameraPath,
  normalizeWebgl3dMeshOverridesBase,
  normalizeWebgl3dToneMapping,
  normalizeWebgl3dWorldAnchors,
  projectWorldAnchorNdcToScreenInto,
  resolveActiveCameraMode,
  sampleTerrainHeight,
  buildRibbonPathStripBuffers,
  buildTerrainHeightmapBuffers,
  normalizeWebgl3dRibbonPathSpec,
  normalizeWebgl3dTerrainSpec,
  WEBGL3D_MAX_MESH_OVERRIDES,
  WEBGL3D_RIBBON_SEG_BALANCED,
  WEBGL3D_RIBBON_SEG_DRAFT,
  WEBGL3D_RIBBON_SEG_MASTER,
  WEBGL3D_TERRAIN_SEG_BALANCED,
  WEBGL3D_TERRAIN_SEG_DRAFT,
  WEBGL3D_TERRAIN_SEG_MASTER,
  WEBGL3D_MAX_CAMERA_IMPULSES,
  evaluateWebgl3dCameraImpulsesInto,
  normalizeWebgl3dCameraImpulses,
  normalizeWebgl3dLookAtMeshId,
  type ProjectedWorldAnchor,
  type Webgl3dCameraDriftOut,
  type Webgl3dCameraImpulseOut,
  type Webgl3dCameraPathEvalOut,
  type Webgl3dTerrainSpec,
} from './webgl3d/phase7WorldAndCamera';
import {
  DEFAULT_AUDIO_DUCKING,
  MASTER_PEAK_CEILING,
  applySoftLimiterAndNormalizeMinus14Lufs,
  normalizeAmbientBed,
  normalizeAudioDucking,
  normalizeSfxEventsToCues,
  resolveStudioSfxKindAlias,
} from '../proceduralAudioEngine';
import { collectResolvedBlueprintSfxEvents } from '../browserNativeMp4Engine';
import {
  WEBGL3D_DRAFT_MAX_CANVAS_TEX_SIZE,
  WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_BALANCED,
  WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_DRAFT,
  WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_MASTER,
  WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_ULTRA,
  deriveGrayscaleReliefBuffer,
  evaluateCanvasMapLayerAtTime,
  evaluateCanvasMapStateAtTime,
  renderAnimatedCanvasMapAtTime,
  renderCanvasMapToContext,
  resolveWebgl3dAnimatedCanvasMapCap,
  type AnimatedCanvasMapHandle,
} from './webgl3d/proceduralCanvasTexture';
import {
  AUDIO_DRIVE_SAMPLE_HZ,
  buildAudioDriveEnvelope,
  createAudioDriveEvalScratch,
  evaluateAudioDriveTracksInto,
  evaluateAudioDriveValue,
  normalizeWebgl3dAudioDrive,
  sampleAudioDriveAtSec,
} from './webgl3d/audioDriveHelper';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  WEBGL3D_ATLAS_TILE_SIZE,
  WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH,
  WEBGL3D_BALANCED_MERGED_MAX_MESHES,
  WEBGL3D_BALANCED_POST_MERGE_DRAW_CAP,
  WEBGL3D_BASE_MAX_MESHES,
  WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH,
  WEBGL3D_DRAFT_POST_MERGE_DRAW_CAP,
  WEBGL3D_MASTER_MERGED_MAX_MESHES,
  WEBGL3D_MASTER_POST_MERGE_DRAW_CAP,
  WEBGL3D_MAX_ANIMATED_INSTANCED_MESHES,
  WEBGL3D_MAX_CANVAS_MAPS_GPU,
  WEBGL3D_MAX_INSTANCED_MESHES,
  WEBGL3D_MAX_INSTANCES_PER_MESH,
  WEBGL3D_MAX_LOGICAL_CANVAS_MAPS,
  WEBGL3D_MAX_MATERIALS_CAP,
  WEBGL3D_MAX_MERGE_BATCH_VERTICES,
  WEBGL3D_MAX_MERGE_GROUP_SIZE,
  buildStaticMergeBucketKey,
  collectDynamicExcludedMeshIds,
  getAtlasSlotTransform,
  isMeshEligibleForStaticMerge,
  normalizeGeometryAttributesForMerge,
  normalizeWebgl3dInstanceContactShadow,
  normalizeWebgl3dInstances,
  resolveWebgl3dInstanceCap,
  resolveWebgl3dMeshCap,
  resolveWebgl3dPostMergeDrawCap,
  resolveWebgl3dTierCaps,
} from './webgl3d/phase5CapEfficiency';
import {
  OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT,
  evaluateWordTriggersInto,
  normalizeWordTriggers,
  parseRelativeAnchorExpression,
  resolveRelativeTimeline,
  resolveStructuredAtWordNormalizedT,
} from './relativeTimingAndTriggers';
import {
  mergeNumericOverrides,
  pickNumericOverride,
  resolveWithOverrides,
} from './webgl3d/overrideResolver';
import {
  WEBGL3D_MAX_AUDIO_REACTIVE_TRACKS,
  WEBGL3D_MAX_CLOTH_SEGMENTS,
  WEBGL3D_MAX_CLOTH_SHADERS,
  WEBGL3D_MAX_KEYFRAMES_PER_MESH,
  WEBGL3D_MAX_LATHE_POINTS,
  WEBGL3D_MAX_LIGHTS,
  WEBGL3D_MAX_MATERIALS,
  WEBGL3D_MAX_MESHES,
  WEBGL3D_MAX_MOTION_TRACKS,
  WEBGL3D_MAX_NOISE_TEX_SIZE,
  WEBGL3D_MAX_RESOLUTION_SCALE,
  WEBGL3D_MAX_RIG_DEPTH,
  WEBGL3D_MAX_SPRING_NODES,
  WEBGL3D_MAX_WATER_SEGMENTS,
  WEBGL3D_MAX_WATER_SHADERS,
  WEBGL3D_MIN_NOISE_TEX_SIZE,
  WEBGL3D_MIN_RESOLUTION_SCALE,
  computeWebgl3dBackingSize,
  disposeWebgl3dAddon,
  drawWebgl3dLayerIfReady,
  getWebgl3dGpuWindowStats,
  syncWebgl3dShotWindow,
  evaluateDampedNoise1D,
  evaluateGazeRotationOffset,
  evaluateSpringFollowResponse,
  evaluateWebgl3dAudioReactive,
  evaluateWebgl3dBlinkScaleY,
  evaluateWebgl3dMeshKeyframes,
  evaluateWebgl3dProceduralMotion,
  isWebgl3dShot,
  normalizeToonGradientStops,
  normalizeWebgl3dAudioReactive,
  normalizeWebgl3dBlink,
  normalizeWebgl3dCanvasMap,
  normalizeWebgl3dClothWave,
  normalizeWebgl3dConfig,
  normalizeWebgl3dExtrudeOutline,
  normalizeWebgl3dGaze,
  normalizeWebgl3dKeyframes,
  normalizeWebgl3dLathePoints,
  normalizeWebgl3dOutline,
  normalizeWebgl3dProceduralMotion,
  normalizeWebgl3dProceduralNoise,
  normalizeWebgl3dSkyDome,
  normalizeWebgl3dSpringFollow,
  normalizeWebgl3dTubePath,
  normalizeWebgl3dTubeTaper,
  normalizeWebgl3dWaterShader,
  resolveWebgl3dCanvasMaterialFlags,
  resolveWebgl3dMaterialFog,
  resolveWebgl3dParentLinks,
  resolveWebgl3dShadowLightIndex,
  resolveWebgl3dShadowLightIndices,
  resolveWebgl3dTransmissionParams,
  sampleProceduralPatternValue,
  buildAnimatedInstancedMeshEntry,
  canReuseMountedSharedWorld,
  computeSharedWorldKey,
  createHeadlessWebgl3dLifecycleHarnessForTest,
  createInstanceMotionScratch,
  evaluateCullDistancesInPlace,
  evaluateShadowDistancesInPlace,
  isObjectInFrustumSafe,
  normalizeWebgl3dCameraFar,
  normalizeWebgl3dCullDistance,
  normalizeWebgl3dInstanceMotion,
  normalizeWebgl3dSharedWorld,
  updateAnimatedInstancedMeshesInPlace,
  WEBGL3D_CAMERA_FAR_DEFAULT,
  WEBGL3D_CAMERA_FAR_MAX,
  WEBGL3D_CAMERA_FAR_MIN,
  WEBGL3D_CULL_DIST_MAX,
  WEBGL3D_CULL_DIST_MIN,
  WEBGL3D_MAX_CANVAS_TEX_SIZE,
  WEBGL3D_MAX_DELTA_MESHES,
  WEBGL3D_MAX_EXTRUDE_POINTS,
  WEBGL3D_MAX_LIGHT_OVERRIDES,
  WEBGL3D_MAX_TUBE_POINTS,
  WEBGL3D_MIN_CANVAS_TEX_SIZE,
} from './webgl3dLayerAddon';
import {
  clearWebgl3dRuntimeErrors,
  evaluateWebgl3dCameraPresetPose,
  evaluateWebgl3dLightPulseColorHex,
  evaluateWebgl3dLightPulseIntensity,
  expandWebgl3dAssetRefs,
  getWebgl3dRuntimeErrors,
  normalizeWebgl3dCameraPreset,
  normalizeWebgl3dContactShadow,
  normalizeWebgl3dEmissiveRim,
  normalizeWebgl3dEnvironment,
  normalizeWebgl3dGodRays,
  normalizeWebgl3dLightPulse,
  recordWebgl3dRuntimeError,
  resolveWebgl3dMoodPreset,
  subscribeWebgl3dRuntimeErrors,
  WEBGL3D_MAX_EMISSIVE_RIMS,
  WEBGL3D_MAX_GOD_RAYS,
  WEBGL3D_MAX_BLOOM_GLOW_SPRITES,
  applyWebgl3dLodSegmentScale,
  evaluateWebgl3dCameraShake,
  normalizeWebgl3dBloom,
  normalizeWebgl3dCameraShake,
  normalizeWebgl3dQuality,
  resolveWebgl3dHybridSandwich,
  buildDeterministicParticleSeeds,
  evaluateParticlePositionsInPlace,
  evaluateWebgl3dExpressionDelta,
  evaluateWebgl3dFootLock,
  normalizeWebgl3dExpressionTrack,
  normalizeWebgl3dFootLock,
  normalizeWebgl3dParticleSystems,
  normalizeWebgl3dTrailRibbon,
  attachClothWaveToMaterial,
  normalizeWebgl3dSurfaceNoise,
  normalizeWebgl3dTerrainMicroNoise,
  normalizeWebgl3dVolumetricBeam,
  evaluateWebgl3dLightFlickerMultiplier,
  normalizeWebgl3dLightFlicker,
  normalizeWebgl3dVfxShader,
  WEBGL3D_VFX_MODES,
  terrainMicroNoiseToSurfaceNoise,
  WEBGL3D_MAX_PARTICLES_PER_SYSTEM,
  WEBGL3D_MAX_PARTICLE_SYSTEMS,
  WEBGL3D_MAX_TRAIL_RIBBONS,
} from './webgl3dLayerAddon';
import {
  clampShadowMapSize,
  normalizeWebgl3dColorGrade,
  normalizeWebgl3dDof,
  normalizeWebgl3dPostProcess,
} from './webgl3d/phase3QualityAndFx';
import {
  buildPostFxCompositeUniforms,
  hasNonNeutralColorGrade,
  WEBGL3D_POST_FX_COMPOSITE_FRAG,
} from './webgl3d/postFxCompositeShader';
import {
  buildUnifiedHdrPostFxComposer,
  type PostFxAddonConstructors,
} from './webgl3d/selectiveBloomHelper';
import {
  attachEmissiveRimToMaterial,
  attachSurfaceNoiseToMaterial,
  buildVfxShaderMaterial,
  buildVolumetricBeamMaterial,
  WEBGL3D_SHARED_MOD289_NOISE_GLSL,
} from './webgl3d/cinematicLightingHelper';
import { buildSelectiveBloomComposer } from './webgl3d/selectiveBloomHelper';
import {
  buildParticleSystemHandle,
  buildTrailRibbonHandle,
} from './webgl3d/particleTrailHelper';
import { buildJsonSourceMap, lookupJsonSourceLocation } from './webgl3d/jsonSourceMap';
import {
  createEmptyWebgl3dHealthStats,
  validateWebgl3dShotConfig,
  type Webgl3dValidationDiagnostic,
} from './webgl3d/webgl3dValidator';
import {
  BLUEPRINT_CONTRACT_BOUNDS,
  ULTRA_BLUEPRINT_CONTRACT_BOUNDS,
  createCompactAiBuilderContract,
  resolveBlueprintContractBounds,
  runBlueprintImportPreflight,
  validateAndAutoFixBlueprint,
} from '../blueprintSchemaValidator';

test('isWebgl3dShot opts in strictly on engineLayer: "webgl_3d" only', () => {
  assert.equal(isWebgl3dShot(undefined), false);
  assert.equal(isWebgl3dShot(null), false);
  assert.equal(isWebgl3dShot({ shotId: 's1' }), false);
  assert.equal(isWebgl3dShot({ engineLayer: '2d' }), false);
  assert.equal(isWebgl3dShot({ engineLayer: 'volumetric_25d' }), false);
  assert.equal(isWebgl3dShot({ engineLayer: 'webgl_3d' }), true);
  assert.equal(isWebgl3dShot({ engineLayer: 'WEBGL_3D' }), true);
});

test('computeWebgl3dBackingSize caps mobile resolution strictly at 0.75x (810x1440 on 1080x1920)', () => {
  const capped = computeWebgl3dBackingSize(1080, 1920, 1.5);
  assert.equal(capped.scale, WEBGL3D_MAX_RESOLUTION_SCALE);
  assert.equal(capped.width, 810);
  assert.equal(capped.height, 1440);

  const floorClamped = computeWebgl3dBackingSize(1080, 1920, 0.1);
  assert.equal(floorClamped.scale, WEBGL3D_MIN_RESOLUTION_SCALE);
  assert.equal(floorClamped.width, 432);
  assert.equal(floorClamped.height, 768);

  const mid = computeWebgl3dBackingSize(1080, 1920, 0.5);
  assert.equal(mid.width, 540);
  assert.equal(mid.height, 960);
});

test('normalizeWebgl3dConfig clamps bounds, rejects invalid hex, and caps entity counts', () => {
  const raw = {
    resolutionScale: 2.0,
    backgroundColor: '#12345678',
    camera: { fov: 180, position: [1, 2, 3], target: { x: 0, y: 1, z: 0 } },
    volumetricFog: { enabled: true, color: '#112233', density: 5.0 },
    hdriSky: { enabled: true, topColor: '#001122', horizonColor: '#ffaa00', exposure: 9.0 },
    planarReflection: { enabled: true, y: 0.2, width: 999, depth: 1, opacity: 5.0, tintColor: '#abcdef' },
    meshes: Array.from({ length: 120 }, (_, i) => ({ id: `m${i}`, geometry: 'box' })),
    lights: Array.from({ length: 20 }, () => ({ type: 'point', intensity: 1 })),
    materials: Array.from({ length: 50 }, (_, i) => ({ id: `mat${i}`, roughness: 0.3, clearCoat: 1 })),
  };

  const norm = normalizeWebgl3dConfig(raw);
  assert.equal(norm.resolutionScale, WEBGL3D_MAX_RESOLUTION_SCALE);
  assert.equal(norm.backgroundColor, '#0B1120');
  assert.equal(norm.cameraFov, 95);
  assert.deepEqual(norm.cameraPos, [1, 2, 3]);
  assert.deepEqual(norm.cameraTarget, [0, 1, 0]);
  assert.equal(norm.fogEnabled, true);
  assert.equal(norm.fogColor, '#112233');
  assert.equal(norm.fogDensity, 0.25);
  assert.equal(norm.skyEnabled, true);
  assert.equal(norm.skyHorizonColor, '#FFAA00');
  assert.equal(norm.skyExposure, 2.0);
  assert.equal(norm.planarReflection.enabled, true);
  assert.equal(norm.planarReflection.width, 120);
  assert.equal(norm.planarReflection.depth, 2);
  assert.equal(norm.planarReflection.opacity, 0.85);
  assert.equal(norm.planarReflection.tintColor, '#ABCDEF');
  assert.equal(norm.meshes.length, WEBGL3D_MAX_MESHES);
  assert.equal(norm.lights.length, WEBGL3D_MAX_LIGHTS);
  assert.equal(norm.materials.length, WEBGL3D_MAX_MATERIALS);
});

test('resolveWebgl3dParentLinks handles valid chains, orphans, self-parents, cycles, and depth > 12', () => {
  // Valid 3-level chain + orphan + self-parent + 2-node cycle + 3-node cycle
  const res = resolveWebgl3dParentLinks([
    { id: 'root' },
    { id: 'hip', parentId: 'root' },
    { id: 'leg', parentId: 'hip' },
    { id: 'orphan', parentId: 'missing_parent' },
    { id: 'self', parentId: 'self' },
    { id: 'c1', parentId: 'c2' },
    { id: 'c2', parentId: 'c1' },
    { id: 't1', parentId: 't3' },
    { id: 't2', parentId: 't1' },
    { id: 't3', parentId: 't2' },
  ]);
  assert.deepEqual(res.parentIndices.slice(0, 3), [-1, 0, 1]);
  assert.deepEqual(res.depths.slice(0, 3), [0, 1, 2]);
  assert.equal(res.parentIndices[3], -1); // orphan -> root
  assert.equal(res.parentIndices[4], -1); // self -> root
  assert.equal(res.parentIndices[5], -1); // cycle -> root
  assert.equal(res.parentIndices[6], -1); // cycle -> root
  assert.equal(res.parentIndices[7], -1); // 3-cycle -> root
  assert.equal(res.parentIndices[8], -1); // 3-cycle -> root
  assert.equal(res.parentIndices[9], -1); // 3-cycle -> root
  assert.deepEqual(res.detachedToRoot.sort((a, b) => a - b), [3, 4, 5, 6, 7, 8, 9]);

  // Chain deeper than WEBGL3D_MAX_RIG_DEPTH (16) detaches deeper nodes safely to root
  assert.equal(WEBGL3D_MAX_RIG_DEPTH, 16);
  const deepChain = Array.from({ length: WEBGL3D_MAX_RIG_DEPTH + 4 }, (_, i) => ({
    id: `n${i}`,
    parentId: i === 0 ? undefined : `n${i - 1}`,
  }));
  const deepRes = resolveWebgl3dParentLinks(deepChain);
  assert.equal(deepRes.depths[WEBGL3D_MAX_RIG_DEPTH], WEBGL3D_MAX_RIG_DEPTH);
  assert.equal(deepRes.parentIndices[WEBGL3D_MAX_RIG_DEPTH], WEBGL3D_MAX_RIG_DEPTH - 1);
  assert.equal(deepRes.parentIndices[WEBGL3D_MAX_RIG_DEPTH + 1], -1);
  assert.equal(deepRes.depths[WEBGL3D_MAX_RIG_DEPTH + 1], 0);
  assert.ok(deepRes.detachedToRoot.includes(WEBGL3D_MAX_RIG_DEPTH + 1));
});

test('normalizeWebgl3dKeyframes and evaluateWebgl3dMeshKeyframes are deterministic with cubicBezier, spring, opacity, and color', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ t: i / 49, position: [i, 0, 0] as [number, number, number] }));
  assert.equal(normalizeWebgl3dKeyframes(many).length, WEBGL3D_MAX_KEYFRAMES_PER_MESH);

  const kfs = normalizeWebgl3dKeyframes([
    { t: 100, position: [10, 4, 0], rotationDeg: [0, 90, 0], scale: 2, opacity: 0.2, color: '#0000FF', cubicBezier: [0.22, 1, 0.36, 1] },
    { t: 0, position: [0, 0, 0], rotationDeg: [0, 0, 0], scale: 1, opacity: 1, color: '#FF0000' },
  ]);
  assert.equal(kfs.length, 2);
  assert.equal(kfs[0].t, 0);
  assert.equal(kfs[1].t, 1);

  const base = {
    pos: [0, 0, 0] as [number, number, number],
    rotRad: [0, 0, 0] as [number, number, number],
    scale: [1, 1, 1] as [number, number, number],
    opacity: 1,
    color: '#FF0000',
  };

  // Endpoint determinism
  const start = evaluateWebgl3dMeshKeyframes(kfs, 0, base);
  assert.equal(start.posX, 0);
  assert.equal(start.opacity, 1);
  assert.equal(start.color, '#FF0000');

  const end = evaluateWebgl3dMeshKeyframes(kfs, 1, base);
  assert.equal(end.posX, 10);
  assert.equal(end.posY, 4);
  assert.ok(Math.abs(end.rotY - Math.PI * 0.5) < 1e-6);
  assert.equal(end.scaleX, 2);
  assert.equal(end.opacity, 0.2);
  assert.equal(end.color, '#0000FF');

  // Ease-out cubicBezier at t=0.5 should progress past linear midpoint 5.0
  const scratch = { ...start };
  const mid = evaluateWebgl3dMeshKeyframes(kfs, 0.5, base, scratch);
  assert.equal(mid, scratch, 'Must reuse provided target object with zero allocations');
  assert.ok(mid.posX > 5.0 && mid.posX < 10.0, `Expected eased mid posX > 5, got ${mid.posX}`);
  assert.ok(mid.opacity < 0.6 && mid.opacity > 0.2, `Expected eased opacity between 0.2 and 0.6, got ${mid.opacity}`);
  assert.notEqual(mid.color, '#FF0000');
  assert.notEqual(mid.color, '#0000FF');

  // Spring easing settles cleanly to endpoint
  const springKfs = normalizeWebgl3dKeyframes([
    { t: 0, position: [0, 0, 0] },
    { t: 1, position: [10, 0, 0], spring: { stiffness: 200, damping: 14, mass: 1 } },
  ]);
  const sMid = evaluateWebgl3dMeshKeyframes(springKfs, 0.5, base);
  assert.ok(Number.isFinite(sMid.posX));
  assert.equal(evaluateWebgl3dMeshKeyframes(springKfs, 1, base).posX, 10);
});

test('normalizeWebgl3dConfig preserves capsule geometry, named dimensions, hierarchy, and keyframes', () => {
  const norm = normalizeWebgl3dConfig({
    meshes: [
      { id: 'body_grp', kind: 'group', position: [0, 1, 0] },
      {
        id: 'arm',
        parentId: 'body_grp',
        pivotOffset: [0, 0.4, 0],
        geometry: 'capsule',
        radius: 0.25,
        length: 1.2,
        keyframes: [{ t: 0, rotationDeg: [0, 0, 0] }, { t: 1, rotationDeg: [0, 0, 45] }],
      },
    ],
  });
  assert.equal(norm.meshes.length, 2);
  assert.equal(norm.meshes[0].kind, 'group');
  assert.equal(norm.meshes[1].geometry, 'capsule');
  assert.equal(norm.meshes[1].parentId, 'body_grp');
  assert.deepEqual(norm.meshes[1].pivotOffset, [0, 0.4, 0]);
  assert.equal(norm.meshes[1].radius, 0.25);
  assert.equal(norm.meshes[1].length, 1.2);
  assert.equal(norm.meshes[1].keyframes?.length, 2);
});

test('drawWebgl3dLayerIfReady safely skips 2D shots and falls back to 2D cleanly without DOM', () => {
  const mockCtx = {} as CanvasRenderingContext2D;
  assert.equal(
    drawWebgl3dLayerIfReady(mockCtx, {
      shot: { shotId: 's_2d', engineLayer: '2d' },
      width: 1080,
      height: 1920,
      globalSec: 1.0,
    }),
    false,
  );
  // In Node (no DOM/WebGL), webgl_3d gracefully returns false instead of throwing
  assert.equal(
    drawWebgl3dLayerIfReady(mockCtx, {
      shot: { shotId: 's_3d', engineLayer: 'webgl_3d', webgl3d: { meshes: [{ geometry: 'capsule', radius: 0.3, length: 1 }] } },
      width: 1080,
      height: 1920,
      globalSec: 1.0,
      sceneProgress: 0.5,
    }),
    false,
  );
  assert.doesNotThrow(() => disposeWebgl3dAddon());
});

test('_aiBuilderContract.optionalAddons.webgl3d documents capsule, hierarchy, keyframes, and Phase 1 procedural fields', () => {
  const addons = createCompactAiBuilderContract().optionalAddons!;
  const webgl3d = addons.webgl3d as Record<string, unknown>;
  assert.equal(webgl3d.status, 'active');
  assert.ok(String(webgl3d.schema).includes('0.4..0.75'));
  assert.ok(String(webgl3d.primitives).includes('capsule'));
  assert.ok(String(webgl3d.primitives).includes('lathe'));
  assert.ok(String(webgl3d.hierarchy).includes('parentId'));
  assert.ok(String(webgl3d.hierarchy).includes('pivotOffset'));
  assert.ok(String(webgl3d.keyframes).includes('sceneProgress'));
  assert.ok(String(webgl3d.materials).includes('sheen'));
  assert.ok(String(webgl3d.materials).includes('transmission'));
  assert.ok(String(webgl3d.proceduralNoise).includes('fbm'));
  assert.ok(String(webgl3d.proceduralMotion).includes('triangle'));
  assert.ok(String(webgl3d.springFollow).includes('lagSec'));
  assert.ok(String(webgl3d.audioReactive).includes('emissiveIntensity'));
  assert.ok(String(webgl3d.blink).includes('intervalSec'));
  assert.ok(String(webgl3d.clothWave).includes('pinEdge'));
  assert.ok(String(webgl3d.waterShader).includes('waveFreq'));
  assert.ok(String(webgl3d.defaultsAndHybrid).includes('lights: []'));
  assert.ok(String(webgl3d.mobileNote).includes('8 cloth shaders'));
});

test('normalizeWebgl3dProceduralNoise and sampleProceduralPatternValue clamp mobile bounds and produce deterministic patterns', () => {
  assert.equal(normalizeWebgl3dProceduralNoise(undefined).enabled, false);
  assert.equal(normalizeWebgl3dProceduralNoise(false).enabled, false);
  assert.equal(normalizeWebgl3dProceduralNoise(true).enabled, true);

  const clamped = normalizeWebgl3dProceduralNoise(
    {
      type: 'cells',
      size: 2048,
      freq: 99,
      octaves: 12,
      repeat: [32, 0.05],
      bumpScale: 2,
      roughnessRange: [0.9, 0.2],
      color: '#123456',
      secondaryColor: 'bad-color',
    },
    '#ABCDEF',
    0.5,
  );
  assert.equal(clamped.enabled, true);
  assert.equal(clamped.type, 'cells');
  assert.equal(clamped.size, WEBGL3D_MAX_NOISE_TEX_SIZE);
  assert.equal(clamped.freq, 24);
  assert.equal(clamped.octaves, 4);
  assert.deepEqual(clamped.repeat, [16, 0.25]);
  assert.equal(clamped.bumpScale, 0.15);
  assert.deepEqual(clamped.roughnessRange, [0.2, 0.9]);
  assert.equal(clamped.color, '#123456');
  assert.match(clamped.secondaryColor, /^#[0-9A-F]{6}$/);

  const floorNoise = normalizeWebgl3dProceduralNoise({ size: 8, type: 'invalid' as 'fbm' });
  assert.equal(floorNoise.size, WEBGL3D_MIN_NOISE_TEX_SIZE);
  assert.equal(floorNoise.type, 'fbm');

  for (const kind of ['fbm', 'grid', 'stripes', 'cells'] as const) {
    const a = sampleProceduralPatternValue(kind, 0.25, 0.625, 4, 2.5, 3);
    const b = sampleProceduralPatternValue(kind, 0.25, 0.625, 4, 2.5, 3);
    assert.equal(a, b);
    assert.ok(a >= 0 && a <= 1, `${kind} sample out of [0,1]: ${a}`);
  }
  // Periodic tiling across u=0 and u=1
  assert.ok(Math.abs(sampleProceduralPatternValue('fbm', 0, 0.3, 4, 1.7, 3) - sampleProceduralPatternValue('fbm', 1, 0.3, 4, 1.7, 3)) < 1e-9);
});

test('normalizeWebgl3dProceduralMotion and evaluateWebgl3dProceduralMotion support sin/cos/bounce/triangle with zero-alloc reuse', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ wave: 'sin' as const, property: 'position' as const, axis: 'y' as const, amp: i }));
  assert.equal(normalizeWebgl3dProceduralMotion(many).length, WEBGL3D_MAX_MOTION_TRACKS);

  const tracks = normalizeWebgl3dProceduralMotion([
    { wave: 'sin', property: 'position', axis: 'y', amp: 2, freq: 1, offset: 0.5 },
    { wave: 'cos', property: 'rotationDeg', axis: 'x', amp: 90, freq: 1, phaseDeg: 0 },
    { wave: 'bounce', property: 'scale', amp: [0.2, 0.4, 0], freq: 1 },
    { wave: 'triangle', property: 'position', axis: 'x', amp: 4, freq: 1 },
  ]);
  assert.equal(tracks.length, 4);

  const scratch = evaluateWebgl3dProceduralMotion(tracks, 0.25);
  // At t=0.25s with freq=1Hz: sin(pi/2)=1 => posY = 0.5 + 2 = 2.5; cos(pi/2)=0 => rotX=0; bounce=|sin(pi/2)|=1 => scaleAddY=0.4; triangle(0.25)=1 => posX=4
  assert.ok(Math.abs(scratch.posY - 2.5) < 1e-6);
  assert.ok(Math.abs(scratch.rotX) < 1e-6);
  assert.ok(Math.abs(scratch.scaleAddY - 0.4) < 1e-6);
  assert.ok(Math.abs(scratch.posX - 4) < 1e-6);

  const reused = evaluateWebgl3dProceduralMotion(tracks, 0.75, scratch);
  assert.equal(reused, scratch);
  assert.ok(Math.abs(reused.posY - (0.5 - 2)) < 1e-6);
  assert.ok(Math.abs(reused.scaleAddY - 0.4) < 1e-6); // bounce stays non-negative
  assert.ok(Math.abs(reused.posX - (-4)) < 1e-6);
});

test('normalizeWebgl3dSpringFollow and evaluateSpringFollowResponse clamp limits and are seek-deterministic', () => {
  assert.equal(WEBGL3D_MAX_SPRING_NODES, 24);
  assert.equal(normalizeWebgl3dSpringFollow(undefined).enabled, false);
  const spec = normalizeWebgl3dSpringFollow({
    lagSec: 2,
    stiffness: 999,
    damping: 0.01,
    maxAngleDeg: 180,
    maxOffset: 10,
    gravity: -9,
    axes: [5, -5, 1],
  });
  assert.equal(spec.enabled, true);
  assert.equal(spec.lagSec, 0.45);
  assert.equal(spec.stiffness, 40);
  assert.equal(spec.damping, 0.1);
  assert.ok(Math.abs(spec.maxAngleRad - (65 * Math.PI) / 180) < 1e-6);
  assert.equal(spec.maxOffset, 2);
  assert.equal(spec.gravity, -2);
  assert.deepEqual(spec.axes, [2, -2, 1]);

  const outA = evaluateSpringFollowResponse(spec, 50, -50, 50, 20, 1.23);
  const outB = evaluateSpringFollowResponse(spec, 50, -50, 50, 20, 1.23, outA);
  assert.equal(outB, outA);
  assert.ok(Math.abs(outB.posX) <= spec.maxOffset + 1e-9);
  assert.ok(Math.abs(outB.rotX) <= spec.maxAngleRad + 1e-9);
  assert.ok(Math.abs(outB.rotY) <= spec.maxAngleRad + 1e-9);
  assert.ok(Math.abs(outB.rotZ) <= spec.maxAngleRad + 1e-9);
});

test('normalizeWebgl3dWaterShader and normalizeWebgl3dConfig enforce mobile shader caps and preserve omitted-field defaults', () => {
  assert.equal(WEBGL3D_MAX_WATER_SHADERS, 2);
  assert.equal(normalizeWebgl3dWaterShader(undefined).enabled, false);
  const water = normalizeWebgl3dWaterShader({
    waveFreq: 100,
    waveAmp: 10,
    speed: 20,
    baseColor: '#0284c7',
    reflectivity: 5,
    opacity: 0.01,
    segments: 256,
  });
  assert.equal(water.enabled, true);
  assert.equal(water.waveFreq, 16);
  assert.equal(water.waveAmp, 1.5);
  assert.equal(water.speed, 6);
  assert.equal(water.baseColor, '#0284C7');
  assert.equal(water.reflectivity, 1);
  assert.equal(water.opacity, 0.1);
  assert.equal(water.segments, WEBGL3D_MAX_WATER_SEGMENTS);

  // Config preserves extended physical material and procedural mesh fields cleanly
  const norm = normalizeWebgl3dConfig({
    materials: [
      {
        id: 'skin',
        sheen: 0.65,
        sheenColor: '#FCA5A5',
        sheenRoughness: 0.4,
        transmission: 0.3,
        thickness: 0.8,
        ior: 1.4,
        proceduralNoise: { type: 'fbm', size: 128 },
      },
    ],
    meshes: [
      {
        id: 'lake',
        geometry: 'plane',
        waterShader: { waveFreq: 4, waveAmp: 0.12 },
        proceduralMotion: { wave: 'sin', property: 'position', axis: 'y', amp: 0.1 },
        springFollow: { lagSec: 0.15 },
      },
    ],
  });
  assert.equal(norm.materials[0].sheen, 0.65);
  assert.equal(norm.materials[0].ior, 1.4);
  assert.ok(norm.meshes[0].waterShader);
  assert.ok(norm.meshes[0].proceduralMotion);
  assert.ok(norm.meshes[0].springFollow);
});

test('resolveWebgl3dMaterialFog skips fog on high-emissive bodies unless explicitly overridden', () => {
  assert.equal(resolveWebgl3dMaterialFog(undefined, undefined), true);
  assert.equal(resolveWebgl3dMaterialFog({ emissive: '#000000', emissiveIntensity: 2 }, undefined), true);
  assert.equal(resolveWebgl3dMaterialFog({ emissive: '#FF6B00', emissiveIntensity: 0.4 }, undefined), true);
  assert.equal(resolveWebgl3dMaterialFog({ emissive: '#FF6B00', emissiveIntensity: 1.85 }, undefined), false);
  assert.equal(resolveWebgl3dMaterialFog({ emissive: '#FF6B00', emissiveIntensity: 1.85, fog: true }, undefined), true);
  assert.equal(resolveWebgl3dMaterialFog({ emissive: '#FF6B00', emissiveIntensity: 1.85 }, { fog: true }), true);
  assert.equal(resolveWebgl3dMaterialFog({ fog: true }, { fog: false }), false);
});

test('resolveWebgl3dTransmissionParams sets crystal optical defaults on GPU and DoubleSide translucent fallback on software GL', () => {
  // Non-transmissive preserves exact legacy defaults (metalness 0.2, roughness 0.45)
  const opaque = resolveWebgl3dTransmissionParams({ color: '#38BDF8' }, '#38BDF8', false);
  assert.equal(opaque.isTransmissive, false);
  assert.equal(opaque.metalness, 0.2);
  assert.equal(opaque.roughness, 0.45);
  assert.equal(opaque.transparent, false);

  // GPU crystal defaults metalness=0, low roughness, high clearcoat, attenuation tint, opaque-pass refraction
  const gpuCrystal = resolveWebgl3dTransmissionParams({ color: '#38BDF8', transmission: 0.92 }, '#38BDF8', false);
  assert.equal(gpuCrystal.isTransmissive, true);
  assert.equal(gpuCrystal.effectiveTransmission, 0.92);
  assert.equal(gpuCrystal.metalness, 0);
  assert.ok(gpuCrystal.roughness <= 0.08);
  assert.ok(gpuCrystal.clearcoat >= 0.85);
  assert.equal(gpuCrystal.transparent, false);
  assert.equal(gpuCrystal.attenuationColor, '#38BDF8');

  // Software GL crystal uses translucent DoubleSide glass fallback instead of opaque plastic
  const swCrystal = resolveWebgl3dTransmissionParams({ color: '#38BDF8', transmission: 0.92 }, '#38BDF8', true);
  assert.equal(swCrystal.softwareGlassFallback, true);
  assert.equal(swCrystal.effectiveTransmission, 0);
  assert.equal(swCrystal.transparent, true);
  assert.equal(swCrystal.depthWrite, false);
  assert.equal(swCrystal.doubleSide, true);
  assert.equal(swCrystal.metalness, 0);
  assert.ok(swCrystal.opacity >= 0.18 && swCrystal.opacity <= 0.4);
  assert.ok(swCrystal.envMapIntensity >= 2.0);
});

test('resolveWebgl3dShadowLightIndex selects at most one primary shadow caster', () => {
  // Multi-directional: only strongest key directional casts shadow, rim/fill directional does not
  assert.equal(
    resolveWebgl3dShadowLightIndex([
      { type: 'hemisphere', intensity: 0.8 },
      { type: 'directional', intensity: 0.9, position: [-4, 5, -6] }, // rim
      { type: 'directional', intensity: 2.2, position: [5, 8, 6] }, // strongest key
      { type: 'point', intensity: 3.0, position: [0, 2, 2] },
    ]),
    2,
  );

  // Equal directional intensities pick first in array
  assert.equal(
    resolveWebgl3dShadowLightIndex([
      { type: 'directional', intensity: 1.5 },
      { type: 'directional', intensity: 1.5 },
    ]),
    0,
  );

  // castShadow: false opts out stronger directional so secondary key wins
  assert.equal(
    resolveWebgl3dShadowLightIndex([
      { type: 'directional', intensity: 2.5, castShadow: false },
      { type: 'directional', intensity: 1.2 },
    ]),
    1,
  );

  // Explicit castShadow: true selects explicit light (including spot/point) and caps at 1 even if multiple are true
  assert.equal(
    resolveWebgl3dShadowLightIndex([
      { type: 'directional', intensity: 2.5 },
      { type: 'spot', intensity: 1.8, castShadow: true },
      { type: 'point', intensity: 1.4, castShadow: true },
    ]),
    1,
  );

  // Explicit castShadow: false everywhere or zero intensity/non-shadow lights returns -1
  assert.equal(
    resolveWebgl3dShadowLightIndex([
      { type: 'ambient', intensity: 1, castShadow: true },
      { type: 'hemisphere', intensity: 1, castShadow: true },
      { type: 'directional', intensity: 0 },
      { type: 'directional', intensity: 2, castShadow: false },
    ]),
    -1,
  );
  assert.equal(resolveWebgl3dShadowLightIndex([]), -1);
});

test('normalizeWebgl3dAudioReactive and evaluateWebgl3dAudioReactive handle caps, targets, bounds, and zero-alloc reuse', () => {
  const capped = normalizeWebgl3dAudioReactive(
    Array.from({ length: 8 }, (_, i) => ({ target: 'scaleY' as const, amp: i + 0.5 })),
  );
  assert.equal(capped.length, WEBGL3D_MAX_AUDIO_REACTIVE_TRACKS);

  const tracks = normalizeWebgl3dAudioReactive([
    { target: 'scaleY', amp: 0.8, min: 0.6, max: 2.0 },
    { target: 'scale', amp: 0.5 },
    { target: 'positionY', amp: 0.2, offset: -0.05 },
    { target: 'rotationX', amp: 30 },
  ]);
  const scratch = evaluateWebgl3dAudioReactive(tracks, 0.5, 0.2);
  // scaleY: (1 + 0.8*0.5)=1.4, times scale: (1 + 0.5*0.5)=1.25 => 1.75
  assert.ok(Math.abs(scratch.scaleXMul - 1.25) < 1e-6);
  assert.ok(Math.abs(scratch.scaleYMul - 1.4 * 1.25) < 1e-6);
  assert.ok(Math.abs(scratch.posYAdd - (-0.05 + 0.1)) < 1e-6);
  assert.ok(Math.abs(scratch.rotXAdd - ((15 * Math.PI) / 180)) < 1e-6);
  assert.equal(scratch.emissiveIntensity, null);

  const emissiveTracks = normalizeWebgl3dAudioReactive({ target: 'emissiveIntensity', amp: 1.5, min: 0.1, max: 2.5 });
  const reused = evaluateWebgl3dAudioReactive(emissiveTracks, 1.0, 0.8, scratch);
  assert.equal(reused, scratch);
  assert.ok(Math.abs((reused.emissiveIntensity ?? 0) - 2.3) < 1e-6);
});

test('normalizeWebgl3dBlink and evaluateWebgl3dBlinkScaleY produce deterministic smooth eyelid closure', () => {
  assert.equal(normalizeWebgl3dBlink(undefined).enabled, false);
  const spec = normalizeWebgl3dBlink({ intervalSec: 4, durationSec: 0.2, minScaleY: 0.1 });
  assert.equal(spec.enabled, true);
  assert.equal(spec.intervalSec, 4);
  assert.equal(spec.durationSec, 0.2);
  assert.equal(spec.minScaleY, 0.1);

  // Open before blink window [3.8..4.0]
  assert.equal(evaluateWebgl3dBlinkScaleY(spec, 0), 1);
  assert.equal(evaluateWebgl3dBlinkScaleY(spec, 2.5), 1);
  // Peak closure at midpoint 3.9s -> minScaleY (0.1)
  assert.ok(Math.abs(evaluateWebgl3dBlinkScaleY(spec, 3.9) - 0.1) < 1e-6);
  // Re-opened after 4.0s
  assert.equal(evaluateWebgl3dBlinkScaleY(spec, 4.1), 1);

  // Clamps extreme inputs safely
  const clamped = normalizeWebgl3dBlink({ intervalSec: 0.1, durationSec: 5, minScaleY: 0 });
  assert.equal(clamped.intervalSec, 1.2);
  assert.equal(clamped.durationSec, 0.45);
  assert.equal(clamped.minScaleY, 0.04);
});

test('normalizeWebgl3dClothWave, normalizeWebgl3dLathePoints, and normalizeWebgl3dConfig support organic cloth & curved geometry', () => {
  assert.equal(WEBGL3D_MAX_CLOTH_SHADERS, 8);
  assert.equal(normalizeWebgl3dClothWave(undefined).enabled, false);
  const cloth = normalizeWebgl3dClothWave({
    amp: 2.0,
    freq: 50,
    speed: 20,
    pinEdge: 'left',
    axis: 'x',
    segments: 64,
  });
  assert.equal(cloth.enabled, true);
  assert.equal(cloth.amp, 0.6);
  assert.equal(cloth.freq, 12);
  assert.equal(cloth.speed, 8);
  assert.equal(cloth.pinEdge, 'left');
  assert.equal(cloth.axis, 'x');
  assert.equal(cloth.segments, WEBGL3D_MAX_CLOTH_SEGMENTS);

  // Lathe points fallback (< 2 points) & 32-point cap + clamping
  assert.equal(normalizeWebgl3dLathePoints(undefined).length, 5);
  const manyPts = Array.from({ length: 50 }, (_, i) => [i + 100, i - 100] as [number, number]);
  const normPts = normalizeWebgl3dLathePoints(manyPts);
  assert.equal(normPts.length, WEBGL3D_MAX_LATHE_POINTS);
  assert.equal(normPts[0][0], 20);
  assert.equal(normPts[0][1], -20);

  const normCfg = normalizeWebgl3dConfig({
    meshes: [
      {
        id: 'cloak',
        geometry: 'plane',
        clothWave: { amp: 0.14, pinEdge: 'top' },
        blink: { intervalSec: 3.2 },
        audioReactive: { target: 'scaleY', amp: 0.4 },
      },
      {
        id: 'vase',
        geometry: 'lathe',
        points: [
          [0.01, -0.5],
          [0.6, 0],
          [0.3, 0.6],
        ],
        phiStartDeg: 45,
        phiLengthDeg: 270,
      },
    ],
  });
  assert.equal(normCfg.meshes[0].geometry, 'plane');
  assert.ok(normCfg.meshes[0].clothWave);
  assert.ok(normCfg.meshes[0].blink);
  assert.ok(normCfg.meshes[0].audioReactive);
  assert.equal(normCfg.meshes[1].geometry, 'lathe');
  assert.equal(normCfg.meshes[1].points?.length, 3);
  assert.equal(normCfg.meshes[1].phiStartDeg, 45);
  assert.equal(normCfg.meshes[1].phiLengthDeg, 270);
});

test('Phase 1 helpers normalize toon gradient stops, inverted-hull outline, fog near/maxFog, and sky envIntensity', () => {
  // Omitted outline disables cleanly
  assert.equal(normalizeWebgl3dOutline(undefined).enabled, false);
  assert.equal(normalizeWebgl3dOutline(false).enabled, false);

  const ol = normalizeWebgl3dOutline({ color: '#1a2b3c', thickness: 0.9 });
  assert.equal(ol.enabled, true);
  assert.equal(ol.color, '#1A2B3C');
  assert.equal(ol.thickness, 0.25); // clamped max 0.25

  // Step gradient stops (2..5) & custom unsorted bands
  assert.equal(normalizeToonGradientStops(1).length, 2);
  assert.equal(normalizeToonGradientStops(9).length, 5);
  assert.deepEqual(Array.from(normalizeToonGradientStops(undefined, [0.9, 0.25, 0.55])), [64, 140, 230]);

  const norm = normalizeWebgl3dConfig({
    volumetricFog: { enabled: true, near: 12, maxFog: 0.45 },
    hdriSky: { enabled: true, envIntensity: 2.8 },
  });
  assert.equal(norm.fogNear, 12);
  assert.equal(norm.fogMax, 0.45);
  assert.equal(norm.skyEnvIntensity, 1.5);

  // Default omissions stay backward-compatible (fogNear=0, fogMax=1, skyEnvIntensity=null)
  const legacyNorm = normalizeWebgl3dConfig({ volumetricFog: true, hdriSky: true });
  assert.equal(legacyNorm.fogNear, 0);
  assert.equal(legacyNorm.fogMax, 1);
  assert.equal(legacyNorm.skyEnvIntensity, null);
});

test('Phase 2 helpers normalize procedural canvasMap, deduplicate extrude outlines, and taper tubes', () => {
  const cm = normalizeWebgl3dCanvasMap({
    size: 420,
    transparent: true,
    layers: [
      { kind: 'ellipse', cx: 0.35, cy: 0.45, rx: 0.08, ry: 0.11, fill: '#111827' },
      { kind: 'arc', cx: 0.5, cy: 0.65, r: 0.1, startDeg: 10, endDeg: 170, stroke: '#be123c' },
    ],
  });
  assert.ok(cm);
  assert.equal(cm!.size, 512); // snapped pow2 in 128..512
  assert.equal(cm!.transparent, true);
  assert.equal(cm!.layers.length, 2);

  const cmMin = normalizeWebgl3dCanvasMap({ size: 32, layers: [{ kind: 'circle', cx: 0.5, cy: 0.5, r: 0.2 }] });
  assert.equal(cmMin!.size, WEBGL3D_MIN_CANVAS_TEX_SIZE);

  // Dedupe consecutive identical points & enforce 32-pt cap on extrude
  const deduped = normalizeWebgl3dExtrudeOutline([
    [0, 0],
    [0, 0],
    [1, 0],
    [0.5, 1],
  ]);
  assert.equal(deduped.length, 3);
  const cappedExtrude = normalizeWebgl3dExtrudeOutline(
    Array.from({ length: 50 }, (_, i) => [Math.cos(i), Math.sin(i)] as [number, number]),
  );
  assert.equal(cappedExtrude.length, WEBGL3D_MAX_EXTRUDE_POINTS);

  // Tube path & taper
  const cappedTube = normalizeWebgl3dTubePath(
    Array.from({ length: 40 }, (_, i) => [i * 0.1, Math.sin(i), 0] as [number, number, number]),
  );
  assert.equal(cappedTube.length, WEBGL3D_MAX_TUBE_POINTS);
  assert.deepEqual(normalizeWebgl3dTubeTaper([1.5, 0.25]), [1.5, 0.25]);
});

test('Phase 3 jsonSourceMap & webgl3dValidator emit accurate line numbers cleanly without blocking legacy imports', () => {
  const sampleJson = JSON.stringify(
    {
      schemaVersion: 'omniflow-master-blueprint-v5',
      shots: [
        {
          shotId: 'bad_3d',
          durationSec: 4,
          engineLayer: 'webgl_3d',
          webgl3d: {
            volumetricFog: { enabled: true, density: 0.12 },
            materials: [{ id: 'badMat', color: '#XYZ', shaderMode: 'ultraToon' }],
            meshes: [
              { id: 'bgWall', geometry: 'box', position: [0, 0, -25] },
              { id: 'head', geometry: 'pyramid', materialId: 'missingMat', parentId: 'head' },
            ],
          },
        },
      ],
    },
    null,
    2,
  );

  const sm = buildJsonSourceMap(sampleJson);
  const geomLoc = lookupJsonSourceLocation(sm, '$.shots[0].webgl3d.meshes[1].geometry');
  assert.ok(geomLoc && geomLoc.line > 1 && geomLoc.column >= 1);

  const directDiags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(JSON.parse(sampleJson).shots[0].webgl3d, '$.shots[0].webgl3d', directDiags);
  const codes = new Set(directDiags.map((d) => d.code));
  assert.ok(codes.has('WEBGL3D_UNKNOWN_GEOMETRY'));
  assert.ok(codes.has('WEBGL3D_MISSING_MATERIAL_ID'));
  assert.ok(codes.has('WEBGL3D_SELF_PARENT'));
  assert.ok(codes.has('WEBGL3D_INVALID_HEX6'));
  assert.ok(codes.has('WEBGL3D_UNKNOWN_SHADER_MODE'));
  assert.ok(codes.has('WEBGL3D_FOG_WASHOUT_RISK'));

  const preflight = runBlueprintImportPreflight(sampleJson);
  assert.equal(preflight.blocking, false);
  const geomPreflight = preflight.findings.find((f) => f.code === 'WEBGL3D_UNKNOWN_GEOMETRY');
  assert.ok(geomPreflight && typeof geomPreflight.line === 'number' && geomPreflight.line === geomLoc!.line);

  const report = validateAndAutoFixBlueprint(sampleJson);
  assert.equal(report.ok, false);
  const errGeom = report.errors.find((e) => e.code === 'WEBGL3D_UNKNOWN_GEOMETRY');
  assert.ok(errGeom && errGeom.line === geomLoc!.line);

  // Legacy 2D blueprint still passes cleanly with zero false webgl3d errors
  const legacyRes = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v5',
    shots: [{ shotId: 's1', durationSec: 3, narration: 'Hello world' }],
  });
  assert.equal(legacyRes.ok, true);
  assert.equal(legacyRes.errors.length, 0);
});

test('Phase 4 rigMotionHelper, 2-channel audioReactive, dampedNoise, and _aiBuilderContract updates work cleanly', () => {
  const n1 = evaluateDampedNoise1D(1.25, 2.0, 0.5);
  const n2 = evaluateDampedNoise1D(1.25, 2.0, 0.5);
  assert.equal(n1, n2);
  assert.ok(Math.abs(n1) <= 1.0);

  const motion = normalizeWebgl3dProceduralMotion([
    { wave: 'dampedNoise', property: 'rotationDeg', axis: 'y', amp: 10, freq: 1.5, phase: 0.3 },
  ]);
  const motOut = evaluateWebgl3dProceduralMotion(motion, 0.7);
  assert.ok(Number.isFinite(motOut.rotY) && Math.abs(motOut.rotY) <= (10 * Math.PI) / 180 + 1e-6);

  // 2-channel speech openness/width vs energy
  const speechTracks = normalizeWebgl3dAudioReactive([
    { source: 'openness', target: 'scaleY', amp: 1.0 },
    { source: 'width', target: 'scaleX', amp: 0.5 },
  ]);
  const speechOut = evaluateWebgl3dAudioReactive(speechTracks, 0.1, 0, undefined, 0.8, 0.6);
  assert.ok(Math.abs(speechOut.scaleYMul - 1.8) < 1e-6);
  assert.ok(Math.abs(speechOut.scaleXMul - 1.3) < 1e-6);

  // Gaze target clamps yaw/pitch safely and reuses scratch object
  const gaze = normalizeWebgl3dGaze({ target: 'camera', maxYawDeg: 25, maxPitchDeg: 15, weight: 1 });
  assert.equal(gaze.enabled, true);
  const scratchGaze = { pitchAdd: 0, yawAdd: 0 };
  const gazeRes = evaluateGazeRotationOffset(gaze, 0, 1.5, 0, 4, 3, 2, 0, 0, scratchGaze);
  assert.equal(gazeRes, scratchGaze);
  assert.ok(Math.abs(scratchGaze.yawAdd) <= (25 * Math.PI) / 180 + 1e-6);
  assert.ok(Math.abs(scratchGaze.pitchAdd) <= (15 * Math.PI) / 180 + 1e-6);

  // Contract reflects all 4 phases cleanly without breaking legacy substrings
  const webgl3d = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(webgl3d.primitives).includes('extrude'));
  assert.ok(String(webgl3d.primitives).includes('tube'));
  assert.ok(String(webgl3d.materials).includes('shaderMode'));
  assert.ok(String(webgl3d.canvasMap).includes('512'));
  assert.ok(String(webgl3d.gazeTarget).includes('maxYawDeg'));
  assert.ok(String(webgl3d.proceduralMotion).includes('dampedNoise'));
  assert.ok(String(webgl3d.audioReactive).includes('openness'));
  assert.ok(String(webgl3d.mobileNote).includes('24 spring nodes'));
  assert.ok(String(webgl3d.mobileNote).includes('24 outlines'));
  assert.ok(String(webgl3d.mobileNote).includes('8 canvasMaps'));
});

test('attachFogClampingToMaterial preserves Material.prototype.customProgramCacheKey and chained onBeforeCompile this-binding', () => {
  const disposables: Array<{ dispose: () => void }> = [];
  const stdMat = new THREE.MeshStandardMaterial({ color: '#ff0000', fog: true });
  attachFogClampingToMaterial(stdMat, 6, 0.45);
  const stdKey = stdMat.customProgramCacheKey();
  assert.ok(stdKey.endsWith('_fogclamp_v1'));

  const toonMat = buildToonMaterial(
    THREE,
    {
      color: '#38bdf8',
      emissive: '#000000',
      emissiveIntensity: 0,
      fog: true,
      transparent: false,
      opacity: 1,
      depthWrite: true,
      side: THREE.FrontSide,
      wireframe: false,
      toonSteps: 3,
    },
    disposables,
  );
  let prevCompileThis: unknown = null;
  let prevKeyThis: unknown = null;
  toonMat.customProgramCacheKey = function () {
    prevKeyThis = this;
    return 'custom_base_key';
  };
  toonMat.onBeforeCompile = function (shader) {
    prevCompileThis = this;
    shader.uniforms.uExtra = { value: 1 };
  };

  attachFogClampingToMaterial(toonMat, 4, 0.5);
  assert.equal(toonMat.customProgramCacheKey(), 'custom_base_key_fogclamp_v1');
  assert.equal(prevKeyThis, toonMat);

  const mockShader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '',
    fragmentShader: '#include <fog_fragment>',
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  toonMat.onBeforeCompile(mockShader, {} as THREE.WebGLRenderer);
  assert.equal(prevCompileThis, toonMat);
  assert.equal(mockShader.uniforms.uFogNearOffset?.value, 4);
  assert.equal(mockShader.uniforms.uFogMaxFactor?.value, 0.5);
  assert.equal(mockShader.uniforms.uExtra?.value, 1);
  assert.ok(mockShader.fragmentShader.includes('uFogMaxFactor'));
});

test('Phase 1 expandWebgl3dAssetRefs expands models3d safely, enforces 64-mesh cap, and leaves legacy shots untouched', () => {
  const plainShot = { meshes: [{ id: 'cube', geometry: 'box' }] };
  const noop = expandWebgl3dAssetRefs(plainShot, undefined);
  assert.equal(noop.didExpand, false);
  assert.equal(noop.config, plainShot);

  const models3d = {
    mini_bot: {
      materials: [{ id: 'shell', color: '#38BDF8', shaderMode: 'toon' }],
      defaultAction: 'idle',
      actions: {
        wave: { proceduralMotion: { wave: 'sin', property: 'rotationDeg', axis: 'y', amp: 12, freq: 1 } },
      },
      meshes: [
        { id: 'torso', geometry: 'capsule', materialId: 'shell', outline: { enabled: true, color: '#111827' } },
        { id: 'head', geometry: 'sphere', parentId: 'torso', materialId: 'shell', gazeTarget: 'torso' },
      ],
    },
  };

  const rawCfg = {
    lights: [{ type: 'directional', color: '#FFFFFF', intensity: 1.5 }],
    meshes: [
      { assetRef: 'mini_bot', id: 'botA', position: [-1, 0, 0], action: 'wave' },
      { assetRef: 'mini_bot', id: 'botB', position: [1, 0, 0], materialOverrides: { shell: { color: '#F59E0B' } } },
      { assetRef: 'missing_model', id: 'ghost' },
    ],
  };

  const res = expandWebgl3dAssetRefs(rawCfg, models3d, '$.shots[0].webgl3d');
  assert.equal(res.didExpand, true);
  assert.equal(res.expandedRefCount, 2);
  const outMeshes = res.config.meshes as Array<Record<string, unknown>>;
  const outMats = res.config.materials as Array<Record<string, unknown>>;
  // 2 instances * (1 root group + 2 children) = 6 meshes; ghost skipped with error
  assert.equal(outMeshes.length, 6);
  // Shared namespaced material + 1 per-instance override = 2 materials (no duplicate!)
  assert.equal(outMats.length, 2);
  const botAHead = outMeshes.find((m) => m.id === 'botA__head');
  assert.equal(botAHead?.parentId, 'botA__torso');
  assert.equal(botAHead?.gazeTarget, 'botA__torso');
  assert.equal(botAHead?.materialId, 'mini_bot__shell');
  const botBHead = outMeshes.find((m) => m.id === 'botB__head');
  assert.equal(botBHead?.materialId, 'botB__shell');
  const botARoot = outMeshes.find((m) => m.id === 'botA');
  assert.ok(botARoot?.proceduralMotion);
  assert.ok(res.diagnostics.some((d) => d.code === 'WEBGL3D_MISSING_MODEL_ASSET_REF'));

  // Enforce global 64-mesh cap after expansion
  const bigModels = {
    many: {
      meshes: Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, geometry: 'box' })),
    },
  };
  const overflow = expandWebgl3dAssetRefs(
    { meshes: [{ assetRef: 'many', id: 'a' }, { assetRef: 'many', id: 'b' }] },
    bigModels,
  );
  assert.equal((overflow.config.meshes as unknown[]).length, 64);
  assert.ok(overflow.diagnostics.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED'));
});

test('Phase 1 webgl3dStats reports expanded counts on 3D blueprints and stays omitted on legacy 2D blueprints', () => {
  const legacy2d = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v5',
    shots: [{ shotId: 's1', durationSec: 3, narration: 'Plain 2D shot' }],
  });
  assert.equal(legacy2d.webgl3dStats, undefined);

  const report3d = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v5',
    assetLibrary: {
      models3d: {
        prop_rig: {
          materials: [
            {
              id: 'dec',
              canvasMap: { size: 256, layers: [{ kind: 'circle', cx: 0.5, cy: 0.5, r: 0.2, fill: '#FFFFFF' }] },
            },
          ],
          meshes: [
            { id: 'body', geometry: 'box', materialId: 'dec', outline: { enabled: true } },
            { id: 'wing', geometry: 'plane', parentId: 'body', clothWave: { amp: 0.1 } },
          ],
        },
      },
    },
    shots: [
      {
        shotId: 's3d',
        durationSec: 4,
        engineLayer: 'webgl_3d',
        narration: '3D scene test',
        webgl3d: {
          lights: [{ type: 'directional', color: '#FFFFFF', intensity: 1.5 }],
          meshes: [
            { assetRef: 'prop_rig', id: 'r1' },
            { id: 'sea', geometry: 'plane', waterShader: { enabled: true } },
          ],
        },
      },
    ],
  });
  assert.ok(report3d.webgl3dStats);
  assert.equal(report3d.webgl3dStats!.webgl3dShotCount, 1);
  assert.equal(report3d.webgl3dStats!.assetRefCount, 1);
  assert.equal(report3d.webgl3dStats!.maxMeshes, 4); // r1 group + body + wing + sea
  assert.equal(report3d.webgl3dStats!.maxOutlines, 1);
  assert.equal(report3d.webgl3dStats!.maxClothShaders, 1);
  assert.equal(report3d.webgl3dStats!.maxWaterShaders, 1);
  assert.equal(report3d.webgl3dStats!.maxLights, 1);
  assert.equal(report3d.webgl3dStats!.hasCapOverflow, false);

  const contractWebgl3d = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractWebgl3d.assetLibraryModels3d).includes('assetLibrary.models3d'));

  // Direct validator call preserves statsAcc compatibility
  const acc = createEmptyWebgl3dHealthStats();
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig({ meshes: [{ id: 'x', geometry: 'box' }] }, '$.webgl3d', diags, { statsAcc: acc });
  assert.equal(acc.maxMeshes, 1);
});

test('Phase 1 webgl3dRuntimeDiagnostics deduplicates errors, notifies listeners, and clears cleanly', () => {
  clearWebgl3dRuntimeErrors();
  let notifications = 0;
  const unsub = subscribeWebgl3dRuntimeErrors(() => {
    notifications += 1;
  });

  recordWebgl3dRuntimeError({ scope: 'mesh', shotId: 's1', itemId: 'hair', error: new Error('Boom') });
  recordWebgl3dRuntimeError({ scope: 'mesh', shotId: 's1', itemId: 'hair', error: new Error('Boom') });
  assert.equal(getWebgl3dRuntimeErrors().length, 1);
  assert.equal(notifications, 1);

  recordWebgl3dRuntimeError({ scope: 'outline', shotId: 's1', itemId: 'cape', error: 'Outline fail' });
  assert.equal(getWebgl3dRuntimeErrors().length, 2);
  assert.equal(notifications, 2);

  clearWebgl3dRuntimeErrors();
  assert.equal(getWebgl3dRuntimeErrors().length, 0);
  assert.equal(notifications, 3);
  unsub();
});

test('Phase 2 mood presets stay strictly opt-in and respect explicit user overrides (incl. false and lights: [])', () => {
  // Legacy scene without mood keeps zero Phase 2 additions
  const legacy = normalizeWebgl3dConfig({ meshes: [{ id: 'a', geometry: 'box' }] });
  assert.equal(legacy.moodId, null);
  assert.equal(legacy.environment.enabled, false);
  assert.equal(legacy.contactShadow.enabled, false);
  assert.equal(legacy.godRays.enabled, false);
  assert.equal(legacy.cameraPreset.enabled, false);
  assert.equal(legacy.hasExplicitLights, false);

  // Mood fills defaults when omitted
  const golden = normalizeWebgl3dConfig({ mood: 'golden_hour' });
  assert.equal(golden.moodId, 'golden_hour');
  assert.equal(golden.environment.enabled, true);
  assert.equal(golden.environment.preset, 'room');
  assert.equal(golden.contactShadow.enabled, true);
  assert.equal(golden.godRays.enabled, true);
  assert.equal(golden.fogEnabled, true);
  assert.ok(golden.lights.length >= 2);
  assert.ok(resolveWebgl3dMoodPreset('Cyberpunk Neon')?.id === 'cyberpunk_neon');

  // Explicit overrides (including false & empty lights: []) always win over mood
  const overridden = normalizeWebgl3dConfig({
    mood: 'golden_hour',
    backgroundColor: '#102030',
    lights: [],
    volumetricFog: false,
    godRays: false,
    contactShadow: false,
    environment: false,
  });
  assert.equal(overridden.backgroundColor, '#102030');
  assert.equal(overridden.lights.length, 0);
  assert.equal(overridden.hasExplicitLights, true);
  assert.equal(overridden.fogEnabled, false);
  assert.equal(overridden.godRays.enabled, false);
  assert.equal(overridden.contactShadow.enabled, false);
  assert.equal(overridden.environment.enabled, false);
});

test('Phase 2 light pulse, contactShadow, godRays, environment, and emissiveRim enforce #RRGGBB hex and caps', () => {
  const pulse = normalizeWebgl3dLightPulse({
    mode: 'siren',
    speedHz: 1,
    amp: 0.4,
    colorA: '#ff0044',
    colorB: '#00ccff88', // invalid 8-digit hex -> rejected to null
  });
  assert.equal(pulse.enabled, true);
  assert.equal(pulse.colorA, '#FF0044');
  assert.equal(pulse.colorB, null);
  const iPeak = evaluateWebgl3dLightPulseIntensity(pulse, 2.0, 0.25);
  const iLow = evaluateWebgl3dLightPulseIntensity(pulse, 2.0, 0.75);
  assert.ok(iPeak > iLow);
  assert.equal(evaluateWebgl3dLightPulseColorHex(pulse, '#FFFFFF', 0.25), '#FF0044');
  assert.equal(evaluateWebgl3dLightPulseColorHex(pulse, '#FFFFFF', 0.75), '#FFFFFF');

  const cs = normalizeWebgl3dContactShadow({ color: '#11223344', opacity: 2.0, radius: 100 });
  assert.equal(cs.color, '#020617');
  assert.equal(cs.opacity, 0.95);
  assert.equal(cs.radius, 20);

  const gr = normalizeWebgl3dGodRays({ count: 99, color: '#ffe4b5', opacity: 1.5 });
  assert.equal(gr.count, WEBGL3D_MAX_GOD_RAYS);
  assert.equal(gr.color, '#FFE4B5');
  assert.equal(gr.opacity, 0.55);

  const env = normalizeWebgl3dEnvironment('room');
  assert.equal(env.enabled, true);
  assert.equal(env.preset, 'room');

  const rim = normalizeWebgl3dEmissiveRim({ color: '#38bdf8', intensity: 1.4, power: 3.2 });
  assert.equal(rim.enabled, true);
  assert.equal(rim.color, '#38BDF8');

  // Verify attachEmissiveRimToMaterial chains prevKey & prevCompile with `this` bound safely
  const mat = buildToonMaterial(
    THREE,
    {
      color: '#FFFFFF',
      emissive: '#000000',
      emissiveIntensity: 0,
      fog: true,
      transparent: false,
      opacity: 1,
      depthWrite: true,
      side: THREE.FrontSide,
      wireframe: false,
    },
    [],
  );
  let prevKeyThis: unknown = null;
  let prevCompileThis: unknown = null;
  mat.customProgramCacheKey = function () {
    prevKeyThis = this;
    return 'base_key';
  };
  mat.onBeforeCompile = function (shader) {
    prevCompileThis = this;
    shader.uniforms.uKeep = { value: 1 };
  };
  attachFogClampingToMaterial(mat, 5, 0.55);
  attachEmissiveRimToMaterial(THREE, mat, rim);

  assert.equal(mat.customProgramCacheKey(), 'base_key_fogclamp_v1_emissiverim_v1');
  assert.equal(prevKeyThis, mat);

  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    fragmentShader: '#include <fog_fragment>\n#include <emissivemap_fragment>',
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  assert.equal(prevCompileThis, mat);
  assert.equal(shader.uniforms.uKeep?.value, 1);
  assert.equal(shader.uniforms.uFogMaxFactor?.value, 0.55);
  assert.equal(shader.uniforms.uRimIntensity?.value, 1.4);
  assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance += uRimColor * _rimFactor;'));
});

test('Phase 2 smart cameraPreset rig evaluates deterministically and validator emits clean stats/warnings', () => {
  const preset = normalizeWebgl3dCameraPreset({
    preset: 'dolly_in',
    targetMeshId: 'hero',
    targetOffset: [0, 1.2, 0],
  });
  assert.equal(preset.enabled, true);
  assert.equal(preset.targetMeshId, 'hero');
  const out = { posX: 0, posY: 0, posZ: 0, targetX: 0, targetY: 0, targetZ: 0, rollDeg: 0 };
  evaluateWebgl3dCameraPresetPose(preset, 0, 1, 0, 2, 0, 0, 0, out);
  const startDist = Math.hypot(out.posX - out.targetX, out.posY - out.targetY, out.posZ - out.targetZ);
  evaluateWebgl3dCameraPresetPose(preset, 1, 1, 0, 2, 0, 0, 0, out);
  const endDist = Math.hypot(out.posX - out.targetX, out.posY - out.targetY, out.posZ - out.targetZ);
  assert.ok(endDist < startDist, 'dolly_in should move closer to target');

  // Validator checks missing camera target, invalid mood, godRays cap, emissiveRim cap, and contract docs
  const diags: Webgl3dValidationDiagnostic[] = [];
  const acc = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      mood: 'sunset',
      cameraPreset: { preset: 'hero_low', targetMeshId: 'missing_hero' },
      godRays: { count: 9, color: '#FFE4B5', opacity: 0.2 },
      contactShadow: { color: '#000000', opacity: 0.4, followMeshId: 'missing_feet' },
      materials: Array.from({ length: WEBGL3D_MAX_EMISSIVE_RIMS + 1 }, (_, i) => ({
        id: `m${i}`,
        emissiveRim: { color: '#7DD3FC', intensity: 0.8 },
      })),
      lights: [{ type: 'point', color: '#38BDF8', intensity: 2, pulse: { mode: 'pulse', colorA: '#FFF' } }],
      meshes: [{ id: 'floor', geometry: 'plane' }],
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: acc },
  );
  assert.equal(acc.activeMood, 'sunset');
  assert.equal(acc.maxGodRays, 9);
  assert.equal(acc.maxEmissiveRims, WEBGL3D_MAX_EMISSIVE_RIMS + 1);
  assert.equal(acc.hasCapOverflow, true);
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_MISSING_CAMERA_TARGET'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_MISSING_SHADOW_TARGET'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED'));

  const contractWebgl3d = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractWebgl3d.moodPresets).includes('golden_hour'));
  assert.ok(String(contractWebgl3d.cameraPresetRig).includes('targetMeshId'));
  assert.ok(String(contractWebgl3d.environmentIbl).includes('RoomEnvironment'));
});

test('Phase 3 Auto-LOD quality scaler stays opt-in and enforces draft/balanced/master budgets', () => {
  // Legacy scene without quality keeps enabled: false and unchanged caps
  assert.equal(normalizeWebgl3dQuality(undefined).enabled, false);
  const legacy = normalizeWebgl3dConfig({ resolutionScale: 0.75, meshes: [{ id: 'a', geometry: 'sphere' }] });
  assert.equal(legacy.quality.enabled, false);
  assert.equal(legacy.resolutionScale, 0.75);
  assert.equal(applyWebgl3dLodSegmentScale(24, legacy.quality), 24);
  assert.equal(legacy.bloom.enabled, false);
  assert.equal(legacy.cameraShake.enabled, false);
  assert.equal(legacy.hybridSandwich.enabled, false);
  assert.equal(legacy.transparent, false);

  // draft caps res at 0.45, halves segments, disables shadows/bloom pass/transmission/reflection
  const draft = normalizeWebgl3dConfig({ quality: 'draft', resolutionScale: 0.75 });
  assert.equal(draft.quality.enabled, true);
  assert.equal(draft.quality.mode, 'draft');
  assert.equal(draft.resolutionScale, 0.45);
  assert.equal(draft.quality.allowShadows, false);
  assert.equal(draft.quality.allowSelectiveBloomPostPass, false);
  assert.equal(draft.quality.allowTransmission, false);
  assert.equal(draft.quality.allowPlanarReflection, false);
  assert.equal(applyWebgl3dLodSegmentScale(24, draft.quality), 12);

  // balanced caps res at 0.65, 0.8x segments, 512px shadows
  const balanced = normalizeWebgl3dConfig({ quality: 'balanced', resolutionScale: 0.75 });
  assert.equal(balanced.resolutionScale, 0.65);
  assert.equal(balanced.quality.shadowMapSize, 512);
  assert.equal(balanced.quality.allowSelectiveBloomPostPass, true);
  assert.equal(applyWebgl3dLodSegmentScale(20, balanced.quality), 16);

  // master allows 0.75 res, 1.0x segments, 1024px shadows
  const master = normalizeWebgl3dConfig({ quality: 'master', resolutionScale: 0.75 });
  assert.equal(master.resolutionScale, 0.75);
  assert.equal(master.quality.shadowMapSize, 1024);
  assert.equal(applyWebgl3dLodSegmentScale(24, master.quality), 24);
});

test('Phase 3 selective bloom enforces #RRGGBB hex, clamps opacity, and configures 0.5x UnrealBloomPass', () => {
  assert.equal(WEBGL3D_MAX_BLOOM_GLOW_SPRITES, 12);

  const bloom = normalizeWebgl3dBloom({
    strength: 99,
    radius: -1,
    threshold: 0.8,
    color: '#38bdf899', // invalid 8-digit hex -> rejected to #7DD3FC
    opacity: 2.0,
    scale: 10,
    forceFallback: true,
  });
  assert.equal(bloom.enabled, true);
  assert.equal(bloom.strength, 2.5);
  assert.equal(bloom.radius, 0);
  assert.equal(bloom.threshold, 0.8);
  assert.equal(bloom.color, '#7DD3FC');
  assert.equal(bloom.opacity, 0.95);
  assert.equal(bloom.scale, 4.5);
  assert.equal(bloom.forceFallback, true);

  let capturedHalfW = 0;
  let capturedHalfH = 0;
  let disposedCount = 0;
  const fakeAddons = {
    EffectComposer: class {
      renderTarget1 = { dispose: () => { disposedCount += 1; } };
      renderTarget2 = { dispose: () => { disposedCount += 1; } };
      addPass() {}
      setSize() {}
      render() {}
      dispose() { disposedCount += 1; }
    },
    RenderPass: class {},
    UnrealBloomPass: class {
      resolution: THREE.Vector2;
      strength: number;
      radius: number;
      threshold: number;
      constructor(res: THREE.Vector2, s: number, r: number, t: number) {
        this.resolution = res;
        this.strength = s;
        this.radius = r;
        this.threshold = t;
        capturedHalfW = res.x;
        capturedHalfH = res.y;
      }
      dispose() { disposedCount += 1; }
    },
  };
  const handle = buildSelectiveBloomComposer(
    THREE,
    {} as THREE.WebGLRenderer,
    new THREE.Scene(),
    new THREE.PerspectiveCamera(),
    720,
    1280,
    normalizeWebgl3dBloom({ strength: 0.6, radius: 0.4, threshold: 0.75 }),
    fakeAddons as never,
  );
  assert.ok(handle);
  assert.equal(capturedHalfW, 360);
  assert.equal(capturedHalfH, 640);
  handle!.setSize(540, 960);
  handle!.dispose();
  assert.equal(disposedCount, 4);
});

test('Phase 3 cameraShake is seek-deterministic, exponentially damped, windowed, and zero-alloc', () => {
  const spec = normalizeWebgl3dCameraShake({
    preset: 'impact',
    startSec: 1.0,
    durationSec: 2.0,
  });
  assert.equal(spec.enabled, true);
  assert.equal(spec.preset, 'impact');

  const out = { posX: 0, posY: 0, posZ: 0, pitchDeg: 0, yawDeg: 0, rollDeg: 0 };

  // Before window
  evaluateWebgl3dCameraShake(spec, 0.5, out);
  assert.equal(out.posX, 0);
  assert.equal(out.rollDeg, 0);

  // Seek determinism inside window
  evaluateWebgl3dCameraShake(spec, 1.12, out);
  const earlyMag = Math.hypot(out.posX, out.posY, out.posZ);
  const snapX = out.posX;
  const snapRoll = out.rollDeg;
  evaluateWebgl3dCameraShake(spec, 2.4, out);
  const lateMag = Math.hypot(out.posX, out.posY, out.posZ);
  assert.ok(earlyMag > 0.01);
  assert.ok(lateMag < earlyMag, 'damped impact shake must decay over time');

  evaluateWebgl3dCameraShake(spec, 1.12, out);
  assert.equal(out.posX, snapX);
  assert.equal(out.rollDeg, snapRoll);

  // After window
  evaluateWebgl3dCameraShake(spec, 3.2, out);
  assert.equal(out.posX, 0);
  assert.equal(out.yawDeg, 0);
});

test('Phase 3 hybrid 2D+3D sandwich gate, validator diagnostics, health stats, and contract entries work cleanly', () => {
  assert.equal(resolveWebgl3dHybridSandwich({ webgl3d: {} }).enabled, false);
  const active = resolveWebgl3dHybridSandwich({
    engineLayer: 'webgl_3d',
    webgl3d: {
      layerOrder: '2d_sky_3d_mid_2d_front',
      depthMode: 'locked_front',
    },
  });
  assert.equal(active.enabled, true);
  assert.equal(active.layerOrder, '2d_sky_3d_mid_2d_front');
  assert.equal(active.depthMode, 'locked_front');
  assert.equal(active.forceTransparent3d, true);

  const normalized = normalizeWebgl3dConfig({
    layerOrder: '2d_sky_3d_mid_2d_front',
    depthMode: 'locked_front',
  });
  assert.equal(normalized.transparent, true);
  assert.equal(normalized.hybridSandwich.enabled, true);

  // Validator flags invalid Phase 3 values and populates clean health stats
  const diags: Webgl3dValidationDiagnostic[] = [];
  const acc = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      quality: 'ultra_invalid',
      bloom: { color: '#1234', opacity: 5 },
      cameraShake: { preset: 'bad_shake' },
      camera: { shake: 'worse_shake' },
      layerOrder: 'wrong_order',
      depthMode: 'wrong_depth',
      meshes: [{ id: 'm1', geometry: 'box', bloom: { color: '#00FF0088', opacity: 0.01 } }],
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: acc },
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_QUALITY'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_SHAKE_PRESET'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_LAYER_ORDER'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_DEPTH_MODE'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_OPACITY_RANGE'));

  const okAcc = createEmptyWebgl3dHealthStats();
  const okDiags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      quality: 'balanced',
      bloom: { color: '#7DD3FC', opacity: 0.5 },
      cameraShake: 'handheld',
      layerOrder: '2d_sky_3d_mid_2d_front',
      depthMode: 'locked_front',
      meshes: [{ id: 'hero', geometry: 'box' }],
    },
    '$.shots[0].webgl3d',
    okDiags,
    { statsAcc: okAcc },
  );
  assert.equal(okAcc.qualityMode, 'balanced');
  assert.equal(okAcc.bloomEnabled, true);
  assert.equal(okAcc.layerOrder, '2d_sky_3d_mid_2d_front');
  assert.equal(okAcc.depthMode, 'locked_front');
  assert.equal(okDiags.length, 0);

  const contractWebgl3d = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractWebgl3d.qualityLod).includes('balanced'));
  assert.ok(String(contractWebgl3d.selectiveBloom).includes('UnrealBloomPass'));
  assert.ok(String(contractWebgl3d.cameraShake).includes('handheld'));
  assert.ok(String(contractWebgl3d.hybridSandwich).includes('2d_sky_3d_mid_2d_front'));
});

test('Phase 4 3D particles are opt-in, capped, #RRGGBB-safe, seek-deterministic, and single-draw-call THREE.Points', () => {
  const legacy = normalizeWebgl3dConfig({ meshes: [{ id: 'a', geometry: 'box' }] });
  assert.equal(legacy.particles.length, 0);
  assert.equal(legacy.expressionTrack.enabled, false);

  // Cap at 4 systems, 160 particles each, reject 8-digit hex
  const systems = normalizeWebgl3dParticleSystems([
    { preset: 'sparks', count: 500, color: '#fde04799', secondaryColor: '#fb923c', opacity: 2.0 },
    'dust',
    { preset: 'embers' },
    { preset: 'magic' },
    { preset: 'sparks' }, // dropped past cap 4
  ]);
  assert.equal(systems.length, WEBGL3D_MAX_PARTICLE_SYSTEMS);
  assert.equal(systems[0].count, WEBGL3D_MAX_PARTICLES_PER_SYSTEM);
  assert.equal(systems[0].color, '#FDE047'); // preset fallback on invalid hex8
  assert.equal(systems[0].secondaryColor, '#FB923C');
  assert.equal(systems[0].opacity, 1);

  // Seek determinism on pre-allocated Float32Array
  const seeds = buildDeterministicParticleSeeds(systems[0].count, systems[0].seed);
  const posA = new Float32Array(systems[0].count * 3);
  const posB = new Float32Array(systems[0].count * 3);
  evaluateParticlePositionsInPlace(systems[0], seeds, 1.35, posA);
  evaluateParticlePositionsInPlace(systems[0], seeds, 2.75, posB);
  assert.notEqual(posA[1], posB[1]);
  evaluateParticlePositionsInPlace(systems[0], seeds, 1.35, posB);
  assert.equal(posA[0], posB[0]);
  assert.equal(posA[1], posB[1]);
  assert.equal(posA[2], posB[2]);

  // Single-draw-call THREE.Points runtime handle
  const disposables: Array<{ dispose: () => void }> = [];
  const handle = buildParticleSystemHandle(THREE, systems[3], null, null, disposables);
  assert.ok(handle.points instanceof THREE.Points);
  handle.update(0.8);
  assert.equal(disposables.length, 2); // geometry + material
  for (const d of disposables) d.dispose();
});

test('Phase 4 trail ribbon, ground footLock, and modular expressionTrack blend deterministically', () => {
  // Trail ribbon
  const trailSpec = normalizeWebgl3dTrailRibbon({
    color: '#38bdf8',
    opacity: 0.7,
    width: 0.25,
    segments: 40, // clamped to 24
    axis: 'y',
  });
  assert.equal(trailSpec.enabled, true);
  assert.equal(trailSpec.color, '#38BDF8');
  assert.equal(trailSpec.segments, 24);
  const disposables: Array<{ dispose: () => void }> = [];
  const ribbon = buildTrailRibbonHandle(THREE, trailSpec, disposables);
  assert.ok(ribbon.mesh instanceof THREE.Mesh);
  for (let i = 0; i <= trailSpec.segments; i++) {
    ribbon.sampleBuffer[i * 3] = i * 0.1;
    ribbon.sampleBuffer[i * 3 + 1] = Math.sin(i * 0.2);
    ribbon.sampleBuffer[i * 3 + 2] = 0;
  }
  ribbon.updateFromBuffer(trailSpec.segments + 1);
  const posAttr = ribbon.mesh.geometry.getAttribute('position');
  assert.ok(Number.isFinite(posAttr.getX(0)));
  for (const d of disposables) d.dispose();

  // Ground footLock clamp & pin
  const clampSpec = normalizeWebgl3dFootLock({ groundY: 0, soleOffset: 0.1, mode: 'clamp' });
  const flOut = { deltaY: 0, locked: false, flattenTilt: false };
  evaluateWebgl3dFootLock(clampSpec, -0.25, flOut);
  assert.equal(flOut.locked, true);
  assert.ok(Math.abs(flOut.deltaY - 0.35) < 1e-6);
  assert.equal(flOut.flattenTilt, true);

  evaluateWebgl3dFootLock(clampSpec, 0.5, flOut);
  assert.equal(flOut.locked, false);
  assert.equal(flOut.deltaY, 0);

  const pinSpec = normalizeWebgl3dFootLock({ groundY: 0, soleOffset: 0, mode: 'pin', lockThreshold: 0.3 });
  evaluateWebgl3dFootLock(pinSpec, 0.2, flOut);
  assert.equal(flOut.locked, true);
  assert.ok(Math.abs(flOut.deltaY - -0.2) < 1e-6);

  // Modular expressionTrack blending
  const exprTrack = normalizeWebgl3dExpressionTrack({
    targets: { eyeLeft: 'eye_l', mouth: 'mouth_m', blush: 'blush_m' },
    keys: [
      { t: 0.0, expression: 'happy', weight: 1 },
      { t: 0.5, expression: 'surprised', weight: 1, blendFrac: 0.2 },
    ],
  });
  assert.equal(exprTrack.enabled, true);
  const exOut = {
    scaleXMul: 1,
    scaleYMul: 1,
    scaleZMul: 1,
    posXAdd: 0,
    posYAdd: 0,
    rotXRadAdd: 0,
    rotYRadAdd: 0,
    rotZRadAdd: 0,
    emissiveAdd: 0,
    opacityOverride: null as number | null,
  };
  evaluateWebgl3dExpressionDelta(exprTrack, 'mouth', 0.0, exOut);
  assert.ok(exOut.scaleXMul > 1.15); // happy wide smile
  evaluateWebgl3dExpressionDelta(exprTrack, 'blush', 0.0, exOut);
  assert.ok(exOut.opacityOverride !== null && exOut.opacityOverride > 0.4);
  evaluateWebgl3dExpressionDelta(exprTrack, 'mouth', 0.5, exOut);
  assert.ok(exOut.scaleYMul > 1.4); // surprised tall mouth
});

test('Phase 4 validator diagnostics, health stats, and _aiBuilderContract entries work cleanly', () => {
  const diags: Webgl3dValidationDiagnostic[] = [];
  const acc = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      particles: [
        { preset: 'invalid_preset', color: '#FFF', opacity: 3, count: 999 },
        'sparks',
        'dust',
        'embers',
        'magic', // overflow past 4
      ],
      expressionTrack: {
        defaultExpression: 'bad_mood',
        keys: [{ t: 0.2, expression: 'worse_mood' }],
      },
      meshes: Array.from({ length: WEBGL3D_MAX_TRAIL_RIBBONS + 1 }, (_, i) => ({
        id: `m${i}`,
        geometry: 'box',
        trail: { color: i === 0 ? '#12345678' : '#7DD3FC', opacity: i === 0 ? 5 : 0.6 },
        ...(i === 0 ? { footLock: { mode: 'hover_invalid' }, expressionRole: 'nose_invalid' } : {}),
      })),
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: acc },
  );
  assert.equal(acc.hasCapOverflow, true);
  assert.equal(acc.particleSystemCount, 4);
  assert.equal(acc.trailRibbonCount, WEBGL3D_MAX_TRAIL_RIBBONS + 1);
  assert.equal(acc.hasFootLock, true);
  assert.equal(acc.hasExpressionTrack, true);
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_PARTICLE_PRESET'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_FOOTLOCK_MODE'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_EXPRESSION'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_EXPRESSION_ROLE'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_OPACITY_RANGE'));

  const contractWebgl3d = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractWebgl3d.particles3d).includes('THREE.Points'));
  assert.ok(String(contractWebgl3d.trailRibbon).includes('lengthSec'));
  assert.ok(String(contractWebgl3d.footLock).includes('groundY'));
  assert.ok(String(contractWebgl3d.expressionTrack).includes('surprised'));
});

test('Phase 5A relativeTiming resolves after/with/end anchors with offsets and falls back safely on cycles/missing refs', () => {
  assert.deepEqual(parseRelativeAnchorExpression('after:shot_1 + 0.2s'), {
    op: 'after',
    targetId: 'shot_1',
    offsetSec: 0.2,
  });
  assert.deepEqual(parseRelativeAnchorExpression('after:shot_1 - 0.15s'), {
    op: 'after',
    targetId: 'shot_1',
    offsetSec: -0.15,
  });
  assert.deepEqual(parseRelativeAnchorExpression('with:turn_2'), {
    op: 'with',
    targetId: 'turn_2',
    offsetSec: 0,
  });
  assert.equal(parseRelativeAnchorExpression('bogus:ref'), null);

  const ok = resolveRelativeTimeline([
    { id: 'shot_1', durationSec: 3.0 },
    { id: 'shot_2', durationSec: 2.0, start: 'after:shot_1 + 0.2s' },
    { id: 'cue_1', durationSec: 1.0, start: 'with:shot_2' },
    { id: 'cue_2', durationSec: 0.5, end: 'end:shot_2 - 0.1s' },
  ]);
  assert.equal(ok.warnings.length, 0);
  assert.ok(Math.abs(ok.items[1].startSec - 3.2) < 1e-6);
  assert.ok(Math.abs(ok.items[1].endSec - 5.2) < 1e-6);
  assert.ok(Math.abs(ok.items[2].startSec - 3.2) < 1e-6);
  assert.ok(Math.abs(ok.items[3].endSec - 5.1) < 1e-6);
  assert.ok(Math.abs(ok.items[3].startSec - 4.6) < 1e-6);

  // Cycle, self-ref, and missing ref must never throw and must emit warnings + sequential fallback
  const bad = resolveRelativeTimeline([
    { id: 'a', durationSec: 2.0, start: 'after:b' },
    { id: 'b', durationSec: 2.0, start: 'after:a' },
    { id: 'c', durationSec: 1.5, start: 'after:c' },
    { id: 'd', durationSec: 1.0, start: 'after:missing_id' },
  ]);
  assert.equal(bad.items.length, 4);
  assert.ok(bad.warnings.some((w) => w.reason === 'cycle'));
  assert.ok(bad.warnings.some((w) => w.reason === 'missing_ref'));
  assert.equal(bad.items[2].usedFallback, true);
  assert.equal(bad.items[3].usedFallback, true);
  assert.equal(bad.items[3].startSec, 5.5);
});

test('Phase 5A structured atWord and wordTriggers normalize Hindi/Hinglish, enforce 16-trigger cap, and preserve strict hex6/opacity', () => {
  const ctx = {
    narration: 'अब असली लक्ष्य सामने है, चलो जीतते हैं!',
    durationSec: 4.0,
    dialogueTurns: [
      { id: 'turn_1', text: 'अब असली लक्ष्य सामने है,', startSec: 0, durationSec: 2.0 },
      { id: 'turn_2', text: 'चलो जीतते हैं!', startSec: 2.0, durationSec: 2.0 },
    ],
  };

  // Devanagari word match with punctuation stripped & turnId scoping
  const tHindi = resolveStructuredAtWordNormalizedT({ turnId: 'turn_1', matchText: 'लक्ष्य' }, ctx);
  assert.ok(tHindi > 0.15 && tHindi < 0.35, `Expected ~0.2, got ${tHindi}`);

  // Word index + offsetSec clamping
  const tTurn2 = resolveStructuredAtWordNormalizedT({ turnId: 'turn_2', wordIndex: 1, offsetSec: 0.2 }, ctx);
  assert.ok(tTurn2 > 0.6 && tTurn2 < 0.8, `Expected ~0.72, got ${tTurn2}`);

  // Word timestamps take priority over text estimation
  const tExact = resolveStructuredAtWordNormalizedT(
    { matchText: 'जीतते' },
    {
      ...ctx,
      wordTimestamps: [{ word: 'जीतते!', startSec: 3.0 }],
    },
  );
  assert.ok(Math.abs(tExact - 0.75) < 1e-6);

  // Cap at 16, strict 6-digit hex, and opacity 0..1 clamping
  const rawTriggers = Array.from({ length: OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT + 4 }, (_, i) => ({
    id: `t${i}`,
    atWord: i === 0 ? { turnId: 'turn_1', matchText: 'लक्ष्य' } : 'जीतते',
    target: i === 0 ? 'character' : i === 1 ? 'camera' : 'particles',
    targetId: i === 0 ? 'hero_1' : undefined,
    action: {
      expression: 'confident',
      gesture: 'pointing',
      cameraPunch: i === 1 ? 0.99 : 0.15, // clamped to 0.4
      particleBurst: true,
      color: i === 0 ? '#12345678' : '#7dd3fc', // malformed 8-digit hex falls back to #FFFFFF
      opacity: i === 0 ? 1.8 : 0.6, // clamped to 1
      durationSec: 0.8,
    },
  }));
  const triggers = normalizeWordTriggers(rawTriggers, ctx);
  assert.equal(triggers.length, OMNIFLOW_MAX_WORD_TRIGGERS_PER_SHOT);
  assert.equal(triggers[0].color, '#FFFFFF');
  assert.equal(triggers[0].opacity, 1);
  assert.equal(triggers[1].color, '#7DD3FC');
  assert.equal(triggers[1].cameraPunch, 0.4);

  const evalOut = {
    cameraPunchAdd: 0,
    particleBurstActive: false,
    meshPulseScale: 1,
    activeExpression: null as string | null,
    activeGesture: null as string | null,
    activeSfx: null as string | null,
  };
  evaluateWordTriggersInto(triggers, tHindi + 0.05, 4.0, evalOut, {
    target: 'character',
    targetId: 'hero_1',
  });
  assert.equal(evalOut.activeExpression, 'confident');
  assert.equal(evalOut.activeGesture, 'pointing');
});

test('Explicit Numeric Override Rule ensures presets act only as defaults and partial overrides keep sibling preset values', () => {
  // Helper unit checks
  assert.equal(pickNumericOverride(0, 5, 10), 0);
  assert.equal(pickNumericOverride(NaN, 5, 10), 5);
  assert.equal(resolveWithOverrides({ enabled: true, color: '#AABBCC', opacity: 0.4 }, false), false);
  assert.deepEqual(mergeNumericOverrides({ scaleX: 1.24, scaleY: 1.15 }, { scaleX: 1.5 }), {
    scaleX: 1.5,
    scaleY: 1.15,
  });

  // 1. mood partial volumetricFog override preserves mood color/near/maxFog!
  const cfg = normalizeWebgl3dConfig({
    mood: 'golden_hour',
    volumetricFog: { density: 0.08 },
    godRays: { opacity: 0.25 },
    contactShadow: false,
    lights: [],
  });
  assert.equal(cfg.fogEnabled, true);
  assert.equal(cfg.fogDensity, 0.08);
  assert.equal(cfg.fogColor, '#E7A27A'); // preserved from golden_hour mood
  assert.equal(cfg.fogNear, 14); // preserved from golden_hour mood
  assert.equal(cfg.fogMax, 0.42); // preserved from golden_hour mood
  assert.equal(cfg.godRays.opacity, 0.25); // overridden
  assert.equal(cfg.godRays.count, 3); // preserved from golden_hour mood
  assert.equal(cfg.contactShadow.enabled, false); // explicit false wins
  assert.equal(cfg.lights.length, 0); // explicit empty array wins

  // 2. cameraPreset explicit craneLiftY & distance override
  const cam = normalizeWebgl3dCameraPreset({ preset: 'crane_up', craneLiftY: 7.5, distance: 9 });
  assert.equal(cam.craneLiftY, 7.5);
  assert.equal(cam.distance, 9);
  assert.equal(cam.elevationDeg, 8); // preserved from crane_up

  // 3. quality object explicit numeric overrides with mobile safe clamps
  const q = normalizeWebgl3dQuality({
    mode: 'balanced',
    resolutionScaleCap: 0.99, // clamped to 0.75
    shadowMapSize: 1024,
    segmentFactor: 0.65,
  });
  assert.equal(q.enabled, true);
  assert.equal(q.resolutionScaleCap, 0.75);
  assert.equal(q.shadowMapSize, 1024);
  assert.equal(q.segmentFactor, 0.65);
  assert.equal(q.allowShadows, true); // preserved from balanced

  // 4. particles.preset & cameraShake.preset explicit numeric overrides (including 0)
  const pts = normalizeWebgl3dParticleSystems({ preset: 'embers', gravity: 0, turbulence: 0.2 });
  assert.equal(pts[0].gravity, 0);
  assert.equal(pts[0].turbulence, 0.2);
  assert.equal(pts[0].color, '#F97316'); // preserved from embers
  const shake = normalizeWebgl3dCameraShake({ preset: 'impact', damping: 0, ampPos: 0.5 });
  assert.equal(shake.damping, 0);
  assert.equal(shake.ampPos, 0.5);
  assert.equal(shake.freq, 14.0); // preserved from impact

  // 5. expressionTrack partial channel merge keeps unmentioned preset keys
  const expr = normalizeWebgl3dExpressionTrack({
    keys: [{ t: 0, expression: 'happy', channels: { mouth: { scaleX: 1.5 } } }],
  });
  const exOut = {
    scaleXMul: 1,
    scaleYMul: 1,
    scaleZMul: 1,
    posXAdd: 0,
    posYAdd: 0,
    rotXRadAdd: 0,
    rotYRadAdd: 0,
    rotZRadAdd: 0,
    emissiveAdd: 0,
    opacityOverride: null as number | null,
  };
  evaluateWebgl3dExpressionDelta(expr, 'mouth', 0, exOut);
  assert.ok(Math.abs(exOut.scaleXMul - 1.5) < 1e-5); // explicit override
  assert.ok(Math.abs(exOut.scaleYMul - 1.15) < 1e-5); // preserved from happy preset!
});

test('Phase 5A preflight checks stay non-blocking and validate attachTo + wordTriggers + relativeTiming parity', () => {
  const report = runBlueprintImportPreflight({
    schemaVersion: 5,
    shots: [
      {
        shotId: 's1',
        durationSec: 4,
        start: 'after:s2',
        narration: 'अब असली लक्ष्य सामने है',
        characters: [{ characterId: 'hero', x: 0.5, y: 0.8 }],
        props: [
          {
            type: 'sword',
            attachTo: { characterId: 'hero', socket: 'rightHandSocket', rotateWithLimb: true },
          },
        ],
        wordTriggers: [
          {
            atWord: { matchText: 'लक्ष्य' },
            target: 'character',
            targetId: 'hero',
            action: { gesture: 'pointing', color: '#12345678', opacity: 1.5 },
          },
        ],
      },
      {
        shotId: 's2',
        durationSec: 3,
        start: 'after:s1',
      },
    ],
  });
  assert.equal(report.blocking, false);
  assert.ok(report.findings.some((f) => f.code === 'RELATIVE_TIMING_CYCLE'));
  assert.ok(report.findings.some((f) => f.code === 'WORD_TRIGGER_INVALID_HEX'));
  assert.ok(report.findings.some((f) => f.code === 'WORD_TRIGGER_OPACITY_RANGE'));
  const contract = createCompactAiBuilderContract().optionalAddons! as Record<string, Record<string, unknown>>;
  assert.equal(contract.relativeTiming?.status, 'active');
  assert.equal(contract.wordTriggers?.status, 'active');
  assert.ok(String(contract.webgl3d.explicitOverridesRule).includes('resolveWithOverrides') === false);
  assert.ok(String(contract.webgl3d.explicitOverridesRule).includes('optional defaults'));
});

test('Phase 5B lathe Catmull-Rom smoothing (<=32 pts) and seam normal welding work deterministically', () => {
  const coarse: Array<[number, number]> = [
    [0.1, -0.5],
    [0.5, 0],
    [0.2, 0.5],
    [0.35, 0.8],
  ];
  const smoothed = resampleLathePointsCatmullRom(coarse, 999, 32);
  assert.equal(smoothed.length, 32);
  assert.ok(Math.abs(smoothed[0][0] - coarse[0][0]) < 1e-6);
  assert.ok(Math.abs(smoothed[smoothed.length - 1][1] - coarse[coarse.length - 1][1]) < 1e-6);
  assert.ok(smoothed.every(([r]) => r >= 0 && r <= 20));

  const lathePts = smoothed.map(([r, y]) => new THREE.Vector2(r, y));
  const segs = 12;
  const geom = new THREE.LatheGeometry(lathePts, segs, 0, Math.PI * 2);
  weldLatheSeamNormals(geom, lathePts.length, segs);
  const nAttr = geom.getAttribute('normal');
  const rows = lathePts.length;
  for (let r = 0; r < rows; r++) {
    const i0 = r;
    const i1 = segs * rows + r;
    assert.ok(Math.abs(nAttr.getX(i0) - nAttr.getX(i1)) < 1e-5);
    assert.ok(Math.abs(nAttr.getY(i0) - nAttr.getY(i1)) < 1e-5);
    assert.ok(Math.abs(nAttr.getZ(i0) - nAttr.getZ(i1)) < 1e-5);
  }
});

test('Phase 5B extrude path2d (M/L/Q/C/Z <=64 pts) and holes[] (<=4 cutouts) build valid geometry', () => {
  const cmds = parseSvgPath2dCommands('M -1 -1 L 1 -1 Q 1.2 0 1 1 C 0.4 1.3 -0.4 1.3 -1 1 Z');
  assert.equal(cmds.length, 5);
  assert.equal(cmds[0].type, 'M');
  assert.equal(cmds[2].type, 'Q');
  assert.equal(cmds[3].type, 'C');
  assert.equal(cmds[4].type, 'Z');

  // Relative lowercase commands & 64-point cap
  const manyPts = 'M 0 0 ' + Array.from({ length: 100 }, (_, i) => `l 0.05 ${i % 2 === 0 ? 0.05 : -0.05}`).join(' ');
  const capped = parseSvgPath2dCommands(manyPts);
  assert.equal(capped.length, WEBGL3D_MAX_EXTRUDE_PATH2D_POINTS);

  // Extrude with arch path2d + 5 holes (clamped to 4) + curveSegments clamped to 12
  const geom = buildExtrudeGeometry(THREE, {
    path2d: 'M -1 -1 L 1 -1 L 1 0.4 Q 0 1.4 -1 0.4 Z',
    holes: Array.from({ length: WEBGL3D_MAX_EXTRUDE_HOLES + 1 }, (_, idx) => {
      const cx = -0.6 + idx * 0.35;
      return `M ${cx - 0.08} -0.5 L ${cx + 0.08} -0.5 L ${cx + 0.08} -0.2 L ${cx - 0.08} -0.2 Z`;
    }),
    depth: 0.25,
    curveSegments: 99,
  });
  assert.ok(geom.getAttribute('position').count > 0);
  geom.dispose();
});

test('Phase 5B canvasMap relief enforces draft 256px cap, bump/roughness overrides, grayscale mapping, and validator checks', () => {
  // Draft caps 512px -> 256px; balanced/omitted keeps 512px
  const draftSpec = normalizeWebgl3dCanvasMap(
    {
      size: 512,
      layers: [{ kind: 'rect', w: 1, h: 1, fill: '#FFFFFF' }],
      maps: {
        bump: { scale: 0, invert: true }, // explicit 0 must win!
        roughness: { range: [0.2, 0.8], invert: false },
      },
    },
    { isDraft: true },
  );
  assert.equal(draftSpec.size, WEBGL3D_DRAFT_MAX_CANVAS_TEX_SIZE);
  assert.equal(draftSpec.bump.enabled, true);
  assert.equal(draftSpec.bump.scale, 0);
  assert.equal(draftSpec.bump.invert, true);
  assert.equal(draftSpec.roughness.enabled, true);
  assert.deepEqual(draftSpec.roughness.range, [0.2, 0.8]);

  const masterSpec = normalizeWebgl3dCanvasMap({
    size: 512,
    layers: [{ kind: 'rect', w: 1, h: 1, fill: '#FFFFFF' }],
  });
  assert.equal(masterSpec.size, 512);
  assert.equal(masterSpec.bump.enabled, false);
  assert.equal(masterSpec.roughness.enabled, false);

  // Pure grayscale luminance + roughness range + invert test
  const rgba = new Uint8ClampedArray([
    0, 0, 0, 255, // black -> minVal (or maxVal when inverted)
    255, 255, 255, 255, // white -> maxVal (or minVal when inverted)
  ]);
  const mapped = deriveGrayscaleReliefBuffer(rgba, { minVal: 0.2, maxVal: 0.8, invert: false });
  assert.equal(mapped[0], Math.round(0.2 * 255));
  assert.equal(mapped[4], Math.round(0.8 * 255));
  const inv = deriveGrayscaleReliefBuffer(rgba, { minVal: 0.2, maxVal: 0.8, invert: true });
  assert.equal(inv[0], Math.round(0.8 * 255));
  assert.equal(inv[4], Math.round(0.2 * 255));

  // Validator accepts path2d without outline warning, flags >4 holes & out-of-range relief
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      materials: [
        {
          id: 'stone',
          canvasMap: {
            size: 512,
            layers: [{ kind: 'rect', w: 1, h: 1, fill: '#808080' }],
            maps: { bump: { scale: 0.9 }, roughness: { range: [-0.2, 1.5] } },
          },
        },
      ],
      meshes: [
        {
          id: 'arch',
          geometry: 'extrude',
          path2d: 'M -1 0 L 1 0 L 1 1 L -1 1 Z',
          holes: ['M 0 0 L 0.1 0 L 0.1 0.1 Z', 'M 0 0 L 0.1 0 L 0.1 0.1 Z', 'M 0 0 L 0.1 0 L 0.1 0.1 Z', 'M 0 0 L 0.1 0 L 0.1 0.1 Z', 'M 0 0 L 0.1 0 L 0.1 0.1 Z'],
        },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
  );
  assert.ok(!diags.some((d) => d.code === 'WEBGL3D_EXTRUDE_OUTLINE'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED' && d.path.endsWith('.holes')));
  assert.ok(diags.filter((d) => d.code === 'WEBGL3D_RELIEF_RANGE').length === 2);

  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.lathePlus).includes('weldNormals'));
  assert.ok(String(contractW.extrudePath2d).includes('path2d'));
  assert.ok(String(contractW.canvasMapRelief).includes('256px'));
});

test('Phase 5C normalizeWebgl3dInstances supports explicit array, deterministic scatter, draft cap, and strict #RRGGBB', () => {
  const explicit = normalizeWebgl3dInstances([
    { p: [1, 2, 3], r: [0, 45, 0], s: 2, color: '#ffaa00' },
    { p: [4, 5, 6], s: [1, 2, 3], color: '#FFAA0080' }, // 8-digit hex rejected
    { p: [7, 8, 9], color: 'red' }, // named color rejected
  ]);
  assert.equal(explicit.length, 3);
  assert.deepEqual(explicit[0].p, [1, 2, 3]);
  assert.deepEqual(explicit[0].s, [2, 2, 2]);
  assert.equal(explicit[0].color, '#FFAA00');
  assert.equal(explicit[1].color, null);
  assert.equal(explicit[2].color, null);

  // Deterministic scatter with seed & alignY
  const sA = normalizeWebgl3dInstances({ count: 200, area: [10, 4, 10], seed: 99, minScale: 0.5, maxScale: 1.5, alignY: 0.25 });
  const sB = normalizeWebgl3dInstances({ count: 200, area: [10, 4, 10], seed: 99, minScale: 0.5, maxScale: 1.5, alignY: 0.25 });
  assert.equal(sA.length, WEBGL3D_MAX_INSTANCES_PER_MESH);
  assert.deepEqual(sA, sB);
  assert.ok(sA.every((item) => item.p[1] === 0.25 && item.s[0] >= 0.5 && item.s[0] <= 1.5));

  // Draft mode caps at 64 instances
  const sDraft = normalizeWebgl3dInstances({ count: 120, area: [6, 2, 6], seed: 7 }, { isDraft: true });
  assert.equal(sDraft.length, WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH);
  const aDraft = normalizeWebgl3dInstances(
    Array.from({ length: 100 }, (_, i) => ({ p: [i, 0, 0] as [number, number, number] })),
    { isDraft: true },
  );
  assert.equal(aDraft.length, WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH);
});

test('Phase 5C static mergeGroup eligibility and mixed indexed/non-indexed mergeGeometries normalization', () => {
  assert.equal(
    isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 'stone', geometry: 'cylinder' }),
    true,
  );
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars' }), false); // missing materialId
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', parentId: 'root' }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', kind: 'group' }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', instances: [{ p: [0, 0, 0] }] }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', keyframes: [{ t: 0 }] }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', proceduralMotion: [{ kind: 'bob' }] }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', springFollow: true }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', audioReactive: true }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', clothWave: true }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', waterShader: true }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', footLock: true }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', trail: true }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', expressionTrack: { keys: [] } }), false);
  assert.equal(isMeshEligibleForStaticMerge({ mergeGroup: 'pillars', materialId: 's', spinDegPerSec: [0, 30, 0] }), false);

  // Merge indexed BoxGeometry + non-indexed PlaneGeometry missing UV/normal
  const indexed = new THREE.BoxGeometry(1, 1, 1);
  const nonIndexed = new THREE.PlaneGeometry(2, 2).toNonIndexed();
  nonIndexed.deleteAttribute('uv');
  nonIndexed.deleteAttribute('normal');
  nonIndexed.setAttribute('extraAttr', new THREE.BufferAttribute(new Float32Array(nonIndexed.getAttribute('position').count), 1));

  const gA = normalizeGeometryAttributesForMerge(THREE, indexed, true);
  const gB = normalizeGeometryAttributesForMerge(THREE, nonIndexed, true);
  assert.equal(gA.index, null);
  assert.equal(gB.index, null);
  assert.ok(gB.getAttribute('uv'));
  assert.ok(gB.getAttribute('normal'));
  assert.equal(gB.getAttribute('extraAttr'), undefined);

  const merged = mergeGeometries([gA, gB], false);
  assert.ok(merged);
  assert.equal(
    merged!.getAttribute('position').count,
    gA.getAttribute('position').count + gB.getAttribute('position').count,
  );
  indexed.dispose();
  nonIndexed.dispose();
  gA.dispose();
  gB.dispose();
  merged!.dispose();
});

test('Phase 5C 2x2 atlas slot transforms, canvasMap normalization, validator stats, and _aiBuilderContract', () => {
  const s0 = getAtlasSlotTransform(0);
  const s1 = getAtlasSlotTransform(1);
  const s2 = getAtlasSlotTransform(2);
  const s3 = getAtlasSlotTransform(3);
  assert.deepEqual(s0, { slot: 0, pxX: 0, pxY: 0, uvOffsetX: 0, uvOffsetY: 0.5, uvRepeatX: 0.5, uvRepeatY: 0.5 });
  assert.deepEqual(s1, { slot: 1, pxX: WEBGL3D_ATLAS_TILE_SIZE, pxY: 0, uvOffsetX: 0.5, uvOffsetY: 0.5, uvRepeatX: 0.5, uvRepeatY: 0.5 });
  assert.deepEqual(s2, { slot: 2, pxX: 0, pxY: WEBGL3D_ATLAS_TILE_SIZE, uvOffsetX: 0, uvOffsetY: 0, uvRepeatX: 0.5, uvRepeatY: 0.5 });
  assert.deepEqual(s3, { slot: 3, pxX: WEBGL3D_ATLAS_TILE_SIZE, pxY: WEBGL3D_ATLAS_TILE_SIZE, uvOffsetX: 0.5, uvOffsetY: 0, uvRepeatX: 0.5, uvRepeatY: 0.5 });

  const cmap = normalizeWebgl3dCanvasMap({
    atlasId: ' decals ',
    atlasSlot: 9,
    layers: [{ kind: 'circle', cx: 0.5, cy: 0.5, r: 0.3, fill: '#FFFFFF' }],
  });
  assert.equal(cmap.atlasId, 'decals');
  assert.equal(cmap.atlasSlot, 3);

  // 4 materials sharing 1 atlasId must count as only 1 canvasMap
  const stats = createEmptyWebgl3dHealthStats();
  const diags: Webgl3dValidationDiagnostic[] = [];
  const atlasMats = [0, 1, 2, 3].map((slot) => ({
    id: `m_atlas_${slot}`,
    canvasMap: {
      atlasId: 'shared_atlas',
      atlasSlot: slot,
      layers: [{ kind: 'rect', w: 1, h: 1, fill: '#FFFFFF' }],
    },
  }));
  const tooManySiblings = Array.from({ length: WEBGL3D_MAX_MERGE_GROUP_SIZE + 1 }, (_, i) => ({
    id: `col_${i}`,
    geometry: 'cylinder',
    materialId: 'm_atlas_0',
    mergeGroup: 'colonnade',
  }));
  const instMeshes = Array.from({ length: WEBGL3D_MAX_INSTANCED_MESHES + 1 }, (_, i) => ({
    id: `inst_${i}`,
    geometry: 'box',
    materialId: 'm_atlas_1',
    instances: i === 0 ? [{ p: [0, 0, 0], color: '#12345678' }] : { count: 16, area: [4, 0, 4] },
  }));
  validateWebgl3dShotConfig(
    {
      materials: atlasMats,
      meshes: [...tooManySiblings, ...instMeshes],
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: stats },
  );
  assert.equal(stats.maxCanvasMaps, 1);
  assert.equal(stats.atlasCount, 1);
  assert.equal(stats.mergedGroupCount, 1);
  assert.equal(stats.instancedMeshCount, WEBGL3D_MAX_INSTANCED_MESHES + 1);
  assert.equal(stats.hasCapOverflow, true);
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED' && d.message.includes('mergeGroup')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED' && d.message.includes('instancedMesh')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('instances[0].color')));

  // End-to-end wordTriggerCount accumulation in validateAndAutoFixBlueprint
  const bpReport = validateAndAutoFixBlueprint({
    schemaVersion: 5,
    title: 'Phase 5C Stats Test',
    shots: [
      {
        shotId: 's1',
        durationSec: 4,
        engineLayer: 'webgl_3d',
        wordTriggers: [
          { atWord: 'boom', target: 'camera', action: { cameraPunch: 0.2 } },
          { atWord: 'spark', target: 'particles', action: { particleBurst: true } },
        ],
        webgl3d: {
          materials: [atlasMats[0], atlasMats[1]],
          meshes: [
            { id: 'a', geometry: 'box', materialId: 'm_atlas_0', mergeGroup: 'g1' },
            { id: 'b', geometry: 'box', materialId: 'm_atlas_0', mergeGroup: 'g1' },
            { id: 'c', geometry: 'sphere', materialId: 'm_atlas_1', instances: { count: 8, area: [4, 0, 4] } },
          ],
        },
      },
    ],
  });
  assert.equal(bpReport.webgl3dStats?.atlasCount, 1);
  assert.equal(bpReport.webgl3dStats?.maxCanvasMaps, 1);
  assert.equal(bpReport.webgl3dStats?.mergedGroupCount, 1);
  assert.equal(bpReport.webgl3dStats?.instancedMeshCount, 1);
  assert.equal(bpReport.webgl3dStats?.wordTriggerCount, 2);

  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.instancedMesh).includes('64 on draft'));
  assert.ok(String(contractW.staticMerge).includes('mergeGroup'));
  assert.ok(String(contractW.canvasAtlas2x2).includes('atlasSlot'));
});

test('Phase 6 tubeVariableRadius supports radiusStart/radiusEnd, radiusProfile[], clamping, and exact radial geometry', () => {
  const pairSpec = normalizeWebgl3dTubeRadiusSpec({ radius: 0.1, radiusStart: 0.4, radiusEnd: 0.05 });
  assert.equal(pairSpec.hasExplicitProfile, true);
  assert.equal(sampleTubeRadiusAtU(pairSpec.stops, 0), 0.4);
  assert.equal(sampleTubeRadiusAtU(pairSpec.stops, 1), 0.05);
  assert.ok(Math.abs(sampleTubeRadiusAtU(pairSpec.stops, 0.5) - 0.225) < 1e-6);

  // Unsorted {u,r} stops + 16-stop cap
  const profSpec = normalizeWebgl3dTubeRadiusSpec({
    radiusProfile: Array.from({ length: 24 }, (_, i) => ({ u: 1 - i / 23, r: 0.02 + i * 0.01 })),
  });
  assert.equal(profSpec.stops.length, WEBGL3D_MAX_TUBE_RADIUS_PROFILE);
  assert.ok(profSpec.stops[0].u <= profSpec.stops[profSpec.stops.length - 1].u);

  // Real straight TubeGeometry along X with swollen midpoint [0.1, 0.5, 0.05]
  const path: Array<[number, number, number]> = [[0, 0, 0], [1, 0, 0], [2, 0, 0]];
  const geom = buildTubeGeometry(THREE, {
    path,
    tubularSegments: 8,
    radialSegments: 6,
    radius: 0.2,
    radiusProfile: [0.1, 0.5, 0.05],
  });
  const pos = geom.getAttribute('position');
  const ringStride = 7; // radialSegments + 1
  const meanRingDist = (ti: number, cx: number) => {
    let sum = 0;
    for (let ri = 0; ri < 6; ri++) {
      const idx = ti * ringStride + ri;
      sum += Math.hypot(pos.getY(idx), pos.getZ(idx), pos.getX(idx) - cx);
    }
    return sum / 6;
  };
  assert.ok(Math.abs(meanRingDist(0, 0) - 0.1) < 0.02);
  assert.ok(Math.abs(meanRingDist(4, 1) - 0.5) < 0.03);
  assert.ok(Math.abs(meanRingDist(8, 2) - 0.05) < 0.02);
  geom.dispose();
});

test('Phase 6 clipPlane normalizes vectors, clamps constants/opacity, evaluates keyframes, and honors strict #RRGGBB', () => {
  const nFallback = normalizeUnitNormal([0, 0, 0], [0, -1, 0]);
  assert.deepEqual(nFallback, [0, -1, 0]);
  const nDiag = normalizeUnitNormal([3, 4, 0]);
  assert.ok(Math.abs(nDiag[0] - 0.6) < 1e-6 && Math.abs(nDiag[1] - 0.8) < 1e-6);

  const planes = normalizeWebgl3dClipPlanes(
    {
      normal: [0, 1, 0],
      constant: 999,
      helper: { visible: true, color: '#00ffaa80', opacity: 1.8, size: 12 },
      keyframes: [
        { t: 1, constant: 4, normal: [1, 0, 0] },
        { t: 0, constant: -4, normal: [0, 1, 0] },
      ],
    },
    [
      { normal: [1, 0, 0], constant: 1 },
      { normal: [0, 0, 1], constant: 2 },
    ],
    WEBGL3D_MAX_SCENE_CLIP_PLANES,
  );
  assert.equal(planes.length, WEBGL3D_MAX_SCENE_CLIP_PLANES);
  const single = normalizeWebgl3dClipPlanes(
    {
      normal: [0, 1, 0],
      constant: 999,
      helper: { visible: true, color: '#00ffaa80', opacity: 1.8, size: 12 },
      keyframes: [
        { t: 1, constant: 4, normal: [1, 0, 0] },
        { t: 0, constant: -4, normal: [0, 1, 0] },
      ],
    },
    undefined,
  )[0];
  assert.equal(single.constant, WEBGL3D_MAX_CLIP_CONSTANT);
  assert.equal(single.helper.color, '#38BDF8'); // 8-digit hex rejected
  assert.equal(single.helper.opacity, 1);
  const evalOut = { nx: 0, ny: 0, nz: 0, constant: 0 };
  evaluateWebgl3dClipPlaneInto(single, 0.5, evalOut);
  assert.ok(Math.abs(evalOut.constant) < 1e-6);
  assert.ok(Math.abs(Math.hypot(evalOut.nx, evalOut.ny, evalOut.nz) - 1) < 1e-6);
});

test('Phase 6 lazyDispose window policy, validator stats, and _aiBuilderContract entries work cleanly', () => {
  const def = normalizeWebgl3dLazyDispose(undefined);
  assert.equal(def.enabled, true);
  assert.equal(def.keepAhead, 1);
  assert.equal(def.releaseOn2d, true);

  const custom = normalizeWebgl3dLazyDispose({ keepAhead: 99, releaseOn2d: false });
  assert.equal(custom.keepAhead, 1);
  assert.equal(custom.releaseOn2d, false);

  // Simulate 100-shot sequence alternating 3D and 2D stretches
  let releasedCount = 0;
  let hasMounted = false;
  for (let i = 0; i < 100; i++) {
    const is3d = i % 10 < 2;
    if (is3d) {
      hasMounted = true;
    } else if (shouldReleaseWebgl3dOnShotTransition({ hasMountedScene: hasMounted, activeShotIs3d: false, lazyDispose: def })) {
      hasMounted = false;
      releasedCount += 1;
    }
  }
  assert.equal(releasedCount, 10);
  assert.equal(syncWebgl3dShotWindow([], 0).released, false);
  assert.equal(getWebgl3dGpuWindowStats().activeGpuSceneCount, 0);

  // Validator diagnostics & health stats
  const stats = createEmptyWebgl3dHealthStats();
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      clipPlanes: [
        { normal: [0, 0, 0], constant: 120, helper: { color: '#FFFFFF88', opacity: 2 } },
        { normal: [1, 0, 0], constant: 0 },
        { normal: [0, 1, 0], constant: 0 },
      ],
      meshes: [
        {
          id: 'leg',
          geometry: 'tube',
          path: [[0, 0, 0], [0.5, 0.2, 0], [1, 0, 0]],
          radiusStart: 9,
          radiusProfile: Array.from({ length: 18 }, () => 0.1),
        },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: stats },
  );
  assert.equal(stats.clipPlaneCount, 3);
  assert.equal(stats.variableTubeCount, 1);
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_ZERO_CLIP_NORMAL'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CLIP_RANGE'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('helper.color')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_OPACITY_RANGE' && d.path.includes('helper.opacity')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_TUBE_RADIUS_RANGE' && d.path.includes('radiusStart')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED' && d.path.includes('radiusProfile')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED' && d.path.includes('clipPlanes')));

  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.tubeVariableRadius).includes('radiusProfile'));
  assert.ok(String(contractW.clipPlane).includes('localClippingEnabled'));
  assert.ok(String(contractW.lazyDispose).includes('renderLists'));
});

test('Audit fixes: canvasMap alphaCutout/transparent:false stay opaque for transmission, legacy defaults preserved, and selectiveBloom note present', () => {
  const layer = [{ kind: 'circle' as const, x: 0.5, y: 0.5, r: 0.3, fill: '#0F766E' }];

  const legacy = normalizeWebgl3dCanvasMap({ layers: layer });
  assert.equal(legacy.transparent, true);
  assert.equal(legacy.alphaCutout, false);

  const explicitOpaque = normalizeWebgl3dCanvasMap({ transparent: false, layers: layer });
  assert.equal(explicitOpaque.transparent, false);
  assert.equal(explicitOpaque.alphaCutout, false);

  const cutout = normalizeWebgl3dCanvasMap({ alphaCutout: true, transparent: true, layers: layer });
  assert.equal(cutout.alphaCutout, true);
  assert.equal(cutout.transparent, false);

  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.selectiveBloom).includes('bloom.forceFallback: true'));
});

test('Atlas v2 fixes: normalized rect top-left x/y, pixel-valued fontSize/strokeWidth guard, and explicit opaque canvasMap flags', () => {
  const ops: Array<unknown[]> = [];
  const mockCtx = {
    save: () => ops.push(['save']),
    restore: () => ops.push(['restore']),
    translate: (x: number, y: number) => ops.push(['translate', x, y]),
    rotate: (a: number) => ops.push(['rotate', a]),
    beginPath: () => ops.push(['beginPath']),
    rect: (x: number, y: number, w: number, h: number) => ops.push(['rect', x, y, w, h]),
    roundRect: (x: number, y: number, w: number, h: number, r: number) =>
      ops.push(['roundRect', Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(w * 100) / 100, Math.round(h * 100) / 100, Math.round(r * 100) / 100]),
    clip: () => ops.push(['clip']),
    clearRect: (x: number, y: number, w: number, h: number) => ops.push(['clearRect', x, y, w, h]),
    fillRect: (x: number, y: number, w: number, h: number) => ops.push(['fillRect', x, y, w, h]),
    fill: () => ops.push(['fill']),
    stroke: () => ops.push(['stroke', mockCtx.lineWidth]),
    arc: (...a: number[]) => ops.push(['arc', ...a]),
    fillText: (t: string, x: number, y: number) => ops.push(['fillText', t, x, y, mockCtx.font, mockCtx.fillStyle]),
    strokeText: (t: string, x: number, y: number) => ops.push(['strokeText', t, x, y]),
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: '',
    lineJoin: '',
    font: '',
    textAlign: '',
    textBaseline: '',
  } as unknown as CanvasRenderingContext2D;

  // date_plate in slot 1 with top-left roundedRect (x,y,w,h,r) and pixel-unit fontSize in coordSpace: normalized
  const dateSpec = normalizeWebgl3dCanvasMap({
    atlasId: 'ghadi_atlas',
    atlasSlot: 1,
    size: 256,
    coordSpace: 'normalized',
    layers: [
      { kind: 'roundedRect', x: 0.08, y: 0.12, w: 0.84, h: 0.76, r: 0.08, fill: '#0F172A', stroke: '#F59E0B', strokeWidth: 4, opacity: 1 },
      { kind: 'text', text: 'आज की रात', x: 0.5, y: 0.35, fontSize: 28, fill: '#FFFFFF', align: 'center' },
      { kind: 'text', text: '12:05', x: 0.5, y: 0.68, fontSize: 42, fill: '#F59E0B', align: 'center' },
    ],
  });
  const slotTf = getAtlasSlotTransform(dateSpec.atlasSlot);
  assert.equal(slotTf.pxX, 256);
  assert.equal(slotTf.pxY, 0);
  renderCanvasMapToContext(mockCtx, { ...dateSpec, size: WEBGL3D_ATLAS_TILE_SIZE });

  const rrOp = ops.find((o) => o[0] === 'roundRect');
  assert.deepEqual(rrOp, ['roundRect', 20.48, 30.72, 215.04, 194.56, 20.48]);
  assert.deepEqual(ops.find((o) => o[0] === 'stroke'), ['stroke', 4]);

  const textOps = ops.filter((o) => o[0] === 'fillText');
  assert.deepEqual(textOps[0], ['fillText', 'आज की रात', 128, 89.6, 'bold 28px sans-serif', '#FFFFFF']);
  assert.deepEqual(textOps[1], ['fillText', '12:05', 128, 174.08, 'bold 42px sans-serif', '#F59E0B']);

  // Centered roundedRect (cx, cy) and normalized fontSize remain intact
  ops.length = 0;
  const centeredSpec = normalizeWebgl3dCanvasMap({
    size: 256,
    coordSpace: 'normalized',
    layers: [
      { kind: 'roundedRect', cx: 0.5, cy: 0.5, w: 0.84, h: 0.76, borderRadius: 0.08, fill: '#E2E8F0' },
      { kind: 'text', text: 'LABEL', x: 0.5, y: 0.52, fontSize: 0.14, fill: '#0F172A' },
    ],
  });
  renderCanvasMapToContext(mockCtx, centeredSpec);
  assert.deepEqual(ops.find((o) => o[0] === 'roundRect'), ['roundRect', 20.48, 30.72, 215.04, 194.56, 20.48]);
  assert.deepEqual(ops.find((o) => o[0] === 'fillText'), ['fillText', 'LABEL', 128, 133.12, 'bold 36px sans-serif', '#0F172A']);

  // Full-tile rect without x/y stays centered at (0, 0, 256, 256)
  ops.length = 0;
  renderCanvasMapToContext(mockCtx, normalizeWebgl3dCanvasMap({
    size: 256,
    layers: [{ kind: 'rect', w: 1, h: 1, fill: '#FFFFFF' }],
  }));
  assert.deepEqual(ops.find((o) => o[0] === 'rect'), ['rect', 0, 0, 256, 256]);

  // Explicit opaque canvasMap (dial behind transmission glass) compiles as pure opaque (alphaTest 0, transparent false, depthWrite true)
  const dialSpec = normalizeWebgl3dCanvasMap({
    atlasId: 'ghadi_atlas',
    atlasSlot: 0,
    backgroundColor: '#EFE3CC',
    transparent: false,
    layers: [{ kind: 'circle', cx: 0.5, cy: 0.5, r: 0.45, fill: '#EFE3CC' }],
  });
  const dialFlags = resolveWebgl3dCanvasMaterialFlags({
    hasCanvasTex: true,
    canvasSpec: dialSpec,
    materialTransparent: false,
    txTransparent: false,
    txDepthWrite: true,
  });
  assert.equal(dialFlags.isExplicitOpaqueCanvas, true);
  assert.equal(dialFlags.transparent, false);
  assert.equal(dialFlags.depthWrite, true);
  assert.equal(dialFlags.alphaTest, 0);

  // Explicit alphaCutout keeps transparent:false + depthWrite:true + alphaTest:0.05
  const cutoutFlags = resolveWebgl3dCanvasMaterialFlags({
    hasCanvasTex: true,
    canvasSpec: normalizeWebgl3dCanvasMap({ alphaCutout: true, transparent: true, layers: [{ kind: 'circle', cx: 0.5, cy: 0.5, r: 0.3, fill: '#FFFFFF' }] }),
    txTransparent: false,
    txDepthWrite: true,
  });
  assert.equal(cutoutFlags.transparent, false);
  assert.equal(cutoutFlags.depthWrite, true);
  assert.equal(cutoutFlags.alphaTest, 0.05);

  // Legacy transparent decal defaults remain unchanged
  const legacyFlags = resolveWebgl3dCanvasMaterialFlags({
    hasCanvasTex: true,
    canvasSpec: normalizeWebgl3dCanvasMap({ layers: [{ kind: 'circle', cx: 0.5, cy: 0.5, r: 0.3, fill: '#FFFFFF' }] }),
    txTransparent: false,
    txDepthWrite: true,
  });
  assert.equal(legacyFlags.isTransparentCanvasDecal, true);
  assert.equal(legacyFlags.transparent, true);
  assert.equal(legacyFlags.depthWrite, false);
  assert.equal(legacyFlags.alphaTest, 0.05);
});

test('Phase 7A camera.path clamps waypoints/coords/tension, stays seek-deterministic, clamps banking roll, and preserves strict precedence', () => {
  // Zero-change baseline when Phase 7A keys are omitted
  const baseline = normalizeWebgl3dConfig({ meshes: [{ id: 'm0', geometry: 'box' }] });
  assert.equal(baseline.cameraPath.enabled, false);
  assert.equal(baseline.cameraPath.waypoints.length, 0);
  assert.equal(baseline.cameraKeyframes.length, 0);
  assert.equal(baseline.worldAnchors.length, 0);
  assert.equal(
    resolveActiveCameraMode({
      hasCameraKeyframes: baseline.cameraKeyframes.length > 0,
      hasCameraPath: baseline.cameraPath.enabled,
      hasCameraPreset: baseline.cameraPreset.enabled,
    }),
    'static',
  );

  // Strict precedence: keyframes > path > preset > static
  assert.equal(
    resolveActiveCameraMode({ hasCameraKeyframes: true, hasCameraPath: true, hasCameraPreset: true }),
    'keyframes',
  );
  assert.equal(
    resolveActiveCameraMode({ hasCameraKeyframes: false, hasCameraPath: true, hasCameraPreset: true }),
    'path',
  );
  assert.equal(
    resolveActiveCameraMode({ hasCameraKeyframes: false, hasCameraPath: false, hasCameraPreset: true }),
    'preset',
  );
  assert.equal(
    resolveActiveCameraMode({ hasCameraKeyframes: false, hasCameraPath: false, hasCameraPreset: false }),
    'static',
  );

  // Waypoint cap (32), coord clamp (-200..200), tension clamp (0..1), duplicate drop, roll clamp (-35..35)
  const manyPts: Array<[number, number, number]> = Array.from({ length: 45 }, (_, i) => [
    i === 0 ? 999 : i === 1 ? -999 : i * 2,
    i * 0.5,
    -i * 3,
  ]);
  manyPts.splice(3, 0, [...manyPts[2]]); // duplicate should be dropped
  const normPath = normalizeWebgl3dCameraPath({
    waypoints: manyPts,
    lookAtPath: [
      [0, 1, -5],
      { x: 10, y: 2, z: -20 },
    ],
    tension: 4.5,
    rollDeg: -88,
    maxRollDeg: 90,
    bankStrength: 1.5,
    easing: 'easeInOut',
  });
  assert.equal(normPath.enabled, true);
  assert.equal(normPath.waypoints.length, WEBGL3D_MAX_CAMERA_WAYPOINTS);
  assert.equal(normPath.waypoints[0][0], WEBGL3D_CAMERA_COORD_LIMIT);
  assert.equal(normPath.waypoints[1][0], -WEBGL3D_CAMERA_COORD_LIMIT);
  assert.equal(normPath.lookAtPath.length, 2);
  assert.equal(normPath.tension, 1);
  assert.equal(normPath.rollDeg, WEBGL3D_CAMERA_ROLL_MIN);
  assert.equal(normPath.maxRollDeg, WEBGL3D_CAMERA_ROLL_MAX);

  // Single waypoint disables path cleanly
  assert.equal(normalizeWebgl3dCameraPath({ waypoints: [[0, 2, 5]] }).enabled, false);

  // Banking roll strictly clamped to [-35..35°] on hairpin turn
  const sharpLeft = evaluateCameraBankRollDeg(1, 0, 0, 1, 2.0, 60, 20);
  const sharpRight = evaluateCameraBankRollDeg(1, 0, 0, -1, 2.0, 60, -20);
  assert.ok(sharpLeft <= WEBGL3D_CAMERA_ROLL_MAX && sharpLeft >= WEBGL3D_CAMERA_ROLL_MIN);
  assert.ok(sharpRight <= WEBGL3D_CAMERA_ROLL_MAX && sharpRight >= WEBGL3D_CAMERA_ROLL_MIN);
  assert.equal(sharpLeft, WEBGL3D_CAMERA_ROLL_MAX);
  assert.equal(sharpRight, WEBGL3D_CAMERA_ROLL_MIN);

  // CatmullRomCurve3 spline forward/reverse seek determinism
  const curve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 2, 10),
      new THREE.Vector3(4, 3, 2),
      new THREE.Vector3(-2, 5, -8),
      new THREE.Vector3(0, 4, -18),
    ],
    false,
    'catmullrom',
    0.5,
  );
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const u1 = evaluateCameraPathEasing(0.35, normPath.easing, normPath.cubicBezier);
  const u2 = evaluateCameraPathEasing(0.82, normPath.easing, normPath.cubicBezier);
  curve.getPointAt(u1, pA);
  curve.getPointAt(u2, pB);
  assert.ok(pA.distanceTo(pB) > 1);
  // Seek backward to 0.35 -> bit-identical result
  curve.getPointAt(u1, pB);
  assert.equal(pA.x, pB.x);
  assert.equal(pA.y, pB.y);
  assert.equal(pA.z, pB.z);

  // cameraKeyframes[] normalization + forward/reverse seek determinism + roll clamp
  const kfs = normalizeWebgl3dCameraKeyframes([
    { t: 1, position: [0, 6, -10], target: [0, 1, -20], fov: 35, rollDeg: 75 },
    { t: 0, position: [0, 2, 8], target: [0, 0, 0], fov: 55, rollDeg: -60 },
  ]);
  assert.equal(kfs[0].t, 0);
  assert.equal(kfs[0].rollDeg, WEBGL3D_CAMERA_ROLL_MIN);
  assert.equal(kfs[1].rollDeg, WEBGL3D_CAMERA_ROLL_MAX);
  const outA: Webgl3dCameraPathEvalOut = {
    posX: 0, posY: 0, posZ: 0, targetX: 0, targetY: 0, targetZ: 0, rollDeg: 0, fov: 45, hasFov: false,
  };
  evaluateWebgl3dCameraKeyframesInto(kfs, 0.5, [0, 2.4, 7.5], [0, 0.4, 0], 45, outA);
  const snap = { ...outA };
  evaluateWebgl3dCameraKeyframesInto(kfs, 0.9, [0, 2.4, 7.5], [0, 0.4, 0], 45, outA);
  assert.notEqual(outA.posZ, snap.posZ);
  evaluateWebgl3dCameraKeyframesInto(kfs, 0.5, [0, 2.4, 7.5], [0, 0.4, 0], 45, outA);
  assert.deepEqual(outA, snap);
  assert.ok(Math.abs(outA.fov - 45) < 1e-5);
  assert.equal(outA.hasFov, true);

  // Config accepts camera.path / camera.lookAtPath / camera.keyframes cleanly
  const fromNested = normalizeWebgl3dConfig({
    camera: {
      path: { waypoints: [[0, 1, 5], [0, 2, -5]], tension: 0.4 },
      lookAtPath: [[0, 0, 0], [0, 1, -10]],
      keyframes: [{ t: 0, position: [0, 1, 5] }, { t: 1, position: [0, 2, -5] }],
    },
  });
  assert.equal(fromNested.cameraPath.enabled, true);
  assert.equal(fromNested.cameraPath.lookAtPath.length, 2);
  assert.equal(fromNested.cameraKeyframes.length, 2);
});

test('Phase 7A worldAnchors enforce cap/hex6/opacity, project via PerspectiveCamera, fade behind camera, clamp safe zone, resolve meshId+offset, and sync atWord opacity', () => {
  // Cap at 12 + strict #RRGGBB hex + numeric opacity 0..1
  const rawAnchors = Array.from({ length: WEBGL3D_MAX_WORLD_ANCHORS + 5 }, (_, i) => ({
    id: `pin_${i}`,
    label: `Stop ${i}`,
    meshId: i === 0 ? 'temple_root' : undefined,
    offset: i === 0 ? [0, 2.5, 0] as [number, number, number] : undefined,
    position: [0, 0, -5] as [number, number, number],
    atWord: i === 0 ? 'Kedarnath' : undefined,
    pinColor: i === 0 ? '#12345678' : '#38bdf8',
    bgColor: '#0f172a',
    textColor: '#f8fafc',
    opacity: i === 0 ? 1.8 : 0.9,
  }));
  const anchors = normalizeWebgl3dWorldAnchors(rawAnchors);
  assert.equal(anchors.length, WEBGL3D_MAX_WORLD_ANCHORS);
  assert.equal(anchors[0].pinColor, '#F59E0B'); // fallback on invalid 8-digit hex
  assert.equal(anchors[0].opacity, 1);
  assert.equal(anchors[0].meshId, 'temple_root');
  assert.deepEqual(anchors[0].offset, [0, 2.5, 0]);
  assert.equal(anchors[0].atWord, 'Kedarnath');
  assert.equal(anchors[1].pinColor, '#38BDF8');

  // Real THREE.PerspectiveCamera projection
  const cam = new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 100);
  cam.position.set(0, 2, 10);
  cam.lookAt(0, 2, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const out: ProjectedWorldAnchor = {
    id: '', label: '', sublabel: '', x: 0, y: 0, ndcZ: 0, visible: false, opacity: 0, clamped: false,
    pinColor: '#F59E0B', bgColor: '#0F172A', textColor: '#F8FAFC', leaderLenPx: 44,
  };

  // Center target via meshId + offset
  const parentGrp = new THREE.Group();
  parentGrp.position.set(0, -0.5, 0);
  const worldPos = new THREE.Vector3();
  parentGrp.updateMatrixWorld(true);
  parentGrp.getWorldPosition(worldPos);
  worldPos.x += anchors[0].offset[0];
  worldPos.y += anchors[0].offset[1];
  worldPos.z += anchors[0].offset[2];
  assert.equal(worldPos.y, 2); // -0.5 + 2.5 === 2 -> exact camera center!
  worldPos.project(cam);
  projectWorldAnchorNdcToScreenInto(worldPos.x, worldPos.y, worldPos.z, anchors[0], 1, out);
  assert.equal(out.visible, true);
  assert.ok(Math.abs(out.x - 0.5) < 1e-4);
  assert.ok(Math.abs(out.y - 0.5) < 1e-4);
  assert.equal(out.clamped, false);

  // atWord opacity sync: word not yet spoken (0) hides pin; mid fade (0.4) multiplies opacity
  projectWorldAnchorNdcToScreenInto(worldPos.x, worldPos.y, worldPos.z, anchors[0], 0, out);
  assert.equal(out.visible, false);
  assert.equal(out.opacity, 0);
  projectWorldAnchorNdcToScreenInto(worldPos.x, worldPos.y, worldPos.z, anchors[0], 0.4, out);
  assert.equal(out.visible, true);
  assert.ok(Math.abs(out.opacity - 0.4) < 1e-5);

  // Behind camera (ndc.z > 1) fades completely out
  const behindPos = new THREE.Vector3(0, 2, 20).project(cam);
  assert.ok(behindPos.z > 1 || behindPos.z < -1);
  projectWorldAnchorNdcToScreenInto(behindPos.x, behindPos.y, behindPos.z, anchors[0], 1, out);
  assert.equal(out.visible, false);
  assert.equal(out.opacity, 0);

  // Near far-plane soft fade (ndcZ in 0.998..1.0); normal mid-range depth (0.98) stays 100% opaque
  projectWorldAnchorNdcToScreenInto(0, 0, 0.98, anchors[0], 1, out);
  assert.equal(out.visible, true);
  assert.equal(out.opacity, 1);
  projectWorldAnchorNdcToScreenInto(0, 0, 0.999, anchors[0], 1, out);
  assert.equal(out.visible, true);
  assert.ok(out.opacity > 0.45 && out.opacity < 0.55);

  // Off-screen point in front of camera clamps to canonical safe zone (x: 0.15..0.85, y: 0.18..0.76)
  const edgePos = new THREE.Vector3(20, 20, 0).project(cam);
  projectWorldAnchorNdcToScreenInto(edgePos.x, edgePos.y, edgePos.z, anchors[0], 1, out);
  assert.equal(out.clamped, true);
  assert.ok(out.x >= WEBGL3D_SAFE_ZONE_X_MIN && out.x <= WEBGL3D_SAFE_ZONE_X_MAX);
  assert.ok(out.y >= WEBGL3D_SAFE_ZONE_Y_MIN && out.y <= WEBGL3D_SAFE_ZONE_Y_MAX);
});

test('Phase 7B terrain enforces seed determinism, river carvePath lowering, quality segment caps, and strict #RRGGBB elevation stops', () => {
  // Quality segment caps: draft <= 32, balanced <= 48, master <= 64
  assert.equal(normalizeWebgl3dTerrainSpec({ segments: 120 }, 'draft').segments, WEBGL3D_TERRAIN_SEG_DRAFT);
  assert.equal(normalizeWebgl3dTerrainSpec({ segments: 120 }, 'balanced').segments, WEBGL3D_TERRAIN_SEG_BALANCED);
  assert.equal(normalizeWebgl3dTerrainSpec({ segments: 120 }, 'master').segments, WEBGL3D_TERRAIN_SEG_MASTER);

  // Seed determinism (no elevationColors -> colors is null so vertexColors stays off)
  const specA = normalizeWebgl3dTerrainSpec({ width: 32, depth: 32, segments: 24, seed: 77, heightScale: 6 }, 'master');
  const specB = normalizeWebgl3dTerrainSpec({ width: 32, depth: 32, segments: 24, seed: 77, heightScale: 6 }, 'master');
  const specC = normalizeWebgl3dTerrainSpec({ width: 32, depth: 32, segments: 24, seed: 99, heightScale: 6 }, 'master');
  const bufA = buildTerrainHeightmapBuffers(specA);
  const bufB = buildTerrainHeightmapBuffers(specB);
  const bufC = buildTerrainHeightmapBuffers(specC);
  assert.equal(bufA.colors, null);
  assert.deepEqual(bufA.positions, bufB.positions);
  assert.notDeepEqual(bufA.positions, bufC.positions);

  // River carvePath lowers vertex Y along the centerline while leaving distant ridges untouched
  const carvedSpec = normalizeWebgl3dTerrainSpec({
    width: 32,
    depth: 32,
    segments: 24,
    seed: 77,
    heightScale: 6,
    carvePath: [
      {
        path: [
          [0, -16],
          [0, 16],
        ],
        width: 4,
        depth: 3.5,
        bankFalloff: 3,
      },
    ],
  }, 'master');
  const carvedBuf = buildTerrainHeightmapBuffers(carvedSpec);
  const cols = carvedSpec.segments + 1;
  const centerIdx = 12 * cols + 12; // x === 0, z === 0 (right on river centerline)
  const farEdgeIdx = 12 * cols + 0; // x === -16 (far outside river + bankFalloff)
  assert.ok(Math.abs((bufA.positions[centerIdx * 3 + 1] - carvedBuf.positions[centerIdx * 3 + 1]) - 3.5) < 1e-4);
  assert.ok(Math.abs(bufA.positions[farEdgeIdx * 3 + 1] - carvedBuf.positions[farEdgeIdx * 3 + 1]) < 1e-5);

  // Elevation color stops: strict #RRGGBB accepted, malformed hex8/hex3 dropped
  const coloredSpec = normalizeWebgl3dTerrainSpec({
    width: 24,
    depth: 24,
    segments: 16,
    seed: 12,
    elevationColors: [
      { t: 0, color: '#1d4ed8' },
      { t: 0.5, color: '#12345678' }, // invalid hex8 dropped
      { t: 0.7, color: '#fff' }, // invalid hex3 dropped
      { t: 1, color: '#f8fafc' },
    ],
  }, 'draft');
  assert.equal(coloredSpec.elevationColors.length, 2);
  assert.equal(coloredSpec.elevationColors[0].color, '#1D4ED8');
  assert.equal(coloredSpec.elevationColors[1].color, '#F8FAFC');
  const coloredBuf = buildTerrainHeightmapBuffers(coloredSpec);
  assert.ok(coloredBuf.colors instanceof Float32Array);
  assert.equal(coloredBuf.colors.length, (coloredSpec.segments + 1) * (coloredSpec.segments + 1) * 3);

  // Real THREE.BufferGeometry vertex normals are finite
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(coloredBuf.positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(coloredBuf.uvs, 2));
  geom.setAttribute('color', new THREE.BufferAttribute(coloredBuf.colors, 3));
  geom.setIndex(new THREE.BufferAttribute(coloredBuf.indices, 1));
  geom.computeVertexNormals();
  const nAttr = geom.getAttribute('normal');
  for (let i = 0; i < nAttr.count; i++) {
    assert.ok(Number.isFinite(nAttr.getX(i)) && Number.isFinite(nAttr.getY(i)) && Number.isFinite(nAttr.getZ(i)));
  }
  geom.dispose();
});

test('Phase 7B ribbonPath enforces segment caps, non-NaN unit normals/UVs, waterShader opacity, validator stats, and contract docs', () => {
  // Quality segment caps: draft <= 32, balanced <= 48, master <= 64
  assert.equal(normalizeWebgl3dRibbonPathSpec({ segments: 120 }, 'draft').segments, WEBGL3D_RIBBON_SEG_DRAFT);
  assert.equal(normalizeWebgl3dRibbonPathSpec({ segments: 120 }, 'balanced').segments, WEBGL3D_RIBBON_SEG_BALANCED);
  assert.equal(normalizeWebgl3dRibbonPathSpec({ segments: 120 }, 'master').segments, WEBGL3D_RIBBON_SEG_MASTER);

  // Spline bank-aligned strip via normalizeWebgl3dTubePath + CatmullRomCurve3
  const normPts = normalizeWebgl3dTubePath([
    [-4, 0, 12],
    [2, 0.5, 4],
    [-1, 1.0, -4],
    [0, 1.2, -12],
  ]);
  const rSpec = normalizeWebgl3dRibbonPathSpec({ width: 3.0, segments: 24, bankOffset: 0.5, yOffset: 0.2, uvFlowScale: 4.0 }, 'balanced');
  const curve = new THREE.CatmullRomCurve3(normPts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const sampledPts: Array<[number, number, number]> = [];
  const sampledTans: Array<[number, number, number]> = [];
  const tmpP = new THREE.Vector3();
  const tmpT = new THREE.Vector3();
  for (let i = 0; i <= rSpec.segments; i++) {
    const u = i / rSpec.segments;
    curve.getPointAt(u, tmpP);
    curve.getTangentAt(u, tmpT);
    sampledPts.push([tmpP.x, tmpP.y, tmpP.z]);
    sampledTans.push([tmpT.x, tmpT.y, tmpT.z]);
  }
  const rBuf = buildRibbonPathStripBuffers(sampledPts, sampledTans, rSpec);
  assert.equal(rBuf.positions.length, (rSpec.segments + 1) * 2 * 3);
  assert.equal(rBuf.normals.length, rBuf.positions.length);
  assert.equal(rBuf.uvs.length, (rSpec.segments + 1) * 2 * 2);

  // Every normal is finite, unit-length, and upward (+Y); U increases monotonically from 0..uvFlowScale
  let prevU = -1;
  for (let i = 0; i < rSpec.segments + 1; i++) {
    const li = i * 2;
    const nx = rBuf.normals[li * 3];
    const ny = rBuf.normals[li * 3 + 1];
    const nz = rBuf.normals[li * 3 + 2];
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Number.isFinite(len) && Math.abs(len - 1) < 1e-4);
    assert.ok(ny >= 0);
    const u = rBuf.uvs[li * 2];
    assert.ok(Number.isFinite(u) && u >= prevU - 1e-6);
    assert.equal(rBuf.uvs[li * 2 + 1], 0);
    assert.equal(rBuf.uvs[(li + 1) * 2 + 1], 1);
    prevU = u;
  }
  assert.ok(Math.abs(prevU - 4.0) < 1e-4);

  // Vertical-tangent degeneracy guard produces zero NaNs
  const vertBuf = buildRibbonPathStripBuffers(
    [[0, 0, 0], [0, 5, 0]],
    [[0, 1, 0], [0, 1, 0]],
    rSpec,
  );
  for (let i = 0; i < vertBuf.normals.length; i++) {
    assert.ok(Number.isFinite(vertBuf.normals[i]));
  }

  // waterShader flag + opacity validation on ribbonPath
  const diags: Webgl3dValidationDiagnostic[] = [];
  const acc = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      worldAnchors: [
        { id: 'wa1', label: 'Gaurikund', position: [0, 1, 0], pinColor: '#F59E0B', opacity: 0.9 },
        { id: 'wa2', label: 'Kedarnath', position: [0, 3, -10], pinColor: '#12345678', opacity: 1.5 },
      ],
      meshes: [
        {
          id: 'valley',
          geometry: 'terrain',
          elevationColors: [
            { t: 0, color: '#1E293B' },
            { t: 1, color: '#12345678' },
          ],
        },
        {
          id: 'river',
          geometry: 'ribbonPath',
          path: normPts,
          waterShader: { enabled: true, opacity: 0.82, speed: 1.8, baseColor: '#0EA5E9' },
        },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: acc },
  );
  assert.equal(acc.terrainCount, 1);
  assert.equal(acc.ribbonCount, 1);
  assert.equal(acc.worldAnchorCount, 2);
  assert.equal(acc.maxWaterShaders, 1);
  assert.ok(diags.some((d) => d.path.includes('elevationColors[1].color') && d.code === 'WEBGL3D_INVALID_HEX6'));
  assert.ok(diags.some((d) => d.path.includes('worldAnchors[1].pinColor') && d.code === 'WEBGL3D_INVALID_HEX6'));
  assert.ok(diags.some((d) => d.path.includes('worldAnchors[1].opacity') && d.code === 'WEBGL3D_OPACITY_RANGE'));
  assert.ok(!diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_GEOMETRY'));

  // _aiBuilderContract docs include terrain, ribbonPath, cameraPath, and worldAnchors
  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.terrain).includes('carvePath'));
  assert.ok(String(contractW.ribbonPath).includes('waterShader'));
  assert.ok(String(contractW.cameraPath).includes('CatmullRomCurve3'));
  assert.ok(String(contractW.worldAnchors).includes('atWord'));
});

test('Phase 7C instances.motion enforces 64/96/128 caps, seek determinism at 12.4s, and zero-cost static skip', () => {
  // 1. Quality-aware instance caps across draft / balanced / master
  assert.equal(resolveWebgl3dInstanceCap({ isDraft: true }), WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH);
  assert.equal(resolveWebgl3dInstanceCap({ qualityMode: 'draft' }), 64);
  assert.equal(resolveWebgl3dInstanceCap({ qualityMode: 'balanced' }), WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH);
  assert.equal(WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH, 96);
  assert.equal(resolveWebgl3dInstanceCap({ qualityMode: 'master' }), WEBGL3D_MAX_INSTANCES_PER_MESH);
  assert.equal(WEBGL3D_MAX_INSTANCES_PER_MESH, 128);

  const bigScatter = { count: 200, area: [30, 0, 30] as [number, number, number], seed: 19, motion: { mode: 'bob', bobAmp: 0.3 } };
  assert.equal(normalizeWebgl3dInstances(bigScatter, { isDraft: true }).length, 64);
  assert.equal(normalizeWebgl3dInstances(bigScatter, { qualityMode: 'balanced' }).length, 96);
  assert.equal(normalizeWebgl3dInstances(bigScatter, { qualityMode: 'master' }).length, 128);

  // { items, motion } form works identically and enforces cap
  const itemsInput = {
    items: Array.from({ length: 110 }, (_, idx) => ({ p: [idx * 0.2, 0, -idx * 0.1] as [number, number, number] })),
    motion: { mode: 'spin', spinDegPerSec: [0, 45, 0] },
  };
  assert.equal(normalizeWebgl3dInstances(itemsInput, { qualityMode: 'balanced' }).length, 96);
  assert.equal(normalizeWebgl3dInstances(itemsInput, { qualityMode: 'master' }).length, 110);

  // 2. Real THREE.InstancedMesh pathFollow + bob/sway/spin seek determinism at globalSec = 12.4
  const instSpec = normalizeWebgl3dInstances(
    [
      { p: [0, 1, 0], r: [0, 0, 0], s: 1 },
      { p: [2, 1.5, -2], r: [0, 30, 0], s: 0.8 },
      { p: [-2, 0.8, 1], r: [0, -20, 0], s: 1.2 },
    ],
    { qualityMode: 'master' },
  );
  const motionSpec = normalizeWebgl3dInstanceMotion({
    mode: 'pathFollow',
    path: [
      [-6, 1, 6],
      [0, 2.5, 0],
      [6, 1.5, -6],
    ],
    pathSpeed: 0.12,
    closed: false,
    alignToTangent: true,
    bobAmp: 0.35,
    bobFreq: 1.6,
    swayDeg: 10,
    swayFreq: 1.1,
    spinDegPerSec: [0, 30, 0],
    seed: 91,
  });
  assert.equal(motionSpec.enabled, true);

  const boxGeom = new THREE.BoxGeometry(0.4, 0.2, 0.6);
  const basicMat = new THREE.MeshBasicMaterial({ color: '#F59E0B' });
  const animMesh = new THREE.InstancedMesh(boxGeom, basicMat, instSpec.length);
  const staticMesh = new THREE.InstancedMesh(boxGeom, basicMat, instSpec.length);
  const entry = buildAnimatedInstancedMeshEntry(THREE, animMesh, instSpec, motionSpec);
  const scratch = createInstanceMotionScratch(THREE);

  const initialStaticVer = staticMesh.instanceMatrix.version;
  const verBefore = animMesh.instanceMatrix.version;

  // Evaluate at 12.4s, then scramble to 3.7s, then seek back to 12.4s
  updateAnimatedInstancedMeshesInPlace([entry], 12.4, 0.5, scratch);
  const snapA = Float32Array.from(animMesh.instanceMatrix.array);
  assert.ok(animMesh.instanceMatrix.version > verBefore, 'Animated InstancedMesh must bump instanceMatrix.version');
  assert.equal(staticMesh.instanceMatrix.version, initialStaticVer, 'Static InstancedMesh must remain untouched');

  updateAnimatedInstancedMeshesInPlace([entry], 3.7, 0.15, scratch);
  const snapMid = Float32Array.from(animMesh.instanceMatrix.array);
  let moved = false;
  for (let i = 0; i < snapA.length; i++) {
    if (Math.abs(snapA[i] - snapMid[i]) > 1e-4) {
      moved = true;
      break;
    }
  }
  assert.ok(moved, 'Animated instances should move across different globalSec timestamps');

  updateAnimatedInstancedMeshesInPlace([entry], 12.4, 0.5, scratch);
  for (let i = 0; i < snapA.length; i++) {
    assert.ok(Math.abs(animMesh.instanceMatrix.array[i] - snapA[i]) < 1e-5, 'Seeking back to 12.4s must be deterministic');
  }

  // Disabled motion / glide wrapping also work cleanly
  const glideMotion = normalizeWebgl3dInstanceMotion({ mode: 'glide', glideSpeed: 2.0, glideAxis: 'z', glideRange: 10 });
  assert.equal(glideMotion.enabled, true);
  assert.equal(normalizeWebgl3dInstanceMotion({ enabled: false, mode: 'bob' }).enabled, false);

  boxGeom.dispose();
  basicMat.dispose();
});

test('Phase 7C sharedWorld reuse, lazyDispose release, camera.far/cullDistance, validator, contract, and opt-in baseline', () => {
  // 1. sharedWorldKey matches across shots with different camera / deltaMeshes / lightOverrides
  const baseWorldRaw = {
    sharedWorld: { id: 'kedarnath_valley', reuse: true },
    mood: 'golden_hour',
    backgroundColor: '#0F172A',
    camera: { position: [0, 3, 12], target: [0, 1, 0], far: 300 },
    meshes: [{ id: 'valley', geometry: 'terrain', material: { color: '#334155' } }],
    deltaMeshes: [{ id: 'flag_a', geometry: 'plane', position: [0, 1, 0], cullDistance: 40 }],
    lightOverrides: [{ index: 0, intensity: 1.4, color: '#FDE68A' }],
  };
  const followShotSameWorld = {
    sharedWorld: { id: 'kedarnath_valley', reuse: true },
    mood: 'golden_hour',
    backgroundColor: '#0F172A',
    camera: { position: [4, 5, -6], target: [0, 2, -14], far: 360 },
    meshes: [{ id: 'valley', geometry: 'terrain', material: { color: '#334155' } }],
    deltaMeshes: [{ id: 'diya_b', geometry: 'sphere', position: [1, 0.5, -8] }],
    lightOverrides: [{ index: 0, intensity: 2.1, color: '#F59E0B' }],
  };
  const followOmittingBase = {
    sharedWorld: { id: 'kedarnath_valley', reuse: true },
    camera: { position: [2, 6, -18], target: [0, 2, -26] },
    deltaMeshes: [{ id: 'shrine_sign', geometry: 'box', position: [0, 2, -20] }],
  };

  const normBase = normalizeWebgl3dSharedWorld(baseWorldRaw.sharedWorld, baseWorldRaw.lightOverrides);
  const normFollow = normalizeWebgl3dSharedWorld(followShotSameWorld.sharedWorld, followShotSameWorld.lightOverrides);
  const normOmit = normalizeWebgl3dSharedWorld(followOmittingBase.sharedWorld);

  const keyA = computeSharedWorldKey(baseWorldRaw, normBase, 540, 960, false);
  const keyB = computeSharedWorldKey(followShotSameWorld, normFollow, 540, 960, false);
  const keyC = computeSharedWorldKey(followOmittingBase, normOmit, 540, 960, false);
  assert.ok(keyA.length > 0);
  assert.equal(keyA, keyB, 'Shot-local camera/deltaMeshes/lightOverrides must produce identical worldKey');

  assert.equal(
    canReuseMountedSharedWorld({
      hasMountedScene: true,
      activeWorldId: 'kedarnath_valley',
      activeWorldKey: keyA,
      nextSharedWorld: normFollow,
      nextWorldKey: keyB,
      nextHasBaseGeometry: true,
    }),
    true,
  );
  assert.equal(
    canReuseMountedSharedWorld({
      hasMountedScene: true,
      activeWorldId: 'kedarnath_valley',
      activeWorldKey: keyA,
      nextSharedWorld: normOmit,
      nextWorldKey: keyC,
      nextHasBaseGeometry: false,
    }),
    true,
    'Follow-up shot omitting base meshes/materials with matching sharedWorld.id must reuse mounted world',
  );

  // Different worldId or reuse:false must trigger rebuild + lazyDispose release
  const otherWorld = normalizeWebgl3dSharedWorld({ id: 'linchauli_ridge', reuse: true });
  assert.equal(
    shouldReleaseWebgl3dOnShotTransition({
      hasMountedScene: true,
      activeShotIs3d: true,
      lazyDispose: normalizeWebgl3dLazyDispose(true),
      activeWorldId: 'kedarnath_valley',
      nextWorldId: 'kedarnath_valley',
      nextWorldReuse: true,
    }),
    false,
    'Matching sharedWorld id + reuse:true keeps mounted world alive across shots',
  );
  assert.equal(
    shouldReleaseWebgl3dOnShotTransition({
      hasMountedScene: true,
      activeShotIs3d: true,
      lazyDispose: normalizeWebgl3dLazyDispose(true),
      activeWorldId: 'kedarnath_valley',
      nextWorldId: otherWorld.id,
      nextWorldReuse: true,
    }),
    true,
    'Switching to a different worldId releases previous world cleanly when lazyDispose is enabled',
  );
  assert.equal(
    shouldReleaseWebgl3dOnShotTransition({
      hasMountedScene: true,
      activeShotIs3d: false,
      lazyDispose: normalizeWebgl3dLazyDispose({ releaseOn2d: true }),
      activeWorldId: 'kedarnath_valley',
      nextWorldId: '',
      nextWorldReuse: false,
    }),
    true,
    'Transitioning from sharedWorld 3D shot to 2D releases GPU scene cleanly',
  );

  // 2. camera.far (20..400, default 250) + zero-alloc cullDistance visibility evaluation
  assert.equal(normalizeWebgl3dCameraFar(undefined), WEBGL3D_CAMERA_FAR_DEFAULT);
  assert.equal(WEBGL3D_CAMERA_FAR_DEFAULT, 250);
  assert.equal(normalizeWebgl3dCameraFar({ far: 5 }), WEBGL3D_CAMERA_FAR_MIN);
  assert.equal(normalizeWebgl3dCameraFar({ far: 999 }), WEBGL3D_CAMERA_FAR_MAX);
  assert.equal(normalizeWebgl3dCameraFar({ far: 320 }), 320);

  assert.equal(normalizeWebgl3dCullDistance(undefined), null);
  assert.equal(normalizeWebgl3dCullDistance(0), null);
  assert.equal(normalizeWebgl3dCullDistance(0.2), WEBGL3D_CULL_DIST_MIN);
  assert.equal(normalizeWebgl3dCullDistance(900), WEBGL3D_CULL_DIST_MAX);

  const grpNear = new THREE.Group();
  grpNear.position.set(0, 0, -10);
  const grpFar = new THREE.Group();
  grpFar.position.set(0, 0, -80);
  grpNear.updateMatrixWorld(true);
  grpFar.updateMatrixWorld(true);
  const camPos = new THREE.Vector3(0, 2, 0);
  const scratchW = new THREE.Vector3();
  const cullNodes = [
    { object: grpNear, cullDistSq: 25 * 25 },
    { object: grpFar, cullDistSq: 25 * 25 },
  ];
  evaluateCullDistancesInPlace(camPos, cullNodes, scratchW);
  assert.equal(grpNear.visible, true);
  assert.equal(grpFar.visible, false);

  camPos.set(0, 2, -75);
  evaluateCullDistancesInPlace(camPos, cullNodes, scratchW);
  assert.equal(grpNear.visible, false);
  assert.equal(grpFar.visible, true);

  // 3. Validator diagnostics + health stats + deltaMeshes cap
  const diags: Webgl3dValidationDiagnostic[] = [];
  const acc = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      quality: 'balanced',
      sharedWorld: { id: 'kedarnath_valley', reuse: true },
      camera: { far: 900 },
      lightOverrides: [{ index: 0, color: '#12345678' }],
      deltaMeshes: Array.from({ length: 18 }, (_, idx) => ({
        id: `dm_${idx}`,
        geometry: 'box',
        cullDistance: idx === 0 ? 900 : 30,
      })),
      meshes: [
        {
          id: 'birds',
          geometry: 'cone',
          cullDistance: 850,
          instances: {
            count: 110, // > 96 balanced cap
            area: [20, 4, 20],
            motion: { mode: 'pathFollow', path: [[-5, 2, 0], [5, 3, -5]] },
          },
        },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: acc },
  );
  assert.equal(acc.sharedWorldCount, 1);
  assert.equal(acc.animatedInstancedCount, 1);
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAMERA_FAR_RANGE'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CULL_DIST_RANGE'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('lightOverrides')));
  assert.ok(diags.filter((d) => d.code === 'WEBGL3D_CAP_EXCEEDED').length >= 2); // deltaMeshes > 16 & count > 96

  // 4. _aiBuilderContract docs + 100% opt-in baseline
  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.instanceMotion).includes('pathFollow'));
  assert.ok(String(contractW.sharedWorld).includes('deltaMeshes'));
  assert.ok(String(contractW.cameraFarCull).includes('cullDistance'));

  const baselineCfg = normalizeWebgl3dConfig({ meshes: [{ id: 'cube', geometry: 'box' }] });
  assert.equal(baselineCfg.cameraFar, 250);
  assert.equal(baselineCfg.sharedWorld.enabled, false);
  assert.equal(baselineCfg.deltaMeshes.length, 0);
  assert.equal(WEBGL3D_MAX_DELTA_MESHES, 16);
  assert.equal(WEBGL3D_MAX_LIGHT_OVERRIDES, 6);
});

test('Phase 7C runtime sharedWorld reuse keeps shot_1 reuse:false meshes alive when shot_2 passes reuse:true with omitted/empty meshes and disposes on new worldId or 2D', () => {
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);

  const shot1 = {
    shotId: 'shot_1',
    engineLayer: 'webgl_3d',
    webgl3d: {
      lazyDispose: true,
      sharedWorld: { id: 'valley', reuse: false },
      backgroundColor: '#0F172A',
      camera: {
        position: [0, 4, 14],
        target: [0, 1, 0],
        far: 280,
      },
      lights: [
        { type: 'directional', color: '#FFFFFF', intensity: 1.5, position: [5, 10, 5] },
      ],
      materials: [
        { id: 'rock', color: '#475569' },
      ],
      meshes: [
        { id: 'valley_floor', geometry: 'plane', rotationDeg: [-90, 0, 0], scale: [20, 20, 1], materialId: 'rock' },
        { id: 'temple_spire', geometry: 'cone', position: [0, 2, -6], material: { color: '#F59E0B' } },
      ],
    },
  };

  // shot_2 omits `meshes` completely and defines a new camera.path + lookAtPath + deltaMeshes + lightOverrides + clipPlanes
  const shot2OmittedMeshes = {
    shotId: 'shot_2',
    engineLayer: 'webgl_3d',
    webgl3d: {
      lazyDispose: true,
      sharedWorld: { id: 'valley', reuse: true },
      camera: {
        far: 340,
        path: {
          waypoints: [
            [0, 5, 12],
            [3, 4, 2],
            [0, 3, -8],
          ],
          lookAtPath: [
            [0, 1, 0],
            [0, 2, -6],
          ],
        },
      },
      lightOverrides: [{ index: 0, intensity: 2.2, color: '#FDE68A' }],
      clipPlanes: [{ normal: [0, -1, 0], constant: 5 }],
      deltaMeshes: [{ id: 'prayer_flag', geometry: 'box', position: [2, 1.5, -2] }],
    },
  };

  // shot_2b explicitly passes `meshes: []`
  const shot2bEmptyMeshes = {
    shotId: 'shot_2b',
    engineLayer: 'webgl_3d',
    webgl3d: {
      lazyDispose: true,
      sharedWorld: { id: 'valley', reuse: true },
      materials: [{ id: 'rock', color: '#475569' }],
      meshes: [],
      camera: {
        path: {
          waypoints: [
            [-2, 4, 6],
            [0, 3, -4],
          ],
        },
      },
    },
  };

  // shot_3 switches to a different sharedWorld id
  const shot3NewWorld = {
    shotId: 'shot_3',
    engineLayer: 'webgl_3d',
    webgl3d: {
      lazyDispose: true,
      sharedWorld: { id: 'linchauli', reuse: false },
      meshes: [{ id: 'ridge_peak', geometry: 'cone', position: [0, 2, 0] }],
    },
  };

  const shot4TwoD = {
    shotId: 'shot_4',
    engineLayer: '2d',
    sceneType: 'custom',
  };

  const timeline = [shot1, shot2OmittedMeshes, shot2bEmptyMeshes, shot3NewWorld, shot4TwoD];

  // 1. Mount shot_1 (reuse: false) and confirm syncWindow while staying on shot_1 does not self-dispose
  assert.equal(harness.syncWindow(timeline, 0).released, false);
  const res1 = harness.stepShot(shot1);
  assert.equal(res1.rebuilt, true);
  assert.equal(res1.reused, false);
  assert.equal(harness.getStats().activeWorldId, 'valley');
  assert.equal(harness.getStats().sceneRebuildCount, 1);
  assert.equal(harness.getStats().worldReuseCount, 0);
  const valleyFloorGroup = harness.state.meshIdToPivotGroup.get('valley_floor');
  const templeSpireGroup = harness.state.meshIdToPivotGroup.get('temple_spire');
  assert.ok(valleyFloorGroup && templeSpireGroup, 'shot_1 meshes must be mounted in scene');
  assert.equal(harness.syncWindow(timeline, 0).released, false, 'Re-syncing same shot_1 must keep world mounted');

  // 2. Advance to shot_2 (reuse: true, meshes omitted): must reuse shot_1's mounted GPU world
  assert.equal(harness.syncWindow(timeline, 1).released, false);
  const res2 = harness.stepShot(shot2OmittedMeshes);
  assert.equal(res2.reused, true);
  assert.equal(res2.rebuilt, false);
  assert.equal(harness.getStats().worldReuseCount, 1);
  assert.equal(harness.getStats().sceneRebuildCount, 1, 'rebuildCount must remain 1 when reusing mounted world');
  assert.equal(harness.state.meshIdToPivotGroup.get('valley_floor'), valleyFloorGroup);
  assert.equal(harness.state.meshIdToPivotGroup.get('temple_spire'), templeSpireGroup);
  assert.ok(harness.state.meshIdToPivotGroup.has('prayer_flag'), 'deltaMeshes must mount on shotOverlayGroup');
  assert.ok(harness.state.activeCameraCurve, 'shot_2 camera.path must be built during reuse');
  assert.ok(harness.state.activeLookAtCurve, 'shot_2 lookAtPath must be built during reuse');
  assert.equal(harness.getStats().activeClipPlaneCount, 1, 'shot_2 clipPlanes must mount cleanly during reuse');

  // Re-stepping same frame of shot_2 must stay cached (no duplicate increment)
  const res2Again = harness.stepShot(shot2OmittedMeshes);
  assert.equal(res2Again.reused, false);
  assert.equal(res2Again.rebuilt, false);
  assert.equal(harness.getStats().worldReuseCount, 1);

  // 3. Advance to shot_2b (reuse: true, meshes: []): must still reuse shot_1's meshes & clear shot_2 overlay cleanly
  assert.equal(harness.syncWindow(timeline, 2).released, false);
  const res2b = harness.stepShot(shot2bEmptyMeshes);
  assert.equal(res2b.reused, true);
  assert.equal(res2b.rebuilt, false);
  assert.equal(harness.getStats().worldReuseCount, 2);
  assert.equal(harness.getStats().sceneRebuildCount, 1);
  assert.equal(harness.state.meshIdToPivotGroup.get('valley_floor'), valleyFloorGroup);
  assert.equal(harness.state.meshIdToPivotGroup.has('prayer_flag'), false, 'Previous overlay deltaMesh must be disposed/cleared');

  // 4. Advance to shot_3 (different sharedWorld.id): lazyDispose releases valley, then mounts linchauli
  const win3 = harness.syncWindow(timeline, 3);
  assert.equal(win3.released, true);
  assert.equal(harness.getStats().activeGpuSceneCount, 0);
  assert.equal(harness.getStats().disposedShotCount, 1);

  const res3 = harness.stepShot(shot3NewWorld);
  assert.equal(res3.rebuilt, true);
  assert.equal(harness.getStats().activeWorldId, 'linchauli');
  assert.equal(harness.getStats().sceneRebuildCount, 2);
  assert.ok(harness.state.meshIdToPivotGroup.has('ridge_peak'));

  // 5. Advance to 2D shot: lazyDispose releases GPU scene cleanly
  const win4 = harness.syncWindow(timeline, 4);
  assert.equal(win4.released, true);
  assert.equal(harness.getStats().activeGpuSceneCount, 0);
  assert.equal(harness.getStats().disposedShotCount, 2);
  assert.equal(harness.getStats().activeWorldId, '');
});

test('Phase 8 sampleTerrainHeight matches terrain mesh vertices bit-for-bit and snapToTerrain grounds static, delta, instanced, and pathFollow objects', () => {
  const terrainSpecRaw: Webgl3dTerrainSpec = {
    width: 32,
    depth: 32,
    segments: 16,
    heightScale: 6,
    baseHeight: 1.2,
    seed: 108,
    octaves: 3,
    carvePath: [
      {
        path: [
          [0, -16],
          [0, 16],
        ],
        width: 4,
        depth: 2.5,
        bankFalloff: 3,
      },
    ],
  };

  // 1. Pure-TS sampleTerrainHeight determinism & exact match with buildTerrainHeightmapBuffers vertices
  const normTerrain = normalizeWebgl3dTerrainSpec(terrainSpecRaw, 'master');
  const buffers = buildTerrainHeightmapBuffers(normTerrain);
  const cols = normTerrain.segments + 1;
  const hCenter = sampleTerrainHeight(terrainSpecRaw, 0, 0, 'master');
  const hCenterRepeat = sampleTerrainHeight(terrainSpecRaw, 0, 0, 'master');
  assert.equal(hCenter, hCenterRepeat);
  const vCenterY = buffers.positions[(8 * cols + 8) * 3 + 1];
  assert.ok(Math.abs(hCenter - vCenterY) < 1e-5, 'Center height must match terrain vertex Y');
  const vCornerY = buffers.positions[1]; // ix=0, iz=0 -> (-16, -16)
  const hCorner = sampleTerrainHeight(terrainSpecRaw, -16, -16, 'master');
  assert.ok(Math.abs(hCorner - vCornerY) < 1e-5, 'Corner height must match terrain vertex Y');
  assert.ok(sampleTerrainHeight(terrainSpecRaw, 6, 0, 'master') > hCenter, 'Carved river bed must sit lower than bank');

  // 2. Runtime grounding via createHeadlessWebgl3dLifecycleHarnessForTest (terrain position/scale + static + instances + pathFollow + reused deltaMeshes)
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  const terrainPosY = 0.5;
  const terrainScaleY = 1.5;
  const expectedAtOrigin = terrainPosY + terrainScaleY * hCenter;
  const expectedAtPineX4ZNeg4 = terrainPosY + terrainScaleY * sampleTerrainHeight(terrainSpecRaw, 4, -4, 'master');

  const shot1 = {
    shotId: 'p8_shot_1',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'kedarnath_p8', reuse: false },
      backgroundColor: '#1E293B',
      meshes: [
        {
          id: 'valley',
          geometry: 'terrain',
          position: [0, terrainPosY, 0],
          scale: [1, terrainScaleY, 1],
          ...terrainSpecRaw,
        },
        {
          id: 'temple_shrine',
          geometry: 'box',
          position: [0, 99, 0],
          snapToTerrain: true,
          yOffset: 0.4,
        },
        {
          id: 'pine_trees',
          geometry: 'cone',
          snapToTerrain: true,
          yOffset: 0.25,
          instances: {
            items: [
              { p: [4, 50, -4] },
              { p: [-4, 50, 4], yOffset: 1.1 },
            ],
            contactShadow: { enabled: true, radius: 1.2, opacity: 0.5, color: '#0F172A' },
          },
        },
        {
          id: 'pilgrims',
          geometry: 'capsule',
          instances: {
            items: [{ p: [0, 0, 0] }],
            motion: {
              mode: 'pathFollow',
              path: [
                [0, 10, -8],
                [4, 10, 0],
                [-4, 10, 8],
              ],
              pathSpeed: 0.2,
              snapToTerrain: true,
              yOffset: 0.5,
            },
          },
        },
      ],
    },
  };

  harness.stepShot(shot1);
  const shrineGrp = harness.state.meshIdToPivotGroup.get('temple_shrine');
  assert.ok(shrineGrp);
  assert.ok(Math.abs(shrineGrp.position.y - (expectedAtOrigin + 0.4)) < 1e-4, 'Static mesh must snap to scaled terrain Y + yOffset');

  // Verify instanced terrain snap (item 0 uses container yOffset 0.25; item 1 uses explicit item.yOffset 1.1)
  const pineGrp = harness.state.meshIdToPivotGroup.get('pine_trees');
  assert.ok(pineGrp);
  assert.equal(pineGrp.children.length, 2, 'Instanced mesh + single-draw-call shadowInstMesh expected');
  const pineInstMesh = pineGrp.children[0] as THREE.InstancedMesh;
  const shadowInstMesh = pineGrp.children[1] as THREE.InstancedMesh;
  assert.ok(pineInstMesh instanceof THREE.InstancedMesh);
  assert.ok(shadowInstMesh instanceof THREE.InstancedMesh);
  const mTmp = new THREE.Matrix4();
  const pTmp = new THREE.Vector3();
  pineInstMesh.getMatrixAt(0, mTmp);
  pTmp.setFromMatrixPosition(mTmp);
  assert.ok(Math.abs(pTmp.y - (expectedAtPineX4ZNeg4 + 0.25)) < 1e-4);

  const expectedAtNeg4Pos4 = terrainPosY + terrainScaleY * sampleTerrainHeight(terrainSpecRaw, -4, 4, 'master');
  pineInstMesh.getMatrixAt(1, mTmp);
  pTmp.setFromMatrixPosition(mTmp);
  assert.ok(Math.abs(pTmp.y - (expectedAtNeg4Pos4 + 1.1)) < 1e-4);

  shadowInstMesh.getMatrixAt(0, mTmp);
  pTmp.setFromMatrixPosition(mTmp);
  assert.ok(Math.abs(pTmp.y - (expectedAtPineX4ZNeg4 + 0.025)) < 1e-4, 'Blob shadow must sit +0.025 above terrain');

  // Verify animated pathFollow terrain snap determinism
  assert.equal(harness.state.animatedInstancedMeshes.length, 1);
  updateAnimatedInstancedMeshesInPlace(
    harness.state.animatedInstancedMeshes,
    2.5,
    0.5,
    harness.state.instMotionScratch,
  );
  const pilgInst = harness.state.animatedInstancedMeshes[0].instMesh;
  pilgInst.getMatrixAt(0, mTmp);
  pTmp.setFromMatrixPosition(mTmp);
  const expectedPilgrimGround = terrainPosY + terrainScaleY * sampleTerrainHeight(terrainSpecRaw, pTmp.x, pTmp.z, 'master');
  assert.ok(Math.abs(pTmp.y - (expectedPilgrimGround + 0.5)) < 1e-3, 'pathFollow instance must track terrain height + yOffset');

  // 3. Reused shot_2 omitting meshes[] + backgroundColor keeps shot_1 terrain & backgroundColor and snaps deltaMeshes!
  const shot2 = {
    shotId: 'p8_shot_2',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'kedarnath_p8', reuse: true },
      deltaMeshes: [
        {
          id: 'waypost_flag',
          geometry: 'cylinder',
          position: [4, 20, -4],
          snapToTerrain: true,
          yOffset: 0.3,
        },
      ],
    },
  };
  const step2 = harness.stepShot(shot2);
  assert.equal(step2.reused, true);
  assert.equal(step2.effectiveConfig.backgroundColor, '#1E293B', 'Reused shot omitting backgroundColor retains world background');
  const flagGrp = harness.state.meshIdToPivotGroup.get('waypost_flag');
  assert.ok(flagGrp);
  assert.ok(Math.abs(flagGrp.position.y - (expectedAtPineX4ZNeg4 + 0.3)) < 1e-4, 'Reused deltaMesh must snap using shot_1 activeTerrain');

  harness.disposeWorld();
  assert.equal(harness.state.activeTerrain, null);
});

test('Phase 8 instances.palette strict #RRGGBB, scale/item overrides, and instances.contactShadow', () => {
  // Scatter with palette filters invalid colors deterministically while keeping positions bit-identical to no-palette scatter
  const baseScatter = { count: 16, area: [20, 0, 20] as [number, number, number], seed: 77, alignY: 0 };
  const paletteScatter = {
    ...baseScatter,
    palette: ['#15803d', '#12345678', '#fff', '#166534', '#22c55e'],
  };
  const normBase = normalizeWebgl3dInstances(baseScatter);
  const normPalA = normalizeWebgl3dInstances(paletteScatter);
  const normPalB = normalizeWebgl3dInstances(paletteScatter);
  assert.deepEqual(normPalA, normPalB, 'Palette color assignment must be seed-deterministic');
  const allowedColors = new Set(['#15803D', '#166534', '#22C55E']);
  for (let i = 0; i < normPalA.length; i++) {
    assert.deepEqual(normPalA[i].p, normBase[i].p, 'Adding palette must not disturb scatter positions');
    assert.ok(normPalA[i].color && allowedColors.has(normPalA[i].color!), 'Only valid strict #RRGGBB colors allowed');
  }

  // Explicit palette: [] applies zero per-instance colors
  const emptyPalNorm = normalizeWebgl3dInstances({ ...baseScatter, palette: [] });
  assert.ok(emptyPalNorm.every((inst) => inst.color === null));

  // Explicit { items, palette, minScale, maxScale }: explicit item.color / item.s override container defaults
  const explicitItems = normalizeWebgl3dInstances({
    palette: ['#DC2626', '#F59E0B'],
    minScale: 0.5,
    maxScale: 1.5,
    seed: 11,
    items: [
      { p: [0, 0, 0] },
      { p: [2, 0, 0], color: '#38bdf8', s: 2.2 },
    ],
  });
  assert.equal(explicitItems[0].color !== null, true);
  assert.ok(explicitItems[0].s[0] >= 0.5 && explicitItems[0].s[0] <= 1.5);
  assert.equal(explicitItems[1].color, '#38BDF8', 'Explicit item.color must override palette[]');
  assert.deepEqual(explicitItems[1].s, [2.2, 2.2, 2.2], 'Explicit item.s must override minScale/maxScale');

  // contactShadow normalizer defaults & explicit overrides
  assert.equal(normalizeWebgl3dInstanceContactShadow(undefined).enabled, false);
  assert.equal(normalizeWebgl3dInstanceContactShadow(false).enabled, false);
  const csDefault = normalizeWebgl3dInstanceContactShadow(true);
  assert.equal(csDefault.enabled, true);
  assert.equal(csDefault.color, '#0F172A');
  const csCustom = normalizeWebgl3dInstanceContactShadow({ radius: 2.5, opacity: 0.65, color: '#1e293b' });
  assert.equal(csCustom.enabled, true);
  assert.equal(csCustom.radius, 2.5);
  assert.equal(csCustom.opacity, 0.65);
  assert.equal(csCustom.color, '#1E293B');
});

test('Phase 8 camera.drift seek determinism, amp:0 lock, toneMapping switching without leakage, validator, and contract', () => {
  // 1. Omitted & explicit amp:0 remain locked at zero offset
  assert.equal(normalizeWebgl3dCameraDrift(undefined).enabled, false);
  assert.equal(normalizeWebgl3dCameraDrift(false).enabled, false);
  assert.equal(normalizeWebgl3dCameraDrift({ enabled: true, amp: 0 }).enabled, false);

  const driftOut: Webgl3dCameraDriftOut = { posX: 99, posY: 99, posZ: 99 };
  evaluateCameraDriftInto(normalizeWebgl3dCameraDrift({ amp: 0 }), 4.2, driftOut);
  assert.deepEqual(driftOut, { posX: 0, posY: 0, posZ: 0 });

  // 2. Active drift is bounded and seek-deterministic forward/backward
  const driftSpec = normalizeWebgl3dCameraDrift({ enabled: true, amp: 0.3, freq: 0.9, seed: 42 });
  assert.equal(driftSpec.enabled, true);
  evaluateCameraDriftInto(driftSpec, 7.25, driftOut);
  const snap725 = { ...driftOut };
  assert.ok(Math.abs(snap725.posX) <= 0.3 + 1e-5 && Math.abs(snap725.posY) <= 0.3 + 1e-5);
  assert.ok(Math.hypot(snap725.posX, snap725.posY, snap725.posZ) > 1e-4);

  evaluateCameraDriftInto(driftSpec, 19.8, driftOut);
  assert.notDeepEqual(driftOut, snap725);
  evaluateCameraDriftInto(driftSpec, 7.25, driftOut);
  assert.deepEqual(driftOut, snap725, 'Scrubbing back to 7.25s must reproduce exact drift offset');

  // 3. toneMapping normalizer + headless renderer switching without shot-to-shot leakage
  const tmOmit = normalizeWebgl3dToneMapping(undefined, undefined);
  assert.equal(tmOmit.mode, 'default');
  assert.equal(tmOmit.exposure, null);
  const tmNone = normalizeWebgl3dToneMapping('none', 0.2); // clamps to 0.5
  assert.equal(tmNone.mode, 'none');
  assert.equal(tmNone.exposure, 0.5);
  const tmAces = normalizeWebgl3dToneMapping('aces', 1.35);
  assert.equal(tmAces.mode, 'aces');
  assert.equal(tmAces.exposure, 1.35);

  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  const sNone = {
    shotId: 'tm_1',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'tm_world', reuse: false },
      toneMapping: 'none',
      toneMappingExposure: 0.85,
      meshes: [{ id: 'box1', geometry: 'box' }],
    },
  };
  const sDefaultReuse = {
    shotId: 'tm_2',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'tm_world', reuse: true },
    },
  };
  harness.stepShot(sNone);
  assert.equal((harness.state.renderer as unknown as { toneMapping: number }).toneMapping, THREE.NoToneMapping);
  assert.equal((harness.state.renderer as unknown as { toneMappingExposure: number }).toneMappingExposure, 0.85);
  harness.stepShot(sDefaultReuse);
  assert.equal(
    (harness.state.renderer as unknown as { toneMapping: number }).toneMapping,
    THREE.ACESFilmicToneMapping,
    'Following shot omitting toneMapping must restore default ACESFilmicToneMapping',
  );
  assert.equal((harness.state.renderer as unknown as { toneMappingExposure: number }).toneMappingExposure, 1.05);

  // 4. Validator diagnostics & contract docs
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      toneMapping: 'filmic_bad',
      toneMappingExposure: 4.5,
      camera: { drift: { amp: 3.0, freq: 12 } },
      meshes: [
        {
          id: 'trees',
          geometry: 'cone',
          instances: {
            count: 8,
            area: [10, 0, 10],
            palette: ['#15803D', '#12345678'],
            contactShadow: { color: '#BAD', opacity: 1.5 },
          },
        },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_TONE_MAPPING'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_EXPOSURE_RANGE'));
  assert.ok(diags.filter((d) => d.code === 'WEBGL3D_CAMERA_DRIFT_RANGE').length === 2);
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('palette[1]')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('contactShadow.color')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_OPACITY_RANGE' && d.path.includes('contactShadow.opacity')));

  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.terrain).includes('snapToTerrain'));
  assert.ok(String(contractW.instancedMesh).includes('contactShadow'));
  assert.ok(String(contractW.cameraPath).includes('drift'));
  assert.ok(String(contractW.toneMapping).includes('toneMappingExposure'));
});

test('Phase 9A sharedWorld.meshOverrides normalizer, worldKey invariance, keyframes: [] stop, cull guard, and bidirectional scrub determinism', () => {
  // 1. Omitted -> empty zero-overhead baseline; shot-level overrides merge over sharedWorld.meshOverrides and cap at 32
  assert.deepEqual(normalizeWebgl3dMeshOverridesBase(undefined, undefined), []);
  const manyOverrides: Record<string, { position: [number, number, number] }> = {};
  for (let i = 0; i < 40; i++) {
    manyOverrides[`m_${i}`] = { position: [i, 0, 0] };
  }
  const capped = normalizeWebgl3dMeshOverridesBase(manyOverrides);
  assert.equal(capped.length, WEBGL3D_MAX_MESH_OVERRIDES);

  const merged = normalizeWebgl3dMeshOverridesBase(
    { hero: { position: [2, 0, -1], keyframes: [] } },
    { hero: { position: [9, 9, 9], rotationDeg: [0, 45, 0] }, shrine: { visible: false } },
  );
  assert.equal(merged.length, 2);
  const heroOv = merged.find((m) => m.meshId === 'hero')!;
  assert.deepEqual(heroOv.position, [2, 0, -1]);
  assert.equal(heroOv.hasKeyframes, true);
  assert.deepEqual(heroOv.rawKeyframes, []);
  const shrineOv = merged.find((m) => m.meshId === 'shrine')!;
  assert.equal(shrineOv.visible, false);
  assert.equal(shrineOv.hasKeyframes, false);

  // 2. computeSharedWorldKey must remain identical across shots differing only in meshOverrides
  const swNorm = normalizeWebgl3dSharedWorld({ id: 'kedarnath_p9a', reuse: true });
  const keyShot1 = computeSharedWorldKey(
    { sharedWorld: { id: 'kedarnath_p9a', reuse: true }, meshes: [{ id: 'hero', geometry: 'box' }] },
    swNorm,
    540,
    960,
    false,
  );
  const keyShot2 = computeSharedWorldKey(
    {
      sharedWorld: { id: 'kedarnath_p9a', reuse: true, meshOverrides: { hero: { visible: false } } },
      meshOverrides: { hero: { position: [1, 2, 3], keyframes: [] } },
      meshes: [{ id: 'hero', geometry: 'box' }],
    },
    swNorm,
    540,
    960,
    false,
  );
  assert.equal(keyShot1, keyShot2);

  // 3. Runtime sharedWorld reuse + bidirectional scrub determinism via headless harness
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  const shot1 = {
    shotId: 'p9a_shot_1',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'p9a_world', reuse: true },
      meshes: [
        {
          id: 'walk_hero',
          geometry: 'box',
          pivotOffset: [0, 0.5, 0],
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          cullDistance: 80,
          keyframes: [
            { t: 0, position: [0, 0, 0], rotationDeg: [0, 0, 0] },
            { t: 1, position: [4, 0, 0], rotationDeg: [0, 90, 0] },
          ],
        },
        {
          id: 'static_lantern',
          geometry: 'sphere',
          position: [-2, 1, 0],
          visible: true,
          cullDistance: 50,
        },
        {
          id: 'static_prop',
          geometry: 'cone',
          position: [3, 0, -1],
        },
      ],
    },
  };
  const shot2 = {
    shotId: 'p9a_shot_2',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'p9a_world', reuse: true },
      meshOverrides: {
        walk_hero: {
          position: [-3, 0, -2],
          rotationDeg: [0, 180, 0],
          scale: 1.5,
          keyframes: [],
        },
        static_lantern: {
          visible: false,
        },
        static_prop: {
          position: [3, 0, -1],
          keyframes: [
            { t: 0, position: [3, 0, -1] },
            { t: 1, position: [3, 3, -1] },
          ],
        },
      },
    },
  };
  const shot3 = {
    shotId: 'p9a_shot_3',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'p9a_world', reuse: true },
    },
  };

  // Mount Shot 1 and evaluate t=0.5
  const res1 = harness.stepShot(shot1);
  assert.equal(res1.rebuilt, true);
  harness.tickFrame(2.0, 0.5);
  const walkHero = harness.state.meshIdToPivotGroup.get('walk_hero')!;
  const lantern = harness.state.meshIdToPivotGroup.get('static_lantern')!;
  const prop = harness.state.meshIdToPivotGroup.get('static_prop')!;
  assert.ok(Math.abs(walkHero.position.x - 2) < 1e-4, 'Shot 1 walk_hero moves along keyframe');
  assert.ok(Math.abs(walkHero.position.y - 0.5) < 1e-4, 'pivotOffset preserved');
  assert.equal(lantern.visible, true);

  // Step Shot 2 (reuses mounted world, applies overrides, stops walk_hero keyframes via keyframes: [], hides cullable lantern, animates static_prop)
  const res2 = harness.stepShot(shot2);
  assert.equal(res2.reused, true);
  assert.equal(harness.getStats().sceneRebuildCount, 1);
  harness.tickFrame(2.0, 0.5);
  harness.tickFrame(4.0, 1.0);
  assert.ok(Math.abs(walkHero.position.x - -3) < 1e-4, 'walk_hero frozen at override position');
  assert.ok(Math.abs(walkHero.position.y - 0.5) < 1e-4, 'pivotOffset still preserved under override');
  assert.ok(Math.abs(walkHero.position.z - -2) < 1e-4);
  assert.ok(Math.abs(walkHero.rotation.y - Math.PI) < 1e-4);
  assert.ok(Math.abs(walkHero.scale.x - 1.5) < 1e-4);
  assert.equal(lantern.visible, false, 'cullDistance must not un-hide visible:false override');

  harness.tickFrame(2.0, 0.5);
  assert.ok(Math.abs(prop.position.y - 1.5) < 1e-4, 'static_prop animates via Shot 2 override keyframes');

  // Step Shot 3 (no overrides): everything cleanly reverts to Shot 1 baseline without rebuild
  const res3 = harness.stepShot(shot3);
  assert.equal(res3.reused, true);
  assert.equal(harness.getStats().sceneRebuildCount, 1);
  harness.tickFrame(2.0, 0.5);
  assert.ok(Math.abs(walkHero.position.x - 2) < 1e-4, 'walk_hero resumes Shot 1 keyframes');
  assert.ok(Math.abs(walkHero.scale.x - 1) < 1e-4);
  assert.equal(lantern.visible, true, 'lantern visibility restored');
  assert.ok(Math.abs(prop.position.y - 0) < 1e-4, 'static_prop reverts to static Shot 1 baseline');

  // Scrub BACKWARD Shot 3 -> Shot 2 -> Shot 1 deterministically
  const resBack2 = harness.stepShot(shot2);
  assert.equal(resBack2.reused, true);
  harness.tickFrame(3.0, 0.75);
  assert.ok(Math.abs(walkHero.position.x - -3) < 1e-4);
  assert.equal(lantern.visible, false);
  assert.ok(Math.abs(prop.position.y - 2.25) < 1e-4);

  const resBack1 = harness.stepShot(shot1);
  assert.equal(resBack1.reused, true);
  harness.tickFrame(4.0, 1.0);
  assert.ok(Math.abs(walkHero.position.x - 4) < 1e-4);
  assert.ok(Math.abs(walkHero.rotation.y - Math.PI * 0.5) < 1e-4);
  assert.equal(lantern.visible, true);
  assert.equal(harness.getStats().sceneRebuildCount, 1);

  harness.disposeWorld();

  // 4. Validator diagnostics & _aiBuilderContract documentation
  const diags: Webgl3dValidationDiagnostic[] = [];
  const tooMany: Record<string, unknown> = {};
  for (let i = 0; i < 34; i++) tooMany[`n_${i}`] = { position: [0, 0, 0] };
  tooMany.n_0 = {
    position: 'bad' as unknown,
    rotationDeg: [0, 10],
    scale: -2,
    visible: 'yes' as unknown,
    keyframes: 'not_array' as unknown,
  };
  validateWebgl3dShotConfig(
    {
      sharedWorld: { id: 'w', meshOverrides: 'bad' as unknown },
      meshOverrides: tooMany,
    },
    '$.shots[0].webgl3d',
    diags,
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_MESH_OVERRIDES'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED' && d.path.includes('meshOverrides')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_VEC3' && d.path.includes('n_0.position')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_SCALE_RANGE' && d.path.includes('n_0.scale')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_BOOL' && d.path.includes('n_0.visible')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_KEYFRAMES' && d.path.includes('n_0.keyframes')));

  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.sharedWorld).includes('meshOverrides'));
  assert.ok(String(contractW.meshOverrides).includes('keyframes: []'));
});

test('Step 1 (Phase 10A + terrain.microNoise): clothWave chaining, rimLight alias, shared mod(289.0) GLSL noise, cloning, and validators', () => {
  // 1. Normalizers: default OFF when omitted; explicit 0/clamping respected
  assert.equal(normalizeWebgl3dSurfaceNoise(undefined).enabled, false);
  assert.equal(normalizeWebgl3dSurfaceNoise(false).enabled, false);
  assert.equal(normalizeWebgl3dSurfaceNoise({ enabled: false, pattern: 'voronoi' }).enabled, false);
  assert.equal(normalizeWebgl3dTerrainMicroNoise(undefined).enabled, false);
  assert.equal(normalizeWebgl3dTerrainMicroNoise(false).enabled, false);

  const snClamped = normalizeWebgl3dSurfaceNoise({
    pattern: 'voronoi',
    scale: 200,
    bumpStrength: 0,
    roughnessRange: [0.92, 0.01],
    colorB: '#38bdf8',
  });
  assert.equal(snClamped.enabled, true);
  assert.equal(snClamped.pattern, 'voronoi');
  assert.equal(snClamped.scale, 80);
  assert.equal(snClamped.bumpStrength, 0, 'Explicit 0 bumpStrength must stay 0');
  assert.deepEqual(snClamped.roughnessRange, [0.04, 0.92]);
  assert.equal(snClamped.colorB, '#38BDF8');

  const snBadHex = normalizeWebgl3dSurfaceNoise({ pattern: 'stripes', colorB: '#FFF' });
  assert.equal(snBadHex.pattern, 'stripes');
  assert.equal(snBadHex.colorB, null);

  const microClamped = normalizeWebgl3dTerrainMicroNoise({ scale: 0.01, strength: 0 });
  assert.equal(microClamped.enabled, true);
  assert.equal(microClamped.scale, 0.1);
  assert.equal(microClamped.strength, 0, 'Explicit 0 microNoise strength must stay 0');

  // 2. attachClothWaveToMaterial + fogClamp + emissiveRim/rimLight + surfaceNoise shader chaining
  const clothMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', fog: true });
  let baseCompileCalled = 0;
  clothMat.customProgramCacheKey = function () {
    assert.equal(this, clothMat);
    return 'base_cloth_chain';
  };
  clothMat.onBeforeCompile = function (shader) {
    assert.equal(this, clothMat);
    baseCompileCalled += 1;
    shader.vertexShader += '\n// base_v\n';
  };
  const clothUniforms: Array<{ value: number }> = [];
  attachClothWaveToMaterial(THREE, clothMat, normalizeWebgl3dClothWave({ enabled: true, pinEdge: 'top', axis: 'z' }), clothUniforms);
  attachFogClampingToMaterial(clothMat, 10, 0.8);
  attachEmissiveRimToMaterial(THREE, clothMat, normalizeWebgl3dEmissiveRim({ color: '#F59E0B', intensity: 1.2, power: 2.5 }));
  attachSurfaceNoiseToMaterial(THREE, clothMat, snClamped);

  assert.equal(
    clothMat.customProgramCacheKey(),
    'base_cloth_chain_cloth_0_2_fogclamp_v1_emissiverim_v1_snoise_1_r_c_v1',
  );
  const mockPbrShader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader:
      '#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <fog_fragment>',
  };
  clothMat.onBeforeCompile(mockPbrShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.equal(baseCompileCalled, 1, 'Chained clothWave -> fogClamp -> rim -> surfaceNoise must preserve base compile');
  assert.ok(mockPbrShader.vertexShader.includes('uClothTime'));
  assert.ok(mockPbrShader.vertexShader.includes('vOfSurfPos'));
  assert.ok(mockPbrShader.fragmentShader.includes('_ofMod289_3'));
  assert.ok(mockPbrShader.fragmentShader.includes('_ofVoronoi3x3_289'));
  assert.ok(mockPbrShader.fragmentShader.includes('roughnessFactor = clamp(mix(uSurfRoughMin'));
  assert.ok(mockPbrShader.fragmentShader.includes('uRimColor'));
  assert.ok(mockPbrShader.fragmentShader.includes('uFogMaxFactor'));
  assert.ok(WEBGL3D_SHARED_MOD289_NOISE_GLSL.includes('for (int y = -1; y <= 1; y++)'));

  // 3. MeshToonMaterial skips PBR roughnessmap_fragment while keeping mod(289.0) surfaceNoise + bump
  const toonMat = new THREE.MeshToonMaterial({ color: '#FFFFFF', fog: true });
  const toonNoise = normalizeWebgl3dSurfaceNoise({
    pattern: 'fbm',
    bumpStrength: 0.5,
    roughnessRange: [0.2, 0.9],
    colorB: '#1E293B',
  });
  attachSurfaceNoiseToMaterial(THREE, toonMat, toonNoise);
  const mockToonShader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader: '#include <color_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <fog_fragment>',
  };
  toonMat.onBeforeCompile(mockToonShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.ok(mockToonShader.fragmentShader.includes('_ofFbm289'));
  assert.ok(mockToonShader.fragmentShader.includes('dFdx(_ofSnVal)'), 'Toon derivative bump must inject cleanly');
  assert.equal(mockToonShader.fragmentShader.includes('roughnessFactor'), false, 'Toon must never reference PBR roughnessFactor');

  // 4. Shared material cloning guard: sharedMat stays untouched when isSharedMaterial: true
  const sharedBaseMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', fog: true });
  const origKeyFn = sharedBaseMat.customProgramCacheKey;
  const microSpec = normalizeWebgl3dTerrainMicroNoise({ enabled: true, scale: 3.5, strength: 0.45 });
  const clonedTerrainMat = attachSurfaceNoiseToMaterial(
    THREE,
    sharedBaseMat,
    terrainMicroNoiseToSurfaceNoise(microSpec),
    { isSharedMaterial: true },
  );
  assert.notEqual(clonedTerrainMat, sharedBaseMat, 'Shared material must be cloned before shader patch');
  assert.equal(sharedBaseMat.customProgramCacheKey, origKeyFn, 'Original sharedMat cache key must remain unmodified');
  assert.ok(clonedTerrainMat.customProgramCacheKey().includes('_tmn_v1'));

  // 5. Runtime harness with terrain.elevationColors + terrain.microNoise + volumetricFog + material.rimLight + material.surfaceNoise
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  const stepRes = harness.stepShot({
    shotId: 'step1_shot',
    engineLayer: 'webgl_3d',
    webgl3d: {
      volumetricFog: { enabled: true, color: '#0F172A', density: 0.03, near: 6, maxFog: 0.7 },
      materials: [
        {
          id: 'rock_shared',
          color: '#64748B',
          roughness: 0.85,
          rimLight: { color: '#38BDF8', power: 3.0, intensity: 0.9 },
          surfaceNoise: { pattern: 'fbm', scale: 5, bumpStrength: 0.4, roughnessRange: [0.6, 0.95], colorB: '#334155' },
        },
        {
          id: 'terrain_shared',
          roughness: 0.9,
        },
      ],
      meshes: [
        {
          id: 'mountain_terrain',
          geometry: 'terrain',
          materialId: 'terrain_shared',
          width: 24,
          depth: 24,
          segments: 16,
          elevationColors: [
            { t: 0, color: '#1E293B' },
            { t: 1, color: '#E2E8F0' },
          ],
          microNoise: { enabled: true, scale: 3.2, strength: 0.4 },
        },
        {
          id: 'hero_boulder',
          geometry: 'icosahedron',
          materialId: 'rock_shared',
          position: [0, 2, 0],
        },
        {
          id: 'cloth_banner',
          geometry: 'plane',
          materialId: 'terrain_shared',
          clothWave: { enabled: true, amp: 0.12, pinEdge: 'top' },
          rimLight: { color: '#F59E0B', intensity: 1.1, power: 2.2 },
          position: [2, 2, 0],
        },
      ],
    },
  });
  assert.equal(stepRes.rebuilt, true);
  const terrainGrp = harness.state.meshIdToPivotGroup.get('mountain_terrain');
  const boulderGrp = harness.state.meshIdToPivotGroup.get('hero_boulder');
  assert.ok(terrainGrp && boulderGrp);
  const terrainMesh = terrainGrp.children[0] as THREE.Mesh;
  const terrainMeshMat = terrainMesh.material as THREE.MeshStandardMaterial;
  assert.equal(terrainMeshMat.vertexColors, true, 'elevationColors must keep vertexColors: true with microNoise');
  assert.equal(terrainMeshMat.fog, true, 'volumetricFog compatibility preserved');
  assert.notEqual(terrainMeshMat, harness.state.materialMap.get('terrain_shared'), 'Shared material cloned cleanly');
  assert.ok(terrainMeshMat.customProgramCacheKey().includes('_tmn_v1'));
  assert.ok(terrainMeshMat.customProgramCacheKey().includes('_fogclamp_v1'));
  harness.disposeWorld();

  // 6. Validator checks for rimLight, surfaceNoise, and terrain.microNoise
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      materials: [
        {
          id: 'm1',
          rimLight: { color: '#XYZ', intensity: 1 },
          surfaceNoise: { pattern: 'hexagons' as unknown as string, scale: 500, bumpStrength: -1, roughnessRange: [0, 2], colorB: '#12' },
        },
      ],
      meshes: [
        {
          geometry: 'terrain',
          materialId: 'm1',
          microNoise: { scale: 0, strength: 4 },
        },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('rimLight.color')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_SURFACE_NOISE_PATTERN'));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('surfaceNoise.colorB')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_SURFACE_NOISE_RANGE' && d.path.includes('surfaceNoise.scale')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_SURFACE_NOISE_RANGE' && d.path.includes('surfaceNoise.bumpStrength')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_SURFACE_NOISE_RANGE' && d.path.includes('surfaceNoise.roughnessRange')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_TERRAIN_MICRO_NOISE_RANGE' && d.path.includes('microNoise.scale')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_TERRAIN_MICRO_NOISE_RANGE' && d.path.includes('microNoise.strength')));

  const contract = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contract.emissiveRim).includes('rimLight'));
  assert.ok(String(contract.surfaceNoise).includes('mod(289.0)'));
  assert.ok(String(contract.terrain).includes('microNoise'));
});

test('Step A particles3d softPuff, scaleOverLife, alphaOverLife, blendMode, renderOrder 3, and hybrid alpha stay opt-in and scrub-deterministic', () => {
  // 1. Default-OFF no-op parity: omitting new fields allocates no aLife attribute & leaves PointsMaterial unpatched
  const legacySystems = normalizeWebgl3dParticleSystems([
    { preset: 'dust' },
    { preset: 'embers' },
  ]);
  assert.equal(legacySystems[0].softPuff, false);
  assert.equal(legacySystems[0].scaleOverLife, null);
  assert.equal(legacySystems[0].alphaOverLife, null);
  assert.equal(legacySystems[0].blendMode, 'normal');
  assert.equal(legacySystems[1].blendMode, 'additive');

  const legacyDisposables: Array<{ dispose: () => void }> = [];
  const legacyDustHandle = buildParticleSystemHandle(THREE, legacySystems[0], null, null, legacyDisposables);
  assert.equal(legacyDustHandle.points.geometry.getAttribute('aLife'), undefined);
  assert.equal(legacyDustHandle.points.renderOrder, 2);
  assert.equal((legacyDustHandle.points.material as THREE.PointsMaterial).blending, THREE.NormalBlending);
  const legacyCacheKey = (legacyDustHandle.points.material as THREE.PointsMaterial).customProgramCacheKey();
  const stockMat = new THREE.PointsMaterial();
  assert.equal(legacyCacheKey, stockMat.customProgramCacheKey());
  assert.equal(legacyCacheKey.includes('_ofpt_'), false);
  stockMat.dispose();
  for (const d of legacyDisposables) d.dispose();

  // 2. Opt-in billowing softPuff normal smoke with scaleOverLife & alphaOverLife
  const [smokeSpec, fireSpec] = normalizeWebgl3dParticleSystems([
    {
      preset: 'embers',
      count: 40,
      softPuff: true,
      blendMode: 'normal',
      scaleOverLife: [0.4, 2.6],
      alphaOverLife: [0.0, 0.58, 0.0],
      color: '#64748B',
      seed: 42,
    },
    {
      preset: 'sparks',
      count: 32,
      softPuff: true,
      blendMode: 'additive',
      scaleOverLife: [1.1, 0.3],
      alphaOverLife: [0.2, 0.95, 0.0],
      color: '#FB923C',
      seed: 77,
    },
  ]);

  assert.equal(smokeSpec.softPuff, true);
  assert.equal(smokeSpec.blendMode, 'normal');
  assert.deepEqual(smokeSpec.scaleOverLife, [0.4, 2.6]);
  assert.deepEqual(smokeSpec.alphaOverLife, [0, 0.58, 0]);
  assert.equal(fireSpec.blendMode, 'additive');

  // 3. Zero-alloc seek-deterministic position + aLife evaluation
  const seeds = buildDeterministicParticleSeeds(smokeSpec.count, smokeSpec.seed);
  const pos1 = new Float32Array(smokeSpec.count * 3);
  const age1 = new Float32Array(smokeSpec.count);
  const pos2 = new Float32Array(smokeSpec.count * 3);
  const age2 = new Float32Array(smokeSpec.count);
  evaluateParticlePositionsInPlace(smokeSpec, seeds, 1.4, pos1, age1);
  evaluateParticlePositionsInPlace(smokeSpec, seeds, 3.1, pos2, age2);
  assert.notEqual(age1[0], age2[0]);
  evaluateParticlePositionsInPlace(smokeSpec, seeds, 1.4, pos2, age2);
  assert.deepEqual(Array.from(pos1), Array.from(pos2));
  assert.deepEqual(Array.from(age1), Array.from(age2));

  // 4. Runtime smoke handle: NormalBlending, renderOrder=3, aLife attribute, shader uniforms/GLSL
  const smokeDisposables: Array<{ dispose: () => void }> = [];
  const smokeHandle = buildParticleSystemHandle(THREE, smokeSpec, null, null, smokeDisposables);
  const smokeMat = smokeHandle.points.material as THREE.PointsMaterial;
  const smokeLifeAttr = smokeHandle.points.geometry.getAttribute('aLife') as THREE.BufferAttribute;
  assert.ok(smokeLifeAttr instanceof THREE.BufferAttribute);
  assert.equal(smokeMat.blending, THREE.NormalBlending);
  assert.equal(smokeHandle.points.renderOrder, 3);
  assert.equal(smokeMat.customProgramCacheKey().includes('_ofpt_110'), true);

  const mockSmokeShader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: `#include <begin_vertex>\n#include <project_vertex>\ngl_PointSize = size;\n`,
    fragmentShader: `#include <map_particle_fragment>\n#include <color_fragment>\n#include <opaque_fragment>\n`,
  };
  smokeMat.onBeforeCompile(mockSmokeShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.ok(mockSmokeShader.uniforms.uScaleOverLife);
  assert.ok(mockSmokeShader.uniforms.uAlphaOverLife);
  assert.ok(mockSmokeShader.vertexShader.includes('attribute float aLife;'));
  assert.ok(mockSmokeShader.vertexShader.includes('gl_PointSize = size * mix(uScaleOverLife.x, uScaleOverLife.y'));
  assert.ok(mockSmokeShader.fragmentShader.includes('diffuseColor.a *= clamp(vLifeAlpha, 0.0, 1.0);'));
  assert.ok(!mockSmokeShader.fragmentShader.includes('_ptMaxRgb'));

  // Scrub forward & back deterministically via handle.update
  smokeHandle.update(0.95);
  const snapA = Array.from(smokeLifeAttr.array as Float32Array);
  smokeHandle.update(2.25);
  smokeHandle.update(0.95);
  assert.deepEqual(Array.from(smokeLifeAttr.array as Float32Array), snapA);
  for (const d of smokeDisposables) d.dispose();

  // 5. Additive fire glow under hybridSandwich (transparentCanvas: true) preserves luminance alpha
  const fireDisposables: Array<{ dispose: () => void }> = [];
  const fireHandle = buildParticleSystemHandle(THREE, fireSpec, null, null, fireDisposables, {
    transparentCanvas: true,
  });
  const fireMat = fireHandle.points.material as THREE.PointsMaterial;
  assert.equal(fireMat.blending, THREE.AdditiveBlending);
  assert.equal(fireHandle.points.renderOrder, 2);
  assert.equal(fireMat.customProgramCacheKey().includes('_ofpt_111'), true);

  const mockFireShader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: `#include <begin_vertex>\n#include <project_vertex>\ngl_PointSize = size;\n`,
    fragmentShader: `#include <map_particle_fragment>\n#include <color_fragment>\n#include <opaque_fragment>\n`,
  };
  fireMat.onBeforeCompile(mockFireShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.ok(mockFireShader.fragmentShader.includes('max(gl_FragColor.a, _ptMaxRgb * gl_FragColor.a)'));
  for (const d of fireDisposables) d.dispose();

  // 6. Validator & AI Contract checks
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      particles3d: [
        {
          preset: 'embers',
          softPuff: 'yes' as unknown as boolean,
          blendMode: 'screen' as unknown as string,
          scaleOverLife: [0.01, 10],
          alphaOverLife: [0, 1.5, 0],
        },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_PARTICLE_OPTION' && d.path.includes('softPuff')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_PARTICLE_BLEND' && d.path.includes('blendMode')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_PARTICLE_CURVE_RANGE' && d.path.includes('scaleOverLife')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_PARTICLE_CURVE_RANGE' && d.path.includes('alphaOverLife')));

  const contract = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contract.particles3d).includes('softPuff'));
  assert.ok(String(contract.particles3d).includes('scaleOverLife'));
  assert.ok(String(contract.particles3d).includes('alphaOverLife'));
  assert.ok(String(contract.particles3d).includes('blendMode'));
});

test('Step C material.volumetricBeam builds lightweight Fresnel + verticalFade additive beam with hybridSandwich alpha, validator, and contract', () => {
  // 1. Default-OFF no-op parity
  const disabledBeam = normalizeWebgl3dVolumetricBeam(undefined);
  assert.equal(disabledBeam.enabled, false);
  const falseBeam = normalizeWebgl3dVolumetricBeam(false);
  assert.equal(falseBeam.enabled, false);

  // 2. Pure parametric normalizer with clamping & strict #RRGGBB
  const beamSpec = normalizeWebgl3dVolumetricBeam({
    color: '#fef08a',
    opacity: 0.42,
    edgeSoftness: 3.1,
    verticalFade: 1.8,
  });
  assert.equal(beamSpec.enabled, true);
  assert.equal(beamSpec.color, '#FEF08A');
  assert.equal(beamSpec.opacity, 0.42);
  assert.equal(beamSpec.edgeSoftness, 3.1);
  assert.equal(beamSpec.verticalFade, 1.8);

  // 3. Opaque GPU buildVolumetricBeamMaterial: lightweight MeshBasicMaterial + FrontSide + AdditiveBlending
  const mat = buildVolumetricBeamMaterial(THREE, beamSpec);
  assert.ok(mat instanceof THREE.MeshBasicMaterial);
  assert.equal(mat.transparent, true);
  assert.equal(mat.depthWrite, false);
  assert.equal(mat.blending, THREE.AdditiveBlending);
  assert.equal(mat.side, THREE.FrontSide);
  assert.equal(mat.fog, false);
  assert.ok(mat.customProgramCacheKey().includes('_vbeam_v1'));

  const mockShader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: `#include <begin_vertex>\n#include <project_vertex>\n`,
    fragmentShader: `#include <color_fragment>\n#include <opaque_fragment>\n`,
  };
  mat.onBeforeCompile(mockShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.equal(mockShader.uniforms.uBeamEdgeSoftness.value, 3.1);
  assert.equal(mockShader.uniforms.uBeamVerticalFade.value, 1.8);
  assert.ok(mockShader.vertexShader.includes('vBeamNormal = normalize(normalMatrix * normal);'));
  assert.ok(mockShader.vertexShader.includes('vBeamViewDir = normalize(-mvPosition.xyz);'));
  assert.ok(mockShader.vertexShader.includes('vBeamUv = uv;'));
  assert.ok(mockShader.fragmentShader.includes('pow(_vbNdotV, uBeamEdgeSoftness)'));
  assert.ok(mockShader.fragmentShader.includes('pow(clamp(vBeamUv.y, 0.0, 1.0), uBeamVerticalFade)'));
  assert.ok(!mockShader.fragmentShader.includes('_vbMaxRgb'));
  mat.dispose();

  // 4. Hybrid sandwich (transparentCanvas: true) preserves luminance alpha
  const hybridMat = buildVolumetricBeamMaterial(THREE, beamSpec, { transparentCanvas: true });
  assert.ok(hybridMat.customProgramCacheKey().includes('_vbeam_ha_v1'));
  const mockHybridShader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: `#include <begin_vertex>\n#include <project_vertex>\n`,
    fragmentShader: `#include <color_fragment>\n#include <opaque_fragment>\n`,
  };
  hybridMat.onBeforeCompile(mockHybridShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  assert.ok(mockHybridShader.fragmentShader.includes('max(gl_FragColor.a, _vbMaxRgb * gl_FragColor.a)'));
  hybridMat.dispose();

  // 5. Full runtime harness integration on cone mesh inside hybridSandwich scene
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  const buildRes = harness.stepShot({
    shotId: 'beam_shot_1',
    engineLayer: 'webgl_3d',
    webgl3d: {
      layerOrder: '2d_sky_3d_mid_2d_front',
      materials: [
        {
          id: 'sun_beam_mat',
          volumetricBeam: { color: '#FDE68A', opacity: 0.35, edgeSoftness: 2.5, verticalFade: 1.6 },
        },
      ],
      meshes: [
        { id: 'beam_cone', geometry: 'cone', materialId: 'sun_beam_mat', position: [0, 3, -2], scale: [2.4, 6, 2.4] },
      ],
    },
  });
  assert.equal(buildRes.rebuilt, true);
  const coneGrp = harness.state.meshIdToPivotGroup.get('beam_cone');
  assert.ok(coneGrp);
  const coneMesh = coneGrp.children[0] as THREE.Mesh;
  assert.ok(coneMesh.material instanceof THREE.MeshBasicMaterial);
  assert.ok((coneMesh.material as THREE.MeshBasicMaterial).customProgramCacheKey().includes('_vbeam_ha_v1'));
  harness.disposeWorld();

  // 6. Validator & AI Contract checks
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      materials: [
        {
          id: 'bad_beam',
          volumetricBeam: { color: '#123', opacity: 3, edgeSoftness: 0.1, verticalFade: 9 },
        },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('volumetricBeam.color')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_OPACITY_RANGE' && d.path.includes('volumetricBeam.opacity')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_BEAM_RANGE' && d.path.includes('volumetricBeam.edgeSoftness')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_BEAM_RANGE' && d.path.includes('volumetricBeam.verticalFade')));

  const contract = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contract.volumetricBeam).includes('edgeSoftness'));
  assert.ok(String(contract.volumetricBeam).includes('verticalFade'));
});

test('Batch 1 Upgrade 4: quality-gated mesh/draw caps and complete mergeStatic exclusion graph', () => {
  // 1. Quality-gated mesh caps & post-merge draw-call guards
  assert.equal(resolveWebgl3dMeshCap({ mergeStatic: false, qualityMode: 'draft' }), 64);
  assert.equal(resolveWebgl3dMeshCap({ mergeStatic: true, qualityMode: 'draft' }), 64);
  assert.equal(resolveWebgl3dMeshCap({ mergeStatic: false, qualityMode: 'balanced' }), 64);
  assert.equal(resolveWebgl3dMeshCap({ mergeStatic: true, qualityMode: 'balanced' }), 112);
  assert.equal(resolveWebgl3dMeshCap({ mergeStatic: true, qualityMode: undefined }), 112);
  assert.equal(resolveWebgl3dMeshCap({ mergeStatic: false, qualityMode: 'master' }), 64);
  assert.equal(resolveWebgl3dMeshCap({ mergeStatic: true, qualityMode: 'master' }), 160);
  assert.equal(WEBGL3D_BASE_MAX_MESHES, 64);
  assert.equal(WEBGL3D_BALANCED_MERGED_MAX_MESHES, 112);
  assert.equal(WEBGL3D_MASTER_MERGED_MAX_MESHES, 160);
  assert.equal(WEBGL3D_MAX_MERGE_GROUP_SIZE, 24);
  assert.equal(WEBGL3D_MAX_MERGE_BATCH_VERTICES, 48_000);
  assert.equal(resolveWebgl3dPostMergeDrawCap({ qualityMode: 'draft' }), 48);
  assert.equal(resolveWebgl3dPostMergeDrawCap({ qualityMode: 'balanced' }), 64);
  assert.equal(resolveWebgl3dPostMergeDrawCap({ qualityMode: undefined }), 64);
  assert.equal(resolveWebgl3dPostMergeDrawCap({ qualityMode: 'master' }), 72);
  assert.equal(WEBGL3D_DRAFT_POST_MERGE_DRAW_CAP, 48);
  assert.equal(WEBGL3D_BALANCED_POST_MERGE_DRAW_CAP, 64);
  assert.equal(WEBGL3D_MASTER_POST_MERGE_DRAW_CAP, 72);
  assert.equal(WEBGL3D_MAX_MATERIALS_CAP, 36);
  assert.equal(WEBGL3D_MAX_INSTANCED_MESHES, 12);
  assert.equal(WEBGL3D_MAX_ANIMATED_INSTANCED_MESHES, 4);
  assert.equal(WEBGL3D_MAX_WORLD_ANCHORS, 16);
  assert.equal(WEBGL3D_MAX_CANVAS_MAPS_GPU, 8);
  assert.equal(WEBGL3D_MAX_LOGICAL_CANVAS_MAPS, 32);

  // 2. Bucket key differentiates mergeGroup, materialId, shadows, renderOrder, and fog
  const baseSpec = { id: 'b', geometry: 'box', materialId: 'm1' };
  assert.equal(buildStaticMergeBucketKey(baseSpec), '__auto::m1::true::true::0::mat');
  assert.equal(
    buildStaticMergeBucketKey({ ...baseSpec, mergeGroup: 'props', castShadow: false, receiveShadow: false, renderOrder: 2, fog: true }),
    'props::m1::false::false::2::true',
  );
  assert.notEqual(
    buildStaticMergeBucketKey(baseSpec),
    buildStaticMergeBucketKey({ ...baseSpec, renderOrder: 1 }),
  );

  // 3. Complete dynamic exclusion ID graph
  const excluded = collectDynamicExcludedMeshIds({
    meshOverrides: { ov_shot: { visible: false } },
    sharedWorld: { id: 'w1', meshOverrides: { ov_sw: { position: [1, 0, 0] } } },
    worldAnchors: [{ meshId: 'anchor_pin', label: 'A' }],
    camera: { targetMeshId: 'cam_target', lookAtMeshId: 'cam_look', dof: { focusMeshId: 'dof_focus' } },
    cameraPreset: { targetMeshId: 'preset_target' },
    contactShadow: { followMeshId: 'shadow_follow' },
    particles: [{ followMeshId: 'pt_arr' }],
    particles3d: { followMeshId: 'pt_single' },
    expressionTrack: { targets: { mouth: 'expr_mouth' }, keys: [] },
    meshes: [
      { id: 'parent_node', geometry: 'box', materialId: 'm1' },
      { id: 'child_node', geometry: 'box', materialId: 'm1', parentId: 'parent_node' },
      { id: 'gazer', geometry: 'box', materialId: 'm1', gazeTarget: 'gaze_target_mesh' },
      { id: 'gazer_obj', geometry: 'box', materialId: 'm1', gazeTarget: { target: 'gaze_obj_target' } },
      { id: 'gazer_cam', geometry: 'box', materialId: 'm1', gazeTarget: 'camera' },
      { id: 'mesh_expr', geometry: 'box', materialId: 'm1', expressionTrack: { targets: { eyeLeft: 'expr_eye' }, keys: [] } },
    ],
  });
  for (const id of [
    'ov_shot',
    'ov_sw',
    'anchor_pin',
    'cam_target',
    'cam_look',
    'dof_focus',
    'preset_target',
    'shadow_follow',
    'pt_arr',
    'pt_single',
    'expr_mouth',
    'expr_eye',
    'parent_node',
    'gaze_target_mesh',
    'gaze_obj_target',
  ]) {
    assert.ok(excluded.has(id), `Expected excluded set to contain "${id}"`);
  }
  assert.ok(!excluded.has('camera'));

  // 4. Every ineligible mesh property blocks auto-merge
  assert.equal(isMeshEligibleForStaticMerge(baseSpec, { allowAutoMerge: false }), false);
  assert.equal(isMeshEligibleForStaticMerge(baseSpec, { allowAutoMerge: true }), true);
  const blockers: Array<Record<string, unknown>> = [
    { ...baseSpec, mergeStatic: false },
    { ...baseSpec, visible: false },
    { ...baseSpec, parentId: 'p1' },
    { ...baseSpec, material: { color: '#FFFFFF' } },
    { ...baseSpec, geometry: 'terrain' },
    { ...baseSpec, geometry: 'ribbonPath' },
    { ...baseSpec, fog: false },
    { ...baseSpec, rimLight: true },
    { ...baseSpec, emissiveRim: true },
    { ...baseSpec, surfaceNoise: true },
    { ...baseSpec, bloom: true },
    { ...baseSpec, outline: true },
    { ...baseSpec, outlineStyle: { color: '#000000' } },
    { ...baseSpec, clipPlane: { normal: [0, 1, 0], constant: 0 } },
    { ...baseSpec, clipExempt: true },
    { ...baseSpec, cullDistance: 20 },
    { ...baseSpec, instances: [{ p: [0, 0, 0] }] },
    { ...baseSpec, keyframes: [{ t: 0, position: [0, 0, 0] }] },
    { ...baseSpec, proceduralMotion: { property: 'position', axis: 'y', amp: 1, freq: 1 } },
    { ...baseSpec, springFollow: true },
    { ...baseSpec, audioReactive: { target: 'scaleY', amp: 1 } },
    { ...baseSpec, blink: true },
    { ...baseSpec, gazeTarget: 'camera' },
    { ...baseSpec, clothWave: true },
    { ...baseSpec, waterShader: true },
    { ...baseSpec, footLock: true },
    { ...baseSpec, trail: true },
    { ...baseSpec, expressionTrack: { keys: [] } },
    { ...baseSpec, expressionRole: 'mouth' },
    { ...baseSpec, spinDegPerSec: [0, 30, 0] },
  ];
  for (const spec of blockers) {
    assert.equal(
      isMeshEligibleForStaticMerge(spec, { allowAutoMerge: true }),
      false,
      `Expected mesh to be excluded from static merge: ${JSON.stringify(spec)}`,
    );
  }
  assert.equal(isMeshEligibleForStaticMerge(baseSpec, { allowAutoMerge: true, excludedIds: new Set(['b']) }), false);

  // 5. model3dAssetExpander respects string & object quality mode
  const boxLib = { crate: { meshes: [{ geometry: 'box', material: { color: '#94A3B8' } }] } };
  const refList = (n: number) => Array.from({ length: n }, (_, i) => ({ assetRef: 'crate', id: `c_${i}` }));
  const expDraft = expandWebgl3dAssetRefs({ mergeStatic: true, quality: 'draft', meshes: refList(40) }, boxLib, '$.s');
  assert.ok(expDraft.diagnostics.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED'));
  const expBalObj = expandWebgl3dAssetRefs({ mergeStatic: true, quality: { mode: 'balanced' }, meshes: refList(45) }, boxLib, '$.s');
  assert.equal(expBalObj.diagnostics.filter((d) => d.code === 'WEBGL3D_CAP_EXCEEDED').length, 0);
  const expMaster = expandWebgl3dAssetRefs({ mergeStatic: true, quality: { mode: 'master' }, meshes: refList(65) }, boxLib, '$.s');
  assert.equal(expMaster.diagnostics.filter((d) => d.code === 'WEBGL3D_CAP_EXCEEDED').length, 0);
});

test('Batch 1 Upgrade 4 runtime: mergeStatic chunks at 24 meshes and 48,000 vertices and caps animated instanced meshes at 4', () => {
  // 1. 28 identical static boxes -> 2 merged batches (24 + 4)
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, { mergeGeometriesFn: mergeGeometries });
  const res28 = harness.stepShot({
    shotId: 'merge_chunk_28',
    engineLayer: 'webgl_3d',
    webgl3d: {
      mergeStatic: true,
      quality: 'master',
      materials: [{ id: 'stone', color: '#64748B' }],
      meshes: Array.from({ length: 28 }, (_, i) => ({
        id: `box_${i}`,
        geometry: 'box',
        materialId: 'stone',
        position: [i * 1.5, 0, 0],
      })),
    },
  });
  assert.equal(res28.rebuilt, true);
  const stats28 = harness.getStats();
  assert.equal(stats28.mergedBatchCount, 2);
  assert.equal(stats28.activeDrawCallCount, 2);
  harness.disposeWorld();

  // 2. High-vertex planes exceed 48,000 vertices -> splits across multiple chunks (11 + 2)
  const planeHarness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, { mergeGeometriesFn: mergeGeometries });
  const resVerts = planeHarness.stepShot({
    shotId: 'merge_vert_cap',
    engineLayer: 'webgl_3d',
    webgl3d: {
      mergeStatic: true,
      quality: 'master',
      materials: [{ id: 'marble', color: '#E2E8F0' }],
      // PlaneGeometry(segments=64) has (64+1)*(64+1) = 4,225 verts -> 13 planes = 54,925 > 48,000 (splits into 11 + 2)
      meshes: Array.from({ length: 13 }, (_, i) => ({
        id: `pl_${i}`,
        geometry: 'plane',
        segments: 64,
        materialId: 'marble',
        position: [i * 3, 0, 0],
      })),
    },
  });
  assert.equal(resVerts.rebuilt, true);
  assert.equal(planeHarness.getStats().mergedBatchCount, 2);
  planeHarness.disposeWorld();

  // 3. Animated InstancedMesh capped at 4
  const instHarness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  instHarness.stepShot({
    shotId: 'anim_inst_cap',
    engineLayer: 'webgl_3d',
    webgl3d: {
      materials: [{ id: 'leaf', color: '#22C55E' }],
      meshes: Array.from({ length: 6 }, (_, i) => ({
        id: `flock_${i}`,
        geometry: 'box',
        materialId: 'leaf',
        instances: {
          count: 4,
          area: [4, 2, 4],
          motion: { mode: 'bob', bobAmp: 0.2, bobFreq: 1.5 },
        },
      })),
    },
  });
  assert.equal(instHarness.getStats().animatedInstancedCount, 4);
  instHarness.disposeWorld();
});

test('Batch 1 Upgrade 4 validator: dynamic meshCap, materials=36, instanced=12/4, anchors=16, canvasMap 32 logical/8 GPU, postMergeDrawCap', () => {
  const stats = createEmptyWebgl3dHealthStats();
  const diags: Webgl3dValidationDiagnostic[] = [];
  // 80 static meshes sharing 1 material under balanced + mergeStatic: valid (cap 112, post-merge draws = 4)
  validateWebgl3dShotConfig(
    {
      mergeStatic: true,
      quality: 'balanced',
      materials: Array.from({ length: 36 }, (_, i) => ({ id: `m${i}`, color: '#64748B' })),
      worldAnchors: Array.from({ length: 16 }, (_, i) => ({ position: [i, 0, 0], label: `P${i}` })),
      meshes: Array.from({ length: 80 }, (_, i) => ({ id: `b_${i}`, geometry: 'box', materialId: 'm0', position: [i, 0, 0] })),
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: stats },
  );
  assert.equal(stats.meshCap, 112);
  assert.equal(stats.materialCap, 36);
  assert.equal(stats.canvasMapCap, 8);
  assert.equal(stats.postMergeDrawCap, 64);
  assert.equal(stats.postMergeDrawCalls, 4);
  assert.equal(stats.hasCapOverflow, false);
  assert.equal(diags.filter((d) => d.code === 'WEBGL3D_CAP_EXCEEDED').length, 0);

  // 4 atlases x 4 slots = 16 logical canvasMaps, only 4 GPU textures -> valid!
  const atlasStats = createEmptyWebgl3dHealthStats();
  const atlasDiags: Webgl3dValidationDiagnostic[] = [];
  const atlasMats = Array.from({ length: 16 }, (_, i) => ({
    id: `am_${i}`,
    canvasMap: {
      atlasId: `atlas_${Math.floor(i / 4)}`,
      atlasSlot: i % 4,
      layers: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#FFFFFF' }],
    },
  }));
  validateWebgl3dShotConfig({ materials: atlasMats }, '$.shots[1].webgl3d', atlasDiags, { statsAcc: atlasStats });
  assert.equal(atlasStats.logicalCanvasMaps, 16);
  assert.equal(atlasStats.maxCanvasMaps, 4);
  assert.equal(atlasStats.hasCapOverflow, false);

  // Overflow: 5 animated instanced meshes triggers cap warning
  const ovStats = createEmptyWebgl3dHealthStats();
  const ovDiags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      materials: [{ id: 'm0', color: '#FFFFFF' }],
      meshes: Array.from({ length: 5 }, (_, i) => ({
        id: `ai_${i}`,
        geometry: 'box',
        materialId: 'm0',
        instances: { count: 4, area: [2, 2, 2], motion: { mode: 'bob', bobAmp: 0.2 } },
      })),
    },
    '$.shots[2].webgl3d',
    ovDiags,
    { statsAcc: ovStats },
  );
  assert.equal(ovStats.animatedInstancedCount, 5);
  assert.equal(ovStats.hasCapOverflow, true);
  assert.ok(ovDiags.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED' && d.path.includes('instances.motion')));
});

test('Batch 1 Upgrade 1: hdriSky procedural sky dome/clouds, sharedWorldKey, and waterShader fresnel/foam parity', () => {
  // 1. Omitted sky dome extras remain disabled (100% legacy parity)
  const offSky = normalizeWebgl3dSkyDome({ topColor: '#0F172A' }, true);
  assert.equal(offSky.enabled, false);
  assert.equal(offSky.cloudsEnabled, false);
  assert.equal(offSky.sunSize, 0);
  assert.equal(offSky.starDensity, 0);

  // 2. Enabling sun/stars/clouds activates sky dome and clamps values
  const onSky = normalizeWebgl3dSkyDome(
    {
      sunDir: [0, 3, -4],
      sunSize: 0.8,
      sunHalo: 2,
      sunColor: '#FFE4B5',
      starDensity: 0.6,
      clouds: { coverage: 0.55, speed: 0.12, scale: 3.0, color: '#F8FAFC', opacity: 0.8 },
    },
    true,
  );
  assert.equal(onSky.enabled, true);
  assert.equal(onSky.cloudsEnabled, true);
  assert.equal(onSky.sunSize, 0.35);
  assert.equal(onSky.sunHalo, 1);
  assert.equal(onSky.starDensity, 0.6);
  assert.equal(onSky.cloudCoverage, 0.55);
  assert.ok(Math.abs(Math.hypot(...onSky.sunDir) - 1) < 1e-5);

  // 3. computeSharedWorldKey distinguishes mergeStatic
  const swNorm = normalizeWebgl3dSharedWorld('w1');
  const kOff = computeSharedWorldKey({ mergeStatic: false, meshes: [] }, swNorm, 540, 960, false);
  const kOn = computeSharedWorldKey({ mergeStatic: true, meshes: [] }, swNorm, 540, 960, false);
  assert.notEqual(kOff, kOn);

  // 4. Runtime harness mounts sky dome only when opaque (skipped on transparent/hybridSandwich)
  const opaqueHarness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  opaqueHarness.stepShot({
    shotId: 'sky_opaque',
    engineLayer: 'webgl_3d',
    webgl3d: {
      hdriSky: { topColor: '#0B1120', horizonColor: '#1E293B', sunDir: [0.3, 0.4, -0.8], starDensity: 0.5, clouds: true },
      meshes: [{ id: 'g', geometry: 'box', material: { color: '#94A3B8' } }],
    },
  });
  assert.equal(opaqueHarness.getStats().skyDomeEnabled, true);
  opaqueHarness.disposeWorld();

  const hybridHarness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  hybridHarness.stepShot({
    shotId: 'sky_hybrid',
    engineLayer: 'webgl_3d',
    webgl3d: {
      layerOrder: '2d_sky_3d_mid_2d_front',
      hdriSky: { topColor: '#0B1120', sunDir: [0.3, 0.4, -0.8], clouds: true },
      meshes: [{ id: 'g', geometry: 'box', material: { color: '#94A3B8' } }],
    },
  });
  assert.equal(hybridHarness.getStats().skyDomeEnabled, false);
  hybridHarness.disposeWorld();

  // 5. waterShader fresnelPower / foamWidth / foamColor omitted-is-identical parity
  const defaultWater = normalizeWebgl3dWaterShader(true);
  assert.equal(defaultWater.fresnelPower, null);
  assert.equal(defaultWater.foamWidth, 0);
  assert.equal(defaultWater.foamColor, '#FFFFFF');
  const foamWater = normalizeWebgl3dWaterShader({ fresnelPower: 4.5, foamWidth: 0.65, foamColor: '#E0F2FE' });
  assert.equal(foamWater.fresnelPower, 4.5);
  assert.equal(foamWater.foamWidth, 0.65);
  assert.equal(foamWater.foamColor, '#E0F2FE');

  // Verify plane water shader uniforms & foam blended before fog
  const waterHarness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  waterHarness.stepShot({
    shotId: 'water_foam_test',
    engineLayer: 'webgl_3d',
    webgl3d: {
      meshes: [
        {
          id: 'lake',
          geometry: 'plane',
          waterShader: { fresnelPower: 4.2, foamWidth: 0.5, foamColor: '#F0F9FF' },
        },
      ],
    },
  });
  const lakeGrp = waterHarness.state.meshIdToPivotGroup.get('lake');
  const lakeMesh = lakeGrp?.children[0] as THREE.Mesh | undefined;
  assert.ok(lakeMesh && lakeMesh.material instanceof THREE.ShaderMaterial);
  const wMat = lakeMesh.material as THREE.ShaderMaterial;
  assert.equal(wMat.uniforms.uFresnelPower.value, 4.2);
  assert.equal(wMat.uniforms.uFoamWidth.value, 0.5);
  assert.ok(wMat.fragmentShader.indexOf('uFoamColor') < wMat.fragmentShader.indexOf('if (uFogEnabled'));
  waterHarness.disposeWorld();

  // 6. Validator & AI Contract checks
  const diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      hdriSky: { sunSize: 2, sunHalo: 3, sunColor: '#123', starDensity: 2, clouds: { coverage: 2, speed: 5, scale: 0.1, opacity: 2, color: '#abc' } },
      meshes: [
        { id: 'w', geometry: 'plane', waterShader: { fresnelPower: 20, foamWidth: 2, foamColor: '#999' } },
      ],
    },
    '$.shots[0].webgl3d',
    diags,
  );
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_SKY_DOME_RANGE' && d.path.includes('sunSize')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_SKY_DOME_RANGE' && d.path.includes('starDensity')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_SKY_DOME_RANGE' && d.path.includes('clouds.coverage')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_WATER_RANGE' && d.path.includes('fresnelPower')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_WATER_RANGE' && d.path.includes('foamWidth')));
  assert.ok(diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('foamColor')));

  const contract = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contract.staticMerge).includes('mergeGroup'));
  assert.ok(String(contract.staticMerge).includes('48,000'));
  assert.ok(String(contract.hdriSky).includes('clouds'));
  assert.ok(String(contract.waterShader).includes('foamWidth'));
});

test('Batch 2 Unified HDR Post-FX: normalizers, composite shader, HalfFloat/DepthTexture, double-tonemap guard, hybrid alpha, disposal, live DOF focus, and validators', () => {
  // 1. Legacy bloom threshold (0.75) vs HDR bloom threshold (1.05) + upper clamp 2.5
  const legacyBloom = normalizeWebgl3dBloom({ enabled: true });
  assert.equal(legacyBloom.threshold, 0.75);
  const hdrBloom = normalizeWebgl3dBloom({ enabled: true }, { hdrDefaultThreshold: true });
  assert.equal(hdrBloom.threshold, 1.05);
  assert.equal(normalizeWebgl3dBloom({ threshold: 9.0 }).threshold, 2.5);

  // 2. Omitted postProcess & camera.dof keep useUnifiedHdrPipeline === false
  const ppOmitted = normalizeWebgl3dPostProcess(undefined, { enabled: true }, undefined);
  assert.equal(ppOmitted.useUnifiedHdrPipeline, false);
  assert.equal(ppOmitted.bloom.enabled, true);
  assert.equal(ppOmitted.bloom.threshold, 0.75);

  // Explicit postProcess enables HDR pipeline with default 1.05 bloom threshold
  const ppHdr = normalizeWebgl3dPostProcess({ bloom: true, colorGrade: { contrast: 1.2, vignette: 0.3 } }, undefined, undefined);
  assert.equal(ppHdr.useUnifiedHdrPipeline, true);
  assert.equal(ppHdr.bloom.threshold, 1.05);
  assert.equal(ppHdr.dof.enabled, false);
  assert.equal(ppHdr.colorGrade.enabled, true);
  assert.equal(ppHdr.colorGrade.contrast, 1.2);
  assert.equal(ppHdr.colorGrade.vignette, 0.3);

  // camera.dof alone opts into HDR pipeline cleanly
  const ppCamDof = normalizeWebgl3dPostProcess(undefined, undefined, { focusMeshId: 'hero', aperture: 0.8 });
  assert.equal(ppCamDof.useUnifiedHdrPipeline, true);
  assert.equal(ppCamDof.dof.enabled, true);
  assert.equal(ppCamDof.dof.focusMeshId, 'hero');
  assert.equal(ppCamDof.dof.aperture, 0.8);

  // Explicit postProcess: false disables everything
  const ppOff = normalizeWebgl3dPostProcess(false, true, { focusMeshId: 'hero' });
  assert.equal(ppOff.enabled, false);
  assert.equal(ppOff.useUnifiedHdrPipeline, false);

  // Clamps on DOF and colorGrade
  const dClamped = normalizeWebgl3dDof({ focusDistance: 999, aperture: 9, maxBlur: 0.5 });
  assert.equal(dClamped.focusDistance, 250);
  assert.equal(dClamped.aperture, 2.0);
  assert.equal(dClamped.maxBlur, 0.05);
  const cgNeutral = normalizeWebgl3dColorGrade(true);
  assert.equal(hasNonNeutralColorGrade(cgNeutral), false);

  // 3. Pure composite shader uniforms & GLSL contract (reserved Batch 7 slots strictly 0.0)
  const uniforms = buildPostFxCompositeUniforms({
    width: 540,
    height: 960,
    near: 0.1,
    far: 250,
    dof: ppCamDof.dof,
    colorGrade: ppHdr.colorGrade,
    toneMappingMode: 'aces',
    exposure: 1.1,
    transparentCanvas: true,
  });
  assert.equal(uniforms.uDofEnabled.value, 1.0);
  assert.equal(uniforms.uColorGradeEnabled.value, 1.0);
  assert.equal(uniforms.uTransparentCanvas.value, 1.0);
  assert.equal(uniforms.uFilmGrain.value, 0.0);
  assert.equal(uniforms.uChromaticAberration.value, 0.0);
  assert.equal(uniforms.uTime.value, 0.0);
  assert.ok(WEBGL3D_POST_FX_COMPOSITE_FRAG.includes('acesFilmicToneMap'));
  assert.ok(WEBGL3D_POST_FX_COMPOSITE_FRAG.includes('encodeLinearToSRGB'));
  assert.ok(WEBGL3D_POST_FX_COMPOSITE_FRAG.includes('uTransparentCanvas'));
  assert.ok(WEBGL3D_POST_FX_COMPOSITE_FRAG.includes('uDofEnabled'));

  // 4. Mock PostFxAddonConstructors verifying HalfFloat target, conditional DepthTexture, double-tonemap guard, and full disposal
  const createMockPostFx = (opts?: { throwOnRender?: boolean; includeShaderPass?: boolean }) => {
    const events: string[] = [];
    const seenToneMappings: number[] = [];
    let lastRenderTarget: THREE.WebGLRenderTarget | undefined;
    let lastCompositeUniforms: Record<string, { value: unknown }> | null = null;
    const disposeCounts = {
      composer: 0,
      bloom: 0,
      composite: 0,
      compositeMat: 0,
      rt1: 0,
      rt2: 0,
    };
    const addons: PostFxAddonConstructors = {
      EffectComposer: class MockComposer {
        renderer: THREE.WebGLRenderer;
        renderTarget1: THREE.WebGLRenderTarget;
        renderTarget2: THREE.WebGLRenderTarget;
        constructor(renderer: THREE.WebGLRenderer, rt?: THREE.WebGLRenderTarget) {
          this.renderer = renderer;
          lastRenderTarget = rt;
          const origRtDispose = rt?.dispose?.bind(rt);
          this.renderTarget1 = (rt ?? ({ dispose: () => { disposeCounts.rt1 += 1; } } as unknown as THREE.WebGLRenderTarget));
          if (rt) {
            rt.dispose = () => {
              disposeCounts.rt1 += 1;
              origRtDispose?.();
            };
          }
          this.renderTarget2 = {
            dispose: () => {
              disposeCounts.rt2 += 1;
            },
          } as unknown as THREE.WebGLRenderTarget;
        }
        addPass(p: unknown) {
          events.push(`addPass:${(p as { __kind?: string }).__kind ?? 'unknown'}`);
        }
        setSize(w: number, h: number) {
          events.push(`setSize:${w}x${h}`);
        }
        render() {
          seenToneMappings.push(this.renderer.toneMapping);
          if (opts?.throwOnRender) throw new Error('boom');
        }
        dispose() {
          disposeCounts.composer += 1;
        }
      },
      RenderPass: class MockRenderPass {
        __kind = 'render';
      },
      UnrealBloomPass: class MockBloomPass {
        __kind = 'bloom';
        resolution: THREE.Vector2;
        strength: number;
        radius: number;
        threshold: number;
        constructor(res: THREE.Vector2, strength: number, radius: number, threshold: number) {
          this.resolution = res;
          this.strength = strength;
          this.radius = radius;
          this.threshold = threshold;
        }
        dispose() {
          disposeCounts.bloom += 1;
        }
      },
      ...(opts?.includeShaderPass === false
        ? {}
        : {
            ShaderPass: class MockShaderPass {
              __kind = 'composite';
              uniforms: Record<string, { value: unknown }>;
              material: { uniforms: Record<string, { value: unknown }>; dispose: () => void };
              constructor(shader: { uniforms: Record<string, { value: unknown }> }) {
                this.uniforms = Object.fromEntries(
                  Object.entries(shader.uniforms).map(([k, v]) => [k, { value: v.value }]),
                );
                this.material = {
                  uniforms: this.uniforms,
                  dispose: () => {
                    disposeCounts.compositeMat += 1;
                  },
                };
                lastCompositeUniforms = this.uniforms;
              }
              dispose() {
                disposeCounts.composite += 1;
              }
            },
          }),
    };
    return {
      addons,
      events,
      seenToneMappings,
      disposeCounts,
      getLastRenderTarget: () => lastRenderTarget,
      getLastCompositeUniforms: () => lastCompositeUniforms,
    };
  };

  const mockRenderer = {
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.25,
  } as unknown as THREE.WebGLRenderer;
  const mockScene = new THREE.Scene();
  const mockCam = new THREE.PerspectiveCamera(45, 9 / 16, 0.1, 250);

  // Missing ShaderPass or supportsHalfFloat: false returns null cleanly
  const noSp = createMockPostFx({ includeShaderPass: false });
  assert.equal(
    buildUnifiedHdrPostFxComposer(THREE, mockRenderer, mockScene, mockCam, 540, 960, ppHdr, noSp.addons, { supportsHalfFloat: true }),
    null,
  );
  const withSp = createMockPostFx();
  assert.equal(
    buildUnifiedHdrPostFxComposer(THREE, mockRenderer, mockScene, mockCam, 540, 960, ppHdr, withSp.addons, { supportsHalfFloat: false }),
    null,
  );

  // Without DOF: HalfFloatType target allocated, NO DepthTexture
  const noDofMock = createMockPostFx();
  const noDofHandle = buildUnifiedHdrPostFxComposer(
    THREE,
    mockRenderer,
    mockScene,
    mockCam,
    540,
    960,
    ppHdr,
    noDofMock.addons,
    { supportsHalfFloat: true, transparentCanvas: true, toneMappingMode: 'aces', exposure: 1.25 },
  );
  assert.ok(noDofHandle);
  assert.equal(noDofHandle.isHdrPipeline, true);
  assert.equal(noDofHandle.hasDepthTexture, false);
  assert.equal(noDofHandle.renderTargetFormat, 'HalfFloat');
  assert.equal(noDofMock.getLastRenderTarget()?.texture.type, THREE.HalfFloatType);
  assert.equal(noDofMock.getLastRenderTarget()?.depthTexture, null);
  assert.equal(noDofMock.getLastCompositeUniforms()?.uTransparentCanvas.value, 1.0);
  noDofHandle.render(540, 960);
  assert.deepEqual(noDofMock.seenToneMappings, [THREE.NoToneMapping]);
  assert.equal(mockRenderer.toneMapping, THREE.ACESFilmicToneMapping);
  assert.equal(mockRenderer.toneMappingExposure, 1.25);
  noDofHandle.dispose();
  assert.equal(noDofMock.disposeCounts.bloom, 1);
  assert.equal(noDofMock.disposeCounts.composite, 1);
  assert.equal(noDofMock.disposeCounts.compositeMat, 1);
  assert.equal(noDofMock.disposeCounts.rt1, 1);
  assert.equal(noDofMock.disposeCounts.rt2, 1);
  assert.equal(noDofMock.disposeCounts.composer, 1);

  // With DOF: DepthTexture allocated and toneMapping still restored even if render throws
  const throwMock = createMockPostFx({ throwOnRender: true });
  const dofHandle = buildUnifiedHdrPostFxComposer(
    THREE,
    mockRenderer,
    mockScene,
    mockCam,
    540,
    960,
    ppCamDof,
    throwMock.addons,
    { supportsHalfFloat: true },
  );
  assert.ok(dofHandle);
  assert.equal(dofHandle.hasDepthTexture, true);
  assert.ok(throwMock.getLastRenderTarget()?.depthTexture instanceof THREE.DepthTexture);
  assert.throws(() => dofHandle.render(540, 960));
  assert.equal(mockRenderer.toneMapping, THREE.ACESFilmicToneMapping);
  assert.equal(mockRenderer.toneMappingExposure, 1.25);
  dofHandle.dispose();

  // 5. Headless harness: draft & software GL bypass; GPU+HalfFloat mounts HDR even on hybridSandwich; live DOF focus tracks world pos; mergeStatic excludes postProcess.dof.focusMeshId
  const draftMock = createMockPostFx();
  const draftHarness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, {
    postFxAddons: draftMock.addons,
    supportsHalfFloat: true,
    isSoftwareGl: false,
  });
  draftHarness.stepShot({
    shotId: 'pp_draft',
    engineLayer: 'webgl_3d',
    webgl3d: {
      quality: 'draft',
      postProcess: { bloom: true, dof: { focusMeshId: 'hero' }, colorGrade: { contrast: 1.15 } },
      meshes: [{ id: 'hero', geometry: 'box' }],
    },
  });
  assert.equal(draftHarness.getStats().isHdrPostFx, false);
  draftHarness.disposeWorld();

  const gpuMock = createMockPostFx();
  const gpuHarness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, {
    postFxAddons: gpuMock.addons,
    supportsHalfFloat: true,
    isSoftwareGl: false,
  });
  gpuHarness.stepShot({
    shotId: 'pp_gpu_hybrid',
    engineLayer: 'webgl_3d',
    webgl3d: {
      quality: 'master',
      layerOrder: '2d_sky_3d_mid_2d_front',
      mergeStatic: true,
      camera: { position: [0, 0, 10], target: [0, 0, 0] },
      postProcess: {
        bloom: true,
        dof: { focusMeshId: 'hero_target', aperture: 0.7 },
        colorGrade: { saturation: 1.1 },
      },
      meshes: [
        { id: 'hero_target', geometry: 'box', position: [0, 0, 2], materialId: 'm1' },
        { id: 'bg_1', geometry: 'box', position: [-3, 0, -5], materialId: 'm1' },
        { id: 'bg_2', geometry: 'box', position: [3, 0, -5], materialId: 'm1' },
      ],
      materials: [{ id: 'm1', color: '#38BDF8' }],
    },
  });
  assert.equal(gpuHarness.getStats().isHdrPostFx, true);
  assert.equal(gpuHarness.getStats().hasDepthTexture, true);
  assert.ok(gpuHarness.state.meshIdToPivotGroup.has('hero_target'), 'postProcess.dof.focusMeshId must be excluded from mergeStatic');
  const dist1 = gpuHarness.updateDofFocus('hero_target');
  assert.ok(dist1 !== null && Math.abs(dist1 - 8) < 1e-4);
  gpuHarness.state.meshIdToPivotGroup.get('hero_target')!.position.set(0, 0, -4);
  const dist2 = gpuHarness.updateDofFocus('hero_target');
  assert.ok(dist2 !== null && Math.abs(dist2 - 14) < 1e-4);
  assert.ok(Math.abs(Number(gpuMock.getLastCompositeUniforms()?.uFocusDistance.value) - 14) < 1e-4);
  gpuHarness.disposeWorld();

  // 6. computeSharedWorldKey reacts to postProcess / camera.dof
  const swNorm = normalizeWebgl3dSharedWorld({ id: 'w1', reuse: true });
  const kBase = computeSharedWorldKey({ meshes: [] }, swNorm, 540, 960, false);
  const kPp = computeSharedWorldKey({ meshes: [], postProcess: { bloom: true } }, swNorm, 540, 960, false);
  const kDof = computeSharedWorldKey({ meshes: [], camera: { dof: { focusMeshId: 'hero' } } }, swNorm, 540, 960, false);
  assert.notEqual(kBase, kPp);
  assert.notEqual(kBase, kDof);

  // 7. Validator & _aiBuilderContract checks (preserving UnrealBloomPass & 8 canvasMaps)
  const diags: Webgl3dValidationDiagnostic[] = [];
  const acc = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      postProcess: {
        bloom: { threshold: 4.0, opacity: 1.5, color: '#bad' },
        dof: { focusDistance: 500, aperture: 5, maxBlur: 0.2 },
        colorGrade: { contrast: 3, saturation: 5, temperature: 2, tint: -2, vignette: 2, shadowTint: '#123', highlightTint: '#xyz' },
      },
    },
    '$.shots[0].webgl3d',
    diags,
    { statsAcc: acc },
  );
  assert.equal(acc.bloomEnabled, true);
  assert.ok(diags.some((d) => d.path.includes('postProcess.bloom.threshold')));
  assert.ok(diags.some((d) => d.path.includes('postProcess.dof.focusDistance')));
  assert.ok(diags.some((d) => d.path.includes('postProcess.colorGrade.shadowTint') && d.code === 'WEBGL3D_INVALID_HEX6'));
  assert.ok(diags.some((d) => d.path.includes('postProcess.colorGrade.contrast')));

  const contractW = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(contractW.selectiveBloom).includes('UnrealBloomPass'));
  assert.ok(String(contractW.postProcess).includes('HalfFloatType'));
  assert.ok(String(contractW.mobileNote).includes('8 canvasMaps'));
});

test('Batch 3: camera.impulse, post-springFollow lookAtMeshId/DOF, audio SFX/ambientBed/ducking, and validator/contract', () => {
  // 1. normalizeWebgl3dCameraImpulses: default OFF, single/array, cap 16, clamps
  assert.deepEqual(normalizeWebgl3dCameraImpulses(undefined), []);
  assert.deepEqual(normalizeWebgl3dCameraImpulses(false), []);
  const single = normalizeWebgl3dCameraImpulses({
    atSec: 1.2,
    ampPos: 9.0,
    ampRotDeg: 45,
    freq: 99,
    damping: 0.01,
  });
  assert.equal(single.length, 1);
  assert.equal(single[0].atSec, 1.2);
  assert.equal(single[0].ampPos, 2.0);
  assert.equal(single[0].ampRotDeg, 15);
  assert.equal(single[0].freq, 30);
  assert.equal(single[0].damping, 0.2);
  const capped = normalizeWebgl3dCameraImpulses(
    Array.from({ length: 24 }, (_, i) => ({ atSec: i * 0.1 })),
  );
  assert.equal(capped.length, WEBGL3D_MAX_CAMERA_IMPULSES);

  // 2. evaluateWebgl3dCameraImpulsesInto: zero before trigger, deterministic scrub, decay, precedence, zero-alloc
  const out: Webgl3dCameraImpulseOut = {
    posX: 0,
    posY: 0,
    posZ: 0,
    pitchDeg: 0,
    yawDeg: 0,
    rollDeg: 0,
  };
  const imps = normalizeWebgl3dCameraImpulses([
    { atSec: 2.0, atWord: 'boom', atT: 0.1, ampPos: 0.5, ampRotDeg: 4.0, freq: 8.0, damping: 4.0, seed: 2.0 },
  ]);
  const wordResolver = (w: string | Record<string, unknown>) => (w === 'boom' ? 1.0 : null);
  // Before atSec=2.0 (atSec wins over atWord=1.0 and atT*4=0.4)
  const retBefore = evaluateWebgl3dCameraImpulsesInto(imps, 1.5, 4.0, wordResolver, out);
  assert.equal(retBefore, out);
  assert.equal(out.posX, 0);
  assert.equal(out.rollDeg, 0);
  // Forward then backward scrub gives bit-identical output
  evaluateWebgl3dCameraImpulsesInto(imps, 2.08, 4.0, wordResolver, out);
  const snapPeak = { ...out };
  const peakMag = Math.hypot(snapPeak.posX, snapPeak.posY, snapPeak.posZ) + Math.abs(snapPeak.rollDeg);
  assert.ok(peakMag > 0.1);
  evaluateWebgl3dCameraImpulsesInto(imps, 3.2, 4.0, wordResolver, out);
  const lateMag = Math.hypot(out.posX, out.posY, out.posZ) + Math.abs(out.rollDeg);
  assert.ok(lateMag < peakMag * 0.2, 'impulse must decay exponentially');
  evaluateWebgl3dCameraImpulsesInto(imps, 2.08, 4.0, wordResolver, out);
  assert.deepEqual(out, snapPeak);

  // atWord > atT precedence when atSec is omitted
  const wordImp = normalizeWebgl3dCameraImpulses([{ atWord: 'boom', atT: 0.9, ampPos: 0.4 }]);
  evaluateWebgl3dCameraImpulsesInto(wordImp, 0.5, 4.0, wordResolver, out);
  assert.equal(out.posX, 0);
  evaluateWebgl3dCameraImpulsesInto(wordImp, 1.05, 4.0, wordResolver, out);
  assert.ok(Math.hypot(out.posX, out.posY, out.posZ) > 0.01);

  // 3. normalizeWebgl3dLookAtMeshId + staticMerge exclusion + post-springFollow live tracking
  assert.equal(normalizeWebgl3dLookAtMeshId({ lookAtMeshId: '  hero_head  ' }), 'hero_head');
  assert.equal(normalizeWebgl3dLookAtMeshId({}), null);
  const dynEx = collectDynamicExcludedMeshIds({
    camera: { lookAtMeshId: 'hero_head' },
    meshes: [{ id: 'hero_head' }, { id: 'pillar' }],
  } as Record<string, unknown>);
  assert.ok(dynEx.has('hero_head'), 'camera.lookAtMeshId must be excluded from mergeStatic');

  const mockPostFxAddons: PostFxAddonConstructors = {
    EffectComposer: class MockComposer {
      renderTarget1: THREE.WebGLRenderTarget;
      renderTarget2: THREE.WebGLRenderTarget;
      constructor(_r: THREE.WebGLRenderer, rt?: THREE.WebGLRenderTarget) {
        this.renderTarget1 = rt ?? ({ dispose() {} } as unknown as THREE.WebGLRenderTarget);
        this.renderTarget2 = { dispose() {} } as unknown as THREE.WebGLRenderTarget;
      }
      addPass() {}
      setSize() {}
      render() {}
      dispose() {}
    },
    RenderPass: class MockRenderPass {},
    UnrealBloomPass: class MockBloom {
      resolution: THREE.Vector2;
      strength: number;
      radius: number;
      threshold: number;
      constructor(resolution: THREE.Vector2, strength: number, radius: number, threshold: number) {
        this.resolution = resolution;
        this.strength = strength;
        this.radius = radius;
        this.threshold = threshold;
      }
      dispose() {}
    },
    ShaderPass: class MockShaderPass {
      uniforms: Record<string, { value: unknown }>;
      material: { dispose(): void };
      constructor(shader: { uniforms: Record<string, { value: unknown }> }) {
        this.uniforms = Object.fromEntries(
          Object.entries(shader.uniforms).map(([k, v]) => [k, { value: v.value }]),
        );
        this.material = { dispose() {} };
      }
      dispose() {}
    },
  };
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE, {
    postFxAddons: mockPostFxAddons,
    supportsHalfFloat: true,
    isSoftwareGl: false,
  });
  harness.stepShot(
    {
      shotId: 'b3_s1',
      engineLayer: 'webgl_3d',
      webgl3d: {
        quality: 'master',
        mergeStatic: true,
        camera: { position: [0, 2, 10], lookAtMeshId: 'hero_target', dof: { focusMeshId: 'hero_target' } },
        postProcess: { dof: { enabled: true, focusMeshId: 'hero_target', aperture: 0.5 } },
        meshes: [
          { id: 'hero_target', geometry: 'box', position: [0, 1, 2], materialId: 'm1' },
          { id: 'bg_1', geometry: 'box', position: [-3, 0, -4], materialId: 'm1' },
          { id: 'bg_2', geometry: 'box', position: [3, 0, -4], materialId: 'm1' },
        ],
        materials: [{ id: 'm1', color: '#F59E0B' }],
      },
    },
    540,
    960,
  );
  assert.ok(harness.state.meshIdToPivotGroup.has('hero_target'));
  const r1 = harness.applyPostSpringLookAtAndDof('hero_target', 'hero_target');
  assert.ok(r1.lookAtY !== null && r1.focusDist !== null);
  harness.state.meshIdToPivotGroup.get('hero_target')!.position.set(0, 4, -2);
  const r2 = harness.applyPostSpringLookAtAndDof('hero_target', 'hero_target');
  assert.ok(r2.lookAtY !== null && r1.lookAtY !== null && r2.lookAtY > r1.lookAtY);
  assert.ok(r2.focusDist !== null && r1.focusDist !== null && r2.focusDist > r1.focusDist);
  // Backward scrub restores exact r1 distance & aim
  harness.state.meshIdToPivotGroup.get('hero_target')!.position.set(0, 1, 2);
  const rBack = harness.applyPostSpringLookAtAndDof('hero_target', 'hero_target');
  assert.equal(rBack.lookAtY, r1.lookAtY);
  assert.ok(rBack.focusDist !== null && r1.focusDist !== null && Math.abs(rBack.focusDist - r1.focusDist) < 1e-6);
  harness.disposeWorld();

  // 4. proceduralAudioEngine: ducking defaults bit-identical, ambientBed, sfxEvents, peak ceiling
  const dDef = normalizeAudioDucking(undefined);
  assert.equal(dDef.bgmSpeechGain, 0.12);
  assert.equal(dDef.bgmPauseGain, 0.34);
  assert.equal(dDef.sfxSpeechGain, 0.62);
  assert.equal(dDef.hasExplicitBgmPauseGain, false);
  assert.deepEqual(
    { bgmSpeechGain: dDef.bgmSpeechGain, bgmPauseGain: dDef.bgmPauseGain, sfxSpeechGain: dDef.sfxSpeechGain },
    DEFAULT_AUDIO_DUCKING,
  );
  const dOver = normalizeAudioDucking({ bgmSpeechGain: 1.5, bgmPauseGain: -0.2, sfxSpeechGain: 0.45 });
  assert.equal(dOver.bgmSpeechGain, 1);
  assert.equal(dOver.bgmPauseGain, 0);
  assert.equal(dOver.sfxSpeechGain, 0.45);
  assert.equal(dOver.hasExplicitBgmPauseGain, true);

  assert.equal(normalizeAmbientBed(undefined), null);
  assert.equal(normalizeAmbientBed(false), null);
  assert.equal(normalizeAmbientBed('none'), null);
  const bedStr = normalizeAmbientBed('rain');
  assert.equal(bedStr?.kind, 'rain');
  const bedObj = normalizeAmbientBed({ kind: 'ocean', volume: 2.0, filterHz: 99999 });
  assert.equal(bedObj?.kind, 'ocean');
  assert.equal(bedObj?.volume, 0.6);
  assert.equal(bedObj?.filterHz, 8000);

  assert.equal(resolveStudioSfxKindAlias('bell'), 'temple_bell');
  assert.equal(resolveStudioSfxKindAlias('chime'), 'sparkle');
  assert.equal(resolveStudioSfxKindAlias('impact'), 'thunder');
  const sfxCues = normalizeSfxEventsToCues(
    [
      { kind: 'bell', atSec: 0.5, volume: 0.8 },
      { kind: 'chime', atWord: 'light', atT: 0.9, volume: 1.8 },
      { kind: 'impact', atT: 0.5 },
      ...Array.from({ length: 80 }, () => ({ kind: 'pop', atSec: 1.0 })),
    ],
    10,
    (evt) => (evt.atWord === 'light' ? 2.2 : null),
  );
  assert.equal(sfxCues.length, 64);
  assert.equal(sfxCues[0].kind, 'temple_bell');
  assert.equal(sfxCues[0].timeSec, 0.5);
  assert.equal(sfxCues[1].kind, 'sparkle');
  assert.equal(sfxCues[1].timeSec, 2.2);
  assert.equal(sfxCues[1].volume, 1);
  assert.equal(sfxCues[2].kind, 'thunder');
  assert.equal(sfxCues[2].timeSec, 5.0);

  const hotBuf = new Float32Array(2048);
  for (let i = 0; i < hotBuf.length; i++) hotBuf[i] = Math.sin(i * 0.1) * 1.4;
  const lim = applySoftLimiterAndNormalizeMinus14Lufs([hotBuf], undefined, MASTER_PEAK_CEILING);
  assert.ok(lim.peakAfter <= MASTER_PEAK_CEILING + 1e-6);

  // 5. collectResolvedBlueprintSfxEvents resolves atWord against matching scene caption words
  const resolved = collectResolvedBlueprintSfxEvents(
    {
      audio: {
        sfxEvents: [
          { kind: 'impact', atWord: 'thunder', volume: 0.7 },
          { kind: 'chime', atSec: 1.2 },
        ],
      },
    } as never,
    [
      {
        startSec: 0,
        durationSec: 4,
        cleanNarration: 'Calm morning sky opens wide',
        scene: { customAnim: { blueprintShot: { sfxEvents: [{ kind: 'bell', atT: 0.5 }] } } },
        words: [
          { text: 'Calm', startNorm: 0.05, endNorm: 0.15 },
          { text: 'morning', startNorm: 0.175, endNorm: 0.3 },
        ],
      },
      {
        startSec: 4,
        durationSec: 4,
        cleanNarration: 'Then sudden thunder shakes the valley',
        scene: { customAnim: {} },
        words: [
          { text: 'Then', startNorm: 0.025, endNorm: 0.1 },
          { text: 'thunder', startNorm: 0.375, endNorm: 0.525 },
        ],
      },
    ] as never,
    8,
  );
  const thunderEvt = resolved.find((e) => e.kind === 'impact');
  assert.ok(thunderEvt && typeof thunderEvt.atSec === 'number' && thunderEvt.atSec >= 5.0 && thunderEvt.atSec <= 6.2);
  const bellEvt = resolved.find((e) => e.kind === 'bell');
  assert.ok(bellEvt && bellEvt.atSec === 2.0);

  // 6. Validator & _aiBuilderContract checks (preserving UnrealBloomPass & 8 canvasMaps)
  const b3Diags: Webgl3dValidationDiagnostic[] = [];
  const b3Acc = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      camera: {
        lookAtMeshId: 'missing_target',
        impulse: [
          { atSec: -1, ampPos: 5.0, ampRotDeg: 30, freq: 50, damping: 0.05, atT: 2.0 },
          ...Array.from({ length: 17 }, () => ({ atSec: 0.5 })),
        ],
      },
      meshes: [{ id: 'box1', geometry: 'box' }],
    },
    '$.shots[0].webgl3d',
    b3Diags,
    { statsAcc: b3Acc },
  );
  assert.equal(b3Acc.hasCapOverflow, true);
  assert.ok(b3Diags.some((d) => d.path.includes('camera.lookAtMeshId') && d.code === 'WEBGL3D_MISSING_CAMERA_TARGET'));
  assert.ok(b3Diags.some((d) => d.path.includes('camera.impulse[0].ampPos')));
  assert.ok(b3Diags.some((d) => d.path.includes('camera.impulse[0].atSec')));
  assert.ok(b3Diags.some((d) => d.path.includes('camera.impulse') && d.code === 'WEBGL3D_CAP_EXCEEDED'));

  const contractFull = createCompactAiBuilderContract().optionalAddons as Record<string, Record<string, unknown>>;
  assert.ok(String(contractFull.webgl3d.selectiveBloom).includes('UnrealBloomPass'));
  assert.ok(String(contractFull.webgl3d.mobileNote).includes('8 canvasMaps'));
  assert.ok(String(contractFull.webgl3d.cameraImpulse).includes('damped-sine'));
  assert.ok(String(contractFull.webgl3d.cameraLookAt).includes('springFollow'));
  assert.ok(String(contractFull.audioMix.schema).includes('ambientBed'));
});

test('Batch 4 Ultra Mode: expanded 2D/2.5D/3D caps, SW-GL demotion, dual shadow lights, validator denominators, and legacy parity', () => {
  // 1. Ultra GPU caps
  const ultraMerged = resolveWebgl3dTierCaps('ultra', true, false);
  assert.equal(ultraMerged.effectiveQuality, 'ultra');
  assert.equal(ultraMerged.demotedFromUltra, false);
  assert.equal(ultraMerged.diagnostic, null);
  assert.equal(ultraMerged.resolutionScaleCap, 1.0);
  assert.equal(ultraMerged.shadowMapSize, 2048);
  assert.equal(ultraMerged.maxShadowLights, 2);
  assert.equal(ultraMerged.maxLights, 10);
  assert.equal(ultraMerged.maxMeshes, 320);
  assert.equal(ultraMerged.maxPostMergeDrawCalls, 128);
  assert.equal(ultraMerged.maxMaterials, 64);
  assert.equal(ultraMerged.maxInstancedMeshes, 24);
  assert.equal(ultraMerged.maxAnimatedInstancedMeshes, 8);
  assert.equal(ultraMerged.maxInstancesPerMesh, 256);
  assert.equal(ultraMerged.maxCanvasMapsGpu, 16);
  assert.equal(ultraMerged.maxLogicalCanvasMaps, 64);
  assert.equal(ultraMerged.maxCanvasTexSize, 1024);
  assert.equal(ultraMerged.maxParticleSystems, 8);
  assert.equal(ultraMerged.maxParticlesPerSystem, 320);
  assert.equal(ultraMerged.maxClothShaders, 16);
  assert.equal(ultraMerged.maxWaterShaders, 4);
  assert.equal(ultraMerged.maxWorldAnchors, 32);

  const ultraUnmerged = resolveWebgl3dTierCaps('ultra', false, false);
  assert.equal(ultraUnmerged.maxMeshes, 128);

  // 2. Ultra -> Balanced software-GL auto-demotion with non-blocking diagnostic
  const ultraSw = resolveWebgl3dTierCaps('ultra', true, true);
  assert.equal(ultraSw.effectiveQuality, 'balanced');
  assert.equal(ultraSw.demotedFromUltra, true);
  assert.ok(typeof ultraSw.diagnostic === 'string' && ultraSw.diagnostic.toLowerCase().includes('demot'));
  assert.equal(ultraSw.resolutionScaleCap, 0.65);
  assert.equal(ultraSw.shadowMapSize, 512);
  assert.equal(ultraSw.maxShadowLights, 1);
  assert.equal(ultraSw.maxMeshes, 112);
  assert.equal(ultraSw.maxInstancesPerMesh, 96);
  assert.equal(resolveWebgl3dMeshCap({ qualityMode: 'ultra', mergeStatic: false, isSoftwareGl: true }), 64);

  // 3. Regression lock for draft / balanced / master / omitted
  for (const mode of ['draft', 'balanced', 'master', null] as const) {
    const caps = resolveWebgl3dTierCaps(mode, false, false);
    assert.equal(caps.demotedFromUltra, false);
    assert.equal(caps.maxShadowLights, 1);
    assert.ok(caps.resolutionScaleCap <= 0.75);
    assert.ok(caps.maxCanvasTexSize <= 512);
    assert.equal(caps.maxLights, 6);
    assert.equal(caps.maxMaterials, 36);
    assert.equal(caps.maxParticleSystems, 4);
    assert.equal(caps.maxParticlesPerSystem, 160);
    assert.equal(caps.maxClothShaders, 8);
    assert.equal(caps.maxWaterShaders, 2);
    assert.equal(caps.maxWorldAnchors, 16);
  }
  assert.equal(resolveWebgl3dTierCaps(null, false, false).maxInstancesPerMesh, 128);

  // 4. Shadow map clamping, quality normalizer, dual shadow lights, 1024px canvasMap, particles, anchors
  assert.equal(normalizeWebgl3dQuality('ultra').mode, 'ultra');
  assert.equal(clampShadowMapSize(2048, 2048), 2048);
  assert.equal(clampShadowMapSize(2048), 1024);

  const shadowLights = [
    { type: 'ambient', castShadow: true },
    { type: 'directional', castShadow: true },
    { type: 'spot', castShadow: true },
    { type: 'point', castShadow: true },
  ] as const;
  assert.deepEqual(resolveWebgl3dShadowLightIndices(shadowLights, 2), [1, 2]);
  assert.deepEqual(resolveWebgl3dShadowLightIndices(shadowLights, 1), [1]);
  assert.equal(resolveWebgl3dShadowLightIndex(shadowLights), 1);

  const ultraTex = normalizeWebgl3dCanvasMap(
    { size: 1024, layers: [{ kind: 'rect', fill: '#334155', x: 0, y: 0, w: 1, h: 1 }] },
    { maxTexSize: 1024 },
  );
  const legacyTex = normalizeWebgl3dCanvasMap(
    { size: 1024, layers: [{ kind: 'rect', fill: '#334155', x: 0, y: 0, w: 1, h: 1 }] },
  );
  assert.equal(ultraTex?.size, 1024);
  assert.equal(legacyTex?.size, 512);

  const ultraParticles = normalizeWebgl3dParticleSystems(
    Array.from({ length: 8 }, () => ({ preset: 'embers', count: 320 })),
    { maxSystems: 8, maxParticlesPerSystem: 320 },
  );
  assert.equal(ultraParticles.length, 8);
  assert.equal(ultraParticles[0].count, 320);

  const ultraAnchors = normalizeWebgl3dWorldAnchors(
    Array.from({ length: 32 }, (_, i) => ({ id: `a_${i}`, label: `A${i}`, position: [0, 0, 0] })),
    32,
  );
  assert.equal(ultraAnchors.length, 32);

  // 5. assetRef expander honors ultra 64 materials & 320 meshes
  const ultraMaterials = Array.from({ length: 48 }, (_, i) => ({ id: `um_${i}`, color: '#94A3B8' }));
  const expanded = expandWebgl3dAssetRefs(
    {
      quality: 'ultra',
      mergeStatic: true,
      materials: ultraMaterials,
      meshes: Array.from({ length: 180 }, (_, i) => ({
        id: `m_${i}`,
        geometry: 'box',
        materialId: `um_${i % 48}`,
      })),
    },
    {},
    '$.shots[0].webgl3d',
  );
  assert.equal(expanded.diagnostics.filter((d) => d.code === 'WEBGL3D_CAP_EXCEEDED').length, 0);

  // 6. 2D/2.5D blueprint bounds & importer max bytes
  assert.deepEqual(resolveBlueprintContractBounds('simple'), BLUEPRINT_CONTRACT_BOUNDS);
  assert.deepEqual(resolveBlueprintContractBounds('pro'), BLUEPRINT_CONTRACT_BOUNDS);
  assert.deepEqual(resolveBlueprintContractBounds('ultra'), ULTRA_BLUEPRINT_CONTRACT_BOUNDS);
  assert.equal(ULTRA_BLUEPRINT_CONTRACT_BOUNDS.maxCharactersPerShot, 48);
  assert.equal(ULTRA_BLUEPRINT_CONTRACT_BOUNDS.maxPropsPerShot, 128);
  assert.equal(ULTRA_BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes, 2400);
  assert.equal(ULTRA_BLUEPRINT_CONTRACT_BOUNDS.maxBackgroundShapes, 1200);
  assert.equal(ULTRA_BLUEPRINT_CONTRACT_BOUNDS.maxCameraKeyframes, 96);
  assert.equal(ULTRA_BLUEPRINT_CONTRACT_BOUNDS.maxParticleEmitters, 32);
  assert.equal(ULTRA_BLUEPRINT_CONTRACT_BOUNDS.maxParticlesPerEmitter, 400);
  assert.equal(ULTRA_BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes, 26_214_400);
  assert.equal(BLUEPRINT_CONTRACT_BOUNDS.maxEntityShapes, 1200);
  assert.equal(BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes, 10_485_760);

  // 7. Validator: valid high-cap ultra shot passes cleanly & sets dynamic denominators
  const okDiags: Webgl3dValidationDiagnostic[] = [];
  const okStats = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      quality: 'ultra',
      mergeStatic: true,
      resolutionScale: 1.0,
      lights: Array.from({ length: 10 }, (_, i) => ({
        type: i < 2 ? 'directional' : 'point',
        castShadow: i < 2,
        shadowMapSize: 2048,
      })),
      materials: Array.from({ length: 16 }, (_, i) => ({
        id: `m_${i}`,
        canvasMap: { size: 1024, layers: [{ kind: 'rect', color: '#475569', x: 0, y: 0, w: 1, h: 1 }] },
      })),
      particles3d: Array.from({ length: 8 }, () => ({ preset: 'embers', count: 320 })),
      worldAnchors: Array.from({ length: 32 }, (_, i) => ({ id: `a_${i}`, label: `A${i}` })),
      meshes: Array.from({ length: 200 }, (_, i) => ({
        id: `u_${i}`,
        geometry: 'box',
        materialId: `m_${i % 16}`,
        ...(i < 4 ? { waterShader: true } : {}),
        ...(i >= 4 && i < 20 ? { clothWave: true } : {}),
        ...(i >= 20 && i < 44 ? { instances: { count: 256 } } : {}),
      })),
    },
    '$.shots[0].webgl3d',
    okDiags,
    { statsAcc: okStats },
  );
  assert.equal(okDiags.filter((d) => d.code === 'WEBGL3D_CAP_EXCEEDED').length, 0);
  assert.equal(okDiags.filter((d) => d.code === 'WEBGL3D_RESOLUTION_CLAMPED').length, 0);
  assert.equal(okDiags.filter((d) => d.code === 'WEBGL3D_SHADOW_MAP_CLAMPED').length, 0);
  assert.equal(okDiags.filter((d) => d.code === 'WEBGL3D_CANVAS_SIZE_RANGE').length, 0);
  assert.equal(okStats.meshCap, 320);
  assert.equal(okStats.lightCap, 10);
  assert.equal(okStats.canvasMapCap, 16);
  assert.equal(okStats.materialCap, 64);
  assert.equal(okStats.waterShaderCap, 4);
  assert.equal(okStats.clothShaderCap, 16);
  assert.equal(okStats.particleSystemCap, 8);
  assert.equal(okStats.instancedMeshCap, 24);
  assert.equal(okStats.worldAnchorCap, 32);
  assert.equal(okStats.shadowLightCap, 2);

  // 8. Validator: ultra overflow triggers warnings & hasCapOverflow
  const overDiags: Webgl3dValidationDiagnostic[] = [];
  const overStats = createEmptyWebgl3dHealthStats();
  validateWebgl3dShotConfig(
    {
      quality: 'ultra',
      mergeStatic: true,
      lights: Array.from({ length: 11 }, () => ({ type: 'point', castShadow: true })),
      particles3d: Array.from({ length: 9 }, () => ({ preset: 'embers', count: 400 })),
      worldAnchors: Array.from({ length: 33 }, (_, i) => ({ id: `a_${i}`, label: `A${i}` })),
      meshes: Array.from({ length: 321 }, (_, i) => ({ id: `x_${i}`, geometry: 'box' })),
    },
    '$.shots[0].webgl3d',
    overDiags,
    { statsAcc: overStats },
  );
  assert.equal(overStats.hasCapOverflow, true);
  assert.ok(overDiags.some((d) => d.path.endsWith('.meshes') && d.code === 'WEBGL3D_CAP_EXCEEDED'));
  assert.ok(overDiags.some((d) => d.path.endsWith('.lights') && d.code === 'WEBGL3D_CAP_EXCEEDED'));
  assert.ok(overDiags.some((d) => d.path.endsWith('.particles3d') && d.code === 'WEBGL3D_CAP_EXCEEDED'));
  assert.ok(overDiags.some((d) => d.path.endsWith('.worldAnchors') && d.code === 'WEBGL3D_CAP_EXCEEDED'));

  // 9. _aiBuilderContract keeps existing assertions & documents ultraMode
  const contractFull = createCompactAiBuilderContract().optionalAddons as Record<string, Record<string, unknown>>;
  assert.ok(String(contractFull.webgl3d.selectiveBloom).includes('UnrealBloomPass'));
  assert.ok(String(contractFull.webgl3d.mobileNote).includes('8 canvasMaps'));
  assert.ok(contractFull.ultraMode);
});

test('Batch 5: animated canvasMap (dirty-check, fpsCap, stateKeyframes, static parity, caps) + scrub-deterministic audioDrive + validator/contract', () => {
  const createMockCtx2d = () => {
    const ops: string[] = [];
    const ctx = {
      save: () => { ops.push('save'); },
      restore: () => { ops.push('restore'); },
      clearRect: () => { ops.push('clearRect'); },
      fillRect: () => { ops.push('fillRect'); },
      strokeRect: () => { ops.push('strokeRect'); },
      beginPath: () => { ops.push('beginPath'); },
      closePath: () => { ops.push('closePath'); },
      rect: () => { ops.push('rect'); },
      arc: () => { ops.push('arc'); },
      ellipse: () => { ops.push('ellipse'); },
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      roundRect: () => {},
      fill: () => { ops.push('fill'); },
      stroke: () => { ops.push('stroke'); },
      fillText: (txt: string) => { ops.push(`text:${txt}`); },
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      lineCap: 'butt',
      globalAlpha: 1,
      font: '12px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;
    return { ctx, ops };
  };

  // 1. Active animated canvasMap caps (draft:0, balanced:2, master:4, ultra:8, SW-GL demotes ultra -> 2)
  assert.equal(WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_DRAFT, 0);
  assert.equal(WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_BALANCED, 2);
  assert.equal(WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_MASTER, 4);
  assert.equal(WEBGL3D_MAX_ANIMATED_CANVAS_MAPS_ULTRA, 8);
  assert.equal(resolveWebgl3dAnimatedCanvasMapCap('draft', false), 0);
  assert.equal(resolveWebgl3dAnimatedCanvasMapCap('balanced', false), 2);
  assert.equal(resolveWebgl3dAnimatedCanvasMapCap('master', false), 4);
  assert.equal(resolveWebgl3dAnimatedCanvasMapCap('ultra', false), 8);
  assert.equal(resolveWebgl3dAnimatedCanvasMapCap('ultra', true), 2);
  assert.equal(resolveWebgl3dAnimatedCanvasMapCap('master', true), 4);

  // 2. Static canvasMap parity (animated omitted / false -> zero redraws & zero uploads)
  const staticSpec = normalizeWebgl3dCanvasMap({
    size: 256,
    layers: [{ kind: 'rect', x: 0.1, y: 0.1, w: 0.8, h: 0.8, fill: '#38BDF8' }],
  });
  assert.equal(staticSpec.animated, false);
  const staticMock = createMockCtx2d();
  const staticTex = { needsUpdate: false };
  const staticHandle: AnimatedCanvasMapHandle = {
    spec: staticSpec,
    canvas: { width: 256, height: 256 },
    ctx: staticMock.ctx,
    texture: staticTex,
    lastFrameKey: '',
    renderCount: 0,
    uploadCount: 0,
  };
  assert.equal(renderAnimatedCanvasMapAtTime(staticHandle, 0.5, 0.25), false);
  assert.equal(staticHandle.renderCount, 0);
  assert.equal(staticHandle.uploadCount, 0);
  assert.equal(staticTex.needsUpdate, false);

  // 3. fpsCap quantization + dirty-check skips duplicate texture.needsUpdate = true
  const animSpec = normalizeWebgl3dCanvasMap({
    size: 256,
    animated: true,
    fpsCap: 10, // 0.1s buckets
    layers: [
      {
        kind: 'circle',
        cx: 0.5,
        cy: 0.5,
        r: 0.2,
        fill: '#F59E0B',
        keyframes: [
          { atSec: 0, r: 0.1, easing: 'linear' },
          { atSec: 1, r: 0.4, easing: 'linear' },
        ],
      },
    ],
  });
  assert.equal(animSpec.animated, true);
  assert.equal(animSpec.fpsCap, 10);
  const animMock = createMockCtx2d();
  const animTex = { needsUpdate: false };
  const animHandle: AnimatedCanvasMapHandle = {
    spec: animSpec,
    canvas: { width: 256, height: 256 },
    ctx: animMock.ctx,
    texture: animTex,
    lastFrameKey: '',
    renderCount: 0,
    uploadCount: 0,
  };
  assert.equal(renderAnimatedCanvasMapAtTime(animHandle, 0.01, 0.01), true);
  assert.equal(animHandle.renderCount, 1);
  assert.equal(animHandle.uploadCount, 1);
  assert.equal(animTex.needsUpdate, true);

  // Multiple calls inside same 0.1s bucket -> dirty-check skips redraw AND does not set needsUpdate
  animTex.needsUpdate = false;
  assert.equal(renderAnimatedCanvasMapAtTime(animHandle, 0.04, 0.04), false);
  assert.equal(renderAnimatedCanvasMapAtTime(animHandle, 0.08, 0.08), false);
  assert.equal(animHandle.renderCount, 1);
  assert.equal(animHandle.uploadCount, 1);
  assert.equal(animTex.needsUpdate, false);

  // Crossing into next 0.1s bucket -> exactly 1 redraw + upload
  assert.equal(renderAnimatedCanvasMapAtTime(animHandle, 0.12, 0.12), true);
  assert.equal(animHandle.renderCount, 2);
  assert.equal(animHandle.uploadCount, 2);
  assert.equal(animTex.needsUpdate, true);

  // Scrubbing backward to same bucket -> deterministic redraw (different from 0.12)
  animTex.needsUpdate = false;
  assert.equal(renderAnimatedCanvasMapAtTime(animHandle, 0.02, 0.02), true);
  assert.equal(animHandle.renderCount, 3);
  const lyrAtHalf = evaluateCanvasMapLayerAtTime(animSpec.layers[0], 0.5, 0.5);
  assert.ok(Math.abs((lyrAtHalf.r ?? 0) - 0.25) < 1e-4);

  // 4. stateKeyframes deterministic forward/backward lookup by t and atSec
  const stateByT = normalizeWebgl3dCanvasMap({
    size: 256,
    animated: true,
    states: {
      idle: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#111111' }],
      talk: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#222222' }],
      wow: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#333333' }],
    },
    stateKeyframes: [
      { t: 0.0, state: 'idle' },
      { t: 0.4, state: 'talk' },
      { t: 0.8, state: 'wow' },
    ],
  });
  assert.equal(evaluateCanvasMapStateAtTime(stateByT, 0, 0.1).stateName, 'idle');
  assert.equal(evaluateCanvasMapStateAtTime(stateByT, 0, 0.5).stateName, 'talk');
  assert.equal(evaluateCanvasMapStateAtTime(stateByT, 0, 0.9).stateName, 'wow');
  assert.equal(evaluateCanvasMapStateAtTime(stateByT, 0, 0.45).stateName, 'talk'); // scrub back

  const stateBySec = normalizeWebgl3dCanvasMap({
    size: 256,
    animated: true,
    states: {
      a: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#AAAAAA' }],
      b: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#BBBBBB' }],
    },
    stateKeyframes: [
      { atSec: 0, state: 'a' },
      { atSec: 2.0, state: 'b' },
    ],
  });
  assert.equal(evaluateCanvasMapStateAtTime(stateBySec, 1.5, 0).stateName, 'a');
  assert.equal(evaluateCanvasMapStateAtTime(stateBySec, 2.2, 0).stateName, 'b');
  assert.equal(evaluateCanvasMapStateAtTime(stateBySec, 0.5, 0).stateName, 'a');

  // 5. audioDrive 60Hz RMS envelope extraction, clamping, curves, invert, and stateIndex step mapping
  assert.equal(AUDIO_DRIVE_SAMPLE_HZ, 60);
  const sampleRate = 4800;
  const pcm = new Float32Array(sampleRate); // 1.0s audio: quiet first half, loud second half
  for (let i = Math.floor(sampleRate * 0.5); i < sampleRate; i++) {
    pcm[i] = 0.85 * Math.sin((i / sampleRate) * Math.PI * 2 * 220);
  }
  const fakeBuffer = {
    sampleRate,
    duration: 1.0,
    length: pcm.length,
    numberOfChannels: 1,
    getChannelData: () => pcm,
  } as unknown as AudioBuffer;
  const env = buildAudioDriveEnvelope(fakeBuffer, 1.0, 0, 60);
  assert.ok(env.length >= 60);
  const earlyAmp = sampleAudioDriveAtSec(env, 0.2, 60);
  const lateAmp = sampleAudioDriveAtSec(env, 0.75, 60);
  assert.ok(earlyAmp < 0.05, `expected quiet early amp, got ${earlyAmp}`);
  assert.ok(lateAmp > 0.3 && lateAmp <= 1.0, `expected loud clamped late amp, got ${lateAmp}`);
  assert.equal(sampleAudioDriveAtSec(env, -5, 60), sampleAudioDriveAtSec(env, 0, 60));

  const tracks = normalizeWebgl3dAudioDrive([
    { source: 'voice', target: 'scaleY', min: 1.0, max: 2.0, threshold: 0.2, gain: 2.0, curve: 'linear' },
    { source: 'bgm', target: 'opacity', min: 0.2, max: 1.0, curve: 'linear', invert: true },
    { source: 'voice', target: 'stateIndex', min: 0, max: 3, curve: 'step' },
  ]);
  assert.equal(tracks.length, 3);
  assert.equal(evaluateAudioDriveValue(tracks[0], 0.1), 1.0); // below threshold -> min
  assert.ok(Math.abs(evaluateAudioDriveValue(tracks[0], 0.7) - 2.0) < 1e-4); // clamped at max
  assert.ok(Math.abs(evaluateAudioDriveValue(tracks[1], 1.0) - 0.2) < 1e-4); // inverted
  assert.equal(evaluateAudioDriveValue(tracks[2], 0.0), 0);
  assert.equal(evaluateAudioDriveValue(tracks[2], 0.5), 2);
  assert.equal(evaluateAudioDriveValue(tracks[2], 1.0), 3);

  const scratch = createAudioDriveEvalScratch();
  const voiceConst = new Float32Array(60).fill(0.8);
  const bgmConst = new Float32Array(60).fill(0.5);
  evaluateAudioDriveTracksInto(tracks, { voice: voiceConst, bgm: bgmConst, sampleRateHz: 60 }, 0.25, scratch);
  assert.ok(Math.abs(scratch.scaleMulY - 2.0) < 1e-4);
  assert.ok(Math.abs(scratch.opacity - 0.6) < 1e-4);
  assert.equal(scratch.hasStateIndex, true);
  assert.equal(scratch.stateIndex, 3);

  // audioDrive stateIndex driving animated canvasMap swaps state deterministically
  const driveMapSpec = normalizeWebgl3dCanvasMap({
    size: 256,
    animated: true,
    fpsCap: 24,
    states: {
      closed: [{ kind: 'rect', x: 0.1, y: 0.5, w: 0.8, h: 0.05, fill: '#FFFFFF' }],
      open: [{ kind: 'circle', cx: 0.5, cy: 0.5, r: 0.3, fill: '#FFFFFF' }],
    },
    audioDrive: { source: 'voice', target: 'stateIndex', min: 0, max: 1, curve: 'step' },
  });
  const driveMock = createMockCtx2d();
  const driveHandle: AnimatedCanvasMapHandle = {
    spec: driveMapSpec,
    canvas: { width: 256, height: 256 },
    ctx: driveMock.ctx,
    texture: { needsUpdate: false },
    lastFrameKey: '',
    renderCount: 0,
    uploadCount: 0,
  };
  assert.equal(
    renderAnimatedCanvasMapAtTime(driveHandle, 0.0, 0, null, {
      envelopes: { voice: new Float32Array(60).fill(0.0), bgm: null, sampleRateHz: 60 },
    }),
    true,
  );
  assert.equal(
    renderAnimatedCanvasMapAtTime(driveHandle, 0.01, 0, null, {
      envelopes: { voice: new Float32Array(60).fill(0.95), bgm: null, sampleRateHz: 60 },
    }),
    true,
    'stateIndex change from voice envelope must trigger redraw even within same fpsCap bucket',
  );

  // 6. Validator checks: fpsCap range, animated cap overflow (balanced=2), invalid audioDrive
  const vDiags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      quality: 'balanced',
      materials: [
        {
          id: 'm1',
          canvasMap: {
            animated: true,
            fpsCap: 120,
            layers: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#FFFFFF' }],
            audioDrive: { source: 'mic' as 'voice', target: 'bogus' as 'scaleY', threshold: 2, gain: 20, min: 3, max: 1 },
          },
        },
        {
          id: 'm2',
          canvasMap: { animated: true, layers: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#AAAAAA' }] },
        },
        {
          id: 'm3',
          canvasMap: { animated: true, layers: [{ kind: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#BBBBBB' }] },
        },
      ],
      meshes: [
        {
          id: 'eq_bar',
          geometry: 'box',
          materialId: 'm1',
          audioDrive: { source: 'bass' as 'bgm', target: 'emissiveIntensity', curve: 'elastic' as 'linear' },
        },
      ],
    },
    '$.shots[0].webgl3d',
    vDiags,
  );
  assert.ok(vDiags.some((d) => d.code === 'WEBGL3D_CANVAS_FPS_RANGE'));
  assert.ok(vDiags.some((d) => d.code === 'WEBGL3D_ANIMATED_CANVAS_CAP_EXCEEDED'));
  assert.ok(vDiags.some((d) => d.code === 'WEBGL3D_UNKNOWN_AUDIO_DRIVE_SOURCE' && d.path.includes('materials[0]')));
  assert.ok(vDiags.some((d) => d.code === 'WEBGL3D_UNKNOWN_AUDIO_DRIVE_TARGET'));
  assert.ok(vDiags.some((d) => d.code === 'WEBGL3D_UNKNOWN_AUDIO_DRIVE_CURVE' && d.path.includes('meshes[0]')));
  assert.ok(vDiags.some((d) => d.code === 'WEBGL3D_AUDIO_DRIVE_RANGE'));

  // 7. _aiBuilderContract preserves UnrealBloomPass & 8 canvasMaps and documents Batch 5 fields
  const b5Contract = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(b5Contract.selectiveBloom).includes('UnrealBloomPass'));
  assert.ok(String(b5Contract.mobileNote).includes('8 canvasMaps'));
  assert.ok(String(b5Contract.animatedCanvasMap).includes('fpsCap'));
  assert.ok(String(b5Contract.audioDrive).includes('stateIndex'));
});

test('Batch 6: refModel/idPrefix expansion, sharedWorld continuity & scrub restore, frustum culling, shadowDistance, and validators/contract', () => {
  // 1. Direct inline JSON untouched (didExpand === false)
  const inlineOnly = {
    meshes: [{ id: 'hero', geometry: 'box', material: { color: '#38BDF8' } }],
  };
  const inlineRes = expandWebgl3dAssetRefs(inlineOnly, {});
  assert.equal(inlineRes.didExpand, false);
  assert.equal(inlineRes.config, inlineOnly);

  // 2. refModel alias + idPrefix + parentId / gazeTarget / expressionTrack.targets / meshOverrides remapping
  const models3d = {
    bot_v1: {
      materials: [{ id: 'body_mat', color: '#E2E8F0' }],
      meshes: [
        { id: 'torso', geometry: 'box' },
        { id: 'head', geometry: 'sphere', parentId: 'torso', gazeTarget: 'torso' },
        { id: 'eye_l', geometry: 'sphere', parentId: 'head' },
      ],
      expressionTrack: {
        targets: { eyeLeft: 'eye_l', head: 'head' },
        keys: [{ t: 0, expression: 'happy' }],
      },
    },
  };
  const refShot = {
    quality: 'master',
    meshes: [
      {
        refModel: 'bot_v1',
        id: 'lead_bot',
        idPrefix: 'p1__',
        position: [1, 0, 0],
        meshOverrides: { head: { visible: false } },
      },
    ],
    meshOverrides: {
      eye_l: { scale: 1.2 },
    },
  };
  const expanded = expandWebgl3dAssetRefs(refShot, models3d, '$.shots[0].webgl3d');
  assert.equal(expanded.didExpand, true);
  assert.equal(expanded.expandedRefCount, 1);
  const expMeshes = expanded.config.meshes as Array<Record<string, unknown>>;
  const headMesh = expMeshes.find((m) => m.id === 'p1__head');
  const torsoMesh = expMeshes.find((m) => m.id === 'p1__torso');
  assert.ok(torsoMesh && headMesh);
  assert.equal(headMesh.parentId, 'p1__torso');
  assert.equal(headMesh.gazeTarget, 'p1__torso');
  const rootGrp = expMeshes.find((m) => m.id === 'lead_bot');
  const expr = rootGrp?.expressionTrack as { targets?: Record<string, string> } | undefined;
  assert.equal(expr?.targets?.eyeLeft, 'p1__eye_l');
  assert.equal(expr?.targets?.head, 'p1__head');
  const outOv = expanded.config.meshOverrides as Record<string, { visible?: boolean; scale?: number }>;
  assert.equal(outOv['p1__head']?.visible, false);
  assert.equal(outOv['p1__eye_l']?.scale, 1.2);

  // Batch 4 tier cap warning on post-expansion mesh count (draft cap 64)
  const bigModel = {
    swarm: {
      meshes: Array.from({ length: 70 }, (_, i) => ({ id: `part_${i}`, geometry: 'box' })),
    },
  };
  const capRes = expandWebgl3dAssetRefs(
    { quality: 'draft', meshes: [{ refModel: 'swarm', id: 'sw1' }] },
    bigModel,
    '$.shots[0].webgl3d',
  );
  assert.ok(capRes.diagnostics.some((d) => d.code === 'WEBGL3D_CAP_EXCEEDED'));

  // 3. sharedWorld hideMeshes / addMeshes / environmentOverrides keep computeSharedWorldKey invariant
  const sw1 = normalizeWebgl3dSharedWorld({ id: 'town', reuse: true });
  const sw2 = normalizeWebgl3dSharedWorld({
    id: 'town',
    reuse: true,
    hideMeshes: ['tree_a'],
    addMeshes: [{ id: 'lamp', geometry: 'cylinder' }],
    environmentOverrides: {
      background: '#112233',
      fog: { color: '#223344', density: 0.08 },
      hdriSky: { topColor: '#001122', clouds: false },
      lights: [{ index: 0, intensity: 0.3 }],
      postProcess: false,
    },
  });
  const baseShotCfg = {
    sharedWorld: { id: 'town', reuse: true },
    backgroundColor: '#0B1120',
    volumetricFog: { color: '#0B1120', density: 0.02 },
    hdriSky: { topColor: '#1D4ED8', horizonColor: '#93C5FD', clouds: true },
    lights: [{ type: 'directional', color: '#FFFFFF', intensity: 1.5, position: [4, 8, 4] }],
    meshes: [
      { id: 'house', geometry: 'box', material: { color: '#CBD5E1' } },
      { id: 'tree_a', geometry: 'cone', position: [3, 0, 0], material: { color: '#22C55E' } },
    ],
  };
  const k1 = computeSharedWorldKey(baseShotCfg, sw1, 540, 960, false);
  const k2 = computeSharedWorldKey(
    {
      ...baseShotCfg,
      sharedWorld: {
        id: 'town',
        reuse: true,
        hideMeshes: ['tree_a'],
        addMeshes: [{ id: 'lamp', geometry: 'cylinder' }],
        environmentOverrides: { background: '#112233', fog: false, postProcess: false },
      },
    },
    sw2,
    540,
    960,
    false,
  );
  assert.equal(k1, k2, 'sharedWorld overrides must keep worldKey invariant');

  // 4. Headless Shot 1 -> Shot 2 -> Shot 1 scrub reuses GPU scene and restores exact baseline
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  const shot1 = { shotId: 's1', engineLayer: 'webgl_3d', webgl3d: baseShotCfg };
  const shot2 = {
    shotId: 's2',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: {
        id: 'town',
        reuse: true,
        hideMeshes: ['tree_a'],
        addMeshes: [{ id: 'delta_lamp', geometry: 'cylinder', position: [-2, 0, 0] }],
        environmentOverrides: {
          background: '#112233',
          fog: { color: '#445566', density: 0.12 },
          hdriSky: false,
          lights: [{ index: 0, intensity: 0.4, color: '#FF5500' }],
          postProcess: false,
        },
      },
    },
  };
  harness.stepShot(shot1);
  assert.equal(harness.getStats().sceneRebuildCount, 1);
  assert.equal(harness.state.meshIdToPivotGroup.get('tree_a')?.visible, true);
  assert.equal(harness.getStats().skyDomeVisible, true);
  assert.equal(harness.getStats().activeBackgroundColor, '#0B1120');
  assert.ok(Math.abs((harness.getStats().activeFogDensity ?? 0) - 0.02) < 1e-5);
  assert.equal(harness.getStats().envPostProcessDisabled, false);
  const baseLightIntensity = harness.state.baseLights[0].light.intensity;

  harness.stepShot(shot2);
  assert.equal(harness.getStats().sceneRebuildCount, 1, 'Shot 2 must reuse Shot 1 GPU scene');
  assert.equal(harness.getStats().worldReuseCount, 1);
  assert.equal(harness.state.meshIdToPivotGroup.get('tree_a')?.visible, false);
  assert.ok(harness.state.meshIdToPivotGroup.has('delta_lamp'));
  assert.equal(harness.getStats().skyDomeVisible, false);
  assert.equal(harness.getStats().activeBackgroundColor, '#112233');
  assert.equal(harness.getStats().activeFogColor, '#445566');
  assert.ok(Math.abs((harness.getStats().activeFogDensity ?? 0) - 0.12) < 1e-5);
  assert.ok(Math.abs(harness.state.baseLights[0].light.intensity - 0.4) < 1e-5);
  assert.equal(harness.getStats().envPostProcessDisabled, true);

  // Scrub back to Shot 1 -> exact baseline restored without rebuilding
  harness.stepShot(shot1);
  assert.equal(harness.getStats().sceneRebuildCount, 1, 'Scrubbing back must still reuse GPU scene');
  assert.equal(harness.state.meshIdToPivotGroup.get('tree_a')?.visible, true);
  assert.equal(harness.state.meshIdToPivotGroup.has('delta_lamp'), false);
  assert.equal(harness.getStats().skyDomeVisible, true);
  assert.equal(harness.getStats().activeBackgroundColor, '#0B1120');
  assert.equal(harness.getStats().activeFogColor, '#0B1120');
  assert.ok(Math.abs((harness.getStats().activeFogDensity ?? 0) - 0.02) < 1e-5);
  assert.ok(Math.abs(harness.state.baseLights[0].light.intensity - baseLightIntensity) < 1e-5);
  assert.equal(harness.getStats().envPostProcessDisabled, false);
  harness.disposeWorld();

  // 5. Frustum culling helper (in-view, off-screen, missing/throwing boundingSphere safe fallback)
  const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  cam.position.set(0, 0, 10);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  const projMat = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(projMat);
  const sphereScratch = new THREE.Sphere();

  const inView = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  inView.position.set(0, 0, 0);
  inView.updateMatrixWorld(true);
  assert.equal(isObjectInFrustumSafe(inView, frustum, sphereScratch), true);

  const offScreen = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  offScreen.position.set(100, 0, 0);
  offScreen.updateMatrixWorld(true);
  assert.equal(isObjectInFrustumSafe(offScreen, frustum, sphereScratch), false);

  const hiddenMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  hiddenMesh.visible = false;
  assert.equal(isObjectInFrustumSafe(hiddenMesh, frustum, sphereScratch), false);

  const brokenGeomMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  brokenGeomMesh.geometry.boundingSphere = null;
  brokenGeomMesh.geometry.computeBoundingSphere = () => {
    throw new Error('simulated failure');
  };
  assert.equal(isObjectInFrustumSafe(brokenGeomMesh, frustum, sphereScratch), true);

  // 6. shadowDistance toggles castShadow only while leaving visible untouched
  const nearMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  nearMesh.position.set(0, 0, 2);
  nearMesh.castShadow = true;
  nearMesh.visible = true;
  nearMesh.updateMatrixWorld(true);
  const farMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  farMesh.position.set(0, 0, -40);
  farMesh.castShadow = true;
  farMesh.visible = true;
  farMesh.updateMatrixWorld(true);
  evaluateShadowDistancesInPlace(
    cam.position,
    [
      { object: nearMesh, baseCastShadow: true },
      { object: farMesh, baseCastShadow: true },
    ],
    20 * 20,
    new THREE.Vector3(),
  );
  assert.equal(nearMesh.castShadow, true);
  assert.equal(nearMesh.visible, true);
  assert.equal(farMesh.castShadow, false);
  assert.equal(farMesh.visible, true, 'shadowDistance must never hide mesh.visible');

  // 7. Validator diagnostics & _aiBuilderContract checks (preserving required substrings)
  const b6Diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      shadowDistance: 9999,
      sharedWorld: {
        id: 'town',
        hideMeshes: 'bad' as unknown as string[],
        addMeshes: [{ id: 'x', geometry: 'invalid_geo' }],
        environmentOverrides: { background: '#123', hdriSky: { topColor: '#abc' } },
      },
    },
    '$.shots[0].webgl3d',
    b6Diags,
  );
  assert.ok(b6Diags.some((d) => d.code === 'WEBGL3D_SHADOW_DIST_RANGE'));
  assert.ok(b6Diags.some((d) => d.code === 'WEBGL3D_INVALID_HIDE_MESHES'));
  assert.ok(b6Diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_GEOMETRY' && d.path.includes('addMeshes')));
  assert.ok(b6Diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('environmentOverrides.background')));
  assert.ok(b6Diags.some((d) => d.code === 'WEBGL3D_INVALID_HEX6' && d.path.includes('hdriSky.topColor')));

  const b6Contract = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(b6Contract.assetLibraryModels3d).includes('refModel'));
  assert.ok(String(b6Contract.assetLibraryModels3d).includes('idPrefix'));
  assert.ok(String(b6Contract.sharedWorld).includes('hideMeshes'));
  assert.ok(String(b6Contract.sharedWorld).includes('environmentOverrides'));
  assert.ok(String(b6Contract.cameraFarCull).includes('shadowDistance'));
  assert.ok(String(b6Contract.cameraFarCull).includes('Frustum'));
  assert.ok(String(b6Contract.selectiveBloom).includes('UnrealBloomPass'));
  assert.ok(String(b6Contract.mobileNote).includes('8 canvasMaps'));
});

test('Batch 7 VFX Finale: vfxShader, filmGrain/CA, light flicker, particle bounce, water flow, height fog, PMREM flag, validator & contract', () => {
  // 1. Generic GPU vfxShader across all 5 modes (shared mod289 noise, HDR > 1.0, hybrid alpha, scrub timeUniform)
  assert.deepEqual([...WEBGL3D_VFX_MODES], ['flame', 'energy', 'plasma', 'shockwave', 'hologram']);
  for (const mode of WEBGL3D_VFX_MODES) {
    const spec = normalizeWebgl3dVfxShader({ mode, intensity: 1.6, speed: 2.0, additive: mode !== 'hologram' });
    assert.equal(spec.enabled, true);
    assert.equal(spec.mode, mode);
    assert.ok(spec.intensity > 1.05, 'HDR intensity must exceed default bloom threshold 1.05');
    const built = buildVfxShaderMaterial(THREE, spec, { transparentCanvas: true });
    assert.equal(built.material.transparent, true);
    assert.equal(built.material.depthWrite, false);
    assert.equal(built.material.fog, false);
    assert.equal(built.material.blending, mode === 'hologram' ? THREE.NormalBlending : THREE.AdditiveBlending);
    assert.ok(built.material.fragmentShader.includes('_ofFbm289'), `${mode} must reuse shared mod289 noise`);
    assert.ok(
      built.material.fragmentShader.includes('_ofFbm289(vec3 p, int octaves)'),
      `${mode} must include 2-arg _ofFbm289(vec3 p, int octaves) overload for WebGL shader compilation`,
    );
    assert.equal(built.material.uniforms.uTransparentCanvas.value, 1.0);
    built.timeUniform.value = 1.75;
    assert.equal(built.material.uniforms.uTime.value, 1.75);
    built.material.dispose();
  }
  const disabledVfx = normalizeWebgl3dVfxShader(false);
  assert.equal(disabledVfx.enabled, false);
  const clampedVfx = normalizeWebgl3dVfxShader({ mode: 'plasma', intensity: 99, speed: -5, colorA: '#bad' });
  assert.equal(clampedVfx.intensity, 4);
  assert.equal(clampedVfx.speed, 0);
  assert.equal(clampedVfx.colorA, '#EC4899');

  // 2. Zero-extra-pass composite filmGrain & chromaticAberration (zero-overhead when omitted)
  const ppDefault = normalizeWebgl3dPostProcess(undefined, undefined, undefined);
  assert.equal(ppDefault.filmGrain, 0);
  assert.equal(ppDefault.chromaticAberration, 0);
  assert.equal(ppDefault.useUnifiedHdrPipeline, false);

  const ppGrain = normalizeWebgl3dPostProcess({ filmGrain: 0.12, chromaticAberration: 0.008 }, undefined, undefined);
  assert.equal(ppGrain.enabled, true);
  assert.equal(ppGrain.useUnifiedHdrPipeline, true);
  assert.equal(ppGrain.filmGrain, 0.12);
  assert.equal(ppGrain.chromaticAberration, 0.008);

  const ppClamped = normalizeWebgl3dPostProcess({ filmGrain: 2, chromaticAberration: 1 }, undefined, undefined);
  assert.equal(ppClamped.filmGrain, 0.35);
  assert.equal(ppClamped.chromaticAberration, 0.05);

  const uDefault = buildPostFxCompositeUniforms({
    width: 640,
    height: 360,
    near: 0.1,
    far: 100,
    dof: ppDefault.dof,
    colorGrade: ppDefault.colorGrade,
    toneMappingMode: 'aces',
    exposure: 1.05,
    transparentCanvas: false,
  });
  assert.equal(uDefault.uFilmGrain.value, 0);
  assert.equal(uDefault.uChromaticAberration.value, 0);
  assert.equal(uDefault.uTime.value, 0);
  assert.ok(WEBGL3D_POST_FX_COMPOSITE_FRAG.includes('if (uFilmGrain > 0.0001)'));
  assert.ok(WEBGL3D_POST_FX_COMPOSITE_FRAG.includes('if (uChromaticAberration > 0.0001)'));

  // Test unified HDR composer setTime + setPostProcessOverrides restore for filmGrain/CA
  let capturedPassUniforms: Record<string, { value: unknown }> | null = null;
  const mockAddons: PostFxAddonConstructors = {
    EffectComposer: class {
      renderTarget1?: THREE.WebGLRenderTarget;
      renderTarget2?: THREE.WebGLRenderTarget;
      constructor(_r: THREE.WebGLRenderer, rt?: THREE.WebGLRenderTarget) {
        this.renderTarget1 = rt;
      }
      setSize() {}
      render() {}
      addPass() {}
      dispose() {}
    },
    RenderPass: class {},
    UnrealBloomPass: class {
      resolution: THREE.Vector2;
      strength: number;
      radius: number;
      threshold: number;
      constructor(res: THREE.Vector2, s: number, r: number, th: number) {
        this.resolution = res;
        this.strength = s;
        this.radius = r;
        this.threshold = th;
      }
    },
    ShaderPass: class {
      uniforms: Record<string, { value: unknown }>;
      constructor(shader: { uniforms: Record<string, { value: unknown }> }) {
        this.uniforms = Object.fromEntries(
          Object.entries(shader.uniforms).map(([k, v]) => [k, { value: v.value }]),
        );
        capturedPassUniforms = this.uniforms;
      }
      dispose() {}
    },
  };
  const fakeRenderer = {
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.05,
  } as unknown as THREE.WebGLRenderer;
  const hdrHandle = buildUnifiedHdrPostFxComposer(
    THREE,
    fakeRenderer,
    new THREE.Scene(),
    new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100),
    640,
    360,
    ppGrain,
    mockAddons,
  );
  assert.ok(hdrHandle);
  assert.equal(capturedPassUniforms!.uFilmGrain.value, 0.12);
  assert.equal(capturedPassUniforms!.uChromaticAberration.value, 0.008);
  hdrHandle!.setTime?.(3.25);
  assert.equal(capturedPassUniforms!.uTime.value, 3.25);
  hdrHandle!.setPostProcessOverrides?.({ filmGrain: 0.25, chromaticAberration: 0.02 });
  assert.equal(capturedPassUniforms!.uFilmGrain.value, 0.25);
  assert.equal(capturedPassUniforms!.uChromaticAberration.value, 0.02);
  hdrHandle!.setPostProcessOverrides?.(null);
  assert.equal(capturedPassUniforms!.uFilmGrain.value, 0.12);
  assert.equal(capturedPassUniforms!.uChromaticAberration.value, 0.008);
  hdrHandle!.dispose();

  // 3. Scrub-deterministic lights[].flicker (independent from pulse, multiplicative when both exist)
  const flickOff = normalizeWebgl3dLightFlicker(undefined);
  assert.equal(flickOff.enabled, false);
  assert.equal(evaluateWebgl3dLightFlickerMultiplier(flickOff, 2.5), 1);

  const flickOn = normalizeWebgl3dLightFlicker({ speed: 7.5, amount: 0.4, seed: 9.2 });
  assert.equal(flickOn.enabled, true);
  const fA = evaluateWebgl3dLightFlickerMultiplier(flickOn, 1.23);
  const fB = evaluateWebgl3dLightFlickerMultiplier(flickOn, 4.56);
  const fARepeat = evaluateWebgl3dLightFlickerMultiplier(flickOn, 1.23);
  assert.equal(fA, fARepeat, 'light flicker must be bit-identical on repeated seek');
  assert.notEqual(fA, fB, 'light flicker must vary over time');
  assert.ok(fA >= 0.05 && fA <= 1.45);

  // 4. Closed-form scrub-deterministic particles3d floorY + bounce restitution
  const [bounceSpec] = normalizeWebgl3dParticleSystems({
    preset: 'sparks',
    count: 24,
    origin: [0, 1.2, 0],
    gravity: -3.2,
    floorY: 0.0,
    bounce: 0.65,
    lifeSec: 2.5,
    seed: 42,
  });
  assert.equal(bounceSpec.floorY, 0.0);
  assert.equal(bounceSpec.bounce, 0.65);
  const pSeeds = buildDeterministicParticleSeeds(bounceSpec.count, bounceSpec.seed);
  const pForward = new Float32Array(bounceSpec.count * 3);
  const pBackward = new Float32Array(bounceSpec.count * 3);
  for (const tCheck of [0, 0.8, 1.6, 2.3]) {
    evaluateParticlePositionsInPlace(bounceSpec, pSeeds, tCheck, pForward);
    for (let i = 0; i < bounceSpec.count; i++) {
      assert.ok(pForward[i * 3 + 1] >= bounceSpec.floorY! - 1e-6, `particle y dropped below floorY at t=${tCheck}`);
    }
  }
  evaluateParticlePositionsInPlace(bounceSpec, pSeeds, 1.6, pForward);
  evaluateParticlePositionsInPlace(bounceSpec, pSeeds, 0.2, pBackward);
  evaluateParticlePositionsInPlace(bounceSpec, pSeeds, 1.6, pBackward);
  assert.deepEqual(Array.from(pForward), Array.from(pBackward), 'bounce seek forward vs backward must be bit-identical');

  // Legacy parity: omitted floorY stays null and bounce defaults to 0
  const [legacyParticle] = normalizeWebgl3dParticleSystems({ preset: 'sparks', count: 16 });
  assert.equal(legacyParticle.floorY, null);
  assert.equal(legacyParticle.bounce, 0);

  // 5. waterShader flowSpeed, normalized flowDir, and waveHeight
  const waterDefault = normalizeWebgl3dWaterShader(true);
  assert.equal(waterDefault.flowSpeed, 0);
  assert.deepEqual(waterDefault.flowDir, [1, 0]);
  assert.equal(waterDefault.waveHeight, null);

  const waterFlow = normalizeWebgl3dWaterShader({ flowSpeed: 2.5, flowDir: [3, 4], waveHeight: 0.45 });
  assert.equal(waterFlow.flowSpeed, 2.5);
  assert.ok(Math.abs(waterFlow.flowDir[0] - 0.6) < 1e-5);
  assert.ok(Math.abs(waterFlow.flowDir[1] - 0.8) < 1e-5);
  assert.equal(waterFlow.waveHeight, 0.45);

  // 6. Height-exponential fog chained safely onto existing onBeforeCompile
  const chainedMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', fog: true });
  let prevHookCalled = false;
  chainedMat.customProgramCacheKey = () => 'custom_base_key';
  chainedMat.onBeforeCompile = () => {
    prevHookCalled = true;
  };
  attachFogClampingToMaterial(chainedMat, 2, 0.7, { heightFalloff: 0.35, baseY: 1.5 });
  assert.ok(chainedMat.customProgramCacheKey().startsWith('custom_base_key_fogclamp_h'));
  const mockShader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: 'void main() {\n#include <worldpos_vertex>\n}',
    fragmentShader: 'void main() {\n#include <fog_fragment>\n}',
  };
  chainedMat.onBeforeCompile(mockShader as unknown as THREE.WebGLProgramParametersWithUniforms, fakeRenderer);
  assert.equal(prevHookCalled, true, 'height fog patch must invoke previous onBeforeCompile hook');
  assert.equal(mockShader.uniforms.uFogHeightFalloff.value, 0.35);
  assert.equal(mockShader.uniforms.uFogBaseY.value, 1.5);
  assert.ok(mockShader.vertexShader.includes('vOfFogWorldY'));
  assert.ok(mockShader.fragmentShader.includes('_fHeightMul'));
  chainedMat.dispose();

  // 7. hdriSky.generateEnvMap + volumetricFog.{heightFalloff, baseY} normalization
  const cfgB7 = normalizeWebgl3dConfig({
    hdriSky: { enabled: true, generateEnvMap: true, topColor: '#1E3A8A', horizonColor: '#93C5FD', bottomColor: '#0F172A' },
    volumetricFog: { enabled: true, density: 0.05, near: 4, maxFog: 0.8, heightFalloff: 0.4, baseY: 2.0 },
  });
  assert.equal(cfgB7.skyGenerateEnvMap, true);
  assert.equal(cfgB7.fogHeightFalloff, 0.4);
  assert.equal(cfgB7.fogBaseY, 2.0);
  const cfgB7Off = normalizeWebgl3dConfig({ hdriSky: { enabled: true } });
  assert.equal(cfgB7Off.skyGenerateEnvMap, null);
  assert.equal(cfgB7Off.fogHeightFalloff, 0);

  // 8. Validator diagnostics & _aiBuilderContract checks (preserving required substrings)
  const b7Diags: Webgl3dValidationDiagnostic[] = [];
  validateWebgl3dShotConfig(
    {
      postProcess: { filmGrain: 9, chromaticAberration: 2 },
      volumetricFog: { density: 0.04, heightFalloff: 5, baseY: 500 },
      hdriSky: { generateEnvMap: 'yes' as unknown as boolean },
      particles: [{ preset: 'sparks', floorY: -999, bounce: 2 }],
      lights: [{ type: 'point', flicker: { speed: 99, amount: 5 } }],
      materials: [{ id: 'fx', vfxShader: { mode: 'unknown_fx', colorA: '#123', intensity: 9 } }],
      meshes: [{ id: 'w', geometry: 'plane', waterShader: { flowSpeed: 99, flowDir: 'bad' as unknown as [number, number], waveHeight: 9 } }],
    },
    '$.shots[0].webgl3d',
    b7Diags,
  );
  assert.ok(b7Diags.some((d) => d.path.includes('postProcess.filmGrain')));
  assert.ok(b7Diags.some((d) => d.path.includes('postProcess.chromaticAberration')));
  assert.ok(b7Diags.some((d) => d.path.includes('volumetricFog.heightFalloff')));
  assert.ok(b7Diags.some((d) => d.path.includes('volumetricFog.baseY')));
  assert.ok(b7Diags.some((d) => d.path.includes('hdriSky.generateEnvMap')));
  assert.ok(b7Diags.some((d) => d.path.includes('floorY')));
  assert.ok(b7Diags.some((d) => d.path.includes('bounce')));
  assert.ok(b7Diags.some((d) => d.path.includes('flicker.speed')));
  assert.ok(b7Diags.some((d) => d.path.includes('flicker.amount')));
  assert.ok(b7Diags.some((d) => d.code === 'WEBGL3D_UNKNOWN_VFX_MODE'));
  assert.ok(b7Diags.some((d) => d.path.includes('vfxShader.intensity')));
  assert.ok(b7Diags.some((d) => d.path.includes('waterShader.flowSpeed')));
  assert.ok(b7Diags.some((d) => d.path.includes('waterShader.flowDir')));
  assert.ok(b7Diags.some((d) => d.path.includes('waterShader.waveHeight')));

  const b7Contract = createCompactAiBuilderContract().optionalAddons!.webgl3d as Record<string, unknown>;
  assert.ok(String(b7Contract.vfxShader).includes('shockwave'));
  assert.ok(String(b7Contract.postProcess).includes('filmGrain'));
  assert.ok(String(b7Contract.postProcess).includes('chromaticAberration'));
  assert.ok(String(b7Contract.lightPulse).includes('flicker'));
  assert.ok(String(b7Contract.particles3d).includes('bounce'));
  assert.ok(String(b7Contract.waterShader).includes('flowSpeed'));
  assert.ok(String(b7Contract.volumetricFog).includes('heightFalloff'));
  assert.ok(String(b7Contract.hdriSky).includes('generateEnvMap'));
  assert.ok(String(b7Contract.assetLibraryModels3d).includes('refModel'));
  assert.ok(String(b7Contract.selectiveBloom).includes('UnrealBloomPass'));
  assert.ok(String(b7Contract.mobileNote).includes('8 canvasMaps'));
});

test('camera.path handles identical/single-point lookAtPath without NaN or sideways tangent swing and keeps drift centered', () => {
  // 1. Pure polyline helpers detect 0/1/micro paths as degenerate
  assert.equal(computePathPolylineLength([]), 0);
  assert.equal(computePathPolylineLength([[0, 0.95, 0]]), 0);
  assert.equal(isDegeneratePathPolyline([[0, 0.95, 0]]), true);
  assert.equal(isDegeneratePathPolyline([[0, 0.95, 0], [0, 0.95, 0]]), true);
  assert.equal(isDegeneratePathPolyline([[0, 0.95, 0], [0, 0.95002, 0], [0, 0.95, 0]]), true);
  assert.equal(isDegeneratePathPolyline([[0, 1.35, 8.5], [0, 1.2, 7.0]]), false);
  // Micro non-monotonic waypoints loop disables cameraPath cleanly without CatmullRom NaN
  assert.equal(
    normalizeWebgl3dCameraPath({
      waypoints: [[0, 2, 6], [0, 2.00001, 6], [0, 2, 6]],
      lookAtPath: [[0, 0.95, 0], [0, 0.95, 0]],
    }).enabled,
    false,
  );

  // 2. Lateral curved waypoints + identical lookAtPath [[0, 0.95, 0], [0, 0.95, 0]]
  //    Must NOT create degenerate CatmullRom lookAt curve or fall back to forward tangent!
  const harness = createHeadlessWebgl3dLifecycleHarnessForTest(THREE);
  const lateralShot = {
    shotId: 'shot_lateral_stationary_look',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'cam_fix_world', reuse: false },
      meshes: [{ id: 'hero_center', geometry: 'box', position: [0, 0.95, 0] }],
      camera: {
        path: {
          waypoints: [
            [-3.5, 1.4, 7.0],
            [0, 1.4, 8.0],
            [3.5, 1.4, 7.0],
          ],
          lookAtPath: [
            [0, 0.95, 0],
            [0, 0.95, 0],
          ],
          bankStrength: 0.8,
        },
      },
    },
  };
  harness.stepShot(lateralShot, 1080, 1920);
  assert.ok(harness.state.activeCameraCurve, 'lateral waypoints curve must build');
  assert.equal(harness.state.activeLookAtCurve, null, 'identical lookAtPath must skip CatmullRomCurve3');
  assert.deepEqual(harness.state.activeStaticLookAtPoint, [0, 0.95, 0]);

  const targetVec = new THREE.Vector3(0, 0.95, 0);
  const dirVec = new THREE.Vector3();
  const expectedDir = new THREE.Vector3();
  const projected = new THREE.Vector3();

  for (const progress of [0, 0.25, 0.5, 0.75, 1.0]) {
    const evalRes = harness.evaluateCameraPathFrame(progress * 4, progress, 1080, 1920);
    assert.ok(evalRes);
    const cam = evalRes.camera;
    assert.ok(Number.isFinite(cam.position.x) && Number.isFinite(cam.position.y) && Number.isFinite(cam.position.z));
    cam.getWorldDirection(dirVec);
    assert.ok(Number.isFinite(dirVec.x) && Number.isFinite(dirVec.y) && Number.isFinite(dirVec.z));
    expectedDir.copy(targetVec).sub(cam.position).normalize();
    const dot = dirVec.dot(expectedDir);
    assert.ok(dot > 0.9999, `Lateral waypoint progress=${progress} must aim straight at [0,0.95,0] (dot=${dot})`);
    projected.copy(targetVec).project(cam);
    assert.ok(Math.abs(projected.x) < 1e-4 && Math.abs(projected.y) < 1e-4, `Target must project dead-center at progress=${progress}`);
  }

  // 3. Single-point lookAtPath behaves identically and aims cleanly at lookAtPath[0]
  const singleLookShot = {
    shotId: 'shot_single_look',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'cam_fix_world', reuse: true },
      camera: {
        path: {
          waypoints: [
            [-2, 1.8, 6],
            [2, 1.8, 6],
          ],
          lookAtPath: [[0, 0.95, 0]],
        },
      },
    },
  };
  harness.stepShot(singleLookShot, 1080, 1920);
  assert.equal(harness.state.activeLookAtCurve, null);
  assert.deepEqual(harness.state.activeStaticLookAtPoint, [0, 0.95, 0]);
  const singleRes = harness.evaluateCameraPathFrame(2.0, 0.5, 1080, 1920)!;
  projected.copy(targetVec).project(singleRes.camera);
  assert.ok(Math.abs(projected.x) < 1e-4 && Math.abs(projected.y) < 1e-4);

  // 4. Straight -Z waypoints + identical lookAtPath + subtle drift:
  //    Position drifts within bounds, lookAt applied strictly AFTER position+drift so
  //    target [0, 0.95, 0] stays dead-center (zero sideways off-target swing).
  const straightDriftShot = {
    shotId: 'shot_straight_z_drift',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'cam_fix_world', reuse: true },
      camera: {
        path: {
          waypoints: [
            [0, 1.35, 8.5],
            [0, 1.2, 7.0],
          ],
          lookAtPath: [
            [0, 0.95, 0],
            [0, 0.95, 0],
          ],
          drift: { amp: 0.04, freq: 0.25 },
        },
      },
    },
  };
  harness.stepShot(straightDriftShot, 1080, 1920);
  let observedDriftX = 0;
  for (const tSec of [0.0, 0.7, 1.6, 2.5, 3.8]) {
    const progress = tSec / 4.0;
    const res = harness.evaluateCameraPathFrame(tSec, progress, 1080, 1920)!;
    const cam = res.camera;
    observedDriftX = Math.max(observedDriftX, Math.abs(cam.position.x));
    assert.ok(Math.abs(cam.position.x) <= 0.04 + 1e-6, `Drift X must stay <= 0.04 (got ${cam.position.x})`);
    cam.getWorldDirection(dirVec);
    expectedDir.copy(targetVec).sub(cam.position).normalize();
    assert.ok(dirVec.dot(expectedDir) > 0.99999, `Straight -Z with drift at t=${tSec} must aim exactly at [0,0.95,0]`);
    projected.copy(targetVec).project(cam);
    assert.ok(Math.abs(projected.x) < 1e-4 && Math.abs(projected.y) < 1e-4, `Drift must not push centered subject off-screen (ndcX=${projected.x}, ndcY=${projected.y})`);
  }
  assert.ok(observedDriftX > 1e-3, 'Drift should still move camera.position gently in world space');

  // 5. Transitioning between moving lookAtPath shot and stationary lookAtPath shot
  //    leaves zero state leakage in activeLookAtCurve vs activeStaticLookAtPoint.
  const movingLookShot = {
    shotId: 'shot_moving_look',
    engineLayer: 'webgl_3d',
    webgl3d: {
      sharedWorld: { id: 'cam_fix_world', reuse: true },
      camera: {
        path: {
          waypoints: [[0, 2, 8], [0, 3, 2]],
          lookAtPath: [[0, 1, 0], [0, 2, -6]],
        },
      },
    },
  };
  harness.stepShot(movingLookShot, 1080, 1920);
  assert.ok(harness.state.activeLookAtCurve !== null);
  assert.equal(harness.state.activeStaticLookAtPoint, null);

  harness.stepShot(lateralShot, 1080, 1920);
  assert.equal(harness.state.activeLookAtCurve, null);
  assert.deepEqual(harness.state.activeStaticLookAtPoint, [0, 0.95, 0]);
  harness.disposeWorld();
});


